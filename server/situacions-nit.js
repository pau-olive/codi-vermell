/**
 * CODI VERMELL — les situacions de la nit (servidor).
 * ===================================================
 *
 * `public/situacions.js` és el catàleg (dades pures); aquest mòdul és qui el
 * fa servir de debò: tria les situacions de cada nit, les fa sortir al seu
 * moment, aplica els efectes sobre l'estat real de la partida (ferits,
 * zombis, pistoles, llum, portes, rellotge), porta el relé dels minijocs
 * cooperatius i deixa que els companys de la màquina facin la feina que
 * ningú no vol fer.
 *
 * Tot l'estat viu a `p.sit` (només nombres, text i arrays: es pot desar a
 * JSON). Les regles de la nit només cridem quatre ganxos:
 *   iniciaNit(p)   · comencaNit     tria i programa les situacions
 *   avanca(p, t)   · actualitza     les fa sortir, caducar, etc.
 *   vista(p, rol)  · vista          el que veu el client
 *   resum(p)       · acabaNit       el que es mostra als resultats
 * més `botsPas` (sales.js, a cada batec) i tres accions HTTP (obre / msg /
 * resultat). Contracte: docs/contracte-zombis.md, secció «Situacions».
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const nit = require('./nit');
const P = require('./planta');

/* ============================================================ catàleg */

/**
 * `public/situacions.js` és un mòdul ES del navegador. El servidor és CommonJS:
 * el carreguem de la mateixa font (una sola veritat) amb `require` si el Node
 * ho suporta, i si no, llegint-lo i traient-ne els `export`.
 */
function carregaCataleg() {
  const fitxer = path.join(__dirname, '..', 'public', 'situacions.js');
  try {
    const m = require(fitxer);
    if (m && m.LLISTA) return m;
  } catch (e) { /* cau al pla B */ }
  const font = fs.readFileSync(fitxer, 'utf8').replace(/^export\s+/gm, '');
  const ctx = { module: { exports: {} } };
  vm.runInNewContext(
    `${font}\nmodule.exports = { EFECTES, LLISTA, situacio, triaSituacions, resolSituacio, valida };`,
    ctx,
  );
  return ctx.module.exports;
}

const CAT = carregaCataleg();

/** Minijocs que es juguen entre dos (la resta, sol). Coincideix amb `public/minijocs.js`. */
const COOPERATIUS = [
  'bomba', 'reanimacio', 'barricada-doble', 'porta-simbols', 'quirofan', 'camilla',
  // minijocs d'equip per rol (2-4 seients A..D)
  'evacuacio', 'cobertura', 'triatge-cadena', 'cirurgia', 'reparteix', 'repara-generador', 'radio-codi', 'megafonia',
];
const SEIENTS = ['A', 'B', 'C', 'D'];

/* ============================================================ equilibri */

/** Tot el que es pot tocar per equilibrar les situacions, en un sol lloc. */
const CFG = {
  /** Quantes situacions surten cada nit (índex = nit - 1). */
  quantes: [1, 2, 2, 3],
  /** Primera situació: fracció de la nit en què surt, i separació entre les següents. */
  iniciFrac: 0.1,
  separacioFrac: 0.3,
  /** Quant dura oberta (fracció de la nit) abans de donar-se per fracassada, per nit. */
  finestraFrac: [0.5, 0.45, 0.4, 0.35],
  /** Multiplicador dels efectes dolents («fracàs») segons la nit: la dificultat creix. */
  duresa: [0.7, 1, 1.25, 1.5],
  /** Multiplicador dels efectes que apareixen amb el problema (zombis nous, ferits...). */
  aparicio: 1,
  /** Completar un minijoc SEMPRE cura/resol: els errors i el temps no compten (Infinity). */
  maxErrors: Infinity,
  /** Temps mínim creïble d'un minijoc, en ms (per sota és una trampa o un error). */
  minMs: 0,
  /** Distància màxima a la situació per obrir-la, en metres. */
  abast: 10,
  /** Un minijoc obert sense resultat es tanca al cap d'això (s). */
  instMaxS: 120,
  /** Quant espera el primer jugador un company humà abans de poder demanar el bot (s). */
  esperaParella: 8,
  /** Cua de missatges de la parella: vida d'un missatge (s) i màxim guardat. */
  msgVidaS: 15,
  msgMax: 40,
  /** Segons que les portes bloquejades queden tancades. */
  duradaPorta: 35,
  /** Segons que una situació resolta es continua mostrant. */
  mostraResolta: 12,
  /** Els companys de la màquina: espera abans d'ajudar (amb/sense humans), temps de feina, èxit. */
  botEsperaAmbHumans: 28,
  botEsperaSenseHumans: 4,
  /** A quina distància d'un zombi un bot deixa la feina per fugir (m). */
  perillBot: 7,
  botTemps: 5,
  botExit: 0.9,
  botCamiMax: 40,
  /** Ferits nous: segons que aguanten. */
  critic: 40,
  /** Límits del multiplicador de cura. */
  curaMin: 0.6,
  curaMax: 1.6,
};

/**
 * El problema que arriba AMB la situació (abans de resoldre-la). El catàleg
 * només descriu què passa quan s'acaba (`exit`/`fracas`); aquí hi ha el que ja
 * està passant mentre tothom decideix. Claus d'`EFECTES`; `critic` fa que el
 * ferit nou sigui vermell, `infectat` que sigui un infectat.
 */
const APAREIX = {
  'apagada': { llumsApagats: 30 },
  'generador-baix': { llumsApagats: 12 },
  'ferit-critic': { ferits: 1, critic: true },
  'sala-infectada': { ferits: 1, infectat: true },
  'infectat-ocult': { ferits: 1, infectat: true },
  'hemorragia': { ferits: 1, critic: true },
  'ferida-cap': { ferits: 1, critic: true },
  'fragments': { ferits: 1, critic: true },
  'camilla-evacuacio': { ferits: 1, critic: true },
  'alarma-intrusos': { soroll: 0.3 },
  'finestra-trencada': { zombis: 1, soroll: 0.3 },
  'barricada-urgencies': { zombis: 1 },
  'torn-silenci': { zombis: 1 },
  'doble-front': { zombis: 1, ferits: 1, critic: true },
  'porta-encallada': { portesBloquejades: 1 },
  'bomba-gas': { soroll: 0.2 },
};

