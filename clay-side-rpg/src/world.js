/**
 * world.js — the floating clay diorama: soil slab, village, meadow, boss ring
 * and the soft background layers. Everything is built from clay primitives so
 * the whole stage reads as one hand-sculpted set.
 */
import * as THREE from 'three';
import { PALETTE, blob, ball, part, clayMaterial, cylinder, torus, superBlob, glowMaterial, capsule, shadowDisc } from './clay.js';
import { STAGE, TUNE } from './config.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const M = {
  grass: clayMaterial(PALETTE.grass, { rough: 0.78, emissive: 0.12 }),
  grassDark: clayMaterial(PALETTE.grassDark, { rough: 0.8, emissive: 0.1 }),
  grassLight: clayMaterial(PALETTE.grassLight, { rough: 0.78, emissive: 0.13 }),
  soil: clayMaterial(PALETTE.soil, { rough: 0.84, emissive: 0.06 }),
  soilDark: clayMaterial(PALETTE.soilDark, { rough: 0.86, emissive: 0.05 }),
  rock: clayMaterial(PALETTE.rock, { rough: 0.84, emissive: 0.16 }),
  rockDark: clayMaterial(PALETTE.rockDark, { rough: 0.86, emissive: 0.14 }),
  wood: clayMaterial(PALETTE.wood, { rough: 0.8, emissive: 0.07 }),
  woodDark: clayMaterial(PALETTE.woodDark, { rough: 0.82, emissive: 0.06 }),
  cream: clayMaterial(PALETTE.cream, { rough: 0.76, emissive: 0.1 }),
  scarf: clayMaterial(PALETTE.scarf, { rough: 0.72, emissive: 0.12 }),
  cloth: clayMaterial(PALETTE.cloth, { rough: 0.74, emissive: 0.1 }),
  gold: clayMaterial(PALETTE.gold, { rough: 0.5, emissive: 0.2, metal: 0.15 }),
  sand: clayMaterial(PALETTE.sand, { rough: 0.88, emissive: 0.1 }),
};

/* ───────────────────────────── small props ───────────────────────────── */

function makeTree(seed, scale = 1) {
  const r = rng(seed);
  const g = new THREE.Group();
  const trunkH = 1.7 + r() * 0.9;
  g.add(part(capsule(0.19, trunkH * 0.7, { lump: 0.02 }), M.wood,
    { pos: [0, trunkH * 0.5, 0], scale: [1, 1, 1] }));
  const crownY = trunkH + 0.35;
  const crowns = [
    { p: [0, crownY + 0.55, 0], s: 1.0 },
    { p: [-0.55, crownY, 0.1], s: 0.72 },
    { p: [0.6, crownY + 0.1, -0.05], s: 0.78 },
    { p: [0.05, crownY + 1.15, 0.05], s: 0.6 },
  ];
  crowns.forEach((c, i) => {
    const geo = blob(0.95, 0.86, 0.95, { p: 2.6, lump: 0.09, freq: 2.4, seed: seed + i * 3.1, uSeg: 18, vSeg: 12 });
    g.add(part(geo, i % 2 ? M.grassDark : M.grass, { pos: c.p, scale: c.s }));
  });
  // a few clay fruit dots
  for (let i = 0; i < 3; i++) {
    g.add(part(ball(0.12, { lump: 0 }), M.scarf, {
      pos: [crowns[i % 3].p[0] + (r() - 0.5) * 1.1, crowns[i % 3].p[1] - 0.1 + r() * 0.5, 0.85],
    }));
  }
  g.scale.setScalar(scale);
  return g;
}

function makeRock(seed, s = 1) {
  const geo = blob(0.7 * s, 0.55 * s, 0.62 * s, { p: 3.0, lump: 0.1, freq: 2.6, seed, uSeg: 14, vSeg: 10 });
  return part(geo, seed % 2 > 1 ? M.rockDark : M.rock, { pos: [0, 0.32 * s, 0], rot: [0, seed * 0.7, 0] });
}

