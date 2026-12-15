/* VELOCE GT — track generation: wet asphalt circuit, neon city / tunnel / coast */
(function () {
  const VG = window.VG;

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
      id: 'midnight-tunnel', name: 'MIDNIGHT TUNNEL', theme: 'tunnel', width: 15.5,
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
    }
  ];

  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();

  function buildCurve(def) {
    const pts = def.pts.map((p, i) => new THREE.Vector3(p[0], (def.h[i] || 0) * 2.2, p[1]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    return curve;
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
      const a = tmpV.copy(p).addScaledVector(r, -width / 2);
      const b = tmpV2.copy(p).addScaledVector(r, width / 2);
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
    // wedge: rises from 0 at -len/2 to h at +len/2
    const g = new THREE.BufferGeometry();
    const hw = w / 2, hl = len / 2;
    const v = [
      // bottom
      -hw, 0, -hl, hw, 0, -hl, hw, 0, hl, -hw, 0, hl,
      // top edge (rear raised)
      -hw, h, hl, hw, h, hl
    ];
    const vertices = [
      // ramp surface (front bottom -> top)
      -hw, 0, -hl, hw, 0, -hl, hw, h, hl,
      -hw, 0, -hl, hw, h, hl, -hw, h, hl,
      // left side
      -hw, 0, -hl, -hw, h, hl, -hw, 0, hl,
      // right side
      hw, 0, -hl, hw, 0, hl, hw, h, hl,
      // back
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
        samples.push({ idx:i, u, p: p.clone(), t: t.clone(), r: r.clone(), dist });
      }
    }
    const totalLen = samples[samples.length - 1].dist;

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
    map.anisotropy=4;
    roadMat.clearcoatNormalMap=bump;
    roadMat.clearcoatNormalScale=new THREE.Vector2(.12,.19);
    // Ribbon UV measures distance in 34 m lamp spans. Offset banks by half a span.
    roadMat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float lane=vMapUv.x/3.0;
        float phase=fract(vMapUv.y+step(lane,0.5)*0.5+0.5)-0.5;
        float edge=abs(lane-0.5)-0.38;
        float glint=exp(-edge*edge*76.0-phase*phase*22.0);
        float grazing=pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),3.0);
        outgoingLight+=vec3(.68,.84,1.)*glint*(.06+grazing*.55)*(1.0-roughnessFactor);
        #include <opaque_fragment>`);
    };
    const roadGeo = ribbon(curve, count, width, 0, 1 / 34);
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.receiveShadow = true;
    group.add(road);

    // shoulders / run-off (wider, darker, rougher)
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x0d0f14, roughness: 0.95, metalness: 0.1, side: THREE.DoubleSide
    });
    const shGeo = ribbon(curve, count, width + 26, -0.06, 1 / 40);
    const shoulder = new THREE.Mesh(shGeo, shoulderMat);
    shoulder.receiveShadow = true;
    group.add(shoulder);

    // curbs
    const curbMat = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide, color: 0xb8bcc4, roughness: 0.5, metalness: 0.2, emissive: 0x101418 });
    for (const side of [-1, 1]) {
      const cg = ribbon(curve, count*4, 1.5, 0.035, 1 / 10);
      // offset the ribbon: shift to side
      const pos = cg.attributes.position, colors=[];
      for (let i = 0; i < pos.count; i++) {
        const idx2 = Math.floor(i / 2);
        const s2={r:new THREE.Vector3().crossVectors(curve.getTangentAt(idx2/(count*4)),new THREE.Vector3(0,1,0)).normalize()};
        pos.setY(i,pos.getY(i)+[0,.045,.058,.045][idx2%4]);
        colors.push(...(idx2%8<4?[1,.025,.04]:[1,1,1]));
        pos.setX(i, pos.getX(i) + s2.r.x * side * (width / 2 + 0.75));
        pos.setZ(i, pos.getZ(i) + s2.r.z * side * (width / 2 + 0.75));
      }
      cg.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      cg.computeVertexNormals();
      const cm = new THREE.Mesh(cg, curbMat);
      cm.receiveShadow = true;
      group.add(cm);
    }

    // lane dashes + edge lines
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.85 });
    const dashGeo = new THREE.PlaneGeometry(0.34, 3.6);
    dashGeo.rotateX(-Math.PI / 2);
    const dashCount = Math.floor(totalLen / 11);
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const upY = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < dashCount; i++) {
      const s2 = samples[Math.floor((i / dashCount) * count) % count];
      q.setFromAxisAngle(upY, Math.atan2(s2.t.x, s2.t.z));
      m4.compose(
        new THREE.Vector3(s2.p.x, s2.p.y + 0.02, s2.p.z),
        q,
        new THREE.Vector3(1, 1, 1)
      );
      dashes.setMatrixAt(i, m4);
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.frustumCulled = false;
    group.add(dashes);

    // edge lines (glowing neon-ish)
    const edgeMat = new THREE.MeshBasicMaterial({ color: def.accent[0], transparent: true, opacity: 0.75 });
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

    /* ---------- environment per theme ---------- */
    const envRnd = VG.rng(def.id.length * 131 + 7);
    const accentMats = def.accent.map((c) => new THREE.MeshStandardMaterial({
      color: c, emissive: c, emissiveIntensity: 1.8, roughness: 0.4, metalness: 0.3
    }));

    // street lamps / guard poles along both sides
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.45, metalness: 0.9 });
    const lampTex = VG.softSprite('rgba(255,244,220,0.95)', 'rgba(255,220,160,0)', 1.4);
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 8.5, 6);
    const lampGeo = new THREE.PlaneGeometry(5.4, 3.0);
    const lampEvery = 34;
    const lampN = Math.ceil(totalLen / lampEvery) * 2;
    const banks=new THREE.InstancedMesh(new THREE.BoxGeometry(4,.76,.22),
      new THREE.MeshBasicMaterial({color:new THREE.Color(3.2,4,5)}),lampN);
    group.add(banks);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampN);
    let pi = 0;
    for (let d = 0; d < totalLen; d += lampEvery) {
      for (const side of [-1, 1]) {
        const s2 = sAt(d + (side > 0 ? 0 : lampEvery / 2));
        const lat = side * (width / 2 + 6.4);
        const px = s2.p.x + s2.r.x * lat, pz = s2.p.z + s2.r.z * lat;
        m4.compose(new THREE.Vector3(px, s2.p.y + 4.2, pz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
        poles.setMatrixAt(pi++, m4);
        // lamp glow
        const glowM = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({
          map: lampTex, color: 0xffe6b8, transparent: true, opacity: 0.3,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        }));
        glowM.position.set(px + s2.r.x * -side * 2.2, s2.p.y + 7.0, pz + s2.r.z * -side * 2.2);
        glowM.lookAt(s2.p.x, s2.p.y + 2, s2.p.z);
        glowM.updateMatrix();
        banks.setMatrixAt(pi-1,glowM.matrix);
        group.add(glowM);
      }
    }
    poles.instanceMatrix.needsUpdate = true;
    poles.castShadow = false;
    group.add(poles);

    // guardrails: posts + rail ribbon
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

    /* ---------- theme props ---------- */
    const buildings = [];
    function addBuilding(x, z, w, h, d, hue) {
      buildings.push({ x, z, w, h, d, hue });
    }

    if (def.theme === 'city' || def.theme === 'coast') {
      const bCount = def.theme === 'city' ? 150 : 90;
      for (let i = 0; i < bCount; i++) {
        const s2 = samples[Math.floor(envRnd() * count)];
        const side = envRnd() > 0.5 ? 1 : -1;
        const lat = side * (width / 2 + 26 + envRnd() * 90);
        const x = s2.p.x + s2.r.x * lat;
        const z = s2.p.z + s2.r.z * lat;
        const h = def.theme === 'city' ? 18 + envRnd() * 95 : 12 + envRnd() * 55;
        const w = 10 + envRnd() * 16, d = 10 + envRnd() * 16;
        addBuilding(x, z, w, h, d, envRnd());
      }
    }

    if (buildings.length) {
      const facadeTextures = [VG.facadeTexture(1), VG.facadeTexture(2), VG.facadeTexture(3)];
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x11141c, roughness: 0.62, metalness: 0.5,
        emissive: 0xffffff, emissiveIntensity: 0.0, envMapIntensity: 0.8,
        map: null
      });
      // one instanced mesh per facade texture
      for (let ti = 0; ti < facadeTextures.length; ti++) {
        const subset = buildings.filter((b, i) => i % facadeTextures.length === ti);
        const im = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({
          color: 0x0e1119, roughness: 0.55, metalness: 0.55,
          emissiveMap: facadeTextures[ti], emissive: 0xffffff, emissiveIntensity: 1.1,
          map: facadeTextures[ti], envMapIntensity: 1.0
        }), subset.length);
        subset.forEach((b, i) => {
          m4.compose(
            new THREE.Vector3(b.x, b.h / 2 - 1, b.z),
            new THREE.Quaternion().setFromAxisAngle(upY, envRnd() * 3.14),
            new THREE.Vector3(b.w, b.h, b.d)
          );
          im.setMatrixAt(i, m4);
        });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = false; im.receiveShadow = false;
        group.add(im);
      }
    }

    if (def.theme === 'tunnel') {
      // open-top neon underpass: tall panelled walls, glowing ribs over the road
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0x39415a, roughness: 0.42, metalness: 0.75,
        emissive: 0x0e1730, emissiveIntensity: 1.0
      });
      const wallH = 6.6, wallOff = width / 2 + 7.5;
      for (const side of [-1, 1]) {
        const verts = [], vi = [];
        for (let i = 0; i < count; i++) {
          const s2 = samples[i];
          const x = s2.p.x + s2.r.x * side * wallOff;
          const z = s2.p.z + s2.r.z * side * wallOff;
          verts.push(x, s2.p.y - 0.4, z, x, s2.p.y + wallH, z);
        }
        for (let i = 0; i < count; i++) {
          const a = i * 2, b = i * 2 + 1, c = ((i + 1) % count) * 2, d = ((i + 1) % count) * 2 + 1;
          if (side > 0) vi.push(a, c, b, b, c, d); else vi.push(a, b, c, b, d, c);
        }
        const vgeo = new THREE.BufferGeometry();
        vgeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        vgeo.setIndex(vi);
        vgeo.computeVertexNormals();
        group.add(new THREE.Mesh(vgeo, wallMat));
        // horizontal copings give the wall scale
        for (const hy of [0.9, 3.2, 5.4]) {
          const coping = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 8), new THREE.MeshStandardMaterial({
            color: 0x8c98b5, roughness: 0.3, metalness: 1.0, emissive: 0x101a30, emissiveIntensity: 0.6
          }));
          for (let d = 0; d < totalLen; d += 8) {
            const s2 = sAt(d + 4);
            const latS = side * (wallOff - 0.2);
            coping.position.set(s2.p.x + s2.r.x * latS, s2.p.y + hy, s2.p.z + s2.r.z * latS);
            coping.rotation.y = Math.atan2(s2.t.x, s2.t.z);
            group.add(coping.clone());
          }
        }
      }
      // neon strips along both walls (two heights)
      const stripGeo = new THREE.BoxGeometry(0.18, 0.28, 6.4);
      const glowPlaneGeo = new THREE.PlaneGeometry(4.5, 12);
      for (let d = 0; d < totalLen; d += 12) {
        const s2 = sAt(d);
        for (const side of [-1, 1]) {
          const mat = accentMats[Math.floor(envRnd() * accentMats.length)];
          for (const hy of [1.15, 4.5]) {
            const st = new THREE.Mesh(stripGeo, mat);
            const latS = side * (wallOff - 0.35);
            st.position.set(s2.p.x + s2.r.x * latS, s2.p.y + hy, s2.p.z + s2.r.z * latS);
            st.rotation.y = Math.atan2(s2.t.x, s2.t.z);
            group.add(st);
          }
          // wet wall glow on the road edge
          const glow = new THREE.Mesh(glowPlaneGeo, new THREE.MeshBasicMaterial({
            map: poolTex, color: def.accent[Math.floor(envRnd() * def.accent.length)],
            transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false
          }));
          glow.position.set(s2.p.x + s2.r.x * side * (width / 2 - 0.5), s2.p.y + 0.02, s2.p.z + s2.r.z * side * (width / 2 - 0.5));
          glow.rotation.x = -Math.PI / 2;
          glow.rotation.z = Math.atan2(s2.t.x, s2.t.z);
          group.add(glow);
        }
      }
      // ribs over the road every 24 m
      const ribMat = new THREE.MeshStandardMaterial({ color: 0x2b3247, roughness: 0.35, metalness: 0.9 });
      for (let d = 0; d < totalLen; d += 24) {
        const s2 = sAt(d);
        const rib = new THREE.Group();
        const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 15, 0.85, 0.7), ribMat);
        beam.position.set(0, 7.4, 0);
        rib.add(beam);
        const tube = new THREE.Mesh(new THREE.BoxGeometry(width + 15, 0.3, 0.22), accentMats[Math.floor(envRnd() * accentMats.length)]);
        tube.position.set(0, 6.8, 0.42);
        rib.add(tube);
        for (const sx of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.6, 0.5), ribMat);
          post.position.set(sx * (width / 2 + 4.2), 3.8, 0);
          rib.add(post);
        }
        rib.position.copy(s2.p);
        rib.rotation.y = Math.atan2(s2.t.x, s2.t.z);
        group.add(rib);
        // light wash under the rib
        const wash = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.8, 16), new THREE.MeshBasicMaterial({
          map: poolTex, color: 0xbfe0ff, transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false
        }));
        wash.position.set(s2.p.x, s2.p.y + 0.02, s2.p.z);
        wash.rotation.x = -Math.PI / 2;
        wash.rotation.z = Math.atan2(s2.t.x, s2.t.z);
        group.add(wash);
      }
    }

    if (def.theme === 'coast') {
      // ocean
      const oceanGeo = new THREE.PlaneGeometry(2600, 2600, 60, 60);
      const pos = oceanGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        pos.setZ(i, Math.sin(x * 0.02) * 1.2 + Math.cos(y * 0.017) * 1.4);
      }
      oceanGeo.computeVertexNormals();
      const ocean = new THREE.Mesh(oceanGeo, new THREE.MeshPhysicalMaterial({
        color: 0x061426, roughness: 0.14, metalness: 0.85, clearcoat: 1,
        clearcoatRoughness: 0.08, envMapIntensity: 1.4
      }));
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(60, -2.4, 120);
      group.add(ocean);
      // distant skyline silhouettes
      const skyMat = new THREE.MeshBasicMaterial({ color: 0x0a1230 });
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * Math.PI * 2;
        const r = 620 + envRnd() * 320;
        const h = 30 + envRnd() * 120;
        const w = 20 + envRnd() * 40;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), skyMat);
        b.position.set(Math.cos(a) * r + 60, h / 2 - 3, Math.sin(a) * r + 120);
        group.add(b);
      }
      // pier posts
      const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.9, metalness: 0.1 });
      for (let d = 0; d < totalLen; d += 17) {
        const s2 = sAt(d);
        const side = envRnd() > 0.5 ? 1 : -1;
        const lat = side * (width / 2 + 7 + envRnd() * 5);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 2.6, 6), postMat);
        p.position.set(s2.p.x + s2.r.x * lat, s2.p.y - 0.6, s2.p.z + s2.r.z * lat);
        group.add(p);
      }
    }

    // neon billboards / signs near the track
    const signTex = [VG.bannerTexture('VELOCE', 'GT'), VG.bannerTexture('NITRO', 'PERFECT'), VG.bannerTexture('SPEED', 'ZONE')];
    for (let i = 0; i < 14; i++) {
      const s2 = samples[Math.floor(envRnd() * count)];
      const side = envRnd() > 0.5 ? 1 : -1;
      const lat = side * (width / 2 + 9 + envRnd() * 12);
      const t = signTex[i % signTex.length];
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 1, side: THREE.DoubleSide });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), mat);
      sign.position.set(s2.p.x + s2.r.x * lat, s2.p.y + 6.5 + envRnd() * 5, s2.p.z + s2.r.z * lat);
      sign.lookAt(s2.p.x, s2.p.y + 3, s2.p.z);
      group.add(sign);
    }

    /* ---------- start gate ---------- */
    const gate = new THREE.Group();
    const gateTex = VG.bannerTexture('VELOCE GT', 'START / FINISH');
    const gMat = new THREE.MeshBasicMaterial({ map: gateTex, side: THREE.DoubleSide });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(width + 4, 3.2), gMat);
    banner.rotation.y=Math.PI; banner.position.y = 8.4;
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
    const rampSpecs = [
      { at: 0.16, lat: 0.0 },
      { at: 0.47, lat: -width * 0.18 },
      { at: 0.78, lat: width * 0.18 }
    ];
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
      // side rails of ramp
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

    // s lookup helper
    function sAt(d) {
      const idx = VG.clamp(Math.floor((d / totalLen) * count), 0, count - 1);
      return samples[idx];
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
      def, group, curve, samples, count, totalLen, width, ramps, obstacles,
      sAt, nearest, infoAt, startPos: samples[0].p.clone(), startDir: samples[0].t.clone()
    };
  };
})();
