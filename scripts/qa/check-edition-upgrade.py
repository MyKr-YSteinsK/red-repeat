"""Check an article or lyric update on loopback, with an isolated Edge profile.

Use the same base for both builds, e.g. --old docs/delete/RED-Plan-110/base.
Pass --lyrics for an in-place correction. Only compiled files are served.
"""

import argparse
import json
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from time import monotonic
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

BASE = "/red-repeat/"
ARTICLE_SONG = "night-dancer-imase"
QUEUE = "red-repeat:practice-queue:v1"
RESUME = "red-repeat:resume-context:v1"
CACHE = "red-repeat-song-download-v1"


class BuildHandler(SimpleHTTPRequestHandler):
    """Expose a preview only under its built base, and fail one changed asset on demand."""

    def send_head(self):
        root = self.server.build
        path = unquote(urlsplit(self.path).path)
        if not path.startswith(BASE) or "\\" in path or ":" in path:
            self.send_error(404)
            return
        name = path[len(BASE):] or "index.html"
        target = (root / name).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            self.send_error(404)
            return
        if target == self.server.unavailable:
            self.server.failed.set()
            self.send_error(503)
            return
        self.target = target
        return super().send_head()

    def translate_path(self, path):
        return str(self.target)

    def end_headers(self):
        # Retain the real worker and Cache API, bypass the preview's heuristic HTTP cache.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def read(root, url):
    return json.loads((root / unquote(url.lstrip("/"))).read_text("utf8"))


def edition(root, song):
    catalog = read(root, "library-runtime/catalog.json")
    card = next(c for c in catalog["editions"] if c["songId"] == song)
    return catalog["contentHash"], read(root, card["editionUrl"])


def compare_lyrics(previous, current, old, new):
    """A correction may change spelling, ruby, notes and translation, not identity or layers."""
    before = read(previous, old["lyricsUrl"])["segments"]
    after = read(current, new["lyricsUrl"])["segments"]
    edits = []
    for a, b in zip(before, after, strict=True):
        assert a["id"] == b["id"]
        assert {k: a.get(k) for k in ("layers", "emphasis")} == {k: b.get(k) for k in ("layers", "emphasis")}
        if a["lyrics"] != b["lyrics"]:
            edits.append(b["id"])
    assert edits
    assert [f["id"] for f in old["features"]] == [f["id"] for f in new["features"]]
    return edits


def compare_editions(previous, current, lyrics):
    """Require the same songs and non-editorial resources, even for reused URLs."""
    def index(root):
        return {e["songId"]: e for e in read(root, "library-runtime/catalog.json")["editions"]}

    def tally(root, ed):
        texts = [(root / unquote(f["url"].lstrip("/"))).read_text("utf8") for f in ed["features"]]
        refs = re.findall(r"\[\[segment:([^\]]+)\]\]", "\n".join(texts))
        cleaned = re.sub(r"\[[^\]\n]+\]\(https?://[^\s()]+\)|https?://[^\s）)]+|\[\[segment:[^\]]+\]\]",
                         "", "\n".join(texts))
        count = len(re.sub(r"[\s#*]", "", cleaned))
        return [len(texts), count, len(refs), len(set(refs))], set(refs)

    before, after = index(previous), index(current)
    assert before.keys() == after.keys()
    changed, preserved = [], 0
    for song, card in before.items():
        entry = after[song]
        assert dict(card, editionUrl=entry["editionUrl"]) == entry
        old, new = read(previous, card["editionUrl"]), read(current, entry["editionUrl"])
        updates = {"features": new["features"], "contentHash": new["contentHash"]}
        if lyrics and old != new:
            assert old["lyricsUrl"] != new["lyricsUrl"]
            updates["lyricsUrl"] = new["lyricsUrl"]
            report("lyrics", song=song, corrected=compare_lyrics(previous, current, old, new))
        assert dict(old, **updates) == new
        replaced = {f["url"] for f in old["features"]} - {f["url"] for f in new["features"]}
        if old != new:
            replaced.add(card["editionUrl"])
            if lyrics:
                replaced.add(old["lyricsUrl"])
        replaced = {previous / unquote(url.lstrip("/")) for url in replaced}
        for file in (previous / "library-runtime/songs" / song).rglob("*"):
            if not file.is_file():
                continue
            if file in replaced:
                continue
            assert file.read_bytes() == (current / file.relative_to(previous)).read_bytes(), file.name
            preserved += 1
        a, targets = tally(previous, old)
        b, covered = tally(current, new)
        assert not targets - covered, (song, sorted(targets - covered))
        if old != new:
            if lyrics:
                assert a[2:] == b[2:] and targets == covered
            else:
                assert not {v["url"] for v in old["features"]} & {v["url"] for v in new["features"]}
            changed.append(song)
        report(song, before=a, after=b, missing=0)
    assert changed
    report("comparison", changed=changed, unchanged=len(before)-len(changed), identicalFiles=preserved)
    return changed


