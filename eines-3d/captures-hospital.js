/* ==========================================================================
   CAPTURES AL PORTÀTIL — l'hospital modelat (i la gent i la reunió), amb la gràfica
   --------------------------------------------------------------------------
   Germà de `captures.js` i `captures-persones.js`, que es van escriure per
   a una màquina sense GPU (dibuix per programari, 2-3 imatges per segon). Aquest es fa
   córrer al PORTÀTIL AMB GPU, amb la RTX de debò i Chromium per D3D11: és on
   es veu el joc com el veurà qui hi jugui, i on la xifra d'imatges per segon
   vol dir alguna cosa.

   Fa tres tandes en una sola passada, amb les MATEIXES vistes cada vegada
   perquè l'abans i el després siguin comparables:

     1. ARQUITECTURA — sis vistes fixes de l'hospital (les de `captures.js`).
     2. GENT — algú caminant (de cos sencer i de cara, seguint-lo en viu i
        no congelat: el que es vol veure és el pas), un ferit al llit, la
        sala d'espera, la premsa i coordinació.
     3. REUNIÓ — `reunio-prova.html`, que munta la sala de reunions amb
        dades d'exemple sense haver de jugar una ronda sencera.

   I mesura imatges per segon a tres llocs: l'encreuament (tota la planta
   fins a la boira), la sala d'espera (on hi ha més gent) i la reunió.

   Ús (al portàtil, des de la carpeta del repo):
       node eines-3d/captures-hospital.js <etiqueta> [base]
   per omissió base = http://127.0.0.1:4357. Les imatges van a
   `eines-3d/captures/<etiqueta>-a<NN>-<vista>.png` i la mesura a
   `eines-3d/captures/<etiqueta>-asus.json`.
   ========================================================================== */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ETIQUETA = process.argv[2] || 'abans';
const B = process.argv[3] || process.env.CV_BASE || 'http://127.0.0.1:4357';
const DIR = path.join(__dirname, 'captures');
// Tercer argument opcional: només aquestes vistes (separades per comes), per
// iterar de pressa. Amb «fps» a la llista també es mesura; sense, no.
const NOMES = (process.argv[4] || process.env.CV_NOMES || '').split(',').filter(Boolean);
const AMPLE = 1280;
const ALT = 720;
// Els arguments que donen 60 fps al portàtil (vegeu la memòria del projecte):
// sense ells Chromium cau a programari i va a 11.
// `--force_high_performance_gpu`: sense ell, Chromium tria la gràfica Intel
// integrada (comprovat: «ANGLE (Intel...)») i no la RTX.
const ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--force-device-scale-factor=1', '--force_high_performance_gpu'];

const VISTES = [
  { id: 'passadis-central', x: -30, z: 0, gir: -Math.PI / 2, inc: 0 },
  { id: 'passadis-sostre', x: -30, z: 0, gir: -Math.PI / 2, inc: 0.42 },
  { id: 'uci', x: -20, z: -24, gir: Math.PI * 0.5, inc: -0.05 },
  { id: 'quirofan', x: 8, z: -27, gir: -Math.PI * 0.5, inc: 0 },
  { id: 'urgencies', x: -26, z: -9, gir: -Math.PI * 0.5, inc: 0 },
  { id: 'entrada', x: -2, z: 22, gir: Math.PI, inc: 0.08 },
  { id: 'porta-uci', x: -22, z: -13, gir: 0, inc: 0.1 },
  { id: 'entrada-retol', x: -14, z: 22, gir: Math.PI, inc: 0.25 },
  { id: 'porta-prop', x: -22, z: -16, gir: 0, inc: 0.05 },
  { id: 'magatzem', x: 20, z: -9, gir: Math.PI * 0.5, inc: 0 },
  { id: 'infermeria', x: 20, z: 9, gir: -Math.PI * 0.5, inc: 0 },
  { id: 'passadis-h3', x: 30, z: 18, gir: Math.PI / 2, inc: 0.05 },
  // Gent.
  { id: 'camina-cos', tipus: 'segueix', dist: 3.4, inc: -0.04 },
  { id: 'camina-cara', tipus: 'segueix', dist: 1.6, inc: 0.02 },
  { id: 'camina-costat', tipus: 'segueix', dist: 2.6, costat: true, inc: -0.06 },
  { id: 'uci-pacient-prop', x: -27, z: -28.4, gir: 0, inc: -0.22 },
  { id: 'espera-asseguts', x: -8, z: 26.4, gir: Math.PI, inc: -0.12 },
  { id: 'premsa', x: 0, z: 29.4, gir: Math.PI, inc: 0.0 },
  { id: 'coordinacio', x: -15, z: 8.6, gir: Math.PI, inc: -0.03 },
];

