/* Efectes de so 3D — lògica pura (sense àudio): taula completa, atenuació, oclusió,
   reverb, prioritats, límit de veus, adaptador de la vista. Les mesures amb àudio
   real (Chromium) són a tests/sfx.prova.js. */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const carrega = () => import('../public/sfx.js');

/* ------------------------------------------------------------ context fals */

class Param {
  constructor() { this.value = 0; }
  setValueAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; return this; }
  setTargetAtTime(v) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
const node = () => new Proxy({ connect() {}, disconnect() {}, start() {}, stop() {}, buffer: null }, {
  get(t, k) { if (k in t) return t[k]; if (typeof k === 'symbol') return undefined; return (t[k] = new Param()); },
  set(t, k, v) { t[k] = v; return true; },
});
function ctxFals() {
  const c = {
    currentTime: 1, sampleRate: 48000, state: 'running', destination: node(),
    listener: node(),
    createBuffer: (ch, n) => ({ sampleRate: 48000, getChannelData: () => new Float32Array(Math.min(n, 4)) }),
  };
  for (const m of ['createGain', 'createBiquadFilter', 'createOscillator', 'createBufferSource', 'createPanner', 'createDynamicsCompressor', 'createConvolver', 'createAnalyser', 'createChannelSplitter']) c[m] = () => node();
  return c;
}
async function motor() {
  const m = await carrega();
  const s = new m.Sfx();
  s.munta(ctxFals(), { senseReverb: true });
  s.escolta(0, 0, 0);
  return { m, s };
}

/* ----------------------------------------------------------- taula completa */

test('la taula d\'esdeveniments cobreix TOTA la llista de requisits, sense forats', async () => {
  const m = await carrega();
  for (const id of m.REQUERITS) {
    const e = m.EVENTS[id];
    assert.ok(e, `falta l'esdeveniment ${id}`);
    assert.equal(typeof e.build, 'function', id);
    assert.ok(e.prio >= 1 && e.prio <= 10, `${id}: prioritat fora de rang`);
    assert.ok(e.cat && e.desc, `${id}: sense categoria o descripció`);
    assert.ok(e.vol > 0, id);
  }
});

test('passos: 3 superfícies (vinil, baldosa, metall) × 3 maneres (camina, corre, agaxat)', async () => {
  const m = await carrega();
  assert.deepEqual([...m.SUPERFICIES].sort(), ['baldosa', 'metall', 'vinil']);
  assert.deepEqual([...m.MODES_PAS].sort(), ['agaxat', 'camina', 'corre']);
  for (const s of m.SUPERFICIES) for (const md of m.MODES_PAS) assert.ok(m.EVENTS[`pas.${s}.${md}`], `${s}.${md}`);
});

test('els 10 objectes del catàleg del servidor tenen so d\'agafar i d\'usar', async () => {
  const m = await carrega();
  const { CATALEG } = require('../server/objectes.js');
  assert.ok(Array.isArray(CATALEG) && CATALEG.length === 10, 'el catàleg ha de tenir 10 objectes');
  const ids = CATALEG.map((o) => o.id);
  assert.deepEqual([...m.OBJECTES_IDS].sort(), [...ids].sort(), 'OBJECTES_IDS ha de ser exactament el catàleg');
  for (const id of ids) {
    assert.ok(m.EVENTS[`obj.agafa.${id}`], `agafar ${id}`);
    assert.ok(m.EVENTS[`obj.usa.${id}`], `usar ${id}`);
  }
});

test('les categories demanades hi són totes', async () => {
  const m = await carrega();
  const cats = new Set(Object.values(m.EVENTS).map((e) => e.cat));
  for (const c of ['pas', 'cos', 'porta', 'cortina', 'llit', 'monitor', 'ambient', 'arma', 'impacte', 'zombi', 'vidre', 'objecte', 'minijoc', 'accio', 'ui']) assert.ok(cats.has(c), `falta la categoria ${c}`);
});

test('cada esdeveniment es pot construir sense llençar (graf fals) i no deixa veus penjades', async () => {
  const { m, s } = await motor();
  s.oient.situat = true;
  for (const id of Object.keys(m.EVENTS)) {
    s.ctx.currentTime += 5; // salta l'antirepetició
    const v = s.sona(id, { x: 3, z: 4, nivell: 1, boss: id.includes('zombi'), superficie: 'metall' });
    assert.ok(v, `${id} no ha sonat`);
    assert.ok(Number.isFinite(v.fi), `${id}: fi no finit`);
    if (!v.llarga) assert.ok(v.fi > v.t0 && v.fi - v.t0 < 6, `${id}: durada absurda ${v.fi - v.t0}`);
    s.treu(v, 0);
  }
  assert.equal(s.vius.size, 0);
});

/* ---------------------------------------------------------- funcions pures */

test('atenuació per distància: monòtona decreixent, 1 a prop, mai negativa', async () => {
  const m = await carrega();
  let ant = Infinity;
  for (const d of [0, 0.5, 1, 1.6, 2, 4, 8, 16, 32, 64]) {
    const g = m.atenuacio(d);
    assert.ok(g > 0 && g <= 1, `g(${d})=${g}`);
    assert.ok(g <= ant + 1e-12, `no monòtona a ${d}`);
    ant = g;
  }
  assert.equal(m.atenuacio(0.2), 1);
  assert.ok(m.atenuacio(32) < m.atenuacio(8) * 0.4);
});

