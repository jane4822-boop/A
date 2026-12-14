/* ASHFALL — procedural WebAudio sound engine (no audio files). */
(function (window) {
  'use strict';

  var Audio = {
    ctx: null,
    master: null,
    comp: null,
    noiseBuf: null,
    enabled: true,
    ready: false,
    ambienceGain: null,
    _lastStep: 0,

    init: function () {
      if (this.ready) return true;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        this.ctx = new AC();
      } catch (e) { return false; }
      var ctx = this.ctx;
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 9;
      this.comp.attack.value = 0.004;
      this.comp.release.value = 0.22;

      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? 0.85 : 0.0001;
      this.master.connect(this.comp);
      this.comp.connect(ctx.destination);

      // shared noise buffer
      var len = Math.floor(ctx.sampleRate * 1.2);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - Math.abs(i / len) * 0.25);
      }
      this.noiseBuf = buf;
      this.ready = true;
      this.startAmbience();
      return true;
    },

    resume: function () {
      if (!this.ctx) this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    setEnabled: function (on) {
      this.enabled = !!on;
      if (this.master) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(on ? 0.85 : 0.0001, this.ctx.currentTime, 0.05);
      }
    },

    _now: function () { return this.ctx ? this.ctx.currentTime : 0; },

    _noise: function (dur, gainValue, filterType, freq, q, pan) {
      if (!this.ready || !this.enabled) return null;
      var ctx = this.ctx, t = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = 1;
      var flt = ctx.createBiquadFilter();
      flt.type = filterType || 'bandpass';
      flt.frequency.value = freq || 900;
      flt.Q.value = q || 0.8;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue || 0.4), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      var p = null;
      if (pan !== undefined && ctx.createStereoPanner) {
        p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
      }
      src.connect(flt); flt.connect(g);
      if (p) { g.connect(p); p.connect(this.master); } else { g.connect(this.master); }
      src.start(t);
      src.stop(t + dur + 0.05);
      return { src: src, gain: g, filter: flt };
    },

    _tone: function (type, f0, f1, dur, gainValue, pan) {
      if (!this.ready || !this.enabled) return;
      var ctx = this.ctx, t = ctx.currentTime;
      var o = ctx.createOscillator();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur * 0.9);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue || 0.15), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      var p = null;
      if (pan !== undefined && ctx.createStereoPanner) {
        p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      }
      o.connect(g);
      if (p) { g.connect(p); p.connect(this.master); } else { g.connect(this.master); }
      o.start(t); o.stop(t + dur + 0.02);
    },

    rifle: function (pan) {
      this._noise(0.10, 0.5, 'bandpass', 1700, 0.7, pan);
      this._noise(0.20, 0.22, 'lowpass', 420, 0.6, pan);
      this._tone('square', 180, 60, 0.09, 0.16, pan);
    },
    shotgun: function (pan) {
      this._noise(0.22, 0.7, 'lowpass', 1300, 0.5, pan);
      this._noise(0.40, 0.30, 'lowpass', 320, 0.6, pan);
      this._tone('triangle', 130, 44, 0.22, 0.3, pan);
    },
    rocketLaunch: function (pan) {
      this._noise(0.45, 0.55, 'lowpass', 900, 0.4, pan);
      this._tone('sawtooth', 240, 70, 0.35, 0.22, pan);
    },
    explosion: function (scale, pan) {
      scale = scale || 1;
      this._noise(0.65 * scale, 0.9, 'lowpass', 520, 0.4, pan);
      this._noise(0.5 * scale, 0.55, 'bandpass', 1800, 0.5, pan);
      this._tone('sine', 110 * (1 / scale), 26, 0.7 * scale, 0.5, pan);
      var ctx = this.ctx;
      if (!this.ready || !this.enabled) return;
      // rumble tail
      var t = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 180;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 1.4 * scale);
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + 1.5 * scale);
    },
    impact: function (pan) { this._noise(0.05, 0.18, 'highpass', 2600, 1.2, pan); },
    hitmarker: function (head) {
      this._tone('square', head ? 2100 : 1500, head ? 1200 : 900, 0.05, head ? 0.14 : 0.09);
    },
    flesh: function (pan) { this._noise(0.09, 0.28, 'lowpass', 700, 1.4, pan); },
    growl: function (pan, pitch) {
      pitch = pitch || 1;
      this._tone('sawtooth', 92 * pitch, 58 * pitch, 0.55, 0.05, pan);
      this._noise(0.5, 0.05, 'bandpass', 320 * pitch, 2.5, pan);
    },
    screech: function (pan) {
      this._tone('square', 620, 240, 0.4, 0.07, pan);
      this._noise(0.35, 0.12, 'highpass', 1700, 1.5, pan);
    },
    reload: function () {
      this._noise(0.06, 0.18, 'bandpass', 1300, 2.0);
      var self = this;
      if (!this.ready) return;
      setTimeout(function () { self._noise(0.05, 0.22, 'bandpass', 800, 2.2); }, 190);
      setTimeout(function () { self._noise(0.07, 0.26, 'bandpass', 1900, 1.8); }, 430);
    },
    empty: function () { this._noise(0.03, 0.16, 'highpass', 3200, 3.0); },
    hurt: function () {
      this._tone('sawtooth', 240, 90, 0.3, 0.12);
      this._noise(0.3, 0.2, 'lowpass', 380, 0.9);
    },
    step: function (sprint) {
      var t = this._now();
      if (t - this._lastStep < 0.18) return;
      this._lastStep = t;
      this._noise(0.07, sprint ? 0.13 : 0.07, 'lowpass', sprint ? 260 : 200, 0.9);
    },
    pickup: function () { this._tone('sine', 620, 1180, 0.18, 0.1); },
    waveHorn: function (final) {
      this._tone('sawtooth', final ? 74 : 96, final ? 58 : 82, 1.25, 0.16);
      this._tone('sine', final ? 148 : 192, final ? 116 : 164, 1.4, 0.10);
      this._noise(1.2, 0.06, 'bandpass', 260, 1.2);
    },
    ui: function (up) { this._tone('sine', up ? 880 : 560, up ? 1320 : 420, 0.09, 0.07); },
    click: function () { this._noise(0.035, 0.2, 'highpass', 2400, 2.0); },

    startAmbience: function () {
      if (!this.ready) return;
      var ctx = this.ctx, t = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass'; flt.frequency.value = 320; flt.Q.value = 0.6;
      var g = ctx.createGain();
      g.gain.value = 0.045;
      var lfo = ctx.createOscillator();
      lfo.type = 'sine'; lfo.frequency.value = 0.09;
      var lfoGain = ctx.createGain(); lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain); lfoGain.connect(g.gain);
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(t); lfo.start(t);
      this.ambienceGain = g;

      // low drone
      var o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = 41;
      var og = ctx.createGain(); og.gain.value = 0.055;
      o.connect(og); og.connect(this.master);
      o.start(t);

      var self = this;
      this._rumbleTimer = setInterval(function () {
        if (!self.enabled || !self.ready) return;
        if (Math.random() < 0.45) {
          var p = Math.random() * 2 - 1;
          self._noise(1.6 + Math.random(), 0.05, 'lowpass', 120 + Math.random() * 90, 0.8, p);
        }
      }, 7000);
    }
  };

  window.Sound = Audio;
})(window);
