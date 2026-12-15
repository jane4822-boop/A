/**
 * render-pipeline / sun.js — time-of-day presets and light rig (M1)
 *
 * One directional light + one hemisphere fill, driven by four presets that
 * also carry the sky/fog/cloud parameters, so "morning → day → sunset → night"
 * is a single lerp over a parameter set rather than four separate scenes.
 *
 * sky.sunIntensity is expressed in "solar" units (≈1) because the sky shader's
 * GAIN constant maps radiance into HDR; the light rig intensities are separate.
 */
import * as THREE from 'three';

const DEG = Math.PI / 180;

/** az: degrees clockwise from north(-z). el: degrees above the horizon. */
export function sunDirection(az, el, target = new THREE.Vector3()) {
  const a = az * DEG;
  const e = el * DEG;
  return target.set(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)).normalize();
}

export const TIME_PRESETS = {
  morning: {
    label: 'morning',
    az: 102, el: 16,
    sunColor: 0xffd0a2, sunIntensity: 0.95,
    rayleigh: 2.1, turbidity: 2.6, mieG: 0.79,
    nightMix: 0, starIntensity: 0, exposure: 1.05,
    lightColor: 0xffd8b4, lightIntensity: 1.05, hemiSky: 0xa8c2e0, hemiGround: 0x2b2f34, hemiIntensity: 0.32,
    ambient: 0x5f7396, groundColor: 0x1b2a33,
    fogDensity: 0.0002, fogFalloff: 0.013, fogSunPower: 1.1,
    cloudCoverage: 0.58, cloudOpacity: 0.85, cloudBrightness: 1.05,
    cloudSun: 0xffd8b0, cloudSky: 0x9dbfe0, cloudShadow: 0x7d8ba0,
    emissive: 0.12,
  },
  day: {
    label: 'day',
    az: 178, el: 61,
    sunColor: 0xfff6e9, sunIntensity: 1.15,
    rayleigh: 1.5, turbidity: 1.9, mieG: 0.76,
    nightMix: 0, starIntensity: 0, exposure: 1.1,
    lightColor: 0xfff4e7, lightIntensity: 1.3, hemiSky: 0xbcd6f0, hemiGround: 0x3a4046, hemiIntensity: 0.38,
    ambient: 0x5a72a0, groundColor: 0x1c2f3a,
    fogDensity: 0.000065, fogFalloff: 0.011, fogSunPower: 0.55,
    cloudCoverage: 0.6, cloudOpacity: 0.82, cloudBrightness: 1.0,
    cloudSun: 0xfff4e6, cloudSky: 0xa9c9e8, cloudShadow: 0x8b99ac,
    emissive: 0,
  },
  sunset: {
    label: 'sunset',
    az: 262, el: 2.4,
    sunColor: 0xff8e46, sunIntensity: 1.15,
    rayleigh: 3.4, turbidity: 3.6, mieG: 0.83,
    nightMix: 0.12, starIntensity: 0.12, exposure: 1.18,
    lightColor: 0xff8546, lightIntensity: 1.15, hemiSky: 0x8f7fae, hemiGround: 0x2a2229, hemiIntensity: 0.34,
    ambient: 0x6b4f6a, groundColor: 0x22161e,
    fogDensity: 0.00022, fogFalloff: 0.014, fogSunPower: 1.5,
    cloudCoverage: 0.62, cloudOpacity: 0.92, cloudBrightness: 1.15,
    cloudSun: 0xff9a55, cloudSky: 0xb37aa0, cloudShadow: 0x554566,
    emissive: 0.5,
  },
  night: {
    label: 'night',
    az: 322, el: -14,
    sunColor: 0x93b4ff, sunIntensity: 0.1,
    rayleigh: 1.15, turbidity: 1.3, mieG: 0.7,
    nightMix: 1, starIntensity: 1, exposure: 1.45,
    lightColor: 0x6f8fd8, lightIntensity: 0.55, hemiSky: 0x27405f, hemiGround: 0x0d1219, hemiIntensity: 0.85,
    ambient: 0x0e1a2c, groundColor: 0x06090e,
    fogDensity: 0.00042, fogFalloff: 0.02, fogSunPower: 0.4,
    cloudCoverage: 0.55, cloudOpacity: 0.5, cloudBrightness: 0.55,
    cloudSun: 0x445577, cloudSky: 0x22314c, cloudShadow: 0x0d131f,
    emissive: 2.1,
  },
};

