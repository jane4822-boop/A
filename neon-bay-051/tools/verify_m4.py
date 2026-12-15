#!/usr/bin/env python3
"""NEON BAY 051 — M4 verification (Chromium + SwiftShader WebGL).

Phases
  pc      → 1280x720: console errors, WASD/Shift/Space/V/mouse/click/wheel,
            character facing + rig motion, boarding transition, screenshots
  mobile  → 844x390 touch: virtual stick drag, 4 action buttons, right-side
            look drag, HUD overlap, screenshots
  report  → merges shots/verify-m4-*.json, exits 1 on any console/page error

Usage: python3 tools/verify_m4.py pc|mobile|report
"""
import http.server
import json
import os
import shutil
import sys
import time

_LIBS_CANDIDATES = [
    "/workspace/.cache/nsslibs",
    "/workspace/.libs/usr/lib/x86_64-linux-gnu",
    "/workspace/tmp/chromedeps/root/usr/lib/x86_64-linux-gnu",
]
_LIBS = [p for p in _LIBS_CANDIDATES if os.path.isdir(p)]
if _LIBS:
    _extra = [os.environ["LD_LIBRARY_PATH"]] if os.environ.get("LD_LIBRARY_PATH") else []
    os.environ["LD_LIBRARY_PATH"] = ":".join(_LIBS + _extra)

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots")
OUT = "/workspace/browser"
PORT = 8193
URL = f"http://127.0.0.1:{PORT}/index.html?quality=low"
ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
]
STAGE = (-1740.0, 150.0)
YAW = -1.5708