/* ============================================================ utilitats */

const clau = (v) => Math.round(v * 1000) / 1000;

/** Hash de 32 bits senzill (mulberry de mida única). */
function hash32(a) {
  let t = (a + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Llavor numèrica d'una nit: la mateixa partida i nit donen sempre el mateix. */
function llavorDe(p, nitN = p.nit) {
  return hash32(((Number(p.llavor) || 1) >>> 0) ^ Math.imul(nitN + 1, 0x9E3779B1)) || 1;
}

/** Un dau repetible, sense estat que no sigui JSON: el comptador viu a `S.n`. */
function dau(S) {
  S.n = (S.n || 0) + 1;
  return hash32(S.seed ^ Math.imul(S.n, 0x85EBCA6B)) / 4294967296;
}

const sala_ = (id) => nit.SALES.find((s) => s.id === id);

/** Estat de les situacions de la partida (es crea sol). */
function estatDe(p) {
  if (!p.sit) {
    p.sit = {
      nit: 0, seed: 1, n: 0, llista: [], inst: {}, instN: 0, msgs: [],
      llumFins: 0, portes: [], soroll: 0, cura: 1, banc: 0, usades: [], segons0: p.segons_nit,
    };
  }
  return p.sit;
}

const tAra = (p, quan) => nit.tf(p, quan);

/** Els caps dels bots vistos pel darrer `botsPas` (no es desa a la partida). */
const CAPS = new WeakMap();

/* ===================================================== tria i programació */

/** Un punt dins la sala, caminable (no el centre exacte: hi ha llits). */
function puntSala(S, salaId) {
  const lim = P.LIMITS[salaId];
  const cx = (lim[0] + lim[1]) / 2;
  const cz = (lim[2] + lim[3]) / 2;
  const x = cx + (dau(S) - 0.5) * 6;
  const z = cz + (dau(S) - 0.5) * 6;
  return P.aTerra(x, z);
}

/**
 * Comença la nit: tria les situacions (determinista amb la llavor de la
 * partida), les programa en el temps i les deixa 'pendent'.
 */
function iniciaNit(p) {
  const S = estatDe(p);
  if (S.nit === 0) S.segons0 = p.segons_nit;
  const banc = S.banc || 0;
  const usades = S.nit === 0 ? [] : S.usades;
  Object.assign(S, {
    nit: p.nit, seed: llavorDe(p), n: 0, llista: [], inst: {}, instN: 0, msgs: [],
    llumFins: 0, portes: [], soroll: 0, cura: 1, banc, usades: usades || [], segons0: p.segons_nit,
  });
  // El banc de bales de les nits 1-3 es reparteix a les pistoles de la 4.
  if (p.nit === 4 && S.banc > 0) {
    if (p.pistoles.length) {
      for (let i = 0; S.banc > 0; i++, S.banc--) p.pistoles[i % p.pistoles.length].municio++;
    }
    S.banc = 0;
  }
  const quantes = CFG.quantes[Math.min(p.nit, 4) - 1] ?? 2;
  if (!quantes) return S;
  // `rols`: els quatre càrrecs sempre hi són (humans o bots), així que surten les situacions d'equip.
  const triades = CAT.triaSituacions({ nit: p.nit, seed: S.seed, quantes, excloses: S.usades, rols: nit.ROLS.slice() });
  const segons = p.segons_nit;
  const sales = nit.SALES.map((s) => s.id).filter((id) => nit.obertes(p).includes(id));
  triades.forEach((def, i) => {
    // Sales diferents; cap no repetida.
    const lliures = sales.filter((id) => !S.llista.some((x) => x.sala === id));
    const sala = (lliures.length ? lliures : sales)[Math.floor(dau(S) * (lliures.length ? lliures : sales).length)];
    const surt = Math.round(segons * (CFG.iniciFrac + i * CFG.separacioFrac));
    const finestra = Math.round(segons * (CFG.finestraFrac[p.nit - 1] ?? 0.4));
    afegeix(p, def.id, { sala, surt, caduca: surt + finestra });
    S.usades.push(def.id);
  });
  return S;
}

/** Programa una situació (la fa servir `iniciaNit`; les proves, per forçar-ne una). */
function afegeix(p, id, { sala, surt = 0, caduca = surt + 60 } = {}) {
  const S = estatDe(p);
  const obertesS = nit.SALES.filter((q) => nit.obertes(p).includes(q.id));
  const room = sala || obertesS[Math.floor(dau(S) * obertesS.length)].id;
  const pt = puntSala(S, room);
  const s = {
    id, sala: room, sala_nom: sala_(room).nom, x: clau(pt.x), z: clau(pt.z),
    estat: 'pendent', // pendent | activa | resolta | fracas
    motiu: null, // exit | errors | fracas | caducada | fi
    surt, caduca,
    k: 0, resultats: [], inst: null, botsAssig: [], botTreball: null, tancadaEn: null,
    aparegut: false, participants: [],
  };
  S.llista.push(s);
  return s;
}

const defDe = (s) => CAT.situacio(s.id);

/* ========================================================== efectes reals */

const viusEnNit = (p) => p.zombis.filter((z) => z.estat !== 'mort');

/** Un ferit nou en un llit de la sala. Torna el ferit. */
function nouFerit(p, S, s, t, { critic = false, infectat = false } = {}) {
  const sala = sala_(s.sala);
  const ocupats = new Set(nit.alLlit(p, t).map((f) => `${f.x},${f.z}`));
  const lliures = sala.llits.filter((l) => !ocupats.has(`${l[0]},${l[1]}`));
  const llits = lliures.length ? lliures : sala.llits;
  const llit = llits[Math.floor(dau(S) * llits.length)];
  const real = critic ? 'roig' : infectat ? 'groc' : dau(S) < 0.35 ? 'roig' : dau(S) < 0.5 ? 'groc' : 'verd';
  const NOMS = ['Dona, 31', 'Home, 58', 'Noi, 16', 'Dona, 72', 'Home, 40', 'Nena, 8', 'Home, 27', 'Dona, 49'];
  const f = {
    id: `s${p.nit}x${++S.instN}`,
    ronda: p.nit, nit: p.nit,
    nom: NOMS[Math.floor(dau(S) * NOMS.length)],
    sala: s.sala, sala_nom: s.sala_nom, x: llit[0], z: llit[1],
    real, fitxa: real, infectat,
    entra: Math.round(t) + 1,
    aguanta: real === 'roig' ? CFG.critic : infectat ? nit.CFG.aguantaInfectat : Math.max(30, p.segons_nit - t),
    mirat_per: [], curat_per: null, mort: false, convertit: false,
    sit: s.id,
  };
  p.ferits.push(f);
  return f;
}

/** Quants efectes «dolents» s'escalen amb la nit. */
const DOLENTS = ['zombis', 'ferits', 'llumsApagats', 'soroll', 'portesBloquejades'];
function escala(efectes, factor) {
  const r = { ...efectes };
  for (const k of DOLENTS) {
    if (r[k] > 0) r[k] = k === 'soroll' ? Math.min(1, r[k] * factor) : Math.max(1, Math.round(r[k] * factor));
  }
  for (const k of ['temps', 'vidaPacients']) if (r[k] < 0) r[k] = Math.round(r[k] * factor);
  return r;
}

/** Els zombis nous (persegueixen si hi ha soroll). */
function afegeixZombis(p, S, s, n) {
  const Z = require('./zombis');
  for (let i = 0; i < n; i++) {
    // Pocs zombis a la vegada (decisió de Pau): nit.CFG.maxVius (+1 de marge per a les situacions).
    if (p.zombis.filter((q) => q.estat !== 'mort' && !q.boss).length >= (nit.CFG.maxVius[p.nit] ?? 99) + 1) break;
    const [x, z] = Z.origenLluny(p, 10);
    const zo = Z.nou(p, x, z, { persegueix: S.soroll >= 0.4 });
    zo.naix = 1;
    zo.sit = s.id;
  }
}

/** Treu `n` zombis normals: primer els de la situació, després els més a prop de la sala. */
function treuZombis(p, s, n) {
  for (let i = 0; i < n; i++) {
    const vius = viusEnNit(p).filter((z) => !z.boss);
    if (!vius.length) return;
    vius.sort((a, b) => ((b.sit === s.id) - (a.sit === s.id))
      || (Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z)));
    const z = vius[0];
    z.estat = 'mort'; z.vida = 0; z.mortT = 99; z.ruta = [];
  }
}

/** Atrau els zombis cap a la sala de la situació. */
function fesSoroll(p, S, s, v) {
  S.soroll = Math.max(0, Math.min(1, clau(S.soroll + v)));
  if (v <= 0) return;
  const radi = 14 + v * 45;
  for (const z of viusEnNit(p)) {
    if (z.boss && v < 0.5) continue;
    if (Math.hypot(z.x - s.x, z.z - s.z) > radi) continue;
    z.persegueix = false;
    z.ruta = P.cami(z, s).punts;
    z.espera = 0;
  }
}

/** Dóna per salvats `n` ferits: primer els de la situació, després els vermells. */
function curaFerits(p, S, s, n, t, rol) {
  for (let i = 0; i < n; i++) {
    const llit = nit.alLlit(p, t);
    if (!llit.length) return;
    const puntua = (f) => (f.sit === s.id ? 0 : 10) + (f.real === 'roig' ? 0 : f.infectat ? 1 : 3);
    llit.sort((a, b) => puntua(a) - puntua(b) || a.entra - b.entra);
    const f = llit[0];
    f.curat_per = rol || 'situacio';
    p.curats++;
    if (rol && p.jugs[rol]) p.jugs[rol].nitStats.curats++;
  }
}

/** Neutralitza els infectats de la situació (èxit: «zombis −1»). Torna quants. */
function neutralitzaInfectats(p, s, n) {
  let fets = 0;
  for (const f of p.ferits) {
    if (fets >= n) break;
    if (f.sit === s.id && f.infectat && !f.curat_per && !f.mort && !f.convertit && f.nit === p.nit) {
      f.curat_per = 'situacio';
      fets++;
    }
  }
  return fets;
}

/** Converteix els infectats de la situació (fracàs: «zombis +1»). Torna quants. */
function convertInfectats(p, s, n, t) {
  let fets = 0;
  for (const f of p.ferits) {
    if (fets >= n) break;
    if (f.sit === s.id && f.infectat && !f.curat_per && !f.mort && !f.convertit && f.nit === p.nit) {
      f.convertit = true;
      require('./zombis').converteix(p, f, t);
      fets++;
    }
  }
  return fets;
}

/**
 * Aplica un conjunt d'efectes (claus d'`EFECTES`) sobre l'estat real.
 * `ctx.rol`: a qui es compten les cures. `ctx.aparicio`: és el problema inicial
 * (no un resultat), i per tant no neutralitza ni converteix res.
 */
function aplica(p, s, efectes, t, ctx = {}) {
  const S = estatDe(p);
  const e = efectes || {};
  const fets = {};
  if (e.soroll) fesSoroll(p, S, s, e.soroll);
  if (e.temps) {
    // Mai per sota de 15 s d'ara, però escurçar no pot allargar la nit.
    p.segons_nit = e.temps > 0 ? p.segons_nit + e.temps
      : Math.max(Math.min(p.segons_nit, Math.ceil(t) + 15), p.segons_nit + e.temps);
    fets.temps = e.temps;
  }
  if (e.ferits > 0) {
    for (let i = 0; i < e.ferits; i++) nouFerit(p, S, s, t, { critic: !!ctx.critic, infectat: !!ctx.infectat });
    fets.ferits = e.ferits;
  }
  if (e.zombis > 0) {
    let n = e.zombis;
    if (!ctx.aparicio) n -= convertInfectats(p, s, n, t);
    if (n > 0) afegeixZombis(p, S, s, n);
    fets.zombis = e.zombis;
  } else if (e.zombis < 0) {
    let n = -e.zombis;
    n -= neutralitzaInfectats(p, s, n);
    if (n > 0) treuZombis(p, s, n);
    fets.zombis = e.zombis;
  }
  if (e.municio) {
    if (p.nit === 4) {
      if (p.pistoles.length) {
        for (let i = 0; i < e.municio; i++) p.pistoles[i % p.pistoles.length].municio++;
      } else {
        p.pistoles.push({ id: `g${++p.pid}`, x: s.x, z: s.z, municio: e.municio });
      }
    } else S.banc = (S.banc || 0) + e.municio;
    fets.municio = e.municio;
  }
  if (e.curats > 0) { curaFerits(p, S, s, e.curats, t, ctx.rol); fets.curats = e.curats; }
  if (e.vidaPacients) {
    for (const f of nit.alLlit(p, t)) {
      if (f.real !== 'roig' && !f.infectat) continue;
      f.aguanta = Math.max(t - f.entra + 4, f.aguanta + e.vidaPacients);
    }
    fets.vidaPacients = e.vidaPacients;
  }
  if (e.llumsApagats) {
    S.llumFins = Math.max(0, e.llumsApagats > 0 ? Math.max(t, S.llumFins) + e.llumsApagats : S.llumFins + e.llumsApagats);
    if (S.llumFins <= t) S.llumFins = 0;
    fets.llumsApagats = e.llumsApagats;
  }
  if (e.portesBloquejades > 0) {
    const portes = P.PORTES.filter((x) => x.sala === s.sala);
    for (let i = 0; i < e.portesBloquejades && portes.length; i++) {
      const d = portes[Math.floor(dau(S) * portes.length)];
      S.portes.push({ sala: d.sala, paret: d.paret, x: d.x, z: d.z, fins: Math.round(t + CFG.duradaPorta) });
    }
    fets.portesBloquejades = e.portesBloquejades;
  }
  if (e.cura) {
    S.cura = clau(Math.max(CFG.curaMin, Math.min(CFG.curaMax, S.cura * e.cura)));
    fets.cura = e.cura;
  }
  return fets;
}

/* ==================================================== cicle de la nit */

/** Dóna una situació per acabada (èxit o fracàs) i en aplica els efectes. */
function tanca(p, s, exit, motiu, t, rol, participants) {
  if (s.estat === 'resolta' || s.estat === 'fracas') return null;
  const S = estatDe(p);
  const def = defDe(s);
  const efectes = exit ? { ...def.exit } : escala(def.fracas, CFG.duresa[Math.min(p.nit, 4) - 1] ?? 1);
  const fets = aplica(p, s, efectes, t, { rol });
  s.estat = exit ? 'resolta' : 'fracas';
  s.motiu = exit ? 'exit' : motiu;
  s.tancadaEn = Math.round(t);
  s.efectes = fets;
  if (participants?.length) s.participants = participants;
  alliberaBots(p, s);
  if (s.inst && S.inst[s.inst]) S.inst[s.inst].estat = 'tancada';
  s.inst = null;
  return { exit, efectes: fets };
}

/** Surt, caduca i neteja. Es crida a cada actualització de la nit. */
function avanca(p, t) {
  const S = p.sit;
  if (!S || S.nit !== p.nit || p.fase !== 'nit' || t >= p.segons_nit) return;
  for (const s of S.llista) {
    if (s.estat === 'pendent' && t >= s.surt) {
      s.estat = 'activa';
      s.aparegut = true;
      const ap = APAREIX[s.id];
      if (ap) {
        const { critic, infectat, ...efectes } = ap;
        aplica(p, s, escala(efectes, CFG.aparicio), t, { aparicio: true, critic, infectat });
      }
    }
    if (s.estat === 'activa' && t >= s.caduca) {
      const i = s.inst ? S.inst[s.inst] : null;
      // Algú hi està jugant just ara: se li dóna un marge fins que acabi.
      if (!i || t >= s.caduca + CFG.instMaxS) tanca(p, s, false, 'caducada', t);
    }
  }
  // Minijocs oberts massa temps: es tanquen (sense efecte).
  for (const i of Object.values(S.inst)) {
    if (i.estat === 'oberta' && t - i.t0 > CFG.instMaxS) tancaInst(p, i, t);
  }
  if (S.llumFins && t >= S.llumFins) S.llumFins = 0;
  S.portes = S.portes.filter((d) => t < d.fins);
  S.msgs = S.msgs.filter((m) => t - m.t <= CFG.msgVidaS);
}

/** A la fi de la nit, el que quedava obert es dóna per perdut (sense efectes). */
function finalNit(p) {
  const S = p.sit;
  if (!S || S.nit !== p.nit) return;
  for (const s of S.llista) {
    if (s.estat === 'activa' || s.estat === 'pendent') {
      s.estat = 'fracas';
      s.motiu = 'fi';
      alliberaBots(p, s);
    }
  }
}

/** Resum per a la pantalla de resultats de la nit. */
function resum(p) {
  finalNit(p);
  const S = p.sit;
  if (!S || S.nit !== p.nit) return [];
  return S.llista.filter((s) => s.aparegut).map((s) => ({
    id: s.id, nom: defDe(s).nom, sala: s.sala, sala_nom: s.sala_nom,
    exit: s.estat === 'resolta', motiu: s.motiu,
    participants: s.participants || [],
  }));
}

/* ============================================== minijocs: obre/msg/resultat */

/**
 * Qui hi és. `ctx = { humans:[rols], pos(rol)->{x,z}|null, caps:[caps dels bots] }`.
 * Els humans que no són vius no compten.
 */
function humansVius(p, ctx) {
  return (ctx.humans || []).filter((r) => p.jugs[r]?.viu);
}

function aprop(s, pos) {
  return !pos || Math.hypot(pos.x - s.x, pos.z - s.z) <= CFG.abast;
}

/** El bot (viu, lliure) més proper a la situació, per cobrir l'altre rol. */
function botLliure(p, S, s, ctx, exclou = []) {
  const caps = (ctx.caps || []).filter((c) => p.jugs[c.rol]?.viu && !exclou.includes(c.rol)
    && !S.llista.some((x) => x !== s && x.botsAssig.includes(c.rol)));
  caps.sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z));
  return caps[0] || null;
}

