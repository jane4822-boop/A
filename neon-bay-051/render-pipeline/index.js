/**
 * render-pipeline — reusable WebGL rendering module (M1)
 *
 * Independent of any game: consumes only three.js and a scene/camera.
 * Built for NEON BAY 051 and intended to be dropped into CRYOBREACH,
 * 헌터나 and VELOCE GT unchanged.
 *
 *   import { RenderPipeline } from './render-pipeline/index.js';
 *
 * Contents
 *   sky.js      analytic Rayleigh/Mie scattering sky dome (no HDRI)
 *   clouds.js   procedural fBm cloud sheet
 *   fog.js      analytic exponential height fog (material injection)
 *   sun.js      morning/day/sunset/night presets + directional/hemi rig
 *   env.js      PMREMGenerator procedural IBL (throttled)
 *   tonemap.js  HDR target + ACES / Filmic / Linear tonemapping pass
 *   pipeline.js the facade wiring all of the above together
 *
 * Peer dependency: three >= 0.150 (tested on 0.158).
 */
export { SkyDome, skyColorAt } from './sky.js';
export { CloudLayer } from './clouds.js';
export { HeightFog } from './fog.js';
export { SunRig, TIME_PRESETS, TIME_ORDER, sunDirection } from './sun.js';
export { ProceduralIBL } from './env.js';
export { ToneMapper, TonemapMode, TONEMAP_ORDER } from './tonemap.js';
export { RenderPipeline } from './pipeline.js';

export const PIPELINE_VERSION = '3.0.0-M3';