def fixture(root, old):
    song = old["song"]["songId"]
    practice = read(root, old["practiceUrl"])
    occ = read(root, old["timelineUrl"])["occurrences"]
    units = {id_: u["id"] for u in practice["units"] for id_ in u["occurrenceIds"]}
    identity = {"songId": song, "editionContentHash": old["contentHash"],
                    "audioSourceHash": old["audio"]["sourceHash"], "timelineUrl": old["timelineUrl"]}
    queued = next(o for o in occ if o["id"] == "o016")
    q = dict(**identity, practiceUnitId=units[queued["id"]], occurrenceId=queued["id"],
             segmentId=queued["segmentId"], addedAt=1001)
    q["id"] = "|".join([q[k] for k in ("songId", "editionContentHash", "audioSourceHash",
                                        "timelineUrl", "occurrenceId")])
    # The first quote of the second article is the clip we actually play after resume.
    article = (root / unquote(old["features"][1]["url"].lstrip("/"))).read_text("utf8")
    segment = re.findall(r"\[\[segment:([^\]]+)\]\]", article)[0]
    clip = next(o for o in occ if o["segmentId"] == segment)
    start = clip["startMs"]
    assert clip["endMs"] - start > 1500
    if song == ARTICLE_SONG:
        assert clip["id"] == "o001" and q["segmentId"] == clip["segmentId"]
    timing = dict(schemaVersion=3, **identity, occurrences={clip["id"]: {"startMs": start + 900}})
    timing["baseTimelineUrl"] = timing.pop("timelineUrl")
    return start, clip["id"], {
        "red-repeat:timing-overrides:v3:" + song: timing,
        RESUME: dict(**identity, schemaVersion=1, mode="explain",
                     featureId=old["features"][1]["id"], updatedAt=2000),
        QUEUE: {"schemaVersion": 1, "items": [q]},
        "red-repeat:practice:" + song: {"schemaVersion": 1, "practiceUnitId": units["o002"],
                                           "currentOccurrenceId": "o002", "updatedAt": 1000,
                                           "coveredUntilByUnit": {units["o002"]: "o002"}},
        "red-repeat:practice-rate:v1:" + song: "0.8",
    }


def snapshot(page, root, build):
    result = page.evaluate("""async ([key,id,lyrics]) => {
      const c = await caches.open(key)
      const m = await (await c.match('/.red-repeat/song-downloads/'+id+'.json')).json()
      const ready = await Promise.all(m.urls.map(async u => (await c.match(u))?.ok))
      const url = m.urls.find(u => u.endsWith(lyrics))
      const cached = url && await (await c.match(url)).json()
      return [m.contentHash, m.urls.length, ready.every(Boolean), cached]
    }""", [CACHE, build["song"]["songId"], build["lyricsUrl"]])
    assert result.pop() == read(root, build["lyricsUrl"]), "offline lyric mismatch"
    assert result[0] == build["contentHash"] and result[1] > len(build["features"]) and result[2], result
    return result[1]


def report(stage, **values):
    print(stage, json.dumps(values, ensure_ascii=False), flush=True)


