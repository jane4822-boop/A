/**
 * hero.js — the clay swordsman. Model, procedural animation and the combat
 * state machine (3-hit combo, dash i-frames, whirlwind, shockwave).
 */
import * as THREE from 'three';
import { PALETTE, blob, ball, part, clayMaterial, capsule, cylinder, torus, glowMaterial, shadowDisc } from './clay.js';
import { TUNE, STAGE } from './config.js';

const H = TUNE.hero;
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

const MAT = {
  skin: clayMaterial(PALETTE.skin, { rough: 0.66, emissive: 0.16 }),
  skinDark: clayMaterial(PALETTE.skinDark, { rough: 0.7, emissive: 0.12 }),
  hair: clayMaterial(PALETTE.hair, { rough: 0.72, emissive: 0.08 }),
  cloth: clayMaterial(PALETTE.cloth, { rough: 0.72, emissive: 0.12 }),
  clothDark: clayMaterial(PALETTE.clothDark, { rough: 0.74, emissive: 0.1 }),
  scarf: clayMaterial(PALETTE.scarf, { rough: 0.7, emissive: 0.14 }),
  metal: clayMaterial(PALETTE.metal, { rough: 0.42, emissive: 0.06, metal: 0.35 }),
  gold: clayMaterial(PALETTE.gold, { rough: 0.45, emissive: 0.2, metal: 0.25 }),
  boot: clayMaterial(0x53463f, { rough: 0.8, emissive: 0.06 }),
  white: clayMaterial(0xffffff, { rough: 0.5, emissive: 0.25, unique: true }),
  pupil: clayMaterial(0x2b2b3a, { rough: 0.45, emissive: 0.05, unique: true }),
};

export class Hero {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'hero';
    this.model = new THREE.Group();
    this.group.add(this.model);

    this.x = -16.5;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.onGround = true;
    this.groundY = 0;

    this.maxHp = H.hp;
    this.hp = H.hp;
    this.maxMp = H.mp;
    this.mp = H.mp;
    this.level = 1;
    this.exp = 0;
    this.expNext = TUNE.exp.base;

    this.state = 'idle';
    this.stateT = 0;
    this.comboIndex = 0;
    this.comboQueued = false;
    this.comboTimer = 0;
    this.attackDone = false;
    this.hits = [];
    this.whirlT = 0;
    this.whirlTick = 0;
    this.waveT = 0;
    this.waveFired = false;
    this.dashT = 0;
    this.dashCd = 0;
    this.invulnT = 0;
    this.hurtFlash = 0;
    this.cd = { whirl: 0, wave: 0 };
    this.autoTimer = 0;
    this.stats = { kills: 0, drops: 0, hits: 0, maxCombo: 0 };
    this.comboStreak = 0;
    this.comboStreakT = 0;

