/**
 * Genera els rètols del vídeo com a imatges PNG.
 *
 *   node video/retols.js <carpeta-de-sortida>
 *
 * Es fa així i no amb el filtre `drawtext` d'ffmpeg per dues raons. La primera
 * és pràctica: moltes compilacions d'ffmpeg vénen sense `drawtext` (cal
 * libfreetype) i el muntatge petava amb «No such filter: drawtext» —aquesta
 * n'és una. La segona és de qualitat: així els rètols fan servir la MATEIXA
 * tipografia que l'aplicació, Barlow Condensed, que ja viu al repositori.
 *
 * Sense dependències de Node: es dibuixa amb HTML i es converteix amb el
 * Chromium que ja porta Playwright.
 *
 * Quatre cartells:
 *   titol.png        portada del vídeo
 *   final.png        tancament
 *   equilibri-1.png  el problema que teníem, amb la xifra en gran
 *   equilibri-2.png  què es va canviar i què va passar
 *
 * Els dos de l'equilibri són l'única cosa del vídeo que no es pot ensenyar
 * jugant: uns números que surten de simular nits senceres. La comparació és
 * de DUES barres i prou, amb el número escrit al costat de cada una: sense
 * eixos, sense quadrícula i sense llegenda, perquè amb dues dades qualsevol
 * cosa més és decoració que tapa la lectura. Les dues barres són del mateix
 * color perquè són la mateixa mesura en dues situacions, no dues coses
 * diferents; el que es ressalta és la diferència, que és el que es vol dir.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');

const AMPLE = 1600;
const ALT = 1000;
const DIR_FONTS = path.join(__dirname, '..', 'public', 'fonts');

const COLORS = {
  fons: '#070b0a',
  vermell: '#ff4d5e',
  tinta: '#dde8e4',
  tinta2: '#9db0ab',
  fosfor: '#3ddc97',
  apagat: '#647872',
  groc: '#ffd23f',
};

function fontBase64(fitxer) {
  return fs.readFileSync(path.join(DIR_FONTS, fitxer)).toString('base64');
}

function estilComu() {
  return `
    @font-face{font-family:'Barlow Condensed';font-weight:700;
      src:url(data:font/woff2;base64,${fontBase64('barlow-condensed-700.woff2')}) format('woff2');}
    @font-face{font-family:'Barlow Condensed';font-weight:600;
      src:url(data:font/woff2;base64,${fontBase64('barlow-condensed-600.woff2')}) format('woff2');}
    @font-face{font-family:'IBM Plex Mono';font-weight:400;
      src:url(data:font/woff2;base64,${fontBase64('plex-mono-400.woff2')}) format('woff2');}
    *{margin:0;padding:0;box-sizing:border-box}
    html,body{width:${AMPLE}px;height:${ALT}px;background:${COLORS.fons};overflow:hidden}
    body{display:grid;place-items:center;text-align:center;
      font-family:'IBM Plex Mono',monospace;color:${COLORS.tinta}}
    .cond{font-family:'Barlow Condensed',sans-serif;font-weight:700;
      text-transform:uppercase;letter-spacing:.03em;line-height:.92}
  `;
}

/** Rètol de títol inicial. */
function titol() {
  return `<style>${estilComu()}
    .marca{font-size:168px}
    .marca .a{color:${COLORS.vermell};display:block}
    .marca .b{color:${COLORS.tinta};display:block}
    .sub{margin-top:34px;font-size:27px;color:${COLORS.tinta};letter-spacing:.02em}
    .autor{margin-top:16px;font-size:20px;color:${COLORS.apagat}}
    .ratlla{width:220px;height:2px;background:${COLORS.vermell};margin:30px auto 0}
  </style>
  <div>
    <div class="cond marca"><span class="a">CODI</span><span class="b">VERMELL</span></div>
    <div class="ratlla"></div>
    <div class="sub">Quatre de guàrdia. Que no se’n mori cap.<br>Però un de vosaltres vol que se’n morin tres.</div>
    <div class="autor">Pau Olivé Moreno</div>
  </div>`;
}

