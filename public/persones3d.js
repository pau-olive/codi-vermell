/* ==========================================================================
   CODI VERMELL — les persones modelades, amb pell i animades
   --------------------------------------------------------------------------
   Germà de `hospital3d.js`. Aquell canvia l'edifici de caixes pel model de
   Blender; aquest fa el mateix amb la GENT: vesteix l'esquelet de
   `personatges.js` amb els cossos de `model/persones.glb`, que surten de
   `eines-3d/persones.py`, i li dona les animacions que s'hi couen.

   QUÈ PORTA EL MODEL
   ------------------
   · Dotze COSSOS AMB PELL (`cos.<ofici>.<h|d>`): una malla contínua per
     persona —tronc, cames, braços, mans amb dits, sabates i la roba de
     l'ofici— amb pesos d'esquelet. Sis oficis per dues siluetes.
   · Les PECES RÍGIDES DEL CAP (`cap.cara`, `cap.ull`, els pentinats, les
     mascaretes...), cadascuna amb l'origen al seu os.
   · L'ESQUELET, amb els MATEIXOS noms que els grups d'articulació de
     `creaFigura()` (`maluc`, `tronc`, `cap`, `brac0`...) i la mateixa
     orientació de repòs (nul·la), més els quatre ossos que el joc no tenia:
     `pit` (la respiració), `ull0/1` (el parpelleig), `ma0/1` i `peu0/1`.
   · NOU ANIMACIONS: quiet, camina, ajup, cura, mira, assegut, gesticula,
     vota i respira.
   · UN LLIT D'HOSPITAL, el dels ferits.

   LA DECISIÓ QUE HO LLIGA TOT: ELS OSSOS SÓN ELS GRUPS DEL JOC
   ------------------------------------------------------------
   No es fa servir l'esquelet del `.glb`. Cada figura continua tenint el seu
   arbre de grups (el que munta `creaFigura()` i giren les postures de
   `personatges.js`, `llits.js` i `reunio3d.js`), i el cos modelat s'hi
   LLIGA: un `THREE.Skeleton` els accepta com a ossos tal qual, perquè
   només en llegeix `matrixWorld`. Resultat:

     · una postura escrita a mà (`b.rotation.x = -0.6`) deforma el cos
       modelat igual que abans movia una capsa, sense tocar-ne ni una;
     · una animació de Blender es reprodueix amb un `THREE.AnimationMixer`
       damunt dels MATEIXOS grups, perquè el mesclador lliga les pistes pel
       NOM del node (vegeu `animador()`).

   Les dues coses conviuen: qui vol animació la demana, i qui fa la seva
   postura a mà la continua fent.

   SI EL MODEL NO HI ÉS, NO PASSA RES
   ----------------------------------
   `personatges.js` munta SEMPRE la figura de capses. `vesteix()` només en
   canvia les malles si el `.glb` ha arribat; si no, torna `false` i la
   figura es queda de capses, que és el joc de sempre. `animador()` torna
   `null` i qui anima continua amb els seus sinus. Aquest mòdul no pot
   petar: el pitjor que passa és que es jugui amb capses.

   SÍNCRON CONTRA ASÍNCRON
   -----------------------
   `creaFigura()` és síncrona (la criden el motor, els llits i la sala de
   reunions sense esperar ningú) i carregar un `.glb` no ho és. Per això
   `personatges.js` espera el model a l'ARREL del mòdul (`await
   preparaPersones()`): quan algú pot cridar `creaFigura()`, ja se sap per
   a tota la partida si hi ha model o no, i no hi pot haver mitja planta de
   gent modelada i mitja de cubs. L'espera té un TEMPS MÀXIM: passat aquest,
   es juga amb capses.
   ========================================================================== */

'use strict';

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import './carrega.js';

const RUTA = 'model/persones.glb';

/**
 * Temps màxim que el joc espera el model abans de jugar amb les capses. Són
 * uns quatre megues: per la xarxa de casa, un segon; per una connexió
 * dolenta, més. Quinze segons és el que es pot esperar a la pantalla de
 * càrrega sense que sembli penjat.
 */
