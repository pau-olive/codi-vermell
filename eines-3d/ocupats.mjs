/* ==========================================================================
   CODI VERMELL — on NO pot anar el mobiliari del model
   --------------------------------------------------------------------------
   Germà de `planta.mjs`. Aquell diu on són les parets, les portes i els
   espais reservats (llits de la nit, pas de les portes); aquest diu on hi ha
   GENT i COSES que el joc posa a mà, perquè `hospital.py` no hi encasti cap
   armari a sobre:

     · la gent d'ambient (`GENT` de `mon.js`): els quiets amb un radi, i els
       que caminen, mostrejant la ruta cada metre (el passadís ha de quedar
       lliure per on passen);
     · els objectes interactius (`OBJECTES`), on el jugador s'ha d'acostar;
     · el mobiliari a mà (`MOBLES` de `mobiliari.js`): sèrums, monitors...;
     · els punts d'inici de cada càrrec.

   Ús (des de l'arrel del repo):  node eines-3d/ocupats.mjs > eines-3d/ocupats.json
   ========================================================================== */

import { GENT, OBJECTES, INICI } from '../public/mon.js';
import { MOBLES } from '../public/mobiliari.js';

const punts = [];
const r2 = (v) => Math.round(v * 100) / 100;
const posa = (x, z, r, qui) => punts.push({ x: r2(x), z: r2(z), r, qui });

for (const g of GENT) {
  if (g.ruta) {
    for (let i = 0; i < g.ruta.length - 1; i++) {
      const [x0, z0] = g.ruta[i];
      const [x1, z1] = g.ruta[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
      for (let k = 0; k <= n; k++) posa(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n, 0.7, `ruta ${g.ofici}`);
    }
  } else {
    posa(g.x, g.z, g.postura === 'estirat' ? 1.4 : 0.75, `${g.ofici} ${g.postura || 'dret'}`);
  }
}
for (const o of OBJECTES) if (Number.isFinite(o.x)) posa(o.x, o.z, 1.2, `objecte ${o.id}`);
for (const m of MOBLES) posa(m.x, m.z, 0.6, `moble ${m.t}`);
for (const [rol, p] of Object.entries(INICI)) posa(p.x, p.z, 1.0, `inici ${rol}`);

process.stdout.write(JSON.stringify({ punts }, null, 1) + '\n');
