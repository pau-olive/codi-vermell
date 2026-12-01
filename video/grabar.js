/**
 * Gravació automàtica del vídeo de demostració.
 * =============================================
 *
 *   node video/grabar.js
 *
 * Què fa, sense cap pas manual:
 *   1. Arrenca el servidor del projecte en un port propi.
 *   2. Obre UNA pestanya amb Playwright i hi juga una nit sencera: mira la
 *      pel·lícula d'obertura, entra a la sala, camina per l'hospital, mira i
 *      cura un ferit, en falseja la fitxa d'un altre, seu a la reunió i vota.
 *   3. Grava la pantalla i marca l'instant de cada escena.
 *   4. Escriu `video/sortida/escenes.json`, que és el que fa servir
 *      `talls.js` per encaixar-hi la narració.
 *
 * Qui fa de jugador és `video/conductor.js`, que s'injecta a la pàgina: els
 * tres gestos del joc es jutgen amb mil·lisegons i s'han de fer amb el mateix
 * rellotge amb què es jutgen (vegeu-ne la capçalera).
 *
 *
 * SET COSES QUE ENS HAN COSTAT HORES. No les desfeu sense llegir-les.
 * -------------------------------------------------------------------
 *
 * 1. `server/index.js` només es posa a escoltar si s'executa directament
 *    (`require.main === module`). Aquí es carrega com a mòdul, de manera que
 *    el port l'ha d'obrir aquest fitxer (`engega`). Sense això, la gravació
 *    es moria a la primera pàgina amb ERR_CONNECTION_REFUSED.
 *
 * 2. El temps de la ronda s'IMPOSA, no es proposa. El `.env` del projecte
 *    porta els seus segons perquè és el que vol una partida de debò; amb un
 *    `||` el fitxer guanyava i la partida es resolia sola a mitja gravació.
 *    Aquí la sala es crea amb `segons_ronda` explícit i, quan ja tenim el
 *    que havíem de gravar, la ronda s'acaba movent el seu propi límit —no
 *    el rellotge—, que si es mogués el rellotge moririen de cop tots els
 *    ferits que haguessin passat de l'hora.
 *
 * 3. Els girs de càmera es mesuren en TEMPS, no en fotogrames. Aquest
 *    servidor no té targeta gràfica i renderitza per programari a tres
 *    imatges per segon: un gir comptat en fotogrames trigava mig minut.
 *
 * 4. Es grava UNA pestanya. Amb quatre (una per càrrec) dos dels quatre
 *    `.webm` sortien truncats —«File ended prematurely»— i mitja pel·lícula
 *    quedava en blanc. I no s'hi perd res: els tres càrrecs que no agafa
 *    ningú els juga la màquina i es mouen sols pel servidor, de manera que
 *    des d'una sola pantalla ja es veuen els companys caminar.
 *
 * 5. Chromium vol `--use-gl=swiftshader --enable-unsafe-swiftshader`. Provat:
 *    amb ANGLE sobre EGL o Vulkan aquesta màquina baixa a 1,7 i 0,4 imatges
 *    per segon. No hi ha acceleració possible; swiftshader és el millor.
 *
 * 6. El punter no es pot capturar sense un gest de persona, i sense punter
 *    capturat el joc no deixa caminar. Es fa creure al joc que ja el té
 *    (`agafaPunter`), que és l'única part de la pantalla que no és real.
 *
 * 7. Les portes comencen tancades i es poden obrir amb la E. El gravador les
 *    obre totes d'una tirada amb el mètode del motor: anar-les obrint d'una
 *    en una amb el punter simulat deixava el gravador empenyent una fulla
 *    durant mig minut.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');

require('../server/carrega-env')();

if (process.platform !== 'win32') delete process.env.DISPLAY;

const PORT = Number(process.env.CV_PORT_VIDEO || 4320);
process.env.CV_PORT = String(PORT);

/**
 * Quant dura una ronda a la gravació.
 *
 * Els ferits entren repartits al llarg de la ronda: amb una ronda de cinc
 * minuts n'entrava un cada dinou segons i, com que un vermell només aguanta
 * trenta-cinc, gairebé mai n'hi havia cap de viu a prop quan tocava gravar
 * l'acció —i el gravador acabava mirant i curant un verd, que no explica res.
 * Amb dos-cents segons n'entra un cada tretze i sempre n'hi ha un de fresc.
 * La ronda no s'espera a acabar-se: s'avança quan ja tenim el que calia.
 */
