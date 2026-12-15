#!/usr/bin/env python3
"""Check whether the black frame after the auto quality downgrade is a lost WebGL context."""
import http.server
import os
import sys
import threading

_LIBS = [p for p in ("/workspace/.cache/nsslibs",
                     "/workspace/.libs/usr/lib/x86_64-linux-gnu") if os.path.isdir(p)]
if _LIBS:
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS)

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
PORT = 8211
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage"]


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS)
        page = b.new_context(viewport={"width": 960, "height": 540}).new_page()
        page.set_default_timeout(240000)
        page.on("console", lambda m: print("console:", m.type, m.text[:200]))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
        probe = """() => {
          const nb = window.NB051, r = nb.renderer;
          const gl = r.getContext();
          const lbl = [...document.querySelectorAll('[data-i18n]')].map(e => e.textContent).slice(0,4);
          return {lost: gl.isContextLost(), quality: nb.debug.state().quality, frames: nb.debug.frames(),
                  labels: lbl, pr: r.getPixelRatio(), size: [r.domElement.width, r.domElement.height],
                  tmSize: nb.pipeline.tonemap.target ? [nb.pipeline.tonemap.target.width, nb.pipeline.tonemap.target.height] : null};
        }"""
        for i in range(40):
            page.wait_for_timeout(1000)
            st = page.evaluate(probe)
            print(i, st, flush=True)
            if st["quality"] != "high":
                for j in range(3):
                    page.wait_for_timeout(1200)
                    print("  after", j, page.evaluate(probe), flush=True)
                break
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
