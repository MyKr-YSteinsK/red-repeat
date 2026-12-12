import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Catalog, RuntimeEdition } from '../library/runtime-schema'
import { getTimingOverridesStorageKey } from '../practice/practice-timing-overrides'
import { createRuntimeClient, RuntimeClientError } from '../runtime/runtime-client'
import { SettingsPage } from './SettingsPage'

const first = {
  songId: 'first-light', title: 'First Light', artist: 'A Composer',
  editionUrl: '/first-light/edition.json', coverUrl: '/first-light/cover.webp',
}
const second = {
  ...first, songId: 'second-song', title: 'Second Song', editionUrl: '/second-song/edition.json',
}
const catalog: Catalog = { contractVersion: 3, contentHash: 'f'.repeat(64), editions: [first, second] }
const edition: RuntimeEdition = {
  contractVersion: 3,
  song: { songId: first.songId, title: first.title, artist: first.artist },
  contentHash: 'a'.repeat(64),
  audio: {
    url: '/library-runtime/songs/first-light/audio.m4a',
    sourceHash: 'b'.repeat(64), runtimeHash: 'c'.repeat(64), durationMs: 1000,
    format: { container: 'm4a', codec: 'aac-lc', bitrateKbps: 192, sampleRate: 48000, channels: 2 },
  },
  artwork: { coverSmallUrl: first.coverUrl, coverLargeUrl: first.coverUrl },
  features: [],
  practiceUrl: '/library-runtime/songs/first-light/practice.json',
  timelineUrl: '/library-runtime/songs/first-light/timeline.json',
  lyricsUrl: '/library-runtime/songs/first-light/lyrics.json',
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

function setup() {
  window.localStorage.setItem(getTimingOverridesStorageKey(first.songId), JSON.stringify({
    schemaVersion: 3, songId: first.songId, editionContentHash: edition.contentHash,
    audioSourceHash: edition.audio.sourceHash, baseTimelineUrl: edition.timelineUrl,
    occurrences: { o001: { startMs: 40 } },
  }))
  const client = createRuntimeClient()
  const loadEdition = vi.spyOn(client, 'loadEdition').mockImplementation(async (url) => {
    if (url === second.editionUrl) {
      throw new RuntimeClientError({
        kind: 'http', logicalPath: url, url, status: 503, message: `HTTP 503: ${url}`,
      })
    }
    return edition
  })
  vi.spyOn(client, 'loadLyrics').mockResolvedValue({
    segments: [{ id: 's001', lyrics: 'First line', translation: '第一句' }],
  })
  vi.spyOn(client, 'loadTimeline').mockResolvedValue({
    audioSourceHash: edition.audio.sourceHash,
    sections: [{ id: 'verse', label: '主歌', startMs: 0, endMs: 1000 }],
    occurrences: [{ id: 'o001', segmentId: 's001', sectionId: 'verse', startMs: 50, endMs: 350 }],
  })
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  const { unmount } = render(
    <SettingsPage
      catalogState={{ status: 'ready', catalog }}
      runtimeClient={client}
      homeHref="/red-repeat/"
      onRetryCatalog={vi.fn()}
    />,
  )
  const panel = within(screen.getByRole('region', { name: '微调导出' }))
  const start = () => fireEvent.click(panel.getByRole('button', { name: '生成并下载修复包' }))
  return { panel, start, download, loadEdition, unmount }
}

describe('Settings timing export', () => {
  it('names omitted songs separately from the downloaded overrides', async () => {
    const { panel, start, download } = setup()
    start()
    const alert = await panel.findByRole('alert')
    expect(alert).toHaveTextContent(/1 首歌读取失败.*Second Song：.*HTTP 503/)
    expect(alert).not.toHaveTextContent(second.editionUrl)
    expect(panel.getByRole('status')).toHaveTextContent(/1 首歌.*red-repeat-timing-fixes-all.md/)
    expect(download).toHaveBeenCalledOnce()
    const preview = panel.getByText(/canonical startMs/)
    expect(preview).toHaveTextContent('First Light')
    expect(preview).not.toHaveTextContent('Second Song')
  })

  it.each(['change scope', 'leave settings'])('discards a late batch after %s', async (action) => {
    const { panel, start, download, loadEdition, unmount } = setup()
    // One song has data ready while a second read ignores cancellation.
    let failRead!: (error: Error) => void
    loadEdition.mockResolvedValueOnce(edition).mockReturnValueOnce(
      new Promise((_, reject) => { failRead = reject }),
    )
    await act(async () => { start() })
    const signal = loadEdition.mock.calls[1][1]?.signal
    expect(panel.getByRole('status')).toHaveTextContent('切换范围会取消')
    expect(panel.getByRole('button')).toBeDisabled()
    if (action === 'leave settings') {
      unmount()
    } else {
      fireEvent.change(panel.getByLabelText('导出范围'), { target: { value: second.songId } })
      start()
      expect(await panel.findByRole('alert')).toHaveTextContent('Second Song：歌曲资源暂不可用')
    }
    expect(signal?.aborted).toBe(true)
    await act(async () => { failRead(new Error('已过期')) })
    expect(download).not.toHaveBeenCalled()
    if (action === 'change scope') {
      expect(panel.getByRole('alert')).toHaveTextContent('Second Song：歌曲资源暂不可用')
      expect(panel.queryByRole('status')).toBeNull()
    }
  })

  it('allows retry when the download cannot start', async () => {
    const { panel, start, download } = setup()
    fireEvent.change(panel.getByLabelText('导出范围'), { target: { value: first.songId } })
    download.mockImplementationOnce(() => { throw new Error('无法下载') })
    start()
    expect(await panel.findByRole('alert')).toHaveTextContent('导出失败，请重试')
    start()
    expect(await panel.findByText(/red-repeat-timing-fix-first-light.md/)).toBeInTheDocument()
    expect(panel.queryByRole('alert')).toBeNull()
  })
})
