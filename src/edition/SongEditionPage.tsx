import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getAudioEngine } from '../audio/audio-engine'
import type { RuntimeSongEditionCore } from '../runtime/song-edition-loader'
import { SongEntryStatus } from './SongEntryStatus'
import { SongPlaybackSession } from './song-playback-session'
import { SongPlaybackContext } from './song-playback-context'
import { LyricDisplayPreferencesProvider } from './LyricDisplayPreferences'
import { readPracticePlaybackRate } from '../practice/practice-rate'
import { createPracticeIndex } from '../practice/practice-scope'
import {
  isResumeIdentityCompatible,
  readResumeContext,
  saveResumeContext,
  type ResumeContext,
  type ResumeMode,
} from '../practice/resume-context'
import { addPracticeQueueItem, readPracticeQueueStatus } from '../practice/practice-queue'
import type { PracticeQueueItem } from '../practice/practice-queue'
import { createPracticeQueueHref, createTimingDebuggerHref } from '../navigation'
import { readPracticeResumeMetadata } from '../practice/practice-state'
import type { AudioEngine } from '../audio/audio-engine'
import type { CatalogEdition } from '../library/runtime-schema'
import {
  RuntimeClient,
  RuntimeClientError,
} from '../runtime/runtime-client'
import { visibleLyricTop } from './lyric-viewport'
import { prefersReducedMotion } from '../navigation/stable-context-transition'
import { FullSongWorkspace } from './FullSongWorkspace'
import { PracticeWorkspace } from './PracticeWorkspace'
import { ExplainWorkspace } from './ExplainWorkspace'
import { useSongEditionCore, type PreparedSongEditionLoad } from './use-song-edition-core'

type SongEditionTab = ResumeMode

interface PracticeNavigationIntent {
  practiceUnitId: string
  occurrenceId: string
}

interface RelatedExplainIntent {
  segmentId: string
  occurrenceId: string
}

interface RelatedLyricAnchor {
  occurrenceId: string
  top: number
}

interface ResumePracticeTarget {
  practiceUnitId: string
  occurrenceId: string
}

export interface SongEditionPageProps {
  catalogEdition: CatalogEdition
  runtimeClient: RuntimeClient
  homeHref: string
  audioEngine?: AudioEngine
  preparedLoad?: PreparedSongEditionLoad
  continueLastRequested?: boolean
  practiceQueueItemId?: string
}

export function SongEditionPage({
  catalogEdition,
  runtimeClient,
  homeHref,
  audioEngine,
  preparedLoad,
  continueLastRequested,
  practiceQueueItemId,
}: SongEditionPageProps) {
  const [retryKey, setRetryKey] = useState(0)
  const state = useSongEditionCore(runtimeClient, catalogEdition, retryKey, preparedLoad)

  const entry = state.status === 'ready'
    ? resolveEntryContext(state.core, continueLastRequested, practiceQueueItemId)
    : undefined

  useLayoutEffect(() => {
    // A direct swap from a long catalog can carry its scroll offset into the
    // new page. A full-song resume already positions its own selected row.
    if (entry?.fullSongOccurrenceId || (!preparedLoad && (state.status !== 'ready' || window.scrollY > 0))) return
    const top = continueLastRequested || practiceQueueItemId ? 0 : catalogEntryTop()
    if (Math.abs(window.scrollY - top) > .5) window.scrollTo({ top, behavior: 'auto' })
  }, [preparedLoad, state.status, entry?.fullSongOccurrenceId, continueLastRequested, practiceQueueItemId])

  if (state.status !== 'ready' || !entry) {
    return (
      <SongEntryStatus
        homeHref={homeHref}
        edition={catalogEdition}
        cover={runtimeClient.resolveAsset(catalogEdition.coverUrl)}
        failure={state.status === 'error' ? {
          message: describeEditionError(state.error),
          onRetry: () => setRetryKey(value => value + 1),
        } : undefined}
      />
    )
  }

  return (
    <ReadySongEdition
      key={playbackIdentity(state.core.edition)}
      core={state.core}
      runtimeClient={runtimeClient}
      homeHref={homeHref}
      audioEngine={audioEngine}
      initialTab={entry.tab}
      initialPracticeTarget={entry.practiceTarget}
      initialFullSongOccurrenceId={entry.fullSongOccurrenceId}
      initialExplainFeatureId={entry.explainFeatureId}
      entryMessage={entry.message}
      activeQueueItemId={entry.activeQueueItemId}
      nextQueueItem={entry.nextQueueItem}
    />
  )
}

