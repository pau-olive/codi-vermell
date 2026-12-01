/* ==========================================================================
   CODI VERMELL — col·lisions
   --------------------------------------------------------------------------
   El que atura el jugador, en un fitxer que no sap res de Three. Ho fan
   servir tres llocs que han de dir EXACTAMENT el mateix:

     · `motor3d.js`, que mou el jugador;
     · `eines-3d/planta.mjs`, que escriu la planta que llegeix Blender per
       modelar l'hospital (si el model i les col·lisions no coincideixen, el
       jugador xoca contra l'aire o travessa una paret);
     · les proves (`tests/mon.test.js`), que escombren la planta sense
       navegador.

   Abans `generaParets()` vivia al motor i a `planta.mjs` n'hi havia una
   «còpia literal». Dues còpies d'una cosa que ha de coincidir són dues
   coses que un dia no coincidiran.

   Tres menes de cos:

     · PARETS: caixes que surten de les sales de `mon.js`, partides allà on hi
       ha porta. Massisses sempre.
     · COSSOS: el mobiliari, els llits i la gent quieta. Caixes que el motor
       mesura de la malla que dibuixa (vegeu `motor3d.js`, `mesuraCos`): així
       la col·lisió és el que es veu, no una mida escrita a mà.
     · Un cos on ja ets a dins NO t'atura. Un llit nou pot aparèixer just on
       és el jugador (el servidor no sap on és), i sense aquesta regla
       quedaria tancat dins d'una capsa. Les parets no tenen aquesta
       indulgència: dins d'una paret no s'hi pot arribar.
   ========================================================================== */

import { SALES, LIMITS, LLITS_NIT, RESERVA_LLIT } from './mon.js';

export const GRUIX = 0.3; // gruix de les parets
export const RADI = 0.45; // radi del jugador per a les col·lisions
export const AMPLE_PORTA = 3.2;
/** Color de les parets que no són de cap sala (el mur exterior). */
export const PARET_NEUTRA = 0x7f8c93;

/**
 * Parteix una paret allà on hi ha portes.
 * @returns trossos [inici, fi] de paret massissa.
 */
