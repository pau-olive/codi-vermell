/* ==========================================================================
   CODI VERMELL — mesures del so
   --------------------------------------------------------------------------
   El so no es pot validar d'oïda: el que es demana a un `GainNode` i el que
   surt pels altaveus no s'assemblen (un passabaix sobre soroll blanc se'n
   menja la major part, i el compressor encara mou més els números). Aquesta
   prova fa quatre coses, totes mesurades:

   1. Rendeix cada efecte amb un OfflineAudioContext i en treu el pic, la
      durada i si es clipa. La cadena que mesura és la mateixa que sent el
      jugador: el context se li dona de fora a `muntaMescla()`.
   2. Comprova el so posicional amb la mateixa porta col·locada a quatre
      llocs: el pic de cada canal ha de dir on és.
   3. A la pàgina de debò: que el lliscant i les tecles moguin el guany, que
      la N silenciï, que les veus (intro i tutorial) passin pel control, que
      els sons es disparin jugant i que es recordi tot en recarregar.
   4. Que després d'una estona llarga no quedin cadenes de nodes penjades.

   Ús:  node tests/so.prova.js            (el servidor ha d'estar engegat)
   ========================================================================== */

'use strict';

const { chromium } = require('@playwright/test');

const BASE = process.env.CV_BASE || 'http://127.0.0.1:4310';
const ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'];

/* ------------------------------------------------- 1 i 2: fora de línia */

const MESURES = async () => {
  const sr = 48000;

  // Cada efecte es mesura amb una còpia fresca del mòdul (la consulta a la URL
  // fa que el navegador el torni a avaluar): així no s'arrossega l'estat d'un
  // efecte a l'altre i les variacions surten sempre en el mateix ordre.
  const nou = async (etiqueta, volums) => {
    const { so } = await import(`/so.js?m=${encodeURIComponent(etiqueta)}`);
    const off = new OfflineAudioContext(2, sr * 4, sr);
    if (volums) Object.assign(so.volums, volums);
    so.ctx = off;
    so.muntaMescla();
    so.escolta(0, 0, 0);
    return { so, off };
  };

  const picsPerCanal = (buf) => {
    const pics = [];
    for (let c = 0; c < buf.numberOfChannels; c++) {
      let p = 0;
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
      pics.push(+p.toFixed(4));
    }
    return pics;
  };

  const analitza = async (off) => {
    const buf = await off.startRendering();
    let pic = 0;
    let suma = 0;
    let ultima = 0;
    let clips = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) {
        const a = Math.abs(d[i]);
        if (a > pic) pic = a;
        if (a > 1) clips++;
        suma += d[i] * d[i];
        if (a > 0.001 && i > ultima) ultima = i;
      }
    }
    return {
      pic: +pic.toFixed(4),
      rms: +Math.sqrt(suma / (buf.length * buf.numberOfChannels)).toFixed(5),
      durada: +(ultima / sr).toFixed(3),
      clips,
    };
  };

  const guions = {
    passa: (so) => so.passa(),
    'porta obrint': (so) => so.porta(true),
    'porta tancant': (so) => so.porta(false),
    obre: (so) => so.obre(),
    tanca: (so) => so.tanca(),
    descobreix: (so) => so.descobreix(),
    confirma: (so) => so.confirma(),
    error: (so) => so.error(),
    telefon: (so) => so.telefon(),
    avis: (so) => so.avis(),
    ambient: (so) => so.ambient(),
    'tot alhora': (so) => {
      so.ambient();
      so.passa();
      so.porta(false);
      so.telefon();
      so.avis();
      so.confirma();
      so.descobreix();
      so.error();
    },
  };

  const taula = [];
  for (const [nom, guio] of Object.entries(guions)) {
    const { so, off } = await nou(nom);
    guio(so);
    taula.push({ efecte: nom, ...(await analitza(off)) });
  }

  // Variació: vuit passes seguides no poden sortir clavades.
  const { so: soPasses } = await nou('passes');
  const pics = [];
  for (let i = 0; i < 8; i++) {
    const o = new OfflineAudioContext(2, sr, sr);
    soPasses.ctx = o;
    soPasses.muntaMescla();
    soPasses.passa();
    pics.push(Math.max(...picsPerCanal(await o.startRendering())));
  }

  // So posicional: la mateixa porta canviant de lloc. L'oient mira cap a -z
  // (gir 0), que és com arrenca la càmera.
  const posicional = {};
  for (const [nom, font] of Object.entries({
    'davant 2 m': { x: 0, z: -2 },
    'dreta 4 m': { x: 4, z: 0 },
    'esquerra 4 m': { x: -4, z: 0 },
    'esquena 2 m': { x: 0, z: 2 },
    'dreta 14 m': { x: 14, z: 0 },
  })) {
    const { so, off } = await nou(`pos ${nom}`);
    so.escolta(0, 0, 0);
    so.desDe(font); // la pista que deixa el HUD abans que el motor faci sonar la porta
    so.porta(false);
    const [esq, dre] = picsPerCanal(await off.startRendering());
    posicional[nom] = { esq, dre };
  }

  // Volums: el mateix efecte amb els canals canviats.
  const comparacions = {};
  for (const [nom, volums] of Object.entries({
    'passa · tot a lloc': {},
    'passa · efectes=0': { efectes: 0 },
    'passa · general=0.35': { general: 0.35 },
    'ambient · ambient=0': { ambient: 0 },
  })) {
    const { so, off } = await nou(nom, volums);
    if (nom.startsWith('ambient')) so.ambient();
    else so.passa();
    comparacions[nom] = await analitza(off);
  }

  // Silenci: amb `mut` no hi ha d'haver ni una mostra.
  const { so: soMut, off: offMut } = await nou('mut');
  soMut.mut = true;
  comparacions['mut (N)'] = await analitza(offMut);

  return { taula, pics, comparacions, posicional };
};

