/**
 * INFECCIÓ DE SALES
 * =================
 *
 * Cada sala de l'hospital (`nit.SALES`) té un grau d'infecció continu 0..3
 * i un NIVELL que en surt: 0 neta, 1 contaminada, 2 infectada, 3 niu.
 * Comença a 1-2 sales la nit 1, es propaga pel veïnatge de portes, creix
 * més de pressa amb cadàvers / ferits infectats / zombis a dins, i més lenta
 * si hi ha gent (i llanterna), portes SELLADES o es DESINFECTA (antídot o
 * neteja d'equip). Efectes de joc a `CFG.infeccio`; contracte a
 * docs/contracte-zombis.md (secció «Infecció de sales») i docs/infeccio.md.
 *
 * Estat (`p.inf`, només nombres/arrays/objectes simples, es pot desar a JSON):
 *   { nit, t, s, niv:{sala:grau}, lvl:{sala:nivell}, selats:[...], net:{rol:fins},
 *     brot:{sala:properT}, ev:[...], evn }
 *
 * Ganxos mínims a les regles: `nit.comencaNit` (iniciaNit), `nit.actualitza`
 * (avanca), `nit.vista` (vista), `zombis.pas` (mod), `companys.js` (evita,
 * nivellSala), `objectes.desinfecta` (desinfectaSala), `sales.js`/prova (botsPas)
 * i dues rutes HTTP a `index.js` (neteja, sella).
 */

'use strict';

const nit = require('./nit');
const P = require('./planta');

/** Tot el que es pot tocar per equilibrar. */
const CFG = {
  actiu: !process.env.CV_SENSE_INFECCIO,
  /** Graus on comença cada nivell (1, 2, 3) i histèresi en baixar. */
  llindars: [0.5, 1.5, 2.5],
  histeresi: 0.15,
  /** Creixement propi per segon i per nivell (només si nivell >= 1). */
  creix: 0.0022,
  /** Per segon: cada ferit infectat sense curar, cada cadàver, cada zombi, el boss. */
  fontFerit: 0.0035,
  fontCadaver: 0.0025,
  fontZombi: 0.0030,
  fontBoss: 0.0120,
  /** Propagació per veí: factor * max(0, grau_veí - 0.9). */
  propaga: 0.0016,
  /** Frens (per segon): per persona viva a dins, per llanterna encesa a dins. */
  frePersona: 0.0010,
  freLlanterna: 0.0020,
  /** Neteja d'equip: per persona i segon; bonus de col·laboració per cada company. */
  neteja: 0.035,
  netejaBonus: 0.25,
  netejaFinestra: 1.5,
  /** Antídot sobre la sala: graus que treu. */
  antidot: 1.0,
  /** Portes selladas: durada, màxim a la vegada, abast i reducció de l'exposició per porta. */
  selladaDurada: 60,
  selladaMax: 4,
  selladaAbast: 3.6,
  selladaFreno: 0.8,
  /** Zombis que sorgeixen de sales infectades: cada tants segons segons el nivell i quan es permet. */
  brotCada: { 2: 55, 3: 30 },
  brotDesDeNit: { 2: 2, 3: 1 },
  /** Nit 4: multiplicador de l'interval de brots (hi ha el zombi zero i els reforços). */
  brotNit4: { 2: 99, 3: 3.5 },
  brotMaxVius: { 1: 0, 2: 2, 3: 3, 4: 4 }, // pocs zombis a la vegada (decisió de Pau); vegeu nit.CFG.maxVius
  brotDistJugador: 9,
  /** Ferits: des de quina nit s'infecten per sala, probabilitat/s per nivell>1, i acceleració de conversió. */
  feritsDesDeNit: 2,
  feritInfecta: 0.006,
  feritAccelera: 0.25,
  /** Zombis dins una sala infectada: velocitat i visió extra per nivell >= 2. */
  zombiVel: { 2: 1.05, 3: 1.1 },
  zombiVisio: { 2: 1.5, 3: 3 },
  /** Entre nits: part que es conserva, escalada de les contaminades, empenta als veïns infectats. */
  conserva: 0.75,
  escalada: 0.25,
  empenta: 0.3,
  /** Nit 4: el niu (la sala pitjor) i `sales` sales més >= 2. */
  nit4: { sales: 1, grauMin: 2.0, niu: 2.6 },
  /** Bots. */
  bots: { maxNetejant: 1, perill: 7, tempsMax: 28, nivellMin: 2, unitatsNit4: false },
};

