/**
 * Terrain — height field derived from the OSM coastline.
 *
 * Busan's coast is the only elevation reference we have (no DEM in M1), so the
 * ground is built as: sea level 0 → sand strip → 0–60 m urban shelf → hills that
 * climb as the distance inland grows (the 산복도로 slope behind 광안리/해운대).
 * Everything (roads, buildings, the player) samples the same field, so nothing
 * floats or sinks.
 */
import * as THREE from 'three';

const smoothstep = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export class Terrain {
  constructor(worldData, o = {}) {
    this.extent = o.extent;
    this.segs = o.segments ?? 192;
    this.segments = [];
    for (const line of worldData.coast) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i];
        const b = line[i + 1];
        this.segments.push([a[0], a[1], b[0], b[1]]);
      }
    }
    // calibrate which side of the coastline is land
    const probe = o.landAnchor ?? { x: 0, z: -900 };
    const s = this._nearest(probe.x, probe.z);
    this.landSign = Math.sign(s.cross) || 1;
    this.landAnchor = probe;

    const { minX, maxX, minZ, maxZ } = this.extent;
    this.width = maxX - minX;
    this.depth = maxZ - minZ;
    this.dx = this.width / this.segs;
    this.dz = this.depth / this.segs;
    this.field = new Float32Array((this.segs + 1) * (this.segs + 1));
    this.land = new Uint8Array((this.segs + 1) * (this.segs + 1));
    this.shoreDist = new Float32Array((this.segs + 1) * (this.segs + 1));
    this._buildField();
  }

  _nearest(x, z) {
    let best = 1e18;
    let cross = 0;
    for (let i = 0; i < this.segments.length; i++) {
      const [ax, az, bx, bz] = this.segments[i];
      const vx = bx - ax;
      const vz = bz - az;
      const wx = x - ax;
      const wz = z - az;
      const len2 = vx * vx + vz * vz || 1;
      let t = (wx * vx + wz * vz) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = ax + vx * t;
      const pz = az + vz * t;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < best) {
        best = d2;
        cross = vx * wz - vz * wx;
      }
    }
    return { d: Math.sqrt(best), cross };
  }

  _sampleRaw(x, z) {
    const n = this._nearest(x, z);
    const isLand = Math.sign(n.cross) === this.landSign || n.d < 6;
    return { d: n.d, isLand };
  }

  _height(x, z, d, isLand) {
    if (!isLand) return -6;
    const hill = smoothstep((d - 240) / 1500) * 78 + smoothstep((d - 1500) / 2800) * 46;
    const noise = 2.1 * Math.sin(x * 0.0021 + z * 0.0013) + 1.4 * Math.cos(z * 0.0027 - x * 0.0011);
    const fade = Math.min(1, d / 320);
    const beach = 0.9 * (1 - smoothstep(d / 70));
    return 0.35 + beach * 0.4 + hill + noise * fade;
  }

  _buildField() {
    const n = this.segs + 1;
    for (let j = 0; j < n; j++) {
      const z = this.extent.minZ + j * this.dz;
      for (let i = 0; i < n; i++) {
        const x = this.extent.minX + i * this.dx;
        const s = this._sampleRaw(x, z);
        const k = j * n + i;
        this.land[k] = s.isLand ? 1 : 0;
        this.shoreDist[k] = s.d;
        this.field[k] = this._height(x, z, s.d, s.isLand);
      }
    }
  }

  _bilinear(arr, x, z) {
    const n = this.segs + 1;
    const fx = (x - this.extent.minX) / this.dx;
    const fz = (z - this.extent.minZ) / this.dz;
    const i0 = Math.max(0, Math.min(this.segs - 1, Math.floor(fx)));
    const j0 = Math.max(0, Math.min(this.segs - 1, Math.floor(fz)));
    const tx = Math.min(1, Math.max(0, fx - i0));
    const tz = Math.min(1, Math.max(0, fz - j0));
    const a = arr[j0 * n + i0];
    const b = arr[j0 * n + i0 + 1];
    const c = arr[(j0 + 1) * n + i0];
    const d = arr[(j0 + 1) * n + i0 + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  heightAt(x, z) {
    return this._bilinear(this.field, x, z);
  }

  landAt(x, z) {
    return this._bilinear(this.land, x, z) > 0.5;
  }

  shoreAt(x, z) {
    return this._bilinear(this.shoreDist, x, z);
  }

  buildMesh() {
    const n = this.segs + 1;
    const geo = new THREE.PlaneGeometry(this.width, this.depth, this.segs, this.segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cx = this.extent.minX + this.width / 2;
    const cz = this.extent.minZ + this.depth / 2;
    const c = new THREE.Color();
    const sand = new THREE.Color(0xc7b189);
    const urban = new THREE.Color(0x5c6066);
    const green = new THREE.Color(0x3f5137);
    const rock = new THREE.Color(0x4e5256);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx;
      const z = pos.getZ(i) + cz;
      const h = this.heightAt(x, z);
      pos.setY(i, h);
      pos.setX(i, x - 0);
      pos.setZ(i, z - 0);
      const d = this.shoreAt(x, z);
      const land = this.landAt(x, z);
      if (!land) {
        c.setHex(0x1b2b36);
      } else {
        const sandMix = 1 - smoothstep(d / 70);
        const greenMix = smoothstep((d - 500) / 1800) * 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(x * 0.004 + z * 0.003));
        c.copy(urban).lerp(green, Math.min(1, greenMix));
        if (h > 55) c.lerp(rock, smoothstep((h - 55) / 45) * 0.6);
        c.lerp(sand, sandMix);
      }
      const shade = 0.92 + 0.08 * Math.sin(x * 0.01) * Math.cos(z * 0.011);
      colors[i * 3] = c.r * shade;
      colors[i * 3 + 1] = c.g * shade;
      colors[i * 3 + 2] = c.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.22,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'terrain';
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}
