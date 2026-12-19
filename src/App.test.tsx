import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { addPracticeQueueItem, readPracticeQueue, type PracticeQueueItem } from './practice/practice-queue'
import type { RuntimeEdition } from './library/runtime-schema'
import {
  createRuntimeClient,
  type RuntimeClient,
} from './runtime/runtime-client'
import {
  downloadSongRuntime,
  readSongDownloadState,
} from './pwa/song-download'

const routeModuleControl = vi.hoisted(() => ({
  settingsLoadGate: undefined as Promise<void> | undefined,
  settingsFailures: 0,
  timingDebuggerFailures: 0,
  settingsLoads: 0,
  timingDebuggerLoads: 0,
}))

const initialCachesDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'caches',
)

vi.mock('./pwa/song-download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pwa/song-download')>()
  return {
    ...actual,
    downloadSongRuntime: vi.fn(actual.downloadSongRuntime),
    readSongDownloadState: vi.fn(actual.readSongDownloadState),
  }
})

vi.mock('./settings/SettingsPage', async (importOriginal) => {
  routeModuleControl.settingsLoads += 1
  if (routeModuleControl.settingsLoadGate) {
    await routeModuleControl.settingsLoadGate
  }
  if (routeModuleControl.settingsFailures > 0) {
    routeModuleControl.settingsFailures -= 1
    throw new Error('settings chunk unavailable')
  }
  return importOriginal<typeof import('./settings/SettingsPage')>()
})

vi.mock('./debugger/TimingDebuggerPage', async (importOriginal) => {
  routeModuleControl.timingDebuggerLoads += 1
  if (routeModuleControl.timingDebuggerFailures > 0) {
    routeModuleControl.timingDebuggerFailures -= 1
    throw new Error('timing debugger chunk unavailable')
  }
  return importOriginal<typeof import('./debugger/TimingDebuggerPage')>()
})

const emptyCatalog = {
  contractVersion: 3,
  contentHash: 'a'.repeat(64),
  editions: [],
}

const populatedCatalog = {
  contractVersion: 3,
  contentHash: 'b'.repeat(64),
  editions: [
    {
      songId: 'first-light',
      title: 'First Light',
      artist: 'A Composer',
      album: 'Returning',
      year: 2026,
      coverUrl: '/library-runtime/songs/first-light/cover-small.a.webp',
      editionUrl: '/library-runtime/songs/first-light/edition.a.json',
    },
    {
      songId: 'second-signal',
      title: 'Second Signal',
      artist: 'Another Composer',
      coverUrl: '/library-runtime/songs/second-signal/cover-small.b.webp',
      editionUrl: '/library-runtime/songs/second-signal/edition.b.json',
    },
  ],
}

const boundaryCatalog = {
  contractVersion: 3,
  contentHash: 'f'.repeat(64),
  editions: [
    {
      songId: 'long-card',
      title: 'A Very Long Song Title That Must Stay On One Line',
      artist: 'Very Long Primary Artist Name × Another Collaborating Artist × Guest Artist',
      year: 2025,
      coverUrl: '/library-runtime/songs/long-card/cover-small.a.webp',
      editionUrl: '/library-runtime/songs/long-card/edition.a.json',
    },
    {
      songId: 'year-only',
      title: 'Year Only',
      artist: 'A Short Artist',
      year: 2024,
      coverUrl: '/library-runtime/songs/year-only/cover-small.b.webp',
      editionUrl: '/library-runtime/songs/year-only/edition.b.json',
    },
  ],
}

const runtimeEditionForApp: RuntimeEdition = {
  contractVersion: 3,
  contentHash: 'c'.repeat(64),
  song: {
    songId: 'first-light',
    title: 'First Light',
    artist: 'A Composer',
    album: 'Returning',
    year: 2026,
  },
  lyricsUrl: '/library-runtime/songs/first-light/lyrics.a.json',
  timelineUrl: '/library-runtime/songs/first-light/timeline.a.json',
  practiceUrl: '/library-runtime/songs/first-light/practice.a.json',
  features: [],
  audio: {
    url: '/library-runtime/songs/first-light/audio.a.m4a',
    sourceHash: 'd'.repeat(64),
    runtimeHash: 'e'.repeat(64),
    durationMs: 1000,
    format: {
      container: 'm4a',
      codec: 'aac-lc',
      bitrateKbps: 192,
      sampleRate: 48000,
      channels: 2,
    },
  },
  artwork: {
    coverSmallUrl: '/library-runtime/songs/first-light/cover-small.a.webp',
    coverLargeUrl: '/library-runtime/songs/first-light/cover-large.a.webp',
  },
}

const secondRuntimeEditionForApp = {
  ...runtimeEditionForApp,
  contentHash: 'e'.repeat(64),
  song: {
    songId: 'second-signal',
    title: 'Second Signal',
    artist: 'Another Composer',
  },
  lyricsUrl: '/library-runtime/songs/second-signal/lyrics.b.json',
  timelineUrl: '/library-runtime/songs/second-signal/timeline.b.json',
  practiceUrl: '/library-runtime/songs/second-signal/practice.b.json',
  audio: {
    ...runtimeEditionForApp.audio,
    url: '/library-runtime/songs/second-signal/audio.b.m4a',
  },
  artwork: {
    coverSmallUrl:
      '/library-runtime/songs/second-signal/cover-small.b.webp',
    coverLargeUrl:
      '/library-runtime/songs/second-signal/cover-large.b.webp',
  },
}

const resumeTimelineForApp = {
  audioSourceHash: 'd'.repeat(64),
  sections: [{ id: 'verse', label: 'Verse', startMs: 0, endMs: 1000 }],
  occurrences: [
    resumeOccurrence('o001', 100, 300),
    resumeOccurrence('o002', 400, 600),
  ],
}

const resumePracticeForApp = {
  units: [
    {
      id: 'p001',
      sectionId: 'verse',
      label: '主歌 B',
      occurrenceIds: ['o001', 'o002'],
    },
  ],
}

const resumeLyricsForApp = {
  segments: [
    { id: 's001', lyrics: 'First resume line', translation: '第一句' },
    { id: 's002', lyrics: 'Second resume line', translation: '第二句' },
  ],
}

beforeEach(async () => {
  routeModuleControl.settingsLoadGate = undefined
  routeModuleControl.settingsFailures = 0
  routeModuleControl.timingDebuggerFailures = 0
  routeModuleControl.settingsLoads = 0
  routeModuleControl.timingDebuggerLoads = 0
  const actual = await vi.importActual<typeof import('./pwa/song-download')>(
    './pwa/song-download',
  )
  vi.mocked(downloadSongRuntime)
    .mockReset()
    .mockImplementation(actual.downloadSongRuntime)
  vi.mocked(readSongDownloadState)
    .mockReset()
    .mockImplementation(actual.readSongDownloadState)
  const emptyCache = {
    match: vi.fn(async () => undefined),
  } as unknown as Cache
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { open: vi.fn(async () => emptyCache) },
  })
  window.history.replaceState({}, '', '/')
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  if (initialCachesDescriptor) {
    Object.defineProperty(globalThis, 'caches', initialCachesDescriptor)
  } else {
    delete (globalThis as { caches?: CacheStorage }).caches
  }
})

