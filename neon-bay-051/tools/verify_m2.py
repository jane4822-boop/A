#!/usr/bin/env python3
"""NEON BAY 051 — M2 headless verification (Chromium + SwiftShader WebGL).

Phases (kept separate because SwiftShader renders this world slowly):
  pc      → PC 1280x720: console errors, fleet 5 types on real world.json roads,
            melee combo, pistol fire (Q), ADS middle-click + wheel zoom,
            vehicle enter/exit (V), screenshots neon_bay_m2_pc / _vehicle
  mobile  → landscape 844x390 touch: console errors, HUD button overlap map,
            screenshot neon_bay_m2_mobile
  report  → merges shots/verify-m2-*.json, exits 1 on any console/page error

Usage: python3 tools/verify_m2.py pc|mobile|report
"""
import http.server
import json
import os
import socketserver
import sys
import threading
import time

_LIBS_CANDIDATES = [
    "/workspace/.cache/nsslibs",
    "/workspace/.libs/usr/lib/x86_64-linux-gnu",
    "/workspace/tmp/chromedeps/root/usr/lib/x86_64-linux-gnu",
]
_LIBS = [p for p in _LIBS_CANDIDATES if os.path.isdir(p)]
if _LIBS:
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS + ([os.environ["LD_LIBRARY_PATH"]] if os.environ.get("LD_LIBRARY_PATH") else []))

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots")
OUT = "/workspace/browser"
PORT = 8191
URL = f"http://127.0.0.1:{PORT}/index.html"
ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
]

os.makedirs(SHOTS, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def log(msg):
    print("[m2]", msg, flush=True)


def attach(page, sink):
    page.on("console", lambda m: sink["console"].append({"type": m.type, "text": m.text}))
    page.on("pageerror", lambda e: sink["errors"].append(str(e)))


def wait_ready(page, frames=6, extra_ms=1200):
    page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=180000)
    page.wait_for_function(f"() => window.NB051.debug.frames() > {frames}", timeout=180000)
    page.wait_for_timeout(extra_ms)


def shot(page, name, sink):
    """Save into /workspace/browser (deliverable) and the project shots/ dir."""
    paths = [os.path.join(OUT, name + ".png"), os.path.join(SHOTS, name.replace("neon_bay_m2_", "m2-") + ".png")]
    last = None
    for attempt in range(3):
        try:
            page.wait_for_timeout(500 + attempt * 800)
            page.screenshot(path=paths[0], animations="disabled", timeout=180000)
            size = os.path.getsize(paths[0])
            if size < 60000:
                raise RuntimeError(f"blank frame ({size} bytes)")
            import shutil
            shutil.copyfile(paths[0], paths[1])
            sink["shots"].append(paths[0])
            log(f"shot {paths[0]} ({size // 1024} KB)")
            return paths[0]
        except Exception as exc:
            last = exc
    sink.setdefault("shot_failures", []).append({"name": name, "error": str(last)[:300]})
    log(f"SHOT FAILED {name}: {last}")
    return None


