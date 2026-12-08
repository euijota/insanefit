import { describe, it, expect } from 'vitest'
import {
  toPositiveInt,
  splitWarmupBlocks,
  buildEmptySeriesStepExecution,
  isRecord,
  formatDateKey,
  parseNumericMetric,
  estimateOneRepMax,
  computeExerciseRecords,
  formatEffortHint,
  extractTargetReps,
  extractWorkoutDayFromNote,
  extractWorkoutRoutineFromNote,
  extractYoutubeVideoId,
  buildYoutubeThumbCandidates,
  getPortalAccessState,
  normalizeSeriesProgressStore,
  normalizeThumbnailCacheStore,
  buildExerciseSeriesSteps,
  findPreviousStepExecution,
  resolveExerciseThumbnailAsset,
} from './portalHelpers'
import type { SeriesHistoryEntry } from './portalTypes'

describe('toPositiveInt', () => {
  it('parses positive int from string', () => {
    expect(toPositiveInt('3', 1)).toBe(3)
  })
  it('clamps to 20', () => {
    expect(toPositiveInt('50', 1)).toBe(20)
  })
  it('returns fallback for empty', () => {
    expect(toPositiveInt('', 5)).toBe(5)
  })
  it('returns fallback for zero', () => {
    expect(toPositiveInt('0', 2)).toBe(2)
  })
})

describe('splitWarmupBlocks', () => {
  it('splits by comma and semicolon', () => {
    expect(splitWarmupBlocks('50%x15, 65%x10; 75%x5')).toEqual(['50%x15', '65%x10', '75%x5'])
  })
  it('returns empty for empty string', () => {
    expect(splitWarmupBlocks('')).toEqual([])
  })
})

describe('buildEmptySeriesStepExecution', () => {
  it('returns default values', () => {
    const exec = buildEmptySeriesStepExecution()
    expect(exec.done).toBe(false)
    expect(exec.load).toBe('')
    expect(exec.reps).toBe('')
  })
})

describe('isRecord', () => {
  it('returns true for plain objects', () => {
    expect(isRecord({})).toBe(true)
  })
  it('returns false for arrays', () => {
    expect(isRecord([])).toBe(false)
  })
  it('returns false for null', () => {
    expect(isRecord(null)).toBe(false)
  })
})

describe('formatDateKey', () => {
  it('formats YYYY-MM-DD', () => {
    expect(formatDateKey(new Date(2025, 0, 5))).toBe('2025-01-05')
  })
})

describe('parseNumericMetric', () => {
  it('parses integer', () => {
    expect(parseNumericMetric('50')).toBe(50)
  })
  it('parses with comma', () => {
    expect(parseNumericMetric('12,5')).toBe(12.5)
  })
  it('returns 0 for non-numeric (strips to empty)', () => {
    expect(parseNumericMetric('abc')).toBe(0)
  })
})

describe('formatEffortHint', () => {
  it('formats RPE', () => {
    expect(formatEffortHint('8')).toBe('esforço 8/10')
  })
  it('returns default for empty', () => {
    expect(formatEffortHint('')).toBe('esforço confortável')
  })
})

describe('extractTargetReps', () => {
  it('extracts reps from detail', () => {
    expect(extractTargetReps({ id: '1', label: 'Série 1', detail: '8 repetições (esforço 8/10)', rest: '90s' })).toBe('8')
  })
  it('returns full detail for warmup', () => {
    expect(extractTargetReps({ id: '1', label: 'Aquecimento 1', detail: '50%x15', rest: '60s' })).toBe('50%x15')
  })
})

describe('extractWorkoutDayFromNote', () => {
  it('extracts day from note', () => {
    const result = extractWorkoutDayFromNote('day: Segunda | routine: A')
    expect(result).toBeTruthy()
  })
  it('returns empty for no match', () => {
    expect(extractWorkoutDayFromNote('some note')).toBe('')
  })
})

describe('extractWorkoutRoutineFromNote', () => {
  it('extracts routine from note', () => {
    expect(extractWorkoutRoutineFromNote('routine: B')).toBe('B')
  })
  it('defaults to A', () => {
    expect(extractWorkoutRoutineFromNote('no match')).toBe('A')
  })
})

