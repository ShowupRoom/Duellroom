// Starter-/Verlängerer-Test für alle Decks (src/startertest.mjs) → data/starters.json { deckId: { sig, v, s, e, ref } }
// Nur Decks, deren Liste sich geändert hat (Fingerabdruck), werden neu getestet. Aufruf: node tools/test-starters.mjs [teil] [teile]
// (mehrere Teile parallel, z. B. im CI als Matrix; Ergebnisse je Teil in starters-<teil>.json, Zusammenführen mit --merge)
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { loadCore, OcgDuelMode as M } from '../src/core.mjs';
import { loadCards, scriptReader } from '../test/lib.mjs';
import { testStarters, deckSig, ST_VERSION } from '../src/startertest.mjs';
import { cls } from '../src/konsistenz.mjs';
const OUT = 'data/starters.json'; const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf-8')) : {};
if (process.argv[2] === '--merge') {
  const dir = process.argv[3] || '.'; let n = 0;
  for (const f of readdirSync(dir).filter((f) => /^starters-\d+\.json$/.test(f))) { const part = JSON.parse(readFileSync(dir + '/' + f, 'utf-8')); for (const [k, v] of Object.entries(part)) { old[k] = v; n++; } }
  const decks = JSON.parse(readFileSync('data/decks.json', 'utf-8')); const ids = new Set(decks.map((d) => d.id));
  for (const k of Object.keys(old)) if (!ids.has(k)) delete old[k];
  writeFileSync(OUT, JSON.stringify(old)); console.log(`zusammengeführt: ${n} neu getestet, ${Object.keys(old).length} Decks im Bestand`); process.exit(0);
}
const part = +(process.argv[2] || 0), parts = +(process.argv[3] || 1); const MS = +(process.env.ST_MS || 1200); const LIMIT = +(process.env.ST_LIMIT || 0); const MAXMIN = +(process.env.ST_MAXMIN || 330);
const cards = loadCards(); const lib = await loadCore(); const readScript = scriptReader('official');
const decks = JSON.parse(readFileSync('data/decks.json', 'utf-8'));
const IDS = process.env.ST_IDS ? new Set(process.env.ST_IDS.split(',')) : null;
const todo = decks.filter((d, i) => (IDS ? IDS.has(d.id) : i % parts === part)).filter((d) => { const o = old[d.id]; return !o || o.v !== ST_VERSION || o.sig !== deckSig(d); }).slice(0, LIMIT || undefined);
console.log(`Teil ${part}/${parts}: ${todo.length} Decks zu testen (${MS} ms je Suche)`);
const res = {}; const t0 = Date.now(); const outPart = process.env.ST_OUT || OUT.replace('.json', `-${part}.json`);
for (const d of todo) {
  if (Date.now() - t0 > MAXMIN * 60000) { console.log('Zeitlimit erreicht – Rest beim nächsten Lauf'); break; }
  const t1 = Date.now();
  try {
    const F = { goat: [M.MODE_GOAT, 'goat'], edison: [M.MODE_MR1, 'edison'], speed: [M.MODE_SPEED, 'official', 4, 4000] }[d.fmt] || [M.MODE_MR5, 'official'];
    const r = await testStarters(lib, cards, d, { ms: MS, readScript: F[1] === 'official' ? readScript : scriptReader(F[1]), flags: F[0], hand: F[2] || 5, lp: F[3] || 8000, skip: (c) => 'HR'.includes(cls(cards.get(c))) });
    res[d.id] = { sig: deckSig(d), v: r.v, s: r.s, e: r.e, ref: r.ref };
    const nm = (c) => cards.get(c)?.name; const cnt = (l) => l.reduce((a, c) => a + (d.main.find((x) => x[0] === c)?.[1] || 0), 0);
    console.log(`${d.name} [${d.fmt}]: ${cnt(r.s)} Starter (${r.s.length} Karten), ${cnt(r.e)} Verlängerer – ${Math.round((Date.now() - t1) / 1000)} s · Bezug ${nm(r.ref) || '–'}`);
  } catch (e) { console.log(`${d.name}: Fehler ${String(e.message || e).slice(0, 120)}`); }
  writeFileSync(outPart, JSON.stringify(res));
}
writeFileSync(outPart, JSON.stringify(res));
console.log(`fertig: ${Object.keys(res).length} Decks in ${Math.round((Date.now() - t0) / 60000)} min → ${outPart}`);
process.exit(0);
