/**
 * HUD — DOM overlay driven entirely by i18n keys.
 * Time-of-day buttons, language cycle, tonemap badge, speed/mode readout,
 * coordinates, FPS, help sheet and the OSM/VWorld attribution footer.
 */
import { t, nextLocale, setLocale, getLocale } from '../i18n.js';

const TIME_KEYS = [
  ['morning', '1'],
  ['day', '2'],
  ['sunset', '3'],
  ['night', '4'],
  ['blue', '5'],
];

export class Hud {
  constructor({ player, pipeline, onTime, onLocale }) {
    this.player = player;
    this.pipeline = pipeline;
    this.onTime = onTime;
    this.onLocale = onLocale;
    this.root = document.getElementById('hud');
    this.fps = 0;
    this._acc = 0;
    this._frames = 0;
    this._build();
    this.refresh();
    document.addEventListener('nb:locale', () => this.refresh());
  }

  _build() {
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-title"><span class="hud-logo"></span><span id="hud-title-text"></span></div>
        <div class="hud-actions">
          <div class="hud-times">
            ${TIME_KEYS.map(([k, key]) => `<button class="hud-time" data-time="${k}" title="${k}"><em>${key}</em><span data-i18n="hud.time.${k}"></span></button>`).join('')}
          </div>
          <button class="hud-chip" id="hud-tonemap" title="T"></button>
          <button class="hud-chip" id="hud-lang" title="L"></button>
          <button class="hud-chip" id="hud-help" title="H">?</button>
        </div>
      </div>
      <div class="hud-left">
        <div class="hud-mode"><span id="hud-mode-label"></span><b id="hud-speed"></b></div>
        <div class="hud-place"><span data-i18n="hud.place"></span><b id="hud-place-value"></b></div>
        <div class="hud-pos" id="hud-pos"></div>
      </div>
      <div class="hud-right">
        <div class="hud-stat"><span data-i18n="hud.fps"></span><b id="hud-fps">—</b></div>
        <div class="hud-stat"><span data-i18n="hud.time"></span><b id="hud-time-label"></b></div>
      </div>
      <div class="hud-hint" data-i18n="hud.hint"></div>
      <div class="hud-footer" data-i18n="ui.attribution"></div>
      <div class="help-sheet" id="help-sheet" hidden>
        <h3 data-i18n="ui.help"></h3>
        <p data-i18n="ui.help.body"></p>
        <button class="hud-chip" id="help-close" data-i18n="ui.close"></button>
      </div>
      <div class="touch-hint" id="touch-hint">
        <div class="stick-zone"></div>
        <div class="look-zone"></div>
      </div>
    `;

    this.el = {
      title: this.root.querySelector('#hud-title-text'),
      mode: this.root.querySelector('#hud-mode-label'),
      speed: this.root.querySelector('#hud-speed'),
      place: this.root.querySelector('#hud-place-value'),
      pos: this.root.querySelector('#hud-pos'),
      fps: this.root.querySelector('#hud-fps'),
      timeLabel: this.root.querySelector('#hud-time-label'),
      tonemap: this.root.querySelector('#hud-tonemap'),
      lang: this.root.querySelector('#hud-lang'),
      help: this.root.querySelector('#hud-help'),
      sheet: this.root.querySelector('#help-sheet'),
      helpClose: this.root.querySelector('#help-close'),
    };

    this.root.querySelectorAll('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => this.onTime(btn.dataset.time));
    });
    this.el.tonemap.addEventListener('click', () => {
      this.pipeline.cycleTonemap();
      this._syncTonemap();
    });
    this.el.lang.addEventListener('click', async () => {
      await setLocale(nextLocale());
      this.onLocale?.(getLocale());
    });
    this.el.help.addEventListener('click', () => this.toggleHelp());
    this.el.helpClose.addEventListener('click', () => this.toggleHelp(false));
  }

  toggleHelp(force) {
    const show = force ?? this.el.sheet.hidden;
    this.el.sheet.hidden = !show;
    return show;
  }

  refresh() {
    this.root.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
      if(el.parentElement.dataset.time) el.parentElement.title=el.textContent;
    });
    this.el.title.textContent = window.__GAME_TITLE__ ?? '';
    this.el.lang.textContent = getLocale();
    this._syncTonemap();
    this._syncTime();
    this._syncMode();
  }

  _syncTonemap() {
    this.el.tonemap.textContent = this.pipeline.tonemapLabel;
  }

  _syncTime() {
    const name = this.pipeline.presetName;
    this.el.timeLabel.textContent = t(`hud.time.${name}`);
    this.root.querySelectorAll('[data-time]').forEach((b) => {
      b.classList.toggle('on', b.dataset.time === name);
    });
  }

  _syncMode() {
    this.el.mode.textContent = t(`hud.mode.${this.player.mode}`);
    this.el.speed.textContent = this.player.mode === 'car'
      ? `${Math.round(Math.abs(this.player.speed) * 3.6)} km/h`
      : `${(Math.abs(this.player.speed)).toFixed(1)} m/s`;
  }

  _areaName(x, z) {
    // coarse local-name lookup so the readout says where the player is
    const zones = [
      { key: 'hud.area.gwangalli', x: -1860, z: 140, r: 900 },
      { key: 'hud.area.minrak', x: -620, z: 60, r: 700 },
      { key: 'hud.area.marincity', x: 640, z: -60, r: 800 },
      { key: 'hud.area.centum', x: 300, z: -1300, r: 1100 },
      { key: 'hud.area.haeundae', x: 1560, z: -280, r: 1000 },
      { key: 'hud.area.sanbok', x: -2900, z: -700, r: 1500 },
    ];
    let best = null;
    let bd = Infinity;
    for (const zn of zones) {
      const d = Math.hypot(x - zn.x, z - zn.z) / zn.r;
      if (d < bd && d < 1.4) { bd = d; best = zn; }
    }
    return best ? t(best.key) : '—';
  }

  update(dt) {
    this._acc += dt;
    this._frames++;
    if (this._acc > 0.5) {
      this.fps = Math.round(this._frames / this._acc);
      this._acc = 0;
      this._frames = 0;
      this.el.fps.textContent = String(this.fps);
      this._syncMode();
      this._syncTime();
      this._syncTonemap();
      const p = this.player.position;
      this.el.pos.textContent = `x ${p.x.toFixed(0)} · z ${p.z.toFixed(0)} m`;
      this.el.place.textContent = this._areaName(p.x, p.z);
    }
  }
}
