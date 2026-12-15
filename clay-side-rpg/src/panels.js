/**
 * panels.js — the M2 DOM layer: village menu, the four shop NPCs, the clay
 * taxi, the region portal, the job hall and the in-game-only cash shop.
 *
 * Every panel renders from `game.profile` (economy.js) so what a button does
 * and what the verification script asserts are the same code path.
 */
import { t } from './i18n.js';
import { CASH_SHOP, CASH_TO_COIN, CONSUMABLES, ENHANCE, EQUIP_TIERS, JOBS, SKILLS, TAXI, VILLAGES, FIELDS, WORLD_REGIONS, BOX_TABLE, tierForLevel } from './config.js';

const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const SKILL_KEYS = ['K', 'L', ';', "'"];

export class Panels {
  constructor(game) {
    this.game = game;
    this.el = {
      root: document.getElementById('panel'),
      title: document.getElementById('panel-title'),
      sub: document.getElementById('panel-sub'),
      ico: document.getElementById('panel-ico'),
      body: document.getElementById('panel-body'),
      msg: document.getElementById('panel-msg'),
      back: document.getElementById('panel-back'),
      close: document.getElementById('panel-close'),
      wDrops: document.getElementById('wallet-drops'),
      wShells: document.getElementById('wallet-shells'),
    };
    this.kind = null;
    this.backTo = null;
    this.msg = '';
    this.msgT = 0;
    this._bind();
  }

  get profile() { return this.game.profile; }
  get isOpen() { return !this.el.root.hidden; }

