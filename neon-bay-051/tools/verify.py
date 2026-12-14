#!/usr/bin/env python3
"""NEON BAY 051 — headless Chromium (WebGL2 / SwiftShader) verification.

Phases (kept separate because SwiftShader renders this world slowly):
  shots   → shots/day.png, sunset.png, night.png, osm-layout.png + interaction checks
  i18n    → ?lang= for ko/en/ja/es/pt-BR at a small viewport
  mobile  → landscape touch: virtual stick, look drag, HUD time button
  report  → merges the phase JSONs into shots/verify.json and exits 1 on any error

Usage: python3 tools/verify.py shots|i18n|mobile|report
"""
import http.server
import json
import os
import socketserver
import sys
import threading
import time

_LIBS = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots")
PORT = 8181
URL = f"http://127.0.0.1:{PORT}/index.html"
ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
]

os.makedirs(SHOTS, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def log(msg):
    print("[verify]", msg, flush=True)


def attach(page, sink):
    page.on("console", lambda m: sink["console"].append({"type": m.type, "text": m.text}))
    page.on("pageerror", lambda e: sink["errors"].append(str(e)))


def wait_ready(page, frames=6, extra_ms=1200):
    page.wait_for_function("() => window.NB051 && window.NB051.debug && window.NB051.debug.ready", timeout=180000)
    page.wait_for_function(f"() => window.NB051.debug.frames() > {frames}", timeout=180000)
    page.wait_for_timeout(extra_ms)


def shot(page, name, sink):
    path = os.path.join(SHOTS, name + ".png")
    last = None
    for attempt in range(3):
        try:
            page.wait_for_timeout(500 + attempt * 800)
            page.screenshot(path=path, animations="disabled", timeout=180000)
            size = os.path.getsize(path)
            if size < 60000:
                raise RuntimeError(f"blank frame ({size} bytes)")
            rel = os.path.relpath(path, ROOT)
            if rel not in sink["shots"]:
                sink["shots"].append(rel)
            log(f"shot {rel} ({size // 1024} KB)")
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
    page.set_default_timeout(180000)
    return browser, ctx, page


def phase_shots(pw):
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 1280, 720)
    attach(page, sink)
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page)
    st = page.evaluate("() => window.NB051.debug.state()")
    sink["boot"] = st
    sink["title"] = page.title()
    sink["webgl2"] = page.evaluate("() => !!document.createElement('canvas').getContext('webgl2')")
    log(f"title={sink['title']!r} webgl2={sink['webgl2']} buildings={st['world']['buildings']} roads={st['world']['roads']}")
    log(f"bridge={st['world']['bridgeInfo']}")

    # 1) day — 광안리 해변 1인칭, 광안대교 방향
    page.evaluate("() => window.NB051.debug.aerial({position:[-1900, 420, 760], target:[-700, 20, 250], fov:60})")
    page.evaluate("() => window.NB051.debug.setTime('day')")
    page.wait_for_timeout(2600)
    sink["day"] = page.evaluate("() => window.NB051.debug.state()")
    shot(page, "day", sink)

    # 2) sunset — 민락수변공원, 서쪽 일몰
    page.evaluate("() => window.NB051.debug.aerial({position:[-300, 400, 640], target:[-1500, 20, 320], fov:60})")
    page.evaluate("() => window.NB051.debug.setTime('sunset')")
    page.wait_for_timeout(2600)
    sink["sunset"] = page.evaluate("() => window.NB051.debug.state()")
    shot(page, "sunset", sink)

    # 3) night — 광안리 야경 (도시 불빛 + 광안대교 조명)
    page.evaluate("() => window.NB051.debug.aerial({position:[-1900, 430, 760], target:[-600, 25, 300], fov:60})")
    page.evaluate("() => window.NB051.debug.setTime('night')")
    page.wait_for_timeout(2600)
    sink["night"] = page.evaluate("() => window.NB051.debug.state()")
    shot(page, "night", sink)

    # 4) osm-layout — 조감도로 도로/건물 배치 확인
    page.evaluate("() => window.NB051.debug.aerial({position:[900, 2600, 4200], target:[-300, 0, -200], fov:58})")
    page.evaluate("() => window.NB051.debug.setTime('day')")
    page.wait_for_timeout(2600)
    sink["aerial"] = page.evaluate("() => window.NB051.debug.state()")
    shot(page, "osm-layout", sink)

    # --- driving with real keyboard --------------------------------------
    page.evaluate("() => window.NB051.debug.ground()")
    page.evaluate("() => window.NB051.debug.camera('third')")
    page.evaluate("() => window.NB051.debug.placeAt(-1860, 200, -1.6)")
    page.keyboard.press("KeyV")
    page.wait_for_timeout(300)
    mode = page.evaluate("() => window.NB051.debug.state().player.mode")
    page.keyboard.down("KeyW")
    page.evaluate("() => { for (let i = 0; i < 40; i++) window.NB051.debug.step(0.05); }")
    page.keyboard.up("KeyW")
    drive = page.evaluate("() => window.NB051.debug.state()")
    sink["drive"] = {"mode": mode, "kmh": drive["player"]["kmh"], "pos": drive["player"]["pos"]}
    log(f"drive {sink['drive']}")

    # --- walk with keyboard ----------------------------------------------
    page.keyboard.press("KeyV")
    page.wait_for_timeout(200)
    before = page.evaluate("() => window.NB051.debug.state().player.pos")
    page.keyboard.down("KeyW")
    page.evaluate("() => { for (let i = 0; i < 30; i++) window.NB051.debug.step(0.05); }")
    page.keyboard.up("KeyW")
    after = page.evaluate("() => window.NB051.debug.state().player.pos")
    sink["walk"] = {"before": before, "after": after,
                    "moved_m": round(abs(after["x"] - before["x"]) + abs(after["z"] - before["z"]), 2)}

    # --- camera / time / tonemap hotkeys ---------------------------------
    page.keyboard.press("KeyC")
    page.wait_for_timeout(200)
    cam = page.evaluate("() => window.NB051.debug.state().player.camMode")
    page.keyboard.press("Digit3")
    page.wait_for_timeout(400)
    t3 = page.evaluate("() => window.NB051.debug.state().time")
    page.keyboard.press("Digit1")
    page.wait_for_timeout(400)
    t1 = page.evaluate("() => window.NB051.debug.state().time")
    page.keyboard.press("KeyT")
    page.wait_for_timeout(200)
    tm = page.evaluate("() => window.NB051.debug.state().tonemap")
    sink["keys"] = {"cam": cam, "digit3": t3, "digit1": t1, "tonemap_after_T": tm}

    page.click('[data-time="day"]')
    page.wait_for_timeout(400)
    sink["hud_time_click"] = page.evaluate("() => window.NB051.debug.state().time")
    sink["help_before"] = page.evaluate("() => window.NB051.debug.helpVisible()")
    page.keyboard.press("KeyH")
    page.wait_for_timeout(300)
    sink["help_after"] = page.evaluate("() => window.NB051.debug.helpVisible()")

    sink["render"] = page.evaluate("() => ({calls: window.NB051.renderer.info.render.calls, tris: window.NB051.renderer.info.render.triangles, textures: window.NB051.renderer.info.memory.textures, geometries: window.NB051.renderer.info.memory.geometries})")
    f0 = page.evaluate("() => window.NB051.debug.frames()")
    t0 = time.time()
    page.wait_for_timeout(3000)
    f1 = page.evaluate("() => window.NB051.debug.frames()")
    sink["fps_swiftshader"] = round((f1 - f0) / (time.time() - t0), 2)
    log(f"fps(swiftshader)={sink['fps_swiftshader']} render={sink['render']}")

    ctx.close()
    browser.close()
    return sink


