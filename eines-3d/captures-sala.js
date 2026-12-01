'use strict';
// Captures de la sala de reunions al portàtil (Chromium per D3D11) i fps.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const ETIQUETA = process.argv[2] || 'abans';
const B = process.argv[3] || 'http://127.0.0.1:4358';
const DIR = path.join(__dirname, 'captures');
const ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--force-device-scale-factor=1'];
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
const FPS = (ms) => new Promise((fi) => { let n = 0; const t0 = performance.now(); const tic = () => { n++; if (performance.now() - t0 > ms) return fi(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); requestAnimationFrame(tic); }; requestAnimationFrame(tic); });
(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const nav = await chromium.launch({ args: ARGS });
  const out = { etiqueta: ETIQUETA, errors: [] };
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    const ctx = await nav.newContext({ viewport: { width: w, height: h }, locale: 'ca-ES', colorScheme: 'dark' });
    const pr = await ctx.newPage();
    pr.on('pageerror', (e) => out.errors.push(String(e).slice(0, 240)));
    pr.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning') out.errors.push(t.slice(0, 240)); if (/\[reunio3d\]/.test(t)) console.log('   ', t.slice(0, 200)); });
    await pr.goto(`${B}/reunio-prova.html`, { waitUntil: 'domcontentloaded' });
    await dorm(7000);
    await pr.screenshot({ path: path.join(DIR, `${ETIQUETA}-reunio-${w}.png`) });
    await dorm(3000);
    await pr.screenshot({ path: path.join(DIR, `${ETIQUETA}-reunio-${w}-b.png`) });
    out['fps' + w] = await pr.evaluate(FPS, 5000);
    out.reunio = await pr.evaluate(() => window.__REUNIO3D || null);
    out.gpu = await pr.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); const d = c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; });
    console.log(`  ${w}: fps ${out['fps' + w]}`);
    await ctx.close();
  }
  await nav.close();
  fs.writeFileSync(path.join(DIR, `${ETIQUETA}-sala.json`), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
