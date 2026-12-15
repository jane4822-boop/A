#!/usr/bin/env python3
"""VELOCE GT — headless verification (Chromium + SwiftShader WebGL2).

Flow: title -> garage -> race. Captures console/page errors, HUD telemetry,
camera cycle (V), nitro run, mobile landscape HUD.

Usage: python3 tools/verify_veloce.py <tag>
"""
import http.server
import json
import os
import shutil
import sys
import threading

_LIBS = [p for p in ("/workspace/.cache/nsslibs",
                     "/workspace/.libs/usr/lib/x86_64-linux-gnu",
                     "/workspace/tmp/chromedeps/root/usr/lib/x86_64-linux-gnu") if os.path.isdir(p)]
if _LIBS:
    extra = [os.environ["LD_LIBRARY_PATH"]] if os.environ.get("LD_LIBRARY_PATH") else []
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS + extra)

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/browser"
SHOTS = os.path.join(ROOT, "shots")
TAG = sys.argv[1] if len(sys.argv) > 1 else "m3"
PORT = 8213
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
        "--autoplay-policy=no-user-gesture-required"]

os.makedirs(SHOTS, exist_ok=True)


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


def shot(page, name, sink, min_kb=40):
    p = os.path.join(OUT, f"{name}.png")
    local = os.path.join(SHOTS, f"{name}.png")
    for attempt in range(3):
        try:
            page.wait_for_timeout(700 + attempt * 900)
            page.screenshot(path=p, animations="disabled")
            size = os.path.getsize(p)
            if size < min_kb * 1024:
                raise RuntimeError(f"blank ({size})")
            shutil.copyfile(p, local)
            sink["shots"].append(p)
            print(f"shot {p} ({size//1024} KB)", flush=True)
            return p
        except Exception as exc:
            last = exc
    sink.setdefault("shot_failures", []).append({"name": name, "error": str(last)[:200]})
    print("SHOT FAILED", name, last, flush=True)
    return None


