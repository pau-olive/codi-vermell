/**
 * El FLUX REAL de les quatre nits: client + servidor de debò (CV_MODE=local),
 * a `/nit-prova.html?codi=…`. Nits de 45 s (`segons_nit`). Capturades a
 * `tests/informes/captures/flux-*.png`.
 *
 *   · 1 jugador (+ 3 bots): cinemàtica, nit, zombis, mort i reaparició, pistola
 *     i tret a la nit 4, resultats de cada nit i final.
 *   · 4 jugadors (4 navegadors): tots veuen les mateixes fases i salten juntes.
 */
const path = require('path');
const { test, expect } = require('@playwright/test');

const CAP = path.join(__dirname, '..', 'informes', 'captures');
const foto = (p, nom) => p.screenshot({ path: path.join(CAP, `flux-${nom}.png`) });
const ROLS = ['direccio', 'infermeria', 'logistica', 'comunicacio'];

async function sala(request, segons = 45) {
  const r = await request.post('/api/nit', { data: { segons_nit: segons } });
  expect(r.ok()).toBeTruthy();
  return (await r.json()).codi;
}

async function entra(page, codi, rol, auto = 1) {
  await page.addInitScript(() => localStorage.setItem('codi-vermell-cine', 'nit-2026-10'));
  await page.goto(`/nit-prova.html?codi=${codi}&rol=${rol}&auto=${auto}`);
  await page.waitForFunction(() => !!window.__NIT?.motor && !!window.__NIT.vista, null, { timeout: 150000 });
  await page.evaluate(() => {
    const l = document.querySelector('.nit-llenc');
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
  });
}
const fase = (p) => p.evaluate(() => window.__NIT.fase);
const espera = (p, f, t = 90000) => p.waitForFunction((x) => window.__NIT.fase === x, f, { timeout: t });
/** Espera una fase i, si és cinemàtica o resultats, la salta amb ESPAI. */
const salta = async (p) => {
  await p.waitForTimeout(300);
  await p.keyboard.press('Space');
};

