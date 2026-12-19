"""Compare reachable controls and reading space without auto-scrolling to a button."""

import argparse
import json
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

from reader_geometry import READER_GEOMETRY


# Insets are deliberate stress fixtures. No model or real hardware is inferred.
SIZES = {
    "phone": (393, 852, 16, (0, 0, 0, 0)),
    "safe": (393, 852, 16, (59, 0, 34, 0)),
    "short": (393, 664, 16, (0, 0, 18, 0)),
    "large": (320, 570, 20, (0, 0, 0, 0)),
    "landscape": (852, 393, 16, (0, 59, 21, 59)),
    "wide": (1366, 850, 16, (0, 0, 0, 0)),
}
PLUTO = "[data-song-id=pluto-clan-queen] .catalog-entry-link"
ACTION = "main.song-edition .return-link"
NAV = ".edition-task-nav"
MODES = {"practice": ".practice-original", "all": ".full-song-original", "explain": ".feature-markdown > p"}

MEASURE = """([safe,first]) => {
  const [top,right,bottom,left] = safe
  const round = v=>Math.round(v*10)/10
  const rect = node=>node.getBoundingClientRect()
  const read = selector=>document.querySelector(selector)
  const sample = node=>{
    if(!node) return null
    const {x,y,width,height}=rect(node)
    const dx=x+width/2, dy=y+height/2
    const hit=node.contains(document.elementFromPoint(dx,dy))
    const safe=x>=left-1 && y>=top-1 && x+width<=innerWidth-right+1 && y+height<=innerHeight-bottom+1
    return {x:round(dx),y:round(dy),width:round(width),height:round(height),hit,safe}
  }
  const tools=read('.practice-page-tools'), bounds=rect(tools)
  const nav=read('.edition-task-nav .is-active')
  const play=read('.practice-play-button,.full-song-player-toggle')
  const player=read('.practice-dock,.full-song-player')
  const body=[...document.querySelectorAll(first)]
  const overlap = player && rect(body[0]).right>rect(player).left
  const lower = getComputedStyle(tools).position==='fixed'
  const start = lower ? top : Math.max(top,bounds.bottom)
  const limit = Math.min(innerHeight-bottom,lower?bounds.top:Infinity,overlap?rect(player).top:Infinity)
  const range = body.map(e=>rect(e)).filter(r=>r.top>=start-1 && r.bottom<=limit+1)
  return {
    back:sample(read('main .return-link')),modes:[...nav.parentElement.children].map(sample),play:sample(play),
    source:sample(read('.explain-return-source')),first:sample(body[0]),last:sample(body.at(-1)),
    overflow:document.documentElement.scrollWidth-innerWidth,top:round(start),bottom:round(limit),
    area:round(limit-start),visible:range.length,y:Math.round(scrollY),
    separation:play && round(Math.abs(sample(nav).y-sample(play).y))
  }
}"""


def fixture(page, profile):
    width, height, px, safe = SIZES[profile]
    page.set_viewport_size({"width": width, "height": height})
    page.evaluate("""([size,safe])=>{
        const style = document.documentElement.style
        style.fontSize=size+'px'
        ;['top','right','bottom','left'].forEach((k,i)=>style.setProperty('--qa-'+k,safe[i]+'px'))
    }""", [px, safe])


def inset_css(route):
    response = route.fetch()
    css = re.sub(r"env\(safe-area-inset-(top|bottom|left|right)(?:,[^)]*)?\)", r"var(--qa-\1,0px)", response.text())
    route.fulfill(response=response, body=css, content_type="text/css")


def ready(page):
    page.wait_for_timeout(310)
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")


def usable(box):
    return box["hit"] and box["safe"] and min(box["width"], box["height"]) >= 43.95


