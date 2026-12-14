import http.server, socketserver, threading, json, os, sys
_LIBS = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8195


class Hd(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(s, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), Hd)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
errs, msgs = [], []
with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"])
    ctx = b.new_context(viewport={"width": 800, "height": 500}, device_scale_factor=1)
    p = ctx.new_page()
    p.on("console", lambda m: msgs.append((m.type, m.text)))
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    p.wait_for_function("() => window.NB051 && window.NB051.debug.frames() > 3", timeout=150000)
    p.evaluate("() => window.NB051.debug.setTime('day')")
    p.wait_for_timeout(2500)
    # aerial
    p.evaluate("() => window.NB051.debug.aerial({position:[900, 2600, 4200], target:[-300, 0, -200], fov:58})")
    p.wait_for_timeout(1800)
    p.screenshot(path="shots/probe-aerial.png", timeout=120000)
    # near ground, look at beach from inland
    p.evaluate("""() => {
      window.NB051.debug.ground();
      window.NB051.debug.placeAt(-2400, -60, -1.9);
      window.NB051.debug.look(-1.9, -0.02);
    }""")
    p.wait_for_timeout(1500)
    p.screenshot(path="shots/probe-ground.png", timeout=120000)
    # terrain heights probe
    print("H:", json.dumps(p.evaluate("""() => {
      const t = window.NB051.world.terrain;
      const out = [];
      for (let z = -300; z <= 700; z += 100) out.push([z, +t.heightAt(-1860, z).toFixed(1), t.landAt(-1860, z)]);
      return out;
    }""")))
    b.close()
httpd.shutdown()
print("ERRORS", json.dumps(errs)[:400])
