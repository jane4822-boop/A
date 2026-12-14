/* ASHFALL — zombie horde: pooled instanced bodies, 3 archetypes, chase/attack AI, gore. */
(function (window) {
  'use strict';
  var THREE = window.THREE;
  var V3 = THREE.Vector3;

  var TYPES = {
    walker: {
      hp: 100, speed: 1.35, damage: 12, attackInterval: 1.35, windup: 0.45,
      detect: 28, stagger: 0.25, score: 100, scale: 1.0, color: 0x6f6a55, headColor: 0x8c8270,
      radius: 0.42, gib: 0x6c2118
    },
    runner: {
      hp: 65, speed: 4.6, damage: 8, attackInterval: 0.8, windup: 0.22,
      detect: 38, stagger: 0.18, score: 150, scale: 0.92, color: 0x7d6d58, headColor: 0x998d76,
      radius: 0.38, gib: 0x7a1f16
    },
    tank: {
      hp: 450, speed: 1.1, damage: 30, attackInterval: 2.2, windup: 0.85,
      detect: 32, stagger: 0.08, score: 500, scale: 1.55, color: 0x555a4f, headColor: 0x76705f,
      radius: 0.72, gib: 0x5c1a14, exploder: true
    }
  };

  function Zombies(scene, world, quality) {
    this.scene = scene;
    this.world = world;
    this.quality = quality;
    this.max = quality === 'high' ? 30 : 18;
    this.list = [];
    this.group = new THREE.Group();
    scene.add(this.group);

    var verticalSeg = 3;

    var matBody = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03, emissive: 0x080907, emissiveIntensity: 1.0 });
    var matHead = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.03, emissive: 0x0d0b08, emissiveIntensity: 1.0 });
    var matLimb = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });

    var torsoGeo = new THREE.BoxGeometry(0.6, 0.86, 0.34);
    var headGeo = new THREE.BoxGeometry(0.32, 0.36, 0.32);
    var armGeo = new THREE.BoxGeometry(0.155, 0.64, 0.17); armGeo.translate(0, -0.32, 0);
    var legGeo = new THREE.BoxGeometry(0.2, 0.82, 0.22); legGeo.translate(0, -0.41, 0);

    this.torso = new THREE.InstancedMesh(torsoGeo, matBody, this.max);
    this.head = new THREE.InstancedMesh(headGeo, matHead, this.max);
    this.arms = new THREE.InstancedMesh(armGeo, matLimb, this.max * 2);
    this.legs = new THREE.InstancedMesh(legGeo, matLimb, this.max * 2);
    [this.torso, this.head, this.arms, this.legs].forEach(function (m) {
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      m.count = m.instanceMatrix.count;
    });
    this.group.add(this.torso); this.group.add(this.head); this.group.add(this.arms); this.group.add(this.legs);
    void verticalSeg;

    // eye glow (additive quads) so hordes read in the dark
    var eyeGeo = new THREE.PlaneGeometry(0.055, 0.055);
    var eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb060, toneMapped: false, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    this.eyes = new THREE.InstancedMesh(eyeGeo, eyeMat, this.max * 2);
    this.eyes.frustumCulled = false;
    this.group.add(this.eyes);

    this._m = new THREE.Matrix4();
    this._m2 = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new V3();
    this._v2 = new V3();
    this._s = new V3(1, 1, 1);
    this._color = new THREE.Color();
    this._hidden = new THREE.Matrix4().compose(new V3(0, -9999, 0), new THREE.Quaternion(), new V3(0.0001, 0.0001, 0.0001));

    this.reset();
  }

  Zombies.prototype.reset = function () {
    this.list.length = 0;
    for (var i = 0; i < this.max; i++) {
      this.list.push({
        active: false, type: 'walker', pos: new V3(), vel: new V3(), yaw: 0, targetYaw: 0,
        hp: 1, maxHp: 1, state: 'idle', stateT: 0, cooldown: 0, stagger: 0, phase: Math.random() * 6.28,
        speed: 1, scale: 1, dead: false, deadT: 0, headless: false, hitFlash: 0, growl: Math.random() * 6,
        attackDone: false, agro: false, spawnT: 0
      });
    }
    this.hideAll();
    this.alive = 0;
  };

  Zombies.prototype.hideAll = function () {
    var zero = new V3(0, -9999, 0);
    for (var i = 0; i < this.torso.instanceMatrix.count; i++) {
      this._m.compose(zero, this._q.identity(), new V3(0.0001, 0.0001, 0.0001));
      this.torso.setMatrixAt(i, this._m);
      this.head.setMatrixAt(i, this._m);
    }
    for (var j = 0; j < this.arms.instanceMatrix.count; j++) {
      this._m.compose(zero, this._q.identity(), new V3(0.0001, 0.0001, 0.0001));
      this.arms.setMatrixAt(j, this._m);
      this.legs.setMatrixAt(j, this._m);
    }
    for (var k = 0; k < this.eyes.instanceMatrix.count; k++) {
      this.eyes.setMatrixAt(k, this._m);
    }
    this.torso.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.arms.instanceMatrix.needsUpdate = true;
    this.legs.instanceMatrix.needsUpdate = true;
    this.eyes.instanceMatrix.needsUpdate = true;
  };

  Zombies.prototype.spawn = function (type, pos) {
    var slot = null;
    for (var i = 0; i < this.list.length; i++) {
      if (!this.list[i].active) { slot = this.list[i]; slot.index = i; break; }
    }
    if (!slot) return null;
    var def = TYPES[type] || TYPES.walker;
    slot.active = true;
    slot.type = type;
    slot.pos.copy(pos);
    slot.vel.set(0, 0, 0);
    slot.yaw = Math.atan2(-pos.x, -pos.z);
    slot.targetYaw = slot.yaw;
    slot.hp = slot.maxHp = def.hp * (1 + Math.min(0.5, (this.alive || 0) * 0.01));
    slot.state = 'chase';
    slot.stateT = 0;
    slot.cooldown = 0.3 + Math.random() * 0.5;
    slot.stagger = 0;
    slot.dead = false;
    slot.deadT = 0;
    slot.headless = false;
    slot.hitFlash = 0;
    slot.attackDone = false;
    slot.agro = false;
    slot.spawnT = 0;
    slot.scale = def.scale * (0.94 + Math.random() * 0.12);
    slot.speed = def.speed * (0.9 + Math.random() * 0.2);
    slot.def = def;
    slot.phase = Math.random() * 6.28;
    this.alive = (this.alive || 0) + 1;

    var c = new THREE.Color(def.color);
    c.offsetHSL((Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08);
    this.torso.setColorAt(slot.index, c);
    this.arms.setColorAt(slot.index * 2, c);
    this.arms.setColorAt(slot.index * 2 + 1, c);
    this.legs.setColorAt(slot.index * 2, c);
    this.legs.setColorAt(slot.index * 2 + 1, c);
    var hc = new THREE.Color(def.headColor);
    hc.offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
    this.head.setColorAt(slot.index, hc);
    if (this.torso.instanceColor) this.torso.instanceColor.needsUpdate = true;
    if (this.head.instanceColor) this.head.instanceColor.needsUpdate = true;
    if (this.arms.instanceColor) this.arms.instanceColor.needsUpdate = true;
    if (this.legs.instanceColor) this.legs.instanceColor.needsUpdate = true;
    return slot;
  };

  Zombies.prototype.headWorld = function (z) {
    return new V3(z.pos.x, z.pos.y + 1.62 * z.scale, z.pos.z);
  };
  Zombies.prototype.bodyWorld = function (z) {
    return new V3(z.pos.x, z.pos.y + 1.02 * z.scale, z.pos.z);
  };

  /* ---- hit test ---- */
  Zombies.prototype.raycast = function (ray, maxDist) {
    var best = null;
    var bestT = maxDist || 220;
    for (var i = 0; i < this.list.length; i++) {
      var z = this.list[i];
      if (!z.active || z.dead) continue;
      var hr = 0.235 * z.scale;
      var hc = this.headWorld(z);
      var hitH = ray.intersectSphere(new THREE.Sphere(hc, hr), new V3());
      if (hitH) {
        var tH = hitH.distanceTo(ray.origin);
        if (tH < bestT) { bestT = tH; best = { zombie: z, point: hitH.clone(), head: true, distance: tH }; }
      }
      var bc = this.bodyWorld(z);
      var br = 0.44 * z.scale;
      var hitB = ray.intersectSphere(new THREE.Sphere(bc, br), new V3());
      if (hitB) {
        var tB = hitB.distanceTo(ray.origin);
        if (tB < bestT) { bestT = tB; best = { zombie: z, point: hitB.clone(), head: false, distance: tB }; }
      }
    }
    return best;
  };

  Zombies.prototype.damage = function (z, amount, head, point, dir, game) {
    if (!z.active || z.dead) return null;
    var def = z.def;
    var dmg = amount * (head ? 2.0 : 1.0);
    z.hp -= dmg;
    z.hitFlash = 0.1;
    z.stagger = Math.max(z.stagger, def.stagger * (head ? 1.6 : 1));
    if (z.state !== 'attack') z.state = 'chase';
    var killed = z.hp <= 0;
    FX.blood(point, dir, head ? 16 : 9);
    if (killed) {
      this.kill(z, head, point, dir, game);
    }
    return { killed: killed, damage: Math.round(dmg), head: head };
  };

  Zombies.prototype.kill = function (z, head, point, dir, game) {
    z.dead = true;
    z.deadT = 0;
    z.state = 'dead';
    z.headless = !!head;
    this.alive = Math.max(0, (this.alive || 1) - 1);
    var def = z.def;
    if (head) {
      var hp = this.headWorld(z);
      FX.debrisBurst(hp, 6, { power: 6, sizeMin: 0.08, sizeMax: 0.18, color: def.gib, up: 0.9 });
      FX.blood(hp, dir, 22);
      Sound.flesh(0);
    }
    FX.blood(point || this.bodyWorld(z), dir, 10);
    if (def.exploder && game) {
      var self = this;
      var p = this.bodyWorld(z);
      setTimeout(function () {
        if (game.state === 'playing' || game.state === 'intermission') {
          game.explode(p, 4.6, 90, 'exploder');
        }
      }, 180);
    }
    if (game) game.onZombieKilled(z, head);
  };

  /* ---- AI ---- */
  Zombies.prototype.update = function (dt, playerPos, player, game) {
    var self = this;
    var list = this.list;
    var aliveNow = 0;
    for (var i = 0; i < list.length; i++) {
      var z = list[i];
      if (!z.active) continue;
      var def = z.def;
      if (z.dead) {
        aliveNow++;
        z.deadT += dt;
        this.poseDead(z, dt);
        if (z.deadT > 3.4) {
          z.active = false;
          this.hideSlot(z.index);
        }
        continue;
      }
      aliveNow++;
      // timers
      if (z.hitFlash > 0) z.hitFlash -= dt;
      if (z.cooldown > 0) z.cooldown -= dt;
      if (z.stagger > 0) {
        z.stagger -= dt;
        this.poseZombie(z, dt, true);
        continue;
      }

      var toPlayer = this._v.subVectors(playerPos, z.pos);
      toPlayer.y = 0;
      var dist = toPlayer.length();
      var dir = toPlayer.clone().normalize();

      if (z.state === 'attack') {
        z.stateT += dt;
        // face the player through the windup
        z.targetYaw = Math.atan2(dir.x, dir.z);
        if (z.stateT >= def.windup && !z.attackDone) {
          z.attackDone = true;
          if (dist < 1.9 * z.scale && player.alive) {
            game.damagePlayer(def.damage, z);
            Sound.flesh(0);
          }
          z.stateT = 0;
          z.cooldown = def.attackInterval;
          z.state = 'chase';
        }
      } else {
        if (dist < 1.55 * z.scale + 0.55 && z.cooldown <= 0 && player.alive) {
          z.state = 'attack';
          z.stateT = 0;
          z.attackDone = false;
          if (def.exploder) Sound.growl(0, 0.6);
        } else {
          z.state = 'chase';
        }
      }

      if (z.state === 'chase') {
        var speed = z.speed;
        if (z.type === 'runner') {
          // weave
          var weave = Math.sin(performance.now() * 0.0022 + z.phase) * 0.45;
          var ang = Math.atan2(dir.x, dir.z) + weave;
          dir.set(Math.sin(ang), 0, Math.cos(ang));
        }
        if (dist > 1.1 * z.scale) {
          var step = speed * dt;
          var nx = z.pos.x + dir.x * step;
          var nz = z.pos.z + dir.z * step;
          // obstacle probe: try to slide around solid colliders
          if (this.blocked(nx, nz, def.radius * z.scale)) {
            var alt = this.findFree(z, dir, def.radius * z.scale, step);
            if (alt) { nx = alt.x; nz = alt.z; }
            else { nx = z.pos.x; nz = z.pos.z; }
          }
          z.pos.x = nx; z.pos.z = nz;
        }
        z.targetYaw = Math.atan2(dir.x, dir.z);
      }

      // separation from other zombies
      for (var j = 0; j < list.length; j++) {
        if (j === i) continue;
        var o = list[j];
        if (!o.active || o.dead) continue;
        var dx = z.pos.x - o.pos.x, dz = z.pos.z - o.pos.z;
        var d2 = dx * dx + dz * dz;
        var minD = (def.radius + o.def.radius) * 0.92;
        if (d2 > 0.0001 && d2 < minD * minD) {
          var d = Math.sqrt(d2);
          var push = (minD - d) / d * 0.5;
          z.pos.x += dx * push; z.pos.z += dz * push;
        }
      }

      // keep inside the arena
      z.pos.x = Math.max(-28, Math.min(28, z.pos.x));
      z.pos.z = Math.max(-61, Math.min(61, z.pos.z));
      this.resolveWorld(z, def.radius * z.scale);

      // turn smoothly
      var dy = z.targetYaw - z.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      z.yaw += dy * Math.min(1, dt * 7);

      // occasional growl
      z.growl -= dt;
      if (z.growl <= 0) {
        z.growl = 6 + Math.random() * 10;
        if (dist < 34 && Math.random() < 0.55) {
          var pan = Math.max(-1, Math.min(1, ((z.pos.x - playerPos.x) * 0.06)));
          Sound.growl(pan, z.type === 'tank' ? 0.55 : (z.type === 'runner' ? 1.4 : 0.95));
        }
      }

      this.poseZombie(z, dt, false);
    }
    this.alive = aliveNow;
    void self;
    this.flush();
  };

  Zombies.prototype.findFree = function (z, dir, radius, step) {
    var angles = [0.5, -0.5, 1.0, -1.0, 1.6, -1.6];
    for (var i = 0; i < angles.length; i++) {
      var a = Math.atan2(dir.x, dir.z) + angles[i];
      var nx = z.pos.x + Math.sin(a) * step;
      var nz = z.pos.z + Math.cos(a) * step;
      if (!this.blocked(nx, nz, radius)) return { x: nx, z: nz };
    }
    return null;
  };

  Zombies.prototype.blocked = function (x, z, radius) {
    var cols = this.world.colliders;
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      if (!c.solid) continue;
      if (x + radius > c.min.x && x - radius < c.max.x && z + radius > c.min.z && z - radius < c.max.z) {
        if (c.max.y < 0.6) continue; // low curbs/sidewalks are walkable
        return true;
      }
    }
    return false;
  };

  Zombies.prototype.resolveWorld = function (z, radius) {
    var cols = this.world.colliders;
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      if (!c.solid) continue;
      if (c.max.y < 0.65) continue;
      var minX = c.min.x - radius, maxX = c.max.x + radius;
      var minZ = c.min.z - radius, maxZ = c.max.z + radius;
      if (z.pos.x > minX && z.pos.x < maxX && z.pos.z > minZ && z.pos.z < maxZ) {
        var dLeft = z.pos.x - minX, dRight = maxX - z.pos.x;
        var dBack = z.pos.z - minZ, dFront = maxZ - z.pos.z;
        var m = Math.min(dLeft, dRight, dBack, dFront);
        if (m === dLeft) z.pos.x = minX;
        else if (m === dRight) z.pos.x = maxX;
        else if (m === dBack) z.pos.z = minZ;
        else z.pos.z = maxZ;
      }
    }
  };

  /* ---- posing ---- */
  var AXIS_Y = new THREE.Vector3(0, 1, 0);
  var AXIS_X = new THREE.Vector3(1, 0, 0);
  var AXIS_Z = new THREE.Vector3(0, 0, 1);

  Zombies.prototype.poseZombie = function (z, dt, staggered) {
    var s = z.scale;
    var idx = z.index;
    z.phase += dt * (z.state === 'attack' ? 3.2 : (z.type === 'runner' ? 13 : 6.4));

    var bob = Math.sin(z.phase * 2) * 0.025 * s;
    var sway = Math.sin(z.phase) * 0.06;
    var leanFwd = z.type === 'runner' ? 0.3 : (z.state === 'attack' ? 0.16 : 0.1);
    if (staggered) { leanFwd = -0.3; bob = 0; }

    var yaw = z.yaw;
    var qYaw = this._q2.setFromAxisAngle(AXIS_Y, yaw);
    var baseY = z.pos.y;

    // torso: yaw * (lean forward + sway)
    this._q.setFromAxisAngle(AXIS_X, leanFwd).premultiply(qYaw);
    this._v.set(z.pos.x, baseY + 1.06 * s + bob, z.pos.z);
    this._s.set(s, s, s);
    this._m.compose(this._v, this._q, this._s);
    this.torso.setMatrixAt(idx, this._m);

    // head: yaw * (tilt + small roll)
    var headTilt = staggered ? 0.55 : (z.state === 'attack' ? -0.2 : 0.08 + Math.sin(z.phase * 2) * 0.04);
    var qHead = new THREE.Quaternion().setFromAxisAngle(AXIS_X, headTilt);
    qHead.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, Math.sin(z.phase * 0.7) * 0.12));
    qHead.premultiply(qYaw);
    var headY = baseY + 1.62 * s + bob;
    this._v.set(z.pos.x + Math.sin(yaw) * 0.03 * s, headY, z.pos.z + Math.cos(yaw) * 0.03 * s);
    this._m.compose(this._v, qHead, this._s);
    this.head.setMatrixAt(idx, z.headless ? this._hidden : this._m);

    // eyes glow on the face
    var rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    var fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    var qEye = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, yaw);
    for (var side = 0; side < 2; side++) {
      var sg = side === 0 ? -1 : 1;
      var ex = this._v.x + rightX * sg * 0.075 * s + fwdX * 0.168 * s;
      var ez = z.pos.z + rightZ * sg * 0.075 * s + fwdZ * 0.168 * s;
      var ey = headY + 0.035 * s;
      this._v2.set(ex, ey, ez);
      this._m2.compose(this._v2, qEye, this._s);
      this.eyes.setMatrixAt(idx * 2 + side, z.headless ? this._hidden : this._m2);
    }

    // arms: reach forward (local X rotation), swing in opposition
    var armSwing = Math.sin(z.phase) * 0.4;
    var reach = z.state === 'attack' ? -2.0 : -1.15;
    if (staggered) reach = 0.3;
    for (var a = 0; a < 2; a++) {
      var sign = a === 0 ? -1 : 1;
      var qArm = new THREE.Quaternion().setFromAxisAngle(AXIS_X, reach + (a === 0 ? armSwing : -armSwing) * 0.5);
      qArm.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, sign * (z.state === 'attack' ? 0.22 : 0.12)));
      qArm.premultiply(qYaw);
      var shX = z.pos.x + rightX * sign * 0.32 * s;
      var shZ = z.pos.z + rightZ * sign * 0.32 * s;
      this._v.set(shX, baseY + 1.42 * s + bob, shZ);
      this._m.compose(this._v, qArm, this._s);
      this.arms.setMatrixAt(idx * 2 + a, this._m);
    }

    // legs: alternating stride
    var stride = Math.sin(z.phase) * (z.type === 'runner' ? 0.8 : 0.52);
    for (var l = 0; l < 2; l++) {
      var sl = l === 0 ? 1 : -1;
      var qLeg = new THREE.Quaternion().setFromAxisAngle(AXIS_X, stride * sl);
      qLeg.premultiply(qYaw);
      var hipX = z.pos.x + rightX * sl * 0.135 * s;
      var hipZ = z.pos.z + rightZ * sl * 0.135 * s;
      this._v.set(hipX, baseY + 0.88 * s + bob * 0.4, hipZ);
      this._m.compose(this._v, qLeg, this._s);
      this.legs.setMatrixAt(idx * 2 + l, this._m);
    }
  };

  Zombies.prototype.poseDead = function (z, dt) {
    var s = z.scale;
    var idx = z.index;
    var t = Math.min(1, z.deadT / 0.55);
    var fall = t * 1.45;
    var fade = z.deadT > 2.5 ? Math.max(0.001, 1 - (z.deadT - 2.5) / 0.9) : 1;
    var yaw = z.yaw;
    var qYaw = this._q2.setFromAxisAngle(AXIS_Y, yaw);
    var rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    var fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);

    // torso lies on its back, drifting a little forward as it settles
    this._q.setFromAxisAngle(AXIS_X, -fall).premultiply(qYaw);
    this._v.set(
      z.pos.x + fwdX * 0.15 * s,
      z.pos.y + (0.30 + (1 - t) * 0.72) * s,
      z.pos.z + fwdZ * 0.15 * s
    );
    this._s.set(s * fade, s, s);
    this._m.compose(this._v, this._q, this._s);
    this.torso.setMatrixAt(idx, this._m);

    // head thrown back
    var qHead = new THREE.Quaternion().setFromAxisAngle(AXIS_X, -fall + 0.5);
    qHead.premultiply(qYaw);
    this._v.set(
      z.pos.x + fwdX * 0.62 * s,
      z.pos.y + (0.24 + (1 - t) * 0.9) * s,
      z.pos.z + fwdZ * 0.62 * s
    );
    this._m.compose(this._v, qHead, this._s);
    this.head.setMatrixAt(idx, z.headless ? this._hidden : this._m);

    // limbs splayed
    for (var i = 0; i < 4; i++) {
      var sg = (i % 2 === 0) ? -1 : 1;
      var isArm = i < 2;
      var qLimb = new THREE.Quaternion().setFromAxisAngle(AXIS_X, -fall + (isArm ? 1.1 : 0.25) * (i % 2 ? 1 : -1));
      qLimb.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, sg * (isArm ? 0.7 : 0.22)));
      qLimb.premultiply(qYaw);
      var sideOff = (isArm ? 0.34 : 0.15) * s * sg;
      this._v.set(
        z.pos.x + rightX * sideOff + fwdX * (isArm ? 0.3 : 0.05) * s,
        z.pos.y + (0.14 + (1 - t) * 0.5) * s,
        z.pos.z + rightZ * sideOff + fwdZ * (isArm ? 0.3 : 0.05) * s
      );
      this._m.compose(this._v, qLimb, this._s);
      if (isArm) this.arms.setMatrixAt(idx * 2 + (i), this._m);
      else this.legs.setMatrixAt(idx * 2 + (i - 2), this._m);
    }
    for (var e = 0; e < 2; e++) this.eyes.setMatrixAt(idx * 2 + e, this._hidden);
  };

  Zombies.prototype.flush = function () {
    this.torso.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.arms.instanceMatrix.needsUpdate = true;
    this.legs.instanceMatrix.needsUpdate = true;
    this.eyes.instanceMatrix.needsUpdate = true;
  };

  Zombies.prototype.hideSlot = function (idx) {
    this._m.compose(new V3(0, -9999, 0), this._q.identity(), new V3(0.0001, 0.0001, 0.0001));
    this.torso.setMatrixAt(idx, this._m);
    this.head.setMatrixAt(idx, this._m);
    this.arms.setMatrixAt(idx * 2, this._m);
    this.arms.setMatrixAt(idx * 2 + 1, this._m);
    this.legs.setMatrixAt(idx * 2, this._m);
    this.legs.setMatrixAt(idx * 2 + 1, this._m);
    this.eyes.setMatrixAt(idx * 2, this._m);
    this.eyes.setMatrixAt(idx * 2 + 1, this._m);
  };

  Zombies.prototype.damageArea = function (pos, radius, damage, game) {
    var count = 0;
    for (var i = 0; i < this.list.length; i++) {
      var z = this.list[i];
      if (!z.active || z.dead) continue;
      var d = this.bodyWorld(z).distanceTo(pos);
      if (d < radius) {
        var falloff = 1 - Math.pow(d / radius, 1.6);
        var dir = new V3().subVectors(this.bodyWorld(z), pos).normalize();
        this.damage(z, damage * Math.max(0.15, falloff), false, this.bodyWorld(z), dir, game);
        count++;
      }
    }
    return count;
  };

  Zombies.prototype.countAlive = function () {
    var n = 0;
    for (var i = 0; i < this.list.length; i++) if (this.list[i].active && !this.list[i].dead) n++;
    return n;
  };

  Zombies.prototype.activeCount = function () {
    var n = 0;
    for (var i = 0; i < this.list.length; i++) if (this.list[i].active) n++;
    return n;
  };

  Zombies.prototype.clear = function () {
    for (var i = 0; i < this.list.length; i++) {
      this.list[i].active = false;
      this.list[i].dead = true;
    }
    this.hideAll();
    this.alive = 0;
  };

  Zombies.TYPES = TYPES;
  window.Zombies = Zombies;
})(window);
