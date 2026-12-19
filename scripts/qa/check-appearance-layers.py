"""Sample cover text over real renders and a white stress image. Local preview only."""

import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


# Read the screenshot with the DOM text hidden. The foreground is composited
# using its CSS alpha over every backing pixel in the text's clipped rectangle.
MEASURE = """async ({src, entries}) => {
  const img = new Image()
  img.src = 'data:image/png;base64,' + src
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  const ctx = canvas.getContext('2d', {willReadFrequently:true})
  ctx.drawImage(img, 0, 0)
  const lum = rgb => [0.2126,0.7152,0.0722].reduce((sum, w, i) => {
    const c = rgb[i] / 255
    return sum + w*(c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
  },0)
  const result = {}
  for (const {name,x,y,w,h,fg} of entries) {
    if (x<0 || y<0 || x+w>img.width || y+h>img.height || !w || !h) throw Error('outside ' + name)
    const pixels = ctx.getImageData(x,y,w,h).data
    let min=21
    for (let i=0; i<pixels.length; i+=4) {
      const bg = pixels.subarray(i,i+3)
      const mixed = fg.map((v,k) => bg[k] + (v-bg[k])*fg[3]/255)
      const l1 = lum(bg)+.05, l2 = lum(mixed)+.05
      min = Math.min(min, Math.max(l2/l1,l1/l2))
    }
    result[name] = Math.floor(100*min)/100
  }
  return result
}"""

BOUNDS = """selectors => {
  const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true})
  return selectors.flatMap(sel=>{
    const nodes = [...document.querySelectorAll(sel)]
    if (!nodes.length) throw Error('Missing '+sel)
    return nodes.map((e,i)=>{
      const {x,y,width,height} = e.getBoundingClientRect()
      ctx.clearRect(0,0,1,1)
      ctx.fillStyle = getComputedStyle(e).color
      ctx.fillRect(0,0,1,1)
      const fg = Array.from(ctx.getImageData(0,0,1,1).data)
      return {name:sel + '[' + i + ']', x:Math.ceil(x), y:Math.ceil(y),
              w:Math.floor(width)-1, h:Math.floor(height)-1, fg}
    })
  })
}"""


def sample(page, selectors, wash=None):
    page.wait_for_timeout(400)
    entries = page.evaluate(BOUNDS, selectors)
    style = page.add_style_tag(content=",".join(selectors) + "{visibility:hidden!important}")
    result = {}

    def measure(key):
        data = base64.b64encode(page.screenshot(scale="css")).decode()
        result[key] = page.evaluate(MEASURE, {"src": data, "entries": entries})

    measure("real")
    if wash:
        # Change only the blurred copy behind the type, never the cover or any stored asset.
        white = page.add_style_tag(content=wash + "{filter:brightness(0) invert(1)!important}")
        measure("white")
        white.evaluate("e => e.remove()")
    style.evaluate("e => e.remove()")
    return result


def auxiliary(page, name, output):
    result = {}
    for preference, media, options in (
        ("contrast", "(prefers-contrast: more)", {"contrast": "more"}),
        ("forced", "(forced-colors: active)", {"forced_colors": "active"}),
    ):
        page.emulate_media(**options)
        result[preference] = page.evaluate("q=>matchMedia(q).matches", media)
        if result[preference]:
            page.wait_for_timeout(260)
            assert not page.locator(".edition-cover-wash").is_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            if preference == "forced":
                assert page.locator(".edition-task-nav .is-active").evaluate(
                    "e=>getComputedStyle(e).textDecorationLine.includes('underline')")
            page.screenshot(scale="css", path=output / f"{name}-{preference}.png")
        page.emulate_media(**{k: "none" if k == "forced_colors" else "no-preference" for k in options})
    if name == "edge":
        cdp = page.context.new_cdp_session(page)
        cdp.send("Emulation.setEmulatedMedia", {"features": [
            {"name": "prefers-color-scheme", "value": "dark"},
            {"name": "prefers-reduced-transparency", "value": "reduce"},
        ]})
        page.wait_for_timeout(300)
        result["solid"] = page.evaluate("matchMedia('(prefers-reduced-transparency: reduce)').matches")
        assert result["solid"] and not page.locator(".edition-cover-wash").is_visible()
        assert page.locator(".practice-page-cover").is_visible()
        page.screenshot(scale="css", path=output / "edge-solid.png")
    return result


def exercise(browser, name, url, args):
    errors = []
    result = {}
    for theme in ("dark", "light"):
        page = browser.new_page(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True,
                                device_scale_factor=3, color_scheme=theme, service_workers="block")
        page.set_default_timeout(9000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        page.locator(".catalog-entry").first.wait_for()
        page.wait_for_function("document.querySelector('.collection-sleeves img')?.naturalWidth > 0")
        samples = result[theme] = {}
        samples["jacket"] = sample(page, [".collection-jacket h1", ".collection-jacket p"])
        page.locator("[data-song-id=pluto-clan-queen] .catalog-entry-link").click()
        page.locator(".practice-original").first.wait_for()
        page.wait_for_function("document.querySelector('.edition-cover-wash')?.naturalWidth > 0")
        artist = [".practice-page-song h1", ".practice-page-artist", ".practice-page-year"]
        if page.locator(".practice-page-identity a span").count():
            artist.append(".practice-page-identity a span")
        samples["artist"] = sample(page, artist, ".edition-cover-wash")
        page.locator("main").get_by_role("link", name="返回曲库", exact=True).click()
        page.wait_for_function("document.querySelector('.catalog-continue-wash')?.naturalWidth > 0")
        page.evaluate("scrollTo(0,0)")
        samples["resume"] = sample(page, [".catalog-continue-copy strong", ".catalog-continue-copy > span"],
                                    ".catalog-continue-wash")
        page.locator(".site-settings-link").click()
        page.locator(".settings-installed-build").wait_for()
        samples["build"] = sample(page, [".settings-installed-build dt", ".settings-installed-build dd"])
        if theme == "dark" and not args.baseline:
            page.goto(url)
            page.locator(".catalog-continue-link").click()
            page.locator(".practice-original").first.wait_for()
            result["preferences"] = auxiliary(page, name, args.output)
        page.close()
    assert not errors, errors
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("sha")
    parser.add_argument("--port", default=4299, type=int)
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    url = f"http://127.0.0.1:{args.port}/red-repeat/"
    with sync_playwright() as pw:
        build = pw.request.new_context().get(url + "version.json").json()["commit"]
        assert build == args.sha[:12], build
        report = {"build": build}
        worst = 21
        for name, engine, kwargs in (("edge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            browser = engine.launch(**kwargs)
            row = report[name] = exercise(browser, name, url, args)
            browser.close()
            for theme in ("light", "dark"):
                scores = {f"{view}-{key}": min(values.values()) for view, scene in row[theme].items()
                          for key, values in scene.items()}
                print(name, theme, scores)
                worst = min(worst, *scores.values())
            print(name, row.get("preferences"))
        (args.output / "layers.json").write_text(json.dumps(report, indent=2), encoding="utf8")
        assert args.baseline or worst >= 4.5, worst


if __name__ == "__main__":
    main()