/* --------------------------------------------------- 3: la pàgina de debò */

/** Volum, silenci, tecles i veus. */
const CONTROLS = async () => {
  const { so } = await import('/so.js');
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  so.desperta();
  await espera(200);
  const estat = { context: so.ctx?.state, mescla: !!so.canals };

  // El lliscant del HUD ha de moure el guany de debò, no només la variable.
  const lliscant = document.querySelector('#vol-general');
  lliscant.value = '25';
  lliscant.dispatchEvent(new Event('input', { bubbles: true }));
  await espera(250);
  estat.lliscantA25 = +so.mestre.gain.value.toFixed(3);

  // Tecles + i −.
  const tecla = (key) => dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  tecla('+');
  tecla('+');
  await espera(250);
  estat.despresDeDosMes = +so.mestre.gain.value.toFixed(3);
  tecla('-');
  await espera(250);
  estat.despresDUnMenys = +so.mestre.gain.value.toFixed(3);

  // N silencia i torna.
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n', bubbles: true }));
  await espera(250);
  estat.mutGuany = +so.mestre.gain.value.toFixed(3);
  estat.mutAlHud = document.querySelector('#so-estat')?.textContent;
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n', bubbles: true }));
  await espera(250);
  estat.desmutGuany = +so.mestre.gain.value.toFixed(3);

  // Les veus: les dues han d'estar registrades (intro i tutorial) i la del
  // tutorial ha d'haver entrat al graf, que el context ja corre.
  estat.veusRegistrades = so.veus.length;
  estat.veusAlGraf = so.veus.filter((v) => v.alGraf).length;
  so.posaVolum('veu', 0.3);
  await espera(250);
  estat.veuCanalReal = +so.canals.veu.gain.value.toFixed(3);
  estat.veusPlaB = so.veus.filter((v) => !v.alGraf).map((v) => +v.element.volume.toFixed(3));

  // Es deixen uns volums reconeixibles per comprovar que es recorden.
  so.posaVolum('general', 0.42);
  so.posaVolum('efectes', 0.66);
  so.posaVolum('ambient', 0.11);
  so.posaVolum('veu', 0.77);
  return estat;
};

