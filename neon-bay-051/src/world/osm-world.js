/**
 * World builder — real Busan coordinates.
 *
 * Input: data/world.json (OpenStreetMap ODbL coastline + roads + bridge geometry,
 * VWorld 실측 건물 29,346동 / 도로명 / 주요 지점).
 * Output: one Object3D with a handful of draw calls:
 *   terrain (1) · sea (1) · roads (1 merged) · buildings (1 InstancedMesh) ·
 *   bridge (deck + towers + cables) · edge lights
 */
import * as THREE from 'three';
import { Terrain } from './terrain.js';

const smoothstep = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/* ---------------------------------------------------------------- textures */

function canvasTexture(size, draw, { wrapS = THREE.RepeatWrapping, wrapT = THREE.RepeatWrapping } = {}) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function asphaltTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#6d7178';
    ctx.fillRect(0, 0, s, s);
    const img = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = 18 * (Math.random() - 0.5);
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    // edge lines
    ctx.fillStyle = 'rgba(226,226,214,0.85)';
    ctx.fillRect(4, 0, 3, s);
    ctx.fillRect(s - 7, 0, 3, s);
    // dashed centre line
    ctx.fillStyle = 'rgba(240,226,170,0.8)';
    for (let y = 0; y < s; y += 42) ctx.fillRect(s / 2 - 2, y, 4, 24);
  });
}

function facadeTexture() {
  return canvasTexture(64, (ctx, s) => {
    ctx.fillStyle = '#e6e9ed';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(108,120,134,0.6)';
    const cols = 4;
    const rows = 5;
    const w = s / cols;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillRect(c * w + w * 0.18, r * h + h * 0.22, w * 0.64, h * 0.5);
      }
    }
  });
}

function windowEmissiveTexture() {
  return canvasTexture(64, (ctx, s) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, s, s);
    const cols = 4;
    const rows = 5;
    const w = s / cols;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = Math.random() < 0.62;
        if (!lit) continue;
        const warm = Math.random();
        ctx.fillStyle = warm > 0.72 ? 'rgba(150,235,255,1)' : `rgba(255,${200 + Math.floor(30 * warm)},${150 + Math.floor(70 * warm)},1)`;
        ctx.fillRect(c * w + w * 0.18, r * h + h * 0.22, w * 0.64, h * 0.5);
      }
    }
  });
}

function waterNormalTexture() {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext('2d');
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      height[y * s + x] =
        0.6 * Math.sin((x / s) * Math.PI * 8 + Math.sin((y / s) * Math.PI * 4) * 2.0) +
        0.4 * Math.sin((y / s) * Math.PI * 10 + Math.cos((x / s) * Math.PI * 6) * 1.5) +
        0.25 * (Math.random() - 0.5);
    }
  }
  const img = ctx.createImageData(s, s);
  const at = (x, y) => height[((y + s) % s) * s + ((x + s) % s)];
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 0.5;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 0.5;
      const nx = -dx * 1.6;
      const ny = -dy * 1.6;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * s + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(420, 420);
  return tex;
}

/* ------------------------------------------------------------------ roads */

function buildRoads(roads, terrain) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const tint = new THREE.Color();

  const CLASS_TINT = {
    0: 0xb2b8bf, 1: 0xa9afb6, 2: 0xa2a8b0, 3: 0x9ba1a9,
    4: 0x959ba3, 5: 0x8f959d, 6: 0x9ea4ab, 7: 0x8a9098, 8: 0x99a0a7,
  };

  const push = (x, z, u, v, cls) => {
    const y = terrain.heightAt(x, z) + 0.16;
    positions.push(x, y, z);
    uvs.push(u, v);
    tint.setHex(CLASS_TINT[cls] ?? 0x4a4e55);
    colors.push(tint.r, tint.g, tint.b);
  };

  for (const road of roads) {
    const p = road.p;
    if (!p || p.length < 2) continue;
    const w = Math.max(3.2, road.w) * 0.5;
    let dist = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      // average direction for smoother junctions
      const prev = p[i - 1] ?? null;
      const next = p[i + 2] ?? null;
      let dirx = dx / len;
      let dirz = dz / len;
      if (prev) {
        dirx = (dirx + (ax - prev[0]) / Math.max(1e-3, Math.hypot(ax - prev[0], az - prev[1]))) * 0.5;
        dirz = (dirz + (az - prev[1]) / Math.max(1e-3, Math.hypot(ax - prev[0], az - prev[1]))) * 0.5;
      }
      if (next) {
        dirx = (dirx + (next[0] - bx) / Math.max(1e-3, Math.hypot(next[0] - bx, next[1] - bz))) * 0.5;
        dirz = (dirz + (next[1] - bz) / Math.max(1e-3, Math.hypot(next[0] - bx, next[1] - bz))) * 0.5;
      }
      const dl = Math.hypot(dirx, dirz) || 1;
      dirx /= dl;
      dirz /= dl;
      const nx = -dirz;
      const nz = dirx;

      const v0 = dist / 16;
      const v1 = (dist + len) / 16;
      const base = positions.length / 3;
      push(ax + nx * w, az + nz * w, 0, v0, road.c);
      push(ax - nx * w, az - nz * w, 1, v0, road.c);
      push(bx + nx * w, bz + nz * w, 0, v1, road.c);
      push(bx - nx * w, bz - nz * w, 1, v1, road.c);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      dist += len;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: asphaltTexture(),
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.02,
    envMapIntensity: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'roads';
  mesh.frustumCulled = false;
  return mesh;
}

