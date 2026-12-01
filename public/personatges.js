/* ==========================================================================
   CODI VERMELL — personatges
   --------------------------------------------------------------------------
   Tota la gent de l'hospital surt d'aquí: direcció mèdica, infermeria,
   zeladors, pacients, premsa i familiars. Les figures es munten amb capses,
   cilindres i esferes, i si hi ha el model de Blender (`persones3d.js`) es
   VESTEIXEN: les capses se'n van i el cos modelat, amb pell, es lliga als
   mateixos grups d'articulació, que fan d'ossos. El dia de la defensa el
   joc no pot dependre de la xarxa: sense model, les capses.

   Decisions que val la pena explicar:

   · Geometries i materials es creen UN SOL COP en carregar el mòdul i es
     comparteixen entre tothom. Amb quaranta persones a l'escena, una
     geometria per braç voldria dir centenars de buffers a la GPU per
     dibuixar sempre el mateix cilindre.

   · L'esquelet és l'ÚNICA costura amb el model. Les postures giren grups
     (`maluc`, `tronc`, `brac0`...) i no saben si en pengen capses o un cos
     amb pell: `vesteix()` (a `persones3d.js`) canvia les malles i deixa els
     grups, de manera que cap postura, cap llit ni la sala de reunions se
     n'assabenta, i el camí de tornada (treure el `.glb`) no demana tocar
     res. Les animacions de Blender mouen aquests mateixos grups pel seu nom
     (`animador()`).

   · El cos té articulacions de debò: genoll, colze i cintura. El genoll ja
     hi era (sense ell el pas sembla una tisora); el colze i la cintura són
     el que permet que algú creui els braços, miri el mòbil o es recolzi al
     taulell. Amb un braç d'una sola peça totes les postures acaben sent la
     mateixa: els braços penjats.

   · Les rotacions dels membres van en ordre 'YXZ'. Un braç penja per l'eix
     −Y, i en l'ordre per omissió ('XYZ') el gir en Y s'aplica primer i no
     fa res: no es pot aixecar l'avantbraç i després creuar-lo davant del
     pit. Amb 'YXZ' sí.

   · Res d'atzar en viu. La variació (alçada, pell, cabell, mascareta) surt
     d'un hash de la posició, i on és cadascú a cada instant és una funció
     del rellotge. La postura ve de les dades. Dues partides tenen la
     mateixa gent al mateix lloc fent el mateix: el mapa i les indicacions
     del tutorial han de valer sempre.

   · Els recorreguts dels que caminen van per dins dels passadissos i tornen
     pel mateix camí (vaivé). Així cap tram pot creuar una paret, que és el
     que passaria amb un circuit tancat mal tallat.

   · L'animació la paga qui la veu: més enllà d'uns metres només es mou la
     gent que camina (i només de lloc, no de cames), i de ben lluny no es
     dibuixa. Amb l'escena plena, això és la diferència entre jugar-hi i
     mirar-s'ho a batzegades.
   ========================================================================== */

'use strict';

import * as THREE from './vendor/three.module.min.js';
import { creaCadira } from './mobiliari.js';
import {
  preparaPersones, ambOclusio, vesteix, animador, animaSola, llitModelat, OSSOS_BRAC,
} from './persones3d.js';

/* ------------------------------------------------------------- materials */

const materials = new Map();

/**
 * La resta de l'escena pinta amb una mica d'emissiva pròpia perquè les
 * cantonades d'una sala de trenta metres no quedin negres. La gent fa el
 * mateix: si no, una infermera al fons d'un passadís és una silueta negra.
 */
function mat(color, emissiva = 0.16) {
  const clau = `${color}-${emissiva}`;
  let m = materials.get(clau);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color,
      emissive: color,
      emissiveIntensity: emissiva,
      // Amb el model, les peces porten l'oclusió ambiental cuita al color de
      // vèrtex i Three la multiplica pel color de l'ofici: és el que fa que
      // una aixella o una conca d'ull siguin fosques amb una llum que no fa
      // ombres. Amb capses no n'hi ha cap i l'interruptor queda apagat.
      // Només es pot encendre per a tothom alhora, i per això `persones3d.js`
      // s'encarrega que TOTES les geometries en tinguin (vegeu `ambOclusio`).
      vertexColors: ambOclusio(),
    });
    materials.set(clau, m);
  }
  return m;
}

/* ----------------------------------------------------------- geometries */

/** Cilindre amb l'origen a l'extrem de dalt, per penjar-lo d'una articulació. */
function penjant(dalt, baix, llarg, cares = 7) {
  const g = new THREE.CylinderGeometry(dalt, baix, llarg, cares);
  g.translate(0, -llarg / 2, 0);
  return g;
}

/* Mides del cos. Sumades donen una persona de 1,72 m: el maluc a 0,84, el
   genoll a 0,44 i la barbeta a 1,48, que són les proporcions d'un adult
   mitjà. Si es toca una, s'han de tornar a mirar totes. */
const CUIXA = 0.40;
const CANYA = 0.44;
const MALUC = CUIXA + CANYA;
const BRAC = 0.30;
const AVANTBRAC = 0.27;
const SEIENT = 0.46; // alçada de la cadira de la sala d'espera