test.describe('flux real de 4 nits', () => {
  test('1 jugador: les quatre nits, mort, pistola, resultats i final', async ({ page, request }) => {
    test.setTimeout(480000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const codi = await sala(request);
    await entra(page, codi, 'direccio');

    for (let nit = 1; nit <= 4; nit++) {
      await espera(page, 'cinematica');
      await expect(page.locator('.cn-titol h2')).not.toBeEmpty();
      // Objectiu privat (si el servidor el porta): es veu a la cinemàtica i en cap altre lloc.
      if (await page.evaluate(() => !!window.__NIT.vista.objectiuPrivat)) await expect(page.locator('.cn-obj')).toBeVisible();
      await page.waitForTimeout(3500);
      await foto(page, `n${nit}-1-cinematica`);
      await salta(page);
      await espera(page, 'nit', 20000);
      await expect(page.locator('.cn')).toHaveCount(0, { timeout: 5000 });
      await page.waitForTimeout(2500);
      await foto(page, `n${nit}-2-nit`);

      if (nit === 2) {
        // Es llença contra un zombi fins que et mata.
        await page.evaluate(() => {
          window.__empeny = setInterval(() => {
            const j = window.__NIT;
            const z = (j.vista.zombis || []).find((q) => q.estat !== 'mort');
            if (z && !j.mort) j.motor.situa(z.x, z.z + 0.9, 0);
          }, 300);
        });
        await page.waitForFunction(() => window.__NIT.mort === true, null, { timeout: 150000 });
        await page.evaluate(() => clearInterval(window.__empeny));
        await page.waitForTimeout(1500);
        await foto(page, 'n2-3-mort');
        await expect(page.locator('.nit-mort')).toBeVisible();
        await expect(page.locator('.nit-mort-cua')).toContainText('Reapareixeràs');
      }

      if (nit === 4) {
        // Pistola: es va a la més propera, E, i s'apunta al zombi més a prop.
        const r = await page.evaluate(() => {
          const j = window.__NIT;
          const p = j.vista.pistoles[0];
          if (!p) return null;
          j.motor.situa(p.x, p.z + 1.2, 0);
          return p;
        });
        expect(r).toBeTruthy();
        await page.waitForTimeout(900);
        await foto(page, 'n4-3-pistola-davant');
        await page.keyboard.press('KeyE');
        await expect(page.locator('.nit-municio')).toBeVisible({ timeout: 8000 });
        await page.evaluate(() => {
          window.__apunta = setInterval(() => {
            const j = window.__NIT;
            if (j.mort) return;
            const p = j.motor.camera.position;
            const z = (j.vista.zombis || []).filter((q) => q.estat !== 'mort')
              .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
            if (!z) return;
            j.motor.gir = Math.atan2(-(z.x - p.x), -(z.z - p.z));
            j.dispara();
          }, 450);
        });
        await page.waitForTimeout(3000);
        await foto(page, 'n4-4-tret');
      }

      // Final de la nit: resultats (o final a la quarta).
      const seguent = nit < 4 ? 'resultats' : 'final';
      await espera(page, seguent, 120000);
      await page.evaluate(() => { clearInterval(window.__apunta); clearInterval(window.__empeny); });
      await foto(page, nit < 4 ? `n${nit}-5-resultats` : 'n4-5-final');
      if (nit < 4) {
        // Es mira la vista i no el DOM: l'auto-«segueix» del servidor (12 s) pot
        // córrer més que un navegador carregat.
        const n = await page.evaluate(() => (window.__NIT.vista.resultats.at(-1)?.jugadors || []).length);
        expect(n).toBe(4);
        const nObj = await page.evaluate(() => (window.__NIT.vista.resultats.at(-1)?.objectius || []).length);
        if (nObj) expect(nObj).toBe(4);
        await salta(page);
      }
    }
    await expect(page.locator('.nit-final')).toBeVisible();
    await expect(page.locator('.nit-final')).toContainText(/VICTÒRIA|DERROTA/);
    // R: reinicia la partida (torna la cinemàtica de la nit 1).
    await page.keyboard.press('KeyR');
    await espera(page, 'cinematica', 30000);
    expect(errors).toEqual([]);
  });

  test('4 jugadors: totes les fases alhora', async ({ browser, request }) => {
    test.setTimeout(900000);
    const codi = await sala(request, 30);
    // Es carreguen tots (en paral·lel) SENSE posar la nit en marxa, i quan són
    // dins algú la comença: el servidor cronometra les fases i, si no, la
    // primera pàgina jugaria sola mentre les altres encara descarreguen l'hospital.
    const pagines = await Promise.all(ROLS.map(async (rol) => {
      const ctx = await browser.newContext({ viewport: { width: 640, height: 400 }, locale: 'ca-ES' });
      const p = await ctx.newPage();
      await entra(p, codi, rol, 0);
      return p;
    }));
    const c = await request.post('/api/nit/comenca', { data: { codi, rol: 'direccio' } });
    expect(c.ok()).toBeTruthy();
    // Les fases corren en temps real al servidor i amb quatre navegadors el
    // client no hi arriba sempre a temps: s'espera «aquesta fase o una de
    // posterior», no «exactament aquesta».
    const ORDRE = { cinematica: 0, nit: 1, resultats: 2, final: 3 };
    const arriba = (p, nit, f, t = 300000) => p.waitForFunction(
      ([n, ord, o]) => {
        const v = window.__NIT.vista || {};
        return (v.nit || 0) * 10 + o[v.fase] >= n * 10 + o[ord];
      },
      [nit, f, ORDRE],
      { timeout: t },
    );
    for (let nit = 1; nit <= 4; nit++) {
      for (const p of pagines) await arriba(p, nit, 'cinematica');
      if (nit === 1) {
        await pagines[0].waitForTimeout(1000);
        await foto(pagines[1], 'quatre-cinematica');
      }
      // Qualsevol jugador pot saltar-la: salta un, canvia per a tots.
      await salta(pagines[0]);
      for (const p of pagines) await arriba(p, nit, 'nit');
      if (nit === 1) {
        await pagines[0].waitForTimeout(1500);
        await foto(pagines[2], 'quatre-nit');
      }
      const seguent = nit < 4 ? 'resultats' : 'final';
      for (const p of pagines) await arriba(p, nit, seguent);
      // Tots veuen les mateixes nits al resum.
      const comptes = await Promise.all(pagines.map((p) => p.evaluate(() => (window.__NIT.vista.resultats || []).length)));
      expect(Math.max(...comptes) - Math.min(...comptes)).toBeLessThanOrEqual(1);
      if (nit < 4) await salta(pagines[3]);
    }
    for (const p of pagines) await arriba(p, 4, 'final');
    await foto(pagines[0], 'quatre-final');
    await expect(pagines[0].locator('.nit-final')).toBeVisible();
  });
});
