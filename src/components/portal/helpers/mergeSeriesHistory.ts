import type { SeriesHistoryEntry } from './portalTypes'

const setKey = (entry: SeriesHistoryEntry) =>
  JSON.stringify([entry.dateKey, entry.exerciseKey, entry.stepId])

/** The cloud and local history use different ids for the same completed set. */
export const mergeSeriesHistory = (
  local: SeriesHistoryEntry[],
  remote: SeriesHistoryEntry[],
): SeriesHistoryEntry[] => {
  const sets = new Map(local.map((entry) => [setKey(entry), entry]))
  for (const entry of remote) {
    const key = setKey(entry)
    const previous = sets.get(key)
    sets.set(key, previous ? { ...entry, target: previous.target || entry.target } : entry)
  }
  return [...sets.values()]
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
    .slice(0, 1200)
}
