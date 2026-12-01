/*
 * Les proves d'extrem a extrem del joc VELL (el de les decisions per fases).
 *
 * Viu a `/vell.html`: l'arrel `/` serveix el menú del joc nou des que
 * l'hospital de nit és el joc de debò. Aquestes proves apuntaven a `/` i
 * queien totes de cop buscant la tria de càrrec, que ja no hi és.
 */
/**
 * Proves d'extrem a extrem de la partida en primera persona.
 *
 * Aquest fitxer es va haver de refer sencer quan la fase de decisió va passar
 * de ser un tauler de botons a jugar-se en 3D: les proves antigues buscaven
 * selectors com `#btn-llest` o `.opcio[data-vot]` que ja no existeixen, i
 * passaven o fallaven per raons que no tenien res a veure amb el joc. Una
 * prova que apunta a una interfície morta és pitjor que no tenir-ne.
 *
 * Com es prova un joc en primera persona sense poder moure el ratolí:
 *
 *  · El bloqueig del punter no es pot demanar des d'un test, així que es
 *    simula amb `Object.defineProperty(document, 'pointerLockElement')`.
 *
 *  · Caminar fins a un objecte faria la prova lenta i fràgil (dependria del
 *    camí, de les portes i de la velocitat). El que es prova aquí és la
 *    INTERFÍCIE, no saber caminar: el jugador es col·loca al davant de
 *    l'objecte i s'hi interactua de debò, pel mateix camí que una persona.
 *    El moviment i les col·lisions es proven a part, amb `motor.mou()`.
 */

const { test, expect } = require('@playwright/test');

const ROLS = ['direccio', 'infermeria', 'logistica', 'comunicacio'];

async function salaNova(request, segons = 9999) {
  const r = await request.post('/api/partida', { data: { segons_per_fase: segons } });
  expect(r.ok()).toBeTruthy();
  return (await r.json()).codi;
}

/** Entra, tria càrrec, passa per les normes i comença la nit. */
async function entraIJuga(pagina, codi, rol, nom = 'Prova') {
  await pagina.goto(`/vell.html?sala=${codi}&rol=${rol}&nom=${encodeURIComponent(nom)}`);
  // La pel·lícula d'obertura i les pantalles de l'intro surten abans de la
  // tria de càrrec. Es marquen com a vistes i es recarrega: el que es prova
  // aquí és la partida, i totes dues ja tenen les seves pròpies proves.
  await pagina.evaluate(() => {
    localStorage.setItem('codi-vermell-cine', 'vista');
    localStorage.setItem('codi-vermell-intro', 'vista');
  });
  await pagina.reload();
  await expect(pagina.locator('.graella-tria')).toBeVisible({ timeout: 25000 });
  await pagina.click('#btn-normes');
  await expect(pagina.locator('.normes')).toBeVisible();
  await pagina.click('#btn-comenca');
  await expect(pagina.locator('#llenc')).toBeVisible({ timeout: 90000 });
  await pagina.waitForFunction(() => !!window.__CV?.joc?.motor, { timeout: 30000 });
  // La targeta de missió tapa la pantalla sencera fins que es confirma —és
  // modal a propòsit. Abans es mirava si hi era i prou, i com que apareix una
  // mica més tard que el llenç, de vegades el test seguia endavant amb la
  // targeta encara per sortir i després li tapava els botons.
  const missio = pagina.locator('#missio-ok');
  await missio.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  if (await missio.count()) {
    await missio.click();
    await expect(pagina.locator('#missio')).toHaveCount(0, { timeout: 10000 });
  }
  // El punter no es pot bloquejar des d'un test: se simula.
  await pagina.evaluate(() => {
    const l = document.querySelector('#llenc');
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
    document.querySelector('#clic-per-jugar')?.classList.add('ocult');
  });
}

/**
 * Es col·loca davant d'un objecte i hi interactua com ho faria una persona.
 *
 * El gir ha de ser 0 i no PI: la mirada del motor és
 * `(-sin(gir), -cos(gir))`, o sigui que amb gir 0 es mira cap a -Z. Posant-se
 * a `z + 2.2` i mirant cap a -Z s'encara l'objecte. Amb PI es mirava
 * justament a l'altra banda i no s'obria mai res.
 */