  _bind() {
    this.el.close.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    this.el.back.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.backTo) this.open(this.backTo, { back: null });
    });
    this.el.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.el.root) this.close();
    });
    this.el.body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn || btn.disabled) return;
      e.stopPropagation();
      this._cmd(btn.getAttribute('data-cmd'), btn.getAttribute('data-arg') || '');
    });
  }

  open(kind, opts = {}) {
    this.kind = kind;
    if ('back' in opts) this.backTo = opts.back;
    if (kind === 'village') this.backTo = null;
    this.el.root.hidden = false;
    this.msg = '';
    this.render();
    this.game.audio.ui();
    this.game.onPanelOpen(kind);
  }

  close() {
    if (!this.isOpen) return;
    this.el.root.hidden = true;
    this.kind = null;
    this.game.onPanelClose();
  }

  say(text, ok = true) {
    this.msg = text;
    this.msgT = 3;
    const el = this.el.msg;
    el.textContent = text;
    el.classList.toggle('bad', !ok);
  }

  update(dt) {
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) { this.el.msg.textContent = ''; this.msg = ''; }
    }
  }

  /* ───────────────────────────── dispatcher ───────────────────────────── */
  _cmd(cmd, arg) {
    const p = this.profile;
    const [a, b] = arg.split(':');
    switch (cmd) {
      case 'open': this.open(arg, { back: this.kind === 'village' ? 'village' : null }); break;
      case 'buyGear': {
        const r = p.buyGear(a, Number(b));
        if (!r.ok) return this.say(t(r.reason === 'poor' ? 'shop.needMore' : 'shop.fail', { n: num(r.short || 0) }), false);
        this.game.audio.buy();
        this.say(t('shop.bought', { name: t(`${a === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor'}`) }), true);
        break;
      }
      case 'equipGear': {
        const r = p.equipGear(a);
        if (!r.ok) return this.say(t('shop.fail'), false);
        this.game.applyProfile();
        this.game.audio.buy();
        this.say(t('shop.equipped_msg'), true);
        break;
      }
      case 'sellGear': {
        const r = p.sellGear(a);
        if (!r.ok) return this.say(t('shop.fail'), false);
        this.say(t('shop.sold', { n: num(r.price) }), true);
        break;
      }
      case 'buyPotion': {
        const r = p.buyConsumable(a, Number(b) || 1);
        if (!r.ok) {
          if (r.reason === 'locked') return this.say(t('shop.unlockAt', { lv: r.unlock }), false);
          return this.say(t(r.reason === 'poor' ? 'shop.needMore' : 'shop.fail', { n: num(r.short || 0) }), false);
        }
        this.game.audio.buy();
        this.say(t('shop.bought', { name: t(CONSUMABLES.find((c) => c.id === a).nameKey) }) + ` ×${r.qty}`, true);
        break;
      }
      case 'buyStone': {
        const r = p.buyStone(Number(b) || 1);
        if (!r.ok) return this.say(t('shop.needMore', { n: num(r.short || 0) }), false);
        this.game.audio.buy();
        this.say(t('shop.bought', { name: t('item.stone') }) + ` ×${r.qty}`, true);
        break;
      }
      case 'enhance': {
        const r = p.enhance(a, typeof this.game._forceEnhance === 'number' ? this.game._forceEnhance : undefined);
        if (!r.ok) {
          const key = r.reason === 'empty' ? 'enhance.noGear' : r.reason === 'nostone' ? 'enhance.noStone' : r.reason === 'max' ? 'enhance.max' : 'shop.fail';
          return this.say(t(key), false);
        }
        this.game.applyProfile();
        if (r.success) this.game.audio.levelUp(); else this.game.audio.ui();
        this.say(r.success
          ? t('enhance.success', { lv: r.level })
          : t('enhance.fail', { p: Math.round(r.chance * 100) }), r.success);
        break;
      }
      case 'storeItem': {
        const r = p.storeItem(a, Number(b) || 1);
        if (!r.ok) return this.say(t(r.reason === 'full' ? 'warehouse.full' : 'shop.fail'), false);
        this.say(t('warehouse.stored'), true);
        break;
      }
      case 'withdrawItem': {
        const r = p.withdrawItem(a, Number(b) || 1);
        if (!r.ok) return this.say(t('shop.fail'), false);
        this.say(t('warehouse.withdrawn'), true);
        break;
      }
      case 'storeGear': {
        const r = p.storeGear(a);
        if (!r.ok) return this.say(t(r.reason === 'full' ? 'warehouse.full' : 'shop.fail'), false);
        this.say(t('warehouse.stored'), true);
        break;
      }
      case 'withdrawGear': {
        const r = p.withdrawGear(a);
        if (!r.ok) return this.say(t('shop.fail'), false);
        this.say(t('warehouse.withdrawn'), true);
        break;
      }
      case 'taxi': {
        const r = this.game.rideTaxi(a);
        if (!r.ok) {
          if (r.reason === 'poor') return this.say(t('taxi.noMoney', { n: num(r.short), fare: num(r.fare) }), false);
          if (r.reason === 'locked') return this.say(t('taxi.locked'), false);
          return this.say(t('shop.fail'), false);
        }
        return; // rideTaxi closes the panel and slides
      }
      case 'warp': {
        const r = this.game.warpTo(a, { via: 'portal' });
        if (!r.ok) return this.say(t('warp.locked'), false);
        this.close();
        return;
      }
      case 'cash': {
        const r = p.buyCash(a);
        if (!r.ok) {
          const key = r.reason === 'poor' ? 'cash.needShells' : r.reason === 'owned' ? 'cash.owned' : 'shop.fail';
          return this.say(t(key, { n: num(r.short || 0) }), false);
        }
        this.game.audio.levelUp();
        const prize = r.got.prize ? ` → ${t(r.got.nameKey || 'cash.box.prize')}` : '';
        this.say(t('cash.bought', { name: t(`cash.item.${a}`) }) + prize, true);
        this.game.applyProfile();
        break;
      }
      case 'job': {
        const r = p.changeJob(a);
        if (!r.ok) {
          if (r.reason === 'poor') return this.say(t('cash.needShells', { n: num(r.short) }), false);
          if (r.reason === 'same') return this.say(t('jobs.same'), false);
          return this.say(t('shop.fail'), false);
        }
        this.game.applyJob();
        this.game.audio.levelUp();
        this.say(t('jobs.changed', { name: t(JOBS[a].nameKey) }), true);
        break;
      }
      case 'advance': {
        const r = p.advance();
        if (!r.ok) return this.say(t('jobs.needLevel', { n: r.need }), false);
        this.game.applyJob();
        this.game.audio.levelUp();
        this.say(t('jobs.advanced', { r: r.rank }), true);
        break;
      }
      case 'close': this.close(); break;
      default: break;
    }
    this.render();
  }

  /* ───────────────────────────── render ───────────────────────────── */
  render() {
    const p = this.profile;
    if (!this.isOpen) return;
    this.el.wDrops.textContent = num(p.drops);
    this.el.wShells.textContent = num(p.shells);
    this.el.back.hidden = !this.backTo || this.kind === 'village';
    const K = this.kind;
    let title = '', sub = '', ico = '🏪', body = '';
    if (K === 'village') {
      title = t('village.title'); sub = this.game.regionName(); ico = '🏘'; body = this._village();
    } else if (K === 'equip') { title = t('shop.equip'); sub = this.game.regionName(); ico = '⚒'; body = this._equip(); }
    else if (K === 'potion') { title = t('shop.potion'); sub = this.game.regionName(); ico = '🌿'; body = this._potion(); }
    else if (K === 'enhance') { title = t('shop.enhance'); sub = this.game.regionName(); ico = '🪨'; body = this._enhance(); }
    else if (K === 'warehouse') { title = t('shop.warehouse'); sub = this.game.regionName(); ico = '📦'; body = this._warehouse(); }
    else if (K === 'taxi') { title = t('panel.taxi'); sub = t('taxi.sub'); ico = '🛺'; body = this._taxi(); }
    else if (K === 'warp') { title = t('panel.warp'); sub = t('warp.sub'); ico = '🌀'; body = this._warp(); }
    else if (K === 'cash') { title = t('panel.cash'); sub = t('cash.sub'); ico = '🛍'; body = this._cash(); }
    else if (K === 'jobs') { title = t('panel.jobs'); sub = this.game.regionName(); ico = '📜'; body = this._jobs(); }
    this.el.title.textContent = title;
    this.el.sub.textContent = sub;
    this.el.ico.textContent = ico;
    this.el.body.innerHTML = body;
  }

  _row(ico, name, meta, right, cmd, arg, cls = '') {
    return `<div class="row ${cls}">
      <span class="r-ico">${ico}</span>
      <div class="r-main"><b>${name}</b><span>${meta}</span></div>
      ${right}
      ${cmd ? `<button class="buy" data-cmd="${cmd}" data-arg="${arg}">${t('shop.buy')}</button>` : ''}
    </div>`;
  }

  _village() {
    const items = [
      ['equip', '⚒', 'shop.equip'],
      ['potion', '🌿', 'shop.potion'],
      ['enhance', '🪨', 'shop.enhance'],
      ['warehouse', '📦', 'shop.warehouse'],
      ['jobs', '📜', 'panel.jobs'],
      ['taxi', '🛺', 'panel.taxi'],
      ['warp', '🌀', 'panel.warp'],
      ['cash', '🛍', 'panel.cash'],
    ];
    return `<div class="menu-grid">${items.map(([k, ico, key]) =>
      `<button class="menu-card" data-cmd="open" data-arg="${k}"><span class="mi">${ico}</span><b>${t(key)}</b></button>`).join('')}</div>`;
  }

  _equip() {
    const p = this.profile;
    const tier = tierForLevel(p.level);
    const price = (slot) => (slot === 'weapon' ? tier.weapon : tier.armor);
    const gearName = (slot) => `${t(tier.nameKey)} ${t(slot === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor')}`;
    const eq = (slot) => {
      const g = p.equip[slot];
      return g ? `${t(`tier.${g.tierId}`)} ${t(slot === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor')} +${g.enh || 0}`
        : t('shop.empty');
    };
    let h = `<div class="shop-note">${t('shop.tierNote', { band: `${tier.band[0]}–${tier.band[1]}`, tier: t(tier.nameKey) })}</div>`;
    h += `<div class="sub-title">${t('shop.forSale')}</div><div class="rows">`;
    for (const slot of ['weapon', 'armor']) {
      h += `<div class="row">
        <span class="r-ico">${slot === 'weapon' ? '🗡' : '🛡'}</span>
        <div class="r-main"><b>${gearName(slot)}</b><span>${slot === 'weapon' ? t('shop.atk') : t('shop.def')} ${slot === 'weapon' ? tier.atk : tier.def} · Lv ${tier.band[0]}–${tier.band[1]}</span></div>
        <div class="r-price"><span class="drop-ico"></span>${num(price(slot))}</div>
        <button class="buy" data-cmd="buyGear" data-arg="${slot}:${tier.n}">${t('shop.buy')}</button>
      </div>`;
    }
    h += '</div>';
    h += `<div class="sub-title">${t('shop.equipped')}</div><div class="rows">
      <div class="row"><span class="r-ico">🗡</span><div class="r-main"><b>${eq('weapon')}</b><span>${t('shop.atk')} ${p.gearAtk(p.equip.weapon)}</span></div></div>
      <div class="row"><span class="r-ico">🛡</span><div class="r-main"><b>${eq('armor')}</b><span>${t('shop.def')} ${p.gearDef(p.equip.armor)}</span></div></div>
    </div>`;
    h += `<div class="sub-title">${t('shop.bag')} (${p.bag.length})</div><div class="rows">`;
    if (!p.bag.length) h += `<div class="empty">${t('shop.bagEmpty')}</div>`;
    for (const g of p.bag) {
      const tn = `tier.${g.tierId}`;
      const nm = `${t(tn)} ${t(g.slot === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor')}${g.enh ? ` +${g.enh}` : ''}`;
      const stat = g.slot === 'weapon' ? `${t('shop.atk')} ${p.gearAtk(g)}` : `${t('shop.def')} ${p.gearDef(g)}`;
      h += `<div class="row"><span class="r-ico">${g.slot === 'weapon' ? '🗡' : '🛡'}</span>
        <div class="r-main"><b>${nm}</b><span>${stat}</span></div>
        <button class="buy alt" data-cmd="equipGear" data-arg="${g.uid}">${t('shop.equipIt')}</button>
        <button class="buy ghost" data-cmd="sellGear" data-arg="${g.uid}">${t('shop.sell')}</button></div>`;
    }
    h += '</div>';
    return h;
  }

  _potion() {
    const p = this.profile;
    let h = `<div class="shop-note">${t('shop.bulkNote')}</div><div class="rows">`;
    for (const c of CONSUMABLES) {
      const locked = p.level < c.unlock;
      const owned = p.count(c.id);
      const meta = c.kind === 'return'
        ? `${t('item.returnDesc')} · ${t('shop.owned')} ${owned}`
        : `${c.kind === 'hp' ? 'HP' : 'MP'} +${num(c.heal)} · ${t('shop.owned')} ${owned}${locked ? ` · ${t('shop.unlockAt', { lv: c.unlock })}` : ''}`;
      h += `<div class="row ${locked ? 'locked' : ''}">
        <span class="r-ico">${c.kind === 'return' ? '📜' : c.kind === 'hp' ? '🧪' : '💧'}</span>
        <div class="r-main"><b>${t(c.nameKey)}</b><span>${meta}</span></div>
        <div class="r-price"><span class="drop-ico"></span>${num(c.price)}</div>
        ${locked ? `<span class="lock">🔒</span>` : [1, 10, 100].map((q) => `<button class="buy qty" data-cmd="buyPotion" data-arg="${c.id}:${q}">×${q}</button>`).join('')}
      </div>`;
    }
    h += '</div>';
    return h;
  }

  _enhance() {
    const p = this.profile;
    const stones = p.count(ENHANCE.stoneItem);
    let h = `<div class="shop-note">${t('enhance.note', { p: Math.round(ENHANCE.minChance * 100) })}</div>`;
    h += `<div class="sub-title">${t('enhance.stones')} · ${t('shop.owned')} ${stones}</div><div class="rows">
      <div class="row"><span class="r-ico">🪨</span><div class="r-main"><b>${t('item.stone')}</b><span>${t('enhance.stoneDesc')}</span></div>
        <div class="r-price"><span class="drop-ico"></span>${num(ENHANCE.stonePrice)}</div>
        ${[1, 10].map((q) => `<button class="buy qty" data-cmd="buyStone" data-arg="stone:${q}">×${q}</button>`).join('')}</div>
    </div>`;
    h += `<div class="sub-title">${t('enhance.try')}</div><div class="rows">`;
    for (const slot of ['weapon', 'armor']) {
      const g = p.equip[slot];
      const lv = g ? g.enh || 0 : 0;
      const chance = Math.round(p.enhanceChance(g) * 100);
      const nm = g ? `${t(`tier.${g.tierId}`)} ${t(slot === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor')}` : t('shop.empty');
      const stat = g ? (slot === 'weapon' ? `${t('shop.atk')} ${p.gearAtk(g)}` : `${t('shop.def')} ${p.gearDef(g)}`) : '—';
      h += `<div class="row">
        <span class="r-ico">${slot === 'weapon' ? '🗡' : '🛡'}</span>
        <div class="r-main"><b>${nm} <em class="plus">+${lv}</em></b><span>${stat} · ${t('enhance.chance')} ${chance}% (${t('enhance.maxShort', { n: ENHANCE.maxLevel })})</span></div>
        <div class="chance-bar"><i style="width:${chance}%"></i></div>
        <button class="buy" data-cmd="enhance" data-arg="${slot}" ${g && stones > 0 && lv < ENHANCE.maxLevel ? '' : 'disabled'}>${t('enhance.do')}</button>
      </div>`;
    }
    h += '</div>';
    return h;
  }

  _warehouse() {
    const p = this.profile;
    const used = p.warehouseUsed();
    const cap = p.warehouse.slots;
    let h = `<div class="shop-note">${t('warehouse.note', { used, cap })}</div>`;
    if (cap < 40) h += `<div class="bar-line"><button class="buy alt" data-cmd="open" data-arg="cash">${t('warehouse.expand')}</button></div>`;
    h += `<div class="sub-title">${t('warehouse.bag')}</div><div class="rows">`;
    for (const [id, n] of Object.entries(p.items)) {
      const def = CONSUMABLES.find((c) => c.id === id);
      const nm = id === ENHANCE.stoneItem ? t('item.stone') : def ? t(def.nameKey) : id;
      h += `<div class="row"><span class="r-ico">${id === ENHANCE.stoneItem ? '🪨' : def && def.kind === 'hp' ? '🧪' : def && def.kind === 'mp' ? '💧' : '📜'}</span>
        <div class="r-main"><b>${nm}</b><span>×${n}</span></div>
        <button class="buy alt" data-cmd="storeItem" data-arg="${id}:1">${t('warehouse.store')}</button></div>`;
    }
    for (const g of p.bag) {
      h += `<div class="row"><span class="r-ico">${g.slot === 'weapon' ? '🗡' : '🛡'}</span>
        <div class="r-main"><b>${t(`tier.${g.tierId}`)} ${t(g.slot === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor')} +${g.enh || 0}</b><span>${g.slot === 'weapon' ? t('shop.atk') : t('shop.def')} ${g.slot === 'weapon' ? p.gearAtk(g) : p.gearDef(g)}</span></div>
        <button class="buy alt" data-cmd="storeGear" data-arg="${g.uid}">${t('warehouse.store')}</button></div>`;
    }
    if (!Object.keys(p.items).length && !p.bag.length) h += `<div class="empty">${t('warehouse.emptyBag')}</div>`;
    h += '</div>';
    h += `<div class="sub-title">${t('warehouse.inside')} (${used}/${cap})</div><div class="rows">`;
    let any = false;
    for (const [id, n] of Object.entries(p.warehouse.items)) {
      any = true;
      const def = CONSUMABLES.find((c) => c.id === id);
      const nm = id === ENHANCE.stoneItem ? t('item.stone') : def ? t(def.nameKey) : id;
      h += `<div class="row"><span class="r-ico">📦</span><div class="r-main"><b>${nm}</b><span>×${n}</span></div>
        <button class="buy" data-cmd="withdrawItem" data-arg="${id}:1">${t('warehouse.take')}</button></div>`;
    }
    for (const g of p.warehouse.gear) {
      any = true;
      h += `<div class="row"><span class="r-ico">📦</span><div class="r-main"><b>${t(`tier.${g.tierId}`)} ${t(g.slot === 'weapon' ? 'shop.noun.weapon' : 'shop.noun.armor')} +${g.enh || 0}</b><span>${g.slot === 'weapon' ? t('shop.atk') : t('shop.def')}</span></div>
        <button class="buy" data-cmd="withdrawGear" data-arg="${g.uid}">${t('warehouse.take')}</button></div>`;
    }
    if (!any) h += `<div class="empty">${t('warehouse.emptyBox')}</div>`;
    h += '</div>';
    return h;
  }

  _taxi() {
    const p = this.profile;
    const here = p.region;
    let h = `<div class="shop-note">${t('taxi.note', { n: TAXI.discountAfter, d: Math.round(TAXI.discount * 100) })}</div><div class="rows">`;
    for (const v of VILLAGES) {
      const locked = !p.isVisited(v.id);
      const current = v.id === here;
      const fare = this.game.taxiFareTo(v.id);
      const short = !locked && !current && p.drops < fare;
      h += `<div class="row ${locked ? 'locked' : ''} ${current ? 'current' : ''}">
        <span class="r-ico">${locked ? '🔒' : current ? '📍' : '🏘'}</span>
        <div class="r-main"><b>${t(v.nameKey)}</b><span>Lv ${v.band[0]}–${v.band[1]}${locked ? ` · ${t('taxi.unvisited')}` : ''}${current ? ` · ${t('taxi.here')}` : ''}</span></div>
        <div class="r-price"><span class="drop-ico"></span>${num(fare)}</div>
        ${current ? `<span class="lock">—</span>` : locked ? `<span class="lock">🔒</span>`
          : `<button class="buy" data-cmd="taxi" data-arg="${v.id}" ${short ? 'disabled' : ''}>${t('taxi.ride')}</button>`}
        ${short ? `<span class="lock bad">${t('taxi.short', { n: num(fare - p.drops) })}</span>` : ''}
      </div>`;
    }
    h += '</div>';
    return h;
  }

  _warp() {
    const p = this.profile;
    let h = `<div class="shop-note">${t('warp.note')}</div><div class="rows">`;
    for (const f of FIELDS) {
      const visited = p.isVisited(f.id);
      const home = this.game.region && this.game.region.village === f.village;
      const reachable = visited || home;
      h += `<div class="row ${reachable ? '' : 'locked'}">
        <span class="r-ico">${reachable ? '🌀' : '🔒'}</span>
        <div class="r-main"><b>${t(f.nameKey)}</b><span>Lv ${f.band[0]}–${f.band[1]} · ${t('warp.villageOf', { v: t(WORLD_REGIONS.find((r) => r.id === f.village).nameKey) })}${visited ? '' : ` · ${t('warp.unvisited')}`}</span></div>
        <button class="buy" data-cmd="${reachable ? 'warp' : 'none'}" data-arg="${f.id}" ${reachable ? '' : 'disabled'}>${t('warp.enter')}</button>
      </div>`;
    }
    h += '</div>';
    return h;
  }

  _cash() {
    const p = this.profile;
    let h = `<div class="shop-note warn">${t('cash.testNote', { rate: CASH_TO_COIN })}</div>`;
    h += `<div class="sub-title">${t('cash.products')}</div><div class="rows">`;
    for (const c of CASH_SHOP) {
      const owned = (c.kind === 'pet' && p.petActive()) || (c.kind === 'warehouse' && p.warehouse.slots >= 40);
      const short = p.shells < c.coin;
      h += `<div class="row ${owned ? 'current' : ''}">
        <span class="r-ico">${c.ico}</span>
        <div class="r-main"><b>${t(`cash.item.${c.id}`)}</b><span>${t(`cash.desc.${c.id}`)}</span></div>
        <div class="r-price"><span class="pw-star">★</span>${num(c.coin)} <em class="cash">(${num(c.cash)}${t('cash.cashUnit')})</em></div>
        ${owned ? `<span class="lock">${t('cash.ownedShort')}</span>`
          : `<button class="buy" data-cmd="cash" data-arg="${c.id}" ${short ? 'disabled' : ''}>${t('shop.buy')}</button>`}
      </div>`;
    }
    h += '</div>';
    h += `<div class="sub-title">${t('cash.tableTitle')}</div><div class="ptable">`;
    for (const row of BOX_TABLE) {
      h += `<div class="prow"><b>${t(row.nameKey)}</b><span>${row.p}%</span></div>`;
    }
    h += `<div class="prow total"><b>${t('cash.total')}</b><span>100%</span></div></div>`;
    h += `<div class="shop-note small">${t('cash.tableNote')}</div>`;
    return h;
  }

  _jobs() {
    const p = this.profile;
    const cur = JOBS[p.job];
    const need = [0, 30, 60, 100][p.rank] ?? 999;
    let h = `<div class="shop-note">${t('jobs.note')}</div>`;
    h += `<div class="row big"><span class="r-ico">📜</span><div class="r-main"><b>${t(cur.nameKey)} · ${t('jobs.rankShort', { r: p.rank })}</b>
      <span>${t('jobs.levelNow')} Lv ${p.level} · ${p.canAdvance() ? t('jobs.canAdvance') : t('jobs.needLevel', { n: need })}</span></div>
      <button class="buy" data-cmd="advance" data-arg="" ${p.canAdvance() ? '' : 'disabled'}>${t('jobs.advance')}</button></div>`;
    h += `<div class="sub-title">${t('jobs.skills')}</div><div class="skills-list">`;
    const list = this.game.hero ? this.game.hero.skills : [];
    list.forEach((sk, i) => {
      h += `<div class="skill-chip"><kbd>${SKILL_KEYS[i]}</kbd><b>${t(`skill.${sk.id}`)}</b><span>MP ${sk.mp} · ${t('jobs.cd')} ${sk.cd}s</span></div>`;
    });
    if (!list.length) h += `<div class="empty">—</div>`;
    h += '</div>';
    h += `<div class="sub-title">${t('jobs.list')}</div><div class="rows">`;
    for (const j of Object.values(JOBS)) {
      const own = j.id === p.job;
      h += `<div class="row ${own ? 'current' : ''}"><span class="r-ico">${j.weapon === 'bow' ? '🏹' : j.weapon === 'staff' ? '🪄' : j.weapon === 'mace' ? '🏮' : j.weapon === 'dagger' ? '🗡' : '⚔'}</span>
        <div class="r-main"><b>${t(j.nameKey)}</b><span>${t(`job.desc.${j.id}`)}</span></div>
        ${own ? `<span class="lock">${t('jobs.current')}</span>`
          : `<button class="buy alt" data-cmd="job" data-arg="${j.id}">${p.jobCost() ? `★ ${p.jobCost()} ${t('jobs.change')}` : t('jobs.free')}</button>`}
      </div>`;
    }
    h += '</div>';
    return h;
  }
}
