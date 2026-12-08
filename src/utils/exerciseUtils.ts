import {
  buildDatasetMediaUrls,
  exerciseLibrary as coreExerciseLibrary,
  getExerciseCoachCue,
  type LibraryExercise,
} from '../data/exerciseLibrary'
import { getItemAsync, isIndexedDbSupported, setItemAsync } from '../lib/offlineDb'
import type { ExerciseVideoAttachment } from '../types/video'

// ---------------------------------------------------------------------------
// Normalização
// ---------------------------------------------------------------------------

/** Normaliza nome de exercício para chave de lookup: sem acento, lowercase, só alfanumérico. */
export const normalizeExerciseKey = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Gera ID único com prefixo legível. */
export const createId = (prefix: string): string =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36).slice(-4)}`

// ---------------------------------------------------------------------------
// Traducao de nomes EN->PT para exibicao no app
// ---------------------------------------------------------------------------

const exerciseNameTranslations: Array<[RegExp, string]> = [
  [/\bfemale\b/gi, '(feminino)'],
  [/\bmale\b/gi, '(masculino)'],
  [/\bversion\s*2\b/gi, 'versao 2'],
  [/\bversion\s*3\b/gi, 'versao 3'],
  [/\bbench press\b/gi, 'supino'],
  [/\bshoulder press\b/gi, 'desenvolvimento'],
  [/\bchest press\b/gi, 'supino maquina'],
  [/\bpec deck fly\b/gi, 'peck deck'],
  [/\bpec deck\b/gi, 'peck deck'],
  [/\blateral pulldown\b/gi, 'puxada frontal'],
  [/\blat pulldown\b/gi, 'puxada frontal'],
  [/\bpreacher curls?\b/gi, 'rosca scott'],
  [/\bpushdowns?\b/gi, 'triceps pulley'],
  [/\boverhead triceps extensions?\b/gi, 'triceps frances'],
  [/\bone arm\b/gi, 'unilateral'],
  [/\bone leg\b/gi, 'unilateral perna'],
  [/\blever\b/gi, 'maquina'],
  [/\brope attachment\b/gi, 'corda'],
  [/\brope\b/gi, 'corda'],
  [/\bpush up\b/gi, 'flexao'],
  [/\bpull up\b/gi, 'barra fixa'],
  [/\bchin up\b/gi, 'barra fixa supinada'],
  [/\bsit-up\b/gi, 'abdominal'],
  [/\bcrunches?\b/gi, 'crunch'],
  [/\bdeadlift\b/gi, 'levantamento terra'],
  [/\bsquats?\b/gi, 'agachamento'],
  [/\blunges?\b/gi, 'avanco'],
  [/\brows?\b/gi, 'remada'],
  [/\bcurls?\b/gi, 'rosca'],
  [/\bextensions?\b/gi, 'extensao'],
  [/\braises?\b/gi, 'elevacao'],
  [/\bkickbacks?\b/gi, 'coice'],
  [/\bbridges?\b/gi, 'ponte'],
  [/\bstretch(es)?\b/gi, 'alongamento'],
  [/\bplanks?\b/gi, 'prancha'],
  [/\btwisting\b/gi, 'rotacao'],
  [/\btwist\b/gi, 'rotacao'],
  [/\bholds?\b/gi, 'isometria'],
  [/\bwalking\b/gi, 'caminhada'],
  [/\bjumping\b/gi, 'saltando'],
  [/\bjumps?\b/gi, 'salto'],
  [/\bheel\b/gi, 'calcanhar'],
  [/\bab wheel\b/gi, 'roda abdominal'],
  [/\bbicycle\b/gi, 'bicicleta'],
  [/\bincline\b/gi, 'inclinado'],
  [/\bdecline\b/gi, 'declinado'],
  [/\bstanding\b/gi, 'em pe'],
  [/\bseated\b/gi, 'sentado'],
  [/\blying\b/gi, 'deitado'],
  [/\bsingle leg\b/gi, 'unilateral perna'],
  [/\bsingle arm\b/gi, 'unilateral braco'],
  [/\balternating\b/gi, 'alternado'],
  [/\balternate\b/gi, 'alternado'],
  [/\bbarbell\b/gi, 'barra'],
  [/\bdumbbell\b/gi, 'halter'],
  [/\bkettlebell\b/gi, 'kettlebell'],
  [/\bcable\b/gi, 'cabo'],
  [/\bmachine\b/gi, 'maquina'],
  [/\bresistance band\b/gi, 'elastico'],
  [/\bband\b/gi, 'elastico'],
  [/\bbodyweight\b/gi, 'peso corporal'],
  [/\bwith\b/gi, 'com'],
  [/\bwithout\b/gi, 'sem'],
  [/\band\b/gi, 'e'],
  [/\bto\b/gi, 'para'],
]

const exerciseDisplayNameCache = new Map<string, string>()

/** Traduz nome em ingles para exibicao em PT-BR. Usa cache interno. */
export const getExerciseDisplayName = (exerciseName: string): string => {
  const cached = exerciseDisplayNameCache.get(exerciseName)
  if (cached) {
    return cached
  }

  const translated = exerciseNameTranslations.reduce(
    (current, [pattern, replacement]) => current.replace(pattern, replacement),
    exerciseName.replace(/_/g, ' '),
  )

  const normalized = translated
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim()

  const finalValue = normalized.length > 0 ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : exerciseName
  exerciseDisplayNameCache.set(exerciseName, finalValue)
  return finalValue
}

// ---------------------------------------------------------------------------
// Biblioteca de exercícios — lazy singletons
// ---------------------------------------------------------------------------

const EXERCISE_DATASET_CACHE_KEY = 'insane-fit.exercise-dataset:v1'

export type CompactDatasetItem = [
  string, // id
  string, // name
  string, // originalName
  string, // muscleGroup
  string, // category
  string, // equipment
  string, // difficulty code: b | i | a
  string, // target
  string, // mediaSlug or URL
]

export type CompactDatasetPayload = {
  v: number
  base: string
  items: CompactDatasetItem[]
}

const mapDifficultyCode = (code: string): LibraryExercise['difficulty'] => {
  if (code === 'b') return 'beginner'
  if (code === 'a') return 'advanced'
  return 'intermediate'
}

export const isCompactDatasetPayload = (value: unknown): value is CompactDatasetPayload => {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  if (record.v !== 1 || typeof record.base !== 'string' || !Array.isArray(record.items)) {
    return false
  }
  if (record.items.length === 0) return false
  const first = record.items[0]
  return Array.isArray(first) && first.length >= 9 && typeof first[0] === 'string' && typeof first[1] === 'string'
}

export const hydrateCompactDataset = (payload: CompactDatasetPayload): LibraryExercise[] =>
  payload.items
    .filter((row) => Array.isArray(row) && row.length >= 9)
    .map((row) => {
      const [id, name, originalName, muscleGroup, category, equipment, diffCode, target, mediaSlug] = row
      const media = buildDatasetMediaUrls(mediaSlug, payload.base)
      return {
        id,
        name,
        originalName: originalName || undefined,
        muscleGroup,
        category,
        equipment,
        difficulty: mapDifficultyCode(diffCode),
        source: 'dataset',
        target: target || undefined,
        imageUrl: media.imageUrl || undefined,
        gifUrl: media.gifUrl || undefined,
      }
    })

let _mergedExerciseLibrary: LibraryExercise[] | null = null
let _datasetLoaded = false
let _datasetLoadPromise: Promise<LibraryExercise[]> | null = null
let _mergedLibraryByKey: Map<string, LibraryExercise> | null = null
const _thumbnailCache = new Map<string, string | undefined>()

export const loadBundledExerciseVideoMap = async (): Promise<Record<string, ExerciseVideoAttachment>> => {
  return {}
}

function rebuildMergedLibrary(datasetExercises: LibraryExercise[] = []): LibraryExercise[] {
  const seen = new Set<string>()
  const merged: LibraryExercise[] = []

  ;[
    ...coreExerciseLibrary.map((item) => ({ ...item, source: item.source ?? ('core' as const) })),
    ...datasetExercises,
  ].forEach((item) => {
    const key = normalizeExerciseKey(item.name)
    if (seen.has(key)) return
    seen.add(key)
    merged.push(item)
  })

  _mergedExerciseLibrary = merged
  _mergedLibraryByKey = null
  _thumbnailCache.clear()
  return merged
}

export const getMergedExerciseLibrary = (): LibraryExercise[] => {
  if (_mergedExerciseLibrary) return _mergedExerciseLibrary
  return rebuildMergedLibrary()
}

export const loadExerciseDataset = async (): Promise<LibraryExercise[]> => {
  if (_datasetLoaded) {
    return getMergedExerciseLibrary()
  }
  if (_datasetLoadPromise) {
    return _datasetLoadPromise
  }

  _datasetLoadPromise = (async () => {
    try {
      if (isIndexedDbSupported()) {
        const cached = await getItemAsync<unknown>(EXERCISE_DATASET_CACHE_KEY)
        if (isCompactDatasetPayload(cached)) {
          _datasetLoaded = true
          return rebuildMergedLibrary(hydrateCompactDataset(cached))
        }
      }

      if (typeof window !== 'undefined' && typeof fetch === 'function') {
        const response = await fetch('/data/exercises-dataset.min.json')
        if (response.ok) {
          const payload: unknown = await response.json()
          if (isCompactDatasetPayload(payload)) {
            if (isIndexedDbSupported()) {
              void setItemAsync(EXERCISE_DATASET_CACHE_KEY, payload)
            }
            _datasetLoaded = true
            return rebuildMergedLibrary(hydrateCompactDataset(payload))
          }
        }
      }
    } catch {
      // Offline on first visit or test environment without fetch/IndexedDB: keep core library
    } finally {
      _datasetLoadPromise = null
    }

    return getMergedExerciseLibrary()
  })()

  return _datasetLoadPromise
}

export const loadAnimaticLibrary = loadExerciseDataset

const getMergedLibraryByKey = (): Map<string, LibraryExercise> => {
  if (_mergedLibraryByKey) return _mergedLibraryByKey

  const byKey = new Map<string, LibraryExercise>()
  getMergedExerciseLibrary().forEach((exercise) => {
    const key = normalizeExerciseKey(exercise.name)
    if (!byKey.has(key)) byKey.set(key, exercise)
  })

  _mergedLibraryByKey = byKey
  return byKey
}

/** Busca exercício na biblioteca pelo nome (com normalização). */
export const findLibraryExerciseByName = (exerciseName: string): LibraryExercise | undefined =>
  getMergedLibraryByKey().get(normalizeExerciseKey(exerciseName))

// ---------------------------------------------------------------------------
// Lookup de media por exercicio
// ---------------------------------------------------------------------------

/** Retorna somente a midia manual configurada pelo personal. */
export const getExerciseVideoAttachment = (
  exerciseName: string,
  customMap: Record<string, ExerciseVideoAttachment>,
): ExerciseVideoAttachment | undefined => customMap[normalizeExerciseKey(exerciseName)]

/** Busca exercício por nome aproximado na biblioteca merged. */
export const findExerciseByApproxName = (rawName: string): LibraryExercise | undefined => {
  const normalizedInput = normalizeExerciseKey(rawName)
  return getMergedExerciseLibrary().find((exercise) => {
    const normalizedExerciseName = normalizeExerciseKey(exercise.name)
    const normalizedDisplayName = normalizeExerciseKey(getExerciseDisplayName(exercise.name))
    return (
      normalizedExerciseName === normalizedInput ||
      normalizedDisplayName === normalizedInput ||
      normalizedExerciseName.includes(normalizedInput) ||
      normalizedDisplayName.includes(normalizedInput) ||
      normalizedInput.includes(normalizedExerciseName) ||
      normalizedInput.includes(normalizedDisplayName)
    )
  })
}

/** Busca imagem/GIF para o exercício. Se não houver direto no item, busca por proximidade no dataset. */
export const resolveExerciseThumbnail = (exercise: LibraryExercise): string | undefined => {
  if (exercise.imageUrl || exercise.gifUrl) {
    return exercise.imageUrl || exercise.gifUrl
  }

  const cacheKey = `${exercise.id}::${exercise.name}::${exercise.muscleGroup}`
  if (_thumbnailCache.has(cacheKey)) {
    return _thumbnailCache.get(cacheKey)
  }

  const compute = (): string | undefined => {
    // Strip parentheses and equipment descriptors e.g. "Supino Inclinado (Barra)" -> "supino inclinado"
    const cleanName = exercise.name.replace(/\([^)]*\)/g, '').trim()
    const cleanKey = normalizeExerciseKey(cleanName)
    const library = getMergedExerciseLibrary()

    // 1. Direct match on cleaned key
    const directMatch = library.find((item) => {
      if (!item.imageUrl && !item.gifUrl) return false
      const itemKey = normalizeExerciseKey(item.name)
      return itemKey.includes(cleanKey) || cleanKey.includes(itemKey)
    })
    if (directMatch?.imageUrl || directMatch?.gifUrl) {
      return directMatch.imageUrl || directMatch.gifUrl
    }

    // 2. Token/Word match (all clean words > 2 chars must match)
    const cleanWords = cleanKey.split(/\s+/).filter((w) => w.length > 2)
    if (cleanWords.length > 0) {
      const tokenMatch = library.find((item) => {
        if (!item.imageUrl && !item.gifUrl) return false
        const itemKey = normalizeExerciseKey(item.name)
        const origKey = normalizeExerciseKey(item.originalName ?? '')
        return cleanWords.every((word) => itemKey.includes(word) || origKey.includes(word))
      })
      if (tokenMatch?.imageUrl || tokenMatch?.gifUrl) {
        return tokenMatch.imageUrl || tokenMatch.gifUrl
      }
    }

    // 3. Fallback match by first word + muscle group
    const firstWord = cleanWords[0]
    if (firstWord) {
      const wordGroupMatch = library.find((item) => {
        if (!item.imageUrl && !item.gifUrl) return false
        return item.muscleGroup === exercise.muscleGroup && normalizeExerciseKey(item.name).includes(firstWord)
      })
      if (wordGroupMatch?.imageUrl || wordGroupMatch?.gifUrl) {
        return wordGroupMatch.imageUrl || wordGroupMatch.gifUrl
      }
    }

    // 4. Fallback to any dataset item matching muscle group
    const groupMatch = library.find(
      (item) => (item.imageUrl || item.gifUrl) && item.muscleGroup === exercise.muscleGroup,
    )
    return groupMatch?.imageUrl || groupMatch?.gifUrl
  }

  const resolved = compute()
  _thumbnailCache.set(cacheKey, resolved)
  return resolved
}

// Re-export para uso interno dos hooks
export { getExerciseCoachCue }

// ---------------------------------------------------------------------------
// General helpers
// ---------------------------------------------------------------------------

export const hasRecoveryTypeInUrl = (): boolean => {
  if (typeof window === 'undefined') {
    return false
  }

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const searchParams = new URLSearchParams(window.location.search)
  return (hashParams.get('type') ?? searchParams.get('type')) === 'recovery'
}

export const getInitialSignupCodeFromUrl = (): string => {
  if (typeof window === 'undefined') {
    return ''
  }

  const params = new URLSearchParams(window.location.search)
  const code = params.get('codigo') ?? params.get('code') ?? ''
  return code.trim().toUpperCase()
}

// ---------------------------------------------------------------------------
// Exercise video map local storage
// ---------------------------------------------------------------------------

export const EXERCISE_VIDEO_MAP_STORAGE_KEY = 'insane-fit.exercise-video-map'

export const loadLocalExerciseVideoMap = (): Record<string, ExerciseVideoAttachment> => {
  try {
    const serialized = window.localStorage.getItem(EXERCISE_VIDEO_MAP_STORAGE_KEY)
    return serialized ? (JSON.parse(serialized) as Record<string, ExerciseVideoAttachment>) : {}
  } catch {
    return {}
  }
}

// ---------------------------------------------------------------------------
// NavItem type
// ---------------------------------------------------------------------------

export type NavItem = {
  id: string
  label: string
  hint: string
}

export const navItems: NavItem[] = [
  { id: 'Dashboard', label: 'Dashboard', hint: 'Resumo do dia' },
  { id: 'Alunos', label: 'Alunos', hint: 'Gestao de alunos' },
  { id: 'Treinos', label: 'Treinos', hint: 'Plano de treino' },
  { id: 'Agenda', label: 'Agenda', hint: 'Sessoes da semana' },
  { id: 'Financeiro', label: 'Financeiro', hint: 'Planos e assinaturas' },
  { id: 'Configuracoes', label: 'Configuracoes', hint: 'Perfil e marca' },
]
