'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const carrega = () => import('../public/resum.js');

const jug = (rol, curats, zombisMorts, morts = 0, viu = true, mort_per = null) => ({ nom: rol, rol, curats, zombisMorts, morts, viu, mort_per });
const nit = (n, js) => ({ nit: n, curats: js.reduce((a, j) => a + j.curats, 0), morts: js.reduce((a, j) => a + j.morts, 0), zombisMorts: js.reduce((a, j) => a + j.zombisMorts, 0), jugadors: js });
const vistaPlena = () => ({
  resultats: [
    nit(1, [jug('direccio', 1, 0), jug('infermeria', 4, 0), jug('logistica', 1, 0), jug('comunicacio', 0, 0)]),
    nit(2, [jug('direccio', 1, 1), jug('infermeria', 3, 0), jug('logistica', 2, 0), jug('comunicacio', 1, 1, 1, false, 'zombi')]),
  ],
  final: { guanya: false, motiu: 'S’ha acabat el temps' },
});

test('construeixResum: files per nit, totals, MVP per punts i títols de l’historial', async () => {
  const { construeixResum } = await carrega();
  const r = construeixResum(vistaPlena(), { incidents: { 1: 'FERITS' }, reapareixences: { 2: 1 } });
  assert.equal(r.nits.length, 2);
  assert.equal(r.nits[0].titol, 'FERITS');
  assert.equal(r.nits[1].reapareixences, 1);
  assert.equal(r.totals.curats, 13);
  assert.equal(r.mvp, 'infermeria');
});

test('construeixResum no peta amb una vista buida o sense camps nous', async () => {
  const { construeixResum, aText } = await carrega();
  for (const v of [null, {}, { resultats: [{ nit: 1 }] }]) {
    const r = construeixResum(v);
    assert.ok(r.consell.length > 0);
    assert.doesNotThrow(() => aText(r));
  }
});

test('fraseMillorar: regles en català segons les dades', async () => {
  const { construeixResum } = await carrega();
  assert.match(construeixResum(vistaPlena()).consell, /zombi zero/);
  const v = vistaPlena();
  v.final = { guanya: true, motiu: 'ok' };
  v.resultats[1].jugadors[3].mort_per = 'ferit';
  assert.match(construeixResum(v).consell, /fitxes roges/);
  const zero = { resultats: [nit(1, [jug('direccio', 0, 0)])] };
  assert.match(construeixResum(zero).consell, /No s’ha curat/);
});

test('aText inclou nits, càrrecs, MVP i la frase', async () => {
  const { construeixResum, aText } = await carrega();
  const t = aText(construeixResum(vistaPlena(), { incidents: { 1: 'FERITS' } }));
  assert.match(t, /HEU PERDUT/);
  assert.match(t, /Nit 1 — FERITS/);
  assert.match(t, /Infermeria \(MVP\)/);
});
