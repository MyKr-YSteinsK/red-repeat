import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const appCss = readFileSync(
  path.join(process.cwd(), 'src', 'App.css'),
  'utf8',
)
const fullSongCss = readFileSync(
  path.join(process.cwd(), 'src', 'edition', 'full-song-reader.css'),
  'utf8',
)
const navigationCss = readFileSync(
  path.join(process.cwd(), 'src', 'edition', 'song-navigation.css'),
  'utf8',
)
const timingCss = readFileSync(
  path.join(process.cwd(), 'src', 'debugger', 'timing-debugger.css'),
  'utf8',
)
const indexCss = readFileSync(
  path.join(process.cwd(), 'src', 'index.css'),
  'utf8',
)
const practiceMobileStart = appCss.indexOf(
  '/* Practice mobile dock: two frequent-control rows plus measured expansion reachability. */',
)
const practiceMobileEnd = appCss.indexOf(
  '/* Practice segment picker:',
  practiceMobileStart,
)
const practiceMobileCss = appCss.slice(practiceMobileStart, practiceMobileEnd)

describe('mobile player layout contracts', () => {
  it('keeps the primary play action beside More with measured expansion reachability reserve', () => {
    expect(practiceMobileCss).toContain(
      'grid-template-columns: minmax(0, 3fr) minmax(5.5rem, 1fr);',
    )
    expect(practiceMobileCss).toContain(
      'padding-bottom: var(--practice-dock-reachability-reserve, 1rem);',
    )
    expect(practiceMobileCss).not.toContain(
      'padding-bottom: calc(var(--practice-dock-occlusion',
    )
    expect(appCss).toMatch(
      /\.full-song-lyric-cluster,\s*\.practice-lyric-cluster\s*\{[^}]*width: 100%;[^}]*margin-inline: 0;/s,
    )
    expect(appCss).toMatch(
      /\.full-song-lyric-cluster > \.full-song-original,\s*\.practice-lyric-cluster > \.practice-original\s*\{[^}]*width: 100%;/s,
    )
  })

  it('keeps lyrics behind the Full Song and Timing controls from showing through', () => {
    const player = fullSongCss.match(/\.full-song-player\s*\{([^}]+)\}/)?.[1]
    expect(player).toContain('background: var(--color-raised)')
    expect(fullSongCss).not.toContain('backdrop-filter')
    const timingConsole = timingCss.match(/\.timing-debugger-console\s*\{([^}]+)\}/)?.[1]
    expect(timingConsole).toContain('background: var(--color-raised)')
    expect(timingConsole).not.toContain('backdrop-filter')
    // An opaque alias is safe on the dock. A translucent color lets a moving lyric show through.
    const light = indexCss.match(/:root\s*\{([^}]+)\}/)?.[1]
    const dark = indexCss.match(/prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]+)\}/)?.[1]
    expect(light).toMatch(/--color-surface:\s*#[\da-f]{6};/i)
    expect(light).toContain('--color-raised: var(--color-surface)')
    expect(dark).toMatch(/--color-raised:\s*#[\da-f]{6};/i)
  })

  it('places both mobile docks above a single safe-area navigation bar', () => {
    expect(practiceMobileCss).toMatch(
      /\.practice-controls\.practice-dock\s*\{[^}]*left: 0;[^}]*right: 0;[^}]*bottom: var\(--song-bar-height\);[^}]*width: 100%;/s,
    )
    expect(practiceMobileCss).toContain('margin: 0;')
    expect(navigationCss).toContain('--song-safe-bottom: env(safe-area-inset-bottom, 0px)')
    expect(navigationCss).toContain('--song-bar-height: calc(var(--song-tab-height) + .625rem + var(--song-safe-bottom))')
    expect(navigationCss).toMatch(
      /@media \(max-width: 640px\)[\s\S]*?\.practice-page-tools\s*\{[^}]*position: fixed;[^}]*height: var\(--song-bar-height\);[^}]*var\(--song-safe-bottom\)/,
    )
    expect(practiceMobileCss).not.toContain('env(safe-area-inset-bottom)')
    expect(practiceMobileCss).toContain('border-inline: 0;')
    expect(practiceMobileCss).toContain(
      'border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;',
    )
  })

  it('keeps the Full Song play button beside speeds and reserves the measured safe-area dock', () => {
    expect(fullSongCss).toContain(
      'grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(4.7rem, 1.35fr);',
    )
    expect(fullSongCss).toMatch(
      /\.full-song-player-toggle\s*\{[^}]*min-height: 44px;/s,
    )
    expect(fullSongCss).toMatch(/\.full-song-player\s*\{[^}]*position: fixed;[^}]*bottom: var\(--song-bar-height\);/)
    expect(fullSongCss).toContain('padding-bottom: calc(var(--full-song-dock-height, 13rem) + var(--song-bar-height) + .75rem)')
  })

  it('makes the mobile Timing Debugger console an edge-to-edge safe-area sheet', () => {
    expect(timingCss).toMatch(
      /\.timing-debugger-console\s*\{[^}]*left: 0;[^}]*right: 0;[^}]*bottom: 0;/s,
    )
    expect(timingCss).toContain('calc(.6rem + env(safe-area-inset-bottom))')
    expect(timingCss).toContain('border-inline: 0;')
    expect(timingCss).toMatch(/\.timing-debugger-console-body\s*\{[^}]*min-height: 0;[^}]*overflow: auto;/s)
    expect(timingCss).toContain('padding-bottom: calc(var(--timing-debugger-dock-occlusion, 0px) + .75rem);')
    expect(timingCss).toContain(
      'border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;',
    )
  })
})
