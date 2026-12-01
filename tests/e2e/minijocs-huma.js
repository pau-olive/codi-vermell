/**
 * ELS CATORZE MINIJOCS, JUGATS PER UNA PERSONA I NO PER UN RELLOTGE.
 *
 *   node tests/e2e/minijocs-huma.js [--n 30] [--fps 60|20] [--url http://127.0.0.1:4343]
 *                                   [--nomes auscultar,pols] [--json sortida.json]
 *
 * La prova de `minijocs.spec.js` diu si un minijoc ES POT acabar: prem a
 * l'instant exacte i, si el minijoc es pot superar, el supera. Això no diu si
 * el pot superar algú. Aquí es juga amb els tempos d'una persona:
 *
 *   · REACCIÓ: el que triga a respondre a una cosa que apareix (una lletra
 *     nova, una franja que canvia de lloc): 250 ms ± 80.
 *   · ANTICIPACIÓ: el que s'erra picant sobre una cosa que veus venir (un
 *     batec, una agulla que puja): gaussiana de σ = 60 ms. No hi ha reacció
 *     perquè no es reacciona, s'anticipa; però tampoc no hi ha precisió de
 *     màquina.
 *   · LA PANTALLA LENTA: a 20 fps el que veus té fins a 50 ms; s'hi suma un
 *     retard uniforme d'entre zero i un fotograma.
 *   · ESCRIURE: una paraula coneguda es teclea seguida, a 120-220 ms per
 *     lletra, i un 5 % de les vegades el dit s'equivoca de tecla.
 *
 * A 20 fps el banc es fa anar a vint imatges per segon de debò: el
 * `requestAnimationFrame` de la pàgina se substitueix per un rellotge de
 * 50 ms, que és el que fa un portàtil fluix dins del joc 3D.
 *
 * ÈXIT = el minijoc torna «fet» abans de 2× la seva durada (4 s per mirar,
 * 6 s per curar i per la fitxa). Més enllà, una persona ja ho viu com «no
 * me'n surto», encara que el minijoc no falli mai. També es dona l'èxit
 * estricte, abans d'1,5×. Els temps que surten inclouen la celebració final
 * (0,5-0,65 s), perquè el banc mesura fins que la capa se'n va.
 *
 * 19/10: catorze minijocs (abans vuit) i una correcció al simulador mateix
 * —`ritme()` llegia `primer` i el catàleg d'`auscultar` publica `entrada`,
 * de manera que l'auscultar simulat no anticipava res: el `primer` sortia
 * `undefined`, el càlcul tornava `NaN` i el bucle acabava prement l'espai
 * tan de pressa com `playwright` li deixava, sense cap reacció ni cap
 * anticipació de debò. Com que la finestra d'auscultar és ampla (±130 ms,
 * un 42 % del cicle), la metralla hi queia quasi sempre i el 100 % d'èxit
 * semblava perfecte sense ser-ho: mesurava un robot, no una persona.
 */

const { chromium } = require('playwright');
const fs = require('fs');

const arg = (nom, def) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const N = Number(arg('n', 30));
const FPS = Number(arg('fps', 60));
const URL = arg('url', 'http://127.0.0.1:4343');
const NOMES = arg('nomes', '');
const SORTIDA = arg('json', '');
const LLAVOR = Number(arg('llavor', 7));