export function parteix(desde, fins, portes) {
  const buits = portes
    .map((p) => [p - AMPLE_PORTA / 2, p + AMPLE_PORTA / 2])
    .sort((a, b) => a[0] - b[0]);
  const trossos = [];
  let cursor = desde;
  for (const [a, b] of buits) {
    if (a > cursor) trossos.push([cursor, Math.min(a, fins)]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < fins) trossos.push([cursor, fins]);
  return trossos.filter(([a, b]) => b - a > 0.05);
}

/**
 * Totes les parets de l'hospital, com a caixes {x, z, ample, fons}.
 * `color` és el de la sala a qui pertany la paret (la franja de la barana
 * es tenyeix d'aquí) i `sala` qui la té, que és el que fa servir Blender per
 * saber de quin color pintar cada tram.
 */
export function generaParets() {
  const parets = [];
  const afegeix = (x0, z0, x1, z1, color, sala) =>
    parets.push({
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      ample: Math.abs(x1 - x0) || GRUIX,
      fons: Math.abs(z1 - z0) || GRUIX,
      color,
      sala,
    });

  for (const s of SALES) {
    const portes = { nord: [], sud: [], est: [], oest: [] };
    for (const p of s.portes || []) portes[p.paret].push(p.a);

    // nord (z mínim) i sud (z màxim): parteixen en X
    for (const [a, b] of parteix(s.x[0], s.x[1], portes.nord)) {
      afegeix(a, s.z[0] - GRUIX / 2, b, s.z[0] + GRUIX / 2, s.color, s.id);
    }
    for (const [a, b] of parteix(s.x[0], s.x[1], portes.sud)) {
      afegeix(a, s.z[1] - GRUIX / 2, b, s.z[1] + GRUIX / 2, s.color, s.id);
    }
    // oest (x mínim) i est (x màxim): parteixen en Z
    for (const [a, b] of parteix(s.z[0], s.z[1], portes.oest)) {
      afegeix(s.x[0] - GRUIX / 2, a, s.x[0] + GRUIX / 2, b, s.color, s.id);
    }
    for (const [a, b] of parteix(s.z[0], s.z[1], portes.est)) {
      afegeix(s.x[1] - GRUIX / 2, a, s.x[1] + GRUIX / 2, b, s.color, s.id);
    }
  }

  // Mur exterior, perquè no es pugui sortir de l'hospital.
  const [x0, x1] = LIMITS.x;
  const [z0, z1] = LIMITS.z;
  afegeix(x0 - GRUIX, z0 - GRUIX, x1 + GRUIX, z0, PARET_NEUTRA, null);
  afegeix(x0 - GRUIX, z1, x1 + GRUIX, z1 + GRUIX, PARET_NEUTRA, null);
  afegeix(x0 - GRUIX, z0 - GRUIX, x0, z1 + GRUIX, PARET_NEUTRA, null);
  afegeix(x1, z0 - GRUIX, x1 + GRUIX, z1 + GRUIX, PARET_NEUTRA, null);

  return parets;
}

/** Toca un cercle de radi `r` centrat a (x, z) la caixa `c`? */
export function toca(c, x, z, r = RADI) {
  return Math.abs(x - c.x) < c.ample / 2 + r && Math.abs(z - c.z) < c.fons / 2 + r;
}

/**
 * Es pot ser a (x, z)? `des` és on és ara el jugador: un cos que ja el
 * conté no l'atura (vegeu la capçalera).
 */
export function lliure(x, z, parets, cossos = [], des = null) {
  for (const p of parets) if (toca(p, x, z)) return false;
  for (const c of cossos) {
    if (!toca(c, x, z)) continue;
    if (des && toca(c, des.x, des.z)) continue;
    return false;
  }
  return true;
}

/**
 * Els trossos de terra on NO hi pot haver res quiet (mobiliari, gent
 * d'ambient, punts d'inici): el voltant de cada llit de la nit, el pas de
 * cada porta pels dos costats, i el lloc on queda la fulla quan és oberta
 * (cap dins de la sala, vegeu `sentit` a `motor3d.js`). Caixes {x, z,
 * ample, fons, motiu}.
 *
 * Els fan servir `omple()` del motor, per no deixar-hi caure cap moble, i
 * les proves, per enxampar el que s'hi hagi posat a mà.
 */
export function espaisReservats() {
  const fora = [];
  const caixa = (x0, x1, z0, z1, motiu) =>
    fora.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, ample: x1 - x0, fons: z1 - z0, motiu });
  for (const [sala, llits] of Object.entries(LLITS_NIT)) {
    for (const [x, z] of llits) {
      caixa(x + RESERVA_LLIT.x[0], x + RESERVA_LLIT.x[1], z + RESERVA_LLIT.z[0], z + RESERVA_LLIT.z[1], `llit ${sala} (${x}, ${z})`);
    }
  }
  const PAS = 2.2; // fondària lliure davant i darrere de cada porta
  const M = AMPLE_PORTA / 2 + 0.3;
  for (const s of SALES) {
    for (const p of s.portes || []) {
      const motiu = `porta ${s.id} ${p.paret} (${p.a})`;
      if (p.paret === 'nord' || p.paret === 'sud') {
        const z = p.paret === 'nord' ? s.z[0] : s.z[1];
        caixa(p.a - M, p.a + M, z - PAS, z + PAS, motiu);
        // La fulla: frontissa a l'esquerra del forat, 3,2 m cap dins.
        const dins = p.paret === 'nord' ? 1 : -1;
        const x0 = p.a - AMPLE_PORTA / 2;
        caixa(x0 - 0.9, x0 + 0.6, Math.min(z, z + dins * 3.5), Math.max(z, z + dins * 3.5), `fulla de la ${motiu}`);
      } else {
        const x = p.paret === 'oest' ? s.x[0] : s.x[1];
        caixa(x - PAS, x + PAS, p.a - M, p.a + M, motiu);
        const dins = p.paret === 'oest' ? 1 : -1;
        const z0 = p.a - AMPLE_PORTA / 2;
        caixa(Math.min(x, x + dins * 3.5), Math.max(x, x + dins * 3.5), z0 - 0.9, z0 + 0.6, `fulla de la ${motiu}`);
      }
    }
  }
  return fora;
}

/** Es trepitgen dues caixes? */
export function encavalca(a, b) {
  return Math.abs(a.x - b.x) < (a.ample + b.ample) / 2 && Math.abs(a.z - b.z) < (a.fons + b.fons) / 2;
}
