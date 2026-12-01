/**
 * CODI VERMELL — els objectes útils i l'inventari.
 * =================================================
 *
 * «Utilitats per les estanteries i tot, cada una una cosa, inventari.»
 *
 * Aquest mòdul són DADES + regles petites. No sap res d'HTTP ni de 3D, i
 * només toca la partida en un lloc: `p.obj`, que és tot el seu estat (només
 * arrays i números, així es pot desar a JSON). Qualsevol cosa del joc que
 * l'ha de tocar (la vida d'un jugador, un zombi) passa per un ADAPTADOR
 * (`adaptador()`), de manera que si les regles de la nit canvien d'on
 * guarden les coses, només cal tocar aquell tros.
 *
 * Contracte complet a `docs/contracte-objectes.md`.
 *
 * Tres coses viuen aquí:
 *   1. CATALEG    el que és cada objecte (nom, descripció, efecte, raresa...)
 *   2. MOBLES_OBJ on hi ha prestatges, armaris, mesetes, carros i terra
 *                 (posicions triades contra la planta; vegeu el contracte)
 *   3. les accions: reparteix · agafa · usa · deixa · botTick
 */

'use strict';

/* ===================================================================== */
/* 1. EL CATÀLEG                                                         */
/* ===================================================================== */

/** Ranures de l'inventari: les mateixes que la barra 1-6 del client. */
const RANURES = 6;

/**
 * `efecte` és la clau que fa servir `usa()`; `usos` quantes vegades val un
 * exemplar (tots 1: cada ús gasta un exemplar); `apilable` + `max` diuen
 * quants caben en una mateixa ranura; `llocs` on és natural trobar-lo.
 * `pes` és la probabilitat relativa de sortir (la raresa en dona un valor).
 */
const CATALEG = [
  {
    id: 'farmaciola', nom: 'Farmaciola',
    descripcio: 'Gases, antisèptic i vendes. Et cura 60 punts de vida a l’instant.',
    efecte: 'cura', usos: 1, raresa: 'comuna', apilable: true, max: 3,
    llocs: ['armari', 'carro', 'prestatge'], color: '#e8453c',
  },
  {
    id: 'adrenalina', nom: 'Adrenalina',
    descripcio: 'Una xeringa per al pacient crític (fitxa vermella) que tens davant: el recuperes a l’acte, sense minijoc.',
    efecte: 'estabilitza', usos: 1, raresa: 'poc comuna', apilable: true, max: 2,
    llocs: ['armari', 'carro'], color: '#ff9d2e',
  },
  {
    id: 'sedant', nom: 'Sedant',
    descripcio: 'Adorm el zombi més proper (a menys de 8 m) durant 10 s. El zombi zero només 4 s.',
    efecte: 'adorm', usos: 1, raresa: 'poc comuna', apilable: true, max: 2,
    llocs: ['armari', 'mesita', 'prestatge'], color: '#9b6dff',
  },
  {
    id: 'llanterna', nom: 'Llanterna',
    descripcio: 'Il·lumina davant teu durant 75 s. Els zombis dins de 7 m van a la meitat de velocitat.',
    efecte: 'il·lumina', usos: 1, raresa: 'comuna', apilable: false, max: 1,
    llocs: ['mesita', 'prestatge', 'terra'], color: '#ffe36b',
  },
  {
    id: 'clau', nom: 'Clau de seguretat',
    descripcio: 'Obre l’armari de seguretat tancat més proper (a menys de 3 m): allà hi ha el material bo.',
    efecte: 'obre', usos: 1, raresa: 'poc comuna', apilable: false, max: 1,
    llocs: ['mesita', 'carro'], color: '#c9d1d6',
  },
  {
    id: 'municio', nom: 'Caixa de munició',
    descripcio: 'Antiga caixa de bales. Ja no se’n reparteixen: la pistola té bales infinites.',
    efecte: 'recarrega', usos: 1, raresa: 'comuna', apilable: true, max: 3,
    llocs: ['terra', 'prestatge', 'carro'], color: '#d8b04a',
  },
  {
    id: 'armilla', nom: 'Armilla antibales',
    descripcio: 'Absorbeix el 60 % del dany dels propers 4 cops.',
    efecte: 'protegeix', usos: 1, raresa: 'poc comuna', apilable: false, max: 1,
    llocs: ['prestatge', 'armari'], color: '#4e7ea8',
  },
  {
    id: 'radio', nom: 'Ràdio de guàrdia',
    descripcio: 'Durant 20 s mostra on són tots els zombis i quants en queden i quants ferits falten per entrar.',
    efecte: 'revela', usos: 1, raresa: 'poc comuna', apilable: false, max: 1,
    llocs: ['mesita', 'carro'], color: '#3ddc97',
  },
  {
    id: 'desfibril·lador', nom: 'Desfibril·lador',
    descripcio: 'Reanima al moment un company mort (no cal esperar que reneixi). Un sol ús.',
    efecte: 'reviu', usos: 1, raresa: 'rara', apilable: false, max: 1,
    llocs: ['armari', 'carro'], color: '#ff5a5f',
  },
  {
    id: 'antidot', nom: 'Antídot',
    descripcio: 'Cura la infecció d’un ferit a prop. Davant el zombi zero (a menys de 5 m) li treu 12 punts de vida.',
    efecte: 'desinfecta', usos: 1, raresa: 'rara', apilable: true, max: 2,
    llocs: ['armari', 'prestatge'], color: '#4fd1ff',
  },
];

const PER_ID = Object.fromEntries(CATALEG.map((o) => [o.id, o]));
const PES_RARESA = { comuna: 6, 'poc comuna': 3, rara: 1 };

/* ===================================================================== */
/* 2. ON SÓN ELS MOBLES                                                  */
/* ===================================================================== */

/**
 * Prestatges, armaris, mesetes, carros i punts de terra, triats contra la
 * planta (`eines-3d/planta.json`) amb un script que descarta: portes (2,6 m
 * de pas), llits de la nit (`RESERVA_LLIT`), el mobiliari d'ambient
 * (`mobiliari.js`), la gent i els objectes de `mon.js`. Tots van contra una
 * paret (`gir` = cap on mira la cara, mateix conveni que la resta del joc:
 * 0 = nord) menys el terra. `tancat` = armari de seguretat (cal clau).
 */