test('oclusió: més parets i més distància = menys aguts i menys volum', async () => {
  const m = await carrega();
  assert.ok(m.tallOclusio(5, 1) < m.tallOclusio(5, 0));
  assert.ok(m.tallOclusio(5, 2) < m.tallOclusio(5, 1));
  assert.ok(m.tallOclusio(30, 0) < m.tallOclusio(3, 0));
  assert.ok(m.tallOclusio(100, 9) >= 260, 'amb un mínim, mai silenci total');
  assert.ok(m.guanyOclusio(1) < 1 && m.guanyOclusio(2) < m.guanyOclusio(1) && m.guanyOclusio(0) === 1);
});

test('segment contra caixa i recompte de parets amb la planta real', async () => {
  const m = await carrega();
  const caixa = { x: 0, z: 0, ample: 1, fons: 10 };
  assert.ok(m.tallaCaixa(caixa, -5, 0, 5, 0));
  assert.ok(!m.tallaCaixa(caixa, -5, 20, 5, 20));
  assert.ok(!m.tallaCaixa(caixa, 2, -4, 2, 4), 'paral·lel i fora');
  const { generaParets } = await import('../public/colisions.js');
  const parets = generaParets();
  // Dins del passadís central, sense parets entre dos punts de la mateixa línia.
  assert.equal(m.comptaParets(parets, -20, 0, 20, 0), 0);
  // De la UCI (nord-oest) al magatzem (sud-est) hi ha almenys una paret.
  assert.ok(m.comptaParets(parets, -20, -26, 20, -8) >= 1);
  // Dues sales del mateix costat, per darrere de la paret mitgera (sense porta a z=-30).
  assert.ok(m.comptaParets(parets, -15, -30, 15, -30) >= 1);
});

test('reverb: classe segons volum útil i tipus; magatzem ple < entrada buida; passadís propi', async () => {
  const m = await carrega();
  const mon = await import('../public/mon.js');
  assert.equal(m.classeReverb(100), 'petita');
  assert.equal(m.classeReverb(900), 'mitjana');
  assert.equal(m.classeReverb(5000), 'gran');
  assert.equal(m.classeReverb(5000, true), 'passadis');
  const per = Object.fromEntries(mon.SALES.map((s) => [s.id, m.perfilZona(s)]));
  const ordre = { petita: 0, mitjana: 1, gran: 2 };
  assert.ok(ordre[per.magatzem.classe] < ordre[per.entrada.classe]);
  assert.equal(m.perfilZona(mon.PASSADISSOS[0]).classe, 'passadis');
  const classes = new Set(Object.values(per).map((p) => p.classe));
  assert.ok(classes.size >= 3, `només ${[...classes]} classes de reverb entre les sales`);
  // superfícies: les tres surten pel mapa
  const sups = new Set([...Object.values(per).map((p) => p.superficie), m.perfilZona(mon.PASSADISSOS[0]).superficie]);
  assert.deepEqual([...sups].sort(), ['baldosa', 'metall', 'vinil']);
});

test('l\'eco d\'un tret creix amb la sala', async () => {
  const m = await carrega();
  const mon = await import('../public/mon.js');
  const petita = m.ecoSala(m.perfilZona(mon.SALES.find((s) => s.id === 'magatzem')));
  const gran = m.ecoSala(m.perfilZona(mon.SALES.find((s) => s.id === 'entrada')));
  assert.ok(gran.retard > petita.retard && gran.nivell > petita.nivell);
  assert.ok(gran.retard <= 0.32 && petita.retard >= 0.03);
});

test('estrès: vida baixa i por pugen el batec i el nivell de respiració', async () => {
  const m = await carrega();
  const a = m.estresDe({ vida: 100 });
  const b = m.estresDe({ vida: 40 });
  const c = m.estresDe({ vida: 40, susto: 1, corrent: true });
  assert.ok(a < b && b < c && c <= 1);
  assert.ok(m.bpmDe(a) < m.bpmDe(b) && m.bpmDe(b) < m.bpmDe(c));
  assert.equal(m.nivellRespiracio(a, false), 0);
  assert.equal(m.nivellRespiracio(a, true), 1);
  assert.equal(m.nivellRespiracio(c, false), 2);
});

test('situació → emissor ambiental', async () => {
  const m = await carrega();
  assert.equal(m.emissorDeSituacio('alarma_incendi'), 'alarma');
  assert.equal(m.emissorDeSituacio('avaria_generador'), 'generador');
  assert.equal(m.emissorDeSituacio('radio_trencada'), 'radio');
  assert.equal(m.emissorDeSituacio('altra'), null);
});

/* --------------------------------------------------- veus: cua i prioritats */