const ESPERA = 15000;

/** Estat visible des de fora, per a les proves. */
export const estat = {
  carregat: false,
  error: null,
  ms: 0,
  cossos: 0,      // quants cossos amb pell porta el model
  peces: 0,       // quantes peces rígides (cap, llit)
  oclusio: false, // si porten l'oclusió cuita al color de vèrtex
  animacions: 0,  // quants clips (vegeu `clips()`)
  vestides: 0,    // quantes figures s'han vestit amb el model fins ara
};

/** El model ja processat, o `null` si es juga amb capses. */
let MODEL = null;

/** La taula de geometries de `personatges.js`, per reconèixer-ne les peces. */
let TAULA_JOC = null;

/* ==========================================================================
   ELS CLIPS
   ========================================================================== */

/**
 * Els clips de `THREE.AnimationClip`, ja NETEJATS, pel seu nom. Buit (`{}`)
 * si no hi ha model.
 *
 * L'exportador de Blender escriu les tres pistes (gir, posició i escala) de
 * TOTS els ossos a cada clip, encara que no es moguin. Tal qual, serien un
 * perill: una pista de posició clavaria cada articulació a la cota de repòs
 * del model i una figura asseguda (el maluc a 0,53) s'aixecaria fins a 0,84.
 * Per això es queden només:
 *   · els GIRS que fan alguna cosa (els que són sempre la identitat fora);
 *   · la POSICIÓ del maluc quan es mou (la caminada bota, l'ajupit baixa);
 *   · cap escala.
 */
let CLIPS = {};
export function clips() {
  return CLIPS;
}

const QUAT_REPOS = [0, 0, 0, 1];

function esConstant(pista, igualA) {
  const v = pista.values;
  const n = pista.getValueSize();
  for (let i = 0; i < v.length; i++) {
    const ref = igualA ? igualA[i % n] : v[i % n];
    if (Math.abs(v[i] - ref) > 1e-4) return false;
  }
  return true;
}

