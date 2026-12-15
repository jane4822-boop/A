import { contacts } from './hits.js';
import * as T from 'three';
import { part, paint, glow, fleet } from './fleet.js';
import { t } from './i18n.js';
import { WALK_SPEED, RUN_SPEED, JUMP_SPEED } from './motion.js';
const V = T.Vector3;
const mix = T.MathUtils.lerp;
const HIPS = 0.96; // hip height above the feet

function joint(parent, x, y, z) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/* --------------------------------------------------------------------------
 * M4 rig — pelvis / chest / head / two-bone arms & legs with real joints.
 * Every animated node is exposed so city.update() can pose it procedurally.
 * ------------------------------------------------------------------------ */
function character(scene) {
  const root = joint(scene, 0, 0, 0);
  const hips = joint(root, 0, HIPS, 0); // pelvis: legs live here
  const torso = joint(root, 0, HIPS, 0); // spine: chest, head, arms
  const coat = paint(0x244f78),
    coat2 = paint(0x1a3e5c),
    pants = paint(0x242c3e),
    shin = paint(0x2e3950),
    skin = paint(0xc68b69),
    hair = paint(0x191621),
    boot = paint(0x121a2b),
    trim = glow(0x31f4de, 1.6),
    visor = glow(0x5ff6e4, 2.2);
  const round = new T.SphereGeometry(1, 14, 10);

  /* pelvis + belt */
  part(hips, pants, 0, -0.02, 0, 0.33, 0.22, 0.235);
  part(hips, trim, 0, 0.055, 0.125, 0.3, 0.026, 0.016);

  /* chest */
  part(torso, coat, 0, 0.28, 0, 0.44, 0.52, 0.285);
  part(torso, coat2, 0, 0.46, -0.01, 0.505, 0.14, 0.315); // shoulder yoke
  part(torso, trim, 0, 0.16, 0.152, 0.36, 0.028, 0.013); // jacket light strip
  part(torso, coat2, 0, 0.3, -0.15, 0.36, 0.44, 0.06); // back panel

  /* head */
  const head = joint(torso, 0, 0.56, 0);
  part(head, skin, 0, 0.005, 0, 0.1, 0.09, 0.1); // neck
  part(head, skin, 0, 0.105, -0.005, 0.142, 0.165, 0.15, round);
  part(head, hair, 0, 0.15, 0.005, 0.155, 0.13, 0.16, round);
  part(head, hair, 0, 0.1, 0.115, 0.15, 0.15, 0.07); // nape
  part(head, visor, 0, 0.115, -0.135, 0.115, 0.032, 0.02); // visor light

  const arms = [],
    legs = [];
  for (const side of [-1, 1]) {
    /* leg: hip → knee → ankle */
    const hip = joint(hips, 0.138 * side, -0.03, 0);
    part(hip, pants, 0, -0.22, 0, 0.182, 0.46, 0.225);
    const knee = joint(hip, 0, -0.45, 0);
    part(knee, shin, 0, -0.21, 0, 0.166, 0.42, 0.195);
    part(knee, trim, 0, -0.012, -0.098, 0.1, 0.03, 0.02); // knee light
    const ankle = joint(knee, 0, -0.42, 0);
    part(ankle, boot, 0, -0.02, -0.055, 0.188, 0.1, 0.325);
    part(ankle, trim, 0, 0.035, -0.06, 0.194, 0.014, 0.265);

    /* arm: shoulder → elbow → wrist */
    const shoulder = joint(torso, 0.272 * side, 0.44, 0);
    part(shoulder, coat2, 0.012 * side, 0.035, 0, 0.185, 0.15, 0.2); // shoulder pad
    part(shoulder, coat, 0, -0.16, 0, 0.155, 0.35, 0.175);
    part(shoulder, trim, 0, -0.31, 0.02, 0.145, 0.02, 0.15);
    const elbow = joint(shoulder, 0, -0.33, 0);
    part(elbow, coat, 0, -0.14, 0, 0.13, 0.31, 0.145);
    const wrist = joint(elbow, 0, -0.3, 0);
    part(wrist, skin, 0, -0.05, 0, 0.1, 0.12, 0.11, round);

    legs.push({ hip, knee, ankle });
    arms.push({ shoulder, elbow, wrist, side });
  }

  /* rail pistol in the right hand: barrel runs down the forearm */
  const gun = joint(arms[1].wrist, 0, -0.07, 0);
  gun.rotation.x = Math.PI / 2;
  part(gun, pants, 0, 0, 0.16, 0.095, 0.13, 0.36);
  part(gun, trim, 0, 0.075, 0.2, 0.02, 0.02, 0.2);
  part(gun, hair, 0, -0.02, -0.02, 0.08, 0.2, 0.085);
  const tip = joint(gun, 0, 0, 0.34);
  const flash = part(tip, glow(0xffba46, 12), 0, 0, 0.1, 0.088, 0.091, 0.22, round);

  return { root, hips, torso, head, arms, legs, gun, tip, flash };
}