function creaInst(p, S, s, rol, mode, quan, t) {
  const id = `i${p.nit}-${++S.instN}`;
  const minijoc = defDe(s).minijocs[s.k].id;
  const seed = hash32(S.seed ^ Math.imul(hash32(s.k + 1), 0x27D4EB2F) ^ hash32(S.instN * 7919));
  const inst = {
    id, sit: s.id, k: s.k, minijoc, seed, mode, rols: { [rol]: 'A' }, convida: [],
    estat: 'oberta', t0: t, resultat: null, seq: 0,
  };
  S.inst[id] = inst;
  s.inst = id;
  return inst;
}

function descriuInst(inst, rol) {
  return {
    ok: true, instancia: inst.id, situacio: inst.sit, minijoc: inst.minijoc, k: inst.k,
    seed: inst.seed, mode: inst.mode, rol: inst.rols[rol], rols: { ...inst.rols },
    company: inst.company || null,
    // Equip (2-4 seients): quants, quins els simula el client de `botsDe` (coop.bots) i qui lidera.
    ...(inst.jugadors ? { jugadors: inst.jugadors, bots: inst.bots.slice(), botsDe: inst.opener, companys: inst.companys || [], lider: inst.lider || null } : {}),
  };
}

/**
 * POST /api/nit/minijoc/obre. Obre (o s'hi uneix) el minijoc que toca de la
 * situació. Torna `{ seed, mode, rol, rols, instancia, minijoc, company }`.
 *   mode 'sol'      minijoc individual
 *   mode 'bot'      cooperatiu però sense company humà: el bot cobreix l'altre rol
 *   mode 'parella'  cooperatiu amb un altre humà (rols A/B)
 * Si ets el primer d'una parella i hi ha un altre humà, la instància queda
 * `esperant:true` fins que l'altre hi entri (vegeu `jo.minijocConvit`), o fins
 * que passin `esperaParella` s i demanis `bot:true`.
 */
