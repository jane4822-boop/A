/* ASHFALL — first-person controller: keyboard/mouse + landscape multi-touch, recoil, trauma shake. */
(function (window) {
  'use strict';
  var THREE = window.THREE;
  var V3 = THREE.Vector3;

  var Player = {
    camera: null,
    pos: new V3(0, 1.7, 44),
    yaw: Math.PI,
    pitch: 0,
    vel: new V3(),
    health: 100,
    maxHealth: 100,
    alive: true,
    eyeHeight: 1.68,
    radius: 0.42,
    sprinting: false,
    isMoving: false,
    zoom: 0,
    zoomTarget: 0,
    fovBase: 76,
    fovSprint: 82,
    fovAim: 40,
    recoilPitch: 0,
    recoilYaw: 0,
    trauma: 0,
    shakeTime: 0,
    hurtTimer: 0,
    invuln: 0,
    bobT: 0,
    rollT: 0,
    rollCd: 0,
    rollDir: new V3(),
    world: null,
    sensitivity: 1,
    keys: {},
    mouseDown: false,
    lookDX: 0, lookDY: 0,
    touch: { moveId: null, lookId: null, fireId: null, moveOrigin: { x: 0, y: 0 }, moveVec: { x: 0, y: 0 }, firing: false, aiming: false },
    isMobile: false,
    pointerLocked: false,
    _listeners: [],
    _tmp: new V3(),

    init: function (camera, world, dom, opts) {
      this.camera = camera;
      this.world = world;
      this.dom = dom;
      this.isMobile = !!(opts && opts.mobile);
      this.sensitivity = (opts && opts.sensitivity) || 1;
      this.pos.set(0, this.eyeHeight, 26);
      this.yaw = 0.02;
      this.pitch = -0.02;
      this.health = this.maxHealth;
      this.alive = true;
      this.vel.set(0, 0, 0);
      this.bindEvents();
      this.applyCamera(0);
      return this;
    },

    on: function (target, type, fn, opts) {
      target.addEventListener(type, fn, opts || false);
      this._listeners.push([target, type, fn, opts || false]);
    },

    unbind: function () {
      for (var i = 0; i < this._listeners.length; i++) {
        var l = this._listeners[i];
        l[0].removeEventListener(l[1], l[2], l[3]);
      }
      this._listeners.length = 0;
    },

    bindEvents: function () {
      var self = this;

      this.on(window, 'keydown', function (e) {
        if (e.repeat) { return; }
        self.keys[e.code] = true;
        if (e.code === 'Space' && self.alive) { self.dodge(); e.preventDefault(); }
        if (e.code === 'KeyR') { if (window.Game) window.Game.requestReload(); }
        if (e.code === 'KeyG') { if (window.Game) window.Game.throwGrenade(); }
        if (e.code === 'Digit1') { if (window.Game) window.Game.selectWeapon('rifle'); }
        if (e.code === 'Digit2') { if (window.Game) window.Game.selectWeapon('shotgun'); }
        if (e.code === 'Digit3') { if (window.Game) window.Game.selectWeapon('rocket'); }
        if (e.code === 'Digit4') { if (window.Game) window.Game.selectWeapon('grenade'); }
        if (e.code === 'Escape') { if (window.Game) window.Game.togglePause(); }
      });
      this.on(window, 'keyup', function (e) { self.keys[e.code] = false; });
      this.on(window, 'blur', function () { self.resetInput(); });

      if (document.addEventListener) {
        this.on(document, 'visibilitychange', function () {
          if (document.hidden) self.resetInput();
        });
      }

      // pointer lock look
      this.on(document, 'pointerlockchange', function () {
        self.pointerLocked = (document.pointerLockElement === self.dom);
        if (window.Game) window.Game.onPointerLock(self.pointerLocked);
      });
      this.on(document, 'mousemove', function (e) {
        if (document.pointerLockElement !== self.dom) return;
        var s = 0.0022 * self.sensitivity * (self.zoom > 0.5 ? 0.55 : 1);
        self.yaw -= e.movementX * s;
        self.pitch -= e.movementY * s;
        self.pitch = Math.max(-1.35, Math.min(1.35, self.pitch));
      });
      this.on(this.dom, 'mousedown', function (e) {
        if (e.button === 0) {
          self.mouseDown = true;
          if (window.Sound) Sound.resume();
          if (window.Game) window.Game.onPrimaryDown();
        }
        if (e.button === 2) {
          self.zoomTarget = self.zoomTarget > 0.5 ? 0 : 1;
        }
      });
      this.on(window, 'mouseup', function (e) {
        if (e.button === 0) { self.mouseDown = false; }
      });
      this.on(this.dom, 'contextmenu', function (e) { e.preventDefault(); });
      this.on(this.dom, 'wheel', function (e) {
        e.preventDefault();
        self.zoomTarget = Math.max(0, Math.min(1, self.zoomTarget + (e.deltaY > 0 ? -0.34 : 0.34)));
        if (window.Game && window.Game.hud) window.Game.hud.pulseZoom(self.zoomTarget);
      }, { passive: false });

      // touch (mobile landscape): pointerId -> role, with a resilient fallback
      var touchRole = {};
      var applyLook = function (dx, dy) {
        var s = 0.0042 * self.sensitivity * (self.zoom > 0.5 ? 0.6 : 1);
        self.yaw -= dx * s;
        self.pitch -= dy * s;
        self.pitch = Math.max(-1.35, Math.min(1.35, self.pitch));
      };

      self.touchMode = ('ontouchstart' in window) ? 'touch' : 'pointer';
      var startTouch = function (e) {
        if (e.pointerType === 'mouse') return;
        if (self.touchMode === 'touch') return; // touch events drive movement instead
        if (window.Sound) Sound.resume();
        var el = e.target;
        if (el && el.closest && el.closest('[data-ui]')) return; // HUD buttons handle themselves
        var half = window.innerWidth * (self.isMobile ? 0.46 : 0.5);
        if (e.clientX < half && self.touch.moveId === null) {
          self.touch.moveId = e.pointerId;
          self.touch.moveOrigin.x = e.clientX;
          self.touch.moveOrigin.y = e.clientY;
          self.touch.moveVec.x = 0; self.touch.moveVec.y = 0;
          touchRole[e.pointerId] = 'move';
          if (window.Game && window.Game.hud) window.Game.hud.moveStick(0, 0);
        } else if (self.touch.lookId === null) {
          self.touch.lookId = e.pointerId;
          touchRole[e.pointerId] = 'look';
          self._lastLook = { x: e.clientX, y: e.clientY };
        }
      };

      var moveTouch = function (e) {
        if (e.pointerType === 'mouse') return;
        if (self.touchMode === 'touch') return;
        var role = touchRole[e.pointerId];
        // fallback: same physical touch can arrive with a different pointerId
        if (!role) {
          if (self.touch.moveId !== null && e.clientX < window.innerWidth * 0.5 && self.touch.lookId !== e.pointerId) {
            role = 'move';
            self.touch.moveId = e.pointerId;
            touchRole[e.pointerId] = 'move';
          } else if (self.touch.lookId !== null || e.clientX >= window.innerWidth * 0.5) {
            role = 'look';
            self.touch.lookId = e.pointerId;
            touchRole[e.pointerId] = 'look';
            self._lastLook = { x: e.clientX, y: e.clientY };
            return;
          }
        }
        if (role === 'move') {
          var dx = e.clientX - self.touch.moveOrigin.x;
          var dy = e.clientY - self.touch.moveOrigin.y;
          var maxR = 62;
          var len = Math.sqrt(dx * dx + dy * dy);
          if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
          self.touch.moveVec.x = dx / maxR;
          self.touch.moveVec.y = dy / maxR;
          if (window.Game && window.Game.hud) window.Game.hud.moveStick(dx, dy);
        } else if (role === 'look') {
          if (self._lastLook) {
            applyLook(e.clientX - self._lastLook.x, e.clientY - self._lastLook.y);
            self._lastLook.x = e.clientX; self._lastLook.y = e.clientY;
          }
        }
      };

      var endPointer = function (e) {
        if (e.pointerType === 'mouse') return;
        if (self.touchMode === 'touch') return;
        var role = touchRole[e.pointerId];
        delete touchRole[e.pointerId];
        if (role === 'move' || e.pointerId === self.touch.moveId) {
          self.touch.moveId = null;
          self.touch.moveVec.x = 0; self.touch.moveVec.y = 0;
          if (window.Game && window.Game.hud) window.Game.hud.moveStick(0, 0);
        } else if (role === 'look' || e.pointerId === self.touch.lookId) {
          self.touch.lookId = null;
          self._lastLook = null;
        }
      };


      // ---- direct touch events (identifier keyed) ----
      var tRoles = {};
      var moveTid = null, lookTid = null;
      var tOrigin = { x: 0, y: 0 }, lastLook = null;
      var tHalf = function () { return window.innerWidth * (self.isMobile ? 0.46 : 0.5); };

      var tStart = function (e) {
        if (window.Sound) Sound.resume();
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          var node = (document.elementFromPoint(t.clientX, t.clientY)) || e.target;
          if (node && node.closest && node.closest('[data-ui]')) continue;
          if (t.clientX < tHalf() && moveTid === null) {
            moveTid = t.identifier;
            tRoles[t.identifier] = 'move';
            tOrigin.x = t.clientX; tOrigin.y = t.clientY;
            self.touch.moveVec.x = 0; self.touch.moveVec.y = 0;
            if (window.Game && window.Game.hud) window.Game.hud.moveStick(0, 0);
          } else if (lookTid === null) {
            lookTid = t.identifier;
            tRoles[t.identifier] = 'look';
            lastLook = { x: t.clientX, y: t.clientY };
          }
        }
      };

      var tMove = function (e) {
        if (e.cancelable) e.preventDefault();
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          var role = tRoles[t.identifier];
          if (role === 'move' || (t.identifier === moveTid)) {
            var dx = t.clientX - tOrigin.x;
            var dy = t.clientY - tOrigin.y;
            var maxR = 62;
            var len = Math.sqrt(dx * dx + dy * dy);
            if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
            self.touch.moveVec.x = dx / maxR;
            self.touch.moveVec.y = dy / maxR;
            if (window.Game && window.Game.hud) window.Game.hud.moveStick(dx, dy);
          } else if (role === 'look' || (t.identifier === lookTid)) {
            if (lastLook) {
              applyLook(t.clientX - lastLook.x, t.clientY - lastLook.y);
              lastLook = { x: t.clientX, y: t.clientY };
            }
          }
        }
      };

      var tEnd = function (e) {
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          if (t.identifier === moveTid) {
            moveTid = null;
            self.touch.moveVec.x = 0; self.touch.moveVec.y = 0;
            if (window.Game && window.Game.hud) window.Game.hud.moveStick(0, 0);
          } else if (t.identifier === lookTid) {
            lookTid = null; lastLook = null;
          }
          delete tRoles[t.identifier];
        }
      };

      this.on(window, 'touchstart', tStart, { passive: false });
      this.on(window, 'touchmove', tMove, { passive: false });
      this.on(window, 'touchend', tEnd);
      this.on(window, 'touchcancel', tEnd);

      this.on(this.dom, 'pointerdown', startTouch, { passive: false });
      this.on(window, 'pointermove', moveTouch);
      this.on(window, 'pointerup', endPointer);
      this.on(window, 'pointercancel', endPointer);
      this.on(window, 'touchcancel', function () { self.resetInput(); });
    },

    resetInput: function () {
      this.keys = {};
      this.mouseDown = false;
      this.touch.moveId = null;
      this.touch.lookId = null;
      this.touch.fireId = null;
      this.touch.moveVec.x = 0; this.touch.moveVec.y = 0;
      this.touch.firing = false;
      this.touch.aiming = false;
      if (window.Game && window.Game.hud) window.Game.hud.moveStick(0, 0);
      if (window.Game && window.Game.onPrimaryUp) window.Game.onPrimaryUp();
    },

    setSensitivity: function (v) { this.sensitivity = v; },

    lookExternal: function (dx, dy, scale) {
      var s = 0.0042 * this.sensitivity * (this.zoom > 0.5 ? 0.6 : 1) * (scale || 1);
      this.yaw -= dx * s;
      this.pitch -= dy * s;
      this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch));
    },

    addRecoil: function (pitchAmount, shake) {
      this.recoilPitch += pitchAmount * 0.012;
      this.recoilYaw += (Math.random() - 0.5) * pitchAmount * 0.006;
      this.addTrauma(shake || 0.08);
    },

    addTrauma: function (amount) {
      this.trauma = Math.min(1, this.trauma + amount);
    },

    dodge: function () {
      if (this.rollCd > 0 || !this.alive) return;
      var fwd = new V3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      var right = new V3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      var dir = new V3();
      if (this.keys.KeyW) dir.add(fwd);
      if (this.keys.KeyS) dir.sub(fwd);
      if (this.keys.KeyD) dir.add(right);
      if (this.keys.KeyA) dir.sub(right);
      if (dir.lengthSq() < 0.01) dir.copy(fwd);
      dir.normalize();
      this.rollDir.copy(dir);
      this.rollT = 0.32;
      this.rollCd = 1.0;
      Sound.step(true);
    },

    damage: function (amount, source) {
      if (!this.alive || this.invuln > 0) return false;
      this.health -= amount;
      this.invuln = 0.32;
      this.hurtTimer = 0.55;
      this.addTrauma(0.4);
      Sound.hurt();
      if (this.health <= 0) {
        this.health = 0;
        this.alive = false;
        if (window.Game) window.Game.onPlayerDeath(source);
      }
      return true;
    },

    heal: function (amount) {
      this.health = Math.min(this.maxHealth, this.health + amount);
    },

    update: function (dt, game) {
      if (this.invuln > 0) this.invuln -= dt;
      if (this.hurtTimer > 0) this.hurtTimer -= dt;
      if (this.rollCd > 0) this.rollCd -= dt;

      // desired movement
      var fwd = new V3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      var right = new V3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      var wish = new V3();
      var k = this.keys;
      if (k.KeyW || k.ArrowUp) wish.add(fwd);
      if (k.KeyS || k.ArrowDown) wish.sub(fwd);
      if (k.KeyD || k.ArrowRight) wish.add(right);
      if (k.KeyA || k.ArrowLeft) wish.sub(right);

      if (this.touch.moveVec.x || this.touch.moveVec.y) {
        wish.addScaledVector(right, this.touch.moveVec.x);
        wish.addScaledVector(fwd, -this.touch.moveVec.y);
      }

      this.sprinting = !!(k.ShiftLeft || k.ShiftRight) && wish.lengthSq() > 0.01;
      var wishLen = wish.length();
      if (wishLen > 1) wish.normalize();
      this.isMoving = wishLen > 0.05;

      var speed = this.sprinting ? 7.0 : 4.5;
      if (this.zoom > 0.4) speed *= 0.62;
      var accel = this.isMoving ? 34 : 22;
      var target = wish.clone().multiplyScalar(speed);
      this.vel.x += (target.x - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (target.z - this.vel.z) * Math.min(1, accel * dt);

      if (this.rollT > 0) {
        this.rollT -= dt;
        this.vel.x += this.rollDir.x * 42 * dt;
        this.vel.z += this.rollDir.z * 42 * dt;
      }

      var nx = this.pos.x + this.vel.x * dt;
      var nz = this.pos.z + this.vel.z * dt;
      var allowed = this.collide(nx, nz);
      this.pos.x = allowed.x;
      this.pos.z = allowed.z;

      // footsteps
      if (this.isMoving) {
        this.bobT += dt * (this.sprinting ? 12 : 8);
        if (Math.sin(this.bobT) > 0.96) Sound.step(this.sprinting);
      }

      // recoil recovery
      this.recoilPitch *= Math.pow(0.0015, dt);
      this.recoilYaw *= Math.pow(0.0015, dt);

      // zoom smoothing
      this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 9);

      // trauma decay
      this.trauma = Math.max(0, this.trauma - dt * 1.9);

      this.applyCamera(dt);
      void game;
    },

    collide: function (nx, nz) {
      var r = this.radius;
      var cols = this.world.colliders;
      var px = nx, pz = nz;
      for (var i = 0; i < cols.length; i++) {
        var c = cols[i];
        if (!c.solid) continue;
        if (c.max.y < 0.55) continue;
        var minX = c.min.x - r, maxX = c.max.x + r;
        var minZ = c.min.z - r, maxZ = c.max.z + r;
        if (px > minX && px < maxX && pz > minZ && pz < maxZ) {
          var dLeft = px - minX, dRight = maxX - px;
          var dBack = pz - minZ, dFront = maxZ - pz;
          var m = Math.min(dLeft, dRight, dBack, dFront);
          if (m === dLeft) px = minX;
          else if (m === dRight) px = maxX;
          else if (m === dBack) pz = minZ;
          else pz = maxZ;
        }
      }
      px = Math.max(-28.5, Math.min(28.5, px));
      pz = Math.max(-61.5, Math.min(61.5, pz));
      return { x: px, z: pz };
    },

    applyCamera: function (dt) {
      var cam = this.camera;
      var bob = this.isMoving ? Math.sin(this.bobT * 2) * 0.035 : 0;
      var roll = this.rollT > 0 ? (this.rollT / 0.32) * 0.35 : 0;
      var shake = this.trauma * this.trauma;
      var t = performance.now() * 0.001;
      var sx = Math.sin(t * 47.3) * shake * 0.09 + Math.sin(t * 91.7) * shake * 0.035;
      var sy = Math.cos(t * 39.1) * shake * 0.075 + Math.cos(t * 83.3) * shake * 0.03;
      var sr = Math.sin(t * 27.7) * shake * 0.03;

      cam.position.set(this.pos.x + sx * dt * 0, this.pos.y + bob + sy * 0.35, this.pos.z);
      cam.position.x += sx;
      cam.rotation.order = 'YXZ';
      cam.rotation.y = this.yaw + this.recoilYaw + sx * 0.1;
      cam.rotation.x = this.pitch + this.recoilPitch + sy * 0.2;
      cam.rotation.z = sr + roll;

      var targetFov = this.fovBase;
      if (this.zoom > 0.01) targetFov = this.fovBase + (this.fovAim - this.fovBase) * this.zoom;
      if (this.sprinting && this.zoom < 0.1) targetFov = this.fovSprint;
      if (Math.abs(cam.fov - targetFov) > 0.01) {
        cam.fov += (targetFov - cam.fov) * Math.min(1, (dt || 0.016) * 8);
        cam.updateProjectionMatrix();
      }
      void this._tmp;
    },

    healthPct: function () { return Math.max(0, this.health / this.maxHealth); }
  };

  window.Player = Player;
})(window);
