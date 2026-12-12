"""Measure the NIGHT DANCER journey in Edge and WebKit against a pinned build."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

VIEWPORTS = ((393, 852), (393, 430), (320, 570), (1366, 850))
DOC_Y = "el => el.getBoundingClientRect().top + scrollY"

# Read the rendered position, including intermediate frames, not the declared CSS.
MOTION = """async () => {
  const nav = document.querySelector('.edition-task-nav')
  const buttons = nav.querySelectorAll('button')
  const frame = () => new Promise(requestAnimationFrame)
  const x = () => {
    const t = getComputedStyle(nav, '::before').transform
    return t === 'none' ? 0 : new DOMMatrix(t).m41
  }
  const width = buttons[0].getBoundingClientRect().width
  const samples = [x()]
  const clicked = performance.now()
  buttons[1].click()
  const start = await frame()
  const times = [performance.now()]
  do {
    await frame()
    samples.push(x())
    times.push(performance.now())
  } while (performance.now() - start < 500)
  const mode = () => nav.closest('[data-mode]').dataset.mode
  const sequence = [mode()]
  for (const i of [0, 2, 0]) {
    buttons[i].click()
    await frame()
    sequence.push(mode())
  }
  await new Promise(resolve => setTimeout(resolve, 400))
  return {
    firstFrameMs: Math.round(times[0] - clicked),
    maxFrameGapMs: Math.round(Math.max(...times.slice(1).map((t,i) => t-times[i]))),
    frames: samples.length, intermediate: samples.filter(v => v > 1 && v < width-1).length,
    startX: samples[0], fullX: samples.at(-1), width, endX: x(),
    sequence, mode: mode()
  }
}"""


def catalog(page):
    search = page.locator("input[type=search]")
    search.wait_for()
    result = {}
    for width, height in VIEWPORTS:
        page.set_viewport_size({"width": width, "height": height})
        search.focus()
        initial = search.bounding_box()["y"]
        search.fill("night")
        clear = page.get_by_role("button", name="清除搜索")
        clear.wait_for()
        typed = search.bounding_box()["y"]
        first = page.locator(".catalog-entry").first.bounding_box()["y"]
        clear.click()
        cleared = search.bounding_box()["y"]
        row = {"initialY": initial, "typedY": typed, "clearedY": cleared, "firstResultY": first}
        result[f"{width}x{height}"] = row
        assert 0 <= first < height and not search.input_value(), row
        assert max(abs(typed - initial), abs(cleared - initial)) <= 1, row
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), row
    page.set_viewport_size({"width": 393, "height": 852})
    return result


def select_line(page, target, selected):
    before = target.evaluate(DOC_Y)
    target.click()
    page.get_by_role("button", name="暂停", exact=True).click()
    assert target.evaluate("(el, selector) => !!el.closest(selector)", selected)
    delta = target.evaluate(DOC_Y) - before
    assert abs(delta) <= 1, (selected, delta)
    return delta


def landscape_controls(page):
    page.set_viewport_size({"width": 852, "height": 393})
    page.evaluate("document.documentElement.style.fontSize = '20px'")
    lines = page.locator(".practice-original")
    heights = []
    for target in (lines.first, lines.last):
        target.evaluate("el => el.scrollIntoView({block: 'center'})")
        # Hit-test without Playwright's implicit scrolling to the control.
        rect = page.locator(".practice-play-button").evaluate("""el => {
            const {x, y, width, height} = el.getBoundingClientRect()
            const hit = document.elementFromPoint(x + width / 2, y + height / 2)
            return {y, height, reachable: el.contains(hit)}
        }""")
        assert rect["reachable"] and rect["height"] >= 44, rect
        heights.append(rect["y"])
    page.evaluate("document.documentElement.style.removeProperty('font-size')")
    page.set_viewport_size({"width": 393, "height": 852})
    page.evaluate("scrollTo(0, 0)")
    return heights


def landscape_navigation(page):
    page.set_viewport_size({"width": 641, "height": 320})
    page.evaluate("document.documentElement.style.fontSize = '20px'")
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    nav = page.locator(".edition-task-nav")
    reachable = nav.locator("button").evaluate_all("""buttons => buttons.map(el => {
        const {x, y, width, height} = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })""")
    assert reachable == [True, True, True], reachable
    page.evaluate("document.documentElement.style.removeProperty('font-size')")
    page.set_viewport_size({"width": 393, "height": 852})
    return reachable


def quote_return(page):
    page.set_viewport_size({"width": 393, "height": 570})
    line = page.locator(".full-song-original").first
    line.evaluate("el => el.scrollIntoView({block: 'center'})")
    select_line(page, line, ".is-selected")
    # Browse away on purpose. The action bar still targets that lyric.
    page.evaluate("window.scrollBy(0, 720)")
    page.locator(".full-song-workspace").get_by_role("button", name="看相关讲解").click()
    page.locator(".is-related-target .explain-lyric-quote").first.wait_for()
    page.get_by_role("button", name="返回来源位置").click()
    line.wait_for()
    assert line.evaluate("el => el === document.activeElement")
    rect = line.bounding_box()
    nav = page.locator(".edition-task-nav").bounding_box()
    dock = page.locator(".full-song-player").bounding_box()
    assert nav["y"] + nav["height"] <= rect["y"] and rect["y"] + rect["height"] <= dock["y"], rect
    page.set_viewport_size({"width": 393, "height": 852})
    return rect["y"]


def journey(browser, url):
    page = browser.new_page(
        viewport={"width": 393, "height": 852}, has_touch=True,
        reduced_motion="no-preference", service_workers="block",
    )
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    row = {"browser": browser.version, "search": catalog(page)}
    page.get_by_role("link", name="打开 NIGHT DANCER", exact=True).click()
    page.locator(".practice-original").first.wait_for()
    trigger = page.locator(".practice-page-cover-trigger")
    trigger.click()
    assert page.locator("dialog:modal").evaluate("d => d.contains(document.activeElement)")
    page.wait_for_function("document.querySelector('.cover-viewer-image')?.naturalWidth > 0")
    assert page.locator(".cover-viewer").bounding_box()["width"] >= 300
    page.keyboard.press("Escape")
    page.locator("dialog").wait_for(state="hidden")
    row["coverFocusRestored"] = trigger.evaluate("e => e === document.activeElement")
    assert row["coverFocusRestored"]

    for preference in ("no-preference", "reduce"):
        page.emulate_media(reduced_motion=preference)
        motion = row[preference] = page.evaluate(MOTION)
        assert motion["sequence"] == ["all", "practice", "explain", "practice"], motion
        assert motion["mode"] == "practice" and abs(motion["endX"]) <= 1, motion
        assert abs(motion["startX"]) <= 1 and abs(motion["fullX"] - motion["width"]) <= 1, motion
        assert (motion["intermediate"] > 0) == (preference == "no-preference"), (browser.version, preference, motion)

    page.get_by_role("button", name="选择学习段：").click()
    page.get_by_role("option").nth(1).click()
    page.locator(".practice-segment-picker").wait_for(state="hidden")
    row["practiceDeltaY"] = select_line(page, page.locator(".practice-original").nth(1), ".is-current")
    row["landscapePlayY"] = landscape_controls(page)
    page.get_by_role("button", name="讲解", exact=True).click()
    paragraph = page.locator(".feature-markdown p").first
    paragraph.wait_for()
    row["markdownY"] = page.locator(".feature-markdown").first.bounding_box()["y"]
    row["paragraphY"] = paragraph.bounding_box()["y"]
    assert 0 <= row["markdownY"] <= row["paragraphY"] < 570, row
    page.get_by_role("button", name="全曲", exact=True).click()
    lines = page.locator(".full-song-original")
    select_line(page, lines.nth(1), ".is-selected")
    row["fullDeltaY"] = select_line(page, lines.nth(2), ".is-selected")
    row["landscapeModesReachable"] = landscape_navigation(page)
    row["quoteReturnY"] = quote_return(page)

    page.locator(".site-settings-link").click()
    history = page.locator(".settings-changelog")
    history.wait_for()
    entries = history.locator("article")
    row["historyNodes"] = history.locator("*").count()
    assert entries.count() == 0
    summaries = history.locator("summary")
    versions = summaries.evaluate_all(r"""items => items.flatMap(item =>
      [...item.querySelectorAll('span:first-child,small')].flatMap(e =>
        e.textContent.match(/\d+\.\d+\.\d+/g) || []))""")
    summaries.evaluate_all("items => items.forEach(e => e.click())")
    page.wait_for_function(
        "n => document.querySelectorAll('.settings-changelog article').length === n",
        arg=len(versions),
    )
    assert versions and sorted(history.locator("article h3").all_text_contents()) == sorted(versions)
    row["historyEntries"] = entries.count()
    row["historyExpandedNodes"] = history.locator("*").count()
    assert row["historyNodes"] * 2 < row["historyExpandedNodes"], row
    assert not errors, errors
    page.close()
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha", help="Expected build commit from version.json")
    parser.add_argument("--url", default="http://127.0.0.1:4299/red-repeat/")
    parser.add_argument("--edge", required=True, help="Path to the Edge executable")
    args = parser.parse_args()
    url = args.url.rstrip("/") + "/"
    with sync_playwright() as pw:
        identity = pw.request.new_context().get(url + "version.json").json()
        assert identity["commit"] == args.sha[:12], (identity["commit"], args.sha)
        report = {"sha": args.sha, "version": identity["version"]}
        for name, engine, options in (
            ("edge", pw.chromium, {"executable_path": args.edge}),
            ("webkit", pw.webkit, {}),
        ):
            browser = engine.launch(**options)
            report[name] = journey(browser, url)
            browser.close()
    args.output.mkdir(exist_ok=True, parents=True)
    (args.output / "continuity.json").write_text(json.dumps(report, indent=2), encoding="utf8")


if __name__ == "__main__":
    main()
