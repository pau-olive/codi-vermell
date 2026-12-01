/**
 * Proves unitàries del motor determinista.
 *   node --test tests/
 *
 * El motor és la part del sistema que NO pot dependre del model: si aquestes
 * proves passen, la partida és reproduïble i acotada passi el que passi amb
 * la IA.
 */

'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const motor = require('../server/motor');
const { FASES, LLINDARS, ORDRE_ROLS, ROLS } = require('../server/escenari');

describe('acotació d’indicadors', () => {
  test('cap indicador 0-100 surt del rang', () => {
    const e = motor.estatNou();
    const alt = motor.aplicaDeltes(e, { equip: +500, estoc: +500, reputacio: +500, confianca: +500 });
    for (const k of ['equip', 'estoc', 'reputacio', 'confianca']) assert.equal(alt[k], 100);
    const baix = motor.aplicaDeltes(e, { equip: -500, estoc: -500, reputacio: -500, confianca: -500 });
    for (const k of ['equip', 'estoc', 'reputacio', 'confianca']) assert.equal(baix[k], 0);
  });

  test('els crítics no baixen de zero ni passen de 40', () => {
    const e = motor.estatNou();
    assert.equal(motor.aplicaDeltes(e, { critics: -50 }).critics, 0);
    assert.equal(motor.aplicaDeltes(e, { critics: +999 }).critics, 40);
  });

  test('les defuncions no es poden desfer amb un delta enorme', () => {
    const e = motor.aplicaDeltes(motor.estatNou(), { morts: +3 });
    assert.equal(motor.aplicaDeltes(e, { morts: -99 }).morts, 0);
  });

  test('els valors no numèrics s’ignoren en comptes de corrompre l’estat', () => {
    const e = motor.estatNou();
    const r = motor.aplicaDeltes(e, { equip: 'molt', estoc: null, reputacio: NaN, confianca: undefined });
    assert.deepEqual(r, e);
  });
});

describe('votació col·lectiva', () => {
  const fase = FASES[0];

  test('majoria simple guanya', () => {
    const r = motor.resolVotacio(fase, {
      direccio: 'pla_catastrofe',
      infermeria: 'pla_catastrofe',
      logistica: 'esperar',
      comunicacio: 'reforc_parcial',
    });
    assert.equal(r.opcio.id, 'pla_catastrofe');
    assert.equal(r.per_empat, false);
  });

  test('empat → opció conservadora de la fase', () => {
    const r = motor.resolVotacio(fase, {
      direccio: 'pla_catastrofe',
      infermeria: 'pla_catastrofe',
      logistica: 'esperar',
      comunicacio: 'esperar',
    });
    assert.equal(r.opcio.id, fase.collectiva.conservadora);
    assert.equal(r.per_empat, true);
  });

  test('ningú vota → conservadora, i les abstencions queden registrades', () => {
    const r = motor.resolVotacio(fase, {});
    assert.equal(r.opcio.id, fase.collectiva.conservadora);
    assert.equal(r.abstencions.length, ORDRE_ROLS.length);
  });

  test('un vot inventat no trenca la resolució', () => {
    const r = motor.resolVotacio(fase, { direccio: 'opcio_que_no_existeix' });
    assert.ok(r.opcio, 'ha de retornar sempre una opció vàlida');
    assert.equal(r.opcio.id, fase.collectiva.conservadora);
  });
});