    this._build();
    this._t = 0;
    this._place();
  }

  /* ─────────────────────────── model ─────────────────────────── */
  _build() {
    const m = this.model;
    // pivot hierarchy
    this.hips = new THREE.Group();
    this.hips.position.y = 0.72;
    m.add(this.hips);

    this.torso = new THREE.Group();
    this.torso.position.y = 0.34;
    this.hips.add(this.torso);

    // legs
    this.legL = new THREE.Group();
    this.legL.position.set(0, 0, 0.15);
    this.hips.add(this.legL);
    this.legR = new THREE.Group();
    this.legR.position.set(0, 0, -0.15);
    this.hips.add(this.legR);
    for (const [leg, side] of [[this.legL, 1], [this.legR, -1]]) {
      leg.add(part(capsule(0.145, 0.34, { lump: 0.01 }), MAT.clothDark, { pos: [0, -0.2, 0] }));
      leg.add(part(ball(0.16, { squash: 0.8 }), MAT.boot, { pos: [0.03 * side, -0.46, 0.04] }));
    }

    // body
    this.torso.add(part(blob(0.36, 0.44, 0.3, { p: 3.0, lump: 0.03, seed: 1.3, uSeg: 18, vSeg: 12 }), MAT.cloth, { pos: [0, 0.12, 0] }));
    this.torso.add(part(blob(0.36, 0.14, 0.3, { p: 4.0, lump: 0.02, seed: 2.1, uSeg: 14, vSeg: 8 }), MAT.gold, { pos: [0, -0.16, 0] }));
    // scarf
    this.scarf = part(blob(0.3, 0.1, 0.26, { p: 3.0, lump: 0.02, seed: 3.2, uSeg: 14, vSeg: 8 }), MAT.scarf, { pos: [0, 0.44, 0] });
    this.torso.add(this.scarf);
    this.capeA = part(blob(0.2, 0.42, 0.05, { p: 3.2, lump: 0.02, seed: 4.4, uSeg: 10, vSeg: 8 }), MAT.scarf,
      { pos: [-0.16, 0.1, -0.24], rot: [0, 0, 0.12] });
    this.torso.add(this.capeA);

    // head
    this.head = new THREE.Group();
    this.head.position.y = 0.66;
    this.head.rotation.y = -0.34;
    this.torso.add(this.head);
    this.head.add(part(ball(0.365, { squash: 0.98, lump: 0.025, seed: 5.1 }), MAT.skin, { pos: [0, 0.04, 0] }));
    // hair cap + tuft
    const hairCap = new THREE.SphereGeometry(0.375, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6);
    this.head.add(part(hairCap, MAT.hair, { pos: [0, 0.09, 0], rot: [-0.12, 0, 0] }));
    this.head.add(part(blob(0.2, 0.14, 0.16, { p: 2.4, lump: 0.05, seed: 6.2, uSeg: 10, vSeg: 8 }), MAT.hair,
      { pos: [-0.09, 0.36, 0.06], rot: [0, 0, -0.5] }));
    // eyes (big chibi eyes, facing +x)
    for (const [z, s] of [[0.19, 1], [-0.19, 1]]) {
      const eye = part(ball(0.1, { lump: 0 }), MAT.white, { pos: [0.285, 0.05, z] });
      eye.scale.set(0.6, 1, 1);
      this.head.add(eye);
      const pu = part(ball(0.055, { lump: 0 }), MAT.pupil, { pos: [0.34, 0.04, z * 1.04] });
      pu.scale.set(0.5, 1, 1);
      this.head.add(pu);
    }
    // cheek blush
    this.head.add(part(ball(0.07, { lump: 0 }), clayMaterial(0xf29a8f, { rough: 0.8, emissive: 0.2 }), { pos: [0.27, -0.13, 0.24] }));

    // arms
    this.armR = new THREE.Group();
    this.armR.position.set(0.02, 0.3, 0.32);
    this.torso.add(this.armR);
    this.armR.add(part(capsule(0.115, 0.26, { lump: 0.01 }), MAT.cloth, { pos: [0, -0.14, 0] }));
    this.armR.add(part(ball(0.125, { lump: 0.01 }), MAT.skinDark, { pos: [0, -0.34, 0] }));
    this.armL = new THREE.Group();
    this.armL.position.set(0.02, 0.3, -0.28);
    this.torso.add(this.armL);
    this.armL.add(part(capsule(0.115, 0.26, { lump: 0.01 }), MAT.cloth, { pos: [0, -0.14, 0] }));
    this.armL.add(part(ball(0.125, { lump: 0.01 }), MAT.skinDark, { pos: [0, -0.34, 0] }));
    // left hand shield-ish bracer
    this.armL.add(part(blob(0.16, 0.2, 0.1, { p: 3.4, lump: 0.02, seed: 8.1, uSeg: 10, vSeg: 8 }), MAT.gold, { pos: [0.05, -0.34, 0.08] }));

    // sword (child of right arm, blade along +y)
    this.sword = new THREE.Group();
    this.sword.position.set(0.04, -0.34, 0.16);
    this.sword.rotation.z = -1.16;
    this.armR.add(this.sword);
    this.sword.add(part(cylinder(0.045, 0.05, 0.26, { seg: 8 }), MAT.boot, { pos: [0, -0.06, 0] }));
    this.sword.add(part(blob(0.16, 0.045, 0.06, { p: 4.0, lump: 0, uSeg: 10, vSeg: 6 }), MAT.gold, { pos: [0, 0.1, 0] }));
    const blade = new THREE.BoxGeometry(0.085, 0.98, 0.042, 1, 4, 1);
    const bpos = blade.attributes.position;
    for (let i = 0; i < bpos.count; i++) {
      const y = bpos.getY(i);
      const k = 1 - Math.max(0, (y - 0.2) / 0.58) * 0.55;
      bpos.setX(i, bpos.getX(i) * k);
    }
    blade.computeVertexNormals();
    this.sword.add(part(blade, MAT.metal, { pos: [0, 0.6, 0] }));
    this.sword.add(part(ball(0.06, { lump: 0 }), MAT.gold, { pos: [0, -0.2, 0] }));
    // magic rune on the blade
    this.rune = part(part_ring(0.09), glowMaterial(PALETTE.magic, 0.75), { pos: [0, 0.56, 0.035], cast: false });
    this.sword.add(this.rune);

    // contact shadow
    this.shadow = shadowDisc(0.55, 0.26);
    this.group.add(this.shadow);

    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.shadow.castShadow = false;
    this.shadow.receiveShadow = false;
  }

  /* ─ helpers ─ */
  get pos() { return new THREE.Vector3(this.x, this.y + 1.1, 0); }
  get alive() { return this.hp > 0; }
  get centerY() { return this.y + 1.1; }

  reset(x = -16.5) {
    this.x = x; this.y = 0; this.vx = 0; this.vy = 0;
    this.maxHp = H.hp; this.maxMp = H.mp;
    this.hp = this.maxHp; this.mp = this.maxMp;
    this.level = 1; this.exp = 0; this.expNext = TUNE.exp.base;
    this.state = 'idle'; this.stateT = 0; this.invulnT = 0;
    this.cd.whirl = 0; this.cd.wave = 0;
    this.facing = 1;
    this.stats = { kills: 0, drops: 0, hits: 0, maxCombo: 0 };
    this.comboStreak = 0;
    this._place();
  }

  _place() {
    this.group.position.set(this.x, this.y, 0);
    this.group.rotation.y = this.facing > 0 ? 0 : Math.PI;
  }

  /** Emit a hitbox for the combat resolver. */
  _emit(dmgMul, kind, reach = 1, h = 1, knock = 0, heavy = false, centered = false) {
    this.hits.push({
      x: this.x + (centered ? 0 : this.facing * (reach * 0.5 + 0.25)),
      y: this.y + 1.05,
      w: centered ? reach * 2 : reach,
      h,
      dmg: dmgMul,
      knock,
      kind,
      heavy,
    });
  }

  consumeHits() {
    const h = this.hits;
    this.hits = [];
    return h;
  }

  /* ─────────────────────────── update ─────────────────────────── */
  update(dt, input, game) {
    this._t += dt;
    this.stateT += dt;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4);
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.cd.whirl = Math.max(0, this.cd.whirl - dt);
    this.cd.wave = Math.max(0, this.cd.wave - dt);
    this.comboStreakT = Math.max(0, this.comboStreakT - dt);
    if (this.comboStreakT <= 0) this.comboStreak = 0;

    if (this.hp > 0) {
      this.mp = Math.min(this.maxMp, this.mp + H.mpRegen * dt * (this.state === 'idle' ? 1.35 : 1));
    }

    const locked = this.state === 'attack' || this.state === 'whirl' || this.state === 'wave' || this.state === 'hurt' || this.state === 'dead';
    const inControl = !locked && this.hp > 0;
    this._attackEdge = !!input.attackPressed;

    // ── movement ──────────────────────────────────────────────
    let mx = 0;
    if (inControl) {
      if (input.left) mx -= 1;
      if (input.right) mx += 1;
    }

    if (this.state === 'dash') {
      this.dashT -= dt;
      this.vx = this.facing * H.dashSpeed * (0.55 + 0.45 * clamp01(this.dashT / H.dashTime));
      this.vy = Math.max(this.vy, -2);
      if (this.dashT <= 0) this.state = 'idle';
    } else if (inControl) {
      const target = mx * H.speed;
      const a = (this.onGround ? H.accel : H.airAccel) * dt;
      if (mx !== 0) {
        this.vx += Math.sign(target - this.vx) * Math.min(Math.abs(target - this.vx), a);
        this.facing = mx;
      } else if (this.onGround) {
        this.vx += Math.sign(-this.vx) * Math.min(Math.abs(this.vx), H.friction * dt);
      }
    } else if (this.state !== 'hurt') {
      // attack drift
      this.vx *= this.onGround ? 1 - 7 * dt : 1 - 1.5 * dt;
    } else {
      this.vx *= 1 - 6 * dt;
    }

    // ── jump / gravity ────────────────────────────────────────
    if (inControl && input.jumpPressed && this.onGround) {
      this.vy = H.jumpSpeed;
      this.onGround = false;
      this.state = 'jump';
      this.stateT = 0;
      game.onJump();
    }
    if (inControl && input.dashPressed && this.dashCd <= 0) {
      this.state = 'dash';
      this.dashT = H.dashTime;
      this.dashCd = H.dashCooldown;
      this.invulnT = Math.max(this.invulnT, H.dashTime + 0.1);
      this.stateT = 0;
      game.onDash();
    }

    this.vy -= H.gravity * dt;
    if (this.vy < -H.maxFall) this.vy = -H.maxFall;

    this.x += this.vx * dt;
    const prevY = this.y;
    this.y += this.vy * dt;

    // ── platforms & ground ────────────────────────────────────
    this.groundY = 0;
    if (this.vy <= 0) {
      for (const p of STAGE.platforms) {
        const top = p.y;
        const halfW = p.w / 2;
        if (this.x > p.x - halfW && this.x < p.x + halfW && prevY >= top - 0.02 && this.y <= top) {
          this.groundY = top;
          break;
        }
      }
    }
    const wasAir = !this.onGround;
    if (this.y <= this.groundY) {
      this.y = this.groundY;
      this.onGround = true;
      if (wasAir) {
        this.vy = 0;
        if (this.state === 'jump') { this.state = 'idle'; this.stateT = 0; }
        game.onLand();
      } else this.vy = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
      if (this.state === 'idle' && this.vy < -1) { this.state = 'fall'; this.stateT = 0; }
    }

    // stage bounds
    const b = STAGE;
    if (this.x < b.minX + 0.6) { this.x = b.minX + 0.6; this.vx = Math.max(0, this.vx); }
    if (this.x > b.maxX - 0.6) { this.x = b.maxX - 0.6; this.vx = Math.min(0, this.vx); }

    // ── attacks ──────────────────────────────────────────────
    if (input.attackPressed && this.state === 'attack') this.comboQueued = true;
    if (inControl && input.attackPressed) this._startAttack(0);
    if (inControl && input.skill1Pressed) this._startWhirl();
    if (inControl && input.skill2Pressed) this._startWave();

    if (this.state === 'attack') this._tickAttack(dt, game);
    if (this.state === 'whirl') this._tickWhirl(dt, game);
    if (this.state === 'wave') this._tickWave(dt, game);
    if (this.state === 'hurt' && this.stateT > 0.34) { this.state = 'idle'; this.stateT = 0; }

    this._animate(dt, game);
    this._place();

    const sh = Math.max(0, 1 - (this.y - this.groundY) / 3.2);
    this.shadow.position.set(this.x, this.groundY + 0.02, 0.05);
    this.shadow.scale.setScalar(0.7 + sh * 0.4);
    this.shadow.material.opacity = 0.28 * sh;

    // sword rune glow pulses with MP
    this.rune.material.opacity = 0.45 + Math.sin(this._t * 3) * 0.18 + (this.mp / this.maxMp) * 0.2;
  }

  _startAttack(forced) {
    const idx = forced ?? (this.state === 'attack' ? Math.min(2, this.comboIndex + 1) : 0);
    this.comboIndex = idx;
    this.state = 'attack';
    this.stateT = 0;
    this.attackDone = false;
    this.comboQueued = false;
    this._swingStage = 0;
  }

  _tickAttack(dt, game) {
    this.game._attackTicks = (this.game._attackTicks || 0) + 1;
    const c = H.combo[this.comboIndex];
    const t = this.stateT;
    const total = c.windup + c.active + c.recover;
    // active window: emit once
    if (!this.attackDone && t >= c.windup) {
      this.attackDone = true;
      this._emit(c.dmg, 'slash' + (this.comboIndex + 1), c.reach, c.h, c.knock, this.comboIndex === 2);
      game.onSlash(this, this.comboIndex);
    }
    // chaining: input during active/recover starts the next hit
    if (this.comboIndex < 2 && (this.comboQueued || this._attackEdge) && t > c.windup + c.active * 0.35) {
      this._startAttack(this.comboIndex + 1);
      return;
    }
    if (t >= total) {
      if (this.comboIndex >= 2) this.state = 'idle';
      else this.state = 'idle';
      this.stateT = 0;
    }
  }

  _startWhirl() {
    const s = H.skills.whirl;
    if (this.cd.whirl > 0 || this.mp < s.mp) { this.game.onSkillBlocked('whirl'); return; }
    this.mp -= s.mp;
    this.cd.whirl = s.cd;
    this.state = 'whirl';
    this.stateT = 0;
    this.whirlT = 0;
    this.whirlTick = 0;
    this.invulnT = Math.max(this.invulnT, 0.35);
    this.game.onSkillStart('whirl', this);
  }

  _tickWhirl(dt, game) {
    const s = H.skills.whirl;
    this.vx *= 1 - 4 * dt;
    this.whirlT += dt;
    this.whirlTick -= dt;
    if (this.whirlTick <= 0) {
      this.whirlTick = s.tick;
      this._emit(s.dmg, 'whirl', s.radius, 2.2, 1.6, false, true);
      game.onWhirlTick(this);
    }
    if (this.whirlT >= s.time) { this.state = 'idle'; this.stateT = 0; }
  }

  _startWave() {
    const s = H.skills.wave;
    if (this.cd.wave > 0 || this.mp < s.mp) { this.game.onSkillBlocked('wave'); return; }
    this.mp -= s.mp;
    this.cd.wave = s.cd;
    this.state = 'wave';
    this.stateT = 0;
    this.waveFired = false;
    this.game.onSkillStart('wave', this);
  }

  _tickWave(dt, game) {
    const s = H.skills.wave;
    this.vx *= 1 - 9 * dt;
    if (!this.waveFired && this.stateT > 0.32) {
      this.waveFired = true;
      game.spawnShockwave(this);
      this._emit(s.dmg, 'shock', 2.4, 2.0, 8.5, true);
    }
    if (this.stateT >= s.time) { this.state = 'idle'; this.stateT = 0; }
  }

  /* ───────────────────────── animation ───────────────────────── */
  _animate(dt, game) {
    let legF = 0, armF = -0.34, armB = 0.12, lean = 0, bob = 0, headTilt = 0, spin = 0;
    const sp = Math.abs(this.vx);

    if (this.state === 'dash') {
      lean = 0.5; armF = -0.95; armB = 0.85; legF = -0.45; bob = -0.05;
    } else if (this.state === 'jump' || this.state === 'fall' || !this.onGround) {
      const rising = this.vy > 0;
      lean = rising ? 0.14 : -0.08;
      legF = rising ? 0.75 : -0.35;
      armF = rising ? -1.7 : -0.9;
      armB = rising ? -1.1 : -0.5;
    } else if (this.state === 'attack') {
      const c = H.combo[this.comboIndex];
      const t = this.stateT;
      const wind = clamp01(t / c.windup);
      const act = clamp01((t - c.windup) / c.active);
      const rec = clamp01((t - c.windup - c.active) / c.recover);
      if (this.comboIndex === 0) {
        armF = t < c.windup ? -0.34 + 2.5 * ease(wind) : 2.16 - 2.9 * ease(act) + 0.25 * rec;
        lean = 0.06 + 0.3 * ease(act) - 0.1 * rec;
        armB = 0.2 - 0.5 * ease(act);
        legF = 0.25 * ease(act);
        headTilt = -0.12 * ease(act);
      } else if (this.comboIndex === 1) {
        armF = t < c.windup ? 1.2 - 1.7 * ease(wind) : -0.5 + 2.5 * ease(act) - 0.2 * rec;
        lean = -0.1 + 0.2 * ease(act);
        armB = 0.35 - 0.4 * ease(act);
        legF = -0.2 * ease(act);
      } else {
        const hop = t < c.windup ? -0.04 - 0.12 * ease(wind) : -0.16 + 0.16 * ease(act);
        bob = hop;
        armF = t < c.windup ? -0.34 + 3.3 * ease(wind) : 2.96 - 3.9 * ease(act) + 0.2 * rec;
        lean = 0.02 + 0.36 * ease(act);
        armB = -0.9 * ease(wind) + 0.7 * ease(act);
        legF = 0.35 * ease(act);
        headTilt = 0.1 * ease(act);
      }
    } else if (this.state === 'whirl') {
      armF = 1.62; armB = -1.55;
      lean = 0.03;
      bob = Math.sin(this.whirlT * 22) * 0.03;
      spin = this.whirlT * 24;
    } else if (this.state === 'wave') {
      const t = this.stateT;
      armF = t < 0.2 ? -0.34 + 3.2 * ease(t / 0.2) : 2.86 - 3.7 * ease(clamp01((t - 0.2) / 0.14));
      armB = t < 0.2 ? 0.12 + 2.6 * ease(t / 0.2) : 2.72 - 3.3 * ease(clamp01((t - 0.2) / 0.14));
      lean = t < 0.26 ? -0.18 : 0.38;
      bob = t < 0.26 ? 0.1 : -0.08;
    } else if (this.state === 'hurt') {
      lean = -0.42; armF = 0.9; armB = 1.0; legF = -0.4;
    } else if (this.state === 'dead') {
      lean = -1.15; armF = 1.1; armB = 1.2; bob = -0.3;
    } else if (sp > 0.4) {
      const ph = this._t * 12.5;
      legF = Math.sin(ph) * 0.72;
      armB = -Math.sin(ph) * 0.55;
      armF = -0.34 + Math.sin(ph) * 0.4;
      lean = 0.14 + Math.min(0.1, sp * 0.02);
      bob = Math.abs(Math.sin(ph)) * 0.06;
    } else {
      const ph = this._t * 2.2;
      bob = Math.sin(ph) * 0.025;
      armB = 0.12 + Math.sin(ph) * 0.06;
      armF = -0.34 + Math.sin(ph + 0.6) * 0.06;
      headTilt = Math.sin(ph * 0.7) * 0.03;
    }

    const lerp = (cur, tgt, s) => cur + (tgt - cur) * Math.min(1, s * dt);
    const spd = (this.state === 'attack' || this.state === 'wave') ? 40 : 24;
    this.legL.rotation.z = lerp(this.legL.rotation.z, legF, spd);
    this.legR.rotation.z = lerp(this.legR.rotation.z, -legF, spd);
    this.armL.rotation.z = lerp(this.armL.rotation.z, armB, spd);
    this.armR.rotation.z = lerp(this.armR.rotation.z, armF, spd);
    this.legL.rotation.x = 0;
    this.armR.rotation.x = 0.12;
    this.armL.rotation.x = -0.12;
    this.hips.position.y = 0.72 + bob;
    this.torso.rotation.z = lerp(this.torso.rotation.z, -lean * 0.55, 20);
    this.torso.rotation.x = lerp(this.torso.rotation.x, -0.05, 8);
    this.head.rotation.z = lerp(this.head.rotation.z, lean * 0.4 + headTilt, 18);
    this.head.rotation.y = lerp(this.head.rotation.y, this.state === 'attack' ? -0.16 : -0.34, 10);
    const flap = Math.sin(this._t * 6) * 0.08 + sp * 0.05 + (this.onGround ? 0 : 0.25);
    this.capeA.rotation.z = lerp(this.capeA.rotation.z, 0.12 + flap, 10);
    this.scarf.rotation.z = lerp(this.scarf.rotation.z, -0.1 - flap * 0.5, 10);

    this.model.rotation.y = this.state === 'whirl' ? spin : lerp(this.model.rotation.y, 0, 18);

    const flash = this.hurtFlash > 0 ? 0.5 + 0.5 * Math.sin(this._t * 40) : 0;
    MAT.skin.emissive.setHex(PALETTE.skin).multiplyScalar(0.16 + flash * 0.8);
    MAT.cloth.emissive.setHex(PALETTE.cloth).multiplyScalar(0.12 + flash * 0.9);
  }

  /* ───────────────────────── damage / exp ───────────────────────── */
  takeDamage(amount, fromX) {
    if (this.invulnT > 0 || this.hp <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnT = H.invuln;
    this.hurtFlash = 1;
    this.state = 'hurt';
    this.stateT = 0;
    this.vx = Math.sign(this.x - fromX || 1) * 6.5;
    this.vy = 5.2;
    this.onGround = false;
    if (this.hp <= 0) this.state = 'dead';
    return true;
  }

  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }

  gainExp(n) {
    this.exp += n;
    let levelUp = 0;
    while (this.exp >= this.expNext && this.level < 100) {
      this.exp -= this.expNext;
      this.level++;
      this.expNext = Math.round(TUNE.exp.base * Math.pow(TUNE.exp.growth, this.level - 1));
      this.maxHp += 12;
      this.maxMp += 4;
      this.hp = this.maxHp;
      this.mp = this.maxMp;
      levelUp++;
    }
    return levelUp;
  }
}

function part_ring(r) {
  return new THREE.RingGeometry(r * 0.6, r, 14);
}
