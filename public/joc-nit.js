/* ==========================================================================
   CODI VERMELL — LA NIT, en primera persona
   --------------------------------------------------------------------------
   Hospital de nit, quatre de guàrdia, entren ferits. Quatre nits, quatre
   onades: cada una acaba amb una pantalla de resultats, i a la quarta hi ha
   el zombi zero. Regles al contracte (`docs/contracte-zombis.md`).

   Aquest fitxer és el bucle de joc: uneix el motor 3D (`motor3d.js`) amb
   l'estat que porta el servidor i dibuixa la pantalla. El flux és:

     cinematica  →  nit  →  resultats  →  cinematica  → … →  final

     · cinematica (`CinematicaNit`, a `cinematica.js`): tres plans de càmera
       amb el títol i el text de l'incident, veu en off i subtítols; ESPAI
       salta.
     · nit: es juga com sempre (mirar/curar ferits) amb els zombis i, a la
       quarta, les pistoles (`zombis.js`). Si et maten, càmera d'espectador
       fins que reapareixes.
     · resultats / final (`resultats.js`): què ha passat i què ha fet cadascú.

   TRAMPA QUE JA ENS HA COSTAT HORES: amb el punter capturat, el navegador
   congela `clientX/clientY` a zero i CAP clic del HUD arriba enlloc. Per
   això tot va amb tecles i cada botó porta la seva tecla escrita al damunt.
   L'únic clic que té sentit amb el punter capturat és disparar.

   Les peces que fan els altres (`minijocs.js`, `llits.js`) es carreguen si
   existeixen; si no, hi ha un succedani aquí dins amb el mateix contracte.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { Motor3D } from './motor3d.js';
import { INICI, SALES, zonaDe } from './mon.js';
import { so } from './so.js';
import { Zombis } from './zombis.js';
import { NitFalsa } from './nit-falsa.js';
import { CinematicaNit } from './cinematica.js';
import { pintaResultats, pintaFinal } from './resultats.js';
import { Inventari } from './inventari.js'; // objectes útils i inventari
import { SalesObertes } from './sales-obertes.js'; // sales tancades que es van obrint
import { GentReal } from './gent-real.js'; // la gent d'ambient amb els models nous
import { Terror } from './terror.js'; // hospital fosc de terror: llums que fallen i llanterna
import { Sang } from './sang.js'; // sang a la pantalla (no hi ha barra de vida)
import { Infeccio3D } from './infeccio3d.js'; // infecció de sales (inf3d)
import { sfx } from './sfx.js'; // efectes de so 3D (docs/sfx.md)
import { BandaSonora } from './banda-sonora.js'; // banda sonora adaptativa
import { MaPistola } from './ma-pistola.js'; // la mà que sosté la pistola
import { AvisMinijoc } from './avis-minijoc.js'; // avís de minijocs d'equip

/* --------------------------------------------------------------- constants */

/** Els tres colors de fitxa, en CSS i en hexadecimal per al 3D. */
const COLOR = { roig: '#ff4d5e', groc: '#ffd23f', verd: '#3ddc97' };
const HEX = { roig: 0xff4d5e, groc: 0xffd23f, verd: 0x3ddc97 };
const QUE_DIU = { roig: 'ROIG', groc: 'GROC', verd: 'VERD' };

/** Color de cada càrrec, per reconèixer els companys de lluny. */
const COLOR_ROL = {
  direccio: 0xff4d5e,
  infermeria: 0xff8a3d,
  logistica: 0xffd23f,
  comunicacio: 0x3ddc97,
};
const NOM_ROL = {
  direccio: 'DIRECCIÓ',
  infermeria: 'INFERMERIA',
  logistica: 'LOGÍSTICA',
  comunicacio: 'COMUNICACIÓ',
};
/** Els mateixos colors de COLOR_ROL, en CSS (`#rrggbb`), per a la pantalla final. */
const COLOR_ROL_CSS = Object.fromEntries(
  Object.entries(COLOR_ROL).map(([rol, hex]) => [rol, `#${hex.toString(16).padStart(6, '0')}`]),
);

/** El mateix abast que fa servir el servidor (`nit.js`). */
const ABAST = 4.5;

/**
 * Quant s'ha de mantenir la E per entendre que vols curar i no mirar.
 *
 * Tres-cents mil·lisegons és el llindar on un toc normal no et cura ningú
 * per error i, alhora, no has d'esperar-te a notar que «ja compta».
 */
const MANTE = 300;

/** Cada quant diem on som. Mig segon: és el que fa la foto de la reunió. */
const CADA_ONSOC = 500;
/** Cada quant demanem la vista. Més sovint que el batec del servidor no serveix. */
const CADA_VISTA = 700;

/* ------------------------------------------------------------------ ajudes */

const esc = (t) =>
  String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

/**
 * Els ajustos que toquen el joc: sensibilitat del ratolí, eix invertit i
 * sacsejada de càmera.
 *
 * Els escriu `menu.js` i es llegeixen d'aquí perquè el joc ha de poder
 * arrencar sol —en una pàgina de prova, sense menú— amb valors que ja
 * serveixin. Si la clau no hi és o està feta malbé, surt el d'abans: gir
 * ×1, sense invertir i amb sacsejada.
 */
function ajustosDesats() {
  const defecte = { sensibilitat: 1, invertirY: false, sacsejada: true };
  try {
    const c = JSON.parse(localStorage.getItem('codi-vermell-ajustos') || '{}');
    return {
      sensibilitat:
        typeof c.sensibilitat === 'number' && Number.isFinite(c.sensibilitat)
          ? Math.max(0.25, Math.min(3, c.sensibilitat))
          : 1,
      invertirY: c.invertirY === true,
      sacsejada: c.sacsejada !== false,
    };
  } catch {
    return defecte;
  }
}

/**
 * On cau una cosa respecte d'on mires.
 *
 * Torna l'angle en radians amb zero «just al davant» i positiu cap a la
 * dreta, que és el que necessita un `rotate()` de CSS per girar una fletxa.
 * El davant i la dreta surten del mateix conveni que `motor3d.mou()`: si
 * aquí es canviessin de signe, la fletxa portaria la gent a l'altra banda.
 */
function cap_on(x, z, gir, tx, tz) {
  const dx = tx - x;
  const dz = tz - z;
  const avant = dx * -Math.sin(gir) + dz * -Math.cos(gir);
  const dreta = dx * Math.cos(gir) + dz * -Math.sin(gir);
  return { angle: Math.atan2(dreta, avant), dist: Math.hypot(dx, dz) };
}

/**
 * El pròxim pacient que importa.
 *
 * Primer el que saps, després el que diu la fitxa, i a igualtat de gravetat
 * el més a prop. És a dir: un que has mirat i saps que és roig mana sobre un
 * que només ho diu la fitxa —perquè la fitxa pot estar falsejada— i un que
 * has mirat i és verd baixa al final de tot encara que la fitxa cridi roig.
 *
 * Aquesta funció és tota la interfície del joc. Si s'equivoca, el jugador
 * corre cap al llit que no toca i es mor algú a l'altra ala.
 */
function proximQueImporta(ferits, x, z) {
  const grau = { roig: 0, groc: 1, verd: 2 };
  let millor = null;
  for (const f of ferits) {
    const sabut = f.mirat && f.real ? f.real : null;
    // Nivell parell = ho saps de debò; senar = t'ho estàs creient.
    const nivell = grau[sabut || f.fitxa] * 2 + (sabut ? 0 : 1);
    const dist = Math.hypot(f.x - x, f.z - z);
    if (!millor || nivell < millor.nivell || (nivell === millor.nivell && dist < millor.dist)) {
      millor = { ferit: f, nivell, dist, color: sabut || f.fitxa, menteix: !!(sabut && sabut !== f.fitxa) };
    }
  }
  return millor;
}

/* =========================================================== S U C C E D A N I S
   El que falta mentre els altres no ho tinguin. Mateix contracte, de manera
   que el dia que apareguin els fitxers de debò no cal tocar res d'aquí sota.
   ============================================================================ */

/**
 * Una barra que s'omple. És el succedani de `minijocs.js`: no és cap minijoc
 * d'habilitat, només el temps que costa la cosa, perquè el que ha de quedar
 * clar és que mirar és barat i curar costa més.
 */