def check_units(page, folder, strict, profile):
    """At maximum scroll the final row (including translation and hints) must clear the dock."""
    loc = page.locator
    result = {}
    search = loc("input[type=search]")
    search.fill("")
    search.press("Enter")
    ready(page)
    songs = loc(".catalog-entry .catalog-entry-link").evaluate_all(
        "es=>es.map(e=>e.closest('[data-song-id]').dataset.songId)"
    )
    assert len(songs) >= 10 and len(set(songs)) == len(songs), songs
    for song in songs:
        link = loc(f"[data-song-id={song}] .catalog-entry-link")
        link.click()
        loc(".practice-original").first.wait_for()
        state = result[song] = {}
        ready(page)
        safe = SIZES[profile][3]
        top = page.evaluate(MEASURE, [safe, MODES["practice"]])
        state["first"] = top["first"]["safe"] and top["first"]["hit"]
        if song.startswith(("burn-it-out", "rasen")):
            page.screenshot(path=folder / f"{song}-start.png", scale="css")
        if strict:
            assert state["first"], (song, state)
        if profile == "landscape":
            loc(NAV + " button").nth(1).click()
            first = loc(".full-song-original").first
            first.wait_for()
            ready(page)
            full = page.evaluate(MEASURE, [safe, MODES["all"]])
            if strict:
                assert usable(full["play"]) and usable(top["play"]), (song, full, top)
            first.tap()
            page.wait_for_function("window.playing && !playing.paused && playing.readyState>=2")
            ready(page)
            active = page.evaluate(MEASURE, [safe, MODES["all"]])
            state["playY"] = [top["play"]["y"], full["play"]["y"], active["play"]["y"]]
            if strict:
                assert usable(active["play"]) and active["overflow"] <= 0, (song, active)
            loc(ACTION).click()
            link.wait_for()
            page.wait_for_function("playing.paused")
            continue
        for key in ("compact", "expanded"):
            if key == "expanded":
                loc(".practice-dock-more-toggle").click()
                ready(page)
            page.evaluate("scrollTo(0,document.documentElement.scrollHeight)")
            page.wait_for_timeout(90)
            state[key] = loc(".practice-lyric-row").last.evaluate("""row=>{
                const {top}=document.querySelector('.practice-dock').getBoundingClientRect()
                return Math.round((top-row.getBoundingClientRect().bottom)*10)/10
            }""")
            if song.startswith("rasen"):
                page.screenshot(path=folder / f"{song}-{key}.png", scale="css")
            if strict:
                assert state[key] >= 8, (song, state)
        loc(ACTION).click()
        link.wait_for()
    print("units", len(result), flush=True)
    return result


