/**
 * Els tres companys que porta la màquina (sense cap model de llenguatge).
 * ======================================================================
 *
 * Caminen per l'hospital de debò (graf de portes de `planta.js`) i juguen
 * el flux de les quatre nits:
 *
 *   · Nits 1-3: curen (primer els roigs), miren els llits per descobrir
 *     infectats i, si veuen un zombi, FUGEN. La infermeria reanima els morts;
 *     la comunicació atordeix zombis amb el crit.
 *   · Nit 4: busquen una pistola, la recullen i disparen al zombi zero
 *     (i als que s'interposen), reculant si els tenen a sobre.
 *
 * Tot és un agent de tota la vida —mira què hi ha, tria, hi va— i per això
 * funciona sense xarxa i en mil·lisegons.
 */

'use strict';

const nit = require('./nit');
const P = require('./planta');
const infeccio = require('./infeccio');
const { LIMITS, PASSADISSOS, PORTES, ZONES, dins, zonesDe, aTerra, cami, metres, salaDe, veu } = P;

/** Metres per segon. Una mica més lents que el jugador. */
const VELOCITAT = 3.4;

/** Noms de les persones, que un càrrec no és ningú. */
const PERSONES = {
  direccio: 'Núria',
  infermeria: 'Oriol',
  logistica: 'Imma',
  comunicacio: 'Èlia',
};

/** On comença cadascú: a la seva zona. */
const CASA = nit.INICI;

/** Fins on arriba la vista d'un company per als ferits (16 m: una sala i mitja). */
const VISTA = 16;

/** A quants metres del llit es planta per fer-hi la feina. */
const AL_COSTAT = 1.3;

/** Quantes coses lliures fa un company bo abans de mirar un llit a l'atzar. */
const MIRA_CADA = 1;

/** Què fa abans de tornar a decidir, en segons. */
const PENSA = 1.5;

/**
 * Els números que es poden tocar des de les proves per mesurar l'equilibri.
 * Al joc no els toca ningú.
 */
const AJUST = {
  miraCada: MIRA_CADA,
  pensa: PENSA,
  vista: VISTA,
  // Puntaria: desviació (radians) del tret. 0,05 rad ~ 3 graus.
  punteria: 0.055,
  // A quina distància de zombi normal comença a fugir un desarmat.
  fuig: 7,
  // Distància a la qual intenta dispar al boss.
  distDispar: 11,
  // Si el zombi és més a prop d'això, recula mentre dispara.
  recula: 6.5,
  // Segons de reacció abans de disparar a un zombi nou.
  reaccio: 0.4,
};

function creaCap(rol) {
  return {
    rol,
    nom: PERSONES[rol],
    ...CASA[rol],
    objectiu: null, // { id, que: 'mirar'|'curar'|'passar'|'pistola'|'fugir'|'cap', x, z }
    ruta: null,
    fent: null, // { que, id, fins }
    sap: {}, // id de ferit -> { real, infectat }
    ignora: {},
    perDir: [],
    spawnId: 0,
    cadencia: -Infinity,
  };
}

const vius = (p, caps) => caps.filter((c) => p.jugs[c.rol].viu);

const disponible = (cap, f, t) => !(cap.ignora[f.id] > t);

/** Una sala on fer ronda: la que té menys companys a prop. */
function salaDeRonda(p, caps, cap, t) {
  const meva = Object.keys(LIMITS).find((id) => dins(LIMITS[id], cap.x, cap.z));
  const altres = vius(p, caps).filter((c) => c !== cap);
  const ob = nit.obertes(p);
  let millor = null;
  for (const [id, [x0, x1, z0, z1]] of Object.entries(LIMITS)) {
    if (id === meva || !ob.includes(id) || infeccio.nivellSala(p, id) >= 3) continue;
    if ((cap.rondes?.[id] ?? -Infinity) > t - 40) continue;
    const c = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    const companys = altres.map((o) => o.objectiu || o);
    const lluny = Math.min(40, ...companys.map((o) => Math.hypot(o.x - c.x, o.z - c.z)));
    const cost = metres(cap, c);
    const soroll = ((t * 31 + cap.rol.length * 17 + id.length * 7) % 10) / 10;
    const punts = lluny - cost * 0.35 + soroll * 4;
    if (!millor || punts > millor.punts) millor = { id, c, punts };
  }
  if (!millor) {
    cap.rondes = {};
    return null;
  }
  cap.rondes = { ...(cap.rondes || {}), [millor.id]: t };
  return { que: 'passar', sala: millor.id, x: millor.c.x + 1.5, z: millor.c.z - 1.5 };
}

