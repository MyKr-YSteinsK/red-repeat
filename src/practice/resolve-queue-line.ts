import type { AssembledOccurrence, AssembledSongEdition } from '../runtime/song-edition'
import type { PracticeQueueItem } from './practice-queue'
import type { PracticeIndex } from './practice-scope'

// A preview and an actual entry must agree even when an older downloaded
// edition is still active. Never resolve by title, position or segment alone.
export function resolveQueueLine(
  item: PracticeQueueItem,
  model: AssembledSongEdition,
  index: PracticeIndex,
): AssembledOccurrence | undefined {
  const { edition } = model
  const line = model.occurrencesById[item.occurrenceId]
  if (
    item.songId !== edition.song.songId ||
    item.editionContentHash !== edition.contentHash ||
    item.audioSourceHash !== edition.audio.sourceHash ||
    item.timelineUrl !== edition.timelineUrl ||
    item.practiceUnitId !== index.unitIdByOccurrenceId.get(item.occurrenceId) ||
    item.segmentId !== line?.occurrence.segmentId
  ) return undefined
  return line
}
