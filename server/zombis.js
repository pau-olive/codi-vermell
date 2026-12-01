/**
 * Els zombis: IA simple, sense cap model.
 * =======================================
 *
 * Tres estats que veu el client:
 *   camina      patrulla d'una sala a una altra, a poc a poc
 *   persegueix  ha vist (o sentit) algú i hi va, pels passadissos i les portes
 *   ataca       és a tocar i pega cada `cadencia` segons
 *   mort        a terra (els normals desapareixen al cap de 6 s; el boss es queda)
 *
 * Es mouen pel mateix graf de portes que els bots (`planta.js`), de manera
 * que no travessen parets. Veure algú vol dir no tenir cap paret pel mig
 * (`veu`). Perden el rastre si fa 6 s que no el veuen.
 *
 * Tot funciona amb el rellotge de la nit (segons), en passos fixos de 0,25 s,
 * de manera que una partida és repetible i es pot simular sense navegador.
 */

'use strict';

const nit = require('./nit');
const P = require('./planta');
const objectes = require('./objectes');
const infeccio = require('./infeccio');

const PAS = 0.25;
const VISIO = 11;
const VISIO_BOSS = 14;
const OIT = 3.5;
const OBLIDA_DIST = 20;
const OBLIDA_T = 6;
/** Un pacient quiet pesa això (metres equivalents) menys que un jugador a l'hora de triar objectiu. */
const PES_PACIENT = 2.5;
/** Bonus per seguir qui ja persegueix (histèresi). */
const PEGAJOS = 8;

/** Llocs d'aparició de zombis (lluny dels inicis dels jugadors). */
const ORIGENS = [
  [-28, -9], [28, -26], [-28, -26], [28, -9], [-28, 10], [28, 10], [-20, 28], [20, 28],
  [0, -26], [0, -9], [0, 10], [24, -24], [-8, -22], [8, -22],
];

const cfgDe = (z) => (z.boss ? nit.CFG.boss : z.tipus === 'corredor' ? nit.CFG.corredor : nit.CFG.zombi);

function nou(p, x, z, { boss = false, persegueix = false, tipus } = {}) {
  if (!tipus && !boss) tipus = triaTipus(p);
  const c = boss ? nit.CFG.boss : tipus === 'corredor' ? nit.CFG.corredor : nit.CFG.zombi;
  const zo = {
    id: `z${++p.zid}`,
    x, z, vida: c.vida, vidaMax: c.vida,
    estat: 'camina', boss, tipus: boss ? 'boss' : tipus || 'normal', rot: 0,
    ruta: [], espera: 0, cd: 0, atordit: 0,
    persegueix, perduT: 0, target: null, repath: 0, naix: persegueix ? 0 : 0,
  };
  p.zombis.push(zo);
  return zo;
}

const rnd = (p) => p.rng();

/** 'normal' o 'corredor' (ràpid i fràgil, des de la nit 3). */
function triaTipus(p) {
  const f = nit.CFG.fraccioCorredor[p.nit] || 0;
  return f > 0 && p.rng() < f ? 'corredor' : 'normal';
}

/** 23/10: com més persones a la sala, més zombis (1 persona = els valors de CFG; cada una més hi suma un 60 %). */
const factorGent = (p) => 1 + 0.6 * (Math.max(1, Object.keys(p.persones || {}).length) - 1);
const escala = (p, n) => Math.round(n * factorGent(p));

const vius = (p) => nit.ROLS.filter((r) => p.jugs[r].viu && p.pos[r]);

/** El punt és en una sala oberta (o en un passadís)? */
function enObertes(p, x, z) {
  const ob = nit.obertes(p);
  for (const [id, lim] of Object.entries(P.LIMITS)) if (P.dins(lim, x, z)) return ob.includes(id);
  return true;
}

function origenLluny(p, minDist = 14) {
  const meus = vius(p).map((r) => p.pos[r]);
  const oberts = ORIGENS.filter(([x, z]) => enObertes(p, x, z));
  const bons = oberts.filter(([x, z]) => meus.every((q) => Math.hypot(q.x - x, q.z - z) >= minDist));
  const llista = bons.length ? bons : oberts;
  return llista[Math.floor(rnd(p) * llista.length)];
}

function iniciaNit(p) {
  p.zombis = [];
  p.zt = 0;
  if (p.nit === 4) {
    nou(p, 24, -26, { boss: true });
    for (let i = 0; i < escala(p, nit.CFG.nit4.zombis_inici); i++) {
      const [x, z] = origenLluny(p);
      nou(p, x, z);
    }
    p.ultimRefors = 0;
  } else {
    for (let i = 0; i < escala(p, nit.CFG.nitsZombis[p.nit] || 0); i++) {
      const [x, z] = origenLluny(p);
      nou(p, x, z);
    }
  }
}

/** Un ferit infectat que ningú ha curat es gira. */
function converteix(p, f, t) {
  const z = nou(p, f.x, f.z - 1.2);
  z.naix = 1.2; // s'incorpora: un segon sense fer res
  z.convertit_de = f.id;
}

