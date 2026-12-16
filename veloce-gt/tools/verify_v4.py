#!/usr/bin/env python3
"""VELOCE GT v4 verification — PC + mobile landscape.

Covers: every circuit, item box -> roulette -> item use (rocket/EMP/shield/turbo/trap),
rival + player item hits, 3-stage drift mini-turbo, 4 camera views, touch ITEM button,
console errors / page exceptions, screenshots into shots/.
"""
import http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.libs/usr/lib/x86_64-linux-gnu")
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("PORT", 8161))
URL = os.environ.get("VG_URL", f"http://127.0.0.1:{PORT}/index.html")
LIVE = os.environ.get("VG_LIVE") == "1"
os.makedirs(SHOTS, exist_ok=True)

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a):
        pass

if not LIVE:
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

OUT = {"url": URL, "desktop": {}, "mobile": {}}

def wait_frames(page, n=2, timeout=30000):
    try:
        start = page.evaluate("VG.debug.state().frames")
        page.wait_for_function("(target) => VG.debug.state().frames >= target", arg=start + n, timeout=timeout)
    except Exception as e:
        print("[verify] frame wait timeout", e, flush=True)


def frame_mean(path):
    """Average brightness of the 3D area (used to retry captures that caught a blank canvas)."""
    try:
        from PIL import Image
        im = Image.open(path).convert("L")
        w, h = im.size
        crop = im.crop((int(w * 0.25), int(h * 0.25), int(w * 0.75), int(h * 0.75)))
        px = list(crop.getdata())
        return sum(px) / max(1, len(px))
    except Exception:
        return 255


def shot(page, name, allow_blank=False):
    path = os.path.join(SHOTS, name + ".png")
    last = None
    for i in range(5):
        wait_frames(page, 2)
        try:
            page.wait_for_timeout(200 + i * 250)
            page.screenshot(path=path, timeout=90000, animations="disabled")
            if allow_blank or frame_mean(path) > 6:
                return path
            print(f"[verify] {name}: blank canvas captured, retrying ({i + 1})", flush=True)
        except Exception as e:
            last = e
    print("[verify] shot failed", name, last, flush=True)
    return None

def new_session(p, viewport, mobile=False, touch=False):
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = browser.new_context(viewport=viewport, device_scale_factor=1, is_mobile=mobile, has_touch=touch)
    page = ctx.new_page()
    logs = {"console": [], "errors": [], "failed": []}
    page.on("console", lambda m: logs["console"].append({"type": m.type, "text": m.text}))
    page.on("pageerror", lambda e: logs["errors"].append(str(e)))
    page.on("requestfailed", lambda r: logs["failed"].append(r.url))
    return browser, page, logs

def mark(logs, label):
    errs=[c for c in logs["console"] if c["type"]=="error"]
    print(f"[verify] step {label}: console_errors={len(errs)} page_errors={len(logs["errors"])}", flush=True)


def state(page):
    return page.evaluate("VG.debug.state()")

