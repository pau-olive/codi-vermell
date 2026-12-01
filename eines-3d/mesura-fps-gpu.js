/* FPS REALS per preset de qualitat (baix, mig, alt, ultra, ultra+) amb GPU real (ANGLE/D3D11 a Windows).
   Ús (a l'arrel del repo, amb el servidor ja en marxa o sense):  node eines-3d/mesura-fps-gpu.js [etiqueta] [ample] [alt]
   Vistes: passadis, sala de pacients amb 4 zombis, passadis amb zombi de prop. Mesura els fps del bucle del navegador
   (rAF, sense limit de 60 ni vsync) i els ms/fotograma amb gl.finish(). Surt a eines-3d/captures/<etiqueta>/fps.json + PNG. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process');
delete process.env.DISPLAY;
const { chromium } = require(path.join(__dirname, '..', 'node_modules', 'playwright'));
const ETIQ = process.argv[2] || 'fps-gpu', AMPLE = +(process.argv[3] || 1600), ALT = +(process.argv[4] || 900);
const PORT = 4425, BASE = `http://127.0.0.1:${PORT}`;
const PRESETS = (process.env.PRESETS || 'baix,mig,alt,ultra,ultra+').split(',');
const DIR = path.join(__dirname, 'captures', ETIQ); fs.mkdirSync(DIR, { recursive: true });
const VISTES = [
  { id: 'passadis', x: -30, z: 0, gir: -Math.PI / 2, inc: -0.02 },
  { id: 'sala-pacients-zombis', x: -20, z: -24, gir: Math.PI * 0.5, inc: -0.05, zombis: [[-23.4, -24], [-25, -23], [-25, -25.5], [-27, -24.2]] },
  { id: 'passadis-zombi-prop', x: -30, z: 0, gir: -Math.PI / 2, inc: -0.04, zombis: [[-26.6, 0.15]] },
  // 23/10: la nit 4 arriba a 7 zombis normals + el zero amb bales infinites; amb la mà i la pistola a la càmera.
  { id: 'sala-8-zombis-ma', x: -20, z: -24, gir: Math.PI * 0.5, inc: -0.05, ma: true, zombis: [[-23.4, -24], [-25, -23], [-25, -25.5], [-27, -24.2], [-24, -22], [-26, -22.5], [-23, -26.2], [-28, -23.4]] },
];
(async () => {
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, CV_PORT: String(PORT), CV_MODE: 'local' }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const win = process.platform === 'win32';
  const b = await chromium.launch({ args: [...(win ? ['--use-angle=d3d11', '--enable-gpu-rasterization'] : ['--use-gl=egl', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: AMPLE, height: ALT } });
  await ctx.addInitScript(() => {
    localStorage.setItem('codi-vermell-qualitat', JSON.stringify({ preset: 'alt', propis: {} }));
    localStorage.setItem('codi-vermell-cine', 'nit-2026-10'); localStorage.setItem('codi-vermell-tutorial', 'fet');
  });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/nit-prova.html?cine=1&nit=3000`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__NIT && window.__NIT.motor && window.__NIT.motor.post, null, { timeout: 180000 });
  await p.waitForTimeout(6000);
  await p.evaluate(() => {
    const Z = window.__NIT.zombis; const orig = Z.actualitza.bind(Z);
    Z.actualitza = (v) => orig({ ...v, zombis: (window.__zz || []).map(([x, z], i) => ({ id: 'zz' + i, x, z, vida: 10, vidaMax: 10, estat: 'persegueix' })), pistoles: [] });
  });
  const entorn = await p.evaluate(() => ({ gpu: window.__NIT.motor.post.gpu, dedicada: window.Qualitat.gpuDedicada, renderer: (() => { const g = document.createElement('canvas').getContext('webgl'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })() }));
  console.log('entorn', JSON.stringify(entorn));
  const res = [];
  for (const v of VISTES) for (const nom of PRESETS) {
    await p.evaluate(([nom, v]) => {
      window.Qualitat.preset(nom); window.Qualitat.set({ auto: false, fps: 0 });
      const m = window.__NIT.motor; m.camera.position.set(v.x, 1.7, v.z); m.gir = v.gir; m.inclinacio = v.inc; window.__zz = v.zombis || []; window.__NIT.zombis.mostraMà(!!v.ma);
    }, [nom, v]);
    await p.waitForTimeout(5000);
    const m = await p.evaluate(async () => {
      const mo = window.__NIT.motor, r = mo.render, gl = r.getContext();
      let n = 0; const t0 = performance.now(); const tick = []; 
      await new Promise((res) => { let ult = t0; const f = (t) => { n++; tick.push(t - ult); ult = t; if (t - t0 > 6000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      const dur = (performance.now() - t0) / 1000; tick.sort((a, b) => a - b);
      const i = r.info;
      return { fps: +(n / dur).toFixed(1), p1_fps: +(1000 / tick[Math.floor(tick.length * 0.99)]).toFixed(1), calls: i.render.calls, tri: i.render.triangles, ratio: +r.getPixelRatio().toFixed(2), ombra: r.shadowMap.enabled ? r.shadowMap.type : 'cap' };
    });
    await p.screenshot({ path: path.join(DIR, `${v.id}-${nom.replace('+', 'plus')}.png`) });
    res.push({ vista: v.id, preset: nom, ...m }); console.log(v.id.padEnd(22), nom.padEnd(6), JSON.stringify(m));
  }
  fs.writeFileSync(path.join(DIR, 'fps.json'), JSON.stringify({ entorn, ample: AMPLE, alt: ALT, res, errors }, null, 1));
  await b.close(); srv.kill(); process.exit(0);
})().catch((e) => { console.error('FALLA', e); process.exit(2); });