function obre(p, rol, { situacio, bot = false } = {}, ctx = {}, quan = Date.now()) {
  const S = p.sit;
  if (p.fase !== 'nit') return { error: 'ara no toca' };
  if (!p.jugs[rol]?.viu) return { error: 'ets mort' };
  if (!S || S.nit !== p.nit) return { error: 'no hi ha situacions' };
  const t = tAra(p, quan);
  const s = S.llista.find((x) => x.id === situacio);
  if (!s || s.estat !== 'activa') return { error: 'aquesta situació no és activa' };
  if (!aprop(s, ctx.pos?.(rol))) return { error: 'ets massa lluny' };
  const def = defDe(s);

  // Ja hi ha una instància oberta?
  const oberta = s.inst ? S.inst[s.inst] : null;
  if (oberta && oberta.estat === 'oberta') {
    if (oberta.rols[rol] && !(oberta.jugadors && oberta.convida.includes(rol))) return descriuInst(oberta, rol); // el mateix jugador, de nou
    if (oberta.jugadors && oberta.convida.includes(rol)) { // equip: el seient ja està previst
      oberta.convida = oberta.convida.filter((x) => x !== rol);
      oberta.joined.push(rol);
      return descriuInst(oberta, rol);
    }
    if (oberta.mode === 'parella' && oberta.convida.includes(rol) && !oberta.rols[rol]) {
      oberta.rols[rol] = 'B';
      oberta.convida = [];
      return descriuInst(oberta, rol);
    }
    return { error: 'ja hi ha algú fent-ho' };
  }
  if (s.k >= def.minijocs.length) return { error: 'ja està feta' };
  s.botTreball = null;
  alliberaBots(p, s);

  const id = def.minijocs[s.k].id;
  const coop = COOPERATIUS.includes(id);
  const altres = humansVius(p, ctx).filter((r) => r !== rol);
  if (!coop) {
    const inst = creaInst(p, S, s, rol, 'sol', quan, t);
    return descriuInst(inst, rol);
  }
  if (def.qui === 'equip') return obreEquip(p, S, s, def, rol, altres, bot, ctx, quan, t);
  if (altres.length && !bot) {
    const inst = creaInst(p, S, s, rol, 'parella', quan, t);
    inst.convida = altres;
    return { ...descriuInst(inst, rol), esperant: true, convida: altres };
  }
  // Sense company humà (o l'has demanat): el cobreix un bot.
  const cap = botLliure(p, S, s, ctx, [rol]);
  const inst = creaInst(p, S, s, rol, 'bot', quan, t);
  if (cap) {
    inst.company = { rol: cap.rol, nom: cap.nom };
    inst.rols[cap.rol] = 'B';
    s.botsAssig = [cap.rol];
  }
  return descriuInst(inst, rol);
}

