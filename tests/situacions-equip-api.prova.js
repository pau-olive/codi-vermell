/**
 * Un minijoc d'equip (evacuacio, 2-4 seients) per l'API HTTP real amb 1, 2, 3 i 4 humans
 * (la resta de càrrecs els porten bots): seients, convit, difusió de missatges a tots els
 * altres seients i resultat compartit.
 *   node tests/situacions-equip-api.prova.js
 */
'use strict';

const assert = require('node:assert/strict');
const { servidor } = require('../server/index.js');
const sales = require('../server/sales');
const S = require('../server/situacions-nit');
const nit = require('../server/nit');

let B;
let ok = 0;
const prova = (nom, cond, detall) => { assert.ok(cond, `${nom}${detall ? ' — ' + detall : ''}`); ok++; console.log(`\x1b[32m✓\x1b[0m ${nom}`); };
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(ruta) { const r = await fetch(B + ruta); return { estat: r.status, dades: await r.json() }; }
async function post(ruta, cos) {
  const r = await fetch(B + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cos || {}) });
  return { estat: r.status, dades: await r.json() };
}

async function joc(n) {
  const humans = nit.ROLS.slice(0, n);
  const { dades: { codi } } = await post('/api/nit', { segons_nit: 120, llavor: 100 + n });
  for (const r of humans) await post('/api/nit/uneix', { codi, rol: r, nom: `J${r}` });
  await post('/api/nit/comenca', { codi, rol: humans[0] });
  await post('/api/nit/segueix', { codi, rol: humans[0] }); // cinemàtica → nit
  const sala = sales.carrega(codi);
  sala.partida.zombis = [];
  const sit = S.afegeix(sala.partida, 'evacuacio-urgent', { surt: 0, caduca: 110, sala: 'urgencies' });
  const vista = async (rol) => (await get(`/api/nit?codi=${codi}&rol=${rol}`)).dades;
  let v;
  for (let i = 0; i < 20; i++) { v = await vista(humans[0]); if (v.situacions.some((x) => x.id === sit.id && x.estat === 'activa')) break; await dorm(300); }
  const sv = v.situacions.find((x) => x.id === sit.id);
  prova(`[${n} humans] la situació d'equip surt amb rolLider i jugadors`, sv && sv.qui === 'equip' && sv.rolLider === 'direccio' && sv.jugadors.max === 4);
  for (const r of humans) await post('/api/nit/onsoc', { codi, rol: r, x: sv.x, z: sv.z });
  const opener = humans[humans.length - 1];
  const o = (await post('/api/nit/minijoc/obre', { codi, rol: opener, situacio: sit.id })).dades;
  prova(`[${n}] obre dóna ${Math.max(2, n)} seients i ${Math.max(0, 2 - n)} bot(s) del client`, o.jugadors === Math.max(2, n) && o.bots.length === Math.max(0, 2 - n), JSON.stringify(o));
  if (n >= 2) prova(`[${n}] el líder (direccio) té el seient A`, o.rols.direccio === 'A');
  const noms = {};
  for (const r of humans.filter((x) => x !== opener)) {
    const vv = await vista(r);
    prova(`[${n}] ${r} veu el convit`, vv.jo.minijocConvit?.instancia === o.instancia);
    const j = (await post('/api/nit/minijoc/obre', { codi, rol: r, situacio: sit.id })).dades;
    prova(`[${n}] ${r} s'hi uneix amb el mateix seed i seient propi`, j.seed === o.seed && j.rol === o.rols[r]);
    noms[r] = j.rol;
  }
  // Difusió: el de cada humà arriba a tots els altres.
  for (const r of humans) await post('/api/nit/minijoc/msg', { codi, rol: r, instancia: o.instancia, msg: { t: 'hola', de: r } });
  for (const r of humans) {
    const m = (await vista(r)).jo.minijocMsgs.map((x) => x.msg.de).sort();
    prova(`[${n}] ${r} rep els missatges de tots els altres`, JSON.stringify(m) === JSON.stringify(humans.filter((x) => x !== r).sort()), JSON.stringify(m));
  }
  await dorm(1200);
  const res = (await post('/api/nit/minijoc/resultat', { codi, rol: humans[0], instancia: o.instancia, resultat: { ok: true, errors: 0, ms: 5000, lider: true } })).dades;
  prova(`[${n}] el resultat resol la situació`, res.exit === true && res.final === true);
  if (n > 1) {
    const r2 = (await post('/api/nit/minijoc/resultat', { codi, rol: opener, instancia: o.instancia, resultat: { ok: false, errors: 9, ms: 5000 } })).dades;
    prova(`[${n}] el segon resultat rep el mateix veredicte`, r2.repetit === true && r2.exit === true);
  }
}

async function main() {
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  B = `http://127.0.0.1:${servidor.address().port}`;
  for (const n of [1, 2, 3, 4]) await joc(n);
  console.log(`\n  ${ok} comprovacions correctes`);
}
main().then(() => { servidor.close(); process.exit(0); }).catch((e) => { console.error('\x1b[31m✗\x1b[0m', e.message); servidor.close(); process.exit(1); });