function barraSuccedani(arrel, { titol, detall, segons, color, mante }) {
  return new Promise((resolve) => {
    const n = document.createElement('div');
    n.className = 'nit-minijoc';
    n.innerHTML = `
      <b style="--c:${color || 'var(--nit-tinta)'}">${esc(titol)}</b>
      <span>${esc(detall || '')}</span>
      <div class="nit-barra"><i></i></div>
      <small>${mante ? 'No deixis anar la tecla' : 'ESC per deixar-ho'}</small>`;
    arrel.appendChild(n);
    const omple = n.querySelector('.nit-barra i');

    const inici = performance.now();
    let viu = true;
    let rellotge = null;
    const acaba = (ok) => {
      if (!viu) return;
      viu = false;
      clearTimeout(rellotge);
      removeEventListener('keydown', tecla);
      removeEventListener('keyup', amunt);
      n.remove();
      resolve(ok);
    };
    const tecla = (e) => { if (e.code === 'Escape') acaba(false); };
    // «Mantenir» vol dir mantenir: si deixes anar la tecla, es queda a mitges.
    const amunt = (e) => { if (mante && e.code === mante) acaba(false); };
    addEventListener('keydown', tecla);
    addEventListener('keyup', amunt);

    // El dibuix va amb fotogrames, però QUI DECIDEIX que s'ha acabat és un
    // rellotge. En un ordinador sense targeta gràfica el joc va a tres
    // fotogrames per segon i l'acció no s'acabava mai a temps: deixaves anar
    // la tecla al tercer segon i encara anava pel 80 %.
    rellotge = setTimeout(() => acaba(true), segons * 1000);
    const pas = () => {
      if (!viu) return;
      omple.style.width = `${Math.min(1, (performance.now() - inici) / (segons * 1000)) * 100}%`;
      requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  });
}

const minijocsSuccedani = {
  mirar: (arrel, { nom, sala }) =>
    barraSuccedani(arrel, { titol: 'MIRANT COM ESTÀ', detall: `${nom} · ${sala}`, segons: 2, mante: null }),
  curar: (arrel, { nom, sala, color }) =>
    barraSuccedani(arrel, {
      titol: 'ATENENT',
      detall: `${nom} · ${sala}`,
      segons: 3,
      color: COLOR[color] || null,
      mante: 'KeyE',
    }),
};

/**
 * Els llits, mentre no hi hagi `llits.js`.
 *
 * El que ha de quedar clar des de l'altra punta d'un passadís de setanta
 * metres és el COLOR DE LA FITXA, no el llit. Per això cada llit porta una
 * columna encesa al damunt: a quinze metres el llit és una taca grisa, i la
 * columna es veu igual. Sense això el jugador ha d'anar llit a llit amb la
 * fletxa i el joc es converteix en un passeig a cegues.
 */
class LlitsSuccedani {
  constructor(escena) {
    this.escena = escena;
    this.llits = new Map(); // id -> peces
    this.gent = new Map(); // rol -> peces
    this.g = {
      bastidor: new THREE.BoxGeometry(1.02, 0.42, 2.1),
      matalas: new THREE.BoxGeometry(0.96, 0.2, 1.98),
      cos: new THREE.BoxGeometry(0.72, 0.26, 1.42),
      cap: new THREE.SphereGeometry(0.17, 10, 8),
      fitxa: new THREE.BoxGeometry(0.5, 0.36, 0.05),
      far: new THREE.BoxGeometry(0.11, 1.5, 0.11),
      cos_rol: new THREE.CylinderGeometry(0.3, 0.34, 1.2, 10),
      cap_rol: new THREE.SphereGeometry(0.21, 10, 8),
    };
    this.m = {
      metall: new THREE.MeshLambertMaterial({ color: 0x8fa3ab }),
      llencol: new THREE.MeshLambertMaterial({ color: 0xd7e2e6 }),
      pell: new THREE.MeshLambertMaterial({ color: 0xc9a68c }),
    };
  }

  /** Sincronitza els llits amb els ferits que diu el servidor. */
  actualitza(ferits = []) {
    const hi_son = new Set();
    for (const f of ferits) {
      hi_son.add(f.id);
      const l = this.llits.get(f.id) || this.crea(f);
      l.dades = f;
      this.pinta(l);
    }
    // Qui ja no hi és, se n'ha anat (curat) o ha mort: fora de l'escena.
    for (const [id, l] of this.llits) {
      if (hi_son.has(id)) continue;
      this.escena.remove(l.grup);
      this.llits.delete(id);
    }
  }

  crea(f) {
    const grup = new THREE.Group();
    grup.position.set(f.x, 0, f.z);

    const bastidor = new THREE.Mesh(this.g.bastidor, this.m.metall);
    bastidor.position.y = 0.33;
    const matalas = new THREE.Mesh(this.g.matalas, this.m.llencol);
    matalas.position.y = 0.6;
    const cos = new THREE.Mesh(this.g.cos, this.m.llencol);
    cos.position.set(0, 0.81, 0.14);
    const cap = new THREE.Mesh(this.g.cap, this.m.pell);
    cap.position.set(0, 0.85, -0.82);

    const matFitxa = new THREE.MeshLambertMaterial({ emissiveIntensity: 1 });
    const fitxa = new THREE.Mesh(this.g.fitxa, matFitxa);
    fitxa.position.set(0, 0.52, 1.14);
    fitxa.rotation.x = -0.38;

    const matFar = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.85 });
    const far = new THREE.Mesh(this.g.far, matFar);
    far.position.set(0, 1.75, 1.14);

    grup.add(bastidor, matalas, cos, cap, fitxa, far);
    this.escena.add(grup);
    const l = { grup, far, matFitxa, matFar, dades: f, fase: Math.random() * 6.28 };
    this.llits.set(f.id, l);
    return l;
  }

  /**
   * La xapa diu el que diu la fitxa; la columna, el que SAPS.
   *
   * Quan has mirat un ferit i el que has vist no és el que diu la fitxa, la
   * columna es queda del color de debò. Així la mentida es veu de lluny
   * sense cap text, i no has de recordar de memòria quin llit era.
   */
  pinta(l) {
    const f = l.dades;
    const vist = f.mirat && f.real ? f.real : null;
    const xapa = HEX[f.fitxa] ?? 0x8899aa;
    const veritat = HEX[vist || f.fitxa] ?? xapa;
    l.matFitxa.color.setHex(xapa);
    l.matFitxa.emissive.setHex(xapa);
    l.matFar.color.setHex(veritat);
    l.matFar.emissive.setHex(veritat);
    l.menteix = !!(vist && vist !== f.fitxa);
  }

  /**
   * Què s'està fent en aquest llit ara mateix: «mirant», «curant», «fitxa»
   * o res. És el mateix vocabulari que `llits.js`, de manera que el dia que
   * hi sigui el client no canvia ni una crida.
   */
  marca(id, que) {
    const l = this.llits.get(id);
    if (!l) return;
    l.fent = que || null;
    this.pinta(l);
  }

  /** On és un company, i què hi fa. Qui està ajupit sobre una fitxa, es veu. */
  company(rol, x, z, fent) {
    if (x == null || z == null) return;
    let c = this.gent.get(rol);
    if (!c) {
      const grup = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({
        color: COLOR_ROL[rol] || 0xffffff,
        emissive: COLOR_ROL[rol] || 0xffffff,
        emissiveIntensity: 0.35,
      });
      const cos = new THREE.Mesh(this.g.cos_rol, mat);
      cos.position.y = 0.6;
      const cap = new THREE.Mesh(this.g.cap_rol, this.m.pell);
      cap.position.y = 1.4;
      grup.add(cos, cap);
      grup.position.set(x, 0, z);
      this.escena.add(grup);
      c = { grup, desti: { x, z }, ajupit: 0 };
      this.gent.set(rol, c);
    }
    // El servidor parla cada mig segon; si els poséssim de cop, es
    // teletransportarien. El destí es guarda i s'hi va caminant a `anima`.
    c.desti = { x, z };
    c.fent = fent || null;
    return c;
  }

  elDeDavant(posicio, gir) {
    let millor = null;
    for (const [id, l] of this.llits) {
      const dx = l.grup.position.x - posicio.x;
      const dz = l.grup.position.z - posicio.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 6.5) continue;
      const cos = dist < 0.01 ? 1 : (dx * -Math.sin(gir) + dz * -Math.cos(gir)) / dist;
      if (cos < 0.5) continue; // no el tens al davant, el tens de costat
      const punt = cos * 2 - dist / 6.5;
      if (!millor || punt > millor.punt) millor = { id, nom: l.dades.nom, dist, punt };
    }
    return millor ? { id: millor.id, nom: millor.nom, dist: millor.dist } : null;
  }

  anima(t, dt) {
    for (const l of this.llits.values()) {
      // La columna de la fitxa respira; la d'un que saps que menteix, batega.
      const f = l.fent ? 6 : l.menteix ? 2.6 : 0.9;
      l.far.position.y = 1.75 + Math.sin(t * f + l.fase) * 0.09;
      l.matFar.opacity = l.fent || l.menteix ? 0.55 + Math.abs(Math.sin(t * 3.4)) * 0.45 : 0.85;
    }
    for (const c of this.gent.values()) {
      const p = c.grup.position;
      const dx = c.desti.x - p.x;
      const dz = c.desti.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.02) {
        const avanca = Math.min(d, 4 * dt);
        p.x += (dx / d) * avanca;
        p.z += (dz / d) * avanca;
      }
      // Ajupit vol dir que està tocant alguna cosa d'un llit. És la prova que
      // es recorda a la reunió, i per això s'ha de veure.
      const desti = c.fent ? 1 : 0;
      c.ajupit += (desti - c.ajupit) * Math.min(1, dt * 6);
      c.grup.scale.y = 1 - c.ajupit * 0.35;
    }
  }

  buida() {
    for (const l of this.llits.values()) this.escena.remove(l.grup);
    for (const c of this.gent.values()) this.escena.remove(c.grup);
    this.llits.clear();
    this.gent.clear();
  }
}

/**
 * Carrega les peces dels altres si hi són.
 *
 * Un `import()` d'un fitxer que no existeix és un error de xarxa, no una
 * excepció que es pugui preveure: va embolicat d'un en un perquè si en falta
 * una, les altres dues s'aprofitin igual.
 */
async function carregaPeces() {
  const peces = { minijocs: minijocsSuccedani, Llits: LlitsSuccedani, propies: [] };
  try {
    const m = await import('./minijocs.js');
    if (m.mirar && m.curar) {
      peces.minijocs = { mirar: m.mirar, curar: m.curar };
      peces.propies.push('minijocs');
      full('minijocs.css');
    }
  } catch { /* encara no hi és: va amb el succedani */ }
  try {
    const m = await import('./llits.js');
    // `llits.js` no té full d'estil propi (dibuixa dins de l'escena 3D).
    // Demanar-l'hi era un 404 a cada partida.
    if (m.Llits) { peces.Llits = m.Llits; peces.propies.push('llits'); }
  } catch { /* idem */ }
  return peces;
}

/**
 * Cada peça porta el seu full d'estil i se'l penja ella mateixa.
 *
 * Qui munti la pàgina no ha de recordar quins fulls necessita el joc: si
 * demà apareix `llits.js` amb el seu CSS, es penja sol. Si el full no hi és
 * encara, el 404 no trenca res.
 */
function full(nom) {
  if (document.querySelector(`link[href="${nom}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = nom;
  document.head.appendChild(l);
}

/* ====================================================== E L   S E R V I D O R */

/**
 * Les crides al servidor, en un sol lloc.
 *
 * Els errors de regles (ets massa lluny, el llit és buit) tornen 409 amb el
 * motiu escrit en català: es poden ensenyar tal com arriben, i per això no es
 * llencen com a excepció sinó que es tornen com a `{error}`.
 */
class ApiNit {
  constructor(base = '') {
    this.base = base;
  }

  async post(ruta, cos) {
    try {
      const r = await fetch(`${this.base}/api/nit${ruta}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cos || {}),
      });
      const dades = await r.json().catch(() => ({}));
      return r.ok ? dades : { error: dades.error || `el servidor diu ${r.status}` };
    } catch {
      return { error: 'sense connexió amb el servidor' };
    }
  }

  async vista(codi, rol) {
    try {
      const r = await fetch(`${this.base}/api/nit?codi=${encodeURIComponent(codi)}&rol=${encodeURIComponent(rol)}`);
      const dades = await r.json().catch(() => ({}));
      return r.ok ? dades : { error: dades.error || `el servidor diu ${r.status}` };
    } catch {
      return { error: 'sense connexió amb el servidor' };
    }
  }
}

/* ====================================================== E L   B U C L E */

/* ====================================================== E L   B U C L E */

/**
 * En quina fase és la partida, tant si el servidor parla amb el contracte nou
 * (`fase`) com si encara és el vell (`estat`): així el joc no es trenca si
 * una peça va un pas per darrere.
 */
function faseDe(v) {
  if (!v) return 'nit';
  if (v.fase) return v.fase;
  if (v.estat === 'reunio') return 'resultats';
  return v.estat || 'nit';
}

/**
 * Les tecles de cada acció, de `Ajustos.tecla` (que deixa reassignar-les) i, si
 * el panell no ha carregat, les de sempre.
 */
const DEFECTE_TECLA = {
  endavant: 'KeyW', enrere: 'KeyS', esquerra: 'KeyA', dreta: 'KeyD', correr: 'ShiftLeft', saltar: 'Space',
  interactuar: 'KeyE', disparar: 'KeyF', habilitat: 'KeyQ', xat: 'KeyT', mapa: 'KeyN',
};
const tec = (accio) => (typeof window !== 'undefined' && window.Ajustos?.tecla?.(accio)) || DEFECTE_TECLA[accio];
/** Nom curt d'una tecla per escriure-la a la pantalla. */
const nomTecla = (c) => (typeof window !== 'undefined' && window.Ajustos?.nomTecla?.(c)) || String(c || '').replace(/^Key|^Digit/, '');
const MOVIMENT = ['endavant', 'enrere', 'esquerra', 'dreta', 'correr'];
/** La tecla que entén el motor (WASD i Maj) per a la que s'ha assignat a cada moviment. */
function canonMoviment(code) {
  for (const a of MOVIMENT) if (tec(a) === code) return DEFECTE_TECLA[a];
  // Una tecla de moviment per defecte que ara fa una altra cosa, no ha de moure.
  if (MOVIMENT.some((a) => DEFECTE_TECLA[a] === code)) return null;
  return code;
}

/** On neix (o reneix) el jugador: el que digui el servidor, o l'inici de sempre. */
function llocDe(v, rol) {
  const sp = v?.jo?.spawn;
  if (sp && Number.isFinite(sp.x) && Number.isFinite(sp.z)) return { x: sp.x, z: sp.z, gir: sp.gir ?? 0 };
  return INICI[rol] || { x: 0, z: 0, gir: 0 };
}

