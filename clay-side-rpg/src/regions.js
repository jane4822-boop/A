/**
 * regions.js — the 12-region clay diorama builder (§6-2).
 *
 * One parametrised set builder: every region shares the floating diorama slab,
 * the play-line props and the NPC/portal/taxi kit, then a theme function adds
 * the colour, lighting mood and signature props. Villages get the 4 shop NPCs,
 * the job master, the taxi stop and the portal; hunting grounds get the two
 * portals, the boss shrine and their monster mix (see config.REGION_MONSTERS).
 */
import * as THREE from 'three';
import { PALETTE, blob, ball, part, clayMaterial, cylinder, torus, glowMaterial, capsule, shadowDisc } from './clay.js';
import { STAGE } from './config.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ───────────────────────────── theme table ───────────────────────────── */
export const THEMES = {
  tide: { ground: 0x8ec96b, ground2: 0x6fae59, light: 0xa8d97f, soil: 0x9a6141, soil2: 0x74452f, rock: 0x93a0a8, rock2: 0x76838c, accent: 0xe2604f, hill: 0x8fbf87, hill2: 0x9ccb90, fog: 0x9db4c8, density: 0.00016, leaf: 0x6fae59, water: 0x63c6e8 },
  beach: { ground: 0xe8d3a4, ground2: 0xd6bd8b, light: 0xf5e6bf, soil: 0xc9a97a, soil2: 0xa88a5e, rock: 0xa8b0b6, rock2: 0x8a949c, accent: 0xf28f8f, hill: 0xb7cfd6, hill2: 0xcfe3ea, fog: 0xcfe0ea, density: 0.00012, leaf: 0x8fc98a, water: 0x63c6e8 },
  toy: { ground: 0xffd9e2, ground2: 0xf0b9c8, light: 0xfff0f4, soil: 0xe0a8bb, soil2: 0xc48a9e, rock: 0xb9c6f0, rock2: 0x96a5d8, accent: 0x7ad0ff, hill: 0xd8c8f0, hill2: 0xe8dcff, fog: 0xf0e4f4, density: 0.00014, leaf: 0x9adcc0, water: 0x9fe0ff },
  jungle: { ground: 0x5f9a4a, ground2: 0x477a38, light: 0x7fc063, soil: 0x6b4a2e, soil2: 0x4e3621, rock: 0x7a8a72, rock2: 0x5d6b56, accent: 0xf0c24a, hill: 0x3f7d4a, hill2: 0x4e9159, fog: 0x9fc7b0, density: 0.0003, leaf: 0x3f7d3a, water: 0x4aa8a0 },
  harbor: { ground: 0xb9a98c, ground2: 0x9c8b6e, light: 0xd6c8ab, soil: 0x8a6a4a, soil2: 0x6a4e34, rock: 0x8e9aa2, rock2: 0x707c84, accent: 0x4aa8c8, hill: 0x93a8b8, hill2: 0xa8bcc8, fog: 0xbdd2de, density: 0.00018, leaf: 0x7fb07a, water: 0x3f9ec4 },
  ice: { ground: 0xd8ebf6, ground2: 0xa9c9e0, light: 0xf2fbff, soil: 0x7fa2bd, soil2: 0x5f7f9a, rock: 0x6f94b0, rock2: 0x4f7391, accent: 0x7fdcff, hill: 0x8fb4ce, hill2: 0xa8cbe0, fog: 0xd4ecfc, density: 0.0002, leaf: 0x7fc0d8, water: 0x8fdcf0 },
  volcano: { ground: 0x6a4a44, ground2: 0x4e352f, light: 0x8a6258, soil: 0x4a3330, soil2: 0x33211f, rock: 0x5a4a48, rock2: 0x413533, accent: 0xff7a4a, hill: 0x6a4a48, hill2: 0x7e5a52, fog: 0xc08a70, density: 0.00026, leaf: 0x8a7a4a, water: 0xff9a4a },
  canyon: { ground: 0xc79060, ground2: 0xa87450, light: 0xe0b080, soil: 0xa06a44, soil2: 0x7c5034, rock: 0xb08a68, rock2: 0x8a6a4c, accent: 0xffd9a0, hill: 0xc9a074, hill2: 0xd8b088, fog: 0xe0c0a0, density: 0.0002, leaf: 0xa8a86a, water: 0x8fc0c8 },
  nightsea: { ground: 0x3a4a6a, ground2: 0x2a3852, light: 0x50628a, soil: 0x2a3448, soil2: 0x1c2434, rock: 0x4a5a72, rock2: 0x35435a, accent: 0xffd166, hill: 0x2a3a5a, hill2: 0x34476a, fog: 0x40608a, density: 0.00022, leaf: 0x4a6a7a, water: 0x2a4a7a },
  deepsea: { ground: 0x3f7d94, ground2: 0x2f6076, light: 0x5fa0b8, soil: 0x2a5468, soil2: 0x1e4052, rock: 0x4f849c, rock2: 0x37677d, accent: 0x7ae8d8, hill: 0x2f6a86, hill2: 0x3f80a0, fog: 0x4f9ab8, density: 0.0008, leaf: 0x3fa08c, water: 0x2a6a8a },
  star: { ground: 0x5a4880, ground2: 0x433566, light: 0x7e68b8, soil: 0x3a3160, soil2: 0x2a2346, rock: 0x6a588f, rock2: 0x4d3f6e, accent: 0xffd7ff, hill: 0x3a2f62, hill2: 0x4a3d7a, fog: 0x5a4f86, density: 0.00022, leaf: 0x8a7ad0, water: 0x7a9ae8 },
  marinetop: { ground: 0x8a8fa8, ground2: 0x6d7288, light: 0xa8adc2, soil: 0x5a5f78, soil2: 0x42465c, rock: 0x7a7f96, rock2: 0x5c6076, accent: 0xffb060, hill: 0x6a6f96, hill2: 0x7e84a8, fog: 0xd0a088, density: 0.0002, leaf: 0x7a8fa0, water: 0xd08a6a },
};

function matSet(T) {
  return {
    ground: clayMaterial(T.ground, { rough: 0.78, emissive: 0.12 }),
    ground2: clayMaterial(T.ground2, { rough: 0.8, emissive: 0.1 }),
    light: clayMaterial(T.light, { rough: 0.78, emissive: 0.14 }),
    soil: clayMaterial(T.soil, { rough: 0.84, emissive: 0.06 }),
    soil2: clayMaterial(T.soil2, { rough: 0.86, emissive: 0.05 }),
    rock: clayMaterial(T.rock, { rough: 0.84, emissive: 0.14 }),
    rock2: clayMaterial(T.rock2, { rough: 0.86, emissive: 0.12 }),
    accent: clayMaterial(T.accent, { rough: 0.62, emissive: 0.24 }),
    leaf: clayMaterial(T.leaf, { rough: 0.8, emissive: 0.13 }),
    wood: clayMaterial(PALETTE.wood, { rough: 0.8, emissive: 0.07 }),
    woodDark: clayMaterial(PALETTE.woodDark, { rough: 0.83, emissive: 0.06 }),
    cream: clayMaterial(PALETTE.cream, { rough: 0.76, emissive: 0.12 }),
    gold: clayMaterial(PALETTE.gold, { rough: 0.5, emissive: 0.2, metal: 0.15 }),
    water: clayMaterial(T.water, { rough: 0.3, emissive: 0.22, opacity: 0.86 }),
    steel: clayMaterial(0xc9d4de, { rough: 0.42, emissive: 0.08, metal: 0.3 }),
  };
}

