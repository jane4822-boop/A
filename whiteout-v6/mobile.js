/* ============================================================================
   WHITEOUT — 모바일 레이어 (mobile.js)
   ----------------------------------------------------------------------------
   ■ 왜 필요한가
   원본 번들은 PC 입력(마우스 + 포인터락)을 전제로 일시정지를 호출한다.
     · document pointerlockchange → !pointerLockElement && mt==="play" → $r()
     · window.onblur             → mt==="play" → $r()
     · #pause.onclick            → $r()
     · #settings.onclick         → uf()   (설정 모달)
   모바일에는 포인터락이 없고 blur 는 주소창·알림창·앱전환·WebView 포커스 이동
   등으로 PC보다 훨씬 자주 발생한다. 그래서 "화면을 터치하면 설정/일시정지 모달이
   뜨는" 것처럼 보인다. 게다가 세로 화면에서 #zoom(조준)/#det(기폭) 버튼이 화면
   중앙 우측에 놓여 있어, 시점을 돌리려고 오른쪽을 드래그하면 그 버튼이 눌렸다.

   ■ 이 레이어가 하는 일
   1) 모바일에서는 위 진입 경로를 모두 막고, "일시정지 버튼을 실제로 탭"했을
      때만 $r() 이 열리도록 일회성 티켓을 발급한다.
   2) 터치 입력(조이스틱·시점·사격·각 버튼)을 pointerId 기반으로 독립 추적한다.
      FIRE 를 누른 채 드래그하면 "사격 유지 + 시점 회전"이 동시에 일어난다.
   3) 회전·리사이즈·포커스 상실·pointercancel 마다 입력을 즉시 0으로 초기화해
      왼쪽 이동이 고착되는 현상을 막는다.
   4) 가로 모드를 강제·안내하고 세로일 때 회전 안내를 띄운다.
   ========================================================================= */
