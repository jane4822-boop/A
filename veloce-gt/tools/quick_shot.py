#!/usr/bin/env python3
"""Quick title/garage screenshots for exposure tuning."""
import http.server
import os
import sys
import threading

_LIBS = [p for p in ("/workspace/.cache/nsslibs",
                     "/workspace/.libs/usr/lib/x86_64-linux-gnu") if os.path.isdir(p)]
if _LIBS:
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS)

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/browser"
TAG = sys.argv[1] if len(sys.argv) > 1 else "shot"
PORT = 8215
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage"]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a):
        pass

srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(args=ARGS)
    page = b.new_context(viewport={"width": 1280, "height": 720}).new_page()
    page.set_default_timeout(180000)
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    page.wait_for_function("() => window.VG && window.THREE", timeout=180000)
    page.wait_for_timeout(3000)
    p1 = f"{OUT}/vel_{TAG}_title.png"
    page.screenshot(path=p1)
    print("title", os.path.getsize(p1) // 1024, "KB")
    page.keyboard.press("Enter")
    page.wait_for_timeout(2500)
    p2 = f"{OUT}/vel_{TAG}_garage.png"
    page.screenshot(path=p2)
    print("garage", os.path.getsize(p2) // 1024, "KB")
    if errs:
        print("errors", errs[:3])
    b.close()
srv.shutdown()
