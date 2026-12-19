import { afterEach, describe, expect, it, vi } from 'vitest'
import { cueSongCover } from './song-cue'

function setup(reduced = false) {
  const preference = Object.assign(new EventTarget(), { matches: reduced })
  vi.stubGlobal('matchMedia', () => preference)
  const link = document.createElement('a')
  link.className = 'catalog-entry-link'
  const cover = document.createElement('img')
  const title = document.createElement('span')
  title.className = 'catalog-title'
  link.append(cover, title)
  const motion = { cancel: vi.fn(), pause: vi.fn(), play: vi.fn() }
  const accent = { cancel: vi.fn() }
  const animate = vi.fn(() => motion as unknown as Animation)
  const tint = vi.fn(() => accent as unknown as Animation)
  cover.animate = animate
  title.animate = tint
  vi.useFakeTimers()
  return { cover, motion, accent, animate, tint, preference }
}

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'))
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('song cover cues', () => {
  it('never starts an effect for reduced motion or a placeholder cover', () => {
    const { cover, preference, animate, tint } = setup(true)
    expect(cueSongCover(cover, 'return')).toBeUndefined()
    preference.matches = false
    cover.dataset.placeholder = 'true'
    expect(cueSongCover(cover, 'open')).toBeUndefined()
    expect(animate).not.toHaveBeenCalled()
    expect(tint).not.toHaveBeenCalled()
  })

  it('cancels a pending opening on the very first new gesture', () => {
    const { cover, motion, tint } = setup()
    cueSongCover(cover, 'open')
    expect(motion.pause).toHaveBeenCalledOnce()
    window.dispatchEvent(new Event('pointerdown'))
    vi.advanceTimersToNextFrame()
    expect(motion.play).not.toHaveBeenCalled()
    expect(motion.cancel).toHaveBeenCalledOnce()
    expect(tint).not.toHaveBeenCalled()
  })

  it('stops both parts of a return if the preference changes while visible', () => {
    const { cover, motion, accent, tint, preference } = setup()
    cueSongCover(cover, 'return')
    vi.advanceTimersToNextFrame()
    expect(motion.play).toHaveBeenCalledOnce()
    expect(tint).toHaveBeenCalledOnce()
    preference.dispatchEvent(new Event('change'))
    window.dispatchEvent(new Event('wheel'))
    expect(motion.cancel).toHaveBeenCalledOnce()
    expect(accent.cancel).toHaveBeenCalledOnce()
  })

  it('never replays a pending cue after leaving the page', () => {
    const { cover, motion, accent } = setup()
    const stop = cueSongCover(cover, 'return')
    stop?.()
    vi.advanceTimersToNextFrame()
    expect(motion.play).not.toHaveBeenCalled()
    expect(accent.cancel).toHaveBeenCalledOnce()
  })
})