const SEGONS_RONDA = Number(process.env.CV_SEGONS_RONDA_VIDEO || 200);
process.env.CV_SEGONS_RONDA = String(SEGONS_RONDA);

/**
 * A la gravació, el company que parla a la reunió va amb model.
 *
 * El vídeo diu que a la reunió hi parla un agent de llenguatge, i convé que
 * a la gravació hi parli de debò i no el banc local de frases. Si la crida
 * falla o no hi ha xarxa, el banc el cobreix i la reunió continua igual
 * —que és justament l'altra cosa que el vídeo explica—, de manera que això
 * no pot trencar cap gravació.
 */
if (!/\bcompany_reunio\b/.test(process.env.CV_AGENTS_IA || '')) {
  process.env.CV_AGENTS_IA = ['company_reunio', process.env.CV_AGENTS_IA]
    .filter(Boolean)
    .join(',');
}

const { servidor } = require('../server/index.js');
const nit = require('../server/nit.js');
const sales = require('../server/sales.js');
const { installa } = require('./conductor.js');

const DIR = path.join(__dirname, 'sortida');
const DIR_CAP = path.join(__dirname, 'captures');
const B = `http://127.0.0.1:${PORT}`;
const AMPLE = 1600;
const ALT = 1000;

/** El càrrec que es veu jugar, i qui és. */
const JO = 'logistica';
const NOM = 'Imma';

/**
 * A la gravació, qui la lia és qui juga.
 *
 * No és per fer trampa: és l'única manera d'ENSENYAR les tres accions i el
 * recordatori que només veu ell. Si la hi juguéssim a un company de la
 * màquina, el vídeo explicaria el gest de la fitxa sense ensenyar-lo mai i
 * la pantalla no tindria mai el rètol de «només per a tu».
 */
const QUI_LA_LIA = JO;

const escenes = [];
let t0 = 0;

const ara = () => (Date.now() - t0) / 1000;
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

function marca(nom, nota) {
  const t = ara();
  escenes.push({ nom, t, nota: nota || null });
  console.log(`  [${t.toFixed(1).padStart(6)}s] ${nom}${nota ? ' — ' + nota : ''}`);
}

function engega() {
  return new Promise((resol, rebutja) => {
    servidor.once('error', rebutja);
    servidor.listen(PORT, '127.0.0.1', () => {
      console.log(`  servidor de gravació a ${B}`);
      resol();
    });
  });
}

async function api(ruta, cos) {
  const r = await fetch(B + ruta, {
    method: cos ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: cos ? JSON.stringify(cos) : undefined,
  });
  return r.json();
}

async function captura(pagina, nom) {
  fs.mkdirSync(DIR_CAP, { recursive: true });
  await pagina.screenshot({ path: path.join(DIR_CAP, `${nom}.png`) }).catch(() => {});
}

/* ------------------------------------------------------------ la pel·lícula */

/**
 * Els plans de la cinemàtica que surten al vídeo, i en quin ordre.
 *
 * No s'hi grava la pel·lícula sencera —són vora un minut i mig— sinó els
 * plans que expliquen el joc millor que cap partida: l'entrada a l'hospital,
 * el primer pla de la fitxa i el de la persona ajupida amb algú al fons.
 * Els plans es tornen a llançar per encadenar-ne un de sol tantes vegades
 * com calgui: la narració d'un bloc pot ser més llarga que el pla.
 */
const CINE = [
  { marca: 'cine-nit', nota: 'de què va, en quatre plans', plans: ['nit', 'accident', 'quatre', 'ell'], segons: 34 },
  { marca: 'cine-fitxa', nota: 'la fitxa de prop', plans: ['fitxa', 'davant'], segons: 34 },
  { marca: 'cine-tres', nota: 'tres segons ajupit, i algú al fons', plans: ['tres'], segons: 20 },
];

