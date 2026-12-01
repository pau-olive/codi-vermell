/**
 * Partida de quatre nits per l'API HTTP real, amb situacions actives i els
 * minijocs resolts per script (com ho faria el client).
 *
 *   node tests/situacions-api.prova.js            # nits de 26 s: ~2 minuts
 *   CV_SEGONS_PROVA=40 node tests/situacions-api.prova.js
 *
 * Dos humans (direccio, infermeria) + dos bots. Comprova que:
 *   · `situacio` / `situacions` surten a la vista a l'hora i amb sala i posició;
 *   · obre → msg → resultat funciona en mode sol, parella i bot;
 *   · el relé porta els missatges d'un a l'altre i no deixa entrar un tercer;
 *   · els efectes (èxit / fracàs) es veuen a l'estat real;
 *   · les quatre nits arriben al final i els resultats porten `situacions`.
 */

'use strict';

const assert = require('node:assert/strict');

const SEGONS = Number(process.env.CV_SEGONS_PROVA || 26);
const { servidor } = require('../server/index.js');

let B;
let ok = 0;
const prova = (nom, cond, detall) => {
  assert.ok(cond, `${nom}${detall ? ' — ' + detall : ''}`);
  ok++;
  console.log(`\x1b[32m✓\x1b[0m ${nom}`);
};
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(ruta) {
  const r = await fetch(B + ruta, { cache: 'no-store' });
  return { estat: r.status, dades: await r.json() };
}
async function post(ruta, cos) {
  const r = await fetch(B + ruta, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cos || {}),
  });
  return { estat: r.status, dades: await r.json() };
}