def hud(page):
    return page.evaluate("""() => ({
      screen: [...document.querySelectorAll('.screen')].filter(e => !e.classList.contains('hidden')).map(e => e.id),
      speed: document.getElementById('speedVal')?.textContent,
      gear: document.getElementById('gearVal')?.textContent,
      lap: document.getElementById('lapNum')?.textContent,
      pos: document.getElementById('posNum')?.textContent,
      raceTime: document.getElementById('raceTime')?.textContent,
      credits: document.getElementById('hudCredits')?.textContent,
      car: document.getElementById('carName')?.textContent
    })""")


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    sink = {"console": [], "errors": [], "shots": [], "steps": {}}
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS)
        ctx = b.new_context(viewport={"width": 1280, "height": 720})
        page = ctx.new_page()
        page.set_default_timeout(240000)
        page.on("console", lambda m: sink["console"].append({"type": m.type, "text": m.text[:400]}))
        page.on("pageerror", lambda e: sink["errors"].append(str(e)[:400]))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.wait_for_function("() => window.VG && window.THREE", timeout=180000)
        page.wait_for_timeout(2500)
        sink["steps"]["title"] = hud(page)
        shot(page, f"veloce_{TAG}_title", sink)

        page.keyboard.press("Enter")
        page.wait_for_timeout(1500)
        sink["steps"]["garage"] = hud(page)
        sink["cars"] = page.evaluate("() => document.getElementById('carName')?.textContent")
        shot(page, f"veloce_{TAG}_garage", sink)

        page.click("#startRace")
        page.wait_for_timeout(5000)
        sink["steps"]["race_start"] = hud(page)
        shot(page, f"veloce_{TAG}_race", sink)

        # camera director: V cycles chase/bumper/cockpit/heli
        cams = []
        for i in range(4):
            page.keyboard.press("KeyV")
            page.wait_for_timeout(1400)
            cams.append(hud(page).get("screen"))
            shot(page, f"veloce_{TAG}_cam{i}", sink, min_kb=20)
        sink["camera_cycle"] = cams

        # drive with nitro
        page.keyboard.down("KeyW")
        page.wait_for_timeout(2500)
        page.keyboard.down("Space")
        page.wait_for_timeout(3500)
        sink["steps"]["nitro_run"] = hud(page)
        shot(page, f"veloce_{TAG}_nitro", sink)
        page.keyboard.up("Space")
        page.keyboard.press("KeyS")
        page.keyboard.up("KeyS")
        page.wait_for_timeout(800)
        sink["steps"]["after_run"] = hud(page)
        page.keyboard.up("KeyW")

        # quality selector + rpm strip presence
        sink["ui"] = page.evaluate("""() => {
          const q = [...document.querySelectorAll('[data-quality], .quality, #qualitySel option')].map(e => e.textContent.trim()).slice(0,12);
          return {quality: q, rpm: !!document.getElementById('rpmFill'), tower: !!document.querySelector('.rank-tower, #rankTower'),
                  minimap: !!document.getElementById('minimap'), hudVisible: !document.getElementById('hud').classList.contains('hidden'),
                  audio: !!(window.VG && window.VG.Audio)};
        }""")
        sink["errorCount"] = len([c for c in sink["console"] if c["type"] == "error"]) + len(sink["errors"])
        print("HUD steps:", json.dumps(sink["steps"], ensure_ascii=False)[:600], flush=True)
        print("console errors:", sink["errorCount"], flush=True)
        for e in sink["errors"][:5]:
            print("  pageerror:", e, flush=True)
        for c in sink["console"]:
            if c["type"] == "error":
                print("  console:", c["text"][:200], flush=True)
        b.close()

        # mobile landscape
        sink2 = {"console": [], "errors": [], "shots": []}
        b = pw.chromium.launch(args=ARGS)
        ctx = b.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=2,
                            is_mobile=True, has_touch=True,
                            user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Mobile Safari/537.36")
        page = ctx.new_page()
        page.set_default_timeout(240000)
        page.on("console", lambda m: sink2["console"].append({"type": m.type, "text": m.text[:400]}))
        page.on("pageerror", lambda e: sink2["errors"].append(str(e)[:400]))
        page.goto(f"http://127.0.0.1:{PORT}/index.html?touch=1", wait_until="domcontentloaded")
        page.wait_for_function("() => window.VG && window.THREE", timeout=180000)
        page.wait_for_timeout(2500)
        page.tap("#screen-title")
        page.wait_for_timeout(1500)
        try:
            page.tap("#startRace")
        except Exception:
            page.evaluate("() => document.getElementById('startRace').click()")
        page.wait_for_timeout(5000)
        sink2["hud"] = hud(page)
        sink2["overlap"] = page.evaluate("""() => {
          const els = [...document.querySelectorAll('#hud *')].filter(e => e.offsetParent && e.getBoundingClientRect().width > 8 && e.getBoundingClientRect().height > 8 && getComputedStyle(e).display !== 'none');
          const bs = els.map(e => ({t: e.id || e.className.toString().slice(0,20), r: e.getBoundingClientRect()}));
          const out = [];
          for (let i=0;i<bs.length;i++) for (let j=i+1;j<bs.length;j++) {
            const a=bs[i].r,b=bs[j].r;
            const ox=Math.min(a.right,b.right)-Math.max(a.left,b.left), oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
            if (ox>8 && oy>8) out.push([bs[i].t, bs[j].t]);
          }
          return {n: bs.length, overlaps: out.slice(0,12)};
        }""")
        shot(page, f"veloce_{TAG}_mobile", sink2, min_kb=20)
        sink2["errorCount"] = len([c for c in sink2["console"] if c["type"] == "error"]) + len(sink2["errors"])
        print("mobile hud:", json.dumps(sink2.get("hud"), ensure_ascii=False), "overlaps:", len(sink2["overlap"]["overlaps"]), "errors:", sink2["errorCount"], flush=True)
        b.close()
    srv.shutdown()
    with open(os.path.join(SHOTS, f"verify-veloce-{TAG}.json"), "w") as f:
        json.dump({"desktop": sink, "mobile": sink2}, f, ensure_ascii=False, indent=2)
    return 0 if (sink["errorCount"] == 0 and sink2["errorCount"] == 0) else 1


if __name__ == "__main__":
    sys.exit(main())
