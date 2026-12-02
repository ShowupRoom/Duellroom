// Spiel-Engines: lokal (Kern im Worker), als Gastgeber (lokal + Weiterleitung) und als Gast (über das Netz)
import { LOC, isPrompt, OcgMessageType as MSG } from '../../src/core.mjs';

export const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev';
/** Ein Kern-Worker mit Aufrufen und Antworten (prog = Zwischenstände einer laufenden Suche) */
function mkWorker() {
  const w = new Worker('worker.js?v=' + VERSION); const waits = new Map(); let seq = 0;
  w.onmessage = (e) => { const d = e.data; if (d.prog) { const x = waits.get(d.prog); if (x && x.prog) x.prog(d.info); return; } const x = waits.get(d.id); if (!x) return; waits.delete(d.id); if (d.err) x.rej(new Error(d.err)); else x.res(d.res); };
  w.onerror = (e) => { for (const x of waits.values()) x.rej(new Error('Spielkern-Fehler: ' + (e.message || e))); waits.clear(); };
  return { w, call: (op, a, prog) => new Promise((res, rej) => { const id = ++seq; waits.set(id, { res, rej, prog }); w.postMessage({ id, op, a }); }) };
}
let main = null;
const M = () => main || (main = mkWorker());
const call = (op, a) => M().call(op, a);
/** Kern schon im Hauptmenü vorladen */
let warm = null;
export const prewarm = () => (warm = warm || call('init', { v: VERSION }).catch((e) => { warm = null; throw e; }));

/** Kombo-Suche für eine Starthand. args = Duell-Aufbau (wie bei create) + goal; opt = { ms, helpers, onProgress(info) } → { rec, board, … } oder null.
 *  Mehrere Worker suchen unabhängig voneinander (verschiedene Zufallsfolgen), das beste Ergebnis gewinnt. */
let searching = null;
/** Dauerhafte Hilfs-Worker (z. B. für den Tutor): bleiben zwischen den Suchen am Leben, damit sie nicht jedes Mal neu laden müssen */
const HELP = [];
export function warmHelpers(n) {
  while (HELP.length < n) { try { const x = mkWorker(); HELP.push({ ...x, ready: x.call('init', { v: VERSION }).catch(() => null) }); } catch (e) { break; } }
  return Promise.all(HELP.slice(0, n).map((x) => x.ready));
}
export async function searchCombo(args, { ms = 15000, helpers = 0, onProgress = () => {}, persist = false, useMain = true, ctl = null } = {}) {
  await prewarm();
  const deadline = Date.now() + ms; const pool = useMain ? [{ call: (op, a, p) => M().call(op, a, p), tmp: null, w: M().w }] : [];
  if (persist) { await warmHelpers(helpers); for (const x of HELP.slice(0, helpers)) pool.push({ call: x.call, tmp: null, w: x.w, ready: x.ready }); }
  else for (let k = 0; k < helpers; k++) { try { const x = mkWorker(); pool.push({ call: x.call, tmp: x.w, w: x.w }); } catch (e) { /* kein weiterer Worker */ } }
  if (!pool.length) pool.push({ call: (op, a, p) => M().call(op, a, p), tmp: null, w: M().w });
  const last = pool.map(() => null); let stopped = false; let bestPlan = null, bestScore = -Infinity, bestBoard = null;
  const merge = () => {
    const f = last.filter(Boolean); if (!f.length) return;
    const top = f.reduce((a, b) => (b.score > a.score ? b : a));
    onProgress({ sims: f.reduce((n, x) => n + x.sims, 0), ms: Math.max(...f.map((x) => x.ms)), score: top.score, board: top.board, base: f[0].base, hand: (f.find((x) => x.hand) || {}).hand, top: (f.find((x) => x.top) || {}).top, left: Math.max(0, deadline - Date.now()), total: ms, workers: f.length, plan: bestPlan, planScore: bestScore, planBoard: bestBoard });
  };
  const mine = { stop: () => { stopped = true; for (const x of pool) x.w.postMessage({ op: 'cancel' }); } };
  searching = mine; if (ctl) ctl.stop = mine.stop;
  const jobs = pool.map((x, k) => (async () => {
    if (x.tmp) await x.call('init', { v: VERSION }); else if (x.ready) await x.ready;
    if (stopped) return null;
    return x.call('search', { ...args, v: VERSION, deadline, rseed: 20260101 + k * 7919 + (args.rseedAdd || 0), worker: k }, (info) => { last[k] = info; if (info.plan && info.score > bestScore) { bestPlan = info.plan; bestScore = info.score; bestBoard = info.board; } merge(); });
  })());
  const out = await Promise.allSettled(jobs);
  for (const x of pool) if (x.tmp) x.tmp.terminate();
  if (searching === mine) searching = null;
  const ok = out.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
  if (!ok.length) { const bad = out.find((r) => r.status === 'rejected'); if (bad && !stopped) throw bad.reason; return null; }
  const best = ok.reduce((a, b) => (b.board.score > a.board.score ? b : a));
  return { ...best, sims: ok.reduce((n, x) => n + x.sims, 0), workers: ok.length };
}
export const stopSearch = () => { if (searching) searching.stop(); };

