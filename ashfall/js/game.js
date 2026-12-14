/* ASHFALL — orchestrator: state machine, waves, explosion damage, camera, loop. */
(function (window) {
  'use strict';
  var THREE = window.THREE;
  var V3 = THREE.Vector3;

  var Game = {
    state: 'loading',
    quality: 'high',
    renderer: null,
    scene: null,
    camera: null,
    post: null,
    world: null,
    zombies: null,
    sceneTime: 0,
    wave: 0,
    waveTotal: 0,
    pendingSpawns: 0,
    spawnTimer: 0,
    phase: 'idle',
    intermissionT: 0,
    score: 0,
    kills: 0,
    combo: 0,
    comboT: 0,
    maxAlive: 24,
    isMobile: false,
    usedPointerLock: false,
    last: 0,
    acc: 0,
    fixed: 1 / 60,
    steps: 0,
    started: false,
    menuT: 0,
    damageNumbers: 0,
    _frameErrors: 0,
    debug: { spawnTest: null },

    init: function () {
      var self = this;
      this.canvas = document.getElementById('game');
      this.isMobile = (function () {
        var q = new URLSearchParams(window.location.search).get('mobile');
        if (q === '1') return true;
        if (q === '0') return false;
        var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        return !!(coarse && ('ontouchstart' in window)) || window.innerWidth < 860;
      })();
      if (this.isMobile) document.body.classList.add('mobile');
      this.maxAlive = this.isMobile ? 14 : 24;

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.15 : 1.5));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.autoClear = false;
      this.renderer.info.autoReset = false;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x121619);
      this.camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.06, 420);
      this.scene.add(this.camera);

      this.post = new window.PostFX();
      this.post.init(this.renderer, Math.floor(window.innerWidth * 0.75), Math.floor(window.innerHeight * 0.75), this.quality);
      // post-global look (ChatGPT tuning: bloom 0.48@1.05, exposure 1.12, vignette 0.22, grain 0.025)
      this.post.params.bloom = this.isMobile ? 0.4 : 0.46;
      this.post.params.threshold = 1.08;
      this.post.params.exposure = 1.22;
      this.post.params.vignette = 0.78;
      this.post.params.grain = this.isMobile ? 0.022 : 0.03;
      this.post.params.aberration = 0.0016;

      this.world = new window.World();
      this.world.build(this.scene, this.quality);
      try {
        this.scene.environment = window.WorldTextures.environmentMap(this.renderer);
        this.scene.environmentIntensity = 0.75;
      } catch (e) { /* env is cosmetic */ }
      this.scene.fog.density = this.isMobile ? 0.021 : 0.015;

      window.FX.init(this.scene, this.quality, document.getElementById('dmg-layer'));
      window.Props.build(this.scene, this.world, this, this.quality);
      this.zombies = new window.Zombies(this.scene, this.world, this.quality);
      window.Weapons.init(this.camera, this.scene);
      window.Player.init(this.camera, this.world, this.canvas, {
        mobile: this.isMobile,
        sensitivity: parseFloat(localStorage.getItem('ashfall.sens') || '1') || 1
      });
      window.HUD.init(this);
      window.HUD.setQualityLabel(this.quality);

      this.camera.position.set(2, 2.4, 48);
      this.camera.lookAt(0, 6, -20);

      var resize = function () { self.onResize(); };
      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', function () { setTimeout(resize, 200); });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden && self.state === 'playing') self.pause();
      });

      // canvas click = pointer lock / start
      this.canvas.addEventListener('click', function () {
        Sound.resume();
        if (self.state === 'playing' && !self.isMobile) self.lockPointer();
      });
      window.addEventListener('keydown', function (e) {
        if (self.state === 'menu' && (e.code === 'Enter' || e.code === 'Space')) { self.start(); }
        else if (self.state === 'gameover' && (e.code === 'Enter')) { self.start(); }
      });

      this.buildLoading();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
      return this;
    },

    buildLoading: function () {
      var fill = document.getElementById('loader-fill');
      var done = 0;
      var steps = [12, 34, 58, 76, 94, 100];
      var i = 0;
      var tick = setInterval(function () {
        if (i >= steps.length) { clearInterval(tick); return; }
        done = steps[i++];
        if (fill) fill.style.width = done + '%';
      }, 110);
      var self = this;
      setTimeout(function () {
        var loader = document.getElementById('loader');
        if (loader) loader.classList.add('done');
        var menu = document.getElementById('menu');
        if (menu) menu.classList.remove('hidden');
        window.HUD.show(false);
        self.state = 'menu';
        self.menuT = 0;
        self.refreshStaticTexts();
        if (window.HUD) HUD.updateBest();
      }, 820);
    },

    onResize: function () {
      if (!this.renderer) return;
      var w = window.innerWidth, h = window.innerHeight;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.15 : 1.5));
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.post.setSize(Math.floor(w * 0.75), Math.floor(h * 0.75));
      this.updateOrientation();
    },

    updateOrientation: function () {
      var rot = document.getElementById('rotate');
      if (!rot) return;
      var portrait = window.innerHeight > window.innerWidth * 1.05;
      var show = this.isMobile && portrait && (this.state === 'playing' || this.state === 'paused');
      rot.classList.toggle('hidden', !show);
    },

    refreshStaticTexts: function () {
      if (window.HUD) HUD.applyLang();
    },

    /* ------------- lifecycle ------------- */
    start: function () {
      Sound.init();
      Sound.resume();
      this.state = 'playing';
      this.wave = 0;
      this.score = 0;
      this.kills = 0;
      this.combo = 0;
      this.pendingSpawns = 0;
      this.phase = 'idle';
      this.intermissionT = 0;
      this.started = true;
      this.zombies.reset();
      window.Props.reset();
      window.Weapons.reset();
      window.Player.health = window.Player.maxHealth;
      window.Player.alive = true;
      window.Player.pos.set(0, window.Player.eyeHeight, 26);
      window.Player.vel.set(0, 0, 0);
      window.Player.yaw = 0.02;
      window.Player.pitch = -0.02;
      window.Player.zoom = 0; window.Player.zoomTarget = 0;
      window.Player.trauma = 0;
      window.Player.recoilPitch = 0; window.Player.recoilYaw = 0;
      window.Player.applyCamera(0.016);
      this.camera.fov = window.Player.fovBase;
      this.camera.updateProjectionMatrix();
      window.Weapons.group.visible = true;
      document.getElementById('menu').classList.add('hidden');
      document.getElementById('gameover').classList.add('hidden');
      document.getElementById('pause').classList.add('hidden');
      document.getElementById('hud').style.display = '';
      var self = this;
      setTimeout(function () { if (self.state === 'playing') self.startWave(1); }, 1400);
      if (!this.isMobile) this.lockPointer();
      HUD.toast(I18N.GAME_TITLE, I18N.t('subtitle'), '', 2200);
      this.updateOrientation();
      if (window.HUD) HUD.updateBest();
    },

    lockPointer: function () {
      var self = this;
      if (document.pointerLockElement === this.canvas) { this.usedPointerLock = true; return; }
      try {
        if (this.canvas.requestPointerLock) this.canvas.requestPointerLock();
      } catch (e) { /* ignore */ }
      setTimeout(function () {
        self.usedPointerLock = (document.pointerLockElement === self.canvas);
      }, 220);
    },

    onPointerLock: function (locked) {
      if (!locked && this.state === 'playing' && this.usedPointerLock) {
        this.pause();
      }
    },

    pause: function () {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      document.getElementById('pause').classList.remove('hidden');
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      window.Player.resetInput();
    },

    resume: function () {
      if (this.state !== 'paused') return;
      document.getElementById('pause').classList.add('hidden');
      this.state = 'playing';
      if (!this.isMobile) this.lockPointer();
      Sound.resume();
    },

    togglePause: function () {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    },

    toMenu: function () {
      this.state = 'menu';
      this.menuT = 0;
      this.zombies.clear();
      window.Weapons.group.visible = false;
      document.getElementById('pause').classList.add('hidden');
      document.getElementById('gameover').classList.add('hidden');
      document.getElementById('menu').classList.remove('hidden');
      document.getElementById('hud').style.display = 'none';
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      window.Player.resetInput();
      window.HUD.updateBest();
      this.updateOrientation();
    },

    onPlayerDeath: function (source) {
      if (this.state === 'gameover') return;
      this.state = 'gameover';
      void source;
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      var over = document.getElementById('gameover');
      over.classList.remove('hidden');
      document.getElementById('over-wave').textContent = String(Math.max(0, this.wave));
      document.getElementById('over-kills').textContent = String(this.kills);
      document.getElementById('over-score').textContent = String(this.score);
      document.getElementById('over-line').textContent = I18N.t('survived', { n: Math.max(0, this.wave - 1) });
      window.HUD.saveBest(this.score, this.wave);
      Sound.waveHorn(true);
      this.zombies.clear();
    },

    setQuality: function (q) {
      this.quality = q;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'high' ? (this.isMobile ? 1.15 : 1.5) : 1));
      this.post.quality = q;
      this.post.buildTargets(Math.floor(window.innerWidth * 0.75), Math.floor(window.innerHeight * 0.75));
      this.onResize();
      window.HUD.setQualityLabel(q);
    },

    /* ------------- combat API ------------- */
    onPrimaryDown: function () {
      if (this.state !== 'playing') return;
      window.Player.mouseDown = true;
      this.fireOnce();
    },

    onPrimaryUp: function () {
      window.Player.mouseDown = false;
    },

    fireOnce: function () {
      if (this.state !== 'playing' || !window.Player.alive) return;
      var res = window.Weapons.fire(this, window.Player);
      if (res && res.thrown) this.lastThrown = true;
    },

    requestReload: function () {
      if (this.state !== 'playing') return;
      window.Weapons.startReload();
    },

    throwGrenade: function () {
      if (this.state !== 'playing') return;
      var prev = window.Weapons.current;
      if (prev !== 'grenade') window.Weapons.switchTo('grenade');
      window.Weapons.cooldown = 0;
      window.Weapons.fire(this, window.Player);
      if (prev !== 'grenade') window.Weapons.switchTo(prev);
      window.Weapons.cooldown = 0.24;
    },

    selectWeapon: function (w) {
      if (this.state !== 'playing') return;
      window.Weapons.switchTo(w);
    },

    cycleWeapon: function () {
      if (this.state !== 'playing') return;
      var order = window.Weapons.order;
      var i = order.indexOf(window.Weapons.current);
      window.Weapons.switchTo(order[(i + 1) % order.length]);
    },

    damagePlayer: function (amount, source) {
      if (this.state !== 'playing') return;
      var p = window.Player;
      if (p.damage(amount, source)) {
        window.HUD.damageFlash(amount);
      }
    },

    onZombieKilled: function (z, head) {
      if (this.state !== 'playing' && this.state !== 'intermission') return;
      var def = z.def || window.Zombies.TYPES[z.type];
      this.kills++;
      this.combo = (this.comboT > 0) ? this.combo + 1 : 1;
      this.comboT = 2.6;
      var mult = 1 + Math.min(1.0, (this.combo - 1) * 0.1);
      var gain = Math.round((def.score + (head ? 50 : 0)) * mult);
      this.score += gain;
      var weapon = window.Weapons.current;
      var wName = I18N.t(window.Weapons.defs[weapon].nameKey);
      window.HUD.kill('<b>' + wName + '</b> · ' + def.score + (head ? ' <b>+' + I18N.t('headshot') + '</b>' : ''), head);
      if (this.combo >= 5 && this.combo % 5 === 0) {
        window.HUD.toast(I18N.t('combo') + ' x' + this.combo, '', 'warn', 1400);
      }
      window.Player.addTrauma(head ? 0.14 : 0.08);
    },

    onPropDestroyed: function (prop, source) {
      if (this.state !== 'playing') return;
      this.score += prop.explosive ? 60 : 25;
      void source;
    },

    explode: function (pos, radius, damage, source) {
      var big = radius >= 5;
      window.FX.explosion(pos, radius, big);
      Sound.explosion(big ? 1.25 : 0.85, 0);
      var distToPlayer = pos.distanceTo(window.Player.camera.position);
      var shake = Math.max(0, 1 - distToPlayer / (radius * 3.2));
      window.Player.addTrauma(0.25 + shake * 0.6);
      // zombies
      this.zombies.damageArea(pos, radius, damage, this);
      // props in radius (chain reactions queued)
      var self = this;
      var chain = [];
      for (var i = 0; i < window.Props.list.length; i++) {
        var pr = window.Props.list[i];
        if (!pr.alive) continue;
        var d = new V3(pr.basePos.x, pr.centerY, pr.basePos.z).distanceTo(pos);
        if (d < radius * 1.05) {
          chain.push({ prop: pr, damage: damage * (1 - d / (radius * 1.05)) });
        }
      }
      chain.forEach(function (item, idx) {
        setTimeout(function () {
          if (item.prop.alive) window.Props.hit(item.prop, item.damage, pos, source);
        }, 18 * idx);
      });
      // player splash
      var pd = new V3(window.Player.pos.x, 1.0, window.Player.pos.z).distanceTo(pos);
      if (pd < radius && window.Player.alive && source !== 'player') {
        var falloff = 1 - pd / radius;
        this.damagePlayer(damage * 0.34 * falloff, source);
      }
      void self;
    },

    /* ------------- waves ------------- */
    startWave: function (n) {
      this.wave = n;
      this.phase = 'fighting';
      this.spawnTimer = 0;
      var count = Math.min(44, 7 + n * 3);
      this.waveTotal = count;
      this.pendingSpawns = count;
      window.HUD.setWave(n, this.pendingSpawns, this.waveTotal);
      window.HUD.toast(I18N.t('waveIncoming', { n: n }), n % 5 === 0 ? I18N.t('bossWave') : '', n % 5 === 0 ? 'warn' : '', 2600);
      Sound.waveHorn(n % 5 === 0);
      this.combo = 0; this.comboT = 0;
    },

    pickSpawn: function () {
      var pts = this.world.spawnPoints;
      var best = null, bestScore = -1e9;
      var camDir = this.camera.getWorldDirection(new V3());
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        var d = Math.hypot(p.x - window.Player.pos.x, p.z - window.Player.pos.z);
        if (d < 15) continue;
        var toP = new V3(p.x - window.Player.pos.x, 0, p.z - window.Player.pos.z).normalize();
        var facing = toP.dot(new V3(camDir.x, 0, camDir.z).normalize());
        var score = -Math.abs(d - 26) + (facing < 0.2 ? 14 : 0) + Math.random() * 8;
        if (score > bestScore) { bestScore = score; best = p; }
      }
      return best || pts[0];
    },

    spawnZombie: function (type) {
      var base = this.pickSpawn();
      var pos = new V3(
        base.x + (Math.random() - 0.5) * 5,
        0,
        base.z + (Math.random() - 0.5) * 5
      );
      var z = this.zombies.spawn(type, pos);
      if (z) {
        window.FX.dustPuff(new V3(pos.x, 0.4, pos.z), 6);
      }
      return z;
    },

    rollType: function (n) {
      var t = { walker: 0, runner: 0, tank: 0 };
      if (n <= 2) t.walker = 100;
      else if (n <= 4) { t.walker = 80; t.runner = 20; }
      else if (n <= 7) { t.walker = 65; t.runner = 30; t.tank = 5; }
      else if (n <= 10) { t.walker = 50; t.runner = 38; t.tank = 12; }
      else { t.walker = 40; t.runner = 42; t.tank = 18; }
      var r = Math.random() * 100;
      if (r < t.tank) return 'tank';
      if (r < t.tank + t.runner) return 'runner';
      return 'walker';
    },

    updateWaves: function (dt) {
      if (this.phase === 'intermission') {
        this.intermissionT -= dt;
        window.HUD.intermission(true, Math.max(0, this.intermissionT));
        if (this.intermissionT <= 0) {
          window.HUD.intermission(false);
          this.startWave(this.wave + 1);
        }
        return;
      }
      if (this.phase !== 'fighting') return;

      var active = this.zombies.countAlive();
      if (this.pendingSpawns > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && active < this.maxAlive) {
          var batch = Math.min(this.pendingSpawns, 1 + Math.floor(Math.random() * 2) + (this.wave > 6 ? 1 : 0));
          for (var i = 0; i < batch; i++) {
            this.spawnZombie(this.rollType(this.wave));
            this.pendingSpawns--;
          }
          this.spawnTimer = Math.max(0.35, 1.5 - this.wave * 0.06);
        }
      } else if (active === 0 && this.zombies.activeCount() === 0) {
        // cleared
        this.phase = 'intermission';
        this.intermissionT = 9;
        window.Weapons.resupply();
        window.Player.heal(25);
        window.HUD.toast(I18N.t('waveCleared', { n: this.wave }), I18N.t('resupply'), '', 3200);
        Sound.pickup();
      }
    },

    /* ------------- loop ------------- */
    loop: function (now) {
      requestAnimationFrame(this.loop);
      var dt = Math.min(0.08, (now - this.last) / 1000 || 0.016);
      this.last = now;
      if (!this.renderer) return;

      try {
        this.step(dt);
      } catch (err) {
        this._frameErrors++;
        if (window.console && console.error) console.error('[ASHFALL]', err && err.stack ? err.stack : err);
        if (this._frameErrors > 40) { /* stop spamming */ }
      }
    },

    step: function (dt) {
      var p = window.Player;
      this.sceneTime += dt;

      if (this.state === 'menu') {
        this.menuT += dt;
        var t = this.menuT;
        this.camera.position.set(
          1.4 + Math.sin(t * 0.08) * 1.6,
          2.5 + Math.sin(t * 0.17) * 0.1,
          47 - (t * 0.5) % 20
        );
        this.camera.lookAt(-1.5 + Math.sin(t * 0.11) * 2.2, 7.5, -30);
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
        this.world.update(dt, this.sceneTime);
        window.FX.update(dt);
      } else if (this.state === 'playing') {
        this.acc += dt;
        var steps = 0;
        while (this.acc >= this.fixed && steps < 5) {
          this.simulate(this.fixed);
          this.acc -= this.fixed;
          steps++;
        }
        if (steps === 5) this.acc = 0;
        if (p.mouseDown) {
          var def = window.Weapons.defs[window.Weapons.current];
          if (def.auto) this.fireOnce();
        }
        window.HUD.update(dt, this);
      } else if (this.state === 'paused' || this.state === 'gameover') {
        this.world.update(dt * 0.2, this.sceneTime);
        window.FX.update(dt * 0.2);
      }

      if (this.comboT > 0) this.comboT -= dt;

      // render
      this.post.params.damage = Math.max(0, Math.min(1, (1 - p.healthPct()) * 0.6));
      this.renderer.info.reset();
      this.post.render(this.scene, this.camera, dt);
    },

    simulate: function (dt) {
      var p = window.Player;
      p.update(dt, this);
      window.Weapons.update(dt, this, p);
      this.zombies.update(dt, this.camera.position, p, this);
      window.Props.update(dt);
      window.FX.update(dt);
      this.world.update(dt, this.sceneTime);
      this.updateWaves(dt);
      // ambient horde pressure sound
      if (this.zombies.countAlive() > 0 && Math.random() < dt * 0.25) {
        var z = this.zombies.list[Math.floor(Math.random() * this.zombies.list.length)];
        if (z && z.active && !z.dead) {
          var pan = Math.max(-1, Math.min(1, (z.pos.x - p.pos.x) * 0.05));
          Sound.growl(pan, 0.8 + Math.random() * 0.5);
        }
      }
    },

    debugState: function () {
      return {
        state: this.state,
        wave: this.wave,
        phase: this.phase,
        score: this.score,
        kills: this.kills,
        health: window.Player.health,
        zombiesAlive: this.zombies.countAlive(),
        zombiesActive: this.zombies.activeCount(),
        pending: this.pendingSpawns,
        weapon: window.Weapons.current,
        ammo: window.Weapons.ammoOf(),
        propsAlive: window.Props.list.filter(function (x) { return x.alive; }).length,
        camera: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
        player: { x: window.Player.pos.x, z: window.Player.pos.z },
        errors: this._frameErrors,
        webgl2: this.renderer.capabilities.isWebGL2,
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles
      };
    }
  };

  window.Game = Game;
  window.addEventListener('DOMContentLoaded', function () {
    if (!Game._booted) { Game._booted = true; Game.init(); }
  });
  if (document.readyState !== 'loading' && !Game._booted) {
    Game._booted = true;
    window.setTimeout(function () { Game.init(); }, 0);
  }
})(window);
