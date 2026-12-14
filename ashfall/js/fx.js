/* ASHFALL — effects: GPU point pools, debris rigid bodies, tracers, shockwaves, damage numbers. */
(function (window) {
  'use strict';
  var THREE = window.THREE;
  var V3 = THREE.Vector3;

  function makeSoftTexture(inner, outer) {
    var S = 128;
    var c = document.createElement('canvas'); c.width = c.height = S;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function PointPool(scene, max, opts) {
    this.max = max;
    this.opts = opts;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.sizeAttr = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.rot = new Float32Array(max);
    this.gravity = opts.gravity !== undefined ? opts.gravity : -9.8;
    this.drag = opts.drag !== undefined ? opts.drag : 0.02;

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizeAttr, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3));
    geo.setDrawRange(0, 0);

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: opts.texture },
        uPixel: { value: Math.min(2, window.devicePixelRatio || 1) },
        uAdditive: { value: opts.additive ? 1 : 0 }
      },
      vertexShader: [
        'attribute float aSize; attribute float aAlpha; attribute vec3 aColor;',
        'uniform float uPixel;',
        'varying float vAlpha; varying vec3 vColor;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = max(1.0, aSize * uPixel * 260.0 / max(0.6, -mv.z));',
        '  vAlpha = aAlpha; vColor = aColor;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uTex; uniform float uAdditive;',
        'varying float vAlpha; varying vec3 vColor;',
        'void main(){',
        '  vec4 t = texture2D(uTex, gl_PointCoord);',
        '  float a = t.a * vAlpha;',
        '  if (uAdditive > 0.5) { gl_FragColor = vec4(vColor * t.rgb * a, a); }',
        '  else { gl_FragColor = vec4(vColor, a); }',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.geo = geo;
    scene.add(this.points);
    this._cursor = 0;
  }

  PointPool.prototype.spawn = function (px, py, pz, vx, vy, vz, life, size, r, g, b) {
    var i = this._cursor;
    this._cursor = (this._cursor + 1) % this.max;
    if (this.count < this.max) this.count++;
    this.pos[i * 3] = px; this.pos[i * 3 + 1] = py; this.pos[i * 3 + 2] = pz;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size[i] = size; this.sizeAttr[i] = size;
    this.alpha[i] = 1;
    this.color[i * 3] = r; this.color[i * 3 + 1] = g; this.color[i * 3 + 2] = b;
  };

  PointPool.prototype.update = function (dt) {
    var n = this.count;
    if (!n) return;
    var tmpGround = 0.02;
    for (var i = 0; i < n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      var t = Math.max(0, this.life[i] / this.maxLife[i]);
      var i3 = i * 3;
      this.vel[i3 + 1] += this.gravity * dt;
      var d = 1 - this.drag;
      this.vel[i3] *= d; this.vel[i3 + 1] *= d; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < tmpGround) {
        this.pos[i3 + 1] = tmpGround;
        this.vel[i3 + 1] *= -0.25;
        this.vel[i3] *= 0.6; this.vel[i3 + 2] *= 0.6;
      }
      this.alpha[i] = this.opts.fadeIn ? t * t : t;
      if (this.opts.grow) {
        this.sizeAttr[i] = this.size[i] * (1 + (1 - t) * this.opts.grow);
        this.alpha[i] = t * 0.85;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.setDrawRange(0, n);
  };

  /* ------------ debris pool (instanced rigid chunks) ------------ */
  function Debris(scene, max) {
    this.max = max;
    this.items = [];
    var geo = new THREE.BoxGeometry(1, 1, 1);
    var mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.05, vertexColors: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrixsetUsage = null;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = max;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new V3();
    this._p = new V3();
    var color = new THREE.Color();
    for (var i = 0; i < max; i++) {
      this.items.push({ active: false, pos: new V3(), vel: new V3(), rot: new V3(), spin: new V3(), size: new V3(), life: 0, maxLife: 1 });
      this._m.makeScale(0.0001, 0.0001, 0.0001);
      this.mesh.setMatrixAt(i, this._m);
      color.setHex(0x777777);
      this.mesh.setColorAt(i, color);
    }
    scene.add(this.mesh);
    this._cursor = 0;
  }

  Debris.prototype.spawn = function (p, v, size, colorHex, life) {
    var it = this.items[this._cursor];
    this._cursor = (this._cursor + 1) % this.max;
    it.active = true;
    it.pos.copy(p);
    it.vel.copy(v);
    it.rot.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    it.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    it.size.copy(size);
    it.life = life; it.maxLife = life;
    var c = new THREE.Color(colorHex);
    this.mesh.setColorAt(this._cursor === 0 ? this.max - 1 : this._cursor - 1, c);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return it;
  };

  Debris.prototype.burst = function (pos, count, opts) {
    opts = opts || {};
    var power = opts.power || 5;
    var sizeMin = opts.sizeMin || 0.12;
    var sizeMax = opts.sizeMax || 0.38;
    var color = opts.color || 0x6a6259;
    var up = opts.up || 0.45;
    for (var i = 0; i < count; i++) {
      var dir = new V3((Math.random() - 0.5), Math.random() * up + 0.15, (Math.random() - 0.5)).normalize();
      var speed = power * (0.35 + Math.random() * 1.1);
      var s = sizeMin + Math.random() * (sizeMax - sizeMin);
      var p = new V3(pos.x + (Math.random() - 0.5) * 0.4, pos.y + (Math.random() - 0.5) * 0.4, pos.z + (Math.random() - 0.5) * 0.4);
      this.spawn(p, dir.multiplyScalar(speed), new V3(s, s * (0.4 + Math.random() * 0.9), s * (0.6 + Math.random() * 0.7)), color, 2.2 + Math.random() * 2.6);
    }
  };

  Debris.prototype.update = function (dt) {
    var any = false;
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i];
      if (!it.active) continue;
      any = true;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        this._m.makeScale(0.0001, 0.0001, 0.0001);
        this.mesh.setMatrixAt(i, this._m);
        continue;
      }
      it.vel.y -= 14 * dt;
      it.pos.addScaledVector(it.vel, dt);
      var floor = it.size.y * 0.5;
      if (it.pos.y < floor) {
        it.pos.y = floor;
        it.vel.y *= -0.32;
        it.vel.x *= 0.55; it.vel.z *= 0.55;
        it.spin.multiplyScalar(0.6);
      }
      it.rot.addScaledVector(it.spin, dt);
      var fade = Math.min(1, it.life / 0.6);
      this._e.set(it.rot.x, it.rot.y, it.rot.z);
      this._q.setFromEuler(this._e);
      this._s.set(it.size.x * fade, it.size.y * fade, it.size.z * fade);
      this._m.compose(it.pos, this._q, this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  };

  /* ------------ tracer pool ------------ */
  function Tracers(scene, max) {
    this.items = [];
    var geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0, 0.5);
    var mat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.count = max;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._dir = new V3(0, 0, 1);
    for (var i = 0; i < max; i++) {
      this.items.push({ active: false, from: new V3(), to: new V3(), life: 0 });
      this._m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this._m);
    }
    this._cursor = 0;
    scene.add(this.mesh);
  }

  Tracers.prototype.spawn = function (from, to) {
    var it = this.items[this._cursor];
    this._cursor = (this._cursor + 1) % this.items.length;
    it.active = true; it.from.copy(from); it.to.copy(to); it.life = 0.055;
  };

  Tracers.prototype.update = function (dt) {
    var any = false;
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i];
      if (!it.active) continue;
      any = true;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        this._m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this._m);
        continue;
      }
      var d = new V3().subVectors(it.to, it.from);
      var len = d.length();
      var mid = new V3().copy(it.from);
      this._q.setFromUnitVectors(this._dir, d.clone().normalize());
      var w = 0.035 * (it.life / 0.055);
      this._m.compose(mid, this._q, new V3(w, w, len));
      this.mesh.setMatrixAt(i, this._m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  };

  /* ------------ shockwave rings ------------ */
  function Shockwaves(scene) {
    this.items = [];
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  Shockwaves.prototype.spawn = function (pos, radius, color) {
    var geo = new THREE.RingGeometry(0.6, 1.0, 40);
    var mat = new THREE.MeshBasicMaterial({
      color: color || 0xffb070, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.09, pos.z);
    this.group.add(mesh);
    this.items.push({ mesh: mesh, life: 0.55, maxLife: 0.55, radius: radius });
  };

  Shockwaves.prototype.update = function (dt) {
    for (var i = this.items.length - 1; i >= 0; i--) {
      var it = this.items[i];
      it.life -= dt;
      var t = 1 - it.life / it.maxLife;
      if (it.life <= 0) {
        this.group.remove(it.mesh);
        it.mesh.geometry.dispose();
        it.mesh.material.dispose();
        this.items.splice(i, 1);
        continue;
      }
      var s = 1 + t * it.radius;
      it.mesh.scale.set(s, s, s);
      it.mesh.material.opacity = (1 - t) * 0.42;
    }
  };

  /* ------------ FX facade ------------ */
  var FX = {
    scene: null,
    quality: 'high',
    pools: {},
    debris: null,
    tracers: null,
    waves: null,
    flashLight: null,
    flashTime: 0,
    damageLayer: null,
    _numPool: [],
    _numCursor: 0,

    init: function (scene, quality, hudLayer) {
      this.scene = scene;
      this.quality = quality;
      var sparkTex = makeSoftTexture('rgba(255,255,255,1)', 'rgba(255,180,90,0.75)');
      var smokeTex = makeSoftTexture('rgba(210,205,195,0.95)', 'rgba(120,115,105,0.42)');
      var bloodTex = makeSoftTexture('rgba(120,10,10,0.95)', 'rgba(70,4,4,0.5)');

      var sparkMax = quality === 'high' ? 700 : 300;
      var smokeMax = quality === 'high' ? 320 : 150;
      var bloodMax = quality === 'high' ? 420 : 180;

      this.pools.spark = new PointPool(scene, sparkMax, { texture: sparkTex, additive: true, gravity: -5.5, drag: 0.035 });
      this.pools.smoke = new PointPool(scene, smokeMax, { texture: smokeTex, additive: false, gravity: 0.55, drag: 0.045, grow: 2.4 });
      this.pools.blood = new PointPool(scene, bloodMax, { texture: bloodTex, additive: false, gravity: -12, drag: 0.02 });
      this.debris = new Debris(scene, quality === 'high' ? 360 : 150);
      this.tracers = new Tracers(scene, 40);
      this.waves = new Shockwaves(scene);

      this.flashLight = new THREE.PointLight(0xffb070, 0, 18, 2);
      scene.add(this.flashLight);
      this.fireTex = makeSoftTexture('rgba(255,246,222,0.98)', 'rgba(255,140,45,0.55)');
      this.coreTex = makeSoftTexture('rgba(255,255,255,1)', 'rgba(255,214,140,0.75)');
      this.sprites = [];

      this.damageLayer = hudLayer || null;
    },

    sparks: function (pos, normal, count, color, speed) {
      var n = count || 10;
      var c = new THREE.Color(color || 0xffc06a);
      for (var i = 0; i < n; i++) {
        var vx = (Math.random() - 0.5) * 2, vy = Math.random() * 1.6, vz = (Math.random() - 0.5) * 2;
        if (normal) {
          vx += normal.x * 1.2; vy += normal.y * 1.2; vz += normal.z * 1.2;
        }
        var sp = (speed || 6) * (0.3 + Math.random());
        this.pools.spark.spawn(pos.x, pos.y, pos.z, vx * sp, vy * sp, vz * sp,
          0.18 + Math.random() * 0.35, 0.30 + Math.random() * 0.5, c.r, c.g, c.b);
      }
    },

    blood: function (pos, dir, count) {
      var n = count || 12;
      for (var i = 0; i < n; i++) {
        var sp = 1.6 + Math.random() * 4.5;
        this.pools.blood.spawn(
          pos.x, pos.y, pos.z,
          (dir ? dir.x : 0) * sp + (Math.random() - 0.5) * 2.4,
          (Math.random() * 0.9 + 0.25) * sp * 0.5,
          (dir ? dir.z : 0) * sp + (Math.random() - 0.5) * 2.4,
          0.5 + Math.random() * 0.5, 0.16 + Math.random() * 0.26, 0.42, 0.03, 0.02);
      }
      for (var m = 0; m < 3; m++) {
        this.pools.smoke.spawn(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8,
          0.55, 0.5, 0.35, 0.05, 0.04);
      }
    },

    smoke: function (pos, count, scale, dark) {
      var n = count || 6;
      for (var i = 0; i < n; i++) {
        var g = dark ? 0.16 : 0.42;
        this.pools.smoke.spawn(
          pos.x + (Math.random() - 0.5) * 0.7, pos.y + Math.random() * 0.6, pos.z + (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.5) * 1.1, 0.7 + Math.random() * 1.2, (Math.random() - 0.5) * 1.1,
          1.2 + Math.random() * 1.4, (scale || 1) * (0.55 + Math.random() * 0.8), g, g * 0.96, g * 0.9);
      }
    },

    dustPuff: function (pos, count) {
      var n = count || 8;
      for (var i = 0; i < n; i++) {
        this.pools.smoke.spawn(
          pos.x + (Math.random() - 0.5) * 1.2, pos.y + Math.random() * 0.4, pos.z + (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 2.2, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2,
          1.0 + Math.random(), 0.8 + Math.random() * 0.7, 0.32, 0.29, 0.25);
      }
    },

    impact: function (pos, normal) {
      this.sparks(pos, normal, 7, 0xffb060, 5);
      this.pools.smoke.spawn(pos.x, pos.y, pos.z, normal ? normal.x * 0.6 : 0, 0.5, normal ? normal.z * 0.6 : 0, 0.5, 0.35, 0.3, 0.28, 0.24);
    },

    muzzle: function (pos, dir) {
      this.sparks(pos, dir, 6, 0xffd28a, 7);
      this.flashLight.position.copy(pos);
      this.flashLight.intensity = 45;
      this.flashTime = 0.06;
      this.pools.smoke.spawn(pos.x, pos.y, pos.z, dir.x * 0.9, dir.y * 0.9 + 0.3, dir.z * 0.9, 0.45, 0.30, 0.35, 0.33, 0.30);
    },

    tracer: function (from, to) { this.tracers.spawn(from, to); },

    explosion: function (pos, radius, big) {
      var r = radius || 3;
      this.sparks(pos, new V3(0, 1, 0), big ? 46 : 28, 0xffa848, big ? 12 : 8);
      for (var i = 0; i < (big ? 20 : 12); i++) {
        this.pools.spark.spawn(pos.x, pos.y, pos.z,
          (Math.random() - 0.5) * 10, Math.random() * 8, (Math.random() - 0.5) * 10,
          0.45 + Math.random() * 0.55, 0.5 + Math.random() * 0.8, 1.0, 0.58, 0.2);
      }
      this.smoke(pos, big ? 12 : 8, big ? 2.0 : 1.3, true);
      this.dustPuff(new V3(pos.x, 0.3, pos.z), big ? 8 : 5);

      // layered additive fireball sprites
      var self = this;
      var mk = function (tex, color, size, opacity) {
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, color: color, transparent: true, opacity: opacity,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false
        }));
        sp.position.copy(pos);
        sp.scale.setScalar(size);
        self.scene.add(sp);
        self.sprites.push(sp);
        return sp;
      };
      var core = mk(this.coreTex, 0xffffff, r * 0.5, 1.0);
      core.material.color.setRGB(3.4, 2.6, 1.7);
      var ball = mk(this.fireTex, 0xffffff, r * 0.9, 0.95);
      ball.material.color.setRGB(2.6, 1.25, 0.42);
      var hallo = mk(this.fireTex, 0xffffff, r * 1.5, 0.6);
      hallo.material.color.setRGB(1.5, 0.6, 0.18);
      var t0 = performance.now();
      var life = big ? 620 : 460;
      var step = function () {
        var t = (performance.now() - t0) / life;
        if (t >= 1) {
          [core, ball, hallo].forEach(function (sp) {
            self.scene.remove(sp);
            var i = self.sprites.indexOf(sp);
            if (i >= 0) self.sprites.splice(i, 1);
            sp.material.dispose();
          });
          return;
        }
        var e = 1 - Math.pow(1 - t, 2.4);
        core.scale.setScalar(r * (0.4 + e * 0.75));
        core.material.opacity = Math.max(0, 1 - t * 1.9);
        ball.scale.setScalar(r * (0.7 + e * 1.5));
        ball.material.opacity = Math.max(0, 0.95 - t * 1.1);
        hallo.scale.setScalar(r * (1.2 + e * 2.4));
        hallo.material.opacity = Math.max(0, 0.5 - t * 0.6);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);

      this.flashLight.position.copy(pos);
      this.flashLight.intensity = big ? 190 : 110;
      this.flashTime = 0.2;
      this.waves.spawn(pos, r * 1.7, 0xd97a34);
      if (big) this.waves.spawn(pos, r * 1.0, 0xffb060);
    },

    debrisBurst: function (pos, count, opts) {
      this.debris.burst(pos, count, opts || {});
    },

    damageNumber: function (screenPos, value, headshot) {
      if (!this.damageLayer) return;
      var el = this._numPool[this._numCursor];
      if (!el) {
        el = document.createElement('div');
        el.className = 'dmg-num';
        this.damageLayer.appendChild(el);
        this._numPool[this._numCursor] = el;
      }
      this._numCursor = (this._numCursor + 1) % 12;
      el.textContent = (headshot ? '✦ ' : '') + value;
      el.style.left = screenPos.x + 'px';
      el.style.top = screenPos.y + 'px';
      el.className = 'dmg-num' + (headshot ? ' crit' : '');
      el.style.opacity = '1';
      el.style.transform = 'translate(-50%, -50%) scale(1)';
      var startT = performance.now();
      var animate = function () {
        var t = (performance.now() - startT) / 650;
        if (t >= 1) { el.style.opacity = '0'; return; }
        el.style.opacity = String(1 - t);
        el.style.transform = 'translate(-50%, ' + (-50 - t * 90) + '%) scale(' + (1 + (1 - t) * 0.25) + ')';
        requestAnimationFrame(animate);
      };
      requestAnimationFrame(animate);
    },

    update: function (dt) {
      this.pools.spark.update(dt);
      this.pools.smoke.update(dt);
      this.pools.blood.update(dt);
      this.debris.update(dt);
      this.tracers.update(dt);
      this.waves.update(dt);
      if (this.flashTime > 0) {
        this.flashTime -= dt;
        this.flashLight.intensity *= 0.82;
        if (this.flashTime <= 0) this.flashLight.intensity = 0;
      }
    },

    screenOf: function (vec3, camera, renderer) {
      var v = vec3.clone().project(camera);
      var w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 };
    }
  };

  window.FX = FX;
})(window);
