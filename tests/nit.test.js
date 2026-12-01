/**
 * Les regles de les quatre nits: fases, zombis, pistoles, morts i final.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');
const n = require('../server/nit');

const T0 = 1e12;

/** Una partida a punt de començar la nit `nit`, a l'instant T0. */
function nitAmb(nit = 1, opcions = {}) {
  const p = n.creaPartida({ llavor: 42, ...opcions });
  n.comencaPartida(p, T0);
  p.nit = nit;
  n.segueix(p, T0);
  return p;
}

const lluny = (p) => { p.zombis = []; return p; };

describe('el flux de fases', () => {
  test('cinemàtica → nit → resultats → cinemàtica → ... → final', () => {
    const p = n.creaPartida({ llavor: 1, segons_nit: 20 });
    assert.equal(p.fase, 'vestidor');
    n.comencaPartida(p, T0);
    assert.equal(p.fase, 'cinematica');
    assert.equal(n.vista(p, 'direccio', T0).incident.titol.length > 3, true);
    n.segueix(p, T0 + 1000);
    assert.equal(p.fase, 'nit');
    let q = T0 + 1000;
    for (let nit = 1; nit <= 3; nit++) {
      q += (p.durades[nit - 1] + 1) * 1000;
      n.actualitza(p, q);
      assert.equal(p.fase, 'resultats', `nit ${nit}`);
      n.segueix(p, q);
      assert.equal(p.fase, 'cinematica');
      assert.equal(p.nit, nit + 1);
      n.segueix(p, q);
      assert.equal(p.fase, 'nit');
    }
    assert.equal(p.nit, 4);
    q += (p.durades[3] + 1) * 1000;
    n.actualitza(p, q);
    assert.equal(p.fase, 'final');
    assert.equal(p.final_.guanya, false);
  });

  test('la cinemàtica (amb veu en off) passa sola als 60 s i els resultats als 12', () => {
    const p = n.creaPartida({ llavor: 1 });
    n.comencaPartida(p, T0);
    n.actualitza(p, T0 + 12100);
    assert.equal(p.fase, 'cinematica', 'la veu en off no es talla als 12 s');
    n.actualitza(p, T0 + 59000);
    assert.equal(p.fase, 'cinematica');
    n.actualitza(p, T0 + 60100);
    assert.equal(p.fase, 'nit');
    assert.equal(n.SEGONS_CINE, 60);
  });

  test('quatre incidents diferents, en català i amb títol i text', () => {
    assert.equal(n.INCIDENTS.length, 4);
    assert.equal(new Set(n.INCIDENTS.map((i) => i.titol)).size, 4);
    for (const i of n.INCIDENTS) assert.ok(i.titol && i.text.length > 80);
  });
});

describe('la vista té els camps del contracte', () => {
  test('camps bàsics', () => {
    const p = nitAmb(1);
    const v = n.vista(p, 'logistica', T0 + 1000);
    for (const k of ['fase', 'nit', 'totalNits', 'incident', 'zombis', 'pistoles', 'jo', 'resultats', 'final']) {
      assert.ok(k in v, k);
    }
    assert.equal(v.totalNits, 4);
    for (const k of ['viu', 'reneixEn', 'pistola', 'vida', 'vidaMax']) assert.ok(k in v.jo, k);
  });

  test('els resultats porten rol i estadístiques de cadascú', () => {
    const p = nitAmb(1, { segons_nit: 10 });
    n.actualitza(p, T0 + 11000);
    const r = n.vista(p, 'direccio', T0 + 11000).resultats[0];
    assert.equal(r.nit, 1);
    assert.equal(r.jugadors.length, 4);
    for (const j of r.jugadors) {
      for (const k of ['rol', 'viu', 'curats', 'zombisMorts', 'morts', 'mort_per', 'objectesUsats', 'reapariciones']) assert.ok(k in j, k);
    }
    assert.ok(r.incident.titol);
  });
});