const G = {
  /* --- tronc */
  pelvis: new THREE.BoxGeometry(0.3, 0.2, 0.21),
  ventre: new THREE.BoxGeometry(0.32, 0.22, 0.2),
  // El pit és més ample que el ventre: aquesta diferència és la cintura, i
  // és el que fa que una figura de capses tingui silueta de persona i no de
  // caixa de cartró.
  pit: new THREE.BoxGeometry(0.36, 0.34, 0.23),
  espatlla: new THREE.SphereGeometry(0.068, 8, 6),
  // El coll només existeix al model, dins del cos amb pell. Amb capses no
  // n'hi ha mai hagut: el cap seu damunt del pit i, com que la barbeta és
  // una capsa ampla, el forat no es veu. Buida vol dir «no es posa».
  coll: null,

  /* --- cap */
  crani: new THREE.SphereGeometry(0.105, 12, 9),
  mandibula: new THREE.BoxGeometry(0.145, 0.1, 0.155),
  nas: new THREE.BoxGeometry(0.036, 0.055, 0.045),
  orella: new THREE.BoxGeometry(0.022, 0.055, 0.035),
  ull: new THREE.BoxGeometry(0.026, 0.021, 0.03),
  cella: new THREE.BoxGeometry(0.055, 0.015, 0.022),
  boca: new THREE.BoxGeometry(0.052, 0.013, 0.02),
  cabell: new THREE.SphereGeometry(0.113, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
  clatell: new THREE.BoxGeometry(0.2, 0.26, 0.09),
  monyo: new THREE.SphereGeometry(0.062, 8, 6),

  /* --- membres */
  brac: penjant(0.062, 0.048, BRAC),
  avantbrac: penjant(0.047, 0.039, AVANTBRAC),
  ma: new THREE.SphereGeometry(0.05, 7, 5),
  cuixa: penjant(0.088, 0.072, CUIXA),
  canya: penjant(0.064, 0.051, CANYA),
  sola: new THREE.BoxGeometry(0.1, 0.035, 0.27),
  empenya: new THREE.BoxGeometry(0.095, 0.062, 0.15),

  /* --- roba i ofici */
  faldo: new THREE.CylinderGeometry(0.168, 0.21, 0.46, 8),
  solapa: new THREE.BoxGeometry(0.07, 0.24, 0.02),
  butxaca: new THREE.BoxGeometry(0.11, 0.1, 0.012),
  estetoscopi: new THREE.TorusGeometry(0.1, 0.013, 4, 10),
  campana: new THREE.CylinderGeometry(0.03, 0.03, 0.014, 8),
  mascareta: new THREE.BoxGeometry(0.16, 0.085, 0.05),
  goma: new THREE.BoxGeometry(0.01, 0.012, 0.09),
  gorro: new THREE.SphereGeometry(0.122, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
  acreditacio: new THREE.BoxGeometry(0.085, 0.055, 0.012),
  cordo: new THREE.BoxGeometry(0.012, 0.22, 0.012),

  /* --- coses de la mà */
  camera: new THREE.BoxGeometry(0.19, 0.13, 0.13),
  objectiu: new THREE.CylinderGeometry(0.05, 0.055, 0.11, 8),
  pilot: new THREE.BoxGeometry(0.022, 0.022, 0.022),
  carpeta: new THREE.BoxGeometry(0.21, 0.29, 0.014),
  full: new THREE.BoxGeometry(0.18, 0.25, 0.004),
  pinca: new THREE.BoxGeometry(0.1, 0.03, 0.022),
  boli: new THREE.CylinderGeometry(0.006, 0.006, 0.13, 5),
  mobil: new THREE.BoxGeometry(0.072, 0.14, 0.012),
  pantalla: new THREE.BoxGeometry(0.062, 0.12, 0.004),
  tassa: new THREE.CylinderGeometry(0.038, 0.034, 0.085, 9),
  microfon: new THREE.CylinderGeometry(0.021, 0.021, 0.17, 8),
  escuma: new THREE.SphereGeometry(0.04, 8, 6),
  guants: new THREE.SphereGeometry(0.065, 7, 5),

  /* --- llit d'ambient */
  matalas: new THREE.BoxGeometry(1.0, 0.22, 2.1),
  llencol: new THREE.BoxGeometry(1.02, 0.03, 2.12),
  coixi: new THREE.BoxGeometry(0.78, 0.12, 0.44),
  baseLlit: new THREE.BoxGeometry(0.94, 0.26, 2.0),
  potaLlit: new THREE.BoxGeometry(0.09, 0.42, 0.09),
  roda: new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8),
  capcal: new THREE.BoxGeometry(0.96, 0.46, 0.07),
  barana: new THREE.BoxGeometry(0.04, 0.28, 0.9),
  barraBarana: new THREE.BoxGeometry(0.04, 0.04, 0.92),
  manta: new THREE.BoxGeometry(1.0, 0.22, 1.45),
  doblec: new THREE.BoxGeometry(1.0, 0.06, 0.16),
};

/**
 * LES SEGONES DE CADA PARELLA. Hi ha peces que es posen DUES vegades, una a
 * cada costat (la cella, la solapa, la butxaca). El model porta les dues
 * celles en UNA sola malla: amb un nom propi per a la segona, `vesteix()`
 * posa la peça sencera a la primera i se'n desfà de la segona. Amb capses,
 * les dues entrades són literalment la mateixa geometria.
 */
G.cella2 = G.cella;
G.solapa2 = G.solapa;
G.butxaca2 = G.butxaca;
/* La mascareta de sota la barbeta és el cas invers: amb capses és la
   mateixa capsa girada, i al model és una peça seva, modelada ja plegada. */
G.mascaretaAvall = G.mascareta;

/**
 * Aquí és on la gent es modela, si es pot.
 *
 * L'espera és a l'ARREL del mòdul a posta, i és el punt més delicat del
 * fitxer: aturar aquí l'avaluació atura la de tothom qui importi
 * `personatges.js`, de manera que quan algú pugui cridar `creaFigura()` ja
 * està decidit per sempre si la gent es vesteix amb el model o no. `creaFigura()` continua sent
 * síncrona —el motor, els llits i la sala de reunions la criden sense
 * esperar ningú— i no hi pot haver mitja planta de gent modelada i mitja de
 * cubs.
 *
 * `preparaPersones()` no llança mai i té temps màxim: si el `.glb` no hi és
 * o triga massa, la gent es queda de capses i el joc continua igual.
 * Vegeu `persones3d.js`.
 */
await preparaPersones(G);

/* ---------------------------------------------------------- aparences */

const PELL = [0xe3bf9d, 0xcf9f78, 0xa66f4a, 0xf0d5b6, 0x7d4b2d];
// Els cabells van foscos tret d'un parell de canes: sobre una cara clara,
// un cabell clar no es veu i tothom sembla calb.
const CABELL = [0x241a14, 0x4a3324, 0x1b1410, 0x120f0d, 0x6b3f22, 0xa9a39a];
const CANA = 0xaaa49a;
/** Roba de carrer dels familiars: apagada, que és un hospital de nit. */
const CARRER = [0x6b4f6b, 0x3c5a6e, 0x7a4a3a, 0x40564a, 0x5a5a68, 0x8a6a4a];

/**
 * Què porta cada ofici. És l'única cosa que fa que es distingeixin d'una
 * ullada, i per això els colors són francs: bata blanca, pijama de color,
 * verd de zelador (#3ddc97, el mateix amb què parla en Quim al tutorial).
 *
 * `manegaCurta` deixa l'avantbraç de color de pell: el pijama d'hospital té
 * la màniga curta i, de prop, és el que separa una infermera d'algú amb un
 * jersei blau.
 */
const OFICIS = {
  metge: {
    tors: 0xf2f6f5, bata: 0xf2f6f5, cames: 0x3f6f8e, sabata: 0x23292b,
    estetoscopi: true, mascareta: 0.5, acreditacio: true,
  },
  infermer: {
    tors: 0x2e9ec4, cames: 0x2e9ec4, sabata: 0xe8eeec,
    mascareta: 0.6, acreditacio: true, manegaCurta: true,
  },
  zelador: { tors: 0x3ddc97, cames: 0x2f8f66, sabata: 0x23292b, acreditacio: true, manegaCurta: true },
  pacient: { tors: 0x9fc0cc, bata: 0x9fc0cc, cames: null, sabata: null },
  periodista: { tors: 0x2b3440, cames: 0x1b2027, sabata: 0x15181a },
  familiar: { tors: null, cames: 0x2f3338, sabata: 0x2a2f31 },
};

/**
 * Qui és cada objecte interactiu de `forma: 'persona'` i com està. Viu aquí
 * i no a `mon.js` perquè és una decisió d'aparença: el joc només necessita
 * saber que allà hi ha algú amb qui parlar.
 *
 * El gir importa (conveni del motor: 0 = nord): tothom mira cap a la porta
 * per on hi arribaràs, i així te'ls trobes de cara i no d'esquena. La
 * postura, també: són els tres únics personatges amb qui es parla, i el que
 * estan fent quan els trobes és mitja conversa.
 */
export const OFICI_OBJECTE = {
  // Dinou hores despert: mascareta avall, mà al clatell i la mirada a terra.
  prats: { ofici: 'metge', gir: Math.PI, postura: 'cansat', f: 0.62, trets: { gorro: true, mascaretaAvall: true } },
  // Torn doble a punt de caure: asseguda, colzes als genolls i un cafè.
  'sala-descans': { ofici: 'infermer', gir: Math.PI / 2, postura: 'assegut-cafe', f: 0.33, trets: { mascaretaAvall: true } },
  // La premsa, gravant la porta: càmera a l'ull i el pilot de gravació encès.
  camares: { ofici: 'periodista', gir: 0, postura: 'camera', f: 0.74 },
};

/** Hash estable d'una posició: la mateixa cara al mateix lloc cada partida. */
function llavor(x, z) {
  const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/* ------------------------------------------------------------- figures */

function posa(pare, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  pare.add(m);
  return m;
}

/**
 * Igual que `posa()`, però una entrada buida de la taula vol dir «aquesta
 * peça no es posa» i torna `null`.
 *
 * Hi ha dos motius perquè una entrada sigui buida. Amb capses, el coll: mai
 * no n'hi ha hagut. Amb el model, les peces que han quedat dins d'una altra
 * malla —les espatlles són part del tronc, el nas i les orelles són part de
 * la cara, l'empenya és part de la sabata— i les segones de cada parella.
 * No s'hi posa una malla buida sinó RES: és justament no fer aquestes
 * crides el que fa que una persona modelada es dibuixi amb un terç menys de
 * feina que una de capses.
 */
function posaSi(pare, geo, material, x, y, z) {
  return geo ? posa(pare, geo, material, x, y, z) : null;
}

/** Gira una peça que pot no existir, sense haver de comprovar-ho cada cop. */
function gira(malla, eix, radians) {
  if (malla) malla.rotation[eix] = radians;
  return malla;
}

/** Grup d'articulació: sempre 'YXZ', vegeu la capçalera. */
function articulacio(pare, x, y, z) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.position.set(x, y, z);
  pare.add(g);
  return g;
}

/** El cap, amb cara. De lluny no es veu; de prop és tota la diferència. */
function creaCap(tronc, pell, cabell, f, r, trets) {
  const cap = articulacio(tronc, 0, 0.675, 0);
  cap.name = 'cap'; // vegeu el comentari de noms d'os a `creaFigura()`
  // El crani és una esfera estirada: una esfera perfecta és un globus, i el
  // que fa que es llegeixi com un cap és que sigui més alt que ample i que
  // tingui mandíbula.
  // Amb el model, aquesta peça és el crani, la mandíbula, el nas i les dues
  // orelles alhora: tot el que és pell del cap, en una sola malla.
  posa(cap, G.crani, pell, 0, 0.09, 0).scale.set(0.96, 1.14, 1.04);
  posaSi(cap, G.mandibula, pell, 0, 0.012, 0.014);

  const fosc = mat(0x1a1d22, 0.02);
  const ulls = [
    posa(cap, G.ull, fosc, -0.042, 0.095, 0.099),
    posa(cap, G.ull, fosc, 0.042, 0.095, 0.099),
  ];
  // Celles: dues ratlles de no res que donen expressió. Sense elles, la cara
  // és una màscara amb dos forats.
  const cellaMat = mat(trets.gran ? CANA : 0x2a211b, 0.02);
  gira(posaSi(cap, G.cella, cellaMat, -0.043, 0.128, 0.097), 'z', 0.08);
  gira(posaSi(cap, G.cella2, cellaMat, 0.043, 0.128, 0.097), 'z', -0.08);
  posaSi(cap, G.nas, pell, 0, 0.066, 0.105);
  posaSi(cap, G.orella, pell, -0.103, 0.082, -0.004);
  posaSi(cap, G.orella, pell, 0.103, 0.082, -0.004);

  const ambMascareta = r.mascareta && (f < r.mascareta || trets.mascaretaAvall);
  if (!ambMascareta) posa(cap, G.boca, mat(0x7a4a46, 0.02), 0, 0.018, 0.085);

  // Pentinats: el mateix casquet per a tothom cansa de seguida. La tria surt
  // del hash, de manera que cada persona de l'hospital té sempre el mateix.
  const calb = !trets.gorro && Math.floor(f * 131) % 13 === 0;
  if (!calb) {
    posa(cap, G.cabell, cabell, 0, 0.095, -0.008).scale.set(1, 1.04, 1.03);
    const pentinat = Math.floor(f * 71) % 3;
    if (pentinat === 0) posa(cap, G.clatell, cabell, 0, 0.015, -0.075);
    else if (pentinat === 1) posa(cap, G.monyo, cabell, 0, 0.125, -0.1);
  }
  if (trets.gorro) posa(cap, G.gorro, mat(0x4fa8a0), 0, 0.085, -0.005);

  if (ambMascareta) {
    const tela = mat(0xdfe8e6);
    if (trets.mascaretaAvall) {
      // Mascareta sota la barbeta: el gest de qui fa estona que hauria de
      // plegar. És el detall que explica el personatge sense dir res.
      posa(cap, G.mascaretaAvall, tela, 0, -0.035, 0.055).rotation.x = 0.5;
    } else {
      posa(cap, G.mascareta, tela, 0, 0.042, 0.088);
      // Les gomes fins a les orelles. Amb el model ja van dins de la peça
      // de la mascareta.
      gira(posaSi(cap, G.goma, tela, -0.085, 0.06, 0.055), 'y', 0.5);
      gira(posaSi(cap, G.goma, tela, 0.085, 0.06, 0.055), 'y', -0.5);
    }
  }
  return { cap, ulls };
}

/**
 * Una persona. Mira cap a +Z quan `gir` és 0, igual que les franges de les
 * portes, i té el peu a y=0: així es col·loca amb el mateix criteri que el
 * mobiliari.
 *
 * `trets` són excepcions d'aparença que no es poden deduir del hash (una
 * àvia de la sala d'espera, el gorro de quiròfan del Dr. Prats).
 *
 * Torna el grup amb les articulacions a `userData`, que és el que després
 * belluga `Poblacio`: qui anima no ha de tornar a buscar res per l'arbre.
 */
export function creaFigura(ofici, postura = 'dret', f = 0.5, trets = {}) {
  const r = OFICIS[ofici] || OFICIS.familiar;
  const pell = mat(PELL[Math.floor(f * 97) % PELL.length]);
  const cabell = mat(trets.gran ? CANA : CABELL[Math.floor(f * 311) % CABELL.length]);
  const roba = mat(r.tors ?? CARRER[Math.floor(f * 53) % CARRER.length]);
  const pantalo = r.cames === null ? roba : mat(r.cames ?? CARRER[Math.floor(f * 29) % CARRER.length]);
  // La màniga curta deixa veure l'avantbraç; la bata, no.
  const manega = r.manegaCurta ? pell : roba;

  const arrel = new THREE.Group();
  // Alçades diferents: una fila de gent clavada a la mateixa mida es veu de
  // seguida que és la mateixa figura repetida.
  arrel.rotation.order = 'YXZ';
  arrel.scale.setScalar((trets.gran ? 0.91 : 0.95) + f * 0.09);

  const assegut = postura.startsWith('assegut');
  const maluc = articulacio(arrel, 0, assegut ? SEIENT + 0.07 : MALUC, 0);
  // El tronc penja del maluc i les cames no: així es pot inclinar el cos
  // damunt d'un taulell o deixar caure les espatlles sense que les cames
  // s'inclinin amb ell.
  const tronc = articulacio(maluc, 0, 0, 0);

  posa(maluc, G.pelvis, pantalo, 0, 0.06, 0);
  posa(tronc, G.ventre, roba, 0, 0.22, 0);
  const tors = posa(tronc, G.pit, roba, 0, 0.44, 0);
  // Les espatlles arrodoneixen l'angle del pit: sense elles el braç surt
  // d'una cantonada viva i sembla enganxat amb cola. Amb el model ja van
  // dins de la mateixa malla que el ventre.
  posaSi(tronc, G.espatlla, roba, -0.16, 0.545, 0);
  posaSi(tronc, G.espatlla, roba, 0.16, 0.545, 0);
  // El coll, que només existeix amb el model (vegeu la taula de dalt).
  posaSi(tronc, G.coll, pell, 0, 0, 0);

  if (r.bata) {
    // La bata és una peça a part perquè el que es veu de lluny és el faldó
    // blanc per sota la cintura: sense ell, un metge és un pijama de color.
    // Cònic i de vuit cares: una capsa recta a la cintura no cau com una
    // tela, es queda en caixa.
    const bata = mat(r.bata);
    const fald = posa(maluc, G.faldo, bata, 0, 0.06, 0);
    fald.rotation.y = Math.PI / 8; // una cara plana al davant, no una aresta
    if (ofici === 'metge') {
      const ombra = mat(0xd9e2e0);
      gira(posaSi(tronc, G.solapa, ombra, -0.075, 0.46, 0.118), 'z', 0.12);
      gira(posaSi(tronc, G.solapa2, ombra, 0.075, 0.46, 0.118), 'z', -0.12);
      posaSi(maluc, G.butxaca, ombra, -0.14, 0.09, 0.128);
      posaSi(maluc, G.butxaca2, ombra, 0.14, 0.09, 0.128);
    }
  }
  if (r.estetoscopi) {
    const goma = mat(0x1b2224, 0.05);
    const e = posa(tronc, G.estetoscopi, goma, 0, 0.56, 0.03);
    e.rotation.x = Math.PI / 2 - 0.3;
    posa(tronc, G.campana, mat(0xc6ced0, 0.1), 0.085, 0.47, 0.12);
  }
  if (r.acreditacio) {
    posa(tronc, G.cordo, mat(0x1f2a2e, 0.05), 0.07, 0.49, 0.1).rotation.z = 0.18;
    posa(tronc, G.acreditacio, mat(0xe8eeec), 0.1, 0.37, 0.115);
  }

  const { cap: capGrup, ulls } = creaCap(tronc, pell, cabell, f, r, trets);

  const bracs = [];
  const avantbracs = [];
  const mans = [];
  for (const costat of [-1, 1]) {
    const b = articulacio(tronc, costat * 0.16, 0.54, 0);
    posa(b, G.brac, roba, 0, 0, 0);
    const a = articulacio(b, 0, -BRAC, 0);
    posa(a, G.avantbrac, manega, 0, 0, 0);
    // La mà no és una bola: aixafada i allargada cap endavant, de lluny fa
    // de mà i de prop no fa de pilota de tenis.
    const m = posa(a, G.ma, pell, 0, -AVANTBRAC - 0.025, 0.008);
    m.scale.set(0.86, 0.72, 1.22);
    bracs.push(b);
    avantbracs.push(a);
    mans.push(m);
  }

  const potes = [];
  for (const costat of [-1, 1]) {
    const cuixa = articulacio(maluc, costat * 0.1, 0, 0);
    posa(cuixa, G.cuixa, pantalo, 0, 0, 0);
    const canya = articulacio(cuixa, 0, -CUIXA, 0);
    posa(canya, G.canya, pantalo, 0, 0, 0);
    if (r.sabata) {
      // Amb el model, la sabata és una peça sencera i l'empenya ja hi va
      // dins: la canya hi entra per dalt, com un peu dins d'una sabata.
      const cuir = mat(r.sabata);
      posa(canya, G.sola, cuir, 0, -CANYA + 0.018, 0.055);
      posaSi(canya, G.empenya, cuir, 0, -CANYA + 0.063, 0.0);
    }
    potes.push({ cuixa, canya });
  }

  /**
   * NOMS D'OS, per a qui vulgui animar amb Blender.
   *
   * `eines-3d/persones.py` cou un esquelet amb onze ossos que es diuen
   * EXACTAMENT com aquests grups (`maluc`, `tronc`, `cap`, `brac0/1`,
   * `avantbrac0/1`, `cuixa0/1`, `canya0/1`) i amb la mateixa orientació de
   * repòs, perquè un `THREE.AnimationMixer` lliga les seves pistes pel NOM
   * del node i no té cap necessitat de pesos ni de jerarquia pròpia: pot
   * moure aquests grups de debò. Posar-los el nom és tot el que cal perquè
   * `persones3d.js` els trobi; si ningú els anima, no canvia res de res.
   */
  maluc.name = 'maluc';
  tronc.name = 'tronc';
  bracs[0].name = 'brac0';
  bracs[1].name = 'brac1';
  avantbracs[0].name = 'avantbrac0';
  avantbracs[1].name = 'avantbrac1';
  potes[0].cuixa.name = 'cuixa0';
  potes[0].canya.name = 'canya0';
  potes[1].cuixa.name = 'cuixa1';
  potes[1].canya.name = 'canya1';

  const cos = {
    arrel, maluc, tronc, tors, capGrup, bracs, avantbracs, mans, potes, ulls,
    pell, roba, f,
    // Valors que la postura pot canviar i que `Poblacio` llegirà després.
    capBase: { x: 0, y: 0 },
    ullada: 1, // quant gira el cap tot sol; les postures atentes el frenen
    gest: null, // moviment de mans d'algú que treballa
    bracOcupat: -1, // braç que sosté alguna cosa i no ha de bracejar en caminar
  };

  /* EL COS MODELAT, si n'hi ha. Es fa ABANS de la postura i de les coses de
     la mà, quan tot el que penja de l'esquelet és cos: `vesteix()` treu
     totes aquestes capses i hi lliga el cos amb pell. Torna `cos.tors` com
     l'os del pit (la respiració l'escala igual que escalava la capsa) i
     `cos.ulls` com els ossos dels ulls (el parpelleig). La silueta d'home o
     de dona va amb el pentinat que ja tria `creaCap()`: cabell llarg o
     monyo, dona; curt o calb, home. */
  const pentinat = Math.floor(f * 71) % 3;
  const calb = !trets.gorro && Math.floor(f * 131) % 13 === 0;
  const dona = trets.dona ?? (!calb && pentinat !== 2);
  vesteix(arrel, cos, OFICIS[ofici] ? ofici : 'familiar', dona, {
    pell, roba, pantalo,
    sabata: mat(r.sabata ?? 0x2a2f31),
    bata: r.bata ? mat(r.bata) : roba,
    fosc: mat(0x1b2224, 0.05),
    clar: mat(0xe2e9e8),
    metall: mat(0xc6ced0, 0.1),
    mat: (color) => mat(color, 0.04),
  });

  (POSTURES[postura] || POSTURES.dret)(cos, f);
  // La postura decideix cap on mira el cap; `Poblacio` només hi sumarà
  // l'ullada de tant en tant, que ha de partir d'aquí i no de zero.
  capGrup.rotation.x = cos.capBase.x;
  capGrup.rotation.y = cos.capBase.y;
  if (assegut) {
    // La cadira no ha de créixer amb la persona: l'alçada de la figura surt
    // d'`arrel.scale`, i una fila amb cadires de mides diferents al costat
    // de les buides de `mobiliari.js` es nota de seguida.
    const sota = new THREE.Group();
    sota.scale.setScalar(1 / arrel.scale.x);
    sota.add(creaCadira());
    arrel.add(sota);
  }

  arrel.userData = {
    tors: cos.tors, capGrup, bracs, potes, ulls: cos.ulls,
    capBase: cos.capBase, ullada: cos.ullada, gest: cos.gest, bracOcupat: cos.bracOcupat,
  };
  return arrel;
}

/* -------------------------------------------------------------- postures */

/**
 * Objecte que es porta a la mà: penja de l'avantbraç i el segueix.
 *
 * Les coses petites i primes (el boli, el got, el micròfon) van una mica
 * MÉS ENDAVANT del que semblaria: el que s'agafa ha de sortir per davant
 * dels dits, no quedar-se dins del puny. Amb la mà de capses —una esfera
 * aixafada de set centímetres— hi quedaven just a la vora; amb la mà
 * modelada, que és més ampla i més fonda, el micròfon va desaparèixer
 * sencer dins del puny i el got i el boli gairebé. Els números d'aquí sota
 * són els que els deixen fora amb totes dues mans.
 */
function aMa(c, i, geo, material, x, y, z) {
  return posa(c.avantbracs[i], geo, material, x, y - AVANTBRAC - 0.02, z);
}

function carpetaAMa(c, i) {
  const tauler = aMa(c, i, G.carpeta, mat(0x6a5a44), 0, -0.03, 0.06);
  tauler.rotation.x = -1.05;
  posa(tauler, G.full, mat(0xe9eeea), 0, 0, 0.01);
  posa(tauler, G.pinca, mat(0x9aa6a4), 0, 0.12, 0.018);
  return tauler;
}

function mobilAMa(c, i) {
  const t = aMa(c, i, G.mobil, mat(0x15191c, 0.05), 0, -0.01, 0.07);
  t.rotation.x = -1.1;
  // La pantalla encesa fa de llumet a la cara: de nit, en un passadís fosc,
  // és el detall que diu que allò és algú mirant el mòbil i no esperant.
  posa(t, G.pantalla, mat(0x8fc9e8, 0.9), 0, 0, 0.009);
  return t;
}

/* Les postures reben el cos muntat i només giren articulacions. Cap crea
   geometria nova fora de les coses de mà, que es comparteixen igual que la
   resta. Les que no toquen les cames (`camina`, `carpeta`, `mobil`...) són
   les úniques que pot fer servir algú que camina. */
const POSTURES = {
  /** Dret i quiet, amb el pes en una cama: ningú està clavat de simetria. */
  dret(c, f) {
    const costat = f > 0.5 ? 1 : -1;
    c.maluc.rotation.z = costat * 0.022;
    c.tronc.rotation.z = -costat * 0.012;
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.05 - f * 0.1;
      b.rotation.z = (i ? 1 : -1) * (0.07 + f * 0.05);
      c.avantbracs[i].rotation.x = -0.14 - f * 0.22 - (i ? 0.14 : 0);
    }
    // La cama que no aguanta el pes, una mica doblegada i endarrere.
    const lliure = costat > 0 ? 0 : 1;
    c.potes[lliure].cuixa.rotation.x = 0.07;
    c.potes[lliure].canya.rotation.x = 0.16;
    c.capBase.y = (f - 0.5) * 0.3;
  },

  /** Caminant: els braços els mou `camina()`, aquí només queda el colze. */
  camina(c) {
    for (const a of c.avantbracs) a.rotation.x = -0.3;
  },

  /** Braços creuats: espera, impaciència, o fred de matinada. */
  creuat(c, f) {
    for (const [i, b] of c.bracs.entries()) {
      const s = i ? 1 : -1;
      b.rotation.x = -0.6;
      b.rotation.z = s * 0.3;
      const a = c.avantbracs[i];
      a.rotation.x = -1.78;
      a.rotation.y = -s * 1.32; // creuats davant del pit, un per sobre de l'altre
      a.position.y = -BRAC + (i ? 0.02 : -0.02);
    }
    c.tronc.rotation.x = 0.03;
    c.capBase.y = (f - 0.5) * 0.4;
  },

  /** Mirant el mòbil. El cap avall i la pantalla encesa a la cara. */
  mobil(c) {
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = 0.2;
      b.rotation.z = (i ? 1 : -1) * 0.1;
      c.avantbracs[i].rotation.x = -2.2;
      c.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.45;
    }
    mobilAMa(c, 1);
    c.capBase.x = 0.33;
    c.ullada = 0.15; // qui mira el mòbil no va mirant la sala
    c.bracOcupat = 1;
  },

  /** Mans a les butxaques: la postura de qui fa estona que espera. */
  butxaques(c, f) {
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.02;
      b.rotation.z = (i ? 1 : -1) * 0.16;
      c.avantbracs[i].rotation.x = -0.52;
      c.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.38;
    }
    c.maluc.rotation.z = f > 0.5 ? 0.025 : -0.025;
    c.capBase.y = (f - 0.5) * 0.5;
  },

  /** Recolzat a la paret, amb els peus creuats. Va a 0,3 m de la paret. */
  recolzat(c, f) {
    c.arrel.rotation.x = 0.1; // el pes a l'esquena, no als peus
    POSTURES.creuat(c, f);
    c.tronc.rotation.x = -0.06;
    // Un peu creuat per davant de l'altre: és el que fa que es llegeixi com
    // algú recolzat i no com algú tort.
    c.potes[0].cuixa.rotation.z = 0.16;
    c.potes[0].canya.rotation.z = -0.1;
    c.potes[0].cuixa.rotation.x = 0.08;
    c.potes[1].cuixa.rotation.z = 0.06;
  },

  /** Les mans al maluc: qui mana o qui no se'n surt. */
  mansMaluc(c) {
    for (const [i, b] of c.bracs.entries()) {
      const s = i ? 1 : -1;
      b.rotation.x = 0.12;
      b.rotation.z = s * 0.52;
      c.avantbracs[i].rotation.x = -0.95;
      c.avantbracs[i].rotation.y = -s * 1.15;
    }
    c.tronc.rotation.x = 0.02;
  },

  /** Amb la carpeta contra el pit: la postura de passadís de mitja planta. */
  carpeta(c, f) {
    POSTURES.dret(c, f);
    const b = c.bracs[0];
    b.rotation.x = -0.52;
    b.rotation.z = -0.22;
    c.avantbracs[0].rotation.x = -1.5;
    c.avantbracs[0].rotation.y = 0.55;
    carpetaAMa(c, 0);
    c.bracOcupat = 0;
  },

  /** Escrivint a la carpeta: una mà la sosté, l'altra hi va fent. */
  escriu(c) {
    const b = c.bracs[0];
    b.rotation.x = -0.62;
    b.rotation.z = -0.3;
    c.avantbracs[0].rotation.x = -1.2;
    c.avantbracs[0].rotation.y = 0.75;
    carpetaAMa(c, 0);
    const d = c.bracs[1];
    d.rotation.x = -0.7;
    d.rotation.z = 0.18;
    c.avantbracs[1].rotation.x = -1.05;
    c.avantbracs[1].rotation.y = -0.7;
    aMa(c, 1, G.boli, mat(0x22282a, 0.05), 0, 0.0, 0.085).rotation.x = -0.7;
    c.tronc.rotation.x = -0.1;
    c.capBase.x = 0.26;
    c.ullada = 0.2;
    // El gest és petit a posta: una mà que es mou mig centímetre fa que la
    // figura estigui viva; una que es mou un pam, que tingui un tic.
    c.gest = { peca: c.avantbracs[1], eix: 'y', base: -0.7, ample: 0.1, ritme: 2.4 };
  },

  /** Treballant al taulell: inclinat endavant i les mans a sobre. */
  taulell(c) {
    c.tronc.rotation.x = -0.2;
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.72;
      b.rotation.z = (i ? 1 : -1) * 0.16;
      c.avantbracs[i].rotation.x = -0.95;
      c.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.22;
    }
    c.capBase.x = 0.2;
    c.ullada = 0.35;
    c.gest = { peca: c.avantbracs[1], eix: 'x', base: -0.95, ample: 0.07, ritme: 3.1 };
  },

  /** Empenyent alguna cosa amb rodes: els braços estirats endavant. */
  empeny(c) {
    c.tronc.rotation.x = -0.14;
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -1.2;
      b.rotation.z = (i ? 1 : -1) * 0.1;
      c.avantbracs[i].rotation.x = -0.22;
    }
    c.ullada = 0.4;
  },

  /** Parlant amb les mans: una d'obertes i el cos girat cap a l'interlocutor. */
  parla(c, f) {
    POSTURES.dret(c, f);
    const b = c.bracs[1];
    b.rotation.x = -0.9;
    b.rotation.z = 0.3;
    c.avantbracs[1].rotation.x = -1.15;
    c.avantbracs[1].rotation.y = -0.5;
    c.mans[1].rotation.z = 0.6;
    c.gest = { peca: b, eix: 'x', base: -0.9, ample: 0.12, ritme: 1.9 };
    c.ullada = 0.45;
  },

  /**
   * Dinou hores despert. Es va provar amb la mà al clatell i, de cara —que és
   * com te'l trobes—, el braç creuava la barbeta i semblava una barra: el
   * gest només es llegeix de perfil. El que sí que es llegeix de cara és el
   * cos: espatlles caigudes, tronc vençut endavant, cap a terra i els guants
   * encara a la mà. El balanceig lent acaba de dir-ho.
   */
  cansat(c) {
    c.tronc.rotation.x = -0.13;
    for (const [i, b] of c.bracs.entries()) {
      b.position.y -= 0.018; // espatlles caigudes
      b.rotation.x = 0.12;
      b.rotation.z = (i ? 1 : -1) * 0.05;
      c.avantbracs[i].rotation.x = -0.26;
    }
    // Els guants de làtex, trets i arrugats a la mà: acaba de sortir de dins.
    c.avantbracs[0].rotation.x = -0.6;
    c.avantbracs[0].rotation.y = 0.3;
    aMa(c, 0, G.guants, mat(0x3f7f8c, 0.1), 0, -0.04, 0.03).scale.set(1, 0.55, 0.8);
    c.capBase.x = 0.3;
    c.ullada = 0.25;
    c.gest = { peca: c.tronc, eix: 'z', base: 0, ample: 0.028, ritme: 0.55 };
  },

  /** La premsa gravant: càmera a l'ull, pilot de gravació encès. */
  camera(c) {
    // Colzes oberts i avall i les mans a l'alçada de la càmera: aquests
    // angles surten de posar la mà on és la càmera i desfer la cadena, no de
    // provar números.
    for (const [i, b] of c.bracs.entries()) {
      const s = i ? 1 : -1;
      b.rotation.x = -0.52;
      b.rotation.z = s * 0.5;
      c.avantbracs[i].rotation.x = -2.34;
      c.avantbracs[i].rotation.z = -s * 0.18;
    }
    // La càmera penja del tronc i no de la mà: així queda clavada a l'ull
    // encara que el cap es giri, que és com es grava de debò.
    const cam = posa(c.tronc, G.camera, mat(0x16191b, 0.05), 0, 0.6, 0.24);
    posa(cam, G.objectiu, mat(0x2b3133, 0.05), 0, 0, 0.11).rotation.x = Math.PI / 2;
    posa(cam, G.pilot, mat(0xff3b3b, 1.0), 0.07, 0.07, -0.06);
    c.capBase.x = 0.08;
    c.ullada = 0.12;
  },

  /** Micròfon alçat: l'altra meitat de la premsa, la que pregunta. */
  microfon(c, f) {
    POSTURES.dret(c, f);
    const b = c.bracs[1];
    b.rotation.x = -1.4;
    b.rotation.z = 0.2;
    c.avantbracs[1].rotation.x = -0.9;
    c.avantbracs[1].rotation.y = -0.55;
    const m = aMa(c, 1, G.microfon, mat(0x23282b, 0.05), 0, 0.045, 0.075);
    m.rotation.x = -0.5;
    posa(m, G.escuma, mat(0x3b4245, 0.08), 0, 0.1, 0);
    c.bracOcupat = 1;
    c.ullada = 0.4;
  },

  /* --------------------------------------------------- assegut i variants */

  /** Base de qualsevol postura asseguda: cuixes endavant, canyes avall. */
  assegut(c, f) {
    for (const p of c.potes) {
      p.cuixa.rotation.x = -1.42;
      p.canya.rotation.x = 1.42;
    }
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.52;
      b.rotation.z = (i ? 1 : -1) * 0.1;
      c.avantbracs[i].rotation.x = -0.72;
    }
    c.capBase.y = (f - 0.5) * 0.5;
  },

  /** Colzes als genolls i el cap avall: l'espera llarga. */
  'assegut-endavant'(c, f) {
    POSTURES.assegut(c, f);
    c.tronc.rotation.x = -0.42;
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.62;
      b.rotation.z = (i ? 1 : -1) * 0.22;
      c.avantbracs[i].rotation.x = -1.5;
      c.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.55;
    }
    c.capBase.x = 0.3;
    c.ullada = 0.3;
  },

  /** Repenjat enrere amb les cames estirades: el que porta quatre hores. */
  'assegut-enrere'(c, f) {
    POSTURES.assegut(c, f);
    c.tronc.rotation.x = 0.16;
    for (const p of c.potes) {
      p.cuixa.rotation.x = -1.18;
      p.canya.rotation.x = 0.82;
    }
    c.potes[0].cuixa.rotation.z = 0.1;
    c.potes[1].cuixa.rotation.z = -0.06;
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.1;
      b.rotation.z = (i ? 1 : -1) * 0.3;
      c.avantbracs[i].rotation.x = -0.35;
    }
    c.capBase.x = -0.1;
  },

  /** Cama creuada damunt de l'altra i braços plegats. */
  'assegut-creuat'(c, f) {
    POSTURES.assegut(c, f);
    const p = c.potes[0];
    p.cuixa.rotation.x = -1.28;
    p.cuixa.rotation.y = -0.55;
    p.cuixa.rotation.z = 0.2;
    p.canya.rotation.x = 1.0;
    p.canya.rotation.y = 0.5;
    c.potes[1].cuixa.rotation.x = -1.48;
    for (const [i, b] of c.bracs.entries()) {
      const s = i ? 1 : -1;
      b.rotation.x = -0.3;
      b.rotation.z = s * 0.26;
      c.avantbracs[i].rotation.x = -1.5;
      c.avantbracs[i].rotation.y = -s * 1.32;
    }
    c.capBase.y = (f - 0.5) * 0.6;
  },

  /** Assegut mirant el mòbil: la postura més vista d'una sala d'espera. */
  'assegut-mobil'(c, f) {
    POSTURES.assegut(c, f);
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = 0.2;
      b.rotation.z = (i ? 1 : -1) * 0.1;
      c.avantbracs[i].rotation.x = -2.0;
      c.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.45;
    }
    mobilAMa(c, 1);
    c.capBase.x = 0.34;
    c.ullada = 0.12;
  },

  /** Assegut amb un got a la mà: la pausa de la sala de descans. */
  'assegut-cafe'(c, f) {
    POSTURES.assegut(c, f);
    c.tronc.rotation.x = -0.26;
    const b = c.bracs[0];
    b.rotation.x = -0.72;
    b.rotation.z = -0.26;
    c.avantbracs[0].rotation.x = -1.45;
    c.avantbracs[0].rotation.y = 0.6;
    aMa(c, 0, G.tassa, mat(0xe3e9e6), 0, -0.02, 0.085);
    const d = c.bracs[1];
    d.rotation.x = -0.6;
    d.rotation.z = 0.2;
    c.avantbracs[1].rotation.x = -1.45;
    c.avantbracs[1].rotation.y = -0.5;
    c.capBase.x = 0.2;
    c.ullada = 0.35;
  },

  /** Estirat al llit: els braços al ventre, no dos pals damunt del matalàs. */
  estirat(c) {
    // Estirat, el cos té l'eix Z cap al sostre: doblegar el colze "endavant"
    // aixecaria l'avantbraç enlaire. Es gira en Y, que és el que el deixa
    // creuat damunt del ventre i enganxat al llit.
    for (const [i, b] of c.bracs.entries()) {
      b.rotation.x = -0.06;
      b.rotation.z = (i ? 1 : -1) * 0.2;
      // Amb el cos modelat es veu on va a parar la mà: amb més colze
      // (-1,15) l'avantbraç sortia per damunt de la manta, creuat en X.
      // Així queda planer damunt del ventre, cinc dits per sota la manta.
      c.avantbracs[i].rotation.x = -1.0;
      c.avantbracs[i].rotation.y = (i ? -1 : 1) * 1.35;
    }
    // Les cames juntes i els peus caiguts: ningú dorm amb les cames obertes
    // com qui està dret.
    c.potes[0].cuixa.rotation.z = 0.05;
    c.potes[1].cuixa.rotation.z = -0.05;
    c.capBase.y = 0.22; // el cap de costat damunt del coixí
    c.ullada = 0.1;
  },
};

