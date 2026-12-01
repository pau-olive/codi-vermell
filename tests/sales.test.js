/**
 * Les sales del joc nou, pel camí que fa el navegador: que els càrrecs buits
 * els cobreixi la màquina, que els companys juguin sols i que una partida
 * arribi al final.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');
const sales = require('../server/sales');
const nit = require('../server/nit');

describe('entrar en una sala', () => {
  test('els càrrecs que no agafa ningú els juga la màquina', () => {
    const s = sales.crea({ segons_nit: 20 });
    sales.uneix(s, 'logistica', 'Pau');
    sales.comenca(s);
    const qui = sales.qui(s);
    assert.equal(qui.logistica.persona, true);
    assert.equal(qui.logistica.nom, 'Pau');
    assert.equal(qui.direccio.persona, false);
    assert.equal(s.partida.fase, 'cinematica');
    sales.surt(s, 'logistica');
    clearInterval(s.batec);
  });

  test('un càrrec agafat no el pot agafar ningú més', () => {
    const s = sales.crea();
    assert.ok(sales.uneix(s, 'direccio', 'A').ok);
    assert.ok(sales.uneix(s, 'direccio', 'B').error);
  });

  test('cada sala té el seu codi', () => {
    assert.notEqual(sales.crea().codi, sales.crea().codi);
  });
});

describe('la vista de la sala', () => {
  test('porta els camps del contracte i els noms als resultats', () => {
    const s = sales.crea({ segons_nit: 10 });
    sales.uneix(s, 'infermeria', 'Marta');
    sales.comenca(s);
    nit.segueix(s.partida);
    s.partida.comenca -= (s.partida.segons_nit + 1) * 1000;
    const v = sales.vista(s, 'infermeria');
    assert.equal(v.fase, 'resultats');
    assert.equal(v.resultats[0].jugadors.find((j) => j.rol === 'infermeria').nom, 'Marta');
    assert.equal(v.reunio, null);
    clearInterval(s.batec);
  });
});

describe('una partida sencera per la sala', () => {
  test('quatre nits seguides arriben al final, només amb «segueix»', () => {
    const s = sales.crea({ segons_nit: 6, llavor: 5 });
    sales.comenca(s);
    clearInterval(s.batec);
    s.batec = null;
    const p = s.partida;
    let guard = 0;
    while (p.fase !== 'final' && guard++ < 50) {
      if (p.fase === 'nit') p.comenca -= (p.segons_nit + 1) * 1000;
      else nit.segueix(p);
      nit.actualitza(p);
    }
    assert.equal(p.fase, 'final');
    assert.equal(p.resultats.length, 4);
    assert.ok(sales.vista(s, 'direccio').final.jugadors.length === 4);
  });

  test('es pot tornar a jugar amb la mateixa gent', () => {
    const s = sales.crea();
    sales.uneix(s, 'direccio', 'Pau');
    sales.reinicia(s);
    assert.equal(s.partida.fase, 'vestidor');
    assert.ok(s.jugadors.direccio);
  });
});