/** El vermell (o infectat conegut) a què ha d'anar, si n'hi ha cap. */
function urgent(p, cap, t, aLaVista, dist) {
  const urgents = aLaVista.filter((f) => {
    const s = cap.sap[f.id];
    if (s) return s.real === 'roig' || s.infectat;
    return f.fitxa === 'roig';
  });
  if (!urgents.length) return null;
  const queda = (f) => f.entra + f.aguanta - t;
  const aTemps = urgents.filter((f) => dist(f) / VELOCITAT + nit.duradaCurar(cap.rol, p) < queda(f));
  const f = (aTemps.length ? aTemps : urgents).sort((a, b) => dist(a) - dist(b))[0];
  return { id: f.id, que: 'curar', x: f.x, z: f.z };
}

function aLaVistaDe(p, cap, t, agafats) {
  const tots = nit.alLlit(p, t).filter((f) => !agafats.has(f.id) && disponible(cap, f, t) && !infeccio.evita(p, f));
  const m = new Map();
  const dist = (f) => {
    if (!m.has(f.id)) m.set(f.id, metres(cap, f));
    return m.get(f.id);
  };
  const aLaVista = tots.filter((f) => Math.hypot(f.x - cap.x, f.z - cap.z) <= AJUST.vista);
  return { tots, aLaVista, dist };
}

/**
 * Objectius privats dels bots (server/objectius.js): la LOGÍSTICA va a buscar
 * farmacioles i sedants per acabar amb sobrants, i la COMUNICACIÓ va a buscar la ràdio.
 */
function objecteDesitjat(p, cap) {
  const tipus = cap.rol === 'logistica' ? ['farmaciola', 'sedant'] : cap.rol === 'comunicacio' ? ['radio'] : null;
  if (!tipus || !p.obj) return null;
  const O = require('./objectes');
  const inv = O.inventariDe(p, cap.rol) || [];
  const te = inv.filter((s) => tipus.includes(s.tipus)).reduce((a, s) => a + (s.n || 1), 0);
  if (te >= (cap.rol === 'logistica' ? 4 : 1)) return null;
  let millor = null;
  for (const i of p.obj.items) {
    if (!tipus.includes(i.tipus) || (i.tancat && !p.obj.oberts.includes(i.moble))) continue;
    const d = metres(cap, i);
    if (d < 40 && (!millor || d < millor.d)) millor = { i, d };
  }
  return millor ? { que: 'passar', x: millor.i.x, z: millor.i.z } : null;
}

/** Tria feina amb ferits (nits 1-3). */
function triaFerits(p, cap, t, agafats, caps) {
  const { aLaVista, dist } = aLaVistaDe(p, cap, t, agafats);
  const greu = urgent(p, cap, t, aLaVista, dist);
  if (greu) return greu;

  cap.lliures = (cap.lliures || 0) + 1;
  if (cap.lliures % 2 === 1) {
    const it = objecteDesitjat(p, cap);
    if (it) return it;
  }
  if (cap.lliures % AJUST.miraCada === 0) {
    const perMirar = aLaVista
      .filter((f) => !cap.sap[f.id])
      .sort((a, b) => dist(a) - dist(b))[0];
    if (perMirar && dist(perMirar) < 22) return { id: perMirar.id, que: 'mirar', x: perMirar.x, z: perMirar.z };
  }
  // Res urgent: cura el més proper (ja que no té res millor a fer).
  const qualsevol = aLaVista
    .filter((f) => f.real !== 'verd' || cap.sap[f.id])
    .sort((a, b) => dist(a) - dist(b))[0];
  if (qualsevol && dist(qualsevol) < 14 && cap.lliures % 2 === 0) {
    return { id: qualsevol.id, que: 'curar', x: qualsevol.x, z: qualsevol.z };
  }
  return salaDeRonda(p, caps, cap, t);
}

