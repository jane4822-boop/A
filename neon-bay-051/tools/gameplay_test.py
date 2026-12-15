#!/usr/bin/env python3
"""Gameplay stability: time presets + camera toggle (C) + board/drive, black-frame check."""
import http.server
import os
import sys
import threading

_LIBS = [p for p in ("/workspace/.cache/nsslibs",
                     "/workspace/.libs/usr/lib/x86_64-linux-gnu") if os.path.isdir(p)]
if _LIBS:
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS)

from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
PORT = 8209
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--no-sandbox", "--disable-dev-shm-usage"]


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


def lum(p):
    im = np.asarray(Image.open(p).convert("L")).astype(float)
    return round(im.mean(), 1)


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    res, errs = [], []
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS)
        page = b.new_context(viewport={"width": 960, "height": 540}).new_page()
        page.set_default_timeout(240000)
        page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        page.on("console", lambda m: errs.append("console:" + m.text[:200]) if m.type == "error" else None)
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=240000)
        seq = [("day", None), ("sunset", "KeyC"), ("night", "KeyC"),
               ("blue", None), ("morning", "KeyC"), ("night", "KeyC")]
        for i, (preset, key) in enumerate(seq):
            if key:
                page.keyboard.press(key)
            page.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
            f0 = page.evaluate("() => window.NB051.debug.frames()")
            page.wait_for_function(f"() => window.NB051.debug.frames() > {f0}+1", timeout=120000)
            page.wait_for_timeout(700)
            p = f"/workspace/browser/gp_{i}.png"
            try:
                page.screenshot(path=p)
            except Exception:
                page.wait_for_timeout(2000)
                page.screenshot(path=p)
            st = page.evaluate("() => window.NB051.debug.state()")
            res.append((i, preset, key, lum(p), st["player"]["camMode"], st["quality"]))
        b.close()
    srv.shutdown()
    for r in res:
        print("step", r)
    print("errors:", errs[:5])


if __name__ == "__main__":
    main()
