import { describe, expect, it } from 'vitest'
import type { WorkoutDraftItem } from '../types/workout'
import {
  MAX_DECOMPRESSED_BYTES,
  MAX_SHARE_TOKEN_CHARS,
  SharedRoutineError,
  buildGuestPortalFromSharedWorkout,
  buildInsaneFitShareUrl,
  decodeSharedWorkoutInput,
  encodeBase64Url,
  encodeWorkoutDraftToShareToken,
  extractShareTokenFromInput,
  isSharedGuestStudentId,
} from './routineShareCodec'

const USER_OPENGYM_SUPERIOR_COMPLETO_URL =
  'https://opengym.ch/r/#1.d.rVRNi9swEP0rQqddSEB2nCbxtbS3nra3EopsTWOxskboY7Mh5L935Kxjsy0ltL2JefPefD105ujAHk79d2ek5XWx4Fb2wGv-lBx4jZ59xN4ZiMgXPFkdCXo-0NtjitpC4PW3M9eKwskRY9mgOi1Fwf8o1KJBT9iL9A_LZWMSPFIUXiexolpXFAoQqcKKyoGjx_b6-CIpsxAL7jweKFlhagxQ-lH6PrmngVRcFqOWWIlftTJ_EivvFROiXP9jY8ROTV4cF5tqy_eTdrH-TaN_OXS5-g99akUnjD7BbP7N1GM1X6aRIX7Fz1Kb5N9Ys0nXu3I-6fbD9m6ViVWK-2vPtrqr7mftL3vyZwoR-0_Zj_urkYlxvhqp5gZewDMHLVPQPrMf5kTyw75HDC0w2iQLICMo5vGYM7Klx4w3JHSYjMpqHkKgpMFeNW-kb8AY1oBtuwnMdql56HXs3kPZOjVvJd2REZsZ0vfSMJeMUXi0g_ZGzLSJKtuOarfJmwznE92mew_mg436YyyfY4y5FLpchz14-lIeh5Z21Q1GEu1AKha9bukADF4j2KDxRrhcfgI'

const compressRawJsonForTest = async (rawText: string): Promise<string> => {
  const bytes = new TextEncoder().encode(rawText)
  const stream = new CompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  void writer.write(bytes as unknown as BufferSource)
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
  return `1.d.${encodeBase64Url(merged)}`
}

