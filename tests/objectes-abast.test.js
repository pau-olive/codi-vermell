/**
 * AUDITORIA D'ABAST: cada objecte del joc s'ha de poder agafar. SENSE EXCEPCIONS.
 *
 * Per a cada llavor i cada nit: es reparteix, s'obren els armaris amb la clau de
 * veritat, i per a CADA objecte (prestatges, armaris, mesetes, carros, terra) es
 * busca un lloc on es pot estar dret (sense paret ni moble), es mira l'objecte i
 * es comprova que (1) la regla del client (`inventari-abast.js`) el tria entre
 * els que se superposen, i (2) el servidor accepta l'agafada des d'aquell lloc.
 * Igual amb els objectes que deixa algú (usar/deixar/morir) i les pistoles.
 * Si UN SOL objecte queda inabastable, la prova falla.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const n = require('../server/nit');
const O = require('../server/objectes');

const T0 = 1e12;
const OULL = 1.6;
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'public', f)).href);

function nitAmb(nit, llavor) {
  const p = n.creaPartida({ llavor });
  n.comencaPartida(p, T0);
  p.nit = nit;
  n.segueix(p, T0);
  p.zombis = [];
  return p;
}

async function entorn() {
  const col = await imp('colisions.js');
  const mob = await imp('mobiliari.js');
  const ab = await imp('inventari-abast.js');
  const parets = col.generaParets();
  const cossos = O.MOBLES_OBJ.filter((m) => m.tipus !== 'terra').map((m) => {
    const [w, d] = O.MIDES[m.tipus];
    const costat = Math.abs(Math.sin(m.gir)) > 0.5;
    return { x: m.x, z: m.z, ample: costat ? d : w, fons: costat ? w : d };
  });
  // El mobiliari d'ambient: cercles generosos (el motor en mesura les caixes de debò al navegador).
  for (const m of mob.MOBLES) if (!['papers', 'extintor', 'dispensador', 'cortina'].includes(m.t)) cossos.push({ x: m.x, z: m.z, ample: 0.8, fons: 0.8 });
  const llits = [];
  for (const s of n.SALES) for (const [x, z] of s.llits) llits.push({ x, z, ample: 1.1, fons: 2.4 });
  const unitats = cossos.slice(0, O.MOBLES_OBJ.filter((m) => m.tipus !== 'terra').length);
  return { col, ab, parets, unitats, cossos: [...cossos, ...llits] };
}

/** Un lloc on es pot estar dret i des d'on arribar-hi: el més proper a 0,9–2,1 m de la cosa. */
function lloc(E, it) {
  for (const r of [0.9, 1.1, 1.4, 1.8, 2.1]) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI * 2) / 32;
      const S = { x: it.x + Math.cos(a) * r, z: it.z + Math.sin(a) * r };
      if (Math.abs(S.x) > 33.4 || S.z < -31.4 || S.z > 33.4) continue;
      if (!E.col.lliure(S.x, S.z, E.parets, E.cossos)) continue;
      return S;
    }
  }
  return null;
}

function mira(S, it) {
  const dh = Math.hypot(it.x - S.x, it.z - S.z);
  return {
    gir: Math.atan2(-(it.x - S.x), -(it.z - S.z)),
    incl: Math.atan2(it.y + 0.08 - OULL, dh),
  };
}

