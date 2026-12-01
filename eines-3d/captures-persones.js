/* ==========================================================================
   CAPTURES I MESURA — la gent, abans i després del model
   --------------------------------------------------------------------------
   Germà petit de `captures.js`, que mira l'ARQUITECTURA. Aquest mira les
   PERSONES, i per això les vistes no són sales: són gent.

   Tres diferències que importen:

   1. DUES VISTES SEGUEIXEN ALGÚ QUE ES MOU. Qui camina pels passadissos no
      és mai al mateix lloc (la posició surt del rellotge), de manera que una
      càmera fixa el captura d'esquena, de lluny o gens. Les vistes de tipus
      `segueix` busquen la persona a l'escena en el moment de disparar i hi
      planten la càmera al davant, a la distància que es demani. Així l'abans
      i el després miren la MATEIXA cosa encara que no sigui al mateix metre.

   2. ES MESURA DUES VEGADES. Una al mateix lloc que `captures.js` (el centre
      de l'encreuament, passadís avall) perquè les xifres es puguin comparar
      amb les de l'hospital, i una altra a la sala d'espera, que és on hi ha
      més gent a la vegada de tot el mapa. Si el model de persones costa
      car, es veurà allà i no al passadís.

   3. L'INVENTARI COMPTA FIGURES. Quantes malles té una persona és el número
      que decideix si el canvi val la pena: amb quaranta-sis persones a
      l'escena, cada malla que se'n treu es multiplica per quaranta-sis.

   Ús:  node eines-3d/captures-persones.js abans
        node eines-3d/captures-persones.js despres

   Surt a `eines-3d/captures/<etiqueta>-p<NN>-<vista>.png` i la mesura a
   `eines-3d/captures/<etiqueta>-persones.json`.
   ========================================================================== */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

// El DISPLAY heretat d'una sessió SSH morta deixa Chromium sense WebGL.
// Vegeu el comentari llarg de `captures.js`: aquí passa exactament igual.
if (process.env.DISPLAY) {
  console.log(`  (es treu DISPLAY=${process.env.DISPLAY}: apunta a una sessió morta)`);
  delete process.env.DISPLAY;
}

const B = 'http://127.0.0.1:4310';
const ETIQUETA = process.argv[2] || 'abans';
const DIR = path.join(__dirname, 'captures');
const AMPLE = 1280;
const ALT = 720;

/**
 * Les vistes. `gir` segueix el conveni del motor: 0 = nord, i la mirada és
 * (−sin gir, 0, −cos gir). `inc` positiu mira amunt.
 *
 *   tipus `fix`      — càmera a un punt i prou.
 *   tipus `segueix`  — es busca una persona a l'escena (`cerca`) i la càmera
 *                      se li posa al davant a `dist` metres, a l'alçada que
 *                      toqui per veure-li la cara.
 */
const VISTES = [
  { id: 'camina-cos', tipus: 'segueix', cerca: 'camina', dist: 3.4, inc: -0.04 },
  { id: 'camina-cara', tipus: 'segueix', cerca: 'camina', dist: 1.5, inc: 0.02 },
  { id: 'uci-vora-llit', x: -20.5, z: -23.6, gir: 0, inc: -0.06 },
  { id: 'uci-pacient', x: -27, z: -27.2, gir: 0, inc: -0.16 },
  { id: 'uci-pacient-prop', x: -27, z: -28.4, gir: 0, inc: -0.22 },
  { id: 'espera-asseguts', x: -8, z: 26.4, gir: Math.PI, inc: -0.12 },
  { id: 'espera-prop', x: -8, z: 27.3, gir: Math.PI, inc: -0.14 },
  { id: 'premsa', x: 0, z: 29.4, gir: Math.PI, inc: 0.0 },
  { id: 'prats', x: 26, z: -19.2, gir: Math.PI, inc: -0.02 },
  { id: 'sala-descans', x: 24.4, z: 6, gir: -Math.PI / 2, inc: -0.06 },
  { id: 'quirofan', x: 18, z: -26.4, gir: 0, inc: -0.03 },
  { id: 'coordinacio', x: -15, z: 8.6, gir: Math.PI, inc: -0.03 },
  { id: 'zelador-empeny', x: 11.6, z: -5, gir: -Math.PI / 2, inc: -0.03 },
  { id: 'recolzat', x: -29.4, z: 27, gir: Math.PI / 2, inc: -0.03 },
];

/** On es mesuren les imatges per segon i per què. */
const MESURES = [
  // El mateix punt que `captures.js`: així les dues eines es poden comparar.
  { id: 'encreuament', x: 0, z: 0, gir: -Math.PI / 2, inc: 0 },
  // La sala d'espera: catorze persones a la vista, el pitjor cas de gent.
  { id: 'espera', x: -8, z: 24, gir: Math.PI, inc: 0 },
];

