/* ==========================================================================
   CODI VERMELL — motor 3D
   --------------------------------------------------------------------------
   Construeix l'hospital a partir de `mon.js`, mou el jugador en primera
   persona i diu en tot moment què té davant. No sap res de les regles del
   joc: només de l'espai.

   Decisions que val la pena explicar:

   · Les parets es generen a partir de les sales, no es dibuixen a mà. Cada
     sala parteix les seves quatre parets allà on té una porta, de manera que
     el forat i la porta sempre coincideixen: no hi pot haver una porta a una
     paret massissa.

   · Les col·lisions són caixes alineades i el jugador és un cercle. Es resol
     primer l'eix X i després el Z, per separat: així, si llisques per una
     paret en diagonal, no et quedes enganxat.

   · El que tens davant es decideix per distància i angle, no amb un raig. És
     més barat i, sobretot, més indulgent: no cal apuntar amb precisió a una
     maneta per obrir una porta.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { SALES, PASSADISSOS, OBJECTES, FLETXES, GENT, ALCADA, P, LIMITS, COLORS_ROL, zonaDe } from './mon.js';
import * as tex from './textures.js';
import { Poblacio, creaFigura, OFICI_OBJECTE } from './personatges.js';
import { poblaMobiliari } from './mobiliari.js';
// Els objectes interactius, modelats a Blender si el model ha arribat (`mobiliari.js` ja l'ha esperat en importar-se: vegeu allà).
import { moble } from './mobiliari3d.js';
import { actualitzaLOD, posaLOD } from './persones3d.js';
import { Qualitat } from './qualitat.js';
import { Postproces } from './postproces.js'; // postproces, ombres de contacte, reflexos (qualitat ultra)
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { GRUIX, AMPLE_PORTA, generaParets, toca, lliure, espaisReservats, encavalca } from './colisions.js';

const ALCADA_ULLS = 1.68;

/** Salt: l'impuls dona uns 1 m d'alçada (amb g = 16): per sobre d'un llit baix, un carro o una caixa. */
const IMPULS_SALT = 5.8;
const ALT_SALTABLE = 0.95;
/** Es pot saltar per sobre (o aterrar a sobre) d'un cos baix que arrenca de terra. */
const salable = (c) => c.alt != null && c.alt <= ALT_SALTABLE && (c.baix ?? 0) < 0.35;
const OBRE_PORTA = Math.PI * 0.55; // quant gira una porta del tot oberta
const SEGONS_PORTA = 0.55;
const SEGONS_POLS = 0.85; // batec del llum en entrar en una sala

const GRUIX_FULLA = 0.16;
const AMPLE_MARC = 0.22; // brancal del marc de porta
const ALT_LLINDA = 0.5; // el tros de paret sobre la porta, on va el cartell
const ALT_SOCOL = 0.14;
/** Metres entre vèrtexs de terres, sostre i parets. Vegeu `aixecaSuperficies`. */
const MALLA = 2.6;

/**
 * Corba d'acceleració i frenada. Un gir a velocitat constant sembla una
 * animació; un que arrenca i frena sembla una porta que pesa.
 */
function suau(u) {
  return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
}

/* ------------------------------------------------------------------ parets */

// `parteix()` i `generaParets()` viuen a `colisions.js`: les fan servir
// també `eines-3d/planta.mjs` (la planta de Blender) i les proves, i han de
// dir exactament el mateix que el que atura el jugador.

/** Les portes, deduïdes de les sales: una per cada forat de paret. */
function generaPortes() {
  const portes = [];
  for (const s of SALES) {
    for (const [i, p] of (s.portes || []).entries()) {
      const vertical = p.paret === 'est' || p.paret === 'oest';
      const x = p.paret === 'oest' ? s.x[0] : p.paret === 'est' ? s.x[1] : p.a;
      const z = p.paret === 'nord' ? s.z[0] : p.paret === 'sud' ? s.z[1] : p.a;
      portes.push({
        id: `${s.id}-${p.paret}-${i}`,
        sala: s.id,
        nom: s.curt,
        color: s.color,
        x,
        z,
        vertical,
        // Cap on gira la fulla: sempre cap DINS de la sala. Abans totes
        // giraven cap al mateix costat del món, i la meitat obrien cap al
        // passadís: una fulla de 3,2 m plantada de través en un passadís de
        // 5,2 tapava més de la meitat del pas, i el jugador la travessava.
        sentit: p.paret === 'sud' || p.paret === 'oest' ? 1 : -1,
        oberta: false,
        obertura: 0, // progrés lineal 0→1; l'angle en surt per la corba suau
        angle: 0,
        ressalt: 0,
      });
    }
  }
  return portes;
}

/* ------------------------------------------------------------- geometries */

const mats = {};
function mat(color, opcions = {}) {
  const clau = `${color}-${JSON.stringify(opcions)}`;
  if (!mats[clau]) mats[clau] = new THREE.MeshLambertMaterial({ color, ...opcions });
  return mats[clau];
}

/**
 * Material de paret per color de sala. Es guarda per color i no per paret
 * perquè la textura ja porta la franja tenyida a dins: set colors, set
 * materials, seixanta parets.
 */
const paretsPintades = new Map();
function matParet(color) {
  if (!paretsPintades.has(color)) {
    paretsPintades.set(
      color,
      new THREE.MeshLambertMaterial({
        map: tex.paretPintada(color, ALCADA),
        // Una espurna d'emissiu fosc aixeca els negres de les cantonades on
        // no arriba cap fluorescent, sense esborrar el relleu de la textura.
        // Just per no perdre la silueta: si puja més, la paret s'encén sola i
        // l'hospital deixa de ser de nit.
        emissive: 0x080d10,
      }),
    );
  }
  return paretsPintades.get(color);
}

// Peces repetides de l'edifici: una geometria i un material per a totes.
const GEO_SOCOL = new THREE.BoxGeometry(1, ALT_SOCOL, 1);
const GEO_CARCASSA = new THREE.BoxGeometry(1.5, 0.12, 0.3);
const GEO_TUB = new THREE.BoxGeometry(1.36, 0.03, 0.2);
const MAT_SOCOL = new THREE.MeshLambertMaterial({ color: 0x343d3f, emissive: 0x070a0c });
const MAT_MARC = new THREE.MeshLambertMaterial({ color: 0xb6c0c2, emissive: 0x0b1113 });
const MAT_CARCASSA = new THREE.MeshLambertMaterial({ color: 0xaab6ba, emissive: 0x20282c });

/* Finestres i reixetes: una geometria i un material per a totes. La reixeta
   fa just una placa de fals sostre, que és com són de debò. */
const FINESTRA = { ample: 1.7, alt: 1.5, centre: 2.0 };
const GEO_FINESTRA = new THREE.PlaneGeometry(FINESTRA.ample, FINESTRA.alt);
const GEO_AMPIT = new THREE.BoxGeometry(FINESTRA.ample + 0.16, 0.08, 0.16);
const GEO_REIXETA = new THREE.PlaneGeometry(0.6, 0.6);
// El tub va amb material bàsic: ha de brillar sempre igual, miri'l qui el
// miri i des d'on sigui. És l'única cosa de l'escena que fa de font de llum.
const MAT_TUB = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });

/** Dibuixa un objecte interactiu segons la seva `forma`. */
/**
 * Material de cos de moble. Els cossos foscos porten la mateixa espurna
 * d'emissiu que les parets, i pel mateix motiu: amb la llum de nit, una
 * caixa fosca girada cap on no hi ha cap tub cau a negre absolut i es
 * llegeix com un forat retallat a la paret, no com un armari. No il·lumina
 * res; només impedeix el negre pla.
 */
const OMBRA_MOBLE = { emissive: 0x0d1417 };
const matMoble = (color) => mat(color, OMBRA_MOBLE);

/**
 * Els grisos del mobiliari són més clars del que semblaria: es van triar amb
 * la planta encara il·luminada de dia i, en passar-la a nit, els cossos
 * foscos queien tots a negre pla i les sales es tornaven un camp de forats.
 */
