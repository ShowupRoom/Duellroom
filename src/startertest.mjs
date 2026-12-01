// Starter- und Verlängerer-Test mit dem echten Spielkern (statt Raten aus dem Kartentext):
//  · 1-Karten-Starter: Hand = diese Karte + 4 Leerkarten. Bringt die Kombo-Suche damit im ersten Zug etwas zustande
//    (mindestens 1 Monster und 1 weitere Karte genutzt, ein Extra-Deck-Monster, oder 2+ weitere Karten aus dem Deck geholt)?
//  · Verlängerer: Hand = bester Starter + diese Karte + 3 Leerkarten. Wird das Ergebnis deutlich besser als mit dem Starter allein?
// Leerkarte = „Crab Turtle“ (Ritualmonster ohne Ritualzauber: kann nicht beschworen werden, taugt nur als Abwurf).
// Der Gegner steht still (keine Unterbrechungen) – gemessen wird, was die Hand allein kann.
import { OcgDuelMode } from './core.mjs';
import { comboSearch } from './combo.mjs';

export const BLANK = 91782219; export const ST_VERSION = 1;
const EXT = 0x40 | 0x2000 | 0x800000 | 0x4000000;
const isExtraT = (t) => !!(t & EXT);
/** Kennzahlen des Endboards: F Monster, X davon aus dem Extra Deck, R genutzte/gewonnene Karten außer der ersten, sc Suchwertung */
export function measure(snap, cards, nIn = 1) {
  const P = snap.players[0]; const own = (l) => (l || []).filter((c) => c && c.code && c.code !== BLANK);
  const mons = own(P.mzone); const X = mons.filter((c) => isExtraT(cards.get(c.code)?.type || 0)).length;
  const tot = mons.length + own(P.szone).length + own(P.hand).length + own(P.grave).length + own(P.banished).length;
  return { F: mons.length, X, R: tot - nIn };
}
export const isStarterM = (m) => !!m && ((m.F >= 1 && m.R >= 1) || m.X >= 1 || m.R >= 2);

/**
 * deck: { main: [[code, n]], extra: [[code, n]] }. o: { readScript, ms (je Suche), stop(), onProgress({done, total, code, kind}) , skip(code) }
 * Rückgabe: { v, s: [Starter-Codes], e: [Verlängerer-Codes], t: { code: {F,X,R,sc} }, ref }
 */
export async function testStarters(lib, cards, deck, o = {}) {
  const ms = o.ms || 1200; const stop = o.stop || (() => false); const prog = o.onProgress || (() => {});
  const flat = (deck.main || []).flatMap(([c, n]) => Array(n).fill(c)); const extra = (deck.extra || []).flatMap(([c, n]) => Array(n).fill(c));
  const codes = [...new Set((deck.main || []).map(([c]) => c))].filter((c) => cards.get(c) && !isExtraT(cards.get(c).type));
  const opp = { main: Array(40).fill(BLANK), extra: [] };
  const HS = o.hand || 5; const fill = (l) => [...l, ...Array(Math.max(0, HS - l.length)).fill(BLANK)].slice(0, HS);
  const run = async (hand0, seed = 3) => {
    const hand = fill(hand0.filter((c) => c !== BLANK));
    const opts = { flags: o.flags ?? OcgDuelMode.MODE_MR5, startingDraw: HS, startingLP: o.lp || 8000, decks: [{ main: [...flat, BLANK, BLANK, BLANK, BLANK, BLANK], extra }, opp], cards, readScript: o.readScript, seed: [5n, 6n, 7n, 8n], stack: [hand, []], shuffle: true };
    const r = await comboSearch(lib, opts, { cards, goal: 'starter', budgetMs: ms, rseed: seed, stop });
    return r && r.snap ? { ...measure(r.snap, cards, hand.filter((c) => c !== BLANK).length), sc: r.board.score } : null;
  };
  const skip = o.skip || (() => false); const t = {}; const s = []; let done = 0;
  const total = codes.length * 2;
  for (const c of codes) {
    if (stop()) break;
    const m = await run([c, BLANK, BLANK, BLANK, BLANK]); t[c] = m; if (isStarterM(m)) s.push(c); prog({ done: ++done, total, code: c, kind: 'starter' });
  }
  // Bezugs-Starter: der mit der besten Wertung (am häufigsten gespielt bei Gleichstand)
  const cnt = new Map((deck.main || []).map(([c, n]) => [c, n]));
  const ref = s.slice().sort((a, b) => (t[b].sc - t[a].sc) || ((cnt.get(b) || 0) - (cnt.get(a) || 0)))[0] || null;
  const e = [];
  if (ref) {
    const base = t[ref];
    for (const c of codes) {
      if (stop()) break; if (c === ref) { prog({ done: ++done, total, code: c, kind: 'ext' }); continue; }
      if (skip(c)) { prog({ done: ++done, total, code: c, kind: 'ext' }); continue; }
      const m = await run([ref, c, BLANK, BLANK, BLANK]); prog({ done: ++done, total, code: c, kind: 'ext' });
      if (!m) continue; t[c] = { ...(t[c] || {}), eF: m.F, eX: m.X, eR: m.R, esc: m.sc };
      // besser als der Starter allein: mehr Monster / Extra-Deck-Monster oder klar bessere Wertung
      if (m.F > base.F || m.X > base.X || m.sc >= base.sc + 10) e.push(c);
    }
  }
  return { v: ST_VERSION, s, e: e.filter((c) => !s.includes(c)), t, ref, ms };
}
/** Fingerabdruck des Decks (nur Hauptdeck + Extra Deck zählen) */
export function deckSig(deck) { const f = (l) => (l || []).map(([c, n]) => c + 'x' + n).sort().join(','); return f(deck.main) + '|' + f(deck.extra); }