test('límit de veus: mai més de 24; les importants robem les de poca prioritat', async () => {
  const { m, s } = await motor();
  assert.equal(s.config.maxVeus, 24);
  // Omple amb goteigs (prioritat baixa) a diferents llocs (clau pròpia: sense antirepetició).
  for (let i = 0; i < 40; i++) s.sona('goteig', { x: 2 + i * 0.3, z: 0, clau: `g${i}` });
  assert.ok(s.vius.size <= 24, `veus: ${s.vius.size}`);
  assert.ok(s.stats.descartades > 0 || s.stats.robades > 0);
  // Un tret ho ha de poder fer sonar encara que estigui ple.
  s.ctx.currentTime += 1;
  const tret = s.sona('arma.dispar', { clau: 'p' });
  assert.ok(tret, 'el tret no pot quedar-se sense veu');
  assert.ok(s.vius.size <= 24);
  assert.ok(s.stats.robades >= 1);
  // I una cosa de menys prioritat que tot el que hi ha no entra.
  const abans = s.stats.descartades;
  for (let i = 0; i < 30; i++) s.sona('arma.dispar', { x: 1, z: 1, clau: `t${i}` });
  s.sona('goteig', { x: 40, z: 40, clau: 'molt-lluny' });
  assert.ok(s.vius.size <= 24);
  assert.ok(s.stats.lluny >= 1 || s.stats.descartades > abans);
});

test('triaVictima: la de menys prioritat efectiva, i a igualtat la més vella; res si la nova és pitjor', async () => {
  const m = await carrega();
  const veus = [{ prioEf: 5, inici: 3 }, { prioEf: 2, inici: 2 }, { prioEf: 2, inici: 1 }, { prioEf: 9, inici: 0 }];
  assert.equal(m.triaVictima(veus, 6), veus[2]);
  assert.equal(m.triaVictima(veus, 1.5), null);
  assert.equal(m.triaVictima([{ prioEf: 1, inici: 0, protegida: true }], 9), null);
});

test('antirepetició: el mateix pas dins del seu interval no torna a sonar', async () => {
  const { s } = await motor();
  assert.ok(s.sona('pas.vinil.camina', { clau: 'a' }));
  assert.equal(s.sona('pas.vinil.camina', { clau: 'a' }), null);
  assert.ok(s.sona('pas.vinil.camina', { clau: 'b' }), 'una altra font sí que sona');
  s.ctx.currentTime += 0.2;
  assert.ok(s.sona('pas.vinil.camina', { clau: 'a' }));
});

test('lluny de l\'abast no se sent res', async () => {
  const { s } = await motor();
  assert.equal(s.sona('goteig', { x: 500, z: 0 }), null);
  assert.ok(s.sona('arma.dispar', { x: 40, z: 0 }), 'un tret s\'arriba a sentir de 40 m');
});

test('sense context en marxa o amb so.mut no es crea res', async () => {
  const m = await carrega();
  const s = new m.Sfx();
  assert.equal(s.sona('arma.dispar'), null);
  s.munta(ctxFals(), { senseReverb: true });
  s.ctx.state = 'suspended';
  assert.equal(s.sona('arma.dispar'), null);
});

test('la variació és reproduïble per llavor i no repeteix dues vegades el mateix to', async () => {
  const m = await carrega();
  const a = new m.Sfx(); const b = new m.Sfx();
  const sa = Array.from({ length: 8 }, () => a.rnd()); const sb = Array.from({ length: 8 }, () => b.rnd());
  assert.deepEqual(sa, sb);
  assert.equal(new Set(sa).size, 8);
});

/* ------------------------------------------------- adaptador de la vista */

const vista = (o = {}) => ({
  fase: 'nit', nit: 2, curats: 0,
  jo: { viu: true, vida: 100, vidaMax: 100 }, zombis: [], companys: [], ferits: [], pistoles: [], sit: {}, ...o,
});

test('alVista: entrar a la nit crea fluorescents, generador i goteres; sortir ho neteja', async () => {
  const { s } = await motor();
  s.alVista(vista());
  const tipus = [...s.emissors.values()].map((e) => e.tipus);
  assert.ok(tipus.includes('fluorescent') && tipus.includes('generador') && tipus.includes('goteig'));
  s.alVista({ fase: 'resultats' });
  assert.equal(s.emissors.size, 0);
});

test('alVista: pacient que desapareix sense cura = línia plana i s\'apaga; si s\'ha curat, no', async () => {
  const { s } = await motor();
  const f = { id: 'f1', x: 3, z: 3, fitxa: 'vermella' };
  s.alVista(vista({ ferits: [f, { id: 'f2', x: 6, z: 6 }] }));
  assert.ok(s.emissors.has('monitor-f1') && s.emissors.has('monitor-f2'));
  assert.equal(s.emissors.get('monitor-f1').critic, true);
  // f1 mor, f2 es cura
  s.alVista(vista({ ferits: [], curats: 1 }));
  assert.equal(s.emissors.get('monitor-f1').estat, 'apagat');
  s.alVista(vista({ ferits: [f], curats: 1 }));
  s.alVista(vista({ ferits: [], curats: 1 }));
  // sense curats nous → mort
  const g = { id: 'f3', x: 1, z: 1 };
  s.alVista(vista({ ferits: [g], curats: 1 }));
  s.alVista(vista({ ferits: [], curats: 1 }));
  assert.equal(s.emissors.get('monitor-f3').estat, 'mor');
  // La línia plana sona un cop (a prop) i el monitor s'esborra: ja no pita.
  s.emissors.get('monitor-f3').dist = 1;
  s.ctx.currentTime += 5; s.tick(); s.ctx.currentTime += 5; s.tick();
  assert.equal(s.emissors.has('monitor-f3'), false);
});