const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

async function creaSala() {
  const r = await fetch(`${B}/api/nit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ segons_ronda: 900, rondes: 3 }),
  });
  const j = await r.json();
  if (!j.codi) throw new Error(`el servidor no ha donat codi: ${JSON.stringify(j)}`);
  return j.codi;
}

async function ambReintents(fes, intents = 4) {
  for (let i = 1; i <= intents; i++) {
    try {
      return await fes();
    } catch (e) {
      console.log(`  intent ${i}/${intents} fallit: ${String(e.message || e).slice(0, 160)}`);
      if (i === intents) throw e;
      await dorm(30000);
    }
  }
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  await ambReintents(tanda);
})();

async function tanda() {
  const codi = await creaSala();
  console.log(`sala ${codi} · etiqueta ${ETIQUETA}`);

  const navegador = await chromium.launch({
    args: ['--force-device-scale-factor=1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const ctx = await navegador.newContext({
    viewport: { width: AMPLE, height: ALT },
    locale: 'ca-ES',
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });
  /* L'ABANS, SENSE MOURE CAP FITXER DE LLOC.
   *
   * Per comparar amb honestedat cal la MATEIXA escena amb la gent de
   * capses, i treure el `.glb` de `public/model/` trencaria qualsevol altra
   * prova que corri alhora. Aquí se li nega la descàrrega només a aquesta
   * pestanya: `persones3d.js` ja té previst que el fitxer no arribi i es
   * queda amb les capses de sempre, que és exactament el camí que ha de
   * funcionar el dia que el model falli de debò.
   *
   *   CV_SENSE_MODEL=1 node eines-3d/captures-persones.js abans
   */
  if (process.env.CV_SENSE_MODEL) {
    console.log('  (sense model: la gent es dibuixa amb les capses)');
    await ctx.route('**/persones.glb', (r) => r.abort());
  }
  await ctx.addInitScript(() => {
    localStorage.setItem('codi-vermell-cine', 'nit-2026-10');
    localStorage.setItem('codi-vermell-tutorial', 'fet');
    localStorage.setItem('codi-vermell-tutorial-nit', 'nit-2026-10d');
    localStorage.setItem('codi-vermell-veu', 'no');
  });
  const pag = await ctx.newPage();
  const errors = [];
  pag.on('pageerror', (e) => errors.push(String(e).slice(0, 220)));
  pag.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 220)}`);
  });

  try {
    await pag.goto(`${B}/nit.html?sala=${codi}&rol=logistica&nom=Pau`, { waitUntil: 'domcontentloaded' });
    await pag.waitForSelector('.cv-menu', { timeout: 60000 });
    if (await pag.locator('[data-fes="entra"]').count()) {
      await pag.click('[data-fes="entra"]').catch(() => {});
    }
    await pag.waitForSelector('[data-fes="comenca"]', { timeout: 60000 });
    await pag.click('[data-fes="comenca"]').catch(async () => {
      await pag.evaluate(() => window.__MENU?.comenca?.());
    });
    await pag.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 240000 });
    console.log('  motor en marxa');
    await pag.keyboard.press('KeyH').catch(() => {});
    await dorm(12000);

    /* ----------------------------------------------------------- inventari
     * El número que mana: malles per persona. Es compta una figura de debò
     * de l'escena, no una de feta a posta per comptar-la. */
    const inventari = await pag.evaluate(() => {
      const m = window.__NIT.motor;
      const i = m.render.info;
      let malles = 0;
      m.escena.traverse((o) => {
        if (o.isMesh) malles++;
      });
      const gent = m.gent?.gent || [];
      const compta = (o) => {
        let n = 0;
        o.traverse((x) => {
          if (x.isMesh) n++;
        });
        return n;
      };
      // Una de cada mena, que no totes porten el mateix: el metge hi suma
      // bata, solapes i estetoscopi i el familiar no porta res.
      const mostra = {};
      for (const p of gent) {
        const arrel = p.grup;
        const clau = p.ruta ? 'camina' : arrel.children.length > 1 ? 'figura' : 'figura';
        if (!mostra[clau]) mostra[clau] = compta(arrel);
      }
      return {
        malles,
        persones: gent.length,
        mallesPerFigura: mostra,
        mallesDeGent: gent.reduce((s, p) => s + compta(p.grup), 0),
        triangles: i.render.triangles,
        crides: i.render.calls,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        modelHospital: !!window.__HOSPITAL3D?.carregat,
        modelPersones: window.__PERSONES3D
          ? {
              carregat: window.__PERSONES3D.carregat,
              peces: window.__PERSONES3D.peces,
              ms: window.__PERSONES3D.ms,
              tard: window.__PERSONES3D.tard,
              error: window.__PERSONES3D.error,
            }
          : null,
      };
    });
    console.log('  inventari', JSON.stringify(inventari));

    /* ------------------------------------------------------------ captures */
    await pag.addStyleTag({ content: '.nit-clica{display:none!important}' });

    let n = 0;
    for (const v of VISTES) {
      n++;
      const col = await pag.evaluate(
        ([v]) => {
          const m = window.__NIT.motor;
          for (const p of m.portes) {
            p.oberta = false;
            p.obertura = 0;
            p.angle = 0;
            const pivot = m.meshPortes.get(p.id);
            if (pivot) pivot.rotation.y = 0;
          }
          // Qui s'hagi congelat a la vista anterior, torna a caminar.
          for (const p of m.gent?.gent || []) {
            if (p.__ruta) {
              p.ruta = p.__ruta;
              p.__ruta = null;
            }
          }
          if (v.tipus === 'segueix') {
            // Qui camina: es tria el que tingui ruta i sigui més a prop del
            // centre del mapa, que és el que de segur queda dins d'un
            // passadís i no mig dins d'una porta.
            const gent = (m.gent?.gent || []).filter((p) => p.ruta);
            if (!gent.length) return null;
            gent.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
            const p = gent[0];
            /* I SE'L CONGELA. La primera versió no ho feia i les dues vistes
               de gent caminant van sortir totes dues amb el passadís buit:
               entre col·locar la càmera i disparar hi ha 2,6 s d'espera (que
               calen: amb dibuix per programari, mig segon és un fotograma a
               mig fer) i en aquest temps la persona fa tres metres i se'n va
               de la imatge. Treure-li la ruta l'atura on és, amb el pas a
               mitges, que és justament la postura que s'ha de mirar. */
            p.__ruta = p.ruta;
            p.ruta = null;
            // La persona MIRA cap a `p.gir` amb el conveni del motor. Per
            // tenir-la de cara, la càmera es posa en aquella direcció i mira
            // cap enrere: gir de càmera = p.gir + π.
            const dir = { x: -Math.sin(p.gir), z: -Math.cos(p.gir) };
            m.situa(p.x + dir.x * v.dist, p.z + dir.z * v.dist, p.gir + Math.PI);
            m.inclinacio = v.inc || 0;
            return { x: +p.x.toFixed(2), z: +p.z.toFixed(2) };
          }
          m.situa(v.x, v.z, v.gir);
          m.inclinacio = v.inc || 0;
          return { x: v.x, z: v.z };
        },
        [v],
      );
      await dorm(2600);
      const nom = `${ETIQUETA}-p${String(n).padStart(2, '0')}-${v.id}.png`;
      await pag.screenshot({ path: path.join(DIR, nom) });
      console.log(`  ${v.id}${col ? ` (${col.x}, ${col.z})` : ' — NO S\'HA TROBAT NINGÚ'}`);
    }

    /* --------------------------------------------------------------- mesura */
    const mesures = {};
    for (const m of MESURES) {
      await pag.evaluate(
        ([v]) => {
          const mo = window.__NIT.motor;
          // Tothom torna a caminar: la mesura s'ha de fer amb el joc tal com
          // és, no amb mitja plantilla aturada per a les captures.
          for (const p of mo.gent?.gent || []) {
            if (p.__ruta) {
              p.ruta = p.__ruta;
              p.__ruta = null;
            }
          }
          mo.situa(v.x, v.z, v.gir);
          mo.inclinacio = v.inc;
        },
        [m],
      );
      await dorm(3000);
      mesures[m.id] = await pag.evaluate(async () => {
        const mo = window.__NIT.motor;
        let n = 0;
        const t0 = performance.now();
        await new Promise((fi) => {
          const tic = () => {
            n++;
            if (performance.now() - t0 > 8000) return fi();
            requestAnimationFrame(tic);
          };
          requestAnimationFrame(tic);
        });
        const segons = (performance.now() - t0) / 1000;
        return {
          fps: +(n / segons).toFixed(2),
          fotogrames: n,
          segons: +segons.toFixed(2),
          triangles: mo.render.info.render.triangles,
          crides: mo.render.info.render.calls,
        };
      });
      console.log(`  mesura ${m.id}`, JSON.stringify(mesures[m.id]));
    }

    fs.writeFileSync(
      path.join(DIR, `${ETIQUETA}-persones.json`),
      JSON.stringify({ etiqueta: ETIQUETA, quan: new Date().toISOString(), inventari, mesures, errors }, null, 2),
    );
  } finally {
    await ctx.close().catch(() => {});
    await navegador.close().catch(() => {});
  }
  if (errors.length) console.log('  ERRORS A LA PÀGINA:\n   ', errors.slice(0, 8).join('\n    '));
  console.log(`fet: ${DIR}/${ETIQUETA}-p*.png`);
}
