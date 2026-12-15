import {air} from './coast.js';
/**
 * render-pipeline / sky.js — procedural atmospheric sky (M1)
 *
 * Analytic single-scattering sky dome. No HDRI, no textures: everything comes
 * from sun direction + Rayleigh/Mie coefficients, so the same dome doubles as
 * the source of the procedural IBL (see env.js).
 *
 *   βR = (5.8, 13.5, 33.1)·1e-6 · rayleigh          [1/m]
 *   βM = 21·1e-6 · turbidity                        [1/m]
 *   P_R(μ) = 3/(16π)(1+μ²)            μ = dot(dir, sun)
 *   P_M(μ) = 3(1−g²)/(8π) · (1+μ²)/((2+g²)(1+g²−2gμ)^1.5)
 *   AM     = Kasten–Young air mass of the view ray
 *   τ      = (βR + βM)·AM^0.55·H          H = effective atmosphere depth
 *   T      = e^(−τ)                       transmittance along the ray
 *   L      = (βR·P_R + βM·P_M)·(1−T)·E_sun·G
 *
 * H and G are the two artist constants that map the physical radiance of the
 * sky (≈1e-5 of solar irradiance) onto a 0–1 HDR range that ACES + exposure
 * handle well. Everything else follows the optics.
 */
import * as THREE from 'three';

const RAYLEIGH = new THREE.Vector3(5.8e-6, 13.5e-6, 33.1e-6);
const MIE = 2.5e-8; // ≈ 0.434 · 0.005 · 1e-6 · … (three.js Sky mieCoefficient scale)

/* shared optics constants — used by both the GLSL and the CPU approximation */
export const SKY_CONST = {
  atmosphereDepth: 3200,
  gain: 2.8e5,
  airMassCompression: 0.55,
  haze: 0.1,
};

const vertexShader = /* glsl */`
varying vec3 vRPSkyDir;
void main() {
  vRPSkyDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // always on the far plane
}
`;

const fragmentShader = /* glsl */`
precision highp float;
varying vec3 vRPSkyDir;

uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform float uRayleigh;
uniform float uTurbidity;
uniform float uMieG;
uniform float uSunIntensity;
uniform float uNightMix;
uniform float uStarIntensity;
uniform float uExposure;
uniform vec3  uNightZenith;
uniform vec3  uNightHorizon;
uniform vec3  uAmbient;
uniform vec3  uGroundColor;
uniform float uGain;
${air}

const vec3  BETA_R = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const float BETA_M = 2.5e-8;
const float ATMOS_DEPTH = ${SKY_CONST.atmosphereDepth.toFixed(1)};

const float AM_COMP = ${SKY_CONST.airMassCompression.toFixed(2)};

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float airMass(float cosZenith) {
  float zDeg = degrees(acos(clamp(cosZenith, -1.0, 1.0)));
  return 1.0 / (max(cosZenith, 1e-4) + 0.50572 * pow(96.07995 - zDeg, -1.6364));
}

void main() {
  vec3 dir = normalize(vRPSkyDir);
  float up = dir.y;
  float mu = dot(dir, uSunDir);

  vec3  betaR = BETA_R * uRayleigh;
  float betaM = BETA_M * uTurbidity;

  float amRaw = airMass(max(up, 0.015));
  float am = pow(amRaw, AM_COMP);
  vec3  tau = (betaR + vec3(betaM)) * am * ATMOS_DEPTH;
  vec3  T = exp(-tau);

  float sunAm = pow(airMass(max(uSunDir.y, -0.08)), AM_COMP);
  vec3  sunT = exp(-(betaR + vec3(betaM)) * sunAm * ATMOS_DEPTH);
  vec3  sunE = uSunColor * uSunIntensity * sunT;

  float g = uMieG;
  float pR = 0.0596831 * (1.0 + mu * mu);
  float pM = 0.0795775 * (1.0 - g * g) * (1.0 + mu * mu)
           / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * mu, 1e-4), 1.5));

  vec3 inscatter = (betaR * pR + betaM * pM) * (1.0 - T) * sunE * uGain;

  // horizon haze: warm/dense band just above the sea line
  float haze = pow(1.0 - clamp(up, 0.0, 1.0), 8.0);
  inscatter += sunE * ${SKY_CONST.haze.toFixed(2)} * haze * (0.35 + 0.65 * max(mu, 0.0));

  vec3 dayCol = inscatter + uAmbient * (0.55 + 0.45 * clamp(up, 0.0, 1.0));

  // sun disk + glow
  float disk = smoothstep(0.99975, 0.99994, mu);
  float glow = pow(max(mu, 0.0), 900.0) * 0.9 + pow(max(mu, 0.0), 40.0) * 0.05;
  dayCol += sunE * (disk * 24.0 + glow) * smoothstep(-0.05, 0.03, uSunDir.y);

  // ---- night ----
  vec3 night = mix(uNightHorizon, uNightZenith, pow(clamp(up, 0.0, 1.0), 0.55));
  vec3 cell = floor(dir * 520.0);
  float h = hash13(cell);
  float star = smoothstep(0.9978, 0.99995, h) * (0.35 + 0.65 * hash13(cell + 7.1));
  float twinkle = 0.7 + 0.3 * sin(h * 90.0);
  night += vec3(0.85, 0.9, 1.0) * star * twinkle * uStarIntensity * smoothstep(0.02, 0.14, up);
  night += uSunColor * pow(max(mu, 0.0), 240.0) * 0.05;

  vec3 color = mix(dayCol, night, uNightMix);

  // below the horizon: the dome blends into the ground/sea colour so the
  // horizon line is never a hard seam under the fog
  vec3 below = mix(uGroundColor, uNightHorizon, uNightMix);
  color = mix(color, below, 1.0-smoothstep(-0.08, 0.004, up));

  float noon=smoothstep(.22,.72,uSunDir.y)*(1.-uNightMix);
  float diskMask=pow(clamp(dot(dir,uSunDir),0.,1.),512.);
  float blend=mix(1.-.72*smoothstep(.0,.32,abs(dir.y))-.25*diskMask,.018*(1.-diskMask),noon);
  color=mix(color,airLight(dir,uSunDir,uSunColor,uNightMix),blend);
  gl_FragColor = vec4(max(color, vec3(0.0)) * uExposure, 1.0);
}
`;

