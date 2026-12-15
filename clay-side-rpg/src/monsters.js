/**
 * monsters.js — clay critters for every region (§6-2) plus the region boss.
 *
 * One body shape per family (slime / goblin / colossus) tinted by the region's
 * monster colour; the stat block is scaled by the region's level band so the
 * same slime is a level-3 blob on the beach and a level-74 blob in the deep.
 */
import * as THREE from 'three';
import { PALETTE, blob, ball, part, clayMaterial, capsule, cylinder, torus, glowMaterial, shadowDisc } from './clay.js';
import { MONSTERS, CURVE } from './config.js';

const G = 34;

/* ───────────────────────────── models ───────────────────────────── */

function buildSlime(color, accent) {
  const g = new THREE.Group();
  const skin = clayMaterial(color, { rough: 0.55, emissive: 0.2 });
  const body = part(ball(0.58, { squash: 0.86, squashZ: 0.95, lump: 0.03, seed: 3 }), skin, { pos: [0, 0.5, 0] });
  g.add(body);
  const inner = part(ball(0.34, { squash: 0.8, lump: 0.01 }), clayMaterial(accent, { rough: 0.5, emissive: 0.35 }), { pos: [0, 0.36, 0.22] });
  inner.material.transparent = true; inner.material.opacity = 0.55; inner.castShadow = false;
  g.add(inner);
  const eyeMat = clayMaterial(0xffffff, { rough: 0.4, emissive: 0.3 });
  const pupMat = clayMaterial(0x2b2b3a, { rough: 0.4, emissive: 0.02 });
  const eyes = [];
  for (const z of [0.2, -0.2]) {
    const e = part(ball(0.13, { lump: 0 }), eyeMat, { pos: [0.42, 0.66, z] });
    e.scale.set(0.5, 1, 1);
    g.add(e);
    const p = part(ball(0.062, { lump: 0 }), pupMat, { pos: [0.5, 0.65, z] });
    p.scale.set(0.5, 1, 1);
    g.add(p);
    eyes.push(e);
  }
  const mouth = part(torus(0.1, 0.026, { tSeg: 5, rSeg: 14, arc: Math.PI }), pupMat, { pos: [0.48, 0.44, 0], rot: [0, Math.PI / 2, Math.PI] });
  g.add(mouth);
  for (let i = 0; i < 3; i++) {
    g.add(part(ball(0.1, { lump: 0.02 }), skin, { pos: [-0.1 + i * 0.16, 1.0 + (i % 2) * 0.06, 0.08 * (i - 1)] }));
  }
  return { group: g, body, eyes };
}

