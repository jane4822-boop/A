/**
 * i18n — JSON locale bundles, ?lang= support, runtime switching.
 * Every visible string in the HUD comes from here; no text is hard-coded in
 * the renderer, so adding a language is one file plus one entry in LOCALES.
 */
import { LOCALES, DEFAULT_LOCALE } from './config.js';

const STORAGE_KEY = 'nb051.lang';
const cache = new Map();
let current = DEFAULT_LOCALE;
let bundle = {};
const listeners = new Set();

function normalize(tag) {
  if (!tag) return null;
  const t = String(tag).toLowerCase();
  if (t === 'pt' || t === 'pt-br' || t === 'pt_br') return 'pt-BR';
  const base = t.split('-')[0].split('_')[0];
  return LOCALES.find((l) => l.toLowerCase() === t || l.split('-')[0].toLowerCase() === base) || null;
}

export function resolveInitialLocale() {
  const url = new URLSearchParams(location.search).get('lang');
  const fromUrl = normalize(url);
  if (fromUrl) return fromUrl;
  try {
    const saved = normalize(localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch (e) { /* storage blocked */ }
  return normalize(navigator.language) || DEFAULT_LOCALE;
}

async function load(locale) {
  if (cache.has(locale)) return cache.get(locale);
  const res = await fetch(`./locales/${locale}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`locale ${locale} HTTP ${res.status}`);
  const json = await res.json();
  cache.set(locale, json);
  return json;
}

export async function setLocale(locale, { silent = false } = {}) {
  const target = normalize(locale) || DEFAULT_LOCALE;
  bundle = await load(target);
  current = target;
  document.documentElement.lang = target;
  try { localStorage.setItem(STORAGE_KEY, target); } catch (e) { /* ignore */ }
  document.dispatchEvent(new CustomEvent('nb:locale', { detail: { locale: target } }));
  if (!silent) listeners.forEach((fn) => fn(target));
  return target;
}

export async function initI18n() {
  const initial = resolveInitialLocale();
  await setLocale(initial, { silent: true });
  return initial;
}

export function t(key, vars) {
  let s = bundle[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  return s;
}

export function getLocale() {
  return current;
}

export function nextLocale() {
  const i = LOCALES.indexOf(current);
  return LOCALES[(i + 1) % LOCALES.length];
}

export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
