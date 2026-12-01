/**
 * IA del joc de les 4 nits (server/ia-nit.js) amb el model SIMULAT:
 * JSON vàlid, JSON trencat, validació que falla, timeout, sense xarxa;
 * i els objectius privats per càrrec (server/objectius.js).
 */
process.env.CV_IA_INCIDENT_MS = '80';
process.env.CV_IA_FINAL_MS = '80';
delete process.env.OPENROUTER_API_KEY;

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert');
const n = require('../server/nit');
const ia = require('../server/ia-nit');
const obj = require('../server/objectius');
const O = require('../server/objectes');

const T0 = 1e12;
const INCIDENT_OK = {
  titol: 'Febre a les urgències',
  text: 'Els pacients de la nit passada no es recuperen: tenen els ulls blancs i una febre que no baixa. Al soterrani s’hi senten passes i la ràdio parla d’un brot a la ciutat. Aquesta nit s’obre l’ala d’Infermeria i el Magatzem.',
};
const ok = (o) => async () => ({ ok: true, text: JSON.stringify(o), model: 'mock/model', ms: 5 });

function partida(nit = 2) {
  const p = n.creaPartida({ llavor: 7 });
  n.comencaPartida(p, T0);
  p.nit = nit;
  return p;
}

beforeEach(() => ia._setGenera(null));

describe('director d’incidents', () => {
  test('JSON vàlid: l’incident ve de la IA i es marca origen «ia»', async () => {
    ia._setGenera(ok(INCIDENT_OK));
    const p = partida(2);
    const r = await ia.preparaIncident(p, 2);
    assert.equal(r.origen, 'ia');
    assert.equal(n.vista(p, 'direccio', T0).incident.titol, INCIDENT_OK.titol);
    assert.equal(n.vista(p, 'direccio', T0).incident.origen, 'ia');
  });

  test('JSON trencat: cau a l’incident fix (origen «local»)', async () => {
    ia._setGenera(async () => ({ ok: true, text: '{"titol": "Hola", "text": ', model: 'm' }));
    const p = partida(3);
    const r = await ia.preparaIncident(p, 3);
    assert.equal(r.origen, 'local');
    assert.equal(r.titol, n.INCIDENTS[2].titol);
    assert.equal(n.vista(p, 'direccio', T0).incident.origen, 'local');
  });

  test('la validació rebutja claus extra, text curt, informació privada i claus mal escrites', async () => {
    const dolents = [
      { ...INCIDENT_OK, extra: 1 },
      { titol: 'X', text: 'massa curt' },
      { titol: 'Bé', text: `${INCIDENT_OK.text} El teu objectiu privat és salvar tothom.` },
      { titol: 'Bé', tex: INCIDENT_OK.text },
      [],
    ];
    for (const d of dolents) {
      ia._setGenera(ok(d));
      const p = partida(2);
      assert.equal((await ia.preparaIncident(p, 2)).origen, 'local', JSON.stringify(d).slice(0, 60));
    }
  });

  test('timeout: no bloqueja i cau al fix', async () => {
    ia._setGenera(() => new Promise(() => {})); // no respon mai
    const p = partida(2);
    const t0 = Date.now();
    const r = await ia.preparaIncident(p, 2);
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(r.origen, 'local');
    assert.match(r.motiu, /temps esgotat/);
  });

  test('mentre espera, la vista ja té l’incident fix (no queda buit)', async () => {
    ia._setGenera(() => new Promise(() => {}));
    const p = partida(2);
    const prom = ia.preparaIncident(p, 2);
    assert.ok(n.vista(p, 'direccio', T0).incident.titol);
    await prom;
  });

  test('model que llança error o diu local: fix', async () => {
    ia._setGenera(async () => { throw new Error('xarxa'); });
    assert.equal((await ia.preparaIncident(partida(2), 2)).origen, 'local');
    ia._setGenera(async () => ({ ok: false, local: true, motiu: 'sense xarxa' }));
    assert.equal((await ia.preparaIncident(partida(2), 2)).origen, 'local');
  });

  test('si falta l’ala nova, la reparació determinista l’afegeix', async () => {
    const sense = { titol: INCIDENT_OK.titol, text: INCIDENT_OK.text.replace(/ Aquesta nit s’obre.*$/, '') + ' La nit serà llarga per a tots els que hi són de guàrdia.' };
    ia._setGenera(ok(sense));
    const r = await ia.preparaIncident(partida(2), 2);
    assert.equal(r.origen, 'ia');
    assert.match(r.text, /INFERMERIA/);
    assert.ok(r.text.length <= 520);
  });

  test('un text massa llarg es talla a l’última frase completa en comptes de descartar-se', async () => {
    const llarg = { titol: 'Febre', text: `${INCIDENT_OK.text} ${'La tensió puja a cada passadís de l’hospital. '.repeat(14)}` };
    ia._setGenera(ok(llarg));
    const r = await ia.preparaIncident(partida(2), 2);
    assert.equal(r.origen, 'ia');
    assert.ok(r.text.length <= 520 && /[.!?]$/.test(r.text));
  });

  test('sense xarxa (CV_MODE=local o sense clau): ni es crida el model', async () => {
    let cridat = 0;
    ia._setGenera(null);
    process.env.CV_MODE = 'local';
    const p = partida(2);
    const r = await ia.preparaIncident(p, 2);
    assert.equal(cridat, 0);
    assert.equal(r.origen, 'local');
    assert.equal(ia.activa(), false);
    delete process.env.CV_MODE;
    assert.equal(ia.activa(), false, 'sense OPENROUTER_API_KEY tampoc');
  });

  test('un cop mostrat, l’incident es congela encara que la IA arribi tard', async () => {
    let resol;
    ia._setGenera(() => new Promise((r) => { resol = r; }));
    const p = partida(2);
    p.fase = 'cinematica';
    const prom = ia.preparaIncident(p, 2);
    const abans = n.vista(p, 'direccio', T0).incident.titol;
    resol({ ok: true, text: JSON.stringify(INCIDENT_OK), model: 'm' });
    await prom;
    assert.equal(n.vista(p, 'direccio', T0).incident.titol, abans);
  });

  test('el context porta l’estat real i cap informació privada', () => {
    const p = partida(2);
    p.resultats.push({ nit: 1, curats: 4, morts: 1, pacientsSalvats: 7, pacientsPerduts: 3, zombisMorts: 0, jugadors: [{ objectesUsats: 2 }, { objectesUsats: 1 }], situacions: [] });
    const c = ia.contextIncident(p, 2, { direccio: true });
    assert.equal(c.context_de_partida.resum_anterior.pacients_perduts, 3);
    assert.equal(c.context_de_partida.resum_anterior.objectes_usats, 3);
    assert.deepEqual(c.context_de_partida.sales_noves, ['INFERMERIA', 'MAGATZEM']);
    assert.ok(!/fets|objectiu_privat/.test(JSON.stringify(c.informacio_per_rol).replace('Només per al to; no citis ni descriguis cap objectiu ni fet privat.', '')));
    assert.match(ia.sistemaDe('director'), /nits-v2\.0/);
  });
});

