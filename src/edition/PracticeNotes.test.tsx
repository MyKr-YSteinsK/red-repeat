import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PracticeNotes } from './PracticeNotes'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function prepare(top: number, height: number) {
  vi.stubGlobal('innerHeight', 852)
  vi.stubGlobal('scrollY', 235)
  const scroll = vi.fn()
  vi.stubGlobal('scrollTo', scroll)
  const { container } = render(<>
    <PracticeNotes notes={[{ title: '跟唱提示', body: '第一个音读长。' }, { body: '在这里换气。' }]} />
    <aside className="practice-dock" style={{ position: 'fixed' }} />
  </>)
  const dock = container.querySelector('aside')!
  dock.getBoundingClientRect = () => new DOMRect(0, 672, 393, 122)
  const details = container.querySelector('details')!
  details.getBoundingClientRect = () => new DOMRect(52, top, 300, height)
  const summary = container.querySelector('summary')!
  return { scroll, details, summary }
}

describe('practice hints', () => {
  it('reveals a bottom hint above the actual player and keeps native keyboard focus', () => {
    const { details, scroll, summary } = prepare(618, 120)
    summary.focus()
    fireEvent.click(summary)
    fireEvent(details, new Event('toggle'))
    expect(details.open).toBe(true)
    expect(document.activeElement).toBe(summary)
    expect(screen.getByText('跟唱提示').tagName).toBe('STRONG')
    expect(screen.getByText('在这里换气。').querySelector('strong')).toBeNull()
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 313, behavior: 'instant' })
    fireEvent.click(summary)
    fireEvent(details, new Event('toggle'))
    expect(details.open).toBe(false)
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('leaves a fully visible explanation where it is', () => {
    const { details, scroll, summary } = prepare(322, 160)
    fireEvent.click(summary)
    fireEvent(details, new Event('toggle'))
    expect(scroll).not.toHaveBeenCalled()
  })

  it('preserves the heading of a hint taller than the readable area', () => {
    const { details, scroll, summary } = prepare(410, 760)
    fireEvent.click(summary)
    fireEvent(details, new Event('toggle'))
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 645, behavior: 'instant' })
  })

  it('does not follow a late toggle after the reader has moved on', () => {
    const { details, scroll, summary } = prepare(618, 120)
    fireEvent.click(summary)
    vi.stubGlobal('scrollY', 170)
    fireEvent(details, new Event('toggle'))
    expect(scroll).not.toHaveBeenCalled()
  })
})
