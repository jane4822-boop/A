#!/usr/bin/env python3
"""VELOCE GT v4 — live public site check (https://veloce-gt.ggjhb12.chatgpt.site/)."""
import json, os, time
os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.libs/usr/lib/x86_64-linux-gnu")
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots")
BASE = os.environ.get("VG_BASE", "https://veloce-gt.ggjhb12.chatgpt.site")
URL = BASE + "/index.html"
OUT = {"url": BASE, "desktop": {}, "mobile": {}}

def shot(page, name):
    path = os.path.join(SHOTS, name + ".png")
    for i in range(4):
        try:
            page.wait_for_timeout(300 + i * 350)
            page.screenshot(path=path, timeout=90000, animations="disabled")
            return
        except Exception as e:
            last = e
    print("[live] shot failed", name, last, flush=True)

def wait_frames(page, n=2):
    try:
        s = page.evaluate("VG.debug.state().frames")
        page.wait_for_function("(t) => VG.debug.state().frames >= t", arg=s + n, timeout=30000)
    except Exception:
        pass

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1280, "height": 720})
        errs, failed = [], []
        pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("PAGE " + str(e)))
        pg.on("requestfailed", lambda r: failed.append(r.url))
        t0 = time.time()
        pg.goto(URL, wait_until="load", timeout=120000)
        pg.wait_for_function("window.VG && window.VG.debug && document.getElementById('loading').classList.contains('hidden')", timeout=150000)
        OUT["desktop"]["load_s"] = round(time.time() - t0, 2)
        wait_frames(pg, 2)
        shot(pg, "live-v4-01-title")
        tracks = {}
        for t in ["neon-harbor", "midnight-tunnel", "downtown-grid", "sky-bridge", "neon-crossing", "canyon-run"]:
            st = pg.evaluate("""(t) => { VG.debug.startRace(t, 'starter'); VG.debug.skipCountdown(); VG.debug.simulate(2.4); return VG.debug.state(); }""", t)
            tracks[t] = {"kmh": round(st["kmh"]), "boxes": st["itemBoxes"], "obstacles": st["obstaclesAlive"], "mode": st["mode"]}
            print("[live]", t, tracks[t], flush=True)
        OUT["desktop"]["tracks"] = tracks
        # item battle
        pg.evaluate("() => { VG.debug.startRace('downtown-grid', 'starter'); VG.debug.skipCountdown(); VG.debug.simulate(0.4); }")
        it = pg.evaluate("""() => {
            VG.debug.teleportToBox(0); VG.debug.simulate(0.9);
            const held = VG.debug.state();
            const out = { pending: held.itemPending, held: held.item };
            for (const id of ['rocket','emp','shield','turbo','banana']) {
                VG.debug.simulate(0.9);
                VG.debug.giveItem(id);
                VG.debug.useItem();
                const s = VG.debug.state();
                out[id] = { rockets: s.rockets, shocks: s.shocks, traps: s.traps, shield: +s.shieldT.toFixed(2), boost: +s.itemBoostT.toFixed(2), used: s.itemsUsed };
            }
            out.hitRival = VG.debug.hitRivalByItem('rocket');
            out.hitPlayer = VG.debug.hitPlayerByItem('rocket');
            return out;
        }""")
        OUT["desktop"]["items"] = it
        print("[live] items", it, flush=True)
        wait_frames(pg, 2)
        shot(pg, "live-v4-02-items")
        dr = pg.evaluate("""() => {
            VG.debug.startRace('neon-crossing','starter'); VG.debug.skipCountdown(); VG.debug.simulate(0.5);
            VG.debug.setInput({left:true, drift:true}); VG.debug.simulate(2.3);
            const a = VG.debug.state(); VG.debug.clearInput(); VG.debug.simulate(0.08);
            return { stage: a.driftStage, charge: +a.driftCharge.toFixed(2), boost: +VG.debug.state().driftBoostT.toFixed(2) };
        }""")
        OUT["desktop"]["drift"] = dr
        print("[live] drift", dr, flush=True)
        cams = []
        for i, name in enumerate(["CHASE", "BUMPER", "HOOD", "HELI"]):
            pg.evaluate("(i) => VG.debug.camView(i)", i)
            wait_frames(pg, 1)
            cams.append(name)
            if i in (0, 2):
                shot(pg, f"live-v4-03-cam-{name.lower()}")
        OUT["desktop"]["cams"] = cams
        OUT["desktop"]["console_errors"] = errs[:]
        OUT["desktop"]["request_failed"] = failed
        b.close()

        # mobile landscape
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = b.new_context(viewport={"width": 844, "height": 390}, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        errs2 = []
        pg.on("console", lambda m: errs2.append(m.text[:200]) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs2.append("PAGE " + str(e)))
        pg.goto(URL + "?touch=1", wait_until="load", timeout=120000)
        pg.wait_for_function("window.VG && window.VG.debug", timeout=150000)
        pg.evaluate("() => { VG.Audio.resume(); VG.debug.startRace('sky-bridge','starter'); VG.debug.skipCountdown(); VG.debug.simulate(0.6); }")
        pg.evaluate("() => document.getElementById('btnLeft').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1}))")
        pg.evaluate("() => VG.debug.simulate(0.6)")
        st = pg.evaluate("VG.debug.state()")
        pg.evaluate("() => document.getElementById('btnLeft').dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}))")
        pg.evaluate("() => { VG.debug.giveItem('turbo'); }")
        pg.evaluate("() => document.getElementById('btnItem').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:3}))")
        pg.evaluate("() => VG.debug.simulate(0.2)")
        st2 = pg.evaluate("VG.debug.state()")
        shot(pg, "live-v4-04-mobile")
        OUT["mobile"] = {"touch": st["touch"], "kmh": round(st2["kmh"]), "itemUsed": st2["itemsUsed"], "boost": round(st2["itemBoostT"], 2), "console_errors": errs2}
        b.close()

main()
with open(os.path.join(SHOTS, "verify-live-v4.json"), "w") as f:
    json.dump(OUT, f, indent=1, ensure_ascii=False)
print("desktop errors", len(OUT["desktop"]["console_errors"]), "failed", len(OUT["desktop"]["request_failed"]))
print("mobile", OUT["mobile"])