test('alVista: dany, mort i reaparició del jugador fan sonar els esdeveniments correctes', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  s.alVista(vista());
  s.alVista(vista({ jo: { viu: true, vida: 70, vidaMax: 100 } }));
  s.alVista(vista({ jo: { viu: false, vida: 0, vidaMax: 100 } }));
  s.alVista(vista({ jo: { viu: true, vida: 100, vidaMax: 100 } }));
  assert.ok(vistos.includes('jugador.ferit') && vistos.includes('jugador.mor') && vistos.includes('jugador.reneix'), vistos.join());
});

test('alVista: zombi ferit i mort = impacte de carn i gemec; ataca i et fereix = mossegada', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  const z = (o) => ({ id: 1, x: 4, z: 0, vida: 10, vidaMax: 10, estat: 'persegueix', boss: false, ...o });
  s.alVista(vista({ zombis: [z()] }));
  s.alVista(vista({ zombis: [z({ vida: 6 })] }));
  s.alVista(vista({ jo: { viu: true, vida: 90, vidaMax: 100 }, zombis: [z({ vida: 6, estat: 'ataca' })] }));
  s.alVista(vista({ zombis: [z({ vida: 0, estat: 'mort' })] }));
  assert.ok(vistos.includes('impacte.carn') && vistos.includes('zombi.mossegada') && vistos.includes('zombi.mor'), vistos.join());
});

test('zombi boss: més a prop, més greu i més fort', async () => {
  const { s } = await motor();
  const pitch = []; const gran = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { pitch.push(o.pitch); gran.push(o.gran); return orig(id, o); };
  for (const d of [3, 10, 25]) { s.ctx.currentTime += 5; s.zombi({ x: d, z: 0, boss: true, id: 'b' + d }); }
  assert.ok(pitch[0] < pitch[1] && pitch[1] < pitch[2], pitch.join());
  assert.ok(gran[0] > gran[1] && gran[1] > gran[2], gran.join());
  const n = []; s.sona = (id, o) => { n.push(o.pitch); return null; };
  s.zombi({ x: 3, z: 0, boss: false, id: 'n' });
  assert.ok(n[0] > 0.8 && n[0] < 1.3, 'el zombi normal fa servir el to de la seva variant');
});

test('apagada: llum.apagon només quan canvia; els fluorescents callen', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  s.alVista(vista());
  s.alVista(vista({ sit: { llumsApagats: 30 } }));
  s.alVista(vista({ sit: { llumsApagats: 25 } }));
  s.alVista(vista({ sit: { llumsApagats: 0 } }));
  assert.equal(vistos.filter((x) => x === 'llum.apagon').length, 1);
  assert.equal(vistos.filter((x) => x === 'llum.torna').length, 1);
});

test('enganxaZombis redirigeix tret, buit, agafar i gruny, i silencia els sons vells', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  const z = { so: { bufec() { throw new Error('so vell'); }, to() { throw new Error('so vell'); } }, tretAlie() {}, soDispar() {}, soBuida() {}, soAgafa() {}, soRebut() {}, grunyeix() {} };
  global.performance ||= { now: () => Date.now() };
  s.enganxaZombis(z);
  z.soDispar(); z.soBuida(); z.soAgafa(); z.soRebut();
  z.grunyeix({ x: 3, z: 3, estat: 'persegueix', id: 1 }); // silenciós: ho fa alVista
  z.tretAlie({ x: 5, z: 5, dx: 1, dz: 0, impacte: true, id: 9 });
  z.so.bufec(); z.so.to(); // no ha de llençar
  for (const id of ['arma.dispar', 'arma.buit', 'impacte.carn']) assert.ok(vistos.includes(id), `${id} ∉ ${vistos}`);
});

test('ducking: un tret abaixa el guany de la música i el deixa tornar', async () => {
  const { s } = await motor();
  const crides = [];
  const g = { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, setTargetAtTime(v, t) { crides.push([v, t]); } };
  globalThis.BandaSonora = { motor: { out: { gain: g } } };
  try {
    s.sona('arma.dispar', { clau: 'd' });
    assert.equal(s.stats.ducks, 1);
    assert.ok(crides[0][0] < 1 && crides[0][0] > 0.3, 'baixa però no la mata');
    assert.equal(crides[1][0], 1, 'torna a 1');
    assert.ok(crides[1][1] > crides[0][1]);
    s.sona('goteig', { clau: 'g' });
    assert.equal(s.stats.ducks, 1, 'un goteig no fa ducking');
  } finally { delete globalThis.BandaSonora; }
});

