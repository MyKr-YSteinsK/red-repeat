// Keep the original reading position unless the lyric button would be obscured.
export function visibleLyricTop(rect: DOMRect, requestedTop: number): number {
  if (rect.height <= 0) return requestedTop
  const { top, bottom } = getReadableViewport(rect)
  if (requestedTop >= top && requestedTop + rect.height <= bottom) return requestedTop
  const margin = Math.min(12, Math.max(0, (bottom - top - rect.height) / 2))
  return Math.max(top + margin, Math.min(requestedTop, bottom - margin - rect.height))
}

// Measure the actual bar. The phone row occupies the bottom edge while a
// wider reader reserves the top for sticky navigation.
export function readerEdges(): { top: number; bottom: number } {
  const visualTop = window.visualViewport?.offsetTop ?? 0
  const visualBottom = Math.min(
    window.innerHeight,
    visualTop + (window.visualViewport?.height ?? window.innerHeight),
  )
  let top = visualTop
  let bottom = visualBottom
  const nav = document.querySelector<HTMLElement>('.practice-page-tools')
  if (nav) {
    const rect = nav.getBoundingClientRect()
    const style = getComputedStyle(nav)
    if (style.position === 'fixed') {
      top = Math.max(top, Number.parseFloat(style.getPropertyValue('--song-safe-top')) || 0)
      bottom = Math.min(bottom, rect.top)
    } else if (style.position === 'sticky') {
      top = Math.max(top, (Number.parseFloat(style.top) || 0) + rect.height)
      const inset = Number.parseFloat(style.getPropertyValue('--song-safe-bottom')) || 0
      bottom = Math.min(bottom, window.innerHeight - inset)
    }
  }
  return { top, bottom: Math.max(top, bottom) }
}

export function getReadableViewport(lyric: DOMRect): { top: number; bottom: number } {
  const { top, bottom } = readerEdges()
  const player = document.querySelector<HTMLElement>('.full-song-player, .practice-dock')
  if (player && getComputedStyle(player).position === 'fixed') {
    const rect = player.getBoundingClientRect()
    if (rect.left < lyric.right && rect.right > lyric.left) {
      return { top, bottom: Math.max(top, Math.min(bottom, rect.top)) }
    }
  }
  return { top, bottom }
}
