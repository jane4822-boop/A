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

  // wet asphalt: dark base, tar seams, coarse grain
  VG.asphaltTexture = function () {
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
    for(let i=0;i<5;i++){
      const x=65+rnd()*310,y=rnd()*220, bend=rnd()*110-55;
      for(const offset of [0,74]){
        const fade=g.createLinearGradient(0,y,0,y+262);
        fade.addColorStop(0,'transparent');fade.addColorStop(.42,'rgba(0,0,0,.78)');fade.addColorStop(1,'transparent');
        g.strokeStyle=fade;g.lineWidth=10;g.beginPath();g.moveTo(x+offset,y);
        g.quadraticCurveTo(x+offset+bend,y+150,x+offset+bend*.65,y+262);g.stroke();
      }
    }
    return VG.tex(c, { repeat: [10, 4], srgb: true });
  };

  // roughness map: wet puddles = smooth (dark), dry patches = rough (bright)
  VG.wetRoughnessTexture = function () {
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
    return VG.tex(c, { repeat: [8, 3] });
  };

  // normal map for asphalt bumpiness
  VG.bumpNormalTexture = function () {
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
    return VG.tex(c, { repeat: [14, 6] });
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
  VG.softSprite = function (inner, outer, power) {
    const S = 128;
    const { c, g } = canvas2d(S, S);
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, inner);
    grd.addColorStop(0.45, inner);
    grd.addColorStop(1, outer);
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    if (power) {
      const img = g.getImageData(0, 0, S, S), d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255;
        d[i + 3] = Math.pow(a, power) * 255;
      }
      g.putImageData(img, 0, 0);
    }
    return VG.tex(c, { srgb: true });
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