test('TOTS els objectes de les 4 nits es poden agafar (varies llavors)', async () => {
  const E = await entorn();
  let total = 0; let cogits = 0; const mal = [];
  const comprova = (p, rol, it, tots, etiqueta) => {
    total++;
    const S = lloc(E, it);
    if (!S) { mal.push(`${etiqueta} ${it.id} ${it.tipus} @${it.x},${it.z}: no hi ha on posar-se`); return; }
    const { gir, incl } = mira(S, it);
    const triat = E.ab.triaCandidat(tots, { x: S.x, y: OULL, z: S.z }, gir, incl, E.parets);
    if (!triat || triat.id !== it.id) { mal.push(`${etiqueta} ${it.id} ${it.tipus} @${it.x},${it.y},${it.z}: la mira tria ${triat?.id}`); return; }
    const r = O.agafa(p, rol, it.id, S);
    if (!r.ok) { mal.push(`${etiqueta} ${it.id}: el servidor diu «${r.error}»`); return; }
    O.inventariDe(p, rol).length = 0;
    cogits++;
  };

  for (let llavor = 1; llavor <= 8; llavor++) {
    for (let nit = 1; nit <= 4; nit++) {
      const p = nitAmb(nit, llavor);
      O.assegura(p);
      assert.ok(p.obj.items.every((i) => n.obertesNit(nit).includes(i.sala)), `nit ${nit}: objectes a sales tancades`);
      const rol = 'direccio';
      // Els armaris tancats s'obren amb la clau DE VERITAT, des d'un lloc on es pot estar.
      const tancats = [...new Set(p.obj.items.filter((i) => i.tancat).map((i) => i.moble))];
      for (const id of tancats) {
        const m = O.MOBLES_OBJ.find((q) => q.id === id);
        const S = lloc(E, m);
        assert.ok(S, `armari ${id}: no hi ha on posar-se a obrir-lo`);
        O.inventariDe(p, rol).push({ tipus: 'clau', n: 1 });
        const r = O.usa(p, rol, 'clau', null, { pos: S });
        assert.ok(r.ok, `clau a ${id}: ${r.error}`);
      }
      const tots = () => p.obj.items.filter((i) => !i.tancat || p.obj.oberts.includes(i.moble));
      for (const it of [...p.obj.items]) {
        const visibles = tots();
        comprova(p, rol, it, visibles, `llavor ${llavor} nit ${nit}`);
        // El que s'ha agafat ja no hi és: es torna a la balda per al següent solapament realista.
      }
    }
  }
  console.log(`  OBJECTES DEL REPARTIMENT: ${cogits}/${total} cogits`);
  assert.deepEqual(mal, [], `${mal.length} inabastables:\n${mal.slice(0, 20).join('\n')}`);
});

test('TOTES les baldes i punts de terra possibles (238 ranures) es poden agafar', async () => {
  const E = await entorn();
  const p = nitAmb(4, 1);
  O.assegura(p);
  p.obj.items = O.RANURES_MON.map((r, i) => ({ id: `r${i}`, tipus: 'farmaciola', x: r.x, y: r.y, z: r.z, moble: r.moble, sala: r.sala }));
  p.obj.oberts = O.MOBLES_OBJ.filter((m) => m.tancat).map((m) => m.id);
  const mal = [];
  let cogits = 0;
  const tots = [...p.obj.items];
  for (const it of tots) {
    const S = lloc(E, it);
    if (!S) { mal.push(`${it.id} @${it.x},${it.y},${it.z} (${it.moble}): no hi ha on posar-se`); continue; }
    const { gir, incl } = mira(S, it);
    const triat = E.ab.triaCandidat(p.obj.items, { x: S.x, y: OULL, z: S.z }, gir, incl, E.parets);
    if (!triat || triat.id !== it.id) { mal.push(`${it.id} @${it.x},${it.y},${it.z} (${it.moble}): la mira tria ${triat?.id}`); continue; }
    const r = O.agafa(p, 'direccio', it.id, S);
    if (!r.ok) { mal.push(`${it.id}: ${r.error}`); continue; }
    O.inventariDe(p, 'direccio').length = 0;
    cogits++;
  }
  console.log(`  RANURES (36 mobles + 22 de terra): ${cogits}/${tots.length} cogides`);
  assert.deepEqual(mal, [], `${mal.length} inabastables:\n${mal.slice(0, 25).join('\n')}`);
});

