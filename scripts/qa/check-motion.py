"""Compare real, interruptible song navigation and disclosure frames in two local builds."""

import argparse
import json
import re
from pathlib import Path

from playwright.sync_api import sync_playwright
from reader_geometry import READER_GEOMETRY

CARD = '[data-song-id="pluto-clan-queen"] .catalog-entry-link'
NOTE = ".practice-workspace [data-occurrence-id=o014] .practice-note"
BACK = "main.song-edition .return-link"

# Sample computed geometry and colour, including the first frame the target is available.
# No screenshots or forced animation times in the measured interval.
TRACE = """({target, kind}) => {
  window.trace = null
  addEventListener('click', () => {
    const start = performance.now(), frames = []
    let feedback
    const tick = () => {
      const node = document.querySelector(target)
      const elapsed = Math.round(performance.now()-start)
      if (kind === 'open' && feedback === undefined) {
        const notice = document.querySelector('.catalog-opening')
        const style = notice && getComputedStyle(notice)
        if (node || (style && style.visibility==='visible' && +style.opacity>0))
          feedback = elapsed
      }
      if (node) {
        const title = node.closest('.catalog-entry-link')?.querySelector('.catalog-title')
        const anchor = kind === 'note' ? node.closest('details').querySelector('summary')
          : node.closest('button,a')
        const rect = node.getBoundingClientRect(), hit = anchor.getBoundingClientRect()
        const value = kind === 'note' ? getComputedStyle(node).opacity : rect.width
        frames.push({elapsed, value:Number((+value).toFixed(3)), anchor: Math.round(hit.y),
          tint:title && getComputedStyle(title).color, scroll:Math.round(scrollY),
          height: Math.round(hit.height), hit: anchor.contains(document.elementFromPoint(
            hit.x+hit.width/2,hit.y+hit.height/2))})
        if (elapsed - frames[0].elapsed >= (title ? 740 : 360)) {
          const end = frames.at(-1)
          const sizes = new Set(frames.map(f=>f.value))
          window.trace = {feedback, first:frames[0].elapsed, second:frames[1].elapsed, frames:frames.length,
            shifts:frames.slice(1).filter((f,i)=>Math.abs(f.anchor-frames[i].anchor)>1).length,
            steps:sizes.size, low:Math.min(...sizes), high:Math.max(...sizes),
            colours:new Set(frames.map(f=>f.tint)).size,
            drift:Math.max(...frames.map(f=>Math.abs(f.anchor-end.anchor))),
            hits:frames.filter(f=>f.hit).length, height:end.height, scroll:end.scroll}
          return
        }
      }
      if (elapsed < 9000) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, {capture:true, once:true})
}"""


def trace(page, trigger, kind, target):
    page.evaluate(TRACE, {"target": target, "kind": kind})
    trigger.tap()
    page.wait_for_function("window.trace !== null")
    return page.evaluate("trace")


def settle(page):
    page.evaluate(
        "() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))"
    )


def align(page, element, *, middle=False):
    element.evaluate(
        """(el, middle) => {
      const r = el.getBoundingClientRect()
      const {top,bottom} = readerBounds(el)
      const offset = middle ? (top+bottom-r.height)/2 : bottom-10-r.height
      window.scrollBy({top:r.top-offset,behavior:'instant'})
    }""",
        middle,
    )
    settle(page)
    assert element.evaluate("e=>readerVisible(e)"), (
        "make sure the tap is in the visible area"
    )


def note_bounds(note):
    return note.evaluate("""d => {
      const p=d.querySelector('p'), s=d.querySelector('summary'), title=p.querySelector('strong')
      const {top,bottom}=readerBounds(p), rc=p.getBoundingClientRect(), sc=s.getBoundingClientRect()
      return {bottom: Math.round(rc.bottom*10)/10, limit:Math.round(bottom*10)/10,
        topGap:Math.round(sc.top-top), footGap:Math.round((bottom-rc.bottom)*10)/10,
        summaryVisible:readerVisible(s), separate:title && getComputedStyle(title).display==='block',
        enoughSpace:bottom-top>=d.offsetHeight, overflow:document.documentElement.scrollWidth-innerWidth}
    }""")


