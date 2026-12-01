/**
 * La planta i el que hi ha a dins: que no se'n pugui sortir, que res no
 * faci nosa on no toca i que cada càrrec neixi en un lloc amb sentit.
 *
 * Va sense navegador, amb les mateixes funcions que fa servir el motor
 * (`public/colisions.js`). La col·lisió contra el que es VEU —que el
 * jugador no xoqui amb l'aire ni travessi un moble— necessita la malla
 * dibuixada i es prova al navegador (vegeu `QUE-ES-PROVA.md`); aquí es
 * prova tot el que es pot decidir amb les dades.
 *
 * Per què existeix: el 19/10 el jugador d'infermeria caminava recte des
 * d'on naixia, travessava un armari i quedava amb el nas enganxat a una
 * finestra de nit, que és un rectangle negre: semblava que havia sortit de
 * l'hospital. Les parets estaven bé; el que no hi era eren els mobles. I
 * mig mobiliari era a sobre dels llits on la nit hi posa ferits.
 */

'use strict';

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const nit = require('../server/nit');
const planta = require('../eines-3d/planta.json');

let mon;
let col;
let MOBLES;

before(async () => {
  mon = await import('../public/mon.js');
  col = await import('../public/colisions.js');
  ({ MOBLES } = await import('../public/mobiliari.js'));
});

/** La sala de cada càrrec, que és on ha de néixer. */
const SALA_DE = { direccio: 'urgencies', infermeria: 'infermeria', logistica: 'magatzem', comunicacio: 'entrada' };

/**
 * Amplada (X) i fons (Z) de cada peça de `mobiliari.js` amb gir 0, mesurats
 * al navegador amb `Box3` (19/10/2026). Les que no hi són no toquen a terra:
 * els papers van damunt d'un taulell i el dispensador, a la paret.
 */
const MIDA = {
  serum: [0.5, 0.5], monitor: [0.5, 0.5], tauleta: [0.46, 0.46], carro: [0.74, 0.74],
  cadira: [0.54, 0.54], paperera: [0.36, 0.36], punxants: [0.28, 0.28], cortina: [2.3, 0.12],
  llitera: [0.84, 1.94], cadiraRodes: [0.77, 0.77], fregona: [0.68, 0.68], senyalTerra: [0.34, 0.34],
  extintor: [0.22, 0.22], tamboret: [0.46, 0.46], caixes: [0.77, 0.77], planta: [0.54, 0.54],
  maquina: [0.82, 0.82], oxigen: [0.28, 0.28], taulell: [1.7, 0.66], taula: [1.9, 1.2],
};
/** Les que passen d'1,25 m: davant d'una finestra la taparien. */
const ALTES = new Set(['serum', 'monitor', 'maquina', 'fregona', 'cortina']);
const DE_PARET = new Set(['dispensador', 'extintor']);

function caixaMoble(m) {
  const mida = MIDA[m.t];
  if (!mida) return null;
  const girat = Math.abs(Math.sin(m.gir || 0)) > 0.7;
  const [a, f] = girat ? [mida[1], mida[0]] : mida;
  return { x: m.x, z: m.z, ample: a, fons: f };
}

function caixaGent(g) {
  return g.postura === 'estirat'
    ? { x: g.x, z: g.z, ample: 1.1, fons: 2.2 }
    : { x: g.x, z: g.z, ample: 0.55, fons: 0.55 };
}

/** Tots els cossos quiets de la planta, com els veurà el motor. */
function cossos() {
  return [
    ...MOBLES.map(caixaMoble).filter(Boolean),
    ...mon.GENT.filter((g) => !g.ruta).map(caixaGent),
  ];
}

function dinsDe(z, x, y) {
  return x >= z.x[0] && x <= z.x[1] && y >= z.z[0] && y <= z.z[1];
}

/**
 * Inundació des d'un punt: totes les caselles de `pas` metres on es pot
 * ser, anant d'una a la veïna sense travessar res. Torna un mapa
 * casella → metres recorreguts.
 */
function inunda(x0, z0, obstacles, pas = 0.25) {
  const parets = col.generaParets();
  const k = (i, j) => `${i},${j}`;
  const dist = new Map();
  const i0 = Math.round(x0 / pas);
  const j0 = Math.round(z0 / pas);
  dist.set(k(i0, j0), 0);
  const cua = [[i0, j0]];
  for (let h = 0; h < cua.length; h++) {
    const [i, j] = cua[h];
    const d = dist.get(k(i, j));
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + a;
      const nj = j + b;
      if (dist.has(k(ni, nj))) continue;
      if (!col.lliure(ni * pas, nj * pas, parets, obstacles)) continue;
      dist.set(k(ni, nj), d + pas);
      cua.push([ni, nj]);
    }
  }
  return { dist, pas };
}

