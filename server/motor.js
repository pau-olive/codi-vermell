/**
 * CODI VERMELL — Motor determinista de la partida.
 *
 * Tot el que decideix el resultat viu aquí. Els agents d'IA narren, aconsellen
 * i proposen un modificador acotat, però NO poden canviar l'estat pel seu
 * compte: el motor valida, acota i aplica. Això fa que la partida sigui
 * reproduïble i que una resposta rara del model no trenqui el joc.
 */

const {
  ESTAT_INICIAL,
  LLINDARS,
  ROLS,
  ORDRE_ROLS,
  FASES,
  CATEGORIES_FINAL,
  COST_DE_CALLAR,
} = require('./escenari');

const INDICADORS_0_100 = ['equip', 'estoc', 'reputacio', 'confianca'];

/** Topall del modificador que pot proposar l'agent àrbitre, per indicador. */
const TOPALL_ARBITRE = 8;

function clona(o) {
  return JSON.parse(JSON.stringify(o));
}

function acota(valor, min, max) {
  return Math.max(min, Math.min(max, valor));
}

function estatNou() {
  return clona(ESTAT_INICIAL);
}

/** Aplica un objecte de deltes a l'estat, acotant cada indicador. */
function aplicaDeltes(estat, deltes, factor = 1) {
  const seguent = clona(estat);
  for (const [clau, valor] of Object.entries(deltes || {})) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) continue;
    const delta = Math.round(valor * factor);
    if (INDICADORS_0_100.includes(clau)) {
      seguent[clau] = acota((seguent[clau] ?? 0) + delta, 0, 100);
    } else if (clau === 'critics') {
      seguent.critics = acota((seguent.critics ?? 0) + delta, 0, 40);
    } else if (clau === 'morts') {
      seguent.morts = Math.max(0, (seguent.morts ?? 0) + delta);
    }
  }
  return seguent;
}

/**
 * Compta els vots de la decisió col·lectiva.
 * Majoria simple. Empat o cap vot → opció conservadora de la fase.
 * Les abstencions (temps esgotat) no compten però es registren.
 */
function resolVotacio(fase, vots) {
  const recompte = {};
  const abstencions = [];
  for (const rol of ORDRE_ROLS) {
    const v = vots?.[rol];
    if (!v) {
      abstencions.push(rol);
      continue;
    }
    recompte[v] = (recompte[v] || 0) + 1;
  }
  const maxim = Math.max(0, ...Object.values(recompte));
  const guanyadores = Object.keys(recompte).filter((k) => recompte[k] === maxim);
  let escollida;
  if (maxim === 0 || guanyadores.length !== 1) {
    escollida = fase.collectiva.conservadora;
  } else {
    escollida = guanyadores[0];
  }
  const opcio =
    fase.collectiva.opcions.find((o) => o.id === escollida) ||
    fase.collectiva.opcions.find((o) => o.id === fase.collectiva.conservadora);
  return {
    opcio,
    recompte,
    abstencions,
    per_empat: maxim === 0 || guanyadores.length !== 1,
  };
}

/** Busca una acció pel seu id dins d'una fase. */
function trobaAccio(fase, rol, accioId) {
  return (fase.accions[rol] || []).find((a) => a.id === accioId) || null;
}

/**
 * Factor de coordinació a partir de la confiança interna.
 *   confianca 0   → 0.65
 *   confianca 50  → 1.00
 *   confianca 100 → 1.35
 *
 * El rang era 0,80–1,20 i es va eixamplar després de mesurar-ho: amb aquell
 * rang, un equip que es deia les coses i un que callava acabaven a dos punts
 * l'un de l'altre, i la partida no premiava el que el joc vol ensenyar.
 */
function factorCoordinacio(confianca) {
  return 0.65 + (acota(confianca, 0, 100) / 100) * 0.7;
}

/** Diu si un delta és una millora per al centre o un cost. */
function esMillora(clau, valor) {
  return clau === 'critics' || clau === 'morts' ? valor < 0 : valor > 0;
}