/** Els metres a partir dels quals un zombi ja «es nota» al costat. */
const ABAST_PISTOLA = 3.2;
/** Entre dos trets, per no buidar el carregador d'un clic mantingut. */
const CADENCIA = 380;
/** Quant dura el mareig vermell quan et peguen. */
const DURADA_DANY = 450;

export class JocNit {
  /**
   * @param {HTMLElement} arrel on es munta tot
   * @param {object} opcions {codi, rol, nom, base, falsa, nitPropia}
   */
  constructor(arrel, { codi, rol, nom, base = '', falsa = false, alMenu = null, nitPropia = null } = {}) {
    this.arrel = arrel;
    this.codi = codi;
    this.rol = rol;
    this.nom = nom;
    // Ganxo del menú (`menu.js`): si hi és, la pantalla de final ofereix
    // tornar-hi i la tecla M hi porta.
    this.alMenu = alMenu;
    // Els ajustos que es canvien des de la pausa viuen a `localStorage`; vegeu
    // `ajustosDesats`.
    this.ajustos = ajustosDesats();
    /* UNA NIT ESCRITA DE FORA, si ens la donen: ganxo del tutorial
       (`tutorial-nit.js`), un objecte que respon `vista()` i `post(ruta, cos)`
       igual que el servidor. El joc no sap que no hi ha servidor. */
    this.api = falsa || nitPropia ? null : new ApiNit(base);
    this.falsa = nitPropia || (falsa ? new NitFalsa({ rol }) : null);
    this.vista = null;
    this.fase = null;
    this.viu = false; // el bucle de dibuix és viu (NO és «el jugador és viu»)
    this.ocupat = null; // què estic fent ara (mirar/curar)
    this.escrivint = false;
    this.passesFetes = 0;
    this.jaCapturat = false;
    this.sordMirada = 0;
    this.ultim = {}; // el que ja hi ha escrit al HUD, per no reescriure-ho cada fotograma
    this.mort = false;
    this.reneixFins = 0;
    this.ultimTret = 0;
    this.vidaAbans = null;
    this.espectaIdx = 0;
    this.orbita = 0;
    this.seqDany = null;
    this.tremolor = 0;
    this.tapaMort = 0;
    this.pacAtacat = new Map();
    this.coopSeq = 0;
    this.coopCbs = new Set();
    this.llumK = 1;
    this.portesBloq = new Set();
  }

  /* --------------------------------------------------------------- muntatge */

  async munta() {
    this.peces = await carregaPeces();
    this.arrel.innerHTML = plantilla();
    this.arrel.classList.add('joc-nit');
    this.llenc = this.arrel.querySelector('.nit-llenc');
    this.capa = this.arrel.querySelector('.nit-capa');
    this.sang = new Sang(this.arrel.querySelector('.nit-sang'));

    this.motor = new Motor3D(this.llenc, this.rol, so);

    // Llum pròpia, perquè sense els objectes l'hospital es quedava negre (el
    // joc antic il·luminava cada sala amb una llum per objecte interactiu).
    // LES PORTES COMENCEN OBERTES: els zombis i els companys són del servidor
    // i caminen sense mirar-se cap porta; una porta tancada només frena TU.
    this.motor.obreTotesLesPortes();

    const escena = this.motor.escena;
    const ambient = new THREE.AmbientLight(0xb4c6d6, 1.9);
    escena.add(ambient);
    const zenit = new THREE.HemisphereLight(0xdcecf8, 0x394653, 1.5);
    zenit.position.set(0, 12, 0);
    escena.add(zenit);
    // Per apagar-los quan una situació deixa l'hospital a les fosques.
    this.llums = [[ambient, 0.4], [zenit, 0.3]];
    // Una porta encallada per una situació no s'obre amb la tecla.
    const accionaPorta = this.motor.accionaPorta.bind(this.motor);
    this.motor.accionaPorta = (porta) => {
      if (this.portesBloq.has(porta?.id) || this.portesTancades?.has(porta?.id)) {
        this.flaix('la porta no cedeix', 'mal');
        return;
      }
      accionaPorta(porta);
    };

    this.llits = new this.peces.Llits(escena);
    this.zombis = new Zombis(escena, this.motor.camera, so);
    sfx.enganxaZombis(this.zombis);
    this.maPistola = null; // 23/10: sense mà ni avantbraç, només la pistola enganxada a la càmera
    this.avisMinijoc = new AvisMinijoc(this.arrel);
    // ELS LLITS DE LA NIT TAMBÉ ATUREN: els porta `llits.js` i es passen al
    // motor en viu (vegeu les notes de l'historial d'aquest fitxer). La caixa
    // és la del llit més el pal del rètol als peus.
    this.motor.cossosVius = () => {
      const cossos = [];
      for (const l of this.llits.llits?.values?.() || []) {
        if (!Number.isFinite(l.x) || !Number.isFinite(l.z)) continue;
        const gir = l.grup?.rotation?.y || 0;
        const c = { x: l.x + 0.1 * Math.sin(gir), z: l.z + 0.1 * Math.cos(gir), ample: 1.65, fons: 3.6, alt: 0.95, baix: 0 };
        if (Math.abs(Math.sin(gir)) > 0.5) [c.ample, c.fons] = [c.fons, c.ample];
        cossos.push(c);
      }
      return cossos;
    };
    const i = INICI[this.rol] || { x: 0, z: 0, gir: 0 };
    this.motor.situa(i.x, i.z, i.gir);
    this.inv = await new Inventari(this).munta();
    this.inf3d = new Infeccio3D(this).munta();
    // La foscor de terror (terror.js) es nomes opcional (Ajustos > Foscor intensa, o ?terror=1): per defecte l'hospital es veu clar.
    let terrorOn = false;
    try { terrorOn = window.Ajustos?.get?.('terror') === true || new URLSearchParams(location.search).get('terror') === '1'; } catch { /* sense ajustos */ }
    this.terror = terrorOn ? new Terror(this).munta() : null;
    this.sales = new SalesObertes(this).munta();
    // La gent d'ambient amb GLB nous (gent-real.js) costa ~25 malles amb esquelet per persona: opcional (?gentreal=1).
    // Per defecte NOMES la figura d'abans (una sola per cap, mai les dues).
    let gentNova = false;
    try { gentNova = new URLSearchParams(location.search).get('gentreal') === '1'; } catch { /* res */ }
    if (gentNova) { this.gentReal = new GentReal(this); this.gentReal.munta(); }
    // La narració de l'inici de cada nit duplicava el subtítol de la cinemàtica: apagada la
    // primera vegada (es pot tornar a encendre als ajustos).
    try {
      if (!localStorage.getItem('codi-vermell-narracio-apagada')) {
        window.Ajustos?.set?.('narracioNit', false);
        localStorage.setItem('codi-vermell-narracio-apagada', '1');
      }
    } catch { /* sense emmagatzematge: queda com estava */ }

    this.arrel.querySelector('.nit-xat form').addEventListener('submit', (e) => {
      e.preventDefault();
      const camp = this.arrel.querySelector('.nit-xat input');
      const text = camp.value;
      camp.value = '';
      this.diu(text);
    });
    this.lligaControls();
    this.aplicaSacsejada();
    this.redimensiona();
    so.desperta();
    so.ambient();
    sfx.init();
    this.viu = true;
    BandaSonora.init?.();
    this.bucle();
    await this.refresca();
    this.rellotgeVista = setInterval(() => this.refresca(), CADA_VISTA);
    this.rellotgeOnSoc = setInterval(() => this.diguesOnSoc(), CADA_ONSOC);
    return this;
  }

  desmunta() {
    this.viu = false;
    clearInterval(this.rellotgeVista);
    clearInterval(this.rellotgeOnSoc);
    clearTimeout(this.tempsFlaix);
    clearTimeout(this.tempsPorta);
    clearTimeout(this.eEsperant);
    this.cine?.acaba?.();
    this.res = this.tanca(this.res);
    this.finalObert = this.tanca(this.finalObert);
    this.desllig?.();
    so.aturaAmbient();
    sfx.apagaTot();
    this.llits?.buida?.();
    this.zombis?.destrueix?.();
    this.inv?.desmunta();
    this.inf3d?.desmunta();
    this.motor?.render?.dispose?.();
    this.motor = null;
    document.exitPointerLock?.();
    // La classe se'n va amb el joc. `.joc-nit` és `position: fixed` i tapa la
    // pàgina sencera: si es quedés enganxada al node, qui torni al menú es
    // trobaria el menú dins d'una caixa fixa i sense desplaçament.
    this.arrel.classList.remove('joc-nit');
  }

  /* --------------------------------------------------------------- servidor */

  post(ruta, cos) {
    const complet = { codi: this.codi, rol: this.rol, ...cos };
    return this.falsa ? Promise.resolve(this.falsa.post(ruta, complet)) : this.api.post(ruta, complet);
  }

  async refresca() {
    const v = this.falsa ? this.falsa.vista() : await this.api.vista(this.codi, this.rol);
    // Mentre es canvia de partida hi ha peticions en camí que porten la nit
    // vella: si s'apliquessin, el joc tornava al principi tot sol.
    if (!this.viu || this.canviant) return;
    if (v.error) {
      this.flaix(v.error, 'mal');
      return;
    }
    this.aplica(v);
  }

  /** On soc. El servidor ho fa servir per als zombis i per comprovar abasts. */
  diguesOnSoc() {
    if (!this.motor || this.fase !== 'nit' || this.mort) return;
    const p = this.motor.camera.position;
    const zona = zonaDe(p.x, p.z);
    this.post('/onsoc', {
      x: Math.round(p.x * 10) / 10,
      z: Math.round(p.z * 10) / 10,
      sala: zona?.nom || 'PASSADÍS',
      fent: this.ocupat,
      // Alçada dels peus (salt): el servidor pot usar-la per esquivar un cop de zombi.
      alt: Math.round((this.motor.altura || 0) * 100) / 100,
    });
  }

  aplica(v) {
    const abans = this.vista;
    const faseAbans = this.fase;
    const fase = faseDe(v);
    this.sales?.aplica(v);
    this.sales?.filtra(v);
    // El que acabes de descobrir no s'oblida per una vista que ja venia de
    // camí (una petició sortida abans del «mirar» torna DESPRÉS).
    if (abans?.ferits && v.ferits) {
      const sabut = new Map(abans.ferits.filter((f) => f.mirat).map((f) => [f.id, f]));
      for (const f of v.ferits) {
        const s = sabut.get(f.id);
        if (s && !f.mirat) { f.mirat = true; f.real = f.real || s.real; }
      }
    }
    // Les vistes d'abans de la bala no desfan la munició que ja has gastat.
    this.vista = v;
    try { this.avisMinijoc?.actualitza(v, this.fase); } catch { /* l'avís no ha de tombar el joc */ }
    this.fase = fase;
    sfx.alVista(v);
    BandaSonora.alVista(v, { rol: this.rol });
    this.aplicaSituacions(v);
    // Una vista del servidor sense `jo` (tutorial, servidor vell): viu i ja.
    this.jo = v.jo || { viu: true, vida: 100, vidaMax: 100, pistola: null, reneixEn: 0 };
    this.inv?.actualitza(v);
    this.inf3d?.actualitza(v);

    if (fase !== faseAbans) this.canviaFase(faseAbans, fase, v);

    const veuNit = fase === 'nit' || fase === 'cinematica';
    if (veuNit) {
      this.llits.actualitza(v.ferits || []);
      // A la cinemàtica els zombis els porta ella (decorat amb guió).
      if (fase === 'nit') { this.zombis.actualitza(v); this.reaccionaPacients(v); }
    }
    for (const c of v.companys || []) {
      if (c.fora || c.viu === false) {
        this.llits.amagaCompany?.(c.rol);
        continue;
      }
      if (c.x == null || c.z == null) continue;
      this.llits.company(c.rol, c.x, c.z, c.fent, c.nom, c.quan);
    }
    if (fase === 'nit') this.aplicaJugador(this.jo, v);

    this.pintaEstat();
    this.pintaXat();
    this.res?.actualitza?.(v);
    this.finalObert?.actualitza?.(v); // l'explicació del model pot reemplaçar la local

    if (fase === 'vestidor') this.arrel.querySelector('.nit-vestidor')?.classList.remove('ocult');
    else this.arrel.querySelector('.nit-vestidor')?.classList.add('ocult');
  }

