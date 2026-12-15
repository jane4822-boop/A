/**
 * economy.js — the M2 meta layer: currencies, bag, equipment, enhancement,
 * warehouse, cash shop and the local save file.
 *
 * Everything here is pure state + rules (no DOM, no three.js) so the shop
 * panels, the HUD and the verification script all read the same numbers.
 *
 * 화폐 (§7-0)
 *   물방울  = 일반 화폐, 사냥 드롭
 *   별조개  = 캐시 재화, 드롭/보스에서 모이고 1개 = 30캐시
 *   결제     = 없음. 캐시샵 가격은 표기만 캐시이고 실제로는 별조개로 산다.
 */
import {
  BOX_TABLE, CASH_SHOP, CASH_TO_COIN, CONSUMABLES, CURVE, ENHANCE, EQUIP_TIERS,
  JOBS, POTION_MAX_STACK, START_SCROLLS, TUNE, tierForLevel,
} from './config.js';

const SAVE_KEY = 'clayside.save.m2';
const uid = () => Math.random().toString(36).slice(2, 9);

export const CONSUMABLE_BY_ID = Object.fromEntries(CONSUMABLES.map((c) => [c.id, c]));
export const EQUIP_BY_SLOT_TIER = (slot, tierN) => {
  const t = EQUIP_TIERS.find((x) => x.n === tierN);
  return t ? { id: `${slot}.${t.id}`, slot, tier: t.n, tierId: t.id, nameKey: t.nameKey } : null;
};

export class Profile {
  constructor(data = {}) {
    this.drops = data.drops ?? 0;
    this.shells = data.shells ?? 0;
    this.level = data.level ?? 1;
    this.exp = data.exp ?? 0;
    this.job = data.job ?? 'tideblade';
    this.rank = data.rank ?? 1;
    this.freeJobChange = data.freeJobChange ?? 1;   // 초기 1회 무료
    this.items = data.items ?? { hp1: 5, mp1: 3, scroll: START_SCROLLS };
    this.equip = data.equip ?? { weapon: null, armor: null };
    this.bag = data.bag ?? [];                       // [{uid,itemId,slot,tier,enh}]
    this.warehouse = data.warehouse ?? { items: {}, gear: [], slots: 20 };
    this.visited = data.visited ?? ['tide-village'];
    this.region = data.region ?? 'tide-village';
    this.taxiRides = data.taxiRides ?? 0;
    this.pet = data.pet ?? { active: false, until: 0, skin: null, food: 0 };
    this.costume = data.costume ?? null;
    this.stats = data.stats ?? { kills: 0, earned: 0, spent: 0, enhanced: 0, bossKills: 0 };
    this.log = data.log ?? [];

    // 첫 시작 장비: 훈련용 무기 (상점에서 사는 것과 같은 티어)
    if (!data.equip) {
      this.equip.weapon = this._makeGear('weapon', 1);
      this.equip.armor = this._makeGear('armor', 1);
    }
  }