/* -------------------------------------------------------------- buildings */

function buildBuildings(list, terrain) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({
    map: facadeTexture(),
    emissiveMap: windowEmissiveTexture(),
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
    roughness: 0.8,
    metalness: 0.08,
    envMapIntensity: 0.42,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  mesh.name = 'buildings';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const TYPE_COLOR = [0x6f7780, 0x7a828c, 0x8790a0, 0x98a3b4];
  for (let i = 0; i < list.length; i++) {
    const [cx, cz, w, d, rot, h, floors, type] = list[i];
    const ground = terrain.heightAt(cx, cz);
    const skirt = 8;
    dummy.position.set(cx, ground - skirt, cz);
    dummy.rotation.set(0, -rot, 0);
    dummy.scale.set(Math.max(2, w), h + skirt, Math.max(2, d));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.setHex(TYPE_COLOR[type] ?? 0x7c858f);
    const v = 0.86 + 0.28 * (((i * 2654435761) % 1000) / 1000);
    color.multiplyScalar(v);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.userData.material = mat;
  return mesh;
}

/* ----------------------------------------------------------------- bridge */

function ribbon(points, width, yFn) {
  const positions = [];
  const indices = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const prev = points[i - 1] ?? points[i];
    const next = points[i + 1] ?? points[i];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const nx = -dz;
    const nz = dx;
    const y = yFn(i / (points.length - 1), x, z);
    positions.push(x + nx * width / 2, y, z + nz * width / 2);
    positions.push(x - nx * width / 2, y, z - nz * width / 2);
    if (i > 0) {
      const b = (i - 1) * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBridge(bridges, landmarks) {
  const group = new THREE.Group();
  group.name = 'bridge';

  const gwangan = bridges.filter((b) => b.n && b.n.includes('광안')).sort((a, b) => b.len - a.len);
  const main = gwangan[0] ?? bridges[0];
  if (!main) return group;

  const lm = (landmarks || []).find((l) => l.n && l.n.includes('광안대교'));
  const deckY = (u) => 21 + 9 * Math.sin(Math.PI * u);

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xb9bec6,
    roughness: 0.62,
    metalness: 0.25,
    envMapIntensity: 0.8,
    side: THREE.DoubleSide,
  });
  const deck = new THREE.Mesh(ribbon(main.p, 30, deckY), deckMat);
  deck.name = 'bridge-deck';
  deck.frustumCulled = false;
  group.add(deck);

  // neon edge strips (lit at night)
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x0a2a33, toneMapped: false });
  const strips = [];
  for (const side of [1, -1]) {
    const pts = main.p.map(([x, z], i, arr) => {
      const prev = arr[i - 1] ?? arr[i];
      const next = arr[i + 1] ?? arr[i];
      let dx = next[0] - prev[0];
      let dz = next[1] - prev[1];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      return [x + (-dz) * 13.4 * side, z + dx * 13.4 * side];
    });
    const geo = ribbon(pts, 1.1, (u) => deckY(u) + 1.6);
    const m = new THREE.Mesh(geo, stripMat.clone());
    m.frustumCulled = false;
    strips.push(m);
    group.add(m);
  }

  // two pylons around the main span (landmark-anchored)
  const pts = main.p;
  let anchorIdx = 0;
  if (lm) {
    let best = Infinity;
    pts.forEach((p, i) => {
      const d = Math.hypot(p[0] - lm.x, p[1] - lm.z);
      if (d < best) { best = d; anchorIdx = i; }
    });
  } else {
    anchorIdx = Math.floor(pts.length / 2);
  }
  const spacing = Math.max(2, Math.round(pts.length * 0.13));
  const towerIdx = [Math.max(0, anchorIdx - spacing), Math.min(pts.length - 1, anchorIdx + spacing)];

  const towerMat = new THREE.MeshStandardMaterial({ color: 0xd6dbe2, roughness: 0.5, metalness: 0.45, envMapIntensity: 0.9 });
  const towers = [];
  const cablePositions = [];
  for (const idx of towerIdx) {
    const [x, z] = pts[idx];
    const u = idx / (pts.length - 1);
    const baseY = deckY(u) - 3;
    const towerH = 108;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(11, towerH, 11), towerMat);
    tower.position.set(x, baseY + towerH / 2, z);
    tower.frustumCulled = false;
    towers.push(tower);
    group.add(tower);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 34), towerMat);
    beam.position.set(x, baseY + towerH - 14, z);
    beam.rotation.y = -Math.atan2(pts[Math.min(idx + 1, pts.length - 1)][1] - pts[Math.max(idx - 1, 0)][1],
      pts[Math.min(idx + 1, pts.length - 1)][0] - pts[Math.max(idx - 1, 0)][0]);
    beam.frustumCulled = false;
    group.add(beam);

    const topY = baseY + towerH;
    for (let k = 1; k <= 12; k++) {
      for (const dir of [-1, 1]) {
        const j = idx + dir * k * 2;
        if (j < 0 || j >= pts.length) continue;
        const [bx, bz] = pts[j];
        cablePositions.push(x, topY - k * 1.2, z, bx, deckY(j / (pts.length - 1)) + 1.2, bz);
      }
    }
  }

  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePositions, 3));
  const cables = new THREE.LineSegments(cableGeo, new THREE.LineBasicMaterial({ color: 0xcfd8e4, transparent: true, opacity: 0.75 }));
  cables.frustumCulled = false;
  group.add(cables);

  group.userData = {
    name: main.n,
    length: main.len,
    towers: towers.length,
    cables: cablePositions.length / 6,
    edgeLights: strips.length,
  };
  return group;
}