function ReadySongEdition({ core, runtimeClient, homeHref, audioEngine, initialTab,
  initialPracticeTarget, initialFullSongOccurrenceId, initialExplainFeatureId,
  entryMessage, activeQueueItemId, nextQueueItem,
}: {
  core: RuntimeSongEditionCore
  runtimeClient: RuntimeClient
  homeHref: string
  audioEngine?: AudioEngine
  initialTab: SongEditionTab
  initialPracticeTarget?: ResumePracticeTarget
  initialFullSongOccurrenceId?: string
  initialExplainFeatureId?: string
  entryMessage?: string
  activeQueueItemId?: string
  nextQueueItem?: PracticeQueueItem
}) {
  const [tab, setTab] = useState<SongEditionTab>(initialTab)
  const [practiceNavigationRequest, setPracticeNavigationRequest] = useState<PracticeNavigationIntent | undefined>()
  const [relatedExplainIntent, setRelatedExplainIntent] = useState<RelatedExplainIntent | undefined>()
  const [explainSourceMode, setExplainSourceMode] = useState<Exclude<SongEditionTab, 'explain'> | undefined>()
  const [coverViewerOpen, setCoverViewerOpen] = useState(false)
  const coverTriggerRef = useRef<HTMLButtonElement | null>(null)
  const coverViewerRef = useRef<HTMLDialogElement | null>(null)
  const coverViewerWasOpenRef = useRef(false)

  useLayoutEffect(() => {
    if (!coverViewerOpen) {
      if (coverViewerWasOpenRef.current) {
        coverViewerWasOpenRef.current = false
        coverTriggerRef.current?.focus({ preventScroll: true })
      }
      return
    }

    coverViewerWasOpenRef.current = true
    const dialog = coverViewerRef.current!
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setCoverViewerOpen(false)
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    dialog.showModal()

    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [coverViewerOpen])

  const engine = audioEngine ?? (typeof Audio === 'undefined' ? null : getAudioEngine())
  const timingDebuggerHref = (occurrenceId: string): string =>
    createTimingDebuggerHref(core.edition.song.songId, window.location, occurrenceId, {
      returnToEdition: true,
    })
  const sourceUrl = runtimeClient.resolveAsset(core.edition.audio.url)
  const identity = playbackIdentity(core.edition)
  const session = useMemo(
    () => engine ? new SongPlaybackSession(
      identity, sourceUrl, engine, readPracticePlaybackRate(core.edition.song.songId),
    ) : null,
    [engine, identity, sourceUrl, core.edition.song.songId],
  )
  const context = useMemo(() => ({ session, views: new Map<string, unknown>() }), [session])
  useEffect(() => {
    session?.activate()
    return () => session?.close()
  }, [session])
  const timingRef = useRef(core.timingProvider)
  useEffect(() => {
    if (timingRef.current !== core.timingProvider) {
      session?.invalidateTiming()
      timingRef.current = core.timingProvider
    }
  }, [core.timingProvider, session])
  const pageRef = useRef<HTMLElement>(null)
  const scrollByMode = useRef(new Map<SongEditionTab, number>())
  const explainSourceAnchor = useRef<RelatedLyricAnchor | undefined>(undefined)
  const pendingSourceReturn = useRef<RelatedLyricAnchor | undefined>(undefined)
  const saveResume = (mode: ResumeMode, target: Partial<Pick<ResumeContext, 'occurrenceId' | 'practiceUnitId' | 'featureId'>> = {}): void => {
    saveResumeContext({
      schemaVersion: 1,
      songId: core.edition.song.songId,
      editionContentHash: core.edition.contentHash,
      audioSourceHash: core.edition.audio.sourceHash,
      timelineUrl: core.edition.timelineUrl,
      mode,
      updatedAt: Date.now(),
      ...target,
    })
  }
  const changeTab = (next: SongEditionTab): void => {
    if (tab === next) return
    scrollByMode.current.set(tab, window.scrollY)
    const previous = readResumeContext()
    const identity = {
      songId: core.edition.song.songId,
      editionContentHash: core.edition.contentHash,
      audioSourceHash: core.edition.audio.sourceHash,
      timelineUrl: core.edition.timelineUrl,
    }
    saveResume(next, previous && isResumeIdentityCompatible(previous, identity)
      ? { occurrenceId: previous.occurrenceId, practiceUnitId: previous.practiceUnitId, featureId: previous.featureId }
      : {})
    if (tab === 'explain') session?.cancelPreview()
    setTab(next)
  }
  const addToPracticeQueue = (assembledOccurrence: import('../runtime/song-edition').AssembledOccurrence): 'added' | 'duplicate' | 'full' | 'unavailable' => {
    const practiceUnitId = createPracticeIndex(core.practice, core.timeline)
      .unitIdByOccurrenceId.get(assembledOccurrence.occurrence.id)
    if (!practiceUnitId) return 'unavailable'
    return addPracticeQueueItem({
      songId: core.edition.song.songId,
      editionContentHash: core.edition.contentHash,
      audioSourceHash: core.edition.audio.sourceHash,
      timelineUrl: core.edition.timelineUrl,
      practiceUnitId,
      occurrenceId: assembledOccurrence.occurrence.id,
      segmentId: assembledOccurrence.segment.id,
    })
  }
  const showRelatedExplain = (mode: Exclude<SongEditionTab, 'explain'>, occurrenceId: string, segmentId: string): void => {
    const row = findReadingRow(pageRef.current, occurrenceId)
    explainSourceAnchor.current = row ? { occurrenceId, top: row.getBoundingClientRect().top } : undefined
    setExplainSourceMode(mode)
    setRelatedExplainIntent({ occurrenceId, segmentId })
    changeTab('explain')
  }
  const returnToExplainSource = (): void => {
    if (!explainSourceMode) return
    setRelatedExplainIntent(undefined)
    const sourceMode = explainSourceMode
    pendingSourceReturn.current = explainSourceAnchor.current
    setExplainSourceMode(undefined)
    changeTab(sourceMode)
  }
  useLayoutEffect(() => {
    if (scrollByMode.current.size === 0) return
    const anchor = pendingSourceReturn.current
    pendingSourceReturn.current = undefined
    const row = anchor ? findReadingRow(pageRef.current, anchor.occurrenceId) : undefined
    const target = row?.querySelector<HTMLElement>('.full-song-original, .practice-original')
    let top = scrollByMode.current.get(tab) ?? 0
    if (row && anchor) {
      const rowTop = row.getBoundingClientRect().top
      const rect = (target ?? row).getBoundingClientRect()
      const wanted = anchor.top + (rect.top - rowTop)
      top = Math.max(0, window.scrollY + rect.top - visibleLyricTop(rect, wanted))
    }
    if (Math.abs(window.scrollY - top) > 0.5) window.scrollTo({ top, behavior: 'auto' })
    target?.focus({ preventScroll: true })
  }, [tab])
  const song = core.edition.song
  const album = song.album === song.title ? undefined : song.album
  // Use the verified snapshot's thumbnail for both the small sleeve and its
  // blurred backdrop. The viewer still gets the larger edition artwork.
  const thumbnail = runtimeClient.resolveAsset(core.catalogEdition.coverUrl)
  return (
    <SongPlaybackContext.Provider value={context}>
      <LyricDisplayPreferencesProvider>
        <main
          ref={pageRef}
          className="song-edition is-practice-page"
          aria-labelledby="song-title"
          data-mode={tab}
        >
          <header className="practice-page-header">
            <div className="practice-page-identity">
              <img
                className="edition-cover-wash"
                alt=""
                src={thumbnail}
              />
              <a className="text-link return-link" href={homeHref}>
                <span>返回曲库</span>
              </a>
              <div className="practice-page-song">
                <h1 id="song-title">{song.title}</h1>
                <p className="practice-page-artist">
                  {song.artist}
                  {song.year !== undefined && <span className="practice-page-year"> · {song.year}</span>}
                </p>
                {album && <p className="practice-page-meta">{album}</p>}
              </div>
              <button
                ref={coverTriggerRef}
                className="practice-page-cover-trigger"
                type="button"
                aria-label={`查看${song.title}封面大图`}
                aria-haspopup="dialog"
                aria-expanded={coverViewerOpen}
                onClick={() => setCoverViewerOpen(true)}
              >
                <img
                  className="practice-page-cover"
                  src={thumbnail}
                  alt=""
                />
              </button>
            </div>
          </header>
          <div className="practice-page-tools" data-source-return={tab === 'explain' && !!explainSourceMode}>
            <SongModeNav mode={tab} onSelect={next => {
              if (next === 'practice') setPracticeNavigationRequest(undefined)
              if (next !== 'explain') {
                setRelatedExplainIntent(undefined)
                setExplainSourceMode(undefined)
              }
              changeTab(next)
            }} />
            {tab === 'explain' && explainSourceMode ? (
              <button className="explain-return-source" type="button" onClick={returnToExplainSource}>
                <span aria-hidden="true">‹</span> 返回来源位置
              </button>
            ) : null}
          </div>

          {entryMessage ? <p className="song-entry-message" role="status">{entryMessage}</p> : null}

          {tab === 'practice' ? (
            <PracticeWorkspace
              key={core.edition.contentHash}
              model={core.assembled}
              runtimeClient={runtimeClient}
              audioEngine={audioEngine}
              requestedPracticeIntent={practiceNavigationRequest}
              initialPracticeTarget={initialPracticeTarget}
              onRequestedPracticeIntentConsumed={() => setPracticeNavigationRequest(undefined)}
              onResumePosition={({ practiceUnitId, occurrenceId }) => saveResume('practice', { practiceUnitId, occurrenceId })}
              onShowRelatedExplain={(occurrenceId, segmentId) => showRelatedExplain('practice', occurrenceId, segmentId)}
              createTimingDebuggerHref={timingDebuggerHref}
              onAddToQueue={addToPracticeQueue}
              activeQueueItemId={activeQueueItemId}
              nextQueueHref={nextQueueItem
                ? createPracticeQueueHref(nextQueueItem.songId, nextQueueItem.id, window.location)
                : undefined}
            />
          ) : tab === 'all' ? (
            <FullSongWorkspace
              model={core.assembled}
              runtimeClient={runtimeClient}
              audioEngine={audioEngine}
              initialOccurrenceId={initialFullSongOccurrenceId}
              onStartPracticeUnit={(practiceUnitId, occurrenceId) => {
                setPracticeNavigationRequest({ practiceUnitId, occurrenceId })
                changeTab('practice')
              }}
              onShowRelatedExplain={(occurrenceId, segmentId) => showRelatedExplain('all', occurrenceId, segmentId)}
              createTimingDebuggerHref={timingDebuggerHref}
              onAddToQueue={addToPracticeQueue}
              onResumeOccurrence={(occurrenceId) => saveResume('all', { occurrenceId })}
            />
          ) : (
            <ExplainWorkspace
              model={core.assembled}
              runtimeClient={runtimeClient}
              audioEngine={audioEngine}
              initialFeatureId={initialExplainFeatureId}
              relatedContext={relatedExplainIntent}
              onResumeFeature={(featureId) => saveResume('explain', { featureId })}
            />
          )}
          {coverViewerOpen ? (
            <dialog
              ref={coverViewerRef}
              className="cover-viewer-backdrop"
              aria-label={`${song.title}封面预览`}
              onClick={(event) => {
                if (event.target === event.currentTarget) setCoverViewerOpen(false)
              }}
              onCancel={(event) => {
                event.preventDefault()
                setCoverViewerOpen(false)
              }}
            >
              <div className="cover-viewer">
                <img className="cover-viewer-placeholder" alt="" src={thumbnail} />
                <button
                  type="button"
                  className="cover-viewer-close"
                  aria-label="关闭封面预览"
                  onClick={() => setCoverViewerOpen(false)}
                >×</button>
                <img
                  className="cover-viewer-image"
                  onError={(event) => { event.currentTarget.hidden = true }}
                  src={runtimeClient.resolveAsset(core.edition.artwork.coverLargeUrl)}
                  alt={`${song.title}封面大图`}
                />
              </div>
            </dialog>
          ) : null}
        </main>
      </LyricDisplayPreferencesProvider>
    </SongPlaybackContext.Provider>
  )
}

const modes = [['practice', '学唱'], ['all', '全曲'], ['explain', '讲解']] as const

function SongModeNav({ mode, onSelect }: {
  mode: SongEditionTab
  onSelect: (mode: SongEditionTab) => void
}) {
  // WebKit can consume the entire transition during the first typesetting
  // pass. Only the visual indicator waits for a frame, never the mode itself.
  const [indicator, setIndicator] = useState(mode)
  useLayoutEffect(() => {
    if (indicator === mode) return
    const frame = requestAnimationFrame(() => setIndicator(mode))
    return () => cancelAnimationFrame(frame)
  }, [indicator, mode])
  const visible = prefersReducedMotion() ? mode : indicator
  return (
    <nav className="edition-task-nav" aria-label="歌曲任务" data-indicator={visible}>
      {modes.map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={visible === id ? 'is-active' : ''}
          aria-current={mode === id ? 'page' : undefined}
          onClick={() => onSelect(id)}
        >
          {label}
        </button>
      ))}
    </nav>
  )
}