/** Que els sons es disparin jugant, i amb la panoràmica que toca. */
const JUGANT = async () => {
  const { so } = await import('/so.js');
  const joc = window.__CV.joc;
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  // Comptadors damunt dels efectes, i la panoràmica que ha calculat cada un.
  const comptes = {};
  const pans = {};
  for (const nom of ['passa', 'porta', 'obre', 'tanca', 'descobreix', 'confirma', 'error', 'telefon']) {
    const original = so[nom].bind(so);
    comptes[nom] = 0;
    so[nom] = (...a) => {
      comptes[nom]++;
      const abans = so.situa.bind(so);
      so.situa = (font) => {
        const r = abans(font);
        if (font) pans[nom] = +r.pan.toFixed(3);
        return r;
      };
      const r = original(...a);
      so.situa = abans;
      return r;
    };
  }

  // Caminar: les passes surten del balanceig de la càmera, així que cal que
  // el joc es cregui que té el punter agafat.
  const llenc = document.querySelector('#llenc');
  Object.defineProperty(document, 'pointerLockElement', { get: () => llenc, configurable: true });
  // Es prova en dues direccions: el punt de sortida pot tenir una paret al
  // davant, i un jugador que no es mou no ha de fer passes (ni la prova ha de
  // dir que el so falla per això). Es mesura quant s'ha caminat.
  let caminat = 0;
  for (const gir of [0, Math.PI / 2, Math.PI]) {
    const d0 = { ...joc.motor.camera.position };
    joc.motor.gir = gir;
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
    await espera(2000);
    dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
    await espera(100);
    caminat += Math.hypot(joc.motor.camera.position.x - d0.x, joc.motor.camera.position.z - d0.z);
  }

  // Una porta: s'hi va al davant i s'obre amb E, com ho faria el jugador.
  const porta = joc.motor.portes.find((p) => !p.oberta);
  joc.motor.situa(porta.x + (porta.vertical ? 1.8 : 0), porta.z + (porta.vertical ? 0 : 1.8), 0);
  await espera(150);
  joc.motor.calculaDavant();
  joc.interactua();
  await espera(300);

  // Un secret: obrir-lo per primera vegada ha de sonar a troballa.
  const privat = [...joc.motor.objectes.values()].find((o) => o.dades.tipus === 'privat');
  joc.motor.situa(privat.dades.x, privat.dades.z + 2.2, 0);
  await espera(150);
  joc.motor.calculaDavant();
  joc.interactua();
  await espera(300);
  joc.tanca();

  // Votar a la pissarra.
  const pissarra = joc.motor.objectes.get('pissarra');
  joc.motor.situa(pissarra.dades.x, pissarra.dades.z + 2.2, 0);
  await espera(150);
  joc.motor.calculaDavant();
  joc.interactua();
  await espera(200);
  await joc.triaOpcio(0);
  await espera(500);

  // L'error: una opció que no existeix. És l'únic so que no es pot disparar
  // jugant bé, i per això es prova demanant una cosa impossible.
  joc.motor.calculaDavant();
  joc.interactua();
  await espera(200);
  await joc.triaOpcio(99);
  await espera(200);
  joc.tanca();

  // El telèfon: la pregunta s'escriu i es truca des del botó de la targeta.
  const telefon = joc.motor.objectes.get('telefon');
  joc.motor.situa(telefon.dades.x + 2.2, telefon.dades.z, Math.PI / 2);
  await espera(150);
  joc.motor.calculaDavant();
  joc.interactua();
  await espera(200);
  const camp = document.querySelector('#pregunta-pnj');
  if (camp) {
    camp.value = 'quants llits queden';
    document.querySelector('#truca')?.click();
    await espera(400);
  }
  joc.tanca();

  // Panoràmica amb la càmera de debò: un punt a quatre metres a la dreta del
  // jugador ha de sonar a la dreta, i el mateix punt a l'esquerra, a
  // l'esquerra. La dreta del motor amb gir `g` és (cos g, −sin g).
  const cam = joc.motor.camera.position;
  const g = joc.motor.gir;
  const dreta = so.situa({ x: cam.x + 4 * Math.cos(g), z: cam.z - 4 * Math.sin(g) });
  const esquerra = so.situa({ x: cam.x - 4 * Math.cos(g), z: cam.z + 4 * Math.sin(g) });
  return {
    comptes,
    pans,
    telefonDemanat: !!camp,
    metresCaminats: +caminat.toFixed(2),
    panDreta: +dreta.pan.toFixed(3),
    panEsquerra: +esquerra.pan.toFixed(3),
    guanyA4m: +dreta.guany.toFixed(3),
  };
};

/** Estona llarga jugant: no hi pot quedar cap cadena viva. */
const FUGUES = async () => {
  const { so } = await import('/so.js');
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const efectes = [
    () => so.passa(),
    () => so.porta(true),
    () => so.obre(),
    () => so.confirma(),
    () => so.error(),
    () => so.tanca(),
    () => so.descobreix(),
    () => so.avis(),
    () => so.telefon(),
  ];
  // Caminant de debò mentre es disparen efectes: és el cas pitjor, el fil
  // principal ocupat amb el 3D i centenars de cadenes obrint-se i tancant-se.
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
  const marques = [];
  for (let i = 0; i < 600; i++) {
    const t0 = performance.now();
    efectes[i % efectes.length]();
    marques.push(performance.now() - t0);
    if (i % 10 === 9) await espera(16);
  }
  dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
  const justDespres = so.vius;
  const traça = [];
  for (let k = 0; k < 6; k++) {
    await espera(1000);
    traça.push(so.vius);
  }
  return {
    crides: 600,
    justDespres,
    traça,
    msPrimeres50: +(marques.slice(0, 50).reduce((a, b) => a + b, 0) / 50).toFixed(3),
    msUltimes50: +(marques.slice(-50).reduce((a, b) => a + b, 0) / 50).toFixed(3),
  };
};