const MESURES = [
  { id: 'encreuament', x: 0, z: 0, gir: -Math.PI / 2, inc: 0 },
  { id: 'espera', x: -8, z: 24, gir: Math.PI, inc: 0 },
];

const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

/** Imatges per segon de debò: el que passa per pantalla en `ms`. */
const FPS = (ms) =>
  new Promise((fi) => {
    let n = 0;
    const t0 = performance.now();
    const tic = () => {
      n++;
      if (performance.now() - t0 > ms) return fi(+(n / ((performance.now() - t0) / 1000)).toFixed(1));
      requestAnimationFrame(tic);
    };
    requestAnimationFrame(tic);
  });

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const r = await fetch(`${B}/api/nit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ segons_ronda: 900, rondes: 3 }),
  });
  const codi = (await r.json()).codi;
  console.log(`sala ${codi} · etiqueta ${ETIQUETA} · ${B}`);

  const nav = await chromium.launch({ args: ARGS });
  const ctx = await nav.newContext({ viewport: { width: AMPLE, height: ALT }, locale: 'ca-ES', colorScheme: 'dark', reducedMotion: 'no-preference' });
  // La clau bona del tutorial és `codi-vermell-tutorial-nit`; amb l'antiga
  // (`codi-vermell-tutorial`) el joc es queda dins del tutorial fals.
  await ctx.addInitScript(() => {
    localStorage.setItem('codi-vermell-cine', 'nit-2026-10');
    localStorage.setItem('codi-vermell-tutorial-nit', 'nit-2026-10d');
    localStorage.setItem('codi-vermell-veu', 'no');
  });
  const pag = await ctx.newPage();
  const errors = [];
  pag.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
  pag.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error') errors.push(`console: ${t.slice(0, 240)}`);
    if (/\[(hospital3d|persones3d|reunio3d)\]/.test(t)) console.log('   ', t.slice(0, 200));
  });
  const sortida = { etiqueta: ETIQUETA, quan: new Date().toISOString(), fps: {}, errors };

  try {
    await pag.goto(`${B}/nit.html?sala=${codi}&rol=logistica&nom=Pau`, { waitUntil: 'domcontentloaded' });
    await pag.waitForSelector('.cv-menu', { timeout: 60000 });
    if (await pag.locator('[data-fes="entra"]').count()) await pag.click('[data-fes="entra"]').catch(() => {});
    await pag.waitForSelector('[data-fes="comenca"]', { timeout: 60000 });
    await pag.click('[data-fes="comenca"]').catch(() => {});
    await pag.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 120000 });
    await pag.keyboard.press('KeyH').catch(() => {});
    await dorm(6000);
    await pag.addStyleTag({ content: '.nit-clica{display:none!important}' });

    sortida.inventari = await pag.evaluate(() => {
      const m = window.__NIT.motor;
      const i = m.render.info;
      return {
        triangles: i.render.triangles,
        crides: i.render.calls,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        hospital: window.__HOSPITAL3D || null,
        persones: window.__PERSONES3D || null,
        pintor: (() => {
          const gl = m.render.getContext();
          const d = gl.getExtension('WEBGL_debug_renderer_info');
          return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?';
        })(),
      };
    });
    console.log('  inventari', JSON.stringify(sortida.inventari).slice(0, 400));

    let n = 0;
    for (const v of VISTES) {
      n++;
      if (NOMES.length && !NOMES.includes(v.id)) continue;
      const col = await pag.evaluate(([v]) => {
        const m = window.__NIT.motor;
        clearInterval(window.__segueix);
        for (const p of m.portes) {
          p.oberta = false; p.obertura = 0; p.angle = 0;
          const pivot = m.meshPortes.get(p.id);
          if (pivot) pivot.rotation.y = 0;
        }
        if (v.tipus === 'segueix') {
          // Es tria qui camina més a prop del centre (de segur dins d'un
          // passadís) i se'l SEGUEIX en viu: la càmera es recol·loca cada
          // 16 ms davant seu. Congelar-lo, com fa `captures-persones.js`,
          // amagaria justament el que es vol mirar: com camina.
          const gent = (m.gent?.gent || []).filter((p) => p.ruta);
          if (!gent.length) return null;
          gent.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
          const p = gent[0];
          const posa = () => {
            const a = p.gir + (v.costat ? Math.PI / 2 : 0);
            const dir = { x: -Math.sin(a), z: -Math.cos(a) };
            m.situa(p.x + dir.x * v.dist, p.z + dir.z * v.dist, a + Math.PI);
            m.inclinacio = v.inc || 0;
          };
          posa();
          window.__segueix = setInterval(posa, 16);
          return { x: +p.x.toFixed(2), z: +p.z.toFixed(2) };
        }
        m.situa(v.x, v.z, v.gir);
        m.inclinacio = v.inc || 0;
        return { x: v.x, z: v.z };
      }, [v]);
      await dorm(1500);
      const nom = `${ETIQUETA}-a${String(n).padStart(2, '0')}-${v.id}.png`;
      await pag.screenshot({ path: path.join(DIR, nom) });
      console.log(`  ${nom}${col ? '' : ' — NO S\'HA TROBAT NINGÚ'}`);
    }
    await pag.evaluate(() => clearInterval(window.__segueix));

    if (NOMES.length && !NOMES.includes('fps')) throw Object.assign(new Error('nomes'), { nomes: true });
    for (const m of MESURES) {
      await pag.evaluate(([v]) => {
        const mo = window.__NIT.motor;
        mo.situa(v.x, v.z, v.gir);
        mo.inclinacio = v.inc;
      }, [m]);
      await dorm(1500);
      sortida.fps[m.id] = await pag.evaluate(FPS, 5000);
      sortida.fps[m.id + '-crides'] = await pag.evaluate(() => window.__NIT.motor.render.info.render.calls);
      sortida.fps[m.id + '-triangles'] = await pag.evaluate(() => window.__NIT.motor.render.info.render.triangles);
      console.log(`  fps ${m.id}: ${sortida.fps[m.id]}`);
    }

    // La reunió, a la seva pàgina de proves.
    const pr = await ctx.newPage();
    pr.on('pageerror', (e) => errors.push('reunio: ' + String(e).slice(0, 240)));
    pr.on('console', (m) => {
      if (m.type() === 'error') errors.push(`reunio console: ${m.text().slice(0, 240)}`);
      if (/\[reunio3d\]/.test(m.text())) console.log('   ', m.text().slice(0, 200));
    });
    await pr.goto(`${B}/reunio-prova.html`, { waitUntil: 'domcontentloaded' });
    await dorm(6000);
    n++;
    await pr.screenshot({ path: path.join(DIR, `${ETIQUETA}-a${String(n).padStart(2, '0')}-reunio.png`) });
    await dorm(2500);
    n++;
    await pr.screenshot({ path: path.join(DIR, `${ETIQUETA}-a${String(n).padStart(2, '0')}-reunio-2.png`) });
    sortida.fps.reunio = await pr.evaluate(FPS, 5000);
    sortida.reunio = await pr.evaluate(() => window.__REUNIO3D || null);
    console.log(`  fps reunio: ${sortida.fps.reunio}`);
  } catch (e) {
    if (!e.nomes) throw e;
  } finally {
    fs.writeFileSync(path.join(DIR, `${ETIQUETA}-asus.json`), JSON.stringify(sortida, null, 2));
    await ctx.close().catch(() => {});
    await nav.close().catch(() => {});
  }
  if (errors.length) console.log('  ERRORS:\n   ', errors.slice(0, 10).join('\n    '));
  console.log('fet');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
