/* ============================================================================
   WHITEOUT — Aftershock-style upgrade layer  (upgrade.js)
   ----------------------------------------------------------------------------
   원본 게임 번들(bundle.js)은 그대로 두고, 패치된 9개 훅을 통해 렌더러
   내부에 붙는다.

   1) 그래픽   : ACES 톤매핑(컴포지트 단계), PCF 소프트 섀도 3072², 절차적
                 노멀/러프니스 텍스처, 황혼 equirect 환경맵(PBR 반사),
                 리ム(rim) 채광, 폭발/총구 동적 포인트라이트 풀
   2) 포스트   : HalfFloat HDR 렌더타깃 → 브라이트패스 → 2단 가우시안
                 (1/2, 1/4 해상도) → ACES + sRGB 컴포지트 (자체 HDR 블룸)
   3) 파괴     : 3D 파편(중력/회전/바운스/마찰, InstancedMesh),
                 충격파 링, 먼지·연기 빌보드, 스파크, 거리 감쇠 카메라 셰이크
   4) 휠 에임  : 휠 스크롤 1x~4x 부드러운 FOV 보간, 휠클릭 ADS 토글(게임 측),
                 조준 시 감도 자동 감소, 스코프 HUD 오버레이
   ========================================================================= */
(function () {
  'use strict';
  if (window.__WOU) return;

  var S = null, T = null, R = null, SC = null, VS = null, CAM = null;
  var booted = false, bloomOK = false;

  var CFG = {
    exposure: 1.06,
    bloom: 0.72,
    bright: 1.55,
    knee: 0.55,
    shadowSize: 3072,
    debrisMax: 240,
    smokeMax: 240,
    sparkMax: 200,
    flakeMax: 520,
    ringMax: 10,
    lightMax: 4,
    zoomMin: 1,
    zoomMax: 4,
    zoomLerp: 10,
    sensFalloff: 0.44,
    maxRT: 2560
  };

  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var rnd = function (a, b) { return a + Math.random() * (b - a); };

  /* ========================================================================
     GFX-V2 (GPT-6.3 Astra 설계안 반영)
     · 월드 노멀 기반 눈 적층 셰이더(onBeforeCompile 안전 주입)
     · 황혼 스카이돔 + 저지대 안개 + 회전 경고등 + 유리/금속 파편
     · 모바일 tier / 적응형 품질
     ======================================================================== */
  var GFX = {
    tier: 2,                  // 0=저사양, 1=모바일, 2=PC
    snow: true,
    snowAmount: 0.82,
    patched: 0,
    shaderFallback: 0,
    uTime: { value: 0 },
    uSnow: { value: 0.82 },
    force: 0
  };
  try {
    var _q = (location.search.match(/[?&]gfx=(\d)/) || [])[1];
    if (_q) GFX.force = +_q;
  } catch (e) { }

  var SNOW_VERT_COMMON = 'varying vec3 woSnowWorld;varying float woSnowUp;';
  var SNOW_VERT_POS = [
    '#include <project_vertex>',
    'vec4 woSnowLocal = vec4(transformed,1.0);',
    '#ifdef USE_INSTANCING',
    '  woSnowLocal = instanceMatrix * woSnowLocal;',
    '  woSnowWorld = (modelMatrix * woSnowLocal).xyz;',
    '  woSnowUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal).y;',
    '#else',
    '  woSnowWorld = (modelMatrix * woSnowLocal).xyz;',
    '  woSnowUp = normalize(mat3(modelMatrix) * objectNormal).y;',
    '#endif'
  ].join('\n');

  var SNOW_FRAG_COMMON = [
    'varying vec3 woSnowWorld;varying float woSnowUp;',
    'uniform float woSnowAmt;',
    'float woHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float woNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    '  return mix(mix(woHash(i),woHash(i+vec2(1.0,0.0)),f.x),',
    '             mix(woHash(i+vec2(0.0,1.0)),woHash(i+vec2(1.0,1.0)),f.x),f.y);}',
    'float woSnowMask(){',
    '  float up = smoothstep(0.30,0.86,woSnowUp);',
    '  float n = woNoise(woSnowWorld.xz*0.55)*0.62 + woNoise(woSnowWorld.xz*2.1)*0.38;',
    '  return clamp(up*(0.55+0.75*n)*woSnowAmt,0.0,1.0);',
    '}'
  ].join('\n');

  function patchSnow(mat) {
    if (!mat || !mat.isMeshStandardMaterial || mat.__woSnow) return false;
    var prevBefore = mat.onBeforeCompile;
    var prevKey = mat.customProgramCacheKey;
    mat.__woSnow = true;
    mat.onBeforeCompile = function (shader, renderer) {
      if (typeof prevBefore === 'function') { try { prevBefore.call(this, shader, renderer); } catch (e) { } }
      var v = shader.vertexShader, f = shader.fragmentShader;
      if (v.indexOf('#include <project_vertex>') < 0 || v.indexOf('objectNormal') < 0) { GFX.shaderFallback++; return; }
      shader.vertexShader = SNOW_VERT_COMMON + '\n' + v.replace('#include <project_vertex>', SNOW_VERT_POS);
      if (f.indexOf('#include <color_fragment>') >= 0) {
        shader.fragmentShader = SNOW_FRAG_COMMON + '\n' + f.replace('#include <color_fragment>',
          '#include <color_fragment>\n' +
          'float woS = woSnowMask();\n' +
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.855,0.925,0.995), woS*0.88);');
      }
      if (shader.fragmentShader.indexOf('#include <roughnessmap_fragment>') >= 0) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n' +
          'roughnessFactor = mix(roughnessFactor, 0.94, woS*0.9);');
      }
      shader.uniforms.woSnowAmt = GFX.uSnow;
    };
    mat.customProgramCacheKey = function () { return 'woSnow1'; };
    mat.needsUpdate = true;
    GFX.patched++;
    return true;
  }

  function applySnowToScene(limit) {
    var seen = new WeakSet();
    [SC].forEach(function (root) {
      if (!root) return;
      root.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        var list = Array.isArray(o.material) ? o.material : [o.material];
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          if (!m || seen.has(m)) continue;
          seen.add(m);
          if (m.transparent) continue;                       // 유리·빌보드는 제외
          if (m.isSpriteMaterial || m.isMeshBasicMaterial) continue;
          var g = o.geometry;
          if (g && g.attributes && !g.attributes.normal) continue;
          patchSnow(m);
        }
      });
    });
    return GFX.patched;
  }

  /* --------------------------------------------------- ② 스카이돔 + 안개 */
  var skyDome = null, mist = null, beaconGroup = null, beacons = [];

  function buildSky() {
    var frag = [
      'varying vec3 vDir;uniform vec3 uZenith;uniform vec3 uMid;uniform vec3 uHorizon;uniform vec3 uSun;uniform vec3 uSunDir;',
      'void main(){',
      '  vec3 d = normalize(vDir);',
      '  float h = clamp(d.y*0.5+0.5, 0.0, 1.0);',
      '  vec3 c = mix(uHorizon, uMid, smoothstep(0.44,0.63,h));',
      '  c = mix(c, uZenith, smoothstep(0.60,0.98,h));',
      '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
      '  c += uSun * (pow(sd, 220.0)*1.35 + pow(sd, 12.0)*0.30 + pow(sd, 3.0)*0.09);',
      '  float band = smoothstep(0.03, -0.06, d.y) * 0.25;',
      '  c = mix(c, uHorizon*0.62, band);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'
    ].join('\n');
    var mat = new T.Shader({
      uniforms: {
        uZenith: { value: new T.Color(0x172941) },
        uMid: { value: new T.Color(0x58738d) },
        uHorizon: { value: new T.Color(0xd79a79) },
        uSun: { value: new T.Color(0xffd7a8) },
        uSunDir: { value: new T.V3(-0.55, 0.16, -0.82) }
      },
      vertexShader: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: frag,
      side: 2, depthWrite: false, depthTest: false, fog: false
    });
    var mesh = new T.Mesh(new T.Sphere(380, 24, 16), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    SC.add(mesh);
    skyDome = mesh;
  }

  function buildMist() {
    var tex = new T.Canvas(smokeCanvas(128));
    tex.colorSpace = 'srgb';
    var mat = new T.Basic({
      map: tex, transparent: true, depthWrite: false, depthTest: true,
      opacity: 0.10, color: 0x9fb4c8, blending: 1, side: 2
    });
    var n = GFX.tier >= 2 ? 26 : 14;
    var geo = new T.Plane(1, 1);
    var m = new T.Inst(geo, mat, n);
    m.frustumCulled = false;
    m.renderOrder = 1;
    m.count = n;
    var data = [];
    for (var i = 0; i < n; i++) {
      data.push({
        a: rnd(0, 6.283), r: rnd(6, 26), y: rnd(0.25, 1.6),
        s: rnd(9, 17), sp: rnd(0.02, 0.07) * (Math.random() < 0.5 ? -1 : 1), rot: rnd(0, 6.283)
      });
    }
    SC.add(m);
    mist = { mesh: m, data: data, arr: m.instanceMatrix.array, n: n };
  }

  function updateMist(dt, t) {
    if (!mist) return;
    var a = mist.arr;
    for (var i = 0; i < mist.n; i++) {
      var p = mist.data[i];
      var ang = p.a + t * p.sp;
      var x = CAM.position.x + Math.cos(ang) * p.r;
      var z = CAM.position.z + Math.sin(ang) * p.r;
      writeBillboard(a, i * 16, x, p.y, z, BASIS, p.s, p.s * 0.55, p.rot + t * 0.02);
    }
    mist.mesh.instanceMatrix.needsUpdate = true;
  }

  function buildBeacons() {
    beaconGroup = new T.Scene();
    SC.add(beaconGroup);
    var spots = [[-14, 7.4, -14], [15, 8.2, -12], [6, 6.6, 17]];
    var lampGeo = new T.Sphere(0.22, 10, 8);
    for (var i = 0; i < spots.length; i++) {
      var p = spots[i];
      var lampMat = new T.Basic({ color: 0xff351a, transparent: true, opacity: 0.95, blending: 2 });
      var lamp = new T.Mesh(lampGeo, lampMat);
      lamp.position.set(p[0], p[1], p[2]);
      lampGroupAdd(lamp);
      var glow = new T.Mesh(new T.Plane(2.6, 2.6), new T.Basic({
        map: new T.Canvas(radialCanvas(64, 'rgba(255,120,60,1)', 'rgba(255,70,30,0.35)', 'rgba(255,40,0,0)', true)),
        transparent: true, depthWrite: false, blending: 2, opacity: 0.55
      }));
      glow.position.set(p[0], p[1], p[2]);
      glow.frustumCulled = false;
      lampGroupAdd(glow);
      var beam = new T.Mesh(new T.Plane(1, 1), new T.Basic({
        map: new T.Canvas(radialCanvas(64, 'rgba(255,150,90,0.9)', 'rgba(255,110,60,0.22)', 'rgba(255,90,40,0)', true)),
        transparent: true, depthWrite: false, blending: 2, opacity: 0.20, side: 2
      }));
      beam.position.set(p[0], p[1] - 2.2, p[2]);
      beam.frustumCulled = false;
      lampGroupAdd(beam);
      var light = new T.Point(0xff5a28, 0, 22, 2);
      light.position.set(p[0], p[1] - 0.4, p[2]);
      lampGroupAdd(light);
      beacons.push({ lamp: lamp, mat: lampMat, glow: glow, beam: beam, light: light, base: p, phase: i * 2.1 });
    }
  }
  function lampGroupAdd(o) { if (beaconGroup) beaconGroup.add(o); }

  function updateBeacons(dt, t) {
    for (var i = 0; i < beacons.length; i++) {
      var b = beacons[i];
      var spin = t * 1.15 + b.phase;
      var pulse = 0.5 + 0.5 * Math.sin(t * 3.1 + b.phase * 2.0);
      var flash = Math.pow(pulse, 3.0);
      b.mat.opacity = 0.35 + 0.65 * flash;
      b.light.intensity = 3.2 + 9.0 * flash;
      b.glow.scale.setScalar(0.75 + 0.55 * flash);
      b.beam.position.set(b.base[0] + Math.cos(spin) * 1.4, b.base[1] - 2.4, b.base[2] + Math.sin(spin) * 1.4);
      b.beam.rotation.set(0, 0, spin * 0.35);
    }
  }

  /* ------------------------------------------- ③ 유리·금속 파편 (재질 분리) */
  var glassShards = null, metalShards = null;

  function makeShardPool(max, opts) {
    var geo = new T.Box(1, 1, 1);
    var mat = new T.Std({
      roughness: opts.roughness, metalness: opts.metalness,
      transparent: !!opts.transparent, opacity: opts.opacity || 1,
      color: opts.color
    });
    var mesh = new T.Inst(geo, mat, max);
    if (mesh.instanceMatrix.setUsage) mesh.instanceMatrix.setUsage(35048);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.count = max;
    SC.add(mesh);
    var pool = { mesh: mesh, arr: mesh.instanceMatrix.array, head: 0, max: max, data: [] };
    for (var i = 0; i < max; i++) {
      pool.data.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, sx: 1, sy: 1, sz: 1, life: 0 });
    }
    return pool;
  }

  function spawnShards(pool, x, y, z, n, power) {
    if (!pool) return;
    for (var i = 0; i < n; i++) {
      var idx = pool.head; pool.head = (pool.head + 1) % pool.max;
      var p = pool.data[idx];
      p.live = true;
      p.x = x + rnd(-0.16, 0.16); p.y = y + rnd(-0.16, 0.16); p.z = z + rnd(-0.16, 0.16);
      var sp = rnd(2.5, 8.0) * (power || 1);
      var ang = rnd(0, 6.283), up = rnd(0.4, 1.2);
      p.vx = Math.cos(ang) * sp; p.vz = Math.sin(ang) * sp; p.vy = up * sp * 0.8 + 0.6;
      p.rx = rnd(0, 6.283); p.ry = rnd(0, 6.283); p.rz = rnd(0, 6.283);
      p.wx = rnd(-18, 18); p.wy = rnd(-18, 18); p.wz = rnd(-18, 18);
      var s = rnd(0.03, 0.085);
      p.sx = s * rnd(0.5, 1.7); p.sy = s * rnd(0.35, 1.0); p.sz = s * rnd(0.5, 1.7);
      p.life = rnd(2.2, 4.2);
    }
  }

  function updateShards(pool, dt) {
    if (!pool) return;
    var a = pool.arr;
    for (var i = 0; i < pool.max; i++) {
      var p = pool.data[i], o = i * 16;
      if (!p.live) { a[o] = a[o + 5] = a[o + 10] = 0; continue; }
      p.life -= dt;
      if (p.life <= 0) { p.live = false; a[o] = a[o + 5] = a[o + 10] = 0; continue; }
      p.vy -= 23 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      var floorY = p.sy * 0.5 + 0.01;
      if (p.y < floorY) {
        p.y = floorY;
        if (p.vy < -0.8) { p.vy = -p.vy * 0.34; p.vx *= 0.72; p.vz *= 0.72; p.wx *= 0.55; p.wy *= 0.55; p.wz *= 0.55; }
        else { p.vy = 0; }
        p.vx *= (1 - 2.4 * dt); p.vz *= (1 - 2.4 * dt);
      }
      p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      var shrink = p.life < 0.6 ? Math.max(0.001, p.life / 0.6) : 1;
      writeEuler(a, o, p.x, p.y, p.z, p.rx, p.ry, p.rz, p.sx * shrink, p.sy * shrink, p.sz * shrink);
    }
    pool.mesh.instanceMatrix.needsUpdate = true;
  }


  /* ---------------------------------------------------------------- textures */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function heightField(size, cells, octaves, seed) {
    var random = mulberry32(seed || 7);
    var h = new Float32Array(size * size);
    var amp = 1, total = 0;
    for (var o = 0; o < octaves; o++) {
      var n = cells << o;
      var grid = new Float32Array(n * n);
      for (var i = 0; i < n * n; i++) grid[i] = random();
      total += amp;
      for (var y = 0; y < size; y++) {
        var fy = y / size * n, y0 = Math.floor(fy) % n, y1 = (y0 + 1) % n, ty = fy - Math.floor(fy);
        ty = ty * ty * (3 - 2 * ty);
        for (var x = 0; x < size; x++) {
          var fx = x / size * n, x0 = Math.floor(fx) % n, x1 = (x0 + 1) % n, tx = fx - Math.floor(fx);
          tx = tx * tx * (3 - 2 * tx);
          var va = grid[y0 * n + x0], vb = grid[y0 * n + x1], vc = grid[y1 * n + x0], vd = grid[y1 * n + x1];
          var top = va + (vb - va) * tx, bot = vc + (vd - vc) * tx;
          h[y * size + x] += amp * (top + (bot - top) * ty);
        }
      }
      amp *= 0.55;
    }
    for (var k = 0; k < h.length; k++) h[k] /= total;
    return h;
  }

  function normalCanvas(h, size, strength) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var xm = (x - 1 + size) % size, xp = (x + 1) % size;
        var ym = (y - 1 + size) % size, yp = (y + 1) % size;
        var dx = (h[y * size + xp] - h[y * size + xm]) * strength;
        var dy = (h[yp * size + x] - h[ym * size + x]) * strength;
        var nx = -dx, ny = -dy, nz = 1;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var o = (y * size + x) * 4;
        d[o] = (nx / len * 0.5 + 0.5) * 255;
        d[o + 1] = (ny / len * 0.5 + 0.5) * 255;
        d[o + 2] = (nz / len * 0.5 + 0.5) * 255;
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function grayCanvas(h, size, lo, hi) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    for (var i = 0; i < size * size; i++) {
      var v = Math.round((lo + (hi - lo) * h[i]) * 255);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function radialCanvas(size, inner, mid, outer, hard) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(hard ? 0.16 : 0.3, mid);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return c;
  }

  function smokeCanvas(size) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var ctx = c.getContext('2d');
    var h = heightField(size, 3, 3, 91);
    var img = ctx.createImageData(size, size);
    var d = img.data;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var i = y * size + x;
        var dx = (x / size - 0.5) * 2, dy = (y / size - 0.5) * 2;
        var r = Math.sqrt(dx * dx + dy * dy);
        var fall = Math.max(0, 1 - r);
        fall = fall * fall * (3 - 2 * fall);
        var a = clamp(fall * (0.45 + 0.85 * h[i]), 0, 1);
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
        d[i * 4 + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function envCanvas() {
    var w = 512, h = 256;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    var sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0a1523');
    sky.addColorStop(0.34, '#1d3350');
    sky.addColorStop(0.47, '#4a6584');
    sky.addColorStop(0.5, '#b06a3d');
    sky.addColorStop(0.53, '#7d5237');
    sky.addColorStop(0.62, '#25313d');
    sky.addColorStop(1, '#0c1218');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    // 황혼 태양
    var sx = w * 0.17, sy = h * 0.47;
    var sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, 96);
    sun.addColorStop(0, 'rgba(255,238,206,1)');
    sun.addColorStop(0.12, 'rgba(255,178,104,0.92)');
    sun.addColorStop(0.42, 'rgba(255,120,52,0.35)');
    sun.addColorStop(1, 'rgba(255,110,40,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    // 구름 띠
    var rand = mulberry32(5);
    for (var i = 0; i < 90; i++) {
      var y = h * (0.3 + rand() * 0.2);
      var x = rand() * w;
      var ww = 30 + rand() * 130, hh = 3 + rand() * 7;
      ctx.fillStyle = 'rgba(230,240,255,' + (0.02 + rand() * 0.06).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(x, y, ww, hh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 지평선 냉광
    var cold = ctx.createLinearGradient(0, h * 0.52, 0, h * 0.68);
    cold.addColorStop(0, 'rgba(120,170,220,0)');
    cold.addColorStop(0.4, 'rgba(110,160,210,0.18)');
    cold.addColorStop(1, 'rgba(80,120,160,0)');
    ctx.fillStyle = cold;
    ctx.fillRect(0, h * 0.52, w, h * 0.16);
    return c;
  }

  /* ------------------------------------------------------------- 렌더 타깃 */
  var rtScene = null, rtHalfA = null, rtHalfB = null, rtQuartA = null, rtQuartB = null;
  var rw = 0, rh = 0;

  var quadScene = null, quadCam = null, quad = null;
  var matBright = null, matBlur = null, matCopy = null, matComp = null;

  var HALF = 1016, UBYTE = 1009, LINEAR = 1006, RGBA = 1023;
  var softMS = false;

  function makeRT(w, h, withDepth) {
    var opts = {
      type: HALF,
      format: RGBA,
      minFilter: LINEAR,
      magFilter: LINEAR,
      depthBuffer: !!withDepth,
      stencilBuffer: false,
      generateMipmaps: false,
      samples: withDepth ? (softMS ? 0 : 4) : 0
    };
    return new T.RT(Math.max(2, w | 0), Math.max(2, h | 0), opts);
  }

  var VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';

  var FRAG_BRIGHT = [
    'uniform sampler2D tDiffuse;uniform float threshold;uniform float knee;varying vec2 vUv;',
    'void main(){',
    '  vec3 c = texture2D(tDiffuse, vUv).rgb;',
    '  float l = dot(c, vec3(0.2126,0.7152,0.0722));',
    '  float soft = clamp(l - threshold + knee, 0.0, 2.0*knee);',
    '  soft = soft*soft/(4.0*knee + 1e-4);',
    '  float contrib = max(soft, l - threshold) / max(l, 1e-4);',
    '  gl_FragColor = vec4(c * clamp(contrib, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  var FRAG_BLUR = [
    'uniform sampler2D tDiffuse;uniform vec2 texel;uniform vec2 dir;varying vec2 vUv;',
    'void main(){',
    '  vec2 o = texel * dir;',
    '  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;',
    '  sum += texture2D(tDiffuse, vUv + o*1.384615).rgb * 0.316216;',
    '  sum += texture2D(tDiffuse, vUv - o*1.384615).rgb * 0.316216;',
    '  sum += texture2D(tDiffuse, vUv + o*3.230769).rgb * 0.070270;',
    '  sum += texture2D(tDiffuse, vUv - o*3.230769).rgb * 0.070270;',
    '  gl_FragColor = vec4(sum, 1.0);',
    '}'
  ].join('\n');

  var FRAG_COMP = [
    'uniform sampler2D tHDR;uniform sampler2D tHalf;uniform sampler2D tQuarter;',
    'uniform float exposure;uniform float bloom;uniform float vignette;',
    'varying vec2 vUv;',
    'vec3 aces(vec3 x){',
    '  return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0);',
    '}',
    'vec3 toSRGB(vec3 c){',
    '  return mix(1.055*pow(max(c,vec3(0.0)), vec3(0.41666))-0.055, c*12.92, step(c, vec3(0.0031308)));',
    '}',
    'void main(){',
    '  vec3 hdr = texture2D(tHDR, vUv).rgb;',
    '  vec3 glow = texture2D(tHalf, vUv).rgb*0.64 + texture2D(tQuarter, vUv).rgb*0.36;',
    '  vec3 c = hdr + glow*bloom;',
    '  c *= exposure;',
    '  c = aces(c);',
    '  c = mix(c, smoothstep(0.0, 1.0, c), 0.26);',
    '  c *= vec3(1.035, 1.0, 0.975);',
    '  c = mix(c*vec3(0.90, 0.97, 1.09), c, 0.78);',
    '  float d = length(vUv-0.5)*1.42;',
    '  float vig = smoothstep(1.12, 0.28, d);',
    '  c.g = mix(c.g, c.g*1.015, 0.5);',
    '  c *= mix(1.0, vig*0.84+0.16, vignette);',
    '  gl_FragColor = vec4(toSRGB(c), 1.0);',
    '}'
  ].join('\n');

  function buildPost() {
    if (typeof R.extensions.has === 'function') {
      var halfOK = R.extensions.has('EXT_color_buffer_half_float') || R.extensions.has('EXT_color_buffer_float');
      if (!halfOK) { HALF = UBYTE; }
    }
    var pr = R.getPixelRatio ? R.getPixelRatio() : 1;
    var w = clamp(Math.floor(innerWidth * pr), 2, CFG.maxRT);
    var h = clamp(Math.floor(innerHeight * pr), 2, CFG.maxRT);
    rw = w; rh = h;
    rtScene = makeRT(w, h, true);
    rtHalfA = makeRT(w / 2, h / 2, false);
    rtHalfB = makeRT(w / 2, h / 2, false);
    rtQuartA = makeRT(w / 4, h / 4, false);
    rtQuartB = makeRT(w / 4, h / 4, false);

    quadScene = new T.Scene();
    quadCam = new T.Ortho(-1, 1, 1, -1, 0, 1);

    matBright = new T.Shader({
      uniforms: { tDiffuse: { value: null }, threshold: { value: CFG.bright }, knee: { value: CFG.knee } },
      vertexShader: VERT, fragmentShader: FRAG_BRIGHT,
      depthTest: false, depthWrite: false, transparent: false
    });
    matBlur = new T.Shader({
      uniforms: { tDiffuse: { value: null }, texel: { value: new T.V2(1 / w, 1 / h) }, dir: { value: new T.V2(1, 0) } },
      vertexShader: VERT, fragmentShader: FRAG_BLUR,
      depthTest: false, depthWrite: false
    });
    matComp = new T.Shader({
      uniforms: {
        tHDR: { value: null }, tHalf: { value: null }, tQuarter: { value: null },
        exposure: { value: CFG.exposure }, bloom: { value: CFG.bloom }, vignette: { value: 0.55 }
      },
      vertexShader: VERT, fragmentShader: FRAG_COMP,
      depthTest: false, depthWrite: false
    });

    quad = new T.Mesh(new T.Plane(2, 2), matBright);
    quad.frustumCulled = false;
    quadScene.add(quad);
    bloomOK = true;
  }

  function resizePost() {
    var pr = R.getPixelRatio ? R.getPixelRatio() : 1;
    var w = clamp(Math.floor(innerWidth * pr), 2, CFG.maxRT);
    var h = clamp(Math.floor(innerHeight * pr), 2, CFG.maxRT);
    if (w === rw && h === rh) return;
    rw = w; rh = h;
    rtScene.setSize(w, h);
    rtHalfA.setSize(w >> 1, h >> 1);
    rtHalfB.setSize(w >> 1, h >> 1);
    rtQuartA.setSize(w >> 2, h >> 2);
    rtQuartB.setSize(w >> 2, h >> 2);
  }

  function pass(mat, target, src) {
    if (src) {
      mat.uniforms.tDiffuse.value = src.texture;
      var sz = (mat.uniforms.texel && mat.uniforms.texel.value);
      if (sz) sz.set(1 / src.width, 1 / src.height);
    }
    quad.material = mat;
    R.setRenderTarget(target);
    R.render(quadScene, quadCam);
  }

  /* ============================================================ 파티클 풀 */
  function makeBillboardPool(max, canvas, opts) {
    var tex = new T.Canvas(canvas);
    tex.colorSpace = 'srgb';
    var mat = new T.Basic({
      map: tex,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      opacity: opts.opacity,
      color: opts.color,
      blending: opts.additive ? 2 : 1,
      side: 2
    });
    var geo = new T.Plane(1, 1);
    var mesh = new T.Inst(geo, mat, max);
    if (mesh.instanceMatrix.setUsage) mesh.instanceMatrix.setUsage(35048);
    mesh.frustumCulled = false;
    mesh.renderOrder = opts.renderOrder || 0;
    var data = [];
    var white = new T.Color(0xffffff);
    for (var i = 0; i < max; i++) {
      data.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, life: 0, max: 1, spin: 0, rot: 0, r: 1, g: 1, b: 1 });
      if (mesh.setColorAt) mesh.setColorAt(i, white);
    }
    mesh.count = max;
    SC.add(mesh);
    return { mesh: mesh, data: data, max: max, arr: mesh.instanceMatrix.array };
  }

  var smoke = null, sparks = null, flakes = null, debris = null;
  var rings = [], flashLights = [], muzzleLight = null;
  var trauma = 0, shT = 0, muzzleLatch = false, muzzleFlashT = 0;
  var blastSeen = 0, cur = null, lastT = 0;
  var zoom = 1, zoomT = 1;
  var scopedAcc = 0;

  var DEBRIS = [];

  function initDebris() {
    var geo = new T.Box(1, 1, 1);
    var mat = new T.Std({ roughness: 0.9, metalness: 0.12 });
    var mesh = new T.Inst(geo, mat, CFG.debrisMax);
    if (mesh.instanceMatrix.setUsage) mesh.instanceMatrix.setUsage(35048);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    var white = new T.Color(0xffffff);
    for (var i = 0; i < CFG.debrisMax; i++) {
      DEBRIS.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, sx: 1, sy: 1, sz: 1, life: 0 });
      if (mesh.setColorAt) mesh.setColorAt(i, white);
    }
    mesh.count = CFG.debrisMax;
    SC.add(mesh);
    debris = { mesh: mesh, arr: mesh.instanceMatrix.array, head: 0 };
  }

  function initRings() {
    var frag = [
      'uniform vec3 uColor;uniform float uAlpha;varying vec2 vUv;',
      'void main(){',
      '  float r = length(vUv-0.5)*2.0;',
      '  float band = smoothstep(0.20,0.02,abs(r-0.88));',
      '  float inner = smoothstep(0.55,0.9,r);',
      '  float a = band*uAlpha;',
      '  vec3 c = uColor*(0.9+1.5*band*inner);',
      '  gl_FragColor = vec4(c, a);',
      '}'
    ].join('\n');
    for (var i = 0; i < CFG.ringMax; i++) {
      var mat = new T.Shader({
        uniforms: { uColor: { value: new T.Color(0xffc08a) }, uAlpha: { value: 0 } },
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: frag,
        transparent: true, depthWrite: false, depthTest: true,
        blending: 2, side: 2
      });
      var mesh = new T.Mesh(new T.Plane(2, 2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.frustumCulled = false;
      SC.add(mesh);
      rings.push({ mesh: mesh, mat: mat, t: 0, dur: 1, r0: 1, r1: 4, live: false });
    }
  }

  function initLights() {
    for (var i = 0; i < CFG.lightMax; i++) {
      var l = new T.Point(0xffa050, 0, 26, 2);
      l.castShadow = false;
      l.visible = false;
      SC.add(l);
      flashLights.push({ light: l, t: 0, dur: 1, peak: 0, live: false });
    }
    muzzleLight = new T.Point(0xffd9a0, 0, 16, 2);
    muzzleLight.castShadow = false;
    muzzleLight.visible = false;
    SC.add(muzzleLight);
  }

  /* -------------------------------------------------------------- 스폰 함수 */
  function colorOf(group) {
    var hex = 0x8c99a4;
    try {
      group.traverse(function (o) {
        if (hex === 0x8c99a4 && o.isMesh && o.material && o.material.color && o.material.color.getHex) {
          hex = o.material.color.getHex();
        }
      });
    } catch (e) { /* ignore */ }
    return hex;
  }

  function spawnDebris(x, y, z, w, h, d, hex, n, power) {
    if (!debris) return;
    power = power || 1;
    for (var i = 0; i < n; i++) {
      var idx = debris.head;
      debris.head = (debris.head + 1) % CFG.debrisMax;
      var p = DEBRIS[idx];
      p.live = true;
      p.x = x + rnd(-w, w) * 0.45;
      p.y = y + rnd(-h, h) * 0.45;
      p.z = z + rnd(-d, d) * 0.45;
      var sp = rnd(2.0, 7.5) * power;
      var ang = rnd(0, Math.PI * 2), up = rnd(0.35, 1.15);
      p.vx = Math.cos(ang) * sp;
      p.vz = Math.sin(ang) * sp;
      p.vy = up * sp * 0.9 + rnd(0.4, 2.2);
      p.rx = rnd(0, 6.283); p.ry = rnd(0, 6.283); p.rz = rnd(0, 6.283);
      p.wx = rnd(-14, 14); p.wy = rnd(-14, 14); p.wz = rnd(-14, 14);
      var s = rnd(0.038, 0.10) * clamp(Math.cbrt(Math.max(0.04, w * h * d)) * 1.9, 0.4, 1.05);
      p.sx = s * rnd(0.7, 1.5); p.sy = s * rnd(0.5, 1.2); p.sz = s * rnd(0.7, 1.5);
      p.life = rnd(2.8, 5.4);
      if (debris.mesh.setColorAt) {
        debris.mesh.setColorAt(idx, new T.Color(hex).multiplyScalar(rnd(0.16, 0.46)));
      }
    }
    if (debris.mesh.instanceColor) debris.mesh.instanceColor.needsUpdate = true;
  }

  function spawnSmoke(x, y, z, radius, n, hex) {
    if (!smoke) return;
    for (var i = 0; i < n; i++) {
      var p = smoke.data[smoke.head];
      smoke.head = (smoke.head + 1) % smoke.max;
      p.live = true;
      var ang = rnd(0, Math.PI * 2), rad = rnd(0.1, 1.0) * radius;
      p.x = x + Math.cos(ang) * rad;
      p.z = z + Math.sin(ang) * rad;
      p.y = y + rnd(-0.2, 1.0);
      p.vx = Math.cos(ang) * rnd(0.5, 2.6) * (radius * 0.32);
      p.vz = Math.sin(ang) * rnd(0.5, 2.6) * (radius * 0.32);
      p.vy = rnd(0.5, 2.1);
      p.s0 = rnd(0.35, 0.95) * Math.max(1.15, radius * 0.30);
      p.s1 = p.s0 * rnd(1.8, 3.2);
      p.max = rnd(1.6, 3.4);
      p.life = p.max;
      p.rot = rnd(0, 6.283);
      p.spin = rnd(-0.7, 0.7);
      var c = new T.Color(hex === undefined ? 0x9ba4ad : hex).multiplyScalar(rnd(0.55, 1.0));
      p.r = c.r; p.g = c.g; p.b = c.b;
    }
  }

  function spawnSparks(x, y, z, n, hex) {
    if (!sparks) return;
    for (var i = 0; i < n; i++) {
      var p = sparks.data[sparks.head];
      sparks.head = (sparks.head + 1) % sparks.max;
      p.live = true;
      p.x = x; p.y = y; p.z = z;
      var ang = rnd(0, Math.PI * 2), sp = rnd(3, 16);
      p.vx = Math.cos(ang) * sp;
      p.vz = Math.sin(ang) * sp;
      p.vy = rnd(1.5, 9);
      p.s0 = rnd(0.018, 0.05);
      p.s1 = p.s0 * 0.35;
      p.max = rnd(0.35, 1.05);
      p.life = p.max;
      var c = new T.Color(hex === undefined ? 0xffd08a : hex);
      p.r = c.r; p.g = c.g; p.b = c.b;
    }
  }

  function spawnRing(x, y, z, radius) {
    for (var i = 0; i < rings.length; i++) {
      var r = rings[i];
      if (r.live && r.t < r.dur * 0.35) continue;
      r.live = true;
      r.t = 0;
      r.dur = 0.55 + radius * 0.045;
      r.r0 = radius * 0.28;
      r.r1 = radius * 2.1;
      r.mesh.position.set(x, Math.max(0.06, y - radius * 0.12), z);
      r.mesh.visible = true;
      r.mat.uniforms.uAlpha.value = 0;
      return;
    }
  }

  function spawnFlash(x, y, z, radius, color, power) {
    for (var i = 0; i < flashLights.length; i++) {
      var f = flashLights[i];
      if (f.live && f.t < f.dur * 0.45) continue;
      f.live = true;
      f.t = 0;
      f.dur = 0.34;
      f.peak = 130 * (power || 1) * clamp(radius / 4, 0.7, 2.0);
      f.light.position.set(x, y, z);
      f.light.color.setHex(color || 0xffa050);
      f.light.distance = Math.max(12, radius * 5);
      f.light.visible = true;
      return;
    }
  }

  /* ---------------------------------------------------------------- 유틸 */
  function setInstanceColor(mesh, i, r, g, b) {
    if (!mesh.instanceColor) return;
    var a = mesh.instanceColor.array;
    a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b;
  }

  function writeEuler(a, o, x, y, z, rx, ry, rz, sx, sy, sz) {
    var cx = Math.cos(rx), sinx = Math.sin(rx), cy = Math.cos(ry), siny = Math.sin(ry), cz = Math.cos(rz), sinz = Math.sin(rz);
    var m00 = cy * cz, m01 = cz * sinx * siny - cx * sinz, m02 = cx * cz * siny + sinx * sinz;
    var m10 = cy * sinz, m11 = cx * cz + sinx * siny * sinz, m12 = -cz * sinx + cx * siny * sinz;
    var m20 = -siny, m21 = cy * sinx, m22 = cx * cy;
    a[o] = m00 * sx; a[o + 1] = m10 * sx; a[o + 2] = m20 * sx; a[o + 3] = 0;
    a[o + 4] = m01 * sy; a[o + 5] = m11 * sy; a[o + 6] = m21 * sy; a[o + 7] = 0;
    a[o + 8] = m02 * sz; a[o + 9] = m12 * sz; a[o + 10] = m22 * sz; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
  }

  function writeBillboard(a, o, x, y, z, basis, sx, sy, rot) {
    var cr = Math.cos(rot), sr = Math.sin(rot);
    var rx = basis[0] * cr + basis[3] * sr, ry = basis[1] * cr + basis[4] * sr, rz = basis[2] * cr + basis[5] * sr;
    var ux = basis[3] * cr - basis[0] * sr, uy = basis[4] * cr - basis[1] * sr, uz = basis[5] * cr - basis[2] * sr;
    a[o] = rx * sx; a[o + 1] = ry * sx; a[o + 2] = rz * sx; a[o + 3] = 0;
    a[o + 4] = ux * sy; a[o + 5] = uy * sy; a[o + 6] = uz * sy; a[o + 7] = 0;
    a[o + 8] = basis[6]; a[o + 9] = basis[7]; a[o + 10] = basis[8]; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
  }

  var BASIS = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  function updateBasis() {
    var e = CAM.matrixWorld.elements;
    BASIS[0] = e[0]; BASIS[1] = e[1]; BASIS[2] = e[2];
    BASIS[3] = e[4]; BASIS[4] = e[5]; BASIS[5] = e[6];
    BASIS[6] = -e[8]; BASIS[7] = -e[9]; BASIS[8] = -e[10];
  }

  /* ------------------------------------------------------------ 머티리얼 강화 */
  function enhanceMaterials() {
    var h = heightField(256, 4, 3, 17);
    var nrm = new T.Canvas(normalCanvas(h, 256, 26));
    nrm.wrapS = nrm.wrapT = 1000;
    nrm.repeat.set(3, 3);
    nrm.anisotropy = 4;
    var rough = new T.Canvas(grayCanvas(h, 256, 0.62, 1.0));
    rough.wrapS = rough.wrapT = 1000;
    var seen = [], count = 0;

    function patch(mat) {
      if (!mat || mat.__woPatched) return;
      mat.__woPatched = true;
      if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
        if (!mat.normalMap) { mat.normalMap = nrm; mat.normalScale = new T.V2(0.55, 0.55); }
        if (!mat.roughnessMap) { mat.roughnessMap = rough; }
        mat.envMapIntensity = 1.15;
        mat.needsUpdate = true;
        count++;
      }
    }

    var scenes = [SC, VS];
    for (var s = 0; s < scenes.length; s++) {
      if (!scenes[s]) continue;
      scenes[s].traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        if (Array.isArray(o.material)) { for (var i = 0; i < o.material.length; i++) patch(o.material[i]); }
        else patch(o.material);
      });
    }
    return count;
  }

  function enhanceLights() {
    var out = { shadows: 0, rim: 0 };
    SC.traverse(function (o) {
      if (o.isDirectionalLight && o.castShadow) {
        o.shadow.mapSize.set(CFG.shadowSize, CFG.shadowSize);
        o.shadow.camera.left = -27; o.shadow.camera.right = 27;
        o.shadow.camera.top = 27; o.shadow.camera.bottom = -27;
        o.shadow.camera.far = 82;
        o.shadow.camera.updateProjectionMatrix();
        if (o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; }
        o.shadow.normalBias = 0.021;
        o.shadow.bias = -1.4e-4;
        o.color.setHex(0xffb478);
        o.intensity = 1.55;
        out.shadows++;
      }
    });
    // 황혼 림 라이트 + 냉광 필 (Aftershock 대비)
    var rim = new T.Dir(0xffa163, 0.34);
    rim.position.set(-18, 9, 22);
    rim.target.position.set(0, 0, 0);
    SC.add(rim, rim.target);
    out.rim++;
    var fill = new T.Dir(0x8fb6ff, 0.13);
    fill.position.set(16, 12, -18);
    SC.add(fill);
    return out;
  }

  function enhanceEnv() {
    var tex = new T.Canvas(envCanvas());
    tex.mapping = 303;            // EquirectangularReflectionMapping
    tex.colorSpace = 'srgb';
    SC.environment = tex;
    if ('environmentIntensity' in SC) SC.environmentIntensity = 0.28;
    // 안개를 황혼 안개색으로 살짝 조정
    if (SC.fog && SC.fog.color) SC.fog.color.setHex(0x394a58);
    if (SC.fog && typeof SC.fog.density === 'number') SC.fog.density = 0.033;
  }

  function setupRenderer() {
    R.shadowMap.enabled = true;
    R.shadowMap.type = 2;          // PCFSoftShadowMap
    R.shadowMap.needsUpdate = true;
    if ('toneMapping' in R) R.toneMapping = 0;   // 컴포지트에서 ACES 적용
    if ('outputColorSpace' in R) R.outputColorSpace = 'srgb';
  }

  /* ------------------------------------------------------------------ boot */
  function isSoftwareGL() {
    try {
      var gl = R.getContext();
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return /swiftshader|llvmpipe|softwarerasterizer|software|basic render/i.test(String(name));
    } catch (e) { return false; }
  }

  function applyProfile() {
    try {
      if ((navigator.maxTouchPoints || 0) > 0 && GFX.tier > 1) GFX.tier = 1;
    } catch (e) { }
    if (GFX.force) {
      GFX.tier = GFX.force;
      GFX.snow = GFX.force >= 1;
      GFX.uSnow.value = GFX.snow ? 0.82 : 0;
      if (GFX.force === 1) { CFG.shadowSize = 1536; CFG.debrisMax = 140; CFG.maxRT = 1280; softMS = true; }
      return;
    }
    if (!isSoftwareGL()) return;
    GFX.tier = 0; GFX.snow = false; GFX.uSnow.value = 0;
    CFG.shadowSize = 1536;
    CFG.debrisMax = 140;
    CFG.smokeMax = 110;
    CFG.sparkMax = 90;
    CFG.flakeMax = 200;
    CFG.maxRT = 1280;
    CFG.bloom = 0.8;
    softMS = true;
  }

  function boot() {
    if (booted) return true;
    if (!window.__WOS) return false;
    S = window.__WOS;
    T = S.cls;
    R = S.r; SC = S.scene; VS = S.vs; CAM = S.cam;
    if (!T || !R || !SC || !CAM) return false;

    try { applyProfile(); } catch (e) { }
    try { setupRenderer(); } catch (e) { console.warn('[WOU] renderer', e); }
    try { enhanceEnv(); } catch (e) { console.warn('[WOU] env', e); }
    try { enhanceLights(); } catch (e) { console.warn('[WOU] lights', e); }
    try { enhanceMaterials(); } catch (e) { console.warn('[WOU] materials', e); }
    try {
      initDebris();
      smoke = makeBillboardPool(CFG.smokeMax, smokeCanvas(128), { opacity: 0.5, color: 0xb9c3cc, additive: false, renderOrder: 3 });
      smoke.head = 0;
      sparks = makeBillboardPool(CFG.sparkMax, radialCanvas(64, 'rgba(255,244,214,1)', 'rgba(255,150,50,0.55)', 'rgba(255,110,20,0)', true),
        { opacity: 0.85, color: 0xffffff, additive: true, renderOrder: 4 });
      sparks.head = 0;
      flakes = makeBillboardPool(CFG.flakeMax, radialCanvas(32, 'rgba(255,255,255,0.95)', 'rgba(226,240,255,0.45)', 'rgba(210,230,255,0)', false),
        { opacity: 0.75, color: 0xdfeaff, additive: false, renderOrder: 2 });
      flakes.head = 0;
      initRings();
      initLights();
    } catch (e) { console.warn('[WOU] systems', e); }
    try {
      if (GFX.tier >= 1) {
        buildSky(); buildMist(); buildBeacons();
        glassShards = makeShardPool(GFX.tier >= 2 ? 96 : 48,
          { roughness: 0.10, metalness: 0.0, transparent: true, opacity: 0.55, color: 0xcfe9ff });
        metalShards = makeShardPool(GFX.tier >= 2 ? 96 : 48,
          { roughness: 0.26, metalness: 0.92, color: 0x9aa6b2 });
        if (GFX.snow) applySnowToScene();
      }
    } catch (e) { console.warn('[WOU] gfx2', e); }
    try { buildPost(); } catch (e) { console.warn('[WOU] post', e); bloomOK = false; }
    booted = true;
    return true;
  }

  /* --------------------------------------------------------------- reset */
  function resetAll(A) {
    cur = A;
    trauma = 0; shT = 0;
    lastT = performance.now();
    zoom = 1; zoomT = 1;
    blastSeen = 0;
    if (A && A.scene && A.scene.env && A.scene.env.blasts && A.scene.env.blasts.length) {
      blastSeen = A.scene.env.blasts[A.scene.env.blasts.length - 1].id;
    }
    if (debris) { for (var i = 0; i < DEBRIS.length; i++) DEBRIS[i].live = false; }
    if (smoke) for (var j = 0; j < smoke.data.length; j++) smoke.data[j].live = false;
    if (sparks) for (var k = 0; k < sparks.data.length; k++) sparks.data[k].live = false;
    for (var m = 0; m < rings.length; m++) { rings[m].live = false; rings[m].mesh.visible = false; }
    for (var n = 0; n < flashLights.length; n++) { flashLights[n].live = false; flashLights[n].light.visible = false; }
    if (flakes) initFlakes();
  }

  function initFlakes() {
    for (var i = 0; i < flakes.data.length; i++) {
      var p = flakes.data[i];
      p.live = true;
      p.x = CAM.position.x + rnd(-34, 34);
      p.y = rnd(0, 26);
      p.z = CAM.position.z + rnd(-34, 34);
      p.vx = rnd(-1.6, 1.6);
      p.vy = -rnd(1.1, 3.4);
      p.vz = rnd(-1.6, 1.6);
      p.s0 = rnd(0.035, 0.11);
      p.life = 1; p.max = 1;
      p.rot = rnd(0, 6.283);
      p.spin = rnd(-1.2, 1.2);
    }
  }

  /* --------------------------------------------------------------- update */
  function updateParticles(dt, A) {
    var wind = Math.sin(performance.now() * 0.00021) * 4.2 + 3.0;
    var camX = CAM.position.x, camY = CAM.position.y, camZ = CAM.position.z;
    var arr, i, p, o;

    /* ---- 눈보라 : 카메라 주변을 감싸는 빌보드 플레이크 */
    if (flakes) {
      arr = flakes.arr;
      for (i = 0; i < flakes.data.length; i++) {
        p = flakes.data[i];
        p.x += (p.vx + wind) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + wind * 0.22) * dt;
        p.rot += p.spin * dt;
        var dx = p.x - camX, dz = p.z - camZ;
        if (dx > 34) p.x -= 68; else if (dx < -34) p.x += 68;
        if (dz > 34) p.z -= 68; else if (dz < -34) p.z += 68;
        if (p.y < 0) { p.y += 26; p.x = camX + rnd(-34, 34); p.z = camZ + rnd(-34, 34); }
        if (p.y > 26) p.y -= 26;
        o = i * 16;
        var windStretch = 1.0 + Math.min(1.9, Math.abs(wind) * 0.28);
        writeBillboard(arr, o, p.x, p.y, p.z, BASIS, p.s0 * 1.4, p.s0 * windStretch, p.rot);
      }
      flakes.mesh.instanceMatrix.needsUpdate = true;
    }

    /* ---- 연기 */
    if (smoke) {
      arr = smoke.arr;
      for (i = 0; i < smoke.data.length; i++) {
        p = smoke.data[i];
        o = i * 16;
        if (!p.live) { arr[o] = arr[o + 5] = arr[o + 10] = 0; continue; }
        p.life -= dt;
        if (p.life <= 0) { p.live = false; arr[o] = arr[o + 5] = arr[o + 10] = 0; continue; }
        var k = 1 - p.life / p.max;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vx *= (1 - 1.4 * dt); p.vz *= (1 - 1.4 * dt);
        p.vy = p.vy * (1 - 0.9 * dt) + 0.5 * dt;
        p.rot += p.spin * dt;
        var sc = p.s0 + (p.s1 - p.s0) * k;
        var fade = k < 0.72 ? 1 : Math.max(0, 1 - (k - 0.72) / 0.28);
        writeBillboard(arr, o, p.x, p.y, p.z, BASIS, sc * fade, sc * fade, p.rot);
      }
      smoke.mesh.instanceMatrix.needsUpdate = true;
    }

    /* ---- 스파크 */
    if (sparks) {
      arr = sparks.arr;
      for (i = 0; i < sparks.data.length; i++) {
        p = sparks.data[i];
        o = i * 16;
        if (!p.live) { arr[o] = arr[o + 5] = arr[o + 10] = 0; continue; }
        p.life -= dt;
        if (p.life <= 0) { p.live = false; arr[o] = arr[o + 5] = arr[o + 10] = 0; continue; }
        var kk = p.life / p.max;
        p.vy -= 15 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.04) { p.y = 0.04; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
        var s = p.s1 + (p.s0 - p.s1) * kk;
        var fade2 = kk * kk;
        writeBillboard(arr, o, p.x, p.y, p.z, BASIS, s, s, 0);
        setInstanceColor(sparks.mesh, i, p.r * fade2, p.g * fade2, p.b * fade2);
      }
      sparks.mesh.instanceMatrix.needsUpdate = true;
      if (sparks.mesh.instanceColor) sparks.mesh.instanceColor.needsUpdate = true;
    }

    /* ---- 파편 */
    if (debris) {
      arr = debris.arr;
      for (i = 0; i < DEBRIS.length; i++) {
        p = DEBRIS[i];
        o = i * 16;
        if (!p.live) { arr[o] = arr[o + 5] = arr[o + 10] = 0; continue; }
        p.life -= dt;
        if (p.life <= 0) { p.live = false; arr[o] = arr[o + 5] = arr[o + 10] = 0; continue; }
        p.vy -= 22 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        var floorY = p.sy * 0.5 + 0.015;
        if (p.y < floorY) {
          p.y = floorY;
          if (p.vy < -0.9) {
            p.vy = -p.vy * 0.31;
            p.vx *= 0.74; p.vz *= 0.74;
            p.wx *= 0.6; p.wy *= 0.6; p.wz *= 0.6;
            if (p.vy > 1.4 && Math.abs(p.x - CAM.position.x) < 14) {
              spawnSmoke(p.x, p.y + 0.1, p.z, 0.5, 1, 0xb3bcc4);
            }
          } else { p.vy = 0; }
          p.vx *= (1 - 2.1 * dt); p.vz *= (1 - 2.1 * dt);
          p.wx *= (1 - 1.8 * dt); p.wy *= (1 - 1.8 * dt); p.wz *= (1 - 1.8 * dt);
        }
        p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
        var shrink = p.life < 0.8 ? Math.max(0.001, p.life / 0.8) : 1;
        writeEuler(arr, o, p.x, p.y, p.z, p.rx, p.ry, p.rz, p.sx * shrink, p.sy * shrink, p.sz * shrink);
      }
      debris.mesh.instanceMatrix.needsUpdate = true;
    }

    /* ---- 충격파 링 */
    for (i = 0; i < rings.length; i++) {
      var rg = rings[i];
      if (!rg.live) continue;
      rg.t += dt;
      var u = rg.t / rg.dur;
      if (u >= 1) { rg.live = false; rg.mesh.visible = false; continue; }
      var e2 = 1 - Math.pow(1 - u, 3);
      var rad = rg.r0 + (rg.r1 - rg.r0) * e2;
      rg.mesh.scale.set(rad, rad, 1);
      rg.mat.uniforms.uAlpha.value = (1 - u) * 0.42;
    }

    /* ---- 폭발 플래시 라이트 */
    for (i = 0; i < flashLights.length; i++) {
      var f = flashLights[i];
      if (!f.live) continue;
      f.t += dt;
      var fu = f.t / f.dur;
      if (fu >= 1) { f.live = false; f.light.visible = false; f.light.intensity = 0; continue; }
      f.light.intensity = f.peak * Math.pow(1 - fu, 2.6);
    }

    /* ---- 총구 섬광: 카메라 추종 라이트 */
    if (muzzleLight) {
      if (A.kick > 0.62 && !muzzleLatch) {
        muzzleLatch = true;
        muzzleFlashT = 0.12;
        muzzleLight.visible = true;
      }
      if (muzzleFlashT > 0) {
        muzzleFlashT -= dt;
        muzzleLight.position.set(CAM.position.x, CAM.position.y - 0.08, CAM.position.z);
        muzzleLight.intensity = Math.max(0, 30 * (muzzleFlashT / 0.12));
        if (muzzleFlashT <= 0) { muzzleLight.visible = false; muzzleLight.intensity = 0; }
      }
      if (A.kick < 0.3) muzzleLatch = false;
    }

    /* ---- GFX-V2 : 저지대 안개 / 회전 경고등 / 유리·금속 파편 */
    try {
      var _t = performance.now() * 0.001;
      GFX.uTime.value = _t;
      if (GFX.tier >= 1) {
        updateMist(dt, _t); updateBeacons(dt, _t);
        updateShards(glassShards, dt); updateShards(metalShards, dt);
      }
    } catch (e) { /* never break the frame */ }
  }

  function updateState(A, dt) {
    var env = A.scene && A.scene.env;
    var px = A.x, py = A.y, pz = A.z;

    // 줌 보간
    zoom += (zoomT - zoom) * Math.min(1, dt * CFG.zoomLerp);
    if (Math.abs(zoom - zoomT) < 0.002) zoom = zoomT;

    // 새 폭발 감지
    if (env && env.blasts) {
      for (var i = 0; i < env.blasts.length; i++) {
        var b = env.blasts[i];
        if (!(b.id > blastSeen)) continue;
        blastSeen = b.id;
        var d = Math.sqrt((b.x - px) * (b.x - px) + (b.y - py) * (b.y - py) + (b.z - pz) * (b.z - pz));
        var k = clamp(1 - d / 34, 0, 1);
        trauma = Math.min(1.2, trauma + 0.9 * k * k + 0.12 * k);
        spawnRing(b.x, b.y, b.z, b.r);
        spawnSmoke(b.x, b.y + 0.4, b.z, b.r, 6 + Math.floor(b.r * 1.1), 0x8e9aa6);
        spawnSparks(b.x, b.y + 0.35, b.z, 12 + Math.floor(b.r * 2.5));
        spawnDebris(b.x, b.y + 0.2, b.z, b.r * 0.34, b.r * 0.16, b.r * 0.34, 0x6d757c, 5 + Math.floor(b.r * 0.8), 1.2);
        spawnFlash(b.x, b.y + 0.7, b.z, b.r, 0xffa54e, 1);
      }
    }

    // 연속 화염 글로우 (불붙은 잔해)
    if (env && env.fires && env.fires.length) {
      var fire = env.fires[env.fires.length - 1];
      if (!fire.__glow) {
        fire.__glow = true;
        spawnFlash(fire.x, 0.9, fire.z, 2.2, 0xff7a2e, 0.45);
        spawnSmoke(fire.x, 0.6, fire.z, 1.5, 2, 0x788089);
      }
    }

    // 카메라 셰이크 감쇠
    trauma = Math.max(0, trauma * Math.exp(-2.35 * dt));

    updateParticles(dt, A);
  }

  /* --------------------------------------------------------------- public */
  function begin(r, A, U) {
    if (!A || !A.scene) return;
    try {
      if (!booted && !boot()) return;
      if (A !== cur) resetAll(A);
      var now = performance.now();
      var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
      lastT = now;
      try { CAM.updateMatrixWorld(); } catch (e) { }
      updateBasis();
      updateState(A, dt);
      if (!bloomOK) return;
      resizePost();
      r.setRenderTarget(rtScene);
    } catch (e) {
      console.warn('[WOU] begin', e);
      try { r.setRenderTarget(null); } catch (e2) { }
    }
  }

  function end(r) {
    if (!booted || !bloomOK) return;
    try {
      pass(matBright, rtHalfA, rtScene);

      matBlur.uniforms.dir.value.set(1, 0);
      pass(matBlur, rtHalfB, rtHalfA);
      matBlur.uniforms.dir.value.set(0, 1);
      pass(matBlur, rtHalfA, rtHalfB);

      pass(matBright, rtQuartA, rtHalfA);

      matBlur.uniforms.dir.value.set(1, 0);
      pass(matBlur, rtQuartB, rtQuartA);
      matBlur.uniforms.dir.value.set(0, 1);
      pass(matBlur, rtQuartA, rtQuartB);

      matComp.uniforms.tHDR.value = rtScene.texture;
      matComp.uniforms.tHalf.value = rtHalfA.texture;
      matComp.uniforms.tQuarter.value = rtQuartA.texture;
      quad.material = matComp;
      r.setRenderTarget(null);
      r.render(quadScene, quadCam);
    } catch (e) {
      console.warn('[WOU] end', e);
      try { r.setRenderTarget(null); } catch (e2) { }
    }
  }

  function onBreak(block, group) {
    try {
      if (!booted || !block) return;
      var hex = group ? colorOf(group) : 0x8c99a4;
      var w = block.w || 0.4, h = block.h || 0.4, d = block.d || 0.4;
      var vol = w * h * d;
      var n = clamp(Math.round(1 + vol * 1.8), 1, 3);
      spawnDebris(block.x, block.y, block.z, w, h, d, hex, n, 1);
      if (vol > 0.35) spawnSmoke(block.x, block.y, block.z, 0.55 + vol * 0.25, 1, 0x9aa4ae);
      if (block.kind === 'glass') {
        spawnSparks(block.x, block.y, block.z, 4, 0xcfe6ff);
        spawnShards(glassShards, block.x, block.y, block.z, GFX.tier >= 2 ? 4 : 2, 0.9);
      } else if (block.kind === 'steel' || block.kind === 'support' || block.kind === 'panel') {
        spawnShards(metalShards, block.x, block.y, block.z, GFX.tier >= 2 ? 2 : 1, 0.8);
      }
      var dcam = Math.abs(block.x - CAM.position.x) + Math.abs(block.z - CAM.position.z);
      if (dcam < 16) trauma = Math.min(1.2, trauma + 0.035 * (1 - dcam / 16));
    } catch (e) { /* never break the frame */ }
  }

  function onWallBreak(wall, group) {
    try {
      if (!booted || !wall) return;
      var hex = group ? colorOf(group) : 0x9aa4ae;
      var x = wall[0], z = wall[1], wid = wall[2] || 2, dep = wall[3] || 2, hei = wall[4] || 2.6;
      spawnDebris(x, hei * 0.45, z, wid * 0.42, hei * 0.34, dep * 0.42, hex, 9, 1.15);
      spawnSmoke(x, hei * 0.35, z, 2.1, 8, 0x99a3ad);
      spawnSparks(x, hei * 0.5, z, 12);
      spawnShards(metalShards, x, hei * 0.5, z, GFX.tier >= 2 ? 6 : 3, 1.1);
      spawnShards(glassShards, x, hei * 0.6, z, GFX.tier >= 2 ? 4 : 2, 1.0);
      spawnRing(x, 0.25, z, 3.4);
      spawnFlash(x, hei * 0.6, z, 3.0, 0xffb070, 0.7);
      var dcam = Math.abs(x - CAM.position.x) + Math.abs(z - CAM.position.z);
      trauma = Math.min(1.3, trauma + 0.55 * clamp(1 - dcam / 30, 0, 1));
    } catch (e) { /* ignore */ }
  }

  function shake(x) {
    try {
      if (trauma > 0.0008) {
        shT += 0.055;
        var k = trauma * trauma;
        x.sx += k * 0.016 * Math.sin(shT * 31.7) + k * 0.007 * Math.sin(shT * 58.3);
        x.sy += k * 0.014 * Math.cos(shT * 27.1) + k * 0.006 * Math.sin(shT * 63.7);
      }
    } catch (e) { /* ignore */ }
  }

  var RAD = Math.PI / 180;
  var sensK = 1;

  /* tan 기반 배율: FOV 를 단순히 나누지 않고 시야각을 정확히 좁힌다 */
  function fov(base) {
    if (!booted) return base;
    if (zoom <= 1.0001) { sensK = 1; return base; }
    var f = 2 * Math.atan(Math.tan(base * RAD * 0.5) / zoom) / RAD;
    sensK = Math.tan(f * RAD * 0.5) / Math.tan(72 * RAD * 0.5);
    return f;
  }

  function zf() { return booted ? zoom : 1; }
  function sensMul() { return booted ? sensK : 1; }

  /* ------------------------------------------------------------------ HUD */
  function hud(ctx, w, h, x) {
    try {
      if (!booted || !ctx) return;
      var sa = clamp((zoom - 1.12) / 1.5, 0, 1);
      if (sa < 0.02 && zoom < 1.02) return;
      ctx.save();
      ctx.textBaseline = 'middle';

      var cx = w * 0.5, cy = h * 0.5;
      var rad = Math.min(w, h) * (0.30 + 0.13 * (1 - sa));

      if (sa > 0.02) {
        // 렌즈 외곽 차폐
        ctx.globalAlpha = 0.80 * sa;
        ctx.fillStyle = '#04080c';
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.arc(cx, cy, rad, 0, Math.PI * 2, true);
        ctx.fill();
        ctx.globalAlpha = 1;

        // 렌즈 링
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(12,18,24,' + (0.95 * sa).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(cx, cy, rad + 1, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,140,60,' + (0.55 * sa).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(cx, cy, rad - 3, 0, Math.PI * 2); ctx.stroke();

        // 조준선 + 밀 도트
        ctx.strokeStyle = 'rgba(20,26,32,' + (0.95 * sa).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        var gap = rad * 0.16;
        ctx.beginPath();
        ctx.moveTo(cx - rad * 0.92, cy); ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + rad * 0.92, cy);
        ctx.moveTo(cx, cy - rad * 0.92); ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + rad * 0.92);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,120,40,' + (0.95 * sa).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(cx, cy, 1.7, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = 'rgba(16,22,28,' + (0.9 * sa).toFixed(3) + ')';
        var step = rad * 0.115;
        for (var i = 1; i <= 5; i++) {
          var yy = cy + step * i;
          var len = (i % 2 === 0) ? rad * 0.075 : rad * 0.045;
          ctx.fillRect(cx - len / 2, yy, len, 1.4);
          if (yy + step < cy + rad * 0.92) {
            ctx.fillRect(cx - len / 2, cy - step * i, len, 1.4);
          }
        }
        for (var j = 1; j <= 3; j++) {
          var xx = cx + step * j * 1.35;
          ctx.fillRect(xx, cy - rad * 0.028, 1.4, rad * 0.056);
          ctx.fillRect(cx - xx, cy - rad * 0.028, 1.4, rad * 0.056);
        }

        // 스코프 정보 (sa 가 충분할 때만, 어두운 판 위에)
        if (sa > 0.42) {
          ctx.globalAlpha = Math.min(1, (sa - 0.42) / 0.3);
          ctx.font = '600 13px monospace';
          var tagY = cy + rad * 0.60;
          ctx.fillStyle = 'rgba(4,10,16,0.72)';
          ctx.fillRect(cx - rad * 0.44, tagY - 11, rad * 0.88, 22);
          ctx.fillStyle = '#ff9a55';
          ctx.textAlign = 'left';
          ctx.fillText('MAG x' + zoom.toFixed(1), cx - rad * 0.39, tagY);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#d8e6f2';
          ctx.fillText('PRECISION', cx + rad * 0.39, tagY);
          if (sa > 0.7) {
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(214,230,244,0.82)';
            ctx.font = '600 11px monospace';
            ctx.fillText('WHEEL ZOOM  ·  MID-CLICK AIM', cx, cy - rad * 0.74);
          }
        }
      }

      // 휠 배율 게이지
      if (zoom > 1.015 && sa < 0.6) {
        var gw = 150, gh = 6, gx = w * 0.5 - gw / 2, gy = h - 54;
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = 'rgba(6,14,22,0.72)';
        ctx.fillRect(gx - 4, gy - 4, gw + 8, gh + 8);
        ctx.fillStyle = '#2b3d4d';
        ctx.fillRect(gx, gy, gw, gh);
        var pcls = (zoom - CFG.zoomMin) / (CFG.zoomMax - CFG.zoomMin);
        ctx.fillStyle = '#ff8b3d';
        ctx.fillRect(gx, gy, gw * pcls, gh);
        ctx.font = '600 11px monospace';
        ctx.fillStyle = '#dce9f4';
        ctx.textAlign = 'center';
        ctx.fillText('WHEEL ZOOM  x' + zoom.toFixed(2), w * 0.5, gy - 12);
      }
      ctx.restore();
    } catch (e) { /* ignore */ }
  }

  /* ---------------------------------------------------------------- 입력 */
  function onWheel(ev) {
    try {
      if (!document.pointerLockElement) return;
      if (!booted) return;
      if (ev.deltaY === 0 || ev.ctrlKey) return;
      ev.preventDefault();
      var d = ev.deltaMode === 1 ? ev.deltaY * 0.06 : (ev.deltaMode === 2 ? ev.deltaY * 0.45 : ev.deltaY * 0.0016);
      zoomT = clamp(zoomT * (1 - d), CFG.zoomMin, CFG.zoomMax);
    } catch (e) { /* ignore */ }
  }

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('blur', function () { zoomT = 1; });
  document.addEventListener('pointerlockchange', function () {
    if (!document.pointerLockElement) zoomT = 1;
  });

  /* ---------------------------------------------------------------- export */
  window.__WOU = {
    begin: begin,
    end: end,
    onBreak: onBreak,
    onWallBreak: onWallBreak,
    shake: shake,
    hud: hud,
    fov: fov,
    zf: zf,
    sensMul: sensMul,
    diag: function () {
      return {
        booted: booted,
        bloomOK: bloomOK,
        zoom: +zoom.toFixed(3),
        zoomTarget: +zoomT.toFixed(3),
        halfFloat: HALF === 1016,
        software: isSoftwareGL(),
        debrisLive: DEBRIS.reduce(function (a, p) { return a + (p.live ? 1 : 0); }, 0),
        smokeLive: smoke ? smoke.data.reduce(function (a, p) { return a + (p.live ? 1 : 0); }, 0) : 0,
        ringsLive: rings.reduce(function (a, r) { return a + (r.live ? 1 : 0); }, 0),
        lightsLive: flashLights.reduce(function (a, f) { return a + (f.live ? 1 : 0); }, 0),
        trauma: +trauma.toFixed(3),
        rt: rw + 'x' + rh,
        gfxTier: GFX.tier,
        snowPatched: GFX.patched,
        shaderFallback: GFX.shaderFallback
      };
    }
  };
})();
