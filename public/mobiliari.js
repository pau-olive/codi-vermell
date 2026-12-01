/* ==========================================================================
   CODI VERMELL — mobiliari d'hospital
   --------------------------------------------------------------------------
   Les coses que no són ni l'edifici ni la gent: peus de sèrum, monitors de
   constants, carros de cures, cadires de rodes, papers damunt dels taulells,
   papereres, la fregona amb el seu senyal groc. No s'hi pot interactuar i no
   fan res; hi són perquè una sala d'hospital sense elles és un magatzem de
   llits.

   Per què un fitxer a part i no dins de `motor3d.js`: el motor genera
   l'edifici a partir de `mon.js` (parets, portes, llums) i això és una altra
   feina, amb el seu propi catàleg i les seves pròpies coordenades. Barrejat,
   el motor passava de mil línies i la meitat eren mides de rodes.

   Decisions que val la pena explicar:

   · Les geometries es demanen per mida a `capsa()` i `cil()`, que les
     guarden en un mapa. Aquí hi ha vora cent peces amb quinze mides
     diferents: amb una geometria per peça, la GPU acabaria amb centenars de
     buffers per dibuixar sempre la mateixa capsa.

   · Tot es construeix mirant cap a +Z i amb el peu a y=0, el mateix conveni
     que les persones i les portes. Així una sola dada (`gir`) col·loca
     qualsevol cosa, i el que es posa contra una paret s'hi posa igual a
     totes.

   · La línia de constants del monitor és una textura dibuixada un sol cop en
     un `<canvas>` i compartida per tots els monitors. Un rectangle verd no
     és un monitor; el que el fa hospital és el traçat.

   · Les posicions de `MOBLES` estan triades a mà contra les de `mon.js` (els
     objectes interactius i la gent) i les del mobiliari que reparteix el
     motor. No és decoració aleatòria: el peu de sèrum és al costat del llit
     que toca i el carro, al davant del zelador que l'empeny.
   ========================================================================== */

'use strict';

import * as THREE from './vendor/three.module.min.js';
import { preparaMobles, moble } from './mobiliari3d.js';

/**
 * Els mobles modelats amb Blender (`model/mobiliari.glb`), si arriben. Es
 * fa a l'arrel del mòdul pel mateix motiu que la gent a `personatges.js`:
 * quan algú pugui cridar `poblaMobiliari()` o `creaCadira()`, ja està
 * decidit per a tota la partida si van modelats o de capses. Mai no
 * llança i té temps màxim (vegeu `mobiliari3d.js`); fora del navegador
 * —les proves de Node llegeixen `MOBLES`— torna de seguida.
 */
await preparaMobles();

/* ------------------------------------------------- materials i geometries */

const materials = new Map();

/** Mateix criteri que la gent: una espurna d'emissiva per no caure a negre. */
function mat(color, emissiva = 0.14) {
  const clau = `${color}-${emissiva}`;
  let m = materials.get(clau);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: emissiva });
    materials.set(clau, m);
  }
  return m;
}

const capses = new Map();
function capsa(a, h, p) {
  const clau = `${a}|${h}|${p}`;
  let g = capses.get(clau);
  if (!g) capses.set(clau, (g = new THREE.BoxGeometry(a, h, p)));
  return g;
}

const cilindres = new Map();
function cil(dalt, baix, h, cares = 8) {
  const clau = `${dalt}|${baix}|${h}|${cares}`;
  let g = cilindres.get(clau);
  if (!g) cilindres.set(clau, (g = new THREE.CylinderGeometry(dalt, baix, h, cares)));
  return g;
}

const G = {
  rodeta: cil(0.045, 0.045, 0.035, 8),
  rodaGran: new THREE.TorusGeometry(0.27, 0.022, 4, 14),
  fullatge: new THREE.IcosahedronGeometry(0.26, 0),
  bossa: new THREE.SphereGeometry(0.22, 8, 6),
  batea: new THREE.CylinderGeometry(0.11, 0.09, 0.05, 10),
};

/* Colors repetits, amb nom: un 0x3a4542 escampat per vint llocs no es pot
   canviar sense repassar-ho tot. */
const ACER = 0x95a1a3;
const TUB = 0x6e7a7c;
const FOSC = 0x2f3739;
const PLASTIC = 0xcdd6d4;

function posa(pare, geo, material, x, y, z, gir) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (gir) m.rotation.set(gir[0] || 0, gir[1] || 0, gir[2] || 0);
  pare.add(m);
  return m;
}

/** Quatre rodetes a les cantonades d'una base: ho porta tot, en un hospital. */
function rodes(g, ax, az, y = 0.035) {
  for (const dx of [-ax, ax]) {
    for (const dz of [-az, az]) posa(g, G.rodeta, mat(0x23282a), dx, y, dz, [0, 0, Math.PI / 2]);
  }
}