def new_page(pw, width, height, mobile=False, dsf=1):
    browser = pw.chromium.launch(args=ARGS)
    kw = {"viewport": {"width": width, "height": height}, "device_scale_factor": dsf}
    if mobile:
        kw.update(is_mobile=True, has_touch=True,
                  user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Mobile Safari/537.36")
    ctx = browser.new_context(**kw)
    page = ctx.new_page()
    page.set_default_timeout(180000)
    return browser, ctx, page


def step(page, seconds, dt=0.05):
    n = max(1, int(round(seconds / dt)))
    page.evaluate(f"() => {{ for (let i = 0; i < {n}; i++) window.NB051.debug.step({dt}); }}")


def mark(sink, key, value):
    sink[key] = value
    log(f"[{key}] " + json.dumps(value, ensure_ascii=False)[:400])


def phase_pc(pw):
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 1280, 720)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    st = page.evaluate("() => window.NB051.debug.state()")
    sink["boot"] = st
    sink["title"] = page.title()
    sink["webgl2"] = page.evaluate("() => !!document.createElement('canvas').getContext('webgl2')")
    log(f"title={sink['title']!r} webgl2={sink['webgl2']} world={st['world']}")

    # ---------- fleet: 5 vehicle types placed on the real OSM/VWorld roads ----
    sink["fleet"] = page.evaluate("""() => {
      const cars = window.NB051.player.city.fleet.cars;
      const types = {};
      let onRoad = 0;
      const roads = window.NB051.world.data ? null : null;
      for (const c of cars) {
        types[c.type] = (types[c.type] || 0) + 1;
        // car must sit on a road polyline of the real data set (route came from data.roads)
        if (c.route && c.route.len > 24 && c.route.w >= 6) onRoad++;
      }
      return {
        total: cars.length,
        types,
        distinct: Object.keys(types).length,
        missing: [0,1,2,3,4].filter(t => !types[t]),
        onRoad,
        sample: cars.slice(0, 12).map(c => ({type: c.type, len: +c.length.toFixed(2),
          pos: [+c.root.position.x.toFixed(1), +c.root.position.y.toFixed(1), +c.root.position.z.toFixed(1)],
          visible: c.root.visible})),
      };
    }""")
    sink["fleet_labels"] = page.evaluate("""() => [0,1,2,3,4].map(t => window.NB051.hud.root.ownerDocument.defaultView.__NB_t ? null : null)""")
    sink["fleet_labels"] = page.evaluate("""() => {
      const bar = document.querySelector('.m2');
      return bar ? bar.querySelector('output').textContent : null;
    }""")
    log(f"fleet total={sink['fleet']['total']} types={sink['fleet']['types']} missing={sink['fleet']['missing']} onRoad={sink['fleet']['onRoad']}")

    # ---------- find a spot: player next to the nearest car of each interesting type
    setup = page.evaluate("""() => {
      const NB = window.NB051, cars = NB.player.city.fleet.cars;
      // nearest car to the 광안리 spawn
      const sp = NB.player.position.clone();
      let best = null, bd = Infinity;
      for (const c of cars) {
        const d = c.root.position.distanceTo(sp);
        if (d < bd) { bd = d; best = c; }
      }
      const c = best;
      // stand 9 m to the side/behind the car, facing it
      const q = c.root.quaternion;
      const off = new NB.THREE.Vector3(5.5, 0, 8.5).applyQuaternion(q);
      const x = c.root.position.x + off.x, z = c.root.position.z + off.z;
      const yaw = Math.atan2(-(c.root.position.x - x), -(c.root.position.z - z));
      NB.debug.placeAt(x, z, yaw);
      NB.debug.camera('third');
      return {type: c.type, dist: +bd.toFixed(1), pos: [x, z], yaw};
    }""")
    sink["setup"] = setup
    log(f"setup near car type={setup['type']} at {setup['pos']}")
    step(page, 1.0)
    page.wait_for_timeout(1500)
    shot(page, "neon_bay_m2_pc", sink)

    # ---------- melee combo (3-hit) -----------------------------------------
    box = page.evaluate("() => { const r = document.getElementById('view').getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2}; }")
    page.mouse.move(box["x"], box["y"])
    combo = []
    for i in range(3):
        page.mouse.down()
        page.mouse.up()
        step(page, 0.06)
        combo.append(page.evaluate("() => ({chain: window.NB051.player.city.chain, armed: window.NB051.player.city.armed, cool: +window.NB051.player.city.cool.toFixed(2)})"))
        step(page, 0.4)
    sink["melee_combo"] = combo
    log(f"melee combo chains={[c['chain'] for c in combo]}")

    # ---------- weapon swap (Q) + pistol fire --------------------------------
    page.keyboard.press("KeyQ")
    step(page, 0.06)
    armed = page.evaluate("() => ({armed: window.NB051.player.city.armed, gunVisible: window.NB051.player.city.actor.gun.visible})")
    page.mouse.down()
    page.mouse.up()
    step(page, 0.05)
    fired = page.evaluate("""() => ({kick: +window.NB051.player.city.p.kick.toFixed(2),
      cool: +window.NB051.player.city.cool.toFixed(2),
      flash: window.NB051.player.city.actor.flash.visible,
      hit: +window.NB051.player.city.hit.toFixed(2),
      label: document.querySelector('.m2 output').textContent.trim()})""")
    step(page, 0.5)
    sink["weapon"] = {"armed": armed, "fired": fired}
    log(f"weapon armed={armed} fired={fired}")

    # ---------- ADS: middle click toggle + wheel zoom ------------------------
    def middle_click():
        page.evaluate("""() => {
          const c = document.getElementById('view');
          const r = c.getBoundingClientRect();
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          c.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerId: 40, pointerType: 'mouse', button: 1, buttons: 4, clientX: x, clientY: y}));
          c.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 40, pointerType: 'mouse', button: 1, buttons: 0, clientX: x, clientY: y}));
        }""")

    ads0 = page.evaluate("() => ({ads: window.NB051.player.ads, zoom: window.NB051.player.zoom, fov: +window.NB051.player.camera.fov.toFixed(1)})")
    middle_click()
    step(page, 0.05)
    ads1 = page.evaluate("() => ({ads: window.NB051.player.ads, zoom: window.NB051.player.zoom, fov: +window.NB051.player.camera.fov.toFixed(1)})")
    page.mouse.wheel(0, -120)   # scroll up -> zoom in
    step(page, 0.05)
    ads2 = page.evaluate("() => ({ads: window.NB051.player.ads, zoom: window.NB051.player.zoom, fov: +window.NB051.player.camera.fov.toFixed(1)})")
    page.mouse.wheel(0, 240)    # scroll down -> zoom out
    step(page, 0.05)
    ads3 = page.evaluate("() => ({ads: window.NB051.player.ads, zoom: window.NB051.player.zoom, fov: +window.NB051.player.camera.fov.toFixed(1)})")
    sink["ads"] = {"before": ads0, "after_middle_click": ads1, "wheel_up": ads2, "wheel_down": ads3}
    log(f"ads {sink['ads']}")
    # back to hip
    middle_click()
    step(page, 0.05)

    # ---------- mobile HUD button visibility on desktop (should be hidden) ---
    sink["pc_nav_display"] = page.evaluate("() => getComputedStyle(document.querySelector('.m2 nav')).display")

    sink["render"] = page.evaluate("() => ({calls: window.NB051.renderer.info.render.calls, tris: window.NB051.renderer.info.render.triangles, textures: window.NB051.renderer.info.memory.textures, geometries: window.NB051.renderer.info.memory.geometries})")
    f0 = page.evaluate("() => window.NB051.debug.frames()")
    t0 = time.time()
    page.wait_for_timeout(3000)
    f1 = page.evaluate("() => window.NB051.debug.frames()")
    sink["fps_swiftshader"] = round((f1 - f0) / (time.time() - t0), 2)
    sink["console_errors"] = [c for c in sink["console"] if c["type"] == "error"]
    sink["warning_count"] = len([c for c in sink["console"] if c["type"] == "warning"])
    log(f"fps(swiftshader)={sink['fps_swiftshader']} render={sink['render']} console_errors={len(sink['console_errors'])} page_errors={len(sink['errors'])}")
    ctx.close()
    browser.close()
    return sink