const MOBLES_OBJ = [
  { id: 'uci-mesita-1', sala: 'uci', tipus: 'mesita', x: -18.25, z: -31.57, gir: 3.1416 },
  { id: 'uci-armari-2', sala: 'uci', tipus: 'armari', x: -33.55, z: -22.5, gir: -1.5708 },
  { id: 'uci-mesita-3', sala: 'uci', tipus: 'mesita', x: -3.03, z: -22.25, gir: 1.5708 },
  { id: 'uci-prestatge-4', sala: 'uci', tipus: 'prestatge', x: -14.25, z: -21.03, gir: 0 },
  { id: 'uci-carro-5', sala: 'uci', tipus: 'carro', x: -7.6, z: -31.55, gir: 3.1416 },
  { id: 'quirofan-armari-1', sala: 'quirofan', tipus: 'armari', x: 18.1, z: -31.55, gir: 3.1416 },
  { id: 'quirofan-carro-2', sala: 'quirofan', tipus: 'carro', x: 33.55, z: -22.1, gir: 1.5708 },
  { id: 'quirofan-armari-3', sala: 'quirofan', tipus: 'armari', x: 3.06, z: -22.5, gir: -1.5708 },
  { id: 'quirofan-prestatge-4', sala: 'quirofan', tipus: 'prestatge', x: 14.35, z: -21.03, gir: 0 },
  { id: 'quirofan-mesita-5', sala: 'quirofan', tipus: 'mesita', x: 28.85, z: -31.57, gir: 3.1416 },
  { id: 'urgencies-armari-1', sala: 'urgencies', tipus: 'armari', x: -15, z: -14.95, gir: 3.1416 },
  { id: 'urgencies-prestatge-2', sala: 'urgencies', tipus: 'prestatge', x: -32.25, z: -3.03, gir: 0 },
  { id: 'urgencies-carro-3', sala: 'urgencies', tipus: 'carro', x: -4.1, z: -3.06, gir: 0 },
  { id: 'urgencies-mesita-4', sala: 'urgencies', tipus: 'mesita', x: -18.75, z: -3.03, gir: 0 },
  { id: 'urgencies-armari-5', sala: 'urgencies', tipus: 'armari', x: -3.06, z: -13.9, gir: 1.5708 },
  { id: 'magatzem-prestatge-1', sala: 'magatzem', tipus: 'prestatge', x: 18.35, z: -3.03, gir: 0 },
  { id: 'magatzem-prestatge-2', sala: 'magatzem', tipus: 'prestatge', x: 3.03, z: -13.65, gir: -1.5708 },
  { id: 'magatzem-armariSeg-3', sala: 'magatzem', tipus: 'armari', x: 33.55, z: -13.9, gir: 1.5708, tancat: true },
  { id: 'magatzem-prestatge-4', sala: 'magatzem', tipus: 'prestatge', x: 15.35, z: -14.97, gir: 3.1416 },
  { id: 'magatzem-armariSeg-5', sala: 'magatzem', tipus: 'armari', x: 30.1, z: -3.06, gir: 0, tancat: true },
  { id: 'magatzem-prestatge-6', sala: 'magatzem', tipus: 'prestatge', x: 6.85, z: -3.03, gir: 0 },
  { id: 'coordinacio-prestatge-1', sala: 'coordinacio', tipus: 'prestatge', x: -18.25, z: 14.97, gir: 0 },
  { id: 'coordinacio-mesita-2', sala: 'coordinacio', tipus: 'mesita', x: -3.03, z: 3.85, gir: 1.5708 },
  { id: 'coordinacio-armari-3', sala: 'coordinacio', tipus: 'armari', x: -33.55, z: 6.1, gir: -1.5708 },
  { id: 'coordinacio-mesita-4', sala: 'coordinacio', tipus: 'mesita', x: -15.25, z: 3.03, gir: 3.1416 },
  { id: 'infermeria-armari-1', sala: 'infermeria', tipus: 'armari', x: 18.1, z: 3.06, gir: 3.1416 },
  { id: 'infermeria-prestatge-2', sala: 'infermeria', tipus: 'prestatge', x: 3.03, z: 13.35, gir: -1.5708 },
  { id: 'infermeria-mesita-3', sala: 'infermeria', tipus: 'mesita', x: 31.35, z: 14.97, gir: 0 },
  { id: 'infermeria-armari-4', sala: 'infermeria', tipus: 'armari', x: 16.6, z: 14.95, gir: 0 },
  { id: 'infermeria-carro-5', sala: 'infermeria', tipus: 'carro', x: 32.5, z: 3.06, gir: 3.1416 },
  { id: 'entrada-mesita-1', sala: 'entrada', tipus: 'mesita', x: -1.75, z: 33.57, gir: 0 },
  { id: 'entrada-prestatge-2', sala: 'entrada', tipus: 'prestatge', x: 33.57, z: 22.35, gir: 1.5708 },
  { id: 'entrada-mesita-3', sala: 'entrada', tipus: 'mesita', x: -33.57, z: 21.85, gir: -1.5708 },
  { id: 'entrada-armari-4', sala: 'entrada', tipus: 'armari', x: 13.5, z: 21.05, gir: 3.1416 },
  { id: 'entrada-carro-5', sala: 'entrada', tipus: 'carro', x: -14.6, z: 21.05, gir: 3.1416 },
  { id: 'entrada-mesita-6', sala: 'entrada', tipus: 'mesita', x: -23.75, z: 33.57, gir: 0 },
  { id: 'terra-1', sala: 'uci', tipus: 'terra', x: -33, z: -29, gir: 0 },
  { id: 'terra-2', sala: 'entrada', tipus: 'terra', x: 33, z: 32.6, gir: 0 },
  { id: 'terra-3', sala: 'quirofan', tipus: 'terra', x: 30.6, z: -31, gir: 0 },
  { id: 'terra-4', sala: 'entrada', tipus: 'terra', x: -29, z: 32.6, gir: 0 },
  { id: 'terra-5', sala: 'h2', tipus: 'terra', x: 2, z: 1.4, gir: 0 },
  { id: 'terra-6', sala: 'v', tipus: 'terra', x: -1.6, z: -31, gir: 0 },
  { id: 'terra-7', sala: 'h2', tipus: 'terra', x: 33, z: 0.4, gir: 0 },
  { id: 'terra-8', sala: 'entrada', tipus: 'terra', x: 2, z: 32.6, gir: 0 },
  { id: 'terra-9', sala: 'h2', tipus: 'terra', x: -31, z: 1.4, gir: 0 },
  { id: 'terra-10', sala: 'h3', tipus: 'terra', x: -14, z: 16.4, gir: 0 },
  { id: 'terra-11', sala: 'h3', tipus: 'terra', x: 18, z: 16.4, gir: 0 },
  { id: 'terra-12', sala: 'magatzem', tipus: 'terra', x: 17.6, z: -14.4, gir: 0 },
  { id: 'terra-13', sala: 'urgencies', tipus: 'terra', x: -15, z: -11.4, gir: 0 },
  { id: 'terra-14', sala: 'quirofan', tipus: 'terra', x: 14.6, z: -31, gir: 0 },
  { id: 'terra-15', sala: 'uci', tipus: 'terra', x: -17, z: -27, gir: 0 },
  { id: 'terra-16', sala: 'h3', tipus: 'terra', x: -33, z: 17.4, gir: 0 },
  { id: 'terra-17', sala: 'v', tipus: 'terra', x: 1.4, z: 17, gir: 0 },
  { id: 'terra-18', sala: 'entrada', tipus: 'terra', x: 17, z: 31.6, gir: 0 },
  { id: 'terra-19', sala: 'h3', tipus: 'terra', x: 33, z: 17.4, gir: 0 },
  { id: 'terra-20', sala: 'v', tipus: 'terra', x: -0.6, z: -16, gir: 0 },
  { id: 'terra-21', sala: 'entrada', tipus: 'terra', x: -14, z: 32.6, gir: 0 },
  { id: 'terra-22', sala: 'h2', tipus: 'terra', x: 17, z: 1.4, gir: 0 },
];

