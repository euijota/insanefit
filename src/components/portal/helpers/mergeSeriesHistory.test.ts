import { describe, expect, it } from 'vitest'
import { mergeSeriesHistory } from './mergeSeriesHistory'
import type { SeriesHistoryEntry } from './portalTypes'

const entry = (patch: Partial<SeriesHistoryEntry> = {}): SeriesHistoryEntry => ({
  id: 'local', completedAt: '2026-12-08T12:00:00Z', dateKey: '2026-12-08',
  dateLabel: '08/12/2026', routineDay: 'A', exerciseKey: 'agachamento',
  exerciseName: 'Agachamento', stepId: 'work-1', stepLabel: 'Série 1',
  target: '8', load: '30', reps: '8', ...patch,
})

describe('mergeSeriesHistory', () => {
  it('shows the synced set on a browser with no local history', () => {
    const remote = entry({ id: 'remote', load: '42.5', target: '' })
    expect(mergeSeriesHistory([], [remote])).toEqual([remote])
  })

  it('uses the saved cloud values without doubling the same set or losing the local target', () => {
    const remote = entry({ id: 'remote', load: '42.5', target: '' })
    expect(mergeSeriesHistory([entry()], [remote])).toEqual([{ ...remote, target: '8' }])
  })

  it('preserves unsynced sets and keeps separate workout dates in newest-first order', () => {
    const local = entry({ id: 'offline', dateKey: '2026-12-09', completedAt: '2026-12-09T12:00:00Z' })
    const remote = entry({ id: 'remote' })
    expect(mergeSeriesHistory([local], [remote])).toEqual([local, remote])
    expect(mergeSeriesHistory([local], [])).toEqual([local])
  })
})
