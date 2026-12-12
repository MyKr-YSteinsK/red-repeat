import { useLayoutEffect, useRef, useState } from 'react'
import type { RemoteReleaseNote } from '../pwa/version-probe'
import { buildInfo } from '../release/build-info'
import { groupReleaseLedger } from '../release/release-grouping'
import { RELEASES, type ReleaseNote } from '../release/releases'

const { pendingVersions, milestoneGroups } = groupReleaseLedger(RELEASES)

export function ReleaseHistory({ highlightVersion }: { highlightVersion?: string }) {
  const history = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!highlightVersion) return
    const target = history.current?.querySelector<HTMLElement>('[data-release-entry][aria-current]')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start' })
  }, [highlightVersion])

  return (
    <section key={highlightVersion} ref={history} className="settings-changelog" aria-labelledby="changelog-title">
      <div className="settings-changelog-heading">
        <div className="settings-card-heading">
          <h2 id="changelog-title">更新日志</h2>
        </div>
        <p className="settings-current-version">
          当前版本 <strong>{buildInfo.version}</strong>
        </p>
      </div>
      {pendingVersions.length > 0 ? (
        <section className="settings-pending-releases" aria-labelledby="pending-releases-title">
          <div className="settings-release-section-heading">
            <h3 id="pending-releases-title">最近更新</h3>
          </div>
          <div className="settings-release-list">
            {pendingVersions.map((release) => (
              <ReleaseGroup key={release.version} entries={[release]} highlightVersion={highlightVersion} />
            ))}
          </div>
        </section>
      ) : null}
      <div className="settings-release-list">
        {milestoneGroups.map((group) => (
          <ReleaseGroup
            key={group.milestoneVersion}
            entries={group.children}
            milestone
            highlightVersion={highlightVersion}
          />
        ))}
      </div>
    </section>
  )
}

function ReleaseGroup({
  entries,
  milestone,
  highlightVersion,
}: {
  entries: readonly ReleaseNote[]
  milestone?: boolean
  highlightVersion?: string
}) {
  const highlighted = entries.some((release) => release.version === highlightVersion)
  const [expanded, setExpanded] = useState(highlighted)
  // Each milestone is the last entry in its chronological window.
  const latest = entries.at(-1)!
  return (
    <details
      data-release-milestone={milestone}
      data-release-highlighted={highlighted ? 'true' : undefined}
      className={highlighted ? 'settings-release-highlight' : undefined}
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <span>{latest.version}</span>
        <span>{latest.date}</span>
        <strong>{latest.title}</strong>
        {entries.length > 1 ? (
          <small className="settings-release-patches">
            含 {entries.slice(0, -1).map((entry) => entry.version).join(' · ')}
          </small>
        ) : null}
      </summary>
      {expanded ? (
        <div className="settings-release-entry-list">
          {entries.map((release) => (
            <ReleaseEntry
              key={release.version}
              release={release}
              highlighted={release.version === highlightVersion}
            />
          ))}
        </div>
      ) : null}
    </details>
  )
}

export function ReleaseEntry({
  release,
  highlighted = false,
}: {
  release: ReleaseNote | RemoteReleaseNote
  highlighted?: boolean
}) {
  return (
    <article
      className="settings-release-entry"
      data-release-entry
      data-release-highlighted={highlighted ? 'true' : undefined}
      aria-current={highlighted || undefined}
      tabIndex={highlighted ? -1 : undefined}
    >
      <header>
        <div>
          <h3>{release.version}</h3>
          <p>{release.date}</p>
        </div>
        <strong>{release.title}</strong>
      </header>
      <p>{release.summary}</p>
      <ul>
        {release.changes.map((change) => <li key={change}>{change}</li>)}
      </ul>
    </article>
  )
}