def phase_i18n(pw):
    sink = {"console": [], "errors": [], "locales": {}}
    browser, ctx, page = new_page(pw, 640, 360)
    attach(page, sink)
    for loc in ["ko", "en", "ja", "es", "pt-BR"]:
        page.goto(f"{URL}?lang={loc}", wait_until="domcontentloaded")
        wait_ready(page, frames=2, extra_ms=400)
        sink["locales"][loc] = page.evaluate("""() => ({
          locale: window.NB051.debug.state().locale,
          htmlLang: document.documentElement.lang,
          title: document.title,
          sunset: document.querySelector('[data-time="sunset"] span').textContent,
          place: document.querySelector('.hud-place span').textContent,
          attribution: document.querySelector('.hud-footer').textContent,
          time: window.NB051.debug.state().time,
        })""")
        log(f"lang {loc}: {sink['locales'][loc]['title']!r}")
    # in-app language toggle
    page.goto(URL, wait_until="domcontentloaded")
    wait_ready(page, frames=2, extra_ms=400)
    before = page.evaluate("() => window.NB051.debug.state().locale")
    page.click("#hud-lang")
    page.wait_for_timeout(600)
    after = page.evaluate("() => window.NB051.debug.state().locale")
    sink["toggle"] = {"before": before, "after": after}
    sink["ok"] = all(v["locale"] == k for k, v in sink["locales"].items())
    ctx.close()
    browser.close()
    return sink