/* ============================================================== zombis */

const zombisVius = (p) => p.zombis.filter((z) => z.estat !== 'mort');

/** El zombi que amenaça aquest company ara mateix (a prop i amb camí obert). */
function amenaca(p, cap) {
  let millor = null;
  for (const z of zombisVius(p)) {
    if (z.naix > 0) continue;
    const d = Math.hypot(z.x - cap.x, z.z - cap.z);
    const llindar = z.boss ? AJUST.fuig + 3 : AJUST.fuig;
    if (d > llindar + 2) continue;
    if (d > 3 && !veu(z, cap)) continue;
    if (!millor || d < millor.d) millor = { z, d };
  }
  return millor;
}

/** El punt segur: la sala/passadís més lluny dels zombis, sense gaire camí. */
function puntDeFugida(p, cap) {
  const zs = zombisVius(p);
  let millor = null;
  const candidats = [
    ...Object.entries(LIMITS).filter(([id]) => nit.obertes(p).includes(id)).map(([id, [x0, x1, z0, z1]]) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 })),
    ...Object.values(PASSADISSOS).map(([x0, x1, z0, z1]) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 })),
  ];
  for (const c of candidats) {
    const dz = Math.min(60, ...zs.map((z) => Math.hypot(z.x - c.x, z.z - c.z)));
    const cost = metres(cap, c);
    // No cap a on hi ha un zombi més a prop que jo.
    const dmeu = Math.hypot(cap.x - c.x, cap.z - c.z);
    if (dz < dmeu * 0.8) continue;
    const punts = dz * 1.0 - cost * 0.3;
    if (!millor || punts > millor.punts) millor = { ...c, punts };
  }
  return millor ? { x: millor.x, z: millor.z } : null;
}

/** Disparar al zombi triat (amb la dispersió pròpia d'un bot). */
function dispara(p, cap, objectiu, t, quan) {
  const j = p.jugs[cap.rol];
  if (!j.pistola || j.pistola.municio <= 0) return false;
  if (t - cap.cadencia < nit.CFG.pistola.cadencia + 0.05) return false;
  // Esperar un moment abans del primer tret contra un zombi nou.
  cap.veuDes = cap.veuDes || {};
  if (cap.veuDes[objectiu.id] == null) cap.veuDes[objectiu.id] = t;
  if (t - cap.veuDes[objectiu.id] < AJUST.reaccio) return false;
  const dx = objectiu.x - cap.x;
  const dz = objectiu.z - cap.z;
  const ang = Math.atan2(dz, dx) + (p.rng() + p.rng() + p.rng() - 1.5) * 2 * AJUST.punteria;
  const r = nit.dispara(p, cap.rol, { dx: Math.cos(ang), dz: Math.sin(ang) }, { x: cap.x, z: cap.z }, quan);
  if (r.ok) cap.cadencia = t;
  return !!r.ok;
}

/** Nit 4: què fa un company amb pistola o sense. Torna un objectiu o null. */
function triaCombat(p, cap, t, quan) {
  const j = p.jugs[cap.rol];
  const armat = j.pistola && j.pistola.municio > 0;
  if (!armat) {
    // Anar a la pistola més propera (amb bales).
    const pistola = [...p.pistoles]
      .map((g) => ({ g, d: metres(cap, g) }))
      .sort((a, b) => a.d - b.d)[0];
    if (pistola) return { que: 'pistola', id: pistola.g.id, x: pistola.g.x, z: pistola.g.z };
    return null;
  }
  const zs = zombisVius(p).filter((z) => z.naix <= 0);
  const boss = zs.find((z) => z.boss);
  // El que té davant amb línia de tret, el més proper; el boss si és a abast.
  const alAbast = zs
    .filter((z) => Math.hypot(z.x - cap.x, z.z - cap.z) <= AJUST.distDispar + (z.boss ? 4 : 0) && veu(cap, z))
    .sort((a, b) => (a.boss ? -1 : 0) - (b.boss ? -1 : 0) || Math.hypot(a.x - cap.x, a.z - cap.z) - Math.hypot(b.x - cap.x, b.z - cap.z));
  if (alAbast.length) return { que: 'dispara', objectiu: alAbast[0] };
  if (boss) return { que: 'caca', id: boss.id, x: boss.x, z: boss.z };
  return null;
}

