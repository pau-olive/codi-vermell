/**
 * Verificació final del client contra el servidor REAL (en procés), amb Chromium:
 *   A. agafar i llançar un objecte (E i X),
 *   B. infecció de sales (C netejar, B sellar),
 *   C. minijoc d'equip amb DOS humans (tots dos obren el minijoc d'una situació).
 * Captures a tests/informes/captures/final-*.png. Surt amb codi 1 si alguna cosa falla.
 *
 *   node tests/e2e/verificacio-final.js
 */
'use strict';
process.env.CV_MODE = 'local';
delete process.env.DISPLAY;
const path = require('path');
const { chromium } = require('@playwright/test');
const { servidor } = require('../../server/index.js');
const sales = require('../../server/sales');
const S = require('../../server/situacions-nit');
const CAP = path.join(__dirname, '..', 'informes', 'captures');
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
let B;
let fallades = 0;
const prova = (nom, cond, detall = '') => { if (cond) console.log(`\x1b[32m✓\x1b[0m ${nom}`); else { fallades++; console.log(`\x1b[31m✗\x1b[0m ${nom} ${detall}`); } };

const post = async (ruta, cos) => (await fetch(B + ruta, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cos || {}) })).json();
const vista = async (codi, rol) => (await fetch(`${B}/api/nit?codi=${codi}&rol=${rol}`)).json();

async function obre(browser, codi, rol) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 }, locale: 'ca-ES' });
  await ctx.addInitScript(() => localStorage.setItem('codi-vermell-cine', 'nit-2026-10'));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { fallades++; console.log('  ERR pàgina', rol, String(e).slice(0, 200)); });
  await p.goto(`${B}/nit-prova.html?codi=${codi}&rol=${rol}&auto=0`);
  await p.waitForFunction(() => !!window.__NIT?.motor && !!window.__NIT.vista, null, { timeout: 180000 });
  await p.evaluate(() => {
    const l = document.querySelector('.nit-llenc');
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
  });
  return p;
}
const aNit = async (p) => {
  await p.waitForFunction(() => window.__NIT.fase === 'nit' || window.__NIT.fase === 'cinematica', null, { timeout: 60000 });
  if (await p.evaluate(() => window.__NIT.fase === 'cinematica')) { await p.keyboard.press('Space'); }
  await p.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 60000 });
};
const mira = (p, x, z, tx, tz) => p.evaluate(({ x, z, tx, tz }) => {
  const j = window.__NIT; j.motor.situa(x, z, Math.atan2(-(tx - x), -(tz - z)));
}, { x, z, tx, tz });