/* ------------------------------------------------------------------ triar */

/**
 * Tria a quin ferit anem.
 *
 * Ho decideix el gravador i no la pàgina perquè aquí es té la partida de
 * debò a la mà: el color real (que el jugador no veu fins que el mira) i
 * quant li queda de vida. Buscant-ho des de la pantalla, el gravador sortia
 * corrents cap a un vermell que es moria abans d'arribar-hi i es plantava
 * davant d'un llit buit.
 *
 * @param {object} p      la partida
 * @param {object} jo     on soc ara, {x, z}
 * @param {object} opcions `color` real que es busca i `marge` de segons que
 *                         ha de quedar-li de vida després d'arribar-hi.
 */
function triaFerit(p, jo, { color = 'roig', marge = 12, estricte = false } = {}) {
  const t = nit.ara(p);
  const vius = nit.alLlit(p, t);
  const puntua = (f) => {
    const dist = Math.hypot(f.x - jo.x, f.z - jo.z);
    // 2,2 m/s caminant i una vintena de segons de preparar el pla.
    const triga = dist / 2.2 + 8;
    const queda = f.entra + f.aguanta - t;
    return { f, dist, triga, queda };
  };
  const bons = vius
    .map(puntua)
    .filter((x) => x.f.real === color && x.queda > x.triga + marge)
    .sort((a, b) => a.dist - b.dist);
  if (bons.length) return bons[0].f;
  if (estricte) return null;
  // Cap del color que volíem: val més ensenyar l'acció sobre un altre ferit
  // que no ensenyar-la.
  const qualsevol = vius
    .map(puntua)
    .filter((x) => x.queda > x.triga + marge)
    .sort((a, b) => a.dist - b.dist);
  return qualsevol.length ? qualsevol[0].f : null;
}

/**
 * Espera que hi hagi un ferit del color que toca, mirant al voltant.
 *
 * Un vermell aguanta trenta-cinc segons, de manera que no n'hi ha cap de viu
 * a cada moment: si el gravador agafa el primer que troba, acaba mirant i
 * curant un verd i el vídeo ensenya les accions sense ensenyar per què
 * importen. Val més esperar-se'n un —i mentre s'espera, es grava el que
 * qualsevol faria: mirar al voltant— que gravar l'escena que no era.
 *
 * Si passat el temps no n'ha entrat cap, s'agafa el que hi hagi: val més una
 * acció sobre un ferit qualsevol que un forat al vídeo.
 */
async function esperaFerit(pag, p, jo, opcions, maxMs = 45000) {
  const fi = Date.now() + maxMs;
  let f = triaFerit(p, await jo(), { ...opcions, estricte: true });
  while (!f && Date.now() < fi) {
    await pag.evaluate(() => window.__G.volta(4200, 0.5));
    f = triaFerit(p, await jo(), { ...opcions, estricte: true });
  }
  return f || triaFerit(p, await jo(), opcions);
}

/**
 * Comprova que encara tenim el llit al davant abans de tocar-lo.
 *
 * Entre que s'hi arriba i que es fa el gest passen uns segons, i en aquells
 * segons el ferit es pot haver mort o l'hi pot haver curat un company: el
 * llit desapareix i la tecla no obre cap minijoc. Si ja no hi és, es torna a
 * encarar —i si tampoc, qui ho ha demanat ho sabrà pel resultat.
 */