/**
 * Pondera un conjunt de deltes segons l'escala de la fase i la coordinació.
 *
 * La coordinació s'aplica de forma DIRECCIONAL: amplifica el que la decisió
 * aporta i esmorteeix el que costa. La primera versió multiplicava tots els
 * deltes pel mateix factor, i això feia que un equip ben coordinat cremés
 * MÉS personal i MÉS estoc per prendre exactament la mateixa decisió —
 * exactament el contrari del que vol dir coordinar-se. Es va veure en una
 * prova on dues partides amb confiança 95 i 10 acabaven amb la mateixa
 * puntuació per camins oposats.
 *
 *   coordinació 1.18 → guanys ×1.18, costos ×0.82
 *   coordinació 0.84 → guanys ×0.84, costos ×1.16
 */
function ponderaDeltes(deltes, { escala = 1, coordinacio = 1 } = {}) {
  const out = {};
  for (const [clau, valor] of Object.entries(deltes || {})) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) continue;
    const f = esMillora(clau, valor) ? coordinacio : 2 - coordinacio;
    out[clau] = valor * escala * f;
  }
  return out;
}

/**
 * Resol una fase sencera de forma determinista.
 * @param {object} estat estat abans de la fase
 * @param {object} fase definició de la fase
 * @param {object} eleccions { vots: {rol:opcioId}, accions: {rol:accioId}, comparticions: {rol:[fets]} }
 * @param {object} memoria acumulat de la partida (compres, revelacions, flags)
 */
