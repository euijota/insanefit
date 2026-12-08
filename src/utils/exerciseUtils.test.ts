import { describe, it, expect } from 'vitest'
import {
  hydrateCompactDataset,
  isCompactDatasetPayload,
  resolveExerciseThumbnail,
  type CompactDatasetPayload,
} from './exerciseUtils'
import { DATASET_MEDIA_BASE, type LibraryExercise } from '../data/exerciseLibrary'

describe('compact exercise dataset helpers', () => {
  const samplePayload: CompactDatasetPayload = {
    v: 1,
    base: DATASET_MEDIA_BASE,
    items: [
      ['ds-0001', '3/4 Abdominal', '3/4 sit-up', 'Abdomen', 'Isolamento', 'Peso Corporal', 'b', 'abs', '0001-2gPfomN'],
      ['ds-0002', 'Supino Reto Barra', 'barbell bench press', 'Peito', 'Composto', 'Barra', 'a', 'pectorals', '0025-EIeI8Vf'],
    ],
  }

  it('validates compact dataset payloads', () => {
    expect(isCompactDatasetPayload(samplePayload)).toBe(true)
    expect(isCompactDatasetPayload(null)).toBe(false)
    expect(isCompactDatasetPayload({ v: 2, base: DATASET_MEDIA_BASE, items: samplePayload.items })).toBe(false)
    expect(isCompactDatasetPayload({ v: 1, base: DATASET_MEDIA_BASE, items: [] })).toBe(false)
  })

  it('hydrates compact tuple rows into LibraryExercise objects with static image and gif URLs', () => {
    const hydrated = hydrateCompactDataset(samplePayload)
    expect(hydrated).toHaveLength(2)

    expect(hydrated[0]).toEqual({
      id: 'ds-0001',
      name: '3/4 Abdominal',
      originalName: '3/4 sit-up',
      muscleGroup: 'Abdomen',
      category: 'Isolamento',
      equipment: 'Peso Corporal',
      difficulty: 'beginner',
      source: 'dataset',
      target: 'abs',
      imageUrl: `${DATASET_MEDIA_BASE}/images/0001-2gPfomN.jpg`,
      gifUrl: `${DATASET_MEDIA_BASE}/videos/0001-2gPfomN.gif`,
    })
    expect(hydrated[1]?.difficulty).toBe('advanced')
  })
})

describe('resolveExerciseThumbnail', () => {
  it('prefers direct static imageUrl over gifUrl', () => {
    const exercise: LibraryExercise = {
      id: 'ex-test',
      name: 'Supino Teste',
      muscleGroup: 'Peito',
      category: 'Composto',
      equipment: 'Barra',
      difficulty: 'beginner',
      imageUrl: 'https://example.com/thumb.jpg',
      gifUrl: 'https://example.com/anim.gif',
    }
    expect(resolveExerciseThumbnail(exercise)).toBe('https://example.com/thumb.jpg')
  })

  it('falls back to matching core exercise thumbnail when direct media is absent', () => {
    const exercise: LibraryExercise = {
      id: 'custom-1',
      name: 'Supino Reto',
      muscleGroup: 'Peito',
      category: 'Composto',
      equipment: 'Barra',
      difficulty: 'beginner',
    }
    const resolved = resolveExerciseThumbnail(exercise)
    expect(resolved).toMatch(/\.jpg$/)
  })
})
