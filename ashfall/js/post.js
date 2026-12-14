/* ASHFALL — HDR render pipeline: half-float scene target, multi-mip bloom,
   ACES filmic tonemap, warm/cool grade, vignette, grain, chromatic fringe. */
(function (window) {
  'use strict';
  var THREE = window.THREE;

  var POST_VS = [
    'varying vec2 vUv;',
    'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
  ].join('\n');

  var BRIGHT_FS = [
    'uniform sampler2D tDiffuse;',
    'uniform float threshold;',
    'uniform float softKnee;',
    'varying vec2 vUv;',
    'void main(){',
    '  vec3 c = texture2D(tDiffuse, vUv).rgb;',
    '  float l = max(c.r, max(c.g, c.b));',
    '  float knee = threshold * softKnee + 0.0001;',
    '  float s = clamp((l - threshold + knee) / (2.0 * knee), 0.0, 1.0);',
    '  float w = max(l - threshold, s * s * knee) / max(l, 0.0001);',
    '  gl_FragColor = vec4(c * w, 1.0);',
    '}'
  ].join('\n');

  var BLUR_FS = [
    'uniform sampler2D tDiffuse;',
    'uniform vec2 dir;',
    'uniform vec2 texel;',
    'varying vec2 vUv;',
    'void main(){',
    '  vec2 step = dir * texel;',
    '  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;',
    '  sum += texture2D(tDiffuse, vUv + step * 1.384615).rgb * 0.316216;',
    '  sum += texture2D(tDiffuse, vUv - step * 1.384615).rgb * 0.316216;',
    '  sum += texture2D(tDiffuse, vUv + step * 3.230769).rgb * 0.070270;',
    '  sum += texture2D(tDiffuse, vUv - step * 3.230769).rgb * 0.070270;',
    '  gl_FragColor = vec4(sum, 1.0);',
    '}'
  ].join('\n');

  var COMPOSITE_FS = [
    'uniform sampler2D tScene;',
    'uniform sampler2D tBloom0;',
    'uniform sampler2D tBloom1;',
    'uniform sampler2D tBloom2;',
    'uniform float uBloom;',
    'uniform float uExposure;',
    'uniform float uTime;',
    'uniform float uVignette;',
    'uniform float uGrain;',
    'uniform float uAberration;',
    'uniform float uDamage;',
    'uniform vec2 uResolution;',
    'varying vec2 vUv;',
    'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'void main(){',
    '  vec2 uv = vUv;',
    '  vec2 d = uv - 0.5;',
    '  float r2 = dot(d, d);',
    '  float ca = uAberration * (0.35 + r2 * 1.6);',
    '  vec3 col;',
    '  col.r = texture2D(tScene, uv + d * ca).r;',
    '  col.g = texture2D(tScene, uv).g;',
    '  col.b = texture2D(tScene, uv - d * ca).b;',
    '  vec3 b0 = texture2D(tBloom0, uv).rgb;',
    '  vec3 b1 = texture2D(tBloom1, uv).rgb;',
    '  vec3 b2 = texture2D(tBloom2, uv).rgb;',
    '  vec3 bloom = b0 * 0.55 + b1 * 0.33 + b2 * 0.22;',
    '  col += bloom * uBloom;',
    '  col *= uExposure;',
    '  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  vec3 shadowTint = vec3(0.86, 0.96, 1.06);',
    '  vec3 highTint = vec3(1.14, 1.0, 0.84);',
    '  vec3 tint = mix(shadowTint, highTint, smoothstep(0.02, 0.55, lum));',
    '  col *= mix(vec3(1.0), tint, 0.45);',
    '  col = aces(col);',
    '  col = pow(col, vec3(0.96));',
    '  col = clamp((col - 0.5) * 1.06 + 0.5, 0.0, 1.0);',
    '  col = mix(vec3(lum), col, 1.06);',
    '  float vig = smoothstep(0.95, 0.22, length(d) * 1.26);',
    '  col *= mix(1.0, vig, uVignette);',
    '  col = mix(col, vec3(0.55, 0.03, 0.02), uDamage * (0.35 + 0.65 * r2));',
    '  float grain = hash(uv * uResolution + fract(uTime) * 91.7) - 0.5;',
    '  col += grain * uGrain;',
    '  col = pow(max(col, 0.0), vec3(1.0 / 2.2));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function PostFX() {
    this.renderer = null;
    this.camera = null;
    this.sceneRT = null;
    this.blooms = [];      // { rt, a, b }
    this.width = 1;
    this.height = 1;
    this.quality = 'high';
    this.params = {
      bloom: 0.72,
      exposure: 1.12,
      vignette: 0.85,
      grain: 0.035,
      aberration: 0.0018,
      threshold: 0.86,
      softKnee: 0.55,
      damage: 0
    };
    this.time = 0;
  }

  PostFX.prototype.init = function (renderer, width, height, quality) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.quality = quality || 'high';
    var THREEc = THREE;

    this.quadScene = new THREEc.Scene();
    this.quadCam = new THREEc.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREEc.Mesh(new THREEc.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.brightMat = new THREEc.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, threshold: { value: this.params.threshold }, softKnee: { value: this.params.softKnee } },
      vertexShader: POST_VS, fragmentShader: BRIGHT_FS, depthTest: false, depthWrite: false
    });
    this.blurMat = new THREEc.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, dir: { value: new THREEc.Vector2(1, 0) }, texel: { value: new THREEc.Vector2(1 / 128, 1 / 128) } },
      vertexShader: POST_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false
    });
    this.compositeMat = new THREEc.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tBloom0: { value: null }, tBloom1: { value: null }, tBloom2: { value: null },
        uBloom: { value: this.params.bloom }, uExposure: { value: this.params.exposure },
        uTime: { value: 0 }, uVignette: { value: this.params.vignette }, uGrain: { value: this.params.grain },
        uAberration: { value: this.params.aberration }, uDamage: { value: 0 },
        uResolution: { value: new THREEc.Vector2(width, height) }
      },
      vertexShader: POST_VS, fragmentShader: COMPOSITE_FS, depthTest: false, depthWrite: false
    });

    this.buildTargets(width, height);
  };

  PostFX.prototype.buildTargets = function (width, height) {
    var THREEc = THREE;
    var self = this;
    if (this.sceneRT) this.sceneRT.dispose();
    for (var i = 0; i < this.blooms.length; i++) {
      this.blooms[i].a.dispose(); this.blooms[i].b.dispose();
    }
    this.blooms.length = 0;

    var samples = (this.quality === 'high') ? 4 : 0;
    this.sceneRT = new THREEc.WebGLRenderTarget(width, height, {
      minFilter: THREEc.LinearFilter,
      magFilter: THREEc.LinearFilter,
      type: THREEc.HalfFloatType,
      format: THREEc.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      samples: samples
    });
    this.sceneRT.texture.colorSpace = THREEc.NoColorSpace;

    var levels = (this.quality === 'high') ? 3 : 2;
    var w = Math.max(2, Math.floor(width / 2));
    var h = Math.max(2, Math.floor(height / 2));
    for (var l = 0; l < levels; l++) {
      var a = new THREEc.WebGLRenderTarget(w, h, {
        minFilter: THREEc.LinearFilter, magFilter: THREEc.LinearFilter,
        type: THREEc.HalfFloatType, format: THREEc.RGBAFormat, depthBuffer: false, stencilBuffer: false
      });
      var b = a.clone();
      a.texture.colorSpace = THREEc.NoColorSpace;
      b.texture.colorSpace = THREEc.NoColorSpace;
      this.blooms.push({ a: a, b: b, w: w, h: h });
      w = Math.max(2, Math.floor(w / 2));
      h = Math.max(2, Math.floor(h / 2));
    }
    void self;
  };

  PostFX.prototype.setSize = function (width, height) {
    if (width === this.width && height === this.height) return;
    this.width = width; this.height = height;
    this.buildTargets(width, height);
    if (this.compositeMat) this.compositeMat.uniforms.uResolution.value.set(width, height);
  };

  PostFX.prototype._blit = function (material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target || null);
    this.renderer.render(this.quadScene, this.quadCam);
  };

  PostFX.prototype.render = function (scene, camera, dt) {
    var r = this.renderer;
    this.time += dt || 0.016;

    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    // bright pass into bloom[0].a
    var first = this.blooms[0];
    this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.brightMat.uniforms.threshold.value = this.params.threshold;
    this._blit(this.brightMat, first.a);

    for (var i = 0; i < this.blooms.length; i++) {
      var lvl = this.blooms[i];
      if (i > 0) {
        // downsample previous level into this one
        this.blurMat.uniforms.tDiffuse.value = this.blooms[i - 1].a.texture;
        this.blurMat.uniforms.dir.value.set(0, 0);
        this._blit(this.blurMat, lvl.a);
      }
      // horizontal
      this.blurMat.uniforms.tDiffuse.value = lvl.a.texture;
      this.blurMat.uniforms.dir.value.set(1, 0);
      this.blurMat.uniforms.texel.value.set(1 / lvl.w, 1 / lvl.h);
      this._blit(this.blurMat, lvl.b);
      // vertical
      this.blurMat.uniforms.tDiffuse.value = lvl.b.texture;
      this.blurMat.uniforms.dir.value.set(0, 1);
      this._blit(this.blurMat, lvl.a);
    }

    var u = this.compositeMat.uniforms;
    u.tScene.value = this.sceneRT.texture;
    for (var k = 0; k < 3; k++) {
      u['tBloom' + k].value = this.blooms[Math.min(k, this.blooms.length - 1)].a.texture;
    }
    u.uBloom.value = this.params.bloom;
    u.uExposure.value = this.params.exposure;
    u.uTime.value = this.time;
    u.uDamage.value = this.params.damage;
    this._blit(this.compositeMat, null);
    r.setRenderTarget(null);
  };

  window.PostFX = PostFX;
})(window);
