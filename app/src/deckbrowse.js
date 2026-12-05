// Deck-Auswahl im Master-Duel-Stil: Kacheln mit Kartenbild, eine Werkzeugzeile (Suche + Aufklappmenüs statt Wischleisten).
// Genutzt von „Deck wählen“ (screens.decks), der Deck-Werkstatt (md.js) und der Liste eigener Decks im Editor.
import { h, clear } from './util.js';
import { withTutor, imageId } from './data.js';
import { wantImage } from './cards.js';
import { store } from './store.js';

// ---- Aufklappmenü (auch für andere Bildschirme nutzbar) ------------------------------------------------------------
let openPop = null;
export function closePop() { if (openPop) { openPop.remove(); openPop = null; } }
try { addEventListener('popstate', closePop); addEventListener('hashchange', closePop); } catch (e) { /* kein Browser */ }
/** Menü unter `anchor` öffnen; build(box, close, refill) füllt es. Nochmal auf denselben Knopf tippen schließt es. */
export function popMenu(anchor, build, { wide = false, letters = false } = {}) {
  if (openPop) { const same = openPop._a === anchor; closePop(); if (same) return; }
  const box = h('div', { class: 'pop-b' + (wide ? ' wide' : '') + (letters ? ' letters' : '') }); const shade = h('div', { class: 'pop', onpointerdown: (e) => { if (e.target === shade) { e.preventDefault(); closePop(); } } }, box); shade._a = anchor; openPop = shade;
  const fill = () => { clear(box); build(box, closePop, fill); };
  fill(); document.body.append(shade);
  const r = anchor.getBoundingClientRect(); const W = Math.min(wide ? 520 : 340, innerWidth - 16); box.style.width = W + 'px';
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - W - 8)) + 'px';
  const below = innerHeight - r.bottom - 12, above = r.top - 12;
  if (below >= 220 || below >= above) { box.style.top = (r.bottom + 6) + 'px'; box.style.maxHeight = below + 'px'; } else { box.style.bottom = (innerHeight - r.top + 6) + 'px'; box.style.maxHeight = above + 'px'; }
  return { close: closePop, refill: fill };
}
export const popSec = (title, ...kids) => h('div', { class: 'pop-s' }, title ? h('div', { class: 'pop-t' }, title) : null, h('div', { class: 'pop-c' }, kids));
/** Zeile im Menü (große Tippfläche) */
export const popRow = (label, on, onclick, note) => h('button', { class: 'pop-r' + (on ? ' on' : ''), onclick }, h('span', { class: 'pop-rl' }, label), note != null ? h('span', { class: 'pop-rn' }, note) : null, on ? h('i', null, '✓') : null);

// ---- Kachel --------------------------------------------------------------------------------------------------------
export function deckArt(d) { const t = withTutor(d).tutor; return (t.keys?.bosses?.[0]) || (t.keys?.starters?.[0]) || d.main[0]?.[0]; }
const stat = (d) => { const s = store.get('stats', {})[d.id]; return s ? `${s.w}–${s.l}` : ''; };
const lazy = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { lazy.unobserve(e.target); const im = e.target; wantImage(im, 'crop', +im.dataset.code); } }, { rootMargin: '300px' }) : null;
export function deckTile(d, onclick) {
  const t = withTutor(d).tutor; const art = deckArt(d); const cons = t.cons; const own = d.custom || d.partner || d.grp === 'Dennis’ Decks';
  const im = h('img', { alt: '', draggable: 'false', 'data-code': art || '' });
  if (art) { if (lazy) lazy.observe(im); else wantImage(im, 'crop', art); }
  const k = cons ? h('span', { class: 'dt-k ' + (cons.s >= 72 ? 'ok' : cons.s >= 50 ? 'warn' : 'bad'), title: 'Konsistenz: wie oft die Starthand das Deck ins Laufen bringt (0–100)' }, h('i', { style: `--v:${cons.s}%` }), '🎯 ' + cons.s) : null;
  return h('button', { class: 'dk-tile' + (own ? ' own' : ''), onclick, title: d.name },
    h('div', { class: 'dt-art' }, im, h('span', { class: 'dt-ph' }, (d.name || '?').slice(0, 1)), own ? h('span', { class: 'dt-own' }, d.custom ? '★ Eigenes' : d.partner ? '★ ' + ((d.sub || '').replace(/^von /, '') || 'Partner') : '★ Dennis') : null, stat(d) ? h('span', { class: 'dt-wl', title: 'Siege–Niederlagen' }, stat(d)) : null),
    h('div', { class: 'dt-i' }, h('div', { class: 'dt-n' }, d.name), h('div', { class: 'dt-s' }, [d.sub && d.sub.replace(/^\d /, '').length > 1 ? d.sub.replace(/^\d /, '') : null, t.style].filter(Boolean).join(' · ') || ' '),
      h('div', { class: 'dt-b' }, k, d.fmt === 'advanced' && d.list === 'none' ? h('span', { class: 'dt-tag' }, 'ohne Banlist') : null)));
}

// ---- Liste mit Werkzeugzeile -------------------------------------------------------------------------------------------
/**
 * @param o { groups: string[] (Reihenfolge), decks: () => Deck[], key: string (merkt Gruppe/Sortierung), open(d), lead?: () => Node[] (Knöpfe vor der Suche),
 *            tools?: () => Node[] (Knöpfe nach der Suche), note?(grp) => Node, empty?(grp, q) => string, prefer?: string[] }
 */
