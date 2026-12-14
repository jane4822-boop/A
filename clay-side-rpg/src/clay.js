/**
 * clay.js — the clay/plasticine look, kept in its own module (as requested for
 * the wider project: `clay-material.js` split).
 *
 * The look is built from three cheap layers, no custom shader programs:
 *   1. hand-formed geometry  → p-norm "super blobs" + seeded vertex lumps
 *   2. matte material        → roughness 0.66-0.8, metalness 0, warm fake SSS
 *   3. micro surface         → procedural normal + roughness maps (canvas)
 *
 * That keeps every material a stock MeshStandardMaterial, so the shared
 * render-pipeline (height fog injection via onBeforeCompile) can patch it
 * without fighting a second onBeforeCompile hook.
 */
import * as THREE from 'three';

export const PALETTE = {
  grass: 0x8ec96b, grassDark: 0x6fae59, grassLight: 0xa8d97f,
  soil: 0x9a6141, soilDark: 0x74452f, rock: 0x93a0a8, rockDark: 0x76838c,
  sand: 0xe4cfa4, cream: 0xf6e8cd, wood: 0xb1794c, woodDark: 0x8a5a37,
  skin: 0xf2c39c, skinDark: 0xd99f78, hair: 0x4a3b3a,
  cloth: 0x4f7fd8, clothDark: 0x3b62ad, scarf: 0xe2604f,
  metal: 0xc9d4de, gold: 0xe6b558,
  slime: 0x8fd9b6, slimeDark: 0x59b392,
  goblin: 0x9cc06a, goblinDark: 0x729a47,
  golem: 0xa89783, golemDark: 0x7f6f5e, eye: 0xffcf5c,
  portal: 0x8fe3ff, magic: 0xa9d8ff, boss: 0xc4a58a,
  water: 0x63c6e8, star: 0xffe58a,
};

/* ────────────────────────── seeded value noise ────────────────────────── */

function hash3(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * xf;
  const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * xf;
  const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * xf;
  const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * xf;
  const y0 = x00 + (x10 - x00) * yf;
  const y1 = x01 + (x11 - x01) * yf;
  return y0 + (y1 - y0) * zf;
}

export function fbm3(x, y, z, oct = 3) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x, y, z);
    n += a;
    x *= 2.03; y *= 2.01; z *= 1.97; a *= 0.5;
  }
  return s / n;
}

/* ─────────────────────────── clay micro textures ─────────────────────── */

let _normalTex = null;
let _roughTex = null;

function tileableNoise(size, freq, seed, oct) {
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // periodic coordinates keep the tile seamless
      const u = (x / size), v = (y / size);
      let val = 0, amp = 0.5, tot = 0, f = freq;
      for (let o = 0; o < oct; o++) {
        // sample a torus-like 4D-ish noise through two pairs of sines
        const nx = Math.cos(u * Math.PI * 2 * f) * f * 0.35 + seed;
        const ny = Math.sin(u * Math.PI * 2 * f) * f * 0.35 + seed * 1.7;
        const nz = Math.cos(v * Math.PI * 2 * f) * f * 0.35 + v * f;
        const nw = Math.sin(v * Math.PI * 2 * f) * f * 0.35 + seed * 2.3;
        val += amp * vnoise(nx + nw * 0.35, ny + nz * 0.35, nz - ny * 0.2);
        tot += amp;
        amp *= 0.52; f *= 2.0;
      }
      out[y * size + x] = val / tot;
    }
  }
  return out;
}

export function clayNormalTexture(size = 256) {
  if (_normalTex) return _normalTex;
  const h = tileableNoise(size, 5, 3.17, 4);
  const data = new Uint8Array(size * size * 4);
  const strength = 2.1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const l = h[y * size + ((x - 1 + size) % size)];
      const r = h[y * size + ((x + 1) % size)];
      const d = h[((y - 1 + size) % size) * size + x];
      const u = h[((y + 1) % size) * size + x];
      let nx = (l - r) * strength;
      let ny = (d - u) * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      data[i * 4 + 0] = (nx * 0.5 + 0.5) * 255;
      data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      data[i * 4 + 2] = (nz * 0.5 + 0.5) * 255;
      data[i * 4 + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 2.2);
  tex.needsUpdate = true;
  tex.colorSpace = THREE.NoColorSpace;
  _normalTex = tex;
  return tex;
}

export function clayRoughTexture(size = 256) {
  if (_roughTex) return _roughTex;
  const h = tileableNoise(size, 7, 8.4, 3);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = 176 + (h[i] - 0.5) * 74; // 0.55–0.86 roughness
    data[i * 4 + 0] = data[i * 4 + 1] = data[i * 4 + 2] = Math.max(0, Math.min(255, v));
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.6, 1.6);
  tex.needsUpdate = true;
  _roughTex = tex;
  return tex;
}

/* ─────────────────────────────── materials ────────────────────────────── */

const _cache = new Map();

/**
 * Matte clay. `warm` adds the faint "light bleeds through" fake SSS.
 */