def phase_vehicle(pw):
    """Vehicle enter / drive / exit on the real road network, in its own page
    (SwiftShader keeps a 1280x720 world page alive only so long)."""
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 1280, 720)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)

    # ---------- vehicle enter / exit (V) ------------------------------------
    page.evaluate("""() => {
      const NB = window.NB051, cars = NB.player.city.fleet.cars;
      // prefer the longest route so the drive stays on the real road
      let best = null, bl = 0;
      for (const c of cars) if ((c.type === 3 || c.type === 4 || c.type === 1) && c.route.len > bl) { bl = c.route.len; best = c; }
      if (!best) best = cars[0];
      const c = best;
      NB.debug.placeAt(c.root.position.x + 1.0, c.root.position.z + 2.4, c.root.rotation.y);
      NB.debug.camera('third');
      return {type: c.type, routeLen: +c.route.len.toFixed(0), dir: c.dir};
    }""")
    step(page, 0.2)
    near = page.evaluate("() => { const n = window.NB051.player.city.nearest(); return {d: +n.d.toFixed(2), type: n.car ? n.car.type : null, label: document.querySelector('.m2 output').textContent.trim(), boardBtn: document.querySelector('#board').textContent}; }")
    page.keyboard.press("KeyV")
    step(page, 0.1)
    enter = page.evaluate("() => ({mode: window.NB051.player.mode, riding: !!window.NB051.player.ride, type: window.NB051.player.ride && window.NB051.player.ride.type, boardBtn: document.querySelector('#board').textContent, output: document.querySelector('.m2 output').textContent.trim()})")
    page.keyboard.down("KeyW")
    step(page, 0.9)
    # force the HUD readout to refresh (headless renders too few real frames for its 0.5 s tick)
    page.evaluate("() => window.NB051.hud.update(0.6)")
    drive = page.evaluate("() => ({mode: window.NB051.player.mode, kmh: window.NB051.debug.state().player.kmh, pos: window.NB051.debug.state().player.pos, hud: document.querySelector('#hud-speed').textContent, hud_pos: document.querySelector('#hud-pos').textContent, place: document.querySelector('#hud-place-value').textContent})")
    page.wait_for_timeout(1200)
    page.evaluate("() => window.NB051.hud.update(0.6)")
    shot(page, "neon_bay_m2_vehicle", sink)
    page.keyboard.up("KeyW")
    page.keyboard.press("KeyV")
    step(page, 0.1)
    exitst = page.evaluate("() => ({mode: window.NB051.player.mode, riding: !!window.NB051.player.ride, boardBtn: document.querySelector('#board').textContent, pos: window.NB051.debug.state().player.pos})")
    sink["vehicle"] = {"near": near, "enter": enter, "drive": drive, "exit": exitst}
    log(f"vehicle near={near} enter={enter} drive={drive} exit={exitst}")

    sink["console_errors"] = [c for c in sink["console"] if c["type"] == "error"]
    sink["warning_count"] = len([c for c in sink["console"] if c["type"] == "warning"])
    log(f"vehicle phase console_errors={len(sink['console_errors'])} page_errors={len(sink['errors'])}")
    ctx.close()
    browser.close()
    return sink


