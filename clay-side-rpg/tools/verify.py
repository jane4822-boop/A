#!/usr/bin/env python3
"""[M1 아카이브] TIDEBLADE: CLAYSIDE — 1차 MVP(웨이브 빌드) 검증 스크립트.

2차 마일스톤(M2)은 웨이브 대신 지역 사냥터·상점·택시 구조라 이 스크립트는 현재 빌드에서
그대로 통과하지 않습니다. M2 검증은 tools/verify-m2.py 를 쓰세요.

Original docstring:
TIDEBLADE: CLAYSIDE — headless Chromium (WebGL2 / SwiftShader) verification.

Phases (SwiftShader renders this scene slowly, so each phase opens its own page):
  shots   → 01-title / 02-combat / 03-skill-boss, PC keyboard: move, jump,
            attack combo, whirl, shockwave, enemy kill, boss damage + console clean
  i18n    → ?lang=ko|en|ja|es|pt-BR → HUD strings and <html lang> must switch
  mobile  → 844×390 landscape touch: virtual pad moves the hero, attack button
            lands hits, screenshot 04-mobile.png
  report  → merge phase JSONs into verify.json, exit 1 on any failed check

Usage: python3 tools/verify.py shots|i18n|mobile|report|all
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
PORT = 8177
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


def start_server():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


class Page:
    """One browser+page+console sink."""

    def __init__(self, pw, width, height, mobile=False, lang="ko", lowq=True):
        self.browser = pw.chromium.launch(args=ARGS)
        kw = {"viewport": {"width": width, "height": height}, "device_scale_factor": 1}
        if mobile:
            kw.update(is_mobile=True, has_touch=True,
                      user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
                                 "(KHTML, like Gecko) Chrome/126 Mobile Safari/537.36")
        self.ctx = self.browser.new_context(**kw)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(180000)
        self.console = []
        self.errors = []
        self.page.on("console", lambda m: self.console.append({"type": m.type, "text": m.text}))
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.url = f"{URL}?lang={lang}" + ("&q=low" if lowq else "")

    def goto(self):
        self.page.goto(self.url, wait_until="domcontentloaded")
        self.page.wait_for_function("() => window.CLAY && window.CLAY.debug.ready", timeout=180000)

    def state(self):
        return self.page.evaluate("() => window.CLAY.debug.state()")

    def shot(self, name, min_bytes=45000):
        path = os.path.join(SHOTS, name)
        last = None
        for attempt in range(3):
            try:
                self.page.wait_for_timeout(400 + attempt * 600)
                self.page.screenshot(path=path, animations="disabled", timeout=240000)
                size = os.path.getsize(path)
                if size < min_bytes:
                    raise RuntimeError(f"blank frame ({size} bytes)")
                log(f"shot {name} ({size // 1024} KB)")
                return path
            except Exception as exc:  # noqa: BLE001
                last = exc
        raise RuntimeError(f"screenshot {name} failed: {last}")

    def close(self):
        try:
            self.browser.close()
        except Exception:  # noqa: BLE001
            pass

    def errs(self):
        return [c for c in self.console if c["type"] == "error"] + [{"type": "pageerror", "text": e} for e in self.errors]


# ───────────────────────────── phase: PC shots ─────────────────────────────
def _frames(p, n=2, timeout=60000):
    """Wait for n rendered frames (SwiftShader fps is low and uneven, so every
    input step is paced by frames instead of wall time)."""
    f0 = p.page.evaluate("() => window.CLAY.debug.frames()")
    p.page.wait_for_function(f"() => window.CLAY.debug.frames() > {f0 + n}", timeout=timeout)


def _idle(p, timeout=60000):
    try:
        p.page.wait_for_function(
            "() => ['idle','jump','fall','dash'].includes(window.__game.hero.state)", timeout=timeout)
    except Exception:  # noqa: BLE001
        pass


def _shots_interactions(pw, out, check):
    """Real keyboard play at 1280×720 on the software-GPU preset (?q=low).
    Same gameplay code as the shipped build; only MSAA/shadows/pixel-ratio are
    dialled down so SwiftShader can render fast enough to play."""
    p = Page(pw, 1280, 720, lang="ko", lowq=True)
    try:
        p.goto()
        _frames(p, 3)
        st = p.state()
        out["boot"] = st
        check("webgl2 available", p.page.evaluate("() => !!document.createElement('canvas').getContext('webgl2')"))
        check("title constant is GAME_TITLE", st["title"] == "TIDEBLADE: CLAYSIDE", st["title"])
        check("title screen visible", p.page.evaluate("() => !document.getElementById('title').classList.contains('hidden')"))
        check("korean locale from ?lang=ko", st["lang"] == "ko", st["lang"])

        p.page.keyboard.press("Enter")
        _frames(p, 3)
        st = p.state()
        check("game starts on key press", st["phase"] == "playing", st["phase"])
        check("title overlay hidden", p.page.evaluate("() => document.getElementById('title').classList.contains('hidden')"))

        # move
        x0 = p.state()["hero"]["x"]
        p.page.keyboard.down("ArrowRight")
        x1 = x0
        for _ in range(24):
            _frames(p, 1)
            x1 = p.state()["hero"]["x"]
            if x1 - x0 > 1.2:
                break
        p.page.keyboard.up("ArrowRight")
        _frames(p, 2)
        check("keyboard move (ArrowRight)", x1 - x0 > 1.0, f"x {x0} -> {x1}")

        # jump
        air = 0.0
        p.page.keyboard.press("Space")
        for _ in range(14):
            _frames(p, 1)
            air = max(air, p.state()["hero"]["y"])
            if air > 0.8:
                break
        check("jump leaves the ground", air > 0.7, f"peak y={air}")
        _idle(p)

        # attack a spawned slime until it dies
        p.page.evaluate("() => { window.CLAY.debug.spawnAt('slime', 1.8); window.CLAY.debug.spawnAt('slime', -1.9); }")
        _frames(p, 2)
        for _ in range(18):
            p.page.keyboard.press("KeyJ")
            _frames(p, 2)
            if p.state()["kills"] >= 1:
                break
        st = p.state()
        check("attack combo lands hits", st["hero"]["streak"] >= 1 or st["kills"] > 0,
              f"streak={st['hero']['streak']} kills={st['kills']}")
        check("enemy defeated in combat", st["kills"] >= 1, f"kills={st['kills']} hits={st['hero'].get('streak')}")
        out["combat_state"] = {k: st[k] for k in ("wave", "enemies", "kills", "drops")}
        out["combo"] = st["hero"]["streak"]

        # whirlwind
        _idle(p)
        mp0 = p.state()["hero"]["mp"]
        p.page.keyboard.press("KeyK")
        _frames(p, 2)
        st = p.state()
        check("whirlwind spends MP + starts cooldown",
              st["hero"]["mp"] < mp0 and st["hero"]["cdWhirl"] > 0,
              f"mp {mp0} -> {st['hero']['mp']}, cd={st['hero']['cdWhirl']}, state={st['hero']['state']}")
        # shockwave (whirlwind must finish first)
        _idle(p)
        mp1 = p.state()["hero"]["mp"]
        p.page.keyboard.press("KeyL")
        _frames(p, 2)
        st = p.state()
        check("shockwave spends MP + starts cooldown",
              st["hero"]["mp"] < mp1 and st["hero"]["cdWave"] > 0,
              f"mp {mp1} -> {st['hero']['mp']}, cd={st['hero']['cdWave']}, state={st['hero']['state']}")

        # dash
        _idle(p)
        xd0 = p.state()["hero"]["x"]
        p.page.keyboard.press("ShiftLeft")
        _frames(p, 3)
        xd1 = p.state()["hero"]["x"]
        check("dash moves the hero faster than walking", abs(xd1 - xd0) > 0.5, f"x {xd0} -> {xd1}")

        # boss
        p.page.evaluate("() => window.CLAY.debug.spawnBoss()")
        _frames(p, 3)
        st = p.state()
        boss = st.get("boss")
        check("boss spawns with a full HP bar", bool(boss) and boss["hp"] > 0, boss)
        if boss:
            p.page.evaluate(f"() => window.CLAY.debug.setHeroX({boss['x'] - 3.4})")
            _frames(p, 3)
        hp0 = (p.state().get("boss") or {}).get("hp")
        _idle(p)
        p.page.keyboard.press("KeyK")
        _frames(p, 3)
        p.page.keyboard.press("KeyL")
        _frames(p, 3)
        for _ in range(4):
            p.page.keyboard.press("KeyJ")
            _frames(p, 2)
        st = p.state()
        hp1 = (st.get("boss") or {}).get("hp")
        check("skills damage the boss", hp0 is not None and hp1 is not None and hp1 < hp0, f"boss hp {hp0} -> {hp1}")
        out["boss"] = st.get("boss")

        # auto-hunt + language + time
        p.page.keyboard.press("KeyF")
        _frames(p, 2)
        check("auto-hunt toggles on", p.state()["auto"] is True)
        p.page.keyboard.press("KeyF")
        _frames(p, 1)
        p.page.keyboard.press("Digit3")
        _frames(p, 1)
        check("language hotkey 3 → ja", p.state()["lang"] == "ja", p.state()["lang"])
        p.page.keyboard.press("Digit1")
        _frames(p, 1)
        p.page.keyboard.press("KeyT")
        _frames(p, 2)
        check("time-of-day cycles the pipeline", p.state()["time"] != "day", p.state()["time"])
        for _ in range(3):
            p.page.keyboard.press("KeyT")
            _frames(p, 1)

        errs = p.errs()
        out["console_errors"] = [e for e in errs if e["type"] == "error"]
        out["pageerrors"] = [e for e in errs if e["type"] == "pageerror"]
        check("console errors == 0", len(out["console_errors"]) == 0, len(out["console_errors"]))
        check("page exceptions == 0", len(out["pageerrors"]) == 0, len(out["pageerrors"]))
    finally:
        p.close()


def _shots_screens(pw, out, check):
    """Full-quality (MSAA) stills at 1280×720. The scene is posed through the
    debug API so each frame is worth the slow software render."""
    p = Page(pw, 1280, 720, lang="ko", lowq=False)
    try:
        p.goto()
        _frames(p, 4)
        out["shots"].append("shots/01-title.png")
        p.shot("01-title.png")

        p.page.evaluate("() => { window.__game.start(); window.__game.ui.showTitle(false); }")
        p.page.wait_for_timeout(900)

        # combat: two slimes + a goblin closing in, hero mid-combo
        p.page.evaluate("""() => {
          const g = window.__game;
          g.hero.x = -10.5; g.camX = -10.5; g.hero.facing = 1;
          window.CLAY.debug.spawnAt('slime', 1.7);
          window.CLAY.debug.spawnAt('slime', 3.4);
          window.CLAY.debug.spawnAt('goblin', 4.9);
        }""")
        _frames(p, 4)
        p.page.keyboard.press("KeyJ")
        p.page.wait_for_timeout(140)
        p.page.keyboard.press("KeyJ")
        p.page.wait_for_timeout(140)
        p.page.keyboard.press("KeyJ")
        p.page.wait_for_timeout(120)
        p.page.keyboard.press("KeyK")
        p.page.wait_for_timeout(320)
        p.page.keyboard.press("KeyJ")
        _frames(p, 3)
        out["shots"].append("shots/02-combat.png")
        p.shot("02-combat.png")
        out["combat_pose"] = p.state()["hero"]

        # boss + skill impact
        p.page.evaluate("""() => {
          const g = window.__game;
          g.hero.x = 14.0; g.camX = 14.0; g.hero.facing = 1;
          window.CLAY.debug.spawnBoss();
        }""")
        _frames(p, 4)
        p.page.evaluate("""() => { const g = window.__game; if (g.boss) { g.hero.x = g.boss.x - 3.4; g.camX = g.hero.x; g.hero.facing = 1; } }""")
        _frames(p, 4)
        p.page.keyboard.press("KeyK")
        p.page.wait_for_timeout(500)
        p.page.keyboard.press("KeyL")
        p.page.wait_for_timeout(320)
        p.page.keyboard.press("KeyJ")
        _frames(p, 3)
        out["shots"].append("shots/03-skill-boss.png")
        p.shot("03-skill-boss.png")
        out["boss_pose"] = p.state()
        errs = p.errs()
        out["console_errors"] += [e for e in errs if e["type"] == "error"]
        out["pageerrors"] += [e for e in errs if e["type"] == "pageerror"]
        check("console errors == 0 (full quality)", len([e for e in errs if e["type"] in ("error", "pageerror")]) == 0)
    finally:
        p.close()


def phase_shots(pw):
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": []}

    def check(name, ok, detail=None):
        out["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
        log(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail is not None else ""))
        return ok

    _shots_interactions(pw, out, check)
    _shots_screens(pw, out, check)
    return out


# ─────────────────────────────── phase: i18n ───────────────────────────────
EXPECT = {
    "ko": {"lv": "Lv 1", "s1": "회오리", "s2": "충격파", "wave": "웨이브"},
    "en": {"lv": "Lv 1", "s1": "Whirl", "s2": "Shock", "wave": "Wave"},
    "ja": {"lv": "Lv 1", "s1": "つむじ", "s2": "衝撃", "wave": "ウェーブ"},
    "es": {"lv": "Nv 1", "s1": "Remolino", "s2": "Onda", "wave": "Oleada"},
    "pt-BR": {"lv": "Nv 1", "s1": "Redemoinho", "s2": "Choque", "wave": "Onda"},
}


def phase_i18n(pw):
    out = {"checks": [], "langs": {}}
    for lang, want in EXPECT.items():
        p = Page(pw, 1280, 720, lang=lang)
        try:
            p.goto()
            p.page.wait_for_timeout(500)
            st = p.state()
            hud = st["hud"]
            wave_lab = p.page.evaluate("() => document.querySelector('.wave .lab').textContent")
            html_lang = p.page.evaluate("() => document.documentElement.lang")
            got = {"lv": hud["lv"], "s1": hud["skill1"], "s2": hud["skill2"], "wave": wave_lab}
            ok = (st["lang"] == lang and html_lang == lang and
                  got["lv"] == want["lv"] and got["s1"] == want["s1"] and
                  got["s2"] == want["s2"] and got["wave"] == want["wave"])
            out["langs"][lang] = {"want": want, "got": got, "html_lang": html_lang, "ok": ok}
            out["checks"].append({"name": f"i18n {lang}", "ok": ok, "detail": got})
            log(("PASS " if ok else "FAIL ") + f"i18n {lang}: {got}")
            # runtime switch check on the korean page
            if lang == "ko":
                p.page.keyboard.press("Digit2")
                p.page.wait_for_timeout(400)
                st2 = p.state()
                sw = st2["hud"]["skill1"] == "Whirl" and st2["lang"] == "en"
                out["checks"].append({"name": "runtime language switch (key 2 → en)", "ok": sw, "detail": st2["hud"]})
                log(("PASS " if sw else "FAIL ") + "runtime language switch → en")
                p.shot("05-i18n-en.png")
                out.setdefault("shots", []).append("shots/05-i18n-en.png")
                p.page.keyboard.press("Digit1")
                p.page.wait_for_timeout(300)
            errs = p.errs()
            bad = [e for e in errs if e["type"] in ("error", "pageerror")]
            out.setdefault("console_errors", []).extend(bad)
            out["checks"].append({"name": f"console clean ({lang})", "ok": not bad, "detail": len(bad)})
        finally:
            p.close()
    return out


# ────────────────────────────── phase: mobile ──────────────────────────────
def phase_mobile(pw):
    out = {"checks": [], "shots": []}

    def check(name, ok, detail=None):
        out["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
        log(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail is not None else ""))

    p = Page(pw, 844, 390, mobile=True, lang="ko")
    try:
        p.goto()
        p.page.wait_for_timeout(600)
        pads_visible = p.page.evaluate("() => { const e = document.getElementById('pads'); return getComputedStyle(e).display !== 'none'; }")
        check("virtual pad visible on 844×390", pads_visible)
        for act in ("left", "right", "jump", "attack", "skill1", "skill2", "dash"):
            box = p.page.locator(f'.pads [data-act="{act}"]').first.bounding_box()
            check(f"touch button present: {act}", box is not None and box["width"] > 30 and box["height"] > 30, box)
        # tap start
        p.page.locator("#btn-start").tap()
        p.page.wait_for_timeout(800)
        check("touch start", p.state()["phase"] == "playing", p.state()["phase"])

        # hold right pad
        right = p.page.locator('.dpad [data-act="right"]')
        box = right.bounding_box()
        x0 = p.state()["hero"]["x"]
        p.page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)  # pointer warm-up
        p.page.dispatch_event('.dpad [data-act="right"]', "pointerdown", {"pointerId": 11, "pointerType": "touch", "isPrimary": True})
        p.page.wait_for_timeout(1800)
        p.page.dispatch_event('.dpad [data-act="right"]', "pointerup", {"pointerId": 11, "pointerType": "touch", "isPrimary": True})
        x1 = p.state()["hero"]["x"]
        check("touch pad moves the hero", x1 - x0 > 0.8, f"x {x0} -> {x1}")

        # jump pad
        p.page.dispatch_event('.pads [data-act="jump"]', "pointerdown", {"pointerId": 12, "pointerType": "touch", "isPrimary": True})
        p.page.wait_for_timeout(60)
        p.page.dispatch_event('.pads [data-act="jump"]', "pointerup", {"pointerId": 12, "pointerType": "touch", "isPrimary": True})
        peak = 0.0
        for _ in range(8):
            p.page.wait_for_timeout(130)
            peak = max(peak, p.state()["hero"]["y"])
        check("touch jump works", peak > 0.6, f"peak y={peak}")

        # attack via pad on a spawned slime
        p.page.evaluate("() => window.CLAY.debug.spawnAt('slime', 1.7)")
        p.page.wait_for_timeout(500)
        for _ in range(8):
            p.page.dispatch_event('.pads [data-act="attack"]', "pointerdown", {"pointerId": 13, "pointerType": "touch", "isPrimary": True})
            p.page.wait_for_timeout(80)
            p.page.dispatch_event('.pads [data-act="attack"]', "pointerup", {"pointerId": 13, "pointerType": "touch", "isPrimary": True})
            _frames(p, 2)
        st = p.state()
        check("touch attack lands hits", st["hero"]["streak"] >= 1 or st["kills"] >= 1,
              f"streak={st['hero']['streak']} kills={st['kills']}")

        # skill pad (wait until the attack animation is done)
        _idle(p)
        mp0 = p.state()["hero"]["mp"]
        p.page.dispatch_event('.pads [data-act="skill1"]', "pointerdown", {"pointerId": 14, "pointerType": "touch", "isPrimary": True})
        p.page.wait_for_timeout(80)
        p.page.dispatch_event('.pads [data-act="skill1"]', "pointerup", {"pointerId": 14, "pointerType": "touch", "isPrimary": True})
        _frames(p, 2)
        check("touch skill spends MP", p.state()["hero"]["mp"] < mp0, f"mp {mp0} -> {p.state()['hero']['mp']}")

        # landscape framing + hud
        out["shots"].append("shots/04-mobile.png")
        p.shot("04-mobile.png")
        out["state"] = p.state()
        errs = [e for e in p.errs() if e["type"] in ("error", "pageerror")]
        check("console errors == 0 (mobile)", len(errs) == 0, len(errs))
        out["console_errors"] = errs
    finally:
        p.close()
    return out


# ─────────────────────────────── report ───────────────────────────────
def phase_report():
    merged = {"title": "TIDEBLADE: CLAYSIDE", "build": "M1 · 1st MVP",
              "time": time.strftime("%Y-%m-%d %H:%M:%S"), "phases": {}}
    ok = True
    for name in ("shots", "i18n", "mobile"):
        path = os.path.join(SHOTS, f"phase-{name}.json")
        if not os.path.exists(path):
            merged["phases"][name] = {"missing": True}
            ok = False
            continue
        with open(path) as f:
            data = json.load(f)
        merged["phases"][name] = data
        for c in data.get("checks", []):
            if not c["ok"]:
                ok = False
    # de-duplicate screenshot list
    shots = []
    for name in ("shots", "i18n", "mobile"):
        for s in merged["phases"].get(name, {}).get("shots", []) or []:
            if s not in shots:
                shots.append(s)
    merged["screenshots"] = shots
    merged["console_errors_total"] = sum(
        len(merged["phases"].get(n, {}).get("console_errors", []) or []) + len(merged["phases"].get(n, {}).get("pageerrors", []) or [])
        for n in ("shots", "i18n", "mobile")
    )
    merged["ok"] = ok and merged["console_errors_total"] == 0
    out = os.path.join(ROOT, "verify.json")
    with open(out, "w") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)
    log(f"verify.json written — ok={merged['ok']} (console/page errors: {merged['console_errors_total']})")
    for name in ("shots", "i18n", "mobile"):
        checks = merged["phases"].get(name, {}).get("checks", [])
        bad = [c["name"] for c in checks if not c["ok"]]
        log(f"  {name}: {len(checks) - len(bad)}/{len(checks)} passed" + (f" — failed: {bad}" if bad else ""))
    return 0 if merged["ok"] else 1


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    if which == "report":
        sys.exit(phase_report())
    httpd = start_server()
    try:
        with sync_playwright() as pw:
            if which in ("shots", "all"):
                res = phase_shots(pw)
                with open(os.path.join(SHOTS, "phase-shots.json"), "w") as f:
                    json.dump(res, f, ensure_ascii=False, indent=1)
            if which in ("i18n", "all"):
                res = phase_i18n(pw)
                with open(os.path.join(SHOTS, "phase-i18n.json"), "w") as f:
                    json.dump(res, f, ensure_ascii=False, indent=1)
            if which == "screens":
                out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": []}
                def check(name, ok, detail=None):
                    out["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
                    log(("PASS " if ok else "FAIL ") + name)
                _shots_screens(pw, out, check)
                with open(os.path.join(SHOTS, "phase-screens.json"), "w") as f:
                    json.dump(out, f, ensure_ascii=False, indent=1)
            if which in ("mobile", "all"):
                res = phase_mobile(pw)
                with open(os.path.join(SHOTS, "phase-mobile.json"), "w") as f:
                    json.dump(res, f, ensure_ascii=False, indent=1)
    finally:
        httpd.shutdown()
    if which == "all":
        sys.exit(phase_report())


if __name__ == "__main__":
    main()
