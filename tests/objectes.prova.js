/**
 * Verificació amb navegador dels objectes i l'inventari.
 * Ús: CV_MODE=local CV_PORT=4363 node server/index.js &  ;  node tests/objectes.prova.js [base]
 * Fa una partida de debò, recull un objecte d'una prestatgeria, obre l'inventari
 * i fa servir farmaciola / llanterna / munició. Captures a tests/informes/captures/objectes-*.png
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
// Sense argument: arrenca el servidor dins d'aquest procés (CV_MODE=local, port 4364)
// i així la prova pot posar vida baixa i objectes a l'inventari de debò.
let sales = null;
if (!process.argv[2]) {
  process.env.CV_MODE = 'local';
  process.env.CV_PORT = '4364';
  require('../server/index.js').servidor.listen(4364, '127.0.0.1');
  sales = require('../server/sales');
}
const B = process.argv[2] || 'http://127.0.0.1:4364';
const DIR = path.join(__dirname, 'informes', 'captures');
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (r, c) => fetch(`${B}${r}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then((x) => x.json());

(async () => {
  delete process.env.DISPLAY;
  fs.mkdirSync(DIR, { recursive: true });
  if (sales) await dorm(2000);
  const { codi } = await post('/api/nit', { segons_nit: 900 });
  await post('/api/nit/uneix', { codi, rol: 'direccio', nom: 'Pau' });
  await post('/api/nit/comenca', { codi, rol: 'direccio' });
  await post('/api/nit/segueix', { codi, rol: 'direccio' });
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 720 }, locale: 'ca-ES' });
  await ctx.addInitScript(() => { localStorage.setItem('codi-vermell-veu', 'no'); });
  const pag = await ctx.newPage();
  const errors = [];
  pag.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  pag.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  pag.on('response', async (r) => { if (/objecte/.test(r.url()) && r.request().method() === 'POST') console.log('  <-', r.url().split('/').pop(), r.status(), (await r.text()).slice(0, 110)); });
  await pag.goto(`${B}/nit-prova.html?codi=${codi}&rol=direccio`, { waitUntil: 'domcontentloaded' });
  await pag.waitForFunction(() => window.__NIT?.inv?.cat && window.__NIT.fase === 'nit', null, { timeout: 60000 }).catch(async (e) => { console.log('ERRORS', errors, await pag.evaluate(() => ({ n: !!window.__NIT, f: window.__NIT?.fase, c: !!window.__NIT?.inv?.cat, api: !!window.__NIT?.api, base: window.__NIT?.api?.base, inv: Object.keys(window.__NIT?.inv || {}), motor: !!window.__NIT?.motor }))); throw e; });
  await dorm(1500);
  const info = await pag.evaluate(() => ({ items: window.__NIT.inv.items.size, fase: window.__NIT.fase, v: window.__NIT.vista.objectes.length }));
  console.log('inici', JSON.stringify(info));

  // Es posa davant d'una prestatgeria amb objectes visibles i la mira.
  const col = await pag.evaluate(() => {
    const n = window.__NIT; const its = [...n.inv.items.values()].map((i) => i.dades).filter((o) => o.y > 0.3);
    const o = its[0];
    const m = n.inv.cat.mobles.find((q) => Math.hypot(q.x - o.x, q.z - o.z) < 0.9);
    // davant del moble, a 1,4 m, mirant-lo
    const fx = -Math.sin(m.gir); const fz = -Math.cos(m.gir);
    const x = m.x + fx * 1.5; const z = m.z + fz * 1.5;
    n.motor.situa(x, z, m.gir + Math.PI);
    return { o, m, x, z };
  });
  console.log('objectiu', JSON.stringify(col.o), col.m.id);
  await pag.evaluate(() => { window.__NIT.motor.inclinacio = 0.0; });
  await dorm(1200);
  await pag.screenshot({ path: path.join(DIR, 'objectes-01-prestatgeria.png') });
  await pag.evaluate(() => fetch('/api/nit/onsoc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codi: window.__NIT.codi, rol: 'direccio', x: window.__NIT.motor.camera.position.x, z: window.__NIT.motor.camera.position.z, sala: 'X' }) }));
  await dorm(600);
  const cand = await pag.evaluate(() => window.__NIT.inv.candidat);
  console.log('candidat E', JSON.stringify(cand));
  await pag.screenshot({ path: path.join(DIR, 'objectes-02-E.png') });

  // Agafa tot el que té l'estanteria a l'abast (acostant-se al més proper cada cop).
  for (let k = 0; k < 4; k++) {
    const c = await pag.evaluate(() => {
      const n = window.__NIT; const it = [...n.inv.items.values()].map((i) => i.dades)
        .filter((o) => Math.hypot(o.x - n.motor.camera.position.x, o.z - n.motor.camera.position.z) < 2.3)[0];
      if (!it) return null;
      const p = n.motor.camera.position;
      n.motor.gir = Math.atan2(-(it.x - p.x), -(it.z - p.z));
      return it;
    });
    if (!c) break;
    await dorm(700);
    await pag.keyboard.press('KeyE');
    await dorm(900);
  }
  const inv = await pag.evaluate(() => window.__NIT.inv.inv);
  console.log('inventari', JSON.stringify(inv));
  await pag.screenshot({ path: path.join(DIR, 'objectes-03-agafat-ma.png') });

  await pag.keyboard.down('Tab');
  await dorm(500);
  await pag.screenshot({ path: path.join(DIR, 'objectes-04-tab.png') });
  await pag.keyboard.up('Tab');

  if (sales) {
    const p = sales.carrega(codi).partida;
    const invS = p.obj.inv.direccio;
    invS.length = 0;
    invS.push({ tipus: 'farmaciola', n: 2 }, { tipus: 'llanterna', n: 1 }, { tipus: 'municio', n: 1 }, { tipus: 'radio', n: 1 });
    p.jugs.direccio.vida = 25;
    p.jugs.direccio.pistola = { municio: 1 };
    await pag.waitForFunction(() => window.__NIT.inv.inv.length === 4 && window.__NIT.inv.inv[0].tipus === 'farmaciola', null, { timeout: 20000 });
    await pag.keyboard.press('Digit1');
    await dorm(300);
    await pag.keyboard.press('KeyR'); // farmaciola
    await dorm(900);
    console.log('vida després de la farmaciola', p.jugs.direccio.vida, '(esperat 85)');
    await pag.screenshot({ path: path.join(DIR, 'objectes-05-us-farmaciola.png') });
    await pag.keyboard.press('Digit2');
    await pag.keyboard.press('KeyR'); // llanterna
    await dorm(2500);
    await pag.evaluate(() => { window.__NIT.motor.inclinacio = 0; });
    await pag.screenshot({ path: path.join(DIR, 'objectes-06-llanterna.png') });
    console.log('efectes', JSON.stringify(await pag.evaluate(() => window.__NIT.inv.efectes)));
    await dorm(1500);
    await pag.keyboard.press('Digit2'); // la ranura 2 és ara la munició (llanterna gastada)
    await pag.keyboard.press('KeyR');
    await dorm(900);
    console.log('munició', p.jugs.direccio.pistola.municio, '(esperat 7)');
    p.zombis = [{ id: 'zt', x: 8, z: 8, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], espera: 0, cd: 0, atordit: 0, naix: 0, repath: 0, rot: 0 }];
    await dorm(1500);
    await pag.keyboard.press('Digit2'); // ràdio
    await pag.keyboard.press('KeyR');
    await dorm(1500);
    await pag.screenshot({ path: path.join(DIR, 'objectes-07-radio.png') });
    console.log('inventari final', JSON.stringify(await pag.evaluate(() => window.__NIT.inv.inv)));
  }

  // Efectes de debò: dona objectes via servidor (proves) i fes-los servir.
  const r = await pag.evaluate(async () => {
    const n = window.__NIT;
    return fetch('/api/nit/usa-objecte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codi: n.codi, rol: 'direccio', tipus: 'farmaciola' }) }).then((x) => x.json());
  });
  console.log('farmaciola sense tenir/ja bé →', JSON.stringify(r));
  fs.writeFileSync(path.join(DIR, 'objectes-errors.json'), JSON.stringify(errors, null, 1));
  console.log('errors de pàgina:', errors.length, errors.slice(0, 3));
  await nav.close();
  if (sales) process.exit(0);
})().catch((e) => { console.error('FALLA', e); process.exit(1); });
