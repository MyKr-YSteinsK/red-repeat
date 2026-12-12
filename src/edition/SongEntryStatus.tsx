import type { CatalogEdition } from '../library/runtime-schema'

export function SongEntryStatus({ homeHref, edition, cover, failure }: {
  homeHref: string
  edition?: CatalogEdition
  cover?: string
  failure?: { message: string; onRetry: () => void }
}) {
  return (
    <main className="song-edition is-practice-page" aria-label="歌曲">
      <div className="practice-page-identity">
        {cover && <img className="edition-cover-wash" src={cover} alt="" />}
        <a className="text-link return-link" href={homeHref}>返回曲库</a>
        <div className="practice-page-song">
          <h1>{edition?.title ?? '歌曲'}</h1>
          {edition && <p className="practice-page-artist">{edition.artist}</p>}
        </div>
        <div className="entry-cover" aria-hidden="true">
          {cover && <img src={cover} alt="" />}
        </div>
      </div>
      <div className="entry-recovery">
        {failure ? (
          <>
            <p role="alert" aria-label="歌曲错误">{failure.message}</p>
            <button type="button" onClick={failure.onRetry}>重试</button>
          </>
        ) : <p role="status">正在读取歌曲…</p>}
      </div>
    </main>
  )
}
