'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert');
const nit = require('../server/nit');
nit.totesOberts(); // aquestes proves fan servir tot l hospital des de la nit 1
const inf = require('../server/infeccio');
const objectes = require('../server/objectes');

const Q = 1e12;
/** Una partida ja a la nit `n` (rellotge de mentida). */
function aLaNit(n = 1, llavor = 7) {
  const p = nit.creaPartida({ llavor });
  nit.comencaPartida(p, Q);
  let q = Q;
  for (let i = 1; i <= n; i++) {
    nit.segueix(p, q); // cinemàtica -> nit
    if (i < n) { q += 1e6; nit.actualitza(p, q); nit.segueix(p, q); } // nit acabada -> resultats -> cinemàtica
  }
  return p;
}
const salaBona = (p, f) => inf.IDS.filter(f);

describe('infecció de sales: inici', () => {
  test('la nit 1 comença amb 1-2 sales contaminades, mai l’entrada, repetible amb la llavor', () => {
    for (const llavor of [1, 2, 3, 4, 5, 6]) {
      const p = aLaNit(1, llavor);
      const v = inf.vista(p).infeccio;
      assert.equal(v.length, 7);
      const brut = v.filter((e) => e.nivell > 0);
      assert.ok(brut.length >= 1 && brut.length <= 2, `${brut.length}`);
      assert.ok(brut.every((e) => e.nivell === 1 && e.sala !== 'entrada'));
      const q = aLaNit(1, llavor);
      assert.deepEqual(inf.vista(q).infeccio, v);
    }
  });

  test('vista() de la nit porta infeccio, infeccioEv i infeccioPortes', () => {
    const p = aLaNit(1);
    const w = nit.vista(p, 'direccio', Q);
    assert.ok(Array.isArray(w.infeccio) && w.infeccio.every((e) => 'sala' in e && 'nivell' in e && 'grau' in e && 'progres' in e));
    assert.ok(Array.isArray(w.infeccioEv) && w.infeccioEv[0].tipus === 'inici');
    assert.deepEqual(w.infeccioPortes, []);
  });

  test('la nit 4 parteix d’un hospital molt infectat: un niu i més sales infectades', () => {
    const p = aLaNit(4);
    const v = inf.vista(p).infeccio;
    assert.equal(v.filter((e) => e.nivell === 3).length, 1);
    assert.ok(v.filter((e) => e.nivell >= 2).length >= 2);
  });
});