function resolFase(estat, fase, eleccions, memoria) {
  const traca = [];
  const votacio = resolVotacio(fase, eleccions.vots);
  let seguent = clona(estat);
  const mem = clona(memoria || { compres: 0, revelacions: [], accions: [], flags: {} });

  // La coordinació es fixa a l'inici de la fase: el que es comparteix en
  // aquesta fase compta per a la següent, no per a la mateixa.
  const pes = {
    escala: fase.escala || 1,
    coordinacio: factorCoordinacio(seguent.confianca),
  };

  // 0) Càrrega de pacients de la fase.
  //
  //    Va PRIMER, abans de les decisions. Al principi anava al final i això
  //    amagava un error: a la fase 1 els indicadors clínics partien de zero,
  //    els efectes negatius sobre `critics` xocaven contra el terra i dues
  //    partides amb coordinació molt diferent donaven exactament el mateix
  //    resultat. Narrativament també és l'ordre correcte: primer entren els
  //    ferits, després es decideix què se'n fa.
  const entrada = [6, 5, 3, 4, 2][fase.num - 1] ?? 2;
  seguent = aplicaDeltes(seguent, { critics: +entrada }, 1);
  traca.push({ tipus: 'entrada_pacients', critics: entrada });

  // 1) Efectes de la decisió col·lectiva
  seguent = aplicaDeltes(seguent, ponderaDeltes(votacio.opcio.efectes, pes));
  traca.push({
    tipus: 'collectiva',
    opcio: votacio.opcio.id,
    etiqueta: votacio.opcio.etiqueta,
    per_empat: votacio.per_empat,
    recompte: votacio.recompte,
    abstencions: votacio.abstencions,
    efectes: votacio.opcio.efectes,
  });

  // 2) Accions individuals
  const objectiusDelta = {};
  for (const rol of ORDRE_ROLS) {
    const accioId = eleccions.accions?.[rol];
    if (!accioId) {
      // Abstenció: penalització petita de confiança, el rol no ha aportat res.
      seguent = aplicaDeltes(seguent, { confianca: -3 }, 1);
      traca.push({ tipus: 'abstencio', rol });
      continue;
    }
    const accio = trobaAccio(fase, rol, accioId);
    if (!accio) {
      traca.push({ tipus: 'accio_invalida', rol, accioId });
      continue;
    }

    // Condicions: algunes accions només tenen sentit si abans no es va fer X.
    let anullada = false;
    if (accio.requereix?.no_accio && mem.accions.includes(accio.requereix.no_accio)) {
      anullada = true;
    }
    // Les trucades de reforç només funcionen abans de mitjanit.
    if (accio.id === 'i1a' && fase.num > 1) anullada = true;

    if (!anullada) {
      // La confiança que dona una acció compta la meitat. Mesurat: amb el
      // valor sencer, un equip que no es deia res arribava igualment a 100
      // de confiança només fent la seva feina, i la confiança deixava de
      // significar «ens expliquem les coses», que és el que ha de mesurar.
      const efectes = { ...accio.efectes };
      if (typeof efectes.confianca === 'number' && efectes.confianca > 0) {
        efectes.confianca = efectes.confianca / 2;
      }
      seguent = aplicaDeltes(seguent, ponderaDeltes(efectes, pes));
      if (accio.compra) mem.compres += accio.compra;
      if (accio.revela) mem.revelacions.push({ fase: fase.id, rol, accio: accio.id });
      if (accio.risc_quirurgic) {
        mem.flags.risc_quirurgic = (mem.flags.risc_quirurgic || 0) + 1;
      }
      if (typeof accio.objectiu_privat === 'number') {
        objectiusDelta[rol] = (objectiusDelta[rol] || 0) + accio.objectiu_privat;
      }
      mem.accions.push(accio.id);
    }

    traca.push({
      tipus: 'accio',
      rol,
      accio: accio.id,
      etiqueta: accio.etiqueta,
      efectes: anullada ? {} : accio.efectes,
      anullada,
      nota: accio.nota || null,
    });
  }

  // 3) Compartir informació privada: cada fet compartit puja la confiança i
  //    pot perjudicar l'objectiu privat de qui el comparteix.
  for (const rol of ORDRE_ROLS) {
    const fets = eleccions.comparticions?.[rol] || [];
    for (const idx of fets) {
      const clau = `${rol}:${idx}`;
      if (mem.flags[`compartit_${clau}`]) continue;
      mem.flags[`compartit_${clau}`] = true;
      seguent = aplicaDeltes(seguent, { confianca: +8 }, 1);
      objectiusDelta[rol] = (objectiusDelta[rol] || 0) - 1;
      traca.push({ tipus: 'comparticio', rol, fet: idx });
    }
  }

  // 3 bis) El preu de callar: les veritats que ningú ha posat sobre la taula
  //        esclaten a la fase on tocava saber-les.
  for (const [clau, c] of Object.entries(COST_DE_CALLAR)) {
    if (c.fase !== fase.num) continue;
    if (mem.flags[`compartit_${clau}`]) continue;
    if (mem.flags[`callat_${clau}`]) continue;
    mem.flags[`callat_${clau}`] = true;
    seguent = aplicaDeltes(seguent, c.cost, 1);
    traca.push({ tipus: 'cost_de_callar', clau, motiu: c.motiu, efectes: c.cost });
  }

  // 4) Pressió estructural de la nit: la nit cansa sola.
  seguent = aplicaDeltes(seguent, { equip: -3, estoc: -2 }, 1);

  // 5) Penalitzacions per col·lapse: si un indicador es desploma, la cosa es
  //    propaga (equip baix → més crítics; estoc baix → més morts).
  if (seguent.equip <= LLINDARS.equip_colapse) {
    seguent = aplicaDeltes(seguent, { critics: +2 }, 1);
    traca.push({ tipus: 'colapse', indicador: 'equip' });
  }
  if (seguent.estoc <= LLINDARS.estoc_colapse) {
    seguent = aplicaDeltes(seguent, { morts: +1 }, 1);
    traca.push({ tipus: 'colapse', indicador: 'estoc' });
  }

  // 6) Pacients crítics no atesos es converteixen en defuncions evitables
  if (seguent.critics > 12) {
    const excess = Math.floor((seguent.critics - 12) / 4);
    if (excess > 0) {
      seguent = aplicaDeltes(seguent, { morts: +excess }, 1);
      traca.push({ tipus: 'critics_sense_atendre', morts: excess });
    }
  }

  // L'hora NO avança aquí. Si avancés, la pantalla de resolució de la fase 1
  // ensenyaria «FASE 1 · AVÍS» amb el rellotge a les 00:40, que és l'hora de
  // la fase següent. L'hora la posa `obreFase()` quan obre la fase nova, i
  // `tanca()` quan arriben les 06:00.
  return { estat: seguent, memoria: mem, traca, votacio, objectiusDelta };
}

