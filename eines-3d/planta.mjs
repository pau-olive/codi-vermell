/* ==========================================================================
   LA PLANTA, EN UN FITXER QUE BLENDER PUGUI LLEGIR
   --------------------------------------------------------------------------
   El model 3D NO pot inventar-se on són les parets: les col·lisions del joc
   surten de `public/mon.js` i de `generaParets()` de `public/motor3d.js`, i
   si el model i les col·lisions no diuen el mateix, el jugador xoca contra
   l'aire o travessa una paret.

   Per això aquí no es copien coordenades a mà: s'importa `mon.js` de debò i
   es torna a fer el mateix càlcul que fa el motor, amb les mateixes
   constants. La sortida (`planta.json`) és l'única cosa que llegeix el
   script de Blender.

   Les parets surten de `public/colisions.js`, la mateixa funció que fa
   servir el motor: no n'hi ha cap còpia. `tests/mon.test.js` comprova que
   el `planta.json` escrit coincideix amb el que genera el motor.

   `llitsNit` i `reservats` són per a qui modela: els llocs on la nit hi
   posa llits amb ferits, i el terra que ha de quedar lliure (voltant dels
   llits, pas i fulla de les portes). El model no hi ha de posar res que
   arribi a terra.

   Ús:  node eines-3d/planta.mjs
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SALES, PASSADISSOS, ALCADA, P, LIMITS, EIXOS, LLITS_NIT } from '../public/mon.js';
import { GRUIX, AMPLE_PORTA, PARET_NEUTRA, generaParets, espaisReservats } from '../public/colisions.js';

const ACI = path.dirname(fileURLToPath(import.meta.url));

/* ---- les parets i les constants, de `public/colisions.js` ---------------- */
// Abans aquí hi havia una «còpia literal» de `generaParets()` del motor.
// Ara les dues bandes importen la mateixa funció: el model de Blender i el
// que atura el jugador no poden dir coses diferents.
const ALT_LLINDA = 0.5;
const ALT_SOCOL = 0.14;
const FINESTRA = { ample: 1.7, alt: 1.5, centre: 2.0 };

/* ---- còpia de motor3d.js: on van els fluorescents i les reixetes --------- */
function fluorescents(zona, horitzontal) {
  const llarg = horitzontal ? zona.x[1] - zona.x[0] : zona.z[1] - zona.z[0];
  const ample = horitzontal ? zona.z[1] - zona.z[0] : zona.x[1] - zona.x[0];
  const files = Math.max(1, Math.round(ample / 7));
  const perFila = Math.max(1, Math.round(llarg / 8));
  const fora = [];
  for (let f = 0; f < files; f++) {
    for (let i = 0; i < perFila; i++) {
      const u = zona[horitzontal ? 'x' : 'z'][0] + llarg * ((i + 0.5) / perFila);
      const v = zona[horitzontal ? 'z' : 'x'][0] + ample * ((f + 0.5) / files);
      fora.push({ x: horitzontal ? u : v, z: horitzontal ? v : u, horitzontal });
    }
  }
  return fora;
}