def exercise(page, folder, profile):
    """Retain the same page state through an overlay, orientation and source return."""
    loc = page.locator
    result = {}
    safe = SIZES[profile][3]
    def tap(target):
        rect = target.bounding_box()
        x = rect["x"] + rect["width"]/2
        y = rect["y"] + rect["height"]/2
        assert min(rect["height"], rect["width"]) >= 43.95, (target, rect)
        assert target.evaluate("(e,[x,y])=>e.contains(document.elementFromPoint(x,y))", [x, y]), (target, rect)
        page.touchscreen.tap(x, y)

    def snapshot(name):
        page.screenshot(path=folder / (name + ".png"), scale="css")

    def visible(target):
        return target.evaluate("e => readerVisible(e)")

    def edges(mode):
        return page.evaluate(MEASURE, [safe, MODES[mode]])

    search = loc("input[type=search]")
    search.fill("night")
    search.press("Enter")
    loc("[data-song-id=night-dancer-imase] .catalog-entry-link").click()
    original = loc(".practice-original")
    original.first.wait_for()
    ready(page)
    menu = loc(".lyric-display-preferences")
    line = loc("[data-reading-anchor-id]").first
    y = line.bounding_box()["y"]
    tap(menu.locator("summary"))
    ready(page)
    snapshot("options")
    assert all(usable(box) for box in edges("practice")["modes"])
    tap(menu.locator("label").first)
    assert not loc(".practice-translation").count()
    tap(menu.locator("fieldset label").last)
    tap(menu.locator(".lyric-display-done"))
    assert loc('.practice-workspace[data-lyric-size=large]').count()
    assert menu.locator("summary").evaluate("e=>e===document.activeElement")
    result["anchorDelta"] = round(line.bounding_box()["y"] - y, 1)
    assert abs(result["anchorDelta"]) <= 1, result
    tap(menu.locator("summary"))
    ready(page)
    tap(menu.locator("label").first)
    tap(menu.locator("fieldset label").nth(1))
    page.keyboard.press("Escape")
    assert not loc(".lyric-display-preferences[open]").count()
    assert loc(".practice-translation").count() and menu.locator("summary").evaluate("e=>e===document.activeElement")
    tap(loc(".practice-dock-more-toggle"))
    page.evaluate("scrollTo(0,document.body.scrollHeight)")
    ready(page)
    expanded = edges("practice")
    result["expandedLast"] = visible(original.last)
    snapshot("expanded")
    assert usable(expanded["play"]) and result["expandedLast"], expanded
    tap(loc(".practice-dock-more-toggle"))
    ready(page)
    tap(loc(".practice-dock-context"))
    loc(".practice-segment-picker").wait_for()
    page.keyboard.press("Escape")
    assert loc(".practice-dock-context").evaluate("e=>e===document.activeElement")

    # The tab sequence crosses the player boundary repeatedly. Do not use
    # locator.focus() or scroll_to_visible on a target before testing its box.
    tap(loc(NAV + " button").nth(1))
    current = loc(".full-song-original").first
    current.wait_for()
    ready(page)
    menu.locator("summary").focus()
    focus = []
    for _ in range(10):
        page.keyboard.press("Tab")
        page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
        active = page.evaluate("""()=>{
          const e=document.activeElement
          return [e.className, !!e.closest('.full-song-lyrics-stream'), readerVisible(e)]
        }""")
        if active[1]:
            assert active[2], active
            focus.append(active[0])
    result["keyboard"] = len(focus)
    assert len(focus) >= 6, focus
    page.evaluate("scrollTo(0,0)")
    ready(page)
    if not visible(current):
        current.evaluate("e=>window.scrollBy(0,e.getBoundingClientRect().top-readerBounds(e).top-70)")
        ready(page)
    tap(current)
    page.wait_for_function("window.playing && !playing.paused && playing.readyState>=2")
    tap(loc(".full-song-player-toggle"))
    page.wait_for_function("playing.paused")
    page.evaluate("scrollBy(0,900)")
    ready(page)
    tap(page.get_by_role("button", name="看相关讲解", exact=True))
    loc(".is-related-target .explain-lyric-quote").first.wait_for()
    ready(page)
    source = edges("explain")
    assert source["overflow"] <= 0 and all(usable(b) for b in (
        source["source"], source["back"], *source["modes"])), source
    result["source"] = source["source"]
    snapshot("related")
    if profile == "safe":
        for direction in ("landscape", "safe"):
            fixture(page, direction)
            ready(page)
            safe = SIZES[direction][3]
            after = edges("explain")
            assert after["overflow"] <= 0 and all(usable(b) for b in (
                after["back"], after["source"], *after["modes"])), after
        result["rotated"] = True
    tap(loc(".explain-return-source"))
    current.wait_for()
    ready(page)
    assert current.evaluate("e=>e===document.activeElement && readerVisible(e)")
    result["returnedY"] = round(current.bounding_box()["y"], 1)
    snapshot("return")
    tap(loc(ACTION))
    search.wait_for()
    assert search.input_value() == "night"
    page.evaluate("scrollTo(0,0)")
    ready(page)
    tap(loc(".site-settings-link"))
    loc(".settings-primary-link").first.wait_for()
    assert not loc(".practice-page-tools").count()
    if profile == "safe":
        page.evaluate("location.hash='timing=debug&edition=mousou-kanshou-daishou-renmei&occurrence=o036'")
        selected = loc("#timing-occurrence-o036 button.is-selected")
        selected.wait_for()
        page.wait_for_function("""()=> {
          const box=document.querySelector('#timing-occurrence-o036 button.is-selected').getBoundingClientRect()
          const dock=document.querySelector('.timing-debugger-console').getBoundingClientRect()
          return box.top>=59 && box.bottom<=dock.top
        }""")
        ready(page)
        result["debuggerTarget"] = selected.evaluate("""e=>{
            const r=e.getBoundingClientRect()
            return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }""")
        assert result["debuggerTarget"]
        console = loc(".timing-debugger-console").bounding_box()
        result["debuggerEnd"] = round(console["y"] + console["height"], 1)
        assert result["debuggerEnd"] <= 853 and not loc(".practice-page-tools").count()
        snapshot("timing")
    return result


