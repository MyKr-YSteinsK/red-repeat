"""Local-only service worker previews and synthetic personal records for upgrade checks."""

import json
import re
import threading
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from time import monotonic
from urllib.parse import unquote, urljoin, urlsplit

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
        if self.server.offline:
            self.send_error(503)
            return
        if path == "/observe.html":
            # Same origin, outside the app's worker scope. It can observe activation
            # after all controlled pages close, without keeping the old worker alive.
            body = b"<!doctype html><title>Upgrade observer</title>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return BytesIO(body)
        if not path.startswith(BASE) or "\\" in path or ":" in path:
            self.send_error(404)
            return
        name = path[len(BASE) :] or "index.html"
        target = (root / name).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            self.send_error(404)
            return
        if target == self.server.unavailable:
            self.server.failed.set()
            # A status test can hold this one response while it observes the in-flight install.
            self.server.respond.wait(timeout=20)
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


@contextmanager
def preview(previous):
    with ThreadingHTTPServer(("127.0.0.1", 0), BuildHandler) as server:
        server.build = previous
        server.unavailable = None
        server.failed = threading.Event()
        server.respond = threading.Event()
        server.respond.set()
        server.offline = False
        server.base = f"http://127.0.0.1:{server.server_port}{BASE}"
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield server
        finally:
            server.shutdown()
            worker.join()


class Shell:
    def __init__(self, root, sha):
        self.root = root.resolve(strict=True)
        meta = read(root, "version.json")
        assert meta["commit"] == sha[:12], meta["commit"]
        self.identity = [meta["version"], meta["commit"]]
        assert (root / "sw.js").is_file()
        self.script = re.search(
            r'src="/red-repeat/(assets/index-[^"]+\.js)"', (root / "index.html").read_text("utf8")
        )[1]
        assert self.script in (root / "sw.js").read_text("utf8")


def identity(page, server, build):
    page.goto(server.base + "#settings")
    headings = page.locator(".settings-installed-build dd")
    headings.first.wait_for()
    assert headings.all_text_contents() == build.identity, headings.all_text_contents()


def observe(monitor, server):
    monitor.goto(urljoin(server.base, "/observe.html"))
    return monitor.evaluate(
        """async scope=>{
      if(navigator.serviceWorker.controller) throw Error('observer must not be controlled')
      window.reg=await navigator.serviceWorker.getRegistration(scope)
      window.first=reg.active
      window.changes=[]
      reg.addEventListener('updatefound',()=>{
        const worker=reg.installing
        const log=[worker.state]
        changes.push(log)
        worker.addEventListener('statechange',()=>log.push(worker.state))
      })
      return [reg.scope,first.state,!!reg.waiting]
    }""",
        server.base,
    )


def check_active(page, monitor):
    assert page.evaluate("window.held && held===navigator.serviceWorker.controller && !window.swaps")
    assert monitor.evaluate("reg.active===first && first.state==='activated'")


def hold_controller(page):
    page.evaluate("""()=>{
      window.held=navigator.serviceWorker.controller
      window.swaps=0
      navigator.serviceWorker.addEventListener('controllerchange',()=>++window.swaps)
    }""")


def fixture(root, old):
    song = old["song"]["songId"]
    practice = read(root, old["practiceUrl"])
    occ = read(root, old["timelineUrl"])["occurrences"]
    units = {id_: u["id"] for u in practice["units"] for id_ in u["occurrenceIds"]}
    identity = {
        "songId": song,
        "editionContentHash": old["contentHash"],
        "audioSourceHash": old["audio"]["sourceHash"],
        "timelineUrl": old["timelineUrl"],
    }
    queued = next(o for o in occ if o["id"] == "o016")
    q = dict(
        **identity,
        practiceUnitId=units[queued["id"]],
        occurrenceId=queued["id"],
        segmentId=queued["segmentId"],
        addedAt=1001,
    )
    q["id"] = "|".join(
        [q[k] for k in ("songId", "editionContentHash", "audioSourceHash", "timelineUrl", "occurrenceId")]
    )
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
    return (
        start,
        clip["id"],
        {
            "red-repeat:timing-overrides:v3:" + song: timing,
            RESUME: dict(
                **identity,
                schemaVersion=1,
                mode="explain",
                featureId=old["features"][1]["id"],
                updatedAt=2000,
            ),
            QUEUE: {"schemaVersion": 1, "items": [q]},
            "red-repeat:practice:" + song: {
                "schemaVersion": 1,
                "practiceUnitId": units["o002"],
                "currentOccurrenceId": "o002",
                "updatedAt": 1000,
                "coveredUntilByUnit": {units["o002"]: "o002"},
            },
            "red-repeat:practice-rate:v1:" + song: "0.8",
        },
    )


