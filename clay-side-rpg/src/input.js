/**
 * input.js — one control state for keyboard and touch. Edges (pressed) are
 * consumed once per frame so combos never double-fire.
 */
const MAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'jump', ArrowUp: 'jump', KeyW: 'jump',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'skill1', KeyX: 'skill1',
  KeyL: 'skill2', KeyC: 'skill2',
  ShiftLeft: 'dash', ShiftRight: 'dash', KeyV: 'dash',
  KeyF: 'auto',
};

const EDGE = new Set(['jump', 'attack', 'skill1', 'skill2', 'dash', 'auto']);

export class Input {
  constructor(touchRoot) {
    this.state = { left: false, right: false, jump: false, attack: false, skill1: false, skill2: false, dash: false, auto: false };
    this.pressed = { jump: false, attack: false, skill1: false, skill2: false, dash: false, auto: false };
    this.held = new Set();
    this.touch = [];
    this.enabled = true;
    this.lastInputWasTouch = false;
    this._bindKeyboard();
    if (touchRoot) this._bindTouch(touchRoot);
  }

  _bindKeyboard() {
    this._onKeyDown = (e) => {
      const act = MAP[e.code];
      if (!act) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.held.has(e.code)) {
        this.held.add(e.code);
        if (EDGE.has(act)) this.pressed[act] = true;
      }
      this.state[act] = true;
      this.lastInputWasTouch = false;
    };
    this._onKeyUp = (e) => {
      const act = MAP[e.code];
      if (!act) return;
      this.held.delete(e.code);
      // keep the state true while another key bound to the same action is held
      const still = [...this.held].some((k) => MAP[k] === act);
      if (!still) this.state[act] = false;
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
    for (const btn of buttons) {
      const act = btn.getAttribute('data-act');
      this.touch.push(btn);
      const down = (ev) => {
        ev.preventDefault();
        btn.classList.add('active');
        this.state[act] = true;
        if (EDGE.has(act)) this.pressed[act] = true;
        this.lastInputWasTouch = true;
        if (btn.setPointerCapture && ev.pointerId !== undefined) {
          try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        }
      };
      const up = (ev) => {
        if (ev) ev.preventDefault();
        btn.classList.remove('active');
        this.state[act] = false;
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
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
}
