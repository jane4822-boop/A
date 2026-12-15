#!/usr/bin/env python3
"""Camera transition test: aerial <-> ground 5 cycles, check no black frames."""
import http.server
import os
import sys
import threading

_LIBS = [p for p in ("/workspace/.cache/nsslibs",
                     "/workspace/.libs/usr/lib/x86_64-linux-gnu",
                     "/workspace/tmp/chromedeps/root/usr/lib/x86_64-linux-gnu") if os.path.isdir(p)]
if _LIBS:
    extra = [os.environ["LD_LIBRARY_PATH"]] if os.environ.get("LD_LIBRARY_PATH") else []
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS + extra)

from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(sys.argv[1])
OUT = "/workspace/browser"
PORT = 8205
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def lum(path):
    im = np.asarray(Image.open(path).convert("L")).astype(float)
    return round(im.mean(), 1), round(im.max(), 0)


def main():
    httpd = http.server.ThreadinstHTTPServer if False else http.server.ThreadingHTTPServer
    srv = httpd(("127.0.0.1", PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    rows = []
    errs = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS)
        page = b.new_context(viewport={"width": 1280, "height": 720}).new_page()
        page.set_default_timeout(240000)
        page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        q = sys.argv[2] if len(sys.argv) > 2 else ""
        page.goto(f"http://127.0.0.1:{PORT}/index.html" + (f"?quality={q}" if q else ""), wait_until="domcontentloaded")
        page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=240000)
        page.evaluate("() => window.NB051.debug.setTime('day')")
        page.wait_for_timeout(1500)
        for i in range(5):
            page.evaluate("() => window.NB051.debug.aerial({position:[900,3300,5200], target:[-300,0,-300], fov:56})")
            page.wait_for_timeout(2200)
            p1 = f"{OUT}/tr_ground_day_fresh_{i}.png"
            f0 = page.evaluate("() => window.NB051.debug.frames()")
            page.evaluate("() => window.NB051.debug.ground()")
            page.wait_for_function(f"() => window.NB051.debug.frames() > {f0} + 1", timeout=120000)
            page.wait_for_timeout(600)
            p2 = f"{OUT}/tr_cycle{i}_ground.png"
            page.screenshot(path=p2)
            rows.append((i, lum(p2), page.evaluate("() => window.NB051.debug.state().quality")))
            if i == 0:
                page.screenshot(path=p1)
        b.close()
    srv.shutdown()
    # fresh page ground-only reference
    for r in rows: print("cycle", r)
    print("pageerrors:", errs)


if __name__ == "__main__":
    main()