/**
 * Minijoc d'equip (2-4 seients). Els seients es reparteixen d'entrada entre els
 * humans previstos (qui obre + els altres humans vius, fins al màxim): A per a qui
 * té `rolLider` si hi és, i la resta per ordre (el que obre abans, després els càrrecs).
 * Els seients sense humà els simula el client de qui obre (`bots`) i, al servidor, bots
 * de la màquina que s'esperen a la sala.
 */
function obreEquip(p, S, s, def, rol, altres, bot, ctx, quan, t) {
  const lim = def.jugadors || { min: 2, max: 4 };
  const previstos = [rol, ...(bot ? [] : altres)].slice(0, lim.max);
  const jugadors = Math.max(lim.min, Math.min(lim.max, previstos.length));
  const ordre = previstos.slice().sort((a, b) =>
    (b === def.rolLider) - (a === def.rolLider) || (b === rol) - (a === rol) || nit.ROLS.indexOf(a) - nit.ROLS.indexOf(b));
  const inst = creaInst(p, S, s, rol, previstos.length > 2 ? 'equip' : previstos.length === 2 ? 'parella' : 'bot', quan, t);
  inst.rols = Object.fromEntries(ordre.map((r, i) => [r, SEIENTS[i]]));
  inst.jugadors = jugadors;
  inst.opener = rol;
  inst.lider = def.rolLider;
  inst.joined = [rol];
  inst.convida = previstos.filter((r) => r !== rol);
  inst.companys = [];
  inst.bots = SEIENTS.slice(previstos.length, jugadors);
  assignaBotsEquip(p, S, s, inst, ctx);
  return { ...descriuInst(inst, rol), ...(inst.convida.length ? { esperant: true, convida: inst.convida.slice() } : {}) };
}

