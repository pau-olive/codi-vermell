/**
 * Els catorze minijocs, jugats de debò i NOMÉS AMB EL TECLAT.
 *
 * Aquesta és la prova que compta. El catàleg, les durades i el sorteig ja els
 * mira `tests/minijocs.test.js`, però res d'allò no diu si un minijoc ES POT
 * ACABAR: això només ho diu jugar-lo. I s'ha de jugar sense ratolí perquè al
 * joc el punter està capturat —el navegador hi congela `clientX/clientY` i
 * cap botó rep clics—, de manera que una variant que calgués clicar seria una
 * variant injugable dins de la partida encara que al banc de proves anés bé.
 *
 * COM ES JUGA UNA COSA DE RITME EN UNA MÀQUINA LENTA. Aquest servidor no té
 * targeta gràfica i dibuixa poques imatges per segon: esperar a VEURE la
 * porta encesa per prémer-hi no funciona, perquè quan es veu ja ha passat.
 * El minijoc publica l'instant en què s'ha obert (`data-t0`) i les constants
 * són les del mòdul, així que la prova calcula quan cau cada batec i hi prem,
 * que és el que fa també qui hi juga mirant. Les que no van amb el rellotge
 * (la franja de curar, la pupil·la) publiquen al DOM el que el joc jutja, i
 * la prova ho llegeix d'allà en comptes d'endevinar-ho.
 */

const { test, expect } = require('@playwright/test');

const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
const LATENCIA = 12;   // ms que triga una tecla a arribar pel canal de proves

/** Quina acció és cada variant, i què ha de tornar quan surt bé. */
const QUI = {
  auscultar: 'mirar',
  pols: 'mirar',
  pupilles: 'mirar',
  saturacio: 'mirar',
  reompliment: 'mirar',
  estabilitza: 'curar',
  compressions: 'curar',
  hemorragia: 'curar',
  via: 'curar',
  mascareta: 'curar',
};

/** El rellotge del minijoc, vist des d'aquí. Vegeu la capçalera. */
async function rellotge(p) {
  const t0 = Number(await p.getAttribute('.mj', 'data-t0'));
  // L'origen es demana restant DINS de la pàgina: així el viatge d'anada i
  // tornada (que en una màquina ocupada pot ser de mig segon) no hi compta.
  const origen = await p.evaluate(() => Date.now() - performance.now());
  const ara = () => Date.now() - origen - t0;
  return {
    ara,
    async fins(T) { const d = T - ara() - LATENCIA; if (d > 0) await dorm(d); },
  };
}

/**
 * Ja s'ha acabat?
 *
 * Es mira el comptador del banc i no si la capa hi és: en acabar bé, la capa
 * es queda un instant celebrant-ho, i prémer un altre cop en aquell marge
 * tornaria a obrir el minijoc des del botó del banc, que té el focus.
 */
const acabat = (p) => p.evaluate(() => !!document.body.dataset.quants);

/** Els números dels gestos, demanats al mòdul (`intern.K`): així la prova
 *  no se'n queda una còpia vella quan algú els toca. */
const numeros = (p) => p.evaluate(async () => (await import('./minijocs.js')).intern.K);

/** Com es juga cada variant. Totes amb tecles i res més.
 *
 *  Els bucles tenen més voltes que gestos calen a posta: en aquesta màquina
 *  una tecla pot arribar tard i fallar-ne un. Tornar-hi és exactament el que
 *  fa una persona —fallar costa temps, mai l'acció— i evita que la prova es
 *  posi vermella per la càrrega del servidor en comptes de per un error.
 */
