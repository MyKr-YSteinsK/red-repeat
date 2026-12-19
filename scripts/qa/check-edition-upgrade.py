"""Check an article or lyric update on loopback, with an isolated Edge profile.

Use the same base for both builds, e.g. --old docs/delete/RED-Plan-110/base.
Pass --lyrics for an in-place correction. Only compiled files are served.
"""

import argparse
import re
from pathlib import Path
from urllib.parse import unquote

from playwright.sync_api import sync_playwright
from upgrade_support import (
    ARTICLE_SONG,
    backups,
    edition,
    fixture,
    new_page,
    preview,
    read,
    report,
    resume_old_quote,
    resume_updated,
    seed,
    snapshot,
    wait_catalog,
)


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
        cleaned = re.sub(
            r"\[[^\]\n]+\]\(https?://[^\s()]+\)|https?://[^\s）)]+|\[\[segment:[^\]]+\]\]",
            "",
            "\n".join(texts),
        )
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
    report("comparison", changed=changed, unchanged=len(before) - len(changed), identicalFiles=preserved)
    return changed


def exercise(browser, server, new_root, expected_sha, song, lyrics):
    old_root = server.build
    base = server.base
    _, old = edition(old_root, song)
    name = old["song"]["title"]
    catalog_hash, new = edition(new_root, song)
    assert old["contentHash"] != new["contentHash"]
    assert (old["lyricsUrl"] != new["lyricsUrl"]) == lyrics
    assert read(new_root, "version.json")["commit"] == expected_sha[:12]
    report(
        "builds",
        song=song,
        before=read(old_root, "version.json")["commit"],
        after=expected_sha[:12],
        edge=browser.version,
        beforeHash=old["contentHash"],
        afterHash=new["contentHash"],
    )
    start, clip_id, records = fixture(old_root, old)
    context = browser.new_context(
        viewport={"width": 393, "height": 852}, has_touch=True, service_workers="allow", accept_downloads=True
    )
    errors = []
    page = new_page(context, errors)
    loc = page.locator

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    page.goto(base)
    page.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
    button("下载 " + name).click()
    installed = page.get_by_label("已下载 " + name, exact=True)
    installed.wait_for()
    count = snapshot(page, old_root, old)
    seed(page, records)
    report("installed", oldResources=count, progress="o002", queued="o016", rate=0.8)

    # The shell reads the cached catalog, then refreshes it for the next start.
    blocked = new["lyricsUrl"] if lyrics else new["features"][1]["url"]
    server.unavailable = new_root / unquote(blocked.lstrip("/"))
    server.build = new_root
    page.reload()
    wait_catalog(page, catalog_hash)
    page.reload()
    retry = button("重试更新 " + name)
    retry.wait_for()
    assert server.failed.is_set() and snapshot(page, old_root, old) == count
    context.set_offline(True)
    page.wait_for_function("!navigator.onLine")
    old_time = resume_old_quote(page, old, clip_id, start)
    report(
        "offline-fallback",
        blocked="lyrics" if lyrics else "article",
        clip=clip_id,
        oldClip=old_time,
        expectedMs=start + 900,
    )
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
    backups(page, song, records)
    context.set_offline(True)
    page.goto(base)
    page.wait_for_function("!navigator.onLine")
    new_time = resume_updated(page, new, records, clip_id, start)
    assert new_time < old_time
    assert not page.evaluate("navigator.onLine") and snapshot(page, new_root, new) == count
    assert not errors, errors
    report(
        "new-offline",
        staleQueueKept=True,
        safeResume="o002",
        rate=0.8,
        newClip=new_time,
        expectedMs=start,
        pageErrors=errors,
    )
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
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        try:
            for song in changed if args.lyrics else [ARTICLE_SONG]:
                with preview(previous) as server:
                    exercise(browser, server, current, args.sha, song, args.lyrics)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
