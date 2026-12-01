/**
 * Equilibri dels objectes: la mateixa simulació de `zombis-equilibri` amb i sense
 * que els bots recullin/usin objectes. Ús: node tests/objectes-equilibri.prova.js [partides]
 */
'use strict';
const { simula } = require('./zombis-equilibri.prova.js');
const O = require('../server/objectes');
const N = Number(process.argv[2] || 200);

function juga(amb) {
  let guanyades = 0; let morts = 0; let usos = 0; let gent = 0;
  const nits = [0, 0, 0, 0];
  for (let i = 1; i <= N; i++) {
    const abans = amb ? (p, caps, q) => { O.botsPas(p, caps, q); } : undefined;
    const r = simula(i * 7919, { abans });
    if (r.guanya) guanyades++;
    morts += (r.mortsPerNit || []).reduce((a, b) => a + b, 0);
  }
  return { guanyades, pct: Math.round((guanyades / N) * 1000) / 10, morts: Math.round((morts / N) * 100) / 100 };
}
const a = juga(false);
const b = juga(true);
console.log(`sense objectes: ${a.pct} % victòria, ${a.morts} morts/partida`);
console.log(`amb objectes:   ${b.pct} % victòria, ${b.morts} morts/partida  (${(b.pct - a.pct).toFixed(1)} punts)`);
