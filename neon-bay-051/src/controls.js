/**
 * Player controller — M4.
 *
 * PC     : WASD / arrows move, Shift run, Space jump, V walk↔drive, C camera,
 *          left click attack, wheel zoom/aim, mouse look (lock on click)
 * Mobile : left-bottom virtual stick (src/ui/touch.js), right-bottom action
 *          buttons (attack / run / jump / board), any other drag = camera look
 *
 * M4 adds: velocity-based movement, character facing that follows the move
 * vector (independent of the camera), jump/land physics, and a smooth
 * door-open boarding transition instead of a teleport.
 */
import * as THREE from 'three';
import {
  WALK_SPEED,
  RUN_SPEED,
  JUMP_SPEED,
  GRAVITY,
} from './motion.js';

const GROUND_ACCEL = 14;
const AIR_ACCEL = 3.1;
const CAR_BRAKE = 26;
const CAR_REVERSE = 9;
const CAR_DRAG = 0.42;

export const EYE_WALK = 1.72;
export const EYE_CAR = 1.15;
export const BOARD_TIME = 0.62;
export const EXIT_TIME = 0.5;

const smooth = (t) => t * t * (3 - 2 * t);
export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

export class Player {
  constructor(o) {
    this.camera = o.camera;
    this.terrain = o.terrain;
    this.domElement = o.domElement;
    this.extent = o.extent;
    this.position = new THREE.Vector3(o.spawn.x, 0, o.spawn.z);
    this.yaw = o.spawnYaw ?? 0;
    this.facing = this.yaw;
    this.pitch = -0.09;
    this.zoom = 1;
    this.ads = false;
    this.mode = 'walk'; // 'walk' | 'car'
    this.camMode = 'third'; // 'third' | 'first'
    this.speed = 0; // forward speed (m/s), signed
    this.velocity = new THREE.Vector3();
    this.keys = new Set();
    this.pointerLocked = false;
    this.mobile =
      matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    if (this.mobile) document.body.classList.add('nb-touch');
    this.enabled = true;

    /* jump / land */
    this.jumpY = 0;
    this.vy = 0;
    this.grounded = true;
    this.landT = 0;
    this.landImpact = 0;

    /* run toggle from the on-screen button (Shift is a hold on PC) */
    this.runToggle = false;

    /* 0 = on foot camera, 1 = in-vehicle camera */
    this.camBlend = 0;
    this.transition = null;

    this.touch = {
      stick: { active: false, id: null, vx: 0, vy: 0 },
      look: { active: false, id: null, x: 0, y: 0 },
    };
    this._spaceHeld = false;

    this._onKeyDown = (e) => {
      const code = e.code;
      this.keys.add(code);
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
          code,
        )
      )
        e.preventDefault();
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this._onMouseMove = (e) => {
      if (!this.pointerLocked) return;
      if (this.mode === 'walk')
        this.yaw -= e.movementX * 0.0022 * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - e.movementY * 0.0019 * this.sensitivity,
        -1.2,
        1.05,
      );
    };
    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      document.body.classList.toggle('locked', this.pointerLocked);
    };
    this.domElement.addEventListener('click', () => {
      if (
        !this.mobile &&
        !this.pointerLocked &&
        this.domElement.requestPointerLock
      )
        this.domElement.requestPointerLock();
    });
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    this._attachTouch();

    this.position.y = this.terrain.heightAt(this.position.x, this.position.z);
    this._updateCamera(0.016);
  }

  /** any drag on the 3D view (outside the stick / buttons) turns the camera */
  _attachTouch() {
    const el = this.domElement;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.touch.look.active) return;
      const rect = el.getBoundingClientRect();
      this.touch.look = {
        active: true,
        id: e.pointerId,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
      try {
        el.setPointerCapture?.(e.pointerId);
      } catch (_) {
        /* synthetic pointer */
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') return;
      if (!this.touch.look.active || this.touch.look.id !== e.pointerId) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.yaw -= (x - this.touch.look.x) * 0.0055 * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - (y - this.touch.look.y) * 0.0045 * this.sensitivity,
        -1.2,
        1.05,
      );
      this.touch.look.x = x;
      this.touch.look.y = y;
    });
    const end = (e) => {
      if (this.touch.look.id === e.pointerId)
        this.touch.look = { active: false, id: null, x: 0, y: 0 };
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** -1..1 input from keyboard + touch stick */
  get moveInput() {
    let fwd = 0;
    let side = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) side -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) side += 1;
    const s = this.touch.stick;
    if (s.active) {
      fwd += s.vy;
      side += s.vx;
    }
    let l = Math.hypot(fwd, side);
    if (l > 1) {
      fwd /= l;
      side /= l;
      l = 1;
    }
    return { fwd, side, len: l };
  }

  get running() {
    return (
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.runToggle
    );
  }

  get eye() {
    return EYE_WALK + (EYE_CAR - EYE_WALK) * this.camBlend;
  }

  get sensitivity() {
    return this.ads ? 0.57 / this.zoom : 1;
  }

  toggleMode() {
    this.city?.board();
    return this.mode;
  }

  toggleCamera() {
    this.camMode = this.camMode === 'third' ? 'first' : 'third';
    return this.camMode;
  }

  setRun(on) {
    this.runToggle = !!on;
    return this.runToggle;
  }

  jump() {
    if (this.mode !== 'walk' || this.transition || !this.grounded) return false;
    this.vy = JUMP_SPEED;
    this.grounded = false;
    this.jumpY = 0.0001;
    return true;
  }

  /* ------------------------------------------------------------- vehicle */
  enterCar(car) {
    if (this.transition) return;
    this.transition = {
      phase: 'enter',
      t: 0,
      dur: BOARD_TIME,
      car,
      from: this.position.clone(),
      fromYaw: this.facing,
      toYaw: car.root.rotation.y,
      seat: car.root.position.clone(),
    };
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.ads = false;
    this.jumpY = 0;
    this.vy = 0;
    this.grounded = true;
    car.doorTarget = 1;
    car.dir = 0; // park it where it was so it does not resume a stale route
  }

  exitCar() {
    const car = this.ride;
    if (!car || this.transition) return;
    const off = new THREE.Vector3(-car.w / 2 - 1.15, 0, -car.length * 0.1)
      .applyQuaternion(car.root.quaternion);
    const to = car.root.position.clone().add(off);
    this.transition = {
      phase: 'exit',
      t: 0,
      dur: EXIT_TIME,
      car,
      from: this.position.clone(),
      fromYaw: this.yaw,
      to,
      toYaw: Math.atan2(-off.x, -off.z),
    };
    this.ride = null;
    this.mode = 'walk';
    this.speed = 0;
    this.velocity.set(0, 0, 0);
    car.doorTarget = 1;
    car.dir = 0;
  }

  _advanceTransition(dt) {
    const tr = this.transition;
    tr.t = Math.min(1, tr.t + dt / tr.dur);
    const e = smooth(tr.t);
    const target = tr.phase === 'enter' ? tr.seat : tr.to;
    this.position.x = tr.from.x + (target.x - tr.from.x) * e;
    this.position.z = tr.from.z + (target.z - tr.from.z) * e;
    this.facing = angleLerp(tr.fromYaw, tr.toYaw, e);
    if (tr.phase === 'enter') {
      this.yaw = angleLerp(tr.fromYaw, tr.toYaw, Math.min(1, e * 1.4));
      if (tr.t >= 1) {
        this.ride = tr.car;
        this.mode = 'car';
        this.yaw = tr.toYaw;
        this.camBlend = 1;
        if (tr.car) tr.car.doorTarget = 0;
        this.transition = null;
      }
    } else if (tr.t >= 1) {
      this.facing = tr.toYaw;
      if (tr.car) tr.car.doorTarget = 0;
      this.transition = null;
    }
    const ground = this.terrain.heightAt(this.position.x, this.position.z);
    this.position.y = Math.max(ground, 0.2) + this.eye;
    this.city?.update(dt);
  }

  /* ---------------------------------------------------------------- tick */
  update(dt) {
    const camTarget = this.transition
      ? this.transition.phase === 'enter'
        ? smooth(this.transition.t)
        : 1 - smooth(this.transition.t)
      : this.mode === 'car'
        ? 1
        : 0;
    this.camBlend += (camTarget - this.camBlend) * (1 - Math.exp(-dt * 9));

    this.landT = Math.max(0, this.landT - dt);

    if (this.transition) {
      this._advanceTransition(dt);
      this.landImpact = Math.max(0, this.landImpact - dt * 4);
      return;
    }

    const { fwd, side } = this.moveInput;
    if (this.mode === 'walk') {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const maxSpeed = this.running ? RUN_SPEED : WALK_SPEED;
      const dirX = -sin * fwd + cos * side;
      const dirZ = -cos * fwd - sin * side;
      const wantX = dirX * maxSpeed;
      const wantZ = dirZ * maxSpeed;
      const rate = this.grounded ? GROUND_ACCEL : AIR_ACCEL;
      const k = 1 - Math.exp(-dt * rate);
      this.velocity.x += (wantX - this.velocity.x) * k;
      this.velocity.z += (wantZ - this.velocity.z) * k;
      this.position.x += this.velocity.x * dt;
      this.position.z += this.velocity.z * dt;
      this.speed = this.velocity.x * -sin + this.velocity.z * -cos;

      const hs = Math.hypot(this.velocity.x, this.velocity.z);
      if (hs > 0.35) {
        const want = Math.atan2(-this.velocity.x, -this.velocity.z);
        this.facing = angleLerp(
          this.facing,
          want,
          1 - Math.exp(-dt * (this.grounded ? 11 : 6)),
        );
      }

      /* Space / jump button */
      const space = this.keys.has('Space');
      if (space && !this._spaceHeld) this.jump();
      this._spaceHeld = space;

      if (!this.grounded) {
        this.jumpY += this.vy * dt;
        this.vy -= GRAVITY * dt;
        if (this.jumpY <= 0) {
          this.jumpY = 0;
          this.landImpact = Math.min(1, Math.abs(this.vy) / 9.5);
          this.landT = 0.26;
          this.vy = 0;
          this.grounded = true;
        }
      }
    } else {
      const { top, accel, turn } = this.ride;
      const throttle = fwd;
      if (throttle > 0) this.speed += accel * throttle * dt;
      else if (throttle < 0)
        this.speed += (this.speed > 0 ? -CAR_BRAKE : -CAR_REVERSE) * dt;
      else
        this.speed -=
          Math.sign(this.speed) *
          Math.min(
            Math.abs(this.speed),
            CAR_DRAG * 12 * dt + Math.abs(this.speed) * CAR_DRAG * dt,
          );
      this.speed = THREE.MathUtils.clamp(this.speed, -CAR_REVERSE, top);
      const steerRate = turn * Math.min(1, Math.abs(this.speed) / 9);
      this.yaw -= side * steerRate * dt * Math.sign(this.speed || 1);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      this.position.x += -sin * this.speed * dt;
      this.position.z += -cos * this.speed * dt;
      this.velocity.set(-sin * this.speed, 0, -cos * this.speed);
      this.facing = this.yaw;
      this.jumpY = 0;
      this.grounded = true;
    }

    // keep the player inside the extracted area
    const e = this.extent;
    this.position.x = THREE.MathUtils.clamp(
      this.position.x,
      e.minX + 40,
      e.maxX - 40,
    );
    this.position.z = THREE.MathUtils.clamp(
      this.position.z,
      e.minZ + 40,
      e.maxZ - 40,
    );

    const ground = this.terrain.heightAt(this.position.x, this.position.z);
    this.position.y = Math.max(ground, 0.2) + this.eye + this.jumpY;
    this.landImpact = Math.max(0, this.landImpact - dt * 4);
    this._updateCamera(dt);
    this.city?.update(dt);
  }

  _updateCamera() {
    const c = this.camera;
    if (this.orbit) {
      const o = this.orbit;
      const a = o.yaw !== undefined ? o.yaw : this.facing + Math.PI * 0.85;
      const d = o.dist ?? 3.2;
      c.position.set(
        this.position.x + Math.sin(a) * d,
        this.position.y + (o.height ?? 0.15),
        this.position.z + Math.cos(a) * d,
      );
      c.lookAt(
        this.position.x,
        this.position.y - (o.aimY ?? 0.85),
        this.position.z,
      );
      const fv = o.fov ?? 44;
      if (c.fov !== fv) {
        c.fov = fv;
        c.updateProjectionMatrix();
      }
      c.updateMatrixWorld();
      return;
    }
    const b = this.camBlend;
    const car = this.ride || this.transition?.car || null;
    const first = this.camMode === 'first' && !this.ads;
    const pitch = THREE.MathUtils.clamp(
      this.pitch + (this.kick || 0) * 0.025,
      -1.2,
      1,
    );
    c.rotation.set(pitch, this.yaw, 0, 'YXZ');
    c.position.copy(this.position);
    if (!first) {
      const dist = (car ? car.length + 5 : 4.15) * this.zoom;
      c.position.y += 0.34 + (1.9 - 0.34) * b;
      c.translateX((this.ads ? 0.54 : 0.72) * (1 - b));
      c.translateZ(this.ads ? 1.22 : dist);
      const floor = this.terrain.heightAt(c.position.x, c.position.z) + 0.55;
      c.position.y = Math.max(c.position.y, floor);
    } else if (car) c.position.y += car.height * 0.65;
    const fov = this.ads ? 42 / this.zoom : 62 + 6 * b + (first ? 10 : 0);
    if (c.fov !== fov) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  teleport(x, z, yaw = this.yaw) {
    this.transition = null;
    this.ride = null;
    this.mode = 'walk';
    this.camBlend = 0;
    this.position.x = x;
    this.position.z = z;
    this.jumpY = 0;
    this.vy = 0;
    this.grounded = true;
    this.velocity.set(0, 0, 0);
    this.position.y = this.terrain.heightAt(x, z) + 1.72;
    this.yaw = yaw;
    this.facing = yaw;
    this.speed = 0;
    this._updateCamera();
  }

  setMode(mode) {
    if (mode !== this.mode) this.toggleMode();
  }

  state() {
    return {
      mode: this.mode,
      camMode: this.camMode,
      pos: {
        x: +this.position.x.toFixed(1),
        y: +this.position.y.toFixed(1),
        z: +this.position.z.toFixed(1),
      },
      yaw: +this.yaw.toFixed(3),
      facing: +this.facing.toFixed(3),
      pitch: +this.pitch.toFixed(3),
      speed: +this.speed.toFixed(2),
      kmh: +(Math.abs(this.speed) * 3.6).toFixed(1),
      jumpY: +this.jumpY.toFixed(2),
      grounded: this.grounded,
      running: this.running,
      ads: this.ads,
      camBlend: +this.camBlend.toFixed(2),
      transition: this.transition
        ? { phase: this.transition.phase, t: +this.transition.t.toFixed(2) }
        : null,
      pointerLocked: this.pointerLocked,
      mobile: this.mobile,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener(
      'pointerlockchange',
      this._onPointerLockChange,
    );
  }
}