test('docs/sfx.md existeix i no hi ha mostres d\'àudio al repositori per aquest sistema', () => {
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'docs', 'sfx.md')));
  const fitxers = fs.readdirSync(path.join(__dirname, '..', 'public')).filter((f) => /\.(wav|mp3|ogg|flac)$/i.test(f));
  assert.deepEqual(fitxers, []);
});


/* ===================== ampliació: zombis a fons, infecció, cap acció muda ===================== */

test('zombis a fons: tots els sons demanats existeixen', async () => {
  const m = await carrega();
  for (const id of ['zombi.grunyit', 'zombi.jadeig', 'zombi.arrossega', 'pas.zombi.corre', 'zombi.ataca.1', 'zombi.ataca.2', 'zombi.ataca.3', 'zombi.mossegada', 'zombi.porta', 'zombi.aturdit', 'zombi.mor', 'zombi.aixeca', 'zombi.rugit', 'zombi.boss.rugit', 'zombi.alerta']) assert.ok(m.EVENTS[id], id);
});

test('cada zombi té veu pròpia (variants estables, repartides i dins de rang)', async () => {
  const m = await carrega();
  assert.deepEqual(m.variantZombi('z7'), m.variantZombi('z7'));
  const v = Array.from({ length: 40 }, (_, i) => m.variantZombi(`z${i}`));
  assert.ok(new Set(v.map((x) => x.pitch.toFixed(3))).size >= 38, 'tons massa repetits');
  assert.equal(new Set(v.map((x) => x.timbre)).size, 3, 'els tres timbres han de sortir');
  for (const x of v) assert.ok(x.pitch >= 0.8 && x.pitch <= 1.26 && x.formant >= 450 && x.formant <= 1000 && x.aspre >= 0.7 && x.aspre <= 2.2);
});

test('alVista dels zombis: alerta en detectar-te, atacs, aixecar-se, atordit, boss; i trets de gruny no duplicats', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  const z = (o) => ({ id: 3, x: 5, z: 0, vida: 10, vidaMax: 10, estat: 'camina', boss: false, ...o });
  s.alVista(vista({ zombis: [z()] }));
  s.alVista(vista({ zombis: [z({ estat: 'persegueix' })] }));
  s.alVista(vista({ zombis: [z({ estat: 'ataca' })] }));
  s.alVista(vista({ zombis: [z({ estat: 'persegueix', atordit: 4 })] }));
  s.alVista(vista({ zombis: [z({ estat: 'mort', vida: 0 })] }));
  s.alVista(vista({ zombis: [z({ estat: 'camina' })] }));
  s.alVista(vista({ zombis: [z({ id: 9, boss: true, estat: 'camina', x: 12 }), z({ estat: 'camina' })] }));
  for (const id of ['zombi.alerta', 'zombi.aturdit', 'zombi.mor', 'zombi.aixeca', 'zombi.boss.rugit']) assert.ok(vistos.includes(id), `${id} ∉ ${vistos}`);
  assert.ok(vistos.some((x) => /^zombi\.ataca\.[123]$/.test(x)));
});

test('zombis a través de parets: l\'oclusió els amorteix però NO els talla', async () => {
  const { s } = await motor();
  s.escolta(-20, 0, 0);
  const v = s.sona('zombi.rugit', { x: -20, z: -9, boss: false, clau: 'tw' });
  assert.ok(v, 'un rugit darrere d\'una paret s\'ha de sentir');
  assert.ok(v.parets >= 1);
  assert.ok(v.espacial);
});

test('el boss empenta la resta cap a baix: rugit del zero amb prioritat més alta que la de qualsevol altre', async () => {
  const m = await carrega();
  const maxAltres = Math.max(...Object.values(m.EVENTS).filter((e) => e.id !== 'zombi.boss.rugit' && e.id !== 'jugador.mor' && e.id !== 'arma.dispar').map((e) => e.prio));
  assert.ok(m.EVENTS['zombi.boss.rugit'].prio >= maxAltres);
  assert.ok(m.EVENTS['zombi.boss.rugit'].duck);
});

test('infecció: nivell per sala, intensitats per distància i reverb per nivell', async () => {
  const m = await carrega();
  const mon = await import('../public/mon.js');
  const mag = mon.SALES.find((x) => x.id === 'magatzem');
  const dins = [(mag.x[0] + mag.x[1]) / 2, (mag.z[0] + mag.z[1]) / 2];
  const inf = [{ sala: 'magatzem', nivell: 2 }];
  assert.equal(m.nivellSala(inf, 'magatzem'), 2);
  assert.equal(m.nivellSala(inf, 'uci'), 0);
  assert.equal(m.nivellSala([{ sala: 'x', nivell: 9 }], 'x'), 3, 'acotat a 3');
  const a = m.intensitatsInfeccio(inf, ...dins);
  assert.deepEqual([a[1], a[2], a[3], a.nivell], [1, 1, 0, 2]);
  // Al passadís veí s'hi sent el filtre, més fluix com més lluny, i mai tant com dins.
  let ant = 1;
  for (const dz of [0.5, 3, 8, 14, 20]) {
    const o = m.intensitatsInfeccio(inf, dins[0], mag.z[1] + dz);
    assert.ok(o[1] <= ant && o[1] <= 0.6, `dz ${dz}`); ant = o[1];
    assert.equal(o.nivell, 0);
  }
  assert.equal(m.intensitatsInfeccio(inf, dins[0], mag.z[1] + 20)[1], 0);
  assert.equal(m.classeInfectada(3, 'gran'), 'inf3');
  assert.equal(m.classeInfectada(2, 'petita'), 'inf2');
  assert.equal(m.classeInfectada(1, 'gran'), 'gran');
  assert.equal(m.classeInfectada(0, 'mitjana'), 'mitjana');
});