function buildGoblin(color, accent) {
  const g = new THREE.Group();
  const skin = clayMaterial(color, { rough: 0.72, emissive: 0.12 });
  const dark = clayMaterial(accent, { rough: 0.76, emissive: 0.08 });
  const cloth = clayMaterial(0x8c5a3c, { rough: 0.78, emissive: 0.08 });
  const body = part(blob(0.34, 0.4, 0.28, { p: 2.8, lump: 0.03, seed: 7, uSeg: 16, vSeg: 12 }), skin, { pos: [0, 0.78, 0] });
  g.add(body);
  const legs = [];
  for (const sx of [0.18, -0.18]) {
    const leg = part(capsule(0.1, 0.24, { lump: 0.01 }), dark, { pos: [sx, 0.3, 0] });
    g.add(leg);
    legs.push(leg);
  }
  const head = new THREE.Group();
  head.position.set(0, 1.32, 0);
  g.add(head);
  head.add(part(ball(0.32, { squash: 0.94, lump: 0.02, seed: 11 }), skin, {}));
  head.add(part(ball(0.15, { lump: 0.01 }), dark, { pos: [0.3, -0.02, 0], scale: [1.4, 0.8, 0.9] }));
  for (const z of [0.16, -0.16]) {
    const ear = part(ball(0.16, { lump: 0.02 }), skin, { pos: [-0.06, 0.1, z], rot: [0, 0, 0.4] });
    ear.scale.set(0.7, 0.45, 1.35);
    head.add(ear);
  }
  const eyeMat = clayMaterial(0xfff2b8, { rough: 0.4, emissive: 0.6 });
  const pupMat = clayMaterial(0x241f1a, { rough: 0.4, emissive: 0.02 });
  for (const z of [0.13, -0.13]) {
    const e = part(ball(0.075, { lump: 0 }), eyeMat, { pos: [0.27, 0.06, z] });
    e.scale.set(0.6, 1, 1);
    head.add(e);
    const p = part(ball(0.035, { lump: 0 }), pupMat, { pos: [0.31, 0.06, z] });
    head.add(p);
  }
  const arm = new THREE.Group();
  arm.position.set(-0.34, 1.02, 0);
  g.add(arm);
  arm.add(part(capsule(0.085, 0.26), dark, { pos: [0, -0.16, 0] }));
  const club = new THREE.Group();
  club.position.set(0, -0.36, 0);
  arm.add(club);
  club.add(part(cylinder(0.05, 0.055, 0.5, { seg: 8 }), cloth, { pos: [0, 0.24, 0] }));
  club.add(part(ball(0.16, { lump: 0.03 }), clayMaterial(0x6c5238, { rough: 0.8 }), { pos: [0, 0.5, 0] }));
  const armL = part(capsule(0.085, 0.26), skin, { pos: [0.34, 0.86, 0], rot: [0, 0, -0.4] });
  g.add(armL);
  g.add(part(blob(0.26, 0.18, 0.22, { p: 3.0, lump: 0.02, seed: 13, uSeg: 12, vSeg: 8 }), cloth, { pos: [0, 0.52, 0] }));
  return { group: g, body, head, legs, arm, armL, club };
}

function buildBoss(color) {
  const g = new THREE.Group();
  const stone = clayMaterial(color, { rough: 0.84, emissive: 0.12 });
  const stoneDark = clayMaterial(new THREE.Color(color).multiplyScalar(0.78).getHex(), { rough: 0.86, emissive: 0.1 });
  const moss = clayMaterial(0x7fa35c, { rough: 0.84, emissive: 0.12 });
  const gold = clayMaterial(PALETTE.gold, { rough: 0.5, emissive: 0.25, metal: 0.2 });
  const legs = [];
  for (const z of [0.62, -0.62]) {
    const leg = new THREE.Group();
    leg.position.set(0, 1.0, z);
    g.add(leg);
    leg.add(part(capsule(0.42, 0.3, { lump: 0.03 }), stoneDark, { pos: [0, -0.3, 0] }));
    leg.add(part(blob(0.5, 0.22, 0.46, { p: 3.2, lump: 0.05, seed: 41 + z, uSeg: 14, vSeg: 8 }), stone, { pos: [0.08, -0.62, 0] }));
    legs.push(leg);
  }
  g.add(part(blob(0.95, 0.55, 0.8, { p: 3.6, lump: 0.06, seed: 22, uSeg: 18, vSeg: 12 }), stoneDark, { pos: [0, 1.55, 0] }));
  const body = part(blob(1.15, 1.05, 0.95, { p: 3.8, lump: 0.08, freq: 1.5, seed: 21, uSeg: 26, vSeg: 18 }), stone, { pos: [0, 2.55, 0] });
  g.add(body);
  g.add(part(blob(0.55, 0.5, 0.18, { p: 4.2, lump: 0.03, seed: 24, uSeg: 12, vSeg: 8 }), stoneDark, { pos: [0.92, 2.6, 0] }));
  const core = part(ball(0.22, { lump: 0.01 }), glowMaterial(0xffd27a, 0.9), { pos: [1.05, 2.6, 0], cast: false });
  g.add(core);
  const head = new THREE.Group();
  head.position.set(0.42, 3.95, 0);
  g.add(head);
  head.add(part(blob(0.5, 0.46, 0.46, { p: 3.4, lump: 0.05, seed: 23, uSeg: 18, vSeg: 12 }), stone, {}));
  const eyeMat = clayMaterial(0xffd257, { rough: 0.35, emissive: 0.95 });
  const visor = part(blob(0.12, 0.11, 0.32, { p: 3.0, lump: 0.02, seed: 29, uSeg: 10, vSeg: 8 }), eyeMat, { pos: [0.44, 0.04, 0] });
  head.add(visor);
  head.add(part(blob(0.3, 0.16, 0.42, { p: 3.4, lump: 0.04, seed: 25, uSeg: 10, vSeg: 8 }), moss, { pos: [-0.15, 0.36, 0] }));
  head.add(part(blob(0.12, 0.16, 0.42, { p: 3.0, lump: 0.03, seed: 26, uSeg: 8, vSeg: 6 }), gold, { pos: [-0.42, 0.02, 0] }));
  for (const z of [0.95, -0.95]) {
    g.add(part(blob(0.55, 0.44, 0.48, { p: 3.0, lump: 0.1, freq: 2, seed: 27 + z, uSeg: 14, vSeg: 10 }), stoneDark, { pos: [0, 3.15, z] }));
    g.add(part(blob(0.4, 0.16, 0.36, { p: 2.8, lump: 0.1, freq: 2.6, seed: 31 + z, uSeg: 10, vSeg: 8 }), moss, { pos: [0.02, 3.62, z] }));
  }
  const armR = new THREE.Group();
  armR.position.set(-0.08, 2.9, 1.02);
  g.add(armR);
  armR.add(part(capsule(0.34, 0.75, { lump: 0.03 }), stone, { pos: [0, -0.55, 0] }));
  armR.add(part(ball(0.52, { lump: 0.06, seed: 33 }), stoneDark, { pos: [0.1, -1.2, 0] }));
  const armL = new THREE.Group();
  armL.position.set(-0.08, 2.9, -1.02);
  g.add(armL);
  armL.add(part(capsule(0.34, 0.75, { lump: 0.03 }), stone, { pos: [0, -0.55, 0] }));
  armL.add(part(ball(0.52, { lump: 0.06, seed: 35 }), stoneDark, { pos: [0.1, -1.2, 0] }));
  g.add(part(torus(0.98, 0.12, { tSeg: 8, rSeg: 26 }), gold, { pos: [0, 1.62, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.85] }));
  return { group: g, body, head, armR, armL, legs, core, visor };
}