  /* ───────────────────────────── save ───────────────────────────── */
  static load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) return new Profile(JSON.parse(raw));
    } catch (e) { /* file:// or blocked storage */ }
    return new Profile();
  }

  save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.toJSON())); } catch (e) { /* ignore */ }
    return this;
  }

  toJSON() {
    return {
      drops: this.drops, shells: this.shells, level: this.level, exp: this.exp,
      job: this.job, rank: this.rank, freeJobChange: this.freeJobChange,
      items: this.items, equip: this.equip, bag: this.bag, warehouse: this.warehouse,
      visited: this.visited, region: this.region, taxiRides: this.taxiRides,
      pet: this.pet, costume: this.costume, stats: this.stats, log: this.log.slice(-20),
    };
  }

  resetRun() {
    // 마을 귀환/재시작용: 경제 상태는 남기고 위치만 되돌린다
    return this;
  }

  note(key, vars) {
    this.log.push({ key, vars: vars || null, t: Date.now() });
    if (this.log.length > 40) this.log.shift();
  }

  /* ───────────────────────── currencies ───────────────────────── */
  get jobDef() { return JOBS[this.job] || JOBS.tideblade; }

  get equipTier() { return tierForLevel(this.level); }

  addDrops(n) {
    const v = Math.max(0, Math.round(n));
    this.drops += v;
    this.stats.earned += v;
    return v;
  }

  canPay(n) { return this.drops >= n; }

  payDrops(n) {
    if (this.drops < n) return false;
    this.drops -= n;
    this.stats.spent += n;
    return true;
  }

  addShells(n) { this.shells = Math.max(0, this.shells + Math.round(n)); return this.shells; }

  /* ─────────────────────────── consumables ─────────────────────────── */
  count(id) { return this.items[id] || 0; }

  addItem(id, n = 1) {
    if (id === ENHANCE.stoneItem) {
      this.items[id] = Math.min(999, this.count(id) + n);
      return this.items[id];
    }
    const max = CONSUMABLE_BY_ID[id] ? POTION_MAX_STACK * 8 : 999;
    this.items[id] = Math.min(max, this.count(id) + n);
    return this.items[id];
  }

  removeItem(id, n = 1) {
    if (this.count(id) < n) return false;
    this.items[id] -= n;
    if (this.items[id] <= 0) delete this.items[id];
    return true;
  }

  buyConsumable(id, qty = 1) {
    const def = CONSUMABLE_BY_ID[id];
    if (!def) return { ok: false, reason: 'unknown' };
    const n = Math.max(1, Math.min(POTION_MAX_STACK, Math.round(qty)));
    if (this.level < (def.unlock || 1)) return { ok: false, reason: 'locked', unlock: def.unlock };
    if (def.kind !== 'return' && this.count(id) + n > POTION_MAX_STACK * 8) return { ok: false, reason: 'full' };
    const cost = def.price * n;
    if (!this.payDrops(cost)) return { ok: false, reason: 'poor', cost, short: cost - this.drops };
    this.addItem(id, n);
    this.note('buy', { id, n, cost });
    return { ok: true, id, qty: n, cost, total: this.count(id) };
  }

  /** 상점에서 파는 물약 목록 (해금 레벨 필터) */
  potionStock() {
    return CONSUMABLES.filter((c) => this.level >= c.unlock || c.unlock <= 1);
  }

  /* ──────────────────────────── equipment ──────────────────────────── */
  _makeGear(slot, tierN) {
    const t = EQUIP_TIERS.find((x) => x.n === tierN) || EQUIP_TIERS[0];
    return { uid: uid(), itemId: `${slot}.${t.id}`, slot, tier: t.n, tierId: t.id, enh: 0 };
  }

  gearPrice(slot, tierN) {
    const t = EQUIP_TIERS.find((x) => x.n === tierN) || EQUIP_TIERS[0];
    return slot === 'weapon' ? t.weapon : t.armor;
  }

  gearAtk(g) {
    if (!g) return 0;
    const t = EQUIP_TIERS.find((x) => x.n === g.tier) || EQUIP_TIERS[0];
    return Math.round(t.atk * (1 + (g.enh || 0) * ENHANCE.atkPerLevel));
  }

  gearDef(g) {
    if (!g) return 0;
    const t = EQUIP_TIERS.find((x) => x.n === g.tier) || EQUIP_TIERS[0];
    return Math.round(t.def * (1 + (g.enh || 0) * ENHANCE.defPerLevel));
  }

  /** 이 마을 상점의 진열 (현재 레벨 밴드 티어만) */
  shopTiers(regionName) {
    return [this.equipTier];
  }

  buyGear(slot, tierN) {
    const price = this.gearPrice(slot, tierN);
    if (!this.payDrops(price)) return { ok: false, reason: 'poor', price, short: price - this.drops };
    const g = this._makeGear(slot, tierN);
    this.bag.push(g);
    this.note('buyGear', { slot, tier: tierN, price });
    return { ok: true, gear: g, price };
  }

  equipGear(gearOrUid) {
    const g = typeof gearOrUid === 'string' ? this.bag.find((x) => x.uid === gearOrUid) : gearOrUid;
    if (!g) return { ok: false, reason: 'missing' };
    const idx = this.bag.indexOf(g);
    const prev = this.equip[g.slot];
    if (idx >= 0) this.bag.splice(idx, 1);
    this.equip[g.slot] = g;
    if (prev) this.bag.push(prev);
    this.note('equip', { slot: g.slot, tier: g.tier });
    return { ok: true, gear: g, prev };
  }

  unequip(slot) {
    const g = this.equip[slot];
    if (!g) return { ok: false, reason: 'empty' };
    this.equip[slot] = null;
    this.bag.push(g);
    return { ok: true, gear: g };
  }

  sellGear(uidOrGear) {
    const g = typeof uidOrGear === 'string' ? this.bag.find((x) => x.uid === uidOrGear) : uidOrGear;
    if (!g) return { ok: false, reason: 'missing' };
    const idx = this.bag.indexOf(g);
    if (idx >= 0) this.bag.splice(idx, 1);
    const price = Math.round(this.gearPrice(g.slot, g.tier) * ENHANCE.refundRate * (1 + (g.enh || 0) * 0.05));
    this.addDrops(price);
    this.note('sell', { slot: g.slot, tier: g.tier, price });
    return { ok: true, price };
  }

  /* ─────────────────────────── enhancement ─────────────────────────── */
  enhanceChance(g) {
    const lv = g ? g.enh || 0 : 0;
    return Math.max(ENHANCE.minChance, ENHANCE.baseChance - lv * ENHANCE.chanceStep);
  }

  buyStone(qty = 1) {
    const n = Math.max(1, Math.min(100, Math.round(qty)));
    const cost = ENHANCE.stonePrice * n;
    if (!this.payDrops(cost)) return { ok: false, reason: 'poor', cost, short: cost - this.drops };
    this.addItem(ENHANCE.stoneItem, n);
    this.note('buyStone', { n, cost });
    return { ok: true, qty: n, cost, total: this.count(ENHANCE.stoneItem) };
  }

  /**
   * 강화 시도 — 실패해도 하락 없음(스펙 보호), 재료(강화석)만 소모.
   * 반환값은 확률/결과/현재 레벨을 모두 담아 UI가 그대로 보여준다.
   */
  enhance(slot, force) {
    const g = this.equip[slot];
    if (!g) return { ok: false, reason: 'empty' };
    if ((g.enh || 0) >= ENHANCE.maxLevel) return { ok: false, reason: 'max', level: g.enh };
    if (this.count(ENHANCE.stoneItem) < 1) return { ok: false, reason: 'nostone' };
    const chance = this.enhanceChance(g);
    this.removeItem(ENHANCE.stoneItem, 1);
    const roll = typeof force === 'number' ? force : Math.random();
    const success = roll < chance;
    if (success) {
      g.enh = (g.enh || 0) + 1;
      this.stats.enhanced++;
    }
    this.note('enhance', { slot, success, level: g.enh });
    return { ok: true, success, chance, level: g.enh, slot, kept: !success };
  }

  /* ──────────────────────────── warehouse ──────────────────────────── */
  warehouseUsed() {
    return Object.keys(this.warehouse.items).filter((k) => this.warehouse.items[k] > 0).length
      + this.warehouse.gear.length;
  }

  storeItem(id, qty = 1) {
    if (this.warehouseUsed() >= this.warehouse.slots) return { ok: false, reason: 'full' };
    if (this.count(id) < qty) return { ok: false, reason: 'missing' };
    this.removeItem(id, qty);
    this.warehouse.items[id] = (this.warehouse.items[id] || 0) + qty;
    return { ok: true, id, qty, used: this.warehouseUsed() };
  }

  withdrawItem(id, qty = 1) {
    const have = this.warehouse.items[id] || 0;
    if (have < qty) return { ok: false, reason: 'missing' };
    this.warehouse.items[id] = have - qty;
    if (this.warehouse.items[id] <= 0) delete this.warehouse.items[id];
    this.addItem(id, qty);
    return { ok: true, id, qty, used: this.warehouseUsed() };
  }

  storeGear(gearUid) {
    if (this.warehouseUsed() >= this.warehouse.slots) return { ok: false, reason: 'full' };
    const idx = this.bag.findIndex((g) => g.uid === gearUid);
    if (idx < 0) return { ok: false, reason: 'missing' };
    const [g] = this.bag.splice(idx, 1);
    this.warehouse.gear.push(g);
    return { ok: true, gear: g, used: this.warehouseUsed() };
  }

  withdrawGear(gearUid) {
    const idx = this.warehouse.gear.findIndex((g) => g.uid === gearUid);
    if (idx < 0) return { ok: false, reason: 'missing' };
    const [g] = this.warehouse.gear.splice(idx, 1);
    this.bag.push(g);
    return { ok: true, gear: g, used: this.warehouseUsed() };
  }

  /* ──────────────────────────── cash shop ──────────────────────────── */
  cashProducts() {
    return CASH_SHOP.map((p) => ({
      ...p,
      owned: p.kind === 'pet' ? this.pet.active : p.kind === 'warehouse' ? this.warehouse.slots >= 40 : false,
      affordable: this.shells >= p.coin,
    }));
  }

  /**
   * 별조개로 상품 구매. 현금·외부 결제는 절대 호출하지 않는다(테스트 재화).
   */
  buyCash(id) {
    const p = CASH_SHOP.find((x) => x.id === id);
    if (!p) return { ok: false, reason: 'unknown' };
    if (p.kind === 'warehouse' && this.warehouse.slots >= 40) return { ok: false, reason: 'owned' };
    if (p.kind === 'pet' && this.pet.active) return { ok: false, reason: 'owned' };
    if (this.shells < p.coin) return { ok: false, reason: 'poor', coin: p.coin, short: p.coin - this.shells };
    this.shells -= p.coin;
    const now = Date.now();
    let got = { kind: p.kind };
    if (p.kind === 'pet') {
      this.pet.active = true;
      this.pet.until = now + (p.days || 30) * 86400000;
    } else if (p.kind === 'food') {
      this.pet.food = (this.pet.food || 0) + (p.days || 30);
      if (this.pet.active) this.pet.until = Math.max(now, this.pet.until) + (p.days || 30) * 86400000;
    } else if (p.kind === 'skin') {
      this.pet.skin = this.pet.skin ? null : 'ribbon';
    } else if (p.kind === 'costume') {
      this.costume = this.costume ? null : 'tide';
    } else if (p.kind === 'warehouse') {
      this.warehouse.slots = 40;
    } else if (p.kind === 'box') {
      const roll = Math.random() * 100;
      let acc = 0, pick = null;
      for (const row of BOX_TABLE) { acc += row.p; if (roll < acc) { pick = row; break; } }
      if (pick) {
        got = { kind: 'box', prize: pick.id, nameKey: pick.nameKey };
        if (pick.id === 'stone') this.addItem(ENHANCE.stoneItem, 5);
        else if (pick.id === 'petFood') this.pet.food = (this.pet.food || 0) + 7;
        else if (pick.id === 'costumeRare') this.costume = 'aurora';
        else if (pick.id === 'costumeNormal') this.costume = 'harbor';
      }
    }
    this.note('cash', { id, coin: p.coin, got: got.prize || got.kind });
    return { ok: true, product: p, got };
  }

  petActive() {
    if (!this.pet.active) return false;
    if (this.pet.until && Date.now() > this.pet.until) { this.pet.active = false; return false; }
    return true;
  }

  /* ─────────────────────────── progression ─────────────────────────── */
  get expNext() { return CURVE.expNext(this.level); }

  gainExp(n) {
    this.exp += n;
    let ups = 0;
    while (this.exp >= this.expNext && this.level < TUNE.level.max) {
      this.exp -= this.expNext;
      this.level++;
      ups++;
    }
    if (this.level >= TUNE.level.max) this.exp = 0;
    return ups;
  }

  maxHp() { return Math.round(TUNE.hero.hp * this.jobDef.hp) + (this.level - 1) * 12 + this.gearDef(this.equip.armor) * 2; }
  maxMp() { return Math.round(TUNE.hero.mp * this.jobDef.mp) + (this.level - 1) * 4; }
  attackPower() {
    const w = this.gearAtk(this.equip.weapon) || 8;
    const bonus = 1 + (this.level - 1) * 0.02;
    return Math.max(6, Math.round(w * this.jobDef.atk * bonus));
  }
  defense() { return this.gearDef(this.equip.armor); }

  damageTaken(raw) {
    const d = this.defense();
    return Math.max(1, Math.round(raw * (200 / (200 + d))));
  }

  canAdvance() {
    const need = [0, 30, 60, 100][this.rank] ?? 999;
    return this.level >= need && this.rank < 4;
  }

  advance() {
    if (!this.canAdvance()) return { ok: false, reason: 'level', need: [0, 30, 60, 100][this.rank] };
    this.rank++;
    this.note('advance', { rank: this.rank });
    return { ok: true, rank: this.rank };
  }

  jobCost() { return this.freeJobChange > 0 ? 0 : 5; }

  changeJob(jobId) {
    if (!JOBS[jobId]) return { ok: false, reason: 'unknown' };
    if (jobId === this.job) return { ok: false, reason: 'same' };
    const cost = this.jobCost();
    if (cost > 0 && this.shells < cost) return { ok: false, reason: 'poor', cost, short: cost - this.shells };
    if (cost > 0) this.shells -= cost; else this.freeJobChange--;
    this.job = jobId;
    this.note('job', { jobId, cost });
    return { ok: true, job: jobId, cost };
  }

  visit(regionId) {
    if (!this.visited.includes(regionId)) {
      this.visited.push(regionId);
      return true;
    }
    return false;
  }

  isVisited(id) { return this.visited.includes(id); }
}

export { CASH_TO_COIN };
