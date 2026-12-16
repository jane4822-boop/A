/* VELOCE GT — track generation: wet asphalt circuits, six themed city routes */
(function () {
  const VG = window.VG;

  /* Six circuits. `theme` selects the environment builder in js/city.js. */
  VG.TRACKS = [
    {
      id: 'neon-harbor', name: 'NEON HARBOR', theme: 'coast', width: 17,
      sub: '해안 · 네온 부두', sky: [0x050814, 0x1b2b5c, 0x7a3f8f], fog: 0x0a1024,
      accent: [0x00e5ff, 0xff2fd0, 0xffd34d], laps: 3,
      pts: [
        [0, 0], [120, -18], [235, 12], [300, 90], [268, 178], [176, 214],
        [96, 268], [6, 244], [-70, 292], [-168, 260], [-232, 176], [-206, 88],
        [-268, 12], [-212, -70], [-108, -104], [-14, -78]
      ],
      h: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 0, 0]
    },
    {
      id: 'midnight-tunnel', name: 'MIDNIGHT TUNNEL', theme: 'tunnel', width: 16,
      sub: '지하 터널 · 네온 아치', sky: [0x02030a, 0x0a1030, 0x1c0f3a], fog: 0x05070f,
      accent: [0xff2f6d, 0x2f8bff, 0x00ffc4], laps: 3,
      pts: [
        [0, 0], [150, 0], [230, 40], [250, 140], [190, 208], [96, 214],
        [30, 268], [-60, 260], [-96, 176], [-40, 108], [-86, 30], [-40, -60],
        [40, -84], [20, -8]
      ],
      h: [0, 1, 2, 2, 1, 0, -1, -2, -1, 0, 1, 1, 0, 0]
    },
    {
      id: 'downtown-grid', name: 'DOWNTOWN GRID', theme: 'city', width: 18,
      sub: '다운타운 · 빗길 스카이라인', sky: [0x06070f, 0x29184a, 0xb44a7a], fog: 0x140f22,
      accent: [0xffb400, 0xff3b6b, 0x6a5cff], laps: 3,
      pts: [
        [0, 0], [190, 0], [196, 120], [110, 150], [110, 250], [10, 258],
        [-30, 190], [-130, 200], [-176, 120], [-120, 60], [-176, -20], [-100, -70],
        [-20, -50]
      ],
      h: [0, 0, 1, 1, 2, 2, 1, 1, 0, 0, -1, -1, 0]
    },
    {
      id: 'sky-bridge', name: 'SKY BRIDGE', theme: 'bridge', width: 20,
      sub: '해상 사장교 · 새벽 고속', sky: [0x0a0f22, 0x2c3a66, 0xff8a5c], fog: 0x1a2440,
      accent: [0x66e0ff, 0xff9a5c, 0xfff1c9], laps: 3,
      pts: [
        [0, 0], [210, -30], [400, 20], [520, 140], [500, 290], [380, 390],
        [210, 420], [80, 360], [-20, 250], [-120, 130], [-150, 10], [-70, -70]
      ],
      h: [6, 6.6, 7.4, 7.8, 7.2, 6.4, 6, 6.4, 7.0, 7.4, 6.8, 6.2]
    },
    {
      id: 'neon-crossing', name: 'NEON CROSSING', theme: 'shibuya', width: 17,
      sub: '네온 교차로 · 벚꽃 도심', sky: [0x0a0418, 0x3a1550, 0xff6a9c], fog: 0x1c0e2a,
      accent: [0xff2f9d, 0x00e5ff, 0xffd34d], laps: 3,
      pts: [
        [0, 0], [150, -10], [190, 70], [120, 110], [150, 190], [60, 230],
        [-30, 190], [-10, 110], [-110, 120], [-160, 50], [-110, -20], [-40, -60]
      ],
      h: [0, 0, 0.4, 0.6, 0.6, 0.2, 0, 0, 0.2, 0.4, 0.2, 0]
    },
    {
      id: 'canyon-run', name: 'CANYON RUN', theme: 'canyon', width: 15.5,
      sub: '협곡 · 절벽 서킷', sky: [0x1a0d1c, 0x7a3a28, 0xffb066], fog: 0x3a2018,
      accent: [0xffa14a, 0xff5a3c, 0xffe2a8], laps: 3,
      pts: [
        [0, 0], [190, -20], [340, 60], [380, 190], [300, 300], [160, 330],
        [70, 420], [-60, 410], [-150, 320], [-110, 210], [-210, 130], [-170, 0],
        [-60, -60]
      ],
      h: [0, 2, 4, 6, 5, 3, 2, 0, -1, 0, 2, 3, 1]
    }
  ];

  function buildCurve(def) {
    const base = def.baseY || 0;
    const pts = def.pts.map((p, i) => new THREE.Vector3(p[0], base + (def.h[i] || 0) * 2.2, p[1]));
    return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  }

  // Build a road ribbon strip along the curve.
  function ribbon(curve, count, width, yOff, uvScale) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 2 * 3);
    const uv = new Float32Array(count * 2 * 2);
    const nor = new Float32Array(count * 2 * 3);
    const idx = [];
    const up = new THREE.Vector3(0, 1, 0);
    let dist = 0;
    const prev = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const u = i / count;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, up).normalize();
      if (i > 0) dist += p.distanceTo(prev);
      prev.copy(p);
      const a = p.clone().addScaledVector(r, -width / 2);
      const b = p.clone().addScaledVector(r, width / 2);
      pos[i * 6 + 0] = a.x; pos[i * 6 + 1] = a.y + yOff; pos[i * 6 + 2] = a.z;
      pos[i * 6 + 3] = b.x; pos[i * 6 + 4] = b.y + yOff; pos[i * 6 + 5] = b.z;
      uv[i * 4 + 0] = 0; uv[i * 4 + 1] = dist * uvScale;
      uv[i * 4 + 2] = 1; uv[i * 4 + 3] = dist * uvScale;
      nor[i * 6 + 0] = 0; nor[i * 6 + 1] = 1; nor[i * 6 + 2] = 0;
      nor[i * 6 + 3] = 0; nor[i * 6 + 4] = 1; nor[i * 6 + 5] = 0;
    }
    for (let i = 0; i < count; i++) {
      const n = (i + 1) % count;
      const a = i * 2, b = i * 2 + 1, c = n * 2, d = n * 2 + 1;
      idx.push(a, c, b, b, c, d);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function rampGeometry(w, len, h) {
    const g = new THREE.BufferGeometry();
    const hw = w / 2, hl = len / 2;
    const vertices = [
      -hw, 0, -hl, hw, 0, -hl, hw, h, hl,
      -hw, 0, -hl, hw, h, hl, -hw, h, hl,
      -hw, 0, -hl, -hw, h, hl, -hw, 0, hl,
      hw, 0, -hl, hw, 0, hl, hw, h, hl,
      -hw, h, hl, hw, h, hl, hw, 0, hl,
      -hw, h, hl, hw, 0, hl, -hw, 0, hl
    ];
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    return g;
  }

  VG.buildTrack = function (trackId) {
    const def = VG.TRACKS.find((t) => t.id === trackId) || VG.TRACKS[0];
    const curve = buildCurve(def);
    const length = curve.getLength();
    const count = Math.max(600, Math.round(length / 2.6));
    const width = def.width;
    const group = new THREE.Group();
    group.name = 'track-' + def.id;

    const rnd = VG.rng(def.id.length * 7919 + 13);
    const samples = [];
    {
      const up = new THREE.Vector3(0, 1, 0);
      let dist = 0;
      let prev = curve.getPointAt(0);
      for (let i = 0; i < count; i++) {
        const u = i / count;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u).normalize();
        const r = new THREE.Vector3().crossVectors(t, up).normalize();
        if (i > 0) dist += p.distanceTo(prev);
        prev = p;
        samples.push({ u, p: p.clone(), t: t.clone(), r: r.clone(), dist });
      }
    }
    const totalLen = samples[samples.length - 1].dist;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const upY = new THREE.Vector3(0, 1, 0);

    function sAt(d) {
      const idx = VG.clamp(Math.floor((d / totalLen) * count), 0, count - 1);
      return samples[idx];
    }

    // horizontal ribbon offset sideways from the racing line
    function addRibbon(w, latPos, yOff, mat, uvScale) {
      const g = ribbon(curve, count, w, 0, uvScale);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const idx2 = Math.floor(i / 2) % count;
        const s2 = samples[idx2];
        pos.setX(i, pos.getX(i) + s2.r.x * latPos);
        pos.setZ(i, pos.getZ(i) + s2.r.z * latPos);
        pos.setY(i, pos.getY(i) + yOff);
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    }

    /* ---------- road surface ---------- */
    const map = VG.asphaltTexture();
    const rough = VG.wetRoughnessTexture();
    const bump = VG.bumpNormalTexture();
    map.repeat.set(3, 1); rough.repeat.set(2.5, 1); bump.repeat.set(6, 2);
    const roadMat = new THREE.MeshPhysicalMaterial({
      map,
      roughnessMap: rough,
      normalMap: bump,
      normalScale: new THREE.Vector2(0.26, 0.26),
      color: 0x8d97a7,
      roughness: 0.5,
      metalness: 0.4,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.6,
      side: THREE.DoubleSide
    });
    const roadGeo = ribbon(curve, count, width, 0, 1 / 34);
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.receiveShadow = true;
    group.add(road);

    // shoulders / run-off
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x0d0f14, roughness: 0.95, metalness: 0.1, side: THREE.DoubleSide
    });
    const shGeo = ribbon(curve, count, width + 17, -0.06, 1 / 40);
    const shoulder = new THREE.Mesh(shGeo, shoulderMat);
    shoulder.receiveShadow = true;
    group.add(shoulder);

    // curbs
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.5, metalness: 0.2, emissive: 0x101418 });
    for (const side of [-1, 1]) {
      const cg = ribbon(curve, count, 1.5, 0.035, 1 / 10);
      const pos = cg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const idx2 = Math.floor(i / 2);
        const s2 = samples[idx2 % count];
        pos.setX(i, pos.getX(i) + s2.r.x * side * (width / 2 + 0.75));
        pos.setZ(i, pos.getZ(i) + s2.r.z * side * (width / 2 + 0.75));
      }
      const cm = new THREE.Mesh(cg, curbMat);
      cm.receiveShadow = true;
      group.add(cm);
    }

    // lane dashes
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.9 });
    const dashGeo = new THREE.PlaneGeometry(0.30, 3.6);
    dashGeo.rotateX(-Math.PI / 2);
    const dashCount = Math.floor(totalLen / 11) * 2;
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    for (let i = 0; i < dashCount; i++) {
      const s2 = samples[Math.floor((i / dashCount) * count) % count];
      const lane = i % 2 ? 1 : -1;
      q.setFromAxisAngle(upY, Math.atan2(s2.t.x, s2.t.z));
      m4.compose(
        new THREE.Vector3(s2.p.x + s2.r.x * lane * width * 0.24, s2.p.y + 0.022, s2.p.z + s2.r.z * lane * width * 0.24),
        q,
        new THREE.Vector3(1, 1, 1)
      );
      dashes.setMatrixAt(i, m4);
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.frustumCulled = false;
    group.add(dashes);

    // edge lines
    const edgeMat = new THREE.MeshBasicMaterial({ color: def.accent[0], transparent: true, opacity: 0.78 });
    for (const side of [-1, 1]) {
      const eg = ribbon(curve, count, 0.16, 0.03, 1);
      const pos = eg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const idx2 = Math.floor(i / 2);
        const s2 = samples[idx2 % count];
        pos.setX(i, pos.getX(i) + s2.r.x * side * (width / 2 - 0.22));
        pos.setZ(i, pos.getZ(i) + s2.r.z * side * (width / 2 - 0.22));
      }
      const em = new THREE.Mesh(eg, edgeMat);
      group.add(em);
    }

    /* ---------- wet reflection pools ---------- */
    const poolTex = VG.softSprite('rgba(255,255,255,0.85)', 'rgba(255,255,255,0)', 1.6);
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    const poolCount = 90;
    for (let i = 0; i < poolCount; i++) {
      const s2 = samples[Math.floor(rnd() * count)];
      const lat = (rnd() - 0.5) * width * 0.86;
      const col = def.accent[Math.floor(rnd() * def.accent.length)];
      const mat = new THREE.MeshBasicMaterial({
        map: poolTex, color: col, transparent: true, opacity: 0.035 + rnd() * 0.08,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const m = new THREE.Mesh(poolGeo, mat);
      m.position.set(s2.p.x + s2.r.x * lat, s2.p.y + 0.012, s2.p.z + s2.r.z * lat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.atan2(s2.t.x, s2.t.z);
      m.scale.set(1.6 + rnd() * 1.8, 5 + rnd() * 8, 1);
      group.add(m);
    }

    /* ---------- environment ---------- */
    const accentMats = def.accent.map((c) => new THREE.MeshStandardMaterial({
      color: c, emissive: c, emissiveIntensity: 1.8, roughness: 0.4, metalness: 0.3
    }));
    let cx = 0, cz = 0;
    for (const s of samples) { cx += s.p.x; cz += s.p.z; }
    cx /= samples.length; cz /= samples.length;

    // guardrail (every theme keeps a rail on the outside)
    const railMat = new THREE.MeshStandardMaterial({ color: 0x6f7a8a, roughness: 0.35, metalness: 0.95 });
    for (const side of [-1, 1]) {
      const rg = ribbon(curve, count, 0.22, 0.0, 1);
      const pos = rg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const idx2 = Math.floor(i / 2);
        const s2 = samples[idx2 % count];
        pos.setX(i, pos.getX(i) + s2.r.x * side * (width / 2 + 3.2));
        pos.setZ(i, pos.getZ(i) + s2.r.z * side * (width / 2 + 3.2));
        pos.setY(i, pos.getY(i) + 0.75);
      }
      const rm = new THREE.Mesh(rg, railMat);
      group.add(rm);
    }

    // city / street furniture / theme landmarks (js/city.js)
    if (VG.CITY) {
      VG.CITY.build({
        group, def, samples, count, totalLen, width, rnd, accentMats, m4, q, upY,
        sAt, addRibbon, center: { x: cx, y: 0, z: cz }
      });
    }

    /* ---------- start gate ---------- */
    const gate = new THREE.Group();
    const gateTex = VG.bannerTexture('VELOCE GT', 'START / FINISH');
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(width + 4, 3.2),
      new THREE.MeshBasicMaterial({ map: gateTex, side: THREE.DoubleSide, toneMapped: false }));
    banner.position.y = 8.4;
    gate.add(banner);
    const gPoleMat = new THREE.MeshStandardMaterial({ color: 0x22262f, roughness: 0.4, metalness: 0.9 });
    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9, 0.8), gPoleMat);
      pole.position.set(sx * (width / 2 + 1.6), 4.5, 0);
      gate.add(pole);
    }
    const s0 = samples[0];
    gate.position.copy(s0.p);
    gate.rotation.y = Math.atan2(s0.t.x, s0.t.z);
    group.add(gate);

    /* ---------- ramps ---------- */
    const ramps = [];
    const rampSpecs = def.theme === 'bridge'
      ? [{ at: 0.12, lat: 0.0 }, { at: 0.38, lat: -width * 0.2 }, { at: 0.62, lat: width * 0.2 }, { at: 0.86, lat: 0 }]
      : [{ at: 0.16, lat: 0.0 }, { at: 0.47, lat: -width * 0.18 }, { at: 0.78, lat: width * 0.18 }];
    const chevTex = VG.chevronTexture();
    for (const spec of rampSpecs) {
      const d = totalLen * spec.at;
      const s2 = sAt(d);
      const rw = 7.5, rl = 9, rh = 2.1;
      const geo = rampGeometry(rw, rl, rh);
      const mat = new THREE.MeshStandardMaterial({
        map: chevTex, color: 0xffffff, roughness: 0.45, metalness: 0.5,
        emissive: 0xffcc22, emissiveIntensity: 0.25, side: THREE.DoubleSide
      });
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true; m.receiveShadow = true;
      const px = s2.p.x + s2.r.x * spec.lat;
      const pz = s2.p.z + s2.r.z * spec.lat;
      m.position.set(px, s2.p.y, pz);
      m.rotation.y = Math.atan2(s2.t.x, s2.t.z);
      group.add(m);
      ramps.push({
        dist: d, lat: spec.lat, width: rw, len: rl, height: rh,
        pos: new THREE.Vector3(px, s2.p.y, pz), dir: s2.t.clone(), right: s2.r.clone(), mesh: m
      });
    }

    /* ---------- destructible obstacles ---------- */
    const obstacles = [];
    const obRnd = VG.rng(303);
    const oSpecs = [];
    for (let i = 0; i < 26; i++) {
      const d = 90 + (totalLen - 180) * (i / 26) + obRnd() * 30;
      const side = obRnd() > 0.5 ? 1 : -1;
      const lat = side * (width * (0.16 + obRnd() * 0.26));
      const type = ['barrier', 'cone', 'drum'][Math.floor(obRnd() * 3)];
      oSpecs.push({ d, lat, type });
    }
    const obMats = {
      barrier: new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.45, metalness: 0.3, emissive: 0x22080a, emissiveIntensity: 0.4 }),
      cone: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.5, metalness: 0.1, emissive: 0xff3300, emissiveIntensity: 0.35 }),
      drum: new THREE.MeshStandardMaterial({ color: 0x2f6bff, roughness: 0.4, metalness: 0.6, emissive: 0x001a55, emissiveIntensity: 0.5 })
    };
    for (const spec of oSpecs) {
      const s2 = sAt(spec.d);
      let mesh, rad, hgt;
      if (spec.type === 'barrier') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.42), obMats.barrier);
        rad = 1.2; hgt = 1.0;
      } else if (spec.type === 'cone') {
        mesh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 10), obMats.cone);
        rad = 0.5; hgt = 0.95;
      } else {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.05, 14), obMats.drum);
        rad = 0.6; hgt = 1.05;
      }
      mesh.castShadow = true;
      const px = s2.p.x + s2.r.x * spec.lat;
      const pz = s2.p.z + s2.r.z * spec.lat;
      mesh.position.set(px, s2.p.y + hgt / 2, pz);
      mesh.rotation.y = Math.atan2(s2.t.x, s2.t.z);
      group.add(mesh);
      obstacles.push({
        type: spec.type, pos: new THREE.Vector3(px, s2.p.y, pz), radius: rad, height: hgt,
        mesh, alive: true, dist: spec.d, lat: spec.lat
      });
    }

    /* ---------- item boxes ---------- */
    const itemBoxes = [];
    const boxClusters = Math.max(4, Math.round(totalLen / 200));
    for (let c = 0; c < boxClusters; c++) {
      const d = totalLen * ((c + 0.5) / boxClusters);
      const s2 = sAt(d);
      for (const lane of [-1, 0, 1]) {
        const lat = lane * width * 0.23;
        itemBoxes.push({
          pos: new THREE.Vector3(s2.p.x + s2.r.x * lat, s2.p.y + 1.15, s2.p.z + s2.r.z * lat),
          lat, dist: d, active: true, respawn: 0
        });
      }
    }

    function nearest(point, hint) {
      let best = -1, bestD = Infinity;
      const N = samples.length;
      if (hint === undefined || hint < 0) {
        const step = 4;
        for (let i = 0; i < N; i += step) {
          const dx = samples[i].p.x - point.x, dz = samples[i].p.z - point.z;
          const dd = dx * dx + dz * dz;
          if (dd < bestD) { bestD = dd; best = i; }
        }
        hint = best;
        bestD = Infinity;
      }
      const w = 16;
      for (let k = -w; k <= w; k++) {
        const i = (hint + k + N) % N;
        const dx = samples[i].p.x - point.x, dz = samples[i].p.z - point.z;
        const dd = dx * dx + dz * dz;
        if (dd < bestD) { bestD = dd; best = i; }
      }
      return best;
    }

    function infoAt(point, hint) {
      const i = nearest(point, hint);
      const s2 = samples[i];
      const dx = point.x - s2.p.x, dz = point.z - s2.p.z;
      const lat = dx * s2.r.x + dz * s2.r.z;
      const along = dx * s2.t.x + dz * s2.t.z;
      return {
        idx: i, lat, along, dist: s2.dist,
        progress: s2.dist / totalLen,
        height: s2.p.y, point: s2.p, tangent: s2.t, right: s2.r
      };
    }

    return {
      def, group, curve, samples, count, totalLen, width, ramps, obstacles, itemBoxes,
      sAt, nearest, infoAt, startPos: samples[0].p.clone(), startDir: samples[0].t.clone()
    };
  };
})();