  /** El que canvia quan la partida passa d'una fase a una altra. */
  canviaFase(de, a, v) {
    const eraCine = de === 'cinematica';
    if (eraCine && this.cine) {
      const c = this.cine;
      this.cine = null;
      c.quanAcabi = null;
      c.acaba();
    }
    if (de === 'resultats') this.res = this.tanca(this.res);
    if (de === 'final') this.finalObert = this.tanca(this.finalObert);
    this.ultim = {};

    if (a === 'cinematica') {
      this.peces.minijocs.tanca?.();
      this.ocupat = null;
      this.gest = false;
      this.llits.buida?.();
      this.zombis.buida();
      this.motor.tecles.clear();
      const i = llocDe(v, this.rol);
      this.motor.situa(i.x, i.z, i.gir);
      this.mort = false;
      this.cine = new CinematicaNit({
        motor: this.motor,
        capa: this.capa,
        so,
        zombis: this.zombis,
        ala: this.sales?.alaNova?.() || null,
        objectiu: v.objectiuPrivat || v.jo?.objectiuPrivat || null,
        nit: v.nit || 1,
        incident: v.incident,
        quanAcabi: () => {
          this.cine = null;
          this.post('/segueix', {}).then(() => this.refresca());
        },
      });
    }
    if (a === 'nit' && eraCine) {
      const i = llocDe(v, this.rol);
      this.spawnId = v.jo?.spawnId;
      this.motor.situa(i.x, i.z, i.gir);
      const h = v.jo?.habilitat;
      const ajuda = (v.nit || 1) === 1 && !this.ajudaDita;
      this.ajudaDita = true;
      this.flaix(
        ajuda
          ? `WASD moure · E llits i pistoles · clic disparar${h?.activa ? ` · Q ${h.nom}` : ''}`
          : `Nit ${v.nit || 1}`,
        '',
        ajuda ? 7000 : 2600,
      );
    }
    if (a === 'resultats') {
      this.peces.minijocs.tanca?.();
      document.exitPointerLock?.();
      this.llits.buida?.();
      this.zombis.buida();
      this.zombis.mostraMà(false);
      this.motor.tecles.clear();
      this.res = pintaResultats(this.capa, v, {
        rol: this.rol,
        segons: 12,
        onSegueix: () => this.post('/segueix', {}).then(() => this.refresca()),
      });
    }
    if (a === 'final') {
      this.peces.minijocs.tanca?.();
      document.exitPointerLock?.();
      this.llits.buida?.();
      this.zombis.buida();
      this.zombis.mostraMà(false);
      this.motor.tecles.clear();
      this.finalObert = pintaFinal(this.capa, v, {
        rol: this.rol,
        alMenu: this.alMenu,
        onReinicia: () => this.tornaAJugar(),
      });
    }
  }

  /** Vida, pistola, mort i reaparició del jugador. */
  aplicaJugador(jo, v) {
    // ELS COPS ES VEUEN, NO ES LLEGEIXEN: sang a la pantalla, destell vermell i un
    // tremolor lleu (el so —cop, queixa, batec, respiració— el porta `sfx.js`).
    // Si el servidor porta `jo.danyRebut` {seq, intensitat, angle} se'n fa cas; si no,
    // el mal es dedueix de la baixada de `jo.vida`.
    const dr = jo.danyRebut;
    if (dr && dr.seq != null) {
      if (this.seqDany != null && dr.seq !== this.seqDany) this.alCop(dr.intensitat ?? 0.5, dr.angle ?? null);
      this.seqDany = dr.seq;
    } else if (this.vidaAbans != null && jo.vida < this.vidaAbans) {
      this.alCop(Math.min(1, (this.vidaAbans - jo.vida) / 35), null);
    }
    this.vidaAbans = jo.vida;
    // Molt ferit: les vores es queden tacades (sense cap barra ni número).
    const frac = (jo.vida ?? 100) / (jo.vidaMax || 100);
    if (jo.viu !== false) this.sang.ferit(frac < 0.4 ? (0.4 - frac) / 0.4 : 0);

    const viu = jo.viu !== false;
    if (!viu && !this.mort) {
      this.mort = true;
      this.ocupat = null;
      this.gest = false;
      this.peces.minijocs.tanca?.();
      this.motor.tecles.clear();
      this.espectaIdx = 0;
      // La sang tapa la pantalla abans que arrenqui la càmera d'espectador.
      this.sang.mor();
      this.tapaMort = performance.now() + 1200;
    } else if (viu && this.mort) {
      // REAPARICIÓ: a l'entrada de l'hospital, amb la vida plena.
      this.mort = false;
      this.sang.buida();
      const i = llocDe(v, this.rol);
      this.motor.situa(i.x, i.z, i.gir);
      this.flaix('has reaparegut', 'verd');
    } else if (viu && jo.spawnId != null && this.spawnId != null && jo.spawnId !== this.spawnId) {
      // Reanimat al lloc on eres caigut (Infermeria): el servidor et situa.
      const i = llocDe(v, this.rol);
      this.motor.situa(i.x, i.z, i.gir);
    }
    this.spawnId = jo.spawnId ?? this.spawnId;
    this.tretsAlienes(v);
    this.reneixFins = !viu ? Date.now() + (jo.reneixEn || 0) * 1000 : 0;
    this.zombis.mostraMà(viu && !!jo.pistola);
  }

  /**
   * Un zombi que ataca un llit: el pacient reacciona (el llit tremola) i crida.
   * Sense cap indicador: es veu i se sent al món.
   */
  reaccionaPacients(v) {
    const ara = performance.now() / 1000;
    for (const z of v.zombis || []) {
      if (z.estat !== 'ataca') continue;
      let millor = null;
      for (const f of v.ferits || []) {
        const d = Math.hypot(f.x - z.x, f.z - z.z);
        if (d < 2.6 && (!millor || d < millor.d)) millor = { f, d };
      }
      if (!millor) continue;
      const id = millor.f.id;
      const r = this.pacAtacat.get(id) || { fins: 0, crit: 0 };
      r.fins = ara + 1.4;
      if (ara - r.crit > 2.8) {
        r.crit = ara;
        // Un crit agut des del llit.
        so.to?.('sawtooth', 640 + Math.random() * 160, 330, { pic: 0.2, durada: 0.7, atac: 0.03, talla: 2400, font: { x: millor.f.x, z: millor.f.z }, eco: 'cambra', varia: 0.04 });
        so.to?.('square', 820, 460, { pic: 0.08, durada: 0.45, atac: 0.03, talla: 3000, font: { x: millor.f.x, z: millor.f.z }, eco: 'cambra', retard: 0.05 });
      }
      this.pacAtacat.set(id, r);
    }
  }

  animaPacients(t) {
    if (!this.pacAtacat.size) return;
    const ara = performance.now() / 1000;
    for (const [id, r] of this.pacAtacat) {
      const g = this.llits?.llits?.get?.(id)?.grup;
      if (!g) { this.pacAtacat.delete(id); continue; }
      if (ara < r.fins) {
        g.rotation.z = Math.sin(t * 38) * 0.03;
      } else {
        g.rotation.z = 0;
        this.pacAtacat.delete(id);
      }
    }
  }

  /** Un cop rebut: sang, destell i tremolor, escalats per la intensitat (0-1). */
  alCop(intensitat, angle) {
    const i = Math.max(0.05, Math.min(1, Number(intensitat) || 0.3));
    this.sang.cop({ intensitat: i, angle, gir: this.motor?.gir || 0 });
    const d = this.arrel.querySelector('.nit-dany');
    if (d) {
      d.style.setProperty('--i', String(0.35 + i * 0.65));
      d.classList.remove('crida');
      void d.offsetWidth;
      d.classList.add('crida');
    }
    this.tremolor = Math.max(this.tremolor, 0.25 + i * 0.35);
  }

  tanca(handle) {
    handle?.tanca?.();
    return null;
  }

  /* --------------------------------------------------------------- controls */

  lligaControls() {
    const avall = (e) => {
      // Mentre s'escriu, les tecles són text. Fora de la nit, o estant mort,
      // una tecla enganxada et deixava caminant tot sol a la nit següent.
      if (this.escrivint || this.ocupat || this.mort || this.fase !== 'nit') return;
      const c = canonMoviment(e.code);
      if (c) this.motor?.tecles.add(c);
    };
    const amunt = (e) => {
      const c = canonMoviment(e.code);
      if (c) this.motor?.tecles.delete(c);
      if (e.code === tec('interactuar')) this.deixaE();
      this.inv?.amunt(e);
    };

    const premut = (e) => {
      so.desperta();
      if (this.escrivint) {
        if (e.code === 'Escape') this.tancaXat();
        return;
      }
      // ESC vol dir sempre el mateix: DEIXA'M ANAR.
      if (e.code === 'Escape') {
        document.exitPointerLock?.();
        return;
      }
      if (e.repeat) return;
      const fase = this.fase;
      if (fase === 'cinematica') {
        // 23/10: les cinemàtiques de nit no es poden saltar.
        if (e.code === 'Space' || e.code === 'Enter') e.preventDefault();
        return;
      }
      if (fase === 'vestidor') {
        if (e.code === 'Space') this.comenca();
        return;
      }
      if (fase === 'final') {
        if (e.code === 'KeyR') this.tornaAJugar();
        if (e.code === 'KeyM') this.alMenu?.();
        return;
      }
      if (fase !== 'nit') return;
      if (this.mort) {
        if (e.code === tec('mapa')) { this.mapaMida = ((this.mapaMida ?? 1) + 1) % 3; return; }
        if (e.code === 'Tab' || e.code === tec('interactuar')) {
          e.preventDefault();
          this.espectaIdx++;
        }
        return;
      }
      // Mentre dura un minijoc les tecles són d'ell.
      if (this.ocupada()) return;
      if (e.code === tec('mapa')) { this.mapaMida = ((this.mapaMida ?? 1) + 1) % 3; return; }
      if (e.code === tec('xat')) { e.preventDefault(); this.obreXat(); return; }
      if (this.inv?.tecla(e)) return;
      if (e.code === tec('interactuar')) { this.premE(); return; }
      if (e.code === tec('disparar')) { this.dispara(); return; }
      if (e.code === tec('habilitat')) { this.habilitat(); return; }
      if (e.code === tec('saltar')) { this.motor?.salta(); sfx.sona('jugador.salta'); setTimeout(() => sfx.sona('jugador.aterra'), 520); }
    };

    const mou = (e) => {
      if (document.pointerLockElement !== this.llenc || this.ocupat || this.mort) return;
      // Els primers mil·lisegons després d'agafar el punter són el cursor
      // recol·locant-se al centre, no ningú girant el cap.
      if (performance.now() < this.sordMirada) return;
      if (Math.abs(e.movementX) > 180 || Math.abs(e.movementY) > 180) return;
      const s = 0.0022 * (this.ajustos.sensibilitat || 1);
      const dalt = this.ajustos.invertirY ? -1 : 1;
      this.motor.gir -= e.movementX * s;
      this.motor.inclinacio = Math.max(
        -1.2,
        Math.min(1.2, this.motor.inclinacio - e.movementY * s * dalt),
      );
    };

    // DISPARAR: clic esquerre amb el punter capturat. Va a `mousedown` i no a
    // `click` perquè respongui al moment d'apretar.
    const dispara = (e) => {
      so.desperta();
      if (e.button === 2 && document.pointerLockElement === this.llenc && this.fase === 'nit' && !this.mort) { this.inv?.usa(); return; }
      if (e.button !== 0 || document.pointerLockElement !== this.llenc) return;
      this.dispara();
    };

    const clic = (e) => {
      so.desperta();
      // Només la imatge recupera el punter. Si el recuperés qualsevol clic,
      // prémer ESC per clicar un botó tornaria a atrapar-te.
      if (e.target !== this.llenc) return;
      this.llenc.requestPointerLock?.();
    };

    const canviLock = () => {
      const actiu = document.pointerLockElement === this.llenc;
      if (!actiu) this.motor?.tecles.clear();
      // ESC amb el punter capturat: el navegador es menja el keydown i només deixa això. Es perd el punter sense
      // que hi hagi res obert (minijoc, xat, ajustos, mort, cinemàtica) → és un ESC: demanem la pausa UNA vegada.
      if (!actiu && this.jaCapturat && this.fase === 'nit' && !this.mort && !this.ocupat && !this.escrivint && !window.Ajustos?.obert
        && performance.now() - (this.ultPausaDemanada || 0) > 400) {
        this.ultPausaDemanada = performance.now();
        window.dispatchEvent(new CustomEvent('cv-demana-pausa'));
      }
      if (actiu) {
        if (!this.jaCapturat) {
          this.jaCapturat = true;
          this.motor.inclinacio = 0;
        }
        this.sordMirada = performance.now() + 140;
      }
    };

    const canviAjustos = () => {
      this.ajustos = ajustosDesats();
      this.aplicaSacsejada();
    };

    const mida = () => this.redimensiona();
    addEventListener('cv-ajustos', canviAjustos);
    addEventListener('keydown', avall);
    addEventListener('keydown', premut);
    addEventListener('keyup', amunt);
    addEventListener('mousemove', mou);
    addEventListener('mousedown', dispara);
    addEventListener('resize', mida);
    this.arrel.addEventListener('click', clic);
    document.addEventListener('pointerlockchange', canviLock);
    canviLock();

    this.desllig = () => {
      removeEventListener('cv-ajustos', canviAjustos);
      removeEventListener('keydown', avall);
      removeEventListener('keydown', premut);
      removeEventListener('keyup', amunt);
      removeEventListener('mousemove', mou);
      removeEventListener('mousedown', dispara);
      removeEventListener('resize', mida);
      document.removeEventListener('pointerlockchange', canviLock);
    };
  }