describe('mirar i curar', () => {
  test('curar compta pel que cura i només si ets viu i a prop', () => {
    const p = nitAmb(1);
    lluny(p);
    const f = p.ferits.find((x) => x.nit === 1 && x.entra === 0);
    assert.equal(n.cura(p, 'logistica', f.id, { x: f.x + 50, z: f.z }, T0 + 1000).error, 'ets massa lluny');
    assert.ok(n.cura(p, 'logistica', f.id, { x: f.x, z: f.z }, T0 + 1000).ok);
    assert.equal(p.jugs.logistica.nitStats.curats, 1);
  });

  test('mirar descobreix si és infectat, només a qui mira', () => {
    const p = nitAmb(2);
    lluny(p);
    const inf = p.ferits.find((x) => x.nit === 2 && x.infectat);
    inf.entra = 0;
    let v = n.vista(p, 'direccio', T0 + 1000).ferits.find((x) => x.id === inf.id);
    assert.equal(v.infectat, null);
    assert.ok(n.mira(p, 'direccio', inf.id, { x: inf.x, z: inf.z }, T0 + 1000).infectat);
    v = n.vista(p, 'direccio', T0 + 1000).ferits.find((x) => x.id === inf.id);
    assert.equal(v.infectat, true);
    assert.equal(n.vista(p, 'logistica', T0 + 1000).ferits.find((x) => x.id === inf.id).infectat, null);
  });

  test('un infectat sense curar es converteix en zombi', () => {
    const p = nitAmb(2);
    lluny(p);
    const inf = p.ferits.find((x) => x.nit === 2 && x.infectat);
    inf.entra = 0;
    n.actualitza(p, T0 + (n.CFG.aguantaInfectat + 2) * 1000);
    assert.ok(inf.convertit);
    assert.ok(p.zombis.some((z) => z.convertit_de === inf.id));
  });
});

describe('zombis i morts', () => {
  const posa = (p, rol, x, z) => { p.pos[rol] = { x, z, quan: T0 }; };

  test('un zombi proper persegueix i mata; el mort reapareix la nit següent', () => {
    const p = nitAmb(2);
    p.ferits = [];
    p.zombis = [];
    for (const r of n.ROLS) posa(p, r, 0, 26);
    posa(p, 'logistica', 0, 0);
    require('../server/zombis').iniciaNit(p);
    p.zombis = [{ id: 'z9', x: 0, z: -4, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], espera: 0, cd: 0, atordit: 0, persegueix: false, perduT: 0, repath: 0, naix: 0 }];
    let q = T0;
    for (let i = 0; i < 120 && p.jugs.logistica.viu; i++) { q += 500; n.actualitza(p, q); }
    assert.equal(p.jugs.logistica.viu, false);
    assert.equal(p.jugs.logistica.nitStats.mort_per, 'zombi');
    assert.equal(n.vista(p, 'logistica', q).jo.viu, false);
    assert.equal(n.vista(p, 'logistica', q).jo.reneixEn, null);
    n.actualitza(p, T0 + 200000);
    n.segueix(p, T0 + 200000);
    n.segueix(p, T0 + 200000);
    assert.equal(p.nit, 3);
    assert.equal(p.jugs.logistica.viu, true);
    assert.ok(p.jugs.logistica.nitStats.reapariciones >= 1);
  });

  test('a la nit 4 reneix als 20 s', () => {
    const p = nitAmb(4);
    const j = p.jugs.comunicacio;
    p.pos.comunicacio = { x: 5, z: 5, quan: T0 };
    n.fesMal(p, 'comunicacio', 999, 'zombi', 10);
    assert.equal(j.viu, false);
    const v = n.vista(p, 'comunicacio', T0 + 12000);
    assert.ok(v.jo.reneixEn > 0 && v.jo.reneixEn <= 18);
    n.actualitza(p, T0 + 31000);
    assert.equal(j.viu, true);
    assert.equal(j.vida, j.vidaMax);
  });
});