describe('la planta', () => {
  test('els llits de la nit del navegador són els del servidor', () => {
    for (const s of nit.SALES) assert.deepEqual(mon.LLITS_NIT[s.id], s.llits, s.id);
    assert.equal(Object.keys(mon.LLITS_NIT).length, nit.SALES.length);
  });

  test('planta.json (la que llegeix Blender) té les mateixes parets que el motor', () => {
    const parets = col.generaParets();
    assert.equal(planta.parets.length, parets.length);
    for (const [i, p] of parets.entries()) {
      for (const c of ['x', 'z', 'ample', 'fons']) assert.ok(Math.abs(planta.parets[i][c] - p[c]) < 1e-9, `paret ${i}.${c}`);
    }
  });

  test('des de cap punt d\'inici no s\'arriba a fora de l\'hospital', () => {
    const zones = [...mon.SALES, ...mon.PASSADISSOS];
    for (const [rol, i] of Object.entries(mon.INICI)) {
      const { dist, pas } = inunda(i.x, i.z, []);
      assert.ok(dist.size > 10000, `${rol}: amb prou planta per caminar`);
      for (const c of dist.keys()) {
        const [a, b] = c.split(',').map(Number);
        const x = a * pas;
        const z = b * pas;
        assert.ok(zones.some((zz) => dinsDe(zz, x, z)), `${rol} arriba a (${x}, ${z}), fora de tota sala i passadís`);
      }
    }
  });

  test('caminant recte en 16 direccions ningú no travessa cap paret', () => {
    const parets = col.generaParets();
    const zones = [...mon.SALES, ...mon.PASSADISSOS];
    const { dist, pas } = inunda(mon.INICI.infermeria.x, mon.INICI.infermeria.z, []);
    const punts = [...dist.keys()].filter((_, n) => n % 97 === 0).map((c) => c.split(',').map((v) => Number(v) * pas));
    for (const [x0, z0] of punts) {
      for (let q = 0; q < 16; q++) {
        const a = (q / 16) * Math.PI * 2;
        let x = x0;
        let z = z0;
        // El mateix que `Motor3D.mou()`: X i Z per separat, a passes de 10 cm.
        for (let d = 0; d < 80; d += 0.1) {
          const dx = Math.cos(a) * 0.1;
          const dz = Math.sin(a) * 0.1;
          if (col.lliure(x + dx, z, parets)) x += dx;
          if (col.lliure(x, z + dz, parets)) z += dz;
        }
        assert.ok(zones.some((zz) => dinsDe(zz, x, z)), `des de (${x0}, ${z0}) cap a ${q}/16 acaba a (${x.toFixed(2)}, ${z.toFixed(2)})`);
      }
    }
  });
});

describe('res no fa nosa on no toca', () => {
  test('cap moble ni persona quieta sobre un llit de la nit, el pas o la fulla d\'una porta', () => {
    const reserva = col.espaisReservats();
    const mal = [];
    for (const m of MOBLES) {
      if (DE_PARET.has(m.t)) continue;
      const c = caixaMoble(m);
      if (!c) continue;
      for (const r of reserva) if (col.encavalca(r, c)) mal.push(`${m.t} (${m.x}, ${m.z}) → ${r.motiu}`);
    }
    for (const g of mon.GENT) {
      if (g.ruta) continue;
      const c = caixaGent(g);
      for (const r of reserva) if (col.encavalca(r, c)) mal.push(`${g.ofici} ${g.postura} (${g.x}, ${g.z}) → ${r.motiu}`);
    }
    assert.deepEqual(mal, []);
  });

  test('ningú no camina a través d\'un llit de la nit ni d\'un moble', () => {
    const llits = col.espaisReservats().filter((r) => r.motiu.startsWith('llit'));
    const mobles = MOBLES.map(caixaMoble).filter(Boolean);
    const mal = [];
    for (const g of mon.GENT) {
      if (!g.ruta) continue;
      for (let i = 1; i < g.ruta.length; i++) {
        const [x0, z0] = g.ruta[i - 1];
        const [x1, z1] = g.ruta[i];
        const tram = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, ample: Math.abs(x1 - x0) + 0.6, fons: Math.abs(z1 - z0) + 0.6 };
        for (const r of llits) if (col.encavalca(r, tram)) mal.push(`ruta ${JSON.stringify(g.ruta)} → ${r.motiu}`);
        for (const m of mobles) if (col.encavalca(m, tram)) mal.push(`ruta ${JSON.stringify(g.ruta)} → moble a (${m.x}, ${m.z})`);
      }
    }
    assert.deepEqual(mal, []);
  });

  test('cap pacient d\'ambient no s\'estira sobre un llit que no hi és', () => {
    // `llit: false` volia dir «ja hi ha un llit interactiu a sota», i això
    // era el joc vell: a la nit el pacient surava a l'aire.
    assert.deepEqual(mon.GENT.filter((g) => g.llit === false).map((g) => `${g.x},${g.z}`), []);
  });

  test('el que penja de la paret és enganxat a una paret', () => {
    const parets = col.generaParets();
    for (const m of MOBLES.filter((mm) => DE_PARET.has(mm.t))) {
      const dist = Math.min(...parets.map((p) => Math.max(Math.abs(m.x - p.x) - p.ample / 2, Math.abs(m.z - p.z) - p.fons / 2)));
      assert.ok(dist > 0 && dist < 0.13, `${m.t} a (${m.x}, ${m.z}) és a ${dist.toFixed(2)} m de la paret`);
    }
  });

  test('cap moble alt no tapa una finestra', () => {
    const mal = [];
    for (const m of MOBLES.filter((mm) => ALTES.has(mm.t))) {
      const c = caixaMoble(m);
      for (const f of planta.finestres) {
        const finestra = { x: f.x, z: f.z, ample: Math.abs(Math.sin(f.gir)) > 0.7 ? 1.2 : 1.9, fons: Math.abs(Math.sin(f.gir)) > 0.7 ? 1.9 : 1.2 };
        if (col.encavalca(finestra, c)) mal.push(`${m.t} (${m.x}, ${m.z}) davant de la finestra (${f.x}, ${f.z})`);
      }
    }
    assert.deepEqual(mal, []);
  });
});

