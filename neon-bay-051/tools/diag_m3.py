#!/usr/bin/env python3
"""Diagnose M3 darkness: same aerial vantage with tonemap quality 0/1/2 and SSAO/bloom off."""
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
OUT = "/workspace/browser"
PORT = 8203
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
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS)
        page = b.new_context(viewport={"width": 1280, "height": 720}).new_page()
        page.set_default_timeout(240000)
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=240000)
        page.evaluate("() => window.NB051.debug.setTime('day')")
        page.evaluate("() => window.NB051.debug.aerial({position:[900,3300,5200], target:[-300,0,-300], fov:56})")
        page.wait_for_timeout(2500)
        for q in (0, 1, 2):
            page.evaluate(f"() => {{ window.NB051.pipeline.tonemap.uniforms.quality.value={q}; }}")
            page.wait_for_timeout(1800)
            p = f"{OUT}/diag_m3_aerial_day_q{q}.png"
            page.screenshot(path=p)
            print("shot", p, os.path.getsize(p) // 1024, "KB")
        # expose per-material lighting facts
        print(page.evaluate("""() => {
          const nb = window.NB051, s = nb.scene, out = {};
          out.exposure = nb.pipeline.params.exposure;
          out.ambient = s.children.filter(o => o.isLight).map(o => o.type + ':' + (o.intensity || 0).toFixed(2));
          out.env = nb.scene.environment ? nb.scene.environment.constructor.name : null;
          out.envInt = nb.world.materials.ground.envMapIntensity;
          out.sea = nb.world.materials.sea.type;
          out.tonemap = Object.keys(nb.pipeline.tonemap.uniforms);
          const u = nb.pipeline.tonemap.uniforms;
          out.contactPresent = 'contact' in (nb.pipeline.tonemap.constructor.toString());
          return out;
        }"""))
        b.close()
    httpd.shutdown()


if __name__ == "__main__":
    main()
