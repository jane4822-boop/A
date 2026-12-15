import {air} from './coast.js';
/**
 * render-pipeline / fog.js — height fog (M1)
 *
 * Analytic exponential height fog injected into any built-in three.js
 * material (MeshStandardMaterial, MeshLambertMaterial, MeshBasicMaterial …)
 * through onBeforeCompile. No post-process depth pass, so it survives
 * transparency, instancing and skinned meshes and works on WebGL1 as well.
 *
 * Optical depth of a ray from camera C to surface P (World Y up):
 *
 *   ρ(y) = density · exp(−falloff · (y − base))
 *   r(s) = C + s·d,   s ∈ [0, D],   D = |P − C|,   dy = (P.y − C.y) / D
 *
 *   τ = ρ0·e^(−k·C.y) · (1 − e^(−k·dy·D)) / (k·dy)     for |k·dy| > ε
 *   τ = ρ0·e^(−k·C.y) · D                              for |k·dy| ≲ ε
 *   fogFactor = 1 − exp(−τ)
 *
 * The fog colour comes from the sky (horizon colour along the view direction),
 * so fog and sky never disagree at the horizon.
 */
import * as THREE from 'three';

const VERT_PARS = /* glsl */`
varying vec3 vRPFogWorldPos;
`;

const VERT_MAIN = /* glsl */`
{
  vec4 rpFogLocal = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    rpFogLocal = instanceMatrix * rpFogLocal;
  #endif
  vRPFogWorldPos = (modelMatrix * rpFogLocal).xyz;
}
`;

const FRAG_PARS = /* glsl */`
varying vec3 vRPFogWorldPos;
uniform vec3  uRPFogCamPos;
uniform vec3  uRPFogColor;
uniform vec3  uRPFogSunColor;
uniform vec3  uRPFogSunDir;
uniform float uRPFogDensity;
uniform float uRPFogFalloff;
uniform float uRPFogBase;
uniform float uRPFogMax;
uniform float uRPFogSunPower;
uniform float bayNight,bayLights,bayWet;
${air}

vec3 rpApplyHeightFog(vec3 color, vec3 worldPos) {
  vec3  toP   = worldPos - uRPFogCamPos;
  float dist  = length(toP);
  float dy    = dist > 0.0001 ? toP.y / dist : 0.0;
  float k     = max(uRPFogFalloff, 0.00001);
  float base  = uRPFogDensity * exp(-k * (uRPFogCamPos.y - uRPFogBase));
  float tau;
  if (abs(k * dy) > 0.0005) {
    tau = base * (1.0 - exp(-k * dy * dist)) / (k * dy);
  } else {
    tau = base * dist;
  }
  tau = min(tau, uRPFogMax);
  float f = 1.0 - exp(-tau);

  // forward scattering: fog lit by the sun when looking toward it
  vec3  viewDir = -toP / max(dist, 0.0001);
  float mu      = max(dot(viewDir, uRPFogSunDir), 0.0);
  vec3  fogCol = airLight(-viewDir,uRPFogSunDir,uRPFogSunColor,bayNight);
  return mix(color, fogCol, f);
}
`;

const FRAG_MAIN = /* glsl */`
  gl_FragColor.rgb = rpApplyHeightFog(gl_FragColor.rgb, vRPFogWorldPos);
`;

export class HeightFog {
  /**
   * @param {object} o
   * @param {number|THREE.Color} [o.color]     horizon fog colour
   * @param {number} [o.density]               sea-level extinction per metre
   * @param {number} [o.falloff]               height falloff per metre
   * @param {number} [o.base]                  height of the dense layer
   * @param {number} [o.max]                   clamp on optical depth
   */
  constructor(o = {}) {
    this.uniforms = {
      uRPFogCamPos: { value: new THREE.Vector3() },
      uRPFogColor: { value: new THREE.Color(o.color ?? 0x9db4c8) },
      uRPFogSunColor: { value: new THREE.Color(o.sunColor ?? 0xffd0a0) },
      uRPFogSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uRPFogDensity: { value: o.density ?? 0.00042 },
      uRPFogFalloff: { value: o.falloff ?? 0.016 },
      uRPFogBase: { value: o.base ?? 0.0 },
      uRPFogMax: { value: o.max ?? 1.4 },
      uRPFogSunPower: { value: o.sunPower ?? 0.85 },
    };
    this.patched = new Set();
  }

  setColor(color) {
    this.uniforms.uRPFogColor.value.set(color);
    return this;
  }

  setSunColor(color) {
    this.uniforms.uRPFogSunColor.value.set(color);
    return this;
  }

  setSunDirection(dir) {
    this.uniforms.uRPFogSunDir.value.copy(dir).normalize();
    return this;
  }

  setDensity(d) {
    this.uniforms.uRPFogDensity.value = d;
    return this;
  }

  setFalloff(f) {
    this.uniforms.uRPFogFalloff.value = f;
    return this;
  }

  setSunPower(p) {
    this.uniforms.uRPFogSunPower.value = p;
    return this;
  }

  setCamera(camera) {
    this.uniforms.uRPFogCamPos.value.copy(camera.position);
    return this;
  }

  /** Patch one material in place. Idempotent. */
  patch(material) {
    if (!material || this.patched.has(material)) return material;
    this.patched.add(material);
    const uniforms = this.uniforms;
    const prev = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      if (prev) prev.call(this, shader, renderer);
      Object.assign(shader.uniforms,uniforms);
      shader.uniforms.uRPFogCamPos = uniforms.uRPFogCamPos;
      shader.uniforms.uRPFogColor = uniforms.uRPFogColor;
      shader.uniforms.uRPFogSunColor = uniforms.uRPFogSunColor;
      shader.uniforms.uRPFogSunDir = uniforms.uRPFogSunDir;
      shader.uniforms.uRPFogDensity = uniforms.uRPFogDensity;
      shader.uniforms.uRPFogFalloff = uniforms.uRPFogFalloff;
      shader.uniforms.uRPFogBase = uniforms.uRPFogBase;
      shader.uniforms.uRPFogMax = uniforms.uRPFogMax;
      shader.uniforms.uRPFogSunPower = uniforms.uRPFogSunPower;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <fog_pars_fragment>', '')
        .replace('#include <fog_fragment>', FRAG_MAIN);
    };
    const key = 'rpfog-v1';
    material.customProgramCacheKey = () => key;
    material.needsUpdate = true;
    return material;
  }

  /** Patch every mesh material under a root Object3D. */
  applyTo(root) {
    root.traverse((obj) => {
      const m = obj.material;
      if (!m) return;
      if (Array.isArray(m)) m.forEach((mm) => this.patch(mm));
      else this.patch(m);
    });
    return this;
  }

  dispose() {
    this.patched.clear();
  }
}
