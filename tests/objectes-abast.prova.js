/**
 * Auditoria d'abast AMB NAVEGADOR: el motor de col·lisions de debò (mobiliari mesurat,
 * llits, parets), la mira de debò i el servidor de debò. Per a cada ranura (238) busca
 * un lloc on el motor deixa estar dret, mira l'objecte, comprova que el client el
 * tria i que el servidor accepta l'agafada. Surt amb codi 1 si en queda UN d'inabastable.
 * Ús: node tests/objectes-abast.prova.js
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
delete process.env.DISPLAY;
process.env.CV_MODE = 'local';
process.env.CV_PORT = '4366';
require('../server/index.js').servidor.listen(4366, '127.0.0.1');
const sales = require('../server/sales');
const O = require('../server/objectes');
const B = 'http://127.0.0.1:4366';
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (r, c) => fetch(`${B}${r}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then((x) => x.json());

(async () => {
  await dorm(1500);
  const { codi } = await post('/api/nit', { segons_nit: 900 });
  await post('/api/nit/uneix', { codi, rol: 'direccio', nom: 'Pau' });
  await post('/api/nit/comenca', { codi, rol: 'direccio' });
  await post('/api/nit/segueix', { codi, rol: 'direccio' });
  const sala = sales.carrega(codi);
  sala.caps = {}; // sense bots: no han de recollir res durant l'auditoria
  const p = sala.partida;
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pag = await (await nav.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  const errs = [];
  pag.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await pag.goto(`${B}/nit-prova.html?codi=${codi}&rol=direccio`, { waitUntil: 'domcontentloaded' });
  await pag.waitForFunction(() => window.__NIT?.inv?.cat && window.__NIT.fase === 'nit', null, { timeout: 90000 });

  // Una ranura = un objecte; els armaris tancats, oberts (l'obertura amb clau és a la prova de Node).
  O.assegura(p);
  p.obj.items = O.RANURES_MON.map((r, i) => ({ id: `r${i}`, tipus: 'farmaciola', x: r.x, y: r.y, z: r.z, moble: r.moble, sala: r.sala }));
  p.obj.oberts = O.MOBLES_OBJ.filter((m) => m.tancat).map((m) => m.id);
  await pag.waitForFunction((n) => window.__NIT.inv.items.size === n, O.RANURES_MON.length, { timeout: 60000 });

  const res = await pag.evaluate(async () => {
    const n = window.__NIT; const m = n.motor; const inv = n.inv;
    clearInterval(n.rellotgeVista); // la vista no ha de moure res mentre es fa l'auditoria
    const fets = []; const mal = [];
    const ids = [...inv.items.keys()];
    for (const id of ids) {
      const it = inv.items.get(id)?.dades;
      if (!it) { mal.push(`${id}: ha desaparegut del client`); continue; }
      let S = null;
      for (const r of [0.9, 1.1, 1.4, 1.8, 2.1]) {
        for (let i = 0; i < 32 && !S; i++) {
          const a = (i * Math.PI * 2) / 32;
          const x = it.x + Math.cos(a) * r; const z = it.z + Math.sin(a) * r;
          if (Math.abs(x) < 33.4 && z > -31.4 && z < 33.4 && m.lliure(x, z)) S = { x, z };
        }
        if (S) break;
      }
      if (!S) { mal.push(`${id} @${it.x},${it.y},${it.z}: el motor no deixa estar a prop`); continue; }
      m.camera.position.x = S.x; m.camera.position.z = S.z;
      const dh = Math.hypot(it.x - S.x, it.z - S.z);
      m.gir = Math.atan2(-(it.x - S.x), -(it.z - S.z));
      m.inclinacio = Math.atan2(it.y + 0.08 - m.camera.position.y, dh);
      const c = inv.buscaCandidat();
      if (!c || c.id !== id) { mal.push(`${id} @${it.x},${it.y},${it.z}: la mira tria ${c?.id}`); continue; }
      await fetch('/api/nit/onsoc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codi: n.codi, rol: 'direccio', x: S.x, z: S.z, sala: 'X' }) });
      const r = await fetch('/api/nit/agafa-objecte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codi: n.codi, rol: 'direccio', id }) }).then((q) => q.json());
      if (!r.ok) { mal.push(`${id}: el servidor diu «${r.error}»`); continue; }
      await fetch('/api/nit/deixa-objecte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codi: n.codi, rol: 'direccio', tipus: 'farmaciola' }) });
      inv.arrel3d.remove(inv.items.get(id).grup); inv.items.delete(id);
      fets.push(id);
    }
    return { fets: fets.length, total: ids.length, mal };
  });
  console.log(`NAVEGADOR: ${res.fets}/${res.total} cogits`);
  for (const m of res.mal.slice(0, 30)) console.log('  FALLA', m);
  if (errs.length) console.log('errors de pàgina', errs.slice(0, 3));
  await nav.close();
  process.exit(res.mal.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
