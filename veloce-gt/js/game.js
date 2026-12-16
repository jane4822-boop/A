/* VELOCE GT — main game: racing physics, rivals, nitro, camera, race flow */
(function () {
  const VG = window.VG;
  const V3 = THREE.Vector3;
  const PI = Math.PI;

  /* ------------------------------------------------------------------ */
  /* renderer / scene                                                     */
  /* ------------------------------------------------------------------ */
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, stencil: false, powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  const IS_PHONE = (window.matchMedia && window.matchMedia('(pointer:coarse)').matches) || window.innerWidth < 900;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.4, 3200);
  const lowQ = new URLSearchParams(location.search).get('q') === 'low' || IS_PHONE;
  const post = VG.Post(renderer, { samples: lowQ ? 0 : 4 });

  const hemi = new THREE.HemisphereLight(0x9fc8ff, 0x0a0d14, 0.75);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xbfd8ff, 2.1);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 260;
  moon.shadow.camera.left = -34;
  moon.shadow.camera.right = 34;
  moon.shadow.camera.top = 34;
  moon.shadow.camera.bottom = -34;
  moon.shadow.bias = -0.00015;
  moon.shadow.normalBias = 0.02;
  scene.add(moon);
  scene.add(moon.target);
  const rimLight = new THREE.DirectionalLight(0xff3fb0, 0.6);
  rimLight.position.set(-60, 40, -80);
  scene.add(rimLight);

  const effects = VG.Effects(scene, { ground: (x, z) => groundHeightAt(x, z) });

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  const S = {
    mode: 'boot',           // boot|title|garage|race|paused|result
    track: null,
    trackId: 'neon-harbor',
    world: new THREE.Group(),
    save: VG.load(),
    carIndex: 0,
    laps: 3,
    timeScale: 1,
    slowmo: 0,
    time: 0,
    clock: 0,
    shake: 0,
    flash: 0,
    showroom: null,
    showroomCar: null,
    rivals: [],
    obstacles: [],
    items: null,
    race: null,
    touch: false,
    quality: 1
  };
  scene.add(S.world);

  const P = {
    model: null, pos: new V3(), yaw: 0, speed: 0, velLat: 0,
    vy: 0, airY: 0, airborne: false, spinAngle: 0, spinning: false, spinRot: 0,
    drifting: false, driftAmt: 0, driftScore: 0, driftTime: 0,
    nitro: 100, nitroMax: 100, boosting: false, perfect: 0, perfectTimer: 0,
    holding: false, chargeT: 0, boostI: 0,
    gear: 1, rpm: 0.2, lastIdx: 0, lap: 0, s: 0, prevS: 0, lat: 0,
    lapStart: 0, bestLap: 0, takedowns: 0, perfects: 0, topKmh: 0,
    destroyed: 0, finished: false, spinBoost: 0,
    // v4 item battle + drift turbo
    item: null, itemRollT: 0, itemPending: null, itemUseCd: 0, itemBoostT: 0, itemBoostMul: 1,
    shieldT: 0, hitT: 0, spinOutT: 0, shieldMesh: null, spinVis: 0,
    driftCharge: 0, driftStage: 0, driftBoostT: 0, driftBoostMul: 1, wasDrifting: false,
    itemsUsed: 0, itemsTaken: 0, nitroLockT: 0
  };

  const input = { left: false, right: false, drift: false, nitro: false, brake: false, spin: false };
  let spinRequest = false;
  let useItemRequest = false;

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */
  function groundHeightAt(x, z) {
    if (!S.track) return 0;
    const info = S.track.infoAt({ x, z }, P.lastIdx);
    return info.height;
  }

  function makeSky(def) {
    const W = 1024, H = 512;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H);
    const top = '#' + def.sky[0].toString(16).padStart(6, '0');
    const mid = '#' + def.sky[1].toString(16).padStart(6, '0');
    const bot = '#' + def.sky[2].toString(16).padStart(6, '0');
    grd.addColorStop(0, '#01020a');
    grd.addColorStop(0.32, top);
    grd.addColorStop(0.62, mid);
    grd.addColorStop(0.78, bot);
    grd.addColorStop(1, '#04050c');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);

    // stars
    const rnd = VG.rng(7);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, y = rnd() * H * 0.52;
      const a = 0.08 + rnd() * 0.34;
      const r = 0.35 + rnd() * 0.75;
      g.fillStyle = `rgba(220,235,255,${a})`;
      g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
    }
    // horizon city glow
    const hg = g.createLinearGradient(0, H * 0.52, 0, H * 0.8);
    hg.addColorStop(0, 'rgba(255,90,180,0)');
    hg.addColorStop(0.6, 'rgba(255,80,170,0.30)');
    hg.addColorStop(1, 'rgba(60,170,255,0.04)');
    g.fillStyle = hg; g.fillRect(0, H * 0.5, W, H * 0.3);
    // moon
    const mx = W * 0.72, my = H * 0.2;
    const mg = g.createRadialGradient(mx, my, 2, mx, my, 90);
    mg.addColorStop(0, 'rgba(255,255,245,1)');
    mg.addColorStop(0.18, 'rgba(235,245,255,0.9)');
    mg.addColorStop(0.5, 'rgba(150,200,255,0.14)');
    mg.addColorStop(1, 'rgba(120,180,255,0)');
    g.fillStyle = mg; g.beginPath(); g.arc(mx, my, 90, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(255,255,250,1)';
    g.beginPath(); g.arc(mx, my, 17, 0, 6.3); g.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  let envTarget = null;
  function setupEnvironment(def) {
    const sky = makeSky(def);
    scene.background = sky;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(sky);
    if (envTarget) envTarget.dispose();
    envTarget = rt;
    scene.environment = rt.texture;
    scene.fog = new THREE.FogExp2(def.fog, def.theme === 'tunnel' ? 0.0034 : 0.0026);
    hemi.intensity = def.theme === 'tunnel' ? 0.5 : 0.6;
    hemi.color.setHex(0x9fc8ff);
    hemi.groundColor.setHex(0x0a0d14);
    rimLight.color.setHex(def.accent[1]);
    rimLight.intensity = def.theme === 'tunnel' ? 0.9 : 0.55;
    moon.intensity = def.theme === 'tunnel' ? 1.1 : 1.5;
    pmrem.dispose();
  }

  /* ------------------------------------------------------------------ */
  /* showroom (garage background)                                        */
  /* ------------------------------------------------------------------ */
  let studioEnv = null;
  function makeStudioEnv() {
    if (studioEnv) return studioEnv;
    const W = 1024, H = 512;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b1222');
    bg.addColorStop(0.42, '#141c2e');
    bg.addColorStop(0.5, '#1b2436');
    bg.addColorStop(0.62, '#0a0e18');
    bg.addColorStop(1, '#05070d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    // long vertical softbox strips: these are what draw the clean highlight
    // streaks down a car's flanks in a real studio shoot
    const strip = (cx, top, bottom, halfW, col, alpha) => {
      for (let i = 0; i < 16; i++) {
        const k = i / 15;
        const w = halfW * (1 + k * 0.9);
        const a = alpha * (1 - k) * 0.55;
        const grd = g.createLinearGradient(cx - w, 0, cx + w, 0);
        grd.addColorStop(0, 'rgba(0,0,0,0)');
        grd.addColorStop(0.5, col.replace('ALPHA', a.toFixed(3)));
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(cx - w, top, w * 2, bottom - top);
      }
      const grd2 = g.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
      grd2.addColorStop(0, 'rgba(0,0,0,0)');
      grd2.addColorStop(0.5, col.replace('ALPHA', alpha.toFixed(3)));
      grd2.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd2;
      g.fillRect(cx - halfW, top, halfW * 2, bottom - top);
    };
    strip(W * 0.10, H * 0.06, H * 0.50, 46, 'rgba(255,252,245,ALPHA)', 0.55);
    strip(W * 0.33, H * 0.04, H * 0.46, 70, 'rgba(215,238,255,ALPHA)', 0.50);
    strip(W * 0.62, H * 0.06, H * 0.48, 40, 'rgba(255,255,255,ALPHA)', 0.55);
    strip(W * 0.83, H * 0.10, H * 0.44, 26, 'rgba(255,120,210,ALPHA)', 0.38);
    strip(W * 0.96, H * 0.12, H * 0.42, 20, 'rgba(120,190,255,ALPHA)', 0.45);

    // ceiling panel + polished floor bounce (bright horizon line)
    const ceil = g.createLinearGradient(0, 0, 0, H * 0.16);
    ceil.addColorStop(0, 'rgba(210,228,255,0.20)');
    ceil.addColorStop(1, 'rgba(210,228,255,0)');
    g.fillStyle = ceil; g.fillRect(0, 0, W, H * 0.16);
    const horizon = g.createLinearGradient(0, H * 0.46, 0, H * 0.58);
    horizon.addColorStop(0, 'rgba(150,180,220,0)');
    horizon.addColorStop(0.55, 'rgba(150,180,220,0.18)');
    horizon.addColorStop(1, 'rgba(90,110,150,0)');
    g.fillStyle = horizon; g.fillRect(0, H * 0.46, W, H * 0.12);
    const floor = g.createLinearGradient(0, H * 0.58, 0, H);
    floor.addColorStop(0, 'rgba(40,52,74,0.55)');
    floor.addColorStop(1, 'rgba(6,8,12,0.9)');
    g.fillStyle = floor; g.fillRect(0, H * 0.58, W, H * 0.42);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromEquirectangular(tex);
    pmrem.dispose();
    studioEnv = rt;
    return rt;
  }
  function buildShowroom() {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 64),
      new THREE.MeshPhysicalMaterial({ color: 0x0a0d14, roughness: 0.45, metalness: 0.30, clearcoat: 0.20, clearcoatRoughness: 0.30 })
    );
    floor.rotation.x = -PI / 2;
    floor.receiveShadow = true;
    g.add(floor);
    for (let i = 0; i < 3; i++) {
      const r = 5.5 + i * 2.4;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.06, 96),
        new THREE.MeshBasicMaterial({ color: i === 0 ? 0x2ee6ff : 0xff2fd0, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
      ring.rotation.x = -PI / 2;
      ring.position.y = 0.02 + i * 0.001;
      g.add(ring);
    }
    const back = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 22, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x070910, roughness: 0.6, metalness: 0.4, side: THREE.BackSide }));
    back.position.y = 8;
    g.add(back);
    // studio lighting for the hero car
    const key = new THREE.PointLight(0xffffff, 340, 46, 2);
    key.position.set(6.5, 7.5, 7);
    const fill = new THREE.PointLight(0x86c4ff, 230, 46, 2);
    fill.position.set(-8, 5.5, -5);
    const rim = new THREE.PointLight(0xff3fb0, 190, 46, 2);
    rim.position.set(0.8, 5.2, -9);
    const front = new THREE.PointLight(0xfff3e2, 95, 40, 2);
    front.position.set(-1.5, 2.4, 9.5);
    const top = new THREE.SpotLight(0xdfefff, 190, 34, 1.05, 0.9, 1.6);
    top.position.set(0, 12, 0);
    top.target.position.set(0, 0, 0);
    g.add(key, fill, rim, front, top, top.target);
    g.userData.lights = { key, fill, rim, front, top };
    return g;
  }

  function setShowroomCar(def) {
    if (S.showroomCar) {
      S.showroom.remove(S.showroomCar);
    }
    const car = VG.makeCar(def);
    car.position.set(0, 0, 0);
    car.rotation.y = 0.6;
    S.showroom.add(car);
    S.showroomCar = car;
  }

  /* ------------------------------------------------------------------ */
  /* race setup                                                          */
  /* ------------------------------------------------------------------ */
  function clearWorld() {
    S.world.traverse((o) => {
      if (o.geometry) o.geometry.dispose && o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (m.userData && m.userData.shared) return;   // cached materials/textures outlive a track
          for (const tex of new Set([m.map, m.normalMap, m.roughnessMap, m.emissiveMap])) {
            if (tex && tex.dispose && !(tex.userData && tex.userData.shared)) tex.dispose();
          }
          if (m.dispose) m.dispose();
        });
      }
    });
    while (S.world.children.length) S.world.remove(S.world.children[0]);
  }

  function carDefCurrent() {
    return VG.CARS[S.carIndex];
  }

  function tunedStats(def) {
    const t = (S.save.tuning[def.id] || { engine: 0, tires: 0, nitro: 0 });
    return {
      top: def.stats.top + t.engine * 0.018,
      accel: def.stats.accel + t.engine * 0.035,
      grip: def.stats.grip + t.tires * 0.05,
      nitro: def.stats.nitro + t.nitro * 0.06
    };
  }

  function startRace() {
    const def = VG.TRACKS.find((t) => t.id === S.trackId) || VG.TRACKS[0];
    clearWorld();
    S.track = VG.buildTrack(S.trackId);
    S.world.add(S.track.group);
    S.world.visible = true;
    if (S.showroom) S.showroom.visible = false;
    setupEnvironment(def);
    S.obstacles = S.track.obstacles;
    // item battle world (boxes, rockets, traps) lives inside S.world so a track
    // switch disposes it together with everything else
    S.items = VG.ITEMS.createWorld(S.world, S.track, effects);

    const carDef = carDefCurrent();
    const stats = tunedStats(carDef);

    P.model = VG.makeCar(carDef);
    S.world.add(P.model);
    // headlight beams (real light on the wet road) + a soft rim light so the hero car pops
    const head = new THREE.SpotLight(0xdcecff, 620, 120, 0.75, 0.9, 1.2);
    head.position.set(0, 0.95, 2.0);
    head.target.position.set(0, -0.6, 34);
    P.model.add(head);
    P.model.add(head.target);
    P.headLight = head;
    const hero = new THREE.PointLight(0x9fd4ff, 240, 32, 2);
    hero.position.set(0, 4.6, 1.2);
    P.model.add(hero);
    const heroTail = new THREE.PointLight(0xff3355, 7, 10, 2);
    heroTail.position.set(0, 0.85, -3.6);
    P.model.add(heroTail);
    P.nitroMax = 100 + (stats.nitro - 0.5) * 24;
    P.nitro = P.nitroMax * 0.55;
    P.stats = stats;
    P.baseMax = 62 + stats.top * 30;      // m/s
    P.baseAccel = 15 + stats.accel * 17;  // m/s^2
    P.gripK = 5.0 + stats.grip * 4.0;

    // grid: player starts at the back of the pack
    const total = S.track.totalLen;
    const startSample = S.track.sAt(total - 24);
    P.pos.copy(startSample.p);
    P.yaw = Math.atan2(startSample.t.x, startSample.t.z);
    P.speed = 0; P.velLat = 0; P.vy = 0; P.airY = 0; P.airborne = false;
    P.lastIdx = S.track.count - 8; P.s = P.lastIdx * (total / S.track.count); P.prevS = P.s;
    P.lap = 0; P.finished = false; P.time = 0; P.lapStart = 0; P.bestLap = 0;
    P.takedowns = 0; P.perfects = 0; P.topKmh = 0; P.destroyed = 0;
    P.boosting = false; P.holding = false; P.chargeT = 0; P.boostI = 0; P.perfectTimer = 0;
    P.drifting = false; P.driftAmt = 0; P.spinRot = 0; P.spinning = false; P.spinAngle = 0;
    P.gear = 1; P.rpm = 0.2;
    P.item = null; P.itemRollT = 0; P.itemPending = null; P.itemUseCd = 0;
    P.itemBoostT = 0; P.itemBoostMul = 1; P.shieldT = 0; P.hitT = 0; P.spinOutT = 0;
    P.driftCharge = 0; P.driftStage = 0; P.driftBoostT = 0; P.driftBoostMul = 1; P.wasDrifting = false;
    P.itemsUsed = 0; P.itemsTaken = 0; P.nitroLockT = 0; P.spinVis = 0;
    if (P.shieldMesh) { P.model.remove(P.shieldMesh); P.shieldMesh = null; }
    const shieldGeo = new THREE.IcosahedronGeometry(2.35, 1);
    const shieldMesh = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({
      color: 0x7dffd4, transparent: true, opacity: 0.20, blending: THREE.AdditiveBlending,
      depthWrite: false, wireframe: false, side: THREE.DoubleSide
    }));
    shieldMesh.scale.set(1.2, 0.62, 2.0);
    shieldMesh.position.y = 0.9;
    shieldMesh.visible = false;
    P.model.add(shieldMesh);
    P.shieldMesh = shieldMesh;
    P.model.position.copy(P.pos);
    P.model.visible = true;
    applyCamView();

    // rivals
    S.rivals.forEach((r) => S.world.remove(r.model));
    S.rivals = [];
    const rivalCars = VG.CARS.filter((c) => c.id !== carDef.id);
    for (let i = 0; i < 5; i++) {
      const rdef = rivalCars[i % rivalCars.length];
      const model = VG.makeCar(rdef);
      model.traverse((o) => { if (o.material && o.material === o.material) o.material = o.material; });
      S.world.add(model);
      const rs = (total - 6 - i * 3 + total) % total;
      const rlat = (i % 2 === 0 ? 1 : -1) * (2.2 + (i % 3) * 1.6);
      const base = 40 + rdef.stats.top * 26 + i * 1.6;
      S.rivals.push({
        def: rdef, model, s: rs, lap: 0, lat: rlat, targetLat: rlat,
        speed: base, base, alive: true, respawn: 0, progress: rs,
        trailA: i * 1, wobble: Math.random() * 6.28,
        id: 'rival' + i, item: null, itemCd: 1.2 + i * 0.4, itemRollT: 0, itemPending: null,
        shieldT: 0, spinT: 0, hitCd: 0, boostT: 0, shieldMesh: null
      });
      const info = S.track.sAt(rs);
      model.position.set(info.p.x + info.r.x * rlat, info.p.y, info.p.z + info.r.z * rlat);
      model.rotation.y = Math.atan2(info.t.x, info.t.z);
    }

    S.race = { startTime: performance.now(), laps: S.laps, countdown: 3.6, finished: false };
    S.mode = 'race';
    P.time = 0;
    VG.HUD.setPlay(true);
    VG.HUD.setTouch(S.touch);
    VG.HUD.prepareMinimap(S.track);
    VG.HUD.toast('GET READY', '#9ef4ff');
    VG.Audio.resume();
    S.timeScale = 1;
  }

  /* ------------------------------------------------------------------ */
  /* physics                                                             */
  /* ------------------------------------------------------------------ */
  function updatePlayer(dt) {
    const track = S.track;
    const stats = P.stats;
    const maxSpeed = P.baseMax * (1 + 0.30 * P.boostI + (P.perfectTimer > 0 ? 0.20 : 0)
      + (P.driftBoostT > 0 ? (P.driftBoostMul - 1) : 0)
      + (P.itemBoostT > 0 ? (P.itemBoostMul - 1) : 0));

    // ---- timers (items, shield, hit immunity, spin-out) ----
    P.itemUseCd = Math.max(0, P.itemUseCd - dt);
    P.itemBoostT = Math.max(0, P.itemBoostT - dt);
    P.driftBoostT = Math.max(0, P.driftBoostT - dt);
    P.hitT = Math.max(0, P.hitT - dt);
    P.nitroLockT = Math.max(0, P.nitroLockT - dt);
    if (P.shieldT > 0) {
      P.shieldT = Math.max(0, P.shieldT - dt);
      if (P.shieldMesh) {
        P.shieldMesh.visible = true;
        P.shieldMesh.rotation.y += dt * 1.4;
        P.shieldMesh.material.opacity = 0.16 + Math.min(0.14, P.shieldT * 0.06);
      }
    } else if (P.shieldMesh && P.shieldMesh.visible) {
      P.shieldMesh.visible = false;
    }
    if (P.spinOutT > 0) {
      P.spinOutT = Math.max(0, P.spinOutT - dt);
      P.holding = false;
      P.boosting = false;
      P.yaw += dt * 9.0 * (P.spinDir || 1);
      P.speed = Math.max(0, P.speed - 36 * dt);
    }

    // ---- nitro input (multi-stage / perfect release) ----
    if (input.nitro && P.nitro > 0.5 && !P.airborne && P.spinOutT <= 0 && P.nitroLockT <= 0) {
      if (!P.holding) { P.holding = true; P.chargeT = 0; }
      P.chargeT = Math.min(2.6, P.chargeT + dt);
      P.boosting = true;
      P.nitro = Math.max(0, P.nitro - (22 + (P.perfectTimer > 0 ? 8 : 0)) * dt);
    } else {
      if (P.holding) {
        const inWindow = P.chargeT >= 0.8 && P.chargeT <= 1.85;
        if (inWindow && P.nitro > 2) {
          P.perfectTimer = 0.95;
          P.nitro = Math.min(P.nitroMax, P.nitro + 12);
          P.perfects++;
          P.boostI = 1.35;
          S.flash = 0.35;
          S.shake = Math.max(S.shake, 0.5);
          VG.Audio.perfect();
          VG.HUD.toast('PERFECT NITRO', '#ff8ce8');
          effects.ring(P.pos.clone().setY(P.pos.y + 0.4), 0xc56bff, 14);
        }
        P.holding = false;
      }
      P.boosting = false;
    }
    if (P.perfectTimer > 0) P.perfectTimer -= dt;
    P.boostI = VG.damp(P.boostI, P.boosting ? 1 : (P.perfectTimer > 0 ? 1.15 : 0), 6, dt);

    // ---- steering ----
    const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const speedRatio = VG.clamp(P.speed / P.baseMax, 0, 1.3);
    const steerRate = (2.35 - 1.15 * Math.min(1, speedRatio)) * (0.55 + 0.45 * Math.min(1, P.speed / 12));

    // drift state
    const wantDrift = input.drift && P.speed > 12 && !P.airborne;
    P.drifting = wantDrift && (Math.abs(steer) > 0.1 || Math.abs(P.velLat) > 1.5);
    const grip = P.drifting ? (2.0 + stats.grip * 1.2) : (P.gripK * 1.5);
    const driftMul = P.drifting ? 1.55 : 1.0;

    if (!P.airborne && P.spinOutT <= 0) {
      P.yaw += steer * steerRate * driftMul * dt * (P.speed > 0.5 ? 1 : 0);
      if (P.drifting) P.velLat += -steer * P.speed * 0.9 * dt;
      // lane assist: pure-pursuit toward the racing line (car follows the circuit hands-free)
      if (!steer && !P.drifting && P.lastInfo && P.speed > 3) {
        const spacing = track.totalLen / track.count;
        const look = 9 + P.speed * 0.40;
        const ti = (P.lastInfo.idx + Math.max(2, Math.round(look / spacing))) % track.count;
        const tp = track.samples[ti].p;
        let diff = Math.atan2(tp.x - P.pos.x, tp.z - P.pos.z) - P.yaw;
        while (diff > PI) diff -= PI * 2;
        while (diff < -PI) diff += PI * 2;
        const gain = Math.abs(P.lat) > track.width / 2 - 0.5 ? 3.4 : 2.2;
        P.yaw += VG.clamp(diff, -1.2, 1.2) * gain * dt;
      }
    } else {
      // small air control
      P.yaw += steer * 0.9 * dt;
    }
    P.speed = Math.min(P.speed, maxSpeed * 1.06);
    P.velLat *= Math.exp(-grip * dt);
    P.velLat = VG.clamp(P.velLat, -38, 38);

    // ---- longitudinal ----
    let target = maxSpeed;
    // corner-aware speed control (arcade assist, like TouchDrive)
    const info0 = P.lastInfo;
    if (info0) {
      const spacing = track.totalLen / track.count;
      const step = Math.max(1, Math.round(52 / spacing));
      const ahead = track.samples[(info0.idx + step) % track.count];
      let curv = Math.atan2(ahead.t.x, ahead.t.z) - Math.atan2(info0.tangent.x, info0.tangent.z);
      while (curv > PI) curv -= PI * 2;
      while (curv < -PI) curv += PI * 2;
      curv = Math.abs(curv);
      target *= 1 - 0.45 * VG.clamp(curv / 0.9, 0, 1);
    }
    const offRoad0 = Math.abs(P.lat) > track.width / 2 - 0.5;
    if (offRoad0) target *= 0.62;
    if (input.brake) target = 0;
    const accel = P.baseAccel * (1 + P.boostI * 1.5 + (P.itemBoostT > 0 ? 0.65 : 0) + (P.driftBoostT > 0 ? 0.42 : 0)) * (offRoad0 ? 0.4 : 1);
    if (P.speed < target) {
      P.speed = Math.min(target, P.speed + accel * dt);
    } else {
      const decel = input.brake ? 34 : (offRoad0 ? 16 : 12);
      P.speed = Math.max(0, P.speed - decel * dt);
    }
    if (P.airborne) P.speed = Math.max(0, P.speed - 2 * dt);

    // ---- drifting feedback + 3-stage mini turbo ----
    const driftAngle = Math.atan2(P.velLat, Math.max(1, P.speed));
    P.driftAmt = VG.damp(P.driftAmt, P.drifting ? VG.clamp(Math.abs(driftAngle) * 1.8, 0, 1) : 0, 8, dt);
    if (P.drifting) {
      P.driftTime += dt;
      P.driftScore += Math.abs(P.velLat) * dt;
      P.nitro = Math.min(P.nitroMax, P.nitro + (4.2 + stats.nitro * 3.2) * P.driftAmt * dt);
      // charge builds with drift angle, so a lazy drift earns little
      P.driftCharge += dt * (0.85 + VG.clamp(Math.abs(driftAngle) * 1.9, 0, 1) * 0.55);
      const stage = P.driftCharge >= 1.85 ? 3 : P.driftCharge >= 1.05 ? 2 : P.driftCharge >= 0.45 ? 1 : 0;
      if (stage > P.driftStage) {
        P.driftStage = stage;
        VG.Audio.drift(stage);
        if (stage === 1) VG.HUD.toast('MINI TURBO', '#22caff');
        if (stage === 2) VG.HUD.toast('SUPER MINI TURBO', '#ff861a');
        if (stage === 3) VG.HUD.toast('ULTRA MINI TURBO', '#c13cff');
      }
    } else {
      P.driftTime = Math.max(0, P.driftTime - dt * 2);
      if (P.wasDrifting && P.driftStage > 0 && P.speed > 10) {
        // release the stored stage as a mini-turbo burst
        const cfg = [null,
          { mul: 1.08, dur: 0.65, col: 0x22caff },
          { mul: 1.15, dur: 1.15, col: 0xff861a },
          { mul: 1.23, dur: 1.85, col: 0xc13cff }][P.driftStage];
        if (cfg) {
          P.driftBoostT = cfg.dur;
          P.driftBoostMul = cfg.mul;
          S.flash = Math.max(S.flash, 0.16 * P.driftStage);
          effects.ring(P.pos.clone().setY(P.pos.y + 0.5), cfg.col, 6 + P.driftStage * 3);
          effects.emitSparks(new V3(P.pos.x, P.pos.y + 0.4, P.pos.z), 8 + P.driftStage * 6, {
            speed: 7 + P.driftStage * 2,
            color: P.driftStage === 3 ? [1.0, 0.35, 1.0] : P.driftStage === 2 ? [1.0, 0.55, 0.12] : [0.2, 0.8, 1.0]
          });
          VG.Audio.perfect();
        }
      }
      P.driftCharge = Math.max(0, P.driftCharge - dt * 3);
      if (P.driftCharge <= 0.02) P.driftStage = 0;
    }
    P.wasDrifting = P.drifting;

    // ---- integrate position ----
    const fwdX = Math.sin(P.yaw), fwdZ = Math.cos(P.yaw);
    const rgtX = Math.cos(P.yaw), rgtZ = -Math.sin(P.yaw);
    const vx = fwdX * P.speed + rgtX * P.velLat;
    const vz = fwdZ * P.speed + rgtZ * P.velLat;
    P.pos.x += vx * dt;
    P.pos.z += vz * dt;

    // ---- track info & limits ----
    const info = track.infoAt(P.pos, P.lastIdx);
    P.lastIdx = info.idx;
    P.lat = info.lat;
    P.s = info.dist;
    P.lastInfo = info;
    const limit = track.width / 2 - 0.2;
    P.wallCd = Math.max(0, (P.wallCd || 0) - dt);
    if (Math.abs(P.lat) > limit + 2.6) {
      // solid barrier just inside the guardrail: keeps the car on the road instead of
      // letting it climb the pavement and clip through buildings
      const over = Math.abs(P.lat) - (limit + 2.6);
      P.pos.x -= info.right.x * over * Math.sign(P.lat);
      P.pos.z -= info.right.z * over * Math.sign(P.lat);
      P.lat = Math.sign(P.lat) * (limit + 2.6);
      if (P.wallCd <= 0) {
        P.wallCd = 0.45;
        P.speed *= 0.72;
        effects.emitSparks(new V3(P.pos.x, P.pos.y + 0.4, P.pos.z), 12, { speed: 9 });
        S.shake = Math.max(S.shake, 0.3);
        VG.Audio.impact(0.55);
      }
      P.velLat *= -0.2;
    } else if (Math.abs(P.lat) > limit) {
      // off-road rumble
      P.offTime = (P.offTime || 0) + dt;
      if (Math.random() < 0.5) effects.emitDust(new V3(P.pos.x, P.pos.y + 0.2, P.pos.z), 2, [0.42, 0.4, 0.38]);
      S.shake = Math.max(S.shake, 0.06);
      if (P.offTime > 1.8) {
        // track rescue: drop the car back on the racing line
        const back = track.sAt(P.s);
        P.pos.set(back.p.x, back.p.y, back.p.z);
        P.yaw = Math.atan2(back.t.x, back.t.z);
        P.speed *= 0.35; P.velLat = 0; P.offTime = 0;
        P.lastIdx = track.nearest(P.pos, P.lastIdx);
        effects.ring(P.pos.clone(), 0x66ddff, 9);
        VG.HUD.toast('BACK ON TRACK', '#9ef4ff');
      }
    } else {
      P.offTime = 0;
    }

    // ---- lap logic ----
    if (P.prevS > track.totalLen * 0.75 && P.s < track.totalLen * 0.25) {
      P.lap++;
      const lt = P.time - P.lapStart;
      P.lapStart = P.time;
      if (P.lap >= 1) {
        if (!P.bestLap || lt < P.bestLap) { P.bestLap = lt; VG.HUD.toast('BEST LAP ' + VG.fmtTime(lt), '#ffd34d'); }
      }
      if (P.lap > S.race.laps && !P.finished) finishRace();
    } else if (P.s > track.totalLen * 0.75 && P.prevS < track.totalLen * 0.25) {
      P.lap = Math.max(0, P.lap - 1);
    }
    P.prevS = P.s;

    // ---- ramps & air ----
    if (!P.airborne) {
      for (const r of track.ramps) {
        const dd = P.s - r.dist;
        const latDiff = P.lat - r.lat;
        if (dd > -r.len * 0.55 && dd < r.len * 0.45 && Math.abs(latDiff) < r.width * 0.55 && P.speed > 22) {
          P.airborne = true;
          P.vy = 6.5 + P.speed * 0.085;
          P.airY = 0.6;
          P.spinning = false; P.spinAngle = 0; P.spinRot = 0;
          P.nitro = Math.min(P.nitroMax, P.nitro + 10);
          effects.emitDust(new V3(P.pos.x, P.pos.y, P.pos.z), 14, [0.75, 0.7, 0.55]);
          S.shake = Math.max(S.shake, 0.35);
          VG.Audio.ramp();
          VG.HUD.toast('AIRBORNE!', '#9ef4ff');
          break;
        }
      }
    }

    // ---- 360 spin ----
    if (P.airborne) {
      if ((input.spin || spinRequest) && !P.spinning) {
        spinRequest = false;
        P.spinning = true;
        P.spinVel = 9.5;
        VG.HUD.toast('360° SPIN', '#ffd34d');
        VG.Audio.ui(true);
      }
      if (P.spinning) {
        const delta = P.spinVel * dt;
        P.spinAngle += delta;
        P.spinVel = Math.max(6.5, P.spinVel - dt * 1.5);
        // yaw spin so the model visibly rotates
        P.yaw += delta * 0.85;
      }
      P.airY += P.vy * dt;
      P.vy -= 21 * dt;
      if (P.airY <= 0) {
        P.airY = 0;
        P.airborne = false;
        P.spinning = false;
        const rot = Math.abs(P.spinAngle) / (PI * 2);
        effects.emitDust(new V3(P.pos.x, P.pos.y, P.pos.z), 18, [0.7, 0.67, 0.6]);
        effects.emitSparks(new V3(P.pos.x, P.pos.y + 0.15, P.pos.z), 12, { speed: 7 });
        S.shake = Math.max(S.shake, 0.45);
        VG.Audio.impact(0.5);
        if (rot >= 0.85) {
          P.nitro = Math.min(P.nitroMax, P.nitro + 22);
          S.flash = 0.2;
          VG.HUD.toast('PERFECT 360° LANDING', '#ffd34d');
          VG.Audio.perfect();
        } else {
          VG.HUD.toast('LANDING', '#9ef4ff');
        }
        P.spinAngle = 0;
      }
    }

    // ---- place model ----
    const groundY = info.height + P.airY;
    P.pos.y = groundY;
    P.model.position.set(P.pos.x, P.pos.y, P.pos.z);
    P.model.rotation.set(0, P.yaw + driftAngle * 0.55, 0);
    if (P.airborne) {
      P.model.rotation.z = Math.sin(P.spinAngle * 0.5) * 0.08;
      P.model.rotation.x = VG.clamp(-P.vy * 0.02, -0.2, 0.2);
    } else {
      P.model.rotation.z = VG.damp(P.model.rotation.z, -P.velLat * 0.006, 6, dt);
      P.model.rotation.x = VG.damp(P.model.rotation.x, 0, 6, dt);
    }
    // wheel spin + steer
    const ud = P.model.userData;
    const wheelSpin = P.speed * dt / 0.36;
    ud.wheels.forEach((w) => {
      w.children.forEach((ch, i) => { if (i < 1) ch.rotation.x -= wheelSpin; });
      if (w.userData.steer) w.rotation.y = steer * 0.42;
    });
    // brake / tail light brightness (LED cells: 1.2 base, 2.3x under braking)
    ud.tailMat.emissiveIntensity = input.brake ? 2.76 : 1.2 + (P.boosting ? 0.25 : 0);
    ud.glowMat.opacity = 0.2 + P.driftAmt * 0.4;
    // contact occlusion stays on the road surface while the car is airborne
    if (ud.ao) {
      const h = Math.max(0, P.model.position.y);
      const k = 1 - VG.clamp(h / 1.2, 0, 1);
      ud.ao.position.y = -h + 0.006;
      ud.ao.children.forEach((c, i) => { c.material.opacity = (i === 0 ? 0.92 : 0.78) * k; });
    }
    P.model.updateMatrixWorld(true);

    // ---- speed derived visuals ----
    const kmh = P.speed * 3.6;
    P.topKmh = Math.max(P.topKmh, kmh);
    P.gear = VG.clamp(1 + Math.floor(VG.clamp(P.speed / P.baseMax, 0, 1) * 6.4), 1, 7);
    const gearPitch = P.baseMax / 6.4;
    P.rpm = 0.16 + ((P.speed % gearPitch) / gearPitch) * 0.84;
    if (P.boosting) P.rpm = Math.min(1, P.rpm + 0.12);

    // ---- drift smoke / skid marks ----
    if (!P.airborne && (P.driftAmt > 0.16 || (P.drifting && P.speed > 14))) {
      const rear = new V3(
        P.pos.x - fwdX * 1.7 + rgtX * 0.75 * (Math.random() > 0.5 ? 1 : -1),
        P.pos.y + 0.1,
        P.pos.z - fwdZ * 1.7 + rgtZ * 0.75 * (Math.random() > 0.5 ? 1 : -1)
      );
      effects.emitSmoke(rear, new V3(-fwdX * 1.5, 0.6, -fwdZ * 1.5), {
        count: 1, size: 1.3, grow: 2.6, life: 1.0 + Math.random() * 0.4,
        color: [0.78, 0.8, 0.86], fade: 0.42
      });
      effects.skid(P.pos.x - fwdX * 1.6 + rgtX * 0.8, P.pos.z - fwdZ * 1.6 + rgtZ * 0.8, P.pos.y, fwdX, fwdZ, 0.3);
      effects.skid(P.pos.x - fwdX * 1.6 - rgtX * 0.8, P.pos.z - fwdZ * 1.6 - rgtZ * 0.8, P.pos.y, fwdX, fwdZ, 0.3);
    }

    // ---- mini-turbo flames at the exhausts (stage colour) ----
    if (!P.airborne && P.drifting && P.driftStage > 0) {
      const col = P.driftStage === 3 ? [1.0, 0.35, 1.0] : P.driftStage === 2 ? [1.0, 0.55, 0.12] : [0.2, 0.8, 1.0];
      const rate = P.driftStage === 3 ? 6 : P.driftStage === 2 ? 4 : 3;
      const ud2 = P.model.userData;
      for (let e = 0; e < 2; e++) {
        const wp = ud2.exhausts[e].getWorldPosition(new V3());
        effects.emitSparks(wp, rate, { speed: 3 + P.driftStage, color: col });
      }
    }
    if (P.itemBoostT > 0 && Math.random() < 0.9) {
      const ud3 = P.model.userData;
      for (let e = 0; e < 2; e++) {
        const wp = ud3.exhausts[e].getWorldPosition(new V3());
        effects.emitSparks(wp, 4, { speed: 6, color: [1.0, 0.85, 0.35] });
      }
    }

    // nitro exhaust flames
    if (P.boostI > 0.05 && Math.random() < 0.75) {
      const ex = ud.exhausts[Math.random() < 0.5 ? 0 : 1];
      const wp = ex.getWorldPosition(new V3());
      effects.emitSparks(wp, 2, { speed: 5, color: P.perfectTimer > 0 ? [1.0, 0.45, 1.0] : [0.45, 0.8, 1.0] });
    }

    // ---- collisions: obstacles ----
    for (const o of S.obstacles) {
      if (!o.alive) continue;
      const dx = o.pos.x - P.pos.x, dz = o.pos.z - P.pos.z;
      if (dx * dx + dz * dz > 900) continue;
      const d = Math.hypot(dx, dz);
      if (d < o.radius + 1.8 && P.airY < o.height + 0.5) {
        o.alive = false;
        o.mesh.visible = false;
        P.destroyed++;
        P.speed *= 0.9;
        P.nitro = Math.min(P.nitroMax, P.nitro + 6);
        const col = o.type === 'cone' ? 0xff5a1f : (o.type === 'drum' ? 0x2f6bff : 0xd8dde6);
        effects.emitFragments(o.pos.clone().setY(o.pos.y + o.height * 0.5), o.type === 'barrier' ? 16 : 9, col, 9);
        effects.emitSparks(new V3(o.pos.x, o.pos.y + 0.4, o.pos.z), 14, { speed: 11 });
        effects.emitSmoke(new V3(o.pos.x, o.pos.y + 0.5, o.pos.z), new V3(0, 1.2, 0), { count: 4, size: 1.4, color: [0.6, 0.6, 0.65] });
        S.shake = Math.max(S.shake, 0.3);
        VG.Audio.crate();
        VG.HUD.toast(o.type === 'barrier' ? 'BARRIER SMASHED' : (o.type === 'drum' ? 'DRUM SMASHED' : 'CONE HIT'), '#ffd38a');
      }
    }

    // ---- collisions: rivals (takedown) ----
    for (const r of S.rivals) {
      if (!r.alive) continue;
      const dx = r.model.position.x - P.pos.x;
      const dz = r.model.position.z - P.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 64) continue;
      const d = Math.sqrt(d2);
      const relSpeed = P.speed - r.speed;
      if (d < 3.1) {
        if (relSpeed > 5 || P.boostI > 0.6 || P.perfectTimer > 0) {
          takedown(r);
        } else {
          // small bump
          P.speed *= 0.82;
          r.speed *= 0.94;
          P.velLat += (dx > 0 ? 1 : -1) * 4;
          effects.emitSparks(new V3(P.pos.x, P.pos.y + 0.5, P.pos.z), 8, { speed: 8 });
          S.shake = Math.max(S.shake, 0.3);
          VG.Audio.impact(0.5);
        }
      }
    }

    // ---- item box pickup, roulette, use ----
    if (S.items && !P.item && !P.itemPending) {
      const gotBox = S.items.pickup(P.pos, 2.05);
      if (gotBox >= 0) {
        P.itemPending = VG.ITEMS.roll(rankOfPlayer(), S.rivals.length + 1);
        P.itemRollT = 0.55;
        S.shake = Math.max(S.shake, 0.1);
        VG.Audio.itemPickup();
        VG.Audio.itemRoll();
      }
    }
    if (P.itemPending) {
      P.itemRollT -= dt;
      if (P.itemRollT <= 0) {
        P.item = P.itemPending;
        P.itemPending = null;
        VG.HUD.toast(VG.ITEMS.DEFS[P.item].name, VG.ITEMS.DEFS[P.item].color);
        VG.Audio.ui(true);
      }
    }
    if (useItemRequest) {
      useItemRequest = false;
      useItem();
    }

    // audio state
    VG.Audio.update({
      active: S.mode === 'race',
      rpm: P.rpm, gear: P.gear,
      throttle: input.brake ? 0.1 : 1,
      speedRatio: P.speed / 85,
      drift: P.driftAmt,
      nitro: P.boostI,
      boost: P.boosting,
      perfect: P.perfectTimer > 0
    }, dt);
  }

  function takedown(r) {
    if (r.shieldT > 0) {
      r.shieldT = 0;
      if (r.shieldMesh) r.shieldMesh.visible = false;
      effects.ring(r.model.position.clone().setY(r.model.position.y + 0.8), 0x7dffd4, 7);
      P.speed *= 0.86;
      r.speed *= 0.9;
      VG.Audio.impact(0.6);
      VG.HUD.toast('SHIELD BLOCKED', '#7dffd4');
      return;
    }
    r.alive = false;
    r.respawn = 7;
    r.model.visible = false;
    P.takedowns++;
    S.save.takedowns = (S.save.takedowns || 0) + 1;
    P.nitro = Math.min(P.nitroMax, P.nitro + 42);
    const pos = r.model.position.clone();
    pos.y += 0.7;
    effects.emitFragments(pos, 26, r.def.color, 16);
    effects.emitFragments(pos, 10, 0x333944, 12);
    effects.emitSparks(pos, 26, { speed: 17 });
    effects.emitSmoke(pos, new V3(0, 2.4, 0), { count: 8, size: 2.4, grow: 4.2, life: 1.7, color: [0.5, 0.5, 0.55], fade: 0.55 });
    effects.ring(pos, 0xffa14a, 7);
    effects.flash(pos, 0xffa14a, 160, 90);
    S.shake = Math.max(S.shake, 1.0);
    S.flash = 0.55;
    S.slowmo = 0.85;
    VG.Audio.explode();
    VG.HUD.toast('TAKEDOWN!  +2 NITRO', '#ff8a5a');
    VG.HUD.combo(`${P.takedowns} TAKEDOWN${P.takedowns > 1 ? 'S' : ''}`);
    setTimeout(() => VG.HUD.combo(''), 2200);
  }

  /* ------------------------------------------------------------------ */
  /* item battle                                                     */
  /* ------------------------------------------------------------------ */
  function racerList() {
    const out = [{ id: 'player', pos: P.pos, yaw: P.yaw, speed: P.speed, alive: true, isPlayer: true }];
    for (const r of S.rivals) {
      out.push({ id: r.id, pos: r.model.position, yaw: r.model.rotation.y, speed: r.speed, alive: r.alive, isPlayer: false, ref: r });
    }
    return out;
  }

  function useItem() {
    if (S.mode !== 'race' || !P.item || P.itemUseCd > 0 || P.spinOutT > 0 || !S.items) return;
    const id = P.item;
    const def = VG.ITEMS.DEFS[id];
    P.item = null;
    P.itemUseCd = 0.45;
    P.itemsUsed++;
    const fwd = new V3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    if (id === 'rocket') {
      S.items.launchRocket(P.pos.clone(), fwd, 'player');
      VG.Audio.rocket();
      S.shake = Math.max(S.shake, 0.25);
      VG.HUD.toast('ROCKET FIRED', def.color);
    } else if (id === 'emp') {
      S.items.emp(P.pos.clone(), 'player');
      VG.Audio.shock();
      S.flash = 0.4; S.shake = 0.6;
      VG.HUD.toast('EMP SHOCK', def.color);
    } else if (id === 'shield') {
      P.shieldT = 4.5;
      VG.Audio.shield();
      VG.HUD.toast('SHIELD UP', def.color);
    } else if (id === 'turbo') {
      P.itemBoostT = 2.8; P.itemBoostMul = 1.28;
      VG.Audio.turboItem();
      S.flash = 0.3; S.shake = Math.max(S.shake, 0.3);
      effects.ring(P.pos.clone().setY(P.pos.y + 0.4), 0xffd34d, 10);
      VG.HUD.toast('SUPER TURBO', def.color);
    } else {
      S.items.dropTrap(P.pos.clone(), P.yaw, 'player', id);
      VG.Audio.crate();
      P.speed *= 0.985;
      VG.HUD.toast(id === 'oil' ? 'OIL SLICK DROPPED' : 'BANANA DROPPED', def.color);
    }
  }

  function onItemHit(racer, kind, ownerId) {
    if (racer.isPlayer) hitPlayer(kind, ownerId);
    else if (racer.ref) hitRival(racer.ref, kind, ownerId);
  }

  function hitPlayer(kind, ownerId) {
    if (P.hitT > 0 || S.mode !== 'race') return;
    const pos = P.pos.clone().setY(P.pos.y + 0.8);
    if (P.shieldT > 0) {
      P.shieldT = 0;
      if (P.shieldMesh) P.shieldMesh.visible = false;
      effects.ring(pos, 0x7dffd4, 8);
      effects.emitSparks(pos, 16, { speed: 9, color: [0.5, 1, 0.85] });
      VG.Audio.shield();
      VG.HUD.toast('SHIELD BLOCKED', '#7dffd4');
      P.hitT = 0.7;
      return;
    }
    const cfg = {
      rocket: { spin: 0.8, slow: 0.62, msg: 'ROCKET HIT', col: '#ff7a3d' },
      banana: { spin: 0.62, slow: 0.76, msg: 'BANANA!', col: '#ffe14d' },
      oil: { spin: 0.35, slow: 0.88, msg: 'OIL SLICK', col: '#9b7bff' },
      emp: { spin: 0.4, slow: 0.78, msg: 'EMP HIT', col: '#66e0ff' }
    }[kind] || { spin: 0.6, slow: 0.8, msg: 'HIT', col: '#ff5a7a' };
    P.speed *= cfg.slow;
    P.spinOutT = Math.max(P.spinOutT, cfg.spin);
    P.spinDir = Math.random() > 0.5 ? 1 : -1;
    P.hitT = 1.8;
    P.itemsTaken++;
    if (kind === 'emp') P.nitroLockT = 1.6;
    effects.emitSparks(pos, kind === 'rocket' ? 30 : 18, { speed: kind === 'rocket' ? 16 : 10, color: [1, 0.5, 0.35] });
    effects.emitSmoke(pos, new V3(0, 2, 0), { count: 6, size: 2.0, grow: 3.4, life: 1.2, color: [0.55, 0.55, 0.6], fade: 0.5 });
    effects.ring(pos, kind === 'emp' ? 0x66e0ff : 0xff7a3d, 8);
    S.shake = Math.max(S.shake, kind === 'rocket' ? 0.8 : 0.5);
    S.flash = Math.max(S.flash, 0.3);
    VG.Audio.spinOut();
    VG.HUD.toast(cfg.msg, cfg.col);
  }

  function hitRival(r, kind, ownerId) {
    if (!r.alive || r.hitCd > 0) return;
    const pos = r.model.position.clone().setY(r.model.position.y + 0.7);
    if (r.shieldT > 0) {
      r.shieldT = 0;
      if (r.shieldMesh) r.shieldMesh.visible = false;
      effects.ring(pos, 0x7dffd4, 6);
      r.hitCd = 0.8;
      if (ownerId === 'player') VG.HUD.toast('SHIELD BLOCKED', '#7dffd4');
      return;
    }
    const cfg = {
      rocket: { spin: 0.85, slow: 0.6, msg: 'ROCKET HIT!', col: '#ff7a3d' },
      banana: { spin: 0.62, slow: 0.75, msg: 'BANANA HIT!', col: '#ffe14d' },
      oil: { spin: 0.35, slow: 0.86, msg: 'OIL SPIN!', col: '#9b7bff' },
      emp: { spin: 0.4, slow: 0.8, msg: 'EMP HIT!', col: '#66e0ff' }
    }[kind] || { spin: 0.6, slow: 0.8, msg: 'HIT!', col: '#ff9fb0' };
    r.speed *= cfg.slow;
    r.spinT = Math.max(r.spinT, cfg.spin);
    r.spinVis = 0;
    r.hitCd = 1.4;
    effects.emitSparks(pos, kind === 'rocket' ? 24 : 14, { speed: 13, color: [1, 0.55, 0.3] });
    effects.emitSmoke(pos, new V3(0, 1.6, 0), { count: 5, size: 1.8, grow: 3.0, life: 1.1, color: [0.55, 0.55, 0.6], fade: 0.5 });
    effects.ring(pos, 0xffa14a, 5);
    if (ownerId === 'player') {
      P.nitro = Math.min(P.nitroMax, P.nitro + 6);
      VG.HUD.toast(cfg.msg, cfg.col);
      VG.Audio.crate();
    } else {
      VG.Audio.impact(0.4);
    }
  }

  /* ------------------------------------------------------------------ */
  /* rivals                                                              */
  /* ------------------------------------------------------------------ */
  function updateRivals(dt) {
    const track = S.track;
    for (const r of S.rivals) {
      if (!r.alive) {
        r.respawn -= dt;
        if (r.respawn <= 0) {
          const back = ((P.s - 70) % track.totalLen + track.totalLen) % track.totalLen;
          r.s = back;
          r.alive = true;
          r.model.visible = true;
          r.speed = r.base * 0.9;
          r.lap = P.lap;
          r.item = null; r.itemPending = null; r.itemCd = 2; r.shieldT = 0;
          r.spinT = 0; r.spinVis = 0; r.boostT = 0;
          effects.ring(r.model.position.clone(), 0x66ddff, 8);
        }
        continue;
      }
      // rubber banding
      const gap = (P.lap * track.totalLen + P.s) - (r.lap * track.totalLen + r.s);
      r.itemCd = Math.max(0, r.itemCd - dt);
      r.hitCd = Math.max(0, r.hitCd - dt);
      r.boostT = Math.max(0, (r.boostT || 0) - dt);
      if (r.shieldT > 0) {
        r.shieldT = Math.max(0, r.shieldT - dt);
        if (r.shieldMesh) {
          r.shieldMesh.visible = r.shieldT > 0;
          r.shieldMesh.rotation.y += dt * 1.2;
          if (r.shieldMesh.material) r.shieldMesh.material.opacity = 0.14 + Math.min(0.1, r.shieldT * 0.05);
        }
      }
      if (r.spinT > 0) {
        r.spinT = Math.max(0, r.spinT - dt);
        r.spinVis = (r.spinVis || 0) + dt * 13;
      }
      const targetSpeed = r.base * (gap > 40 ? 1.11 : gap < -60 ? 0.92 : 1.0) * (r.boostT > 0 ? 1.22 : 1) * (r.spinT > 0 ? 0.55 : 1);
      r.speed = VG.damp(r.speed, targetSpeed, 0.8, dt);
      r.s += r.speed * dt;
      if (r.s >= track.totalLen) { r.s -= track.totalLen; r.lap++; }

      // weave lane
      r.wobble += dt * 0.8;
      const lane = Math.sin(r.wobble) * 2.4;
      r.lat = VG.damp(r.lat, r.targetLat + lane, 1.2, dt);

      const info = track.sAt(r.s);
      const x = info.p.x + info.r.x * r.lat;
      const z = info.p.z + info.r.z * r.lat;
      r.model.position.set(x, info.p.y, z);
      const bank = -VG.clamp(r.lat * 0.02, -0.08, 0.08);
      r.model.rotation.set(0, Math.atan2(info.t.x, info.t.z) + (r.spinVis || 0), bank);
      // wheel spin
      const ud = r.model.userData;
      ud.wheels.forEach((w) => {
        w.children.forEach((ch, i) => { if (i < 1) ch.rotation.x -= (r.speed * dt / 0.36); });
      });
      ud.tailMat.emissiveIntensity = 1.2;
      r.progress = r.lap * track.totalLen + r.s;

      // ---- AI item battle ----
      if (!S.items) continue;
      if (!r.item && !r.itemPending && r.spinT <= 0) {
        if (S.items.pickup(r.model.position, 2.4) >= 0) {
          r.itemPending = VG.ITEMS.roll(rankOfRival(r), S.rivals.length + 1);
          r.itemRollT = 0.5 + Math.random() * 0.5;
        }
      }
      if (r.itemPending) {
        r.itemRollT -= dt;
        if (r.itemRollT <= 0) { r.item = r.itemPending; r.itemPending = null; }
      }
      if (r.item && r.spinT <= 0 && r.itemCd <= 0) {
        const gapToPlayer = (P.lap * track.totalLen + P.s) - (r.lap * track.totalLen + r.s);
        const distP = Math.hypot(P.pos.x - r.model.position.x, P.pos.z - r.model.position.z);
        const fwd = new V3(Math.sin(r.model.rotation.y), 0, Math.cos(r.model.rotation.y));
        let used = false;
        if (r.item === 'rocket' && distP > 12 && distP < 105) {
          S.items.launchRocket(r.model.position.clone(), fwd, r.id);
          r.itemCd = 3 + Math.random() * 2;
          used = true;
        } else if (r.item === 'emp' && distP < 26) {
          S.items.emp(r.model.position.clone(), r.id);
          r.itemCd = 4 + Math.random() * 2;
          used = true;
        } else if (r.item === 'shield' && distP < 34) {
          r.shieldT = 4.5;
          if (!r.shieldMesh) {
            const sm = new THREE.Mesh(new THREE.IcosahedronGeometry(2.35, 1), new THREE.MeshBasicMaterial({
              color: 0x7dffd4, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
            }));
            sm.scale.set(1.2, 0.62, 2.0);
            sm.position.y = 0.9;
            r.model.add(sm);
            r.shieldMesh = sm;
          }
          r.shieldMesh.visible = true;
          r.itemCd = 3;
          used = true;
        } else if (r.item === 'turbo' && distP > 30) {
          r.boostT = 2.6;
          r.itemCd = 4;
          used = true;
        } else if ((r.item === 'banana' || r.item === 'oil') && gapToPlayer < 0 && distP < 45) {
          S.items.dropTrap(r.model.position.clone(), r.model.rotation.y, r.id, r.item);
          r.itemCd = 3;
          used = true;
        }
        if (used) r.item = null;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* camera                                                              */
  /* ------------------------------------------------------------------ */
  const camState = { pos: new V3(0, 6, 14), look: new V3(), fov: 58, roll: 0 };

  /* camera views: chase / bumper / cockpit / helicopter (V key or HUD badge) */
  const CAM_VIEWS = ['CHASE', 'BUMPER', 'HOOD', 'HELI'];
  let camView = 0;
  let camBadge = null;
  function setHeroHidden(hidden) {
    if (!P.model) return;
    P.model.traverse((o) => {
      if (o.isMesh || o.isSprite || o.isPoints) { if (hidden) o.layers.disable(0); else o.layers.enable(0); }
    });
  }
  function applyCamView() {
    if (camBadge) camBadge.textContent = 'CAM · ' + CAM_VIEWS[camView];
    setHeroHidden(S.mode === 'race' && (camView === 1 || camView === 2));
  }
  function cycleCamView() {
    if (S.mode !== 'race') return;
    camView = (camView + 1) % CAM_VIEWS.length;
    applyCamView();
    VG.Audio.ui(true);
    if (camBadge) camBadge.blur();
  }
  function mountCamBadge() {
    if (camBadge) return;
    camBadge = document.createElement('button');
    camBadge.id = 'camBadge';
    camBadge.type = 'button';
    camBadge.textContent = 'CAM · CHASE';
    camBadge.style.cssText = 'position:fixed;left:16px;top:86px;z-index:40;padding:7px 12px;border-radius:10px;' +
      'border:1px solid rgba(120,220,255,.45);background:rgba(8,16,26,.72);color:#bfe9ff;' +
      'font:600 11px/1.1 system-ui,sans-serif;letter-spacing:.08em;cursor:pointer;backdrop-filter:blur(6px);';
    camBadge.onclick = cycleCamView;
    document.body.appendChild(camBadge);
    applyCamView();
  }

  function updateCamera(dt) {
    const fwd = new V3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    const right = new V3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    const speedRatio = VG.clamp(P.speed / P.baseMax, 0, 1.4);
    const drift = P.velLat * 0.06;
    const dist = 5.75 + speedRatio * 1.35 + P.boostI * 0.85;
    const height = 2.12 + speedRatio * 0.22 + P.airY * 0.15;

    const want = new V3(
      P.pos.x - fwd.x * dist + right.x * (drift * 3.4 + (input.left ? 0.5 : 0) - (input.right ? 0.5 : 0)),
      P.pos.y + height,
      P.pos.z - fwd.z * dist + right.z * (drift * 3.4 + (input.left ? 0.5 : 0) - (input.right ? 0.5 : 0))
    );
    const lambda = 6.5;
    // feed-forward: compensate the smoothing lag so the car stays a constant distance
    // ahead of the camera instead of shrinking to a dot at 300 km/h
    const ff = 1 / lambda;
    const vx = fwd.x * P.speed + right.x * P.velLat;
    const vz = fwd.z * P.speed + right.z * P.velLat;
    camState.pos.x = VG.damp(camState.pos.x, want.x + vx * ff, lambda, dt);
    camState.pos.y = VG.damp(camState.pos.y, want.y, lambda * 0.85, dt);
    camState.pos.z = VG.damp(camState.pos.z, want.z + vz * ff, lambda, dt);

    const lookAt = new V3(
      P.pos.x + fwd.x * 11.2 + right.x * drift * 5 + vx * ff * 0.6,
      P.pos.y + 1.18 + P.airY * 0.2,
      P.pos.z + fwd.z * 11.2 + right.z * drift * 5 + vz * ff * 0.6
    );
    camState.look.lerp(lookAt, 1 - Math.exp(-9 * dt));

    // shake
    S.shake = Math.max(0, S.shake - dt * 1.7);
    const sh = S.shake * S.shake;
    const t = S.clock;
    const shakeOff = new V3(
      (Math.sin(t * 61) + Math.sin(t * 37)) * sh * 0.35,
      (Math.sin(t * 47) + Math.sin(t * 71)) * sh * 0.28,
      (Math.sin(t * 53) + Math.sin(t * 43)) * sh * 0.3
    );

    const camFloor = (P.lastInfo ? P.lastInfo.height : 0) + 1.1;
    if (camState.pos.y < camFloor) camState.pos.y = camFloor;
    if (camView === 1 || camView === 2) {
      // bumper / cockpit: ride with the car, aim 30 m down the road
      camera.position.copy(P.pos).addScaledVector(fwd, camView === 1 ? 2.42 : 0.24);
      camera.position.y += (camView === 1 ? 0.56 : 1.12) - (P.dive || 0) * 0.07 + P.airY;
      const aim = camera.position.clone().addScaledVector(fwd, 30);
      aim.y -= 0.6 + (P.dive || 0) * 1.5;
      camera.up.set(0, 1, 0);
      camera.lookAt(aim);
      camera.rotateZ(VG.clamp(drift * 0.1, -0.05, 0.05));
    } else if (camView === 3) {
      // helicopter: high and wide, drifting sideways so the track reads
      camera.position.copy(P.pos).addScaledVector(fwd, -22).addScaledVector(right, 14 * Math.sin(t * 0.18));
      camera.position.y += 32;
      camera.up.set(0, 1, 0);
      camera.lookAt(P.pos.clone().addScaledVector(fwd, 8));
    } else {
      camera.position.copy(camState.pos).add(shakeOff);
      camera.up.set(0, 1, 0);
      camera.lookAt(camState.look);
      const roll = VG.clamp(drift * 0.32 + (input.left ? 0.015 : 0) - (input.right ? 0.015 : 0), -0.06, 0.06);
      camera.rotateZ(VG.damp(camState.roll, roll, 6, dt));
      camState.roll = roll;
    }

    const targetFov = 62 + speedRatio * 9 + P.boostI * 13 + (P.perfectTimer > 0 ? 7 : 0);
    camState.fov = VG.damp(camState.fov, targetFov, 5, dt);
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();

    moon.position.set(P.pos.x + 40, P.pos.y + 70, P.pos.z + 25);
    moon.target.position.set(P.pos.x, P.pos.y, P.pos.z);
    moon.target.updateMatrixWorld();

    // taillight trails (player + rivals)
    const ud = P.model.userData;
    const tl = effects.trail(0);
    const a = new V3(-0.26, 0.72, -2.15).applyMatrix4(P.model.matrixWorld);
    const b = new V3(0.26, 0.72, -2.15).applyMatrix4(P.model.matrixWorld);
    // light trails only while braking or on nitro: a constant red stripe on the road
    // read as a bug, not as a taillight
    const trailOn = !!input.brake || P.boosting || P.boostI > 0.12;
    tl.color.set(P.boosting ? 0x66d4ff : 0xff2244);
    tl.push(a, b, trailOn);
    tl.update(trailOn);
    S.rivals.forEach((r, i) => {
      const tr = effects.trail(i + 1);
      if (r.alive) {
        const pa = new V3(-0.4, 0.7, -2.1).applyMatrix4(r.model.matrixWorld);
        const pb = new V3(0.4, 0.7, -2.1).applyMatrix4(r.model.matrixWorld);
        tr.push(pa, pb, true);
        tr.update(true);
      } else {
        tr.update(false);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* race flow                                                           */
  /* ------------------------------------------------------------------ */
  function rankOfPlayer() {
    if (!S.track || !S.race) return 1;
    const pp = P.lap * S.track.totalLen + P.s;
    let rank = 1;
    for (const r of S.rivals) {
      if (!r.alive) continue;
      if (r.progress > pp) rank++;
    }
    return rank;
  }

  function rankOfRival(r) {
    if (!S.track) return 6;
    const rp = r.lap * S.track.totalLen + r.s;
    let rank = 1;
    if (P.lap * S.track.totalLen + P.s > rp) rank++;
    for (const o of S.rivals) {
      if (o === r || !o.alive) continue;
      if (o.progress > r.progress) rank++;
    }
    return rank;
  }

  function finishRace() {
    P.finished = true;
    const rank = rankOfPlayer();
    const total = S.rivals.length + 1;
    const posText = rank === 1 ? '1st' : rank === 2 ? '2nd' : rank === 3 ? '3rd' : rank + 'th';
    const credits = (total - rank + 1) * 900 + P.takedowns * 260 + P.perfects * 140 + P.destroyed * 25 + P.itemsUsed * 60;
    S.save.credits += credits;
    S.save.races = (S.save.races || 0) + 1;
    const prevBest = S.save.bestLap[S.trackId];
    if (!prevBest || P.bestLap < prevBest) S.save.bestLap[S.trackId] = P.bestLap;
    VG.store(S.save);
    S.mode = 'result';
    VG.HUD.setPlay(false);
    VG.HUD.setTouch(false);
    VG.HUD.renderResult({
      posText, time: P.time, best: P.bestLap, takedowns: P.takedowns,
      topKmh: P.topKmh, perfects: P.perfects, credits, totalCredits: S.save.credits,
      itemsUsed: P.itemsUsed, itemsTaken: P.itemsTaken,
      title: rank === 1 ? 'VICTORY' : 'FINISH'
    });
    VG.HUD.show('screen-result');
    VG.Audio.update({ active: false }, 0.016);
  }

  /* ------------------------------------------------------------------ */
  /* garage UI state                                                     */
  /* ------------------------------------------------------------------ */
  function garageState() {
    return {
      credits: S.save.credits,
      takedowns: S.save.takedowns || 0,
      owned: S.save.owned,
      tuning: S.save.tuning,
      bestLap: S.save.bestLap || {},
      car: carDefCurrent(),
      tracks: VG.TRACKS,
      trackId: S.trackId,
      laps: S.laps,
      onTrack(id) {
        S.trackId = id;
        S.save.trackId = id;
        VG.store(S.save);
        VG.Audio.ui(true);
        refreshGarage();
      },
      onLaps(n) {
        S.laps = n;
        refreshGarage();
      }
    };
  }

  function refreshGarage() {
    VG.HUD.renderGarage(garageState());
    const def = carDefCurrent();
    setShowroomCar(def);
    document.getElementById('carPrev').onclick = () => {
      S.carIndex = (S.carIndex + VG.CARS.length - 1) % VG.CARS.length;
      VG.Audio.ui(false);
      refreshGarage();
    };
    document.getElementById('carNext').onclick = () => {
      S.carIndex = (S.carIndex + 1) % VG.CARS.length;
      VG.Audio.ui(true);
      refreshGarage();
    };
    document.getElementById('carBuy').onclick = () => {
      const c = carDefCurrent();
      if (S.save.owned.includes(c.id)) return;
      if (S.save.credits < c.price) return;
      S.save.credits -= c.price;
      S.save.owned.push(c.id);
      VG.store(S.save);
      VG.Audio.perfect();
      refreshGarage();
    };
    document.querySelectorAll('.tune-btn').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.k;
        const c = carDefCurrent();
        if (!S.save.owned.includes(c.id)) return;
        const t = S.save.tuning[c.id] || (S.save.tuning[c.id] = { engine: 0, tires: 0, nitro: 0 });
        if (t[k] >= 5) return;
        const cost = 1500 * (t[k] + 1);
        if (S.save.credits < cost) { VG.HUD.toast('크레딧 부족', '#ff8a5a'); return; }
        S.save.credits -= cost;
        t[k]++;
        VG.store(S.save);
        VG.Audio.ui(true);
        refreshGarage();
      };
    });
    document.getElementById('startRace').onclick = () => {
      const c = carDefCurrent();
      if (!S.save.owned.includes(c.id)) { VG.HUD.toast('먼저 차량을 구매하세요', '#ff8a5a'); return; }
      VG.Audio.ui(true);
      startRace();
    };
  }

  function goGarage() {
    S.mode = 'garage';
    camView = 0; applyCamView();
    VG.Audio.update({ active: false }, 0.016);
    VG.HUD.show('screen-garage');
    VG.HUD.setTouch(false);
    VG.Audio.resume();
    if (!S.showroom) {
      S.showroom = buildShowroom();
      scene.add(S.showroom);
    }
    S.showroom.visible = true;
    S.world.visible = false;
    scene.environment = makeStudioEnv().texture;
    scene.fog = null;
    hemi.intensity = 0.5;
    moon.intensity = 0.5;
    refreshGarage();
  }

  function goTitle() {
    S.mode = 'title';
    camView = 0; applyCamView();
    VG.HUD.show('screen-title');
    if (!S.showroom) {
      S.showroom = buildShowroom();
      scene.add(S.showroom);
    }
    S.showroom.visible = true;
    S.world.visible = false;
    scene.environment = makeStudioEnv().texture;
    scene.fog = null;
    hemi.intensity = 0.5;
    moon.intensity = 0.5;
    setShowroomCar(VG.CARS[0]);
  }

  /* ------------------------------------------------------------------ */
  /* input                                                               */
  /* ------------------------------------------------------------------ */
  function bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      switch (e.code) {
        case 'ArrowLeft': case 'KeyA': input.left = true; break;
        case 'ArrowRight': case 'KeyD': input.right = true; break;
        case 'ArrowDown': case 'KeyS': input.brake = true; break;
        case 'ArrowUp': case 'KeyW': break;
        case 'ShiftLeft': case 'ShiftRight': input.drift = true; break;
        case 'Space': input.nitro = true; e.preventDefault(); break;
        case 'KeyQ': input.spin = true; spinRequest = true; break;
        case 'KeyV': cycleCamView(); break;
        case 'KeyF': case 'KeyE':
          if (S.mode === 'race') useItemRequest = true;
          break;
        case 'Enter':
          if (S.mode === 'title') { VG.Audio.resume(); goGarage(); }
          else if (S.mode === 'garage') { document.getElementById('startRace').click(); }
          break;
        case 'Escape':
          if (S.mode === 'race') pauseRace();
          else if (S.mode === 'paused') resumeRace();
          break;
        case 'KeyP':
          if (S.mode === 'race') pauseRace(); else if (S.mode === 'paused') resumeRace();
          break;
        case 'KeyR':
          if (S.mode === 'race' || S.mode === 'result') startRace();
          break;
      }
    });
    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'ArrowLeft': case 'KeyA': input.left = false; break;
        case 'ArrowRight': case 'KeyD': input.right = false; break;
        case 'ArrowDown': case 'KeyS': input.brake = false; break;
        case 'ShiftLeft': case 'ShiftRight': input.drift = false; break;
        case 'Space': input.nitro = false; break;
        case 'KeyQ': input.spin = false; break;
      }
    });

    // touch buttons
    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const down = (e) => {
        e.preventDefault();
        VG.Audio.resume();
        input[key] = true;
        if (key === 'spin') spinRequest = true;
        el.classList.add('press');
      };
      const up = (e) => {
        e.preventDefault();
        input[key] = false;
        el.classList.remove('press');
      };
      el.addEventListener('pointerdown', down, { passive: false });
      el.addEventListener('pointerup', up, { passive: false });
      el.addEventListener('pointercancel', up, { passive: false });
      el.addEventListener('pointerleave', up, { passive: false });
    };
    bind('btnLeft', 'left');
    bind('btnRight', 'right');
    bind('btnDrift', 'drift');
    bind('btnNitro', 'nitro');
    bind('btnSpin', 'spin');

    const itemBtn = document.getElementById('btnItem');
    if (itemBtn) {
      itemBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        VG.Audio.resume();
        useItemRequest = true;
        itemBtn.classList.add('press');
        setTimeout(() => itemBtn.classList.remove('press'), 120);
      }, { passive: false });
    }

    // title / screens tap
    const titleEl = document.getElementById('screen-title');
    const go = (e) => {
      e.preventDefault();
      VG.Audio.resume();
      if (S.mode === 'title') goGarage();
    };
    titleEl.addEventListener('pointerdown', go);
    titleEl.addEventListener('click', go);

    document.getElementById('btnRetry').onclick = () => startRace();
    document.getElementById('btnGarage').onclick = () => goGarage();
    document.getElementById('btnResume').onclick = () => resumeRace();
    document.getElementById('btnQuit').onclick = () => { S.mode = 'garage'; goGarage(); };

    // first touch => show controls
    window.addEventListener('touchstart', () => {
      if (!S.touch) { S.touch = true; if (S.mode === 'race') VG.HUD.setTouch(true); }
    }, { passive: true });
  }

  function pauseRace() {
    S.mode = 'paused';
    VG.HUD.show('screen-pause');
    VG.Audio.update({ active: false }, 0.016);
  }
  function resumeRace() {
    S.mode = 'race';
    VG.HUD.show(null);
    VG.HUD.setPlay(true);
    VG.HUD.setTouch(S.touch);
    VG.Audio.resume();
  }

  /* ------------------------------------------------------------------ */
  /* main loop                                                           */
  /* ------------------------------------------------------------------ */
  function hudState() {
    return {
      pos: rankOfPlayer(), total: S.rivals.length + 1,
      lap: Math.max(1, P.lap), laps: S.race ? S.race.laps : S.laps,
      time: P.time, best: P.bestLap,
      credits: S.save.credits + Math.floor(P.time * 0), takedowns: P.takedowns,
      kmh: P.speed * 3.6, maxKmh: 340,
      nitro: P.nitro, nitroMax: P.nitroMax,
      perfect: P.perfectTimer > 0, boostActive: P.boosting,
      rpm: P.rpm, gear: P.gear,
      heldNitro: P.holding,
      perfectZone: [0.33, 0.77],
      item: P.item, itemPending: P.itemPending, itemRollT: P.itemRollT,
      itemUseCd: P.itemUseCd, driftStage: P.driftStage, driftCharge: P.driftCharge,
      shieldT: P.shieldT, spinOut: P.spinOutT > 0, boostT: Math.max(P.itemBoostT, P.driftBoostT)
    };
  }

  function simulate(dt) {
    S.clock += dt;
    if (S.mode === 'race') {
      if (S.race && S.race.countdown > 0) {
        S.race.countdown -= dt;
        if (S.race.countdown <= 0.6 && !S.race.started) {
          S.race.started = true;
          VG.HUD.toast('GO!', '#7dffd4');
          VG.Audio.ui(true);
        }
      }
      const racing = !S.race || S.race.countdown <= 0.6;
      if (racing) {
        P.time += dt;
        updatePlayer(dt);
      } else {
        VG.Audio.update({ active: true, rpm: 0.2, gear: 1, throttle: 0, speedRatio: 0, drift: 0, nitro: 0 }, dt);
      }
      updateRivals(dt);
      if (S.items) S.items.update(dt, racerList(), onItemHit);
      updateCamera(dt);
    } else if (S.mode === 'garage' || S.mode === 'title') {
      // showroom camera orbit
      const t = S.clock;
      if (S.pinCam) { /* verification camera holds the shot */ } else {
      const r = S.mode === 'garage' ? 9.6 : 11.5;
      camera.position.set(Math.sin(t * 0.16) * r, 3.4 + Math.sin(t * 0.3) * 0.3, Math.cos(t * 0.16) * r);
      camera.fov = 42;
      camera.updateProjectionMatrix();
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 1.0, 0);
      if (S.showroomCar) S.showroomCar.rotation.y = 0.6 + Math.sin(t * 0.25) * 0.5;
      }
      if (S.showroomCar && S.pinCam) S.showroomCar.rotation.y = S.pinYaw || 0;
      moon.position.set(8, 16, 10);
      moon.target.position.set(0, 0.6, 0);
      moon.target.updateMatrixWorld();
    } else if (S.mode === 'result' || S.mode === 'paused') {
      updateCamera(dt * 0.15);
    }
    // slow motion
    if (S.slowmo > 0) {
      S.slowmo -= dt;
      S.timeScale = VG.damp(S.timeScale, 0.32, 9, dt);
    } else {
      S.timeScale = VG.damp(S.timeScale, 1, 3.5, dt);
    }
    S.flash = Math.max(0, S.flash - dt * 2.6);
  }

  function renderFrame() {
    const speedRatio = VG.clamp(P.speed / (P.baseMax || 70), 0, 1.4);
    const boosting = P.boostI || 0;
    const blur = (S.mode === 'race' ? (speedRatio * 0.32 + boosting * 0.9 + (P.perfectTimer > 0 ? 0.35 : 0)) : 0.12 + S.mode === 'garage' ? 0 : 0);
    post.render(scene, camera, {
      time: S.clock,
      blur: S.mode === 'race' ? blur : 0.08,
      streak: S.mode === 'race' ? boosting * 0.6 : 0,
      perfect: P.perfectTimer > 0 ? VG.clamp(P.perfectTimer, 0, 1) : 0,
      flash: S.flash,
      exposure: 1.06,
      bloom: 0.34,
      vignette: 0.60
    });
  }

  let last = performance.now();
  let acc = 0;
  const FIXED = 1 / 60;
  let frameCount = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    let dtReal = (now - last) / 1000;
    last = now;
    if (dtReal > 0.25) dtReal = 0.25;

    // fixed timestep so physics, collisions and slow motion stay stable at any frame rate
    acc += dtReal * (S.mode === 'race' ? S.timeScale : 1);
    let steps = 0;
    while (acc >= FIXED && steps < 10) {
      simulate(FIXED);
      acc -= FIXED;
      steps++;
    }
    if (steps === 10) acc = 0;

    if (S.mode === 'race') {
      VG.HUD.update(hudState());
      VG.HUD.drawMinimap(
        { x: P.pos.x, z: P.pos.z, yaw: P.yaw },
        S.rivals.map((r) => ({ alive: r.alive, pos: r.model.position, respawnIn: r.respawn }))
      );
    }
    effects.update(Math.max(FIXED, dtReal * 0.9), camera.position);
    renderFrame();
    frameCount++;
    S.frames = frameCount;
  }

  /* ------------------------------------------------------------------ */
  /* resize + boot                                                       */
  /* ------------------------------------------------------------------ */
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pr = lowQ ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, w > 1400 ? 1.5 : 2);
    renderer.setPixelRatio(pr);
    post.setSize(w, h, pr);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  const params = new URLSearchParams(location.search);
  if (params.get('touch') === '1' || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches)) S.touch = true;

  VG.HUD.init();
  bindInput();
  mountCamBadge();
  goTitle();
  resize();
  VG.Audio.setMuted(!S.save.settings.sound);

  // warm up shaders so the first race frame is not a stall
  renderFrame();

  window.addEventListener('visibilitychange', () => {
    if (document.hidden && S.mode === 'race') pauseRace();
  });

  requestAnimationFrame(loop);

  /* ------------------------------------------------------------------ */
  /* debug / verification API                                            */
  /* ------------------------------------------------------------------ */
  VG.debug = {
    scene: () => scene,
    camera: () => camera,
    nearby(radius) {
      const r = radius || 6;
      const out = [];
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const p = o.getWorldPosition(new V3());
        const d = p.distanceTo(camera.position);
        if (d < r) out.push({ type: o.geometry && o.geometry.type, dist: +d.toFixed(2), pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], mat: Array.isArray(o.material) ? 'multi' : (o.material && o.material.type) });
      });
      return out.sort((a, b) => a.dist - b.dist).slice(0, 12);
    },
    state() {
      return {
        mode: S.mode, frames: S.frames,
        kmh: P.speed * 3.6, speed: P.speed, nitro: P.nitro, nitroMax: P.nitroMax,
        fov: camera.fov, boosting: P.boosting, boostI: P.boostI, perfectTimer: P.perfectTimer,
        airborne: P.airborne, airY: P.airY, spinning: P.spinning, spinAngle: P.spinAngle,
        drift: P.driftAmt, drifting: P.drifting, gear: P.gear, rpm: P.rpm,
        takedowns: P.takedowns, destroyed: P.destroyed, lap: P.lap, s: P.s, perfects: P.perfects, chargeT: P.chargeT,
        rank: rankOfPlayer(), rivals: S.rivals.length,
        timeScale: S.timeScale, shake: S.shake, flash: S.flash,
        car: carDefCurrent().id, track: S.trackId,
        pos: { x: P.pos.x, y: P.pos.y, z: P.pos.z },
        lat: P.lat, offRoad: Math.abs(P.lat) > (S.track ? S.track.width / 2 - 0.5 : 0),
        input: { left: input.left, right: input.right, drift: input.drift, nitro: input.nitro, brake: input.brake },
        camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        time: P.time, bestLap: P.bestLap, credits: S.save.credits,
        obstaclesAlive: S.obstacles.filter((o) => o.alive).length,
        item: P.item, itemPending: P.itemPending, itemsUsed: P.itemsUsed, itemsTaken: P.itemsTaken,
        driftStage: P.driftStage, driftCharge: P.driftCharge, driftBoostT: P.driftBoostT,
        shieldT: P.shieldT, spinOutT: P.spinOutT, itemBoostT: P.itemBoostT,
        itemBoxes: S.items ? S.items.boxes.filter((b) => b.active).length : 0,
        rockets: S.items ? S.items.rockets.length : 0,
        shocks: S.items ? S.items.shocks.length : 0,
        traps: S.items ? S.items.traps.length : 0,
        rivalItems: S.rivals.map((r) => r.item),
        touch: S.touch, contextLost: renderer.getContext().isContextLost(), lowQ
      };
    },
    simulate(seconds) {
      const steps = Math.round((seconds || 1) * 60);
      for (let i = 0; i < steps; i++) simulate(1 / 60);
      effects.update(1 / 60, camera.position);
      VG.HUD.update(hudState());
      return this.state();
    },
    setInput(obj) { Object.assign(input, obj); },
    clearInput() { Object.assign(input, { left: false, right: false, drift: false, nitro: false, brake: false, spin: false }); },
    startRace(trackId, carId) {
      if (trackId) S.trackId = trackId;
      if (carId) {
        const i = VG.CARS.findIndex((c) => c.id === carId);
        if (i >= 0) { S.carIndex = i; if (!S.save.owned.includes(carId)) S.save.owned.push(carId); }
      }
      startRace();
      return this.state();
    },
    goGarage() { goGarage(); },
    showCar(id) {
      const i = VG.CARS.findIndex((c) => c.id === id);
      if (i >= 0) { S.carIndex = i; if (!S.save.owned.includes(id)) S.save.owned.push(id); }
      if (S.showroom) setShowroomCar(carDefCurrent());
      if (S.hudRefresh) S.hudRefresh();
      return carDefCurrent().id;
    },
    cam(az, el, dist, lookY, yaw) {
      const a = (az || 0) * PI / 180, e = (el || 8) * PI / 180;
      const d = dist || 8.4, ly = lookY == null ? 0.75 : lookY;
      camera.position.set(Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d + ly, Math.cos(a) * Math.cos(e) * d);
      camera.lookAt(0, ly, 0);
      camera.fov = 34;
      camera.updateProjectionMatrix();
      S.pinCam = true;
      S.pinYaw = (yaw || 0) * PI / 180;
      if (S.showroomCar) S.showroomCar.rotation.y = S.pinYaw;
      return { az, el, dist: d, cam: camera.position.toArray() };
    },
    unpin() { S.pinCam = false; },
    skipCountdown() { if (S.race) S.race.countdown = 0.5; },
    placeAt(progress, speed) {
      if (!S.track) return null;
      const d = VG.clamp(progress, 0, 0.999) * S.track.totalLen;
      const info = S.track.sAt(d);
      P.pos.set(info.p.x, info.p.y, info.p.z);
      P.yaw = Math.atan2(info.t.x, info.t.z);
      P.speed = speed || 58; P.velLat = 0; P.airY = 0; P.airborne = false;
      P.lastIdx = info.idx; P.s = info.dist; P.prevS = info.dist;
      return { s: P.s };
    },
    jumpToRamp(index) {
      if (!S.track) return null;
      const r = S.track.ramps[(index || 0) % S.track.ramps.length];
      const info = S.track.sAt(r.dist - 26);
      P.pos.set(info.p.x + info.r.x * r.lat, info.p.y, info.p.z + info.r.z * r.lat);
      P.yaw = Math.atan2(info.t.x, info.t.z);
      P.speed = 55; P.velLat = 0; P.airborne = false; P.airY = 0;
      P.lastIdx = info.idx; P.s = info.dist - 26; P.prevS = P.s;
      return { s: P.s, ramp: r.dist };
    },
    jumpToObstacle() {
      if (!S.track) return null;
      const o = S.obstacles.find((ob) => ob.alive);
      if (!o) return null;
      const info = S.track.sAt(o.dist - 12);
      P.pos.set(info.p.x + info.r.x * o.lat, info.p.y, info.p.z + info.r.z * o.lat);
      P.yaw = Math.atan2(info.t.x, info.t.z);
      P.speed = 48; P.velLat = 0;
      P.lastIdx = info.idx; P.s = info.dist - 12; P.prevS = P.s;
      return { s: P.s, obstacle: o.type, lat: o.lat };
    },
    jumpBehindRival() {
      const r = S.rivals.find((x) => x.alive);
      if (!r) return null;
      const info = S.track.sAt((r.s - 6 + S.track.totalLen) % S.track.totalLen);
      P.pos.set(info.p.x + info.r.x * r.lat, info.p.y, info.p.z + info.r.z * r.lat);
      P.yaw = Math.atan2(info.t.x, info.t.z);
      P.speed = r.speed + 16; P.velLat = 0; P.boostI = 1;
      P.lastIdx = info.idx; P.s = info.dist; P.prevS = P.s;
      return { rival: r.def.id, s: r.s };
    },
    finish() { finishRace(); return this.state(); },
    setNitro(v) { P.nitro = VG.clamp(v, 0, P.nitroMax); },
    perfectNitro() {
      input.nitro = false;
      P.holding = false; P.chargeT = 0;
      P.nitro = P.nitroMax;
      input.nitro = true;
      for (let i = 0; i < 240 && P.chargeT < 1.2; i++) this.simulate(1 / 60);
      input.nitro = false;
      return this.simulate(0.05);
    },
    credits(v) { S.save.credits = v; VG.store(S.save); },
    giveItem(id) {
      P.item = id && VG.ITEMS.DEFS[id] ? id : 'rocket';
      P.itemPending = null; P.itemRollT = 0;
      return P.item;
    },
    useItem() { useItemRequest = true; return this.simulate(0.06); },
    spawnTrap(kind) {
      if (S.items) S.items.dropTrap(P.pos.clone(), P.yaw, 'player', kind || 'banana');
      return S.items ? S.items.traps.length : 0;
    },
    boxAt(i) { return S.items ? S.items.boxes[i] : null; },
    teleportToBox(i) {
      const b = S.items && S.items.boxes[i];
      if (!b) return null;
      P.pos.copy(b.pos); P.pos.y = b.baseY - 1.15;
      P.lastIdx = S.track.nearest(P.pos, P.lastIdx);
      S.items.boxes[i].active = true;
      return { x: b.pos.x, z: b.pos.z };
    },
    hitPlayerByItem(kind) { hitPlayer(kind || 'rocket', 'rival0'); return { spinOutT: P.spinOutT, hitT: P.hitT }; },
    hitRivalByItem(kind) {
      const r = S.rivals.find((x) => x.alive);
      if (r) hitRival(r, kind || 'rocket', 'player');
      return !!r;
    },
    setDriftCharge(v) { P.driftCharge = v; return P.driftStage; },
    perf() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : -1 }; },
    trackInfo() { return S.track ? { id: S.trackId, len: Math.round(S.track.totalLen), width: S.track.width, boxes: S.track.itemBoxes.length, ramps: S.track.ramps.length, obstacles: S.track.obstacles.length, meshes: S.world.children.length } : null; },
    camView(i) { camView = VG.clamp(i | 0, 0, CAM_VIEWS.length - 1); applyCamView(); return CAM_VIEWS[camView]; },
  };
})();
