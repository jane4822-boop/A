/**
 * render-pipeline / tonemap.js — HDR render target + tonemapping pass (M1)
 *
 * Scene → half-float MSAA target (linear HDR) → fullscreen pass that applies
 * exposure, ACES or Filmic (Uncharted 2) curve, vignette and dither, then
 * encodes sRGB for the canvas. Keeping the curve out of the materials means a
 * game can switch looks at runtime without recompiling any shader.
 */
import * as THREE from 'three';

export const TonemapMode = { ACES: 1, FILMIC: 2, NONE: 0 };
export const TONEMAP_ORDER = [
  { id: 1, name: 'ACES' },
  { id: 2, name: 'Filmic' },
  { id: 0, name: 'Linear' },
];

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uExposure;
uniform float uVignette;
uniform int uMode;
uniform vec2 uResolution;

// Krzysztof Narkowicz ACES fit
vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// Uncharted 2 filmic curve
vec3 uncharted2partial(vec3 x) {
  const float A = 0.15, B = 0.50, C = 0.10, D = 0.20, E = 0.02, F = 0.30;
  return ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
}
vec3 filmic(vec3 x) {
  const float W = 11.2;
  vec3 curr = uncharted2partial(x * 2.0);
  vec3 white = uncharted2partial(vec3(W));
  return clamp(curr / white, 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec3 hdr = texture2D(tDiffuse, vUv).rgb;
  // Small HDR highlight kernel before exposure and filmic compression.
  vec3 bloom = vec3(0.);
  for(int i=0;i<12;i++){
    float a=float(i)*2.39996;
    float r=1.0+float(i)*0.65;
    vec3 tap=texture2D(tDiffuse,vUv+vec2(cos(a),sin(a))*r/uResolution).rgb;
    bloom+=clamp(tap-vec3(1.25),vec3(0.),vec3(9.))/(1.+r);
  }
  hdr+=bloom*.095;
  vec3 c = hdr * uExposure;
  if (uMode == 1) c = aces(c);
  else if (uMode == 2) c = filmic(c);
  else c = clamp(c, 0.0, 1.0);

  vec2 q = vUv - 0.5;
  c *= 1.0 - uVignette * dot(q, q);

  c = linearToSRGB(clamp(c, 0.0, 1.0));

  float dither = fract(sin(dot(vUv * uResolution, vec2(12.9898, 78.233))) * 43758.5453);
  c += (dither - 0.5) / 255.0;

  gl_FragColor = vec4(c, 1.0);
}
`;

export class ToneMapper {
  constructor(renderer, o = {}) {
    this.renderer = renderer;
    this.mode = o.mode ?? TonemapMode.ACES;
    this.exposure = o.exposure ?? 1;
    this.samples = o.samples ?? 4;
    this.width = 1;
    this.height = 1;

    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      samples: this.samples,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.target.texture.name = 'rp:hdr';

    this.uniforms = {
      tDiffuse: { value: this.target.texture },
      uExposure: { value: this.exposure },
      uVignette: { value: o.vignette ?? 0.38 },
      uMode: { value: this.mode },
      uResolution: { value: new THREE.Vector2(1, 1) },
    };

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    quad.frustumCulled = false;
    this.quadScene.add(quad);
  }

  setSize(width, height, pixelRatio = 1) {
    const w = Math.max(1, Math.floor(width * pixelRatio));
    const h = Math.max(1, Math.floor(height * pixelRatio));
    if (w === this.width && h === this.height) return this;
    this.width = w;
    this.height = h;
    this.target.setSize(w, h);
    this.uniforms.uResolution.value.set(w, h);
    return this;
  }

  setMode(mode) {
    this.mode = mode;
    this.uniforms.uMode.value = mode;
    return this;
  }

  cycleMode() {
    const i = TONEMAP_ORDER.findIndex((m) => m.id === this.mode);
    return this.setMode(TONEMAP_ORDER[(i + 1) % TONEMAP_ORDER.length].id);
  }

  get modeName() {
    return (TONEMAP_ORDER.find((m) => m.id === this.mode) || TONEMAP_ORDER[0]).name;
  }

  setExposure(e) {
    this.exposure = e;
    this.uniforms.uExposure.value = e;
    return this;
  }

  /** Render the scene into the HDR target. */
  begin() {
    this.renderer.setRenderTarget(this.target);
    return this;
  }

  /** Tonemap the HDR target onto the canvas. */
  present() {
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
    return this;
  }

  dispose() {
    this.target.dispose();
    this.quadScene.children[0].geometry.dispose();
    this.quadScene.children[0].material.dispose();
  }
}