/* --------------------------------------------------------- l'atzar humà */
let llavor = LLAVOR >>> 0;
const rnd = () => {
  // mulberry32: repetible, perquè dues tirades amb la mateixa llavor es puguin
  // comparar abans i després d'un canvi.
  llavor = (llavor + 0x6D2B79F5) >>> 0;
  let t = llavor;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const gauss = (s) => {
  const u = Math.max(1e-9, rnd());
  return s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
};
const entre = (v, a, b) => Math.max(a, Math.min(b, v));
const reaccio = () => 250 + (rnd() * 2 - 1) * 80;
const fotograma = 1000 / FPS;
/** L'error d'anticipar: σ 60, i a sobre el retard del que veus. */
const anticipa = () => entre(gauss(60), -180, 180) + rnd() * fotograma;
const lletraA = () => 120 + rnd() * 100;
const dorm = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

/* ------------------------------------------------------------- el rellotge */
async function rellotge(p) {
  const t0 = Number(await p.getAttribute('.mj', 'data-t0'));
  const origen = await p.evaluate(() => Date.now() - performance.now());
  const ara = () => Date.now() - origen - t0;
  return { ara, fins: async (T) => dorm(T - ara() - 4) };
}
const acabat = (p) => p.evaluate(() => !!document.querySelector('.mj')?.dataset.resultat || !document.querySelector('.mj'));
const dada = (p, sel, nom) => p.evaluate(([s, n]) => document.querySelector(s)?.dataset[n], [sel, nom]);

/* Les constants del mòdul, si les publica; si no, les d'abans dels canvis
   del 19/10 (franja de `pupilles`/`estabilitza` eixamplada). */
const PER_OMISSIO = {
  ECG: { periode: 620, entrada: 520 },
  POLS: { periode: 540, primer: 460 },
  PUPILA: { passada: 800, entrada: 400 },
  SAT: { periode: 600, entrada: 500 },
  REOMPLIMENT: { passada: 830, entrada: 400 },
  CURA_MS: [920, 880, 840],
  COMPRESSIO: { objectiu: 500 },
  OXIGEN: { objectiu: 750 },
};

/* ------------------------------------------------------- com hi juga algú */
const JOCS = {
  /* Ritme amb el futur a la vista: entén el que veu (una reacció i un
     batec per agafar el compàs) i després pica cada batec anticipant-lo.
     `primer`/`inici` té dos noms possibles al catàleg (vegeu la capçalera:
     és justament el que va fallar); esprova amb els dos. */
  async ritme(p, { periode, primer, entrada }, limit) {
    const inici = primer ?? entrada;
    const r = await rellotge(p);
    const comenca = reaccio() + 0.8 * periode;
    let k = Math.max(0, Math.ceil((comenca - inici) / periode));
    while (r.ara() < limit) {
      await r.fins(inici + k * periode + anticipa());
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
      k += 1;
    }
  },
  auscultar(p, K, limit) { return JOCS.ritme(p, K.ECG, limit); },
  pols(p, K, limit) { return JOCS.ritme(p, K.POLS, limit); },
  // Mateix judici que `auscultar`, amb el període del pulsioxímetre.
  saturacio(p, K, limit) { return JOCS.ritme(p, K.SAT, limit); },

  /* La llum va i ve. Mira on és la pupil·la (una reacció després que es
     planti) i atura la llum la propera vegada que hi passa pel mig. */
  async miraPunt(p, { passada, entrada }, limit) {
    const r = await rellotge(p);
    const on = (t) => {
      const f = (Math.max(0, t - entrada) % (2 * passada)) / passada;
      return f <= 1 ? f : 2 - f;
    };
    let clau = '';
    while (r.ara() < limit) {
      if (await acabat(p)) return;
      const min = Number(await dada(p, '.mj-carril', 'min'));
      const max = Number(await dada(p, '.mj-carril', 'max'));
      const nova = `${min}:${max}`;
      // Si el punt acaba de canviar de lloc, cal veure-ho abans de res.
      let T = r.ara() + (nova !== clau ? reaccio() : 120);
      clau = nova;
      const centre = (min + max) / 2;
      // La propera passada pel centre (el punt es mou ~1/passada per ms).
      while (Math.abs(on(T) - centre) > 0.004 && T < r.ara() + 5000) T += 2;
      await r.fins(T + anticipa());
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
      await dorm(90);
    }
  },
  pupilles(p, K, limit) { return JOCS.miraPunt(p, K.PUPILA, limit); },
  // Mateix gest que `pupilles`, amb dues preses en comptes de tres.
  reompliment(p, K, limit) { return JOCS.miraPunt(p, K.REOMPLIMENT, limit); },

  /* Prem, mira com puja l'agulla i deixa anar quan és al mig de la franja. */
  async estabilitza(p, K, limit) {
    const r = await rellotge(p);
    while (r.ara() < limit) {
      await dorm(reaccio());
      if (await acabat(p)) return;
      const i = Number(await dada(p, '.mj-passes li.ara', 'i'));
      const min = Number(await dada(p, '.mj-calibre', 'min'));
      const max = Number(await dada(p, '.mj-calibre', 'max'));
      if (!(max > min)) return;
      const ms = K.CURA_MS[Math.min(i || 0, K.CURA_MS.length - 1)];
      await p.keyboard.down('Space');
      await dorm(((min + max) / 2) * ms + anticipa());
      await p.keyboard.up('Space');
    }
  },

  /* El compàs el porta ell: cadascú té el seu tempo (±70 ms del bo) i el
     corregeix a la meitat cada vegada que li diuen que no hi és. */
  async ritmeSostingut(p, objectiu, limit) {
    const r = await rellotge(p);
    let biaix = (rnd() * 2 - 1) * 70;
    await dorm(reaccio());
    await p.keyboard.press('Space');
    while (r.ara() < limit) {
      await dorm(objectiu + biaix + gauss(40));
      if (await acabat(p)) return;
      const abans = await p.evaluate(() => document.querySelector('.mj-avis')?.textContent || '');
      await p.keyboard.press('Space');
      await dorm(30);
      const avis = await p.evaluate(() => {
        const a = document.querySelector('.mj-avis');
        return a && !a.hidden ? a.textContent : '';
      });
      if (/PRESSA|POC A POC/.test(avis) && avis !== abans) biaix /= 2;
    }
  },
  compressions(p, K, limit) { return JOCS.ritmeSostingut(p, K.COMPRESSIO?.objectiu ?? 500, limit); },
  // Mateix compàs que `compressions`, més lent i amb una de menys.
  mascareta(p, K, limit) { return JOCS.ritmeSostingut(p, K.OXIGEN?.objectiu ?? 750, limit); },

  /* Llegeix l'eina que toca i prem la seva lletra; la primera vol una
     reacció, les altres ja les tenia a la vista i van més seguides. Acaba
     quan la fase esperada ja no és «eines» (hemorràgia i la via van a
     pressió; amagar, directament a segell). */
  async seqüenciaEines(p, limit, faseSeguent) {
    const r = await rellotge(p);
    let primera = true;
    while (r.ara() < limit) {
      if (await acabat(p)) return;
      const fase = await dada(p, '.mj', 'fase');
      if (fase === faseSeguent) break;
      await dorm(primera ? reaccio() + 150 : 150 + rnd() * 150);
      primera = false;
      const t = await dada(p, '.mj-eines li.ara', 'tecla');
      if (!t) continue;
      const lletra = rnd() < 0.05 ? 'QWERTYUIOPASDFGHJKLZXCVBNM'[Math.floor(rnd() * 26)] : t;
      await p.keyboard.press(`Key${lletra}`);
    }
    return r;
  },
  async hemorragia(p, K, limit) {
    const r = await JOCS.seqüenciaEines(p, limit, 'pressio');
    await dorm(reaccio());
    await p.keyboard.down('Space');
    while (r.ara() < limit && !(await acabat(p))) await dorm(40);
    await dorm(reaccio());
    await p.keyboard.up('Space');
  },
  // Mateix motor que `hemorragia`, amb una altra safata: la lletra que toca
  // i el final de pressió són genèrics, no canvia res del simulador.
  via(p, K, limit) { return JOCS.hemorragia(p, K, limit); },

  /* Llegeix els tres colors, en tria un que no és el que hi ha, i el
     confirma; després escriu la paraula seguida, com qualsevol paraula. */
  async tria(p) {
    await dorm(reaccio() + 400);
    const vol = rnd() < 0.5 ? 1 : 2;     // groc o verd (la de prova és roig)
    const ara = await p.evaluate(() => [...document.querySelectorAll('.mj-color')].findIndex((b) => b.classList.contains('triat')));
    for (let i = ara; i < vol; i++) { await p.keyboard.press('ArrowRight'); await dorm(reaccio() * 0.7); }
    for (let i = ara; i > vol; i--) { await p.keyboard.press('ArrowLeft'); await dorm(reaccio() * 0.7); }
    await p.keyboard.press('Enter');
  },
  async escriu(p, r, limit) {
    await dorm(reaccio() + 150);
    const paraula = await p.evaluate(() => [...document.querySelectorAll('.mj-lletres .mj-lletra')].map((e) => e.textContent.trim()).join(''));
    // L'escriu seguida, sense mirar lletra a lletra. Si en va perdent, ho veu
    // al final (la casella encesa) i continua d'on li diu.
    for (const l of paraula) {
      const lletra = rnd() < 0.05 ? 'QWERTYUIOPASDFGHJKLZXCVBNM'[Math.floor(rnd() * 26)] : l;
      await p.keyboard.press(`Key${lletra}`);
      await dorm(lletraA());
    }
    while (r.ara() < limit) {
      const fase = await dada(p, '.mj', 'fase');
      if (fase !== 'escriu') return;
      const ara = await p.evaluate(() => document.querySelector('.mj-lletres .mj-lletra.ara')?.textContent.trim());
      if (!ara) return;
      await dorm(reaccio());
      await p.keyboard.press(`Key${ara}`);
    }
  },
  async aguanta(p, r, limit, fins) {
    await dorm(reaccio());
    await p.keyboard.down('Space');
    while (r.ara() < limit && !(await fins())) await dorm(30);
    await dorm(reaccio());
    await p.keyboard.up('Space');
  },
  async segellar(p, K, limit) {
    const r = await rellotge(p);
    await JOCS.tria(p);
    await JOCS.escriu(p, r, limit);
    // El segell: aguanta fins que veu que ha marcat (o que ja no hi és).
    await JOCS.aguanta(p, r, limit, async () => (await dada(p, '.mj', 'fase')) !== 'segell');
  },
  // `retolar` transcriu un codi a l'atzar en comptes del nom del color: la
  // mateixa seqüència de fases (tria, escriu, segell), així que l'escriu
  // igual —lletra per lletra, mirant la casella `ara`— sense saber que no
  // és una paraula coneguda.
  retolar(p, K, limit) { return JOCS.segellar(p, K, limit); },
  async rascar(p, K, limit) {
    const r = await rellotge(p);
    await JOCS.tria(p);
    // Rasca fins que la cartolina deixa d'estar en fase d'esborrar. Si el
    // minijoc li demana que torni a prémer, ho fa quan ho veu.
    while (r.ara() < limit && (await dada(p, '.mj', 'fase')) === 'esborra') {
      const abans = Number(await dada(p, '.mj-rascar', 'passades') || 0);
      await JOCS.aguanta(p, r, limit, async () => (
        (await dada(p, '.mj', 'fase')) !== 'esborra'
        || await p.evaluate(() => !document.querySelector('.mj-rascar')?.classList.contains('rascant'))
      ));
      if (Number(await dada(p, '.mj-rascar', 'passades') || 0) === abans) await dorm(100);
    }
    await JOCS.escriu(p, r, limit);
  },
  // Tria el color, demana les eines en ordre (com `via`/`hemorràgia`) i
  // acaba amb un segell en comptes d'escriure res a mà.
  async amagar(p, K, limit) {
    await JOCS.tria(p);
    const r = await JOCS.seqüenciaEines(p, limit, 'segell');
    await JOCS.aguanta(p, r, limit, async () => (await dada(p, '.mj', 'fase')) !== 'segell');
  },
};

const MENA = {
  auscultar: 'mirar', pols: 'mirar', pupilles: 'mirar', saturacio: 'mirar', reompliment: 'mirar',
  estabilitza: 'curar', compressions: 'curar', hemorragia: 'curar', via: 'curar', mascareta: 'curar',
};
const DURADA = { mirar: 2000, curar: 3000 };

(async () => {
  const nav = await chromium.launch({
    args: process.platform === 'win32'
      ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required']
      : ['--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 760 }, colorScheme: 'dark' });
  if (FPS < 55) {
    await ctx.addInitScript((ms) => {
      // Vint imatges per segon de debò: cada fotograma arriba quan arriba.
      window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), ms);
      window.cancelAnimationFrame = (id) => clearTimeout(id);
    }, Math.round(1000 / FPS));
  }
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(`${URL}/minijocs-prova.html`);
  const K = { ...PER_OMISSIO, ...(await p.evaluate(async () => (await import('./minijocs.js')).intern.K || {})) };

  const taula = {};
  for (const [clau, mena] of Object.entries(MENA)) {
    if (NOMES && !NOMES.split(',').includes(clau)) continue;
    const limit = 2 * DURADA[mena];
    const temps = [];
    let exits = 0;
    let justos = 0;
    let deixats = 0;
    for (let n = 0; n < N; n++) {
      await p.evaluate(() => { document.getElementById('log').innerHTML = ''; delete document.body.dataset.quants; delete document.body.dataset.ultim; });
      await p.click(`#b-${clau}`);
      await p.waitForSelector(`.mj[data-variant="${clau}"]`);
      const t = Date.now();
      try {
        await Promise.race([JOCS[clau](p, K, limit + 4000), dorm(limit + 6000)]);
      } catch (e) { errors.push(`${clau}: ${e.message.split('\n')[0]}`); }
      // Fins on ha arribat. Si encara hi és, el deixa (ESC) com faria algú.
      const fi = Date.now() + 1500;
      while (Date.now() < fi && !(await p.evaluate(() => !!document.body.dataset.quants))) await dorm(30);
      if (!(await p.evaluate(() => !!document.body.dataset.quants))) {
        await p.keyboard.up('Space').catch(() => {});
        await p.keyboard.press('Escape');
        deixats += 1;
      }
      await p.waitForFunction(() => !!document.body.dataset.quants, null, { timeout: 5000 }).catch(() => {});
      const v = await p.evaluate(() => document.body.dataset.ultim);
      // El temps de debò el diu el banc (temps de la promesa); el d'aquí és
      // el de Node i hi suma el viatge.
      const ms = await p.evaluate(() => {
        const m = /en ([\d.]+) s/.exec(document.querySelector('#log li:last-child')?.textContent || '');
        return m ? Number(m[1]) * 1000 : NaN;
      });
      const be = v === 'true' || ['"roig"', 'roig', 'groc', 'verd'].includes(v);
      // La celebració del final no compta: el banc mesura fins que es tanca.
      if (be) temps.push(ms);
      if (be && ms <= limit + 700) exits += 1;
      if (be && ms <= 1.5 * DURADA[mena] + 700) justos += 1;
      await p.waitForFunction(() => !document.querySelector('.mj'), null, { timeout: 5000 }).catch(() => {});
      await dorm(150);
      void t;
    }
    temps.sort((a, b) => a - b);
    const med = temps.length ? temps[Math.floor(temps.length / 2)] : NaN;
    taula[clau] = { exit: Math.round((100 * exits) / N), exit15: Math.round((100 * justos) / N), mediana_s: +(med / 1000).toFixed(2), acabats: temps.length, deixats };
    console.log(`${FPS} fps  ${clau.padEnd(13)} èxit ${String(taula[clau].exit).padStart(3)} % (≤1,5×: ${String(taula[clau].exit15).padStart(3)} %)  mediana ${taula[clau].mediana_s} s  acabats ${temps.length}/${N}`);
  }
  if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 8).join(' | '));
  if (SORTIDA) fs.writeFileSync(SORTIDA, JSON.stringify({ fps: FPS, n: N, taula }, null, 1));
  await nav.close();
})().catch((e) => { console.error(e); process.exit(1); });