  redimensiona() {
    this.motor?.mida(innerWidth, innerHeight);
  }

  /** Apaga la sacsejada de càmera quan l'ajust ho demana (vegeu `ajustosDesats`). */
  aplicaSacsejada() {
    if (!this.motor) return;
    this.motor.pocMoviment = this.ajustos.sacsejada
      ? matchMedia('(prefers-reduced-motion: reduce)')
      : { matches: true };
  }

  /* ------------------------------------------------------------------ bucle */

  bucle() {
    if (!this.viu) return;
    requestAnimationFrame(() => this.bucle());
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, t - (this.ultimT || t));
    this.ultimT = t;

    const enNit = this.fase === 'nit';
    // La càmera de les cinemàtiques i la de l'espectador les posa el joc: el
    // motor només dibuixa (`pas(true)` no mou ningú).
    if (this.cine?.viva) this.cine.fotograma();
    else if (this.mort && enNit && performance.now() >= this.tapaMort) this.camaraEspectador(dt);

    const quiet = !!this.ocupat || this.escrivint || !enNit || this.mort || !!this.cine?.viva;
    // El tremolor d'un cop: un desplaç mínim de la mirada, que es treu després de pintar.
    let tx = 0;
    let ty = 0;
    if (this.tremolor > 0.001) {
      const a = this.tremolor * 0.05;
      tx = Math.sin(t * 61) * a;
      ty = Math.cos(t * 53) * a;
      this.tremolor = Math.max(0, this.tremolor - dt * 1.6);
      this.motor.gir += tx;
      this.motor.inclinacio += ty;
    }
    this.motor.pas(quiet || document.pointerLockElement !== this.llenc);
    if (tx || ty) {
      this.motor.gir -= tx;
      this.motor.inclinacio -= ty;
    }
    this.sang.anima(dt);
    this.animaPacients(t);

