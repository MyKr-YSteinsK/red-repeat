"""Exercise compiled songs and every article on an isolated local production preview."""

import argparse
import json
import re
from pathlib import Path
from urllib.parse import unquote

from playwright.sync_api import sync_playwright
from reader_geometry import READER_GEOMETRY

ADDITIONS = ("burn-it-out-elley", "rasen-acoustic-9lana", "pluto-clan-queen", "gasshow-illion")
BASE = "http://127.0.0.1:4299/red-repeat/"


def load(url):
    return json.loads((Path("dist") / unquote(url.lstrip("/"))).read_text("utf8"))


def settle(page):
    page.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def install(page, slug, name):
    page.get_by_role("button", name="下载 " + name, exact=True).click()
    page.get_by_label("已下载 " + name, exact=True).wait_for()
    counts = page.evaluate("""async id => {
      const cache = await caches.open('red-repeat-song-download-v1')
      const m = await (await cache.match('/.red-repeat/song-downloads/'+id+'.json')).json()
      const responses = await Promise.all(m.urls.map(u=>cache.match(u)))
      const body = path => responses[m.urls.findIndex(u=>u.endsWith(path))]
      const ed = await body(m.catalogEdition.editionUrl).json()
      const data = await body(ed.audio.url).arrayBuffer()
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
        n=>n.toString(16).padStart(2,'0')).join('')
      return [m.urls.length, responses.filter(r=>r?.ok).length, m.songId===id && m.schemaVersion===2,
        m.contentHash===ed.contentHash, sha===ed.audio.runtimeHash]
    }""", slug)
    assert counts[0] == counts[1] > 0 and all(counts[2:]), counts
    return counts[0]


def playing(page, occ):
    page.wait_for_function("""([start,end])=>{
      const a=window.current
      return a && !a.paused && !a.seeking && !a.error && a.currentTime>=start+.12
        && a.currentTime<Math.min(end,start+1.1)
    }""", arg=[occ["startMs"]/1000, occ["endMs"]/1000])
    state = page.evaluate("()=>[players.size,current.currentTime,current.currentSrc.split('/').pop()]")
    assert state[0] == 1 and state[2].endswith(".m4a"), state
    return round(state[1], 3)


def check_lines(lines, occurrences, segments, full=False):
    """Compare actual glyphs, accessible text, ruby ranges and translations with the edition."""
    rendered = lines.evaluate_all("""lines => lines.map(node => {
      const line = node.querySelector('.lyric-ruby-text')
      const text = line.cloneNode(true)
      text.querySelectorAll('rt').forEach(n => n.remove())
      let offset = 0
      const spans = []
      for (const n of line.childNodes) {
        if (n.nodeName === 'RUBY') {
          const base = n.firstChild.textContent
          spans.push({start:offset, end:offset+base.length, base, reading:n.querySelector('rt').textContent})
          offset += base.length
        } else offset += n.textContent.length
      }
      return [node.dataset.occurrenceId || node.dataset.selectedOccurrenceId, text.textContent,
              line.getAttribute('aria-label'), spans, node.querySelector(
                '.full-song-translation,.practice-translation,.explain-lyric-quote-translation')?.textContent]
    })""")
    by_id = {item["id"]: segments[item["segmentId"]] for item in occurrences}
    assert rendered
    if full:
        assert [line[0] for line in rendered] == list(by_id)
    for oid, text, label, spans, translation in rendered:
        canonical = by_id[oid]
        assert text == label == canonical["lyrics"], oid
        assert spans == sorted(canonical.get("ruby", []), key=lambda r: r["start"]), oid
        assert translation == canonical["translation"], oid
    return len(rendered)