/* --------------------------------------------------- línia de constants */

/**
 * El traçat d'ECG del monitor. Es dibuixa un sol cop en un canvas de 256×64
 * i el comparteixen tots els monitors de l'hospital: és una textura de 16 kB
 * i estalvia haver de moure cap línia per fotograma.
 *
 * El dibuix no és un electrocardiograma de debò, és el que la gent
 * reconeix com a tal: línia plana, espiga, línia plana. La segona fila,
 * més fosca, fa de traça de respiració.
 */
let texConstants = null;
function constants() {
  if (texConstants) return texConstants;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#071014';
  x.fillRect(0, 0, 256, 64);
  const traça = (y, alt, color, salt) => {
    x.strokeStyle = color;
    x.lineWidth = 2;
    x.beginPath();
    for (let i = 0; i < 2; i++) {
      const o = i * 128;
      x.moveTo(o, y);
      x.lineTo(o + 44, y);
      x.lineTo(o + 50, y + alt * 0.25);
      x.lineTo(o + 56, y - alt);
      x.lineTo(o + 62, y + alt * salt);
      x.lineTo(o + 70, y);
      x.lineTo(o + 128, y);
    }
    x.stroke();
  };
  traça(22, 16, '#5df2a0', 0.5);
  traça(50, 7, '#4fb6e8', 0.2);
  texConstants = new THREE.CanvasTexture(c);
  return texConstants;
}

/** Pantalles que respiren: les recull el motor i les fa parpellejar. */
const pantalles = [];
function pantalla(pare, ample, alt, x, y, z, ambTraç) {
  const m = ambTraç
    ? new THREE.MeshLambertMaterial({
      map: constants(),
      emissive: 0xffffff,
      emissiveMap: constants(),
      emissiveIntensity: 0.85,
    })
    : new THREE.MeshLambertMaterial({ color: 0x1d6b7a, emissive: 0x2ea8c0, emissiveIntensity: 0.6 });
  const p = posa(pare, capsa(ample, alt, 0.012), m, x, y, z);
  // Fase repartida per la posició: si totes parpellegessin alhora, l'hospital
  // sencer faria un batec i es veuria el truc.
  pantalles.push({ material: m, base: m.emissiveIntensity, fase: (x * 3.7 + z * 1.3) % 10 });
  return p;
}

/* ------------------------------------------------------------- les peces */

/** Peu de sèrum: base amb rodes, pal, bossa i la via que baixa al llit. */
function serum(g) {
  posa(g, capsa(0.46, 0.04, 0.06), mat(TUB), 0, 0.07, 0);
  posa(g, capsa(0.06, 0.04, 0.46), mat(TUB), 0, 0.07, 0);
  rodes(g, 0.2, 0.2);
  posa(g, cil(0.016, 0.02, 1.86, 6), mat(ACER), 0, 1.02, 0);
  posa(g, capsa(0.22, 0.02, 0.02), mat(ACER), 0, 1.93, 0);
  // La bossa, groguenca i una mica encesa: és l'única cosa que es veu d'un
  // peu de sèrum des de l'altra punta d'una sala fosca.
  posa(g, capsa(0.14, 0.24, 0.05), mat(0xe8e2a8, 0.4), 0.11, 1.78, 0);
  posa(g, capsa(0.012, 0.6, 0.012), mat(0xdfe6e4, 0.2), 0.11, 1.35, 0.01);
}

/** Monitor de constants amb peu rodant. */
function monitor(g) {
  posa(g, cil(0.19, 0.22, 0.05, 10), mat(TUB), 0, 0.07, 0);
  rodes(g, 0.15, 0.15);
  posa(g, cil(0.025, 0.03, 1.1, 6), mat(ACER), 0, 0.65, 0);
  posa(g, capsa(0.46, 0.36, 0.16), mat(FOSC), 0, 1.38, 0);
  pantalla(g, 0.38, 0.26, 0, 1.4, 0.085, true);
  // Tres pilots sota la pantalla: el que fa que es llegeixi com un aparell
  // mèdic i no com una tauleta damunt d'un pal.
  posa(g, capsa(0.025, 0.025, 0.01), mat(0x5df2a0, 0.9), -0.15, 1.2, 0.085);
  posa(g, capsa(0.025, 0.025, 0.01), mat(0xffd23f, 0.9), -0.1, 1.2, 0.085);
  posa(g, capsa(0.025, 0.025, 0.01), mat(0xff4d5e, 0.9), -0.05, 1.2, 0.085);
  // El cable del pacient, que cau per un costat.
  posa(g, capsa(0.012, 0.5, 0.012), mat(0x1b2224, 0.05), 0.2, 1.0, 0.06, [0, 0, -0.25]);
}

