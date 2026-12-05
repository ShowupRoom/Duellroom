// Gemeinsame Daten der App: Karten, Decks, Listen, Texte, Kern
import { openCards, openData, fetchBin } from './pack.js';
import { OcgDuelMode } from '../../src/core.mjs';
import { FORMATS, count, allowed } from '../../src/decks.mjs';
import { analyze } from '../../src/tutor.mjs';
import { consistency, consSummary, setDisplayName, cls } from '../../src/konsistenz.mjs';
import { deckSig } from '../../src/startertest.mjs';
import { textHook } from './util.js';
import { store } from './store.js';

export const App = { cards: null, decks: [], lists: null, strings: null, readFor: null, lib: null, byName: null, de: null, deName: null, enByDe: null, lang: store.get('lang', 'de') };

const V = typeof __VERSION__ !== 'undefined' ? '?v=' + __VERSION__ : '';
export async function boot(progress = () => {}) {
  progress('Karten und Decks werden geladen …', 0.2);
  const cardsP = fetchBin('data/cards.dat' + V).then((u) => { progress('Karten werden gelesen …', 0.55); return openCards(u); });
  const dataP = fetchBin('data/decks.dat' + V).then(openData);
  const deP = fetchBin('data/de.dat' + V).then(openData).catch(() => null); // deutsche Kartentexte – fehlen sie, bleibt es englisch
  const [cards, d, de] = await Promise.all([cardsP, dataP, deP]);
  App.cards = cards; App.decks = d.decks; App.lists = d.lists; App.strings = d.strings;
  if (de) { buildDe(de); textHook.fn = (t) => ((t.includes('„') || t.includes('«')) ? loc(t) : t); setDisplayName((code) => nameOf(code)); }
  progress('Fertig', 1);
}

// ---- Formate -------------------------------------------------------------
const M = OcgDuelMode;
export const MODES = {
  goat: { flags: M.MODE_GOAT, scripts: 'goat', emz: false, pzone: false },
  edison: { flags: M.MODE_MR1, scripts: 'edison', emz: false, pzone: false },
  advanced: { flags: M.MODE_MR5, scripts: 'official', emz: true, pzone: true },
  speed: { flags: M.MODE_SPEED, scripts: 'official', emz: false, pzone: false, cols3: true, noM2: true, lp: 4000, hand: 4 },
  genesys: { flags: M.MODE_MR5 & ~(M.EMZONE | M.PZONE | M.SEPARATE_PZONE | M.FSX_MMZONE), scripts: 'official', emz: false, pzone: false },
};
export const FORMAT_INFO = {
  goat: { title: 'Goat', sub: 'April 2005', blurb: 'Das berühmte „Ziegen“-Format: alte Karten, langsame Duelle, große Zauber wie Heavy Storm und Delinquent Duo. Perfekt, um die Grundlagen zu lernen.', icon: '🐐' },
  edison: { title: 'Edison', sub: 'März 2010', blurb: 'Das klassische Format von 2010: Synchro und Fusion gibt es, aber noch kein Xyz und keine Pendel. Viel Taktik, viele Fallen.', icon: '⚡' },
  advanced: { title: 'Advanced', sub: 'Aktuell · TCG / OCG', blurb: 'Das moderne Spiel mit Link, Pendel und Extra-Monsterzonen und der heutigen Verbotsliste. Schnell, kombo-lastig.', icon: '🌀' },
  speed: { title: 'Speed Duell', sub: '4000 LP · 3 Zonen', blurb: 'Die schnelle Kurzform: nur 3 Monster- und 3 Zauber-/Fallenzonen, 4000 Lebenspunkte, 4 Handkarten, kleine Decks (20–30 Karten) und keine zweite Main Phase. Duelle dauern wenige Minuten. Karten-Fähigkeiten (Skills) gibt es hier nicht.', icon: '⚡️' },
  genesys: { title: 'Genesys', sub: '100 Punkte', blurb: 'Alle Karten sind erlaubt – aber jede starke Karte kostet Punkte. Du baust ein Deck mit höchstens 100 Punkten.', icon: '🧬' },
};
/** Verbotslisten im Advanced-Format (Auswahl) */
export const ADV_LISTS = ['tcg', 'ocg', 'none'];
export const LIST_NAME = { tcg: 'TCG', ocg: 'OCG', none: 'Keine Banlist' };
export const fmtOf = (deck) => ({ ...FORMATS[deck.fmt], list: deck.list || FORMATS[deck.fmt].list });
export const fmtById = (id, list) => ({ ...FORMATS[id], list: list || FORMATS[id].list });

