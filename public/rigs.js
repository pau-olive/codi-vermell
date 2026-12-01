/* ==========================================================================
   CODI VERMELL — MODELS AMB ESQUELET: càrrega, clons i animació amb LOD
   --------------------------------------------------------------------------
   Peça comuna dels zombis (`zombis.js`) i de les persones (`persones-reals.js`).
   Els GLB de `public/model/` (docs/models.md) porten tres nivells de detall:

       zombi.glb        LOD0, ~40.000 triangles, AMB totes les animacions
       zombi_lod1.glb   ~15.000, sense animacions (mateix esquelet)
       zombi_lod2.glb   ~3.600,  sense animacions (mateix esquelet)

   Cada GLB es parseja UNA sola vegada; cada zombi o persona en fa un clon amb
   el seu propi esquelet (`cloneSkinned`: el mateix que fa `SkeletonUtils`,
   que aquí no es porta) i la geometria i els materials es comparteixen. Les
   animacions són les de LOD0 i s'apliquen a qualsevol nivell: els ossos
   tenen els mateixos noms.

   RENDIMENT:
     · el nivell es tria per la distància a la càmera (`Qualitat.get('lod')`
       en multiplica els radis) i només el nivell visible té mesclador viu;
     · més enllà de `RADI_QUIET` no s'avança l'animació;
     · el nivell més baix s'avança a ~10 Hz.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

/**
 * ON SÓN ELS MODELS ANIMATS: DUES constants, perquè zombis i humans es canvien per separat.
 *
 *   RUTA_ZOMBIS   `model/v5` (Sketchfab CC-BY; decisió final de Pau). Respatller: v3 per model.
 *   RUTA_PERSONES `model/v5` (idem). Respatller: v4 per model.
 *
 * Els zombis es diuen `zombi`, `zombi2`, `zombi-corredor` i `zombi-boss`; les persones,
 * `personas/<metge|infermera|seguretat|pacient>`. Per tornar a la versió d'abans, `model`.
 * A l'adreça, `?zombis=model/v3` i `?persones=model/v4` les forcen (comparar, proves).
 */
const param = (k) => (typeof location !== 'undefined' && new URLSearchParams(location.search).get(k)) || null;
export const RUTA_ZOMBIS = param('zombis') || 'model/v5';
export const RUTA_PERSONES = param('persones') || 'model/v5';
/** Si un GLB no arriba (o falta) a la ruta triada, es prova aquí (només per a aquell model). */
export const RESPALDO_ZOMBIS = 'model/v3';
export const RESPALDO_PERSONES = 'model/v4';

/** Radis (m) dels nivells 0 i 1: més enllà, el 2. */
const RADIS = [6, 16];
/** Més lluny d'això l'animació es queda quieta. */
const RADI_QUIET = 70;

let escalaLod = () => 1;
import('./qualitat.js')
  .then((m) => {
    if (m?.Qualitat?.get) escalaLod = () => Number(m.Qualitat.get('lod')) || 1;
  })
  .catch(() => { /* sense panell de qualitat: radis per defecte */ });

/* ------------------------------------------------------------- càrrega */

const memoria = new Map();

/** Baixa i parseja un GLB. Torna `null` si no hi és o no és un GLB. Es fa un sol cop per ruta. */
export function carrega(ruta) {
  if (!memoria.has(ruta)) {
    memoria.set(
      ruta,
      (async () => {
        try {
          const r = await fetch(ruta);
          if (!r.ok) return null;
          const b = await r.arrayBuffer();
          if (b.byteLength < 100 || new Uint8Array(b, 0, 4).join() !== '103,108,84,70') return null;
          return await new Promise((resol) => {
            try {
              new GLTFLoader().parse(b, '', (g) => resol(g), () => resol(null));
            } catch {
              resol(null);
            }
          });
        } catch {
          return null;
        }
      })(),
    );
  }
  return memoria.get(ruta);
}

/**
 * Els GLB v3 exporten TOTS els materials en mode «blend» (transparent, sense
 * escriure profunditat): el cos es pintava damunt la roba i la gent sortia nua.
 * Es deixen opacs; només els pèls (cabell, pestanyes, celles) fan servir
 * `alphaTest`, que no té problemes d'ordre.
 */
/**
 * Fusiona les malles amb esquelet que comparteixen material en UNA sola (una crida de dibuix menys per cada una):
 * els models v5 de persones tenen 26 malles i només 3 materials, i amb 40 persones en escena eren 1.100 crides.
 */
