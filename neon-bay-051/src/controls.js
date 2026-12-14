/**
 * Player controller — walk / drive, keyboard + mouse-look + landscape touch.
 *
 * PC     : WASD / arrows, Shift run, V walk↔drive, C camera, mouse look (lock on click)
 * Mobile : left half drag = virtual stick, right half drag = look, HUD buttons for mode/camera/time
 */
import * as THREE from 'three';

const WALK_SPEED = 4.8;
const RUN_SPEED = 10.5;
const CAR_BRAKE = 26;
const CAR_REVERSE = 9;
const CAR_DRAG = 0.42;

export class Player {
  constructor(o) {
    this.camera = o.camera;
    this.terrain = o.terrain;
    this.domElement = o.domElement;
    this.extent = o.extent;
    this.position = new THREE.Vector3(o.spawn.x, 0, o.spawn.z);
    this.yaw = o.spawnYaw ?? 0;
    this.pitch = -0.09;
    this.zoom = 1;
    this.ads = false;
    this.mode = 'walk'; // 'walk' | 'car'
    this.camMode = 'third'; // 'third' | 'first'
    this.speed = 0; // current forward speed (m/s)
    this.velocity = new THREE.Vector3();
    this.keys = new Set();
    this.pointerLocked = false;
    this.touch = {
      stick: { active: false, id: null, x0: 0, y0: 0, x: 0, y: 0 },
      look: { active: false, id: null, x: 0, y: 0 },
    };
    this.mobile =
      matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.enabled = true;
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

  _attachTouch() {
    const el = this.domElement;
    const half = () => el.clientWidth * 0.45;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < half() && !this.touch.stick.active) {
        this.touch.stick = {
          active: true,
          id: e.pointerId,
          x0: x,
          y0: y,
          x,
          y,
        };
      } else if (!this.touch.look.active) {
        this.touch.look = { active: true, id: e.pointerId, x, y };
      }
      try {
        el.setPointerCapture?.(e.pointerId);
      } catch (_) {
        /* synthetic pointer */
      }
      document.body.classList.add('touch-active');
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') return;
      const rect = el.getBoundingClientRect();
      if (this.touch.stick.active && this.touch.stick.id === e.pointerId) {
        this.touch.stick.x = e.clientX - rect.left;
        this.touch.stick.y = e.clientY - rect.top;
      } else if (this.touch.look.active && this.touch.look.id === e.pointerId) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (this.mode === 'walk')
          this.yaw -= (x - this.touch.look.x) * 0.0055 * this.sensitivity;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - (y - this.touch.look.y) * 0.0045 * this.sensitivity,
          -1.2,
          1.05,
        );
        this.touch.look.x = x;
        this.touch.look.y = y;
      }
    });
    const end = (e) => {
      if (this.touch.stick.id === e.pointerId)
        this.touch.stick = {
          active: false,
          id: null,
          x0: 0,
          y0: 0,
          x: 0,
          y: 0,
        };
      if (this.touch.look.id === e.pointerId)
        this.touch.look = { active: false, id: null, x: 0, y: 0 };
      if (!this.touch.stick.active && !this.touch.look.active)
        document.body.classList.remove('touch-active');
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
      const dx = (s.x - s.x0) / 90;
      const dy = (s.y - s.y0) / 90;
      fwd += THREE.MathUtils.clamp(-dy, -1, 1);
      side += THREE.MathUtils.clamp(dx, -1, 1);
    }
    const l = Math.hypot(fwd, side);
    if (l > 1) {
      fwd /= l;
      side /= l;
    }
    return { fwd, side };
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

  update(dt) {
    const { fwd, side } = this.moveInput;
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    if (this.mode === 'walk') {
      const target = fwd * (running ? RUN_SPEED : WALK_SPEED);
      this.speed += (target - this.speed) * Math.min(1, dt * 8);
      const strafe = side * (running ? RUN_SPEED * 0.6 : WALK_SPEED * 0.72);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      // forward is -z rotated by yaw
      this.position.x += (-sin * this.speed + cos * strafe) * dt;
      this.position.z += (-cos * this.speed - sin * strafe) * dt;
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
    const immersive = this.mode === 'car' ? 1.15 : 1.72;
    this.position.y = Math.max(ground, 0.2) + immersive;
    this._updateCamera(dt);
    this.city?.update(dt);
  }

  _updateCamera() {
    const c = this.camera,
      car = this.mode === 'car',
      first = this.camMode === 'first' && !this.ads;
    const pitch = THREE.MathUtils.clamp(
      this.pitch + (this.kick || 0) * 0.025,
      -1.2,
      1,
    );
    c.rotation.set(pitch, this.yaw, 0, 'YXZ');
    c.position.copy(this.position);
    if (!first) {
      c.position.y += car ? 1.9 : this.ads ? 0.02 : 0.34;
      c.translateX(car ? 0 : this.ads ? 0.54 : 0.72);
      c.translateZ(car ? this.ride.length + 5 : this.ads ? 1.22 : 4.15);
      c.position.y = Math.max(
        c.position.y,
        this.terrain.heightAt(c.position.x, c.position.z) + 0.55,
      );
    } else if (car) c.position.y += this.ride.height * 0.65;
    const fov = this.ads ? 42 / this.zoom : car ? 68 : first ? 72 : 62;
    if (c.fov !== fov) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  teleport(x, z, yaw = this.yaw) {
    this.position.x = x;
    this.position.z = z;
    this.position.y = this.terrain.heightAt(x, z) + 1.72;
    this.yaw = yaw;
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
      pitch: +this.pitch.toFixed(3),
      speed: +this.speed.toFixed(2),
      kmh: +(Math.abs(this.speed) * 3.6).toFixed(1),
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