/** Starter-/Verlängerer-Test eines Decks in einem eigenen Worker (src/startertest.mjs). ctl.stop() bricht ab. → { s, e, ref } */
export async function testDeckStarters(args, { onProgress = () => {}, ctl = null } = {}) {
  const x = mkWorker(); if (ctl) ctl.stop = () => { ctl.stopped = true; x.w.postMessage({ op: 'cancel' }); };
  try { await x.call('init', { v: VERSION }); return await x.call('starters', { ...args, v: VERSION }, onProgress); } finally { x.w.terminate(); }
}

/** Endboard-Wertung wie in Kombo-Suche und Tutor (für Herausforderungen) */
export const scoreSnap = (snap, goal, p = 0) => call('score', { snap, goal, p, v: VERSION });
export class LocalEngine {
  async create(opts) { await prewarm(); await call('create', { ...opts, v: VERSION }); }
  step(resp) { return call('step', resp); }
  destroy() { call('destroy').catch(() => {}); }
}

// ---- Verdeckte Informationen für einen Spieler ausblenden ---------------------------------------------
const FACEUP = 5;
const hideCard = (c) => (c ? { ...c, code: 0, name: '', type: 0, attack: 0, defense: 0, level: 0, rank: 0, attribute: 0, race: 0n, overlayCards: [], targetCards: [], counters: {} } : c);
export function maskSnap(s, v) {
  const o = 1 - v; const P = s.players.map((x) => ({ ...x }));
  const op = P[o];
  op.hand = op.hand.map((c) => (c && !c.isPublic ? hideCard(c) : c));
  op.extra = op.extra.map((c) => (c && !(c.position & FACEUP) ? hideCard(c) : c));
  for (const k of ['mzone', 'szone', 'banished']) op[k] = op[k].map((c) => (c && !(c.position & FACEUP) && !c.isPublic ? hideCard(c) : c)); // „Gedankenlesen“ macht gesetzte Karten offen
  // eigene verdeckt verbannte Karten bleiben sichtbar
  return { ...s, players: P };
}
export function maskEvents(evs, v) {
  const out = [];
  for (const m of evs) {
    if (isPrompt(m)) continue;
    switch (m.type) {
      case MSG.DRAW: out.push(m.player === v ? m : { ...m, drawn: m.drawn.map((d) => ({ ...d, code: (d.position & FACEUP) ? d.code : 0 })) }); break;
      case MSG.MOVE: { const t = m.to; const vis = (t.controller === v && t.location !== LOC.DECK) || (t.position & FACEUP) || t.location === LOC.GRAVE; out.push(vis ? m : { ...m, card: 0 }); break; }
      case MSG.SET: out.push(m.controller === v ? m : { ...m, code: 0 }); break;
      case MSG.SHUFFLE_HAND: case MSG.SHUFFLE_EXTRA: out.push(m.player === v ? m : { ...m, cards: (m.cards || []).map(() => 0) }); break;
      case MSG.CONFIRM_CARDS: if (m.player === v) out.push(m); break;
      case MSG.HINT: if (m.player === undefined || m.player === v) out.push(m); break;
      default: out.push(m);
    }
  }
  return out;
}

