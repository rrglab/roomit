"""Exercise the shipped browser runtime on synthetic local data only."""
import argparse
import functools
import http.server
import json
from pathlib import Path
import threading

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

def measure(result):
    scripts = []
    for entry in result:
        name = entry["url"].rsplit("/", 1)[-1]
        if name not in {"app.js", "ear-output.js"}:
            continue
        ranges = []
        for fn in entry["functions"]:
            for r in fn["ranges"]:
                ranges.append((r["startOffset"], r["endOffset"], r["count"]))
        boundaries = sorted({x for a,b,_ in ranges for x in (a,b)})
        covered = total = 0
        for a,b in zip(boundaries,boundaries[1:]):
            enclosing = [(end-start,count) for start,end,count in ranges if start<=a and b<=end]
            if enclosing:
                total += b-a
                if min(enclosing)[1]>0:
                    covered += b-a
        scripts.append({"file":name,"covered_utf16_units":covered,"total_utf16_units":total,
                        "percent":round(covered/total*100,2) if total else None})
    if {s["file"] for s in scripts}!={"app.js","ear-output.js"} or any(not s["total_utf16_units"] for s in scripts):
        raise AssertionError("Missing runtime coverage")
    return scripts

def run(executable):
    handler=functools.partial(QuietHandler,directory=str(ROOT))
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    origin=f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=executable)
            context=browser.new_context(service_workers="block")
            context.route("**/*",lambda route: route.continue_() if route.request.url.startswith(origin+"/") else route.abort())
            page=context.new_page()
            page.set_default_timeout(8000)
            errors=[]
            page.on("pageerror",lambda error: errors.append(str(error)))
            cdp=context.new_cdp_session(page)
            cdp.send("Profiler.enable")
            cdp.send("Profiler.startPreciseCoverage",{"callCount":True,"detailed":True})
            page.goto(origin+"/")
            page.locator('.screen.active [data-go="home"]').first.click()
            expect(page.locator('.screen.active')).to_have_attribute("data-screen","home")
            page.locator('.screen.active [data-go="learn"]').first.click()
            for _ in range(4):
                page.locator("#knowButton").click()
            expect(page.locator('.screen.active')).to_have_attribute("data-screen","sleep")
            page.locator("#armSleep").click()
            assert page.evaluate("JSON.parse(localStorage.getItem('phase-shift.armed-v1')).length")==4
            page.evaluate("location.hash='morning'")
            expect(page.locator('.screen.active')).to_have_attribute("data-screen","morning")
            page.locator("#recallAnswer").fill("A que hora abre")
            page.locator("#checkRecall").click()
            expect(page.locator("#recallResult")).to_contain_text("Recalled.")
            page.locator("#recallAnswer").fill("wrong")
            page.locator("#checkRecall").click()
            expect(page.locator("#recallResult")).to_contain_text("Not yet.")
            assert page.evaluate("JSON.parse(localStorage.getItem('phase-shift.armed-v1')).length")==3
            page.evaluate("location.hash='settings'")
            expect(page.locator("#micConsent")).to_be_disabled()
            expect(page.locator("#transcriptConsent")).to_have_attribute("aria-checked","false")
            page.locator("#transcriptConsent").click()
            page.evaluate("location.hash='coach'")
            expect(page.locator("#listenButton")).to_be_disabled()
            page.locator(".coach-details summary").click()
            page.locator("#demoCoachButton").click()
            expect(page.locator("#transcript")).to_contain_text("Barcelona")
            page.wait_for_function("localStorage.getItem('phase-shift.transcript.current-v1') !== null")
            page.evaluate("location.hash='settings'")
            page.locator("#transcriptConsent").click()
            page.wait_for_function("localStorage.getItem('phase-shift.transcript.current-v1') === null")
            with page.expect_download() as info:
                page.locator("#exportData").click()
            data=json.loads(info.value.path().read_text())
            assert data["consent"]=={"microphone":False,"transcript":False,"privateCueAudio":False}
            assert data["retainedTranscript"] is None
            page.evaluate("localStorage.setItem('unrelated','preserve')")
            # Collect before reload, which starts another JS execution context.
            scripts=measure(cdp.send("Profiler.takePreciseCoverage")["result"])
            page.once("dialog",lambda d:d.accept())
            page.locator("#clearData").click()
            expect(page.locator('.screen.active')).to_have_attribute("data-screen","welcome")
            assert page.evaluate("localStorage.getItem('unrelated')")=="preserve"
            assert page.evaluate("localStorage.getItem('phase-shift.learned-v1')") is None
            assert not errors,errors
            browser.close()
            return {"schema":"roomit-runtime-coverage/v1","status":"PASS","scope":"Chromium executed UTF-16 source offsets, not line or branch coverage; service worker excluded","scripts":scripts,"scenarios":["learning","sleep eligibility","correct and incorrect recall","microphone disabled","transcript opt-in and revocation","data export","local deletion"]}
    finally:
        server.shutdown()
        server.server_close()

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--chromium")
    args=parser.parse_args()
    report=run(args.chromium)
    args.output.write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report))
