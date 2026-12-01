/* Banda sonora — lògica pura (sense àudio): taules completes, sense forats. */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROLS: ROLS_SERVIDOR } = require('../server/nit.js');

const carrega = () => import('../public/banda-sonora.js');
const CATALEG = path.join(__dirname, '..', 'public', 'situacions.js');

test('els rols de la música són exactament els del servidor', async () => {
  const m = await carrega();
  assert.deepEqual([...m.ROLS].sort(), [...ROLS_SERVIDOR].sort());
  assert.deepEqual(Object.keys(m.LEITMOTIVS).sort(), [...ROLS_SERVIDOR].sort());
});

test('cada rol té leitmotiv complet i DISTINT dels altres (timbre, tempo, escala, arrel)', async () => {
  const m = await carrega();
  for (const r of m.ROLS) {
    const l = m.LEITMOTIVS[r];
    assert.ok(['llauto', 'campana', 'pols', 'fm'].includes(l.timbre), r);
    assert.ok(l.tempo >= 40 && l.tempo <= 140 && l.arrel > 50 && l.motiu.length >= 6, r);
    assert.ok(l.motiu.some(([g]) => g != null), `${r} amb només silencis`);
    for (const [g, d] of l.motiu) {
      assert.ok(d > 0 && (g == null || (Number.isInteger(g) && g >= 0)), r);
      if (g != null) assert.ok(Number.isFinite(m.freqGrau(l, g)) && m.freqGrau(l, g) < 4000, r);
    }
  }
  for (const camp of ['timbre', 'tempo', 'arrel']) {
    const v = m.ROLS.map((r) => m.LEITMOTIVS[r][camp]);
    assert.equal(new Set(v).size, m.ROLS.length, `${camp} repetit entre rols`);
  }
  assert.equal(new Set(m.ROLS.map((r) => m.LEITMOTIVS[r].escala.join())).size, m.ROLS.length, 'escala repetida');
});

test('taula situació -> música: cap forat', async () => {
  const m = await carrega();
  const taula = m.taulaSituacions();
  assert.ok(taula.length >= 30);
  for (const f of taula) {
    assert.ok(m.TIPUS[f.tipus], `${f.id} -> tipus inexistent ${f.tipus}`);
    assert.equal(f.via, 'id');
    assert.ok(m.STINGERS_LLISTA.includes(f.stinger), `${f.id}: stinger ${f.stinger}`);
  }
  for (const [t, d] of Object.entries(m.TIPUS)) {
    assert.ok(m.STINGERS_LLISTA.includes(d.stinger), t);
    for (const [k, v] of Object.entries(d.capes)) assert.ok(m.CAPES.includes(k) && Number.isFinite(v), `${t}.${k}`);
    assert.ok(d.durada === null || d.durada > 0, t);
  }
  // Els ids que cita l'encàrrec
  for (const id of ['apagon', 'ferit_critic', 'sala_infectada', 'alarma', 'generador']) assert.ok(m.SITUACIONS[id], id);
});

test('situació desconeguda: etiqueta, paraula i, si no, per defecte (mai buit)', async () => {
  const m = await carrega();
  assert.equal(m.resolSituacio('xyz_inventat').tipus, 'neutre');
  assert.equal(m.resolSituacio('xyz_inventat').via, 'defecte');
  assert.equal(m.resolSituacio(undefined).tipus, 'neutre');
  assert.equal(m.resolSituacio('tall_de_llum_a_planta_2').tipus, 'foscor');
  assert.equal(m.resolSituacio('zzz', { etiquetes: ['infecció'] }).tipus, 'infeccio');
  assert.equal(m.resolSituacio('zzz', { tipus: 'mecanic' }).tipus, 'mecanic');
  assert.equal(m.resolSituacio('Ferit Crític').tipus, 'emergencia');
  for (const x of ['', null, 0, '😀', 'A'.repeat(500)]) assert.ok(m.TIPUS[m.resolSituacio(x).tipus]);
});

