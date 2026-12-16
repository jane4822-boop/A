#!/usr/bin/env python3
"""VELOCE GT — garage showcase shots for every car at fixed angles (headless Chromium)."""
import http.server
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.libs/usr/lib/x86_64-linux-gnu")

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots")
PORT = 8153
os.makedirs(SHOTS, exist_ok=True)
CARS = ["starter", "aurelio", "konig", "godai", "meridian", "tesseract", "kronos-v4", "stuttgart-91r"]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def shoot(pw, cid, angles, W, H):
    browser = pw.chromium.launch(args=[
        "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
        "--autoplay-policy=no-user-gesture-required",
    ])
    ctx = browser.new_context(viewport={"width": W, "height": H}, device_scale_factor=1)
    page = ctx.new_page()
    logs = []
    page.on("console", lambda m: logs.append((m.type, m.text)))
    page.on("pageerror", lambda e: logs.append(("pageerror", str(e))))
    page.goto(f"http://127.0.0.1:{PORT}/index.html?cb={int(time.time())}", wait_until="load")
    page.wait_for_function("() => window.VG && window.VG.debug", timeout=60000)
    page.wait_for_timeout(2000)
    page.keyboard.press("Enter")
    page.wait_for_timeout(1500)
    page.evaluate(f"() => VG.debug.showCar('{cid}')")
    page.evaluate("""() => {
      for (const s of ['.garage-left', '.garage-right', '.garage-hint']) {
        const el = document.querySelector(s); if (el) el.style.opacity = 0;
      }
    }""")
    page.wait_for_timeout(1200)
    for ang in angles:
        page.evaluate(f"() => VG.debug.cam({ang}, 8, 8.6, 0.72, 0)")
        out = os.path.join(SHOTS, f"show-{cid}-{int(ang):03d}.png")
        for attempt in range(6):
            page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))")
            page.wait_for_timeout(600 + attempt * 400)
            page.screenshot(path=out)
            if os.path.getsize(out) > 240000:
                break
        print(f"[cam] {cid} az={ang} {os.path.getsize(out)//1024}KB ctxLost={page.evaluate('() => VG.debug.state().contextLost')}", flush=True)
    errs = [l for l in logs if l[0] in ("error", "pageerror")]
    print(f"[cam] {cid} console errors:", len(errs), errs[:3], flush=True)
    browser.close()


def main():
    serve()
    W, H = 1280, 720
    angles = [34, 90, 210, 0]
    ids = [a for a in sys.argv[1:] if not a.startswith("--")] or CARS
    with sync_playwright() as pw:
        for cid in ids:
            shoot(pw, cid, angles, W, H)


if __name__ == "__main__":
    main()