def phase_regression(pw):
    """M1 must still work after the M2 overwrite: time presets, tonemap, camera,
    help sheet, i18n (all 5 locales) — on the same real world data."""
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 960, 540)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    out = {}
    for key, expect in [("Digit1", "morning"), ("Digit2", "day"), ("Digit3", "sunset"), ("Digit4", "night")]:
        page.keyboard.press(key)
        page.wait_for_timeout(250)
        out[key] = page.evaluate("() => window.NB051.debug.state().time")
        out[key + "_expect"] = expect
    page.keyboard.press("Digit2")
    page.wait_for_timeout(200)
    tm0 = page.evaluate("() => window.NB051.debug.state().tonemap")
    page.keyboard.press("KeyT")
    page.wait_for_timeout(200)
    tm1 = page.evaluate("() => window.NB051.debug.state().tonemap")
    out["tonemap"] = [tm0, tm1]
    cam0 = page.evaluate("() => window.NB051.debug.state().player.camMode")
    page.keyboard.press("KeyC")
    page.wait_for_timeout(200)
    cam1 = page.evaluate("() => window.NB051.debug.state().player.camMode")
    out["camera"] = [cam0, cam1]
    page.keyboard.press("KeyC")
    h0 = page.evaluate("() => window.NB051.debug.helpVisible()")
    page.keyboard.press("KeyH")
    page.wait_for_timeout(200)
    h1 = page.evaluate("() => window.NB051.debug.helpVisible()")
    page.keyboard.press("KeyH")
    out["help"] = [h0, h1]
    # language cycle through every locale, checking HUD + meta rewrite each time
    langs = {}
    for loc in ["en", "ja", "es", "pt-BR", "ko"]:
        info = page.evaluate("async (l) => { await window.NB051.debug.lang(l); return {locale: window.NB051.debug.state().locale, title: document.title, sub: document.getElementById('boot-sub') ? document.getElementById('boot-sub').textContent : null, swap: document.querySelector('#swap').textContent, fire: document.querySelector('#fire').textContent, attribution: document.querySelector('.hud-footer').textContent.slice(0, 40)}; }", loc)
        langs[loc] = info
    out["langs"] = langs
    # in-app L key cycles on from ko -> en
    page.keyboard.press("KeyL")
    page.wait_for_timeout(500)
    out["keyL_locale"] = page.evaluate("() => window.NB051.debug.state().locale")
    page.evaluate("async () => await window.NB051.debug.lang('ko')")
    # HUD time button click still works
    page.click('[data-time="sunset"]')
    page.wait_for_timeout(300)
    out["hud_time_click"] = page.evaluate("() => window.NB051.debug.state().time")
    sink["regression"] = out
    sink["console_errors"] = [c for c in sink["console"] if c["type"] == "error"]
    sink["warning_count"] = len([c for c in sink["console"] if c["type"] == "warning"])
    log("regression " + json.dumps(out, ensure_ascii=False)[:900])
    log(f"regression console_errors={len(sink['console_errors'])} page_errors={len(sink['errors'])}")
    ctx.close()
    browser.close()
    return sink


