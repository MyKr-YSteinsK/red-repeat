import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createRuntimeClient } from '../runtime/runtime-client'
import { CatalogEditionCard } from './CatalogEditionCard'

afterEach(cleanup)

const edition = {
  songId: 'first-light',
  title: 'First Light',
  artist: 'A Composer',
  coverUrl: '/library-runtime/songs/first-light/cover.webp',
  editionUrl: '/library-runtime/songs/first-light/edition.json',
}

function cardProps() {
  return {
    edition,
    downloadEdition: edition,
    runtimeClient: createRuntimeClient(),
    download: { songId: edition.songId, status: 'not-installed' as const },
    isRemoving: false,
    isDownloadAvailable: true,
    onDownload: vi.fn(),
    onCancelDownload: vi.fn(),
    onRemove: vi.fn(),
    onBeforeNavigate: vi.fn(),
    isSwipeOpen: false,
    onSwipeOpen: vi.fn(),
    onSwipeClose: vi.fn(),
  }
}

const task = {
  kind: 'download',
  songId: edition.songId,
  editionUrl: edition.editionUrl,
  source: 'manual',
  phase: 'downloading',
  completedResources: 2,
  totalResources: 9,
} as const

it('keeps one live region for the song and announces phase changes and completion', () => {
  const props = cardProps()
  const { container, rerender } = render(<CatalogEditionCard {...props} />)
  const live = container.querySelector('[aria-live="polite"]')
  expect(live).toBeEmptyDOMElement()
  const button = screen.getByRole('button', { name: '下载 First Light' })
  button.focus()
  rerender(<CatalogEditionCard {...props} task={{ ...task, status: 'running' }} />)
  expect(screen.getByRole('button', { name: '取消下载 First Light' })).toHaveFocus()
  expect(live).toHaveTextContent('First Light，正在核验并下载资源')
  rerender(<CatalogEditionCard {...props} task={{ ...task, status: 'running', completedResources: 8 }} />)
  expect(live).toHaveTextContent('First Light，正在核验并下载资源')
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '8')
  expect(screen.getByText('已核验 8/9 项').closest('.catalog-download-slot')).toBeNull()
  const installed = { songId: edition.songId, status: 'installed' as const, editionUrl: edition.editionUrl }
  rerender(<CatalogEditionCard {...props} download={installed}
    task={{ ...task, status: 'completed', resultState: installed }} />)
  expect(live).toHaveTextContent('First Light，下载完成，已可离线播放。')
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  rerender(<CatalogEditionCard {...props} download={installed} />)
  expect(live).toBeEmptyDOMElement()
})

it('keeps failed refresh feedback outside the action slot and retries the new edition', () => {
  const props = cardProps()
  const next = { ...edition, title: 'First Light H2', editionUrl: '/library-runtime/songs/first-light/h2.json' }
  const previous = { songId: edition.songId, status: 'installed' as const, editionUrl: edition.editionUrl }
  const message = '更新失败，仍保留原离线版本。'
  render(<CatalogEditionCard {...props} download={previous} downloadEdition={next}
    task={{ ...task, status: 'failed', resultState: previous, message, editionUrl: next.editionUrl }} />)
  expect(screen.getByText(message).closest('.catalog-download-slot')).toBeNull()
  expect(screen.getByText(`First Light，${message}`)).toHaveAttribute('aria-live', 'polite')
  fireEvent.click(screen.getByRole('button', { name: '重试更新 First Light H2' }))
  expect(props.onDownload).toHaveBeenCalledWith(next)
})

it('shows a local cover on failure and retries the artwork when back online', () => {
  const props = cardProps()
  const { container } = render(<CatalogEditionCard {...props} />)
  const cover = container.querySelector<HTMLImageElement>('.catalog-cover')!
  const source = cover.src
  fireEvent.error(cover)
  expect(cover).toHaveAttribute('data-placeholder', 'true')
  expect(cover.src).not.toBe(source)
  expect(screen.getByRole('button', { name: '下载 First Light' })).toBeEnabled()
  fireEvent(window, new Event('online'))
  expect(cover).not.toHaveAttribute('data-placeholder')
  expect(cover.src).toBe(source)
  expect(props.onDownload).not.toHaveBeenCalled()
})
