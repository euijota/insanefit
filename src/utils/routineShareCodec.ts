import { z } from 'zod'
import { coreExerciseMediaSlugById } from '../data/coreExerciseMediaMap'
import {
  exerciseLibrary as coreExerciseLibrary,
  getExerciseCoachCue,
  type LibraryExercise,
} from '../data/exerciseLibrary'
import type { Exercise, Session, Student, StudentPortalData } from '../types/trainer'
import type { WorkoutDraftItem } from '../types/workout'
import {
  createId,
  findLibraryExerciseByName,
  getExerciseDisplayName,
  getMergedExerciseLibrary,
  normalizeExerciseKey,
} from './exerciseUtils'
import {
  createDefaultProtocol,
  draftToWorkout,
  normalizeWorkoutDay,
  normalizeWorkoutRoutine,
  normalizeWorkoutRoutineLabel,
} from './workoutProtocol'

// ---------------------------------------------------------------------------
// Limits & Security Guards (Anti-DoS / Anti-Zip-Bomb)
// ---------------------------------------------------------------------------

export const SHARE_FORMAT_PREFIX = '1.d.'
export const MAX_SHARE_TOKEN_CHARS = 12_000
export const MAX_DECOMPRESSED_BYTES = 48_000
export const MAX_SHARED_EXERCISES = 80

export type SharedRoutineErrorCode =
  | 'EMPTY_INPUT'
  | 'INVALID_FORMAT'
  | 'TOKEN_TOO_LARGE'
  | 'PAYLOAD_TOO_LARGE'
  | 'DECOMPRESSION_FAILED'
  | 'INVALID_SCHEMA'
  | 'EMPTY_WORKOUT'

export class SharedRoutineError extends Error {
  readonly code: SharedRoutineErrorCode

  constructor(code: SharedRoutineErrorCode, message: string) {
    super(message)
    this.name = 'SharedRoutineError'
    this.code = code
  }
}

const sanitizePlainText = (value: string, maxLength: number): string =>
  Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0)
      return code >= 32 && code !== 127
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)

// ---------------------------------------------------------------------------
// Schemas (Insane Fit Compact v1 & openGym v1)
// ---------------------------------------------------------------------------

const compactExtrasSchema = z
  .object({
    rl: z.string().max(80).optional(),
    mg: z.string().max(40).optional(),
    ca: z.string().max(40).optional(),
    eq: z.string().max(40).optional(),
    wu: z.string().max(80).optional(),
    fs: z.string().max(16).optional(),
    fr: z.string().max(24).optional(),
    fp: z.string().max(16).optional(),
    wp: z.string().max(16).optional(),
    cl: z.tuple([z.string().max(16), z.string().max(24), z.string().max(24)]).optional(),
    my: z.tuple([z.string().max(16), z.string().max(24), z.string().max(24)]).optional(),
  })
  .strict()

const compactTupleSchema = z.union([
  z.tuple([
    z.string().max(32), // 0: catalogId ('' if custom)
    z.string().max(120), // 1: customName ('' if catalogId resolves)
    z.string().max(12), // 2: routine
    z.string().max(12), // 3: day
    z.string().max(16), // 4: workSets
    z.string().max(24), // 5: workReps
    z.string().max(24), // 6: rest
    z.string().max(260), // 7: note
  ]),
  z.tuple([
    z.string().max(32),
    z.string().max(120),
    z.string().max(12),
    z.string().max(12),
    z.string().max(16),
    z.string().max(24),
    z.string().max(24),
    z.string().max(260),
    compactExtrasSchema,
  ]),
])

const insaneFitSharePayloadSchema = z.object({
  if: z.literal(1),
  t: z.string().max(90),
  c: z.string().max(70).optional(),
  o: z.string().max(60).optional(),
  l: z.string().max(40).optional(),
  e: z.array(compactTupleSchema).min(1).max(MAX_SHARED_EXERCISES),
})

type CompactExerciseExtras = z.infer<typeof compactExtrasSchema>
type CompactExerciseTuple = z.infer<typeof compactTupleSchema>
type InsaneFitSharePayload = z.infer<typeof insaneFitSharePayloadSchema>

const openGymExerciseSchema = z.object({
  id: z.union([z.string(), z.number()]).transform((val) => String(val)),
  sets: z.number().int().min(1).max(30).optional().default(3),
  reps: z.union([z.number(), z.string()]).optional(),
  repsMax: z.number().int().min(1).max(200).optional(),
  rest: z.union([z.number(), z.string()]).optional(),
  note: z.string().max(300).optional(),
  notes: z.string().max(300).optional(),
  warmupSets: z.number().int().min(0).max(15).optional(),
  side: z.boolean().optional(),
  lastToFailure: z.boolean().optional(),
  prog: z.string().max(40).optional(),
  subs: z.array(z.union([z.string(), z.number()]).transform((val) => String(val))).max(8).optional(),
})

