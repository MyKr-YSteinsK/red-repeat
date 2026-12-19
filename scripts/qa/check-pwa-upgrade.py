"""Exercise two real PWA builds on one loopback origin with isolated, synthetic state.

Both builds must target /red-repeat/. The old catalog must predate the four
additions and the six article revisions. No real user profile or production URL.
"""

import argparse
import hashlib
import re
from pathlib import Path
from time import monotonic
from urllib.parse import unquote, urljoin

from playwright.sync_api import sync_playwright
from upgrade_support import (
    ARTICLE_SONG,
    BASE,
    CACHE,
    backups,
    fixture,
    new_page,
    preview,
    read,
    report,
    resume_old_quote,
    resume_updated,
    seed,
    wait_catalog,
)


class Build:
    def __init__(self, root, sha):
        self.root = root.resolve(strict=True)
        meta = read(root, "version.json")
        assert meta["commit"] == sha[:12], meta["commit"]
        self.identity = [meta["version"], meta["commit"]]
        self.catalog = read(root, "library-runtime/catalog.json")
        self.cards = {card["songId"]: card for card in self.catalog["editions"]}
        self.tracks = {key: read(root, card["editionUrl"]) for key, card in self.cards.items()}
        assert (root / "sw.js").is_file()
        self.script = re.search(
            r'src="/red-repeat/(assets/index-[^"]+\.js)"', (root / "index.html").read_text("utf8")
        )[1]
        assert self.script in (root / "sw.js").read_text("utf8")
        self.assets = {}
        for key in self.tracks:
            files = (root / "library-runtime" / "songs" / key).rglob("*")
            self.assets[key] = {
                BASE + file.relative_to(root).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
                for file in files
                if file.is_file()
            }


def compare(old, new):
    assert len(old.cards) == 6 and len(new.cards) == 10 and old.cards.keys() < new.cards.keys()
    assert old.script != new.script
    for key, track in old.tracks.items():
        current = new.tracks[key]
        assert track["contentHash"] != current["contentHash"]
        assert dict(track, features=current["features"], contentHash=current["contentHash"]) == current, key
        assert dict(old.cards[key], editionUrl=new.cards[key]["editionUrl"]) == new.cards[key], key
        for path in old.assets[key].keys() & new.assets[key].keys():
            assert old.assets[key][path] == new.assets[key][path], path
    report(
        "builds",
        before=old.identity,
        after=new.identity,
        oldCatalog=old.catalog["contentHash"],
        newCatalog=new.catalog["contentHash"],
        added=sorted(new.cards.keys() - old.cards.keys()),
    )


def catalog(page, build):
    page.wait_for_function("n=>document.querySelectorAll('.catalog-entry').length===n", arg=len(build.cards))
    assert page.locator(".catalog-entry").evaluate_all("rows=>rows.map(r=>r.dataset.songId)") == list(
        build.cards
    )


def install(page, build, keys):
    for key in keys:
        title = build.cards[key]["title"]
        page.get_by_role("button", name="下载 " + title, exact=True).click()
        page.get_by_label("已下载 " + title, exact=True).wait_for(timeout=30000)


def snapshots(page, expected):
    """Wait for manifest-last updates and check each actual response against compiled bytes."""
    hashes = {song: build.tracks[song]["contentHash"] for song, build in expected.items()}
    deadline = monotonic() + 35
    while True:
        manifests = page.evaluate(
            """async ([name,ids])=>{
          const cache=await caches.open(name)
          return Promise.all(ids.map(async id=>{
            const r=await cache.match('/.red-repeat/song-downloads/'+id+'.json')
            return r && await r.json()
          }))
        }""",
            [CACHE, list(hashes)],
        )
        got = {m["songId"]: m["contentHash"] for m in manifests if m}
        if got == hashes:
            break
        assert monotonic() < deadline, [key for key in hashes if hashes[key] != got.get(key)]
        page.wait_for_timeout(100)
    counts = {}
    for m in manifests:
        key = m["songId"]
        build = expected[key]
        assert m["schemaVersion"] == 2 and m["catalogEdition"] == build.cards[key]
        data = page.evaluate(
            """async ([name,urls])=>{
          const c=await caches.open(name)
          const results=[]
          for(const u of urls){
            const r=await c.match(u)
            if(!r || r.status!==200 || new URL(u,location.href).origin!==location.origin) throw Error(u)
            const digest=await crypto.subtle.digest('SHA-256',await r.arrayBuffer())
            const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
            results.push([decodeURIComponent(new URL(u,location.href).pathname),hex])
          }
          return results
        }""",
            [CACHE, m["urls"]],
        )
        assert len(data) == len(build.assets[key]) and dict(data) == build.assets[key], key
        counts[key] = len(data)
    return counts