def inspect(browser, engine, profile, args):
    width, height, px, safe = SIZES[profile]
    folder = args.output / (engine + "-" + profile)
    folder.mkdir(parents=True, exist_ok=True)
    page = browser.new_page(
        viewport={"width": width, "height": height}, has_touch=width < 1000, is_mobile=width < 1000,
        device_scale_factor=3 if width == 393 else 1, service_workers="block",
        color_scheme="dark" if profile in ("safe", "landscape") else "light",
        reduced_motion="reduce" if px > 16 else "no-preference",
    )
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*.css", inset_css)
    page.add_init_script(READER_GEOMETRY)
    page.add_init_script("""{
      const play=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play=function(){
        this.muted=true; window.playing=this; return play.call(this)
      }
    }""")
    loc = page.locator
    page.goto(f"http://127.0.0.1:{args.port}/red-repeat/")
    loc(PLUTO).wait_for()
    fixture(page, profile)
    row = {"engine": browser.version, "screens": {}}
    strict = not args.baseline

    def navigate(index):
        loc(NAV + " button").nth(index).click()

    def capture(key, mode, required=True):
        ready(page)
        screen = page.evaluate(MEASURE, [safe, MODES[mode]])
        row["screens"][key] = screen
        if profile in ("safe", "large", "landscape") or key in ("practice-top", "all-end", "explain-end"):
            page.screenshot(path=folder / (key + ".png"), scale="css")
        assert screen["overflow"] <= 0, (key, screen)
        if strict and required:
            for name in ("back", "play", "source"):
                if screen[name]:
                    assert usable(screen[name]), (key, name, screen)
            assert all(usable(b) for b in screen["modes"]), (key, screen)
        return screen

    def raw_tap(box):
        if width < 1000:
            page.touchscreen.tap(box["x"], box["y"])
        else:
            page.mouse.click(box["x"], box["y"])

    def go_back(screen):
        direct = usable(screen["back"])
        if direct:
            raw_tap(screen["back"])
        else:
            loc(ACTION).click()
        loc(PLUTO).wait_for()
        page.wait_for_function("() => !window.playing || playing.paused")
        assert loc("input[type=search]").input_value() == "CLAN QUEEN"
        return direct

    loc("input[type=search]").fill("CLAN QUEEN")
    loc("input[type=search]").press("Enter")
    ready(page)
    start = loc(PLUTO).bounding_box()["y"]
    for index, mode in enumerate(MODES):
        print(engine, profile, mode, flush=True)
        loc(PLUTO).click()
        loc(".practice-original").first.wait_for()
        if index:
            navigate(index)
        loc(MODES[mode]).first.wait_for()
        first = capture(mode + "-top", mode)
        if mode == "practice" and strict:
            assert first["first"]["hit"], first
        if mode == "all":
            page.evaluate("scrollTo(0,document.body.scrollHeight/2)")
            capture("all-middle", mode)
        page.evaluate("scrollTo(0,document.body.scrollHeight)")
        last = capture(mode + "-end", mode)
        if mode != "explain" and strict:
            assert last["last"]["hit"], last
        row[mode + "Direct"] = go_back(last)
        ready(page)
        delta = loc(PLUTO).bounding_box()["y"] - start
        assert abs(delta) <= 1, (mode, delta)
    if args.units and profile in ("safe", "short", "large", "landscape"):
        row["units"] = check_units(page, folder, strict, profile)
    if strict and profile in ("safe", "large"):
        row["exercise"] = exercise(page, folder, profile)
    assert not errors, errors
    page.close()
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--port", type=int, default=4299)
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--units", action="store_true", help="Check all ten first practice units")
    parser.add_argument("--engine", choices=("edge", "webkit"))
    parser.add_argument("--profile", choices=SIZES)
    args = parser.parse_args()
    with sync_playwright() as pw:
        build = pw.request.new_context().get(f"http://127.0.0.1:{args.port}/red-repeat/version.json").json()
        assert build["commit"] == args.sha[:12]
        report = {"build": build["commit"], "runs": {}}
        for name, engine, kwargs in (("edge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            if args.engine and name != args.engine:
                continue
            browser = engine.launch(**kwargs)
            for profile in (args.profile,) if args.profile else SIZES:
                report["runs"][name + "-" + profile] = inspect(browser, name, profile, args)
                (args.output / "reach.json").write_text(json.dumps(report, indent=2), encoding="utf8")
            browser.close()


if __name__ == "__main__":
    main()
