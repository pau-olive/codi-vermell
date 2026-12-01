/* ==========================================================================
   CODI VERMELL — mesures de la banda sonora (Chromium real, àudio real)
   --------------------------------------------------------------------------
   Aixeca un servidor estàtic propi (public/ + tests/banda-prova.html; no
   toca cap port del joc), obre la pàgina amb autoplay permès, passa per
   totes les fases, situacions, rols, amenaces i stingers, i mesura la
   sortida de la música amb un AnalyserNode: RMS, pic, NaN, salts (clicks),
   centroide i empremta espectral en 24 bandes logarítmiques.

   Ús:  node tests/banda.prova.js              (escriu tests/so-resultats.json)
        node tests/banda.prova.js --servidor   (només serveix la pàgina per escoltar-la a mà)
   ========================================================================== */

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json' };

function servidor(port = 0) {
  const s = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const f = url === '/' || url === '/banda-prova.html' ? path.join(__dirname, 'banda-prova.html') : path.join(PUBLIC, path.normalize(url));
    if (!f.startsWith(PUBLIC) && !f.endsWith('banda-prova.html')) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, d) => {
      if (e) { res.writeHead(404); return res.end('no hi és'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(d);
    });
  });
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok(s)));
}

/** Instal·lat a la pàgina: mesura la sortida durant `ms`. */
const INSTAL_MESURA = () => {
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
  window.pausa = pausa;
  window.mesura = async (ms) => {
    const an = window.B.analitzador;
    const sr = window.B.ctx.sampleRate;
    const td = new Float32Array(an.fftSize);
    const fd = new Float32Array(an.frequencyBinCount);
    const NB = 24; const lo = 40; const hi = 12000;
    const edges = Array.from({ length: NB + 1 }, (_, i) => lo * (hi / lo) ** (i / NB));
    const bandes = new Array(NB).fill(0);
    let n = 0; let suma = 0; let pic = 0; let nan = 0; let salt = 0; let cent = 0; let centN = 0;
    const fi = Date.now() + ms;
    while (Date.now() < fi) {
      an.getFloatTimeDomainData(td); an.getFloatFrequencyData(fd);
      let s2 = 0;
      for (let i = 0; i < td.length; i++) {
        const v = td[i];
        if (!Number.isFinite(v)) { nan++; continue; }
        s2 += v * v; if (Math.abs(v) > pic) pic = Math.abs(v);
        if (i && Math.abs(v - td[i - 1]) > salt) salt = Math.abs(v - td[i - 1]);
      }
      suma += s2 / td.length; n++;
      let num = 0; let den = 0;
      for (let k = 1; k < fd.length; k++) {
        if (Number.isNaN(fd[k])) { nan++; continue; }
        const f = k * sr / an.fftSize;
        if (f < lo || f >= hi) continue;
        const mag = 10 ** (fd[k] / 20);
        let b = 0; while (b < NB - 1 && f >= edges[b + 1]) b++;
        bandes[b] += mag * mag; num += f * mag; den += mag;
      }
      if (den > 0) { cent += num / den; centN++; }
      await pausa(90);
    }
    const tot = bandes.reduce((a, b) => a + b, 0) || 1;
    return { rms: Math.sqrt(suma / Math.max(1, n)), pic, nan, salt, centroide: centN ? cent / centN : 0, bandes: bandes.map((b) => b / tot), finestres: n };
  };
  window.neteja = () => { const B = window.B; B.situacio(null); B.rol(null); B.amenaça(null); B.s.destacat = null; B.config.nomesCapes = null; };
};

const cos = (a, b) => {
  const aa = a.map(Math.sqrt); const bb = b.map(Math.sqrt); // arrel: compara forma, no potència
  const d = aa.reduce((s, v, i) => s + v * bb[i], 0);
  return 1 - d / (Math.hypot(...aa) * Math.hypot(...bb));
};
const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));

