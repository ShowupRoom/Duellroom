// Neuigkeiten nach jeder Aktualisierung (data/changes.json, im CI erzeugt von tools/changes.mjs):
// Meldung beim Start, wenn es etwas Neues gibt, und die Seite „Neuigkeiten & neue Karten“ (Einstellungen → Info, Hauptmenü).
import { h, clear } from './util.js';
import { App, nameOf, cleanName } from './data.js';
import { cardEl } from './cards.js';
import { openModal, showCard } from './ui.js';
import { go, screens, back } from './nav.js';
import { store } from './store.js';

let cache = null;
export async function loadNews() {
  if (cache) return cache;
  try { const r = await fetch('data/changes.json?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) cache = await r.json(); } catch (e) { /* offline */ }
  if (!Array.isArray(cache)) cache = store.get('news.cache', []) || []; else store.set('news.cache', cache.slice(0, 15));
  return cache;
}
const fmtDate = (d) => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };
const LIST_DE = { tcg: 'TCG', ocg: 'OCG', goat: 'Goat', edison: 'Edison', speed: 'Speed Duel', genesys: 'Genesys' };
const known = (code) => App.cards && App.cards.has(code);
/** Kurzfassung einer Aktualisierung in Zeilen */
function lines(e) {
  const out = [];
  if (e.first) out.push(`🆕 Übersicht aller aktuellen Spoiler-Karten: ${e.added.length}`);
  else if (e.added) out.push(`🆕 ${e.added.length} neue Karte${e.added.length > 1 ? 'n' : ''}${e.spoiler ? ` (davon ${e.spoiler} Spoiler/Vorab)` : ''}`);
  if (e.lists) out.push(`📜 Banlist aktualisiert: ${e.lists.map((l) => LIST_DE[l] || l).join(', ')}`);
  if (e.de) out.push(`🇩🇪 ${e.de.length} Karte${e.de.length > 1 ? 'n' : ''} jetzt mit offiziellem deutschem Text`);
  if (e.ai) out.push(`🇩🇪 ${e.ai} Karte${e.ai > 1 ? 'n' : ''} vorläufig ins Deutsche übersetzt (KI, bis der offizielle Text kommt)`);
  return out;
}
function cardGrid(codes, max = 60) {
  const list = codes.filter(known); const shown = list.slice(0, max);
  const grid = h('div', { class: 'nw-grid' }, shown.map((c) => h('button', { class: 'nw-c', onclick: () => showCard(c) }, cardEl(c, { cls: 'sm' }), h('span', { class: 'nw-n' }, cleanName(nameOf(c))))));
  if (list.length <= max) return grid;
  const more = h('button', { class: 'btn sm', onclick: () => { more.replaceWith(cardGrid(list.slice(max), 1e4)); } }, `+ ${list.length - max} weitere anzeigen`);
  return h('div', null, grid, h('div', { style: 'text-align:center;margin-top:8px' }, more));
}
function entryBody(e) {
  return h('div', { class: 'nw-b' }, lines(e).map((t) => h('div', { class: 'nw-l' }, t)),
    e.app ? h('div', { class: 'nw-app' }, h('div', { class: 'nw-t' }, '🛠 Verbesserungen an der App'), h('ul', null, e.app.map((s) => h('li', null, s)))) : null,
    e.added ? h('div', null, h('div', { class: 'nw-t' }, e.first ? 'Spoiler-Karten (antippen für Text)' : 'Neue Karten (antippen für Text)'), cardGrid(e.added)) : null,
    e.de && e.de.length ? h('div', null, h('div', { class: 'nw-t' }, 'Jetzt offiziell auf Deutsch'), cardGrid(e.de, 24)) : null);
}
function entryEl(e, open = false) {
  const body = entryBody(e);
  return h('details', { class: 'nw-e panel', open }, h('summary', null, h('b', null, fmtDate(e.date)), h('span', { class: 'muted small' }, ' · ' + (lines(e)[0] || (e.app ? 'App verbessert' : '')))), body);
}
/** beim Start: Meldung, wenn eine neuere Aktualisierung da ist als die zuletzt gesehene */
export async function checkNews() {
  const list = await loadNews(); if (!list.length) return; const seen = store.get('news.seen', '');
  const fresh = []; for (const e of list) { if (e.id === seen) break; fresh.push(e); }
  if (!fresh.length) return; store.set('news.seen', list[0].id);
  const sum = { added: [], spoiler: 0, lists: new Set(), de: [], ai: 0, app: [] };
  for (const e of fresh) { if (e.added) sum.added.push(...e.added); sum.spoiler += e.spoiler || 0; (e.lists || []).forEach((l) => sum.lists.add(l)); if (e.de) sum.de.push(...e.de); sum.ai += e.ai || 0; if (e.app) sum.app.push(...e.app); }
  const e = { date: fresh[0].date, first: fresh.some((x) => x.first), added: sum.added.length ? [...new Set(sum.added)] : null, spoiler: sum.spoiler, lists: sum.lists.size ? [...sum.lists] : null, de: sum.de.length ? sum.de : null, ai: sum.ai, app: sum.app.length ? [...new Set(sum.app)].slice(0, 10) : null };
  const m = openModal({ title: '🆕 Duellraum wurde aktualisiert', cls: 'tall', body: h('div', { class: 'nw' }, h('p', { class: 'muted small', style: 'margin:0 0 8px' }, `Stand ${fmtDate(e.date)}${fresh.length > 1 ? ` · ${fresh.length} Aktualisierungen seit deinem letzten Besuch` : ''}`), entryBody(e)),
    footer: [h('button', { class: 'btn ghost', onclick: () => { m.close(); go('news'); } }, 'Alle Neuigkeiten'), h('button', { class: 'btn pri', onclick: () => m.close() }, 'Alles klar')] });
}
screens.news = () => {
  const root = h('div', { class: 'screen md-pg' }, h('div', { class: 'hd' }, h('button', { class: 'ibtn', onclick: () => back(), 'aria-label': 'Zurück' }, '←'), h('h2', null, 'Neuigkeiten', h('div', { class: 'sub' }, 'neue Karten, Banlists, deutsche Texte und App-Änderungen'))));
  const body = h('div', { class: 'body' }, h('div', { class: 'wrap col' }, h('div', { class: 'muted', style: 'text-align:center;padding:20px' }, 'Wird geladen …'))); root.append(body);
  loadNews().then((list) => { clear(body); body.append(h('div', { class: 'wrap col nw' }, h('p', { class: 'muted small', style: 'margin:0 2px' }, 'Karten, Skripte und Banlists werden alle 3 Tage automatisch aus Project Ignis aktualisiert. Karten ohne offiziellen deutschen Text bekommen vorläufig eine KI-Übersetzung (in der Kartenansicht markiert); sobald der offizielle Text erscheint, wird er übernommen.'),
    list.length ? list.map((e, i) => entryEl(e, i === 0)) : h('div', { class: 'muted', style: 'text-align:center;padding:20px' }, 'Noch keine Neuigkeiten – die erste erscheint nach der nächsten automatischen Aktualisierung.'))); });
  return root;
};
