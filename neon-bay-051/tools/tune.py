import http.server, socketserver, threading, json, os, sys
_LIBS = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8191
W, H = int(os.environ.get("QW", 900)), int(os.environ.get("QH", 520))
OUT = os.environ.get("QOUT", "shots/tune.png")


class Hd(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(s, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), Hd)
threading.Thread(target=httpd.serve_forever, daemon=True).start()

preset = os.environ.get("QTIME", "day")
setup = os.environ.get("QSETUP", "")
errs, msgs = [], []
with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--disable-dev-shm-usage"])
    ctx = b.new_context(viewport={"width": W, "height": H}, device_scale_factor=1)
    p = ctx.new_page()
    p.on("console", lambda m: msgs.append((m.type, m.text)))
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    p.wait_for_function("() => window.NB051 && window.NB051.debug.frames() > 3", timeout=150000)
    p.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
    p.wait_for_timeout(3000)
    if setup:
        print("SETUP:", json.dumps(p.evaluate(setup))[:600])
    p.screenshot(path=OUT, timeout=180000)
    print("state:", json.dumps(p.evaluate("() => window.NB051.debug.state()"))[:600])
    b.close()
httpd.shutdown()
print("ERRORS", json.dumps(errs)[:800])
for t, m in msgs[:12]:
    print(" ", t, m[:300])