(function () {
  'use strict';
  if (window.__WOM) return;

  var doc = document;
  var $ = function (id) { return doc.getElementById(id); };
  var now = function () { return performance.now(); };
  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }

  /* ------------------------------------------------------------- 환경 판정 */
  var coarse = safe(function () { return matchMedia('(pointer:coarse)').matches; }, false);
  var mobile = !!(coarse || (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window);

  function api() { return window.__WOMAPI || null; }
  function gameState() {
    var a = api();
    return a ? safe(function () { return a.state(); }, null) : null;
  }
  function mode() { var s = gameState(); return s ? s.mode : 'home'; }
  function isMobile() { return mobile; }

  /* ------------------------------------------------------------------ 상태 */
  var P = new Map();          // pointerId -> {role,id,x,y,x0,y0,moved,t0,pressedEl}
  var pauseTicket = false;    // $r() 1회 진입 허가
  var pausePress = null;      // {id,x,y,t0}  일시정지 버튼 탭 후보
  var armedAt = 0;            // 인게임 진입 시각
  var portraitOptOut = false;
  var forced = false;          // CSS 90° 강제 가로 모드
  var ROT = false;             // 터치 좌표계 90° 변환 여부
  var lastMode = 'home';
  var LOOK = 1.55;            // 시점 드래그 배율
  var FIRE_LOOK = LOOK * 0.9; // FIRE 드래그는 조금 둔하게
  var MAX_MOVE = 12, MAX_TIME = 650;

  /* --------------------------------------------------- 번들 경로 가드들 */
  // 번들 자체 터치 처리와의 이중 입력을 막는다 (모바일에서는 여기서 전담)
  function takeTouch(e) { return mobile && (!e || e.pointerType !== 'mouse'); }
  function takeMove(e) { return mobile && (!e || e.pointerType !== 'mouse'); }
  function takeUp(e) { return mobile && (!e || e.pointerType !== 'mouse'); }

  // $r() 최종 방어 : 모바일에서는 티켓이 있어야만 열린다
  function allowPause() {
    if (!mobile) return true;
    if (pauseTicket) { pauseTicket = false; return true; }
    return false;
  }
  // window.onblur : 모바일은 모달을 열지 않고 입력만 초기화
  function guardBlur() {
    if (!mobile) return false;
    resetInput('blur');
    return true;
  }
  // pointerlock 해제 : 모바일은 포인터락을 쓰지 않는다
  function guardLock() { return mobile; }
  // 설정 모달 직접 진입 : 플레이 중이면 막는다
  function guardSettings() { return mobile && mode() === 'play'; }

  /* --------------------------------------------------------------- 입력 초기화 */
  function resetInput(reason) {
    var a = api();
    P.forEach(function (st) {
      if (st.role === 'fire' && a) safe(function () { a.fire(false); });
      if (st.pressedEl) st.pressedEl.classList.remove('pressed');
    });
    P.clear();
    pausePress = null;
    if (a) {
      safe(function () { a.stickVec(0, 0); });
      safe(function () { a.fire(false); });
    }
    var f = $('fire');
    if (f) f.classList.remove('pressed');
    var pp = $('pause');
    if (pp) pp.classList.remove('pressed');
    lastReset = reason || '';
  }
  var lastReset = '';

  /* ------------------------------------------------------------- HUD / 회전 */
  function isPortrait() { return innerHeight >= innerWidth; }
  function rotateWanted() { return mobile && !portraitOptOut && !forced && isPortrait(); }
  function rotateVisible() { var r = $('rotate'); return !!(r && r.open); }

  function syncRotate() {
    var el = $('rotate');
    if (!el) return;
    var show = rotateWanted() && mode() === 'play';
    if (show && !el.open) { safe(function () { el.showModal(); }); }
    else if (!show && el.open) { safe(function () { el.close(); }); }
  }

  function enterLandscape() {
    if (!mobile) return;
    var root = doc.documentElement;
    var p = null;
    if (!doc.fullscreenElement) {
      p = safe(function () {
        return root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : null;
      }, null);
    }
    var lock = function () {
      var o = screen.orientation;
      if (o && typeof o.lock === 'function') {
        var lp = safe(function () { return o.lock('landscape'); }, null);
        if (lp && lp.catch) lp.catch(function () { });
      }
      syncRotate();
    };
    if (p && p.then) p.then(lock, lock); else lock();
    setTimeout(syncRotate, 120);
    setTimeout(syncRotate, 420);
  }
  function stageW() { return forced ? innerHeight : innerWidth; }
  function stageH() { return forced ? innerWidth : innerHeight; }
  function kickResize() {
    safe(function () { if (typeof window.onresize === 'function') window.onresize(); });
    refreshPadRect();
  }

  function enterForced() {
    if (!mobile) return;
    forced = true; ROT = true; portraitOptOut = false;
    doc.documentElement.classList.add('wom-rot');
    resetInput('forced');
    kickResize();
    setTimeout(function () { kickResize(); resetInput('forced'); }, 60);
    setTimeout(function () { kickResize(); resetInput('forced'); }, 260);
    syncRotate();
  }
  function exitForced() {
    if (!forced) return;
    forced = false; ROT = false;
    doc.documentElement.classList.remove('wom-rot');
    resetInput('forced-exit');
    kickResize();
    setTimeout(kickResize, 60);
  }

  function portraitGo() {
    exitForced();
    portraitOptOut = true;
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      safe(function () { screen.orientation.unlock(); });
    }
    syncRotate();
  }

  /* --------------------------------------------------------------- 조이스틱 */
  var padRect = null;
  function refreshPadRect() {
    var pad = $('pad');
    padRect = pad ? pad.getBoundingClientRect() : null;
  }
  function stickTo(x, y) {
    var a = api();
    if (!a) return;
    if (!padRect) refreshPadRect();
    if (!padRect) return;
    var cx = padRect.left + padRect.width / 2, cy = padRect.top + padRect.height / 2;
    var nx = (x - cx) / (padRect.width * 0.5), ny = (y - cy) / (padRect.height * 0.5);
    var m = Math.sqrt(nx * nx + ny * ny);
    if (m > 1) { nx /= m; ny /= m; m = 1; }
    if (m < 0.16) { nx = 0; ny = 0; }
    if (ROT) { var rx = nx; nx = ny; ny = -rx; }
    a.stickVec(nx, ny);
  }
  function stickFree(st) {
    var a = api();
    if (!a) return;
    var R = 62;
    var nx = (st.x - st.x0) / R, ny = (st.y - st.y0) / R;
    var m = Math.sqrt(nx * nx + ny * ny);
    if (m > 1) { nx /= m; ny /= m; m = 1; }
    if (m < 0.16) { nx = 0; ny = 0; }
    if (ROT) { var rx2 = nx; nx = ny; ny = -rx2; }
    a.stickVec(nx, ny);
  }
  function hasRole(role) {
    var found = false;
    P.forEach(function (st) { if (st.role === role) found = true; });
    return found;
  }

  /* --------------------------------------------------------------- 터치 처리 */
  function hitId(e) {
    var t = e.target;
    if (!t) return '';
    if (t.closest) {
      if (t.closest('#pause')) return 'pause';
      var b = t.closest('#touch button');
      if (b) return b.id;
    }
    return t.id || (t.tagName ? t.tagName.toLowerCase() : '');
  }

  function press(el) {
    if (!el) return;
    el.classList.add('pressed');
    setTimeout(function () { el.classList.remove('pressed'); }, 120);
  }

  function onDown(e) {
    if (!mobile || e.pointerType === 'mouse') return;
    var a = api();
    if (!a) return;
    var id = hitId(e);
    var m = mode();
    var el = e.target;

    /* 일시정지 : "탭"만 후보로 등록 (실제 실행은 up 에서) */
    if (id === 'pause') {
      if (m !== 'play' || pausePress) return;
      e.preventDefault();
      e.stopPropagation();
      pausePress = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: now() };
      safe(function () { el.setPointerCapture(e.pointerId); });
      press($('pause'));
      return;
    }

    if (m !== 'play' || rotateVisible() || rotateWanted()) return;

    e.preventDefault();

    if (id === 'pad') {
      if (hasRole('stick')) return;            // 조이스틱은 한 손가락만
      refreshPadRect();
      var st = { role: 'stick', id: id, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t0: now(), pressedEl: null };
      P.set(e.pointerId, st);
      stickTo(e.clientX, e.clientY);
      safe(function () { el.setPointerCapture(e.pointerId); });
      return;
    }

    if (id === 'fire') {
      if (hasRole('fire')) return;             // 사격은 한 손가락만
      var stf = { role: 'fire', id: id, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t0: now(), pressedEl: $('fire') };
      P.set(e.pointerId, stf);
      safe(function () { a.fire(true); });
      var f = $('fire');
      if (f) f.classList.add('pressed');
      safe(function () { el.setPointerCapture(e.pointerId); });
      return;
    }

    /* 화면 드래그 : 좌측 42% 는 가상 스틱, 나머지는 시점 */
    if (id === 'world' || id === 'hud' || id === 'touch' || id === '') {
      var left = e.clientX < innerWidth * 0.42;
      if (left && !hasRole('stick')) {
        var st2 = { role: 'stickfree', id: 'stickfree', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t0: now(), pressedEl: null };
        P.set(e.pointerId, st2);
        stickFree(st2);
      } else {
        var st3 = { role: 'look', id: 'look', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t0: now(), pressedEl: null };
        P.set(e.pointerId, st3);
      }
      safe(function () { el.setPointerCapture(e.pointerId); });
      return;
    }

    /* 즉시 실행 버튼 (pointerdown 즉시 트리거 → 클릭 지연 없음) */
    var acted = true;
    if (id === 'jump') safe(function () { a.jump(); });
    else if (id === 'dash') safe(function () { a.dash(); });
    else if (id === 'zoom') safe(function () { a.ads(); });
    else if (id === 'refill') safe(function () { a.reload(); });
    else if (id === 'det') safe(function () { a.det(); });
    else if (/^slot[123]$/.test(id)) safe(function () { a.weapon(+id.charAt(4)); });
    else acted = false;
    if (!acted) return;
    press(el);
    P.set(e.pointerId, { role: 'btn', id: id, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t0: now(), pressedEl: null });
    safe(function () { el.setPointerCapture(e.pointerId); });
  }

  function onMove(e) {
    if (!mobile || e.pointerType === 'mouse') return;
    var a = api();
    if (!a) return;

    if (pausePress && pausePress.id === e.pointerId) {
      if (Math.abs(e.clientX - pausePress.x) + Math.abs(e.clientY - pausePress.y) > MAX_MOVE) {
        pausePress = null;
        var pp = $('pause'); if (pp) pp.classList.remove('pressed');
      }
      return;
    }

    var st = P.get(e.pointerId);
    if (!st || st.role === 'btn') return;
    if (mode() !== 'play' || rotateWanted()) return;
    e.preventDefault();

    var dx = e.clientX - st.x, dy = e.clientY - st.y;
    st.moved += Math.abs(dx) + Math.abs(dy);
    st.x = e.clientX; st.y = e.clientY;

    if (ROT) { var tdx = dx, tdy = dy; dx = tdy; dy = -tdx; }   // 90° 회전 좌표계 보정

    if (st.role === 'look') {
      if (hasRole('fire')) return;                     // FIRE 가 시점 우선권을 갖는다
      a.look(dx * LOOK, dy * LOOK);
    } else if (st.role === 'fire') {
      a.look(dx * FIRE_LOOK, dy * FIRE_LOOK);          // ★ 사격 + 에임 동시
    } else if (st.role === 'stick') {
      stickTo(e.clientX, e.clientY);
    } else if (st.role === 'stickfree') {
      stickFree(st);
    }
  }

  function onUp(e) {
    if (!mobile || e.pointerType === 'mouse') return;
    var a = api();

    if (pausePress && pausePress.id === e.pointerId) {
      var dist = Math.abs(e.clientX - pausePress.x) + Math.abs(e.clientY - pausePress.y);
      var dt = now() - pausePress.t0;
      pausePress = null;
      var pp = $('pause'); if (pp) pp.classList.remove('pressed');
      if (a && dist <= MAX_MOVE && dt <= MAX_TIME && mode() === 'play' && !rotateWanted()) {
        pauseTicket = true;
        safe(function () { a.pause(); });
      }
      return;
    }

    var st = P.get(e.pointerId);
    if (!st) return;
    P.delete(e.pointerId);

    if (st.role === 'stick' || st.role === 'stickfree') {
      if (a) safe(function () { a.stickVec(0, 0); });
    } else if (st.role === 'fire') {
      if (a) safe(function () { a.fire(false); });
      var f = $('fire'); if (f) f.classList.remove('pressed');
    }
  }

  doc.addEventListener('pointerdown', onDown, { capture: true, passive: false });
  doc.addEventListener('pointermove', onMove, { capture: true, passive: false });
  doc.addEventListener('pointerup', onUp, { capture: true, passive: false });
  doc.addEventListener('pointercancel', onUp, { capture: true, passive: false });
  window.addEventListener('lostpointercapture', function (e) {
    if (!mobile) return;
    if (P.has(e.pointerId)) { onUp(e); }
    if (pausePress && pausePress.id === e.pointerId) { pausePress = null; }
  }, true);
  doc.addEventListener('touchcancel', function () { if (mobile) resetInput('touchcancel'); }, { passive: true });
  doc.addEventListener('contextmenu', function (e) {
    if (mobile && e.target && e.target.closest && e.target.closest('#world,#touch,#pause')) e.preventDefault();
  }, true);

  // 첫 실제 터치가 보이면 모바일 모드 확정 (pointer:coarse 오판정 보정)
  window.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch' && !mobile) mobile = true;
  }, true);

  /* ----------------------------------------------- 생명주기 : 입력 고착 방지 */
  document.addEventListener('visibilitychange', function () {
    if (mobile && doc.hidden) resetInput('visibility');
  });
  window.addEventListener('pagehide', function () { if (mobile) resetInput('pagehide'); });
  window.addEventListener('blur', function () { if (mobile) resetInput('blur'); });
  window.addEventListener('focus', function () { refreshPadRect(); });

  /* ------------------------------------------------------------- 화면 동기 */
  function tick() {
    var m = mode();
    if (m !== lastMode) {
      if (m === 'play') armedAt = now();
      else resetInput('mode:' + m);
      lastMode = m;
    }
    if (mobile && m === 'play') {
      var t = $('touch');
      if (t && t.hidden) { t.hidden = false; refreshPadRect(); }
      var h = $('hud'); if (h && h.hidden) h.hidden = false;
      var p = $('pause'); if (p && p.hidden) p.hidden = false;
    }
    syncRotate();
  }
  setInterval(tick, 250);
  tick();

  function onViewportChange() {
    resetInput('viewport');
    refreshPadRect();
    syncRotate();
  }
  window.addEventListener('resize', onViewportChange);
  try {
    var mqLand = matchMedia('(orientation: landscape)');
    var mqOnLand = function () {
      if (!isPortrait() && forced) exitForced();
      onViewportChange();
    };
    if (mqLand.addEventListener) mqLand.addEventListener('change', mqOnLand);
    else if (mqLand.addListener) mqLand.addListener(mqOnLand);
  } catch (e) { }
  window.addEventListener('orientationchange', onViewportChange);
  doc.addEventListener('fullscreenchange', onViewportChange);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', refreshPadRect);
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener('change', onViewportChange);
  }

  /* ------------------------------------------------------------- 시작 연결 */
  doc.addEventListener('click', function (e) {
    if (!mobile || !e.target || !e.target.closest) return;
    if (e.target.closest('#start')) enterLandscape();
    else if (e.target.closest('#land')) { portraitOptOut = false; enterLandscape(); syncRotate(); }
    else if (e.target.closest('#force')) { enterForced(); }
    else if (e.target.closest('#pgo')) portraitGo();
  }, true);

  /* ------------------------------------------------------------------ export */
  window.__WOM = {
    isMobile: isMobile,
    stageW: stageW,
    stageH: stageH,
    takeTouch: takeTouch,
    takeMove: takeMove,
    takeUp: takeUp,
    guardBlur: guardBlur,
    guardLock: guardLock,
    guardSettings: guardSettings,
    allowPause: allowPause,
    resetInput: resetInput,
    rotateShown: function () { return rotateWanted(); },
    enterLandscape: enterLandscape,
    enterForced: enterForced,
    exitForced: exitForced,
    portraitGo: portraitGo,
    diag: function () {
      var s = gameState();
      return {
        mobile: mobile, coarse: coarse,
        mode: s ? s.mode : null,
        portrait: isPortrait(),
        rotateVisible: rotateVisible(),
        forced: forced, rot: ROT,
        pointers: P.size,
        stick: s ? s.stick : null,
        firing: s ? !!s.firing : null,
        yaw: s ? +s.yaw.toFixed(3) : null,
        pitch: s ? +s.pitch.toFixed(3) : null,
        ammo: s ? s.ammo : null,
        hp: s ? s.hp : null,
        slot: s ? s.slot : null,
        ads: s ? !!s.ads : null,
        pos: s ? [+s.px.toFixed(2), +s.py.toFixed(2), +s.pz.toFixed(2)] : null,
        lastReset: lastReset,
        padRect: padRect ? [Math.round(padRect.left), Math.round(padRect.top), Math.round(padRect.width)] : null
      };
    }
  };
})();