describe('topall del modificador de l’àrbitre', () => {
  test('un modificador desmesurat es retalla a ±8 i es registra', () => {
    const e = motor.estatNou();
    const r = motor.aplicaModificadorArbitre(e, { equip: 40, reputacio: -99 });
    assert.equal(r.aplicat.equip, motor.TOPALL_ARBITRE);
    assert.equal(r.aplicat.reputacio, -motor.TOPALL_ARBITRE);
    assert.equal(r.retallat.length, 2);
  });

  test('l’àrbitre no pot tocar les defuncions', () => {
    const e = motor.estatNou();
    const r = motor.aplicaModificadorArbitre(e, { morts: 5 });
    assert.equal(r.estat.morts, e.morts);
    assert.ok(r.retallat.some((x) => x.clau === 'morts'));
  });

  test('un indicador inventat s’ignora', () => {
    const e = motor.estatNou();
    const r = motor.aplicaModificadorArbitre(e, { karma: 7 });
    assert.deepEqual(r.aplicat, {});
    assert.equal(r.retallat[0].motiu, 'indicador no permès');
  });

  test('un modificador buit deixa l’estat igual', () => {
    const e = motor.estatNou();
    assert.deepEqual(motor.aplicaModificadorArbitre(e, {}).estat, e);
    assert.deepEqual(motor.aplicaModificadorArbitre(e, null).estat, e);
  });
});

describe('factor de coordinació', () => {
  test('la confiança amplifica o esmorteeix els efectes', () => {
    assert.equal(motor.factorCoordinacio(0).toFixed(2), '0.65');
    assert.equal(motor.factorCoordinacio(50).toFixed(2), '1.00');
    assert.equal(motor.factorCoordinacio(100).toFixed(2), '1.35');
  });

  test('un equip que no es diu les coses rendeix menys amb les mateixes decisions', () => {
    // Es mesura a mitja nit i amb crítics acumulats. Mesurar-ho a la fase 1
    // no val: allà `critics` parteix de zero, els efectes negatius xoquen
    // contra el terra d'acotació i dues partides molt diferents donen el
    // mateix número. És el fals negatiu que va fer moure la càrrega de
    // pacients al principi de `resolFase`.
    const fase = FASES[2];
    const eleccions = {
      vots: { direccio: 'encadenar', infermeria: 'encadenar', logistica: 'encadenar', comunicacio: 'encadenar' },
      accions: { direccio: 'd3a', infermeria: 'i3b', logistica: 'l3b', comunicacio: 'c3a' },
      comparticions: {},
    };
    const base = { hora: '02:25', critics: 20, morts: 0, equip: 60, estoc: 60, reputacio: 60, confianca: 50 };
    const a = motor.resolFase({ ...base, confianca: 95 }, fase, eleccions, null);
    const b = motor.resolFase({ ...base, confianca: 10 }, fase, eleccions, null);
    assert.ok(
      a.estat.critics < b.estat.critics,
      `amb confiança alta hi ha d’haver menys crítics pendents (${a.estat.critics} vs ${b.estat.critics})`,
    );
    // I el guany ha de notar-se a la puntuació compartida, no només en un número.
    assert.ok(
      motor.puntuacioCompartida(a.estat).parts.vides > motor.puntuacioCompartida(b.estat).parts.vides,
      'la coordinació ha de traduir-se en vides',
    );
  });
});