export const expand = (l) => l.flatMap(([c, n]) => Array(n).fill(c));

// ---- Eigene Decks ----------------------------------------------------------
export const customDecks = () => store.get('decks', []);
// Decks vom anderen Handy (beim Verbinden im Online-Raum automatisch übertragen) – nutzbar wie eigene, ändern = Kopie in „Meine Decks“
export const PARTNER_GRP = 'Vom anderen Handy';
export const partnerDecks = () => { const r = store.get('partnerDecks', null); return r && Array.isArray(r.decks) ? r.decks.map((d) => ({ ...d, id: 'p-' + d.id, grp: PARTNER_GRP, sub: r.by ? 'von ' + r.by : '', partner: true, status: 'ok', repairs: [] })) : []; };
export const savePartnerDecks = (by, decks) => store.set('partnerDecks', { by, t: Date.now(), decks });
export function saveCustom(deck) {
  const all = customDecks(); const i = all.findIndex((d) => d.id === deck.id);
  const rec = { ...deck, custom: true, grp: 'Meine Decks', updated: Date.now() }; delete rec.tutor;
  if (i >= 0) all[i] = rec; else all.unshift(rec);
  store.set('decks', all); return rec;
}
export function deleteCustom(id) { store.set('decks', customDecks().filter((d) => d.id !== id)); }
export function withTutor(d) {
  if (!d.tutor || !d.tutor.goal) { d.tutor = { ...analyze(d, App.cards, App.strings && App.strings.setname), ...(d.tutor || {}) }; }
  if (d.tutor.cons === undefined) { try { d.tutor.cons = consSummary(consOf(d)); } catch (e) { d.tutor.cons = null; } }
  return d;
}
/** Erlaubte Kopien einer Karte im Format des Decks */
export const limitOf = (deck) => { const f = fmtById(deck.fmt, deck.fmt === 'advanced' ? deck.list : undefined); return (code) => allowed(code, f, App.lists); };
/** Konsistenz-Bewertung eines Decks (null, wenn zu wenige Karten) */
export const consOf = (deck) => consistency(deck, App.cards, App.strings && App.strings.setname, limitOf(deck), stOf(deck));
/** Ergebnis des Starter-Tests (im Spielkern) für genau diese Deckliste: mitgeliefert (fertige Decks) oder in der App getestet */
export function stOf(deck) { try { const sig = deckSig(deck); if (deck.st && deck.st.sig === sig) return deck.st; const m = store.get('st', {}); return m[sig] || null; } catch (e) { return null; } }
export function saveSt(deck, r) {
  const sig = deckSig(deck); const m = store.get('st', {}); m[sig] = { s: r.s, e: r.e, sig, t: Date.now() };
  const keys = Object.keys(m).sort((a, b) => m[b].t - m[a].t); for (const k of keys.slice(60)) delete m[k]; store.set('st', m);
  if (deck.tutor) deck.tutor.cons = undefined; for (const d of App.decks || []) if (d.id === deck.id && d.tutor) d.tutor.cons = undefined;
}
/** Aufbau für den Starter-Test im Worker (Format → Spielmodus, Skripte, Handgröße) */
export function stArgs(deck) {
  const md = MODES[deck.fmt] || MODES.advanced;
  return { deck: { main: deck.main, extra: deck.extra || [] }, flags: md.flags, scripts: md.scripts, hand: md.hand || 5, lp: md.lp || 8000, ms: 1200, skip: (deck.main || []).map(([c]) => c).filter((c) => 'HR'.includes(cls(App.cards.get(c)))) };
}
export function allDecks(fmt) {
  const mine = customDecks().filter((d) => !fmt || d.fmt === fmt).map((d) => ({ ...d, grp: 'Meine Decks', sub: '', status: d.status || 'ok', repairs: d.repairs || [] }));
  const pd = partnerDecks().filter((d) => !fmt || d.fmt === fmt);
  return [...mine, ...pd, ...App.decks.filter((d) => !fmt || d.fmt === fmt)];
}

