/**
 * i18n.js — 5 locales, one dictionary, no network fetch (works from file://).
 *   ?lang=ko|en|ja|es|pt-BR   → initial language
 *   document.documentElement.lang is kept in sync, text nodes with
 *   [data-i18n] are refreshed by applyStatic().
 */
import { GAME_TITLE, LANG_LIST } from './config.js';

export const STRINGS = {
  ko: {
    'title.tag': 'CLAY DIORAMA ACTION RPG',
    'title.subtitle': '물결초원 · 1차 MVP',
    'title.start': '모험 시작',
    'title.loading': '점토를 빚는 중…',
    'title.hintKey': '아무 키나 누르세요',
    'title.hintTap': '화면을 탭하세요',
    'title.built': 'render-pipeline 재사용 · WebGL2',
    'ctl.title': '조작',
    'ctl.move': '이동',
    'ctl.jump': '점프',
    'ctl.attack': '공격',
    'ctl.dash': '대시',
    'ctl.skill1': '회오리',
    'ctl.skill2': '충격파',
    'ctl.auto': '자동 사냥',
    'ctl.lang': '언어',
    'hud.lv': 'Lv',
    'hud.hp': 'HP',
    'hud.mp': 'MP',
    'hud.exp': 'EXP',
    'hud.wave': '웨이브',
    'hud.enemies': '남은 적',
    'hud.boss': '보스',
    'hud.auto': '자동',
    'hud.manual': '수동',
    'skill.whirl': '회오리',
    'skill.wave': '충격파',
    'skill.ready': '준비',
    'wave.1': '1 웨이브 · 점토 슬라임',
    'wave.2': '2 웨이브 · 고블린 습격',
    'wave.3': '3 웨이브 · 점토 골렘',
    'msg.waveClear': '웨이브 클리어!',
    'msg.bossIncoming': '보스 등장!',
    'msg.victory': '승리! 물결초원을 지켜냈다',
    'msg.defeat': '쓰러졌다…',
    'msg.retry': '다시 도전',
    'msg.levelUp': '레벨 업!',
    'msg.combo': '콤보',
    'msg.pause': '일시정지',
    'msg.resume': '계속하기',
    'msg.time': '시간대',
    'hud.drops': '물방울',
    'hud.hint': '우클릭 없이도 이동 · 점프 · 콤보로 싸운다',
  },
  en: {
    'title.tag': 'CLAY DIORAMA ACTION RPG',
    'title.subtitle': 'Meadow Field · 1st MVP',
    'title.start': 'Start Adventure',
    'title.loading': 'Sculpting clay…',
    'title.hintKey': 'Press any key',
    'title.hintTap': 'Tap the screen',
    'title.built': 'render-pipeline reuse · WebGL2',
    'ctl.title': 'Controls',
    'ctl.move': 'Move',
    'ctl.jump': 'Jump',
    'ctl.attack': 'Attack',
    'ctl.dash': 'Dash',
    'ctl.skill1': 'Whirlwind',
    'ctl.skill2': 'Shockwave',
    'ctl.auto': 'Auto hunt',
    'ctl.lang': 'Language',
    'hud.lv': 'Lv',
    'hud.hp': 'HP',
    'hud.mp': 'MP',
    'hud.exp': 'EXP',
    'hud.wave': 'Wave',
    'hud.enemies': 'Enemies',
    'hud.boss': 'Boss',
    'hud.auto': 'Auto',
    'hud.manual': 'Manual',
    'skill.whirl': 'Whirl',
    'skill.wave': 'Shock',
    'skill.ready': 'Ready',
    'wave.1': 'Wave 1 · Clay Slimes',
    'wave.2': 'Wave 2 · Goblin Raid',
    'wave.3': 'Wave 3 · Clay Colossus',
    'msg.waveClear': 'Wave cleared!',
    'msg.bossIncoming': 'Boss incoming!',
    'msg.victory': 'Victory! The meadow is safe',
    'msg.defeat': 'You fell…',
    'msg.retry': 'Try again',
    'msg.levelUp': 'Level up!',
    'msg.combo': 'combo',
    'msg.pause': 'Paused',
    'msg.resume': 'Resume',
    'msg.time': 'Time',
    'hud.drops': 'Drops',
    'hud.hint': 'Move, jump and chain combos to fight',
  },
  ja: {
    'title.tag': 'CLAY DIORAMA ACTION RPG',
    'title.subtitle': '波打ち草原 · 第1次MVP',
    'title.start': '冒険をはじめる',
    'title.loading': '粘土をこねています…',
    'title.hintKey': '何かキーを押してください',
    'title.hintTap': '画面をタップ',
    'title.built': 'render-pipeline 再利用 · WebGL2',
    'ctl.title': '操作',
    'ctl.move': '移動',
    'ctl.jump': 'ジャンプ',
    'ctl.attack': '攻撃',
    'ctl.dash': 'ダッシュ',
    'ctl.skill1': 'つむじ風',
    'ctl.skill2': '衝撃波',
    'ctl.auto': '自動狩り',
    'ctl.lang': '言語',
    'hud.lv': 'Lv',
    'hud.hp': 'HP',
    'hud.mp': 'MP',
    'hud.exp': 'EXP',
    'hud.wave': 'ウェーブ',
    'hud.enemies': '残り',
    'hud.boss': 'ボス',
    'hud.auto': '自動',
    'hud.manual': '手動',
    'skill.whirl': 'つむじ',
    'skill.wave': '衝撃',
    'skill.ready': '準備',
    'wave.1': '第1波 · 粘土スライム',
    'wave.2': '第2波 · ゴブリン襲来',
    'wave.3': '第3波 · 粘土ゴーレム',
    'msg.waveClear': 'ウェーブクリア!',
    'msg.bossIncoming': 'ボス出現!',
    'msg.victory': '勝利! 草原を守った',
    'msg.defeat': '倒れてしまった…',
    'msg.retry': 'もう一度',
    'msg.levelUp': 'レベルアップ!',
    'msg.combo': 'コンボ',
    'msg.pause': '一時停止',
    'msg.resume': '再開',
    'msg.time': '時間帯',
    'hud.drops': 'しずく',
    'hud.hint': '移動・ジャンプ・コンボで戦う',
  },
  es: {
    'title.tag': 'CLAY DIORAMA ACTION RPG',
    'title.subtitle': 'Pradera de Olas · 1er MVP',
    'title.start': 'Comenzar aventura',
    'title.loading': 'Modelando arcilla…',
    'title.hintKey': 'Pulsa cualquier tecla',
    'title.hintTap': 'Toca la pantalla',
    'title.built': 'reutiliza render-pipeline · WebGL2',
    'ctl.title': 'Controles',
    'ctl.move': 'Mover',
    'ctl.jump': 'Saltar',
    'ctl.attack': 'Atacar',
    'ctl.dash': 'Esquivar',
    'ctl.skill1': 'Remolino',
    'ctl.skill2': 'Onda sísmica',
    'ctl.auto': 'Caza auto',
    'ctl.lang': 'Idioma',
    'hud.lv': 'Nv',
    'hud.hp': 'HP',
    'hud.mp': 'MP',
    'hud.exp': 'EXP',
    'hud.wave': 'Oleada',
    'hud.enemies': 'Enemigos',
    'hud.boss': 'Jefe',
    'hud.auto': 'Auto',
    'hud.manual': 'Manual',
    'skill.whirl': 'Remolino',
    'skill.wave': 'Onda',
    'skill.ready': 'Listo',
    'wave.1': 'Oleada 1 · Limos de arcilla',
    'wave.2': 'Oleada 2 · Asalto goblin',
    'wave.3': 'Oleada 3 · Coloso de arcilla',
    'msg.waveClear': '¡Oleada superada!',
    'msg.bossIncoming': '¡Llega el jefe!',
    'msg.victory': '¡Victoria! La pradera está a salvo',
    'msg.defeat': 'Has caído…',
    'msg.retry': 'Reintentar',
    'msg.levelUp': '¡Subiste de nivel!',
    'msg.combo': 'combo',
    'msg.pause': 'Pausa',
    'msg.resume': 'Continuar',
    'msg.time': 'Hora',
    'hud.drops': 'Gotas',
    'hud.hint': 'Muévete, salta y encadena combos',
  },
  'pt-BR': {
    'title.tag': 'CLAY DIORAMA ACTION RPG',
    'title.subtitle': 'Campo das Ondas · 1º MVP',
    'title.start': 'Começar aventura',
    'title.loading': 'Modelando argila…',
    'title.hintKey': 'Pressione qualquer tecla',
    'title.hintTap': 'Toque na tela',
    'title.built': 'reutiliza render-pipeline · WebGL2',
    'ctl.title': 'Controles',
    'ctl.move': 'Mover',
    'ctl.jump': 'Pular',
    'ctl.attack': 'Atacar',
    'ctl.dash': 'Esquiva',
    'ctl.skill1': 'Redemoinho',
    'ctl.skill2': 'Onda de choque',
    'ctl.auto': 'Caça automática',
    'ctl.lang': 'Idioma',
    'hud.lv': 'Nv',
    'hud.hp': 'HP',
    'hud.mp': 'MP',
    'hud.exp': 'EXP',
    'hud.wave': 'Onda',
    'hud.enemies': 'Inimigos',
    'hud.boss': 'Chefe',
    'hud.auto': 'Auto',
    'hud.manual': 'Manual',
    'skill.whirl': 'Redemoinho',
    'skill.wave': 'Choque',
    'skill.ready': 'Pronto',
    'wave.1': 'Onda 1 · Slimes de argila',
    'wave.2': 'Onda 2 · Ataque goblin',
    'wave.3': 'Onda 3 · Colosso de argila',
    'msg.waveClear': 'Onda concluída!',
    'msg.bossIncoming': 'O chefe chegou!',
    'msg.victory': 'Vitória! O campo está a salvo',
    'msg.defeat': 'Você caiu…',
    'msg.retry': 'Tentar de novo',
    'msg.levelUp': 'Subiu de nível!',
    'msg.combo': 'combo',
    'msg.pause': 'Pausado',
    'msg.resume': 'Continuar',
    'msg.time': 'Hora',
    'hud.drops': 'Gotas',
    'hud.hint': 'Mova, pule e encadeie combos',
  },
};