function netejaClip(clip, repos) {
  const pistes = clip.tracks.filter((p) => {
    const punt = p.name.lastIndexOf('.');
    const node = p.name.slice(0, punt);
    const prop = p.name.slice(punt + 1);
    if (prop === 'quaternion') return !esConstant(p, QUAT_REPOS);
    if (prop === 'position') return node === 'maluc' && !esConstant(p, repos.maluc);
    return false;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, pistes);
}

/** Variants d'un clip sense alguns ossos, o additives. Es fan un cop. */
const variants = new Map();

/**
 * Un clip, sense els ossos de `sense` i, si `additiu`, convertit en
 * diferència respecte del seu primer fotograma.
 *
 * `sense` és el que deixa que qui porta una carpeta camini amb el clip de
 * Blender i amb el braç de la carpeta quiet. `additiu` és el que deixa que
 * una postura escrita a mà (asseguda amb un cafè, braços creuats) es
 * mantingui i el clip només hi sumi la vida: el pes que va d'un peu a
 * l'altre, l'esquena que es gronxa.
 */
export function clip(nom, { sense = null, additiu = false } = {}) {
  const base = CLIPS[nom];
  if (!base) return null;
  const clau = `${nom}|${additiu ? 'a' : ''}|${(sense || []).join(',')}`;
  let c = variants.get(clau);
  if (c) return c;
  c = base.clone();
  if (sense?.length) {
    c.tracks = c.tracks.filter((p) => !sense.includes(p.name.slice(0, p.name.lastIndexOf('.'))));
  }
  if (additiu) THREE.AnimationUtils.makeClipAdditive(c);
  c.name = clau;
  variants.set(clau, c);
  return c;
}

/** Els ossos d'un braç, per a `sense`. */
export const OSSOS_BRAC = [
  ['brac0', 'avantbrac0', 'ma0'],
  ['brac1', 'avantbrac1', 'ma1'],
];

/**
 * QUI ANIMA UNA FIGURA. Un `AnimationMixer` amb una acció a la vegada i
 * fosa entre accions. Torna `null` si no hi ha clips: qui el demana ha de
 * continuar amb el que ja feia.
 *
 *   const a = animador(figura);
 *   a?.fes('camina');           // canvia d'acció (amb fosa)
 *   a?.avanca(dt);              // pel rellotge
 *   a?.posa(0.3);               // o escrutat: el 30 % del clip
 *   a?.atura();                 // torna la figura a com era abans
 *
 * Quan una acció s'atura del tot, el mesclador torna cada articulació al
 * valor que tenia quan va començar (`restoreOriginalState`): una postura a
 * mà que hi hagués a sota hi torna sola.
 */
export function animador(figura) {
  if (!MODEL || !Object.keys(CLIPS).length) return null;
  return new Animador(figura);
}

class Animador {
  constructor(figura) {
    this.mescla = new THREE.AnimationMixer(figura);
    this.accio = null;
    this.nom = null;
  }

  /** Posa una acció. `opcions` com a `clip()`, més `fosa` en segons. */
  fes(nom, { sense = null, additiu = false, fosa = 0.25 } = {}) {
    const c = clip(nom, { sense, additiu });
    if (!c) return null;
    if (this.nom === c.name) return this.accio;
    const nova = this.mescla.clipAction(c);
    nova.reset();
    nova.setEffectiveWeight(1);
    nova.play();
    if (this.accio) {
      if (fosa > 0) this.accio.crossFadeTo(nova, fosa, false);
      else this.accio.stop();
    }
    this.accio = nova;
    this.nom = c.name;
    return nova;
  }

  avanca(dt) {
    if (this.accio) this.mescla.update(dt);
  }

  /** Escruta el clip actual: `fraccio` entre 0 i 1 del seu cicle. */
  posa(fraccio, dt = 0) {
    if (!this.accio) return;
    const d = this.accio.getClip().duration;
    this.accio.time = (((fraccio % 1) + 1) % 1) * d;
    this.mescla.update(dt); // dt només fa avançar les foses
    // `update` també ha mogut el rellotge de l'acció: es torna a clavar.
    this.accio.time = (((fraccio % 1) + 1) % 1) * d;
  }

  atura() {
    this.mescla.stopAllAction();
    this.accio = null;
    this.nom = null;
  }
}

/**
 * Animació sense ningú que la mogui: es fa córrer just abans de dibuixar la
 * figura (`onBeforeRender` del cos), de manera que només es calcula quan es
 * veu i ningú no l'ha de cridar des del bucle. És el que fan servir els
 * ferits —que els pinta `llits.js` i els d'ambient `Poblacio`—, perquè així
 * respiren igual en totes dues bandes sense que cap de les dues ho sàpiga.
 *
 * Sempre ADDITIVA: el ferit està estirat amb una postura a mà, i el clip
 * només hi suma els moviments petits.
 */
export function animaSola(figura, nom, ritme = 1) {
  const a = animador(figura);
  const cos = figura.getObjectByProperty('isSkinnedMesh', true);
  if (!a || !cos) return null;
  a.fes(nom, { additiu: true, fosa: 0 });
  const rellotge = typeof performance !== 'undefined' ? performance : Date;
  // Cada ferit en un punt diferent del cicle: si no, la sala respira a cor.
  let abans = rellotge.now() / 1000 - Math.random() * 10;
  cos.onBeforeRender = () => {
    const ara = rellotge.now() / 1000;
    // Una pestanya amagada mitja hora no ha de fer un salt de mitja hora.
    a.avanca(Math.min(0.1, ara - abans) * ritme);
    abans = ara;
  };
  return a;
}

/* ==========================================================================
   L'OCLUSIÓ
   ========================================================================== */

/**
 * Les peces del model porten cuita l'oclusió ambiental —la fosca que fan
 * les peces del cos entre elles: sota la barbeta, a les aixelles, a les
 * conques dels ulls— com a color de vèrtex, que Three multiplica pel color
 * difús. Però `vertexColors` és del MATERIAL, i els materials de
 * `personatges.js` es comparteixen amb les coses que continuen sent capses
 * (la carpeta, el mòbil): una geometria sense color de vèrtex amb un
 * material que en demana es pinta NEGRA. Per això, si hi ha oclusió, totes
 * les geometries de la taula del joc reben un color de vèrtex blanc, que
 * multiplicat no fa res.
 */
export function ambOclusio() {
  return estat.oclusio;
}

function blanquejaLaResta(G) {
  for (const geo of Object.values(G)) {
    if (!geo || !geo.attributes?.position || geo.attributes.color) continue;
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  }
}

/* ==========================================================================
   LA CÀRREGA
   ========================================================================== */

/**
 * EL PUNT QUE ES PERD PEL CAMÍ. El `GLTFLoader` passa els noms de node per
 * `sanitizeNodeName()`, que TREU els punts (`cap.ull` → `capull`), i a una
 * malla de diversos materials la parteix en fills amb sufixos. Per no
 * dependre de cap de les dues coses, el nom es llegeix del JSON del fitxer
 * a través de les associacions del carregador: és el nom tal com el va
 * escriure Blender.
 */
function nomDeNode(gltf, o) {
  const json = gltf.parser.json;
  for (let x = o; x; x = x.parent) {
    const a = gltf.parser.associations.get(x);
    if (a && a.nodes !== undefined) return json.nodes[a.nodes]?.name || x.name;
  }
  return o.name;
}

/** La zona d'un material: `roba.metge` → `roba` (el sufix és l'ofici). */
const zonaDe = (material) => String(material?.name || '').split('.')[0];

function baixa() {
  return new Promise((resol) => {
    let fet = false;
    const acaba = (valor) => {
      if (fet) return;
      fet = true;
      resol(valor);
    };
    setTimeout(() => {
      if (fet) return;
      estat.error = `no ha arribat en ${ESPERA} ms`;
      acaba(null);
    }, ESPERA);

    try {
      new GLTFLoader().load(
        RUTA,
        (gltf) => {
          try {
            acaba(processa(gltf));
          } catch (e) {
            estat.error = String(e?.message || e);
            acaba(null);
          }
        },
        undefined,
        (e) => {
          estat.error = String(e?.message || e);
          acaba(null);
        },
      );
    } catch (e) {
      estat.error = String(e?.message || e);
      acaba(null);
    }
  });
}

/** Del `.glb` carregat, el que el joc necessita i res més. */
function processa(gltf) {
  gltf.scene.updateWorldMatrix(true, true);
  const cossos = new Map();
  const peces = new Map();
  let esquelet = null;

  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const nom = nomDeNode(gltf, o);
    const part = {
      geo: o.geometry,
      zona: zonaDe(o.material),
      // El color de Blender, per a les peces que no pinta el joc (el blanc
      // de l'ull, el llit). `getHex()` el torna en sRGB, com `mat()`.
      color: o.material?.color ? o.material.color.getHex() : 0xbbbbbb,
    };
    if (o.isSkinnedMesh) {
      esquelet = esquelet || o.skeleton;
      if (!cossos.has(nom)) cossos.set(nom, []);
      cossos.get(nom).push(part);
    } else {
      // Les rígides no porten transformació pròpia, però coure-la val més
      // que confiar-hi.
      part.geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      if (!peces.has(nom)) peces.set(nom, []);
      peces.get(nom).push(part);
    }
  });
  if (!esquelet || !cossos.size) throw new Error('el model no porta cossos amb pell');

  // Els ossos: nom, pare, on són respecte del pare (en repòs) i la matriu
  // inversa d'enllaç, que és la mateixa per a tots els cossos.
  const ossos = esquelet.bones.map((b, i) => ({
    nom: b.name,
    pare: b.parent?.isBone ? b.parent.name : null,
    pos: b.position.clone(),
    inversa: esquelet.boneInverses[i].clone(),
  }));
  const repos = {};
  for (const o of ossos) repos[o.nom] = o.pos.toArray();

  const animacions = (gltf.animations || []).map((c) => netejaClip(c, repos));
  return { cossos, peces, ossos, animacions };
}