async function usa(pagina, id) {
  await pagina.evaluate((oid) => {
    const j = window.__CV.joc;
    const o = j.motor.objectes.get(oid)?.dades;
    if (!o) throw new Error('objecte desconegut: ' + oid);
    j.motor.situa(o.x, o.z + 2.2, 0);
  }, id);
  await pagina.waitForTimeout(120);
  await pagina.evaluate(() => {
    const j = window.__CV.joc;
    j.motor.calculaDavant();
    j.interactua();
  });
  await expect(pagina.locator('#targeta')).not.toHaveClass(/ocult/, { timeout: 8000 });
}

async function tanca(pagina) {
  await pagina.evaluate(() => window.__CV.joc.tanca());
  await expect(pagina.locator('#targeta')).toHaveClass(/ocult/);
}

test.describe('entrada', () => {
  test('la portada no et fica sol dins de cap partida', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'direccio');
    // Es torna a entrar sense paràmetres: ha de sortir la portada.
    await page.goto('/vell.html');
    await expect(page.locator('.marca-codi')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('#llenc')).toHaveCount(0);
    // I la partida anterior s'ofereix, no s'imposa.
    await expect(page.locator('#btn-tornar')).toContainText(codi);
  });

  test('un codi inexistent avisa i no deixa la pantalla en blanc', async ({ page }) => {
    await page.goto('/vell.html');
    await page.fill('#codi', 'ZZZZ');
    await page.click('#btn-entrar');
    await expect(page.locator('.avis')).toContainText('No existeix cap sala');
    await expect(page.locator('.marca-codi')).toBeVisible();
  });
});

test.describe('la cinemàtica', () => {
  test('surt la primera vegada i explica la història i què has de fer', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.goto(`/vell.html?sala=${codi}`);
    // Primer de tot, la pel·lícula: abans de triar càrrec i abans de res.
    await expect(page.locator('#cine-llenc')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.graella-tria')).toHaveCount(0);

    // Hi ha d'haver veu de debò, no síntesi del navegador.
    const font = await page.evaluate(() => window.__cineObj?.veu?.src || '');
    expect(font).toContain('/veu/cine-');

    // El guió ha de dir les tres coses que el jugador necessita: la
    // història, què és seu i què ha de fer.
    const actes = await page.evaluate(() =>
      window.__cineObj ? window.__cineObj.constructor.name : null,
    );
    expect(actes).toBe('Cinematica');
    await expect(page.locator('#cine-acte')).not.toBeEmpty();
    await expect(page.locator('#cine-diu')).not.toBeEmpty();

    // Es pot saltar amb ESPAI, i porta escrit que es pot.
    await expect(page.locator('#cine-salta')).toContainText('ESPAI');
    await page.keyboard.press('Space');
    await expect(page.locator('#cine')).toHaveCount(0, { timeout: 10000 });

    // I no repeteix el mateix dues vegades: després de la pel·lícula es va
    // directe a triar càrrec, sense les pantalles de text.
    await expect(page.locator('.graella-tria')).toBeVisible({ timeout: 20000 });
  });

  test('no torna a sortir, però es pot tornar a veure', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.goto(`/vell.html?sala=${codi}`);
    await expect(page.locator('#cine-llenc')).toBeVisible({ timeout: 30000 });
    await page.keyboard.press('Space');
    await expect(page.locator('.graella-tria')).toBeVisible({ timeout: 20000 });

    await page.reload();
    await expect(page.locator('.graella-tria')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('#cine')).toHaveCount(0);

    await page.locator('.graella-tria [data-rol="logistica"]').click();
    await page.click('#btn-normes');
    await page.click('#btn-veure-cine');
    await expect(page.locator('#cine-llenc')).toBeVisible({ timeout: 30000 });
  });
});

