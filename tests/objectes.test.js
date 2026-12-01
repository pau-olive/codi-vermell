/**
 * Els objectes útils i l'inventari (server/objectes.js).
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const n = require('../server/nit');
const O = require('../server/objectes');

const T0 = 1e12;
function nitAmb(nit = 1, llavor = 42) {
  const p = n.creaPartida({ llavor });
  n.comencaPartida(p, T0);
  p.nit = nit;
  n.segueix(p, T0);
  p.zombis = [];
  return p;
}
const dona = (p, rol, tipus, k = 1) => { for (let i = 0; i < k; i++) O.inventariDe(p, rol); const inv = O.inventariDe(p, rol); for (let i = 0; i < k; i++) { const s = inv.find((x) => x.tipus === tipus && x.n < O.PER_ID[tipus].max); if (s) s.n++; else inv.push({ tipus, n: 1 }); } };
const ia = (p, rol, x, z) => { p.pos[rol] = { x, z, quan: T0 }; return { x, z }; };

describe('catàleg i mobles', () => {
  test('cada objecte té tot el que cal i un efecte distint', () => {
    assert.ok(O.CATALEG.length >= 9);
    for (const c of O.CATALEG) {
      for (const k of ['id', 'nom', 'descripcio', 'efecte', 'usos', 'raresa', 'apilable']) assert.ok(c[k] !== undefined, `${c.id}.${k}`);
    }
    assert.equal(new Set(O.CATALEG.map((c) => c.efecte)).size, O.CATALEG.length);
  });

  test('cap moble no trepitja un llit de la nit ni una paret', () => {
    for (const m of O.MOBLES_OBJ) {
      assert.ok(Math.abs(m.x) <= 34 && m.z >= -32 && m.z <= 34, m.id);
    }
    assert.ok(new Set(O.MOBLES_OBJ.map((m) => m.id)).size === O.MOBLES_OBJ.length);
  });
});

describe('el repartiment', () => {
  test('és determinista per llavor i nit', () => {
    const a = nitAmb(2, 7); O.assegura(a);
    const b = nitAmb(2, 7); O.assegura(b);
    assert.deepEqual(a.obj.items, b.obj.items);
    const c = nitAmb(2, 8); O.assegura(c);
    assert.notDeepEqual(a.obj.items.map((i) => i.x), c.obj.items.map((i) => i.x));
  });

  test('cada nit en porta més', () => {
    const q = [1, 2, 3, 4].map((nit) => { const p = nitAmb(nit); O.assegura(p); return p.obj.items.length; });
    for (let i = 1; i < 4; i++) assert.ok(q[i] > q[i - 1], q.join());
  });

  test('la nit 4 té antídots i objectes útils garantits (ja no caixes de munició), a llocs oberts i sales diferents', () => {
    for (let llavor = 1; llavor <= 30; llavor++) {
      const p = nitAmb(4, llavor); O.assegura(p);
      const oberts = p.obj.items.filter((i) => !i.tancat);
      const ant = oberts.filter((i) => i.tipus === 'antidot');
      const util = oberts.filter((i) => ['farmaciola', 'sedant', 'adrenalina', 'armilla'].includes(i.tipus));
      assert.ok(ant.length >= 2, `antídots ${llavor}`);
      assert.equal(p.obj.items.filter((i) => i.tipus === 'municio').length, 0, `cap caixa de munició ${llavor}`);
      assert.ok(util.length >= 6, `útils ${llavor}`);
      assert.ok(new Set(util.map((m) => m.sala)).size >= 3);
      assert.ok(p.obj.items.some((i) => i.tipus === 'clau'), 'clau');
    }
  });

  test('tot descansa sobre una balda real d’un moble', () => {
    const p = nitAmb(3); O.assegura(p);
    for (const i of p.obj.items) {
      const m = O.MOBLES_OBJ.find((q) => q.id === i.moble);
      assert.ok(m, i.id);
      assert.ok(Math.hypot(m.x - i.x, m.z - i.z) <= 0.8);
    }
  });

  test('canviar de nit repinta el repartiment', () => {
    const p = nitAmb(1); O.assegura(p);
    const ids1 = p.obj.items.map((i) => i.id);
    p.nit = 2; O.assegura(p);
    assert.equal(p.obj.nit, 2);
    assert.ok(p.obj.items.every((i) => !ids1.includes(i.id)));
  });
});

describe('agafar, deixar, inventari', () => {
  test('agafar posa a l’inventari i treu del món; massa lluny, no', () => {
    const p = nitAmb(1); O.assegura(p);
    const it = p.obj.items.find((i) => !i.tancat);
    assert.match(O.agafa(p, 'direccio', it.id, { x: it.x + 9, z: it.z }).error, /lluny/);
    const r = O.agafa(p, 'direccio', it.id, { x: it.x + 1, z: it.z });
    assert.ok(r.ok);
    assert.ok(!p.obj.items.some((i) => i.id === it.id));
    assert.equal(O.inventariDe(p, 'direccio')[0].tipus, it.tipus);
    assert.match(O.agafa(p, 'logistica', it.id).error, /ja no hi és/);
  });

  test('capacitat de 6 ranures; els apilables s’apilen', () => {
    const p = nitAmb(1); O.assegura(p);
    const inv = O.inventariDe(p, 'direccio');
    for (const t of ['llanterna', 'clau', 'radio', 'armilla', 'desfibril·lador', 'farmaciola']) assert.ok(O.agafa === O.agafa && inv.push({ tipus: t, n: 1 }));
    p.obj.items.push({ id: 'x1', tipus: 'llanterna', x: 0, y: 0, z: 0 });
    assert.match(O.agafa(p, 'direccio', 'x1').error, /plenes/);
    inv.length = 0; inv.push({ tipus: 'farmaciola', n: 1 });
    p.obj.items.push({ id: 'x2', tipus: 'farmaciola', x: 0, y: 0, z: 0 });
    assert.ok(O.agafa(p, 'direccio', 'x2').ok);
    assert.equal(inv.length, 1);
    assert.equal(inv[0].n, 2);
  });

  test('deixar torna l’objecte al terra', () => {
    const p = nitAmb(1); O.assegura(p);
    dona(p, 'direccio', 'sedant');
    const r = O.deixa(p, 'direccio', 'sedant', { x: 3, z: 4 });
    assert.ok(r.ok);
    assert.equal(O.inventariDe(p, 'direccio').length, 0);
    assert.ok(p.obj.items.some((i) => i.id === r.id));
    assert.match(O.deixa(p, 'direccio', 'sedant').error, /no el portes/);
  });

  test('un armari tancat no s’obre sense clau, i amb clau sí', () => {
    const p = nitAmb(3); O.assegura(p);
    const dins = p.obj.items.find((i) => i.tancat);
    assert.ok(dins);
    const m = O.MOBLES_OBJ.find((q) => q.id === dins.moble);
    const davant = { x: m.x - Math.sin(m.gir) * 1.2, z: m.z - Math.cos(m.gir) * 1.2 };
    assert.match(O.agafa(p, 'direccio', dins.id).error, /tancat/);
    dona(p, 'direccio', 'clau');
    assert.match(O.usa(p, 'direccio', 'clau', null, { pos: { x: -30, z: 30 } }).error, /armari/);
    const r = O.usa(p, 'direccio', 'clau', null, { pos: davant });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(O.agafa(p, 'direccio', dins.id, davant).ok);
  });

  test('un mort deixa caure el que portava', () => {
    const p = nitAmb(1); O.assegura(p);
    dona(p, 'logistica', 'farmaciola', 2);
    const abans = p.obj.items.length;
    ia(p, 'logistica', 5, 5);
    n.fesMal(p, 'logistica', 999, 'zombi', 3);
    assert.equal(O.inventariDe(p, 'logistica').length, 0);
    assert.equal(p.obj.items.length, abans + 2);
  });
});

describe('els efectes de debò', () => {
  test('farmaciola cura 60 i no es gasta si ja estàs bé', () => {
    const p = nitAmb(1); O.assegura(p);
    dona(p, 'direccio', 'farmaciola');
    assert.match(O.usa(p, 'direccio', 'farmaciola', null, { pos: ia(p, 'direccio', 0, 0) }).error, /ja estàs bé/);
    assert.equal(O.inventariDe(p, 'direccio')[0].n, 1);
    p.jugs.direccio.vida = 20;
    assert.ok(O.usa(p, 'direccio', 'farmaciola', null, { pos: { x: 0, z: 0 } }).ok);
    assert.equal(p.jugs.direccio.vida, 80);
    assert.equal(O.inventariDe(p, 'direccio').length, 0);
    assert.equal(p.jugs.direccio.nitStats.objectesUsats, 1);
  });

  test('adrenalina cura al moment un crític a l’abast', () => {
    const p = nitAmb(1); O.assegura(p);
    p.comenca = T0 - 1000;
    const f = p.ferits.find((q) => q.nit === 1 && q.real === 'roig');
    f.entra = 0;
    dona(p, 'direccio', 'adrenalina');
    assert.match(O.usa(p, 'direccio', 'adrenalina', null, { pos: { x: 500, z: 500 }, quan: T0 + 1000 }).error, /crític|lluny|abast/);
    const r = O.usa(p, 'direccio', 'adrenalina', null, { pos: { x: f.x + 1, z: f.z }, quan: T0 + 1000 });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(f.curat_per, 'direccio');
  });

  test('sedant adorm el zombi més proper (el zero, menys)', () => {
    const p = nitAmb(2); O.assegura(p);
    p.zombis = [{ id: 'z1', x: 3, z: 0, vida: 2, estat: 'persegueix' }, { id: 'z2', x: 50, z: 0, vida: 2, estat: 'camina' }, { id: 'zb', x: 0, z: 4, vida: 58, boss: true, estat: 'camina' }];
    dona(p, 'direccio', 'sedant', 2);
    O.usa(p, 'direccio', 'sedant', null, { pos: { x: 0, z: 0 } });
    assert.equal(p.zombis[0].atordit, 10);
    assert.ok(!p.zombis[1].atordit);
    O.usa(p, 'direccio', 'sedant', { id: 'zb' }, { pos: { x: 0, z: 0 } });
    assert.equal(p.zombis[2].atordit, 4);
  });

  test('llanterna frena els zombis propers a la meitat', () => {
    const p = nitAmb(2); O.assegura(p);
    p.zt = 10;
    const z = { id: 'z1', x: 4, z: 0, estat: 'persegueix' };
    ia(p, 'direccio', 0, 0);
    assert.equal(O.factorZombi(p, z, 10), 1);
    dona(p, 'direccio', 'llanterna');
    assert.ok(O.usa(p, 'direccio', 'llanterna', null, { pos: { x: 0, z: 0 }, t: 10 }).ok);
    assert.equal(O.factorZombi(p, z, 20), 0.5);
    assert.equal(O.factorZombi(p, { ...z, x: 30 }, 20), 1);
    assert.equal(O.factorZombi(p, z, 90), 1);
  });

  test('munició: la pistola té bales infinites, una caixa antiga no recarrega res', () => {
    const p = nitAmb(4); O.assegura(p);
    p.jugs.direccio.pistola = null;
    dona(p, 'direccio', 'municio');
    assert.match(O.usa(p, 'direccio', 'municio', null, { pos: { x: 0, z: 0 } }).error, /pistola/);
    p.jugs.direccio.pistola = { municio: 999 };
    assert.match(O.usa(p, 'direccio', 'municio', null, { pos: { x: 0, z: 0 } }).error, /infinites/);
    assert.equal(p.jugs.direccio.pistola.municio, 999);
  });

  test('armilla absorbeix 4 cops al 60 %', () => {
    const p = nitAmb(2); O.assegura(p);
    dona(p, 'direccio', 'armilla');
    O.usa(p, 'direccio', 'armilla', null, { pos: { x: 0, z: 0 } });
    const v0 = p.jugs.direccio.vida;
    for (let i = 0; i < 4; i++) n.fesMal(p, 'direccio', 10, 'zombi', 1);
    assert.equal(v0 - p.jugs.direccio.vida, 16);
    n.fesMal(p, 'direccio', 10, 'zombi', 1);
    assert.equal(v0 - p.jugs.direccio.vida, 26);
  });

  test('ràdio revela els zombis a la vista', () => {
    const p = nitAmb(2); O.assegura(p);
    p.zombis = [{ id: 'z1', x: 30, z: 10, vida: 2, estat: 'camina' }];
    dona(p, 'direccio', 'radio');
    assert.equal(O.vista(p, 'direccio', 5).radar, undefined);
    O.usa(p, 'direccio', 'radio', null, { pos: { x: 0, z: 0 }, t: 5 });
    const v = O.vista(p, 'direccio', 6);
    assert.equal(v.radar.zombis.length, 1);
    assert.equal(O.vista(p, 'direccio', 30).radar, undefined);
  });

  test('desfibril·lador reanima un mort', () => {
    const p = nitAmb(2); O.assegura(p);
    ia(p, 'logistica', 5, 5);
    n.fesMal(p, 'logistica', 999, 'zombi', 3);
    assert.equal(p.jugs.logistica.viu, false);
    dona(p, 'direccio', 'desfibril·lador');
    assert.ok(O.usa(p, 'direccio', 'desfibril·lador', null, { pos: { x: 0, z: 0 } }).ok);
    assert.equal(p.jugs.logistica.viu, true);
    assert.equal(p.jugs.logistica.vida, 50);
  });

  test('antídot: desinfecta un ferit o fereix el zombi zero', () => {
    const p = nitAmb(3); O.assegura(p);
    p.comenca = T0 - 100000;
    const f = p.ferits.find((q) => q.nit === 3 && q.infectat);
    dona(p, 'direccio', 'antidot', 2);
    assert.ok(O.usa(p, 'direccio', 'antidot', null, { pos: { x: f.x, z: f.z + 1 } }).ok);
    assert.equal(f.infectat, false);
    p.zombis = [{ id: 'zb', x: 2, z: 0, vida: 58, boss: true, estat: 'camina' }];
    assert.ok(O.usa(p, 'direccio', 'antidot', null, { pos: { x: 0, z: 0 } }).ok);
    assert.equal(p.zombis[0].vida, 46);
  });

  test('no es fa servir res de ple ni mort ni sense tenir-ho', () => {
    const p = nitAmb(1); O.assegura(p);
    assert.match(O.usa(p, 'direccio', 'farmaciola', null, {}).error, /no el portes/);
    dona(p, 'direccio', 'farmaciola');
    p.jugs.direccio.viu = false;
    assert.match(O.usa(p, 'direccio', 'farmaciola', null, {}).error, /mort/);
  });
});

describe('els bots', () => {
  test('un bot recull el que té al costat i es cura quan toca', () => {
    const p = nitAmb(1); O.assegura(p);
    const it = p.obj.items.find((i) => !i.tancat);
    ia(p, 'infermeria', it.x + 0.5, it.z);
    const r = O.botTick(p, 'infermeria', p.pos.infermeria, { quan: T0 + 1000 });
    assert.ok(r.fet.some((x) => x.startsWith('agafa')));
    dona(p, 'infermeria', 'farmaciola');
    p.jugs.infermeria.vida = 30;
    const r2 = O.botTick(p, 'infermeria', p.pos.infermeria, { quan: T0 + 2000, t: 100 });
    assert.ok(r2.fet.includes('usa farmaciola'), r2.fet.join());
    assert.ok(p.jugs.infermeria.vida > 30);
  });
});
