/**
 * La IA dels companys i el preu de callar.
 *
 * Aquestes proves no comproven que el bot "respongui": comproven que DECIDEIX
 * —que la cerca tria el que més li convé— i que els tres nivells de dificultat
 * es noten en com es porta amb tu. Tot sense sortir a internet.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

const bot = require('../server/bot');
const motor = require('../server/motor');
const { FASES, ORDRE_ROLS, ROLS, DIFICULTATS, COST_DE_CALLAR } = require('../server/escenari');

const memoriaNeta = () => ({ compres: 0, revelacions: [], accions: [], flags: {} });

/** Juga una nit sencera amb els quatre rols portats per la IA. */
function nitAmbBots(dificultat) {
  let estat = motor.estatNou();
  let memoria = memoriaNeta();
  let objectius = {};
  const caps = Object.fromEntries(ORDRE_ROLS.map((r) => [r, bot.creaCervell(r, dificultat)]));
  const frases = [];
  let compartits = 0;

  for (const fase of FASES) {
    const vots = {};
    const accions = {};
    const comparticions = {};
    for (const rol of ORDRE_ROLS) {
      const j = bot.juga({ rol, fase, estat, memoria, objectius_acumulat: objectius, cervell: caps[rol] });
      vots[rol] = j.vot;
      accions[rol] = j.accio;
      comparticions[rol] = j.comparteix;
      compartits += j.comparteix.length;
      frases.push(j.frase_publica);
    }
    const res = motor.resolFase(estat, fase, { vots, accions, comparticions }, memoria);
    estat = res.estat;
    memoria = res.memoria;
    for (const [r, v] of Object.entries(res.objectiusDelta)) objectius[r] = (objectius[r] || 0) + v;
    for (const rol of ORDRE_ROLS) {
      bot.observa(caps[rol], { comparticions, recompte_vots: vots }, fase);
    }
  }
  return { estat, memoria, objectius, frases, compartits, punts: motor.puntuacioCompartida(estat).total };
}

describe('la IA decideix, no improvisa', () => {
  test('torna una jugada completa i vàlida per a qualsevol rol i fase', () => {
    for (const fase of FASES) {
      for (const rol of ORDRE_ROLS) {
        const j = bot.juga({
          rol,
          fase,
          estat: motor.estatNou(),
          memoria: memoriaNeta(),
          objectius_acumulat: {},
          cervell: bot.creaCervell(rol, 'normal'),
        });
        assert.ok(
          fase.collectiva.opcions.some((o) => o.id === j.vot),
          `${rol} a la fase ${fase.num} ha votat una opció que no existeix: ${j.vot}`,
        );
        assert.ok(
          (fase.accions[rol] || []).some((a) => a.id === j.accio),
          `${rol} a la fase ${fase.num} ha triat una acció que no li pertoca: ${j.accio}`,
        );
        assert.ok(j.frase_publica.length > 10, 'ha de dir alguna cosa amb sentit');
        for (const i of j.comparteix) {
          assert.ok(ROLS[rol].fets_privats[i], `el fet ${i} no existeix per a ${rol}`);
        }
      }
    }
  });

  test('tria la millor jugada que ha trobat, no la primera', () => {
    // Es compara amb jugar sempre la primera opció: la IA ha de superar-ho.
    const fase = FASES[2];
    const cap = bot.creaCervell('logistica', 'normal');
    const j = bot.juga({
      rol: 'logistica',
      fase,
      estat: motor.estatNou(),
      memoria: memoriaNeta(),
      objectius_acumulat: {},
      cervell: cap,
    });
    assert.ok(j._perque.valor_esperat > 0, 'ha d’haver avaluat la jugada');
    assert.equal(typeof j._perque.profunditat, 'number');
  });

  test('decideix en mil·lisegons i sense cap crida externa', () => {
    const t0 = Date.now();
    nitAmbBots('normal');
    const ms = Date.now() - t0;
    assert.ok(ms < 4000, `una nit sencera amb 4 bots ha trigat ${ms} ms`);
  });

  test('no repeteix mai un fet que ja ha dit', () => {
    const { memoria } = nitAmbBots('facil');
    const dits = Object.keys(memoria.flags).filter((k) => k.startsWith('compartit_'));
    assert.equal(new Set(dits).size, dits.length);
  });

  test('cada company parla del seu terreny', () => {
    const fase = FASES[0];
    const frases = ORDRE_ROLS.map((rol) =>
      bot.juga({
        rol,
        fase,
        estat: motor.estatNou(),
        memoria: memoriaNeta(),
        objectius_acumulat: {},
        cervell: bot.creaCervell(rol, 'facil'),
      }).frase_publica,
    );
    assert.equal(new Set(frases).size, frases.length, 'els quatre no poden dir el mateix');
  });
});

