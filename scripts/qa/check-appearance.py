"""Compare the same live reader in two system appearances. Isolated browser profiles only."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

DEVICES = ((393, 852), (320, 570), (852, 393), (1366, 850))
TIMING = "#timing=debug&edition=mousou-kanshou-daishou-renmei&occurrence=o036"
SONG = "[data-song-id=rasen-acoustic-9lana] .catalog-entry-link"

# Sample flat text, including transparent controls and the sliding current-tab backplate.
# Image overlays, gradients, range tracks and focus indicators are assessed separately.
SAMPLE = """selectors => {
  const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true})
  const rgba = color => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  }
  const over = (top, base) => base.map((v,i) => v + (top[i]-v)*top[3]/255)
  const lum = rgb => rgb.slice(0,3).reduce((sum, c, i) => {
    c /= 255
    return sum + [0.2126,0.7152,0.0722][i]*(c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
  },0)
  const contrast = (fg, bg) => {
    const [a,b] = [lum(bg),lum(over(fg,bg))].sort((x,y) => y-x)
    if (!Number.isFinite(a + b)) throw Error('Invalid color sample')
    return Math.floor((a+.05)/(b+.05)*100)/100
  }
  if (selectors === 'indicators') {
    const css = (sel,pseudo) => getComputedStyle(document.querySelector(sel),pseudo)
    const paper = rgba(css('body').backgroundColor)
    const selected = css('.practice-lyric-row.is-current')
    const nav = css('.edition-task-nav','::before')
    const play = css('.practice-play-button')
    const dock = css('.practice-dock')
    return {
      mode:contrast(rgba(nav.backgroundColor),paper),
      current:contrast(rgba(selected.borderLeftColor),rgba(selected.backgroundColor)),
      action:contrast(rgba(play.backgroundColor),rgba(dock.backgroundColor)),
    }
  }
  if (selectors === 'focus') {
    const ring = getComputedStyle(document.querySelector('.library-search'))
    if (ring.outlineStyle === 'none' || parseFloat(ring.outlineWidth) < 2) throw Error('No search ring')
    return {outline:contrast(rgba(ring.outlineColor), rgba(getComputedStyle(document.body).backgroundColor))}
  }
  const values = {}
  for (const sel of selectors) {
    const input = sel.endsWith('::placeholder')
    const el = document.querySelector(sel.replace('::placeholder',''))
    if (!el || !el.getClientRects().length) throw Error('missing ' + sel)
    const style = getComputedStyle(el, input ? '::placeholder' : null)
    let chain=[]
    for (let e=el; e; e=e.parentElement) {
      const s=getComputedStyle(e)
      if (s.opacity !== '1' || s.backgroundImage !== 'none') throw Error('complex '+sel)
      chain.push(rgba(s.backgroundColor))
      if (chain.at(-1)[3] === 255) break
    }
    if (el.matches('.edition-task-nav .is-active'))
      chain.unshift(rgba(getComputedStyle(el.parentElement,'::before').backgroundColor))
    const bg = chain.reverse().reduce((a, b) => over(b, a), [255,255,255])
    const ink = rgba(style.color)
    ink[3] *= Number(style.opacity)
    values[sel] = contrast(ink, bg)
  }
  return values
}"""


def settled(page):
    page.wait_for_timeout(320)
    page.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def check(browser, name, size, args):
    width, height = size
    phone = width == 393
    folder = args.output / f"{name}-{width}"
    folder.mkdir(parents=True, exist_ok=True)
    errors = []
    page = browser.new_page(
        viewport={"width": width, "height": height}, is_mobile=width < 1000,
        has_touch=width < 1000, device_scale_factor=3 if phone else 1,
        color_scheme="dark", service_workers="block",
        reduced_motion="reduce" if width == 320 else "no-preference",
    )
    page.set_default_timeout(9500)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""{
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function() {
        this.muted = true; window.audio = this; return play.call(this)
      }
    }""")
    loc = page.locator
    row = {"engine": browser.version, "screens": {}}

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def pair(view, *selectors):
        settled(page)
        result = row["screens"][view] = {}
        page.evaluate("() => { window.anchor = document.activeElement; window.initialY = scrollY }")
        for theme in ("light", "dark"):
            page.emulate_media(color_scheme=theme)
            settled(page)
            data = page.evaluate("""() => ({
              paper:getComputedStyle(document.body).backgroundColor,
              y:scrollY, moved:Math.abs(scrollY-initialY), sameFocus:anchor===document.activeElement
            })""")
            assert data["sameFocus"] and data["moved"] <= 1, (view, theme, data)
            data["text"] = page.evaluate(SAMPLE, selectors)
            if view in ("practice", "focus"):
                data["indicators"] = page.evaluate(SAMPLE, "focus" if view == "focus" else "indicators")
                assert args.baseline or min(data["indicators"].values()) >= 3, (view, theme, data)
            result[theme] = data
            if phone or theme == "dark":
                page.screenshot(path=folder / f"{view}-{theme}.png", scale="css")
        if not args.baseline:
            assert result["dark"]["paper"] != result["light"]["paper"], view
        print(name, width, view, flush=True)

    def reach(selector):
        loc(selector).first.evaluate("e => e.scrollIntoView({block:'center'})")
        settled(page)

    base = f"http://127.0.0.1:{args.port}/red-repeat/"
    page.goto(base)
    loc(SONG).wait_for()
    if width == 320:
        page.evaluate("document.documentElement.style.fontSize = '20px'")
    pair("catalog", ".catalog-artist", ".catalog-meta", ".catalog-title", ".catalog-view-switch button",
         ".library-search input::placeholder", ".catalog-offline-filter")
    search = loc("input[type=search]")
    search.fill("rasen")
    pair("focus", ".library-search input", ".library-search button")
    loc(SONG).click()
    loc(".practice-original").first.wait_for()
    page.wait_for_function("document.querySelector('.practice-page-cover')?.naturalWidth")
    back = [".practice-page-tools .return-link"] if loc(".practice-page-tools .return-link").count() else []
    pair("practice", *back, ".edition-task-nav .is-active", ".practice-unit-count", ".practice-translation",
         ".practice-lyric-row.is-current .practice-original", ".practice-lyric-row.is-current rt",
         ".practice-readings", ".practice-play-button", ".practice-dock-context > span",
         ".practice-lyric-context-actions button", ".lyric-display-preferences summary")
    row["firstLineTop"] = loc(".practice-original").first.bounding_box()["y"]
    row["targets"] = [loc(s).first.bounding_box()["height"] for s in (
        ".practice-play-button", ".edition-task-nav button", ".practice-original", ".practice-dock-context")]
    if phone:
        loc(".practice-page-cover-trigger").click()
        page.wait_for_function("document.querySelector('.cover-viewer-image')?.naturalWidth")
        pair("cover")
        page.keyboard.press("Escape")
        assert loc(".practice-page-cover-trigger").evaluate("e=>e===document.activeElement")
        loc(".practice-dock-context").click()
        loc(".practice-segment-picker").wait_for()
        pair("picker", ".practice-segment-picker-option.is-selected",
             ".practice-segment-picker-option:not(.is-selected)")
        page.get_by_role("option").first.click()
        loc(".practice-dock-more-toggle").click()
        pair("more", ".practice-speed-button[aria-pressed=true]", ".practice-mode-button")
        loc(".practice-dock-more-toggle").click()
        loc(".lyric-display-preferences summary").click()
        pair("options", ".lyric-display-preferences-panel legend")
        loc(".lyric-display-preferences summary").click()
        loc(".practice-original").first.tap()
        page.wait_for_function("window.audio && !audio.paused && audio.readyState>=2")
        button("暂停").click()
        button("加入待练").click()
        loc(".practice-message").wait_for()
        pair("added", ".practice-message")
    button("全曲").click()
    loc(".full-song-original").first.wait_for()
    pair("full", ".full-song-reading-mode", ".full-song-section-heading h3", ".full-song-original",
         ".full-song-translation", ".full-song-player-toggle", ".full-song-player-action",
         ".full-song-player-speed-button[aria-pressed=true]", ".full-song-player-time")
    if phone:
        line = ".full-song-original"
        reach(line)
        loc(line).first.tap()
        page.wait_for_function("window.audio && !audio.paused && audio.readyState>=2")
        page.evaluate("() => { window.player = audio; window.start = audio.currentTime }")
        pair("playing", ".full-song-occurrence.is-selected .full-song-original", ".full-song-player-toggle")
        seconds = page.evaluate("audio === player && !audio.paused && audio.currentTime - start")
        assert 0 < seconds < 8, seconds
        row["advancedSeconds"] = round(seconds, 2)
        button("暂停").click()
        page.evaluate("window.scrollBy(0, 900)")
        pair("selected", ".full-song-quick-actions button")
        assert loc(".full-song-occurrence.is-selected .full-song-original").count() == 1
    button("讲解").click()
    loc(".feature-markdown").wait_for()
    pair("story", ".feature-markdown p", ".explain-reading-position", ".explain-chapter-navigation summary")
    if phone:
        loc(".explain-sources summary").first.press("Enter")
        reach(".explain-sources")
        pair("sources", ".explain-sources li span")
        loc(".explain-chapter-navigation summary").press("Enter")
        loc(".explain-chapter-navigation nav button").first.press("Enter")
        reach(".explain-lyric-quote")
        pair("quote", ".explain-lyric-quote-original", ".explain-lyric-quote-translation",
             ".explain-quote-audition")
        loc("main").get_by_role("link", name="返回曲库", exact=True).click()
        loc(".catalog-continue-link").wait_for()
        page.evaluate("scrollTo(0,0)")
        pair("resume")
        loc(".practice-queue-toggle").click()
        loc(".practice-queue-open").wait_for()
        pair("queue", ".practice-queue-copy span")
    loc(".site-settings-link").click()
    loc(".settings-changelog").wait_for()
    pair("settings", ".settings-primary-link", ".settings-update-status", ".settings-card h2")
    if phone:
        loc(".personal-backup-file input").set_input_files(
            {"name": "invalid.json", "mimeType": "application/json", "buffer": b"{}"})
        loc(".personal-backup-message[role=alert]").wait_for()
        reach(".personal-backup-message")
        pair("backup", ".personal-backup-message", ".personal-backup-actions button")
    page.goto(base + TIMING)
    loc(".timing-debugger-console").wait_for()
    # Wait for the debugger's smooth deep-link scroll before measuring theme changes.
    target = loc("#timing-occurrence-o036 button.is-selected")
    target.wait_for()
    page.wait_for_function("""() => {
        const {top,bottom} = document.querySelector('#timing-occurrence-o036').getBoundingClientRect()
        return top >= 0 && bottom < innerHeight
    }""")
    for _ in range(16):
        y = page.evaluate("scrollY")
        page.wait_for_timeout(140)
        if page.evaluate("scrollY") == y:
            break
    else:
        raise AssertionError("Deep link did not settle")
    loc(".timing-debugger-console").get_by_role("button", name="+20ms", exact=True).first.click()
    page.evaluate("document.querySelector('.timing-debugger-console-body').scrollTop=0")
    pair("timing", ".timing-debugger-save-state", ".timing-debugger-save", ".timing-debugger-position",
         ".timing-debugger-section button.is-selected small")
    assert loc(".timing-debugger-save").is_enabled()
    if phone:
        loc(".timing-debugger-save").click()
        loc(".timing-debugger-message[data-tone=success]").wait_for()
        pair("saved", ".timing-debugger-message[data-tone=success]")
    assert not errors, errors
    assert min(row["targets"]) >= 44, row["targets"]
    page.close()
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--port", default=4299, type=int)
    parser.add_argument("--baseline", action="store_true", help="Observe the previous fixed appearance")
    parser.add_argument("--phone", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        url = f"http://127.0.0.1:{args.port}/red-repeat/version.json"
        build = pw.request.new_context().get(url).json()["commit"]
        assert build == args.sha[:12], build
        report = {"build": build, "runs": {}}
        violations = []
        for name, engine, options in (("edge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            browser = engine.launch(**options)
            for size in DEVICES[:1] if args.phone else DEVICES:
                key = f"{name}-{size[0]}"
                result = check(browser, name, size, args)
                report["runs"][key] = result
                for view, sample in result["screens"].items():
                    for theme, metrics in sample.items():
                        violations.extend((key, view, theme, s, n)
                                          for s, n in metrics["text"].items() if n < 4.5)
                (args.output / "appearance.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf8")
            browser.close()
        print("Low contrast samples", violations)
        assert args.baseline or not violations


if __name__ == "__main__":
    main()