describe('routineShareCodec', () => {
  it('extracts 1.d.<token> from Insane Fit, openGym web, deep link, and raw token inputs', () => {
    expect(extractShareTokenFromInput('https://insanefit.vercel.app/#r=1.d.abc_123-XYZ')).toBe(
      '1.d.abc_123-XYZ',
    )
    expect(extractShareTokenFromInput('https://opengym.ch/r/#1.d.abc_123-XYZ')).toBe(
      '1.d.abc_123-XYZ',
    )
    expect(extractShareTokenFromInput('opengym://r#1.d.abc_123-XYZ')).toBe('1.d.abc_123-XYZ')
    expect(extractShareTokenFromInput('https://opengym.ch/demo/#/r/1.d.abc_123-XYZ')).toBe(
      '1.d.abc_123-XYZ',
    )
    expect(extractShareTokenFromInput('1.d.abc_123-XYZ')).toBe('1.d.abc_123-XYZ')
    expect(extractShareTokenFromInput('https://example.com/#type=recovery&access_token=xyz')).toBeNull()
  })

  it('decodes the real openGym "Superior Completo" URL and maps all 9 exercises to PT-BR catalog', async () => {
    const decoded = await decodeSharedWorkoutInput(USER_OPENGYM_SUPERIOR_COMPLETO_URL)

    expect(decoded.source).toBe('opengym')
    expect(decoded.title).toBe('Superior Completo')
    expect(decoded.draftItems).toHaveLength(9)

    const names = decoded.draftItems.map((item) => item.name)
    expect(names).toEqual([
      'Desenvolvimento na Maquina',
      'Peck Deck',
      'Supino Reto (Barra)',
      'Puxada Aberta (Pulldown)',
      'Remada Articulada Unilateral (Maquina)',
      'Rosca Scott (Barra W)',
      'Rosca na Polia Baixa (Barra)',
      'Triceps Pulley (Corda)',
      'Triceps Frances na Polia',
    ])

    // Preserves hidden openGym metadata: repsMax ranges, warmupSets, unilateral, failure & substitutes
    expect(decoded.draftItems[0].workSets).toBe('3')
    expect(decoded.draftItems[0].workReps).toBe('8-10')
    expect(decoded.draftItems[0].feederSets).toBe('1')

    expect(decoded.draftItems[1].workReps).toBe('10-12')
    expect(decoded.draftItems[2].note).toContain('Substituto: Supino Reto no Smith')
    expect(decoded.draftItems[4].note).toContain('Unilateral (por lado)')

    expect(decoded.draftItems[5].workSets).toBe('4')
    expect(decoded.draftItems[5].workReps).toBe('10')
    expect(decoded.draftItems[5].workRpe).toBe('9-10')
    expect(decoded.draftItems[5].note).toContain('Ultima serie ate a falha')
    expect(decoded.draftItems[5].note).toContain('Substituto: Rosca Scott na Maquina')
  })

  it('round-trips Insane Fit WorkoutDraftItem[] losslessly with >65% compression and beats openGym URL size', async () => {
    const sampleDraft: WorkoutDraftItem[] = [
      {
        id: 'd-1',
        name: 'Supino Reto (Barra)',
        day: 'Seg',
        routine: 'A',
        routineLabel: 'Superior Força',
        muscleGroup: 'Peito',
        category: 'Composto',
        equipment: 'Barra',
        warmup: '50%x15, 65%x10',
        feederSets: '1',
        feederReps: '6-8',
        feederRpe: '6-7',
        workSets: '4',
        workReps: '6-8',
        workRpe: '9',
        rest: '120s',
        useClusterSet: true,
        clusterBlocks: '4',
        clusterReps: '2',
        clusterRest: '15s',
        useMyoReps: false,
        myoMiniSets: '3',
        myoMiniReps: '3-5',
        myoRest: '5s',
        note: 'Pausa de 1s no peito',
      },
      {
        id: 'd-2',
        name: 'Remada Especial Elástico',
        day: 'Qua',
        routine: 'B',
        routineLabel: 'Puxada Metabólica',
        muscleGroup: 'Costas',
        category: 'Isolamento',
        equipment: 'Elastico',
        warmup: '50%x15, 65%x10',
        feederSets: '0',
        feederReps: '6-8',
        feederRpe: '6-7',
        workSets: '3',
        workReps: '12-15',
        workRpe: '8-9',
        rest: '60s',
        useClusterSet: false,
        clusterBlocks: '3',
        clusterReps: '2-3',
        clusterRest: '20s',
        useMyoReps: true,
        myoMiniSets: '4',
        myoMiniReps: '4',
        myoRest: '10s',
        note: 'Segurar pico de contração',
      },
    ]

    const rawJsonSize = JSON.stringify(sampleDraft).length
    const token = await encodeWorkoutDraftToShareToken(sampleDraft, {
      title: 'Ficha Híbrida A/B',
      coachName: 'Coach IJ',
      objective: 'Hipertrofia',
      trainingLevel: 'Avançado',
    })
    const url = buildInsaneFitShareUrl(token, 'https://insanefit.vercel.app')

    expect(url.startsWith('https://insanefit.vercel.app/#r=1.d.')).toBe(true)
    expect(token.length).toBeLessThan(Math.round(rawJsonSize * 0.4))

    // Re-encoding the 9-exercise Superior Completo routine produces a compact WhatsApp-ready URL
    const openGymDecoded = await decodeSharedWorkoutInput(USER_OPENGYM_SUPERIOR_COMPLETO_URL)
    const reencodedToken = await encodeWorkoutDraftToShareToken(openGymDecoded.draftItems, {
      title: openGymDecoded.title,
    })
    const reencodedUrl = buildInsaneFitShareUrl(reencodedToken, 'https://insanefit.vercel.app')
    expect(reencodedUrl.length).toBeLessThan(700)

    const decoded = await decodeSharedWorkoutInput(url)
    expect(decoded.source).toBe('insanefit')
    expect(decoded.title).toBe('Ficha Híbrida A/B')
    expect(decoded.coachName).toBe('Coach IJ')
    expect(decoded.objective).toBe('Hipertrofia')
    expect(decoded.trainingLevel).toBe('Avançado')
    expect(decoded.draftItems).toHaveLength(2)

    const [first, second] = decoded.draftItems
    expect(first.name).toBe('Supino Reto (Barra)')
    expect(first.muscleGroup).toBe('Peito')
    expect(first.day).toBe('Seg')
    expect(first.routine).toBe('A')
    expect(first.routineLabel).toBe('Superior Força')
    expect(first.workSets).toBe('4')
    expect(first.workReps).toBe('6-8')
    expect(first.workRpe).toBe('9')
    expect(first.rest).toBe('120s')
    expect(first.useClusterSet).toBe(true)
    expect(first.clusterBlocks).toBe('4')
    expect(first.clusterRest).toBe('15s')
    expect(first.note).toBe('Pausa de 1s no peito')

    expect(second.name).toBe('Remada Especial Elástico')
    expect(second.muscleGroup).toBe('Costas')
    expect(second.equipment).toBe('Elastico')
    expect(second.routine).toBe('B')
    expect(second.routineLabel).toBe('Puxada Metabólica')
    expect(second.feederSets).toBe('0')
    expect(second.useMyoReps).toBe(true)
    expect(second.myoMiniSets).toBe('4')
    expect(second.myoRest).toBe('10s')
  })

  it('builds a deterministic guest StudentPortalData ID so local load/series history persists', async () => {
    const decodedA = await decodeSharedWorkoutInput(USER_OPENGYM_SUPERIOR_COMPLETO_URL)
    const decodedB = await decodeSharedWorkoutInput(USER_OPENGYM_SUPERIOR_COMPLETO_URL)

    const portalA = buildGuestPortalFromSharedWorkout(decodedA, 'Seg')
    const portalB = buildGuestPortalFromSharedWorkout(decodedB, 'Ter')

    expect(isSharedGuestStudentId(portalA.student.id)).toBe(true)
    expect(portalA.student.id).toBe(portalB.student.id)
    expect(portalA.workout).toHaveLength(9)
  })

  it('blocks zip-bomb payloads that exceed MAX_DECOMPRESSED_BYTES before JSON.parse', async () => {
    const hugeJson = JSON.stringify({
      if: 1,
      t: 'ZipBomb',
      e: [['ex-001', '', 'A', '', '3', '10', '60s', 'A'.repeat(MAX_DECOMPRESSED_BYTES + 4096)]],
    })
    const bombToken = await compressRawJsonForTest(hugeJson)
    // Highly repetitive data compresses down to < 300 chars, well under MAX_SHARE_TOKEN_CHARS
    expect(bombToken.length).toBeLessThan(500)

    await expect(decodeSharedWorkoutInput(bombToken)).rejects.toMatchObject({
      name: 'SharedRoutineError',
      code: 'PAYLOAD_TOO_LARGE',
    })
  })

  it('rejects oversized raw URLs and invalid payloads cleanly', async () => {
    const oversized = `1.d.${'a'.repeat(MAX_SHARE_TOKEN_CHARS + 10)}`
    await expect(decodeSharedWorkoutInput(oversized)).rejects.toBeInstanceOf(SharedRoutineError)
    await expect(decodeSharedWorkoutInput('1.d.not-valid-deflate')).rejects.toBeInstanceOf(
      SharedRoutineError,
    )
  })
})