/* ==========================================================================
   EL GANXO D'ARRENCADA
   ========================================================================== */

/**
 * Es crida UNA vegada, en arrencar (vegeu `personatges.js`). Torna `true`
 * si hi ha model i `false` si es juga amb capses.
 */
export async function preparaPersones(G) {
  const rellotge = typeof performance !== 'undefined' ? performance : Date;
  const t0 = rellotge.now();
  TAULA_JOC = G;
  let model = null;
  try {
    model = await baixa();
  } catch (e) {
    estat.error = String(e?.message || e);
  }
  estat.ms = Math.round(rellotge.now() - t0);
  if (!model) {
    console.warn('[persones3d] sense model, la gent es juga amb les capses:', estat.error);
    return false;
  }

  MODEL = model;
  CLIPS = {};
  for (const c of model.animacions) CLIPS[c.name] = c;
  estat.animacions = model.animacions.length;
  estat.cossos = model.cossos.size;
  estat.peces = model.peces.size;
  estat.oclusio = [...model.cossos.values()].every((ps) => ps.every((p) => !!p.geo.attributes.color));
  if (estat.oclusio) blanquejaLaResta(G);
  estat.carregat = true;
  console.info(
    `[persones3d] gent modelada · ${estat.cossos} cossos · ${estat.peces} peces · ` +
      `${estat.animacions} animacions · ${estat.ms} ms`,
  );
  return true;
}

