import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  type AudioEngine,
} from '../audio/audio-engine'
import type { RuntimeClient } from '../runtime/runtime-client'
import type {
  AssembledOccurrence,
  AssembledSongEdition,
} from '../runtime/song-edition'
import type { Section } from '../library/schema'
import { createPracticeIndex } from '../practice/practice-scope'
import { prefersReducedMotion } from '../navigation/stable-context-transition'
import {
  PRACTICE_PLAYBACK_RATES,
  savePracticePlaybackRate,
} from '../practice/practice-rate'
import { useAudioProgress } from './use-audio-progress'
import { LyricText } from './LyricText'
import { getReadableViewport, visibleLyricTop } from './lyric-viewport'
import { useSongEditionPlayback } from './use-song-edition-playback'
import { useSessionViewState } from './song-playback-context'
import type { SongPlaybackSession } from './song-playback-session'
import {
  LyricDisplayPreferencesControls,
  useLyricAnchorPreservation,
  useLyricDisplayPreferences,
  visibleLyricLayers,
} from './LyricDisplayPreferences'

export interface FullSongWorkspaceProps {
  model: AssembledSongEdition
  runtimeClient: RuntimeClient
  audioEngine?: AudioEngine
  onStartPracticeUnit?: (practiceUnitId: string, occurrenceId: string) => void
  onShowRelatedExplain?: (occurrenceId: string, segmentId: string) => void
  createTimingDebuggerHref?: (occurrenceId: string) => string
  onAddToQueue?: (occurrence: AssembledOccurrence) => 'added' | 'duplicate' | 'full' | 'unavailable'
  onResumeOccurrence?: (occurrenceId: string) => void
  initialOccurrenceId?: string
}

