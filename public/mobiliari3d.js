/* ==========================================================================
   CODI VERMELL — el mobiliari modelat
   --------------------------------------------------------------------------
   Germà de `persones3d.js` i `hospital3d.js`: canvia les CAPSES amb què el
   joc dibuixava els mobles per les peces de `model/mobiliari.glb`, que
   surten de `eines-3d/mobiliari.py` (Blender, materials PBR i oclusió
   cuita amb Cycles a la gràfica).

   Què hi ha al model (vegeu la capçalera de `mobiliari.py`):

     · `m_<peça>`  — els mobles de `mobiliari.js` (sèrum, monitor, carro...)
     · `o_<forma>` — els objectes de `cosObjecte()` de `motor3d.js`
     · `l_*`       — el pal del cartell dels llits de la nit

   LES MATEIXES TRES REGLES QUE A LA GENT
   --------------------------------------

   1. LA PEÇA OCUPA EL LLOC DE LES CAPSES. Mateix origen, mateixa
      orientació i, sobretot, la mateixa petjada a terra: el motor mesura
      cada moble per saber on xoca el jugador (`mesuraCos()`), i un moble
      més gros tancaria passos que ara són lliures.

   2. SI EL MODEL NO HI ÉS, NO PASSA RES. `moble()` torna `null` i qui la
      crida fa les capses de sempre. Aquest mòdul no pot petar: tot va dins
      d'un `try`, té temps màxim, i fora del navegador (les proves de Node
      importen `mobiliari.js` per llegir `MOBLES`) ni tan sols ho prova.

   3. CAP DEPENDÈNCIA NOVA. El `GLTFLoader` local de sempre.

   PER QUÈ S'ESPERA A L'ARREL DEL MÒDUL
   ------------------------------------
   El mateix motiu que a `persones3d.js`: `poblaMobiliari()`,
   `creaCadira()` i `cosObjecte()` són síncrones i les crida molta gent.
   `mobiliari.js` fa `await preparaMobles()` a dalt de tot, i quan algú pot
   demanar un moble la decisió (model o capses) ja està presa per a tota la
   partida: no hi pot haver mitja sala de capses i mitja modelada.
   ========================================================================== */

'use strict';

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const RUTA = 'model/mobiliari.glb';

/** Temps màxim que s'espera el model abans de jugar amb les capses. */
const ESPERA = 8000;

/** Estat visible des de fora, per a les proves (`window.__mobles`). */
export const estat = {
  carregat: false,
  error: null,
  ms: 0,
  peces: 0, // quantes peces porta el model
};

/** nom de peça → plantilla (un `Object3D` que es clona, geometria compartida). */
const PECES = new Map();

/**
 * Espurna d'emissiu, la mateixa idea que `mat()` de `mobiliari.js`: amb la
 * llum de nit, un moble fosc girat cap on no hi ha cap tub cau a negre pla
 * i es llegeix com un forat. No il·lumina res, només impedeix el negre.
 */
const ESPURNA = 0.12;

/**
 * Sense mapa d'entorn, un material metàl·lic de debò no té res a reflectir i
 * es pinta NEGRE: l'acer de Blender (metall 0,75) sortia com a ferro
 * colat. Si l'escena no porta entorn, el metall es retalla a aquest sostre;
 * la rugositat i el color continuen sent els del model.
 */
const METALL_SENSE_ENTORN = 0.35;

/** Els materials que pinta el joc: el color de la sala de cada objecte. */
const ACCENTS = new Set(['accent', 'accentllum']);

/**
 * El nom tal com arriba: `GLTFLoader` treu punts i altres caràcters dels
 * noms de node (`sanitizeNodeName`). Les peces es diuen amb guió baix a
 * posta, però es normalitza igualment, igual que a `persones3d.js`.
 */
const clau = (nom) => String(nom || '').replace(/[^a-z0-9_]/gi, '').toLowerCase();