/* ================================================================== pas */

function novaRonda(p, caps) {
  for (const cap of caps) reinicia(cap);
}

/** Canvia de mode (fuig, caça, pistola...): el camí d'un mode no serveix per a un altre. */
function mode(cap, m) {
  if (cap.mode !== m) {
    cap.mode = m;
    cap.ruta = null;
    cap.repath = 0;
    if (m !== 'feina') cap.objectiu = null;
  }
}

function reinicia(cap) {
  cap.mode = null;
  cap.objectiu = null;
  cap.ruta = null;
  cap.fent = null;
  cap.ignora = {};
  cap.rondes = {};
  cap.quiet = null;
  cap.pensaFins = null;
  cap.sap = {};
  cap.veuDes = {};
  cap.fugirFins = null;
}

function deixa(cap, agafats, t, castig = 0) {
  if (cap.objectiu?.id) {
    agafats.delete(cap.objectiu.id);
    if (castig) cap.ignora[cap.objectiu.id] = t + castig;
  }
  cap.objectiu = null;
  cap.ruta = null;
}

function camina(cap, metresTic) {
  let queden = metresTic;
  while (queden > 0 && cap.ruta?.length) {
    const seg = cap.ruta[0];
    const dx = seg.x - cap.x;
    const dz = seg.z - cap.z;
    const d = Math.hypot(dx, dz);
    if (d <= queden) {
      cap.x = seg.x;
      cap.z = seg.z;
      queden -= d;
      cap.ruta.shift();
    } else {
      cap.x += (dx / d) * queden;
      cap.z += (dz / d) * queden;
      queden = 0;
    }
  }
}

function puntDeFeina(cap, obj) {
  const r = cami(cap, obj);
  const pts = r.punts;
  const ultim = pts[pts.length - 1];
  const abans = pts.length > 1 ? pts[pts.length - 2] : { x: cap.x, z: cap.z };
  const dx = abans.x - ultim.x;
  const dz = abans.z - ultim.z;
  const d = Math.hypot(dx, dz);
  if (['mirar', 'curar'].includes(obj.que) && d > AL_COSTAT) {
    pts[pts.length - 1] = { x: ultim.x + (dx / d) * AL_COSTAT, z: ultim.z + (dz / d) * AL_COSTAT };
  } else if (['mirar', 'curar'].includes(obj.que)) {
    pts.pop();
  }
  return pts;
}

/**
 * Un pas de rellotge. `altres` són les persones de debò ({ rol, x, z }): ja
 * no fan falta per res, es manté la signatura.
 */
