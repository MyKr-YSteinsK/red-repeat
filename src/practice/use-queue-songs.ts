import { useEffect, useEffectEvent, useState } from 'react'
import type { Catalog, CatalogEdition } from '../library/runtime-schema'
import type { RuntimeClient } from '../runtime/runtime-client'
import type { SongDownloadState } from '../pwa/song-download'
import type { AssembledSongEdition } from '../runtime/song-edition'
import { createPracticeIndex, type PracticeIndex } from './practice-scope'
import type { PracticeQueueItem } from './practice-queue'
import { loadValidatedSongContext } from './validated-song-context'

type QueueSong = {
  edition: CatalogEdition
  snapshot?: string
  model?: AssembledSongEdition
  index?: PracticeIndex
}

type Downloads = Readonly<Record<string, SongDownloadState>>

function snapshotUrl(download: SongDownloadState | undefined) {
  return download?.status === 'installed' ? download.editionUrl : undefined
}

// Validate only while the list is visible. Moving a line cannot invalidate a
// song, and repeated lines share a single manifest check and assembled model.
export function useQueueSongs(
  items: readonly PracticeQueueItem[],
  catalog: Catalog,
  downloads: Downloads,
  client: RuntimeClient,
) {
  const [songs, setSongs] = useState<ReadonlyMap<string, QueueSong>>(new Map())
  const [attempt, setAttempt] = useState(0)
  const getValidated = useEffectEvent(() => songs)
  // Ignore reordering, unrelated downloads, and the initial transition from
  // unknown to not-installed. Only a different active snapshot needs a read.
  const sources = JSON.stringify([...new Set(items.map(item => item.songId))]
    .sort().map(id => [id, snapshotUrl(downloads[id]) ?? null]))

  useEffect(() => {
    const pending: [string, string | null][] = JSON.parse(sources)
    if (!pending.length) return
    const validated = getValidated()
    const controller = new AbortController()
    const { signal } = controller
    async function worker() {
      while (!signal.aborted && pending.length) {
        const [id, snapshot] = pending.shift()!
        const edition = catalog.editions.find(song => song.songId === id)
        if (!edition) continue
        const previous = validated.get(id)
        if (previous?.edition === edition && previous.snapshot === (snapshot ?? undefined)) continue
        const result: QueueSong = { edition, snapshot: snapshot ?? undefined }
        try {
          const core = await loadValidatedSongContext(client, edition, { signal })
          result.index = createPracticeIndex(core.practice, core.timeline)
          result.model = core.assembled
        } catch {
          // A failed read says nothing about the saved line's validity.
        }
        if (!signal.aborted) setSongs(current => new Map(current).set(id, result))
      }
    }
    void Promise.all([worker(), worker(), worker()])
    return () => controller.abort()
  }, [sources, catalog, client, attempt])

  return {
    find(edition: CatalogEdition) {
      const song = songs.get(edition.songId)
      return song?.edition === edition && song.snapshot === snapshotUrl(downloads[edition.songId])
        ? song
        : undefined
    },
    retry(songId: string) {
      setSongs(current => {
        const next = new Map(current)
        next.delete(songId)
        return next
      })
      setAttempt(n => n + 1)
    },
  }
}