/** Assigna bots de la màquina als seients buits (`inst.bots`), els més propers a la situació. */
function assignaBotsEquip(p, S, s, inst, ctx) {
  const ocupats = Object.keys(inst.rols);
  inst.companys = [];
  s.botsAssig = [];
  for (const seient of inst.bots) {
    const cap = botLliure(p, S, s, ctx, [...ocupats, ...s.botsAssig]);
    if (!cap) break;
    s.botsAssig.push(cap.rol);
    inst.companys.push({ rol: cap.rol, nom: cap.nom, seient });
  }
  inst.company = inst.companys[0] ? { rol: inst.companys[0].rol, nom: inst.companys[0].nom } : null;
}

/** Un dels humans demana passar a bot (el company no ha vingut). */
function passaABot(p, inst, s, ctx) {
  const S = p.sit;
  if (inst.jugadors) { // equip: els convidats que no han vingut passen a ser bots
    const lliures = inst.convida.map((r) => inst.rols[r]);
    for (const r of inst.convida) delete inst.rols[r];
    inst.convida = [];
    inst.bots = [...inst.bots, ...lliures].sort();
    inst.mode = Object.keys(inst.rols).length > 2 ? 'equip' : Object.keys(inst.rols).length === 2 ? 'parella' : 'bot';
    assignaBotsEquip(p, S, s, inst, ctx);
    return;
  }
  inst.mode = 'bot';
  inst.convida = [];
  const cap = botLliure(p, S, s, ctx, Object.keys(inst.rols));
  if (cap) {
    inst.company = { rol: cap.rol, nom: cap.nom };
    inst.rols[cap.rol] = 'B';
    s.botsAssig = [cap.rol];
  }
}

/** Relé: guarda un missatge per a l'altre jugador de la instància. */
function msg(p, rol, { instancia, msg: contingut, des = 0 } = {}, quan = Date.now()) {
  const S = p.sit;
  const inst = S?.inst?.[instancia];
  if (!inst || inst.estat !== 'oberta') return { error: 'aquest minijoc no és obert' };
  if (!inst.rols[rol]) return { error: 'no hi participes' };
  if (contingut === undefined || contingut === null) return { error: 'missatge buit' };
  if (JSON.stringify(contingut).length > 600) return { error: 'missatge massa llarg' };
  const t = tAra(p, quan);
  const m = { seq: ++inst.seq, inst: inst.id, de: rol, per: 'tots', seient: inst.rols[rol], msg: contingut, t: Math.round(t * 10) / 10 };
  S.msgs.push(m);
  while (S.msgs.length > CFG.msgMax) S.msgs.shift();
  return { ok: true, seq: m.seq, msgs: missatgesPer(S, inst, rol, des, t) };
}

/** Missatges d'una instància adreçats a `rol` (els que ha enviat l'altre), amb seq > des. */
function missatgesPer(S, inst, rol, des, t) {
  return S.msgs
    .filter((m) => m.inst === inst.id && m.de !== rol && m.seq > (des || 0) && t - m.t <= CFG.msgVidaS)
    .map((m) => ({ seq: m.seq, de: m.de, seient: m.seient, msg: m.msg }));
}

function tancaInst(p, inst, t) {
  inst.estat = 'tancada';
  const S = p.sit;
  const s = S.llista.find((x) => x.inst === inst.id);
  if (s) { s.inst = null; alliberaBots(p, s); }
}

/**
 * POST /api/nit/minijoc/resultat. `resultat` és el que torna `minijoc()` del
 * client ({ ok, errors, ms, motiu? }). El primer dels dos que l'envia tanca la
 * instància; el segon rep el mateix veredicte.
 */