const JOCS = {
  // Batecs a ENTRADA + k·PERIODE; en calen tres de bons.
  async auscultar(p) {
    const { ECG } = await numeros(p);
    const r = await rellotge(p);
    for (let i = 0; i < 10; i++) {
      await r.fins(ECG.entrada + i * ECG.periode + 30);
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
    }
  },

  // Igual, a POLS.primer + k·POLS.periode; en calen quatre.
  async pols(p) {
    const { POLS } = await numeros(p);
    const r = await rellotge(p);
    for (let i = 0; i < 12; i++) {
      await r.fins(POLS.primer + i * POLS.periode + 30);
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
    }
  },

  // Tres mirades: el raig va i ve i s'atura sobre la pupil·la, que el minijoc
  // publica al carril.
  async pupilles(p) {
    const { PUPILA } = await numeros(p);
    const r = await rellotge(p);
    const on = (t) => {
      const f = (Math.max(0, t - PUPILA.entrada) % (2 * PUPILA.passada)) / PUPILA.passada;
      return f <= 1 ? f : 2 - f;
    };
    for (let i = 0; i < 9; i++) {
      if (await acabat(p)) return;
      const min = Number(await p.getAttribute('.mj-carril', 'data-min'));
      const max = Number(await p.getAttribute('.mj-carril', 'data-max'));
      const centre = (min + max) / 2;
      let T = r.ara() + 160;
      while (Math.abs(on(T) - centre) > (max - min) / 4 && T < r.ara() + 4000) T += 8;
      await r.fins(T);
      await p.keyboard.press('Space');
      await dorm(180);
    }
  },

  // El mateix judici que `auscultar` (vegeu `finestra()` a minijocs.js), amb
  // un altre aparell i un altre període.
  async saturacio(p) {
    const { SAT } = await numeros(p);
    const r = await rellotge(p);
    for (let i = 0; i < 10; i++) {
      await r.fins(SAT.entrada + i * SAT.periode + 30);
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
    }
  },

  // El mateix gest que `pupilles` (aturar un punt que va i ve), amb dues
  // preses en comptes de tres.
  async reompliment(p) {
    const { REOMPLIMENT } = await numeros(p);
    const r = await rellotge(p);
    const on = (t) => {
      const f = (Math.max(0, t - REOMPLIMENT.entrada) % (2 * REOMPLIMENT.passada)) / REOMPLIMENT.passada;
      return f <= 1 ? f : 2 - f;
    };
    for (let i = 0; i < 6; i++) {
      if (await acabat(p)) return;
      const min = Number(await p.getAttribute('.mj-carril', 'data-min'));
      const max = Number(await p.getAttribute('.mj-carril', 'data-max'));
      const centre = (min + max) / 2;
      let T = r.ara() + 160;
      while (Math.abs(on(T) - centre) > (max - min) / 4 && T < r.ara() + 4000) T += 8;
      await r.fins(T);
      await p.keyboard.press('Space');
      await dorm(180);
    }
  },

  // Tres passes: s'aguanta l'espai i es deixa anar al mig de la franja. Quina
  // passa toca i on és la franja ho diu el DOM, que és on el minijoc publica
  // el que jutja.
  async estabilitza(p) {
    const MS = (await numeros(p)).CURA_MS;
    for (let n = 0; n < 9; n++) {
      if (await acabat(p)) return;
      const ara = await p.$('.mj-passes li.ara');
      if (!ara) return;
      const i = Number(await ara.getAttribute('data-i'));
      const min = Number(await p.getAttribute('.mj-calibre', 'data-min'));
      const max = Number(await p.getAttribute('.mj-calibre', 'data-max'));
      await p.keyboard.down('Space');
      await dorm(((min + max) / 2) * MS[i] - LATENCIA);
      await p.keyboard.up('Space');
      await dorm(260);
    }
  },

  // Compressions a dues per segon: en calen quatre seguides de bones.
  async compressions(p) {
    await p.keyboard.press('Space');
    for (let i = 0; i < 12; i++) {
      await dorm(500 - LATENCIA);
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
    }
  },

  // Les eines en ordre (cada una ensenya la seva lletra) i la pressió final.
  async hemorragia(p) {
    for (let i = 0; i < 4; i++) {
      await p.waitForSelector('.mj-eines li.ara');
      const t = await p.getAttribute('.mj-eines li.ara', 'data-tecla');
      await p.keyboard.press(`Key${t}`);
      await dorm(170);
    }
    await p.waitForSelector('.mj[data-fase="pressio"]');
    await p.keyboard.down('Space');
    await p.waitForSelector('.mj-aguanta.marcat', { timeout: 8000 });
    await p.keyboard.up('Space');
  },

  // El mateix motor que `hemorragia` (seqüència de lletres + pressió final),
  // amb una altra safata.
  async via(p) {
    for (let i = 0; i < 4; i++) {
      await p.waitForSelector('.mj-eines li.ara');
      const t = await p.getAttribute('.mj-eines li.ara', 'data-tecla');
      await p.keyboard.press(`Key${t}`);
      await dorm(170);
    }
    await p.waitForSelector('.mj[data-fase="pressio"]');
    await p.keyboard.down('Space');
    await p.waitForSelector('.mj-aguanta.marcat', { timeout: 8000 });
    await p.keyboard.up('Space');
  },

  // El mateix compàs que `compressions` (TU el portes, sense metrònom), amb
  // un ritme més lent i una de menys.
  async mascareta(p) {
    const { OXIGEN } = await numeros(p);
    await p.keyboard.press('Space');
    for (let i = 0; i < 10; i++) {
      await dorm(OXIGEN.objectiu - LATENCIA);
      if (await acabat(p)) return;
      await p.keyboard.press('Space');
    }
  },
};


