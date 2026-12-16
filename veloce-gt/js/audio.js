/* VELOCE GT — procedural WebAudio: engine, gear shifts, nitro, tires, impacts */
(function () {
  const VG = window.VG;

  const Audio = {
    ctx: null,
    ready: false,
    muted: false,
    nodes: {},
    noiseBuf: null,
    lastShift: 0,

    init() {
      if (this.ready) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        const ctx = new AC({ latencyHint: 'interactive' });
        this.ctx = ctx;
      } catch (e) { return false; }

      const ctx = this.ctx;
      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      // compressor to keep the mix tight
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 22;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      comp.connect(master);

      // ---- engine ----
      const engGain = ctx.createGain(); engGain.gain.value = 0.0;
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass'; engFilter.frequency.value = 900; engFilter.Q.value = 3.5;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        curve[i] = Math.tanh(x * 2.2);
      }
      shaper.curve = curve;
      engGain.connect(engFilter);
      engFilter.connect(shaper);
      shaper.connect(comp);

      const oscA = ctx.createOscillator(); oscA.type = 'sawtooth';
      const oscB = ctx.createOscillator(); oscB.type = 'square';
      const oscC = ctx.createOscillator(); oscC.type = 'sawtooth';
      const gA = ctx.createGain(); gA.gain.value = 0.5;
      const gB = ctx.createGain(); gB.gain.value = 0.16;
      const gC = ctx.createGain(); gC.gain.value = 0.24;
      oscA.connect(gA); oscB.connect(gB); oscC.connect(gC);
      gA.connect(engGain); gB.connect(engGain); gC.connect(engGain);
      oscA.frequency.value = 60; oscB.frequency.value = 30; oscC.frequency.value = 90;
      oscA.start(); oscB.start(); oscC.start();

      // ---- noise source (shared) ----
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const nd = buf.getChannelData(0);
      for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      const noise = ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const noiseGain = ctx.createGain(); noiseGain.gain.value = 0.0;
      noise.connect(noiseGain); noiseGain.connect(comp);
      noise.start();

      // wind (lowpassed noise)
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass'; windFilter.frequency.value = 400; windFilter.Q.value = 0.7;
      const windGain = ctx.createGain(); windGain.gain.value = 0;
      const wind = ctx.createBufferSource();
      wind.buffer = buf; wind.loop = true;
      wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(comp);
      wind.start();

      // tire squeal: bandpassed noise + resonant tone
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass'; tireFilter.frequency.value = 2100; tireFilter.Q.value = 7;
      const tireGain = ctx.createGain(); tireGain.gain.value = 0;
      const tireNoise = ctx.createBufferSource();
      tireNoise.buffer = buf; tireNoise.loop = true;
      tireNoise.connect(tireFilter); tireFilter.connect(tireGain); tireGain.connect(comp);
      tireNoise.start();

      const squealOsc = ctx.createOscillator();
      squealOsc.type = 'triangle';
      squealOsc.frequency.value = 880;
      const squealGain = ctx.createGain(); squealGain.gain.value = 0;
      squealOsc.connect(squealGain); squealGain.connect(comp);
      squealOsc.start();

      // nitro roar (looping, gated)
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass'; nitroFilter.frequency.value = 700; nitroFilter.Q.value = 1.2;
      const nitroGain = ctx.createGain(); nitroGain.gain.value = 0;
      const nitroNoise = ctx.createBufferSource();
      nitroNoise.buffer = buf; nitroNoise.loop = true;
      nitroNoise.connect(nitroFilter); nitroFilter.connect(nitroGain); nitroGain.connect(comp);
      nitroNoise.start();

      const nitroToneOsc = ctx.createOscillator();
      nitroToneOsc.type = 'sawtooth';
      nitroToneOsc.frequency.value = 220;
      const nitroToneGain = ctx.createGain(); nitroToneGain.gain.value = 0;
      nitroToneOsc.connect(nitroToneGain); nitroToneGain.connect(comp);
      nitroToneOsc.start();

      this.nodes = {
        master, comp, engGain, engFilter, oscA, oscB, oscC,
        noiseGain, windGain, windFilter, tireGain, tireFilter, squealGain, squealOsc,
        nitroGain, nitroFilter, nitroToneOsc, nitroToneGain
      };
      this.ready = true;
      return true;
    },

    resume() {
      if (!this.ready) this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    setMuted(m) {
      this.muted = m;
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      this.nodes.master.gain.setTargetAtTime(m ? 0 : 0.85, t, 0.05);
    },

    /* called every frame with engine + tire + nitro state */
    update(state, dt) {
      if (!this.ready || !state) return;
      const n = this.nodes, ctx = this.ctx, t = ctx.currentTime;
      const on = state.active ? 1 : 0;

      n.master.gain.setTargetAtTime(this.muted ? 0 : 0.85 * on, t, 0.12);
      if (!on) {
        // silence the engine bus while menus / garage are up
        n.engGain.gain.setTargetAtTime(0, t, 0.08);
        n.windGain.gain.setTargetAtTime(0, t, 0.08);
        n.tireGain.gain.setTargetAtTime(0, t, 0.08);
        n.squealGain.gain.setTargetAtTime(0, t, 0.08);
        n.nitroGain.gain.setTargetAtTime(0, t, 0.08);
        n.nitroToneGain.gain.setTargetAtTime(0, t, 0.08);
        return;
      }
      const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

      // --- engine: rpm drives frequency ---
      const rpm = VG.clamp(num(state.rpm, 0.2), 0, 1);   // 0..1
      const gear = num(state.gear, 1);
      const load = VG.clamp(num(state.throttle, 1), 0, 1);
      const base = 34 + rpm * 118 + gear * 4;      // Hz
      n.oscA.frequency.setTargetAtTime(base, t, 0.035);
      n.oscB.frequency.setTargetAtTime(base * 0.5, t, 0.05);
      n.oscC.frequency.setTargetAtTime(base * 1.5 + (state.boost ? 22 : 0), t, 0.06);
      n.engGain.gain.setTargetAtTime(0.1 + load * 0.16 + rpm * 0.1, t, 0.06);
      n.engFilter.frequency.setTargetAtTime(520 + rpm * 2600 + load * 900, t, 0.08);

      // --- wind ---
      n.windGain.gain.setTargetAtTime(VG.clamp(num(state.speedRatio, 0), 0, 1.4) * 0.1, t, 0.15);
      n.windFilter.frequency.setTargetAtTime(260 + VG.clamp(num(state.speedRatio, 0), 0, 1.5) * 1500, t, 0.2);

      // --- tires ---
      const dr = VG.clamp(num(state.drift, 0), 0, 1);
      n.tireGain.gain.setTargetAtTime(dr * 0.18, t, 0.05);
      n.tireFilter.frequency.setTargetAtTime(1500 + dr * 1500, t, 0.08);
      n.squealGain.gain.setTargetAtTime(dr * 0.045, t, 0.06);
      n.squealOsc.frequency.setTargetAtTime(760 + dr * 520, t, 0.1);

      // --- nitro ---
      const ni = VG.clamp(num(state.nitro, 0), 0, 1);
      n.nitroGain.gain.setTargetAtTime(ni * 0.22, t, 0.05);
      n.nitroFilter.frequency.setTargetAtTime(500 + ni * 1800 + (state.perfect ? 700 : 0), t, 0.08);
      n.nitroToneGain.gain.setTargetAtTime(ni * 0.05, t, 0.06);
      n.nitroToneOsc.frequency.setTargetAtTime(160 + ni * 380 + (state.perfect ? 260 : 0), t, 0.1);
    },

    // gear change "thump"
    shift() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const g = ctx.createGain(); g.gain.value = 0;
      const o = ctx.createOscillator(); o.type = 'square';
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      g.gain.setValueAtTime(0.0, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      o.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 0.16);
    },

    _burst(opts) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = opts || {};
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = o.filterType || 'lowpass';
      f.frequency.setValueAtTime(o.f0 || 2400, t);
      f.frequency.exponentialRampToValueAtTime(o.f1 || 220, t + (o.dur || 0.35));
      f.Q.value = o.q || 1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(o.vol || 0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (o.dur || 0.35));
      src.connect(f); f.connect(g); g.connect(this.nodes.comp);
      src.start(t, Math.random());
      src.stop(t + (o.dur || 0.35) + 0.05);

      if (o.thump) {
        const so = ctx.createOscillator(); so.type = 'sine';
        so.frequency.setValueAtTime(o.thumpF || 110, t);
        so.frequency.exponentialRampToValueAtTime(28, t + (o.dur || 0.35));
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(o.thump, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + (o.dur || 0.35));
        so.connect(sg); sg.connect(this.nodes.comp); so.start(t); so.stop(t + (o.dur || 0.35) + 0.05);
      }
    },

    impact(strength) {
      const s = VG.clamp(strength, 0.15, 1.4);
      this._burst({ f0: 1800 * s, f1: 140, dur: 0.22 + s * 0.2, vol: 0.2 * s, filterType: 'lowpass', thump: 0.28 * s, thumpF: 130, q: 0.9 });
    },

    explode() {
      this._burst({ f0: 3200, f1: 90, dur: 1.15, vol: 0.45, filterType: 'lowpass', thump: 0.5, thumpF: 150, q: 0.7 });
      this._burst({ f0: 900, f1: 60, dur: 1.6, vol: 0.18, filterType: 'bandpass', q: 1.4 });
    },

    ramp() {
      this._burst({ f0: 700, f1: 2600, dur: 0.28, vol: 0.16, filterType: 'bandpass', q: 2.2 });
    },

    crate() {
      this._burst({ f0: 1400, f1: 200, dur: 0.3, vol: 0.22, filterType: 'bandpass', thump: 0.14, thumpF: 90, q: 1.6 });
    },

    perfect() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      [880, 1320, 1760].forEach((fr, i) => {
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(fr, t + i * 0.06);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t + i * 0.06);
        g.gain.linearRampToValueAtTime(0.12, t + i * 0.06 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.3);
        o.connect(g); g.connect(this.nodes.comp);
        o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.34);
      });
    },

    /* ---------- v4 item battle sounds ---------- */
    itemPickup() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      [520, 780, 1040, 1560].forEach((fr, i) => {
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(fr, t + i * 0.045);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t + i * 0.045);
        g.gain.linearRampToValueAtTime(0.10, t + i * 0.045 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.22);
        o.connect(g); g.connect(this.nodes.comp);
        o.start(t + i * 0.045); o.stop(t + i * 0.045 + 0.26);
      });
    },

    itemRoll() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      for (let i = 0; i < 6; i++) {
        const o = ctx.createOscillator(); o.type = 'square';
        o.frequency.setValueAtTime(600 + i * 120, t + i * 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.03, t + i * 0.07);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.07);
        o.connect(g); g.connect(this.nodes.comp);
        o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.08);
      }
    },

    rocket() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(320, t);
      o.frequency.exponentialRampToValueAtTime(1700, t + 0.28);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(bp); bp.connect(g); g.connect(this.nodes.comp);
      o.start(t); o.stop(t + 0.46);
      this._burst({ f0: 2200, f1: 300, dur: 0.4, vol: 0.14, filterType: 'lowpass', thump: 0.16, thumpF: 120, q: 1.1 });
    },

    shock() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(90, t);
      o.frequency.exponentialRampToValueAtTime(1400, t + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 0.72);
      this._burst({ f0: 5000, f1: 600, dur: 0.6, vol: 0.16, filterType: 'bandpass', q: 0.9 });
    },

    shield() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(300, t);
      o.frequency.linearRampToValueAtTime(820, t + 0.25);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      o.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 0.47);
    },

    spinOut() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(820, t);
      o.frequency.exponentialRampToValueAtTime(160, t + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 0.62);
      this._burst({ f0: 1200, f1: 180, dur: 0.3, vol: 0.12, filterType: 'bandpass', q: 2.4 });
    },

    drift(stage) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const base = stage >= 3 ? 1180 : stage === 2 ? 900 : 690;
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 1.55, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      o.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 0.26);
    },

    turboItem() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(620, t + 0.4);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      o.connect(lp); lp.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 1.15);
    },

    ui(up) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'square';
      o.frequency.setValueAtTime(up ? 660 : 420, t);
      o.frequency.linearRampToValueAtTime(up ? 990 : 300, t + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(g); g.connect(this.nodes.comp); o.start(t); o.stop(t + 0.14);
    }
  };

  VG.Audio = Audio;
})();