/** CPU mirror of the shader — used for fog colour and the sun tint. */
export function skyColorAt(dir, sunDir, params, target = new THREE.Color()) {
  const d = dir.clone().normalize();
  const s = sunDir.clone().normalize();
  const rayleigh = params.rayleigh ?? 1.6;
  const turbidity = params.turbidity ?? 2.2;
  const sunIntensity = params.sunIntensity ?? 1.2;
  const nightMix = params.nightMix ?? 0;
  const sunColor = new THREE.Color(params.sunColor ?? 0xffffff);
  const up = d.y;
  const mu = d.dot(s);
  const am = (cosZ) => {
    const zDeg = (Math.acos(Math.min(Math.max(cosZ, -1), 1)) * 180) / Math.PI;
    return Math.pow(1 / (Math.max(cosZ, 1e-4) + 0.50572 * Math.pow(96.07995 - zDeg, -1.6364)), SKY_CONST.airMassCompression);
  };
  const amView = am(Math.max(up, 0.015));
  const amSun = am(Math.max(s.y, -0.08));
  const betaR = [RAYLEIGH.x * rayleigh, RAYLEIGH.y * rayleigh, RAYLEIGH.z * rayleigh];
  const betaM = MIE * turbidity;
  const g = params.mieG ?? 0.76;
  const pR = 0.0596831 * (1 + mu * mu);
  const pM = 0.0795775 * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * Math.pow(Math.max(1 + g * g - 2 * g * mu, 1e-4), 1.5));
  const sunRGB = [sunColor.r, sunColor.g, sunColor.b];
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const T = Math.exp(-(betaR[i] + betaM) * amView * SKY_CONST.atmosphereDepth);
    const sunT = Math.exp(-(betaR[i] + betaM) * amSun * SKY_CONST.atmosphereDepth);
    const sunE = sunRGB[i] * sunIntensity * sunT;
    out[i] = (betaR[i] * pR + betaM * pM) * (1 - T) * sunE * SKY_CONST.gain;
  }
  const haze = Math.pow(1 - Math.min(Math.max(up, 0), 1), 8);
  const amb = [0.05, 0.075, 0.12];
  const nightH = new THREE.Color(params.nightHorizon ?? 0x0b1424);
  const nightZ = new THREE.Color(params.nightZenith ?? 0x02040a);
  const t = Math.pow(Math.min(Math.max(up, 0), 1), 0.55);
  target.setRGB(
    (out[0] + sunRGB[0] * sunIntensity * SKY_CONST.haze * haze * (0.35 + 0.65 * Math.max(mu, 0)) + amb[0] * (0.55 + 0.45 * Math.max(up, 0))) * (1 - nightMix) + (nightH.r + (nightZ.r - nightH.r) * t) * nightMix,
    (out[1] + sunRGB[1] * sunIntensity * SKY_CONST.haze * haze * (0.35 + 0.65 * Math.max(mu, 0)) + amb[1] * (0.55 + 0.45 * Math.max(up, 0))) * (1 - nightMix) + (nightH.g + (nightZ.g - nightH.g) * t) * nightMix,
    (out[2] + sunRGB[2] * sunIntensity * SKY_CONST.haze * haze * (0.35 + 0.65 * Math.max(mu, 0)) + amb[2] * (0.55 + 0.45 * Math.max(up, 0))) * (1 - nightMix) + (nightH.b + (nightZ.b - nightH.b) * t) * nightMix,
  );
  return target;
}

