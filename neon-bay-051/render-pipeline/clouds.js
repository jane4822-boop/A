/**
 * render-pipeline / clouds.js — procedural cloud sheet (M1)
 *
 * A drifting fBm sheet a few km above the camera. Density thins with distance
 * so it never turns the whole sky into a white blanket, and the lighting picks
 * up the sun colour of the current preset.
 */
import * as THREE from 'three';

const vertexShader = /* glsl */`
varying vec2 vRPCloudUv;
varying vec3 vRPCloudWorld;
void main() {
  vRPCloudUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vRPCloudWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragmentShader = /* glsl */`
precision highp float;
varying vec2 vRPCloudUv;
varying vec3 vRPCloudWorld;

uniform float uTime;
uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform vec3  uSkyColor;
uniform vec3  uShadowColor;
uniform float uCoverage;
uniform float uSoftness;
uniform float uOpacity;
uniform float uScale;
uniform float uSpeed;
uniform float uNightMix;
uniform float uBrightness;
uniform float uFadeNear;
uniform float uFadeFar;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vRPCloudUv * uScale;
  vec2 drift = vec2(uTime * uSpeed, uTime * uSpeed * 0.37);
  float n = fbm(uv + drift);
  float n2 = fbm(uv * 1.9 - drift * 1.7 + 12.3);
  float density = smoothstep(uCoverage, uCoverage + uSoftness, n * 0.72 + n2 * 0.34);

  // thin out toward the sheet edge and with distance from the camera
  density *= 1.0 - smoothstep(0.42, 0.5, length(vRPCloudUv - 0.5));
  float dist = length(vRPCloudWorld - cameraPosition);
  density *= 1.0 - smoothstep(uFadeNear, uFadeFar, dist);
  if (density <= 0.002) discard;

  vec3  viewDir = normalize(vRPCloudWorld - cameraPosition);
  float mu = max(dot(viewDir, uSunDir), 0.0);
  float silver = pow(mu, 10.0);

  vec3 lit = mix(uShadowColor, uSunColor, 0.25 + 0.55 * silver);
  lit = mix(lit, uSkyColor, 0.35 * (1.0 - n));
  lit *= uBrightness;
  lit *= mix(1.0, 0.22, uNightMix);

  gl_FragColor = vec4(lit, density * uOpacity);
}
`;

export class CloudLayer {
  constructor(o = {}) {
    this.size = o.size ?? 34000;
    this.altitude = o.altitude ?? 2400;
    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(0xfff0d8) },
      uSkyColor: { value: new THREE.Color(0x8fb4d8) },
      uShadowColor: { value: new THREE.Color(0x8a97a8) },
      uCoverage: { value: o.coverage ?? 0.62 },
      uSoftness: { value: o.softness ?? 0.3 },
      uOpacity: { value: o.opacity ?? 0.9 },
      uScale: { value: o.scale ?? 2.2 },
      uSpeed: { value: o.speed ?? 0.004 },
      uNightMix: { value: 0 },
      uBrightness: { value: 1.0 },
      uFadeNear: { value: 7000 },
      uFadeFar: { value: 15000 },
    };
    const geo = new THREE.PlaneGeometry(this.size, this.size, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    }));
    this.mesh.name = 'rp:clouds';
    this.mesh.renderOrder = -900;
    this.mesh.frustumCulled = false;
    this.mesh.position.y = this.altitude;
  }

  setParams(p = {}) {
    const u = this.uniforms;
    if (p.coverage !== undefined) u.uCoverage.value = p.coverage;
    if (p.opacity !== undefined) u.uOpacity.value = p.opacity;
    if (p.scale !== undefined) u.uScale.value = p.scale;
    if (p.speed !== undefined) u.uSpeed.value = p.speed;
    if (p.nightMix !== undefined) u.uNightMix.value = p.nightMix;
    if (p.brightness !== undefined) u.uBrightness.value = p.brightness;
    if (p.sunColor !== undefined) u.uSunColor.value.set(p.sunColor);
    if (p.skyColor !== undefined) u.uSkyColor.value.set(p.skyColor);
    if (p.shadowColor !== undefined) u.uShadowColor.value.set(p.shadowColor);
    if (p.sunDir !== undefined) u.uSunDir.value.copy(p.sunDir).normalize();
    return this;
  }

  setAltitude(a) {
    this.altitude = a;
    this.mesh.position.y = a;
    return this;
  }

  followCamera(camera) {
    this.mesh.position.x = camera.position.x;
    this.mesh.position.z = camera.position.z;
    this.mesh.position.y = camera.position.y + this.altitude;
  }

  update(dt) {
    this.uniforms.uTime.value += dt;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
