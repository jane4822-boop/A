/**
 * config.js — single source of truth for names and tuning.
 * Everything user-visible that should stay consistent across the build
 * (title, currencies, world names) lives here.
 */

export const GAME_TITLE = 'TIDEBLADE: CLAYSIDE';
export const GAME_SUBTITLE_KEY = 'title.subtitle';
export const BUILD_TAG = 'M1 · 1st MVP';

/** World naming (original, no real brands). */
export const WORLD = {
  village: 'Tide Village',
  field: 'Meadow Field',
  boss: 'Clay Colossus',
};

export const CURRENCY_NAME = '물방울';   // water drops
export const CASH_COIN_NAME = '별조개';  // star shells
export const HERO_NAME = 'Tideblade';

export const LANG_LIST = ['ko', 'en', 'ja', 'es', 'pt-BR'];
export const LANG_LABEL = { ko: 'KO', en: 'EN', ja: 'JA', es: 'ES', 'pt-BR': 'PT' };

/** Gameplay tuning — one place so balance passes stay honest. */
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
    combo: [
      { windup: 0.085, active: 0.075, recover: 0.15, dmg: 14, reach: 2.05, h: 1.55, knock: 2.4, chain: 0.34 },
      { windup: 0.075, active: 0.075, recover: 0.16, dmg: 16, reach: 2.15, h: 1.55, knock: 2.9, chain: 0.36 },
      { windup: 0.14, active: 0.11, recover: 0.24, dmg: 26, reach: 2.5, h: 1.75, knock: 6.4, chain: 0.3 },
    ],
    skills: {
      whirl: { mp: 26, cd: 4.2, time: 1.05, tick: 0.16, dmg: 9, radius: 3.35 },
      wave: { mp: 34, cd: 5.6, time: 0.85, dmg: 42, speed: 16, radius: 1.9 },
    },
  },
  exp: { base: 42, growth: 1.22 },
  boss: { hp: 900, contact: 16, slam: 24, charge: 20 },
  /** 6-layer hit feel */
  feel: {
    hitstopLight: 0.045,
    hitstopHeavy: 0.085,
    shakeLight: 0.16,
    shakeHeavy: 0.42,
  },
  auto: { attackMul: 0.7, expMul: 0.7, dropMul: 0.5 },
};

/** Stage geometry shared by world + camera + waves. */
export const STAGE = {
  minX: TUNE.stage.minX,
  maxX: TUNE.stage.maxX,
  cameraMinX: -19.5,
  cameraMaxX: 19.5,
  platforms: [
    { x: -4.2, y: 1.75, w: 5.6, d: 4.2, h: 0.9 },
    { x: 8.6, y: 3.15, w: 4.4, d: 3.6, h: 0.8 },
  ],
};

export const WAVES = [
  { id: 1, key: 'wave.1', spawns: [{ type: 'slime', count: 3 }] },
  { id: 2, key: 'wave.2', spawns: [{ type: 'slime', count: 2 }, { type: 'goblin', count: 2 }] },
  { id: 3, key: 'wave.3', boss: true },
];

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