def check_hints(rows, occurrences, segments):
    """Open every hint near the dock, including repeated performances of the same text."""
    expected = {o["id"]: segments[o["segmentId"]]["notes"] for o in occurrences
                if segments[o["segmentId"]].get("notes")}
    if not expected:
        assert not rows.locator(".practice-note").count()
        return 0
    result = rows.evaluate_all("""async rows => {
      const frame = () => new Promise(r=>requestAnimationFrame(r))
      const checked = {}
      for (const row of rows) {
        const details = row.querySelector('.practice-note')
        if (!details) continue
        const button = details.querySelector('summary')
        const {bottom} = readerBounds(button)
        scrollBy({top:button.getBoundingClientRect().bottom-bottom+8,behavior:'instant'})
        await frame()
        const hit = readerVisible(button) && button.getBoundingClientRect().height>=44
        button.click()
        await frame()
        const r = details.getBoundingClientRect(), area = readerBounds(button)
        const visible = readerVisible(button) && (r.height>area.bottom-area.top || r.bottom<=area.bottom+1)
        const notes = [...details.querySelectorAll('p')].map(p => {
          const title = p.querySelector('strong')?.textContent
          return { ...(title ? {title} : {}), body:p.lastChild.textContent }
        })
        checked[row.dataset.occurrenceId]={notes, hit, visible, open:details.open, width:details.scrollWidth<=details.clientWidth+1}
        button.click()
        await frame()
      }
      return checked
    }""")
    assert expected.keys() == result.keys()
    for oid, row in result.items():
        assert row.pop("notes") == expected[oid]
        assert all(row.values()), (oid, row)
    return len(expected)


def inspect_article(page, topic, occ, segments):
    body = (Path("dist") / unquote(topic["url"].lstrip("/"))).read_text("utf8")
    refs = re.findall(r"\[\[segment:([^\]]+)\]\]", body)
    title = body.splitlines()[0].removeprefix("# ")
    assert title == page.locator("#explain-reading-title").inner_text().strip(), topic["id"]
    assert "[[segment:" not in page.locator(".feature-markdown").inner_text()
    citations = re.findall(r"\]\((https://[^\s()]+)\)", body)
    sources = page.locator(".explain-sources")
    assert sources.locator("li span").all_text_contents() == citations, (title, citations)
    for group in sources.all():
        toggle = group.locator("summary")
        toggle.press("Enter")
        assert group.locator("li").first.is_visible()
        settle(page)
        toggle.press("Enter")
    chapters = re.findall(r"^## (.+)$", body, re.MULTILINE)
    headings = page.locator(".feature-markdown > h3")
    assert headings.all_text_contents() == chapters, title
    if chapters:
        menu = page.locator(".explain-chapter-navigation")
        assert menu.locator("nav button").count() == len(chapters)
        menu.locator("summary").press("Enter")
        menu.locator("nav button").last.press("Enter")
        settle(page)
        assert headings.last.evaluate("node => node === document.activeElement"), title
    quotes = page.locator(".explain-lyric-quote")
    check_lines(quotes, occ, segments)
    actual = quotes.evaluate_all("""elements => elements.map(node => {
      const rects=[...node.querySelectorAll('rt')].map(el=>el.getBoundingClientRect())
      const select=node.querySelector('select')
      return {
        options:select ? [...select.options].map(el=>el.value) : [node.dataset.selectedOccurrenceId],
        crossed:rects.some((a,i)=>rects.slice(i+1).some(b=>b.left<a.right-1 && a.left<b.right-1
          && b.top<a.bottom-1 && a.top<b.bottom-1)),
        tap:node.querySelector('.explain-quote-audition')?.getBoundingClientRect().height
      }
    })""")
    assert len(actual) == len(refs), title
    for segment, item in zip(refs, actual):
        expected = [o["id"] for o in occ if o["segmentId"] == segment]
        assert item["options"] == expected, (title, segment)
        assert not item["crossed"] and item["tap"] >= 44, (title, segment, item)
    return actual, len(citations), len(chapters)