/**
 * Les baldes de cada tipus de moble: alçada de la superfície (m) i
 * desplaçaments laterals (m) dels objectes que hi caben.
 */
const BALDES = {
  prestatge: { y: [0.38, 0.85, 1.32, 1.79], dx: [-0.5, 0, 0.5] },
  armari: { y: [0.45, 0.95, 1.45], dx: [-0.25, 0.25] },
  mesita: { y: [0.74], dx: [-0.12, 0.12] },
  carro: { y: [0.92], dx: [-0.2, 0.2] },
  terra: { y: [0], dx: [0] },
};

/** Mides de la caixa de cada moble: [ample, fons] (per a col·lisions). */
const MIDES = {
  prestatge: [1.5, 0.5],
  armari: [1.0, 0.55],
  mesita: [0.5, 0.5],
  carro: [0.8, 0.55],
};

/** Tots els llocs on pot descansar un objecte, calculats un sol cop. */
function calculaRanures() {
  const r = [];
  for (const m of MOBLES_OBJ) {
    const b = BALDES[m.tipus];
    const cx = Math.cos(m.gir);
    const sz = -Math.sin(m.gir);
    for (let i = 0; i < b.y.length; i++) {
      for (let j = 0; j < b.dx.length; j++) {
        r.push({
          moble: m.id, sala: m.sala, kind: m.tipus, tancat: !!m.tancat,
          x: +(m.x + cx * b.dx[j]).toFixed(2),
          y: b.y[i],
          z: +(m.z + sz * b.dx[j]).toFixed(2),
        });
      }
    }
  }
  return r;
}
const RANURES_MON = calculaRanures();
const MOBLE_PER_ID = Object.fromEntries(MOBLES_OBJ.map((m) => [m.id, m]));

/* ===================================================================== */
/* 3. L'ESTAT                                                            */
/* ===================================================================== */