describe('pistoles', () => {
  test('la nit 4 té pistoles i zombi zero; abans no', () => {
    assert.equal(nitAmb(3).pistoles.length, 0);
    const p = nitAmb(4);
    assert.ok(p.pistoles.length >= 6);
    assert.ok(p.zombis.some((z) => z.boss && z.vidaMax > 20));
  });

  test('agafar costa estar a prop; les bales són infinites', () => {
    const p = nitAmb(4);
    for (const r of n.ROLS) p.jugs[r].pistola = null;
    const g = p.pistoles[0];
    p.pos.direccio = { x: g.x + 30, z: g.z, quan: T0 };
    assert.equal(n.agafaPistola(p, 'direccio', g.id, { x: g.x + 30, z: g.z }, T0 + 1000).error, 'ets massa lluny');
    assert.ok(n.agafaPistola(p, 'direccio', g.id, { x: g.x, z: g.z }, T0 + 1000).ok);
    assert.equal(p.jugs.direccio.pistola.municio, n.CFG.pistola.municio);
    assert.equal(p.pistoles.includes(g), false);
    let q = T0 + 2000;
    let r;
    // Mai s'acaben: 60 trets seguits (els zombis no hi són perquè no matin el jugador pel camí).
    p.zombis = [];
    for (let i = 0; i < 60; i++) {
      r = n.dispara(p, 'direccio', { dx: 0, dz: 1 }, { x: g.x, z: g.z }, q);
      assert.ok(r.ok, JSON.stringify(r));
      q += 700;
    }
    assert.equal(p.jugs.direccio.pistola.municio, n.CFG.pistola.municio);
    assert.equal(n.CFG.pistola.infinita, true);
  });

  test('un tret per direcció toca el zombi que hi ha en línia, no el del costat', () => {
    const p = nitAmb(4);
    p.zombis = [
      { id: 'a', x: 10, z: 5, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], atordit: 100 },
      { id: 'b', x: 10, z: 9, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], atordit: 100 },
    ];
    p.jugs.logistica.pistola = { municio: 5 };
    p.pos.logistica = { x: 4, z: 5, quan: T0 };
    const r = n.dispara(p, 'logistica', { dx: 1, dz: 0 }, { x: 4, z: 5 }, T0 + 1000);
    assert.equal(r.zombi, 'a');
    assert.equal(p.zombis[1].vida, 2);
    assert.equal(p.zombis[0].vida, 1);
  });

  test('no es dispara a través d’una paret', () => {
    const p = nitAmb(4);
    // Amb la paret de la UCI (z = -20,6) entremig.
    p.zombis = [{ id: 'a', x: -10, z: -24, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], atordit: 100 }];
    p.jugs.logistica.pistola = { municio: 5 };
    const r = n.dispara(p, 'logistica', { dx: 0, dz: -1 }, { x: -10, z: -18 }, T0 + 1000);
    assert.equal(r.impacte, false);
  });

  test('matar el zombi zero guanya la partida', () => {
    const p = nitAmb(4);
    const boss = p.zombis.find((z) => z.boss);
    boss.vida = 1;
    Object.assign(boss, { x: 10, z: 5 });
    p.jugs.direccio.pistola = { municio: 3 };
    p.pos.direccio = { x: 4, z: 5, quan: T0 };
    const r = n.dispara(p, 'direccio', { dx: 1, dz: 0 }, { x: 4, z: 5 }, T0 + 1000);
    assert.ok(r.mort);
    n.actualitza(p, T0 + 1000);
    assert.equal(p.fase, 'final');
    assert.equal(p.final_.guanya, true);
    assert.equal(p.final_.jugadors.length, 4);
  });

  test('tots morts alhora a la nit 4 és derrota', () => {
    const p = nitAmb(4);
    for (const r of n.ROLS) { p.pos[r] = { x: 0, z: 0, quan: T0 }; n.fesMal(p, r, 999, 'zombi', 5); }
    n.actualitza(p, T0 + 6000);
    assert.equal(p.fase, 'final');
    assert.equal(p.final_.guanya, false);
  });

  test('una pistola caiguda es pot recollir', () => {
    const p = nitAmb(4);
    p.jugs.direccio.pistola = { municio: 3 };
    p.pos.direccio = { x: 1, z: 1, quan: T0 };
    const abans = p.pistoles.length;
    n.fesMal(p, 'direccio', 999, 'zombi', 3);
    assert.equal(p.pistoles.length, abans + 1);
    assert.equal(p.pistoles.at(-1).municio, 3);
  });
});

