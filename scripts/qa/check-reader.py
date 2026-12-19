"""Compare shipped articles in isolated browsers. Use --baseline to record old behavior."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

SAMPLES = {
    "doushite-takase-toya": 1, "mousou-kanshou-daishou-renmei": 5,
    "senbonzakura": 5, "shinkai-shoujo": 2, "work-millennium-parade": 4,
    "night-dancer-imase": 2,
}
PRE_REWRITE_SAMPLES = {
    "doushite-takase-toya": 1, "mousou-kanshou-daishou-renmei": 8,
    "senbonzakura": 6, "shinkai-shoujo": 7, "work-millennium-parade": 6,
    "night-dancer-imase": 2,
}
MEASURE = """() => {
  const find = s => document.querySelector(s)
  const box = s => find(s).getBoundingClientRect()
  const p = find('.feature-markdown > p')
  const top = p.getBoundingClientRect().top
  const controls = [...document.querySelectorAll('.explain-workspace :is(button,select,summary)')]
    .map(el => el.getBoundingClientRect()).filter(r => r.width)
  const originals = [...document.querySelectorAll('.explain-lyric-quote-original')]
  const dense = originals.sort((a,b)=>b.querySelectorAll('rt').length-a.querySelectorAll('rt').length)[0]
  dense?.closest('.explain-lyric-quote').setAttribute('data-sample','dense')
  const crossed = originals.some(e=>{
    const rects = [...e.querySelectorAll('rt')].map(r=>r.getBoundingClientRect())
    return rects.some((r,i)=>rects.slice(i+1).some(s=>s.left<r.right-1 && r.left<s.right-1 && s.top<r.bottom-1 && r.top<s.bottom-1))
  })
  return {firstY: Math.round(top), width: Math.round(box('.feature-markdown').width),
    lines: Math.max(0,Math.floor((innerHeight-top)/parseFloat(getComputedStyle(p).lineHeight))),
    minTarget: Math.min(...controls.map(r=>Math.min(r.width,r.height))),
    overflow: document.documentElement.scrollWidth-innerWidth,
    ruby: dense?.querySelectorAll('rt').length || 0, crossed,
    titleY:Math.round(box('#explain-reading-title').top)}
}"""


def settle(page):
    page.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def visit(browser, name, w, h, args):
    page = browser.new_page(viewport=dict(width=w, height=h), has_touch=True,
                            reduced_motion="reduce" if w == 320 else "no-preference", service_workers="block")
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""{
      const play = HTMLMediaElement.prototype.play
      window.players = new Set()
      HTMLMediaElement.prototype.play = function(){this.muted=true;players.add(this);return play.call(this)}
    }""")
    base = f"http://127.0.0.1:{args.port}/red-repeat/"
    assert page.request.get(base+"version.json").json()["commit"] == args.commit
    loc = page.locator
    result = {"engine": name, "version": browser.version, "viewport": [w, h], "samples": {}}

    def capture(key):
        page.screenshot(path=args.output / f"{name}-{w}-{key}.png")

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    samples = PRE_REWRITE_SAMPLES if args.previous_corpus or args.baseline else SAMPLES
    for song, index in samples.items():
        page.goto(base)
        if w == 320:
            page.evaluate("document.documentElement.style.fontSize='20px'")
        loc(f'[data-song-id="{song}"] .catalog-entry-link').click()
        button("讲解").click()
        loc(".feature-markdown").wait_for()
        page.wait_for_timeout(250)
        if index > 1:
            select = loc(".explain-topic-select select")
            target = select.locator("option").nth(index-1).get_attribute("value")
            if select.is_visible():
                select.select_option(index=index-1)
            else:
                loc(".explain-topic-directory-item").nth(index-1).click()
            loc(f'.explain-workspace[data-current-topic-id="{target}"] .feature-markdown').wait_for()
        settle(page)
        row = result["samples"][song] = page.evaluate(MEASURE)
        assert row["overflow"] == 0 and row["minTarget"] >= 44 and not row["crossed"], row
        if song.startswith("mousou"):
            capture("opening")
        if index == 1:
            capture("start")
            source = loc(".explain-sources summary").first
            if not args.baseline:
                source.press("Enter")
                assert loc(".explain-sources[open]").first.inner_text().count("https://") == 3
                source.press("Enter")
            loc(".feature-markdown > p").first.evaluate("e=>scrollBy(0,e.getBoundingClientRect().top-78)")
            capture("text")
        if song.startswith("work"):
            loc('[data-sample="dense"]').evaluate("e=>scrollBy(0,e.getBoundingClientRect().top-76)")
            capture("ruby")
        loc(".explain-chapter-navigation summary").press("Enter")
        settle(page)
        if not args.baseline:
            menu = loc(".explain-chapter-navigation nav")
            assert menu.evaluate("e=>e.getBoundingClientRect().left>=0 && e.getBoundingClientRect().right<=innerWidth+1")
            if index == 1:
                capture("menu")
        loc(".explain-chapter-navigation nav button").last.press("Enter")
        settle(page)
        chapter = loc(".feature-markdown h3").last
        assert chapter.evaluate("e=>document.activeElement===e && e.getBoundingClientRect().top>=document.querySelector('.practice-page-tools').getBoundingClientRect().bottom-1")
        page.evaluate("scrollTo(0,document.documentElement.scrollHeight)")
        settle(page)
        assert loc(".feature-markdown > *").last.evaluate("e=>e.getBoundingClientRect().bottom<=innerHeight+1")
        assert loc(".explain-topic-pager").evaluate("e=>e.getBoundingClientRect().bottom<=innerHeight+1")
        if index == 1:
            loc(".explain-topic-pager-next").press("Enter")
            loc('.explain-workspace[data-current-topic-id^="02-"] .feature-markdown').wait_for()
            settle(page)
            assert loc("#explain-reading-title").evaluate("e=>document.activeElement===e")
            capture("next")
            if loc(".explain-topic-directory").is_visible():
                page.evaluate("scrollTo(0,document.documentElement.scrollHeight)")
                loc(".explain-topic-directory-item").first.click()
                loc('.explain-workspace[data-current-topic-id^="01-"] .feature-markdown').wait_for()
                settle(page)
                result["deepSwitchY"] = page.evaluate(MEASURE)["titleY"]
                if not args.baseline:
                    assert 0 < result["deepSwitchY"] < h
                capture("sidebar")
    quote = loc(".explain-lyric-quote").first
    quote.locator("select").select_option("o016")
    assert quote.get_attribute("data-selected-occurrence-id") == "o016"
    if not args.baseline:
        label = quote.locator("option:checked").text_content()
        assert label.split("·")[1].count(":") == 1
        if w == 393:
            assert quote.locator("select").bounding_box()["width"] > 290
    audition = quote.locator("button")
    audition.evaluate("e=>e.scrollIntoView({block:'center'})")
    audition.tap()
    quote.locator(".transport-pause").wait_for()
    audition.tap()
    assert quote.get_attribute("data-previewing") == "false"
    button("全曲").click()
    line = loc(".full-song-original").first
    line.evaluate("e=>e.scrollIntoView({block:'center'})")
    line.click()
    button("暂停").click()
    loc(".full-song-workspace").get_by_role("button", name="看相关讲解").click()
    loc(".is-related-target .explain-lyric-quote").wait_for()
    settle(page)
    page.wait_for_timeout(300)
    capture("quote")
    button("返回来源位置").tap()
    line.wait_for()
    settle(page)
    result["returned"] = line.evaluate("""e=>{
      const r=e.getBoundingClientRect(), dock=document.querySelector('.full-song-player').getBoundingClientRect()
      return document.activeElement===e && r.top>=document.querySelector('.edition-task-nav').getBoundingClientRect().bottom-1 &&
        (r.right<=dock.left || r.bottom<=dock.top+1) && r.bottom<=innerHeight+1 && players.size===1
    }""")
    assert result["returned"] and not errors, (result, errors)
    page.wait_for_timeout(300)
    capture("return")
    page.close()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("commit")
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--previous-corpus", action="store_true",
                        help="Pick the older articles without disabling the reader assertions")
    parser.add_argument("--port", type=int, default=4299)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    rows = []
    with sync_playwright() as pw:
        for name in ("edge", "webkit"):
            browser = pw.chromium.launch(channel="msedge") if name == "edge" else pw.webkit.launch()
            for w, h in [(393, 852), (320, 570), (852, 393), (1440, 920)]:
                print(name, w, flush=True)
                rows.append(visit(browser, name, w, h, args))
            browser.close()
    (args.output / "reader.json").write_text(json.dumps(
        {"commit": args.commit, "runs": rows}, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    main()