/** Cada cert temps arriba un zombi nou (nits 2-4), si n'hi ha poc. A la 4, mentre el boss sigui viu. */
function reforsos(p, t) {
  const c = p.nit === 4
    ? { cada: nit.CFG.nit4.refors_cada, max: nit.CFG.nit4.max_vius }
    : nit.CFG.refors[p.nit];
  if (!c) return null;
  if (p.nit === 4) {
    const boss = p.zombis.find((z) => z.boss);
    if (!boss || boss.estat === 'mort') return null;
  }
  if (t - p.ultimRefors < c.cada / factorGent(p)) return null;
  const vius_ = p.zombis.filter((z) => !z.boss && z.estat !== 'mort').length;
  p.ultimRefors = t;
  if (vius_ >= escala(p, Math.min(c.max, nit.CFG.maxVius[p.nit] ?? 99))) return null;
  const [x, zz] = origenLluny(p, 10);
  return nou(p, x, zz, { persegueix: p.nit >= 2 });
}

function camina(z, metres) {
  let queden = metres;
  const x0 = z.x;
  const z0 = z.z;
  while (queden > 0 && z.ruta.length) {
    const s = z.ruta[0];
    const dx = s.x - z.x;
    const dz = s.z - z.z;
    const d = Math.hypot(dx, dz);
    if (d <= queden) {
      z.x = s.x; z.z = s.z; queden -= d; z.ruta.shift();
    } else {
      z.x += (dx / d) * queden;
      z.z += (dz / d) * queden;
      queden = 0;
    }
    if (d > 1e-6) z.dirMov = Math.atan2(dx, dz);
  }
  return Math.hypot(z.x - x0, z.z - z0);
}

/** Pas erràtic dels zombis normals: avancen a batzegades (mitjana 1, per no tocar l'equilibri). Els corredors i el boss, directes. */
function erratic(z, t) {
  if (z.boss || z.tipus === 'corredor') return 1;
  const n = Number(String(z.id).replace(/\D/g, '')) || 0;
  return 1 + 0.4 * Math.sin(t * 1.9 + n * 2.3) * Math.sin(t * 0.7 + n);
}

/** Antiencallament: si fa 1,5 s que vol anar i no es mou, es buida la ruta i se'l posa a terra. */
function controlaEncallat(p, z, volia, dt) {
  if (!volia) { z.encT = 0; return; }
  const mogut = Math.hypot(z.x - (z.px ?? z.x), z.z - (z.pz ?? z.z));
  z.px = z.x; z.pz = z.z;
  if (mogut < 0.02 * (dt / 0.25)) z.encT = (z.encT || 0) + dt; else z.encT = 0;
  if (z.encT > 1.5) {
    z.encT = 0;
    z.ruta = [];
    z.repath = 0;
    const t = P.aTerra(z.x, z.z, nit.obertes(p));
    z.x = t.x; z.z = t.z;
  }
}

function patrulla(p, z, dt) {
  const c = cfgDe(z);
  z.estat = 'camina';
  z.v = 0;
  if (z.espera > 0) { z.espera -= dt; return; }
  if (!z.ruta.length) {
    const ids = Object.keys(P.LIMITS).filter((id) => nit.obertes(p).includes(id));
    const id = ids[Math.floor(rnd(p) * ids.length)];
    const [x0, x1, z0, z1] = P.LIMITS[id];
    const dest = { x: x0 + 2 + rnd(p) * (x1 - x0 - 4), z: z0 + 2 + rnd(p) * (z1 - z0 - 4) };
    z.ruta = P.cami(z, dest).punts;
    z.espera = 1 + rnd(p) * 3;
    return;
  }
  const m = camina(z, c.vel_patrulla * dt * objectes.factorZombi(p, z, p.zt) * erratic(z, p.zt));
  z.v = m / dt;
  if (z.dirMov != null) z.rot = z.dirMov;
  controlaEncallat(p, z, true, dt);
}

