// Deutsche Texte für Karten ohne offizielle Übersetzung (vor allem Spoiler-/Vorab-Karten) – per KI (GitHub Models), im CI.
// Ergebnis: data/de-ai.json { code: [Name, Text, [Effekttexte]] }. Offizielle deutsche Texte (build-de.mjs) haben immer Vorrang;
// sobald es sie gibt, wird der KI-Eintrag hier gelöscht. Ohne Token / bei Fehlern passiert nichts (Karte bleibt englisch).
// Stil und Begriffe: Beispiele aus den offiziellen deutschen Texten (gleicher Archetyp + feste Musterkarten) gehen mit in die Anfrage.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { SRC, loadCards } from '../test/lib.mjs';
const { Database } = createRequire(import.meta.url)('node-sqlite3-wasm');
const OUT = 'data/de-ai.json'; const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_MODELS_TOKEN; const MAX = +(process.env.DE_MAX || 400); const BATCH = 8;
const MODELS = (process.env.DE_MODEL || 'openai/gpt-4.1,openai/gpt-4.1-mini,openai/gpt-4o-mini').split(',');
const ai = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf-8')) : {};
const path = SRC + '/de-db/locales/de-DE/cards.cdb'; const off = new Map();
if (existsSync(path)) { const db = new Database(path, { readOnly: true }); for (const r of db.all('select id,name,desc from texts')) if (r.name && r.name.trim()) off.set(r.id, [r.name.trim(), (r.desc || '').replace(/\r/g, '')]); db.close(); }
const cards = loadCards(); const RUSH = 0x200, TOKEN_T = 0x4000, SKILL = 0x8000000;
// offiziell übersetzt → KI-Eintrag weg
let pruned = 0; for (const k of Object.keys(ai)) if (off.has(+k) || (cards.get(+k)?.alias && off.has(cards.get(+k).alias))) { delete ai[k]; pruned++; }
const todo = [...cards.values()].filter((c) => !(c.ot & RUSH) && !(c.type & SKILL) && c.code < 500000000 && !off.has(c.code) && !(c.alias && off.has(c.alias)) && !ai[c.code] && (c.desc || '').trim()).sort((a, b) => a.code - b.code);
console.log(`Ohne offizielles Deutsch: ${todo.length} neu zu übersetzen, ${Object.keys(ai).length} schon per KI, ${pruned} jetzt offiziell`);
// Musterkarten (offizielle Übersetzungen) für Stil/Begriffe
const SAMPLES = [14558127, 97268402, 24224830, 60643553, 83764718, 27204311, 65741786, 81439173].filter((k) => off.has(k) && cards.get(k));
const bySet = new Map(); for (const c of cards.values()) { if (!off.has(c.code) || !(c.setcodes || []).length) continue; for (const s of setcodes(c)) { if (!bySet.has(s)) bySet.set(s, []); const a = bySet.get(s); if (a.length < 4) a.push(c.code); } }
function setcodes(c) { return (c.setcodes || []).map(Number); }
const strsOf = (c) => (c.strs || []).map((s) => s || '');
async function ask(batch) {
  const ex = new Set(SAMPLES.slice(0, 4)); for (const c of batch) for (const s of setcodes(c)) for (const k of bySet.get(s) || []) if (ex.size < 12) ex.add(k);
  const exTxt = [...ex].map((k) => { const c = cards.get(k); const d = off.get(k); return `EN: ${c.name}\n${c.desc}\nDE: ${d[0]}\n${d[1]}`; }).join('\n---\n');
  const input = Object.fromEntries(batch.map((c) => [c.code, { name: c.name, desc: c.desc, str: strsOf(c).some(Boolean) ? strsOf(c) : undefined }]));
  const sys = 'Du übersetzt Yu-Gi-Oh!-Kartentexte ins Deutsche, exakt im Stil und mit den festen Begriffen der offiziellen deutschen Karten (Konami). '
    + 'Halte dich streng an die Beispiele: z. B. „Spezialbeschwörung“, „als Spezialbeschwörung beschwören“, „Friedhof“, „verbannen“, „Spielzug“, „Main Phase“, „Battle Phase“, „Damage Step“, „wähle … als Ziel“, „Du kannst diesen Effekt von „X“ nur einmal pro Spielzug verwenden.“, „Schnelleffekt“, ATK/DEF, Stufe, Rang, Link-, Xyz-, Synchro-, Fusions-, Ritual-, Pendel-. '
    + 'Kartennamen in Anführungszeichen „…“ auf Deutsch, wenn es den offiziellen deutschen Namen in den Beispielen gibt, sonst sinnvoll übersetzen; Archetyp-Namen wie in den Beispielen (oft bleiben sie englisch). '
    + 'Behalte Zeilenumbrüche, Aufzählungszeichen (●) und Satzbau-Struktur (Doppelpunkt = Kosten/Bedingung, Semikolon = Ziel) bei. Antworte NUR mit JSON: {"<code>": {"name": "...", "desc": "...", "str": ["..."]}} – "str" nur, wenn im Eingang vorhanden, gleiche Länge, leere Einträge leer lassen.';
  const body = { messages: [{ role: 'system', content: sys }, { role: 'user', content: `Offizielle Beispiele:\n${exTxt}\n\nÜbersetze:\n${JSON.stringify(input)}` }], temperature: 0.2, response_format: { type: 'json_object' } };
  for (const model of MODELS) {
    for (let t = 0; t < 3; t++) {
      const r = await fetch('https://models.github.ai/inference/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json', Accept: 'application/json', 'X-GitHub-Api-Version': '2022-11-28' }, body: JSON.stringify({ ...body, model }) }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
      if (r.ok) { const txt = await r.text(); try { const j = JSON.parse(txt); return JSON.parse(j.choices[0].message.content); } catch (e) { console.log(`  ${model}: keine gültige Antwort (${(r.headers?.get?.('content-type') || '')}) ${txt.slice(0, 160)}`); break; } }
      const msg = (await r.text()).slice(0, 200); console.log(`  ${model}: HTTP ${r.status} ${msg}`);
      if (r.status === 429) { const w = Math.min(60, +(r.headers?.get?.('retry-after') || 20)); if (w > 50) break; await new Promise((res) => setTimeout(res, w * 1000)); continue; }
      break;
    }
  }
  return null;
}
let done = 0, fail = 0;
if (!TOKEN) console.log('Kein Token – keine KI-Übersetzung (Karten bleiben englisch)');
else for (let i = 0; i < Math.min(todo.length, MAX); i += BATCH) {
  const batch = todo.slice(i, i + BATCH); const res = await ask(batch);
  if (!res) { fail += batch.length; if (fail >= 3 * BATCH && !done) { console.log('Abbruch: KI nicht erreichbar'); break; } continue; }
  for (const c of batch) { const t = res[c.code] || res[String(c.code)]; if (!t || !t.name || !t.desc) { fail++; continue; } const st = Array.isArray(t.str) ? t.str.map((s) => String(s || '')) : []; ai[c.code] = [String(t.name).trim(), String(t.desc).replace(/\r/g, ''), st]; done++; }
  writeFileSync(OUT, JSON.stringify(ai)); process.stdout.write(`  ${done} übersetzt\r`);
}
writeFileSync(OUT, JSON.stringify(ai));
console.log(`KI-Übersetzung: ${done} neu, ${fail} fehlgeschlagen, insgesamt ${Object.keys(ai).length}`);