def snapshot(page, root, build):
    result = page.evaluate(
        """async ([key,id,lyrics]) => {
      const c = await caches.open(key)
      const m = await (await c.match('/.red-repeat/song-downloads/'+id+'.json')).json()
      const ready = await Promise.all(m.urls.map(async u => (await c.match(u))?.ok))
      const url = m.urls.find(u => u.endsWith(lyrics))
      const cached = url && await (await c.match(url)).json()
      return [m.contentHash, m.urls.length, ready.every(Boolean), cached]
    }""",
        [CACHE, build["song"]["songId"], build["lyricsUrl"]],
    )
    assert result.pop() == read(root, build["lyricsUrl"]), "offline lyric mismatch"
    assert result[0] == build["contentHash"] and result[1] > len(build["features"]) and result[2], result
    return result[1]


def report(stage, **values):
    print(stage, json.dumps(values, ensure_ascii=False), flush=True)


def new_page(context, errors):
    page = context.new_page()

    def on_error(error):
        errors.append(str(error))
        report(
            "page-error",
            location=urlsplit(page.url).fragment[:40],
            message=str(error),
            stack=error.stack[:500] if error.stack else None,
        )

    page.on("pageerror", on_error)
    page.set_default_timeout(14500)
    page.add_init_script("""{
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        this.muted = true; window.player = this
        return play.call(this)
      }
    }""")
    return page


def seed(page, records):
    page.evaluate(
        """rows => {
      for (const [k,v] of Object.entries(rows))
        localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
    }""",
        records,
    )


def wait_catalog(page, catalog_hash):
    # Await each cache read. An outstanding Promise is truthy even when it will resolve false.
    deadline = monotonic() + 15
    while (
        page.evaluate("""async () => {
        const c = await caches.open('red-repeat-catalog-v1')
        const r = await c.match(new URL('library-runtime/catalog.json', location.href).href)
        return r && (await r.json()).contentHash
    }""")
        != catalog_hash
    ):
        if monotonic() >= deadline:
            raise AssertionError("New catalog not cached")
        page.wait_for_timeout(100)


def check_clip(page, clip_id, milliseconds, *, play=True):
    quote = page.locator(".explain-lyric-quote").first
    assert quote.get_attribute("data-selected-occurrence-id") == clip_id
    if not play:
        return None
    quote.locator(".explain-quote-audition").tap()
    page.wait_for_function(
        """ms => window.player && !player.paused && !player.seeking &&
      player.currentTime*1000 >= ms+80 && player.currentTime*1000 < ms+680""",
        arg=milliseconds,
    )
    position = page.evaluate("window.player.currentTime")
    quote.locator(".explain-quote-audition").tap()
    return round(position, 3)


def resume_old_quote(page, old, clip_id, start, *, play=True):
    loc = page.locator
    loc(".catalog-continue-link").tap()
    loc(
        f'.explain-workspace[data-current-topic-id="{old["features"][1]["id"]}"] .feature-markdown'
    ).wait_for()
    return check_clip(page, clip_id, start + 900, play=play)


def backups(page, song, records):
    def backup(label):
        with page.expect_download() as download:
            page.get_by_role("button", name=label, exact=True).click()
        return json.loads(download.value.path().read_text("utf-8-sig"))

    data = backup("导出个人备份 JSON")["payload"]
    assert not data.get("resumeContext") and not data["practiceQueue"]["items"]
    assert not data["timingOverrides"] and data["rates"][0]["value"] == 0.8
    assert data["practice"][0]["value"]["currentOccurrenceId"] == "o002"
    archive = backup("导出保留的 Timing JSON")
    assert archive["invalidCount"] == 0 and len(archive["entries"]) == 1
    item = archive["entries"][0]
    assert item["document"] == records["red-repeat:timing-overrides:v3:" + song]
    report("backups", history=item["source"], activeOverrides=0, queuedForExport=0, resumeExported=False)

    return item["source"]


def resume_updated(page, new, records, clip_id, start, *, play=True):
    loc = page.locator
    loc(".practice-queue-toggle").tap()
    entry = loc(".practice-queue-entry")
    entry.get_by_text("版本或歌词已变化", exact=True).wait_for()
    assert not entry.locator("a").count()
    assert page.evaluate("key=>JSON.parse(localStorage.getItem(key))", QUEUE) == records[QUEUE]
    loc(".catalog-continue-link").tap()
    loc(".practice-workspace[data-current-occurrence-id=o002]").wait_for()
    page.get_by_text("最近位置与当前完整 Song Edition 不兼容", exact=False).wait_for()
    assert loc(".practice-speed-button[aria-pressed=true]").inner_text() == "0.80x"
    assert not page.evaluate("Boolean(window.player && !player.paused)")
    page.get_by_role("button", name="讲解", exact=True).click()
    picker = loc(".explain-topic-select select")
    picker.select_option(index=1)
    loc(
        f'.explain-workspace[data-current-topic-id="{new["features"][1]["id"]}"] .feature-markdown'
    ).wait_for()
    return check_clip(page, clip_id, start, play=play)
