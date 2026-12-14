/**
 * main.js — bootstrap, camera, wave flow and the combat resolver that ties
 * hero, monsters, FX, audio and HUD together.
 */
import * as THREE from 'three';
import { RenderPipeline } from '../render-pipeline/index.js';
import { GAME_TITLE, TUNE, WAVES, STAGE, syncLandscape, getViewportSize } from './config.js';
import { initLang, setLang as setI18nLang, t, getLang, applyStatic } from './i18n.js';
import { buildWorld } from './world.js';
import { Hero } from './hero.js';
import { Monster } from './monsters.js';
import { FX } from './fx.js';
import { AudioKit } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { PALETTE } from './clay.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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
    this.hitstop = 0;
    this.shake = 0;
    this.slowmo = 0;
    this.drops = 0;
    this.waveIndex = -1;
    this.waveCount = WAVES.length;
    this.waveState = 'idle';
    this.waveTimer = 0;
    this.monsters = [];
    this.boss = null;
    this.shockwaves = [];
    this.fps = 0;
    this._fpsAcc = 0;
    this._fpsN = 0;
    this.time = 0;

    this._initRenderer();
    this._initWorld();
    this._initPipeline();
    this.hero = new Hero(this);
    this.scene.add(this.hero.group);
    this.rp.register(this.hero.group);

    this.fx = new FX(this.scene, this.camera, document.getElementById('popups'));
    this.input = new Input(document.getElementById('hud'));
    this.ui = new UI(this);
    this.ui.showHud(false);
    this._bindEvents();
    this._initCameraMode();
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

  _initWorld() {
    this.world = buildWorld();
    this.scene.add(this.world.root);
  }

  _initPipeline() {
    // one quality switch: MSAA + IBL + shadow resolution scale down on phones,
    // small windows and ?q=low (software renderers)
    const qs = new URLSearchParams(location.search);
    const q = qs.get('q');
    const lowQ = q === 'low' || (q !== 'hi' && (window.innerWidth <= 900 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)));
    this.lowQ = lowQ;
    this.softGL = q === 'low';
    const rp = new RenderPipeline(this.renderer, this.scene, this.camera, {
      preset: 'day',
      tonemap: 1,
      exposure: 1.04,
      iblResolution: lowQ ? 64 : 128,
      samples: lowQ ? 0 : 4,
    });
    const vp = getViewportSize();
    this.rp = rp;
    rp.setSize(vp.w, vp.h, this.pixelRatio);
    rp.register(this.world.root);

    // the pipeline's sun doubles as the shadow caster (soft clay shadows)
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

  /** Compile every material once so the first monster spawn does not hitch. */
  _prewarm() {
    const temps = [];
    for (const t of ['slime', 'goblin', 'boss']) {
      const m = new Monster(t, 60, 0, this);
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

  _initCameraMode() {
    this.camX = -12;
    this.camY = 3.4;
    this.camT = 0;
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._resize(), 60));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this._resize());
    window.addEventListener('error', (e) => this.errors.push(String(e.message)));
    window.addEventListener('unhandledrejection', (e) => this.errors.push(String(e.reason)));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.phase === 'playing') this.pause();
        else if (this.phase === 'paused') this.resume();
      }
      if (e.code === 'KeyR' && (this.phase === 'over' || this.phase === 'victory')) this.restart();
      if (e.code === 'KeyT') this.cycleTime();
      if (e.code === 'KeyM') this.toggleMute();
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
    this.hero.reset(-16.5);
    this.clearMonsters();
    this.drops = 0;
    this.waveIndex = -1;
    this.waveState = 'idle';
    this.waveTimer = 0.5;
    this.time = 0;
    this.slowmo = 0;
    if (this.rp.presetName !== this.timeName) this.rp.setPreset(this.timeName);
    this.camX = this.hero.x;
    this.ui.toast(t('wave.1'), 1300);
  }

  restart() {
    for (const s of this.shockwaves) this.scene.remove(s.mesh);
    this.shockwaves = [];
    this.ui.hideResult();
    this.phase = 'title';
    this.start();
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
    this.auto = !this.auto;
    this.ui.toast(this.auto ? t('ctl.auto') + ' ON' : t('ctl.auto') + ' OFF', 900);
  }

  /* ───────────────────────────── loop ───────────────────────────── */
  _loop() {
    requestAnimationFrame(this._loop);
    const raw = Math.min(0.1, this.clock.getDelta());
    this._fpsAcc += raw; this._fpsN++;
    if (this._fpsAcc > 0.5) { this.fps = Math.round(this._fpsN / this._fpsAcc); this._fpsAcc = 0; this._fpsN = 0; }

    this.time += raw;
    this.ui.update(raw, this);

    let dt = raw;
    if (this.phase === 'playing') {
      if (this.hitstop > 0) {
        this.hitstop -= raw;
        dt = 0;
      } else if (this.slowmo > 0) {
        this.slowmo -= raw;
        dt = raw * 0.35;
      }
      this._update(dt, raw);
    } else if (this.phase === 'title') {
      this._titleCamera(raw);
    } else {
      // paused / over: keep the world breathing
      this.world.update(raw * 0.4);
      this.fx.update(raw * 0.4);
    }

    this.camera.updateMatrixWorld();
    this.rp.update(raw);
    if (this.phase === 'playing') {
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

  _titleCamera(dt) {
    this.camT += dt;
    if (this._camOverride) {
      const c = this._camOverride;
      this.camera.position.set(c[0], c[1], c[2]);
      this.camera.lookAt(c[3], c[4], c[5]);
      this.world.update(dt);
      this.fx.update(dt);
      return;
    }
    const x = Math.sin(this.camT * 0.075) * 5.0;
    this.camX += (x - this.camX) * Math.min(1, dt * 0.7);
    this.camY = 9.4 + Math.sin(this.camT * 0.18) * 0.35;
    this.camera.position.set(this.camX, this.camY, 41);
    this.camera.lookAt(this.camX * 0.35, 1.0, 0);
    this.world.update(dt);
    this.fx.update(dt);
    this.hero.group.position.set(-16.5, 0, 0);
  }

  _update(dt, raw) {
    const h = this.hero;
    const ctrl = this.auto ? this._autoControls(dt) : this.input.snapshot();
    const edges = this.input.consume();
    if (edges.auto) this.toggleAuto();

    h.update(dt, {
      left: ctrl.left, right: ctrl.right,
      jumpPressed: edges.jump || (this.auto && this._autoJump),
      attackPressed: edges.attack || (this.auto && this._autoAttack),
      skill1Pressed: edges.skill1 || (this.auto && this._autoSkill1),
      skill2Pressed: edges.skill2 || (this.auto && this._autoSkill2),
      dashPressed: edges.dash || (this.auto && this._autoDash),
    }, this);
    this._clearAutoEdges();

    for (const m of [...this.monsters]) m.update(dt, h, this);
    this.monsters = this.monsters.filter((m) => !m._disposed);

    this._resolveHeroHits();
    this._resolveMonsterHits();
    this._updateShockwaves(dt);
    this._waveFlow(dt);
    this.fx.update(dt);
    this.world.update(dt);
    for (const r of this.shockwaves) r.mesh.rotation.z += dt * 1.5;

    // camera follow + shake
    if (this._camOverride) {
      const c = this._camOverride;
      this.camera.position.set(c[0], c[1], c[2]);
      this.camera.lookAt(c[3], c[4], c[5]);
      this.fx.update(dt);
      this.world.update(dt);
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

    if (h.hp <= 0 && this.phase === 'playing') this._gameOver();
  }

  /* ─────────────────────────── waves ─────────────────────────── */
  _waveFlow(dt) {
    if (this.waveState === 'idle') {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveIndex++;
        if (this.waveIndex >= this.waveCount) return;
        this._spawnWave(this.waveIndex);
        this.waveState = 'fighting';
        this.ui.toast(t(WAVES[this.waveIndex].key), 1500);
        this.audio.ui();
      }
    } else if (this.waveState === 'fighting') {
      if (this.aliveEnemies() === 0 && this.waveIndex >= 0) {
        this.waveState = 'clear';
        this.waveTimer = 1.5;
        this.ui.toast(t('msg.waveClear'), 1300);
        for (let i = 0; i < 3; i++) this.fx.ring(new THREE.Vector3(this.hero.x, 0.06, 0), { color: 0xffe0a0, from: 0.4, to: 3 + i, max: 0.5 + i * 0.15 });
      }
    } else if (this.waveState === 'clear') {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        if (this.waveIndex >= this.waveCount - 1) return;
        this.waveState = 'idle';
        this.waveTimer = 0.2;
      }
    }
  }

  _spawnWave(i) {
    const def = WAVES[i];
    if (def.boss) { this.spawnBoss(); return; }
    let side = 1;
    for (const group of def.spawns) {
      for (let n = 0; n < group.count; n++) {
        const dist = 6.5 + Math.random() * 3.2;
        side = -side;
        let x = this.hero.x + side * dist;
        if (x < STAGE.minX + 2 || x > STAGE.maxX - 2) x = this.hero.x - side * dist;
        x = clamp(x, STAGE.minX + 2, STAGE.maxX - 2);
        const m = new Monster(group.type, x, (Math.random() - 0.5) * 1.6, this);
        this.rp.fog.applyTo(m.group);
        this.monsters.push(m);
        this.fx.dust(new THREE.Vector3(x, 0.1, m.z), 6);
        this.audio.ui();
      }
    }
  }

  spawnBoss() {
    if (this.boss && this.boss.alive) return;
    const x = clamp(this.hero.x + 9, STAGE.minX + 4, STAGE.maxX - 3);
    const b = new Monster('boss', x, 0, this);
    b.phase = 0;
    this.rp.fog.applyTo(b.group);
    this.monsters.push(b);
    this.boss = b;
    this.fx.dust(new THREE.Vector3(x, 0.1, 0), 14, 0xcdbba0);
    this.fx.ring(new THREE.Vector3(x, 0.06, 0), { color: 0xffb060, from: 1, to: 8, max: 0.9 });
    this.shake = 0.6;
    this.ui.toast(t('msg.bossIncoming'), 1800);
    this.audio.bossSlam();
  }

  clearMonsters() {
    for (const m of this.monsters) m.dispose();
    this.monsters = [];
    this.boss = null;
  }

  aliveEnemies() { return this.monsters.filter((m) => m.alive).length; }

  /* ───────────────────────── auto hunting ───────────────────────── */
  _autoControls(dt) {
    this._autoT = (this._autoT || 0) + dt;
    this._autoAttackT = (this._autoAttackT || 0) - dt;
    this._clearAutoEdges();
    const h = this.hero;
    const target = this.monsters
      .filter((m) => m.alive)
      .sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0];
    const ctrl = { left: false, right: false };
    if (!target) return ctrl;
    const dx = target.x - h.x;
    const adx = Math.abs(dx);
    if (adx > 2.0) {
      if (dx < 0) ctrl.left = true; else ctrl.right = true;
      if (target.y > h.y + 0.8 && adx < 4 && this._autoT > 1.2) { this._autoJump = true; this._autoT = 0; }
    }
    if (adx < 2.4 && this._autoAttackT <= 0) {
      this._autoAttack = true;
      this._autoAttackT = 0.42;
    }
    if (adx < 3.2) {
      if (h.cd.whirl <= 0 && h.mp >= 26 && Math.random() < 0.03) this._autoSkill1 = true;
      if (h.cd.wave <= 0 && h.mp >= 34 && adx > 1.6 && Math.random() < 0.02) this._autoSkill2 = true;
    }
    if (adx < 1.2 && Math.random() < 0.004) this._autoDash = true;
    return ctrl;
  }

  _clearAutoEdges() {
    this._autoJump = false;
    this._autoAttack = false;
    this._autoSkill1 = false;
    this._autoSkill2 = false;
    this._autoDash = false;
  }

  /* ──────────────────────── combat resolver ──────────────────────── */
  _resolveHeroHits() {
    const hits = this.hero.consumeHits();
    if (!hits.length) return;
    const mul = this.auto ? TUNE.auto.attackMul : 1;
    for (const hit of hits) {
      let landed = 0;
      for (const m of this.monsters) {
        if (m.dead) continue;
        const halfW = hit.w / 2 + m.base.radius * 0.9;
        const cy = m.y + m.base.height * 0.5;
        if (Math.abs(m.x - hit.x) < halfW && Math.abs(cy - hit.y) < hit.h / 2 + m.base.height * 0.45) {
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
          this.fx.shards(
            new THREE.Vector3(m.x, cy, 0.2),
            hit.heavy ? 16 : 8,
            m.type === 'slime' ? PALETTE.slime : m.type === 'goblin' ? PALETTE.goblin : PALETTE.golem,
            hit.heavy ? 1.4 : 0.9
          );
          if (m.alive && !m.dead) this.audio.hit(hit.heavy ? 1.2 : 1, !!hit.heavy);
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
        if (Math.abs(hit.x - hx) < hit.w / 2 + hw &&
            hy1 > hit.y - hit.h / 2 && hy0 < hit.y + hit.h / 2) {
          const killed = h.takeDamage(hit.dmg, m.x);
          if (killed) {
            this.audio.hurt();
            this.shake = Math.max(this.shake, 0.5);
            this.hitstop = Math.max(this.hitstop, 0.07);
            this.ui.flash(0.34, 240);
            this.fx.popup('-' + hit.dmg, new THREE.Vector3(hx, h.y + 2.2, 0.4), { kind: 'heal', scale: 0.9 });
            this.fx.shards(new THREE.Vector3(hx, h.centerY, 0.2), 10, PALETTE.skin, 1.1);
            if (h.hp <= 0) this._gameOver();
          }
        }
      }
    }
  }

  spawnShockwave(hero) {
    const geo = new THREE.TorusGeometry(1.0, 0.16, 8, 30, Math.PI);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe6a8, transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(hero.x + hero.facing * 0.6, 1.0, 0.2);
    mesh.rotation.y = hero.facing > 0 ? 0 : Math.PI;
    mesh.rotation.z = -Math.PI / 2;
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    this.shockwaves.push({ x: hero.x, dir: hero.facing, t: 0, hit: new Set(), mesh, y: hero.y });
    this.fx.ring(new THREE.Vector3(hero.x, 0.07, 0), { color: 0xffd98a, from: 0.4, to: 4.2, max: 0.7 });
    this.shake = Math.max(this.shake, 0.55);
    this.audio.shock();
  }

  _updateShockwaves(dt) {
    const s = TUNE.hero.skills.wave;
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      w.t += dt;
      w.x += w.dir * s.speed * dt;
      w.mesh.position.x = w.x;
      const k = Math.min(1, w.t / 0.55);
      w.mesh.scale.setScalar(0.6 + k * 1.9);
      w.mesh.material.opacity = 0.9 * (1 - k);
      for (const m of this.monsters) {
        if (m.dead || w.hit.has(m)) continue;
        if (Math.abs(m.x - w.x) < 1.5 + m.base.radius) {
          w.hit.add(m);
          const res = m.takeDamage(s.dmg * (this.auto ? TUNE.auto.attackMul : 1), {
            knock: 9, heavy: true, fromX: w.x - w.dir, dir: w.dir,
          });
          this.fx.popup(String(res.dmg), new THREE.Vector3(m.x, m.y + m.base.height * 0.7, 0.6), { crit: res.crit, scale: 1.2 });
          this.fx.shards(new THREE.Vector3(m.x, m.y + 0.8, 0.2), 14, 0xffd98a, 1.4);
          this.audio.hit(1.4, true);
          this.shake = Math.max(this.shake, 0.5);
          this.hitstop = Math.max(this.hitstop, 0.05);
        }
      }
      if (w.t > 0.55) {
        this.scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        w.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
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
    this.fx.slash(
      hero.x + hero.facing * 1.45, hero.y + 1.1, hero.facing, index,
      index === 2 ? 0xffe0b0 : 0xdff0ff, 1 + index * 0.1
    );
    this.audio.slash();
  }
  onSkillStart(kind, hero) {
    if (kind === 'whirl') { this.audio.whirl(); this.fx.ring(new THREE.Vector3(hero.x, 0.07, 0), { color: 0xa9e0ff, from: 0.5, to: 3.4, max: 0.75 }); }
    else this.audio.ui();
  }
  onWhirlTick(hero) {
    const s = TUNE.hero.skills.whirl;
    this.fx.ring(new THREE.Vector3(hero.x, 0.08, 0), { color: 0xbde9ff, from: s.radius * 0.5, to: s.radius * 1.05, max: 0.3, spin: 6 });
    this.fx.slash(hero.x, hero.y + 1.15, 1, 1, 0xbfe6ff, s.radius * 0.5);
    this.shake = Math.max(this.shake, 0.12);
  }
  onSkillBlocked(kind) {
    this.ui.toast(kind === 'whirl' ? t('skill.whirl') + ' · MP' : t('skill.wave') + ' · MP', 600);
  }
  onBossSlam(boss) {
    this.audio.bossSlam();
    this.shake = Math.max(this.shake, 0.85);
    this.fx.ring(new THREE.Vector3(boss.x + boss.facing * 1.4, 0.07, 0), { color: 0xffb060, from: 0.6, to: 5.5, max: 0.65 });
    this.fx.dust(new THREE.Vector3(boss.x + boss.facing * 1.4, 0.1, 0), 12, 0xd6c3a8);
    this.fx.shards(new THREE.Vector3(boss.x + boss.facing * 1.4, 0.4, 0.2), 12, PALETTE.golemDark, 1.3);
  }
  onBossPhase(boss, phase) {
    this.ui.toast(t('msg.bossIncoming'), 900);
    this.audio.bossSlam();
    this.slowmo = 0.5;
    this.fx.ring(new THREE.Vector3(boss.x, 0.07, 0), { color: 0xff7a4a, from: 1, to: 6, max: 0.7 });
  }
  onMonsterSwing(m) { this.audio.slash(); }
  onMonsterDeath(m, dir) {
    const isBoss = m.type === 'boss';
    const expMul = this.auto ? TUNE.auto.expMul : 1;
    const dropMul = this.auto ? TUNE.auto.dropMul : 1;
    const exp = Math.round(m.base.exp * expMul);
    const drops = Math.round(m.base.drops * dropMul * (0.85 + Math.random() * 0.3));
    this.drops += drops;
    this.hero.stats.kills++;
    this.hero.stats.drops += drops;
    const lv = this.hero.gainExp(exp);
    this.fx.shards(new THREE.Vector3(m.x, m.y + m.base.height * 0.5, 0.2), m.base.shatter,
      m.type === 'slime' ? PALETTE.slime : m.type === 'goblin' ? PALETTE.goblin : PALETTE.golem, isBoss ? 2 : 1.1);
    this.fx.dust(new THREE.Vector3(m.x, 0.1, 0), isBoss ? 16 : 7);
    this.fx.popup('+' + exp + ' EXP', new THREE.Vector3(m.x, m.y + m.base.height + 0.5, 0.5), { kind: 'info', scale: 0.95 });
    this.fx.popup('+' + drops, new THREE.Vector3(m.x + 0.4, m.y + m.base.height + 0.95, 0.5), { kind: 'gold', scale: 0.9 });
    this.audio.monsterDie();
    this.shake = Math.max(this.shake, isBoss ? 1.1 : 0.28);
    if (isBoss) { this.slowmo = 0.9; this.hitstop = 0.12; }
    if (lv > 0) {
      this.fx.levelUp(new THREE.Vector3(this.hero.x, this.hero.y, 0));
      this.fx.popup(t('msg.levelUp'), new THREE.Vector3(this.hero.x, this.hero.y + 2.7, 0.4), { kind: 'info', scale: 1.3, max: 1.4 });
      this.audio.levelUp();
      this.ui.flash(0.35, 320);
    }
    if (isBoss) {
      this.waveState = 'clear';
      this.waveTimer = 99;
      setTimeout(() => this._victory(), 1400);
    }
  }

  _victory() {
    if (this.phase !== 'playing') return;
    this.phase = 'victory';
    this.audio.victory();
    this.ui.showResult('victory', { level: this.hero.level, drops: this.drops, kills: this.hero.stats.kills });
    this.ui.toast(t('msg.victory'), 2400);
  }

  _gameOver() {
    if (this.phase !== 'playing') return;
    this.phase = 'over';
    this.audio.defeat();
    this.hero.state = 'dead';
    this.ui.showResult('defeat', { level: this.hero.level, drops: this.drops, kills: this.hero.stats.kills });
  }

  /* ───────────────────────────── debug ───────────────────────────── */
  _exposeDebug() {
    const self = this;
    window.CLAY = {
      title: GAME_TITLE,
      lang: () => getLang(),
      debug: {
        get ready() { return !!self._ready; },
        frames: () => self.frames,
        phase: () => self.phase,
        fps: () => self.fps,
        start: () => self.start(),
        restart: () => self.restart(),
        spawnBoss: () => self.spawnBoss(),
        spawnWave: (i) => { self.waveIndex = i - 1; self.waveState = 'idle'; self.waveTimer = 0.01; },
        killAll: () => { for (const m of self.monsters) if (m.alive) m.takeDamage(99999, { heavy: true }); },
        spawnAt: (type, dx) => {
          const m = new Monster(type, clamp(self.hero.x + (dx ?? 1.8), STAGE.minX + 2, STAGE.maxX - 2), 0, self);
          self.rp.fog.applyTo(m.group);
          self.monsters.push(m);
          return true;
        },
        setTime: (n) => { self.rp.setPreset(n, { animate: false }); self.timeName = n; },
        setAuto: (v) => { self.auto = !!v; },
        setLang: (l) => self.setLang(l),
        setHeroX: (x) => { self.hero.x = x; self.camX = clamp(x, STAGE.cameraMinX, STAGE.cameraMaxX); },
        cam: (a, b, c, d, e, f) => { self._camOverride = a === null ? null : [a, b, c, d, e, f]; },
        state: () => ({
          phase: self.phase,
          lang: getLang(),
          title: document.title,
          wave: self.waveIndex + 1,
          waveState: self.waveState,
          enemies: self.monsters.length,
          kills: self.hero.stats.kills,
          drops: self.drops,
          auto: self.auto,
          fps: self.fps,
          frames: self.frames,
          time: self.timeName,
          boss: self.boss ? { hp: Math.round(self.boss.hp), max: self.boss.maxHp, alive: self.boss.alive, x: +self.boss.x.toFixed(2) } : null,
          hero: {
            x: +self.hero.x.toFixed(2), y: +self.hero.y.toFixed(2),
            onGround: self.hero.onGround, state: self.hero.state,
            facing: self.hero.facing, hp: Math.round(self.hero.hp), mp: Math.round(self.hero.mp),
            level: self.hero.level, exp: self.hero.exp, combo: self.hero.comboIndex,
            streak: self.hero.comboStreak, dashing: self.hero.state === 'dash',
            cdWhirl: +self.hero.cd.whirl.toFixed(2), cdWave: +self.hero.cd.wave.toFixed(2),
            stT: +self.hero.stateT.toFixed(3), cIdx: self.hero.comboIndex, aDone: self.hero.attackDone,
            ticks: self._attackTicks || 0, pressed: JSON.stringify(self.input.pressed),
          },
          monsters: self.monsters.map((m) => ({ type: m.type, hp: Math.round(m.hp), x: +m.x.toFixed(2), state: m.state })),
          errors: self.errors.length,
          hud: {
            hp: (document.querySelector('#txt-hp') || {}).textContent,
            lv: (document.querySelector('#hero-lv') || {}).textContent,
            skill1: (document.querySelector('#sk-whirl .nm') || {}).textContent,
            skill2: (document.querySelector('#sk-wave .nm') || {}).textContent,
            toast: (document.getElementById('toast') || {}).textContent,
          },
        }),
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
