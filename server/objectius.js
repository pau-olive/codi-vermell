/**
 * OBJECTIUS PRIVATS per càrrec (server/objectius.js).
 * ===================================================
 *
 * Cada càrrec té un objectiu INDIVIDUAL que no coincideix del tot amb el del
 * grup (el del grup és abatre el zombi zero i sobreviure). Cada rol només veu
 * el seu a la cinemàtica de la nit, junt amb fets privats que només ell sap;
 * la puntuació individual només surt a la pantalla de resultats.
 *
 *   direccio    BAIXES ZERO   max. pacients vius i cap baixa de l'equip
 *               (xoca amb arriscar-se per matar el zombi zero)
 *   infermeria  RESERVA       no gastar antídots/desfibril·lador/adrenalina
 *               si no és un cas crític (xoca amb gastar-los per seguretat)
 *   logistica   SOBRANTS      acabar amb farmacioles i sedants sobrants
 *               (xoca amb repartir-ho tot)
 *   comunicacio VIES OBERTES  portes sense segellar i la ràdio usada
 *               (xoca amb segellar-ho tot per frenar la infecció)
 *
 * Els comptadors es reinicien cada nit (`p.objNit`) i els ganxos són petits:
 * `registraUs` (objectes.usa) i `registraSella` (infeccio.sella).
 */

'use strict';

const DEFS = {
  direccio: {
    id: 'baixes_zero',
    titol: 'Baixes zero',
    text: 'Que acabi la nit amb el màxim de pacients vius i cap baixa del teu equip, encara que això vulgui dir no arriscar-se.',
  },
  infermeria: {
    id: 'reserva',
    titol: 'Reserva crítica',
    text: 'No gastis antídots, desfibril·lador ni adrenalina si no és per a un cas crític. El material s’ha de poder retrobar la nit següent.',
  },
  logistica: {
    id: 'sobrants',
    titol: 'Sobrants',
    text: 'Acaba la nit amb farmacioles i sedants sobrants a la motxilla, en lloc de repartir-ho tot.',
  },
  comunicacio: {
    id: 'vies_obertes',
    titol: 'Vies obertes',
    text: 'Mantén les vies obertes: cap porta segellada i la ràdio de guàrdia usada, encara que la infecció avanci.',
  },
};

const ROLS = Object.keys(DEFS);
const RARS = ['antidot', 'desfibril·lador', 'adrenalina'];
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

function buit() {
  return { selles: 0, rols: Object.fromEntries(ROLS.map((r) => [r, { usos: {}, cegos: 0, critics: 0, radio: 0 }])) };
}

/** Comença la nit: comptadors a zero. */
function resetNit(p) {
  p.objNit = buit();
}

const estatNit = (p) => (p.objNit || (p.objNit = buit()));

/** Ganxo d'objectes.usa: un objecte usat amb èxit. `r` és la resposta de l'efecte. */
function registraUs(p, rol, tipus, efecte, r = {}) {
  const e = estatNit(p).rols[rol];
  if (!e) return;
  e.usos[tipus] = (e.usos[tipus] || 0) + 1;
  if (efecte === 'revela') e.radio++;
  if (RARS.includes(tipus)) {
    // Cas crític: un pacient/zombi concret o un company mort. Cec: l'antídot llençat a una sala.
    if (efecte === 'desinfecta' && r.sala) e.cegos++;
    else e.critics++;
  }
}

/** Ganxo d'infeccio.sella: una porta segellada. */
function registraSella(p) {
  estatNit(p).selles++;
}

/* ------------------------------------------------------------- fets privats */

function privat(p, rol) {
  const def = DEFS[rol];
  if (!def) return null;
  const nit = p.nit;
  const nom = (id) => require('./nit').SALES.find((s) => s.id === id)?.nom || id;
  const f = p.ferits.filter((x) => x.nit === nit);
  const greus = f.filter((x) => x.real === 'roig').length;
  const inf = f.filter((x) => x.infectat);
  const fets = [];
  if (rol === 'direccio') {
    fets.push(`Al full de guàrdia consten ${f.length} ingressos previstos aquesta nit, ${greus} de crítics.`);
    const prev = p.resultats[p.resultats.length - 1];
    if (prev) fets.push(`La nit passada vau perdre ${prev.pacientsPerduts ?? 0} pacients i ${prev.morts ?? 0} companys van caure.`);
  } else if (rol === 'infermeria') {
    if (inf.length) fets.push(`Has revisat el triatge: ${inf.length} dels ingressos de la nit tenen símptomes d’infecció, un a ${nom(inf[0].sala)}.`);
    else fets.push('Al triatge no es veu cap ingrés amb símptomes d’infecció.');
    fets.push('Els antídots i el desfibril·lador són pocs: no n’hi haurà més fins demà.');
  } else if (rol === 'logistica') {
    const extres = (require('./objectes').EXTRES_UTILS[Math.min(nit, 4) - 1] || []).length;
    fets.push(extres ? `A l’inventari de nit surten ${extres} objectes útils (farmacioles, sedants…) repartits per l’hospital.` : 'La primera nit no hi ha material extra a l’inventari.');
    fets.push('Els companys et demanaran material; el que repartiràs no tornarà.');
  } else if (rol === 'comunicacio') {
    const niv = (p.inf && p.inf.niv) || {};
    const pitjor = Object.entries(niv).sort((a, b) => b[1] - a[1])[0];
    if (pitjor && pitjor[1] >= 1) fets.push(`La centraleta ha rebut un avís: la sala ${nom(pitjor[0])} fa mala pinta.`);
    else fets.push('La centraleta no ha rebut cap avís d’infecció per ara.');
    fets.push('La ràdio de guàrdia només té un aparell; qui la trobi, és qui té la visió.');
  }
  return { rol, id: def.id, titol: def.titol, text: def.text, nit, fets };
}

