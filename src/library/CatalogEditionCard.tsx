import { CatalogCover } from './CatalogCover'
import { createEditionHref } from '../navigation'
import type { SongDownloadState } from '../pwa/song-download'
import type { SongDownloadTaskSnapshot } from '../pwa/song-download-tasks'
import type { RuntimeClient } from '../runtime/runtime-client'
import type { CatalogEdition } from './runtime-schema'
import { SWIPE_REVEAL_MAX_PX, useSwipeReveal } from './use-swipe-reveal'

export function CatalogEditionCard({
  edition,
  downloadEdition,
  runtimeClient,
  download,
  task,
  isRemoving,
  isDownloadAvailable,
  onDownload,
  onCancelDownload,
  onRemove,
  onBeforeNavigate,
  isSwipeOpen,
  onSwipeOpen,
  onSwipeClose,
}: {
  edition: CatalogEdition
  downloadEdition: CatalogEdition
  runtimeClient: RuntimeClient
  download: SongDownloadState
  task?: SongDownloadTaskSnapshot
  isRemoving: boolean
  isDownloadAvailable: boolean
  onDownload: (edition: CatalogEdition) => void
  onCancelDownload: (songId: string) => void
  onRemove: (edition: CatalogEdition) => void
  onBeforeNavigate: () => void
  isSwipeOpen: boolean
  onSwipeOpen: () => void
  onSwipeClose: () => void
}) {
  const isInstalled = download.status === 'installed'
  const coverUrl =
    isInstalled && download.snapshotEdition
      ? download.snapshotEdition.coverUrl
      : edition.coverUrl
  const swipe = useSwipeReveal({
    enabled: isInstalled,
    open: isSwipeOpen,
    onOpen: onSwipeOpen,
    onClose: onSwipeClose,
  })

  return (
    <article
      className="catalog-entry"
      data-song-id={edition.songId}
      data-swipe-open={isSwipeOpen ? 'true' : undefined}
    >
      <div className="catalog-entry-swipe">
        <div className="catalog-delete-tray" style={{ width: SWIPE_REVEAL_MAX_PX }}>
          {isInstalled ? (
            <button
              className="catalog-delete-button"
              type="button"
              disabled={isRemoving}
              aria-label={`${isRemoving ? '正在移除下载' : '移除下载'} ${edition.title}`}
              onFocus={onSwipeOpen}
              onClick={() => onRemove(edition)}
            >
              {isRemoving ? '移除中…' : '移除下载'}
            </button>
          ) : null}
        </div>
        <div
          className="catalog-entry-surface"
          {...swipe}
        >
          <div className="catalog-entry-main">
            <a
              className="catalog-entry-link"
              href={createEditionHref(edition.songId, window.location)}
              aria-label={`打开 ${edition.title}`}
              onClick={onBeforeNavigate}
            >
              <CatalogCover
                className="catalog-cover"
                src={runtimeClient.resolveAsset(coverUrl)}
                loading="lazy"
              />
              <span className="catalog-copy">
                <span className="catalog-title">{edition.title}</span>
                <span className="catalog-artist">{edition.artist}</span>
                {edition.album || edition.year !== undefined ? (
                  <span className="catalog-meta">
                    {edition.album ?? ''}
                    {edition.album && edition.year !== undefined ? ' / ' : ''}
                    {edition.year ?? ''}
                  </span>
                ) : null}
              </span>
            </a>
            <CatalogDownloadSlot
              edition={edition}
              downloadEdition={downloadEdition}
              download={download}
              task={task}
              isRemoving={isRemoving}
              isDownloadAvailable={isDownloadAvailable}
              onDownload={onDownload}
              onCancelDownload={onCancelDownload}
            />
          </div>
        </div>
      </div>
    </article>
  )
}