// On a short screen the global wordmark can take the space needed for the
// first line. Align the song header once before paint, keeping Back visible.
function catalogEntryTop(): number {
  const line = document.querySelector('.practice-original')?.getBoundingClientRect()
  const dock = document.querySelector('.practice-dock')?.getBoundingClientRect()
  if (!line || !dock || !line.height || line.right <= dock.left) return 0
  if (line.bottom + window.scrollY <= dock.top - 8) return 0

  const header = document.querySelector('.practice-page-identity')
  const shell = header?.closest('.app-shell')
  if (!header || !shell) return 0
  const inset = parseFloat(getComputedStyle(shell).paddingTop) || 0
  return Math.max(0, header.getBoundingClientRect().top + window.scrollY - inset)
}

function findReadingRow(page: HTMLElement | null, occurrenceId: string): HTMLElement | undefined {
  return Array.from(page?.querySelectorAll<HTMLElement>('[data-reading-anchor-id]') ?? [])
    .find((row) => row.dataset.readingAnchorId === occurrenceId)
}

function describeEditionError(error: unknown): string {
  if (error instanceof RuntimeClientError) {
    if (error.kind === 'offline-not-downloaded') {
      return '这首歌的当前版本尚未下载，离线时无法打开。'
    }
    if (error.kind === 'download-incomplete') {
      return '这首歌的本地下载不完整，请联网后重新下载。'
    }
    if (error.kind === 'json-parse' || error.kind === 'schema') {
      return '歌曲内容无法识别，请联网重试或重新下载。'
    }
    return '暂时读不到这首歌，请检查网络后重试。'
  }
  return '无法读取这首歌的内容，请重试。'
}

