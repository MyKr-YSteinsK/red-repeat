"""Local production preview only. Edge uses an ephemeral Playwright profile and an empty context."""
import json
import sys
from playwright.sync_api import sync_playwright

base = "http://127.0.0.1:4299/red-repeat/"
song_id = "night-dancer-imase"
name = "NIGHT DANCER"


def report(stage, evidence):
    print(stage, json.dumps(evidence, ensure_ascii=False), flush=True)


if len(sys.argv) < 2 or sys.argv[2:] not in ([], ["--dark"]):
    raise SystemExit("Usage: check-offline.py EXPECTED_BUILD_SHA [--dark]")
scheme = "dark" if "--dark" in sys.argv[2:] else "light"

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True,
                              service_workers="allow", color_scheme=scheme)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(e.message))
    page.set_default_timeout(14000)
    page.add_init_script("""
      const play = HTMLMediaElement.prototype.play
      window.probe = {media:new Set(), player:null}
      HTMLMediaElement.prototype.play = function() {
        this.muted = true
        window.probe.media.add(this)
        window.probe.player = this
        return play.call(this)
      }
    """)
    identity = page.request.get(base + "version.json").json()
    report("build", dict(edge=browser.version, version=identity["version"], commit=identity["commit"], builtAt=identity["builtAt"]))
    assert identity["commit"] == sys.argv[1][:12]
    page.goto(base)
    page.wait_for_function("navigator.serviceWorker.controller?.state === 'activated'")
    assert page.evaluate("caches.match('/.red-repeat/song-downloads/night-dancer-imase.json').then(r=>!r)")
    installed = page.get_by_label("已下载 " + name, exact=True)
    page.get_by_role("button", name="下载 " + name, exact=True).click()
    installed.wait_for()
    snapshot = page.evaluate("""async id => {
      const cache = await caches.open('red-repeat-song-download-v1')
      const manifest = await (await cache.match('/.red-repeat/song-downloads/'+id+'.json')).json()
      const responses = await Promise.all(manifest.urls.map(u=>cache.match(u)))
      const byPath = path => responses[manifest.urls.findIndex(u=>u.endsWith(path))]
      const edition = await byPath(manifest.catalogEdition.editionUrl).json()
      const audio = await byPath(edition.audio.url).arrayBuffer()
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',audio)),n=>n.toString(16).padStart(2,'0')).join('')
      const timeline = await byPath(edition.timelineUrl).json()
      const times = ['o001', 'o002', 'o016'].map(id=>timeline.occurrences.find(o=>o.id===id).startMs / 1000)
      return {name:manifest.songId,schema:manifest.schemaVersion,resources:manifest.urls.length,
        found:responses.filter(r=>r?.ok).length,editionMatches:manifest.contentHash===edition.contentHash,
        audioBytes:audio.byteLength,audioMatches:edition.audio.runtimeHash===hash,
        topic:edition.features.find(f=>f.id.startsWith('02-')).id,times}
    }""", song_id)
    report("snapshot", snapshot)
    assert snapshot["name"] == song_id and snapshot["schema"] == 2
    assert snapshot["audioMatches"] and snapshot["editionMatches"] and snapshot["found"] == snapshot["resources"]

    # No edition was opened online. The app shell and song are both required after this reload.
    ctx.set_offline(True)
    media = []
    def record_audio(response):
        if response.url.endswith('.m4a'):
            media.append(dict(status=response.status,worker=response.from_service_worker,
                              contentRange=response.headers.get("content-range")))
    page.on("response", record_audio)
    page.wait_for_function("!navigator.onLine")
    navigation = page.reload()
    assert navigation.ok and navigation.from_service_worker
    installed.wait_for()
    if scheme == "dark":
        paper = page.evaluate("getComputedStyle(document.body).backgroundColor")
        assert page.evaluate("matchMedia('(prefers-color-scheme: dark)').matches")
        page.emulate_media(color_scheme="light")
        assert page.evaluate("getComputedStyle(document.body).backgroundColor") != paper
        page.emulate_media(color_scheme="dark")
        assert page.evaluate("getComputedStyle(document.body).backgroundColor") == paper
        report("restoredDark", paper)
    report("offline", page.evaluate("""async () => ({
      online:navigator.onLine, worker:navigator.serviceWorker.controller?.scriptURL,
      scope:(await navigator.serviceWorker.ready).scope, entries:document.querySelectorAll('.catalog-entry').length
    })"""))
    assert not page.evaluate("navigator.onLine")
    query = page.locator("input[type=search]")
    query.fill(name)
    query.press("Enter")
    offline_filter = page.get_by_role("checkbox", name="仅显示离线可用")
    offline_filter.check()
    card = page.get_by_role("link", name="打开 " + name, exact=True)
    assert page.locator(".catalog-entry").count() == 1
    before = card.bounding_box()["y"]
    card.click()

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def verify_audio(mode, target):
        page.wait_for_function("""target => {
          const el=window.probe.player
          return el && !el.paused && !el.seeking && !el.error && Math.abs(el.currentTime-target)<1.2
        }""", arg=target)
        start = page.evaluate("window.probe.player.currentTime")
        page.wait_for_function("t=>!window.probe.player.paused && window.probe.player.currentTime>t+0.25",arg=start)
        state = page.evaluate("""() => ({
          seconds:window.probe.player.currentTime, count:window.probe.media.size,
          src:window.probe.player.currentSrc.split(':')[0], online:navigator.onLine,
          overflow:document.documentElement.scrollWidth-innerWidth
        })""")
        report(mode, dict(target=target, start=start, **state))
        assert state["count"] == 1 and not state["online"] and state["overflow"] <= 0

    page.locator(".practice-original").first.click()
    verify_audio("practice",snapshot["times"][0])
    button("暂停").click()
    page.wait_for_function("window.probe.player.paused")
    button("全曲").click()
    page.locator('[data-occurrence-id="o002"] .full-song-original').click()
    verify_audio("full",snapshot["times"][1])
    button("暂停").click()
    page.wait_for_function("window.probe.player.paused")
    button("讲解").click()
    page.get_by_role("combobox", name="选择讲解主题").select_option(snapshot["topic"])
    quote = page.locator(".explain-lyric-quote").first
    quote.get_by_role("combobox").select_option("o016")
    quote.get_by_role("button",name="试听这句",exact=True).click()
    verify_audio("explain",snapshot["times"][2])
    page.locator("main").get_by_role("link", name="返回曲库", exact=True).click()
    installed.wait_for()
    page.wait_for_function("window.probe.player.paused")
    page.wait_for_function("document.querySelectorAll('.catalog-entry').length===1")
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    delta = card.bounding_box()["y"] - before
    report("return", dict(query=query.input_value(),offlineOnly=offline_filter.is_checked(),deltaY=delta,
                          paused=page.evaluate("window.probe.player.paused"), errors=errors))
    report("offlineMedia",media)
    assert query.input_value() == name and offline_filter.is_checked()
    assert abs(delta) <= 3 and not errors
    assert any(item["worker"] and item["status"] == 206 for item in media), media
    ctx.set_offline(False)
    ctx.close()
    browser.close()
