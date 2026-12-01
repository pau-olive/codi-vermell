/* Prova visual i de rendiment dels presets grafics (baix, mig, alt, ultra, ultra+).
   Ús: node eines-3d/prova-ultra.js [etiqueta] [url-base] [ample] [alt]
   Fa captures de la MATEIXA vista a cada preset (passadis fosc, sala de pacients, zombi de
   prop amb llanterna), mesura crides/triangles/ms per fotograma i canvia presets en calent
   mirant que no hi hagi errors a la consola. Amb swiftshader els ms absoluts no valen; la
   proporcio entre presets, si. Amb --gpu no es força el programari (maquina amb GPU real). */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
delete process.env.DISPLAY;
let chromium;
for (const m of [path.join(__dirname, '..', 'node_modules', 'playwright'), 'playwright', 'playwright-core']) { try { ({ chromium } = require(m)); break; } catch { /* seguent */ } }

const ETIQ = process.argv[2] || 'ultra';
const BASE = process.argv[3] || 'http://127.0.0.1:4421';
const AMPLE = Number(process.argv[4] || 960);
const ALT = Number(process.argv[5] || 540);
const GPU = process.argv.includes('--gpu');
const PRESETS = (process.env.PRESETS || 'baix,mig,alt,ultra,ultra+').split(',');
const DIR = path.join(__dirname, 'captures', ETIQ);
fs.mkdirSync(DIR, { recursive: true });

const TOTES = [
  { id: 'passadis', x: -30, z: 0, gir: -Math.PI / 2, inc: -0.02 },
  { id: 'sala-uci', x: -20, z: -24, gir: Math.PI * 0.5, inc: -0.05 },
  { id: 'zombi-prop', x: -30, z: 0, gir: -Math.PI / 2, inc: -0.04, zombi: { x: -26.6, z: 0.15 } },
];
const VISTES = process.env.VISTES ? TOTES.filter((v) => process.env.VISTES.split(',').includes(v.id)) : TOTES;

(async () => {
  const args = GPU || process.env.CHANNEL ? ['--no-sandbox', '--ignore-gpu-blocklist'] : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'];
  const b = await chromium.launch({ args, ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}) });
  const ctx = await b.newContext({ viewport: { width: 320, height: 180 }, reducedMotion: 'no-preference' });
  await ctx.addInitScript(() => {
    localStorage.setItem('codi-vermell-qualitat', JSON.stringify({ preset: 'alt', propis: {} })); // sense autodeteccio
    localStorage.setItem('codi-vermell-cine', 'nit-2026-10');
    localStorage.setItem('codi-vermell-tutorial', 'fet');
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 220)));
  p.on('console', (m) => { if (m.type() === 'error' && !/404|favicon/.test(m.text())) errors.push(m.text().slice(0, 220)); });
  await p.goto(`${BASE}/nit-prova.html?cine=1&nit=3000`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__NIT && window.__NIT.motor && window.__NIT.motor.post, null, { timeout: 180000 });
  await p.waitForTimeout(8000);
  await p.evaluate(() => {
    const Z = window.__NIT.zombis;
    const orig = Z.actualitza.bind(Z);
    Z.actualitza = (v) => orig({ ...v, zombis: window.__zz ? [{ id: 'zz', x: window.__zz.x, z: window.__zz.z, vida: 10, vidaMax: 10, estat: 'persegueix' }] : [], pistoles: [] });
  });
  const info = await p.evaluate(() => ({ gpu: window.__NIT.motor.post.gpu, dedicada: window.Qualitat.gpuDedicada, nativeAA: window.__NIT.motor.post.nativeAA, fase: window.__NIT.fase }));
  console.log('entorn', JSON.stringify(info));
  const res = [];

  const posa = (v) => p.evaluate((v) => {
    const m = window.__NIT.motor;
    m.camera.position.set(v.x, 1.7, v.z);
    m.gir = v.gir; m.inclinacio = v.inc;
    window.__zz = v.zombi || null;
  }, v);

  const canvia = async (nom) => {
    await p.evaluate((nom) => { window.Qualitat.preset(nom); window.Qualitat.set({ auto: false, fps: 0 }); }, nom);
    // els addons s'importen en calent: amb el programari saturat triguen minuts, a la GPU, ms
    await p.waitForFunction(() => { const po = window.__NIT.motor.post; return !po.carregant && (!po.efectes(po.q).actiu || !!po.composer); }, null, { timeout: 600000, polling: 1000 });
  };

  for (const v of VISTES) {
    await posa(v);
    for (const nom of PRESETS) {
      await canvia(nom);
      await posa(v);
      await p.setViewportSize({ width: AMPLE, height: ALT });
      await p.evaluate(() => { for (const e of document.querySelectorAll("body *")) if (!e.children.length && /CLICA PER MOURE/i.test(e.textContent || "")) e.style.display = "none"; });
      await p.waitForTimeout(v.zombi ? 9000 : 6000);
      const m = await p.evaluate(async () => {
        const mo = window.__NIT.motor;
        const r = mo.render;
        const gl = r.getContext();
        const un = () => { if (!mo.post.render(0.016)) r.render(mo.escena, mo.camera); gl.finish(); };
        un(); un();
        const t0 = performance.now();
        const N = 4;
        for (let i = 0; i < N; i++) un();
        const ms = (performance.now() - t0) / N;
        const i = r.info;
        return { ms: +ms.toFixed(0), calls: i.render.calls, tri: i.render.triangles, ratio: +r.getPixelRatio().toFixed(2), post: !!mo.post.composer,
          pasos: mo.post.composer ? mo.post.composer.passes.length : 0, geo: i.memory.geometries, tex: i.memory.textures, llums: mo.escena.children.filter((o) => o.isLight).length + mo.piscina.length, ombra: r.shadowMap.enabled ? r.shadowMap.type : 'cap' };
      });
      const f = `${v.id}-${nom.replace('+', 'plus')}.png`;
      const ts = Date.now(); await p.screenshot({ path: path.join(DIR, f), timeout: 240000 }); m.msCaptura = Date.now() - ts;
      await p.setViewportSize({ width: 320, height: 180 });
      res.push({ vista: v.id, preset: nom, ...m });
      console.log(v.id.padEnd(11), nom.padEnd(7), JSON.stringify(m));
    }
  }

  // Canvis en calent: tots els salts, i cada efecte per separat. No ha de petar res.
  const seq = ['ultra+', 'baix', 'ultra', 'mig', 'ultra+', 'alt', 'ultra', 'baix'];
  const sols = [{ ao: true }, { bloom: true }, { dof: 1 }, { boiraVol: 1 }, { antialias: 'fxaa', ao: false }, { antialias: 'msaa', tonemapping: 'agx' }, { ombraTipus: 'vsm', ombres: 'reals' }, { texturaMida: 4096 }, { texturaMida: 512 }];
  await posa(VISTES[0]);
  for (const nom of seq) {
    await p.evaluate((nom) => window.Qualitat.preset(nom), nom);
    await p.waitForTimeout(2500);
  }
  await p.evaluate(() => window.Qualitat.preset('mig'));
  await p.waitForTimeout(1500);
  for (const o of sols) {
    await p.evaluate((o) => window.Qualitat.set(o), o);
    await p.waitForTimeout(2500);
  }
  console.log('errors:', JSON.stringify(errors.slice(0, 10)), `(${errors.length})`);
  fs.writeFileSync(path.join(DIR, 'mesures.json'), JSON.stringify({ info, res, errors }, null, 1));
  await b.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error('FALLA', e); process.exit(2); });