/** 거미줄/덩굴형은 고블린 리그, 게·해파리는 슬라임 리그를 쓴다. */
const FAMILY = {
  slime: 'slime', goblin: 'goblin', crab: 'slime', vine: 'goblin',
  frost: 'slime', rock: 'goblin', jelly: 'slime', boss: 'boss',
};

/* ───────────────────────────── monster ───────────────────────────── */
export class Monster {
  /**
   * @param {string} type  MONSTERS 키
   * @param {object} o     {level, elite, boss}
   */
  constructor(type, x, z, game, o = {}) {
    this.type = type;
    this.def = MONSTERS[type] || MONSTERS.slime;
    this.game = game;
    this.level = Math.max(1, Math.round(o.level ?? 1));
    this.elite = !!o.elite;
    this.isBoss = type === 'boss';
    this.x = x;
    this.z = z ?? 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = -1;
    const hpBase = this.isBoss
      ? CURVE.monsterHp(this.level) * this.def.hpMul
      : CURVE.monsterHp(this.level) * this.def.hpMul;
    this.maxHp = Math.round(hpBase * (this.elite ? 1.9 : 1));
    this.hp = this.maxHp;
    this.exp = Math.round(CURVE.monsterExp(this.level) * (this.isBoss ? 14 : 1) * (this.elite ? 2.2 : 1));
    this.dropValue = Math.round(CURVE.monsterDrops(this.level) * (this.isBoss ? 12 : 1) * (this.elite ? 2.4 : 1));
    this.speed = this.def.speed * (this.elite ? 0.92 : 1);
    this.touch = Math.round(9 + this.level * 1.1) * (this.def.touchMul || 1);
    this.height = this.def.height * (this.elite ? 1.22 : 1);
    this.radius = this.def.radius * (this.elite ? 1.2 : 1);
    this.state = 'spawn';
    this.stateT = 0;
    this.hits = [];
    this.hitFlash = 0;
    this.hitstun = 0;
    this.slowT = 0;
    this.dead = false;
    this.deadT = 0;
    this.hopT = 0.4 + Math.random() * 0.5;
    this.attackCd = 1.0 + Math.random() * 0.6;
    this.phase = 0;
    this.onGround = true;

    const fam = FAMILY[type] || 'slime';
    const color = this.def.color;
    const accent = new THREE.Color(color).offsetHSL(0, 0.05, 0.14).getHex();
    const rig = fam === 'boss' ? buildBoss(color) : fam === 'goblin' ? buildGoblin(color, accent) : buildSlime(color, accent);
    this.rig = rig;
    this.group = rig.group;
    this.group.position.set(x, 0, this.z);
    this.shadow = shadowDisc(this.isBoss ? 1.5 : 0.5, 0.24);
    this.shadow.position.set(x, 0.02, this.z + 0.05);
    this.game.scene.add(this.group);
    this.game.scene.add(this.shadow);

    this.mats = [];
    const seen = new Map();
    this.group.traverse((o2) => {
      if (!o2.isMesh || !o2.material || o2.material.isMeshBasicMaterial) return;
      let c = seen.get(o2.material);
      if (!c) {
        c = o2.material.clone();
        c.userData.baseEmissive = c.emissive.clone();
        seen.set(o2.material, c);
        this.mats.push(c);
      }
      o2.material = c;
    });
    if (this.elite) this.group.scale.setScalar(1.12);
  }