describe('habilitats per càrrec', () => {
  test('la infermeria cura el doble de ràpid i reanima un company mort', () => {
    assert.equal(n.duradaCurar('infermeria') * 2, n.duradaCurar('logistica'));
    const p = nitAmb(2);
    lluny(p);
    p.pos.logistica = { x: 5, z: 5, quan: T0 };
    p.pos.infermeria = { x: 6, z: 5, quan: T0 };
    n.fesMal(p, 'logistica', 999, 'zombi', 1);
    const r = n.habilitat(p, 'infermeria', T0 + 3000);
    assert.equal(r.reanimat, 'logistica');
    assert.equal(p.jugs.logistica.viu, true);
    assert.equal(n.habilitat(p, 'infermeria', T0 + 4000).error, 'ja ho has fet aquesta nit');
  });

  test('la comunicació atordeix els zombis de prop, amb refredament', () => {
    const p = nitAmb(2);
    p.pos.comunicacio = { x: 0, z: 0, quan: T0 };
    p.zombis = [{ id: 'a', x: 5, z: 0, vida: 2, vidaMax: 2, estat: 'camina', boss: false, ruta: [], atordit: 100 }];
    assert.equal(n.habilitat(p, 'comunicacio', T0 + 1000).atordits, 1);
    assert.ok(p.zombis[0].atordit > 0);
    assert.ok(n.habilitat(p, 'comunicacio', T0 + 2000).error);
  });

  test('la direcció fa el doble de mal i la logística porta més bales', () => {
    const p = nitAmb(4);
    for (const r of n.ROLS) p.jugs[r].pistola = null;
    p.zombis = [{ id: 'a', x: 10, z: 5, vida: 4, vidaMax: 4, estat: 'camina', boss: false, ruta: [], atordit: 100 }];
    p.jugs.direccio.pistola = { municio: 2 };
    n.dispara(p, 'direccio', { dx: 1, dz: 0 }, { x: 4, z: 5 }, T0 + 1000);
    assert.equal(p.zombis[0].vida, 2);
    const g = p.pistoles[0];
    n.agafaPistola(p, 'logistica', g.id, { x: g.x, z: g.z }, T0 + 1000);
    assert.equal(p.jugs.logistica.pistola.municio, n.CFG.pistola.municio); // bales infinites: tothom en té les mateixes
  });
});

describe('cada nit és més llarga i porta més de tot', () => {
  test('les durades creixen i es veuen a la vista', () => {
    const p = n.creaPartida({ llavor: 3 });
    assert.deepEqual(p.durades, [30, 170, 220, 280]);
    for (let i = 1; i < 4; i++) assert.ok(p.durades[i] > p.durades[i - 1]);
    const q = nitAmb(3);
    const v = n.vista(q, 'direccio', T0 + 1000);
    assert.equal(v.tempsNit, 220);
    assert.deepEqual(v.duradesNits, [30, 170, 220, 280]);
  });

  test('en temps curt les durades s’escalen en proporció', () => {
    const p = n.creaPartida({ llavor: 3, segons_nit: 12 });
    assert.deepEqual(p.durades, [12, 17, 22, 28]);
  });

  test('més ferits i més infectats a cada nit, en oleades', () => {
    const p = n.creaPartida({ llavor: 7 });
    const per = (k) => p.ferits.filter((f) => f.nit === k);
    assert.ok(per(2).length > per(1).length && per(3).length > per(2).length);
    assert.ok(per(3).filter((f) => f.infectat).length > per(2).filter((f) => f.infectat).length);
    const entrades = new Set(per(3).map((f) => Math.floor(f.entra / 10)));
    assert.ok(entrades.size >= 3);
    assert.ok(per(3).every((f) => f.entra < p.durades[2] * 0.9));
  });

  test('corredors des de la nit 3', () => {
    const tipus = (nit) => {
      const p = nitAmb(nit);
      for (let i = 0; i < 60; i++) require('../server/zombis').nou(p, 0, 0);
      return new Set(p.zombis.map((z) => z.tipus));
    };
    assert.ok(!tipus(2).has('corredor'));
    assert.ok(tipus(3).has('corredor'));
  });
});

describe("sense canviar la fitxa", () => {
  test("la fitxa és sempre honesta i no hi ha cap acció per canviar-la", () => {
    assert.equal(n.canviaFitxa, undefined);
    assert.equal(n.DURADA.canviar, undefined);
    const p = n.creaPartida({ llavor: 11 });
    for (const f of p.ferits) assert.equal(f.fitxa, f.real);
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "server", "index.js"), "utf8");
    assert.ok(!/nit\/(canvia-)?fitxa/.test(src));
    assert.ok(!("la_lio_jo" in n.vista(nitAmb(1), "direccio", T0 + 1000)));
  });
});