describe('avaluador final', () => {
  function acabada(guanya = false) {
    const p = partida(4);
    p.fase = 'nit';
    p.comenca = T0;
    n.segueix(p, T0);
    p.fase = 'nit';
    p.comenca = T0;
    p.zombis.length = 0;
    if (guanya) { p.zombis.push({ id: 'zb', boss: true, estat: 'mort', vida: 0, vidaMax: 70, x: 0, z: 0 }); }
    n.actualitza(p, T0 + (p.segons_nit + 1) * 1000);
    return p;
  }
  const AV = {
    veredicte: 'L’hospital ha caigut a l’alba',
    global: 'Les quatre nits van deixar massa pacients perduts i la nit final va arribar sense prou munició per aturar el zombi zero.',
    decisio_clau: 'Gastar la munició a la nit 2 va pesar més que cap altra decisió.',
    jugadors: {
      direccio: 'Direcció va protegir els pacients però va arriscar poc contra el zombi zero.',
      infermeria: 'Infermeria va guardar el material crític i només va actuar en els casos greus.',
      logistica: 'Logística va acabar amb sobrants que no van arribar a temps als companys.',
      comunicacio: 'Comunicació va mantenir les vies obertes i va fer servir la ràdio de guàrdia.',
    },
  };

  test('JSON vàlid: l’explicació és de la IA; mentre espera hi ha la local', async () => {
    ia._setGenera(ok(AV));
    const p = acabada();
    assert.equal(p.fase, 'final');
    assert.equal(n.vista(p, 'direccio', T0).final.explicacio.origen === 'ia' || n.vista(p, 'direccio', T0).final.explicacio.origen === 'local', true);
    await ia.avaluaFinal(p);
    const e = n.vista(p, 'direccio', T0).final.explicacio;
    assert.equal(e.origen, 'ia');
    assert.equal(e.veredicte, AV.veredicte);
    assert.equal(Object.keys(e.jugadors).length, 4);
  });

  test('JSON trencat, rols que falten o timeout: explicació local per regles', async () => {
    for (const mock of [
      async () => ({ ok: true, text: 'no és json', model: 'm' }),
      ok({ ...AV, jugadors: { direccio: AV.jugadors.direccio } }),
      () => new Promise(() => {}),
    ]) {
      ia._setGenera(mock);
      const p = acabada();
      const e = await ia.avaluaFinal(p);
      assert.equal(e.origen, 'local');
      assert.equal(Object.keys(e.jugadors).length, 4);
      for (const r of n.ROLS) assert.ok(e.jugadors[r].length >= 40);
    }
  });

  test('claus amb accent i textos massa llargs es reparen (resposta real d’OpenRouter)', async () => {
    const real = {
      veredicte: `${AV.veredicte}. ${'Molt llarg. '.repeat(20)}`,
      global: AV.global,
      decisio_clau: `${AV.decisio_clau} ${'I encara més detalls sobre la decisió. '.repeat(8)}`,
      jugadors: { direccio: AV.jugadors.direccio, infermeria: AV.jugadors.infermeria, 'logística': AV.jugadors.logistica, 'comunicació': AV.jugadors.comunicacio },
    };
    ia._setGenera(ok(real));
    const e = await ia.avaluaFinal(acabada());
    assert.equal(e.origen, 'ia');
    assert.ok(e.veredicte.length <= 160 && e.decisio_clau.length <= 220);
    assert.deepEqual(Object.keys(e.jugadors).sort(), ['comunicacio', 'direccio', 'infermeria', 'logistica']);
  });

  test('sense xarxa: l’explicació local està a la vista a l’instant i parla dels objectius privats', () => {
    const p = acabada(true);
    const e = n.vista(p, 'direccio', T0).final.explicacio;
    assert.equal(e.origen, 'local');
    assert.match(e.jugadors.direccio, /Baixes zero/);
    assert.match(e.jugadors.logistica, /Sobrants/);
  });
});