function fusionaMalles(escena) {
  escena.updateMatrixWorld(true);
  const grups = new Map();
  escena.traverse((o) => {
    if (!o.isSkinnedMesh || Array.isArray(o.material) || o.geometry.morphAttributes?.position) return;
    const k = `${o.material.uuid}|${o.parent?.uuid}|${o.bindMatrix.elements.join(',')}`;
    if (!grups.has(k)) grups.set(k, []);
    grups.get(k).push(o);
  });
  for (const llista of grups.values()) {
    if (llista.length < 2) continue;
    try {
      const geos = llista.map((m) => { const g = m.geometry.clone(); for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(n)) g.deleteAttribute(n); if (!g.index) return null; return g; });
      if (geos.includes(null)) continue;
      const geo = mergeGeometries(geos, false);
      if (!geo) continue;
      const base = llista[0];
      const m = new THREE.SkinnedMesh(geo, base.material);
      m.name = base.name; m.position.copy(base.position); m.quaternion.copy(base.quaternion); m.scale.copy(base.scale);
      m.castShadow = base.castShadow; m.receiveShadow = base.receiveShadow; m.frustumCulled = false;
      base.parent.add(m);
      m.bind(base.skeleton, base.bindMatrix);
      for (const x of llista) x.parent.remove(x);
    } catch (e) { console.warn('[rigs] fusio de malles omesa', e); }
  }
}

function netejaMaterials(escena) {
  const fets = new Set();
  escena.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || fets.has(m)) continue;
      fets.add(m);
      const pel = /hair|lash|brow|beard|cilia|pelo|cabell/i.test(`${m.name} ${o.name}`);
      m.transparent = false;
      m.depthWrite = true;
      m.alphaTest = pel ? 0.45 : 0;
      m.needsUpdate = true;
    }
  });
}

/**
 * El model `nom` provant les rutes per ordre (la primera on hi sigui). Serveix per barrejar versions:
 * `RUTA_ZOMBIS` pot ser v5 (que no té tots els models) i `model/v3` els cobreix.
 */
export async function preparaModelAmb(nom, rutes) {
  for (const r of rutes) {
    const m = await preparaModel(`${r}/${nom}`);
    if (m) return m;
  }
  return null;
}

/**
 * Un model amb els seus tres nivells: `base` és la ruta sense extensió
 * (`model/zombi`). Torna `null` si no hi ha ni el LOD0.
 */
export async function preparaModel(base) {
  const [g0, g1, g2] = await Promise.all([
    carrega(`${base}.glb`),
    carrega(`${base}_lod1.glb`),
    carrega(`${base}_lod2.glb`),
  ]);
  if (!g0) return null;
  for (const g of [g0, g1, g2]) if (g) { netejaMaterials(g.scene); fusionaMalles(g.scene); }
  const clips = new Map();
  for (const c of g0.animations || []) clips.set(c.name.toLowerCase(), c);
  return { nivells: [g0.scene, g1?.scene || null, g2?.scene || null], clips };
}

/** Clona una escena amb esquelet sense compartir l'esquelet (com `SkeletonUtils.clone`). */
export function cloneSkinned(font) {
  const clon = font.clone(true);
  const origen = [];
  const copies = [];
  font.traverse((o) => { if (o.isSkinnedMesh) origen.push(o); });
  clon.traverse((o) => { if (o.isSkinnedMesh) copies.push(o); });
  const ossos = new Map();
  clon.traverse((o) => { if (o.isBone) ossos.set(o.name, o); });
  for (let i = 0; i < origen.length; i++) {
    const s = origen[i];
    const c = copies[i];
    const propis = s.skeleton.bones.map((b) => ossos.get(b.name) || b);
    c.skeleton = new THREE.Skeleton(propis, s.skeleton.boneInverses);
    c.bind(c.skeleton, s.bindMatrix);
    c.frustumCulled = false; // la caixa del repòs no és la de l'animació
  }
  return clon;
}

/* ------------------------------------------------------------------ rig */
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _esf = new THREE.Sphere();
let _tFrustum = 0;

/**
 * Un cos animat: tres clons (un per nivell), un `AnimationMixer` per nivell i
 * canvi suau d'acció.
 */
export class Rig {
  /** @param {{nivells:THREE.Object3D[], clips:Map}} model de `preparaModel` */
  constructor(model) {
    this.model = model;
    this.grup = new THREE.Group();
    this.nivells = model.nivells.map((n) => (n ? cloneSkinned(n) : null));
    this.mesclas = this.nivells.map((n) => (n ? new THREE.AnimationMixer(n) : null));
    this.nivell = 0;
    for (let k = 0; k < 3; k++) {
      if (!this.nivells[k]) continue;
      this.nivells[k].visible = k === 0;
      this.grup.add(this.nivells[k]);
    }
    this.cur = null; // {nom, repeteix, vel, accio}
    this.acum = 0;
    this.os = new Map();
    this.nivells[0].traverse((o) => { if (o.isBone) this.os.set(o.name.toLowerCase(), o); });
  }