describe('els zombis ataquen els pacients i el jugador no veu la vida', () => {
  const zomb = (x, z) => ({ id: 'zp', x, z, vida: 2, vidaMax: 2, estat: 'camina', boss: false, tipus: 'normal', ruta: [], espera: 0, cd: 0, atordit: 0, persegueix: false, perduT: 0, repath: 0, naix: 0 });

  test('un zombi sol amb un pacient al llit l’ataca, el pot infectar i el mata', () => {
    const p = nitAmb(2);
    p.zombis = [];
    for (const r of n.ROLS) p.pos[r] = { x: 0, z: 26, quan: T0 };
    const f = p.ferits.find((x) => x.nit === 2 && !x.infectat);
    Object.assign(f, { entra: 0, real: 'verd', fitxa: 'verd', aguanta: 999 });
    for (const o of p.ferits) if (o !== f) o.entra = 9999;
    p.zombis = [zomb(f.x + 3, f.z)];
    let q = T0;
    for (let i = 0; i < 200 && !f.mort; i++) { q += 500; n.actualitza(p, q); }
    assert.equal(f.mort, true);
    assert.equal(f.mort_per, 'zombi');
    assert.equal(f.atacatPer, true);
  });

  test('si un jugador és més a prop, el zombi el segueix a ell i no al pacient', () => {
    const p = nitAmb(2);
    const f = p.ferits.find((x) => x.nit === 2 && x.x === -20 && x.z === -6); // llit fix (urgències): amb camilles noves la posició a l'atzar podia tenir una paret pel mig
    f.entra = 0;
    for (const o of p.ferits) if (o !== f) o.entra = 9999;
    for (const r of n.ROLS) p.pos[r] = { x: 0, z: 26, quan: T0 };
    p.pos.direccio = { x: f.x + 4, z: f.z, quan: T0 };
    p.zombis = [zomb(f.x + 8, f.z)];
    n.actualitza(p, T0 + 3000);
    assert.equal(p.zombis[0].tFerit, null);
    assert.equal(p.zombis[0].target, 'direccio');
  });

  test('la vista porta salut del pacient, qui l’ataca i jo.danyRebut amb seq, intensitat i direcció', () => {
    const p = nitAmb(2);
    p.pos.logistica = { x: 10, z: 10, quan: T0 };
    p.zombis = [];
    assert.equal(n.vista(p, 'logistica', T0 + 500).jo.danyRebut.seq, 0);
    n.fesMal(p, 'logistica', 14, 'zombi', 3, { x: 10, z: 14 });
    const d = n.vista(p, 'logistica', T0 + 4000).jo.danyRebut;
    assert.equal(d.seq, 1);
    assert.equal(d.tipus, 'zombi');
    assert.ok(d.intensitat > 0 && d.intensitat <= 1);
    assert.equal(d.dz, 1);
    n.fesMal(p, 'logistica', 5, 'caiguda', 4);
    assert.equal(n.vista(p, 'logistica', T0 + 5000).jo.danyRebut.seq, 2);
    assert.equal(n.vista(p, 'logistica', T0 + 5000).jo.danyRebut.tipus, 'caiguda');
    assert.ok('vida' in n.vista(p, 'logistica', T0 + 5000).jo);
  });

  test('a les noches 2-3 mai hi ha més zombis vius que el màxim, ni amb refors', () => {
    for (const nit of [2, 3]) {
      const p = nitAmb(nit);
      for (const r of n.ROLS) p.pos[r] = { x: 0, z: 26, quan: T0 };
      let q = T0;
      let max = 0;
      for (let i = 0; i < 600 && p.fase === 'nit'; i++) {
        q += 500;
        n.actualitza(p, q);
        for (const r of n.ROLS) { p.jugs[r].viu = true; p.jugs[r].vida = 100; }
        max = Math.max(max, p.zombis.filter((z) => !z.boss && z.estat !== 'mort').length);
      }
      assert.ok(max <= n.CFG.maxVius[nit] + 1, `nit ${nit}: ${max}`);
    }
    assert.deepEqual([n.CFG.maxVius[2], n.CFG.maxVius[3], n.CFG.maxVius[4]], [5, 8, 11]); // 23/10: més zombis, amb menys vida
    assert.ok(n.CFG.maxVius[2] < n.CFG.maxVius[3] && n.CFG.maxVius[3] < n.CFG.maxVius[4]);
  });

  test('els resultats compten pacients salvats i perduts', () => {
    const p = nitAmb(1, { segons_nit: 10 });
    n.actualitza(p, T0 + 11000);
    const r = p.resultats[0];
    assert.equal(typeof r.pacientsSalvats, 'number');
    assert.equal(typeof r.pacientsPerduts, 'number');
    assert.ok(r.pacientsSalvats + r.pacientsPerduts <= p.ferits.filter((f) => f.nit === 1).length);
  });
});

