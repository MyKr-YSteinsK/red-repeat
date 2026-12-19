import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createAudioEngine,
  type AudioEngine,
  type AudioMediaAdapter,
  type FrameScheduler,
} from '../audio/audio-engine'
import type { CatalogEdition, RuntimeEdition } from '../library/runtime-schema'
import type {
  LyricsDocument,
  TimelineDocument,
} from '../library/schema'
import { createEffectiveOccurrenceTimingProvider } from '../practice/practice-timing-overrides'
import { assembleRuntimeSongEdition } from '../runtime/song-edition'
import type { RuntimeClient } from '../runtime/runtime-client'
import { FullSongWorkspace } from './FullSongWorkspace'
import * as lyricPreferences from './LyricDisplayPreferences'
import { LyricDisplayPreferencesProvider } from './LyricDisplayPreferences'

const engines: AudioEngine[] = []

afterEach(() => {
  cleanup()
  engines.forEach((engine) => engine.dispose())
  engines.length = 0
  mediaByEngine.clear()
  window.localStorage.clear()
})

const catalogEdition: CatalogEdition = {
  songId: 'first-light',
  title: 'First Light',
  artist: 'A Composer',
  coverUrl: '/library-runtime/songs/first-light/cover-small.webp',
  editionUrl: '/library-runtime/songs/first-light/edition.json',
}

const edition: RuntimeEdition = {
  contractVersion: 3,
  contentHash: 'a'.repeat(64),
  song: {
    songId: 'first-light',
    title: 'First Light',
    artist: 'A Composer',
  },
  lyricsUrl: '/library-runtime/songs/first-light/lyrics.json',
  timelineUrl: '/library-runtime/songs/first-light/timeline.json',
  practiceUrl: '/library-runtime/songs/first-light/practice.json',
  features: [],
  audio: {
    url: '/library-runtime/songs/first-light/audio.m4a',
    sourceHash: 'b'.repeat(64),
    runtimeHash: 'c'.repeat(64),
    durationMs: 2600,
    format: {
      container: 'm4a',
      codec: 'aac-lc',
      bitrateKbps: 192,
      sampleRate: 48000,
      channels: 2,
    },
  },
  artwork: {
    coverSmallUrl: catalogEdition.coverUrl,
    coverLargeUrl: '/library-runtime/songs/first-light/cover-large.webp',
  },
}

const model = assembleRuntimeSongEdition({
  catalogEdition,
  edition,
  lyrics: {
    segments: [
      {
        id: 's001',
        lyrics: 'Repeat me',
        translation: '再来一次',
        layers: [{ id: 'reading', label: '读音', text: 'リピート・ミー' }],
        notes: [{ body: 'Only a private note.' }],
      },
      {
        id: 's002',
        lyrics: 'Stay near',
        translation: '靠近一些',
      },
      {
        id: 's003',
        lyrics: 'Counterpoint line',
        translation: '对位句',
      },
      {
        id: 's004',
        lyrics: 'One more light',
        translation: '再亮一点',
      },
    ],
  } satisfies LyricsDocument,
  timeline: {
    audioSourceHash: 'a'.repeat(64),
    sections: [
      { id: 'verse', label: 'Verse', startMs: 0, endMs: 1200 },
      { id: 'instrumental', label: 'Instrumental', startMs: 1200, endMs: 1500 },
      { id: 'chorus', label: 'Chorus', startMs: 1500, endMs: 2600 },
    ],
    occurrences: [
      {
        id: 'o001',
        segmentId: 's001',
        sectionId: 'verse',
        startMs: 50,
        endMs: 550,
      },
      {
        id: 'o002',
        segmentId: 's002',
        sectionId: 'verse',
        startMs: 400,
        endMs: 950,
      },
      {
        id: 'o003',
        segmentId: 's003',
        sectionId: 'verse',
        startMs: 650,
        endMs: 1150,
      },
      {
        id: 'o004',
        segmentId: 's004',
        sectionId: 'chorus',
        startMs: 1550,
        endMs: 1950,
      },
    ],
  } satisfies TimelineDocument,
  practice: {
    units: [
      { id: 'p001', sectionId: 'verse', label: 'Verse', occurrenceIds: ['o001', 'o002', 'o003'] },
      { id: 'p002', sectionId: 'chorus', label: 'Chorus', occurrenceIds: ['o004'] },
    ],
  },
  features: [],
})

const modelWithTimingOverride = {
  ...model,
  timingProvider: createEffectiveOccurrenceTimingProvider(model.timeline, {
    schemaVersion: 3,
    songId: 'first-light',
    editionContentHash: edition.contentHash,
    audioSourceHash: edition.audio.sourceHash,
    baseTimelineUrl: edition.timelineUrl,
    occurrences: { o002: { startMs: 420, endMs: 880 } },
  }),
}