function pas(p, caps, dt, quan = Date.now(), altres = []) {
  if (p.fase !== 'nit') return;
  P.fixa(nit.obertes(p));
  const t = nit.tf(p, quan);
  const agafats = new Set(caps.filter((c) => c.objectiu?.id && c.objectiu.que !== 'pistola').map((c) => c.objectiu.id));

  for (const cap of caps) {
    const j = p.jugs[cap.rol];
    // Ha reaparegut (o comença la nit): torna a casa i oblida el que feia.
    if (cap.spawnId !== j.spawnId) {
      cap.spawnId = j.spawnId;
      reinicia(cap);
      Object.assign(cap, aTerra(j.spawn.x, j.spawn.z));
    }
    if (!j.viu) { cap.fent = null; cap.objectiu = null; cap.ruta = null; continue; }
    if (cap.sitFeina) continue; // fa una situació de la nit (server/situacions-nit.js)

    const amen = amenaca(p, cap);
    const armat = j.pistola && j.pistola.municio > 0;

    // La comunicació crida si el té a sobre.
    if (cap.rol === 'comunicacio' && amen && amen.d < 5.5 && !armat) {
      const r = nit.habilitat(p, cap.rol, quan);
      if (r.ok) diu(cap, 'Eh, eh! Per aquí!');
    }

    // DEFENSA DELS PACIENTS: un zombi que mossega un llit és prioritat.
    const atacants = zombisVius(p).filter((z) => z.tFerit && z.estat === 'ataca');
    if (atacants.length) {
      const zp = atacants
        .map((z) => ({ z, d: Math.hypot(z.x - cap.x, z.z - cap.z) }))
        .sort((a, b) => a.d - b.d)[0];
      // Armat: dispara a qui mossega el pacient (si el veu i és a l'abast).
      if (armat && zp.d <= AJUST.distDispar + 4 && veu(cap, zp.z)) {
        cap.fent = null;
        mode(cap, 'dispara');
        dispara(p, cap, zp.z, t, quan);
        continue;
      }
      // El crit de la comunicació atordeix el zombi i li dona temps al pacient.
      if (cap.rol === 'comunicacio' && zp.d <= nit.CFG.radiDistraccio - 1) {
        const r = nit.habilitat(p, cap.rol, quan);
        if (r.ok) diu(cap, 'Aquí! Deixa el pacient!');
      }
      // Desarmat: el més proper fa de ham i se l'emporta (el zombi prefereix qui es mou a prop).
      const hiHaPistoles = p.nit === 4 && p.pistoles.length > 0;
      const lliures = vius(p, caps).filter((c) => !(p.jugs[c.rol].pistola?.municio > 0));
      const elMesProper = lliures
        .sort((a, b) => Math.hypot(a.x - zp.z.x, a.z - zp.z.z) - Math.hypot(b.x - zp.z.x, b.z - zp.z.z))[0] === cap;
      if (!armat && !hiHaPistoles && elMesProper && zp.d < 32) {
        cap.fent = null;
        mode(cap, 'distreu');
        if (zp.d > 3.2) {
          cap.repath = (cap.repath ?? 0) - dt;
          if (cap.repath <= 0 || !cap.ruta?.length) { cap.ruta = cami(cap, zp.z).punts; cap.repath = 0.7; }
          camina(cap, VELOCITAT * dt);
        }
        continue;
      }
    }

    // Armat fora de la nit 4 (pistoles d'objectes): dispara als zombis a l'abast.
    if (p.nit < 4 && armat) {
      const z = zombisVius(p)
        .filter((q) => q.naix <= 0 && Math.hypot(q.x - cap.x, q.z - cap.z) <= AJUST.distDispar && veu(cap, q))
        .sort((a, b) => Math.hypot(a.x - cap.x, a.z - cap.z) - Math.hypot(b.x - cap.x, b.z - cap.z))[0];
      if (z) {
        cap.fent = null;
        mode(cap, 'dispara');
        dispara(p, cap, z, t, quan);
        if (amen && amen.d < AJUST.recula) fuig(p, cap, dt, t, amen);
        continue;
      }
    }

    // Nit 4: combat.
    if (p.nit === 4) {
      // Una pistola al terra a prop (2,5 m) es pren sempre.
      let c = triaCombat(p, cap, t, quan);
      // Objectiu privat de la DIRECCIÓ: abans que caçar el zombi zero, els pacients vius (si no hi ha cap zombi a prop).
      if (cap.rol === 'direccio' && c && c.que === 'caca' && !amen && nit.alLlit(p, t).length) c = null;
      if (c?.que === 'dispara') {
        cap.fent = null;
        mode(cap, 'dispara');
        const ok = dispara(p, cap, c.objectiu, t, quan);
        // Mentre dispara, recula si el té a sobre; si no, es queda.
        void ok;
        if (amen && amen.d < AJUST.recula) fuig(p, cap, dt, t, amen);
        continue;
      }
      if (c?.que === 'pistola') {
        cap.fent = null;
        mode(cap, 'pistola');
        const g = p.pistoles.find((q) => q.id === c.id);
        if (g && Math.hypot(g.x - cap.x, g.z - cap.z) <= nit.ABAST_PISTOLA - 0.3) {
          nit.agafaPistola(p, cap.rol, g.id, { x: cap.x, z: cap.z }, quan);
          cap.objectiu = null; cap.ruta = null;
      continue;
        }
        if (amen && amen.d < AJUST.fuig) { fuig(p, cap, dt, t, amen); continue; }
        if (!cap.objectiu || cap.objectiu.id !== c.id) {
          cap.objectiu = { que: 'pistola', id: c.id, x: g.x, z: g.z };
          cap.ruta = cami(cap, g).punts;
        }
        camina(cap, VELOCITAT * dt);
        continue;
      }
      if (c?.que === 'caca') {
        cap.fent = null;
        mode(cap, 'caca');
        if (amen && amen.d < AJUST.recula + 1) { fuig(p, cap, dt, t, amen); continue; }
        cap.repath = (cap.repath ?? 0) - dt;
        if (cap.repath <= 0 || !cap.ruta?.length) { cap.ruta = cami(cap, c).punts; cap.repath = 1; }
        camina(cap, VELOCITAT * dt);
        continue;
      }
      // Sense pistola ni objectiu: fuig si cal; si hi ha ferits, els atén; si no, es reparteix.
      if (amen && amen.d < AJUST.fuig) { fuig(p, cap, dt, t, amen); continue; }
      if (!nit.alLlit(p, t).length) {
        repartit(p, caps, cap, dt, t);
        continue;
      }
    }

    // Nits 1-3: fuig.
    if (amen && amen.d < AJUST.fuig) {
      cap.fent = null;
      fuig(p, cap, dt, t, amen);
      if (cap.objectiu?.id) agafats.delete(cap.objectiu.id);
      continue;
    }
    // Reanimar un company mort (infermeria).
    if (cap.rol === 'infermeria' && j.habilitatNit !== p.nit) {
      const mort = nit.ROLS.map((r) => p.jugs[r]).find((o) => !o.viu && o.cos);
      if (mort) {
        const lluny = Math.hypot(mort.cos.x - cap.x, mort.cos.z - cap.z);
        const perill = zombisVius(p).some((z) => Math.hypot(z.x - mort.cos.x, z.z - mort.cos.z) < 7);
        if (!perill) {
          cap.fent = null;
          mode(cap, 'reanima');
          if (lluny <= nit.ABAST - 0.8) { nit.habilitat(p, cap.rol, quan); cap.objectiu = null; cap.ruta = null; continue; }
          cap.objectiu = { que: 'passar', x: mort.cos.x, z: mort.cos.z };
          cap.ruta = cami(cap, mort.cos).punts;
          camina(cap, VELOCITAT * dt);
      continue;
        }
      }
    }

    // Ja no fuig: oblida el punt de fugida.
    if (cap.objectiu && ['fugir', 'pistola', 'caca'].includes(cap.objectiu.que)) {
      cap.objectiu = null;
      cap.ruta = null;
      cap.fugirFins = null;
    }

    mode(cap, 'feina');

    // Està fent una cosa.
    if (cap.fent) {
      if (t < cap.fent.fins) { continue; }
      acaba(p, caps, cap, t, quan, agafats);
      continue;
    }

    // Si fa ronda o mira i apareix un greu, hi va.
    if (cap.objectiu && cap.objectiu.que !== 'curar') {
      const lliures = new Set([...agafats].filter((id) => id !== cap.objectiu.id));
      const { aLaVista, dist } = aLaVistaDe(p, cap, t, lliures);
      const ara = urgent(p, cap, t, aLaVista, dist);
      if (ara) {
        deixa(cap, agafats, t);
        cap.objectiu = ara;
        agafats.add(ara.id);
      }
    }

    if (!cap.objectiu && t < (cap.pensaFins ?? -Infinity)) { continue; }
    if (!cap.objectiu) {
      cap.objectiu = triaFerits(p, cap, t, agafats, caps);
      if (cap.objectiu?.id) agafats.add(cap.objectiu.id);
    }
    if (!cap.objectiu) { continue; }

    const f = cap.objectiu.id ? p.ferits.find((x) => x.id === cap.objectiu.id) : null;
    if (cap.objectiu.id && (!f || f.curat_per || f.mort || f.convertit || f.nit !== p.nit)) {
      deixa(cap, agafats, t);
      continue;
    }
    if (!cap.ruta) cap.ruta = puntDeFeina(cap, cap.objectiu);

    const x0 = cap.x;
    const z0 = cap.z;
    camina(cap, VELOCITAT * dt);
    if (cap.ruta.length) {
      if (Math.hypot(cap.x - x0, cap.z - z0) < 0.01) {
        cap.quiet = cap.quiet ?? t;
        if (t - cap.quiet >= 3) deixa(cap, agafats, t, 10);
      } else cap.quiet = null;
      continue;
    }
    cap.quiet = null;

    if (cap.objectiu.que === 'passar') {
      deixa(cap, agafats, t);
      cap.pensaFins = t + AJUST.pensa;
      continue;
    }
    const segons = cap.objectiu.que === 'curar' ? nit.duradaCurar(cap.rol, p) : nit.DURADA[cap.objectiu.que] || 2;
    cap.fent = { que: cap.objectiu.que, id: f.id, fins: t + segons };
  }
  // On és cadascú, cada tic: els zombis i el client ho llegeixen de p.pos.
  for (const cap of caps) if (p.jugs[cap.rol].viu) onSoc(p, cap, quan);
}

