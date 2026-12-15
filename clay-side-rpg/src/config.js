/**
 * config.js — single source of truth for names and tuning (M2).
 *
 * Everything user-visible that must stay consistent across the build lives
 * here as an original-naming constant (`WORLD_REGIONS`, `JOBS`, `CURRENCY_NAME`,
 * `CASH_COIN_NAME`, …) so a rename is one line and nothing Nexon-flavoured
 * leaks into the game.
 */

export const GAME_TITLE = 'TIDEBLADE: CLAYSIDE';
export const GAME_SUBTITLE_KEY = 'title.subtitle';
export const BUILD_TAG = 'M2 · 2nd Milestone';

/* ───────────────────────────── currency ───────────────────────────── */
export const CURRENCY_NAME = '물방울';   // 일반 화폐 (water drops)
export const CASH_COIN_NAME = '별조개';  // 캐시 재화 (star shell, 1 = 30 cash)
export const CASH_TO_COIN = 30;          // 1 별조개 = 30 캐시 (테스트 재화)

export const LANG_LIST = ['ko', 'en', 'ja', 'es', 'pt-BR'];
export const LANG_LABEL = { ko: 'KO', en: 'EN', ja: 'JA', es: 'ES', 'pt-BR': 'PT' };

/* ─────────────────────────── stage / physics ─────────────────────────── */
export const TUNE = {
  stage: { minX: -25.2, maxX: 25.2, groundY: 0 },
  hero: {
    speed: 6.4,
    accel: 46,
    friction: 58,
    airAccel: 26,
    jumpSpeed: 12.2,
    gravity: 34,
    maxFall: 30,
    hp: 120,
    mp: 100,
    mpRegen: 6.5,
    dashSpeed: 19,
    dashTime: 0.19,
    dashCooldown: 0.62,
    invuln: 0.55,
    /** melee 3-hit combo (damage is a multiple of attackPower) */
    combo: [
      { windup: 0.085, active: 0.075, recover: 0.15, mul: 1.0, reach: 2.05, h: 1.55, knock: 2.4 },
      { windup: 0.075, active: 0.075, recover: 0.16, mul: 1.15, reach: 2.15, h: 1.55, knock: 2.9 },
      { windup: 0.14, active: 0.11, recover: 0.24, mul: 1.9, reach: 2.5, h: 1.75, knock: 6.4 },
    ],
    /** ranged basic attack cadence */
    shotCd: 0.46,
  },
  feel: {
    hitstopLight: 0.045,
    hitstopHeavy: 0.085,
    shakeLight: 0.16,
    shakeHeavy: 0.42,
  },
  auto: {
    attackMul: 0.7, expMul: 0.7, dropMul: 0.6,
    // §3-1 누적 하락: 30분마다 -5%p, 하한 50%
    decaySec: 1800, decayStep: 0.05, decayFloor: 0.5,
  },
  level: { max: 100 },
};

export const STAGE = {
  minX: TUNE.stage.minX,
  maxX: TUNE.stage.maxX,
  cameraMinX: -19.5,
  cameraMaxX: 19.5,
  // platforms are per region (`region.platforms`), this is the shared fallback
  platforms: [
    { x: -4.2, y: 1.75, w: 5.6, d: 4.2, h: 0.9 },
    { x: 8.6, y: 3.15, w: 4.4, d: 3.6, h: 0.8 },
  ],
};

/* ───────────────────────────── jobs (§6-1) ───────────────────────────── */
/** Advancements: rank 1 at lv1, 2 at 30, 3 at 60, 4 at 100. */
export const ADVANCEMENT = [
  { rank: 1, level: 1, key: 'adv.1' },
  { rank: 2, level: 30, key: 'adv.2' },
  { rank: 3, level: 60, key: 'adv.3' },
  { rank: 4, level: 100, key: 'adv.4' },
];

/**
 * Skills. `mul` multiplies hero.attackPower; `kind` is the behaviour the hero
 * implements. Names are original (clay + Busan motifs).
 */
