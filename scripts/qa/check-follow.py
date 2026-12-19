"""Probe real local media, selection, viewport and follow with no personal browser state."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

INIT = """{
  const play = HTMLMediaElement.prototype.play
  window.players = new Set()
  HTMLMediaElement.prototype.play = function() {
    players.add(this)
    window.media = this
    this.muted = true
    return play.call(this)
  }
  window.seekTo = ms => {
    const bar = document.querySelector('.full-song-player-progress')
    bar.value = ms
    bar.dispatchEvent(new Event('input',{bubbles:true}))
  }
  window.read = () => {
    const find = s => document.querySelector(s)
    const primary = find('.is-primary-active')
    const marker = find('.full-song-instrumental-marker.is-playing')
    const target = primary?.querySelector('button') || marker
    const box = target?.getBoundingClientRect()
    const dock = find('.full-song-player').getBoundingClientRect()
    const nav = find('.practice-page-tools').getBoundingClientRect()
    const limit = box && box.right > dock.left ? dock.top : innerHeight
    const pick = find('.full-song-occurrence.is-selected')
    const quick = find('.full-song-quick-actions')?.ariaLabel
    return {
      ms:Math.round(media.currentTime*1000), y:Math.round(scrollY),
      main:primary?.dataset.occurrenceId, section:marker?.closest('section').dataset.sectionId,
      other:[...document.querySelectorAll('.is-secondary-active')].map(x=>x.dataset.occurrenceId),
      selected:pick?.dataset.occurrenceId, following:find('.full-song-workspace').dataset.followLyrics,
      linked:pick ? quick?.split('：').slice(1).join('：') ===
        pick.querySelector('button').ariaLabel.split('：').slice(1).join('：') : !quick,
      top:box && Math.round(box.top), bottom:box && Math.round(box.bottom), limit:Math.round(limit),
      visible:box && box.top>=nav.bottom-1 && box.bottom<=limit+1
    }
  }
  window.sample = async (start,stop) => {
    seekTo(start)
    const events=[]
    const began=performance.now()
    let prior='', last, maxStep=0
    while(performance.now()-began < 6500){
      await new Promise(requestAnimationFrame)
      if(media.seeking || media.paused) continue
      const row=read()
      if(!last && Math.abs(row.ms-start)>500) continue
      if(last) maxStep=Math.max(maxStep,row.ms-last.ms)
      last=row
      const key=[row.main,row.other,row.selected,row.section,row.visible].join('/')
      if(prior!==key){events.push(row); prior=key}
      if(row.ms>=stop)break
    }
    return {events,last,maxStep}
  }
}"""


def run(browser, engine, width, height, song, opts):
    page = browser.new_page(viewport={"width":width,"height":height}, has_touch=True,
                            service_workers="block", reduced_motion="reduce" if width==320 else "no-preference")
    page.set_default_timeout(9000)
    base = f"http://127.0.0.1:{opts.port}/red-repeat/"
    assert page.request.get(base+"version.json").json()["commit"] == opts.build
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script(INIT)
    page.goto(base)
    if width==320:
        page.evaluate("document.documentElement.style.fontSize='20px'")
    page.locator(f'[data-song-id="{song}"] .catalog-entry-link').click()
    page.locator(".practice-original").first.wait_for()
    name = engine+"-"+str(width)+"-"+song.split("-")[0]
    result = {}
    night = song.startswith("night")
    page.locator(".practice-play-button").click()
    page.wait_for_function("window.media && !media.paused")
    page.get_by_role("button",name="全曲",exact=True).click()
    toggle = page.locator(".full-song-player-toggle")
    line = page.locator(".full-song-original").first
    line.click()
    page.wait_for_function("!media.paused && !media.seeking")
    slider = page.locator(".full-song-player-progress")

    def shot(key):
        row = page.evaluate("read()")
        result[key] = row
        page.screenshot(path=opts.output/(name+"-"+key+".png"))
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        print(name,key,row.get('ms'),row.get('main'),row.get('visible'),flush=True)
        if not opts.baseline:
            assert row.get("visible") and row.get("linked"),row

    def jump(ms,wait=650):
        page.evaluate("ms=>seekTo(ms)",ms)
        page.wait_for_function("ms=>!media.seeking && Math.abs(media.currentTime*1000-ms)<1200",arg=ms)
        page.wait_for_timeout(wait)

    def sample(key,start,stop):
        data = page.evaluate("([a,b])=>sample(a,b)",[start,stop])
        result[key] = data
        assert data["last"]["ms"]>=stop, data
        assert all(r["linked"] for r in data["events"]),data

    if night:
        sample("shortGap",52500,54000)
        jump(97000)
        shot("interlude")
        sample("voiceReturns",105900,107400)
        jump(204300)
        shot("last")
    else:
        jump(165400,520)
        shot("overlap")
        page.wait_for_timeout(520)
        shot("voices")
        if width==393:
            sample("counterpoint",165000,167800)
            jump(130000)
            shot("instrumental")
        slider.focus()
        # A pointer drag should commit on release, not on every move.
        page.evaluate("""() => {
          const bar=document.querySelector('.full-song-player-progress')
          bar.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:7}))
          const prev=media.currentTime
          seekTo(85000); seekTo(25500); seekTo(112000)
          if (Math.abs(media.currentTime-prev)>1) throw Error('seek before pointerup')
          bar.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:7}))
        }""")
        page.wait_for_function("!media.seeking && Math.abs(media.currentTime-112)<1")
        result["dragMs"] = page.evaluate("Math.round(media.currentTime*1000)")
        page.evaluate("() => {seekTo(177400);seekTo(49800)}")
        page.wait_for_function("!media.seeking && media.currentTime>=49 && media.currentTime<53")
        page.wait_for_timeout(280)
        result["reverse"] = page.evaluate("read()")
        page.evaluate("document.querySelector('.full-song-lyrics-stream').dispatchEvent(new WheelEvent('wheel',{deltaY:100,bubbles:true}))")
        page.wait_for_function("read().following==='false'")
        page.wait_for_timeout(45)
        page.evaluate("scrollTo(0,420)")
        page.wait_for_timeout(380)
        result["manualY"] = page.evaluate("scrollY")
        print(name,"manualY",result["manualY"],flush=True)
        if not opts.baseline:
            assert abs(result["manualY"]-420)<2
        page.locator(".full-song-return-current").click()
        page.wait_for_timeout(650)
        result["focus"] = page.evaluate("document.activeElement.matches('.full-song-original')")
        shot("follow")
        if not opts.baseline:
            assert result["focus"]
        result["sameTaskPaused"] = page.evaluate("media.paused")
        if result["sameTaskPaused"]:
            toggle.click()
            page.wait_for_function("!media.paused")
        toggle.click()
        page.wait_for_function("media.paused")
        assert page.evaluate("players.size") == 1
        toggle.click()
        page.wait_for_function("!media.paused")
    page.locator('main .return-link').click()
    page.locator('.catalog-entry').first.wait_for()
    page.wait_for_function("media.paused")
    assert not errors,errors
    page.close()
    return result


def verify(report):
    """Also usable on saved samples. Do not require a frame inside a 40 ms gap."""
    for engine in ("edge", "webkit"):
        rows = report[engine]
        night = rows["393-night"]
        assert night["interlude"]["section"] == "interlude"
        assert night["shortGap"]["last"]["main"] == "o010"
        assert night["voiceReturns"]["last"]["main"] == "o021"
        assert night["voiceReturns"]["last"]["visible"]
        assert night["last"]["main"] == "o049"
        work = rows["393-work"]
        assert work["instrumental"]["section"] == "instrumental"
        assert any(r.get("main") == "o046" and "o047" in r["other"] and r["visible"]
                   for r in work["counterpoint"]["events"])
        for width in (393, 320, 852):
            row = rows[f"{width}-work"]
            assert row["reverse"]["main"] == "o016" and row["reverse"]["visible"]
            assert row["follow"]["following"] == "true" and row["focus"]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    parser.add_argument("build")
    parser.add_argument("--port",type=int,default=4299)
    parser.add_argument("--baseline",action="store_true")
    opts=parser.parse_args()
    opts.output.mkdir(parents=True,exist_ok=True)
    data={"build":opts.build}
    with sync_playwright() as pw:
        for engine in ["edge","webkit"]:
            browser = pw.chromium.launch(channel="msedge") if engine=="edge" else pw.webkit.launch()
            data[engine]={"version":browser.version}
            for w,h,song in [(393,852,"night-dancer-imase"),(393,852,"work-millennium-parade"),
                             (320,570,"work-millennium-parade"),(852,393,"work-millennium-parade")]:
                data[engine][str(w)+"-"+song.split("-")[0]]=run(browser,engine,w,h,song,opts)
                (opts.output/"playback.json").write_text(json.dumps(data,indent=2)+"\n","utf8")
            browser.close()
    if not opts.baseline:
        verify(data)


if __name__=="__main__":
    main()