/** Daus repetibles (mulberry32) a partir d'una llavor i el número de nit. */
function daus(llavor, nit) {
  let a = ((Number(llavor) || 1) * 2654435761 + nit * 40503 + 12345) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nitDe(p) {
  const n = Number(p.nit ?? p.ronda ?? 1);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** Quants objectes hi ha repartits per terra cada nit. */
const QUANTITAT = [12, 20, 25, 30];
/**
 * Caixes de munició: ja no se'n reparteixen (23/10: la pistola té bales infinites). Es manté la
 * constant per compatibilitat; en lloc seu, objectes útils GARANTITS cada nit (EXTRES_UTILS).
 */
const CAIXES_MUNICIO = [0, 0, 0, 0];
/** Objectes útils garantits en lloc de les caixes de munició (la nit 1, cap). */
const EXTRES_UTILS = [
  [],
  ['farmaciola', 'sedant', 'farmaciola'],
  ['farmaciola', 'sedant', 'armilla', 'farmaciola'],
  ['farmaciola', 'sedant', 'adrenalina', 'armilla', 'farmaciola', 'sedant'],
];

function estat(p) {
  if (!p.obj) {
    p.obj = {
      nit: 0, seq: 0, items: [], oberts: [], inv: {}, ef: {}, bots: {},
      llavor: p.llavor ?? 1,
    };
  }
  return p.obj;
}

/**
 * Reparteix els objectes d'una nit. DETERMINISTA: la mateixa llavor i la
 * mateixa nit donen exactament el mateix repartiment.
 *
 *   · Nit n: QUANTITAT[n-1] objectes, escollits per pes de raresa.
 *   · Nits 2+: els armaris de seguretat s'omplen de material bo i en
 *     algun lloc obert hi ha una clau.
 *   · Nit 4: antídot i munició GARANTITS (2 antídots i 4 caixes de
 *     munició, tot a llocs oberts i en sales diferents).
 */
function reparteix(p, nit = nitDe(p)) {
  const o = estat(p);
  const rng = daus(o.llavor, nit);
  o.nit = nit;
  o.items = [];
  o.oberts = [];
  o.ef = {};

  const usades = new Set();
  const perSala = {};
  const colocats = {};
  const seguretat = nit >= 2;

  // APERTURA PROGRESSIVA: només hi ha objectes a les sales obertes aquesta nit.
  const obertes = require('./nit').obertesNit(nit);
  const RANURES_OB = RANURES_MON.filter((r) => obertes.includes(r.sala));
  const trobaRanura = (tipus, { tancat = false, salaEvitada = null } = {}) => {
    const def = PER_ID[tipus];
    let bons = RANURES_OB.filter(
      (r) => !usades.has(`${r.moble}|${r.x}|${r.y}|${r.z}`) && r.tancat === tancat && (!r.tancat || seguretat)
        && def.llocs.includes(r.kind),
    );
    if (!bons.length) {
      bons = RANURES_OB.filter((r) => !usades.has(`${r.moble}|${r.x}|${r.y}|${r.z}`) && r.tancat === tancat);
    }
    if (!bons.length) return null;
    // Reparteix per sales: tria entre les menys plenes.
    const menys = Math.min(...bons.map((r) => (perSala[r.sala] || 0) + (r.sala === salaEvitada ? 3 : 0)));
    const candidats = bons.filter((r) => (perSala[r.sala] || 0) + (r.sala === salaEvitada ? 3 : 0) <= menys + 1);
    return candidats[Math.floor(rng() * candidats.length)];
  };

  const posa = (tipus, ranura) => {
    if (!ranura) return false;
    usades.add(`${ranura.moble}|${ranura.x}|${ranura.y}|${ranura.z}`);
    perSala[ranura.sala] = (perSala[ranura.sala] || 0) + 1;
    colocats[tipus] = (colocats[tipus] || 0) + 1;
    o.items.push({
      id: `o${nit}-${++o.seq}`, tipus, x: ranura.x, y: ranura.y, z: ranura.z,
      moble: ranura.moble, sala: ranura.sala, tancat: ranura.tancat || undefined,
    });
    return true;
  };

  // Garantits primer, perquè no els prengui cap altre.
  if (nit >= 4) {
    const salesAntidot = [];
    for (let i = 0; i < 2; i++) {
      const r = trobaRanura('antidot', { salaEvitada: salesAntidot[0] });
      if (r) salesAntidot.push(r.sala);
      posa('antidot', r);
    }
  }
  {
    // Des de la 2a nit, material útil garantit (farmacioles, sedants, armilles…) a sales diferents.
    const salesM = [];
    const extres = EXTRES_UTILS[Math.min(nit, 4) - 1] || [];
    for (let i = 0; i < extres.length; i++) {
      const r = trobaRanura(extres[i], { salaEvitada: salesM[i % 3] });
      if (r) salesM.push(r.sala);
      posa(extres[i], r);
    }
  }
  if (seguretat) {
    posa('clau', trobaRanura('clau'));
    // Material bo dins dels armaris de seguretat.
    const bo = ['desfibril·lador', 'antidot', 'sedant', 'adrenalina', 'armilla'];
    const seguretats = RANURES_OB.filter((r) => r.tancat).length;
    for (let i = 0; i < Math.min(3 + (nit >= 3 ? 1 : 0), seguretats); i++) {
      const t = bo[Math.floor(rng() * bo.length)];
      if (colocats[t] && (t === 'desfibril·lador' || t === 'antidot')) continue;
      posa(t, trobaRanura(t, { tancat: true }));
    }
  }

  // Límit d'exemplars per nit dels que no han de sobrar.
  const topall = { 'desfibril·lador': 1, radio: 1, clau: 1, antidot: nit >= 4 ? 2 : 1, armilla: 2, adrenalina: 3, municio: 0, llanterna: 2, farmaciola: nit >= 2 ? 6 : 4 };
  const total = QUANTITAT[Math.min(nit, QUANTITAT.length) - 1] || QUANTITAT[QUANTITAT.length - 1];
  let intents = 0;
  while (o.items.length < total && intents++ < 400) {
    const pesos = CATALEG.map((c) => (topall[c.id] != null && (colocats[c.id] || 0) >= topall[c.id]
      ? 0 : PES_RARESA[c.raresa]));
    const suma = pesos.reduce((s, x) => s + x, 0);
    let t = rng() * suma;
    let escollit = CATALEG[0];
    for (let i = 0; i < CATALEG.length; i++) {
      t -= pesos[i];
      if (t <= 0) { escollit = CATALEG[i]; break; }
    }
    posa(escollit.id, trobaRanura(escollit.id));
  }
  return o;
}

/** Perquè qui el cridi no hagi de saber si ja s'ha repartit aquesta nit. */
function assegura(p) {
  const o = estat(p);
  const nit = nitDe(p);
  if (o.nit !== nit) reparteix(p, nit);
  return o;
}

/* ===================================================================== */
/* 4. EL QUE ES VEU                                                      */
/* ===================================================================== */

function inventariDe(p, rol) {
  const o = estat(p);
  if (!o.inv[rol]) o.inv[rol] = [];
  return o.inv[rol];
}

function efectesDe(p, rol) {
  const o = estat(p);
  if (!o.ef[rol]) o.ef[rol] = {};
  return o.ef[rol];
}

/**
 * El que s'afegeix a `vista()`: `objectes` (els que hi ha per terra o a les
 * baldes; els d'un armari tancat hi surten amb `tancat:true` perquè el
 * client dibuixi el candau però no es poden agafar) i `inventari`.
 * `efectes` diu què tens actiu (llanterna, armilla...) i fins quan.
 */
function vista(p, rol, t = 0) {
  const o = assegura(p);
  autoRecull(p, rol);
  const ef = efectesDe(p, rol);
  const efectes = {};
  if (ef.llanterna_fins > t) efectes.llanterna = Math.ceil(ef.llanterna_fins - t);
  if (ef.armilla > 0) efectes.armilla = ef.armilla;
  if (ef.radio_fins > t) efectes.radio = Math.ceil(ef.radio_fins - t);
  const res = {
    objectes: o.items.map((i) => ({
      id: i.id, tipus: i.tipus, x: i.x, y: i.y, z: i.z,
      ...(i.de && Date.now() - i.quan_llanca < 1500 ? { de: i.de } : {}),
      ...(esTancat(o, i) ? { tancat: true } : {}),
    })),
    inventari: inventariDe(p, rol).map((s) => ({ tipus: s.tipus, n: s.n })),
    efectes,
    oberts: [...o.oberts],
  };
  if (efectes.radio) {
    const zs = (p.zombis || []).filter((z) => z && z.estat !== 'mort');
    res.radar = {
      zombis: zs.map((z) => ({ x: z.x, z: z.z, boss: !!z.boss })),
      ferits_per_entrar: (p.ferits || []).filter((f) => !f.curat_per && !f.mort && (f.ronda == null || f.ronda === p.ronda)).length,
    };
  }
  return res;
}

function esTancat(o, i) {
  return !!i.tancat && !o.oberts.includes(i.moble);
}

/* ===================================================================== */
/* 5. AGAFAR I DEIXAR                                                    */
/* ===================================================================== */

const ABAST_AGAFAR = 2.8;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Afegeix un exemplar a l'inventari. Torna false si no hi cap. */
function afegeix(inv, tipus) {
  const def = PER_ID[tipus];
  if (def.apilable) {
    const s = inv.find((x) => x.tipus === tipus && x.n < def.max);
    if (s) { s.n++; return true; }
  }
  if (inv.length >= RANURES) return false;
  inv.push({ tipus, n: 1 });
  return true;
}

function treu(inv, tipus) {
  const i = inv.findIndex((x) => x.tipus === tipus);
  if (i < 0) return false;
  inv[i].n--;
  if (inv[i].n <= 0) inv.splice(i, 1);
  return true;
}

/**
 * Un lloc on deixar una cosa que es pugui tornar a agafar: a menys de 1,2 m de
 * `pos`, sense cap paret pel mig, dins l'hospital i fora de prestatges i armaris.
 * Si no n'hi ha cap, als peus.
 */
function llocLliure(pos, k = 0, exacte = false) {
  const P = require('./planta');
  const enCos = (x, z) => MOBLES_OBJ.some((m) => {
    if (m.tipus === 'terra') return false;
    const [w, d] = MIDES[m.tipus];
    const costat = Math.abs(Math.sin(m.gir)) > 0.5;
    return Math.abs(x - m.x) < (costat ? d : w) / 2 + 0.2 && Math.abs(z - m.z) < (costat ? w : d) / 2 + 0.2;
  });
  const dins = (x, z) => !enCos(x, z);
  if (exacte && !enCos(pos.x, pos.z)) return { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2) };
  for (const r of [0.7, 1.1]) {
    for (let i = 0; i < 12; i++) {
      const a = (k * 1.3) + (i * Math.PI) / 6;
      const c = { x: +(pos.x + Math.cos(a) * r).toFixed(2), z: +(pos.z + Math.sin(a) * r).toFixed(2) };
      if (Math.abs(c.x) > 33.5 || c.z < -31.5 || c.z > 33.5) continue;
      if (dins(c.x, c.z) && P.veu(pos, c)) return c;
    }
  }
  return { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2) };
}

