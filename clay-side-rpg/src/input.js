/**
 * input.js — one control state for keyboard and touch. Edges (pressed) are
 * consumed once per frame so combos and shop shortcuts never double-fire.
 *
 * PC: ←→/AD move · Space/W jump · J attack · K L ; ' skills · Shift dash
 *     Q HP potion · V MP potion · R return scroll · E shop/menu · T taxi
 *     B cash shop · Y time · F auto · P pause · M mute
 */
const MAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'jump', ArrowUp: 'jump', KeyW: 'jump',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'skill1', KeyL: 'skill2', Semicolon: 'skill3', Quote: 'skill4',
  ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyF: 'auto',
  KeyQ: 'potion', KeyV: 'mana', KeyR: 'scroll',
  KeyE: 'interact', KeyT: 'taxi', KeyB: 'cash', KeyC: 'cash',
  KeyY: 'time', KeyM: 'mute', KeyP: 'pause', Escape: 'pause',
};

const EDGE = new Set([
  'jump', 'attack', 'skill1', 'skill2', 'skill3', 'skill4', 'dash', 'auto',
  'potion', 'mana', 'scroll', 'interact', 'taxi', 'cash', 'time', 'mute', 'pause',
]);

export class Input {
  constructor(touchRoot) {
    this.state = {
      left: false, right: false, jump: false, attack: false,
      skill1: false, skill2: false, skill3: false, skill4: false,
      dash: false, auto: false,
    };
    this.pressed = {
      jump: false, attack: false, skill1: false, skill2: false, skill3: false, skill4: false,
      dash: false, auto: false, potion: false, mana: false, scroll: false,
      interact: false, taxi: false, cash: false, time: false, mute: false, pause: false,
    };
    this.held = new Set();
    this.touch = [];
    this.enabled = true;
    this.blocked = false; // a DOM panel is open: ignore gameplay keys
    this.lastInputWasTouch = false;
    this._bindKeyboard();
    if (touchRoot) this._bindTouch(touchRoot);
    this._bindTouchDocument();
  }

  _bindKeyboard() {
    this._onKeyDown = (e) => {
      const act = MAP[e.code];
      if (!act) return;
      if (this.blocked && act !== 'pause') return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.held.has(e.code)) {
        this.held.add(e.code);
        if (EDGE.has(act)) this.pressed[act] = true;
      }
      if (this.state[act] !== undefined) this.state[act] = true;
      this.lastInputWasTouch = false;
    };
    this._onKeyUp = (e) => {
      const act = MAP[e.code];
      if (!act) return;
      this.held.delete(e.code);
      const still = [...this.held].some((k) => MAP[k] === act);
      if (!still && this.state[act] !== undefined) this.state[act] = false;
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', () => {
      for (const k in this.state) this.state[k] = false;
      this.held.clear();
    });
  }

  _bindTouch(root) {
    const buttons = root.querySelectorAll('[data-act]');
    for (const btn of buttons) this._bindButton(btn);
  }

  /** HUD와 패널 바깥의 [data-act] 버튼(동적 스킬 슬롯 등)도 잡는다. */
  _bindTouchDocument() {
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest && e.target.closest('[data-act]');
      if (!el || el._touchBound) return;
      this._bindButton(el);
      el._touchBound = true;
    }, true);
  }

  _bindButton(btn) {
    const act = btn.getAttribute('data-act');
    if (!act) return;
    if (this.touch.includes(btn)) return;
    this.touch.push(btn);
    const down = (ev) => {
      ev.preventDefault();
      if (this.blocked) return;
      btn.classList.add('active');
      if (this.state[act] !== undefined) this.state[act] = true;
      if (EDGE.has(act)) this.pressed[act] = true;
      this.lastInputWasTouch = true;
      if (btn.setPointerCapture && ev.pointerId !== undefined) {
        try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      }
    };
    const up = (ev) => {
      if (ev) ev.preventDefault();
      btn.classList.remove('active');
      if (this.state[act] !== undefined) this.state[act] = false;
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Read + clear edge flags for this frame. */
  consume() {
    const e = { ...this.pressed };
    for (const k in this.pressed) this.pressed[k] = false;
    return e;
  }

  snapshot() {
    return { ...this.state, ...this.pressed };
  }

  clear() {
    for (const k in this.state) this.state[k] = false;
    for (const k in this.pressed) this.pressed[k] = false;
    this.held.clear();
  }
}