function resultat(p, rol, { instancia, resultat: r } = {}, quan = Date.now()) {
  const S = p.sit;
  const inst = S?.inst?.[instancia];
  if (!inst) return { error: 'aquest minijoc no existeix' };
  if (!inst.rols[rol]) return { error: 'no hi participes' };
  if (inst.estat === 'tancada') {
    return inst.resultat ? { ok: true, repetit: true, ...inst.resultat } : { error: 'aquest minijoc ja s’ha tancat' };
  }
  if (!r || typeof r !== 'object') return { error: 'falta el resultat' };
  const t = tAra(p, quan);
  const s = S.llista.find((x) => x.id === inst.sit);
  if (!s) return { error: 'situació desconeguda' };

  // Ha deixat el minijoc amb ESC: no passa res, la situació segueix oberta.
  if (r.ok === false && r.motiu === 'esc') {
    tancaInst(p, inst, t);
    inst.resultat = { exit: null, abandonat: true, situacio: s.id, estat: s.estat };
    return { ok: true, abandonat: true, situacio: s.id, estat: s.estat };
  }
  // Massa de pressa: no pot ser (o és un client que menteix).
  const ms = Number(r.ms);
  if (r.ok === true && ((t - inst.t0) * 1000 < CFG.minMs || (Number.isFinite(ms) && ms < CFG.minMs))) {
    return { error: 'massa de pressa' };
  }

  const errors = Math.max(0, Number(r.errors) || 0);
  const bo = r.ok === true && errors < CFG.maxErrors;
  inst.estat = 'tancada';
  s.inst = null;
  alliberaBots(p, s);
  const nom = (inst.joined || Object.keys(inst.rols)).filter((x) => !(inst.companys || [inst.company]).some((c) => c && c.rol === x));
  for (const x of nom) if (!s.participants.includes(x)) s.participants.push(x);
  s.resultats.push({ ok: bo, errors });
  s.k++;
  const def = defDe(s);
  let sortida;
  if (!bo) {
    const o = tanca(p, s, false, errors >= CFG.maxErrors && r.ok === true ? 'errors' : 'fracas', t, rol, s.participants);
    sortida = { exit: false, efectes: o?.efectes || {}, final: true };
  } else if (s.k >= def.minijocs.length) {
    const cat = CAT.resolSituacio(def, s.resultats);
    const o = tanca(p, s, cat.exit, cat.exit ? 'exit' : 'fracas', t, rol, s.participants);
    sortida = { exit: cat.exit, efectes: o?.efectes || {}, final: true };
  } else {
    sortida = { exit: null, efectes: {}, final: false, seguent: def.minijocs[s.k].id };
  }
  inst.resultat = { situacio: s.id, estat: s.estat, ...sortida, errors };
  return { ok: true, situacio: s.id, estat: s.estat, ...sortida, errors };
}

/** Demanar el bot quan el company humà no ha arribat (després de `esperaParella`). */
function demanaBot(p, rol, { instancia } = {}, ctx = {}, quan = Date.now()) {
  const S = p.sit;
  const inst = S?.inst?.[instancia];
  if (!inst || inst.estat !== 'oberta') return { error: 'aquest minijoc no és obert' };
  if (inst.jugadors ? inst.opener !== rol : inst.rols[rol] !== 'A') return { error: 'només qui l’ha obert' };
  if (inst.jugadors ? !inst.convida.length : (inst.mode !== 'parella' || Object.keys(inst.rols).length > 1)) return { error: 'ja té company' };
  const s = S.llista.find((x) => x.id === inst.sit);
  passaABot(p, inst, s, ctx);
  return descriuInst(inst, rol);
}

/* =================================================== companys de la màquina */

function alliberaBots(p, s) {
  const caps = CAPS.get(p) || {};
  for (const r of s.botsAssig || []) deixaBot(caps[r], s);
  s.botsAssig = [];
  s.botTreball = null;
  s.botSurtDe = null;
}

/** Un bot torna a ser de `companys.pas`. */
function deixaBot(cap, s) {
  if (!cap || cap.sitFeina !== s.id) return;
  cap.sitFeina = null;
  cap.objectiu = null;
  cap.ruta = null;
  cap.fent = null;
}

/** Modes dels bots (companys.js) en què no es poden distreure: fugen, reanimen o disparen. */
const MODES_OCUPATS = ['fuig', 'reanima', 'dispara', 'pistola', 'caca'];

const botsNecessaris = (def) => (def.qui === 'un' ? 1 : def.qui === 'equip' ? def.jugadors.min : 2);

/**
 * Els bots fan les situacions que cap humà no ha agafat (o acompanyen qui les
 * juga en mode 'bot'). Es crida a cada batec després de `companys.pas`.
 */
function botsPas(p, caps, quan = Date.now(), { humans = 0 } = {}) {
  const S = p.sit;
  if (!S || S.nit !== p.nit || p.fase !== 'nit') return;
  const t = tAra(p, quan);
  const dt = Math.max(0, Math.min(1, t - (S.ultimBot ?? t)));
  CAPS.set(p, Object.fromEntries(caps.map((c) => [c.rol, c])));
  for (const s of S.llista) {
    if (s.estat !== 'activa') continue;
    const def = defDe(s);
    const inst = s.inst ? S.inst[s.inst] : null;
    const compten = !!inst && inst.estat === 'oberta';
    if (compten && inst.mode !== 'bot') continue; // dos humans hi treballen
    // Netegem els bots que ja no valen (morts / s'han perdut).
    s.botsAssig = s.botsAssig.filter((r) => caps.some((c) => c.rol === r) && p.jugs[r].viu);
    const espera = humans > 0 ? CFG.botEsperaAmbHumans : CFG.botEsperaSenseHumans;
    if (!compten && t - s.surt < espera) continue;
    const need = compten ? Math.max(1, s.botsAssig.length) : botsNecessaris(def);
    // Reclutem.
    while (s.botsAssig.length < need) {
      const lliure = caps
        .filter((c) => p.jugs[c.rol].viu && !s.botsAssig.includes(c.rol)
          && !S.llista.some((x) => x !== s && x.botsAssig.includes(c.rol))
          && !MODES_OCUPATS.includes(c.mode))
        .sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
      if (!lliure) break;
      s.botsAssig.push(lliure.rol);
      s.botSurtDe = s.botSurtDe ?? t;
    }
    const sosa = s.botsAssig.map((r) => caps.find((c) => c.rol === r)).filter(Boolean);
    if (sosa.length < need) {
      if (t - (s.botSurtDe ?? t) > CFG.botCamiMax) alliberaBots(p, s);
      continue;
    }
    // Els fem caminar cap a la situació. Mentre hi van (o hi treballen) `companys.pas`
    // els deixa en pau (`cap.sitFeina`); si un zombi els ve a sobre, tornen a ser seus.
    let arribats = 0;
    for (const cap of sosa) {
      if (cap.sitFeina !== s.id) {
        if (cap.fent) continue; // acaba primer el que té entre mans
        cap.sitFeina = s.id;
        cap.objectiu = null;
        cap.ruta = P.cami(cap, s).punts;
        continue; // aquest tic ja s'ha mogut amb companys.pas
      }
      const perill = viusEnNit(p).some((z) => Math.hypot(z.x - cap.x, z.z - cap.z) < CFG.perillBot);
      if (perill) {
        deixaBot(cap, s);
        s.botsAssig = s.botsAssig.filter((r) => r !== cap.rol);
        s.botTreball = null;
        continue;
      }
      if (Math.hypot(cap.x - s.x, cap.z - s.z) <= 2.5) { arribats++; continue; }
      if (!cap.ruta?.length) cap.ruta = P.cami(cap, s).punts;
      caminaBot(cap, VELOCITAT_BOT * dt);
    }
    if (arribats < need || s.botsAssig.length < need) {
      // Si triga massa (atrapat, ocupat curant...), es deixa i es torna a triar.
      if (t - (s.botSurtDe ?? t) > CFG.botCamiMax) alliberaBots(p, s);
      s.botTreball = null;
      continue;
    }
    // Tots hi són: treballen quiets, una estona.
    if (!s.botTreball) s.botTreball = { fins: t + CFG.botTemps * def.minijocs.length };
    if (compten || t < s.botTreball.fins) continue; // l'humà dóna el resultat
    const bo = dau(S) < CFG.botExit;
    const rols = s.botsAssig.slice();
    s.k = def.minijocs.length;
    for (const r of rols) if (!s.participants.includes(r)) s.participants.push(r);
    tanca(p, s, bo, bo ? 'exit' : 'fracas', t, rols[0], s.participants);
  }
  S.ultimBot = t;
}

