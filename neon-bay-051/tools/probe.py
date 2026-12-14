import http.server, socketserver, threading, json, os, sys, time
_LIBS = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8193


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
    ctx = b.new_context(viewport={"width": 720, "height": 420}, device_scale_factor=1)
    p = ctx.new_page()
    p.on("console", lambda m: msgs.append((m.type, m.text)))
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    p.wait_for_function("() => window.NB051 && window.NB051.debug.frames() > 3", timeout=150000)
    p.evaluate("() => window.NB051.debug.setTime('day')")
    p.wait_for_timeout(2500)

    # 1. sky only, looking up
    p.evaluate("""() => {
      window.NB051.world.root.visible = false;
      window.NB051.pipeline.clouds.mesh.visible = false;
      const c = window.NB051.camera; c.position.set(0, 300, 0); c.lookAt(300, 900, 200); c.updateProjectionMatrix();
    }""")
    p.wait_for_timeout(1500)
    p.screenshot(path="shots/probe-sky.png", timeout=120000)

    # 2. sky + clouds
    p.evaluate("() => { window.NB051.pipeline.clouds.mesh.visible = true; }")
    p.wait_for_timeout(1200)
    p.screenshot(path="shots/probe-clouds.png", timeout=120000)

    # 3. world, no clouds, no fog
    p.evaluate("""() => {
      window.NB051.pipeline.clouds.mesh.visible = false;
      window.NB051.world.root.visible = true;
      window.NB051.pipeline.fog.setDensity(0);
      window.NB051.debug.ground();
      window.NB051.debug.placeAt(-1860,120,-1.758);
      window.NB051.debug.look(-1.758, 0.03);
    }""")
    p.wait_for_timeout(1500)
    p.screenshot(path="shots/probe-nofog.png", timeout=120000)

    # 4. world, fog on
    p.evaluate("""() => {
      window.NB051.pipeline.fog.setDensity(0.0003);
      window.NB051.debug.look(-1.758, 0.03);
    }""")
    p.wait_for_timeout(1200)
    p.screenshot(path="shots/probe-fog.png", timeout=120000)
    b.close()
httpd.shutdown()
print("ERRORS", json.dumps(errs)[:600])
for t, m in msgs[:10]:
    print(" ", t, m[:200])