/**
 * Transcriu el color triat, lletra per lletra, amb la tinta eixugant-se.
 *
 * Es mira sempre QUINA lletra toca (la casella `ara`) en comptes de recórrer
 * la paraula: si una tecla arriba massa de pressa, la tinta encara s'està
 * eixugant i el minijoc la ignora; així es torna a escriure la mateixa en
 * comptes de continuar i deixar la paraula a mitges.
 */
async function escriu(p) {
  await p.waitForSelector('.mj-lletres .mj-lletra.ara');
  for (let n = 0; n < 14; n++) {
    const ara = await p.$('.mj-lletres .mj-lletra.ara');
    if (!ara) return;
    const l = (await ara.textContent()).trim();
    expect(l).toMatch(/^[A-Z]$/);
    await p.keyboard.press(`Key${l}`);
    await dorm(200);
  }
}

/** Obre una variant concreta des del banc de proves. */
async function obre(pagina, clau) {
  await pagina.goto('/minijocs-prova.html');
  await pagina.click(`#b-${clau}`);
  await expect(pagina.locator(`.mj[data-variant="${clau}"]`)).toBeVisible({ timeout: 15000 });
}

/** El que ha entregat la promesa, tal com el joc la rebrà. */
const resultat = (pagina) => pagina.evaluate(() => document.body.dataset.ultim);

test.describe('els deu minijocs es juguen amb el teclat', () => {
  for (const [clau, mena] of Object.entries(QUI)) {
    test(`${mena} · ${clau}`, async ({ page }) => {
      await obre(page, clau);
      await JOCS[clau](page);
      await expect.poll(() => page.evaluate(() => document.body.dataset.quants), { timeout: 20000 })
        .toBe('1');
      const v = await resultat(page);
      expect(v).toBe('true');
    });
  }
});

test.describe('deixar-ho a mitges', () => {
  test('ESC tanca qualsevol variant i no fa res', async ({ page }) => {
    // El traïdor ha de poder abandonar en sentir una porta; i qui mira o cura
    // també. Mirar i curar tornen `false`.
    for (const [clau, mena] of Object.entries(QUI)) {
      await obre(page, clau);
      await page.keyboard.press('Escape');
      await expect(page.locator('.mj')).toHaveCount(0, { timeout: 8000 });
      expect(await resultat(page), `${clau} hauria de tornar buit`)
        .toBe('false');
    }
  });
});

test.describe('el sorteig de variants', () => {
  test('la mateixa acció no et dona dues vegades seguides el mateix minijoc', async ({ page }) => {
    // És tot el motiu de les variants: en una nit es mira vint vegades.
    await page.goto('/minijocs-prova.html');
    const sortides = [];
    for (let i = 0; i < 6; i++) {
      await page.click('#b-mirar');
      await expect(page.locator('.mj[data-variant]')).toBeVisible({ timeout: 15000 });
      sortides.push(await page.getAttribute('.mj', 'data-variant'));
      await page.keyboard.press('Escape');
      await expect(page.locator('.mj')).toHaveCount(0, { timeout: 8000 });
    }
    for (let i = 1; i < sortides.length; i++) {
      expect(sortides[i], `repetida: ${sortides.join(', ')}`).not.toBe(sortides[i - 1]);
    }
    expect(new Set(sortides).size, `només ha sortit ${[...new Set(sortides)].join(', ')}`)
      .toBeGreaterThan(1);
  });
});

