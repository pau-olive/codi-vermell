/**
 * Equilibri de la infecció de sales: com la zombis-equilibri, però comptant el que fa la infecció.
 * Ús: node tests/infeccio-equilibri.prova.js [partides]   (CV_INF='{"creix":0.002}' per provar valors)
 */
'use strict';
const eq = require('./zombis-equilibri.prova');
if (process.env.CV_BOSS) require('../server/nit').CFG.boss.vida = Number(process.env.CV_BOSS);

function una(llavor) {
  const brots = [0, 0, 0, 0, 0];
  const nivMax = [0, 0, 0, 0, 0];
  const salesNivell = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const ferits = [0, 0, 0, 0, 0];
  let ult = 0;
  const x = eq.simula(llavor, {
    abans(p, caps, q) {
      if (p.fase !== 'nit' || !p.inf) return;
      const n = p.nit;
      const seen = new Set();
      for (const e of p.inf.ev) {
        if (e.id <= ult) continue;
        if (e.tipus === 'brot') brots[n]++;
        if (e.tipus === 'ferit') ferits[n]++;
      }
      ult = p.inf.evn;
      for (const id of Object.keys(p.inf.lvl)) nivMax[n] = Math.max(nivMax[n], p.inf.lvl[id]);
      void seen;
      p.__ultNiv = { ...p.inf.lvl };
      if (p.nit && (p.comenca && (q - p.comenca) / 1000 > p.segons_nit - 1)) {
        for (const v of Object.values(p.inf.lvl)) salesNivell[n][v]++;
      }
    },
  });
  return { x, brots, nivMax, salesNivell, ferits };
}

const n = Number(process.argv[2]) || 100;
let vic = 0;
const B = [0, 0, 0, 0, 0]; const F = [0, 0, 0, 0, 0]; const N = [0, 0, 0, 0, 0];
const S = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
const M = [0, 0, 0, 0, 0];
for (let s = 1; s <= n; s++) {
  const r = una(s * 7919);
  if (r.x.guanya) vic++;
  for (let i = 1; i <= 4; i++) {
    B[i] += r.brots[i]; F[i] += r.ferits[i]; N[i] += r.nivMax[i];
    for (let k = 0; k < 4; k++) S[i][k] += r.salesNivell[i][k] / Math.max(1, 1);
    M[i] += r.x.mortsPerNit[i - 1];
  }
}
const f = (a) => a.slice(1).map((v) => (v / n).toFixed(2)).join(' / ');
console.log(`Victòria: ${(100 * vic / n).toFixed(1)} %  (n=${n})`);
console.log(`Morts de jugadors per nit: ${f(M)}`);
console.log(`Brots de zombis per nit: ${f(B)}`);
console.log(`Ferits infectats per la sala per nit: ${f(F)}`);
console.log(`Nivell màxim assolit (mitjana): ${f(N)}`);
for (let i = 1; i <= 4; i++) console.log(`  final nit ${i}: sales per nivell 0/1/2/3 = ${S[i].map((v) => (v / n).toFixed(2)).join(' / ')}`);