test('catàleg real (public/situacions.js): totes les situacions tenen música', async (t) => {
  if (!fs.existsSync(CATALEG)) return t.skip('encara no existeix public/situacions.js');
  const m = await carrega();
  const mod = await import(CATALEG);
  const ids = [];
  const afegeix = (x, k) => { if (x && typeof x === 'object') ids.push({ id: x.id ?? k, tipus: x.tipus, etiquetes: x.etiquetes || x.tags || [] }); };
  for (const v of Object.values(mod)) {
    if (Array.isArray(v)) v.forEach((x) => afegeix(x));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (x && typeof x === 'object' && (x.id != null || x.nom || x.titol || x.text)) afegeix(x, k); });
  }
  const reals = ids.filter((x) => typeof x.id === 'string');
  assert.ok(reals.length > 0, 'catàleg buit o amb format desconegut');
  const perDefecte = [];
  for (const x of reals) {
    const r = m.resolSituacio(x.id, x);
    assert.ok(m.TIPUS[r.tipus], x.id);
    if (r.via === 'defecte') perDefecte.push(x.id);
  }
  console.log(`  catàleg: ${reals.length} situacions, ${perDefecte.length} per defecte`, perDefecte);
  assert.equal(perDefecte.length, 0, `situacions del catàleg sense música (afegeix-les a SITUACIONS de banda-sonora.js): ${perDefecte}`);
});

test('fases: capes dins [0,1], tensió creix 1→4 a la cinemàtica, nit tranquil·la < alerta', async () => {
  const m = await carrega();
  for (const f of m.FASES) for (const nit of [1, 2, 3, 4, 0, 9, NaN]) for (const morts of [0, 1, 2, 4]) for (const guanya of [true, false]) {
    const e = m.combina({ fase: m.estatFase(f, { nit, morts, guanya }) });
    for (const k of m.CAPES) assert.ok(e.capes[k] >= 0 && e.capes[k] <= 1, `${f}/${nit}/${k}`);
    assert.ok(Number.isFinite(e.tempo) && Number.isFinite(e.arrel) && Number.isFinite(e.brillantor) && e.accord.length === 3);
  }
  const c = [1, 2, 3, 4].map((nit) => m.combina({ fase: m.estatFase('cinematica', { nit }) }));
  for (let i = 1; i < 4; i++) {
    assert.ok(c[i].capes.tensio > c[i - 1].capes.tensio, 'tensió no creix');
    assert.ok(c[i].tempo > c[i - 1].tempo, 'tempo no creix');
    assert.ok(c[i].disson > c[i - 1].disson);
  }
  const n = [1, 2, 3, 4].map((nit) => m.combina({ fase: m.estatFase('nit', { nit }) }));
  assert.ok(n[0].tempo < n[2].tempo && n[1].capes.pols < n[2].capes.pols && n[3].capes.tensio > n[2].capes.tensio);
  const tr = m.estatFase('resultats', { morts: 3 }); const ep = m.estatFase('resultats', { morts: 0 });
  assert.equal(tr.mode, 'menor'); assert.equal(ep.mode, 'major'); assert.ok(tr.tempo < ep.tempo);
  assert.equal(m.estatFase('final', { guanya: true }).mode, 'major');
  assert.notEqual(m.estatFase('final', { guanya: false }).nom, m.estatFase('final', { guanya: true }).nom);
});

test('combinatòria completa: totes les situacions × 4 rols × amenaces → estat finit i acotat', async () => {
  const m = await carrega();
  let n = 0;
  for (const id of Object.keys(m.SITUACIONS)) for (const rol of [null, ...m.ROLS]) for (const am of [0, 0.3, 1]) for (const fase of ['nit', 'cinematica']) {
    const e = m.combina({ fase: m.estatFase(fase, { nit: 4 }), situacio: m.resolSituacio(id), amenaca: am, persegueix: am > 0.5, rol });
    for (const k of m.CAPES) assert.ok(e.capes[k] >= 0 && e.capes[k] <= 1 && Number.isFinite(e.capes[k]));
    assert.ok(e.tempo >= 30 && e.tempo <= 170);
    assert.equal(e.rol, rol);
    n++;
  }
  assert.ok(n > 1000);
});

test('rol: la capa de melodia puja amb rol i a la targeta (destacat) domina', async () => {
  const m = await carrega();
  const fase = m.estatFase('nit', { nit: 1 });
  const sense = m.combina({ fase });
  for (const r of m.ROLS) {
    assert.ok(m.combina({ fase, rol: r }).capes.melodia > sense.capes.melodia);
    const d = m.combina({ fase, destacat: r });
    assert.equal(d.rol, r);
    assert.ok(d.capes.melodia >= 0.9);
  }
});