/** Rètol de tancament. */
function final() {
  return `<style>${estilComu()}
    .marca{font-size:112px;color:${COLORS.vermell}}
    .ordre{margin-top:30px;font-size:26px;color:${COLORS.fosfor}}
    .dades{margin-top:22px;font-size:21px;color:${COLORS.tinta2};line-height:1.9}
    .autor{margin-top:34px;font-size:19px;color:${COLORS.apagat}}
    .ratlla{width:180px;height:2px;background:${COLORS.vermell};margin:26px auto}
  </style>
  <div>
    <div class="cond marca">CODI VERMELL</div>
    <div class="ratlla"></div>
    <div class="ordre">npm start — sense dependències</div>
    <div class="dades">
      4 càrrecs · 3 rondes · 1 que la lia · 10 minuts per nit<br>
      Companys de la màquina sense model i un agent de llenguatge amb banc local<br>
      Es juga sense xarxa i no es juga mai igual
    </div>
    <div class="autor">Pau Olivé Moreno</div>
  </div>`;
}

/**
 * Cartell 1 de l'equilibri: el problema, en una xifra.
 *
 * Una sola dada no és un gràfic: és un número gros amb la frase que l'explica
 * a sota. Dibuixar-hi una barra sola seria pintar una comparació que no hi és.
 */
function equilibri1() {
  return `<style>${estilComu()}
    body{place-items:center}
    .caixa{width:1280px;text-align:left}
    .cap{font-size:30px;letter-spacing:.22em;color:${COLORS.apagat};text-transform:uppercase}
    .titol{font-size:76px;margin-top:10px;color:${COLORS.tinta}}
    .xifra{font-size:270px;color:${COLORS.vermell};line-height:.86;margin-top:28px}
    .xifra small{font-size:96px}
    .peu{font-size:30px;color:${COLORS.tinta};margin-top:26px;line-height:1.5}
    .peu b{color:${COLORS.vermell};font-weight:400}
    .nota{font-size:22px;color:${COLORS.apagat};margin-top:26px;line-height:1.6}
    .ratlla{width:200px;height:2px;background:${COLORS.vermell};margin:24px 0}
  </style>
  <div class="caixa">
    <div class="cap">L’equilibri, mesurat</div>
    <div class="cond titol">La primera versió no tenia joc</div>
    <div class="ratlla"></div>
    <div class="cond xifra">98<small>%</small></div>
    <div class="peu">de les nits les guanyava <b>qui la lia</b> sense moure un dit.</div>
    <div class="nota">Amb quatre companys de la màquina i zero sabotatge: la nit matava sola.</div>
  </div>`;
}

/**
 * Cartell 2: què es va canviar i on ha quedat.
 *
 * Dues barres, el número escrit al costat de cada una i la diferència
 * marcada: és l'única cosa que s'ha de poder llegir d'una ullada. Les barres
 * comparteixen escala (el 100 % és el mateix ample) perquè si no, la
 * comparació seria un dibuix i no una mesura.
 */