/** Carro de cures: dues safates, gavetes i el que hi ha a sobre. */
function carro(g) {
  const cos = mat(0x8e9a98);
  posa(g, capsa(0.72, 0.03, 0.48), cos, 0, 0.88, 0);
  posa(g, capsa(0.72, 0.03, 0.48), cos, 0, 0.56, 0);
  posa(g, capsa(0.66, 0.24, 0.42), mat(0x5c6a68), 0, 0.72, 0);
  for (const dx of [-0.33, 0.33]) {
    for (const dz of [-0.21, 0.21]) posa(g, capsa(0.04, 0.82, 0.04), mat(ACER), dx, 0.47, dz);
  }
  rodes(g, 0.3, 0.19);
  posa(g, capsa(0.03, 0.2, 0.03), mat(ACER), -0.37, 1.0, 0);
  posa(g, capsa(0.03, 0.03, 0.42), mat(ACER), -0.37, 1.1, 0);
  // El que hi ha a sobre: gases, dos flascons i una batea.
  posa(g, capsa(0.16, 0.1, 0.12), mat(0xe9eeea), -0.2, 0.95, -0.06);
  posa(g, cil(0.035, 0.035, 0.13, 8), mat(0xb8d6c8, 0.3), 0.06, 0.96, -0.08);
  posa(g, cil(0.03, 0.03, 0.1, 8), mat(0xd8c0a0, 0.3), 0.15, 0.95, -0.05);
  posa(g, G.batea, mat(PLASTIC), 0.2, 0.92, 0.12);
}

/** Cadira de rodes. Les rodes grans són el que la fa reconeixible. */
function cadiraRodes(g) {
  const tela = mat(0x33403e);
  const marc = mat(0x4a5658);
  posa(g, capsa(0.44, 0.05, 0.42), tela, 0, 0.5, 0);
  posa(g, capsa(0.44, 0.48, 0.05), tela, 0, 0.74, -0.21, [-0.1, 0, 0]);
  for (const dx of [-0.26, 0.26]) {
    posa(g, G.rodaGran, mat(0x1e2426), dx, 0.29, -0.02, [0, Math.PI / 2, 0]);
    posa(g, cil(0.03, 0.03, 0.04, 8), marc, dx, 0.29, -0.02, [0, 0, Math.PI / 2]);
    posa(g, capsa(0.04, 0.04, 0.34), marc, dx * 0.85, 0.66, 0.02);
    posa(g, capsa(0.035, 0.5, 0.035), marc, dx * 0.85, 0.95, -0.26, [-0.2, 0, 0]);
    posa(g, G.rodeta, mat(0x23282a), dx * 0.7, 0.06, 0.38, [0, 0, Math.PI / 2]);
    posa(g, capsa(0.12, 0.03, 0.2), marc, dx * 0.6, 0.16, 0.34);
  }
  posa(g, capsa(0.46, 0.04, 0.04), marc, 0, 0.3, 0.36);
}

/** Tamboret de quiròfan: rodó, baix i amb rodes. */
function tamboret(g) {
  posa(g, cil(0.19, 0.19, 0.07, 12), mat(0x3b4a48), 0, 0.56, 0);
  posa(g, cil(0.03, 0.04, 0.5, 6), mat(ACER), 0, 0.3, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    posa(g, capsa(0.04, 0.03, 0.22), mat(TUB), Math.sin(a) * 0.11, 0.08, Math.cos(a) * 0.11, [0, a, 0]);
    posa(g, G.rodeta, mat(0x23282a), Math.sin(a) * 0.2, 0.04, Math.cos(a) * 0.2, [0, 0, Math.PI / 2]);
  }
}

/** Tauleta de nit, amb el got d'aigua a sobre. */
function tauleta(g) {
  posa(g, capsa(0.44, 0.6, 0.44), mat(0x7b8683), 0, 0.42, 0);
  posa(g, capsa(0.4, 0.03, 0.02), mat(0x56625e), 0, 0.56, 0.22);
  posa(g, capsa(0.4, 0.03, 0.02), mat(0x56625e), 0, 0.36, 0.22);
  posa(g, capsa(0.46, 0.04, 0.46), mat(PLASTIC), 0, 0.74, 0);
  posa(g, cil(0.035, 0.03, 0.1, 8), mat(0xdbe6e8, 0.3), 0.1, 0.81, 0.05);
}

/**
 * Cadira de sala d'espera. Viu aquí i no a `personatges.js` perquè és un
 * moble: la fan servir tant les cadires buides de la fila com la gent que hi
 * seu, i duplicar-la voldria dir que un dia deixarien de ser la mateixa.
 */
