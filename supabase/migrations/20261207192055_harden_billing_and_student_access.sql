begin;
set local search_path = public, extensions;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- Security Hardening (Billing, Plan Limits, RBAC, Expiry & CSPRNG)
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto;

-- pgcrypto may already be installed in the Supabase extensions schema.
do $$
declare
  extension_schema text;
begin
  select n.nspname into strict extension_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  execute format(
    'alter table public.students alter column share_code set default upper(encode(%I.gen_random_bytes(6), %L))',
    extension_schema, 'hex'
  );
end;
$$;

-- 1. Prevent authenticated clients from self-upgrading plan or forging Stripe metadata.
create or replace function protect_trainer_profile_billing_columns()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and not (session_user in ('postgres', 'supabase_admin')
              and current_setting('role', true) = 'none')
     and not is_admin() then
    if tg_op = 'INSERT' then
      new.plan := 'free';
      new.subscription_status := 'inactive';
      new.stripe_customer_id := null;
      new.stripe_subscription_id := null;
      new.current_period_end := null;
    elsif tg_op = 'UPDATE' then
      new.plan := old.plan;
      new.subscription_status := old.subscription_status;
      new.stripe_customer_id := old.stripe_customer_id;
      new.stripe_subscription_id := old.stripe_subscription_id;
      new.current_period_end := old.current_period_end;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trainer_profiles_protect_billing on trainer_profiles;
create trigger trainer_profiles_protect_billing
  before insert or update on trainer_profiles
  for each row
  execute function protect_trainer_profile_billing_columns();

-- 2. Enforce per-plan student capacity directly in Postgres (matches src/data/plans.ts).
create or replace function enforce_student_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  trainer_plan text := 'free';
  trainer_sub_status text := 'inactive';
  effective_plan text := 'free';
  max_students integer := 5;
  current_count integer := 0;
begin
  if coalesce(auth.role(), '') = 'service_role'
     or (session_user in ('postgres', 'supabase_admin')
         and current_setting('role', true) = 'none')
     or is_admin() then
    return new;
  end if;

  -- Serialize concurrent inserts for the same trainer.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 414221));

  select tp.plan, tp.subscription_status
  into trainer_plan, trainer_sub_status
  from trainer_profiles tp
  where tp.user_id = new.user_id
  limit 1;

  if found and trainer_sub_status in ('active', 'trialing') then
    effective_plan := coalesce(trainer_plan, 'free');
  else
    effective_plan := 'free';
  end if;

  if effective_plan = 'studio' then
    max_students := null;
  elsif effective_plan = 'pro' then
    max_students := 40;
  else
    max_students := 5;
  end if;

  if max_students is not null then
    select count(*)
    into current_count
    from students st
    where st.user_id = new.user_id;

    if current_count > max_students then
      raise exception 'plan_student_limit_reached';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists students_enforce_plan_limit on students;
create trigger students_enforce_plan_limit
  after insert on students
  for each row
  execute function enforce_student_plan_limit();

-- 3. Enforce student access expiration in RLS SELECT policies for sessions and exercises.
drop policy if exists "users_select_sessions" on sessions;
create policy "users_select_sessions"
  on sessions for select
  to authenticated
  using (
    is_admin()
    or (
      auth.uid() = user_id
      and exists (
        select 1 from students st
        where st.id = sessions.student_id and st.user_id = auth.uid()
      )
    )
    or exists (
      select 1 from students st
      where st.id = sessions.student_id
        and st.student_user_id = auth.uid()
        and (st.access_end_date is null or st.access_end_date >= current_date)
    )
  );

drop policy if exists "users_select_exercises" on exercises;
create policy "users_select_exercises"
  on exercises for select
  to authenticated
  using (
    is_admin()
    or (
      auth.uid() = user_id
      and exists (
        select 1 from students st
        where st.id = exercises.student_id and st.user_id = auth.uid()
      )
    )
    or exists (
      select 1 from students st
      where st.id = exercises.student_id
        and st.student_user_id = auth.uid()
        and (st.access_end_date is null or st.access_end_date >= current_date)
    )
  );

-- 4. Rate-limit failed share_code claims and revoke automatic 'trainer' role for pure student accounts.
create table if not exists student_claim_attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index if not exists student_claim_attempts_user_time_idx
  on student_claim_attempts(user_id, attempted_at desc);

alter table student_claim_attempts enable row level security;
revoke all on table student_claim_attempts from public, anon, authenticated;
revoke all on sequence student_claim_attempts_id_seq from public, anon, authenticated;

create or replace function claim_student_access(input_code text)
returns table (student_id text, student_name text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_student students%rowtype;
  recent_failures integer := 0;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  -- Make the failure budget atomic per authenticated account.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 414222));

  select count(*)
  into recent_failures
  from student_claim_attempts sca
  where sca.user_id = auth.uid()
    and sca.attempted_at >= (now() - interval '15 minutes');

  if recent_failures >= 8 then
    raise exception 'rate_limit_exceeded';
  end if;

  select *
  into target_student
  from students
  where share_code = upper(trim(coalesce(input_code, '')))
    and student_user_id is null
    and (access_end_date is null or access_end_date >= current_date)
  limit 1;

  if not found then
    insert into student_claim_attempts (user_id) values (auth.uid());
    return;
  end if;

  update students
  set student_user_id = auth.uid()
  where id = target_student.id
    and student_user_id is null
    and (access_end_date is null or access_end_date >= current_date)
    and share_code = upper(trim(coalesce(input_code, '')));

  if not found then
    insert into student_claim_attempts (user_id) values (auth.uid());
    return;
  end if;

  insert into user_roles (user_id, role, assigned_by)
  values (auth.uid(), 'student', target_student.user_id)
  on conflict do nothing;

  -- Remove default 'trainer' role if this user has no trainer data or active subscription.
  if not exists (select 1 from students st where st.user_id = auth.uid())
     and not exists (
       select 1 from trainer_profiles tp
       where tp.user_id = auth.uid()
         and tp.subscription_status in ('active', 'trialing')
     ) then
    delete from user_roles
    where user_id = auth.uid()
      and role = 'trainer';
  end if;

  return query
  select target_student.id, target_student.name;
end;
$$;

revoke all on function protect_trainer_profile_billing_columns() from public, anon, authenticated;
revoke all on function enforce_student_plan_limit() from public, anon, authenticated;
revoke all on function claim_student_access(text) from public, anon, authenticated;
grant execute on function claim_student_access(text) to authenticated;

commit;