/** Prepara un material del model per al joc (una vegada per material). */
function adapta(m) {
  if (!m || m.userData.adaptat) return m;
  m.userData.adaptat = true;
  // L'oclusió cuita viu al color de vèrtex: Three la multiplica pel color.
  m.vertexColors = true;
  m.metalness = Math.min(m.metalness ?? 0, METALL_SENSE_ENTORN);
  const encès = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01;
  if (!encès) {
    m.emissive = m.color.clone();
    m.emissiveIntensity = ESPURNA;
    // Perquè ningú la confongui amb una pantalla encesa (vegeu `omple()`).
    m.userData.espurna = true;
  }
  m.needsUpdate = true;
  return m;
}

function baixa() {
  return new Promise((resol) => {
    let fet = false;
    let rellotge = null;
    const acaba = (valor) => {
      if (fet) return;
      fet = true;
      if (rellotge) clearTimeout(rellotge);
      resol(valor);
    };
    rellotge = setTimeout(() => {
      estat.error = `no ha arribat en ${ESPERA} ms`;
      acaba(false);
    }, ESPERA);
    try {
      new GLTFLoader().load(
        RUTA,
        (gltf) => {
          for (const node of gltf.scene.children) {
            node.traverse((o) => {
              if (!o.isMesh) return;
              o.material = adapta(o.material);
              // Els mobles no es mouen: la matriu es calcula quan es col·loca.
              o.matrixAutoUpdate = true;
            });
            PECES.set(clau(node.name), node);
          }
          acaba(true);
        },
        undefined,
        (e) => {
          estat.error = String(e?.message || e);
          acaba(false);
        },
      );
    } catch (e) {
      estat.error = String(e?.message || e);
      acaba(false);
    }
  });
}

/**
 * Baixa el model una sola vegada. Torna `true` si hi és. No llança mai.
 * Fora del navegador (proves de Node) torna `false` de seguida.
 */
let promesa = null;
export function preparaMobles() {
  if (promesa) return promesa;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    estat.error = 'fora del navegador';
    promesa = Promise.resolve(false);
    return promesa;
  }
  const t0 = performance.now();
  promesa = baixa().then((ok) => {
    estat.ms = Math.round(performance.now() - t0);
    estat.carregat = ok;
    estat.peces = PECES.size;
    if (ok) console.info(`[mobiliari3d] ${PECES.size} peces modelades · ${estat.ms} ms`);
    else console.warn('[mobiliari3d] sense model, els mobles van de capses:', estat.error);
    try { window.__mobles = estat; } catch { /* res */ }
    return ok;
  });
  return promesa;
}

/** Si el model porta aquesta peça. */
export function hiHaMoble(nom) {
  return PECES.has(clau(nom));
}

const accentsFets = new Map();
/** El material «accent» del color d'una sala, compartit per color. */
function accent(original, color) {
  const k = `${original.name}|${color}`;
  let m = accentsFets.get(k);
  if (!m) {
    m = original.clone();
    m.color.set(color);
    if (original.name === 'accentllum') {
      m.emissive.set(color);
      m.emissiveIntensity = 0.6;
    } else {
      m.emissive.set(color);
      m.emissiveIntensity = ESPURNA;
      m.userData.espurna = true;
    }
    accentsFets.set(k, m);
  }
  return m;
}

/**
 * Una còpia de la peça, a punt per posar dins d'un grup a (0, 0, 0). La
 * geometria i els materials es comparteixen entre totes les còpies (cap
 * buffer nou a la GPU per a cada carro). Torna `null` si no hi ha model:
 * qui la crida fa les capses.
 *
 * `color` pinta les zones `accent` (el color de la sala de l'objecte).
 */
export function moble(nom, { color } = {}) {
  const p = PECES.get(clau(nom));
  if (!p) return null;
  const c = p.clone(true);
  if (color != null) {
    c.traverse((o) => {
      if (o.isMesh && ACCENTS.has(o.material?.name)) o.material = accent(o.material, color);
    });
  }
  return c;
}