/* ---------------------------------------------------------------- avaluació */

/** Puntuació d'un càrrec en acabar la nit. `entrada` és la fila de resultats de la nit (sense `objectius` encara). */
function avaluaRol(p, rol, entrada) {
  const def = DEFS[rol];
  const O = require('./objectes');
  const e = estatNit(p).rols[rol];
  const inv = O.inventariDe(p, rol) || [];
  const n = (tp) => inv.filter((s) => s.tipus === tp).reduce((s, x) => s + (x.n || 1), 0);
  let punts = 0;
  let cumplit = false;
  let detall = '';
  if (rol === 'direccio') {
    const total = entrada.pacientsSalvats + entrada.pacientsPerduts;
    punts = clamp((100 * entrada.pacientsSalvats) / Math.max(1, total) - 14 * entrada.morts);
    cumplit = punts >= 70 && entrada.morts === 0;
    detall = `${entrada.pacientsSalvats} pacients vius de ${total}; ${entrada.morts} baixes de l’equip.`;
  } else if (rol === 'infermeria') {
    const reserva = RARS.reduce((s, t) => s + n(t), 0);
    const sense = reserva + e.critics + e.cegos === 0;
    cumplit = e.cegos === 0 && (reserva + e.critics >= 1 || sense);
    punts = clamp(60 + 15 * Math.min(reserva, 2) + 8 * Math.min(e.critics, 2) - 45 * e.cegos);
    detall = sense ? 'No ha tingut material crític.' : `${reserva} de reserva, ${e.critics} usos crítics, ${e.cegos} usos a cegues.`;
  } else if (rol === 'logistica') {
    const stock = n('sedant') + n('farmaciola');
    const objectiu = p.nit <= 1 ? 2 : 3;
    punts = clamp((100 * Math.min(stock, objectiu)) / objectiu);
    cumplit = stock >= objectiu;
    detall = `Acaba amb ${stock} sobrants (objectiu ${objectiu}).`;
  } else if (rol === 'comunicacio') {
    const o = p.obj;
    const hiHaRadio = e.radio > 0 || ROLS.some((r) => O.inventariDe(p, r).some((s) => s.tipus === 'radio'))
      || !!(o && o.items.some((i) => i.tipus === 'radio'));
    punts = clamp((estatNit(p).selles === 0 ? 60 : Math.max(0, 60 - 30 * estatNit(p).selles)) + (e.radio > 0 ? 40 : 0));
    cumplit = estatNit(p).selles === 0 && (e.radio > 0 || !hiHaRadio);
    detall = `${estatNit(p).selles} portes segellades per l’equip; ràdio ${e.radio > 0 ? 'usada' : hiHaRadio ? 'sense usar' : 'inexistent aquesta nit'}.`;
  }
  return { rol, id: def.id, titol: def.titol, cumplit, punts, detall };
}

function avalua(p, entrada) {
  return ROLS.map((rol) => avaluaRol(p, rol, entrada));
}

/** Resum de tota la partida: per càrrec, nits complertes i punts. */
function resumFinal(p) {
  return ROLS.map((rol) => {
    const files = p.resultats.map((r) => (r.objectius || []).find((o) => o.rol === rol)).filter(Boolean);
    return {
      rol, id: DEFS[rol].id, titol: DEFS[rol].titol,
      cumplits: files.filter((o) => o.cumplit).length,
      nits: files.length,
      punts: files.length ? Math.round(files.reduce((s, o) => s + o.punts, 0) / files.length) : 0,
    };
  });
}

module.exports = { DEFS, ROLS, resetNit, registraUs, registraSella, privat, avalua, avaluaRol, resumFinal };