    this.llits.anima?.(t, dt);
    this.inv?.fotograma(t);
    this.inf3d?.fotograma(t, dt);
    const ull = this.motor.camera.position;
    this.zombis.anima(t, dt, { x: ull.x, z: ull.z });
    this.maPistola?.anima(t, dt, this.fase === 'nit' && !this.mort && !this.ocupat && !this.escrivint, this.motor.velocitat?.length?.() || 0);
    BandaSonora.alFotograma(ull.x, ull.z);
    this.animaLlum(dt);
    if (this.motor?.gent) this.motor.gent.amaga = this.fase === 'nit';
    if (this.terror) {
      // A la cinemàtica es veu una mica més (és una pel·lícula); a la nit, tot fosc.
      this.terror.fosc = this.cine?.viva ? 0.6 : 1;
      this.terror.fotograma(t, dt);
    }
    this.gentReal?.fotograma(dt);
    so.escolta(ull.x, ull.z, this.motor.gir);
    sfx.escolta(ull.x, ull.z, this.motor.gir);
    this.sonaCaminar();
    this.pintaPots();
    this.pintaCartell();
    this.pintaVida();
    this.pintaBoss();
    this.pintaMapa(t);
  }

  /**
   * La càmera d'un mort: segueix un company viu des de darrere i una mica
   * amunt, orbitant-lo a poc a poc. Amb TAB (o E) canvia de company. Si no en
   * queda cap de viu, rondina per l'hospital des de dalt.
   */
  camaraEspectador(dt) {
    this.orbita += dt * 0.18;
    const vius = (this.vista?.companys || []).filter((c) => c.viu !== false && !c.fora && c.x != null);
    const mapa = this.llits.companys || this.llits.gent;
    let objectiu = null;
    if (vius.length) {
      const c = vius[((this.espectaIdx % vius.length) + vius.length) % vius.length];
      const grup = mapa?.get?.(c.rol)?.grup;
      objectiu = grup ? { x: grup.position.x, z: grup.position.z, nom: c.nom || NOM_ROL[c.rol] } : { x: c.x, z: c.z, nom: c.nom };
    }
    const cam = this.motor.camera.position;
    let dx; let dy; let dz; let mx; let my; let mz;
    if (objectiu) {
      dx = objectiu.x + Math.sin(this.orbita) * 3.4;
      dy = 2.7;
      dz = objectiu.z + Math.cos(this.orbita) * 3.4;
      [mx, my, mz] = [objectiu.x, 1.2, objectiu.z];
    } else {
      dx = Math.sin(this.orbita * 0.6) * 34;
      dy = 20;
      dz = Math.cos(this.orbita * 0.6) * 34;
      [mx, my, mz] = [0, 0, 0];
    }
    const k = Math.min(1, dt * 3);
    cam.x += (dx - cam.x) * k;
    cam.y += (dy - cam.y) * k;
    cam.z += (dz - cam.z) * k;
    this.motor.gir = Math.atan2(-(mx - cam.x), -(mz - cam.z));
    this.motor.inclinacio = Math.atan2(my - cam.y, Math.hypot(mx - cam.x, mz - cam.z));
  }

  /**
   * El cartell de «clica la imatge».
   *
   * Surt quan el ratolí és lliure i el joc espera que tornis a entrar-hi;
   * NO mentre hi ha un minijoc, una cinemàtica, els resultats o el final.
   */
  pintaCartell() {
    const cal =
      document.pointerLockElement !== this.llenc &&
      !this.ocupat &&
      !this.escrivint &&
      (!this.vista || this.fase === 'nit') &&
      !this.mort;
    if (this.ultim.cartell === cal) return;
    this.ultim.cartell = cal;
    this.arrel.querySelector('.nit-clica')?.classList.toggle('ocult', !cal);
  }

  /** Les passes surten del balanceig de la càmera: així no es desacompassen. */
  sonaCaminar() {
    const mitjos = Math.floor((this.motor.passeig || 0) / Math.PI + 0.5);
    if (mitjos === this.passesFetes) return;
    this.passesFetes = mitjos;
    if (this.fase === 'nit' && !this.mort) {
      const t = this.motor.tecles;
      if (sfx.preparat()) sfx.passa({ propi: true, correr: !!t?.has?.('ShiftLeft'), agaxat: !!(t?.has?.('ControlLeft') || t?.has?.('KeyC')) });
      else so.passa();
    }
  }

  /* --------------------------------------------------------------- pantalla */

  /** La pistola per terra més a prop (dins l'abast d'agafar-la). */
  pistolaProxima() {
    if (this.fase !== 'nit' || this.mort) return null;
    const p = this.motor.camera.position;
    let m = null;
    for (const q of this.vista?.pistoles || []) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d <= ABAST_PISTOLA && (!m || d < m.dist)) m = { id: q.id, municio: q.municio, dist: d };
    }
    return m;
  }

  /** Què pots fer ara. Només surt si tens un llit, una porta o una pistola al davant. */
  pintaPots() {
    const n = this.arrel.querySelector('.nit-pots');
    const punt = this.arrel.querySelector('.nit-punt');
    if (!n) return;
    const o = this.mort || this.fase !== 'nit' ? null : this.objectiu();
    punt?.classList.toggle('arma', !!this.jo?.pistola && this.fase === 'nit' && !this.mort);
    const davant = o?.mena === 'llit' ? o.llit : null;
    const porta = o?.mena === 'porta' ? o.porta : null;
    const pistola = o?.mena === 'pistola' ? o.pistola : null;
    const situacio = o?.mena === 'situacio' ? o.situacio : null;

    if (!davant && !porta && !pistola && !situacio) {
      n.classList.add('ocult');
      punt?.classList.remove('a-tocar');
      return;
    }
    n.classList.remove('ocult');
    punt?.classList.toggle('a-tocar', (!!davant && davant.dist <= ABAST) || !!pistola);

    if (situacio) {
      this.escriu(n.querySelector('.nit-pots-qui'), situacio.sit.nom || '', 'pq');
      this.escriu(n.querySelector('.nit-pots-on'), situacio.sit.ocupada ? 'algú ja hi és' : '', 'po');
      n.querySelector('.nit-pots-tecles').innerHTML = `<span><kbd>${nomTecla(tec('interactuar'))}</kbd> ${situacio.convit ? 'ajudar' : 'començar'}</span>`;
      n.style.setProperty('--c', '#7fd0ff');
      n.classList.remove('falsa');
      return;
    }

    if (pistola) {
      this.escriu(n.querySelector('.nit-pots-qui'), 'PISTOLA', 'pq');
      this.escriu(n.querySelector('.nit-pots-on'), (pistola.municio ?? 0) >= 999 ? 'bales infinites' : `${pistola.municio ?? '?'} bales`, 'po');
      n.querySelector('.nit-pots-tecles').innerHTML = `<span><kbd>${nomTecla(tec('interactuar'))}</kbd> agafar la pistola</span>`;
      n.style.setProperty('--c', '#ffb347');
      n.classList.remove('falsa');
      return;
    }

    if (!davant) {
      this.escriu(n.querySelector('.nit-pots-qui'), porta.dades.nom || 'PORTA', 'pq');
      this.escriu(n.querySelector('.nit-pots-on'), '', 'po');
      n.querySelector('.nit-pots-tecles').innerHTML = this.portesTancades?.has(porta.dades.id)
        ? '<span class="lluny">tancada</span>'
        : `<span><kbd>${nomTecla(tec('interactuar'))}</kbd> ${porta.dades.oberta ? 'tancar' : 'obrir'} la porta</span>`;
      n.style.setProperty('--c', 'var(--nit-tinta-2)');
      n.classList.remove('falsa');
      return;
    }

    const f = this.ferit(davant.id);
    const color = (f?.mirat && f?.real) || f?.fitxa || 'groc';
    n.style.setProperty('--c', COLOR[color]);
    n.classList.remove('falsa');
    this.escriu(n.querySelector('.nit-pots-qui'), f?.nom || davant.nom, 'pq');
    this.escriu(
      n.querySelector('.nit-pots-on'),
      f?.mirat && f.infectat ? 'INFECTAT: es llevarà · cura’l ja' : `la fitxa diu ${QUE_DIU[f?.fitxa] || '—'}`,
      'po',
    );
    const lluny = davant.dist > ABAST;
    const tecles = lluny
      ? '<span class="lluny">acosta-t’hi</span>'
      : `<span><kbd>${nomTecla(tec('interactuar'))}</kbd> mirar</span><span><kbd>${nomTecla(tec('interactuar'))}</kbd> <em>(mantenir)</em> curar</span>`;
    if (this.ultim.tecles !== tecles) {
      this.ultim.tecles = tecles;
      n.querySelector('.nit-pots-tecles').innerHTML = tecles;
    }
  }


  /**
   * EL MINIMAPA REDÓ. Gira amb la càmera (el davant és sempre amunt) amb tu
   * al centre i només ensenya el que cau dins del radi de visió (16 m, el
   * mateix dels bots): no regala on és cada zombi de l'hospital. Canvas 2D
   * a ~15 fps. N: petit / gran / amagat. Mort: tot en gris.
   */
  pintaMapa(t) {
    const caixa = this.arrel.querySelector('.nit-mapa');
    if (!caixa) return;
    const mida = this.mapaMida ?? 1;
    const visible = this.fase === 'nit' && !this.ocupat && !this.cine?.viva && mida > 0;
    if (this.ultim.mapaVis !== visible) {
      this.ultim.mapaVis = visible;
      caixa.classList.toggle('ocult', !visible);
    }
    caixa.classList.toggle('gran', mida === 2);
    if (!visible) return;
    if (this.ultim.mapaT && t - this.ultim.mapaT < 0.066) return;
    this.ultim.mapaT = t;

    const cv = caixa.querySelector('canvas');
    const px = mida === 2 ? 200 : 130;
    if (cv.width !== px) { cv.width = px; cv.height = px; }
    const c = cv.getContext('2d');
    const R = px / 2;
    const VIS = 16;
    const esc = (R - 3) / VIS;
    const gris = !!this.mort;
    const cam = this.motor.camera.position;
    const g = this.motor.gir;
    const cos = Math.cos(g);
    const sin = Math.sin(g);
    const a = cos * esc; const b = sin * esc; const cc = -sin * esc; const d = cos * esc;
    const pantalla = (x, z) => {
      const dx = x - cam.x; const dz = z - cam.z;
      return { x: R + a * dx + cc * dz, y: R + b * dx + d * dz, d: Math.hypot(dx, dz) };
    };
    const col = (k) => (gris ? '#7a8582' : k);

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, px, px);
    c.save();
    c.beginPath();
    c.arc(R, R, R - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = gris ? 'rgba(20,24,24,.85)' : 'rgba(6,14,13,.84)';
    c.fillRect(0, 0, px, px);

    // La planta: sales tintades i parets, en coordenades del món.
    c.setTransform(a, b, cc, d, R - (a * cam.x + cc * cam.z), R - (b * cam.x + d * cam.z));
    for (const s of SALES) {
      // Una sala tancada es veu negra i buida.
      if (this.sales?.esTancada(s.id)) { c.fillStyle = 'rgba(0,0,0,.9)'; c.fillRect(s.x[0], s.z[0], s.x[1] - s.x[0], s.z[1] - s.z[0]); continue; }
      c.fillStyle = gris ? 'rgba(130,140,138,.10)' : (this.inf3d?.tintaMapa(s.id) || `#${s.color.toString(16).padStart(6, '0')}26`);
      c.fillRect(s.x[0], s.z[0], s.x[1] - s.x[0], s.z[1] - s.z[0]);
    }
    c.fillStyle = col('#8fb3aa');
    for (const w of this.motor.parets || []) {
      if (Math.abs(w.x - cam.x) - w.ample / 2 > VIS || Math.abs(w.z - cam.z) - w.fons / 2 > VIS) continue;
      c.fillRect(w.x - Math.max(w.ample, 0.5) / 2, w.z - Math.max(w.fons, 0.5) / 2, Math.max(w.ample, 0.5), Math.max(w.fons, 0.5));
    }
    c.setTransform(1, 0, 0, 1, 0, 0);

    // Con de visió.
    c.fillStyle = 'rgba(255,255,255,.07)';
    c.beginPath();
    c.moveTo(R, R);
    c.arc(R, R, R, -Math.PI / 2 - 0.65, -Math.PI / 2 + 0.65);
    c.fill();

    const punt = (x, z, r, color, forma = 'o') => {
      const p = pantalla(x, z);
      if (p.d > VIS) return p;
      c.fillStyle = color;
      c.beginPath();
      if (forma === 'q') c.rect(p.x - r, p.y - r, r * 2, r * 2);
      else if (forma === 'r') { c.moveTo(p.x, p.y - r * 1.3); c.lineTo(p.x + r * 1.1, p.y); c.lineTo(p.x, p.y + r * 1.3); c.lineTo(p.x - r * 1.1, p.y); c.closePath(); }
      else c.arc(p.x, p.y, r, 0, Math.PI * 2);
      c.fill();
      return p;
    };
    const ESC = px / 150;
    // Llits amb ferit: el color de la fitxa.
    for (const f of this.vista?.ferits || []) {
      const k = (f.mirat && f.real) || f.fitxa;
      punt(f.x, f.z, 3 * ESC, col(COLOR[k] || '#9db0ab'), 'q');
    }
    // Pistoles per terra.
    for (const q of this.vista?.pistoles || []) { const pp = punt(q.x, q.z, 5.5 * ESC, col('#ffd166'), 'r'); c.strokeStyle = col('#ff8c00'); c.lineWidth = 2; c.beginPath(); c.arc(pp.x, pp.y, (8 + 3 * Math.sin(performance.now() / 250)) * ESC, 0, Math.PI * 2); c.stroke(); }
    // Companys.
    for (const cm of this.vista?.companys || []) {
      if (cm.viu === false || cm.fora || cm.x == null) continue;
      const mapaC = (this.llits.companys || this.llits.gent)?.get?.(cm.rol)?.grup;
      const x = mapaC ? mapaC.position.x : cm.x;
      const z = mapaC ? mapaC.position.z : cm.z;
      const p = punt(x, z, 3.4 * ESC, col(COLOR_ROL_CSS[cm.rol] || '#fff'));
      if (p.d <= VIS) { c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke(); }
    }
    // Zombis: vermells, i els de prop bateguen més de pressa.
    for (const e of this.zombis.ents.values()) {
      if (e.mort) continue;
      const p = pantalla(e.x, e.z);
      if (p.d > VIS) continue;
      const pols = Math.sin(t * (p.d < 8 ? 11 : 4)) * 0.5 + 0.5;
      if (e.boss) {
        c.strokeStyle = col('#ff8a3d'); c.lineWidth = 2;
        c.beginPath(); c.arc(p.x, p.y, (7 + pols * 3) * ESC, 0, Math.PI * 2); c.stroke();
        c.fillStyle = col('#ff2030');
        c.beginPath(); c.arc(p.x, p.y, 5 * ESC, 0, Math.PI * 2); c.fill();
      } else {
        c.fillStyle = col('#ff3b4a');
        c.beginPath(); c.arc(p.x, p.y, (2.6 + pols * (p.d < 8 ? 1.8 : 0.8)) * ESC, 0, Math.PI * 2); c.fill();
      }
    }
    // L'entrada de l'hospital.
    const en = pantalla(0, 26);
    if (en.d <= VIS) {
      c.fillStyle = col('#ffffff');
      c.fillRect(en.x - 6 * ESC, en.y - 1.5 * ESC, 12 * ESC, 3 * ESC);
    }
    // Tu.
    c.fillStyle = gris ? '#aaa' : '#ffffff';
    c.beginPath();
    c.moveTo(R, R - 6 * ESC); c.lineTo(R + 4.5 * ESC, R + 5 * ESC); c.lineTo(R, R + 2.5 * ESC); c.lineTo(R - 4.5 * ESC, R + 5 * ESC);
    c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = gris ? '#666' : '#9db0ab';
    c.lineWidth = 2;
    c.beginPath(); c.arc(R, R, R - 1, 0, Math.PI * 2); c.stroke();
  }

  /**
   * Només el que surt i desapareix sol: la barra del zombi zero quan el tens
   * a la vista, i els últims 30 segons de la nit.
   */
  pintaEstat() {
    const v = this.vista;
    if (!v) return;
    const resta = Number.isFinite(v.restants) ? v.restants : null;
    const temps = this.arrel.querySelector('.nit-temps');
    if (temps) {
      const surt = this.fase === 'nit' && resta != null && resta <= 30 && !this.mort;
      temps.classList.toggle('ocult', !surt);
      if (surt) this.escriu(temps, `${resta}`, 'temps');
    }
  }

  /** La barra del boss: només si és al davant, a menys de 30 m. */
  pintaBoss() {
    const caixa = this.arrel.querySelector('.nit-boss');
    if (!caixa) return;
    const boss = (this.vista?.zombis || []).find((z) => z.boss && z.estat !== 'mort');
    let veu = false;
    if (boss && this.fase === 'nit' && !this.mort) {
      const p = this.motor.camera.position;
      const { angle, dist } = cap_on(p.x, p.z, this.motor.gir, boss.x, boss.z);
      veu = dist < 30 && Math.abs(angle) < 0.9;
    }
    caixa.classList.add('ocult'); // 23/10: sense barra de vida del zombi zero
    if (false) caixa.querySelector('i').style.width = `${Math.max(0, (boss.vida / (boss.vidaMax || 1)) * 100)}%`;
  }

  /** Vida i munició: només amb pistola o quan t'han fet mal. El mort, una línia. */
  pintaVida() {
    const jo = this.jo || {};
    const a = this.arrel;
    const arma = !!jo.pistola && this.fase === 'nit' && !this.mort;
    const caixaM = a.querySelector('.nit-municio');
    if (caixaM) {
      caixaM.classList.toggle('ocult', !arma);
      if (arma) {
        const infinita = jo.pistola.municio >= 999;
        this.escriu(caixaM.querySelector('b'), infinita ? '∞' : String(jo.pistola.municio), 'mun');
        caixaM.classList.toggle('buida', jo.pistola.municio <= 0 && !infinita);
      }
    }
    const mort = a.querySelector('.nit-mort');
    if (mort) mort.classList.toggle('ocult', !(this.mort && this.fase === 'nit'));
    if (this.mort) {
      const falta = Math.max(0, Math.ceil((this.reneixFins - Date.now()) / 1000));
      const nit4 = (this.vista?.nit || 1) >= (this.vista?.totalNits || 4);
      this.escriu(
        a.querySelector('.nit-mort-cua'),
        nit4 ? `Reapareixeràs d’aquí a ${falta} s` : 'Reapareixeràs la nit següent',
        'cuamort',
      );
    }
  }

  pintaXat() {
    const n = this.arrel.querySelector('.nit-xat-llista');
    if (!n) return;
    const xat = (this.vista?.xat || []).slice(-4);
    const clau = xat.map((m) => `${m.nom}${m.text}`).join('|');
    if (this.ultim.xat === clau) return;
    this.ultim.xat = clau;
    const caixaX = this.arrel.querySelector('.nit-xat');
    caixaX?.classList.add('nou');
    clearTimeout(this.tempsXat);
    this.tempsXat = setTimeout(() => caixaX?.classList.remove('nou'), 6000);
    n.innerHTML = xat.map((m) => `<p><b>${esc(m.nom)}</b> ${esc(m.text)}</p>`).join('');
  }

  /** Escriu només si ha canviat: el bucle passa seixanta vegades per segon. */
  escriu(node, text, clau) {
    if (!node || this.ultim[clau] === text) return;
    this.ultim[clau] = text;
    node.textContent = text;
  }

  flaix(text, mena = '', ms = 2600) {
    const n = this.arrel.querySelector('.nit-flaix');
    if (!n) return;
    n.textContent = text;
    if (mena === 'mal') sfx.sona('ui.error');
    n.className = `nit-flaix ${mena}`;
    clearTimeout(this.tempsFlaix);
    this.tempsFlaix = setTimeout(() => n.classList.add('ocult'), ms);
  }

  /* ---------------------------------------------------------------- accions */

  davant() {
    if (!this.llits?.elDeDavant) return null;
    return this.llits.elDeDavant(this.motor.camera.position, this.motor.gir);
  }

  /**
   * QUÈ TENS AL DAVANT: una pistola, un llit o una porta. Ho decideix aquí.
   *
   * La pistola mana si és a l'abast (és una cosa que passes de llarg si no la
   * vols); el llit, si hi pots arribar; si no, la porta, que és l'única cosa
   * que de debò pots fer des d'on ets.
   */
  objectiu() {
    const pistola = this.pistolaProxima();
    if (pistola) return { mena: 'pistola', pistola };
    const situacio = this.situacioProxima();
    if (situacio) return { mena: 'situacio', situacio };
    const llit = this.fase === 'nit' ? this.davant() : null;
    if (llit && llit.dist <= ABAST) return { mena: 'llit', llit };
    const d = this.motor.davant;
    if (d?.mena === 'porta') return { mena: 'porta', porta: d };
    return llit ? { mena: 'llit', llit } : null;
  }

  ferit(id) {
    return (this.vista?.ferits || []).find((f) => f.id === id) || null;
  }

  /**
   * UNA ACCIÓ A LA VEGADA, i la porta es tanca amb la PRIMERA tecla.
   *
   * Prement E i de seguida una altra tecla sortien dos minijocs l'un damunt
   * de l'altre (entre la E i el minijoc hi ha els 300 ms que decideixen si
   * vols mirar o curar, i en acabar el minijoc treu la capa 180 ms més
   * tard). El pany és una porta pròpia que es tanca quan toques la tecla i no
   * es torna a obrir fins un pèl després que l'acció s'hagi acabat.
   */
  ocupada() {
    return !!this.ocupat || !!this.gest;
  }

  /** Obre la porta una mica més tard que el minijoc, que se'n va animat. */
  obrePorta() {
    clearTimeout(this.tempsPorta);
    this.tempsPorta = setTimeout(() => {
      this.gest = false;
    }, 220);
  }

  /**
   * Una tecla, tres accions: la pistola s'agafa; en un llit, la E curta mira
   * i la E mantinguda cura (amb dues tecles, al tercer ferit ja no te'n
   * recordes de quina era quina).
   */
  premE() {
    if (this.ocupada()) return;
    if (this.inv?.premE()) return; // objecte de prestatge / terra
    const o = this.objectiu();
    if (!o) return;
    if (o.mena === 'porta') {
      this.motor.accionaPorta(o.porta.dades);
      return;
    }
    if (o.mena === 'pistola') {
      this.agafaPistola(o.pistola);
      return;
    }
    if (o.mena === 'situacio') {
      this.obreSituacio(o.situacio);
      return;
    }
    const obj = o.llit;
    if (obj.dist > ABAST) {
      this.flaix('ets massa lluny', 'mal');
      return;
    }
    this.eObjectiu = obj;
    this.gest = true;
    this.eEsperant = setTimeout(() => {
      this.eEsperant = null;
      this.curar(obj);
    }, MANTE);
  }

  deixaE() {
    if (!this.eEsperant) return;
    clearTimeout(this.eEsperant);
    this.eEsperant = null;
    if (this.eObjectiu) this.mirar(this.eObjectiu);
    else this.obrePorta();
  }

  async mirar(obj) {
    const f = this.ferit(obj.id);
    if (!f || this.ocupat) return this.obrePorta();
    this.ocupat = 'mirar';
    this.gest = true;
    this.teniaPunter = document.pointerLockElement === this.llenc;
    this.llits.marca?.(f.id, 'mirant');
    try {
      const ok = await this.peces.minijocs.mirar(this.capa, { nom: f.nom, sala: f.sala });
      this.ocupat = null;
      this.recuperaPunter();
      if (!ok) return;
      const r = await this.enviaAccio('/mira', { ferit: f.id });
      if (!r) return;
      f.mirat = true;
      f.real = r.real;
      this.llits.actualitza(this.vista.ferits);
      this.flaix(`${r.nom}: de debò és ${QUE_DIU[r.real]}`, r.real);
      so.descobreix?.();
    } finally {
      this.ocupat = null;
      this.llits.marca?.(f.id, null);
      this.obrePorta();
    }
  }

  async curar(obj) {
    const f = this.ferit(obj.id);
    if (!f || this.ocupat) return this.obrePorta();
    this.ocupat = 'curar';
    sfx.sona('cura.inici');
    this.gest = true;
    this.teniaPunter = document.pointerLockElement === this.llenc;
    this.llits.marca?.(f.id, 'curant');
    try {
      const ok = await this.peces.minijocs.curar(this.capa, {
        nom: f.nom,
        sala: f.sala,
        color: (f.mirat && f.real) || f.fitxa,
        // sit.cura: una situació pot accelerar la cura (el minijoc es fa més curt).
        cura: this.vista?.sit?.cura,
      });
      this.ocupat = null;
      this.recuperaPunter();
      if (!ok) {
        this.flaix('ho has deixat a mitges', 'mal');
        return;
      }
      const r = await this.enviaAccio('/cura', { ferit: f.id });
      if (!r) return;
      this.flaix(`${r.nom} se’n va a casa${r.era === 'roig' ? ' — era GREU' : ''}`, r.era);
      so.confirma?.();
    } finally {
      this.ocupat = null;
      this.llits.marca?.(f.id, null);
      this.obrePorta();
    }
  }


  /** Habilitat del càrrec (Q): Distracció (Comunicació) o Reanimar (Infermeria). */
  async habilitat() {
    const h = this.jo?.habilitat;
    if (!h) return;
    if (!h.activa) {
      this.flaix(`${h.nom}: ${h.text}`, '');
      return;
    }
    if (!h.llesta) {
      this.flaix(`${h.nom} encara no està a punt`, 'mal');
      return;
    }
    const r = await this.enviaAccio('/habilitat', {});
    if (!r) return;
    so.confirma?.();
    this.flaix(r.atordits != null ? `crit! ${r.atordits} zombis atordits` : 'company reanimat', 'verd');
  }

  /** Els trets dels altres (persones i bots): un traçador des d'on són. */
  tretsAlienes(v) {
    for (const t of v.trets || []) {
      if (t.rol === this.rol) continue;
      const clau = `${t.rol}@${t.t}`;
      this.tretsVistos ??= new Set();
      if (this.tretsVistos.has(clau)) continue;
      this.tretsVistos.add(clau);
      if (this.tretsVistos.size > 60) this.tretsVistos.clear();
      this.zombis.tretAlie(t);
      this.llits?.companys?.get?.(t.rol)?.real?.dispara?.();
    }
  }


  /* ------------------------------------------- situacions i minijocs (nit) */

  /**
   * L'ambient que deixen les situacions: llums apagades i portes encallades.
   * No hi ha cap indicador a la pantalla: es veu al món.
   */
  aplicaSituacions(v) {
    this.llumObj = (v.sit?.llumsApagats || 0) > 0 && this.fase === 'nit' ? 0.12 : 1;
    if (this.terror) this.terror.llumObj = this.llumObj;
    const bloq = new Set();
    for (const b of v.sit?.portes || []) {
      let millor = null;
      for (const p of this.motor?.portes || []) {
        const d = Math.hypot((p.x ?? 0) - b.x, (p.z ?? 0) - b.z);
        if (d < 4 && (!millor || d < millor.d)) millor = { p, d };
      }
      if (millor) {
        bloq.add(millor.p.id);
        millor.p.oberta = false;
      }
    }
    this.portesBloq = bloq;
    this.repartMsgs(v);
  }

  /** Les llums s'apaguen i es tornen a encendre a poc a poc. */
  animaLlum(dt) {
    const obj = this.llumObj ?? 1;
    if (Math.abs(this.llumK - obj) < 0.002) return;
    this.llumK += (obj - this.llumK) * Math.min(1, dt * 2.5);
    for (const [l, base] of this.llums || []) l.intensity = base * this.llumK;
  }

  /** Els missatges del company d'un minijoc cooperatiu (cada seq, un sol cop). */
  repartMsgs(v) {
    for (const m of v.jo?.minijocMsgs || []) this.donaMsg(m);
  }

  donaMsg(m) {
    if (!m || m.instancia !== this.coopInst || !(m.seq > this.coopSeq)) return;
    this.coopSeq = m.seq;
    for (const cb of this.coopCbs) {
      try { cb(m.msg); } catch { /* un minijoc trencat no tomba el joc */ }
    }
  }

  /** La situació activa on ets (a menys de 6 m), o el convit d'un company. */
  situacioProxima() {
    if (this.fase !== 'nit' || this.mort || !this.vista) return null;
    const convit = this.vista.jo?.minijocConvit;
    if (convit) {
      const s = (this.vista.situacions || []).find((q) => q.id === convit.situacio) || this.vista.situacio;
      return { sit: s || { id: convit.situacio, nom: 'Un company et demana ajuda' }, convit, dist: 0 };
    }
    const s = this.vista.situacio;
    if (!s || s.estat !== 'activa' || s.x == null) return null;
    const p = this.motor.camera.position;
    const dist = Math.hypot(s.x - p.x, s.z - p.z);
    return dist <= 6 ? { sit: s, dist } : null;
  }

  /**
   * Obre el minijoc d'una situació: `obre` → `minijoc(id, arrel, {seed, rol,
   * coop})` → `resultat`, i si en queden més, el següent. ESC no penalitza.
   */
  async obreSituacio(info) {
    if (this.ocupada()) return;
    this.ocupat = 'situacio';
    this.gest = true;
    this.teniaPunter = document.pointerLockElement === this.llenc;
    try {
      const { minijoc } = await import('./minijocs.js');
      let r = await this.enviaAccio('/minijoc/obre', { situacio: info.sit.id });
      for (let volta = 0; r && volta < 6; volta++) {
        const opcions = { nom: info.sit.nom, sala: info.sit.sala_nom, seed: r.seed, rol: r.rol };
        this.coopInst = r.instancia;
        this.coopSeq = 0;
        if (r.mode === 'parella') {
          opcions.coop = {
            rol: r.rol,
            seed: r.seed,
            envia: (msg) => {
              this.post('/minijoc/msg', { instancia: r.instancia, msg, des: this.coopSeq }).then((x) => {
                for (const m of x?.msgs || []) this.donaMsg({ ...m, instancia: r.instancia });
              });
            },
            escolta: (cb) => {
              this.coopCbs.add(cb);
              return () => this.coopCbs.delete(cb);
            },
          };
          // El company no arriba (cap missatge en 15 s): es tanca el minijoc i es passa a un
          // company de la màquina (`/minijoc/bot`). El minijoc arrenca de seguida: no s'espera.
          if (r.esperant) {
            this.cercaBot = setTimeout(() => {
              if (this.coopSeq === 0) { this.passaABot = true; this.peces.minijocs.tanca?.(); }
            }, 15000);
          }
        }
        this.ocupat = null;
        this.ocupat = 'situacio';
        let res = await minijoc(r.minijoc, this.capa, opcions);
        clearTimeout(this.cercaBot);
        if (this.passaABot) {
          // El company no ha vingut: es repeteix amb un company de la màquina.
          this.passaABot = false;
          const b = await this.post('/minijoc/bot', { instancia: r.instancia });
          if (b && !b.error) {
            r = b;
            this.coopCbs.clear();
            res = await minijoc(r.minijoc, this.capa, { nom: info.sit.nom, sala: info.sit.sala_nom, seed: r.seed, rol: r.rol });
          }
        }
        this.recuperaPunter();
        this.coopCbs.clear();
        const out = await this.enviaAccio('/minijoc/resultat', { instancia: r.instancia, resultat: res });
        if (!out) break;
        if (out.vista && (out.vista.fase || out.vista.estat)) this.aplica(out.vista);
        if (out.abandonat || out.final || !out.seguent) {
          if (out.final && out.exit != null) {
            this.flaix(out.exit ? 'fet' : 'no ha anat', out.exit ? 'verd' : 'mal');
            so.confirma?.();
          }
          break;
        }
        r = await this.enviaAccio('/minijoc/obre', { situacio: info.sit.id });
      }
    } catch (e) {
      console.error('[situació]', e);
    } finally {
      this.ocupat = null;
      this.coopInst = null;
      this.obrePorta();
    }
  }

  /** E damunt d'una pistola: l'agafes (i si ja en portaves una, canvies). */
  async agafaPistola(p) {
    this.gest = true;
    try {
      const r = await this.enviaAccio('/agafa-pistola', { id: p.id });
      if (!r) return;
      this.zombis.soAgafa();
      const municio = r.municio ?? p.municio ?? 0;
      // Es reflecteix de seguida: la vista de debò arriba d'aquí a un moment.
      if (this.jo) this.jo.pistola = { municio };
      this.vista.pistoles = (this.vista.pistoles || []).filter((q) => q.id !== p.id);
      this.zombis.actualitza(this.vista);
      this.zombis.mostraMà(true);
      this.flaix(`pistola agafada · ${municio >= 999 ? 'bales infinites' : `${municio} bales`} — clic o F per disparar`, 'verd');
    } finally {
      this.obrePorta();
    }
  }

  /**
   * DISPARAR (clic esquerre o F). L'efecte es veu a l'instant; la resolució
   * (a qui toca) la fa el servidor amb la direcció d'on mires.
   */
  async dispara() {
    if (this.fase !== 'nit' || this.mort || this.ocupat || this.escrivint) return;
    const ara = performance.now();
    if (ara - this.ultimTret < CADENCIA) return;
    const arma = this.jo?.pistola;
    if (!arma) {
      this.flaix('no tens cap pistola · busca-la per terra', 'mal');
      return;
    }
    const infinita = arma.municio >= 999;
    if (arma.municio <= 0 && !infinita) {
      this.ultimTret = ara;
      this.zombis.soBuida();
      this.flaix('sense munició', 'mal');
      return;
    }
    this.ultimTret = ara;
    if (!infinita) arma.municio--;
    const gir = this.motor.gir;
    this.zombis.dispara();
    this.sacsejaTret();
    const r = await this.enviaAccio('/dispara', { dx: -Math.sin(gir), dz: -Math.cos(gir) });
    if (r && Number.isFinite(r.municio) && this.jo?.pistola) this.jo.pistola.municio = r.municio;
  }

  /** Una petita sacsejada de càmera amb cada tret. */
  sacsejaTret() {
    if (!this.motor) return;
    this.motor.inclinacio = Math.min(1.2, this.motor.inclinacio + 0.02);
  }

  /**
   * Torna a agafar el punter quan s'acaba un minijoc (l'alliberen a posta
   * perquè es pugui jugar). El navegador pot dir que no: llavors el cartell
   * de «clica la imatge» ja hi és.
   */
  recuperaPunter() {
    if (!this.teniaPunter || document.pointerLockElement === this.llenc) return;
    try {
      this.llenc.requestPointerLock?.();
    } catch { /* el navegador no ha volgut: el cartell ho diu */ }
  }

  /** La posició hi va sempre: el servidor comprova abasts. */
  async enviaAccio(ruta, cos) {
    const p = this.motor.camera.position;
    const r = await this.post(ruta, { ...cos, x: p.x, z: p.z });
    if (r.error) {
      this.flaix(r.error, 'mal');
      so.error?.();
      return null;
    }
    sfx.alRuta(ruta, cos, r);
    return r;
  }

  /* -------------------------------------------------------------------- xat */

  obreXat() {
    const camp = this.arrel.querySelector('.nit-xat input');
    if (!camp) return;
    this.escrivint = true;
    this.motor.tecles.clear();
    this.arrel.querySelector('.nit-xat')?.classList.add('obert');
    document.exitPointerLock?.();
    camp.focus();
  }

  tancaXat() {
    const camp = this.arrel.querySelector('.nit-xat input');
    this.escrivint = false;
    this.arrel.querySelector('.nit-xat')?.classList.remove('obert');
    if (camp) camp.blur();
  }

  async diu(text) {
    const net = String(text || '').trim();
    this.tancaXat();
    if (!net) return;
    await this.post('/parla', { text: net });
    this.refresca();
  }

  /* ----------------------------------------------------------- nova partida */

  async tornaAJugar() {
    this.canviant = true;
    let nova = null;
    if (this.falsa) {
      this.falsa.reinicia?.();
      if (!this.falsa.reinicia) this.falsa = new NitFalsa({ rol: this.rol });
    } else {
      await this.post('/reinicia', {});
      // El servidor torna la vista de la partida nova: val més aquesta que
      // no pas tornar-la a demanar i arriscar-se a llegir la d'abans.
      nova = await this.post('/comenca', {});
    }
    this.finalObert = this.tanca(this.finalObert);
    this.res = this.tanca(this.res);
    this.llits.buida?.();
    this.zombis.buida();
    const i = INICI[this.rol] || { x: 0, z: 0, gir: 0 };
    this.motor.situa(i.x, i.z, i.gir);
    this.ultim = {};
    this.fase = null; // perquè la fase nova compti com a canvi encara que sigui la mateixa
    this.mort = false;
    this.vidaAbans = null;
    this.canviant = false;
    if (nova && !nova.error && (nova.fase || nova.estat)) this.aplica(nova);
    else this.refresca();
  }

  async comenca() {
    this.canviant = true;
    const v = await this.post('/comenca', {});
    this.canviant = false;
    if (v && !v.error && (v.fase || v.estat)) this.aplica(v);
    else this.refresca();
  }
}

