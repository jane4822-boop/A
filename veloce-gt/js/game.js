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
  moon.shadow.camera.left = -70;
  moon.shadow.camera.right = 70;
  moon.shadow.camera.top = 70;
  moon.shadow.camera.bottom = -70;
  moon.shadow.bias = -0.0009;
  moon.shadow.normalBias = 0.03;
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
    destroyed: 0, finished: false, spinBoost: 0
  };

  const input = { left: false, right: false, drift: false, nitro: false, brake: false, spin: false };
  let spinRequest = false;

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
    for (let i = 0; i < 420; i++) {
      const x = rnd() * W, y = rnd() * H * 0.55;
      const a = 0.15 + rnd() * 0.75;
      const r = rnd() * 1.3;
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
    if(scene.background?.isTexture)scene.background.dispose();
    scene.background = sky;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rig=new THREE.Scene();
    rig.background=sky;
    const panel=new THREE.BoxGeometry(6,.82,.12);
    const lights=[new THREE.MeshBasicMaterial({color:new THREE.Color(6,8,11)}),
      new THREE.MeshBasicMaterial({color:new THREE.Color(10,7,5)})];
    for(let i=0;i<12;i++){
      const a=i*PI/6,bank=new THREE.Mesh(panel,lights[i%2]);
      bank.position.set(Math.sin(a)*22,6+(i%3)*2,Math.cos(a)*22);
      bank.lookAt(0,0,0);rig.add(bank);
    }
    const rt=pmrem.fromScene(rig,0,.1,100);
    panel.dispose();lights.forEach(m=>m.dispose());
    if (envTarget) envTarget.dispose();
    envTarget = rt;
    scene.environment = rt.texture;
    scene.fog = new THREE.FogExp2(def.fog, def.theme === 'tunnel' ? 0.0034 : 0.0026);
    hemi.intensity = def.theme === 'tunnel' ? 0.5 : 0.6;
    hemi.color.setHex(def.accent[0]);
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
    const W = 512, H = 256;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a1020');
    bg.addColorStop(0.5, '#1a2340');
    bg.addColorStop(1, '#05070d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // softboxes
    const boxes = [
      [W * 0.18, H * 0.18, 150, 60, 'rgba(255,255,255,0.95)'],
      [W * 0.62, H * 0.14, 180, 50, 'rgba(190,225,255,0.95)'],
      [W * 0.86, H * 0.35, 90, 120, 'rgba(255,80,200,0.7)'],
      [W * 0.40, H * 0.55, 220, 30, 'rgba(120,170,255,0.35)']
    ];
    for (const [x, y, w, h, col] of boxes) {
      const grd = g.createRadialGradient(x, y, 1, x, y, Math.max(w, h) * 0.6);
      grd.addColorStop(0, col);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.beginPath(); g.ellipse(x, y, w * 0.6, h * 0.6, 0, 0, 6.3); g.fill();
    }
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
      new THREE.MeshPhysicalMaterial({ color: 0x0a0d14, roughness: 0.18, metalness: 0.9, clearcoat: 1, clearcoatRoughness: 0.05 })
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
    const key = new THREE.PointLight(0xffffff, 620, 46, 2);
    key.position.set(6.5, 7.5, 7);
    const fill = new THREE.PointLight(0x86c4ff, 380, 46, 2);
    fill.position.set(-8, 5.5, -5);
    const rim = new THREE.PointLight(0xff3fb0, 420, 46, 2);
    rim.position.set(0, 4.5, -10);
    const top = new THREE.SpotLight(0xdfefff, 900, 30, 0.9, 0.6, 1.6);
    top.position.set(0, 12, 0);
    top.target.position.set(0, 0, 0);
    g.add(key, fill, rim, top, top.target);
    g.userData.lights = { key, fill, rim, top };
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
        mats.forEach((m) => { for(const tex of new Set([m.map,m.normalMap,m.roughnessMap]))tex?.dispose(); if (m.dispose) m.dispose(); });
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

  const el=id=>document.getElementById(id);
  const views=['CHASE','BUMPER','COCKPIT','HELI'];
  const grades=['LQ','MQ','HQ','ULTRA'];
  let view=0,manual=-1,grade=lowQ?1:2,elapsed=0,frames=0,good=0;
  function cycleView(){
    if(S.mode!=='race')return;
    view=(view+1)%4;
    el('camView').textContent='V · '+views[view];
    el('cabin').hidden=view!==2;
    el('camView').blur();
  }
  el('cabin').hidden=true;
  el('camView').onclick=cycleView;
  el('detail').onclick=()=>{
    manual=manual===-1?3:manual-1;
    grade=manual===-1?(lowQ?1:2):manual;
    elapsed=frames=good=0;
    resize();el('detail').blur();
  };
  function adapt(dt){
    if(manual!==-1||dt<=0||document.hidden)return;
    elapsed+=dt;frames++;
    if(elapsed<2.5)return;
    const fps=frames/elapsed;
    elapsed=frames=0;
    good=fps>57?good+1:0;
    if(fps<47&&grade>0){grade--;resize();}
    else if(good>=3&&grade<(lowQ?1:3)){grade++;good=0;resize();}
  }

  // Sample elapsed times at 5 m gates. Compare consecutive cars at the same gate.
  const rows=Array.from({length:6},()=>{
    const node=document.createElement('div');
    node.innerHTML='<b></b><strong></strong><span></span>';
    el('tower').append(node);return node;
  });
  function telemetry(){
    const len=S.track.totalLen;
    const grid=[{car:P,name:'YOU',d:P.lap*len+P.s,alive:true},
      ...S.rivals.map(r=>({car:r,name:r.def.name.slice(0,3),d:r.progress,alive:r.alive}))];
    for(const {car,d,alive} of grid){
      if(!alive)continue;
      const gate=Math.floor(d/5);
      if(car.gate!==gate){
        car.gate=gate;
        car.times??=new Map();
        car.times.set(gate,P.time);
      }
    }
    if(S.race.nextTower>P.time)return;
    S.race.nextTower=P.time+.10;
    grid.sort((a,b)=>Number(b.alive)-Number(a.alive)||b.d-a.d);
    grid.forEach(({car,name,d,alive},i)=>{
      const node=rows[i],front=grid[i-1];
      let interval='LEADER';
      if(!alive)interval='OUT';
      else if(front){
        const stamp=front.car.times?.get(car.gate);
        const gap=!stamp||front.car.gate===car.gate?(front.d-d)/Math.max(25,front.car.speed):car.times.get(car.gate)-stamp;
        interval='+'+Math.max(0,gap).toFixed(2)+'s';
      }
      node.classList.toggle('me',car===P);
      node.children[0].textContent=i+1;
      node.children[1].textContent=name;
      node.children[2].textContent=interval;
    });
    const split=el('split'),r=S.race;
    if(r.until>P.time){
      split.textContent=r.split;split.style.color=r.color;
    }else{
      split.textContent='S'+(r.sector+1)+' · '+VG.fmtTime(P.time-r.sectorStart)+'  Δ —';
      split.style.color='#b6e5ff';
    }
  }
  function sectorEnd(){
    const r=S.race,i=r.sector,t=P.time-r.sectorStart,b=r.pb[i];
    r.split='S'+(i+1)+' · '+VG.fmtTime(t)+'  Δ '+(b?(t>=b?'+':'')+(t-b).toFixed(3):'—');
    r.color=!b||t<b?'#52ffbd':'#ffc25d';
    r.until=P.time+4;r.pb[i]=Math.min(b||Infinity,t);
    r.sectorStart=P.time;r.sector=(i+1)%3;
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
    const hero = new THREE.PointLight(0x9fd4ff, 68, 32, 2);
    hero.position.set(0, 4.6, 1.2);
    P.model.add(hero);
    const heroTail = new THREE.PointLight(0xff3355, 2.8, 12, 2);
    heroTail.position.set(0, 1.3, -3.2);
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
    P.lastIdx = startSample.idx; P.lastInfo=S.track.infoAt(P.pos,P.lastIdx); P.s = startSample.dist; P.prevS = P.s;
    P.lap = 0; P.finished = false; P.time = 0; P.lapStart = 0; P.bestLap = 0;
    P.takedowns = 0; P.perfects = 0; P.topKmh = 0; P.destroyed = 0;
    P.boosting = false; P.holding = false; P.chargeT = 0; P.boostI = 0; P.perfectTimer = 0;
    P.drifting = false; P.driftAmt = 0; P.spinRot = 0; P.spinning = false; P.spinAngle = 0;
    P.gear = 1; P.rpm = 0.2;
    P.times=new Map();P.gate=null;P.dive=0;
    P.model.rotation.order='YXZ';
    P.model.rotation.y=P.yaw;
    camState.pos.copy(P.pos).addScaledVector(startSample.t,-6);camState.pos.y+=2.2;
    camState.look.copy(P.pos).addScaledVector(startSample.t,11);
    P.model.position.copy(P.pos);
    P.model.visible = true;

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
        speed: 0, base, alive: true, respawn: 0, progress: rs,
        trailA: i * 1, wobble: Math.random() * 6.28
      });
      const info = S.track.sAt(rs);
      model.position.set(info.p.x + info.r.x * rlat, info.p.y, info.p.z + info.r.z * rlat);
      model.rotation.y = Math.atan2(info.t.x, info.t.z);
    }

    S.race = { sector:0,sectorStart:0,pb:[],startTime: performance.now(), laps: S.laps, countdown: 3.6, finished: false };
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
    const maxSpeed = P.baseMax * (1 + 0.30 * P.boostI + (P.perfectTimer > 0 ? 0.20 : 0));

    // ---- nitro input (multi-stage / perfect release) ----
    if (input.nitro && P.nitro > 0.5 && !P.airborne) {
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

    if (!P.airborne) {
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
    const accel = P.baseAccel * (1 + P.boostI * 1.5) * (offRoad0 ? 0.4 : 1);
    if (P.speed < target) {
      P.speed = Math.min(target, P.speed + accel * dt);
    } else {
      const decel = input.brake ? 34 : (offRoad0 ? 16 : 12);
      P.speed = Math.max(0, P.speed - decel * dt);
    }
    if (P.airborne) P.speed = Math.max(0, P.speed - 2 * dt);

    // ---- drifting feedback ----
    const driftAngle = Math.atan2(P.velLat, Math.max(1, P.speed));
    P.driftAmt = VG.damp(P.driftAmt, P.drifting ? VG.clamp(Math.abs(driftAngle) * 1.8, 0, 1) : 0, 8, dt);
    if (P.drifting) {
      P.driftTime += dt;
      P.driftScore += Math.abs(P.velLat) * dt;
      P.nitro = Math.min(P.nitroMax, P.nitro + (5.2 + stats.nitro * 4) * P.driftAmt * dt);
    } else {
      P.driftTime = Math.max(0, P.driftTime - dt * 2);
    }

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
    if (Math.abs(P.lat) > limit + 7.5) {
      // solid barrier: clamp back onto the run-off and scrub speed once
      const over = Math.abs(P.lat) - (limit + 7.5);
      P.pos.x -= info.right.x * over * Math.sign(P.lat);
      P.pos.z -= info.right.z * over * Math.sign(P.lat);
      P.lat = Math.sign(P.lat) * (limit + 7.5);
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

    if(P.lap>0&&S.race.sector<2&&P.s>=track.totalLen*(S.race.sector+1)/3)sectorEnd();
    // ---- lap logic ----
    if (P.prevS > track.totalLen * 0.75 && P.s < track.totalLen * 0.25) {
      P.lap++;
      const lt = P.time - P.lapStart;
      P.lapStart = P.time;
      if(P.lap===1){S.race.sectorStart=P.time;S.race.sector=0;}
      if (P.lap > 1 && S.race.sector===2) {
        sectorEnd();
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
    P.dive=VG.damp(P.dive,input.brake&&!P.airborne?Math.min(1,P.speed/18):0,10,dt);
    P.model.rotation.x+=P.dive*.045;
    const ud = P.model.userData;
    const wheelSpin = P.speed * dt / 0.36;
    ud.wheels.forEach((w) => {
      w.children.forEach((ch, i) => { if (i < 1) ch.rotation.x -= wheelSpin; });
      if (w.userData.steer) w.rotation.y = steer * 0.42;
    });
    // brake / tail light brightness
    ud.tailMat.emissiveIntensity = input.brake ? 4.2 : 1.5 + (P.boosting ? 0.6 : 0);
    ud.glowMat.opacity = 0.2 + P.driftAmt * 0.4;
    P.model.updateMatrixWorld(true);

    // ---- speed derived visuals ----
    const kmh = P.speed * 3.6;
    P.topKmh = Math.max(P.topKmh, kmh);
    P.gear = VG.clamp(1 + Math.floor(VG.clamp(P.speed / P.baseMax, 0, 1) * 6.4), 1, 7);
    const gearPitch = P.baseMax / 6.4;
    P.rpm=P.gear===7?VG.clamp(.68+(P.speed/gearPitch-6)*.65,.68,1):
      VG.lerp(P.gear===1?.16:.58,1,(P.speed%gearPitch)/gearPitch);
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

    // audio state
    VG.Audio.update({
      active: S.mode === 'race',
      rpm: P.rpm, gear: P.gear,
      throttle: input.brake ? 0.1 : 1,
      speedRatio: P.speed / 85,
      drift: Math.max(P.driftAmt,Math.min(.72,Math.abs(P.velLat)*.055)*Math.min(1,P.speed/40)),
      nitro: P.boostI,
      boost: P.boosting,
      perfect: P.perfectTimer > 0
    }, dt);
  }

  function takedown(r) {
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
          r.lap = P.lap-(P.s<70?1:0);r.progress=r.lap*track.totalLen+back;
          effects.ring(r.model.position.clone(), 0x66ddff, 8);
        }
        continue;
      }
      // rubber banding
      const gap = (P.lap * track.totalLen + P.s) - (r.lap * track.totalLen + r.s);
      const targetSpeed = r.base * (gap > 40 ? 1.11 : gap < -60 ? 0.92 : 1.0);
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
      r.model.rotation.set(0, Math.atan2(info.t.x, info.t.z), bank);
      // wheel spin
      const ud = r.model.userData;
      ud.wheels.forEach((w) => {
        w.children.forEach((ch, i) => { if (i < 1) ch.rotation.x -= (r.speed * dt / 0.36); });
      });
      ud.tailMat.emissiveIntensity = 1.8;
      r.progress = r.lap * track.totalLen + r.s;
    }
  }

  /* ------------------------------------------------------------------ */
  /* camera                                                              */
  /* ------------------------------------------------------------------ */
  const camState = { pos: new V3(0, 6, 14), look: new V3(), fov: 58, roll: 0 };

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
    camState.pos.x = VG.damp(camState.pos.x, want.x, lambda, dt);
    camState.pos.y = VG.damp(camState.pos.y, want.y, lambda * 0.85, dt);
    camState.pos.z = VG.damp(camState.pos.z, want.z, lambda, dt);

    const lookAt = new V3(
      P.pos.x + fwd.x * 11.2 + right.x * drift * 5,
      P.pos.y + 1.18 + P.airY * 0.2,
      P.pos.z + fwd.z * 11.2 + right.z * drift * 5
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
    camera.position.copy(camState.pos).add(shakeOff);
    camera.up.set(0, 1, 0);
    camera.lookAt(camState.look);
    const roll = (drift * 0.5 + (input.left ? 0.02 : 0) - (input.right ? 0.02 : 0));
    camera.rotateZ(VG.damp(camState.roll, roll, 6, dt));
    camState.roll = roll;

    const vibration=(Math.max(0,speedRatio-.88)*2+P.boostI)*.012;
    if(view===1||view===2){
      camera.position.copy(P.pos).addScaledVector(fwd,view===1?2.42:.22);
      camera.position.y+=(view===1?.54:1.12)-P.dive*.07;
      const aim=camera.position.clone().addScaledVector(fwd,30);
      aim.y-=.6+P.dive*1.5;
      camera.lookAt(aim);camera.rotateZ(VG.clamp(drift*.1,-.055,.055));
      el('rim').style.transform='translateX(-50%) rotate('+((+input.left-input.right)*-40)+'deg)';
    }else if(view===3){
      camera.position.copy(P.pos).addScaledVector(fwd,-22).addScaledVector(right,14*Math.sin(t*.18));
      camera.position.y+=32;
      camera.lookAt(P.pos.clone().addScaledVector(fwd,8));
    }else camera.rotateX(-P.dive*.027);
    camera.translateY(vibration*Math.sin(t*103));camera.rotateZ(vibration*.12*Math.cos(t*84));
    const targetFov = [62,72,68,44][view] + speedRatio * 9 + P.boostI * 13 + (P.perfectTimer > 0 ? 7 : 0);
    camState.fov = VG.damp(camState.fov, targetFov, 5, dt);
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();

    moon.position.set(P.pos.x + 40, P.pos.y + 70, P.pos.z + 25);
    moon.target.position.set(P.pos.x, P.pos.y, P.pos.z);
    moon.target.updateMatrixWorld();

    // taillight trails (player + rivals)
    const ud = P.model.userData;
    const tl = effects.trail(0);
    const a = new V3(-0.42, 0.72, -2.1).applyMatrix4(P.model.matrixWorld);
    const b = new V3(0.42, 0.72, -2.1).applyMatrix4(P.model.matrixWorld);
    tl.color.set(P.boosting ? 0x66d4ff : 0xff2244);
    tl.push(a, b, true);
    tl.update(true);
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

  function finishRace() {
    P.finished = true;
    const rank = rankOfPlayer();
    const total = S.rivals.length + 1;
    const posText = rank === 1 ? '1st' : rank === 2 ? '2nd' : rank === 3 ? '3rd' : rank + 'th';
    const credits = (total - rank + 1) * 900 + P.takedowns * 260 + P.perfects * 140 + P.destroyed * 25;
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
        case 'KeyV': cycleView(); break;
        case 'KeyQ': input.spin = true; spinRequest = true; break;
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
      time: P.time-P.lapStart, best: P.bestLap,
      credits: S.save.credits + Math.floor(P.time * 0), takedowns: P.takedowns,
      kmh: P.speed * 3.6, maxKmh: 340,
      nitro: P.nitro, nitroMax: P.nitroMax,
      perfect: P.perfectTimer > 0, boostActive: P.boosting,
      rpm: P.rpm, gear: P.gear,
      heldNitro: P.holding,
      perfectZone: [0.33, 0.77]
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
      if(racing)updateRivals(dt);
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
    const inside=(view===1||view===2)&&P.model&&S.world.visible;
    if(inside)P.model.traverse(o=>{if(o.isMesh||o.isSprite)o.layers.disable(0);});
    post.render(scene, camera, {
      time: S.clock,
      blur: S.mode === 'race' ? blur : 0.08,
      streak: S.mode === 'race' ? boosting * 0.6 : 0,
      perfect: P.perfectTimer > 0 ? VG.clamp(P.perfectTimer, 0, 1) : 0,
      flash: S.flash,
      exposure: 1.22,
      bloom: [0,.34,.56,.72][grade],
      vignette: 0.92
    });
    if(inside)P.model.traverse(o=>{if(o.isMesh||o.isSprite)o.layers.enable(0);});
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
      telemetry();adapt(dtReal);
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
    const pr=Math.min([.68,.9,1.35,2][grade],(devicePixelRatio||1)*[.68,.9,1,1.25][grade]);
    el('detail').textContent=(manual<0?'AUTO · ':'')+grades[grade];
    renderer.shadowMap.enabled=grade>0;
    const size=[256,512,1024,2048][grade];
    if(moon.shadow.mapSize.x!==size){
      moon.shadow.map?.dispose();moon.shadow.map=null;
      moon.shadow.mapSize.set(size,size);
    }
    const samples=grade>=2?4:0;
    if(post.sceneRT.samples!==samples){post.sceneRT.dispose();post.sceneRT.samples=samples;}
    renderer.setPixelRatio(pr);
    post.setSize(w, h, pr);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  const params = new URLSearchParams(location.search);
  if (params.get('touch') === '1' || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches)) S.touch = true;

  VG.HUD.init();
  bindInput();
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
    credits(v) { S.save.credits = v; VG.store(S.save); }
  };
})();