function effects(scene) {
  const spark = glow(0xff9833, 7),
    shard = paint(0x8295b2, 0.65);
  const pool = Array.from({ length: 48 }, (_, i) => {
    const m = part(scene, i % 3 ? spark : shard, 0, 0, 0, 0.024, 0.025, 0.104);
    m.visible = false;
    return { m, v: new V(), life: 0 };
  });
  const ring = new T.Mesh(
    new T.RingGeometry(0.88, 1, 32),
    new T.MeshBasicMaterial({
      color: 0x7fffff,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
    }),
  );
  const line = part(scene, spark, 0, 0, 0, 0.014, 0.014, 1);
  scene.add(ring);
  ring.visible = line.visible = false;
  let cursor = 0,
    age = 1,
    trace = 0;
  return {
    trail(a, b) {
      line.visible = true;
      trace = 0.065;
      line.position.lerpVectors(a, b, 0.5);
      line.scale.z = a.distanceTo(b);
      line.lookAt(b);
    },
    burst(point, cam) {
      age = 0;
      ring.visible = true;
      ring.position.copy(point).lerp(cam.position, 0.013);
      ring.quaternion.copy(cam.quaternion);
      for (let i = 0; i < 15; i++) {
        const s = pool[cursor++ % pool.length];
        s.life = 0.18 + Math.random() * 0.28;
        s.m.position.copy(point);
        s.m.visible = true;
        s.v
          .set(Math.random() - 0.5, Math.random() - 0.16, Math.random() - 0.5)
          .multiplyScalar(8);
        s.m.lookAt(point.clone().add(s.v));
      }
    },
    tick(dt) {
      age += dt;
      trace -= dt;
      line.visible = trace > 0;
      ring.visible = age < 0.24;
      ring.scale.setScalar(0.05 + age * 3.7);
      ring.material.opacity = Math.max(0, 1 - age / 0.24);
      for (const s of pool)
        if (s.life > 0) {
          s.life -= dt;
          s.m.visible = s.life > 0;
          s.v.y -= 14 * dt;
          s.m.position.addScaledVector(s.v, dt);
        }
    },
  };
}

export class City {
  constructor(p, scene, data, pipeline, hud) {
    Object.assign(this, {
      p,
      scene,
      pipeline,
      hud,
      actor: character(scene),
      fleet: fleet(scene, data, p),
      fx: effects(scene),
      phase: 0,
      clock: 0,
      pose: 0,
      runW: 0,
      airW: 0,
      landW: 0,
      chain: 0,
      cool: 0,
      window: 0,
      hit: 0,
      punchT: 0,
      punchDur: 0.3,
      punchKind: 0,
      held: false,
      armed: false,
      queued: 0,
      attacks: 0,
    });
    p.kick = 0;
    this.cast = contacts(scene, data, p.terrain);
    this.targets = ['bridge-deck']
      .map((k) => scene.getObjectByName(k))
      .filter(Boolean);
    this.light = new T.PointLight(0xffb537, 0, 5);
    scene.add(this.light);
    this.bind();
  }

  nearest() {
    let best = null,
      d = Infinity;
    for (const c of this.fleet.cars) {
      const v = c.root.worldToLocal(this.p.position.clone());
      const dist = Math.hypot(
        Math.max(0, Math.abs(v.x) - c.w / 2),
        Math.max(0, Math.abs(v.z) - c.length / 2),
      );
      if (Math.abs(v.y) < 4 && dist < d) {
        best = c;
        d = dist;
      }
    }
    return { car: best, d };
  }

  /** V key / board button — smooth door-open transition (see Player) */
  board() {
    const p = this.p;
    if (p.transition) return false;
    if (p.ride) {
      p.exitCar();
    } else {
      const { car, d } = this.nearest();
      if (!car || d > 3.2) return false;
      p.enterCar(car);
    }
    this.queued = 0;
    this.held = false;
    this.punchT = 0;
    this.cool = 0;
    this.armed = false;
    p.ads = false;
    return true;
  }

