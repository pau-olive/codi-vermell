/**
 * Les situacions de la nit (server/situacions-nit.js): tria, efectes sobre
 * l'estat real, relé dels minijocs cooperatius i bots que cobreixen el company.
 */

'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert');
const nit = require('../server/nit');
nit.totesOberts(); // aquestes proves fan servir tot l hospital des de la nit 1
const companys = require('../server/companys');
const S = require('../server/situacions-nit');

const T0 = 1e12;

/** Una partida a la nit `n`, sense zombis ni situacions programades (per forçar-ne a mà). */
function nitAmb(n = 1, { llavor = 42, buida = true, zombis = false } = {}) {
  const p = nit.creaPartida({ llavor });
  nit.comencaPartida(p, T0);
  p.nit = n;
  nit.segueix(p, T0);
  p.segons_nit = Math.max(p.segons_nit, 120); // la nit 1 és curta (30 s): aquestes proves necessiten temps
  if (buida) { if (!zombis) p.zombis = []; p.sit.llista = []; }
  return p;
}

/** Fa avançar el rellotge de la nit `s` segons. */
const a = (p, s) => { const q = T0 + s * 1000; nit.actualitza(p, q); return q; };

/** Programa una situació activa ara mateix. */
function activa(p, id, opcions = {}) {
  const s = S.afegeix(p, id, { surt: 0, caduca: 80, ...opcions });
  nit.actualitza(p, T0 + 1000);
  assert.equal(s.estat, 'activa');
  return s;
}

const ctx = (humans = ['direccio'], caps = []) => ({ humans, pos: () => null, caps });
const bo = { ok: true, errors: 0, ms: 5000 };
const T = (s) => T0 + s * 1000;

describe('el catàleg i la tria', () => {
  test('el catàleg es carrega del mateix fitxer que el client i és vàlid', () => {
    assert.equal(S.CAT.LLISTA.length, 25);
    assert.deepEqual(S.CAT.valida(), []);
  });

  test('tots els minijocs cooperatius que fa servir una situació estan marcats', () => {
    for (const x of S.CAT.LLISTA) {
      if (x.qui === 'parella') assert.ok(x.minijocs.every((m) => S.COOPERATIUS.includes(m.id)), x.id);
    }
  });

  test('la tria és determinista per llavor i nit', () => {
    const ids = (llavor, n) => { const p = nitAmb(n, { llavor, buida: false }); return p.sit.llista.map((x) => `${x.id}@${x.sala}:${x.x},${x.z}`); };
    assert.deepEqual(ids(7, 2), ids(7, 2));
    assert.notDeepEqual(ids(7, 2), ids(8, 2));
    assert.notDeepEqual(ids(7, 2), ids(7, 3));
  });

  test('cada nit en surten les que diu CFG, a sales diferents i dins els límits de la nit', () => {
    for (let n = 1; n <= 4; n++) {
      const p = nitAmb(n, { llavor: 99, buida: false });
      assert.equal(p.sit.llista.length, S.CFG.quantes[n - 1]);
      assert.equal(new Set(p.sit.llista.map((x) => x.sala)).size, p.sit.llista.length);
      for (const x of p.sit.llista) {
        const d = S.CAT.situacio(x.id);
        assert.ok(n >= d.minNit && n <= d.maxNit, `${x.id} a la nit ${n}`);
        assert.ok(x.surt < p.segons_nit && x.caduca > x.surt);
      }
    }
  });

  test('les situacions d\'una nit no es repeteixen a les següents', () => {
    const p = nit.creaPartida({ llavor: 3 });
    nit.comencaPartida(p, T0);
    const vistes = [];
    for (let n = 1; n <= 4; n++) {
      p.nit = n;
      nit.segueix(p, T0 + n * 1e6);
      for (const x of p.sit.llista) vistes.push(x.id);
      p.fase = 'cinematica';
    }
    assert.equal(new Set(vistes).size, vistes.length);
  });

  test('la dificultat creix: més situacions i fracassos més durs', () => {
    assert.ok(S.CFG.quantes[3] > S.CFG.quantes[0]);
    assert.ok(S.CFG.duresa[3] > S.CFG.duresa[0]);
    assert.ok(S.CFG.finestraFrac[3] < S.CFG.finestraFrac[0]);
  });

  test('la partida (amb p.sit) es pot desar a JSON', () => {
    const p = nitAmb(2, { buida: false });
    activa(p, 'apagada');
    const txt = JSON.stringify(p);
    assert.ok(txt.includes('apagada'));
  });
});

