import { z } from 'zod'

export const studentRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  name: z.string(),
  objective: z.string(),
  adherence: z.number(),
  streak: z.number(),
  next_session: z.string(),
  plan: z.string(),
  sex: z.string().nullable().optional(),
  training_level: z.string().nullable().optional(),
  workout_type: z.string().nullable().optional(),
  whatsapp: z.string().nullable().optional(),
  // Compatibilidade com bancos antigos que ainda não possuem essas colunas.
  share_code: z.string().nullable().optional(),
  student_user_id: z.string().nullable().optional(),
  access_start_date: z.string().nullable().optional(),
  access_end_date: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
})

export const sessionRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  day: z.string(),
  time: z.string(),
  student_id: z.string(),
  focus: z.string(),
  duration: z.number(),
  updated_at: z.string().nullable().optional(),
})

export const exerciseRowSchema = z.object({
  user_id: z.string(),
  student_id: z.string(),
  name: z.string(),
  sets: z.string(),
  note: z.string(),
  day: z.string().nullable().optional(),
  routine: z.string().nullable().optional(),
})

export const studentPortalFinanceRowSchema = z.object({
  student_id: z.string(),
  monthly_fee: z.number(),
  due_day: z.number(),
  month_ref: z.string(),
  payment_status: z.enum(['paid', 'pending', 'overdue']),
  last_paid_at: z.string().nullable(),
  pix_key: z.string(),
})

export const studentPaymentSummaryRowSchema = z.object({
  student_id: z.string(),
  monthly_fee: z.number(),
  due_day: z.number(),
})

export const studentPaymentDbRowSchema = z.object({
  student_id: z.string(),
  month_ref: z.string(),
  monthly_fee: z.number(),
  due_day: z.number(),
  payment_method: z.enum(['pix']),
  status: z.enum(['paid', 'pending', 'overdue']),
  last_paid_at: z.string().nullable(),
})

export const trainerProfilePixSchema = z.object({
  pix_key: z.string().nullable(),
})

export const MAX_SAFE_PARSE_ROWS = 5000

export const parseRows = <T>(schema: z.ZodType<T>, value: unknown): T[] => {
  if (!Array.isArray(value)) return []
  const bounded = value.length > MAX_SAFE_PARSE_ROWS ? value.slice(0, MAX_SAFE_PARSE_ROWS) : value
  const parsedRows: T[] = []
  bounded.forEach((item) => {
    const parsed = schema.safeParse(item)
    if (parsed.success) {
      parsedRows.push(parsed.data)
    }
  })
  return parsedRows
}

export const parseSingle = <T>(schema: z.ZodType<T>, value: unknown): T | null => {
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : null
}
