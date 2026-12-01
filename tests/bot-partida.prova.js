/**
 * Una partida sencera jugada per un bot contra el servidor de debò.
 *
 * No prova les regles (això és a `nit.test.js`) sinó la canonada completa:
 * HTTP, sales, companys de la màquina, reunions, votacions i final. És el
 * camí exacte que fa un navegador, i per això atrapa coses que les proves
 * en memòria no veuen mai: rutes mal escrites, camps que no viatgen, estats
 * que es queden encallats.
 *
 *   node tests/bot-partida.prova.js
 */

'use strict';

const B = process.env.CV_BASE || 'http://127.0.0.1:4310';

const post = (u, b) =>
  fetch(B + u, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(b),
  }).then((r) => r.json());
const get = (u) => fetch(B + u).then((r) => r.json());
const dorm = (ms) => new Promise((r) => setTimeout(r, ms));

let proves = 0;
let fallades = 0;
function cal(condicio, que) {
  proves++;
  if (condicio) {
    console.log('  ✓', que);
  } else {
    fallades++;
    console.log('  ✗', que);
  }
}

/**
 * El bot que juga: va al ferit més a prop, el mira si no l'ha mirat, i el
 * cura si pot. Es mou de debò (diu on és) perquè el servidor li deixi fer.
 */
async function jugaRonda(codi, rol, fins) {
  const limit = Date.now() + fins;
  let curats = 0;
  while (Date.now() < limit) {
    const v = await get(`/api/nit?codi=${codi}&rol=${rol}`);
    if (v.estat !== 'nit') return { curats, estat: v.estat, vista: v };
    const f = v.ferits[0];
    if (f) {
      // Caminar: es diu on s'és abans de tocar res, que el servidor no es
      // fia de la posició que arriba amb l'acció.
      await post('/api/nit/onsoc', { codi, rol, x: f.x, z: f.z, sala: f.sala });
      if (!f.mirat) await post('/api/nit/mira', { codi, rol, ferit: f.id });
      const r = await post('/api/nit/cura', { codi, rol, ferit: f.id });
      if (r.ok) curats++;
    }
    await dorm(300);
  }
  const v = await get(`/api/nit?codi=${codi}&rol=${rol}`);
  return { curats, estat: v.estat, vista: v };
}