describe('quan surten i què passa amb elles', () => {
  test('una situació només és visible quan arriba el seu moment', () => {
    const p = nitAmb(1);
    S.afegeix(p, 'radio-avis', { surt: 30, caduca: 90 });
    a(p, 10);
    assert.equal(nit.vista(p, 'direccio', T(10)).situacio, null);
    a(p, 31);
    const v = nit.vista(p, 'direccio', T(31));
    assert.equal(v.situacio.id, 'radio-avis');
    assert.equal(v.situacio.estat, 'activa');
    assert.equal(typeof v.situacio.x, 'number');
    assert.ok(v.situacio.sala_nom);
    assert.deepEqual(v.situacio.minijocs, ['radio']);
  });

  test('la vista conserva els camps de sempre', () => {
    const p = nitAmb(1);
    const v = nit.vista(p, 'direccio', T(1));
    for (const k of ['fase', 'nit', 'totalNits', 'incident', 'zombis', 'pistoles', 'jo', 'resultats', 'final', 'ferits', 'restants']) {
      assert.ok(k in v, k);
    }
    assert.deepEqual(v.jo.minijocMsgs, []);
    assert.equal(v.jo.minijocConvit, null);
    assert.equal(v.sit.cura, 1);
  });

  test('apagada: la llum s\'apaga a l\'aparèixer i es pot recuperar', () => {
    const p = nitAmb(1);
    activa(p, 'apagada');
    assert.ok(nit.vista(p, 'direccio', T(1)).sit.llumsApagats > 20);
  });

  test('ferit crític: apareix un ferit vermell a la sala i l\'èxit el cura', () => {
    const p = nitAmb(1);
    const s = activa(p, 'ferit-critic', { sala: 'uci' });
    const f = p.ferits.find((x) => x.sit === 'ferit-critic');
    assert.equal(f.real, 'roig');
    assert.equal(f.sala, 'uci');
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(['direccio']), T(2));
    assert.equal(o.mode, 'bot');
    const r = S.resultat(p, 'direccio', { instancia: o.instancia, resultat: bo }, T(9));
    assert.equal(r.exit, true);
    assert.equal(f.curat_per, 'direccio');
    assert.equal(p.jugs.direccio.nitStats.curats, 1);
  });

  test('sala infectada: l\'infectat es neutralitza amb l\'èxit i es converteix amb el fracàs', () => {
    for (const exit of [true, false]) {
      const p = nitAmb(2);
      const s = activa(p, 'sala-infectada');
      const f = p.ferits.find((x) => x.sit === 'sala-infectada');
      assert.equal(f.infectat, true);
      const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
      S.resultat(p, 'direccio', { instancia: o.instancia, resultat: exit ? bo : { ok: false, errors: 1, ms: 3000 } }, T(9));
      if (exit) { assert.ok(f.curat_per); assert.equal(p.zombis.length, 0); }
      else { assert.equal(f.convertit, true); assert.ok(p.zombis.length >= 1); }
    }
  });

  test('si ningú no la fa, caduca i s\'aplica el fracàs (amb la duresa de la nit)', () => {
    const p = nitAmb(3);
    const s = S.afegeix(p, 'falta-medicina', { surt: 0, caduca: 20 });
    a(p, 1);
    assert.equal(s.estat, 'activa');
    a(p, 25);
    assert.equal(s.estat, 'fracas');
    assert.equal(s.motiu, 'caducada');
    assert.equal(nit.vista(p, 'direccio', T(25)).sit.cura, 0.8);
  });

  test('una situació resolta es continua veient uns segons i després desapareix', () => {
    const p = nitAmb(1);
    const s = activa(p, 'radio-avis');
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
    S.resultat(p, 'direccio', { instancia: o.instancia, resultat: bo }, T(9));
    assert.equal(nit.vista(p, 'direccio', T(10)).situacio.estat, 'resolta');
    assert.equal(nit.vista(p, 'direccio', T(9 + S.CFG.mostraResolta + 3)).situacio, null);
  });

  test('els resultats de la nit porten les situacions', () => {
    const p = nitAmb(1, { buida: false });
    const q = a(p, p.segons_nit + 1);
    void q;
    assert.equal(p.fase, 'resultats');
    const r = nit.vista(p, 'direccio', T(p.segons_nit + 1)).resultats[0];
    assert.ok(Array.isArray(r.situacions));
    assert.ok(r.situacions.every((x) => x.id && 'exit' in x));
  });
});