async function main() {
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  B = `http://127.0.0.1:${servidor.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=egl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });

  /* ---------------------------------------------------- A: objectes */
  {
    const { codi } = await post('/api/nit', { segons_nit: 200, llavor: 31 });
    await post('/api/nit/uneix', { codi, rol: 'direccio', nom: 'A' });
    const p = await obre(browser, codi, 'direccio');
    await post('/api/nit/comenca', { codi, rol: 'direccio' });
    await aNit(p);
    const sala = sales.carrega(codi); sala.partida.zombis = [];
    await dorm(1500);
    let v = await vista(codi, 'direccio');
    const lliures = (v.objectes || []).filter((o) => !o.tancat);
    prova('A · hi ha objectes a terra o a les prestatgeries', lliures.length > 0, `(${(v.objectes || []).length} en total)`);
    if (lliures.length) {
      const o = lliures[0];
      await mira(p, o.x + 1.2, o.z, o.x, o.z);
      await p.evaluate(({ x, z }) => { window.__FALSA = null; fetch; }, { x: o.x, z: o.z });
      await dorm(1200);
      await p.screenshot({ path: path.join(CAP, 'final-A1-objecte.png') });
      await p.keyboard.press('KeyE');
      await dorm(1800);
      v = await vista(codi, 'direccio');
      const agafat = !(v.objectes || []).some((q) => q.id === o.id) || (v.jo?.inventari || []).length > 0;
      prova('A · E agafa l\'objecte', agafat);
      await p.screenshot({ path: path.join(CAP, 'final-A2-agafat.png') });
      let resp = null;
      p.on('response', async (r) => { if (r.url().includes('/llanca-objecte')) resp = r.status(); });
      await p.keyboard.press('KeyX');
      await dorm(2000);
      prova('A · X llança l\'objecte (POST llanca-objecte)', resp === 200, `estat ${resp}`);
      await p.screenshot({ path: path.join(CAP, 'final-A3-llancat.png') });
    }
    await p.context().close();
  }

  /* ---------------------------------------------------- B: infecció */
  {
    const { codi } = await post('/api/nit', { segons_nit: 200, llavor: 32 });
    await post('/api/nit/uneix', { codi, rol: 'direccio', nom: 'B' });
    const p = await obre(browser, codi, 'direccio');
    await post('/api/nit/comenca', { codi, rol: 'direccio' });
    await aNit(p);
    await p.evaluate(() => { window.__NIT.inf3d.fixa({ urgencies: 2.2 }, true); window.__NIT.motor.situa(-20, -4, 0); });
    await dorm(2500);
    await p.screenshot({ path: path.join(CAP, 'final-B1-infectada.png') });
    await p.keyboard.down('KeyC');
    await dorm(400);
    prova('B · mantenir C neteja (netejant)', await p.evaluate(() => !!window.__NIT.inf3d.netejant));
    await p.keyboard.up('KeyC');
    prova('B · deixar C atura la neteja', await p.evaluate(() => !window.__NIT.inf3d.netejant));
    let sellada = null;
    p.on('response', (r) => { if (/sella|infeccio/.test(r.url())) sellada = r.status(); });
    await p.keyboard.press('KeyB');
    await dorm(1500);
    await p.screenshot({ path: path.join(CAP, 'final-B2-sellar.png') });
    prova('B · B no peta (resposta del servidor o sense porta propera)', sellada == null || sellada < 500, `estat ${sellada}`);
    await p.context().close();
  }

  /* ----------------------------- C: minijoc d'equip amb 2 humans */
  {
    const { codi } = await post('/api/nit', { segons_nit: 200, llavor: 33 });
    for (const r of ['direccio', 'infermeria']) await post('/api/nit/uneix', { codi, rol: r, nom: r });
    const [p1, p2] = await Promise.all([obre(browser, codi, 'direccio'), obre(browser, codi, 'infermeria')]);
    await post('/api/nit/comenca', { codi, rol: 'direccio' });
    await aNit(p1); await aNit(p2);
    const sala = sales.carrega(codi); sala.partida.zombis = [];
    const sit = S.afegeix(sala.partida, 'evacuacio-urgent', { surt: 0, caduca: 150, sala: 'urgencies' });
    let v;
    for (let i = 0; i < 30; i++) { v = await vista(codi, 'direccio'); if (v.situacions?.some((x) => x.id === sit.id && x.estat === 'activa')) break; await dorm(400); }
    const sv = v.situacions?.find((x) => x.id === sit.id);
    prova('C · la situació d\'equip és activa', !!sv);
    if (sv) {
      await mira(p1, sv.x + 1.5, sv.z, sv.x, sv.z);
      await mira(p2, sv.x - 1.5, sv.z, sv.x, sv.z);
      await dorm(1800);
      await p1.screenshot({ path: path.join(CAP, 'final-C1-situacio.png') });
      for (const [nom, q] of [['A', p1], ['B', p2]]) {
        q.on('response', async (r) => { if (r.url().includes('/minijoc/')) console.log('   ', nom, r.url().split('/api/nit')[1], r.status(), (await r.text().catch(() => '')).slice(0, 160)); });
      }
      await p1.keyboard.press('KeyE');
      await dorm(1500);
      await p2.keyboard.press('KeyE');
      await dorm(3500);
      console.log('    flaix B:', await p2.evaluate(() => document.querySelector('.nit-flaix')?.textContent), '| pots B:', await p2.evaluate(() => document.querySelector('.nit-pots')?.textContent));
      const a = await p1.evaluate(() => ({ oc: window.__NIT.ocupat, mj: !!document.querySelector('.mj') }));
      const b = await p2.evaluate(() => ({ oc: window.__NIT.ocupat, mj: !!document.querySelector('.mj') }));
      prova('C · el primer jugador té el minijoc d\'equip obert', a.mj, JSON.stringify(a));
      prova('C · el company (2n humà) hi entra', b.mj, JSON.stringify(b));
      await p1.screenshot({ path: path.join(CAP, 'final-C2-minijoc-A.png') });
      await p2.screenshot({ path: path.join(CAP, 'final-C3-minijoc-B.png') });
    }
    await p1.context().close(); await p2.context().close();
  }

  await browser.close();
}

main().then(() => { servidor.close(); console.log(fallades ? `\n${fallades} fallades` : '\ntot bé'); process.exit(fallades ? 1 : 0); })
  .catch((e) => { console.error('\x1b[31m✗\x1b[0m', e); servidor.close(); process.exit(1); });
