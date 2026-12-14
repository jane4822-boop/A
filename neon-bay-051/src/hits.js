import * as T from 'three';

// Index the actual VWorld instance transforms. Avoid raycasting every building
// and the entire merged road mesh for each contact.
export function contacts(scene, data, terrain) {
  const cells = new Map(),
    size = 48,
    buildings = scene.getObjectByName('buildings');
  const matrix = new T.Matrix4(),
    box = new T.Box3(new T.Vector3(-0.5, 0, -0.5), new T.Vector3(0.5, 1, 0.5));
  data.buildings.forEach(([x, z, w, d], i) => {
    const r = Math.hypot(Math.max(w, 2), Math.max(d, 2)) * 0.5;
    for (
      let u = Math.floor((x - r) / size);
      u <= Math.floor((x + r) / size);
      u++
    )
      for (
        let v = Math.floor((z - r) / size);
        v <= Math.floor((z + r) / size);
        v++
      ) {
        const key = u * 10000 + v;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(i);
      }
  });
  const local = new T.Ray(),
    inv = new T.Matrix4(),
    point = new T.Vector3();
  return (caster, targets) => {
    const { ray, far } = caster;
    let hit = caster.intersectObjects(targets, true)[0],
      limit = hit?.distance ?? far;
    const tested = new Set();
    for (let s = 0; s <= limit; s += 0.4) {
      ray.at(s, point);
      const { x, y, z } = point;
      if (y <= terrain.heightAt(x, z) + 0.17)
        return { point: point.clone(), distance: s };
      const key = Math.floor(x / size) * 10000 + Math.floor(z / size);
      if (tested.has(key)) continue;
      tested.add(key);
      for (const i of cells.get(key) || []) {
        buildings.getMatrixAt(i, matrix);
        local.copy(ray).applyMatrix4(inv.copy(matrix).invert());
        if (!local.intersectBox(box, point)) continue;
        point.applyMatrix4(matrix);
        const distance = point.distanceTo(ray.origin);
        if (distance < limit) {
          limit = distance;
          hit = { point: point.clone(), distance };
        }
      }
    }
    return hit;
  };
}