describe('els efectes sobre l\'estat real', () => {
  const s0 = (p) => ({ sala: 'uci', x: -20, z: -24, id: 'prova' });

  test('temps: allarga o escurça la nit però mai per sota d\'ara', () => {
    const p = nitAmb(1);
    const base = p.segons_nit;
    S.aplica(p, s0(p), { temps: 15 }, 10);
    assert.equal(p.segons_nit, base + 15);
    S.aplica(p, s0(p), { temps: -9999 }, 10);
    assert.ok(p.segons_nit >= 25);
  });

  test('escurçar la nit mai l\'allarga, ni quan la nit ja és a punt d\'acabar', () => {
    const p = nitAmb(1);
    const base = p.segons_nit;
    S.aplica(p, s0(p), { temps: -15 }, base - 2);
    assert.ok(p.segons_nit <= base);
    const s = S.afegeix(p, 'porta-encallada', { surt: 0, caduca: 5 });
    a(p, base - 1);
    assert.ok(p.segons_nit <= base);
    void s;
  });

  test('zombis: n\'afegeix i en treu (mai el boss)', () => {
    const p = nitAmb(4, { zombis: true });
    const boss = p.zombis.find((z) => z.boss);
    const abans = p.zombis.filter((z) => z.estat !== 'mort').length;
    S.aplica(p, s0(p), { zombis: 2 }, 10);
    assert.equal(p.zombis.filter((z) => z.estat !== 'mort').length, abans + 2);
    S.aplica(p, s0(p), { zombis: -50 }, 10);
    assert.equal(boss.estat !== 'mort', true);
    assert.equal(p.zombis.filter((z) => z.estat !== 'mort').length, 1);
    assert.equal(boss.vida > 0, true);
  });

  test('soroll: els zombis lluny tiren cap a la sala', () => {
    const p = nitAmb(2);
    const Z = require('../server/zombis');
    const z = Z.nou(p, -10, -10);
    S.aplica(p, s0(p), { soroll: 0.6 }, 10);
    assert.ok(z.ruta.length > 0);
    assert.equal(p.sit.soroll, 0.6);
  });

  test('ferits: arriben ferits nous a la sala', () => {
    const p = nitAmb(1);
    const n = p.ferits.length;
    S.aplica(p, s0(p), { ferits: 2 }, 10);
    assert.equal(p.ferits.length, n + 2);
    assert.ok(p.ferits.slice(-2).every((f) => f.sala === 'uci' && f.nit === 1 && f.entra >= 10));
  });

  test('curats: dona per salvats els vermells primer', () => {
    const p = nitAmb(1);
    S.aplica(p, s0(p), { ferits: 1 }, 5, { critic: true });
    const roig = p.ferits.find((f) => f.sit === undefined && false) || p.ferits[p.ferits.length - 1];
    roig.real = 'roig';
    const c = p.curats;
    S.aplica(p, s0(p), { curats: 1 }, 10, { rol: 'logistica' });
    assert.equal(p.curats, c + 1);
    assert.ok(roig.curat_per);
  });

  test('municio: a la nit 4 va a les pistoles de terra; abans, al banc de la nit 4', () => {
    const p = nitAmb(4);
    const suma = () => p.pistoles.reduce((a, g) => a + g.municio, 0);
    const abans = suma();
    S.aplica(p, s0(p), { municio: 5 }, 10);
    assert.equal(suma(), abans + 5);
    const q = nitAmb(2);
    S.aplica(q, s0(q), { municio: 3 }, 10);
    assert.equal(q.sit.banc, 3);
    const mun = (pp) => pp.pistoles.reduce((x, g) => x + g.municio, 0);
    q.nit = 4; q.fase = 'cinematica';
    nit.segueix(q, T0 + 9e6);
    assert.equal(q.sit.banc, 0);
    // el banc s'ha repartit a les pistoles noves (6 pistoles × munició base)
    assert.equal(mun(q), (nit.CFG.nit4.pistoles + Math.floor((q.curats3 || 0) / nit.CFG.perCuradesMunicio)) * nit.CFG.pistola.municio + 3);
  });

  test('vidaPacients: només els vermells i els infectats pateixen', () => {
    const p = nitAmb(1);
    p.ferits = p.ferits.filter((f) => f.nit === 1);
    p.ferits.forEach((f) => { f.entra = 0; });
    const verd = p.ferits.find((f) => f.real === 'verd' || f.real === 'groc') || p.ferits[0];
    verd.real = 'verd'; verd.infectat = false;
    const roig = p.ferits.find((f) => f !== verd);
    roig.real = 'roig'; roig.infectat = false;
    const v0 = verd.aguanta;
    const r0 = roig.aguanta;
    S.aplica(p, s0(p), { vidaPacients: -10 }, 1);
    assert.equal(verd.aguanta, v0);
    assert.equal(roig.aguanta, Math.max(1 - roig.entra + 4, r0 - 10));
  });

  test('llum, portes i cura', () => {
    const p = nitAmb(1);
    S.aplica(p, s0(p), { llumsApagats: 30, portesBloquejades: 1, cura: 1.2 }, 10);
    const v = nit.vista(p, 'direccio', T(10)).sit;
    assert.equal(v.llumsApagats, 30);
    assert.equal(v.portes.length, 1);
    assert.equal(v.portes[0].sala, 'uci');
    assert.equal(v.cura, 1.2);
    S.aplica(p, s0(p), { llumsApagats: -20 }, 10);
    assert.equal(p.sit.llumFins, 20);
    S.aplica(p, s0(p), { cura: 9 }, 10);
    assert.equal(p.sit.cura, S.CFG.curaMax);
    // La llum i les portes caduquen soles.
    a(p, 80);
    assert.equal(nit.vista(p, 'direccio', T(80)).sit.llumsApagats, 0);
    assert.equal(nit.vista(p, 'direccio', T(80)).sit.portes.length, 0);
  });

  test('la cura més ràpida acurça la durada de curar', () => {
    const p = nitAmb(1);
    const normal = nit.duradaCurar('direccio', p);
    p.sit.cura = 1.5;
    assert.ok(nit.duradaCurar('direccio', p) < normal);
    assert.equal(nit.duradaCurar('direccio'), normal);
  });
});