export function creaCadira() {
  const g = new THREE.Group();
  const model = moble('m_cadira');
  if (model) {
    g.add(model);
    return g;
  }
  const tela = mat(0x3a4440);
  const tub = mat(0x2b3330);
  posa(g, capsa(0.46, 0.07, 0.44), tela, 0, 0.425, 0);
  posa(g, capsa(0.46, 0.46, 0.07), tela, 0, 0.69, -0.22, [-0.12, 0, 0]);
  for (const dx of [-0.19, 0.19]) {
    for (const dz of [-0.18, 0.18]) posa(g, capsa(0.045, 0.39, 0.045), tub, dx, 0.195, dz);
    posa(g, capsa(0.05, 0.05, 0.42), tub, dx * 1.3, 0.64, 0.02);
    posa(g, capsa(0.045, 0.2, 0.045), tub, dx * 1.3, 0.54, 0.2);
  }
  return g;
}

/** Paperera de pedal, amb la bossa que sobresurt. */
function paperera(g) {
  posa(g, cil(0.17, 0.15, 0.5, 10), mat(0x53605e), 0, 0.25, 0);
  posa(g, cil(0.18, 0.18, 0.03, 10), mat(0x6c7a78), 0, 0.51, 0);
  posa(g, capsa(0.14, 0.02, 0.06), mat(ACER), 0, 0.04, 0.15);
  posa(g, G.bossa, mat(0x2b3235), 0, 0.56, 0).scale.set(0.8, 0.3, 0.8);
}

/** Contenidor de punxants: groc, i es veu des de l'altra punta de la sala. */
function punxants(g) {
  posa(g, capsa(0.26, 0.34, 0.26), mat(0xd9b23a, 0.3), 0, 0.17, 0);
  posa(g, capsa(0.28, 0.06, 0.28), mat(0xf0e0a0, 0.3), 0, 0.37, 0);
  posa(g, capsa(0.1, 0.01, 0.1), mat(0x3a3222), 0, 0.4, 0);
}

/** Cubell de fregar amb escorredor i el pal recolzat. */
function fregona(g) {
  posa(g, capsa(0.42, 0.3, 0.32), mat(0xd8a93a, 0.25), 0, 0.17, 0);
  posa(g, capsa(0.2, 0.26, 0.26), mat(0xb8902e, 0.25), 0, 0.42, 0.04);
  rodes(g, 0.16, 0.12, 0.03);
  posa(g, cil(0.018, 0.018, 1.4, 6), mat(0x9a7f5a, 0.2), 0.12, 0.95, -0.1, [0.22, 0, -0.1]);
  posa(g, capsa(0.16, 0.12, 0.1), mat(0xbfc6bd, 0.2), 0.2, 0.26, -0.27);
}

/** Senyal de terra moll: el triangle groc que tothom coneix. */
function senyalTerra(g) {
  const groc = mat(0xe0b63c, 0.3);
  posa(g, capsa(0.34, 0.58, 0.02), groc, 0, 0.3, 0.07, [0.22, 0, 0]);
  posa(g, capsa(0.34, 0.58, 0.02), groc, 0, 0.3, -0.07, [-0.22, 0, 0]);
  posa(g, capsa(0.16, 0.22, 0.01), mat(0x2a2a1e), 0, 0.34, 0.14, [0.22, 0, 0]);
}

/** Dispensador de gel de parets. Va enganxat a la paret, no a terra. */
function dispensador(g) {
  posa(g, capsa(0.13, 0.26, 0.1), mat(0xe3e9e6), 0, 1.42, 0);
  posa(g, capsa(0.09, 0.05, 0.05), mat(0x9fb0ae), 0, 1.27, 0.05);
  posa(g, capsa(0.1, 0.12, 0.004), mat(0x3ddc97, 0.5), 0, 1.5, 0.052);
}

/** Extintor amb el seu cartell, a paret. */
function extintor(g) {
  posa(g, cil(0.08, 0.08, 0.5, 10), mat(0xb8392f, 0.25), 0, 0.85, 0);
  posa(g, cil(0.02, 0.02, 0.1, 6), mat(0x4a4a4a), 0, 1.14, 0);
  posa(g, capsa(0.05, 0.03, 0.14), mat(0x2a2a2a), 0, 1.12, 0.07);
  posa(g, capsa(0.22, 0.3, 0.01), mat(0xb8392f, 0.35), 0, 1.6, 0.01);
}

