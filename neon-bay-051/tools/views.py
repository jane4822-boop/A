import http.server, socketserver, threading, json, os, sys
_LIBS = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8197


class Hd(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(s, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), Hd)
threading.Thread(target=httpd.serve_forever, daemon=True).start()

errs, msgs = [], []
VIEWS = json.loads(os.environ.get("VIEWS", "[]"))
with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"])
    ctx = b.new_context(viewport={"width": 900, "height": 520}, device_scale_factor=1)
    p = ctx.new_page()
    p.on("console", lambda m: msgs.append((m.type, m.text)))
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    p.wait_for_function("() => window.NB051 && window.NB051.debug.frames() > 3", timeout=150000)
    for v in VIEWS:
        preset = v.get("time", "day")
        p.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
        if "gain" in v:
            p.evaluate(f"() => {{ window.NB051.pipeline.sky.uniforms.uGain.value = {v['gain']}; }}")
        if "exposure" in v:
            p.evaluate(f"() => {{ window.NB051.pipeline.tonemap.setExposure({v['exposure']}); }}")
        if "light" in v:
            p.evaluate(f"() => {{ window.NB051.pipeline.sun.params.lightIntensity = {v['light']}; }}")
        if "cam" in v:
            p.evaluate(f"() => window.NB051.debug.camera('{v['cam']}')")
        if "aerial" in v:
            p.evaluate(f"() => window.NB051.debug.aerial({json.dumps(v['aerial'])})")
        else:
            p.evaluate("() => window.NB051.debug.ground()")
            p.evaluate(f"() => window.NB051.debug.placeAt({v.get('x', -1860)}, {v.get('z', 120)}, {v.get('yaw', -1.758)})")
            p.evaluate(f"() => window.NB051.debug.look({v.get('yaw', -1.758)}, {v.get('pitch', 0.02)})")
        p.wait_for_timeout(v.get("wait", 2600))
        p.screenshot(path=v["out"], timeout=180000)
        print("saved", v["out"])
    b.close()
httpd.shutdown()
print("ERRORS", json.dumps(errs)[:400])