describe('App Library consumer', () => {
  it('does not load optional route modules on the Catalog entry', async () => {
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    expect(await screen.findByRole('heading', { name: '曲库' })).toBeInTheDocument()
    expect(routeModuleControl.settingsLoads).toBe(0)
    expect(routeModuleControl.timingDebuggerLoads).toBe(0)
  })

  it('shows an accessible local loading state while the Settings chunk is pending', async () => {
    let releaseSettingsLoad: (() => void) | undefined
    const settingsLoadGate = new Promise<void>((resolve) => {
      releaseSettingsLoad = resolve
    })
    routeModuleControl.settingsLoadGate = settingsLoadGate
    window.history.replaceState({}, '', '/#settings')

    render(<App runtimeClient={clientFor(emptyCatalog)} />)

    expect(await screen.findByRole('status')).toHaveTextContent(
      '正在加载设置模块…',
    )
    await act(async () => {
      releaseSettingsLoad?.()
    })
    expect(
      await screen.findByRole('heading', { name: '设置' }),
    ).toBeInTheDocument()
  })

  it('recovers from a failed Timing Debugger chunk without reloading the document', async () => {
    routeModuleControl.timingDebuggerFailures = 1
    window.history.replaceState({}, '', '/#timing=debug')
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    expect(
      await screen.findByRole('alert', { name: '页面加载错误' }),
    ).toHaveTextContent('Timing Debugger模块暂时无法加载。')
    fireEvent.click(screen.getByRole('button', { name: '重试加载' }))

    expect(
      await screen.findByRole('heading', { name: '选择一首歌' }),
    ).toBeInTheDocument()
    expect(window.location.hash).toBe('#timing=debug')
  })

  it('keeps the existing empty Library state for a zero-edition catalog', async () => {
    render(<App runtimeClient={clientFor(emptyCatalog)} />)

    expect(
      await screen.findByRole('heading', { name: '还没有歌曲' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('添加歌曲后，它们会显示在这里。'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('你的第一首歌会出现在这里。'),
    ).toBeInTheDocument()
  })

  it('shows an explicit loading state while catalog fetch is pending', async () => {
    let resolveResponse: ((response: Response) => void) | undefined
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve
        }),
    )
    const client = createRuntimeClient({ fetchImpl })

    render(<App runtimeClient={client} />)

    expect(screen.getByRole('status')).toHaveTextContent('正在读取歌曲…')
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce())
    resolveResponse?.(jsonResponse(emptyCatalog))
    expect(
      await screen.findByRole('heading', { name: '还没有歌曲' }),
    ).toBeInTheDocument()
  })

  it('keeps the first keystrokes and focus while the catalog arrives', async () => {
    const client = warmClientForApp()
    const catalog = await client.loadCatalog()
    let complete!: () => void
    vi.mocked(client.loadCatalog).mockImplementationOnce(() => new Promise(resolve => {
      complete = () => resolve(catalog)
    }))
    render(<App runtimeClient={client} />)
    const search = screen.getByRole('searchbox')
    search.focus()
    fireEvent.change(search, { target: { value: 'second' } })
    expect(screen.getByRole('status')).toHaveTextContent('正在读取歌曲…')
    expect(screen.queryByText('没有找到歌曲')).not.toBeInTheDocument()
    await act(async () => complete())
    expect(screen.getByRole('searchbox')).toBe(search)
    expect(search).toHaveFocus()
    expect(search).toHaveValue('second')
    expect(screen.getByRole('link', { name: '打开 Second Signal' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '打开 First Light' })).not.toBeInTheDocument()
  })

  it('shows a recoverable error and retries the catalog', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(jsonResponse(emptyCatalog))
    const client = createRuntimeClient({ fetchImpl })

    render(<App runtimeClient={client} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '暂时读不到曲库，请检查网络后重试。',
    )
    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    expect(
      await screen.findByRole('heading', { name: '还没有歌曲' }),
    ).toBeInTheDocument()
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('keeps a direct edition route recoverable when the catalog fails', async () => {
    window.history.replaceState({}, '', '/#edition=first-light')
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (fetchImpl.mock.calls.length === 1) {
        throw new TypeError('offline')
      }
      return responseForAppUrl(input)
    })

    render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)

    expect(
      await screen.findByRole('alert', { name: '歌曲错误' }),
    ).toHaveTextContent(
      '暂时读不到曲库，请检查网络后重试。',
    )
    expect(
      screen.queryByRole('heading', { name: '正在打开歌曲…' }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    await screen.findByRole('main', { name: 'First Light' })
    expect(
      screen.getByRole('heading', { name: 'First Light' }),
    ).toBeInTheDocument()
  })

  it('keeps a missing edition separate from a catalog error', async () => {
    window.history.replaceState({}, '', '/#edition=missing')
    render(<App runtimeClient={clientFor(emptyCatalog)} />)

    expect(
      await screen.findByRole('heading', {
        name: '曲库里没有这首歌',
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('alert', { name: '歌曲错误' }),
    ).not.toBeInTheDocument()
  })

  it('opens the dev-only Timeline Debugger from its explicit hash route', async () => {
    window.history.replaceState(
      {},
      '',
      '/#debug=timeline&edition=first-light',
    )
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    expect(
      await screen.findByRole('heading', { name: 'Timeline Debugger' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute(
      'data-debugger-state',
      'ready',
    )
    expect(screen.getByText('First Light')).toBeInTheDocument()
    expect(screen.getByText('a'.repeat(64))).toBeInTheDocument()
    expect(screen.getByText('d'.repeat(64))).toBeInTheDocument()
    expect(screen.queryByText('曲库')).not.toBeInTheDocument()
  })

  it('opens the normal-product Timing Debugger route', async () => {
    window.history.replaceState({}, '', '/#timing=debug')
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    expect(
      await screen.findByRole('heading', { name: '选择一首歌' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /First Light/ }),
    ).toHaveAttribute('href', '/#timing=debug&edition=first-light')
  })

  it('opens a direct Occurrence Timing Debugger link and keeps the safe Song Edition return target', async () => {
    window.history.replaceState(
      {},
      '',
      '/#timing=debug&edition=first-light&occurrence=o002&return=edition',
    )
    render(
      <App
        runtimeClient={createRuntimeClient({ fetchImpl: vi.fn(async input => responseForResumeUrl(input)) })}
      />,
    )

    const target = await screen.findByRole('button', { name: /Second resume line/ })
    expect(target).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: '返回刚才的歌曲' })).toHaveAttribute(
      'href',
      '/#edition=first-light&continue=1',
    )
  })

  it('shows an explicit debugger state for an unknown runtime edition', async () => {
    window.history.replaceState({}, '', '/#debug=timeline&edition=missing')
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    expect(
      await screen.findByRole('heading', {
        name: 'The requested edition is not in the runtime catalog.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute(
      'data-debugger-state',
      'missing-edition',
    )
  })

  it('shows the empty runtime catalog state inside the dev debugger', async () => {
    window.history.replaceState({}, '', '/#debug=timeline&edition=first-light')
    render(<App runtimeClient={clientFor(emptyCatalog)} />)

    expect(
      await screen.findByRole('heading', {
        name: 'The runtime catalog is empty.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute(
      'data-debugger-state',
      'empty',
    )
  })

  it('keeps debugger runtime resource failures explicit', async () => {
    window.history.replaceState({}, '', '/#debug=timeline&edition=first-light')
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.endsWith('/catalog.json')) {
        return jsonResponse(populatedCatalog)
      }
      throw new TypeError('offline')
    })

    render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)

    expect(
      await screen.findByRole('alert', { name: 'Could not load First Light.' }),
    ).toHaveTextContent(
      'Runtime network while reading /library-runtime/songs/first-light/edition.a.json.',
    )
  })

  it('renders the catalog as mobile-friendly song cards', async () => {
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    expect(screen.getByText('Curated by MyKr')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '设置' })).toHaveAttribute(
      'href',
      '/#settings',
    )
    await screen.findByRole('heading', { name: '全部歌曲' })
    expect(screen.getAllByRole('heading', { name: '曲库' })).toHaveLength(1)
    expect(screen.getByRole('heading', { name: '全部歌曲' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: '最近学习' }),
    ).not.toBeInTheDocument()
    expect(document.querySelectorAll('[data-song-id]')).toHaveLength(2)
    expect(
      await screen.findByRole('link', { name: '打开 First Light' }),
    ).toHaveAttribute('href', '/#edition=first-light')
    expect(document.querySelectorAll('.catalog-arrow')).toHaveLength(0)
    expect(document.querySelectorAll('.catalog-entry-main')).toHaveLength(2)
    expect(
      screen.getAllByRole('button', { name: /下载 (First Light|Second Signal)/ }),
    ).toHaveLength(2)
    const firstDownloadButton = screen.getByRole('button', {
      name: '下载 First Light',
    })
    expect(firstDownloadButton).toBeInTheDocument()
    expect(firstDownloadButton.closest('a')).toBeNull()
    expect(
      screen.getByRole('button', { name: '下载 Second Signal' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: '打开 Second Signal' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Returning / 2026')).toBeInTheDocument()
    expect(screen.getByText('Another Composer')).toBeInTheDocument()
    expect(screen.queryByText(/liner edition/i)).not.toBeInTheDocument()
  })

  it('keeps long catalog metadata inside one compact card row', async () => {
    render(<App runtimeClient={clientFor(boundaryCatalog)} />)

    const longTitle = 'A Very Long Song Title That Must Stay On One Line'
    const longArtist =
      'Very Long Primary Artist Name × Another Collaborating Artist × Guest Artist'
    const longLink = await screen.findByRole('link', {
      name: `打开 ${longTitle}`,
    })
    const longCard = longLink.closest('.catalog-entry')
    const artist = screen.getByText(longArtist)

    expect(longCard).not.toBeNull()
    expect(artist).toHaveClass('catalog-artist')
    expect(screen.getByText('2025')).toHaveClass('catalog-meta')
    expect(document.querySelectorAll('.catalog-download-slot')).toHaveLength(2)
    expect(longCard?.querySelector('.catalog-download-slot')?.parentElement).toHaveClass(
      'catalog-entry-main',
    )
    expect(screen.queryByText('↗')).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: '打开 Year Only' }),
    ).toBeInTheDocument()
  })

  it('keeps one download task observable across a same-document route change and allows cancellation', async () => {
    const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
    const cache = {
      match: vi.fn(async () => undefined),
    } as unknown as Cache
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: { open: vi.fn(async () => cache) },
    })
    vi.mocked(downloadSongRuntime).mockImplementation(
      (_edition, _client, options) =>
        new Promise((_, reject) => {
          options?.onProgress?.({ phase: 'preparing', completedResources: 0 })
          options?.onProgress?.({
            phase: 'downloading',
            completedResources: 2,
            totalResources: 9,
          })
          options?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('cancelled'), { name: 'AbortError' }))
          })
        }),
    )

    try {
      render(<App runtimeClient={clientFor(populatedCatalog)} />)
      fireEvent.click(
        await screen.findByRole('button', { name: '下载 First Light' }),
      )
      expect(
        await screen.findByRole('button', { name: '取消下载 First Light' }),
      ).toBeInTheDocument()
      expect(screen.getByText('已核验 2/9 项')).toBeInTheDocument()
      expect(downloadSongRuntime).toHaveBeenCalledOnce()

      fireEvent.click(screen.getByRole('link', { name: '设置' }))
      expect(await screen.findByRole('heading', { name: '设置' })).toBeInTheDocument()
      fireEvent.click(
        within(screen.getByRole('main')).getByRole('link', {
          name: '返回曲库',
        }),
      )
      expect(
        await screen.findByRole('button', { name: '取消下载 First Light' }),
      ).toBeInTheDocument()
      expect(screen.getByText('已核验 2/9 项')).toBeInTheDocument()
      expect(downloadSongRuntime).toHaveBeenCalledOnce()

      fireEvent.click(
        screen.getByRole('button', { name: '取消下载 First Light' }),
      )
      expect(
        await screen.findByRole('button', { name: '下载 First Light' }),
      ).toBeInTheDocument()
      expect(
        screen.getByText('下载已取消。', { selector: '.catalog-download-error' }),
      ).toBeInTheDocument()
    } finally {
      if (originalCaches) {
        Object.defineProperty(globalThis, 'caches', originalCaches)
      } else {
        delete (globalThis as { caches?: CacheStorage }).caches
      }
    }
  })

  it('keeps installed, removing, installing, and failed download states in the compact slot', async () => {
    const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
    const originalFetch = globalThis.fetch
    const cacheEntries = new Map<string, Response>()
    const requestKey = (request: RequestInfo | URL): string => {
      if (typeof request === 'string') {
        return new URL(request, window.location.origin).toString()
      }
      return request instanceof URL ? request.toString() : request.url
    }
    const cache = {
      match: vi.fn(async (request: RequestInfo | URL) =>
        cacheEntries.get(requestKey(request))?.clone(),
      ),
      put: vi.fn(async (request: RequestInfo | URL, response: Response) => {
        cacheEntries.set(requestKey(request), response.clone())
      }),
      delete: vi.fn(async (request: RequestInfo | URL) =>
        cacheEntries.delete(requestKey(request)),
      ),
      keys: vi.fn(async () =>
        [...cacheEntries.keys()].map((url) => new Request(url)),
      ),
    } as unknown as Cache
    const storage = {
      open: vi.fn(async () => cache),
    } as unknown as CacheStorage
    const manifestUrl = new URL(
      '/.red-repeat/song-downloads/first-light.json',
      window.location.origin,
    ).toString()
    const snapshotEdition = populatedCatalog.editions[0]
    const snapshotLogicalPaths = [
      snapshotEdition.editionUrl,
      snapshotEdition.coverUrl,
      runtimeEditionForApp.lyricsUrl,
      runtimeEditionForApp.timelineUrl,
      runtimeEditionForApp.practiceUrl,
      runtimeEditionForApp.artwork.coverLargeUrl,
      runtimeEditionForApp.audio.url,
    ]
    const resourceUrls = snapshotLogicalPaths.map((logicalPath) =>
      new URL(logicalPath, window.location.origin).toString(),
    )
    cacheEntries.set(
      manifestUrl,
      new Response(JSON.stringify({
        schemaVersion: 2,
        songId: 'first-light',
        contentHash: 'c'.repeat(64),
        catalogEdition: snapshotEdition,
        urls: resourceUrls,
        installedAt: 100,
      })),
    )
    resourceUrls.forEach((resourceUrl, index) => {
      const logicalPath = snapshotLogicalPaths[index]
      const response =
        logicalPath === snapshotEdition.editionUrl
          ? jsonResponse(runtimeEditionForApp)
          : logicalPath === runtimeEditionForApp.lyricsUrl
            ? jsonResponse({ segments: [] })
            : logicalPath === runtimeEditionForApp.timelineUrl
              ? jsonResponse({
                  audioSourceHash: runtimeEditionForApp.audio.sourceHash,
                  sections: [],
                  occurrences: [],
                })
              : logicalPath === runtimeEditionForApp.practiceUrl
                ? jsonResponse({ units: [] })
                : new Response(new Uint8Array([1, 2, 3]))
      cacheEntries.set(resourceUrl, response)
    })

    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: storage,
    })
    let rejectDownload: ((reason?: unknown) => void) | undefined
    globalThis.fetch = vi.fn(
      () => new Promise<Response>((_resolve, reject) => {
        rejectDownload = reject
      }),
    ) as unknown as typeof fetch

    try {
      render(<App runtimeClient={clientFor(populatedCatalog)} />)

      expect(await screen.findByText('已下载')).toBeInTheDocument()
      const installedState = screen.getByText('已下载')
      expect(installedState).toHaveClass('catalog-download-state')
      expect(installedState).not.toHaveClass('catalog-download-button')
      expect(installedState).not.toHaveClass('control-button')
      expect(installedState.tagName).toBe('SPAN')

      const firstCard = document.querySelector<HTMLElement>(
        '[data-song-id="first-light"]',
      )
      const firstSurface = firstCard?.querySelector<HTMLElement>(
        '.catalog-entry-surface',
      )
      const secondCard = document.querySelector<HTMLElement>(
        '[data-song-id="second-signal"]',
      )
      const secondSurface = secondCard?.querySelector<HTMLElement>(
        '.catalog-entry-surface',
      )
      expect(firstSurface).not.toBeNull()
      expect(secondSurface).not.toBeNull()
      expect(
        screen.queryByRole('button', { name: '移除下载 Second Signal' }),
      ).not.toBeInTheDocument()

      fireEvent.pointerDown(secondSurface!, {
        pointerId: 2,
        pointerType: 'touch',
        clientX: 220,
        clientY: 24,
      })
      fireEvent.pointerMove(secondSurface!, {
        pointerId: 2,
        pointerType: 'touch',
        clientX: 160,
        clientY: 24,
      })
      fireEvent.pointerUp(secondSurface!, {
        pointerId: 2,
        pointerType: 'touch',
        clientX: 160,
        clientY: 24,
      })
      expect(secondCard).not.toHaveAttribute('data-swipe-open', 'true')

      fireEvent.pointerDown(firstSurface!, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: 220,
        clientY: 24,
      })
      fireEvent.pointerMove(firstSurface!, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: 160,
        clientY: 25,
      })
      fireEvent.pointerUp(firstSurface!, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: 160,
        clientY: 25,
      })

      expect(firstCard).toHaveAttribute('data-swipe-open', 'true')
      expect(firstSurface).toHaveStyle({
        transform: 'translate3d(-68px, 0, 0)',
      })

      // The synthetic click emitted after the swipe is suppressed; the next tap closes the tray.
      fireEvent.click(firstSurface!)
      expect(firstCard).toHaveAttribute('data-swipe-open', 'true')
      expect(window.location.hash).toBe('')
      fireEvent.click(firstSurface!)
      expect(firstCard).not.toHaveAttribute('data-swipe-open')
      expect(window.location.hash).toBe('')

      const deleteButton = screen.getByRole('button', {
        name: '移除下载 First Light',
      })
      fireEvent.focus(deleteButton)
      expect(firstCard).toHaveAttribute('data-swipe-open', 'true')

      fireEvent.click(deleteButton)
      expect(
        await screen.findByRole('button', { name: '下载 First Light' }),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '下载 First Light' })).not.toHaveClass('control-button')

      fireEvent.click(
        screen.getByRole('button', { name: '下载 Second Signal' }),
      )
      const installingButton = await screen.findByRole('button', {
        name: '取消下载 Second Signal',
      })
      expect(installingButton).toBeEnabled()

      rejectDownload?.(new Error('offline'))
      expect(
        await screen.findByRole('button', { name: '重试 Second Signal' }),
      ).toBeInTheDocument()
      expect(
        screen.getByText('下载失败，请检查网络后重试。', {
          selector: '.catalog-download-error',
        }),
      ).toBeInTheDocument()
    } finally {
      globalThis.fetch = originalFetch
      if (originalCaches) {
        Object.defineProperty(globalThis, 'caches', originalCaches)
      } else {
        delete (globalThis as { caches?: CacheStorage }).caches
      }
    }
  })

  it('enters an edition without autoplay and returns through browser history', async () => {
    render(<App runtimeClient={clientFor(populatedCatalog)} />)

    fireEvent.click(
      await screen.findByRole('link', { name: '打开 First Light' }),
    )
    expect(
      await screen.findByRole('heading', { name: 'First Light' }),
    ).toBeInTheDocument()
    expect(screen.getByText('A Composer')).toBeInTheDocument()

    fireEvent.click(
      within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }),
    )
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '曲库' })).toBeInTheDocument()
    })
  })

  it.each(['cancel', 'search', 'filter', 'another song'])(
    'ignores the first cold result after %s, even if the loader ignores abort',
    async action => {
      const client = warmClientForApp()
      let complete!: () => void
      vi.mocked(client.loadEdition).mockImplementationOnce(() => new Promise(resolve => {
        complete = () => resolve(runtimeEditionForApp)
      }))
      render(<App runtimeClient={client} />)
      const origin = await screen.findByRole('link', { name: '打开 First Light' })
      fireEvent.click(origin)
      await waitFor(() => expect(client.loadEdition).toHaveBeenCalledOnce())
      const signal = vi.mocked(client.loadEdition).mock.calls[0][1]?.signal
      expect(screen.getByText('正在打开《First Light》…')).toHaveAttribute('role', 'status')

      const search = screen.getByRole('searchbox')
      if (action === 'search') fireEvent.change(search, { target: { value: 'second' } })
      if (action === 'filter') fireEvent.click(screen.getByRole('checkbox', { name: '仅显示离线可用' }))
      if (action === 'cancel') fireEvent.click(screen.getByRole('button', { name: '取消打开' }))
      if (action === 'another song') {
        fireEvent.click(screen.getByRole('link', { name: '打开 Second Signal' }))
        await screen.findByRole('heading', { name: 'Second Signal' })
      }
      expect(signal?.aborted).toBe(true)
      await act(async () => complete())
      expect(screen.queryByRole('heading', { name: 'First Light' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '取消打开' })).not.toBeInTheDocument()
      if (action === 'another song') {
        expect(screen.getByRole('heading', { name: 'Second Signal' })).toBeInTheDocument()
      } else {
        expect(window.location.hash).toBe('#library')
        expect(screen.getByRole('searchbox')).toBe(search)
        if (action === 'cancel') expect(origin).toHaveFocus()
        if (action === 'search') expect(search).toHaveValue('second')
        if (action === 'filter') expect(screen.getByRole('checkbox', { name: '仅显示离线可用' })).toBeChecked()
      }
    },
  )

  async function returnToWarmCatalog() {
    const client = warmClientForApp()
    render(<App runtimeClient={client} />)
    fireEvent.click(await screen.findByRole('link', { name: '打开 First Light' }))
    await screen.findByRole('heading', { name: 'First Light' })
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }))
    await screen.findByRole('heading', { name: '曲库' })
    return client
  }

  it('keeps the mounted Catalog until a warm entry has confirmed its manifest', async () => {
    const client = await returnToWarmCatalog()
    const catalogMain = screen.getByRole('main')
    const delayed = delayManifestRead()
    try {
      fireEvent.click(screen.getByRole('link', { name: '打开 First Light' }))
      await waitFor(() => expect(delayed.open).toHaveBeenCalled())
      expect(screen.getByRole('main')).toBe(catalogMain)
      expect(screen.getByText('正在打开《First Light》…')).toHaveAttribute('role', 'status')
      expect(screen.queryByRole('heading', { name: '正在打开歌曲…' })).not.toBeInTheDocument()
      await act(async () => delayed.resolve())
      await screen.findByRole('heading', { name: 'First Light' })
      expect(screen.queryByText('正在打开《First Light》…')).not.toBeInTheDocument()
      expect(client.loadEdition).toHaveBeenCalledOnce()
      expect(client.loadLyrics).toHaveBeenCalledOnce()
      expect(client.loadTimeline).toHaveBeenCalledOnce()
      expect(client.loadPractice).toHaveBeenCalledOnce()
    } finally {
      delayed.restore()
    }
  })

  it.each(['search', 'clear', 'filter'])('respects a newer %s while warming a song', async (action) => {
    window.history.replaceState({}, '', '/red-repeat/?test=1#library')
    await returnToWarmCatalog()
    const search = screen.getByRole('searchbox')
    const filter = screen.getByRole('checkbox', { name: '仅显示离线可用' })
    fireEvent.change(search, { target: { value: 'first' } })
    const delayed = delayManifestRead()
    try {
      fireEvent.click(screen.getByRole('link', { name: '打开 First Light' }))
      await waitFor(() => expect(delayed.open).toHaveBeenCalled())
      if (action === 'search') {
        fireEvent.change(search, { target: { value: 'second' } })
      } else if (action === 'clear') {
        fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))
      } else {
        fireEvent.click(filter)
      }
      expect(screen.queryByText('正在打开《First Light》…')).not.toBeInTheDocument()
      await act(async () => delayed.resolve())
      expect(screen.getByRole('searchbox')).toBe(search)
      expect(window.location.href).toMatch(/\/red-repeat\/\?test=1#library$/)
      if (action === 'filter') {
        expect(filter).toBeChecked()
        expect(search).toHaveValue('first')
      } else {
        expect(search).toHaveValue(action === 'clear' ? '' : 'second')
        expect(screen.getByRole('link', { name: '打开 Second Signal' })).toBeInTheDocument()
        if (action === 'clear') expect(search).toHaveFocus()
      }
    } finally {
      delayed.restore()
    }
  })

  it('discards a cancelled warm entry before opening another song', async () => {
    await returnToWarmCatalog()
    const delayed = delayManifestRead()
    try {
      fireEvent.click(screen.getByRole('link', { name: '打开 First Light' }))
      await waitFor(() => expect(delayed.open).toHaveBeenCalled())
      window.history.replaceState({}, '', '/#library')
      fireEvent(window, new PopStateEvent('popstate'))
      await act(async () => delayed.resolve())
      expect(screen.getByRole('heading', { name: '曲库' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'First Light' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('link', { name: '打开 Second Signal' }))
      await screen.findByRole('heading', { name: 'Second Signal' })
      expect(screen.queryByRole('heading', { name: 'First Light' })).not.toBeInTheDocument()
    } finally {
      delayed.restore()
    }
  })

  it('shows legacy Practice resume metadata without loading song Runtime until the user continues', async () => {
    window.localStorage.setItem(
      'red-repeat:practice:first-light',
      JSON.stringify({
        schemaVersion: 1,
        practiceUnitId: 'p001',
        currentOccurrenceId: 'o002',
        coveredUntilByUnit: { p001: 'o002' },
        updatedAt: 200,
      }),
    )
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.endsWith('/catalog.json')) return jsonResponse(populatedCatalog)
      return responseForResumeUrl(input)
    })

    render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)

    expect(await screen.findByRole('link', { name: '打开 First Light' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '曲库' })).toBeInTheDocument()
    const resume = screen.getByRole('region', { name: '继续上次学习' })
    expect(resume).toHaveTextContent('继续学唱')
    expect(resume).not.toHaveTextContent('o002')
    expect(screen.getByRole('link', { name: '继续学唱：First Light' })).toBeInTheDocument()
    expect(screen.queryByText('开始学唱')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.catalog-continue-link')).toHaveLength(1)
    expect(
      fetchImpl.mock.calls.some(([input]) =>
        /\/edition\.|\/practice\.|\/timeline\./.test(String(input)),
      ),
    ).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(String(fetchImpl.mock.calls[0]?.[0])).toMatch(/\/catalog\.json$/)

    fireEvent.click(screen.getByRole('link', { name: '继续学唱：First Light' }))
    expect(await screen.findByRole('heading', { name: 'First Light' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('region', { name: '学唱工作台' })).toHaveAttribute(
        'data-current-occurrence-id',
        'o002',
      )
    })
  })

  it('restores persisted Practice state after entering an edition', async () => {
    window.localStorage.setItem(
      'red-repeat:practice:first-light',
      JSON.stringify({
        schemaVersion: 1,
        practiceUnitId: 'p001',
        currentOccurrenceId: 'o002',
        coveredUntilByUnit: { p001: 'o002' },
        updatedAt: 200,
      }),
    )
    const fetchImpl = vi.fn<typeof fetch>(async (input) => responseForResumeUrl(input))

    render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)

    fireEvent.click(await screen.findByRole('link', { name: '打开 First Light' }))
    expect(await screen.findByRole('heading', { name: 'First Light' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '主歌 B' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('region', { name: '学唱工作台' })).toHaveAttribute(
        'data-current-occurrence-id',
        'o002',
      )
    })
  })

  it('keeps catalog order and filters title or artist in Unicode text', async () => {
    render(<App runtimeClient={createRuntimeClient({ fetchImpl: vi.fn(async (input) => responseForResumeUrl(input)) })} />)

    await screen.findByRole('link', { name: '打开 Second Signal' })
    expect(screen.getByRole('link', { name: '打开 First Light' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: '最近学习' }),
    ).not.toBeInTheDocument()

    const search = screen.getByRole('searchbox', { name: '搜索歌曲、歌手、专辑或罗马字' })
    fireEvent.change(search, { target: { value: 'another' } })
    expect(screen.getByRole('link', { name: '打开 Second Signal' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '打开 First Light' })).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'returning' } })
    expect(screen.getByRole('link', { name: '打开 First Light' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '打开 Second Signal' })).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: '不存在' } })
    expect(screen.getByRole('status')).toHaveTextContent('没有找到歌曲')
    expect(screen.queryByRole('link', { name: '打开 Second Signal' })).not.toBeInTheDocument()
  })

  it('shows only the verified H1 snapshot in offline mode while Catalog H2 refresh is pending', async () => {
    const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {},
    })
    const snapshotH1 = {
      ...populatedCatalog.editions[0],
      title: 'First Light H1',
      editionUrl: '/library-runtime/songs/first-light/edition.h1.json',
    }
    const catalogH2 = {
      ...populatedCatalog,
      contentHash: 'c'.repeat(64),
      editions: [
        {
          ...populatedCatalog.editions[0],
          title: 'First Light H2',
          editionUrl: '/library-runtime/songs/first-light/edition.h2.json',
        },
        populatedCatalog.editions[1],
      ],
    }
    vi.mocked(readSongDownloadState).mockImplementation(async (songId) =>
      songId === snapshotH1.songId
        ? {
            songId,
            status: 'installed',
            editionUrl: snapshotH1.editionUrl,
            snapshotEdition: snapshotH1,
          }
        : { songId, status: 'not-installed' },
    )
    vi.mocked(downloadSongRuntime).mockImplementation(
      (_edition, _client, options) =>
        new Promise<Awaited<ReturnType<typeof downloadSongRuntime>>>(
          (_resolve, reject) => {
            options?.signal?.addEventListener('abort', () => {
              reject(Object.assign(new Error('cancelled'), { name: 'AbortError' }))
            })
          },
        ),
    )

    try {
      render(<App runtimeClient={clientFor(catalogH2)} />)
      const offlineFilter = await screen.findByRole('checkbox', {
        name: '仅显示离线可用',
      })
      await waitFor(() => expect(downloadSongRuntime).toHaveBeenCalledTimes(1))

      fireEvent.click(offlineFilter)
      expect(
        await screen.findByRole('link', { name: '打开 First Light H1' }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('link', { name: '打开 First Light H2' }),
      ).not.toBeInTheDocument()
      expect(downloadSongRuntime).toHaveBeenCalledTimes(1)
      fireEvent.click(
        screen.getByRole('button', { name: '取消下载 First Light H1' }),
      )
      expect(
        await screen.findByText('已取消更新，原离线版本仍可用。', {
          selector: '.catalog-download-error',
        }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: '打开 First Light H1' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: '下载更新 First Light H2' }),
      ).toBeInTheDocument()

      fireEvent.change(
        screen.getByRole('searchbox', {
          name: '搜索歌曲、歌手、专辑或罗马字',
        }),
        { target: { value: 'H2' } },
      )
      expect(
        await screen.findByText('没有符合条件的离线歌曲'),
      ).toBeInTheDocument()

      fireEvent.change(
        screen.getByRole('searchbox', {
          name: '搜索歌曲、歌手、专辑或罗马字',
        }),
        { target: { value: 'H1' } },
      )
      expect(
        await screen.findByRole('link', { name: '打开 First Light H1' }),
      ).toBeInTheDocument()
      expect(downloadSongRuntime).toHaveBeenCalledTimes(1)
    } finally {
      if (originalCaches) {
        Object.defineProperty(globalThis, 'caches', originalCaches)
      } else {
        delete (globalThis as { caches?: CacheStorage }).caches
      }
    }
  })

  it('reports unavailable offline verification and disables downloads without Cache Storage', async () => {
    const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: undefined,
    })

    try {
      render(<App runtimeClient={clientFor(populatedCatalog)} />)
      const offlineFilter = await screen.findByRole('checkbox', {
        name: '仅显示离线可用',
      })
      fireEvent.click(offlineFilter)
      expect(await screen.findByText('无法确认离线状态')).toBeInTheDocument()
      fireEvent.click(offlineFilter)
      expect(
        within(document.querySelector('[data-song-id="first-light"]')!).getByText(
          '离线下载不可用',
        ),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: '下载 First Light' }),
      ).not.toBeInTheDocument()
    } finally {
      if (originalCaches) {
        Object.defineProperty(globalThis, 'caches', originalCaches)
      } else {
        delete (globalThis as { caches?: CacheStorage }).caches
      }
    }
  })

  it('distinguishes pending, unverifiable, and confirmed-empty offline results', async () => {
    const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {},
    })
    const pendingReaders: Array<
      (state: Awaited<ReturnType<typeof readSongDownloadState>>) => void
    > = []
    vi.mocked(readSongDownloadState).mockImplementation(
      (songId) =>
        new Promise((resolve) =>
          pendingReaders.push((state) => resolve({ ...state, songId })),
        ),
    )

    try {
      const { unmount } = render(
        <App runtimeClient={clientFor(populatedCatalog)} />,
      )
      fireEvent.click(
        await screen.findByRole('checkbox', { name: '仅显示离线可用' }),
      )
      expect(
        screen.getByText('正在核验离线状态'),
      ).toBeInTheDocument()

      await act(async () => {
        pendingReaders.forEach((resolve) =>
          resolve({ songId: '', status: 'failed' }),
        )
      })
      expect(
        await screen.findByText('无法确认离线状态'),
      ).toBeInTheDocument()

      unmount()
      vi.mocked(readSongDownloadState).mockImplementation(async (songId) => ({
        songId,
        status: 'not-installed',
      }))
      render(<App runtimeClient={clientFor(populatedCatalog)} />)
      fireEvent.click(
        await screen.findByRole('checkbox', { name: '仅显示离线可用' }),
      )
      expect(
        await screen.findByText('没有符合条件的离线歌曲'),
      ).toBeInTheDocument()
    } finally {
      if (originalCaches) {
        Object.defineProperty(globalThis, 'caches', originalCaches)
      } else {
        delete (globalThis as { caches?: CacheStorage }).caches
      }
    }
  })

  it('clears a catalog search and keeps focus in the search field', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => responseForResumeUrl(input))
    render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)
    await screen.findByRole('link', { name: '打开 Second Signal' })
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'first' } })
    expect(screen.queryByRole('link', { name: '打开 Second Signal' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))
    expect(search).toHaveValue('')
    expect(search).toHaveFocus()
    expect(screen.getByRole('link', { name: '打开 Second Signal' })).toBeInTheDocument()
  })

  it('keeps catalog search and its visible anchor across same-document edition navigation', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => responseForResumeUrl(input))
    const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY')
    const originalScrollTo = Object.getOwnPropertyDescriptor(window, 'scrollTo')
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 420,
    })
    const scrollTo = vi.fn()
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    })

    try {
      render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)
      await screen.findByRole('link', { name: '打开 Second Signal' })
      const search = screen.getByRole('searchbox', { name: '搜索歌曲、歌手、专辑或罗马字' })
      fireEvent.change(search, { target: { value: 'first' } })

      const editionLink = screen.getByRole('link', { name: '打开 First Light' })
      const catalogEntry = editionLink.closest<HTMLElement>('.catalog-entry')
      expect(catalogEntry).not.toBeNull()
      const rect = vi
        .fn<() => DOMRect>()
        .mockReturnValueOnce({ top: 60, bottom: 160 } as DOMRect)
        .mockReturnValueOnce({ top: 60, bottom: 160 } as DOMRect)
        .mockReturnValueOnce({ top: 95, bottom: 195 } as DOMRect)
      catalogEntry!.getBoundingClientRect = rect

      const timeOrigin = window.performance.timeOrigin
      fireEvent.click(editionLink)
      expect(await screen.findByRole('heading', { name: 'First Light' })).toBeInTheDocument()
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ behavior: 'auto', top: 0 })
      scrollTo.mockClear()
      fireEvent.click(
        within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }),
      )

      expect(await screen.findByRole('searchbox', { name: '搜索歌曲、歌手、专辑或罗马字' })).toHaveValue('first')
      expect(screen.getByRole('link', { name: '打开 First Light' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: '打开 Second Signal' })).not.toBeInTheDocument()
      expect(window.performance.timeOrigin).toBe(timeOrigin)
      expect(fetchImpl.mock.calls.filter(([input]) => String(input).endsWith('/catalog.json'))).toHaveLength(1)
      expect(scrollTo).toHaveBeenCalledOnce()
      expect(scrollTo).toHaveBeenCalledWith(
        expect.objectContaining({ behavior: 'auto', top: expect.any(Number) }),
      )

      fireEvent.click(
        screen.getByRole('checkbox', { name: '仅显示离线可用' }),
      )
      fireEvent.click(screen.getByRole('link', { name: '设置' }))
      expect(
        await screen.findByRole('heading', { name: '设置' }),
      ).toBeInTheDocument()
      fireEvent.click(
        within(screen.getByRole('main')).getByRole('link', {
          name: '返回曲库',
        }),
      )
      expect(
        await screen.findByRole('checkbox', { name: '仅显示离线可用' }),
      ).toBeChecked()
      expect(
        screen.getByRole('searchbox', {
          name: '搜索歌曲、歌手、专辑或罗马字',
        }),
      ).toHaveValue('first')
    } finally {
      if (originalScrollY) {
        Object.defineProperty(window, 'scrollY', originalScrollY)
      } else {
        delete (window as { scrollY?: number }).scrollY
      }
      if (originalScrollTo) {
        Object.defineProperty(window, 'scrollTo', originalScrollTo)
      } else {
        delete (window as { scrollTo?: typeof window.scrollTo }).scrollTo
      }
    }
  })
})