export function FullSongWorkspace({
  model,
  runtimeClient,
  audioEngine,
  onStartPracticeUnit,
  onShowRelatedExplain,
  createTimingDebuggerHref,
  onAddToQueue,
  onResumeOccurrence,
  initialOccurrenceId,
}: FullSongWorkspaceProps) {
  const playback = useSongEditionPlayback(model, runtimeClient, audioEngine)
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useSessionViewState<string | undefined>('full.occurrence', initialOccurrenceId)
  const [selectedSectionId, setSelectedSectionId] = useSessionViewState<string | undefined>('full.section', undefined)
  const [followLyrics, setFollowLyrics] = useSessionViewState('full.follow', true)
  const [hasVisitedFullSong, setHasVisitedFullSong] = useSessionViewState('full.hasVisited', false)
  const [message, setMessage] = useState<string>()
  const [skipAutoFollowOccurrenceId, setSkipAutoFollowOccurrenceId] = useState<
    string | undefined
  >(() => hasVisitedFullSong || initialOccurrenceId ? playback.resolution.primaryOccurrence?.id : undefined)
  const [pendingPlaybackStartOccurrenceId, setPendingPlaybackStartOccurrenceId] =
    useState<string>()
  const workspaceRef = useRef<HTMLElement | null>(null)
  const playerRef = useRef<HTMLElement | null>(null)
  const resumeRowId = useRef(hasVisitedFullSong ? undefined : initialOccurrenceId)

  useLayoutEffect(() => {
    const workspace = workspaceRef.current
    const player = playerRef.current
    if (!workspace || !player) return

    const measurePlayer = () => {
      workspace.style.setProperty(
        '--full-song-dock-height',
        `${Math.ceil(player.getBoundingClientRect().height)}px`,
      )
    }
    measurePlayer()
    // Resume only once. A return from another mode has its own reading anchor.
    if (resumeRowId.current) {
      const row = workspace.querySelector<HTMLElement>('.full-song-occurrence.is-selected')
      if (row && row.dataset.occurrenceId === resumeRowId.current) {
        revealLyricRow(row, 'auto')
        row.querySelector<HTMLButtonElement>('.full-song-original')?.focus({ preventScroll: true })
      }
      resumeRowId.current = undefined
    }
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measurePlayer)
    observer?.observe(player)
    window.addEventListener('resize', measurePlayer)
    window.visualViewport?.addEventListener('resize', measurePlayer)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measurePlayer)
      window.visualViewport?.removeEventListener('resize', measurePlayer)
    }
  }, [])

  const { preferences } = useLyricDisplayPreferences()
  const preserveLyricAnchor = useLyricAnchorPreservation(
    workspaceRef,
    preferences,
  )
  const practiceIndex = useMemo(
    () => createPracticeIndex(model.practice, model.timeline),
    [model.practice, model.timeline],
  )
  const { playOccurrenceContinuously } = playback
  // The first tap can add an action row to the bottom player. Only compensate
  // if it covers the tapped lyric. Playback ticks and manual browsing stay free.
  const tappedLyric = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const target = tappedLyric.current
    if (!target) return
    tappedLyric.current = null
    const rect = target.getBoundingClientRect()
    const delta = rect.top - visibleLyricTop(rect, rect.top)
    if (Math.abs(delta) > .5) window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'auto' })
  })
  const handleSelectOccurrence = useCallback(
    (assembledOccurrence: AssembledOccurrence, target: HTMLButtonElement): void => {
      tappedLyric.current = target
      setSelectedOccurrenceId(assembledOccurrence.occurrence.id)
      onResumeOccurrence?.(assembledOccurrence.occurrence.id)
      setSelectedSectionId(undefined)
      setSkipAutoFollowOccurrenceId(assembledOccurrence.occurrence.id)
      setPendingPlaybackStartOccurrenceId(assembledOccurrence.occurrence.id)
      setFollowLyrics(true)
      setMessage(undefined)
      playOccurrenceContinuously?.(assembledOccurrence)
    },
    [onResumeOccurrence, playOccurrenceContinuously, setFollowLyrics, setSelectedOccurrenceId, setSelectedSectionId],
  )

  const primaryOccurrenceId = playback.resolution.primaryOccurrence?.id
  const isPlaying = playback.audioState.status === 'playing'

  useEffect(() => {
    if (selectedOccurrenceId && model.occurrencesById[selectedOccurrenceId]) {
      onResumeOccurrence?.(selectedOccurrenceId)
    }
  }, [model.occurrencesById, onResumeOccurrence, selectedOccurrenceId])

  useEffect(() => {
    if (!hasVisitedFullSong) setHasVisitedFullSong(true)
  }, [hasVisitedFullSong, setHasVisitedFullSong])

  const stopFollowingLyrics = useCallback((): void => {
    setSkipAutoFollowOccurrenceId(undefined)
    setPendingPlaybackStartOccurrenceId(undefined)
    setFollowLyrics(false)
  }, [setFollowLyrics])

  useEffect(() => {
    const scrollKeys = new Set([
      'ArrowDown',
      'ArrowUp',
      'PageDown',
      'PageUp',
      'Home',
      'End',
      ' ',
    ])
    const pageScrollKeys = new Set([
      'ArrowDown',
      'ArrowUp',
      'PageDown',
      'PageUp',
      'Home',
      'End',
    ])
    const isInteractiveTarget = (target: EventTarget | null): boolean =>
      target instanceof Element &&
      Boolean(
        target.closest(
          'a, button, input, select, textarea, summary, [contenteditable="true"]',
        ),
      )
    const isTextEntryTarget = (target: EventTarget | null): boolean =>
      target instanceof Element &&
      Boolean(target.closest('input, select, textarea, [contenteditable="true"]'))
    const onKeyDown = (event: KeyboardEvent): void => {
      const shouldTrackPageScroll =
        pageScrollKeys.has(event.key)
          ? !isTextEntryTarget(event.target)
          : !isInteractiveTarget(event.target)
      if (scrollKeys.has(event.key) && shouldTrackPageScroll) {
        stopFollowingLyrics()
      }
    }
    const onPointerDown = (event: PointerEvent): void => {
      if (isInteractiveTarget(event.target)) return
      const root = document.documentElement
      const scrollbarWidth = window.innerWidth - root.clientWidth
      const scrollbarStart = scrollbarWidth > 0 ? root.clientWidth : window.innerWidth - 12
      if (event.clientX >= scrollbarStart) stopFollowingLyrics()
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [stopFollowingLyrics])

  const handleSelectSection = useCallback(
    (section: Section): void => {
      setSelectedSectionId(section.id)
      setSelectedOccurrenceId(undefined)
      setSkipAutoFollowOccurrenceId(undefined)
      setPendingPlaybackStartOccurrenceId(undefined)
      setFollowLyrics(true)
      setMessage(undefined)
      if (!playback.engine) {
        setMessage('当前环境无法播放音频。')
        return
      }

      void playback.session
        ?.playBounded({ startMs: section.startMs, endMs: section.endMs })
        .then((completion) => {
          if (completion.status === 'errored') setMessage(completion.error.message)
        })
    },
    [playback.engine, playback.session, setFollowLyrics, setSelectedOccurrenceId, setSelectedSectionId],
  )

  const handleReplayOccurrence = useCallback(
    (assembledOccurrence: AssembledOccurrence): void => {
      setSelectedOccurrenceId(assembledOccurrence.occurrence.id)
      onResumeOccurrence?.(assembledOccurrence.occurrence.id)
      setSelectedSectionId(undefined)
      setSkipAutoFollowOccurrenceId(assembledOccurrence.occurrence.id)
      setPendingPlaybackStartOccurrenceId(assembledOccurrence.occurrence.id)
      setFollowLyrics(true)
      if (!playback.engine) {
        setMessage('当前环境无法播放音频。')
        return
      }

      setMessage(undefined)
      const timing = model.timingProvider.getTiming(assembledOccurrence.occurrence)
      void playback.session
        ?.playBounded(
          {
            startMs: timing.startMs,
            endMs: timing.endMs,
          },
          assembledOccurrence.occurrence.id,
        )
        .then((completion) => {
          if (completion.status === 'errored') {
            setMessage(completion.error.message)
          }
        })
    },
    [model.timingProvider, onResumeOccurrence, playback.engine, playback.session, setFollowLyrics, setSelectedOccurrenceId, setSelectedSectionId],
  )

  const handleStartPractice = useCallback(
    (assembledOccurrence: AssembledOccurrence): void => {
      const practiceUnitId = practiceIndex.unitIdByOccurrenceId.get(
        assembledOccurrence.occurrence.id,
      )
      if (practiceUnitId) {
        onStartPracticeUnit?.(practiceUnitId, assembledOccurrence.occurrence.id)
      }
    },
    [onStartPracticeUnit, practiceIndex],
  )

  const handleAddToQueue = useCallback((occurrence: AssembledOccurrence) => {
    const result = onAddToQueue?.(occurrence) ?? 'unavailable'
    setMessage(queueResultLabel(result))
    return result
  }, [onAddToQueue])

  const activeOccurrenceIds = useMemo(
    () => new Set(playback.resolution.activeOccurrences.map(({ id }) => id)),
    [playback.resolution.activeOccurrences],
  )

  const currentSectionId = playback.resolution.currentSection?.id
  const currentSectionHasLyrics = Boolean(
    currentSectionId && model.occurrencesBySectionId[currentSectionId]?.length,
  )
  // Manual selection is intentionally not the playback fallback. A lyric is
  // bridged only when Resolver identifies an adjacent pair in this lyric Section.
  const playbackGapOccurrenceId =
    isPlaying &&
    followLyrics &&
    !primaryOccurrenceId &&
    currentSectionHasLyrics &&
    playback.resolution.previousOccurrence &&
    playback.resolution.previousOccurrence.sectionId === currentSectionId &&
    playback.resolution.nextOccurrence?.sectionId === currentSectionId
      ? playback.resolution.previousOccurrence.id
      : undefined
  // Keep overlap click-start behavior separate from the follow cursor. This
  // applies only while the clicked occurrence is still active.
  const overlappingClickedOccurrenceId =
    isPlaying &&
    followLyrics &&
    primaryOccurrenceId &&
    pendingPlaybackStartOccurrenceId &&
    selectedOccurrenceId === pendingPlaybackStartOccurrenceId &&
    primaryOccurrenceId !== pendingPlaybackStartOccurrenceId &&
    activeOccurrenceIds.has(pendingPlaybackStartOccurrenceId)
      ? pendingPlaybackStartOccurrenceId
      : undefined
  const visibleSelectedOccurrenceId =
    isPlaying && followLyrics
      ? overlappingClickedOccurrenceId ??
        primaryOccurrenceId ??
        playbackGapOccurrenceId
      : selectedOccurrenceId
  const visibleSelectedSectionId =
    isPlaying && !primaryOccurrenceId
      ? playback.resolution.currentSection?.id
      : selectedSectionId
  const selectedLine = visibleSelectedOccurrenceId
    ? model.occurrencesById[visibleSelectedOccurrenceId]
    : undefined
  const scrollToTop = useCallback((): void => {
    if (typeof window !== 'undefined') {
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      })
    }
  }, [])
  const returnToCurrentLine = (): void => {
    setSkipAutoFollowOccurrenceId(undefined)
    setPendingPlaybackStartOccurrenceId(undefined)
    setFollowLyrics(true)
    if (!primaryOccurrenceId) {
      workspaceRef.current?.querySelector<HTMLButtonElement>('.full-song-instrumental-marker.is-playing')
        ?.focus({ preventScroll: true })
      return
    }

    const rows = workspaceRef.current?.querySelectorAll<HTMLElement>('[data-occurrence-id]')
    const current = Array.from(rows ?? []).find((row) => row.dataset.occurrenceId === primaryOccurrenceId)
    current?.querySelector<HTMLButtonElement>('.full-song-original')?.focus({ preventScroll: true })
  }
  const resetPlayback = useCallback((): void => {
    setSelectedOccurrenceId(undefined)
    setSelectedSectionId(undefined)
    setSkipAutoFollowOccurrenceId(undefined)
    setPendingPlaybackStartOccurrenceId(undefined)
    setFollowLyrics(true)
    setMessage(undefined)
    if (playback.engine) {
      playback.session?.pause()
      void playback.session?.seek(0).catch(() => undefined)
    }
    scrollToTop()
  }, [playback.engine, playback.session, scrollToTop, setFollowLyrics, setSelectedOccurrenceId, setSelectedSectionId])

  return (
    <section
      ref={workspaceRef}
      className="full-song-workspace"
      aria-label="全曲歌词"
      data-lyric-size={preferences.textSize}
      data-current-section-id={playback.resolution.currentSection?.id}
      data-selected-occurrence-id={visibleSelectedOccurrenceId}
      data-selected-section-id={visibleSelectedSectionId}
      data-follow-lyrics={followLyrics}
    >
      <header className="full-song-heading">
        <div>
          <h2>全曲歌词</h2>
          <p className="full-song-reading-mode">{followLyrics ? '跟随播放' : '自由浏览'}</p>
        </div>
        <LyricDisplayPreferencesControls onBeforeChange={preserveLyricAnchor} />
      </header>

      <div className="full-song-layout">
        <FullSongLyrics
          model={model}
          activeOccurrenceIds={activeOccurrenceIds}
          primaryOccurrenceId={primaryOccurrenceId}
          isPlaying={isPlaying}
          selectedOccurrenceId={visibleSelectedOccurrenceId}
          selectedSectionId={visibleSelectedSectionId}
          playingSectionId={
            isPlaying && !primaryOccurrenceId
              ? playback.resolution.currentSection?.id
              : undefined
          }
          followLyrics={followLyrics}
          onManualBrowse={stopFollowingLyrics}
          suppressAutoFollowOccurrenceId={skipAutoFollowOccurrenceId}
          translationVisible={preferences.translationVisible}
          romajiVisible={preferences.romajiVisible}
          onSelectOccurrence={handleSelectOccurrence}
          onSelectSection={handleSelectSection}
        />
        <FullSongPlayer
          playerRef={playerRef}
          model={model}
          engine={playback.engine}
          session={playback.session}
          sectionLabel={playback.resolution.currentSection?.label ?? '间奏 / 空白'}
          selectedLyrics={selectedLine?.segment.lyrics}
          message={message}
          onReturnToCurrent={followLyrics ? undefined : returnToCurrentLine}
          onScrollToTop={scrollToTop}
          onReset={resetPlayback}
        >
          {selectedLine && (
            <div
              key={selectedLine.occurrence.id}
              role="group"
              aria-label={`当前句操作：${selectedLine.segment.lyrics}`}
              className="full-song-quick-actions"
            >
              <button type="button" aria-label="再听这句" onClick={() => handleReplayOccurrence(selectedLine)}>
                再听
              </button>
              {onStartPracticeUnit && practiceIndex.unitIdByOccurrenceId.has(selectedLine.occurrence.id) && (
                <button type="button" aria-label="开始学这一段 →" onClick={() => handleStartPractice(selectedLine)}>
                  学这段
                </button>
              )}
              {onShowRelatedExplain && (
                <button
                  type="button"
                  aria-label="看相关讲解"
                  onClick={() => onShowRelatedExplain(selectedLine.occurrence.id, selectedLine.segment.id)}
                >
                  讲解
                </button>
              )}
              {createTimingDebuggerHref && (
                <a aria-label="校准这句" href={createTimingDebuggerHref(selectedLine.occurrence.id)}>校准</a>
              )}
              {onAddToQueue && (
                <button type="button" aria-label="加入待练" onClick={() => handleAddToQueue(selectedLine)}>
                  ＋待练
                </button>
              )}
            </div>
          )}
        </FullSongPlayer>
      </div>
    </section>
  )
}

