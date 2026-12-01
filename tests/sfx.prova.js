/* ==========================================================================
   CODI VERMELL — mesures dels efectes de so 3D (Chromium real, àudio real)
   --------------------------------------------------------------------------
   Serveix public/ + tests/sfx-prova.html des d'un port propi, obre la pàgina
   amb autoplay permès i mesura la SORTIDA FINAL (després del canal d'efectes,
   el compressor i el volum general de so.js) amb AnalyserNode estèreo:

     · cada esdeveniment de la taula: sona, sense NaN, sense clipping, sense salts;
     · atenuació per distància monòtona; panning esquerra/dreta amb HRTF i amb
       el gir de l'oient; oclusió per parets (menys aguts, menys volum);
     · reverb per sala (cua més llarga en una sala gran que en un magatzem);
     · límit de 24 veus i que un tret encara sona amb la cua plena;
     · ducking de la música; variació de les repeticions; batec/respiració;
     · monitors d'ECG que s'apaguen en morir el pacient; volums i silenci.

   NO SUBSTITUEIX UNES ORELLES: diu que sona i que respon bé, no que soni bé.

   Ús:  node tests/sfx.prova.js              (escriu tests/sfx-resultats.json)
        node tests/sfx.prova.js --servidor   (només serveix la pàgina d'escolta)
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
    const f = url === '/' || url === '/sfx-prova.html' ? path.join(__dirname, 'sfx-prova.html') : path.join(PUBLIC, path.normalize(url));
    if (!f.startsWith(PUBLIC) && !f.endsWith('sfx-prova.html')) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, d) => {
      if (e) { res.writeHead(404); return res.end('no hi és'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(d);
    });
  });
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok(s)));
}

const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));
const r1 = (x) => Math.round(x * 10) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;

(async () => {
  if (process.argv.includes('--servidor')) {
    const s = await servidor(Number(process.env.PORT) || 4398);
    console.log(`Obre http://127.0.0.1:${s.address().port}/sfx-prova.html`);
    return;
  }
  const srv = await servidor();
  const base = `http://127.0.0.1:${srv.address().port}/sfx-prova.html`;
  const inici = Date.now();
  const R = {
    data: new Date().toISOString(), nota: 'Mesures amb AnalyserNode en Chromium headless; ningú no ho ha escoltat amb orelles.',
    esdeveniments: [], distancia: [], panning: [], oclusio: {}, reverb: {}, limitVeus: {}, ducking: {}, variacio: {}, cos: {}, monitor: {}, volums: {}, zombiBoss: {}, errors: [], resum: {},
  };
  const falles = [];
  const comprova = (cond, msg) => { if (!cond) { falles.push(msg); console.log('  FALLA:', msg); } };
  const errorsPagina = [];

  const nav = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const pg = await nav.newPage();
  pg.on('pageerror', (e) => errorsPagina.push(e.message));
  pg.on('console', (m) => { const u = m.location().url || ''; if (m.type() === 'error' && !/favicon\.ico/.test(u)) errorsPagina.push(`${m.text()} ${u}`); });
  await pg.goto(base);
  await pg.waitForFunction(() => window.S && window.mesura);
  await pg.mouse.click(5, 5);
  await pg.waitForFunction(() => window.so.ctx && window.so.ctx.state === 'running', null, { timeout: 8000 });
  await pg.waitForFunction(() => window.B.motor, null, { timeout: 8000 });
  await pg.evaluate(() => window.B.volum(0)); // la música de fons taparia les mesures dels efectes (el ducking llegeix el guany, no l'àudio)
  await new Promise((r) => setTimeout(r, 500));
  await pg.evaluate(() => { window.S.preparat(); window.S.mesura(); window.S.config.abast = 600; window.S.escolta(-20, 0, 0); window.S.llumsOn = true; });

  const ev = (f, ...a) => pg.evaluate(f, ...a);
  const mesura = (ms, o) => pg.evaluate(([m, op]) => window.mesura(m, op), [ms, o]);
  const pausa = (ms) => pg.evaluate((m) => window.pausa(m), ms);
  const llista = await ev(() => Object.keys(window.EVENTS_ || {}).length);
  void llista;

  /* -------------------------------------------------- 1. cada esdeveniment */
  console.log('Esdeveniments...');
  const ids = await ev(async () => { const m = await import('./sfx.js'); return m.ESDEVENIMENTS; });
  const duradaLlarga = 700;
  for (const id of ids) {
    await ev(() => { window.S.escolta(-20, 0, 0); });
    await pausa(120);
    const info = await ev(async (i) => {
      window.S.ctx.currentTime; // fresc
      const v = window.S.sona(i, { x: -17, z: 0, clau: `m-${i}-${Math.random()}`, nivell: 1, boss: false, superficie: 'metall', eco: { retard: 0.1, nivell: 0.3 } });
      window.__v = v;
      return v ? { llarga: v.llarga, durada: Math.max(0.05, v.fi - v.t0), espacial: v.espacial } : null;
    }, id);
    if (!info) { comprova(false, `${id}: no ha sonat (descartat)`); continue; }
    const ms = info.llarga ? duradaLlarga : Math.min(2200, Math.ceil(info.durada * 1000) + 120);
    const m = await mesura(ms);
    await ev(() => { if (window.__v?.llarga) window.S.treu(window.__v, 0.05); });
    const fila = { id, espacial: info.espacial, durMs: Math.round(info.durada * 1000), picDb: r1(db(m.pic)), rmsMaxDb: r1(db(m.rmsMax)), centroideHz: Math.round(m.centroide), hfRatio: r3(m.hfRatio), nan: m.nan, salt: r3(m.salt) };
    R.esdeveniments.push(fila);
    comprova(m.pic > 0.0015, `${id}: silenci (pic ${fila.picDb} dBFS)`);
    comprova(m.pic < 0.99, `${id}: clipping (pic ${m.pic.toFixed(3)})`);
    comprova(m.nan === 0, `${id}: ${m.nan} NaN`);
    comprova(m.salt < 0.7, `${id}: salt brusc ${m.salt.toFixed(2)}`);
    await pausa(60);
  }
  await ev(() => { for (const v of [...window.S.vius]) window.S.treu(v, 0); });
  await pausa(600);
  comprova((await ev(() => window.S.vius.size)) === 0, 'queden veus penjades després de les proves individuals');

  /* -------------------------------------------------- 2. distància */
  console.log('Distància...');
  const dists = [1.6, 3, 6, 12, 24, 40];
  for (const d of dists) {
    await ev((dd) => { window.S.escolta(0, 0, 0); window.__v = window.S.sona('radio.estatica', { x: dd, z: 0, clau: 'dist' + dd }); }, d);
    await pausa(450);
    const m = await mesura(500);
    await ev(() => window.S.treu(window.__v, 0));
    R.distancia.push({ d, rmsDb: r1(db(m.rms)), centroideHz: Math.round(m.centroide) });
    await pausa(150);
  }
  for (let i = 1; i < R.distancia.length; i++) {
    comprova(R.distancia[i].rmsDb < R.distancia[i - 1].rmsDb - 0.3, `atenuació no monòtona: ${R.distancia[i - 1].d} m → ${R.distancia[i].d} m (${R.distancia[i - 1].rmsDb} → ${R.distancia[i].rmsDb} dB)`);
  }
  comprova(R.distancia[0].rmsDb - R.distancia[4].rmsDb > 6, 'de 1,6 m a 24 m hauria de baixar almenys 6 dB');

  /* -------------------------------------------------- 3. panning */
  console.log('Panning...');
  const casos = [
    { nom: 'dreta (gir 0, font a +x)', gir: 0, x: 6, z: 0, espera: 'R' },
    { nom: 'esquerra (gir 0, font a -x)', gir: 0, x: -6, z: 0, espera: 'L' },
    { nom: 'davant (centre)', gir: 0, x: 0, z: -6, espera: 'C' },
    { nom: 'gir 90° (mira a -x): font a -z queda a la dreta', gir: Math.PI / 2, x: 0, z: -6, espera: 'R' },
    { nom: 'gir -90° (mira a +x): font a -z queda a l\'esquerra', gir: -Math.PI / 2, x: 0, z: -6, espera: 'L' },
    { nom: 'gir 180° (mira a +z): font a +x queda a l\'esquerra', gir: Math.PI, x: 6, z: 0, espera: 'L' },
  ];
  for (const c of casos) {
    await ev((k) => { window.S.escolta(0, 0, k.gir); window.__v = window.S.sona('radio.estatica', { x: k.x, z: k.z, clau: 'pan' + Math.random() }); }, c);
    await pausa(450);
    const m = await mesura(450);
    await ev(() => window.S.treu(window.__v, 0));
    const dif = db(m.rmsR) - db(m.rmsL); // >0 dreta
    R.panning.push({ cas: c.nom, esperat: c.espera, rmsL_dB: r1(db(m.rmsL)), rmsR_dB: r1(db(m.rmsR)), difRmenysL_dB: r1(dif) });
    if (c.espera === 'R') comprova(dif > 3, `panning: «${c.nom}» hauria de sonar més a la dreta (${r1(dif)} dB)`);
    if (c.espera === 'L') comprova(dif < -3, `panning: «${c.nom}» hauria de sonar més a l'esquerra (${r1(dif)} dB)`);
    if (c.espera === 'C') comprova(Math.abs(dif) < 3, `panning: «${c.nom}» hauria d'estar centrat (${r1(dif)} dB)`);
    await pausa(150);
  }
  const mod = await ev(() => window.S.preparat() && window.S.stats.hrtf);
  R.panning.push({ hrtfIniciades: mod });
  comprova(mod > 0, 'cap veu ha fet servir HRTF');

  /* -------------------------------------------------- 4. oclusió */
  console.log('Oclusió...');
  // Dues posicions a la mateixa distància: una amb línia lliure pel passadís, una amb paret pel mig.
  const parella = await ev(async () => {
    const S = window.S;
    S.escolta(-20, 0, 0);
    const lliure = { x: -20 + 8, z: 0 };
    let amb = null;
    for (let dz = -6; dz >= -12 && !amb; dz -= 0.5) for (let dx = -8; dx <= 8; dx += 2) {
      const px = -20 + dx, pz = dz;
      S.escolta(-20, 0, 0);
      if (S.oclusio(px, pz) >= 1 && Math.abs(Math.hypot(px + 20, pz) - 8) < 0.7) { amb = { x: px, z: pz }; break; }
    }
    S.escolta(-20, 0, 0);
    return { lliure: { ...lliure, parets: S.oclusio(lliure.x, lliure.z) }, amb: amb && { ...amb, parets: S.oclusio(amb.x, amb.z) } };
  });
  R.oclusio.parella = parella;
  comprova(parella.lliure.parets === 0 && parella.amb && parella.amb.parets >= 1, 'no s\'ha trobat una parella lliure/ocluïda a igual distància');
  if (parella.amb) {
    const mes = {};
    for (const [nom, p] of [['lliure', parella.lliure], ['ocluida', parella.amb]]) {
      await ev((q) => { window.S.escolta(-20, 0, 0); window.__v = window.S.sona('radio.estatica', { x: q.x, z: q.z, clau: 'oc' + Math.random() }); }, p);
      await pausa(450);
      mes[nom] = await mesura(500);
      await ev(() => window.S.treu(window.__v, 0));
      await pausa(150);
    }
    R.oclusio.lliure = { rmsDb: r1(db(mes.lliure.rms)), centroideHz: Math.round(mes.lliure.centroide), hfRatio: r3(mes.lliure.hfRatio) };
    R.oclusio.ocluida = { rmsDb: r1(db(mes.ocluida.rms)), centroideHz: Math.round(mes.ocluida.centroide), hfRatio: r3(mes.ocluida.hfRatio) };
    comprova(mes.ocluida.hfRatio < mes.lliure.hfRatio * 0.5, `l'oclusió no abaixa prou els aguts (${r3(mes.ocluida.hfRatio)} vs ${r3(mes.lliure.hfRatio)})`);
    comprova(mes.ocluida.centroide < mes.lliure.centroide * 0.85, 'l\'oclusió no abaixa el centroide');
    comprova(mes.ocluida.rms < mes.lliure.rms, 'la font darrere d\'una paret ha de sonar més baix');
  }

  /* -------------------------------------------------- 5. reverb per sala */
  console.log('Reverb...');
  const cues = {};
  for (const [nom, x, z] of [['magatzem', 18, -8], ['entrada', 0, 28]]) {
    await ev(([xx, zz]) => { window.S.escolta(xx, zz, 0); window.S.perfilOient = null; }, [x, z]);
    await ev(() => { window.S.perfilOient = null; });
    await pausa(150);
    await ev(([xx, zz]) => { window.S.escolta(xx, zz, 0); }, [x, z]);
    await ev(() => { window.S.escolta(window.S.oient.x, window.S.oient.z, 0); });
    const classe = await ev(async () => { const m = await import('./sfx.js'); window.S.perfilOient = m.perfilEn(window.S.oient.x, window.S.oient.z); return window.S.perfilOient.classe; });
    await ev(() => window.S.dispar());
    const m = await mesura(2600, { serie: true, pas: 25 });
    const serie = m.serie;
    const pic = Math.max(...serie.map((s) => s[1]));
    const tPic = serie.find((s) => s[1] === pic)[0];
    const sota = serie.find((s) => s[0] > tPic + 80 && s[1] < pic * 0.03); // -30 dB
    cues[nom] = { classe, picDb: r1(db(pic)), msFinsA30dB: sota ? sota[0] - tPic : 2600 };
    await pausa(1500);
  }
  R.reverb = cues;
  comprova(cues.entrada.msFinsA30dB > cues.magatzem.msFinsA30dB * 1.15, `la cua a l'entrada (${cues.entrada.msFinsA30dB} ms) hauria de ser més llarga que al magatzem (${cues.magatzem.msFinsA30dB} ms)`);
  await ev(() => window.S.escolta(-20, 0, 0));

  /* -------------------------------------------------- 6. límit de veus */
  console.log('Límit de veus...');
  const lim = await ev(async () => {
    const S = window.S;
    S.escolta(0, 0, 0);
    const abans = { ...S.stats };
    const ids = ['goteig', 'zombi.arrossega', 'pas.zombi', 'llit.rodes', 'cortina.mou', 'impacte.paret', 'zombi.grunyit', 'porta.cop', 'arma.dispar', 'monitor.pip'];
    let max = 0;
    const mostrejador = setInterval(() => { max = Math.max(max, S.vius.size); }, 5);
    for (let i = 0; i < 160; i++) S.sona(ids[i % ids.length], { x: Math.cos(i) * 8, z: Math.sin(i) * 8, clau: `lv${i}` });
    await window.pausa(150);
    const veusAra = S.vius.size;
    // Amb la cua plena, un tret propi i el crit de la mort han de poder sonar.
    const tret = S.sona('arma.dispar', { clau: 'tret-final', vol: 1 });
    const mort = S.sona('jugador.mor', { clau: 'mort-final' });
    await window.pausa(600);
    clearInterval(mostrejador);
    max = Math.max(max, S.vius.size);
    return { max, veusAra, tret: !!tret, mort: !!mort, robades: S.stats.robades - abans.robades, descartades: S.stats.descartades - abans.descartades, iniciades: S.stats.iniciades - abans.iniciades, lluny: S.stats.lluny - abans.lluny };
  });
  R.limitVeus = lim;
  comprova(lim.max <= 24, `s'han vist ${lim.max} veus alhora (màx 24)`);
  comprova(lim.veusAra >= 18, `la cua hauria d'estar ben plena (${lim.veusAra})`);
  comprova(lim.tret && lim.mort, 'amb la cua plena el tret i la mort han de poder sonar');
  comprova(lim.robades + lim.descartades > 0, 'el límit no ha actuat mai');
  await pausa(500);
  const fi = await mesura(300);
  comprova(fi.pic < 0.99 && fi.nan === 0, `la ràfega de 160 sons ha fet clipping/NaN (pic ${fi.pic.toFixed(2)})`);
  await ev(() => { for (const v of [...window.S.vius]) window.S.treu(v, 0); });
  await pausa(2500);
  comprova((await ev(() => window.S.vius.size)) === 0, 'veus penjades després de la ràfega');

  /* -------------------------------------------------- 7. ducking */
  console.log('Ducking...');
  await ev(() => { window.B.fase('nit', { nit: 3 }); });
  await pg.waitForFunction(() => window.B.motor, null, { timeout: 5000 });
  await pausa(1500);
  const duck = await ev(async () => {
    const S = window.S; const g = window.B.motor.out.gain;
    const abans = g.value;
    S.escolta(0, 0, 0);
    S.sona('arma.dispar', { clau: 'duck' });
    await window.pausa(120);
    const durant = g.value;
    let min = durant;
    for (let i = 0; i < 6; i++) { await window.pausa(40); min = Math.min(min, g.value); }
    await window.pausa(2800);
    const despres = g.value;
    S.sona('goteig', { x: 3, z: 0, clau: 'duck2' });
    await window.pausa(200);
    const senseDuck = g.value;
    return { abans, durant, min, despres, senseDuck };
  });
  R.ducking = duck;
  comprova(duck.min < duck.abans * 0.75, `el tret no abaixa la música (${r3(duck.abans)} → ${r3(duck.min)})`);
  comprova(duck.min > 0.2, 'el ducking no pot matar la música');
  comprova(duck.despres > 0.95, `la música no torna (${r3(duck.despres)})`);
  comprova(duck.senseDuck > 0.95, 'un goteig no ha de fer ducking');
  await ev(() => window.B.fase('menu'));

  /* -------------------------------------------------- 8. variació */
  console.log('Variació...');
  const vari = [];
  for (let i = 0; i < 8; i++) {
    await ev((k) => { window.S.escolta(0, 0, 0); window.S.sona('pas.vinil.camina', { x: 3, z: 0, clau: 'var' + k, peu: k % 2 }); }, i);
    const m = await mesura(180, { pas: 15 });
    vari.push({ picDb: r1(db(m.pic)), centroide: Math.round(m.centroide) });
    await pausa(200);
  }
  R.variacio = { mostres: vari, picsDistints: new Set(vari.map((v) => v.picDb)).size, centroidesDistints: new Set(vari.map((v) => Math.round(v.centroide / 25))).size };
  comprova(R.variacio.picsDistints >= 4, `les passes sonen massa iguals (${R.variacio.picsDistints} nivells distints de 8)`);

  /* -------------------------------------------------- 9. batec i respiració */
  console.log('Cos...');
  const comptaCos = async (cfg, ms) => ev(async ([c, t]) => {
    const S = window.S; const orig = S.sona.bind(S); const n = { batec: 0, respira: 0, nivells: new Set() };
    S.sona = (id, o) => { if (id === 'cos.batec') n.batec++; if (id === 'cos.respira') { n.respira++; n.nivells.add(o.nivell); } return orig(id, o); };
    S.corrAte = c.corrent ? S.ctx.currentTime + 100 : 0;
    S.cos.proxBatec = 0; S.cos.proxResp = 0;
    S.estatCos({ vida: c.vida, susto: c.susto, mort: !!c.mort });
    await window.pausa(t);
    S.sona = orig; S.corrAte = 0;
    return { batec: n.batec, respira: n.respira, nivells: [...n.nivells] };
  }, [cfg, ms]);
  const calma = await comptaCos({ vida: 100, susto: 0 }, 4000);
  const ferit = await comptaCos({ vida: 60, susto: 0 }, 4000);
  const pànic = await comptaCos({ vida: 30, susto: 1, corrent: true }, 4000);
  const mortc = await comptaCos({ vida: 0, susto: 1, mort: true }, 2500);
  R.cos = { calma, ferit, pànic, mort: mortc };
  comprova(calma.batec === 0, 'en calma no hi ha d\'haver batec');
  comprova(ferit.batec >= 4, `ferit: pocs batecs (${ferit.batec} en 4 s)`);
  comprova(pànic.batec > ferit.batec, `amb por el cor ha d'anar més de pressa (${pànic.batec} vs ${ferit.batec})`);
  comprova(Math.max(...pànic.nivells) > Math.max(...(ferit.nivells.length ? ferit.nivells : [0])) && pànic.respira > calma.respira, 'la respiració ha d\'empitjorar amb la por');
  comprova(mortc.batec === 0 && mortc.respira === 0, 'mort: ni batec ni respiració');
  await ev(() => { window.S.estatCos({ vida: 100, susto: 0 }); });

  /* -------------------------------------------------- 10. monitor ECG */
  console.log('Monitor...');
  const mon = await ev(async () => {
    const S = window.S; const orig = S.sona.bind(S); const v = [];
    S.sona = (id, o) => { if (/^monitor\./.test(id)) v.push([id, Math.round(S.ctx.currentTime * 10) / 10]); return orig(id, o); };
    S.escolta(0, 0, 0);
    S.emissor('monitor-prova', 'monitor', { x: 3, z: 0, bpm: 90 });
    await window.pausa(2600);
    const pipsVius = v.filter((x) => x[0] === 'monitor.pip').length;
    S.emissors.get('monitor-prova').estat = 'mor';
    await window.pausa(6000);
    S.sona = orig;
    return { pipsVius, plana: v.filter((x) => x[0] === 'monitor.plana').length, apaga: v.filter((x) => x[0] === 'monitor.apaga').length, pipsDespres: v.filter((x) => x[0] === 'monitor.pip').length - pipsVius, encara: S.emissors.has('monitor-prova') };
  });
  R.monitor = mon;
  comprova(mon.pipsVius >= 3, `el monitor viu hauria de pitar (${mon.pipsVius} en 2,6 s)`);
  comprova(mon.plana === 1 && mon.apaga === 1 && mon.pipsDespres === 0 && !mon.encara, `en morir: línia plana, apagat i silenci (${JSON.stringify(mon)})`);

  /* -------------------------------------------------- 11. zombis: boss, variants, parets, alerta */
  console.log('Zombis...');
  const bossM = {};
  for (const d of [3, 24]) {
    await ev((dd) => { window.S.escolta(0, 0, 0); window.S.zombi({ x: dd, z: 0, boss: true, id: 'bm' + dd }, 'grunyit'); }, d);
    const m = await mesura(1500);
    bossM[d] = { picDb: r1(db(m.pic)), rmsMaxDb: r1(db(m.rmsMax)) };
    await pausa(1600);
  }
  // El to del boss segons la distància: el pitch que demana `zombi()` (a prop 0,52; lluny 0,8) i el que se'n sent al mateix lloc.
  const pitchs = await ev(() => { const S = window.S; const r = []; const orig = S.sona.bind(S); S.sona = (id, o) => { r.push(o.pitch); return null; }; for (const d of [2, 10, 30]) S.zombi({ x: d, z: 0, boss: true, id: 'bp' }, 'grunyit'); S.sona = orig; return r; });
  bossM.pitchSegonsDistancia = pitchs;
  for (const pi of [0.52, 0.8]) {
    await ev((k) => { window.S.escolta(0, 0, 0); window.S.sona('zombi.grunyit', { x: 4, z: 0, boss: true, pitch: k, clau: 'bg' + k, variant: { pitch: 1, timbre: 'sawtooth', aspre: 1, formant: 620, ronquera: 0.5 } }); }, pi);
    const m = await mesura(1500);
    bossM[`pitch${pi}`] = { centroideGreuHz: Math.round(m.centroideGreu) };
    await pausa(1500);
  }
  R.zombiBoss = bossM;
  comprova(bossM[3].rmsMaxDb > bossM[24].rmsMaxDb + 3, 'el boss de prop ha de sonar més fort que de lluny');
  comprova(pitchs[0] < pitchs[1] && pitchs[1] < pitchs[2], `el to del boss ha de pujar amb la distància (${pitchs})`);
  // (El centroide greu d'un rugit complet no és un bon indicador del pitch: el formant fix el domina. El pitch s'ha comprovat a dalt.)

  // Cada zombi amb la seva veu: 8 ids diferents, mateixa posició: el timbre (centroide) i el to no són tots iguals; el mateix id es repeteix igual.
  const variants = [];
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'a']) {
    await ev((i) => { window.S.escolta(0, 0, 0); window.S.zombi({ x: 3, z: 0, id: i, boss: false }, 'grunyit'); }, id);
    const m = await mesura(1100);
    variants.push({ id, centroideHz: Math.round(m.centroide), greuHz: Math.round(m.centroideGreu), rmsMaxDb: r1(db(m.rmsMax)) });
    await pausa(700);
  }
  R.zombiBoss.variants = variants;
  const cents = variants.slice(0, 8).map((x) => x.centroideHz);
  comprova(Math.max(...cents) / Math.min(...cents) > 1.15, `les veus dels zombis sonen massa iguals (${cents})`);
  comprova(new Set(variants.slice(0, 8).map((x) => Math.round(x.greuHz / 10))).size >= 4, 'els tons greus dels zombis són massa pocs');

  // A través de les parets: un rugit darrere d'una paret se sent, però amortit.
  const paret = {};
  for (const [nom, x, z] of [['lliure', -12, 0], ['darrere_paret', -14, -6]]) {
    await ev(([xx, zz]) => { window.S.escolta(-20, 0, 0); window.S.zombi({ x: xx, z: zz, id: 'pw', boss: false }, 'rugit'); }, [x, z]);
    const m = await mesura(1600);
    paret[nom] = { picDb: r1(db(m.pic)), hfRatio: r3(m.hfRatio), centroideHz: Math.round(m.centroide) };
    await pausa(1700);
  }
  R.zombiBoss.perParets = paret;
  comprova(paret.darrere_paret.picDb > -60, `el rugit darrere d'una paret s'ha de sentir (${paret.darrere_paret.picDb} dBFS)`);
  comprova(paret.darrere_paret.picDb < paret.lliure.picDb && paret.darrere_paret.centroideHz < paret.lliure.centroideHz, 'a través de la paret ha de sonar més baix i més apagat');

  /* -------------------------------------------------- 11b. infecció */
  console.log('Infecció...');
  const infM = {};
  const magatzem = { x: 18, z: -8 };
  await ev(({ x, z }) => { window.S.destrueix?.(); }, magatzem); // atura l'antic temporitzador (la prova el governa a mà)
  await ev(() => { window.S.iniciat = false; window.S.init(); window.S.apagaTot(); window.S.cos.mort = true; window.S.llumsOn = true; });
  for (const nivell of [0, 1, 2, 3]) {
    await ev(({ n, x, z }) => { const S = window.S; S.escolta(x, z, 0); S.infeccio(n ? [{ sala: 'magatzem', nivell: n }] : [], true); }, { n: nivell, ...magatzem });
    await pausa(3800); // transició (≈1 s) + capes + sons discrets
    const m = await mesura(4500);
    const dins = await ev(() => ({ nivell: window.S.nivellOient, capes: [1, 2, 3].map((l) => +window.S.infCapes[l].int.toFixed(2)), veus: window.S.vius.size }));
    infM[`nivell${nivell}`] = { rmsDb: r1(db(m.rms)), pic: r3(m.pic), centroideHz: Math.round(m.centroide), greuHz: Math.round(m.centroideGreu), ...dins, nan: m.nan, salt: r3(m.salt) };
    comprova(m.nan === 0 && m.pic < 0.99, `infecció nivell ${nivell}: NaN o clipping`);
  }
  R.infeccio = infM;
  comprova(infM.nivell0.rmsDb < -90, `sense infecció no hi ha d'haver ambient (${infM.nivell0.rmsDb} dB)`);
  comprova(infM.nivell1.rmsDb > -80 && infM.nivell2.rmsDb > infM.nivell1.rmsDb - 1 && infM.nivell3.rmsDb > infM.nivell2.rmsDb - 1, 'l\'ambient ha de créixer amb el nivell d\'infecció');
  comprova(infM.nivell3.rmsDb > infM.nivell1.rmsDb + 3, 'el nivell 3 ha de ser clarament més dens que el 1');
  comprova(infM.nivell1.greuHz !== infM.nivell3.greuHz, 'els nivells han de sonar diferent');
  comprova(infM.nivell3.nivell === 3 && infM.nivell3.capes[2] > 0.9, 'les capes no han arribat a la intensitat');

  // Transició suau: del passadís a la sala infectada (i al revés) sense salts.
  await ev(() => { const S = window.S; S.escolta(18, 4, 0); S.infeccio([{ sala: 'magatzem', nivell: 3 }], true); });
  await pausa(3500);
  const tr = [];
  for (const [x, z] of [[18, 4], [18, -2], [18, -4], [18, -8]]) {
    await ev(([xx, zz]) => window.S.escolta(xx, zz, 0), [x, z]);
    const m = await mesura(1200);
    tr.push({ x, z, rmsDb: r1(db(m.rms)), salt: r3(m.salt), nivell: await ev(() => window.S.nivellOient) });
  }
  R.infeccio.transicio = tr;
  comprova(tr[3].rmsDb > tr[0].rmsDb + 2, 'entrar a la sala infectada ha de sonar més dens que el passadís');
  comprova(tr.every((t) => t.salt < 0.5), 'salts bruscos en la transició');

  // Stinger quan puja de nivell una sala propera (i res si és lluny).
  const stg = await ev(async () => {
    const S = window.S; S.escolta(18, 4, 0); S.infeccio([{ sala: 'magatzem', nivell: 1 }], true);
    const r = []; const orig = S.sona.bind(S); S.sona = (id, o) => { if (id === 'inf.puja') r.push(o.gran); return orig(id, o); };
    S.infeccio([{ sala: 'magatzem', nivell: 2 }]);
    S.escolta(-33, 33, 0); S.infeccio([{ sala: 'magatzem', nivell: 3 }]); // massa lluny
    S.sona = orig; S.escolta(18, 4, 0);
    return r;
  });
  R.infeccio.stinger = stg;
  comprova(stg.length === 1 && stg[0] > 0.5, `stinger de nivell: ${JSON.stringify(stg)}`);
  await ev(() => { window.S.infeccio([{ sala: 'magatzem', nivell: 0 }], true); window.S.sona('inf.puja', { nivell: 3, clau: 'stg3' }); });
  const sm = await mesura(2200);
  R.infeccio.stingerNivell3 = { picDb: r1(db(sm.pic)), nan: sm.nan };
  comprova(sm.pic > 0.01 && sm.pic < 0.99 && sm.nan === 0, 'el stinger ha de sonar sense clipping');

  // Reverb per nivell: mateix tret a la mateixa sala, cua més llarga i fosca com més infecció.
  await ev(() => { const S = window.S; clearInterval(S.tmr); S.tmr = null; for (const v of [...S.vius]) S.treu(v, 0); S.infeccio([], true); S.escolta(18, -8, 0); });
  const cuesInf = {};
  for (const n of [0, 2, 3]) {
    await pausa(2500);
    await ev((nn) => { window.S.nivellOient = nn; window.S.dispar(); }, n);
    const m = await mesura(3400, { serie: true, pas: 25 });
    const pic = Math.max(...m.serie.map((q) => q[1]));
    const tPic = m.serie.find((q) => q[1] === pic)[0];
    const sota = m.serie.find((q) => q[0] > tPic + 80 && q[1] < pic * 0.03);
    cuesInf[`nivell${n}`] = { msFinsA30dB: sota ? sota[0] - tPic : 3400, picDb: r1(db(pic)) };
  }
  R.infeccio.reverb = cuesInf;
  comprova(cuesInf.nivell3.msFinsA30dB > cuesInf.nivell0.msFinsA30dB * 1.3, `la cua a nivell 3 (${cuesInf.nivell3.msFinsA30dB} ms) ha de ser més llarga que sense infecció (${cuesInf.nivell0.msFinsA30dB} ms)`);
  comprova(cuesInf.nivell2.msFinsA30dB > cuesInf.nivell0.msFinsA30dB, 'nivell 2 més reverberant que sense infecció');
  await ev(() => { const S = window.S; S.nivellOient = 0; S.escolta(-20, 0, 0); S.tmr = setInterval(() => S.tick(), 100); });

  /* -------------------------------------------------- 12. volums i silenci */
  console.log('Volums...');
  const nivell = async () => { await ev(() => { window.S.escolta(0, 0, 0); window.__v = window.S.sona('radio.estatica', { x: 3, z: 0, clau: 'vol' + Math.random() }); }); await pausa(500); const m = await mesura(400); await ev(() => window.S.treu(window.__v, 0)); await pausa(150); return m.rms; };
  const normal = await nivell();
  await ev(() => window.so.posaVolum('efectes', 0.3)); await pausa(300);
  const baix = await nivell();
  await ev(() => window.so.posaVolum('efectes', 0)); await pausa(300);
  const zero = await nivell();
  await ev(() => window.so.posaVolum('efectes', 0.85)); await pausa(300);
  await ev(() => window.so.silencia()); await pausa(300);
  const mut = await ev(() => window.S.sona('arma.dispar', { clau: 'mut' }));
  await ev(() => window.so.silencia()); await pausa(300);
  R.volums = { normalDb: r1(db(normal)), efectes03Db: r1(db(baix)), efectes0Db: r1(db(zero)), senseVeuAmbMut: mut === null };
  comprova(db(baix) < db(normal) - 6, 'baixar «efectes» no abaixa el so');
  comprova(db(zero) < -70, `efectes a 0 hauria de callar (${r1(db(zero))} dB)`);
  comprova(mut === null, 'amb el silenci total (N) no s\'han de crear veus');

  /* -------------------------------------------------- resum */
  if (errorsPagina.length) { R.errors = errorsPagina; comprova(false, `${errorsPagina.length} errors de consola/pàgina: ${errorsPagina[0]}`); }
  R.resum = {
    esdeveniments: R.esdeveniments.length, falles: falles.length, segons: Math.round((Date.now() - inici) / 1000),
    picMaxDb: Math.max(...R.esdeveniments.map((e) => e.picDb)), picMinDb: Math.min(...R.esdeveniments.map((e) => e.picDb)),
    estats: await ev(() => ({ ...window.S.stats })),
  };
  R.falles = falles;
  await nav.close();
  srv.close();
  fs.writeFileSync(path.join(__dirname, 'sfx-resultats.json'), JSON.stringify(R, null, 2));
  console.log(`\n${R.esdeveniments.length} esdeveniments mesurats, ${falles.length} falles. Informe: tests/sfx-resultats.json`);
  process.exit(falles.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
