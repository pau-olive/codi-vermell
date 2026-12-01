/* ==========================================================================
   CODI VERMELL — OBJECTES I MOBILIARI REALISTES (model/v5/)
   --------------------------------------------------------------------------
   48 GLB d'Internet (Sketchfab CC-BY i Poly Haven CC0; autors a
   `model/CREDITS.txt`, que es mostra a la pantalla de crèdits de la pausa).
   Mida real en metres, origen al centre de la base, davant +Z.

   `posaObjecteV5(grup, tipus)`  els de l'inventari (a terra i a la mà), escalats
                                 perquè es llegeixin (mida màxima ~0,34 m);
   `posaMobleV5(grup, tipus)`    el mobiliari de l'hospital.

   CÀRREGA DIFERIDA: cada GLB es baixa un sol cop, quan algú el demana per
   primera vegada, i es clona (geometria i materials compartits). Mentre no
   arriba —o si falla, o si la qualitat és baixa— es veu el model d'abans, que
   no s'hi toca: aquest mòdul només l'amaga quan el de v5 és a lloc.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { carrega } from './rigs.js';

/** On són els models v5 (una línia per canviar-ho). */
export const RUTA_V5 = 'model/v5';

/** Tipus de mobiliari (`MOBLES` de mobiliari.js) → fitxer v5. */
const MOBLE_V5 = {
  serum: 'gotero',
  monitor: 'monitor-ecg',
  tauleta: 'taula-llit',
  carro: 'carro-medicacio',
  cadiraRodes: 'cadira-rodes',
  cadira: 'cadira-oficina',
  llitera: 'camilla',
  cortina: 'cortina-llit',
  paperera: 'cubell-escombraries',
  extintor: 'extintor',
  maquina: 'generador',
  taula: 'taula-oficina',
  taulell: 'taula-oficina',
};

/** Una cala neta per no pintar res si la qualitat és baixa (es manté el model d'abans). */
let qualitatBaixa = () => false;
/** Mobiliari/objectes v5: pesen (5-20k triangles per clon i centenars de crides). Opcional amb ?mobiliarv5=1; per defecte el procedural d'abans. */
const V5_ACTIU = (() => { try { return new URLSearchParams(location.search).get('mobiliarv5') !== '0'; } catch { return true; } })();
/** Models massa pesats (9-14k triangles per clon, molts al passadis): es queden amb el procedural d'abans per mantenir els fps. */
const MOBLE_PESAT = new Set(['cadiraRodes', 'cadira', 'maquina', 'extintor']);
import('./qualitat.js')
  .then((m) => { if (m?.Qualitat?.get) qualitatBaixa = () => Number(m.Qualitat.get('lod')) < 0.7; })
  .catch(() => {});

async function clona(cat, id) {
  const g = await carrega(`${RUTA_V5}/${cat}/${encodeURIComponent(id)}.glb`);
  return g ? g.scene.clone(true) : null;
}

/** Posa el model v5 d'un objecte de l'inventari dins `grup` i amaga el procedural. */
export async function posaObjecteV5(grup, tipus) {
  if (!V5_ACTIU || qualitatBaixa()) return;
  const m = await clona('objectes', tipus);
  if (!m) return;
  const caixa = new THREE.Box3().setFromObject(m);
  const gran = Math.max(caixa.max.x - caixa.min.x, caixa.max.y - caixa.min.y, caixa.max.z - caixa.min.z) || 0.1;
  // Mida real 5-30 cm: s'escala perquè es llegeixi (fins a ×3, mai més de ~34 cm).
  m.scale.setScalar(Math.min(3, 0.34 / gran));
  for (const c of [...grup.children]) c.visible = false;
  grup.add(m);
}

/** Posa el model v5 d'un moble dins `grup` (que ja porta el d'abans) i amaga el d'abans. */
export async function posaMobleV5(grup, tipus) {
  const f = MOBLE_V5[tipus];
  if (!V5_ACTIU || !f || MOBLE_PESAT.has(tipus) || qualitatBaixa()) return;
  const m = await clona('mobiliari', f);
  if (!m) return;
  for (const c of [...grup.children]) c.visible = false;
  grup.add(m);
  // la col.lisio ha de ser la del model nou, no la del que s ha amagat
  try { window.dispatchEvent(new Event("cv-remesura-cossos")); } catch { /* ignorat */ }
}

/**
 * El llit d'hospital v5 en lloc del d'abans (el pacient es queda). `pacient` és el grup que torna
 * `creaPacientEstirat` (llit + persona) i `cos`, el fill de la persona. Capçal del GLB a −X; el del joc,
 * a −Z: girat −90°. `AJUST_LLIT` és el que s'ha d'ajustar mirant el joc (alçada del matalàs).
 */
export const AJUST_LLIT = { y: 0, escala: 1, cos: -0.2 };
export async function posaLlitV5(pacient) {
  if (!V5_ACTIU || qualitatBaixa()) return;
  const m = await clona('mobiliari', 'llit-hospital');
  if (!m) return;
  // `creaPacientEstirat` torna: [0] el llit d'abans (un grup), [1] la persona (un grup), i dues
  // malles soltes (manta i coixí). Es treuen el llit i la manta/coixí; la persona es queda.
  const [llit, persona, ...resta] = pacient.children;
  if (llit) llit.visible = false;
  for (const r of resta) if (r.isMesh) r.visible = false;
  if (persona) persona.position.y += AJUST_LLIT.cos;
  m.rotation.y = -Math.PI / 2;
  m.position.y = AJUST_LLIT.y;
  m.scale.setScalar(AJUST_LLIT.escala);
  pacient.add(m);
}