function CatalogDownloadSlot({
  edition,
  downloadEdition,
  download,
  task,
  isRemoving,
  isDownloadAvailable,
  onDownload,
  onCancelDownload,
}: {
  edition: CatalogEdition
  downloadEdition: CatalogEdition
  download: SongDownloadState
  task?: SongDownloadTaskSnapshot
  isRemoving: boolean
  isDownloadAvailable: boolean
  onDownload: (edition: CatalogEdition) => void
  onCancelDownload: (songId: string) => void
}) {
  const runningDownload = task?.kind === 'download' && task.status === 'running'
    ? task
    : undefined
  const removing = isRemoving || task?.kind === 'remove'
  const taskResult = task?.kind === 'download' && task.status !== 'running'
    ? task.resultState
    : undefined
  const currentDownload = taskResult ?? download
  const isInstalled = currentDownload.status === 'installed'
  const failed = currentDownload.status === 'failed' || task?.status === 'failed'
  const progressMessage = runningDownload
    ? downloadProgressMessage(runningDownload)
    : undefined
  const canRetryUpdate = Boolean(
    task?.kind === 'download' &&
      (task.status === 'cancelled' || task.status === 'failed') &&
      task.resultState.status === 'installed' &&
      task.resultState.editionUrl !== task.editionUrl,
  )
  const action = canRetryUpdate
    ? failed ? '重试更新' : '下载更新'
    : failed ? '重试' : '下载'
  let feedback = currentDownload.errorMessage
  if (task?.status === 'cancelled') {
    feedback = isInstalled ? '已取消更新，原离线版本仍可用。' : '下载已取消。'
  } else if (task?.status === 'failed') {
    feedback = task.message ?? '下载失败，请检查网络后重试。'
  }
  const announcement = removing
    ? '正在移除离线歌曲'
    : runningDownload
      ? downloadProgressAnnouncement(runningDownload.phase)
      : task?.status === 'completed' && isInstalled
        ? '下载完成，已可离线播放。'
        : feedback

  return (
    <>
      <div className="catalog-download-slot">
        {removing ? (
          <span className="catalog-download-state">正在移除…</span>
        ) : isInstalled && !runningDownload && !canRetryUpdate ? (
          <span
            className="catalog-download-state"
            data-installed
            aria-label={`已下载 ${edition.title}`}
          >
            已下载
          </span>
        ) : runningDownload || isDownloadAvailable || canRetryUpdate ? (
          <button
            className="catalog-download-button"
            title={runningDownload ? undefined : action}
            type="button"
            aria-label={runningDownload
              ? `取消下载 ${edition.title}`
              : `${action} ${downloadEdition.title}`}
            onClick={(event) => {
              event.stopPropagation()
              if (runningDownload) onCancelDownload(edition.songId)
              else onDownload(downloadEdition)
            }}
          >
            {runningDownload ? '取消' : action === '下载' ? (
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
              </svg>
            ) : action}
          </button>
        ) : (
          <span className="catalog-download-state" aria-label="当前环境不支持离线下载">
            离线下载不可用
          </span>
        )}
      </div>
      {runningDownload ? (
        <div className="catalog-download-feedback">
          <span>{isInstalled ? `已下载 · ${progressMessage}` : progressMessage}</span>
          <progress
            className="catalog-download-progress"
            aria-label={runningDownload.totalResources === undefined
              ? `正在准备 ${edition.title} 的下载资源`
              : `下载 ${edition.title} 的资源核验进度`}
            value={runningDownload.totalResources === undefined
              ? undefined
              : runningDownload.completedResources}
            max={runningDownload.totalResources}
          />
        </div>
      ) : feedback && !removing ? (
        <span
          className="catalog-download-feedback catalog-download-error"
          data-cancelled={task?.status === 'cancelled' || undefined}
        >
          {feedback}
        </span>
      ) : null}
      <span className="catalog-download-announcement" aria-live="polite" aria-atomic="true">
        {announcement ? `${edition.title}，${announcement}` : ''}
      </span>
    </>
  )
}

function downloadProgressMessage(
  task: Extract<SongDownloadTaskSnapshot, { kind: 'download' }>,
): string {
  if (task.phase === 'preparing') {
    return '正在准备资源…'
  }
  if (task.phase === 'downloading' && task.totalResources !== undefined) {
    return `已核验 ${task.completedResources}/${task.totalResources} 项`
  }
  return task.phase === 'verifying'
    ? '正在校验完整快照…'
    : '正在完成离线快照…'
}

function downloadProgressAnnouncement(
  phase: Extract<SongDownloadTaskSnapshot, { kind: 'download' }>['phase'],
): string {
  return phase === 'preparing'
    ? '正在准备下载资源'
    : phase === 'downloading'
      ? '正在核验并下载资源'
      : phase === 'verifying'
        ? '正在校验完整离线快照'
        : '正在提交完整离线快照'
}