/**
 * Pacient estirat, amb el llit si cal. Girar la figura 90° deixa el cap cap
 * a −Z (on hi ha el coixí) i la cara cap amunt, de manera que la respiració
 * (que infla el pit) continua pujant i baixant com toca.
 */
export function creaPacientEstirat(ambLlit, f, trets = {}) {
  const g = new THREE.Group();
  // El llit de Blender, si n'hi ha: baranes abatudes, rodes amb fre, capçal
  // de plàstic i el comandament penjat. Mateix conveni que el de capses.
  const llit = ambLlit && llitModelat((color) => mat(color, 0.06));
  if (llit) g.add(llit);
  else if (ambLlit) {
    // Llit d'ambient amb baranes, rodes i capçal: el llit d'hospital que es
    // reconeix no és un matalàs damunt d'un calaix, són les baranes.
    const estructura = mat(0x5c6b67);
    const metall = mat(0x8e9a9c);
    posa(g, G.baseLlit, estructura, 0, 0.56, 0);
    posa(g, G.matalas, mat(0xe8eeec), 0, 0.8, 0);
    posa(g, G.llencol, mat(0xf2f6f5), 0, 0.92, 0);
    posa(g, G.coixi, mat(0xd2dedb), 0, 0.9, -0.72);
    posa(g, G.capcal, metall, 0, 0.84, -1.02);
    for (const dx of [-0.42, 0.42]) {
      for (const dz of [-0.88, 0.88]) {
        posa(g, G.potaLlit, estructura, dx, 0.22, dz);
        posa(g, G.roda, mat(0x24292b), dx, 0.06, dz).rotation.z = Math.PI / 2;
      }
      posa(g, G.barana, metall, dx * 1.2, 0.95, 0.15);
      posa(g, G.barraBarana, metall, dx * 1.2, 1.08, 0.15);
    }
  }
  const figura = creaFigura('pacient', 'estirat', f, trets);
  figura.rotation.x = -Math.PI / 2;
  figura.position.set(0, 1.03, 0.84);
  g.add(figura);
  // La manta amb color propi i un doblec al capdamunt: sobre un matalàs
  // blanc, una manta blanca no és una manta, és un matalàs més alt.
  // La manta ha d'arribar per damunt del cos: posada a l'alçada del matalàs,
  // les cames i el ventre li sobresurten i el pacient sembla posat a sobre.
  posa(g, G.manta, mat(0x6f8d9c), 0, 1.02, 0.37);
  posa(g, G.doblec, mat(0x87a3b0), 0, 1.14, -0.33);
  // Un ferit no és de cera: a més de la respiració (el pit, que l'escala qui
  // l'anima), les mans i els peus es belluguen poc i a estones. Va sol, just
  // abans de dibuixar-lo, i només si es veu (vegeu `animaSola`). Additiu:
  // la postura d'estirat no es toca.
  animaSola(figura, 'respira', 0.8 + f * 0.4);
  g.userData = figura.userData;
  return g;
}