def phase_mobile(pw):
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 844, 390, mobile=True, dsf=2)
    attach(page, sink)
    page.goto(URL + "?lang=ko", wait_until="domcontentloaded")
    wait_ready(page)
    sink["boot"] = page.evaluate("() => window.NB051.debug.state().player")
    sink["viewport"] = page.evaluate("() => ({w: innerWidth, h: innerHeight, dpr: devicePixelRatio})")
    page.evaluate("""() => {
      const NB = window.NB051, cars = NB.player.city.fleet.cars;
      const sp = NB.player.position.clone();
      let best = null, bd = Infinity;
      for (const c of cars) { const d = c.root.position.distanceTo(sp); if (d < bd) { bd = d; best = c; } }
      const c = best;
      NB.debug.placeAt(c.root.position.x + 5.5, c.root.position.z + 8.5, c.root.rotation.y);
    }""")
    step(page, 0.3)
    page.wait_for_timeout(1200)

    # HUD overlap map: every visible interactive HUD element + panels
    sink["layout"] = page.evaluate("""() => {
      const sel = ['#hud .hud-top', '#hud .hud-left', '#hud .hud-right', '#hud .hud-hint', '#hud .hud-footer',
                   '.m2 output', '.m2 nav', '#hud .hud-times'];
      const items = [];
      for (const s of sel) {
        const el = document.querySelector(s);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        items.push({sel: s, x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
                    visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0});
      }
      const btns = ['#swap', '#aim', '#board', '#fire'].map(s => {
        const el = document.querySelector(s); const r = el.getBoundingClientRect();
        return {id: s, x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
                label: el.textContent, visible: getComputedStyle(el).display !== 'none' && r.width > 0};
      });
      const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
                               Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      const pairs = [];
      for (let i = 0; i < btns.length; i++)
        for (let j = i + 1; j < btns.length; j++)
          if (btns[i].visible && btns[j].visible && overlap(btns[i], btns[j]) > 0)
            pairs.push([btns[i].id, btns[j].id, +overlap(btns[i], btns[j]).toFixed(1)]);
      // buttons vs text panels (output / hud-left / hud-right / top bar)
      const panels = items.filter(i => i.visible && i.sel !== '.m2 nav');
      const buttonPanel = [];
      for (const b of btns) if (b.visible) for (const pnl of panels) {
        const a = overlap(b, pnl);
        if (a > 0) buttonPanel.push([b.id, pnl.sel, +a.toFixed(1)]);
      }
      const vw = innerWidth, vh = innerHeight;
      const outOfScreen = btns.filter(b => b.x < 0 || b.y < 0 || b.x + b.w > vw + 0.5 || b.y + b.h > vh + 0.5)
                              .map(b => b.id);
      return {items, buttons: btns, button_overlaps: pairs, button_panel_overlaps: buttonPanel, out_of_screen: outOfScreen, vw, vh};
    }""")
    log(f"mobile buttons={[ (b['id'], b['label'], b['x'], b['y'], b['w'], b['h']) for b in sink['layout']['buttons'] ]}")
    log(f"button overlaps={sink['layout']['button_overlaps']} panel overlaps={sink['layout']['button_panel_overlaps']} out_of_screen={sink['layout']['out_of_screen']}")

    # tap the fire button -> melee/gun state must change, no errors
    page.evaluate("() => window.NB051.player.city.begin({pointerId: 900})")
    step(page, 0.4)
    sink["tap_fire"] = page.evaluate("() => ({chain: window.NB051.player.city.chain, cool: +window.NB051.player.city.cool.toFixed(2)})")
    # tap swap then aim buttons through real DOM events
    page.dispatch_event("#swap", "pointerdown")
    page.evaluate("() => document.querySelector('#swap').click()")
    step(page, 0.1)
    sink["tap_swap"] = page.evaluate("() => window.NB051.player.city.armed")
    page.evaluate("() => document.querySelector('#aim').click()")
    step(page, 0.1)
    sink["tap_aim"] = page.evaluate("() => window.NB051.player.ads")
    page.evaluate("() => document.querySelector('#aim').click()")
    step(page, 0.1)
    # touch stick still moves the player on the real world
    before = page.evaluate("() => window.NB051.debug.state().player.pos")
    page.evaluate("""() => {
      const c = document.getElementById('view'); const r = c.getBoundingClientRect();
      const mk = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y}));
      mk('pointerdown', 21, r.left + 110, r.top + 300);
      mk('pointermove', 21, r.left + 110, r.top + 200);
    }""")
    step(page, 0.8)
    mid = page.evaluate("() => window.NB051.debug.state().player.pos")
    page.evaluate("""() => {
      const c = document.getElementById('view'); const r = c.getBoundingClientRect();
      c.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 21, pointerType: 'touch', clientX: r.left + 110, clientY: r.top + 200}));
    }""")
    sink["stick"] = {"before": before, "after": mid, "moved_m": round(abs(mid["x"] - before["x"]) + abs(mid["z"] - before["z"]), 2)}
    log(f"stick moved {sink['stick']['moved_m']} m")
    page.wait_for_timeout(1200)
    shot(page, "neon_bay_m2_mobile", sink)

    sink["console_errors"] = [c for c in sink["console"] if c["type"] == "error"]
    sink["warning_count"] = len([c for c in sink["console"] if c["type"] == "warning"])
    log(f"console_errors={len(sink['console_errors'])} page_errors={len(sink['errors'])}")
    ctx.close()
    browser.close()
    return sink


