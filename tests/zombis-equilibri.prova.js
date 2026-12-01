/**
 * L'equilibri de les quatre nits, amb els quatre companys de la màquina.
 * ======================================================================
 *
 * Juga centenars de partides senceres amb un rellotge de mentida (les
 * regles són pures) i diu quant guanya l'equip, quants en moren per nit,
 * quanta munició es gasta i si algú travessa una paret.
 *
 * Ús:  node tests/zombis-equilibri.prova.js [partides] [segons_nit]
 *
 * No és un `.test.js`: dona números. Les fites que han de complir-se sempre
 * són a `nit.test.js` i `companys.test.js`, que fan servir la mateixa
 * `simula()` amb poques partides.
 */

'use strict';

const nit = require('../server/nit');
const companys = require('../server/companys');
const situacionsNit = require('../server/situacions-nit');
const planta = require('../eines-3d/planta.json');

const DT = 0.5; // el mateix batec que el servidor

function travessaParet(a, b) {
  for (const p of planta.parets) {
    const x0 = p.x - p.ample / 2;
    const x1 = p.x + p.ample / 2;
    const z0 = p.z - p.fons / 2;
    const z1 = p.z + p.fons / 2;
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    let fora = false;
    for (const [pp, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dz, a.z - z0], [dz, z1 - a.z]]) {
      if (pp === 0) {
        if (q < 0) { fora = true; break; }
      } else {
        const r = q / pp;
        if (pp < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
        if (t0 > t1) { fora = true; break; }
      }
    }
    if (!fora) return p;
  }
  return null;
}

/**
 * Una partida sencera. `opcions.abans(p, caps, q)` es crida a cada batec
 * (per a les proves que volen espiar o forçar alguna cosa).
 */
function simula(llavor, { segons_nit, abans, maxSegons = 4000, infeccio = process.env.CV_SENSE_INFECCIO ? false : true, situacions = process.env.CV_SENSE_SITUACIONS ? false : true } = {}) {
  const p = nit.creaPartida({ llavor, segons_nit });
  const caps = nit.ROLS.map((r) => companys.creaCap(r));
  let q = 1e12;
  nit.comencaPartida(p, q);
  const stat = {
    llavor, parets: 0, nitsJugades: 0, mortsPerNit: [0, 0, 0, 0], reneixements: 0,
    tretsFets: 0, tretsImpacte: 0, municioInicial: 0, bossVidaFinal: null,
    pacientsMortsPerNit: [0, 0, 0, 0], convertitsPerNit: [0, 0, 0, 0], curatsPerNit: [0, 0, 0, 0],
    sitExit: 0, sitFracas: 0, sitVistes: 0, tNit4: null, fasesVistes: new Set(), plantats: 0, tics: 0,
  };
  const vius = {};
  let pos0 = {};
  const inici = q;
  while (p.fase !== 'final' && (q - inici) / 1000 < maxSegons) {
    const viuAbans = Object.fromEntries(nit.ROLS.map((r) => [r, p.jugs[r].viu]));
    nit.actualitza(p, q);
    for (const r of nit.ROLS) if (!viuAbans[r] && p.jugs[r].viu && p.nit === 4) stat.reneixements++;
    stat.fasesVistes.add(`${p.fase}${p.nit}`);
    if (p.fase === 'cinematica' || p.fase === 'resultats') {
      nit.segueix(p, q);
      q += DT * 1000;
      continue;
    }
    if (p.fase !== 'nit') break;
    pos0 = Object.fromEntries(caps.map((c) => [c.rol, { x: c.x, z: c.z }]));
    const sid = caps.map((c) => c.spawnId);
    companys.pas(p, caps, DT, q);
    if (situacions) situacionsNit.botsPas(p, caps, q);
    if (infeccio) require('../server/infeccio').botsPas(p, caps, q);
    // Objectes (server/objectes.js): els bots recullen i usen coses, com al servidor de debò.
    if (!process.env.CV_SENSE_OBJECTES) require('../server/objectes').botsPas(p, caps, q);
    nit.actualitza(p, q);
    for (const [i, c] of caps.entries()) {
      if (!p.jugs[c.rol].viu || sid[i] !== c.spawnId) continue;
      const a = pos0[c.rol];
      if (a && Math.hypot(a.x - c.x, a.z - c.z) > 0.001 && travessaParet(a, c)) stat.parets++;
    }
    if (abans) abans(p, caps, q);
    q += DT * 1000;
  }
  for (const r of p.resultats) {
    stat.mortsPerNit[r.nit - 1] = r.morts;
    stat.pacientsMortsPerNit[r.nit - 1] = r.pacientsMorts;
    stat.convertitsPerNit[r.nit - 1] = r.pacientsConvertits;
    stat.curatsPerNit[r.nit - 1] = r.curats;
  }
  for (const x of p.resultats) for (const s of x.situacions || []) { stat.sitVistes++; if (s.exit) stat.sitExit++; else stat.sitFracas++; }
  stat.final = p.final_;
  stat.guanya = !!p.final_?.guanya;
  stat.nitsJugades = p.resultats.length;
  const boss = p.zombis.find((z) => z.boss);
  stat.bossVidaFinal = boss ? boss.vida : 0;
  stat.p = p;
  return stat;
}