  /** L'os `nom` del nivell 0 (per enganxar-hi la pistola). */
  osDe(nom) {
    return this.os.get(String(nom).toLowerCase()) || null;
  }

  tens(nom) {
    return this.model.clips.has(nom);
  }

  /**
   * Posa una animació. `fosa` en segons; `repeteix:false` la fa un sol cop i
   * la deixa clavada al final (la mort) o avisa amb `alAcabar`.
   */
  play(nom, { fosa = 0.2, repeteix = true, vel = 1, alAcabar = null, aTemps = null, sincro = false } = {}) {
    const clip = this.model.clips.get(nom);
    if (!clip) return false;
    const m = this.mesclas[this.nivell];
    const accio = m.clipAction(clip);
    // `sincro`: caminar <-> córrer manté la fase del cicle (cap salt de peus).
    const fase = sincro && this.cur?.accio ? this.cur.accio.time / Math.max(0.01, this.cur.accio.getClip().duration) : null;
    accio.reset();
    accio.setLoop(repeteix ? THREE.LoopRepeat : THREE.LoopOnce, repeteix ? Infinity : 1);
    accio.clampWhenFinished = !repeteix;
    accio.timeScale = vel;
    if (aTemps != null) accio.time = aTemps;
    if (fase != null) accio.time = (fase % 1) * clip.duration;
    accio.enabled = true;
    accio.fadeIn(fosa).play();
    if (this.cur?.accio && this.cur.accio !== accio) this.cur.accio.fadeOut(fosa);
    this.cur = { nom, repeteix, vel, accio, alAcabar };
    if (!repeteix) {
      const fi = (e) => {
        if (e.action !== accio) return;
        m.removeEventListener('finished', fi);
        this.cur?.alAcabar?.(nom);
      };
      m.addEventListener('finished', fi);
    }
    return true;
  }

  /** Posa `nom` si no ja hi és; si no existeix, el primer que sí que hi sigui de `alternatives`. */
  estat(nom, alternatives = [], opcions = {}) {
    for (const n of [nom, ...alternatives]) {
      if (!this.model.clips.has(n)) continue;
      if (this.cur?.nom !== n) this.play(n, opcions);
      return n;
    }
    return null;
  }

  /** Tria el nivell per la distància, amb una mica d'histèresi. */
  triaNivell(dist) {
    const e = escalaLod();
    const marge = this.nivell === 0 ? 1.12 : this.nivell === 2 ? 0.9 : 1;
    let k = dist < RADIS[0] * e * marge ? 0 : dist < RADIS[1] * e * marge ? 1 : 2;
    while (k > 0 && !this.nivells[k]) k--;
    return k;
  }

  canviaNivell(k) {
    if (k === this.nivell) return;
    const ant = this.mesclas[this.nivell];
    const tempsAnt = this.cur?.accio?.time ?? 0;
    const escalaAnt = this.cur?.accio?.timeScale ?? 1;
    this.nivells[this.nivell].visible = false;
    ant.stopAllAction();
    this.nivell = k;
    this.nivells[k].visible = true;
    if (this.cur) {
      const { nom, repeteix, vel, alAcabar } = this.cur;
      this.cur = null;
      this.play(nom, { fosa: 0, repeteix, vel: escalaAnt, alAcabar, aTemps: tempsAnt });
    }
  }

  /** Culling propi: els clons amb esquelet porten frustumCulled=false (la caixa del repòs no val), així que el fem aquí amb una esfera. */
  foraDeVista(dist) {
    const cam = globalThis.__CV_CAM;
    if (!cam || dist < 8) return false;
    const ara = performance.now();
    if (ara - _tFrustum > 6) {
      _tFrustum = ara;
      _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_pm);
    }
    _esf.center.setFromMatrixPosition(this.grup.matrixWorld);
    _esf.center.y += 1;
    _esf.radius = 4; // marge ample: el matrixWorld porta un fotograma de retard i el boss es gran
    return !_frustum.intersectsSphere(_esf);
  }

  /** Un fotograma. `dist` és la distància a la càmera. */
  update(dt, dist = 0) {
    const fora = this.foraDeVista(dist);
    if (fora !== this._fora) { this._fora = fora; this.grup.visible = !fora; }
    if (fora && dist > 14) return; // darrere teu o fora de pantalla: ni es dibuixa ni s'anima
    this.canviaNivell(this.triaNivell(dist));
    if (dist > RADI_QUIET) return;
    const m = this.mesclas[this.nivell];
    if (this.nivell === 2) {
      // El nivell més baix s'avança a ~10 Hz: no es nota i s'estalvia la meitat.
      this.acum += dt;
      if (this.acum < 0.1) return;
      m.update(this.acum);
      this.acum = 0;
      return;
    }
    m.update(dt);
  }
}