test('infecció: capes d\'ambient, entrada/sortida, stinger en pujar de nivell i res si és lluny', async () => {
  const { m, s } = await motor();
  const mon = await import('../public/mon.js');
  const mag = mon.SALES.find((x) => x.id === 'magatzem');
  const uci = mon.SALES.find((x) => x.id === 'uci');
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push([id, o]); return orig(id, o); };
  // Dins del magatzem, que s'infecta a nivell 1.
  s.escolta((mag.x[0] + mag.x[1]) / 2, (mag.z[0] + mag.z[1]) / 2, 0);
  s.alVista(vista({ infeccio: [] }));
  s.alVista(vista({ infeccio: [{ sala: 'magatzem', nivell: 1 }] }));
  assert.ok(vistos.some(([id]) => id === 'inf.puja'), 'stinger en pujar de nivell a prop');
  for (let i = 0; i < 40; i++) { s.ctx.currentTime += 0.1; s.tick(); }
  assert.ok(vistos.some(([id]) => id === 'inf.entra'), 'transició en entrar');
  assert.ok(vistos.some(([id]) => id === 'inf.ambient.1'), 'capa 1');
  assert.ok(!vistos.some(([id]) => id === 'inf.ambient.3'), 'encara no hi ha el cau');
  assert.equal(s.nivellOient, 1);
  // Puja a 3: apareixen les capes 2 i 3 i els sons discrets del niu.
  s.alVista(vista({ infeccio: [{ sala: 'magatzem', nivell: 3 }] }));
  for (let i = 0; i < 120; i++) { s.ctx.currentTime += 0.1; s.tick(); }
  const ids = new Set(vistos.map(([id]) => id));
  for (const id of ['inf.ambient.2', 'inf.ambient.3', 'inf.batec', 'inf.clic', 'inf.respira', 'inf.goteig']) assert.ok(ids.has(id), `${id} ∉ ${[...ids]}`);
  assert.ok(s.facInf < 0.6, 'el zumbit amaga els fluorescents');
  // Surt cap a la UCI (lluny, passadís ni sala infectada): sortida i la capa s'esvaeix.
  s.escolta((uci.x[0] + uci.x[1]) / 2, (uci.z[0] + uci.z[1]) / 2, 0);
  for (let i = 0; i < 120; i++) { s.ctx.currentTime += 0.1; s.tick(); }
  assert.ok(vistos.some(([id]) => id === 'inf.surt'));
  assert.equal(s.nivellOient, 0);
  assert.ok(s.infCapes[3].int < 0.01);
  // Una sala molt llunyana que puja de nivell no fa stinger.
  const n0 = vistos.filter(([id]) => id === 'inf.puja').length;
  s.escolta(-33, 33, 0);
  s.alVista(vista({ infeccio: [{ sala: 'magatzem', nivell: 3 }, { sala: 'quirofan', nivell: 1 }] }));
  assert.equal(vistos.filter(([id]) => id === 'inf.puja').length, n0, 'quiròfan és massa lluny de (-33,33)');
});

test('infecció: l\'stinger és més fort com més a prop; els nivells de reverb existeixen', async () => {
  const { s } = await motor();
  const gran = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { if (id === 'inf.puja') gran.push(o.gran); return orig(id, o); };
  s.escolta(20, 20, 0); s.infeccio([{ sala: 'magatzem', nivell: 0 }], true); s.infeccio([{ sala: 'magatzem', nivell: 1 }]);
  s.ctx.currentTime += 5;
  s.escolta(18, -8, 0); s.infeccio([{ sala: 'magatzem', nivell: 1 }], true); s.infeccio([{ sala: 'magatzem', nivell: 2 }]);
  assert.equal(gran.length, 2);
  assert.ok(gran[1] > gran[0]);
});