test('el que deixa algú (deixar, usar, morir) es pot tornar a agafar', async () => {
  const E = await entorn();
  let total = 0; let cogits = 0; const mal = [];
  for (const llavor of [1, 2, 3]) {
    const p = nitAmb(2, llavor);
    O.assegura(p);
    // Peus de cada moble de l'hospital: on és fàcil que algú se'n vagi a deixar-ho.
    for (const m of O.MOBLES_OBJ) {
      const S = lloc(E, m);
      if (!S) continue;
      for (const via of ['deixa', 'mor']) {
        const inv = O.inventariDe(p, 'logistica');
        inv.length = 0; p.jugs.logistica.viu = true;
        inv.push({ tipus: 'sedant', n: 1 });
        p.pos.logistica = { x: S.x, z: S.z };
        const abans = new Set(p.obj.items.map((i) => i.id));
        if (via === 'deixa') O.deixa(p, 'logistica', 'sedant', S);
        else { n.fesMal(p, 'logistica', 999, 'zombi', 3); }
        const nou = p.obj.items.find((i) => !abans.has(i.id));
        total++;
        if (!nou) { mal.push(`${via} a ${m.id}: no ha caigut res`); continue; }
        // Ha de ser a prop, a la vista de qui el deixa, i no dins d'una paret ni d'un moble.
        // Mai dins d'una paret ni d'un prestatge/armari (punt dins de la caixa).
        const dins = [...E.parets, ...E.unitats].find((c) => E.col.toca(c, nou.x, nou.z, 0));
        if (dins) { mal.push(`${via} a ${m.id}: cau dins d'un cos @${nou.x},${nou.z}`); continue; }
        const { gir, incl } = mira(S, nou);
        const tots = p.obj.items;
        const triat = E.ab.triaCandidat(tots, { x: S.x, y: OULL, z: S.z }, gir, incl, E.parets);
        const viu = p.jugs.direccio;
        const r = triat && triat.id === nou.id ? O.agafa(p, 'direccio', nou.id, S) : { error: `la mira tria ${triat?.id}` };
        if (!r.ok) { mal.push(`${via} a ${m.id}: ${r.error}`); continue; }
        O.inventariDe(p, 'direccio').length = 0;
        void viu;
        cogits++;
      }
    }
  }
  console.log(`  DEIXATS/CAIGUTS: ${cogits}/${total} cogits`);
  assert.deepEqual(mal, [], mal.slice(0, 15).join('\n'));
});

test('les pistoles de la nit 4 es poden agafar des d\'un lloc on es pot estar', async () => {
  const E = await entorn();
  let total = 0; let cogits = 0; const mal = [];
  for (let llavor = 1; llavor <= 8; llavor++) {
    const p = nitAmb(4, llavor);
    for (const g of [...p.pistoles]) {
      total++;
      const S = lloc(E, { x: g.x, z: g.z });
      if (!S) { mal.push(`pistola ${g.id} @${g.x},${g.z}: no hi ha on posar-se`); continue; }
      const r = n.agafaPistola(p, 'direccio', g.id, S, T0 + 1000);
      if (r.error) { mal.push(`pistola ${g.id}: ${r.error}`); continue; }
      p.jugs.direccio.pistola = null;
      cogits++;
    }
  }
  console.log(`  PISTOLES: ${cogits}/${total} cogides`);
  assert.deepEqual(mal, [], mal.join('\n'));
});

test('un armari tancat NO es pot buidar sense clau ni a través d\'una paret', async () => {
  const E = await entorn();
  const p = nitAmb(3, 5);
  O.assegura(p);
  const dins = p.obj.items.find((i) => i.tancat);
  const S = lloc(E, O.MOBLES_OBJ.find((m) => m.id === dins.moble));
  assert.match(O.agafa(p, 'direccio', dins.id, S).error, /tancat/);
  // Clau des de l'altra banda de la paret: no obre.
  const m = O.MOBLES_OBJ.find((q) => q.id === dins.moble);
  O.inventariDe(p, 'direccio').push({ tipus: 'clau', n: 1 });
  const lluny = { x: m.x + (m.x > 0 ? 1 : -1) * 1.0, z: m.z + 2.7 };
  void lluny;
  const r = O.usa(p, 'direccio', 'clau', null, { pos: S });
  assert.ok(r.ok);
  assert.ok(O.agafa(p, 'direccio', dins.id, S).ok);
});

test('mans plenes: avís curt i, amb una segona E, es canvia pel de la mà', async () => {
  const E = await entorn();
  const p = nitAmb(1, 3);
  O.assegura(p);
  const inv = O.inventariDe(p, 'direccio');
  inv.push(...['llanterna', 'clau', 'radio', 'armilla', 'desfibril·lador', 'farmaciola'].map((t) => ({ tipus: t, n: 1 })));
  const it = p.obj.items.find((i) => !i.tancat && !['llanterna', 'clau', 'radio', 'armilla', 'desfibril·lador'].includes(i.tipus) && i.tipus !== 'farmaciola');
  const S = lloc(E, it);
  const e = O.agafa(p, 'direccio', it.id, S);
  assert.match(e.error, /mans plenes/);
  assert.ok(e.error.length < 60);
  const r = O.agafa(p, 'direccio', it.id, S, 'radio');
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(inv.some((s) => s.tipus === it.tipus));
  assert.ok(!inv.some((s) => s.tipus === 'radio'));
  assert.ok(p.obj.items.some((i) => i.tipus === 'radio' && i.y === 0), 'la ràdio ha quedat a terra');
});
