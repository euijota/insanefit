begin;
set local search_path = public, extensions;

-- Log de series executadas pelo aluno (carga/reps), lido pelo personal dono do aluno.
create table if not exists student_set_logs (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  student_user_id uuid not null references auth.users(id) on delete cascade,
  exercise_key text not null,
  exercise_name text not null,
  step_id text not null,
  step_label text not null default '',
  routine_day text not null default '',
  load numeric check (load is null or load >= 0),
  reps integer check (reps is null or reps >= 0),
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists student_set_logs_student_idx
  on student_set_logs(student_id, completed_at desc);

alter table student_set_logs enable row level security;

drop policy if exists "student_select_own_or_trainer_set_logs" on student_set_logs;
drop policy if exists "student_insert_own_set_logs" on student_set_logs;

-- Aluno ve os proprios logs; personal ve os dos seus alunos.
create policy "student_select_own_or_trainer_set_logs"
  on student_set_logs for select
  to authenticated
  using (
    student_user_id = auth.uid()
    or exists (
      select 1 from students st
      where st.id = student_set_logs.student_id and st.user_id = auth.uid()
    )
  );

-- Aluno so insere logs de si mesmo, e apenas para o proprio cadastro de aluno.
create policy "student_insert_own_set_logs"
  on student_set_logs for insert
  to authenticated
  with check (
    student_user_id = auth.uid()
    and exists (
      select 1 from students st
      where st.id = student_set_logs.student_id and st.student_user_id = auth.uid()
    )
  );

commit;
