// Beispiel-Screenshots (Full Art) von der Live-Seite – läuft im CI (dort sind die Kartenbilder erreichbar). Aufruf: node tools/shots/fullart.cjs <ausgabeordner>
const { chromium } = require('playwright'); const OUT = process.argv[2] || 'shots'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'https://showuproom.github.io/Duellroom/';
const wait = (p, ms) => p.waitForTimeout(ms);
async function imgs(p, max = 40000) { const t = Date.now(); while (Date.now() - t < max) { const r = await p.evaluate(() => { const l = [...document.querySelectorAll('.screen:last-of-type img')].filter((i) => i.offsetParent); return [l.filter((i) => i.classList.contains('ok')).length, l.length]; }); if (r[1] && r[0] >= r[1] - 1) return; await wait(p, 800); } }
(async () => { const b = await chromium.launch();
  for (const [tag, vp, deck] of [['quer-heilige-ungeheuer', { width: 932, height: 430 }, 'own-sacred-beast'], ['hoch-heilige-ungeheuer', { width: 430, height: 932 }, 'own-sacred-beast']]) {
    const ctx = await b.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    await ctx.addInitScript(() => { localStorage.setItem('dr.onb.done', '"pro"'); localStorage.setItem('dr.ins.seen', 'true'); localStorage.setItem('dr.news.seen', '"x"'); localStorage.setItem('dr.fullart', 'true'); });
    const p = await ctx.newPage(); await p.goto(URL); await p.waitForFunction(() => document.body.dataset.done, null, { timeout: 120000 }); await wait(p, 2000);
    await p.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));
    const ids = await p.evaluate(() => window.__app.decks.filter((d) => d.grp === 'Dennis’ Decks').map((d) => d.id)); console.log(ids);
    const id = ids.includes(deck) ? deck : ids[0];
    await p.evaluate((id) => { const d = window.__app.decks.find((x) => x.id === id); window.__nav.go('duel', { fmt: d.fmt, list: 'none', mode: 'solo', test: true, players: [{ name: 'Dennis', deck: d }, { name: 'Cata', deck: d }], human: [true, false], lp: 8000, tutor: false }); }, id);
    for (let i = 0; i < 40; i++) { if (await p.evaluate(() => window.__duel && window.__duel.pending && window.__duel.pending.kind === 'idle')) break; await p.locator('.modal .btn').last().click({ force: true, timeout: 300 }).catch(() => {}); await wait(p, 300); }
    // ein paar Monster aufs Feld, damit man Feldkarten sieht
    for (let k = 0; k < 3; k++) { const ok = await p.evaluate(() => { const D = window.__duel; const a = [...D.acts.values()].flat().find((x) => x && (x.kind === 'summon' || x.kind === 'special')); if (a) { D.answer(a.resp); return true; } return false; }); if (!ok) break; await wait(p, 2500); for (let i = 0; i < 10; i++) { if (await p.evaluate(() => window.__duel.pending && window.__duel.pending.kind === 'idle')) break; await p.locator('.modal .btn').last().click({ force: true, timeout: 300 }).catch(() => {}); await wait(p, 400); } }
    await p.locator('.screen.duel .hc').first().click({ force: true }).catch(() => {}); await imgs(p); await wait(p, 1500);
    await p.screenshot({ path: `${OUT}/${tag}.png` });
    // Deckansicht
    await p.evaluate((id) => { const d = window.__app.decks.find((x) => x.id === id); window.__nav.go('deckhub'); }, id); await wait(p, 1500);
    await ctx.close();
  }
  // Deck-Editor mit Kartenliste
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  await ctx.addInitScript(() => { localStorage.setItem('dr.onb.done', '"pro"'); localStorage.setItem('dr.ins.seen', 'true'); localStorage.setItem('dr.news.seen', '"x"'); localStorage.setItem('dr.fullart', 'true'); });
  const p = await ctx.newPage(); await p.goto(URL); await p.waitForFunction(() => document.body.dataset.done, null, { timeout: 120000 }); await wait(p, 2000);
  await p.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));
  await p.evaluate(() => { const d = window.__app.decks.find((x) => /dark|magier/i.test(x.name) && x.grp === 'Dennis’ Decks') || window.__app.decks.find((x) => x.grp === 'Dennis’ Decks'); window.__nav.go('editor', { deck: { ...d, custom: false } }); }).catch((e) => console.log('Editor', e.message));
  await wait(p, 2500); await imgs(p); await wait(p, 1500); await p.screenshot({ path: `${OUT}/deckbau.png` });
  await b.close(); })();
