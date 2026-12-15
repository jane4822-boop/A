#!/usr/bin/env python3
"""NEON BAY 051 — quick smoke check (Chromium + SwiftShader WebGL).

Loads the page at 1280x720, waits for boot, prints console errors and a
state dump.  Usage: python3 tools/smoke_m4.py [pc|mobile]
"""
import http.server
import json
import os
import sys

_LIBS_CANDIDATES = [
    "/workspace/.cache/nsslibs",
    "/workspace/.libs/usr/lib/x86_64-linux-gnu",
    "/workspace/tmp/chromedeps/root/usr/lib/x86_64-linux-gnu",
]
_LIBS = [p for p in _LIBS_CANDIDATES if os.path.isdir(p)]
if _LIBS:
    _extra = [os.environ["LD_LIBRARY_PATH"]] if os.environ.get("LD_LIBRARY_PATH") else []
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS + _extra)

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8197
ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else "pc"
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    import threading
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    log = {"console": [], "errors": []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=ARGS)
        kw = {"viewport": {"width": 1280, "height": 720}}
        if which == "mobile":
            kw = {"viewport": {"width": 844, "height": 390}, "device_scale_factor": 2,
                  "is_mobile": True, "has_touch": True,
                  "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                                "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"}
        ctx = browser.new_context(**kw)
        page = ctx.new_page()
        page.set_default_timeout(120000)
        page.on("console", lambda m: log["console"].append((m.type, m.text[:400])))
        page.on("pageerror", lambda e: log["errors"].append(str(e)[:800]))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        try:
            page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=180000)
            page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=180000)
        except Exception as exc:
            print("BOOT FAILED:", exc)
        st = page.evaluate("() => window.NB051 && window.NB051.debug.state()")
        print(json.dumps({"state": st, "pad": page.evaluate("() => window.NB051.debug.pad()"),
                          "layout": page.evaluate("() => window.NB051.debug.layout()")},
                         ensure_ascii=False, indent=2)[:2600])
        page.screenshot(path="/workspace/browser/m4-smoke.png")
        browser.close()
    httpd.shutdown()
    print("console errors:", [c for c in log["console"] if c[0] == "error"])
    print("page errors:", log["errors"])
    print("warnings:", [c for c in log["console"] if c[0] == "warning"][:6])
    return 0


if __name__ == "__main__":
    sys.exit(main())