function cosObjecte(o, color) {
  const g = new THREE.Group();
  const c = color ?? 0x8ea8a0;
  const posa = (geo, material, x, y, z) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  // El model de Blender, si n'hi ha: ocupa el mateix lloc que les capses
  // de sota (la petjada és la mateixa, i el motor la mesura igual per a
  // les col·lisions) i porta el color de la sala a les zones `accent`.
  if (o.forma !== 'persona') {
    const model = moble(`o_${String(o.forma).replace(/-/g, '_')}`, { color: c });
    if (model) {
      g.add(model);
      return g;
    }
  }

  switch (o.forma) {
    case 'llit':
      posa(new THREE.BoxGeometry(1.0, 0.25, 2.1), mat(0xe8eeec), 0, 0.62, 0);
      posa(new THREE.BoxGeometry(0.9, 0.18, 0.5), mat(0xc8d4d0), 0, 0.8, -0.7);
      posa(new THREE.BoxGeometry(0.1, 0.6, 0.1), matMoble(0x6a7975), -0.45, 0.3, -0.95);
      posa(new THREE.BoxGeometry(0.1, 0.6, 0.1), matMoble(0x6a7975), 0.45, 0.3, -0.95);
      posa(new THREE.BoxGeometry(0.1, 0.6, 0.1), matMoble(0x6a7975), -0.45, 0.3, 0.95);
      posa(new THREE.BoxGeometry(0.1, 0.6, 0.1), matMoble(0x6a7975), 0.45, 0.3, 0.95);
      posa(new THREE.BoxGeometry(0.9, 0.06, 0.05), mat(c), 0, 1.0, -0.95);
      break;

    case 'taulell':
      posa(new THREE.BoxGeometry(2.6, 1.05, 0.7), matMoble(0x37433e), 0, 0.52, 0);
      posa(new THREE.BoxGeometry(2.8, 0.09, 0.9), mat(c), 0, 1.08, 0);
      break;

    case 'armari':
      posa(new THREE.BoxGeometry(1.4, 2.2, 0.8), matMoble(0x3a4542), 0, 1.1, 0);
      posa(new THREE.BoxGeometry(1.2, 0.5, 0.06), mat(c), 0, 1.75, 0.42);
      posa(new THREE.BoxGeometry(0.1, 0.4, 0.08), mat(0x8ea8a0), 0.45, 1.0, 0.42);
      break;

    case 'prestatge':
      for (let i = 0; i < 4; i++) {
        posa(new THREE.BoxGeometry(2.4, 0.08, 0.6), matMoble(0x434e4a), 0, 0.4 + i * 0.52, 0);
      }
      posa(new THREE.BoxGeometry(0.1, 2.1, 0.6), matMoble(0x56625e), -1.2, 1.05, 0);
      posa(new THREE.BoxGeometry(0.1, 2.1, 0.6), matMoble(0x56625e), 1.2, 1.05, 0);
      posa(new THREE.BoxGeometry(2.2, 0.26, 0.4), mat(c), 0, 1.05, 0);
      break;

    case 'terminal':
      posa(new THREE.BoxGeometry(0.9, 0.9, 0.6), matMoble(0x37433e), 0, 0.45, 0);
      posa(new THREE.BoxGeometry(1.0, 0.65, 0.08), mat(c, { emissive: c, emissiveIntensity: 0.65 }), 0, 1.25, 0);
      posa(new THREE.BoxGeometry(0.12, 0.45, 0.12), matMoble(0x56625e), 0, 1.0, 0);
      break;

    case 'panell':
      posa(new THREE.BoxGeometry(1.7, 1.2, 0.1), matMoble(0x2c3734), 0, 1.6, 0);
      posa(new THREE.BoxGeometry(1.5, 1.0, 0.04), mat(c, { emissive: c, emissiveIntensity: 0.55 }), 0, 1.6, 0.07);
      break;

    case 'pissarra':
      posa(new THREE.BoxGeometry(3.4, 2.0, 0.12), matMoble(0x27322f), 0, 1.7, 0);
      posa(new THREE.BoxGeometry(3.1, 1.7, 0.04), mat(c, { emissive: c, emissiveIntensity: 0.55 }), 0, 1.7, 0.08);
      break;

    case 'taula':
      posa(new THREE.BoxGeometry(3.2, 0.12, 1.8), matMoble(0x4a3c30), 0, 0.78, 0);
      for (const [dx, dz] of [[-1.4, -0.7], [1.4, -0.7], [-1.4, 0.7], [1.4, 0.7]]) {
        posa(new THREE.BoxGeometry(0.12, 0.78, 0.12), matMoble(0x382d24), dx, 0.39, dz);
      }
      posa(new THREE.BoxGeometry(2.6, 0.02, 1.2), mat(c, { emissive: c, emissiveIntensity: 0.35 }), 0, 0.85, 0);
      break;

    case 'telefon':
      posa(new THREE.BoxGeometry(0.5, 0.8, 0.18), mat(0x202b28), 0, 1.4, 0);
      posa(new THREE.BoxGeometry(0.42, 0.14, 0.22), mat(c), 0, 1.72, 0.04);
      break;

    case 'faristol':
      posa(new THREE.BoxGeometry(0.8, 1.2, 0.5), matMoble(0x3a4542), 0, 0.6, 0);
      posa(new THREE.BoxGeometry(1.0, 0.08, 0.7), mat(c), 0, 1.25, 0);
      posa(new THREE.BoxGeometry(0.12, 0.5, 0.12), matMoble(0x56625e), 0, 1.55, -0.2);
      break;

    case 'taula-operacions':
      posa(new THREE.BoxGeometry(1.0, 0.2, 2.3), mat(0xcfe0dc), 0, 1.0, 0);
      posa(new THREE.BoxGeometry(0.5, 0.9, 0.5), matMoble(0x56625e), 0, 0.45, 0);
      posa(new THREE.CylinderGeometry(0.55, 0.55, 0.18, 12), mat(0xfff4d0, { emissive: 0xfff4d0, emissiveIntensity: 0.6 }), 0, 2.5, 0);
      posa(new THREE.BoxGeometry(0.1, 1.3, 0.1), matMoble(0x56625e), 0, 1.9, 0);
      break;

    case 'persona': {
      // La figura la fa `personatges.js`, que és qui sap com es dibuixa una
      // persona. Es desa a `userData` perquè qui la posa a l'escena la pugui
      // apuntar a la població i respiri com la resta de gent: el Dr. Prats
      // no pot ser l'únic maniquí de l'hospital.
      const qui = OFICI_OBJECTE[o.id] || {};
      // Postura i cara venen d'`OFICI_OBJECTE`: són els tres únics
      // personatges amb qui es parla i no poden estar drets i quiets com la
      // resta. Qui decideix com són és `personatges.js`; aquí només es
      // demana la figura.
      const figura = creaFigura(qui.ofici || 'metge', qui.postura || 'dret', qui.f ?? 0.5, qui.trets);
      // Mateix conveni que la gent d'ambient: 0 és nord i la figura es
      // construeix mirant al sud, d'aquí la mitja volta.
      figura.rotation.y = (qui.gir || 0) + Math.PI;
      g.add(figura);
      g.userData.figura = figura;
      break;
    }

    default:
      posa(new THREE.CapsuleGeometry(0.28, 0.75, 4, 10), mat(c), 0, 1.05, 0);
      posa(new THREE.SphereGeometry(0.22, 12, 10), mat(0xe8d9c5), 0, 1.72, 0);
      break;
  }
  return g;
}

/**
 * Com es veu un objecte interactiu segons si ja l'has fet servir i si el
 * tens apuntat. Està en un sol lloc perquè les dues coses es decideixen per
 * separat —una pel joc, l'altra per on mires— i si cadascuna pintés pel seu
 * compte, l'última a escriure esborraria l'altra.
 *
 * Marges petits a propòsit: ha de quedar clar quin objecte agafaràs, no
 * encegar la sala.
 */
function aparenca(o) {
  o.grup.scale.setScalar(1 + o.ressalt * 0.07);
  o.halo.scale.setScalar(1 + o.ressalt * 0.32);
  o.halo.material.opacity = (o.fet ? 0.25 : 0.9) + o.ressalt * 0.1;
  o.llum.intensity = (o.fet ? 0.15 : 0.6) + o.ressalt * 0.85;
}

/**
 * La caixa de col·lisió d'un grup, mesurada de la seva malla.
 *
 * Es deixen fora les peces que no poden fer nosa a qui camina: les que no
 * arriben als genolls (un senyal de terra caigut, un bassal) i les que són
 * penjades per sobre del cap. Es retallen 5 cm per banda perquè les
 * vores arrodonides i les rodes no facin xocar contra l'aire.
 */
function mesuraCos(g, capsa) {
  g.updateMatrixWorld(true);
  // NOMES EL QUE ES VEU: `Box3.setFromObject` compta tambe les malles amb
  // `visible = false` (el moble d abans que el v5 amaga, la porta vella...), i
  // la col.lisio quedava com una caixa fantasma al voltant del que ja no es dibuixa.
  capsa.makeEmpty();
  const una = new THREE.Box3();
  const recorre = (o) => {
    if (!o.visible) return;
    if (o.isMesh && o.geometry) {
      una.setFromObject(o);
      if (!una.isEmpty()) capsa.union(una);
    }
    for (const f of o.children) recorre(f);
  };
  if (g.visible) recorre(g);
  if (capsa.isEmpty() || capsa.max.y < 0.3 || capsa.min.y > 1.4) return null;
  // Un pam menys que la malla (la col·lisió no ha de picar amb l'aire), però
  // mai més prima que 12 cm: una cortina o un rètol penjat fan 4 cm de gruix
  // i, retallats, quedaven en res i es travessaven.
  const ample = Math.max(0.12, capsa.max.x - capsa.min.x - 0.1);
  const fons = Math.max(0.12, capsa.max.z - capsa.min.z - 0.1);
  if (capsa.max.x - capsa.min.x < 0.08 && capsa.max.z - capsa.min.z < 0.08) return null;
  return {
    x: (capsa.min.x + capsa.max.x) / 2,
    z: (capsa.min.z + capsa.max.z) / 2,
    ample,
    fons,
    // Alçada del damunt i de sota: el salt passa per sobre del que és baix i
    // arrenca de terra (llits, carros, caixes), mai d'una paret.
    alt: capsa.max.y,
    baix: capsa.min.y,
  };
}

/**
 * On és la fulla d'una porta, en trossos de caixa: tancada, tapa el forat;
 * oberta del tot, és un tauler de 3,2 m plantat dins de la sala i també
 * atura. Va en cinc trossos perquè, girada 90°, la fulla queda una mica
 * inclinada i una sola caixa alineada faria xocar contra l'aire. Mentre gira
 * no atura: és mig segon i encallar-hi el jugador seria pitjor.
 */
function fullaDe(p) {
  if (!p.oberta) {
    return [p.vertical
      ? { x: p.x, z: p.z, ample: 0.3, fons: AMPLE_PORTA }
      : { x: p.x, z: p.z, ample: AMPLE_PORTA, fons: 0.3 }];
  }
  if (p.obertura < 1) return [];
  if (!p.trossos) {
    const a = p.sentit * p.angle;
    // El mateix gir que fa el pivot a l'escena (rotació sobre Y).
    const [ox, oz] = p.vertical ? [p.x, p.z - AMPLE_PORTA / 2] : [p.x - AMPLE_PORTA / 2, p.z];
    const [dx, dz] = p.vertical ? [Math.sin(a), Math.cos(a)] : [Math.cos(a), -Math.sin(a)];
    p.trossos = [];
    for (let i = 0; i < 5; i++) {
      const t = ((i + 0.5) / 5) * AMPLE_PORTA;
      p.trossos.push({ x: ox + dx * t, z: oz + dz * t, ample: Math.abs(dx) * 0.64 + 0.16, fons: Math.abs(dz) * 0.64 + 0.16 });
    }
  }
  return p.trossos;
}

/* ------------------------------------------------------------------ motor */

