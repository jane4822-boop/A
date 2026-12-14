/**
 * ui.js — HUD wiring. Everything textual goes through i18n so a ?lang= switch
 * updates bars, labels, toasts and the title in one pass.
 */
import { t, getLang, setLang, onLang, LANG_LIST, applyStatic } from './i18n.js';
import { LANG_LABEL, GAME_TITLE, CURRENCY_NAME } from './config.js';

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: document.getElementById('hud'),
      title: document.getElementById('title'),
      hint: document.getElementById('title-hint'),
      result: document.getElementById('result'),
      resTitle: document.getElementById('res-title'),
      resTag: document.getElementById('res-tag'),
      resLv: document.getElementById('res-lv'),
      resDrops: document.getElementById('res-drops'),
      resKills: document.getElementById('res-kills'),
      barHp: document.querySelector('#bar-hp > i'),
      barMp: document.querySelector('#bar-mp > i'),
      barExp: document.querySelector('#bar-exp > i'),
      txtHp: document.getElementById('txt-hp'),
      txtMp: document.getElementById('txt-mp'),
      heroLv: document.getElementById('hero-lv'),
      avatarLv: document.getElementById('avatar-lv'),
      heroName: document.getElementById('hero-name'),
      waveNum: document.getElementById('wave-num'),
      enemyNum: document.getElementById('enemy-num'),
      enemyLab: document.getElementById('enemy-lab'),
      dropNum: document.getElementById('drop-num'),
      bossbar: document.getElementById('bossbar'),
      bossName: document.getElementById('boss-name'),
      bossFill: document.getElementById('boss-fill'),
      combo: document.getElementById('combo'),
      comboNum: document.getElementById('combo-num'),
      toast: document.getElementById('toast'),
      flash: document.getElementById('flash'),
      cdWhirl: document.getElementById('cd-whirl'),
      cdWave: document.getElementById('cd-wave'),
      skWhirl: document.getElementById('sk-whirl'),
      skWave: document.getElementById('sk-wave'),
      langs: document.getElementById('langs'),
      langsTitle: document.getElementById('langs-title'),
      btnTime: document.getElementById('btn-time'),
      btnMute: document.getElementById('btn-mute'),
      btnAuto: document.getElementById('btn-auto'),
    };
    this.toastT = 0;
    this.comboT = 0;
    this._buildLangs();
    this._wire();
    onLang(() => this.refreshText());
    this.refreshText();
    this.el.hint.textContent = t(matchMedia('(pointer: coarse)').matches ? 'title.hintTap' : 'title.hintKey');
  }

  _buildLangs() {
    for (const [root, cls] of [[this.el.langs, ''], [this.el.langsTitle, 'big']]) {
      if (!root) continue;
      root.innerHTML = '';
      for (const l of LANG_LIST) {
        const b = document.createElement('button');
        b.textContent = LANG_LABEL[l] || l;
        b.dataset.lang = l;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.game.setLang(l);
          this.game.audio.ui();
        });
        root.appendChild(b);
      }
    }
    this.syncLangButtons();
  }

  syncLangButtons() {
    for (const root of [this.el.langs, this.el.langsTitle]) {
      if (!root) continue;
      for (const b of root.querySelectorAll('button')) {
        b.classList.toggle('on', b.dataset.lang === getLang());
      }
    }
  }

  _wire() {
    document.getElementById('btn-start').addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.start();
    });
    document.getElementById('btn-retry').addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.restart();
    });
    this.el.btnTime.addEventListener('click', (e) => { e.stopPropagation(); this.game.cycleTime(); });
    this.el.btnMute.addEventListener('click', (e) => { e.stopPropagation(); this.game.toggleMute(); });
    this.el.btnAuto.addEventListener('click', (e) => { e.stopPropagation(); this.game.toggleAuto(); });
    for (const b of [this.el.skWhirl, this.el.skWave]) {
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    }
    // start on any key / tap while the title is up (Verify + players alike)
    window.addEventListener('keydown', (e) => {
      if (this.game.phase !== 'title') return;
      if (['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'F5', 'F12'].includes(e.key)) return;
      this.game.start();
    });
    this.el.title.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.langs') || e.target.closest('.start')) return;
      if (this.game.phase === 'title') this.game.start();
    });
  }

  refreshText() {
    applyStatic();
    this.syncLangButtons();
    this.el.hint.textContent = t(matchMedia('(pointer: coarse)').matches ? 'title.hintTap' : 'title.hintKey');
    document.title = GAME_TITLE;
  }

  toast(text, ms = 1700) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    this.toastT = ms / 1000;
  }

  flash(strength = 0.5, ms = 120) {
    const f = this.el.flash;
    f.style.transition = 'none';
    f.style.opacity = String(strength);
    requestAnimationFrame(() => {
      f.style.transition = `opacity ${ms}ms ease-out`;
      f.style.opacity = '0';
    });
  }

  showTitle(show) {
    this.el.title.classList.toggle('hidden', !show);
  }

  showHud(show) {
    this.el.hud.classList.toggle('off', !show);
  }

  showResult(kind, stats) {
    this.el.result.hidden = false;
    this.el.resTag.textContent = 'M1 · ' + (kind === 'victory' ? 'CLEAR' : 'DOWN');
    this.el.resTitle.textContent = t(kind === 'victory' ? 'msg.victory' : 'msg.defeat');
    this.el.resLv.textContent = String(stats.level);
    this.el.resDrops.textContent = String(stats.drops);
    this.el.resKills.textContent = String(stats.kills);
  }

  hideResult() { this.el.result.hidden = true; }

  update(dt, game) {
    const hero = game.hero;
    const hpP = Math.max(0, hero.hp / hero.maxHp) * 100;
    const mpP = Math.max(0, hero.mp / hero.maxMp) * 100;
    const expP = Math.max(0, hero.exp / hero.expNext) * 100;
    this.el.barHp.style.width = hpP + '%';
    this.el.barMp.style.width = mpP + '%';
    this.el.barExp.style.width = expP + '%';
    this.el.txtHp.textContent = `${Math.ceil(hero.hp)} / ${hero.maxHp}`;
    this.el.txtMp.textContent = `${Math.ceil(hero.mp)} / ${hero.maxMp}`;
    this.el.heroLv.textContent = `${t('hud.lv')} ${hero.level}`;
    this.el.avatarLv.textContent = String(hero.level);
    this.el.dropNum.textContent = String(game.drops);
    this.el.waveNum.textContent = `${Math.min(game.waveIndex + 1, game.waveCount)} / ${game.waveCount}`;
    this.el.enemyNum.textContent = String(game.aliveEnemies());
    this.el.enemyLab.textContent = t('hud.enemies');

    // skills
    const w = game.hero.cd.whirl / 4.2;
    const v = game.hero.cd.wave / 5.6;
    this.el.cdWhirl.style.setProperty('--cd', `${Math.min(100, w * 100).toFixed(1)}%`);
    this.el.cdWave.style.setProperty('--cd', `${Math.min(100, v * 100).toFixed(1)}%`);
    this.el.skWhirl.classList.toggle('empty', hero.mp < 26);
    this.el.skWave.classList.toggle('empty', hero.mp < 34);
    this.el.skWhirl.classList.toggle('ready', game.hero.cd.whirl <= 0 && hero.mp >= 26);
    this.el.skWave.classList.toggle('ready', game.hero.cd.wave <= 0 && hero.mp >= 34);

    // boss bar
    const boss = game.boss;
    if (boss && boss.alive && boss.hp > 0) {
      this.el.bossbar.hidden = false;
      this.el.bossFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + '%';
      this.el.bossName.textContent = t('hud.boss') + ' · CLAY COLOSSUS';
    } else {
      this.el.bossbar.hidden = true;
    }

    // combo counter
    const streak = hero.comboStreak;
    if (streak >= 3) {
      this.el.combo.hidden = false;
      this.el.comboNum.textContent = String(streak);
      this.comboT = 0.9;
      const k = 1 + Math.min(0.35, this._comboPop || 0);
      this.el.combo.style.transform = `scale(${k})`;
    } else if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.el.combo.hidden = true;
    }

    // auto toggle badge
    this.el.btnAuto.classList.toggle('on', game.auto);
    this.el.btnAuto.querySelector('span').textContent = game.auto ? t('hud.auto') : t('hud.manual');

    // toast timer
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.el.toast.classList.remove('show');
    }

    // mute icon
    this.el.btnMute.classList.toggle('off', game.audio.muted);
    this.el.btnTime.textContent = { morning: '🌅', day: '☀', sunset: '🌇', night: '☾' }[game.timeName] || '☀';
  }
}