/** Màquina de vending: la llum de la sala d'espera a les tres de la nit. */
function maquina(g) {
  posa(g, capsa(0.82, 1.85, 0.68), mat(0x39434a), 0, 0.93, 0);
  pantalla(g, 0.62, 1.1, 0, 1.2, 0.35, false);
  posa(g, capsa(0.2, 0.5, 0.04), mat(0x20272b), 0.28, 1.2, 0.35);
  posa(g, capsa(0.5, 0.18, 0.06), mat(0x151a1d), 0, 0.42, 0.35);
  posa(g, capsa(0.82, 0.06, 0.7), mat(0x20272b), 0, 1.88, 0);
}

/** Planta d'entrada: l'únic verd de tot l'hospital. */
function planta(g) {
  posa(g, cil(0.22, 0.17, 0.42, 10), mat(0x6b5a4a), 0, 0.21, 0);
  posa(g, cil(0.23, 0.23, 0.04, 10), mat(0x3a3028), 0, 0.42, 0);
  const verd = mat(0x3e6b4a, 0.2);
  posa(g, G.fullatge, verd, 0, 0.68, 0);
  posa(g, G.fullatge, verd, 0.14, 0.92, 0.06).scale.setScalar(0.7);
  posa(g, G.fullatge, verd, -0.12, 0.88, -0.05).scale.setScalar(0.6);
}

/** Caixes de material apilades. */
function caixes(g) {
  const cartro = mat(0x9a8363, 0.18);
  const cinta = mat(0xc8b48c, 0.18);
  posa(g, capsa(0.6, 0.4, 0.5), cartro, 0, 0.2, 0);
  posa(g, capsa(0.6, 0.02, 0.1), cinta, 0, 0.41, 0);
  posa(g, capsa(0.5, 0.36, 0.44), cartro, 0.05, 0.6, 0.03, [0, 0.3, 0]);
  posa(g, capsa(0.44, 0.3, 0.4), cartro, -0.04, 0.93, -0.02, [0, -0.18, 0]);
}

/** Bombona d'oxigen portàtil amb el seu carretó. */
function oxigen(g) {
  posa(g, cil(0.085, 0.085, 0.56, 10), mat(0x3f7a5c, 0.2), 0, 0.42, 0);
  posa(g, cil(0.055, 0.075, 0.1, 10), mat(0xdfe6e4, 0.2), 0, 0.74, 0);
  posa(g, capsa(0.07, 0.07, 0.07), mat(ACER), 0, 0.82, 0);
  posa(g, capsa(0.012, 0.42, 0.012), mat(0xdfe6e4, 0.2), 0.05, 0.6, 0.05, [0, 0, 0.2]);
  posa(g, capsa(0.26, 0.03, 0.22), mat(0x4a5658), 0, 0.13, 0);
  posa(g, capsa(0.03, 0.9, 0.03), mat(0x4a5658), -0.14, 0.5, -0.1);
  posa(g, G.rodeta, mat(0x23282a), -0.11, 0.045, -0.1, [0, 0, Math.PI / 2]);
  posa(g, G.rodeta, mat(0x23282a), 0.11, 0.045, -0.1, [0, 0, Math.PI / 2]);
}

/**
 * Papers damunt d'un taulell: una pila de fulls, una carpeta oberta, un
 * bolígraf i un got. Es posa a l'alçada del taulell (1,12 m), que és la que
 * fan servir totes les formes `taulell` del motor.
 */
function papers(g) {
  const full = mat(0xe9eeea);
  posa(g, capsa(0.22, 0.03, 0.3), full, -0.2, 1.14, 0, [0, 0.12, 0]);
  posa(g, capsa(0.22, 0.015, 0.3), full, -0.16, 1.17, 0.04, [0, -0.2, 0]);
  posa(g, capsa(0.46, 0.012, 0.32), mat(0x6a5a44, 0.1), 0.18, 1.13, 0.02, [0, -0.08, 0]);
  posa(g, capsa(0.2, 0.006, 0.28), full, 0.29, 1.14, 0.02, [0, -0.08, 0]);
  posa(g, cil(0.005, 0.005, 0.13, 5), mat(0x22282a, 0.05), 0.22, 1.14, -0.12, [0, 0, Math.PI / 2]);
  posa(g, cil(0.036, 0.032, 0.09, 9), mat(0xe3e9e6), 0.46, 1.17, -0.14);
}

/** Cortina de box, penjada del seu rail. */
function cortina(g) {
  posa(g, capsa(2.3, 0.04, 0.04), mat(ACER), 0, 2.25, 0);
  // Tres fulls lleugerament girats: una tela plana és un envà, i tres plecs
  // ja fan cortina sense gastar-hi geometria.
  const tela = mat(0x7f9aa8, 0.2);
  posa(g, capsa(0.8, 1.9, 0.03), tela, -0.72, 1.28, 0.02, [0, 0.12, 0]);
  posa(g, capsa(0.8, 1.9, 0.03), tela, 0, 1.28, -0.02);
  posa(g, capsa(0.8, 1.9, 0.03), tela, 0.72, 1.28, 0.02, [0, -0.12, 0]);
}

