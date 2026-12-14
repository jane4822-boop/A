/**
 * render-pipeline / env.js — procedural IBL through PMREMGenerator (M1)
 *
 * The sky dome is rendered into a cubemap and pre-filtered by three.js
 * PMREMGenerator. No HDRI file, no binary asset: the environment map is
 * regenerated from the same scattering shader that draws the sky, so
 * reflections and ambient light always match the current time of day.
 *
 * Regeneration is throttled: a preset change schedules one update after the
 * transition settles (or after `throttle` seconds at the latest).
 */
import * as THREE from 'three';

export class ProceduralIBL {
  constructor(renderer, o = {}) {
    this.renderer = renderer;
    this.resolution = o.resolution ?? 256;
    this.throttle = o.throttle ?? 0.18;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader?.();
    this.target = null;
    this.scene = o.scene ?? null;
    this._dirty = true;
    this._timer = 0;
    this._envScene = null;
    this.generations = 0;
    this.lastGenerationMs = 0;
  }

  attach(scene) {
    this.scene = scene;
    return this;
  }

  /** Mark the environment stale (call on any sun/sky parameter change). */
  invalidate() {
    this._dirty = true;
    this._timer = 0;
    return this;
  }

  update(dt, sky) {
    if (!this._dirty || !sky || !this.scene) return false;
    this._timer += dt;
    if (this._timer < this.throttle) return false;
    this.generate(sky);
    return true;
  }

  generate(sky) {
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const envScene = sky.buildEnvScene();
    const rt = this.pmrem.fromScene(envScene, 0, 0.1, 200);
    envScene.clear();
    if (this.target) this.target.dispose();
    this.target = rt;
    this.scene.environment = rt.texture;
    this.lastGenerationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
    this.generations++;
    this._dirty = false;
    this._timer = 0;
    return rt.texture;
  }

  dispose() {
    if (this.target) this.target.dispose();
    this.pmrem.dispose();
  }
}
