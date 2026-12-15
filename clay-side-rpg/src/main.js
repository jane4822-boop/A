/**
 * main.js — bootstrap, region flow, camera, the combat resolver, drops, the
 * clay taxi and the debug surface used by tools/verify-m2.py.
 */
import * as THREE from 'three';
import { RenderPipeline } from '../render-pipeline/index.js';
import {
  GAME_TITLE, BUILD_TAG, TUNE, STAGE, WORLD_REGIONS, REGION_BY_ID, VILLAGES, FIELDS,
  JOBS, SKILLS, TAXI, CURVE, REGION_MONSTERS, ENHANCE, CONSUMABLES, tierForLevel,
  syncLandscape, getViewportSize,
} from './config.js';
import { initLang, setLang as setI18nLang, t, getLang, applyStatic } from './i18n.js';
import { buildRegion, THEMES } from './regions.js';
import { Profile } from './economy.js';
import { Hero } from './hero.js';
import { Monster } from './monsters.js';
import { FX } from './fx.js';
import { AudioKit } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Panels } from './panels.js';
import { PALETTE } from './clay.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

class Game {
  constructor() {
    this.canvas = document.getElementById('view');
    this.audio = new AudioKit();
    this.errors = [];
    this.phase = 'title';
    this.frames = 0;
    this.clock = new THREE.Clock();
    this.timeName = 'day';
    this.auto = false;
    this.autoTime = 0;
    this.hitstop = 0;
    this.shake = 0;
    this.slowmo = 0;
    this.monsters = [];
    this.boss = null;
    this.bossSpawned = false;
    this.projectiles = [];
    this.orbs = [];
    this.spawnT = 1.6;
    this.fps = 0;
    this._fpsAcc = 0;
    this._fpsN = 0;
    this.time = 0;
    this.profile = Profile.load();
    this._forceEnhance = null;

    this._initRenderer();
    this._initPipeline();
    this.loadRegion(this.profile.region || 'tide-village', { initial: true });

    this.hero = new Hero(this);
    this.scene.add(this.hero.group);
    this.rp.register(this.hero.group);
    this.hero.x = this.regionDef.kind === 'village' ? -18 : -19.5;
    this.hero._place();
    // title camera damping needs a finite camX before the first frame
    this.camX = clamp(this.hero.x, STAGE.cameraMinX, STAGE.cameraMaxX);
    this.camY = 3.2;

    this.fx = new FX(this.scene, this.camera, document.getElementById('popups'));
    this.input = new Input(document.getElementById('hud'));
    this.ui = new UI(this);
    this.panels = new Panels(this);
    this.ui.setRegion(this.region);
    this.ui.refreshSkills(this.hero);
    this.ui.showHud(false);
    this._bindEvents();
    this._initPet();
    this._prewarm();
    applyStatic();
    this.ui.update(0, this);
    this._exposeDebug();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  /* ───────────────────────────── setup ───────────────────────────── */
  _initRenderer() {
    const vp = syncLandscape();
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    const pr = this.softGL ? 0.7 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.pixelRatio = pr;
    r.setPixelRatio(pr);
    r.setSize(vp.w, vp.h, false);
    r.shadowMap.enabled = !this.softGL;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, vp.w / vp.h, 0.4, 26000);
    this.camera.position.set(-12, 2.95, 11.8);
    this.camera.lookAt(-12, 1.7, 0);

  }

  _initPipeline() {
    const qs = new URLSearchParams(location.search);
    const q = qs.get('q');
    const lowQ = q === 'low' || (q !== 'hi' && (window.innerWidth <= 900 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)));
    this.lowQ = lowQ;
    this.softGL = q === 'low';
    const rp = new RenderPipeline(this.renderer, this.scene, this.camera, {
      preset: 'day', tonemap: 1, exposure: 1.04,
      iblResolution: lowQ ? 64 : 128,
      samples: lowQ ? 0 : 4,
    });
    const vp = getViewportSize();
    this.rp = rp;
    rp.setSize(vp.w, vp.h, this.pixelRatio);