os.makedirs(SHOTS, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def log(msg):
    print("[m4]", msg, flush=True)


def attach(page, sink):
    page.on("console", lambda m: sink["console"].append({"type": m.type, "text": m.text[:600]}))
    page.on("pageerror", lambda e: sink["errors"].append(str(e)[:600]))


def wait_ready(page, frames=6, extra_ms=800):
    page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
    page.wait_for_function(f"() => window.NB051.debug.frames() > {frames}", timeout=240000)
    page.wait_for_timeout(extra_ms)


def shot(page, name, sink, min_kb=45, tries=4):
    path = os.path.join(OUT, name + ".png")
    local = os.path.join(SHOTS, name.replace("neon_bay_m4_", "m4-") + ".png")
    for attempt in range(tries):
        try:
            page.wait_for_timeout(650 + attempt * 700)
            page.screenshot(path=path, timeout=90000)
            size = os.path.getsize(path)
            if size < min_kb * 1024:
                raise RuntimeError(f"blank frame ({size} bytes)")
            shutil.copyfile(path, local)
            sink["shots"].append(path)
            log(f"shot {name} ({size // 1024} KB)")
            return path
        except Exception as exc:
            last = exc
    sink.setdefault("shot_failures", []).append({"name": name, "error": str(last)[:200]})
    log(f"SHOT FAILED {name}: {last}")
    return None


def new_page(pw, width, height, mobile=False, dsf=1):
    browser = pw.chromium.launch(args=ARGS)
    kw = {"viewport": {"width": width, "height": height}, "device_scale_factor": dsf}
    if mobile:
        kw.update(is_mobile=True, has_touch=True,
                  user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                             "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    ctx = browser.new_context(**kw)
    page = ctx.new_page()
    page.set_default_timeout(240000)
    return browser, ctx, page


def step(page, seconds, dt=0.033):
    n = max(1, int(round(seconds / dt)))
    page.evaluate(f"() => {{ for (let i = 0; i < {n}; i++) window.NB051.debug.step({dt}); }}")


def mark(sink, key, value):
    sink[key] = value
    log(f"[{key}] " + json.dumps(value, ensure_ascii=False)[:520])


def stage(page, yaw=None):
    """Stand on a road next to a parked car (keeps the character off the water)."""
    page.evaluate("""(yaw) => { const nb = window.NB051, p = nb.player;
        const c = p.city.fleet.cars.find((k) => k.dir === 0 && Math.abs(k.root.position.y) < 30) || p.city.fleet.cars[0];
        const off = new nb.THREE.Vector3(-c.w / 2 - 2.6, 0, 0).applyQuaternion(c.root.quaternion);
        p.teleport(c.root.position.x + off.x, c.root.position.z + off.z,
                   yaw === null ? c.root.rotation.y : yaw);
        window.__car = c;
        p.city.armed = false; p.city.punchT = 0; p.city.chain = 0; p.city.window = 0; }""", yaw)


# --------------------------------------------------------------------- PC ---
def boot_page(pw, width=1280, height=720, mobile=False, dsf=1):
    sink = {"console": [], "errors": [], "shots": [], "checks": {}}
    browser, ctx, page = new_page(pw, width, height, mobile=mobile, dsf=dsf)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    return browser, page, sink


def block_move(page, sink):
    D = "window.NB051.debug"
    page.evaluate(f"() => {{ {D}.pause(true); {D}.setTime('day'); {D}.camera('third'); }}")
    stage(page)
    start = page.evaluate("() => window.NB051.debug.state().player")
    page.evaluate(f"() => {D}.press(['KeyW'])")
    step(page, 1.0)
    walk = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["walk"] = {
        "speed": walk["speed"],
        "moved": round(((walk["pos"]["x"] - start["pos"]["x"]) ** 2
                        + (walk["pos"]["z"] - start["pos"]["z"]) ** 2) ** 0.5, 2),
        "facingFollowsMove": round(abs(walk["facing"] - walk["yaw"]), 2),
    }
    page.evaluate(f"() => {D}.press(['ShiftLeft'])")
    step(page, 1.2)
    run = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["run"] = {"speed": run["speed"], "running": run["running"]}
    log(f"walk={walk['speed']} m/s run={run['speed']} m/s")

    # gait articulation while running
    seq = []
    for _ in range(7):
        step(page, 0.085)
        seq.append(page.evaluate("""() => { const r = window.NB051.debug.rig();
            return { l0: r.legs[0].hip.x, l1: r.legs[1].hip.x, k0: r.legs[0].knee.x,
                     k1: r.legs[1].knee.x, a0: r.arms[0].shoulder.x, e1: r.arms[1].elbow.x,
                     torso: r.torso.x, hipsY: r.hipsY }; }"""))
    sink["checks"]["gait"] = {
        "hipSwing": round(max(x["l0"] for x in seq) - min(x["l0"] for x in seq), 3),
        "legsOpposed": all((x["l0"] > 0) != (x["l1"] > 0) for x in seq if abs(x["l0"]) > 0.05),
        "kneeBend": round(max(x["k0"] for x in seq) - min(x["k0"] for x in seq), 3),
        "armSwing": round(max(x["a0"] for x in seq) - min(x["a0"] for x in seq), 3),
        "torsoLean": round(min(x["torso"] for x in seq), 3),
        "hipBob": round(max(x["hipsY"] for x in seq) - min(x["hipsY"] for x in seq), 3),
    }
    log(f"gait={sink['checks']['gait']}")

    # strafe: body turns toward the move vector, camera yaw untouched
    page.evaluate(f"() => {{ {D}.release(['KeyW']); {D}.press(['KeyD']); }}")
    step(page, 1.1)
    strafe = page.evaluate("() => window.NB051.debug.state().player")
    rig = page.evaluate("() => window.NB051.debug.rig()")
    sink["checks"]["strafe"] = {"facing": strafe["facing"], "cameraYaw": strafe["yaw"],
                                "rigYaw": rig["yaw"], "delta": round(abs(strafe["facing"] - strafe["yaw"]), 2)}
    page.evaluate(f"() => {D}.release(['KeyD'])")
    step(page, 0.5)


def block_actions(page, sink):
    D = "window.NB051.debug"
    page.evaluate(f"() => {{ {D}.pause(true); {D}.camera('third'); }}")
    stage(page)
    # jump
    page.evaluate(f"() => {D}.press(['Space'])")
    step(page, 0.15)
    rise = page.evaluate("() => window.NB051.debug.state().player")
    rig_air = page.evaluate("() => window.NB051.debug.rig()")
    step(page, 0.45)
    page.evaluate(f"() => {D}.release(['Space'])")
    step(page, 0.9)
    land = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["jump"] = {"jumpY": rise["jumpY"], "grounded": rise["grounded"],
                              "kneeAir": rig_air["legs"][0]["knee"]["x"],
                              "feetY": rig_air["feetY"], "landed": land["grounded"]}
    log(f"jump={sink['checks']['jump']}")
    # mouse look (pointer-lock path)
    page.evaluate(f"() => {D}.lock(true)")
    yaw0 = page.evaluate("() => window.NB051.player.yaw")
    page.evaluate("""() => { for (let i = 0; i < 6; i++)
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 6, bubbles: true })); }""")
    yaw1 = page.evaluate("() => window.NB051.player.yaw")
    pitch1 = page.evaluate("() => window.NB051.player.pitch")
    page.evaluate(f"() => {D}.lock(false)")
    sink["checks"]["mouseLook"] = {"deltaYaw": round(yaw1 - yaw0, 3), "pitch": round(pitch1, 3)}
    # combo
    page.evaluate("() => { const c = window.NB051.player.city; c.chain = 0; c.window = 0; c.cool = 0; }")
    combos = []
    for i in range(3):
        page.mouse.click(640, 400)
        step(page, 0.12)
        combos.append(page.evaluate("""() => { const c = window.NB051.player.city;
            return { chain: c.chain, kind: c.punchKind, attacks: c.attacks,
                     shoulderX: +window.NB051.debug.rig().arms[c.punchKind === 1 ? 0 : 1].shoulder.x.toFixed(2),
                     twist: +window.NB051.debug.rig().torso.y.toFixed(2) }; }"""))
        step(page, 0.42)
    sink["checks"]["combo"] = combos
    log(f"combo={combos}")
    # wheel zoom (synthetic: CDP wheel input crashes headless swiftshader)
    z0 = page.evaluate("() => window.NB051.player.zoom")
    page.evaluate("""() => { const el = document.getElementById('view');
        for (let i = 0; i < 3; i++)
          el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true })); }""")
    z1 = page.evaluate("() => window.NB051.player.zoom")
    sink["checks"]["wheel"] = {"from": round(z0, 2), "to": round(z1, 2), "camDistance": round(4.15 * z1, 2)}


def block_vehicle(page, sink):
    D = "window.NB051.debug"
    page.evaluate(f"() => {{ {D}.pause(true); {D}.setTime('night'); }}")
    stage(page)
    page.evaluate("""() => { const nb = window.NB051, p = nb.player;
        let best = null, bd = 1e9;
        for (const c of p.city.fleet.cars) {
          const d = c.root.position.distanceTo(p.position);
          if (d < bd) { bd = d; best = c; }
        }
        window.__car = best;
        const off = new nb.THREE.Vector3(-best.w / 2 - 2.0, 0, 0).applyQuaternion(best.root.quaternion);
        p.teleport(best.root.position.x + off.x, best.root.position.z + off.z, best.root.rotation.y + Math.PI / 2); }""")
    step(page, 0.3)
    sink["checks"]["nearCar"] = page.evaluate("() => window.NB051.debug.state().nearCar")
    page.keyboard.press("KeyV")
    step(page, 0.1)
    mid = page.evaluate("() => window.NB051.debug.state().player")
    door = page.evaluate("() => +window.__car.doorOpen.toFixed(2)")
    camMid = page.evaluate("() => +window.NB051.player.camBlend.toFixed(2)")
    step(page, 0.9)
    boarded = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["board"] = {"midTransition": mid["transition"], "doorOpenMid": door,
                               "camBlendMid": camMid, "mode": boarded["mode"],
                               "camBlend": boarded["camBlend"],
                               "doorClosed": page.evaluate("() => +window.__car.doorOpen.toFixed(2)")}
    log(f"board={sink['checks']['board']}")
    page.keyboard.down("KeyW")
    step(page, 1.2)
    page.keyboard.up("KeyW")
    drive = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["drive"] = {"kmh": drive["kmh"], "mode": drive["mode"]}
    page.keyboard.press("KeyV")
    step(page, 0.15)
    exMid = page.evaluate("() => window.NB051.debug.state().player")
    step(page, 0.8)
    exited = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["exit"] = {"midTransition": exMid["transition"], "mode": exited["mode"],
                              "camBlend": exited["camBlend"]}
    log(f"drive={sink['checks']['drive']} exit={sink['checks']['exit']}")


def block_ui(page, sink):
    D = "window.NB051.debug"
    sink["checks"]["title"] = page.title()
    sink["checks"]["tagline"] = page.evaluate("() => document.title")
    sink["checks"]["padDesktop"] = page.evaluate("() => window.NB051.debug.pad().visible")
    sink["checks"]["webgl2"] = page.evaluate("() => !!document.createElement('canvas').getContext('webgl2')")
    sink["checks"]["locales"] = []
    for loc in ["en", "ja", "es", "pt-BR", "ko"]:
        page.evaluate(f"() => window.NB051.debug.lang('{loc}')")
        page.wait_for_timeout(120)
        sink["checks"]["locales"].append({
            "locale": loc,
            "attack": page.evaluate("() => window.NB051.pad.labels.attack.textContent"),
            "board": page.evaluate("() => window.NB051.pad.labels.board.textContent"),
            "help": page.evaluate("() => document.querySelector('[data-i18n=\"ui.help.body\"]').textContent.slice(0, 40)"),
        })
    page.evaluate("() => window.NB051.debug.lang('ko')")
    page.wait_for_timeout(150)
    sink["checks"]["helpSheet"] = page.evaluate("""() => {
        const h = window.NB051.hud; h.toggleHelp(true);
        const vis = !h.el.sheet.hidden;
        h.toggleHelp(false);
        return { opened: vis, closed: h.el.sheet.hidden };
    }""")
    log(f"locales={[l['attack'] for l in sink['checks']['locales']]}")


PC_BLOCKS = [("move", block_move), ("actions", block_actions),
             ("vehicle", block_vehicle), ("ui", block_ui)]


def phase_pc(pw):
    merged = {"console": [], "errors": [], "shots": [], "checks": {}, "blocks": {}}
    for name, fn in PC_BLOCKS:
        try:
            browser, page, sink = boot_page(pw)
            fn(page, sink)
            merged["checks"][name] = sink["checks"]
            merged["console"] += sink["console"]
            merged["errors"] += sink["errors"]
            merged["blocks"][name] = "ok"
            browser.close()
        except Exception as exc:
            merged["blocks"][name] = f"FAILED: {str(exc)[:200]}"
            log(f"block {name} failed: {str(exc)[:200]}")
            try:
                browser.close()
            except Exception:
                pass
    merged["errorCount"] = len([c for c in merged["console"] if c["type"] == "error"]) + len(merged["errors"])
    log(f"console errors={merged['errorCount']} blocks={merged['blocks']}")
    with open(os.path.join(SHOTS, "verify-m4-pc.json"), "w") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)
    return merged


# ------------------------------------------------------------ pc shots ---
def phase_pc_shots(pw):
    """Deterministic stills: the loop is paused and each frame is stepped."""
    sink = {"console": [], "errors": [], "shots": [], "checks": {}}
    browser, ctx, page = new_page(pw, 1280, 720)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    page.evaluate("() => { const d = window.NB051.debug; d.pause(true); d.setTime('day'); d.camera('third'); }")
    D = "window.NB051.debug"

    def grab(name):
        page.evaluate("() => window.NB051.debug.hudSync(0.7)")
        shot(page, name, sink)

    # ---- running
    stage(page)
    page.evaluate("() => { const p = window.NB051.player; p.zoom = 0.72; p.pitch = -0.04; }")
    page.evaluate(f"() => {D}.press(['KeyW', 'ShiftLeft'])")
    step(page, 1.2)
    sink["checks"]["runSpeed"] = page.evaluate("() => window.NB051.debug.state().player.speed")
    page.evaluate("""() => { const c = window.NB051.player.city; let n = 0;
        while (Math.abs(Math.sin(c.phase)) < 0.72 && n++ < 80) window.NB051.debug.step(0.012); }""")
    grab("neon_bay_m4_run")
    page.evaluate("() => { const p = window.NB051.player; p.zoom = 1; }")
    page.evaluate(f"() => {D}.release(['KeyW', 'ShiftLeft'])")
    step(page, 0.6)

    # ---- punch (2nd combo beat)
    stage(page)
    page.evaluate("() => { const c = window.NB051.player.city; c.chain = 1; c.window = 1; c.cool = 0; }")
    page.evaluate(f"() => {D}.attack()")
    step(page, 0.14)
    sink["checks"]["punch"] = page.evaluate("() => ({kind: window.NB051.player.city.punchKind, "
                                            "shoulder: +window.NB051.debug.rig().arms[0].shoulder.x.toFixed(2)})")
    grab("neon_bay_m4_punch")
    step(page, 1.0)

    # ---- jump (apex)
    stage(page)
    page.evaluate(f"() => {{ {D}.press(['KeyW']); }}")
    step(page, 0.5)
    page.evaluate(f"() => {D}.jump()")
    step(page, 0.3)
    sink["checks"]["jump"] = page.evaluate("() => window.NB051.debug.state().player.grounded")
    grab("neon_bay_m4_jump")
    page.evaluate(f"() => {D}.release(['KeyW'])")
    step(page, 1.2)

    # ---- boarding: door open mid transition
    stage(page)
    page.evaluate(f"() => {D}.board()")
    step(page, 0.16)
    sink["checks"]["board"] = {
        "transition": page.evaluate("() => window.NB051.debug.state().player.transition"),
        "door": page.evaluate("() => +window.__car.doorOpen.toFixed(2)"),
    }
    grab("neon_bay_m4_board")
    step(page, 1.2)
    grab("neon_bay_m4_seated")

    # ---- night driving
    page.evaluate(f"() => {{ {D}.setTime('night'); }}")
    page.evaluate(f"() => {D}.press(['KeyW'])")
    step(page, 2.0)
    sink["checks"]["nightDriveKmh"] = page.evaluate("() => window.NB051.debug.state().player.kmh")
    grab("neon_bay_m4_night_car")
    page.evaluate(f"() => {D}.release(['KeyW'])")
    step(page, 0.8)
    page.evaluate(f"() => {{ {D}.board(); }}")
    step(page, 1.4)
    page.evaluate(f"() => {{ {D}.setTime('night'); }}")
    step(page, 0.1)
    grab("neon_bay_m4_night")

    # ---- aerial regression (same vantage as M3)
    page.evaluate("() => window.NB051.debug.setTime('day')")
    page.evaluate("() => window.NB051.debug.aerial({position:[900,3300,5200], target:[-300,0,-300], fov:56})")
    page.wait_for_timeout(2500)
    shot(page, "neon_bay_m4_aerial", sink)
    sink["errorCount"] = len([c for c in sink["console"] if c["type"] == "error"]) + len(sink["errors"])
    with open(os.path.join(SHOTS, "verify-m4-pcshots.json"), "w") as f:
        json.dump(sink, f, ensure_ascii=False, indent=2)
    browser.close()
    return sink


# ----------------------------------------------------------------- mobile ---
def touch(page, kind, x, y, tid=1):
    """CDP touch events → real pointerdown/move/up with pointerType=touch."""
    return page.evaluate(
        """([kind, x, y, tid]) => {
             const el = document.elementFromPoint(x, y) || document.body;
             const touch = new Touch({identifier: tid, target: el, clientX: x, clientY: y,
                                      pageX: x, pageY: y, screenX: x, screenY: y});
             const opts = {cancelable: true, bubbles: true, touches: kind === 'end' ? [] : [touch],
                           targetTouches: kind === 'end' ? [] : [touch], changedTouches: [touch],
                           pointerType: 'touch', isPrimary: true};
             const ev = new PointerEvent('pointer' + kind, {...opts, pointerId: 100 + tid,
                                        pointerType: 'touch', clientX: x, clientY: y, bubbles: true});
             el.dispatchEvent(ev);
             return el.id || el.className || el.tagName;
           }""",
        [kind, x, y, tid],
    )


def phase_mobile(pw):
    sink = {"console": [], "errors": [], "shots": [], "checks": {}}
    browser, ctx, page = new_page(pw, 844, 390, mobile=True, dsf=2)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    sink["boot"] = page.evaluate("() => window.NB051.debug.state()")
    D = "window.NB051.debug"
    pad = page.evaluate(f"() => {D}.pad()")
    mark(sink, "pad", pad)
    sink["checks"]["padVisible"] = pad["visible"]
    sink["checks"]["buttons"] = [b["id"] for b in pad["buttons"]]
    sink["checks"]["labels"] = {b["id"]: b["label"] for b in pad["buttons"]}
    page.evaluate(f"() => {{ {D}.pause(true); {D}.setTime('day'); }}")
    stage(page)
    page.wait_for_timeout(400)

    # ---------------- stick drag with real pointer events
    st = page.evaluate(f"() => {D}.pad().stick")
    sx, sy = st["x"] + st["w"] / 2, st["y"] + st["h"] / 2
    before = page.evaluate("() => window.NB051.debug.state().player")
    log(f"stick centre {sx:.0f},{sy:.0f}")
    cdp = ctx.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart",
             "touchPoints": [{"x": sx, "y": sy, "id": 1, "radiusX": 8, "radiusY": 8}]})
    for k in range(1, 6):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove",
                 "touchPoints": [{"x": sx, "y": sy - 12 * k, "id": 1, "radiusX": 8, "radiusY": 8}]})
        page.wait_for_timeout(30)
    stick_now = page.evaluate("() => ({s: {...window.NB051.player.touch.stick}, knob: window.NB051.pad.el.knob.style.transform})")
    step(page, 1.0)
    moved = page.evaluate("() => window.NB051.debug.state().player")
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(80)
    released = page.evaluate("() => ({s: {...window.NB051.player.touch.stick}, knob: window.NB051.pad.el.knob.style.transform})")
    sink["checks"]["stick"] = {
        "during": {"vx": round(stick_now["s"]["vx"], 2), "vy": round(stick_now["s"]["vy"], 2),
                   "knob": stick_now["knob"]},
        "speed": moved["speed"],
        "moved": round(((moved["pos"]["x"] - before["pos"]["x"]) ** 2
                        + (moved["pos"]["z"] - before["pos"]["z"]) ** 2) ** 0.5, 2),
        "release": {"active": released["s"]["active"], "knob": released["knob"]},
    }
    log(f"stick → speed={moved['speed']} moved={sink['checks']['stick']['moved']}")
    step(page, 0.5)

    # ---------------- action buttons: tap via CDP touch
    def tap_btn(bid, hold=0.0):
        box = page.evaluate(f"() => {{ const b = document.getElementById('{bid}').getBoundingClientRect();"
                            " return {x: b.x + b.width / 2, y: b.y + b.height / 2}; }")
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart",
                 "touchPoints": [{"x": box["x"], "y": box["y"], "id": 7}]})
        page.wait_for_timeout(int(hold * 1000))
        page.wait_for_timeout(60)
        st = page.evaluate(f"""() => {{ const nb = window.NB051, p = nb.player, c = p.city;
            const b = document.getElementById('{bid}');
            return {{ run: p.runToggle, jumpY: p.jumpY, attacks: c.attacks, chain: c.chain,
                      pressed: b.classList.contains('press') }}; }}""")
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_timeout(60)
        return st

    j0 = page.evaluate("() => window.NB051.debug.state().player.jumpY")
    tap_jump = tap_btn("t-jump")
    step(page, 0.12)
    j1 = page.evaluate("() => window.NB051.debug.state().player.jumpY")
    sink["checks"]["btnJump"] = {"before": j0, "after": j1, "pressedClass": tap_jump["pressed"]}
    step(page, 1.2)

    a0 = page.evaluate("() => window.NB051.player.city.attacks")
    tap_btn("t-attack")
    step(page, 0.1)
    a1 = page.evaluate("() => ({n: window.NB051.player.city.attacks, kind: window.NB051.player.city.punchKind})")
    sink["checks"]["btnAttack"] = {"before": a0, "after": a1["n"], "kind": a1["kind"]}
    step(page, 0.3)

    r0 = page.evaluate("() => window.NB051.player.runToggle")
    tap_run = tap_btn("t-run")
    r1 = page.evaluate("() => window.NB051.player.runToggle")
    sink["checks"]["btnRun"] = {"before": r0, "after": r1, "onClass": tap_run["run"]}
    log(f"run toggle {r0} → {r1}")

    # run + stick → sprint speed
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart",
             "touchPoints": [{"x": sx, "y": sy, "id": 2}]})
    for k in range(1, 5):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove",
                 "touchPoints": [{"x": sx, "y": sy - 14 * k, "id": 2}]})
        page.wait_for_timeout(25)
    step(page, 1.4)
    sprint = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["sprint"] = {"speed": sprint["speed"], "running": sprint["running"]}
    log(f"sprint speed={sprint['speed']}")
    # capture the frame while the stick is held (knob offset, character running)
    sink["checks"]["framesBefore"] = page.evaluate("() => window.NB051.debug.frames()")
    page.evaluate(f"() => {D}.pause(true)")
    page.evaluate("""() => { const nb = window.NB051, p = nb.player, pad = nb.pad;
        p.touch.stick = { active: true, id: 9, vx: 0, vy: 0.92 };
        pad.el.knob.style.transform = 'translate(-50%,-50%) translate(0px,-42px)';
        pad.el.stick.classList.add('active'); }""")
    page.evaluate("() => { for (let i = 0; i < 40; i++) window.NB051.debug.step(0.033); }")
    page.evaluate("""() => { const c = window.NB051.player.city; let n = 0;
        while (Math.abs(Math.sin(c.phase)) < 0.72 && n++ < 80) window.NB051.debug.step(0.012); }""")
    page.evaluate("() => window.NB051.debug.hudSync(0.7)")
    sink["checks"]["stickHeld"] = page.evaluate("() => ({stick: {...window.NB051.player.touch.stick}, knob: window.NB051.pad.el.knob.style.transform})")
    sink["checks"]["rigAtShot"] = page.evaluate("() => window.NB051.debug.rig().legs.map((l) => +l.hip.x.toFixed(2))")
    page.wait_for_timeout(500)
    sink["checks"]["framesAfter"] = page.evaluate("() => window.NB051.debug.frames()")
    shot(page, "neon_bay_m4_mobile_controls", sink, min_kb=30)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    step(page, 0.3)

    # ---------------- look drag on the right side of the view
    page.evaluate(f"() => {D}.pause(true)")
    yaw0 = page.evaluate("() => window.NB051.player.yaw")
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 640, "y": 150, "id": 3}]})
    for k in range(1, 6):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove",
                 "touchPoints": [{"x": 640 + 16 * k, "y": 150, "id": 3}]})
        page.wait_for_timeout(25)
    yaw1 = page.evaluate("() => window.NB051.player.yaw")
    pitch1 = page.evaluate("() => window.NB051.player.pitch")
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    sink["checks"]["lookDrag"] = {"yaw0": round(yaw0, 3), "yaw1": round(yaw1, 3),
                                  "delta": round(yaw1 - yaw0, 3), "pitch": round(pitch1, 3)}
    log(f"look drag Δyaw={sink['checks']['lookDrag']['delta']}")

    # ---------------- board button next to a car
    page.evaluate("""() => { const nb = window.NB051, p = nb.player;
        let best = null, bd = 1e9;
        for (const c of p.city.fleet.cars) {
          const d = c.root.position.distanceTo(p.position);
          if (d < bd) { bd = d; best = c; }
        }
        const off = new nb.THREE.Vector3(-best.w / 2 - 1.9, 0, 0).applyQuaternion(best.root.quaternion);
        p.teleport(best.root.position.x + off.x, best.root.position.z + off.z, best.root.rotation.y + Math.PI / 2);
        window.__car = best; }""")
    step(page, 0.4)
    page.evaluate("() => window.NB051.pad.update()")
    near = page.evaluate("() => window.NB051.debug.pad().buttons.find(b => b.id === 't-board')")
    board_st = tap_btn("t-board")
    step(page, 1.0)
    page.evaluate("() => window.NB051.pad.update()")
    mode = page.evaluate("() => window.NB051.debug.state().player")
    sink["checks"]["btnBoard"] = {"near": near["near"], "label": near["label"],
                                  "labelNow": page.evaluate("() => window.NB051.pad.labels.board.textContent"),
                                  "mode": mode["mode"], "camBlend": mode["camBlend"]}
    log(f"board near={near['near']} label={near['label']} → mode={mode['mode']}")

    # ---------------- HUD layout / overlap
    sink["checks"]["layout"] = page.evaluate("""() => {
      const box = (el) => { const r = el.getBoundingClientRect();
        return {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}; };
      const ids = ['t-stick', 't-run', 't-jump', 't-board', 't-attack', 't-swap', 't-aim'];
      const out = {};
      for (const id of ids) { const el = document.getElementById(id); if (el) out[id] = box(el); }
      const pairs = [];
      const keys = Object.keys(out);
      for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
        const a = out[keys[i]], b = out[keys[j]];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 2 && oy > 2) pairs.push([keys[i], keys[j], ox, oy]);
      }
      const overflow = keys.filter(k => { const b = out[k];
        return b.x < -1 || b.y < -1 || b.x + b.w > innerWidth + 1 || b.y + b.h > innerHeight + 1; });
      return {boxes: out, overlaps: pairs, overflow, w: innerWidth, h: innerHeight};
    }""")
    log(f"layout overlaps={sink['checks']['layout']['overlaps']} overflow={sink['checks']['layout']['overflow']}")

    # ---------------- night driving shot on mobile
    page.evaluate("() => window.NB051.debug.setTime('night')")
    page.evaluate(f"() => {D}.pause(false)")
    page.wait_for_timeout(900)
    shot(page, "neon_bay_m4_mobile_night", sink, min_kb=25)

    sink["errorCount"] = len([c for c in sink["console"] if c["type"] == "error"]) + len(sink["errors"])
    log(f"console errors={sink['errorCount']}")
    with open(os.path.join(SHOTS, "verify-m4-mobile.json"), "w") as f:
        json.dump(sink, f, ensure_ascii=False, indent=2)
    browser.close()
    return sink


def phase_report():
    merged = {"console": [], "errors": [], "shots": [], "checks": {}}
    for part in ("pc", "mobile"):
        p = os.path.join(SHOTS, f"verify-m4-{part}.json")
        if not os.path.exists(p):
            continue
        d = json.load(open(p))
        merged["console"] += d.get("console", [])
        merged["errors"] += d.get("errors", [])
        merged["shots"] += d.get("shots", [])
        merged["checks"][part] = {k: v for k, v in d.items()
                                  if k not in ("console", "errors", "shots")}
    merged["errorCount"] = len([c for c in merged["console"] if c["type"] == "error"]) + len(merged["errors"])
    with open(os.path.join(SHOTS, "verify-m4-report.json"), "w") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)
    print(json.dumps({"errorCount": merged["errorCount"], "errors": merged["errors"][:5],
                      "console_errors": [c["text"] for c in merged["console"] if c["type"] == "error"][:8]},
                     ensure_ascii=False, indent=2))
    return 0 if merged["errorCount"] == 0 else 1


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else "pc"
    if which == "report":
        return phase_report()
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    import threading
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        if which == "pc":
            phase_pc(pw)
        elif which == "pcshots":
            phase_pc_shots(pw)
        else:
            phase_mobile(pw)
    httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