/** Hi ha una paret entre el jugador i l'objecte? (només es toca el que es veu) */
function tapat(pos, it) {
  return !require('./planta').veu(pos, it);
}

/** Només es toca res a la nit i estant viu. */
function nomesVius(p, rol) {
  if (p.fase && p.fase !== 'nit') return { error: 'ara no toca' };
  const j = p.jugs && p.jugs[rol];
  if (p.jugs && !j) return { error: 'aquest càrrec no existeix' };
  if (j && !j.viu) return { error: 'ets mort' };
  return null;
}

/** Agafar un objecte (E). `pos` és on és el jugador segons el servidor. */
function agafa(p, rol, id, pos = null, canvia = null) {
  const prou = nomesVius(p, rol);
  if (prou) return prou;
  const o = assegura(p);
  const it = o.items.find((i) => i.id === id);
  if (!it) return { error: 'aquest objecte ja no hi és' };
  if (esTancat(o, it)) return { error: 'és dins un armari tancat: cal una clau' };
  if (pos && dist(pos, it) > ABAST_AGAFAR) return { error: 'ets massa lluny' };
  if (pos && tapat(pos, it)) return { error: 'hi ha una paret pel mig' };
  const inv = inventariDe(p, rol);
  let ok = afegeix(inv, it.tipus);
  if (!ok && canvia && canvia !== it.tipus && inv.some((s) => s.tipus === canvia)) {
    // Mans plenes: es canvia pel que portava a la mà (cau als peus).
    const c = llocLliure(pos || { x: it.x, z: it.z });
    treu(inv, canvia);
    o.items.push({ id: `d${++o.seq}`, tipus: canvia, x: c.x, y: 0, z: c.z, moble: null, sala: null });
    ok = afegeix(inv, it.tipus);
  }
  if (!ok) return { error: 'mans plenes: prem E un altre cop per canviar-ho' };
  o.items.splice(o.items.indexOf(it), 1);
  return { ok: true, tipus: it.tipus, nom: PER_ID[it.tipus].nom, inventari: inv.map((s) => ({ ...s })) };
}

/** Deixar un exemplar de `tipus` a terra, als peus. */
function deixa(p, rol, tipus, pos = null) {
  const prou = nomesVius(p, rol);
  if (prou) return prou;
  const o = assegura(p);
  if (!PER_ID[tipus]) return { error: 'aquest objecte no existeix' };
  const inv = inventariDe(p, rol);
  if (!treu(inv, tipus)) return { error: 'no el portes' };
  const c = pos ? llocLliure(pos, o.seq) : { x: 0, z: 0 };
  const it = { id: `d${++o.seq}`, tipus, x: c.x, y: 0, z: c.z, moble: null, sala: null };
  o.items.push(it);
  return { ok: true, id: it.id, tipus, inventari: inv.map((s) => ({ ...s })) };
}

/** Un mort deixa caure tot el que portava (cridat per qui gestiona la mort). */
function moriu(p, rol, pos) {
  const o = assegura(p);
  const inv = inventariDe(p, rol);
  let k = 0;
  for (const s of inv.splice(0)) {
    for (let i = 0; i < s.n; i++, k++) {
      const c = llocLliure(pos, k);
      o.items.push({ id: `d${++o.seq}`, tipus: s.tipus, y: 0, moble: null, sala: null, x: c.x, z: c.z });
    }
  }
  o.ef[rol] = {};
}

/* ===================================================================== */
/* 5b. LLANÇAR I PASSAR                                                  */
/* ===================================================================== */

const MS_SENSE_RECOLLIR = 2000; // qui llança no recull el que acaba de llançar
const RADI_AUTO = 1.0; // un company que hi passa a prop ho recull sol

/**
 * Llançar l'objecte de la mà en la direcció (dx, dz) amb `fuerza` 0..1: cau
 * entre 2 i 9 m, mai a través d'una paret (la planta del servidor) ni dins
 * d'un prestatge. Si hi ha un company viu just al davant (a ≤ 9 m i vist, ±14°),
 * se li ENTREGA directament; si no té lloc, cau als seus peus. Res es trenca:
 * una farmaciola o una adrenalina llançades es poden tornar a agafar igual.
 */