/* ---------------------------------------------------------- recorreguts */

/** Trams i llargada d'un recorregut, calculats un sol cop. */
function preparaRuta(punts) {
  const trams = [];
  let total = 0;
  for (let i = 0; i < punts.length - 1; i++) {
    const [x0, z0] = punts[i];
    const [x1, z1] = punts[i + 1];
    const llarg = Math.hypot(x1 - x0, z1 - z0);
    trams.push({ x0, z0, dx: (x1 - x0) / llarg, dz: (z1 - z0) / llarg, llarg });
    total += llarg;
  }
  return { trams, total };
}

/** On és algú que ha recorregut `d` metres de la ruta. */
function puntDeRuta(ruta, d) {
  let r = d;
  for (const t of ruta.trams) {
    if (r <= t.llarg) return { x: t.x0 + t.dx * r, z: t.z0 + t.dz * r, gir: Math.atan2(-t.dx, -t.dz) };
    r -= t.llarg;
  }
  const t = ruta.trams[ruta.trams.length - 1];
  return { x: t.x0 + t.dx * t.llarg, z: t.z0 + t.dz * t.llarg, gir: Math.atan2(-t.dx, -t.dz) };
}

/** Diferència d'angles pel camí curt, per girar sense fer la volta sencera. */
function girCurt(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/* -------------------------------------------------------------- població */

/**
 * EL QUIET DE BLENDER per a qui està dret o assegut sense caminar. Va
 * ADDITIU: la postura escrita a mà (braços creuats, el mòbil, el cafè) es
 * queda tal qual i el clip només hi suma la vida —el pes que va d'un peu a
 * l'altre, l'esquena que es gronxa, el peu que fa repicar—. El cap no hi
 * entra: les ullades les fa `anima()` i la postura decideix on mira.
 *
 * Qui està assegut fa servir el seu clip (`assegut`), i qui està recolzat a
 * la paret no en fa servir cap: tot el pes és a la paret i un balanceig el
 * desenganxaria.
 */
function quietDeBlender(p, postura) {
  if (postura === 'recolzat' || postura === 'estirat') return;
  p.anim = animador(p.grup);
  const assegut = postura.startsWith('assegut');
  p.anim?.fes(assegut ? 'assegut' : 'quiet', { additiu: true, sense: ['cap'], fosa: 0 });
}

const PROP = 26 * 26; // dins d'aquí s'anima tot
const LLUNY = 62 * 62; // més enllà no es dibuixa: la boira ja se'ls menja

/**
 * La gent de l'hospital: la construeix, la posa a l'escena i la belluga des
 * del bucle que ja hi ha al motor. No crea res per fotograma.
 */
export class Poblacio {
  constructor(escena, llista) {
    this.gent = [];
    for (const d of llista) this.afegeix(escena, d);
    // Fins aquí, la gent d'ambient. El que vingui després són convidats
    // (les persones amb qui es pot parlar) i es poden tornar a posar.
    this.ambients = this.gent.length;
  }

  /** Oblida els convidats: qui els posa els pot tornar a posar de zero. */
  oblidaConvidats() {
    this.gent.length = this.ambients;
  }

  afegeix(escena, d) {
    // Qui camina no porta posició a les dades, només recorregut: la cara i
    // l'alçada surten d'on comença, i el lloc el calcula `camina()`.
    const f = d.ruta ? llavor(d.ruta[0][0], d.ruta[0][1]) : llavor(d.x, d.z);
    const estirat = d.postura === 'estirat';
    // Qui camina només pot fer postures de braços: una que mogui les cames
    // (asseguda, recolzada) es barallaria amb el pas.
    const postura = d.ruta ? d.postura || 'camina' : d.postura || 'dret';
    const grup = estirat
      ? creaPacientEstirat(d.llit !== false, f, d.trets || {})
      : creaFigura(d.ofici, postura, f, d.trets || {});
    grup.position.set(d.x || 0, 0, d.z || 0);
    // Les dades diuen cap on MIRA la persona, amb el conveni del motor (0 =
    // nord). Les figures es construeixen mirant cap a +Z, que és el sud: la
    // mitja volta s'afegeix aquí i no a les dades, que així es poden llegir
    // igual que les fletxes de terra i els punts d'inici.
    grup.rotation.y = (d.gir || 0) + Math.PI;
    escena.add(grup);

    const p = {
      grup,
      ...grup.userData,
      f,
      x: d.x || 0,
      z: d.z || 0,
      // Els pacients respiren més a poc a poc: és el que els fa semblar
      // sedats i no adormits en una cadira.
      ritme: estirat ? 0.55 : 0.9 + f * 0.35,
      gir: d.gir || 0,
    };
    if (d.ruta) {
      p.ruta = preparaRuta(d.ruta);
      p.velocitat = d.velocitat || 1.15;
      p.desfasament = f * p.ruta.total * 2;

      /* LA CAMINADA DE BLENDER, si n'hi ha (vegeu `persones3d.js`). Es
         reprodueix NO pel rellotge sinó per la DISTÀNCIA recorreguda (vegeu
         `camina()`): és el que evita que els peus patinin. Qui porta una
         carpeta o un mòbil camina amb el clip SENSE aquell braç, que es
         queda com el deixa la postura: una carpeta que va amunt i avall
         delata que el gest és postís. */
      p.anim = animador(grup);
      p.anim?.fes('camina', { sense: p.bracOcupat >= 0 ? OSSOS_BRAC[p.bracOcupat] : null, fosa: 0 });
      this.camina(p, 0, 1, false); // al lloc que li toca al segon zero
    }
    if (!d.ruta && !estirat) quietDeBlender(p, postura);
    this.gent.push(p);
  }

  /**
   * Apunta una figura ja col·locada per algú altre (les persones amb qui es
   * pot parlar, que les posa el motor amb la resta d'objectes). Respiren i
   * giren el cap com tothom: si no, es veuria de seguida qui és el maniquí.
   */
  segueix(figura, x, z, postura = 'dret') {
    const p = {
      grup: figura,
      ...figura.userData,
      f: llavor(x, z),
      x,
      z,
      ritme: 0.95,
      gir: 0,
    };
    quietDeBlender(p, postura);
    this.gent.push(p);
  }

  /**
   * Un fotograma de vida. `quiet` és la preferència de poc moviment del
   * sistema: aleshores la gent es queda on és, sense respirar ni caminar.
   */
  anima(t, dt, camera, quiet) {
    for (const p of this.gent) {
      if (this.amaga) { p.grup.visible = false; continue; } // a la nit: només els personatges de la partida, cap figura de relleu
      const d2 = (p.x - camera.x) ** 2 + (p.z - camera.z) ** 2;
      const prop = d2 < PROP;
      // Els que caminen avancen sempre que es dibuixin: la posició surt del
      // rellotge, i si es congelessin de lluny, en acostar-t'hi saltarien de
      // cop al lloc que els toca.
      if (p.ruta && !quiet && d2 < LLUNY) this.camina(p, t, dt, prop);
      if (d2 > LLUNY) {
        p.grup.visible = false;
        continue;
      }
      p.grup.visible = true;
      if (quiet || !prop) continue;

      // Respiració: infla el pit (eix Z del cos), no l'alça. Així val tant
      // per qui està dret com per qui està estirat de cara al sostre.
      const b = Math.sin(t * p.ritme + p.f * 6.283);
      p.tors.scale.z = 1 + b * 0.055;
      p.tors.scale.x = 1 + b * 0.022;

      // Parpelleig: un cop cada tres segons i mig, dues dècimes. És el detall
      // més barat que hi ha per treure cara de maniquí a dos metres.
      if (p.ulls) {
        const obert = ((t * 0.29 + p.f) % 1) < 0.05 ? 0.12 : 1;
        p.ulls[0].scale.y = obert;
        p.ulls[1].scale.y = obert;
      }
      // El clip de quiet (el pes d'un peu a l'altre, l'esquena), per sobre
      // de la postura. Abans del gest i del cap, que hi manen.
      if (p.anim && !p.ruta) p.anim.avanca(dt);
      // Qui està fent alguna cosa amb les mans, la va fent.
      if (p.gest) p.gest.peca.rotation[p.gest.eix] = p.gest.base + Math.sin(t * p.gest.ritme + p.f * 9) * p.gest.ample;

      if (p.ruta) continue; // el cap dels que caminen mira on van
      // Girar el cap de tant en tant: la sinusoide elevada passa gairebé tot
      // el temps a prop de zero i de cop fa una ullada a un costat. La
      // postura mana sobre la base: qui mira el mòbil no es mira la sala.
      const s = Math.sin(t * 0.31 + p.f * 11);
      p.capGrup.rotation.y = p.capBase.y + Math.sign(s) * Math.abs(s) ** 7 * 0.8 * p.ullada;
    }
  }

  /** Avança un caminant per la seva ruta i, si és a prop, li mou les cames. */
  camina(p, t, dt, prop) {
    // Vaivé: la distància va i torna, de manera que cap tram es recorre en
    // una direcció que no s'hagi comprovat que és passadís lliure.
    const cicle = p.ruta.total * 2;
    const d = (p.desfasament + p.velocitat * t) % cicle;
    const punt = puntDeRuta(p.ruta, d < p.ruta.total ? d : cicle - d);
    p.x = punt.x;
    p.z = punt.z;
    p.grup.position.x = punt.x;
    p.grup.position.z = punt.z;

    // El gir va darrere del recorregut, no clavat a ell: a les cantonades i
    // als extrems del vaivé la persona gira, no es capgira.
    const desti = d < p.ruta.total ? punt.gir : punt.gir + Math.PI;
    p.gir += girCurt(desti - p.gir) * Math.min(1, dt * 5);
    p.grup.rotation.y = p.gir + Math.PI;

    if (!prop) return;
    // Cadència lligada a la distància recorreguda: així el pas no patina.
    const fase = (d / 0.78) * Math.PI;
    const sin = Math.sin(fase);
    if (p.anim) {
      /* El clip de Blender, ESCRUTAT per la distància: un cicle sencer (dues
         passes) cada 1,56 m, el mateix pas que el vaivé d'abans. El bot del
         cos ja el porta el clip (el maluc puja i baixa), i per això el grup
         es queda a terra. */
      p.anim.posa(d / 1.56, dt);
      p.grup.position.y = 0;
      return;
    }
    for (const [i, pota] of p.potes.entries()) {
      const s = i ? sin : -sin;
      pota.cuixa.rotation.x = -s * 0.5;
      pota.canya.rotation.x = Math.max(0, s) * 0.75;
    }
    for (const [i, brac] of p.bracs.entries()) {
      // El braç que porta alguna cosa no braceja: una carpeta que va amunt i
      // avall mentre es camina delata que el gest és postís.
      if (i === p.bracOcupat) continue;
      brac.rotation.x = (i ? -sin : sin) * 0.32;
    }
    p.grup.position.y = Math.abs(sin) * 0.028;
  }
}