def visit(page, folder, label, strict, reduced, capture):
    card = page.locator(CARD)
    card.evaluate("c=>c.scrollIntoView({block:'center',behavior:'instant'})")
    page.wait_for_function(
        "s=>document.querySelector(s)?.naturalWidth>0", arg=CARD + " .catalog-cover"
    )
    settle(page)
    position = page.evaluate("Math.round(scrollY)")
    enter = trace(page, card, "open", ".practice-page-cover")
    nxt = page.get_by_role("button", name="下一段")
    for _ in range(3):
        nxt.tap()
    note = page.locator(NOTE)
    summary = note.locator("summary")
    summary.wait_for()
    align(page, summary)
    tip = trace(page, summary, "note", NOTE + "[open] > div")
    bounds = note_bounds(note)
    if capture:
        page.screenshot(path=folder / (label + "-hint.png"), scale="css")
    summary.press("Enter")
    assert not note.evaluate("d=>d.open") and summary.evaluate(
        "s=>s===document.activeElement"
    )
    back = trace(page, page.locator(BACK), "return", CARD + " .catalog-cover")
    assert abs(position - back["scroll"]) <= 1, (position, back)
    result = {"enter": enter, "tip": tip, "bounds": bounds, "back": back}
    if strict:
        assert (
            bounds["summaryVisible"] and bounds["separate"] and bounds["footGap"] >= 7
        ), bounds
        assert not bounds["overflow"]
        for row in (enter, tip, back):
            assert row["hits"] == row["frames"] and row["height"] >= 44, row
        assert enter["drift"] <= 1 and back["drift"] <= 1, result
        # Some WebKit frames can observe a native disclosure just before
        # the single required scroll. The first correction must be final.
        assert tip["shifts"] <= 1, tip
        if reduced:
            assert (
                all(r["steps"] == 1 for r in (enter, tip, back))
                and back["colours"] == 1
            ), result
    return result


def run(browser, root, folder, tag, sha, strict, reduced, capture):
    ctx = browser.new_context(
        viewport={"width": 393, "height": 852},
        has_touch=True,
        device_scale_factor=3,
        is_mobile=True,
        service_workers="block",
        reduced_motion="reduce" if reduced else "no-preference",
    )
    page = ctx.new_page()
    page.set_default_timeout(13500)
    page.add_init_script(READER_GEOMETRY)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    assert ctx.request.get(root + "version.json").json()["commit"] == sha[:12]
    page.goto(root)
    data = visit(page, folder, tag, strict, reduced, capture)
    ctx.close()
    assert not errors, errors
    return data


def inset_css(route):
    response = route.fetch()
    css = re.sub(
        r"env\(safe-area-inset-(top|bottom|left|right)(?:,[^)]*)?\)",
        r"var(--qa-\1,0px)",
        response.text(),
    )
    route.fulfill(response=response, body=css, content_type="text/css")


