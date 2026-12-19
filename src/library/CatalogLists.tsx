import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { PracticeQueuePanel } from '../practice/PracticeQueuePanel'
import { PRACTICE_QUEUE_STORAGE_KEY, readPracticeQueueStatus } from '../practice/practice-queue'
import type { SongDownloadState } from '../pwa/song-download'
import type { RuntimeClient } from '../runtime/runtime-client'
import type { Catalog } from './runtime-schema'
import './catalog-lists.css'

export function CatalogLists({
  catalog,
  songCount,
  runtimeClient,
  downloads,
  title,
  filter,
  queueOpen,
  onQueueChange,
  onQueueEntry,
  children,
  onClick,
}: {
  catalog: Catalog
  songCount: number
  runtimeClient: RuntimeClient
  downloads: Readonly<Record<string, SongDownloadState>>
  title: string
  filter: ReactNode
  queueOpen: boolean
  onQueueChange: (open: boolean) => void
  onQueueEntry: (entry: HTMLElement) => void
  children: ReactNode
  onClick: (event: MouseEvent<HTMLDivElement>) => void
}) {
  const [state, setState] = useState(readPracticeQueueStatus)
  const [editing, setEditing] = useState(false)
  const count = state.queue.items.length
  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (!event.key || event.key === PRACTICE_QUEUE_STORAGE_KEY) {
        setState(readPracticeQueueStatus())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  function switchList(open: boolean) {
    if (open === queueOpen) return
    setEditing(false)
    onQueueChange(open)
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' })
  }

  return (
    <section className="catalog-section" data-list={queueOpen ? 'queue' : 'songs'} aria-labelledby="catalog-list-title">
      <h2 id="catalog-list-title" className="practice-sr-only">{queueOpen ? '待练队列' : title}</h2>
      <div className="catalog-section-heading">
        <div className="catalog-view-switch" role="group" aria-label="曲库视图">
          <button type="button" aria-pressed={!queueOpen} onClick={() => switchList(false)}>
            歌曲<span>{songCount}</span>
          </button>
          <button className="practice-queue-toggle" type="button"
            aria-pressed={queueOpen} onClick={() => switchList(true)}>
            待练<span>{state.invalid ? '!' : count}</span>
          </button>
        </div>
        {queueOpen ? count > 0 && (
          <button type="button" className="practice-queue-edit"
            onClick={() => {
              onQueueChange(true)
              setEditing(!editing)
            }}>
            {editing ? '完成' : '整理'}
          </button>
        ) : filter}
      </div>
      {queueOpen ? (
        <PracticeQueuePanel
          catalog={catalog}
          runtimeClient={runtimeClient}
          downloads={downloads}
          editing={editing}
          state={state}
          onAction={() => onQueueChange(true)}
          onChange={setState}
          onBeforeNavigate={onQueueEntry}
        />
      ) : (
        <div className="catalog-list" aria-label={title} onClick={onClick}>
          {children}
        </div>
      )}
    </section>
  )
}