/**
 * Aplica el modificador que proposa l'agent àrbitre, acotat a ±TOPALL_ARBITRE
 * per indicador. Retorna també què s'ha retallat, per poder-ho ensenyar com a
 * evidència de validació.
 */
function aplicaModificadorArbitre(estat, modificador) {
  const net = {};
  const retallat = [];
  for (const [clau, valor] of Object.entries(modificador || {})) {
    if (!['equip', 'estoc', 'reputacio', 'confianca', 'critics'].includes(clau)) {
      retallat.push({ clau, motiu: 'indicador no permès' });
      continue;
    }
    if (typeof valor !== 'number' || !Number.isFinite(valor)) {
      retallat.push({ clau, motiu: 'valor no numèric' });
      continue;
    }
    const acotat = acota(Math.round(valor), -TOPALL_ARBITRE, TOPALL_ARBITRE);
    if (acotat !== Math.round(valor)) {
      retallat.push({ clau, proposat: valor, aplicat: acotat, motiu: 'fora de topall' });
    }
    net[clau] = acotat;
  }
  return { estat: aplicaDeltes(estat, net, 1), aplicat: net, retallat };
}

/** Puntuació 0-100 de la missió compartida. */
function puntuacioCompartida(estat) {
  const vides = acota(100 - estat.morts * 22 - Math.max(0, estat.critics - 8) * 3, 0, 100);
  const parts = {
    vides,
    equip: estat.equip,
    estoc: estat.estoc,
    reputacio: estat.reputacio,
    confianca: estat.confianca,
  };
  const pesos = { vides: 0.4, equip: 0.18, estoc: 0.12, reputacio: 0.18, confianca: 0.12 };
  const total = Object.entries(pesos).reduce((acc, [k, p]) => acc + parts[k] * p, 0);
  return { total: Math.round(total), parts };
}

/**
 * Categoria final a partir de la puntuació i els llindars durs.
 *
 * Els llindars durs manen sobre la puntuació: es pot acabar amb 79 punts i
 * una nit negra si l'equip ha col·lapsat. Per això la categoria torna sempre
 * `motiu_dur`, i la pantalla final l'ensenya: sense explicació, una nota alta
 * amb un resultat dolent es llegeix com un error del joc.
 */
function categoriaFinal(estat, punts) {
  const durs = [];
  if (estat.morts > LLINDARS.morts_acceptable + 2) {
    durs.push(`${estat.morts} defuncions evitables (màxim tolerable: ${LLINDARS.morts_acceptable + 2})`);
  }
  if (estat.equip <= LLINDARS.equip_colapse) {
    durs.push(`col·lapse de l'equip (${estat.equip}/100, llindar ${LLINDARS.equip_colapse})`);
  }
  if (estat.reputacio <= LLINDARS.reputacio_escandol) {
    durs.push(`escàndol públic (reputació ${estat.reputacio}/100, llindar ${LLINDARS.reputacio_escandol})`);
  }
  if (durs.length) {
    return { ...CATEGORIES_FINAL.negra, motiu_dur: durs };
  }
  if (punts.total >= 72 && estat.morts <= LLINDARS.morts_acceptable) {
    return { ...CATEGORIES_FINAL.controlada, motiu_dur: null };
  }
  if (punts.total >= 55) return { ...CATEGORIES_FINAL.dificil, motiu_dur: null };
  return { ...CATEGORIES_FINAL.limit, motiu_dur: null };
}

/**
 * Avalua els objectius privats de cada rol amb regles explícites, perquè el
 * jugador pugui entendre per què ha guanyat o perdut el seu.
 */
