/**
 * NEON BAY 051 — single source of truth for the product title.
 * Change GAME_TITLE here (one line) and every title, HUD label and meta tag
 * follows: index.html reads it at boot and rewrites <title>, og:title,
 * <meta name="application-name"> and <meta name="description">.
 */
export const GAME_TITLE = 'NEON BAY 051';

export const SUBTITLE = 'Busan Open World · M3';

export const WORLD = {
  dataUrl: './data/world.json',
  // local metres, same origin as the data: x=+east, z=+south
  extent: { minX: -5200, maxX: 5000, minZ: -3600, maxZ: 5400 },
  grid: 196,               // terrain vertices per side
  coastLandAnchor: { x: 0, z: -900 }, // known land point, used to calibrate the coastline side
  spawn: { x: -1860, z: 120 },        // 광안리 해변 (x,z local metres)
  spawnYaw: -1.35,
};

export const LOCALES = ['ko', 'en', 'ja', 'es', 'pt-BR'];
export const DEFAULT_LOCALE = 'ko';

export const RENDER = {
  preset: 'day',
  tonemap: 'aces',
  exposure: 1.0,
  pixelRatioCap: 1.5,
};
