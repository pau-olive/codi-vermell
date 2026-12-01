/**
 * Els deu minijocs del peu del llit (mirar i curar; la fitxa ja no es canvia).
 *
 * Aquí no es prova que es puguin JUGAR —això no es pot saber sense un dit i
 * una pantalla, i per això hi ha `tests/e2e/minijocs.spec.js`, que els juga
 * tots amb el teclat—. Aquí es prova el que una partida no et dirà
 * mai fins que sigui tard:
 *
 *   · que cada acció tingui més d'una manera de fer-se i que no et surti
 *     dues vegades seguides la mateixa, que és tot el motiu de les variants;
 *   · que CAP VARIANT SIGUI UNA DRECERA. L'equilibri de la nit es va mesurar
 *     amb mirar a 2 s i curar a 3 s (`server/nit.js`): una variant
 *     de curar que es fes en un segon faria guanyar l'equip sense tocar cap
 *     número del servidor, i ningú no ho veuria venir;
 *   · que les formes dels codis de triatge siguin les mateixes que al mapa,
 *     perquè qui no distingeix els colors no hagi d'aprendre-les dues vegades.
 */

'use strict';

const { test, describe, before } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const nit = require('../server/nit');

const ARREL = path.join(__dirname, '..');
const FONT = fs.readFileSync(path.join(ARREL, 'public', 'minijocs.js'), 'utf8');

/* `minijocs.js` és un mòdul del navegador, però no toca el DOM fins que algú
   obre un minijoc: es pot carregar aquí i mirar-li el catàleg per dins. */
let mj;
before(async () => { mj = await import('../public/minijocs.js'); });

