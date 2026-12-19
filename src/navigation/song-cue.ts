// Local cues keep the artwork inside its own row. Never clone a player, move
// a tap target or hold navigation open while an animation is running.
export function cueSongCover(cover: HTMLImageElement | null, direction: 'open' | 'return') {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (!cover?.animate || reduced?.matches || cover.dataset.placeholder) return

  const opening = direction === 'open'
  const motion = cover.animate(
    [{ transform: opening ? 'translate3d(0,6px,0) scale(.84)' : 'translate3d(0,-3px,0) scale(1.07)' },
      { transform: 'translate3d(0,0,0)' }],
    { duration: 220, easing: 'cubic-bezier(.2,.75,.25,1)' },
  )
  // Keep the first image at the list size during typesetting. Only the
  // artwork waits for a frame, never the controls or the route change.
  motion.pause()
  const frame = requestAnimationFrame(() => motion.play())
  const title = opening ? null : cover.closest('.catalog-entry-link')?.querySelector('.catalog-title')
  const accent = title?.animate([
    { color: 'var(--color-accent-ink)' },
    { color: 'var(--color-accent-ink)', offset: .46 },
    {},
  ], { duration: 620, easing: 'ease-in-out' })

  const interaction = new AbortController()
  function clear() {
    interaction.abort()
    cancelAnimationFrame(frame)
    motion.cancel()
    accent?.cancel()
  }
  const options = { signal: interaction.signal, passive: true, capture: true }
  for (const type of ['pointerdown', 'wheel', 'touchmove', 'keydown', 'pagehide']) {
    window.addEventListener(type, clear, options)
  }
  reduced?.addEventListener('change', clear, options)
  const last = accent ?? motion
  last.onfinish = last.oncancel = () => interaction.abort()
  return clear
}
