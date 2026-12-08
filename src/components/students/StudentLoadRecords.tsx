import { useEffect, useState } from 'react'
import { computeExerciseRecords } from '../portal/helpers/portalHelpers'
import { loadSetLogsRemotely } from '../../services/setLogService'
import type { ExerciseRecord } from '../portal/helpers/portalHelpers'

/** Recordes de carga (1RM estimado) do aluno, vindos do log sincronizado no Supabase. */
export function StudentLoadRecords({ studentId }: { studentId: string }) {
  const [records, setRecords] = useState<ExerciseRecord[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadSetLogsRemotely(studentId).then((logs) => {
      if (!cancelled) setRecords(computeExerciseRecords(logs).slice(0, 8))
    })
    return () => {
      cancelled = true
    }
  }, [studentId])

  return (
    <div className="detail-block full">
      <div className="progress-head">
        <span>Recordes de carga (1RM estimado)</span>
      </div>
      {records === null && <p className="empty-line">Carregando...</p>}
      {records?.length === 0 && <p className="empty-line">Sem séries registradas pelo aluno ainda.</p>}
      {records?.map((record) => (
        <div key={record.name} className="history-chart-row">
          <span>{record.name}</span>
          <strong>
            {record.oneRepMax.toFixed(1)} kg ({record.load}kg × {record.reps}, {record.dateLabel})
          </strong>
        </div>
      ))}
    </div>
  )
}