const openGymRoutineSchema = z.object({
  id: z.string().max(80).optional(),
  name: z.string().max(90).optional(),
  ex: z.array(openGymExerciseSchema).max(MAX_SHARED_EXERCISES),
})

const openGymCustomExSchema = z.object({
  id: z.union([z.string(), z.number()]).transform((val) => String(val)),
  name: z.string().max(120),
  muscle: z.string().max(50).optional(),
  equipment: z.string().max(50).optional(),
})

const openGymPayloadSchema = z.object({
  opengym_plan: z.number().int().min(1).max(5),
  name: z.string().max(90).optional(),
  unit: z.string().max(12).optional(),
  routines: z.array(openGymRoutineSchema).min(1).max(14),
  customEx: z.array(openGymCustomExSchema).max(MAX_SHARED_EXERCISES).optional(),
  names: z.record(z.string(), z.string().max(140)).optional(),
})

// ---------------------------------------------------------------------------
// Base64URL & Raw Deflate Streams (Web API native, 0 external deps)
// ---------------------------------------------------------------------------

export const encodeBase64Url = (bytes: Uint8Array): string => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const decodeBase64Url = (input: string): Uint8Array => {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/')
  if (!normalized || /[^A-Za-z0-9+/=]/.test(normalized)) {
    throw new SharedRoutineError('INVALID_FORMAT', 'Link de treino contem caracteres Base64 invalidos.')
  }
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  let binary: string
  try {
    binary = atob(padded)
  } catch {
    throw new SharedRoutineError('INVALID_FORMAT', 'Nao foi possivel decodificar o Base64 do link.')
  }
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

const deflateRawBytes = async (input: Uint8Array): Promise<Uint8Array> => {
  if (typeof CompressionStream === 'undefined') {
    throw new SharedRoutineError('DECOMPRESSION_FAILED', 'Navegador sem suporte a CompressionStream.')
  }
  const stream = new CompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  void writer.write(input as unknown as BufferSource)
  void writer.close()

  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      total += value.byteLength
    }
  }

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

const inflateRawBytesBounded = async (
  compressed: Uint8Array,
  maxBytes: number = MAX_DECOMPRESSED_BYTES,
): Promise<Uint8Array> => {
  if (typeof DecompressionStream === 'undefined') {
    throw new SharedRoutineError('DECOMPRESSION_FAILED', 'Navegador sem suporte a DecompressionStream.')
  }

  const stream = new DecompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  const writePromise = (async () => {
    try {
      await writer.write(compressed as unknown as BufferSource)
      await writer.close()
    } catch {
      // Reader side will surface decompression errors cleanly
    }
  })()

  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel('Payload exceeded maximum safe decompressed size')
          throw new SharedRoutineError(
            'PAYLOAD_TOO_LARGE',
            `Treino compartilhado excede o limite de seguranca (${Math.round(maxBytes / 1024)} KB).`,
          )
        }
        chunks.push(value)
      }
    }
  } catch (err) {
    await writePromise
    if (err instanceof SharedRoutineError) {
      throw err
    }
    throw new SharedRoutineError('DECOMPRESSION_FAILED', 'Link de treino corrompido ou formato invalido.')
  }

  await writePromise

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

// ---------------------------------------------------------------------------
// Catalog Matching & Bilingual OpenGym Resolver
// ---------------------------------------------------------------------------

