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

const blurShader=`
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 axis;
uniform float threshold;
vec3 readGlow(float d){
 vec3 v=texture2D(source,vUv+axis*d).rgb;
 float l=max(v.r,max(v.g,v.b));
 return min(v,vec3(10.))*smoothstep(threshold,threshold+.34,l);
}
void main(){
 vec3 glow=.4*readGlow(0.)+.3*(readGlow(1.35)+readGlow(-1.35));
 gl_FragColor=vec4(glow,1.);
}`;

const fragmentShader = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uExposure;
uniform float uVignette;
uniform int uMode;
uniform vec2 uResolution;

uniform highp sampler2D depthMap;
uniform sampler2D glowMap;
uniform vec2 planes;
uniform float motion,grainTime,quality,bayNight,focal;
vec3 viewPoint(vec2 uv){
 float z=texture2D(depthMap,uv).x;
 float d=planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
 return vec3((uv-.5)*uResolution/focal,-1.)*d;
}
float contact(){
 vec3 p=viewPoint(vUv);
 vec3 n=cross(dFdx(p),dFdy(p));
 n*=inversesqrt(max(1e-18,dot(n,n)));
 if(p.z < -140.)return 1.;
 float occ=0.;
 float radius=clamp(.72*focal/-p.z,2.,26.);
 for(int i=0;i<4;i++){
  float a=float(i)*2.399963;
  vec2 dir=vec2(cos(a),sin(a));
  vec3 delta=viewPoint(vUv+dir*radius*(.26+.22*float(i))/uResolution)-p;
  float dist=max(.001,length(delta));
  occ+=max(0.,dot(n,delta)/dist-.09)*(1.-smoothstep(.12,1.12,dist));
 }
 return 1.-min(.54,occ*.32)*(1.-smoothstep(65.,140.,-p.z));
}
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
  if(quality>.5 && planes.x<3.) hdr*=contact();
  vec2 ray=vUv-.5;
  float speed=motion*smoothstep(.06,.39,dot(ray,ray));
  if(speed>.001 && quality>.5){
    vec3 sum=hdr;
    for(int i=1;i<=4;i++)sum+=texture2D(tDiffuse,vUv-ray*speed*.012*float(i)).rgb;
    hdr=mix(hdr,sum*.2,speed);
  }
  if(quality>.5)hdr+=texture2D(glowMap,vUv).rgb*(.18+.19*bayNight);
  vec3 c = hdr * uExposure;
  if (uMode == 1) c = aces(c);
  else if (uMode == 2) c = filmic(c);
  else c = clamp(c, 0.0, 1.0);

  vec2 q = vUv - 0.5;
  c *= 1.0 - uVignette * dot(q, q);

  c = linearToSRGB(clamp(c, 0.0, 1.0));

  float dither = fract(sin(dot(vUv * uResolution + grainTime, vec2(12.9898, 78.233))) * 43758.5453);
  c += (dither - 0.5) / 150.0;

  gl_FragColor = vec4(c, 1.0);
}
`;

export class ToneMapper {
  constructor(renderer, o = {}) {
    this.renderer = renderer;
    this.mode = o.mode ?? TonemapMode.ACES;
    this.exposure = o.exposure ?? 1;
    this.samples = 0;
    const type=renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.width = 1;
    this.height = 1;

    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type,
      format: THREE.RGBAFormat,
      samples: this.samples,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.target.texture.name = 'rp:hdr';

    this.target.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
    this.blur=[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{type,depthBuffer:false}));
    this.filter=new THREE.ShaderMaterial({vertexShader,fragmentShader:blurShader,
      depthTest:false,depthWrite:false,uniforms:{source:{value:null},axis:{value:new THREE.Vector2()},threshold:{value:1}}});
    this.uniforms = {
      depthMap:{value:this.target.depthTexture},glowMap:{value:this.blur[1].texture},
      planes:{value:new THREE.Vector2(.4,42000)},motion:{value:0},grainTime:{value:0},
      quality:{value:2},bayNight:{value:0},focal:{value:1},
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
    this.composite=quad.material;
  }

  setSize(width, height, pixelRatio = 1) {
    const w = Math.max(1, Math.floor(width * pixelRatio));
    const h = Math.max(1, Math.floor(height * pixelRatio));
    if (w === this.width && h === this.height) return this;
    this.width = w;
    this.height = h;
    this.target.setSize(w, h);
    this.blur.forEach(rt=>rt.setSize(Math.ceil(w/4),Math.ceil(h/4)));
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
    const quad=this.quadScene.children[0];
    this.uniforms.grainTime.value=(performance.now()*.007)%100;
    try {
      if(this.uniforms.quality.value>0){
        const u=this.filter.uniforms;
        quad.material=this.filter;
        for(let i=0;i<2;i++){
          const target=this.blur[i];
          u.source.value=i?this.blur[0].texture:this.target.texture;
          u.axis.value.set(i?0:1/target.width,i?1/target.height:0);
          u.threshold.value=i?-.35:(this.target.texture.type===THREE.UnsignedByteType?.68:1.03-.32*this.uniforms.bayNight.value);
          this.renderer.setRenderTarget(target);
          this.renderer.render(this.quadScene,this.quadCamera);
        }
      }
    } finally {
      quad.material=this.composite;
      this.renderer.setRenderTarget(null);
    }
    this.renderer.render(this.quadScene, this.quadCamera);
    return this;
  }

  dispose() {
    this.blur.forEach(rt=>rt.dispose());this.filter.dispose();
    this.target.dispose();
    this.quadScene.children[0].geometry.dispose();
    this.quadScene.children[0].material.dispose();
  }
}
