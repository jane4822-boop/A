import http.server, socketserver, threading, json, os, sys
_LIBS = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(s, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", 8183), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()

msgs, errs = [], []
with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--disable-dev-shm-usage"])
    ctx = b.new_context(viewport={"width": 1280, "height": 720})
    p = ctx.new_page()
    p.on("console", lambda m: msgs.append((m.type, m.text)))
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto("http://127.0.0.1:8183/index.html", wait_until="load")
    try:
        p.wait_for_function("() => window.NB051 && window.NB051.debug.frames() > 3", timeout=120000)
    except Exception as e:
        print("WAIT FAIL:", str(e)[:300])
    p.wait_for_timeout(3000)
    try:
        print("STATE:", json.dumps(p.evaluate("() => window.NB051.debug.state()"))[:1500])
    except Exception as e:
        print("STATE ERR", str(e)[:300])
    p.screenshot(path="shots/smoke.png")
    b.close()
print("ERRORS:", json.dumps(errs, ensure_ascii=False)[:2500])
print("CONSOLE:")
for t, m in msgs[:40]:
    print(" ", t, m[:500])