/** Canonical openGym/ExerciseDB English names & numeric IDs -> curated Insane Fit Core IDs */
const canonicalOpenGymToCoreId: Record<string, string> = {
  // Numeric 4-digit IDs common in openGym templates that map cleanly to curated PT-BR Core exercises
  '1454': 'ex-204', // lever seated shoulder press -> Desenvolvimento na Maquina
  '1030': 'ex-013', // lever pec deck fly -> Peck Deck
  '0025': 'ex-001', // barbell bench press -> Supino Reto (Barra)
  '0748': 'ex-001', // smith bench press (handled with custom label if unmatched, or core fallback)
  '0150': 'ex-101', // cable bar lateral pulldown -> Puxada Aberta (Pulldown)
  '0070': 'ex-305', // barbell preacher curl -> Rosca Scott (Barra W)
  '0868': 'ex-308', // cable curl -> Rosca na Polia Baixa (Barra)
  '0200': 'ex-402', // cable pushdown (rope) -> Triceps Pulley (Corda)
  '0194': 'ex-409', // cable overhead triceps extension (rope) -> Triceps Frances na Polia
  // Normalized English names
  'lever seated shoulder press': 'ex-204',
  'machine shoulder press': 'ex-204',
  'lever pec deck fly': 'ex-013',
  'pec deck fly': 'ex-013',
  'barbell bench press': 'ex-001',
  'barbell incline bench press': 'ex-002',
  'barbell decline bench press': 'ex-003',
  'dumbbell bench press': 'ex-004',
  'dumbbell incline bench press': 'ex-005',
  'cable bar lateral pulldown': 'ex-101',
  'cable lat pulldown': 'ex-101',
  'lat pulldown': 'ex-101',
  'cable seated row': 'ex-107',
  'cable low seated row': 'ex-113',
  'barbell bent over row': 'ex-104',
  'dumbbell one arm row': 'ex-106',
  'barbell deadlift': 'ex-109',
  'pull up': 'ex-110',
  'chin up': 'ex-111',
  'dumbbell lateral raise': 'ex-206',
  'barbell curl': 'ex-301',
  'dumbbell alternate biceps curl': 'ex-302',
  'dumbbell hammer curl': 'ex-303',
  'barbell preacher curl': 'ex-305',
  'cable curl': 'ex-308',
  'cable pushdown': 'ex-401',
  'cable pushdown rope': 'ex-402',
  'cable pushdown with rope attachment': 'ex-402',
  'cable overhead triceps extension rope': 'ex-409',
  'cable overhead triceps extension rope attachment': 'ex-409',
  'barbell full squat': 'ex-501',
  'barbell squat': 'ex-501',
  'sled 45 leg press': 'ex-506',
  'leg press': 'ex-506',
  'lever leg extension': 'ex-508',
  'lever lying leg curl': 'ex-509',
  'lever seated leg curl': 'ex-510',
  'barbell romanian deadlift': 'ex-512',
  'barbell hip thrust': 'ex-601',
}

/** High-precision PT-BR names for frequent openGym machine variations not in core 165 */
const curatedPtOverridesByEnglishKey: Record<
  string,
  { name: string; muscleGroup: string; category: string; equipment: string }
> = {
  'lever one arm seated row': {
    name: 'Remada Articulada Unilateral (Maquina)',
    muscleGroup: 'Costas',
    category: 'Composto',
    equipment: 'Maquina',
  },
  'smith bench press': {
    name: 'Supino Reto no Smith',
    muscleGroup: 'Peito',
    category: 'Composto',
    equipment: 'Smith',
  },
  'lever preacher curl': {
    name: 'Rosca Scott na Maquina',
    muscleGroup: 'Biceps',
    category: 'Isolamento',
    equipment: 'Maquina',
  },
}

const inferMuscleGroupFromEnglish = (rawName: string): string => {
  const lower = rawName.toLowerCase()
  if (/\b(pec|chest|bench press|fly|push-?up)\b/.test(lower)) return 'Peito'
  if (/\b(pulldown|pull-?up|chin-?up|row|lat|back)\b/.test(lower)) return 'Costas'
  if (/\b(shoulder|deltoid|lateral raise|front raise|military|arnold|shrug)\b/.test(lower)) return 'Ombros'
  if (/\b(tricep|pushdown|skullcrusher|kickback)\b/.test(lower)) return 'Triceps'
  if (/\b(bicep|preacher|hammer curl|curl)\b/.test(lower)) return 'Biceps'
  if (/\b(glute|hip thrust|abductor)\b/.test(lower)) return 'Gluteos'
  if (/\b(calf|calves)\b/.test(lower)) return 'Panturrilha'
  if (/\b(squat|leg press|leg extension|leg curl|lunge|romanian|hamstring|quad|adductor)\b/.test(lower)) {
    return 'Pernas'
  }
  if (/\b(ab|abs|crunch|plank|sit-?up|twist|hollow)\b/.test(lower)) return 'Abdomen'
  if (/\b(lower back|hyperextension|superman)\b/.test(lower)) return 'Lombar'
  if (/\b(run|treadmill|bike|rower|cardio|jump rope|burpee)\b/.test(lower)) return 'Cardio'
  return 'Funcional'
}

const inferEquipmentFromEnglish = (rawName: string): string => {
  const lower = rawName.toLowerCase()
  if (/\b(lever|machine|assisted|sled)\b/.test(lower)) return 'Maquina'
  if (/\bcable\b/.test(lower)) return 'Cabos'
  if (/\bsmith\b/.test(lower)) return 'Smith'
  if (/\bbarbell|ez bar\b/.test(lower)) return 'Barra'
  if (/\bdumbbell\b/.test(lower)) return 'Halter'
  if (/\bkettlebell\b/.test(lower)) return 'Kettlebell'
  if (/\bband\b/.test(lower)) return 'Elastico'
  if (/\bbodyweight\b/.test(lower)) return 'Peso Corporal'
  return 'Livre'
}