const displayPreferencesModel = assembleRuntimeSongEdition({
  catalogEdition,
  edition,
  lyrics: {
    segments: [
      {
        id: 's001',
        lyrics: '歌',
        ruby: [{ start: 0, end: 1, base: '歌', reading: 'うた' }],
        translation: '第一句译文',
        layers: [
          { id: 'romaji', label: 'Romaji', text: 'uta' },
          { id: 'pitch-guide', label: '音高提示', text: 'low' },
        ],
      },
      { id: 's002', lyrics: 'Stay near', translation: '靠近一些' },
      { id: 's003', lyrics: 'Counterpoint line', translation: '对位句' },
      { id: 's004', lyrics: 'One more light', translation: '再亮一点' },
    ],
  } satisfies LyricsDocument,
  timeline: {
    audioSourceHash: 'a'.repeat(64),
    sections: [
      { id: 'verse', label: 'Verse', startMs: 0, endMs: 1200 },
      { id: 'instrumental', label: 'Instrumental', startMs: 1200, endMs: 1500 },
      { id: 'chorus', label: 'Chorus', startMs: 1500, endMs: 2600 },
    ],
    occurrences: [
      { id: 'o001', segmentId: 's001', sectionId: 'verse', startMs: 50, endMs: 550 },
      { id: 'o002', segmentId: 's002', sectionId: 'verse', startMs: 400, endMs: 950 },
      { id: 'o003', segmentId: 's003', sectionId: 'verse', startMs: 650, endMs: 1150 },
      { id: 'o004', segmentId: 's004', sectionId: 'chorus', startMs: 1550, endMs: 1950 },
    ],
  } satisfies TimelineDocument,
  practice: {
    units: [
      { id: 'p001', sectionId: 'verse', label: 'Verse', occurrenceIds: ['o001', 'o002', 'o003'] },
      { id: 'p002', sectionId: 'chorus', label: 'Chorus', occurrenceIds: ['o004'] },
    ],
  },
  features: [],
})

const gappedModel = assembleRuntimeSongEdition({
  catalogEdition,
  edition,
  lyrics: {
    segments: [
      { id: 'g001', lyrics: 'Gap line 1', translation: '间隔句一' },
      { id: 'g002', lyrics: 'Gap line 2', translation: '间隔句二' },
      { id: 'g003', lyrics: 'Gap line 3', translation: '间隔句三' },
      { id: 'g004', lyrics: 'Gap line 4', translation: '间隔句四' },
      { id: 'g005', lyrics: 'Gap line 5', translation: '间隔句五' },
    ],
  } satisfies LyricsDocument,
  timeline: {
    audioSourceHash: 'a'.repeat(64),
    sections: [
      { id: 'gap-verse', label: 'Gap Verse', startMs: 0, endMs: 1600 },
      { id: 'gap-instrumental', label: 'Gap Instrumental', startMs: 1600, endMs: 1800 },
      { id: 'gap-chorus', label: 'Gap Chorus', startMs: 1800, endMs: 2600 },
    ],
    occurrences: [
      { id: 'go001', segmentId: 'g001', sectionId: 'gap-verse', startMs: 100, endMs: 250 },
      { id: 'go002', segmentId: 'g002', sectionId: 'gap-verse', startMs: 400, endMs: 550 },
      { id: 'go003', segmentId: 'g003', sectionId: 'gap-verse', startMs: 700, endMs: 850 },
      { id: 'go004', segmentId: 'g004', sectionId: 'gap-verse', startMs: 1000, endMs: 1150 },
      { id: 'go005', segmentId: 'g005', sectionId: 'gap-chorus', startMs: 1900, endMs: 2050 },
    ],
  } satisfies TimelineDocument,
  practice: {
    units: [
      {
        id: 'gap-unit',
        sectionId: 'gap-verse',
        label: 'Gap Verse',
        occurrenceIds: ['go001', 'go002', 'go003', 'go004'],
      },
    ],
  },
  features: [],
})

