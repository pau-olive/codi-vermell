'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const carrega = () => import('../public/ajustos.js');
const falsEmmagatzem = (ini = {}) => {
  const d = { ...ini };
  return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, _d: d };
};

test('neteja: valors bruts o malmesos tornen als de fàbrica i es retallen', async () => {
  const { neteja, DEFECTE } = await carrega();
  assert.deepEqual(neteja(null), { ...DEFECTE, tecles: { ...DEFECTE.tecles } });
  const n = neteja({ fov: 9999, sensibilitat: 'molt', minimapa: 'enorme', qualitat: 'baixa', tecles: { veu: 'Escape', resum: 'KeyV' } });
  assert.equal(n.fov, 110);
  assert.equal(n.sensibilitat, 1);
  assert.equal(n.minimapa, 'petit');
  assert.equal(n.qualitat, 'baixa');
  assert.equal(n.tecles.veu, 'KeyV');
  assert.notEqual(n.tecles.resum, 'KeyV'); // cap tecla a dues accions
});

test('set/get/on: els canvis avisen i es desen; els valors invàlids es retallen', async () => {
  const { creaAjustos } = await carrega();
  const m = falsEmmagatzem();
  const a = creaAjustos({ emmagatzem: m });
  const vist = [];
  const des = a.on('canvi', (c, v) => vist.push([c, v]));
  a.set('sensibilitat', 2);
  a.set('sensibilitat', 99);
  assert.equal(a.get('sensibilitat'), 3);
  assert.deepEqual(vist.map((x) => x[0]), ['sensibilitat', 'sensibilitat']);
  des();
  a.set('sensibilitat', 1);
  assert.equal(vist.length, 2);
  assert.equal(a.set('noExisteix', 1), false);
});

test('persistència: es torna a llegir i es manté el mirall per a joc-nit', async () => {
  const { creaAjustos } = await carrega();
  const m = falsEmmagatzem();
  creaAjustos({ emmagatzem: m }).set('invertirY', true);
  const b = creaAjustos({ emmagatzem: m });
  assert.equal(b.get('invertirY'), true);
  assert.equal(JSON.parse(m._d['codi-vermell-ajustos']).invertirY, true);
});

test('migra els ajustos antics i sobreviu a un emmagatzematge trencat', async () => {
  const { creaAjustos } = await carrega();
  const a = creaAjustos({ emmagatzem: falsEmmagatzem({ 'codi-vermell-ajustos': JSON.stringify({ sensibilitat: 1.5, subtitols: false }) }) });
  assert.equal(a.get('sensibilitat'), 1.5);
  assert.equal(a.get('subtitols'), false);
  const trencat = creaAjustos({ emmagatzem: { getItem() { throw new Error('privada'); }, setItem() { throw new Error('privada'); } } });
  assert.equal(trencat.get('fov'), 74);
  assert.doesNotThrow(() => trencat.set('fov', 90));
});

test('el perfil de qualitat mana sobre ombres/resolució/partícules i al revés', async () => {
  const { creaAjustos } = await carrega();
  const a = creaAjustos({ emmagatzem: falsEmmagatzem() });
  a.set('qualitat', 'baixa');
  assert.equal(a.get('ombres'), false);
  assert.equal(a.get('escalaRender'), 0.6);
  assert.equal(a.get('limitFps'), '30');
  a.set('particules', 0.5);
  assert.equal(a.get('qualitat'), 'personalitzada');
});

test('el volum va al so (veritat única) i el silenci el commuta', async () => {
  const { creaAjustos } = await carrega();
  const crides = [];
  const so = { volums: { general: 0.7, efectes: 0.85, ambient: 0.5, veu: 1 }, mut: false,
    posaVolum(c, v) { crides.push([c, v]); this.volums[c] = v; }, silencia() { this.mut = !this.mut; } };
  const a = creaAjustos({ emmagatzem: falsEmmagatzem(), so });
  a.set('volumMaestre', 0.3);
  a.set('volumEfectes', 0.1);
  a.set('silenci', true);
  assert.deepEqual(crides, [['general', 0.3], ['efectes', 0.1]]);
  assert.equal(so.mut, true);
});

test('posaTecla intercanvia si ja estava ocupada, i reinicia torna a la fàbrica', async () => {
  const { creaAjustos } = await carrega();
  const a = creaAjustos({ emmagatzem: falsEmmagatzem() });
  assert.equal(a.posaTecla('veu', 'KeyJ'), true);
  assert.equal(a.tecla('veu'), 'KeyJ');
  assert.equal(a.tecla('resum'), 'KeyV');
  assert.equal(a.posaTecla('veu', 'Escape'), false);
  a.reinicia();
  assert.equal(a.tecla('veu'), 'KeyV');
});

test('conflicte detecta l altra acció; reiniciaTecles; botons del ratolí són vàlids', async () => {
  const { creaAjustos, codiValid, nomTecla, ACCIONS } = await carrega();
  const a = creaAjustos({ emmagatzem: falsEmmagatzem() });
  assert.equal(a.conflicte('usar', 'KeyE'), 'interactuar');
  assert.equal(a.conflicte('usar', 'KeyZ'), null);
  assert.equal(codiValid('Mouse1'), true);
  assert.equal(codiValid('Mouse0'), false);
  assert.equal(nomTecla('Mouse2'), 'Clic dret');
  a.posaTecla('usar', 'Mouse1');
  const vist = [];
  a.on('canvi', (c) => vist.push(c));
  a.reiniciaTecles();
  assert.equal(a.tecla('usar'), 'KeyR');
  assert.deepEqual(vist, ['tecles']);
  for (const k of ['endavant', 'interactuar', 'usar', 'deixar', 'inventari', 'ranura6', 'disparar', 'xat', 'veu', 'mapa', 'ajustos', 'resum', 'musica']) assert.ok(ACCIONS[k], k);
});

test('perfils: ultra activa efectes; restablir una pestanya només toca la seva; so nou', async () => {
  const { creaAjustos, PERFILS, PESTANYES, ESQUEMA } = await carrega();
  const a = creaAjustos({ emmagatzem: falsEmmagatzem() });
  a.set('qualitat', 'ultra');
  assert.equal(a.get('bloom'), true);
  assert.equal(a.get('distancia'), PERFILS.ultra.distancia);
  a.set('volumAmbient', 0.2);
  a.set('mono', true);
  a.set('brillo', 9);
  assert.equal(a.get('brillo'), 1.3);
  a.reiniciaPestanya('grafics');
  assert.equal(a.get('qualitat'), 'alta');
  assert.equal(a.get('volumAmbient'), 0.2);
  assert.equal(a.get('mono'), true);
  assert.deepEqual(PESTANYES.map((p) => p[0]), ['grafics', 'so', 'controls', 'joc']);
  for (const g of ESQUEMA) assert.ok(['grafics', 'so', 'joc'].includes(g.pest));
});