function reixetes(zona, horitzontal) {
  const llarg = horitzontal ? zona.x[1] - zona.x[0] : zona.z[1] - zona.z[0];
  const ample = horitzontal ? zona.z[1] - zona.z[0] : zona.x[1] - zona.x[0];
  const n = Math.max(1, Math.round(llarg / 18));
  let llavor = (zona.id.charCodeAt(0) * 7919 + zona.id.length * 31) >>> 0;
  const atzar = () => ((llavor = (llavor * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const fora = [];
  for (let i = 0; i < n; i++) {
    const u = zona[horitzontal ? 'x' : 'z'][0] + llarg * ((i + 0.2 + atzar() * 0.6) / n);
    const v = zona[horitzontal ? 'z' : 'x'][0] + ample * (0.25 + atzar() * 0.5);
    fora.push({ x: horitzontal ? u : v, z: horitzontal ? v : u });
  }
  return fora;
}

/* ---- còpia de motor3d.js: on hi ha finestres ----------------------------- */
function finestres() {
  const fora = [];
  const facanes = (zona, fons) => [
    { toca: zona.x[0] === LIMITS.x[0], eix: 'z', fix: zona.x[0] + fons, gir: Math.PI / 2 },
    { toca: zona.x[1] === LIMITS.x[1], eix: 'z', fix: zona.x[1] - fons, gir: -Math.PI / 2 },
    { toca: zona.z[0] === LIMITS.z[0], eix: 'x', fix: zona.z[0] + fons, gir: 0 },
    { toca: zona.z[1] === LIMITS.z[1], eix: 'x', fix: zona.z[1] - fons, gir: Math.PI },
  ];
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
      const espai = b - a - 2.4;
      if (espai < FINESTRA.ample) continue;
      const n = Math.max(1, Math.floor(espai / 5.4));
      for (let i = 0; i < n; i++) {
        const t = a + 1.2 + (espai * (i + 0.5)) / n;
        fora.push({
          x: f.eix === 'z' ? f.fix : t,
          z: f.eix === 'z' ? t : f.fix,
          gir: f.gir,
        });
      }
    }
  };
  for (const s of SALES) obre(s, GRUIX / 2 + 0.03, false);
  for (const p of PASSADISSOS) obre(p, 0.03, true);
  return fora;
}

/* ---- portes, tal com les dedueix el motor -------------------------------- */
function portes() {
  const fora = [];
  for (const s of SALES) {
    for (const [i, p] of (s.portes || []).entries()) {
      const vertical = p.paret === 'est' || p.paret === 'oest';
      fora.push({
        id: `${s.id}-${p.paret}-${i}`,
        sala: s.id,
        paret: p.paret,
        x: p.paret === 'oest' ? s.x[0] : p.paret === 'est' ? s.x[1] : p.a,
        z: p.paret === 'nord' ? s.z[0] : p.paret === 'sud' ? s.z[1] : p.a,
        vertical,
        color: s.color,
        // El tram de paret on seu la porta: el rètol del costat s'hi ha de
        // quedar a dins, i qui el col·loca (Blender) no té `mon.js`.
        mur: vertical ? s.z : s.x,
      });
    }
  }
  return fora;
}

/* ---- sortida ------------------------------------------------------------- */
const zones = [
  ...SALES.map((s) => ({ ...s, mena: 'sala' })),
  ...PASSADISSOS.map((p) => ({ ...p, mena: 'passadis', color: 0x9fb0b6 })),
];

const planta = {
  constants: { ALCADA, P, GRUIX, AMPLE_PORTA, ALT_LLINDA, ALT_SOCOL, FINESTRA, PARET_NEUTRA },
  limits: LIMITS,
  eixos: EIXOS,
  zones: zones.map((z) => {
    const horitzontal = z.x[1] - z.x[0] > z.z[1] - z.z[0];
    return {
      id: z.id,
      mena: z.mena,
      nom: z.nom,
      // El nom curt és el que va als rètols del model: «UCI», «QUIRÒFAN».
      // El llarg no hi cap i, llegit de lluny, el llarg no es llegeix.
      curt: z.curt || z.nom,
      x: z.x,
      z: z.z,
      color: z.color,
      terra: z.terra,
      horitzontal,
      fluorescents: fluorescents(z, horitzontal),
      reixetes: reixetes(z, horitzontal),
    };
  }),
  parets: generaParets(),
  portes: portes(),
  finestres: finestres(),
  llitsNit: LLITS_NIT,
  reservats: espaisReservats(),
};

fs.writeFileSync(path.join(ACI, 'planta.json'), JSON.stringify(planta, null, 1));
console.log(
  `planta.json: ${planta.zones.length} zones · ${planta.parets.length} parets · ` +
    `${planta.portes.length} portes · ${planta.finestres.length} finestres · ` +
    `${planta.zones.reduce((n, z) => n + z.fluorescents.length, 0)} fluorescents`,
);