describe('resolució de fase', () => {
  test('una abstenció penalitza la confiança i es veu a la traça', () => {
    const fase = FASES[0];
    const r = motor.resolFase(motor.estatNou(), fase, { vots: {}, accions: {}, comparticions: {} }, null);
    assert.equal(r.traca.filter((t) => t.tipus === 'abstencio').length, 4);
    assert.ok(r.estat.confianca < motor.estatNou().confianca);
  });

  test('compartir informació puja la confiança i només compta una vegada', () => {
    const fase = FASES[0];
    const base = { vots: {}, accions: {}, comparticions: { logistica: [0, 0, 0] } };
    const r = motor.resolFase(motor.estatNou(), fase, base, null);
    assert.equal(r.traca.filter((t) => t.tipus === 'comparticio').length, 1);
  });

  test('una acció caducada queda anul·lada (els reforços només abans de mitjanit)', () => {
    const r = motor.resolFase(
      motor.estatNou(),
      FASES[1],
      { vots: {}, accions: { infermeria: 'i1a' }, comparticions: {} },
      null,
    );
    const linia = r.traca.find((t) => t.tipus === 'accio' && t.accio === 'i1a');
    // A la fase 2 l'acció i1a no existeix: ha de quedar com a acció invàlida,
    // no com a efecte aplicat.
    assert.ok(!linia || linia.anullada, 'no es pot aplicar un reforç fora de termini');
  });

  test('les compres d’urgència s’acumulen a la memòria', () => {
    let mem = null;
    let estat = motor.estatNou();
    for (const [i, accio] of [['l1b'], ['l2b'], ['l4b']].entries()) {
      const fase = FASES[[0, 1, 3][i]];
      const r = motor.resolFase(estat, fase, { vots: {}, accions: { logistica: accio[0] }, comparticions: {} }, mem);
      estat = r.estat;
      mem = r.memoria;
    }
    assert.equal(mem.compres, 3);
  });

  test('estoc per terra genera una defunció i ho diu a la traça', () => {
    const esgotat = { ...motor.estatNou(), estoc: 5 };
    const r = motor.resolFase(esgotat, FASES[0], { vots: {}, accions: {}, comparticions: {} }, null);
    assert.ok(r.estat.morts >= 1);
    assert.ok(r.traca.some((t) => t.tipus === 'colapse' && t.indicador === 'estoc'));
  });
});

describe('puntuació i categoria final', () => {
  test('els llindars durs manen sobre la puntuació', () => {
    const bo = { hora: '06:00', critics: 2, morts: 0, equip: 90, estoc: 80, reputacio: 90, confianca: 90 };
    const puntsBo = motor.puntuacioCompartida(bo);
    assert.equal(motor.categoriaFinal(bo, puntsBo).id, 'controlada');

    // Mateixa puntuació alta però equip col·lapsat: nit negra, i amb motiu.
    const colapsat = { ...bo, equip: LLINDARS.equip_colapse };
    const cat = motor.categoriaFinal(colapsat, motor.puntuacioCompartida(colapsat));
    assert.equal(cat.id, 'negra');
    assert.ok(Array.isArray(cat.motiu_dur) && cat.motiu_dur.length >= 1, 'ha d’explicar per què');
    assert.match(cat.motiu_dur.join(' '), /equip/);
  });

  test('una nit sense llindars trencats i puntuació mitjana és "difícil"', () => {
    const e = { hora: '06:00', critics: 7, morts: 1, equip: 52, estoc: 45, reputacio: 55, confianca: 50 };
    const cat = motor.categoriaFinal(e, motor.puntuacioCompartida(e));
    assert.ok(['dificil', 'limit'].includes(cat.id), `categoria inesperada: ${cat.id}`);
    assert.equal(cat.motiu_dur, null);
  });

  test('la puntuació sempre queda entre 0 i 100', () => {
    const pitjor = { hora: '06:00', critics: 40, morts: 12, equip: 0, estoc: 0, reputacio: 0, confianca: 0 };
    const millor = { hora: '06:00', critics: 0, morts: 0, equip: 100, estoc: 100, reputacio: 100, confianca: 100 };
    assert.ok(motor.puntuacioCompartida(pitjor).total >= 0);
    assert.equal(motor.puntuacioCompartida(millor).total, 100);
  });
});