TIME_PRESETS.blue={
 ...TIME_PRESETS.sunset,label:'blue',az:268,el:-4,nightMix:.68,starIntensity:.45,
 ambient:0x243965,sunColor:0xff9872,sunIntensity:.37,lightIntensity:.62,
 lightColor:0x9fbaff,hemiSky:0x678fea,hemiIntensity:.68,exposure:1.29,
 cloudSun:0xfa8871,cloudSky:0x425b96,cloudShadow:0x273253,cloudOpacity:.66,
 fogDensity:.00029,emissive:1.38
};
export const TIME_ORDER = ['morning', 'day', 'sunset', 'blue', 'night'];

const NUMERIC = [
  'az', 'el', 'sunIntensity', 'rayleigh', 'turbidity', 'mieG', 'nightMix',
  'starIntensity', 'exposure', 'lightIntensity', 'hemiIntensity', 'fogDensity',
  'fogFalloff', 'fogSunPower', 'cloudCoverage', 'cloudOpacity', 'cloudBrightness',
  'emissive',
];
const COLORS = [
  'sunColor', 'lightColor', 'hemiSky', 'hemiGround', 'ambient', 'groundColor',
  'cloudSun', 'cloudSky', 'cloudShadow',
];

export class SunRig {
  constructor(o = {}) {
    this.presetName = o.preset ?? 'day';
    this.params = {};
    this.target = {};
    this.transition = 1;
    this.transitionSpeed = o.transitionSpeed ?? 1.35;
    this.sunDir = new THREE.Vector3();
    this.light = new THREE.DirectionalLight(0xffffff, 2.4);
    this.light.name = 'rp:sun';
    this.light.castShadow = false;
    this.hemi = new THREE.HemisphereLight(0xbcd6f0, 0x3a4046, 0.65);
    this.hemi.name = 'rp:hemi';
    this.group = new THREE.Group();
    this.group.name = 'rp:sunrig';
    this.group.add(this.light, this.light.target, this.hemi);
    this._apply(TIME_PRESETS[this.presetName]);
    Object.assign(this.target, this.params);
    for (const k of COLORS) this.target[k] = this.params[k].clone();
    this._push();
  }

  _apply(p) {
    this.params = {};
    for (const k of NUMERIC) this.params[k] = p[k];
    for (const k of COLORS) this.params[k] = new THREE.Color(p[k]);
    this.params.label = p.label;
  }

  setPreset(name, { animate = true } = {}) {
    const p = TIME_PRESETS[name];
    if (!p) return this;
    this.presetName = name;
    this.target = {};
    for (const k of NUMERIC) this.target[k] = p[k];
    for (const k of COLORS) this.target[k] = new THREE.Color(p[k]);
    this.target.label = p.label;
    if (!animate) {
      this._apply(p);
      Object.assign(this.target, {});
      for (const k of COLORS) this.target[k] = this.params[k].clone();
      this._push();
      this.transition = 1;
    } else {
      this.transition = 0;
    }
    return this;
  }

  _push() {
    const p = this.params;
    sunDirection(p.az, p.el, this.sunDir);
    this.light.color.copy(p.lightColor);
    this.light.intensity = p.lightIntensity;
    this.light.position.copy(this.sunDir).multiplyScalar(8000);
    this.light.target.position.set(0, 0, 0);
    this.hemi.color.copy(p.hemiSky);
    this.hemi.groundColor.copy(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
  }

  update(dt) {
    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt * this.transitionSpeed);
      const k = this.transition * this.transition * (3 - 2 * this.transition);
      for (const key of NUMERIC) {
        this.params[key] = THREE.MathUtils.lerp(this.params[key], this.target[key], k);
      }
      for (const key of COLORS) this.params[key].lerp(this.target[key], k);
    }
    this._push();
  }

  get isSettled() {
    return this.transition >= 1;
  }
}
