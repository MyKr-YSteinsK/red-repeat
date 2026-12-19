import { CatalogCover } from './CatalogCover'
import { createContinueHref } from '../navigation'
import { readPracticeResumeMetadata } from '../practice/practice-state'
import { readResumeContext, type ResumeMode } from '../practice/resume-context'
import type { RuntimeClient } from '../runtime/runtime-client'
import type { Catalog, CatalogEdition } from './runtime-schema'

const actions: Record<ResumeMode, string> = {
  practice: '继续学唱',
  all: '继续听全曲',
  explain: '继续读讲解',
}

// Read only the saved pointer. Opening the song still validates its full
// identity, including the active download, before resolving a location.
function recentSong(catalog: Catalog): { edition: CatalogEdition; mode: ResumeMode } | undefined {
  const saved = readResumeContext()
  const current = saved && catalog.editions.find(({ songId }) => songId === saved.songId)
  if (current) return { edition: current, mode: saved.mode }
  const legacy = catalog.editions
    .map((edition) => ({ edition, metadata: readPracticeResumeMetadata(edition.songId) }))
    .filter(({ metadata }) => metadata?.updatedAt !== undefined)
    .sort((a, b) => (b.metadata?.updatedAt ?? 0) - (a.metadata?.updatedAt ?? 0))[0]
  return legacy ? { edition: legacy.edition, mode: 'practice' } : undefined
}

export function CatalogJacket({
  catalog,
  failed,
  runtimeClient,
  onBeforeNavigate,
}: {
  catalog?: Catalog
  failed: boolean
  runtimeClient: RuntimeClient
  onBeforeNavigate: () => void
}) {
  const recent = catalog && recentSong(catalog)
  if (recent) {
    const { edition, mode } = recent
    const cover = runtimeClient.resolveAsset(edition.coverUrl)
    return (
      <section className="catalog-continue" aria-label="继续上次学习">
        <h1 id="library-title" className="practice-sr-only">曲库</h1>
        <a
          className="collection-jacket catalog-continue-link"
          href={createContinueHref(edition.songId, window.location)}
          onClick={onBeforeNavigate}
          aria-label={`${actions[mode]}：${edition.title}`}
        >
          <CatalogCover className="catalog-continue-wash" src={cover} />
          <span className="catalog-continue-copy">
            <span>{actions[mode]}<span aria-hidden="true"> ›</span></span>
            <strong>{edition.title}</strong>
          </span>
          <span className="collection-sleeves" aria-hidden="true">
            <CatalogCover src={cover} />
          </span>
        </a>
      </section>
    )
  }
  return (
    <div className="collection-jacket">
      <div>
        <h1 id="library-title">曲库</h1>
        {catalog
          ? <p>{catalog.editions.length} 首歌曲</p>
          : failed
            ? <p>歌曲列表未载入</p>
            : <p role="status">正在读取歌曲…</p>}
      </div>
      <div className="collection-sleeves" aria-hidden="true">
        {catalog?.editions.slice(0, 3).map((edition) => (
          <CatalogCover key={edition.songId} src={runtimeClient.resolveAsset(edition.coverUrl)} />
        ))}
      </div>
    </div>
  )
}