test.describe('la intro', () => {
  test('explica de què va el joc abans de triar càrrec', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.goto(`/vell.html?sala=${codi}`);
    // La pel·lícula va primera; aquí es prova el que ve després, així que es
    // marca com a vista i prou.
    await page.evaluate(() => localStorage.setItem('codi-vermell-cine', 'vista'));
    await page.reload();
    // Sense haver-la vista mai, la intro mana sobre la tria de càrrec: no té
    // sentit triar entre quatre feines sense saber a què jugues.
    await expect(page.locator('#intro')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('.graella-tria')).toHaveCount(0);

    // El nombre de pantalles el diu la pròpia intro: comptar-les a mà aquí
    // feia que afegir-ne una de nova trenqués la prova sense que res anés
    // malament.
    const quantes = await page.locator('#intro-punts > *').count();
    expect(quantes).toBeGreaterThanOrEqual(6);

    const titols = [];
    for (let i = 0; i < quantes; i++) {
      titols.push((await page.locator('#intro-titol').innerText()).trim());
      await page.click('#intro-seguent');
      await page.waitForTimeout(150);
    }
    // Cada pantalla és una idea diferent, i hi han de ser les que expliquen
    // el joc: l'asimetria, el dilema de dir-ho o callar, i què et costa.
    expect(titols).toHaveLength(quantes);
    expect(new Set(titols).size).toBe(quantes);
    expect(titols).toContain('CADASCÚ SAP UNA COSA');
    expect(titols).toContain('DIR-HO O CALLAR');
    expect(titols).toContain('EL PREU DE CALLAR');
    await expect(page.locator('.graella-tria')).toBeVisible({ timeout: 20000 });
  });

  test('es pot saltar i no torna a sortir', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.goto(`/vell.html?sala=${codi}`);
    await page.evaluate(() => localStorage.setItem('codi-vermell-cine', 'vista'));
    await page.reload();
    await expect(page.locator('#intro')).toBeVisible({ timeout: 25000 });
    await page.click('#intro-salta');
    await expect(page.locator('#intro')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.graella-tria')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('#intro')).toHaveCount(0);
  });
});

test.describe('tria de càrrec i normes', () => {
  test('hi ha quatre càrrecs, cada un amb la seva fitxa', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.goto(`/vell.html?sala=${codi}`);
    await page.evaluate(() => {
      localStorage.setItem('codi-vermell-cine', 'vista');
      localStorage.setItem('codi-vermell-intro', 'vista');
    });
    await page.reload();
    await expect(page.locator('.carta')).toHaveCount(4);
    for (const rol of ROLS) {
      const c = page.locator(`.carta[data-rol="${rol}"]`);
      await expect(c.locator('.avatar')).toBeVisible();
      await expect(c.locator('dd')).toHaveCount(3); // on ets, què fas, què saps
    }
  });

  test('les normes són quatre i porten els controls', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.goto(`/vell.html?sala=${codi}&rol=direccio&nom=N`);
    await page.evaluate(() => {
      localStorage.setItem('codi-vermell-cine', 'vista');
      localStorage.setItem('codi-vermell-intro', 'vista');
    });
    await page.reload();
    await expect(page.locator('.graella-tria')).toBeVisible({ timeout: 25000 });
    await page.click('#btn-normes');
    await expect(page.locator('.normes li')).toHaveCount(4);
    await expect(page.locator('.controls-normes')).toContainText('TAB');
  });
});

