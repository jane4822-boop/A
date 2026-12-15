#!/usr/bin/env python3
"""NEON BAY 051 — M3 headless verification (Chromium + SwiftShader WebGL).

Phases:
  pc      → 1280x720: console/page errors, day/sunset/blue/night screenshots,
            aerial skyline shot, world/M2 feature checks (5 fleet types, ADS, V)
  mobile  → 844x390 landscape touch: console errors, HUD overlap, screenshot
  report  → merges shots/verify-m3-*.json, exits 1 on any console/page error

Usage: python3 tools/verify_m3.py pc|mobile|report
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
PORT = 8193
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
    print("[m3]", msg, flush=True)


def attach(page, sink):
    page.on("console", lambda m: sink["console"].append({"type": m.type, "text": m.text[:600]}))
    page.on("pageerror", lambda e: sink["errors"].append(str(e)[:600]))


def wait_ready(page, frames=6, extra_ms=1500):
    page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=240000)
    page.wait_for_function(f"() => window.NB051.debug.frames() > {frames}", timeout=240000)
    page.wait_for_timeout(extra_ms)


def shot(page, name, sink, min_kb=60):
    path = os.path.join(OUT, name + ".png")
    local = os.path.join(SHOTS, name.replace("neon_bay_m3_", "m3-") + ".png")
    last = None
    for attempt in range(3):
        try:
            page.wait_for_timeout(600 + attempt * 900)
            page.screenshot(path=path, animations="disabled", timeout=240000)
            size = os.path.getsize(path)
            if size < min_kb * 1024:
                raise RuntimeError(f"blank frame ({size} bytes)")
            shutil.copyfile(path, local)
            sink["shots"].append(path)
            log(f"shot {path} ({size // 1024} KB)")
            return path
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
    page.set_default_timeout(240000)
    return browser, ctx, page


def step(page, seconds, dt=0.05):
    n = max(1, int(round(seconds / dt)))
    page.evaluate(f"() => {{ for (let i = 0; i < {n}; i++) window.NB051.debug.step({dt}); }}")


def mark(sink, key, value):
    sink[key] = value
    log(f"[{key}] " + json.dumps(value, ensure_ascii=False)[:600])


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
    log(f"title={sink['title']!r} webgl2={sink['webgl2']} world={st['world']} quality={st['quality']}")

    # M2 feature retention: fleet types, ADS zoom, drive toggle, i18n
    sink["features"] = page.evaluate("""() => {
      const nb = window.NB051, out = {};
      const cars = nb.player.city.fleet.cars;
      const types = {};
      for (const c of cars) types[c.type] = (types[c.type] || 0) + 1;
      out.fleet = { total: cars.length, types };
      out.roadBound = cars.filter(c => c.route && c.route.len > 24 && c.route.w >= 6).length;
      out.hits = typeof nb.player.city.hits === 'object' || !!nb.player.city.hits;
      out.controls = Object.keys(nb.player);
      out.timeOrder = nb.TIME_ORDER;
      out.tonemaps = nb.TONEMAP_ORDER;
      out.pipelineVersion = nb.pipeline.constructor.name;
      return out;
    }""")

    # per-preset screenshots (ground level; no manual step so the follow-cam stays put)
    for preset, name in [("day", "neon_bay_m3_day"), ("sunset", "neon_bay_m3_sunset"),
                         ("blue", "neon_bay_m3_blue"), ("night", "neon_bay_m3_night")]:
        got = page.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
        page.wait_for_timeout(1600)
        pg = page.evaluate("() => window.NB051.pipeline.params")
        sink[f"preset_{preset}"] = {"set": got, "night": pg.get("nightMix"), "emissive": pg.get("emissive")}
        shot(page, name, sink)

    # night ground + vehicle board/drive via the real V key path
    page.evaluate("() => window.NB051.debug.ground()")
    page.evaluate("() => window.NB051.debug.setTime('night')")
    page.wait_for_timeout(1200)
    board = page.evaluate("""() => {
      const nb = window.NB051, p = nb.player;
      const car = p.city.fleet.cars[0];
      p.teleport(car.root.position.x + 2, car.root.position.z + 2, 0);
      return {carType: car.type, pos: p.state().pos};
    }""")
    page.keyboard.press("KeyV")
    page.wait_for_timeout(600)
    driving = page.evaluate("() => window.NB051.debug.state().player")
    mark(sink, "vehicle", {"car": board, "afterV": driving})
    if driving.get("mode") == "car":
        page.keyboard.down("KeyW")
        page.wait_for_timeout(2500)
        page.keyboard.up("KeyW")
        moved = page.evaluate("() => window.NB051.debug.state().player")
        mark(sink, "drive", {"kmh": moved.get("kmh"), "speed": moved.get("speed")})
        shot(page, "neon_bay_m3_night_car", sink)
    page.keyboard.press("KeyV")
    page.wait_for_timeout(400)
    page.evaluate("() => window.NB051.debug.camera('first')")
    page.wait_for_timeout(1400)
    shot(page, "neon_bay_m3_night_walk", sink)

    # aerial skyline / bay / water reflection (M2 vantage for a like-for-like comparison)
    for preset, name in [("day", "neon_bay_m3_aerial_day"), ("sunset", "neon_bay_m3_aerial_sunset"),
                         ("night", "neon_bay_m3_aerial_night")]:
        page.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
        page.evaluate("() => window.NB051.debug.aerial({position:[900,3300,5200], target:[-300,0,-300], fov:56})")
        page.wait_for_timeout(2600)
        cam = page.evaluate("() => ({p: window.NB051.camera.position.toArray().map(v=>+v.toFixed(0)), y: +window.NB051.camera.position.y.toFixed(1)})")
        sink[f"aerial_{preset}"] = cam
        shot(page, name, sink)

    sink["final"] = page.evaluate("() => window.NB051.debug.state()")
    sink["fpsSample"] = page.evaluate("() => window.NB051.debug.fps()")
    sink["errorCount"] = len([c for c in sink["console"] if c["type"] == "error"]) + len(sink["errors"])
    log(f"console errors={sink['errorCount']}")
    with open(os.path.join(SHOTS, "verify-m3-pc.json"), "w") as f:
        json.dump(sink, f, ensure_ascii=False, indent=2)
    browser.close()
    return sink


def phase_mobile(pw):
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 844, 390, mobile=True, dsf=2)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    sink["boot"] = page.evaluate("() => window.NB051.debug.state()")
    sink["overlap"] = page.evaluate("""() => {
      const root = document.querySelector('.hud') || document.body;
      const els = [...root.querySelectorAll('button, .hud-pad, [data-i18n]')]
        .filter(e => e.offsetParent && e.getBoundingClientRect().width > 0);
      const boxes = els.map(e => ({tag: e.tagName + '.' + (e.className || '').toString().slice(0, 24), r: e.getBoundingClientRect()}));
      const hits = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r, b = boxes[j].r;
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 6 && oy > 6) hits.push([boxes[i].tag, boxes[j].tag, Math.round(ox), Math.round(oy)]);
      }
      const outside = boxes.filter(b => b.r.right > innerWidth + 1 || b.r.left < -1 || b.r.bottom > innerHeight + 1 || b.r.top < -1)
        .map(b => b.tag);
      return {count: boxes.length, overlaps: hits.slice(0, 20), outside: outside.slice(0, 20)};
    }""")
    log(f"mobile overlaps={len(sink['overlap']['overlaps'])} outside={sink['overlap']['outside']}")
    for preset, name in [("day", "neon_bay_m3_mobile_day"), ("night", "neon_bay_m3_mobile_night")]:
        page.evaluate(f"() => window.NB051.debug.setTime('{preset}')")
        step(page, 0.8)
        page.wait_for_timeout(1000)
        shot(page, name, sink, min_kb=30)
    sink["errorCount"] = len([c for c in sink["console"] if c["type"] == "error"]) + len(sink["errors"])
    with open(os.path.join(SHOTS, "verify-m3-mobile.json"), "w") as f:
        json.dump(sink, f, ensure_ascii=False, indent=2)
    browser.close()
    return sink


def phase_report():
    merged = {"console": [], "errors": [], "shots": [], "checks": {}}
    for part in ("pc", "mobile"):
        p = os.path.join(SHOTS, f"verify-m3-{part}.json")
        if not os.path.exists(p):
            continue
        d = json.load(open(p))
        merged["console"] += d.get("console", [])
        merged["errors"] += d.get("errors", [])
        merged["shots"] += d.get("shots", [])
        merged["checks"][part] = {
            k: v for k, v in d.items() if k not in ("console", "errors", "shots")
        }
    merged["errorCount"] = len([c for c in merged["console"] if c["type"] == "error"]) + len(merged["errors"])
    with open(os.path.join(SHOTS, "verify-m3-report.json"), "w") as f:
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
        else:
            phase_mobile(pw)
    httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
