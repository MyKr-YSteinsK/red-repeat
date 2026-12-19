"""Alternate the first and second switch from Practice to Full Song in fresh Edge contexts."""
import argparse
import json
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright


SWITCH = """async () => {
  const tick = () => new Promise(requestAnimationFrame)
  const buttons = document.querySelectorAll('.edition-task-nav button')
  const t = performance.now()
  buttons[1].click()
  await tick()
  const first = performance.now()
  const frames = [first]
  do {
    await tick()
    frames.push(performance.now())
  } while(performance.now()-first<500)
  const rows = document.querySelectorAll('.full-song-original')
  return {first: Math.round(first-t),
    gap: Math.round(Math.max(...frames.slice(1).map((v,i)=>v-frames[i]))),
    rows:rows.length, ruby:document.querySelectorAll('.full-song-original rt').length}
}"""


def run(browser, port, sha, trace=False):
    page = browser.new_page(viewport={"width":393, "height":852}, service_workers="block")
    try:
        base = f"http://127.0.0.1:{port}/red-repeat/"
        assert page.request.get(base+"version.json").json()["commit"] == sha
        page.goto(base)
        page.get_by_role("link", name="打开 NIGHT DANCER", exact=True).click()
        page.locator(".practice-original").first.wait_for()
        cdp = page.context.new_cdp_session(page)
        events = []
        if trace:
            cdp.on("Tracing.dataCollected", lambda data: events.extend(data["value"]))
            cdp.send("Tracing.start", {"categories":"blink,devtools.timeline,fonts",
                                       "transferMode":"ReportEvents"})
        cold = page.evaluate(SWITCH)
        assert cold["rows"] == 49 and cold["ruby"] > 0
        if trace:
            done = []
            cdp.on("Tracing.tracingComplete", lambda _: done.append(True))
            cdp.send("Tracing.end")
            for _ in range(100):
                if done:
                    break
                page.wait_for_timeout(50)
            assert done
            spans = {}
            for e in events:
                key = e["name"]
                if e.get("ph") != "X":
                    continue
                if key == "FontDataManager::onMakeFromStreamArgs":
                    key = "fontBytes:"+str(e["args"].get("size"))
                elif key not in ("Layout","UpdateLayoutTree","InlineNode::ShapeTextIncludingFirstLine"):
                    continue
                spans.setdefault(key, []).append(e["dur"]/1000)
            return {k:[len(v),round(sum(v),1)] for k,v in spans.items()}
        page.get_by_role("button",name="学唱",exact=True).click()
        page.locator(".practice-original").first.wait_for()
        page.wait_for_timeout(350)
        warm = page.evaluate(SWITCH)
        assert warm["rows"] == cold["rows"] and warm["ruby"] == cold["ruby"]
        return dict(first=cold["first"], gap=cold["gap"], again=warm["first"],
                    againGap=warm["gap"], ruby=cold["ruby"], rows=cold["rows"])
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("builds", nargs="+")
    parser.add_argument("--pairs", type=int,default=6)
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        data = {"edge":browser.version, "samples":{sha:[] for sha in args.builds}}
        ports = list(enumerate(args.builds,4298))
        for i in range(-1,args.pairs):
            for port,sha in reversed(ports) if i%2 else ports:
                row = run(browser,port,sha)
                if i >= 0:
                    data["samples"][sha].append(row)
                    print(sha,row,flush=True)
        data["median"] = {k:{f:median(r[f] for r in rows) for f in rows[0]}
                          for k,rows in data["samples"].items()}
        data["trace"] = {sha:run(browser,port,sha,True) for port,sha in ports}
        print(data["median"],data["trace"])
        args.output.write_text(json.dumps(data,indent=2)+"\n","utf8")
        browser.close()


if __name__ == "__main__":
    main()