function playbackIdentity(edition: RuntimeSongEditionCore['edition']): string {
  return [edition.song.songId, edition.contentHash, edition.audio.sourceHash,
    edition.audio.runtimeHash, edition.timelineUrl].join(':')
}

function resolveEntryContext(
  core: RuntimeSongEditionCore,
  continueLastRequested?: boolean,
  practiceQueueItemId?: string,
): {
  tab: SongEditionTab
  practiceTarget?: ResumePracticeTarget
  activeQueueItemId?: string
  nextQueueItem?: PracticeQueueItem
  fullSongOccurrenceId?: string
  explainFeatureId?: string
  message?: string
} {
  const practiceIndex = createPracticeIndex(core.practice, core.timeline)
  if (practiceQueueItemId) {
    const queue = readPracticeQueueStatus()
    const item = queue.queue.items.find(({ id }) => id === practiceQueueItemId)
    if (queue.invalid || !item) {
      return { tab: 'practice', message: '待练项目无法验证，已安全打开普通学唱。' }
    }
    const matches = item.songId === core.edition.song.songId &&
      item.editionContentHash === core.edition.contentHash &&
      item.audioSourceHash === core.edition.audio.sourceHash &&
      item.timelineUrl === core.edition.timelineUrl &&
      item.practiceUnitId === practiceIndex.unitIdByOccurrenceId.get(item.occurrenceId) &&
      core.assembled.segmentsById[item.segmentId] !== undefined &&
      core.timeline.occurrences.some(({ id, segmentId }) =>
        id === item.occurrenceId && segmentId === item.segmentId,
      )
    return matches
      ? {
          tab: 'practice',
          practiceTarget: { practiceUnitId: item.practiceUnitId, occurrenceId: item.occurrenceId },
          activeQueueItemId: item.id,
          nextQueueItem: queue.queue.items[queue.queue.items.indexOf(item) + 1],
        }
      : { tab: 'practice', message: '待练项目对应的版本或歌词已变化，已安全打开普通学唱；队列项目仍保留。' }
  }

  if (!continueLastRequested) return { tab: 'practice' }
  const saved = readResumeContext()
  const currentIdentity = {
    songId: core.edition.song.songId,
    editionContentHash: core.edition.contentHash,
    audioSourceHash: core.edition.audio.sourceHash,
    timelineUrl: core.edition.timelineUrl,
  }
  if (!saved || saved.songId !== currentIdentity.songId) {
    if (!saved) {
      const legacy = readPracticeResumeMetadata(currentIdentity.songId)
      const practiceUnitId = legacy
        ? practiceIndex.unitIdByOccurrenceId.get(legacy.occurrenceId)
        : undefined
      if (legacy && practiceUnitId) {
        return {
          tab: 'practice',
          practiceTarget: { practiceUnitId, occurrenceId: legacy.occurrenceId },
        }
      }
    }
    return { tab: 'practice', message: '没有可恢复的最近学习位置，已从学唱打开。' }
  }
  if (
    saved.editionContentHash !== currentIdentity.editionContentHash ||
    saved.audioSourceHash !== currentIdentity.audioSourceHash ||
    saved.timelineUrl !== currentIdentity.timelineUrl
  ) {
    return { tab: 'practice', message: '最近位置与当前完整 Song Edition 不兼容，已安全回到学唱。' }
  }
  if (saved.mode === 'practice') {
    const unitId = saved.occurrenceId
      ? practiceIndex.unitIdByOccurrenceId.get(saved.occurrenceId)
      : undefined
    if (unitId && (!saved.practiceUnitId || saved.practiceUnitId === unitId)) {
      return { tab: 'practice', practiceTarget: { practiceUnitId: unitId, occurrenceId: saved.occurrenceId! } }
    }
    return { tab: 'practice', message: '最近的学唱句子已不在当前版本中，已安全回到默认学唱位置。' }
  }
  if (saved.mode === 'all') {
    return saved.occurrenceId && core.assembled.occurrencesById[saved.occurrenceId]
      ? { tab: 'all', fullSongOccurrenceId: saved.occurrenceId }
      : { tab: 'practice', message: '最近的全曲位置已不在当前版本中，已安全回到学唱。' }
  }
  return saved.featureId && core.edition.features.some(({ id }) => id === saved.featureId)
    ? { tab: 'explain', explainFeatureId: saved.featureId }
    : { tab: 'practice', message: '最近的讲解主题已不在当前版本中，已安全回到学唱。' }
}
