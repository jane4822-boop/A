/* ASHFALL — weapons: hitscan rifle/shotgun, rocket projectiles, grenades, view models. */
(function (window) {
  'use strict';
  var THREE = window.THREE;
  var V3 = THREE.Vector3;

  var DEFS = {
    rifle: {
      key: 1, nameKey: 'rifle', auto: true, interval: 0.1, damage: 26, spread: 0.0075,
      pellets: 1, mag: 30, reserve: 210, reloadTime: 1.85, recoil: 0.9, range: 130, sound: 'rifle', shake: 0.10
    },
    shotgun: {
      key: 2, nameKey: 'shotgun', auto: false, interval: 0.78, damage: 15, spread: 0.055,
      pellets: 9, mag: 6, reserve: 42, reloadTime: 2.35, recoil: 3.1, range: 52, sound: 'shotgun', shake: 0.30
    },
    rocket: {
      key: 3, nameKey: 'rocket', auto: false, interval: 1.15, damage: 40, spread: 0.004,
      pellets: 1, mag: 1, reserve: 7, reloadTime: 2.5, recoil: 4.2, range: 160, sound: 'rocketLaunch', shake: 0.42
    },
    grenade: {
      key: 4, nameKey: 'grenade', auto: false, interval: 0.9, damage: 0, spread: 0,
      pellets: 0, mag: 3, reserve: 3, reloadTime: 0, recoil: 0.4, range: 0, sound: 'click', shake: 0.05
    }
  };

  function mat(color, rough, metal) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.5 : rough, metalness: metal === undefined ? 0.7 : metal });
  }

  function buildRifle() {
    var g = new THREE.Group();
    var bodyMat = mat(0x2b3036, 0.62, 0.35);
    var darkMat = mat(0x1c2024, 0.7, 0.3);
    var accent = mat(0x5e4326, 0.7, 0.25);

    var body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.62), bodyMat);
    body.position.set(0, 0, 0);
    g.add(body);
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.62, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.016, -0.56);
    g.add(barrel);
    var shroud = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.34), darkMat);
    shroud.position.set(0, 0.03, -0.36);
    g.add(shroud);
    var mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.12), accent);
    mag.position.set(0, -0.16, -0.02);
    mag.rotation.x = 0.16;
    g.add(mag);
    var grip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.19, 0.1), darkMat);
    grip.position.set(0, -0.14, 0.2);
    grip.rotation.x = -0.28;
    g.add(grip);
    var stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.28), bodyMat);
    stock.position.set(0, -0.01, 0.42);
    g.add(stock);
    var sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.1), darkMat);
    sight.position.set(0, 0.09, -0.12);
    g.add(sight);
    var glow = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.02), new THREE.MeshBasicMaterial({ color: 0x8fffb0, toneMapped: false }));
    glow.position.set(0, 0.09, -0.17);
    g.add(glow);
    return g;
  }

  function buildShotgun() {
    var g = new THREE.Group();
    var bodyMat = mat(0x332a22, 0.6, 0.5);
    var darkMat = mat(0x14161a, 0.65, 0.7);
    var wood = mat(0x6b4426, 0.85, 0.1);
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 10), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.42);
    g.add(barrel);
    var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.55, 8), darkMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.035, -0.34);
    g.add(tube);
    var pump = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 0.2), wood);
    pump.position.set(0, -0.045, -0.34);
    g.add(pump);
    var rec = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.3), bodyMat);
    rec.position.set(0, 0, 0.02);
    g.add(rec);
    var stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.34), wood);
    stock.position.set(0, -0.03, 0.3);
    stock.rotation.x = -0.06;
    g.add(stock);
    return g;
  }

  function buildRocket() {
    var g = new THREE.Group();
    var tubeMat = mat(0x55604c, 0.66, 0.35);
    var darkMat = mat(0x1a1d20, 0.6, 0.7);
    var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.7, 12), tubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.01, -0.16);
    g.add(tube);
    var rear = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.12, 12), darkMat);
    rear.rotation.x = Math.PI / 2;
    rear.position.set(0, 0.01, 0.34);
    g.add(rear);
    var sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.16), darkMat);
    sight.position.set(0, 0.1, -0.05);
    g.add(sight);
    var grip = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.18, 0.09), darkMat);
    grip.position.set(0, -0.13, 0.06);
    grip.rotation.x = -0.2;
    g.add(grip);
    var warhead = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.2, 12), mat(0x8d2a1c, 0.55, 0.3));
    warhead.rotation.x = -Math.PI / 2;
    warhead.position.set(0, 0.01, -0.62);
    g.add(warhead);
    return g;
  }

  var Weapons = {
    defs: DEFS,
    order: ['rifle', 'shotgun', 'rocket', 'grenade'],
    current: 'rifle',
    ammo: {},
    models: {},
    group: null,
    camera: null,
    scene: null,
    projectiles: [],
    grenades: [],
    cooldown: 0,
    reloading: 0,
    reloadTotal: 0,
    kick: 0,
    kickVel: 0,
    swayX: 0, swayY: 0,
    bobT: 0,
    triggerHeld: false,
    fireQueued: false,
    lastShotAt: 0,
    shots: 0,
    hits: 0,
    muzzleWorld: new V3(),
    ray: new THREE.Ray(),
    _tmp: new V3(),

    init: function (camera, scene) {
      this.camera = camera;
      this.scene = scene;
      this.ammo = {
        rifle: { mag: 30, reserve: 210 },
        shotgun: { mag: 6, reserve: 42 },
        rocket: { mag: 1, reserve: 7 },
        grenade: { mag: 3, reserve: 0 }
      };
      this.group = new THREE.Group();
      this.group.position.set(0, 0, 0);
      camera.add(this.group);
      this.models.rifle = buildRifle();
      this.models.shotgun = buildShotgun();
      this.models.rocket = buildRocket();
      this.models.grenade = buildRifle(); // grenade uses hands only
      Object.keys(this.models).forEach(function (k) {
        var m = Weapons.models[k];
        m.visible = (k === Weapons.current);
        m.position.set(0.2, -0.225, -0.74);
        m.scale.setScalar(0.92);
        m.rotation.set(0.03, 0.12, 0);
        m.rotation.set(0, -0.04, 0);
        m.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
        Weapons.group.add(m);
      });
      // muzzle reference in camera space
      this.muzzleLocal = new V3(0.24, -0.18, -1.0);
      return this;
    },

    reset: function () {
      this.ammo = {
        rifle: { mag: 30, reserve: 210 },
        shotgun: { mag: 6, reserve: 42 },
        rocket: { mag: 1, reserve: 7 },
        grenade: { mag: 3, reserve: 0 }
      };
      this.current = 'rifle';
      this.cooldown = 0;
      this.reloading = 0;
      this.kick = 0;
      this.projectiles.length = 0;
      this.grenades.length = 0;
      for (var k in this.models) this.models[k].visible = (k === this.current);
      this.updateModelVisibility();
    },

    ammoOf: function (w) {
      w = w || this.current;
      return this.ammo[w];
    },

    switchTo: function (w) {
      if (!this.ammo[w] || w === this.current) return false;
      this.current = w;
      this.reloading = 0;
      this.cooldown = Math.max(this.cooldown, 0.22);
      this.updateModelVisibility();
      Sound.click();
      return true;
    },

    updateModelVisibility: function () {
      for (var k in this.models) this.models[k].visible = (k === this.current);
    },

    canFire: function () {
      var a = this.ammoOf();
      return this.cooldown <= 0 && this.reloading <= 0 && a.mag > 0;
    },

    startReload: function () {
      var w = this.current;
      if (w === 'grenade') return false;
      var a = this.ammoOf(w);
      var def = DEFS[w];
      if (this.reloading > 0 || a.mag >= def.mag || a.reserve <= 0) return false;
      this.reloading = def.reloadTime;
      this.reloadTotal = def.reloadTime;
      Sound.reload();
      return true;
    },

    finishReload: function () {
      var w = this.current;
      var a = this.ammoOf(w);
      var def = DEFS[w];
      var need = def.mag - a.mag;
      var take = Math.min(need, a.reserve);
      a.mag += take;
      a.reserve -= take;
    },

    muzzleWorldPos: function () {
      var v = this.muzzleLocal.clone();
      this.group.localToWorld(v);
      return v;
    },

    /* returns list of shot results */
    fire: function (game, player) {
      var w = this.current;
      var def = DEFS[w];
      var a = this.ammoOf(w);
      if (this.reloading > 0) return null;
      if (this.cooldown > 0) return null;

      if (w === 'grenade') {
        if (a.mag <= 0) { Sound.empty(); this.cooldown = 0.3; return null; }
        a.mag--;
        this.throwGrenade(game, player);
        this.cooldown = def.interval;
        this.kickVel = 2.2;
        return { thrown: true };
      }

      if (a.mag <= 0) {
        Sound.empty();
        this.cooldown = 0.22;
        this.startReload();
        return null;
      }

      a.mag--;
      this.cooldown = def.interval;
      this.reloading = 0;
      this.shots++;
      Sound[def.sound](0);
      var muzzle = this.muzzleWorldPos();
      FX.muzzle(muzzle, this.camera.getWorldDirection(new V3()));
      this.kickVel = def.recoil * 5.2;
      player.addRecoil(def.recoil * (0.5 + Math.random() * 0.3), def.shake);

      if (w === 'rocket') {
        this.spawnRocket(game, player);
        return { rocket: true };
      }

      var origin = this.camera.getWorldPosition(new V3());
      var baseDir = this.camera.getWorldDirection(new V3());
      var results = [];
      var pellets = def.pellets;
      for (var p = 0; p < pellets; p++) {
        var dir = baseDir.clone();
        var spread = def.spread * (p === 0 && pellets === 1 ? 1 : (0.6 + Math.random() * 0.9));
        dir.x += (Math.random() - 0.5) * spread * 2;
        dir.y += (Math.random() - 0.5) * spread * 2;
        dir.z += (Math.random() - 0.5) * spread * 0.4;
        dir.normalize();
        this.ray.set(origin, dir);
        var hit = this.resolveRay(game, origin, dir, def.range);
        if (hit) {
          var dmg = def.damage * (p === 0 ? 1 : 0.85);
          this.hits++;
          if (hit.zombie) {
            var res = game.zombies.damage(hit.zombie, dmg, hit.head, hit.point, dir, game);
            FX.sparks(hit.point, dir.clone().negate(), 3, 0x8a1a10, 3);
            if (game.hud) game.hud.hitmarker(res && res.head, res && res.killed, hit.point, res ? res.damage : dmg, res ? res.head : hit.head);
            Sound.hitmarker(res && res.head);
          } else if (hit.prop) {
            Props.hit(hit.prop, dmg, hit.point, w);
            FX.impact(hit.point, dir.clone().negate());
          } else {
            FX.impact(hit.point, dir.clone().negate());
            Sound.impact(0);
          }
          FX.tracer(muzzle, hit.point);
          results.push(hit);
        }
      }
      return { results: results };
    },

    resolveRay: function (game, origin, dir, maxDist) {
      var zHit = game.zombies.raycast(this.ray, maxDist);
      var pHit = Props.raycast(this.ray, maxDist);
      var wHit = this.raycastWorld(game.world, origin, dir, maxDist);
      var best = null;
      var bestD = maxDist;
      if (zHit && zHit.distance < bestD) { best = zHit; bestD = zHit.distance; }
      if (pHit && pHit.distance < bestD) { best = pHit; bestD = pHit.distance; }
      if (wHit && wHit.distance < bestD) { best = wHit; bestD = wHit.distance; }
      return best;
    },

    raycastWorld: function (world, origin, dir, maxDist) {
      var ray = this.ray;
      var best = null, bestD = maxDist;
      var pt = new V3();
      for (var i = 0; i < world.colliders.length; i++) {
        var c = world.colliders[i];
        if (!c.solid) continue;
        var box = new THREE.Box3(new V3(c.min.x, c.min.y, c.min.z), new V3(c.max.x, c.max.y, c.max.z));
        var hit = ray.intersectBox(box, pt);
        if (hit) {
          var d = hit.distanceTo(origin);
          if (d > 0.6 && d < bestD) { bestD = d; best = { point: hit.clone(), world: true, distance: d, normal: new V3(0, 1, 0) }; }
        }
      }
      // ground plane
      if (dir.y < -0.001) {
        var t = -origin.y / dir.y;
        if (t > 0 && t < bestD) {
          bestD = t;
          best = { point: new V3(origin.x + dir.x * t, 0, origin.z + dir.z * t), world: true, distance: t, normal: new V3(0, 1, 0) };
        }
      }
      return best;
    },

    spawnRocket: function (game, player) {
      var self = this;
      var muzzle = this.muzzleWorldPos();
      var dir = this.camera.getWorldDirection(new V3());
      var geo = new THREE.Group();
      var body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0x5c5c50, roughness: 0.6, metalness: 0.5 }));
      body.rotation.x = Math.PI / 2;
      geo.add(body);
      var tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x8d2a1c, roughness: 0.5 }));
      tip.rotation.x = -Math.PI / 2;
      tip.position.z = -0.33;
      geo.add(tip);
      var flame = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      flame.position.z = 0.3;
      geo.add(flame);
      geo.position.copy(muzzle);
      geo.lookAt(muzzle.clone().add(dir));
      this.scene.add(geo);
      this.projectiles.push({
        mesh: geo, pos: muzzle.clone(), dir: dir.clone(), speed: 62, life: 3.2, trailT: 0,
        radius: 0.25, damage: 45, explodeRadius: 6.2, explodeDamage: 120
      });
      void self;
    },

    throwGrenade: function (game, player) {
      var geo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: 0x384a34, roughness: 0.6, metalness: 0.5 }));
      var muzzle = this.camera.getWorldPosition(new V3());
      var dir = this.camera.getWorldDirection(new V3());
      geo.position.copy(muzzle).add(dir.clone().multiplyScalar(0.6));
      geo.position.y -= 0.12;
      this.scene.add(geo);
      var vel = dir.clone().multiplyScalar(19).add(new V3(0, 3.4, 0));
      this.grenades.push({ mesh: geo, pos: geo.position.clone(), vel: vel, fuse: 2.3, spin: new V3(Math.random() * 8, Math.random() * 8, 0) });
      Sound.click();
      void player; void game;
    },

    update: function (dt, game, player) {
      if (this.cooldown > 0) this.cooldown -= dt;
      if (this.reloading > 0) {
        this.reloading -= dt;
        if (this.reloading <= 0.001) {
          this.reloading = 0;
          this.finishReload();
        }
      }
      // view model kick + sway
      this.kick += this.kickVel * dt;
      this.kickVel -= this.kick * 90 * dt;
      this.kick *= Math.pow(0.0001, dt);
      this.kickVel *= Math.pow(0.02, dt);

      var moving = player && player.isMoving ? 1 : 0;
      this.bobT += dt * (moving ? (player.sprinting ? 11 : 7.5) : 2.2);
      var bobX = Math.sin(this.bobT) * 0.006 * (moving ? 1.7 : 0.4);
      var bobY = Math.abs(Math.cos(this.bobT)) * 0.006 * (moving ? 1.7 : 0.35);
      var reloadDip = this.reloading > 0 ? Math.sin(Math.min(1, (1 - this.reloading / Math.max(0.001, this.reloadTotal))) * Math.PI) * 0.16 : 0;
      this.group.position.set(0, -reloadDip, 0);
      var model = this.models[this.current];
      if (model) {
        model.position.set(0.2 + bobX, -0.225 + bobY - reloadDip * 0.6, -0.74 + this.kick * 0.06);
        model.rotation.set(0.03 + this.kick * 0.14, 0.12 + bobX * 0.5, reloadDip * 1.2 + this.kick * 0.03);
      }

      // rockets
      for (var i = this.projectiles.length - 1; i >= 0; i--) {
        var pr = this.projectiles[i];
        pr.life -= dt;
        var stepVec = pr.dir.clone().multiplyScalar(pr.speed * dt);
        pr.pos.add(stepVec);
        pr.mesh.position.copy(pr.pos);
        pr.trailT -= dt;
        if (pr.trailT <= 0) {
          pr.trailT = 0.012;
          FX.smoke(pr.pos, 1, 0.55, true);
          FX.sparks(pr.pos, pr.dir.clone().negate(), 1, 0xffa040, 2);
        }
        var hit = this.rocketHit(game, pr);
        if (hit || pr.life <= 0 || pr.pos.y < 0.05) {
          var pos = hit ? hit.point : pr.pos.clone();
          if (pos.y < 0.1) pos.y = 0.1;
          game.explode(pos, pr.explodeRadius, pr.explodeDamage, 'rocket');
          this.scene.remove(pr.mesh);
          this.projectiles.splice(i, 1);
        }
      }

      // grenades
      for (var g = this.grenades.length - 1; g >= 0; g--) {
        var gr = this.grenades[g];
        gr.fuse -= dt;
        gr.vel.y -= 16 * dt;
        gr.pos.addScaledVector(gr.vel, dt);
        if (gr.pos.y < 0.12) {
          gr.pos.y = 0.12;
          gr.vel.y *= -0.42;
          gr.vel.x *= 0.7; gr.vel.z *= 0.7;
        }
        // bounce off world boxes roughly
        var cols = game.world.colliders;
        for (var c = 0; c < cols.length; c++) {
          var col = cols[c];
          if (!col.solid) continue;
          if (gr.pos.x > col.min.x - 0.1 && gr.pos.x < col.max.x + 0.1 &&
              gr.pos.z > col.min.z - 0.1 && gr.pos.z < col.max.z + 0.1 &&
              gr.pos.y < col.max.y) {
            gr.vel.x *= -0.4; gr.vel.z *= -0.4;
            gr.pos.addScaledVector(gr.vel, dt * 2);
          }
        }
        gr.mesh.position.copy(gr.pos);
        gr.mesh.rotation.x += gr.spin.x * dt;
        gr.mesh.rotation.y += gr.spin.y * dt;
        if (gr.fuse <= 0) {
          game.explode(gr.pos.clone(), 6.4, 130, 'grenade');
          this.scene.remove(gr.mesh);
          this.grenades.splice(g, 1);
        }
      }
    },

    rocketHit: function (game, pr) {
      // zombies
      for (var i = 0; i < game.zombies.list.length; i++) {
        var z = game.zombies.list[i];
        if (!z.active || z.dead) continue;
        var c = game.zombies.bodyWorld(z);
        if (c.distanceTo(pr.pos) < 0.55 + 0.4 * z.scale) {
          return { point: pr.pos.clone(), zombie: z };
        }
      }
      // props
      for (var p = 0; p < Props.list.length; p++) {
        var prop = Props.list[p];
        if (!prop.alive) continue;
        if (prop.aabb.containsPoint(pr.pos)) return { point: pr.pos.clone(), prop: prop };
      }
      // world
      var cols = game.world.colliders;
      for (var c2 = 0; c2 < cols.length; c2++) {
        var col = cols[c2];
        if (!col.solid) continue;
        if (pr.pos.x > col.min.x && pr.pos.x < col.max.x && pr.pos.z > col.min.z && pr.pos.z < col.max.z && pr.pos.y < col.max.y) {
          return { point: pr.pos.clone(), world: true };
        }
      }
      return null;
    },

    resupply: function () {
      this.ammo.rifle.reserve = 210;
      this.ammo.shotgun.reserve = 42;
      this.ammo.rocket.reserve = Math.max(2, this.ammo.rocket.reserve + 3);
      this.ammo.grenade.mag = Math.min(4, this.ammo.grenade.mag + 1);
      this.ammo.rifle.mag = Math.max(this.ammo.rifle.mag, 30);
    },

    stateForHud: function () {
      var d = DEFS[this.current];
      var a = this.ammoOf();
      return {
        weapon: this.current,
        name: I18N.t(d.nameKey),
        mag: a.mag,
        reserve: a.reserve,
        reloading: this.reloading > 0,
        reloadPct: this.reloading > 0 ? 1 - this.reloading / Math.max(0.001, this.reloadTotal) : 1,
        empty: a.mag <= 0,
        low: a.mag > 0 && a.mag <= Math.ceil(d.mag * 0.25)
      };
    }
  };

  window.Weapons = Weapons;
  window.WEAPON_DEFS = DEFS;
})(window);