  get hitR() { return this.radius; }
  get centerY() { return this.y + this.height * 0.55; }
  get alive() { return !this.dead; }

  emitHit(dmg, reach, h, knock) {
    this.hits.push({
      x: this.x + this.facing * (reach * 0.5 + this.radius * 0.5),
      y: this.y + this.height * 0.45,
      w: reach, h, dmg, knock,
    });
  }
  consumeHits() { const h = this.hits; this.hits = []; return h; }

  takeDamage(dmg, o = {}) {
    if (this.dead) return { dmg: 0, crit: false };
    const crit = o.crit || Math.random() < 0.12;
    const real = Math.round(dmg * (crit ? 1.6 : 1) * (0.92 + Math.random() * 0.16));
    this.hp -= real;
    this.hitFlash = 1;
    this.hitstun = this.isBoss ? (o.heavy ? 0.22 : 0.08) : (o.heavy ? 0.34 : 0.2);
    const dir = Math.sign(o.dir ?? ((this.x - (o.fromX ?? this.x + 1)) || 1));
    const kb = (o.knock ?? 2) * (this.isBoss ? 0.16 : 1);
    this.vx += dir * kb;
    if (o.heavy && !this.isBoss) { this.vy = Math.max(this.vy, 3.4); this.onGround = false; }
    if (this.hp <= 0) this.die(dir);
    else if (this.state !== 'attack' && !(this.isBoss && !o.heavy)) {
      this.state = 'hitstun';
      this.stateT = 0;
    }
    return { dmg: real, crit };
  }

  die(dir = 1) {
    this.dead = true;
    this.deadT = 0;
    this.state = 'dead';
    this.vx = dir * 3.2;
    this.vy = this.isBoss ? 2 : 5.2;
    this.game.onMonsterDeath(this, dir);
  }

  update(dt, hero, game) {
    const slowMul = this.slowT > 0 ? 0.45 : 1;
    this.slowT = Math.max(0, this.slowT - dt);
    this.stateT += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 5.5);

    if (this.dead) {
      this.deadT += dt;
      this.vy -= G * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      this.x += this.vx * dt;
      this.vx *= 1 - 3 * dt;
      const k = Math.max(0, 1 - this.deadT * 1.5);
      this.group.scale.set(1 + this.deadT * 0.4, Math.max(0.04, k), 1 + this.deadT * 0.4);
      this.group.position.set(this.x, this.y * 0.6, this.z);
      this.group.rotation.z = this.deadT * 1.2 * Math.sign(this.vx || 1);
      this.shadow.material.opacity = 0.24 * k;
      if (this.deadT > 0.75) this.dispose();
      return;
    }