describe('switching between saved practice lines and songs', () => {
  function queueLine(n: number, overrides: Partial<PracticeQueueItem> = {}) {
    const target = {
      songId: 'first-light',
      editionContentHash: runtimeEditionForApp.contentHash,
      audioSourceHash: runtimeEditionForApp.audio.sourceHash,
      timelineUrl: runtimeEditionForApp.timelineUrl,
      practiceUnitId: 'p001',
      occurrenceId: `o00${n}`,
      segmentId: `s00${n}`,
      addedAt: n,
      ...overrides,
    }
    expect(addPracticeQueueItem(target)).toBe('added')
  }

  async function openQueue() {
    const client = createRuntimeClient({ fetchImpl: vi.fn(async input => responseForResumeUrl(input)) })
    const editionReads = vi.spyOn(client, 'loadEdition')
    render(<App runtimeClient={client} />)
    const toggle = await screen.findByRole('button', { name: /待练/ })
    expect(editionReads).not.toHaveBeenCalled()
    fireEvent.click(toggle)
    return { toggle, editionReads }
  }

  it('reorders without another read and opens the newly first occurrence before returning to its row', async () => {
    queueLine(1)
    queueLine(2)
    const { editionReads } = await openQueue()
    const second = await screen.findByRole('link', { name: /Second resume line/ })
    expect(editionReads).toHaveBeenCalledOnce()
    expect(second).toHaveTextContent('第 1 段 2 句')
    fireEvent.click(screen.getByRole('button', { name: '整理' }))
    fireEvent.click(screen.getByRole('button', { name: '待练第 1 项下移' }))
    expect(screen.getByRole('button', { name: '待练第 2 项上移' })).toHaveFocus()
    expect(screen.getAllByRole('link', { name: /学唱 / })[0]).toBe(second)
    expect(editionReads).toHaveBeenCalledOnce()
    fireEvent.click(second)
    expect(await screen.findByRole('region', { name: '学唱工作台' })).toHaveAttribute('data-current-occurrence-id', 'o002')
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }))
    const returned = await screen.findByRole('link', { name: /Second resume line/ })
    expect(returned.closest('li')).toHaveFocus()
    expect(screen.getByRole('button', { name: /待练/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('leaves unavailable lines in the queue but never links them to a replacement edition or segment', async () => {
    queueLine(1, { editionContentHash: 'f'.repeat(64) })
    queueLine(1, { audioSourceHash: '0'.repeat(64) })
    queueLine(1, { timelineUrl: '/library-runtime/previous.json' })
    queueLine(1, { segmentId: 's002' })
    queueLine(2, { practiceUnitId: 'p002' })
    queueLine(2, { songId: 'not-in-library' })
    await openQueue()
    expect(await screen.findAllByText('版本或歌词已变化')).toHaveLength(5)
    expect(screen.getByText('曲库中已无此歌')).toBeVisible()
    expect(screen.queryByRole('link', { name: /学唱 / })).toBeNull()
    expect(readPracticeQueue().items).toHaveLength(6)
    expect(document.querySelector('.practice-queue-panel')).not.toHaveTextContent(/not-in-library|[os]00[12]/)
  })

  it('moves focus after removal and keeps the original records when a write fails', async () => {
    queueLine(1)
    queueLine(2)
    const { toggle } = await openQueue()
    const first = await screen.findByRole('link', { name: /First resume line/ })
    fireEvent.click(screen.getByRole('button', { name: '整理' }))
    const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    try {
      fireEvent.click(screen.getByRole('button', { name: /移出待练第 2 项/ }))
      expect(screen.getByRole('alert')).toHaveTextContent('未能保存')
      expect(readPracticeQueue().items).toHaveLength(2)
    } finally {
      save.mockRestore()
    }
    fireEvent.click(screen.getByRole('button', { name: /移出待练第 2 项/ }))
    expect(first.closest('li')).toHaveFocus()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /移出待练第 1 项/ }))
    expect(toggle).toHaveFocus()
    expect(readPracticeQueue().items).toHaveLength(0)
    expect(screen.getByText(/在学唱或全曲/)).toBeVisible()
  })

  it('keeps a later edit when a queued line is still opening', async () => {
    queueLine(1)
    queueLine(2)
    await openQueue()
    const link = await screen.findByRole('link', { name: /First resume line/ })
    fireEvent.click(screen.getByRole('button', { name: '整理' }))
    const delayed = delayManifestRead()
    try {
      fireEvent.click(link)
      await waitFor(() => expect(delayed.open).toHaveBeenCalled())
      fireEvent.click(screen.getByRole('button', { name: /移出待练第 1 项/ }))
      await act(async () => delayed.resolve())
      expect(readPracticeQueue().items.map(item => item.occurrenceId)).toEqual(['o002'])
      expect(window.location.hash).not.toContain('edition=')
      expect(screen.getByRole('link', { name: /Second resume line/ }).closest('li')).toHaveFocus()
    } finally {
      delayed.restore()
    }
  })

  it('does not restore an old queue after the user starts searching during validation', async () => {
    queueLine(1)
    render(<App runtimeClient={createRuntimeClient({ fetchImpl: vi.fn(async input => responseForResumeUrl(input)) })} />)
    const toggle = await screen.findByRole('button', { name: /待练/ })
    const delayed = delayManifestRead()
    try {
      fireEvent.click(toggle)
      await screen.findByText('正在核对…')
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'second' } })
      await act(async () => delayed.resolve())
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(await screen.findByRole('link', { name: '打开 Second Signal' })).toBeVisible()
      expect(screen.queryByText('First resume line')).toBeNull()
    } finally {
      delayed.restore()
    }
  })
})

