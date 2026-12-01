/**
 * El CLIENT del flux nou (cinemàtica → nit → resultats → … → final) contra la
 * partida falsa de `public/nit-falsa.js`, a `/nit-prova.html`. No depèn del
 * servidor de regles: prova la pantalla. El flux real, amb servidor, és a
 * `zombis-flux.spec.js`.
 *
 * Capturades a `tests/informes/captures/client-*.png`: estan fetes per ser
 * MIRADES (pantalles negres, text tallat, botons inabastables).
 */
const path = require('path');
const { test, expect } = require('@playwright/test');

const CAP = path.join(__dirname, '..', 'informes', 'captures');
const foto = (p, nom) => p.screenshot({ path: path.join(CAP, `client-${nom}.png`) });

async function obre(page, cerca = '') {
  await page.addInitScript(() => {
    localStorage.setItem('codi-vermell-cine', 'vista');
  });
  await page.goto(`/nit-prova.html?${cerca}`);
  await page.waitForFunction(() => !!window.__NIT?.motor, null, { timeout: 40000 });
  // El punter no es pot bloquejar des d'un test: se simula.
  await page.evaluate(() => {
    const l = document.querySelector('.nit-llenc');
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
  });
}
const fase = (page) => page.evaluate(() => window.__NIT.fase);
const espera = (page, f, t = 30000) => page.waitForFunction((x) => window.__NIT.fase === x, f, { timeout: t });
/** Salta a la nit n (la partida falsa) i espera la cinemàtica. */
const anaNit = async (page, n) => {
  await page.evaluate((k) => {
    const f = window.__FALSA;
    f.nit = k;
    f.preparaNit();
    f.canvia('cinematica');
  }, n);
  await espera(page, 'cinematica');
};

