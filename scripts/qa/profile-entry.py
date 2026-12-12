"""Isolate rendering work from song downloads. Use only against a local production preview."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

# Probe individual layout reads, not just the time between page.click and page.locator.
PROBE = """() => {
  const read = Element.prototype.getBoundingClientRect
  const mark = () => Math.round(performance.now()-window.started)
  for (const method of ['insertBefore', 'appendChild']) {
    const insert = Node.prototype[method]
    Node.prototype[method] = function(child, ...args) {
      const result = insert.call(this,child,...args)
      if (window.info && child.matches?.('main[data-mode=practice]')) info.mount = mark()
      return result
    }
  }
  const height = Object.getOwnPropertyDescriptor(VisualViewport.prototype,'height')
  Object.defineProperty(VisualViewport.prototype,'height',{...height,get() {
    const start = mark()
    const result = height.get.call(this)
    if (window.info && !info.frame) info.reads.push(['viewport',start,mark()-start])
    return result
  }})
  Element.prototype.getBoundingClientRect = function() {
    if (!window.info || !(this.matches('.practice-dock, .practice-lyric-row:last-child')))
      return read.call(this)
    const start = mark()
    const result = read.call(this)
    if (!info.frame) info.reads.push([this.matches('.practice-dock')?'dock':'last',start,mark()-start])
    return result
  }
  addEventListener('click', event => {
    if (!event.target.closest('.catalog-entry-link')) return
    performance.mark("entry-click")
    window.started = performance.now()
    window.info = {reads:[]}
    function frame() {
      const line = document.querySelector('.practice-original')
      if (!line || !read.call(line).height) return requestAnimationFrame(frame)
      info.frame=mark()
      performance.mark("entry-frame")
      info.resources = performance.getEntriesByType('resource').filter(r=>
        r.startTime>=started && r.name.includes('/songs/')).map(r=>[
        r.name.split('/').at(-1).split('.')[0],Math.round(r.startTime-started),
        Math.round(r.responseEnd-started)])
    }
    requestAnimationFrame(frame)
  },true)
}"""

SELECTORS = ['.practice-original .lyric-ruby-text', '.practice-original ruby',
             '.practice-original rt', '.practice-translation', '.practice-readings p',
             '.practice-unit-heading h2', '.practice-dock-context', '.practice-play-button']


def rendered_fonts(cdp):
    cdp.send("DOM.enable")
    cdp.send("CSS.enable")
    root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
    fonts = {}
    for selector in SELECTORS:
        node = cdp.send("DOM.querySelector", {"nodeId": root, "selector": selector})["nodeId"]
        if node:
            result = cdp.send("CSS.getPlatformFontsForNode", {"nodeId": node})
            fonts[selector] = [f["postScriptName"] for f in result["fonts"] if f["glyphCount"]]
    return fonts


def trace_summary(cdp, page, events):
    completed = []
    cdp.on("Tracing.tracingComplete", lambda _: completed.append(True))
    cdp.send("Tracing.end")
    for _ in range(120):
        if completed:
            break
        page.wait_for_timeout(50)
    assert completed, "Trace incomplete"
    marks = {event["name"]: event["ts"] for event in events
             if event["name"] in ("entry-click", "entry-frame")}
    assert len(marks) == 2, marks
    spans = {}
    for event in events:
        if not marks["entry-click"] <= event["ts"] <= marks["entry-frame"]:
            continue
        if event.get("ph") != "X":
            continue
        key = event["name"]
        if key == "FontDataManager::onMakeFromStreamArgs":
            key = "fontBytes:" + str(event["args"].get("size"))
        elif key not in ("Layout", "UpdateLayoutTree", "InlineNode::ShapeTextIncludingFirstLine"):
            continue
        spans.setdefault(key, []).append(round(event["dur"]/1000, 1))
    return {name: {"count": len(values), "ms": round(sum(values), 1)}
            for name, values in spans.items()}


def run(browser, url, sha, css, fonts):
    ctx = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True,
                              reduced_motion="reduce", service_workers="block")
    try:
        page = ctx.new_page()
        assert page.request.get(url+"version.json").json()["commit"] == sha[:12]
        cdp = ctx.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", {
            "offline": False, "latency": 25, "downloadThroughput": 1500000,
            "uploadThroughput": 750000,
        })
        page.add_init_script(f"({PROBE})()")
        page.goto(url, wait_until="domcontentloaded")
        page.locator(".library-search input").fill("night")
        if css:
            page.add_style_tag(content=css)
        result = {}
        events = []
        page.get_by_role("link", name="打开 NIGHT DANCER", exact=True).wait_for()
        cdp.on("Tracing.dataCollected", lambda data: events.extend(data["value"]))
        cdp.send("Tracing.start", {"categories": "blink,devtools.timeline,blink.user_timing,fonts",
                                   "transferMode": "ReportEvents"})
        for kind in ["cold", "warm"]:
            page.get_by_role("link", name="打开 NIGHT DANCER", exact=True).click()
            page.wait_for_function("window.info?.frame")
            result[kind] = page.evaluate("info")
            if kind == "cold":
                result["trace"] = trace_summary(cdp, page, events)
                page.locator("main").get_by_role("link", name="返回曲库", exact=True).click()
                page.locator(".library-search input").wait_for()
                page.evaluate("window.info=null")
        if fonts:
            result["fonts"] = rendered_fonts(cdp)
        return result
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--port", type=int, default=4298)
    parser.add_argument("--variants", type=Path, help="Local JSON, name to diagnostic CSS")
    parser.add_argument("--repeat", type=int, default=2)
    opts = parser.parse_args()
    variants = json.loads(opts.variants.read_text("utf8")) if opts.variants else {"default": ""}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        url = f"http://127.0.0.1:{opts.port}/red-repeat/"
        data = {"sha": opts.sha, "edge": browser.version, "variants": variants, "samples": []}
        for i in range(opts.repeat):
            for name in (reversed(variants) if i % 2 else variants):
                result = run(browser, url, opts.sha, variants[name], i == 0)
                data["samples"].append({"variant": name, **result})
                print(name, result["cold"], result["warm"]["frame"], flush=True)
                opts.output.write_text(json.dumps(data, indent=2) + "\n", "utf8")
        browser.close()


if __name__ == "__main__":
    main()