const NLLUMS = 6;
const _p = new THREE.Vector3();

export class Motor3D {
  /** @param {object} [so] el mòdul de so, per sonoritzar les portes, que són seves */
  constructor(llenc, rol, so) {
    this.rol = rol;
    this.so = so;
    this.parets = generaParets();
    this.portes = generaPortes();
    this.objectes = new Map(); // id -> {dades, grup, halo}
    this.aEscena = [];

    this.escena = new THREE.Scene();
    // La boira comença abans que a la versió de dia (18 m en comptes de 30):
    // un passadís de setanta metres s'ha de fondre en la foscor molt abans
    // del final, o la planta sencera es veu d'una ullada i l'hospital deixa
    // de fer por. El far es queda per sota del llarg del passadís a posta.
    this.escena.background = new THREE.Color(0x070b0f);
    this.escena.fog = new THREE.Fog(0x070b0f, 18, 74);

    this.camera = new THREE.PerspectiveCamera(74, 1, 0.1, 80);
    globalThis.__CV_CAM = this.camera; // per al culling dels personatges amb esquelet (rigs.js)
    this.camera.position.set(0, ALCADA_ULLS, 0);
    this.gir = 0; // horitzontal
    this.inclinacio = 0; // vertical

    this.render = new THREE.WebGLRenderer({ canvas: llenc, antialias: Qualitat.get('antialias') === 'msaa', powerPreference: 'high-performance' });
    this.ratioMax = Math.min(devicePixelRatio, 1.5);
    this.ratio = this.ratioMax;
    this.render.setPixelRatio(this.ratio);
    this.tInici = performance.now() / 1000;
    this.mostresAuto = [];
    this.tRender = 0;
    // El limit de fps el porta aquest motor (`aplicaQualitat`); que el panell no n'hi posi un altre.
    this.__cvFps = true;
    this.fpsMitja = 60;
    this.fpsComptador = 0;
    this.ultimPas = 0;
    this.depura = new URLSearchParams(location.search).has('depura');

    this.construeix();
    this.post = new Postproces(this);
    this.aplicaQualitat();
    this.desQualitat = Qualitat.on(() => this.aplicaQualitat());

    this.velocitat = new THREE.Vector3();
    this.tecles = new Set();
    this.davant = null; // objecte o porta que es té al davant
    this.rellotge = new THREE.Clock();
    this.sala = null; // sala on és el jugador, per saber quan en canvia
    this.pols = null; // batec del llum de la sala acabada d'entrar
    // Hi ha qui es mareja amb el moviment. Es consulta la preferència del
    // sistema i es deixa quieta tota l'animació d'ambient, no només el CSS.
    this.pocMoviment = matchMedia('(prefers-reduced-motion: reduce)');
  }

  /* ---------------------------------------------------------- construcció */

  construeix() {
    const e = this.escena;
    // El material de la reixeta s'ha de tenir abans d'`illumina`, que és qui
    // recorre les zones i les escampa pel sostre.
    this.matReixeta = new THREE.MeshLambertMaterial({ map: tex.reixetaSostre() });
    this.illumina();
    this.aixecaSuperficies();
    this.aixecaParets();
    this.obreFinestres();
    this.senyalitza();

    this.monitors = [];
    // El detall d'hospital (sèrums, monitors, carros, papers) va a part: les
    // seves pantalles s'afegeixen a les que ja parpellegen. Va primer perquè
    // `omple()` busqui lloc per als mobles grossos on aquest no hi és.
    this.monitors.push(...poblaMobiliari(e));
    this.omple();
    // La gent, després del mobiliari i de l'`omple()`: les posicions de
    // `GENT` estan triades per no caure damunt del que ja hi ha.
    this.gent = new Poblacio(e, GENT);
    // Ara que tot el que és quiet ja és a l'escena, se'n mesuren els cossos.
    this.cossos = this.mesuraCossos();
    this._cossosMesurats = [...this.cossos];
    // Quan arriba un moble v5 (async) es torna a mesurar, un cop per ratxa.
    if (typeof window !== undefined) {
      let t = 0;
      window.addEventListener('cv-remesura-cossos', () => {
        clearTimeout(t);
        t = setTimeout(() => { try { this.remesuraCossos(); } catch { /* ignorat */ } }, 400);
      });
    }

    // Portes: fulla texturada amb espiell. El vidre és una peça a part perquè
    // és el que s'encén quan apuntes la porta, i el material no es pot
    // compartir: si no, en apuntar-ne una s'encendrien totes les del mateix
    // color de sala.
    const altFulla = ALCADA - ALT_LLINDA;
    const texPorta = tex.fullaPorta(AMPLE_PORTA, altFulla);
    this.meshPortes = new Map();
    for (const p of this.portes) {
      const pivot = new THREE.Group();
      pivot.position.set(
        p.x + (p.vertical ? 0 : -AMPLE_PORTA / 2),
        0,
        p.z + (p.vertical ? -AMPLE_PORTA / 2 : 0),
      );
      const fulla = new THREE.Mesh(
        new THREE.BoxGeometry(p.vertical ? GRUIX_FULLA : AMPLE_PORTA, altFulla, p.vertical ? AMPLE_PORTA : GRUIX_FULLA),
        new THREE.MeshLambertMaterial({ map: texPorta }),
      );
      fulla.position.set(
        p.vertical ? 0 : AMPLE_PORTA / 2,
        altFulla / 2,
        p.vertical ? AMPLE_PORTA / 2 : 0,
      );
      pivot.add(fulla);
      // Vidre fosc tenyit del color de la sala: a tot volum semblava un
      // semàfor i a tot blanc, un panell. La identitat la manté l'emissiu,
      // que a més és el que puja quan apuntes la porta.
      const vidreMat = new THREE.MeshLambertMaterial({
        color: new THREE.Color(p.color).lerp(new THREE.Color(0x0e1416), 0.9),
        emissive: p.color,
        emissiveIntensity: 0.1,
        transparent: true,
        opacity: 0.88,
      });
      const { ample: av, alt: hv, alcada: yv } = tex.ESPIELL;
      const vidre = new THREE.Mesh(
        new THREE.BoxGeometry(p.vertical ? GRUIX_FULLA + 0.06 : av, hv, p.vertical ? av : GRUIX_FULLA + 0.06),
        vidreMat,
      );
      vidre.position.set(
        p.vertical ? 0 : AMPLE_PORTA / 2,
        yv,
        p.vertical ? AMPLE_PORTA / 2 : 0,
      );
      pivot.add(vidre);
      pivot.userData.vidre = vidreMat;
      e.add(pivot);
      this.meshPortes.set(p.id, pivot);
    }
  }

  /**
   * Llum d'hospital de nit: freda, d'origen alt i de fluorescent, però s'hi
   * ha de JUGAR.
   *
   * On és el punt. Amb la base ambiental que hi havia (1,12 + 0,95 + 0,75)
   * tota superfície de l'edifici rebia llum tingués o no un tub a sobre:
   * l'hospital es veia igual de clar a un pam d'un fluorescent que al mig
   * d'una sala apagada, i això és exactament el que fa que una escena sembli
   * de dia. Ara la base amb prou feines dibuixa la silueta (0,34 + 0,30 +
   * 0,22) i el 80 % de la llum surt dels punts del sostre, que a més tenen
   * l'abast retallat —26 m a les sales, 20 al passadís— perquè les
   * cantonades quedin fosques de debò.
   *
   * El terra d'un passadís encès es queda cap a mig recorregut de to, prou
   * per veure-hi i caminar-hi de pressa, i el text clar del HUD continua
   * tenint contrast perquè el que té al darrere és sostre fosc i fons de
   * passadís, no paret blanca.
   *
   * El nombre de punts de llum és el límit real: Three els resol tots a cada
   * vèrtex. Per això les carcasses de fluorescent són moltes i els
   * `PointLight` pocs —un cada vint metres de sala i un cada setze de
   * passadís—: el tub encès es veu encara que no il·lumini.
   */
  illumina() {
    const e = this.escena;
    // Les intensitats són altes per a l'escala de Three (la llum indirecta
    // es reparteix entre π), però la proporció és la que mana: base mínima,
    // fluorescents forts.
    e.add(new THREE.AmbientLight(0x6e8aa2, 0.34));
    e.add(new THREE.HemisphereLight(0x8fabc0, 0x141b1f, 0.3));
    // Un sol direccional molt fluix fa de llum de lluna per les finestres i,
    // sobretot, separa les cares de les caixes: sense ell tot són siluetes.
    const lluna = new THREE.DirectionalLight(0xa6c4dc, 0.22);
    lluna.position.set(-30, 50, -20);
    e.add(lluna);
    e.add(lluna.target);
    this.lluna = lluna;

    this.llums = [];
    this.llumSala = new Map();
    // Llums virtuals + piscina de llums reals: el shader paga per cada
    // PointLight de l'escena, així que només en queden NLLUMS, que a cada
    // fotograma s'assignen als virtuals més propers a la camera. Nombre fix:
    // els shaders no es recompilen.
    this.piscina = [];
    for (let i = 0; i < NLLUMS; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 26, 1);
      e.add(pl);
      this.piscina.push(pl);
    }

