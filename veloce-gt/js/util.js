/* VELOCE GT — utilities, procedural textures, save system */
window.VG = window.VG || {};

(function () {
  const VG = window.VG;

  VG.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  VG.lerp = (a, b, t) => a + (b - a) * t;
  VG.damp = (a, b, lambda, dt) => VG.lerp(a, b, 1 - Math.exp(-lambda * dt));
  VG.smoothstep = (e0, e1, x) => {
    const t = VG.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  VG.sign = (v) => (v < 0 ? -1 : 1);

  // deterministic RNG (mulberry32)
  VG.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  VG.fmtTime = function (sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 1000);
    return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  };
  VG.fmtNum = (n) => Math.round(n).toLocaleString('en-US');

  /* ---------- canvas texture helpers ---------- */
  function canvas2d(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    return { c, g };
  }
  VG.canvas2d = canvas2d;

  VG.tex = function (canvas, opts) {
    const t = new THREE.CanvasTexture(canvas);
    opts = opts || {};
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
    if (opts.srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };

  // wet asphalt: dark base, tar seams, coarse grain (cached: one copy shared by every circuit)
  const roadTexCache = {};
  VG.asphaltTexture = function () {
    if (roadTexCache.asphalt) return roadTexCache.asphalt;
    const S = 512;
    const { c, g } = canvas2d(S, S);
    const rnd = VG.rng(1337);
    g.fillStyle = '#14161a';
    g.fillRect(0, 0, S, S);
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = 14 + rnd() * 30;
      d[i] = n * 0.92; d[i + 1] = n * 0.95; d[i + 2] = n * 1.15; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // aggregate speckles
    for (let i = 0; i < 5000; i++) {
      const x = rnd() * S, y = rnd() * S, r = rnd() * 1.6 + 0.3;
      const v = 40 + rnd() * 70;
      g.fillStyle = `rgba(${v},${v},${v + 8},${0.15 + rnd() * 0.35})`;
      g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
    // cracks / seams
    g.strokeStyle = 'rgba(8,9,11,0.85)'; g.lineWidth = 1.6;
    for (let i = 0; i < 22; i++) {
      g.beginPath();
      let x = rnd() * S, y = rnd() * S;
      g.moveTo(x, y);
      for (let k = 0; k < 9; k++) {
        x += (rnd() - 0.5) * 60; y += (rnd() - 0.5) * 60;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const tex = VG.tex(c, { repeat: [10, 4], srgb: true });
    tex.userData.shared = true;
    roadTexCache.asphalt = tex;
    return tex;
  };

  // roughness map: wet puddles = smooth (dark), dry patches = rough (bright)
  VG.wetRoughnessTexture = function () {
    if (roadTexCache.rough) return roadTexCache.rough;
    const S = 512;
    const { c, g } = canvas2d(S, S);
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, S, S);
    const rnd = VG.rng(99);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 90;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = 20 + rnd() * 40;
      grd.addColorStop(0, `rgba(${dark},${dark},${dark},0.9)`);
      grd.addColorStop(1, 'rgba(120,120,120,0)');
      g.fillStyle = grd;
      g.beginPath(); g.ellipse(x, y, r, r * (0.35 + rnd() * 0.5), rnd() * 3.14, 0, 6.283); g.fill();
    }
    const tex = VG.tex(c, { repeat: [8, 3] });
    tex.userData.shared = true;
    roadTexCache.rough = tex;
    return tex;
  };

  // normal map for asphalt bumpiness
  VG.bumpNormalTexture = function () {
    if (roadTexCache.bump) return roadTexCache.bump;
    const S = 256;
    const { c, g } = canvas2d(S, S);
    const img = g.createImageData(S, S);
    const rnd = VG.rng(4242);
    const h = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) h[i] = rnd();
    // blur passes
    for (let p = 0; p < 3; p++) {
      const o = new Float32Array(h);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const i = y * S + x;
        const l = o[y * S + ((x + S - 1) % S)], r = o[y * S + ((x + 1) % S)];
        const u = o[((y + S - 1) % S) * S + x], d2 = o[((y + 1) % S) * S + x];
        h[i] = (o[i] * 2 + l + r + u + d2) / 6;
      }
    }
    const d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const l = h[y * S + ((x + S - 1) % S)], r = h[y * S + ((x + 1) % S)];
      const u = h[((y + S - 1) % S) * S + x], dn = h[((y + 1) % S) * S + x];
      const nx = (l - r) * 2.2, ny = (u - dn) * 2.2, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      d[i * 4] = (nx / len * 0.5 + 0.5) * 255;
      d[i * 4 + 1] = (ny / len * 0.5 + 0.5) * 255;
      d[i * 4 + 2] = (nz / len * 0.5 + 0.5) * 255;
      d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const tex = VG.tex(c, { repeat: [14, 6] });
    tex.userData.shared = true;
    roadTexCache.bump = tex;
    return tex;
  };

  // building facade with lit windows
  VG.facadeTexture = function (hue) {
    const S = 256;
    const { c, g } = canvas2d(S, S);
    const rnd = VG.rng(hue * 31 + 7);
    g.fillStyle = '#0a0c12';
    g.fillRect(0, 0, S, S);
    const cols = 8, rows = 16;
    const cw = S / cols, ch = S / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const lit = rnd();
      if (lit > 0.42) {
        const palettes = ['#ffd9a0', '#a8e8ff', '#ff9fd8', '#cfd8ff', '#ffe9c9'];
        g.fillStyle = palettes[Math.floor(rnd() * palettes.length)];
        g.globalAlpha = 0.35 + rnd() * 0.65;
        g.fillRect(x * cw + cw * 0.18, y * ch + ch * 0.22, cw * 0.62, ch * 0.5);
      }
    }
    g.globalAlpha = 1;
    return VG.tex(c, { repeat: [1, 1], srgb: true });
  };

  // soft round sprite (smoke / glow)
  // Built from gradient stops instead of a getImageData() readback: reading pixels back
  // from a canvas stalls for seconds on software rasterisers and costs a full pass per
  // car build, so the falloff is baked into the gradient and every sprite is cached.
  const spriteCache = new Map();
  VG.softSprite = function (inner, outer, power) {
    const key = inner + '|' + outer + '|' + (power || 0);
    const hit = spriteCache.get(key);
    if (hit) return hit;
    const S = 128;
    const { c, g } = canvas2d(S, S);
    const parse = (col) => {
      const m = /rgba?\(([^)]+)\)/.exec(col || '');
      if (!m) return [255, 255, 255, 1];
      const p = m[1].split(',').map((v) => parseFloat(v));
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const A = parse(inner), B = parse(outer);
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    const STEPS = 14;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const base = t <= 0.45 ? 1 : 1 - (t - 0.45) / 0.55;                 // linear base ramp
      const fall = power ? Math.pow(Math.max(base, 0), power) : base;      // alpha ^ power
      const a = (A[3] + (B[3] - A[3]) * t) * fall;
      const r = Math.round(A[0] + (B[0] - A[0]) * t);
      const gg = Math.round(A[1] + (B[1] - A[1]) * t);
      const bb = Math.round(A[2] + (B[2] - A[2]) * t);
      grd.addColorStop(t, 'rgba(' + r + ',' + gg + ',' + bb + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    const tex = VG.tex(c, { srgb: true });
    tex.userData.shared = true;   // survives track switches (clearWorld skips shared textures)
    spriteCache.set(key, tex);
    return tex;
  };

  VG.chevronTexture = function () {
    const S = 256;
    const { c, g } = canvas2d(S, S);
    g.fillStyle = '#1b1d22'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#ffcc22';
    for (let i = 0; i < 4; i++) {
      const y = 20 + i * 56;
      g.beginPath();
      g.moveTo(30, y); g.lineTo(S / 2, y + 40); g.lineTo(S - 30, y);
      g.lineTo(S - 30, y + 20); g.lineTo(S / 2, y + 60); g.lineTo(30, y + 20);
      g.closePath(); g.fill();
    }
    return VG.tex(c, { srgb: true });
  };

  VG.bannerTexture = function (text, sub) {
    const W = 1024, H = 256;
    const { c, g } = canvas2d(W, H);
    g.fillStyle = '#07080c'; g.fillRect(0, 0, W, H);
    const grd = g.createLinearGradient(0, 0, W, 0);
    grd.addColorStop(0, '#00e5ff'); grd.addColorStop(0.5, '#ff2fd0'); grd.addColorStop(1, '#ffd34d');
    g.strokeStyle = grd; g.lineWidth = 8; g.strokeRect(6, 6, W - 12, H - 12);
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = 'bold 116px system-ui, sans-serif';
    g.fillText(text, W / 2, H / 2 + 12);
    if (sub) {
      g.font = '600 40px system-ui, sans-serif';
      g.fillStyle = '#9fe8ff';
      g.fillText(sub, W / 2, H - 34);
    }
    return VG.tex(c, { srgb: true });
  };

  /* ---------- v4 city textures (cached, shared across track switches) ---------- */
  const facadeCache = new Map();
  VG.facadeTextureCached = function (variant) {
    if (facadeCache.has(variant)) return facadeCache.get(variant);
    const S = 512;
    const { c, g } = canvas2d(S, S);
    const rnd = VG.rng(variant * 977 + 31);
    const glass = ['#0d1420', '#141a26', '#0b1119', '#1a2130'][variant % 4];
    g.fillStyle = glass; g.fillRect(0, 0, S, S);
    // 8 x 8 window grid => one tile is 24m x 24m (3m window, 3m floor)
    const cols = 8, rows = 8, cw = S / cols, ch = S / rows;
    const warm = ['#ffd9a0', '#ffe9c9', '#fff2d2'];
    const cool = ['#a8e8ff', '#cfe6ff', '#9fd0ff'];
    const neon = ['#ff9fd8', '#c8a4ff', '#7dffd4'];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        // floor slab band
        g.fillStyle = 'rgba(255,255,255,0.045)';
        g.fillRect(x * cw, y * ch + ch - 4, cw, 3);
        const lit = rnd();
        if (lit > 0.38) {
          const pal = variant === 0 ? warm : variant === 1 ? cool : variant === 2 ? neon : (rnd() > 0.5 ? warm : cool);
          g.fillStyle = pal[Math.floor(rnd() * pal.length)];
          g.globalAlpha = 0.30 + rnd() * 0.62;
          g.fillRect(x * cw + cw * 0.14, y * ch + ch * 0.20, cw * 0.66, ch * 0.50);
          g.globalAlpha = 1;
        } else {
          // unlit dark pane with a faint sky reflection at the top
          g.fillStyle = 'rgba(120,170,220,0.07)';
          g.fillRect(x * cw + cw * 0.14, y * ch + ch * 0.20, cw * 0.66, ch * 0.16);
        }
        // mullion
        g.strokeStyle = 'rgba(6,9,14,0.85)'; g.lineWidth = 3;
        g.strokeRect(x * cw + cw * 0.10, y * ch + ch * 0.16, cw * 0.74, ch * 0.58);
      }
    }
    // vertical structural fins
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < cols; x += 2) g.fillRect(x * cw + cw * 0.02, 0, 5, S);
    const tex = VG.tex(c, { srgb: true });
    tex.userData.shared = true;
    facadeCache.set(variant, tex);
    return tex;
  };

  const storeCache = new Map();
  VG.storefrontTexture = function (variant) {
    if (storeCache.has(variant)) return storeCache.get(variant);
    const W = 512, H = 256;
    const { c, g } = canvas2d(W, H);
    const rnd = VG.rng(variant * 613 + 11);
    // dark facade wall
    g.fillStyle = '#0a0d14'; g.fillRect(0, 0, W, H);
    // glazed shop window with warm interior
    const shops = 4;
    for (let i = 0; i < shops; i++) {
      const x = i * (W / shops) + 10;
      const w = W / shops - 20;
      const gw = g.createLinearGradient(0, 60, 0, H);
      const warm = rnd() > 0.5;
      gw.addColorStop(0, warm ? 'rgba(255,214,150,0.85)' : 'rgba(150,225,255,0.8)');
      gw.addColorStop(0.55, 'rgba(255,255,255,0.16)');
      gw.addColorStop(1, 'rgba(20,30,45,0.85)');
      g.fillStyle = gw; g.fillRect(x, 74, w, H - 92);
      // interior silhouettes (shelves / people)
      g.fillStyle = 'rgba(10,14,22,0.55)';
      for (let k = 0; k < 4; k++) {
        g.fillRect(x + 8 + rnd() * (w - 30), 120 + rnd() * 70, 14 + rnd() * 26, 60);
      }
      // mullions
      g.strokeStyle = 'rgba(4,6,10,0.9)'; g.lineWidth = 6;
      g.strokeRect(x, 74, w, H - 92);
      g.beginPath(); g.moveTo(x + w / 2, 74); g.lineTo(x + w / 2, H); g.stroke();
      // sign band above the window
      g.fillStyle = ['#ff2f6d', '#22e8ff', '#ffb400', '#a06bff'][(variant + i) % 4];
      g.globalAlpha = 0.9; g.fillRect(x, 34, w, 26); g.globalAlpha = 1;
      // abstract glyph blocks that read as shop lettering
      g.fillStyle = 'rgba(6,8,12,0.9)';
      for (let k = 0; k < 5; k++) g.fillRect(x + 12 + k * (w / 5.5), 39, w / 9, 16);
      // awning
      g.fillStyle = 'rgba(12,16,24,0.95)';
      g.fillRect(x - 4, H - 26, w + 8, 14);
    }
    const tex = VG.tex(c, { srgb: true });
    tex.userData.shared = true;
    storeCache.set(variant, tex);
    return tex;
  };

  const ledCache = new Map();
  // huge animated-looking city LED screen (static canvas, bands + scanlines)
  VG.ledScreenTexture = function (variant) {
    if (ledCache.has(variant)) return ledCache.get(variant);
    const W = 256, H = 256;
    const { c, g } = canvas2d(W, H);
    const rnd = VG.rng(variant * 431 + 5);
    const pal = [
      ['#081020', '#00e5ff', '#ff2fd0'],
      ['#12081a', '#ffb400', '#ff3b6b'],
      ['#04101a', '#7dffd4', '#2f8bff'],
      ['#100418', '#c56bff', '#ff8ce8']
    ][variant % 4];
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, pal[1]); grd.addColorStop(0.55, pal[2]); grd.addColorStop(1, pal[0]);
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // horizontal content bands
    for (let i = 0; i < 7; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.05 + rnd() * 0.16).toFixed(2) + ')';
      g.fillRect(0, rnd() * H, W, 2 + rnd() * 22);
    }
    // big glyph blocks (advert)
    g.fillStyle = 'rgba(255,255,255,0.9)';
    const bx = 26, by = 40;
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 4; k++) {
        if (rnd() > 0.22) g.fillRect(bx + k * 46, by + r * 52, 34, 38);
      }
    }
    // scanlines
    g.fillStyle = 'rgba(0,0,0,0.30)';
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1.5);
    const tex = VG.tex(c, { srgb: true });
    tex.userData.shared = true;
    ledCache.set(variant, tex);
    return tex;
  };

  // item box face: rainbow gradient + "?" so it reads instantly like an item crate
  let itemBoxTex = null;
  VG.itemBoxTexture = function () {
    if (itemBoxTex) return itemBoxTex;
    const S = 256;
    const { c, g } = canvas2d(S, S);
    const grd = g.createLinearGradient(0, 0, S, S);
    grd.addColorStop(0, '#ff2fd0');
    grd.addColorStop(0.28, '#ffd34d');
    grd.addColorStop(0.52, '#7dffd4');
    grd.addColorStop(0.74, '#22e8ff');
    grd.addColorStop(1, '#a06bff');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    // glossy diagonal sweep
    g.globalAlpha = 0.35;
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(0, S * 0.62); g.lineTo(S, 0); g.lineTo(S, S * 0.22); g.lineTo(0, S * 0.9); g.closePath(); g.fill();
    g.globalAlpha = 1;
    // beveled border
    g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 12; g.strokeRect(6, 6, S - 12, S - 12);
    g.strokeStyle = 'rgba(10,14,22,0.75)'; g.lineWidth = 5; g.strokeRect(20, 20, S - 40, S - 40);
    // question mark
    g.fillStyle = '#0a0e18';
    g.font = 'bold 150px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', S / 2, S / 2 + 6);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = 'bold 150px system-ui, sans-serif';
    g.fillText('?', S / 2 - 2, S / 2 + 2);
    itemBoxTex = VG.tex(c, { srgb: true });
    itemBoxTex.userData.shared = true;
    return itemBoxTex;
  };

  let concreteTex = null;
  VG.concreteTexture = function () {
    if (concreteTex) return concreteTex;
    const S = 256;
    const { c, g } = canvas2d(S, S);
    const rnd = VG.rng(8181);
    g.fillStyle = '#6d7482'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const v = 70 + rnd() * 60;
      g.fillStyle = `rgba(${v},${v + 4},${v + 10},${0.1 + rnd() * 0.35})`;
      g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    // paving joints every 64px (2m tiles)
    g.strokeStyle = 'rgba(30,34,42,0.85)'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, S); g.stroke();
      g.beginPath(); g.moveTo(0, i * 64); g.lineTo(S, i * 64); g.stroke();
    }
    concreteTex = VG.tex(c, { srgb: true, repeat: [1, 1] });
    concreteTex.userData.shared = true;
    return concreteTex;
  };

  // abstract neon sign strip (projecting shop sign / vertical sign)
  const signCache = new Map();
  VG.neonSignTexture = function (variant) {
    if (signCache.has(variant)) return signCache.get(variant);
    const W = 128, H = 256;
    const { c, g } = canvas2d(W, H);
    const rnd = VG.rng(variant * 271 + 17);
    const pal = [['#ff2f6d', '#ffd34d'], ['#22e8ff', '#7dffd4'], ['#a06bff', '#ff8ce8'], ['#ffb400', '#ff5a1f']][variant % 4];
    g.fillStyle = '#06080e'; g.fillRect(0, 0, W, H);
    g.strokeStyle = pal[0]; g.lineWidth = 6; g.strokeRect(4, 4, W - 8, H - 8);
    // stacked glyph blocks
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? pal[1] : pal[0];
      g.globalAlpha = 0.85 + rnd() * 0.15;
      const bw = 60 + rnd() * 32, bh = 20 + rnd() * 16;
      g.fillRect((W - bw) / 2, 26 + i * 46, bw, bh);
    }
    g.globalAlpha = 1;
    const tex = VG.tex(c, { srgb: true });
    tex.userData.shared = true;
    signCache.set(variant, tex);
    return tex;
  };

  /* ---------- save data ---------- */
  const KEY = 'vg_save_v2';
  VG.defaultSave = function () {
    return {
      credits: 12000,
      owned: ['starter'],
      tuning: {},           // carId -> {engine:0, tires:0, nitro:0}
      bestLap: {},          // trackId -> seconds
      takedowns: 0,
      races: 0,
      settings: { sound: true, quality: 'high' }
    };
  };
  VG.load = function () {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return VG.defaultSave();
      const s = JSON.parse(raw);
      /* v4 uses fictional marques — carry a garage saved under the old car ids */
      const LEGACY = { 'bmw-m4': 'kronos-v4', 'porsche-911': 'stuttgart-91r' };
      if (Array.isArray(s.owned)) s.owned = Array.from(new Set(s.owned.map((id) => LEGACY[id] || id)));
      if (s.tuning) {
        for (const oldId of Object.keys(LEGACY)) {
          if (!s.tuning[oldId]) continue;
          if (!s.tuning[LEGACY[oldId]]) s.tuning[LEGACY[oldId]] = s.tuning[oldId];
          delete s.tuning[oldId];
        }
      }
      const d = VG.defaultSave();
      return Object.assign(d, s, { settings: Object.assign(d.settings, s.settings || {}) });
    } catch (e) {
      return VG.defaultSave();
    }
  };
  VG.store = function (save) {
    try { localStorage.setItem(KEY, JSON.stringify(save)); return true; } catch (e) { return false; }
  };
})();
