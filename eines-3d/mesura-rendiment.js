/* Mesura de rendiment: càrrega, draw calls, triangles, llums, memòria i fps.
   Ús: node eines-3d/mesura-rendiment.js <etiqueta> [url-base] [--gpu] */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
delete process.env.DISPLAY;
const { chromium } = require("playwright");
const ETIQ = process.argv[2] || "abans";
const BASE = process.argv[3] || "http://127.0.0.1:4391";
const AMPLE = 1280, ALT = 720;
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: AMPLE, height: ALT } });
  let bytes = 0; const peticions = [];
  p.on("response", async (r) => { try { const l = Number(r.headers()["content-length"] || 0); bytes += l; peticions.push([r.url().split("/").pop(), l]); } catch {} });
  const t0 = Date.now();
  await p.goto(`${BASE}/nit-prova.html?cine=1&nit=150&nit_n=2`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__NIT && window.__NIT.motor, null, { timeout: 120000 });
  const tMotor = Date.now() - t0;
  await p.waitForTimeout(6000);
  const m = await p.evaluate(async () => {
    const n = window.__NIT; const r = n.motor.render; const info = r.info;
    const out = { fase: n.fase, ratio: r.getPixelRatio(), cal: info.programs?.length };
    let fotos = 0; const t = performance.now();
    await new Promise((res) => { const f = () => { fotos++; if (performance.now() - t > 6000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    out.fps = fotos / ((performance.now() - t) / 1000);
    out.calls = info.render.calls; out.tri = info.render.triangles;
    out.geo = info.memory.geometries; out.tex = info.memory.textures;
    let llums = 0, malles = 0, zomb = 0; n.motor.escena.traverse((o) => { if (o.isLight) llums++; if (o.isMesh) malles++; });
    out.llums = llums; out.malles = malles;
    out.heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    return out;
  });
  const res = { etiqueta: ETIQ, carregaMotorMs: tMotor, bytesMB: +(bytes / 1048576).toFixed(1), ...m };
  console.log(JSON.stringify(res, null, 1));
  console.log(peticions.sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x.join(" ")).join("\n"));
  fs.mkdirSync(path.join(__dirname, "captures"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, `captures/${ETIQ}-rendiment.json`), JSON.stringify(res, null, 1));
  await p.screenshot({ path: path.join(__dirname, `captures/${ETIQ}-nit.png`) });
  await b.close();
})();