export function clayMaterial(color, o = {}) {
  const key = [color, o.rough, o.emissive, o.flat, o.opacity, o.metal].join('|');
  if (!o.unique && _cache.has(key)) return _cache.get(key);
  const c = new THREE.Color(color);
  const em = new THREE.Color(color).multiplyScalar(o.emissive ?? 0.10);
  const m = new THREE.MeshStandardMaterial({
    color: c,
    roughness: o.rough ?? 0.74,
    metalness: o.metal ?? 0.0,
    normalMap: o.noNormal ? null : clayNormalTexture(),
    normalScale: new THREE.Vector2(o.normalScale ?? 0.34, o.normalScale ?? 0.34),
    roughnessMap: o.noNormal ? null : clayRoughTexture(),
    emissive: em,
    flatShading: !!o.flat,
    transparent: (o.opacity ?? 1) < 1,
    opacity: o.opacity ?? 1,
    vertexColors: !!o.vertexColors,
  });
  m.envMapIntensity = o.envMapIntensity ?? 0.55;
  if (o.depthWrite === false) m.depthWrite = false;
  if (!o.unique) _cache.set(key, m);
  return m;
}

export function glowMaterial(color, opacity = 0.85) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
}

/* ──────────────────────────────── geometry ────────────────────────────── */

/**
 * p-norm super blob: p=2 is a sphere, p≈4..7 a soft clay block with
 * rounded corners. Built on a sphere so UVs and indices come for free.
 */
export function superBlob(a, b, c, p = 4.2, uSeg = 24, vSeg = 16) {
  const geo = new THREE.SphereGeometry(1, uSeg, vSeg);
  const pos = geo.attributes.position;
  const d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i);
    if (d.lengthSq() < 1e-12) continue;
    d.normalize();
    const r = Math.pow(
      Math.pow(Math.abs(d.x) / a, p) + Math.pow(Math.abs(d.y) / b, p) + Math.pow(Math.abs(d.z) / c, p),
      -1 / p
    );
    pos.setXYZ(i, d.x * r, d.y * r, d.z * r);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Push vertices along their normals with fbm noise — "made by hand". */
export function lumpify(geo, amp = 0.04, freq = 3.2, seed = 1.7) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    const k = (fbm3(v.x * freq + seed, v.y * freq - seed, v.z * freq + seed * 0.5, 3) - 0.5) * 2;
    const s = 1 + (amp * k) / Math.max(0.15, v.length());
    pos.setXYZ(i, v.x * s, v.y * s, v.z * s);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function blob(a, b, c, o = {}) {
  const geo = superBlob(a, b, c, o.p ?? 4.2, o.uSeg ?? 24, o.vSeg ?? 16);
  if (o.lump !== 0) lumpify(geo, o.lump ?? 0.035, o.freq ?? 3.1, o.seed ?? 1.9);
  return geo;
}

export function ball(r, o = {}) {
  const geo = new THREE.SphereGeometry(1, o.wSeg ?? 20, o.hSeg ?? 14);
  if (o.lump !== 0) lumpify(geo, o.lump ?? 0.02, 3.6, o.seed ?? 2.3);
  geo.scale(r, r * (o.squash ?? 1), r * (o.squashZ ?? 1));
  geo.computeBoundingSphere();
  return geo;
}

export function capsule(r, len, o = {}) {
  const geo = new THREE.CapsuleGeometry(r, len, o.capSeg ?? 6, o.radSeg ?? 14);
  if (o.lump !== 0) lumpify(geo, o.lump ?? 0.012, 4.4, o.seed ?? 0.7);
  return geo;
}

export function cylinder(rt, rb, h, o = {}) {
  return new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 16, o.hSeg ?? 1, !!o.open);
}

export function torus(r, tube, o = {}) {
  return new THREE.TorusGeometry(r, tube, o.tSeg ?? 10, o.rSeg ?? 28, o.arc ?? Math.PI * 2);
}

/** Small helper: mesh + material + shadow flags in one line. */
export function part(geo, mat, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.receive !== false;
  if (o.pos) m.position.set(o.pos[0], o.pos[1], o.pos[2] ?? 0);
  if (o.rot) m.rotation.set(o.rot[0] ?? 0, o.rot[1] ?? 0, o.rot[2] ?? 0);
  if (o.scale) {
    if (Array.isArray(o.scale)) m.scale.set(o.scale[0], o.scale[1], o.scale[2] ?? 1);
    else m.scale.setScalar(o.scale);
  }
  if (o.name) m.name = o.name;
  return m;
}

/** Soft contact shadow disc (used under objects that float a little). */
export function shadowDisc(r, opacity = 0.22) {
  const geo = new THREE.CircleGeometry(r, 20);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x2a1d16, transparent: true, opacity, depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 1;
  return m;
}

export function disposeClayCache() {
  _cache.clear();
  if (_normalTex) { _normalTex.dispose(); _normalTex = null; }
  if (_roughTex) { _roughTex.dispose(); _roughTex = null; }
}