/* ------------------------------------------------------------------ pantalla */

/**
 * El HUD sencer. Que sigui tan curt no és mandra: és l'encàrrec.
 *
 *   · la nit, el temps i els curats, a dalt a l'esquerra;
 *   · la fletxa cap al que importa (pacient, pistola o zombi zero);
 *   · què pots fer ara (E davant d'un llit o d'una pistola);
 *   · vida (esquerra baix) i munició (dreta baix);
 *   · la barra del zombi zero, a dalt del centre.
 */
function plantilla() {
  return `
  <canvas class="nit-llenc"></canvas>

  <!-- La barra del zombi zero: només surt quan el tens a la vista. -->
  <div class="nit-boss ocult"><div class="nit-boss-barra"><i></i></div></div>
  <div class="nit-temps ocult"></div>

  <div class="nit-punt"></div>

  <!-- Què pots fer ara mateix. Cada acció porta la tecla escrita. -->
  <div class="nit-pots ocult">
    <b class="nit-pots-qui"></b>
    <span class="nit-pots-on"></span>
    <div class="nit-pots-tecles"></div>
  </div>

  <div class="nit-municio ocult"><b>0</b></div>

  <div class="nit-mapa"><canvas width="150" height="150"></canvas></div>

  <canvas class="nit-sang"></canvas>
  <div class="nit-dany"></div>

  <div class="nit-flaix ocult"></div>

  <div class="nit-xat">
    <div class="nit-xat-llista"></div>
    <form><input type="text" maxlength="200" placeholder="Digues-ho i prem Enter" autocomplete="off" /></form>
  </div>

  <div class="nit-clica ocult">
    <b>Clica per moure’t</b>
  </div>

  <div class="nit-vestidor ocult">
    <b>DE GUÀRDIA</b>
    <span>Prem <kbd>ESPAI</kbd> per començar la nit</span>
  </div>

  <!-- Has mort: una sola línia. -->
  <div class="nit-mort ocult"><span class="nit-mort-cua"></span></div>

  <div class="nit-capa"></div>`;
}