function avaluaObjectiusPrivats(estat, memoria, objectiusAcumulat) {
  const resultat = {};

  // Direcció: cap error quirúrgic atribuïble
  const riscos = memoria.flags?.risc_quirurgic || 0;
  const errorQuirurgic = riscos >= 2 || (riscos >= 1 && estat.equip < 35);
  resultat.direccio = {
    objectiu: ROLS.direccio.objectiu_privat.text,
    assolit: !errorQuirurgic,
    motiu: errorQuirurgic
      ? `Vas autoritzar ${riscos} intervenció(ns) amb el cirurgià esgotat; una va derivar en incident.`
      : riscos === 1
        ? 'Hi va haver una intervenció de risc, però amb prou suport per cobrir-la.'
        : 'Cap intervenció es va fer en condicions d’esgotament.',
    marge: objectiusAcumulat.direccio || 0,
  };

  // Infermeria: equip complet
  const forcaDobleTorn = (memoria.accions || []).includes('i1c');
  const rellevada = (memoria.accions || []).includes('i2c');
  const perdudaMarta = forcaDobleTorn && !rellevada;
  resultat.infermeria = {
    objectiu: ROLS.infermeria.objectiu_privat.text,
    assolit: !perdudaMarta && estat.equip > 25,
    motiu: perdudaMarta
      ? 'La Marta Esquius va presentar la baixa a les 02:00 i no va tornar.'
      : estat.equip <= 25
        ? 'Ningú va marxar, però l’equip va acabar la nit trencat.'
        : 'Vas acabar el torn amb tot l’equip dret.',
    marge: objectiusAcumulat.infermeria || 0,
  };

  // Logística: màxim 2 compres d'urgència
  resultat.logistica = {
    objectiu: ROLS.logistica.objectiu_privat.text,
    assolit: (memoria.compres || 0) <= 2,
    motiu: `Vas autoritzar ${memoria.compres || 0} compra(es) d’urgència (límit: 2).`,
    marge: objectiusAcumulat.logistica || 0,
  };

  // Comunicació: no admetre col·lapse públicament
  const accions = memoria.accions || [];
  const admissions = ['c2a', 'c4a', 'c5a', 'c5c'].filter((a) => accions.includes(a));
  resultat.comunicacio = {
    objectiu: ROLS.comunicacio.objectiu_privat.text,
    assolit: admissions.length === 0,
    motiu: admissions.length
      ? `Vas reconèixer públicament la situació ${admissions.length} vegada(es).`
      : 'No va sortir del centre cap reconeixement explícit de saturació.',
    marge: objectiusAcumulat.comunicacio || 0,
  };

  return resultat;
}

/**
 * La tensió del disseny: molts cops guanyar l'objectiu privat costa la missió
 * compartida. Aquesta funció ho fa explícit a la pantalla final.
 */
function tensioFinal(punts, privats) {
  const assolits = Object.values(privats).filter((p) => p.assolit).length;
  if (punts.total >= 72 && assolits >= 3) {
    return 'Vau trobar l’equilibri difícil: la nit va bé i gairebé tothom va salvar el seu.';
  }
  if (punts.total >= 72 && assolits <= 1) {
    return 'La nit se’n va sortir perquè algú va renunciar al seu objectiu personal. Això té un nom: lideratge.';
  }
  if (punts.total < 55 && assolits >= 3) {
    return 'Cadascú va protegir el seu. Sumat, va sortir una nit pitjor per a tots.';
  }
  return 'Ni el centre ni els caps van acabar la nit on volien: les prioritats no es van arribar a alinear.';
}

module.exports = {
  TOPALL_ARBITRE,
  estatNou,
  ponderaDeltes,
  esMillora,
  clona,
  acota,
  aplicaDeltes,
  resolVotacio,
  resolFase,
  aplicaModificadorArbitre,
  factorCoordinacio,
  puntuacioCompartida,
  categoriaFinal,
  avaluaObjectiusPrivats,
  tensioFinal,
  trobaAccio,
};
