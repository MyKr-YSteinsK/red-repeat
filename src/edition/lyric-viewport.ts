// Keep the original reading position unless the lyric button would be obscured.
export function visibleLyricTop(rect: DOMRect, requestedTop: number): number {
  if (rect.height <= 0) return requestedTop
  const { top, bottom } = getReadableViewport(rect)
  if (requestedTop >= top && requestedTop + rect.height <= bottom) return requestedTop
  const margin = Math.min(12, Math.max(0, (bottom - top - rect.height) / 2))
  return Math.max(top + margin, Math.min(requestedTop, bottom - margin - rect.height))
}

export function getReadableViewport(lyric: DOMRect): { top: number; bottom: number } {
  const visualTop = window.visualViewport?.offsetTop ?? 0
  const visualBottom = Math.min(
    window.innerHeight,
    visualTop + (window.visualViewport?.height ?? window.innerHeight),
  )
  let top = visualTop
  const nav = document.querySelector<HTMLElement>('.practice-page-tools')
  if (nav) {
    const rect = nav.getBoundingClientRect()
    const style = getComputedStyle(nav)
    const stickyTop = Number.parseFloat(style.top) || 0
    if (style.position === 'sticky') top = Math.max(top, stickyTop + rect.height)
  }

  let bottom = visualBottom
  const player = document.querySelector<HTMLElement>('.full-song-player, .practice-dock')
  if (player && getComputedStyle(player).position === 'fixed') {
    const rect = player.getBoundingClientRect()
    if (rect.left < lyric.right && rect.right > lyric.left) {
      bottom = Math.min(bottom, rect.top)
    }
  }
  return { top, bottom: Math.max(top, bottom) }
}