/** Llitera buida de passadís, amb el llençol plegat. */
function llitera(g) {
  posa(g, capsa(0.76, 0.14, 1.9), mat(0xdfe6e4), 0, 0.78, 0);
  posa(g, capsa(0.8, 0.2, 1.94), mat(0x5c6b67), 0, 0.66, 0);
  posa(g, capsa(0.7, 0.1, 0.5), mat(0xc2cfcb), 0, 0.9, -0.6);
  for (const dx of [-0.3, 0.3]) {
    for (const dz of [-0.82, 0.82]) {
      posa(g, capsa(0.06, 0.5, 0.06), mat(TUB), dx, 0.31, dz);
      posa(g, G.rodeta, mat(0x23282a), dx, 0.045, dz, [0, 0, Math.PI / 2]);
    }
    posa(g, capsa(0.03, 0.24, 0.8), mat(ACER), dx * 1.35, 0.95, 0.1);
  }
}

/**
 * Taulell de treball, 1,6 × 0,6 m i 1,08 d'alçada: la mateixa alçada que
 * fan servir els papers i la postura `taulell` de la gent. Abans aquests
 * dos s'hi recolzaven sobre el taulell interactiu del joc vell, que a la
 * nit ja no hi és: els papers suraven a l'aire i la infermera es recolzava
 * en el no-res.
 */
function taulell(g) {
  posa(g, capsa(1.6, 1.02, 0.56), mat(0x37433e, 0.1), 0, 0.51, -0.02);
  posa(g, capsa(1.7, 0.06, 0.66), mat(0xb6c0c2), 0, 1.05, 0);
}

/** Taula de reunions de la sala de coordinació, per a les quatre cadires. */
function taula(g) {
  posa(g, capsa(1.9, 0.06, 1.2), mat(0x6a5a44, 0.1), 0, 0.74, 0);
  for (const dx of [-0.85, 0.85]) {
    for (const dz of [-0.5, 0.5]) posa(g, capsa(0.06, 0.72, 0.06), mat(TUB), dx, 0.36, dz);
  }
}

const PECES = {
  serum, monitor, carro, cadiraRodes, tamboret, tauleta, paperera, punxants,
  fregona, senyalTerra, dispensador, extintor, maquina, planta, caixes,
  oxigen, papers, cortina, llitera, taulell, taula,
  cadira: (g) => g.add(creaCadira()),
};

/* ------------------------------------------------------------ col·locació */

/**
 * On va cada cosa. `gir` segueix el conveni de tot el projecte (0 = de cara
 * al nord) i per omissió és 0. Les peces de paret (dispensador, extintor)
 * van a la cara interior de la paret, amb el gir mirant cap a dins la sala.
 */
