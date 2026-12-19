import { useLayoutEffect, useRef } from 'react'
import type { Segment } from '../library/schema'
import { visibleLyricTop } from './lyric-viewport'

export function PracticeNotes({ notes }: { notes: NonNullable<Segment['notes']> }) {
  const details = useRef<HTMLDetailsElement>(null)
  const openingAt = useRef<number | undefined>(undefined)

  useLayoutEffect(() => {
    const note = details.current!
    // Native toggle can arrive after a paint. Read the open attribute as soon
    // as it changes, without taking over the summary's default action.
    const observer = new MutationObserver(() => {
      const start = openingAt.current
      openingAt.current = undefined
      if (!note.open || start === undefined || Math.abs(window.scrollY - start) > 1) return
      const rect = note.getBoundingClientRect()
      const delta = rect.top - visibleLyricTop(rect, rect.top)
      if (Math.abs(delta) > 1) window.scrollTo({ top: window.scrollY + delta, behavior: 'instant' })
    })
    observer.observe(note, { attributes: true, attributeFilter: ['open'] })
    return () => observer.disconnect()
  }, [])

  return (
    <details ref={details} className="practice-note">
      <summary onClick={() => { openingAt.current = window.scrollY }}>
        <span className="practice-note-show">查看提示</span>
        <span className="practice-note-hide">收起提示</span>
      </summary>
      <div className="practice-note-body">
        {notes.map((note, index) => (
          <p key={`${note.title ?? 'note'}-${index}`}>
            {note.title ? <strong>{note.title}</strong> : null}
            {note.body}
          </p>
        ))}
      </div>
    </details>
  )
}
