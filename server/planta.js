/**
 * La planta de l'hospital per a la IA: zones caminables, graf de portes,
 * camins i línia de visió. Compartit pels companys (bots) i els zombis.
 */

'use strict';

const planta = require('../eines-3d/planta.json');

/* =========================================================== la planta */

/**
 * Les sales, amb els límits de debò (el mateix que `SALES` de `public/mon.js`).
 *
 * Amb els límits i no «a prop d'algun llit»: com que les caixes es
 * trepitjaven, tothom sortia a COORDINACIÓ a la foto del mapa i la prova de
 * la reunió era inservible.
 */
const LIMITS = {
  uci: [-34, -2.6, -32, -20.6],
  quirofan: [2.6, 34, -32, -20.6],
  urgencies: [-34, -2.6, -15.4, -2.6],
  magatzem: [2.6, 34, -15.4, -2.6],
  coordinacio: [-34, -2.6, 2.6, 15.4],
  infermeria: [2.6, 34, 2.6, 15.4],
  entrada: [-34, 34, 20.6, 34],
};

/**
 * Els passadissos (`PASSADISSOS` de `mon.js`).
 *
 * El principal s'acaba a la paret nord de l'entrada i no a la façana: a
 * `mon.js` arriba fins a 34, però de 20,6 en avall allò ja és la sala
 * d'espera, i qui hi caminés «pel passadís» travessaria la paret.
 */
const PASSADISSOS = {
  h1: [-34, 34, -20.6, -15.4],
  h2: [-34, 34, -2.6, 2.6],
  h3: [-34, 34, 15.4, 20.6],
  v: [-2.6, 2.6, -32, 20.6],
};

/**
 * Les portes (`portes` de cada sala a `mon.js`; `eines-3d/planta.json` les
 * porta ja situades i `companys.test.js` comprova que són les mateixes).
 *
 * Fins ara els companys anaven en línia recta al llit, i el llit de
 * l'altra banda d'una paret el feien des del passadís, travessant-la: el
 * de direcció es va passar trenta segons «mirant» un llit d'infermeria des
 * de fora, plantat contra la paret. Ara només es passa d'una sala a un
 * passadís per una porta.
 */
const PORTES = [
  { sala: 'uci', paret: 'sud', x: -22, z: -20.6 },
  { sala: 'uci', paret: 'est', x: -2.6, z: -26 },
  { sala: 'quirofan', paret: 'sud', x: 22, z: -20.6 },
  { sala: 'quirofan', paret: 'oest', x: 2.6, z: -26 },
  { sala: 'urgencies', paret: 'nord', x: -22, z: -15.4 },
  { sala: 'urgencies', paret: 'sud', x: -22, z: -2.6 },
  { sala: 'urgencies', paret: 'est', x: -2.6, z: -9 },
  { sala: 'magatzem', paret: 'nord', x: 22, z: -15.4 },
  { sala: 'magatzem', paret: 'sud', x: 22, z: -2.6 },
  { sala: 'magatzem', paret: 'oest', x: 2.6, z: -9 },
  { sala: 'coordinacio', paret: 'nord', x: -22, z: 2.6 },
  { sala: 'coordinacio', paret: 'est', x: -2.6, z: 9 },
  { sala: 'infermeria', paret: 'nord', x: 22, z: 2.6 },
  { sala: 'infermeria', paret: 'oest', x: 2.6, z: 9 },
  { sala: 'entrada', paret: 'nord', x: -22, z: 20.6 },
  { sala: 'entrada', paret: 'nord', x: 0, z: 20.6 },
  { sala: 'entrada', paret: 'nord', x: 22, z: 20.6 },
];

/** Totes les zones on es pot caminar. Cada una és un rectangle: dins d'un rectangle, la línia recta és segura. */
const ZONES = { ...LIMITS, ...PASSADISSOS };

/** Quant s'allunya de la porta el punt de pas, a cada banda. */
const PAS_PORTA = 0.8;

/**
 * Quant cal separar-se de la línia d'una paret per caminar al seu costat.
 *
 * La paret fa 30 cm de gruix centrats a la línia del límit: un company que
 * caminés «dins del passadís» enganxat al límit en trepitjaria la meitat.
 * Es va veure així: un que s'havia quedat a mitja porta en acabar la ronda
 * va sortir resseguint la paret per dins del mur.
 */
const MARGE = 0.4;

const dins = ([x0, x1, z0, z1], x, z, m = 0) =>
  x >= x0 + m - 1e-6 && x <= x1 - m + 1e-6 && z >= z0 + m - 1e-6 && z <= z1 - m + 1e-6;
const zonesDeEn = (Z, x, z) => Object.keys(Z).filter((id) => dins(Z[id], x, z, MARGE));
const zonesDe = (x, z, ob) => zonesDeEn(ctx(ob).ZONES, x, z);

/**
 * El graf de pas, calculat una sola vegada.
 *
 * Nodes: a cada porta, un punt just a dins de la sala i un just a fora; i
 * els tres encreuaments del passadís principal. Dos nodes es poden unir si
 * són al mateix rectangle. Amb trenta-set nodes, totes les distàncies es
 * precalculen (Floyd) i trobar un camí és sumar tres nombres.
 */