async function main() {
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  B = `http://127.0.0.1:${servidor.address().port}`;

  const { dades: { codi } } = await post('/api/nit', { segons_nit: SEGONS, llavor: 20261021 });
  await post('/api/nit/uneix', { codi, rol: 'direccio', nom: 'Anna' });
  await post('/api/nit/uneix', { codi, rol: 'infermeria', nom: 'Biel' });
  await post('/api/nit/comenca', { codi, rol: 'direccio' });
  const vista = async (rol = 'direccio') => (await get(`/api/nit?codi=${codi}&rol=${rol}`)).dades;
  const ones = (rol, x, z) => post('/api/nit/onsoc', { codi, rol, x, z });

  const vist = { modes: new Set(), exits: 0, fracassos: 0, msgs: 0, minijocs: new Set(), nits: new Set(), resolucions: 0 };
  let n = 0;
  const tractades = new Set();
  const inici = Date.now();

  while (Date.now() - inici < (SEGONS * 4 + 40) * 1000) {
    let v = await vista();
    if (v.fase === 'final') break;
    if (v.fase === 'cinematica' || v.fase === 'resultats') {
      if (v.fase === 'resultats') {
        prova(`nit ${v.nit}: els resultats porten situacions`, Array.isArray(v.resultats.at(-1).situacions));
      }
      const r = await post('/api/nit/segueix', { codi, rol: 'direccio' });
      assert.equal(r.estat, 200);
      continue;
    }
    vist.nits.add(v.nit);
    const sit = v.situacio;
    if (sit && sit.estat === 'activa' && !sit.ocupada && !tractades.has(`${v.nit}${sit.id}${sit.progres}`)) {
      tractades.add(`${v.nit}${sit.id}${sit.progres}`);
      n++;
      assert.ok(typeof sit.x === 'number' && typeof sit.z === 'number' && sit.sala && sit.nom);
      // Posem els dos humans a la situació (el servidor comprova la distància).
      await ones('direccio', sit.x, sit.z);
      await ones('infermeria', sit.x + 1, sit.z);
      const o = await post('/api/nit/minijoc/obre', { codi, rol: 'direccio', situacio: sit.id });
      if (o.estat !== 200) { console.log('  (obre rebutjat:', o.dades.error, ')'); continue; }
      const op = o.dades;
      vist.modes.add(op.mode);
      vist.minijocs.add(op.minijoc);
      let quiResol = 'direccio';
      let modeFinal = op.mode;
      if (op.mode === 'parella' && n % 3 === 0) {
        // El company no arriba: el primer demana el bot.
        const b = await post('/api/nit/minijoc/bot', { codi, rol: 'direccio', instancia: op.instancia });
        prova('sense company humà, un bot cobreix el rol B', b.dades.mode === 'bot' && !!b.dades.company, JSON.stringify(b.dades));
        vist.modes.add('bot');
        modeFinal = b.dades.mode;
      } else if (op.mode === 'parella') {
        // L'altre humà veu el convit, entra i es passen missatges.
        const vb = await vista('infermeria');
        prova('el convit arriba a l\'altre jugador', vb.jo.minijocConvit?.instancia === op.instancia);
        const alt = (await post('/api/nit/minijoc/obre', { codi, rol: 'infermeria', situacio: sit.id })).dades;
        prova('el company té el mateix seed i el rol B', alt.seed === op.seed && alt.rol === 'B' && op.rol === 'A');
        const tercer = await post('/api/nit/minijoc/obre', { codi, rol: 'logistica', situacio: sit.id });
        prova('un tercer no pot entrar', tercer.estat === 409);
        const m1 = await post('/api/nit/minijoc/msg', { codi, rol: 'direccio', instancia: op.instancia, msg: { t: 'comp', n } });
        const m2 = await post('/api/nit/minijoc/msg', { codi, rol: 'infermeria', instancia: op.instancia, msg: { t: 'vent', n } });
        prova('el relé porta els missatges de l\'altre', m1.dades.ok && m2.dades.msgs.some((x) => x.msg.t === 'comp' && x.msg.n === n));
        const vv = await vista('direccio');
        prova('i els deixa a vista().jo.minijocMsgs', vv.jo.minijocMsgs.some((x) => x.msg.t === 'vent'));
        vist.msgs += 2;
        quiResol = n % 2 ? 'infermeria' : 'direccio';
      }
      await dorm(1200); // cap minijoc real dura menys
      // Cada quart minijoc falla, la resta surt bé.
      const bo = n % 4 !== 0;
      const r = await post('/api/nit/minijoc/resultat', {
        codi, rol: quiResol, instancia: op.instancia, resultat: { ok: bo, errors: bo ? 0 : 2, ms: 4000 },
      });
      assert.equal(r.estat, 200, JSON.stringify(r.dades));
      if (r.dades.final) {
        vist.resolucions++;
        if (r.dades.exit) vist.exits++; else vist.fracassos++;
        assert.ok(['resolta', 'fracas'].includes(r.dades.estat));
        const vs = await vista();
        const despres = vs.situacions.find((x) => x.id === sit.id);
        prova(`${sit.id}: la vista mostra el veredicte`, despres && despres.exit === r.dades.exit);
      }
      // L'altre humà rep el mateix veredicte si també envia.
      if (modeFinal === 'parella') {
        const altre = quiResol === 'direccio' ? 'infermeria' : 'direccio';
        const r2 = await post('/api/nit/minijoc/resultat', { codi, rol: altre, instancia: op.instancia, resultat: { ok: !bo, errors: 0, ms: 4000 } });
        prova('el segon resultat rep el mateix veredicte', r2.dades.repetit === true && r2.dades.exit === r.dades.exit || r.dades.final === false);
      }
      continue;
    }
    await dorm(300);
  }

  const f = await vista();
  prova('la partida arriba al final', f.fase === 'final', f.fase);
  prova('s\'han jugat les quatre nits', [...vist.nits].length >= 3 && f.resultats.length === 4, `${[...vist.nits]} / ${f.resultats.length}`);
  prova('hi ha hagut situacions resoltes pels humans', vist.resolucions >= 2, String(vist.resolucions));
  const totals = f.resultats.flatMap((r) => r.situacions);
  console.log(`\n  Situacions per nit: ${f.resultats.map((r) => r.situacions.length).join(' / ')}`);
  console.log(`  Resoltes per humans: ${vist.resolucions} (èxit ${vist.exits}, fracàs ${vist.fracassos}); missatges de relé: ${vist.msgs}`);
  console.log(`  Modes vistos: ${[...vist.modes].join(', ')}; minijocs: ${[...vist.minijocs].join(', ')}`);
  console.log(`  Resultats finals de les situacions: ${totals.filter((x) => x.exit).length} èxits / ${totals.filter((x) => !x.exit).length} no;`
    + ` partida: ${f.final.guanya ? 'VICTÒRIA' : 'derrota'} (${f.final.motiu})`);
  console.log(`\n  ${ok} comprovacions correctes`);
}

main().then(() => { servidor.close(); process.exit(0); }).catch((e) => {
  console.error('\x1b[31m✗\x1b[0m', e.message);
  servidor.close();
  process.exit(1);
});