export const SKILLS = {
  whirl: { id: 'whirl', kind: 'spin', mp: 26, cd: 4.2, mul: 0.62, ticks: 6, radius: 3.35, color: 0xa9e0ff },
  wave: { id: 'wave', kind: 'wave', mp: 34, cd: 5.6, mul: 2.6, speed: 16, radius: 1.9, color: 0xffe6a8 },
  tidalEdge: { id: 'tidalEdge', kind: 'slash', mp: 40, cd: 7.2, mul: 3.6, reach: 3.1, knock: 9, color: 0xdff0ff },
  tideGuard: { id: 'tideGuard', kind: 'guard', mp: 30, cd: 9.5, mul: 1.4, radius: 3.2, dur: 4.2, color: 0x9fd8ff },

  pierceShot: { id: 'pierceShot', kind: 'projectile', mp: 22, cd: 2.6, mul: 1.9, count: 1, speed: 20, pierce: 5, color: 0xfff0b0 },
  arrowRain: { id: 'arrowRain', kind: 'rain', mp: 36, cd: 8.0, mul: 1.05, ticks: 4, radius: 4.2, color: 0xfff3c4 },
  galeVolley: { id: 'galeVolley', kind: 'projectile', mp: 40, cd: 7.6, mul: 1.55, count: 5, spread: 0.26, speed: 18, pierce: 2, color: 0xd8f2ff },
  wingStep: { id: 'wingStep', kind: 'blink', mp: 24, cd: 5.0, mul: 1.6, dist: -5.6, area: 2.4, color: 0xffffff },

  emberBurst: { id: 'emberBurst', kind: 'nova', mp: 28, cd: 4.0, mul: 2.2, radius: 3.2, color: 0xff8a4a },
  frostNova: { id: 'frostNova', kind: 'nova', mp: 34, cd: 6.0, mul: 2.6, radius: 4.4, color: 0x9fd8ff, slow: 2.5 },
  stormCall: { id: 'stormCall', kind: 'rain', mp: 42, cd: 8.6, mul: 1.45, ticks: 4, radius: 4.6, color: 0xffe98a },
  saltLance: { id: 'saltLance', kind: 'projectile', mp: 36, cd: 6.0, mul: 3.4, count: 1, speed: 23, pierce: 9, color: 0xbfe8ff },

  beaconBlast: { id: 'beaconBlast', kind: 'nova', mp: 38, cd: 7.4, mul: 3.0, radius: 5.0, color: 0xfff2c0 },
  healField: { id: 'healField', kind: 'heal', mp: 34, cd: 7.0, mul: 0.9, heal: 0.4, radius: 3.6, color: 0xb6f2c2 },
  blessCircle: { id: 'blessCircle', kind: 'buff', mp: 30, cd: 12.0, dur: 9, atkMul: 1.3, speedMul: 1.15, color: 0xffe9a8 },
  dawnHymn: { id: 'dawnHymn', kind: 'hymn', mp: 46, cd: 15.0, mul: 1.2, heal: 0.62, atkMul: 1.4, dur: 10, radius: 4.2, color: 0xfff6d8 },

  shadowStep: { id: 'shadowStep', kind: 'blink', mp: 22, cd: 3.4, mul: 2.4, dist: 4.2, area: 2.2, backstab: true, color: 0xc9b4ff },
  fanOfKnives: { id: 'fanOfKnives', kind: 'projectile', mp: 30, cd: 5.4, mul: 1.15, count: 7, spread: 0.5, speed: 15, pierce: 1, color: 0xdcd6ff },
  smokeBomb: { id: 'smokeBomb', kind: 'nova', mp: 30, cd: 8.2, mul: 1.7, radius: 3.8, color: 0x9aa4b8, evade: 1.7 },
  venomStab: { id: 'venomStab', kind: 'slash', mp: 26, cd: 4.6, mul: 2.9, reach: 2.2, knock: 4, color: 0xc9ff9a },
};

