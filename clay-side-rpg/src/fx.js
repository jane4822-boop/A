/**
 * fx.js — impact feedback: clay shards, slash arcs, damage popups, dust,
 * ground rings and the level-up burst. Kept in one place so every hit draws
 * from the same 6-layer "feel" budget (hitstop and shake live in game.js).
 */
import * as THREE from 'three';
import { clayMaterial } from './clay.js';
import { getViewportSize } from './config.js';

const TMP = new THREE.Vector3();

export class FX {
  constructor(scene, camera, popupRoot) {
    this.scene = scene;
    this.camera = camera;
    this.popupRoot = popupRoot;
    this._initShards();
    this._initSlashes();
    this.rings = [];
    this.popups = [];
    this.puffs = [];
    this.time = 0;
  }

  /* ───────────────────────── clay shards ───────────────────────── */
  _initShards() {
    const N = 260;
    this.shardN = N;
    const geo = new THREE.TetrahedronGeometry(0.11, 0);
    const mat = clayMaterial(0xffffff, { rough: 0.85, emissive: 0.18, noNormal: true });
    this.shardMesh = new THREE.InstancedMesh(geo, mat, N);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.castShadow = false;
    this.shardMesh.receiveShadow = false;
    this.shardMesh.frustumCulled = false;
    this.shardMesh.count = N;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) {
      this.shardMesh.setMatrixAt(i, zero);
      this.shardMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.shardMesh);

