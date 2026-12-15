/**
 * hero.js — the clay adventurer. One rig, five jobs (§6-1).
 *
 * The rig is the M1 swordsman silhouette; each job swaps the weapon model and
 * the cloth trim, and the skill list comes from the job's advancement rank.
 * Combat stays data-driven: every skill is `{kind, mul, mp, cd}` from
 * config.SKILLS and the hero implements the kind once.
 *
 *   kinds: spin · wave · slash · projectile · rain · nova · heal · buff ·
 *          hymn · blink · guard
 */
import * as THREE from 'three';
import { PALETTE, blob, ball, part, clayMaterial, capsule, cylinder, torus, glowMaterial, shadowDisc } from './clay.js';
import { TUNE, JOBS, SKILLS } from './config.js';

const H = TUNE.hero;
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

const MAT = {
  skin: clayMaterial(PALETTE.skin, { rough: 0.66, emissive: 0.16 }),
  skinDark: clayMaterial(PALETTE.skinDark, { rough: 0.7, emissive: 0.12 }),
  hair: clayMaterial(PALETTE.hair, { rough: 0.72, emissive: 0.08 }),
  cloth: clayMaterial(PALETTE.cloth, { rough: 0.72, emissive: 0.12, unique: true }),
  clothDark: clayMaterial(PALETTE.clothDark, { rough: 0.74, emissive: 0.1, unique: true }),
  scarf: clayMaterial(PALETTE.scarf, { rough: 0.7, emissive: 0.14, unique: true }),
  metal: clayMaterial(PALETTE.metal, { rough: 0.42, emissive: 0.06, metal: 0.35 }),
  gold: clayMaterial(PALETTE.gold, { rough: 0.45, emissive: 0.2, metal: 0.25 }),
  boot: clayMaterial(0x53463f, { rough: 0.8, emissive: 0.06 }),
  wood: clayMaterial(PALETTE.wood, { rough: 0.78, emissive: 0.08 }),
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

    this.x = -18;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.onGround = true;
    this.groundY = 0;

    this.maxHp = 120;
    this.hp = 120;
    this.maxMp = 100;
    this.mp = 100;
    this.level = 1;

    this.state = 'idle';
    this.stateT = 0;
    this.comboIndex = 0;
    this.comboQueued = false;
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
    this.shotCd = 0;
    this.guardT = 0;
    this.buff = { atkMul: 1, speedMul: 1, t: 0 };
    this.cdMap = {};
    this.activeSkill = null;
    this.skillTick = 0;
    this.skillTicks = 0;
    this.skillTarget = null;
    this.stats = { kills: 0, hits: 0, maxCombo: 0 };
    this.comboStreak = 0;
    this.comboStreakT = 0;
    this.jobId = 'tideblade';
    this.rank = 1;

    this._build();
    this._t = 0;
    this.applyJob('tideblade', 1);
    this.resetVitals();
    this._place();
  }

  /* ─────────────────────────── model ─────────────────────────── */
  _build() {
    const m = this.model;
    this.hips = new THREE.Group();
    this.hips.position.y = 0.72;
    m.add(this.hips);

    this.torso = new THREE.Group();
    this.torso.position.y = 0.34;
    this.hips.add(this.torso);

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

    this.torso.add(part(blob(0.36, 0.44, 0.3, { p: 3.0, lump: 0.03, seed: 1.3, uSeg: 18, vSeg: 12 }), MAT.cloth, { pos: [0, 0.12, 0] }));
    this.torso.add(part(blob(0.36, 0.14, 0.3, { p: 4.0, lump: 0.02, seed: 2.1, uSeg: 14, vSeg: 8 }), MAT.gold, { pos: [0, -0.16, 0] }));
    this.scarf = part(blob(0.3, 0.1, 0.26, { p: 3.0, lump: 0.02, seed: 3.2, uSeg: 14, vSeg: 8 }), MAT.scarf, { pos: [0, 0.44, 0] });
    this.torso.add(this.scarf);
    this.capeA = part(blob(0.2, 0.42, 0.05, { p: 3.2, lump: 0.02, seed: 4.4, uSeg: 10, vSeg: 8 }), MAT.scarf,
      { pos: [-0.16, 0.1, -0.24], rot: [0, 0, 0.12] });
    this.torso.add(this.capeA);

    this.head = new THREE.Group();
    this.head.position.y = 0.66;
    this.head.rotation.y = -0.34;
    this.torso.add(this.head);
    this.head.add(part(ball(0.365, { squash: 0.98, lump: 0.025, seed: 5.1 }), MAT.skin, { pos: [0, 0.04, 0] }));
    const hairCap = new THREE.SphereGeometry(0.375, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6);
    this.head.add(part(hairCap, MAT.hair, { pos: [0, 0.09, 0], rot: [-0.12, 0, 0] }));
    this.head.add(part(blob(0.2, 0.14, 0.16, { p: 2.4, lump: 0.05, seed: 6.2, uSeg: 10, vSeg: 8 }), MAT.hair,
      { pos: [-0.09, 0.36, 0.06], rot: [0, 0, -0.5] }));
    for (const z of [0.19, -0.19]) {
      const eye = part(ball(0.1, { lump: 0 }), MAT.white, { pos: [0.285, 0.05, z] });
      eye.scale.set(0.6, 1, 1);
      this.head.add(eye);
      const pu = part(ball(0.055, { lump: 0 }), MAT.pupil, { pos: [0.34, 0.04, z * 1.04] });
      pu.scale.set(0.5, 1, 1);
      this.head.add(pu);
    }
    this.head.add(part(ball(0.07, { lump: 0 }), clayMaterial(0xf29a8f, { rough: 0.8, emissive: 0.2 }), { pos: [0.27, -0.13, 0.24] }));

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
    this.armL.add(part(blob(0.16, 0.2, 0.1, { p: 3.4, lump: 0.02, seed: 8.1, uSeg: 10, vSeg: 8 }), MAT.gold, { pos: [0.05, -0.34, 0.08] }));

    // ── weapons: one group each, toggled per job ──
    this.runes = [];
    this.weapons = {};
    this.weapons.sword = this._buildSword();
    this.weapons.bow = this._buildBow();
    this.weapons.staff = this._buildStaff();
    this.weapons.mace = this._buildMace();
    this.weapons.dagger = this._buildDagger();
    for (const g of Object.values(this.weapons)) {
      g.visible = false;
      this.armR.add(g);
    }

    this.shadow = shadowDisc(0.55, 0.26);
    this.group.add(this.shadow);

    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.shadow.castShadow = false;
    this.shadow.receiveShadow = false;
  }

  _wpRoot(rotZ) {
    const g = new THREE.Group();
    g.position.set(0.04, -0.34, 0.16);
    g.rotation.z = rotZ;
    return g;
  }

  _buildSword() {
    const g = this._wpRoot(-1.16);
    g.add(part(cylinder(0.045, 0.05, 0.26, { seg: 8 }), MAT.boot, { pos: [0, -0.06, 0] }));
    g.add(part(blob(0.16, 0.045, 0.06, { p: 4.0, lump: 0, uSeg: 10, vSeg: 6 }), MAT.gold, { pos: [0, 0.1, 0] }));
    const blade = new THREE.BoxGeometry(0.085, 0.98, 0.042, 1, 4, 1);
    const bpos = blade.attributes.position;
    for (let i = 0; i < bpos.count; i++) {
      const y = bpos.getY(i);
      const k = 1 - Math.max(0, (y - 0.2) / 0.58) * 0.55;
      bpos.setX(i, bpos.getX(i) * k);
    }
    blade.computeVertexNormals();
    g.add(part(blade, MAT.metal, { pos: [0, 0.6, 0] }));
    g.add(part(ball(0.06, { lump: 0 }), MAT.gold, { pos: [0, -0.2, 0] }));
    const rune = part(new THREE.RingGeometry(0.054, 0.09, 14), glowMaterial(PALETTE.magic, 0.75), { pos: [0, 0.56, 0.035], cast: false });
    g.add(rune);
    this.runes.push(rune);
    return g;
  }

  _buildBow() {
    const g = this._wpRoot(-1.5);
    const curve = new THREE.TorusGeometry(0.44, 0.03, 6, 26, Math.PI * 1.15);
    const bow = part(curve, MAT.wood, { pos: [0, 0.34, 0], rot: [0, 0, -0.55] });
    g.add(bow);
    g.add(part(cylinder(0.024, 0.024, 0.55, { seg: 6 }), MAT.gold, { pos: [0, 0.34, 0.0], rot: [0, 0, -0.55] }));
    for (const y of [0.02, 0.66]) {
      g.add(part(ball(0.035, { lump: 0 }), MAT.gold, { pos: [0.12, y, 0] }));
    }
    const rune = part(new THREE.RingGeometry(0.04, 0.07, 12), glowMaterial(0xfff0b0, 0.8), { pos: [0.02, 0.34, 0.04], cast: false });
    g.add(rune);
    this.runes.push(rune);
    return g;
  }

  _buildStaff() {
    const g = this._wpRoot(-0.2);
    g.add(part(cylinder(0.032, 0.04, 1.15, { seg: 8 }), MAT.wood, { pos: [0, 0.28, 0] }));
    g.add(part(ball(0.11, { lump: 0.02 }), clayMaterial(0xbfe8ff, { rough: 0.4, emissive: 0.5 }), { pos: [0, 0.9, 0] }));
    const halo = part(torus(0.15, 0.022, { tSeg: 5, rSeg: 18 }), MAT.gold, { pos: [0, 0.9, 0], rot: [Math.PI / 2.2, 0, 0] });
    g.add(halo);
    const rune = part(ball(0.06, { lump: 0 }), glowMaterial(0x8fe3ff, 0.95), { pos: [0, 0.9, 0.05], cast: false });
    g.add(rune);
    this.runes.push(rune);
    return g;
  }

  _buildMace() {
    const g = this._wpRoot(-0.35);
    g.add(part(cylinder(0.03, 0.036, 1.0, { seg: 8 }), MAT.wood, { pos: [0, 0.24, 0] }));
    g.add(part(torus(0.13, 0.03, { tSeg: 5, rSeg: 16 }), MAT.gold, { pos: [0, 0.78, 0], rot: [Math.PI / 2, 0, 0] }));
    const lantern = part(blob(0.13, 0.16, 0.13, { p: 3.0, lump: 0.02, uSeg: 12, vSeg: 8 }), clayMaterial(0xfff3c8, { rough: 0.5, emissive: 0.4 }), { pos: [0, 0.98, 0] });
    g.add(lantern);
    const rune = part(ball(0.085, { lump: 0 }), glowMaterial(0xffe9a8, 0.95), { pos: [0, 0.98, 0.03], cast: false });
    g.add(rune);
    this.runes.push(rune);
    return g;
  }

  _buildDagger() {
    const g = this._wpRoot(-1.35);
    g.add(part(cylinder(0.032, 0.038, 0.14, { seg: 8 }), MAT.boot, { pos: [0, 0.0, 0] }));
    g.add(part(blob(0.1, 0.03, 0.045, { p: 4.0, lump: 0, uSeg: 8, vSeg: 6 }), MAT.gold, { pos: [0, 0.09, 0] }));
    const blade = new THREE.BoxGeometry(0.07, 0.42, 0.03, 1, 3, 1);
    const bpos = blade.attributes.position;
    for (let i = 0; i < bpos.count; i++) {
      const y = bpos.getY(i);
      const k = 1 - Math.max(0, (y + 0.1) / 0.32) * 0.6;
      bpos.setX(i, bpos.getX(i) * k);
    }
    blade.computeVertexNormals();
    g.add(part(blade, MAT.metal, { pos: [0, 0.32, 0] }));
    g.add(part(ball(0.05, { lump: 0 }), MAT.gold, { pos: [0, -0.1, 0] }));
    const rune = part(new THREE.RingGeometry(0.03, 0.055, 12), glowMaterial(0xc9b4ff, 0.8), { pos: [0, 0.3, 0.03], cast: false });
    g.add(rune);
    this.runes.push(rune);
    return g;
  }

  /* ─────────────────────────── job / stats ─────────────────────────── */
  applyJob(jobId, rank) {
    const def = JOBS[jobId] || JOBS.tideblade;
    this.jobId = def.id;
    this.rank = Math.max(1, Math.min(4, rank || 1));
    for (const [key, g] of Object.entries(this.weapons)) g.visible = key === def.weapon;
    if (def.weapon === 'bow' || def.weapon === 'staff') this.armR.rotation.x = -0.35;
    MAT.cloth.color.setHex(def.cloth);
    MAT.cloth.emissive.setHex(def.cloth).multiplyScalar(0.12);
    MAT.clothDark.color.setHex(def.cloth).multiplyScalar(0.72);
    MAT.clothDark.emissive.setHex(def.cloth).multiplyScalar(0.08);
    MAT.scarf.color.setHex(def.trim);
    MAT.scarf.emissive.setHex(def.trim).multiplyScalar(0.14);
    this.resetVitals();
    return this;
  }

  resetVitals() {
    const p = this.game.profile;
    this.level = p ? p.level : 1;
    this.maxHp = p ? p.maxHp() : 120;
    this.maxMp = p ? p.maxMp() : 100;
    this.hp = this.maxHp;
    this.mp = this.maxMp;
  }

  syncLevel() {
    const p = this.game.profile;
    if (!p) return;
    this.level = p.level;
    this.maxHp = p.maxHp();
    this.maxMp = p.maxMp();
    this.hp = Math.min(this.hp, this.maxHp);
    this.mp = Math.min(this.mp, this.maxMp);
  }

  get attackPower() {
    const base = this.game.profile ? this.game.profile.attackPower() : 14;
    return base * (this.buff.t > 0 ? this.buff.atkMul : 1);
  }

  get jobDef() { return JOBS[this.jobId] || JOBS.tideblade; }

  get skills() {
    const ids = (this.jobDef.skills[this.rank] || this.jobDef.skills[1] || []).slice(0, 4);
    return ids.map((id) => SKILLS[id]).filter(Boolean);
  }

  /** advancement dmg bonus (rank 2/3/4 -> +10/25/50 %) */
  get rankMul() { return [0, 1, 1.1, 1.25, 1.5][this.rank] || 1; }

  _dmg(mul) { return Math.max(1, Math.round(this.attackPower * mul * this.rankMul)); }

  /* ─ helpers ─ */
  get pos() { return new THREE.Vector3(this.x, this.y + 1.1, 0); }
  get alive() { return this.hp > 0; }
  get centerY() { return this.y + 1.1; }

  reset(x = -18) {
    this.x = x; this.y = 0; this.vx = 0; this.vy = 0;
    this.state = 'idle'; this.stateT = 0; this.invulnT = 0;
    this.cdMap = {};
    this.facing = 1;
    this.stats = { kills: 0, hits: 0, maxCombo: 0 };
    this.comboStreak = 0;
    this.buff = { atkMul: 1, speedMul: 1, t: 0 };
    this.guardT = 0;
    this.resetVitals();
    this._place();
  }

  _place() {
    this.group.position.set(this.x, this.y, 0);
    this.group.rotation.y = this.facing > 0 ? 0 : Math.PI;
  }

  _emit(dmg, kind, reach = 1, h = 1, knock = 0, heavy = false, centered = false) {
    this.hits.push({
      x: this.x + (centered ? 0 : this.facing * (reach * 0.5 + 0.25)),
      y: this.y + 1.05,
      w: centered ? reach * 2 : reach,
      h,
      dmg,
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
    this.shotCd = Math.max(0, this.shotCd - dt);
    this.guardT = Math.max(0, this.guardT - dt);
    for (const k of Object.keys(this.cdMap)) this.cdMap[k] = Math.max(0, this.cdMap[k] - dt);
    this.comboStreakT = Math.max(0, this.comboStreakT - dt);
    if (this.comboStreakT <= 0) this.comboStreak = 0;
    if (this.buff.t > 0) {
      this.buff.t = Math.max(0, this.buff.t - dt);
      if (this.buff.t === 0) { this.buff.atkMul = 1; this.buff.speedMul = 1; }
    }

    if (this.hp > 0) {
      this.mp = Math.min(this.maxMp, this.mp + H.mpRegen * dt * (this.state === 'idle' ? 1.35 : 1));
    }

    const locked = this.state === 'attack' || this.state === 'whirl' || this.state === 'wave'
      || this.state === 'cast' || this.state === 'hurt' || this.state === 'dead';
    const inControl = !locked && this.hp > 0;
    this._attackEdge = !!input.attackPressed;

    let mx = 0;
    if (inControl) {
      if (input.left) mx -= 1;
      if (input.right) mx += 1;
    }

    const speedMul = this.buff.t > 0 ? this.buff.speedMul : 1;
    if (this.state === 'dash') {
      this.dashT -= dt;
      this.vx = this.facing * H.dashSpeed * (0.55 + 0.45 * clamp01(this.dashT / H.dashTime));
      this.vy = Math.max(this.vy, -2);
      if (this.dashT <= 0) this.state = 'idle';
    } else if (inControl) {
      const target = mx * H.speed * speedMul;
      const a = (this.onGround ? H.accel : H.airAccel) * dt;
      if (mx !== 0) {
        this.vx += Math.sign(target - this.vx) * Math.min(Math.abs(target - this.vx), a);
        this.facing = mx;
      } else if (this.onGround) {
        this.vx += Math.sign(-this.vx) * Math.min(Math.abs(this.vx), H.friction * dt);
      }
    } else if (this.state !== 'hurt') {
      this.vx *= this.onGround ? 1 - 7 * dt : 1 - 1.5 * dt;
    } else {
      this.vx *= 1 - 6 * dt;
    }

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

    this.groundY = 0;
    const plats = (game.region && game.region.platforms) || [];
    if (this.vy <= 0) {
      for (const p of plats) {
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
    } else {
      this.onGround = false;
      if (this.state === 'idle' && this.vy < -1) { this.state = 'fall'; this.stateT = 0; }
    }

    const b = TUNE.stage;
    if (this.x < b.minX + 0.6) { this.x = b.minX + 0.6; this.vx = Math.max(0, this.vx); }
    if (this.x > b.maxX - 0.6) { this.x = b.maxX - 0.6; this.vx = Math.min(0, this.vx); }

    // ── attacks / skills ──
    if (input.attackPressed && this.state === 'attack') this.comboQueued = true;
    if (inControl && input.attackPressed) this._startAttack(0);
    const sk = input.skillIndex;
    if (inControl && sk >= 0) this.castSkill(sk);

    if (this.state === 'attack') this._tickAttack(dt, game);
    if (this.state === 'whirl') this._tickWhirl(dt, game);
    if (this.state === 'wave') this._tickWave(dt, game);
    if (this.state === 'cast') this._tickCast(dt, game);
    if (this.state === 'hurt' && this.stateT > 0.34) { this.state = 'idle'; this.stateT = 0; }

    this._animate(dt, game);
    this._place();

    const sh = Math.max(0, 1 - (this.y - this.groundY) / 3.2);
    this.shadow.position.set(this.x, this.groundY + 0.02, 0.05);
    this.shadow.scale.setScalar(0.7 + sh * 0.4);
    this.shadow.material.opacity = 0.28 * sh;

    const glow = 0.45 + Math.sin(this._t * 3) * 0.18 + (this.mp / this.maxMp) * 0.2;
    for (const r of this.runes) r.material.opacity = glow;
  }

  /* ───────────────────────── basic attack ───────────────────────── */
  _startAttack(forced) {
    if (this.jobDef.basic === 'ranged' && this.shotCd > 0) return;
    const idx = forced ?? (this.state === 'attack' ? Math.min(2, this.comboIndex + 1) : 0);
    this.comboIndex = idx;
    this.state = 'attack';
    this.stateT = 0;
    this.attackDone = false;
    this.comboQueued = false;
    this._swingStage = 0;
  }

  _tickAttack(dt, game) {
    game._attackTicks = (game._attackTicks || 0) + 1;
    const ranged = this.jobDef.basic === 'ranged';
    const c = H.combo[this.comboIndex];
    const t = this.stateT;
    const total = ranged ? 0.34 : c.windup + c.active + c.recover;
    if (!this.attackDone && t >= (ranged ? 0.1 : c.windup)) {
      this.attackDone = true;
      if (ranged) {
        this.shotCd = H.shotCd;
        game.spawnProjectile({
          x: this.x + this.facing * 0.7,
          y: this.y + 1.15,
          dir: this.facing,
          speed: 19,
          dmg: this._dmg(0.95 + this.comboIndex * 0.12),
          pierce: 1,
          color: this.jobId === 'saltMage' ? 0x9fe0ff : 0xfff0b0,
          kind: 'basic',
          size: 0.24,
        });
        game.onSlash(this, this.comboIndex);
      } else {
        this._emit(this._dmg(c.mul), 'slash' + (this.comboIndex + 1), c.reach, c.h, c.knock, this.comboIndex === 2);
        game.onSlash(this, this.comboIndex);
      }
    }
    if (!ranged && this.comboIndex < 2 && (this.comboQueued || this._attackEdge) && t > c.windup + c.active * 0.35) {
      this._startAttack(this.comboIndex + 1);
      return;
    }
    if (t >= total) {
      this.state = 'idle';
      this.stateT = 0;
      if (ranged) this.comboIndex = 0;
    }
  }

  /* ───────────────────────── skills ───────────────────────── */
  castSkill(index) {
    const sk = this.skills[index];
    if (!sk) return false;
    const game = this.game;
    if ((this.cdMap[sk.id] || 0) > 0) { game.onSkillBlocked(sk, 'cd'); return false; }
    if (this.mp < sk.mp) { game.onSkillBlocked(sk, 'mp'); return false; }
    this.mp -= sk.mp;
    this.cdMap[sk.id] = sk.cd;
    this.activeSkill = sk;
    this.skillT = 0;
    this.skillTick = 0;
    this.skillTicks = 0;
    this.state = sk.kind === 'spin' ? 'whirl' : sk.kind === 'wave' ? 'wave' : 'cast';
    this.stateT = 0;

    const power = this._dmg(sk.mul || 1);
    const front = this.x + this.facing * 2.4;

    switch (sk.kind) {
      case 'spin':
        this.whirlT = 0;
        this.whirlTick = 0;
        this.invulnT = Math.max(this.invulnT, 0.35);
        game.onSkillStart(sk, this);
        break;
      case 'wave':
        this.waveFired = false;
        game.onSkillStart(sk, this);
        break;
      case 'slash':
        this._emit(power, 'slash3', sk.reach || 2.6, 2.0, sk.knock || 7, true);
        game.onSkillStart(sk, this);
        game.onSkillFx('slash', this, sk);
        break;
      case 'guard':
        this._emit(power, 'guard', sk.radius || 3, 2.2, 8, true);
        this.guardT = sk.dur || 4;
        this.invulnT = Math.max(this.invulnT, 0.25);
        game.onSkillStart(sk, this);
        game.onSkillFx('guard', this, sk);
        break;
      case 'projectile': {
        const n = sk.count || 1;
        for (let i = 0; i < n; i++) {
          const off = n === 1 ? 0 : (i - (n - 1) / 2) * (sk.spread || 0.2);
          game.spawnProjectile({
            x: this.x + this.facing * 0.8,
            y: this.y + 1.2,
            dir: this.facing,
            speed: sk.speed || 18,
            dmg: power,
            pierce: sk.pierce || 1,
            color: sk.color || 0xfff0b0,
            kind: 'skill',
            vy: off * 6,
            size: 0.3,
          });
        }
        game.onSkillStart(sk, this);
        game.onSkillFx('shot', this, sk);
        break;
      }
      case 'rain':
        this.skillTicks = sk.ticks || 4;
        this.rainX = this.x + this.facing * 3.2;
        game.onSkillStart(sk, this);
        game.onSkillFx('rain', this, sk);
        break;
      case 'nova':
        game.damageArea(this.x, sk.radius || 3.2, power, { knock: 7, heavy: true, color: sk.color });
        if (sk.slow) game.slowMonsters(this.x, sk.radius, sk.slow);
        if (sk.evade) this.invulnT = Math.max(this.invulnT, sk.evade);
        game.onSkillStart(sk, this);
        game.onSkillFx('nova', this, sk);
        break;
      case 'heal':
        this.heal(Math.round(this.maxHp * (sk.heal || 0.3)));
        game.damageArea(this.x, sk.radius || 3, power, { knock: 2, color: sk.color });
        game.onSkillStart(sk, this);
        game.onSkillFx('heal', this, sk);
        break;
      case 'buff':
        this.buff = { atkMul: sk.atkMul || 1.2, speedMul: sk.speedMul || 1.1, t: sk.dur || 8 };
        game.onSkillStart(sk, this);
        game.onSkillFx('buff', this, sk);
        break;
      case 'hymn':
        this.heal(Math.round(this.maxHp * (sk.heal || 0.5)));
        this.buff = { atkMul: sk.atkMul || 1.3, speedMul: 1.1, t: sk.dur || 8 };
        game.damageArea(this.x, sk.radius || 4, power, { knock: 3, color: sk.color });
        game.onSkillStart(sk, this);
        game.onSkillFx('heal', this, sk);
        break;
      case 'blink': {
        const from = this.x;
        const nx = Math.max(TUNE.stage.minX + 1, Math.min(TUNE.stage.maxX - 1, this.x + this.facing * (sk.dist || 4)));
        this.x = nx;
        this.invulnT = Math.max(this.invulnT, 0.3);
        game.onSkillStart(sk, this);
        game.damageArea(nx, sk.area || 2.2, power, { knock: 5, heavy: true, color: sk.color });
        game.onSkillFx('blink', this, sk, { from, to: nx });
        break;
      }
      default:
        game.onSkillStart(sk, this);
        break;
    }
    game.ui.refreshSkills(this);
    return true;
  }

  _tickWhirl(dt, game) {
    const s = this.activeSkill || SKILLS.whirl;
    this.vx *= 1 - 4 * dt;
    this.whirlT += dt;
    this.whirlTick -= dt;
    if (this.whirlTick <= 0) {
      this.whirlTick = 0.16;
      this._emit(this._dmg(s.mul || 0.6), 'whirl', s.radius || 3.35, 2.2, 1.6, false, true);
      game.onWhirlTick(this, s);
    }
    if (this.whirlT >= 1.05) { this.state = 'idle'; this.stateT = 0; }
  }

  _tickWave(dt, game) {
    const s = this.activeSkill || SKILLS.wave;
    this.vx *= 1 - 9 * dt;
    if (!this.waveFired && this.stateT > 0.32) {
      this.waveFired = true;
      game.spawnShockwave(this, s);
      this._emit(this._dmg(s.mul || 2.6), 'shock', 2.4, 2.0, 8.5, true);
    }
    if (this.stateT >= 0.85) { this.state = 'idle'; this.stateT = 0; }
  }

  _tickCast(dt, game) {
    const s = this.activeSkill;
    if (!s) { this.state = 'idle'; return; }
    if (s.kind === 'rain' && this.skillTicks > 0) {
      this.skillT = (this.skillT || 0) + dt;
      this.skillTick -= dt;
      if (this.skillTick <= 0) {
        this.skillTick = 0.19;
        this.skillTicks--;
        game.damageArea(this.rainX, s.radius || 4, this._dmg(s.mul || 1), { knock: 3, color: s.color });
        game.onSkillFx('rainTick', this, s, { x: this.rainX });
      }
    }
    if (this.stateT >= 0.48) { this.state = 'idle'; this.stateT = 0; }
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
      const wind = clamp01(t / (c.windup || 0.08));
      const act = clamp01((t - c.windup) / c.active);
      const rec = clamp01((t - c.windup - c.active) / c.recover);
      if (this.jobDef.basic === 'ranged') {
        armF = t < 0.1 ? -1.6 : -0.6 + 0.3 * rec;
        armB = t < 0.1 ? -1.3 : 0.2;
        lean = 0.1;
        legF = 0.15;
      } else if (this.comboIndex === 0) {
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
    } else if (this.state === 'cast') {
      const t = this.stateT;
      const k = clamp01(t / 0.16);
      armF = -0.34 + 3.0 * k - 1.2 * clamp01((t - 0.3) / 0.18);
      armB = 0.12 + 2.4 * k - 1.0 * clamp01((t - 0.3) / 0.18);
      lean = -0.16 * k;
      bob = 0.08 * k;
      headTilt = -0.1 * k;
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
    const spd = (this.state === 'attack' || this.state === 'wave' || this.state === 'cast') ? 40 : 24;
    this.legL.rotation.z = lerp(this.legL.rotation.z, legF, spd);
    this.legR.rotation.z = lerp(this.legR.rotation.z, -legF, spd);
    this.armL.rotation.z = lerp(this.armL.rotation.z, armB, spd);
    this.armR.rotation.z = lerp(this.armR.rotation.z, armF, spd);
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
    MAT.cloth.emissive.setHex(this.jobDef.cloth).multiplyScalar(0.12 + flash * 0.9);
  }

  /* ───────────────────────── damage / heal ───────────────────────── */
  takeDamage(amount, fromX) {
    if (this.invulnT > 0 || this.hp <= 0) return false;
    const real = this.game.profile ? this.game.profile.damageTaken(amount) : amount;
    const reduced = this.guardT > 0 ? Math.max(1, Math.round(real * 0.45)) : real;
    this.hp = Math.max(0, this.hp - reduced);
    this.invulnT = H.invuln;
    this.hurtFlash = 1;
    this.state = 'hurt';
    this.stateT = 0;
    this.vx = Math.sign(this.x - fromX || 1) * 6.5;
    this.vy = 5.2;
    this.onGround = false;
    if (this.hp <= 0) this.state = 'dead';
    this.lastDamage = reduced;
    return true;
  }

  heal(n) {
    this.hp = Math.min(this.maxHp, this.hp + n);
    return n;
  }
}