/**
 * §6-1 five jobs. `basic` describes the left-click/J attack, `skills` lists the
 * skill ids unlocked at each advancement rank.
 */
export const JOBS = {
  tideblade: {
    id: 'tideblade', nameKey: 'job.tideblade', weapon: 'sword', basic: 'melee',
    hp: 1.0, mp: 1.0, atk: 1.0, speed: 1.0,
    cloth: 0x4f7fd8, trim: 0xe2604f,
    skills: {
      1: ['whirl', 'wave'],
      2: ['whirl', 'wave', 'tidalEdge'],
      3: ['whirl', 'wave', 'tidalEdge', 'tideGuard'],
      4: ['whirl', 'wave', 'tidalEdge', 'tideGuard'],
    },
  },
  gullArcher: {
    id: 'gullArcher', nameKey: 'job.gullArcher', weapon: 'bow', basic: 'ranged',
    hp: 0.82, mp: 1.15, atk: 1.12, speed: 1.08,
    cloth: 0xf2f0e4, trim: 0x3f9ee0,
    skills: {
      1: ['pierceShot', 'arrowRain'],
      2: ['pierceShot', 'arrowRain', 'galeVolley'],
      3: ['pierceShot', 'arrowRain', 'galeVolley', 'wingStep'],
      4: ['pierceShot', 'arrowRain', 'galeVolley', 'wingStep'],
    },
  },
  saltMage: {
    id: 'saltMage', nameKey: 'job.saltMage', weapon: 'staff', basic: 'ranged',
    hp: 0.74, mp: 1.45, atk: 1.18, speed: 0.96,
    cloth: 0x6f5fc9, trim: 0x8fe3ff,
    skills: {
      1: ['emberBurst', 'frostNova'],
      2: ['emberBurst', 'frostNova', 'stormCall'],
      3: ['emberBurst', 'frostNova', 'stormCall', 'saltLance'],
      4: ['emberBurst', 'frostNova', 'stormCall', 'saltLance'],
    },
  },
  lightkeeper: {
    id: 'lightkeeper', nameKey: 'job.lightkeeper', weapon: 'mace', basic: 'melee',
    hp: 1.18, mp: 1.2, atk: 0.9, speed: 0.94,
    cloth: 0xfff0cc, trim: 0xe6b558,
    skills: {
      1: ['beaconBlast', 'healField'],
      2: ['beaconBlast', 'healField', 'blessCircle'],
      3: ['beaconBlast', 'healField', 'blessCircle', 'dawnHymn'],
      4: ['beaconBlast', 'healField', 'blessCircle', 'dawnHymn'],
    },
  },
  dockRogue: {
    id: 'dockRogue', nameKey: 'job.dockRogue', weapon: 'dagger', basic: 'melee',
    hp: 0.9, mp: 0.95, atk: 1.16, speed: 1.16,
    cloth: 0x3f4a5c, trim: 0x9a6ad8,
    skills: {
      1: ['shadowStep', 'fanOfKnives'],
      2: ['shadowStep', 'fanOfKnives', 'smokeBomb'],
      3: ['shadowStep', 'fanOfKnives', 'smokeBomb', 'venomStab'],
      4: ['shadowStep', 'fanOfKnives', 'smokeBomb', 'venomStab'],
    },
  },
};

/** Weapon noun per job (used by shop item names). */
export const WEAPON_NOUN = {
  sword: 'shop.noun.sword', bow: 'shop.noun.bow', staff: 'shop.noun.staff',
  mace: 'shop.noun.mace', dagger: 'shop.noun.dagger',
};

/* ─────────────────────────── equipment (§6-5) ─────────────────────────── */
/**
 * 10 tiers. A village shop only sells its own band's tier; lower tiers live in
 * earlier villages.
 */