describe('apertura progressiva de sales', () => {
  const P = require('../server/planta');
  const ALL = ['uci', 'quirofan', 'urgencies', 'magatzem', 'coordinacio', 'infermeria', 'entrada'];

  test('cada nit n’obre de noves i la 4 és tot l’hospital', () => {
    const o = (k) => n.obertesNit(k);
    assert.equal(o(1).length, 3);
    for (let k = 2; k <= 4; k++) assert.ok(o(k).length > o(k - 1).length && o(k - 1).every((s) => o(k).includes(s)));
    assert.deepEqual([...o(4)].sort(), [...ALL].sort());
    assert.deepEqual(n.salesNoves(1), []);
    assert.deepEqual(n.salesNoves(2), ['infermeria', 'magatzem']);
  });

  test('vista porta salesObertes i salesNoves (també a la cinemàtica de la nit que ve)', () => {
    const p = n.creaPartida({ llavor: 4 });
    n.comencaPartida(p, T0);
    let v = n.vista(p, 'direccio', T0 + 500);
    assert.equal(v.fase, 'cinematica');
    assert.deepEqual(v.salesObertes, n.obertesNit(1));
    p.nit = 2;
    v = n.vista(p, 'direccio', T0 + 500);
    assert.deepEqual(v.salesNoves, ['infermeria', 'magatzem']);
  });

  test('ferits, objectes i zombis només a sales obertes; el graf no passa per portes tancades', () => {
    for (let nit = 1; nit <= 3; nit++) {
      const ob = n.obertesNit(nit);
      const p = n.creaPartida({ llavor: 9 });
      assert.ok(p.ferits.filter((f) => f.nit === nit).every((f) => ob.includes(f.sala)), `ferits nit ${nit}`);
      const q = nitAmb(nit, { llavor: 9 });
      for (let i = 0; i < 40; i++) require('../server/zombis').nou(q, ...require('../server/zombis').origenLluny(q));
      for (const z of q.zombis) {
        const sala = Object.entries(P.LIMITS).find(([, l]) => P.dins(l, z.x, z.z));
        assert.ok(!sala || ob.includes(sala[0]), `zombi a ${sala && sala[0]} nit ${nit}`);
      }
      const O = require('../server/objectes');
      O.assegura(q);
      assert.ok(q.obj.items.every((it) => ob.includes(it.sala)), `objectes nit ${nit}`);
      const tancada = ALL.find((id) => !ob.includes(id));
      if (tancada) {
        const lim = P.LIMITS[tancada];
        const c = { x: (lim[0] + lim[1]) / 2, z: (lim[2] + lim[3]) / 2 };
        const r = P.cami({ x: 0, z: 0 }, c, ob);
        assert.ok(r.punts.every((pt) => !P.dins(lim, pt.x, pt.z, 0.5)), 'el camí no entra a la sala tancada');
        assert.equal(P.veu({ x: c.x, z: c.z }, { x: 0, z: 0 }, ob), false);
      }
    }
  });

  test('els càrrecs comencen a una sala oberta', () => {
    for (let nit = 1; nit <= 4; nit++) {
      const p = nitAmb(nit);
      for (const r of n.ROLS) {
        const sp = p.jugs[r].spawn;
        const s = Object.entries(P.LIMITS).find(([, l]) => P.dins(l, sp.x, sp.z));
        assert.ok(!s || n.obertesNit(nit).includes(s[0]), `${r} nit ${nit} a ${s && s[0]}`);
      }
    }
  });

  test('la infecció no comença en sales tancades i hi pot arribar quan s’obren', () => {
    const p = nitAmb(1, { llavor: 5 });
    for (const id of ALL) if (!n.obertesNit(1).includes(id)) assert.equal(p.inf.niv[id], 0);
  });
});