describe('on neix cadascú', () => {
  test('a la seva sala, en un lloc lliure i amb el pas net', () => {
    const reserva = col.espaisReservats();
    for (const [rol, i] of Object.entries(mon.INICI)) {
      assert.equal(mon.zonaDe(i.x, i.z)?.id, SALA_DE[rol], `${rol} neix a la seva sala`);
      assert.ok(col.lliure(i.x, i.z, col.generaParets(), cossos()), `${rol} no neix dins de res`);
      const jo = { x: i.x, z: i.z, ample: 0.9, fons: 0.9 };
      for (const r of reserva) assert.ok(!col.encavalca(r, jo), `${rol} neix a ${r.motiu}`);
      for (const c of cossos()) assert.ok(Math.hypot(c.x - i.x, c.z - i.z) > 1.2, `${rol} té un moble o algú a tocar (${c.x}, ${c.z})`);
    }
  });

  test('a prop de l\'acció: cap llit a més de 80 m caminant, i menys camí que abans', () => {
    for (const [rol, i] of Object.entries(mon.INICI)) {
      const { dist, pas } = inunda(i.x, i.z, cossos());
      let suma = 0;
      let n = 0;
      for (const [x, z] of Object.values(mon.LLITS_NIT).flat()) {
        // Es mira als peus del llit, que és on es posa qui hi va.
        const c = `${Math.round(x / pas)},${Math.round((z + 2) / pas)}`;
        assert.ok(dist.has(c), `${rol} no pot arribar al llit (${x}, ${z})`);
        const d = dist.get(c);
        assert.ok(d < 80, `${rol} té el llit (${x}, ${z}) a ${d} m`);
        suma += d;
        n++;
      }
      // L'entrada és la punta sud de la planta: des de la seva porta, la
      // mitjana no pot baixar gaire de 46. Abans (nàixer al fons de la sala)
      // era de 48 per a comunicació i de 40-42 per als altres tres.
      const sostre = rol === 'comunicacio' ? 49 : 41; // 23/10: més llits
      assert.ok(suma / n < sostre, `${rol}: ${(suma / n).toFixed(1)} m de mitjana fins a un llit`);
    }
  });

  test('es pot arribar a tots els llits de la nit des de tots els inicis, amb el mobiliari posat', () => {
    // Si un moble tanqués un passadís, aquesta és la que salta.
    const { dist, pas } = inunda(mon.INICI.comunicacio.x, mon.INICI.comunicacio.z, cossos());
    for (const [x, z] of Object.values(mon.LLITS_NIT).flat()) {
      const costats = [[x - 1.2, z], [x + 1.2, z], [x, z + 2]];
      assert.ok(
        costats.some(([a, b]) => dist.has(`${Math.round(a / pas)},${Math.round(b / pas)}`)),
        `al llit (${x}, ${z}) no s'hi pot acostar ningú`,
      );
    }
  });
});