describe('obre / msg / resultat', () => {
  test('no es pot obrir res si no és la nit, ni una situació inactiva, ni de lluny', () => {
    const p = nitAmb(1);
    const s = S.afegeix(p, 'radio-avis', { surt: 50, caduca: 90 });
    assert.match(S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(5)).error, /no és activa/);
    a(p, 51);
    assert.match(S.obre(p, 'direccio', { situacio: 'no-existeix' }, ctx(), T(51)).error, /no és activa/);
    const lluny = { ...ctx(), pos: () => ({ x: s.x + 40, z: s.z }) };
    assert.match(S.obre(p, 'direccio', { situacio: s.id }, lluny, T(51)).error, /lluny/);
    p.jugs.direccio.viu = false;
    assert.match(S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(51)).error, /mort/);
  });

  test('minijoc individual: mode «sol», seed estable, resultat bo aplica l\'èxit', () => {
    const p = nitAmb(1);
    const s = activa(p, 'radio-avis');
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
    assert.equal(o.mode, 'sol');
    assert.equal(o.minijoc, 'radio');
    assert.equal(o.rol, 'A');
    assert.equal(typeof o.seed, 'number');
    const base = p.segons_nit;
    // Un segon jugador no pot entrar en un minijoc individual ocupat.
    assert.match(S.obre(p, 'logistica', { situacio: s.id }, ctx(['direccio', 'logistica']), T(3)).error, /algú/);
    const r = S.resultat(p, 'direccio', { instancia: o.instancia, resultat: bo }, T(9));
    assert.equal(r.exit, true);
    assert.equal(p.segons_nit, base + 10);
    assert.equal(s.estat, 'resolta');
    assert.equal(p.sit.banc, 2);
    // Repetir el resultat no el compta dues vegades.
    const r2 = S.resultat(p, 'direccio', { instancia: o.instancia, resultat: bo }, T(10));
    assert.equal(r2.repetit, true);
    assert.equal(p.segons_nit, base + 10);
  });

  test('el mateix reintent de l\'obertura dóna la mateixa instància', () => {
    const p = nitAmb(1);
    const s = activa(p, 'radio-avis');
    const o1 = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
    const o2 = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(3));
    assert.equal(o1.instancia, o2.instancia);
    assert.equal(o1.seed, o2.seed);
  });

  test('la seed és la mateixa per a una llavor i diferent entre minijocs', () => {
    const seed = (llavor) => {
      const p = nitAmb(1, { llavor });
      const s = activa(p, 'radio-avis');
      return S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2)).seed;
    };
    assert.equal(seed(5), seed(5));
    assert.notEqual(seed(5), seed(6));
  });

  test('parella amb dos humans: A espera, B s\'hi uneix amb el mateix seed i es passen missatges', () => {
    const p = nitAmb(1);
    const s = activa(p, 'ferit-critic');
    const humans = ['direccio', 'infermeria'];
    const oA = S.obre(p, 'direccio', { situacio: s.id }, ctx(humans), T(2));
    assert.equal(oA.mode, 'parella');
    assert.equal(oA.rol, 'A');
    assert.equal(oA.esperant, true);
    // L'altre veu el convit a la seva vista.
    const v = nit.vista(p, 'infermeria', T(3));
    assert.equal(v.jo.minijocConvit.instancia, oA.instancia);
    assert.equal(v.jo.minijocConvit.minijoc, 'reanimacio');
    assert.equal(nit.vista(p, 'logistica', T(3)).jo.minijocConvit, null);
    const oB = S.obre(p, 'infermeria', { situacio: s.id }, ctx(humans), T(4));
    assert.equal(oB.rol, 'B');
    assert.equal(oB.seed, oA.seed);
    assert.equal(oB.mode, 'parella');
    assert.deepEqual(oB.rols, { direccio: 'A', infermeria: 'B' });
    // Un tercer no hi entra.
    assert.match(S.obre(p, 'logistica', { situacio: s.id }, ctx([...humans, 'logistica']), T(4)).error, /algú/);
    // Relé.
    assert.match(S.msg(p, 'logistica', { instancia: oA.instancia, msg: { t: 'x' } }, T(5)).error, /participes/);
    const m1 = S.msg(p, 'direccio', { instancia: oA.instancia, msg: { t: 'comp' } }, T(5));
    assert.equal(m1.seq, 1);
    assert.deepEqual(m1.msgs, []); // el remitent no es rep a si mateix
    const m2 = S.msg(p, 'infermeria', { instancia: oA.instancia, msg: { t: 'vent' } }, T(6));
    assert.deepEqual(m2.msgs.map((x) => x.msg), [{ t: 'comp' }]); // sí rep el de l'altre
    const vB = nit.vista(p, 'infermeria', T(6)).jo.minijocMsgs;
    assert.deepEqual(vB.map((x) => [x.seq, x.de, x.instancia]), [[1, 'direccio', oA.instancia]]);
    const vA = nit.vista(p, 'direccio', T(6)).jo.minijocMsgs;
    assert.deepEqual(vA.map((x) => x.msg), [{ t: 'vent' }]);
    // Amb `des` només arriben els nous.
    assert.deepEqual(S.msg(p, 'infermeria', { instancia: oA.instancia, msg: { t: 'z' }, des: 1 }, T(6)).msgs, []);
    // Els missatges caduquen als 15 s.
    a(p, 30);
    assert.deepEqual(nit.vista(p, 'infermeria', T(30)).jo.minijocMsgs, []);
    // Tots dos envien resultat: el primer el decideix, el segon rep el mateix.
    const r = S.resultat(p, 'direccio', { instancia: oA.instancia, resultat: bo }, T(31));
    assert.equal(r.exit, true);
    assert.deepEqual(S.resultat(p, 'infermeria', { instancia: oA.instancia, resultat: { ok: false, errors: 9, ms: 4000 } }, T(32)).exit, true);
  });

  test('cooperatiu sense company humà: un bot cobreix el rol B, el més proper', () => {
    const p = nitAmb(1);
    const s = activa(p, 'ferit-critic', { sala: 'uci' });
    const caps = nit.ROLS.filter((r) => r !== 'direccio').map((r) => companys.creaCap(r));
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(['direccio'], caps), T(2));
    assert.equal(o.mode, 'bot');
    assert.ok(o.company && caps.some((c) => c.rol === o.company.rol));
    assert.equal(o.rols[o.company.rol], 'B');
    assert.equal(s.botsAssig[0], o.company.rol);
    // Si l'altre humà és mort, tampoc compta com a company.
    const q = nitAmb(1);
    const s2 = activa(q, 'ferit-critic');
    q.jugs.infermeria.viu = false;
    assert.equal(S.obre(q, 'direccio', { situacio: s2.id }, ctx(['direccio', 'infermeria']), T(2)).mode, 'bot');
  });

  test('demanar el bot quan el company humà no arriba', () => {
    const p = nitAmb(1);
    const s = activa(p, 'ferit-critic');
    const humans = ['direccio', 'infermeria'];
    const caps = ['logistica', 'comunicacio'].map((r) => companys.creaCap(r));
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(humans, caps), T(2));
    assert.equal(o.mode, 'parella');
    assert.match(S.demanaBot(p, 'infermeria', { instancia: o.instancia }, ctx(humans, caps), T(3)).error, /només qui/);
    const b = S.demanaBot(p, 'direccio', { instancia: o.instancia }, ctx(humans, caps), T(11));
    assert.equal(b.mode, 'bot');
    assert.ok(b.company);
    // Ja no es pot unir l'altre humà.
    assert.match(S.obre(p, 'infermeria', { situacio: s.id }, ctx(humans, caps), T(12)).error, /algú/);
  });

  test('fracàs: el resultat dolent aplica «fracas»; els errors de més també', () => {
    for (const r of [{ ok: false, errors: 2, ms: 3000 }]) {
      const p = nitAmb(2);
      const s = activa(p, 'finestra-trencada');
      const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
      assert.equal(o.mode, 'bot');
      const z0 = p.zombis.filter((z) => z.estat !== 'mort').length;
      const res = S.resultat(p, 'direccio', { instancia: o.instancia, resultat: r }, T(9));
      assert.equal(res.exit, false);
      assert.equal(s.estat, 'fracas');
      assert.ok(p.zombis.filter((z) => z.estat !== 'mort').length > z0);
    }
  });

  test('ESC no costa res: la situació continua oberta i es pot reintentar', () => {
    const p = nitAmb(1);
    const s = activa(p, 'radio-avis');
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
    const r = S.resultat(p, 'direccio', { instancia: o.instancia, resultat: { ok: false, motiu: 'esc', errors: 0, ms: 800 } }, T(3));
    assert.equal(r.abandonat, true);
    assert.equal(s.estat, 'activa');
    assert.equal(s.k, 0);
    const o2 = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(4));
    assert.notEqual(o2.instancia, o.instancia);
  });

  test('completar un minijoc SEMPRE resol, tant si és ràpid com si triga o té molts errors', () => {
    for (const r of [{ ok: true, errors: 0, ms: 20 }, { ok: true, errors: 40, ms: 600000 }]) {
      const p = nitAmb(1);
      const s = activa(p, 'radio-avis');
      const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
      assert.equal(S.resultat(p, 'direccio', { instancia: o.instancia, resultat: r }, T(2.2)).exit, true);
      assert.equal(s.estat, 'resolta');
    }
  });

  test('situació amb dos minijocs: es juguen en ordre i el primer fracàs la tanca', () => {
    const p = nitAmb(4);
    const s = activa(p, 'ona-final');
    const humans = ['direccio'];
    const o1 = S.obre(p, 'direccio', { situacio: s.id }, ctx(humans), T(2));
    assert.equal(o1.minijoc, 'barricada-doble');
    assert.equal(o1.k, 0);
    const r1 = S.resultat(p, 'direccio', { instancia: o1.instancia, resultat: bo }, T(9));
    assert.equal(r1.final, false);
    assert.equal(r1.seguent, 'generador');
    assert.equal(nit.vista(p, 'direccio', T(10)).situacio.progres, 1);
    const o2 = S.obre(p, 'direccio', { situacio: s.id }, ctx(humans), T(10));
    assert.equal(o2.minijoc, 'generador');
    assert.equal(o2.mode, 'sol');
    assert.notEqual(o2.seed, o1.seed);
    const r2 = S.resultat(p, 'direccio', { instancia: o2.instancia, resultat: bo }, T(18));
    assert.equal(r2.exit, true);
    assert.equal(s.estat, 'resolta');
    assert.deepEqual(s.participants, ['direccio']);
    // Fracàs al primer.
    const q = nitAmb(4);
    const s2 = activa(q, 'ona-final');
    const p1 = S.obre(q, 'direccio', { situacio: s2.id }, ctx(humans), T(2));
    const f = S.resultat(q, 'direccio', { instancia: p1.instancia, resultat: { ok: false, errors: 1, ms: 3000 } }, T(9));
    assert.equal(f.exit, false);
    assert.equal(f.final, true);
    assert.equal(s2.estat, 'fracas');
  });

  test('no es pot enviar res a una instància d\'una altra partida o inexistent', () => {
    const p = nitAmb(1);
    assert.match(S.msg(p, 'direccio', { instancia: 'xx', msg: 1 }, T(1)).error, /no és obert/);
    assert.match(S.resultat(p, 'direccio', { instancia: 'xx', resultat: bo }, T(1)).error, /no existeix/);
  });

  test('un minijoc que ningú no tanca es tanca sol i la situació continua', () => {
    const p = nitAmb(4);
    const s = activa(p, 'radio-avis', { caduca: 400 });
    const o = S.obre(p, 'direccio', { situacio: s.id }, ctx(), T(2));
    a(p, 2 + S.CFG.instMaxS + 2);
    assert.equal(p.sit.inst[o.instancia].estat, 'tancada');
    assert.equal(s.inst, null);
    assert.equal(s.estat, 'activa');
  });
});

