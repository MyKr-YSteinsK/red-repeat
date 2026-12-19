import { CatalogCover } from '../library/CatalogCover'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Catalog } from '../library/runtime-schema'
import { createPracticeQueueHref } from '../navigation'
import { prefersReducedMotion } from '../navigation/stable-context-transition'
import type { SongDownloadState } from '../pwa/song-download'
import type { RuntimeClient } from '../runtime/runtime-client'
import {
  movePracticeQueueItem,
  readPracticeQueueStatus,
  removePracticeQueueItem,
} from './practice-queue'
import { resolveQueueLine } from './resolve-queue-line'
import { useQueueSongs } from './use-queue-songs'

type QueueState = ReturnType<typeof readPracticeQueueStatus>
type Action = 'up' | 'down' | 'remove'

export function PracticeQueuePanel({
  catalog,
  runtimeClient,
  downloads,
  editing,
  state,
  onAction,
  onChange,
  onBeforeNavigate,
}: {
  catalog: Catalog
  runtimeClient: RuntimeClient
  downloads: Readonly<Record<string, SongDownloadState>>
  editing: boolean
  state: QueueState
  onAction: () => void
  onChange: (next: QueueState) => void
  onBeforeNavigate: (entry: HTMLElement) => void
}) {
  const items = state.queue.items
  const songs = useQueueSongs(items, catalog, downloads, runtimeClient)
  const panel = useRef<HTMLDivElement>(null)
  const pending = useRef<{ id?: string; action: Action } | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    const request = pending.current
    if (!request || !panel.current) return
    pending.current = null
    const row = [...panel.current.querySelectorAll<HTMLElement>('[data-queue-item-id]')]
      .find(el => el.dataset.queueItemId === request.id)
    if (!row) {
      panel.current.closest('.catalog-section')?.querySelector<HTMLElement>('.practice-queue-toggle')?.focus()
      return
    }
    // A boundary disables the previous arrow. Never move focus to a different
    // item's remove button, including after an item disappears.
    const target = request.action === 'remove' ? row
      : row.querySelector<HTMLElement>(`[data-move="${request.action}"]:enabled`) ??
        row.querySelector<HTMLElement>('[data-move]:enabled') ?? row
    target.focus({ preventScroll: true })
    const header = panel.current.previousElementSibling?.getBoundingClientRect()
    const box = row.getBoundingClientRect()
    if (box.top < (header?.bottom ?? 0) || box.bottom > window.innerHeight) {
      row.scrollIntoView?.({ block: 'nearest', behavior: 'instant' })
    }
    if (!prefersReducedMotion() && request.action !== 'remove') {
      row.animate?.([{ backgroundColor: 'var(--color-selected)' }, { backgroundColor: 'transparent' }],
        { duration: 420, easing: 'ease-out' })
    }
  }, [items])

  function change(index: number, action: Action) {
    onAction()
    const { id } = items[index]
    const success = action === 'remove'
      ? removePracticeQueueItem(id)
      : movePracticeQueueItem(id, action === 'up' ? -1 : 1)
    const next = readPracticeQueueStatus()
    const position = next.queue.items.findIndex(item => item.id === id)
    const expected = action === 'remove' ? -1 : index + (action === 'up' ? -1 : 1)
    if (!success || next.invalid || position !== expected) {
      setError('未能保存更改，请检查本机存储后重试。')
      setNotice('')
    } else {
      setError('')
      const neighbor = next.queue.items[Math.min(index, next.queue.items.length - 1)]
      pending.current = { id: action === 'remove' ? neighbor?.id : id, action }
      setNotice(action === 'remove' ? '已移出待练' : `已移至第 ${position + 1} 项`)
    }
    onChange(next)
  }

  return (
    <div className="practice-queue-panel" ref={panel}>
      <span className="practice-sr-only" role="status">{notice}</span>
      {error && <p className="practice-queue-error" role="alert">{error}</p>}
      {state.invalid ? (
        <p className="practice-queue-status" role="alert">
          本机待练数据无法验证，已保留原数据；请先导出个人备份以便检查。
        </p>
      ) : !items.length ? (
        <p className="practice-queue-status">在学唱或全曲选中一句，点「＋待练」即可收在这里。</p>
      ) : (
        <ol className="practice-queue-list">
          {items.map((item, index) => {
            const edition = catalog.editions.find(song => song.songId === item.songId)
            const song = edition && songs.find(edition)
            const line = song?.model && song.index && resolveQueueLine(item, song.model, song.index)
            const source = song?.model?.catalogEdition ?? edition
            const title = source?.title ?? '曲库中已无此歌'
            const unit = song?.index?.unitsById.get(item.practiceUnitId)
            const info = line && unit && song.index
              ? `${title} · 第 ${song.index.units.indexOf(unit) + 1} 段 ${unit.occurrenceIds.indexOf(item.occurrenceId) + 1} 句`
              : !edition ? '无法打开' : !song ? '正在核对…' : !song.model ? '加载失败' : '版本或歌词已变化'
            const content = (
              <>
                {source && <CatalogCover src={runtimeClient.resolveAsset(source.coverUrl)} loading="lazy" />}
                <span className="practice-queue-copy">
                  <strong lang={line ? 'ja' : undefined}>{line?.segment.lyrics ?? title}</strong>
                  <span>{info}</span>
                </span>
              </>
            )
            return (
              <li key={item.id} tabIndex={-1} className="practice-queue-entry" data-queue-item-id={item.id}>
                {line ? (
                  <a className="practice-queue-open"
                    href={createPracticeQueueHref(item.songId, item.id, window.location)}
                    aria-label={`学唱 ${info}：${line.segment.lyrics}`}
                    onClick={event => onBeforeNavigate(event.currentTarget.closest('li')!)}
                  >
                    {content}
                    <span className="queue-chevron" aria-hidden="true" />
                  </a>
                ) : (
                  <div className="practice-queue-unavailable" aria-busy={Boolean(edition && !song)}>
                    {content}
                    {song && !song.model && (
                      <button type="button" aria-label={`重试 ${title} 的待练歌词`}
                        onClick={event => {
                          onAction()
                          event.currentTarget.closest('li')?.focus({ preventScroll: true })
                          songs.retry(item.songId)
                        }}>重试</button>
                    )}
                  </div>
                )}
                {editing && (
                  <div className="practice-queue-entry-actions">
                    <button type="button" aria-label={`待练第 ${index + 1} 项上移`} data-move="up"
                      disabled={index === 0} onClick={() => change(index, 'up')}>上移</button>
                    <button type="button" aria-label={`待练第 ${index + 1} 项下移`} data-move="down"
                      disabled={index === items.length - 1} onClick={() => change(index, 'down')}>下移</button>
                    <button type="button" aria-label={`移出待练第 ${index + 1} 项：${title}`}
                      onClick={() => change(index, 'remove')}>移出待练</button>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