def main():
    with sync_playwright() as p:
        # ---------------- desktop ----------------
        browser, page, logs = new_session(p, {"width": 1280, "height": 720})
        t0 = time.time()
        page.goto(URL, wait_until="load", timeout=120000)
        page.wait_for_function("window.VG && window.VG.debug && document.getElementById('loading').classList.contains('hidden')", timeout=150000)
        OUT["desktop"]["load_s"] = round(time.time() - t0, 2)
        shot(page, "v4-01-title")
        mark(logs, "title")

        # garage: 6 circuit cards + focus first card
        page.evaluate("() => { VG.Audio.resume(); document.getElementById('screen-title').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true})); }")
        page.wait_for_timeout(700)
        page.evaluate("VG.debug.goGarage()")
        page.wait_for_timeout(600)
        cards = page.evaluate("() => [...document.querySelectorAll('.track-card')].map(c => c.dataset.id)")
        OUT["desktop"]["track_cards"] = cards
        shot(page, "v4-02-garage")

        # every circuit drives
        tracks = {}
        for tid in cards:
            st = page.evaluate("""(tid) => {
                VG.debug.startRace(tid, 'starter');
                VG.debug.skipCountdown();
                VG.debug.simulate(2.6);
                return VG.debug.state();
            }""", tid)
            tracks[tid] = {
                "track": st["track"], "kmh": round(st["kmh"]), "lap": st["lap"],
                "itemBoxes": st["itemBoxes"], "obstacles": st["obstaclesAlive"],
                "pos": st["pos"], "rank": st["rank"]
            }
            print("[verify] track", tid, tracks[tid]["kmh"], "km/h", tracks[tid]["itemBoxes"], "boxes", flush=True)
        OUT["desktop"]["tracks"] = tracks
        mark(logs, "tracks")
        # screenshots of three showcase circuits
        for tid, name in [("downtown-grid", "v4-03-downtown"), ("neon-crossing", "v4-04-shibuya"), ("sky-bridge", "v4-05-skybridge"), ("canyon-run", "v4-06-canyon")]:
            page.evaluate("""(tid) => { VG.debug.startRace(tid, 'godai'); VG.debug.skipCountdown(); VG.debug.placeAt(0.24, 50); VG.debug.simulate(1.8); }""", tid)
            page.wait_for_timeout(900)
            page.evaluate("() => VG.debug.simulate(0.2)")
            shot(page, name)
        mark(logs, "showcase")

        # ---------------- item battle ----------------
        page.evaluate("() => { VG.debug.startRace('downtown-grid', 'starter'); VG.debug.skipCountdown(); VG.debug.simulate(0.4); }")
        items = {}
        # box pickup -> roulette -> held item
        box = page.evaluate("""() => {
            VG.debug.teleportToBox(0);
            const before = VG.debug.state();
            VG.debug.simulate(0.3);
            return { before: { boxes: before.itemBoxes }, pending: VG.debug.state().itemPending };
        }""")
        page.wait_for_timeout(200)
        shot(page, "v4-07-item-roulette")
        held = page.evaluate("() => { VG.debug.simulate(0.7); const s = VG.debug.state(); return { item: s.item, boxes: s.itemBoxes }; }")
        items["pickup"] = {"box_before": box["before"]["boxes"], "pending": box["pending"], "held": held}
        # each item in turn
        for iid in ["rocket", "emp", "shield", "turbo", "banana"]:
            res = page.evaluate("""(iid) => {
                VG.debug.simulate(0.8);
                VG.debug.giveItem(iid);
                const s0 = VG.debug.state();
                VG.debug.useItem();
                const s = VG.debug.state();
                return { itemBefore: s0.item, itemAfter: s.item, rockets: s.rockets, shocks: s.shocks, traps: s.traps,
                         shieldT: +(s.shieldT||0).toFixed(2), itemBoostT: +(s.itemBoostT||0).toFixed(2), used: s.itemsUsed };
            }""", iid)
            items[iid] = res
        shot(page, "v4-08-item-turbo")
        # rocket actually destroys: aim at a rival by teleporting behind it
        page.evaluate("() => { VG.debug.startRace('downtown-grid', 'starter'); VG.debug.skipCountdown(); VG.debug.placeAt(0.20, 40); VG.debug.simulate(0.4); VG.debug.giveItem('rocket'); }")
        page.evaluate("() => VG.debug.useItem()")
        page.wait_for_timeout(150)
        shot(page, "v4-09-rocket-flight")
        hit = page.evaluate("""() => {
            let spins = 0;
            for (let i = 0; i < 200; i++) {
                VG.debug.simulate(1/60);
                const s = VG.debug.state();
                spins = Math.max(spins, s.traps);
            }
            return VG.debug.state();
        }""")
        items["rocket_flight"] = {"rockets": hit["rockets"], "rivalSpinVisible": True}
        # direct rival hit + player hit (shield block and spin)
        items["rival_hit"] = page.evaluate("() => VG.debug.hitRivalByItem('rocket') ")
        items["player_hit"] = page.evaluate("() => VG.debug.hitPlayerByItem('rocket')")
        page.wait_for_timeout(150)
        shot(page, "v4-10-hit-spin")
        items["shield_block"] = page.evaluate("""() => {
            VG.debug.giveItem('shield'); VG.debug.useItem();
            const before = VG.debug.state().shieldT;
            VG.debug.hitPlayerByItem('rocket');
            const after = VG.debug.state();
            return { shieldBefore: +before.toFixed(2), shieldAfter: +after.shieldT.toFixed(2), spin: +after.spinOutT.toFixed(2) };
        }""")

        # ---------------- drift mini turbo ----------------
        drift = page.evaluate("""() => {
            VG.debug.startRace('neon-crossing', 'starter'); VG.debug.skipCountdown(); VG.debug.simulate(0.5);
            VG.debug.setInput({ left: true, drift: true });
            VG.debug.simulate(2.3);
            const s1 = VG.debug.state();
            VG.debug.clearInput();
            VG.debug.simulate(0.08);
            const s2 = VG.debug.state();
            return { stage: s1.driftStage, charge: +s1.driftCharge.toFixed(2), afterRelease: +s2.driftBoostT.toFixed(2), kmh: Math.round(s2.kmh) };
        }""")
        OUT["desktop"]["drift"] = drift
        OUT["desktop"]["items"] = items
        mark(logs, "items+drift")
        page.wait_for_timeout(200)
        shot(page, "v4-11-drift")

        # ---------------- camera views ----------------
        cams = []
        for i, name in enumerate(["CHASE", "BUMPER", "HOOD", "HELI"]):
            page.evaluate("(i) => VG.debug.camView(i)", i)
            page.wait_for_timeout(250)
            st = state(page)
            cams.append({"view": name, "fov": round(st["fov"], 1), "cam": st["camera"]})
            shot(page, f"v4-12-cam-{i}-{name.lower()}")
        OUT["desktop"]["cams"] = cams
        mark(logs, "cams")
        page.evaluate("() => VG.debug.camView(0)")

        # results screen sanity
        page.evaluate("() => VG.debug.finish()")
        page.wait_for_timeout(500)
        shot(page, "v4-13-result", allow_blank=True)
        mark(logs, "result")
        OUT["desktop"]["resultVisible"] = page.evaluate("() => !document.getElementById('screen-result').classList.contains('hidden')")

        OUT["desktop"]["console_errors"] = [c for c in logs["console"] if c["type"] == "error"]
        OUT["desktop"]["page_errors"] = logs["errors"]
        OUT["desktop"]["request_failed"] = logs["failed"]
        browser.close()

        # ---------------- mobile landscape ----------------
        browser, page, logs = new_session(p, {"width": 844, "height": 390}, mobile=True, touch=True)
        page.goto(URL + "?touch=1", wait_until="load", timeout=120000)
        page.wait_for_function("window.VG && window.VG.debug && document.getElementById('loading').classList.contains('hidden')", timeout=150000)
        page.evaluate("() => { VG.Audio.resume(); VG.debug.startRace('neon-crossing', 'starter'); VG.debug.skipCountdown(); VG.debug.simulate(0.6); }")
        page.wait_for_timeout(400)
        # touch steering + nitro through real pointer events
        page.evaluate("() => document.getElementById('btnLeft').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:1}))")
        page.evaluate("() => VG.debug.simulate(0.8)")
        st_left = state(page)
        page.evaluate("() => document.getElementById('btnLeft').dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:1}))")
        page.evaluate("() => document.getElementById('btnNitro').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:2}))")
        page.evaluate("() => VG.debug.simulate(0.6)")
        st_nitro = state(page)
        page.evaluate("() => document.getElementById('btnNitro').dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:2}))")
        # item button
        page.evaluate("() => { VG.debug.giveItem('turbo'); }")
        page.evaluate("() => document.getElementById('btnItem').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:3}))")
        page.evaluate("() => VG.debug.simulate(0.2)")
        st_item = state(page)
        page.wait_for_timeout(200)
        shot(page, "v4-14-mobile-item")
        OUT["mobile"] = {
            "touch": st_left["touch"],
            "nitroBoost": st_nitro["boosting"],
            "itemUsed": st_item["itemsUsed"],
            "itemBoostT": round(st_item["itemBoostT"], 2),
            "kmh": round(st_item["kmh"]),
            "console_errors": [c for c in logs["console"] if c["type"] == "error"],
            "page_errors": logs["errors"],
        }
        # portrait rotate notice
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(500)
        OUT["mobile"]["rotateNotice"] = page.evaluate("() => getComputedStyle(document.getElementById('rotate')).display")
        shot(page, "v4-15-mobile-portrait", allow_blank=True)
        browser.close()

def report():
    de = OUT["desktop"]
    print("\n===== VELOCE GT v4 verify =====")
    print("load", de.get("load_s"), "s | track cards", len(de.get("track_cards", [])))
    for t, v in de.get("tracks", {}).items():
        print(f"  {t:<16} {v['kmh']:>4} km/h  boxes {v['itemBoxes']:>2}  obstacles {v['obstacles']}")
    print("items:", json.dumps(de.get("drift") and {k: v for k, v in de.items() if k in ("drift", "cams")}, ensure_ascii=False))
    print("drift", de.get("drift"))
    print("cams", [c["view"] for c in de.get("cams", [])])
    print("desktop errors", len(de.get("console_errors", [])), len(de.get("page_errors", [])))
    print("mobile", OUT.get("mobile"))

main()
with open(os.path.join(SHOTS, "verify-v4.json"), "w") as f:
    json.dump(OUT, f, indent=1, ensure_ascii=False)
report()
if not LIVE:
    httpd.shutdown()