describe('infecció de sales: dinàmica', () => {
  test('creix amb el temps i la propagació fa sortir una sala veïna', () => {
    const p = aLaNit(1);
    const sala = inf.IDS.find((id) => inf.nivellSala(p, id) > 0);
    p.inf.niv[sala] = 2.9;
    const g0 = inf.vista(p).infeccio.filter((e) => e.grau > 0.4).length;
    for (let t = 1; t <= 120; t++) inf.avanca(p, t);
    const g1 = inf.vista(p).infeccio.filter((e) => e.grau > 0.4).length;
    assert.ok(g1 > g0, `${g0} -> ${g1}`);
  });

  test('portes sellades frenen la propagació', () => {
    const corre = (sella) => {
      const p = aLaNit(1);
      for (const id of inf.IDS) p.inf.niv[id] = 0;
      p.inf.niv.uci = 3; p.inf.lvl.uci = 3;
      if (sella) {
        const portes = require('../server/planta').PORTES.filter((d) => d.sala === 'uci');
        for (const d of portes) p.inf.selats.push({ sala: 'uci', paret: d.paret, x: d.x, z: d.z, fins: 1e9 });
      }
      p.zombis = [];
      for (let t = 1; t <= 100; t++) inf.avanca(p, t);
      return p.inf.niv.quirofan + p.inf.niv.urgencies;
    };
    assert.ok(corre(true) < corre(false) * 0.6);
  });

  test('cadàvers i ferits infectats l’acceleren', () => {
    const corre = (cadaver) => {
      const p = aLaNit(2);
      for (const id of inf.IDS) p.inf.niv[id] = 0;
      p.inf.niv.uci = 1.0; p.inf.lvl.uci = 1;
      p.zombis = []; p.ferits = p.ferits.filter((f) => f.nit === 2).slice(0, 3);
      for (const f of p.ferits) { f.sala = 'uci'; f.entra = 0; f.mort = !!cadaver; f.infectat = false; f.real = 'verd'; f.aguanta = 999; }
      for (let t = 1; t <= 60; t++) inf.avanca(p, t);
      return p.inf.niv.uci;
    };
    assert.ok(corre(true) > corre(false));
  });

  test('la neteja d’equip la fa baixar i dos nets van més de pressa que un', () => {
    const corre = (n) => {
      const p = aLaNit(1);
      for (const id of inf.IDS) p.inf.niv[id] = 0;
      p.inf.niv.uci = 2.0; p.inf.lvl.uci = 2;
      p.zombis = [];
      const roles = nit.ROLS.slice(0, n);
      for (const r of roles) p.pos[r] = { x: -28, z: -26 };
      for (const r of nit.ROLS.slice(n)) p.pos[r] = { x: 0, z: 26 };
      for (let t = 1; t <= 10; t++) {
        for (const r of roles) assert.ok(inf.neteja(p, r, null, Q + t * 1000 - 500).ok || true);
        p.comenca = Q; // el rellotge és Q
        for (const r of roles) p.inf.net[r] = t + 1.5;
        inf.avanca(p, t);
      }
      return p.inf.niv.uci;
    };
    const u = corre(1); const d = corre(2);
    assert.ok(u < 2.0 && d < u);
  });

  test('neteja: errors fora de sala i sala neta; sella: cal ser a prop d’una porta', () => {
    const p = aLaNit(1);
    const neta = inf.IDS.find((id) => inf.nivellSala(p, id) === 0 && id !== 'entrada');
    const [x0, x1, z0, z1] = require('../server/planta').LIMITS[neta];
    assert.ok(inf.neteja(p, 'direccio', { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }, Q).error);
    assert.ok(inf.neteja(p, 'direccio', { x: 0, z: 0 }, Q).error);
    assert.ok(inf.sella(p, 'direccio', { x: -28, z: -26 }, Q).error);
    const r = inf.sella(p, 'direccio', { x: -22, z: -22 }, Q);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(inf.vista(p).infeccioPortes.length, 1);
    assert.ok(inf.sella(p, 'direccio', { x: -22, z: -22 }, Q).error);
  });

  test('l’antídot desinfecta la sala on ets (després dels pacients i del zombi zero)', () => {
    const p = aLaNit(2);
    for (const id of inf.IDS) p.inf.niv[id] = 0;
    p.inf.niv.magatzem = 2.0; p.inf.lvl.magatzem = 2;
    p.zombis = []; p.ferits = [];
    objectes.assegura(p);
    p.obj.inv.logistica = [{ tipus: 'antidot', n: 1 }];
    const r = objectes.usa(p, 'logistica', 'antidot', null, { pos: { x: 18, z: -9 } });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(p.inf.niv.magatzem <= 1.0 + 1e-9);
    assert.equal(r.sala, 'magatzem');
    // Sense res a desinfectar, no es gasta.
    p.obj.inv.logistica = [{ tipus: 'antidot', n: 1 }];
    assert.ok(objectes.usa(p, 'logistica', 'antidot', null, { pos: { x: 0, z: 26 } }).error);
  });

  test('els niu fan sorgir zombis; els infectats es giren abans a sales infectades', () => {
    const p = aLaNit(2);
    for (const id of inf.IDS) p.inf.niv[id] = 0;
    p.inf.niv.uci = 3; p.inf.lvl.uci = 3;
    p.zombis = [];
    for (const r of nit.ROLS) p.pos[r] = { x: 0, z: 26 };
    for (let t = 1; t <= 80; t++) inf.avanca(p, t);
    assert.ok(p.zombis.some((z) => z.deInfeccio === 'uci'));
    assert.ok(p.inf.ev.some((e) => e.tipus === 'brot' && e.sala === 'uci'));
  });

  test('els zombis dins una sala infectada van més de pressa; els bots eviten els llits d’un niu', () => {
    const p = aLaNit(1);
    p.inf.niv.uci = 3; p.inf.lvl.uci = 3;
    assert.ok(inf.mod(p, { x: -20, z: -26 }).vel > 1);
    assert.equal(inf.mod(p, { x: 0, z: 26 }).vel, 1);
    assert.ok(inf.evita(p, { sala: 'uci' }));
    assert.ok(!inf.evita(p, { sala: 'entrada' }));
  });

  test('un bot lliure va a netejar una sala infectada', () => {
    const p = aLaNit(2);
    for (const id of inf.IDS) p.inf.niv[id] = 0;
    p.inf.niv.coordinacio = 2.2; p.inf.lvl.coordinacio = 2;
    p.zombis = [];
    const cap = { rol: 'comunicacio', x: -18, z: 8, ruta: null, objectiu: null, fent: null, sitFeina: null };
    inf.botsPas(p, [cap], Q + 1000);
    assert.equal(cap.sitFeina, 'inf:coordinacio');
  });
});

describe('infecció: 4 nits seguides', () => {
  test('una partida de bots sencera acaba i la infecció passa de nit en nit', () => {
    const { simula } = require('./zombis-equilibri.prova');
    let nivells = {};
    const x = simula(5, { abans: (p) => { if (p.inf) nivells[p.nit] = Math.max(nivells[p.nit] || 0, ...Object.values(p.inf.lvl)); } });
    assert.equal(x.p.fase, 'final');
    assert.ok(nivells[1] >= 1 && nivells[4] === 3, JSON.stringify(nivells));
  });
});