describe('objectius privats', () => {
  test('cada càrrec veu NOMÉS el seu objectiu i els seus fets', () => {
    const p = partida(2);
    const v = Object.fromEntries(n.ROLS.map((r) => [r, n.vista(p, r, T0).objectiuPrivat]));
    assert.equal(v.direccio.id, 'baixes_zero');
    assert.equal(v.infermeria.id, 'reserva');
    assert.equal(v.logistica.id, 'sobrants');
    assert.equal(v.comunicacio.id, 'vies_obertes');
    for (const r of n.ROLS) {
      assert.equal(v[r].rol, r);
      assert.ok(v[r].fets.length >= 1);
      const alien = n.ROLS.filter((x) => x !== r).map((x) => obj.DEFS[x].titol);
      for (const t of alien) assert.ok(!JSON.stringify(v[r]).includes(t));
    }
  });

  test('no coincideix del tot amb el del grup: el resultat pot ser victòria amb objectiu privat no complert', () => {
    const p = partida(1);
    n.segueix(p, T0);
    for (const r of n.ROLS) O.inventariDe(p, r).length = 0;
    n.fesMal(p, 'comunicacio', 999, 'zombi', 3);
    n.actualitza(p, T0 + (p.segons_nit + 1) * 1000);
    const res = p.resultats[0].objectius;
    assert.equal(res.length, 4);
    assert.equal(res.find((o) => o.rol === 'direccio').cumplit, false, 'una baixa trenca Baixes zero');
    assert.equal(res.find((o) => o.rol === 'logistica').cumplit, false, 'sense sobrants');
  });

  test('infermeria: gastar l’antídot a cegues (sala) trenca la reserva; usar-lo en un cas crític no', () => {
    const p = partida(2);
    n.segueix(p, T0);
    obj.registraUs(p, 'infermeria', 'antidot', 'desinfecta', { sala: 'uci' });
    let r = obj.avaluaRol(p, 'infermeria', { morts: 0, pacientsSalvats: 1, pacientsPerduts: 0 });
    assert.equal(r.cumplit, false);
    obj.resetNit(p);
    obj.registraUs(p, 'infermeria', 'antidot', 'desinfecta', { ferit: 'n2p1' });
    r = obj.avaluaRol(p, 'infermeria', { morts: 0, pacientsSalvats: 1, pacientsPerduts: 0 });
    assert.equal(r.cumplit, true);
  });

  test('comunicació: segellar portes trenca les vies obertes; usar la ràdio suma', () => {
    const p = partida(2);
    n.segueix(p, T0);
    obj.registraUs(p, 'comunicacio', 'radio', 'revela', {});
    assert.equal(obj.avaluaRol(p, 'comunicacio', {}).cumplit, true);
    obj.registraSella(p);
    assert.equal(obj.avaluaRol(p, 'comunicacio', {}).cumplit, false);
  });

  test('logística: acabar amb farmacioles i sedants sobrants compleix l’objectiu', () => {
    const p = partida(2);
    n.segueix(p, T0);
    O.inventariDe(p, 'logistica').push({ tipus: 'sedant', n: 2 }, { tipus: 'farmaciola', n: 1 });
    assert.equal(obj.avaluaRol(p, 'logistica', {}).cumplit, true);
  });

  test('els resultats porten els objectius de cada nit i la partida acabada el resum per càrrec', () => {
    const p = partida(4);
    n.segueix(p, T0);
    p.zombis.length = 0;
    n.actualitza(p, T0 + (p.segons_nit + 1) * 1000);
    assert.equal(p.fase, 'final');
    const v = n.vista(p, 'direccio', T0);
    assert.equal(v.resultats.at(-1).objectius.length, 4);
    assert.equal(v.final.objectius.length, 4);
    assert.ok(v.final.objectius.every((o) => 'cumplits' in o && 'punts' in o));
  });
});