def visit(page, edition, slug, output, play, capture):
    loc = page.locator
    occ = load(edition["timelineUrl"])["occurrences"]
    segments = {s["id"]: s for s in load(edition["lyricsUrl"])["segments"]}
    result = {"articles": 0, "chapters": 0, "quotes": 0, "sources": 0, "played": [],
              "introVisible": 0}

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def shot(key):
        if capture:
            page.screenshot(path=output / f"{slug}-{key}.png", scale="css")

    def pause():
        button("暂停").click()
        page.wait_for_function("current.paused")

    card = loc(f'[data-song-id="{slug}"] .catalog-entry-link')
    card.click()
    loc(".practice-original").first.wait_for()
    page.wait_for_function("document.querySelector('.practice-page-cover')?.naturalWidth")
    settle(page)
    practice = loc(".practice-workspace [data-occurrence-id]")
    units = load(edition["practiceUrl"])["units"]
    by_id = {o["id"]: o for o in occ}
    result["practiceLines"] = 0
    result["practiceUnits"] = 0
    result["hints"] = 0
    for index, unit in enumerate(units if play else units[:1]):
        if index:
            button("下一段").click()
            loc(f'.practice-workspace [data-occurrence-id="{unit["occurrenceIds"][0]}"]').wait_for()
        expected = [by_id[oid] for oid in unit["occurrenceIds"]]
        result["practiceLines"] += check_lines(practice, expected, segments, full=True)
        result["practiceUnits"] += 1
        if not index:
            shot("practice")
            if play:
                loc(".practice-original").first.tap()
                result["played"].append(playing(page, expected[0]))
                pause()
        if play:
            result["hints"] += check_hints(practice, expected, segments)
    button("全曲").click()
    loc(".full-song-original").first.wait_for()
    settle(page)
    result["fullLines"] = check_lines(loc(".full-song-workspace [data-occurrence-id]"), occ, segments, full=True)
    if play:
        for target in (occ[len(occ)//2], occ[-1]):
            line = loc(f'[data-occurrence-id="{target["id"]}"]')
            line.evaluate("e=>e.scrollIntoView({block:'center'})")
            line.locator(".full-song-original").tap()
            result["played"].append(playing(page, target))
            assert line.get_attribute("data-active-kind") == "primary"
            pause()
    button("讲解").click()
    loc(".feature-markdown").wait_for()
    samples = []
    for index, topic in enumerate(edition["features"]):
        topic_id = topic["id"]
        active = loc(f'.explain-workspace[data-current-topic-id="{topic_id}"] .feature-markdown')
        if not active.count():
            select = loc(".explain-topic-select select")
            if select.is_visible():
                select.select_option(topic_id)
            else:
                loc(".explain-topic-directory-item").nth(index).click()
        active.wait_for()
        settle(page)
        # Read before interacting with any disclosure or chapter jump.
        if active.evaluate("""body => {
          const p = body.querySelector(':scope > p')
          if (!p) return false
          const top = p.getBoundingClientRect().top
          const view = readerBounds(p)
          return top >= view.top - 1 && top + parseFloat(getComputedStyle(p).lineHeight) <= view.bottom+1
        }"""):
            result["introVisible"] += 1
        if index == 0:
            shot("story")
        items, links, chapters = inspect_article(page, topic, occ, segments)
        result["chapters"] += chapters
        result["quotes"] += len(items)
        result["articles"] += 1
        result["sources"] += links
        # Prefer a repeated phrase so we can hear the other take and verify its position.
        for k, item in enumerate(items):
            samples.append((len(item["options"]), index, k, item["options"][-1]))
    if play and samples:
        count, index, k, pick = max(samples)
        topic = edition["features"][index]["id"]
        loc(".explain-topic-select select").select_option(topic)
        loc(f'.explain-workspace[data-current-topic-id="{topic}"] .feature-markdown').wait_for()
        quote = loc(".explain-lyric-quote").nth(k)
        if count > 1:
            quote.locator("select").select_option(pick)
        assert quote.get_attribute("data-selected-occurrence-id") == pick
        quote.evaluate("e=>e.scrollIntoView({block:'center'})")
        quote.locator(".explain-quote-audition").tap()
        result["played"].append(playing(page, next(o for o in occ if o["id"] == pick)))
        result["quoteOccurrence"] = pick
    loc("main").get_by_role("link", name="返回曲库", exact=True).click()
    card.wait_for()
    if play:
        page.wait_for_function("current.paused")
    settle(page)
    return result


def exercise(browser, name, width, height, args, catalog):
    offline = name == "edge" and width == 393
    play = width == 393
    ctx = browser.new_context(viewport={"width": width, "height": height}, is_mobile=True,
                              device_scale_factor=3 if play else 1, has_touch=True,
                              service_workers="allow" if offline else "block",
                              reduced_motion="reduce" if width == 320 else "no-preference")
    page = ctx.new_page()
    page.set_default_timeout(13000)
    errors, media = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(READER_GEOMETRY)
    page.add_init_script("""{
      const play = HTMLMediaElement.prototype.play
      window.players = new Set()
      HTMLMediaElement.prototype.play = function() {
        this.muted=true; window.current=this; players.add(this); return play.call(this)
      }
    }""")
    page.goto(BASE)
    page.locator(".catalog-entry").first.wait_for()
    row = {"browser": browser.version, "songs": {}, "snapshots": {}}
    if offline:
        page.wait_for_function("navigator.serviceWorker.controller?.state === 'activated'")
        for slug, card in catalog.items():
            row["snapshots"][slug] = install(page, slug, card["title"])
        ctx.set_offline(True)
        page.on("response", lambda r: media.append(r.url) if
                r.from_service_worker and r.status == 206 and r.url.endswith(".m4a") else None)
        page.wait_for_function("!navigator.onLine")
        response = page.reload()
        assert response.ok and response.from_service_worker
        page.get_by_role("checkbox", name="仅显示离线可用").check()
        page.wait_for_function("n=>document.querySelectorAll('.catalog-entry').length===n", arg=len(catalog))
    if width == 320:
        page.evaluate("document.documentElement.style.fontSize='20px'")
    folder = args.output / f"{name}-{width}"
    folder.mkdir(parents=True, exist_ok=True)
    for slug, card in catalog.items():
        ed = load(card["editionUrl"])
        print(name, width, slug, "offline" if offline else "online", flush=True)
        row["songs"][slug] = visit(page, ed, slug, folder, play, width == 393)
        if offline:
            assert not page.evaluate("navigator.onLine")
            assert any(path.endswith(ed["audio"]["url"]) for path in media), (slug, media)
    row["offline206"] = len(set(media))
    ctx.close()
    assert not errors, errors
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha", help="Expected local preview build")
    parser.add_argument("--all", action="store_true", help="Visit every edition, including earlier titles")
    args = parser.parse_args()
    entries = load("/library-runtime/catalog.json")["editions"]
    selected = {e["songId"]: e for e in entries if args.all or e["songId"] in ADDITIONS}
    assert set(ADDITIONS) <= set(selected)
    with sync_playwright() as pw:
        request = pw.request.new_context()
        identity = request.get(BASE + "version.json").json()
        assert identity["commit"] == args.sha[:12], identity["commit"]
        assert request.get(BASE + "library-runtime/catalog.json").json()["editions"] == entries
        report = {"sha": identity["commit"], "runs": {}}
        for name, engine, options in (("edge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            browser = engine.launch(**options)
            for w, h in ((393, 852), (320, 570), (852, 393)):
                report["runs"][f"{name}-{w}"] = exercise(browser, name, w, h, args, selected)
                (args.output / "editions.json").write_text(json.dumps(report, indent=2), encoding="utf8")
            browser.close()


if __name__ == "__main__":
    main()
