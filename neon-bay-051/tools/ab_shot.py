#!/usr/bin/env python3
"""A/B shot: render a NEON BAY build at fixed vantages and save PNGs.

Usage: python3 tools/ab_shot.py <build-dir> <tag>
"""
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

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(sys.argv[1])
TAG = sys.argv[2] if len(sys.argv) > 2 else os.path.basename(ROOT)
OUT = "/workspace/browser"
PORT = 8201
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def main():
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    console = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS)
        ctx = b.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = ctx.new_page()
        page.set_default_timeout(240000)
        page.on("console", lambda m: console.append((m.type, m.text[:300])))
        page.on("pageerror", lambda e: console.append(("pageerror", str(e)[:300])))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=240000)
        page.wait_for_timeout(1500)
        for preset in ("day", "sunset", "night"):
            page.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
            page.evaluate("() => window.NB051.debug.aerial({position:[900,3300,5200], target:[-300,0,-300], fov:56})")
            page.wait_for_timeout(2600)
            p = os.path.join(OUT, f"ab_{TAG}_aerial_{preset}.png")
            page.screenshot(path=p, animations="disabled")
            print("shot", p, os.path.getsize(p) // 1024, "KB")
        # ground level at Gwangalli beach facing the skyline
        page.evaluate("() => window.NB051.debug.ground()")
        for preset in ("day", "sunset", "night"):
            page.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
            page.wait_for_timeout(2000)
            p = os.path.join(OUT, f"ab_{TAG}_ground_{preset}.png")
            page.screenshot(path=p, animations="disabled")
            print("shot", p, os.path.getsize(p) // 1024, "KB")
        print("state:", page.evaluate("() => JSON.stringify(window.NB051.debug.state()).slice(0,400)"))
        b.close()
    httpd.shutdown()
    errs = [c for c in console if c[0] in ("error", "pageerror")]
    print("console errors:", len(errs))
    for e in errs[:10]:
        print("  ", e)


if __name__ == "__main__":
    main()