export class SkyDome {
  constructor(o = {}) {
    this.radius = o.radius ?? 16000;
    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0.3, 0.6, 0.4).normalize() },
      uSunColor: { value: new THREE.Color(o.sunColor ?? 0xfff2e0) },
      uRayleigh: { value: o.rayleigh ?? 1.6 },
      uTurbidity: { value: o.turbidity ?? 2.2 },
      uMieG: { value: o.mieG ?? 0.76 },
      uSunIntensity: { value: o.sunIntensity ?? 1.2 },
      uNightMix: { value: o.nightMix ?? 0 },
      uStarIntensity: { value: o.starIntensity ?? 1 },
      uExposure: { value: o.exposure ?? 1 },
      uNightZenith: { value: new THREE.Color(o.nightZenith ?? 0x02040a) },
      uNightHorizon: { value: new THREE.Color(o.nightHorizon ?? 0x0b1424) },
      uAmbient: { value: new THREE.Color(o.ambient ?? 0x2a3550) },
      uGroundColor: { value: new THREE.Color(o.groundColor ?? 0x0b1a22) },
      uGain: { value: o.gain ?? SKY_CONST.gain },
    };
    const geo = new THREE.SphereGeometry(this.radius, 40, 24);
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'rp:sky';
    this.mesh.matrixAutoUpdate = false;
  }

  get sunDirection() {
    return this.uniforms.uSunDir.value;
  }

  setSunDirection(v) {
    this.uniforms.uSunDir.value.copy(v).normalize();
    return this;
  }

  setParams(p = {}) {
    const u = this.uniforms;
    if (p.sunColor !== undefined) u.uSunColor.value.set(p.sunColor);
    if (p.rayleigh !== undefined) u.uRayleigh.value = p.rayleigh;
    if (p.turbidity !== undefined) u.uTurbidity.value = p.turbidity;
    if (p.mieG !== undefined) u.uMieG.value = p.mieG;
    if (p.sunIntensity !== undefined) u.uSunIntensity.value = p.sunIntensity;
    if (p.nightMix !== undefined) u.uNightMix.value = p.nightMix;
    if (p.starIntensity !== undefined) u.uStarIntensity.value = p.starIntensity;
    if (p.exposure !== undefined) u.uExposure.value = p.exposure;
    if (p.nightZenith !== undefined) u.uNightZenith.value.set(p.nightZenith);
    if (p.nightHorizon !== undefined) u.uNightHorizon.value.set(p.nightHorizon);
    if (p.ambient !== undefined) u.uAmbient.value.set(p.ambient);
    if (p.groundColor !== undefined) u.uGroundColor.value.set(p.groundColor);
    if (p.gain !== undefined) u.uGain.value = p.gain;
    return this;
  }

  /** Horizon colour in a view direction (used for fog + IBL ground fill). */
  horizonColor(dir = new THREE.Vector3(0, 0.02, 1), target = new THREE.Color()) {
    const u = this.uniforms;
    return skyColorAt(dir, u.uSunDir.value, {
      rayleigh: u.uRayleigh.value,
      turbidity: u.uTurbidity.value,
      mieG: u.uMieG.value,
      sunIntensity: u.uSunIntensity.value,
      nightMix: u.uNightMix.value,
      sunColor: u.uSunColor.value.getHex(),
      nightHorizon: u.uNightHorizon.value.getHex(),
      nightZenith: u.uNightZenith.value.getHex(),
    }, target);
  }

  /** Scene fed to PMREMGenerator.fromScene() for the procedural IBL. */
  buildEnvScene() {
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(this.mesh.geometry, this.material);
    mesh.frustumCulled = false;
    mesh.scale.setScalar(0.01);
    scene.add(mesh);
    return scene;
  }

  followCamera(camera) {
    this.mesh.position.copy(camera.position);
    this.mesh.updateMatrix();
    this.mesh.matrixWorld.copy(this.mesh.matrix);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
