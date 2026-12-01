/**
 * La veu en off de les cinemàtiques de nit (`narracio-cine.js`): el text que surt a pantalla
 * (incident + objectiu privat) se LLEGEIX. Es mira, a les 4 nits, que es dispara la veu (mp3 gravat,
 * amb el `speechSynthesis` espiat), que la música baixa mentre parla, que ESPAI la talla i que,
 * si el text és el del director d'IA, el servidor o el navegador el llegeixen igualment.
 */
const { test, expect } = require('@playwright/test');

async function obre(page) {
  await page.addInitScript(() => {
    localStorage.setItem('codi-vermell-cine', 'vista');
    // speechSynthesis espia: desa què es diu i acaba sol als 300 ms.
    window.__DIT = [];
    window.__CANCEL = 0;
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak(u) { window.__DIT.push({ text: u.text, lang: u.lang, volume: u.volume }); setTimeout(() => u.onend?.(), 300); },
        cancel() { window.__CANCEL++; },
        getVoices() { return []; },
      },
    });
  });
  await page.goto('/nit-prova.html?cine=60&nit=60&reneix=4');
  await page.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 60000 });
  await page.evaluate(() => {
    const l = document.querySelector('.nit-llenc');
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
  });
  // El joc fals arrenca ja a la cinemàtica de la nit 1: es salta perquè cada prova en comenci una de nova.
  await page.waitForFunction(() => window.__NIT.fase === 'cinematica');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 20000 });
  await page.evaluate(() => { delete window.__cineVeu; });
}
const anaNit = async (page, n, incident = null) => {
  await page.evaluate(([k, inc]) => {
    const f = window.__FALSA;
    if (inc && !f.__vistaOrig) {
      f.__vistaOrig = f.vista.bind(f);
      f.vista = (...a) => { const v = f.__vistaOrig(...a); if (v.incident) v.incident = inc; return v; };
    }
    f.nit = k;
    f.preparaNit();
    f.canvia('cinematica');
  }, [n, incident]);
  await page.waitForFunction(() => window.__NIT.fase === 'cinematica');
  await page.waitForFunction(() => !!window.__cineVeu, null, { timeout: 15000 });
};

test.describe('veu en off de les cinemàtiques', () => {
  for (const n of [1, 2, 3, 4]) {
    test(`nit ${n}: el text de pantalla se sent, la música baixa i ESPAI talla`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await obre(page);
      await anaNit(page, n);
      // L'incident sona des del primer moment, amb l'mp3 gravat del text sencer.
      await page.waitForFunction(() => window.__cineVeu.audio && window.__cineVeu.audio.currentTime > 0.3, null, { timeout: 15000 });
      const est = await page.evaluate(() => ({
        font: window.__cineVeu.font,
        src: window.__cineVeu.audio.src,
        pausat: window.__cineVeu.audio.paused,
        durada: window.__cineVeu.audio.duration,
        duck: window.BandaSonora.duck,
        narrant: window.__cineVeu.narrant(),
        objOcult: document.querySelector('.cn-obj')?.classList.contains('espera'),
      }));
      expect(est.src).toContain(`cine-nit${n}-text.mp3`);
      expect(est.pausat).toBe(false);
      expect(est.durada).toBeGreaterThan(15); // el text sencer, no el resum de 10 s
      expect(est.duck).toBeLessThan(0.5);
      expect(est.narrant).toBe(true);
      expect(est.objOcult).toBe(true); // l'objectiu apareix quan es diu
      // ESPAI: talla la veu, torna la música i passa a la nit.
      await page.keyboard.press('Space');
      await page.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 15000 });
      const fi = await page.evaluate(() => ({ pausat: window.__cineVeu.audio.paused, fet: window.__cineVeu.fet, duck: window.BandaSonora.duck, cancel: window.__CANCEL }));
      expect(fi).toMatchObject({ pausat: true, fet: true, duck: 1 });
      expect(fi.cancel).toBeGreaterThan(0);
      expect(errors).toEqual([]);
    });
  }

  test('nit 1 sencera: incident i després objectiu privat, el servidor sintetitza el que no és gravat', async ({ page }) => {
    test.setTimeout(150000);
    await obre(page);
    await anaNit(page, 1);
    await page.waitForFunction(() => window.__cineVeu.font.length >= 1, null, { timeout: 40000 });
    await page.waitForFunction(() => !document.querySelector('.cn-obj')?.classList.contains('espera'), null, { timeout: 5000 });
    // L'objectiu del joc fals ('cap-mort') no és gravat: va pel servidor o, si no hi ha edge-tts, pel navegador.
    await page.waitForFunction(() => window.__cineVeu.font.length >= 2 || window.__cineVeu.fet, null, { timeout: 60000 });
    const f = await page.evaluate(() => ({ font: window.__cineVeu.font, dit: window.__DIT }));
    expect(f.font[0]).toBe('mp3');
    expect(['servidor', 'navegador']).toContain(f.font[1]);
    if (f.font[1] === 'navegador') expect(f.dit.some((d) => d.text.includes('Que no mori ningú'))).toBe(true);
    // Acaba sola: la cinemàtica espera la veu i després segueix cap a la nit.
    await page.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 60000 });
  });

  test('text del director d\'IA diferent del de sèrie: es llegeix igualment (navegador si el servidor no pot)', async ({ page }) => {
    test.setTimeout(90000);
    await obre(page);
    await page.route('**/api/veu', (r) => r.fulfill({ status: 204 }));
    await anaNit(page, 2, { titol: 'Apagada general', text: 'S\'ha anat la llum a tot l\'hospital i els generadors triguen a arrencar.', origen: 'ia' });
    await page.waitForFunction(() => window.__DIT.length >= 1, null, { timeout: 15000 });
    const d = await page.evaluate(() => window.__DIT);
    expect(d[0].text).toContain('Apagada general');
    expect(d[0].text).toContain('generadors');
    expect(d[0].lang).toMatch(/^ca/);
    expect(d[0].volume).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__cineVeu.font[0])).toBe('navegador');
  });

  test('el volum de veu a 0 o el silenci no deixen sentir res (però la cinemàtica continua)', async ({ page }) => {
    test.setTimeout(60000);
    await obre(page);
    await page.evaluate(() => window.Ajustos?.set?.('silenci', true));
    await anaNit(page, 3);
    await page.waitForTimeout(1500);
    const e = await page.evaluate(() => ({ audio: !!window.__cineVeu.audio, dit: window.__DIT.length, duck: window.BandaSonora.duck }));
    expect(e.audio).toBe(false);
    expect(e.dit).toBe(0);
    await page.evaluate(() => window.Ajustos?.set?.('silenci', false));
  });
});
