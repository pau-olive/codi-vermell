/**
 * Captures de la infecció de sales (client) per ser MIRADES: nivells 0,1,2,3 a la mateixa sala,
 * vistes grans, llits i cortines, niu, minimapa, i la propagació en el temps.
 * Es força el grau amb `window.__NIT.inf3d.fixa(...)` (la partida falsa no porta infecció).
 *
 *   npx playwright test --config tests/e2e/playwright.infeccio.config.js
 */
const path = require('path');
const { test, expect } = require('@playwright/test');

const CAP = path.join(__dirname, '..', 'informes', 'captures');
const foto = (p, nom) => p.screenshot({ path: path.join(CAP, `infeccio-${nom}.png`) });

async function obre(page) {
  await page.addInitScript(() => { localStorage.setItem('codi-vermell-cine', 'vista'); localStorage.setItem('codi-vermell-pista-infeccio', '1'); });
  await page.goto('/nit-prova.html?cine=40&nit=600&reneix=4');
  await page.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 60000 });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__NIT.fase === 'nit', null, { timeout: 40000 });
  await page.evaluate(() => { const l = document.querySelector('.nit-llenc'); Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true }); });
  await page.waitForTimeout(800);
}
const situa = (page, x, z, gir, inc = 0) => page.evaluate(([a, b, c, d]) => { window.__NIT.motor.situa(a, b, c); window.__NIT.motor.inclinacio = d; }, [x, z, gir, inc]);
const fixa = (page, o) => page.evaluate((x) => window.__NIT.inf3d.fixa(x, true), o);

test.describe('infecció de sales', () => {
  test('nivells 0-3 a la UCI, llits, niu, minimapa i propagació', async ({ page }) => {
    test.setTimeout(300000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await obre(page);
    const sync = () => page.waitForTimeout(1800);
    // Dins la UCI, des del fons est mirant cap als llits (vista general).
    const MIRA = (x, z, px, pz) => Math.atan2(-(px - x), -(pz - z));
    for (const [nivell, grau] of [[0, 0], [1, 1.0], [2, 2.0], [3, 3.0]]) {
      await fixa(page, { uci: grau });
      await situa(page, -5, -22, MIRA(-5, -22, -22, -27), -0.12);
      await sync();
      await foto(page, `nivell${nivell}-uci`);
    }
    // Niu des de prop (el racó el tria el client).
    await fixa(page, { uci: 3 });
    await sync();
    const niu = await page.evaluate(() => window.__NIT.inf3d.posNiu('uci'));
    const cx = niu.x < -18 ? niu.x + 7 : niu.x - 7;
    const cz = niu.z < -26 ? niu.z + 3.5 : niu.z - 3.5;
    await situa(page, cx, cz, MIRA(cx, cz, niu.x, niu.z), -0.12);
    await sync();
    await foto(page, 'niu');
    // Nivell 2, llit i cortina de prop.
    await fixa(page, { uci: 2.2 });
    await situa(page, -17.5, -21.5, MIRA(-17.5, -21.5, -21, -24.5), -0.3);
    await sync();
    await foto(page, 'llit-n2');
    // Passadís cap a la sala infectada + minimapa.
    await fixa(page, { uci: 3, urgencies: 1.6, quirofan: 0.9 });
    await situa(page, -22, -17, 0, 0);
    await sync();
    await foto(page, 'passadis-i-minimapa');
    // Propagació suau: el servidor puja el grau de la sala veïna i el client el segueix.
    await fixa(page, { uci: 3, urgencies: 0 });
    await situa(page, -20, -9, Math.PI * 0.5, -0.1);
    await page.evaluate(() => { window.__NIT.inf3d.obj.set('urgencies', 2.4); });
    const mostres = [];
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(1500);
      mostres.push(await page.evaluate(() => window.__NIT.inf3d.grau('urgencies')));
      if (i === 1 || i === 4) await foto(page, `propaga-${i}`);
    }
    // Creix poc a poc (sense salts de més d'un grau entre mostres).
    for (let i = 1; i < mostres.length; i++) {
      expect(mostres[i]).toBeGreaterThanOrEqual(mostres[i - 1]);
      expect(mostres[i] - mostres[i - 1]).toBeLessThan(1.6);
    }
    expect(mostres[4]).toBeGreaterThan(mostres[0] + 0.2);
    expect(errors).toEqual([]);
  });
});