describe('extractYoutubeVideoId', () => {
  it('extracts from watch URL', () => {
    expect(extractYoutubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })
  it('extracts from embed URL', () => {
    expect(extractYoutubeVideoId('https://youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })
  it('extracts from short URL', () => {
    expect(extractYoutubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })
  it('extracts from shorts URL', () => {
    expect(extractYoutubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })
  it('returns null for non-youtube', () => {
    expect(extractYoutubeVideoId('https://example.com')).toBeNull()
  })
})

describe('buildYoutubeThumbCandidates', () => {
  it('returns 5 candidates', () => {
    expect(buildYoutubeThumbCandidates('abc123')).toHaveLength(5)
  })
  it('prioritizes cached quality', () => {
    const candidates = buildYoutubeThumbCandidates('abc123', 'hqdefault.jpg')
    expect(candidates[0].quality).toBe('hqdefault.jpg')
  })
})

describe('getPortalAccessState', () => {
  it('returns no expiry for undefined', () => {
    expect(getPortalAccessState(undefined).badge).toBe('Sem validade')
  })
  it('returns expired for past date', () => {
    const past = new Date(Date.now() - 86400000 * 5).toISOString().split('T')[0]
    const state = getPortalAccessState(past)
    expect(state.blocked).toBe(true)
    expect(state.badge).toBe('Acesso expirado')
  })
  it('returns active for future date', () => {
    const future = new Date(Date.now() + 86400000 * 30).toISOString().split('T')[0]
    const state = getPortalAccessState(future)
    expect(state.blocked).toBe(false)
    expect(state.badge).toBe('Acesso ativo')
  })
})

describe('normalizeSeriesProgressStore', () => {
  it('returns empty for non-object', () => {
    expect(normalizeSeriesProgressStore(null)).toEqual({})
  })
  it('normalizes valid nested structure', () => {
    const input = { s1: { ex1: { step1: { done: true, load: '50', reps: '10' } } } }
    const result = normalizeSeriesProgressStore(input)
    expect(result.s1.ex1.step1.done).toBe(true)
    expect(result.s1.ex1.step1.load).toBe('50')
  })
  it('handles boolean legacy format', () => {
    const input = { s1: { ex1: { step1: true } } }
    const result = normalizeSeriesProgressStore(input)
    expect(result.s1.ex1.step1.done).toBe(true)
    expect(result.s1.ex1.step1.load).toBe('')
  })
})

describe('normalizeThumbnailCacheStore', () => {
  it('returns empty for non-object', () => {
    expect(normalizeThumbnailCacheStore(42)).toEqual({})
  })
  it('keeps valid entries', () => {
    const result = normalizeThumbnailCacheStore({ abc: 'hqdefault.jpg', def: '__none__' })
    expect(result.abc).toBe('hqdefault.jpg')
    expect(result.def).toBe('__none__')
  })
})

describe('buildExerciseSeriesSteps', () => {
  it('builds warmup + feeder + work steps', () => {
    const steps = buildExerciseSeriesSteps('Supino Reto', {
      warmup: '50%x15',
      feederSets: '2',
      feederReps: '5-6',
      feederRpe: '6',
      workSets: '3',
      workReps: '8-10',
      workRpe: '8',
      rest: '90s',
      useClusterSet: false,
      clusterBlocks: '',
      clusterReps: '',
      clusterRest: '',
      useMyoReps: false,
      myoMiniSets: '',
      myoMiniReps: '',
      myoRest: '',
      day: 'Seg',
      routine: 'Treino A',
      note: '',
    })
    expect(steps.length).toBe(6) // 1 warmup + 2 feeder + 3 work
    expect(steps[0].label).toContain('Aquecimento')
    expect(steps[1].label).toContain('Preparação')
    expect(steps[3].label).toContain('Série principal')
  })

  it('adds cluster blocks when enabled', () => {
    const steps = buildExerciseSeriesSteps('Agachamento', {
      warmup: '',
      feederSets: '0',
      feederReps: '',
      feederRpe: '',
      workSets: '2',
      workReps: '6-8',
      workRpe: '9',
      rest: '120s',
      useClusterSet: true,
      clusterBlocks: '3',
      clusterReps: '2-3',
      clusterRest: '20s',
      useMyoReps: false,
      myoMiniSets: '',
      myoMiniReps: '',
      myoRest: '',
      day: 'Seg',
      routine: 'Treino A',
      note: '',
    })
    // 2 work sets * 3 cluster blocks = 6
    expect(steps.filter((s) => s.label.includes('Cluster'))).toHaveLength(6)
  })
})

describe('findPreviousStepExecution', () => {
  const baseEntries: SeriesHistoryEntry[] = [
    {
      id: 'today-1',
      completedAt: '2026-12-07T14:00:00.000Z',
      dateKey: '2026-12-07',
      dateLabel: '07/12',
      routineDay: 'Seg',
      exerciseKey: 'Supino Reto::0::st-1',
      exerciseName: 'Supino Reto',
      stepId: 'supino-reto-work-1',
      stepLabel: 'Série principal 1',
      target: '8-10',
      load: '85',
      reps: '8',
    },
    {
      id: 'prev-newest',
      completedAt: '2026-12-04T14:00:00.000Z',
      dateKey: '2026-12-04',
      dateLabel: '04/12',
      routineDay: 'Seg',
      exerciseKey: 'Supino Reto::0::st-1',
      exerciseName: 'Supino Reto',
      stepId: 'supino-reto-work-1',
      stepLabel: 'Série principal 1',
      target: '8-10',
      load: '80',
      reps: '10',
    },
    {
      id: 'prev-older',
      completedAt: '2026-12-01T14:00:00.000Z',
      dateKey: '2026-12-01',
      dateLabel: '01/12',
      routineDay: 'Seg',
      exerciseKey: 'Supino Reto::0::st-1',
      exerciseName: 'Supino Reto',
      stepId: 'supino-reto-work-1',
      stepLabel: 'Série principal 1',
      target: '8-10',
      load: '75',
      reps: '10',
    },
    {
      id: 'prev-empty',
      completedAt: '2026-12-05T14:00:00.000Z',
      dateKey: '2026-12-05',
      dateLabel: '05/12',
      routineDay: 'Seg',
      exerciseKey: 'Supino Reto::0::st-1',
      exerciseName: 'Supino Reto',
      stepId: 'supino-reto-work-1',
      stepLabel: 'Série principal 1',
      target: '8-10',
      load: '',
      reps: '',
    },
  ]

  it('ignores today entries and empty metrics, returning most recent prior execution', () => {
    const prev = findPreviousStepExecution(
      baseEntries,
      'Supino Reto::0::st-1',
      'supino-reto-work-1',
      '2026-12-07',
      'Supino Reto',
      'Série principal 1',
    )
    expect(prev?.id).toBe('prev-newest')
    expect(prev?.load).toBe('80')
    expect(prev?.reps).toBe('10')
  })

  it('falls back to normalized exerciseName and stepLabel when exercise index changed', () => {
    const prev = findPreviousStepExecution(
      baseEntries,
      'Supino Reto::3::st-1',
      'supino-reto-work-1',
      '2026-12-07',
      'supino reto',
      'Série principal 1',
    )
    expect(prev?.id).toBe('prev-newest')
  })

  it('returns null when only today or empty entries exist', () => {
    const prev = findPreviousStepExecution(
      [baseEntries[0], baseEntries[3]],
      'Supino Reto::0::st-1',
      'supino-reto-work-1',
      '2026-12-07',
    )
    expect(prev).toBeNull()
  })
})

describe('resolveExerciseThumbnailAsset', () => {
  it('uses static fallbackImageUrl when no custom attachment exists', () => {
    const asset = resolveExerciseThumbnailAsset(
      'Supino Reto (Barra)',
      'Peito',
      undefined,
      'https://example.com/images/0025.jpg',
    )
    expect(asset).toEqual({ kind: 'image', url: 'https://example.com/images/0025.jpg' })
  })
})

describe('1RM e recordes', () => {
  const mk = (n: number, load: string, reps: string, day: string) => ({
    id: String(n), completedAt: `${day}T10:00:00.000Z`, dateKey: day, dateLabel: day,
    routineDay: 'A', exerciseKey: 'supino', exerciseName: 'Supino', stepId: `s${n}`,
    stepLabel: 'Work', target: '8', load, reps,
  })

  it('estima 1RM por Epley', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100)
    expect(estimateOneRepMax(60, 10)).toBeCloseTo(80)
  })

  it('escolhe a melhor serie por 1RM e ignora entradas vazias', () => {
    const records = computeExerciseRecords([
      mk(1, '60', '10', '2026-12-01'),
      mk(2, '70', '5', '2026-12-03'),
      mk(3, '', '8', '2026-12-05'),
    ])
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ load: 70, reps: 5, dateKey: '2026-12-03' })
  })
})