test('amenaça: monòtona (més a prop = més intens), 0 sense zombi, persecució suma', async () => {
  const m = await carrega();
  assert.equal(m.nivellAmenaca(null), 0); assert.equal(m.nivellAmenaca(Infinity), 0); assert.equal(m.nivellAmenaca(NaN), 0);
  assert.equal(m.nivellAmenaca(40), 0); assert.equal(m.nivellAmenaca(2), 1); assert.equal(m.nivellAmenaca(-5), 1);
  let prev = -1;
  for (let d = 40; d >= 0; d -= 1) { const a = m.nivellAmenaca(d); assert.ok(a >= prev); prev = a; }
  const fase = m.estatFase('nit', { nit: 3 });
  const lluny = m.combina({ fase, amenaca: m.nivellAmenaca(25) });
  const prop = m.combina({ fase, amenaca: m.nivellAmenaca(4) });
  const pers = m.combina({ fase, amenaca: m.nivellAmenaca(4), persegueix: true });
  assert.ok(prop.capes.pols > lluny.capes.pols && prop.tempo > lluny.tempo);
  assert.ok(pers.tempo > prop.tempo && pers.capes.perc > prop.capes.perc);
});

test('persecució i boss són sostinguts; la resta tornen sols a la fase', async () => {
  const m = await carrega();
  assert.equal(m.TIPUS.persecucio.durada, null); assert.equal(m.TIPUS.boss.durada, null);
  assert.ok(m.TIPUS.boss.arrelSemi < 0 && m.TIPUS.boss.disson === 1);
  for (const [t, d] of Object.entries(m.TIPUS)) if (!['persecucio', 'boss'].includes(t)) assert.ok(d.durada > 0, t);
});

test('adaptador alVista/alFotograma: converteix la vista del servidor en crides de música', async () => {
  const m = await carrega();
  const B = m.banda;
  const calls = () => B.historial.map((h) => `${h.tipus}:${typeof h.dada === 'object' && h.dada ? (h.dada.nom || h.dada.id || '') : h.dada}`);
  B.historial.length = 0;
  B.alVista({ fase: 'cinematica', nit: 2, jo: { viu: true } }, { rol: 'infermeria' });
  B.alVista({ fase: 'cinematica', nit: 2, jo: { viu: true } }, { rol: 'infermeria' }); // idempotent
  B.alVista({ fase: 'nit', nit: 4, zombis: [{ x: 3, z: 0, estat: 'persegueix', boss: true }], jo: { viu: true, pistola: { municio: 3 } } }, { rol: 'infermeria' });
  B.alFotograma(0, 0);
  assert.ok(B.s.amenacaObj > 0.8 && B.s.persegueix, 'amenaça per distància');
  B.alVista({ fase: 'nit', nit: 4, zombis: [], jo: { viu: false, pistola: { municio: 2 } } }, { rol: 'infermeria' });
  B.alFotograma(0, 0);
  assert.equal(B.s.amenacaObj, 0, 'sense zombis, sense amenaça');
  B.alVista({ fase: 'nit', nit: 4, zombis: [], jo: { viu: true, pistola: { municio: 2 } } });
  B.alVista({ fase: 'resultats', nit: 4, resultats: [{ morts: 3 }] });
  B.alVista({ fase: 'final', nit: 4, final: { guanya: true } });
  const c = calls();
  assert.equal(c.filter((x) => x === 'fase:cinematica').length, 1, 'fase repetida');
  for (const esperat of ['rol:infermeria', 'stinger:incident', 'fase:nit', 'situacio:boss', 'situacio:pistola', 'situacio:mort', 'situacio:reneix', 'stinger:dispar', 'fase:resultats', 'rolTargeta:infermeria', 'fase:final', 'stinger:victoria']) assert.ok(c.includes(esperat), `falta ${esperat} a ${c.join(' ')}`);
  assert.equal(B.estat().fase, 'final-victoria');
  B.alVista({ estat: 'nit', nit: 1 }); // format antic
  assert.equal(B.estat().fase, 'nit-calma-1');
});