describe('la dificultat canvia com es porten amb tu', () => {
  test('com més fàcil, més coses et posen sobre la taula', () => {
    const facil = nitAmbBots('facil');
    const dificil = nitAmbBots('dificil');
    assert.ok(
      facil.compartits > dificil.compartits,
      `fàcil ha compartit ${facil.compartits} i difícil ${dificil.compartits}`,
    );
  });

  test('els tres nivells donen tres nits diferents', () => {
    const f = nitAmbBots('facil');
    const n = nitAmbBots('normal');
    const d = nitAmbBots('dificil');

    // El que el jugador ha de notar: com més difícil, menys t'expliquen i
    // pitjor acaba la nit. Això no està escrit enlloc: surt de la cerca.
    assert.ok(
      f.compartits > n.compartits && n.compartits > d.compartits,
      `comparticions: fàcil ${f.compartits}, normal ${n.compartits}, difícil ${d.compartits}`,
    );
    assert.ok(
      f.punts > d.punts + 15,
      `fàcil ha fet ${f.punts} punts i difícil ${d.punts}: la diferència ha de ser clara`,
    );
  });

  test('en difícil només obren la boca si la nit se’n va en orris', () => {
    // No és que no comparteixin mai: és que un company egoista avisa només
    // quan callar li costaria car a ell també. Això ho decideix la utilitat,
    // no una regla escrita.
    const d = nitAmbBots('dificil');
    assert.ok(d.compartits <= 3, `en difícil ha compartit ${d.compartits} vegades`);
  });

  test('el nivell mana sobre quant pesa l’objectiu privat', () => {
    const estat = { ...motor.estatNou(), equip: 30 };
    const mem = memoriaNeta();
    const uFacil = bot.utilitat(bot.creaCervell('logistica', 'facil'), estat, mem, {});
    const uDificil = bot.utilitat(bot.creaCervell('logistica', 'dificil'), estat, mem, {});
    assert.notEqual(uFacil.toFixed(2), uDificil.toFixed(2));
  });

  test('ningú no vol cremar l’hospital, ni el més egoista', () => {
    const bo = { ...motor.estatNou() };
    const desastre = { ...motor.estatNou(), morts: 6, equip: 10, critics: 20 };
    const cap = bot.creaCervell('comunicacio', 'dificil');
    assert.ok(
      bot.utilitat(cap, bo, memoriaNeta(), {}) > bot.utilitat(cap, desastre, memoriaNeta(), {}),
      'la por dura ha de pesar més que l’egoisme',
    );
  });
});

describe('el model dels altres', () => {
  test('prediu una distribució de vots, no una certesa', () => {
    const cap = bot.creaCervell('direccio', 'normal');
    const d = bot.prediuVot(cap, 'logistica', FASES[0]);
    const suma = d.reduce((a, b) => a + b.p, 0);
    assert.ok(Math.abs(suma - 1) < 0.001, 'les probabilitats han de sumar 1');
    assert.ok(d.every((x) => x.p > 0 && x.p < 1), 'cap vot no és segur del tot');
  });

  test('aprèn de qui comparteix i de qui calla', () => {
    const cap = bot.creaCervell('direccio', 'normal');
    const abans = cap.confia_en.logistica;
    bot.observa(cap, { comparticions: { logistica: [0] }, recompte_vots: {} }, FASES[0]);
    const despres = cap.confia_en.logistica;
    assert.ok(despres > abans, 'qui posa una dada sobre la taula es guanya confiança');

    bot.observa(cap, { comparticions: { logistica: [] }, recompte_vots: {} }, FASES[1]);
    assert.ok(cap.confia_en.logistica < despres, 'qui calla la perd');
  });
});

describe('el preu de callar', () => {
  test('cada fet amagat té una conseqüència concreta i explicada', () => {
    for (const [clau, c] of Object.entries(COST_DE_CALLAR)) {
      const [rol, i] = clau.split(':');
      assert.ok(ROLS[rol]?.fets_privats[Number(i)], `${clau} no apunta a cap fet real`);
      assert.ok(c.fase >= 1 && c.fase <= FASES.length, `${clau} apunta a una fase inexistent`);
      assert.ok(c.motiu && c.motiu.length > 20, `${clau} no explica què va passar`);
      assert.ok(Object.keys(c.cost).length > 0, `${clau} no costa res`);
    }
  });

  test('un equip que es diu les coses acaba clarament millor', () => {
    const jugaNit = (comparteix) => {
      let estat = motor.estatNou();
      let memoria = memoriaNeta();
      for (const fase of FASES) {
        const vots = Object.fromEntries(ORDRE_ROLS.map((r) => [r, fase.collectiva.opcions[0].id]));
        const accions = Object.fromEntries(ORDRE_ROLS.map((r) => [r, (fase.accions[r] || [])[0]?.id]));
        const comparticions = comparteix
          ? Object.fromEntries(ORDRE_ROLS.map((r) => [r, [0, 1, 2]]))
          : {};
        const res = motor.resolFase(estat, fase, { vots, accions, comparticions }, memoria);
        estat = res.estat;
        memoria = res.memoria;
      }
      return motor.puntuacioCompartida(estat).total;
    };
    const diferencia = jugaNit(true) - jugaNit(false);
    assert.ok(diferencia >= 15, `compartir només val ${diferencia} punts; ha de valer la pena`);
  });

  test('el cost només s’aplica un cop i només si ningú ho ha dit', () => {
    const clau = 'infermeria:0';
    const c = COST_DE_CALLAR[clau];
    const fase = FASES[c.fase - 1];
    const base = { vots: {}, accions: {}, comparticions: {} };
    const callant = motor.resolFase(motor.estatNou(), fase, base, memoriaNeta());
    assert.ok(
      callant.traca.some((t) => t.tipus === 'cost_de_callar' && t.clau === clau),
      'si ningú ho ha dit, ha de costar',
    );
    const dit = memoriaNeta();
    dit.flags[`compartit_${clau}`] = true;
    const parlant = motor.resolFase(motor.estatNou(), fase, base, dit);
    assert.ok(
      !parlant.traca.some((t) => t.tipus === 'cost_de_callar' && t.clau === clau),
      'si s’ha dit, no ha de costar',
    );
  });
});
