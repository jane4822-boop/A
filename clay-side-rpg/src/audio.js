/**
 * audio.js — all sound is synthesised with WebAudio; there are no audio files
 * in the build. Three layers per hit (transient, body, tail) to match the
 * visual 6-layer impact budget.
 */
export class AudioKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noise = null;
    this.ready = false;
  }

  /** Must be called from a user gesture (click / key / touch). */
  resume() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 24;
        comp.ratio.value = 3.2;
        comp.attack.value = 0.003;
        comp.release.value = 0.22;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        // 1s of white noise, reused by every impact
        const n = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, n, n);
        const d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ready = true;
    } catch (e) { this.ready = false; }
    return this.ready;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.32;
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  _noise(dur, gain, type = 'bandpass', freq = 1200, q = 1, when = 0) {
    if (!this.ctx || this.muted) return null;
    const t = this.now + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
    return { f, g };
  }

  _tone(freq, dur, gain, type = 'sine', when = 0, endFreq = null) {
    if (!this.ctx || this.muted) return;
    const t = this.now + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  /** 3 layers: transient click, mid body, low thump. */
  hit(power = 1, heavy = false) {
    if (!this.ready) return;
    const g = 0.22 * power;
    this._noise(0.09, g, 'bandpass', 2600, 0.9);
    this._noise(0.16, g * 0.75, 'bandpass', 900, 1.4);
    this._tone(heavy ? 96 : 150, heavy ? 0.22 : 0.13, g * 1.1, 'sine', 0, heavy ? 48 : 70);
    if (heavy) this._tone(58, 0.3, g * 0.8, 'triangle', 0.01, 32);
  }

  slash() {
    if (!this.ready) return;
    const n = this._noise(0.13, 0.13, 'bandpass', 3000, 1.2);
    if (n) {
      n.f.frequency.setValueAtTime(4200, this.now);
      n.f.frequency.exponentialRampToValueAtTime(900, this.now + 0.12);
    }
  }

  dash() {
    if (!this.ready) return;
    const n = this._noise(0.2, 0.09, 'highpass', 1800, 0.7);
    if (n) {
      n.f.frequency.setValueAtTime(2400, this.now);
      n.f.frequency.exponentialRampToValueAtTime(600, this.now + 0.18);
    }
  }

  jump() { if (this.ready) this._tone(360, 0.12, 0.05, 'sine', 0, 620); }

  whirl() {
    if (!this.ready) return;
    for (let i = 0; i < 3; i++) {
      const n = this._noise(0.26, 0.075, 'bandpass', 700 + i * 900, 1.8, i * 0.03);
      if (n) {
        n.f.frequency.setValueAtTime(500 + i * 400, this.now);
        n.f.frequency.linearRampToValueAtTime(2200 + i * 500, this.now + 0.24);
      }
    }
    this._tone(220, 0.32, 0.05, 'triangle', 0, 440);
  }

  shock() {
    if (!this.ready) return;
    this._tone(160, 0.42, 0.16, 'sine', 0, 40);
    this._noise(0.34, 0.16, 'lowpass', 700, 0.8);
    this._tone(70, 0.5, 0.12, 'triangle', 0.01, 30);
  }

  hurt() {
    if (!this.ready) return;
    this._tone(300, 0.16, 0.1, 'sawtooth', 0, 120);
    this._noise(0.12, 0.12, 'bandpass', 700, 1.1);
  }

  monsterDie() {
    if (!this.ready) return;
    this._tone(320, 0.24, 0.07, 'triangle', 0, 90);
    this._noise(0.12, 0.1, 'lowpass', 1200, 0.8, 0.02);
  }

  levelUp() {
    if (!this.ready) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._tone(f, 0.28, 0.08, 'triangle', i * 0.07));
  }

  bossSlam() {
    if (!this.ready) return;
    this._tone(90, 0.55, 0.22, 'sine', 0, 34);
    this._noise(0.4, 0.18, 'lowpass', 500, 0.7);
  }

  ui() { if (this.ready) this._tone(880, 0.06, 0.05, 'square', 0, 1180); }

  /** 동전/구매 확인음 (상점·즉시구매) */
  buy() {
    if (!this.ready) return;
    this._tone(1046.5, 0.07, 0.05, 'triangle', 0, 1318.5);
    this._tone(1568, 0.09, 0.04, 'triangle', 0.06, 1568);
  }

  victory() {
    if (!this.ready) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this._tone(f, 0.42, 0.085, 'triangle', i * 0.11));
  }

  defeat() {
    if (!this.ready) return;
    [392, 329.63, 261.63, 196].forEach((f, i) => this._tone(f, 0.4, 0.09, 'triangle', i * 0.15));
  }
}