def network(context, server, offline):
    # Even a worker not affected by Playwright offline mode cannot read the server.
    server.offline = offline
    if server.cache_only:
        return
    context.set_offline(offline)
    for page in context.pages:
        if page.url.startswith(server.base):
            page.wait_for_function("value=>navigator.onLine!==value", arg=offline)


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


def handover(context, server, old, new, records, clip_id, start, errors):
    player = new_page(context, errors)
    player.goto(server.base)
    catalog(player, old)
    player.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
    install(player, old, old.cards)
    wait_catalog(player, old.catalog["contentHash"])
    initial = dict.fromkeys(old.cards, old)
    counts = snapshots(player, initial)
    seed(player, records)
    player.reload()
    catalog(player, old)
    player.locator(".catalog-continue-link").wait_for()
    report("old-install", resources=counts, total=sum(counts.values()))

    settings = new_page(context, errors)
    identity(settings, server, old)
    monitor = new_page(context, errors)
    assert observe(monitor, server) == [server.base, "activated", False]
    for tab in [settings, player]:
        tab.evaluate("""()=>{
          window.held=navigator.serviceWorker.controller
          window.swaps=0
          navigator.serviceWorker.addEventListener('controllerchange',()=>++window.swaps)
        }""")
    update = settings.get_by_role("button", name=re.compile("^(检查更新|重试检查)$"))
    update.wait_for()
    server.unavailable = new.root / new.script
    server.build = new.root
    update.click()
    monitor.wait_for_function(
        "changes.some(c=>c.includes('redundant')) && !reg.installing && !reg.waiting", timeout=35000
    )
    assert server.failed.is_set()
    check_active(settings, monitor)
    check_active(player, monitor)
    status = settings.locator(".settings-update-status").inner_text()
    assert "已准备" not in status
    network(context, server, True)
    assert snapshots(player, initial) == counts
    player.bring_to_front()
    old_play = resume_old_quote(player, old.tracks[ARTICLE_SONG], clip_id, start, play=not server.cache_only)
    assert server.cache_only or not player.evaluate("navigator.onLine")
    report("broken-install", blocked=new.script, control="old", status=status, offlineQuote=old_play)

    server.unavailable = None
    server.failed.clear()
    network(context, server, False)
    settings.bring_to_front()
    update.click()
    monitor.wait_for_function("reg.waiting?.state==='installed' && !reg.installing", timeout=45000)
    assert monitor.evaluate("()=>{window.next=reg.waiting;return next!==first}")
    settings.locator(".settings-update-panel[data-status=ready-next-launch]").wait_for()
    ready = settings.locator(".settings-update-status").inner_text()
    assert new.identity[0] in ready and "下次" in ready
    check_active(settings, monitor)
    check_active(player, monitor)
    assert settings.locator(".settings-installed-build dd").all_text_contents() == old.identity
    settings.close()
    player.bring_to_front()
    network(context, server, True)
    if not server.cache_only:
        player.locator(".explain-lyric-quote").first.locator(".explain-quote-audition").tap()
        player.wait_for_function("window.player && !player.paused && !player.seeking && player.currentTime>2")
    check_active(player, monitor)
    assert monitor.evaluate("reg.waiting===next && next.state==='installed'")
    report("waiting", status=ready, oldReaderPlaying=old_play is not None, oldClientsAfterClosingSettings=1)
    player.close()
    monitor.wait_for_function(
        "reg.active===next && next.state==='activated' && !reg.waiting && first.state==='redundant'",
        timeout=35000,
    )
    changes = monitor.evaluate("changes")
    assert len(changes) >= 2 and changes[-1][-1] == "activated", changes
    report("takeover", workers=changes)
    monitor.close()
    return counts


