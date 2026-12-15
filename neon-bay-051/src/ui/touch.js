/**
 * M4 touch controls — left-bottom virtual stick, right-bottom action cluster.
 *
 *  ┌ stick (move) ┐                              ┌ run  ┐┌ jump ┐
 *  │              │                              ├ board┤├ attack┤
 *  └──────────────┘                              └──────┘└──────┘
 *
 * Any drag elsewhere on the 3D view turns the camera (Player._attachTouch),
 * so the stick and the look gesture never fight over the same pointer.
 */
import { t } from '../i18n.js';

const ICON = {
  attack:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l2.5 5.9 6.2.6-4.7 4.2 1.4 6.2L12 15.8 6.6 19.1l1.4-6.2L3.3 8.7l6.2-.6z"/></svg>',
  run: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="stroke" d="M5.5 4.5L12 12l-6.5 7.5M12.5 4.5L19 12l-6.5 7.5"/></svg>',
  jump: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="stroke" d="M12 20.5V5M5 11.8L12 4.2l7 7.6"/></svg>',
  board:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="stroke" d="M3.4 16.4v-3.2l2.1-4.7c.3-.7 1-1.1 1.8-1.1h9.4c.8 0 1.5.4 1.8 1.1l2.1 4.7v3.2M3.4 13.2h17.2"/><circle class="stroke" cx="7.4" cy="17.2" r="1.9"/><circle class="stroke" cx="16.6" cy="17.2" r="1.9"/></svg>',
};

export class TouchPad {
  constructor({ player, city, hud }) {
    this.player = player;
    this.city = city;
    this.hud = hud;
    this.root = document.createElement('div');
    this.root.className = 'touch-ui';
    this.root.id = 'touch-ui';
    this.root.innerHTML = `
      <div class="tstick" id="t-stick" aria-label="move">
        <div class="tstick-base"></div>
        <div class="tstick-glow"></div>
        <div class="tstick-knob"><i></i></div>
      </div>
      <div class="tpads">
        <div class="tpads-tools">
          <button class="tbtn tiny" id="t-swap" type="button"></button>
          <button class="tbtn tiny" id="t-aim" type="button"></button>
        </div>
        <div class="tgrid">
          <button class="tbtn" id="t-run" type="button"><span class="ico">${ICON.run}</span><span class="lbl"></span></button>
          <button class="tbtn" id="t-jump" type="button"><span class="ico">${ICON.jump}</span><span class="lbl"></span></button>
          <button class="tbtn" id="t-board" type="button"><span class="ico">${ICON.board}</span><span class="lbl"></span></button>
          <button class="tbtn primary" id="t-attack" type="button"><span class="ico">${ICON.attack}</span><span class="lbl"></span></button>
        </div>
      </div>`;
    hud.root.append(this.root);
    this.el = {
      stick: this.root.querySelector('#t-stick'),
      knob: this.root.querySelector('.tstick-knob'),
      run: this.root.querySelector('#t-run'),
      jump: this.root.querySelector('#t-jump'),
      board: this.root.querySelector('#t-board'),
      attack: this.root.querySelector('#t-attack'),
      swap: this.root.querySelector('#t-swap'),
      aim: this.root.querySelector('#t-aim'),
    };
    this.labels = {
      run: this.el.run.querySelector('.lbl'),
      jump: this.el.jump.querySelector('.lbl'),
      board: this.el.board.querySelector('.lbl'),
      attack: this.el.attack.querySelector('.lbl'),
    };
    this.radius = 46;
    this._stick();
    this._buttons();
    this._relabel();
    document.addEventListener('nb:locale', () => this._relabel());
  }

  _relabel() {
    for (const k of ['run', 'jump', 'attack'])
      this.labels[k].textContent = t('m4.' + k);
    this.labels.board.textContent = t(
      this.player.ride ? 'm2.exit' : 'm4.board',
    );
    this.el.swap.textContent = t('m2.swap');
    this.el.aim.textContent = t('m2.aim');
    this.el.stick.setAttribute(
      'aria-label',
      t('m4.stick'),
    );
  }

  /* --------------------------------------------------------------- stick */
  _stick() {
    const base = this.el.stick,
      knob = this.el.knob,
      p = this.player,
      R = this.radius;
    let id = null,
      cx = 0,
      cy = 0;
    const apply = (vx, vy) => {
      // vy is +forward (screen up), so the knob travels -vy on the page axis
      knob.style.transform = `translate(-50%,-50%) translate(${vx * R}px, ${-vy * R}px)`;
    };
    const move = (e) => {
      const dx = e.clientX - cx,
        dy = e.clientY - cy;
      const len = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, len / R);
      const vx = (dx / len) * k,
        vy = -(dy / len) * k;
      p.touch.stick = { active: true, id, vx, vy };
      apply(vx, vy);
    };
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (id !== null) return;
      id = e.pointerId;
      try {
        base.setPointerCapture(id);
      } catch (_) {
        /* synthetic */
      }
      const r = base.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      base.classList.add('active');
      move(e);
    });
    base.addEventListener('pointermove', (e) => {
      if (id === null || e.pointerId !== id) return;
      e.preventDefault();
      move(e);
    });
    const end = (e) => {
      if (id === null || (e.pointerId !== undefined && e.pointerId !== id))
        return;
      id = null;
      p.touch.stick = { active: false, id: null, vx: 0, vy: 0 };
      apply(0, 0);
      base.classList.remove('active');
    };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    base.addEventListener('lostpointercapture', end);
  }

  /* ------------------------------------------------------------- buttons */
  _buttons() {
    const p = this.player,
      c = this.city;
    const tap = (el, fn) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('press');
        fn(e);
      });
      const up = () => el.classList.remove('press');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    };
    tap(this.el.attack, (e) => c.beginAttack(e.pointerId));
    tap(this.el.run, () => p.setRun(!p.runToggle));
    tap(this.el.jump, () => p.jump());
    tap(this.el.board, () => c.board());
    tap(this.el.swap, () => c.swap());
    tap(this.el.aim, () => c.aim());
  }

  get visible() {
    // fixed-position elements report offsetParent === null, so measure instead
    return this.root.getClientRects().length > 0 && getComputedStyle(this.root).display !== 'none';
  }

  update() {
    if (!this.visible) return;
    const p = this.player,
      c = this.city;
    this.el.run.classList.toggle('on', p.runToggle);
    this.el.aim.classList.toggle('on', !!p.ads);
    this.el.swap.classList.toggle('on', !!c.armed);
    const near = c.nearCar;
    const canBoard = !p.ride && near && near.car && near.d <= 3.2;
    this.el.board.classList.toggle('near', !!canBoard);
    this.el.board.classList.toggle('on', !!p.ride);
    const currently = this.labels.board.textContent;
    const wanted = t(p.ride ? 'm2.exit' : 'm4.board');
    if (currently !== wanted) this.labels.board.textContent = wanted;
    this.el.attack.classList.toggle('armed', !!c.armed);
  }
}