function construeixGraf(Z, portes) {
  const zonesDe = (x, z) => zonesDeEn(Z, x, z);
  const PORTES = portes;
  const nodes = [];
  const afegeix = (x, z) => {
    nodes.push({ x, z, zones: zonesDe(x, z) });
    return nodes.length - 1;
  };
  const parelles = [];
  for (const p of PORTES) {
    // Cap a dins de la sala: el sentit contrari a la paret on és la porta.
    const cap = { nord: [0, 1], sud: [0, -1], est: [-1, 0], oest: [1, 0] }[p.paret];
    const a = afegeix(p.x + cap[0] * PAS_PORTA, p.z + cap[1] * PAS_PORTA);
    const b = afegeix(p.x - cap[0] * PAS_PORTA, p.z - cap[1] * PAS_PORTA);
    parelles.push([a, b]);
  }
  for (const z of [-18, 0, 18]) afegeix(0, z);

  const n = nodes.length;
  const D = Array.from({ length: n }, () => new Array(n).fill(Infinity));
  const SEG = Array.from({ length: n }, () => new Array(n).fill(-1));
  const uneix = (i, j) => {
    const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
    D[i][j] = D[j][i] = d;
    SEG[i][j] = j;
    SEG[j][i] = i;
  };
  for (let i = 0; i < n; i++) {
    D[i][i] = 0;
    SEG[i][i] = i;
    for (let j = i + 1; j < n; j++) {
      if (nodes[i].zones.some((z) => nodes[j].zones.includes(z))) uneix(i, j);
    }
  }
  for (const [a, b] of parelles) uneix(a, b);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (D[i][k] + D[k][j] < D[i][j]) {
          D[i][j] = D[i][k] + D[k][j];
          SEG[i][j] = SEG[i][k];
        }
      }
    }
  }
  return { nodes, D, SEG };
}

/**
 * CONTEXT D'OBERTURA: quines sales són obertes (la resta, amb la porta tancada).
 *
 * `ob` és la llista d'ids de sales obertes (`nit.obertes(p)`) o null/undefined
 * per a tot l'hospital. Els passadissos són sempre oberts. Una sala tancada no
 * té zona caminable ni portes al graf, i les seves portes fan de paret per a la
 * línia de visió i els trets. Es calcula un sol cop per combinació.
 */
const CTX = new Map();
/** Context per defecte de la partida que s'està processant (JS és d'un sol fil: cada punt d'entrada el fixa). */
let ACTUAL = null;
function fixa(ob) { ACTUAL = ob || null; }
const ID_PORTA = 1.6; // mitja amplada d'una porta (AMPLE_PORTA / 2)
function ctx(ob) {
  if (ob === undefined) ob = ACTUAL;
  const clau = ob ? [...ob].sort().join(',') : '*';
  let c = CTX.get(clau);
  if (c) return c;
  const Z = {};
  for (const [id, lim] of Object.entries(LIMITS)) if (!ob || ob.includes(id)) Z[id] = lim;
  Object.assign(Z, PASSADISSOS);
  const portes = PORTES.filter((q) => !ob || ob.includes(q.sala));
  const tancades = PORTES.filter((q) => ob && !ob.includes(q.sala));
  const caixes = [...CAIXES];
  for (const q of tancades) {
    const horiz = q.paret === 'nord' || q.paret === 'sud';
    caixes.push(horiz
      ? { x0: q.x - ID_PORTA, x1: q.x + ID_PORTA, z0: q.z - 0.15, z1: q.z + 0.15 }
      : { x0: q.x - 0.15, x1: q.x + 0.15, z0: q.z - ID_PORTA, z1: q.z + ID_PORTA });
  }
  c = { ZONES: Z, GRAF: construeixGraf(Z, portes), CAIXES: caixes, ob: ob || null };
  CTX.set(clau, c);
  return c;
}
const GRAF = null; // (compat) el graf depèn de les sales obertes: vegeu ctx(ob).GRAF

/**
 * El punt caminable més proper.
 *
 * Un company sempre hauria de ser dins d'alguna zona, però si algú el
 * deixa enganxat a una paret (una posició vella, un càrrec que torna a la
 * màquina) primer s'hi torna, i d'allà ja troba el camí.
 */
function aTerra(x, z, ob) {
  const Z = ctx(ob).ZONES;
  if (zonesDeEn(Z, x, z).length) return { x, z };
  let millor = null;
  for (const [x0, x1, z0, z1] of Object.values(Z)) {
    const px = Math.min(Math.max(x, x0 + MARGE), x1 - MARGE);
    const pz = Math.min(Math.max(z, z0 + MARGE), z1 - MARGE);
    const d = Math.hypot(px - x, pz - z);
    if (!millor || d < millor.d) millor = { x: px, z: pz, d };
  }
  return { x: millor.x, z: millor.z };
}

/**
 * El camí d'un punt a un altre, per portes i passadissos.
 *
 * Torna els punts de pas (sense l'origen, amb el destí) i la llargada. Si
 * els dos punts comparteixen rectangle, és la línia recta.
 */