def reopen(context, server, old, new, counts, clip_id, start, errors):
    page = new_page(context, errors)
    response = page.goto(server.base)
    assert response.ok and response.from_service_worker and server.offline
    page.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
    catalog(page, old)
    identity(page, server, new)
    page.goto(server.base)
    catalog(page, old)
    assert snapshots(page, dict.fromkeys(old.cards, old)) == counts
    performance = resume_old_quote(page, old.tracks[ARTICLE_SONG], clip_id, start, play=not server.cache_only)
    report(
        "new-shell-offline",
        identity=new.identity,
        catalog=len(counts),
        resources=sum(counts.values()),
        fromServiceWorker=response.from_service_worker,
        offlineQuote=performance,
    )
    return page


def replace_catalog(context, server, page, old, new, records, start, clip_id):
    blocked = new.tracks[ARTICLE_SONG]["features"][1]["url"]
    server.unavailable = new.root / unquote(blocked.lstrip("/"))
    network(context, server, False)
    page.goto(server.base)
    wait_catalog(page, new.catalog["contentHash"])
    # The worker can finish refreshing the catalog before the foreground
    # document has verified the six prior snapshots. Let that read finish
    # before navigating away from the stale list.
    page.wait_for_function("n=>document.querySelectorAll('.catalog-entry').length>=n", arg=len(old.cards))
    if page.locator(".catalog-entry").count() == len(old.cards):
        for card in old.cards.values():
            page.get_by_label("已下载 " + card["title"], exact=True).wait_for()
        page.reload()
    catalog(page, new)
    retry = page.get_by_role("button", name="重试更新 " + new.cards[ARTICLE_SONG]["title"], exact=True)
    retry.wait_for(timeout=35000)
    assert server.failed.is_set()
    expected = dict.fromkeys(old.cards, new)
    expected[ARTICLE_SONG] = old
    mixed = snapshots(page, expected)
    network(context, server, True)
    previous = resume_old_quote(page, old.tracks[ARTICLE_SONG], clip_id, start, play=not server.cache_only)
    report(
        "broken-article",
        blocked=ARTICLE_SONG,
        updated=len(mixed) - 1,
        previousResources=mixed[ARTICLE_SONG],
        oldClip=previous,
    )
    # Returning to the list starts a new automatic refresh. Keep the
    # failure in place until *that* request settles before trying manually.
    server.failed.clear()
    network(context, server, False)
    page.locator("main").get_by_role("link", name="返回曲库", exact=True).tap()
    deadline = monotonic() + 20
    while not server.failed.is_set():
        assert monotonic() < deadline, "no second article request"
        page.wait_for_timeout(100)
    retry.wait_for()
    server.unavailable = None
    retry.click()
    expected[ARTICLE_SONG] = new
    updated = snapshots(page, expected)
    install(page, new, sorted(new.cards.keys() - old.cards.keys()))
    complete = snapshots(page, dict.fromkeys(new.cards, new))
    report(
        "new-install",
        retriedResources=updated[ARTICLE_SONG],
        resources=complete,
        total=sum(complete.values()),
    )
    identity(page, server, new)
    backups(page, ARTICLE_SONG, records)
    # A download can keep the browser's networkidle condition pending even
    # after both exports have been read. Check the actual UI before leaving.
    page.locator('.settings-update-panel:not([data-status="checking"])').wait_for()
    wait_catalog(page, new.catalog["contentHash"])
    return previous, complete


def verify_ranges(page, build):
    for key, ed in build.tracks.items():
        name = ed["audio"]["url"].lstrip("/")
        expected = (build.root / name).read_bytes()
        result = page.evaluate(
            """async path=>{
          const r=await fetch(new URL(path,location.href),{headers:{Range:'bytes=256-319'}})
          const bytes=new Uint8Array(await r.arrayBuffer())
          return [r.status,r.headers.get('Content-Range'),bytes.length,Array.from(bytes.slice(0,64))]
        }""",
            name,
        )
        assert result == [206, f"bytes 256-319/{len(expected)}", 64, list(expected[256:320])], (
            key,
            result[:3],
        )
    return len(build.tracks)