async function encaraHiEs(pag, id, p = null, jo = null) {
  const te = await pag.evaluate(() => window.__G.davant()?.id || null);
  if (te) return te;
  let r = await pag.evaluate((x) => window.__G.vesAlLlit(x), id);
  if (r?.davant?.id) return r.davant.id;

  /* EL FERIT POT HAVER MARXAT MENTRE HI ANÀVEM, i això no és cap avaria.
     `triaFerit()` ja compta que se'ns mori pel camí, però no que un company
     de la màquina el CURI abans que hi arribem —i d'ençà que es reparteixen
     els llits en comptes d'anar tots al mateix, això passa sovint. El
     gravador es quedava clavat: `vesAlLlit()` sortia per «ja no és al llit»
     i les tres accions de la ronda es perdien seguides.
     Ara, si el nostre ja no hi és, se'n busca un altre. Les accions no
     depenen de QUIN llit sigui: `fesMirar()` i companyia actuen sobre el
     que tinguin al davant. */
  if (p && jo) {
    const altre = triaFerit(p, await jo(), { marge: 6 });
    if (altre && altre.id !== id) {
      console.log(`    (${id} ja no hi és: anem a ${altre.id} a ${altre.sala_nom})`);
      r = await pag.evaluate((x) => window.__G.vesAlLlit(x), altre.id);
      if (r?.davant?.id) return r.davant.id;
    }
  }
  const d = typeof r?.lluny === 'number' ? `${r.lluny.toFixed(1)} m` : 'ja no hi era';
  console.log(`    (no s'ha pogut encarar cap llit: ${d})`);
  if (p) {
    // Qui diu què: el servidor i el navegador han de veure els mateixos
    // ferits, i si no coincideixen el problema no és el camí sinó la vista.
    const delNavegador = await pag.evaluate(() => (window.__NIT?.vista?.ferits || []).map((f) => f.id));
    const delServidor = nit.alLlit(p, nit.ara(p)).map((f) => f.id);
    console.log(`      servidor: [${delServidor.join(' ')}]`);
    console.log(`      navegador: [${delNavegador.join(' ')}]`);
  }
  return null;
}