export const EQUIP_TIERS = [
  { n: 1, id: 'train', nameKey: 'tier.train', band: [1, 10], atk: 10, def: 5, weapon: 1500, armor: 1000 },
  { n: 2, id: 'leather', nameKey: 'tier.leather', band: [11, 20], atk: 25, def: 12, weapon: 6000, armor: 4000 },
  { n: 3, id: 'bronze', nameKey: 'tier.bronze', band: [21, 30], atk: 45, def: 22, weapon: 18000, armor: 12000 },
  { n: 4, id: 'steel', nameKey: 'tier.steel', band: [31, 40], atk: 70, def: 35, weapon: 40000, armor: 25000 },
  { n: 5, id: 'frost', nameKey: 'tier.frost', band: [41, 50], atk: 100, def: 50, weapon: 75000, armor: 45000 },
  { n: 6, id: 'ember', nameKey: 'tier.ember', band: [51, 60], atk: 135, def: 68, weapon: 130000, armor: 80000 },
  { n: 7, id: 'glimmer', nameKey: 'tier.glimmer', band: [61, 70], atk: 175, def: 88, weapon: 200000, armor: 120000 },
  { n: 8, id: 'abyss', nameKey: 'tier.abyss', band: [71, 80], atk: 220, def: 110, weapon: 300000, armor: 180000 },
  { n: 9, id: 'nebula', nameKey: 'tier.nebula', band: [81, 90], atk: 270, def: 135, weapon: 450000, armor: 270000 },
  { n: 10, id: 'marine', nameKey: 'tier.marine', band: [91, 100], atk: 330, def: 165, weapon: 700000, armor: 400000 },
];

export function tierForLevel(level) {
  for (const t of EQUIP_TIERS) if (level >= t.band[0] && level <= t.band[1]) return t;
  return level < 1 ? EQUIP_TIERS[0] : EQUIP_TIERS[EQUIP_TIERS.length - 1];
}

/* ─────────────────────────── consumables (§6-4/6-5) ─────────────────────────── */
export const CONSUMABLES = [
  { id: 'hp1', kind: 'hp', nameKey: 'item.hp1', heal: 150, price: 300, unlock: 1 },
  { id: 'hp2', kind: 'hp', nameKey: 'item.hp2', heal: 500, price: 1200, unlock: 15 },
  { id: 'hp3', kind: 'hp', nameKey: 'item.hp3', heal: 1800, price: 4500, unlock: 35 },
  { id: 'hp4', kind: 'hp', nameKey: 'item.hp4', heal: 4000, price: 9000, unlock: 55 },
  { id: 'mp1', kind: 'mp', nameKey: 'item.mp1', heal: 100, price: 400, unlock: 1 },
  { id: 'mp2', kind: 'mp', nameKey: 'item.mp2', heal: 600, price: 2000, unlock: 45 },
  { id: 'scroll', kind: 'return', nameKey: 'item.scroll', price: 800, unlock: 1 },
];
export const POTION_MAX_STACK = 100; // 일괄 구매 최대 100개
export const START_SCROLLS = 10;     // 귀환 주문서 초기 10장

export const ENHANCE = {
  stonePrice: 2000,
  stoneItem: 'stone',
  maxLevel: 10,
  baseChance: 1.0,
  chanceStep: 0.06,
  minChance: 0.4,
  atkPerLevel: 0.08,
  defPerLevel: 0.08,
  refundRate: 0.4, // 판매 시 환급 비율
};

/* ───────────────────────────── taxi (§6-3) ───────────────────────────── */
export const TAXI = {
  fareByStep: { 1: 3000, 2: 8000, 3: 15000, 4: 25000 },
  returnFare: 5000,       // 마지막 마을 → 물결마을
  discountAfter: 3,       // 단골 3회부터
  discount: 0.1,
  slideMs: 800,           // 탑승 배경 슬라이드
};

/* ───────────────────────────── cash shop (§7-1) ───────────────────────────── */
/**
 * 실제 결제·외부 과금 연동은 없다. 모든 가격은 "캐시" 표기지만 인게임
 * 테스트 재화(별조개, 1개 = 30캐시)로만 결제된다.
 */