    const dx = hero.x - this.x;
    const dist = Math.abs(dx);
    const dir = Math.sign(dx) || 1;
    const reachRange = this.isBoss ? 3.6 : this.type === 'goblin' || this.type === 'vine' || this.type === 'rock' ? 1.5 : 1.1;

    if (this.state === 'spawn') {
      if (this.stateT > 0.5) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'hitstun') {
      this.vx *= 1 - 7 * dt;
      if (this.stateT > this.hitstun) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'telegraph') {
      const dur = this.isBoss ? (this.phase === 1 ? 0.5 : 0.72) : 0.42;
      this.vx *= 1 - 8 * dt;
      this.facing = dir;
      if (this.stateT >= dur) {
        this.state = 'attack';
        this.stateT = 0;
        this.attackKind = this.isBoss ? (Math.random() < 0.35 || this.phase === 1 ? 'charge' : 'slam') : 'swing';
        if (this.attackKind === 'charge') this.vx = dir * 11;
        this.didHit = false;
      }
    } else if (this.state === 'attack') {
      if (this.isBoss) {
        if (this.attackKind === 'slam') {
          this.vx *= 1 - 9 * dt;
          if (!this.didHit && this.stateT > 0.16) {
            this.didHit = true;
            this.emitHit(this.touch * 1.6, 3.4, 2.4, 9);
            game.onBossSlam(this);
          }
          if (this.stateT > 0.9) { this.state = 'idle'; this.stateT = 0; this.attackCd = 1.1; }
        } else {
          this.vx *= 1 - 1.2 * dt;
          if (!this.didHit && this.stateT > 0.1) { this.didHit = true; this.emitHit(this.touch * 1.35, 2.6, 3.4, 8); }
          if (this.stateT > 0.55) { this.state = 'idle'; this.stateT = 0; this.attackCd = 1.4; }
        }
      } else {
        this.vx *= 1 - 10 * dt;
        if (!this.didHit && this.stateT > 0.12) {
          this.didHit = true;
          this.emitHit(this.touch, reachRange + 1.1, 1.2, 3);
          game.onMonsterSwing(this);
        }
        if (this.stateT > (this.type === 'goblin' ? 0.6 : 0.45)) {
          this.state = 'idle'; this.stateT = 0; this.attackCd = 0.8 + Math.random() * 0.5;
        }
      }
    } else {
      this.attackCd -= dt;
      this.facing = dir;
      if (this.type === 'slime' || this.type === 'jelly' || this.type === 'frost') {
        this.hopT -= dt;
        if (this.onGround) {
          this.vx *= 1 - 6 * dt;
          if (this.hopT <= 0 && dist < 13) {
            this.vx = dir * Math.min(4.4, 1.4 + dist * 0.35) * slowMul;
            this.vy = 6.4;
            this.onGround = false;
            this.hopT = 0.85 + Math.random() * 0.5;
          }
        }
        if (dist < 1.25 && Math.abs(hero.y - this.y) < 1.2 && this.attackCd <= 0) {
          this.emitHit(this.touch, 1.2, 1.1, 4);
          this.attackCd = 0.9;
        }
      } else if (!this.isBoss) {
        if (dist > reachRange) this.vx = dir * this.speed * slowMul;
        else this.vx *= 1 - 8 * dt;
        if (dist < reachRange + 0.4 && this.attackCd <= 0) {
          this.state = 'telegraph'; this.stateT = 0;
        }
      } else {
        if (this.hp < this.maxHp * 0.66 && this.phase === 0) { this.phase = 1; game.onBossPhase(this, 1); }
        if (dist > 2.9) this.vx = dir * this.speed * slowMul;
        else this.vx *= 1 - 5 * dt;
        if (dist < 4.2 && this.attackCd <= 0) { this.state = 'telegraph'; this.stateT = 0; }
      }
    }