function makeBush(seed, s = 1) {
  const g = new THREE.Group();
  const r = rng(seed * 17 + 3);
  for (let i = 0; i < 3; i++) {
    const geo = blob(0.5 * s, 0.42 * s, 0.5 * s, { p: 2.4, lump: 0.08, freq: 2.8, seed: seed + i, uSeg: 14, vSeg: 10 });
    g.add(part(geo, i === 1 ? M.grassDark : M.grass, {
      pos: [(r() - 0.5) * 0.7 * s, (0.28 + r() * 0.2) * s, (r() - 0.5) * 0.4],
    }));
  }
  return g;
}

function makeMushroom(seed, s = 1) {
  const g = new THREE.Group();
  g.add(part(cylinder(0.09 * s, 0.12 * s, 0.34 * s, { seg: 10 }), M.cream, { pos: [0, 0.17 * s, 0] }));
  const cap = new THREE.SphereGeometry(0.26 * s, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  g.add(part(cap, M.scarf, { pos: [0, 0.34 * s, 0], scale: [1, 0.9, 1] }));
  for (let i = 0; i < 3; i++) {
    g.add(part(ball(0.045 * s, { lump: 0 }), M.cream, {
      pos: [Math.cos(i * 2.1 + seed) * 0.15 * s, 0.44 * s, Math.sin(i * 2.1 + seed) * 0.15 * s],
    }));
  }
  return g;
}

function makeFlower(seed) {
  const r = rng(seed * 31 + 7);
  const g = new THREE.Group();
  const h = 0.26 + r() * 0.16;
  g.add(part(cylinder(0.016, 0.02, h, { seg: 6 }), M.grassDark, { pos: [0, h / 2, 0] }));
  const col = [PALETTE.cream, 0xf7b7c8, PALETTE.star, 0xd8c4ff][Math.floor(r() * 4)];
  const mat = clayMaterial(col, { rough: 0.7, emissive: 0.2 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(part(ball(0.062, { lump: 0 }), mat, { pos: [Math.cos(a) * 0.075, h, Math.sin(a) * 0.075 * 0.5] }));
  }
  g.add(part(ball(0.045, { lump: 0 }), M.gold, { pos: [0, h + 0.01, 0] }));
  return g;
}

/* ───────────────────────────── the stage ─────────────────────────────── */

export function buildWorld() {
  const root = new THREE.Group();
  root.name = 'clay-stage';
  const anim = { portal: null, banners: [], rings: [] };

  /* --- floating diorama base --------------------------------------- */
  const base = new THREE.Group();
  base.add(part(blob(27.4, 1.35, 6.6, { p: 5.0, lump: 0.05, freq: 1.4, seed: 4.2, uSeg: 40, vSeg: 18 }), M.grass,
    { pos: [0, -1.0, 0] }));
  base.add(part(blob(26.9, 1.9, 6.4, { p: 4.6, lump: 0.09, freq: 1.1, seed: 2.6, uSeg: 36, vSeg: 16 }), M.soil,
    { pos: [0, -2.5, 0] }));
  base.add(part(blob(26.2, 2.6, 6.1, { p: 4.2, lump: 0.14, freq: 0.9, seed: 6.9, uSeg: 32, vSeg: 16 }), M.soilDark,
    { pos: [0, -4.5, 0] }));
  base.add(part(blob(25.0, 3.2, 5.6, { p: 3.8, lump: 0.2, freq: 0.8, seed: 9.3, uSeg: 28, vSeg: 14 }), M.rock,
    { pos: [0, -7.2, 0] }));
  // hanging clay drips under the island (diorama underside)
  const rr = rng(77);
  for (let i = 0; i < 7; i++) {
    const x = -20 + i * 6.4 + rr() * 2;
    const s = 0.7 + rr() * 0.9;
    base.add(part(blob(0.9 * s, 1.5 * s, 0.9 * s, { p: 2.6, lump: 0.12, freq: 1.6, seed: i * 4 + 1, uSeg: 12, vSeg: 10 }), M.rockDark,
      { pos: [x, -9.4 - rr() * 1.2, (rr() - 0.5) * 2.5] }));
  }
  root.add(base);

  /* --- soft grass fringe along the front edge ---------------------- */
  const fr = rng(131);
  for (let i = 0; i < 26; i++) {
    const x = -26 + i * 2.05 + (fr() - 0.5) * 0.8;
    const s = 0.5 + fr() * 0.55;
    root.add(part(blob(0.85 * s, 0.5 * s, 0.7 * s, { p: 2.3, lump: 0.1, freq: 2.2, seed: i * 2.7, uSeg: 10, vSeg: 8 }),
      i % 3 ? M.grass : M.grassDark, { pos: [x, -0.2 - fr() * 0.25, 6.0 - fr() * 0.5] }));
  }

  /* --- background hills + floating islets -------------------------- */
  const bg = new THREE.Group();
  const hillDefs = [
    [-19, -24, 13, 5.2, 0x8fbf87], [-2, -27, 16, 6.4, 0x9ccb90], [15, -23, 12, 4.6, 0x86b67f],
    [-28, -36, 20, 8.2, 0x9fc6a6], [8, -38, 22, 9.0, 0xa8cdb0],
  ];
  hillDefs.forEach(([x, z, w, h, c], i) => {
    const m = clayMaterial(c, { rough: 0.9, emissive: 0.14 });
    bg.add(part(blob(w, h, w * 0.55, { p: 2.5, lump: 0.08, freq: 0.7, seed: i * 5 + 2, uSeg: 24, vSeg: 14 }), m,
      { pos: [x, h * 0.15 - 1.2, z], cast: false, receive: false }));
  });
  // floating islets
  [[-15, 5.5, -26, 3.2], [17, 8.5, -30, 2.4], [2, 10.5, -34, 3.8]].forEach(([x, y, z, s], i) => {
    const g = new THREE.Group();
    g.add(part(blob(s, s * 0.55, s * 0.8, { p: 3.0, lump: 0.1, freq: 1.4, seed: i * 7, uSeg: 14, vSeg: 10 }), M.grass, {}));
    g.add(part(blob(s * 0.92, s * 0.9, s * 0.72, { p: 2.6, lump: 0.12, freq: 1.1, seed: i * 9 + 3, uSeg: 12, vSeg: 10 }), M.soilDark,
      { pos: [0, -s * 0.55, 0] }));
    g.position.set(x, y, z);
    g.add(makeTree(i * 21 + 5, s * 0.34));
    bg.add(g);
  });
  // far tree line
  for (let i = 0; i < 8; i++) {
    const t = makeTree(i * 13 + 2, 0.9 + (i % 3) * 0.15);
    t.position.set(-30 + i * 8.4, -1.0, -16 - (i % 2) * 3);
    bg.add(t);
  }
  root.add(bg);

  /* --- village ------------------------------------------------------ */
  const village = new THREE.Group();
  village.name = 'village';

  // cottage
  const cottage = new THREE.Group();
  cottage.add(part(blob(2.5, 1.55, 1.9, { p: 4.4, lump: 0.05, freq: 1.6, seed: 12, uSeg: 26, vSeg: 16 }), M.cream,
    { pos: [0, 1.5, 0] }));
  cottage.add(part(blob(2.9, 0.55, 2.25, { p: 3.2, lump: 0.06, freq: 2.0, seed: 15, uSeg: 24, vSeg: 12 }), M.scarf,
    { pos: [0, 3.15, 0] }));
  cottage.add(part(blob(1.5, 0.45, 1.2, { p: 3.0, lump: 0.05, freq: 2.2, seed: 18, uSeg: 18, vSeg: 10 }), M.scarf,
    { pos: [0, 3.75, 0] }));
  // door + windows on the front face
  cottage.add(part(blob(0.42, 0.72, 0.22, { p: 5.0, lump: 0, uSeg: 14, vSeg: 10 }), M.woodDark, { pos: [0.55, 0.72, 1.99] }));
  cottage.add(part(ball(0.06, { lump: 0 }), M.gold, { pos: [0.72, 0.75, 2.12] }));
  cottage.add(part(blob(0.58, 0.12, 0.3, { p: 4.0, lump: 0.02, seed: 19, uSeg: 10, vSeg: 6 }), M.cream, { pos: [0.55, 0.06, 2.0] }));
  [-0.75, 1.55].forEach((x) => {
    cottage.add(part(blob(0.36, 0.36, 0.14, { p: 4.0, lump: 0, uSeg: 12, vSeg: 8 }), M.cloth, { pos: [x, 1.85, 1.93] }));
    cottage.add(part(torus(0.36, 0.05, { tSeg: 6, rSeg: 18 }), M.wood, { pos: [x, 1.85, 1.96] }));
    cottage.add(part(torus(0.2, 0.03, { tSeg: 5, rSeg: 14 }), M.cream, { pos: [x, 1.85, 1.99] }));
  });
  // timber beam frame
  cottage.add(part(blob(0.1, 1.5, 0.09, { p: 4, lump: 0, uSeg: 8, vSeg: 6 }), M.wood, { pos: [-1.3, 1.5, 1.86] }));
  cottage.add(part(blob(2.3, 0.1, 0.09, { p: 4, lump: 0, uSeg: 14, vSeg: 6 }), M.wood, { pos: [0, 2.72, 1.86] }));
  // chimney with smoke puffs
  cottage.add(part(blob(0.3, 0.75, 0.3, { p: 4.0, lump: 0.04, freq: 3, seed: 21, uSeg: 12, vSeg: 8 }), M.rock,
    { pos: [-1.35, 3.5, -0.4] }));
  for (let i = 0; i < 3; i++) {
    const p = part(ball(0.22 + i * 0.07, { lump: 0.03 }), clayMaterial(0xf4f0e6, { rough: 0.9, emissive: 0.3 }), {
      pos: [-1.5 - i * 0.18, 4.1 + i * 0.55, -0.4], cast: false,
    });
    p.userData.smoke = i;
    cottage.add(p);
    anim.banners.push(p);
  }
  cottage.position.set(-21, 0, -3.0);
  village.add(cottage);

  // market stall
  const stall = new THREE.Group();
  stall.add(part(blob(1.5, 0.12, 0.7, { p: 4.0, lump: 0, uSeg: 16, vSeg: 6 }), M.wood, { pos: [0, 1.05, 0] }));
  [-1.3, 1.3].forEach((x) => {
    stall.add(part(cylinder(0.07, 0.08, 1.6, { seg: 8 }), M.woodDark, { pos: [x, 0.8, 0.55] }));
    stall.add(part(cylinder(0.07, 0.08, 1.7, { seg: 8 }), M.woodDark, { pos: [x, 0.85, -0.55] }));
  });
  // striped awning (overlapping so it reads as one canvas)
  for (let i = 0; i < 7; i++) {
    stall.add(part(blob(0.36, 0.07, 0.95, { p: 3.4, lump: 0.02, seed: i, uSeg: 10, vSeg: 6 }), i % 2 ? M.cream : M.scarf,
      { pos: [-1.55 + i * 0.52, 1.92 - Math.abs(i - 3) * 0.03, 0], rot: [0.06, 0, 0.05] }));
  }
  stall.add(part(blob(1.85, 0.09, 0.06, { p: 4, lump: 0, uSeg: 16, vSeg: 6 }), M.wood, { pos: [0, 1.86, -0.95] }));
  stall.add(part(blob(0.34, 0.5, 0.05, { p: 4.6, lump: 0.02, seed: 44, uSeg: 10, vSeg: 8 }), M.cream, { pos: [1.35, 1.45, 0.62] }));
  // goods on the table
  [[-0.8, 0xffd166], [-0.25, 0xf28f8f], [0.35, 0x9ad6a0], [0.95, 0xd8b4ff]].forEach(([x, c], i) => {
    stall.add(part(ball(0.17, { lump: 0.02 }), clayMaterial(c, { rough: 0.7, emissive: 0.15 }), { pos: [x, 1.26, 0.12] }));
    stall.add(part(ball(0.13, { lump: 0.02 }), clayMaterial(c, { rough: 0.7, emissive: 0.15 }), { pos: [x + 0.12, 1.24, -0.22] }));
  });
  stall.position.set(-16.4, 0, -1.1);
  stall.rotation.y = -0.14;
  village.add(stall);

  // portal arch
  const portal = new THREE.Group();
  const ringGeo = torus(1.42, 0.2, { tSeg: 10, rSeg: 32 });
  portal.add(part(ringGeo, M.rockDark, { pos: [0, 1.95, 0], rot: [0, 0, 0] }));
  const inner = part(new THREE.CircleGeometry(1.28, 32), glowMaterial(PALETTE.portal, 0.32), { pos: [0, 1.95, 0.02], cast: false, receive: false });
  inner.material.side = THREE.DoubleSide;
  portal.add(inner);
  const vortex = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const r = 0.45 + i * 0.32;
    const t = part(torus(r, 0.035, { tSeg: 5, rSeg: 24 }), glowMaterial(0xffffff, 0.32 - i * 0.06), { rot: [0, 0, i], cast: false });
    vortex.add(t);
  }
  vortex.position.set(0, 1.95, 0.06);
  portal.add(vortex);
  portal.add(part(blob(1.85, 0.28, 0.95, { p: 4.0, lump: 0.05, seed: 31, uSeg: 18, vSeg: 10 }), M.rock, { pos: [0, 0.2, 0] }));
  [-0.9, 0.9].forEach((x) => portal.add(part(blob(0.3, 0.55, 0.3, { p: 3.4, lump: 0.05, seed: 33, uSeg: 10, vSeg: 8 }), M.rockDark, { pos: [x, 0.75, 0] })));
  portal.position.set(-13.1, 0, -2.4);
  village.add(portal);
  anim.portal = { group: portal, inner, vortex };

  // signpost
  const sign = new THREE.Group();
  sign.add(part(cylinder(0.08, 0.1, 1.5, { seg: 8 }), M.woodDark, { pos: [0, 0.75, 0] }));
  sign.add(part(blob(0.62, 0.3, 0.1, { p: 4.4, lump: 0.02, seed: 41, uSeg: 12, vSeg: 8 }), M.wood, { pos: [0.28, 1.4, 0.02], rot: [0, 0, -0.08] }));
  sign.add(part(blob(0.5, 0.26, 0.1, { p: 4.4, lump: 0.02, seed: 43, uSeg: 12, vSeg: 8 }), M.wood, { pos: [-0.2, 1.0, 0.03], rot: [0, 0, 0.1] }));
  sign.position.set(-11.4, 0, -0.3);
  village.add(sign);

  // lamppost with warm bulb
  const lamp = new THREE.Group();
  lamp.add(part(cylinder(0.07, 0.1, 2.5, { seg: 8 }), M.rockDark, { pos: [0, 1.25, 0] }));
  lamp.add(part(blob(0.3, 0.22, 0.3, { p: 3.0, lump: 0.04, seed: 45, uSeg: 10, vSeg: 8 }), M.gold, { pos: [0, 2.6, 0] }));
  const bulb = part(ball(0.14, { lump: 0 }), glowMaterial(0xffd9a0, 0.9), { pos: [0, 2.6, 0], cast: false, receive: false });
  lamp.add(bulb);
  lamp.position.set(-18.6, 0, -0.9);
  village.add(lamp);

  // barrels + crates
  const barrel = (x, z, s = 1) => {
    const g = new THREE.Group();
    g.add(part(cylinder(0.28 * s, 0.32 * s, 0.72 * s, { seg: 14 }), M.wood, { pos: [0, 0.36 * s, 0] }));
    [-0.2, 0.2].forEach((y) => g.add(part(torus(0.3 * s, 0.035, { tSeg: 5, rSeg: 16 }), M.woodDark, { pos: [0, (0.36 + y) * s, 0], rot: [Math.PI / 2, 0, 0] })));
    g.position.set(x, 0, z);
    return g;
  };
  village.add(barrel(-23.6, -1.6, 1.05), barrel(-22.9, -2.3, 0.85), barrel(-16.0, -2.9, 0.95));
  const crate = (x, z, s = 1, rot = 0) => {
    const g = new THREE.Group();
    g.add(part(blob(0.4 * s, 0.4 * s, 0.4 * s, { p: 5.0, lump: 0.03, seed: x, uSeg: 12, vSeg: 8 }), M.wood, { pos: [0, 0.4 * s, 0] }));
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    return g;
  };
  village.add(crate(-19.4, -2.5, 1.1, 0.3), crate(-19.0, -2.2, 0.7, 0.7));

  // fence along the back of the village
  for (let i = 0; i < 8; i++) {
    const x = -25.4 + i * 1.55;
    village.add(part(cylinder(0.06, 0.07, 0.85, { seg: 6 }), M.woodDark, { pos: [x, 0.42, -5.4] }));
  }
  village.add(part(blob(11.2, 0.06, 0.07, { p: 4, lump: 0, uSeg: 24, vSeg: 4 }), M.wood, { pos: [-19.6, 0.62, -5.4] }));
  root.add(village);

  /* --- meadow field ------------------------------------------------- */
  const field = new THREE.Group();
  field.name = 'field';

  const treeSpots = [[-8.6, -4.6, 1.15, 3], [3.2, -5.4, 1.0, 7], [12.6, -4.4, 1.25, 11], [22.5, -5.2, 1.1, 15]];
  treeSpots.forEach(([x, z, s, seed]) => {
    const tr = makeTree(seed, s);
    tr.position.set(x, 0.1, z);
    field.add(tr);
  });
  // foreground framing trees (in front of the play line, to the far sides)
  [[-26.5, 1.5], [26.6, 2.0]].forEach(([x, s], i) => {
    const tr = makeTree(101 + i * 9, s);
    tr.position.set(x, 0.2, 7.5);
    field.add(tr);
  });

  const bushSpots = [[-6.5, -1.8], [-2.4, -3.0], [1.4, -2.2], [6.2, -2.6], [11.2, -1.9], [15.8, -2.8], [18.4, -1.4], [24.1, -2.2], [-10.2, -2.4]];
  bushSpots.forEach(([x, z], i) => {
    const b = makeBush(i * 7 + 1, 0.85 + (i % 3) * 0.12);
    b.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    b.position.set(x, 0, z);
    field.add(b);
  });

  const rockSpots = [[-12.0, -2.6, 0.9, 1], [0.2, -1.6, 0.7, 2], [5.0, -3.6, 1.1, 3], [14.0, -3.2, 0.85, 4], [23.0, -3.4, 1.0, 5], [-7.4, 2.4, 0.6, 6], [19.0, 2.6, 0.75, 7]];
  rockSpots.forEach(([x, z, s, seed]) => {
    const rk = makeRock(seed * 11 + 3, s);
    rk.position.set(x, 0, z);
    field.add(rk);
  });

  const mushSpots = [[-9.6, -1.2], [-9.2, -1.6], [10.4, -1.3], [10.8, -1.7], [16.4, -1.2], [-13.6, -1.0]];
  mushSpots.forEach(([x, z], i) => {
    const m = makeMushroom(i * 5 + 2, 0.85 + (i % 2) * 0.35);
    m.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    m.position.set(x, 0, z);
    field.add(m);
  });

  // platform rocks: chunky outcrops rising out of the meadow
  STAGE.platforms.forEach((p, i) => {
    const g = new THREE.Group();
    const baseH = p.h + 1.8;
    g.add(part(blob(p.w / 2 + 0.2, baseH / 2, p.d / 2 + 0.15, { p: 3.0, lump: 0.1, freq: 1.9, seed: 60 + i, uSeg: 22, vSeg: 14 }), M.rock,
      { pos: [0, p.h - baseH / 2, 0] }));
    g.add(part(blob(p.w / 2 - 0.08, 0.15, p.d / 2 - 0.1, { p: 3.0, lump: 0.06, freq: 2.4, seed: 70 + i, uSeg: 18, vSeg: 8 }), M.grass,
      { pos: [0, p.h - 0.02, 0] }));
    g.add(part(blob(0.55, 0.22, 0.5, { p: 4.2, lump: 0.05, seed: 75 + i, uSeg: 10, vSeg: 8 }), M.rockDark,
      { pos: [p.w / 2 - 0.1, p.h * 0.4, 0.6] }));
    g.position.set(p.x, 0, 0);
    field.add(g);
  });

  // worn dirt path along the play line
  const pr = rng(777);
  for (let i = 0; i < 16; i++) {
    const x = -15 + i * 2.55 + (pr() - 0.5) * 0.8;
    field.add(part(blob(1.6 + pr() * 0.4, 0.03, 0.62 + pr() * 0.2, { p: 2.4, lump: 0.06, freq: 1.6, seed: i * 3.3, uSeg: 14, vSeg: 8 }),
      M.sand, { pos: [x, 0.012, 0.15 + (pr() - 0.5) * 0.2], rot: [0, (pr() - 0.5) * 0.5, 0], cast: false }));
  }

  // grass tufts (instanced) — one draw call for the whole meadow
  const tuftGeo = new THREE.ConeGeometry(0.17, 0.3, 6);
  tuftGeo.translate(0, 0.15, 0);
  const tuftMat = clayMaterial(PALETTE.grassLight, { rough: 0.8, emissive: 0.16 });
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, 300);
  tufts.castShadow = false;
  tufts.receiveShadow = true;
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const col = new THREE.Color();
  const r2 = rng(4242);
  for (let i = 0; i < 300; i++) {
    pos.set(-25.5 + r2() * 51, 0, -5.4 + r2() * 10.8);
    q.setFromEuler(new THREE.Euler(0, r2() * Math.PI * 2, (r2() - 0.5) * 0.22));
    const s = 0.7 + r2() * 0.8;
    sc.set(s, s * (0.85 + r2() * 0.6), s);
    mtx.compose(pos, q, sc);
    tufts.setMatrixAt(i, mtx);
    col.setHSL(0.26 + (r2() - 0.5) * 0.06, 0.44 + r2() * 0.16, 0.52 + r2() * 0.16);
    tufts.setColorAt(i, col);
  }
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  field.add(tufts);

  // flowers (instanced heads)
  const flowerGeo = ball(0.062, { lump: 0 });
  const flowerMat = clayMaterial(0xfff3cf, { rough: 0.7, emissive: 0.28 });
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, 110);
  flowers.castShadow = false;
  const r3 = rng(9091);
  for (let i = 0; i < 110; i++) {
    const cx = -24 + Math.floor(r3() * 16) * 3.1;
    const x = cx + (r3() - 0.5) * 1.6;
    const z = -4.6 + r3() * 9.0;
    pos.set(x, 0.2 + r3() * 0.12, z);
    q.setFromEuler(new THREE.Euler(r3(), r3() * 3, r3()));
    sc.setScalar(0.75 + r3() * 0.5);
    mtx.compose(pos, q, sc);
    flowers.setMatrixAt(i, mtx);
    const pal = [0xfff3cf, 0xffb7c9, 0xcbb6ff, 0xffe58a];
    col.setHex(pal[Math.floor(r3() * pal.length)]);
    flowers.setColorAt(i, col);
  }
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  field.add(flowers);

  // pebbles
  const pebGeo = ball(0.1, { lump: 0.03 });
  const pebMat = clayMaterial(PALETTE.rock, { rough: 0.85 });
  const pebbles = new THREE.InstancedMesh(pebGeo, pebMat, 40);
  const r4 = rng(555);
  for (let i = 0; i < 40; i++) {
    const x = -25 + r4() * 50;
    const z = -5 + r4() * 10;
    pos.set(x, 0.05, z);
    q.setFromEuler(new THREE.Euler(r4(), r4() * 3, r4()));
    sc.set(0.7 + r4() * 0.9, 0.45 + r4() * 0.3, 0.7 + r4() * 0.9);
    mtx.compose(pos, q, sc);
    pebbles.setMatrixAt(i, mtx);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  field.add(pebbles);

  root.add(field);

  /* --- boss ring ---------------------------------------------------- */
  const arena = new THREE.Group();
  arena.name = 'arena';
  const ring = part(torus(3.5, 0.13, { tSeg: 8, rSeg: 44 }), M.rock, { pos: [20.4, 0.09, 0], rot: [Math.PI / 2, 0, 0] });
  arena.add(ring);
  anim.rings.push(ring);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    arena.add(part(blob(0.5, 0.28, 0.42, { p: 3.4, lump: 0.08, freq: 2.4, seed: i * 3 + 5, uSeg: 10, vSeg: 8 }), M.rockDark, {
      pos: [20.4 + Math.cos(a) * 3.5, 0.16, Math.sin(a) * 3.5],
    }));
  }
  // ancient arch behind the ring
  [-2.5, 2.5].forEach((dx, i) => {
    arena.add(part(blob(0.62, 2.3, 0.66, { p: 3.6, lump: 0.08, freq: 1.6, seed: 80 + i, uSeg: 14, vSeg: 10 }), M.rock,
      { pos: [20.4 + dx, 2.2, -3.4] }));
    arena.add(part(blob(0.78, 0.24, 0.8, { p: 4.0, lump: 0.06, seed: 82 + i, uSeg: 12, vSeg: 8 }), M.rockDark, { pos: [20.4 + dx, 0.24, -3.4] }));
  });
  arena.add(part(blob(3.05, 0.5, 0.72, { p: 4.4, lump: 0.06, freq: 1.8, seed: 85, uSeg: 18, vSeg: 10 }), M.rockDark, { pos: [20.4, 4.55, -3.4] }));
  arena.add(part(blob(0.55, 0.62, 0.6, { p: 3.4, lump: 0.05, seed: 86, uSeg: 10, vSeg: 8 }), M.gold, { pos: [20.4, 4.5, -3.15] }));
  // hanging banners
  [-1.15, 1.15].forEach((dx, i) => {
    const b = part(blob(0.45, 0.85, 0.06, { p: 4.6, lump: 0.02, seed: 90 + i, uSeg: 10, vSeg: 8 }), i ? M.scarf : M.cloth,
      { pos: [20.4 + dx, 3.65, -3.0] });
    b.userData.banner = i;
    arena.add(b);
    arena.add(part(cylinder(0.05, 0.05, 1.15, { seg: 6 }), M.woodDark, { pos: [20.4 + dx, 4.45, -3.0], rot: [0, 0, Math.PI / 2] }));
    anim.banners.push(b);
  });
  // cracked ground plates
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    arena.add(part(blob(0.6, 0.05, 0.4, { p: 3.0, lump: 0.02, seed: i * 6, uSeg: 8, vSeg: 6 }), M.rockDark, {
      pos: [20.4 + Math.cos(a) * (2.2 + i * 0.2), 0.03, Math.sin(a) * 2.0], cast: false,
    }));
  }
  root.add(arena);

  /* --- animation ---------------------------------------------------- */
  let time = 0;
  function update(dt) {
    time += dt;
    const p = anim.portal;
    if (p) {
      p.vortex.rotation.z += dt * 1.6;
      p.vortex.rotation.y = Math.sin(time * 0.6) * 0.15;
      p.inner.material.opacity = 0.26 + Math.sin(time * 2.1) * 0.09;
      p.inner.scale.setScalar(1 + Math.sin(time * 1.7) * 0.03);
    }
    for (const b of anim.banners) {
      if (b.userData.smoke !== undefined) {
        b.position.y += dt * 0.24;
        b.position.x += Math.sin(time * 0.9 + b.userData.smoke) * dt * 0.06;
        b.scale.setScalar(1 + (b.position.y % 1.6) * 0.22);
        b.material.opacity = Math.max(0, 0.5 - (b.position.y % 1.6) * 0.3);
        if (b.position.y > 5.4) b.position.y = 3.9;
      } else if (b.userData.banner !== undefined) {
        b.rotation.z = Math.sin(time * 1.4 + b.userData.banner * 1.7) * 0.05;
      }
    }
    for (const r of anim.rings) r.material && (r.rotation.z = Math.sin(time * 0.5) * 0.02);
  }

  return { root, update, portal: anim.portal };
}

/** Clouds of dust where a monster lands — used by the wave spawner. */
export function makeDustPuff() {
  const g = new THREE.Group();
  const mat = clayMaterial(0xe6dcc8, { rough: 0.95, emissive: 0.2, unique: true });
  for (let i = 0; i < 5; i++) {
    const m = part(ball(0.28, { lump: 0.05 }), mat, { cast: false, receive: false });
    m.userData.dir = new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6);
    g.add(m);
  }
  return g;
}
