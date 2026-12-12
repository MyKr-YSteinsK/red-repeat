"""Alternate fresh Edge contexts on two local /red-repeat/ production previews."""
import argparse
import json
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright


# Sample the first animation frame with the target in the viewport. This
# measures paint opportunities, not display presentation or audio readiness.
OBSERVE = """() => {
  const visible = element => {
    if (!element) return false
    const box = element.getBoundingClientRect()
    return box.width && box.height && box.bottom > 0 && box.top < innerHeight &&
      getComputedStyle(element).visibility === 'visible'
  }
  window.sample = {}
  window.starts = {}
  window.tasks = []
  window.observer = new PerformanceObserver(list => tasks.push(...list.getEntries()))
  observer.observe({type: 'longtask'})
  function watch(targets, start = 0) {
    function frame() {
      const now = Math.round(performance.now() - start)
      for (const [key, selector] of Object.entries(targets)) {
        const el = document.querySelector(selector)
        if (!visible(el) || el.disabled) continue
        if (el instanceof HTMLImageElement && !(el.complete && el.naturalWidth)) continue
        sample[key] = now
        delete targets[key]
      }
      if (Object.keys(targets).length) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }
  watch({search:'.library-search input'})
  let count = 0
  addEventListener('click', event => {
    if (!event.target.closest('a[aria-label="打开 NIGHT DANCER"]')) return
    const run = count++ ? 'warm' : 'cold'
    starts[run] = performance.now()
    watch({[run+'Lyric']:'.practice-original', [run+'Cover']:'.practice-page-cover',
           [run+'Play']:'.practice-play-button'}, starts[run])
  }, true)
}"""


def trial(browser, base, sha):
    context = browser.new_context(viewport={"width": 393, "height": 852},
                                  has_touch=True, reduced_motion="reduce",
                                  service_workers="block")
    try:
        page = context.new_page()
        actual = page.request.get(base + "version.json").json()["commit"]
        assert actual == sha[:12], (actual, sha)
        cdp = context.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", {
            "offline": False, "latency": 25, "downloadThroughput": 1500000,
            "uploadThroughput": 750000,
        })
        page.add_init_script(f"({OBSERVE})()")
        page.goto(base, wait_until="domcontentloaded")
        page.wait_for_function("sample.search !== undefined")
        page.locator(".library-search input").fill("night")
        for run in ("cold", "warm"):
            page.get_by_role("link", name="打开 NIGHT DANCER", exact=True).click()
            page.wait_for_function(f"sample.{run}Lyric && sample.{run}Cover && sample.{run}Play")
            if run == "cold":
                page.locator("main").get_by_role("link", name="返回曲库", exact=True).click()
        return page.evaluate("""() => {
          tasks.push(...observer.takeRecords())
          for (const [run, start] of Object.entries(starts)) {
            const end = start + sample[run+'Lyric']
            const spans = tasks.filter(t => t.startTime < end && t.startTime+t.duration > start)
              .map(t => Math.min(end,t.startTime+t.duration) - Math.max(start,t.startTime))
            sample[run+'LongestTaskOverlap'] = Math.round(Math.max(0,...spans))
          }
          return sample
        }""")
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("before")
    parser.add_argument("after")
    parser.add_argument("--ports", type=int, nargs=2, required=True)
    parser.add_argument("--edge", required=True)
    parser.add_argument("--pairs", type=int, default=6)
    opts = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=opts.edge)
        builds = [opts.before, opts.after]
        labels = builds if opts.before != opts.after else [f"{opts.before}-{side}" for side in "AB"]
        rows = {label: [] for label in labels}
        for i in range(-1, opts.pairs):
            for index in ([1, 0] if i % 2 else [0, 1]):
                url = f"http://127.0.0.1:{opts.ports[index]}/red-repeat/"
                build = builds[index]
                sample = trial(browser, url, build)
                print(i + 1, build, sample, flush=True)
                if i >= 0:
                    rows[labels[index]].append(sample)
        medians = {sha: {key: median(row[key] for row in data) for key in data[0]}
                   for sha, data in rows.items()}
        result = {"edge": browser.version, "order": "AB / BA", "ms": rows, "medianMs": medians}
        opts.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
        print(medians, flush=True)
        browser.close()


if __name__ == "__main__":
    main()