/* ───────────────────────────── props ───────────────────────────── */
function tree(seed, scale, M, leafA, leafB) {
  const r = rng(seed);
  const g = new THREE.Group();
  const trunkH = 1.7 + r() * 0.9;
  g.add(part(capsule(0.19, trunkH * 0.7, { lump: 0.02 }), M.wood, { pos: [0, trunkH * 0.5, 0] }));
  const crownY = trunkH + 0.35;
  const crowns = [
    { p: [0, crownY + 0.55, 0], s: 1.0 },
    { p: [-0.55, crownY, 0.1], s: 0.72 },
    { p: [0.6, crownY + 0.1, -0.05], s: 0.78 },
    { p: [0.05, crownY + 1.15, 0.05], s: 0.6 },
  ];
  crowns.forEach((c, i) => {
    const geo = blob(0.95, 0.86, 0.95, { p: 2.6, lump: 0.09, freq: 2.4, seed: seed + i * 3.1, uSeg: 18, vSeg: 12 });
    g.add(part(geo, i % 2 ? leafB : leafA, { pos: c.p, scale: c.s }));
  });
  g.scale.setScalar(scale);
  return g;
}

function rock(seed, s, M, m2) {
  const geo = blob(0.7 * s, 0.55 * s, 0.62 * s, { p: 3.0, lump: 0.1, freq: 2.6, seed, uSeg: 14, vSeg: 10 });
  return part(geo, seed % 2 > 1 ? (m2 || M.rock2) : M.rock, { pos: [0, 0.32 * s, 0], rot: [0, seed * 0.7, 0] });
}

function bush(seed, s, M, leaf) {
  const g = new THREE.Group();
  const r = rng(seed * 17 + 3);
  for (let i = 0; i < 3; i++) {
    const geo = blob(0.5 * s, 0.42 * s, 0.5 * s, { p: 2.4, lump: 0.08, freq: 2.8, seed: seed + i, uSeg: 14, vSeg: 10 });
    g.add(part(geo, i === 1 ? M.leaf : (leaf || M.ground), {
      pos: [(r() - 0.5) * 0.7 * s, (0.28 + r() * 0.2) * s, (r() - 0.5) * 0.4],
    }));
  }
  return g;
}

function crystal(seed, s, color) {
  const g = new THREE.Group();
  const m = clayMaterial(color, { rough: 0.25, emissive: 0.42 });
  for (let i = 0; i < 3; i++) {
    const h = (1.1 + (i % 2) * 0.7) * s;
    const geo = new THREE.ConeGeometry(0.22 * s, h, 6);
    g.add(part(geo, m, { pos: [(i - 1) * 0.32 * s, h / 2, (i % 2) * 0.16], rot: [0.1 * i, i, 0.16 - i * 0.12] }));
  }
  return g;
}

function lantern(x, y, z, color, M) {
  const g = new THREE.Group();
  g.add(part(cylinder(0.05, 0.06, 1.5, { seg: 6 }), M.woodDark, { pos: [0, 0.75, 0] }));
  g.add(part(blob(0.2, 0.24, 0.2, { p: 3.0, lump: 0.02, uSeg: 10, vSeg: 8 }), M.gold, { pos: [0, 1.6, 0] }));
  const bulb = part(ball(0.13, { lump: 0 }), glowMaterial(color, 0.95), { pos: [0, 1.6, 0], cast: false, receive: false });
  g.add(bulb);
  g.position.set(x, y, z);
  return { group: g, bulb };
}

/* ───────────────────────────── NPCs ───────────────────────────── */
const NPC_KIT = {
  smith: { cloth: 0x3c4450, apron: 0x7a4a2a, hat: 'band', ico: '🔨' },
  herbalist: { cloth: 0x5f9a6a, apron: 0xe8e0c8, hat: 'hood', ico: '🌿' },
  assistant: { cloth: 0x8a6ad0, apron: 0xd8d0f0, hat: 'goggles', ico: '🪨' },
  keeper: { cloth: 0x9a7a4a, apron: 0xd8c8a8, hat: 'crate', ico: '📦' },
  taxi: { cloth: 0xf0c24a, apron: 0x3c4450, hat: 'cap', ico: '🛺' },
  job: { cloth: 0x4a5a8a, apron: 0xe8dcc0, hat: 'banner', ico: '📜' },
};

