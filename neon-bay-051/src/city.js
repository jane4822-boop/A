import { contacts } from './hits.js';
import * as T from 'three';
import { part, paint, glow, fleet } from './fleet.js';
import { t } from './i18n.js';
const V = T.Vector3;
function joint(parent, x, y, z) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function character(scene) {
  const root = joint(scene, 0, 0, 0),
    upper = joint(root, 0, 1, 0);
  const coat = paint(0x194460),
    pants = paint(0x171c2d),
    hair = paint(0x211622),
    skin = paint(0xc68b69),
    trim = glow(0x31f4de, 1.6);
  const round = new T.SphereGeometry(1, 14, 10);
  part(upper, coat, 0, 0.24, 0, 0.46, 0.61, 0.29);
  part(upper, trim, 0, 0.36, 0.15, 0.41, 0.037, 0.012);
  part(upper, pants, 0, 0.5, 0.11, 0.25, 0.13, 0.13, round);
  part(upper, skin, 0, 0.72, 0, 0.146, 0.19, 0.15, round);
  part(upper, hair, 0, 0.8, 0.029, 0.16, 0.14, 0.16, round);
  part(upper, pants, 0, 0.85, -0.12, 0.31, 0.05, 0.26);
  const arms = [],
    legs = [];
  for (const side of [-1, 1]) {
    const leg = joint(root, 0.125 * side, 0.95, 0);
    part(leg, pants, 0, -0.41, 0, 0.194, 0.84, 0.235);
    part(leg, coat, 0, -0.855, -0.052, 0.21, 0.15, 0.34);
    part(leg, trim, 0, -0.927, -0.05, 0.21, 0.035, 0.34);
    legs.push(leg);
    const arm = joint(upper, side * 0.292, 0.425, 0);
    part(arm, coat, 0, -0.17, 0, 0.159, 0.38, 0.185);
    const elbow = joint(arm, 0, -0.35, 0);
    part(elbow, coat, 0, -0.14, 0, 0.14, 0.3, 0.15);
    part(elbow, skin, 0, -0.34, 0, 0.085, 0.106, 0.09, round);
    arms.push({ arm, elbow });
  }
  const gun = joint(arms[1].elbow, 0, -0.34, 0);
  gun.rotation.x = -Math.PI / 2;
  part(gun, pants, 0, 0.075, -0.095, 0.105, 0.128, 0.4);
  part(gun, trim, 0, 0.142, -0.11, 0.028, 0.012, 0.18);
  part(gun, hair, 0, -0.042, 0, 0.08, 0.22, 0.085);
  const tip = joint(gun, 0, 0.075, -0.31);
  const flash = part(
    tip,
    glow(0xffba46, 12),
    0,
    0,
    -0.1,
    0.088,
    0.091,
    0.22,
    round,
  );
  return { root, upper, arms, legs, gun, tip, flash };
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
      chain: 0,
      cool: 0,
      swing: 0,
      window: 0,
      hit: 0,
      held: false,
      armed: false,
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
  board() {
    const p = this.p;
    if (p.ride) {
      const c = p.ride;
      p.position
        .set(-c.w / 2 - 1, 0, 0)
        .applyQuaternion(c.root.quaternion)
        .add(c.root.position);
      p.ride = null;
      p.mode = 'walk';
    } else {
      const { car, d } = this.nearest();
      if (!car || d > 3) return;
      p.ride = car;
      car.dir = 0;
      p.mode = 'car';
      p.position.copy(car.root.position);
      p.yaw = car.root.rotation.y;
    }
    this.queued = 0;
    this.held = p.ads = false;
    this.swing = this.cool = p.speed = p.kick = 0;
    p.pitch = -0.12;
    p.position.y =
      this.p.terrain.heightAt(p.position.x, p.position.z) +
      (p.ride ? 1.15 : 1.72);
  }
  bind() {
    const p = this.p,
      el = p.domElement,
      bar = document.createElement('div');
    bar.className = 'm2';
    this.hud.root.append(bar);
    bar.innerHTML =
      '<div class="ret"></div><output></output><nav><button id="swap"></button><button id="aim"></button><button id="board"></button><button id="fire"></button></nav>';
    this.bar = bar;
    const btn = (id) => bar.querySelector('#' + id);
    const aim = () => {
      if (!p.ride) {
        p.ads = !p.ads;
        this.armed = true;
        this.swing = 0;
      }
    };
    const swap = () => {
      if (!p.ride) {
        this.armed = !this.armed;
        p.ads = false;
        this.swing = 0;
      }
    };
    btn('aim').onclick = aim;
    btn('swap').onclick = swap;
    btn('board').onclick = () => this.board();
    const labels = () => {
      for (const k of ['aim', 'swap', 'fire'])
        btn(k).textContent = t('m2.' + k);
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
      if (e.button === 0) this.begin(e);
    });
    el.addEventListener('auxclick', (e) => e.preventDefault());
    el.addEventListener(
      'wheel',
      (e) => {
        if (!p.ads) return;
        e.preventDefault();
        p.zoom = T.MathUtils.clamp(p.zoom - Math.sign(e.deltaY) * 0.25, 1, 3);
      },
      { passive: false },
    );
    btn('fire').onpointerdown = (e) => {
      e.preventDefault();
      btn('fire').setPointerCapture(e.pointerId);
      this.begin(e);
    };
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
    for (const event of ['blur', 'resize', 'orientationchange', 'touchcancel'])
      window.addEventListener(event, reset);
    document.addEventListener('visibilitychange', reset);
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) reset();
    });
  }
  begin(e) {
    if (this.p.ride || !this.hud.el.sheet.hidden) return;
    this.pointer = e.pointerId;
    this.held = true;
    this.queued = 0.14;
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
    const ray = new T.Raycaster(from, dir, 0, ranged ? 160 : 1.66);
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
  }
  update(dt) {
    const { p, actor: a } = this;
    this.fx.tick(dt);
    this.fleet.tick(dt, this.pipeline.params.emissive);
    this.cool -= dt;
    this.window -= dt;
    this.hit -= dt;
    p.kick = Math.max(0, p.kick - dt * 7);
    let fire = false;
    if (
      !p.ride &&
      (this.held || this.queued > 0) &&
      this.cool <= 0 &&
      this.hud.el.sheet.hidden
    ) {
      this.queued = 0;
      if (this.armed) {
        this.cool = 0.21;
        p.kick = 1;
        fire = true;
      } else {
        this.chain = this.window > 0 ? (this.chain + 1) % 3 : 0;
        this.window = 0.85;
        this.cool = this.chain === 2 ? 0.55 : 0.35;
        this.swing = 0.32;
      }
    }
    this.queued = Math.max(0, (this.queued || 0) - dt);
    const impact = this.swing > 0.16 && this.swing - dt <= 0.16;
    this.swing = Math.max(0, this.swing - dt);
    const punch = Math.sin((Math.PI * this.swing) / 0.32);
    const walk = Math.min(
      1,
      Math.abs(p.speed) / 4 + Math.abs(p.moveInput.side),
    );
    this.phase += dt * (7 + walk * 3);
    const step = Math.sin(this.phase) * walk;
    const first = p.camMode === 'first' && !p.ads;
    a.root.visible = !p.ride;
    for (const child of a.upper.children)
      child.visible = !first || child.isGroup;
    for (const leg of a.legs) leg.visible = !first;
    a.upper.position.y = 1;

    a.root.position.copy(p.position);
    a.root.position.y -= 1.56;
    a.root.rotation.y = p.yaw;
    if (first) {
      a.root.position.copy(p.position);
      a.root.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
      a.root.translateY(-1.65);
      a.root.translateZ(-0.13);
    } else a.root.rotation.x = 0;
    a.upper.position.y = 1 + 0.036 * Math.abs(step);
    a.upper.rotation.y =
      (this.chain === 1 ? -1 : 1) * punch * (this.chain === 2 ? 0.92 : 0.52);
    a.upper.rotation.x = -0.16 * punch;
    a.arms.forEach(({ arm, elbow }, i) => {
      const side = i ? 1 : -1,
        reach = i === (this.chain === 1 ? 0 : 1) ? punch : 0;
      a.legs[i].rotation.x = side * step * 0.56;
      arm.rotation.x = this.armed
        ? 1.49 + (first ? 0 : p.pitch) + p.kick * 0.13
        : 0.18 - side * step * 0.32 + reach * 1.27;
      arm.rotation.y = this.armed ? (i ? 0.12 : -0.63) : side * reach * 0.18;
      elbow.rotation.x = this.armed ? 0.09 : 0.7 - 0.64 * reach;
    });
    a.gun.visible = this.armed;
    a.flash.visible = p.kick > 0.56;
    this.light.intensity = a.flash.visible ? 14 : 0;
    if (fire || impact) this.strike(fire);
    const { car, d } = this.nearest(),
      bar = this.bar;
    bar.classList.toggle('driving', !!p.ride);
    bar.classList.toggle('ads', p.ads);
    bar.classList.toggle('hit', this.hit > 0);
    bar.classList.toggle('armed', this.armed);
    bar.hidden = !this.hud.el.sheet.hidden;
    const label = (q, v) => {
      const node = bar.querySelector(q);
      if (node.textContent !== v) node.textContent = v;
    };
    label('#board', t(p.ride ? 'm2.exit' : 'm2.enter'));
    const c = p.ride || car;
    const mode =
      t(this.armed ? 'm2.gun' : 'm2.fist') + (p.ads ? '  ' + p.zoom + '×' : '');
    label(
      'output',
      (p.ride ? '' : mode) +
        (c
          ? (p.ride ? '' : '  ·  ') +
            t('m2.car' + c.type) +
            (p.ride ? '' : d <= 3 ? '  [V]' : '  ' + Math.ceil(d) + ' m')
          : ''),
    );
  }
}