/** Per a proves d'equilibri: CV_INF='{"creix":0.002}' sobreescriu valors de CFG. */
if (process.env.CV_INF) Object.assign(CFG, JSON.parse(process.env.CV_INF));

const IDS = nit.SALES.map((s) => s.id);
/** Veïnatge de sales (a través de passadissos i portes de la planta). */
const VEINS = {
  uci: ['quirofan', 'urgencies'],
  quirofan: ['uci', 'magatzem'],
  urgencies: ['uci', 'magatzem', 'coordinacio'],
  magatzem: ['quirofan', 'urgencies', 'infermeria'],
  coordinacio: ['urgencies', 'infermeria', 'entrada'],
  infermeria: ['magatzem', 'coordinacio', 'entrada'],
  entrada: ['coordinacio', 'infermeria'],
};
const NOMS_NIVELL = ['neta', 'contaminada', 'infectada', 'niu'];
const LLINDARS_BAIX = [0, ...CFG.llindars];
const LLINDARS_ALT = [...CFG.llindars, 3];

/* ----------------------------------------------------------------- util */

/** Daus propis (mulberry32) guardats a `inf.s`: no toquen `p.rng`. */
function rnd(inf) {
  inf.s = (inf.s + 0x6d2b79f5) >>> 0;
  let x = inf.s;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;

function salaDe(x, z) {
  for (const id of IDS) if (P.dins(P.LIMITS[id], x, z)) return id;
  return null;
}

function nivellDeGrau(v, abans = 0) {
  let n = 0;
  for (let i = 0; i < 3; i++) if (v >= CFG.llindars[i]) n = i + 1;
  // Histèresi: en baixar, no es perd el nivell fins a passar-se'n una mica.
  if (n < abans) return v >= LLINDARS_BAIX[abans] - CFG.histeresi ? abans : n;
  return n;
}

function estat(p) {
  if (!p.inf) p.inf = { nit: 0, t: 0, s: 1, niv: {}, lvl: {}, selats: [], net: {}, brot: {}, ev: [], evn: 0 };
  return p.inf;
}

function ev(p, inf, t, tipus, extra = {}) {
  inf.ev.push({ id: ++inf.evn, t: Math.round(t * 10) / 10, tipus, ...extra });
  if (inf.ev.length > 24) inf.ev.shift();
}

/** Grau actual / nivell d'una sala (0 si no hi ha infecció). */
const grauSala = (p, id) => (p.inf && p.inf.niv[id]) || 0;
const nivellSala = (p, id) => (p.inf && p.inf.lvl[id]) || 0;

/* ----------------------------------------------------------- inici de nit */

function iniciaNit(p) {
  if (!CFG.actiu) return;
  const prev = p.inf && p.inf.nit ? p.inf : null;
  const inf = {
    nit: p.nit, t: 0, s: ((p.llavor >>> 0) ^ Math.imul(p.nit, 2654435761) ^ 0x1f3a5c7) >>> 0 || 1,
    niv: {}, lvl: {}, selats: [], net: {}, brot: {}, ev: prev ? prev.ev.slice(-8) : [], evn: prev ? prev.evn : 0,
  };
  for (const id of IDS) inf.niv[id] = 0;
  // APERTURA PROGRESSIVA: res no comença en una sala tancada.
  const OB = nit.obertes(p);
  const tancada = (id) => !OB.includes(id);
  const sembra = (id, v) => { inf.niv[id] = Math.max(inf.niv[id], v); };
  const llindar = CFG.llindars[0];

  if (!prev) {
    // Nit 1: una o dues sales contaminades (mai l'entrada: allà reneixem).
    const triables = IDS.filter((id) => id !== 'entrada' && !tancada(id));
    const n = 1 + (rnd(inf) < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const id = triables.splice(Math.floor(rnd(inf) * triables.length), 1)[0];
      sembra(id, 0.9 + rnd(inf) * 0.4);
    }
  } else {
    // El que ningú no ha netejat s'agreuja entre nits i contagia els veïns.
    for (const id of IDS) {
      let v = (prev.niv[id] || 0) * CFG.conserva;
      if (v >= 1) v += CFG.escalada;
      inf.niv[id] = clamp(v, 0, 3);
    }
    for (const id of IDS) {
      if ((prev.niv[id] || 0) >= 2) for (const v of VEINS[id]) inf.niv[v] = clamp(inf.niv[v] + CFG.empenta * 0.5, 0, 3);
    }
    // Una sala nova s'infecta cada nit (preferint veïnes d'una d'infectada).
    const netes = IDS.filter((id) => inf.niv[id] < llindar && id !== 'entrada' && !tancada(id));
    const veines = netes.filter((id) => VEINS[id].some((v) => inf.niv[v] >= llindar));
    const llista = veines.length ? veines : netes;
    if (llista.length) sembra(llista[Math.floor(rnd(inf) * llista.length)], 1.0);
    if (p.nit >= 4) {
      const ordre = IDS.filter((id) => !tancada(id)).sort((a, b) => inf.niv[b] - inf.niv[a]);
      ordre.slice(0, CFG.nit4.sales + 1).forEach((id) => sembra(id, CFG.nit4.grauMin + rnd(inf) * 0.3));
      sembra(ordre[0], CFG.nit4.niu);
      // Un sol niu: la resta, infectades però no nius.
      for (const id of ordre.slice(1)) inf.niv[id] = Math.min(inf.niv[id], CFG.llindars[2] - 0.1);
    }
  }
  // Les sales que s'acaben d'obrir poden tenir la infecció ja a dins.
  if (prev) {
    for (const id of nit.salesNoves(p.nit)) {
      if (rnd(inf) < 0.55) sembra(id, CFG.llindars[0] + rnd(inf) * (p.nit >= 4 ? 1.0 : 0.6));
    }
  }
  for (const id of IDS) {
    if (tancada(id)) inf.niv[id] = 0;
    inf.lvl[id] = nivellDeGrau(inf.niv[id]);
    inf.brot[id] = 20 + rnd(inf) * 15;
  }
  p.inf = inf;
  ev(p, inf, 0, 'inici', { nit: p.nit, sales: IDS.filter((id) => inf.lvl[id] > 0) });
  for (const id of IDS) if (inf.lvl[id] === 3) ev(p, inf, 0, 'nido', { sala: id, nivell: 3 });
}

/* ------------------------------------------------------------------ pas */

const exposicio = (p, inf, id, t) => {
  const portes = P.PORTES.filter((q) => q.sala === id);
  if (!portes.length) return 1;
  const selades = portes.filter((q) => inf.selats.some((s) => s.sala === id && s.paret === q.paret && s.x === q.x && s.fins > t)).length;
  return clamp(1 - CFG.selladaFreno * (selades / portes.length), 1 - CFG.selladaFreno, 1);
};

function comptes(p, inf, t) {
  const c = {};
  for (const id of IDS) c[id] = { zombis: 0, boss: 0, infectats: 0, cadavers: 0, gent: 0, llums: 0, netejadors: 0 };
  for (const z of p.zombis) {
    if (z.estat === 'mort') continue;
    const s = salaDe(z.x, z.z);
    if (s) c[s][z.boss ? 'boss' : 'zombis']++;
  }
  for (const f of p.ferits) {
    if (f.nit !== p.nit || !c[f.sala]) continue;
    if (f.mort) c[f.sala].cadavers++;
    else if (f.infectat && !f.curat_per && !f.convertit && t >= f.entra) c[f.sala].infectats++;
  }
  for (const rol of nit.ROLS) {
    const j = p.jugs[rol];
    const pos = p.pos[rol];
    if (!j || !j.viu || !pos) continue;
    const s = salaDe(pos.x, pos.z);
    if (!s) continue;
    c[s].gent++;
    if (llanternaEncesa(p, rol, t)) c[s].llums++;
    if ((inf.net[rol] || 0) > t) c[s].netejadors++;
  }
  return c;
}

function llanternaEncesa(p, rol, t) {
  const o = p.obj && p.obj.ef && p.obj.ef[rol];
  return !!(o && o.llanterna_fins > t);
}

function pas(p, inf, t, dt) {
  const c = comptes(p, inf, t);
  const nous = {};
  const OB = nit.obertes(p);
  for (const id of IDS) {
    if (!OB.includes(id)) { nous[id] = 0; continue; } // sala tancada: no s'hi infecta res
    const v = inf.niv[id];
    const k = c[id];
    let dv = 0;
    if (v >= CFG.llindars[0]) dv += CFG.creix * inf.lvl[id];
    dv += CFG.fontFerit * k.infectats + CFG.fontCadaver * k.cadavers + CFG.fontZombi * k.zombis + CFG.fontBoss * k.boss;
    for (const n of VEINS[id]) {
      const vn = inf.niv[n];
      if (vn > v) dv += CFG.propaga * Math.max(0, vn - 0.9) * exposicio(p, inf, n, t) * exposicio(p, inf, id, t);
    }
    if (v > 0) dv -= CFG.frePersona * k.gent + CFG.freLlanterna * k.llums;
    if (k.netejadors > 0 && v > 0) {
      dv -= CFG.neteja * k.netejadors * (1 + CFG.netejaBonus * (k.netejadors - 1));
    }
    nous[id] = clamp(v + dv * dt, 0, 3);
  }
  for (const id of IDS) {
    inf.niv[id] = nous[id];
    canviaNivell(p, inf, id, t);
  }
  inf.selats = inf.selats.filter((s) => s.fins > t);
  efectes(p, inf, t, dt);
}

function canviaNivell(p, inf, id, t) {
  const abans = inf.lvl[id];
  const ara = nivellDeGrau(inf.niv[id], abans);
  if (ara === abans) return;
  inf.lvl[id] = ara;
  // En pujar de nivell el primer brot triga: no sorgeix un zombi de cop.
  if (ara > abans && CFG.brotCada[ara]) inf.brot[id] = t + CFG.brotCada[ara] * (p.nit === 4 ? CFG.brotNit4[ara] || 1 : 1) * (0.6 + rnd(inf) * 0.4);
  ev(p, inf, t, ara > abans ? 'nivell' : 'baixa', { sala: id, de: abans, nivell: ara });
  if (ara === 3) ev(p, inf, t, 'nido', { sala: id, nivell: 3 });
  if (abans === 3) ev(p, inf, t, 'nido.mort', { sala: id, nivell: ara });
}

/** Efectes de joc: ferits, brots de zombis. */
function efectes(p, inf, t, dt) {
  const zombis = require('./zombis');
  // Ferits.
  for (const f of p.ferits) {
    if (f.nit !== p.nit || f.curat_per || f.mort || f.convertit || t < f.entra) continue;
    const n = inf.lvl[f.sala] || 0;
    if (!n) continue;
    if (f.infectat) {
      f.aguanta -= dt * CFG.feritAccelera * n;
    } else if (p.nit >= CFG.feritsDesDeNit && n >= 2 && f.real !== 'roig' && rnd(inf) < CFG.feritInfecta * (n - 1) * dt) {
      f.infectat = true;
      f.infectatPerSala = true;
      f.aguanta = Math.min(f.aguanta, t - f.entra + nit.CFG.aguantaInfectat);
      ev(p, inf, t, 'ferit', { sala: f.sala, ferit: f.id, nivell: n });
    }
  }
  // Brots.
  const vius = p.zombis.filter((z) => z.estat !== 'mort' && !z.boss).length;
  const maxV = CFG.brotMaxVius[p.nit] || 5;
  for (const id of IDS) {
    const n = inf.lvl[id];
    const cada = CFG.brotCada[n];
    if (!cada || p.nit < (CFG.brotDesDeNit[n] || 1)) continue;
    if (t < inf.brot[id]) continue;
    if (vius >= maxV) { inf.brot[id] = t + 4; continue; }
    const lim = P.LIMITS[id];
    let lloc = null;
    for (let i = 0; i < 6 && !lloc; i++) {
      const q = P.aTerra(lim[0] + 2 + rnd(inf) * (lim[1] - lim[0] - 4), lim[2] + 2 + rnd(inf) * (lim[3] - lim[2] - 4));
      const lluny = nit.ROLS.every((r) => {
        const pos = p.pos[r];
        return !pos || !p.jugs[r].viu || Math.hypot(pos.x - q.x, pos.z - q.z) >= CFG.brotDistJugador;
      });
      if (lluny) lloc = q;
    }
    if (!lloc) { inf.brot[id] = t + 3; continue; }
    const z = zombis.nou(p, lloc.x, lloc.z);
    z.naix = 1.2;
    z.deInfeccio = id;
    inf.brot[id] = t + cada * (p.nit === 4 ? CFG.brotNit4[n] || 1 : 1) * (0.85 + rnd(inf) * 0.3);
    ev(p, inf, t, 'brot', { sala: id, nivell: n, x: Math.round(lloc.x * 10) / 10, z: Math.round(lloc.z * 10) / 10 });
    break; // un brot per pas: no surten tots junts
  }
}

/** Fa avançar la infecció fins al segon `t` de la nit, en passos d'1 s. */
function avanca(p, t) {
  if (!CFG.actiu || p.fase !== 'nit') return;
  const inf = p.inf;
  if (!inf || inf.nit !== p.nit) return;
  if (t - inf.t > 8) inf.t = t - 8;
  let n = 0;
  while (inf.t + 1 <= t + 1e-9 && n++ < 10) {
    inf.t += 1;
    pas(p, inf, inf.t, 1);
  }
}

/* ------------------------------------------------------------ accions */

function comprova(p, rol) {
  if (p.fase !== 'nit') return { error: 'ara no toca' };
  const j = p.jugs[rol];
  if (!j) return { error: 'aquest càrrec no existeix' };
  if (!j.viu) return { error: 'ets mort' };
  if (!p.inf || p.inf.nit !== p.nit) return { error: 'no hi ha infecció' };
  return null;
}

/** Neteja en equip: cal repetir-ho (el client, mentre es manté la tecla; els bots, cada batec). */
function neteja(p, rol, pos = null, quan = Date.now()) {
  const e = comprova(p, rol);
  if (e) return e;
  const inf = p.inf;
  const q = pos || p.pos[rol];
  if (!q) return { error: 'no sé on ets' };
  const s = salaDe(q.x, q.z);
  if (!s) return { error: 'cal ser dins d’una sala' };
  if (inf.niv[s] <= 0.05) return { error: 'la sala ja està neta' };
  const t = nit.tf(p, quan);
  inf.net[rol] = t + CFG.netejaFinestra;
  return { ok: true, sala: s, nivell: inf.lvl[s], grau: r2(inf.niv[s]) };
}

/** Sella la porta més propera (a <= 3,6 m, segons el servidor). Frena la propagació uns segons. */
function sella(p, rol, pos = null, quan = Date.now()) {
  const e = comprova(p, rol);
  if (e) return e;
  const inf = p.inf;
  const q = pos || p.pos[rol];
  if (!q) return { error: 'no sé on ets' };
  const t = nit.tf(p, quan);
  let millor = null;
  for (const d of P.PORTES) {
    const dist = Math.hypot(d.x - q.x, d.z - q.z);
    if (dist <= CFG.selladaAbast && (!millor || dist < millor.dist)) millor = { d, dist };
  }
  if (!millor) return { error: 'no hi ha cap porta a prop' };
  const { d } = millor;
  const ja = inf.selats.find((s) => s.sala === d.sala && s.paret === d.paret && s.x === d.x && s.fins > t);
  if (ja) return { error: 'aquesta porta ja és sellada' };
  inf.selats = inf.selats.filter((s) => s.fins > t);
  if (inf.selats.length >= CFG.selladaMax) return { error: 'ja hi ha massa portes sellades' };
  const fins = t + CFG.selladaDurada;
  inf.selats.push({ sala: d.sala, paret: d.paret, x: d.x, z: d.z, fins });
  require('./objectius').registraSella(p); // objectius privats (Comunicació: vies obertes)
  ev(p, inf, t, 'sella', { sala: d.sala, paret: d.paret });
  return { ok: true, sala: d.sala, paret: d.paret, restants: CFG.selladaDurada };
}

/**
 * Antídot sobre la sala on és `pos`: treu `CFG.antidot` graus. Torna null si
 * no hi ha res a desinfectar (l'antídot no es gasta).
 */
function desinfectaSala(p, pos, t) {
  const inf = p && p.inf;
  if (!inf || inf.nit !== p.nit) return null;
  const s = salaDe(pos.x, pos.z);
  if (!s || inf.niv[s] < CFG.llindars[0]) return null;
  inf.niv[s] = Math.max(0, inf.niv[s] - CFG.antidot);
  ev(p, inf, t, 'desinfecta', { sala: s, nivell: nivellDeGrau(inf.niv[s], inf.lvl[s]) });
  canviaNivell(p, inf, s, t);
  return { sala: s, nivell: inf.lvl[s] };
}

/* --------------------------------------------------- ganxos per a altres */

/** Modificadors d'un zombi segons la sala infectada on és: { vel, visio }. */
function mod(p, z) {
  if (!CFG.actiu || !p.inf) return { vel: 1, visio: 0 };
  const s = salaDe(z.x, z.z);
  const n = s ? p.inf.lvl[s] || 0 : 0;
  return { vel: CFG.zombiVel[n] || 1, visio: CFG.zombiVisio[n] || 0 };
}

/** Els companys no van a ferits de sales niu (llevat que siguin greus: ho decideix `companys`). */
const evita = (p, f) => nivellSala(p, f.sala) >= 3;

/* ------------------------------------------------------------------ bots */

const VEL_BOT = 3.4;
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

const marca = (id) => `inf:${id}`;
const salaDeMarca = (m) => (typeof m === 'string' && m.startsWith('inf:') ? m.slice(4) : null);

/**
 * Regles dels bots: si una sala és >= nivell 2, no hi ha zombis a prop i el
 * bot és lliure (no cura, no fuig), va a la sala i la neteja; un cop per sala.
 * Reutilitza `cap.sitFeina` (companys.pas deixa en pau qui el té).
 */
function botsPas(p, caps, quan = Date.now()) {
  if (!CFG.actiu || p.fase !== 'nit' || !p.inf || p.inf.nit !== p.nit) return;
  const inf = p.inf;
  const t = nit.tf(p, quan);
  const dt = clamp(t - (inf.ultimBot ?? t), 0, 1);
  inf.ultimBot = t;
  const B = CFG.bots;
  const zProp = (x, z, r) => p.zombis.some((q) => q.estat !== 'mort' && Math.hypot(q.x - x, q.z - z) < r);
  let treballant = 0;
  const ocupades = new Set();
  for (const cap of caps) {
    const sala = salaDeMarca(cap.sitFeina);
    if (!sala) continue;
    const j = p.jugs[cap.rol];
    const lim = P.LIMITS[sala];
    const cx = (lim[0] + lim[1]) / 2;
    const cz = (lim[2] + lim[3]) / 2;
    const fi = !j.viu || inf.niv[sala] < 0.3 || zProp(cap.x, cap.z, B.perill) || t - (cap.infDesde ?? t) > B.tempsMax;
    if (fi) {
      cap.sitFeina = null; cap.ruta = null; cap.objectiu = null; cap.infDesde = null;
      cap.infPausa = t + 20;
      continue;
    }
    treballant++;
    ocupades.add(sala);
    if (salaDe(cap.x, cap.z) !== sala) {
      if (!cap.ruta?.length) cap.ruta = P.cami(cap, { x: cx + 1.5, z: cz - 1.5 }).punts;
      caminaBot(cap, VEL_BOT * dt);
      cap.infDesde = cap.infDesde ?? t;
    } else {
      inf.net[cap.rol] = t + CFG.netejaFinestra;
    }
  }
  if (treballant >= B.maxNetejant) return;
  // Recluta: la sala pitjor, sense zombis a dins ni cap bot ja.
  const objectiu = IDS
    .filter((id) => inf.lvl[id] >= B.nivellMin && !ocupades.has(id) && !p.zombis.some((z) => z.estat !== 'mort' && salaDe(z.x, z.z) === id))
    .sort((a, b) => inf.niv[b] - inf.niv[a])[0];
  if (!objectiu) return;
  const lliures = caps.filter((c) => {
    const j = p.jugs[c.rol];
    if (!j.viu || c.sitFeina || c.fent || (c.infPausa ?? -1) > t) return false;
    if (c.objectiu && c.objectiu.que !== 'passar') return false;
    if (p.nit === 4 && j.pistola && j.pistola.municio > 0) return false;
    return !zProp(c.x, c.z, 10);
  });
  const lim = P.LIMITS[objectiu];
  const centre = { x: (lim[0] + lim[1]) / 2 + 1.5, z: (lim[2] + lim[3]) / 2 - 1.5 };
  const cap = lliures.sort((a, b) => P.metres(a, centre) - P.metres(b, centre))[0];
  if (!cap) return;
  cap.sitFeina = marca(objectiu);
  cap.objectiu = null;
  cap.ruta = P.cami(cap, centre).punts;
  cap.infDesde = t;
}

/* ----------------------------------------------------------------- vista */

/** El que veu el client: una fila per sala (només les 7 sales; `grau` continu per a transicions suaus). */
function vista(p) {
  const inf = p.inf;
  const sales = IDS.map((id) => {
    const v = inf ? inf.niv[id] || 0 : 0;
    const n = inf ? inf.lvl[id] || 0 : 0;
    const progres = n >= 3 ? 1 : clamp((v - LLINDARS_BAIX[n]) / (LLINDARS_ALT[n] - LLINDARS_BAIX[n]), 0, 1);
    return { sala: id, nivell: n, grau: r2(v), progres: r2(progres) };
  });
  const t = inf ? inf.t : 0;
  return {
    infeccio: sales,
    infeccioEv: inf ? inf.ev.slice(-10).map((e) => ({ ...e })) : [],
    infeccioPortes: inf
      ? inf.selats.filter((s) => s.fins > t).map((s) => ({ sala: s.sala, paret: s.paret, x: s.x, z: s.z, restants: Math.max(0, Math.ceil(s.fins - t)) }))
      : [],
  };
}

module.exports = {
  CFG, IDS, VEINS, NOMS_NIVELL,
  iniciaNit, avanca, neteja, sella, desinfectaSala, mod, evita, botsPas, vista,
  grauSala, nivellSala, salaDe, nivellDeGrau,
};