/**
 * Munta una partida i la deixa jugant.
 *
 * Si no hi ha codi, en crea una de nova i s'hi uneix; si el servidor no
 * respon, juga amb la partida falsa de `nit-falsa.js` perquè la pantalla es
 * pugui veure i provar igualment.
 */
export async function arrencaNit(arrel, opcions = {}) {
  const {
    rol = 'direccio', nom = 'Jo', base = '', dificultat, falsa = false, alMenu = null,
    // `jaUnit` el posa el menú, que ja ha agafat el càrrec a la sala d'espera.
    jaUnit = false,
    // Per a les proves amb diverses persones: no posar la nit en marxa fins que algú ho demani.
    comenca = true,
    // La nit del tutorial: no s'envia res al servidor.
    nitPropia = null,
  } = opcions;
  if (nitPropia) {
    const joc = new JocNit(arrel, { codi: null, rol, nom, base, nitPropia, alMenu });
    await joc.munta();
    return joc;
  }
  let codi = opcions.codi || null;
  const api = new ApiNit(base);
  let sensServidor = falsa;
  // La nit no es posa en marxa fins que el joc és muntat: la cinemàtica d'incident
  // la cronometra el servidor, i si arrenca mentre es carrega l'hospital el
  // jugador se la perd sencera.
  let cal_comencar = false;

  if (!sensServidor) {
    if (!codi) {
      const r = await api.post('', { dificultat });
      if (r.codi) codi = r.codi;
      else sensServidor = true;
    }
    if (codi) {
      if (!jaUnit) {
        const u = await api.post('/uneix', { codi, rol, nom });
        if (u.error && /servidor|connexió/.test(u.error)) sensServidor = true;
      }
      const v = await api.vista(codi, rol);
      if (v.error) sensServidor = true;
      else if (v.estat === 'vestidor' || v.fase === 'vestidor') cal_comencar = true;
    }
  }

  const joc = new JocNit(arrel, { codi, rol, nom, base, falsa: sensServidor, alMenu });
  await joc.munta();
  if (cal_comencar && comenca) await joc.comenca();
  if (sensServidor) joc.flaix('sense servidor: partida de prova', 'mal');
  return joc;
}

export default arrencaNit;
export { proximQueImporta, cap_on, LlitsSuccedani, minijocsSuccedani, faseDe };
