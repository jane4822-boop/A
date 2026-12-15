import {Coast} from '../render-pipeline/coast.js';
import {City} from './city.js';
/**
 * NEON BAY 051 — boot.
 * Real Busan coordinates (OSM ODbL) + VWorld 건물 실측 + render-pipeline M3.
 */
import * as THREE from 'three';
import { GAME_TITLE, SUBTITLE, WORLD, RENDER } from './config.js';
import { initI18n, t, getLocale, setLocale, nextLocale } from './i18n.js';
import { loadWorldData, buildWorld } from './world/osm-world.js';
import { Player } from './controls.js';
import { Hud } from './ui/hud.js';
import { TouchPad } from './ui/touch.js';
import { RenderPipeline, TIME_ORDER, TONEMAP_ORDER } from '../render-pipeline/index.js';

/* -------- title constant → every title / meta tag ------------------------ */
function applyTitle() {
  window.__GAME_TITLE__ = GAME_TITLE;
  document.title = `${GAME_TITLE} — ${t('ui.tagline')}`;
  const set = (sel, attr, value) => {
    const el = document.querySelector(sel);
    if (el) el.setAttribute(attr, value);
  };
  set('meta[name="application-name"]', 'content', GAME_TITLE);
  set('meta[name="description"]', 'content', `${GAME_TITLE} — ${t('ui.tagline')}`);
  set('meta[property="og:title"]', 'content', GAME_TITLE);
  set('meta[property="og:description"]', 'content', `${GAME_TITLE} — ${t('ui.tagline')}`);
  set('meta[name="twitter:title"]', 'content', GAME_TITLE);
  const h1 = document.getElementById('boot-title');
  if (h1) h1.textContent = GAME_TITLE;
  const sub = document.getElementById('boot-sub');
  if (sub) sub.textContent = `${SUBTITLE}`;
}

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, powerPreference: 'high-performance', alpha: false,
  preserveDrawingBuffer: true, // keeps the last frame readable for capture tools
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, RENDER.pixelRatioCap));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.4, 42000);

const clock = new THREE.Clock();
let frames = 0;
let elapsed = 0;

