import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = join(__dirname, '..')

const DATASET_MEDIA_BASE = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main'

const extractMediaSlug = (imageUrl = '', gifUrl = '') => {
  const imageMatch = imageUrl.match(/\/images\/([^/]+)\.jpg$/)
  if (imageMatch?.[1]) return imageMatch[1]
  const gifMatch = gifUrl.match(/\/videos\/([^/]+)\.gif$/)
  if (gifMatch?.[1]) return gifMatch[1]
  return imageUrl || gifUrl || ''
}

const mapDifficultyCode = (difficulty) => {
  if (difficulty === 'beginner') return 'b'
  if (difficulty === 'advanced') return 'a'
  return 'i'
}

const extractJsonBlock = (source, markerStart, markerEnd) => {
  const startIdx = source.indexOf(markerStart)
  const endIdx = source.lastIndexOf(markerEnd)
  if (startIdx < 0 || endIdx < 0) {
    throw new Error(`Could not locate JSON block between ${markerStart} and ${markerEnd}`)
  }
  return JSON.parse(source.slice(startIdx + markerStart.length - 1, endIdx + 1))
}

const datasetSourcePath = join(rootDir, 'src/data/generatedDatasetExercises.ts')
const coreMapSourcePath = join(rootDir, 'src/data/coreExerciseMediaMap.ts')
const compactDatasetOutPath = join(rootDir, 'public/data/exercises-dataset.min.json')

const datasetSource = readFileSync(datasetSourcePath, 'utf8')
const datasetItems = extractJsonBlock(datasetSource, '= [', '];')

const compactItems = datasetItems.map((item) => [
  item.id,
  item.name,
  item.originalName ?? '',
  item.muscleGroup,
  item.category,
  item.equipment,
  mapDifficultyCode(item.difficulty),
  item.target ?? '',
  extractMediaSlug(item.imageUrl, item.gifUrl),
])

mkdirSync(dirname(compactDatasetOutPath), { recursive: true })
writeFileSync(
  compactDatasetOutPath,
  JSON.stringify({
    v: 1,
    base: DATASET_MEDIA_BASE,
    items: compactItems,
  }),
  'utf8',
)

const coreMapSource = readFileSync(coreMapSourcePath, 'utf8')
const coreMap = extractJsonBlock(coreMapSource, '= {', '};')

const coreSlugs = {}
for (const [id, entry] of Object.entries(coreMap)) {
  const slug = extractMediaSlug(entry.imageUrl, entry.gifUrl)
  if (slug) {
    coreSlugs[id] = slug
  }
}

const compactCoreMapTs = `// Generated compact mapping for core exercise media
export const DATASET_MEDIA_BASE = '${DATASET_MEDIA_BASE}'

export const buildDatasetMediaUrls = (
  mediaSlug: string,
  base: string = DATASET_MEDIA_BASE,
): { imageUrl: string; gifUrl: string } => {
  if (!mediaSlug) return { imageUrl: '', gifUrl: '' }
  if (/^https?:\\/\\//i.test(mediaSlug)) {
    return { imageUrl: mediaSlug, gifUrl: mediaSlug }
  }
  return {
    imageUrl: \`\${base}/images/\${mediaSlug}.jpg\`,
    gifUrl: \`\${base}/videos/\${mediaSlug}.gif\`,
  }
}

export const coreExerciseMediaSlugById: Record<string, string> = ${JSON.stringify(coreSlugs, null, 2)}
`

writeFileSync(coreMapSourcePath, compactCoreMapTs, 'utf8')

console.log(
  `Compacted ${compactItems.length} dataset items -> ${compactDatasetOutPath} and ${Object.keys(coreSlugs).length} core media slugs -> ${coreMapSourcePath}`,
)
