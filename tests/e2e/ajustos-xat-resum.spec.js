/**
 * Ajustos (P), xat amb veu (V), text a veu i resum (J), contra la partida
 * falsa de `/nit-prova.html`. El reconeixement i la síntesi de veu es
 * SIMULEN (mocks injectats): Chromium sense micròfon no en té.
 *
 *   npx playwright test --config tests/e2e/playwright.ajustos.config.js
 * Captures a tests/informes/captures/ajustos-*.png (per MIRAR-LES).
 */
const path = require('path');
const { test, expect } = require('@playwright/test');

const CAP = path.join(__dirname, '..', 'informes', 'captures');
const foto = (p, nom) => p.screenshot({ path: path.join(CAP, `ajustos-${nom}.png`) });

const MOCKS = () => {
  localStorage.getItem('codi-vermell-cine') || localStorage.setItem('codi-vermell-cine', 'vista');
  window.__dits = [];
  window.SpeechRecognition = class {
    start() { window.__rec = this; this.onstart?.(); }
    stop() {
      if (this.diu) this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: this.diu }], { isFinal: true })] });
      this.onend?.();
    }
  };
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      speak(u) { window.__dits.push({ text: u.text, pitch: u.pitch, rate: u.rate, lang: u.lang, volume: u.volume }); setTimeout(() => u.onend?.(), 5); },
      cancel() {}, getVoices() { return [{ lang: 'ca-ES', name: 'Catala' }]; },
    },
  });
};

async function obre(page, { mocks = true } = {}) {
  if (mocks) await page.addInitScript(MOCKS);
  else await page.addInitScript(() => localStorage.setItem('codi-vermell-cine', 'vista'));
  await page.goto('/nit-prova.html?cine=40&nit=300&reneix=4');
  await page.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 40000 });
  await page.evaluate(() => {
    const l = document.querySelector('.nit-llenc');
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
  });
  // La pàgina de proves és d'un altre agent: si no porta el <script>, s'hi posa.
  if (!(await page.evaluate(() => !!window.Ajustos))) await page.addScriptTag({ type: 'module', url: '/ajustos.js' });
  await page.waitForFunction(() => !!window.Ajustos && !!window.XatVeu && !!window.Resum, null, { timeout: 15000 });
  await page.keyboard.press('Space'); // salta la cinemàtica
  await page.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 20000 });
}