describe('returning to the catalog during offline verification', () => {
  const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY')!
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  let scrollY: number
  let entryTop: number
  let finishRead: (() => void) | undefined
  const scrollTo = vi.fn()
  const offlineFilter = () => screen.getByRole('checkbox', { name: '仅显示离线可用' })
  const songLink = (title: string) => screen.findByRole('link', { name: `打开 ${title}` })

  beforeEach(() => {
    scrollY = 420
    entryTop = 60
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY })
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo)
    scrollTo.mockClear()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.songId === 'first-light') {
        return { top: entryTop, bottom: entryTop + 100 } as DOMRect
      }
      return originalRect.call(this)
    })
  })

  afterEach(() => {
    finishRead?.()
    finishRead = undefined
    Object.defineProperty(window, 'scrollY', originalScrollY)
    vi.restoreAllMocks()
  })

  async function returnWithVerificationPending() {
    const firstEdition = populatedCatalog.editions[0]
    const editionUrl = firstEdition.editionUrl.replace('edition.a.json', `edition.${runtimeEditionForApp.contentHash}.json`)
    const catalog = {
      ...populatedCatalog,
      editions: [{ ...firstEdition, editionUrl }, ...populatedCatalog.editions.slice(1)],
    }
    const installed = (songId: string): Awaited<ReturnType<typeof readSongDownloadState>> => {
      const snapshotEdition = catalog.editions.find((edition) => edition.songId === songId)!
      return { songId, status: 'installed', editionUrl: snapshotEdition.editionUrl, snapshotEdition }
    }
    vi.mocked(readSongDownloadState).mockImplementation(async (songId) => installed(songId))
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.endsWith('/catalog.json')) return jsonResponse(catalog)
      if (url.endsWith(editionUrl)) return jsonResponse(runtimeEditionForApp)
      return responseForResumeUrl(input)
    })
    render(<App runtimeClient={createRuntimeClient({ fetchImpl })} />)
    await screen.findByLabelText('已下载 First Light')
    fireEvent.click(offlineFilter())
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'first' } })
    fireEvent.click(await songLink('First Light'))
    await screen.findByRole('heading', { name: 'First Light' })

    const pending = new Promise<void>((resolve) => { finishRead = resolve })
    vi.mocked(readSongDownloadState).mockImplementation(async (songId) => {
      await pending
      return installed(songId)
    })
    scrollY = 0
    entryTop = 180
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }))
    const search = await screen.findByRole('searchbox')
    expect(search).toHaveValue('first')
    expect(offlineFilter()).toBeChecked()
    expect(screen.getByText('正在核验离线状态')).toBeInTheDocument()
    scrollTo.mockClear()
    return search
  }

  it('restores the song anchor when verification finishes without a new user action', async () => {
    await returnWithVerificationPending()
    fireEvent.scroll(window)
    expect(scrollTo).not.toHaveBeenCalled()

    await act(async () => { finishRead?.() })
    await songLink('First Light')
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ behavior: 'auto', top: 120 })
  })

  it('does not reinstate the catalog scroll after switching to the queue', async () => {
    await returnWithVerificationPending()
    const queue = screen.getByRole('button', { name: /待练/ })
    fireEvent.click(queue)
    await act(async () => { finishRead?.() })
    expect(queue).toHaveAttribute('aria-pressed', 'true')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('does not restore an obsolete catalog position after the returning user changes the query', async () => {
    const search = await returnWithVerificationPending()
    fireEvent.change(search, { target: { value: 'second' } })

    await act(async () => { finishRead?.() })
    await songLink('Second Signal')
    expect(screen.queryByRole('link', { name: '打开 First Light' })).not.toBeInTheDocument()
    expect(search).toHaveValue('second')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('keeps the new results and focus after clearing a query during verification', async () => {
    const search = await returnWithVerificationPending()
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))

    await act(async () => { finishRead?.() })
    await songLink('First Light')
    await songLink('Second Signal')
    expect(search).toHaveValue('')
    expect(search).toHaveFocus()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('keeps the new filter when the offline filter is turned off during verification', async () => {
    await returnWithVerificationPending()
    fireEvent.click(offlineFilter())
    await songLink('First Light')
    expect(offlineFilter()).not.toBeChecked()
    expect(scrollTo).not.toHaveBeenCalled()

    await act(async () => { finishRead?.() })
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it.each([
    ['mouse wheel', () => fireEvent.wheel(window, { deltaY: 200 })],
    ['touch scroll', () => fireEvent.touchMove(window, { touches: [{}] })],
    ['PageDown', () => fireEvent.keyDown(document.body, { key: 'PageDown' })],
  ] as const)('keeps the new viewport after %s during verification', async (_, move) => {
    await returnWithVerificationPending()
    move()
    scrollY = 48
    fireEvent.scroll(window)

    await act(async () => { finishRead?.() })
    await songLink('First Light')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('saves a fresh position when continuing while verification is pending', async () => {
    await returnWithVerificationPending()
    const delayedEntry = delayManifestRead()
    try {
      scrollY = 80
      fireEvent.click(await screen.findByRole('link', { name: /^继续.+：First Light$/ }))
      await waitFor(() => expect(delayedEntry.open).toHaveBeenCalled())
      await act(async () => { finishRead?.() })
      await songLink('First Light')
      expect(scrollTo).not.toHaveBeenCalled()
    } finally {
      await act(async () => delayedEntry.resolve())
      delayedEntry.restore()
    }

    await screen.findByRole('heading', { name: 'First Light' })
    scrollTo.mockClear()
    scrollY = 0
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }))
    await songLink('First Light')
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ behavior: 'auto', top: 80 })
  })

  it('does not revive a cancelled return after navigating away before verification finishes', async () => {
    const search = await returnWithVerificationPending()
    fireEvent.change(search, { target: { value: 'second' } })
    fireEvent.click(screen.getByRole('link', { name: '设置' }))
    await screen.findByRole('heading', { name: '设置' })

    await act(async () => { finishRead?.() })
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: '返回曲库' }))
    await songLink('Second Signal')
    expect(screen.getByRole('searchbox')).toHaveValue('second')
    expect(offlineFilter()).toBeChecked()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

function clientFor(payload: unknown): RuntimeClient {
  return createRuntimeClient({
    fetchImpl: vi.fn(async (input) => responseForAppUrl(input, payload)),
  })
}

function warmClientForApp(): RuntimeClient {
  const catalog = {
    ...populatedCatalog,
    editions: populatedCatalog.editions.map((entry, index) => ({
      ...entry,
      editionUrl: `/library-runtime/songs/${entry.songId}/edition.${(index === 0 ? 'c' : 'e').repeat(64)}.json`,
    })),
  }
  return {
    loadCatalog: vi.fn(async () => catalog),
    loadEdition: vi.fn(async (url: string) => url.includes('first-light') ? runtimeEditionForApp : secondRuntimeEditionForApp),
    loadLyrics: vi.fn(async () => ({ segments: [] })),
    loadTimeline: vi.fn(async () => ({ audioSourceHash: 'd'.repeat(64), sections: [], occurrences: [] })),
    loadPractice: vi.fn(async () => ({ units: [] })),
    resolveAsset: (url: string) => url,
  } as unknown as RuntimeClient
}

function delayManifestRead() {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'caches')
  let resolveCache!: (cache: Cache) => void
  const pending = new Promise<Cache>(resolve => { resolveCache = resolve })
  const open = vi.fn(() => pending)
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open } })
  return {
    open,
    resolve: () => resolveCache({ match: vi.fn(async () => undefined) } as unknown as Cache),
    restore: () => {
      if (original) Object.defineProperty(globalThis, 'caches', original)
      else delete (globalThis as { caches?: CacheStorage }).caches
    },
  }
}