function resum(n = 200, opcions = {}) {
  const r = {
    partides: n, victories: 0, parets: 0, morts: [0, 0, 0, 0], pacMorts: [0, 0, 0, 0], convertits: [0, 0, 0, 0],
    curats: [0, 0, 0, 0], jugadorsMorts: 0, partidesAmbMort: 0, reneixements: 0, motius: {}, bossVida: 0,
    tempsFinal: 0, sensePerdre: 0, sitVistes: 0, sitExit: 0,
  };
  for (let s = 1; s <= n; s++) {
    const x = simula(s * 7919, opcions);
    if (x.guanya) r.victories++;
    r.parets += x.parets;
    r.reneixements += x.reneixements;
    for (let i = 0; i < 4; i++) {
      r.morts[i] += x.mortsPerNit[i];
      r.pacMorts[i] += x.pacientsMortsPerNit[i];
      r.convertits[i] += x.convertitsPerNit[i];
      r.curats[i] += x.curatsPerNit[i];
    }
    const totalMorts = x.mortsPerNit.reduce((a, b) => a + b, 0);
    r.jugadorsMorts += totalMorts;
    if (totalMorts > 0) r.partidesAmbMort++;
    r.motius[x.final?.motiu || '?'] = (r.motius[x.final?.motiu || '?'] || 0) + 1;
    r.bossVida += x.bossVidaFinal;
    r.sitVistes += x.sitVistes;
    r.sitExit += x.sitExit;
  }
  return r;
}

module.exports = { simula, resum, travessaParet };

if (require.main === module) {
  const n = Number(process.argv[2]) || 200;
  const seg = Number(process.argv[3]) || undefined;
  const t0 = Date.now();
  const r = resum(n, { segons_nit: seg });
  const f = (v) => v.map((x) => (x / n).toFixed(2)).join(' / ');
  console.log(`Partides: ${n} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  console.log(`Victòria de l'equip: ${((100 * r.victories) / n).toFixed(1)} %`);
  console.log(`Jugadors morts per nit (1/2/3/4): ${f(r.morts)}`);
  console.log(`Partides amb alguna mort: ${((100 * r.partidesAmbMort) / n).toFixed(0)} %`);
  console.log(`Reaparicions nit 4 per partida: ${(r.reneixements / n).toFixed(2)}`);
  console.log(`Pacients morts per nit: ${f(r.pacMorts)}`);
  console.log(`Pacients convertits en zombi per nit: ${f(r.convertits)}`);
  console.log(`Curats per nit: ${f(r.curats)}`);
  console.log(`Situacions per partida: ${(r.sitVistes / n).toFixed(2)} (èxit ${((100 * r.sitExit) / Math.max(1, r.sitVistes)).toFixed(0)} %)`);
  console.log(`Vida mitjana del boss al final: ${(r.bossVida / n).toFixed(1)}`);
  console.log(`Parets travessades pels bots: ${r.parets}`);
  console.log('Motius:', r.motius);
}