test.describe('client de les nits', () => {
  test('cinemàtiques, nit, zombis, pistola, mort, resultats i final', async ({ page }) => {
    test.setTimeout(240000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await obre(page, 'cine=40&nit=60&reneix=4');
    await expect(page.locator('.cn')).toBeVisible();
    await expect(page.locator('.cn-titol h2')).toContainText('autopista');
    await page.waitForTimeout(2500);
    await foto(page, '01-cinematica-nit1');

    // ESPAI salta la cinemàtica i comença la nit.
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await expect(page.locator('.cn')).toHaveCount(0, { timeout: 5000 });
    await page.waitForTimeout(1200);
    await foto(page, '02-nit1');
    await expect(page.locator('.nit-mapa canvas')).toBeVisible();

    // Les cinemàtiques 2, 3 i 4 porten zombis de debò.
    for (const n of [2, 3, 4]) {
      await anaNit(page, n);
      await page.waitForTimeout(3000);
      expect(await page.evaluate(() => window.__NIT.zombis.ents.size)).toBeGreaterThan(0);
      await foto(page, `0${n + 1}-cinematica-nit${n}-a`);
      await page.waitForTimeout(3500);
      await foto(page, `0${n + 1}-cinematica-nit${n}-b`);
      await page.keyboard.press('Space');
      await espera(page, 'nit');
    }

    // NIT 4: zombis, zombi zero, pistoles per terra.
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__NIT.zombis.pistoles.size)).toBe(3);
    await foto(page, '06-nit4-pistoles-boss');
    // Es planta davant d'una pistola i l'agafa amb E. Els zombis es deixen lluny
    // (en un ordinador carregat t'haurien matat abans).
    await page.evaluate(() => {
      for (const z of window.__FALSA.zombis) { z.x = 150; z.z = 150; }
      window.__FALSA.vida = 100;
      const p = window.__NIT.vista.pistoles[0];
      window.__NIT.motor.situa(p.x, p.z + 1.5, 0);
      window.__FALSA.pos = { x: p.x, z: p.z + 1.5 };
    });
    await page.waitForTimeout(400);
    await foto(page, '07-pistola-davant');
    await page.keyboard.press('KeyE');
    await expect(page.locator('.nit-municio')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('.nit-municio b')).toHaveText('∞'); // bales infinites
    // Un zombi a quatre metres, davant: es dispara.
    await page.evaluate(() => {
      const f = window.__FALSA;
      const z = f.zombis.find((q) => !q.boss);
      z.x = f.pos.x;
      z.z = f.pos.z - 5;
      f.vida = 100;
      window.__NIT.motor.situa(f.pos.x, f.pos.z, 0);
    });
    await page.waitForTimeout(900);
    await page.mouse.move(700, 450);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(60);
    await foto(page, '08-tret');
    await expect(page.locator('.nit-municio b')).toHaveText("∞"); // disparar no gasta bales
    // La barra del zombi zero només surt quan el tens al davant: es posa a vuit metres.
    await page.evaluate(() => {
      const f = window.__FALSA;
      const boss = f.zombis.find((q) => q.boss);
      boss.x = f.pos.x;
      boss.z = f.pos.z - 8;
      f.vida = 100;
      window.__NIT.motor.situa(f.pos.x, f.pos.z, 0);
    });
    await page.waitForTimeout(1500);
    await expect(page.locator('.nit-boss')).toBeVisible();

    // El jugador mor: càmera d'espectador i compte enrere.
    await page.evaluate(() => {
      const f = window.__FALSA;
      f.vida = 0; f.viu = false; f.reneixAt = Date.now() + 4000;
    });
    await expect(page.locator('.nit-mort')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(1500);
    await foto(page, '09-mort');
    await expect(page.locator('.nit-mort-cua')).toContainText('Reapareixeràs');
    await expect(page.locator('.nit-mort')).toBeHidden({ timeout: 10000 });
    await foto(page, '10-reaparegut');

    // Final de la nit 4: victòria.
    await page.evaluate(() => window.__FALSA.acabaNit(true));
    await espera(page, 'final');
    await page.waitForTimeout(500);
    await foto(page, '11-final');
    await expect(page.locator('.nit-final')).toContainText('VICTÒRIA');
    // R reinicia la partida.
    await page.keyboard.press('KeyR');
    await espera(page, 'cinematica');
    await expect(page.locator('.cn-titol h2')).toContainText('autopista');

    expect(errors).toEqual([]);
  });

  test('resultats entre nits i derrota', async ({ page }) => {
    test.setTimeout(120000);
    await obre(page, 'cine=40&nit=60');
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.evaluate(() => { window.__FALSA.curats = 3; window.__FALSA.acabaNit(false); });
    await espera(page, 'resultats');
    await page.waitForTimeout(600);
    await foto(page, '12-resultats');
    await expect(page.locator('.nit-resultats')).toContainText('NIT 1 DE 4');
    await expect(page.locator('.nit-res-jugadors li')).toHaveCount(4);
    await page.keyboard.press('Space');
    await espera(page, 'cinematica');
    await expect(page.locator('.cn-nit')).toContainText('NIT 2');
    // Derrota a la quarta.
    await anaNit(page, 4);
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.evaluate(() => window.__FALSA.acabaNit(false));
    await espera(page, 'final');
    await page.waitForTimeout(400);
    await foto(page, '13-final-derrota');
    await expect(page.locator('.nit-final')).toContainText('DERROTA');
  });

  test('el salt aixeca la càmera i es pot aterrar damunt d’un cos baix', async ({ page }) => {
    test.setTimeout(90000);
    await obre(page, 'cine=40&nit=60');
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    const r = await page.evaluate(async () => {
      const m = window.__NIT.motor;
      const ull = (x, z) => { m.situa(x, z, 0); return m.camera.position.y; };
      const terra = ull(2.5, 22.8);
      // Un cos baix de prova (com un carro) just davant, i salt cap a ell.
      m.cossos.push({ x: 2.5, z: 21.2, ample: 1, fons: 1, alt: 0.6, baix: 0 });
      m.situa(2.5, 22.8, 0);
      m.salta();
      let max = 0;
      for (let i = 0; i < 40; i++) {
        m.tecles.add('KeyW');
        m.pas(false);
        max = Math.max(max, m.camera.position.y - terra);
        await new Promise((r) => setTimeout(r, 30));
      }
      m.tecles.clear();
      return { max, z: m.camera.position.z, alt: m.altura };
    });
    expect(r.max).toBeGreaterThan(0.4);
  });

  test('ESC obre la pausa de tres opcions i abandonar torna al menú', async ({ page }) => {
    test.setTimeout(120000);
    await page.addInitScript(() => {
      localStorage.setItem('codi-vermell-cine', 'nit-2026-10');
      localStorage.setItem('codi-vermell-intro', 'vista');
    });
    await page.goto('/nit-prova.html?menu=1&cine=40&nit=300');
    await page.waitForFunction(() => !!window.__NIT?.motor && !!window.__MENU, null, { timeout: 60000 });
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.keyboard.press('Escape');
    await expect(page.locator('.cv-pausa .pausa-opcions button')).toHaveCount(4);
    await foto(page, '20-pausa');
    // Les tres opcions porten la tecla escrita; fletxes + Intro també van.
    await expect(page.locator('.cv-pausa .pausa-opcions kbd')).toHaveText(['1', '2', '3', '4']);
    // ESC torna a la partida.
    await page.keyboard.press('Escape');
    await expect(page.locator('.cv-pausa')).toBeHidden();
    // Abandonar: 3 → confirmació amb una tecla (S) → menú principal.
    await page.keyboard.press('Escape');
    // 4 → crèdits (atribucions CC-BY) i ESC torna a la pausa.
    await page.keyboard.press('Digit4');
    await expect(page.locator('#cv-credits')).toBeVisible();
    await expect(page.locator('#cv-credits')).toContainText('CC', { timeout: 8000 });
    await foto(page, '25-credits');
    await page.keyboard.press('Escape');
    await expect(page.locator('.cv-pausa .pausa-opcions button')).toHaveCount(4);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('.cv-pausa')).toContainText('SEGUR');
    await foto(page, '21-abandonar');
    await page.keyboard.press('KeyS');
    await expect(page.locator('.cv-pausa')).toBeHidden();
    await expect.poll(() => page.evaluate(() => !!window.__MENU.joc)).toBe(false);
  });

  test('no hi ha barra de vida: els cops es veuen com a sang a la pantalla', async ({ page }) => {
    test.setTimeout(120000);
    await obre(page, 'cine=40&nit=300');
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.evaluate(() => { window.__FALSA.pasSim = () => {}; });
    await page.waitForTimeout(1500);
    // Cap barra, número ni indicador de vida (ni tampoc el de la càrrega).
    await expect(page.locator('.nit-vida')).toHaveCount(0);
    const pintats = () => page.evaluate(() => {
      const c = document.querySelector('.nit-sang');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let k = 3; k < d.length; k += 4) if (d[k] > 20) n++;
      return n;
    });
    expect(await pintats()).toBe(0);
    // Tres cops seguits des de costats diferents: s'acumulen.
    await page.evaluate(() => { const j = window.__NIT; j.alCop(0.5, 0); setTimeout(() => j.alCop(0.8, 1.6), 250); setTimeout(() => j.alCop(1, -1.6), 500); });
    await page.waitForTimeout(1200);
    const n = await pintats();
    expect(n).toBeGreaterThan(300);
    await foto(page, '22-sang-cops');
    // Molt ferit: les vores queden tacades i no apareix cap indicador.
    await page.evaluate(() => { const f = window.__FALSA; f.vida = 12; });
    await page.waitForTimeout(2500);
    await foto(page, '23-sang-molt-ferit');
    await expect(page.locator('.nit-vida')).toHaveCount(0);
    // Morir: la sang tapa la pantalla.
    await page.evaluate(() => { const f = window.__FALSA; f.vida = 0; f.viu = false; f.reneixAt = Date.now() + 60000; });
    await expect(page.locator('.nit-mort')).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(900);
    await foto(page, '24-sang-mort');
  });

  test('sales tancades de debò a la nit 1 i tot obert a la 4', async ({ page }) => {
    test.setTimeout(150000);
    await obre(page, 'cine=40&nit=300');
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.waitForTimeout(1500);
    const n1 = await page.evaluate(() => ({
      tancades: window.__NIT.sales.tancadesPortes.size,
      decor: [...window.__NIT.sales.portes.values()].flat().filter((e) => e.decor).length,
      obertes: [...window.__NIT.sales.obertes],
    }));
    expect(n1.tancades).toBeGreaterThan(0);
    expect(n1.decor).toBe(n1.tancades);
    expect(n1.obertes).toContain('urgencies');
    expect(n1.obertes).not.toContain('uci');
    // Una porta tancada no cedeix (E) i la fulla segueix tancada.
    const resta = await page.evaluate(() => {
      const j = window.__NIT; const e = [...j.sales.portes.values()].flat().find((q) => q.decor);
      j.motor.accionaPorta(e.porta);
      return e.porta.oberta;
    });
    expect(resta).toBe(false);
    await page.evaluate(() => { const j = window.__NIT; const e = [...j.sales.portes.values()].flat().find((q) => q.decor); j.motor.situa(e.porta.x, e.porta.z + 3, 0); });
    await foto(page, '30-sala-tancada');
    // La nit 4: tot obert.
    await anaNit(page, 4);
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.waitForTimeout(1500);
    const n4 = await page.evaluate(() => ({ tancades: window.__NIT.sales.tancadesPortes.size, obertes: window.__NIT.sales.obertes.size }));
    expect(n4.tancades).toBe(0);
    expect(n4.obertes).toBe(7);
  });

  test('objectiu privat a la cinemàtica, objectius als resultats i explicació que es refresca', async ({ page }) => {
    test.setTimeout(120000);
    await obre(page, 'cine=40&nit=300');
    // Cinemàtica: l'objectiu privat del càrrec, sobri, a sota.
    await expect(page.locator('.cn-obj')).toBeVisible();
    await expect(page.locator('.cn-obj')).toContainText('Que no mori ningú');
    await foto(page, '40-objectiu-privat');
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    // Durant la nit no hi ha cap objectiu a la pantalla.
    await expect(page.locator('.cn-obj')).toHaveCount(0);
    await expect(page.locator('.joc-nit')).not.toContainText('Que no mori ningú');
    await page.evaluate(() => window.__FALSA.acabaNit(false));
    await espera(page, 'resultats');
    await expect(page.locator('.nit-res-obj')).toHaveCount(4);
    await expect(page.locator('.nit-res-obj.si').first()).toContainText('✓');
    await expect(page.locator('.nit-res-obj.no').first()).toContainText('✗');
    await foto(page, '41-resultats-objectius');
    // Final: explicació; si el model la reemplaça, la pantalla es refresca.
    await anaNit(page, 4);
    await page.keyboard.press('Space');
    await espera(page, 'nit');
    await page.evaluate(() => window.__FALSA.acabaNit(true));
    await espera(page, 'final');
    await expect(page.locator('.nit-final-expl')).toContainText('Victòria treballada');
    await page.evaluate(() => { window.__FALSA.final.explicacio.global = 'Text nou del model.'; });
    await expect(page.locator('.nit-final-expl')).toContainText('Text nou del model.', { timeout: 8000 });
    await foto(page, '42-final-explicacio');
  });
});