function equilibri2() {
  const MAX = 420; // px per al 100 %
  const barra = (etiqueta, valor, fort) => `
    <div class="fila">
      <span class="et">${etiqueta}</span>
      <span class="pista"><i style="width:${Math.round((valor / 100) * MAX)}px;
        background:${fort ? COLORS.vermell : COLORS.apagat}"></i></span>
      <b class="num" style="color:${fort ? COLORS.vermell : COLORS.tinta2}">${valor} %</b>
    </div>`;
  return `<style>${estilComu()}
    body{place-items:center}
    .caixa{width:1200px;text-align:left}
    .cap{font-size:30px;letter-spacing:.22em;color:${COLORS.apagat};text-transform:uppercase}
    .titol{font-size:78px;margin-top:10px;color:${COLORS.tinta}}
    .ratlla{width:200px;height:2px;background:${COLORS.vermell};margin:22px 0 30px}
    .llista{font-size:25px;color:${COLORS.tinta};line-height:2.05;margin-bottom:38px}
    .llista i{color:${COLORS.fosfor};font-style:normal;margin-right:14px}
    .fila{display:flex;align-items:center;gap:22px;margin-bottom:22px}
    .et{width:430px;font-size:27px;color:${COLORS.tinta}}
    .pista{width:${MAX}px;height:32px;display:block;background:#101a18}
    .pista i{display:block;height:32px;border-radius:0 4px 4px 0}
    .num{font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:44px;letter-spacing:.02em}
    .diff{margin-top:14px;font-size:27px;color:${COLORS.fosfor}}
    .nota{margin-top:30px;font-size:21px;color:${COLORS.apagat}}
  </style>
  <div class="caixa">
    <div class="cap">L’equilibri, mesurat</div>
    <div class="cond titol">Quatre canvis, i on ha quedat</div>
    <div class="ratlla"></div>
    <div class="llista">
      <div><i>01</i>Més ferits que mans: de sis per ronda a onze.</div>
      <div><i>02</i>Els companys no ho veuen tot: la vista s’acaba als vint-i-sis metres.</div>
      <div><i>03</i>El registre de posicions, a salts de deu segons i no continu.</div>
      <div><i>04</i>Acusar té preu: un innocent fora i la nit s’acaba.</div>
    </div>
    ${barra('Qui la lia, sabotejant', 28, true)}
    ${barra('Qui la lia, quiet', 17, false)}
    <div class="diff">Onze punts de diferència: el que fa ell decideix la partida.</div>
    <div class="nota">Nits simulades senceres amb els quatre càrrecs jugats per la màquina.</div>
  </div>`;
}

/**
 * Genera un rètol, amb reintents.
 *
 * El `screenshot` va amb un temps d'espera generós i es reintenta: executant-se
 * just després de la gravació —que deixa un Chromium acabant d'escriure el seu
 * vídeo— els 30 s per defecte no arriben i el muntatge sencer petava amb
 * «page.screenshot: Timeout 30000ms exceeded», després de la gravació ja feta.
 * Val més esperar que perdre-ho tot.
 */
async function dibuixa(pag, desti, nom, html) {
  const fitxer = path.join(desti, nom);
  let ultim;
  for (let intent = 1; intent <= 3; intent++) {
    try {
      await pag.setContent(`<!doctype html><meta charset="utf-8">${html}`, {
        waitUntil: 'load',
        timeout: 30000,
      });
      // Les tipografies van incrustades en base64, així que `fonts.ready` resol
      // de seguida; amb un topall propi per si el navegador va carregat.
      await Promise.race([
        pag.evaluate(() => document.fonts.ready),
        new Promise((r) => setTimeout(r, 5000)),
      ]);
      await pag.screenshot({ path: fitxer, timeout: 120000 });
      console.log(`  ${nom}  ${Math.round(fs.statSync(fitxer).size / 1024)} KB${intent > 1 ? `  (intent ${intent})` : ''}`);
      return;
    } catch (e) {
      ultim = e;
      console.log(`  ${nom}  intent ${intent} fallit: ${e.message.split('\n')[0]}`);
      await new Promise((r) => setTimeout(r, 3000 * intent));
    }
  }
  throw ultim;
}

(async function principal() {
  const desti = process.argv[2] || path.join(__dirname, 'sortida', 'treball');
  fs.mkdirSync(desti, { recursive: true });

  const nav = await chromium.launch();
  const ctx = await nav.newContext({ viewport: { width: AMPLE, height: ALT }, deviceScaleFactor: 1 });
  const pag = await ctx.newPage();

  const feines = [
    ['titol.png', titol()],
    ['final.png', final()],
    ['equilibri-1.png', equilibri1()],
    ['equilibri-2.png', equilibri2()],
  ];

  try {
    for (const [nom, html] of feines) await dibuixa(pag, desti, nom, html);
  } finally {
    await nav.close();
  }
})().catch((e) => {
  console.error('ERROR generant els rètols:', e.message);
  process.exit(1);
});
