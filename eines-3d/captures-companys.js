/* ==========================================================================
   CAPTURES DELS COMPANYS — els bots, animats, fent cada cosa
   --------------------------------------------------------------------------
   Germà de `captures-hospital.js`. Aquell segueix la gent d'ambient; aquest
   espera que els companys de la màquina (`llits.js`) facin cadascuna de les
   coses que es veuen a la partida —caminar, estar quiets, mirar, curar i
   canviar una fitxa— i en treu dues imatges seguides de cadascuna (el que
   es vol veure és que es MOUEN), més un ferit al llit de prop.

   Ús (al portàtil): node eines-3d/captures-companys.js <etiqueta> [base]
   ========================================================================== */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ETIQUETA = process.argv[2] || 'companys';
const B = process.argv[3] || 'http://127.0.0.1:4346';
const DIR = path.join(__dirname, 'captures');
const ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--force-device-scale-factor=1'];
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const r = await fetch(`${B}/api/nit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ segons_ronda: 900, rondes: 3 }),
  });
  const codi = (await r.json()).codi;
  const nav = await chromium.launch({ args: ARGS });
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 720 }, locale: 'ca-ES' });
  await ctx.addInitScript(() => {
    localStorage.setItem('codi-vermell-cine', 'nit-2026-10');
    localStorage.setItem('codi-vermell-tutorial-nit', 'nit-2026-10d');
    localStorage.setItem('codi-vermell-veu', 'no');
  });
  const pag = await ctx.newPage();
  const errors = [];
  pag.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
  pag.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)); });
  await pag.goto(`${B}/nit.html?sala=${codi}&rol=logistica&nom=Pau`, { waitUntil: 'domcontentloaded' });
  await pag.waitForSelector('.cv-menu', { timeout: 60000 });
  if (await pag.locator('[data-fes="entra"]').count()) await pag.click('[data-fes="entra"]').catch(() => {});
  await pag.waitForSelector('[data-fes="comenca"]', { timeout: 60000 });
  await pag.click('[data-fes="comenca"]').catch(() => {});
  await pag.waitForFunction(() => !!window.__NIT?.llits?.companys, null, { timeout: 120000 });
  await pag.keyboard.press('KeyH').catch(() => {});
  await pag.addStyleTag({ content: '.nit-clica{display:none!important}' });

  const falten = new Set(['camina', 'quiet', 'mirant', 'curant', 'fitxa', 'ferit']);
  const t0 = Date.now();
  while (falten.size && Date.now() - t0 < 150000) {
    const vist = await pag.evaluate((falten) => {
      const j = window.__NIT;
      const m = j.motor;
      clearInterval(window.__segueix);
      if (falten.includes('ferit')) {
        const l = [...j.llits.llits.values()][0];
        if (l) {
          m.situa(l.x + 1.6, l.z + 1.2, Math.atan2(1.6, 1.2));
          m.inclinacio = -0.35;
          return { que: 'ferit' };
        }
      }
      for (const c of j.llits.companys.values()) {
        if (c.fora || !c.grup.visible) continue;
        const a = c.accio?.nom;
        const mou = Math.hypot(c.desti.x - c.x, c.desti.z - c.z) > 0.3;
        const que = a || (mou ? 'camina' : 'quiet');
        if (!falten.includes(que)) continue;
        const dist = a === 'fitxa' ? 2.4 : 3.2;
        const posa = () => {
          const g = c.gir + (que === 'camina' ? 0.5 : 0.35);
          m.situa(c.x + Math.sin(g) * dist, c.z + Math.cos(g) * dist, g);
          m.inclinacio = a === 'fitxa' ? -0.2 : -0.06;
        };
        posa();
        window.__segueix = setInterval(posa, 16);
        return { que, rol: c.rol, anim: !!c.anim, x: c.x, z: c.z };
      }
      return null;
    }, [...falten]);
    if (!vist) { await dorm(500); continue; }
    await dorm(500);
    for (const k of [1, 2]) {
      await pag.screenshot({ path: path.join(DIR, `${ETIQUETA}-${vist.que}-${k}.png`) });
      await dorm(350);
    }
    console.log('  ', JSON.stringify(vist));
    falten.delete(vist.que);
  }
  if (falten.size) console.log('  no vist:', [...falten].join(', '));

  // Les tres accions al llit, forçades amb `marca()` (la figura anònima que
  // fa feina al llit), vistes de tres quarts i de costat.
  for (const que of ['mirant', 'curant', 'fitxa']) {
    for (const [k, g] of [[1, 2.4], [2, 1.2]]) {
      await pag.evaluate(([que, g]) => {
        const j = window.__NIT;
        clearInterval(window.__segueix);
        const l = [...j.llits.llits.values()][0];
        j.llits.marca(l.id, que);
        const p = new j.motor.escena.position.constructor();
        l.grup.getWorldPosition(p);
        j.motor.situa(p.x + Math.sin(g) * 3.4, p.z + Math.cos(g) * 3.4, g);
        j.motor.inclinacio = -0.18;
      }, [que, g]);
      await dorm(900);
      await pag.screenshot({ path: path.join(DIR, `${ETIQUETA}-llit-${que}-${k}.png`) });
    }
  }
  if (errors.length) console.log('  ERRORS:\n   ', errors.slice(0, 10).join('\n    '));
  await nav.close();
  console.log('fet');
})().catch((e) => { console.error(e); process.exit(1); });