export const MOBLES = [
  /* ============================== UCI */
  { t: 'serum', x: -26.2, z: -30.3 },
  { t: 'monitor', x: -27.8, z: -30.3, gir: Math.PI },
  { t: 'tauleta', x: -25.9, z: -28.6 },
  { t: 'serum', x: -21.7, z: -30.3 },
  { t: 'monitor', x: -23.3, z: -30.3, gir: Math.PI },
  { t: 'serum', x: -17.7, z: -30.3 },
  { t: 'tauleta', x: -17.4, z: -28.6 },
  { t: 'serum', x: -25.2, z: -26.9 },
  { t: 'monitor', x: -22.8, z: -26.9, gir: Math.PI },
  { t: 'carro', x: -17, z: -21.5, gir: Math.PI / 2 },
  { t: 'cadira', x: -31.3, z: -27.4, gir: Math.PI / 2 },
  { t: 'paperera', x: -32.8, z: -30.6 },
  { t: 'punxants', x: -31.8, z: -30.6 },
  { t: 'dispensador', x: -19.4, z: -20.8 },
  { t: 'llitera', x: -12.6, z: -30.4, gir: Math.PI / 2 },

  /* ============================== URGÈNCIES */
  // Els dos boxes amb pacient d'ambient (mon.js: −17,5 i −31,2), fora del
  // pas de la porta nord i del voltant dels llits de la nit.
  { t: 'serum', x: -16.7, z: -14.2 },
  { t: 'monitor', x: -18.4, z: -14.2, gir: Math.PI },
  { t: 'cortina', x: -15.2, z: -13.4, gir: Math.PI / 2 },
  { t: 'serum', x: -29.9, z: -14.4 },
  { t: 'monitor', x: -32.9, z: -14.2, gir: Math.PI },
  { t: 'serum', x: -27.1, z: -13.9 },
  { t: 'serum', x: -27.1, z: -6.9 },
  { t: 'monitor', x: -29, z: -6.9, gir: Math.PI },
  { t: 'carro', x: -25.6, z: -13.6 },
  { t: 'cadiraRodes', x: -6.2, z: -12.4, gir: -Math.PI / 2 },
  { t: 'fregona', x: -25.6, z: -4.2, gir: 0.6 },
  { t: 'senyalTerra', x: -26.6, z: -4.8 },
  { t: 'paperera', x: -15.4, z: -4.3 },
  { t: 'punxants', x: -16.4, z: -4.3 },
  { t: 'dispensador', x: -19.6, z: -15.2, gir: Math.PI },
  { t: 'extintor', x: -33.76, z: -4.5, gir: -Math.PI / 2 },

  /* ============================== BLOC QUIRÚRGIC */
  { t: 'carro', x: 12.3, z: -26.4, gir: -Math.PI / 2 },
  { t: 'monitor', x: 15.9, z: -27.4, gir: Math.PI / 2 },
  { t: 'carro', x: 17, z: -28.5, gir: Math.PI },
  { t: 'serum', x: 12.6, z: -24.4 },
  { t: 'punxants', x: 10.6, z: -21.2 },
  // L'entorn del Dr. Prats: el tamboret on no s'ha assegut i el carro que
  // ha deixat a mig fer. Hi és perquè, quan t'hi acostes, s'entengui que fa
  // estona que és allà.
  { t: 'tamboret', x: 24.4, z: -21.4 },
  { t: 'carro', x: 27.8, z: -21.2, gir: -Math.PI / 2 },
  { t: 'dispensador', x: 25.4, z: -20.8 },
  { t: 'paperera', x: 29.2, z: -29.6 },
  { t: 'caixes', x: 4.6, z: -22.4, gir: 0.4 },

  /* ============================== MAGATZEM I FARMÀCIA */
  // Just al davant del zelador que l'empeny (mon.js: zelador a 16,−5 mirant
  // a llevant). Si es mou un, s'ha de moure l'altre.
  { t: 'carro', x: 17.1, z: -5, gir: -Math.PI / 2 },
  { t: 'caixes', x: 10.8, z: -12.8 },
  { t: 'caixes', x: 32.6, z: -3.9, gir: -0.3 },
  { t: 'caixes', x: 31, z: -12.2, gir: 0.5 },
  { t: 'llitera', x: 10.5, z: -3.4, gir: Math.PI / 2 },
  { t: 'paperera', x: 12, z: -3.3 },
  { t: 'extintor', x: 18.6, z: -15.16, gir: Math.PI },

  /* ============================== SALA DE COORDINACIÓ */
  // La taula de reunions, entre els quatre llits de la nit i no a sobre
  // de cap: abans les cadires eren al peu del llit de (−21, 12).
  { t: 'taula', x: -17, z: 9 },
  { t: 'cadira', x: -17.6, z: 10.4, gir: Math.PI },
  { t: 'cadira', x: -16.4, z: 10.4, gir: Math.PI },
  { t: 'cadira', x: -17.6, z: 7.6 },
  { t: 'cadira', x: -16.4, z: 7.6 },
  { t: 'paperera', x: -32.6, z: 14.4 },
  { t: 'planta', x: -32.6, z: 4.2 },
  { t: 'extintor', x: -19.4, z: 2.84, gir: Math.PI },

  /* ============================== CONTROL D'INFERMERIA */
  { t: 'taulell', x: 8.4, z: 13.5, gir: Math.PI },
  { t: 'papers', x: 8.4, z: 13.5, gir: Math.PI },
  { t: 'carro', x: 11, z: 11.4, gir: Math.PI },
  // Abans era a la porta, just on neix infermeria: el primer que veia el
  // jugador era el respatller d'una cadira de rodes a un pam.
  { t: 'cadiraRodes', x: 5, z: 14.3, gir: Math.PI / 2 },
  // Sala de descans: la taula on fa el cafè la infermera amb qui es parla.
  // Lluny del llit de (24, 6), i la màquina fora de davant de la finestra:
  // era un bloc fosc d'1,9 m tapant l'única finestra de la sala.
  { t: 'tauleta', x: 28.4, z: 4, gir: -Math.PI / 2 },
  { t: 'maquina', x: 33.4, z: 4.4, gir: -Math.PI / 2 },
  { t: 'cadira', x: 27.2, z: 4, gir: -Math.PI / 2 },
  { t: 'paperera', x: 33, z: 10.4 },
  { t: 'fregona', x: 32.4, z: 12.4, gir: -0.4 },
  { t: 'senyalTerra', x: 32.6, z: 14.2 },
  { t: 'dispensador', x: 26.2, z: 2.8, gir: Math.PI },

  /* ============================== ENTRADA I SALA D'ESPERA */
  // Les bombones de les dues àvies, cadascuna al costat de la seva cadira.
  { t: 'oxigen', x: -10.3, z: 28.8, gir: Math.PI / 2 },
  { t: 'oxigen', x: -10.3, z: 31.3, gir: Math.PI / 2 },
  // La fila de cadires continua més enllà de la gent asseguda: una sala
  // d'espera amb exactament tantes cadires com persones no és una sala
  // d'espera.
  { t: 'cadira', x: -2.2, z: 28.8 },
  { t: 'cadira', x: -2.2, z: 31.3 },
  { t: 'cadira', x: 3.5, z: 28.8 },
  { t: 'cadira', x: 1, z: 28.8 },
  { t: 'cadira', x: 6, z: 31.3 },
  { t: 'cadira', x: 8.5, z: 31.3 },
  { t: 'taulell', x: -27, z: 30.6, gir: -Math.PI / 2 },
  { t: 'papers', x: -27, z: 30.6, gir: -Math.PI / 2 },
  { t: 'paperera', x: -2.6, z: 27.3 },
  { t: 'planta', x: -18.4, z: 22.4 },
  { t: 'planta', x: 18.4, z: 22.4 },
  { t: 'maquina', x: 16.4, z: 33.4, gir: Math.PI },
  { t: 'cadiraRodes', x: -20.6, z: 32.6, gir: Math.PI },
  { t: 'cadiraRodes', x: -22, z: 32.6, gir: Math.PI },
  { t: 'fregona', x: 20.4, z: 30.4, gir: 0.8 },
  { t: 'senyalTerra', x: 19.2, z: 29.4 },
  { t: 'caixes', x: 23.4, z: 32.8, gir: 0.2 },
  { t: 'extintor', x: 17.6, z: 20.84, gir: Math.PI },
  { t: 'dispensador', x: 3.2, z: 20.8, gir: Math.PI },

  /* ============================== PASSADISSOS */
  // Contra la paret, mai al mig: pel passadís hi passa gent que camina i el
  // jugador corrent.
  { t: 'llitera', x: -28, z: -19.9, gir: Math.PI / 2 },
  { t: 'paperera', x: -3.6, z: -16 },
  { t: 'serum', x: 11.4, z: -16 },
  { t: 'fregona', x: 26, z: -19.9, gir: 0.3 },
  { t: 'senyalTerra', x: 24.6, z: -19.8 },
  { t: 'llitera', x: 14, z: 1.9, gir: Math.PI / 2 },
  { t: 'paperera', x: -6.2, z: -2 },
  { t: 'cadiraRodes', x: -28, z: 1.9, gir: Math.PI },
  { t: 'paperera', x: 8.4, z: 19.9 },
  { t: 'llitera', x: -16, z: 19.9, gir: Math.PI / 2 },
];