describe('les tres portes', () => {
  test('mirar i curar continuen sent el que el joc crida', () => {
    for (const nom of ['mirar', 'curar']) {
      assert.equal(typeof mj[nom], 'function', `falta ${nom}`);
      // La signatura es llegeix de la font: `dades = {}` fa que `length`
      // sigui 1 encara que els paràmetres siguin dos.
      assert.match(FONT, new RegExp(`export function ${nom}\\(arrel, dades`), `${nom}(arrel, opcions): la signatura no es toca`);
    }
  });

  test('el joc no ha de saber que hi ha variants', () => {
    // `joc-nit.js` crida els tres amb {nom, sala, color, actual} i res més.
    const joc = fs.readFileSync(path.join(ARREL, 'public', 'joc-nit.js'), 'utf8');
    assert.ok(/minijocs\.mirar\(/.test(joc));
    assert.ok(/minijocs\.curar\(/.test(joc));
    assert.ok(!/minijocs\.fitxa\(/.test(joc), 'la fitxa ja no es canvia');
    assert.ok(!/variant:/.test(joc), 'el joc no tria variant: la tria el mòdul');
  });
});

describe('el catàleg de variants', () => {
  test('cinc de mirar i quatre de curar (23/10: fora la mascareta)', () => {
    // Van créixer el 19/10: dues variants noves per acció (saturació i
    // reompliment capil·lar; la via i la mascareta; retolar i amagar), totes
    // reutilitzant el mateix motor de judici que les originals.
    const v = mj.intern.VARIANTS;
    assert.equal(v.mirar.length, 5);
    assert.equal(v.curar.length, 4);
    assert.equal(v.fitxa, undefined, 'la fitxa ja no es canvia');
  });

  test('cada variant té clau, nom i la seva manera de jugar-se', () => {
    for (const [mena, llista] of Object.entries(mj.intern.VARIANTS)) {
      const claus = new Set();
      for (const v of llista) {
        assert.ok(v.clau && !claus.has(v.clau), `clau repetida a ${mena}: ${v.clau}`);
        claus.add(v.clau);
        assert.ok(v.nom, `${v.clau} no té nom per a les persones`);
        assert.equal(typeof v.fn, 'function', `${v.clau} no es pot jugar`);
      }
    }
  });
});

describe('el sorteig', () => {
  test('mai dues vegades seguides la mateixa', () => {
    // Això no és una floritura: a l'atzar pur, una de cada tres mirades
    // repetiria minijoc, que és el problema que les variants resolen.
    for (const mena of ['mirar', 'curar']) {
      let anterior = null;
      for (let i = 0; i < 300; i++) {
        const v = mj.intern.triaVariant(mena);
        assert.notEqual(v.clau, anterior, `${mena} ha repetit ${v.clau}`);
        anterior = v.clau;
      }
    }
  });

  test('en cent tirades surten totes', () => {
    for (const [mena, llista] of Object.entries(mj.intern.VARIANTS)) {
      const vistes = new Set();
      for (let i = 0; i < 100; i++) vistes.add(mj.intern.triaVariant(mena).clau);
      assert.equal(vistes.size, llista.length, `a ${mena} no surten totes`);
    }
  });

  test('es pot demanar una variant concreta, i una d’inventada no trenca res', () => {
    assert.equal(mj.intern.triaVariant('curar', 'hemorragia').clau, 'hemorragia');
    assert.equal(mj.intern.triaVariant('curar', 'hemorragia').clau, 'hemorragia');
    // El sorteig es fa UNA vegada i es guarda: cridar-lo dins d'un `some`
    // tornaria a sortejar a cada element i la prova es posaria vermella de
    // tant en tant sense que res estigui trencat.
    const sortida = mj.intern.triaVariant('mirar', 'cap-ni-una');
    assert.ok(mj.intern.VARIANTS.mirar.includes(sortida), 'una clau inventada ha de caure al sorteig normal');
  });
});

describe('cap variant és una drecera', () => {
  test('el client i el servidor conten els mateixos segons', () => {
    assert.equal(mj.intern.DURADA.mirar, nit.DURADA.mirar * 1000);
    assert.equal(mj.intern.DURADA.curar, nit.DURADA.curar * 1000);
  });

  test('les variants d’una acció costen aproximadament el mateix', () => {
    for (const [mena, llista] of Object.entries(mj.intern.VARIANTS)) {
      const temps = llista.map((v) => v.esperat);
      for (const t of temps) assert.ok(t > 0, `${mena}: hi falta l’estimació`);
      const raó = Math.max(...temps) / Math.min(...temps);
      assert.ok(raó <= 1.35, `${mena}: la més curta i la més llarga es porten ${raó.toFixed(2)}x`);
    }
  });

  test('i cap no es fa en un sospir ni s’allarga sola', () => {
    for (const [mena, llista] of Object.entries(mj.intern.VARIANTS)) {
      for (const v of llista) {
        const part = v.esperat / mj.intern.DURADA[mena];
        assert.ok(part >= 0.55, `${v.clau} es juga en el ${Math.round(part * 100)} % del temps de l’acció`);
        assert.ok(part <= 1.1, `${v.clau} demana més temps del que l’acció val`);
      }
    }
  });
});

describe('la regla del ritme', () => {
  const f = (t, extra = {}) => mj.intern.finestra(t, {
    primer: 500, periode: 600, porta: 100, ...extra,
  });

  test('un batec que encara no s’ha pintat no es pot encertar', () => {
    // Abans d'obrir el minijoc no hi havia cap pacient: el batec «-1» no
    // existeix, i picar-hi seria encertar una cosa que no s'ha vist mai.
    assert.equal(f(0).dins, false);
    assert.equal(f(-200).dins, false);
  });

  test('dins de la porta sí, i just a fora no', () => {
    assert.equal(f(500).dins, true);
    assert.equal(f(1100).dins, true);     // el segon batec
    assert.equal(f(599).dins, true);      // tot just encara
    assert.equal(f(650).dins, false);     // ja ha passat
    assert.equal(f(380).dins, false);     // encara no hi és
  });

  test('el retard de la pantalla només perdona la banda de «tard»', () => {
    assert.equal(f(660, { retard: 90 }).dins, true);
    assert.equal(f(390, { retard: 90 }).dins, false, 'avançar-se no té excusa');
  });

  test('un batec ja comptat no es torna a comptar', () => {
    assert.equal(f(500, { vistos: new Set([0]) }).dins, false);
    assert.equal(f(500, { vistos: new Set([0]) }).k, 0);
  });
});

describe('el compàs de les compressions', () => {
  test('el compàs bo cau al mig del calibre, de pressa a l’esquerra', () => {
    const { marcaRitme } = mj.intern;
    assert.equal(marcaRitme(500), 0.5);
    assert.ok(marcaRitme(300) < 0.5, 'anar de pressa ha de caure a l’esquerra');
    assert.ok(marcaRitme(700) > 0.5, 'anar a poc a poc, a la dreta');
  });

  test('i no se’n va mai del calibre', () => {
    assert.equal(mj.intern.marcaRitme(50), 0);
    assert.equal(mj.intern.marcaRitme(99999), 1);
  });
});

describe('es pot jugar sense distingir els colors', () => {
  test('les formes són les mateixes que a les fitxes dels llits', () => {
    const llits = fs.readFileSync(path.join(ARREL, 'public', 'llits.js'), 'utf8');
    const cru = llits.match(/const SIMBOLS = \{([^}]*)\}/);
    assert.ok(cru, 'no s’ha trobat la taula de símbols de llits.js');
    const delMapa = Object.fromEntries(
      cru[1].split(',').map((p) => p.split(':').map((x) => x.trim().replace(/['"]/g, ''))).filter((p) => p[0]),
    );
    assert.deepEqual(mj.intern.FORMES, delMapa);
  });

  test('els tres codis porten nom escrit, no només color', () => {
    for (const k of Object.keys(mj.intern.FORMES)) {
      assert.ok(mj.intern.COLORS[k].nom, `${k} no té nom`);
      assert.ok(mj.intern.COLORS[k].diu, `${k} no diu què vol dir`);
    }
  });
});

describe('res que demani el ratolí', () => {
  test('cada minijoc diu quina tecla es prem', () => {
    const pistes = [...FONT.matchAll(/pistes: '([^']*)'/g)].map((m) => m[1]);
    assert.ok(pistes.length >= 7, `només s’han trobat ${pistes.length} peus de tecles`);
    for (const p of pistes) {
      assert.match(p, /<kbd>/, `aquest peu no ensenya cap tecla: «${p}»`);
    }
  });

  test('el punter es deixa anar en obrir i no es torna a demanar', () => {
    // Amb el punter capturat el navegador congela el ratolí i cap botó rep
    // clics: si algun dia algú torna a demanar-lo aquí, els vuit es queden
    // injugables alhora.
    assert.match(FONT, /exitPointerLock/);
    assert.ok(!/requestPointerLock\(/.test(FONT), 'el punter el torna a agafar el joc, no els minijocs');
  });

  test('ESC deixa l’acció a mitges i no escriu res', () => {
    // El traïdor ha de poder abandonar en sentir una porta.
    assert.match(FONT, /cancellat: false/);
  });
});

describe('els minijocs nous (catàleg)', () => {
  test('n\'hi ha almenys 14 i almenys 5 són cooperatius amb dos rols', () => {
    assert.ok(mj.CATALEG.length >= 14, `només ${mj.CATALEG.length}`);
    const coop = mj.CATALEG.filter((m) => m.cooperatiu);
    assert.ok(coop.length >= 5, `només ${coop.length} cooperatius`);
    for (const m of coop) assert.ok(m.rols?.A && m.rols?.B, `${m.id}: falten rols`);
  });

  test('cada un té títol, durada humana i s\'arrenca amb minijoc(id, arrel, opcions)', () => {
    assert.equal(typeof mj.minijoc, 'function');
    for (const m of mj.CATALEG) {
      assert.ok(m.titol && m.id, m.id);
      assert.ok(m.duradaMs >= 6000 && m.duradaMs <= 40000, `${m.id}: durada ${m.duradaMs}`);
    }
    assert.equal(new Set(mj.CATALEG.map((m) => m.id)).size, mj.CATALEG.length, 'ids repetits');
  });

  test('un id desconegut no peta: torna ok:false', async () => {
    const r = await mj.minijoc('no-existeix', null, {});
    assert.equal(r.ok, false);
    assert.equal(r.motiu, 'desconegut');
  });

  test('els cooperatius tenen bot per al mode degradat', () => {
    for (const m of mj.CATALEG.filter((x) => x.cooperatiu)) assert.equal(typeof mj.intern2.NOUS[m.id].bot, 'function', m.id);
  });

  test('la mateixa llavor dóna el mateix escenari', () => {
    const a = mj.intern2.rng(42), b = mj.intern2.rng(42);
    for (let i = 0; i < 20; i++) assert.equal(a(), b());
    assert.deepEqual(mj.intern2.barreja(mj.intern2.rng(7), [1, 2, 3, 4, 5]), mj.intern2.barreja(mj.intern2.rng(7), [1, 2, 3, 4, 5]));
  });

  test('les regles de la bomba sempre donen un cable existent', () => {
    const cols = ['vermell', 'blau', 'groc', 'blanc', 'negre'];
    const r = mj.intern2.rng(3);
    for (let n = 0; n < 200; n++) {
      const cs = Array.from({ length: 4 }, () => cols[Math.floor(r() * 5)]);
      const { i } = mj.intern2.reglaBomba(cs);
      assert.ok(i >= 0 && i < 4);
    }
  });

  test('cap minijoc nou demana ratolí ni torna a capturar el punter', () => {
    const nous = FONT.slice(FONT.indexOf('NOUS MINIJOCS'));
    assert.ok(!/requestPointerLock\(/.test(nous));
    assert.ok(!/addEventListener\('(click|mousedown)'/.test(nous));
  });
});

describe('situacions de nit', () => {
  let sit;
  before(async () => { sit = await import('../public/situacions.js'); });

  test('hi ha almenys 20 i el catàleg és vàlid (només minijocs que existeixen)', () => {
    assert.ok(sit.LLISTA.length >= 20, `només ${sit.LLISTA.length}`);
    assert.deepEqual(sit.valida(mj.CATALEG.map((m) => m.id)), []);
  });

  test('cada nit té situacions disponibles', () => {
    for (let nit = 1; nit <= 4; nit++) assert.ok(sit.LLISTA.filter((x) => nit >= x.minNit && nit <= x.maxNit).length >= 6, `nit ${nit}`);
  });

  test('el sorteig és determinista, sense repeticions i respecta la nit', () => {
    const a = sit.triaSituacions({ nit: 2, seed: 99, quantes: 4 }), b = sit.triaSituacions({ nit: 2, seed: 99, quantes: 4 });
    assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id));
    assert.equal(new Set(a.map((x) => x.id)).size, 4);
    for (const x of sit.triaSituacions({ nit: 1, seed: 5, quantes: 30 })) assert.ok(x.minNit <= 1, x.id);
  });

  test('exclusions i resolució', () => {
    const s0 = sit.LLISTA[0];
    assert.ok(!sit.triaSituacions({ nit: 1, seed: 1, quantes: 50, excloses: [s0.id] }).some((x) => x.id === s0.id));
    assert.deepEqual(sit.resolSituacio(s0, { ok: true }).efectes, s0.exit);
    assert.equal(sit.resolSituacio(s0, { ok: false }).exit, false);
    assert.equal(sit.resolSituacio(s0, [{ ok: true }, { ok: false }]).exit, false);
  });

  test('es fan servir els sis cooperatius', () => {
    const usats = new Set([...sit.LLISTA, ...sit.LLISTA_EQUIP].flatMap((x) => x.minijocs.map((m) => m.id)));
    for (const m of mj.CATALEG.filter((x) => x.cooperatiu)) assert.ok(usats.has(m.id), `${m.id} no surt a cap situació`);
  });
});

describe('minijocs d\'equip per rol', () => {
  const ROLS = ['direccio', 'infermeria', 'logistica', 'comunicacio'];
  let sit;
  before(async () => { sit = await import('../public/situacions.js'); });

  test('cada rol lidera almenys dos minijocs de 2 a 4 jugadors amb bonus', () => {
    for (const rol of ROLS) {
      const m = mj.CATALEG.filter((x) => x.rolLider === rol);
      assert.ok(m.length >= 2, `${rol}: només ${m.length}`);
      for (const x of m) {
        assert.ok(x.cooperatiu && x.jugadors.min >= 2 && x.jugadors.max <= 4 && x.jugadors.max >= 2, x.id);
        assert.ok(x.bonus && ['passes', 'errors'].includes(x.bonus.tipus) && x.bonus.text, `${x.id}: bonus`);
        for (const seient of 'ABCD'.slice(0, x.jugadors.max)) assert.ok(x.rols[seient], `${x.id}: falta el rol ${seient}`);
      }
    }
  });

  test('cada minijoc d\'equip té bot per a qualsevol seient i no depèn del ratolí', () => {
    for (const x of mj.CATALEG.filter((y) => y.rolLider)) assert.equal(typeof mj.intern2.NOUS[x.id].bot, 'function', x.id);
  });

  test('cada rol té almenys dues situacions d\'equip i valida() les accepta', () => {
    assert.deepEqual(sit.valida(mj.CATALEG.map((m) => m.id)), []);
    for (const rol of ROLS) assert.ok(sit.LLISTA_EQUIP.filter((x) => x.rolLider === rol).length >= 2, rol);
  });

  test('sense `rols` el sorteig és el de sempre (cap d\'equip); amb `rols` hi poden entrar', () => {
    for (let seed = 1; seed < 40; seed++) {
      assert.ok(sit.triaSituacions({ nit: 3, seed, quantes: 5 }).every((x) => x.qui !== 'equip'));
    }
    let n = 0;
    for (let seed = 1; seed < 40; seed++) n += sit.triaSituacions({ nit: 3, seed, quantes: 3, rols: ROLS }).filter((x) => x.qui === 'equip').length;
    assert.ok(n > 10, `només ${n} d'equip en 39 nits`);
  });

  test('els rols presents pesen: amb tots els rols n\'hi surten més que sense el seu líder', () => {
    const compta = (rols) => { let k = 0; for (let seed = 1; seed < 300; seed++) k += sit.triaSituacions({ nit: 2, seed, quantes: 2, rols }).filter((x) => x.rolLider === 'infermeria').length; return k; };
    assert.ok(compta(['infermeria']) > compta(['direccio']), 'el líder present ha de pesar més');
  });

  test('el sorteig amb rols és determinista i no repeteix', () => {
    const a = sit.triaSituacions({ nit: 4, seed: 11, quantes: 4, rols: ROLS }).map((x) => x.id);
    assert.deepEqual(a, sit.triaSituacions({ nit: 4, seed: 11, quantes: 4, rols: ROLS }).map((x) => x.id));
    assert.equal(new Set(a).size, 4);
  });

  test('situacio(id) troba també les d\'equip (el servidor les resol igual)', () => {
    for (const x of sit.LLISTA_EQUIP) assert.equal(sit.situacio(x.id), x);
  });
});
