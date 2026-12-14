/* VELOCE GT — car catalogue + procedural vehicle models (clearcoat PBR) */
(function () {
  const VG = window.VG;

  const CARS = [
    {
      id: 'starter', name: 'VELOCE 180', tag: '스타터 스포츠 쿠페', price: 0,
      color: 0x14d6c4, accent: 0x9bfff2, cls: 'coupe',
      stats: { top: 0.62, accel: 0.60, grip: 0.62, nitro: 0.55 },
      desc: '가볍고 다루기 쉬운 2.0L 터보 쿠페. 드리프트 입문용.'
    },
    {
      id: 'aurelia', name: 'AURELIA V12', tag: '이탈리아 V12 미드십', price: 42000,
      color: 0xd81f2a, accent: 0xffd166, cls: 'super',
      stats: { top: 0.93, accel: 0.90, grip: 0.80, nitro: 0.86 },
      desc: '이탈리아 V12 슈퍼카 스타일. 최고속과 가속이 폭발적이지만 접지력은 까다롭다.'
    },
    {
      id: 'konig', name: 'KÖNIG 6RS', tag: '독일 리어엔진 스포츠', price: 36000,
      color: 0xcfd6dd, accent: 0x2b6cff, cls: 'sports',
      stats: { top: 0.84, accel: 0.82, grip: 0.94, nitro: 0.74 },
      desc: '리어엔진 독일 스포츠카 스타일. 코너 접지력이 최강.'
    },
    {
      id: 'godai', name: 'GODAI R35X', tag: '일본 GT-R 스타일', price: 39000,
      color: 0x2f4b6e, accent: 0x7fd8ff, cls: 'gt',
      stats: { top: 0.86, accel: 0.88, grip: 0.88, nitro: 0.82 },
      desc: 'AWD 일본 GT 스타일. 가속과 그립의 균형형.'
    },
    {
      id: 'meridian', name: 'MERIDIAN GT', tag: '독일 프론트엔진 GT', price: 34000,
      color: 0x15161a, accent: 0xffb400, cls: 'gtlong',
      stats: { top: 0.88, accel: 0.78, grip: 0.84, nitro: 0.80 },
      desc: '긴 휠베이스 프론트엔진 GT. 고속 안정성과 니트로 효율이 좋다.'
    },
    {
      id: 'tesseract', name: 'TESSERACT S', tag: '전기 하이퍼카', price: 58000,
      color: 0xf2f6ff, accent: 0x00fff0, cls: 'hyper',
      stats: { top: 0.97, accel: 0.99, grip: 0.86, nitro: 0.92 },
      desc: '전기 하이퍼카 스타일. 0-100 최강, 니트로 회복이 빠르다.'
    }
  ];
  VG.CARS = CARS;
  VG.carById = (id) => CARS.find((c) => c.id === id) || CARS[0];

  function taperBox(w, h, d, kx, kz, seg) {
    const g = new THREE.BoxGeometry(w, h, d, seg || 3, seg || 3, seg || 3);
    const pos = g.attributes.position;
    const half = h / 2;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i), z = pos.getZ(i);
      const ry = Math.abs(y) / half;               // 0 center .. 1 top/bottom
      const taperX = 1 - kx * ry * ry;
      const taperZ = 1 - kz * ry * ry;
      pos.setX(i, x * taperX);
      pos.setZ(i, z * taperZ);
    }
    g.computeVertexNormals();
    return g;
  }

  const shared = {};
  function wheelGeos() {
    if (!shared.wheel) {
      shared.tire = new THREE.CylinderGeometry(0.36, 0.36, 0.30, 22, 1);
      shared.tire.rotateZ(Math.PI / 2);
      shared.rim = new THREE.CylinderGeometry(0.22, 0.22, 0.315, 18, 1);
      shared.rim.rotateZ(Math.PI / 2);
      shared.spoke = new THREE.BoxGeometry(0.325, 0.30, 0.055);
      shared.disc = new THREE.CylinderGeometry(0.19, 0.19, 0.02, 16);
      shared.disc.rotateZ(Math.PI / 2);
      shared.tireMat = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.86, metalness: 0.05 });
      shared.rimMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa6, roughness: 0.24, metalness: 1.0 });
      shared.discMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.4, metalness: 0.9 });
      shared.glass = new THREE.MeshPhysicalMaterial({
        color: 0x0a1420, roughness: 0.05, metalness: 0.35, clearcoat: 1,
        clearcoatRoughness: 0.03, transparent: true, opacity: 0.72, envMapIntensity: 2.0
      });
      shared.carbon = new THREE.MeshPhysicalMaterial({ color: 0x101216, roughness: 0.36, metalness: 0.75, clearcoat: 0.6, clearcoatRoughness: 0.2 });
      shared.chrome = new THREE.MeshStandardMaterial({ color: 0xd9e2ec, roughness: 0.13, metalness: 1 });
      shared.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xcfefff, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.2 });
      shared.tail = null; // per-car
    }
    return shared;
  }
  VG.wheelGeos = wheelGeos;

  function buildWheel(steer) {
    const s = wheelGeos();
    const g = new THREE.Group();
    const t = new THREE.Mesh(s.tire, s.tireMat);
    t.castShadow = true;
    const r = new THREE.Mesh(s.rim, s.rimMat);
    const d = new THREE.Mesh(s.disc, s.discMat);
    g.add(t, r, d);
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Mesh(s.spoke, s.rimMat);
      sp.rotation.x = (i / 5) * Math.PI * 2;
      sp.position.x = 0.02;
      g.add(sp);
    }
    g.userData.steer = steer;
    return g;
  }

  // dimensions per class
  const DIMS = {
    coupe:   { L: 4.20, W: 1.90, bodyH: 0.56, cabinH: 0.60, cabinL: 1.90, cabinZ: -0.10, wheelR: 0.36, wheelbase: 2.55, wing: 0.35 },
    super:   { L: 4.70, W: 2.06, bodyH: 0.50, cabinH: 0.50, cabinL: 1.70, cabinZ: -0.15, wheelR: 0.36, wheelbase: 2.72, wing: 0.55 },
    sports:  { L: 4.50, W: 1.96, bodyH: 0.56, cabinH: 0.56, cabinL: 1.80, cabinZ: -0.25, wheelR: 0.36, wheelbase: 2.46, wing: 0.75 },
    gt:      { L: 4.66, W: 2.00, bodyH: 0.58, cabinH: 0.52, cabinL: 1.86, cabinZ: -0.18, wheelR: 0.37, wheelbase: 2.78, wing: 0.50 },
    gtlong:  { L: 4.90, W: 2.02, bodyH: 0.58, cabinH: 0.54, cabinL: 2.05, cabinZ: -0.22, wheelR: 0.37, wheelbase: 2.92, wing: 0.40 },
    hyper:   { L: 4.86, W: 2.10, bodyH: 0.48, cabinH: 0.48, cabinL: 1.72, cabinZ: -0.10, wheelR: 0.37, wheelbase: 2.86, wing: 0.62 }
  };

  VG.makeCar = function (def, opts) {
    opts = opts || {};
    const s = wheelGeos();
    const D = DIMS[def.cls] || DIMS.coupe;
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const paint = new THREE.MeshPhysicalMaterial({
      color: def.color,
      metalness: 0.88,
      roughness: 0.20,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.1
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: def.accent, emissive: def.accent, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x330000, emissive: 0xff2233, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.2
    });

    // lower body
    const lower = new THREE.Mesh(taperBox(D.W, D.bodyH, D.L, 0.12, 0.06, 4), paint);
    lower.position.y = D.bodyH / 2 + 0.18;
    lower.castShadow = true; lower.receiveShadow = true;
    body.add(lower);

    // upper body / hood wedge (front lower, rear higher)
    const upper = new THREE.Mesh(taperBox(D.W * 0.94, D.bodyH * 0.52, D.L * 0.92, 0.16, 0.12, 3), paint);
    upper.position.set(0, D.bodyH + 0.22, -0.05);
    upper.castShadow = true;
    body.add(upper);

    // cabin (greenhouse)
    const cabin = new THREE.Mesh(taperBox(D.W * 0.80, D.cabinH, D.cabinL, 0.34, 0.30, 4), s.glass);
    cabin.position.set(0, D.bodyH + 0.30 + D.cabinH / 2, D.cabinZ);
    cabin.castShadow = true;
    body.add(cabin);

    // roof strip (paint)
    const roof = new THREE.Mesh(taperBox(D.W * 0.60, 0.06, D.cabinL * 0.55, 0.02, 0.02, 2), paint);
    roof.position.set(0, D.bodyH + 0.30 + D.cabinH, D.cabinZ - 0.05);
    body.add(roof);

    // front splitter + rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(D.W * 0.98, 0.07, 0.62), s.carbon);
    splitter.position.set(0, 0.16, D.L / 2 - 0.16);
    body.add(splitter);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(D.W * 0.92, 0.14, 0.52), s.carbon);
    diffuser.position.set(0, 0.19, -D.L / 2 + 0.20);
    body.add(diffuser);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.42), s.carbon);
      fin.position.set(i * 0.22, 0.16, -D.L / 2 + 0.18);
      body.add(fin);
    }

    // side skirts
    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, D.L * 0.55), s.carbon);
      skirt.position.set(sx * (D.W / 2 - 0.05), 0.19, 0);
      body.add(skirt);
    }

    // rear wing
    if (D.wing > 0.1) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(D.W * 0.88, 0.05, 0.34), s.carbon);
      wing.position.set(0, D.bodyH + 0.18 + D.wing, -D.L / 2 + 0.22);
      wing.rotation.x = -0.12;
      body.add(wing);
      for (const sx of [-1, 1]) {
        const sup = new THREE.Mesh(new THREE.BoxGeometry(0.05, D.wing, 0.12), s.carbon);
        sup.position.set(sx * D.W * 0.34, D.bodyH + 0.18 + D.wing / 2, -D.L / 2 + 0.22);
        body.add(sup);
      }
    }

    // accent stripe on hood/roof
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, D.L * 0.86), accentMat);
    stripe.position.set(0, D.bodyH + 0.245, -0.02);
    stripe.material = new THREE.MeshStandardMaterial({ color: def.accent, emissive: def.accent, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.5 });
    body.add(stripe);

    // headlights (emissive) + beam glow cones
    const headMats = [];
    const headPositions = [];
    for (const sx of [-1, 1]) {
      const hm = s.head.clone();
      headMats.push(hm);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.10, 0.08), hm);
      hl.position.set(sx * (D.W * 0.32), D.bodyH + 0.06, D.L / 2 - 0.02);
      body.add(hl);
      headPositions.push(new THREE.Vector3(sx * (D.W * 0.32), D.bodyH + 0.06, D.L / 2));
    }
    // taillights
    const tailGroup = new THREE.Group();
    for (const sx of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(D.W * 0.30, 0.09, 0.06), tailMat);
      tl.position.set(sx * (D.W * 0.24), D.bodyH + 0.06, -D.L / 2 + 0.02);
      body.add(tl);
    }
    // center tail bar
    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(D.W * 0.44, 0.035, 0.05), tailMat);
    tlBar.position.set(0, D.bodyH + 0.13, -D.L / 2 + 0.02);
    body.add(tlBar);

    // wheels
    const wheels = [];
    const wheelZ = D.wheelbase / 2;
    const wheelX = D.W / 2 - 0.10;
    const wheelY = D.wheelR - 0.02;
    const axleZ = [wheelZ, -wheelZ];
    for (let i = 0; i < 2; i++) for (const sx of [-1, 1]) {
      const w = buildWheel(i === 0);
      w.position.set(sx * wheelX, wheelY, axleZ[i]);
      body.add(w);
      wheels.push(w);
      // fender arch highlight
      const arch = new THREE.Mesh(new THREE.TorusGeometry(D.wheelR + 0.06, 0.045, 6, 14, Math.PI), paint);
      arch.position.set(sx * wheelX, wheelY + 0.02, axleZ[i]);
      arch.rotation.y = Math.PI / 2;
      body.add(arch);
    }

    // underglow (soft radial pool under the car)
    const glowTex = VG.softSprite('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)', 1.8);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex, color: def.accent, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(D.W * 1.5, D.L * 1.05), glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.04;
    body.add(glow);

    // exhaust glow points (for flames during nitro)
    const exhausts = [];
    for (const sx of [-1, 1]) {
      const p = new THREE.Object3D();
      p.position.set(sx * 0.36, 0.26, -D.L / 2 - 0.02);
      body.add(p);
      exhausts.push(p);
    }

    root.userData = {
      def, dims: D, paint, tailMat, headMats, accentMat,
      wheels, headPositions, exhausts, glowMat, lower
    };
    return root;
  };
})();