(async () => {
  if (process.argv.includes('--servidor')) {
    const s = await servidor(Number(process.env.PORT) || 4399);
    console.log(`Obre http://127.0.0.1:${s.address().port}/banda-prova.html`);
    return;
  }
  const srv = await servidor();
  const base = `http://127.0.0.1:${srv.address().port}/banda-prova.html`;
  const inici = Date.now();
  const R = { data: new Date().toISOString(), fases: [], situacions: [], rols: {}, amenaca: [], stingers: [], crossfade: {}, mute: {}, autoplay: {}, errors: [], resum: {} };
  const falles = [];
  const comprova = (cond, msg) => { if (!cond) { falles.push(msg); console.log('  FALLA:', msg); } };
  const errorsPagina = [];
  // El 404 del favicon i de situacions.js (si encara no existeix) no són errors de la música.
  const filtreConsola = (m) => {
    const url = m.location().url || '';
    if (m.type() === 'error' && !/favicon\.ico|situacions\.js/.test(url)) errorsPagina.push(`${m.text()} ${url}`);
  };

  /* ------------------------------------------------ autoplay (política per defecte) */
  {
    const nav = await chromium.launch();
    const pg = await nav.newPage();
    pg.on('pageerror', (e) => errorsPagina.push(`autoplay: ${e.message}`));
    pg.on('console', filtreConsola);
    await pg.goto(base);
    await pg.waitForFunction(() => window.B);
    const abans = await pg.evaluate(() => ({ motor: !!window.B.motor, ctx: !!window.B.ctx }));
    await pg.evaluate(() => window.B.fase('cinematica', { nit: 2 })); // demanat abans del gest
    await pg.mouse.click(5, 5);
    await pg.waitForFunction(() => window.B.motor, null, { timeout: 5000 });
    const despres = await pg.evaluate(() => ({ motor: !!window.B.motor, estat: window.B.ctx.state, fase: window.B.estat().fase, capaPad: window.B.motor.capaG.pad.gain.value }));
    R.autoplay = { abans, despres };
    comprova(!abans.motor && !abans.ctx, 'abans del gest no hi ha motor ni context');
    comprova(despres.motor && despres.estat === 'running', `després del gest el context corre (${despres.estat})`);
    comprova(despres.fase === 'cinematica-2', 'la fase demanada abans del gest s\'aplica en arrencar');
    await nav.close();
  }

  /* ------------------------------------------------ resta de proves (autoplay permès) */
  const nav = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const pg = await nav.newPage();
  pg.on('pageerror', (e) => errorsPagina.push(e.message));
  pg.on('console', filtreConsola);
  await pg.goto(base);
  await pg.waitForFunction(() => window.B);
  await pg.evaluate(INSTAL_MESURA);
  await pg.mouse.click(5, 5);
  await pg.waitForFunction(() => window.B.motor && window.B.ctx.state === 'running', null, { timeout: 5000 });
  await pg.evaluate(() => { window.B.config.xfade = 0.5; });

  const mesura = (ms) => pg.evaluate((m) => window.mesura(m), ms);
  const espera = (ms) => pg.evaluate((m) => window.pausa(m), ms);
  const neteja = () => pg.evaluate(() => window.neteja());
  const sona = (m, etiqueta, { minRms = 0.004 } = {}) => {
    comprova(m.rms > minRms, `${etiqueta}: silenci (RMS ${db(m.rms).toFixed(1)} dBFS)`);
    comprova(m.pic < 0.99, `${etiqueta}: clipping (pic ${m.pic.toFixed(3)})`);
    comprova(m.nan === 0, `${etiqueta}: ${m.nan} valors NaN`);
    comprova(m.salt < 0.6, `${etiqueta}: click/salt brusc (${m.salt.toFixed(3)})`);
  };
  const fila = (m) => ({ rmsDb: +db(m.rms).toFixed(1), pic: +m.pic.toFixed(3), salt: +m.salt.toFixed(3), nan: m.nan, centroideHz: Math.round(m.centroide) });

  // ---- 1. FASES
  console.log('Fases...');
  const FASES = [
    ['menu', 'menu', {}],
    ...[1, 2, 3, 4].map((n) => [`cinematica-${n}`, 'cinematica', { nit: n }]),
    ...[1, 2, 3, 4].map((n) => [`nit-${n}`, 'nit', { nit: n }]),
    ['resultats-0-morts', 'resultats', { nit: 2, morts: 0 }], ['resultats-3-morts', 'resultats', { nit: 2, morts: 3 }],
    ['final-victoria', 'final', { guanya: true }], ['final-derrota', 'final', { guanya: false }],
  ];
  const fasesM = {};
  for (const [etq, nom, o] of FASES) {
    await neteja();
    await pg.evaluate(([n, op]) => window.B.fase(n, op), [nom, o]);
    await espera(1300);
    const m = await mesura(1500);
    fasesM[etq] = m;
    R.fases.push({ fase: etq, ...fila(m) });
    sona(m, `fase ${etq}`);
  }
  comprova(fasesM['cinematica-4'].rms > fasesM['cinematica-1'].rms, 'la cinemàtica de la nit 4 sona més intensa que la de la nit 1');
  comprova(cos(fasesM['cinematica-1'].bandes, fasesM['cinematica-4'].bandes) > 0.005, 'cinemàtiques 1 i 4 amb la mateixa empremta');
  comprova(cos(fasesM['resultats-0-morts'].bandes, fasesM['resultats-3-morts'].bandes) > 0.005, 'resultats èpic i trist sonen igual');
  comprova(cos(fasesM['final-victoria'].bandes, fasesM['final-derrota'].bandes) > 0.005, 'victòria i derrota sonen igual');
  comprova(fasesM['nit-4'].rms > fasesM['nit-1'].rms, 'nit 4 (alerta) més intensa que nit 1 (calma)');

  // ---- 2. SITUACIONS (totes les de la taula + les del catàleg real)
  console.log('Situacions...');
  const ids = await pg.evaluate(async () => {
    const m = await import('./banda-sonora.js');
    const c = await window.B.carregaCataleg();
    return { taula: Object.keys(m.SITUACIONS), cataleg: c ? [...c.keys()] : [] };
  });
  R.catalegReal = ids.cataleg.length;
  const totes = [...new Set([...ids.taula, ...ids.cataleg])];
  await pg.evaluate(() => window.B.fase('nit', { nit: 2 }));
  await neteja(); await espera(1000);
  const base2 = await mesura(1200);
  const perTipus = {};
  for (const id of totes) {
    await neteja();
    await pg.evaluate(() => window.B.fase('nit', { nit: 2 }));
    await espera(500);
    const r = await pg.evaluate((i) => { const x = window.B.situacio(i); return { tipus: x.tipus, via: x.via }; }, id);
    await espera(300);
    const m = await mesura(1000);
    const dist = cos(base2.bandes, m.bandes);
    R.situacions.push({ id, ...r, ...fila(m), distBase: +dist.toFixed(4) });
    sona(m, `situació ${id}`);
    (perTipus[r.tipus] ||= []).push(dist);
  }
  for (const [t, ds] of Object.entries(perTipus)) {
    const mx = Math.max(...ds);
    comprova(mx > 0.0015 || t === 'neutre', `el tipus «${t}» no canvia gens la música respecte de la base (dist ${mx.toFixed(4)})`);
  }
  R.tipusSituacio = Object.fromEntries(Object.entries(perTipus).map(([t, ds]) => [t, { n: ds.length, distMax: +Math.max(...ds).toFixed(4) }]));

  // ---- 3. ROLS: empremta espectral
  console.log('Rols...');
  const emp = {}; const empMix = {};
  for (const rol of ['direccio', 'infermeria', 'logistica', 'comunicacio']) {
    await neteja();
    await pg.evaluate((r) => { window.B.fase('nit', { nit: 1 }); window.B.config.nomesCapes = ['melodia']; window.B.rol(r); window.B.s.destacat = null; window.B.aplica(true); }, rol);
    await espera(900);
    const solo = await mesura(5000);
    await pg.evaluate(() => { window.B.config.nomesCapes = null; window.B.aplica(); });
    await espera(900);
    const mix = await mesura(2500);
    emp[rol] = solo; empMix[rol] = mix;
    sona(solo, `rol ${rol} (només leitmotiv)`, { minRms: 0.01 });
    sona(mix, `rol ${rol} (mesclat amb l'ambient)`);
    // targeta de resultats
    await pg.evaluate((r) => { window.B.rol(null); window.B.rolTargeta(r, 4); }, rol);
    await espera(900);
    const targ = await mesura(1500);
    sona(targ, `targeta del rol ${rol}`);
    R.rols[rol] = { solo: fila(solo), mesclat: fila(mix), targeta: fila(targ), empremta: solo.bandes.map((b) => +b.toFixed(4)) };
  }
  const parells = {};
  const noms = Object.keys(emp);
  for (let i = 0; i < noms.length; i++) for (let j = i + 1; j < noms.length; j++) {
    const d = cos(emp[noms[i]].bandes, emp[noms[j]].bandes);
    const dm = cos(empMix[noms[i]].bandes, empMix[noms[j]].bandes);
    parells[`${noms[i]} / ${noms[j]}`] = { distSolo: +d.toFixed(4), distMescla: +dm.toFixed(4) };
    comprova(d > 0.03, `els rols ${noms[i]} i ${noms[j]} tenen empremta massa semblant (${d.toFixed(4)})`);
    comprova(Math.abs(emp[noms[i]].centroide - emp[noms[j]].centroide) > 30, `rols ${noms[i]}/${noms[j]}: centroide gairebé igual`);
  }
  R.parellsRols = parells;

  // ---- 4. AMENAÇA
  console.log('Amenaça...');
  await neteja();
  await pg.evaluate(() => window.B.fase('nit', { nit: 3 }));
  await espera(1000);
  for (const d of [null, 25, 15, 8, 4, 2]) {
    await pg.evaluate((x) => window.B.amenaça(x), d);
    await espera(900);
    const m = await mesura(1200);
    const nivell = await pg.evaluate(() => window.B.estat());
    R.amenaca.push({ distancia: d, ...fila(m), pols: +nivell.capes.pols.toFixed(2), tempo: +nivell.tempo.toFixed(0) });
    sona(m, `amenaça ${d}`);
  }
  await pg.evaluate(() => window.B.amenaça(3, { persegueix: true }));
  await espera(900);
  const pers = await mesura(1200);
  R.amenaca.push({ distancia: 3, persegueix: true, ...fila(pers) });
  sona(pers, 'persecució');
  const am = R.amenaca;
  comprova(am[5].rmsDb > am[0].rmsDb + 1, `zombi a 2 m (${am[5].rmsDb} dB) no sona més fort que cap zombi (${am[0].rmsDb} dB)`);
  comprova(am[5].tempo > am[1].tempo && am[1].tempo > am[0].tempo, 'el tempo no creix amb la proximitat');

  // ---- 5. STINGERS (sols, sense capes)
  console.log('Stingers...');
  await neteja();
  await pg.evaluate(() => { window.B.config.nomesCapes = []; window.B.aplica(true); });
  await espera(900);
  const llista = await pg.evaluate(async () => (await import('./banda-sonora.js')).STINGERS_LLISTA);
  for (const s of llista) {
    const [m] = await Promise.all([mesura(1800), pg.evaluate((n) => { window.B.stinger(n); }, s)]);
    R.stingers.push({ stinger: s, ...fila(m) });
    sona(m, `stinger ${s}`, { minRms: 0.003 });
    await espera(600);
  }
  const desconegut = await pg.evaluate(() => window.B.stinger('no_existeix'));
  comprova(desconegut === false, 'stinger desconegut hauria de tornar false sense petar');
  await pg.evaluate(() => { window.B.config.nomesCapes = null; });

  // ---- 6. CROSSFADE (xfade per defecte 1,8 s)
  console.log('Crossfade...');
  await neteja();
  await pg.evaluate(() => { window.B.config.xfade = 1.8; window.B.fase('nit', { nit: 1 }); });
  await espera(3500);
  const tr = await pg.evaluate(async () => {
    const B = window.B; const tens = []; const pols = []; const rms = [];
    const td = new Float32Array(2048);
    const t0 = performance.now();
    B.fase('nit', { nit: 4 });
    let salt = 0;
    while (performance.now() - t0 < 4500) {
      tens.push(B.motor.capaG.tensio.gain.value); pols.push(B.motor.capaG.pols.gain.value);
      B.analitzador.getFloatTimeDomainData(td);
      let s = 0; for (let i = 0; i < td.length; i++) { s += td[i] * td[i]; if (i && Math.abs(td[i] - td[i - 1]) > salt) salt = Math.abs(td[i] - td[i - 1]); }
      rms.push(Math.sqrt(s / td.length));
      await window.pausa(100);
    }
    return { tens, pols, rms, salt };
  });
  const t0 = tr.tens[0]; const t1 = tr.tens[tr.tens.length - 1];
  const interm = tr.tens.filter((v) => v > t0 + 0.1 * (t1 - t0) && v < t1 - 0.1 * (t1 - t0)).length;
  let maxPas = 0; for (let i = 1; i < tr.tens.length; i++) maxPas = Math.max(maxPas, Math.abs(tr.tens[i] - tr.tens[i - 1]));
  let monoton = true; for (let i = 1; i < tr.tens.length; i++) if (tr.tens[i] < tr.tens[i - 1] - 1e-6) monoton = false;
  R.crossfade = { tensioIni: +t0.toFixed(4), tensioFi: +t1.toFixed(4), mostresIntermitges: interm, mostresTotals: tr.tens.length, passMaxRelatiu: +(maxPas / (t1 - t0)).toFixed(3), monotona: monoton, saltMaxAudio: +tr.salt.toFixed(3) };
  comprova(t1 > t0 * 2, 'el crossfade no arriba al nivell final');
  comprova(interm >= 6, `crossfade massa brusc (${interm} mostres intermèdies de ${tr.tens.length})`);
  comprova(maxPas / (t1 - t0) < 0.2, 'crossfade amb un esglaó massa gran');
  comprova(monoton, 'el crossfade no és monòton');
  comprova(tr.salt < 0.6, `click durant el crossfade (${tr.salt.toFixed(3)})`);
  comprova(tr.rms.every(Number.isFinite), 'NaN durant el crossfade');

  // ---- 7. MUTE / VOLUM
  console.log('Mute...');
  await neteja();
  await pg.evaluate(() => { window.B.config.xfade = 0.5; window.B.fase('nit', { nit: 3 }); });
  await espera(1200);
  const normal = await mesura(1200);
  await pg.keyboard.press('KeyM'); await espera(500);
  const mut = await mesura(1200);
  const mutat = await pg.evaluate(() => window.B.mutat);
  await pg.keyboard.press('KeyM'); await espera(500);
  const tornat = await mesura(1200);
  await pg.evaluate(() => window.B.volum(0.2)); await espera(500);
  const baix = await mesura(1200);
  await pg.evaluate(() => window.B.volum(0.55));
  R.mute = { normalDb: +db(normal.rms).toFixed(1), mutDb: +db(mut.rms).toFixed(1), tornatDb: +db(tornat.rms).toFixed(1), volum02Db: +db(baix.rms).toFixed(1) };
  comprova(mutat && mut.rms < 1e-3, `la tecla M no silencia (RMS ${mut.rms})`);
  comprova(!await pg.evaluate(() => window.B.mutat) && tornat.rms > normal.rms * 0.5, 'la segona M no torna el so');
  comprova(baix.rms < normal.rms * 0.6 && baix.rms > 0, 'el volum 0,2 no abaixa el nivell');

  // ---- 8. FUITES DE NODES I ERRORS
  const v1 = await pg.evaluate(() => window.B.vius); await espera(5000); const v2 = await pg.evaluate(() => window.B.vius);
  R.vius = { a: v1, b: v2 };
  comprova(v1 < 200 && v2 < 200 && Math.abs(v2 - v1) < 60, `veus acumulant-se (${v1} -> ${v2})`);
  R.errors = errorsPagina;
  comprova(errorsPagina.length === 0, `errors a la pàgina: ${errorsPagina.slice(0, 3).join(' | ')}`);

  await nav.close(); srv.close();
  const tots = [...R.fases, ...R.situacions, ...R.stingers, ...Object.values(R.rols).flatMap((r) => [r.solo, r.mesclat, r.targeta])];
  R.resum = {
    mesures: tots.length, falles: falles.length, llistaFalles: falles, durada_s: Math.round((Date.now() - inici) / 1000),
    picMaxim: Math.max(...tots.map((x) => x.pic)), saltMaxim: Math.max(...tots.map((x) => x.salt)), nanTotal: tots.reduce((s, x) => s + x.nan, 0),
    rmsMinimDb: Math.min(...tots.map((x) => x.rmsDb)), rmsMaximDb: Math.max(...tots.map((x) => x.rmsDb)),
  };
  fs.writeFileSync(path.join(__dirname, 'so-resultats.json'), JSON.stringify(R, null, 1));
  console.log(JSON.stringify(R.resum, null, 1));
  process.exit(falles.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