// ---- Karten-Hilfen -----------------------------------------------------------
export const cardOf = (code) => App.cards.get(code);
const stripName = (n) => (n || '').replace(/\s*\((goat|pre-errata)\)$/i, '');
/** Deutsche Namen und Texte: Die Logik (Tutor, KI, Ziele) rechnet weiter mit dem englischen Original; angezeigt wird Deutsch. */
function buildDe(de) {
  App.de = new Map(); App.deName = new Map(); App.enByDe = new Map();
  for (const k of Object.keys(de)) { const code = +k; App.de.set(code, de[k]); const c = App.cards.get(code); if (!c) continue; const en = stripName(c.name); if (!App.deName.has(en)) { App.deName.set(en, de[k][0]); if (!App.enByDe.has(de[k][0])) App.enByDe.set(de[k][0], en); } }
}
export const useDe = () => App.lang !== 'en' && !!App.de;
/** Anzeigename einer Karte (aus dem englischen Namen) */
export const cleanName = (n) => { const s = stripName(n); if (useDe()) { const g = App.deName.get(s); if (g) return g; } return s; };
export const nameOf = (code) => cleanName(App.cards.get(code)?.name || String(code));
/** Kartentext in der gewählten Sprache */
export const descOf = (c) => { if (!c) return ''; if (useDe()) { const t = App.de.get(c.code); if (t && t[1]) return t[1]; } return c.desc || ''; };
/** Effekttext (strN) einer Karte in der gewählten Sprache */
/** Beschreibungsnummer des Kerns zerlegen: < 10000 = Systemtext, sonst Kartencode << 20 | Nr. (ältere Skripte: Code * 16 + Nr.) */
export function descSplit(desc) {
  const d = Number(desc || 0); if (d < 10000) return null;
  const hi = Math.floor(d / 1048576); if (App.cards.has(hi)) return { code: hi, idx: d % 1048576 };
  return { code: Math.floor(d / 16), idx: d % 16 };
}
/** Gibt es zu diesem Effekt-Kurztext (strN) eine deutsche Fassung? */
export const hasDeStr = (c, i) => { const t = c && App.de && App.de.get(c.code); return !!(t && t[2] && t[2][i]); };
export const strOf = (c, i) => { if (!c) return ''; if (useDe()) { const t = App.de.get(c.code); if (t && t[2] && t[2][i]) return t[2][i]; } return (c.strs && c.strs[i]) || ''; };
/** Englische Namen in „…“ / «…» eines Textes durch die deutschen ersetzen (Tutor-Texte entstehen mit englischen Namen) */
export const loc = (t) => { if (!t || !useDe() || typeof t !== 'string') return t; return t.replace(/([„«])([^“»]{2,80})([“»])/g, (m, a, n, z) => { const g = App.deName.get(n); return g ? a + g + z : m; }); };
/** Suchtext einer Karte: englischer und deutscher Name */
export const searchName = (c) => (c.name + '|' + ((App.deName && App.deName.get(stripName(c.name))) || '')).toLowerCase();
/** Kartennummer, unter der das Bild zu finden ist (Goat-Einträge zeigen auf das Original) */
export const imageId = (code) => { const c = App.cards.get(code); return c && c.alias && code >= 504700000 && code < 504800000 ? c.alias : code; };
export { FORMATS, count };

// ---- Goat-Umrechnung: Originalcode ↔ Goat-Eintrag -------------------------------------------------
let gm = null;
export function goatMaps() { if (!gm) { gm = { to: new Map(), from: new Map() }; for (const c of App.cards.values()) if (c.code >= 504700000 && c.code < 504800000 && c.alias) { gm.to.set(c.alias, c.code); gm.from.set(c.code, c.alias); } } return gm; }
export const toFmtCode = (code, fmt) => (fmt === 'goat' ? goatMaps().to.get(code) ?? code : (goatMaps().from.get(code) ?? code));
export const toPlainCode = (code) => goatMaps().from.get(code) ?? code;