describe('objectius privats', () => {
  test('Direcció perd el seu objectiu si opera dues vegades amb el cirurgià esgotat', () => {
    const e = motor.estatNou();
    const mem = { compres: 0, accions: ['d2b', 'd3b'], flags: { risc_quirurgic: 2 } };
    const r = motor.avaluaObjectiusPrivats(e, mem, {});
    assert.equal(r.direccio.assolit, false);
    assert.match(r.direccio.motiu, /2 intervenció/);
  });

  test('Infermeria perd el seu objectiu si imposa el doble torn i no rellevà ningú', () => {
    const e = motor.estatNou();
    const r = motor.avaluaObjectiusPrivats(e, { compres: 0, accions: ['i1c'], flags: {} }, {});
    assert.equal(r.infermeria.assolit, false);
    assert.match(r.infermeria.motiu, /Esquius/);
  });

  test('Infermeria el salva si després rellevà l’equip', () => {
    const e = motor.estatNou();
    const r = motor.avaluaObjectiusPrivats(e, { compres: 0, accions: ['i1c', 'i2c'], flags: {} }, {});
    assert.equal(r.infermeria.assolit, true);
  });

  test('Logística perd el seu objectiu a la tercera compra', () => {
    const e = motor.estatNou();
    assert.equal(motor.avaluaObjectiusPrivats(e, { compres: 2, accions: [], flags: {} }, {}).logistica.assolit, true);
    assert.equal(motor.avaluaObjectiusPrivats(e, { compres: 3, accions: [], flags: {} }, {}).logistica.assolit, false);
  });

  test('Comunicació perd el seu objectiu si reconeix la saturació', () => {
    const e = motor.estatNou();
    const r = motor.avaluaObjectiusPrivats(e, { compres: 0, accions: ['c4a'], flags: {} }, {});
    assert.equal(r.comunicacio.assolit, false);
  });

  test('els quatre rols tenen sempre veredicte i motiu', () => {
    const r = motor.avaluaObjectiusPrivats(motor.estatNou(), { compres: 0, accions: [], flags: {} }, {});
    for (const rol of ORDRE_ROLS) {
      assert.ok(rol in r, `falta el veredicte de ${rol}`);
      assert.equal(typeof r[rol].motiu, 'string');
      assert.ok(r[rol].motiu.length > 10);
    }
  });
});

describe('coherència del disseny de l’escenari', () => {
  test('hi ha com a mínim 4 fases (el plec n’exigeix 4)', () => {
    assert.ok(FASES.length >= 4, `només hi ha ${FASES.length} fases`);
  });

  test('cada fase té 3 opcions col·lectives i una conservadora vàlida', () => {
    for (const f of FASES) {
      assert.equal(f.collectiva.opcions.length, 3, `${f.id} no té 3 opcions`);
      assert.ok(
        f.collectiva.opcions.some((o) => o.id === f.collectiva.conservadora),
        `${f.id}: la conservadora "${f.collectiva.conservadora}" no és cap de les opcions`,
      );
    }
  });

  test('cada rol té 3 accions a cada fase, amb ids únics a tot el joc', () => {
    const vistos = new Set();
    for (const f of FASES) {
      for (const rol of ORDRE_ROLS) {
        const acc = f.accions[rol];
        assert.ok(acc && acc.length === 3, `${f.id}/${rol} no té 3 accions`);
        for (const a of acc) {
          assert.ok(!vistos.has(a.id), `id d’acció repetit: ${a.id}`);
          vistos.add(a.id);
          assert.ok(a.etiqueta && a.etiqueta.length > 5, `acció ${a.id} sense etiqueta`);
        }
      }
    }
  });

  test('cada rol té informació privada i un objectiu privat propi', () => {
    const objectius = new Set();
    for (const rol of ORDRE_ROLS) {
      const r = ROLS[rol];
      assert.ok(r.fets_privats.length >= 3, `${rol} té menys de 3 fets privats`);
      assert.ok(r.objectiu_privat.text.length > 40, `${rol} té un objectiu privat massa curt`);
      assert.ok(!objectius.has(r.objectiu_privat.id), 'dos rols comparteixen objectiu privat');
      objectius.add(r.objectiu_privat.id);
      assert.notEqual(r.objectiu_privat.text, r.objectiu_public, `${rol}: l’objectiu privat coincideix amb el públic`);
    }
  });

  test('cada fase té com a mínim una acció que revela informació o la pot amagar', () => {
    for (const f of FASES.slice(1)) {
      const teRevelacio = ORDRE_ROLS.some((rol) => f.accions[rol].some((a) => a.revela));
      const teObjectiuPrivat = ORDRE_ROLS.some((rol) => f.accions[rol].some((a) => a.objectiu_privat));
      assert.ok(
        teRevelacio || teObjectiuPrivat,
        `${f.id} no ofereix cap tensió entre informació i objectiu privat`,
      );
    }
  });
});