def exercise(browser, server, new_root, expected_sha, song, lyrics):
    old_root = server.build
    base = f"http://127.0.0.1:{server.server_port}{BASE}"
    _, old = edition(old_root, song)
    name = old["song"]["title"]
    catalog_hash, new = edition(new_root, song)
    assert old["contentHash"] != new["contentHash"]
    assert (old["lyricsUrl"] != new["lyricsUrl"]) == lyrics
    assert read(new_root, "version.json")["commit"] == expected_sha[:12]
    report("builds", song=song, before=read(old_root, "version.json")["commit"], after=expected_sha[:12],
           edge=browser.version, beforeHash=old["contentHash"], afterHash=new["contentHash"])
    start, clip_id, records = fixture(old_root, old)
    context = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True,
                                  service_workers="allow", accept_downloads=True)
    errors = []
    page = context.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(14500)
    page.add_init_script("""{
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        this.muted = true; window.player = this
        return play.call(this)
      }
    }""")
    loc = page.locator

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def backup(label):
        with page.expect_download() as download:
            button(label).click()
        return json.loads(download.value.path().read_text("utf-8-sig"))

    def check_clip(milliseconds):
        quote = loc(".explain-lyric-quote").first
        assert quote.get_attribute("data-selected-occurrence-id") == clip_id
        quote.locator(".explain-quote-audition").tap()
        page.wait_for_function("""ms => window.player && !player.paused && !player.seeking &&
          player.currentTime*1000 >= ms+80 && player.currentTime*1000 < ms+680""", arg=milliseconds)
        position = page.evaluate("window.player.currentTime")
        quote.locator(".explain-quote-audition").tap()
        return round(position, 3)

    page.goto(base)
    page.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
    button("下载 " + name).click()
    installed = page.get_by_label("已下载 " + name, exact=True)
    installed.wait_for()
    count = snapshot(page, old_root, old)
    page.evaluate("""rows => {
      for (const [k,v] of Object.entries(rows))
        localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
    }""", records)
    report("installed", oldResources=count, progress="o002", queued="o016", rate=0.8)

    # The shell reads the cached catalog, then refreshes it for the next start.
    blocked = new["lyricsUrl"] if lyrics else new["features"][1]["url"]
    server.unavailable = new_root / unquote(blocked.lstrip("/"))
    server.build = new_root
    page.reload()
    # Await each cache read. An outstanding Promise is truthy even when it will resolve false.
    deadline = monotonic() + 15
    while page.evaluate("""async () => {
        const c = await caches.open('red-repeat-catalog-v1')
        const r = await c.match(new URL('library-runtime/catalog.json', location.href).href)
        return r && (await r.json()).contentHash
    }""") != catalog_hash:
        if monotonic() >= deadline:
            raise AssertionError("New catalog not cached")
        page.wait_for_timeout(100)
    page.reload()
    retry = button("重试更新 " + name)
    retry.wait_for()
    assert server.failed.is_set() and snapshot(page, old_root, old) == count
    context.set_offline(True)
    page.wait_for_function("!navigator.onLine")
    loc(".catalog-continue-link").tap()
    loc(f'.explain-workspace[data-current-topic-id="{old["features"][1]["id"]}"] .feature-markdown').wait_for()
    old_time = check_clip(start + 900)
    report("offline-fallback", blocked="lyrics" if lyrics else "article", clip=clip_id, oldClip=old_time, expectedMs=start + 900)
    loc("main").get_by_role("link", name="返回曲库", exact=True).click()
    retry.wait_for()
    server.unavailable = None
    context.set_offline(False)
    page.wait_for_function("navigator.onLine")
    retry.click()
    installed.wait_for()
    count = snapshot(page, new_root, new)
    report("updated", newResources=count)

    # Export before touching another track or writing a new resume target.
    page.goto(base + "#settings")
    data = backup("导出个人备份 JSON")["payload"]
    assert not data.get("resumeContext") and not data["practiceQueue"]["items"]
    assert not data["timingOverrides"] and data["rates"][0]["value"] == 0.8
    assert data["practice"][0]["value"]["currentOccurrenceId"] == "o002"
    archive = backup("导出保留的 Timing JSON")
    assert archive["invalidCount"] == 0 and len(archive["entries"]) == 1
    item = archive["entries"][0]
    assert item["document"] == records["red-repeat:timing-overrides:v3:" + song]
    report("backups", history=item["source"], activeOverrides=0, queuedForExport=0, resumeExported=False)

    context.set_offline(True)
    page.goto(base)
    page.wait_for_function("!navigator.onLine")
    loc(".practice-queue-toggle").tap()
    entry = loc(".practice-queue-entry")
    entry.get_by_text("版本或歌词已变化", exact=True).wait_for()
    assert not entry.locator("a").count()
    assert page.evaluate("key=>JSON.parse(localStorage.getItem(key))", QUEUE) == records[QUEUE]
    loc(".catalog-continue-link").tap()
    loc(".practice-workspace[data-current-occurrence-id=o002]").wait_for()
    page.get_by_text("最近位置与当前完整 Song Edition 不兼容", exact=False).wait_for()
    assert loc('.practice-speed-button[aria-pressed=true]').inner_text() == "0.80x"
    assert not page.evaluate("Boolean(window.player && !player.paused)")
    button("讲解").click()
    picker = loc(".explain-topic-select select")
    picker.select_option(index=1)
    loc(f'.explain-workspace[data-current-topic-id="{new["features"][1]["id"]}"] .feature-markdown').wait_for()
    new_time = check_clip(start)
    assert new_time < old_time
    assert not page.evaluate("navigator.onLine") and snapshot(page, new_root, new) == count
    assert not errors, errors
    report("new-offline", staleQueueKept=True, safeResume="o002", rate=0.8,
           newClip=new_time, expectedMs=start, pageErrors=errors)
    context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sha")
    parser.add_argument("--old", type=Path, required=True)
    parser.add_argument("--current", type=Path, default=Path("dist"), help="Compiled build to update to")
    parser.add_argument("--lyrics", action="store_true", help="Block new lyrics for each corrected song")
    args = parser.parse_args()
    current = args.current.resolve(strict=True)
    previous = args.old.resolve(strict=True)
    for root in (previous, current):
        assert (root / "sw.js").is_file() and (root / "version.json").is_file()
    changed = compare_editions(previous, current, args.lyrics)
    with ThreadingHTTPServer(("127.0.0.1", 0), BuildHandler) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="msedge")
                try:
                    for song in (changed if args.lyrics else [ARTICLE_SONG]):
                        server.build = previous
                        server.unavailable = None
                        server.failed = threading.Event()
                        exercise(browser, server, current, args.sha, song, args.lyrics)
                finally:
                    browser.close()
        finally:
            server.shutdown()
            worker.join()


if __name__ == "__main__":
    main()
