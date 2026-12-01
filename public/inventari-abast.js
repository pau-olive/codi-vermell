/* ==========================================================================
   CODI VERMELL — quin objecte mires (pur, sense Three: el fan servir el
   client i les proves d'abast)
   --------------------------------------------------------------------------
   Regla única per a TOT: es pot agafar el que tens a ≤ ABAST_E m (en planta),
   sense cap paret pel mig, i que mires:
     · baldes (y ≥ 0,3): a ≤ 0,3 rad (17°) de la mira en 3D. Així es distingeixen
       les quatre baldes d'una prestatgeria, que comparteixen x/z.
     · terra i cosa baixa: n'hi ha prou amb tenir-la davant (±53°) perquè no
       calgui mirar els peus.
   Entre diversos, guanya el més proper a la mira (3D). El servidor accepta fins
   a 2,8 m: el marge cobreix el retard de la posició (mig segon).
   ========================================================================== */

export const ABAST_E = 2.4;
export const ANGLE_BALDA = 0.3;
export const COS_TERRA = 0.6;

/** Hi ha una caixa (paret) entre a i b? Liang-Barsky. `parets`: {x,z,ample,fons}. */
export function tapat(a, b, parets) {
  for (const c of parets) {
    const x0 = c.x - c.ample / 2; const x1 = c.x + c.ample / 2;
    const z0 = c.z - c.fons / 2; const z1 = c.z + c.fons / 2;
    let t0 = 0; let t1 = 1;
    const dx = b.x - a.x; const dz = b.z - a.z;
    let fora = false;
    for (const [pp, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dz, a.z - z0], [dz, z1 - a.z]]) {
      if (pp === 0) { if (q < 0) { fora = true; break; } } else {
        const r = q / pp;
        if (pp < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
        if (t0 > t1) { fora = true; break; }
      }
    }
    if (!fora) return true;
  }
  return false;
}

/**
 * @param items [{id,x,y,z,...}] (sense els tancats)
 * @param cam {x,y,z} l'ull · gir/inclinacio com al motor (gir 0 = nord; incl + = amunt)
 * @returns l'item triat o null
 */
export function triaCandidat(items, cam, gir, inclinacio, parets = []) {
  const ci = Math.cos(inclinacio);
  const dir = { x: -Math.sin(gir) * ci, y: Math.sin(inclinacio), z: -Math.cos(gir) * ci };
  let millor = null;
  let puntua = Infinity;
  for (const it of items) {
    const dh = Math.hypot(it.x - cam.x, it.z - cam.z);
    if (dh > ABAST_E) continue;
    const vy = it.y + (it.y > 0.3 ? 0.08 : 0.05) - cam.y;
    const len = Math.hypot(it.x - cam.x, vy, it.z - cam.z) || 1e-6;
    const cos3 = ((it.x - cam.x) * dir.x + vy * dir.y + (it.z - cam.z) * dir.z) / len;
    const ang = Math.acos(Math.max(-1, Math.min(1, cos3)));
    const fx = -Math.sin(gir); const fz = -Math.cos(gir);
    const cosH = dh < 0.4 ? 1 : ((it.x - cam.x) * fx + (it.z - cam.z) * fz) / dh;
    const ok = it.y >= 0.3 ? ang <= ANGLE_BALDA : (ang <= ANGLE_BALDA || cosH >= COS_TERRA);
    if (!ok) continue;
    if (tapat(cam, it, parets)) continue;
    if (ang < puntua) { puntua = ang; millor = it; }
  }
  return millor;
}