export const CASH_SHOP = [
  { id: 'pet', cash: 2900, coin: 97, kind: 'pet', days: 30, ico: '🐚' },
  { id: 'petFood', cash: 800, coin: 27, kind: 'food', days: 30, ico: '🍬' },
  { id: 'petSkin', cash: 1500, coin: 50, kind: 'skin', ico: '🎀' },
  { id: 'costume', cash: 4900, coin: 164, kind: 'costume', ico: '🧣' },
  { id: 'warehouse', cash: 2000, coin: 67, kind: 'warehouse', ico: '📦' },
  { id: 'box', cash: 600, coin: 20, kind: 'box', ico: '🎁' },
];

/** 확률형 상자 확률표 — 상시 노출 (§7 준법 장치) */
export const BOX_TABLE = [
  { id: 'costumeRare', p: 2, nameKey: 'cash.box.rare' },
  { id: 'costumeNormal', p: 18, nameKey: 'cash.box.normal' },
  { id: 'petFood', p: 30, nameKey: 'cash.box.food' },
  { id: 'stone', p: 50, nameKey: 'cash.box.stone' },
];

/* ───────────────────────────── world (§6-2) ───────────────────────────── */
/**
 * 12 regions in play order: village → its hunting ground → next village …
 * Village portals reach hunting grounds; the clay taxi is the only way
 * between villages (§6-3). Level bands come straight from the plan.
 */
export const WORLD_REGIONS = [
  { id: 'tide-village', kind: 'village', stage: 1, band: [1, 10], theme: 'tide', sky: 'day', nameKey: 'region.tideVillage', villageIndex: 1, field: 'beach-shore' },
  { id: 'beach-shore', kind: 'field', stage: 2, band: [8, 18], theme: 'beach', sky: 'morning', nameKey: 'region.beachShore', village: 'tide-village', next: 'toy-village', boss: true },
  { id: 'toy-village', kind: 'village', stage: 3, band: [15, 25], theme: 'toy', sky: 'day', nameKey: 'region.toyVillage', villageIndex: 2, field: 'jungle-field' },
  { id: 'jungle-field', kind: 'field', stage: 4, band: [22, 32], theme: 'jungle', sky: 'day', nameKey: 'region.jungleField', village: 'toy-village', next: 'harbor-village', boss: true },
  { id: 'harbor-village', kind: 'village', stage: 5, band: [30, 40], theme: 'harbor', sky: 'morning', nameKey: 'region.harborVillage', villageIndex: 3, field: 'ice-cave' },
  { id: 'ice-cave', kind: 'field', stage: 6, band: [38, 48], theme: 'ice', sky: 'day', nameKey: 'region.iceCave', village: 'harbor-village', next: 'volcano-village', boss: true },
  { id: 'volcano-village', kind: 'village', stage: 7, band: [46, 56], theme: 'volcano', sky: 'sunset', nameKey: 'region.volcanoVillage', villageIndex: 4, field: 'wind-canyon' },
  { id: 'wind-canyon', kind: 'field', stage: 8, band: [54, 64], theme: 'canyon', sky: 'sunset', nameKey: 'region.windCanyon', village: 'volcano-village', next: 'nightsea-village', boss: true },
  { id: 'nightsea-village', kind: 'village', stage: 9, band: [62, 72], theme: 'nightsea', sky: 'night', nameKey: 'region.nightseaVillage', villageIndex: 5, field: 'deep-sea' },
  { id: 'deep-sea', kind: 'field', stage: 10, band: [70, 80], theme: 'deepsea', sky: 'day', nameKey: 'region.deepSea', village: 'nightsea-village', next: 'star-village', boss: true },
  { id: 'star-village', kind: 'village', stage: 11, band: [78, 88], theme: 'star', sky: 'night', nameKey: 'region.starVillage', villageIndex: 6, field: 'marine-top' },
  { id: 'marine-top', kind: 'field', stage: 12, band: [88, 100], theme: 'marinetop', sky: 'sunset', nameKey: 'region.marineTop', village: 'star-village', next: null, boss: true, autoLocked: true },
];

