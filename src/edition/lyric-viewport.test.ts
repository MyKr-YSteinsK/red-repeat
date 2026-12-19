import { afterEach, describe, expect, it, vi } from 'vitest'
import { getReadableViewport, readerEdges, visibleLyricTop } from './lyric-viewport'

function layer(className: string, position: string, box: DOMRect) {
  const element = document.createElement('div')
  element.className = className
  element.style.position = position
  element.getBoundingClientRect = () => box
  document.body.append(element)
  return element
}

const lyric = new DOMRect(16, 640, 361, 48)

describe('readable song viewport', () => {
  afterEach(() => {
    document.body.replaceChildren()
    vi.unstubAllGlobals()
  })

  it('keeps both the top inset and the bottom bar clear when there is no player', () => {
    vi.stubGlobal('innerHeight', 852)
    const bar = layer('practice-page-tools', 'fixed', new DOMRect(0, 764, 393, 88))
    bar.style.setProperty('--song-safe-top', '59px')
    expect(readerEdges()).toEqual({ top: 59, bottom: 764 })
    expect(visibleLyricTop(lyric, 20)).toBe(71)
    expect(visibleLyricTop(lyric, 640)).toBe(640)
    expect(visibleLyricTop(lyric, 728)).toBe(704)
    layer('practice-dock', 'fixed', new DOMRect(0, 638, 393, 126))
    expect(visibleLyricTop(lyric, 640)).toBe(578)
  })

  it('uses the visible window when zoom or a keyboard shrinks it', () => {
    vi.stubGlobal('innerHeight', 852)
    vi.stubGlobal('visualViewport', { offsetTop: 80, height: 380 })
    layer('practice-page-tools', 'fixed', new DOMRect(0, 764, 393, 88))
    layer('full-song-player', 'fixed', new DOMRect(0, 590, 393, 174))
    expect(getReadableViewport(lyric)).toEqual({ top: 80, bottom: 460 })
    expect(visibleLyricTop(lyric, 500)).toBe(400)
  })

  it('stays above the landscape home indicator when the bar moves to the top', () => {
    vi.stubGlobal('innerHeight', 393)
    const bar = layer('practice-page-tools', 'sticky', new DOMRect(59, 0, 734, 56))
    bar.style.setProperty('--song-safe-bottom', '21px')
    expect(readerEdges()).toEqual({ top: 56, bottom: 372 })
    expect(visibleLyricTop(lyric, 341)).toBe(312)
  })

  it('reserves the sticky height after scrolling but not the area beside the desktop player', () => {
    vi.stubGlobal('innerHeight', 850)
    const bar = layer('practice-page-tools', 'sticky', new DOMRect(0, 224, 1048, 56))
    bar.style.top = '4px'
    layer('full-song-player', 'fixed', new DOMRect(840, 110, 288, 230))
    expect(getReadableViewport(lyric)).toEqual({ top: 60, bottom: 850 })
    expect(visibleLyricTop(lyric, 620)).toBe(620)
    expect(visibleLyricTop(lyric, 10)).toBe(72)
  })
})