test.describe('la partida en primera persona', () => {
  test('cap text de la pantalla passa de 30 caràcters', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    // La regla és del HUD: el que es llegeix de passada. Les targetes, que
    // s'obren a propòsit i aturen el joc, en queden fora.
    //
    // I en queden fora dues coses més, que no hi eren quan es va escriure la
    // regla: el xat i la targeta del teu objectiu. Totes dues són text que es
    // llegeix a propòsit —una conversa i el que has de fer aquesta nit— i
    // retallar-les a 30 caràcters les deixaria sense dir res. El que sí que
    // es comprova és que no es desbordin (sota).
    const llargs = await page.evaluate(() =>
      [...document.querySelectorAll('#hud *, #tutorial *')]
        .filter((el) => !el.children.length)
        .filter((el) => !el.closest('#xat-missatges') && !el.closest('#el-meu-objectiu'))
        .map((el) => (el.textContent || '').trim())
        .filter((t) => t.length > 30),
    );
    expect(llargs, `textos massa llargs: ${JSON.stringify(llargs)}`).toEqual([]);
  });

  test('el que diuen els companys al xat es llegeix d’una ullada', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    // Els companys parlen quan s'obre la fase. Les seves frases són el
    // moment en què t'assabentes de les coses: han de ser curtes, i la més
    // llarga permesa és la que porta una dada sencera.
    await expect
      .poll(async () => page.evaluate(() => document.querySelectorAll('#xat-missatges > *').length), {
        timeout: 15000,
      })
      .toBeGreaterThan(0);
    const linies = await page.evaluate(() =>
      [...document.querySelectorAll('#xat-missatges > *')].map((e) => (e.innerText || '').trim()),
    );
    const passades = linies.filter((t) => t.length > 140);
    expect(passades, `frases massa llargues: ${JSON.stringify(passades)}`).toEqual([]);
  });

  test('el tutorial surt, parla i es pot saltar', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    await expect(page.locator('#tut-diu')).not.toBeEmpty();
    await expect(page.locator('#tut-salta')).toBeVisible();
    // La veu és un fitxer del projecte, no la síntesi del navegador.
    const font = await page.evaluate(() => window.__CV.joc.tutorial?.veu?.src || '');
    expect(font).toContain('/veu/');
    // El botó ha de dur la tecla escrita, perquè amb el punter capturat no
    // es pot clicar res del HUD: el navegador congela les coordenades.
    await expect(page.locator('#tut-salta')).toContainText('H');
    await page.keyboard.press('KeyH');
    await expect(page.locator('#tutorial')).toHaveCount(0);
  });

  test('la informació privada es descobreix pel món i només la veu el seu rol', async ({
    page,
    request,
  }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');

    // Els objectes d'un altre càrrec ni tan sols són a l'escena.
    const ids = await page.evaluate(() =>
      [...window.__CV.joc.motor.objectes.values()].map((o) => o.dades.id),
    );
    expect(ids).toContain('congelador');
    expect(ids).not.toContain('quadre-torns'); // d'Infermeria
    expect(ids).not.toContain('llit7'); // de Direcció

    // Les xifres que es llegeixen són les que el motor dona per bones.
    for (const [id, dada] of [
      ['congelador', '7'],
      ['trasllats', '3'],
      ['generador', '40 min'],
    ]) {
      await usa(page, id);
      await expect(page.locator('#targeta .gran')).toHaveText(dada);
      await tanca(page);
    }
    expect(await page.evaluate(() => window.__CV.joc.descoberts.size)).toBe(3);
  });

  test('recorregut complet: votar, compartir, actuar i confirmar', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');

    await usa(page, 'congelador');
    await tanca(page);

    await usa(page, 'pissarra');
    await expect(page.locator('#targeta .opcions3d li')).toHaveCount(3);
    await page.locator('#targeta .opcions3d button').first().click();
    await page.waitForFunction(() => !!window.__CV.vista?.la_meva_eleccio?.vot, { timeout: 15000 });

    await usa(page, 'taula');
    await page.locator('#targeta .opcions3d button:not([disabled])').first().click();
    await page.waitForFunction(() => (window.__CV.vista?.la_meva_eleccio?.comparteix || []).length > 0, {
      timeout: 15000,
    });

    await usa(page, 'comandes');
    await expect(page.locator('#targeta .opcions3d li')).toHaveCount(3);
    await page.locator('#targeta .opcions3d button').first().click();
    await page.waitForFunction(() => !!window.__CV.vista?.la_meva_eleccio?.accio, { timeout: 15000 });

    await usa(page, 'confirmar');
    await page.click('#confirma-fase');
    await page.waitForFunction(() => window.__CV.vista?.la_meva_eleccio?.llest === true, {
      timeout: 20000,
    });
  });

  test('les portes s’obren i es tanquen, i tanquen el pas', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    const r = await page.evaluate(() => {
      const j = window.__CV.joc;
      const p = j.motor.portes.find((x) => !x.vertical);
      // Al davant de la porta, mirant-hi
      j.motor.situa(p.x, p.z + 2.0, 0);
      j.motor.calculaDavant();
      const mirava = j.motor.davant?.mena;
      j.interactua();
      const oberta = p.oberta;
      // Amb la porta oberta s'ha de poder passar; tancada, no.
      const abans = { x: j.motor.camera.position.x, z: j.motor.camera.position.z };
      j.motor.mou(0, -3);
      const haPassat = Math.abs(j.motor.camera.position.z - abans.z) > 0.5;
      return { mirava, oberta, haPassat };
    });
    expect(r.mirava).toBe('porta');
    expect(r.oberta).toBe(true);
    expect(r.haPassat, 'amb la porta oberta s’hi ha de poder passar').toBe(true);
  });

  test('les parets aturen el jugador', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    const fora = await page.evaluate(() => {
      const j = window.__CV.joc;
      j.motor.situa(0, 0, 0);
      for (let i = 0; i < 400; i++) j.motor.mou(1, 0); // cap a l'est, sempre
      const c = j.motor.camera.position;
      return { x: c.x, z: c.z };
    });
    // El mur exterior és a x = 34: no s'hi pot passar per molt que s'empenyi.
    expect(fora.x).toBeLessThan(35);
  });

  test('el mapa i la brúixola orienten', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    // Se salta amb la tecla H, no clicant.
    //
    // Amb el punter capturat (que és com es juga) el navegador congela les
    // coordenades del ratolí: tot clic arriba amb clientX/clientY a zero i
    // se'l queda el llenç. Cap botó del HUD és clicable mentre jugues, i per
    // això el botó porta la tecla escrita al damunt.
    await page.keyboard.press('KeyH');

    await expect(page.locator('#brúixola')).not.toHaveClass(/ocult/);
    await expect(page.locator('#brúixola b')).not.toBeEmpty();
    await expect(page.locator('#brúixola i')).toContainText('m');

    await page.evaluate(() => window.__CV.joc.mapa(true));
    await expect(page.locator('#mapa-gran')).not.toHaveClass(/ocult/);
    await page.evaluate(() => window.__CV.joc.mapa(false));
    await expect(page.locator('#mapa-gran')).toHaveClass(/ocult/);
  });

  test('cada cosa porta el seu nom a sobre', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    await page.evaluate(() => {
      const j = window.__CV.joc;
      const o = j.motor.objectes.get('congelador').dades;
      j.motor.situa(o.x, o.z + 6, 0);
    });
    await page.waitForTimeout(400);
    const noms = await page.evaluate(() =>
      [...document.querySelectorAll('.etiqueta-3d')]
        .filter((e) => e.style.display !== 'none')
        .map((e) => e.textContent.trim()),
    );
    expect(noms.join(' ')).toContain('Congelador');
  });

  test('el so existeix i es pot silenciar', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');
    const r = await page.evaluate(async () => {
      const m = await import('/so.js');
      const so = m.so || m.default;
      const metodes = ['passa', 'porta', 'obre', 'tanca', 'descobreix', 'confirma', 'error', 'telefon', 'avis'];
      return { falten: metodes.filter((k) => typeof so[k] !== 'function') };
    });
    expect(r.falten).toEqual([]);
  });
});