describe('els bots fan el que ningú no fa', () => {
  const caps4 = () => nit.ROLS.map((r) => companys.creaCap(r));

  /** Fa córrer una nit amb només bots fins que passa `fins` segons. */
  function corre(p, caps, fins, dt = 0.5) {
    for (let s = 1; s <= fins; s += dt) {
      const q = T0 + s * 1000;
      nit.actualitza(p, q);
      if (p.fase !== 'nit') break;
      companys.pas(p, caps, dt, q);
      S.botsPas(p, caps, q, { humans: 0 });
      nit.actualitza(p, q);
    }
  }

  test('sense humans, els bots caminen fins a la situació, hi treballen i la resolen', () => {
    const p = nitAmb(1);
    p.ferits = []; // sense ferits que els distreguin
    const s = S.afegeix(p, 'radio-avis', { surt: 0, caduca: 100, sala: 'coordinacio' });
    const caps = caps4();
    corre(p, caps, 80);
    assert.ok(['resolta', 'fracas'].includes(s.estat), s.estat);
    assert.ok(s.participants.length >= 1);
    assert.equal(caps.some((c) => c.sitFeina), false, 'els bots tornen a ser lliures');
  });

  test('una de parella reclama dos bots', () => {
    const p = nitAmb(1);
    p.ferits = [];
    const s = S.afegeix(p, 'ferit-critic', { surt: 0, caduca: 100, sala: 'infermeria' });
    const caps = caps4();
    corre(p, caps, 8);
    assert.equal(s.botsAssig.length, 2);
    assert.equal(new Set(s.botsAssig).size, 2);
  });

  test('amb humans esperen més abans d\'ajudar', () => {
    const p = nitAmb(1);
    p.ferits = [];
    const s = S.afegeix(p, 'radio-avis', { surt: 0, caduca: 100 });
    const caps = caps4().slice(1);
    for (let t = 1; t < S.CFG.botEsperaAmbHumans - 3; t += 0.5) {
      nit.actualitza(p, T(t));
      S.botsPas(p, caps, T(t), { humans: 1 });
    }
    assert.equal(s.botsAssig.length, 0);
  });

  test('un bot a qui s\'acosta un zombi deixa la situació', () => {
    const p = nitAmb(1);
    p.ferits = [];
    const s = S.afegeix(p, 'radio-avis', { surt: 0, caduca: 100, sala: 'infermeria' });
    const caps = caps4();
    corre(p, caps, 6);
    const cap = caps.find((c) => c.sitFeina);
    assert.ok(cap);
    require('../server/zombis').nou(p, cap.x + 2, cap.z);
    nit.actualitza(p, T(6.5));
    S.botsPas(p, caps, T(6.5), { humans: 0 });
    assert.equal(cap.sitFeina ?? null, null);
    void s;
  });

  test('el cap que fa una situació no el mou companys.pas', () => {
    const p = nitAmb(1);
    const cap = companys.creaCap('direccio');
    cap.sitFeina = 'x';
    const x = cap.x;
    nit.actualitza(p, T(5));
    companys.pas(p, [cap], 0.5, T(5));
    assert.equal(cap.x, x);
  });
});

