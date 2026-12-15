/**
 * ui.js — HUD wiring (M2). Everything textual goes through i18n so a ?lang=
 * switch updates bars, labels, toasts, skill names and panels in one pass.
 * Also owns the NPC world labels and the touch quick bar.
 */
import * as THREE from 'three';
import { t, getLang, onLang, LANG_LIST, applyStatic } from './i18n.js';
import { LANG_LABEL, GAME_TITLE, JOBS, TUNE, getViewportSize } from './config.js';

const SKILL_KEYS = ['K', 'L', ';', "'"];

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: document.getElementById('hud'),
      title: document.getElementById('title'),
      hint: document.getElementById('title-hint'),
      result: document.getElementById('result'),
      resTag: document.getElementById('res-tag'),
      resTitle: document.getElementById('res-title'),
      resLv: document.getElementById('res-lv'),
      resDrops: document.getElementById('res-drops'),
      resShells: document.getElementById('res-shells'),
      barHp: document.querySelector('#bar-hp > i'),
      barMp: document.querySelector('#bar-mp > i'),
      barExp: document.querySelector('#bar-exp > i'),
      txtHp: document.getElementById('txt-hp'),
      txtMp: document.getElementById('txt-mp'),
      heroLv: document.getElementById('hero-lv'),
      heroJob: document.getElementById('hero-job'),
      avatarLv: document.getElementById('avatar-lv'),
      heroName: document.getElementById('hero-name'),
      regionName: document.getElementById('region-name'),
      regionBand: document.getElementById('region-band'),
      dropNum: document.getElementById('drop-num'),
      shellNum: document.getElementById('shell-num'),
      bossbar: document.getElementById('bossbar'),
      bossName: document.getElementById('boss-name'),
      bossFill: document.getElementById('boss-fill'),
      combo: document.getElementById('combo'),
      comboNum: document.getElementById('combo-num'),
      toast: document.getElementById('toast'),
      flash: document.getElementById('flash'),
      prompt: document.getElementById('prompt'),
      skills: document.getElementById('skills'),
      mobileSkills: document.getElementById('mobile-skills'),
      langs: document.getElementById('langs'),
      langsTitle: document.getElementById('langs-title'),
      btnTime: document.getElementById('btn-time'),
      btnMute: document.getElementById('btn-mute'),
      btnCash: document.getElementById('btn-cash'),
      btnAuto: document.getElementById('btn-auto'),
      quickbar: document.getElementById('quickbar'),
      qHp: document.getElementById('q-hp'),
      qMp: document.getElementById('q-mp'),
      qScroll: document.getElementById('q-scroll'),
      labels: document.getElementById('npc-labels'),
      slide: document.getElementById('slide'),
    };
    this.toastT = 0;
    this.comboT = 0;
    this.labelEls = [];
    this._skillSig = '';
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
      for (const b of root.querySelectorAll('button')) b.classList.toggle('on', b.dataset.lang === getLang());
    }
  }

  _wire() {
    document.getElementById('btn-start').addEventListener('click', (e) => { e.stopPropagation(); this.game.start(); });
    document.getElementById('btn-retry').addEventListener('click', (e) => { e.stopPropagation(); this.game.resumeInTown(); });
    this.el.btnTime.addEventListener('click', (e) => { e.stopPropagation(); this.game.cycleTime(); });
    this.el.btnMute.addEventListener('click', (e) => { e.stopPropagation(); this.game.toggleMute(); });
    this.el.btnCash.addEventListener('click', (e) => { e.stopPropagation(); this.game.openPanel('cash'); });
    this.el.btnAuto.addEventListener('click', (e) => { e.stopPropagation(); this.game.toggleAuto(); });
    for (const b of this.el.quickbar.querySelectorAll('[data-quick]')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const q = b.getAttribute('data-quick');
        this.game.quickAction(q);
      });
    }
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

  /* ───────────────────────── region hookup ───────────────────────── */
  setRegion(region) {
    this.el.regionName.textContent = this.game.regionName();
    this.el.regionBand.textContent = region.band ? `Lv ${region.band[0]}–${region.band[1]}` : '';
    this._buildLabels(region);
  }

  _buildLabels(region) {
    this.el.labels.innerHTML = '';
    this.labelEls = [];
    const npcs = region.npcs || [];
    for (const n of npcs) {
      const d = document.createElement('button');
      d.className = 'npc-label';
      d.dataset.npc = n.id;
      d.innerHTML = `<span class="ico">${n.ico}</span><span class="nm" data-npc-name>${t(n.labelKey)}</span>`;
      d.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.game.interactWith(n);
      });
      this.el.labels.appendChild(d);
      this.labelEls.push({ el: d, npc: n });
    }
    // portal labels
    for (const p of region.portals || []) {
      const d = document.createElement('button');
      d.className = 'npc-label portal';
      d.dataset.portal = p.id;
      d.innerHTML = `<span class="ico">🌀</span><span class="nm">${t(p.labelKey)}</span>`;
      d.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.game.usePortal(p);
      });
      this.el.labels.appendChild(d);
      this.labelEls.push({ el: d, portal: p, x: p.x, y: 3.9, z: -2.4 });
    }
  }

  refreshLabels() {
    for (const it of this.labelEls) {
      const nm = it.el.querySelector('[data-npc-name]');
      if (nm && it.npc) nm.textContent = t(it.npc.labelKey);
    }
  }

  /* ───────────────────────── skill slots ───────────────────────── */
  refreshSkills(hero) {
    const list = hero.skills;
    const sig = list.map((s) => s.id).join(',');
    if (sig !== this._skillSig) {
      this._skillSig = sig;
      const build = (withKey) => list.map((sk, i) => `
        <div class="skill" data-skill="${i}" data-act="skill${i + 1}" id="sk-${i}">
          <div class="cd" id="cd-${i}"></div>
          ${withKey ? `<span class="k">${SKILL_KEYS[i]}</span>` : ''}
          <span class="glyph g${i % 4}"></span>
          <span class="nm">${t(`skill.${sk.id}`)}</span>
          <span class="cost">${sk.mp}</span>
        </div>`).join('');
      this.el.skills.innerHTML = build(true);
      this.el.mobileSkills.innerHTML = build(false);
      this.el.skills.querySelectorAll('.skill').forEach((el, i) => {
        el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.game.castSkill(i); });
      });
    }
  }

  /* ───────────────────────── generic ───────────────────────── */
  refreshText() {
    applyStatic();
    this.syncLangButtons();
    this.el.hint.textContent = t(matchMedia('(pointer: coarse)').matches ? 'title.hintTap' : 'title.hintKey');
    document.title = GAME_TITLE;
    this.refreshLabels();
    this._skillSig = '';
    if (this.game.hero) this.refreshSkills(this.game.hero);
    if (this.game.region) this.el.regionName.textContent = this.game.regionName();
    if (this.game.panels) this.game.panels.render();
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

  showTitle(show) { this.el.title.classList.toggle('hidden', !show); }
  showHud(show) { this.el.hud.classList.toggle('off', !show); }

  showResult(kind, stats) {
    this.el.result.hidden = false;
    this.el.resTag.textContent = 'M2 · ' + (kind === 'victory' ? 'BOSS' : 'DOWN');
    this.el.resTitle.textContent = t(kind === 'victory' ? 'msg.victory' : 'msg.defeat');
    this.el.resLv.textContent = String(stats.level);
    this.el.resDrops.textContent = String(stats.drops);
    this.el.resShells.textContent = String(stats.shells);
  }

  hideResult() { this.el.result.hidden = true; }

  /** 0.8s 배경 슬라이드 (클레이 택시 탑승 연출) */
  slide(ms = 800) {
    const s = this.el.slide;
    s.classList.add('on');
    setTimeout(() => s.classList.remove('on'), ms);
  }

  update(dt, game) {
    const hero = game.hero;
    const p = game.profile;
    const hpP = Math.max(0, hero.hp / hero.maxHp) * 100;
    const mpP = Math.max(0, hero.mp / hero.maxMp) * 100;
    const expP = Math.max(0, p.exp / p.expNext) * 100;
    this.el.barHp.style.width = hpP + '%';
    this.el.barMp.style.width = mpP + '%';
    this.el.barExp.style.width = expP + '%';
    this.el.txtHp.textContent = `${Math.ceil(hero.hp)} / ${hero.maxHp}`;
    this.el.txtMp.textContent = `${Math.ceil(hero.mp)} / ${hero.maxMp}`;
    this.el.heroLv.textContent = `${t('hud.lv')} ${p.level}`;
    this.el.avatarLv.textContent = String(p.level);
    this.el.heroJob.textContent = `${t(JOBS[p.job].nameKey)} ${t('jobs.rankShort', { r: p.rank })}`;
    this.el.dropNum.textContent = String(p.drops);
    this.el.shellNum.textContent = String(p.shells);
    this.el.regionName.textContent = game.regionName();

    // quick bar counts
    const hp = p.count('hp1') + p.count('hp2') + p.count('hp3') + p.count('hp4');
    const mp = p.count('mp1') + p.count('mp2');
    this.el.qHp.textContent = String(hp);
    this.el.qMp.textContent = String(mp);
    this.el.qScroll.textContent = String(p.count('scroll'));

    // skills
    const list = hero.skills;
    for (let i = 0; i < list.length; i++) {
      const sk = list[i];
      const rem = hero.cdMap[sk.id] || 0;
      const pct = Math.min(100, (rem / sk.cd) * 100);
      for (const root of [this.el.skills, this.el.mobileSkills]) {
        const el = root.querySelector(`#sk-${i}`);
        if (!el) continue;
        const cd = el.querySelector('.cd');
        if (cd) cd.style.setProperty('--cd', `${pct.toFixed(1)}%`);
        el.classList.toggle('empty', hero.mp < sk.mp);
        el.classList.toggle('ready', rem <= 0 && hero.mp >= sk.mp);
      }
    }

    // boss bar
    const boss = game.boss;
    if (boss && boss.alive && boss.hp > 0) {
      this.el.bossbar.hidden = false;
      this.el.bossFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + '%';
      this.el.bossName.textContent = `${t('hud.boss')} · ${t(game.region.nameKey)} Lv${boss.level}`;
    } else {
      this.el.bossbar.hidden = true;
    }

    // combo
    const streak = hero.comboStreak;
    if (streak >= 3) {
      this.el.combo.hidden = false;
      this.el.comboNum.textContent = String(streak);
      this.comboT = 0.9;
      const k = 1 + Math.min(0.35, game._comboPop || 0);
      this.el.combo.style.transform = `scale(${k})`;
    } else if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.el.combo.hidden = true;
    }

    this.el.btnAuto.classList.toggle('on', game.auto);
    this.el.btnAuto.querySelector('span').textContent = game.auto ? t('hud.auto') : t('hud.manual');

    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.el.toast.classList.remove('show');
    }

    this.el.btnMute.classList.toggle('off', game.audio.muted);
    this.el.btnTime.textContent = { morning: '🌅', day: '☀', sunset: '🌇', night: '☾' }[game.timeName] || '☀';

    // interact prompt + NPC labels
    this._updateLabels(game);
  }

  _updateLabels(game) {
    const cam = game.camera;
    const { w, h } = getViewportSize();
    const v = new THREE.Vector3();
    const show = game.phase === 'playing' && !game.panels.isOpen;
    this.el.labels.style.display = show && this.labelEls.length ? 'block' : 'none';
    if (!show) { this.el.prompt.hidden = true; return; }
    for (const it of this.labelEls) {
      const x = it.npc ? it.npc.x : it.x;
      const y = it.npc ? it.npc.y : it.y;
      const z = it.npc ? it.npc.z : it.z;
      v.set(x, y, z).project(cam);
      if (v.z > 1 || v.z < -1) { it.el.style.display = 'none'; continue; }
      it.el.style.display = 'block';
      it.el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
      it.el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
    }
    const near = game.nearestInteract();
    if (near) {
      this.el.prompt.hidden = false;
      this.el.prompt.textContent = near.kind === 'portal'
        ? t('prompt.portal', { name: t(near.labelKey) })
        : t('prompt.interact', { name: t(near.labelKey) });
    } else {
      this.el.prompt.hidden = true;
    }
  }
}