function npcModel(kind, M) {
  const kit = NPC_KIT[kind] || NPC_KIT.smith;
  const g = new THREE.Group();
  const skin = clayMaterial(PALETTE.skin, { rough: 0.68, emissive: 0.15 });
  const cloth = clayMaterial(kit.cloth, { rough: 0.74, emissive: 0.12 });
  const apron = clayMaterial(kit.apron, { rough: 0.78, emissive: 0.1 });
  const dark = clayMaterial(0x3a3138, { rough: 0.8, emissive: 0.05 });
  // legs + body
  for (const z of [0.16, -0.16]) g.add(part(capsule(0.13, 0.26, { lump: 0.01 }), dark, { pos: [0, 0.34, z] }));
  g.add(part(blob(0.4, 0.46, 0.32, { p: 3.0, lump: 0.03, seed: 2.2, uSeg: 16, vSeg: 12 }), cloth, { pos: [0, 0.92, 0] }));
  g.add(part(blob(0.34, 0.3, 0.06, { p: 4.2, lump: 0.02, seed: 3.4, uSeg: 12, vSeg: 8 }), apron, { pos: [0.3, 0.9, 0] }));
  // head
  g.add(part(ball(0.3, { squash: 0.98, lump: 0.02, seed: 4.4 }), skin, { pos: [0, 1.52, 0] }));
  const eyeMat = clayMaterial(0x2b2b3a, { rough: 0.45, emissive: 0.02 });
  for (const z of [0.13, -0.13]) {
    const e = part(ball(0.055, { lump: 0 }), eyeMat, { pos: [0.26, 1.55, z] });
    e.scale.set(0.5, 1, 1);
    g.add(e);
  }
  // arms
  for (const z of [0.3, -0.3]) {
    g.add(part(capsule(0.09, 0.22), cloth, { pos: [0.02, 1.0, z], rot: [0, 0, 0.1] }));
    g.add(part(ball(0.1, { lump: 0.01 }), skin, { pos: [0.06, 0.82, z] }));
  }
  // hats / props
  if (kit.hat === 'band') {
    g.add(part(torus(0.28, 0.05, { tSeg: 5, rSeg: 16 }), M.cream, { pos: [0, 1.7, 0], rot: [Math.PI / 2, 0, 0] }));
    g.add(part(cylinder(0.035, 0.04, 0.6, { seg: 6 }), M.wood, { pos: [0.42, 0.9, 0.36], rot: [0, 0, -0.5] }));
    g.add(part(blob(0.18, 0.12, 0.14, { p: 4, lump: 0.03, uSeg: 8, vSeg: 6 }), M.steel, { pos: [0.6, 1.16, 0.36], rot: [0, 0, -0.5] }));
  } else if (kit.hat === 'hood') {
    const hood = new THREE.SphereGeometry(0.34, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
    g.add(part(hood, cloth, { pos: [0, 1.62, 0], rot: [0.1, 0, 0] }));
    g.add(part(ball(0.1, { lump: 0.03 }), M.leaf, { pos: [0.3, 1.2, 0.2] }));
  } else if (kit.hat === 'goggles') {
    for (const z of [0.13, -0.13]) {
      g.add(part(torus(0.09, 0.025, { tSeg: 5, rSeg: 12 }), M.steel, { pos: [0.27, 1.64, z], rot: [0, Math.PI / 2, 0] }));
    }
    g.add(part(blob(0.3, 0.1, 0.28, { p: 4, lump: 0.02, uSeg: 10, vSeg: 6 }), dark, { pos: [0, 1.82, 0] }));
  } else if (kit.hat === 'crate') {
    g.add(part(blob(0.34, 0.2, 0.32, { p: 5, lump: 0.03, seed: 8, uSeg: 10, vSeg: 6 }), M.wood, { pos: [0, 1.82, 0] }));
  } else if (kit.hat === 'cap') {
    g.add(part(blob(0.3, 0.12, 0.3, { p: 4, lump: 0.02, uSeg: 12, vSeg: 6 }), clayMaterial(0x3c4450, { rough: 0.7, emissive: 0.1 }), { pos: [0, 1.76, 0] }));
    g.add(part(blob(0.2, 0.05, 0.26, { p: 4, lump: 0, uSeg: 10, vSeg: 4 }), clayMaterial(0x3c4450, { rough: 0.7, emissive: 0.1 }), { pos: [0.28, 1.72, 0] }));
  } else if (kit.hat === 'banner') {
    g.add(part(cylinder(0.04, 0.05, 2.1, { seg: 6 }), M.woodDark, { pos: [-0.42, 1.1, -0.1] }));
    g.add(part(blob(0.3, 0.5, 0.05, { p: 4.4, lump: 0.02, seed: 9, uSeg: 10, vSeg: 8 }), M.accent, { pos: [-0.42, 1.75, -0.1] }));
  }
  return g;
}

function counter(M, color) {
  const g = new THREE.Group();
  g.add(part(blob(1.5, 0.14, 0.6, { p: 4.4, lump: 0.02, seed: 5, uSeg: 16, vSeg: 6 }), M.wood, { pos: [0, 0.9, 0] }));
  for (const x of [-1.15, 1.15]) {
    g.add(part(blob(0.12, 0.5, 0.3, { p: 4, lump: 0.02, uSeg: 8, vSeg: 6 }), M.woodDark, { pos: [x, 0.55, 0] }));
  }
  // awning
  for (let i = 0; i < 5; i++) {
    g.add(part(blob(0.32, 0.07, 0.72, { p: 3.4, lump: 0.02, seed: i, uSeg: 10, vSeg: 6 }), i % 2 ? M.cream : M.accent,
      { pos: [-0.64 + i * 0.32, 1.72 - Math.abs(i - 2) * 0.02, 0], rot: [0.06, 0, 0] }));
  }
  g.add(part(cylinder(0.05, 0.05, 1.7, { seg: 6 }), M.woodDark, { pos: [-1.1, 0.85, -0.45] }));
  g.add(part(cylinder(0.05, 0.05, 1.7, { seg: 6 }), M.woodDark, { pos: [1.1, 0.85, -0.45] }));
  // goods
  g.add(part(ball(0.16, { lump: 0.02 }), clayMaterial(color, { rough: 0.6, emissive: 0.2 }), { pos: [0.5, 1.05, 0.1] }));
  g.add(part(ball(0.12, { lump: 0.02 }), clayMaterial(color, { rough: 0.6, emissive: 0.2 }), { pos: [0.74, 1.02, -0.08] }));
  return g;
}

function portal(M, color) {
  const g = new THREE.Group();
  g.add(part(torus(1.42, 0.2, { tSeg: 10, rSeg: 32 }), M.rock2, { pos: [0, 1.95, 0] }));
  const inner = part(new THREE.CircleGeometry(1.28, 32), glowMaterial(color, 0.34), { pos: [0, 1.95, 0.02], cast: false, receive: false });
  inner.material.side = THREE.DoubleSide;
  g.add(inner);
  const vortex = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    vortex.add(part(torus(0.45 + i * 0.32, 0.035, { tSeg: 5, rSeg: 24 }), glowMaterial(0xffffff, 0.32 - i * 0.06), { rot: [0, 0, i], cast: false }));
  }
  vortex.position.set(0, 1.95, 0.06);
  g.add(vortex);
  g.add(part(blob(1.85, 0.28, 0.95, { p: 4.0, lump: 0.05, seed: 31, uSeg: 18, vSeg: 10 }), M.rock, { pos: [0, 0.2, 0] }));
  return { group: g, vortex, inner };
}

function taxiCart(M) {
  const g = new THREE.Group();
  const body = clayMaterial(0xf0c24a, { rough: 0.6, emissive: 0.16 });
  const dark = clayMaterial(0x3c4450, { rough: 0.7, emissive: 0.08 });
  g.add(part(blob(1.25, 0.5, 0.8, { p: 3.6, lump: 0.04, seed: 12, uSeg: 18, vSeg: 10 }), body, { pos: [0, 0.85, 0] }));
  g.add(part(blob(0.9, 0.4, 0.75, { p: 3.6, lump: 0.03, seed: 14, uSeg: 14, vSeg: 8 }), dark, { pos: [-0.15, 1.32, 0] }));
  for (const z of [0.72, -0.72]) {
    for (const x of [-0.6, 0.62]) {
      g.add(part(torus(0.26, 0.1, { tSeg: 6, rSeg: 14 }), dark, { pos: [x, 0.34, z], rot: [Math.PI / 2, 0, 0] }));
    }
  }
  g.add(part(ball(0.12, { lump: 0 }), glowMaterial(0xfff0b0, 0.95), { pos: [0.95, 1.05, 0.5], cast: false }));
  g.add(part(ball(0.12, { lump: 0 }), glowMaterial(0xfff0b0, 0.95), { pos: [0.95, 1.05, -0.5], cast: false }));
  g.add(part(blob(0.5, 0.22, 0.06, { p: 4, lump: 0, uSeg: 10, vSeg: 6 }), M.cream, { pos: [0, 1.62, 0] }));
  g.add(part(blob(0.3, 0.14, 0.05, { p: 4, lump: 0, uSeg: 8, vSeg: 4 }), M.accent, { pos: [0, 1.62, 0.04] }));
  return g;
}