    if (this.type === 'slime' || this.type === 'jelly' || this.type === 'frost') {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) { this.y = 0; this.vy = 0; this.onGround = true; }
      else this.onGround = false;
    } else {
      this.vy -= G * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y <= 0) this.vy = 0;
    }
    this.x += this.vx * dt;
    this.x = Math.max(-27, Math.min(27, this.x));

    this.group.rotation.y = this.facing > 0 ? 0 : Math.PI;
    this._animate(dt, hero);
    this.group.position.set(this.x, this.y, this.z);
    this.shadow.position.set(this.x, 0.02, this.z + 0.05);
  }

  _animate(dt, hero) {
    const r = this.rig;
    const t = this.stateT;
    const fam = FAMILY[this.type];
    if (fam === 'slime') {
      const hop = Math.max(0, 1 - Math.abs(this.vy) * 0.12);
      const squash = this.onGround ? 1 + Math.sin(performance.now() * 0.006 + this.x) * 0.05 : 0.82;
      r.body.scale.set(1 / Math.max(0.7, squash), squash, 1 / Math.max(0.7, squash));
      r.body.rotation.z = Math.sin(performance.now() * 0.004 + this.x) * 0.06;
      r.body.position.y = 0.5 + hop * 0.02;
    } else if (fam === 'goblin') {
      const walking = Math.abs(this.vx) > 0.4;
      const ph = performance.now() * 0.011;
      r.group.position.y = walking ? Math.abs(Math.sin(ph)) * 0.06 : 0;
      r.legs[0].rotation.x = walking ? Math.sin(ph) * 0.6 : 0;
      r.legs[1].rotation.x = walking ? -Math.sin(ph) * 0.6 : 0;
      if (this.state === 'telegraph') r.arm.rotation.x = -1.5 * Math.min(1, t / 0.35);
      else if (this.state === 'attack') r.arm.rotation.x = -1.5 + 3.0 * Math.min(1, t / 0.12);
      else r.arm.rotation.x += (-0.2 - r.arm.rotation.x) * Math.min(1, dt * 10);
      r.head.rotation.z = Math.sin(ph * 0.6) * 0.05;
    } else {
      const ph = performance.now() * 0.0026;
      const walking = Math.abs(this.vx) > 0.3;
      r.group.position.y = walking ? Math.abs(Math.sin(ph * 4)) * 0.12 : Math.sin(ph) * 0.05;
      r.body.rotation.z = Math.sin(ph * 2) * 0.02;
      r.legs[0].rotation.z = walking ? Math.sin(ph * 4) * 0.3 : 0;
      r.legs[1].rotation.z = walking ? -Math.sin(ph * 4) * 0.3 : 0;
      if (this.state === 'telegraph') {
        r.armR.rotation.x = -2.2 * Math.min(1, t / 0.5);
        r.armL.rotation.x = -2.2 * Math.min(1, t / 0.5);
      } else if (this.state === 'attack' && this.attackKind === 'slam') {
        const k = Math.min(1, t / 0.16);
        r.armR.rotation.x = -2.2 + 3.4 * k;
        r.armL.rotation.x = -2.2 + 3.4 * k;
      } else {
        r.armR.rotation.x += (Math.sin(ph * 4) * 0.2 - r.armR.rotation.x) * Math.min(1, dt * 6);
        r.armL.rotation.x += (-Math.sin(ph * 4) * 0.2 - r.armL.rotation.x) * Math.min(1, dt * 6);
      }
      if (r.core) r.core.material.opacity = 0.55 + Math.sin(performance.now() * 0.004) * 0.2 + this.phase * 0.15;
    }

    if (this.state === 'spawn') {
      const k = Math.min(1, t / 0.42);
      const s = 0.2 + 0.8 * k + Math.sin(k * Math.PI) * 0.14;
      this.group.scale.set(s, s, s);
    } else if (!this.dead && Math.abs(this.group.scale.x - (this.elite ? 1.12 : 1)) > 0.02) {
      const target = this.elite ? 1.12 : 1;
      const s = this.group.scale.x + (target - this.group.scale.x) * Math.min(1, dt * 10);
      this.group.scale.set(s, s, s);
    }
    const f = 1 + this.hitFlash * 3.4;
    for (const m of this.mats) m.emissive.copy(m.userData.baseEmissive).multiplyScalar(f);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.game.scene.remove(this.group);
    this.game.scene.remove(this.shadow);
    this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose && o.geometry.dispose(); } });
  }
}

export { FAMILY as MONSTER_FAMILY };