/* ==========================================================================
   VESTIR UNA FIGURA
   ========================================================================== */

/**
 * Les peces del cap que `creaCap()` posa i la peça del model que les
 * substitueix. Totes tenen l'origen a l'os `cap` i ja van modelades al seu
 * lloc, de manera que es posen a (0, 0, 0) sense girs ni escales. Les que
 * no surten aquí (mandíbula, nas, orelles, gomes, la segona cella) ja són
 * dins d'una d'aquestes i desapareixen.
 */
const CAP = {
  crani: 'cap.cara',
  cella: 'cap.celles',
  boca: 'cap.boca',
  cabell: 'cap.cabell',
  clatell: 'cap.clatell',
  monyo: 'cap.monyo',
  gorro: 'cap.gorro',
  mascareta: 'cap.mascareta',
};

/** Quina entrada de la taula del joc és aquesta geometria. */
function entradaDe(geo) {
  for (const [k, g] of Object.entries(TAULA_JOC || {})) if (g === geo) return k;
  return null;
}

function grupOs(pare, pos) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.position.copy(pos);
  pare.add(g);
  return g;
}

/**
 * Canvia les capses d'una figura acabada de muntar pel cos modelat. La
 * crida `creaFigura()` ABANS d'aplicar la postura i de posar-hi coses a la
 * mà, de manera que tot el que hi ha penjat en aquell moment és cos.
 *
 * @param {THREE.Object3D} arrel la figura
 * @param {object} c el cos de `creaFigura()` (maluc, tronc, capGrup, bracs,
 *   avantbracs, potes, ulls, tors); s'hi actualitzen `tors` (ara l'os del
 *   pit) i `ulls` (ara els ossos dels ulls), que és el que la gent anima
 * @param {string} ofici metge, infermer, zelador, pacient, periodista, familiar
 * @param {boolean} dona quina de les dues siluetes
 * @param {object} zones material per a cada zona del cos (pell, roba,
 *   pantalo, sabata, bata, fosc, clar, metall) i `mat(color)` per a les
 *   peces de color fix
 * @returns {boolean} si s'ha vestit
 */
