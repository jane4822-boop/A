"""실제 키 입력만으로 한 번 플레이해 보는 스모크 테스트 (디버그 API는 상태 읽기용)."""
import http.server, socketserver, threading, os, json
from playwright.sync_api import sync_playwright
os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.libs/usr/lib/x86_64-linux-gnu")
ROOT = "/workspace/work/aigit/clay-side-rpg"
PORT = 8195
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()
socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--disable-dev-shm-usage"]
def frames(pg, n=2):
    f0 = pg.evaluate("() => window.CLAY.debug.frames()")
    pg.wait_for_function(f"() => window.CLAY.debug.frames() > {f0+n}", timeout=90000)
with sync_playwright() as pw:
    b = pw.chromium.launch(args=ARGS)
    pg = b.new_context(viewport={"width": 1280, "height": 720}).new_page()
    logs = []
    pg.on("console", lambda m: logs.append((m.type, m.text)))
    pg.on("pageerror", lambda e: logs.append(("pageerror", str(e))))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?lang=ko&q=low", wait_until="domcontentloaded")
    pg.wait_for_function("() => window.CLAY && window.CLAY.debug.ready", timeout=90000)
    frames(pg, 2)
    st = lambda: pg.evaluate("() => window.CLAY.debug.state()")
    print("title phase:", st()["phase"])
    pg.keyboard.press("Enter"); frames(pg, 3)
    print("started:", st()["phase"], st()["region"])
    # walk right with held key
    x0 = st()["hero"]["x"]
    pg.keyboard.down("ArrowRight")
    for _ in range(30):
        frames(pg, 1)
        if st()["hero"]["x"] > 4:
            break
    pg.keyboard.up("ArrowRight")
    frames(pg, 2)
    print("walked:", x0, "->", st()["hero"]["x"], "nearest", pg.evaluate("() => window.CLAY.debug.nearest()"))
    # E near keeper opens warehouse
    pg.keyboard.press("KeyE"); frames(pg, 2)
    print("E near npc ->", st()["panels"])
    pg.keyboard.press("Escape"); frames(pg, 1)
    print("esc closes ->", st()["panels"]["open"])
    # to the portal (x=8.5)
    pg.keyboard.down("ArrowRight")
    for _ in range(40):
        frames(pg, 1)
        if st()["hero"]["x"] > 8.2:
            break
    pg.keyboard.up("ArrowRight"); frames(pg, 2)
    print("at portal:", st()["hero"]["x"], pg.evaluate("() => window.CLAY.debug.nearest()"))
    pg.keyboard.press("KeyE"); frames(pg, 4)
    print("portal ->", st()["region"], "enemies", st()["enemies"])
    # fight: attack + skill
    pg.keyboard.down("ArrowRight")
    for _ in range(20):
        frames(pg, 1)
        if st()["enemies"] > 0:
            break
    pg.keyboard.up("ArrowRight")
    for i in range(24):
        pg.keyboard.press("KeyJ")
        frames(pg, 1)
        if i % 6 == 5:
            pg.keyboard.press("KeyL")
    pg.keyboard.press("KeyK"); frames(pg, 2)
    s = st()
    print("combat:", {"kills": s["hero"]["kills"], "hp": s["hero"]["hp"], "drops": s["profile"]["drops"], "orbs": s["orbs"], "streak": s["hero"]["streak"]})
    # potion + auto
    pg.keyboard.press("KeyQ"); frames(pg, 1)
    pg.keyboard.press("KeyF"); frames(pg, 1)
    print("auto on:", st()["auto"])
    for _ in range(20): frames(pg, 1)
    s = st()
    print("after auto:", {"kills": s["hero"]["kills"], "drops": s["profile"]["drops"], "decay": s["autoDecay"], "lvl": s["profile"]["level"]})
    pg.keyboard.press("KeyF"); frames(pg, 1)
    # back to village with scroll
    pg.keyboard.press("KeyR"); frames(pg, 4)
    print("scroll ->", st()["region"])
    # cash shop via B, then close
    pg.keyboard.press("KeyB"); frames(pg, 2)
    print("B ->", st()["panels"]["kind"])
    pg.keyboard.press("Escape"); frames(pg, 1)
    # boss gate check in field
    pg.keyboard.press("KeyE"); frames(pg, 3)  # portal at spawn? (village portal is at 8.5, hero at -18) -> odd
    print("E (no target) ->", st()["panels"]["kind"])
    pg.keyboard.press("Escape"); frames(pg, 1)
    print("ERRORS:", [l for l in logs if l[0] in ("error", "pageerror")][:6])
    b.close()
httpd.shutdown()
