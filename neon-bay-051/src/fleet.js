import * as T from 'three';
const cube = new T.BoxGeometry(),
  rubber = new T.CylinderGeometry(1, 1, 1, 16).rotateZ(Math.PI / 2);
export const paint = (color, metalness = 0.12, roughness = 0.48) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
export const glow = (color, n = 3) =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: n });
export function part(parent, material, x, y, z, w, h, d, geo = cube) {
  const m = new T.Mesh(geo, material);
  parent.add(m);
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  return m;
}
const dark = paint(0x101523),
  glass = paint(0x16334b, 0.68, 0.13),
  chrome = paint(0xbdcddd, 0.82, 0.2);
const specs = [
  [4.45, 1.27, 1.94, 62, 16, 1.72, 0xe33959, 0x89faff],
  [4.82, 1.5, 1.83, 47, 11, 1.38, 0xe3e7ee, 0xffedc0],
  [4.96, 1.88, 2, 41, 10, 1.14, 0x315380, 0xceebff],
  [4.72, 1.53, 1.84, 44, 12, 1.5, 0xff9a20, 0xffce74],
  [10.8, 3.18, 2.48, 28, 6, 0.77, 0x1488ce, 0xeaffff],
];
function vehicle(type) {
  const [length, height, w, top, accel, turn, color, light] = specs[type];
  const root = new T.Group(),
    body = paint(color, 0.55, 0.21),
    lamp = glow(light),
    tail = glow(0xff1338);
  const bus = type === 4,
    suv = type === 2,
    r = bus ? 0.49 : suv ? 0.41 : 0.335;
  const belt = height * (bus ? 0.46 : 0.66),
    roof = length * (bus ? 0.98 : suv ? 0.77 : 0.55);
  const box = (...args) => part(root, ...args);
  box(body, 0, (belt + 0.25) / 2, 0, w, belt - 0.25, length);
  box(dark, 0, 0.27, 0, w + 0.02, 0.13, length * 0.98);
  const slope = bus ? 0 : suv ? 0.16 : type === 0 ? 0.57 : 0.39;
  const cabin = cube.clone(),
    vertices = cabin.attributes.position;
  for (let k = 0; k < vertices.count; k++) {
    if (vertices.getY(k) > 0)
      vertices.setZ(k, vertices.getZ(k) * (1 - (2 * slope) / roof));
  }
  cabin.computeVertexNormals();
  box(
    glass,
    0,
    (height + belt) / 2,
    bus ? 0 : 0.24,
    w * 0.94,
    height - belt,
    roof,
    cabin,
  );
  box(body, 0, height, bus ? 0 : 0.24, w * 0.95, 0.1, roof - 2 * slope);
  box(dark, 0, belt * 0.65, -length / 2, w * 0.44, 0.23, 0.04);
  box(chrome, 0, 0.47, length / 2, 0.48, 0.15, 0.04);
  if (type === 3) box(glow(0x4effba), 0, height + 0.15, 0, 0.62, 0.23, 0.26);
  if (!type) box(dark, 0, belt + 0.14, length * 0.45, w, 0.08, 0.32);
  if (bus) {
    box(glow(0xffb428), 0, height - 0.27, -length * 0.5, 1.66, 0.32, 0.05);
    box(chrome, 0, belt - 0.14, 0, w + 0.025, 0.23, length);
  }
  const wheels = [];
  /* driver door (left side) — swings open for the boarding transition */
  let door = null;
  if (!bus) {
    door = new T.Group();
    door.position.set(-w / 2 - 0.005, belt * 0.6, length * 0.2);
    root.add(door);
    part(door, body, 0, 0.01, -length * 0.15, 0.05, (height - belt) * 0.9, length * 0.29);
    part(door, glass, 0, (height - belt) * 0.44, -length * 0.16, 0.045, (height - belt) * 0.4, length * 0.23);
    part(door, dark, 0, -0.02, -length * 0.29, 0.055, (height - belt) * 0.18, 0.05);
  }
  for (const side of [-1, 1]) {
    box(
      lamp,
      side * w * 0.34,
      belt * 0.77,
      -length / 2,
      w * 0.25,
      suv ? 0.22 : 0.115,
      0.07,
    );
    box(tail, side * w * 0.35, belt * 0.83, length / 2, w * 0.26, 0.14, 0.055);
    box(body, side * w * 0.54, belt + 0.08, -roof * 0.32, 0.22, 0.12, 0.21);
    if (suv)
      box(dark, side * 0.72, height + 0.1, 0.22, 0.065, 0.1, roof * 0.86);
    for (let j = 0; j <= (bus ? 7 : 2); j++) {
      const shift = bus ? 0 : (j - 1) * slope;
      box(
        body,
        side * w * 0.47,
        (height + belt) / 2,
        (bus ? 0 : 0.24) + roof * (j / (bus ? 7 : 2) - 0.5) - shift / 2,
        0.07,
        Math.hypot(height - belt, shift),
        0.095,
      ).rotation.x = -Math.atan2(shift, height - belt);
    }
    for (const end of [-1, 1]) {
      const pivot = new T.Group();
      root.add(pivot);
      pivot.position.set(side * (w / 2 - 0.08), r, end * length * 0.33);
      part(pivot, dark, 0, 0, 0, 0.24, r, r, rubber);
      part(pivot, chrome, side * 0.13, 0, 0, 0.04, r * 0.64, r * 0.64, rubber);
      part(pivot, dark, side * 0.155, 0, 0, 0.02, r, 0.075);
      wheels.push(pivot);
    }
  }
  return {
    type,
    root,
    length,
    height,
    w,
    top,
    accel,
    turn,
    light,
    lamp,
    tail,
    wheels,
    r,
    door,
    doorOpen: 0,
    doorTarget: 0,
  };
}