describe('FullSongWorkspace', () => {
  it('renders the complete lyric stream with readable translation and reading layers', async () => {
    const { engine } = renderWorkspace()

    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    expect(screen.getByText('Repeat me')).toBeInTheDocument()
    expect(screen.getByText('再来一次')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Instrumental' })).toBeInTheDocument()
    const instrumental = screen.getByRole('button', { name: '播放器乐段：Instrumental' })
    expect(within(instrumental).getByText('试听器乐段')).toBeInTheDocument()
    expect(instrumental.querySelectorAll('.full-song-instrumental-marker-signal')).toHaveLength(1)
    expect(document.querySelectorAll('.full-song-lyric-cluster')).toHaveLength(4)
    expect(screen.queryByText('Only a private note.')).not.toBeInTheDocument()
    expect(screen.getByText('リピート・ミー')).toBeInTheDocument()
  })

  it('preserves untouched reading layers when another lyric starts playing', async () => {
    const layers = vi.spyOn(lyricPreferences, 'visibleLyricLayers')
    try {
      const { engine } = renderWorkspace()
      await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
      const firstLineLayers = model.segmentsById.s001.layers
      expect(layers.mock.calls.some(([value]) => value === firstLineLayers)).toBe(true)
      layers.mockClear()
      fireEvent.click(screen.getByRole('button', { name: '从这里连续播放：One more light' }))
      await waitFor(() => expect(document.querySelector('[data-occurrence-id="o004"]')).toHaveClass('is-primary-active'))
      expect(layers.mock.calls.some(([value]) => value === firstLineLayers)).toBe(false)
      expect(screen.getByText('リピート・ミー')).toBeVisible()
    } finally {
      layers.mockRestore()
    }
  })

  it('uses Resolver primary and secondary active states without merging selection into activity', async () => {
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    await engine.playContinuous()

    await act(async () => {
      mediaFor(engine).currentTime = 0.75
      frames.flush()
    })

    expect(document.querySelector('[data-occurrence-id="o002"]')).toHaveClass(
      'is-active',
      'is-primary-active',
    )
    expect(document.querySelector('[data-occurrence-id="o003"]')).toHaveClass(
      'is-active',
      'is-secondary-active',
    )
    expect(document.querySelector('[data-occurrence-id="o002"]')).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(document.querySelector('[data-occurrence-id="o003"]')).not.toHaveClass(
      'is-primary-active',
    )
  })

  it('clicks a line into continuous playback and continues beyond its play envelope', async () => {
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    fireEvent.click(
      screen.getByRole('button', { name: '从这里连续播放：Stay near' }),
    )
    await waitFor(() => {
      expect(engine.getState()).toMatchObject({
        status: 'playing',
        intent: 'continuous',
        currentTimeMs: 400,
      })
    })
    expect(engine.getState().activeRange).toBeUndefined()
    expect(
      document.querySelector('[data-occurrence-id="o002"]'),
    ).toHaveClass('is-selected')

    await act(async () => {
      mediaFor(engine).currentTime = 0.75
      frames.flush()
    })
    await waitFor(() => {
      expect(document.querySelector('[data-occurrence-id="o002"]')).toHaveClass(
        'is-primary-active',
        'is-selected',
      )
    })

    await act(async () => {
      mediaFor(engine).currentTime = 1
      frames.flush()
    })
    await waitFor(() => {
      expect(document.querySelector('[data-occurrence-id="o003"]')).toHaveClass(
        'is-primary-active',
        'is-selected',
      )
    })

    await act(async () => {
      mediaFor(engine).currentTime = 1.1
      frames.flush()
    })
    expect(engine.getState()).toMatchObject({
      status: 'playing',
      intent: 'continuous',
      currentTimeMs: 1100,
    })
    expect(engine.getState().activeRange).toBeUndefined()
  })

  it('keeps playback-follow selection stable across lyric gaps from a middle-line start', async () => {
    const { engine, frames } = renderWorkspace({ model: gappedModel })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '从这里连续播放：Gap line 2' }))
    await waitFor(() => {
      expect(engine.getState()).toMatchObject({
        status: 'playing',
        intent: 'continuous',
        currentTimeMs: 400,
      })
    })

    const workspace = screen.getByRole('region', { name: '全曲歌词' })
    const observed: Array<{ timeMs: number; primary?: string; visible?: string }> = []
    const updateAndCapture = async (
      timeMs: number,
      expectedPrimary: string | undefined,
      expectedVisible: string | undefined,
    ): Promise<void> => {
      await act(async () => {
        mediaFor(engine).currentTime = timeMs / 1000
        frames.flush()
      })
      await waitFor(() => {
        expect(
          document.querySelector<HTMLElement>('.is-primary-active')?.dataset
            .occurrenceId,
        ).toBe(expectedPrimary)
        expect(workspace.getAttribute('data-selected-occurrence-id') ?? undefined).toBe(
          expectedVisible,
        )
      })
      observed.push({
        timeMs,
        primary: document.querySelector<HTMLElement>('.is-primary-active')?.dataset
          .occurrenceId,
        visible: workspace.getAttribute('data-selected-occurrence-id') ?? undefined,
      })
    }

    await updateAndCapture(750, 'go003', 'go003')
    await updateAndCapture(900, undefined, 'go003')
    await updateAndCapture(1050, 'go004', 'go004')
    await updateAndCapture(1200, undefined, undefined)

    expect(observed).toEqual([
      { timeMs: 750, primary: 'go003', visible: 'go003' },
      { timeMs: 900, primary: undefined, visible: 'go003' },
      { timeMs: 1050, primary: 'go004', visible: 'go004' },
      { timeMs: 1200, primary: undefined, visible: undefined },
    ])
  })

  it('changes voices exactly at both overlap boundaries', async () => {
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    await engine.playContinuous()
    for (const [ms, main, other] of [
      [399, 'o001', undefined], [400, 'o001', 'o002'],
      [549, 'o001', 'o002'], [550, 'o002', undefined],
    ] as const) {
      await act(async () => {
        mediaFor(engine).currentTime = ms / 1000
        frames.flush()
      })
      expect(document.querySelector('.is-primary-active')?.getAttribute('data-occurrence-id')).toBe(main)
      expect(document.querySelector('.is-secondary-active')?.getAttribute('data-occurrence-id')).toBe(other)
    }
  })

  it('retains the action but no active voice during a 40 ms gap', async () => {
    const narrowGap = assembleRuntimeSongEdition({
      ...gappedModel,
      timeline: {
        ...gappedModel.timeline,
        occurrences: gappedModel.timeline.occurrences.map(row =>
          row.id === 'go002' ? { ...row, startMs: 290 } : row),
      },
    })
    const { engine, frames } = renderWorkspace({ model: narrowGap })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    await engine.playContinuous()
    for (const [ms, active, selected] of [
      [249, 'go001', 'go001'], [250, undefined, 'go001'],
      [289, undefined, 'go001'], [290, 'go002', 'go002'],
    ] as const) {
      await act(async () => {
        mediaFor(engine).currentTime = ms / 1000
        frames.flush()
      })
      expect(document.querySelector('.is-primary-active')?.getAttribute('data-occurrence-id')).toBe(active)
      expect(document.querySelector('.full-song-occurrence.is-selected')?.getAttribute('data-occurrence-id')).toBe(selected)
    }
  })

  it('jumps to distant instrumentals and restores marker focus after manual browsing', async () => {
    const { engine, frames } = renderWorkspace({ model: gappedModel })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    const marker = document.querySelector<HTMLElement>('.full-song-instrumental-marker')!
    vi.spyOn(marker, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 3600, 300, 44))
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scroll.mockClear()
    await engine.playContinuous()
    await act(async () => {
      mediaFor(engine).currentTime = 1.7
      frames.flush()
    })
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'auto' }))
    fireEvent.wheel(marker)
    scroll.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '回到当前句' }))
    expect(marker).toHaveFocus()
    expect(scroll).toHaveBeenCalledTimes(1)
    scroll.mockRestore()
  })

  it.each(['pause', 'browse'])('interrupts only the ongoing follow glide on %s', async action => {
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    mockLyricRowsRect(window.innerHeight + 20)
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await engine.playContinuous()
    await act(async () => {
      mediaFor(engine).currentTime = .15
      frames.flush()
    })
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }))
    scroll.mockClear()
    if (action === 'pause') await act(async () => engine.pause())
    else fireEvent.wheel(document.querySelector('.full-song-lyrics-stream')!)
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: window.scrollY, behavior: 'instant' })
    scroll.mockRestore()
  })

  it('does not carry a lyric cursor through a real instrumental section', async () => {
    const { engine, frames } = renderWorkspace({ model: gappedModel })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '从这里连续播放：Gap line 2' }))
    await waitFor(() => expect(engine.getState().status).toBe('playing'))

    const workspace = screen.getByRole('region', { name: '全曲歌词' })
    await act(async () => {
      mediaFor(engine).currentTime = 1.7
      frames.flush()
    })
    await waitFor(() => {
      expect(workspace).not.toHaveAttribute('data-selected-occurrence-id')
      expect(
        document.querySelector('[data-section-id="gap-instrumental"]'),
      ).toHaveClass('is-section-playing')
    })
    expect(document.querySelector('.is-primary-active')).toBeNull()

    await act(async () => {
      mediaFor(engine).currentTime = 1.95
      frames.flush()
    })
    await waitFor(() => {
      expect(workspace).toHaveAttribute('data-selected-occurrence-id', 'go005')
      expect(document.querySelector('[data-occurrence-id="go005"]')).toHaveClass(
        'is-primary-active',
        'is-selected',
      )
    })
  })

  it('keeps same-source position when the workspace is replaced', async () => {
    const media = new FakeMedia()
    const frames = new FakeFrameScheduler()
    const engine = createAudioEngine(media, { frameScheduler: frames })
    engines.push(engine)
    mediaByEngine.set(engine, media)
    const view = render(
      <FullSongWorkspace
        model={model}
        runtimeClient={runtimeClientFor()}
        audioEngine={engine}
      />,
    )
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    await engine.playContinuous()
    media.currentTime = 0.65
    frames.flush()
    engine.pause()
    const loadCount = media.load.mock.calls.length

    view.unmount()
    render(
      <FullSongWorkspace
        model={model}
        runtimeClient={runtimeClientFor()}
        audioEngine={engine}
      />,
    )
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    expect(media.load).toHaveBeenCalledTimes(loadCount)
    expect(media.currentTime).toBe(0.65)
    expect(media.play).toHaveBeenCalledOnce()
  })

  it('uses the assembled Effective Timing for continuous click and bounded replay', async () => {
    const { engine } = renderWorkspace({ model: modelWithTimingOverride })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    fireEvent.click(
      screen.getByRole('button', { name: '从这里连续播放：Stay near' }),
    )
    await waitFor(() => expect(engine.getState().currentTimeMs).toBe(420))
    expect(engine.getState().intent).toBe('continuous')

    fireEvent.click(screen.getByRole('button', { name: '再听这句' }))
    await waitFor(() => {
      expect(engine.getState()).toMatchObject({
        status: 'playing',
        intent: 'range',
        activeRange: { startMs: 420, endMs: 880 },
        currentTimeMs: 420,
      })
    })
  })

  it('uses canonical one-shot bounds when no Effective Timing override exists', async () => {
    const { engine } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    fireEvent.click(
      screen.getByRole('button', { name: '从这里连续播放：Stay near' }),
    )
    await waitFor(() => expect(engine.getState().currentTimeMs).toBe(400))
    fireEvent.click(screen.getByRole('button', { name: '再听这句' }))
    await waitFor(() => {
      expect(engine.getState().activeRange).toEqual({
        startMs: 400,
        endMs: 950,
      })
    })
  })

  it('shows only selected-line quick actions and can hand off its Practice Unit', async () => {
    const onStartPracticeUnit = vi.fn()
    const { engine } = renderWorkspace({ onStartPracticeUnit })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    expect(screen.queryByRole('button', { name: '再听这句' })).not.toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: '从这里连续播放：Stay near' }),
    )
    expect(screen.getByRole('button', { name: '再听这句' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '开始学这一段 →' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '开始学这一段 →' }))
    expect(onStartPracticeUnit).toHaveBeenCalledWith('p001', 'o002')
  })

  it('adds a calibration link only to the selected Full Song line', async () => {
    const createTimingDebuggerHref = vi.fn((occurrenceId: string) => `/timing/${occurrenceId}`)
    renderWorkspace({ createTimingDebuggerHref })

    expect(screen.queryByRole('link', { name: '校准这句' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '从这里连续播放：Stay near' }))
    expect(screen.getByRole('link', { name: '校准这句' })).toHaveAttribute(
      'href',
      '/timing/o002',
    )
    expect(createTimingDebuggerHref).toHaveBeenCalledWith('o002')
  })

  it('provides compact playback, accessible progress seeking, and shared speed controls', async () => {
    const { engine } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    const player = screen.getByRole('complementary', { name: '全曲播放器' })
    const progress = screen.getByRole('slider', { name: '播放进度' })
    expect(player).toHaveClass('full-song-player')
    expect(player).not.toHaveClass('control-sheet')
    expect(player.querySelectorAll('.control-button')).toHaveLength(0)
    expect(player.querySelectorAll('.full-song-player-speed-button')).toHaveLength(3)
    expect(player.querySelector('.full-song-player-speed > span')).toBeNull()
    expect(player.querySelector('.full-song-player-topline')).toHaveTextContent('Verse')
    expect(progress).toHaveAttribute('aria-valuetext', '00:00 / 00:02')
    expect(player.querySelector('[aria-live]')).toBeNull()
    expect(player).not.toHaveTextContent('当前句：')
    expect(screen.getByRole('button', { name: '播放' })).toHaveClass('full-song-player-toggle')
    expect(screen.getByRole('button', { name: '播放' })).not.toHaveClass('control-button--primary')
    expect(screen.getByRole('button', { name: '从这里连续播放：Repeat me' })).not.toHaveClass('control-button')
    expect(progress).toHaveAttribute('max', '2600')
    expect(screen.getByText('00:00 / 00:02')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '播放' }))
    await waitFor(() => expect(engine.getState().status).toBe('playing'))
    fireEvent.input(progress, { target: { value: '900' } })
    await waitFor(() => {
      expect(engine.getState()).toMatchObject({
        status: 'playing',
        currentTimeMs: 900,
      })
    })

    expect(screen.queryByRole('button', { name: '加速' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '设置速度 0.65x' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '设置速度 0.80x' }))
    expect(engine.getState().playbackRate).toBe(0.8)
    expect(screen.getByRole('button', { name: '设置速度 0.80x' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '设置速度 0.80x' })).toHaveClass('full-song-player-speed-button')
    expect(window.localStorage.getItem('red-repeat:practice-rate:v1:first-light')).toBe(
      '0.8',
    )
  })

  it('commits pointer scrubbing once while keeping keyboard seeking immediate', async () => {
    const { engine } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    const progress = screen.getByRole('slider', { name: '播放进度' })
    const media = mediaFor(engine)
    const seek = vi.spyOn(engine, 'seek')

    fireEvent.click(screen.getByRole('button', { name: '播放' }))
    await waitFor(() => expect(engine.getState().status).toBe('playing'))
    const playsBeforeScrub = media.play.mock.calls.length
    const pausesBeforeScrub = media.pause.mock.calls.length

    fireEvent.pointerDown(progress, { pointerId: 7, pointerType: 'mouse' })
    fireEvent.input(progress, { target: { value: '500' } })
    fireEvent.input(progress, { target: { value: '1000' } })
    fireEvent.input(progress, { target: { value: '1500' } })

    expect(seek).not.toHaveBeenCalled()
    expect(engine.getState().status).toBe('playing')
    expect(media.play).toHaveBeenCalledTimes(playsBeforeScrub)
    expect(media.pause).toHaveBeenCalledTimes(pausesBeforeScrub)
    expect(progress).toHaveValue('1500')

    fireEvent.pointerUp(progress, { pointerId: 7, pointerType: 'mouse' })
    fireEvent.change(progress, { target: { value: '1500' } })
    await waitFor(() => {
      expect(seek).toHaveBeenCalledTimes(1)
      expect(engine.getState()).toMatchObject({
        status: 'playing',
        currentTimeMs: 1500,
      })
    })
    expect(seek).toHaveBeenLastCalledWith(1500)
    expect(media.play).toHaveBeenCalledTimes(playsBeforeScrub + 1)
    expect(media.pause).toHaveBeenCalledTimes(pausesBeforeScrub + 1)

    fireEvent.input(progress, { target: { value: '900' } })
    await waitFor(() => expect(seek).toHaveBeenCalledTimes(2))
    expect(seek).toHaveBeenLastCalledWith(900)
  })

  it('follows playback only when the active occurrence leaves the readable viewport', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    const setRowsTop = mockLyricRowsRect(120)
    await engine.playContinuous()

    await act(async () => {
      mediaFor(engine).currentTime = 0.15
      frames.flush()
    })
    expect(scrollTo).not.toHaveBeenCalled()

    setRowsTop(-80)
    await act(async () => {
      mediaFor(engine).currentTime = 0.75
      frames.flush()
    })
    await waitFor(() => expect(scrollTo).toHaveBeenCalled())
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }))
  })

  it('clears the expanded player only when it covers the lyric just tapped', async () => {
    const { engine } = renderWorkspace({ createTimingDebuggerHref: id => `/timing/${id}` })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    const player = screen.getByRole('complementary', { name: '全曲播放器' })
    player.style.position = 'fixed'
    vi.spyOn(player, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 348, 393, 222))
    const target = screen.getByRole('button', { name: '从这里连续播放：Stay near' })
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(12, 368, 320, 44))
    const next = screen.getByRole('button', { name: '从这里连续播放：Counterpoint line' })
    vi.spyOn(next, 'getBoundingClientRect').mockReturnValue(new DOMRect(12, 210, 320, 44))
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scroll.mockClear()
    try {
      fireEvent.click(target)
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 76, behavior: 'auto' })
      fireEvent.click(next)
      expect(scroll).toHaveBeenCalledTimes(1)
    } finally {
      scroll.mockRestore()
    }
  })

  it('reveals a resumed line once without seeking or starting playback', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scrollTo.mockClear()
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.occurrenceId === 'o004') return new DOMRect(0, 1800, 320, 100)
      return originalRect.call(this)
    })
    try {
      const { engine } = renderWorkspace({ initialOccurrenceId: 'o004' })
      await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
        top: 1800 - (window.innerHeight - 100) / 2,
        behavior: 'auto',
      })
      expect(screen.getByRole('button', { name: '从这里连续播放：One more light' })).toHaveFocus()
      expect(mediaFor(engine).play).not.toHaveBeenCalled()
      expect(mediaFor(engine).currentTime).toBe(0)
    } finally {
      rect.mockRestore()
      scrollTo.mockRestore()
    }
  })

  it('keeps the lyric stream free of controls as the action target advances', async () => {
    const { engine, frames } = renderWorkspace({ createTimingDebuggerHref: id => `/timing/${id}` })
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '从这里连续播放：Stay near' }))
    await waitFor(() => expect(engine.getState().status).toBe('playing'))
    const player = screen.getByRole('complementary', { name: '全曲播放器' })
    const initialAction = within(player).getByRole('link', { name: '校准这句' })
    expect(initialAction).toHaveAttribute('href', '/timing/o002')
    await act(async () => {
      mediaFor(engine).currentTime = 1
      frames.flush()
    })
    expect(initialAction).not.toBeInTheDocument()
    expect(within(player).getByRole('link', { name: '校准这句' })).toHaveAttribute('href', '/timing/o003')
    expect(within(player).getByRole('group', { name: '当前句操作：Counterpoint line' })).toBeInTheDocument()
    expect(document.querySelector('.full-song-lyrics-stream .full-song-quick-actions')).toBeNull()
  })

  it('plays an instrumental section without inventing a lyric occurrence', async () => {
    const { engine } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())

    fireEvent.click(
      screen.getByRole('button', { name: '播放器乐段：Instrumental' }),
    )
    await waitFor(() => {
      expect(engine.getState()).toMatchObject({
        status: 'playing',
        intent: 'range',
        activeRange: { startMs: 1200, endMs: 1500 },
        currentTimeMs: 1200,
      })
    })
    expect(screen.getByRole('button', { name: '播放器乐段：Instrumental' })).toHaveClass(
      'is-playing',
    )
    expect(screen.getByRole('button', { name: '从这里连续播放：Stay near' })).not.toHaveClass(
      'is-selected',
    )
  })

  it('returns to the top without changing playback and resets to zero', async () => {
    const originalScrollTo = window.scrollTo
    const scrollTo = vi.fn()
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    })

    try {
      const { engine } = renderWorkspace()
      await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
      fireEvent.click(screen.getByRole('button', { name: '播放' }))
      await waitFor(() => expect(engine.getState().status).toBe('playing'))
      fireEvent.input(screen.getByRole('slider', { name: '播放进度' }), {
        target: { value: '900' },
      })
      await waitFor(() => expect(engine.getState().currentTimeMs).toBe(900))

      fireEvent.click(screen.getByRole('button', { name: '回到顶部' }))
      expect(scrollTo).toHaveBeenCalled()
      expect(engine.getState().currentTimeMs).toBe(900)

      fireEvent.click(screen.getByRole('button', { name: '重置' }))
      await waitFor(() => {
        expect(engine.getState()).toMatchObject({
          status: 'paused',
          currentTimeMs: 0,
        })
      })
      expect(screen.getByRole('button', { name: '回到顶部' })).toBeInTheDocument()
      expect(scrollTo.mock.calls.length).toBeGreaterThanOrEqual(2)
    } finally {
      Object.defineProperty(window, 'scrollTo', {
        configurable: true,
        value: originalScrollTo,
      })
    }
  })

  it('stops following after manual wheel browsing and resumes on request', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    mockLyricRowsRect(-80)
    await engine.playContinuous()

    await act(async () => {
      mediaFor(engine).currentTime = 0.15
      frames.flush()
    })
    await waitFor(() => expect(scrollTo).toHaveBeenCalled())
    const callsBeforeManualBrowse = scrollTo.mock.calls.length

    fireEvent.wheel(screen.getByText('Counterpoint line').closest('.full-song-lyrics-stream')!)
    expect(screen.getByRole('complementary', { name: '全曲播放器' }))
      .toContainElement(screen.getByRole('button', { name: '回到当前句' }))

    await act(async () => {
      mediaFor(engine).currentTime = 0.75
      frames.flush()
    })
    expect(document.querySelector('[data-occurrence-id="o002"]')).toHaveClass('is-primary-active')
    expect(scrollTo).toHaveBeenCalledTimes(callsBeforeManualBrowse)

    fireEvent.click(screen.getByRole('button', { name: '回到当前句' }))
    await waitFor(() => expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBeforeManualBrowse))
  })

  it('distinguishes touch taps from manual browsing and resumes follow after a lyric click', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    mockLyricRowsRect(-80)
    const stream = screen.getByText('Counterpoint line').closest('.full-song-lyrics-stream')!

    fireEvent.touchStart(stream)
    expect(screen.queryByRole('button', { name: '回到当前句' })).not.toBeInTheDocument()

    fireEvent.touchMove(stream)
    expect(screen.getByRole('button', { name: '回到当前句' })).toBeInTheDocument()
    const callsBeforeResume = scrollTo.mock.calls.length

    fireEvent.click(screen.getByRole('button', { name: '从这里连续播放：Stay near' }))
    await waitFor(() => expect(engine.getState().status).toBe('playing'))
    expect(screen.queryByRole('button', { name: '回到当前句' })).not.toBeInTheDocument()

    await act(async () => {
      mediaFor(engine).currentTime = 1
      frames.flush()
    })
    await waitFor(() => expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBeforeResume))
  })

  it('uses automatic scrolling when reduced motion is preferred', async () => {
    const originalMatchMedia = window.matchMedia
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    })

    try {
      const { engine, frames } = renderWorkspace()
      await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
      mockLyricRowsRect(-80)
      await engine.playContinuous()

      await act(async () => {
        mediaFor(engine).currentTime = 0.15
        frames.flush()
      })
      await waitFor(() =>
        expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({
          behavior: 'auto',
        })),
      )
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      })
    }
  })

  it('stops following when keyboard scrolling is used outside controls', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { engine, frames } = renderWorkspace()
    await waitFor(() => expect(engine.getState().sourceUrl).toBeTruthy())
    mockLyricRowsRect(-80)
    await engine.playContinuous()
    await act(async () => {
      mediaFor(engine).currentTime = 0.15
      frames.flush()
    })
    await waitFor(() => expect(scrollTo).toHaveBeenCalled())
    const callsBeforeBrowse = scrollTo.mock.calls.length

    fireEvent.keyDown(screen.getByRole('button', { name: '回到顶部' }), {
      key: 'PageDown',
    })
    expect(screen.getByRole('button', { name: '回到当前句' })).toBeInTheDocument()
    await act(async () => {
      mediaFor(engine).currentTime = 0.75
      frames.flush()
    })
    expect(scrollTo).toHaveBeenCalledTimes(callsBeforeBrowse)
  })

  it('stops following when the scrollbar rail receives pointer input', () => {
    renderWorkspace()

    fireEvent.pointerDown(window, { clientX: window.innerWidth - 1 })

    expect(document.querySelector('.full-song-workspace')).toHaveAttribute(
      'data-follow-lyrics',
      'false',
    )
    expect(screen.getByRole('button', { name: '回到当前句' })).toBeInTheDocument()
  })

  it('does not expose the old full-song practice modes or mega dock controls', () => {
    renderWorkspace()

    expect(screen.queryByRole('button', { name: 'Focus' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Immersive' })).not.toBeInTheDocument()
    expect(screen.queryByText('渐速练习')).not.toBeInTheDocument()
    expect(screen.queryByText('跟唱留白')).not.toBeInTheDocument()
    expect(screen.queryByText(/Loop/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/repeat count/i)).not.toBeInTheDocument()
  })

  it('applies lyric display preferences without changing Full Song playback state', () => {
    const { engine } = renderWorkspace({ model: displayPreferencesModel })
    const initialState = engine.getState()
    const initialLoads = mediaFor(engine).load.mock.calls.length
    const initialPlays = mediaFor(engine).play.mock.calls.length
    const initialPauses = mediaFor(engine).pause.mock.calls.length

    expect(screen.getByText('第一句译文')).toBeInTheDocument()
    expect(screen.getByText('uta')).toBeInTheDocument()
    expect(screen.getByText('low')).toBeInTheDocument()
    expect(screen.getByText('うた')).toBeInTheDocument()

    fireEvent.click(screen.getByText('歌词显示'))
    fireEvent.click(screen.getByRole('checkbox', { name: '显示翻译' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '显示 Romaji' }))
    fireEvent.click(screen.getByRole('radio', { name: '大' }))

    expect(screen.queryByText('第一句译文')).not.toBeInTheDocument()
    expect(screen.queryByText('uta')).not.toBeInTheDocument()
    expect(screen.getByText('low')).toBeInTheDocument()
    expect(screen.getByText('うた')).toBeInTheDocument()
    expect(document.querySelector('.full-song-workspace')).toHaveAttribute(
      'data-lyric-size',
      'large',
    )
    expect(engine.getState()).toEqual(initialState)
    expect(mediaFor(engine).load).toHaveBeenCalledTimes(initialLoads)
    expect(mediaFor(engine).play).toHaveBeenCalledTimes(initialPlays)
    expect(mediaFor(engine).pause).toHaveBeenCalledTimes(initialPauses)
  })
})

function renderWorkspace(options: {
  initialOccurrenceId?: string
  onStartPracticeUnit?: (practiceUnitId: string) => void
  createTimingDebuggerHref?: (occurrenceId: string) => string
  model?: typeof model
} = {}): {
  engine: AudioEngine
  frames: FakeFrameScheduler
} {
  const media = new FakeMedia()
  const frames = new FakeFrameScheduler()
  const engine = createAudioEngine(media, { frameScheduler: frames })
  engines.push(engine)
  render(
    <LyricDisplayPreferencesProvider>
      <FullSongWorkspace
        model={options.model ?? model}
        runtimeClient={runtimeClientFor()}
        audioEngine={engine}
        initialOccurrenceId={options.initialOccurrenceId}
        onStartPracticeUnit={options.onStartPracticeUnit}
        createTimingDebuggerHref={options.createTimingDebuggerHref}
      />
    </LyricDisplayPreferencesProvider>,
  )
  mediaByEngine.set(engine, media)
  return { engine, frames }
}

const mediaByEngine = new Map<AudioEngine, FakeMedia>()

function mediaFor(engine: AudioEngine): FakeMedia {
  const media = mediaByEngine.get(engine)
  if (!media) {
    throw new Error('test media was not registered')
  }
  return media
}

function runtimeClientFor(): RuntimeClient {
  return {
    resolveAsset: (logicalPath: string) => `/app${logicalPath}`,
  } as unknown as RuntimeClient
}

function mockLyricRowsRect(initialTop: number): (top: number) => void {
  const rectMocks = [...document.querySelectorAll<HTMLElement>('[data-occurrence-id]')].map(
    (element) => vi.spyOn(element, 'getBoundingClientRect'),
  )
  const setTop = (top: number): void => {
    rectMocks.forEach((rectMock) =>
      rectMock.mockReturnValue(new DOMRect(0, top, 320, 48)),
    )
  }
  setTop(initialTop)
  return setTop
}

class FakeMedia implements AudioMediaAdapter {
  src = ''
  currentTime = 0
  duration = Number.NaN
  paused = true
  playbackRate = 1
  preservesPitch = false
  play = vi.fn(async () => {
    this.paused = false
  })
  pause = vi.fn(() => {
    this.paused = true
  })
  load = vi.fn()
  private readonly listeners = new Map<string, Set<() => void>>()

  addEventListener(event: string, listener: () => void): void {
    const eventListeners = this.listeners.get(event) ?? new Set<() => void>()
    eventListeners.add(listener)
    this.listeners.set(event, eventListeners)
  }

  removeEventListener(event: string, listener: () => void): void {
    this.listeners.get(event)?.delete(listener)
  }
}

class FakeFrameScheduler implements FrameScheduler {
  private nextId = 0
  private readonly callbacks = new Map<number, () => void>()

  requestFrame(callback: () => void): number {
    const id = this.nextId
    this.nextId += 1
    this.callbacks.set(id, callback)
    return id
  }

  cancelFrame(handle: unknown): void {
    this.callbacks.delete(handle as number)
  }

  flush(): void {
    const callbacks = [...this.callbacks.values()]
    this.callbacks.clear()
    callbacks.forEach((callback) => callback())
  }
}