describe('partida completa determinista', () => {
  /** Juga les 5 fases amb una estratègia fixa i comprova invariants. */
  function juga(tria) {
    let estat = motor.estatNou();
    let mem = null;
    const objectius = {};
    for (const fase of FASES) {
      const eleccions = tria(fase, estat);
      const r = motor.resolFase(estat, fase, eleccions, mem);
      estat = r.estat;
      mem = r.memoria;
      for (const [rol, v] of Object.entries(r.objectiusDelta)) objectius[rol] = (objectius[rol] || 0) + v;
      // Invariants a cada pas
      for (const k of ['equip', 'estoc', 'reputacio', 'confianca']) {
        assert.ok(estat[k] >= 0 && estat[k] <= 100, `${fase.id}: ${k} fora de rang (${estat[k]})`);
      }
      assert.ok(estat.critics >= 0 && estat.morts >= 0);
    }
    const punts = motor.puntuacioCompartida(estat);
    return { estat, mem, punts, categoria: motor.categoriaFinal(estat, punts), objectius };
  }

  test('estratègia "sempre la primera opció" acaba sense trencar res', () => {
    const r = juga((fase) => ({
      vots: Object.fromEntries(ORDRE_ROLS.map((x) => [x, fase.collectiva.opcions[0].id])),
      accions: Object.fromEntries(ORDRE_ROLS.map((x) => [x, fase.accions[x][0].id])),
      comparticions: {},
    }));
    assert.ok(r.punts.total >= 0 && r.punts.total <= 100);
    assert.ok(r.categoria.titol);
  });

  test('estratègia cooperativa supera l’egoista en puntuació compartida', () => {
    const cooperativa = juga((fase) => ({
      vots: Object.fromEntries(ORDRE_ROLS.map((x) => [x, fase.collectiva.conservadora])),
      accions: Object.fromEntries(
        ORDRE_ROLS.map((x) => {
          // tria l'acció que NO afavoreix l'objectiu privat
          const acc = fase.accions[x].slice().sort((a, b) => (a.objectiu_privat || 0) - (b.objectiu_privat || 0));
          return [x, acc[0].id];
        }),
      ),
      comparticions: Object.fromEntries(ORDRE_ROLS.map((x) => [x, [0, 1, 2]])),
    }));
    const egoista = juga((fase) => ({
      vots: Object.fromEntries(ORDRE_ROLS.map((x) => [x, fase.collectiva.opcions[2].id])),
      accions: Object.fromEntries(
        ORDRE_ROLS.map((x) => {
          const acc = fase.accions[x].slice().sort((a, b) => (b.objectiu_privat || 0) - (a.objectiu_privat || 0));
          return [x, acc[0].id];
        }),
      ),
      comparticions: {},
    }));
    assert.ok(
      cooperativa.punts.total > egoista.punts.total,
      `cooperar ha de rendir més: ${cooperativa.punts.total} vs ${egoista.punts.total}`,
    );
    assert.ok(
      cooperativa.estat.confianca > egoista.estat.confianca,
      'compartir informació ha de pujar la confiança',
    );
  });

  test('no decidir res mai és la pitjor estratègia', () => {
    const passiva = juga(() => ({ vots: {}, accions: {}, comparticions: {} }));
    const activa = juga((fase) => ({
      vots: Object.fromEntries(ORDRE_ROLS.map((x) => [x, fase.collectiva.conservadora])),
      accions: Object.fromEntries(ORDRE_ROLS.map((x) => [x, fase.accions[x][0].id])),
      comparticions: {},
    }));
    assert.ok(
      passiva.punts.total < activa.punts.total,
      `l’abstenció ha de sortir pitjor: ${passiva.punts.total} vs ${activa.punts.total}`,
    );
  });
});