export function vesteix(arrel, c, ofici, dona, zones) {
  if (!MODEL) return false;
  const parts =
    MODEL.cossos.get(`cos.${ofici}.${dona ? 'd' : 'h'}`) ||
    MODEL.cossos.get(`cos.familiar.${dona ? 'd' : 'h'}`);
  if (!parts) return false;

  // 1. Els ossos: els grups del joc pel seu nom, i els que falten es creen
  //    al lloc que diu el model (respecte del pare, en repòs).
  const ossos = new Map();
  arrel.traverse((o) => {
    if (o.isGroup && o.name) ossos.set(o.name, o);
  });
  for (const o of MODEL.ossos) {
    if (ossos.has(o.nom)) continue;
    const pare = o.pare ? ossos.get(o.pare) : null;
    if (!pare) return false; // un esquelet que no encaixa: millor capses
    const g = grupOs(pare, o.pos);
    g.name = o.nom;
    ossos.set(o.nom, g);
  }

  // 2. Fora les capses del cos i del cap; les del cap que tenen peça al
  //    model, canviades.
  const fora = [];
  arrel.traverse((o) => {
    if (o.isMesh) fora.push(o);
  });
  for (const m of fora) {
    const k = entradaDe(m.geometry);
    let peca = CAP[k];
    // La mascareta de sota la barbeta és la mateixa capsa que la posada,
    // més avall: es reconeix per on és.
    if (k === 'mascareta' && m.position.y < 0) peca = 'cap.mascareta-avall';
    const model = peca && MODEL.peces.get(peca);
    if (model) {
      for (const p of model) c.capGrup.add(new THREE.Mesh(p.geo, m.material));
    }
    m.parent.remove(m);
  }

  // 3. Els ulls: l'ull modelat (blanc, iris, parpella) penja del seu os, que
  //    és el que el joc escala per parpellejar.
  const ull = MODEL.peces.get('cap.ull');
  for (let i = 0; i < 2; i++) {
    const os = ossos.get(`ull${i}`);
    if (ull) for (const p of ull) os.add(new THREE.Mesh(p.geo, zones.mat(p.color)));
    if (c.ulls) c.ulls[i] = os;
  }
  c.tors = ossos.get('pit');
  // Les mans també passen a ser els seus ossos: alguna postura en gira una.
  if (c.mans) for (let i = 0; i < 2; i++) c.mans[i] = ossos.get(`ma${i}`);

  // 4. El cos amb pell. Un `Skeleton` per figura amb els grups del joc com a
  //    ossos, i una malla per zona de material que el comparteixen.
  const esquelet = new THREE.Skeleton(
    MODEL.ossos.map((o) => ossos.get(o.nom)),
    MODEL.ossos.map((o) => o.inversa),
  );
  const identitat = new THREE.Matrix4();
  const lodsFigura = [];
  for (const p of parts) {
    const m = new THREE.SkinnedMesh(p.geo, zones[p.zona] || zones.roba);
    // Enllaçat a la identitat: la malla és filla de l'arrel i a l'origen,
    // i el model es va exportar amb l'arrel a l'origen. Sense passar la
    // matriu, `bind()` faria servir la posició al món d'aquell moment.
    m.bind(esquelet, identitat);
    // L'esfera de retall, a mà i generosa: la calculada sortiria de la
    // postura d'aquell instant, i un ajupit o un braç alçat quedarien fora.
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
    m.name = `cos-${p.zona}`;
    arrel.add(m);
    lodsFigura.push({ m, alta: p.geo, baixa: geoBaixa(p.geo) });
  }
  LODS.push({ arrel, malles: lodsFigura });
  estat.vestides++;
  return true;
}

/* ------------------------------------------------------------------ LOD
   Una persona costa ~13 000 triangles i en surten vint-i-pico a la vista al
   passadis. De lluny n'hi ha prou amb una versio decimada (agrupant vertexs
   en una graella de 4 cm: la silueta es manté, el pes cau a una quarta
   part) i a partir de 45 m la boira ja se l'ha menjat: no es dibuixa. */
const LODS = [];
const cacheBaixa = new WeakMap();
let DIST_BAIXA = 10;
let DIST_FORA = 38;

/** Radis del LOD segons la qualitat (1 = normal; vegeu `qualitat.js`). */
export function posaLOD(k) {
  DIST_BAIXA = 10 * k;
  DIST_FORA = Math.min(38 * k, 85);
}
const CEL = 0.04;

