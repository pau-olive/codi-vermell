'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const carrega = () => import('../public/xat-veu.js');

test('triaVeu: prefereix català, cau al castellà, i dóna una veu diferent per càrrec', async () => {
  const { triaVeu } = await carrega();
  const veus = [{ lang: 'es-ES', name: 'es' }, { lang: 'ca-ES', name: 'ca1' }, { lang: 'ca_ES', name: 'ca2' }];
  assert.equal(triaVeu(veus, 'direccio').name, 'ca1');
  assert.equal(triaVeu(veus, 'infermeria').name, 'ca2');
  assert.equal(triaVeu([{ lang: 'es-ES', name: 'es' }], 'logistica').name, 'es');
  assert.equal(triaVeu([{ lang: 'en-US' }], 'logistica'), null);
});

test('perfils: cada càrrec té un to propi', async () => {
  const { PERFILS_VEU } = await carrega();
  const tons = new Set(Object.values(PERFILS_VEU).map((p) => p.to));
  assert.equal(tons.size, Object.keys(PERFILS_VEU).length);
});

test('normalitzaTranscripcio: espais, majúscula, límit de 200', async () => {
  const { normalitzaTranscripcio } = await carrega();
  assert.equal(normalitzaTranscripcio('  hola   a  tots '), 'Hola a tots');
  assert.equal(normalitzaTranscripcio(null), '');
  assert.equal(normalitzaTranscripcio('a'.repeat(500)).length, 200);
});

test('duradaSubtitol: dins de límits i la velocitat baixa la durada', async () => {
  const { duradaSubtitol } = await carrega();
  assert.ok(duradaSubtitol('hi') >= 2500);
  assert.ok(duradaSubtitol('x'.repeat(2000)) <= 12000);
  assert.ok(duradaSubtitol('una frase mitjana de prova', 2) < duradaSubtitol('una frase mitjana de prova', 0.5));
});

function fakeRec() {
  return class {
    start() { this.onstart?.(); }
    stop() {
      if (this.diu) this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: this.diu }], { isFinal: true })] });
      this.onend();
    }
  };
}

test('Mic: prem → escolta, solta → entrega el text transcrit', async () => {
  const { Mic } = await carrega();
  const dits = [];
  const R = fakeRec();
  const mic = new Mic({ env: { SpeechRecognition: R }, alText: (t) => dits.push(t) });
  mic.prem();
  assert.equal(mic.estat, 'escoltant');
  mic.rec.diu = 'porto un ferit a la sala dos';
  mic.solta();
  assert.deepEqual(dits, ['Porto un ferit a la sala dos']);
  assert.equal(mic.estat, 'inactiu');
});

test('Mic: sense suport avisa; permís denegat és error; res dit no envia res', async () => {
  const { Mic } = await carrega();
  const sense = new Mic({ env: {} });
  sense.prem();
  assert.equal(sense.estat, 'no-suportat');
  const dits = [];
  const R = fakeRec();
  const mic = new Mic({ env: { webkitSpeechRecognition: R }, alText: (t) => dits.push(t) });
  mic.prem(); mic.solta();
  assert.deepEqual(dits, []);
  mic.prem();
  mic.rec.onerror({ error: 'not-allowed' });
  assert.equal(mic.estat, 'error');
});
