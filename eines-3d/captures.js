/* ==========================================================================
   CAPTURES I MESURA — comparació honesta d'abans i de després
   --------------------------------------------------------------------------
   Això no és part del joc: és l'eina per decidir si el model de Blender val
   la pena. Fa dues coses, i les dues importen igual:

   1. CAPTURA des de posicions de càmera FIXES. Si l'abans i el després no es
      miren des del mateix lloc i amb el mateix gir, la comparació no diu res:
      sempre es pot trobar un angle que afavoreixi el que vols defensar. Les
      posicions són a `VISTES` i no es toquen entre una tanda i l'altra.

   2. MESURA imatges per segon al mateix servidor on es prova, que dibuixa per
      programari (swiftshader) i va a 2-3 fps. És el pressupost de debux: si
      el model deixa el joc inservible aquí, no serveix, i això no es pot
      saber mirant una captura.

   Ús:  node eines-3d/captures.js abans
        node eines-3d/captures.js despres

   Les imatges van a `eines-3d/captures/<etiqueta>-<vista>.png` i la mesura a
   `eines-3d/captures/<etiqueta>-mesura.json`.
   ========================================================================== */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

/*
 * EL DISPLAY HA DE MARXAR, I NO ÉS CAP MANIA.
 *
 * Al servidor hi ha `DISPLAY=localhost:12.0` a l'entorn, heretat del
 * reenviament X d'una sessió SSH que fa estona que és morta. Chromium el
 * troba, mira d'obrir-hi la pantalla, no pot, i el procés de gràfics cau
 * amb «A WebGL context could not be created». Llavors el joc no arrenca mai
 * i la tanda cau per una raó que no té res a veure ni amb el joc ni amb el
 * model. Amb el DISPLAY tret, el mateix Chromium dona context a la primera.
 *
 * Es treu aquí, abans que Playwright llanci res.
 */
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
 * Els punts de vista. N'hi ha un per sala, mirant cap on hi ha alguna cosa, i
 * dos de passadís: el passadís és el que més temps es veu jugant i és on es
 * nota si el sostre i les parets tenen fondària.
 *
 * `inc` és la inclinació: positiu mira amunt. Cap a dalt a posta en dues
 * vistes, perquè el sostre és la meitat de la feina i de cara no es veu mai.
 */