type CatalogLookupMaps = {
  byId: Map<string, LibraryExercise>
  bySlugNum: Map<string, LibraryExercise>
  byNormalizedOrig: Map<string, LibraryExercise>
}

let cachedCatalogMapsSize = -1
let cachedCatalogMaps: CatalogLookupMaps | null = null

const getCatalogLookupMaps = (): CatalogLookupMaps => {
  const merged = getMergedExerciseLibrary()
  if (cachedCatalogMaps && cachedCatalogMapsSize === merged.length) {
    return cachedCatalogMaps
  }

  const byId = new Map<string, LibraryExercise>()
  const bySlugNum = new Map<string, LibraryExercise>()
  const byNormalizedOrig = new Map<string, LibraryExercise>()

  // 1. Index curated core exercises first so they win ties
  for (const item of coreExerciseLibrary) {
    byId.set(item.id, item)
    const slug = coreExerciseMediaSlugById[item.id]
    if (slug) {
      const prefix = slug.split('-')[0]
      if (prefix && !bySlugNum.has(prefix)) {
        bySlugNum.set(prefix, item)
      }
    }
  }

  // 2. Index merged library (core + loaded dataset)
  for (const item of merged) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item)
    }
    if (item.id.startsWith('ds-')) {
      const dsNum = item.id.slice(3)
      if (dsNum && !bySlugNum.has(dsNum)) {
        bySlugNum.set(dsNum, item)
      }
    }
    if (item.originalName) {
      const origKey = normalizeExerciseKey(item.originalName)
      if (origKey && !byNormalizedOrig.has(origKey)) {
        byNormalizedOrig.set(origKey, item)
      }
    }
  }

  cachedCatalogMaps = { byId, bySlugNum, byNormalizedOrig }
  cachedCatalogMapsSize = merged.length
  return cachedCatalogMaps
}

export const resolveOpenGymExercise = (
  rawId: string,
  englishName?: string,
  customMeta?: { muscle?: string; equipment?: string },
): {
  name: string
  muscleGroup: string
  category: string
  equipment: string
  matchedCatalogId?: string
} => {
  const maps = getCatalogLookupMaps()
  const paddedId = /^\d+$/.test(rawId) ? rawId.padStart(4, '0') : rawId
  const normalizedEn = englishName ? normalizeExerciseKey(englishName) : ''

  // Priority 1: Curated PT-BR overrides for specific machines (e.g. lever one arm seated row)
  if (normalizedEn && curatedPtOverridesByEnglishKey[normalizedEn]) {
    return curatedPtOverridesByEnglishKey[normalizedEn]
  }

  // Priority 2: Canonical English name or numeric ID -> Core Exercise
  const canonicalCoreId =
    (normalizedEn ? canonicalOpenGymToCoreId[normalizedEn] : undefined) ??
    canonicalOpenGymToCoreId[paddedId]
  if (canonicalCoreId) {
    const coreItem = maps.byId.get(canonicalCoreId)
    if (coreItem) {
      return {
        name: coreItem.name,
        muscleGroup: coreItem.muscleGroup,
        category: coreItem.category,
        equipment: coreItem.equipment,
        matchedCatalogId: coreItem.id,
      }
    }
  }

  // Priority 3: Numeric 4-digit ExerciseDB slug match (core first, then dataset)
  const slugMatch = maps.bySlugNum.get(paddedId)
  if (slugMatch) {
    return {
      name: slugMatch.name,
      muscleGroup: slugMatch.muscleGroup,
      category: slugMatch.category,
      equipment: slugMatch.equipment,
      matchedCatalogId: slugMatch.id,
    }
  }

  // Priority 4: Normalized originalName or PT name match
  if (normalizedEn) {
    const origMatch = maps.byNormalizedOrig.get(normalizedEn) ?? findLibraryExerciseByName(englishName!)
    if (origMatch) {
      return {
        name: origMatch.name,
        muscleGroup: origMatch.muscleGroup,
        category: origMatch.category,
        equipment: origMatch.equipment,
        matchedCatalogId: origMatch.id,
      }
    }
  }

  // Priority 5: Clean bilingual translation fallback
  const rawLabel = sanitizePlainText(englishName || `Exercicio ${rawId}`, 110)
  const translated = getExerciseDisplayName(rawLabel)
  const muscleGroup = customMeta?.muscle
    ? inferMuscleGroupFromEnglish(customMeta.muscle)
    : inferMuscleGroupFromEnglish(rawLabel)
  const equipment = customMeta?.equipment
    ? inferEquipmentFromEnglish(customMeta.equipment)
    : inferEquipmentFromEnglish(rawLabel)

  return {
    name: translated,
    muscleGroup,
    category: 'Composto',
    equipment,
  }
}

