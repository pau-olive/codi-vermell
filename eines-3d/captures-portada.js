/* Captures de la portada (menu) amb GPU real. Us: node eines-3d/captures-portada.js <etiqueta> [preset]
   Surt a eines-3d/captures/<etiqueta>/portada-<w>x<h>-<n>.png */
"use strict";
const fs = require("node:fs"), path = require("node:path"), { spawn } = require("node:child_process");
delete process.env.DISPLAY;
const { chromium } = require(path.join(__dirname, "..", "node_modules", "playwright"));
const ETIQ = process.argv[2] || "portada", PRESET = process.argv[3] || "alt";
const PORT = 4431, BASE = `http://127.0.0.1:${PORT}`;
const DIR = path.join(__dirname, "captures", ETIQ); fs.mkdirSync(DIR, { recursive: true });
(async () => {
  const srv = spawn(process.execPath, ["server/index.js"], { cwd: path.join(__dirname, ".."), env: { ...process.env, CV_PORT: String(PORT), CV_MODE: "local" }, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + "/"); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const win = process.platform === "win32";
  const b = await chromium.launch({ args: [...(win ? ["--use-angle=d3d11", "--enable-gpu-rasterization"] : ["--use-gl=egl", "--enable-unsafe-swiftshader"]), "--ignore-gpu-blocklist", "--no-sandbox"] });
  const log = [];
  for (const [w, h] of [[1920, 1080], [1366, 768]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript((preset) => {
      localStorage.setItem("codi-vermell-qualitat", JSON.stringify({ preset, propis: {} }));
      localStorage.setItem("codi-vermell-cine", "nit-2026-10"); localStorage.setItem("codi-vermell-tutorial", "fet");
    }, PRESET);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => log.push(`${w}: pageerror ${String(e).slice(0, 200)}`));
    p.on("console", (m) => { if (m.type() === "error") log.push(`${w}: console ${m.text().slice(0, 200)}`); });
    await p.goto(BASE + "/", { waitUntil: "load" });
    await p.waitForSelector(".marca-codi", { timeout: 20000 });
    for (const [i, t] of [1500, 4000, 7000].entries()) {
      await p.waitForTimeout(i ? t - [1500, 4000, 7000][i - 1] : t);
      await p.screenshot({ path: path.join(DIR, `portada-${w}x${h}-${i}.jpg`), type: "jpeg", quality: 90 });
    }
    await p.keyboard.press("ArrowDown"); await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(DIR, `portada-${w}x${h}-sel.jpg`), type: "jpeg", quality: 90 });
    await p.keyboard.press("Enter"); await p.waitForTimeout(700); // Unir-se a una sala
    await p.screenshot({ path: path.join(DIR, `portada-${w}x${h}-sala.jpg`), type: "jpeg", quality: 90 });
    await ctx.close();
  }
  fs.writeFileSync(path.join(DIR, "log.txt"), log.join("\n"));
  await b.close(); srv.kill(); process.exit(0);
})().catch((e) => { console.error("FALLA", e); process.exit(2); });