function llanca(p, rol, tipus, { dx, dz, fuerza = 0.6 } = {}, pos = null, quan = Date.now()) {
  const prou = nomesVius(p, rol);
  if (prou) return prou;
  const P = require('./planta');
  const o = assegura(p);
  if (!PER_ID[tipus]) return { error: 'aquest objecte no existeix' };
  const inv = inventariDe(p, rol);
  if (!inv.some((s) => s.tipus === tipus)) return { error: 'no el portes' };
  const m = Math.hypot(dx, dz);
  if (!(m > 0) || !pos) return { error: 'no sé cap on' };
  const ux = dx / m;
  const uz = dz / m;

  // Un company al davant: s'hi entrega.
  let rep = null;
  let millor = 0.97;
  for (const r of Object.keys(p.jugs || {})) {
    const j = p.jugs[r];
    const q = p.pos && p.pos[r];
    if (r === rol || !j || !j.viu || !q) continue;
    const d = dist(pos, q);
    if (d < 0.4 || d > 9) continue;
    const cos = ((q.x - pos.x) * ux + (q.z - pos.z) * uz) / d;
    if (cos >= millor && P.veu(pos, q)) { millor = cos; rep = r; }
  }
  treu(inv, tipus);
  if (rep) {
    if (afegeix(inventariDe(p, rep), tipus)) {
      return { ok: true, tipus, entregat: rep, text: `Has passat ${PER_ID[tipus].nom.toLowerCase()}.`, inventari: inv.map((s) => ({ ...s })) };
    }
  }
  const origen = rep ? p.pos[rep] : null;
  let x; let z;
  if (origen) {
    const c = llocLliure(origen, o.seq);
    x = c.x; z = c.z;
  } else {
    const f = Math.max(0, Math.min(1, Number(fuerza) || 0));
    const abast = 2 + 7 * f;
    const lliure = P.llargLliure(pos, ux, uz, abast + 0.5);
    const d = Math.max(0.3, Math.min(abast, lliure - 0.5));
    let c = llocLliure({ x: pos.x + ux * d, z: pos.z + uz * d }, o.seq, true);
    if (!P.veu(pos, c)) c = llocLliure(pos, o.seq);
    x = c.x; z = c.z;
  }
  const it = {
    id: `d${++o.seq}`, tipus, x, y: 0, z, moble: null, sala: null,
    llancat: true, per: rol, de: [+pos.x.toFixed(2), +pos.z.toFixed(2)], quan_llanca: quan,
  };
  o.items.push(it);
  return { ok: true, id: it.id, tipus, x, z, inventari: inv.map((s) => ({ ...s })) };
}

/** Un llançat que cau a menys d'1 m d'un company viu (que no l'ha llançat fa poc) se l'enduu. */
function autoRecull(p, rol, quan = Date.now()) {
  const o = p.obj;
  if (!o || !o.items.some((i) => i.llancat)) return;
  const j = p.jugs && p.jugs[rol];
  const q = p.pos && p.pos[rol];
  if (!j || !j.viu || !q || p.fase !== 'nit') return;
  const P = require('./planta');
  const inv = inventariDe(p, rol);
  for (const it of [...o.items]) {
    if (!it.llancat || dist(q, it) > RADI_AUTO) continue;
    if (it.per === rol && quan - it.quan_llanca < MS_SENSE_RECOLLIR) continue;
    if (!P.veu(q, it) || !afegeix(inv, it.tipus)) continue;
    o.items.splice(o.items.indexOf(it), 1);
  }
}

/* ===================================================================== */
/* 6. USAR                                                               */
/* ===================================================================== */

/**
 * L'adaptador: l'únic lloc que sap on guarda la partida les coses que els
 * objectes toquen. Si les regles de la nit canvien l'estructura, aquí.
 * Tot es pot substituir passant `ctx` a `usa()`.
 */
function adaptador(p, rol, ctx = {}) {
  const nit = require('./nit');
  const jug = (r) => (ctx.jugador ? ctx.jugador(r) : (p.jugs && p.jugs[r]) || null);
  return {
    jugador: jug,
    zombis: () => (ctx.zombis ? ctx.zombis() : (p.zombis || [])).filter((z) => z && z.estat !== 'mort'),
    ferits: () => (ctx.ferits ? ctx.ferits() : (p.ferits || []).filter((f) => f.nit == null || f.nit === p.nit)),
    rols: () => (ctx.rols ? ctx.rols() : Object.keys(p.jugs || {})),
    curaFerit: ctx.curaFerit || ((id, pos, quan) => nit.cura(p, rol, id, pos, quan)),
    // Mateixa recepta que la Reanimació d'infermeria (nit.habilitat): torna
    // al lloc on va caure, amb mitja vida.
    reviu: ctx.reviu || ((r, quan) => {
      const j = jug(r);
      if (!j || j.viu) return false;
      j.viu = true;
      j.vida = Math.round(j.vidaMax / 2);
      j.morT = null;
      j.reneixT = null;
      if (j.nitStats) { j.nitStats.mort_per = null; j.nitStats.reapariciones++; }
      const lloc = j.cos || { x: 0, z: 26 };
      j.spawn = { x: lloc.x, z: lloc.z };
      j.spawnId++;
      if (p.pos) p.pos[r] = { x: lloc.x, z: lloc.z, quan };
      j.cos = null;
      return true;
    }),
  };
}

function mesAprop(llista, pos, maxim) {
  let millor = null;
  let md = maxim;
  for (const e of llista) {
    const d = dist(pos, e);
    if (d <= md) { md = d; millor = e; }
  }
  return millor;
}

