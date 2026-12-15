/* VELOCE GT — car catalogue + procedural supercar bodies (lofted surfacing, clearcoat PBR) */
(function () {
  const VG = window.VG;
  const PI = Math.PI;
  const V3 = THREE.Vector3;

  /* ------------------------------------------------------------------ */
  /* catalogue (gameplay data — ids/names/colors/stats unchanged)        */
  /* ------------------------------------------------------------------ */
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

  /* ------------------------------------------------------------------ */
  /* curve maths — monotone cubic sampler over z                         */
  /* ------------------------------------------------------------------ */
  function curve(pts) {
    const n = pts.length;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) * 0.5;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return function (z) {
      if (z >= xs[0]) return ys[0];
      if (z <= xs[n - 1]) return ys[n - 1];
      let i = 0;
      while (i < n - 2 && z < xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = (z - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] +
        (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    };
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ------------------------------------------------------------------ */
  /* shared materials / textures                                         */
  /* ------------------------------------------------------------------ */
  const M = {};
  function materials() {
    if (M.tire) return M;
    M.tire = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.94, metalness: 0.02 });
    M.tireWall = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.72, metalness: 0.06 });
    M.rim = new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.20, metalness: 1.0 });
    M.rimDark = new THREE.MeshStandardMaterial({ color: 0x33393f, roughness: 0.30, metalness: 1.0 });
    M.carbon = new THREE.MeshPhysicalMaterial({ color: 0x0c0e12, roughness: 0.32, metalness: 0.66, clearcoat: 0.6, clearcoatRoughness: 0.18 });
    M.trim = new THREE.MeshStandardMaterial({ color: 0x0e1013, roughness: 0.58, metalness: 0.3 });
    M.grille = new THREE.MeshStandardMaterial({ color: 0x04060a, roughness: 0.88, metalness: 0.18 });
    M.chrome = new THREE.MeshStandardMaterial({ color: 0xd9e0e9, roughness: 0.11, metalness: 1.0 });
    M.interior = new THREE.MeshStandardMaterial({ color: 0x24272e, roughness: 0.86, metalness: 0.08 });
    M.interiorAccent = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.62, metalness: 0.3 });
    M.glass = new THREE.MeshPhysicalMaterial({
      color: 0x0e1822, roughness: 0.04, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.64, envMapIntensity: 2.0, side: THREE.DoubleSide
    });
    M.head = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xdcefff, emissiveIntensity: 1.5, roughness: 0.14, metalness: 0.35
    });
    M.headDim = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.28, metalness: 0.75 });
    M.floor = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.92, metalness: 0.15 });
    M.discMat = new THREE.MeshStandardMaterial({ color: 0x8b929b, roughness: 0.4, metalness: 0.9, map: discTexture() });
    return M;
  }

  function discTexture() {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#5d636c'; g.fillRect(0, 0, S, S);
    const grd = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.08, S * 0.5, S * 0.5, S * 0.5);
    grd.addColorStop(0, '#2a2e34');
    grd.addColorStop(0.30, '#767d86');
    grd.addColorStop(0.84, '#8d949d');
    grd.addColorStop(1, '#2c3036');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    g.fillStyle = '#23262b';
    for (let ring = 0; ring < 3; ring++) {
      const r = S * (0.25 + ring * 0.10);
      const n = 12 + ring * 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2 + ring * 0.3;
        g.beginPath(); g.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 3.0, 0, 6.283); g.fill();
      }
    }
    g.strokeStyle = '#2b2f35'; g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      g.beginPath(); g.arc(S / 2, S / 2, S * 0.36, a, a + 0.26); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /* ------------------------------------------------------------------ */
  /* design specs                                                        */
  /* body rows: [z, halfWidth, yBottom, yShoulder, yTopCentre]            */
  /* green rows: [z, sillWidthFactor, yRoof]                              */
  /* ------------------------------------------------------------------ */
  const SPEC = {
    /* ---------------- VELOCE 180 — compact turbo coupe --------------- */
    starter: {
      L: 4.30, wheelR: 0.338, tireF: 0.285, tireR: 0.305,
      axF: 1.275, axR: -1.325, trackF: 0.775, trackR: 0.785,
      px: 0.62, py: 1.62, tuck: 0.075, uSh: 0.54,
      nose: 'cap', tail: 'cap',
      body: [
        [2.150, 0.780, 0.272, 0.560, 0.545],
        [2.122, 0.850, 0.268, 0.572, 0.552],
        [2.060, 0.888, 0.258, 0.602, 0.578],
        [1.955, 0.890, 0.246, 0.664, 0.624],
        [1.795, 0.865, 0.234, 0.722, 0.664],
        [1.560, 0.910, 0.224, 0.772, 0.700],
        [1.275, 0.932, 0.214, 0.812, 0.728],
        [1.020, 0.914, 0.208, 0.842, 0.786],
        [0.720, 0.902, 0.204, 0.860, 0.842],
        [0.520, 0.912, 0.204, 0.874, 0.798],
        [0.300, 0.922, 0.204, 0.880, 0.600],
        [-0.400, 0.938, 0.204, 0.890, 0.575],
        [-0.800, 0.948, 0.210, 0.895, 0.630],
        [-1.100, 0.950, 0.220, 0.898, 0.730],
        [-1.285, 0.950, 0.234, 0.898, 0.800],
        [-1.700, 0.916, 0.258, 0.884, 0.860],
        [-2.000, 0.900, 0.290, 0.855, 0.850],
        [-2.100, 0.865, 0.305, 0.820, 0.815],
        [-2.150, 0.800, 0.315, 0.795, 0.790]
      ],
      green: {
        zF: 0.700, zR: -1.930, px: 0.72, py: 1.05,
        rows: [
          [0.700, 0.930, 0.844], [0.560, 0.920, 0.880], [0.360, 0.895, 0.980],
          [0.150, 0.868, 1.088], [-0.060, 0.850, 1.162], [-0.360, 0.838, 1.194],
          [-0.620, 0.840, 1.166], [-0.980, 0.828, 1.046], [-1.380, 0.790, 0.934],
          [-1.760, 0.720, 0.866], [-1.930, 0.640, 0.844]
        ]
      },
      cabin: [0.560, -0.760], cabinRoof: 1.19,
      det: {
        front: 'slit', rear: 'bar', wing: { type: 'lip', h: 0.070, span: 0.93 },
        splitter: 0.15, diffuser: { fins: 3, h: 0.15, z: 0.46 },
        sideIntake: { z: -0.90, h: 0.17, len: 0.42, blade: true, accent: false },
        hood: 'vents', exhaust: { n: 2, spread: 0.30, y: 0.315 },
        mirrors: 'std', fenderVent: true, seam: 0.30
      }
    },

    /* ---------------- AURELIA V12 — Italian mid-engine --------------- */
    aurelia: {
      L: 4.72, wheelR: 0.348, tireF: 0.300, tireR: 0.340,
      axF: 1.415, axR: -1.400, trackF: 0.808, trackR: 0.848,
      px: 0.60, py: 1.72, tuck: 0.085, uSh: 0.52,
      nose: 'cap', tail: 'cap',
      body: [
        [2.360, 0.840, 0.280, 0.505, 0.492],
        [2.328, 0.912, 0.276, 0.516, 0.500],
        [2.250, 0.962, 0.268, 0.566, 0.538],
        [2.130, 0.985, 0.256, 0.638, 0.578],
        [1.950, 0.992, 0.240, 0.706, 0.608],
        [1.700, 1.018, 0.226, 0.758, 0.636],
        [1.415, 1.034, 0.212, 0.800, 0.656],
        [1.150, 1.004, 0.204, 0.828, 0.700],
        [0.900, 0.984, 0.200, 0.844, 0.750],
        [0.650, 0.994, 0.200, 0.856, 0.662],
        [0.200, 1.008, 0.200, 0.872, 0.602],
        [-0.400, 1.022, 0.204, 0.886, 0.610],
        [-0.800, 1.032, 0.212, 0.896, 0.664],
        [-1.100, 1.028, 0.222, 0.902, 0.764],
        [-1.285, 1.018, 0.234, 0.903, 0.856],
        [-1.700, 0.994, 0.258, 0.898, 0.892],
        [-2.060, 1.000, 0.288, 0.876, 0.876],
        [-2.280, 0.975, 0.312, 0.846, 0.846],
        [-2.360, 0.940, 0.330, 0.812, 0.812]
      ],
      green: {
        zF: 0.860, zR: -1.560, px: 0.70, py: 1.0,
        rows: [
          [0.860, 0.930, 0.752], [0.700, 0.915, 0.812], [0.480, 0.885, 0.922],
          [0.250, 0.858, 1.028], [0.000, 0.838, 1.092], [-0.320, 0.820, 1.110],
          [-0.720, 0.822, 1.058], [-1.060, 0.800, 0.962], [-1.320, 0.752, 0.886],
          [-1.560, 0.660, 0.856]
        ]
      },
      cabin: [0.700, -0.860], cabinRoof: 1.10,
      det: {
        front: 'slit', rear: 'bar', wing: { type: 'swan', h: 0.21, span: 0.96, chord: 0.30, plate: true },
        splitter: 0.20, diffuser: { fins: 5, h: 0.20, z: 0.58 },
        sideIntake: { z: -0.86, h: 0.28, len: 0.70, blade: true, accent: true },
        hood: 'vents', exhaust: { n: 4, spread: 0.15, y: 0.44 },
        mirrors: 'std', fenderVent: true, roofScoop: true, engineGlass: true, seam: 0.34
      }
    },

    /* ---------------- KÖNIG 6RS — rear-engine sports ----------------- */
    konig: {
      L: 4.52, wheelR: 0.352, tireF: 0.290, tireR: 0.338,
      axF: 1.235, axR: -1.345, trackF: 0.790, trackR: 0.845,
      px: 0.60, py: 1.55, tuck: 0.085, uSh: 0.52,
      nose: 'cap', tail: 'cap',
      body: [
        [2.260, 0.790, 0.278, 0.565, 0.545],
        [2.228, 0.860, 0.274, 0.575, 0.552],
        [2.150, 0.912, 0.266, 0.628, 0.596],
        [2.015, 0.940, 0.250, 0.706, 0.648],
        [1.820, 0.900, 0.232, 0.768, 0.688],
        [1.560, 0.940, 0.222, 0.810, 0.712],
        [1.235, 0.962, 0.212, 0.834, 0.730],
        [0.980, 0.946, 0.206, 0.856, 0.786],
        [0.740, 0.934, 0.202, 0.874, 0.852],
        [0.500, 0.946, 0.202, 0.888, 0.780],
        [0.200, 0.958, 0.202, 0.896, 0.600],
        [-0.400, 0.978, 0.202, 0.904, 0.600],
        [-0.800, 0.998, 0.208, 0.910, 0.636],
        [-1.150, 1.012, 0.220, 0.914, 0.702],
        [-1.305, 1.012, 0.234, 0.914, 0.782],
        [-1.650, 0.988, 0.258, 0.900, 0.848],
        [-1.950, 0.960, 0.290, 0.866, 0.860],
        [-2.180, 0.900, 0.312, 0.812, 0.808],
        [-2.260, 0.840, 0.330, 0.780, 0.776]
      ],
      green: {
        zF: 0.720, zR: -1.850, px: 0.70, py: 1.05,
        rows: [
          [0.720, 0.930, 0.854], [0.560, 0.912, 0.902], [0.360, 0.888, 1.016],
          [0.130, 0.864, 1.136], [-0.120, 0.852, 1.216], [-0.420, 0.848, 1.238],
          [-0.760, 0.856, 1.194], [-1.120, 0.856, 1.094], [-1.460, 0.820, 0.970],
          [-1.700, 0.760, 0.884], [-1.850, 0.660, 0.860]
        ]
      },
      cabin: [0.560, -0.740], cabinRoof: 1.23,
      det: {
        front: 'round', rear: 'twin', wing: { type: 'active', h: 0.10, span: 0.87 },
        splitter: 0.12, diffuser: { fins: 4, h: 0.16, z: 0.48 },
        sideIntake: { z: -0.94, h: 0.15, len: 0.32, blade: false, accent: false },
        hood: 'none', exhaust: { n: 2, spread: 0.32, y: 0.29 },
        mirrors: 'std', fenderVent: false, engineLouvers: true, seam: 0.30
      }
    },

    /* ---------------- GODAI R35X — Japanese GT ----------------------- */
    godai: {
      L: 4.70, wheelR: 0.356, tireF: 0.305, tireR: 0.330,
      axF: 1.355, axR: -1.345, trackF: 0.825, trackR: 0.825,
      px: 0.66, py: 1.85, tuck: 0.065, uSh: 0.56,
      nose: 'cap', tail: 'cap',
      body: [
        [2.350, 0.850, 0.290, 0.585, 0.570],
        [2.318, 0.912, 0.286, 0.596, 0.578],
        [2.245, 0.962, 0.276, 0.644, 0.618],
        [2.120, 0.985, 0.262, 0.720, 0.688],
        [1.950, 0.985, 0.246, 0.776, 0.732],
        [1.650, 1.012, 0.232, 0.818, 0.762],
        [1.355, 1.030, 0.220, 0.844, 0.786],
        [1.080, 1.010, 0.212, 0.866, 0.830],
        [0.820, 0.998, 0.206, 0.884, 0.874],
        [0.600, 1.006, 0.206, 0.894, 0.788],
        [0.300, 1.016, 0.206, 0.900, 0.600],
        [-0.400, 1.034, 0.206, 0.912, 0.600],
        [-0.800, 1.044, 0.212, 0.920, 0.654],
        [-1.150, 1.048, 0.222, 0.926, 0.764],
        [-1.305, 1.048, 0.236, 0.926, 0.860],
        [-1.750, 1.006, 0.262, 0.906, 0.900],
        [-2.150, 1.000, 0.292, 0.862, 0.862],
        [-2.300, 0.940, 0.316, 0.818, 0.818],
        [-2.350, 0.880, 0.334, 0.790, 0.790]
      ],
      green: {
        zF: 0.800, zR: -1.520, px: 0.76, py: 1.2,
        rows: [
          [0.800, 0.925, 0.876], [0.640, 0.908, 0.922], [0.440, 0.885, 1.044],
          [0.220, 0.862, 1.176], [-0.020, 0.848, 1.260], [-0.360, 0.845, 1.278],
          [-0.760, 0.855, 1.254], [-1.060, 0.830, 1.174], [-1.300, 0.788, 1.072],
          [-1.440, 0.720, 0.970], [-1.520, 0.660, 0.902]
        ]
      },
      cabin: [0.640, -0.780], cabinRoof: 1.27,
      det: {
        front: 'block', rear: 'quad', wing: { type: 'gt', h: 0.26, span: 1.0, chord: 0.32, plate: true },
        splitter: 0.17, diffuser: { fins: 5, h: 0.18, z: 0.52 },
        sideIntake: { z: -0.94, h: 0.16, len: 0.38, blade: false, accent: false },
        hood: 'louvers', exhaust: { n: 4, spread: 0.17, y: 0.315 },
        mirrors: 'std', fenderVent: true, seam: 0.32
      }
    },

    /* ---------------- MERIDIAN GT — long front-engine GT ------------- */
    meridian: {
      L: 4.95, wheelR: 0.356, tireF: 0.300, tireR: 0.320,
      axF: 1.575, axR: -1.470, trackF: 0.810, trackR: 0.830,
      px: 0.62, py: 1.68, tuck: 0.075, uSh: 0.53,
      nose: 'cap', tail: 'cap',
      body: [
        [2.475, 0.810, 0.284, 0.530, 0.510],
        [2.440, 0.882, 0.280, 0.540, 0.518],
        [2.370, 0.930, 0.272, 0.596, 0.560],
        [2.250, 0.950, 0.258, 0.678, 0.616],
        [2.050, 0.958, 0.240, 0.744, 0.660],
        [1.780, 1.000, 0.226, 0.790, 0.700],
        [1.575, 1.012, 0.214, 0.816, 0.722],
        [1.200, 0.992, 0.206, 0.846, 0.768],
        [0.800, 0.976, 0.202, 0.866, 0.822],
        [0.550, 0.982, 0.202, 0.876, 0.866],
        [0.300, 0.992, 0.202, 0.886, 0.664],
        [-0.400, 1.002, 0.202, 0.894, 0.626],
        [-0.900, 1.012, 0.210, 0.900, 0.686],
        [-1.200, 1.018, 0.220, 0.904, 0.782],
        [-1.425, 1.022, 0.234, 0.906, 0.862],
        [-1.900, 0.992, 0.258, 0.886, 0.886],
        [-2.300, 0.980, 0.288, 0.848, 0.856],
        [-2.440, 0.920, 0.312, 0.800, 0.800],
        [-2.475, 0.860, 0.330, 0.770, 0.770]
      ],
      green: {
        zF: 0.600, zR: -2.060, px: 0.70, py: 1.1,
        rows: [
          [0.600, 0.930, 0.866], [0.440, 0.918, 0.910], [0.240, 0.895, 1.006],
          [0.000, 0.870, 1.122], [-0.300, 0.852, 1.200], [-0.620, 0.845, 1.218],
          [-0.960, 0.852, 1.166], [-1.320, 0.845, 1.060], [-1.660, 0.800, 0.936],
          [-1.920, 0.735, 0.886], [-2.060, 0.660, 0.860]
        ]
      },
      cabin: [0.440, -0.700], cabinRoof: 1.21,
      det: {
        front: 'quad', rear: 'l', wing: { type: 'lip', h: 0.065, span: 0.94 },
        splitter: 0.14, diffuser: { fins: 4, h: 0.16, z: 0.52 },
        sideIntake: { z: -0.98, h: 0.13, len: 0.28, blade: false, accent: false },
        hood: 'vents', exhaust: { n: 2, spread: 0.34, y: 0.315 },
        mirrors: 'std', fenderVent: true, seam: 0.34
      }
    },

    /* ---------------- TESSERACT S — electric hypercar ---------------- */
    tesseract: {
      L: 4.88, wheelR: 0.354, tireF: 0.295, tireR: 0.352,
      axF: 1.415, axR: -1.410, trackF: 0.848, trackR: 0.870,
      px: 0.58, py: 1.9, tuck: 0.085, uSh: 0.50,
      nose: 'cap', tail: 'cap',
      body: [
        [2.440, 0.840, 0.258, 0.445, 0.430],
        [2.408, 0.912, 0.254, 0.452, 0.436],
        [2.340, 0.972, 0.248, 0.500, 0.478],
        [2.200, 1.000, 0.240, 0.580, 0.528],
        [2.000, 1.012, 0.232, 0.644, 0.570],
        [1.720, 1.048, 0.222, 0.700, 0.602],
        [1.415, 1.066, 0.212, 0.740, 0.628],
        [1.150, 1.056, 0.206, 0.776, 0.668],
        [0.900, 1.046, 0.202, 0.806, 0.716],
        [0.650, 1.052, 0.202, 0.826, 0.732],
        [0.350, 1.062, 0.202, 0.846, 0.600],
        [-0.300, 1.072, 0.202, 0.866, 0.588],
        [-0.800, 1.082, 0.210, 0.876, 0.656],
        [-1.150, 1.072, 0.220, 0.886, 0.776],
        [-1.365, 1.062, 0.234, 0.886, 0.856],
        [-1.800, 1.022, 0.258, 0.870, 0.874],
        [-2.200, 1.010, 0.288, 0.830, 0.830],
        [-2.380, 0.950, 0.312, 0.788, 0.788],
        [-2.440, 0.890, 0.330, 0.752, 0.752]
      ],
      green: {
        zF: 0.950, zR: -1.320, px: 0.68, py: 1.0,
        rows: [
          [0.950, 0.930, 0.726], [0.760, 0.918, 0.810], [0.520, 0.895, 0.930],
          [0.260, 0.872, 1.024], [-0.020, 0.855, 1.082], [-0.380, 0.848, 1.098],
          [-0.740, 0.856, 1.058], [-1.060, 0.828, 0.952], [-1.320, 0.730, 0.860]
        ]
      },
      cabin: [0.760, -0.900], cabinRoof: 1.09,
      det: {
        front: 'strip', rear: 'full', wing: { type: 'active', h: 0.15, span: 0.96 },
        splitter: 0.22, diffuser: { fins: 7, h: 0.25, z: 0.70 },
        sideIntake: { z: -0.92, h: 0.24, len: 0.60, blade: true, accent: true },
        hood: 'vents', exhaust: { n: 0, spread: 0, y: 0 },
        mirrors: 'camera', fenderVent: true, engineLouvers: true, seam: 0.36
      }
    }
  };

  /* ------------------------------------------------------------------ */
  /* geometry helpers                                                    */
  /* ------------------------------------------------------------------ */
  const RING_N = 61;

  function prepare(spec) {
    if (spec._prep) return spec._prep;
    // shape pass: pull the belt line down through the cabin (more glass, less slab)
    if (!spec._shaped) {
      const cz = (spec.cabin[0] + spec.cabin[1]) / 2;
      const hz = Math.max(0.25, Math.abs(spec.cabin[0] - spec.cabin[1]) / 2);
      spec.body = spec.body.map((r) => {
        const k = clamp(1 - Math.pow(Math.abs(r[0] - cz) / hz, 2), 0, 1);
        return [r[0], r[1], r[2] - 0.020 * k, r[3] - 0.048 * k, r[4]];
      });
      spec._shaped = true;
    }
    const p = {
      w: curve(spec.body.map((r) => [r[0], r[1]])),
      yb: curve(spec.body.map((r) => [r[0], r[2]])),
      ys: curve(spec.body.map((r) => [r[0], r[3]])),
      yt: curve(spec.body.map((r) => [r[0], r[4]])),
      gw: curve(spec.green.rows.map((r) => [r[0], r[1]])),
      gy: curve(spec.green.rows.map((r) => [r[0], r[2]])),
      zF: spec.body[0][0], zR: spec.body[spec.body.length - 1][0],
      arch: []
    };
    const gap = 0.026, r0 = 0.232;
    for (const ax of [spec.axF, spec.axR]) {
      const archTop = 2 * spec.wheelR + gap;
      const d0 = spec.wheelR * 1.06;
      const k = archTop - r0;
      const R = (d0 * d0 + k * k) / (2 * k);
      p.arch.push({ ax, R, cy: archTop - R, d0 });
    }
    // wheels sit flush with the fender skin
    spec.trackF = p.w(spec.axF) - spec.tireF / 2 - 0.006;
    spec.trackR = p.w(spec.axR) - spec.tireR / 2 - 0.006;
    // flatten the roof crown so the canopy reads as a roof, not a bubble
    if (!spec._roofed) {
      const rows = spec.green.rows;
      const peak = Math.max.apply(null, rows.map((r) => r[2]));
      for (let i = 3; i < rows.length - 1; i++) rows[i][2] += (peak - rows[i][2]) * 0.62;
      spec._roofed = true;
    }
    // flat roof panel with a tight roof rail (instead of a dome)
    if (!spec.green._tuned) {
      spec.green.px = 0.76;
      spec.green.py = 2.5;
      spec.green._tuned = true;
    }
    spec._prep = p;
    return p;
  }

  function archLine(p, z) {
    let y = p.yb(z);
    for (let i = 0; i < p.arch.length; i++) {
      const a = p.arch[i];
      const dz = z - a.ax;
      if (Math.abs(dz) < a.d0) y = Math.max(y, a.cy + Math.sqrt(Math.max(0, a.R * a.R - dz * dz)));
    }
    return y;
  }

  /* height of the top surface at (z, x) — details are seated with this */
  function topY(spec, p, z, x) {
    const w = Math.max(p.w(z), 1e-3), ys = p.ys(z), yt = p.yt(z);
    const r = clamp(Math.abs(x) / w, 0, 0.9995);
    const q = Math.asin(clamp(Math.pow(r, 1 / spec.px), 0, 1)) / (PI / 2);
    return yt + (ys - yt) * (1 - Math.pow(Math.cos(q * PI / 2), spec.py));
  }

  function bodyPoint(spec, p, z, s) {
    const u = Math.abs(2 * s - 1);
    const sg = s < 0.5 ? -1 : 1;
    const w = p.w(z), ys = p.ys(z), yt = p.yt(z), yb = archLine(p, z);
    let x, y;
    if (u <= spec.uSh) {
      const q = u / spec.uSh;
      x = w * Math.pow(Math.sin(q * PI / 2), spec.px);
      y = yt + (ys - yt) * (1 - Math.pow(Math.cos(q * PI / 2), spec.py));
    } else {
      const r = (u - spec.uSh) / (1 - spec.uSh);
      const wb = w * (1 - spec.tuck);
      x = w + (wb - w) * Math.pow(r, 1.5);
      y = ys + (yb - ys) * r;
    }
    return { x: sg * x, y, z, u };
  }

  function greenPoint(spec, p, z, s) {
    const u = Math.abs(2 * s - 1);
    const sg = s < 0.5 ? -1 : 1;
    const w = p.w(z) * p.gw(z);
    const yTop = p.gy(z);
    const ySill = topY(spec, p, z, w);
    const x = w * Math.pow(Math.sin(u * PI / 2), spec.green.px);
    const y = yTop + (ySill - yTop) * (1 - Math.pow(Math.cos(u * PI / 2), spec.green.py));
    return { x: sg * x, y, z, u };
  }

  function loft(rows, classify, matCount) {
    const NZ = rows.length, NR = rows[0].length;
    const pos = new Float32Array(NZ * NR * 3);
    const uv = new Float32Array(NZ * NR * 2);
    for (let i = 0; i < NZ; i++) {
      for (let j = 0; j < NR; j++) {
        const pt = rows[i][j];
        const k = (i * NR + j) * 3;
        pos[k] = pt.x; pos[k + 1] = pt.y; pos[k + 2] = pt.z;
        const m = (i * NR + j) * 2;
        uv[m] = (j / (NR - 1)) * 2; uv[m + 1] = pt.z * 0.5;
      }
    }
    const buckets = [];
    for (let i = 0; i < matCount; i++) buckets.push([]);
    for (let i = 0; i < NZ - 1; i++) {
      for (let j = 0; j < NR - 1; j++) {
        const a = i * NR + j, b = i * NR + j + 1, c = (i + 1) * NR + j + 1, d = (i + 1) * NR + j;
        const arr = buckets[classify(i, j)];
        arr.push(a, b, c, a, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    const idx = [];
    let start = 0;
    for (let m = 0; m < matCount; m++) {
      const arr = buckets[m];
      if (!arr.length) continue;
      for (let k = 0; k < arr.length; k++) idx.push(arr[k]);
      g.addGroup(start, arr.length, m);
      start += arr.length;
    }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }

  function capFan(ring, forward) {
    let cx = 0, cy = 0;
    for (const p of ring) { cx += p.x; cy += p.y; }
    cx /= ring.length; cy /= ring.length;
    const N = ring.length;
    const pos = new Float32Array((N + 1) * 3);
    pos[0] = cx; pos[1] = cy; pos[2] = ring[0].z;
    for (let i = 0; i < N; i++) {
      pos[(i + 1) * 3] = ring[i].x;
      pos[(i + 1) * 3 + 1] = ring[i].y;
      pos[(i + 1) * 3 + 2] = ring[i].z;
    }
    const idx = [];
    for (let i = 0; i < N - 1; i++) {
      if (forward) idx.push(0, i + 1, i + 2); else idx.push(0, i + 2, i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function stations(zF, zR, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      out.push(zF + (zR - zF) * (0.5 - 0.5 * Math.cos(PI * t)));
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* part kit — collects small parts and merges them per material        */
  /* ------------------------------------------------------------------ */
  function Kit() { this.buckets = new Map(); }
  Kit.prototype.add = function (geo, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Matrix4();
    const e = new THREE.Euler(rx || 0, ry || 0, rz || 0, 'XYZ');
    m.makeRotationFromEuler(e);
    m.setPosition(x || 0, y || 0, z || 0);
    let arr = this.buckets.get(mat);
    if (!arr) { arr = []; this.buckets.set(mat, arr); }
    arr.push({ geo: geo.index ? geo.toNonIndexed() : geo.clone(), m });
    return this;
  };
  Kit.prototype.addMat = function (geo, mat, m4) {
    let arr = this.buckets.get(mat);
    if (!arr) { arr = []; this.buckets.set(mat, arr); }
    arr.push({ geo: geo.index ? geo.toNonIndexed() : geo.clone(), m: m4 });
    return this;
  };
  Kit.prototype.finish = function (parent, cast) {
    for (const [mat, items] of this.buckets) {
      let total = 0;
      for (const it of items) total += it.geo.attributes.position.count;
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
      const nm = new THREE.Matrix3();
      let o = 0;
      for (const it of items) {
        const g = it.geo;
        const pa = g.attributes.position.array;
        const na = g.attributes.normal ? g.attributes.normal.array : null;
        const ua = g.attributes.uv ? g.attributes.uv.array : null;
        nm.getNormalMatrix(it.m);
        const cnt = g.attributes.position.count;
        for (let i = 0; i < cnt; i++) {
          const vx = pa[i * 3], vy = pa[i * 3 + 1], vz = pa[i * 3 + 2];
          const tx = it.m.elements[0] * vx + it.m.elements[4] * vy + it.m.elements[8] * vz + it.m.elements[12];
          const ty = it.m.elements[1] * vx + it.m.elements[5] * vy + it.m.elements[9] * vz + it.m.elements[13];
          const tz = it.m.elements[2] * vx + it.m.elements[6] * vy + it.m.elements[10] * vz + it.m.elements[14];
          pos[o * 3] = tx; pos[o * 3 + 1] = ty; pos[o * 3 + 2] = tz;
          if (na) {
            const nx = na[i * 3], ny = na[i * 3 + 1], nz = na[i * 3 + 2];
            let ax = nm.elements[0] * nx + nm.elements[3] * ny + nm.elements[6] * nz;
            let ay = nm.elements[1] * nx + nm.elements[4] * ny + nm.elements[7] * nz;
            let az = nm.elements[2] * nx + nm.elements[5] * ny + nm.elements[8] * nz;
            const l = Math.hypot(ax, ay, az) || 1;
            nor[o * 3] = ax / l; nor[o * 3 + 1] = ay / l; nor[o * 3 + 2] = az / l;
          }
          if (ua) { uv[o * 2] = ua[i * 2]; uv[o * 2 + 1] = ua[i * 2 + 1]; }
          o++;
        }
        it.geo.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = !!cast;
      parent.add(mesh);
    }
    this.buckets.clear();
  };

  /* ------------------------------------------------------------------ */
  /* wheels                                                              */
  /* ------------------------------------------------------------------ */
  const tyreCache = {};
  function tyreGeometry(R, WW) {
    const key = R.toFixed(3) + '_' + WW.toFixed(3);
    if (tyreCache[key]) return tyreCache[key];
    const pts = [];
    const rin = R * 0.665, hw = WW / 2;
    pts.push(new THREE.Vector2(rin, -hw));
    pts.push(new THREE.Vector2(R * 0.955, -hw * 0.995));
    pts.push(new THREE.Vector2(R * 0.992, -hw * 0.80));
    pts.push(new THREE.Vector2(R, -hw * 0.42));
    pts.push(new THREE.Vector2(R, hw * 0.42));
    pts.push(new THREE.Vector2(R * 0.992, hw * 0.80));
    pts.push(new THREE.Vector2(R * 0.955, hw * 0.995));
    pts.push(new THREE.Vector2(rin, hw));
    pts.push(new THREE.Vector2(rin, -hw));
    const g = new THREE.LatheGeometry(pts, 36);
    g.rotateZ(-PI / 2);
    tyreCache[key] = g;
    return g;
  }

  function buildWheel(spec, steer, side) {
    const mats = materials();
    const R = spec.wheelR;
    const WW = side > 0 ? spec.tireR : spec.tireF;

    const root = new THREE.Group();
    const spin = new THREE.Group();     // child 0 — the game spins this
    const X = (off) => side * off;

    const tyre = new THREE.Mesh(tyreGeometry(R, WW), mats.tire);
    tyre.castShadow = true;
    spin.add(tyre);

    const rimR = R * 0.735;
    const kit = new Kit();
    // barrel
    const barrelPts = [
      new THREE.Vector2(rimR * 0.62, -WW * 0.36),
      new THREE.Vector2(rimR * 0.96, -WW * 0.32),
      new THREE.Vector2(rimR * 0.99, -WW * 0.10),
      new THREE.Vector2(rimR * 0.99, WW * 0.26),
      new THREE.Vector2(rimR * 1.03, WW * 0.31),
      new THREE.Vector2(rimR * 1.03, WW * 0.40),
      new THREE.Vector2(rimR * 0.97, WW * 0.44)
    ];
    const barrel = new THREE.LatheGeometry(barrelPts, 30);
    barrel.rotateZ(-PI / 2);
    kit.add(barrel, mats.rimDark, 0, 0, 0);

    // outer lip
    const lip = new THREE.TorusGeometry(rimR * 1.035, 0.014, 5, 30);
    kit.add(lip, mats.rim, X(WW * 0.40), 0, 0, 0, PI / 2, 0);

    // 10 spokes + tips
    const hubR = R * 0.19, spokeLen = rimR - hubR;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * PI * 2;
      const arm = new THREE.Matrix4();
      arm.makeRotationX(a);
      const sp = new THREE.Matrix4().makeTranslation(X(WW * 0.15), hubR + spokeLen / 2, 0);
      const sp2 = new THREE.Matrix4().makeRotationZ(-0.05 * side);
      const g1 = new THREE.BoxGeometry(WW * 0.10, spokeLen, 0.048);
      kit.addMat(g1, mats.rim, arm.clone().multiply(sp).multiply(sp2));
      const g2 = new THREE.BoxGeometry(WW * 0.13, 0.085, 0.058);
      const sp3 = new THREE.Matrix4().makeTranslation(X(WW * 0.19), rimR - 0.03, 0);
      kit.addMat(g2, mats.rim, arm.clone().multiply(sp3));
    }
    // hub
    const hub = new THREE.CylinderGeometry(hubR * 1.12, hubR, WW * 0.30, 20);
    kit.add(hub, mats.rim, X(WW * 0.06), 0, 0, 0, 0, PI / 2);
    kit.finish(spin, false);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(hubR * 0.52, hubR * 0.52, 0.02, 16), mats.caliper);
    cap.rotation.z = PI / 2;
    cap.position.x = X(WW * 0.23);
    spin.add(cap);

    // brake disc
    const discR = R * 0.60;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(discR, 26), mats.discMat);
    disc.rotation.y = side > 0 ? PI / 2 : -PI / 2;
    disc.position.x = X(WW * 0.01);
    spin.add(disc);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(hubR * 0.85, hubR * 1.05, WW * 0.26, 16), mats.rimDark);
    hat.rotation.z = PI / 2;
    spin.add(hat);

    root.add(spin);

    // static caliper
    const cal = new THREE.Mesh(new THREE.TorusGeometry(discR * 0.84, 0.040, 5, 9, 0.9), mats.caliper);
    cal.rotation.y = PI / 2;
    cal.rotation.x = -1.0;
    cal.position.x = X(WW * 0.05);
    root.add(cal);

    root.userData.steer = steer;
    return root;
  }

  /* ------------------------------------------------------------------ */
  /* detail assemblies (all write into a Kit)                            */
  /* ------------------------------------------------------------------ */
  function surfaceSlope(spec, p, z, x, dz) {
    const d = dz || 0.06;
    const y0 = topY(spec, p, z, x);
    const y1 = topY(spec, p, z + d, x);
    return { y: y0, rx: -Math.atan2(y1 - y0, d) };
  }

  function addSplitter(k, spec, p, mats) {
    const d = spec.det.splitter;
    const zF = spec.L / 2;
    const w = p.w(zF - 0.22);
    k.add(new THREE.BoxGeometry(w * 1.84, 0.032, d * 1.5), mats.carbon, 0, 0.158, zF - d * 0.60, 0.05);
    for (const sx of [-1, 1]) {
      k.add(new THREE.BoxGeometry(0.020, 0.075, d * 0.9), mats.carbon, sx * w * 0.90, 0.192, zF - d * 0.78);
    }
  }

  function addDiffuser(k, spec, p, mats) {
    const d = spec.det.diffuser;
    const zEnd = -spec.L / 2;
    const w = p.w(zEnd + 0.12) * 0.92;
    k.add(new THREE.BoxGeometry(w * 2, 0.045, d.z), mats.carbon, 0, 0.255 + d.z * 0.06, zEnd + d.z / 2 + 0.03, -0.16);
    for (let i = 0; i < d.fins; i++) {
      const t = d.fins === 1 ? 0 : i / (d.fins - 1) - 0.5;
      k.add(new THREE.BoxGeometry(0.024, d.h, d.z * 0.95), mats.carbon,
        t * w * 1.74, 0.255 + d.z * 0.06 - d.h / 2, zEnd + d.z / 2 + 0.03, -0.16);
    }
    k.add(new THREE.BoxGeometry(w * 1.94, 0.09, 0.07), mats.grille, 0, 0.30, zEnd + 0.16);
  }

  function addWing(k, spec, p, mats) {
    const wg = spec.det.wing;
    if (!wg || wg.type === 'none') return;
    const zTail = -spec.L / 2;
    const z = zTail + 0.24;
    const surf = topY(spec, p, z + 0.06, 0);
    const span = p.w(z) * 2 * wg.span * 0.90;

    if (wg.type === 'lip' || wg.type === 'active') {
      k.add(new THREE.BoxGeometry(span, 0.05, 0.21), mats.paint, 0, surf + wg.h, z + 0.03, -0.21);
      k.add(new THREE.BoxGeometry(span * 0.985, 0.018, 0.06), mats.carbon, 0, surf + wg.h + 0.032, z - 0.05, -0.21);
      for (const sx of [-1, 1]) {
        k.add(new THREE.BoxGeometry(0.026, wg.h * 1.15, 0.15), mats.trim, sx * span * 0.47, surf + wg.h * 0.5, z + 0.02);
      }
      return;
    }
    const chord = wg.chord || 0.30;
    const y = surf + wg.h;
    k.add(new THREE.BoxGeometry(span, 0.052, chord), mats.carbon, 0, y, z, -0.14);
    k.add(new THREE.BoxGeometry(span * 0.99, 0.024, chord * 0.28), mats.carbon, 0, y + 0.052, z - chord * 0.60, -0.36);
    if (wg.plate) {
      for (const sx of [-1, 1]) {
        k.add(new THREE.BoxGeometry(0.024, 0.15, chord * 0.98), mats.carbon, sx * span * 0.5, y + 0.035, z - 0.01, -0.14);
      }
    }
    for (const sx of [-1, 1]) {
      const x = sx * span * 0.33;
      if (wg.type === 'swan') {
        const c3 = new THREE.CatmullRomCurve3([
          new V3(x, surf - 0.04, z + 0.34),
          new V3(x, surf + wg.h * 0.55, z + 0.26),
          new V3(x, y - 0.02, z + 0.10)
        ]);
        const tube = new THREE.TubeGeometry(c3, 10, 0.030, 6, false);
        k.add(tube, mats.carbon, 0, 0, 0);
      } else {
        k.add(new THREE.BoxGeometry(0.032, wg.h, 0.12), mats.carbon, x, surf + wg.h / 2, z + 0.08);
      }
    }
  }

  function addSideIntake(k, spec, p, mats, sx) {
    const si = spec.det.sideIntake;
    if (!si) return;
    const zc = si.z;
    const w = p.w(zc);
    const ys = p.ys(zc);
    const yTop = ys - 0.045;
    const yBot = yTop - si.h;
    const yMid = (yTop + yBot) / 2;
    // recessed mouth
    k.add(new THREE.BoxGeometry(0.05, si.h, si.len), mats.grille, sx * (w - 0.075), yMid, zc, 0, 0, 0.12);
    // lip frame
    k.add(new THREE.BoxGeometry(0.06, 0.030, si.len * 1.05), mats.carbon, sx * (w - 0.045), yTop + 0.012, zc, 0, 0, 0.12);
    k.add(new THREE.BoxGeometry(0.06, 0.026, si.len * 1.02), mats.carbon, sx * (w - 0.045), yBot - 0.012, zc, 0, 0, 0.12);
    k.add(new THREE.BoxGeometry(0.062, si.h * 1.02, 0.03), mats.carbon, sx * (w - 0.042), yMid, zc + si.len / 2, 0, 0, 0.12);
    k.add(new THREE.BoxGeometry(0.062, si.h * 1.02, 0.03), mats.carbon, sx * (w - 0.042), yMid, zc - si.len / 2, 0, 0, 0.12);
    if (si.blade) {
      k.add(new THREE.BoxGeometry(0.055, 0.020, si.len * 0.9), si.accent ? mats.accent : mats.carbon,
        sx * (w - 0.085), yMid + 0.01, zc, 0, 0, 0.12);
    }
  }

  /* ---------------- front / rear fascia + lights -------------------- */
  function frontFace(spec, p) {
    const zF = spec.L / 2;
    const wN = p.w(zF), yB = p.yb(zF), yT = p.ys(zF), yC = p.yt(zF);
    return { zF, wN, yB, yT: Math.max(yT, yC), h: Math.max(yT, yC) - yB };
  }

  function rearFace(spec, p) {
    const zR = -spec.L / 2;
    const wN = p.w(zR), yB = p.yb(zR), yT = p.ys(zR), yC = p.yt(zR);
    return { zR, wN, yB, yT: Math.max(yT, yC), h: Math.max(yT, yC) - yB };
  }

  function addFrontFascia(k, spec, p, mats) {
    const f = frontFace(spec, p);
    const style = spec.det.front;
    const yIn = f.yB + f.h * 0.20;                  // intake centre line
    const inH = f.h * 0.34;
    const yLit = f.yB + f.h * 0.66;                 // headlight centre line
    const lx = f.wN * 0.50;

    // wide lower intake with a slim carbon blade above it
    k.add(new THREE.BoxGeometry(f.wN * 1.34, inH, 0.055), mats.grille, 0, yIn, f.zF + 0.008);
    k.add(new THREE.BoxGeometry(f.wN * 1.38, 0.020, 0.06), mats.carbon, 0, yIn + inH * 0.55, f.zF + 0.016);
    k.add(new THREE.BoxGeometry(f.wN * 0.42, inH * 0.42, 0.05), mats.grille, 0, yIn - inH * 0.62, f.zF + 0.004);
    // corner vents
    for (const sx of [-1, 1]) {
      k.add(new THREE.BoxGeometry(0.14, inH * 0.86, 0.05), mats.grille, sx * f.wN * 0.80, yIn, f.zF + 0.010, 0, sx * 0.16, 0);
      k.add(new THREE.BoxGeometry(0.022, inH * 0.95, 0.045), mats.carbon, sx * f.wN * 0.70, yIn, f.zF + 0.016, 0, sx * 0.16, 0);
    }
    // bonnet shut line
    const zh = f.zF - 0.66;
    k.add(new THREE.BoxGeometry(f.wN * 1.55, 0.009, 0.016), mats.trim, 0, topY(spec, p, zh, 0) + 0.004, zh);

    const bezel = (sx, bw, bh) => {
      k.add(new THREE.BoxGeometry(bw, bh, 0.05), mats.headDim, sx * lx, yLit, f.zF + 0.012, 0, sx * 0.20, 0);
    };

    if (style === 'slit') {
      for (const sx of [-1, 1]) {
        bezel(sx, 0.36, 0.135);
        k.add(new THREE.BoxGeometry(0.325, 0.016, 0.042), mats.head, sx * lx, yLit + 0.038, f.zF + 0.030, 0, sx * 0.20, 0);
        k.add(new THREE.CylinderGeometry(0.043, 0.043, 0.03, 14), mats.head, sx * (lx + sx * 0.055), yLit - 0.020, f.zF + 0.030, PI / 2, 0, 0);
        k.add(new THREE.TorusGeometry(0.052, 0.008, 4, 14), mats.chrome, sx * (lx + sx * 0.055), yLit - 0.020, f.zF + 0.032);
      }
    } else if (style === 'round') {
      for (const sx of [-1, 1]) {
        k.add(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 20), mats.headDim, sx * lx, yLit, f.zF + 0.010, PI / 2, 0, 0);
        k.add(new THREE.CylinderGeometry(0.105, 0.105, 0.035, 20), mats.head, sx * lx, yLit, f.zF + 0.032, PI / 2, 0, 0);
        k.add(new THREE.TorusGeometry(0.120, 0.011, 5, 20), mats.chrome, sx * lx, yLit, f.zF + 0.040);
      }
    } else if (style === 'block') {
      for (const sx of [-1, 1]) {
        bezel(sx, 0.42, 0.135);
        k.add(new THREE.BoxGeometry(0.375, 0.024, 0.04), mats.head, sx * lx, yLit + 0.032, f.zF + 0.030, 0, sx * 0.20, 0);
        k.add(new THREE.BoxGeometry(0.375, 0.020, 0.04), mats.head, sx * lx, yLit - 0.034, f.zF + 0.030, 0, sx * 0.20, 0);
      }
    } else if (style === 'strip') {
      k.add(new THREE.BoxGeometry(f.wN * 1.16, 0.014, 0.035), mats.head, 0, yLit + 0.036, f.zF + 0.030);
      for (const sx of [-1, 1]) {
        bezel(sx, f.wN * 1.10, 0.080);
        k.add(new THREE.BoxGeometry(f.wN * 0.98, 0.018, 0.038), mats.head, sx * f.wN * 0.52, yLit + 0.004, f.zF + 0.030);
      }
    } else { // quad
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const x = sx * f.wN * (0.38 + i * 0.23);
          k.add(new THREE.BoxGeometry(0.185, 0.062, 0.05), mats.headDim, x, yLit, f.zF + 0.012, 0, sx * 0.20, 0);
          k.add(new THREE.BoxGeometry(0.160, 0.020, 0.04), mats.head, x, yLit, f.zF + 0.030, 0, sx * 0.20, 0);
        }
      }
    }
    // slim accent underline beneath the lamps
    for (const sx of [-1, 1]) {
      k.add(new THREE.BoxGeometry(f.wN * 0.34, 0.008, 0.03), mats.trim, sx * lx, yLit - 0.070, f.zF + 0.014, 0, sx * 0.20, 0);
    }
  }

  function addRearFascia(k, spec, p, mats) {
    const f = rearFace(spec, p);
    const style = spec.det.rear;
    const barY = f.yB + f.h * 0.62;
    const w = f.wN;

    // rear valance / venturi
    k.add(new THREE.BoxGeometry(w * 1.55, f.h * 0.40, 0.06), mats.grille, 0, f.yB + f.h * 0.20, f.zR - 0.014);

    if (style === 'bar' || style === 'full') {
      k.add(new THREE.BoxGeometry(w * 1.62, 0.075, 0.035), mats.tailDim, 0, barY, f.zR - 0.016);
      k.add(new THREE.BoxGeometry(w * 1.56, style === 'full' ? 0.018 : 0.024, 0.03), mats.tail, 0, barY + 0.008, f.zR - 0.032);
      if (style === 'bar') {
        for (const sx of [-1, 1]) {
          k.add(new THREE.BoxGeometry(w * 0.34, 0.048, 0.04), mats.tail, sx * w * 0.58, barY, f.zR - 0.030, 0, sx * 0.10, 0);
        }
      }
      k.add(new THREE.BoxGeometry(w * 1.56, 0.035, 0.03), mats.trim, 0, barY - 0.058, f.zR - 0.022);
    } else if (style === 'twin') {
      for (const sx of [-1, 1]) {
        k.add(new THREE.CylinderGeometry(0.128, 0.128, 0.05, 18), mats.tailDim, sx * w * 0.50, barY, f.zR - 0.018, PI / 2, 0, 0);
        k.add(new THREE.CylinderGeometry(0.106, 0.106, 0.03, 18), mats.tail, sx * w * 0.50, barY, f.zR - 0.038, PI / 2, 0, 0);
        k.add(new THREE.TorusGeometry(0.116, 0.012, 5, 18), mats.chrome, sx * w * 0.50, barY, f.zR - 0.044);
      }
      k.add(new THREE.BoxGeometry(w * 1.10, 0.026, 0.035), mats.tail, 0, barY, f.zR - 0.035);
    } else if (style === 'quad') {
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const x = sx * w * (0.38 + i * 0.22);
          k.add(new THREE.CylinderGeometry(0.098, 0.098, 0.05, 16), mats.tailDim, x, barY, f.zR - 0.018, PI / 2, 0, 0);
          k.add(new THREE.CylinderGeometry(0.080, 0.080, 0.03, 16), mats.tail, x, barY, f.zR - 0.038, PI / 2, 0, 0);
        }
      }
    } else { // 'l'
      for (const sx of [-1, 1]) {
        const x = sx * w * 0.58;
        k.add(new THREE.BoxGeometry(w * 0.46, 0.050, 0.05), mats.tail, x, barY, f.zR - 0.034, 0, sx * 0.06, 0);
        k.add(new THREE.BoxGeometry(0.05, 0.11, 0.05), mats.tailDim, sx * w * 0.34, barY - 0.015, f.zR - 0.024);
      }
      k.add(new THREE.BoxGeometry(w * 0.84, 0.022, 0.035), mats.chrome, 0, barY + 0.052, f.zR - 0.030);
    }
  }

  function addExhaust(k, spec, p, mats, exhausts) {
    const ex = spec.det.exhaust;
    const zT = -spec.L / 2;
    if (!ex || ex.n === 0) {
      for (const sx of [-1, 1]) {
        const mk = new THREE.Object3D();
        mk.position.set(sx * 0.30, 0.32, zT - 0.02);
        exhausts.push(mk);
      }
      return;
    }
    for (let i = 0; i < ex.n; i++) {
      const t = ex.n === 1 ? 0 : i / (ex.n - 1) - 0.5;
      const x = t * ex.spread * (ex.n > 2 ? 3.0 : 2);
      k.add(new THREE.CylinderGeometry(0.056, 0.060, 0.12, 14), mats.chrome, x, ex.y, zT + 0.02, PI / 2, 0, 0);
      k.add(new THREE.CylinderGeometry(0.044, 0.044, 0.125, 12), mats.grille, x, ex.y, zT + 0.012, PI / 2, 0, 0);
      const mk = new THREE.Object3D();
      mk.position.set(x, ex.y, zT - 0.03);
      exhausts.push(mk);
    }
  }

  function addHood(k, spec, p, mats) {
    const kind = spec.det.hood;
    if (kind === 'none') return;
    const zHood = spec.green.zF + 0.48;
    const w = p.w(zHood);
    if (kind === 'vents') {
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const x = sx * w * (0.30 + i * 0.17);
          const z = zHood + 0.08 - i * 0.14;
          const y = topY(spec, p, z, x);
          k.add(new THREE.BoxGeometry(0.115, 0.014, 0.20), mats.grille, x, y + 0.002, z, 0.15, 0, sx * 0.05);
          k.add(new THREE.BoxGeometry(0.128, 0.008, 0.035), mats.carbon, x, y + 0.010, z - 0.088, 0.15, 0, sx * 0.05);
        }
      }
      // centre power bulge
      k.add(new THREE.BoxGeometry(w * 0.52, 0.026, 0.72), mats.paint, 0, topY(spec, p, zHood - 0.1, 0) + 0.012, zHood - 0.1, -0.02);
    } else {
      for (let i = 0; i < 5; i++) {
        const z = zHood + 0.20 - i * 0.085;
        const y = topY(spec, p, z, 0);
        k.add(new THREE.BoxGeometry(w * 0.96, 0.020, 0.06), i % 2 ? mats.carbon : mats.grille, 0, y + 0.010, z, 0.34);
      }
    }
  }

  function addMirrors(k, spec, p, mats) {
    const kind = spec.det.mirrors;
    if (!kind || kind === 'none') return;
    const z = spec.green.zF - 0.12;
    const w = p.w(z), ys = p.ys(z);
    for (const sx of [-1, 1]) {
      if (kind === 'camera') {
        k.add(new THREE.BoxGeometry(0.10, 0.070, 0.075), mats.carbon, sx * (w + 0.015), ys + 0.055, z, 0, sx * -0.16, 0);
        k.add(new THREE.BoxGeometry(0.075, 0.048, 0.030), mats.carbon, sx * (w + 0.120), ys + 0.062, z - 0.005, 0, sx * -0.16, 0);
        k.add(new THREE.BoxGeometry(0.020, 0.026, 0.045), mats.accent, sx * (w + 0.155), ys + 0.062, z - 0.005, 0, 0, 0);
      } else {
        k.add(new THREE.BoxGeometry(0.11, 0.020, 0.045), mats.trim, sx * (w + 0.020), ys + 0.012, z + 0.01, 0, 0, sx * 0.30);
        k.add(new THREE.BoxGeometry(0.155, 0.062, 0.105), mats.paint, sx * (w + 0.088), ys + 0.058, z, 0, sx * -0.12, sx * 0.04);
        k.add(new THREE.BoxGeometry(0.10, 0.044, 0.018), mats.chrome, sx * (w + 0.105), ys + 0.058, z + 0.058, 0, sx * -0.12, 0);
      }
    }
  }

  function addInterior(body, spec, p, mats, kit) {
    const zA = spec.cabin[0], zB = spec.cabin[1];
    const seatZ = zB + 0.62;
    const floorY = Math.min(p.yt(seatZ) + 0.06, p.ys(seatZ) - 0.30);
    const roofY = spec.cabinRoof || (p.gy(seatZ) + 0.02);
    const seatTop = roofY - 0.10;
    const backH = clamp(seatTop - floorY - 0.30, 0.28, 0.52);
    const dashZ = zA - 0.10;

    // dashboard
    const dw = p.w(dashZ) * 1.44;
    kit.add(new THREE.BoxGeometry(dw, 0.12, 0.32), mats.interior, 0, floorY + 0.14, dashZ, -0.22, 0, 0);
    kit.add(new THREE.BoxGeometry(dw * 0.96, 0.030, 0.06), mats.interiorAccent, 0, floorY + 0.20, dashZ + 0.15, -0.22);
    kit.add(new THREE.BoxGeometry(0.34, 0.085, 0.19), mats.interior, -0.29, floorY + 0.235, dashZ + 0.10, -0.20);
    kit.add(new THREE.BoxGeometry(0.29, 0.050, 0.02), mats.screen, -0.29, floorY + 0.245, dashZ + 0.19, -0.20);
    // steering wheel
    kit.add(new THREE.TorusGeometry(0.105, 0.014, 5, 20), mats.interiorAccent, -0.29, floorY + 0.19, dashZ - 0.14, 1.22);
    kit.add(new THREE.BoxGeometry(0.18, 0.02, 0.045), mats.interior, -0.29, floorY + 0.19, dashZ - 0.14, 1.22);
    // console
    kit.add(new THREE.BoxGeometry(0.13, 0.09, 0.52), mats.interior, 0, floorY + 0.03, seatZ + 0.16);
    // seats
    for (const sx of [-1, 1]) {
      const x = sx * 0.30;
      kit.add(new THREE.BoxGeometry(0.38, 0.085, 0.44), mats.interior, x, floorY + 0.075, seatZ, 0, sx * 0.03, 0);
      kit.add(new THREE.BoxGeometry(0.34, backH, 0.10), mats.interior, x, floorY + 0.12 + backH / 2, seatZ - 0.235, -0.22, sx * 0.03, 0);
      kit.add(new THREE.BoxGeometry(0.20, 0.13, 0.085), mats.interior, x, floorY + 0.20 + backH, seatZ - 0.31, -0.22, sx * 0.03, 0);
      kit.add(new THREE.BoxGeometry(0.055, backH * 0.78, 0.018), mats.accent, x + sx * 0.115, floorY + 0.14 + backH * 0.45, seatZ - 0.19, -0.22, 0, 0);
    }
    // rear bulkhead / fire wall
    kit.add(new THREE.BoxGeometry(p.w(zB + 0.12) * 1.30, 0.26, 0.05), mats.interior, 0, floorY + 0.10, zB + 0.14);
  }

  function addFenderVent(k, spec, p, mats, sx) {
    if (!spec.det.fenderVent) return;
    const z = spec.axF - 0.50;
    const w = p.w(z), ys = p.ys(z);
    for (let i = 0; i < 3; i++) {
      k.add(new THREE.BoxGeometry(0.032, 0.019, 0.10), mats.grille, sx * (w - 0.010), ys - 0.085 - i * 0.033, z, 0, 0, 0.07);
    }
  }

  function addRocker(k, spec, p, mats) {
    const zc = (spec.cabin[0] + spec.cabin[1]) / 2;
    const len = Math.min(2.0, Math.abs(spec.cabin[0] - spec.cabin[1]) + 0.50);
    for (const sx of [-1, 1]) {
      k.add(new THREE.BoxGeometry(0.055, 0.075, len), mats.carbon, sx * (p.w(zc) * 0.955), 0.235, zc - 0.02);
    }
  }

  function addEngineDetails(k, spec, p, mats) {
    const zc = (spec.cabin[1] + (-spec.L / 2)) / 2;
    if (spec.det.engineGlass) {
      const w = p.w(zc) * 0.60;
      const y = topY(spec, p, zc, 0);
      k.add(new THREE.BoxGeometry(w * 2, 0.018, 0.60), mats.glass, 0, y + 0.010, zc);
      for (const sx of [-1, 1]) k.add(new THREE.BoxGeometry(0.045, 0.028, 0.64), mats.paint, sx * w, y + 0.016, zc);
      k.add(new THREE.BoxGeometry(w * 2.1, 0.028, 0.045), mats.paint, 0, y + 0.016, zc + 0.32);
      k.add(new THREE.BoxGeometry(w * 2.1, 0.028, 0.045), mats.paint, 0, y + 0.016, zc - 0.32);
      k.add(new THREE.BoxGeometry(w * 1.4, 0.09, 0.42), mats.interiorAccent, 0, y - 0.05, zc);
    }
    if (spec.det.engineLouvers) {
      for (let i = 0; i < 6; i++) {
        const z = zc + 0.24 - i * 0.09;
        const y = topY(spec, p, z, 0);
        k.add(new THREE.BoxGeometry(p.w(z) * 1.05, 0.018, 0.052), mats.grille, 0, y + 0.008, z, 0.30);
      }
    }
    if (spec.det.roofScoop) {
      const z = spec.green.zF - 1.25;
      const y = p.gy(z) - 0.01;
      k.add(new THREE.BoxGeometry(0.20, 0.050, 0.28), mats.paint, 0, y + 0.018, z, 0.10);
      k.add(new THREE.BoxGeometry(0.155, 0.028, 0.14), mats.grille, 0, y + 0.042, z + 0.055, 0.10);
    }
  }

  /* A-pillar → roof rail → C-pillar drawn along the canopy edge */
  function addPillars(k, spec, p, mats) {
    const zA = spec.green.zF, zB = spec.green.zR, n = 18;
    for (const side of [0, 1]) {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const z = zA + (zB - zA) * (i / n);
        const g = greenPoint(spec, p, z, side ? 1 : 0);
        pts.push(new V3(g.x, g.y, g.z));
      }
      const c = new THREE.CatmullRomCurve3(pts);
      k.add(new THREE.TubeGeometry(c, 34, 0.023, 5, false), mats.paint, 0, 0, 0);
      // slim bright trim under the frame
      const pts2 = [];
      for (let i = 0; i <= n; i++) {
        const z = zA + (zB - zA) * (i / n);
        const g = greenPoint(spec, p, z, side ? 1 : 0);
        pts2.push(new V3(g.x * 0.995, g.y - 0.026, g.z));
      }
      k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 30, 0.010, 4, false), mats.chrome, 0, 0, 0);
    }
  }

  /* door shut lines + belt crease — thin tubes riding the skin */
  function addSkinLines(k, spec, p, mats) {
    const ysAt = (z) => p.ys(z);
    // shoulder ridge — a raised body line that defines the hip
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let z = 1.55; z > -1.75; z -= 0.22) {
        const w = p.w(z), ys = ysAt(z);
        pts.push(new V3(sx * (w * 0.995), ys - 0.012, z));
      }
      const c = new THREE.CatmullRomCurve3(pts);
      k.add(new THREE.TubeGeometry(c, 34, 0.020, 5, false), mats.paint, 0, 0, 0);
    }
    // fender flare lips around both arches
    for (const ax of [spec.axF, spec.axR]) {
      for (const sx of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          const z = ax + Math.cos(t * PI) * spec.wheelR * 1.06;
          const a = p.arch[ax > 0 ? 0 : 1];
          const dz = z - ax;
          const y = a.cy + Math.sqrt(Math.max(0.0001, a.R * a.R - dz * dz));
          pts.push(new V3(sx * (p.w(z) * 0.998), y, z));
        }
        k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.022, 5, false), mats.paint, 0, 0, 0);
      }
    }
    // lower door scallop shadow line
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let z = 0.95; z > -1.15; z -= 0.2) {
        const w = p.w(z);
        pts.push(new V3(sx * (w * 0.965), p.yb(z) + 0.115, z));
      }
      k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.011, 4, false), mats.crease, 0, 0, 0);
    }
    // door cut lines
    const seamZ = spec.det.seam;
    for (const sx of [-1, 1]) {
      for (const zBase of [spec.cabin[0] - 0.12, spec.cabin[1] - 0.02]) {
        const pts = [];
        for (let t = 0; t <= 1.001; t += 0.25) {
          const z = zBase + t * 0.10 - 0.03;
          const y = lerp(p.ys(z) - 0.06, 0.30, t);
          pts.push(new V3(sx * (p.w(z) * 0.978), y, z));
        }
        const c = new THREE.CatmullRomCurve3(pts);
        k.add(new THREE.TubeGeometry(c, 12, 0.008, 4, false), mats.crease, 0, 0, 0);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* car assembly                                                        */
  /* ------------------------------------------------------------------ */
  VG.makeCar = function (def, opts) {
    const spec = SPEC[def.id] || SPEC.starter;
    const p = prepare(spec);
    const mats = materials();
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    // keep very light paints from blowing out under the studio lights
    const lum = 0.2126 * ((def.color >> 16) & 255) + 0.7152 * ((def.color >> 8) & 255) + 0.0722 * (def.color & 255);
    const pc = new THREE.Color(def.color);
    if (lum > 150) pc.multiplyScalar(0.80 + (255 - lum) / 255 * 0.35);
    const paint = new THREE.MeshPhysicalMaterial({
      color: pc, metalness: 0.62, roughness: 0.33,
      clearcoat: 0.85, clearcoatRoughness: 0.09, envMapIntensity: 1.15,
      specularIntensity: 0.72
    });
    const accent = new THREE.MeshStandardMaterial({
      color: def.accent, emissive: def.accent, emissiveIntensity: 0.55, roughness: 0.32, metalness: 0.5
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x2a0306, emissive: 0xff2233, emissiveIntensity: 1.5, roughness: 0.26, metalness: 0.3
    });
    const perMats = {
      paint, accent, carbon: mats.carbon, trim: mats.trim, grille: mats.grille, chrome: mats.chrome,
      interior: mats.interior, interiorAccent: mats.interiorAccent, glass: mats.glass,
      tail: tailMat,
      tailDim: new THREE.MeshStandardMaterial({ color: 0x0d0407, roughness: 0.42, metalness: 0.45 }),
      head: mats.head.clone(),
      headDim: mats.headDim,
      caliper: new THREE.MeshStandardMaterial({ color: def.accent, emissive: def.accent, emissiveIntensity: 0.16, roughness: 0.34, metalness: 0.55 }),
      crease: new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.5, metalness: 0.5 }),
      screen: new THREE.MeshStandardMaterial({ color: 0x07161d, emissive: 0x2fd8ff, emissiveIntensity: 0.8, roughness: 0.18, metalness: 0.4 })
    };

    /* ---- body shell -------------------------------------------------- */
    const zs = stations(p.zF, p.zR, 100);
    const rowsBody = [];
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      const row = [];
      for (let j = 0; j < RING_N; j++) row.push(bodyPoint(spec, p, z, j / (RING_N - 1)));
      rowsBody.push(row);
    }
    const cabinA = spec.cabin[0], cabinB = spec.cabin[1];
    const bodyGeo = loft(rowsBody, (i, j) => {
      const z = zs[i];
      const pt = rowsBody[i][j];
      if (pt.u > 0.955) return 2;                       // rocker / arch shadow band
      if (z < cabinA && z > cabinB) {
        const gw = p.w(z) * p.gw(z);
        if (Math.abs(pt.x) < gw * 0.99 && pt.y > p.ys(z) - 0.60) return 1;
      }
      return 0;
    }, 3);
    const shell = new THREE.Mesh(bodyGeo, [paint, mats.interior, mats.trim]);
    shell.castShadow = true;
    shell.receiveShadow = true;

    // fix rocker normals: keep smooth shading, no extra work needed
    body.add(shell);

    if (spec.nose === 'cap') body.add(new THREE.Mesh(capFan(rowsBody[0], false), paint));
    if (spec.tail === 'cap') body.add(new THREE.Mesh(capFan(rowsBody[rowsBody.length - 1], true), paint));

    /* ---- greenhouse -------------------------------------------------- */
    const gz = stations(spec.green.zF, spec.green.zR, 46);
    const rowsG = [];
    for (let i = 0; i < gz.length; i++) {
      const z = gz[i];
      const row = [];
      for (let j = 0; j < RING_N; j++) row.push(greenPoint(spec, p, z, j / (RING_N - 1)));
      rowsG.push(row);
    }
    const roofA = spec.green.rows[3][0], roofB = spec.green.rows[6][0];
    const glassGeo = loft(rowsG, (i, j) => {
      const u = rowsG[i][j].u;
      const z = gz[i];
      if (z < roofA && z > roofB && Math.abs(rowsG[i][j].x) < p.w(z) * p.gw(z) * 0.58) return 1;
      return 0;
    }, 2);
    const glass = new THREE.Mesh(glassGeo, [mats.glass, paint]);
    glass.castShadow = true;
    body.add(glass);

    /* ---- floor pan --------------------------------------------------- */
    const floorZ = (p.zF + p.zR) / 2;
    const floorW = p.w(floorZ) * 1.55;
    const pan = new THREE.Mesh(new THREE.BoxGeometry(floorW, 0.09, Math.abs(p.zR - p.zF) * 0.86), mats.floor);
    pan.position.set(0, 0.185, floorZ);
    body.add(pan);

    /* ---- wheel wells + arch trims ------------------------------------ */
    const linerGeo = {};
    for (const ax of [spec.axF, spec.axR]) {
      const w = p.w(ax);
      const ww = ax > 0 ? spec.tireF : spec.tireR;
      for (const sx of [-1, 1]) {
        const key = ww.toFixed(3);
        if (!linerGeo[key]) {
          const g = new THREE.CylinderGeometry(spec.wheelR + 0.030, spec.wheelR + 0.030, ww + 0.10, 16, 1, true, 0, PI);
          g.rotateZ(PI / 2);
          g.rotateY(PI / 2);
          linerGeo[key] = g;
        }
        const liner = new THREE.Mesh(linerGeo[key], mats.floor);
        liner.position.set(sx * (w - 0.30), spec.wheelR, ax);
        body.add(liner);
        const trim = new THREE.Mesh(new THREE.TorusGeometry(spec.wheelR + 0.026, 0.016, 5, 22, PI * 1.06), mats.trim);
        trim.rotation.y = PI / 2;
        trim.rotation.z = -0.02;
        trim.position.set(sx * (w - 0.026), spec.wheelR - 0.002, ax);
        body.add(trim);
      }
    }

    /* ---- wheels ------------------------------------------------------ */
    const wheels = [];
    for (let i = 0; i < 2; i++) {
      for (const sx of [-1, 1]) {
        const front = i === 0;
        const w = buildWheel(spec, front, sx);
        w.position.set(sx * (front ? spec.trackF : spec.trackR), spec.wheelR, front ? spec.axF : spec.axR);
        body.add(w);
        wheels.push(w);
      }
    }

    /* ---- details (merged per material) ------------------------------- */
    const kit = new Kit();
    addSplitter(kit, spec, p, perMats);
    addDiffuser(kit, spec, p, perMats);
    addRocker(kit, spec, p, perMats);
    addSideIntake(kit, spec, p, perMats, -1);
    addSideIntake(kit, spec, p, perMats, 1);
    addFenderVent(kit, spec, p, perMats, -1);
    addFenderVent(kit, spec, p, perMats, 1);
    addFrontFascia(kit, spec, p, perMats);
    addRearFascia(kit, spec, p, perMats);
    addHood(kit, spec, p, perMats);
    addMirrors(kit, spec, p, perMats);
    addEngineDetails(kit, spec, p, perMats);
    addSkinLines(kit, spec, p, perMats);
    addPillars(kit, spec, p, perMats);
    const exhausts = [];
    addExhaust(kit, spec, p, perMats, exhausts);
    addWing(kit, spec, p, perMats);
    addInterior(body, spec, p, perMats, kit);
    kit.finish(body, true);

    /* ---- underglow --------------------------------------------------- */
    const glowTex = VG.softSprite('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)', 1.8);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex, color: def.accent, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(p.w(0) * 3.0, spec.L * 1.10), glowMat);
    glow.rotation.x = -PI / 2;
    glow.position.y = 0.032;
    body.add(glow);

    const headPositions = [];
    for (const sx of [-1, 1]) {
      headPositions.push(new V3(sx * p.w(spec.L / 2 - 0.3) * 0.66, p.ys(spec.L / 2 - 0.6) - 0.05, spec.L / 2));
    }

    root.userData = {
      def, spec, dims: { L: spec.L, W: p.w(0) * 2, wheelR: spec.wheelR },
      paint, tailMat, headMats: [perMats.head], accentMat: accent,
      wheels, headPositions, exhausts, glowMat, lower: shell
    };
    return root;
  };

  /* kept for compatibility with older callers */
  VG.wheelGeos = function () { return materials(); };
})();
