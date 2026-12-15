#!/usr/bin/env python3
"""NEON BAY 051 — character rig close-ups (M4 pose inspection).

Loads the game headless (1280x720), pauses the render loop so poses are
deterministic, drives the player with real key state and captures orbit
close-ups of the rig: idle / walk / run / jump / punch combo / armed /
boarding.

Writes /workspace/browser/m4-pose-*.png, copies them to shots/, and dumps
the rig joint angles to shots/pose-m4.json.
"""
import http.server
import json
import os
import shutil
import sys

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
PORT = 8199
ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
]
STAGE = (-1500.0, 210.0)
YAW = -1.5708  # forward = +x (east, along the beach)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def main():
    os.makedirs(SHOTS, exist_ok=True)
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    import threading
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    sink = {"console": [], "errors": [], "poses": {}}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=ARGS)
        ctx = browser.new_context(viewport={"width": 900, "height": 760})
        page = ctx.new_page()
        page.set_default_timeout(180000)
        page.on("console", lambda m: sink["console"].append((m.type, m.text[:400])))
        page.on("pageerror", lambda e: sink["errors"].append(str(e)[:600]))
        page.goto(f"http://127.0.0.1:{PORT}/index.html?quality=low", wait_until="domcontentloaded")
        page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 5", timeout=240000)

        D = "window.NB051.debug"
        page.evaluate(f"() => {{ const d = {D}; d.setTime('day'); d.camera('third'); d.pause(true); }}")

        def ev(js, arg=None):
            return page.evaluate(js, arg) if arg is not None else page.evaluate(js)

        def stage(yaw=None):
            # stand on a road beside a parked car so the rig is not over water
            ev("""(yaw) => { const nb = window.NB051, p = nb.player;
                const c = p.city.fleet.cars.find((k) => k.dir === 0 && Math.abs(k.root.position.y) < 30) || p.city.fleet.cars[0];
                const off = new nb.THREE.Vector3(-c.w / 2 - 2.6, 0, 0).applyQuaternion(c.root.quaternion);
                p.teleport(c.root.position.x + off.x, c.root.position.z + off.z,
                           yaw === null ? c.root.rotation.y : yaw);
                window.__car = c;
                p.city.armed = false; p.city.punchT = 0; p.city.pose = 0; p.runToggle = false; }""", yaw)

        def steps(n, dt=0.033):
            ev(f"() => {{ for (let i = 0; i < {n}; i++) window.NB051.debug.step({dt}); }}")

        def view(dist=3.4, height=0.5, front=0.55, fov=40):
            ev("""(a) => { const d = window.NB051.debug, p = window.NB051.player;
                 d.orbit({ yaw: p.facing + Math.PI + a.front, dist: a.dist, height: a.height, fov: a.fov }); }""",
               {"dist": dist, "height": height, "front": front, "fov": fov})

        def shot(name, note=""):
            steps(2)
            path = os.path.join(OUT, name + ".png")
            for attempt in range(4):
                try:
                    page.wait_for_timeout(400 + attempt * 600)
                    page.screenshot(path=path, timeout=60000)
                    if os.path.getsize(path) > 45000:
                        break
                    print("blank frame", name, attempt, os.path.getsize(path))
                    steps(3)
                except Exception as exc:
                    print("retry", name, attempt, str(exc)[:90])
                    steps(3)
            shutil.copyfile(path, os.path.join(SHOTS, name + ".png"))
            rig = page.evaluate("() => window.NB051.debug.rig()")
            rig["_note"] = note
            sink["poses"][name] = rig
            print("shot", name, os.path.getsize(path) // 1024, "KB", rig["feetY"], rig["hipsY"])

        # ---- idle
        stage()
        steps(50)
        view(3.2, 0.35, 0.7)
        shot("m4-pose-idle", "idle, arms down, subtle breathing")

        # ---- walk (mid stride)
        stage()
        view(3.3, 0.4, 0.85)
        ev(f"() => {D}.press(['KeyW'])")
        steps(45)
        shot("m4-pose-walk", "W held → walk 4.8 m/s")

        # ---- run
        ev(f"() => {D}.press(['ShiftLeft'])")
        steps(60)
        shot("m4-pose-run", "W+Shift → run 10.5 m/s, forward lean")
        ev(f"() => {D}.release(['KeyW', 'ShiftLeft'])")
        steps(30)

        # ---- jump: rising, apex, landing
        stage()
        view(4.0, 0.85, 0.95)
        ev(f"() => {D}.press(['KeyW'])")
        steps(20)
        ev(f"() => {D}.jump()")
        steps(4)
        shot("m4-pose-jump-rise", "jump +0.15 s (tuck starts)")
        steps(6)
        shot("m4-pose-jump-apex", "jump apex")
        steps(14)
        shot("m4-pose-land", "landing crouch")
        ev(f"() => {D}.release(['KeyW'])")
        steps(30)

        # ---- punch combo beats
        stage()
        view(3.0, 0.4, 1.2)
        for beat in range(3):
            ev(f"() => {D}.attack()")
            steps(5)
            shot(f"m4-pose-punch{beat + 1}", f"combo hit {beat + 1} impact frame")
            ev("() => { const c = window.NB051.player.city; c.punchT = 0; c.cool = 0; c.chain = 0; c.window = 0; }")
            steps(4)

        # ---- armed
        stage()
        ev(f"() => {D}.arm(true)")
        view(3.2, 0.45, 0.9)
        steps(12)
        shot("m4-pose-armed", "rail pistol stance")
        ev(f"() => {D}.arm(false)")

        # ---- boarding: keep the game camera, step through the transition
        ev(f"""() => {{ const nb = window.NB051, p = nb.player;
              let best = null, bd = 1e9;
              for (const c of p.city.fleet.cars) {{
                const d = c.root.position.distanceTo(p.position);
                if (c.dir === 0 && d < bd) {{ bd = d; best = c; }}
              }}
              const c = best || p.city.fleet.cars[0];
              window.__car = c;
              const off = new nb.THREE.Vector3(-c.w / 2 - 1.6, 0, 0).applyQuaternion(c.root.quaternion);
              p.teleport(c.root.position.x + off.x, c.root.position.z + off.z, c.root.rotation.y + Math.PI / 2); }}""")
        ev(f"() => {D}.orbit(null)")
        steps(10)
        shot("m4-pose-board-0", "standing at the driver door")
        ev(f"() => {D}.board()")
        steps(3)
        shot("m4-pose-board-1", "door opening, step in")
        sink["boardT"] = ev("() => window.NB051.debug.state().player")
        steps(6)
        shot("m4-pose-board-2", "mid transition")
        sink["boardT2"] = ev("() => window.NB051.debug.state().player")
        steps(20)
        shot("m4-pose-board-3", "seated, door closed")
        sink["boardEnd"] = ev("() => window.NB051.debug.state().player")
        print("boardEnd", json.dumps(sink["boardEnd"]))
        browser.close()
    httpd.shutdown()
    with open(os.path.join(SHOTS, "pose-m4.json"), "w") as f:
        json.dump(sink, f, ensure_ascii=False, indent=2)
    print("errors:", [c for c in sink["console"] if c[0] == "error"], sink["errors"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