test('NINGUNA ACCIÓ MUDA: cada ruta del client, camp de vista() i camp de jo té so o un motiu explícit', async () => {
  const m = await carrega();
  const nit = require('../server/nit.js');
  // 1. Tots els ids de les taules existeixen a la taula d'esdeveniments.
  for (const [nomT, T] of Object.entries({ RUTES: m.TAULA_RUTES, VISTA: m.TAULA_VISTA, JO: m.TAULA_JO, CLIENT: m.TAULA_CLIENT })) {
    for (const [k, e] of Object.entries(T)) {
      if (e.mut) { assert.ok(typeof e.mut === 'string' && e.mut.length > 8, `${nomT}.${k}: motiu del silenci massa pobre`); continue; }
      const ids = m.idsDeTaula(e);
      assert.ok(ids.length, `${nomT}.${k} buit`);
      for (const id of ids) assert.ok(m.EVENTS[id], `${nomT}.${k} → ${id} no existeix`);
    }
  }
  // 2. Les claus REALS de vista(): o són DADA (llista explícita o nom de dada) o són ESDEVENIMENT amb so.
  const claus = new Set(); const clausJo = new Set();
  const p = nit.creaPartida({ llavor: 3 });
  const recull = (rol) => { for (const f of ['vestidor', 'cinematica', 'nit', 'resultats', 'final']) { p.fase = f; const w = nit.vista(p, rol, Date.now()); Object.keys(w).forEach((k) => claus.add(k)); Object.keys(w.jo || {}).forEach((k) => clausJo.add(k)); } };
  nit.comencaPartida(p, 1e12); nit.segueix(p, 1e12);
  for (const rol of nit.ROLS) recull(rol);
  const sensePista = [...claus].filter((k) => !(k in m.TAULA_VISTA) && !m.esDada(k, m.DADES_VISTA));
  assert.deepEqual(sensePista, [], `camps de vista() que ni tenen so ni són dada: ${sensePista}. Afegeix-los a TAULA_VISTA (amb so) o a DADES_VISTA.`);
  const sensePistaJo = [...clausJo].filter((k) => !(k in m.TAULA_JO) && !m.esDada(k, m.DADES_JO));
  assert.deepEqual(sensePistaJo, [], `camps de jo que ni tenen so ni són dada: ${sensePistaJo}`);
  // Un camp no pot ser alhora esdeveniment i dada (llista explícita).
  for (const k of m.DADES_VISTA) assert.ok(!(k in m.TAULA_VISTA), `${k} és a les dues llistes`);
  for (const k of m.DADES_JO) assert.ok(!(k in m.TAULA_JO), `jo.${k} és a les dues llistes`);
  // 3. Totes les rutes que el client crida.
  const dir = path.join(__dirname, '..', 'public');
  const rutes = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const r of t.matchAll(/(?:enviaAccio|\.post)\(\s*['"`](\/[a-z][a-z0-9\-/]*)['"`]/g)) rutes.add(r[1]);
  }
  assert.ok(rutes.size >= 8, `s'han trobat molt poques rutes: ${[...rutes]}`);
  for (const r of rutes) assert.ok(r in m.TAULA_RUTES, `ruta del client sense so ni motiu: ${r}`);
  // 4. El silenci és l'excepció, no la norma.
  const mutes = [m.TAULA_RUTES, m.TAULA_CLIENT].flatMap((T) => Object.values(T)).filter((e) => e.mut).length;
  const total = [m.TAULA_RUTES, m.TAULA_CLIENT].flatMap((T) => Object.keys(T)).length;
  assert.ok(mutes / total < 0.3, `massa entrades mudes (${mutes}/${total})`);
});

test('objectes del catàleg: agafar, usar i deixar', async () => {
  const m = await carrega();
  const ids = m.idsDeTaula(m.TAULA_RUTES['/deixa-objecte']);
  assert.ok(ids.includes('obj.deixa'));
  assert.equal(m.idsDeTaula('obj.agafa.*').length, 10);
});

test('alVista: fases, comptador de temps, habilitat, minijocs, xat, pistoles i companys fan sonar el que toca', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  s.alVista(vista());
  s.alVista({ fase: 'cinematica' });
  s.alVista(vista({ restants: 32, jo: { viu: true, vida: 100, vidaMax: 100, habilitat: { llesta: false }, minijocMsgs: [], minijocConvit: null }, xat: [], companys: [{ rol: 'logistica', x: 3, z: 3, viu: true }] }));
  s.alVista(vista({ restants: 29, jo: { viu: true, vida: 100, vidaMax: 100, habilitat: { llesta: true }, minijocMsgs: [{ seq: 1 }], minijocConvit: { instancia: 'i1' } }, xat: [{}], pistoles: [{ id: 1, x: 2, z: 2, municio: 4 }], companys: [{ rol: 'logistica', x: 3, z: 3, viu: false }] }));
  s.alVista(vista({ restants: 4, jo: { viu: true, vida: 100, vidaMax: 100 }, companys: [{ rol: 'logistica', x: 3, z: 3, viu: true }] }));
  s.alVista({ fase: 'resultats' });
  s.alVista({ fase: 'final', final: { guanya: true } });
  for (const id of ['fase.cinematica', 'fase.nit.inici', 'nit.avis', 'hab.llesta', 'minijoc.msg', 'minijoc.convit', 'xat.rep', 'arma.cau', 'company.mor', 'company.reneix', 'fase.resultats', 'fase.final.victoria']) assert.ok(vistos.includes(id), `${id} ∉ ${vistos}`);
});


test('infecció per esdeveniments del servidor (infeccioEv): cada tipus sona i només un cop', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push([id, o]); return orig(id, o); };
  s.escolta(18, -8, 0);
  const sales = (n) => [{ sala: 'magatzem', nivell: n, grau: n, progres: 0 }];
  s.alVista(vista({ infeccio: sales(0), infeccioEv: [{ id: 1, tipus: 'inici' }] }));
  const evs = [
    { id: 2, tipus: 'nivell', sala: 'magatzem', de: 0, nivell: 1 }, { id: 3, tipus: 'nido', sala: 'magatzem', nivell: 3 },
    { id: 4, tipus: 'nido.mort', sala: 'magatzem', nivell: 2 }, { id: 5, tipus: 'baixa', sala: 'magatzem', nivell: 1 },
    { id: 6, tipus: 'ferit', sala: 'magatzem', ferit: 'f', nivell: 1 }, { id: 7, tipus: 'brot', sala: 'magatzem', x: 20, z: -9 },
    { id: 8, tipus: 'sella', sala: 'magatzem', paret: 'sud' }, { id: 9, tipus: 'desinfecta', sala: 'magatzem', nivell: 0 },
  ];
  const v1 = vista({ infeccio: sales(1), infeccioEv: [{ id: 1, tipus: 'inici' }, ...evs], infeccioPortes: [{ sala: 'magatzem', paret: 'sud', x: 18, z: -2.6, restants: 30 }] });
  s.alVista(v1);
  s.ctx.currentTime += 5;
  s.alVista(v1); // la mateixa vista un altre cop: no ha de repetir
  const ids = vistos.map(([id]) => id);
  for (const id of ['inf.puja', 'inf.nido', 'inf.nido.mort', 'inf.baixa', 'inf.ferit', 'inf.brot', 'inf.sella', 'inf.neteja']) assert.equal(ids.filter((x) => x === id).length, 1, `${id} × ${ids.filter((x) => x === id).length}`);
  const brot = vistos.find(([id]) => id === 'inf.brot')[1];
  assert.deepEqual([brot.x, brot.z], [20, -9]);
  const sella = vistos.find(([id]) => id === 'inf.sella')[1];
  assert.deepEqual([sella.x, sella.z], [18, -2.6], 'la porta sellada sona on és');
});

