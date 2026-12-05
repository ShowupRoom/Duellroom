// Deck teilen: als Link (…?deck=…) über das Teilen-Menü des Handys – die andere öffnet den Link und übernimmt das Deck.
import { h, toast, uid } from './util.js';
import { confirmBox } from './ui.js';
import { saveCustom, count, customDecks, savePartnerDecks, PARTNER_GRP } from './data.js';
import { settings } from './screens.js';
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
// kompakt: Abschnitte als „Code*Anzahl“ – hält den Link kurz
const pack = (L) => (L || []).map(([c, n]) => (n > 1 ? `${c}*${n}` : String(c))).join('.');
const unpack = (s) => (s ? s.split('.').filter(Boolean).map((x) => { const [c, n] = x.split('*'); return [+c, +(n || 1)]; }).filter(([c, n]) => c > 0 && n > 0 && n <= 3) : []);
export function deckLink(d) {
  const o = { n: d.name || 'Deck', f: d.fmt, l: d.list, m: pack(d.main), e: pack(d.extra), s: pack(d.side), by: /^Spieler \d$/.test(settings.names[0] || '') ? '' : (settings.names[0] || '') };
  const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('deck', b64(JSON.stringify(o))); return u.toString();
}
export async function shareDeck(d) {
  const url = deckLink(d); const text = `Mein Deck „${d.name}“ für den Duellraum`;
  try { if (navigator.share) { await navigator.share({ title: d.name, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link kopiert – schick ihn einfach weiter.'); } catch (e) { toast('Teilen nicht möglich.'); }
}
/** beim Start: …?deck=… lesen und nach Rückfrage als eigenes Deck speichern */
export async function readDeckFromUrl(open) {
  let o; try { const q = new URLSearchParams(location.search).get('deck'); if (!q) return false; o = JSON.parse(unb64(q)); } catch (e) { return false; }
  history.replaceState(null, '', location.pathname);
  const d = { name: String(o.n || 'Geteiltes Deck').slice(0, 40), fmt: o.f || 'advanced', list: o.l || (o.f === 'advanced' ? 'tcg' : o.f), main: unpack(o.m), extra: unpack(o.e), side: unpack(o.s) };
  if (!count(d.main)) { toast('Der Deck-Link ist leer oder beschädigt.'); return false; }
  const from = o.by ? ` von ${String(o.by).slice(0, 20)}` : '';
  if (!(await confirmBox(`Deck „${d.name}“${from} übernehmen?`, `${count(d.main)} Karten im Hauptdeck, ${count(d.extra)} im Extradeck. Es wird bei „Meine Decks“ gespeichert.`, 'Übernehmen', 'Nein'))) return false;
  const rec = saveCustom({ ...d, id: uid() }); toast(`„${d.name}“ gespeichert`); if (open) open(rec || d); return true;
}
export const shareBtn = (getDeck, cls = 'btn') => h('button', { class: cls, onclick: () => { const d = getDeck(); if (!d || !count(d.main)) { toast('Das Deck ist noch leer.'); return; } shareDeck(d); } }, '📤 Deck teilen');

// ---- Alle eigenen Decks auf einmal (…?decks=…): z. B. damit die Partnerin die Decks auf ihrem Handy hat -------------------
const packD = (d) => ({ i: d.id, n: d.name || 'Deck', f: d.fmt, l: d.list, m: pack(d.main), e: pack(d.extra), s: pack(d.side) });
export function allDecksLink() {
  const L = customDecks().filter((d) => count(d.main) > 0);
  const o = { by: /^Spieler \d$/.test(settings.names[0] || '') ? '' : (settings.names[0] || ''), d: L.map(packD) };
  const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('decks', b64(JSON.stringify(o))); return { url: u.toString(), n: L.length };
}
export async function shareAllDecks() {
  const { url, n } = allDecksLink(); if (!n) { toast('Du hast noch keine eigenen Decks.'); return; }
  const text = `Meine ${n} Decks für den Duellraum – Link öffnen und übernehmen`;
  try { if (navigator.share) { await navigator.share({ title: 'Meine Decks', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link kopiert – schick ihn einfach weiter.'); } catch (e) { toast('Teilen nicht möglich.'); }
}
/** beim Start: …?decks=… lesen und nach Rückfrage alle übernehmen (gleich heißende Decks werden ersetzt, nicht doppelt angelegt) */
export async function readDecksFromUrl() {
  let o; try { const q = new URLSearchParams(location.search).get('decks'); if (!q) return false; o = JSON.parse(unb64(q)); } catch (e) { return false; }
  history.replaceState(null, '', location.pathname);
  const L = (o.d || []).map((x, k) => ({ id: String(x.i || 'l' + k), name: String(x.n || 'Geteiltes Deck').slice(0, 40), fmt: x.f || 'advanced', list: x.l || (x.f === 'advanced' ? 'tcg' : x.f), main: unpack(x.m), extra: unpack(x.e), side: unpack(x.s) })).filter((d) => count(d.main) > 0);
  if (!L.length) { toast('Der Link enthält keine Decks.'); return false; }
  const from = o.by ? ` von ${String(o.by).slice(0, 20)}` : '';
  if (!(await confirmBox(`${L.length} Decks${from} übernehmen?`, L.map((d) => '• ' + d.name).join('\n') + `\n\nSie erscheinen unter „${PARTNER_GRP}“ und ersetzen die bisher übertragenen Decks${from}.`, 'Übernehmen', 'Nein'))) return false;
  savePartnerDecks(String(o.by || '').slice(0, 20), L);
  toast(`${L.length} Decks gespeichert`, 3000); return true;
}