def phase_report():
    merged = {}
    ok = True
    for phase in ("pc", "vehicle", "mobile", "regression"):
        path = os.path.join(SHOTS, f"verify-m2-{phase}.json")
        if not os.path.exists(path):
            log(f"missing phase {phase}")
            ok = False
            continue
        data = json.load(open(path, encoding="utf-8"))
        merged[phase] = data
        if data.get("console_errors") or data.get("errors"):
            ok = False
    errors = [c for p in ("pc", "vehicle", "mobile", "regression") for c in merged.get(p, {}).get("console_errors", [])]
    page_errors = [e for p in ("pc", "vehicle", "mobile", "regression") for e in merged.get(p, {}).get("errors", [])]
    fleet = merged.get("pc", {}).get("fleet", {})
    mob = merged.get("mobile", {}).get("layout", {})
    summary = {
        "ok": ok and not errors and not page_errors,
        "console_errors": len(errors),
        "page_errors": len(page_errors),
        "warnings": sum(merged.get(p, {}).get("warning_count", 0) for p in ("pc", "vehicle", "mobile", "regression")),
        "m1_regression": merged.get("regression", {}).get("regression"),
        "fleet": {k: fleet.get(k) for k in ("total", "types", "distinct", "missing", "onRoad")},
        "combo_chains": [c["chain"] for c in merged.get("pc", {}).get("melee_combo", [])],
        "ads": merged.get("pc", {}).get("ads"),
        "vehicle": merged.get("vehicle", {}).get("vehicle"),
        "mobile_button_overlaps": mob.get("button_overlaps"),
        "mobile_button_panel_overlaps": mob.get("button_panel_overlaps"),
        "mobile_out_of_screen": mob.get("out_of_screen"),
        "shots": [s for p in ("pc", "vehicle", "mobile", "regression") for s in merged.get(p, {}).get("shots", [])],
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    if errors:
        print("CONSOLE ERRORS:", json.dumps(errors, ensure_ascii=False)[:2000])
    if page_errors:
        print("PAGE ERRORS:", page_errors[:5])
    if not summary["ok"]:
        sys.exit(1)


def main():
    phase = sys.argv[1] if len(sys.argv) > 1 else "report"
    if phase == "report":
        phase_report()
        return
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            fn = {"pc": phase_pc, "vehicle": phase_vehicle, "mobile": phase_mobile, "regression": phase_regression}[phase]
            sink = fn(pw)
    except Exception as exc:
        # keep whatever a crashed page already proved
        partial = os.path.join(SHOTS, f"verify-m2-{phase}.json")
        if os.path.exists(partial):
            data = json.load(open(partial, encoding="utf-8"))
            data.setdefault("errors", []).append(f"phase aborted: {exc}"[:400])
            json.dump(data, open(partial, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
        raise
    finally:
        httpd.shutdown()
    with open(os.path.join(SHOTS, f"verify-m2-{phase}.json"), "w", encoding="utf-8") as f:
        json.dump(sink, f, indent=2, ensure_ascii=False)
    log(f"phase {phase} done")


if __name__ == "__main__":
    main()