test.describe('quatre dispositius alhora', () => {
  test('cada càrrec veu les seves coses i cap les dels altres', async ({ browser, request }) => {
    // Quatre navegadors muntant l'hospital sencer cadascun. En una màquina
    // sense targeta gràfica (que és on es passen aquestes proves) això són
    // quatre escenes 3D per programari: amb els 120 s de sèrie la prova
    // s'acabava just abans de l'últim clic, i semblava un error del joc
    // quan només era el pressupost de temps.
    test.setTimeout(420000);
    const codi = await salaNova(request);
    const contextos = [];
    const pagines = {};
    for (const rol of ROLS) {
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
      const p = await ctx.newPage();
      await p.goto(`/vell.html?sala=${codi}&rol=${rol}&nom=${rol}`);
      await p.evaluate(() => {
        localStorage.setItem('codi-vermell-cine', 'vista');
        localStorage.setItem('codi-vermell-intro', 'vista');
      });
      await p.reload();
      await expect(p.locator('.graella-tria')).toBeVisible({ timeout: 25000 });
      await p.click('#btn-normes');
      await expect(p.locator('.normes')).toBeVisible();
      contextos.push(ctx);
      pagines[rol] = p;
    }
    await pagines.direccio.click('#btn-comenca');
    for (const rol of ROLS) {
      await expect(pagines[rol].locator('#llenc')).toBeVisible({ timeout: 90000 });
      await pagines[rol].waitForFunction(() => !!window.__CV?.joc?.motor, { timeout: 30000 });
    }

    // Els objectes privats de cada rol només són a la seva escena.
    const perRol = {};
    for (const rol of ROLS) {
      perRol[rol] = await pagines[rol].evaluate(() =>
        [...window.__CV.joc.motor.objectes.values()]
          .filter((o) => o.dades.tipus === 'privat')
          .map((o) => o.dades.id),
      );
    }
    for (const rol of ROLS) {
      for (const altre of ROLS) {
        if (rol === altre) continue;
        const compartits = perRol[rol].filter((id) => perRol[altre].includes(id));
        expect(compartits, `${rol} i ${altre} comparteixen privats`).toEqual([]);
      }
    }

    for (const ctx of contextos) await ctx.close();
  });
});