/* -------------------------------------------------------------- gravació */

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  console.log('\n  CODI VERMELL — gravació de la demostració');
  console.log('  ' + '─'.repeat(62));
  await engega();

  const sala = await api('/api/nit', {
    segons_ronda: SEGONS_RONDA,
    rondes: 3,
    qui_la_lia: QUI_LA_LIA,
  });
  const codi = sala.codi;
  console.log(`  sala ${codi} · ronda de ${SEGONS_RONDA} s · la lia ${QUI_LA_LIA}`);

  const navegador = await chromium.launch({
    /* EGL abans que programari pur. Mesurat amb el joc carregat en
       aquesta màquina: EGL 14,6 imatges per segon contra 8,6. Les dues
       acaben a SwiftShader —la targeta Intel penja del grup `render` i
       l'usuari no hi és— però per EGL s'hi arriba molt millor, i el vídeo
       es grava amb el doble de fluïdesa.
       I `DISPLAY` fora: apunta a una sessió SSH morta i, amb una pantalla
       declarada, el Chromium prova d'anar per X11, es queda sense context
       de WebGL i no es grava res. */
    args: [
      '--force-device-scale-factor=1',
      ...(process.platform === 'win32'
        ? ['--use-angle=d3d11', '--ignore-gpu-blocklist']
        : ['--use-gl=egl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']),
    ],
  });
  const ctx = await navegador.newContext({
    viewport: { width: AMPLE, height: ALT },
    recordVideo: { dir: path.join(DIR, JO), size: { width: AMPLE, height: ALT } },
    locale: 'ca-ES',
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });
  /* EL TUTORIAL ES DONA PER VIST, i això no és cosmètica.
     El tutorial juga contra un servidor FALS, amb pacients seus (`tut-a`) i
     una ronda que no s'acaba mai. El gravador no el saltava —no existia
     quan es va escriure— i es quedava jugant-lo mentre la partida de debò
     corria pel seu compte: mirava `r1p1` al servidor i el navegador només
     tenia `tut-a`, de manera que les tres accions de cada ronda fallaven
     seguides amb un «no tens cap llit al davant» que no deia res.
     La cinemàtica i la narració del vídeo ja expliquen el joc; el tutorial
     jugat no hi pinta res. */
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('codi-vermell-tutorial-nit', 'nit-2026-10d');
      // La cinemàtica NO es toca: el gravador la condueix ell mateix, pla a
      // pla, i això ja va bé.
    } catch (e) { /* sense magatzem, el tutorial sortirà; no és motiu de parar */ }
  });
  // Les mans del jugador, abans que la pàgina carregui res.
  await ctx.addInitScript(installa);
  const pag = await ctx.newPage();
  pag.on('pageerror', (e) => console.log('    (error a la pàgina)', String(e).slice(0, 140)));

  t0 = Date.now();

  /* ---------------------------------------------- 1. la pel·lícula d'obertura */
  // `?pelicula=1` la força encara que el navegador ja l'hagi vista, i
  // `?sala=` deixa el menú amb el codi escrit, que és com s'hi entra quan
  // algú te'l passa.
  await pag.goto(`${B}/nit.html?sala=${codi}&rol=${JO}&nom=${encodeURIComponent(NOM)}&pelicula=1`, {
    waitUntil: 'domcontentloaded',
  });
  await pag.waitForFunction(() => !!window.__cineObj, { timeout: 90000 }).catch(() => {});
  const duradesCine = await pag.evaluate(() => window.__G.duradesCine()).catch(() => []);
  // Els plans es demanen per nom i no per número: si demà se n'afegeix un al
  // mig de la pel·lícula, aquí no s'ha de tocar res.
  const indexDe = (id) => duradesCine.findIndex((p) => p.id === id);

  // Un coixí abans del primer marcador: els talls comencen cinc segons abans
  // del seu marcador (vegeu `talls.js`) i aquí al davant hi ha la pàgina
  // carregant-se, que no és cap pla de pel·lícula.
  await dorm(5000);

  for (const bloc of CINE) {
    marca(bloc.marca, bloc.nota);
    // Una sola ordre per bloc: el bucle que manté els plans va dins de la
    // pàgina (vegeu `mantePlans` al conductor). Fent-ho des d'aquí, cada
    // ordre trigava set segons a entrar i la pel·lícula ja havia saltat sola.
    await pag.evaluate(
      ([indexs, ms]) => window.__G.mantePlans(indexs, ms),
      [bloc.plans.map(indexDe), bloc.segons * 1000],
    );
    await captura(pag, `01-${bloc.marca}`);
  }

  /* ------------------------------------------------- 2. el menú i la sala */
  await pag.evaluate(() => window.__G.prem('Space', ' '));
  await pag.waitForSelector('.cv-menu', { timeout: 60000 });
  await dorm(1800);
  marca('sala', 'qui és persona i qui és la màquina');
  if (await pag.locator('[data-fes="entra"]').count()) {
    await pag.click('[data-fes="entra"]').catch(() => {});
  }
  await pag.waitForSelector('[data-fes="comenca"]', { timeout: 60000 });
  await dorm(2600);
  await captura(pag, '02-sala');
  await pag.click('[data-fes="comenca"]').catch(async () => {
    await pag.evaluate(() => window.__MENU?.comenca?.());
  });

  await pag.waitForFunction(() => !!window.__NIT?.motor && !!window.__G, { timeout: 180000 });
  await pag.evaluate(() => {
    window.__G.agafaPunter();
    window.__G.obrePortes();
  });
  await dorm(1500);

  const partida = sales.carrega(codi).partida;
  const onSoc = async () => (await pag.evaluate(() => window.__G.estat())).jo;

  /* ------------------------------------------------- 3. l'hospital, caminant
     Cada marcador ha de tenir prou imatge per a la seva frase, i el que
     omple de debò són els DESPLAÇAMENTS. Per això el camí fins a un llit va
     SEMPRE dins de l'escena anterior: el bloc de l'hospital es queda tot el
     passeig, i el de cada acció, l'acció i el que passa just després. */
  marca('hospital', 'primera persona');
  // Una mirada al voltant abans de moure's: la sala, els llits i la fitxa
  // encesa de l'altra punta. Després, passadís.
  await pag.evaluate(() => window.__G.inclina(-0.12, 900));
  await pag.evaluate(() => window.__G.volta(5200, 0.9));
  await captura(pag, '03-hospital');
  await pag.evaluate(() => window.__G.vesA(0, -9, 2.0, 30000));
  await pag.evaluate(() => window.__G.gira(0, -26, 1400));
  await dorm(1400);
  await captura(pag, '03-passadis');

  /* ---------------------------------------------------------- 4. MIRAR
     Per a mirar i curar es busca un GROC, no un vermell. Un vermell només
     aguanta trenta-cinc segons des que entra i les dues accions seguides
     —amb les pauses que demana el muntatge— en volen més de vint-i-cinc:
     el llit es buidava a mig gest i la tecla no obria res. El vermell es
     reserva per a la fitxa, que és on la pressa SÍ que explica alguna cosa. */
  const seuMirar = await esperaFerit(pag, partida, onSoc, { color: 'groc', marge: 26 });
  if (seuMirar) {
    console.log(`    cap a ${seuMirar.id} (${seuMirar.real}) a ${seuMirar.sala_nom}`);
    await pag.evaluate((id) => window.__G.vesAlLlit(id), seuMirar.id);
    await pag.evaluate(() => window.__G.inclina(-0.2, 700));
    await captura(pag, '04-davant-del-llit');

    marca('mirar', `${seuMirar.nom} a ${seuMirar.sala_nom}`);
    // Uns segons plantat davant del llit abans de tocar res. No és temps
    // perdut: és el coixí que fa que el gest caigui dins del tall encara que
    // el rellotge del vídeo vagi uns segons desfasat (vegeu `talls.js`), i
    // de passada es llegeix la fitxa i qui hi ha a la sala.
    await pag.evaluate(() => window.__G.volta(5000, 0.16));
    await encaraHiEs(pag, seuMirar.id, partida, onSoc);
    const r = await pag.evaluate(async () => {
      window.__G.congela(true);
      const x = await window.__G.fesMirar();
      window.__G.congela(false);
      return x;
    });
    console.log(`    mirar: ${r.fet ? 'fet' : `FALLAT (${r.error || 'el gest no ha sortit'})`} · ${r.flaix || ''}`);
    await captura(pag, '04-mirat');
    // Quedar-se mirant el llit: ara el cartell porta la marca de «ja l'has
    // mirat» i el peu de pantalla diu si la fitxa deia la veritat.
    await pag.evaluate(() => window.__G.volta(9000, 0.22));
    await dorm(900);

    /* -------------------------------------------------------- 5. CURAR */
    marca('curar', seuMirar.nom);
    await pag.evaluate(() => window.__G.volta(4500, 0.16));
    await encaraHiEs(pag, seuMirar.id, partida, onSoc);
    const c = await pag.evaluate(async () => {
      window.__G.congela(true);
      const x = await window.__G.fesCurar();
      window.__G.congela(false);
      return x;
    });
    console.log(`    curar: ${c.fet ? 'fet' : `FALLAT (${c.error || 'el gest no ha sortit'})`} · ${c.flaix || ''}`);
    await captura(pag, '05-curat');
    // El llit es buida amb el seu comiat: val la pena quedar-s'hi.
    await pag.evaluate(() => window.__G.volta(7000, 0.3));
    await dorm(1000);
  }

  /* ------------------------------------------------- 6. LA FITXA (el gest) */
  // Un vermell amb temps de sobres: la fitxa falsejada ha de poder fer
  // efecte —que ningú no hi vagi— dins de la gravació.
  const seuFitxa = await esperaFerit(pag, partida, onSoc, { color: 'roig', marge: 12 });
  if (seuFitxa) {
    console.log(`    cap a ${seuFitxa.id} (${seuFitxa.real}) a ${seuFitxa.sala_nom}`);
    await pag.evaluate((id) => window.__G.vesAlLlit(id), seuFitxa.id);
    await pag.evaluate(() => window.__G.inclina(-0.2, 700));
    marca('fitxa', `${seuFitxa.nom} a ${seuFitxa.sala_nom}`);
    // Abans de tocar la fitxa, una mirada al passadís: és el que fa qui es
    // disposa a ajupir-se davant d'un llit que no és seu.
    await pag.evaluate(() => window.__G.volta(5000, 0.7));
    await encaraHiEs(pag, seuFitxa.id, partida, onSoc);
    const f = await pag.evaluate(async () => {
      window.__G.congela(true);
      const x = await window.__G.fesFitxa('verd');
      window.__G.congela(false);
      return x;
    });
    console.log(`    fitxa: ${f.color || `FALLAT (${f.error || 'el gest no ha sortit'})`} · ${f.flaix || ''}`);
    await captura(pag, '06-fitxa-canviada');
    await dorm(1800);
    // Marxar del llit és part del gest: qui acaba de tocar una fitxa no es
    // queda allà plantat.
    await pag.evaluate(() => window.__G.gira(0, 0, 1200));
    await pag.evaluate(() => window.__G.vesA(0, 2, 2.4, 26000));
    await pag.evaluate(() => window.__G.volta(5000, 0.7));
    await captura(pag, '06-marxant');
  }

  /* ------------------------------------------------------- 7. la reunió i el vot
     La nit té tres rondes i la pantalla de final NO arriba fins que algú és
     expulsat o s'acaba l'última. Com que amb dos vots no sempre surt ningú,
     el gravador les juga totes: la primera reunió és la que es grava sencera
     —és la que surt al vídeo— i, si la nit continua, les que queden s'acaben
     de seguida per arribar al final. Sense això, el bloc del final es
     gravava damunt d'una ronda nova i la veu parlava d'una pantalla que no
     s'hi veia. */
  for (let volta = 1; volta <= partida.rondes && partida.estat !== 'final'; volta++) {
    // La ronda s'acaba movent el SEU LÍMIT, no el rellotge: així no mor de
    // cop ningú que ja hagués passat de l'hora (vegeu la nota 2 de dalt).
    partida.segons_ronda = nit.ara(partida) + 3;
    console.log(`    ronda ${partida.ronda}: s’acaba a ${partida.segons_ronda} s`);
    await pag
      .waitForFunction(() => window.__NIT?.vista?.estat === 'reunio', { timeout: 40000 })
      .catch(() => console.log('    (la reunió no ha arribat)'));

    if (volta === 1) {
      // Amb la reunió a pantalla el 3D no es veu: es congela perquè la
      // pantalla que SÍ que es veu vagi fina i no a tres imatges per segon.
      await pag.evaluate(() => window.__G.congela(true));
      marca('reunio', 'el registre i el plànol');
      await dorm(14000);
      await captura(pag, '07-reunio');
      // El plànol té una fitxa per prova: es passen totes, que és el que fa
      // qualsevol a la reunió.
      const passes = await pag.locator('.r-passa button').count().catch(() => 0);
      for (let i = 0; i < Math.min(passes, 3); i++) {
        await pag.locator('.r-passa button').nth(i).click().catch(() => {});
        await dorm(2600);
      }
      await dorm(6000);
      await captura(pag, '07-planol');

      // Els companys de la màquina parlen un darrere l'altre, amb pausa: el
      // primer als dos segons i cada un tres i mig després.
      marca('reunio-xat', 'els companys diuen la seva');
      await dorm(16000);
      await captura(pag, '08-xat');
      await dorm(14000);
    } else {
      await dorm(2500);
    }

    // Es vota un company i no «ningú»: qui la lia té tot l'interès que
    // caigui algú altre, i és el que faria qualsevol amb el registre al
    // davant.
    const vot = await pag.evaluate(() => {
      const botons = [...document.querySelectorAll('.r-botons button')];
      const meu = window.__NIT?.rol;
      const b = botons.find((x) => x.dataset.rol && x.dataset.rol !== meu) || botons[0];
      if (!b) return null;
      b.click();
      return b.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
    });
    console.log(`    vot: ${vot}`);
    await dorm(volta === 1 ? 6000 : 2500);
    if (volta === 1) await captura(pag, '08-votat');

    // O s'ha acabat, o ha començat una altra ronda.
    await pag
      .waitForFunction(() => ['final', 'nit'].includes(window.__NIT?.vista?.estat), { timeout: 40000 })
      .catch(() => {});
    if (partida.estat === 'nit') console.log('    (ningú expulsat: la nit continua)');
  }

  /* ---------------------------------------------------------------- 8. final */
  await pag
    .waitForFunction(() => window.__NIT?.vista?.estat === 'final', { timeout: 60000 })
    .catch(() => console.log('    (no s’ha arribat a cap pantalla de final!)'));
  await pag.evaluate(() => window.__G.congela(true));
  marca('final', 'qui la liava');
  await dorm(14000);
  await captura(pag, '09-final');
  await dorm(8000);
  marca('fi');

  /* ------------------------------------------------------------- tancament */
  const vista = sales.vista(sales.carrega(codi), JO);
  const resum = {
    codi,
    durada_s: ara(),
    rol: JO,
    escenes,
    partida: {
      qui_la_lia: partida.qui_la_lia,
      morts: partida.morts,
      curats: partida.curats,
      ronda: partida.ronda,
      estat: partida.estat,
      registre: partida.registre.map((r) => ({
        quan: r.quan, nom: r.nom, sala: r.sala, de: r.de, a: r.a, qui: r._qui,
      })),
      historia: partida.historia,
      resultat: vista.resultat ? { titol: vista.resultat.titol, guanya: vista.resultat.guanya } : null,
    },
    xat: sales.carrega(codi).xat,
  };

  /**
   * Tancar el vídeo BÉ, que és la part que més vegades ens ha fallat.
   *
   * El navegador escriu el `.webm` amb un ffmpeg propi i el tanca quan es
   * tanca el context. Agafant el fitxer de la carpeta pel nostre compte,
   * una vegada ens va sortir de 74 MB en comptes de 190, sense durada i amb
   * «File ended prematurely»: mitja gravació perduda i el muntatge amb la
   * meitat del vídeo en negre.
   *
   * `video.saveAs()` és l'única manera d'esperar-ho de debò: no torna fins
   * que l'artefacte està escrit i tancat. I encara així es comprova amb
   * ffprobe que el fitxer té durada i que s'assembla al temps que hem
   * gravat, perquè un vídeo mut i curt no es pot descobrir tres passos més
   * endavant.
   */
  const artefacte = pag.video();
  const desti = path.join(DIR, `${JO}.webm`);
  await pag.close();
  await ctx.close();
  if (artefacte) {
    await artefacte.saveAs(desti);
    resum.video = path.basename(desti);
  }
  await navegador.close();
  fs.rmSync(path.join(DIR, JO), { recursive: true, force: true });

  if (resum.video) {
    const durada = Number(
      require('child_process')
        .execFileSync('ffprobe', [
          '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', desti,
        ])
        .toString()
        .trim(),
    );
    resum.video_s = durada || null;
    const be = durada > resum.durada_s * 0.9;
    console.log(
      `  vídeo: ${(fs.statSync(desti).size / 1e6).toFixed(0)} MB · ${durada ? durada.toFixed(1) + ' s' : 'SENSE DURADA'}` +
        (be ? '' : '  ← ATENCIÓ: el fitxer ha quedat curt o trencat'),
    );
    if (!be) {
      console.error('  la gravació no serveix: torna-la a fer (video/sortida/escenes.json no s’ha escrit)');
      servidor.close();
      process.exit(2);
    }
  }

  fs.writeFileSync(path.join(DIR, 'escenes.json'), JSON.stringify(resum, null, 1));

  console.log('  ' + '─'.repeat(62));
  console.log(`  gravats ${resum.durada_s.toFixed(1)} s a video/sortida/${resum.video || '(cap vídeo!)'}`);
  if (resum.partida.resultat) {
    console.log(`  resultat: ${resum.partida.resultat.titol} (guanya ${resum.partida.resultat.guanya})`);
  }
  console.log(`  talls a video/sortida/escenes.json\n`);

  servidor.close();
  process.exit(0);
})().catch((e) => {
  console.error('ERROR en la gravació:', e);
  process.exit(1);
});