export function deckBrowser(o) {
  const mem = store.get('dkb.' + o.key, {}); let q = '', grp = mem.grp || null, sub = null, sortBy = mem.sort || 'name';
  const top = h('div', { class: 'dk-top dkb' }), body = h('div', { class: 'body dkb-body' });
  const groupsNow = (decks) => o.groups.filter((g) => (o.always || []).includes(g) || decks.some((d) => d.grp === g));
  const save = () => store.set('dkb.' + o.key, { grp, sort: sortBy });
  const render = () => {
    clear(top); const decks = o.decks(); const groups = groupsNow(decks);
    if (!groups.includes(grp)) grp = (o.prefer || []).find((g) => groups.includes(g) && decks.some((d) => d.grp === g)) || groups[0];
    const n = (g) => decks.filter((d) => d.grp === g).length;
    const subs = [...new Set(decks.filter((d) => d.grp === grp).map((d) => d.sub).filter(Boolean))].sort(); const letters = subs.every((x) => x.replace(/^\d /, '').length <= 1);
    const gBtn = h('button', { class: 'dkb-dd', onclick: (e) => popMenu(e.currentTarget, (box, close) => box.append(popSec('Deck-Gruppe', groups.map((g) => popRow(g, g === grp, () => { grp = g; sub = null; q = ''; save(); close(); render(); }, n(g)))))) }, h('span', { class: 'dkb-l' }, grp), h('span', { class: 'dkb-n' }, n(grp)), h('b', null, '▾'));
    const sBtn = !q && subs.length > 1 ? h('button', { class: 'dkb-dd' + (sub ? ' on' : ''), onclick: (e) => popMenu(e.currentTarget, (box, close) => box.append(popSec(letters ? grp + ' – Anfangsbuchstabe' : grp + ' – Unterart', popRow('Alle', !sub, () => { sub = null; close(); renderList(); paintSub(); }, n(grp)), subs.map((s) => popRow(s.replace(/^\d /, ''), sub === s, () => { sub = s; close(); renderList(); paintSub(); }, decks.filter((d) => d.grp === grp && d.sub === s).length)))), { wide: subs.length > 14, letters }) }, h('span', { class: 'dkb-l' }, sub ? sub.replace(/^\d /, '') : letters ? 'A–Z' : 'Alle Unterarten'), h('b', null, '▾')) : null;
    const paintSub = () => { if (sBtn) { sBtn.classList.toggle('on', !!sub); sBtn.firstChild.textContent = sub ? sub.replace(/^\d /, '') : letters ? 'A–Z' : 'Alle Unterarten'; } };
    const SORT = [['name', 'Name (A–Z)'], ['cons', '🎯 Konsistenz'], ['played', 'Zuletzt gespielt']];
    const oBtn = h('button', { class: 'dkb-dd dkb-ic', title: 'Sortieren', onclick: (e) => popMenu(e.currentTarget, (box, close) => box.append(popSec('Sortieren', SORT.map(([k, t]) => popRow(t, sortBy === k, () => { sortBy = k; save(); close(); renderList(); }))))) }, '⇅');
    const search = h('input', { class: 'search dkb-q', type: 'search', placeholder: `🔍 Deck suchen (${decks.length})`, value: q, oninput: (e) => { q = e.target.value; renderList(); } });
    top.append(h('div', { class: 'dkb-row' }, ...(o.lead ? o.lead() : []), search, gBtn, sBtn, oBtn, ...(o.tools ? o.tools() : [])));
    renderList();
  };
  const renderList = () => {
    clear(body); const decks = o.decks(); const played = store.get('played', {});
    let list = q ? decks.filter((d) => (d.name + ' ' + (d.sub || '') + ' ' + (d.grp || '')).toLowerCase().includes(q.toLowerCase())).slice(0, 150) : decks.filter((d) => d.grp === grp && (!sub || d.sub === sub));
    if (sortBy === 'cons') list = [...list].sort((a, b) => ((withTutor(b).tutor.cons?.s ?? -1) - (withTutor(a).tutor.cons?.s ?? -1)));
    else if (sortBy === 'played') list = [...list].sort((a, b) => ((played[b.id] || 0) - (played[a.id] || 0)) || a.name.localeCompare(b.name, 'de'));
    else list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const note = !q && o.note ? o.note(grp) : null;
    body.append(h('div', { class: 'wrap col' }, note, q ? h('div', { class: 'muted small' }, `${list.length} Treffer in allen Gruppen`) : null,
      list.length ? h('div', { class: 'dk-tiles' }, list.map((d) => deckTile(d, () => o.open(d)))) : h('div', { class: 'muted', style: 'text-align:center;padding:30px' }, o.empty ? o.empty(grp, q) : 'Nichts gefunden.')));
  };
  return { top, body, render, renderList, get grp() { return grp; } };
}
/** beim Duellstart aufrufen, damit „Zuletzt gespielt“ sortieren kann */
export function markPlayed(d) { if (!d || !d.id) return; const p = store.get('played', {}); p[d.id] = Date.now(); store.set('played', p); }
export { imageId };