interface FullSongLyricsProps {
  model: AssembledSongEdition
  isPlaying: boolean
  activeOccurrenceIds: ReadonlySet<string>
  primaryOccurrenceId?: string
  selectedOccurrenceId?: string
  selectedSectionId?: string
  playingSectionId?: string
  followLyrics: boolean
  onManualBrowse: () => void
  suppressAutoFollowOccurrenceId?: string
  translationVisible: boolean
  romajiVisible: boolean
  onSelectOccurrence: (occurrence: AssembledOccurrence, target: HTMLButtonElement) => void
  onSelectSection: (section: Section) => void
}

function FullSongLyrics({
  model,
  isPlaying,
  activeOccurrenceIds,
  primaryOccurrenceId,
  selectedOccurrenceId,
  selectedSectionId,
  playingSectionId,
  followLyrics,
  onManualBrowse,
  suppressAutoFollowOccurrenceId,
  translationVisible,
  romajiVisible,
  onSelectOccurrence,
  onSelectSection,
}: FullSongLyricsProps) {
  const occurrenceElements = useRef(new Map<string, HTMLElement>())
  const registerRow = useCallback((id: string, element: HTMLElement | null) => {
    if (element) occurrenceElements.current.set(id, element)
    else occurrenceElements.current.delete(id)
  }, [])
  const pendingScrollSuppressionRef = useRef<string | undefined>(undefined)
  const lastScrollSuppressionRequestRef = useRef<string | undefined>(undefined)
  const stream = useRef<HTMLDivElement>(null)
  const lastTarget = useRef<HTMLElement | undefined>(undefined)

  useLayoutEffect(() => {
    if (!suppressAutoFollowOccurrenceId) {
      lastScrollSuppressionRequestRef.current = undefined
      pendingScrollSuppressionRef.current = undefined
    } else if (
      lastScrollSuppressionRequestRef.current !== suppressAutoFollowOccurrenceId
    ) {
      lastScrollSuppressionRequestRef.current = suppressAutoFollowOccurrenceId
      pendingScrollSuppressionRef.current = suppressAutoFollowOccurrenceId
    }

    if (!followLyrics) {
      lastTarget.current = undefined
      return
    }

    // A gap within a vocal section has no marker. Leave its reading position alone.
    const element = primaryOccurrenceId
      ? occurrenceElements.current.get(primaryOccurrenceId)
      : stream.current?.querySelector<HTMLElement>('.full-song-instrumental-marker.is-playing')
    const previous = lastTarget.current
    lastTarget.current = element ?? undefined
    if (!element) return
    if (primaryOccurrenceId && pendingScrollSuppressionRef.current) {
      pendingScrollSuppressionRef.current = undefined
      return
    }

    // Cancel the previous glide on pause without starting a new one.
    if (!isPlaying && previous === element) return
    return revealLyricRow(element, !isPlaying || prefersReducedMotion() ? 'auto' : 'smooth')
  }, [followLyrics, isPlaying, playingSectionId, primaryOccurrenceId, suppressAutoFollowOccurrenceId])

  return (
    <div
      ref={stream}
      className="full-song-lyrics-stream"
      onWheel={onManualBrowse}
      onTouchMove={onManualBrowse}
    >
      {model.sections.map(({ section, occurrences }) => (
        <section
          className={`full-song-section${selectedSectionId === section.id ? ' is-section-selected' : ''}${playingSectionId === section.id ? ' is-section-playing' : ''}`}
          key={section.id}
          aria-labelledby={`full-song-section-${section.id}`}
          data-section-id={section.id}
        >
          <div className="full-song-section-heading">
            <h3 id={`full-song-section-${section.id}`}>{section.label}</h3>
          </div>

          {occurrences.length === 0 ? (
            <button
              className={`full-song-instrumental-marker${selectedSectionId === section.id ? ' is-selected' : ''}${playingSectionId === section.id ? ' is-playing' : ''}`}
              type="button"
              aria-pressed={selectedSectionId === section.id}
              aria-label={`播放器乐段：${section.label}`}
              onClick={() => onSelectSection(section)}
            >
              <span className="full-song-instrumental-marker-signal" aria-hidden="true" />
              <span>{playingSectionId === section.id ? '正在播放器乐段' : '试听器乐段'}</span>
            </button>
          ) : (
            <div className="full-song-occurrence-list">
              {occurrences.map((assembledOccurrence) => (
                <FullSongOccurrence
                  key={assembledOccurrence.occurrence.id}
                  assembledOccurrence={assembledOccurrence}
                  isActive={activeOccurrenceIds.has(assembledOccurrence.occurrence.id)}
                  isPrimary={primaryOccurrenceId === assembledOccurrence.occurrence.id}
                  isSelected={selectedOccurrenceId === assembledOccurrence.occurrence.id}
                  translationVisible={translationVisible}
                  romajiVisible={romajiVisible}
                  registerRow={registerRow}
                  onSelect={onSelectOccurrence}
                />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

const FullSongOccurrence = memo(function FullSongOccurrence({
  assembledOccurrence,
  isActive,
  isPrimary,
  isSelected,
  translationVisible,
  romajiVisible,
  registerRow,
  onSelect,
}: {
  assembledOccurrence: AssembledOccurrence
  isActive: boolean
  isPrimary: boolean
  isSelected: boolean
  translationVisible: boolean
  romajiVisible: boolean
  registerRow: (id: string, element: HTMLElement | null) => void
  onSelect: (occurrence: AssembledOccurrence, target: HTMLButtonElement) => void
}) {
  const { occurrence, segment } = assembledOccurrence
  const visibleLayers = visibleLyricLayers(segment.layers, romajiVisible)
  const refCallback = useCallback(
    (element: HTMLElement | null) => registerRow(occurrence.id, element),
    [occurrence.id, registerRow],
  )
  const className = [
    'full-song-occurrence',
    isActive ? 'is-active' : '',
    isPrimary ? 'is-primary-active' : '',
    isActive && !isPrimary ? 'is-secondary-active' : '',
    isSelected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <article
      ref={refCallback}
      className={className}
      data-occurrence-id={occurrence.id}
      data-reading-anchor-id={occurrence.id}
      data-active-kind={isPrimary ? 'primary' : isActive ? 'secondary' : 'none'}
      aria-current={isPrimary ? 'true' : undefined}
    >
      <div className="full-song-lyric-cluster">
        <button
          className="full-song-original"
          type="button"
          aria-label={`从这里连续播放：${segment.lyrics}`}
          onClick={(event) => onSelect(assembledOccurrence, event.currentTarget)}
        >
          <LyricText segment={segment} />
        </button>
        {translationVisible ? (
          <p className="full-song-translation">{segment.translation}</p>
        ) : null}
        {visibleLayers?.length ? (
          <div className="full-song-reading" aria-label="读音">
            {visibleLayers.map((layer) => (
              <p key={layer.id}>
                <span>{layer.label}</span>
                {layer.text}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  )
})

function queueResultLabel(result: 'added' | 'duplicate' | 'full' | 'unavailable'): string {
  return result === 'added'
    ? '已加入待练。'
    : result === 'duplicate'
      ? '这句已在待练队列中。'
      : result === 'full'
        ? '待练队列已满，请先移除一项。'
        : '暂时无法保存待练项目；本机原有数据已保留。'
}

function FullSongPlayer({
  children,
  playerRef,
  model,
  engine,
  session,
  sectionLabel,
  selectedLyrics,
  message,
  onReturnToCurrent,
  onScrollToTop,
  onReset,
}: {
  children: ReactNode
  playerRef: RefObject<HTMLElement | null>
  model: AssembledSongEdition
  engine: AudioEngine | null
  session: SongPlaybackSession | null
  sectionLabel: string
  selectedLyrics?: string
  message?: string
  onReturnToCurrent?: () => void
  onScrollToTop: () => void
  onReset: () => void
}) {
  const progress = useAudioProgress(engine)
  const [scrubDraftMs, setScrubDraftMs] = useState<number>()
  const pointerScrubRef = useRef<{
    pointerId: number
    startMs: number
    currentMs: number
  } | null>(null)
  const durationMs = progress.durationMs ?? model.edition.audio.durationMs
  const currentTimeMs = Math.min(
    Math.max(0, progress.currentTimeMs),
    durationMs,
  )
  const displayedTimeMs = scrubDraftMs ?? currentTimeMs
  const position = durationMs > 0 ? (displayedTimeMs / durationMs) * 100 : 0
  const timeLabel = `${formatPlayerTime(displayedTimeMs)} / ${formatPlayerTime(durationMs)}`
  const isPlaying = progress.status === 'playing'

  const togglePlayback = (): void => {
    if (!engine) {
      return
    }

    if (isPlaying) {
      session?.pause()
      return
    }

    void session?.playContinuous().catch(() => undefined)
  }

  const seek = (timeMs: number): void => {
    if (!engine || durationMs <= 0) {
      return
    }
    const targetMs = Math.min(Math.max(0, timeMs), durationMs)
    setScrubDraftMs(targetMs)
    const pendingSeek = session?.seek(targetMs)
    if (!pendingSeek) {
      setScrubDraftMs(undefined)
      return
    }
    void pendingSeek
      .catch(() => undefined)
      .finally(() => {
        setScrubDraftMs((current) => current === targetMs ? undefined : current)
      })
  }

  const beginPointerScrub = (event: ReactPointerEvent<HTMLInputElement>): void => {
    if (!engine || durationMs <= 0) return
    pointerScrubRef.current = {
      pointerId: event.pointerId,
      startMs: currentTimeMs,
      currentMs: currentTimeMs,
    }
    setScrubDraftMs(currentTimeMs)
  }

  const updateProgressInput = (event: FormEvent<HTMLInputElement>): void => {
    const timeMs = Math.min(
      Math.max(0, Number(event.currentTarget.value)),
      durationMs,
    )
    const pointerScrub = pointerScrubRef.current
    if (pointerScrub) {
      pointerScrub.currentMs = timeMs
      setScrubDraftMs(timeMs)
      return
    }
    seek(timeMs)
  }

  const finishPointerScrub = (event: ReactPointerEvent<HTMLInputElement>): void => {
    const pointerScrub = pointerScrubRef.current
    if (!pointerScrub || pointerScrub.pointerId !== event.pointerId) return
    pointerScrubRef.current = null
    if (pointerScrub.currentMs === pointerScrub.startMs) {
      setScrubDraftMs(undefined)
    } else {
      seek(pointerScrub.currentMs)
    }
  }

  const setRate = (rate: (typeof PRACTICE_PLAYBACK_RATES)[number]): void => {
    if (!engine) {
      return
    }
    session?.setRate(rate)
    savePracticePlaybackRate(model.edition.song.songId, rate)
  }

  return (
    <aside ref={playerRef} className="full-song-player" aria-label="全曲播放器">
      <div className="full-song-player-topline">
        <span className="full-song-player-section" title={sectionLabel}>
          {selectedLyrics ? `「${selectedLyrics}」` : sectionLabel}
        </span>
        <span className="full-song-player-time">{timeLabel}</span>
      </div>
      {children}
      <input
        className="full-song-player-progress"
        type="range"
        min="0"
        max={durationMs}
        step="100"
        value={displayedTimeMs}
        aria-label="播放进度"
        aria-valuetext={timeLabel}
        style={{ '--full-song-progress': `${position}%` } as CSSProperties}
        disabled={!engine || durationMs <= 0}
        onInput={updateProgressInput}
        onPointerDown={beginPointerScrub}
        onPointerUp={finishPointerScrub}
        onPointerCancel={finishPointerScrub}
      />
      <div className="full-song-player-speed" aria-label="播放速度">
        {PRACTICE_PLAYBACK_RATES.map((rate) => (
          <button
            key={rate}
            className="full-song-player-speed-button"
            type="button"
            aria-label={`设置速度 ${rate.toFixed(2)}x`}
            aria-pressed={progress.playbackRate === rate}
            onClick={() => setRate(rate)}
            disabled={!engine}
          >
            {rate.toFixed(2)}x
          </button>
        ))}
        <button
          className="full-song-player-toggle"
          type="button"
          onClick={togglePlayback}
          disabled={!engine}
        >
          <span aria-hidden="true" className={isPlaying ? 'transport-pause' : 'transport-play'} />
          {isPlaying ? '暂停' : '播放'}
        </button>
      </div>
      <div className="full-song-player-actions" data-manual-browse={Boolean(onReturnToCurrent)}>
        {onReturnToCurrent ? (
          <button className="full-song-player-action full-song-return-current" type="button" onClick={onReturnToCurrent}>
            回到当前句
          </button>
        ) : null}
        <button className="full-song-player-action" type="button" onClick={onScrollToTop}>
          回到顶部
        </button>
        <button className="full-song-player-action" type="button" onClick={onReset}>
          重置
        </button>
      </div>
      {message ? <p className="full-song-message" role="status">{message}</p> : null}
    </aside>
  )
}

function revealLyricRow(element: HTMLElement, behavior: ScrollBehavior): void | (() => void) {
  const rect = element.getBoundingClientRect()
  if (rect.height <= 0) return
  const readable = getReadableViewport(rect)
  const margin = 16
  if (rect.top >= readable.top + margin && rect.bottom <= readable.bottom - margin) return

  const availableHeight = readable.bottom - readable.top
  const desiredTop = readable.top + Math.max(margin, (availableHeight - rect.height) / 2)
  const delta = rect.top - desiredTop
  const top = Math.max(0, window.scrollY + delta)
  // A seek across several verses should never pan through all the intervening lines.
  if (behavior !== 'smooth' || Math.abs(delta) > availableHeight) {
    window.scrollTo({ top, behavior: 'auto' })
    return
  }
  const willMove = Math.abs(window.scrollY - top) >= 1
  window.scrollTo({ top, behavior })
  if (!willMove) return
  let moving = true
  const finish = () => { moving = false }
  document.addEventListener('scrollend', finish, { once: true })
  return () => {
    document.removeEventListener('scrollend', finish)
    if (moving) window.scrollTo({ top: window.scrollY, behavior: 'instant' })
  }
}

function formatPlayerTime(timeMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, timeMs) / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