export const REGION_BY_ID = Object.fromEntries(WORLD_REGIONS.map((r) => [r.id, r]));
export const VILLAGES = WORLD_REGIONS.filter((r) => r.kind === 'village');
export const FIELDS = WORLD_REGIONS.filter((r) => r.kind === 'field');

/** Monster mix per theme (base type + display name key). */
export const REGION_MONSTERS = {
  beach: ['crab', 'slime'],
  jungle: ['vine', 'goblin'],
  ice: ['frost', 'slime'],
  canyon: ['rock', 'goblin'],
  deepsea: ['jelly', 'slime'],
  marinetop: ['goblin', 'rock'],
};

/* ───────────────────────────── monster stats ───────────────────────────── */
export const MONSTERS = {
  slime: { hpMul: 1.0, speed: 2.3, touchMul: 0.8, height: 1.05, radius: 0.55, shatter: 12, color: 0x8fd9b6 },
  goblin: { hpMul: 1.5, speed: 3.1, touchMul: 1.0, height: 1.75, radius: 0.6, shatter: 16, color: 0x9cc06a },
  crab: { hpMul: 1.1, speed: 2.6, touchMul: 1.0, height: 1.1, radius: 0.6, shatter: 14, color: 0xef8f6a },
  vine: { hpMul: 1.3, speed: 2.1, touchMul: 0.9, height: 1.6, radius: 0.6, shatter: 15, color: 0x7fbf6a },
  frost: { hpMul: 1.2, speed: 2.8, touchMul: 1.1, height: 1.4, radius: 0.6, shatter: 15, color: 0xa8d8f0 },
  rock: { hpMul: 1.8, speed: 1.9, touchMul: 1.25, height: 1.9, radius: 0.7, shatter: 18, color: 0xb0a496 },
  jelly: { hpMul: 1.4, speed: 2.0, touchMul: 1.0, height: 1.5, radius: 0.6, shatter: 16, color: 0xc0a8f0 },
  boss: { hpMul: 12, speed: 2.15, touchMul: 1.5, height: 4.3, radius: 1.5, shatter: 40, color: 0xc4a58a },
};

/** exp / drop curves (see README: ~8 kills per level, band-independent) */
export const CURVE = {
  expNext: (lv) => Math.round(50 * Math.pow(lv, 1.55)),
  monsterExp: (lv) => Math.round(6 * Math.pow(lv, 1.55)),
  monsterDrops: (lv) => Math.round(95 * Math.pow(lv, 1.1)),
  monsterHp: (lv) => Math.round(tierForLevel(lv).atk * 5 * (0.92 + (lv % 10) * 0.016)),
};

/* ───────────── mobile: force landscape on portrait ───────────── */
export function isTouchMobile() {
  return (typeof window !== 'undefined') && (
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) <= 900)
  );
}

export function syncLandscape() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return { w: 1280, h: 720, rotated: false };
  const w = window.innerWidth, h = window.innerHeight;
  const force = isTouchMobile() && h > w;
  const root = document.documentElement;
  if (force) {
    root.classList.add('force-landscape');
    root.style.setProperty('--land-w', `${h}px`);
    root.style.setProperty('--land-h', `${w}px`);
    return { w: h, h: w, rotated: true };
  }
  root.classList.remove('force-landscape');
  root.style.removeProperty('--land-w');
  root.style.removeProperty('--land-h');
  return { w, h, rotated: false };
}

export function getViewportSize() {
  if (typeof window === 'undefined') return { w: 1280, h: 720, rotated: false };
  const w = window.innerWidth, h = window.innerHeight;
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('force-landscape') && h > w) {
    return { w: h, h: w, rotated: true };
  }
  return { w, h, rotated: false };
}