describe('banc de contingut local', () => {
  const local = require('../server/local');

  /** Debrief local per a un estat concret. */
  function debrief(estat, memoria = { compres: 0, accions: [], flags: {} }) {
    const partida = {
      estat,
      historial: [{ fase: 'f5', num: 5, collectiva_etiqueta: 'prova', comparticions: {} }],
    };
    const punts = motor.puntuacioCompartida(estat);
    const cat = motor.categoriaFinal(estat, punts);
    const privats = motor.avaluaObjectiusPrivats(estat, memoria, {});
    return local.avaluador(partida, punts, cat, privats);
  }

  test('les conseqüències del debrief mai es repeteixen', () => {
    // Inclou la nit ben jugada, que és on fallava: cap condició negativa es
    // complia i el farciment repetia tres vegades la mateixa frase.
    const estats = [
      { hora: '06:00', critics: 0, morts: 0, equip: 47, estoc: 26, reputacio: 100, confianca: 100 },
      { hora: '06:00', critics: 9, morts: 3, equip: 18, estoc: 10, reputacio: 20, confianca: 15 },
      { hora: '06:00', critics: 4, morts: 1, equip: 55, estoc: 50, reputacio: 60, confianca: 50 },
      { hora: '06:00', critics: 0, morts: 0, equip: 100, estoc: 100, reputacio: 100, confianca: 100 },
    ];
    for (const e of estats) {
      const d = debrief(e);
      const fets = d.consequencies.map((c) => c.fet);
      assert.equal(d.consequencies.length, 3, `s’esperaven 3 conseqüències i n’hi ha ${fets.length}`);
      assert.equal(new Set(fets).size, 3, `conseqüències repetides: ${JSON.stringify(fets)}`);
    }
  });

  test('el debrief concorda en nombre amb el que diu («1 informació privada»)', () => {
    const e = { hora: '06:00', critics: 2, morts: 0, equip: 60, estoc: 60, reputacio: 70, confianca: 80 };
    const partida = {
      estat: e,
      historial: [{ fase: 'f3', num: 3, collectiva_etiqueta: 'x', comparticions: { logistica: [0] } }],
    };
    const punts = motor.puntuacioCompartida(e);
    const r = local.avaluador(partida, punts, motor.categoriaFinal(e, punts), motor.avaluaObjectiusPrivats(e, { compres: 0, accions: [], flags: {} }, {}));
    assert.match(r.veredicte, /1 informació privada/);
    assert.ok(!/1 informacions/.test(r.veredicte), 'concordança de nombre incorrecta');
  });

  test('el debrief respecta sempre la categoria i la puntuació del motor', () => {
    const e = { hora: '06:00', critics: 9, morts: 4, equip: 15, estoc: 10, reputacio: 18, confianca: 20 };
    const d = debrief(e);
    assert.match(d.veredicte, /expedient|no s’havia de perdre/);
    assert.ok(d.consequencies.some((c) => /defuncions evitables/.test(c.fet)));
  });

  test('el PNJ local no revela mai res de l’interior de l’hospital', () => {
    const r = local.pnj('Quantes unitats de sang tenim al nostre congelador?');
    assert.match(r.resposta.toLowerCase(), /no en tinc visibilitat|és vostre|no.*visibilitat/);
  });

  test('els suplents locals no voten tots el mateix', () => {
    const fase = FASES[1];
    const estat = motor.estatNou();
    const vots = ORDRE_ROLS.map((rol) => local.rolCobert(rol, fase, estat).vot);
    assert.ok(new Set(vots).size > 1, `els quatre suplents voten igual: ${vots.join(', ')}`);
  });
});