describe('minijocs d\'equip (2-4 seients)', () => {
  const caps = (rols) => rols.map((r) => companys.creaCap(r));
  const TOTS = nit.ROLS.slice();

  test('els 8 minijocs nous són cooperatius i les situacions d\'equip tenen rolLider', () => {
    for (const id of ['evacuacio', 'cobertura', 'triatge-cadena', 'cirurgia', 'reparteix', 'repara-generador', 'radio-codi', 'megafonia']) {
      assert.ok(S.COOPERATIUS.includes(id), id);
    }
    assert.equal(S.CAT.LLISTA_EQUIP.length, 8);
  });

  test('la tria inclou situacions d\'equip (rols presents) i són de la nit', () => {
    const vistes = new Set();
    for (let llavor = 1; llavor <= 40; llavor++) for (let n = 1; n <= 4; n++) {
      const p = nitAmb(n, { llavor, buida: false });
      for (const x of p.sit.llista) {
        const d = S.CAT.situacio(x.id);
        if (d.qui === 'equip') { vistes.add(x.id); assert.ok(n >= d.minNit && n <= d.maxNit); }
      }
    }
    assert.ok(vistes.size >= 6, [...vistes].join());
  });

  test('4 humans: seients A-D, A per al líder encara que obri un altre, i cada missatge arriba a TOTS els altres', () => {
    const p = nitAmb(2);
    const s = activa(p, 'evacuacio-urgent');
    const c = ctx(TOTS);
    const o = S.obre(p, 'logistica', { situacio: s.id }, c, T(2));
    assert.equal(o.jugadors, 4);
    assert.equal(o.mode, 'equip');
    assert.equal(o.rols.direccio, 'A');
    assert.equal(o.rol, 'B'); // qui obre va just després del líder
    assert.deepEqual(Object.values(o.rols).sort(), ['A', 'B', 'C', 'D']);
    assert.deepEqual(o.bots, []);
    assert.equal(o.lider, 'direccio');
    assert.deepEqual(o.convida.sort(), ['comunicacio', 'direccio', 'infermeria']);
    const seed = o.seed;
    for (const r of ['direccio', 'infermeria', 'comunicacio']) {
      assert.equal(nit.vista(p, r, T(3)).jo.minijocConvit.instancia, o.instancia);
      const j = S.obre(p, r, { situacio: s.id }, c, T(3));
      assert.equal(j.seed, seed);
      assert.equal(j.rol, o.rols[r]);
    }
    S.msg(p, 'direccio', { instancia: o.instancia, msg: { t: 'ordre', a: 1 } }, T(4));
    for (const r of ['logistica', 'infermeria', 'comunicacio']) {
      const m = nit.vista(p, r, T(4)).jo.minijocMsgs;
      assert.deepEqual(m.map((x) => [x.de, x.seient, x.msg.t]), [['direccio', 'A', 'ordre']], r);
    }
    assert.deepEqual(nit.vista(p, 'direccio', T(4)).jo.minijocMsgs, []);
    // El de l'emissor no s'envia a si mateix, però la resposta d'un altre sí que el porta.
    const rep = S.msg(p, 'comunicacio', { instancia: o.instancia, msg: { t: 'ok' } }, T(5));
    assert.deepEqual(rep.msgs.map((x) => x.de), ['direccio']);
    assert.equal(S.resultat(p, 'infermeria', { instancia: o.instancia, resultat: bo }, T(9)).exit, true);
    assert.deepEqual(s.participants.sort(), TOTS.slice().sort());
  });

  test('3 humans de 4 possibles en una situació de 2-3: se\'n queden 3 i no entra el quart', () => {
    const p = nitAmb(3);
    const s = activa(p, 'cobertura-municio');
    const c = ctx(TOTS);
    const o = S.obre(p, 'infermeria', { situacio: s.id }, c, T(2));
    assert.equal(o.jugadors, 3);
    assert.equal(Object.keys(o.rols).length, 3);
    assert.equal(o.rols.direccio, 'A');
    const fora = TOTS.find((r) => !o.rols[r]);
    assert.match(S.obre(p, fora, { situacio: s.id }, c, T(3)).error, /algú/);
  });

  test('2 humans: parella amb A per al líder i cap bot', () => {
    const p = nitAmb(1);
    const s = activa(p, 'triatge-ferit');
    const c = ctx(['logistica', 'infermeria']);
    const o = S.obre(p, 'logistica', { situacio: s.id }, c, T(2));
    assert.equal(o.mode, 'parella');
    assert.equal(o.jugadors, 2);
    assert.equal(o.rols.infermeria, 'A');
    assert.equal(o.rol, 'B');
    assert.deepEqual(o.bots, []);
  });

  test('1 humà: seients buits cobert per bots (coop.bots) i bots de la màquina assignats', () => {
    const p = nitAmb(1);
    const s = activa(p, 'repartiment-material');
    const c = ctx(['direccio'], caps(['infermeria', 'logistica', 'comunicacio']));
    const o = S.obre(p, 'direccio', { situacio: s.id }, c, T(2));
    assert.equal(o.mode, 'bot');
    assert.equal(o.jugadors, 2);
    assert.equal(o.rol, 'A'); // l'únic humà és el 1r seient
    assert.deepEqual(o.bots, ['B']);
    assert.equal(o.botsDe, 'direccio');
    assert.equal(o.companys.length, 1);
    assert.equal(o.companys[0].seient, 'B');
    assert.equal(s.botsAssig.length, 1);
  });

  test('si els convidats no vénen, el que ha obert demana bots pels seients lliures', () => {
    const p = nitAmb(1);
    const s = activa(p, 'generador-peces');
    const c = ctx(TOTS, caps([]));
    const cs = { ...c, humans: ['direccio', 'infermeria', 'logistica'], caps: caps(['comunicacio']) };
    const o = S.obre(p, 'direccio', { situacio: s.id }, cs, T(2));
    assert.equal(o.jugadors, 3);
    S.obre(p, 'infermeria', { situacio: s.id }, cs, T(3)); // un hi entra, l'altre no
    assert.match(S.demanaBot(p, 'infermeria', { instancia: o.instancia }, cs, T(11)).error, /només/);
    const b = S.demanaBot(p, 'direccio', { instancia: o.instancia }, cs, T(11));
    assert.equal(b.mode, 'parella');
    assert.equal(b.bots.length, 1);
    assert.equal(Object.keys(b.rols).length, 2);
    assert.equal(b.companys[0].rol, 'comunicacio');
  });

  test('bots sols poden fer una situació d\'equip', () => {
    const p = nitAmb(1);
    p.ferits = [];
    const s = S.afegeix(p, 'radio-traduccio', { surt: 0, caduca: 200, sala: 'infermeria' });
    const cs = nit.ROLS.map((r) => companys.creaCap(r));
    for (let t = 1; t <= 90 && s.estat !== 'resolta' && s.estat !== 'fracas'; t += 0.5) {
      nit.actualitza(p, T(t));
      companys.pas(p, cs, 0.5, T(t));
      S.botsPas(p, cs, T(t), { humans: 0 });
    }
    assert.ok(['resolta', 'fracas'].includes(s.estat));
    assert.equal(s.botsAssig.length, 0);
  });
});
