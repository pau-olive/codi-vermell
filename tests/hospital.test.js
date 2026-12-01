/* ==========================================================================
   CODI VERMELL — l'hospital modelat no pot fer nosa
   --------------------------------------------------------------------------
   `public/model/hospital.glb` porta el seu mobiliari (armaris, prestatgeries,
   cadires...) i les capses que n'aturen el pas (`scene.extras.cossos`, vegeu
   `eines-3d/hospital.py`). `public/hospital3d.js` les afegeix als cossos del
   motor quan el model arriba. Aquestes proves llegeixen el `.glb` de debò i
   comproven que aquell mobiliari:

     · no cau damunt de cap espai reservat (llits de la nit, pas i fulla de
       les portes, vegeu `espaisReservats()` de `colisions.js`);
     · no tapa cap punt d'inici;
     · no tanca cap passadís: des de l'entrada s'arriba a tots els llits.

   I que els models que baixa el navegador caben al pressupost (15 MB).
   ========================================================================== */

'use strict';

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MODEL = path.join(__dirname, '..', 'public', 'model');

/** El JSON d'un `.glb` (el primer tros del fitxer binari). */
function jsonDe(fitxer) {
  const b = fs.readFileSync(fitxer);
  assert.equal(b.toString('ascii', 0, 4), 'glTF', `${fitxer} no és un glb`);
  const llarg = b.readUInt32LE(12);
  return JSON.parse(b.toString('utf8', 20, 20 + llarg));
}

let col;
let mon;
let MOBLES;
let model = [];

before(async () => {
  col = await import('../public/colisions.js');
  mon = await import('../public/mon.js');
  ({ MOBLES } = await import('../public/mobiliari.js'));
  const g = jsonDe(path.join(MODEL, 'hospital.glb'));
  const extres = g.scenes?.[g.scene || 0]?.extras || {};
  model = JSON.parse(extres.cossos || '[]');
});

/** La resta de cossos quiets, aproximats: gent i mobiliari a mà. */
function altres() {
  return [
    ...MOBLES.map((m) => ({ x: m.x, z: m.z, ample: 0.5, fons: 0.5 })),
    ...mon.GENT.filter((g) => !g.ruta).map((g) =>
      g.postura === 'estirat' ? { x: g.x, z: g.z, ample: 1.1, fons: 2.2 } : { x: g.x, z: g.z, ample: 0.55, fons: 0.55 }),
  ];
}

/** Inundació de caselles de `pas` metres sense travessar res. */
function inunda(x0, z0, obstacles, pas = 0.25) {
  const parets = col.generaParets();
  const k = (i, j) => `${i},${j}`;
  const vist = new Set([k(Math.round(x0 / pas), Math.round(z0 / pas))]);
  const cua = [[Math.round(x0 / pas), Math.round(z0 / pas)]];
  for (let h = 0; h < cua.length; h++) {
    const [i, j] = cua[h];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = k(i + a, j + b);
      if (vist.has(c) || !col.lliure((i + a) * pas, (j + b) * pas, parets, obstacles)) continue;
      vist.add(c);
      cua.push([i + a, j + b]);
    }
  }
  return { vist, pas };
}

describe('el mobiliari de l\'hospital modelat', () => {
  test('porta mobiliari amb cos (si no, el model és vell o no l\'ha exportat)', () => {
    assert.ok(model.length > 20, `només ${model.length} cossos`);
  });

  test('no cau damunt de cap espai reservat', () => {
    const mal = [];
    for (const r of col.espaisReservats()) {
      for (const c of model) if (col.encavalca(r, c)) mal.push(`${r.motiu}: (${c.x}, ${c.z})`);
    }
    assert.deepEqual(mal, []);
  });

  test('no tapa cap punt d\'inici', () => {
    for (const [rol, i] of Object.entries(mon.INICI)) {
      assert.ok(col.lliure(i.x, i.z, col.generaParets(), model), `${rol} neix dins d'un moble del model`);
    }
  });

  test('des de l\'entrada s\'arriba a tots els llits de la nit', () => {
    const tots = [...model, ...altres()];
    const { vist, pas } = inunda(mon.INICI.comunicacio.x, mon.INICI.comunicacio.z, tots);
    for (const [x, z] of Object.values(mon.LLITS_NIT).flat()) {
      const costats = [[x - 1.2, z], [x + 1.2, z], [x, z + 2]];
      assert.ok(
        costats.some(([a, b]) => vist.has(`${Math.round(a / pas)},${Math.round(b / pas)}`)),
        `al llit (${x}, ${z}) no s'hi arriba amb el mobiliari del model`,
      );
    }
  });
});

describe('el pes dels models', () => {
  test('hospital i porta caben en 15 MB', () => {
    let total = 0;
    for (const f of ['hospital.glb', 'porta.glb']) {
      const ruta = path.join(MODEL, f);
      if (fs.existsSync(ruta)) total += fs.statSync(ruta).size;
    }
    assert.ok(total < 15 * 1024 * 1024, `${(total / 1048576).toFixed(1)} MB`);
  });

  test('la porta modelada té les peces que el joc vesteix', () => {
    const g = jsonDe(path.join(MODEL, 'porta.glb'));
    const noms = new Set(g.materials.map((m) => m.name));
    for (const n of ['fulla', 'vidre', 'franja', 'xapa', 'maneta']) assert.ok(noms.has(n), `falta el material «${n}»`);
  });
});