(async () => {
  console.log('\n  UNA PARTIDA SENCERA, JUGADA PER UN BOT');
  console.log('  ' + '─'.repeat(58));

  const { codi } = await post('/api/nit', { segons_ronda: 12, rondes: 3 });
  cal(/^[A-Z]{4}$/.test(codi || ''), `s'obre una sala (${codi})`);

  const p = { rondes: 3 };
  const u = await post('/api/nit/uneix', { codi, rol: 'logistica', nom: 'Bot' });
  cal(u.qui?.logistica?.persona === true, 'hi entro i consto com a persona');
  cal(
    ['direccio', 'infermeria', 'comunicacio'].every((r) => u.qui[r].persona === false),
    'els altres tres els cobreix la màquina',
  );
  cal(typeof u.la_lio_jo === 'boolean', 'se’m diu si la lio jo (i a ningú més)');

  await post('/api/nit/comenca', { codi });
  const v0 = await get(`/api/nit?codi=${codi}&rol=logistica`);
  cal(v0.estat === 'nit', 'la nit comença');
  cal(v0.ferits.length > 0, `hi ha ferits als llits (${v0.ferits.length})`);
  cal(
    v0.ferits.every((f) => ['roig', 'groc', 'verd'].includes(f.fitxa)),
    'cada ferit té una fitxa amb un color',
  );
  cal(v0.ferits.every((f) => f.real === null), 'de cap no en sé l’estat real fins que el miri');

  // Els companys de la màquina s'han de moure sols.
  const on1 = v0.companys.map((c) => `${Math.round(c.x)},${Math.round(c.z)}`).join('|');
  await dorm(2500);
  const v1 = await get(`/api/nit?codi=${codi}&rol=logistica`);
  const on2 = v1.companys.map((c) => `${Math.round(c.x)},${Math.round(c.z)}`).join('|');
  cal(on1 !== on2, 'els companys de la màquina caminen sols');

  // Mirar un ferit.
  const f = v1.ferits[0];
  await post('/api/nit/onsoc', { codi, rol: 'logistica', x: f.x, z: f.z, sala: f.sala });
  const m = await post('/api/nit/mira', { codi, rol: 'logistica', ferit: f.id });
  cal(m.ok && ['roig', 'groc', 'verd'].includes(m.real), 'mirant un ferit en sé l’estat real');
  const v2 = await get(`/api/nit?codi=${codi}&rol=logistica`);
  cal(v2.ferits.find((x) => x.id === f.id)?.real === m.real, 'i me’n recordo');

  // No es pot fer res de lluny.
  await post('/api/nit/onsoc', { codi, rol: 'logistica', x: -30, z: 30, sala: 'ENTRADA' });
  const lluny = await post('/api/nit/cura', { codi, rol: 'logistica', ferit: f.id });
  cal(!!lluny.error, 'des de l’altra punta no es pot curar ningú');

  // Jugar les rondes fins al final.
  //
  // El compte el porta el JOC (`v.ronda`), no aquest bucle. Comptant les
  // vegades que es veu la pantalla de reunió sortien sis rondes d'una
  // partida de tres: la mateixa reunió es veu diverses voltes mentre
  // s'esperen els vots dels altres.
  //
  // EL BUCLE NO POT ANAR A VOLTES COMPTADES.
  //
  // Hi havia vint voltes i prou, i això feia MENTIR la prova: amb la màquina
  // carregada (per exemple amb mitja dotzena de navegadors de proves pintant
  // en 3D per processador) un `setTimeout` d'un segon en triga tres, les
  // voltes se'n van esperant i la partida es queda a mitges. La prova deia
  // «la partida no arriba al final» quan el joc estava perfectament: les
  // rondes duraven els seus dotze segons justos. Ara manà el RELLOTGE i qui
  // talla és el joc, dient `final`.
  let total = 0;
  const reunionsVistes = new Set();
  const marge = (p.rondes || 3) * 12 * (Number(process.env.CV_PROVA_MARGE) || 6) * 1000;
  const fins = Date.now() + marge;
  while (Date.now() < fins) {
    const r = await jugaRonda(codi, 'logistica', 14000);
    total += r.curats;
    if (r.estat === 'final') break;
    if (r.estat !== 'reunio') continue;

    const w = r.vista;
    const n = w.ronda;
    if (!reunionsVistes.has(n)) {
      reunionsVistes.add(n);
      cal(!!w.reunio, `ronda ${n}: s’obre la reunió`);
      cal(
        (w.reunio.fitxes || []).every((x) => x.qui === undefined),
        `ronda ${n}: el registre no diu mai qui va tocar la fitxa`,
      );
      // Els companys han de dir alguna cosa (triguen, parlen un per un).
      await dorm(9000);
      const amb = await get(`/api/nit?codi=${codi}&rol=logistica`);
      if (n === 1) cal((amb.xat || []).length > 0, 'els companys parlen a la reunió');
    }
    const vot = await post('/api/nit/vota', { codi, rol: 'logistica', acusat: null });
    if (!reunionsVistes.has(`v${n}`)) {
      reunionsVistes.add(`v${n}`);
      cal(!vot.error, `ronda ${n}: puc votar${vot.error ? ' — ' + vot.error : ''}`);
    }

    // S'espera que la reunió es tanqui de debò abans de tornar a jugar.
    const esperaFins = Date.now() + 60000;
    while (Date.now() < esperaFins) {
      const x = await get(`/api/nit?codi=${codi}&rol=logistica`);
      if (x.estat !== 'reunio') break;
      await dorm(700);
    }
  }

  const fi = await get(`/api/nit?codi=${codi}&rol=logistica`);
  cal(fi.estat === 'final', 'la partida arriba al final');
  cal(['equip', 'ell'].includes(fi.resultat?.guanya), `hi ha un guanyador (${fi.resultat?.guanya})`);
  cal(!!fi.resultat?.titol && !!fi.resultat?.explicacio, 'el final diu què ha passat i per què');
  cal(
    ['direccio', 'infermeria', 'logistica', 'comunicacio'].includes(fi.resultat?.qui_la_lia),
    `al final es diu qui la liava (${fi.resultat?.qui_la_lia})`,
  );
  cal(total > 0, `el bot ha curat gent (${total})`);

  // Tornar a jugar amb la mateixa gent.
  const nova = await post('/api/nit/reinicia', { codi, rol: 'logistica' });
  cal(nova.estat !== 'final' && nova.morts === 0, 'es pot tornar a jugar');

  console.log('  ' + '─'.repeat(58));
  console.log(`  ${proves - fallades}/${proves} ${fallades ? '· HI HA FALLADES' : '· tot bé'}\n`);
  process.exit(fallades ? 1 : 0);
})();