// ---------------------------------------------------------------------------
// URL / Token Extraction
// ---------------------------------------------------------------------------

/**
 * Extracts a `1.d.<base64url>` share token from any supported URL or raw string:
 * - Insane Fit URL: `https://insanefit.vercel.app/#r=1.d.xxx` or `/#1.d.xxx` or `/?r=1.d.xxx`
 * - openGym URL: `https://opengym.ch/r/#1.d.xxx` or `opengym://r#1.d.xxx` or `/demo/#/r/1.d.xxx`
 * - Raw token: `1.d.xxx`
 */
export const extractShareTokenFromInput = (rawInput: string): string | null => {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  const match = trimmed.match(/(?:^|[#?&/]|r=)1\.d\.([A-Za-z0-9_-]+)/)
  if (!match?.[1]) return null

  return `${SHARE_FORMAT_PREFIX}${match[1]}`
}

export const extractShareTokenFromWindowLocation = (): string | null => {
  if (typeof window === 'undefined') return null
  const fromHash = extractShareTokenFromInput(window.location.hash)
  if (fromHash) return fromHash
  return extractShareTokenFromInput(window.location.search)
}

export const buildInsaneFitShareUrl = (token: string, origin?: string): string => {
  const baseOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://insanefit.vercel.app')
  const cleanBase = baseOrigin.replace(/\/+$/, '')
  return `${cleanBase}/#r=${token}`
}

// ---------------------------------------------------------------------------
// Public Types & Encode / Decode Entrypoints
// ---------------------------------------------------------------------------

export type DecodedSharedWorkout = {
  source: 'insanefit' | 'opengym'
  token: string
  title: string
  coachName?: string
  objective?: string
  trainingLevel?: string
  draftItems: WorkoutDraftItem[]
  workout: Exercise[]
}

export type EncodeSharedWorkoutOptions = {
  title: string
  coachName?: string
  objective?: string
  trainingLevel?: string
}

export const encodeWorkoutDraftToShareToken = async (
  draft: WorkoutDraftItem[],
  options: EncodeSharedWorkoutOptions,
): Promise<string> => {
  if (draft.length === 0) {
    throw new SharedRoutineError('EMPTY_WORKOUT', 'Adicione ao menos 1 exercicio antes de gerar o link.')
  }

  const slicedDraft = draft.slice(0, MAX_SHARED_EXERCISES)
  const maps = getCatalogLookupMaps()
  const seenRoutineLabels = new Set<string>()

  const tuples: CompactExerciseTuple[] = slicedDraft.map((item) => {
    const matched = findLibraryExerciseByName(item.name)
    const catalogId = matched && maps.byId.has(matched.id) ? matched.id : ''
    const customName = catalogId && matched?.name === item.name ? '' : sanitizePlainText(item.name, 120)

    const routine = normalizeWorkoutRoutine(item.routine)
    const day = normalizeWorkoutDay(item.day)
    const routineLabel = normalizeWorkoutRoutineLabel(item.routineLabel ?? '')
    const defaults = createDefaultProtocol(item.muscleGroup || 'Funcional')

    const workSets = sanitizePlainText(item.workSets || '3', 16)
    const workReps = sanitizePlainText(item.workReps || '8-12', 24)
    const rest = sanitizePlainText(item.rest || '90s', 24)

    const defaultCue = getExerciseCoachCue(item.muscleGroup || 'Funcional')
    const cleanNote = sanitizePlainText(item.note || '', 260)
    const noteToStore = cleanNote === defaultCue ? '' : cleanNote

    const extras: CompactExerciseExtras = {}
    if (routineLabel && !seenRoutineLabels.has(`${routine}::${routineLabel}`)) {
      extras.rl = routineLabel
      seenRoutineLabels.add(`${routine}::${routineLabel}`)
    }
    if (!catalogId) {
      if (item.muscleGroup) extras.mg = sanitizePlainText(item.muscleGroup, 40)
      if (item.category) extras.ca = sanitizePlainText(item.category, 40)
      if (item.equipment) extras.eq = sanitizePlainText(item.equipment, 40)
    }
    if (item.warmup && item.warmup.trim() !== defaults.warmup) {
      extras.wu = sanitizePlainText(item.warmup, 80)
    }
    if (item.feederSets && item.feederSets.trim() !== defaults.feederSets) {
      extras.fs = sanitizePlainText(item.feederSets, 16)
    }
    if (item.feederReps && item.feederReps.trim() !== defaults.feederReps) {
      extras.fr = sanitizePlainText(item.feederReps, 24)
    }
    if (item.feederRpe && item.feederRpe.trim() !== defaults.feederRpe) {
      extras.fp = sanitizePlainText(item.feederRpe, 16)
    }
    if (item.workRpe && item.workRpe.trim() !== defaults.workRpe) {
      extras.wp = sanitizePlainText(item.workRpe, 16)
    }
    if (item.useClusterSet) {
      extras.cl = [
        sanitizePlainText(item.clusterBlocks || '3', 16),
        sanitizePlainText(item.clusterReps || '2-3', 24),
        sanitizePlainText(item.clusterRest || '20s', 24),
      ]
    }
    if (item.useMyoReps) {
      extras.my = [
        sanitizePlainText(item.myoMiniSets || '3', 16),
        sanitizePlainText(item.myoMiniReps || '3-5', 24),
        sanitizePlainText(item.myoRest || '5s', 24),
      ]
    }

    if (Object.keys(extras).length > 0) {
      return [catalogId, customName, routine, day, workSets, workReps, rest, noteToStore, extras]
    }
    return [catalogId, customName, routine, day, workSets, workReps, rest, noteToStore]
  })

  const payload: InsaneFitSharePayload = {
    if: 1,
    t: sanitizePlainText(options.title || 'Treino Compartilhado', 90) || 'Treino Compartilhado',
    e: tuples,
  }

  if (options.coachName?.trim()) payload.c = sanitizePlainText(options.coachName, 70)
  if (options.objective?.trim()) payload.o = sanitizePlainText(options.objective, 60)
  if (options.trainingLevel?.trim()) payload.l = sanitizePlainText(options.trainingLevel, 40)

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload))
  const compressed = await deflateRawBytes(jsonBytes)
  return `${SHARE_FORMAT_PREFIX}${encodeBase64Url(compressed)}`
}

const routineLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G']

const decodeInsaneFitPayload = (
  payload: InsaneFitSharePayload,
  token: string,
): DecodedSharedWorkout => {
  const maps = getCatalogLookupMaps()
  const routineLabelsByCode = new Map<string, string>()

  payload.e.forEach((tuple) => {
    const routine = normalizeWorkoutRoutine(tuple[2] || 'A')
    const extras = tuple[8]
    if (extras?.rl && !routineLabelsByCode.has(routine)) {
      routineLabelsByCode.set(routine, normalizeWorkoutRoutineLabel(extras.rl))
    }
  })

  const draftItems: WorkoutDraftItem[] = payload.e.map((tuple, index) => {
    const [catalogId, customName, rawRoutine, rawDay, workSets, workReps, rest, rawNote, extras] = tuple
    const catalogItem = catalogId ? maps.byId.get(catalogId) : undefined
    const name = sanitizePlainText(customName || catalogItem?.name || `Exercicio ${index + 1}`, 120)
    const muscleGroup = catalogItem?.muscleGroup ?? extras?.mg ?? 'Funcional'
    const category = catalogItem?.category ?? extras?.ca ?? 'Composto'
    const equipment = catalogItem?.equipment ?? extras?.eq ?? 'Livre'
    const defaults = createDefaultProtocol(muscleGroup)
    const routine = normalizeWorkoutRoutine(rawRoutine || 'A')
    const routineLabel =
      normalizeWorkoutRoutineLabel(extras?.rl ?? '') || routineLabelsByCode.get(routine) || ''

    return {
      id: createId(`shared-${index}`),
      name,
      day: normalizeWorkoutDay(rawDay),
      routine,
      routineLabel,
      muscleGroup,
      category,
      equipment,
      warmup: extras?.wu ?? defaults.warmup,
      feederSets: extras?.fs ?? defaults.feederSets,
      feederReps: extras?.fr ?? defaults.feederReps,
      feederRpe: extras?.fp ?? defaults.feederRpe,
      workSets: workSets || '3',
      workReps: workReps || '8-12',
      workRpe: extras?.wp ?? defaults.workRpe,
      rest: rest || '90s',
      useClusterSet: Boolean(extras?.cl),
      clusterBlocks: extras?.cl?.[0] ?? defaults.clusterBlocks,
      clusterReps: extras?.cl?.[1] ?? defaults.clusterReps,
      clusterRest: extras?.cl?.[2] ?? defaults.clusterRest,
      useMyoReps: Boolean(extras?.my),
      myoMiniSets: extras?.my?.[0] ?? defaults.myoMiniSets,
      myoMiniReps: extras?.my?.[1] ?? defaults.myoMiniReps,
      myoRest: extras?.my?.[2] ?? defaults.myoRest,
      note: rawNote || getExerciseCoachCue(muscleGroup),
    }
  })

  return {
    source: 'insanefit',
    token,
    title: sanitizePlainText(payload.t, 90) || 'Treino Compartilhado',
    coachName: payload.c ? sanitizePlainText(payload.c, 70) : undefined,
    objective: payload.o ? sanitizePlainText(payload.o, 60) : undefined,
    trainingLevel: payload.l ? sanitizePlainText(payload.l, 40) : undefined,
    draftItems,
    workout: draftToWorkout(draftItems),
  }
}

const formatOpenGymRest = (rawRest: number | string | undefined, category: string): string => {
  if (typeof rawRest === 'number' && Number.isFinite(rawRest) && rawRest > 0) {
    return `${Math.round(rawRest)}s`
  }
  if (typeof rawRest === 'string' && rawRest.trim()) {
    const trimmed = sanitizePlainText(rawRest, 20)
    return /^\d+$/.test(trimmed) ? `${trimmed}s` : trimmed
  }
  return category === 'Composto' ? '90s' : '60s'
}

const decodeOpenGymPayload = (
  payload: z.infer<typeof openGymPayloadSchema>,
  token: string,
): DecodedSharedWorkout => {
  const customMap = new Map<string, { name: string; muscle?: string; equipment?: string }>()
  for (const item of payload.customEx ?? []) {
    customMap.set(item.id, { name: item.name, muscle: item.muscle, equipment: item.equipment })
  }

  const namesMap = payload.names ?? {}
  const draftItems: WorkoutDraftItem[] = []

  payload.routines.forEach((routineObj, routineIdx) => {
    const routineCode = routineLetters[routineIdx] ?? `R${routineIdx + 1}`
    const routineLabel = normalizeWorkoutRoutineLabel(
      routineObj.name || (payload.routines.length === 1 ? payload.name ?? '' : ''),
    )

    routineObj.ex.forEach((exObj, exIdx) => {
      if (draftItems.length >= MAX_SHARED_EXERCISES) return

      const customEntry = customMap.get(exObj.id)
      const englishName = customEntry?.name ?? namesMap[exObj.id]
      const resolved = resolveOpenGymExercise(exObj.id, englishName, customEntry)
      const defaults = createDefaultProtocol(resolved.muscleGroup)

      const baseReps = exObj.reps !== undefined ? String(exObj.reps).trim() : '10'
      const workReps =
        exObj.repsMax && Number(baseReps) > 0 && exObj.repsMax > Number(baseReps)
          ? `${baseReps}-${exObj.repsMax}`
          : baseReps || '10'

      const noteHints: string[] = []
      if (exObj.side) {
        noteHints.push('Unilateral (por lado)')
      }
      if (exObj.lastToFailure) {
        noteHints.push('Ultima serie ate a falha')
      }
      if (exObj.prog === 'double') {
        noteHints.push('Progressao dupla')
      }
      if (exObj.subs && exObj.subs.length > 0) {
        const subNames = exObj.subs
          .slice(0, 2)
          .map((subId) => {
            const subCustom = customMap.get(subId)
            const subEn = subCustom?.name ?? namesMap[subId]
            return resolveOpenGymExercise(subId, subEn, subCustom).name
          })
          .filter(Boolean)
        if (subNames.length > 0) {
          noteHints.push(`Substituto: ${subNames.join(' / ')}`)
        }
      }
      const rawUserNote = sanitizePlainText(exObj.note ?? exObj.notes ?? '', 180)
      if (rawUserNote) {
        noteHints.push(rawUserNote)
      }

      const finalNote =
        noteHints.length > 0 ? noteHints.join(' • ') : getExerciseCoachCue(resolved.muscleGroup)

      const feederSets =
        typeof exObj.warmupSets === 'number' ? String(exObj.warmupSets) : '0'

      draftItems.push({
        id: createId(`og-${routineIdx}-${exIdx}`),
        name: resolved.name,
        day: '',
        routine: routineCode,
        routineLabel,
        muscleGroup: resolved.muscleGroup,
        category: resolved.category,
        equipment: resolved.equipment,
        warmup: exObj.warmupSets && exObj.warmupSets > 0 ? defaults.warmup : 'Sem aquecimento especifico',
        feederSets,
        feederReps: defaults.feederReps,
        feederRpe: defaults.feederRpe,
        workSets: String(exObj.sets),
        workReps,
        workRpe: exObj.lastToFailure ? '9-10' : defaults.workRpe,
        rest: formatOpenGymRest(exObj.rest, resolved.category),
        useClusterSet: false,
        clusterBlocks: defaults.clusterBlocks,
        clusterReps: defaults.clusterReps,
        clusterRest: defaults.clusterRest,
        useMyoReps: false,
        myoMiniSets: defaults.myoMiniSets,
        myoMiniReps: defaults.myoMiniReps,
        myoRest: defaults.myoRest,
        note: finalNote,
      })
    })
  })

  if (draftItems.length === 0) {
    throw new SharedRoutineError('EMPTY_WORKOUT', 'O link compartilhado nao contem exercicios.')
  }

  const fallbackTitle = payload.routines[0]?.name || 'Treino Importado'
  const title = sanitizePlainText(payload.name || fallbackTitle, 90) || 'Treino Importado'

  return {
    source: 'opengym',
    token,
    title,
    objective: 'Hipertrofia',
    trainingLevel: 'Intermediario',
    draftItems,
    workout: draftToWorkout(draftItems),
  }
}

export const decodeSharedWorkoutInput = async (rawInput: string): Promise<DecodedSharedWorkout> => {
  if (!rawInput || !rawInput.trim()) {
    throw new SharedRoutineError('EMPTY_INPUT', 'Cole um link de treino valido.')
  }

  if (rawInput.length > MAX_SHARE_TOKEN_CHARS + 512) {
    throw new SharedRoutineError('TOKEN_TOO_LARGE', 'O link colado excede o tamanho maximo permitido.')
  }

  const token = extractShareTokenFromInput(rawInput)
  if (!token) {
    throw new SharedRoutineError(
      'INVALID_FORMAT',
      'Formato nao reconhecido. Use um link do Insane Fit (#r=1.d....) ou openGym (opengym.ch/r/#1.d....).',
    )
  }

  if (token.length > MAX_SHARE_TOKEN_CHARS) {
    throw new SharedRoutineError('TOKEN_TOO_LARGE', 'O token do treino excede o limite de seguranca.')
  }

  const base64Part = token.slice(SHARE_FORMAT_PREFIX.length)
  const compressedBytes = decodeBase64Url(base64Part)
  const decompressedBytes = await inflateRawBytesBounded(compressedBytes, MAX_DECOMPRESSED_BYTES)

  let parsedJson: unknown
  try {
    const jsonText = new TextDecoder('utf-8', { fatal: true }).decode(decompressedBytes)
    parsedJson = JSON.parse(jsonText)
  } catch {
    throw new SharedRoutineError('INVALID_SCHEMA', 'Conteudo do link nao e um JSON UTF-8 valido.')
  }

  if (typeof parsedJson === 'object' && parsedJson !== null && 'if' in parsedJson) {
    const validated = insaneFitSharePayloadSchema.safeParse(parsedJson)
    if (!validated.success) {
      throw new SharedRoutineError('INVALID_SCHEMA', 'Estrutura do link Insane Fit invalida.')
    }
    return decodeInsaneFitPayload(validated.data, token)
  }

  if (typeof parsedJson === 'object' && parsedJson !== null && 'opengym_plan' in parsedJson) {
    const validated = openGymPayloadSchema.safeParse(parsedJson)
    if (!validated.success) {
      throw new SharedRoutineError('INVALID_SCHEMA', 'Estrutura do link openGym invalida.')
    }
    return decodeOpenGymPayload(validated.data, token)
  }

  throw new SharedRoutineError('INVALID_SCHEMA', 'Tipo de rotina compartilhada desconhecido.')
}

// ---------------------------------------------------------------------------
// Stateless Guest StudentPortal Builder (Deterministic ID for History Persist)
// ---------------------------------------------------------------------------

const hashTokenFnv1a = (value: string): string => {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export const SHARED_GUEST_STUDENT_PREFIX = 'shared-routine-'

export const isSharedGuestStudentId = (studentId: string | undefined): boolean =>
  Boolean(studentId && studentId.startsWith(SHARED_GUEST_STUDENT_PREFIX))

export const buildGuestPortalFromSharedWorkout = (
  decoded: DecodedSharedWorkout,
  activeDay: string = 'Seg',
): StudentPortalData => {
  const studentId = `${SHARED_GUEST_STUDENT_PREFIX}${hashTokenFnv1a(decoded.token)}`
  const normalizedDay = normalizeWorkoutDay(activeDay) || 'Seg'

  const student: Student = {
    id: studentId,
    name: decoded.title,
    objective: decoded.objective || 'Hipertrofia',
    adherence: 100,
    streak: 1,
    nextSession: 'Hoje',
    plan: 'Link Direto',
    trainingLevel: decoded.trainingLevel || 'Intermediario',
    workoutType: decoded.objective || 'Hipertrofia',
  }

  const distinctDays = Array.from(
    new Set(decoded.draftItems.map((item) => normalizeWorkoutDay(item.day)).filter(Boolean)),
  )
  const sessionDays = distinctDays.length > 0 ? distinctDays : [normalizedDay]

  const sessions: Session[] = sessionDays.map((day, idx) => ({
    id: `${studentId}-session-${idx}`,
    day,
    time: 'Livre',
    studentId,
    focus: decoded.title,
    duration: Math.max(30, Math.round(decoded.draftItems.length * 6)),
  }))

  return {
    student,
    sessions,
    workout: decoded.workout,
  }
}
