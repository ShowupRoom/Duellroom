// Alle Link-Monster: in der Extra-Monsterzone (und in einer Hauptmonsterzone) als Tribut für eine Tributbeschwörung anbieten?
// Ausnahmen nur, wenn der Kartentext das Tributieren verbietet („cannot be Tributed“ o. ä.).
import { writeFileSync } from 'node:fs';
import { loadCore, Game, OcgDuelMode, OcgResponseType as R, SelectIdleCMDAction as IA, OcgMessageType as MSG, LOC } from '../src/core.mjs';
import { passiveReply } from '../src/combo.mjs';
import { loadCards, scriptReader, mulberry } from './lib.mjs';
const cards = loadCards(); const lib = await loadCore(); const read = scriptReader('official'); const OUT = process.env.OUT || '.';
const LINK = 0x4000000, SKULL = 70781052, FILL = 11091375;
const links = [...cards.values()].filter((c) => (c.type & LINK) && !c.alias && c.code < 500000000 && !(c.ot & 0x200) && read(`c${c.code}.lua`)).map((c) => c.code).sort((a, b) => a - b);
const NOTRIB = /cannot be Tributed|cannot be used as (a )?Tribute|Tribute Summon|cannot be targeted/i;
const res = { checked: 0, ok: 0, notOffered: [], expected: [], other: [] };
async function one(code, seq) {
  const main = [SKULL, ...Array(39).fill(FILL)];
  const g = await Game.create(lib, { flags: OcgDuelMode.MODE_MR5, decks: [{ main, extra: [code] }, { main: Array(40).fill(FILL), extra: [] }], cards, readScript: read, seed: [BigInt(code), 3n, 5n, 7n], field: [[0, code, LOC.MZONE, seq, 1]], stack: [[SKULL], []], shuffle: true });
  const rnd = mulberry(code); let state = 'idle';
  try {
    for (let i = 0; i < 400; i++) {
      const x = await g.next(); g.events.length = 0; if (x.kind === 'end') break; const m = x.msg;
      if (m.player === 0 && m.type === MSG.SELECT_IDLECMD && state === 'idle') { const k = (m.summons || []).findIndex((o) => o.code === SKULL); if (k < 0) return 'kein Normalbeschwören angeboten'; state = 'sum'; g.respond({ type: R.SELECT_IDLECMD, action: IA.SELECT_SUMMON, index: k }); continue; }
      if (state === 'sum' && m.type === MSG.SELECT_TRIBUTE) return (m.cards || m.selects || []).some((c) => c.code === code && c.location === LOC.MZONE) ? 'ok' : 'fehlt';
      if (state === 'sum' && m.type === MSG.SELECT_IDLECMD) return 'ohne Tribut beschworen?';
      g.respond(passiveReply(m, rnd, cards));
    }
    return 'kein Zug';
  } catch (e) { return 'Fehler ' + String(e.message || e).slice(0, 80); } finally { try { lib.destroyDuel(g.handle); } catch (e) { /* */ } }
}
for (const code of links) {
  for (const seq of [5, 2]) {
    res.checked++; const r = await one(code, seq); const c = cards.get(code);
    if (r === 'ok') res.ok++; else if (r === 'fehlt' || r === 'kein Normalbeschwören angeboten') (NOTRIB.test(c.desc || '') ? res.expected : res.notOffered).push(`${code} ${c.name} [${seq === 5 ? 'EMZ' : 'MMZ'}] ${r}`); else res.other.push(`${code} ${c.name} [${seq}] ${r}`);
  }
}
writeFileSync(`${OUT}/link-tribute.json`, JSON.stringify(res, null, 1));
console.log(`Link-Monster ${links.length}, Fälle ${res.checked}: ok ${res.ok}, laut Text gesperrt ${res.expected.length}, fehlt ohne Grund ${res.notOffered.length}, sonstiges ${res.other.length}`);
for (const l of [...res.notOffered, ...res.other].slice(0, 40)) console.log('  ' + l);
if (res.notOffered.length) process.exit(1);
