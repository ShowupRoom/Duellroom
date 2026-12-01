// Anzeige der Konsistenz: Wert, Kennzahlen, Erklärungen (Deck-Ansicht und Editor)
import { h, clear } from './util.js';
import { stOf, saveSt, stArgs, nameOf } from './data.js';
import { testDeckStarters } from './engine.js';

const pct = (x) => Math.round(x * 100) + '%';
const bar = (label, value, text, good, hint) => h('div', { class: 'cons-row' },
  h('div', { class: 'cons-rl' }, h('span', null, label), h('b', null, text)),
  h('div', { class: 'cons-bar' }, h('i', { class: good ? 'g' : 'b', style: `width:${Math.max(2, Math.round(value * 100))}%` })),
  hint ? h('div', { class: 'small muted' }, hint) : null);

/** Der Block mit Score, Balken und Hinweisen (c = Ergebnis von consistency()) */
export function consBlock(c) {
  const list = (items, cls, ic) => items && items.length ? h('ul', { class: 'cons-l ' + cls }, items.map((t) => h('li', null, h('span', null, ic), ' ' + t))) : null;
  return h('div', { class: 'cons' },
    h('div', { class: 'cons-top' }, h('div', { class: 'cons-score ' + c.tone }, String(c.score)), h('div', { class: 'grow' }, h('div', { class: 'cons-lab' }, c.label), h('div', { class: 'small muted' }, 'Konsistenz von 0 bis 100 – wie zuverlässig dein Deck in einen brauchbaren Zug kommt'))),
    bar(c.tested ? '1-Karten-Starter in der Starthand' : 'Starter in der Starthand', c.p5, pct(c.p5), c.p5 >= 0.9, `${c.strong} ${c.tested ? '1-Karten-Starter (im Spielkern getestet)' : 'Starter/Zugkarten (geschätzt)'} bei ${c.N} Karten · mit 6 Karten (als Zweiter) ${pct(c.p6)}`),
    c.tested ? bar('Starter + Verlängerer', c.pExt, pct(c.pExt), c.pExt >= 0.6, `${c.ext} Verlängerer – Hände, die mehr als einen Grundzug schaffen`) : null,
    bar('Brick-Risiko', c.brick, pct(c.brick), c.brick <= 0.05, 'Hand ohne eine einzige Karte, die dein Spiel startet'),
    bar('Tote Karten (2+ schwere Monster)', c.dead2, pct(c.dead2), c.dead2 <= 0.1, c.bosses ? `${c.bosses} schwere Monster im Hauptdeck` : 'keine schweren Monster im Hauptdeck'),
    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px;margin:6px 0' }, h('span', { class: 'chip' }, `${c.N} Karten`), h('span', { class: 'chip' }, `${c.handtraps} Handtraps`), c.nEngines ? h('span', { class: 'chip' }, c.nEngines === 1 ? 'Engine: ' + c.engines[0] : `${c.nEngines} Engines`) : h('span', { class: 'chip' }, 'keine feste Engine')),
    list(c.good, 'good', '✓'), list(c.warn, 'warn', '⚠'), list(c.notes, 'note', 'ℹ'),
    h('details', { class: 'small muted' }, h('summary', null, 'So wird gerechnet'), h('p', null, c.tested ? 'Im Spielkern getestet: Jede Karte wurde allein mit 4 Leerkarten in den ersten Zug geschickt (die Kombo-Suche spielt dabei viele Varianten durch, der Gegner stört nicht). Bringt sie dabei mindestens 1 Monster und eine weitere Karte ins Spiel, ein Extra-Deck-Monster oder 2+ weitere Karten aus dem Deck, ist sie ein 1-Karten-Starter. Verlängerer: Karten, die zusammen mit dem besten Starter ein klar besseres Ergebnis bringen. Daraus wird genau berechnet, wie oft sie in den ersten 5 Karten vorkommen. Dazu kommen: tote schwere Monster, Deckgröße (40 ist ideal), Starter in voller Anzahl und Engine-Passung. Grenzen: Der Test spielt nur deinen ersten Zug ohne Gegenwehr – Decks, die als Zweiter oder in der Battle Phase arbeiten, wirken schwächer, als sie sind.' : 'Geschätzt aus dem Kartentext: Starter sind Karten, die selbst suchen oder Monster ins Spiel bringen (auch Zauber, die beschwören), dazu Zugkarten. Aus der Anzahl im Deck wird genau berechnet, wie oft sie in den ersten 5 Karten vorkommen. Dazu kommen: tote schwere Monster, Deckgröße (40 ist ideal), Starter in voller Anzahl und Engine-Passung. Genauer wird es mit dem Test im Spielkern (Knopf unten).')));
}