const HANDLERS = {
  cura(c) {
    const j = c.A.jugador(c.rol);
    if (!j) return { error: 'no pots ara' };
    const max = j.vidaMax || 100;
    if (j.vida >= max) return { error: 'ja estàs bé' };
    j.vida = Math.min(max, j.vida + 60);
    return { text: `Has recuperat vida (${j.vida}/${max}).` };
  },

  estabilitza(c) {
    const fs = c.A.ferits().filter((f) => !f.curat_per && !f.mort && f.real === 'roig'
      && (c.id ? f.id === c.id : true));
    const f = mesAprop(fs, c.pos, 4.5);
    if (!f) return { error: 'no hi ha cap pacient crític a l’abast' };
    const r = c.A.curaFerit(f.id, c.pos, c.quan);
    if (r && r.error) return r;
    return { text: `${f.nom || 'El pacient'} s’ha estabilitzat a l’acte.`, ferit: f.id };
  },

  adorm(c) {
    const zs = c.A.zombis();
    const z = c.id ? zs.find((q) => q.id === c.id) : mesAprop(zs, c.pos, 8);
    if (!z || dist(c.pos, z) > 8) return { error: 'cap zombi a l’abast' };
    z.atordit = Math.max(z.atordit || 0, z.boss ? 4 : 10);
    return { text: z.boss ? 'El zombi zero tomba… però només un moment.' : 'El zombi es queda adormit 10 s.', zombi: z.id };
  },

  'il·lumina'(c) {
    const ef = efectesDe(c.p, c.rol);
    ef.llanterna_fins = c.t + 75;
    return { text: 'Llanterna encesa (75 s).' };
  },


  obre(c) {
    const tancats = MOBLES_OBJ.filter((m) => m.tancat && !c.o.oberts.includes(m.id));
    const m = mesAprop(tancats.filter((q) => !tapat(c.pos, q)), c.pos, 3.2);
    if (!m) return { error: 'no hi ha cap armari tancat a prop' };
    c.o.oberts.push(m.id);
    return { text: 'Armari obert: ja pots agafar el que hi ha dins.', moble: m.id };
  },

  recarrega(c) {
    const j = c.A.jugador(c.rol);
    if (!j || !j.pistola) return { error: 'no portes pistola' };
    return { error: 'la pistola té bales infinites: no cal recarregar' };
  },

  protegeix(c) {
    const ef = efectesDe(c.p, c.rol);
    if (ef.armilla > 0) return { error: 'ja portes una armilla' };
    ef.armilla = 4;
    return { text: 'Armilla posada: absorbeix els propers 4 cops.' };
  },


  revela(c) {
    efectesDe(c.p, c.rol).radio_fins = c.t + 20;
    return { text: 'Ràdio connectada: 20 s de visió de zombis.' };
  },

  reviu(c) {
    const morts = c.A.rols().filter((r) => {
      const j = c.A.jugador(r);
      return r !== c.rol && j && j.viu === false;
    });
    const r = c.objectiu && c.objectiu.rol && morts.includes(c.objectiu.rol) ? c.objectiu.rol : morts[0];
    if (!r) return { error: 'no hi ha cap company mort' };
    if (!c.A.reviu(r, c.quan)) return { error: 'no s’ha pogut reanimar' };
    return { text: `Has reanimat ${r}.`, rol: r };
  },

  desinfecta(c) {
    const infectats = c.A.ferits().filter((f) => f.infectat && !f.curat_per && !f.mort);
    const f = mesAprop(infectats, c.pos, 4.5);
    if (f) {
      f.infectat = false;
      return { text: `${f.nom || 'El pacient'} ja no està infectat.`, ferit: f.id };
    }
    // Sense infectats (la nit 4 no n'hi ha): la dosi és contra el zombi zero.
    const boss = c.A.zombis().find((z) => z.boss && dist(c.pos, z) <= 5);
    if (boss) {
      boss.vida = Math.max(1, boss.vida - 12);
      return { text: 'L’antídot el fa tremolar: el zombi zero perd força.', zombi: boss.id };
    }
    // Sense zombi zero a prop: desinfecta la sala on ets (server/infeccio.js).
    const sala = require('./infeccio').desinfectaSala(c.p, c.pos, c.t);
    if (sala) return { text: 'L’antídot neteja la sala: la infecció retrocedeix.', sala: sala.sala, nivell: sala.nivell };
    return { error: 'ningú a prop està infectat' };
  },

};

/**
 * Usar un objecte. `objectiu` opcional: {id} (zombi o ferit), {x,z} (on
 * llençar/plantar) o {rol} (a qui reanimar). `pos` és on ets segons el
 * servidor. Gasta un exemplar només si l'efecte s'ha aplicat de debò.
 */
function usa(p, rol, tipus, objectiu = null, ctx = {}) {
  const nitM = require('./nit');
  const prou = nomesVius(p, rol);
  if (prou) return prou;
  const o = assegura(p);
  const def = PER_ID[tipus];
  if (!def) return { error: 'aquest objecte no existeix' };
  const inv = inventariDe(p, rol);
  if (!inv.some((s) => s.tipus === tipus)) return { error: 'no el portes' };
  const quan = ctx.quan ?? Date.now();
  const t = ctx.t ?? nitM.tf(p, quan);
  const A = adaptador(p, rol, ctx);
  const j = A.jugador(rol);
  if (j && j.viu === false) return { error: 'ets mort' };
  const pos = ctx.pos || (p.pos && p.pos[rol]) || { x: 0, z: 0 };
  const h = HANDLERS[def.efecte];
  const r = h({ p, o, rol, A, pos, quan, t, objectiu, id: objectiu && objectiu.id });
  if (r.error) return r;
  treu(inv, tipus);
  if (j && j.nitStats) j.nitStats.objectesUsats++;
  require('./objectius').registraUs(p, rol, tipus, def.efecte, r); // objectius privats
  return { ok: true, tipus, efecte: def.efecte, inventari: inv.map((s) => ({ ...s })), ...r };
}

/* ===================================================================== */
/* 7. GANXOS PER A LES REGLES (dany, zombis)                             */
/* ===================================================================== */

/** Redueix un dany segons l'armilla (4 cops, −60 %). Torna el dany a fer. */
function reduceixDany(p, rol, dany) {
  const ef = efectesDe(p, rol);
  if (ef.armilla > 0) {
    ef.armilla--;
    return Math.max(1, Math.round(dany * 0.4));
  }
  return dany;
}

/**
 * Multiplicador de velocitat d'un zombi per culpa de les llanternes
 * enceses a menys de 7 m (1 = normal). `t` = segons de la nit.
 */
function factorZombi(p, z, t) {
  const o = estat(p);
  for (const rol of Object.keys(o.ef)) {
    const ef = o.ef[rol];
    const pos = p.pos && p.pos[rol];
    if (ef.llanterna_fins > t && pos && p.jugs[rol] && p.jugs[rol].viu && dist(pos, z) <= 7) return 0.5;
  }
  return 1;
}

/* ===================================================================== */
/* 8. ELS BOTS                                                           */
/* ===================================================================== */