/**
 * Posa tot el mobiliari a l'escena i torna les pantalles que ha creat,
 * perquè el motor les faci parpellejar amb les que ja té. No en torna cap
 * altra referència: res d'això es mou ni s'anima.
 */
import { posaMobleV5 } from './models-v5.js';

export function poblaMobiliari(escena) {
  pantalles.length = 0;
  for (const m of MOBLES) {
    const g = new THREE.Group();
    const model = m.t === 'cadira' ? null : moble(`m_${m.t}`);
    if (model) {
      g.add(model);
      // Les pantalles no són al model: el monitor i la màquina en deixen el
      // forat i aquí s'hi posa la de sempre, que és la que parpelleja (el
      // traçat de constants, la llum de la màquina a les tres de la nit).
      if (m.t === 'monitor') pantalla(g, 0.38, 0.26, 0, 1.4, 0.085, true);
      if (m.t === 'maquina') pantalla(g, 0.62, 1.1, 0, 1.2, 0.35, false);
    } else {
      PECES[m.t](g);
    }
    g.position.set(m.x, 0, m.z);
    // Mateix conveni que la gent: la peça es construeix mirant cap a +Z (el
    // sud), i el gir de les dades diu cap on mira amb el nord a zero.
    g.rotation.y = (m.gir || 0) + Math.PI;
    // Fa nosa: el motor en mesura la capsa i el jugador hi xoca (vegeu
    // `mesuraCossos()` a `motor3d.js`). Els papers i el que penja de la
    // paret ja se'ls salta ell sol per l'alçada.
    g.userData.cos = true;
    g.userData.moble = m.t;
    escena.add(g);
    // Model realista (v5), de càrrega diferida; el d'abans es queda si no arriba.
    posaMobleV5(g, m.t);
  }
  return pantalles.slice();
}
