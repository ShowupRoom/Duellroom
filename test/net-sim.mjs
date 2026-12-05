// Online-Protokoll unter Stress: echter Spielkern, Gastgeber (HostLink) und Gast (RemoteEngine) wie im Duell-Ablauf von app/src/duel.js,
// dazwischen ein simuliertes Netz mit Verzögerung, verlorenen Nachrichten und kurzen Verbindungsabbrüchen. Beide Seiten spielen Zufallszüge.
// Prüft: Kein Duell bleibt hängen (Stillstand > Grenze), und ohne Verluste braucht es nie ein erneutes Senden.  Aufruf: node test/net-sim.mjs (SRC setzen)
import { loadCore, Game, OcgDuelMode, randomResponse, OcgMessageType as MSG, OcgResponseType as R } from '../src/core.mjs';
import { loadCards, scriptReader, presets, deckCodes, mulberry } from './lib.mjs';
import { HostLink, RemoteEngine } from '../app/src/engine.js';

const cards = loadCards(); const lib = await loadCore(); const P = presets(); const readScript = scriptReader('official');
HostLink.RESEND = 400; RemoteEngine.SYNC = 500;
const enc = (o) => JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? { $b: String(v) } : v));
const dec = (s) => JSON.parse(s, (k, v) => (v && typeof v === 'object' && typeof v.$b === 'string' && Object.keys(v).length === 1 ? BigInt(v.$b) : v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// wie autoAnswer in app/src/prompts.js
const autoAnswer = (msg) => (msg.type === MSG.SELECT_CHAIN ? (!msg.forced && !(msg.selects && msg.selects.length) ? { type: R.SELECT_CHAIN, index: null } : null) : msg.type === MSG.SORT_CARD || msg.type === MSG.SORT_CHAIN ? { type: R.SORT_CARD, order: null } : null);

/** zwei verbundene Sitzungen (gleiche Schnittstelle wie Session in app/src/net.js: handle, on, send, Warteschlange bei getrennter Verbindung) */
function pair(rnd, o) {
  const mk = () => ({ handlers: new Map(), listeners: new Set(), queue: [], chain: Promise.resolve(), sent: 0, handle(t, f) { this.handlers.set(t, f); }, on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }, emit(ev) { for (const f of [...this.listeners]) f(ev); } });
  const a = mk(), b = mk(); a.peer = b; b.peer = a; let up = true; let epoch = 0;
  for (const s of [a, b]) s.send = (m) => {
    s.sent++; if (m.t === 'step' && s === a) a.resends = (a.resends || 0) + (a.seen && a.seen.has(m.ep + ':' + m.seq) ? 1 : 0); if (m.t === 'step' && s === a) (a.seen = a.seen || new Set()).add(m.ep + ':' + m.seq);
    if (!up) { s.queue.push(m); return false; }
    const data = enc(m); const ep = epoch; const lostMsg = rnd() < o.drop; const d = o.delay(rnd);
    s.chain = s.chain.then(() => sleep(d)).then(() => { if (lostMsg || ep !== epoch || !up) return; const x = dec(data); const h = s.peer.handlers.get(x.t); if (h) h(x); });
    return true;
  };
  const cut = async (ms) => { up = false; epoch++; await sleep(ms); up = true; for (const s of [a, b]) { s.emit('open'); for (const m of s.queue.splice(0)) s.send(m); } };
  return { a, b, cut };
}

async function duel(seed, o) {
  const rnd = mulberry(seed); const net = pair(mulberry(seed * 7 + 1), o);
  const decks = P; const da = decks[seed % decks.length], db = decks[(seed * 5 + 3) % decks.length];
  const g = await Game.create(lib, { flags: OcgDuelMode.MODE_MR5, decks: [deckCodes(da), deckCodes(db)], cards, readScript, seed: [BigInt(seed), 2n, 3n, 4n] });
  const gs = 1; const host = new HostLink(net.a, gs); const guest = new RemoteEngine(net.b);
  let last = Date.now(), maxGap = 0, steps = 0, done = false, end = null; const LIMIT = o.limit;
  const tick = () => { const n = Date.now(); maxGap = Math.max(maxGap, n - last); last = n; };
  const hostLoop = (async () => {
    let resp;
    while (!done) {
      if (resp !== undefined && resp !== null) g.respond(resp); resp = undefined;
      const r = await g.next(); const st = { r, evs: g.events.splice(0), snap: g.snapshot() }; g.errors.length = 0; tick(); steps++;
      const auto = r.kind !== 'end' && r.msg.player === gs ? autoAnswer(r.msg) : null;
      host.forward(st, !!(o.hostAuto && auto));
      await sleep(o.present(rnd)); // Animationen beim Gastgeber
      if (r.kind === 'end' || steps > LIMIT) { end = r; done = true; break; }
      if (r.msg.player === gs) { if (o.hostAuto && auto) { resp = auto; continue; } resp = await host.waitResp(); if (resp === null) return; continue; }
      resp = autoAnswer(r.msg) || (await sleep(o.think(rnd)), randomResponse(r.msg, rnd, { cards }));
    }
  })();
  const guestLoop = (async () => {
    let resp; const grnd = mulberry(seed + 99);
    while (!done) {
      const st = await guest.step(resp); resp = undefined; if (!st || done) return;
      await sleep(o.present(grnd)); // Animationen beim Gast
      const r = st.r; if (r.kind === 'end') return; if (r.kind === 'wait') continue;
      resp = autoAnswer(r.msg) || (await sleep(o.think(grnd)), randomResponse(r.msg, grnd, { cards }));
    }
  })();
  const cuts = (async () => { while (!done && o.cutEvery) { await sleep(o.cutEvery * (0.5 + rnd())); if (!done) await net.cut(300 + rnd() * 1200); } })();
  const watch = (async () => { while (!done) { await sleep(200); if (Date.now() - last > o.stall) { done = 'hang'; host.abort(); guest.abort(); } } })();
  await hostLoop.catch((e) => { done = 'err ' + e.message; }); done = done || true; guest.abort(); await Promise.all([guestLoop, cuts, watch]);
  try { lib.destroyDuel(g.handle); } catch (e) { /* */ }
  return { seed, ok: done === true, why: done, steps, maxGap, resends: net.a.resends || 0, end: end && end.kind };
}

let fail = 0;
const fast = { delay: (r) => 5 + r() * 40, present: (r) => r() * 60, think: (r) => r() * 30, limit: 700 };
const runs = [
  ['ohne Verluste, Gastgeber antwortet Leeres selbst', { ...fast, drop: 0, hostAuto: true, stall: 6000, resend: 3000 }, [1, 2, 3, 4], (x) => x.resends === 0 && x.maxGap < 2500],
  ['ohne Verluste, alte Ablaufweise (Gast antwortet alles)', { ...fast, drop: 0, hostAuto: false, stall: 6000, resend: 3000 }, [5, 6], (x) => x.resends === 0 && x.maxGap < 2500],
  ['5 % Verluste + Abbrüche', { ...fast, drop: 0.05, hostAuto: true, cutEvery: 4000, stall: 6000 }, [7, 8, 9, 10], () => true],
  ['20 % Verluste', { ...fast, drop: 0.2, hostAuto: true, stall: 8000 }, [11, 12], () => true],
];
for (const [name, o, seeds, extra] of runs) {
  HostLink.RESEND = o.resend || 400; RemoteEngine.SYNC = (o.resend || 400) + 100; // ohne Verluste: langsames Nachsenden – ein Nachsenden wäre dann ein Hänger
  const res = await Promise.all(seeds.map((s) => duel(s, o)));
  for (const x of res) { const good = x.ok && extra(x); if (!good) fail++; console.log(`${good ? 'OK    ' : 'FEHLER'} ${name} · Seed ${x.seed}: ${x.steps} Schritte, Ende ${x.end || '–'}, längste Pause ${x.maxGap} ms, erneut gesendet ${x.resends}${x.ok ? '' : ' · ' + x.why}`); }
}
console.log(fail ? `${fail} Fehler` : 'Alles in Ordnung'); process.exit(fail ? 1 : 0);