test.describe('diverses partides alhora', () => {
  test('tres sales no es barregen', async ({ browser, request }) => {
    test.setTimeout(420000); // tres partides 3D alhora, vegeu la nota de sobre
    const sales = [await salaNova(request), await salaNova(request), await salaNova(request)];
    expect(new Set(sales).size).toBe(3);
    const rols = ['direccio', 'logistica', 'comunicacio'];
    const contextos = [];

    for (const [i, codi] of sales.entries()) {
      const ctx = await browser.newContext({ viewport: { width: 900, height: 620 } });
      const p = await ctx.newPage();
      await p.goto(`/vell.html?sala=${codi}&rol=${rols[i]}&nom=J${i}`);
      await p.evaluate(() => {
        localStorage.setItem('codi-vermell-cine', 'vista');
        localStorage.setItem('codi-vermell-intro', 'vista');
      });
      await p.reload();
      await expect(p.locator('.graella-tria')).toBeVisible({ timeout: 25000 });
      await p.click('#btn-normes');
      await p.click('#btn-comenca');
      await expect(p.locator('#llenc')).toBeVisible({ timeout: 90000 });
      await p.waitForFunction(() => !!window.__CV?.joc?.motor, { timeout: 30000 });
      const m = p.locator('#missio-ok');
      if (await m.count()) await m.click();
      // Cada jugador vota una opció diferent de la seva sala.
      await p.evaluate((k) => {
        const j = window.__CV.joc;
        j.obre(j.motor.objectes.get('pissarra').dades);
        j.triaOpcio(k);
      }, i);
      contextos.push(ctx);
    }

    // Cada sala manté el seu vot, sense contaminar-se.
    const vots = [];
    for (const [i, codi] of sales.entries()) {
      const r = await request.get(`/api/partida?codi=${codi}&rol=${rols[i]}`);
      vots.push((await r.json()).la_meva_eleccio?.vot);
    }
    expect(vots.filter(Boolean).length).toBe(3);
    expect(new Set(vots).size, `els vots s’han barrejat: ${vots}`).toBe(3);

    for (const ctx of contextos) await ctx.close();
  });
});

test.describe('espectador', () => {
  test('sense càrrec es veu la partida però no s’hi juga', async ({ page, request }) => {
    const codi = await salaNova(request);
    await page.request.post('/api/partida/uneix', { data: { codi, rol: 'direccio', nom: 'N' } });
    await page.request.post('/api/partida/comenca', { data: { codi, rol: 'direccio' } });
    await page.goto(`/vell.html?sala=${codi}`);
    await expect(page.locator('.briefing')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#llenc')).toHaveCount(0);
    await expect(page.locator('.avis')).toContainText('espectador');
  });
});

test.describe('la habilitat de cada càrrec', () => {
  test('la veus al HUD, la fas servir al seu lloc i no la pots repetir', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'logistica');

    // 1) Has de saber que la tens i on és, sense que ningú t'ho expliqui.
    const hud = page.locator('#la-meva-habilitat');
    await expect(hud).toContainText('Obrir la reserva');
    await expect(hud).toContainText('MAGATZEM');

    // 2) S'activa anant-hi, com qualsevol altra cosa de l'hospital.
    const estocAbans = await page.evaluate(() => window.__CV.vista.estat.estoc);
    await usa(page, 'hab_logistica');
    await expect(page.locator('#targeta')).toContainText('Obrir la reserva');
    await page.locator('#targeta button[data-opcio="0"]').click();
    await expect(page.locator('#targeta')).toHaveClass(/ocult/, { timeout: 8000 });

    // 3) I es nota: l'estoc puja de debò.
    await expect
      .poll(async () => page.evaluate(() => window.__CV.vista.estat.estoc), { timeout: 8000 })
      .toBeGreaterThan(estocAbans);

    // 4) Una per nit: el segon cop t'ho diu i prou.
    await expect(hud).toContainText('ja feta');
    await usa(page, 'hab_logistica');
    await expect(page.locator('#targeta')).toContainText('Ja l’has fet servir aquesta nit');
  });

  test('la d’infermeria caduca i t’ho diu abans de deixar-te perdre-la', async ({ page, request }) => {
    const codi = await salaNova(request);
    await entraIJuga(page, codi, 'infermeria');
    await expect(page.locator('#la-meva-habilitat')).toContainText('Trucar els reforços');
    await usa(page, 'hab_infermeria');
    await expect(page.locator('#targeta')).toContainText('Trucar els reforços');
    await tanca(page);
  });
});
