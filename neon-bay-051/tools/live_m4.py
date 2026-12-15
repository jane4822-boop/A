#!/usr/bin/env python3
"""NEON BAY 051 — live check on GitHub Pages.

Verifies HTTP 200 + M4 build identity and captures live screenshots on
desktop (1280x720) and a touch phone (844x390), including a held stick.
"""
import json
import os
import sys
import time
import urllib.request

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

URL = "https://jane4822-boop.github.io/A/neon-bay-051/"
SHOTS = "/workspace/work/A-deploy/neon-bay-051/shots"
OUT = "/workspace/browser"
ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
]


def head(url):
    req = urllib.request.Request(url, method="GET", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.status, len(r.read())


def main():
    for path in ["", "src/main.js", "src/ui/touch.js", "locales/ko.json"]:
        status, size = head(URL + path)
        print(f"HTTP {status} {path or 'index.html'} ({size} bytes)")
    time.sleep(3)
    report = {"live": URL}
    with sync_playwright() as pw:
        # ---------- desktop
        b = pw.chromium.launch(args=ARGS)
        page = b.new_context(viewport={"width": 1280, "height": 720}).new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:300]))
        page.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
        page.goto(URL, wait_until="domcontentloaded", timeout=180000)
        page.wait_for_function("() => window.NB051 && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=240000)
        report["title"] = page.title()
        report["padDesktop"] = page.evaluate("() => window.NB051.debug.pad().visible")
        report["version"] = page.evaluate("() => window.NB051.debug.state().title")
        page.evaluate("() => window.NB051.debug.setTime('day')")
        page.evaluate("""() => { const nb = window.NB051, p = nb.player;
            const c = p.city.fleet.cars.find(k => k.dir === 0) || p.city.fleet.cars[0];
            const off = new nb.THREE.Vector3(-c.w/2 - 2.6, 0, 0).applyQuaternion(c.root.quaternion);
            p.teleport(c.root.position.x + off.x, c.root.position.z + off.z, c.root.rotation.y);
            p.zoom = 0.75; }""")
        page.evaluate("() => window.NB051.debug.press(['KeyW','ShiftLeft'])")
        page.wait_for_timeout(2200)
        st = page.evaluate("() => window.NB051.debug.state().player")
        report["liveRun"] = {"speed": st["speed"], "grounded": st["grounded"]}
        page.wait_for_timeout(600)
        page.screenshot(path=f"{OUT}/m4-live-pc.png")
        page.evaluate("() => window.NB051.debug.release(['KeyW','ShiftLeft'])")
        b.close()

        # ---------- phone
        b = pw.chromium.launch(args=ARGS)
        ctx = b.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)[:300]))
        page.goto(URL, wait_until="domcontentloaded", timeout=180000)
        page.wait_for_function("() => window.NB051 && window.NB051.debug.ready", timeout=240000)
        page.wait_for_function("() => window.NB051.debug.frames() > 8", timeout=240000)
        pad = page.evaluate("() => window.NB051.debug.pad()")
        report["pad"] = {"visible": pad["visible"], "buttons": [b_["label"] for b_ in pad["buttons"]],
                         "stick": pad["stick"]}
        page.evaluate("""() => { const nb = window.NB051, p = nb.player;
            const c = p.city.fleet.cars.find(k => k.dir === 0) || p.city.fleet.cars[0];
            const off = new nb.THREE.Vector3(-c.w/2 - 2.6, 0, 0).applyQuaternion(c.root.quaternion);
            p.teleport(c.root.position.x + off.x, c.root.position.z + off.z, c.root.rotation.y); }""")
        sx = pad["stick"]["x"] + pad["stick"]["w"] / 2
        sy = pad["stick"]["y"] + pad["stick"]["h"] / 2
        cdp = ctx.new_cdp_session(page)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": sx, "y": sy, "id": 1}]})
        for k in range(1, 6):
            cdp.send("Input.dispatchTouchEvent",
                     {"type": "touchMove", "touchPoints": [{"x": sx, "y": sy - 12 * k, "id": 1}]})
            page.wait_for_timeout(40)
        page.wait_for_timeout(1600)
        st2 = page.evaluate("() => window.NB051.debug.state().player")
        kn = page.evaluate("() => window.NB051.pad.el.knob.style.transform")
        page.wait_for_timeout(400)
        page.screenshot(path=f"{OUT}/m4-live-mobile.png")
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        report["liveMobile"] = {"speed": st2["speed"], "moved2d": None, "knob": kn,
                                "stick": page.evaluate("() => ({...window.NB051.player.touch.stick})")}
        b.close()
    report["errors"] = errs
    print(json.dumps(report, ensure_ascii=False, indent=2))
    with open(os.path.join(SHOTS, "verify-m4-live.json"), "w") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
