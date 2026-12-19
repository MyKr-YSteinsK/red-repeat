"""Inspect the actual Practice text, reading preferences and end-of-song reachability."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

# CSS px, with real buttons and glyph runs. The horizontal player uses a side rail.
GEOMETRY = """() => {
  const rows = [...document.querySelectorAll('.practice-lyric-row')]
  const dock = document.querySelector('.practice-dock').getBoundingClientRect()
  const first = rows[0].querySelector('.practice-original')
  const bottom = rows.at(-1).querySelector('.practice-original')
  const box = el => el.getBoundingClientRect()
  const metric = el => Math.round(el * 10) / 10
  const text = document.querySelector('.practice-translation')
  const reading = document.querySelector('.practice-readings')
  const ruby = first.querySelector('rt')
  const player = document.querySelector('.practice-play-button')
  const play = box(player)
  const hit = document.elementFromPoint(play.x + play.width/2,play.y+play.height/2)
  const line = box(first)
  const last = box(bottom)
  const limit = line.right <= dock.left ? innerHeight : dock.top
  return {
    scroll:scrollY,overflow:document.documentElement.scrollWidth-innerWidth,
    rows:rows.length, rubyCount:document.querySelectorAll('.practice-original rt').length,
    top:metric(line.top), bottom:metric(line.bottom), lastBottom:metric(last.bottom),
    topSpace:metric(limit-line.top), lastSpace:metric(limit-last.bottom),
    lyricPx:metric(parseFloat(getComputedStyle(first).fontSize)),
    rubyPx:ruby && metric(parseFloat(getComputedStyle(ruby).fontSize)),
    readingPx:reading && metric(parseFloat(getComputedStyle(reading).fontSize)),
    translationPx:text && metric(parseFloat(getComputedStyle(text).fontSize)),
    playerReachable:player.contains(hit), dockTop:metric(dock.top),
    minTap:Math.min(...rows.map(row=>box(row.querySelector('.practice-original')).height)),
    textOverflow: Math.max(...[...document.querySelectorAll(
      '.practice-original,.practice-translation,.practice-readings'
    )].map(el=>el.scrollWidth-el.clientWidth))
  }
}"""


def inspect(page, folder, name):
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    report = page.evaluate(GEOMETRY)
    page.screenshot(path=folder / (name + ".png"))
    assert report["overflow"] <= 0 and report["minTap"] >= 44, report
    assert report["textOverflow"] <= 1, report
    return report


def journey(browser, args, engine, width, height, px):
    page = browser.new_page(viewport={"width": width, "height": height}, has_touch=True,
                            service_workers="block", reduced_motion="reduce" if px > 16 else "no-preference")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    base = f"http://127.0.0.1:{args.port}/red-repeat/"
    assert page.request.get(base+"version.json").json()["commit"] == args.sha[:12]
    folder = args.output / f"{engine}-{width}"
    folder.mkdir(parents=True, exist_ok=True)
    page.goto(base)
    page.evaluate("px => document.documentElement.style.fontSize = px+'px'", px)
    output = {}
    lines = page.locator(".practice-original")
    menu = page.locator(".lyric-display-preferences summary")
    picker = page.locator(".practice-dock-context")

    def snapshot(name):
        output[name] = inspect(page, folder, name)

    def select(index):
        picker.click()
        page.get_by_role("option").nth(index).click()
        assert picker.evaluate("e=>document.activeElement===e")

    def change_layers(visible):
        menu.click()
        for label in ["显示 Romaji", "显示翻译"]:
            page.get_by_role("checkbox", name=label).set_checked(visible)
        page.get_by_role("button", name="完成", exact=True).click()
        assert menu.evaluate("e=>document.activeElement===e")

    def open_song(slug):
        page.locator(f'[data-song-id="{slug}"] .catalog-entry-link').click()
        lines.first.wait_for()
        page.wait_for_function("document.querySelector('.practice-page-cover')?.naturalWidth")

    def back():
        page.locator("main").get_by_role("link", name="返回曲库").click()
        page.locator(".catalog-entry").first.wait_for()

    open_song("night-dancer-imase")
    snapshot("night")
    back()
    open_song("work-millennium-parade")
    snapshot("work")
    if not args.baseline:
        for entry in ["night", "work"]:
            item = output[entry]
            assert item["playerReachable"], item
            assert item["topSpace"] >= item["bottom"] - item["top"], item
        assert page.locator(".practice-page-identity").bounding_box()["y"] >= -1
    select(5)
    snapshot("ruby")
    assert output["ruby"]["rubyCount"] >= 7
    change_layers(False)
    labels = page.locator(".practice-readings p > span")
    assert page.locator(".practice-translation").count() == 0
    assert "Romaji" not in labels.all_text_contents() and "Kana" in labels.all_text_contents()
    lines.first.evaluate("el=>el.scrollIntoView({block:'center'})")
    snapshot("original")
    change_layers(True)
    assert "Romaji" in labels.all_text_contents() and page.locator(".practice-translation").count() > 0
    select(6)
    lines.first.evaluate("el=>el.scrollIntoView({block:'center'})")
    snapshot("long")
    select(9)
    lines.last.evaluate("el=>el.scrollIntoView({block:'center'})")
    snapshot("end")
    assert output["end"]["lastSpace"] >= -1, output["end"]
    select(0)
    snapshot("short")
    back()
    assert not errors, errors
    print(engine,width,output["night"]["topSpace"],output["work"]["topSpace"],
          output["end"]["lastSpace"],flush=True)
    page.close()
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--port", type=int, default=4299)
    args = parser.parse_args()
    with sync_playwright() as pw:
        report = {"sha": args.sha}
        for engine in ("edge", "webkit"):
            browser = pw.chromium.launch(channel="msedge") if engine == "edge" else pw.webkit.launch()
            report[engine] = {"version": browser.version}
            for width,height,px in [(393,852,16), (320,570,20), (852,393,16)]:
                report[engine][str(width)] = journey(browser,args,engine,width,height,px)
                (args.output/"lyrics.json").write_text(json.dumps(report,indent=2)+"\n","utf8")
            browser.close()


if __name__ == "__main__":
    main()