/* ============================================== el que deia «impossible»
   El 19/10 en Pau va dir que «algunes proves són impossibles». No ho eren per
   al conductor perfecte de més amunt, que prem a l'instant exacte; ho eren
   per a una persona. Les causes eren de dues menes —finestres massa justes,
   que es mesuren amb `tests/e2e/minijocs-huma.js`, i estats que et deixaven
   penjat—, i aquestes proves són per a les segones. */
test.describe('res no es queda penjat', () => {

  test('l’hemorràgia accepta les quatre lletres teclejades de cop', async ({ page }) => {
    await obre(page, 'hemorragia');
    const lletres = await page.evaluate(() => [...document.querySelectorAll('.mj-eines li')].map((e) => e.dataset.tecla));
    for (const l of lletres) { await page.keyboard.press(`Key${l}`); await dorm(40); }
    await expect(page.locator('.mj[data-fase="pressio"]')).toHaveCount(1, { timeout: 4000 });
    await page.keyboard.press('Escape');
  });

  test('la tecla que deixes anar a dins arriba al joc (no et quedes caminant)', async ({ page }) => {
    await page.goto('/minijocs-prova.html');
    await page.evaluate(() => {
      window.__amunt = [];
      window.__avall = [];
      addEventListener('keyup', (e) => window.__amunt.push(e.code));
      addEventListener('keydown', (e) => window.__avall.push(e.code));
    });
    await page.keyboard.down('KeyW');
    await page.click('#b-auscultar');
    await page.waitForSelector('.mj');
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyD');
    expect(await page.evaluate(() => window.__amunt)).toContain('KeyW');
    // Però el que prems a dins és del minijoc: el joc no camina.
    expect(await page.evaluate(() => window.__avall)).not.toContain('KeyD');
    await page.keyboard.press('Escape');
  });

  test('si la finestra perd el focus amb l’espai premut, el gest es deixa anar', async ({ page }) => {
    // Un Alt+Tab o una notificació amb l'espai premut: el `keyup` no arriba
    // mai i, abans, la pressió es quedava «aguantada» per sempre.
    await obre(page, 'via');
    const lletres = await page.evaluate(() => [...document.querySelectorAll('.mj-eines li')].map((e) => e.dataset.tecla));
    for (const l of lletres) { await page.keyboard.press(`Key${l}`); await dorm(60); }
    await page.waitForSelector('.mj[data-fase="pressio"]');
    await page.keyboard.down('Space');
    await expect(page.locator('.mj-aguanta.prement')).toHaveCount(1);
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    await expect(page.locator('.mj-aguanta.prement')).toHaveCount(0);
    await page.keyboard.up('Space');
    await page.keyboard.press('Escape');
  });

  test('`tanca()` treu el minijoc obert i torna buit', async ({ page }) => {
    // És el que fa el joc quan la ronda s'acaba amb un minijoc a mitges.
    await obre(page, 'estabilitza');
    const hiEra = await page.evaluate(async () => (await import('./minijocs.js')).tanca());
    expect(hiEra).toBe(true);
    await expect(page.locator('.mj')).toHaveCount(0, { timeout: 3000 });
    expect(await resultat(page)).toBe('false');
  });

  test('cada minijoc diu a dalt, gros, quina tecla prems', async ({ page }) => {
    for (const clau of Object.keys(QUI)) {
      await obre(page, clau);
      const ordre = page.locator('.mj-ordre');
      await expect(ordre).toBeVisible();
      expect(await ordre.locator('kbd').count(), `${clau} no ensenya cap tecla`).toBeGreaterThan(0);
      await page.keyboard.press('Escape');
    }
  });
});