/* ------------------------------------------------------------------- sea */

function buildSea() {
  const geo = new THREE.PlaneGeometry(70000, 70000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0e3550,
    roughness: 0.17,
    metalness: 0.0,
    envMapIntensity: 0.85,
    normalMap: waterNormalTexture(),
    normalScale: new THREE.Vector2(0.18, 0.18),
    transparent: true,
    opacity: 0.96,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sea';
  mesh.position.y = 0.02;
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ world */

export async function loadWorldData(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`world.json HTTP ${res.status}`);
  return res.json();
}

export function buildWorld(data, opts = {}) {
  const terrain = new Terrain(data, { extent: opts.extent, segments: opts.terrainSegments ?? 192 });
  const root = new THREE.Group();
  root.name = 'world';

  const ground = terrain.buildMesh();
  ground.frustumCulled = false;
  root.add(ground);

  const sea = buildSea();
  root.add(sea);

  const roads = buildRoads(data.roads, terrain);
  root.add(roads);

  const buildings = buildBuildings(data.buildings, terrain);
  root.add(buildings);

  const bridge = buildBridge(data.bridges, data.landmarks);
  root.add(bridge);

  const stats = {
    buildings: data.buildings.length,
    roads: data.roads.length,
    coastSegments: data.coast.length,
    bridges: data.bridges.length,
    terrainVerts: (terrain.segs + 1) ** 2,
    bridgeInfo: bridge.userData,
    drawCalls: root.children.length,
  };

  return {
    root,
    terrain,
    stats,
    materials: {
      ground: ground.material,
      sea: sea.material,
      roads: roads.material,
      buildings: buildings.material,
      bridge: bridge.children[0]?.material,
    },
    setEmissive(level) {
      buildings.material.emissiveIntensity = level;
      for (const s of bridge.userData.edgeLightMeshes || []) {
        s.material.color.setRGB(0.05 + 0.55 * level, 0.22 + 0.75 * level, 0.28 + 0.9 * level);
      }
    },
    setSeaTime(t) {
      const nm = sea.material.normalMap;
      if (nm) {
        nm.offset.x = t * 0.012;
        nm.offset.y = t * 0.008;
      }
    },
  };
}
