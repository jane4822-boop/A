/* ASHFALL — HUD bindings, mobile buttons, toasts, kill feed, hit feedback. */
(function (window) {
  'use strict';

  var HUD = {
    game: null,
    el: {},
    _toastTimer: 0,
    _kfItems: [],
    _hitTimer: null,
    _lastAmmo: null,
    _fpsAccum: 0,
    _fpsFrames: 0,
    _best: { score: 0, wave: 0 },

    init: function (game) {
      this.game = game;
      var $ = function (id) { return document.getElementById(id); };
      this.el = {
        hud: $('hud'),
        healthFill: $('health-fill'),
        healthValue: $('health-value'),
        healthPanel: document.querySelector('.health-panel'),
        statusText: $('status-text'),
        waveNum: $('wave-num'),
        waveRemain: $('wave-remain'),
        waveFill: $('wave-fill'),
        score: $('score-value'),
        kills: $('kills-value'),
        crosshair: $('crosshair'),
        hitmarker: $('hitmarker'),
        zoomMeter: $('zoom-meter'),
        weaponName: $('weapon-name'),
        ammoMag: $('ammo-mag'),
        ammoReserve: $('ammo-reserve'),
        reloadBar: $('reload-bar'),
        reloadFill: document.querySelector('#reload-bar i'),
        slots: document.querySelectorAll('.weapon-slots .slot'),
        killfeed: $('killfeed'),
        toast: $('toast'),
        toastMain: document.querySelector('.toast .toast-main'),
        toastSub: document.querySelector('.toast .toast-sub'),
        intermission: $('intermission'),
        intLabel: document.querySelector('.int-label'),
        intTimer: document.querySelector('.int-timer'),
        damageOverlay: $('damage-overlay'),
        dmgLayer: $('dmg-layer'),
        fps: $('fps'),
        menu: $('menu'),
        loader: $('loader'),
        pause: $('pause'),
        gameover: $('gameover'),
        stickBase: $('stick-base'),
        stickKnob: $('stick-knob'),
        btnFire: $('btn-fire'),
        btnAim: $('btn-aim'),
        btnReload: $('btn-reload'),
        btnSwap: $('btn-swap'),
        btnNade: $('btn-nade'),
        langLabel: $('lang-label'),
        soundLabel: $('sound-label')
      };

      var self = this;
      try {
        this._best.score = parseInt(localStorage.getItem('ashfall.best.score') || '0', 10) || 0;
        this._best.wave = parseInt(localStorage.getItem('ashfall.best.wave') || '0', 10) || 0;
      } catch (e) { /* ignore */ }

      // ---- ui bindings ----
      var on = function (id, fn) {
        var node = document.getElementById(id);
        if (!node) return;
        node.addEventListener('click', function (ev) { ev.stopPropagation(); Sound.resume(); Sound.ui(); fn(ev); });
      };
      on('btn-pause', function () { game.togglePause(); });
      on('btn-start', function () { game.start(); });
      on('btn-resume', function () { game.resume(); });
      on('btn-quit', function () { game.toMenu(); });
      on('btn-again', function () { game.start(); });
      on('btn-menu', function () { game.toMenu(); });
      on('btn-lang', function () { self.cycleLang(); });
      on('btn-sound', function () { self.toggleSound(); });
      on('btn-quality', function () { self.toggleQuality(); });

      var sens = document.getElementById('sens-range');
      if (sens) {
        var savedSens = parseFloat(localStorage.getItem('ashfall.sens') || '1');
        sens.value = String(savedSens || 1);
        if (window.Player) Player.setSensitivity(parseFloat(sens.value));
        sens.addEventListener('input', function () {
          var v = parseFloat(sens.value);
          if (window.Player) Player.setSensitivity(v);
          try { localStorage.setItem('ashfall.sens', String(v)); } catch (e) { /* ignore */ }
        });
      }

      // mobile fire: press to shoot, drag to look at the same time
      if (this.el.btnFire) {
        var fireDrag = null;
        this.el.btnFire.addEventListener('pointerdown', function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          Sound.resume();
          Player.touch.firing = true;
          if (window.Game) Game.onPrimaryDown();
          fireDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
          try { self.el.btnFire.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        });
        this.el.btnFire.addEventListener('pointermove', function (ev) {
          if (!fireDrag || fireDrag.id !== ev.pointerId) return;
          var dx = ev.clientX - fireDrag.x, dy = ev.clientY - fireDrag.y;
          fireDrag.x = ev.clientX; fireDrag.y = ev.clientY;
          Player.lookExternal(dx, dy);
        });
        var endFire = function (ev) {
          if (fireDrag && fireDrag.id === ev.pointerId) fireDrag = null;
          Player.touch.firing = false;
          if (window.Game) Game.onPrimaryUp();
        };
        this.el.btnFire.addEventListener('pointerup', endFire);
        this.el.btnFire.addEventListener('pointercancel', endFire);
        this.el.btnFire.addEventListener('lostpointercapture', endFire);
      }
      var bindTap = function (el, fn) {
        if (!el) return;
        el.addEventListener('pointerdown', function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          Sound.resume(); Sound.ui(); fn(ev);
        });
      };
      bindTap(this.el.btnAim, function () { Player.zoomTarget = Player.zoomTarget > 0.5 ? 0 : 1; self.pulseZoom(Player.zoomTarget); });
      bindTap(this.el.btnReload, function () { Game.requestReload(); });
      bindTap(this.el.btnSwap, function () { Game.cycleWeapon(); });
      bindTap(this.el.btnNade, function () { Game.throwGrenade(); });

      this.applyLang();
      this.updateBest();
      return this;
    },

    applyLang: function () {
      I18N.apply();
      if (this.el.langLabel) this.el.langLabel.textContent = I18N.t('lang');
      if (this.el.soundLabel) this.el.soundLabel.textContent = Sound.enabled ? 'ON' : 'OFF';
      if (this.el.weaponName) this.el.weaponName.textContent = I18N.t(Weapons.defs[Weapons.current].nameKey);
      var list = document.getElementById('manual-list');
      if (list) {
        var items = I18N.t('howto');
        list.innerHTML = '';
        if (Array.isArray(items)) {
          items.forEach(function (txt) {
            var li = document.createElement('li');
            li.innerHTML = txt;
            list.appendChild(li);
          });
        }
      }
      var crumb = document.getElementById('menu-crumb');
      if (crumb) crumb.textContent = I18N.GAME_SUBTITLE;
      var title = document.getElementById('menu-title');
      if (title) title.textContent = I18N.GAME_TITLE;
      var lt = document.getElementById('loader-title');
      if (lt) lt.textContent = I18N.GAME_TITLE;
      var tag = document.getElementById('menu-tagline');
      if (tag) tag.textContent = I18N.GAME_TAGLINE;
      document.title = I18N.GAME_TITLE + ' — ' + I18N.GAME_SUBTITLE;
    },

    cycleLang: function () {
      var langs = I18N.LANGS;
      var i = langs.indexOf(I18N.lang);
      var next = langs[(i + 1) % langs.length];
      I18N.setLang(next);
      this.applyLang();
      Sound.ui();
      if (this.game) this.game.refreshStaticTexts();
    },

    toggleSound: function () {
      Sound.resume();
      Sound.setEnabled(!Sound.enabled);
      if (this.el.soundLabel) this.el.soundLabel.textContent = Sound.enabled ? 'ON' : 'OFF';
    },

    toggleQuality: function () {
      if (!this.game) return;
      var q = this.game.quality === 'high' ? 'low' : 'high';
      this.game.setQuality(q);
      var btn = document.getElementById('btn-quality');
      if (btn) btn.textContent = q === 'high' ? I18N.t('qualityHigh') : I18N.t('qualityLow');
    },

    updateBest: function () {
      var b1 = document.getElementById('menu-best');
      var b2 = document.getElementById('menu-bestwave');
      if (b1) b1.textContent = String(this._best.score);
      if (b2) b2.textContent = String(this._best.wave);
    },

    saveBest: function (score, wave) {
      if (score > this._best.score) {
        this._best.score = score;
        try { localStorage.setItem('ashfall.best.score', String(score)); } catch (e) { /* ignore */ }
      }
      if (wave > this._best.wave) {
        this._best.wave = wave;
        try { localStorage.setItem('ashfall.best.wave', String(wave)); } catch (e) { /* ignore */ }
      }
      this.updateBest();
    },

    show: function (yes) {
      if (!this.el.hud) return;
      this.el.hud.style.display = yes ? '' : 'none';
    },

    setHealth: function (pct, value, low) {
      if (this.el.healthFill) this.el.healthFill.style.width = Math.max(0, Math.min(1, pct)) * 100 + '%';
      if (this.el.healthValue) this.el.healthValue.textContent = String(Math.max(0, Math.round(value)));
      if (this.el.healthPanel) this.el.healthPanel.classList.toggle('health-low', !!low);
    },

    setStatus: function (text) {
      if (this.el.statusText && this.el.statusText.textContent !== text) this.el.statusText.textContent = text;
    },

    setWave: function (n, remaining, total) {
      if (this.el.waveNum) this.el.waveNum.textContent = String(n);
      if (this.el.waveRemain) this.el.waveRemain.textContent = String(remaining);
      if (this.el.waveFill) {
        var pct = total > 0 ? (total - remaining) / total : 0;
        this.el.waveFill.style.width = Math.max(0, Math.min(1, pct)) * 100 + '%';
      }
    },

    setScore: function (score, kills) {
      if (this.el.score) this.el.score.textContent = String(score);
      if (this.el.kills) this.el.kills.textContent = String(kills);
    },

    setWeapon: function (state) {
      if (this.el.weaponName) this.el.weaponName.textContent = state.name;
      if (this.el.ammoMag) {
        this.el.ammoMag.textContent = String(state.mag);
        this.el.ammoMag.classList.toggle('low', state.low);
        this.el.ammoMag.classList.toggle('empty', state.empty);
      }
      if (this.el.ammoReserve) this.el.ammoReserve.textContent = String(state.reserve);
      if (this.el.reloadBar) {
        this.el.reloadBar.classList.toggle('show', state.reloading);
        if (this.el.reloadFill) this.el.reloadFill.style.width = (state.reloadPct * 100) + '%';
      }
      if (this.el.slots) {
        for (var i = 0; i < this.el.slots.length; i++) {
          var s = this.el.slots[i];
          s.classList.toggle('active', s.getAttribute('data-w') === state.weapon);
        }
      }
      this._weaponStatus = state.reloading ? I18N.t('reloading') : (state.empty ? I18N.t('empty') : (state.low ? I18N.t('lowAmmo') : ''));
    },

    crosshairSpread: function (amount) {
      if (!this.el.crosshair) return;
      var a = Math.min(14, 6 + amount * 10);
      var t = this.el.crosshair.querySelector('.ch-t');
      var b = this.el.crosshair.querySelector('.ch-b');
      var l = this.el.crosshair.querySelector('.ch-l');
      var r = this.el.crosshair.querySelector('.ch-r');
      if (t) t.style.transform = 'translateY(' + (-a) + 'px)';
      if (b) b.style.transform = 'translateY(' + a + 'px)';
      if (l) l.style.transform = 'translateX(' + (-a) + 'px)';
      if (r) r.style.transform = 'translateX(' + a + 'px)';
      var zoomed = Player.zoom > 0.4;
      this.el.crosshair.classList.toggle('zoomed', zoomed);
      if (zoomed) {
        var s = 0.25 + Player.zoom * 0.65;
        this.el.crosshair.style.transform = 'translate(-50%,-50%) scale(' + (1 - s * 0.35) + ')';
      } else {
        this.el.crosshair.style.transform = 'translate(-50%,-50%)';
      }
    },

    pulseZoom: function (level) {
      if (!this.el.zoomMeter) return;
      this.el.zoomMeter.classList.add('show');
      var bars = this.el.zoomMeter.querySelectorAll('i');
      for (var i = 0; i < bars.length; i++) bars[i].classList.toggle('on', i < Math.ceil(level * 3));
      clearTimeout(this._zoomTimer);
      var self = this;
      this._zoomTimer = setTimeout(function () {
        if (self.el.zoomMeter) self.el.zoomMeter.classList.remove('show');
      }, 1200);
    },

    hitmarker: function (crit, kill, worldPos, damage, head) {
      var hm = this.el.hitmarker;
      if (hm) {
        hm.classList.remove('show', 'crit', 'kill');
        void hm.offsetWidth;
        hm.classList.add('show');
        if (kill) hm.classList.add('kill');
        else if (crit) hm.classList.add('crit');
      }
      if (worldPos && window.Game && Game.renderer) {
        var p = FX.screenOf(worldPos, Game.camera, Game.renderer);
        if (p.visible) FX.damageNumber({ x: p.x, y: p.y }, Math.round(damage), !!head);
      }
    },

    kill: function (text, head) {
      if (!this.el.killfeed) return;
      var div = document.createElement('div');
      div.className = 'kf' + (head ? ' head' : '');
      div.innerHTML = text;
      this.el.killfeed.appendChild(div);
      while (this.el.killfeed.children.length > 5) this.el.killfeed.removeChild(this.el.killfeed.firstChild);
      setTimeout(function () {
        if (div.parentNode) div.parentNode.removeChild(div);
      }, 3400);
    },

    toast: function (main, sub, cls, duration) {
      var el = this.el.toast;
      if (!el) return;
      this.el.toastMain.textContent = main;
      this.el.toastSub.textContent = sub || '';
      el.className = 'toast show' + (cls ? ' ' + cls : '');
      clearTimeout(this._toastTimer);
      var self = this;
      this._toastTimer = setTimeout(function () {
        el.className = 'toast' + (cls ? ' ' + cls : '');
        void self;
      }, duration || 2400);
    },

    intermission: function (show, seconds) {
      if (!this.el.intermission) return;
      this.el.intermission.classList.toggle('show', !!show);
      if (show) {
        if (this.el.intLabel) this.el.intLabel.textContent = I18N.t('intermission');
        if (this.el.intTimer) this.el.intTimer.textContent = I18N.t('nextWave', { s: Math.ceil(seconds) });
      }
    },

    damageFlash: function (amount) {
      if (!this.el.damageOverlay) return;
      var o = Math.min(0.85, 0.25 + amount * 0.03);
      this.el.damageOverlay.style.opacity = String(o);
      clearTimeout(this._dmgTimer);
      var self = this;
      this._dmgTimer = setTimeout(function () {
        self.el.damageOverlay.style.opacity = '0';
      }, 130);
    },

    lowHealth: function (on) {
      if (!this.el.damageOverlay) return;
      if (on) this.el.damageOverlay.style.opacity = '0.28';
      else if (!this._dmgTimer) this.el.damageOverlay.style.opacity = '0';
    },

    moveStick: function (dx, dy) {
      if (!this.el.stickKnob) return;
      this.el.stickKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      if (this.el.stickBase) this.el.stickBase.style.opacity = (dx || dy) ? '0.85' : '0.5';
    },

    update: function (dt, game) {
      var p = window.Player;
      this.setHealth(p.healthPct(), p.health, p.healthPct() < 0.3);
      this.setStatus(this._weaponStatus || (p.zoom > 0.3 ? I18N.t('hintAim') : ''));
      var ws = Weapons.stateForHud();
      this.setWeapon(ws);
      this.setScore(game.score, game.kills);
      this.setWave(game.wave, game.zombies.countAlive() + game.pendingSpawns, game.waveTotal);
      this.crosshairSpread(Math.min(1, Math.abs(p.vel.x) + Math.abs(p.vel.z)) * 0.12 + (Weapons.cooldown > 0 ? 0.35 : 0.08));
      this.lowHealth(p.healthPct() < 0.3 && p.alive);

      this._fpsAccum += dt;
      this._fpsFrames++;
      if (this._fpsAccum >= 0.5) {
        var fps = Math.round(this._fpsFrames / this._fpsAccum);
        if (this.el.fps) this.el.fps.textContent = fps + ' FPS';
        this._fpsAccum = 0; this._fpsFrames = 0;
      }
    },

    setQualityLabel: function (q) {
      var btn = document.getElementById('btn-quality');
      if (btn) btn.textContent = q === 'high' ? I18N.t('qualityHigh') : I18N.t('qualityLow');
    }
  };

  window.HUD = HUD;
})(window);