    const L = rp.sun.light;
    L.castShadow = true;
    L.shadow.mapSize.set(this.lowQ ? 512 : 1024, this.lowQ ? 512 : 1024);
    L.shadow.camera.left = -16;
    L.shadow.camera.right = 16;
    L.shadow.camera.top = 14;
    L.shadow.camera.bottom = -14;
    L.shadow.camera.near = 6800;
    L.shadow.camera.far = 9200;
    L.shadow.bias = -0.0006;
    L.shadow.normalBias = 0.06;
    L.shadow.radius = 2.2;
    L.shadow.camera.updateProjectionMatrix();
  }

  /** Compile every material once so the first spawn does not hitch. */
  _prewarm() {
    const temps = [];
    for (const type of ['slime', 'goblin', 'boss']) {
      const m = new Monster(type, 60, 0, this, { level: 1 });
      m.group.visible = false;
      this.rp.fog.applyTo(m.group);
      temps.push(m);
    }
    try { this.renderer.compile(this.scene, this.camera); } catch (e) { /* ignore */ }
    for (const m of temps) m.dispose();
    this._clearPrewarm();
  }

  _clearPrewarm() {
    this.monsters = [];
    this.boss = null;
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._resize(), 60));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this._resize());
    window.addEventListener('error', (e) => this.errors.push(String(e.message)));
    window.addEventListener('unhandledrejection', (e) => this.errors.push(String(e.reason)));
    window.addEventListener('keydown', (e) => {
      if (this.phase === 'over' || this.phase === 'victory') {
        if (e.code === 'KeyR' || e.code === 'Enter') this.resumeInTown();
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.panels && this.panels.isOpen) { this.panels.close(); return; }
        if (this.phase === 'playing') this.pause();
        else if (this.phase === 'paused') this.resume();
      }
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
      if (n >= 0) this.setLang(['ko', 'en', 'ja', 'es', 'pt-BR'][n]);
    });
    this.audio.resume();
  }

  _resize() {
    const vp = syncLandscape();
    this.camera.aspect = vp.w / vp.h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(vp.w, vp.h, false);
    this.rp.setSize(vp.w, vp.h, this.pixelRatio);
  }

  /* ───────────────────────────── regions ───────────────────────────── */
  loadRegion(id, opts = {}) {
    const def = REGION_BY_ID[id] || REGION_BY_ID['tide-village'];
    if (this.regionData) {
      this.scene.remove(this.regionData.root);
      this.regionData.dispose();
    }
    this.clearMonsters();
    this.clearProjectiles();
    this.clearOrbs();
    this.regionDef = def;
    this.regionData = buildRegion(def);
    this.regionData.band = def.band;
    this.region = { ...def, platforms: STAGE.platforms, npcs: this.regionData.npcs, portals: this.regionData.portals };
    this.scene.add(this.regionData.root);
    this.rp.fog.applyTo(this.regionData.root);
    this.rp.setPreset(def.sky, { animate: false });
    this.timeName = def.sky;
    const T = THEMES[def.theme] || THEMES.tide;
    this.rp.fog.setColor(T.fog);
    this.rp.fog.setDensity(T.density);
    // 어두운 테마(밤·노을·심해)는 클레이가 묻히지 않게 하늘광을 올린다.
    // (조명 개수를 바꾸면 모든 재질이 다시 컴파일되므로 세기만 조절한다)
    const hemiBoost = { day: 1, morning: 1.06, sunset: 1.3, night: 1.95 }[def.sky] ?? 1;
    const extra = def.theme === 'deepsea' ? 0.25 : def.theme === 'star' ? 0.1 : 0;
    this.rp.sun.params.hemiIntensity = this.rp.sun.params.hemiIntensity * hemiBoost + extra;
    this.rp.sun.target.hemiIntensity = this.rp.sun.params.hemiIntensity;
    this.rp.sun._push();
    this.rp.update(0.016);

    const first = !this.profile.isVisited(def.id);
    this.profile.visit(def.id);
    this.profile.region = def.id;
    this.save();

    this.bossSpawned = false;
    this.spawnT = 1.4;
    this.autoTime = 0;
    this.shake = 0;
    if (this.hero) {
      this.hero.x = def.kind === 'village' ? -18 : -19.5;
      this.hero.y = 0;
      this.hero.vx = 0;
      this.hero.vy = 0;
      this.hero.facing = 1;
      this.hero.state = 'idle';
      this.hero.syncLevel();
      if (def.kind === 'village') { this.hero.hp = this.hero.maxHp; this.hero.mp = this.hero.maxMp; }
      this.hero._place();
      this.camX = clamp(this.hero.x, STAGE.cameraMinX, STAGE.cameraMaxX);
      this.camY = 3.2;
    }
    if (this.ui) {
      this.ui.setRegion(this.region);
      this.ui.refreshSkills(this.hero);
      this.ui.toast(t('msg.regionEnter', { name: this.regionName() }), 1500);
      if (first && !opts.initial) this.ui.toast(t('msg.newRegion', { name: this.regionName() }), 1800);
    }
  }

  regionName() { return t(this.regionDef.nameKey); }

  save() { this.profile.save(); }

  /* ───────────────────────────── flow ───────────────────────────── */
  start() {
    if (this.phase === 'playing') return;
    try {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (e) { /* ignore */ }
    this._resize();
    this.audio.resume();
    this.audio.ui();
    this.phase = 'playing';
    this.ui.showTitle(false);
    this.ui.showHud(true);
    this.ui.hideResult();
    this.time = 0;
    this.slowmo = 0;
    this.loadRegion(this.profile.region || 'tide-village');
    this.ui.toast(t('msg.regionEnter', { name: this.regionName() }), 1400);
  }

  restart() {
    this.ui.hideResult();
    this.phase = 'title';
    this.start();
  }

  /** 패배 후: 마을로 돌아가 회복 */
  resumeInTown() {
    const home = this.regionDef.kind === 'village' ? this.regionDef.id : (this.regionDef.village || 'tide-village');
    this.ui.hideResult();
    this.hero.hp = this.hero.maxHp;
    this.hero.mp = this.hero.maxMp;
    this.hero.state = 'idle';
    this.phase = 'playing';
    this.ui.showHud(true);
    this.loadRegion(home);
  }

  pause() {
    this.phase = 'paused';
    this.ui.toast(t('msg.pause'));
  }

  resume() {
    this.phase = 'playing';
    this.ui.toast(t('msg.resume'), 700);
  }

  setLang(l) {
    setI18nLang(l);
    this.ui.refreshText();
    this.ui.syncLangButtons();
  }

  cycleTime() {
    this.rp.cycleTime(1);
    this.timeName = this.rp.presetName;
    this.audio.ui();
    this.ui.toast(`${t('msg.time')} · ${this.timeName}`, 900);
  }

  toggleMute() {
    this.audio.resume();
    this.audio.setMuted(!this.audio.muted);
  }

  toggleAuto() {
    if (!this.auto) {
      if (this.regionDef.autoLocked) { this.ui.toast(t('msg.autoLocked'), 1400); this.audio.ui(); return; }
      if (this.boss && this.boss.alive) { this.ui.toast(t('msg.autoBoss'), 1400); return; }
      if (this.regionDef.kind === 'village') { this.ui.toast(t('msg.autoLocked'), 1200); return; }
    }
    this.auto = !this.auto;
    if (this.auto) this.autoTime = 0;
    this.ui.toast(this.auto ? t('msg.autoOn') : t('msg.autoOff'), 900);
  }

  decayMul() {
    const steps = Math.floor(this.autoTime / TUNE.auto.decaySec);
    return Math.max(TUNE.auto.decayFloor, 1 - steps * TUNE.auto.decayStep);
  }

  /* ───────────────────────────── loop ───────────────────────────── */
  _loop() {
    requestAnimationFrame(this._loop);
    const raw = Math.min(0.1, this.clock.getDelta());
    this._fpsAcc += raw; this._fpsN++;
    if (this._fpsAcc > 0.5) { this.fps = Math.round(this._fpsN / this._fpsAcc); this._fpsAcc = 0; this._fpsN = 0; }

    this.time += raw;
    this.ui.update(raw, this);
    if (this.panels) this.panels.update(raw);

    let dt = raw;
    if (this.phase === 'playing') {
      if (this.hitstop > 0) { this.hitstop -= raw; dt = 0; }
      else if (this.slowmo > 0) { this.slowmo -= raw; dt = raw * 0.35; }
      if (this.panels && this.panels.isOpen) dt = 0;
      this._update(dt, raw);
    } else if (this.phase === 'title') {
      this._titleCamera(raw);
    } else {
      this.worldBreath(raw);
    }

    this.camera.updateMatrixWorld();
    this.rp.update(raw);
    if (this.phase === 'playing' && this.hero) {
      const L = this.rp.sun.light;
      const d = this.rp.sun.sunDir;
      L.target.position.set(this.hero.x, 0, 0);
      L.position.set(this.hero.x, 0, 0).addScaledVector(d, 8000);
      L.target.updateMatrixWorld();
    }
    this.rp.render();
    this.frames++;
    if (!this._ready && this.frames > 2) this._ready = true;
  }

  worldBreath(raw) {
    if (this.regionData) this.regionData.update(raw * 0.4);
    this.fx.update(raw * 0.4);
  }

  _titleCamera(dt) {
    this.camT = (this.camT || 0) + dt;
    if (this._camOverride) {
      const c = this._camOverride;
      this.camera.position.set(c[0], c[1], c[2]);
      this.camera.lookAt(c[3], c[4], c[5]);
      if (this.regionData) this.regionData.update(dt);
      this.fx.update(dt);
      return;
    }
    const x = Math.sin(this.camT * 0.075) * 5.0;
    this.camX += (x - this.camX) * Math.min(1, dt * 0.7);
    this.camY = 9.4 + Math.sin(this.camT * 0.18) * 0.35;
    this.camera.position.set(this.camX, this.camY, 41);
    this.camera.lookAt(this.camX * 0.35, 1.0, 0);
    if (this.regionData) this.regionData.update(dt);
    this.fx.update(dt);
    if (this.hero) this.hero.group.position.set(-18, 0, 0);
  }

  _update(dt, raw) {
    const h = this.hero;
    const edges = this.input.consume();
    if (!this.panels.isOpen) this._handleEdges(edges);

    let skillIndex = -1;
    if (edges.skill1) skillIndex = 0;
    else if (edges.skill2) skillIndex = 1;
    else if (edges.skill3) skillIndex = 2;
    else if (edges.skill4) skillIndex = 3;

    const autoInput = this.auto ? this._autoControls(dt) : null;
    const ctrl = autoInput || this.input.snapshot();

    h.update(dt, {
      left: !!ctrl.left,
      right: !!ctrl.right,
      jumpPressed: autoInput ? autoInput.jump : edges.jump,
      attackPressed: autoInput ? autoInput.attack : edges.attack,
      skillIndex: autoInput ? autoInput.skillIndex : skillIndex,
      dashPressed: autoInput ? autoInput.dash : edges.dash,
    }, this);

    for (const m of [...this.monsters]) m.update(dt, h, this);
    this.monsters = this.monsters.filter((m) => !m._disposed);

    this._resolveHeroHits();
    this._resolveMonsterHits();
    this._updateProjectiles(dt);
    this._updateShockwaves(dt);
    this._updateOrbs(dt);
    this._updateSpawner(dt);
    this._updatePet(dt);
    this.fx.update(dt);
    this.regionData.update(dt);
    this._updateCamera(dt, raw);

    if (h.hp <= 0 && this.phase === 'playing') this._gameOver();
  }

  _handleEdges(edges) {
    if (edges.auto) this.toggleAuto();
    if (edges.potion) this.usePotion('hp');
    if (edges.mana) this.usePotion('mp');
    if (edges.scroll) this.useScroll();
    if (edges.time) this.cycleTime();
    if (edges.mute) this.toggleMute();
    if (edges.cash) this.openPanel('cash');
    if (edges.taxi) this.openPanel('taxi');
    if (edges.interact) {
      const near = this.nearestInteract();
      if (near) this.interactWith(near);
      else this.openPanel('village');
    }
  }

  _updateCamera(dt, raw) {
    const h = this.hero;
    if (this._camOverride) {
      const c = this._camOverride;
      this.camera.position.set(c[0], c[1], c[2]);
      this.camera.lookAt(c[3], c[4], c[5]);
      return;
    }
    this.shake = Math.max(0, this.shake - raw * 3.4);
    const tx = clamp(h.x + h.facing * 0.7, STAGE.cameraMinX, STAGE.cameraMaxX);
    this.camX += (tx - this.camX) * Math.min(1, raw * 4.2);
    const ty = 2.95 + clamp(h.y * 0.45, 0, 1.5);
    this.camY += (ty - this.camY) * Math.min(1, raw * 3);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake * 0.7;
    this.camera.position.set(this.camX + sx, this.camY + sy, 11.8);
    this.camera.lookAt(this.camX, 1.7 + h.y * 0.22, 0);
  }

  /* ───────────────────────── interaction ───────────────────────── */
  nearestInteract() {
    let best = null;
    let bd = 5.2;
    for (const n of this.region.npcs || []) {
      const d = Math.abs(this.hero.x - n.x);
      if (d < bd) { bd = d; best = { kind: 'npc', ...n }; }
    }
    for (const p of this.region.portals || []) {
      const d = Math.abs(this.hero.x - p.x);
      if (d < bd) { bd = d; best = { kind: 'portal', ...p }; }
    }
    return best;
  }

  interactWith(target) {
    if (!target) return;
    if (target.kind === 'portal') return this.usePortal(target);
    if (target.action === 'taxi') return this.openPanel('taxi');
    if (target.action === 'jobs') return this.openPanel('jobs');
    if (target.action && target.action.startsWith('shop:')) return this.openPanel(target.action.slice(5));
    return null;
  }

  usePortal(p) {
    if (!p || !p.target) { this.ui.toast(t('msg.locked'), 1200); return { ok: false, reason: 'end' }; }
    return this.warpTo(p.target, { via: 'portal' });
  }

  openPanel(kind) {
    if (!kind) return;
    this.panels.open(kind);
  }

  onPanelOpen() {
    this.input.blocked = true;
    this.input.clear();
  }

  onPanelClose() {
    this.input.blocked = false;
  }

  quickAction(q) {
    if (this.panels.isOpen) return;
    if (q === 'potion') this.usePotion('hp');
    else if (q === 'mana') this.usePotion('mp');
    else if (q === 'return') this.useScroll();
    else if (q === 'shop') this.openPanel('village');
    else if (q === 'taxi') this.openPanel('taxi');
  }

  castSkill(i) {
    if (this.panels.isOpen || this.phase !== 'playing') return;
    this.hero.castSkill(i);
  }

  /* ───────────────────────────── travel ───────────────────────────── */
  taxiFareTo(id) {
    const here = VILLAGES.find((v) => v.id === this.profile.region) || VILLAGES[0];
    const to = VILLAGES.find((v) => v.id === id);
    if (!to) return 0;
    if (here.villageIndex === VILLAGES.length && to.villageIndex === 1) return TAXI.returnFare;
    const step = Math.min(4, Math.abs(here.villageIndex - to.villageIndex));
    let fare = TAXI.fareByStep[step] || 25000;
    if (this.profile.taxiRides >= TAXI.discountAfter) fare = Math.round(fare * (1 - TAXI.discount));
    return fare;
  }

  rideTaxi(id) {
    const def = REGION_BY_ID[id];
    const p = this.profile;
    if (!def || def.kind !== 'village') return { ok: false, reason: 'town' };
    if (!p.isVisited(id)) return { ok: false, reason: 'locked' };
    if (id === p.region) return { ok: false, reason: 'same' };
    const fare = this.taxiFareTo(id);
    if (p.drops < fare) return { ok: false, reason: 'poor', fare, short: fare - p.drops };
    p.payDrops(fare);
    p.taxiRides += 1;
    this.save();
    this.panels.close();
    this.ui.slide(TAXI.slideMs);
    this.audio.ui();
    this.loadRegion(id, { via: 'taxi' });
    this.ui.toast(t('msg.taxiArrive', { name: this.regionName() }), 1600);
    return { ok: true, fare, region: id, rides: p.taxiRides };
  }

  warpTo(id, opts = {}) {
    const def = REGION_BY_ID[id];
    if (!def) return { ok: false, reason: 'unknown' };
    if (opts.via === 'taxi') return this.rideTaxi(id);
    if (opts.slide) this.ui.slide(opts.slide);
    this.loadRegion(id, opts);
    return { ok: true, region: id };
  }

  /* ───────────────────────── consumables ───────────────────────── */
  usePotion(kind) {
    const p = this.profile;
    const ids = kind === 'hp' ? ['hp1', 'hp2', 'hp3', 'hp4'] : ['mp1', 'mp2'];
    const id = ids.find((i) => p.count(i) > 0);
    if (!id) { this.ui.toast(t('msg.potionNone'), 1100); return false; }
    const def = CONSUMABLES.find((c) => c.id === id);
    p.removeItem(id, 1);
    if (kind === 'hp') this.hero.heal(def.heal); else this.hero.mp = Math.min(this.hero.maxMp, this.hero.mp + def.heal);
    this.fx.popup(`+${def.heal}`, new THREE.Vector3(this.hero.x, this.hero.y + 2.3, 0.4), { kind: 'heal', scale: 0.9 });
    this.fx.ring(new THREE.Vector3(this.hero.x, 0.08, 0), { color: kind === 'hp' ? 0xb6f2c2 : 0x9fd8ff, from: 0.3, to: 2.2, max: 0.4 });
    this.audio.ui();
    this.save();
    this.ui.toast(t(def.nameKey) + ` +${def.heal}`, 900);
    return true;
  }

  useScroll() {
    const p = this.profile;
    if (p.count('scroll') < 1) { this.ui.toast(t('msg.returnNone'), 1100); return false; }
    const home = this.regionDef.kind === 'village' ? this.regionDef.id : (this.regionDef.village || 'tide-village');
    p.removeItem('scroll', 1);
    this.audio.ui();
    this.ui.slide(420);
    this.loadRegion(home, { via: 'scroll' });
    this.hero.hp = this.hero.maxHp;
    this.ui.toast(t('msg.returnUse', { name: this.regionName() }), 1400);
    return true;
  }

  applyProfile() {
    this.hero.syncLevel();
    this.profile.save();
    this.ui.update(0, this);
  }

  applyJob() {
    this.hero.applyJob(this.profile.job, this.profile.rank);
    this.ui.refreshSkills(this.hero);
    this.ui._skillSig = '';
    this.ui.refreshSkills(this.hero);
    this.profile.save();
  }

  /* ───────────────────────── spawning ───────────────────────── */
  _updateSpawner(dt) {
    if (this.regionDef.kind !== 'field') return;
    if (this.bossSpawned && this.boss && this.boss.alive) return;
    this.spawnT -= dt;
    const maxAlive = 5 + Math.min(4, Math.floor(this.regionDef.stage / 3));
    const alive = this.monsters.filter((m) => !m.isBoss && m.alive).length;
    if (this.spawnT <= 0 && alive < maxAlive) {
      this.spawnT = 1.5 + Math.random() * 1.3;
      this._spawnPack();
    }
    // boss gate
    if (this.regionDef.boss && !this.bossSpawned && this.hero.x > 15) this.spawnBoss();
  }

  _spawnPack() {
    const types = REGION_MONSTERS[this.regionDef.theme] || ['slime'];
    const band = this.regionDef.band;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const type = types[Math.floor(Math.random() * types.length)];
      const side = Math.random() < 0.5 ? -1 : 1;
      let x = this.hero.x + side * rand(7, 14) + (i - n / 2) * 1.6;
      x = clamp(x, STAGE.minX + 2, this.bossSpawned ? 13 : STAGE.maxX - 2);
      const level = Math.round(rand(band[0], band[1]));
      const elite = Math.random() < 0.12;
      const m = new Monster(type, x, rand(-1.8, 1.8), this, { level, elite });
      this.rp.fog.applyTo(m.group);
      this.monsters.push(m);
      this.fx.dust(new THREE.Vector3(x, 0.1, m.z), 5);
    }
    this.audio.ui();
  }

  spawnBoss() {
    if (this.boss && this.boss.alive) return false;
    if (!this.regionDef.boss) return false;
    this.bossSpawned = true;
    const x = 17.6;
    const band = this.regionDef.band;
    const b = new Monster('boss', x, 0, this, { level: band[1] });
    this.rp.fog.applyTo(b.group);
    this.monsters.push(b);
    this.boss = b;
    this.auto = false;
    this.fx.dust(new THREE.Vector3(x, 0.1, 0), 14, 0xcdbba0);
    this.fx.ring(new THREE.Vector3(x, 0.06, 0), { color: 0xffb060, from: 1, to: 8, max: 0.9 });
    this.shake = 0.6;
    this.ui.toast(t('msg.bossIncoming'), 1600);
    this.audio.bossSlam();
    return true;
  }

  spawnAt(type, dx = 2, level) {
    const x = clamp(this.hero.x + dx, STAGE.minX + 2, STAGE.maxX - 2);
    const m = new Monster(type, x, 0, this, { level: level ?? this.regionDef.band[0] });
    this.rp.fog.applyTo(m.group);
    this.monsters.push(m);
    return m;
  }

  clearMonsters() {
    for (const m of this.monsters) m.dispose();
    this.monsters = [];
    this.boss = null;
  }

  aliveEnemies() { return this.monsters.filter((m) => m.alive).length; }

  /* ───────────────────────── drops ───────────────────────── */
  spawnOrbs(x, y, total, n = 2) {
    const count = Math.max(1, n);
    let left = total;
    for (let i = 0; i < count; i++) {
      const value = i === count - 1 ? left : Math.max(1, Math.round(total / count));
      left -= value;
      const geo = new THREE.SphereGeometry(0.16, 10, 8);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y + 0.4, 0.5);
      this.scene.add(mesh);
      this.orbs.push({
        x, y: y + 0.4, vx: rand(-2.6, 2.6), vy: rand(3.4, 5.6), value, life: 0, mesh,
      });
    }
  }

  _updateOrbs(dt) {
    const h = this.hero;
    const petR = this.profile.petActive() ? 1.75 : 1.1;
    // 가까우면 자석처럼 끌려온다. 자동 사냥 중이거나 펫이 있으면 사거리가 크게 늘어난다.
    const magnet = this.auto ? 99 : (this.profile.petActive() ? 3.4 : 4.2);
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.life += dt;
      o.vy -= 26 * dt;
      o.y += o.vy * dt;
      o.x += o.vx * dt;
      if (o.y < 0.24) { o.y = 0.24; o.vy *= -0.36; o.vx *= 0.7; }
      const d0 = Math.hypot(o.x - h.x, o.y - (h.y + 0.9));
      if (d0 < magnet) {
        const k = Math.min(1, dt * (this.auto ? 7 : 5));
        o.x += (h.x - o.x) * k;
        o.y += (h.y + 0.9 - o.y) * k;
        o.vx *= 1 - 4 * dt;
        o.vy = 0;
      }
      o.mesh.position.set(o.x, o.y + Math.sin(o.life * 6) * 0.05, 0.5);
      o.mesh.rotation.y += dt * 2;
      const d = Math.hypot(o.x - h.x, o.y - (h.y + 0.9));
      if (d < petR || o.life > 22) {
        this.profile.addDrops(o.value);
        this.fx.popup(`+${o.value}`, new THREE.Vector3(o.x, o.y + 0.6, 0.6), { kind: 'gold', scale: 0.85, max: 0.6 });
        this.scene.remove(o.mesh);
        o.mesh.geometry.dispose();
        o.mesh.material.dispose();
        this.orbs.splice(i, 1);
        if (!this._orbSoundT || this.time - this._orbSoundT > 0.25) { this.audio.ui(); this._orbSoundT = this.time; }
      }
    }
  }

  clearOrbs() {
    for (const o of this.orbs) {
      this.scene.remove(o.mesh);
      o.mesh.geometry.dispose();
      o.mesh.material.dispose();
    }
    this.orbs = [];
  }

  /* ───────────────────────── pet (§7-1) ───────────────────────── */
  _initPet() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xfff2d8, roughness: 0.6, emissive: 0x332a1a })
    );
    body.castShadow = true;
    g.add(body);
    const wingL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffd9a0, roughness: 0.7, emissive: 0x221a10 }));
    wingL.position.set(-0.18, 0.06, 0.14);
    wingL.scale.set(0.5, 1, 1.1);
    g.add(wingL);
    const wingR = wingL.clone();
    wingR.position.z = -0.14;
    g.add(wingR);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xffb060, roughness: 0.5, emissive: 0x3a2000 }));
    beak.position.set(0.24, 0.02, 0);
    beak.rotation.z = -Math.PI / 2;
    g.add(beak);
    g.visible = false;
    this.scene.add(g);
    this.petGroup = g;
    this._pet = { wingL, wingR, t: 0 };
  }

  _updatePet(dt) {
    if (!this.petGroup) return;
    const active = this.profile.petActive();
    this.petGroup.visible = active;
    if (!active) return;
    this._pet.t += dt;
    const h = this.hero;
    const tx = h.x - h.facing * 0.9;
    const ty = h.y + 2.0 + Math.sin(this._pet.t * 3) * 0.12;
    this.petGroup.position.lerp(new THREE.Vector3(tx, ty, 0.4), Math.min(1, dt * 6));
    this.petGroup.rotation.y = h.facing > 0 ? 0 : Math.PI;
    const f = Math.sin(this._pet.t * 14) * 0.5;
    this._pet.wingL.rotation.z = 0.4 + f;
    this._pet.wingR.rotation.z = -0.4 - f;
  }

  /* ───────────────────────── projectiles ───────────────────────── */
  spawnProjectile(o) {
    const geo = new THREE.SphereGeometry(o.size || 0.24, 10, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: o.color ?? 0xfff0b0, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(o.x, o.y, 0.5);
    this.scene.add(mesh);
    this.projectiles.push({ ...o, vy: o.vy || 0, mesh, t: 0, hit: new Set() });
    return mesh;
  }

  _updateProjectiles(dt) {
    const mul = this.auto ? TUNE.auto.attackMul * this.decayMul() : 1;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      p.x += p.dir * p.speed * dt;
      p.y += p.vy * dt;
      p.mesh.position.set(p.x, p.y, 0.5);
      p.mesh.scale.setScalar(1 + Math.sin(p.t * 30) * 0.12);
      let done = false;
      for (const m of this.monsters) {
        if (m.dead || p.hit.has(m)) continue;
        if (Math.abs(m.x - p.x) < m.radius + 0.55 && Math.abs(m.centerY - p.y) < m.height * 0.6) {
          p.hit.add(m);
          const res = m.takeDamage(p.dmg * mul, { knock: 3, heavy: p.kind === 'skill', fromX: p.x - p.dir, dir: p.dir });
          this.fx.popup(String(res.dmg), new THREE.Vector3(m.x, m.centerY + 0.5, 0.6), { crit: res.crit, scale: res.crit ? 1.2 : 1 });
          this.fx.shards(new THREE.Vector3(m.x, m.centerY, 0.2), 6, p.color, 0.8);
          this.audio.hit(0.9);
          p.pierce -= 1;
          if (p.pierce <= 0) { done = true; break; }
        }
      }
      if (done || p.t > 2.4 || p.x < STAGE.minX - 3 || p.x > STAGE.maxX + 3) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  clearProjectiles() {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.projectiles = [];
  }

  /* ───────────────────────── combat helpers ───────────────────────── */
  damageArea(x, radius, dmg, o = {}) {
    const mul = this.auto ? TUNE.auto.attackMul * this.decayMul() : 1;
    const d = Math.max(1, Math.round(dmg * mul));
    let hits = 0;
    for (const m of this.monsters) {
      if (m.dead) continue;
      if (Math.abs(m.x - x) < radius + m.radius) {
        const res = m.takeDamage(d, { knock: o.knock ?? 4, heavy: !!o.heavy, fromX: x, dir: Math.sign(m.x - x) || 1 });
        this.fx.popup(String(res.dmg), new THREE.Vector3(m.x, m.centerY + 0.4, 0.6), { crit: res.crit, scale: res.crit ? 1.25 : 1 });
        this.fx.shards(new THREE.Vector3(m.x, m.centerY, 0.2), 7, o.color ?? 0xffd98a, 1);
        hits++;
      }
    }
    this.fx.ring(new THREE.Vector3(x, 0.07, 0), { color: o.color ?? 0xffd98a, from: 0.6, to: Math.max(1.5, radius * 1.1), max: 0.5 });
    if (hits) {
      this.audio.hit(1.2, true);
      this.shake = Math.max(this.shake, 0.28);
      this.hitstop = Math.max(this.hitstop, 0.035);
    }
    return hits;
  }

  slowMonsters(x, radius, seconds) {
    for (const m of this.monsters) {
      if (Math.abs(m.x - x) < radius + m.radius) m.slowT = Math.max(m.slowT, seconds);
    }
  }

  /* ───────────────────────── auto hunting (§3-1) ───────────────────────── */
  _autoControls(dt) {
    this.autoTime += dt;
    const h = this.hero;
    this._autoAttackT = (this._autoAttackT || 0) - dt;
    this._autoT = (this._autoT || 0) + dt;
    const ctrl = { left: false, right: false, jump: false, attack: false, skillIndex: -1, dash: false };
    const target = this.monsters
      .filter((m) => m.alive && !m.isBoss)
      .sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0];
    if (!target) return ctrl;
    const dx = target.x - h.x;
    const adx = Math.abs(dx);
    if (adx > 2.0) {
      if (dx < 0) ctrl.left = true; else ctrl.right = true;
      if (target.y > h.y + 0.8 && adx < 4 && this._autoT > 1.2) { ctrl.jump = true; this._autoT = 0; }
    }
    if (adx < 2.6 && this._autoAttackT <= 0) { ctrl.attack = true; this._autoAttackT = 0.42; }
    if (adx < 3.4 && h.skills.length && Math.random() < 0.05) {
      const idx = Math.floor(Math.random() * h.skills.length);
      if ((h.cdMap[h.skills[idx].id] || 0) <= 0 && h.mp >= h.skills[idx].mp) ctrl.skillIndex = idx;
    }
    this._autoPotT = (this._autoPotT || 0) - dt;
    if (h.hp < h.maxHp * 0.3 && this._autoPotT <= 0) { this.usePotion('hp'); this._autoPotT = 1.2; }
    return ctrl;
  }

  /* ──────────────────────── combat resolver ──────────────────────── */
  _resolveHeroHits() {
    const hits = this.hero.consumeHits();
    if (!hits.length) return;
    const mul = this.auto ? TUNE.auto.attackMul * this.decayMul() : 1;
    for (const hit of hits) {
      let landed = 0;
      for (const m of this.monsters) {
        if (m.dead) continue;
        const halfW = hit.w / 2 + m.radius * 0.9;
        const cy = m.centerY;
        if (Math.abs(m.x - hit.x) < halfW && Math.abs(cy - hit.y) < hit.h / 2 + m.height * 0.45) {
          const res = m.takeDamage(hit.dmg * mul, {
            knock: hit.knock, heavy: hit.heavy, fromX: this.hero.x, dir: Math.sign(m.x - this.hero.x) || 1,
          });
          landed++;
          this.hero.stats.hits++;
          this.hero.comboStreak++;
          this.hero.comboStreakT = 1.25;
          this.hero.stats.maxCombo = Math.max(this.hero.stats.maxCombo, this.hero.comboStreak);
          this._comboPop = Math.min(0.4, (this.hero.comboStreak - 2) * 0.06);
          this.fx.popup(
            String(res.dmg),
            new THREE.Vector3(m.x + (Math.random() - 0.5) * 0.5, cy + 0.5, 0.6),
            { crit: res.crit, scale: res.crit ? 1.25 : 1, kind: res.crit ? 'crit' : '' }
          );
          this.fx.shards(new THREE.Vector3(m.x, cy, 0.2), hit.heavy ? 14 : 8, m.def.color, hit.heavy ? 1.4 : 0.9);
          if (m.alive) this.audio.hit(hit.heavy ? 1.2 : 1, !!hit.heavy);
        }
      }
      if (landed) {
        this.hitstop = Math.max(this.hitstop, hit.heavy ? TUNE.feel.hitstopHeavy : TUNE.feel.hitstopLight);
        this.shake = Math.max(this.shake, hit.heavy ? TUNE.feel.shakeHeavy : TUNE.feel.shakeLight);
        this.ui.flash(hit.heavy ? 0.16 : 0.07, 110);
      }
    }
  }

  _resolveMonsterHits() {
    const h = this.hero;
    const hx = h.x, hw = 0.55;
    const hy0 = h.y, hy1 = h.y + 2.15;
    for (const m of this.monsters) {
      const hits = m.consumeHits();
      for (const hit of hits) {
        if (Math.abs(hit.x - hx) < hit.w / 2 + hw && hy1 > hit.y - hit.h / 2 && hy0 < hit.y + hit.h / 2) {
          const struck = h.takeDamage(hit.dmg, m.x);
          if (struck) {
            this.audio.hurt();
            this.shake = Math.max(this.shake, 0.5);
            this.hitstop = Math.max(this.hitstop, 0.07);
            this.ui.flash(0.34, 240);
            this.fx.popup('-' + (h.lastDamage ?? hit.dmg), new THREE.Vector3(hx, h.y + 2.2, 0.4), { kind: 'heal', scale: 0.9 });
            this.fx.shards(new THREE.Vector3(hx, h.centerY, 0.2), 10, PALETTE.skin, 1.1);
            if (h.hp <= 0) this._gameOver();
          }
        }
      }
    }
  }

  spawnShockwave(hero, sk) {
    const geo = new THREE.TorusGeometry(1.0, 0.16, 8, 30, Math.PI);
    const mat = new THREE.MeshBasicMaterial({
      color: sk.color ?? 0xffe6a8, transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(hero.x + hero.facing * 0.6, 1.0, 0.2);
    mesh.rotation.y = hero.facing > 0 ? 0 : Math.PI;
    mesh.rotation.z = -Math.PI / 2;
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    this.shockwaves = this.shockwaves || [];
    this.shockwaves.push({ x: hero.x, dir: hero.facing, t: 0, hit: new Set(), mesh, dmg: hero._dmg(sk.mul || 2.6), radius: 1.5, speed: sk.speed || 16 });
    this.fx.ring(new THREE.Vector3(hero.x, 0.07, 0), { color: 0xffd98a, from: 0.4, to: 4.2, max: 0.7 });
    this.shake = Math.max(this.shake, 0.55);
    this.audio.shock();
  }

  _updateShockwaves(dt) {
    const list = this.shockwaves || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      const mul = this.auto ? TUNE.auto.attackMul * this.decayMul() : 1;
      w.t += dt;
      w.x += w.dir * (w.speed || 16) * dt;
      w.mesh.position.x = w.x;
      const k = Math.min(1, w.t / 0.55);
      w.mesh.scale.setScalar(0.6 + k * 1.9);
      w.mesh.material.opacity = 0.9 * (1 - k);
      for (const m of this.monsters) {
        if (m.dead || w.hit.has(m)) continue;
        if (Math.abs(m.x - w.x) < (w.radius || 1.5) + m.radius) {
          w.hit.add(m);
          const res = m.takeDamage(w.dmg * mul, { knock: 9, heavy: true, fromX: w.x - w.dir, dir: w.dir });
          this.fx.popup(String(res.dmg), new THREE.Vector3(m.x, m.centerY + 0.6, 0.6), { crit: res.crit, scale: 1.2 });
          this.fx.shards(new THREE.Vector3(m.x, m.centerY, 0.2), 14, 0xffd98a, 1.4);
          this.audio.hit(1.4, true);
          this.shake = Math.max(this.shake, 0.5);
          this.hitstop = Math.max(this.hitstop, 0.05);
        }
      }
      if (w.t > 0.55) {
        this.scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        w.mesh.material.dispose();
        list.splice(i, 1);
      }
    }
  }

  /* ───────────────────────── events from hero ───────────────────────── */
  onJump() { this.audio.jump(); }
  onLand() { this.fx.dust(new THREE.Vector3(this.hero.x, this.hero.y + 0.05, 0), 5); }
  onDash() {
    this.audio.dash();
    this.fx.ring(new THREE.Vector3(this.hero.x, this.hero.y + 0.06, 0), { color: 0xf2f7ff, from: 0.3, to: 1.6, max: 0.32 });
    this.fx.dust(new THREE.Vector3(this.hero.x, this.hero.y + 0.1, 0), 4);
  }
  onSlash(hero, index) {
    this.fx.slash(hero.x + hero.facing * 1.45, hero.y + 1.1, hero.facing, index, index === 2 ? 0xffe0b0 : 0xdff0ff, 1 + index * 0.1);
    this.audio.slash();
  }
  onSkillStart(sk, hero) {
    const k = sk.kind;
    if (k === 'spin' || k === 'wave') this.audio[k === 'spin' ? 'whirl' : 'shock']();
    else if (k === 'projectile' || k === 'slash' || k === 'blink') this.audio.slash();
    else if (k === 'nova' || k === 'guard') this.audio.shock();
    else this.audio.ui();
  }
  onSkillFx(kind, hero, sk, extra = {}) {
    const pos = new THREE.Vector3(hero.x, 0.07, 0);
    const mid = new THREE.Vector3(hero.x, hero.y + 1.2, 0.4);
    switch (kind) {
      case 'slash':
        this.fx.slash(hero.x + hero.facing * 1.7, hero.y + 1.2, hero.facing, 2, sk.color || 0xdff0ff, 1.6);
        this.fx.ring(pos, { color: sk.color || 0xdff0ff, from: 0.5, to: 3.2, max: 0.5 });
        break;
      case 'shot':
        this.fx.ring(new THREE.Vector3(hero.x + hero.facing * 0.8, hero.y + 1.2, 0.3), { color: sk.color || 0xfff0b0, from: 0.2, to: 1.4, max: 0.3, flat: false });
        break;
      case 'rain':
        this.fx.ring(new THREE.Vector3(hero.rainX || hero.x, 0.07, 0), { color: sk.color || 0xfff3c4, from: 0.6, to: (sk.radius || 4) * 1.1, max: 0.8 });
        break;
      case 'rainTick':
        this.fx.ring(new THREE.Vector3(extra.x || hero.x, 0.07, 0), { color: sk.color || 0xfff3c4, from: 0.2, to: 1.6, max: 0.3 });
        this.fx.slash(extra.x || hero.x, hero.y + 2.6, 1, 1, sk.color || 0xfff3c4, 0.8);
        break;
      case 'nova':
        this.fx.ring(pos, { color: sk.color || 0xff8a4a, from: 0.8, to: (sk.radius || 3.2) * 1.2, max: 0.7 });
        this.fx.shards(new THREE.Vector3(hero.x, 1.0, 0.3), 18, sk.color || 0xff8a4a, 1.4);
        this.shake = Math.max(this.shake, 0.4);
        break;
      case 'heal':
        this.fx.ring(pos, { color: sk.color || 0xb6f2c2, from: 0.3, to: (sk.radius || 3.4), max: 0.7 });
        this.fx.popup(`+${Math.round((sk.heal || 0.3) * hero.maxHp)}`, new THREE.Vector3(hero.x, hero.y + 2.4, 0.4), { kind: 'heal' });
        break;
      case 'buff':
        this.fx.ring(pos, { color: sk.color || 0xffe9a8, from: 0.4, to: 2.6, max: 0.6 });
        this.fx.popup('▲', new THREE.Vector3(hero.x, hero.y + 2.5, 0.4), { kind: 'info', scale: 1.2 });
        break;
      case 'guard':
        this.fx.ring(pos, { color: sk.color || 0x9fd8ff, from: 1.2, to: 0.6, max: 0.6 });
        break;
      case 'blink':
        if (extra.from !== undefined) {
          this.fx.dust(new THREE.Vector3(extra.from, hero.y + 0.5, 0), 8, 0xc9b4ff);
          this.fx.dust(new THREE.Vector3(extra.to, hero.y + 0.5, 0), 8, 0xc9b4ff);
          this.fx.ring(new THREE.Vector3(extra.to, 0.07, 0), { color: sk.color || 0xc9b4ff, from: 0.3, to: 2.4, max: 0.4 });
        }
        break;
      default:
        break;
    }
    if (mid) this.fx.dust(mid.clone().setY(hero.y + 0.1), 3);
  }
  onWhirlTick(hero, sk) {
    this.fx.ring(new THREE.Vector3(hero.x, 0.08, 0), { color: sk.color || 0xbde9ff, from: (sk.radius || 3.3) * 0.5, to: (sk.radius || 3.3) * 1.05, max: 0.3, spin: 6 });
    this.shake = Math.max(this.shake, 0.12);
  }
  onSkillBlocked(sk, reason) {
    this.ui.toast(`${t(`skill.${sk.id}`)} · ${reason === 'cd' ? 'CD' : 'MP'}`, 700);
  }
  onBossSlam(boss) {
    this.audio.bossSlam();
    this.shake = Math.max(this.shake, 0.85);
    this.fx.ring(new THREE.Vector3(boss.x + boss.facing * 1.4, 0.07, 0), { color: 0xffb060, from: 0.6, to: 5.5, max: 0.65 });
    this.fx.dust(new THREE.Vector3(boss.x + boss.facing * 1.4, 0.1, 0), 12, 0xd6c3a8);
  }
  onBossPhase(boss, phase) {
    this.ui.toast(t('msg.bossIncoming'), 900);
    this.audio.bossSlam();
    this.slowmo = 0.5;
    this.fx.ring(new THREE.Vector3(boss.x, 0.07, 0), { color: 0xff7a4a, from: 1, to: 6, max: 0.7 });
  }
  onMonsterSwing(m) { this.audio.slash(); }

  onMonsterDeath(m, dir) {
    const p = this.profile;
    const expMul = this.auto ? TUNE.auto.expMul * this.decayMul() : 1;
    const dropMul = this.auto ? TUNE.auto.dropMul * this.decayMul() : 1;
    const exp = Math.round(m.exp * expMul);
    const ups = p.gainExp(exp);
    p.stats.kills += m.isBoss ? 1 : 0;
    this.hero.stats.kills++;
    const total = Math.max(1, Math.round(m.dropValue * dropMul * rand(0.85, 1.15)));
    this.spawnOrbs(m.x, m.y + m.height * 0.5, total, m.isBoss ? 6 : m.elite ? 3 : 2);
    // 별조개 (§7-2): 일반 2% · 정예 8% · 보스 100%
    const coinChance = m.isBoss ? 1 : m.elite ? 0.08 : 0.02;
    if (Math.random() < coinChance) {
      p.addShells(1);
      this.fx.popup('★ +1', new THREE.Vector3(m.x, m.centerY + 1.1, 0.6), { kind: 'gold', scale: 1.1 });
    }
    // 물약 8% · 강화석 5% · 장비 2%
    const dropMulItem = this.auto ? TUNE.auto.dropMul : 1;
    if (Math.random() < 0.08 * dropMulItem) {
      const hp = CONSUMABLES.filter((c) => c.kind === 'hp' && p.level >= c.unlock).pop();
      if (hp) p.addItem(hp.id, 1);
    }
    if (Math.random() < 0.05 * dropMulItem) p.addItem(ENHANCE.stoneItem, 1 + Math.floor(Math.random() * 3));
    if (Math.random() < 0.02 * dropMulItem) {
      const t2 = tierForLevel(p.level);
      p.bag.push({ uid: Math.random().toString(36).slice(2, 9), itemId: `${Math.random() < 0.5 ? 'weapon' : 'armor'}.${t2.id}`, slot: Math.random() < 0.5 ? 'weapon' : 'armor', tier: t2.n, tierId: t2.id, enh: 0 });
    }

    this.fx.shards(new THREE.Vector3(m.x, m.centerY, 0.2), m.def.shatter, m.def.color, m.isBoss ? 2 : 1.1);
    this.fx.dust(new THREE.Vector3(m.x, 0.1, 0), m.isBoss ? 16 : 7);
    this.fx.popup('+' + exp + ' EXP', new THREE.Vector3(m.x, m.centerY + m.height * 0.5, 0.5), { kind: 'info', scale: 0.95 });
    this.audio.monsterDie();
    this.shake = Math.max(this.shake, m.isBoss ? 1.1 : 0.28);
    if (m.isBoss) {
      this.slowmo = 0.9;
      this.hitstop = 0.12;
      p.stats.bossKills++;
      this.ui.toast(t('msg.bossDown'), 1800);
      if (!this.regionDef.next) setTimeout(() => this._victory(), 1200);
    }
    if (ups > 0) {
      this.hero.syncLevel();
      this.hero.hp = this.hero.maxHp;
      this.hero.mp = this.hero.maxMp;
      this.fx.levelUp(new THREE.Vector3(this.hero.x, this.hero.y, 0));
      this.fx.popup(t('msg.levelUp'), new THREE.Vector3(this.hero.x, this.hero.y + 2.7, 0.4), { kind: 'info', scale: 1.3, max: 1.4 });
      this.audio.levelUp();
      this.ui.flash(0.35, 320);
      if (this.profile.canAdvance()) this.ui.toast(t('msg.advReady'), 2000);
    }
    this.save();
  }

  _victory() {
    if (this.phase !== 'playing') return;
    this.phase = 'victory';
    this.audio.victory();
    this.ui.showResult('victory', { level: this.profile.level, drops: this.profile.drops, shells: this.profile.shells });
    this.ui.toast(t('msg.victory'), 2400);
  }

  _gameOver() {
    if (this.phase !== 'playing') return;
    this.phase = 'over';
    this.audio.defeat();
    this.hero.state = 'dead';
    this.ui.showResult('defeat', { level: this.profile.level, drops: this.profile.drops, shells: this.profile.shells });
  }

  /* ───────────────────────────── debug ───────────────────────────── */
  _exposeDebug() {
    const self = this;
    const p = () => self.profile;
    window.CLAY = {
      title: GAME_TITLE,
      build: BUILD_TAG,
      lang: () => getLang(),
      debug: {
        get ready() { return !!self._ready; },
        frames: () => self.frames,
        phase: () => self.phase,
        fps: () => self.fps,
        start: () => self.start(),
        restart: () => self.restart(),
        resumeInTown: () => self.resumeInTown(),
        spawnAt: (type, dx, level) => !!self.spawnAt(type, dx, level),
        spawnBoss: () => self.spawnBoss(),
        killAll: () => { for (const m of [...self.monsters]) if (m.alive) m.takeDamage(9.9e6, { heavy: true }); },
        setHeroX: (x) => { self.hero.x = x; self.camX = clamp(x, STAGE.cameraMinX, STAGE.cameraMaxX); self.hero._place(); },
        setTime: (n) => { self.rp.setPreset(n, { animate: false }); self.timeName = n; },
        setAuto: (v) => { self.auto = !!v; if (v) self.autoTime = 0; },
        setLang: (l) => self.setLang(l),
        cam: (a, b, c, d, e, f) => { self._camOverride = a === null ? null : [a, b, c, d, e, f]; },
        warpTo: (id, o) => self.warpTo(id, o || {}),
        openPanel: (k) => { self.openPanel(k); return self.panels.kind; },
        closePanel: () => self.panels.close(),
        panelKind: () => self.panels.kind,
        panelTitle: () => document.getElementById('panel-title').textContent,
        panelBody: () => document.getElementById('panel-body').innerText,
        panelHTML: () => document.getElementById('panel-body').innerHTML,
        cmd: (cmd, arg) => { self.panels._cmd(cmd, arg || ''); return self.panels.msg; },
        openNpc: (id) => { const n = (self.region.npcs || []).find((x) => x.id === id); if (n) self.interactWith({ kind: 'npc', ...n }); return !!n; },
        nearest: () => { const n = self.nearestInteract(); return n ? { kind: n.kind, id: n.id, labelKey: n.labelKey } : null; },
        usePortal: (id) => { const q = (self.region.portals || []).find((x) => x.id === id); return q ? self.usePortal(q) : { ok: false }; },
        taxiFare: (id) => self.taxiFareTo(id),
        rideTaxi: (id) => self.rideTaxi(id),
        potion: (k) => self.usePotion(k),
        scroll: () => self.useScroll(),
        setDrops: (n) => { p().drops = Math.max(0, Math.round(n)); return p().drops; },
        addDrops: (n) => p().addDrops(n),
        setShells: (n) => { p().shells = Math.max(0, Math.round(n)); return p().shells; },
        setLevel: (n) => { p().level = Math.max(1, Math.min(100, Math.round(n))); self.hero.syncLevel(); return p().level; },
        grantItem: (id, n) => p().addItem(id, n || 1),
        grantGear: (slot, tier) => { const g = p()._makeGear(slot, tier); p().bag.push(g); return g.uid; },
        setJob: (job) => { const r = p().changeJob(job); self.applyJob(); return r; },
        advance: () => { const r = p().advance(); self.applyJob(); return r; },
        forceEnhance: (v) => { self._forceEnhance = v; },
        states: () => self.regionStates(),
        state: () => self.stateSnapshot(),
      },
    };
  }

  regionStates() {
    return WORLD_REGIONS.map((r) => ({
      id: r.id, kind: r.kind, stage: r.stage, band: r.band, theme: r.theme, sky: r.sky,
      visited: this.profile.isVisited(r.id), current: this.regionDef.id === r.id,
      monsters: REGION_MONSTERS[r.theme] || null,
    }));
  }

  stateSnapshot() {
    const p = this.profile;
    return {
      phase: this.phase,
      lang: getLang(),
      title: document.title,
      build: BUILD_TAG,
      region: this.regionDef.id,
      regionName: this.regionName(),
      band: this.regionDef.band,
      kind: this.regionDef.kind,
      time: this.timeName,
      auto: this.auto,
      autoDecay: +this.decayMul().toFixed(2),
      fps: this.fps,
      frames: this.frames,
      enemies: this.aliveEnemies(),
      monsters: this.monsters.map((m) => ({ type: m.type, lv: m.level, hp: Math.round(m.hp), elite: m.elite, x: +m.x.toFixed(1) })),
      boss: this.boss ? { hp: Math.round(this.boss.hp), max: this.boss.maxHp, alive: this.boss.alive, level: this.boss.level } : null,
      orbs: this.orbs.length,
      drops_ontheground: this.orbs.reduce((a, o) => a + o.value, 0),
      panel: this.panels ? this.panels.kind : null,
      profile: {
        drops: p.drops, shells: p.shells, level: p.level, exp: p.exp, expNext: p.expNext,
        job: p.job, jobName: t(JOBS[p.job].nameKey), rank: p.rank,
        attack: p.attackPower(), defense: p.defense(), maxHp: p.maxHp(),
        items: { ...p.items },
        equip: {
          weapon: p.equip.weapon ? { tier: p.equip.weapon.tier, tierId: p.equip.weapon.tierId, enh: p.equip.weapon.enh, atk: p.gearAtk(p.equip.weapon) } : null,
          armor: p.equip.armor ? { tier: p.equip.armor.tier, tierId: p.equip.armor.tierId, enh: p.equip.armor.enh, def: p.gearDef(p.equip.armor) } : null,
        },
        bag: p.bag.map((g) => ({ slot: g.slot, tier: g.tier, enh: g.enh })),
        warehouse: { slots: p.warehouse.slots, used: p.warehouseUsed(), items: { ...p.warehouse.items }, gear: p.warehouse.gear.length },
        pet: p.petActive(), petFood: p.pet.food, costume: p.costume,
        taxiRides: p.taxiRides, visited: [...p.visited],
        freeJobChange: p.freeJobChange,
        skills: this.hero ? this.hero.skills.map((s) => s.id) : [],
        cd: this.hero ? Object.fromEntries(Object.entries(this.hero.cdMap).map(([k, v]) => [k, +v.toFixed(2)])) : {},
      },
      hero: {
        x: +this.hero.x.toFixed(2), y: +this.hero.y.toFixed(2),
        hp: Math.round(this.hero.hp), mp: Math.round(this.hero.mp),
        maxHp: this.hero.maxHp, maxMp: this.hero.maxMp,
        state: this.hero.state, facing: this.hero.facing,
        onGround: this.hero.onGround, streak: this.hero.comboStreak,
        kills: this.hero.stats.kills, buff: +this.hero.buff.t.toFixed(2),
      },
      errors: this.errors.length,
      consoleErrors: this.errors.slice(0, 5),
      hud: {
        drops: (document.getElementById('drop-num') || {}).textContent,
        shells: (document.getElementById('shell-num') || {}).textContent,
        region: (document.getElementById('region-name') || {}).textContent,
        job: (document.getElementById('hero-job') || {}).textContent,
        lv: (document.getElementById('hero-lv') || {}).textContent,
        toast: (document.getElementById('toast') || {}).textContent,
      },
      panels: {
        open: this.panels ? this.panels.isOpen : false,
        kind: this.panels ? this.panels.kind : null,
        title: (document.getElementById('panel-title') || {}).textContent,
      },
      regionData: {
        npcs: (this.region.npcs || []).map((n) => n.id),
        portals: (this.region.portals || []).map((q) => q.id),
      },
      ui: {
        skillSlots: document.querySelectorAll('#skills .skill').length,
        mobileSkillSlots: document.querySelectorAll('#mobile-skills .skill').length,
        pads: (() => { const e = document.getElementById('pads'); return !!e && getComputedStyle(e).display !== 'none'; })(),
      },
    };
  }
}

initLang();

function boot() {
  try {
    window.__game = new Game();
  } catch (err) {
    console.error('boot failed', err);
    const hint = document.getElementById('title-hint');
    if (hint) hint.textContent = 'WebGL2 init failed: ' + err.message;
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
