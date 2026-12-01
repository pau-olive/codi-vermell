/**
 * Els companys de la màquina i els zombis, jugant de debò.
 *
 * Fites que no poden tornar a fallar: ningú travessa parets, els bots fugen,
 * recullen pistoles i disparen. Els números de l'equilibri, amb més
 * partides, els dona `zombis-equilibri.prova.js`.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');
const nit = require('../server/nit');
const c = require('../server/companys');
const planta = require('../eines-3d/planta.json');
const { simula, resum, travessaParet } = require('./zombis-equilibri.prova.js');

describe('la planta dels companys és la del joc', () => {
  test('les portes són les mateixes que les de la planta', () => {
    const deLaPlanta = planta.portes.map((p) => `${p.sala}:${p.x}:${p.z}`).sort();
    const delsCompanys = c.PORTES.map((p) => `${p.sala}:${p.x}:${p.z}`).sort();
    assert.deepEqual(delsCompanys, deLaPlanta);
  });

  test('les sales tenen els mateixos límits que la planta', () => {
    for (const [id, [x0, x1, z0, z1]] of Object.entries(c.LIMITS)) {
      const z = planta.zones.find((k) => k.id === id);
      assert.deepEqual([z.x, z.z], [[x0, x1], [z0, z1]], id);
    }
  });

  test('de qualsevol llit a qualsevol altre, sense travessar cap paret', () => {
    const llits = nit.SALES.flatMap((s) => s.llits.map(([x, z]) => ({ x, z, sala: s.id })));
    for (const de of llits) {
      for (const a of llits) {
        const { punts } = c.cami(de, a);
        let ara = de;
        for (const pt of punts) {
          const paret = travessaParet(ara, pt);
          assert.equal(paret, null, `de ${de.sala} (${de.x},${de.z}) a ${a.sala} (${a.x},${a.z}) travessa la paret de ${paret?.sala}`);
          ara = pt;
        }
      }
    }
  });

  test('cada llit és dins de la seva sala, i no enganxat a la paret', () => {
    for (const s of nit.SALES) {
      for (const [x, z] of s.llits) assert.equal(c.salaDe(x, z), s.nom);
    }
  });
});


describe('juguen les quatre nits', () => {
  test('una partida arriba al final, sense travessar cap paret', () => {
    for (const llavor of [1, 2, 3, 4, 5]) {
      const x = simula(llavor * 101);
      assert.equal(x.p.fase, 'final');
      assert.equal(x.parets, 0, `llavor ${llavor}`);
      assert.equal(x.nitsJugades, 4);
    }
  });

  test('curen: a la nit 1 se’n curen pacients', () => {
    const r = resum(10, {});
    assert.ok(r.curats[0] / 10 >= 3, `curats nit 1: ${r.curats[0] / 10}`);
  });

  test('a la nit 4 els bots agafen pistola i disparen', () => {
    let trets = 0;
    const x = simula(11, { abans: (p) => { trets = Math.max(trets, p.trets.length); } });
    assert.ok(trets > 0);
    assert.ok(x.p.resultats.length === 4);
  });

  test('l’equilibri és raonable: ni trivial ni impossible', () => {
    const n = 60;
    const r = resum(n, {});
    const v = r.victories / n;
    assert.ok(v > 0.4 && v < 0.85, `victòria ${v}`);
    assert.equal(r.parets, 0);
  });
});

describe('fugen dels zombis', () => {
  test('un bot desarmat s’allunya del zombi que té a sobre', () => {
    const p = nit.creaPartida({ llavor: 3 });
    const q = 1e12;
    nit.comencaPartida(p, q);
    nit.segueix(p, q);
    const cap = c.creaCap('infermeria');
    p.zombis = [];
    Object.assign(cap, { x: 18, z: 8 });
    cap.spawnId = p.jugs.infermeria.spawnId;
    p.ferits = [];
    const zom = { id: 'zt', x: 14, z: 8, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], espera: 0, cd: 0, atordit: 0 };
    p.zombis.push(zom);
    const d0 = Math.hypot(zom.x - cap.x, zom.z - cap.z);
    c.pas(p, [cap], 0.5, q + 500);
    assert.equal(cap.mode, 'fuig');
    for (let i = 1; i < 4; i++) c.pas(p, [cap], 0.5, q + 500 * (i + 1));
    assert.ok(Math.hypot(zom.x - cap.x, zom.z - cap.z) >= d0, 'ha d’allunyar-se');
  });
});