/* ───────────────────────────── builder ───────────────────────────── */
export function buildRegion(region) {
  const T = THEMES[region.theme] || THEMES.tide;
  const M = matSet(T);
  const root = new THREE.Group();
  root.name = 'region:' + region.id;
  const anim = { time: 0, portals: [], puffs: [], lights: [], bubbles: [] };

  /* base slab */
  const base = new THREE.Group();
  base.add(part(blob(27.4, 1.35, 6.6, { p: 5.0, lump: 0.05, freq: 1.4, seed: 4.2, uSeg: 40, vSeg: 18 }), M.ground, { pos: [0, -1.0, 0] }));
  base.add(part(blob(26.9, 1.9, 6.4, { p: 4.6, lump: 0.09, freq: 1.1, seed: 2.6, uSeg: 36, vSeg: 16 }), M.soil, { pos: [0, -2.5, 0] }));
  base.add(part(blob(26.2, 2.6, 6.1, { p: 4.2, lump: 0.14, freq: 0.9, seed: 6.9, uSeg: 32, vSeg: 16 }), M.soil2, { pos: [0, -4.5, 0] }));
  base.add(part(blob(25.0, 3.2, 5.6, { p: 3.8, lump: 0.2, freq: 0.8, seed: 9.3, uSeg: 28, vSeg: 14 }), M.rock, { pos: [0, -7.2, 0] }));
  const rr = rng(77 + region.stage * 13);
  for (let i = 0; i < 7; i++) {
    const x = -20 + i * 6.4 + rr() * 2;
    const s = 0.7 + rr() * 0.9;
    base.add(part(blob(0.9 * s, 1.5 * s, 0.9 * s, { p: 2.6, lump: 0.12, freq: 1.6, seed: i * 4 + 1, uSeg: 12, vSeg: 10 }), M.rock2,
      { pos: [x, -9.4 - rr() * 1.2, (rr() - 0.5) * 2.5] }));
  }
  root.add(base);

  /* grass / ground fringe */
  const fr = rng(131 + region.stage);
  const fringeMat = region.theme === 'toy' ? M.light : T.ground;
  for (let i = 0; i < 26; i++) {
    const x = -26 + i * 2.05 + (fr() - 0.5) * 0.8;
    const s = 0.5 + fr() * 0.55;
    root.add(part(blob(0.85 * s, 0.5 * s, 0.7 * s, { p: 2.3, lump: 0.1, freq: 2.2, seed: i * 2.7, uSeg: 10, vSeg: 8 }),
      i % 3 ? M.ground : M.ground2, { pos: [x, -0.2 - fr() * 0.25, 6.0 - fr() * 0.5] }));
  }

  /* background hills + floating islets */
  const bg = new THREE.Group();
  const hillDefs = [
    [-19, -24, 13, 5.2], [-2, -27, 16, 6.4], [15, -23, 12, 4.6],
    [-28, -36, 20, 8.2], [8, -38, 22, 9.0],
  ];
  hillDefs.forEach(([x, z, w, h], i) => {
    const m = clayMaterial(i % 2 ? T.hill : T.hill2, { rough: 0.9, emissive: 0.14 });
    bg.add(part(blob(w, h, w * 0.55, { p: 2.5, lump: 0.08, freq: 0.7, seed: i * 5 + 2, uSeg: 24, vSeg: 14 }), m,
      { pos: [x, h * 0.15 - 1.2, z], cast: false, receive: false }));
  });
  if (['star', 'deepsea', 'nightsea'].includes(region.theme)) {
    [[-15, 6.5, -26, 3.0], [17, 9.0, -30, 2.2], [2, 11.0, -34, 3.4]].forEach(([x, y, z, s], i) => {
      const g = new THREE.Group();
      g.add(part(blob(s, s * 0.55, s * 0.8, { p: 3.0, lump: 0.1, freq: 1.4, seed: i * 7, uSeg: 14, vSeg: 10 }), M.ground, {}));
      g.add(part(blob(s * 0.92, s * 0.9, s * 0.72, { p: 2.6, lump: 0.12, freq: 1.1, seed: i * 9 + 3, uSeg: 12, vSeg: 10 }), M.soil2, { pos: [0, -s * 0.55, 0] }));
      g.position.set(x, y, z);
      bg.add(g);
    });
  }
  root.add(bg);

  /* ground decoration (theme) */
  const deco = new THREE.Group();
  const r1 = rng(900 + region.stage * 7);
  // 사냥터는 오른쪽 보스 자리를 비워 두고, 마을은 폭넓게 깐다
  const x1 = region.kind === 'field' ? 10.5 : 23.0;
  const line = (n, fn) => {
    for (let i = 0; i < n; i++) deco.add(fn(i, -24.5 + ((x1 + 24.5) / n) * i + r1() * 1.4, -6 + r1() * 4.6));
  };

  const theme = region.theme;
  if (theme === 'tide' || theme === 'beach' || theme === 'harbor') {
    line(6, (i, x, z) => { const t = tree(i * 13 + 5, 0.9 + (i % 3) * 0.16, M, M.leaf, M.ground2); t.position.set(x, 0, z); return t; });
    line(7, (i, x, z) => { const b = bush(i * 7 + 1, 0.85, M, M.leaf); b.position.set(x, 0, z); return b; });
    line(6, (i, x, z) => { const rk = rock(i * 11 + 3, 0.8 + (i % 3) * 0.2, M); rk.position.set(x, 0, z); return rk; });
  }
  if (theme === 'beach') {
    // water strip behind the play line + shells
    const water = part(blob(30, 0.5, 7, { p: 4, lump: 0.06, freq: 1.2, seed: 22, uSeg: 30, vSeg: 10 }), M.water, { pos: [0, -0.55, -11], cast: false });
    deco.add(water);
    anim.water = water;
    for (let i = 0; i < 7; i++) {
      deco.add(part(blob(2.2, 0.16, 0.24, { p: 3.0, lump: 0.04, seed: i * 3, uSeg: 10, vSeg: 6 }), clayMaterial(0xeafaff, { rough: 0.35, emissive: 0.3 }),
        { pos: [-21 + i * 6.2, 0.02, -6.6], cast: false }));
    }
    for (let i = 0; i < 16; i++) {
      const s2 = 0.13 + r1() * 0.12;
      deco.add(part(ball(s2, { lump: 0 }), clayMaterial(0xfff3dc, { rough: 0.5, emissive: 0.25 }), {
        pos: [-24 + i * 3.1, 0.05, 2 + r1() * 3],
      }));
    }
    // parasols + driftwood
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.add(part(cylinder(0.06, 0.07, 2.0, { seg: 6 }), M.wood, { pos: [0, 1.0, 0] }));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        g.add(part(blob(0.55, 0.06, 0.55, { p: 3.0, lump: 0.03, seed: k, uSeg: 8, vSeg: 5 }), k % 2 ? M.accent : M.cream,
          { pos: [Math.cos(a) * 0.42, 2.02 - Math.abs(k - 3) * 0.02, Math.sin(a) * 0.42], rot: [0, a, 0.05] }));
      }
      g.position.set(-20 + i * 8.4, 0, 1.6 + r1() * 1.4);
      deco.add(g);
    }
    for (let i = 0; i < 3; i++) {
      deco.add(part(capsule(0.12, 1.1, { lump: 0.04 }), M.woodDark, { pos: [-14 + i * 9, 0.16, 3.2], rot: [0, 0, Math.PI / 2 + r1() * 0.3] }));
    }
  }
  if (theme === 'toy') {
    // giant toy blocks + candy canes + a big ball
    for (let i = 0; i < 7; i++) {
      const s = 0.7 + r1() * 0.5;
      const col = [0xff8fb0, 0x7ad0ff, 0xffe066, 0x9ae08a, 0xc9a8ff][i % 5];
      const g = new THREE.Group();
      g.add(part(new THREE.BoxGeometry(s * 1.6, s * 1.6, s * 1.6), clayMaterial(col, { rough: 0.6, emissive: 0.2 }), { pos: [0, s * 0.8, 0], rot: [0, r1() * 0.6, 0] }));
      g.position.set(-23 + i * 7.2, 0, -5 + r1() * 4);
      deco.add(g);
      if (i % 2 === 0) {
        const g2 = new THREE.Group();
        const s3 = 0.55 + r1() * 0.25;
        g2.add(part(new THREE.BoxGeometry(s3 * 1.5, s3 * 1.5, s3 * 1.5), clayMaterial(col, { rough: 0.6, emissive: 0.22 }), { pos: [0, s3 * 0.75, 0], rot: [0, r1(), 0] }));
        g2.position.set(-20 + i * 6.4, 0, 2.6 + r1() * 1.4);
        deco.add(g2);
      }
    }
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.add(part(cylinder(0.09, 0.09, 2.2, { seg: 8 }), clayMaterial(0xfff6f8, { rough: 0.6, emissive: 0.2 }), { pos: [0, 1.1, 0] }));
      for (let k = 0; k < 5; k++) g.add(part(torus(0.095, 0.035, { tSeg: 4, rSeg: 12 }), clayMaterial(0xff6f9a, { rough: 0.6, emissive: 0.24 }), { pos: [0, 0.3 + k * 0.42, 0], rot: [Math.PI / 2, 0, 0] }));
      g.position.set(-19 + i * 12, 0, -1 - r1() * 3);
      deco.add(g);
    }
    deco.add(part(ball(0.7, { lump: 0.02 }), clayMaterial(0x8fe0ff, { rough: 0.5, emissive: 0.24 }), { pos: [9, 0.7, 2.4] }));
  }
  if (theme === 'jungle') {
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const h = 3.0 + r1() * 1.8;
      g.add(part(capsule(0.15, h * 0.86, { lump: 0.02 }), M.woodDark, { pos: [0, h * 0.52, 0] }));
      for (let k = 0; k < 5; k++) {
        const a = k * 1.26 + i * 0.7;
        const blade = part(blob(1.35, 0.09, 0.34, { p: 2.6, lump: 0.07, seed: i * 5 + k, uSeg: 12, vSeg: 6 }), k % 2 ? M.leaf : M.ground2,
          { pos: [Math.cos(a) * 0.95, h - 0.12 - k * 0.04, Math.sin(a) * 0.5], rot: [0, a, -0.35 - (k % 2) * 0.12] });
        g.add(blade);
      }
      g.add(part(ball(0.22, { lump: 0.03 }), M.leaf, { pos: [0, h + 0.02, 0] }));
      g.position.set(-24 + i * 6.6, 0, -6 + r1() * 9);
      deco.add(g);
    }
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const h = 2.2 + r1() * 1.2;
      g.add(part(blob(0.5, h / 2, 0.5, { p: 4.0, lump: 0.06, seed: i * 3, uSeg: 12, vSeg: 8 }), M.rock2, { pos: [0, h / 2, 0] }));
      g.add(part(blob(0.62, 0.14, 0.62, { p: 4.0, lump: 0.04, uSeg: 12, vSeg: 6 }), M.leaf, { pos: [0, h, 0] }));
      g.position.set(-21 + i * 8.4, 0, -3 - r1() * 4);
      deco.add(g);
    }
  }
  if (theme === 'ice') {
    for (let i = 0; i < 9; i++) {
      const c = crystal(i * 3 + 1, 0.9 + r1() * 0.8, i % 2 ? 0xbfeaff : 0x8fe3ff);
      c.position.set(-24 + i * 5.6, 0, -5 + r1() * 8);
      deco.add(c);
    }
    for (let i = 0; i < 8; i++) {
      deco.add(part(blob(1.2 + r1() * 0.8, 0.4, 0.9, { p: 2.4, lump: 0.1, seed: i * 7, uSeg: 12, vSeg: 8 }), M.light,
        { pos: [-22 + i * 6.2, 0.2, -4 + r1() * 7] }));
    }
  }
  if (theme === 'ice') {
    // 얼음 동굴 벽: 뒤쪽에 어두운 얼음 절벽 + 고드름
    for (let i = 0; i < 7; i++) {
      const wall = new THREE.Group();
      const h = 5 + r1() * 3.4;
      wall.add(part(blob(2.3, h / 2, 1.5, { p: 3.4, lump: 0.1, freq: 1.4, seed: i * 5 + 1, uSeg: 14, vSeg: 10 }), M.rock2, { pos: [0, h / 2 - 1.4, 0] }));
      wall.add(part(blob(1.2, 0.18, 1.1, { p: 3.0, lump: 0.06, seed: i * 7 + 2, uSeg: 10, vSeg: 6 }), M.rock, { pos: [0, h - 1.38, 0.1] }));
      for (let k = 0; k < 3; k++) {
        const ih = 0.5 + r1() * 1.1;
        wall.add(part(new THREE.ConeGeometry(0.11, ih, 5), clayMaterial(0xbfeaff, { rough: 0.2, emissive: 0.4 }), { pos: [(r1() - 0.5) * 1.6, h - 1.5 - ih / 2, 0.5], rot: [Math.PI, 0, 0] }));
      }
      wall.position.set(-22 + i * 7.4, 0, -10 - r1() * 2);
      deco.add(wall);
    }
  }
  if (theme === 'volcano') {
    for (let i = 0; i < 5; i++) {
      const pool = part(blob(1.8 + r1(), 0.06, 1.1, { p: 2.6, lump: 0.05, seed: i * 9, uSeg: 14, vSeg: 8 }), glowMaterial(0xff8a3a, 0.9), { pos: [-20 + i * 10, 0.03, -1 + r1() * 3], cast: false });
      deco.add(pool);
      anim.lights.push(pool);
    }
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const h = 1.4 + r1() * 2.2;
      g.add(part(blob(0.8, h / 2, 0.7, { p: 3.0, lump: 0.12, freq: 2, seed: i * 5, uSeg: 12, vSeg: 8 }), M.rock2, { pos: [0, h / 2, 0] }));
      g.add(part(blob(0.5, 0.2, 0.45, { p: 3.0, lump: 0.1, uSeg: 10, vSeg: 6 }), M.accent, { pos: [0, h + 0.1, 0] }));
      g.position.set(-23 + i * 6.4, 0, -6 + r1() * 9);
      deco.add(g);
    }
    // steam puffs
    for (let i = 0; i < 5; i++) {
      const p = part(ball(0.3 + i * 0.05, { lump: 0.05 }), clayMaterial(0xf0e0d0, { rough: 0.9, emissive: 0.3 }), { pos: [-14 + i * 6, 1.2, -2], cast: false });
      p.userData.steam = i;
      deco.add(p);
      anim.puffs.push(p);
    }
  }
  if (theme === 'canyon') {
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const h = 3 + r1() * 3;
      for (let k = 0; k < 4; k++) {
        g.add(part(blob(1.5 - k * 0.2, 0.7, 1.0, { p: 3.4, lump: 0.1, seed: i * 7 + k, uSeg: 12, vSeg: 8 }), k % 2 ? M.rock : M.rock2, { pos: [0, 0.6 + k * h * 0.26, 0] }));
      }
      g.add(part(blob(1.07, 0.12, 1.06, { p: 3.4, lump: 0.04, uSeg: 10, vSeg: 6 }), M.light, { pos: [0, 0.72 + 3 * h * 0.26, 0] }));
      g.position.set(-24 + i * 6.8, 0, -3 - r1() * 6);
      deco.add(g);
    }
    for (let i = 0; i < 6; i++) {
      const arc = part(torus(2.2 + i * 0.4, 0.018, { tSeg: 4, rSeg: 20, arc: Math.PI * 0.55 }), glowMaterial(0xfff0d0, 0.16),
        { pos: [-22 + i * 8.4, 4.4 + r1() * 1.6, -7.5], rot: [0.9, 0.4 + r1(), 0.2 + i * 0.05], cast: false });
      deco.add(arc);
      anim.ribbons = anim.ribbons || [];
      anim.ribbons.push(arc);
    }
  }
  if (theme === 'nightsea') {
    // bridge deck behind the play line, lamp posts and lanterns
    const deck = part(blob(28, 0.28, 1.6, { p: 4.4, lump: 0.03, seed: 5, uSeg: 26, vSeg: 8 }), M.rock2, { pos: [0, 1.6, -10], cast: false });
    deco.add(deck);
    for (let i = 0; i < 9; i++) {
      const x = -22 + i * 5.5;
      deco.add(part(cylinder(0.08, 0.1, 2.6, { seg: 6 }), M.steel, { pos: [x, 3.0, -10] }));
      const l = part(ball(0.16, { lump: 0 }), glowMaterial(0xffd166, 0.95), { pos: [x, 4.3, -10], cast: false });
      deco.add(l);
      anim.lights.push(l);
    }
    for (let i = 0; i < 5; i++) {
      const lt = lantern(-20 + i * 10, 0, -2 - r1() * 2, 0xffc060, M);
      deco.add(lt.group);
      anim.lights.push(lt.bulb);
    }
    const water = part(blob(30, 0.4, 8, { p: 4, lump: 0.05, freq: 1.1, seed: 33, uSeg: 28, vSeg: 10 }), M.water, { pos: [0, -0.7, -14], cast: false });
    deco.add(water);
  }
  if (theme === 'deepsea') {
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const h = 2.4 + r1() * 2.6;
      for (let k = 0; k < 4; k++) {
        g.add(part(blob(0.22, h / 2, 0.12, { p: 3.0, lump: 0.06, seed: i * 5 + k, uSeg: 8, vSeg: 6 }), M.leaf,
          { pos: [Math.sin(k * 1.4 + i) * 0.5, h * 0.5, Math.cos(k * 1.4) * 0.35], rot: [0, k, Math.sin(k + i) * 0.25] }));
      }
      g.position.set(-24 + i * 6, 0, -5 + r1() * 9);
      deco.add(g);
    }
    for (let i = 0; i < 7; i++) {
      const c = part(blob(0.7, 0.5, 0.6, { p: 2.6, lump: 0.12, seed: i * 3, uSeg: 10, vSeg: 8 }), clayMaterial(i % 2 ? 0xff9ec0 : 0xffd08a, { rough: 0.7, emissive: 0.2 }), { pos: [-21 + i * 7, 0.4, -3 + r1() * 5] });
      deco.add(c);
    }
    for (let i = 0; i < 12; i++) {
      const b = part(ball(0.1 + r1() * 0.12, { lump: 0 }), glowMaterial(0xbfe8ff, 0.5), { pos: [-24 + r1() * 48, 0.6 + r1() * 4, -2 + r1() * 6], cast: false });
      deco.add(b);
      anim.bubbles.push(b);
    }
    const haze = part(blob(30, 2.4, 8, { p: 4, lump: 0.06, freq: 1.0, seed: 44, uSeg: 26, vSeg: 12 }), clayMaterial(0x4f9ac0, { rough: 0.2, emissive: 0.2, opacity: 0.16 }), { pos: [0, 2.6, -9], cast: false, receive: false });
    deco.add(haze);
  }
  if (theme === 'star') {
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.add(part(blob(1.4, 0.3, 1.2, { p: 3.6, lump: 0.04, seed: i * 7, uSeg: 14, vSeg: 8 }), M.rock, { pos: [0, 0, 0] }));
      g.add(part(cylinder(0.07, 0.09, 1.6, { seg: 6 }), M.steel, { pos: [0, 0.9, 0] }));
      g.add(part(torus(0.5, 0.04, { tSeg: 5, rSeg: 18 }), M.accent, { pos: [0, 1.7, 0], rot: [Math.PI / 2.4, 0, 0] }));
      g.position.set(-23 + i * 8.4, 0.4 + r1() * 1.4, -4 - r1() * 5);
      deco.add(g);
    }
    for (let i = 0; i < 10; i++) {
      const dome = part(new THREE.SphereGeometry(0.8 + r1() * 0.6, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), clayMaterial(0xa8c8ff, { rough: 0.3, emissive: 0.3, opacity: 0.7 }), { pos: [-20 + i * 5.2, 0.1, -2 + r1() * 4] });
      deco.add(dome);
    }
    for (let i = 0; i < 18; i++) {
      const s = part(ball(0.07 + r1() * 0.06, { lump: 0 }), glowMaterial(0xffffff, 0.8), { pos: [-26 + r1() * 52, 2 + r1() * 12, -6 - r1() * 10], cast: false });
      deco.add(s);
      anim.lights.push(s);
    }
  }
  if (theme === 'marinetop') {
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const h = 4.5 + r1() * 6;
      const w = 1.5 + r1() * 1.1;
      g.add(part(blob(w, h / 2, w * 0.75, { p: 5.5, lump: 0.02, seed: i * 7, uSeg: 14, vSeg: 10 }), i % 2 ? M.rock : M.soil2, { pos: [0, h / 2, 0] }));
      g.add(part(blob(w * 1.1, 0.18, w * 0.85, { p: 5.0, lump: 0.02, seed: i * 9 + 1, uSeg: 12, vSeg: 6 }), M.light, { pos: [0, h, 0] }));
      g.add(part(blob(0.16, 0.5, 0.16, { p: 4.0, lump: 0, seed: i, uSeg: 6, vSeg: 4 }), M.steel, { pos: [0, h + 0.4, 0] }));
      for (let k = 0; k < 6; k++) {
        for (const zz of [0.42, -0.42]) {
          const win = part(blob(0.13, 0.17, 0.05, { p: 4, lump: 0, uSeg: 6, vSeg: 4 }), glowMaterial(k % 2 ? 0xffd9a0 : 0xbfe8ff, 0.85),
            { pos: [(k % 2 ? 0.34 : -0.34) * w, 0.9 + k * (h - 1.6) / 6, zz * w * 0.75], cast: false });
          g.add(win);
          anim.lights.push(win);
        }
      }
      g.position.set(-23 + i * 6.6, 0, -6 - r1() * 6);
      deco.add(g);
    }
    const deck = part(blob(28, 0.24, 6.4, { p: 4.6, lump: 0.03, seed: 8, uSeg: 26, vSeg: 10 }), M.rock, { pos: [0, 0.02, 0], cast: false, receive: true });
    deco.add(deck);
  }
  root.add(deco);

  /* floating islets (all themes — the whole world is clay on air) */
  [[-15, 5.5, -26, 3.0], [17, 8.5, -30, 2.2], [2, 10.5, -34, 3.4]].forEach(([x, y, z, s2], i) => {
    const g = new THREE.Group();
    g.add(part(blob(s2, s2 * 0.55, s2 * 0.8, { p: 3.0, lump: 0.1, freq: 1.4, seed: i * 7 + 1, uSeg: 14, vSeg: 10 }), M.ground, {}));
    g.add(part(blob(s2 * 0.92, s2 * 0.9, s2 * 0.72, { p: 2.6, lump: 0.12, freq: 1.1, seed: i * 9 + 3, uSeg: 12, vSeg: 10 }), M.soil2, { pos: [0, -s2 * 0.55, 0] }));
    g.position.set(x, y, z);
    if (region.theme !== 'deepsea' && region.theme !== 'star') g.add(tree(i * 21 + 5, s2 * 0.3, M, M.leaf, M.ground2));
    bg.add(g);
  });

  /* instanced ground cover — one draw call each, like the M1 meadow */
  const landThemes = ['tide', 'beach', 'toy', 'jungle', 'harbor', 'ice', 'canyon', 'volcano', 'marinetop'];
  if (landThemes.includes(theme)) {
    const tuftGeo = new THREE.ConeGeometry(0.17, 0.3, 6);
    tuftGeo.translate(0, 0.15, 0);
    const tuftCol = { beach: 0xcfd6a0, ice: 0xe4f6ff, volcano: 0x9a8a5a, marinetop: 0x9aa8b8, canyon: 0xd8b884 }[theme] || T.light;
    const tuftMat = clayMaterial(tuftCol, { rough: 0.8, emissive: 0.16 });
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, 170);
    tufts.castShadow = false;
    tufts.receiveShadow = true;
    const mtx = new THREE.Matrix4();
    const q4 = new THREE.Quaternion();
    const sc4 = new THREE.Vector3();
    const pos4 = new THREE.Vector3();
    const col4 = new THREE.Color();
    const r5 = rng(4242 + region.stage * 3);
    const base = new THREE.Color(T.ground);
    for (let i = 0; i < 170; i++) {
      pos4.set(-25.5 + r5() * 51, 0, -5.4 + r5() * 10.8);
      q4.setFromEuler(new THREE.Euler(0, r5() * Math.PI * 2, (r5() - 0.5) * 0.22));
      const s3 = 0.5 + r5() * 0.55;
      sc4.set(s3, s3 * (0.85 + r5() * 0.6), s3);
      mtx.compose(pos4, q4, sc4);
      tufts.setMatrixAt(i, mtx);
      col4.copy(base).offsetHSL((r5() - 0.5) * 0.05, (r5() - 0.5) * 0.1, (r5() - 0.5) * 0.16);
      tufts.setColorAt(i, col4);
    }
    tufts.instanceMatrix.needsUpdate = true;
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    deco.add(tufts);

    const flowerGeo = ball(0.062, { lump: 0 });
    const flowerMat = clayMaterial(0xfff3cf, { rough: 0.7, emissive: 0.28 });
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, 90);
    flowers.castShadow = false;
    const r6 = rng(9091 + region.stage);
    for (let i = 0; i < 90; i++) {
      const cx = -24 + Math.floor(r6() * 16) * 3.1;
      pos4.set(cx + (r6() - 0.5) * 1.6, 0.2 + r6() * 0.12, -4.6 + r6() * 9.0);
      q4.setFromEuler(new THREE.Euler(r6(), r6() * 3, r6()));
      sc4.setScalar(0.75 + r6() * 0.5);
      mtx.compose(pos4, q4, sc4);
      flowers.setMatrixAt(i, mtx);
      const pal = [0xfff3cf, 0xffb7c9, 0xcbb6ff, 0xffe58a];
      col4.setHex(pal[Math.floor(r6() * pal.length)]);
      flowers.setColorAt(i, col4);
    }
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    deco.add(flowers);

    const pebGeo = ball(0.1, { lump: 0.03 });
    const pebMat = clayMaterial(T.rock, { rough: 0.85 });
    const pebbles = new THREE.InstancedMesh(pebGeo, pebMat, 36);
    const r7 = rng(555 + region.stage);
    for (let i = 0; i < 36; i++) {
      pos4.set(-25 + r7() * 50, 0.05, -5 + r7() * 10);
      q4.setFromEuler(new THREE.Euler(r7(), r7() * 3, r7()));
      sc4.set(0.7 + r7() * 0.9, 0.45 + r7() * 0.3, 0.7 + r7() * 0.9);
      mtx.compose(pos4, q4, sc4);
      pebbles.setMatrixAt(i, mtx);
    }
    pebbles.instanceMatrix.needsUpdate = true;
    deco.add(pebbles);
  }

  /* platforms (shared physics with hero) */
  const platforms = STAGE.platforms;
  platforms.forEach((p, i) => {
    const g = new THREE.Group();
    const baseH = p.h + 1.8;
    g.add(part(blob(p.w / 2 + 0.2, baseH / 2, p.d / 2 + 0.15, { p: 3.0, lump: 0.1, freq: 1.9, seed: 60 + i, uSeg: 22, vSeg: 14 }), M.rock,
      { pos: [0, p.h - baseH / 2, 0] }));
    g.add(part(blob(p.w / 2 - 0.08, 0.15, p.d / 2 - 0.1, { p: 3.0, lump: 0.06, freq: 2.4, seed: 70 + i, uSeg: 18, vSeg: 8 }), M.ground,
      { pos: [0, p.h - 0.02, 0] }));
    g.position.set(p.x, 0, 0);
    root.add(g);
  });

  /* play line path */
  const pr = rng(777 + region.stage);
  for (let i = 0; i < 16; i++) {
    const x = -15 + i * 2.55 + (pr() - 0.5) * 0.8;
    root.add(part(blob(1.6 + pr() * 0.4, 0.03, 0.62 + pr() * 0.2, { p: 2.4, lump: 0.06, freq: 1.6, seed: i * 3.3, uSeg: 14, vSeg: 8 }),
      M.light, { pos: [x, 0.012, 0.15 + (pr() - 0.5) * 0.2], rot: [0, (pr() - 0.5) * 0.5, 0], cast: false }));
  }

  /* ─── NPCs / portal / taxi ─── */
  const npcs = [];
  const portals = [];
  const porter = portal(M, T.accent);
  const porterGroup = porter.group;
  const taxiGroup = taxiCart(M);

  if (region.kind === 'village') {
    porterGroup.position.set(8.5, 0, -2.4);
    taxiGroup.position.set(1.5, 0, -2.0);
    taxiGroup.rotation.y = -0.1;
    root.add(porterGroup, taxiGroup);
    anim.portals.push(porter);

    const defs = [
      { id: 'smith', action: 'shop:equip', x: -21, z: -2.2, labelKey: 'npc.smith', shopKey: 'shop.equip' },
      { id: 'herbalist', action: 'shop:potion', x: -16.5, z: -2.0, labelKey: 'npc.herbalist', shopKey: 'shop.potion' },
      { id: 'assistant', action: 'shop:enhance', x: -12, z: -2.2, labelKey: 'npc.assistant', shopKey: 'shop.enhance' },
      { id: 'keeper', action: 'shop:warehouse', x: -7.5, z: -2.0, labelKey: 'npc.keeper', shopKey: 'shop.warehouse' },
      { id: 'taxi', action: 'taxi', x: 1.5, z: -1.0, labelKey: 'npc.taxi', shopKey: 'panel.taxi' },
      { id: 'job', action: 'jobs', x: 13.5, z: -2.0, labelKey: 'npc.job', shopKey: 'panel.jobs' },
    ];
    for (const d of defs) {
      const g = new THREE.Group();
      if (d.id !== 'taxi') {
        const c = counter(M, d.id === 'herbalist' ? 0x8fd99a : d.id === 'smith' ? 0xc9d4de : d.id === 'assistant' ? 0xc9a8ff : 0xffd9a0);
        c.position.set(0, 0, 0.55);
        g.add(c);
        g.add(part(blob(0.9, 0.06, 0.4, { p: 3.4, lump: 0.02, seed: 11, uSeg: 10, vSeg: 6 }), M.woodDark, { pos: [0, 0.04, 1.5] }));
      } else {
        g.add(part(blob(1.3, 0.06, 1.0, { p: 3.4, lump: 0.02, seed: 12, uSeg: 12, vSeg: 8 }), M.cream, { pos: [0, 0.04, 0.4] }));
      }
      const body = npcModel(d.id, M);
      body.position.set(0, 0, -0.35);
      g.add(body);
      g.position.set(d.x, 0, d.z);
      root.add(g);
      npcs.push({
        id: d.id, action: d.action, labelKey: d.labelKey, ico: NPC_KIT[d.id].ico || '💬',
        x: d.x, y: 2.6, z: d.z + 1.2, group: g, body,
      });
    }
  } else {
    porterGroup.position.set(-22.6, 0, -2.4);
    root.add(porterGroup);
    anim.portals.push(porter);
    const exit = portal(M, 0xffd9a0);
    exit.group.position.set(22.6, 0, -2.4);
    root.add(exit.group);
    anim.portals.push(exit);
    portals.push(
      { id: 'back', x: -22.6, target: region.village, labelKey: 'portal.back', ring: porter, toVillage: true },
      { id: 'next', x: 22.6, target: region.next, labelKey: 'portal.next', ring: exit, toVillage: false },
    );
    // boss shrine
    const shrine = new THREE.Group();
    shrine.add(part(blob(3.2, 0.3, 1.2, { p: 4.4, lump: 0.05, seed: 88, uSeg: 18, vSeg: 8 }), M.rock2, { pos: [0, 0.16, 0] }));
    for (const dx of [-1.9, 1.9]) {
      shrine.add(part(blob(0.42, 2.1, 0.5, { p: 3.6, lump: 0.08, seed: 80 + dx * 3, uSeg: 12, vSeg: 8 }), M.rock, { pos: [dx, 1.9, -2.4] }));
      shrine.add(part(blob(0.5, 0.22, 0.55, { p: 4.0, lump: 0.05, seed: 82 + dx * 3, uSeg: 10, vSeg: 6 }), M.rock2, { pos: [dx, 0.24, -2.4] }));
    }
    shrine.add(part(blob(2.5, 0.36, 0.6, { p: 4.4, lump: 0.06, seed: 85, uSeg: 16, vSeg: 8 }), M.rock2, { pos: [0, 4.05, -2.4] }));
    shrine.add(part(blob(0.34, 0.4, 0.4, { p: 3.4, lump: 0.05, seed: 86, uSeg: 10, vSeg: 8 }), M.gold, { pos: [0, 4.4, -2.4] }));
    shrine.position.set(15.4, 0, 0);
    const gate = part(torus(1.15, 0.11, { tSeg: 8, rSeg: 26 }), glowMaterial(T.accent, 0.6), { pos: [0, 2.4, -2.4], cast: false });
    shrine.add(gate);
    anim.lights.push(gate);
    root.add(shrine);
  }

  if (region.kind === 'village') {
    portals.push({ id: 'field', x: 8.5, target: region.field, labelKey: 'portal.field', ring: porter, toVillage: false });
  }

  /* ─── update ─── */
  function update(dt) {
    anim.time += dt;
    for (const p of anim.portals) {
      p.vortex.rotation.z += dt * 1.6;
      p.vortex.rotation.y = Math.sin(anim.time * 0.6) * 0.15;
      p.inner.material.opacity = 0.26 + Math.sin(anim.time * 2.1) * 0.09;
      p.inner.scale.setScalar(1 + Math.sin(anim.time * 1.7) * 0.03);
    }
    for (const p of anim.puffs) {
      p.position.y += dt * 0.5;
      p.position.x += Math.sin(anim.time * 0.9 + p.userData.steam) * dt * 0.1;
      p.scale.setScalar(1 + (p.position.y % 2) * 0.3);
      if (p.position.y > 4) p.position.y = 1.0;
    }
    for (const b of anim.bubbles) {
      b.position.y += dt * 0.35;
      b.position.x += Math.sin(anim.time + b.position.y) * dt * 0.15;
      if (b.position.y > 5) b.position.y = 0.3;
    }
    for (const l of anim.lights) {
      if (l.material && l.material.opacity !== undefined) l.material.opacity = 0.55 + Math.sin(anim.time * 2.2 + l.position.x) * 0.3;
    }
    for (const rb of anim.ribbons || []) {
      rb.rotation.z += dt * 0.12;
      if (rb.material) rb.material.opacity = 0.1 + Math.abs(Math.sin(anim.time * 0.8 + rb.position.x)) * 0.12;
    }
    if (taxiGroup.parent) taxiGroup.position.y = Math.abs(Math.sin(anim.time * 1.6)) * 0.03;
  }

  function dispose() {
    root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  }

  return { root, update, npcs, portals, taxi: taxiGroup.parent ? { x: 1.5 } : null, theme: T, dispose, platforms };
}

export { STAGE };