function geoBaixa(geo) {
  if (cacheBaixa.has(geo)) return cacheBaixa.get(geo);
  let res = null;
  try {
    const pos = geo.attributes.position;
    const idx = geo.index;
    if (idx) {
      const mapa = new Map();
      const nou = new Int32Array(pos.count);
      const reps = [];
      for (let i = 0; i < pos.count; i++) {
        const k = `${Math.round(pos.getX(i) / CEL)},${Math.round(pos.getY(i) / CEL)},${Math.round(pos.getZ(i) / CEL)}`;
        let r = mapa.get(k);
        if (r === undefined) {
          r = reps.length;
          mapa.set(k, r);
          reps.push(i);
        }
        nou[i] = r;
      }
      const tris = [];
      for (let i = 0; i < idx.count; i += 3) {
        const a = nou[idx.getX(i)];
        const b = nou[idx.getX(i + 1)];
        const c = nou[idx.getX(i + 2)];
        if (a !== b && b !== c && a !== c) tris.push(a, b, c);
      }
      if (tris.length / 3 < idx.count / 3 * 0.7 && tris.length > 30) {
        const g = new THREE.BufferGeometry();
        for (const [nom, at] of Object.entries(geo.attributes)) {
          const n = at.itemSize;
          const arr = new at.array.constructor(reps.length * n);
          for (let j = 0; j < reps.length; j++) for (let q = 0; q < n; q++) arr[j * n + q] = at.array[reps[j] * n + q];
          g.setAttribute(nom, new THREE.BufferAttribute(arr, n, at.normalized));
        }
        g.setIndex(tris);
        res = g;
      }
    }
  } catch {
    res = null;
  }
  cacheBaixa.set(geo, res);
  return res;
}

let tLod = 0;
const _v = new THREE.Vector3();
/** Crida-ho a cada fotograma des del motor; fa la feina un de cada quatre. */
export function actualitzaLOD(cam, tapat) {
  if (++tLod % 4) return;
  if (tLod % 240 === 0) {
    for (let i = LODS.length - 1; i >= 0; i--) if (!LODS[i].arrel.parent) LODS.splice(i, 1);
  }
  for (const f of LODS) {
    f.arrel.getWorldPosition(_v);
    const d = Math.hypot(_v.x - cam.x, _v.z - cam.z);
    const lluny = d > DIST_BAIXA;
    const fora = d > DIST_FORA || (tapat ? tapat(_v.x, _v.z) : false);
    if (!f.rigides) {
      f.rigides = [];
      f.arrel.traverse((o) => {
        if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes?.position) return;
        const geo = o.geometry;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const r = geo.boundingSphere.radius;
        if (r > 0.2) return;
        const tri = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        f.rigides.push({ m: o, alta: geo, baixa: tri > 400 ? geoBaixa(geo) : null, minuscula: r < 0.05 });
      });
    }
    for (const l of f.rigides) {
      const g = lluny && l.baixa ? l.baixa : l.alta;
      if (l.m.geometry !== g) l.m.geometry = g;
      const amaga = fora || (lluny && l.minuscula);
      if (l.m.visible === amaga) l.m.visible = !amaga;
    }
    for (const l of f.malles) {
      const g = lluny && l.baixa ? l.baixa : l.alta;
      if (l.m.geometry !== g) l.m.geometry = g;
      if (l.m.visible === fora) l.m.visible = !fora;
    }
  }
}

/** La geometria d'una peça rígida del model (`cap.gorro`...), o `null`. */
export function pecaModel(nom) {
  return MODEL?.peces.get(nom)?.[0]?.geo || null;
}

/**
 * El llit modelat, si n'hi ha: un grup amb una malla per material, al
 * conveni de `creaPacientEstirat()` (capçal a −Z, matalàs a 0,92).
 */
export function llitModelat(mat) {
  const parts = MODEL?.peces.get('llit');
  if (!parts) return null;
  const g = new THREE.Group();
  for (const p of parts) g.add(new THREE.Mesh(p.geo, mat(p.color)));
  return g;
}

// Ganxo de proves, com la resta del joc: des de fora es pot mirar si la gent
// és modelada sense haver-ho d'endevinar per la imatge.
if (typeof window !== 'undefined') window.__PERSONES3D = estat;