function responseForAppUrl(input: RequestInfo | URL, catalog: unknown = populatedCatalog): Response {
  const url = String(input)
  if (url.endsWith('/catalog.json')) {
    return jsonResponse(catalog)
  }
  if (url.endsWith('/edition.a.json')) {
    return jsonResponse(runtimeEditionForApp)
  }
  if (url.endsWith('/edition.b.json')) {
    return jsonResponse(secondRuntimeEditionForApp)
  }
  if (url.endsWith('/lyrics.a.json')) {
    return jsonResponse({ segments: [] })
  }
  if (url.endsWith('/timeline.a.json')) {
    return jsonResponse({
      audioSourceHash: 'a'.repeat(64),
      sections: [],
      occurrences: [],
    })
  }
  if (url.endsWith('/practice.a.json')) {
    return jsonResponse({ units: [] })
  }
  throw new Error(`unexpected App runtime URL: ${url}`)
}

function responseForResumeUrl(input: RequestInfo | URL): Response {
  const url = String(input)
  if (url.endsWith('/catalog.json')) {
    return jsonResponse(populatedCatalog)
  }
  if (url.endsWith('/edition.a.json')) {
    return jsonResponse(runtimeEditionForApp)
  }
  if (url.endsWith('/edition.b.json')) {
    return jsonResponse(secondRuntimeEditionForApp)
  }
  if (url.endsWith('/timeline.a.json')) {
    return jsonResponse(resumeTimelineForApp)
  }
  if (url.endsWith('/practice.a.json')) {
    return jsonResponse(resumePracticeForApp)
  }
  return jsonResponse(resumeLyricsForApp)
}

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    headers: { 'content-type': 'application/json' },
  })
}

function resumeOccurrence(id: string, startMs: number, endMs: number) {
  return {
    id,
    segmentId: `s${id.slice(1)}`,
    sectionId: 'verse',
    startMs: startMs - 50,
    endMs: endMs + 50,
  }
}
