// Neuigkeiten je Aktualisierung → data/changes.json (die App zeigt sie nach dem Update als Meldung und unter „Info“).
// Vergleicht mit dem letzten Stand (data/known.json): neue Karten (davon Spoiler), geänderte Banlists, neue offizielle
// deutsche Texte, neu per KI übersetzte Karten und die App-Änderungen (Commit-Betreffe seit dem letzten Stand).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { loadCards } from '../test/lib.mjs';
const KNOWN = 'data/known.json', OUT = 'data/changes.json';
const cards = loadCards(); const de = JSON.parse(readFileSync('data/de.json', 'utf-8')); const lists = JSON.parse(readFileSync('data/lists.json', 'utf-8'));
const RUSH = 0x200, PRE = 0x100, SKILL = 0x8000000, TOKEN = 0x4000;
const play = [...cards.values()].filter((c) => !(c.ot & RUSH) && !(c.type & (SKILL | TOKEN)) && c.code < 500000000 && !c.alias);
const codes = play.map((c) => c.code).sort((a, b) => a - b);
const listHash = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, createHash('sha1').update(JSON.stringify(v.map || v)).digest('hex').slice(0, 12)]));
const noOff = play.filter((c) => !de[c.code] || de[c.code][3]).map((c) => c.code); const aiSet = play.filter((c) => de[c.code] && de[c.code][3]).map((c) => c.code);
const git = (cmd) => { try { return execSync(cmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
const sha = git('git rev-parse HEAD');
const changes = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf-8')) : [];
const now = new Date().toISOString().slice(0, 10); const entry = { id: now + '-' + (sha || 'x').slice(0, 7), date: now };
if (!existsSync(KNOWN)) {
  // erster Lauf: alle aktuellen Spoiler-Karten als Start-Übersicht
  entry.first = true; entry.added = play.filter((c) => c.ot & PRE).map((c) => c.code); entry.spoiler = entry.added.length; entry.ai = aiSet.length;
} else {
  const k = JSON.parse(readFileSync(KNOWN, 'utf-8')); const old = new Set(k.codes);
  entry.added = codes.filter((c) => !old.has(c)); entry.spoiler = entry.added.filter((c) => cards.get(c).ot & PRE).length;
  entry.lists = Object.keys(listHash).filter((l) => k.lists && k.lists[l] && k.lists[l] !== listHash[l]);
  const nowOff = new Set(play.filter((c) => de[c.code] && !de[c.code][3]).map((c) => c.code)); entry.de = (k.noOff || []).filter((c) => nowOff.has(c));
  const oldAi = new Set(k.ai || []); entry.ai = aiSet.filter((c) => !oldAi.has(c)).length;
  if (k.sha && sha && k.sha !== sha) entry.app = git(`git log --no-merges --format=%s ${k.sha}..${sha}`).split('\n').filter((s) => s && !/^Automatische Aktualisierung/.test(s)).slice(0, 12);
}
for (const f of ['added', 'lists', 'de', 'app']) if (entry[f] && !entry[f].length) delete entry[f];
if (!entry.ai) delete entry.ai; if (!entry.spoiler) delete entry.spoiler;
const has = entry.added || entry.lists || entry.de || entry.app || entry.ai;
if (has) { changes.unshift(entry); writeFileSync(OUT, JSON.stringify(changes.slice(0, 40))); }
writeFileSync(KNOWN, JSON.stringify({ codes, lists: listHash, noOff, ai: aiSet, sha }));
console.log(has ? `Neuigkeiten: ${entry.added ? entry.added.length + ' neue Karten' : ''} ${entry.lists ? 'Banlists ' + entry.lists.join(',') : ''} ${entry.de ? entry.de.length + ' offiziell deutsch' : ''} ${entry.ai ? entry.ai + ' KI-übersetzt' : ''} ${entry.app ? entry.app.length + ' App-Änderungen' : ''}` : 'Keine Neuigkeiten');
if (!existsSync(OUT)) writeFileSync(OUT, '[]');