const VISTES = [
  { id: '01-passadis-central', x: -30, z: 0, gir: -Math.PI / 2, inc: 0 },
  { id: '02-passadis-sostre', x: -30, z: 0, gir: -Math.PI / 2, inc: 0.42 },
  { id: '03-encreuament', x: 0, z: -18, gir: Math.PI, inc: 0.05 },
  { id: '04-uci', x: -20, z: -24, gir: Math.PI * 0.5, inc: 0 },
  { id: '05-quirofan', x: 8, z: -27, gir: -Math.PI * 0.5, inc: 0 },
  { id: '06-urgencies', x: -26, z: -9, gir: -Math.PI * 0.5, inc: 0 },
  { id: '07-magatzem', x: 10, z: -10, gir: -Math.PI * 0.5, inc: 0 },
  { id: '08-coordinacio', x: -28, z: 9, gir: Math.PI * 0.5, inc: 0 },
  { id: '09-infermeria', x: 12, z: 9, gir: -Math.PI * 0.5, inc: 0 },
  { id: '10-entrada', x: -2, z: 22, gir: Math.PI, inc: 0.08 },
  { id: '11-entrada-espera', x: 0, z: 31, gir: Math.PI * 0.5, inc: 0 },
  { id: '12-porta-uci', x: -22, z: -13, gir: 0, inc: 0.1 },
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

/**
 * El servidor és compartit i de vegades hi ha mitja dotzena de navegadors
 * sense finestra alhora. Quan passa, Chromium no aconsegueix crear el
 * context de WebGL («A WebGL context could not be created») i la tanda cau
 * sense que el joc hi tingui res a veure. Es reintenta en comptes de donar
 * una xifra falsa o cap xifra.
 */
async function ambReintents(fes, intents = 4) {
  for (let i = 1; i <= intents; i++) {
    try {
      return await fes();
    } catch (e) {
      console.log(`  intent ${i}/${intents} fallit: ${String(e.message || e).slice(0, 120)}`);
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
    // Sense això el motor es posa en mode «poc moviment» i deixa quieta
    // l'animació d'ambient: les captures sortirien d'un joc que no és el que
    // es juga.
    reducedMotion: 'no-preference',
  });
  // La pel·lícula d'obertura es salta marcant-la com a vista, que és el
  // mateix que li passa a qui ja hi ha jugat un cop.
  await ctx.addInitScript(() => {
    localStorage.setItem('codi-vermell-cine', 'nit-2026-10');
    // I el tutorial, per la mateixa raó: surt al cap d'una estona i tapa
    // mitja pantalla. A la primera tanda no hi va arribar a sortir i a la
    // segona sí —la segona anava més a poc a poc—, i la comparació es va
    // fer entre dues pantalles diferents. Es desa com a fet a totes dues.
    localStorage.setItem('codi-vermell-tutorial', 'fet');
    localStorage.setItem('codi-vermell-veu', 'no');
  });
  const pag = await ctx.newPage();
  const errors = [];
  pag.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  pag.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`);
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

  // Compte amb la signatura: `waitForFunction(funcio, argument, opcions)`.
  // Amb el temps d'espera posat al lloc de l'argument, Playwright feia servir
  // el seu per defecte (30 s) i la tanda queia just quan el joc trigava una
  // mica més del compte a arrencar.
  await pag.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 240000 });
  console.log('  motor en marxa');
  // El tutorial surt tot sol al cap d'una estona i tapa mitja pantalla. Es
  // tanca amb la H, que és la tecla que el joc hi té posada.
  await pag.keyboard.press('KeyH').catch(() => {});
  // Un coixí llarg: amb dibuix per programari, les primeres passades
  // compilen els programes de la targeta virtual i tot va a batzegades.
  // També dona temps al model .glb a arribar, si n'hi ha.
  await dorm(12000);

  // Quants dibuixos i triangles hi ha a l'escena: és el que explica la
  // velocitat, i es vol saber abans i després.
  const inventari = await pag.evaluate(() => {
    const m = window.__NIT.motor;
    const i = m.render.info;
    let malles = 0;
    m.escena.traverse((o) => {
      if (o.isMesh) malles++;
    });
    return {
      malles,
      triangles: i.render.triangles,
      crides: i.render.calls,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      model: !!window.__HOSPITAL3D?.carregat,
    };
  });
  console.log('  inventari', JSON.stringify(inventari));

  // Les parets de col·lisió, tal com el motor les genera de debò. És el
  // contracte que el model ha de complir: `eines-3d/planta.mjs` en fa una
  // còpia per a Blender, i aquí es comprova que les dues llistes diguin el
  // mateix. Si algun dia algú canvia `generaParets()` al motor, això falla i
  // no cal descobrir-ho xocant contra l'aire.
  const paretsMotor = await pag.evaluate(() =>
    window.__NIT.motor.parets.map((p) => [p.x, p.z, p.ample, p.fons].join(',')).sort(),
  );
  const paretsPlanta = JSON.parse(fs.readFileSync(path.join(__dirname, 'planta.json'), 'utf8'))
    .parets.map((p) => [p.x, p.z, p.ample, p.fons].join(','))
    .sort();
  const encaixa =
    paretsMotor.length === paretsPlanta.length &&
    paretsMotor.every((v, i) => v === paretsPlanta[i]);
  console.log(`  parets motor=${paretsMotor.length} planta=${paretsPlanta.length} · ${encaixa ? 'ENCAIXEN' : 'NO ENCAIXEN!'}`);
  if (!encaixa) {
    const sobren = paretsMotor.filter((v) => !paretsPlanta.includes(v));
    console.log('   només al motor:', sobren.slice(0, 5));
  }
  inventari.paretsEncaixen = encaixa;

  /* --------------------------------------------------- xoc contra parets */
  //
  // La prova que de debò importa: el model no pot moure cap paret. Es porta
  // el jugador a cada sala i se'l fa caminar deu metres contra una paret
  // seva; si s'atura a menys del radi de col·lisió de la cota de la paret,
  // la paret hi és i és on toca. Si la travessa, el model i `mon.js` han
  // deixat de dir el mateix.
  const XOCS = [
    { sala: 'uci', x: -20, z: -26, dx: 0, dz: -1, paret: -32, eix: 'z' },
    { sala: 'quirofan', x: 20, z: -26, dx: 0, dz: -1, paret: -32, eix: 'z' },
    { sala: 'urgencies', x: -20, z: -9, dx: -1, dz: 0, paret: -34, eix: 'x' },
    { sala: 'magatzem', x: 20, z: -9, dx: 1, dz: 0, paret: 34, eix: 'x' },
    { sala: 'coordinacio', x: -20, z: 9, dx: -1, dz: 0, paret: -34, eix: 'x' },
    { sala: 'infermeria', x: 20, z: 9, dx: 1, dz: 0, paret: 34, eix: 'x' },
    { sala: 'entrada', x: 0, z: 28, dx: 0, dz: 1, paret: 34, eix: 'z' },
    { sala: 'passadis h2 (nord)', x: -20, z: 0, dx: 0, dz: -1, paret: -2.6, eix: 'z' },
    // Compte amb la cota. A z = −26 hi ha la PORTA d'UCI (`portes: [{ paret:
    // 'est', a: -26 }]`) i a z = −20 hi ha el passadís nord, que no té cap
    // paret a x = ±2,6. Totes dues donaven «travessada» quan el que passava
    // és que el jugador hi passava perquè hi ha de poder passar. A z = −23 hi
    // ha paret massissa d'UCI.
    { sala: 'passadis v (oest)', x: 0, z: -23, dx: -1, dz: 0, paret: -2.6, eix: 'x' },
  ];
  const xocs = [];
  for (const t of XOCS) {
    const fi = await pag.evaluate(
      ([x, z, dx, dz]) => {
        const m = window.__NIT.motor;
        m.situa(x, z, 0);
        // Passes petites: el motor resol la col·lisió per eixos i amb una
        // passa gran es podria saltar una paret de 30 cm d'un salt.
        for (let i = 0; i < 400; i++) m.mou(dx * 0.05, dz * 0.05);
        return { x: m.camera.position.x, z: m.camera.position.z };
      },
      [t.x, t.z, t.dx, t.dz],
    );
    const on = t.eix === 'x' ? fi.x : fi.z;
    // La paret fa 30 cm i el jugador té 45 cm de radi: s'ha d'aturar a
    // 0,15 + 0,45 = 0,60 m de l'eix de la paret, amb un dit de marge.
    const distancia = Math.abs(on - t.paret);
    const atura = distancia > 0.5 && distancia < 0.8;
    xocs.push({ sala: t.sala, distancia: +distancia.toFixed(3), atura });
    console.log(`  xoc ${t.sala.padEnd(20)} s'atura a ${distancia.toFixed(2)} m de la paret · ${atura ? 'BÉ' : 'MALAMENT'}`);
  }
  const totsBe = xocs.every((x) => x.atura);
  console.log(`  parets: ${totsBe ? 'cap de travessada' : 'N\'HI HA DE TRAVESSADES'}`);

  /* ------------------------------------------------------------- captures */
  //
  // EL VEL. `.nit-clica` és el cartell de «clica la imatge per moure't», i
  // tapa la pantalla sencera amb un degradat negre que va del 55 al 88 per
  // cent (vegeu `public/joc-nit.css`). Mentre jugues no hi és —el punter
  // està agafat—, però en una captura sense finestra el punter no s'agafa
  // mai i el cartell hi surt SEMPRE. Durant una temporada, totes les
  // comparacions d'aquest hospital es van mirar a través d'aquell vel: es
  // discutia si el model es veia fosc i el que es veia fosc era el cartell.
  //
  // S'amaga NOMÉS per a les captures, i NOMÉS per CSS, i NOMÉS aquí baix:
  // les proves de xoc i la mesura d'imatges per segon ja han passat amb el
  // joc tal com és. El cartell és la porta d'entrada del ratolí i no s'ha
  // de tocar enlloc més.
  await pag.addStyleTag({ content: '.nit-clica{display:none!important}' });

  for (const v of VISTES) {
    await pag.evaluate(
      ([x, z, gir, inc]) => {
        const m = window.__NIT.motor;
        m.situa(x, z, gir);
        m.inclinacio = inc;
        // Les portes es deixen TANCADES, com estan en començar una partida.
        // Obrir-les totes semblava bona idea (es veu més sala) i era una
        // mala idea: una fulla oberta de 3,2 m es planta al mig del passadís
        // i tapa justament el que s'ha d'avaluar. Tancades, a més, les dues
        // tandes es miren exactament la mateixa escena.
        for (const p of m.portes) {
          p.oberta = false;
          p.obertura = 0;
          p.angle = 0;
          const pivot = m.meshPortes.get(p.id);
          if (pivot) pivot.rotation.y = 0;
        }
      },
      [v.x, v.z, v.gir, v.inc],
    );
    // Prou estones per a diverses passades de dibuix: amb 2-3 fps, esperar
    // mig segon vol dir ensenyar un fotograma a mig fer.
    await dorm(2600);
    await pag.screenshot({ path: path.join(DIR, `${ETIQUETA}-${v.id}.png`) });
    console.log(`  ${v.id}`);
  }

  /* --------------------------------------------------------------- mesura */
  // Es mesura des de l'encreuament central mirant passadís avall, que és el
  // pitjor cas: s'hi veu l'escena sencera fins a la boira.
  await pag.evaluate(() => {
    const m = window.__NIT.motor;
    m.situa(0, 0, -Math.PI / 2);
    m.inclinacio = 0;
  });
  await dorm(3000);
  const mesura = await pag.evaluate(async () => {
    const m = window.__NIT.motor;
    // Es compta el que de debò passa per la pantalla, no el que triga una
    // crida a render(): el bucle del joc hi afegeix la seva feina.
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
      triangles: m.render.info.render.triangles,
      crides: m.render.info.render.calls,
    };
  });
  console.log('  mesura', JSON.stringify(mesura));

  fs.writeFileSync(
    path.join(DIR, `${ETIQUETA}-mesura.json`),
    JSON.stringify({ etiqueta: ETIQUETA, quan: new Date().toISOString(), inventari, mesura, xocs, errors }, null, 2),
  );

  } finally {
    // Passi el que passi, el navegador es tanca: si no, cada reintent en
    // deixaria un de viu menjant memòria, que és just el que fa fallar la
    // creació del context de WebGL i, per tant, la tanda següent.
    await ctx.close().catch(() => {});
    await navegador.close().catch(() => {});
  }
  if (errors.length) console.log('  ERRORS A LA PÀGINA:\n   ', errors.slice(0, 6).join('\n    '));
  console.log(`fet: ${DIR}/${ETIQUETA}-*.png`);
}
