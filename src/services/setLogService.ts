import { supabase } from '../lib/supabase'
import { formatDateKey, formatDateLabel } from '../components/portal/helpers/portalHelpers'
import type { SeriesHistoryEntry } from '../components/portal/helpers/portalTypes'

export type SetLogInput = {
  id: string
  studentId: string
  exerciseKey: string
  exerciseName: string
  stepId: string
  stepLabel: string
  routineDay: string
  load: number | null
  reps: number | null
  completedAt: string
}

/** Idempotente: reenviar o mesmo id (fila offline) nao duplica. */
export const saveSetLogRemotely = async (log: SetLogInput, studentUserId: string): Promise<boolean> => {
  if (!supabase) return true
  const { error } = await supabase.from('student_set_logs').upsert(
    {
      id: log.id,
      student_id: log.studentId,
      student_user_id: studentUserId,
      exercise_key: log.exerciseKey,
      exercise_name: log.exerciseName,
      step_id: log.stepId,
      step_label: log.stepLabel,
      routine_day: log.routineDay,
      load: log.load,
      reps: log.reps,
      completed_at: log.completedAt,
    },
    { onConflict: 'id', ignoreDuplicates: true },
  )
  return !error
}

type SetLogRow = {
  id: string
  exercise_key: string
  exercise_name: string
  step_id: string
  step_label: string
  routine_day: string
  load: number | null
  reps: number | null
  completed_at: string
}

/** Logs do aluno no formato do historico local, para reaproveitar computeExerciseRecords. */
export const loadSetLogsRemotely = async (studentId: string): Promise<SeriesHistoryEntry[]> => {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('student_set_logs')
    .select('id, exercise_key, exercise_name, step_id, step_label, routine_day, load, reps, completed_at')
    .eq('student_id', studentId)
    .order('completed_at', { ascending: false })
    .limit(1200)
  if (error || !data) return []
  return (data as SetLogRow[]).map((row) => {
    const date = new Date(row.completed_at)
    return {
      id: row.id,
      completedAt: row.completed_at,
      dateKey: formatDateKey(date),
      dateLabel: formatDateLabel(date),
      routineDay: row.routine_day,
      exerciseKey: row.exercise_key,
      exerciseName: row.exercise_name,
      stepId: row.step_id,
      stepLabel: row.step_label,
      target: '',
      load: row.load === null ? '' : String(row.load),
      reps: row.reps === null ? '' : String(row.reps),
    }
  })
}
