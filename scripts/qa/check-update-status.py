"""Verify the update messages of two different same-version builds on one loopback origin."""

import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright
from upgrade_support import (
    Shell,
    check_active,
    hold_controller,
    identity,
    new_page,
    observe,
    preview,
    report,
)

PANEL = ".settings-update-panel"
STATUS = ".settings-update-status"


def verify_panel(page, status, message, button):
    panel = page.locator(f"{PANEL}[data-status={status}]")
    panel.wait_for()
    panel.get_by_text(message, exact=True).wait_for()
    assert panel.get_by_role("button", name=button, exact=True).is_enabled()
    assert panel.locator(STATUS).inner_text() == message
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    return panel


def test_status(context, server, current, other, warm, prefix, output):
    errors = []
    events = []
    page = new_page(context, errors)
    page.add_init_script("""{
      window.historyOfUpdates=[]
      new MutationObserver(() => {
        const state=document.querySelector('.settings-update-panel')?.dataset.status
        if (state && state!==historyOfUpdates.at(-1)) historyOfUpdates.push(state)
      }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-status']})
    }""")
    identity(page, server, current)
    page.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
    latest = "当前已是最新版本"
    verify_panel(page, "up-to-date", latest, "检查更新")
    if warm:
        assert "ready-next-launch" not in page.evaluate("historyOfUpdates")
        page.reload()
        verify_panel(page, "up-to-date", latest, "检查更新")
    monitor = new_page(context, errors)
    assert observe(monitor, server) == [server.base, "activated", False]
    page.bring_to_front()
    hold_controller(page)

    def sample(stage, status, label, action="检查更新"):
        panel = verify_panel(page, status, label, action)
        check_active(page, monitor)
        assert page.locator(".settings-installed-build dd").all_text_contents() == current.identity
        assert not panel.locator("[data-remote-release]").count()
        record = monitor.evaluate("""()=>({
            installing:reg.installing?.state??null, waiting:reg.waiting?.state??null
        })""")
        if stage == "installing":
            assert record == {"installing": "installing", "waiting": None}
        elif stage in ("ready", "ready-after-probe"):
            assert record == {"installing": None, "waiting": "installed"}
        else:
            assert record == {"installing": None, "waiting": None}
        events.append(dict(stage=stage, status=status, message=label, action=action, **record))
        if output and stage in ("initial", "installing", "failed", "ready", "probe-failed"):
            panel.screenshot(path=output / f"{prefix}-{stage}.png")
        return panel

    def fail_probe():
        # Fail only the network identity. The real worker does not cache version.json.
        server.failed.clear()
        server.unavailable = server.build / "version.json"
        # fetchVersionProbe rejects on the response status before reading the
        # body. An abandoned HTTP error body need not emit requestfinished.
        with page.expect_response(lambda r: "/version.json?check=" in r.url) as result:
            page.get_by_role("button", name="检查更新", exact=True).click()
        response = result.value
        assert response.status == 503 and server.failed.is_set()
        server.unavailable = None
        server.failed.clear()
        page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))")

    panel = sample("initial", "up-to-date", latest)
    assert set(page.evaluate("historyOfUpdates")) <= {"checking", "up-to-date"}
    if warm:
        fail_probe()
        panel = sample("probe-failed", "error", "检查失败（当前 App 不受影响）", "重试检查")
    server.respond.clear()
    server.unavailable = other.root / other.script
    server.build = other.root
    try:
        panel.get_by_role("button", name="重试检查" if warm else "检查更新", exact=True).click()
        assert server.failed.wait(30), "did not request the blocked script"
        monitor.wait_for_function("reg.installing?.state==='installing'")
        sample("installing", "installing", "发现同版本的新构建，正在后台准备…")
    finally:
        server.respond.set()
    monitor.wait_for_function(
        "changes.some(c=>c.includes('redundant')) && !reg.installing && !reg.waiting", timeout=35000
    )
    failure = "更新未完成。可重试，当前版本仍可用。"
    sample("failed", "error", failure, "重试检查")
    # The old client was still incorrect after its 15-second background-update timeout.
    page.wait_for_timeout(16000)
    panel = sample("stable", "error", failure, "重试检查")
    assert "ready-next-launch" not in page.evaluate("historyOfUpdates")
    assert panel.locator("[data-update-error]").count() == 1
    server.unavailable = None
    panel.get_by_role("button", name="重试检查", exact=True).click()
    monitor.wait_for_function("reg.waiting?.state==='installed' && !reg.installing", timeout=45000)
    assert monitor.evaluate("()=>{ window.next=reg.waiting; return next!==first }")
    sample("ready", "ready-next-launch", "新构建已准备，下次重新打开后生效")
    fail_probe()
    # Check continuously for a wrong label via the observer and resample
    # one second after a confirmed HTTP error, including delayed plugin hints.
    page.wait_for_timeout(1000)
    sample("ready-after-probe", "ready-next-launch", "新构建已准备，下次重新打开后生效")
    history = page.evaluate("historyOfUpdates")
    assert history[history.index("ready-next-launch") :] == ["ready-next-launch"]
    page.close()
    monitor.wait_for_function(
        "reg.active===next && next.state==='activated' && !reg.waiting && first.state==='redundant'",
        timeout=35000,
    )
    workers = monitor.evaluate("changes")
    assert workers[-1][-1] == "activated", workers
    other_page = new_page(context, errors)
    identity(other_page, server, other)
    assert other_page.evaluate("navigator.serviceWorker.controller?.state==='activated'")
    other_page.locator(".settings-update-panel:not([data-status=checking])").wait_for()
    other_page.close()
    monitor.close()
    assert not errors, errors
    report(prefix, samples=events, history=history, workers=workers, opened=other.identity, pageErrors=errors)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sha")
    parser.add_argument("--current", type=Path, default=Path("dist"))
    parser.add_argument("--other", type=Path, required=True)
    parser.add_argument("--other-sha", required=True)
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--engine", choices=("edge", "webkit", "both"), default="edge")
    args = parser.parse_args()
    current, other = Shell(args.current, args.sha), Shell(args.other, args.other_sha)
    assert current.identity[0] == other.identity[0] and current.identity != other.identity
    assert current.script != other.script
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    report("builds", current=current.identity, other=other.identity, blocked=other.script)
    with sync_playwright() as pw:
        for engine, launcher, kw in (("edge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            if args.engine not in ("both", engine):
                continue
            browser = launcher.launch(**kw)
            try:
                report(
                    engine,
                    version=browser.version,
                    viewport=[393, 852],
                    afterFailureMs=16000,
                    afterProbeMs=1000,
                )
                for warm in (False, True):
                    prefix = engine + ("-warm" if warm else "-cold")
                    with preview(current.root) as server:
                        context = browser.new_context(
                            viewport={"width": 393, "height": 852},
                            is_mobile=True,
                            has_touch=True,
                            service_workers="allow",
                            locale="zh-CN",
                            timezone_id="Asia/Shanghai",
                        )
                        try:
                            test_status(context, server, current, other, warm, prefix, args.screenshots)
                        finally:
                            context.close()
            finally:
                browser.close()


if __name__ == "__main__":
    main()
