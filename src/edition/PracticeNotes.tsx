import { useRef } from 'react'
import type { Segment } from '../library/schema'
import { visibleLyricTop } from './lyric-viewport'

export function PracticeNotes({ notes }: { notes: NonNullable<Segment['notes']> }) {
  const openingAt = useRef<number | undefined>(undefined)

  return (
    <details
      className="practice-note"
      onToggle={({ currentTarget }) => {
        const start = openingAt.current
        openingAt.current = undefined
        // Native toggle events can arrive after a scroll or a second click.
        // Reveal only an explicit open, without a follow-up frame that can take over reading.
        if (!currentTarget.open || start === undefined || Math.abs(window.scrollY - start) > 1) return
        const rect = currentTarget.getBoundingClientRect()
        const delta = rect.top - visibleLyricTop(rect, rect.top)
        if (Math.abs(delta) > 1) window.scrollTo({ top: start + delta, behavior: 'instant' })
      }}
    >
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