function cami(de, aOrig, ob) {
  const C = ctx(ob);
  const zonesDe = (x, z) => zonesDeEn(C.ZONES, x, z);
  // Un destí a mig d'una porta no és a cap zona: es busca el camí fins al punt caminable més proper.
  const a = aTerra(aOrig.x, aOrig.z, ob);
  const final = (pts) => {
    const sep = Math.hypot(aOrig.x - a.x, aOrig.z - a.z);
    // Un destí a mig d'una porta s'hi arriba; un destí dins d'una sala tancada, no (es queda a l'última zona oberta).
    if (sep > 0.01 && sep < 1) pts.push({ x: aOrig.x, z: aOrig.z });
    return pts;
  };
  const o = aTerra(de.x, de.z, ob);
  const zo = zonesDe(o.x, o.z);
  const zd = zonesDe(a.x, a.z);
  const directe = Math.hypot(a.x - o.x, a.z - o.z);
  const extra = Math.hypot(o.x - de.x, o.z - de.z);
  const inici = extra > 0.01 ? [o] : [];
  if (zo.some((z) => zd.includes(z))) return { punts: final([...inici, { x: a.x, z: a.z }]), llarg: extra + directe };

  const { nodes, D, SEG } = C.GRAF;
  let millor = null;
  for (let i = 0; i < nodes.length; i++) {
    if (!nodes[i].zones.some((z) => zo.includes(z))) continue;
    const di = Math.hypot(nodes[i].x - o.x, nodes[i].z - o.z);
    for (let j = 0; j < nodes.length; j++) {
      if (!nodes[j].zones.some((z) => zd.includes(z))) continue;
      const total = di + D[i][j] + Math.hypot(a.x - nodes[j].x, a.z - nodes[j].z);
      if (!millor || total < millor.total) millor = { i, j, total };
    }
  }
  if (!millor) return { punts: final([...inici, { x: a.x, z: a.z }]), llarg: extra + directe };
  const punts = [...inici];
  let k = millor.i;
  punts.push({ x: nodes[k].x, z: nodes[k].z });
  while (k !== millor.j) {
    k = SEG[k][millor.j];
    punts.push({ x: nodes[k].x, z: nodes[k].z });
  }
  punts.push({ x: a.x, z: a.z });
  return { punts: final(punts), llarg: extra + millor.total };
}

/** Metres de camí (no de línia recta) fins a un punt. */
const metres = (cap, f, ob) => cami(cap, f, ob).llarg;

/**
 * La sala on cau un punt, amb el nom que es llegeix a la reunió.
 */
function salaDe(x, z) {
  for (const [id, lim] of Object.entries(LIMITS)) {
    if (dins(lim, x, z)) return require('./nit').SALES.find((s) => s.id === id)?.nom || id.toUpperCase();
  }
  return 'PASSADÍS';
}


/**
 * Hi ha línia de visió (o de tret) entre dos punts? Cap paret de la planta
 * de debò els talla (Liang-Barsky contra cada caixa; les portes són forats).
 */
const CAIXES = planta.parets.map((p) => ({
  x0: p.x - p.ample / 2, x1: p.x + p.ample / 2, z0: p.z - p.fons / 2, z1: p.z + p.fons / 2,
}));

function travessa(a, b, c) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const proves = [[-dx, a.x - c.x0], [dx, c.x1 - a.x], [-dz, a.z - c.z0], [dz, c.z1 - a.z]];
  for (const [pp, q] of proves) {
    if (pp === 0) {
      if (q < 0) return false;
    } else {
      const r = q / pp;
      if (pp < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** Cap paret entre a i b? */
function veu(a, b, ob) {
  for (const c of ctx(ob).CAIXES) if (travessa(a, b, c)) return false;
  return true;
}

/** Primer tros d'un raig (origen, direcció unitària, llargada) abans de xocar contra una paret: distància lliure. */
function llargLliure(o, ux, uz, max, ob) {
  let mi = max;
  for (const c of ctx(ob).CAIXES) {
    // interseccio raig-caixa (slab)
    let t0 = 0;
    let t1 = max;
    let ok = true;
    for (const [d, s, lo, hi] of [[ux, o.x, c.x0, c.x1], [uz, o.z, c.z0, c.z1]]) {
      if (Math.abs(d) < 1e-9) { if (s < lo || s > hi) { ok = false; break; } }
      else {
        let r0 = (lo - s) / d;
        let r1 = (hi - s) / d;
        if (r0 > r1) [r0, r1] = [r1, r0];
        t0 = Math.max(t0, r0);
        t1 = Math.min(t1, r1);
        if (t0 > t1) { ok = false; break; }
      }
    }
    if (ok && t0 < mi) mi = t0;
  }
  return mi;
}

module.exports = {
  LIMITS, PASSADISSOS, PORTES, ZONES, MARGE, PAS_PORTA, GRAF, ctx, fixa,
  dins, zonesDe, aTerra, cami, metres, salaDe, veu, llargLliure,
};