    this.sp = [];   // position
    this.sv = [];   // velocity
    this.sr = [];   // rotation
    this.st = [];   // life (0 = free)
    this.smax = [];
    this.sd = [];   // drag
    this.ss = [];   // scale
    for (let i = 0; i < N; i++) {
      this.sp.push(new THREE.Vector3());
      this.sv.push(new THREE.Vector3());
      this.sr.push(new THREE.Vector3());
      this.st.push(0);
      this.smax.push(1);
      this.sd.push(1);
      this.ss.push(1);
    }
    this.shardCursor = 0;
    this._m4 = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  shards(pos, count = 12, color = 0x9ad6a0, power = 1, spreadZ = 0.6) {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.shardCursor = (this.shardCursor + 1) % this.shardN;
      this.sp[i].set(pos.x + (Math.random() - 0.5) * 0.4, pos.y + (Math.random() - 0.5) * 0.4, pos.z + (Math.random() - 0.5) * spreadZ);
      this.sv[i].set(
        (Math.random() - 0.5) * 5.5 * power,
        (0.6 + Math.random() * 1.4) * 3.4 * power,
        (Math.random() - 0.5) * 2.6
      );
      this.sr[i].set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.st[i] = 0.0001;
      this.smax[i] = 0.45 + Math.random() * 0.5;
      this.ss[i] = (0.55 + Math.random() * 0.9) * Math.min(1.6, 0.8 + power * 0.35);
      this.sd[i] = 0.6 + Math.random() * 1.4;
      const jitter = 0.86 + Math.random() * 0.28;
      this.shardMesh.setColorAt(i, c.clone().multiplyScalar(jitter));
    }
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
  }

  /* ───────────────────────── slash arcs ───────────────────────── */
  _initSlashes() {
    this.slashes = [];
    this.slashPool = [];
    const geo = new THREE.RingGeometry(0.95, 1.16, 26, 1, -0.7, 1.35);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.renderOrder = 4;
      this.scene.add(m);
      this.slashPool.push(m);
    }
    this.slashCursor = 0;
  }

  slash(x, y, facing, kind = 0, color = 0xbfe6ff, scale = 1) {
    const m = this.slashPool[this.slashCursor = (this.slashCursor + 1) % this.slashPool.length];
    m.visible = true;
    m.position.set(x, y, 0.4);
    const s0 = scale * 0.78;
    m.rotation.set(0, 0, kind === 1 ? Math.PI * 0.75 : kind === 2 ? Math.PI * 0.35 : -0.4);
    m.scale.set(s0 * facing, s0, s0);
    m.material.color.setHex(color);
    m.material.opacity = 0.38;
    m.userData.life = 0;
    m.userData.max = kind === 2 ? 0.28 : 0.2;
    m.userData.spin = facing * (kind === 1 ? -7 : 7);
    m.userData.facing = facing;
    m.userData.s0 = s0;
    this.slashes.push(m);
  }

  /* ───────────────────────── damage popups ─────────────────────── */
  popup(text, worldPos, o = {}) {
    const el = document.createElement('div');
    el.className = 'pop' + (o.crit ? ' crit' : '') + (o.kind ? ' ' + o.kind : '');
    el.textContent = text;
    this.popupRoot.appendChild(el);
    const p = {
      el,
      pos: worldPos.clone(),
      life: 0,
      max: o.max ?? 0.85,
      rise: o.rise ?? 1.5,
      drift: (Math.random() - 0.5) * (o.drift ?? 1.4),
      scale0: o.scale ?? 1,
    };
    el.style.opacity = '0';
    this.popups.push(p);
    if (this.popups.length > 26) {
      const old = this.popups.shift();
      old.el.remove();
    }
  }

  /* ───────────────────────── ground rings ──────────────────────── */
  ring(pos, o = {}) {
    const geo = new THREE.RingGeometry(0.6, 1.0, 40);
    const mat = new THREE.MeshBasicMaterial({
      color: o.color ?? 0x9fe0ff, transparent: true, opacity: 0.9, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    const m = new THREE.Mesh(geo, mat);
    if (o.flat !== false) m.rotation.x = -Math.PI / 2;
    m.position.copy(pos);
    m.renderOrder = 3;
    this.scene.add(m);
    const r = { m, life: 0, max: o.max ?? 0.6, from: o.from ?? 0.6, to: o.to ?? 4.4, spin: o.spin ?? 0 };
    this.rings.push(r);
    return r;
  }

  dust(pos, count = 7, color = 0xdccfb6) {
    for (let i = 0; i < count; i++) {
      const geo = new THREE.SphereGeometry(0.16 + Math.random() * 0.12, 8, 6);
      const mat = clayMaterial(color, { rough: 0.95, emissive: 0.25, unique: true });
      mat.transparent = true;
      mat.opacity = 0.7;
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.7, Math.random() * 0.3, (Math.random() - 0.5) * 0.5));
      m.castShadow = false;
      this.scene.add(m);
      const v = new THREE.Vector3((Math.random() - 0.5) * 2.4, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 0.8);
      this.puffs.push({ m, v, life: 0, max: 0.5 + Math.random() * 0.35 });
    }
  }

  levelUp(pos) {
    this.ring(pos.clone().setY(0.06), { color: 0xffe08a, from: 0.4, to: 5.2, max: 0.85 });
    this.ring(pos.clone().setY(0.06), { color: 0xffffff, from: 0.2, to: 3.4, max: 0.55 });
    // rising light column
    const geo = new THREE.CylinderGeometry(0.45, 0.62, 5.2, 18, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe6a8, transparent: true, opacity: 0.55, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos).setY(2.4);
    this.scene.add(m);
    this.puffs.push({ m, v: new THREE.Vector3(0, 0.6, 0), life: 0, max: 0.7, column: true });
    this.shards(pos.clone().setY(1.0), 18, 0xffe08a, 1.2);
  }

  /* ───────────────────────────── update ────────────────────────── */
  update(dt) {
    this.time += dt;

    // shards
    const g = 26;
    for (let i = 0; i < this.shardN; i++) {
      if (this.st[i] <= 0) continue;
      this.st[i] += dt;
      const life = this.st[i];
      if (life > this.smax[i]) {
        this.st[i] = 0;
        this.shardMesh.setMatrixAt(i, this._m4.makeScale(0, 0, 0));
        continue;
      }
      const p = this.sp[i], v = this.sv[i];
      v.y -= g * dt;
      v.multiplyScalar(1 - this.sd[i] * dt * 0.6);
      p.addScaledVector(v, dt);
      if (p.y < 0.05) { p.y = 0.05; v.y *= -0.35; v.x *= 0.7; v.z *= 0.7; }
      const rot = this.sr[i];
      rot.x += dt * 6; rot.y += dt * 4.2;
      const k = 1 - life / this.smax[i];
      const s = this.ss[i] * Math.max(0.001, k);
      this._q.setFromEuler(this._e.set(rot.x, rot.y, rot.z));
      this._s.set(s, s, s);
      this._m4.compose(p, this._q, this._s);
      this.shardMesh.setMatrixAt(i, this._m4);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;

    // slashes
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const m = this.slashes[i];
      m.userData.life += dt;
      const k = m.userData.life / m.userData.max;
      if (k >= 1) {
        m.visible = false;
        m.material.opacity = 0;
        this.slashes.splice(i, 1);
        continue;
      }
      m.material.opacity = 0.38 * (1 - k) * (1 - k * 0.3);
      const s = m.userData.s0 * (1 + k * 0.35);
      m.scale.set(s * m.userData.facing, s, s);
      m.rotation.z += m.userData.spin * dt;
    }

    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const k = Math.min(1, r.life / r.max);
      const s = r.from + (r.to - r.from) * (1 - Math.pow(1 - k, 2.2));
      r.m.scale.setScalar(s);
      r.m.rotation.z += r.spin * dt;
      r.m.material.opacity = 0.9 * (1 - k);
      if (k >= 1) {
        this.scene.remove(r.m);
        r.m.geometry.dispose();
        r.m.material.dispose();
        this.rings.splice(i, 1);
      }
    }

    // dust / puffs
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const d = this.puffs[i];
      d.life += dt;
      const k = d.life / d.max;
      if (k >= 1) {
        this.scene.remove(d.m);
        if (!d.column) { d.m.geometry.dispose(); d.m.material.dispose(); }
        this.puffs.splice(i, 1);
        continue;
      }
      d.m.position.addScaledVector(d.v, dt);
      d.v.multiplyScalar(1 - dt * 1.6);
      if (d.column) {
        d.m.material.opacity = 0.55 * (1 - k);
        d.m.scale.set(1 + k * 0.5, 1 + k * 0.3, 1 + k * 0.5);
      } else {
        d.m.scale.setScalar(1 + k * 1.3);
        d.m.material.opacity = 0.7 * (1 - k);
      }
    }

    // damage popups (screen space)
    const { w, h } = getViewportSize();
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) { p.el.remove(); this.popups.splice(i, 1); continue; }
      TMP.copy(p.pos);
      TMP.y += p.rise * Math.min(1, k * 1.6);
      TMP.x += p.drift * k;
      TMP.project(this.camera);
      const sx = (TMP.x * 0.5 + 0.5) * w;
      const sy = (-TMP.y * 0.5 + 0.5) * h;
      const s = p.scale0 * (1 + Math.max(0, 0.25 - k) * 1.6);
      p.el.style.transform = `translate(-50%,-50%) translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) scale(${s.toFixed(3)})`;
      p.el.style.opacity = String(Math.min(1, (1 - k) * 2.4));
    }
  }
}
