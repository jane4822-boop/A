/* VELOCE GT v4 — Mario-Kart style item battle: rainbow boxes, homing rockets,
   EMP shockwaves, shields, super turbo, banana & oil traps. */
(function () {
  const VG = window.VG;
  const V3 = THREE.Vector3;

  const DEFS = {
    rocket: { id: 'rocket', name: 'HOMING ROCKET', ko: '유도 로켓', icon: '🚀', color: '#ff7a3d', hint: 'F / ITEM' },
    emp: { id: 'emp', name: 'EMP SHOCK', ko: 'EMP 충격파', icon: '⚡', color: '#66e0ff', hint: 'F / ITEM' },
    shield: { id: 'shield', name: 'SHIELD', ko: '실드', icon: '🛡', color: '#7dffd4', hint: 'F / ITEM' },
    turbo: { id: 'turbo', name: 'SUPER TURBO', ko: '슈퍼 터보', icon: '🔥', color: '#ffd34d', hint: 'F / ITEM' },
    banana: { id: 'banana', name: 'BANANA', ko: '바나나', icon: '🍌', color: '#ffe14d', hint: 'F / ITEM' },
    oil: { id: 'oil', name: 'OIL SLICK', ko: '오일 트랩', icon: '🛢', color: '#9b7bff', hint: 'F / ITEM' }
  };

  // rank-based drop table (1st / midfield / back of the pack)
  const TABLE = {
    rocket: [5, 28, 30],
    emp: [5, 17, 25],
    shield: [35, 20, 10],
    turbo: [10, 22, 32],
    banana: [25, 7, 2],
    oil: [20, 6, 1]
  };

  function bucketFor(rank, total) {
    if (rank <= 1) return 0;
    if (rank >= total - 1) return 2;
    return 1;
  }

  function roll(rank, total, rnd) {
    const b = bucketFor(rank || 1, total || 6);
    let sum = 0;
    const keys = Object.keys(TABLE);
    for (const k of keys) sum += TABLE[k][b];
    let r = (rnd ? rnd() : Math.random()) * sum;
    for (const k of keys) {
      r -= TABLE[k][b];
      if (r <= 0) return k;
    }
    return 'turbo';
  }

  /* ------------------------------------------------------------------ */
  /* world: boxes + projectiles + traps                                  */
  /* ------------------------------------------------------------------ */
  function createWorld(scene, track, effects) {
    const group = new THREE.Group();
    group.name = 'items';
    scene.add(group);

    /* ---- item boxes ---- */
    const boxes = (track.itemBoxes || []).map((b) => ({
      pos: b.pos.clone(), active: true, respawn: 0, pop: 1, baseY: b.pos.y
    }));
    let boxMesh = null, glowMesh = null;
    const boxGeo = new THREE.BoxGeometry(1.9, 1.9, 1.9);
    const boxTexture = VG.itemBoxTexture();
    if (boxes.length) {
      const mat = new THREE.MeshStandardMaterial({
        map: boxTexture, emissiveMap: boxTexture, emissive: 0xffffff, emissiveIntensity: 0.5,
        metalness: 0.35, roughness: 0.28, transparent: true, opacity: 0.96
      });
      boxMesh = new THREE.InstancedMesh(boxGeo, mat, boxes.length);
      boxMesh.frustumCulled = false;
      const glowGeo = new THREE.PlaneGeometry(3.4, 3.4);
      glowMesh = new THREE.InstancedMesh(glowGeo, new THREE.MeshBasicMaterial({
        map: VG.softSprite('rgba(255,255,255,0.85)', 'rgba(255,120,240,0)', 1.8),
        color: 0xff7ae8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide
      }), boxes.length);
      glowMesh.frustumCulled = false;
      group.add(boxMesh, glowMesh);
    }

    /* ---- traps ---- */
    const traps = [];
    const trapGroup = new THREE.Group();
    group.add(trapGroup);
    const bananaMat = new THREE.MeshStandardMaterial({
      color: 0xffe14d, emissive: 0xffb400, emissiveIntensity: 0.85, roughness: 0.45, metalness: 0.2
    });
    const oilMat = new THREE.MeshPhysicalMaterial({
      color: 0x120c1e, roughness: 0.08, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.92
    });
    const bananaGeo = new THREE.TorusGeometry(0.52, 0.19, 6, 12, Math.PI * 1.25);
    const oilGeo = new THREE.CircleGeometry(1, 22);
    oilGeo.rotateX(-Math.PI / 2);

    function dropTrap(pos, yaw, ownerId, kind) {
      if (traps.length > 11) return null;
      const isOil = kind === 'oil';
      const mesh = isOil
        ? new THREE.Mesh(oilGeo, oilMat)
        : new THREE.Mesh(bananaGeo, bananaMat);
      const back = isOil ? 3.2 : 2.6;
      mesh.position.set(pos.x - Math.sin(yaw) * back, pos.y + (isOil ? 0.03 : 0.42), pos.z - Math.cos(yaw) * back);
      mesh.rotation.y = yaw;
      if (isOil) mesh.scale.set(2.6, 1, 2.6);
      trapGroup.add(mesh);
      const t = {
        kind, mesh, ownerId, life: isOil ? 10 : 12, armed: 0.35,
        pos: mesh.position.clone(), radius: isOil ? 2.6 : 1.35
      };
      traps.push(t);
      return t;
    }

    /* ---- rockets ---- */
    const rockets = [];
    const rocketGeo = new THREE.CylinderGeometry(0.22, 0.32, 1.5, 8);
    rocketGeo.rotateX(Math.PI / 2);
    const rocketMat = new THREE.MeshStandardMaterial({
      color: 0xff6a3d, emissive: 0xff3b1a, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.5
    });

    function launchRocket(origin, dir, ownerId, y) {
      const mesh = new THREE.Mesh(rocketGeo, rocketMat);
      mesh.position.copy(origin);
      mesh.position.y += 0.9;
      const target = new V3(dir.x, 0, dir.z).normalize();
      mesh.quaternion.setFromUnitVectors(new V3(0, 0, 1), target);
      group.add(mesh);
      const r = {
        mesh, ownerId, life: 2.7, speed: 118,
        dir: target.clone(), pos: mesh.position.clone(), targetId: null, seek: 0
      };
      rockets.push(r);
      return r;
    }

    /* ---- EMP shockwaves ---- */
    const shocks = [];
    const shockGeo = new THREE.RingGeometry(0.9, 1.0, 64);
    shockGeo.rotateX(-Math.PI / 2);
    function emp(origin, ownerId) {
      const mesh = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({
        color: 0x8ff0ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide
      }));
      mesh.position.set(origin.x, origin.y + 0.25, origin.z);
      group.add(mesh);
      const s = { mesh, ownerId, t: 0, radius: 0, maxR: 32, hit: new Set() };
      shocks.push(s);
      // dome flash
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({
        color: 0x66e0ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      dome.position.copy(mesh.position);
      group.add(dome);
      s.dome = dome;
      return s;
    }

    /* ---- shield visual helper (owned by the racer, managed in game.js) ---- */
    function makeShieldMesh(color) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(2.5, 1), new THREE.MeshBasicMaterial({
        color: color || 0x7dffd4, transparent: true, opacity: 0.22, wireframe: false,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      m.scale.set(1.25, 0.62, 2.1);
      return m;
    }

    const dummy = new THREE.Object3D();

    function updateBoxes(dt, t) {
      if (!boxMesh) return;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (!b.active) {
          b.respawn -= dt;
          if (b.respawn <= 0) { b.active = true; b.pop = 0.15; }
        }
        b.pop = Math.min(1, b.pop + dt * 3.2);
        const vis = b.active ? b.pop : 0.001;
        const bob = Math.sin(t * 2.0 + i * 1.7) * 0.18;
        dummy.position.set(b.pos.x, b.baseY + bob, b.pos.z);
        dummy.rotation.set(t * 0.7 + i, t * 1.1 + i * 0.7, 0);
        dummy.scale.setScalar(vis);
        dummy.updateMatrix();
        boxMesh.setMatrixAt(i, dummy.matrix);
        // glow spread flat on the road under the box (a vertical quad reads as a hard slab)
        dummy.position.y = b.baseY - 1.0;
        dummy.rotation.set(-Math.PI / 2, 0, t * 0.4);
        dummy.scale.set(vis, vis, vis);
        dummy.updateMatrix();
        glowMesh.setMatrixAt(i, dummy.matrix);
      }
      boxMesh.instanceMatrix.needsUpdate = true;
      glowMesh.instanceMatrix.needsUpdate = true;
    }

    function pickup(pos, radius) {
      const r = radius || 1.9;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (!b.active) continue;
        const dx = b.pos.x - pos.x, dz = b.pos.z - pos.z, dy = (b.baseY - pos.y) * 0.5;
        if (dx * dx + dz * dz + dy * dy < r * r) {
          b.active = false;
          b.respawn = 2.6;
          b.pop = 0.001;
          effects.ring(new V3(b.pos.x, b.pos.y, b.pos.z), 0xff7ae8, 4.5);
          effects.emitSparks(new V3(b.pos.x, b.pos.y, b.pos.z), 16, { speed: 9, color: [1, 0.55, 0.95] });
          return i;
        }
      }
      return -1;
    }

    function update(dt, racers, onHit) {
      const t = performance.now() / 1000;
      updateBoxes(dt, t);

      // traps
      for (let i = traps.length - 1; i >= 0; i--) {
        const tr = traps[i];
        tr.life -= dt;
        tr.armed -= dt;
        tr.mesh.rotation.y += dt * (tr.kind === 'oil' ? 0.1 : 1.6);
        if (tr.kind !== 'oil') tr.mesh.position.y += Math.sin(t * 6 + i) * 0.0016;
        let consumed = false;
        if (tr.armed <= 0) {
          for (const rc of racers) {
            if (!rc.alive || rc.id === tr.ownerId) continue;
            const dx = rc.pos.x - tr.pos.x, dz = rc.pos.z - tr.pos.z;
            if (dx * dx + dz * dz < tr.radius * tr.radius) {
              onHit(rc, tr.kind, tr.ownerId);
              consumed = true;
              break;
            }
          }
        }
        if (consumed || tr.life <= 0) {
          trapGroup.remove(tr.mesh);
          traps.splice(i, 1);
        }
      }

      // rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.life -= dt;
        // homing: pick the closest racer ahead of the nose, re-acquired every 0.25 s
        r.seek -= dt;
        if (r.seek <= 0) {
          r.seek = 0.25;
          let best = null, bestD = 1e9;
          for (const rc of racers) {
            if (!rc.alive || rc.id === r.ownerId) continue;
            const dx = rc.pos.x - r.pos.x, dz = rc.pos.z - r.pos.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 120 || dist < 0.5) continue;
            const fwd = (dx * r.dir.x + dz * r.dir.z) / dist;
            if (fwd < -0.15) continue;
            const score = dist * (1.6 - fwd);
            if (score < bestD) { bestD = score; best = rc; }
          }
          r.targetId = best ? best.id : null;
        }
        if (r.targetId != null) {
          const tgt = racers.find((rc) => rc.id === r.targetId && rc.alive);
          if (tgt) {
            const dx = tgt.pos.x - r.pos.x, dz = tgt.pos.z - r.pos.z;
            const dl = Math.hypot(dx, dz) || 1;
            const want = new V3(dx / dl, 0, dz / dl);
            r.dir.lerp(want, Math.min(1, 5.2 * dt)).normalize();
          }
        }
        r.pos.x += r.dir.x * r.speed * dt;
        r.pos.z += r.dir.z * r.speed * dt;
        r.mesh.position.copy(r.pos);
        r.mesh.quaternion.setFromUnitVectors(new V3(0, 0, 1), r.dir);
        if (Math.random() < 0.85) {
          effects.emitSparks(r.pos, 2, { speed: 4, color: [1, 0.45, 0.2] });
        }
        let hit = false;
        for (const rc of racers) {
          if (!rc.alive || rc.id === r.ownerId) continue;
          const dx = rc.pos.x - r.pos.x, dz = rc.pos.z - r.pos.z;
          if (dx * dx + dz * dz < 2.1 * 2.1) {
            onHit(rc, 'rocket', r.ownerId);
            effects.ring(r.pos.clone(), 0xff7a3d, 6);
            effects.flash(r.pos.clone(), 0xffa14a, 140, 60);
            hit = true;
            break;
          }
        }
        if (hit || r.life <= 0) {
          group.remove(r.mesh);
          rockets.splice(i, 1);
        }
      }

      // EMP shocks
      for (let i = shocks.length - 1; i >= 0; i--) {
        const s = shocks[i];
        s.t += dt;
        const k = Math.min(1, s.t / 0.42);
        s.radius = s.maxR * k;
        s.mesh.scale.set(s.radius, 1, s.radius);
        s.mesh.material.opacity = 0.85 * (1 - k * 0.55);
        if (s.dome) {
          s.dome.scale.setScalar(Math.max(0.4, s.radius * 0.72));
          s.dome.material.opacity = 0.2 * (1 - k);
        }
        for (const rc of racers) {
          if (!rc.alive || rc.id === s.ownerId || s.hit.has(rc.id)) continue;
          const dx = rc.pos.x - s.mesh.position.x, dz = rc.pos.z - s.mesh.position.z;
          if (dx * dx + dz * dz <= s.radius * s.radius) {
            s.hit.add(rc.id);
            onHit(rc, 'emp', s.ownerId);
          }
        }
        if (s.t > 1.1) {
          group.remove(s.mesh);
          if (s.dome) group.remove(s.dome);
          s.mesh.material.dispose();
          shocks.splice(i, 1);
        }
      }
    }

    function destroy() {
      scene.remove(group);
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material.dispose) o.material.dispose();
      });
      traps.length = 0; rockets.length = 0; shocks.length = 0;
    }

    return {
      group, boxes, traps, rockets, shocks,
      pickup, dropTrap, launchRocket, emp, makeShieldMesh, update, destroy
    };
  }

  VG.ITEMS = { DEFS, TABLE, roll, bucketFor, createWorld };
})();