test.describe('ajustos, xat amb veu i resum', () => {
  test('ajustos: s’obren amb P, el volum arriba a altres mòduls, persisteix i ESC tanca', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await obre(page);
    // Un «altre mòdul» que escolta.
    await page.evaluate(() => { window.__rebut = []; window.Ajustos.on('canvi', (c, v) => window.__rebut.push([c, v])); });
    await page.keyboard.press('KeyP');
    await expect(page.locator('.cv-aj')).toBeVisible();
    await foto(page, '01-panell');
    // Només el mínim: 4 grups de so + sensibilitat + qualitat + minimapa + subtítols.
    await page.locator('[data-aj-pest="so"]').click();
    await foto(page, '01b-so');
    await page.locator('[data-aj="volumMaestre"]').fill('0.3');
    await page.locator('[data-aj-pest="joc"]').click();
    await foto(page, '01c-joc');
    await page.locator('[data-aj="minimapa"]').selectOption('gran');
    await page.locator('[data-aj="sensibilitat"]').fill('2');
    const rebut = await page.evaluate(() => window.__rebut);
    expect(rebut).toContainEqual(['volumMaestre', 0.3]);
    expect(rebut).toContainEqual(['minimapa', 'gran']);
    // El so de debò i el joc ho han rebut.
    expect(await page.evaluate(async () => (await import('/so.js')).so.volums.general)).toBeCloseTo(0.3, 2);
    expect(await page.evaluate(() => window.__NIT.mapaMida)).toBe(2);
    expect(await page.evaluate(() => window.__NIT.ajustos.sensibilitat)).toBeCloseTo(2, 2);

    // Mentre és obert, les tecles del joc no arriben al joc (la T no obre el xat).
    await page.keyboard.press('KeyT');
    expect(await page.evaluate(() => window.__NIT.escrivint)).toBeFalsy();

    // Navegació amb teclat: ↑↓ canvia de control.
    const abans = await page.evaluate(() => document.activeElement?.dataset?.aj);
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement?.dataset?.aj)).not.toBe(abans);

    await page.keyboard.press('Escape');
    await expect(page.locator('.cv-aj')).toBeHidden();

    // Persistència després de recarregar.
    await page.reload();
    if (!(await page.evaluate(() => !!window.Ajustos))) await page.addScriptTag({ type: 'module', url: '/ajustos.js' });
    await page.waitForFunction(() => !!window.Ajustos, null, { timeout: 15000 });
    expect(await page.evaluate(() => window.Ajustos.get('minimapa'))).toBe('gran');
    expect(await page.evaluate(() => window.Ajustos.get('sensibilitat'))).toBe(2);
    expect(await page.evaluate(async () => { await new Promise((r) => setTimeout(r, 800)); return (await import('/so.js')).so.volums.general; })).toBeCloseTo(0.3, 2);
    expect(errors).toEqual([]);
  });

  test('ajustos amb ratolí (sense punter) i valors de fàbrica', async ({ page }) => {
    await obre(page, { mocks: false });
    await page.evaluate(() => window.Ajustos.obre());
    await page.locator('[data-aj-pest="joc"]').click();
    await page.locator('[data-aj="subtitols"]').uncheck();
    expect(await page.evaluate(() => document.documentElement.classList.contains('cv-sense-subtitols'))).toBe(true);
    await page.locator('[data-aj-accio="reinicia"]').click();
    expect(await page.evaluate(() => window.Ajustos.get('subtitols'))).toBe(true);
    await page.locator('[data-aj-pest="grafics"]').click();
    await page.locator('[data-aj="qualitat"]').selectOption('ultra');
    expect(await page.evaluate(() => window.Ajustos.get('bloom'))).toBe(true);
    await page.locator('[data-aj="brillo"]').fill('1.2');
    expect(await page.evaluate(() => document.documentElement.classList.contains('cv-filtre'))).toBe(true);
    await page.locator('[data-aj="limitFps"]').selectOption('30');
    expect(await page.evaluate(() => window.Ajustos.get('qualitat'))).toBe('personalitzada');
    await foto(page, '01a-grafics');
    await page.locator('[data-aj-accio="reinicia"]').click();
    expect(await page.evaluate(() => window.Ajustos.get('qualitat'))).toBe('alta');
    await page.locator('[data-aj-accio="tanca"]').click();
    await expect(page.locator('.cv-aj')).toBeHidden();
  });

  test('veu a text: mantenir V transcriu i el xat ho mostra', async ({ page }) => {
    await obre(page);
    await page.keyboard.down('KeyV');
    await expect(page.locator('.xv-mic')).toBeVisible();
    await foto(page, '02-escoltant');
    await page.evaluate(() => { window.__rec.diu = 'porto un ferit a la sala dos'; });
    await page.keyboard.up('KeyV');
    await expect(page.locator('.xv-mic')).toBeHidden();
    await expect(page.locator('.xv-sub')).toContainText('Porto un ferit');
    await page.waitForFunction(() => window.__FALSA.xat.some((m) => m.text === 'Porto un ferit a la sala dos'), null, { timeout: 5000 });
    await expect(page.locator('.nit-xat-llista')).toContainText('Porto un ferit a la sala dos', { timeout: 5000 });
    await foto(page, '03-xat-veu');
  });

  test('sense reconeixement de veu: avís i xat de text', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('codi-vermell-cine', 'vista'); });
    await obre(page, { mocks: false });
    await page.evaluate(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; window.XatVeu.mic.Ctor = null; });
    await page.keyboard.press('KeyV');
    await expect(page.locator('.xv-mic')).toContainText('Escriu amb T');
    expect(await page.evaluate(() => window.__NIT.escrivint)).toBe(true);
    await expect(page.locator('.xv-mic')).toBeHidden({ timeout: 6000 });
  });

  test('text a veu: el xat dels companys es llegeix amb veu per càrrec i subtítols', async ({ page }) => {
    await obre(page);
    await page.waitForFunction(() => window.XatVeu.preparat(), null, { timeout: 15000 }); // l'historial anterior no es llegeix: primer s'ha de «veure»
    await page.evaluate(() => {
      window.__FALSA.xat.push({ rol: 'infermeria', nom: 'Oriol', text: 'Tinc un roig al llit tres', quan: 1 });
      window.__FALSA.xat.push({ rol: 'logistica', nom: 'Imma', text: 'Porto el material', quan: 2 });
    });
    await page.waitForFunction(() => window.__dits.some((d) => d.text === 'Porto el material'), null, { timeout: 5000 });
    const dits = await page.evaluate(() => window.__dits);
    const inf = dits.find((d) => d.text.startsWith('Tinc'));
    const log = dits.find((d) => d.text.startsWith('Porto'));
    expect(inf.pitch).not.toBe(log.pitch);
    expect(inf.lang).toBe('ca-ES');
    await expect(page.locator('.xv-sub')).toContainText('Tinc un roig');
    await foto(page, '04-subtitols');
    // Silenciat: no es llegeix res més.
    await page.evaluate(() => window.Ajustos.set('llegirXat', false));
    const n = (await page.evaluate(() => window.__dits)).length;
    await page.evaluate(() => window.__FALSA.xat.push({ rol: 'comunicacio', nom: 'Èlia', text: 'Ja ho sé', quan: 3 }));
    await expect(page.locator('.xv-sub')).toContainText('Ja ho sé', { timeout: 5000 });
    expect((await page.evaluate(() => window.__dits)).length).toBe(n);
  });

  test('resum: quatre nits, MVP, frase, exportar; res fix a la pantalla', async ({ page }) => {
    await obre(page);
    expect(await page.locator('.xv-mic:visible, .rs:visible, .cv-aj:visible').count()).toBe(0);
    await page.evaluate(() => {
      const f = window.__FALSA;
      for (let k = 1; k <= 4; k++) {
        f.nit = k; f.preparaNit(); f.canvia('nit');
        f.curats = k; f.zMorts = k > 1 ? k - 1 : 0;
        f.acabaNit(false);
      }
    });
    await page.waitForFunction(() => window.__NIT.fase === 'final', null, { timeout: 10000 });
    await page.keyboard.press('KeyJ');
    await expect(page.locator('.rs')).toBeVisible();
    expect(await page.locator('.rs-nit:not(.buida)').count()).toBe(4);
    await expect(page.locator('.rs-consell')).not.toBeEmpty();
    await foto(page, '05-resum');
    await page.locator('[data-rs="exporta"]').click();
    const text = await page.evaluate(() => window.__resumExportat);
    expect(text).toContain('Nit 4');
    expect(text).toContain('HEU PERDUT');
    await page.keyboard.press('Escape');
    await expect(page.locator('.rs')).toBeHidden();
  });

  test('controls: reassignar, conflicte, persistència, resposta a la nova tecla i restablir', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await obre(page, { mocks: false });
    await page.keyboard.press('KeyP');
    await page.locator('[data-aj-pest="controls"]').click();
    await expect(page.locator('[data-aj-tecla="mapa"]')).toBeVisible();
    await foto(page, '06-controls');
    expect(await page.locator('.cv-aj-tecla').count()).toBeGreaterThanOrEqual(20);

    // Conflicte: W ja és «Endavant». No s'assigna fins a confirmar.
    await page.locator('[data-aj-tecla="xat"]').click();
    await page.keyboard.press('KeyW');
    await expect(page.locator('.cv-aj-avis')).toContainText('ja és de');
    await foto(page, '07-conflicte');
    expect(await page.evaluate(() => window.Ajustos.tecla('xat'))).toBe('KeyT');
    await page.keyboard.press('KeyW'); // confirma: s'intercanvien
    expect(await page.evaluate(() => [window.Ajustos.tecla('xat'), window.Ajustos.tecla('endavant')])).toEqual(['KeyW', 'KeyT']);
    await page.locator('[data-aj-accio="reinicia"]').click();
    expect(await page.evaluate(() => window.Ajustos.tecla('endavant'))).toBe('KeyW');

    // Minimapa a la K (sense conflicte).
    await page.locator('[data-aj-tecla="mapa"]').click();
    await page.keyboard.press('KeyK');
    expect(await page.evaluate(() => window.Ajustos.tecla('mapa'))).toBe('KeyK');
    await page.keyboard.press('Escape');
    await expect(page.locator('.cv-aj')).toBeHidden();

    // Persisteix en recarregar.
    await page.reload();
    if (!(await page.evaluate(() => !!window.Ajustos))) await page.addScriptTag({ type: 'module', url: '/ajustos.js' });
    await page.waitForFunction(() => !!window.Ajustos && !!window.__NIT?.motor, null, { timeout: 40000 });
    await page.evaluate(() => {
      const l = document.querySelector('.nit-llenc');
      Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
    });
    expect(await page.evaluate(() => window.Ajustos.tecla('mapa'))).toBe('KeyK');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 20000 });
    // L'acció respon a la nova tecla i ja no a l'antiga.
    const abans = await page.evaluate(() => window.__NIT.mapaMida ?? 1);
    await page.keyboard.press('KeyN');
    expect(await page.evaluate(() => window.__NIT.mapaMida ?? 1)).toBe(abans);
    await page.keyboard.press('KeyK');
    expect(await page.evaluate(() => window.__NIT.mapaMida ?? 1)).toBe((abans + 1) % 3);

    // Botó del ratolí: clic mig = minimapa.
    await page.keyboard.press('KeyP');
    await page.locator('[data-aj-pest="controls"]').click();
    await page.locator('[data-aj-tecla="mapa"]').click();
    await page.mouse.click(300, 300, { button: 'middle' });
    expect(await page.evaluate(() => window.Ajustos.tecla('mapa'))).toBe('Mouse1');
    await page.keyboard.press('Escape');
    const m0 = await page.evaluate(() => window.__NIT.mapaMida ?? 1);
    await page.mouse.click(640, 380, { button: 'middle' });
    expect(await page.evaluate(() => window.__NIT.mapaMida ?? 1)).toBe((m0 + 1) % 3);

    // Una acció que l'inventari llegeix amb tecla fixa (TAB) es tradueix: I envia TAB.
    await page.evaluate(() => { window.Ajustos.posaTecla('inventari', 'KeyI'); window.__codis = []; addEventListener('keydown', (e) => window.__codis.push(e.code), false); });
    await page.keyboard.press('KeyI');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => window.__codis)).toEqual(['Tab']);
    expect(errors).toEqual([]);
  });
});