/* ----------------------------------------------------------------- guió */

async function sala() {
  const r = await fetch(`${BASE}/api/partida`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ segons_per_fase: 9999 }),
  }).then((x) => x.json());
  return r.codi;
}

async function entra(pagina, codi) {
  await pagina.waitForSelector('.graella-tria', { timeout: 30000 });
  await pagina.click('#btn-normes');
  await pagina.waitForSelector('.normes', { timeout: 15000 });
  await pagina.click('#btn-comenca');
  await pagina.waitForSelector('#llenc', { timeout: 90000 });
  await pagina.waitForFunction(() => !!window.__CV?.joc?.motor, { timeout: 30000 });
  // La targeta de missió tapa la pantalla: es treu com ho faria el jugador.
  if (await pagina.locator('#missio-ok').count()) await pagina.click('#missio-ok');
  await pagina.waitForTimeout(300);
}

(async () => {
  const navegador = await chromium.launch({ args: ARGS });
  const pagina = await navegador.newPage();
  const errors = [];
  // Conduir el joc des d'un guió fa que `requestPointerLock()` es cridi sense
  // cap gest de l'usuari i el navegador es queixa. És un artefacte de la
  // prova, no del joc: jugant, el clic sempre hi és.
  const artefacte = (t) => /Pointer Lock/i.test(t);
  pagina.on('pageerror', (e) => {
    if (!artefacte(String(e))) errors.push(String(e));
  });
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !artefacte(m.text())) errors.push(`console: ${m.text()}`);
  });

  // 1 i 2) Mesures fora de línia.
  await pagina.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  const { taula, pics, comparacions, posicional } = await pagina.evaluate(MESURES);

  console.log('\n=== Pic, durada i clipatge de cada efecte (sortida final, 48 kHz) ===');
  console.log('efecte               pic     rms      durada   clips');
  for (const f of taula) {
    console.log(
      `${f.efecte.padEnd(20)} ${String(f.pic).padEnd(7)} ${String(f.rms).padEnd(8)} ${String(f.durada).padEnd(8)} ${f.clips}`,
    );
  }
  console.log('\nPics de vuit passes seguides:', pics.join(', '));
  console.log('\n=== So posicional (porta tancant-se, pic per canal) ===');
  for (const [nom, m] of Object.entries(posicional)) {
    console.log(`${nom.padEnd(16)} esquerre ${String(m.esq).padEnd(7)} dret ${m.dre}`);
  }
  console.log('\n=== Control de volum (mateix efecte, canals canviats) ===');
  for (const [nom, m] of Object.entries(comparacions)) {
    console.log(`${nom.padEnd(22)} pic ${String(m.pic).padEnd(7)} rms ${m.rms}`);
  }

  // 3) La intro: narració abans de tocar res, o sigui sense AudioContext.
  const codi = await sala();
  await pagina.goto(`${BASE}/?sala=${codi}&rol=logistica&nom=Mesura`, { waitUntil: 'domcontentloaded' });
  await pagina.waitForSelector('#intro', { timeout: 30000 });
  const veuIntro = await pagina.evaluate(async () => {
    const { so } = await import('/so.js');
    const abans = so.veus.map((v) => ({ alGraf: v.alGraf, volum: +v.element.volume.toFixed(3) }));
    so.posaVolum('veu', 0.4);
    so.posaVolum('general', 0.5);
    const esperat = +(0.4 * 0.5).toFixed(3);
    const despres = so.veus.map((v) => +v.element.volume.toFixed(3));
    so.mut = true;
    so.aplicaVeuDirecta();
    const silenciada = so.veus.map((v) => +v.element.volume.toFixed(3));
    so.mut = false;
    so.aplicaVeuDirecta();
    return { registrades: so.veus.length, abans, esperat, despres, silenciada, contexte: so.ctx?.state ?? 'cap' };
  });
  console.log('\n=== La veu de la intro (sense cap gest encara: no hi ha mescla) ===');
  console.log(veuIntro);
  await pagina.click('#intro-salta');

  // 3) Dins de la partida: controls, veus i sons jugant.
  await entra(pagina, codi);
  const controls = await pagina.evaluate(CONTROLS);
  console.log('\n=== Control de volum, silenci i veus a la partida ===');
  console.log(controls);

  const hud = await pagina.evaluate(() => {
    const control = document.querySelector('#so-control');
    const boto = document.querySelector('#so-boto');
    if (!control || !boto) return { hiEs: false };
    const r = () => control.getBoundingClientRect();
    const xoca = (sel) => {
      const o = document.querySelector(sel)?.getBoundingClientRect();
      const c = r();
      return !!o && c.left < o.right && o.left < c.right && c.top < o.bottom && o.top < c.bottom;
    };
    const plegat = control.classList.contains('plegat');
    const trepitja = ['#minimapa', '#baix', '#dalt-dre', '#tasques'].filter(xoca);
    boto.click();
    const obert = !control.classList.contains('plegat');
    const canals = [...document.querySelectorAll('#so-mescla input[type=range]')].map((i) => i.id);
    boto.click();
    // La regla del HUD: res que es llegeixi de passada pot passar de 30
    // caràcters. Aquí es mira només el control de so —el que hi hagi a la
    // resta del HUD el vigila la prova e2e, que és de qui és.
    const llargs = [...document.querySelectorAll('#so-control, #so-control *')]
      .filter((el) => !el.children.length)
      .map((el) => (el.textContent || '').trim())
      .filter((t) => t.length > 30);
    return {
      hiEs: true,
      plegatPerDefecte: plegat,
      esDesplega: obert,
      esTornaAPlegar: control.classList.contains('plegat'),
      trepitja,
      canals,
      textosLlargsAlControl: llargs,
    };
  });
  console.log('\n=== Control del HUD ===');
  console.log(hud);

  const jugant = await pagina.evaluate(JUGANT);
  console.log('\n=== Sons disparats jugant (i panoràmica calculada) ===');
  console.log(jugant);

  const fugues = await pagina.evaluate(FUGUES);
  console.log('\n=== Fuites de nodes després de 600 efectes caminant ===');
  console.log(fugues);

  // 3) Es recorda en recarregar?
  await pagina.reload({ waitUntil: 'domcontentloaded' });
  await pagina.waitForTimeout(1500);
  const recordat = await pagina.evaluate(async () => {
    const { so } = await import('/so.js');
    return { volums: so.volums, mut: so.mut, desat: localStorage.getItem('codi-vermell-volums') };
  });
  console.log('\n=== Després de recarregar ===');
  console.log(recordat);

  console.log('\nErrors de pàgina:', errors.length ? errors : 'cap');
  await navegador.close();

  const malament = [];
  if (errors.length) malament.push('errors de pàgina');
  if (taula.some((f) => f.clips > 0 || f.pic > 1)) malament.push('clipatge');
  if (fugues.traça.at(-1) !== 0) malament.push('cadenes de nodes penjades');
  if (!hud.hiEs || hud.trepitja.length) malament.push('el control del HUD falla o tapa alguna cosa');
  if (hud.textosLlargsAlControl?.length) malament.push('text massa llarg al control de so');
  if (Math.abs(controls.lliscantA25 - 0.25) > 0.01) malament.push('el lliscant no mou el guany');
  if (controls.mutGuany !== 0) malament.push('la N no silencia');
  if (controls.despresDeDosMes <= 0.25 || controls.despresDUnMenys >= controls.despresDeDosMes) {
    malament.push('les tecles + i − no mouen el volum');
  }
  if (veuIntro.despres.some((v) => Math.abs(v - veuIntro.esperat) > 0.01)) malament.push('la veu de la intro no obeeix');
  if (veuIntro.silenciada.some((v) => v !== 0)) malament.push('la veu de la intro no es silencia');
  const muts = Object.entries(jugant.comptes).filter(([, n]) => n === 0).map(([k]) => k);
  if (muts.length) malament.push(`no es dispara jugant: ${muts.join(', ')}`);
  if (jugant.metresCaminats < 1) malament.push('el jugador no s\'ha mogut: la prova de passes no val');
  if (!(jugant.panDreta > 0.5) || !(jugant.panEsquerra < -0.5)) malament.push('la panoràmica no segueix la càmera');
  if (Math.abs(recordat.volums.general - 0.42) > 0.001) malament.push('els volums no es recorden');
  console.log(malament.length ? `\nFALLA: ${malament.join('; ')}` : '\nTOT BÉ');
  process.exit(malament.length ? 1 : 0);
})();