def cold_offline(context, server, old_play, complete, new, records, start, clip_id, errors):
    page = new_page(context, errors)
    response = page.goto(server.base)
    assert response.ok and response.from_service_worker and server.offline
    page.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
    assert server.cache_only or not page.evaluate("navigator.onLine")
    catalog(page, new)
    assert snapshots(page, dict.fromkeys(new.cards, new)) == complete
    updated_play = resume_updated(
        page, new.tracks[ARTICLE_SONG], records, clip_id, start, play=not server.cache_only
    )
    if not server.cache_only:
        assert updated_play < old_play
    report(
        "new-personal",
        staleQueuePreserved=True,
        safeResume="o002",
        rate=0.8,
        previousMs=start + 900,
        currentMs=start,
        actualClip=updated_play,
    )
    page.locator("main").get_by_role("link", name="返回曲库", exact=True).tap()
    page.locator('.catalog-section[data-list="queue"] .catalog-view-switch button').first.tap()
    catalog(page, new)
    page.get_by_role("checkbox", name="仅显示离线可用").check()
    catalog(page, new)
    ranges = verify_ranges(page, new)
    if server.cache_only:
        report(
            "server-blocked",
            resources=sum(complete.values()),
            range206=ranges,
            actualPlays=None,
            fromServiceWorker=response.from_service_worker,
            pageErrors=errors,
        )
        return
    plays = 0
    for key, ed in new.tracks.items():
        page.locator(f'[data-song-id="{key}"] .catalog-entry-link').tap()
        first = page.locator(".practice-original").first
        first.tap()
        page.wait_for_function(
            """path=>window.player && !player.paused && !player.error &&
          player.readyState>=2 && !player.seeking && player.currentSrc.endsWith(path)""",
            arg=ed["audio"]["url"],
        )
        position = page.evaluate("player.currentTime")
        page.wait_for_function("start=>!player.paused && player.currentTime>start+.10", arg=position)
        plays += 1
        page.locator("main").get_by_role("link", name="返回曲库", exact=True).tap()
        catalog(page, new)
        assert page.evaluate("!navigator.onLine && player.paused")
    report(
        "ten-offline",
        resources=sum(complete.values()),
        range206=ranges,
        actualPlays=plays,
        fromServiceWorker=response.from_service_worker,
        pageErrors=errors,
    )


def run(browser, old, new, server):
    context = browser.new_context(
        viewport={"width": 393, "height": 852},
        is_mobile=True,
        has_touch=True,
        service_workers="allow",
        accept_downloads=True,
    )
    errors = []
    try:
        start, clip_id, records = fixture(old.root, old.tracks[ARTICLE_SONG])
        counts = handover(context, server, old, new, records, clip_id, start, errors)
        page = reopen(context, server, old, new, counts, clip_id, start, errors)
        old_play, complete = replace_catalog(context, server, page, old, new, records, start, clip_id)
        network(context, server, True)
        page.close()
        cold_offline(context, server, old_play, complete, new, records, start, clip_id, errors)
        for client in context.pages:
            client.close()
        assert not errors, errors
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sha")
    parser.add_argument("--old", type=Path, required=True)
    parser.add_argument("--old-sha", required=True)
    parser.add_argument("--current", type=Path, default=Path("dist"))
    parser.add_argument("--engine", choices=("edge", "webkit", "both"), default="edge")
    parser.add_argument(
        "--cache-only",
        action="store_true",
        help="Windows WebKit fallback: deny requests at the server and verify worker reads, no native audio",
    )
    args = parser.parse_args()
    if args.cache_only and args.engine != "webkit":
        parser.error("--cache-only requires --engine webkit")
    old, new = Build(args.old, args.old_sha), Build(args.current, args.sha)
    compare(old, new)
    with sync_playwright() as pw:
        for engine, launcher, kw in (("edge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            if args.engine not in ("both", engine):
                continue
            with preview(old.root) as server:
                server.cache_only = args.cache_only
                browser = launcher.launch(**kw)
                try:
                    report("start", engine=engine, version=browser.version, cacheOnly=args.cache_only)
                    run(browser, old, new, server)
                finally:
                    browser.close()


if __name__ == "__main__":
    main()