test('infecció: l\'historial anterior a la nit no torna a sonar', async () => {
  const { s } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  s.alVista(vista({ infeccio: [{ sala: 'magatzem', nivell: 3 }], infeccioEv: [{ id: 5, tipus: 'nido', sala: 'magatzem' }, { id: 6, tipus: 'brot', sala: 'magatzem', x: 1, z: 1 }] }));
  assert.ok(!vistos.some((id) => /^inf\.(nido|brot|puja)$/.test(id)));
});


test('una dada nova a vista() (tempsNit...) no trenca la prova; un esdeveniment nou sense so sí', async () => {
  const m = await carrega();
  for (const k of ['tempsNit', 'segons', 'totalMorts', 'vidaMax', 'sedantEn', 'spawnId']) assert.ok(m.esDada(k, m.DADES_VISTA), k);
  for (const k of ['explosio', 'porta_oberta', 'objectes_llancats']) assert.ok(!m.esDada(k, m.DADES_VISTA), `${k} sembla un esdeveniment`);
});

test('esdeveniments nous: llançar objecte, saltar, abandonar, minijocs d\'equip, infecció', async () => {
  const m = await carrega();
  for (const id of ['obj.llança', 'jugador.salta', 'jugador.aterra', 'minijoc.abandona', 'minijoc.equip', 'minijoc.equip.sincro', 'inf.sella', 'inf.neteja', 'inf.brot']) assert.ok(m.EVENTS[id], id);
});


test('alRuta: les accions del client sonen (agafar, usar, deixar, llançar, minijocs, habilitat) i tots els objectes', async () => {
  const { s, m } = await motor();
  const vistos = [];
  const orig = s.sona.bind(s);
  s.sona = (id, o) => { vistos.push(id); return orig(id, o); };
  s.alRuta('/agafa-pistola', {}, {});
  s.alRuta('/deixa-objecte', {}, {});
  s.alRuta('/llanca-objecte', { tipus: 'clau' }, { x: 1, z: 1 });
  s.alRuta('/habilitat', {}, { atordits: 2 });
  s.alRuta('/habilitat', {}, {});
  s.alRuta('/minijoc/obre', {}, { mode: 'parella' });
  s.alRuta('/minijoc/resultat', {}, { abandonat: true });
  s.alRuta('/minijoc/resultat', { resultat: { ok: true } }, {});
  s.alRuta('/mira', {}, {}); s.alRuta('/segueix', {}, {});
  for (const o of m.OBJECTES_IDS) { s.ctx.currentTime += 3; s.alRuta('/agafa-objecte', {}, { tipus: o }); s.alRuta('/usa-objecte', { tipus: o }, {}); }
  for (const id of ['arma.agafa', 'obj.deixa', 'obj.llança', 'hab.crit', 'reanima', 'minijoc.obre', 'minijoc.equip', 'minijoc.abandona', 'minijoc.encert', 'accio.mira', 'ui.confirma', ...m.OBJECTES_IDS.flatMap((o) => [`obj.agafa.${o}`, `obj.usa.${o}`])]) assert.ok(vistos.includes(id), `${id} ∉ ${vistos}`);
});