function pas(p, dt) {
  const t = p.zt;
  const objectius = vius(p).map((r) => ({ rol: r, x: p.pos[r].x, z: p.pos[r].z }));
  const pacients = p.nit <= 4 ? nit.alLlit(p, t) : [];
  for (const z of p.zombis) {
    const c = cfgDe(z);
    if (z.estat === 'mort') {
      z.mortT = (z.mortT || 0) + dt;
      continue;
    }
    if (z.naix > 0) { z.naix -= dt; z.v = 0; continue; }
    if (z.atordit > 0) { z.atordit -= dt; z.estat = 'camina'; z.v = 0; continue; }

    // Tria objectiu entre jugadors i pacients al llit: el més proper, però els jugadors
    // (que fan soroll i es mouen) pesen més que un pacient quiet.
    let prop = null;
    for (const o of objectius) {
      const d = Math.hypot(o.x - z.x, o.z - z.z);
      // Qui l'ha atret el segueix una estona (si no, el zombi tornaria al pacient en cinc passes).
      const score = d - (z.persegueix && z.target === o.rol ? PEGAJOS : 0);
      if (!prop || score < prop.score) prop = { ...o, d, score };
    }
    for (const f of pacients) {
      const d = Math.hypot(f.x - z.x, f.z - z.z);
      if (!prop || d + PES_PACIENT < prop.score) prop = { ferit: f.id, x: f.x, z: f.z, d, score: d + PES_PACIENT };
    }
    if (prop) {
      const detecta = prop.d <= (z.boss ? VISIO_BOSS : VISIO) + infeccio.mod(p, z).visio && P.veu(z, prop);
      if (detecta || (prop.rol && prop.d <= OIT)) {
        z.persegueix = true;
        z.perduT = 0;
        z.target = prop.rol || null;
        z.tFerit = prop.ferit || null;
      } else if (z.persegueix) {
        z.perduT += dt;
        if (z.perduT > OBLIDA_T || prop.d > OBLIDA_DIST) z.persegueix = false;
      }
    } else {
      z.persegueix = false;
    }

    if (!z.persegueix || !prop) {
      z.tFerit = null;
      z.ruta = z.estat === 'persegueix' || z.estat === 'ataca' ? [] : z.ruta;
      patrulla(p, z, dt);
      continue;
    }

    // Persegueix el que tingui més a prop (que pot ser un altre que el de fa un moment).
    z.target = prop.rol || null;
    z.tFerit = prop.ferit || null;
    // Mira cap a l'objectiu només si el veu de prop; si no, cap on camina (per portes i passadissos).
    const veu = prop.d <= 5 && P.veu(z, prop);
    if (veu || prop.d <= c.abast) z.rot = Math.atan2(prop.x - z.x, prop.z - z.z);
    if (prop.d <= c.abast && P.veu(z, prop)) {
      z.v = 0;
      if (z.estat !== 'ataca') { z.estat = 'ataca'; z.cd = Math.min(z.cd, 0.4); }
      z.cd -= dt;
      if (z.cd <= 0) {
        z.cd = c.cadencia;
        if (prop.ferit) {
          nit.feriFerit(p, p.ferits.find((f) => f.id === prop.ferit), c.dany, t);
          const f = p.ferits.find((q) => q.id === prop.ferit);
          if (f && (f.mort || f.curat_per)) pacients.splice(pacients.findIndex((q) => q.id === prop.ferit), 1);
        } else {
          nit.fesMal(p, prop.rol, c.dany, 'zombi', t, { x: z.x, z: z.z });
          // Si ha mort, no el seguirà.
          if (!p.jugs[prop.rol].viu) objectius.splice(objectius.findIndex((o) => o.rol === prop.rol), 1);
        }
      }
      continue;
    }
    z.estat = 'persegueix';
    z.repath -= dt;
    if (z.repath <= 0 || !z.ruta.length) {
      z.ruta = P.cami(z, prop).punts;
      z.repath = 0.5;
    }
    const m = camina(z, c.vel_persegueix * dt * objectes.factorZombi(p, z, t) * infeccio.mod(p, z).vel * erratic(z, t)); // llanterna: -50 %; sala infectada: +
    z.v = m / dt;
    if (!veu && z.dirMov != null) z.rot = z.dirMov;
    controlaEncallat(p, z, true, dt);
  }
  // Els zombis normals morts desapareixen.
  p.zombis = p.zombis.filter((z) => !(z.estat === 'mort' && !z.boss && z.mortT > 6));
}

/** Fa avançar els zombis fins al segon `t` de la nit, en passos fixos. */
function avanca(p, t) {
  if (!p.zombis.length) { p.zt = t; return; }
  let n = 0;
  if (t - p.zt > 6) p.zt = t - 6; // després d'una dormida llarga, no es recupera tot
  while (p.zt + PAS <= t + 1e-9 && n++ < 60) {
    p.zt += PAS;
    pas(p, PAS);
  }
}

/**
 * Un tret des de `pos` en la direcció unitària (ux, uz). Fa mal al primer
 * zombi que el raig toca (radi segons el tipus), si no hi ha cap paret pel mig.
 */
function tret(p, rol, pos, ux, uz, dany, t) {
  const abast = nit.CFG.pistola.abast;
  const lliure = P.llargLliure({ x: pos.x, z: pos.z }, ux, uz, abast);
  let millor = null;
  for (const z of p.zombis) {
    if (z.estat === 'mort') continue;
    const rx = z.x - pos.x;
    const rz = z.z - pos.z;
    const along = rx * ux + rz * uz;
    if (along < 0 || along > lliure) continue;
    const perp = Math.abs(rx * uz - rz * ux);
    if (perp > cfgDe(z).radi + nit.CFG.pistola.radi_extra) continue;
    if (!millor || along < millor.along) millor = { z, along };
  }
  if (!millor) return { zombi: null, mort: false };
  const z = millor.z;
  z.vida -= dany;
  z.persegueix = true;
  z.perduT = 0;
  z.target = rol;
  let mort = false;
  if (z.vida <= 0) {
    z.vida = 0;
    z.estat = 'mort';
    z.mortT = 0;
    z.ruta = [];
    mort = true;
    p.jugs[rol].nitStats.zombisMorts++;
  }
  return { zombi: z.id, mort };
}

module.exports = { factorGent, escala, iniciaNit, avanca, converteix, reforsos, tret, PAS, nou, origenLluny };
