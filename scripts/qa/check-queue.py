"""Isolated profiles. Synthetic records built from public edition identities."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

SONGS = Path("dist/library-runtime/songs")
NIGHT = "night-dancer-imase"
MOUSOU = "mousou-kanshou-daishou-renmei"
WORK = "work-millennium-parade"
SHINKAI = "shinkai-shoujo"
Q = "red-repeat:practice-queue:v1"
R = "red-repeat:resume-context:v1"


def queued(song, n, old=False):
    def get(doc):
        return json.loads(next((SONGS / song).glob(doc + ".*.json")).read_text("utf8"))

    ed = get("edition")
    occ = get("timeline")["occurrences"][n - 1]
    unit = next(u for u in get("practice")["units"] if occ["id"] in u["occurrenceIds"])
    row = {
        "songId": song,
        "editionContentHash": "0" * 64 if old else ed["contentHash"],
        "audioSourceHash": ed["audio"]["sourceHash"],
        "timelineUrl": ed["timelineUrl"],
        "practiceUnitId": unit["id"],
        "occurrenceId": occ["id"],
        "segmentId": occ["segmentId"],
        "addedAt": 2000 + n,
    }
    row["id"] = "|".join(
        row[k] for k in ["songId", "editionContentHash", "audioSourceHash", "timelineUrl", "occurrenceId"]
    )
    return row


def records():
    stale = queued(WORK, 4, True)
    missing = queued(MOUSOU, 2)
    missing["songId"] = "removed-song"
    missing["id"] = missing["id"].replace(MOUSOU, missing["songId"], 1)
    items = [
        queued(NIGHT, 1),
        queued(NIGHT, 16),
        queued(MOUSOU, 8),
        queued(NIGHT, 2),
        stale,
        missing,
        queued(WORK, 25),
        queued(SHINKAI, 34),
    ]
    resume = queued(MOUSOU, 8)
    for k in ["id", "segmentId", "addedAt"]:
        del resume[k]
    return {
        Q: {"schemaVersion": 1, "items": items},
        R: dict(schemaVersion=1, updatedAt=10000, mode="practice", **resume),
    }


def seed(page, base, fixture):
    page.add_init_script(
        "Object.entries("
        + json.dumps(fixture)
        + ").forEach(([k,v])=>localStorage.setItem(k,JSON.stringify(v)))"
    )
    page.goto(base)
    page.locator(".catalog-entry").first.wait_for()


def settle(page):
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def open_catalog(browser, name, width, height, args):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=True,
        reduced_motion="reduce" if width == 320 else "no-preference",
        service_workers="block",
    )
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    loc = page.locator

    def capture(key):
        page.screenshot(path=args.output / f"{name}-{width}-{key}.png")

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def click_queue():
        loc(".practice-queue-toggle").tap()
        page.wait_for_function("document.querySelectorAll('.practice-queue-open').length===6")
        page.wait_for_timeout(240)
        settle(page)

    def rows():
        return loc(".practice-queue-entry")

    def back():
        loc("main").get_by_role("link", name="返回曲库", exact=True).tap()
        loc(".practice-queue-toggle").wait_for()
        settle(page)

    base = f"http://127.0.0.1:{args.port}/red-repeat/"
    assert page.request.get(base + "version.json").json()["commit"] == args.commit
    catalog = page.request.get(base + "library-runtime/catalog.json").json()["editions"]
    # Compare the same list without and with the saved cover on a fresh mount.
    first_visit = browser.new_page(viewport={"width": width, "height": height}, service_workers="block")
    seed(first_visit, base, {})
    if width == 320:
        first_visit.evaluate("document.documentElement.style.fontSize='20px'")
    settle(first_visit)
    first_y = round(first_visit.locator("input[type=search]").bounding_box()["y"])
    first_visit.close()
    seed(page, base, records())
    if width == 320:
        page.evaluate("document.documentElement.style.fontSize='20px'")
    page.wait_for_timeout(300)
    settle(page)
    capture("start")
    hero = loc(".catalog-continue-link")

    def measure(target):
        return target.evaluate("""e=>{
          const r=e.getBoundingClientRect()
          return {top:Math.round(r.top),height:Math.round(r.height),
            visible:r.top>=0 && r.bottom<=innerHeight && e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}
        }""")

    search = loc("input[type=search]")
    row = {
        "engine": name,
        "version": browser.version,
        "width": width,
        "height": height,
        "resume": measure(hero),
        "queue": measure(loc(".practice-queue-toggle")),
        "firstVisitY": first_y,
        "searchY": measure(search)["top"],
        "firstSongY": measure(loc(".catalog-entry-link").first)["top"],
    }
    if not args.baseline:
        assert abs(row["searchY"] - first_y) <= 1, row
        assert row["resume"]["visible"] and row["queue"]["visible"], row
    hero.tap()
    loc(".practice-workspace[data-current-occurrence-id=o008]").wait_for()
    assert page.evaluate("new URLSearchParams(location.hash.slice(1)).get('edition')") == MOUSOU
    full_mode = page.get_by_role("button", name="全曲", exact=True)
    full_mode.click()
    loc(".full-song-workspace").wait_for()
    back()
    click_queue()
    assert rows().count() == 8
    assert not rows().nth(4).locator("a").count() and not rows().nth(5).locator("a").count()
    row["rowHeight"] = round(rows().first.bounding_box()["height"], 1)
    row["technicalLabels"] = loc(".practice-queue-panel").inner_text().count("Occurrence")
    if not args.baseline:
        assert row["technicalLabels"] == 0
        assert "removed-song" not in loc(".practice-queue-panel").inner_text()
        assert "第 5 段" in rows().nth(1).inner_text()
        assert "第 1 段" in rows().first.inner_text()
        assert rows().first.locator("strong").inner_text() == rows().nth(1).locator("strong").inner_text()
    loc(".catalog-section-heading" if not args.baseline else ".practice-queue-panel").first.evaluate(
        "e=>e.scrollIntoView({block:'start'})"
    )
    settle(page)
    capture("queue")
    if not args.baseline:
        button("整理").click()
    down = button("待练第 1 项下移")
    down.focus()
    first = rows().first.get_attribute("data-queue-item-id")
    settle(page)
    row["minTarget"] = loc(".practice-queue-entry :is(a,button)").evaluate_all(
        "els=>Math.min(...els.map(e=>{const r=e.getBoundingClientRect();return Math.min(r.width,r.height)}))"
    )
    capture("edit")
    down.press("Enter")
    row["reorder"] = page.evaluate("""() => {
      const row=document.querySelectorAll('.practice-queue-entry')[1]
      return {focused:row.contains(document.activeElement),links:document.querySelectorAll('.practice-queue-open').length,
        animation:row.getAnimations().length}
    }""")
    assert rows().nth(1).get_attribute("data-queue-item-id") == first
    if not args.baseline:
        assert row["minTarget"] >= 44 and row["reorder"]["focused"] and row["reorder"]["links"] == 6, row
        if width == 320:
            assert row["reorder"]["animation"] == 0
    # The new first line repeats the original text in the fifth unit.
    rows().first.locator("a").tap()
    loc(".practice-workspace[data-current-occurrence-id=o016]").wait_for()
    assert page.evaluate("new URLSearchParams(location.hash.slice(1)).get('edition')") == NIGHT
    back()
    row["reopened"] = bool(rows().count())
    if not row["reopened"]:
        click_queue()
    page.wait_for_function("document.querySelectorAll('.practice-queue-open').length===6")
    settle(page)
    row["returnFocus"] = rows().first.evaluate("e=>e.contains(document.activeElement)")
    if not args.baseline:
        assert row["reopened"] and row["returnFocus"], row
    last = rows().last.locator("a")
    last.evaluate("e=>e.scrollIntoView({block:'center'})")
    settle(page)
    row["lastBefore"] = measure(last)
    last.tap()
    loc(".practice-workspace[data-current-occurrence-id=o034]").wait_for()
    back()
    if rows().count():
        page.wait_for_function("document.querySelectorAll('.practice-queue-open').length===6")
        settle(page)
        row["lastAfter"] = measure(last)
        row["lastFocus"] = rows().last.evaluate("e=>e.contains(document.activeElement)")
        if not args.baseline:
            assert row["lastAfter"]["visible"] and row["lastFocus"], row
            assert abs(row["lastAfter"]["top"] - row["lastBefore"]["top"]) <= 1, row
    capture("back")
    if not args.baseline:
        button("整理").tap()
        remove = rows().last.locator("button").last
        remove.click()
        assert rows().count() == 7 and rows().last.evaluate("e=>e.contains(document.activeElement)")
        assert page.evaluate("key=>JSON.parse(localStorage.getItem(key)).items.length", Q) == 7
        search.fill("night")
        loc(".catalog-entry-link").first.wait_for()
        assert loc(".catalog-entry-link").count() == 1 and not rows().count()
        page.get_by_role("button", name="清除搜索").click()
        assert search.input_value() == ""
        restored = loc(".catalog-entry[data-song-id]").evaluate_all("cards=>cards.map(e=>e.dataset.songId)")
        assert sorted(restored) == sorted(entry["songId"] for entry in catalog)
        settle(page)
    assert not errors, errors
    page.close()
    return row


def other_states(browser, name, args):
    base = f"http://127.0.0.1:{args.port}/red-repeat/"
    result = {"engine": name}
    for key, fixture in (("empty", {}), ("invalid", {Q: {"schemaVersion": 99}})):
        page = browser.new_page(
            viewport={"width": 393, "height": 852}, has_touch=True, service_workers="block"
        )
        page.set_default_timeout(10000)
        seed(page, base, fixture)
        assert not page.locator(".catalog-continue-link").count()
        page.locator(".practice-queue-toggle").tap()
        status = page.locator(".practice-queue-status")
        status.wait_for()
        settle(page)
        result[key] = status.inner_text()
        assert not page.locator(".practice-queue-open,.practice-queue-edit").count()
        if key == "invalid":
            assert status.get_attribute("role") == "alert"
            assert page.evaluate("k=>JSON.parse(localStorage.getItem(k))", Q) == fixture[Q]
        page.screenshot(path=args.output / f"{name}-393-{key}.png")
        page.close()

    # Fail exactly one audio response. Only this new, disposable profile is modified.
    page = browser.new_page(viewport={"width": 393, "height": 852}, has_touch=True, service_workers="block")
    page.set_default_timeout(14000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""{
      const realFetch = globalThis.fetch;
      globalThis.fetch = async (...args) => {
        const path = String(args[0]?.url ?? args[0]);
        if (!window.failAudio && path.includes('/night-dancer-imase/audio.')) {
          return new Promise(r => { window.failAudio = () => {r(new Response('', {status:503}))} })
        }
        return realFetch(...args)
      }
    }""")
    seed(page, base, records())
    loc = page.locator

    def action(label):
        return page.get_by_role("button", name=label + " NIGHT DANCER", exact=True)

    action("下载").tap()
    page.wait_for_function("!!window.failAudio")
    action("取消下载").wait_for()
    progress = loc(".catalog-download-progress")
    assert progress.is_visible()
    result["progress"] = [progress.get_attribute(k) for k in ("value", "max")]
    settle(page)
    page.screenshot(path=args.output / f"{name}-393-downloading.png")
    page.evaluate("window.failAudio()")
    retry = action("重试")
    retry.wait_for()
    result["error"] = loc(".catalog-download-error").inner_text()
    assert result["error"]
    page.screenshot(path=args.output / f"{name}-393-error.png")
    retry.tap()
    page.get_by_label("已下载 NIGHT DANCER", exact=True).wait_for()
    toggle = page.get_by_role("checkbox", name="仅显示离线可用")
    toggle.check()
    assert loc(".catalog-entry").count() == 1
    page.route("**/cover-small.*.webp", lambda route: route.abort())
    page.context.set_offline(True)
    page.wait_for_function("!navigator.onLine")
    loc(".practice-queue-toggle").tap()
    items = loc(".practice-queue-entry")
    items.nth(1).locator("a").wait_for()
    if not args.baseline:
        page.wait_for_function("!document.querySelector('[aria-busy=true]')")
        assert items.nth(2).get_by_role("button", name="重试").is_visible()
    result["offlineReady"] = loc(".practice-queue-open").count()
    assert result["offlineReady"] == 3
    items.nth(1).locator("a").tap()
    loc(".practice-workspace[data-current-occurrence-id=o016]").wait_for()
    assert (
        page.evaluate("!navigator.onLine && new URLSearchParams(location.hash.slice(1)).get('edition')")
        == NIGHT
    )
    loc("main").get_by_role("link", name="返回曲库", exact=True).tap()
    loc(".practice-queue-toggle").wait_for()
    if not args.baseline:
        items.nth(1).locator("a").wait_for()
        page.wait_for_function("!document.querySelector('[aria-busy=true]')")
        cover = ".catalog-continue-link .collection-sleeves img"
        page.wait_for_function("s=>document.querySelector(s+'[data-placeholder]')?.naturalWidth", arg=cover)
        page.screenshot(path=args.output / f"{name}-393-no-cover.png")
        page.unroute("**/cover-small.*.webp")
        page.context.set_offline(False)
        page.wait_for_function(
            "s=>document.querySelector(s+':not([data-placeholder])')?.naturalWidth", arg=cover
        )
        result["coverRestored"] = True
        items.nth(2).get_by_role("button", name="重试").tap()
        items.nth(2).locator("a").wait_for()
        page.get_by_role("button", name="整理", exact=True).tap()
        items.nth(1).get_by_role("button", name="移出待练").tap()
        assert items.count() == 7
        loc(".catalog-view-switch button").first.tap()
    else:
        page.unroute("**/cover-small.*.webp")
        page.context.set_offline(False)
    toggle.wait_for()
    assert toggle.is_checked()
    tray = loc(".catalog-delete-button")
    tray.focus()
    page.wait_for_function("!!document.querySelector('[data-swipe-open=true]')")
    page.wait_for_timeout(300)
    settle(page)
    result["removeLabel"] = tray.inner_text()
    assert args.baseline or result["removeLabel"] == "移除下载"
    page.screenshot(path=args.output / f"{name}-393-tray.png")
    before = page.evaluate("k=>localStorage.getItem(k)", Q)
    tray.tap()
    loc(".catalog-no-results").wait_for()
    assert page.evaluate("k=>localStorage.getItem(k)", Q) == before
    assert page.evaluate("caches.match('/.red-repeat/song-downloads/night-dancer-imase.json').then(r=>!r)")
    result["queueAfterRemovingDownload"] = len(json.loads(before)["items"])
    assert not errors, errors
    page.close()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("commit")
    parser.add_argument("--port", type=int, default=4299)
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    data = {"commit": args.commit, "runs": [], "states": []}
    with sync_playwright() as p:
        for name in ("edge", "webkit"):
            browser = p.chromium.launch(channel="msedge") if name == "edge" else p.webkit.launch()
            data["states"].append(other_states(browser, name, args))
            print(data["states"][-1], flush=True)
            for w, h in [(393, 852), (320, 570), (852, 393), (1440, 920)]:
                print(name, w, flush=True)
                run = open_catalog(browser, name, w, h, args)
                data["runs"].append(run)
                (args.output / "queue.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf8")
            browser.close()


if __name__ == "__main__":
    main()