def phase_mobile(pw):
    sink = {"console": [], "errors": [], "shots": []}
    browser, ctx, page = new_page(pw, 844, 390, mobile=True, dsf=1.5)
    attach(page, sink)
    page.goto(URL + "?lang=en", wait_until="domcontentloaded")
    wait_ready(page)
    sink["boot"] = page.evaluate("() => window.NB051.debug.state().player")
    shot(page, "mobile-landscape", sink)

    before = page.evaluate("() => window.NB051.debug.state().player.pos")
    page.evaluate("""() => {
      const c = document.getElementById('view');
      const r = c.getBoundingClientRect();
      const mk = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y}));
      mk('pointerdown', 21, r.left + 120, r.top + 260);
      mk('pointermove', 21, r.left + 120, r.top + 170);
    }""")
    page.evaluate("() => { for (let i = 0; i < 30; i++) window.NB051.debug.step(0.05); }")
    page.wait_for_timeout(800)
    mid = page.evaluate("() => window.NB051.debug.state().player.pos")
    page.evaluate("""() => {
      const c = document.getElementById('view');
      const r = c.getBoundingClientRect();
      c.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 21, pointerType: 'touch', clientX: r.left + 120, clientY: r.top + 170}));
    }""")
    sink["stick"] = {"before": before, "after": mid,
                     "moved_m": round(abs(mid["x"] - before["x"]) + abs(mid["z"] - before["z"]), 2)}
    log(f"stick moved {sink['stick']['moved_m']} m")

    yaw0 = page.evaluate("() => window.NB051.debug.state().player.yaw")
    page.evaluate("""() => {
      const c = document.getElementById('view');
      const r = c.getBoundingClientRect();
      const mk = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y}));
      mk('pointerdown', 22, r.left + 640, r.top + 180);
      mk('pointermove', 22, r.left + 700, r.top + 180);
      mk('pointerup', 22, r.left + 700, r.top + 180);
    }""")
    page.wait_for_timeout(400)
    yaw1 = page.evaluate("() => window.NB051.debug.state().player.yaw")
    sink["look"] = {"yaw_before": yaw0, "yaw_after": yaw1, "delta": round(abs(yaw1 - yaw0), 3)}

    page.click('[data-time="night"]')
    page.wait_for_timeout(600)
    sink["hud_time"] = page.evaluate("() => window.NB051.debug.state().time")
    shot(page, "mobile-night", sink)
    ctx.close()
    browser.close()
    return sink


def phase_report():
    merged = {"shot_files": []}
    ok = True
    for phase in ("shots", "i18n", "mobile"):
        path = os.path.join(SHOTS, f"verify-{phase}.json")
        if not os.path.exists(path):
            log(f"missing phase {phase}")
            ok = False
            continue
        data = json.load(open(path, encoding="utf-8"))
        merged[phase] = data
        merged["shot_files"].extend(data.get("shots", []))
        errs = [c for c in data.get("console", []) if c["type"] == "error"]
        if errs or data.get("errors"):
            ok = False
    merged["console_errors"] = [
        c for p in ("shots", "i18n", "mobile")
        for c in merged.get(p, {}).get("console", []) if c["type"] == "error"
    ]
    merged["page_errors"] = [
        e for p in ("shots", "i18n", "mobile") for e in merged.get(p, {}).get("errors", [])
    ]
    merged["warning_count"] = len([
        c for p in ("shots", "i18n", "mobile")
        for c in merged.get(p, {}).get("console", []) if c["type"] == "warning"
    ])
    merged["ok"] = ok and not merged["console_errors"] and not merged["page_errors"]
    with open(os.path.join(SHOTS, "verify.json"), "w", encoding="utf-8") as f:
        json.dump(merged, f, indent=2, ensure_ascii=False)
    summary = {
        "ok": merged["ok"],
        "console_errors": len(merged["console_errors"]),
        "page_errors": len(merged["page_errors"]),
        "warnings": merged["warning_count"],
        "shots": merged["shot_files"],
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    if not merged["ok"]:
        print("CONSOLE ERRORS:", json.dumps(merged["console_errors"], ensure_ascii=False)[:2000])
        print("PAGE ERRORS:", merged["page_errors"][:5])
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
            fn = {"shots": phase_shots, "i18n": phase_i18n, "mobile": phase_mobile}[phase]
            sink = fn(pw)
    finally:
        httpd.shutdown()
    with open(os.path.join(SHOTS, f"verify-{phase}.json"), "w", encoding="utf-8") as f:
        json.dump(sink, f, indent=2, ensure_ascii=False)
    log(f"phase {phase} done: console={len([c for c in sink.get('console', []) if c['type'] == 'error'])} errors={len(sink.get('errors', []))}")


if __name__ == "__main__":
    main()