// ---- Gastgeber: leitet jeden Schritt (für den Gast maskiert) weiter und wartet auf dessen Antworten -------------
// Robustheit: Antworten des Gasts, die ankommen, bevor der Gastgeber mit seinen Animationen fertig ist, werden aufgehoben (früher gingen sie verloren
// → Hänger). Fehlt eine Antwort trotzdem (Funkloch), schickt der Gastgeber den letzten Schritt alle RESEND ms erneut, der Gast antwortet darauf noch einmal.
export class HostLink {
  static RESEND = 3000;
  constructor(sess, guestSeat) {
    this.s = sess; this.gs = guestSeat; this.seq = 0; this.last = null; this.waiter = null; this.early = null; this.ep = Math.random().toString(36).slice(2, 8); // ep: neue Zählung (Revanche / wiederhergestelltes Duell)
    const take = (seq, resp) => {
      if (resp === undefined || resp === null || seq !== this.seq || !this.last || this.last.r.kind !== 'prompt') return false;
      if (this.waiter) { const w = this.waiter; this.waiter = null; w(resp); } else this.early = { seq, resp };
      return true;
    };
    sess.handle('resp', (m) => { take(m.seq, m.resp); });
    sess.handle('sync', (m) => {
      if (take(m.lastSeq, m.resp)) return;
      if (this.last && (m.lastSeq || 0) !== this.seq) this.s.send(this.last); // Gast hängt hinterher (oder kam neu dazu) → aktuellen Stand schicken
    });
  }
  /** auto = der Gastgeber beantwortet diese Frage des Gasts selbst (nichts zu entscheiden) → der Gast bekommt nur „warten“ */
  forward(st, auto = false) {
    const r = st.r; let rr;
    if (r.kind === 'end') rr = r; else if (r.msg.player === this.gs && !auto) rr = r; else rr = { kind: 'wait', player: r.msg.player };
    this.seq++; this.early = null; this.last = { t: 'step', ep: this.ep, seq: this.seq, r: rr, evs: maskEvents(st.evs, this.gs), snap: maskSnap(st.snap, this.gs) };
    this.s.send(this.last);
  }
  waitResp() {
    if (this.early && this.early.seq === this.seq) { const v = this.early.resp; this.early = null; return Promise.resolve(v); }
    return new Promise((res) => { const t = setInterval(() => { if (this.waiter && this.last) this.s.send(this.last); }, HostLink.RESEND); this.waiter = (v) => { clearInterval(t); res(v); }; });
  }
  abort() { if (this.waiter) { const w = this.waiter; this.waiter = null; w(null); } }
}

// ---- Gast: bekommt Schritte vom Gastgeber, schickt nur eigene Antworten zurück -----------------------------------
export class RemoteEngine {
  static SYNC = 4000;
  constructor(sess) {
    this.s = sess; this.inbox = []; this.waiter = null; this.lastSeq = 0; this.lastResp = null; this.ep = null;
    sess.handle('step', (m) => { if (m.ep && m.ep !== this.ep) { this.ep = m.ep; this.lastSeq = 0; this.lastResp = null; } if (m.seq <= this.lastSeq) { if (m.seq === this.lastSeq && this.lastResp && this.lastResp.seq === m.seq) this.sync(); return; } this.lastSeq = m.seq; this.lastResp = null; this.push(m); }); // doppelter Schritt: Antwort ging wohl verloren → erneut melden
    this.off = sess.on((ev) => { if (ev === 'open') this.sync(); });
  }
  sync() { this.s.send({ t: 'sync', lastSeq: this.lastSeq, resp: this.lastResp && this.lastResp.seq === this.lastSeq ? this.lastResp.resp : null }); }
  push(m) { if (this.waiter) { const w = this.waiter; this.waiter = null; w(m); } else this.inbox.push(m); }
  step(resp) {
    if (resp !== undefined && resp !== null) { this.lastResp = { seq: this.lastSeq, resp }; this.s.send({ t: 'resp', seq: this.lastSeq, resp }); }
    if (this.inbox.length) return Promise.resolve(this.inbox.shift());
    // beim Warten alle 5 s den eigenen Stand melden – der Gastgeber schickt Fehlendes nach bzw. übernimmt eine verlorene Antwort
    return new Promise((r) => { const t = setInterval(() => { if (this.waiter) this.sync(); }, RemoteEngine.SYNC); this.waiter = (v) => { clearInterval(t); r(v); }; });
  }
  abort() { if (this.waiter) { const w = this.waiter; this.waiter = null; w(null); } }
  destroy() { this.abort(); if (this.off) this.off(); }
}
