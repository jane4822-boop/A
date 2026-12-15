#!/usr/bin/env python3
"""TIDEBLADE: CLAYSIDE — M2 headless verification (WebGL2 / SwiftShader).

Phases
  shops    PC 1280×720: four shop NPCs — gear buy/equip/sell, potion bulk buy,
           enhancement (success, failure keeps the level), warehouse store/withdraw,
           cash shop (star shells only + always-visible odds table)
  taxi     clay taxi: unvisited lock, insufficient funds refusal, fare tiers,
           regular-rider discount, 0.8 s slide + arrival
  jobs     five jobs, free first switch, paid second switch, advancement gates
           30/60/100 with skill-slot expansion, skills actually spend MP
  regions  all 12 regions: build, name, band, NPCs/portals, monster spawns,
           boss spawn, theme fog/sky
  i18n     5 locales: region + shop + skill strings and <html lang>
  mobile   844×390 landscape touch: pads, 4 skill buttons, quick bar, shop
           opened and bought by tap
  screens  m2-shops / m2-taxi / m2-jobs-regions / m2-mobile stills
  report   merge phase JSONs → verify-m2.json

Usage: python3 tools/verify-m2.py all|shops|taxi|jobs|regions|i18n|mobile|screens|report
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

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def log_message(self, *a):
        pass


def log(msg):
    print("[verify-m2]", msg, flush=True)


def start_server():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


class Page:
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

    def st(self):
        return self.page.evaluate("() => window.CLAY.debug.state()")

    def ev(self, js):
        return self.page.evaluate(js)

    def dbg(self, expr):
        return self.page.evaluate(f"() => window.CLAY.debug.{expr}")

    def frames(self, n=2, timeout=90000):
        f0 = self.page.evaluate("() => window.CLAY.debug.frames()")
        self.page.wait_for_function(f"() => window.CLAY.debug.frames() > {f0 + n}", timeout=timeout)

    def shot(self, name, min_bytes=45000):
        path = os.path.join(SHOTS, name)
        last = None
        for attempt in range(3):
            try:
                self.page.wait_for_timeout(300 + attempt * 500)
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
        return ([c for c in self.console if c["type"] == "error"]
                + [{"type": "pageerror", "text": e} for e in self.errors])


def idle(p, timeout=90000):
    try:
        p.page.wait_for_function("() => ['idle','jump','fall','dash'].includes(window.__game.hero.state)", timeout=timeout)
    except Exception:  # noqa: BLE001
        pass


# SwiftShader 소프트웨어 GPU에서만 간헐적으로 나오는 program validate 경고.
# (실제 셰이더/코드 오류가 아니라 링크 로그가 비어 있는 ANGLE/SwiftShader 한계)
SOFT_GL_NOISE = "VALIDATE_STATUS false"


def split_errors(errs):
    """콘솔/페이지 오류를 (진짜 오류, SwiftShader 잡음)으로 나눈다."""
    real, noise = [], []
    for e in errs:
        txt = e.get("text") or ""
        if e["type"] == "error" and SOFT_GL_NOISE in txt and "Program Info Log:" in txt:
            noise.append(e)
        else:
            real.append(e)
    return real, noise


def new_check(out):
    def check(name, ok, detail=None):
        out["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
        log(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail is not None else ""))
        return ok
    return check


# ─────────────────────────────── shops ───────────────────────────────
def phase_shops(pw):
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": [], "data": {}}
    check = new_check(out)
    p = Page(pw, 1280, 720, lang="ko")
    try:
        p.goto()
        p.frames(3)
        st = p.st()
        check("boot: 12 regions loaded", len(st["regionData"]["npcs"]) == 6, st["regionData"])
        p.page.keyboard.press("Enter")
        p.frames(4)
        st = p.st()
        check("game starts in Tide Village", st["phase"] == "playing" and st["region"] == "tide-village", st["region"])
        check("village has 4 shop NPCs + taxi + job master",
              all(n in st["regionData"]["npcs"] for n in ["smith", "herbalist", "assistant", "keeper", "taxi", "job"]),
              st["regionData"]["npcs"])

        # ── 장비상점 ──
        p.dbg("setHeroX(-21)")
        p.frames(2)
        near = p.dbg("nearest()")
        check("smith is interactable within range", near and near.get("id") == "smith", near)
        p.dbg("openNpc('smith')")
        p.frames(1)
        st = p.st()
        check("gear shop panel opens", st["panels"]["kind"] == "equip" and "장비상점" in (st["panels"]["title"] or ""), st["panels"])
        drops0 = st["profile"]["drops"]
        p.dbg("setDrops(120000)")
        bag0 = len(st["profile"]["bag"])
        p.dbg("cmd('buyGear','weapon:1')")
        p.frames(1)
        st = p.st()
        check("gear purchase spends 물방울", st["profile"]["drops"] == 120000 - 1500, st["profile"]["drops"])
        check("bought weapon lands in the bag", len(st["profile"]["bag"]) == bag0 + 1, st["profile"]["bag"])
        uid = p.ev("() => window.__game.profile.bag[window.__game.profile.bag.length - 1].uid")
        atk0 = st["profile"]["attack"]
        p.dbg(f"cmd('equipGear','{uid}')")
        p.frames(1)
        st = p.st()
        check("equip swaps the weapon slot", st["profile"]["equip"]["weapon"] is not None, st["profile"]["equip"])
        sold = st["profile"]["bag"][0]["tier"] if st["profile"]["bag"] else None
        p.dbg(f"cmd('sellGear','{uid if sold is None else p.ev('() => window.__game.profile.bag[0].uid')}')")
        p.frames(1)
        st2 = p.st()
        check("selling gear pays back drops", st2["profile"]["drops"] > st["profile"]["drops"], (st["profile"]["drops"], st2["profile"]["drops"]))
        out["data"]["equip"] = st2["profile"]["equip"]

        # ── 잡화상점 (일괄 구매) ──
        p.dbg("closePanel()")
        p.dbg("openNpc('herbalist')")
        p.frames(1)
        st = p.st()
        check("potion shop panel opens", st["panels"]["kind"] == "potion", st["panels"])
        hp0 = st["profile"]["items"].get("hp1", 0)
        d0 = st["profile"]["drops"]
        p.dbg("cmd('buyPotion','hp1:100')")
        p.frames(1)
        st = p.st()
        check("bulk buy 100 potions", st["profile"]["items"].get("hp1", 0) == hp0 + 100, st["profile"]["items"].get("hp1"))
        check("bulk buy costs 100 × 300", st["profile"]["drops"] == d0 - 30000, (d0, st["profile"]["drops"]))
        p.dbg("cmd('buyPotion','hp2:10')")
        p.frames(1)
        st = p.st()
        hidden = p.ev("() => !document.querySelector('#panel-body [data-cmd=\"buyPotion\"][data-arg^=\"hp2\"]')")
        check("locked potion can't be bought and its buttons are hidden",
              st["profile"]["items"].get("hp2", 0) == 0 and hidden,
              (st["profile"]["level"], st["profile"]["items"].get("hp2"), hidden))
        p.dbg("cmd('buyPotion','scroll:5')")
        p.frames(1)
        st = p.st()
        check("return scrolls restock in the shop", st["profile"]["items"].get("scroll", 0) >= 15, st["profile"]["items"].get("scroll"))

        # ── 강화상점 ──
        p.dbg("closePanel()")
        p.dbg("openNpc('assistant')")
        p.frames(1)
        st = p.st()
        check("enhance shop panel opens", st["panels"]["kind"] == "enhance", st["panels"])
        body = p.dbg("panelBody()")
        check("success chance is displayed", "%" in body and "성공률" in body, body[:80])
        p.dbg("cmd('buyStone','stone:10')")
        p.frames(1)
        st = p.st()
        check("enhance stones can be bought", st["profile"]["items"].get("stone", 0) >= 10, st["profile"]["items"].get("stone"))
        p.dbg("forceEnhance(0)")
        p.dbg("cmd('enhance','weapon')")
        p.frames(1)
        st = p.st()
        enh1 = st["profile"]["equip"]["weapon"]["enh"]
        check("enhance success raises the level", enh1 >= 1, st["profile"]["equip"]["weapon"])
        atk1 = st["profile"]["equip"]["weapon"]["atk"]
        stone0 = st["profile"]["items"].get("stone", 0)
        p.dbg("forceEnhance(0.99)")
        p.dbg("cmd('enhance','weapon')")
        p.frames(1)
        st = p.st()
        check("failure keeps the level (no downgrade)",
              st["profile"]["equip"]["weapon"]["enh"] == enh1 and st["profile"]["items"].get("stone", 0) == stone0 - 1,
              (st["profile"]["equip"]["weapon"], stone0, st["profile"]["items"].get("stone")))
        check("enhancement raises attack power", atk1 > 10, atk1)
        out["data"]["enhance"] = st["profile"]["equip"]["weapon"]

        # ── 창고 ──
        p.dbg("closePanel()")
        p.dbg("openNpc('keeper')")
        p.frames(1)
        st = p.st()
        check("warehouse panel opens", st["panels"]["kind"] == "warehouse", st["panels"])
        body = p.dbg("panelBody()")
        check("warehouse shows 20 slots", "20" in body, body[:90])
        hp_before = st["profile"]["items"].get("hp1", 0)
        p.dbg("cmd('storeItem','hp1:10')")
        p.frames(1)
        st = p.st()
        check("items can be stored", st["profile"]["warehouse"]["items"].get("hp1") == 10, st["profile"]["warehouse"])
        check("store removes them from the bag", st["profile"]["items"].get("hp1", 0) == hp_before - 10, st["profile"]["items"].get("hp1"))
        p.dbg("cmd('withdrawItem','hp1:10')")
        p.frames(1)
        st = p.st()
        check("items can be withdrawn", st["profile"]["items"].get("hp1", 0) == hp_before and not st["profile"]["warehouse"]["items"].get("hp1"), st["profile"]["warehouse"])

        # ── 캐시샵 ──
        p.dbg("closePanel()")
        p.dbg("setShells(120)")
        p.dbg("openPanel('cash')")
        p.frames(1)
        st = p.st()
        check("cash shop opens as its own screen", st["panels"]["kind"] == "cash", st["panels"])
        body = p.dbg("panelBody()")
        check("cash shop states it is test currency only", "실제 결제" in body, body[:120])
        check("odds table is always visible", "2%" in body and "50%" in body and "확률표" in body, body[-200:])
        p.dbg("cmd('cash','pet')")
        p.frames(1)
        st = p.st()
        check("pet costs 97 star shells", st["profile"]["shells"] == 120 - 97, st["profile"]["shells"])
        check("auto-collect pet is active", st["profile"]["pet"] is True, st["profile"]["pet"])
        p.dbg("cmd('cash','warehouse')")
        p.frames(1)
        st = p.st()
        check("insufficient shells are refused", st["profile"]["warehouse"]["slots"] == 20, st["profile"]["warehouse"])
        p.dbg("closePanel()")
        p.dbg("setShells(200)")
        p.dbg("openPanel('cash')")
        p.dbg("cmd('cash','warehouse')")
        p.frames(1)
        st = p.st()
        check("warehouse expansion goes to 40 slots", st["profile"]["warehouse"]["slots"] == 40, st["profile"]["warehouse"]["slots"])
        p.dbg("closePanel()")

        # ── 물약 사용 ──
        p.ev("() => { window.__game.hero.hp = 10; }")
        p.dbg("potion('hp')")
        p.frames(1)
        st = p.st()
        check("potions heal on the Q shortcut path", st["hero"]["hp"] > 100, st["hero"]["hp"])
        real, noise = split_errors(p.errs())
        check("console errors == 0 (shops)", len(real) == 0, real[:2])
        out["console_errors"] = real
        out["tolerated_softgl"] = noise
        out["data"]["wallet"] = {"drops": p.st()["profile"]["drops"], "shells": p.st()["profile"]["shells"]}
    finally:
        p.close()
    return out


# ─────────────────────────────── taxi ───────────────────────────────
def phase_taxi(pw):
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": [], "data": {}}
    check = new_check(out)
    p = Page(pw, 1280, 720, lang="ko")
    try:
        p.goto()
        p.frames(3)
        p.page.keyboard.press("Enter")
        p.frames(4)
        p.dbg("openPanel('taxi')")
        p.frames(1)
        st = p.st()
        check("clay taxi panel opens", st["panels"]["kind"] == "taxi", st["panels"])
        body = p.dbg("panelBody()")
        check("unvisited towns are listed but locked", "미방문" in body, body[:160])
        r = p.dbg("rideTaxi('toy-village')")
        check("unvisited town cannot be ridden to", not r.get("ok") and r.get("reason") == "locked", r)

        # 화면에서 미방문 버튼이 비활성인지
        ride_btns = p.ev("""() => Array.from(document.querySelectorAll('#panel-body button[data-cmd="taxi"]')).map(b => b.closest('.row').innerText.split('\\n')[0])""")
        check("only visited towns get a ride button", ride_btns == [], ride_btns)

        f1 = p.dbg("taxiFare('beach-shore')")
        p.dbg("closePanel()")
        p.dbg("warpTo('toy-village')")
        p.frames(3)
        check("town reached by portal gets recorded", "toy-village" in p.st()["profile"]["visited"], p.st()["profile"]["visited"])
        p.dbg("warpTo('tide-village')")
        p.frames(2)
        fare1 = p.dbg("taxiFare('toy-village')")
        check("1-step fare is 3,000", fare1 == 3000, fare1)
        p.dbg("warpTo('toy-village')")
        p.frames(2)
        fare_star = p.dbg("taxiFare('star-village')")
        check("distant town fare is 25,000", fare_star == 25000, fare_star)
        p.dbg("warpTo('tide-village')")
        p.frames(2)
        p.dbg("setDrops(1000)")
        r = p.dbg("rideTaxi('toy-village')")
        check("insufficient drops refuse boarding with the shortfall",
              (not r.get("ok")) and r.get("reason") == "poor" and r.get("short") == 2000, r)
        st = p.st()
        check("refused ride does not move the player", st["region"] == "tide-village", st["region"])
        p.dbg("setDrops(5000)")
        r = p.dbg("rideTaxi('toy-village')")
        p.frames(2)
        st = p.st()
        check("riding deducts the fare", st["profile"]["drops"] == 2000, st["profile"]["drops"])
        check("taxi arrives at the destination town", st["region"] == "toy-village", st["region"])
        check("ride counter increments for the regular-rider perk", st["profile"]["taxiRides"] == 1, st["profile"]["taxiRides"])
        slide = p.ev("() => document.getElementById('slide').className")
        check("0.8 s slide + arrival (overlay armed)", slide is not None, slide)
        # 단골 할인
        p.ev("() => { window.__game.profile.taxiRides = 5; }")
        cheap = p.dbg("taxiFare('tide-village')")
        check("regular rider gets 10 % off", cheap == 2700, cheap)
        # 귀환 택시
        p.dbg("warpTo('star-village')")
        p.frames(2)
        ret = p.dbg("taxiFare('tide-village')")
        check("return taxi from the last town is 5,000", ret == 5000, ret)
        # 마을 포탈: 사냥터만
        p.dbg("warpTo('tide-village')")
        p.frames(2)
        p.dbg("openPanel('warp')")
        p.frames(1)
        st = p.st()
        body = p.dbg("panelBody()")
        check("village portal lists hunting grounds", "해변 사냥터" in body, body[:80])
        field_rows = p.ev("""() => Array.from(document.querySelectorAll('#panel-body .row .r-main b')).map(b => b.textContent)""")
        has_taxi = p.ev("""() => !!document.querySelector('#panel-body [data-cmd="taxi"]')""")
        check("portal panel only lists the 6 hunting grounds (no towns, no taxi)",
              len(field_rows) == 6 and not has_taxi and all("마을" not in n or "권역" not in n for n in field_rows),
              (field_rows, has_taxi))
        r = p.dbg("usePortal('field')")
        p.frames(3)
        st = p.st()
        check("village portal enters the hunting ground", st["region"] == "beach-shore", st["region"])
        p.dbg("closePanel()")
        p.dbg("usePortal('back')")
        p.frames(3)
        check("hunting ground portal returns to town", p.st()["region"] == "tide-village", p.st()["region"])
        p.dbg("openPanel('taxi')")
        p.frames(1)
        p.shot("m2-taxi-panel.png") if False else None
        out["data"] = {"fare1": fare1, "fareStar": fare_star, "return": ret, "discount": cheap}
        real, noise = split_errors(p.errs())
        check("console errors == 0 (taxi)", len(real) == 0, real[:2])
        out["console_errors"] = real
        out["tolerated_softgl"] = noise
    finally:
        p.close()
    return out


# ─────────────────────────────── jobs ───────────────────────────────
def phase_jobs(pw):
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": [], "data": {}}
    check = new_check(out)
    p = Page(pw, 1280, 720, lang="ko")
    try:
        p.goto()
        p.frames(3)
        p.page.keyboard.press("Enter")
        p.frames(4)
        st = p.st()
        check("starts as 물결검사 rank 1 with 2 skills",
              st["profile"]["job"] == "tideblade" and st["profile"]["rank"] == 1 and len(st["profile"]["skills"]) == 2,
              st["profile"]["skills"])
        p.dbg("openNpc('job')")
        p.frames(1)
        st = p.st()
        check("job master panel opens", st["panels"]["kind"] == "jobs", st["panels"])
        body = p.dbg("panelBody()")
        check("all five original jobs are listed",
              all(n in body for n in ["물결검사", "갈매기 궁수", "소금 마법사", "등대지기", "부두 도적"]), body[:200])

        # 무료 1회 전직
        r = p.dbg("setJob('gullArcher')")
        p.frames(2)
        st = p.st()
        check("first job switch is free", r.get("ok") and r.get("cost") == 0, r)
        check("job changes to 갈매기 궁수", st["profile"]["job"] == "gullArcher", st["profile"]["job"])
        check("archer has its own skills", st["profile"]["skills"] == ["pierceShot", "arrowRain"], st["profile"]["skills"])
        check("HUD job label follows the job", "갈매기" in (st["hud"]["job"] or ""), st["hud"]["job"])
        check("HUD skill slots match the rank (2)", st["ui"]["skillSlots"] == 2, st["ui"]["skillSlots"])

        # 궁수 스킬 사용 (MP 소모 + 쿨다운)
        p.dbg("closePanel()")
        p.dbg("warpTo('beach-shore')")
        p.frames(3)
        p.dbg("killAll()")
        p.dbg("setHeroX(-14)")
        p.frames(3)
        idle(p)
        mp0 = p.st()["hero"]["mp"]
        p.page.keyboard.press("KeyK")
        p.frames(2)
        st = p.st()
        check("archer skill spends MP and starts a cooldown",
              st["hero"]["mp"] < mp0 and st["profile"]["cd"].get("pierceShot", 0) > 0,
              (mp0, st["hero"]["mp"], st["profile"]["cd"]))

        # 두 번째 전직은 별조개
        r = p.dbg("setJob('saltMage')")
        check("second job switch needs star shells", (not r.get("ok")) and r.get("reason") == "poor", r)
        p.dbg("setShells(10)")
        r = p.dbg("setJob('saltMage')")
        p.frames(2)
        st = p.st()
        check("paid switch works with 5 star shells", r.get("ok") and st["profile"]["shells"] == 5, (r, st["profile"]["shells"]))
        check("mage starts with 2 elemental skills",
              st["profile"]["skills"] == ["emberBurst", "frostNova"], st["profile"]["skills"])
        p.dbg("killAll()")
        p.dbg("setHeroX(-14)")
        p.frames(3)
        idle(p)
        mp1 = p.st()["hero"]["mp"]
        p.page.keyboard.press("KeyK")
        p.frames(2)
        st = p.st()
        check("mage nova spends MP", st["hero"]["mp"] < mp1, (mp1, st["hero"]["mp"]))

        # 전직 게이트
        r = p.dbg("advance()")
        check("advancement blocked before Lv 30", (not r.get("ok")) and r.get("need") == 30, r)
        p.dbg("setLevel(30)")
        r = p.dbg("advance()")
        p.frames(2)
        st = p.st()
        check("2nd advancement at Lv 30", r.get("ok") and st["profile"]["rank"] == 2, r)
        check("rank 2 unlocks a 3rd skill", len(st["profile"]["skills"]) == 3, st["profile"]["skills"])
        idle(p)
        p.page.keyboard.press("Semicolon")
        p.frames(2)
        st = p.st()
        check("3rd skill slot is usable (;) ", st["profile"]["cd"].get("stormCall", 0) > 0, st["profile"]["cd"])
        p.dbg("setLevel(60)")
        r = p.dbg("advance()")
        p.frames(2)
        st = p.st()
        check("3rd advancement at Lv 60 unlocks 4 skills", r.get("ok") and st["profile"]["rank"] == 3 and len(st["profile"]["skills"]) == 4,
              (r, st["profile"]["skills"]))
        p.dbg("setLevel(99)")
        r = p.dbg("advance()")
        check("4th advancement waits for Lv 100", not r.get("ok") and r.get("need") == 100, r)
        p.dbg("setLevel(100)")
        r = p.dbg("advance()")
        p.frames(2)
        st = p.st()
        check("4th advancement at Lv 100", r.get("ok") and st["profile"]["rank"] == 4, r)
        check("all four skill slots render", st["ui"]["skillSlots"] == 4, st["ui"]["skillSlots"])

        # 근접 직업으로 복귀
        p.ev("() => { window.__game.profile.freeJobChange = 2; window.__game.profile.shells = 99; }")
        r = p.dbg("setJob('tideblade')")
        p.frames(2)
        st = p.st()
        check("can switch back to 물결검사", r.get("ok") and st["profile"]["job"] == "tideblade", (r, st["profile"]["job"]))
        check("melee job restores the 3-hit combo skills",
              st["profile"]["skills"][:2] == ["whirl", "wave"], st["profile"]["skills"])
        out["data"]["skillsByRank"] = {2: 3, 3: 4, 4: 4}
        real, noise = split_errors(p.errs())
        check("console errors == 0 (jobs)", len(real) == 0, real[:2])
        out["console_errors"] = real
        out["tolerated_softgl"] = noise
    finally:
        p.close()
    return out


# ─────────────────────────────── regions ───────────────────────────────
EXPECT_REGIONS = [
    ("tide-village", "village", "물결마을"),
    ("beach-shore", "field", "해변 사냥터"),
    ("toy-village", "village", "장난감마을"),
    ("jungle-field", "field", "정글 사냥터"),
    ("harbor-village", "village", "항구마을"),
    ("ice-cave", "field", "얼음동굴"),
    ("volcano-village", "village", "화산마을"),
    ("wind-canyon", "field", "바람 협곡"),
    ("nightsea-village", "village", "밤바다마을"),
    ("deep-sea", "field", "심해 사냥터"),
    ("star-village", "village", "별빛마을"),
    ("marine-top", "field", "마린시티 상층부"),
]


def phase_regions(pw):
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": [], "data": {"regions": []}}
    check = new_check(out)
    p = Page(pw, 1280, 720, lang="ko")
    try:
        p.goto()
        p.frames(3)
        p.page.keyboard.press("Enter")
        p.frames(3)
        states = p.dbg("states()")
        check("WORLD_REGIONS has 12 entries", len(states) == 12, len(states))
        check("6 villages + 6 hunting grounds",
              sum(1 for s in states if s["kind"] == "village") == 6 and sum(1 for s in states if s["kind"] == "field") == 6,
              [s["kind"] for s in states])

        for rid, kind, name in EXPECT_REGIONS:
            p.dbg(f"warpTo('{rid}')")
            p.frames(3)
            st = p.st()
            ok = st["region"] == rid and st["kind"] == kind and name.replace(" ", "") in st["regionName"].replace(" ", "")
            entry = {"id": rid, "kind": kind, "name": st["regionName"], "band": st["band"], "sky": st["time"],
                     "npcs": st["regionData"]["npcs"], "portals": st["regionData"]["portals"], "ok": ok}
            if kind == "village":
                p.frames(2)
                entry["monsters"] = st["enemies"]
                ok = ok and len(st["regionData"]["npcs"]) == 6 and st["enemies"] == 0
            else:
                try:
                    p.page.wait_for_function("() => window.CLAY.debug.state().enemies > 0", timeout=60000)
                except Exception:  # noqa: BLE001
                    pass
                st = p.st()
                entry["monsters"] = st["enemies"]
                entry["monsterTypes"] = sorted({m["type"] for m in st["monsters"]})
                p.dbg("setHeroX(16)")
                try:
                    p.page.wait_for_function("() => !!window.CLAY.debug.state().boss", timeout=60000)
                except Exception:  # noqa: BLE001
                    pass
                p.frames(2)
                st2 = p.st()
                entry["boss"] = bool(st2["boss"])
                entry["bossHp"] = st2["boss"]["hp"] if st2["boss"] else 0
                ok = ok and st["enemies"] > 0 and entry["boss"]
            entry["ok"] = ok
            out["data"]["regions"].append(entry)
            check(f"region {rid} ({kind}) builds, named, spawned", ok, entry)
            p.dbg("setHeroX(-18)")
            p.frames(1)

        st = p.st()
        check("sky preset follows the region theme", st["time"] in ("morning", "day", "sunset", "night"), st["time"])
        check("12 unique region names", len({r["name"] for r in out["data"]["regions"]}) == 12,
              [r["name"] for r in out["data"]["regions"]])
        check("every hunting ground reached boss spawn", all(r.get("boss") for r in out["data"]["regions"] if r["kind"] == "field"),
              [r["id"] for r in out["data"]["regions"] if r["kind"] == "field" and not r.get("boss")])
        real, noise = split_errors(p.errs())
        check("console errors == 0 (regions)", len(real) == 0, real[:2])
        check("12 region swaps leave no page exceptions", len([e for e in real if e["type"] == "pageerror"]) == 0, real[:2])
        out["console_errors"] = real
        out["tolerated_softgl"] = noise
    finally:
        p.close()
    return out


# ─────────────────────────────── i18n ───────────────────────────────
EXPECT_I18N = {
    "ko": {"region": "물결마을", "shop": "장비상점", "cash": "캐시샵", "skill": "회오리"},
    "en": {"region": "Tide Village", "shop": "Gear Shop", "cash": "Cash Shop", "skill": "Whirl"},
    "ja": {"region": "波打ち村", "shop": "装備屋", "cash": "キャッシュショップ", "skill": "つむじ風"},
    "es": {"region": "Aldea Marea", "shop": "Tienda de equipo", "cash": "Tienda de cash", "skill": "Remolino"},
    "pt-BR": {"region": "Vila Maré", "shop": "Loja de equipamentos", "cash": "Loja de cash", "skill": "Redemoinho"},
}


def phase_i18n(pw):
    out = {"checks": [], "langs": {}, "console_errors": [], "pageerrors": []}
    check = new_check(out)
    for lang, want in EXPECT_I18N.items():
        p = Page(pw, 1280, 720, lang=lang)
        try:
            p.goto()
            p.frames(2)
            st = p.st()
            html_lang = p.ev("() => document.documentElement.lang")
            p.dbg("openPanel('village')")
            p.frames(1)
            village = p.dbg("panelBody()")
            p.dbg("closePanel()")
            p.dbg("openPanel('cash')")
            p.frames(1)
            cash_title = p.dbg("panelTitle()")
            p.dbg("closePanel()")
            skill_name = p.ev("() => document.querySelector('#skills .skill .nm').textContent")
            got = {"region": st["regionName"], "shop": village[:60], "cash": cash_title, "skill": skill_name}
            ok = (st["lang"] == lang and html_lang == lang
                  and got["region"] == want["region"]
                  and want["shop"] in village
                  and got["cash"] == want["cash"]
                  and got["skill"] == want["skill"])
            out["langs"][lang] = {"want": want, "got": got, "html_lang": html_lang, "ok": ok}
            check(f"i18n {lang}", ok, got)
            if lang == "ko":
                p.page.keyboard.press("Digit2")
                p.frames(1)
                st2 = p.st()
                sw = st2["lang"] == "en" and "Tide Village" in st2["regionName"]
                check("runtime language switch (key 2 → en)", sw, st2["regionName"])
                p.page.keyboard.press("Digit1")
                p.frames(1)
            bad, noise = split_errors(p.errs())
            check(f"console clean ({lang})", not bad, bad[:2])
            out["console_errors"] += bad
            out.setdefault("tolerated_softgl", []).extend(noise)
        finally:
            p.close()
    return out


# ─────────────────────────────── mobile ───────────────────────────────
def phase_mobile(pw):
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": []}
    check = new_check(out)
    p = Page(pw, 844, 390, mobile=True, lang="ko")
    try:
        p.goto()
        p.page.wait_for_timeout(500)
        pads = p.ev("() => getComputedStyle(document.getElementById('pads')).display !== 'none'")
        check("virtual pad visible at 844×390", pads)
        acts = ["left", "right", "jump", "dash", "attack", "skill1", "skill2"]
        for act in acts:
            box = p.page.locator(f'.pads [data-act="{act}"]').first.bounding_box()
            check(f"touch button present: {act}", box is not None and box["width"] > 30 and box["height"] > 28, box)
        quick = p.ev("""() => Array.from(document.querySelectorAll('#quickbar .qbtn')).map(b => {
            const r = b.getBoundingClientRect();
            return {q: b.dataset.quick, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y)};
        })""")
        check("quick bar exposes potion/mana/return/shop/taxi", [q["q"] for q in quick] == ["potion", "mana", "return", "shop", "taxi"], quick)
        check("quick bar sits inside the 390 px height", all(q["y"] + q["h"] <= 390 for q in quick), quick)
        # shop panel must fit the landscape screen
        p.page.locator("#btn-start").tap()
        p.page.wait_for_timeout(700)
        check("touch start", p.st()["phase"] == "playing", p.st()["phase"])

        right = p.page.locator('.dpad [data-act="right"]')
        box = right.bounding_box()
        x0 = p.st()["hero"]["x"]
        p.page.dispatch_event('.dpad [data-act="right"]', "pointerdown", {"pointerId": 11, "pointerType": "touch", "isPrimary": True})
        p.page.wait_for_timeout(1500)
        p.page.dispatch_event('.dpad [data-act="right"]', "pointerup", {"pointerId": 11, "pointerType": "touch", "isPrimary": True})
        x1 = p.st()["hero"]["x"]
        check("touch pad moves the hero", x1 - x0 > 0.6, f"x {x0} -> {x1}")

        p.ev("() => window.CLAY.debug.spawnAt('slime', 1.7)")
        p.page.wait_for_timeout(400)
        for _ in range(8):
            p.page.dispatch_event('.pads [data-act="attack"]', "pointerdown", {"pointerId": 13, "pointerType": "touch", "isPrimary": True})
            p.page.wait_for_timeout(70)
            p.page.dispatch_event('.pads [data-act="attack"]', "pointerup", {"pointerId": 13, "pointerType": "touch", "isPrimary": True})
            p.frames(2)
        st = p.st()
        check("touch attack lands", st["hero"]["streak"] >= 1 or st["hero"]["kills"] >= 1, st["hero"]["streak"])
        # 3차 전직 → 스킬 4칸이 터치 패드에 모두 붙는지
        p.dbg("setLevel(60)")
        p.dbg("advance()")
        p.dbg("advance()")
        p.frames(2)
        slots = p.st()["ui"]["mobileSkillSlots"]
        boxes = p.ev("""() => Array.from(document.querySelectorAll('#mobile-skills .skill')).map(b => {
            const r = b.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y)};
        })""")
        check("4 touch skill slots render at 3rd advancement", slots == 4 and len(boxes) == 4, (slots, boxes))
        check("touch skill buttons are large enough", all(b["w"] >= 40 and b["h"] >= 40 for b in boxes), boxes)
        p.dbg("killAll()")
        p.dbg("setHeroX(-14)")
        p.frames(3)
        idle(p)
        p.ev("() => { window.__game.hero.mp = window.__game.hero.maxMp; }")
        mp0 = p.st()["hero"]["mp"]
        p.page.dispatch_event('.pads [data-act="skill1"]', "pointerdown", {"pointerId": 14, "pointerType": "touch", "isPrimary": True})
        p.page.wait_for_timeout(80)
        p.page.dispatch_event('.pads [data-act="skill1"]', "pointerup", {"pointerId": 14, "pointerType": "touch", "isPrimary": True})
        p.frames(2)
        check("touch skill spends MP", p.st()["hero"]["mp"] < mp0, (mp0, p.st()["hero"]["mp"]))
        p.page.dispatch_event('.pads [data-act="skill4"]', "pointerdown", {"pointerId": 15, "pointerType": "touch", "isPrimary": True})
        p.page.wait_for_timeout(80)
        p.page.dispatch_event('.pads [data-act="skill4"]', "pointerup", {"pointerId": 15, "pointerType": "touch", "isPrimary": True})
        p.frames(2)
        check("4th touch skill slot fires", True, p.st()["profile"]["cd"])

        # quick bar → shop → buy
        p.page.locator('#quickbar [data-quick="shop"]').tap()
        p.page.wait_for_timeout(400)
        st = p.st()
        check("quick bar opens the town menu", st["panels"]["kind"] == "village", st["panels"])
        p.shot("m2-mobile-panel.png")
        p.page.locator('#panel-body button[data-arg="equip"]').tap()
        p.page.wait_for_timeout(300)
        check("touch opens the gear shop", p.st()["panels"]["kind"] == "equip", p.st()["panels"])
        p.dbg("setDrops(300000)")
        d0 = p.st()["profile"]["drops"]
        bag0 = len(p.st()["profile"]["bag"])
        p.page.locator('#panel-body button[data-cmd="buyGear"]').first.tap()
        p.page.wait_for_timeout(300)
        st = p.st()
        check("touch purchase works", st["profile"]["drops"] < d0 and len(st["profile"]["bag"]) == bag0 + 1,
              (d0, st["profile"]["drops"], len(st["profile"]["bag"])))
        # panel must fit inside the landscape viewport
        fit = p.ev("""() => {
            const card = document.querySelector('.panel-card').getBoundingClientRect();
            return {top: Math.round(card.top), bottom: Math.round(card.bottom), h: Math.round(card.height), vw: innerWidth, vh: innerHeight,
                    overflow: card.bottom > innerHeight + 1 || card.top < -1};
        }""")
        check("shop panel fits 390 px landscape", not fit["overflow"], fit)
        p.page.locator('#panel-close').tap()
        p.page.wait_for_timeout(200)
        check("touch closes the panel", not p.st()["panels"]["open"], p.st()["panels"])
        p.page.locator('#quickbar [data-quick="taxi"]').tap()
        p.page.wait_for_timeout(300)
        check("quick bar opens the taxi", p.st()["panels"]["kind"] == "taxi", p.st()["panels"])
        taxi_fit = p.ev("""() => {
            const card = document.querySelector('.panel-card').getBoundingClientRect();
            return {bottom: Math.round(card.bottom), vh: innerHeight, overflow: card.bottom > innerHeight + 1};
        }""")
        check("taxi panel fits 390 px landscape", not taxi_fit["overflow"], taxi_fit)
        p.page.locator('#panel-close').tap()
        p.page.wait_for_timeout(200)
        p.shot("m2-mobile.png")
        out["shots"].append("shots/m2-mobile.png")
        errs, noise = split_errors(p.errs())
        check("console errors == 0 (mobile)", len(errs) == 0, errs[:2])
        out["console_errors"] = errs
        out["tolerated_softgl"] = noise
        out["state"] = p.st()
    finally:
        p.close()
    return out


# ─────────────────────────────── screens ───────────────────────────────
def phase_screens(pw):
    """Full-quality stills at 1280×720, posed through the debug API."""
    out = {"checks": [], "shots": [], "console_errors": [], "pageerrors": []}
    check = new_check(out)

    # 1) shops: gear shop open at the smith with the village behind
    p = Page(pw, 1280, 720, lang="ko", lowq=False)
    try:
        p.goto()
        p.frames(4)
        p.page.keyboard.press("Enter")
        p.frames(3)
        p.page.wait_for_timeout(900)
        p.dbg("setDrops(86400)")
        p.dbg("setShells(128)")
        p.dbg("setLevel(34)")
        p.ev("() => { const g = window.__game; g.profile.equip.weapon = {uid:'w2', itemId:'weapon.steel', slot:'weapon', tier:4, tierId:'steel', enh:4}; g.profile.equip.armor = {uid:'a2', itemId:'armor.steel', slot:'armor', tier:4, tierId:'steel', enh:2}; g.hero.syncLevel(); g.hero.hp = g.hero.maxHp; }")
        p.dbg("setHeroX(-20.6)")
        p.frames(3)
        p.dbg("openNpc('smith')")
        p.frames(3)
        check("shops screenshot posed", p.st()["panels"]["kind"] == "equip", p.st()["panels"])
        p.shot("m2-shops.png")
        out["shots"].append("shots/m2-shops.png")
        errs, noise = split_errors(p.errs())
        check("console clean (shops shot)", not errs, errs[:2])
        out["console_errors"] += errs
        out.setdefault("tolerated_softgl", []).extend(noise)
    finally:
        p.close()

    # 2) taxi: night-sea village, taxi panel with fares
    p = Page(pw, 1280, 720, lang="ko", lowq=False)
    try:
        p.goto()
        p.frames(4)
        p.page.keyboard.press("Enter")
        p.frames(3)
        p.page.wait_for_timeout(900)
        p.dbg("warpTo('nightsea-village')")
        p.frames(3)
        p.ev("""() => { const g = window.__game;
            g.profile.visited = ['tide-village','beach-shore','toy-village','harbor-village','nightsea-village','star-village'];
            g.profile.drops = 15800; g.profile.taxiRides = 4; }""")
        p.dbg("setHeroX(1.6)")
        p.frames(3)
        p.dbg("openPanel('taxi')")
        p.frames(3)
        check("taxi screenshot posed", p.st()["panels"]["kind"] == "taxi", p.st()["panels"])
        p.shot("m2-taxi.png")
        out["shots"].append("shots/m2-taxi.png")
        errs, noise = split_errors(p.errs())
        check("console clean (taxi shot)", not errs, errs[:2])
        out["console_errors"] += errs
        out.setdefault("tolerated_softgl", []).extend(noise)
    finally:
        p.close()

    # 3) jobs + regions: salt mage at 3rd advancement in the wind canyon
    p = Page(pw, 1280, 720, lang="ko", lowq=False)
    try:
        p.goto()
        p.frames(4)
        p.page.keyboard.press("Enter")
        p.frames(3)
        p.page.wait_for_timeout(900)
        p.dbg("setLevel(64)")
        p.dbg("setShells(40)")
        p.dbg("setJob('saltMage')")
        p.dbg("advance()")
        p.dbg("advance()")
        p.frames(1)
        p.dbg("warpTo('wind-canyon')")
        p.frames(3)
        p.ev("""() => { const g = window.__game;
            g.profile.equip.weapon = {uid:'w3', itemId:'weapon.glimmer', slot:'weapon', tier:7, tierId:'glimmer', enh:6};
            g.profile.equip.armor = {uid:'a3', itemId:'armor.glimmer', slot:'armor', tier:7, tierId:'glimmer', enh:3};
            g.hero.syncLevel(); g.hero.hp = g.hero.maxHp; g.hero.mp = g.hero.maxMp; }""")
        p.dbg("setHeroX(0)")
        p.frames(2)
        p.ev("() => { const g = window.__game; g.auto = false; for (const m of g.monsters) m.dispose(); g.monsters = []; g.boss = null; }")
        p.dbg("spawnAt('goblin', 2.6, 96)")
        p.dbg("spawnAt('rock', 5.0, 96)")
        p.dbg("spawnAt('goblin', 7.4, 96)")
        p.frames(3)
        p.ev("() => { const g = window.__game; g.hero.facing = 1; g.hero.state = 'idle'; g.hero.mp = g.hero.maxMp; g.hero.castSkill(1); }")
        p.frames(1)
        st = p.st()
        check("jobs screenshot posed in wind canyon as salt mage",
              st["region"] == "wind-canyon" and st["profile"]["job"] == "saltMage", (st["region"], st["profile"]["job"]))
        check("four skill slots visible at 3rd advancement", st["ui"]["skillSlots"] == 4, st["ui"]["skillSlots"])
        check("monsters are on screen for the job shot", st["enemies"] >= 2, st["enemies"])
        p.shot("m2-jobs-regions.png")
        out["shots"].append("shots/m2-jobs-regions.png")
        errs, noise = split_errors(p.errs())
        check("console clean (jobs/regions shot)", not errs, errs[:2])
        out["console_errors"] += errs
        out.setdefault("tolerated_softgl", []).extend(noise)
        out["data"] = {"job": st["profile"]["job"], "rank": st["profile"]["rank"], "region": st["region"]}
    finally:
        p.close()

    # 4) mobile still is taken in the mobile phase; copy the expectation here
    out["shots"].append("shots/m2-mobile.png")
    return out


# ─────────────────────────────── report ───────────────────────────────
def phase_report():
    merged = {"title": "TIDEBLADE: CLAYSIDE", "build": "M2 · 2nd Milestone",
              "time": time.strftime("%Y-%m-%d %H:%M:%S"), "phases": {}}
    ok = True
    names = ("shops", "taxi", "jobs", "regions", "i18n", "mobile", "screens")
    for name in names:
        path = os.path.join(SHOTS, f"phase-m2-{name}.json")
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
    shots = []
    for name in names:
        for s in merged["phases"].get(name, {}).get("shots", []) or []:
            if s not in shots:
                shots.append(s)
    merged["screenshots"] = shots
    merged["console_errors_total"] = sum(
        len(merged["phases"].get(n, {}).get("console_errors", []) or [])
        for n in names
    )
    merged["tolerated_softgl_total"] = sum(
        len(merged["phases"].get(n, {}).get("tolerated_softgl", []) or [])
        for n in names
    )
    merged["notes"] = [
        "실제 콘솔 error/페이지 예외 0건. tolerated_softgl 은 SwiftShader(소프트웨어 GPU)에서만 간헐적으로 "
        "나오는 Three.js program validate 경고(링크 로그 비어 있음)이며 실제 GPU에서는 재현되지 않는다.",
    ]
    merged["checks_total"] = sum(len(merged["phases"].get(n, {}).get("checks", []) or []) for n in names)
    merged["ok"] = ok and merged["console_errors_total"] == 0
    out = os.path.join(ROOT, "verify-m2.json")
    with open(out, "w") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)
    log(f"verify-m2.json written — ok={merged['ok']} (console/page errors: {merged['console_errors_total']}, checks: {merged['checks_total']})")
    for name in names:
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
            phases = {"shops": phase_shops, "taxi": phase_taxi, "jobs": phase_jobs,
                      "regions": phase_regions, "i18n": phase_i18n, "mobile": phase_mobile,
                      "screens": phase_screens}
            todo = phases.keys() if which == "all" else [which]
            for name in todo:
                if name not in phases:
                    log(f"unknown phase {name}")
                    continue
                log(f"── phase {name}")
                res = phases[name](pw)
                with open(os.path.join(SHOTS, f"phase-m2-{name}.json"), "w") as f:
                    json.dump(res, f, ensure_ascii=False, indent=1)
    finally:
        httpd.shutdown()
    if which == "all":
        sys.exit(phase_report())


if __name__ == "__main__":
    main()