/** Reporta la posició (el client i els zombis la llegeixen de `p.pos`). */
function onSoc(p, cap, quan) {
  nit.onSoc(p, cap.rol, cap.x, cap.z, salaDe(cap.x, cap.z), quan);
}

/** Fuig d'un zombi: camina cap al punt segur. */
function fuig(p, cap, dt, t, amen) {
  mode(cap, 'fuig');
  if (!cap.fugirFins || t > cap.fugirFins || !cap.ruta?.length) {
    const d = puntDeFugida(p, cap);
    if (d) {
      cap.ruta = cami(cap, d).punts;
      cap.fugirFins = t + 2;
      cap.objectiu = { que: 'fugir', x: d.x, z: d.z };
    }
  }
  const velocitat = VELOCITAT * (cap.rol === 'logistica' ? 1.15 : 1);
  camina(cap, velocitat * dt);
  if (!cap.ruta?.length) { cap.objectiu = null; cap.fugirFins = null; }
}

/** Sense feina: es reparteix entre sales, lluny dels altres. */
function repartit(p, caps, cap, dt, t) {
  mode(cap, 'repartit');
  if (!cap.objectiu || !cap.ruta?.length) {
    cap.objectiu = salaDeRonda(p, caps, cap, t);
    if (cap.objectiu) cap.ruta = cami(cap, cap.objectiu).punts;
  }
  camina(cap, VELOCITAT * dt * 0.6);
  if (!cap.ruta?.length) cap.objectiu = null;
}

function diu(cap, text) {
  cap.perDir.push(text);
}

/** Ha acabat el que feia: se n'aplica el resultat. */
function acaba(p, caps, cap, t, quan, agafats) {
  const { que, id } = cap.fent;
  cap.fent = null;
  const f = p.ferits.find((x) => x.id === id);
  const on = { x: cap.x, z: cap.z };
  let r = { error: 'no hi és' };
  if (f && que === 'mirar') {
    r = nit.mira(p, cap.rol, id, on, quan);
    if (r.ok) {
      cap.sap[id] = { real: r.real, infectat: r.infectat };
      if (r.infectat) diu(cap, `Compte! ${f.sala_nom}: un pacient infectat (${f.nom}).`);
    }
  } else if (f && que === 'curar') {
    r = nit.cura(p, cap.rol, id, on, quan);
  }
  deixa(cap, agafats, t, r.ok ? 0 : 10);
  cap.pensaFins = t + AJUST.pensa;
}

module.exports = {
  AJUST, PERSONES, CASA, VELOCITAT, LIMITS, PASSADISSOS, PORTES, ZONES, VISTA, AL_COSTAT,
  creaCap, pas, tria: triaFerits, salaDe, cami, novaRonda, aTerra,
};