    // El color de la sala es barreja amb blanc abans d'encendre'l: el to pur
    // convertia les sales en discoteques, però cal que en quedi prou perquè
    // el batec d'entrar en una sala continuï identificant-la.
    const blanc = new THREE.Color(0xffffff);
    for (const s of SALES) {
      const to = new THREE.Color(s.color).lerp(blanc, 0.68);
      const horitzontal = s.x[1] - s.x[0] > s.z[1] - s.z[0];
      const llarg = horitzontal ? s.x[1] - s.x[0] : s.z[1] - s.z[0];
      // Una sola bombeta al mig d'una sala de trenta metres cremava la paret
      // que tenia a tocar i deixava els dos extrems negres. Se'n reparteixen
      // una cada vint metres llargs, totes amb la mateixa etiqueta de sala
      // perquè el batec d'entrar-hi les enxampi alhora.
      const n = Math.max(1, Math.round(llarg / 20));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const l = { position: new THREE.Vector3(), color: to, intensity: 9, distance: 26 };
        l.position.set(
          s.x[0] + (s.x[1] - s.x[0]) * (horitzontal ? t : 0.5),
          ALCADA - 0.45,
          s.z[0] + (s.z[1] - s.z[0]) * (horitzontal ? 0.5 : t),
        );
        this.llums.push({ llum: l, base: 9, fase: this.llums.length * 1.7, sala: s.id });
        if (i === 0) this.llumSala.set(s.id, l);
      }
      this.posaFluorescents(s, horitzontal);
      this.posaReixetes(s, horitzontal);
    }

    for (const p of PASSADISSOS) {
      const llarg = Math.max(p.x[1] - p.x[0], p.z[1] - p.z[0]);
      const horitzontal = p.x[1] - p.x[0] > p.z[1] - p.z[0];
      const n = Math.max(2, Math.round(llarg / 16));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const l = { position: new THREE.Vector3(), color: new THREE.Color(0xdcf0ff), intensity: 9, distance: 20 };
        l.position.set(
          p.x[0] + (p.x[1] - p.x[0]) * (horitzontal ? t : 0.5),
          ALCADA - 0.45,
          p.z[0] + (p.z[1] - p.z[0]) * (horitzontal ? 0.5 : t),
        );
        // Només els tubs del passadís fan el parpelleig de fluorescent vell;
        // els llums de color de les sales es queden amb la vibració suau.
        this.llums.push({ llum: l, base: 9, fase: this.llums.length * 1.7, tub: true });
      }
      this.posaFluorescents(p, horitzontal);
      this.posaReixetes(p, horitzontal);
    }
  }

  /**
   * Reixetes de retorn d'aire al fals sostre. Van escampades i no dins de la
   * textura del sostre: dibuixades a la textura sortien cada 4,8 m en filera
   * fins al fons del passadís, i és el primer lloc on es veia que el sostre
   * era una imatge repetida. Una cada divuit metres i desplaçada és el que
   * passa en un edifici de debò.
   */
  posaReixetes(zona, horitzontal) {
    const llarg = horitzontal ? zona.x[1] - zona.x[0] : zona.z[1] - zona.z[0];
    const ample = horitzontal ? zona.z[1] - zona.z[0] : zona.x[1] - zona.x[0];
    const n = Math.max(1, Math.round(llarg / 18));
    // Seqüència determinista per zona: la planta ha de ser idèntica cada nit.
    let llavor = (zona.id.charCodeAt(0) * 7919 + zona.id.length * 31) >>> 0;
    const atzar = () => ((llavor = (llavor * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

    for (let i = 0; i < n; i++) {
      const u = zona[horitzontal ? 'x' : 'z'][0] + llarg * ((i + 0.2 + atzar() * 0.6) / n);
      const v = zona[horitzontal ? 'z' : 'x'][0] + ample * (0.25 + atzar() * 0.5);
      const r = new THREE.Mesh(GEO_REIXETA, this.matReixeta);
      r.rotation.x = Math.PI / 2;
      r.position.set(horitzontal ? u : v, ALCADA - 0.015, horitzontal ? v : u);
      this.escena.add(r);
    }
  }

  /**
   * Finestres a tota paret que doni al carrer. Només n'hi ha a les parets de
   * perímetre, que és on de debò hi ha façana: una finestra al mig de
   * l'edifici delataria que la planta és una graella de caixes.
   *
   * El material és bàsic —sense llum— a posta: així el vidre es queda negre
   * encara que la sala estigui encesa, i és l'única cosa de l'escena que diu
   * quina hora és.
   */
  obreFinestres() {
    const e = this.escena;
    const matVidre = new THREE.MeshBasicMaterial({ map: tex.finestraNit() });
    const matAmpit = new THREE.MeshLambertMaterial({ color: 0xa9b4b7, emissive: 0x0b1113 });

    /**
     * Les quatre parets d'una zona, amb quina toca el límit de l'edifici i a
     * quina distància del límit queda la cara que es veu des de dins. Les
     * sales tenen paret pròpia a sobre del mur exterior i la cara interior
     * els queda mig gruix més endins; als trams de passadís que arriben a la
     * façana només hi ha el mur, i la cara és el límit mateix.
     */
    const facanes = (zona, fons) => [
      { toca: zona.x[0] === LIMITS.x[0], eix: 'z', fix: zona.x[0] + fons, gir: Math.PI / 2 },
      { toca: zona.x[1] === LIMITS.x[1], eix: 'z', fix: zona.x[1] - fons, gir: -Math.PI / 2 },
      { toca: zona.z[0] === LIMITS.z[0], eix: 'x', fix: zona.z[0] + fons, gir: 0 },
      { toca: zona.z[1] === LIMITS.z[1], eix: 'x', fix: zona.z[1] - fons, gir: Math.PI },
    ];

    /**
     * Una sala ja dona a aquesta mateixa façana i en cobreix tot el tram?
     * Passa a l'entrada, que ocupa l'amplada sencera de l'edifici i es menja
     * el final del passadís principal: si no es mirés, hi hauria dues
     * finestres encavalcades al mateix forat.
     */
    const jaCobert = (f, a, b) =>
      SALES.some((s) => {
        const mateixaBanda = facanes(s, 0).some(
          (g) => g.toca && g.eix === f.eix && Math.abs(g.fix - f.fix) < 1,
        );
        return mateixaBanda && s[f.eix][0] <= a && s[f.eix][1] >= b;
      });

    const obre = (zona, fons, mirarSales) => {
      for (const f of facanes(zona, fons)) {
        if (!f.toca) continue;
        const [a, b] = zona[f.eix];
        if (mirarSales && jaCobert(f, a, b)) continue;
        // Es deixa un metre llarg a cada cantonada: una finestra que arrenca
        // a tocar del cantó sembla un error de càlcul, no una façana.
        const espai = b - a - 2.4;
        if (espai < FINESTRA.ample) continue;
        const n = Math.max(1, Math.floor(espai / 5.4));
        for (let i = 0; i < n; i++) {
          const t = a + 1.2 + (espai * (i + 0.5)) / n;
          const vidre = new THREE.Mesh(GEO_FINESTRA, matVidre);
          const ampit = new THREE.Mesh(GEO_AMPIT, matAmpit);
          for (const m of [vidre, ampit]) m.rotation.y = f.gir;
          if (f.eix === 'z') {
            vidre.position.set(f.fix, FINESTRA.centre, t);
            ampit.position.set(f.fix, FINESTRA.centre - FINESTRA.alt / 2, t);
          } else {
            vidre.position.set(t, FINESTRA.centre, f.fix);
            ampit.position.set(t, FINESTRA.centre - FINESTRA.alt / 2, f.fix);
          }
          e.add(vidre);
          e.add(ampit);
        }
      }
    };

    for (const s of SALES) obre(s, GRUIX / 2 + 0.03, false);
    for (const p of PASSADISSOS) obre(p, 0.03, true);
  }

  /**
   * Carcasses de fluorescent al sostre d'una zona. Són geometria i prou —no
   * il·luminen res—, però són el que fa que el sostre es llegeixi com un
   * sostre d'hospital: una filera de tubs encesos fins al fons del passadís.
   */
  posaFluorescents(zona, horitzontal) {
    const llarg = horitzontal ? zona.x[1] - zona.x[0] : zona.z[1] - zona.z[0];
    const ample = horitzontal ? zona.z[1] - zona.z[0] : zona.x[1] - zona.x[0];
    // Densitat de lluminàries d'edifici públic, no de magatzem: amb una fila
    // de tres tubs en una sala de trenta metres el sostre quedava buit i tot
    // el negre de dalt se't tirava a sobre. Una cada set metres d'amplada i
    // cada vuit de llargada omple el sostre sense arribar a fer-lo una
    // graella perfecta.
    const files = Math.max(1, Math.round(ample / 7));
    const perFila = Math.max(1, Math.round(llarg / 8));

    for (let f = 0; f < files; f++) {
      for (let i = 0; i < perFila; i++) {
        const u = zona[horitzontal ? 'x' : 'z'][0] + llarg * ((i + 0.5) / perFila);
        const v = zona[horitzontal ? 'z' : 'x'][0] + ample * ((f + 0.5) / files);
        const g = new THREE.Group();
        g.position.set(horitzontal ? u : v, 0, horitzontal ? v : u);
        if (!horitzontal) g.rotation.y = Math.PI / 2;
        const carcassa = new THREE.Mesh(GEO_CARCASSA, MAT_CARCASSA);
        carcassa.position.y = ALCADA - 0.06;
        g.add(carcassa);
        const tub = new THREE.Mesh(GEO_TUB, MAT_TUB);
        tub.position.y = ALCADA - 0.14;
        g.add(tub);
        this.escena.add(g);
      }
    }
  }

  /** Terres de vinil i fals sostre. */
  aixecaSuperficies() {
    const e = this.escena;
    const vinil = tex.terraVinil();

    // Una sola textura de vinil per a tot l'hospital: el color de la sala el
    // posa el material, que multiplica el mapa. Les UV s'escalen a la
    // geometria perquè la rajola faci 60 cm reals a totes les sales, que no
    // tenen la mateixa mida.
    // La subdivisió no és per detall: `MeshLambertMaterial` resol la llum per
    // VÈRTEX, i un terra de trenta metres amb quatre cantonades es queda a
    // les fosques pel mig encara que hi tingui un fluorescent al damunt.
    const terra = (z, color) => {
      const ample = z.x[1] - z.x[0];
      const fons = z.z[1] - z.z[0];
      const geo = new THREE.PlaneGeometry(ample, fons, Math.ceil(ample / MALLA), Math.ceil(fons / MALLA));
      tex.uvPla(geo, ample, fons, tex.METRES_TERRA);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: vinil, color }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((z.x[0] + z.x[1]) / 2, 0, (z.z[0] + z.z[1]) / 2);
      e.add(m);
    };
    for (const s of SALES) terra(s, s.terra);
    for (const p of PASSADISSOS) terra(p, p.terra);

    const ampleTot = LIMITS.x[1] - LIMITS.x[0] + 4;
    const fonsTot = LIMITS.z[1] - LIMITS.z[0] + 4;
    const geoSostre = new THREE.PlaneGeometry(
      ampleTot, fonsTot, Math.ceil(ampleTot / MALLA), Math.ceil(fonsTot / MALLA),
    );
    tex.uvPla(geoSostre, ampleTot, fonsTot, tex.METRES_SOSTRE);
    const sostre = new THREE.Mesh(
      geoSostre,
      new THREE.MeshLambertMaterial({ map: tex.sostrePlaques(), color: 0xbcc6ca }),
    );
    sostre.rotation.x = Math.PI / 2;
    sostre.position.set(0, ALCADA, 1);
    e.add(sostre);
  }

  /** Parets pintades amb el seu sòcol de goma. */
  aixecaParets() {
    const e = this.escena;
    for (const p of this.parets) {
      // Geometria pròpia per paret: cal escalar-ne les UV segons la llargada
      // real, que és l'única manera que la franja de la barana no s'estiri en
      // una paret de trenta metres i s'encongeixi en un tros de dos.
      const geo = new THREE.BoxGeometry(
        p.ample, ALCADA, p.fons,
        Math.ceil(p.ample / MALLA), 4, Math.ceil(p.fons / MALLA),
      );
      tex.uvCaixa(geo, ALCADA, tex.METRES_PARET);
      const m = new THREE.Mesh(geo, matParet(p.color));
      m.position.set(p.x, ALCADA / 2, p.z);
      e.add(m);

      // El sòcol ja és a la textura, però aquest sobresurt: dona una línia
      // d'ombra a terra que és el que separa la paret del vinil.
      const socol = new THREE.Mesh(GEO_SOCOL, MAT_SOCOL);
      socol.position.set(p.x, ALT_SOCOL / 2, p.z);
      socol.scale.set(p.ample + 0.08, 1, p.fons + 0.08);
      e.add(socol);
    }
  }

  /**
   * Tot el que diu on ets: marcs i llindes de porta, cartells de sala a sobre
   * i fletxes pintades a terra als encreuaments. És la capa que converteix
   * una planta de caixes en un edifici per on es pot preguntar el camí.
   */
  senyalitza() {
    const e = this.escena;
    const altFulla = ALCADA - ALT_LLINDA;

    for (const s of SALES) {
      for (const p of s.portes || []) {
        const vertical = p.paret === 'est' || p.paret === 'oest';
        const x = p.paret === 'oest' ? s.x[0] : p.paret === 'est' ? s.x[1] : p.a;
        const z = p.paret === 'nord' ? s.z[0] : p.paret === 'sud' ? s.z[1] : p.a;
        // Cap on dona la porta: és la banda del passadís, i és on ha d'anar el
        // cartell perquè es llegeixi abans d'entrar.
        const fora = p.paret === 'nord' ? -1 : p.paret === 'sud' ? 1 : p.paret === 'oest' ? -1 : 1;

        // Brancals i llinda: el marc ha de ser una mica més gruixut que la
        // paret perquè es vegi el relleu des del passadís.
        const gruix = GRUIX + 0.1;
        for (const costat of [-1, 1]) {
          const brancal = new THREE.Mesh(
            vertical
              ? new THREE.BoxGeometry(gruix, ALCADA, AMPLE_MARC)
              : new THREE.BoxGeometry(AMPLE_MARC, ALCADA, gruix),
            MAT_MARC,
          );
          const desp = (AMPLE_PORTA + AMPLE_MARC) / 2 * costat;
          brancal.position.set(vertical ? x : x + desp, ALCADA / 2, vertical ? z + desp : z);
          e.add(brancal);
        }
        const llinda = new THREE.Mesh(
          vertical
            ? new THREE.BoxGeometry(gruix, ALT_LLINDA, AMPLE_PORTA + AMPLE_MARC * 2)
            : new THREE.BoxGeometry(AMPLE_PORTA + AMPLE_MARC * 2, ALT_LLINDA, gruix),
          MAT_MARC,
        );
        llinda.position.set(x, altFulla + ALT_LLINDA / 2, z);
        e.add(llinda);

        // Cartell, enganxat a la llinda i mirant cap al passadís.
        const ampleCartell = AMPLE_PORTA - 0.1;
        const cartell = new THREE.Mesh(
          new THREE.PlaneGeometry(ampleCartell, (ampleCartell * tex.CARTELL[1]) / tex.CARTELL[0]),
          new THREE.MeshBasicMaterial({ map: tex.cartellSala(s.curt, s.color) }),
        );
        cartell.position.set(
          x + (vertical ? fora * (gruix / 2 + 0.01) : 0),
          altFulla + ALT_LLINDA / 2,
          z + (vertical ? 0 : fora * (gruix / 2 + 0.01)),
        );
        cartell.rotation.y = vertical ? fora * Math.PI / 2 : fora > 0 ? 0 : Math.PI;
        e.add(cartell);

        // Franja de color a terra davant de la porta: ajuda a orientar-se de
        // lluny, quan el cartell encara no es llegeix.
        const franja = new THREE.Mesh(
          new THREE.PlaneGeometry(vertical ? 1.3 : AMPLE_PORTA, vertical ? AMPLE_PORTA : 1.3),
          mat(s.color, { transparent: true, opacity: 0.32 }),
        );
        franja.rotation.x = -Math.PI / 2;
        franja.position.set(x + (vertical ? fora * 0.8 : 0), 0.02, z + (vertical ? 0 : fora * 0.8));
        // (sense franja de color a terra: hospital net)
      }
    }

    // Fletxes pintades als encreuaments. El gir segueix el mateix conveni que
    // la mirada de la càmera —(−sin, −cos)—, de manera que una fletxa i un
    // jugador amb el mateix `gir` apunten al mateix lloc.
    const geoFletxa = new THREE.PlaneGeometry(1.1, 1.1);
    const texFletxa = tex.fletxaTerra();
    for (const f of FLETXES) {
      const sala = SALES.find((s) => s.id === f.sala);
      const m = new THREE.Mesh(
        geoFletxa,
        new THREE.MeshBasicMaterial({
          map: texFletxa,
          color: sala.color,
          transparent: true,
          // Les fletxes no reben llum (són `Basic`), de manera que quan la
          // planta es va fer de nit van quedar com l'únic de l'escena pintat
          // a tot volum. Rebaixades, encara guien i ja no criden més que la
          // porta cap a on apunten.
          opacity: 0.5,
          depthWrite: false,
        }),
      );
      m.rotation.set(-Math.PI / 2, 0, f.gir);
      m.position.set(f.x, 0.03, f.z);
      e.add(m);
    }
  }

  /**
   * El mobiliari gros de cada sala: prestatges, taulells, armaris, pantalles.
   *
   * VA CONTRA LES PARETS. Abans es repartia a l'atzar pel mig de cada sala
   * (amb tres metres de marge i prou) i en sortien prestatges plantats al
   * mig del pas, panells de paret surant a l'aire, llits d'atrezzo on la
   * nit hi posa ferits de debò i un armari davant de la porta d'infermeria.
   * Ara cada peça busca un tros de paret interior (les de façana tenen
   * finestres) amb l'esquena a la paret, i es descarta tot lloc que trepitgi
   * un llit de la nit, el pas o la fulla d'una porta, el mobiliari de
   * `mobiliari.js`, la gent quieta o una altra peça. Les posicions continuen
   * sortint d'una llavor fixa: és el mateix hospital a cada partida.
   *
   * Ja no hi ha llits d'atrezzo: a la nit, un llit sense fitxa es confonia
   * amb un ferit.
   */
  omple() {
    let llavor = 7;
    const atzar = () => ((llavor = (llavor * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

    // Cada sala té alguna pantalla encesa: són les que després parpellegen i
    // donen la sensació que l'hospital treballa encara que no hi hagi ningú.
    const mobles = {
      urgencies: ['prestatge', 'taulell', 'panell'],
      quirofan: ['armari', 'prestatge', 'terminal', 'panell'],
      uci: ['terminal', 'panell', 'armari'],
      magatzem: ['prestatge', 'prestatge', 'prestatge', 'armari', 'armari', 'terminal'],
      infermeria: ['taulell', 'prestatge', 'panell', 'terminal'],
      coordinacio: ['prestatge', 'terminal', 'panell'],
      entrada: ['prestatge', 'taulell', 'panell'],
    };
    // Amplada (al llarg de la paret) i fons de cada peça, de `cosObjecte`.
    const MIDA = {
      prestatge: [2.5, 0.6], taulell: [2.8, 0.9], armari: [1.4, 0.85],
      terminal: [1.0, 0.6], panell: [1.7, 0.12],
    };

    const vetat = espaisReservats();
    for (const o of OBJECTES) vetat.push({ x: o.x, z: o.z, ample: 3, fons: 3 });
    for (const g of this.escena.children) {
      if (!g.userData.moble) continue;
      vetat.push({ x: g.position.x, z: g.position.z, ample: 1.6, fons: 1.6 });
    }
    for (const d of GENT) {
      if (d.ruta) {
        // Qui camina necessita el seu camí lliure: cada tram, amb un metre
        // per banda.
        for (let i = 1; i < d.ruta.length; i++) {
          const [x0, z0] = d.ruta[i - 1];
          const [x1, z1] = d.ruta[i];
          vetat.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, ample: Math.abs(x1 - x0) + 2, fons: Math.abs(z1 - z0) + 2 });
        }
      } else {
        vetat.push({ x: d.x, z: d.z, ample: d.postura === 'estirat' ? 2.6 : 1.6, fons: d.postura === 'estirat' ? 2.6 : 1.6 });
      }
    }

    // Les parets interiors de cada sala: les que no toquen el límit de
    // l'edifici. `gir` és cap on mira la peça (l'esquena, a la paret).
    const paretsDe = (s) => [
      { toca: s.z[0] === LIMITS.z[0], eix: 'x', fix: s.z[0], dins: 1, gir: Math.PI },
      { toca: s.z[1] === LIMITS.z[1], eix: 'x', fix: s.z[1], dins: -1, gir: 0 },
      { toca: s.x[0] === LIMITS.x[0], eix: 'z', fix: s.x[0], dins: 1, gir: -Math.PI / 2 },
      { toca: s.x[1] === LIMITS.x[1], eix: 'z', fix: s.x[1], dins: -1, gir: Math.PI / 2 },
    ].filter((p) => !p.toca);

    for (const s of SALES) {
      const llista = mobles[s.id] || [];
      const parets = paretsDe(s);
      for (const forma of llista) {
        const [ample, fons] = MIDA[forma];
        // Es proven llocs a l'atzar fins que un és bo; si no n'hi ha cap,
        // la peça no hi va. Val més una sala amb un prestatge de menys que
        // un prestatge al mig del pas.
        for (let intent = 0; intent < 60; intent++) {
          const p = parets[Math.floor(atzar() * parets.length)];
          const [a, b] = s[p.eix];
          const t = a + 1 + ample / 2 + atzar() * (b - a - 2 - ample);
          const n = p.fix + p.dins * (GRUIX / 2 + fons / 2 + 0.04);
          const x = p.eix === 'x' ? t : n;
          const z = p.eix === 'x' ? n : t;
          const caixa = p.eix === 'x'
            ? { x, z, ample, fons }
            : { x, z, ample: fons, fons: ample };
          if (vetat.some((v) => encavalca(v, caixa))) continue;
          vetat.push({ ...caixa, ample: caixa.ample + 0.8, fons: caixa.fons + 0.8 });

          const g = cosObjecte({ forma }, 0x5a6b66);
          g.position.set(x, 0, z);
          // `cosObjecte` dibuixa la cara bona cap a +Z (el sud); el gir
          // de les dades és cap on mira, amb el nord a zero.
          g.rotation.y = p.gir + Math.PI;
          g.userData.cos = true;
          this.escena.add(g);

          // Les pantalles es desen aquí, a la construcció, amb una còpia del
          // material: el bucle de dibuix no ha de crear res, i amb el
          // material compartit totes les pantalles de l'hospital
          // parpellejarien alhora. Amb el model de Blender les malles no
          // pengen directament del grup (n'hi ha una per material dins del
          // moble), i l'espurna d'emissiu que porten tots els seus materials
          // perquè no caiguin a negre no és cap pantalla.
          const malles = [];
          g.traverse((o) => { if (o.isMesh) malles.push(o); });
          for (const peca of malles) {
            const m = peca.material;
            if (!m?.emissive || m.emissive.getHex() === 0 || m.userData?.espurna) continue;
            peca.material = peca.material.clone();
            this.monitors.push({
              material: peca.material,
              base: peca.material.emissiveIntensity,
              fase: atzar() * 10,
            });
          }
          break;
        }
      }
    }
  }

  /** Posa a l'escena els objectes que aquest rol pot fer servir. */
  posaObjectes(llista) {
    for (const { grup } of this.objectes.values()) this.escena.remove(grup);
    this.objectes.clear();
    this.gent.oblidaConvidats();

    for (const o of llista) {
      const color = o.rol ? COLORS_ROL[o.rol] : o.tipus === 'public' ? 0x8ea8a0 : 0xdde8e4;
      const grup = cosObjecte(o, color);
      grup.position.set(o.x, 0, o.z);

      // Un fanalet flotant perquè es vegi de lluny on hi ha alguna cosa.
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
      );
      halo.position.set(0, 2.9, 0);
      grup.add(halo);
      const llum = new THREE.PointLight(color, 0.6, 7);
      llum.position.set(0, 2.6, 0);
      grup.add(llum);

      // Les persones amb qui es pot parlar respiren i giren el cap com la
      // resta: la figura ja és feta, només cal apuntar-la a la població.
      if (grup.userData.figura) this.gent.segueix(grup.userData.figura, o.x, o.z);

      this.escena.add(grup);
      this.objectes.set(o.id, { dades: o, grup, halo, llum, fet: false, ressalt: 0 });
    }
  }

  /** Marca un objecte com a ja utilitzat: el fanalet s'apaga. */
  marca(id, fet = true) {
    const o = this.objectes.get(id);
    if (!o) return;
    o.fet = fet;
    aparenca(o);
  }

  /* ------------------------------------------------------------ col·lisions */

  /**
   * Les caixes del que és quiet i fa nosa: el mobiliari (`omple()` i
   * `mobiliari.js` marquen els seus grups amb `userData.cos`) i la gent
   * d'ambient que no camina.
   *
   * Es MESUREN de la malla que es dibuixa, no s'escriuen a mà. Abans el
   * jugador només xocava amb les parets i travessava armaris, carros i
   * llits: un armari alt contra la façana d'infermeria se'l menjava sencer i
   * quedava amb el nas enganxat a la finestra, que de nit és un rectangle
   * negre. Semblava que havia sortit de l'hospital.
   */
  mesuraCossos() {
    const cossos = [];
    const capsa = new THREE.Box3();
    for (const g of this.escena.children) {
      if (!g.userData.cos) continue;
      const c = mesuraCos(g, capsa);
      if (c) cossos.push(c);
    }
    // Les primeres de `this.gent.gent` són les de `GENT`, en el mateix ordre.
    for (const [i, p] of this.gent.gent.entries()) {
      if (p.ruta || i >= GENT.length) continue;
      const c = mesuraCos(p.grup, capsa);
      if (!c) continue;
      // Una persona dreta es mesura amb els braços oberts o un mòbil a la
      // mà: la capsa li queda més ampla que el cos. Es retalla a un pam
      // menys que les espatlles; els estirats es queden amb el llit sencer.
      if (GENT[i].postura !== 'estirat') {
        c.x = p.x;
        c.z = p.z;
        c.ample = Math.min(c.ample, 0.55);
        c.fons = Math.min(c.fons, 0.55);
      }
      cossos.push(c);
    }
    return cossos;
  }

  /**
   * Torna a mesurar el mobiliari (quan un model v5 substitueix el d abans les
   * mides canvien) deixant les caixes que venen del model de l hospital.
   */
  remesuraCossos() {
    if (!Array.isArray(this.cossos)) return;
    const antics = new Set(this._cossosMesurats || []);
    const nous = this.mesuraCossos();
    this.cossos = this.cossos.filter((c) => !antics.has(c));
    this.cossos.push(...nous);
    this._cossosMesurats = nous;
  }

  /** Es pot ser a (x, z)? Parets, portes tancades, mobiliari i llits. */
  lliure(x, z, des = null) {
    let cossos = this.cossosVius ? [...this.cossos, ...this.cossosVius()] : this.cossos;
    // EL SALT: el que és baix es pot travessar si els peus són per damunt.
    const peus = this.altura || 0;
    if (peus > 0.02) cossos = cossos.filter((c) => !salable(c) || c.alt > peus + 0.03);
    if (!lliure(x, z, this.parets, cossos, des)) return false;
    for (const porta of this.portes) {
      for (const tros of fullaDe(porta)) {
        // Si la porta s'ha mogut damunt del jugador, en pot sortir.
        if (toca(tros, x, z) && !(des && toca(tros, des.x, des.z))) return false;
      }
    }
    return true;
  }

  /** Mou el jugador resolent X i Z per separat. */
  mou(dx, dz) {
    const c = this.camera.position;
    const des = { x: c.x, z: c.z };
    if (this.lliure(c.x + dx, c.z, des)) c.x += dx;
    if (this.lliure(c.x, c.z + dz, des)) c.z += dz;
  }

  /**
   * Saltar.
   *
   * No canvia res de la mecànica —no hi ha res a saltar— però un joc en
   * primera persona on prems espai i no passa res se sent trencat. És una
   * paràbola curta que no afecta les col·lisions horitzontals.
   */
  salta() {
    if (this.aire) return;
    this.aire = IMPULS_SALT;
  }

  /** L'alçada del terra on ets: 0, o el damunt d'un llit/carro/caixa baix on has aterrat. */
  alcadaSota(x, z) {
    const cossos = this.cossosVius ? [...this.cossos, ...this.cossosVius()] : this.cossos;
    let h = 0;
    for (const c of cossos) if (salable(c) && c.alt > h && toca(c, x, z, 0.1)) h = c.alt;
    return h;
  }

  situa(x, z, gir) {
    this.camera.position.set(x, ALCADA_ULLS, z);
    this.altura = 0;
    this.aire = 0;
    this.gir = gir ?? 0;
    this.inclinacio = 0;
  }

  /* ------------------------------------------------- què tinc al davant */

  /**
   * El més proper que tingui al davant, dins d'un con generós.
   * Les portes es consideren a part i amb menys abast, perquè no robin el
   * focus a un objecte que hi hagi just darrere.
   */
  calculaDavant() {
    const c = this.camera.position;
    const mirada = new THREE.Vector3(-Math.sin(this.gir), 0, -Math.cos(this.gir));
    let millor = null;
    let millorPunt = -Infinity;

    const mira = (x, z, abast, mena, dades) => {
      const dx = x - c.x;
      const dz = z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > abast) return;
      const cos = dist < 0.01 ? 1 : (dx * mirada.x + dz * mirada.z) / dist;
      if (cos < 0.55) return; // fora del con de visió útil
      const punt = cos * 2 - dist / abast;
      if (punt > millorPunt) {
        millorPunt = punt;
        millor = { mena, dades, dist };
      }
    };

    for (const { dades } of this.objectes.values()) mira(dades.x, dades.z, 4.2, 'objecte', dades);
    for (const p of this.portes) mira(p.x, p.z, 3.4, 'porta', p);

    this.davant = millor;
    return millor;
  }

  /** Obre o tanca la porta que es té al davant. */
  /**
   * Deixa tota la planta oberta, de cop i sense animació.
   *
   * El joc de la nit la crida en néixer: els tres companys són del servidor i
   * caminen sense mirar-se les portes, així que una porta tancada només frena
   * el jugador de carn.
   */
  obreTotesLesPortes() {
    for (const p of this.portes) {
      p.oberta = true;
      p.obertura = 1;
      p.angle = OBRE_PORTA;
      const pivot = this.meshPortes.get(p.id);
      if (pivot) pivot.rotation.y = p.sentit * p.angle;
    }
  }

  accionaPorta(porta) {
    porta.oberta = !porta.oberta;
    // El so va aquí i no al HUD: qui sap que la porta s'ha mogut és el motor,
    // i així qualsevol altra manera d'accionar-la també sonarà.
    this.so?.porta(porta.oberta);
    return porta.oberta;
  }

  /* --------------------------------------------------------------- bucle */

  /**
   * Resolucio adaptativa: si la mitjana de fps cau de 45 es rebaixa la
   * resolucio interna (fins a 0,6x); si va sobrada, es torna a pujar. Sense
   * cap indicador a pantalla (nomes amb ?depura a la URL, a la consola).
   */
  ajustaResolucio(ara) {
    if (this.ultimPas) {
      const dt = ara - this.ultimPas;
      if (dt > 0 && dt < 0.5) this.fpsMitja += (1 / dt - this.fpsMitja) * 0.08;
      if (++this.fpsComptador >= 40) {
        this.fpsComptador = 0;
        let r = this.ratio;
        const llindar = this.q?.fps ? Math.min(45, this.q.fps * 0.85) : 45;
        const minim = Math.max(0.5, this.ratioMax * 0.6);
        if (!this.q?.auto) r = this.ratioMax;
        else if (this.fpsMitja < llindar) r = Math.max(minim, r - 0.15);
        else if (this.fpsMitja > llindar + 13) r = Math.min(this.ratioMax, r + 0.1);
        if (Math.abs(r - this.ratio) > 0.01) {
          this.ratio = r;
          this.render.setPixelRatio(r);
          this.render.setSize(this.ample || innerWidth, this.alt || innerHeight, false);
        }
        if (this.depura) console.log(`fps ${this.fpsMitja.toFixed(0)} ratio ${this.ratio.toFixed(2)} calls ${this.render.info.render.calls}`);
      }
    }
    this.ultimPas = ara;
  }

  mida(ample, alt) {
    this.ample = ample;
    this.alt = alt;
    this.camera.aspect = ample / alt;
    this.camera.updateProjectionMatrix();
    this.render.setSize(ample, alt, false);
  }

  /** Un fotograma. `bloquejat` atura el moviment (menú obert, per exemple). */
  pas(bloquejat) {
    const dt = Math.min(0.05, this.rellotge.getDelta());
    const quiet = this.pocMoviment.matches;

    if (!bloquejat) {
      const corre = this.tecles.has('ShiftLeft') || this.tecles.has('ShiftRight');
      const v = (corre ? 7.4 : 4.1) * dt;
      let avant = 0;
      let costat = 0;
      if (this.tecles.has('KeyW') || this.tecles.has('ArrowUp')) avant += 1;
      if (this.tecles.has('KeyS') || this.tecles.has('ArrowDown')) avant -= 1;
      if (this.tecles.has('KeyA') || this.tecles.has('ArrowLeft')) costat -= 1;
      if (this.tecles.has('KeyD') || this.tecles.has('ArrowRight')) costat += 1;
      if (avant || costat) {
        const n = Math.hypot(avant, costat);
        avant /= n;
        costat /= n;
        const sin = Math.sin(this.gir);
        const cos = Math.cos(this.gir);
        this.mou((-sin * avant + cos * costat) * v, (-cos * avant - sin * costat) * v);
      }
      // El salt: una paràbola curta sobre l'alçada dels ulls.
      const sol = this.alcadaSota(this.camera.position.x, this.camera.position.z);
      if (this.aire || (this.altura || 0) > sol + 1e-3) {
        this.altura = (this.altura || 0) + this.aire * dt;
        this.aire -= 16 * dt;
        if (this.altura <= sol) {
          this.altura = sol;
          this.aire = 0;
        }
      } else {
        this.altura = sol;
      }

      // Lleu balanceig en caminar, perquè es noti el pas. La cadència puja en
      // córrer: el HUD treu el so de les passes d'aquest comptador, i amb una
      // cadència fixa se sentien tres passes per segon corrent a set metres
      // per segon, que és una zancada de dos metres i mig.
      this.passeig = (this.passeig || 0) + (avant || costat ? dt * (corre ? 13.5 : 9) : 0);
      // El comptador de passes continua corrent encara que no es bellugui la
      // càmera: d'ell en penja el so, que no té res a veure amb marejar-se.
      this.camera.position.y = ALCADA_ULLS + (this.altura || 0) + (quiet ? 0 : Math.sin(this.passeig) * 0.045);
    }

    // Les portes avancen a velocitat constant, però l'angle en surt per la
    // corba suau: arrenquen i frenen, com una fulla que pesa.
    for (const p of this.portes) {
      const desti = p.oberta ? 1 : 0;
      if (p.obertura !== desti) {
        const avanca = quiet ? 1 : dt / SEGONS_PORTA;
        p.obertura =
          desti > p.obertura
            ? Math.min(desti, p.obertura + avanca)
            : Math.max(desti, p.obertura - avanca);
        p.angle = suau(p.obertura) * OBRE_PORTA;
        const pivot = this.meshPortes.get(p.id);
        if (pivot) pivot.rotation.y = p.sentit * p.angle;
      }
    }

    const t = performance.now() / 1000;
    // Els fanalets dels objectes pendents suren amunt i avall.
    if (!quiet) {
      for (const o of this.objectes.values()) {
        if (!o.fet) o.halo.position.y = 2.9 + Math.sin(t * 2 + o.dades.x) * 0.12;
      }
    }

    this.camera.rotation.set(this.inclinacio, this.gir, 0, 'YXZ');
    this.calculaDavant();
    this.ressalta(dt, quiet);
    // Tots dos van amb el rellotge de debò (`t`), no amb el `dt` retallat.
    this.canviDeSala(t);
    this.ambient(t, quiet);
    this.gent.anima(t, dt, this.camera.position, quiet);
    actualitzaLOD(this.camera.position, this.tapat);
    const cap = this.q?.fps || 0;
    if (cap && t - this.tRender < 1 / cap - 0.004) return;
    this.tRender = t;
    if (this.lluna?.castShadow) this.seguesLluna();
    if (!this.post?.render(dt)) this.render.render(this.escena, this.camera);
    this.ajustaResolucio(t);
    this.autodetecta(t);
  }

  /** Els primers segons: mesura els fps i tria el preset si ningu n'ha triat cap. */
  autodetecta(t) {
    if (this.autoFet || !Qualitat.cal_autodetectar()) {
      this.autoFet = true;
      return;
    }
    const v = t - this.tInici;
    if (v < 1.5) return; // compilacio de shaders i descarregues
    if (this.autoT0 === undefined) {
      this.autoT0 = t;
      this.autoN = 0;
    }
    this.autoN++;
    if (t - this.autoT0 >= 4 && this.autoN >= 1) {
      this.autoFet = true;
      Qualitat.autodetecta((this.autoN - 1) / (t - this.autoT0));
    }
  }

  /** La llum de lluna segueix el jugador perque l'ombra nomes cobreix el que es veu. */
  seguesLluna() {
    const c = this.camera.position;
    this.lluna.target.position.set(Math.round(c.x), 0, Math.round(c.z));
    this.lluna.position.set(Math.round(c.x) - 30, 50, Math.round(c.z) - 20);
    this.lluna.target.updateMatrixWorld();
  }

  /**
   * Aplica en calent la qualitat grafica de `qualitat.js` (presets i
   * opcions). No recarrega res; ho crida el constructor i cada canvi.
   */
  aplicaQualitat() {
    const q = Qualitat.tot();
    const abans = this.q || {};
    this.q = q;
    // Resolucio
    this.ratioMax = Math.max(0.4, Math.min(Math.min(devicePixelRatio, 1.5) * q.escala, 2));
    this.ratio = this.ratioMax;
    this.render.setPixelRatio(this.ratio);
    if (this.ample) this.render.setSize(this.ample, this.alt, false);
    // Camera, distancia i boira
    this.camera.fov = q.fov;
    this.camera.far = q.distancia;
    this.camera.updateProjectionMatrix();
    if (this.escena.fog) {
      this.escena.fog.near = 18 * q.boira;
      this.escena.fog.far = Math.min(74 * q.boira, q.distancia);
    }
    posaLOD(q.lod);
    this.qualitatParticules = q.particules;
    this.qualitatSang = q.sang;
    // Textures
    if (q.anisotropia !== abans.anisotropia) {
      const max = this.render.capabilities.getMaxAnisotropy?.() || 1;
      const an = Math.min(q.anisotropia, max);
      this.escena.traverse((o) => {
        const m = o.material;
        if (!m) return;
        for (const t of [m.map, m.emissiveMap, m.roughnessMap, m.normalMap, m.aoMap]) if (t && t.anisotropy !== an) { t.anisotropy = an; t.needsUpdate = true; }
      });
    }
    // Llums reals
    if (q.llums !== this.piscina.length) {
      while (this.piscina.length < q.llums) {
        const pl = new THREE.PointLight(0xffffff, 0, 26, 1);
        this.escena.add(pl);
        this.piscina.push(pl);
      }
      while (this.piscina.length > q.llums) this.escena.remove(this.piscina.pop());
      this.recompilaMaterials();
    }
    // Ombres
    const ombres = q.ombres === 'reals';
    if (this.render.shadowMap.enabled !== ombres) {
      this.render.shadowMap.enabled = ombres;
      this.render.shadowMap.type = THREE.PCFShadowMap;
      this.recompilaMaterials();
    }
    if (this.lluna) {
      this.lluna.castShadow = ombres;
      if (ombres) {
        const sh = this.lluna.shadow;
        if (sh.mapSize.x !== q.ombraMida) {
          sh.mapSize.set(q.ombraMida, q.ombraMida);
          sh.map?.dispose();
          sh.map = null;
        }
        Object.assign(sh.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 120 });
        sh.camera.updateProjectionMatrix();
        sh.bias = -0.0008;
        this.marcaOmbres();
      }
    }
    // Correccio de color i gra (opcionals; per defecte res)
    const llenc = this.render.domElement;
    llenc.style.filter = q.brillantor !== 1 || q.contrast !== 1 ? `brightness(${q.brillantor}) contrast(${q.contrast})` : '';
    this.posaGra(q.grano);
    this.post?.aplica(q);
  }

  recompilaMaterials() {
    this.escena.traverse((o) => {
      const m = o.material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
  }

  /** Qui projecta i qui rep ombra: la gent i el mobiliari; l'arquitectura cuita, no. */
  marcaOmbres() {
    for (const g of this.escena.children) {
      if (g.name === 'hospital-modelat' || g.isLight) continue;
      g.traverse((o) => {
        if (!o.isMesh || o.material?.transparent || o.material?.isMeshBasicMaterial) return;
        o.castShadow = !o.isSkinnedMesh; // les persones amb esquelet no projecten ombra (es redibuixen senceres a cada pas d ombra)
        o.receiveShadow = true;
      });
    }
  }

  posaGra(quant) {
    if (typeof document === 'undefined') return;
    if (!quant) {
      this.gra?.remove();
      this.gra = null;
      return;
    }
    if (!this.gra) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d');
      const d = x.createImageData(128, 128);
      for (let i = 0; i < d.data.length; i += 4) {
        const v = Math.random() * 255;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
        d.data[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      const el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:2;mix-blend-mode:overlay;background:url(${c.toDataURL()})`;
      document.body.appendChild(el);
      this.gra = el;
    }
    this.gra.style.opacity = String(quant);
  }

  /* ------------------------------------------------------- vida i ressalt */

  /**
   * Fa créixer i il·luminar el que tens apuntat. No és decoració: amb la E
   * com a única tecla d'acció, davant de dos armaris de costat cal saber
   * sense pensar-hi quin dels dos obriràs.
   */
  ressalta(dt, quiet) {
    const d = this.davant;
    const objecte = d && d.mena === 'objecte' ? d.dades.id : null;
    const porta = d && d.mena === 'porta' ? d.dades.id : null;
    const k = quiet ? 1 : Math.min(1, dt * 14);

    for (const o of this.objectes.values()) {
      const desti = o.dades.id === objecte ? 1 : 0;
      // Res a fer per als que ja fa estona que estan apagats: això és el cas
      // habitual, i és el que manté barat el ressalt amb l'escena plena.
      if (o.ressalt === desti) continue;
      o.ressalt += (desti - o.ressalt) * k;
      if (Math.abs(desti - o.ressalt) < 0.004) o.ressalt = desti;
      aparenca(o);
    }

    for (const p of this.portes) {
      const desti = p.id === porta ? 1 : 0;
      if (p.ressalt === desti) continue;
      p.ressalt += (desti - p.ressalt) * k;
      if (Math.abs(desti - p.ressalt) < 0.004) p.ressalt = desti;
      const vidre = this.meshPortes.get(p.id)?.userData.vidre;
      if (vidre) vidre.emissiveIntensity = 0.1 + p.ressalt * 1.1;
    }
  }

  /**
   * Quan entres en una sala, el seu llum de sostre fa un batec. És l'única
   * manera de notar el canvi d'espai sense haver d'estar llegint res: el
   * color de la sala t'esclata al damunt un moment i torna a baixar.
   */
  canviDeSala(t) {
    const zona = zonaDe(this.camera.position.x, this.camera.position.z);
    const sala = zona && this.llumSala.has(zona.id) ? zona.id : null;
    if (sala !== this.sala) {
      this.sala = sala;
      // S'apunta QUAN va començar, no quant en porta.
      //
      // El batec s'acumulava amb el `dt` del fotograma, i `dt` va retallat a
      // 0,05 s perquè una pausa llarga no travessi cap paret. Per sota de
      // vint fotogrames per segon, doncs, el rellotge del batec anava més a
      // poc a poc que el rellotge de debò: mesurat aquí, 1,78 s de llum
      // encesa en comptes de 0,85. A una sala no se li ha de quedar el
      // flaix enganxat perquè l'ordinador vagi just; amb l'instant d'inici
      // el batec dura el que ha de durar passi el que passi amb els
      // fotogrames.
      this.pols = sala && !this.pocMoviment.matches ? { sala, inici: t } : null;
    }
    if (this.pols && t - this.pols.inici >= SEGONS_POLS) this.pols = null;
  }

  /**
   * Fusiona el mobiliari quiet (`userData.moble`): a l'escena hi ha uns
   * 160 mobles amb una malla per peça i un material propi cadascun. Es
   * junten per material (mateix aspecte) i per cel.la de 14 m, de manera
   * que el retall per volum continua descartant el que no es veu. Els
   * materials que parpellegen (pantalles) i els que es veuen a traves
   * (vidre) es deixen com son.
   */
  fusionaMobiliari() {
    if (this._fusionat) return;
    this._fusionat = true;
    const vius = new Set(this.monitors || []);
    const grups = new Map();
    const originals = [];
    for (const g of this.escena.children) {
      if (!g.userData?.moble) continue;
      g.updateWorldMatrix(true, true);
      g.traverse((o) => {
        if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material)) return;
        const m = o.material;
        if (vius.has(m) || m.transparent || o.userData.noFusiona) return;
        const geo = o.geometry;
        if (!geo.attributes.position || !geo.attributes.normal) return;
        const wp = _p.setFromMatrixPosition(o.matrixWorld);
        const clau = [
          m.type, m.color?.getHex(), m.emissive?.getHex(), m.map?.uuid, m.roughness, m.metalness,
          m.envMap?.uuid, m.envMapIntensity, m.side, m.emissiveIntensity, m.emissiveMap?.uuid, m.aoMap?.uuid, m.roughnessMap?.uuid, Math.floor(wp.x / 14), Math.floor(wp.z / 14),
        ].join('|');
        let e = grups.get(clau);
        if (!e) grups.set(clau, (e = { mat: m, geos: [] }));
        const c = geo.clone();
        if (!c.index) c.setIndex([...Array(c.attributes.position.count).keys()]);
        c.applyMatrix4(o.matrixWorld);
        for (const nom of Object.keys(c.attributes)) {
          if (nom !== 'position' && nom !== 'normal' && nom !== 'uv') c.deleteAttribute(nom);
        }
        if (!c.attributes.uv) c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2));
        e.geos.push(c);
        originals.push(o);
      });
    }
    let fusionades = 0;
    for (const { mat, geos } of grups.values()) {
      let geo;
      try {
        geo = geos.length > 1 ? mergeGeometries(geos) : geos[0];
      } catch {
        geo = null;
      }
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'mobiliari-fusionat';
      mesh.matrixAutoUpdate = false;
      this.escena.add(mesh);
      fusionades += geos.length;
    }
    for (const o of originals) o.parent?.remove(o);
    this.fusionades = fusionades;
    if (this.q?.ombres === 'reals') this.marcaOmbres();
  }

  /**
   * Una persona dins d'una sala tancada no es veu des de fora (ni al reves):
   * no cal dibuixar-la. Si alguna porta de la sala esta oberta, es dibuixa.
   */
  tapat = (x, z) => {
    const cam = this.camera.position;
    const zc = zonaDe(cam.x, cam.z);
    const zp = zonaDe(x, z);
    if (zp === zc) return false;
    for (const zona of [zp, zc]) {
      if (zona?.portes && !this.portes.some((p) => p.sala === zona.id && p.obertura > 0)) return true;
    }
    return false;
  };

  /** Dona els NLLUMS llums reals als virtuals mes propers a la camera. */
  assignaPiscina() {
    const c = this.camera.position;
    const cand = this.llums;
    const d2 = this._d2 || (this._d2 = new Float32Array(cand.length));
    for (let i = 0; i < cand.length; i++) {
      const p = cand[i].llum.position;
      d2[i] = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
    }
    const triats = [];
    for (let k = 0; k < this.piscina.length; k++) {
      let millor = -1;
      for (let i = 0; i < cand.length; i++) {
        if (triats.includes(i)) continue;
        if (millor < 0 || d2[i] < d2[millor]) millor = i;
      }
      if (millor < 0) break;
      triats.push(millor);
      const v = cand[millor].llum;
      const pl = this.piscina[k];
      pl.position.copy(v.position);
      pl.color.copy(v.color);
      pl.distance = v.distance;
      pl.intensity = d2[millor] > v.distance * v.distance ? 0 : v.intensity;
    }
  }

  /**
   * Vida d'ambient: els tubs del passadís vibren i de tant en tant fan la
   * fallada típica del fluorescent, i les pantalles refresquen. Tot amb
   * fases diferents i marges petits, perquè això és un hospital de nit.
   */
  ambient(t, quiet) {
    const pols = this.pols ? Math.sin((Math.PI * (t - this.pols.inici)) / SEGONS_POLS) ** 2 : 0;

    for (const l of this.llums) {
      let f = quiet ? 1 : 1 + Math.sin(t * 1.7 + l.fase) * 0.04;
      if (l.tub && !quiet) {
        const cicle = (t * 0.11 + l.fase) % 1;
        if (cicle < 0.025) f *= 0.4 + 0.6 * Math.abs(Math.sin(t * 43));
      }
      if (pols && l.sala === this.pols.sala) f += pols * 1.3;
      l.llum.intensity = l.base * f;
    }
    this.assignaPiscina();

    if (quiet) return;
    for (const m of this.monitors) {
      // Batec molt suau i, cada vuit segons llargs, el salt del refresc. Si
      // el salt fos més sovint deixaria de ser un monitor d'hospital.
      let f = 1 + Math.sin(t * 2.3 + m.fase) * 0.14;
      if ((t * 0.12 + m.fase) % 1 < 0.025) f *= 0.42;
      m.material.emissiveIntensity = m.base * f;
    }
  }
}

export { ALCADA_ULLS, AMPLE_PORTA };
