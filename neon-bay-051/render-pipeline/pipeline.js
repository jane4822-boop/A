/**
 * render-pipeline / pipeline.js — the M1 pipeline facade.
 *
 * Drop-in for any three.js scene:
 *
 *   import { RenderPipeline } from './render-pipeline/index.js';
 *   const rp = new RenderPipeline(renderer, scene, camera, { preset: 'day' });
 *   rp.register(worldRoot);           // patch the scene's materials for height fog
 *   // per frame
 *   rp.update(dt);
 *   rp.render();
 *
 * It owns: the scattering sky dome, the cloud sheet, height fog, the sun rig
 * (morning/day/sunset/night), the procedural PMREM environment and the HDR +
 * ACES/Filmic tonemapping pass. Nothing here depends on a game's assets.
 */
import * as THREE from 'three';
import { SkyDome } from './sky.js';
import { CloudLayer } from './clouds.js';
import { HeightFog } from './fog.js';
import { SunRig, TIME_PRESETS, TIME_ORDER, sunDirection } from './sun.js';
import { ProceduralIBL } from './env.js';
import { ToneMapper, TonemapMode, TONEMAP_ORDER } from './tonemap.js';

export class RenderPipeline {
  constructor(renderer, scene, camera, o = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.listeners = new Set();

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.autoClear = true;

    this.sun = new SunRig({ preset: o.preset ?? 'day' });
    scene.add(this.sun.group);

    this.sky = new SkyDome({});
    scene.add(this.sky.mesh);

    this.clouds = new CloudLayer({});
    scene.add(this.clouds.mesh);

    this.fog = new HeightFog({});
    this.scene.fog = null;

    this.ibl = new ProceduralIBL(renderer, { scene, resolution: o.iblResolution ?? 256 });
    this.tonemap = new ToneMapper(renderer, {
      mode: o.tonemap ?? TonemapMode.ACES,
      exposure: o.exposure ?? 1,
      samples: o.samples ?? 4,
    });

    this._horizon = new THREE.Color();
    this.presetName = this.sun.presetName;
    this.stats = { generations: this.ibl.generations };
    this._syncFromSun();
    this.ibl.invalidate();
    this.ibl.generate(this.sky); // synchronous first bake so frame 1 is lit
    this.stats.generations = this.ibl.generations;
  }

  /** Patch fog into the materials of an Object3D subtree. */
  register(root) {
    this.fog.applyTo(root);
    return this;
  }

  /** Subscribe to parameter updates (fog colour, emissive level, …). */
  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setPreset(name, opts = {}) {
    if (!TIME_PRESETS[name]) return this;
    this.presetName = name;
    this.sun.setPreset(name, opts);
    this.ibl.invalidate();
    return this;
  }

  cycleTime(direction = 1) {
    const i = TIME_ORDER.indexOf(this.presetName);
    const next = TIME_ORDER[(i + direction + TIME_ORDER.length) % TIME_ORDER.length];
    return this.setPreset(next);
  }

  setTonemap(mode) {
    this.tonemap.setMode(mode);
    return this;
  }

  cycleTonemap() {
    this.tonemap.cycleMode();
    return this;
  }

  get params() {
    return this.sun.params;
  }

  get tonemapLabel() {
    return this.tonemap.modeName;
  }

  _syncFromSun() {
    const p = this.sun.params;
    this.sky.setSunDirection(this.sun.sunDir).setParams({
      sunColor: p.sunColor.getHex(),
      rayleigh: p.rayleigh,
      turbidity: p.turbidity,
      mieG: p.mieG,
      sunIntensity: p.sunIntensity,
      nightMix: p.nightMix,
      starIntensity: p.starIntensity,
      ambient: p.ambient.getHex(),
      groundColor: p.groundColor.getHex(),
      exposure: 1-.055*THREE.MathUtils.smoothstep(this.sun.sunDir.y,.22,.72),
    });
    this.clouds.setParams({
      sunDir: this.sun.sunDir,
      sunColor: p.cloudSun.getHex(),
      skyColor: p.cloudSky.getHex(),
      shadowColor: p.cloudShadow.getHex(),
      coverage: p.cloudCoverage,
      opacity: p.cloudOpacity,
      brightness: p.cloudBrightness,
      nightMix: p.nightMix,
    });
    this.sky.horizonColor(new THREE.Vector3(this.camera.position.x, 0.6, this.camera.position.z).sub(this.camera.position).normalize(), this._horizon);
    this.fog
      .setColor(this._horizon.getHex())
      .setSunColor(p.sunColor.getHex())
      .setSunDirection(this.sun.sunDir)
      .setDensity(p.fogDensity)
      .setFalloff(p.fogFalloff)
      .setSunPower(p.fogSunPower);
    this.tonemap.setExposure(p.exposure);
    for (const fn of this.listeners) fn(p, this);
  }

  setSize(width, height, pixelRatio = 1) {
    this.tonemap.setSize(width, height, pixelRatio);
    return this;
  }

  update(dt) {
    this.sun.update(dt);
    this.clouds.update(dt);
    this.sky.followCamera(this.camera);
    this.clouds.followCamera(this.camera);
    this.fog.setCamera(this.camera);
    this._syncFromSun();
    if (this.sun.isSettled && this.ibl.update(dt, this.sky)) this.stats.generations = this.ibl.generations;
    this.stats.lastGenerationMs = this.ibl.lastGenerationMs;
    return this;
  }

  render() {
    this.tonemap.begin();
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
    this.tonemap.present();
    return this;
  }

  dispose() {
    this.scene.remove(this.sky.mesh, this.clouds.mesh, this.sun.group);
    this.sky.dispose();
    this.clouds.dispose();
    this.ibl.dispose();
    this.tonemap.dispose();
    this.fog.dispose();
  }
}

export { TIME_PRESETS, TIME_ORDER, TonemapMode, TONEMAP_ORDER, sunDirection };
