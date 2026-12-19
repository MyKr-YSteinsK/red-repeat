"""Capture controlled startup frames and navigation outcomes in isolated contexts."""
import argparse
from playwright.sync_api import sync_playwright, expect
from pathlib import Path


def run(browser, opts, engine, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height}, has_touch=True,
                              reduced_motion="reduce" if width == 320 else "no-preference",
                              service_workers="block")
    try:
        page = ctx.new_page()
        page.set_default_timeout(12000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        base = f"http://127.0.0.1:{opts.port}/red-repeat/"
        assert page.request.get(base + "version.json").json()["commit"] == opts.sha[:12]
        folder = opts.output / f"{engine}-{width}"
        folder.mkdir(parents=True, exist_ok=True)
        catalog, pending = [], []
        page.route("**/catalog.json", lambda r: catalog.append(r))
        page.route("**/night-dancer-imase/edition.*.json", lambda r: pending.append(r))
        search = page.get_by_role("searchbox")
        link = page.get_by_role("link", name="打开 NIGHT DANCER", exact=True)
        retry = page.get_by_role("button", name="重试", exact=True)
        lyric = page.locator(".practice-original").first

        def shot(name):
            if not opts.baseline:
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
            page.screenshot(path=folder / f"{name}.png")

        def wait_request(routes):
            for _ in range(120):
                if routes:
                    return routes.pop(0)
                page.wait_for_timeout(50)
            raise AssertionError("Expected a pending request")

        def open_song():
            link.click()
            route = wait_request(pending)
            if not opts.baseline:
                page.locator(".catalog-opening [role=status]").wait_for()
                expect(search).to_be_visible()
            return route

        page.goto(base, wait_until="domcontentloaded")
        if width == 320:
            page.evaluate("document.documentElement.style.fontSize='20px'")
        current = wait_request(catalog)
        page.get_by_role("status").wait_for()
        shot("start")
        if not opts.baseline:
            search.fill("night")
            y = search.bounding_box()["y"]
            assert page.get_by_role("status").count() == 1
        current.fulfill(status=503, body="")
        retry.wait_for()
        shot("catalog-error")
        retry.click()
        wait_request(catalog).continue_()
        link.wait_for()
        if not opts.baseline:
            expect(search).to_have_value("night")
            assert abs(y - search.bounding_box()["y"]) < 1
        else:
            search.fill("night")
        shot("results")

        # Back out of the first cold request, then change the search mid-flight.
        current = open_song()
        if not opts.baseline:
            page.locator(".catalog-opening button").wait_for()
            page.evaluate("() => Promise.all(document.getAnimations().map(a => a.finished))")
        shot("opening")
        page.go_back()
        expect(search).to_have_value("night")
        current.continue_()
        if not opts.baseline:
            current = open_song()
            page.get_by_role("button", name="取消打开").click()
            expect(link).to_be_focused()
            current.continue_()
            current = open_song()
            search.fill("xyz")
            current.continue_()
            expect(search).to_be_focused()
            expect(link).to_have_count(0)
            search.fill("night")

        current = open_song()
        current.fulfill(status=503, body="")
        retry.wait_for()
        shot("song-error")
        retry.click()
        current = wait_request(pending)
        shot("retry")
        current.continue_()
        lyric.wait_for()
        page.wait_for_function("document.querySelector('.practice-page-cover')?.naturalWidth")
        shot("ready")
        page.locator("main").get_by_role("link", name="返回曲库").click()
        expect(search).to_have_value("night")
        link.click()
        lyric.wait_for()
        shot("reopen")
        # A regular cold entry from the bottom should land at the song header.
        page.locator("main").get_by_role("link", name="返回曲库").click()
        page.get_by_role("button", name="清除搜索").click()
        last = page.locator(".catalog-entry-link").last
        assert "night-dancer" not in last.get_attribute("href")
        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        scroll = page.evaluate("window.scrollY")
        if width == 320:
            assert scroll > 100
        last.click()
        page.locator(".practice-page-cover").wait_for()
        # Very short windows may start at the sleeve instead of the global
        # wordmark. Neither the back link nor the title may move offscreen.
        if opts.baseline or width == 393:
            page.wait_for_function("scrollY < 1")
        page.wait_for_function("""() => {
          const header = document.querySelector('.practice-page-identity').getBoundingClientRect()
          const link = document.querySelector('main.song-edition .return-link')
          const back = link.getBoundingClientRect()
          return header.top >= -1 && header.bottom <= innerHeight && back.top >= 0 &&
            back.width >= 44 && back.height >= 44 &&
            link.contains(document.elementFromPoint(back.x + back.width/2, back.y + back.height/2))
        }""")
        shot("another")
        page.go_back()
        last.wait_for()
        # A different title in the resume card can shorten the document.
        page.wait_for_function("""y => {
          const end = document.scrollingElement.scrollHeight - innerHeight
          return Math.abs(scrollY - Math.min(y, end)) < 2
        }""", arg=scroll)
        # The catalog title must not gain a line a frame after restoration.
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        position, limit = page.evaluate("[scrollY, document.scrollingElement.scrollHeight - innerHeight]")
        assert abs(position - min(scroll, limit)) < 2, (position, scroll, limit)
        expect(last).to_be_in_viewport()
        if not opts.baseline:
            page.goto(base + "?entry=direct#edition=night-dancer-imase", wait_until="domcontentloaded")
            direct = wait_request(catalog)
            expect(page.get_by_role("status")).to_have_count(1)
            direct.continue_()
            current = wait_request(pending)
            expect(page.get_by_role("heading", name="NIGHT DANCER")).to_be_visible()
            expect(page.get_by_role("status")).to_have_count(1)
            page.locator("main").get_by_role("link", name="返回曲库").click()
            expect(search).to_be_visible()
            current.continue_()
            expect(link).to_be_visible()
        assert not pending and not errors, (pending, errors)
        print(engine, browser.version, width, "passed", flush=True)
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--port", type=int, default=4299)
    parser.add_argument("--baseline", action="store_true")
    options = parser.parse_args()
    with sync_playwright() as pw:
        for name in (["edge"] if options.baseline else ["edge", "webkit"]):
            browser = pw.chromium.launch(channel="msedge") if name == "edge" else pw.webkit.launch()
            for w, h in [(393, 852), (320, 570)]:
                run(browser, options, name, w, h)
            browser.close()


if __name__ == "__main__":
    main()