export const consChip = (cons) => (cons ? h('span', { class: 'chip ' + (cons.s >= 72 ? 'ok' : cons.s >= 50 ? 'warn' : 'bad'), title: 'Konsistenz (0–100)' }, 'K ' + cons.s) : null);

/** Starter-Test im Spielkern: Knopf + Fortschritt + Ergebnis (Liste der 1-Karten-Starter und Verlängerer). onDone() zeichnet neu. */
export function consTester(deck, onDone) {
  const box = h('div', { class: 'cons-test' }); const st = stOf(deck); let ctl = null;
  const nm = (c) => nameOf(c); const n = (c) => (deck.main.find((x) => x[0] === c) || [0, 0])[1];
  const names = (l) => l.slice().sort((a, b) => n(b) - n(a)).map((c) => `${nm(c)} ${n(c)}×`).join(', ');
  const paint = (msg) => {
    clear(box);
    if (st && !msg) box.append(h('div', { class: 'small' }, h('b', null, '🧪 Im Spielkern getestet. '), 'Jede Karte wurde allein (mit 4 Leerkarten) gespielt; zählt sie als Starter, kommt sie ohne Hilfe in einen Zug. Verlängerer machen den Zug mit einem Starter zusammen stärker.'),
      h('div', { class: 'small', style: 'margin-top:6px' }, h('b', null, `1-Karten-Starter (${st.s.reduce((a, c) => a + n(c), 0)}): `), st.s.length ? names(st.s) : 'keine'),
      h('div', { class: 'small', style: 'margin-top:4px' }, h('b', null, `Verlängerer (${st.e.reduce((a, c) => a + n(c), 0)}): `), st.e.length ? names(st.e) : 'keine'));
    else if (!msg) box.append(h('div', { class: 'small muted' }, 'Bewertung bisher geschätzt (aus dem Kartentext). Genauer: jede Karte im Spielkern testen – welche ist wirklich ein 1-Karten-Starter, welche ein Verlängerer? Dauert etwa 1–2 Minuten.'));
    if (msg) box.append(msg);
    else box.append(h('button', { class: 'btn sm ' + (st ? '' : 'pri'), style: 'margin-top:8px', onclick: run }, st ? '🧪 Neu testen' : '🧪 Starter & Verlängerer testen'));
  };
  const run = async () => {
    const bar = h('i', { class: 'g', style: 'width:2%' }); const txt = h('div', { class: 'small muted' }, 'Spielkern startet …');
    paint(h('div', null, h('div', { class: 'cons-bar' }, bar), txt, h('button', { class: 'btn sm ghost', style: 'margin-top:6px', onclick: () => ctl && ctl.stop && ctl.stop() }, 'Abbrechen')));
    ctl = {}; const a = stArgs(deck);
    try {
      const r = await testDeckStarters(a, { ctl, onProgress: (p) => { bar.style.width = Math.max(2, Math.round((p.done / p.total) * 100)) + '%'; txt.textContent = `${p.kind === 'starter' ? 'Starter' : 'Verlängerer'}-Test: ${nm(p.code)} (${p.done}/${p.total})`; } });
      if (r && r.s && (r.s.length || r.e.length || r.ref !== undefined) && !(ctl.stopped)) { saveSt(deck, r); onDone && onDone(); return; }
      paint(h('div', { class: 'small muted' }, 'Test abgebrochen.'));
    } catch (e) { paint(h('div', { class: 'small warn' }, 'Test fehlgeschlagen: ' + String(e.message || e).slice(0, 120))); }
    setTimeout(() => paint(), 2500);
  };
  paint(); return box;
}
