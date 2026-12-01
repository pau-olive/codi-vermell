/**
 * Partida de quatre nits per l'API HTTP real amb la infecció de sales activa.
 *
 *   node tests/infeccio-api.prova.js          # nits de 30 s: ~2 minuts
 *   CV_SEGONS_PROVA=40 node tests/infeccio-api.prova.js
 *
 * Un humà (direccio) + tres bots. Comprova que `vista.infeccio` (7 sales), `infeccioEv` i `infeccioPortes`
 * surten bé a cada fase, que la infecció avança entre nits, que netejar redueix el grau, que sellar porta
 * apareix a `infeccioPortes`, que els errors són 409 i que s'arriba al final de la nit 4.
 */
'use strict';
const assert = require('node:assert/strict');
const SEGONS = Number(process.env.CV_SEGONS_PROVA || 30);
const { servidor } = require('../server/index.js');
const planta = require('../server/planta');

let B;
const prova = (nom, cond, detall) => { assert.ok(cond, `${nom}${detall ? ' — ' + detall : ''}`); console.log(`\x1b[32m✓\x1b[0m ${nom}`); };
const get = async (r) => ({ estat: (await fetch(B + r, { cache: 'no-store' })).status, dades: await (await fetch(B + r, { cache: 'no-store' })).json() });
async function post(ruta, cos) {
  const r = await fetch(B + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cos || {}) });
  return { estat: r.status, dades: await r.json() };
}
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  B = `http://127.0.0.1:${servidor.address().port}`;
  const { dades: { codi } } = await post('/api/nit', { segons_nit: SEGONS, llavor: 20261022 });
  await post('/api/nit/uneix', { codi, rol: 'direccio', nom: 'Anna' });
  await post('/api/nit/comenca', { codi, rol: 'direccio' });
  const vista = async () => (await (await fetch(`${B}/api/nit?codi=${codi}&rol=direccio`, { cache: 'no-store' })).json());
  const ones = (x, z) => post('/api/nit/onsoc', { codi, rol: 'direccio', x, z });

  const maxNivell = {};
  const evVistos = new Set();
  const tipus = new Set();
  let netejat = null; let sellat = false; let errors409 = 0; let maxId = 0;
  const inici = Date.now();
  while (Date.now() - inici < (SEGONS * 9 + 120) * 1000) {
    const v = await vista();
    assert.ok(Array.isArray(v.infeccio) && v.infeccio.length === 7, 'vista.infeccio té 7 sales');
    assert.ok(Array.isArray(v.infeccioEv) && Array.isArray(v.infeccioPortes));
    for (const e of v.infeccio) assert.ok(Number.isFinite(e.grau) && e.nivell >= 0 && e.nivell <= 3 && e.progres >= 0 && e.progres <= 1);
    for (const e of v.infeccioEv) { assert.ok(e.id > 0 && e.tipus); evVistos.add(e.id); tipus.add(e.tipus); maxId = Math.max(maxId, e.id); }
    if (v.fase === 'final') break;
    if (v.fase === 'cinematica' || v.fase === 'resultats') { await post('/api/nit/segueix', { codi, rol: 'direccio' }); continue; }
    maxNivell[v.nit] = Math.max(maxNivell[v.nit] || 0, ...v.infeccio.map((e) => e.nivell));
    // Netejar la sala més infectada mentre es manté «la tecla».
    const pitjor = [...v.infeccio].sort((a, b) => b.grau - a.grau)[0];
    if (!netejat && pitjor.grau >= 0.9 && v.jo.viu) {
      const [x0, x1, z0, z1] = planta.LIMITS[pitjor.sala];
      await ones((x0 + x1) / 2, (z0 + z1) / 2);
      const abans = pitjor.grau;
      let ultim = null;
      for (let i = 0; i < 8; i++) { ultim = await post('/api/nit/infeccio/neteja', { codi, rol: 'direccio' }); await dorm(500); }
      const despres = (await vista()).infeccio.find((e) => e.sala === pitjor.sala).grau;
      prova(`nit ${v.nit}: netejar ${pitjor.sala} redueix el grau (${abans} -> ${despres})`, ultim.estat === 200 && despres < abans - 0.05);
      netejat = true;
    }
    if (!sellat && v.jo.viu) {
      const d = planta.PORTES[0];
      await ones(d.x, d.z + 1);
      const r = await post('/api/nit/infeccio/sella', { codi, rol: 'direccio' });
      if (r.estat === 200) {
        const w = await vista();
        prova('sellar una porta apareix a infeccioPortes', w.infeccioPortes.some((p) => p.sala === d.sala && p.paret === d.paret && p.restants > 0));
        const r2 = await post('/api/nit/infeccio/sella', { codi, rol: 'direccio' });
        prova('sellar-la una altra vegada és 409', r2.estat === 409);
        sellat = true;
      }
    }
    if (!sellat && !netejat) { /* res */ }
    if (v.nit === 1 && !errors409) {
      await ones(0, 0); // passadís: no és una sala
      const e = await post('/api/nit/infeccio/neteja', { codi, rol: 'direccio' });
      prova('netejar fora d’una sala és 409', e.estat === 409);
      errors409 = 1;
    }
    await dorm(700);
  }
  const f = await vista();
  prova('la partida arriba al final', f.fase === 'final');
  prova('la nit 1 comença amb infecció', (maxNivell[1] || 0) >= 1, JSON.stringify(maxNivell));
  prova('la nit 4 té un niu', (maxNivell[4] || 0) === 3, JSON.stringify(maxNivell));
  prova('hi ha esdeveniments (nivell o inici) amb id creixent', evVistos.size >= 2 && tipus.has('inici'), [...tipus].join(','));
  console.log('  nivell màxim per nit', JSON.stringify(maxNivell), '· esdeveniments vistos', evVistos.size, '· tipus', [...tipus].join(','));
  servidor.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