const VELOCITAT_BOT = 3.4;

function caminaBot(cap, metres) {
  let queden = metres;
  while (queden > 0 && cap.ruta?.length) {
    const seg = cap.ruta[0];
    const dx = seg.x - cap.x;
    const dz = seg.z - cap.z;
    const d = Math.hypot(dx, dz);
    if (d <= queden) { cap.x = seg.x; cap.z = seg.z; queden -= d; cap.ruta.shift(); }
    else { cap.x += (dx / d) * queden; cap.z += (dz / d) * queden; queden = 0; }
  }
}

/* ================================================================== vista */

function descriuSit(p, S, s, rol, t) {
  const def = defDe(s);
  const inst = s.inst ? S.inst[s.inst] : null;
  const meva = inst && inst.rols[rol] ? inst : null;
  return {
    id: s.id, nom: def.nom, text: def.text,
    sala: s.sala, sala_nom: s.sala_nom, x: s.x, z: s.z,
    estat: s.estat, // activa | resolta | fracas
    exit: s.estat === 'resolta' ? true : s.estat === 'fracas' ? false : null,
    motiu: s.motiu,
    qui: def.qui,
    ...(def.qui === 'equip' ? { rolLider: def.rolLider, jugadors: def.jugadors } : {}),
    minijocs: def.minijocs.map((m) => m.id),
    progres: Math.min(s.k, def.minijocs.length),
    seguent: s.k < def.minijocs.length ? def.minijocs[s.k].id : null,
    restants: s.estat === 'activa' ? Math.max(0, Math.ceil(s.caduca - t)) : 0,
    ocupada: !!inst && inst.estat === 'oberta' && !meva,
    instancia: meva ? meva.id : null,
    efectes: s.efectes || null,
  };
}

/** El que el client veu de les situacions. Afegit a la vista de la nit. */
function vista(p, rol, t) {
  const S = p.sit;
  const buit = {
    situacio: null, situacions: [],
    sit: { cura: 1, llumsApagats: 0, portes: [], soroll: 0 },
    jo: { minijocMsgs: [], minijocConvit: null },
  };
  if (!S || S.nit !== p.nit || p.fase !== 'nit') return buit;
  const visibles = S.llista.filter((s) => s.estat === 'activa'
    || ((s.estat === 'resolta' || s.estat === 'fracas') && s.aparegut && s.motiu !== 'fi'
      && s.tancadaEn != null && t - s.tancadaEn <= CFG.mostraResolta));
  const situacions = visibles.map((s) => descriuSit(p, S, s, rol, t));
  const actual = situacions.find((x) => x.estat === 'activa') || situacions[situacions.length - 1] || null;
  // Missatges i convit (només els meus).
  let minijocMsgs = [];
  let minijocConvit = null;
  for (const inst of Object.values(S.inst)) {
    if (inst.estat !== 'oberta') continue;
    if (inst.rols[rol]) minijocMsgs = minijocMsgs.concat(missatgesPer(S, inst, rol, 0, t).map((m) => ({ ...m, instancia: inst.id })));
    if (inst.convida.includes(rol) && (inst.mode === 'parella' || inst.mode === 'equip')) {
      const de = inst.opener || Object.keys(inst.rols)[0];
      minijocConvit = {
        instancia: inst.id, situacio: inst.sit, minijoc: inst.minijoc, de, rol: inst.rols[rol] || 'B',
        ...(inst.jugadors ? { jugadors: inst.jugadors } : {}),
      };
    }
  }
  return {
    situacio: actual,
    situacions,
    sit: {
      cura: S.cura,
      llumsApagats: S.llumFins > t ? Math.ceil(S.llumFins - t) : 0,
      portes: S.portes.map((d) => ({ sala: d.sala, paret: d.paret, x: d.x, z: d.z, restants: Math.max(0, Math.ceil(d.fins - t)) })),
      soroll: S.soroll,
    },
    jo: { minijocMsgs, minijocConvit },
  };
}

module.exports = {
  CFG, APAREIX, COOPERATIUS, CAT,
  iniciaNit, afegeix, avanca, finalNit, resum, vista, obre, msg, resultat, demanaBot, botsPas, aplica,
  llavorDe,
};