async function boot() {
  await initI18n();
  applyTitle();
  const boot = document.getElementById('boot');
  const bootStatus = document.getElementById('boot-status');
  if (bootStatus) bootStatus.textContent = t('ui.loading');

  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const pipeline = new RenderPipeline(renderer, scene, camera, {
    samples: matchMedia('(pointer: coarse)').matches ? 0 : 4,
    preset: RENDER.preset,
    tonemap: RENDER.tonemap === 'filmic' ? 2 : 1,
    exposure: RENDER.exposure,
  });
  pipeline.setSize(window.innerWidth, window.innerHeight, renderer.getPixelRatio());

  const data = await loadWorldData(WORLD.dataUrl);
  const world = buildWorld(data, { extent: WORLD.extent, terrainSegments: WORLD.grid });
  scene.add(world.root);
  pipeline.register(world.root);
  const coast=new Coast(world,pipeline);
  const mobile=matchMedia('(pointer: coarse)').matches;
  const preset=new URLSearchParams(location.search).get('quality');
  const requested=['low','medium','high'].indexOf(preset);
  let level=requested>=0?requested:mobile?1:2;
  let count=0,total=0,slow=0;
  function adapt(dt){
    if(requested>=0||!level||document.hidden||frames<35)return;
    total+=dt;
    if(++count<75)return;
    slow=total/count>.0205?slow+1:0;
    count=total=0;
    if(slow>=2){level--;slow=0;resize();}
  }
  pipeline.onUpdate((p) => world.setEmissive(p.emissive));

  const player = new Player({
    camera,
    terrain: world.terrain,
    domElement: canvas,
    extent: WORLD.extent,
    spawn: WORLD.spawn,
    spawnYaw: WORLD.spawnYaw,
  });

  let freeCam = false;
  let paused = false;
  const groundNear=camera.near;
  function resetView(){
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    coast.invalidate();
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,window.innerWidth,window.innerHeight);
    const tm=pipeline.tonemap;
    tm.quadScene.children[0].material=tm.composite;
    tm.uniforms.motion.value=0;
    tm.uniforms.planes.value.set(camera.near,camera.far);
    pipeline.fog.setCamera(camera);
    pipeline.sky.followCamera(camera);
    pipeline.clouds.followCamera(camera);
  }
  const hud = new Hud({
    player,
    pipeline,
    onTime: (name) => { pipeline.setPreset(name); hud.refresh(); },
    onLocale: () => { applyTitle(); hud.refresh(); },
  });

  player.city = new City(player,scene,data,pipeline,hud);
  const pad = new TouchPad({ player, city: player.city, hud });
  player.city.pad = pad;
  const setTime = (name) => {
    pipeline.setPreset(name);
    hud.refresh();
    return pipeline.presetName;
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    switch (e.code) {
      case 'Digit1': setTime('morning'); break;
      case 'Digit2': setTime('day'); break;
      case 'Digit3': setTime('sunset'); break;
      case 'Digit5': setTime('blue'); break;
      case 'Digit4': setTime('night'); break;
      case 'KeyV': player.toggleMode(); hud.refresh(); break;
      case 'KeyC': player.toggleCamera(); break;
      case 'KeyT': pipeline.cycleTonemap(); hud.refresh(); break;
      case 'KeyH': hud.toggleHelp(); break;
      case 'KeyL': setLocale(nextLocale()).then(() => { applyTitle(); hud.refresh(); }); break;
      default: break;
    }
  });

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cap=[.78,1.05,RENDER.pixelRatioCap][level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,cap,Math.sqrt([440000,980000,2800000][level]/(w*h))));
    coast.invalidate();
    pipeline.tonemap.uniforms.quality.value=level;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.setSize(w, h, renderer.getPixelRatio());
  }
  resize();
  window.addEventListener('resize', resize);

  /* debug surface used by the headless verification harness */
  const rot = (g) => ({
    x: +g.rotation.x.toFixed(3),
    y: +g.rotation.y.toFixed(3),
    z: +g.rotation.z.toFixed(3),
  });
  function rigState() {
    const a = player.city?.actor;
    if (!a) return null;
    return {
      visible: a.root.visible,
      feetY: +a.root.position.y.toFixed(2),
      yaw: +a.root.rotation.y.toFixed(3),
      hipsY: +a.hips.position.y.toFixed(3),
      hips: rot(a.hips),
      torso: rot(a.torso),
      head: rot(a.head),
      gun: a.gun.visible,
      arms: a.arms.map((v) => ({ shoulder: rot(v.shoulder), elbow: rot(v.elbow) })),
      legs: a.legs.map((v) => ({
        hip: rot(v.hip),
        knee: rot(v.knee),
        ankle: rot(v.ankle),
      })),
    };
  }
  function padState() {
    if (!pad) return null;
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      visible: pad.visible,
      mobile: player.mobile,
      stick: box(pad.el.stick),
      knob: pad.el.knob.style.transform,
      buttons: [...pad.root.querySelectorAll('.tbtn')].map((b) => ({
        id: b.id,
        label: b.textContent.trim(),
        on: b.classList.contains('on'),
        near: b.classList.contains('near'),
        box: box(b),
      })),
    };
  }

  const debug = {
    ready: true,
    state: () => ({
      quality:['low','medium','high'][level],
      title: document.title,
      locale: getLocale(),
      time: pipeline.presetName,
      tonemap: pipeline.tonemapLabel,
      exposure: +pipeline.params.exposure.toFixed(2),
      sunDir: { x: +pipeline.sun.sunDir.x.toFixed(3), y: +pipeline.sun.sunDir.y.toFixed(3), z: +pipeline.sun.sunDir.z.toFixed(3) },
      iblGenerations: pipeline.stats.generations,
      iblLastMs: pipeline.stats.lastGenerationMs,
      player: player.state(),
      rig: rigState(),
      car: player.ride ? player.ride.type : null,
      nearCar: player.city?.nearCar
        ? { type: player.city.nearCar.car?.type ?? null, d: +(player.city.nearCar.d ?? 99).toFixed(1) }
        : null,
      attacks: player.city?.attacks ?? 0,
      world: world.stats,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      frames,
    }),
    setTime: (name) => { pipeline.setPreset(name, { animate: false }); hud.refresh(); return pipeline.presetName; },
    cycleTime: (d) => { pipeline.cycleTime(d); hud.refresh(); return pipeline.presetName; },
    setTonemap: (mode) => { pipeline.setTonemap(mode); hud.refresh(); return pipeline.tonemapLabel; },
    placeAt: (x, z, yaw) => { player.teleport(x, z, yaw); return player.state(); },
    mode: (m) => { player.setMode(m); hud.refresh(); return player.mode; },
    camera: (m) => { player.camMode = m; return player.camMode; },
    /* ---- M4 hooks ---- */
    jump: () => player.jump(),
    run: (on) => player.setRun(on),
    attack: (id = 99) => { player.city.beginAttack(id); return player.city.chain; },
    arm: (on) => { const c = player.city; c.armed = on ?? !c.armed; if (!c.armed) player.ads = false; return c.armed; },
    board: () => player.city.board(),
    rig: () => rigState(),
    pad: () => padState(),
    layout: () => ({ w: innerWidth, h: innerHeight, touch: pad.visible }),
    orbit: (o) => { player.orbit = o || null; return !!player.orbit; },
    lock: (on = true) => { player.pointerLocked = !!on; return player.pointerLocked; },
    lang: async (l) => { await setLocale(l); applyTitle(); hud.refresh(); return getLocale(); },
    aerial: (opts = {}) => {
      freeCam = true;
      const p = opts.position ?? [900, 3300, 5200];
      const target = opts.target ?? [-300, 0, -300];
      camera.position.set(p[0], p[1], p[2]);
      camera.lookAt(target[0], target[1], target[2]);
      camera.fov = opts.fov ?? 56;
      camera.near=THREE.MathUtils.clamp((p[1]-550)*.025,groundNear,64);
      resetView();
      return { position: p, target };
    },
    ground: () => {
      freeCam = false;
      camera.near=groundNear;
      player._updateCamera();
      resetView();
      return player.state();
    },
    look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch ?? player.pitch; player.update(0.016); return player.state(); },
    press: (keys) => { keys.forEach((k) => player.keys.add(k)); return [...player.keys]; },
    release: (keys) => { keys.forEach((k) => player.keys.delete(k)); return [...player.keys]; },
    step: (dt) => { player.update(dt); return player.state(); },
    pause: (v = true) => { paused = !!v; return paused; },
    hudSync: (dt = 0.6) => { hud.update(dt); pad.update(); return document.getElementById('hud-speed').textContent; },
    frames: () => frames,
    fps: () => hud.fps,
    helpVisible: () => !hud.el.sheet.hidden,
  };

  window.NB051 = { THREE, renderer, scene, camera, pipeline, player, world, hud, debug, pad, GAME_TITLE, TIME_ORDER, TONEMAP_ORDER };

  if (boot) {
    boot.classList.add('done');
    setTimeout(() => boot.remove(), 700);
  }

  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    if (!paused) {
      elapsed += dt;
      if (!freeCam) player.update(dt);
      world.setSeaTime(elapsed);
      pipeline.update(dt);
      adapt(dt);
    }
    const u=pipeline.tonemap.uniforms;
    u.planes.value.set(camera.near,camera.far);
    u.focal.value=pipeline.tonemap.height*.5*camera.projectionMatrix.elements[5];
    u.motion.value=player.mode==='car'&&!freeCam?THREE.MathUtils.smoothstep(Math.abs(player.speed),10,36):0;
    coast.draw(level);
    pipeline.render();
    if (!paused) {
      hud.update(dt);
      pad.update();
    }
    frames++;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('[NEON BAY 051] boot failed', err);
  const status = document.getElementById('boot-status');
  if (status) status.textContent = `boot error: ${err.message}`;
});