let current = 'ko';
const listeners = new Set();

function detect() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && STRINGS[q]) return q;
    const saved = localStorage.getItem('clayside.lang');
    if (saved && STRINGS[saved]) return saved;
    const nav = (navigator.language || 'ko').toLowerCase();
    if (nav.startsWith('pt')) return 'pt-BR';
    if (nav.startsWith('ja')) return 'ja';
    if (nav.startsWith('es')) return 'es';
    if (nav.startsWith('ko')) return 'ko';
    if (nav.startsWith('en')) return 'en';
  } catch (e) { /* file:// or blocked storage */ }
  return 'ko';
}

export function initLang() {
  current = detect();
  document.documentElement.lang = current;
  return current;
}

export function getLang() { return current; }

export function setLang(l, { persist = true, silent = false } = {}) {
  if (!STRINGS[l] || l === current) return current;
  current = l;
  document.documentElement.lang = l;
  try { if (persist) localStorage.setItem('clayside.lang', l); } catch (e) { /* ignore */ }
  applyStatic();
  if (!silent) for (const fn of listeners) fn(l);
  return current;
}

export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function t(key, vars) {
  const dict = STRINGS[current] || STRINGS.ko;
  let s = dict[key] ?? STRINGS.ko[key] ?? key;
  if (vars) for (const k in vars) s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
  return s;
}

/** Refresh every [data-i18n] node (textContent) and [data-i18n-title]. */
export function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.getAttribute('data-i18n'));
  }
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    const [attr, key] = el.getAttribute('data-i18n-attr').split('|');
    el.setAttribute(attr, t(key));
  }
  document.title = GAME_TITLE;
  const tEl = document.getElementById('boot-title');
  if (tEl) tEl.textContent = GAME_TITLE;
}

export { LANG_LIST };