/**
 * Un bot demana i passa: qui té una farmaciola de més i un company a prop (vist) va
 * baix de vida, li la passa; igual amb la munició si va armat i amb menys de
 * 3 bales. La LOGÍSTICA passa les bales sense guardar-se'n cap.
 */
function passaAlCompany(p, rol, pos, inv, A, j, b, t, quan, res) {
  const P = require('./planta');
  const n = (tp) => (inv.find((s) => s.tipus === tp) || { n: 0 }).n;
  for (const r of A.rols()) {
    const k = A.jugador(r);
    const q = p.pos && p.pos[r];
    if (r === rol || !k || !k.viu || !q) continue;
    const d = dist(pos, q);
    if (d > 7 || !P.veu(pos, q)) continue;
    let tipus = null;
    if (k.vida < (k.vidaMax || 100) * 0.45 && !inventariDe(p, r).some((s) => s.tipus === 'farmaciola')
      && n('farmaciola') >= 1 && (n('farmaciola') >= 2 || (j && j.vida >= (j.vidaMax || 100) * 0.7))) tipus = 'farmaciola';
    else if (k.pistola && (k.pistola.municio || 0) < 3 && n('municio') >= 1
      && (rol === 'logistica' || n('municio') >= 2 || !(j && j.pistola))) tipus = 'municio';
    if (!tipus) continue;
    // Objectiu privat de la LOGÍSTICA (server/objectius.js): es guarda un sobrant, tret que el company estigui al límit.
    if (rol === 'logistica' && n(tipus) <= 1
      && !(tipus === 'farmaciola' ? k.vida < (k.vidaMax || 100) * 0.25 : (k.pistola?.municio || 0) === 0)) continue;
    const r2 = llanca(p, rol, tipus, { dx: q.x - pos.x, dz: q.z - pos.z, fuerza: Math.min(1, (d - 2) / 7 + 0.2) }, pos, quan);
    if (r2.ok) { res.fet.push(`passa ${tipus} a ${r}`); b.prox = t + 4; return true; }
  }
  return false;
}

/**
 * Regla simple per a un company de la màquina (sense cap model): recull el
 * que té a menys de 1,9 m (o a 4 m si va lliure), i fa servir el que toca
 * quan toca. Torna `{vers}` si val la pena desviar-se cap a un objecte.
 *
 *   · vida < 45 %  → farmaciola
 *   · zombi a < 5 m → sedant
 *   · zombi a < 9 m → llanterna i armilla
 *   · pistola amb < 3 bales → munició
 *   · company mort → desfibril·lador
 */
function botTick(p, rol, pos, ctx = {}) {
  const nitM = require('./nit');
  const o = assegura(p);
  const quan = ctx.quan ?? Date.now();
  const t = ctx.t ?? nitM.tf(p, quan);
  const inv = inventariDe(p, rol);
  const A = adaptador(p, rol, ctx);
  const j = A.jugador(rol);
  const res = { fet: [], vers: null };
  if (j && j.viu === false) return res;
  const bot = o.bots;
  const b = (bot[rol] = bot[rol] || { prox: 0 });

  // Recollir (sense desviar-se gaire).
  const lliures = o.items.filter((i) => !esTancat(o, i));
  const aprop = mesAprop(lliures, pos, 1.9);
  if (aprop && inv.length < RANURES) {
    if (agafa(p, rol, aprop.id, pos).ok) res.fet.push(`agafa ${aprop.tipus}`);
  } else if (inv.length < RANURES - 1 && !ctx.ocupat) {
    const desitjats = ['farmaciola', 'municio', 'sedant', 'armilla', 'llanterna'];
    if (rol === 'comunicacio') desitjats.push('radio'); // objectiu privat: usar la ràdio
    const cobejat = mesAprop(lliures.filter((i) => desitjats.includes(i.tipus)), pos, 5);
    if (cobejat) res.vers = { x: cobejat.x, z: cobejat.z };
  }

  if (t < b.prox) return res;
  if (passaAlCompany(p, rol, pos, inv, A, j, b, t, quan, res)) return res;
  const te = (t) => inv.some((s) => s.tipus === t);
  const zs = A.zombis();
  const zProp = mesAprop(zs, pos, 9);
  const dZ = zProp ? dist(pos, zProp) : 99;
  const prova = (tp, obj) => {
    if (!te(tp)) return false;
    const r = usa(p, rol, tp, obj, { ...ctx, pos, quan, t });
    if (r.ok) { res.fet.push(`usa ${tp}`); b.prox = t + 3.5; return true; }
    return false;
  };
  if (j && j.vida != null && j.vida < (j.vidaMax || 100) * 0.45 && prova('farmaciola')) return res;
  if (dZ < 5 && prova('sedant')) return res;
  if (dZ < 9 && (prova('llanterna') || prova('armilla'))) return res;
  if (rol === 'comunicacio' && dZ < 18 && prova('radio')) return res;
  if (j && j.pistola && (j.pistola.municio || 0) < 3 && prova('municio')) return res;
  if (prova('adrenalina')) return res;
  if (prova('desfibril·lador')) return res;
  b.prox = t + 1.5;
  return res;
}

/* ===================================================================== */

/** Només el que ha de veure el client (catàleg + mobles): GET /api/objectes. */
function cataleg() {
  return {
    ranures: RANURES,
    objectes: CATALEG.map(({ llocs, ...resta }) => resta),
    mobles: MOBLES_OBJ,
    baldes: BALDES,
    mides: MIDES,
  };
}

/** Un pas per a tots els bots (cridat pel batec de la sala). */
function botsPas(p, caps, quan = Date.now()) {
  if (p.fase !== 'nit') return;
  for (const cap of caps) {
    const pos = p.pos && p.pos[cap.rol];
    if (!pos) continue;
    const r = botTick(p, cap.rol, pos, { quan, ocupat: !!(cap.fent && cap.fent.que && cap.fent.que !== 'passar') });
    void r;
  }
}

module.exports = {
  RANURES, CATALEG, PER_ID, MOBLES_OBJ, BALDES, MIDES, RANURES_MON, QUANTITAT, ABAST_AGAFAR,
  estat, assegura, reparteix, vista, agafa, deixa, usa, moriu, llanca, autoRecull, CAIXES_MUNICIO, EXTRES_UTILS,
  reduceixDany, factorZombi, botTick, botsPas, cataleg, inventariDe, efectesDe, nitDe,
};