// Follow OSM polylines in their original local metre coordinates.
export function fleet(scene, data, p) {
  const cars = [],
    poles = [],
    routes = [],
    neon = [glow(0x45eaff), glow(0xff598e)];
  for (const { p: points, w } of data.roads) {
    if (!points?.length || w < 5) continue;
    let len = 0;
    const path = [];
    for (const [x, z] of points) {
      const prev = path.at(-1);
      if (prev) len += Math.hypot(x - prev.x, z - prev.z);
      if (!prev || len > prev.s) path.push({ x, z, s: len });
    }
    if (len > 24) routes.push({ path, len, w });
  }
  const ground = (x, z) => p.terrain.heightAt(x, z) + 0.18;
  function sample(route, s, offset) {
    const { path } = route;
    let i = 1;
    while (i < path.length - 1 && path[i].s < s) i++;
    const a = path[i - 1],
      b = path[i],
      dx = (b.x - a.x) / (b.s - a.s),
      dz = (b.z - a.z) / (b.s - a.s);
    const x = a.x + dx * (s - a.s) - dz * offset,
      z = a.z + dz * (s - a.s) + dx * offset;
    return { x, z, y: ground(x, z), yaw: Math.atan2(-dx, -dz) };
  }
  function place(c) {
    const { x, y, z, yaw } = sample(
      c.route,
      c.s,
      c.dir ? -c.route.w * 0.19 : c.route.w * 0.5 - 1.25,
    );
    c.root.position.set(x, y, z);
    c.root.rotation.y = yaw + (c.dir < 0 ? Math.PI : 0);
  }
  const used = new Set();
  for (let n = 0; n < 24; n++) {
    const x = -1860 + n * 150,
      z = 120 - n * 18;
    let best,
      score = Infinity;
    for (const r of routes) {
      if (used.has(r) || r.w < 6) continue;
      for (const a of r.path) {
        const cost = Math.hypot(a.x - x, a.z - z) + Math.max(0, 80 - r.len);
        if (cost < score) {
          best = { r, s: a.s };
          score = cost;
        }
      }
    }
    if (!best) break;
    const { r } = best;
    used.add(r);
    const s = T.MathUtils.clamp(best.s, 7, r.len - 7);
    for (const moving of [0, 1]) {
      if (moving && r.len < 40) continue;
      const c = vehicle((n + moving * 2) % 5);
      Object.assign(c, {
        route: r,
        s: moving ? (s < r.len / 2 ? r.len - 8 : 8) : s,
        dir: moving ? -1 : 0,
      });
      place(c);
      scene.add(c.root);
      cars.push(c);
    }
    for (let j = s % 36; j < r.len; j += 36) {
      const a = sample(r, j, r.w / 2 + 0.65),
        pole = new T.Group();
      pole.position.set(a.x, a.y, a.z);
      pole.rotation.y = a.yaw;
      part(pole, dark, 0, 3, 0, 0.11, 6, 0.11);
      part(pole, neon[n % 2], 0, 4, 0, 0.15, 1.8, 0.15);
      part(pole, neon[n % 2], -0.78, 6, 0, 1.7, 0.13, 0.36);
      scene.add(pole);
      poles.push(pole);
    }
  }
  const lights = [0, 1].map(() => new T.PointLight(0xffffff, 0, 18));
  const beam = new T.SpotLight(0xffffff, 0, 46, 0.48, 0.65);
  scene.add(...lights, beam, beam.target);
  function tick(dt, night) {
    for (const c of cars) {
      const own = c === p.ride;
      const v = own ? p.speed : c.dir ? c.top * 0.23 : 0;
      if (own) {
        c.root.position.copy(p.position);
        c.root.position.y = ground(p.position.x, p.position.z);
        c.root.rotation.y = p.yaw;
      } else if (c.dir) {
        c.s += dt * v * c.dir;
        if (c.s > c.route.len - 6 || c.s < 6) {
          c.dir *= -1;
          c.s = T.MathUtils.clamp(c.s, 6, c.route.len - 6);
        }
        place(c);
      }
      c.root.visible = own
        ? p.camMode !== 'first'
        : c.root.position.distanceToSquared(p.position) < 230 ** 2;
      if (c.door) {
        const goal = c.doorTarget ? 1 : 0;
        c.doorOpen += (goal - c.doorOpen) * Math.min(1, dt * 9);
        if (!c.doorTarget && c.doorOpen < 0.01) c.doorOpen = 0;
        c.door.rotation.y = c.doorOpen * 1.05;
      }
      if (!c.root.visible) continue;
      c.lamp.emissiveIntensity = 0.72 + night * 4;
      c.tail.emissiveIntensity = own && p.moveInput.fwd < 0 ? 8 : 1 + night;
      for (const wheel of c.wheels) wheel.rotation.x -= (dt * v) / c.r;
    }
    for (const m of neon) m.emissiveIntensity = 0.42 + night * 4;
    const near = [];
    for (const pole of poles) {
      pole.visible = pole.position.distanceToSquared(p.position) < 165 ** 2;
      if (pole.visible) near.push(pole);
    }
    near.sort(
      (a, b) =>
        a.position.distanceToSquared(p.position) -
        b.position.distanceToSquared(p.position),
    );
    lights.forEach((l, i) => {
      l.intensity = near[i] ? night * 95 : 0;
      if (near[i]) {
        l.position.copy(near[i].position);
        l.position.y += 5.7;
        l.color.copy(near[i].children[1].material.color);
      }
    });
    beam.intensity = p.ride ? night * 1100 : 0;
    if (p.ride) {
      const c = p.ride;
      beam.color.set(c.light);
      beam.position
        .set(0, c.height * 0.58, -c.length / 2 - 0.1)
        .applyQuaternion(c.root.quaternion)
        .add(c.root.position);
      beam.target.position
        .set(0, -1, -16)
        .applyQuaternion(c.root.quaternion)
        .add(beam.position);
    }
  }
  return { cars, tick };
}