  bind() {
    const p = this.p,
      el = p.domElement,
      bar = document.createElement('div');
    bar.className = 'm2';
    this.hud.root.append(bar);
    bar.innerHTML =
      '<div class="ret"></div><output></output><nav class="m2tools"><button id="swap"></button><button id="aim"></button></nav>';
    this.bar = bar;
    const btn = (id) => bar.querySelector('#' + id);
    const aim = () => {
      if (!p.ride) {
        p.ads = !p.ads;
        this.armed = true;
        this.punchT = 0;
      }
    };
    const swap = () => {
      if (!p.ride) {
        this.armed = !this.armed;
        p.ads = false;
        this.punchT = 0;
      }
    };
    this.aim = aim;
    this.swap = swap;
    btn('aim').onclick = aim;
    btn('swap').onclick = swap;
    const labels = () => {
      btn('aim').textContent = t('m2.aim');
      btn('swap').textContent = t('m2.swap');
    };
    labels();
    document.addEventListener('nb:locale', labels);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyQ' && !e.repeat) swap();
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (e.button === 1) {
        e.preventDefault();
        aim();
      }
      if (e.button === 0) this.begin(e.pointerId);
    });
    el.addEventListener('auxclick', (e) => e.preventDefault());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const d = Math.sign(e.deltaY);
        if (p.ads) p.zoom = T.MathUtils.clamp(p.zoom - d * 0.25, 1, 3);
        else p.zoom = T.MathUtils.clamp(p.zoom - d * 0.11, 0.85, 1.7);
      },
      { passive: false },
    );
    for (const event of ['pointerup', 'pointercancel'])
      window.addEventListener(event, (e) => {
        if (e.pointerId === this.pointer) this.held = false;
      });
    const reset = () => {
      this.queued = 0;
      this.held = false;
      p.keys.clear();
      for (const v of Object.values(p.touch)) {
        v.active = false;
        v.id = null;
      }
      document.body.classList.remove('touch-active');
    };
    for (const event of ['blur', 'orientationchange', 'touchcancel'])
      window.addEventListener(event, reset);
    document.addEventListener('visibilitychange', reset);
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) reset();
    });
  }

  /* ------------------------------------------------------------- attacks */
  begin(pointerId) {
    if (this.p.ride || this.p.transition || !this.hud.el.sheet.hidden) return;
    this.pointer = pointerId;
    this.held = true;
    this.queued = 0.14;
  }

  /** on-screen attack button — one hit per tap, hold keeps swinging */
  beginAttack(pointerId) {
    this.begin(pointerId);
    this.queued = 0.05;
  }

  startPunch(dur, kind) {
    this.punchT = dur;
    this.punchDur = dur;
    this.punchKind = kind;
  }

  strike(ranged) {
    const { p, actor } = this,
      cam = p.camera;
    const from = ranged ? cam.position.clone() : p.position.clone();
    const dir = cam.getWorldDirection(new V());
    if (!ranged) {
      from.y -= 0.46;
      dir.y = -0.07;
      dir.normalize();
    }
    const ray = new T.Raycaster(from, dir, 0, ranged ? 160 : 1.9);
    const targets = this.targets.concat(
      this.fleet.cars.filter((c) => c.root.visible).map((c) => c.root),
    );
    let hit = this.cast(ray, targets);
    if (!ranged && !hit) {
      for (const angle of [-0.33, 0.33]) {
        ray.ray.direction.copy(dir).applyAxisAngle(new V(0, 1, 0), angle);
        hit = this.cast(ray, targets);
        if (hit) break;
      }
    }
    if (ranged) {
      const tip = actor.tip.getWorldPosition(new V());
      this.fx.trail(tip, hit?.point || ray.ray.at(160, new V()));
      this.light.position.copy(tip);
    }
    if (hit) {
      this.hit = 0.16;
      this.fx.burst(hit.point, cam);
    }
    this.lastHit = !!hit;
    return hit;
  }

  /* ------------------------------------------------------------ animation */
  pose_character(dt) {
    const { p, actor: a } = this;
    const tr = p.transition;
    const speed = p.mode === 'car' ? 0 : Math.hypot(p.velocity.x, p.velocity.z);
    const runW = T.MathUtils.clamp(
      (speed - WALK_SPEED * 0.95) / (RUN_SPEED - WALK_SPEED * 0.95),
      0,
      1,
    );
    const moving = speed > 0.3;
    this.pose += ((moving ? 1 : 0) - this.pose) * Math.min(1, dt * 9);
    this.runW += (runW - this.runW) * Math.min(1, dt * 8);
    this.airW += ((p.grounded ? 0 : 1) - this.airW) * Math.min(1, dt * 16);
    const landW = p.landT > 0 ? (p.landT / 0.26) * p.landImpact : 0;

    const W = this.pose;
    const R = this.runW;
    const air = this.airW;
    const fall = T.MathUtils.clamp(p.vy / JUMP_SPEED, -1, 1); // +rising → -falling
    const tuck = T.MathUtils.clamp(1 - Math.max(0, -fall), 0, 1); // 1 = airborne tuck
    const ph = this.phase;

    /* ---- legs */
    const hipX = [0, 0],
      kneeX = [0, 0],
      ankleX = [0, 0];
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const sp = ph + (i ? Math.PI : 0);
      const sw = Math.sin(sp) * W;
      const lift = Math.max(0, Math.sin(sp + 1.4));
      hipX[i] = sw * (0.42 + R * 0.34);
      kneeX[i] = -(0.05 + lift * W * (0.55 + R * 0.9));
      ankleX[i] = 0.05 - Math.max(0, -sw) * 0.32;
      if (air > 0.01) {
        hipX[i] = mix(hipX[i], 0.16 + 0.58 * tuck, air);
        kneeX[i] = mix(kneeX[i], -(0.34 + 1.02 * tuck), air);
        ankleX[i] = mix(ankleX[i], 0.14 + 0.22 * tuck, air);
      }
      /* landing crouch */
      hipX[i] += landW * 0.45;
      kneeX[i] -= landW * 0.85;
      ankleX[i] += landW * 0.3;
      a.legs[i].hip.rotation.x = hipX[i];
      a.legs[i].hip.rotation.z = side * (0.025 + landW * 0.04);
      a.legs[i].knee.rotation.x = kneeX[i];
      a.legs[i].ankle.rotation.x = ankleX[i];
    }

    /* ---- arms */
    const shX = [0, 0],
      shY = [0, 0],
      shZ = [0, 0],
      elX = [0, 0];
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const swLeg = Math.sin(ph + (i ? Math.PI : 0)) * W;
      const sw = -swLeg * (0.4 + R * 0.45);
      shX[i] = sw - 0.04;
      shY[i] = side * 0.11;
      shZ[i] = side * (0.1 + R * 0.06 + Math.abs(sw) * 0.06);
      elX[i] = 0.26 + R * 0.72 + Math.max(0, sw) * 0.55;
      if (air > 0.01) {
        shX[i] = mix(shX[i], 0.3 + 0.8 * tuck, air);
        shZ[i] = mix(shZ[i], side * 0.52, air);
        elX[i] = mix(elX[i], 0.5 + 0.45 * (1 - tuck), air);
      }
      shX[i] += landW * 0.5;
      elX[i] += landW * 0.4;
    }

    /* ---- punch (3-hit combo) */
    let twist = 0;
    let lean = 0.02 + R * 0.26;
    let lift = 0;
    if (this.punchT > 0) {
      const q = 1 - this.punchT / this.punchDur;
      const arc = Math.sin(Math.PI * Math.pow(T.MathUtils.clamp(q, 0, 1), 0.72));
      const kind = this.punchKind;
      const lead = kind === 1 ? 0 : 1;
      const other = 1 - lead;
      const heavy = kind === 2 ? 1.35 : 1;
      shX[lead] = mix(shX[lead], 1.5 * heavy, arc);
      shY[lead] = mix(shY[lead], lead ? -0.34 : 0.34, arc);
      elX[lead] = mix(elX[lead], 0.16, arc);
      shX[other] = mix(shX[other], 0.72, arc * 0.75);
      elX[other] = mix(elX[other], 1.55, arc * 0.75);
      twist = (lead ? 0.52 : -0.52) * heavy * arc;
      lean += 0.16 * heavy * arc;
      lift = -0.035 * arc;
      /* step in behind the punch: opposite foot drives forward */
      const front = lead ? 0 : 1;
      a.legs[front].hip.rotation.x += 0.3 * heavy * arc;
      a.legs[front].knee.rotation.x -= 0.18 * arc;
      a.legs[1 - front].hip.rotation.x -= 0.14 * arc;
      a.hips.position.x = (lead ? 1 : -1) * 0.022 * arc;
      a.head.rotation.y = -twist * 0.45;
      a.torso.rotation.z = (lead ? -1 : 1) * 0.06 * arc;
    } else {
      a.head.rotation.y += (0 - a.head.rotation.y) * Math.min(1, dt * 10);
      a.torso.rotation.z = Math.sin(ph) * 0.028 * W;
    }
    a.head.rotation.x =
      (p.pitch - -0.09) * 0.35 * (p.camMode === 'first' ? 0 : 1) * 0.6 -
      R * 0.12;

    /* armed stance overrides both arms */
    if (this.armed && !p.ride) {
      const aim = 1.46 + p.pitch * 0.75;
      shX[1] = aim;
      shY[1] = -0.04;
      shZ[1] = 0.08;
      elX[1] = 0.1 + p.kick * 0.16;
      shX[0] = 0.86;
      shY[0] = 0.34;
      shZ[0] = 0.44;
      elX[0] = 1.5;
      a.hips.position.x = 0;
    }

    for (let i = 0; i < 2; i++) {
      a.arms[i].shoulder.rotation.set(shX[i], shY[i], shZ[i]);
      a.arms[i].elbow.rotation.x = elX[i];
    }

    /* ---- spine / head / hips height */
    a.torso.rotation.x = -lean + this.airW * -0.06 + landW * 0.28;
    a.torso.rotation.y = twist;
    a.hips.rotation.y = twist * 0.4;
    const bob =
      W * (0.032 * Math.sin(ph * 2) * (0.6 + R * 0.6) + 0.006) +
      (1 - W) * Math.sin(this.clock * 1.9) * 0.008;
    const crouch = landW * 0.11 + air * (fall > 0.1 ? 0.03 : 0.01);
    const base = HIPS + bob + lift - crouch;
    a.hips.position.y = base;
    a.torso.position.y = base;
    a.hips.position.x = 0;
    a.head.position.y = 0.56 + (1 - W) * 0.004;

    /* ---- root transform + visibility */
    a.root.visible = !p.ride;
    if (tr && (tr.phase === 'enter' ? tr.t > 0.45 : tr.t < 0.45))
      a.root.visible = false;
    const first = p.camMode === 'first' && !p.ads;
    a.hips.visible = !first;
    a.head.visible = !first;
    a.root.position.copy(p.position);
    a.root.position.y = p.position.y - p.eye;
    a.root.rotation.set(0, p.facing, 0);
    a.gun.visible = this.armed;
    a.flash.visible = p.kick > 0.56;
    this.light.intensity = a.flash.visible ? 14 : 0;
  }

  update(dt) {
    const { p, actor: a } = this;
    this.clock += dt;
    this.fx.tick(dt);
    this.fleet.tick(dt, this.pipeline.params.emissive);
    this.cool -= dt;
    this.window -= dt;
    this.hit -= dt;
    p.kick = Math.max(0, p.kick - dt * 7);

    const speed = p.mode === 'car' ? 0 : Math.hypot(p.velocity.x, p.velocity.z);
    const moving = speed > 0.3;
    this.phase += dt * (moving ? 4.4 + speed * 0.62 : 0);

    /* --- attack input */
    let fire = false;
    const canAct =
      !p.ride && !p.transition && this.hud.el.sheet.hidden;
    if (canAct && (this.held || this.queued > 0) && this.cool <= 0) {
      this.queued = 0;
      this.attacks++;
      if (this.armed) {
        this.cool = 0.2;
        p.kick = 1;
        fire = true;
        this.startPunch(0.24, 3);
      } else {
        this.chain = this.window > 0 ? (this.chain + 1) % 3 : 0;
        this.window = 0.9;
        this.cool = this.chain === 2 ? 0.5 : 0.32;
        this.startPunch(this.chain === 2 ? 0.44 : 0.3, this.chain);
      }
    }
    this.queued = Math.max(0, (this.queued || 0) - dt);
    const prev = this.punchT;
    this.punchT = Math.max(0, this.punchT - dt);
    const impactAt = this.punchDur * 0.45;
    const impact = prev > impactAt && this.punchT <= impactAt;
    if (fire || impact) this.strike(fire);

    this.pose_character(dt);

    /* --- readout */
    const { car, d } = this.nearest(),
      bar = this.bar;
    bar.classList.toggle('driving', !!p.ride);
    bar.classList.toggle('ads', p.ads);
    bar.classList.toggle('hit', this.hit > 0);
    bar.classList.toggle('armed', this.armed);
    bar.hidden = !this.hud.el.sheet.hidden;
    const c = p.ride || car;
    const mode =
      t(this.armed ? 'm2.gun' : 'm2.fist') + (p.ads ? '  ' + p.zoom + '×' : '');
    const label =
      (p.ride ? '' : mode) +
      (c
        ? (p.ride ? '' : '  ·  ') +
          t('m2.car' + c.type) +
          (p.ride ? '' : d <= 3.2 ? '  [V]' : '  ' + Math.ceil(d) + ' m')
        : '');
    const out = bar.querySelector('output');
    if (out.textContent !== label) out.textContent = label;
    this.nearCar = { car, d };
  }
}