def check_reading(browser, root, folder, name):
    profiles = {
        "safe": (393, 852, 16, [59, 0, 34, 0]),
        "large": (320, 570, 20, [0, 0, 0, 0]),
        "landscape": (852, 393, 16, [0, 59, 21, 59]),
    }
    ctx = browser.new_context(
        has_touch=True,
        is_mobile=True,
        device_scale_factor=3,
        service_workers="block",
        color_scheme="dark",
    )
    page = ctx.new_page()
    page.set_default_timeout(14000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(READER_GEOMETRY)
    page.route("**/*.css", inset_css)
    page.goto(root)
    loc = page.locator
    page.set_viewport_size({"width": 393, "height": 852})
    loc(CARD).tap()
    next_unit = page.get_by_role("button", name="下一段", exact=True)
    for _ in range(3):
        next_unit.tap()
    note, summary = loc(NOTE), loc(NOTE + " summary")
    summary.wait_for()
    result = {}
    first = loc(".practice-workspace [data-occurrence-id=o012] .practice-note summary")
    align(page, first, middle=True)
    initial = page.evaluate("scrollY")
    first.tap()
    settle(page)
    assert first.evaluate("b=>b.parentElement.open && readerVisible(b.parentElement)")
    result["visibleScrollDelta"] = round(page.evaluate("scrollY") - initial, 1)
    assert abs(result["visibleScrollDelta"]) <= 1, result
    first.tap()
    for label, (width, height, px, safe) in profiles.items():
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate(
            """([px,safe])=>{
          const s=document.documentElement.style
          s.fontSize=px+'px'
          ;['top','right','bottom','left'].forEach((d,i)=>s.setProperty('--qa-'+d, safe[i]+'px'))
        }""",
            [px, safe],
        )
        settle(page)
        align(page, summary)
        summary.press("Enter")
        page.wait_for_function("s=>document.querySelector(s)?.open", arg=NOTE)
        settle(page)
        row = note_bounds(note)
        row["focus"] = summary.evaluate("s=>s===document.activeElement")
        assert row["summaryVisible"] and row["separate"] and row["focus"], (label, row)
        assert row["footGap"] >= 7 and not row["overflow"], (label, row)
        result[label] = row
        page.screenshot(
            path=folder / (name + "-" + label + ".png"),
            scale="css",
            animations="disabled",
        )
        summary.press("Space")
        assert not note.evaluate("d=>d.open")
        assert summary.evaluate("s=>s===document.activeElement")
    assert not errors, errors
    ctx.close()
    return result


def check_interruptions(browser, root):
    ctx = browser.new_context(
        viewport={"width": 393, "height": 852},
        is_mobile=True,
        has_touch=True,
        device_scale_factor=3,
        service_workers="block",
    )
    page = ctx.new_page()
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""{
      const start = HTMLMediaElement.prototype.play
      window.players=new Set()
      HTMLMediaElement.prototype.play = function() {
        this.muted=true
        window.players.add(this)
        window.p=this
        return start.call(this)
      }
    }""")
    page.goto(root)
    loc = page.locator
    loc(CARD).wait_for()
    # Observe a real route commit before its first paint and intervene there. Do
    # not wait for the animation to finish before trying to hit the controls.
    page.evaluate("""() => {
      window.early = {}
      const observer=new MutationObserver(()=>{
        const img=document.querySelector('.practice-page-cover')
        if(!img) return
        observer.disconnect()
        const button=document.querySelector('.practice-original')
        early.play=img.getAnimations().length
        button.dispatchEvent(new Event('pointerdown',{bubbles:true}))
        button.click()
        early.stopped=img.getAnimations().length
      })
      observer.observe(document.body,{subtree:true,childList:true})
    }""")
    loc(CARD).tap()
    page.wait_for_function("window.p && !p.paused && !p.seeking && p.currentTime>1")
    assert page.evaluate("early.play > 0 && !early.stopped && players.size===1"), (
        page.evaluate("early")
    )
    page.evaluate(
        """id=>{
      const observer=new MutationObserver(()=>{
        const row=document.querySelector(id)
        if(!row) return
        observer.disconnect()
        early.marked = [...document.querySelectorAll('.catalog-entry')].filter(n=>
          n.querySelector('.catalog-title')?.getAnimations().length).map(n=>n.dataset.songId)
        window.dispatchEvent(new Event('wheel'))
        early.left=row.getAnimations({subtree:true}).length
        document.querySelector('[data-song-id=gasshow-illion] .catalog-entry-link').click()
      })
      observer.observe(document.body,{subtree:true,childList:true})
    }""",
        CARD,
    )
    loc(BACK).tap()
    page.wait_for_function(
        "document.querySelector('#song-title')?.textContent==='GASSHOW'"
    )
    assert page.evaluate(
        "early.marked.length===1 && early.marked[0]==='pluto-clan-queen' && !early.left"
    )
    assert page.evaluate("p.paused")
    # Browser back should return to the catalog. A new search is authoritative.
    page.go_back()
    search = page.get_by_role("searchbox")
    search.fill("螺旋")
    page.wait_for_function("document.querySelectorAll('.catalog-entry').length===1")
    assert loc("[data-song-id=rasen-acoustic-9lana]").is_visible() and search.evaluate(
        "s=>s===document.activeElement"
    )
    assert not errors, errors
    data = page.evaluate("early")
    ctx.close()
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--previous", help="Optional previous build served on 4298")
    parser.add_argument("--rounds", type=int, default=3, choices=range(1, 11))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    builds = [("after", 4299, args.sha)]
    if args.previous:
        builds.insert(0, ("before", 4298, args.previous))
    report = {"sha": args.sha, "before": args.previous, "runs": {}}
    with sync_playwright() as pw:
        for name, engine, options in (
            ("edge", pw.chromium, {"channel": "msedge"}),
            ("webkit", pw.webkit, {}),
        ):
            browser = engine.launch(**options)
            device = report["runs"][name] = {
                "version": browser.version,
                "before": [],
                "after": [],
            }
            for i in range(args.rounds + 1):
                reduce = i == args.rounds
                for label, port, sha in builds[::-1] if i % 2 else builds:
                    if reduce and label == "before":
                        continue
                    root = f"http://127.0.0.1:{port}/red-repeat/"
                    tag = name + "-" + label
                    data = run(
                        browser,
                        root,
                        args.output,
                        tag,
                        sha,
                        label == "after",
                        reduce,
                        i == 0,
                    )
                    print(tag, i, "reduced" if reduce else "normal", data, flush=True)
                    if reduce:
                        device["reduced"] = data
                    else:
                        device[label].append(data)
                    (args.output / "motion.json").write_text(
                        json.dumps(report, indent=2), encoding="utf8"
                    )
            current = "http://127.0.0.1:4299/red-repeat/"
            device["reading"] = check_reading(browser, current, args.output, name)
            device["interruptions"] = check_interruptions(browser, current)
            (args.output / "motion.json").write_text(
                json.dumps(report, indent=2), encoding="utf8"
            )
            for key in ("enter", "tip", "back"):
                assert max(row[key]["steps"] for row in device["after"]) > 2, (
                    name,
                    key,
                )
            assert any(row["back"]["colours"] > 1 for row in device["after"])
            browser.close()


if __name__ == "__main__":
    main()
