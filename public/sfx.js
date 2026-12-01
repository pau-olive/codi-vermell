/* ==========================================================================
   CODI VERMELL — sfx: efectes de so 3D (terror d'hospital)
   --------------------------------------------------------------------------
   Tot sintetitzat amb Web Audio (soroll filtrat, oscil·ladors, envolvents):
   cap fitxer d'àudio, cap mostra, res a `public/model/CREDITS.txt`.
   Documentació: docs/sfx.md.

   Com està muntat (resum; el detall és a la doc):

     font ─► [passabaix d'oclusió + aire] ─► PannerNode (HRTF) ─► guany ─┬─► sec ─┐
                                                                         └─► reverb de la sala ─┤
                                                      compressor ◄──────────────────────────────┘
                                                          └─► so.canals.efectes ─► (mescla de so.js)

   · Penja del canal `efectes` de `so.js`: els volums d'Ajustos (general,
     efectes) i el silenci N li arriben sols, igual que a la resta d'efectes.
     La tecla M és de la música (BandaSonora) i no calla els efectes.
   · Un «esdeveniment» és una fitxa de la taula EVENTS: prioritat, categoria,
     antirepetició i la funció que sintetitza el so. `sona(id, {x,z,...})` el
     fa sonar; si hi ha més de 24 veus es roba la menys important/audible.
   · Variació: cada repetició desafina ±4 %, canvia ±1,5 dB i entra per un
     punt diferent del soroll (seqüència pseudoaleatòria reproduïble).
   · Oclusió: es compta quantes parets (col·lisions.js) creuen la línia entre
     l'oient i la font; cada paret tanca un passabaix i abaixa el volum.
   · Reverb: quatre convolucions (petita, mitjana, gran, passadís) triades per
     la sala de l'oient segons volum útil (mida × farciment de mobles).
   · Ducking: un tret o un crit abaixa uns decibels la música (el guany `out`
     del motor de BandaSonora) i la deixa tornar.
   ========================================================================== */

'use strict';

import { so } from './so.js';
import { SALES, PASSADISSOS, ALCADA, zonaDe } from './mon.js';
import { generaParets } from './colisions.js';

/* ------------------------------------------------------------------ config */

export const CFG = {
  maxVeus: 24, // veus simultànies (el límit dur)
  maxHrtf: 8, // quantes poden usar HRTF a la vegada; la resta, equalpower
  maxLlargues: 8, // brunzits/generadors vius a la vegada
  abast: 46, // més lluny que això no se sent res (m)
  ref: 1.6, // distància de referència del PannerNode (m)
  rolloff: 1.25,
  duck: { prof: 0.42, mant: 0.18, rel: 0.9 },
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const FLOOR = 0.0001;

/* ---------------------------------------------------------- funcions pures */

/** Guany d'un PannerNode amb distanceModel «inverse» (el que fem servir). */
export function atenuacio(dist, ref = CFG.ref, rolloff = CFG.rolloff) {
  const d = Math.max(ref, dist);
  return ref / (ref + rolloff * (d - ref));
}

/** Filtre d'aire + parets: freqüència de tall del passabaix segons distància i parets. */
export function tallOclusio(dist, parets) {
  const aire = 17000 / (1 + 0.09 * Math.max(0, dist));
  return clamp(aire * 0.22 ** Math.min(3, Math.max(0, parets)), 260, 17000);
}

/** Guany que s'emporta cada paret (amortiment de greus i aguts). */
export function guanyOclusio(parets) {
  return 0.6 ** Math.min(3, Math.max(0, parets));
}

/** Farciment de mobles de cada sala: un magatzem ple de prestatges ressona menys que una entrada buida. */
const FARCIMENT = { uci: 0.7, quirofan: 0.85, urgencies: 1, magatzem: 0.4, coordinacio: 0.45, infermeria: 0.8, entrada: 1 };
/** Superfície de cada zona (els passos). */
const SUPERFICIE = {
  uci: 'vinil', quirofan: 'baldosa', urgencies: 'vinil', magatzem: 'metall', coordinacio: 'vinil', infermeria: 'vinil', entrada: 'baldosa',
  h1: 'baldosa', h2: 'baldosa', h3: 'baldosa', v: 'baldosa',
};
export const SUPERFICIES = ['vinil', 'baldosa', 'metall'];
export const MODES_PAS = ['camina', 'corre', 'agaxat'];

/** Classe de reverb pel volum útil (m³) o passadís. */
export function classeReverb(volum, passadis = false) {
  if (passadis) return 'passadis';
  if (volum < 600) return 'petita';
  if (volum < 1200) return 'mitjana';
  return 'gran';
}

/** Descripció acústica d'una zona de `mon.js` (sala o passadís): classe, superfície, radi mig. */
export function perfilZona(zona) {
  if (!zona) return { id: null, classe: 'passadis', superficie: 'baldosa', radi: 6, volum: 0 };
  const ample = zona.x[1] - zona.x[0];
  const fons = zona.z[1] - zona.z[0];
  const passadis = !SALES.includes(zona);
  const volum = ample * fons * ALCADA * (FARCIMENT[zona.id] ?? 1);
  return {
    id: zona.id,
    classe: classeReverb(volum, passadis),
    superficie: SUPERFICIE[zona.id] || 'baldosa',
    radi: Math.sqrt(ample * fons) / 2,
    volum,
  };
}
export const perfilEn = (x, z) => perfilZona(zonaDe(x, z));

/** Eco d'un tret: retard i nivell de la primera repetició segons la sala. */
export function ecoSala(perfil) {
  const retard = clamp((2 * perfil.radi) / 343, 0.03, 0.32);
  const nivell = { petita: 0.18, mitjana: 0.3, gran: 0.4, passadis: 0.5, inf2: 0.34, inf3: 0.45 }[perfil.classe] ?? 0.3;
  return { retard, nivell };
}

/** El segment (a→b) contra una caixa de col·lisions {x,z,ample,fons} (slab method). */
export function tallaCaixa(c, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;
  for (const [o, d, mn, mx] of [[ax, dx, c.x - c.ample / 2, c.x + c.ample / 2], [az, dz, c.z - c.fons / 2, c.z + c.fons / 2]]) {
    if (Math.abs(d) < 1e-9) {
      if (o < mn || o > mx) return false;
    } else {
      let a = (mn - o) / d;
      let b = (mx - o) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** Quantes parets creuen la línia entre dues posicions. */
export function comptaParets(parets, ax, az, bx, bz) {
  let n = 0;
  for (const c of parets) if (tallaCaixa(c, ax, az, bx, bz)) n++;
  return n;
}

/** Cor i respiració segons vida, por i esforç (0..1 d'estrès). */
export function estresDe({ vida = 100, vidaMax = 100, susto = 0, corrent = false }) {
  return clamp((1 - vida / (vidaMax || 100)) * 0.95 + susto * 0.85 + (corrent ? 0.22 : 0), 0, 1);
}
export const bpmDe = (estres) => 62 + 98 * clamp(estres, 0, 1);
export function nivellRespiracio(estres, corrent) {
  if (estres >= 0.6) return 2;
  if (estres >= 0.3 || corrent) return 1;
  return 0;
}

/** Qui es queda sense veu quan n'hi ha massa: la de menys prioritat efectiva, i a igualtat la més vella. */
export function prioritatEfectiva(prio, audibilitat) {
  return prio + 3 * clamp(audibilitat, 0, 1);
}
export function triaVictima(veus, prioNova) {
  let pitjor = null;
  for (const v of veus) {
    if (v.protegida) continue;
    if (!pitjor || v.prioEf < pitjor.prioEf || (v.prioEf === pitjor.prioEf && v.inici < pitjor.inici)) pitjor = v;
  }
  return pitjor && pitjor.prioEf < prioNova ? pitjor : null;
}

/** De la situació del servidor (id), quin emissor ambiental demana. */
export function emissorDeSituacio(id = '') {
  const s = String(id).toLowerCase();
  if (/alarm/.test(s)) return 'alarma';
  if (/generador|avaria|electr/.test(s)) return 'generador';
  if (/radio|telefon|comunic/.test(s)) return 'radio';
  return null;
}

/* ============================================================ la veu (nota) */

/** Una veu: tots els nodes d'un so i el seu graf. La crea `Sfx.sona`. */
class Veu {
  constructor(sfx, id, def, op, t0) {
    this.sfx = sfx;
    this.ctx = sfx.ctx;
    this.id = id;
    this.def = def;
    this.op = op;
    this.t0 = t0;
    this.fi = t0;
    this.k = op.k || 1; // factor de to
    this.nodes = [];
    this.fonts = [];
    this.llarga = false;
  }

  r() {
    return this.sfx.rnd();
  }

  /** Atzar a [-1,1]. */
  rs() {
    return this.sfx.rnd() * 2 - 1;
  }

  _tanca(g, t, a, d, pic, sost) {
    const p = g.gain;
    const at = Math.min(Math.max(0.001, a), Math.max(0.002, d * 0.9));
    p.setValueAtTime(FLOOR, t);
    p.linearRampToValueAtTime(pic, t + at);
    if (d === Infinity) return;
    if (sost) p.setValueAtTime(pic, t + Math.max(at, d - 0.05));
    p.exponentialRampToValueAtTime(FLOOR, t + d);
  }

  _final(font, t, d, nodes) {
    this.nodes.push(...nodes);
    this.fonts.push(font);
    if (d === Infinity) {
      this.llarga = true;
      return;
    }
    font.stop(t + d + 0.06);
    this.fi = Math.max(this.fi, t + d + 0.06);
  }

  _filtre(spec, f0mult = 1) {
    if (!spec) return null;
    const c = this.ctx;
    const f = c.createBiquadFilter();
    f.type = spec.tipus || 'lowpass';
    f.frequency.value = spec.f * f0mult;
    f.Q.value = spec.q ?? 0.8;
    return f;
  }

  /**
   * Soroll filtrat. f0→f1 és el passabanda/passabaix que es mou durant la nota;
   * `g` el pic; `am:[hz,fons]` modulació d'amplitud (rodar, rascar).
   */
  n({ t = 0, d = 0.1, f0 = 1000, f1, q = 1, tipus = 'bandpass', a = 0.004, g = 0.4, am, sost, flt }) {
    const c = this.ctx;
    const ts = this.t0 + t;
    const src = c.createBufferSource();
    src.buffer = this.sfx.soroll();
    src.loop = true;
    src.playbackRate.value = 0.9 + this.r() * 0.2;
    const fl = c.createBiquadFilter();
    fl.type = tipus;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(Math.max(20, f0 * this.k), ts);
    if (f1 && d !== Infinity) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * this.k), ts + d);
    const env = c.createGain();
    this._tanca(env, ts, a, d, g, sost);
    src.connect(fl);
    let fin = fl;
    const extra = [fl, env];
    if (flt) {
      const f2 = this._filtre(flt);
      fin.connect(f2);
      fin = f2;
      extra.push(f2);
    }
    fin.connect(env);
    let sortida = env;
    if (am) {
      const amG = c.createGain();
      amG.gain.value = 1 - am[1] / 2;
      const lfo = c.createOscillator();
      lfo.frequency.value = am[0] * (0.92 + this.r() * 0.16);
      const lg = c.createGain();
      lg.gain.value = am[1] / 2;
      lfo.connect(lg);
      lg.connect(amG.gain);
      env.connect(amG);
      sortida = amG;
      lfo.start(ts);
      if (d !== Infinity) lfo.stop(ts + d + 0.06);
      this.fonts.push(lfo);
      extra.push(amG, lg, lfo);
    }
    sortida.connect(this.ent);
    src.start(ts, this.r() * 1.5);
    this._final(src, ts, d, extra);
  }

  /** Oscil·lador. `f0→f1` llisca; `vib:[hz,fons Hz]`; `fm:[hz,fons Hz]`; `flt` un filtre. */
  o({ t = 0, d = 0.1, f0 = 440, f1, tipus = 'sine', a = 0.004, g = 0.4, vib, fm, flt, sost, det = 0 }) {
    const c = this.ctx;
    const ts = this.t0 + t;
    const osc = c.createOscillator();
    osc.type = tipus;
    const k = this.k * (1 + det);
    osc.frequency.setValueAtTime(f0 * k, ts);
    if (f1 && d !== Infinity) osc.frequency.exponentialRampToValueAtTime(Math.max(10, f1 * k), ts + d);
    const extra = [];
    for (const [mod, hz, fons] of [['vib', vib?.[0], vib?.[1]], ['fm', fm?.[0], fm?.[1]]]) {
      if (hz == null) continue;
      const m = c.createOscillator();
      m.frequency.value = hz * (mod === 'fm' ? k : 1);
      const mg = c.createGain();
      mg.gain.value = fons * k;
      m.connect(mg);
      mg.connect(osc.frequency);
      m.start(ts);
      if (d !== Infinity) m.stop(ts + d + 0.06);
      this.fonts.push(m);
      extra.push(m, mg);
    }
    const env = c.createGain();
    this._tanca(env, ts, a, d, g, sost);
    let cap = osc;
    if (flt) {
      const f = this._filtre(flt, 1);
      osc.connect(f);
      cap = f;
      extra.push(f);
    }
    cap.connect(env);
    env.connect(this.ent);
    osc.start(ts);
    this._final(osc, ts, d, [...extra, env]);
  }
}

/* =================================================== la taula d'esdeveniments */

export const EVENTS = {};
/**
 * Registra un esdeveniment.
 * @param {string} id
 * @param {{cat:string, prio:number, rep?:number, espacial?:boolean, vol?:number, abast?:number, duck?:boolean|object, varia?:number, desc?:string}} def
 */
function E(id, def, build) {
  EVENTS[id] = { id, espacial: true, vol: 1, rep: 0, varia: 0.04, abast: 1, ...def, build };
}

/* ---- passos: superfície × manera --------------------------------------- */

const PAS = {
  camina: { f: 1, g: 0.55, d: 0.1 },
  corre: { f: 1.22, g: 0.95, d: 0.075 },
  agaxat: { f: 0.82, g: 0.2, d: 0.14 },
};

function pas(v, p, sup, mode) {
  const { f, g, d } = PAS[mode];
  const peu = p.peu ? 1.05 : 0.95;
  const suau = mode === 'agaxat';
  if (sup === 'vinil') {
    v.n({ d, f0: (suau ? 600 : 950) * f * peu, f1: 220, q: 0.7, g: g * 0.85, a: 0.004 });
    v.o({ tipus: 'triangle', f0: 110 * peu, f1: 52, d: d * 0.9, g: g * 0.4 });
    if (!suau && v.r() > 0.84) v.o({ t: 0.03, d: 0.06, f0: 2000 * f, f1: 1500, g: 0.04, vib: [38, 90] }); // grinyol de sola
  } else if (sup === 'baldosa') {
    v.n({ d: 0.035, f0: 3200 * f * peu, f1: 1700, q: 1.1, g: g * 0.7, tipus: 'bandpass', a: 0.001 }); // el taló
    v.n({ d: d * 1.2, f0: 1500 * f, f1: 280, tipus: 'lowpass', q: 0.6, g: g * 0.6, a: 0.003 });
    v.o({ tipus: 'square', f0: 1700 * peu, f1: 900, d: 0.012, g: g * 0.09, a: 0.001, flt: { f: 3500 } });
    v.o({ tipus: 'triangle', f0: 96 * peu, f1: 50, d: d, g: g * 0.3 });
  } else {
    v.n({ d: 0.06, f0: 1800 * f * peu, q: 4.5, tipus: 'bandpass', g: g * 0.55, a: 0.002 });
    v.n({ d: d, f0: 700 * f, f1: 200, tipus: 'lowpass', g: g * 0.35, a: 0.003 });
    [[430, 1], [690, 0.6], [1210, 0.35]].forEach(([fr, k]) => v.o({ f0: fr * peu * (1 + v.rs() * 0.02), d: 0.22, g: g * 0.1 * k, a: 0.002 })); // la graella ressona
    v.o({ tipus: 'triangle', f0: 82 * peu, f1: 46, d, g: g * 0.3 });
  }
}
for (const sup of SUPERFICIES) {
  for (const mode of MODES_PAS) {
    E(`pas.${sup}.${mode}`, { cat: 'pas', prio: 4, rep: 0.1, vol: 0.85, abast: 0.55, desc: `pas ${mode} sobre ${sup}` }, (v, p) => pas(v, p, sup, mode));
  }
}
E('pas.zombi', { cat: 'pas', prio: 3, rep: 0.18, vol: 0.9, abast: 0.8, desc: 'passa humida i arrossegada d\'un zombi' }, (v) => {
  v.n({ d: 0.16, f0: 520, f1: 150, tipus: 'lowpass', q: 0.9, g: 0.6, a: 0.02 });
  v.n({ t: 0.04, d: 0.12, f0: 2400, f1: 900, tipus: 'bandpass', q: 1.5, g: 0.18 });
  v.o({ tipus: 'triangle', f0: 78, f1: 40, d: 0.14, g: 0.4 });
});

/* ---- cos del jugador: respiració, batec, dolor, mort ------------------- */

E('cos.respira', { cat: 'cos', prio: 3, espacial: false, vol: 0.7, rep: 0.3, desc: 'respiració (3 nivells: calma, cansat, pànic)' }, (v, p) => {
  const nivell = p.nivell ?? 0;
  const d = [1.15, 0.72, 0.42][nivell];
  const g = [0.07, 0.17, 0.3][nivell];
  v.n({ d: d * 0.5, f0: 450, f1: 1500, q: 1.1, g, a: d * 0.28 }); // inspiració
  v.n({ t: d * 0.52, d: d * 0.48, f0: 1250, f1: 420, q: 1, g: g * 0.85, a: d * 0.1 }); // expiració
  if (nivell === 2) v.o({ t: d * 0.52, d: d * 0.4, f0: 250, f1: 190, tipus: 'sawtooth', g: 0.014, vib: [7, 7], flt: { f: 900 } }); // un gemec
});
E('cos.batec', { cat: 'cos', prio: 4, espacial: false, vol: 0.95, desc: 'batec (lub-dub)' }, (v, p) => {
  const f = p.forca ?? 0.6;
  v.o({ d: 0.13, f0: 64, f1: 36, g: 0.85 * f, a: 0.008, tipus: 'sine' });
  v.n({ d: 0.07, f0: 160, tipus: 'lowpass', g: 0.35 * f, a: 0.004 });
  v.o({ t: 0.17, d: 0.11, f0: 54, f1: 32, g: 0.6 * f, a: 0.008 });
});
E('jugador.ferit', { cat: 'cos', prio: 8, espacial: false, vol: 0.9, rep: 0.12, duck: { prof: 0.3 }, desc: 'cop rebut: xoc i queixa' }, (v) => {
  v.n({ d: 0.18, f0: 700, f1: 110, q: 0.8, tipus: 'lowpass', g: 0.7, a: 0.002 });
  v.o({ tipus: 'triangle', f0: 120, f1: 50, d: 0.2, g: 0.55 });
  v.o({ t: 0.02, d: 0.28, f0: 230 * (1 + v.rs() * 0.1), f1: 140, tipus: 'sawtooth', g: 0.17, vib: [9, 8], flt: { tipus: 'bandpass', f: 750, q: 2 } }); // «uf»
});
E('jugador.mor', { cat: 'cos', prio: 10, espacial: false, vol: 1, duck: { prof: 0.8, mant: 1.6, rel: 2.2 }, desc: 'mort del jugador: cop sord i fi del món' }, (v) => {
  v.n({ d: 0.35, f0: 900, f1: 70, q: 0.7, tipus: 'lowpass', g: 0.9, a: 0.002 });
  v.o({ d: 0.7, f0: 90, f1: 28, g: 0.9, a: 0.004 });
  v.o({ t: 0.05, d: 2.4, f0: 1100, f1: 110, tipus: 'sine', g: 0.07, a: 0.2 }); // xiulet d'orella que s'apaga
  v.n({ t: 0.2, d: 2.2, f0: 2500, f1: 200, tipus: 'lowpass', g: 0.1, a: 0.3 });
});
E('jugador.reneix', { cat: 'cos', prio: 9, espacial: false, vol: 0.95, desc: 'reaparició: gran glopada d\'aire i so que torna' }, (v) => {
  v.n({ d: 0.7, f0: 300, f1: 2400, q: 0.9, g: 0.35, a: 0.4 });
  v.o({ t: 0.2, d: 1.6, f0: 110, f1: 330, g: 0.2, a: 0.5, tipus: 'sine' });
  v.o({ t: 0.2, d: 1.6, f0: 165, f1: 495, g: 0.1, a: 0.5, tipus: 'triangle' });
  v.o({ t: 0.75, d: 0.12, f0: 64, f1: 36, g: 0.7 }); // el cor torna
  v.o({ t: 0.92, d: 0.11, f0: 54, f1: 32, g: 0.5 });
});

/* ---- portes, cortines, llits ------------------------------------------- */

E('porta.obre', { cat: 'porta', prio: 5, vol: 0.9, abast: 0.8, desc: 'porta que s\'obre' }, (v) => {
  v.n({ d: 0.02, f0: 2600, q: 6, g: 0.5, a: 0.001 }); // el pestell
  v.n({ t: 0.03, d: 0.55, f0: 300, f1: 900, tipus: 'lowpass', g: 0.25, a: 0.2 }); // l'aire de la fulla
  v.o({ t: 0.03, d: 0.6, f0: 340 + v.rs() * 40, f1: 520, tipus: 'sawtooth', g: 0.05, fm: [11, 18], flt: { f: 1000, q: 3 } }); // frontissa
});
E('porta.tanca', { cat: 'porta', prio: 5, vol: 1, abast: 0.9, desc: 'porta que es tanca' }, (v) => {
  v.n({ d: 0.4, f0: 900, f1: 250, tipus: 'lowpass', g: 0.22, a: 0.2 });
  v.o({ t: 0.32, d: 0.3, f0: 95, f1: 42, g: 0.9, a: 0.003 }); // cop
  v.n({ t: 0.32, d: 0.1, f0: 600, tipus: 'lowpass', g: 0.5, a: 0.002 });
  v.n({ t: 0.36, d: 0.02, f0: 2400, q: 6, g: 0.35, a: 0.001 }); // pestell
});
E('porta.cop', { cat: 'porta', prio: 6, vol: 1.1, abast: 1.2, duck: { prof: 0.3 }, desc: 'cop fort a una porta (zombi o empenta)' }, (v) => {
  v.o({ d: 0.4, f0: 75, f1: 32, g: 1, a: 0.002 });
  v.n({ d: 0.22, f0: 700, f1: 150, tipus: 'lowpass', g: 0.8, a: 0.002 });
  for (let i = 0; i < 4; i++) v.n({ t: 0.05 + i * 0.045 + v.r() * 0.02, d: 0.025, f0: 1500 + v.rs() * 400, q: 5, g: 0.18 / (1 + i * 0.5), a: 0.001 }); // la fulla vibra
});
E('porta.bloqueja', { cat: 'porta', prio: 5, vol: 0.9, desc: 'porta encallada: tanc metàl·lic' }, (v) => {
  v.o({ d: 0.3, f0: 120, f1: 60, g: 0.7 });
  v.n({ d: 0.05, f0: 2000, q: 7, g: 0.5, a: 0.001 });
  v.o({ t: 0.01, d: 0.35, f0: 880, g: 0.07 });
  v.o({ t: 0.01, d: 0.3, f0: 1330, g: 0.04 });
});
E('cortina.mou', { cat: 'cortina', prio: 3, vol: 0.8, abast: 0.6, desc: 'cortina d\'un box que es corre' }, (v) => {
  v.n({ d: 0.55, f0: 1800, f1: 5200, tipus: 'bandpass', q: 0.6, g: 0.22, a: 0.18, am: [18, 0.5] });
  for (let i = 0; i < 6; i++) v.o({ t: 0.04 + i * 0.07 + v.r() * 0.03, d: 0.035, f0: 3200 + v.r() * 1800, g: 0.05, a: 0.001 }); // les anelles
});
E('llit.rodes', { cat: 'llit', prio: 3, vol: 0.9, abast: 0.7, desc: 'llit amb rodes que es mou' }, (v) => {
  v.n({ d: 1.4, f0: 240, f1: 300, tipus: 'lowpass', q: 0.7, g: 0.28, a: 0.15, am: [8.5, 0.6] });
  v.o({ d: 1.3, f0: 1380, f1: 1700, g: 0.03, vib: [5, 80], a: 0.3, flt: { tipus: 'bandpass', f: 1500, q: 4 } }); // roda que grinyola
  for (let i = 0; i < 3; i++) v.o({ t: 0.25 + i * 0.4, d: 0.07, f0: 85, f1: 45, g: 0.22 }); // juntes
});
E('llit.fre', { cat: 'llit', prio: 3, vol: 0.8, desc: 'frens del llit' }, (v) => {
  v.o({ d: 0.26, f0: 2500, f1: 1800, g: 0.07, tipus: 'sawtooth', flt: { tipus: 'bandpass', f: 2200, q: 5 } });
  v.o({ t: 0.22, d: 0.08, f0: 100, f1: 60, g: 0.4 });
});

/* ---- monitors i ECG ----------------------------------------------------- */

E('monitor.pip', { cat: 'monitor', prio: 3, vol: 0.55, abast: 0.45, rep: 0.2, varia: 0.01, desc: 'pip de l\'ECG' }, (v, p) => {
  const f = p.critic ? 1250 : 1000;
  v.o({ d: 0.1, f0: f, g: 0.28, a: 0.004, sost: true });
  v.o({ d: 0.08, f0: f * 2, g: 0.04, a: 0.004 });
});
E('monitor.alarma', { cat: 'monitor', prio: 5, vol: 0.6, abast: 0.6, desc: 'alarma d\'un monitor (pacient crític)' }, (v) => {
  [0, 0.16, 0.32].forEach((t, i) => v.o({ t, d: 0.11, f0: i === 1 ? 1320 : 1760, tipus: 'square', g: 0.12, flt: { f: 3200 }, sost: true }));
});
E('monitor.plana', { cat: 'monitor', prio: 6, vol: 0.55, abast: 0.6, desc: 'línia plana: el pacient ha mort' }, (v) => {
  v.o({ d: 3.2, f0: 1000, g: 0.26, a: 0.01, sost: true });
  v.o({ d: 3.2, f0: 2000, g: 0.03, a: 0.01 });
});
E('monitor.apaga', { cat: 'monitor', prio: 4, vol: 0.6, desc: 'monitor que s\'apaga' }, (v) => {
  v.n({ d: 0.015, f0: 2200, q: 5, g: 0.4, a: 0.001 });
  v.o({ t: 0.01, d: 0.22, f0: 900, f1: 120, g: 0.1, tipus: 'sine' });
});

/* ---- llums, goteig, generador, alarma, ràdio --------------------------- */

E('llum.brunzit', { cat: 'ambient', prio: 1.5, vol: 0.5, abast: 0.35, varia: 0.01, desc: 'fluorescent que brunz (continu)' }, (v) => {
  const g = 0.05;
  v.o({ d: Infinity, f0: 100, tipus: 'sawtooth', g, a: 0.3, flt: { f: 650, q: 0.7 } });
  v.o({ d: Infinity, f0: 100.8, tipus: 'sawtooth', g: g * 0.8, a: 0.3, flt: { f: 500, q: 0.7 } });
  v.o({ d: Infinity, f0: 200, tipus: 'square', g: g * 0.25, a: 0.3, flt: { f: 900 } });
  v.n({ d: Infinity, f0: 6500, tipus: 'highpass', q: 0.5, g: 0.012, a: 0.3 });
});
E('llum.parpelleig', { cat: 'ambient', prio: 3, vol: 0.8, abast: 0.5, desc: 'fluorescent que parpelleja' }, (v) => {
  let t = 0;
  for (let i = 0; i < 3 + Math.floor(v.r() * 3); i++) {
    t += 0.03 + v.r() * 0.11;
    v.n({ t, d: 0.018, f0: 2200 + v.rs() * 500, q: 4, g: 0.4, a: 0.001 });
    v.o({ t: t + 0.01, d: 0.04 + v.r() * 0.05, f0: 100, tipus: 'sawtooth', g: 0.12, flt: { f: 900 } });
  }
});
E('llum.apagon', { cat: 'ambient', prio: 8, espacial: false, vol: 1, duck: { prof: 0.5 }, desc: 'apagada general: cop del tèrmic i càrrega que cau' }, (v) => {
  v.n({ d: 0.04, f0: 2000, q: 2, g: 0.6, a: 0.001 });
  v.o({ t: 0.03, d: 0.45, f0: 90, f1: 32, g: 0.95, a: 0.004 });
  v.o({ t: 0.04, d: 1.5, f0: 330, f1: 38, g: 0.16, tipus: 'sawtooth', flt: { f: 700 }, a: 0.01 });
  v.n({ t: 0.05, d: 0.5, f0: 800, f1: 90, tipus: 'lowpass', g: 0.3 });
});
E('llum.torna', { cat: 'ambient', prio: 6, espacial: false, vol: 0.8, desc: 'torna el corrent' }, (v) => {
  v.n({ d: 0.02, f0: 2400, q: 4, g: 0.5, a: 0.001 });
  v.o({ t: 0.04, d: 0.8, f0: 40, f1: 110, g: 0.13, tipus: 'sawtooth', flt: { f: 600 }, a: 0.2 });
  for (let i = 0; i < 3; i++) v.n({ t: 0.25 + i * 0.12, d: 0.015, f0: 2300, q: 4, g: 0.25, a: 0.001 });
});
E('goteig', { cat: 'ambient', prio: 2, vol: 0.6, abast: 0.35, desc: 'gota d\'aigua' }, (v) => {
  v.o({ d: 0.07, f0: 1900 * (0.9 + v.r() * 0.3), f1: 800, g: 0.22, a: 0.002 });
  v.n({ d: 0.018, f0: 3400, q: 3, g: 0.12, a: 0.001 });
  v.o({ t: 0.09, d: 0.05, f0: 1500, f1: 700, g: 0.05, a: 0.002 }); // rebot
});
E('generador', { cat: 'ambient', prio: 2, vol: 0.7, abast: 0.9, varia: 0.005, desc: 'generador (continu)' }, (v) => {
  v.o({ d: Infinity, f0: 47, tipus: 'sawtooth', g: 0.2, a: 0.5, flt: { f: 300, q: 0.7 } });
  v.o({ d: Infinity, f0: 94, tipus: 'square', g: 0.07, a: 0.5, flt: { f: 280 } });
  v.n({ d: Infinity, f0: 190, tipus: 'lowpass', g: 0.14, a: 0.5, am: [23, 0.4] });
});
E('generador.arrenca', { cat: 'ambient', prio: 5, vol: 1, abast: 1, desc: 'generador que arrenca (manovella i engega)' }, (v) => {
  let t = 0;
  for (let i = 0; i < 7; i++) {
    v.o({ t, d: 0.12, f0: 70, f1: 36, g: 0.6, a: 0.004 });
    v.n({ t, d: 0.08, f0: 400, tipus: 'lowpass', g: 0.25 });
    t += 0.34 - i * 0.03;
  }
  v.o({ t, d: 1.6, f0: 30, f1: 52, g: 0.4, tipus: 'sawtooth', flt: { f: 280 }, a: 0.1 });
  v.n({ t, d: 1.2, f0: 700, f1: 160, tipus: 'lowpass', g: 0.3, a: 0.05 });
});
E('alarma.puls', { cat: 'ambient', prio: 6, vol: 0.75, abast: 1.2, desc: 'sirena d\'alarma (un cicle)' }, (v) => {
  v.o({ d: 0.46, f0: 740, tipus: 'square', g: 0.12, flt: { f: 2600 }, sost: true });
  v.o({ t: 0.46, d: 0.46, f0: 980, tipus: 'square', g: 0.12, flt: { f: 2600 }, sost: true });
});
E('radio.estatica', { cat: 'ambient', prio: 2, vol: 0.6, abast: 0.4, varia: 0.01, desc: 'ràdio amb estàtica (continu)' }, (v) => {
  v.n({ d: Infinity, f0: 1900, tipus: 'bandpass', q: 0.7, g: 0.07, a: 0.2, am: [9, 0.8] });
  v.n({ d: Infinity, f0: 4500, tipus: 'highpass', g: 0.02, a: 0.2, am: [3.3, 0.9] });
});
E('radio.crida', { cat: 'ambient', prio: 4, vol: 0.7, abast: 0.6, desc: 'ràdio: trencament d\'estàtica i tons de veu' }, (v) => {
  v.n({ d: 0.4, f0: 2000, q: 0.5, g: 0.2, a: 0.01 });
  for (let i = 0; i < 4; i++) v.o({ t: 0.06 + i * 0.09, d: 0.07, f0: 380 + v.r() * 500, tipus: 'sawtooth', g: 0.06, flt: { tipus: 'bandpass', f: 1200, q: 2 } });
});

/* ---- pistola ------------------------------------------------------------ */

E('arma.dispar', { cat: 'arma', prio: 10, vol: 1.15, abast: 2.2, varia: 0.03, duck: { prof: 0.5 }, desc: 'tret: crit sec, cos i eco per sala' }, (v, p) => {
  v.n({ d: 0.05, f0: 6500, f1: 900, tipus: 'highpass', q: 0.6, g: 0.85, a: 0.0006 }); // l'esquerda
  v.n({ d: 0.2, f0: 2600, f1: 220, tipus: 'bandpass', q: 0.6, g: 0.65, a: 0.001 }); // el cos
  v.o({ d: 0.3, f0: 150, f1: 38, g: 0.95, a: 0.001 }); // el cop al pit
  v.n({ d: 0.15, f0: 400, f1: 80, tipus: 'lowpass', g: 0.5, a: 0.001 });
  const eco = p.eco || { retard: 0.1, nivell: 0.3 };
  for (let i = 1; i <= 3; i++) {
    const t = eco.retard * i * (1 + v.rs() * 0.04);
    const g = eco.nivell * 0.6 ** (i - 1);
    v.n({ t, d: 0.22 + 0.1 * i, f0: 2400 / i, f1: 200, tipus: 'bandpass', q: 0.6, g, a: 0.015 }); // l'eco s'enfosqueix a cada rebot
  }
});
E('arma.buit', { cat: 'arma', prio: 7, vol: 0.7, espacial: true, abast: 0.4, desc: 'gallet en buit' }, (v) => {
  v.n({ d: 0.012, f0: 3200, q: 6, g: 0.6, a: 0.0006 });
  v.o({ d: 0.05, f0: 1100, f1: 700, g: 0.08, tipus: 'square', flt: { f: 2500 } });
});
E('arma.cerrojo', { cat: 'arma', prio: 6, vol: 0.9, abast: 0.5, desc: 'tancament: la corredera carrega' }, (v) => {
  v.n({ d: 0.02, f0: 3000, q: 7, g: 0.55, a: 0.0006 });
  v.o({ d: 0.06, f0: 2100, g: 0.08, a: 0.001 });
  v.n({ t: 0.11, d: 0.025, f0: 1800, q: 6, g: 0.6, a: 0.0006 });
  v.o({ t: 0.11, d: 0.1, f0: 900, g: 0.07, a: 0.001 });
});
E('arma.recarrega', { cat: 'arma', prio: 7, vol: 0.9, abast: 0.5, desc: 'recàrrega: carregador fora, dins, corredera' }, (v) => {
  v.n({ d: 0.03, f0: 2200, q: 6, g: 0.45, a: 0.001 }); v.o({ d: 0.1, f0: 600, g: 0.06 });
  v.n({ t: 0.55, d: 0.05, f0: 1500, q: 5, g: 0.65, a: 0.001 }); v.o({ t: 0.55, d: 0.12, f0: 340, f1: 200, g: 0.4 });
  v.n({ t: 0.85, d: 0.025, f0: 3000, q: 7, g: 0.55, a: 0.0006 });
  v.n({ t: 0.95, d: 0.025, f0: 1800, q: 6, g: 0.6, a: 0.0006 });
});
E('arma.casquet', { cat: 'arma', prio: 3, vol: 0.7, abast: 0.35, desc: 'càpsula que cau a terra i rebota' }, (v, p) => {
  const metall = p.superficie === 'metall';
  const f = (metall ? 4200 : 5600) * (0.9 + v.r() * 0.25);
  [0, 0.11, 0.19, 0.24].forEach((t, i) => v.o({ t, d: 0.09, f0: f * (1 + i * 0.01), g: 0.2 * 0.5 ** i, a: 0.0006, flt: { tipus: 'bandpass', f, q: 9 } }));
  v.n({ d: 0.01, f0: 4500, q: 3, g: 0.2, a: 0.0005 });
});
E('arma.agafa', { cat: 'arma', prio: 5, vol: 0.8, desc: 'agafar la pistola' }, (v) => {
  v.n({ d: 0.03, f0: 1400, q: 4, g: 0.5 }); v.o({ d: 0.12, f0: 230, f1: 150, g: 0.35 });
  v.n({ t: 0.1, d: 0.025, f0: 2600, q: 6, g: 0.35, a: 0.001 });
});
E('impacte.paret', { cat: 'impacte', prio: 5, vol: 0.9, abast: 0.9, desc: 'bala contra paret: petada seca, pols i rebot' }, (v) => {
  v.n({ d: 0.05, f0: 3000, f1: 800, q: 1, g: 0.65, a: 0.0008 });
  v.o({ d: 0.1, f0: 190, f1: 80, g: 0.45 });
  v.n({ t: 0.04, d: 0.25, f0: 5000, f1: 2200, tipus: 'highpass', g: 0.08, am: [60, 1] }); // pols que cau
  if (v.r() > 0.45) v.o({ t: 0.02, d: 0.35, f0: 4600 + v.rs() * 800, f1: 2200, g: 0.05, a: 0.001 }); // rebot (piuet)
});
E('impacte.carn', { cat: 'impacte', prio: 6, vol: 1, abast: 0.9, desc: 'bala contra carn: cop humit' }, (v) => {
  v.n({ d: 0.12, f0: 800, f1: 140, tipus: 'lowpass', q: 0.7, g: 0.9, a: 0.002 });
  v.o({ d: 0.18, f0: 100, f1: 48, g: 0.85, a: 0.002 });
  v.n({ t: 0.03, d: 0.22, f0: 500, f1: 1500, q: 2.5, g: 0.2, a: 0.04 }); // el glop
});

/* ---- zombis ------------------------------------------------------------- */

/**
 * Cada zombi té la seva veu: el mateix id sempre torna la mateixa variant (to, timbre, aspror,
 * formant, ronquera). Pura i reproduïble; el boss és sempre greu.
 */
export function variantZombi(id) {
  let h = 2166136261;
  for (const ch of String(id ?? 0)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const f = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  return { pitch: 0.82 + f() * 0.42, timbre: ['sawtooth', 'square', 'triangle'][Math.floor(f() * 3)], aspre: 0.7 + f() * 1.5, formant: 450 + f() * 550, ronquera: f() };
}
export const VARIANT_BASE = { pitch: 1, timbre: 'sawtooth', aspre: 1, formant: 620, ronquera: 0.5 };

function grunyit(v, p, dur, aspre, g) {
  const vr = p.variant || VARIANT_BASE;
  const base = (p.boss ? 58 : 92) * (1 + v.rs() * 0.12);
  v.o({ d: dur, f0: base * 1.45, f1: base * 0.9, tipus: vr.timbre, g: vr.timbre === 'square' ? g * 0.6 : g, a: dur * 0.18, vib: [5.5 + v.r() * 2, base * 0.18], fm: [base * 1.38, base * aspre * vr.aspre], flt: { tipus: 'bandpass', f: p.boss ? 380 : vr.formant, q: 1.8 } });
  v.o({ d: dur, f0: base * 0.5, f1: base * 0.4, tipus: 'sine', g: g * 0.8, a: dur * 0.15 }); // el pit
  v.n({ d: dur * 0.9, f0: 520, f1: 190, tipus: 'bandpass', q: 1.5, g: g * (0.2 + 0.3 * vr.ronquera), a: dur * 0.2, am: [14, 0.5] }); // l'alè ronc
  if (p.boss) v.o({ d: dur * 1.2, f0: 34, f1: 28, g: g * 1.1, a: dur * 0.2 }); // el sotrac que es nota a l'estómac
}
E('zombi.grunyit', { cat: 'zombi', prio: 6, vol: 1, abast: 1.1, rep: 0.6, varia: 0.02, desc: 'gruny de zombi' }, (v, p) => grunyit(v, p, p.boss ? 1.3 : 0.9, 1.1, 0.34));
E('zombi.rugit', { cat: 'zombi', prio: 8, vol: 1.15, abast: 1.6, rep: 1.2, varia: 0.02, duck: { prof: 0.4 }, desc: 'rugit: ha vist algú i corre' }, (v, p) => {
  grunyit(v, p, p.boss ? 2.0 : 1.3, 2.4, 0.5);
  v.n({ d: 0.2, f0: 3200, f1: 800, tipus: 'bandpass', q: 0.8, g: 0.25 }); // l'atac de la veu
});
E('zombi.arrossega', { cat: 'zombi', prio: 3, vol: 0.9, abast: 0.8, rep: 0.5, desc: 'peus que s\'arrosseguen' }, (v) => {
  v.n({ d: 0.8, f0: 600, f1: 260, tipus: 'lowpass', q: 0.8, g: 0.4, a: 0.25, am: [6, 0.8] });
  v.n({ d: 0.7, f0: 3000, f1: 1500, tipus: 'bandpass', q: 0.9, g: 0.09, a: 0.2, am: [6, 1] });
});
E('zombi.mossegada', { cat: 'zombi', prio: 8, vol: 1.05, abast: 1.2, rep: 0.4, desc: 'mossegada: cruixit humit' }, (v) => {
  v.n({ d: 0.07, f0: 3500, f1: 1500, tipus: 'bandpass', q: 1.5, g: 0.55, a: 0.001 });
  v.o({ d: 0.2, f0: 90, f1: 48, g: 0.7 });
  v.n({ t: 0.04, d: 0.3, f0: 600, f1: 1800, tipus: 'bandpass', q: 3, g: 0.2, a: 0.07, am: [28, 0.8] }); // glop-glop
  v.o({ t: 0.05, d: 0.35, f0: 170, f1: 110, tipus: 'sawtooth', g: 0.1, vib: [12, 12], flt: { f: 500 } });
});
E('zombi.mor', { cat: 'zombi', prio: 7, vol: 1, abast: 1.1, desc: 'zombi que cau: queixa que baixa i cos a terra' }, (v, p) => {
  const b = p.boss ? 0.6 : 1;
  v.o({ d: 1.0, f0: 150 * b, f1: 40 * b, tipus: 'sawtooth', g: 0.3, vib: [6, 10], flt: { f: 500, q: 2 }, a: 0.05 });
  v.o({ t: 0.8, d: 0.35, f0: 70 * b, f1: 30 * b, g: 0.85 });
  v.n({ t: 0.8, d: 0.25, f0: 700, f1: 120, tipus: 'lowpass', g: 0.5 });
});
E('vidre.trenca', { cat: 'vidre', prio: 7, vol: 1, abast: 1.3, duck: { prof: 0.3 }, desc: 'vidre que es trenca' }, (v) => {
  v.n({ d: 0.08, f0: 5000, f1: 2500, tipus: 'highpass', q: 0.6, g: 0.8, a: 0.0006 });
  v.o({ d: 0.2, f0: 220, f1: 110, g: 0.4 });
  for (let i = 0; i < 14; i++) v.o({ t: 0.05 + i * 0.035 * (1 + v.r()), d: 0.05 + v.r() * 0.06, f0: 2200 + v.r() * 6500, g: 0.09 * (1 - i / 20), a: 0.0005, flt: { tipus: 'bandpass', f: 4500 + v.rs() * 2000, q: 7 } }); // els trossos
});

/* ---- objectes del catàleg (server/objectes.js): agafar i usar ---------- */

export const OBJECTES_IDS = ['farmaciola', 'adrenalina', 'sedant', 'llanterna', 'clau', 'municio', 'armilla', 'radio', 'desfibril·lador', 'antidot'];
const tint = (v, t, f, d = 0.09, g = 0.12) => v.o({ t, d, f0: f * (1 + v.rs() * 0.01), g, a: 0.0006, flt: { tipus: 'bandpass', f, q: 10 } }); // cop de vidre/metall
const clic = (v, t, f = 2500, g = 0.5) => v.n({ t, d: 0.02, f0: f, q: 6, g, a: 0.0006 });
const fregall = (v, t, d, g = 0.2) => v.n({ t, d, f0: 1500, f1: 4200, tipus: 'bandpass', q: 0.7, g, a: d * 0.3, am: [24, 0.7] }); // roba / velcro
const OBJ_AGAFA = {
  farmaciola: (v) => { clic(v, 0, 1800, 0.45); v.o({ t: 0.01, d: 0.12, f0: 190, f1: 120, g: 0.35 }); clic(v, 0.07, 2900, 0.3); fregall(v, 0.1, 0.12, 0.12); },
  adrenalina: (v) => { tint(v, 0, 4200); tint(v, 0.05, 5100, 0.07, 0.07); v.o({ d: 0.06, f0: 280, f1: 200, g: 0.15 }); },
  sedant: (v) => { tint(v, 0, 3400, 0.12); tint(v, 0.06, 3900, 0.08, 0.08); v.o({ d: 0.06, f0: 240, f1: 170, g: 0.15 }); },
  llanterna: (v) => { v.o({ d: 0.12, f0: 160, f1: 100, g: 0.5 }); v.n({ d: 0.05, f0: 1200, q: 3, g: 0.35 }); tint(v, 0.03, 1700, 0.15, 0.07); },
  clau: (v) => { for (let i = 0; i < 5; i++) tint(v, i * 0.045 + v.r() * 0.02, 3500 + v.r() * 2500, 0.14, 0.13); },
  municio: (v) => { v.n({ d: 0.1, f0: 600, f1: 300, tipus: 'lowpass', g: 0.4 }); for (let i = 0; i < 6; i++) tint(v, 0.02 + i * 0.03 * (1 + v.r()), 3000 + v.r() * 2000, 0.07, 0.1); },
  armilla: (v) => { v.o({ d: 0.18, f0: 90, f1: 55, g: 0.6 }); fregall(v, 0, 0.18, 0.2); },
  radio: (v) => { clic(v, 0, 1500, 0.5); v.o({ d: 0.1, f0: 260, f1: 160, g: 0.3 }); v.o({ t: 0.08, d: 0.05, f0: 1800, g: 0.08 }); },
  'desfibril·lador': (v) => { v.o({ d: 0.25, f0: 110, f1: 55, g: 0.8 }); clic(v, 0.02, 1400, 0.5); clic(v, 0.12, 2200, 0.4); v.n({ t: 0.05, d: 0.2, f0: 500, f1: 200, tipus: 'lowpass', g: 0.3 }); },
  antidot: (v) => { tint(v, 0, 3000, 0.16); tint(v, 0.07, 4600, 0.1, 0.08); v.o({ d: 0.06, f0: 250, f1: 180, g: 0.15 }); },
};
const OBJ_USA = {
  farmaciola: (v) => { clic(v, 0, 1900, 0.4); fregall(v, 0.08, 0.35, 0.25); // cinta i gases
    [523, 659, 784].forEach((f, i) => v.o({ t: 0.45 + i * 0.1, d: 0.35, f0: f, g: 0.09, a: 0.01 })); }, // cura: arpegi suau
  adrenalina: (v) => { clic(v, 0, 2200, 0.4); v.n({ t: 0.1, d: 0.02, f0: 3600, q: 8, g: 0.4 }); v.o({ t: 0.12, d: 0.08, f0: 130, f1: 70, g: 0.5 }); // tap i punxada
    v.n({ t: 0.3, d: 0.6, f0: 400, f1: 3500, tipus: 'bandpass', q: 1.2, g: 0.18, a: 0.4 }); v.o({ t: 0.3, d: 0.7, f0: 300, f1: 900, g: 0.08, a: 0.4 }); },
  sedant: (v) => { clic(v, 0, 1600, 0.35); v.n({ t: 0.08, d: 0.4, f0: 4500, f1: 3000, tipus: 'highpass', g: 0.28, a: 0.03 }); // pssst
    v.o({ t: 0.2, d: 1.0, f0: 196, f1: 147, g: 0.09, a: 0.2 }); },
  llanterna: (v) => { clic(v, 0, 1800, 0.55); v.o({ t: 0.01, d: 0.25, f0: 100, f1: 120, g: 0.07, tipus: 'sawtooth', flt: { f: 400 }, a: 0.05 }); v.o({ d: 0.05, f0: 150, g: 0.3 }); },
  clau: (v) => { for (let i = 0; i < 3; i++) tint(v, i * 0.04, 3600 + i * 700, 0.1, 0.12); // la clau a la clau
    v.o({ t: 0.3, d: 0.16, f0: 130, f1: 70, g: 0.7 }); clic(v, 0.3, 1600, 0.6); tint(v, 0.32, 2400, 0.2, 0.06); },
  municio: (v) => { v.n({ d: 0.35, f0: 700, f1: 400, tipus: 'lowpass', g: 0.35, am: [40, 0.9] }); for (let i = 0; i < 8; i++) tint(v, 0.03 + i * 0.045 * (1 + v.r() * 0.5), 3200 + v.r() * 2500, 0.07, 0.11);
    clic(v, 0.55, 1900, 0.4); clic(v, 0.62, 2600, 0.3); },
  armilla: (v) => { fregall(v, 0, 0.25, 0.3); fregall(v, 0.3, 0.2, 0.25); v.o({ t: 0.5, d: 0.2, f0: 85, f1: 50, g: 0.55 }); },
  radio: (v) => { v.o({ d: 0.08, f0: 1400, g: 0.16 }); v.o({ t: 0.1, d: 0.08, f0: 1900, g: 0.16 });
    v.n({ t: 0.2, d: 0.5, f0: 1900, q: 0.6, g: 0.18, a: 0.02 }); [0.3, 0.4, 0.52].forEach((t) => v.o({ t, d: 0.07, f0: 500 + v.r() * 400, tipus: 'sawtooth', g: 0.05, flt: { tipus: 'bandpass', f: 1100, q: 2 } })); v.n({ t: 0.75, d: 0.04, f0: 2600, q: 3, g: 0.2 }); },
  'desfibril·lador': (v) => { v.o({ d: 1.2, f0: 380, f1: 3000, g: 0.14, tipus: 'sawtooth', flt: { f: 5000 }, a: 0.1 }); // càrrega
    v.o({ t: 1.25, d: 0.12, f0: 1500, g: 0.18, sost: true }); // «apartat»
    v.o({ t: 1.45, d: 0.45, f0: 75, f1: 30, g: 1, a: 0.001 }); v.n({ t: 1.45, d: 0.25, f0: 5000, f1: 700, tipus: 'highpass', g: 0.7, a: 0.0006, am: [150, 1] }); }, // descàrrega i espurnes
  antidot: (v) => { clic(v, 0, 1700, 0.35); for (let i = 0; i < 4; i++) v.o({ t: 0.1 + i * 0.12, d: 0.1, f0: 300 * 0.85 ** i, f1: 450, g: 0.18, a: 0.004 }); // glug-glug
    v.n({ t: 0.5, d: 0.6, f0: 3500, f1: 7000, tipus: 'highpass', g: 0.08, a: 0.1, am: [45, 1] });
    [1319, 1568, 2093].forEach((f, i) => v.o({ t: 0.85 + i * 0.09, d: 0.5, f0: f, g: 0.06, a: 0.005 })); },
};
for (const id of OBJECTES_IDS) {
  E(`obj.agafa.${id}`, { cat: 'objecte', prio: 5, vol: 0.8, abast: 0.4, desc: `agafar ${id}` }, OBJ_AGAFA[id]);
  E(`obj.usa.${id}`, { cat: 'objecte', prio: 7, vol: 0.9, abast: 0.8, desc: `usar ${id}` }, OBJ_USA[id]);
}

/* ---- accions, minijocs i interfície ------------------------------------ */

E('cura.fi', { cat: 'accio', prio: 6, vol: 0.7, espacial: true, abast: 0.4, desc: 'pacient curat: tres notes càlides' }, (v) => {
  [392, 494, 587].forEach((f, i) => v.o({ t: i * 0.11, d: 0.5, f0: f, g: 0.11, a: 0.008 }));
  v.o({ t: 0.33, d: 0.6, f0: 1174, g: 0.03 });
});
E('cura.inici', { cat: 'accio', prio: 3, vol: 0.5, abast: 0.3, desc: 'començar a curar: frec de roba i monitor' }, (v) => {
  fregall(v, 0, 0.3, 0.15); v.o({ t: 0.2, d: 0.08, f0: 880, g: 0.06 });
});
E('reanima', { cat: 'accio', prio: 8, vol: 1, abast: 1, duck: { prof: 0.3 }, desc: 'reanimar un company: descàrrega i cor que torna' }, (v) => {
  v.o({ d: 0.4, f0: 75, f1: 30, g: 1, a: 0.001 });
  v.n({ d: 0.25, f0: 5000, f1: 700, tipus: 'highpass', g: 0.6, a: 0.0006, am: [150, 1] });
  v.o({ t: 0.7, d: 0.12, f0: 64, f1: 36, g: 0.7 }); v.o({ t: 0.87, d: 0.11, f0: 54, f1: 32, g: 0.5 });
  v.o({ t: 1.3, d: 0.1, f0: 1000, g: 0.18, sost: true });
});
E('minijoc.encert', { cat: 'minijoc', prio: 6, espacial: false, vol: 0.6, desc: 'encert: dues notes ascendents' }, (v) => {
  v.o({ d: 0.12, f0: 659, g: 0.14, a: 0.005 }); v.o({ t: 0.08, d: 0.3, f0: 988, g: 0.14, a: 0.005 }); v.o({ t: 0.08, d: 0.3, f0: 1976, g: 0.025 });
});
E('minijoc.fallo', { cat: 'minijoc', prio: 6, espacial: false, vol: 0.55, desc: 'fallada: brunzit greu i descendent' }, (v) => {
  v.o({ d: 0.28, f0: 190, f1: 120, tipus: 'sawtooth', g: 0.17, flt: { f: 700 }, a: 0.01 }); v.o({ d: 0.2, f0: 95, g: 0.18 });
});
E('minijoc.clic', { cat: 'minijoc', prio: 4, espacial: false, vol: 0.45, rep: 0.03, desc: 'clic mecànic del minijoc' }, (v) => {
  v.n({ d: 0.015, f0: 2800, q: 5, g: 0.5, a: 0.0005 }); v.o({ d: 0.03, f0: 700, f1: 450, g: 0.1 });
});
E('minijoc.complet', { cat: 'minijoc', prio: 6, espacial: false, vol: 0.6, desc: 'minijoc resolt' }, (v) => {
  [523, 659, 784, 1047].forEach((f, i) => v.o({ t: i * 0.08, d: 0.4, f0: f, g: 0.1, a: 0.006 }));
});
E('ui.confirma', { cat: 'ui', prio: 5, espacial: false, vol: 0.4, rep: 0.05, varia: 0.01, desc: 'confirmació subtil' }, (v) => { v.o({ d: 0.11, f0: 740, g: 0.11, a: 0.004 }); v.o({ t: 0.06, d: 0.13, f0: 988, g: 0.09, a: 0.004 }); });
E('ui.cancela', { cat: 'ui', prio: 5, espacial: false, vol: 0.4, rep: 0.05, varia: 0.01, desc: 'cancel·lació subtil' }, (v) => { v.o({ d: 0.1, f0: 520, g: 0.1, a: 0.004 }); v.o({ t: 0.06, d: 0.13, f0: 392, g: 0.09, a: 0.004 }); });
E('ui.tria', { cat: 'ui', prio: 3, espacial: false, vol: 0.35, rep: 0.04, varia: 0.01, desc: 'canvi de ranura de l\'inventari' }, (v) => { v.n({ d: 0.012, f0: 3000, q: 4, g: 0.35, a: 0.0005 }); v.o({ d: 0.04, f0: 1500, g: 0.04 }); });
E('ui.avis', { cat: 'ui', prio: 5, espacial: false, vol: 0.45, rep: 0.3, desc: 'avís suau' }, (v) => { v.o({ d: 0.18, f0: 880, g: 0.1, a: 0.01 }); v.o({ t: 0.14, d: 0.22, f0: 880, g: 0.08, a: 0.01 }); });


/* ---- zombis a fons: jadeig, córrer, atacs, porta, aturdit, aixecar-se, alerta, boss -------- */

E('zombi.jadeig', { cat: 'zombi', prio: 4, vol: 0.8, abast: 0.6, rep: 1, desc: 'jadeig ronc d\'un zombi que et persegueix' }, (v, p) => {
  const vr = p.variant || VARIANT_BASE;
  for (const t of [0, 0.36]) {
    v.n({ t, d: 0.32, f0: 650, f1: 1100, q: 1.2, g: 0.2, a: 0.08, am: [11, 0.5] });
    v.o({ t: t + 0.04, d: 0.28, f0: 105 * (0.9 + vr.ronquera * 0.3), f1: 85, tipus: 'sawtooth', g: 0.05, vib: [8, 9], flt: { tipus: 'bandpass', f: vr.formant * 0.8, q: 2 } });
  }
});
E('pas.zombi.corre', { cat: 'pas', prio: 3.5, rep: 0.1, vol: 1, abast: 0.9, desc: 'passada pesada d\'un zombi que corre' }, (v) => {
  v.n({ d: 0.09, f0: 800, f1: 180, tipus: 'lowpass', q: 0.8, g: 0.85, a: 0.003 });
  v.n({ t: 0.01, d: 0.07, f0: 2200, f1: 900, tipus: 'bandpass', q: 1.2, g: 0.2 });
  v.o({ d: 0.12, f0: 85, f1: 38, tipus: 'triangle', g: 0.55 });
});
for (const [n, f] of [[1, (v) => { // gafada
  v.n({ d: 0.22, f0: 700, f1: 3200, tipus: 'bandpass', q: 0.9, g: 0.4, a: 0.1 }); v.o({ t: 0.1, d: 0.3, f0: 200, f1: 110, tipus: 'sawtooth', g: 0.2, flt: { f: 700 }, fm: [60, 40] });
}], [2, (v) => { // llançament
  v.o({ d: 0.45, f0: 170, f1: 80, tipus: 'sawtooth', g: 0.34, a: 0.05, flt: { tipus: 'bandpass', f: 600, q: 1.5 }, vib: [18, 14] }); v.o({ t: 0.3, d: 0.25, f0: 70, f1: 34, g: 0.7 }); v.n({ t: 0.3, d: 0.15, f0: 900, f1: 200, tipus: 'lowpass', g: 0.5 });
}], [3, (v) => { // doble esgarrapada
  for (const t of [0, 0.13]) v.n({ t, d: 0.09, f0: 2600, f1: 1400, tipus: 'bandpass', q: 3, g: 0.4, a: 0.005 });
  v.o({ t: 0.05, d: 0.35, f0: 150, f1: 95, tipus: 'sawtooth', g: 0.3, flt: { f: 650 }, vib: [9, 12] });
}]]) E(`zombi.ataca.${n}`, { cat: 'zombi', prio: 7, vol: 1, abast: 1.1, rep: 0.35, desc: `atac de zombi (variant ${n})` }, f);
E('zombi.porta', { cat: 'zombi', prio: 6, vol: 1.1, abast: 1.2, rep: 0.5, desc: 'zombi colpejant una porta' }, (v, p) => {
  v.o({ d: 0.45, f0: 72, f1: 30, g: 1, a: 0.002 });
  v.n({ d: 0.25, f0: 700, f1: 140, tipus: 'lowpass', g: 0.8, a: 0.002 });
  for (let i = 0; i < 3; i++) v.n({ t: 0.06 + i * 0.05, d: 0.03, f0: 1500 + v.rs() * 300, q: 5, g: 0.16, a: 0.001 });
  v.o({ t: 0.05, d: 0.6, f0: 120, f1: 70, tipus: 'sawtooth', g: 0.12, flt: { tipus: 'bandpass', f: (p.variant || VARIANT_BASE).formant * 0.8, q: 2 }, vib: [6, 10] });
});
E('zombi.aturdit', { cat: 'zombi', prio: 6, vol: 0.9, abast: 0.9, rep: 1, desc: 'zombi atordit: queixa que trontolla' }, (v) => {
  v.o({ d: 1.1, f0: 230, f1: 85, tipus: 'sawtooth', g: 0.3, a: 0.04, fm: [30, 60], vib: [4, 40], flt: { tipus: 'bandpass', f: 520, q: 2 } });
  v.n({ t: 0.1, d: 0.9, f0: 500, f1: 200, tipus: 'lowpass', g: 0.12, am: [4, 0.8] });
});
E('zombi.aixeca', { cat: 'zombi', prio: 6, vol: 1, abast: 1, rep: 1.5, desc: 'zombi que s\'aixeca de terra' }, (v) => {
  v.n({ d: 0.9, f0: 900, f1: 2500, tipus: 'bandpass', q: 0.7, g: 0.18, a: 0.3, am: [9, 0.7] });
  v.o({ t: 0.2, d: 1.3, f0: 68, f1: 130, tipus: 'sawtooth', g: 0.25, a: 0.4, vib: [5, 12], flt: { f: 520, q: 1.5 } });
  v.o({ t: 1.2, d: 0.2, f0: 75, f1: 40, g: 0.6 });
});
E('zombi.alerta', { cat: 'zombi', prio: 8.5, vol: 1.15, abast: 1.5, rep: 1.5, duck: { prof: 0.35 }, desc: 'zombi que et detecta: xiscle d\'alerta (també a través de parets)' }, (v, p) => {
  v.o({ d: 0.55, f0: 380, f1: 880, tipus: 'sawtooth', g: 0.3, a: 0.04, fm: [110, 190], flt: { tipus: 'bandpass', f: 1100, q: 2.5 } });
  v.n({ d: 0.3, f0: 2600, f1: 1200, tipus: 'highpass', q: 0.7, g: 0.22, a: 0.01 });
  if (p.boss) v.o({ d: 0.8, f0: 60, f1: 40, g: 0.5, a: 0.1 });
});
E('zombi.boss.rugit', { cat: 'zombi', prio: 9.5, vol: 1.3, abast: 2.2, rep: 3, duck: { prof: 0.6, mant: 0.8, rel: 1.6 }, desc: 'rugit del zombi zero' }, (v, p) => {
  grunyit(v, { ...p, boss: true }, 2.6, 3, 0.55);
  v.o({ d: 2.8, f0: 31, f1: 26, g: 0.8, a: 0.3 });
  v.n({ d: 2.4, f0: 300, f1: 70, tipus: 'lowpass', g: 0.35, a: 0.4, am: [17, 0.5] });
  v.n({ d: 0.35, f0: 3500, f1: 700, tipus: 'bandpass', q: 0.8, g: 0.3, a: 0.01 });
});

/* ---- infecció de les sales: ambient per nivell, entrada, stinger ---------------------------- */

const AMB_INF = {
  1: (v) => { // silenci i zumbit
    v.o({ d: Infinity, f0: 52, g: 0.1, a: 1.5 }); v.o({ d: Infinity, f0: 52.7, g: 0.08, a: 1.5 });
    v.n({ d: Infinity, f0: 150, tipus: 'lowpass', g: 0.04, a: 1.5, am: [0.3, 0.6] });
    v.o({ d: Infinity, f0: 3100, g: 0.005, a: 2, vib: [0.2, 30] });
  },
  2: (v) => { // respiració humida de fons
    v.o({ d: Infinity, f0: 47, g: 0.11, a: 1.5 }); v.o({ d: Infinity, f0: 47.9, g: 0.09, a: 1.5 });
    v.n({ d: Infinity, f0: 420, tipus: 'bandpass', q: 2, g: 0.06, a: 1.5, am: [0.22, 0.9] });
    v.o({ d: Infinity, f0: 36, tipus: 'sawtooth', g: 0.04, a: 1.5, flt: { f: 120 } });
  },
  3: (v) => { // el cau: brunzit gras, fons de xiuxiueigs
    v.o({ d: Infinity, f0: 30, g: 0.16, a: 2 });
    v.n({ d: Infinity, f0: 130, tipus: 'lowpass', g: 0.08, a: 2, am: [0.55, 0.8] });
    v.o({ d: Infinity, f0: 92, tipus: 'sawtooth', g: 0.018, a: 2, vib: [0.4, 5], flt: { tipus: 'bandpass', f: 300, q: 3 } });
    v.n({ d: Infinity, f0: 1400, tipus: 'bandpass', q: 6, g: 0.01, a: 2, am: [2.2, 1] });
  },
};
for (const l of [1, 2, 3]) E(`inf.ambient.${l}`, { cat: 'infeccio', prio: 1.2, espacial: false, vol: 0.9, varia: 0.005, desc: `capa d'ambient d'infecció nivell ${l}` }, AMB_INF[l]);
E('inf.respira', { cat: 'infeccio', prio: 2, vol: 0.7, abast: 0.4, rep: 1, desc: 'respiració humida a la sala infectada' }, (v) => {
  v.n({ d: 0.9, f0: 350, f1: 800, tipus: 'bandpass', q: 1.5, g: 0.22, a: 0.4, am: [26, 0.5] });
  v.n({ t: 0.95, d: 1.0, f0: 700, f1: 300, tipus: 'bandpass', q: 1.5, g: 0.18, a: 0.15, am: [30, 0.6] });
});
E('inf.goteig', { cat: 'infeccio', prio: 2, vol: 0.65, abast: 0.35, rep: 0.8, desc: 'goteig viscós' }, (v) => {
  v.o({ d: 0.18, f0: 420 * (0.8 + v.r() * 0.4), f1: 160, g: 0.2, a: 0.005 });
  v.n({ d: 0.1, f0: 900, f1: 300, tipus: 'bandpass', q: 3, g: 0.14, a: 0.004 });
  v.n({ t: 0.12, d: 0.2, f0: 500, f1: 1400, tipus: 'bandpass', q: 4, g: 0.05, a: 0.05, am: [34, 1] }); // el fil que s'estira
});
E('inf.clic', { cat: 'infeccio', prio: 2, vol: 0.6, abast: 0.35, rep: 0.3, desc: 'chasquits dins les parets' }, (v) => {
  const n = 2 + Math.floor(v.r() * 4);
  for (let i = 0; i < n; i++) v.n({ t: i * (0.04 + v.r() * 0.08), d: 0.012, f0: 1800 + v.r() * 2600, q: 8, g: 0.3, a: 0.0006 });
  v.o({ d: 0.09, f0: 320, f1: 190, g: 0.08 });
});
E('inf.xiuxiueig', { cat: 'infeccio', prio: 2.5, vol: 0.6, abast: 0.5, rep: 2, desc: 'xiuxiueigs greus' }, (v) => {
  v.n({ d: 2.2, f0: 700, f1: 1300, tipus: 'bandpass', q: 5, g: 0.1, a: 0.8, am: [5.5, 1] });
  v.o({ t: 0.2, d: 1.8, f0: 98, f1: 88, tipus: 'sawtooth', g: 0.05, a: 0.7, vib: [3, 6], flt: { tipus: 'bandpass', f: 430, q: 4 } });
});
E('inf.batec', { cat: 'infeccio', prio: 3, espacial: false, vol: 0.9, rep: 0.8, desc: 'batec orgànic del niu (es nota més que no s\'escolta)' }, (v) => {
  v.o({ d: 0.35, f0: 44, f1: 26, g: 0.9, a: 0.02 });
  v.n({ d: 0.25, f0: 140, f1: 60, tipus: 'lowpass', g: 0.4, a: 0.02 });
  v.o({ t: 0.3, d: 0.3, f0: 38, f1: 24, g: 0.6, a: 0.02 });
  v.n({ t: 0.05, d: 0.5, f0: 600, f1: 250, tipus: 'bandpass', q: 3, g: 0.05, a: 0.1, am: [40, 1] }); // el glop
});
E('inf.entra', { cat: 'infeccio', prio: 5, espacial: false, vol: 0.8, rep: 3, desc: 'entrar en una sala infectada: l\'aire es fa espès' }, (v, p) => {
  const l = p.nivell || 1;
  v.n({ d: 1.4, f0: 200, f1: 70 + 40 * l, tipus: 'lowpass', g: 0.2 + 0.05 * l, a: 0.5 });
  v.o({ d: 1.6, f0: 70, f1: 38, g: 0.12 * l, a: 0.5 });
});
E('inf.surt', { cat: 'infeccio', prio: 4, espacial: false, vol: 0.6, rep: 3, desc: 'sortir d\'una sala infectada: l\'aire torna' }, (v) => {
  v.n({ d: 0.9, f0: 300, f1: 2200, tipus: 'bandpass', q: 0.6, g: 0.1, a: 0.3 });
});
E('inf.puja', { cat: 'infeccio', prio: 8, espacial: false, vol: 1, rep: 1.5, duck: { prof: 0.35, mant: 0.5, rel: 1.4 }, desc: 'stinger: una sala propera puja de nivell d\'infecció' }, (v, p) => {
  const l = clamp(p.nivell || 1, 1, 3);
  v.o({ d: 2.0, f0: 55 - 8 * l, f1: 26, g: 0.8, a: 0.01 });
  v.n({ d: 1.6, f0: 150, f1: 700 + 200 * l, tipus: 'bandpass', q: 1, g: 0.2, a: 0.9 });
  v.o({ d: 1.8, f0: 140, f1: 148 + 4 * l, tipus: 'sawtooth', g: 0.1, a: 0.6, flt: { f: 500 }, fm: [3 + l, 12] });
  if (l >= 2) v.o({ t: 0.25, d: 1.5, f0: 190, f1: 134, tipus: 'sawtooth', g: 0.07, a: 0.4, flt: { f: 700 } });
  if (l >= 3) { v.o({ t: 0.5, d: 0.4, f0: 44, f1: 24, g: 0.9 }); v.o({ t: 0.82, d: 0.35, f0: 38, f1: 22, g: 0.7 }); }
});

E('inf.baixa', { cat: 'infeccio', prio: 5, espacial: false, vol: 0.7, rep: 1.5, desc: 'una sala baixa de nivell: alleujament, l\'aire es buida' }, (v) => {
  v.n({ d: 1.2, f0: 250, f1: 2600, tipus: 'bandpass', q: 0.7, g: 0.14, a: 0.5 });
  v.o({ d: 1.2, f0: 90, f1: 150, g: 0.07, a: 0.5 });
});
E('inf.nido', { cat: 'infeccio', prio: 8.5, vol: 1.1, abast: 1.8, rep: 3, duck: { prof: 0.45, mant: 0.8, rel: 1.8 }, desc: 'el niu es desperta (sala a nivell 3): gran batec i cant greu' }, (v) => {
  v.o({ d: 2.4, f0: 36, f1: 24, g: 0.9, a: 0.02 });
  v.o({ t: 0.4, d: 0.4, f0: 42, f1: 22, g: 0.9 }); v.o({ t: 0.75, d: 0.4, f0: 38, f1: 22, g: 0.8 });
  v.n({ d: 2.2, f0: 120, f1: 500, tipus: 'bandpass', q: 3, g: 0.2, a: 1.0, am: [6, 0.8] });
  v.o({ t: 0.3, d: 2.0, f0: 130, f1: 98, tipus: 'sawtooth', g: 0.08, a: 0.8, fm: [4, 10], flt: { tipus: 'bandpass', f: 350, q: 3 } });
});
E('inf.nido.mort', { cat: 'infeccio', prio: 7, vol: 0.9, abast: 1.5, rep: 3, desc: 'el niu mor: xiscle estrangulat i silenci' }, (v) => {
  v.o({ d: 1.6, f0: 300, f1: 40, tipus: 'sawtooth', g: 0.18, a: 0.05, fm: [30, 80], flt: { tipus: 'bandpass', f: 600, q: 2 } });
  v.n({ d: 1.4, f0: 1500, f1: 100, tipus: 'lowpass', g: 0.2 });
  v.o({ t: 1.2, d: 0.8, f0: 50, f1: 22, g: 0.6, a: 0.05 });
});
E('inf.ferit', { cat: 'infeccio', prio: 5, vol: 0.8, abast: 0.8, rep: 1, desc: 'un ferit s\'infecta: espasme humit' }, (v) => {
  v.n({ d: 0.35, f0: 500, f1: 1600, tipus: 'bandpass', q: 3, g: 0.2, a: 0.1, am: [32, 0.8] });
  v.o({ d: 0.6, f0: 180, f1: 90, tipus: 'sawtooth', g: 0.1, flt: { tipus: 'bandpass', f: 500, q: 2 }, vib: [11, 18] });
  v.o({ t: 0.05, d: 0.2, f0: 70, f1: 40, g: 0.45 });
});
E('inf.brot', { cat: 'infeccio', prio: 8, vol: 1.1, abast: 1.5, rep: 1, duck: { prof: 0.4 }, desc: 'brot de zombis: la paret/terra esclata en carn' }, (v) => {
  v.n({ d: 0.35, f0: 900, f1: 120, tipus: 'lowpass', g: 0.8, a: 0.003 });
  v.o({ d: 0.55, f0: 85, f1: 30, g: 0.95, a: 0.003 });
  v.n({ t: 0.05, d: 0.5, f0: 400, f1: 1800, tipus: 'bandpass', q: 3, g: 0.3, a: 0.1, am: [30, 0.9] });
  v.o({ t: 0.3, d: 0.7, f0: 150, f1: 70, tipus: 'sawtooth', g: 0.2, flt: { f: 600 }, vib: [8, 16] });
});
E('inf.sella', { cat: 'infeccio', prio: 6, vol: 0.9, abast: 1, rep: 0.8, desc: 'sellar una porta: tanc, barres i vapor' }, (v) => {
  v.o({ d: 0.3, f0: 95, f1: 45, g: 0.8 });
  v.n({ d: 0.04, f0: 2000, q: 6, g: 0.5, a: 0.001 });
  v.o({ t: 0.02, d: 0.5, f0: 660, g: 0.06 }); v.o({ t: 0.02, d: 0.4, f0: 990, g: 0.04 });
  v.n({ t: 0.25, d: 0.7, f0: 4500, f1: 3000, tipus: 'highpass', g: 0.14, a: 0.05 });
});
E('inf.neteja', { cat: 'infeccio', prio: 5, vol: 0.8, abast: 0.8, rep: 0.8, desc: 'desinfectar una sala: polvoritzador i fregat' }, (v) => {
  v.n({ d: 0.6, f0: 4500, f1: 3200, tipus: 'highpass', g: 0.2, a: 0.04 });
  v.n({ t: 0.5, d: 0.9, f0: 900, f1: 2200, tipus: 'bandpass', q: 0.8, g: 0.15, a: 0.1, am: [7, 0.8] });
  [523, 659, 784].forEach((f, i) => v.o({ t: 1.2 + i * 0.1, d: 0.5, f0: f, g: 0.06, a: 0.01 }));
});


/* ---- la resta d'esdeveniments del joc (cap acció muda) ------------------------------------- */

E('accio.mira', { cat: 'accio', prio: 4, vol: 0.5, abast: 0.3, desc: 'mirar un ferit: pitidet d\'escàner' }, (v) => { v.o({ d: 0.08, f0: 1200, g: 0.1 }); v.o({ t: 0.1, d: 0.1, f0: 1600, g: 0.1 }); v.n({ t: 0.05, d: 0.2, f0: 4000, tipus: 'highpass', g: 0.03, a: 0.05 }); });
E('hab.crit', { cat: 'accio', prio: 9, vol: 1.1, abast: 1.6, duck: { prof: 0.4 }, desc: 'habilitat Distracció (comunicació): un crit' }, (v) => {
  v.o({ d: 0.7, f0: 600, f1: 1250, tipus: 'sawtooth', g: 0.28, a: 0.03, fm: [90, 150], flt: { tipus: 'bandpass', f: 1500, q: 1.5 } });
  v.n({ d: 0.5, f0: 3000, f1: 1500, tipus: 'highpass', g: 0.2, a: 0.01 });
});
E('hab.llesta', { cat: 'accio', prio: 4, espacial: false, vol: 0.4, rep: 2, desc: 'l\'habilitat torna a estar a punt' }, (v) => { v.o({ d: 0.3, f0: 1568, g: 0.08, a: 0.004 }); v.o({ t: 0.08, d: 0.4, f0: 2093, g: 0.06, a: 0.004 }); });
E('minijoc.obre', { cat: 'minijoc', prio: 5, espacial: false, vol: 0.45, desc: 'obrir un minijoc' }, (v) => { v.n({ d: 0.015, f0: 2200, q: 5, g: 0.4, a: 0.0006 }); v.o({ d: 0.15, f0: 330, f1: 520, g: 0.08, a: 0.01 }); });
E('minijoc.msg', { cat: 'minijoc', prio: 3, espacial: false, vol: 0.35, rep: 0.1, desc: 'missatge del company de minijoc' }, (v) => { v.o({ d: 0.1, f0: 1320, g: 0.07, a: 0.003 }); });
E('minijoc.convit', { cat: 'minijoc', prio: 6, espacial: false, vol: 0.55, rep: 2, desc: 'un company et convida a un minijoc cooperatiu' }, (v) => { [784, 988, 784].forEach((f, i) => v.o({ t: i * 0.12, d: 0.2, f0: f, g: 0.09, a: 0.004 })); });
E('obj.deixa', { cat: 'objecte', prio: 4, vol: 0.6, abast: 0.4, desc: 'deixar un objecte a terra' }, (v) => { v.o({ d: 0.12, f0: 170, f1: 80, g: 0.5 }); v.n({ d: 0.06, f0: 900, tipus: 'lowpass', g: 0.3 }); });
E('armilla.impacte', { cat: 'objecte', prio: 5, espacial: false, vol: 0.6, rep: 0.2, desc: 'l\'armilla absorbeix un cop' }, (v) => { v.o({ d: 0.12, f0: 120, f1: 60, g: 0.6 }); v.n({ d: 0.08, f0: 1500, f1: 400, tipus: 'bandpass', q: 1.5, g: 0.3 }); });
E('arma.cau', { cat: 'arma', prio: 3, vol: 0.7, abast: 0.4, desc: 'una pistola cau a terra (apareix per terra)' }, (v) => { v.o({ d: 0.2, f0: 200, f1: 90, g: 0.5 }); v.n({ d: 0.04, f0: 2500, q: 5, g: 0.35 }); v.n({ t: 0.14, d: 0.03, f0: 3000, q: 6, g: 0.2 }); });
E('xat.envia', { cat: 'ui', prio: 3, espacial: false, vol: 0.35, rep: 0.1, desc: 'enviar un missatge al xat' }, (v) => { v.o({ d: 0.07, f0: 880, f1: 1100, g: 0.07, a: 0.003 }); });
E('xat.rep', { cat: 'ui', prio: 3, espacial: false, vol: 0.4, rep: 0.3, desc: 'missatge nou al xat' }, (v) => { v.o({ d: 0.1, f0: 1046, g: 0.08, a: 0.003 }); v.o({ t: 0.07, d: 0.12, f0: 784, g: 0.07, a: 0.003 }); });
E('nit.avis', { cat: 'ui', prio: 6, espacial: false, vol: 0.5, rep: 0.5, desc: 'avís del temps de la nit que s\'acaba' }, (v) => { v.o({ d: 0.12, f0: 880, g: 0.1, a: 0.004, tipus: 'triangle' }); v.o({ d: 0.18, f0: 110, f1: 70, g: 0.25 }); });
E('company.mor', { cat: 'cos', prio: 7, vol: 0.9, abast: 1, desc: 'un company cau mort: queixa curta i cop sord' }, (v) => { v.o({ d: 0.5, f0: 260, f1: 110, tipus: 'sawtooth', g: 0.14, flt: { tipus: 'bandpass', f: 800, q: 2 }, vib: [8, 10] }); v.o({ t: 0.35, d: 0.3, f0: 85, f1: 40, g: 0.7 }); v.n({ t: 0.35, d: 0.12, f0: 600, tipus: 'lowpass', g: 0.35 }); });
E('company.reneix', { cat: 'cos', prio: 5, vol: 0.7, abast: 0.8, desc: 'un company reapareix' }, (v) => { v.n({ d: 0.5, f0: 300, f1: 1800, tipus: 'bandpass', q: 0.8, g: 0.12, a: 0.25 }); v.o({ t: 0.15, d: 0.7, f0: 220, f1: 440, g: 0.05, a: 0.3 }); });
E('situacio.nova', { cat: 'accio', prio: 6, vol: 0.7, abast: 1.2, rep: 1, desc: 'ha sorgit una situació de nit' }, (v) => { [659, 523].forEach((f, i) => v.o({ t: i * 0.22, d: 0.5, f0: f, g: 0.1, a: 0.01, tipus: 'triangle' })); v.o({ d: 0.8, f0: 80, g: 0.12, a: 0.05 }); });
E('fase.cinematica', { cat: 'fase', prio: 6, espacial: false, vol: 0.55, desc: 'comença la cinemàtica d\'incident: cop greu' }, (v) => { v.o({ d: 1.4, f0: 60, f1: 30, g: 0.7, a: 0.01 }); v.n({ d: 1.2, f0: 800, f1: 150, tipus: 'lowpass', g: 0.2, a: 0.3 }); });
E('fase.nit.inici', { cat: 'fase', prio: 7, espacial: false, vol: 0.7, desc: 'comença la nit: banyut d\'avís i porta que es tanca' }, (v) => { v.o({ d: 0.9, f0: 150, f1: 140, tipus: 'sawtooth', g: 0.12, flt: { f: 600 }, a: 0.05 }); v.o({ t: 0.8, d: 0.4, f0: 80, f1: 38, g: 0.8 }); });
E('fase.resultats', { cat: 'fase', prio: 6, espacial: false, vol: 0.5, desc: 'pantalla de resultats: acord suau' }, (v) => { [262, 330, 392].forEach((f, i) => v.o({ t: i * 0.1, d: 1.4, f0: f, g: 0.07, a: 0.05 })); });
E('fase.final.victoria', { cat: 'fase', prio: 7, espacial: false, vol: 0.6, desc: 'final: victòria' }, (v) => { [392, 494, 587, 784].forEach((f, i) => v.o({ t: i * 0.14, d: 1.2, f0: f, g: 0.08, a: 0.01 })); });
E('fase.final.derrota', { cat: 'fase', prio: 7, espacial: false, vol: 0.6, desc: 'final: derrota' }, (v) => { [392, 311, 261, 196].forEach((f, i) => v.o({ t: i * 0.3, d: 1.4, f0: f, g: 0.08, a: 0.02, tipus: 'triangle' })); v.o({ d: 2, f0: 50, f1: 30, g: 0.35, a: 0.2 }); });
E('ui.error', { cat: 'ui', prio: 5, espacial: false, vol: 0.4, rep: 0.15, desc: 'acció impossible (mans plenes, lluny...)' }, (v) => { v.o({ d: 0.1, f0: 200, g: 0.1, tipus: 'square', flt: { f: 700 } }); v.o({ t: 0.09, d: 0.12, f0: 160, g: 0.1, tipus: 'square', flt: { f: 700 } }); });

/* ---- esdeveniments nous: llançar, saltar, abandonar, minijocs d'equip ------------------------ */

E('obj.llança', { cat: 'objecte', prio: 5, vol: 0.8, abast: 0.8, desc: 'llançar un objecte: moviment d\'aire i, al final, impacte' }, (v) => {
  v.n({ d: 0.18, f0: 600, f1: 2400, tipus: 'bandpass', q: 0.8, g: 0.25, a: 0.06 });
  v.o({ t: 0.45, d: 0.15, f0: 170, f1: 80, g: 0.5 }); v.n({ t: 0.45, d: 0.06, f0: 1400, q: 3, g: 0.3 });
  v.o({ t: 0.6, d: 0.08, f0: 140, f1: 90, g: 0.25 }); // rebot
});
E('jugador.salta', { cat: 'cos', prio: 4, espacial: false, vol: 0.55, rep: 0.3, desc: 'saltar: esforç i fregall de roba' }, (v) => {
  v.n({ d: 0.12, f0: 900, f1: 2200, tipus: 'bandpass', q: 0.8, g: 0.12, a: 0.04 });
  v.n({ t: 0.02, d: 0.14, f0: 400, f1: 700, tipus: 'bandpass', q: 1.5, g: 0.1, a: 0.05 });
});
E('jugador.aterra', { cat: 'cos', prio: 4, espacial: false, vol: 0.7, rep: 0.3, desc: 'aterrar: cop sord a terra' }, (v) => {
  v.o({ d: 0.18, f0: 105, f1: 48, g: 0.7 }); v.n({ d: 0.09, f0: 900, f1: 220, tipus: 'lowpass', g: 0.45 });
});
E('minijoc.abandona', { cat: 'minijoc', prio: 4, espacial: false, vol: 0.45, desc: 'abandonar un minijoc: notes que cauen suaument' }, (v) => {
  v.o({ d: 0.15, f0: 520, g: 0.08, a: 0.005 }); v.o({ t: 0.1, d: 0.25, f0: 392, g: 0.07, a: 0.005 });
});
E('minijoc.equip', { cat: 'minijoc', prio: 6, espacial: false, vol: 0.55, rep: 1, desc: 'minijoc d\'equip: el company s\'uneix (dos tons que es troben)' }, (v) => {
  v.o({ d: 0.35, f0: 440, f1: 523, g: 0.08, a: 0.01 }); v.o({ d: 0.35, f0: 660, f1: 523, g: 0.08, a: 0.01 });
  v.o({ t: 0.3, d: 0.5, f0: 523, g: 0.09, a: 0.01 });
});
E('minijoc.equip.sincro', { cat: 'minijoc', prio: 6, espacial: false, vol: 0.6, rep: 0.3, desc: 'minijoc d\'equip: acció sincronitzada amb el company' }, (v) => {
  v.o({ d: 0.1, f0: 784, g: 0.1, a: 0.003 }); v.o({ t: 0.05, d: 0.2, f0: 1175, g: 0.08, a: 0.003 }); v.n({ d: 0.015, f0: 3000, q: 5, g: 0.2 });
});

E('ui.pausa.obre', { cat: 'ui', prio: 5, espacial: false, vol: 0.4, rep: 0.2, desc: 'obrir el menú de pausa: l\'aire s\'apaga' }, (v) => { v.n({ d: 0.3, f0: 2500, f1: 500, tipus: 'lowpass', g: 0.12, a: 0.03 }); v.o({ d: 0.2, f0: 330, f1: 247, g: 0.07, a: 0.005 }); });
E('ui.pausa.tanca', { cat: 'ui', prio: 5, espacial: false, vol: 0.4, rep: 0.2, desc: 'tancar el menú de pausa' }, (v) => { v.n({ d: 0.25, f0: 500, f1: 2500, tipus: 'lowpass', g: 0.1, a: 0.03 }); v.o({ d: 0.2, f0: 247, f1: 330, g: 0.07, a: 0.005 }); });
E('obj.cau', { cat: 'objecte', prio: 4, vol: 0.8, abast: 0.6, desc: 'un objecte llançat cau a terra i rebota' }, (v, p) => {
  const metall = p.superficie === 'metall';
  [0, 0.14, 0.23].forEach((t, i) => { v.o({ t, d: 0.12, f0: 150 * (1 - 0.2 * i), f1: 70, g: 0.5 * 0.5 ** i }); v.n({ t, d: 0.05, f0: metall ? 2600 : 1200, q: 3, g: 0.3 * 0.5 ** i }); });
});

export const ESDEVENIMENTS = Object.keys(EVENTS);

/** Llista del que ha de tenir la taula perquè el joc no tingui forats (la prova la comprova). */
export const REQUERITS = [
  ...SUPERFICIES.flatMap((s) => MODES_PAS.map((m) => `pas.${s}.${m}`)),
  'cos.respira', 'cos.batec', 'jugador.ferit', 'jugador.mor', 'jugador.reneix',
  'porta.obre', 'porta.tanca', 'porta.cop', 'cortina.mou', 'llit.rodes', 'monitor.pip', 'monitor.plana', 'monitor.apaga',
  'llum.brunzit', 'llum.parpelleig', 'llum.apagon', 'goteig', 'generador', 'alarma.puls', 'radio.estatica', 'radio.crida',
  'arma.dispar', 'arma.cerrojo', 'arma.recarrega', 'arma.casquet', 'arma.buit', 'impacte.paret', 'impacte.carn',
  'zombi.grunyit', 'zombi.rugit', 'zombi.arrossega', 'zombi.mossegada', 'zombi.mor', 'vidre.trenca',
  ...OBJECTES_IDS.flatMap((i) => [`obj.agafa.${i}`, `obj.usa.${i}`]),
  'minijoc.encert', 'minijoc.fallo', 'minijoc.clic', 'cura.fi', 'reanima', 'ui.confirma', 'ui.cancela',
  'zombi.jadeig', 'pas.zombi.corre', 'zombi.ataca.1', 'zombi.ataca.2', 'zombi.ataca.3', 'zombi.porta', 'zombi.aturdit', 'zombi.aixeca', 'zombi.alerta', 'zombi.boss.rugit',
  'inf.ambient.1', 'inf.ambient.2', 'inf.ambient.3', 'inf.respira', 'inf.goteig', 'inf.clic', 'inf.xiuxiueig', 'inf.batec', 'inf.entra', 'inf.surt', 'inf.puja',
  'obj.llança', 'obj.cau', 'ui.pausa.obre', 'ui.pausa.tanca', 'jugador.salta', 'jugador.aterra', 'minijoc.abandona', 'minijoc.equip', 'minijoc.equip.sincro',
  'inf.baixa', 'inf.nido', 'inf.nido.mort', 'inf.ferit', 'inf.brot', 'inf.sella', 'inf.neteja',
];


/* ============================================= infecció: funcions pures */

/** Nivell (0-3) d'una sala dins `vista.infeccio = [{sala, nivell}]`. */
export function nivellSala(infeccio, id) {
  const e = (infeccio || []).find((q) => q && (q.sala === id));
  return clamp(Math.round(Number(e?.nivell) || 0), 0, 3);
}
const caixaSala = (id) => SALES.find((s) => s.id === id);
/** Distància d'un punt a la caixa d'una sala (0 a dins). */
export function distCaixa(s, x, z) {
  const dx = Math.max(s.x[0] - x, 0, x - s.x[1]);
  const dz = Math.max(s.z[0] - z, 0, z - s.z[1]);
  return Math.hypot(dx, dz);
}
/**
 * Intensitat de cada capa d'ambient d'infecció (1..3) on és l'oient: 1 dins la sala infectada
 * d'aquest nivell o superior; a fora s'esvaeix amb la distància (14 m) i mai passa de 0,6.
 * `nivell` és el de la sala on ets (0 al passadís).
 */
export function intensitatsInfeccio(infeccio, x, z) {
  const I = { 1: 0, 2: 0, 3: 0, nivell: 0 };
  for (const e of infeccio || []) {
    const s = caixaSala(e?.sala);
    const n = clamp(Math.round(Number(e?.nivell) || 0), 0, 3);
    if (!s || !n) continue;
    const d = distCaixa(s, x, z);
    const f = d === 0 ? 1 : Math.max(0, 1 - d / 14) * 0.6;
    if (d === 0) I.nivell = Math.max(I.nivell, n);
    for (let l = 1; l <= n; l++) I[l] = Math.max(I[l], f);
  }
  return I;
}
/** Reverb dins una sala infectada: més fosca i llarga com més nivell. */
export const classeInfectada = (nivell, classe) => (nivell >= 3 ? 'inf3' : nivell === 2 ? 'inf2' : classe);

/* ============================ taula esdeveniment del joc → so (cap acció muda) */

const MUT = (motiu) => ({ mut: motiu });
/** Rutes que el client demana al servidor (enviaAccio/post). `obj.xxx.*` s'expandeix als 10 objectes. */
export const TAULA_RUTES = {
  '/mira': 'accio.mira',
  '/cura': ['cura.inici', 'cura.fi'],
  '/habilitat': ['reanima', 'hab.crit'],
  '/minijoc/obre': 'minijoc.obre',
  '/minijoc/msg': 'minijoc.msg',
  '/minijoc/resultat': ['minijoc.encert', 'minijoc.fallo', 'minijoc.complet'],
  '/minijoc/bot': 'minijoc.obre',
  '/agafa-pistola': 'arma.agafa',
  '/dispara': ['arma.dispar', 'arma.buit'],
  '/agafa-objecte': 'obj.agafa.*',
  '/usa-objecte': 'obj.usa.*',
  '/deixa-objecte': 'obj.deixa',
  '/llança-objecte': 'obj.llança',
  '/llanca-objecte': 'obj.llança',
  '/api/nit/llanca-objecte': 'obj.llança',
  '/llanca-objecte': 'obj.llança',
  '/salta': 'jugador.salta',
  '/abandona': 'minijoc.abandona',
  '/minijoc/abandona': 'minijoc.abandona',
  '/segueix': 'ui.confirma',
  '/onsoc': MUT('telemetria de posició: no és cap acció del jugador'),
  '/infeccio/neteja': 'inf.neteja',
  '/infeccio/sella': 'inf.sella',
  // Sala d'espera i partida (menú): confirmacions subtils
  '/api/partida': 'ui.confirma', '/api/partida/uneix': 'ui.confirma', '/api/partida/comenca': 'ui.confirma', '/api/partida/llest': 'ui.confirma',
  '/api/partida/reinicia': 'ui.confirma', '/api/partida/surt': 'ui.cancela', '/api/partida/parla': 'xat.envia',
  '/api/partida/consulta': 'accio.mira', '/api/partida/decideix': 'ui.confirma', '/api/partida/habilitat': 'hab.crit', '/api/partida/seguent': 'ui.confirma',
  '/uneix': 'ui.confirma', '/comenca': 'ui.confirma', '/reinicia': 'ui.confirma', '/parla': 'xat.envia',
  '/diu': 'xat.envia',
  '/xat': 'xat.envia',
};
/**
 * Camps de `vista()` que NO són esdeveniments sinó DADES (durades, comptadors, escales, àlies, catàlegs).
 * No necessiten so. Un camp nou que no estigui ni aquí ni a TAULA_VISTA només passa si el seu nom
 * fa pinta de dada (PATRO_DADA: temps*, segons, restants, total*, *Max, *Id, *En, àlies...).
 */
export const DADES_VISTA = [
  'estat', 'totalNits', 'ronda', 'rondes', 'segons', 'tempsNit', 'duradesNits', 'autoSegueixEn', 'fora', 'la_lio_jo', 'incidents', 'salesObertes', 'salesNoves', 'objectiuPrivat',
];
export const DADES_JO = ['reneixEn', 'vidaMax', 'spawn', 'spawnId'];
export const PATRO_DADA = /^(temps|segons|restants?$|total|durada|max|ronda|codi|nom$|titol|text$|llavor|versio)|(Max|Id|En|Fins|Segons|Temps|Total)$/;
/** Camps de `vista()` (primer nivell) que SÓN esdeveniments: han de tenir so. */
export const TAULA_VISTA = {
  situacio: ['situacio.nova', 'minijoc.complet', 'minijoc.fallo', 'alarma.puls', 'generador.arrenca', 'radio.crida'],
  situacions: 'situacio.nova',
  sit: ['llum.apagon', 'llum.torna', 'porta.bloqueja'],
  fase: ['fase.cinematica', 'fase.nit.inici', 'fase.resultats', 'fase.final.victoria', 'fase.final.derrota'],
  nit: 'fase.nit.inici',
  incident: 'fase.cinematica',
  restants: 'nit.avis',
  morts: 'company.mor',
  curats: 'cura.fi',
  ferits: ['monitor.pip', 'monitor.alarma', 'monitor.plana', 'monitor.apaga', 'llit.rodes', 'cura.fi'],
  zombis: ['zombi.grunyit', 'zombi.jadeig', 'zombi.arrossega', 'pas.zombi', 'pas.zombi.corre', 'zombi.ataca.1', 'zombi.mossegada', 'zombi.porta', 'zombi.aturdit', 'zombi.mor', 'zombi.aixeca', 'zombi.alerta', 'zombi.boss.rugit', 'impacte.carn'],
  pistoles: ['arma.cau', 'arma.agafa'],
  trets: ['arma.dispar', 'impacte.carn', 'impacte.paret'],
  jo: ['jugador.ferit', 'jugador.mor', 'jugador.reneix'],
  resultats: 'fase.resultats',
  final: ['fase.final.victoria', 'fase.final.derrota'],
  infeccioEv: ['inf.puja', 'inf.baixa', 'inf.nido', 'inf.nido.mort', 'inf.ferit', 'inf.brot', 'inf.sella', 'inf.neteja'],
  infeccioPortes: 'inf.sella',
  infeccio: ['inf.ambient.1', 'inf.ambient.2', 'inf.ambient.3', 'inf.respira', 'inf.goteig', 'inf.clic', 'inf.xiuxiueig', 'inf.batec', 'inf.entra', 'inf.surt', 'inf.puja'],
  companys: ['pas.vinil.camina', 'company.mor', 'company.reneix'],
  xat: 'xat.rep',
  objectes: ['obj.agafa.*', 'obj.deixa', 'obj.llança'],
  projectils: 'obj.llança',
};
/** Camps de `vista().jo` que són esdeveniments. */
export const TAULA_JO = {
  viu: ['jugador.mor', 'jugador.reneix'],
  pistola: ['arma.agafa', 'arma.buit'],
  vida: ['jugador.ferit', 'cos.batec', 'cos.respira'],
  danyRebut: ['jugador.ferit'],
  habilitat: ['hab.llesta', 'hab.crit', 'reanima'],
  minijocMsgs: 'minijoc.msg',
  minijocConvit: 'minijoc.convit',
  armilla: 'armilla.impacte',
  inventari: ['obj.agafa.*', 'obj.usa.*', 'obj.deixa'],
};
/** Un camp «és dada» si és a la llista explícita o el seu nom ho sembla. */
export const esDada = (clau, llista) => llista.includes(clau) || PATRO_DADA.test(clau);
/** Esdeveniments que només existeixen al client. */
export const TAULA_CLIENT = {
  'inventari.tria': 'ui.tria',
  'inventari.ple': 'ui.error',
  'inventari.agafa': 'obj.agafa.*',
  'inventari.usa': 'obj.usa.*',
  'inventari.deixa': 'obj.deixa',
  'inventari.llança': 'obj.llança',
  'jugador.salta': ['jugador.salta', 'jugador.aterra'],
  'minijoc.abandona': 'minijoc.abandona',
  'minijoc.equip.aparella': 'minijoc.equip',
  'minijoc.equip.sincro': 'minijoc.equip.sincro',
  'partida.abandona': 'ui.cancela',
  'pausa.obre': 'ui.pausa.obre',
  'pausa.tanca': 'ui.pausa.tanca',
  'obj.llança.impacte': 'obj.llança',
  'obj.llança.cau': 'obj.cau',
  'pas.propi': ['pas.vinil.camina', 'pas.baldosa.corre', 'pas.metall.agaxat'],
  'porta.obre': 'porta.obre',
  'porta.tanca': 'porta.tanca',
  'porta.encallada': 'porta.bloqueja',
  'pistola.buida': 'arma.buit',
  'pistola.recarrega': 'arma.recarrega',
  'pistola.casquet': 'arma.casquet',
  'pistola.cerrojo': 'arma.cerrojo',
  'vidre.trenca': 'vidre.trenca',
  'cortina.mou': 'cortina.mou',
  'llit.fre': 'llit.fre',
  'minijoc.clic': 'minijoc.clic',
  'ui.cancela': 'ui.cancela',
  'ui.avis': 'ui.avis',
  'cura.mantenint': 'cura.inici',
  'tecla.M': MUT('silencia la música: seria absurd que sonés'),
  'tecla.N': MUT('silencia tot: seria absurd que sonés'),
  'ajustos.canvi': 'ui.confirma',
  'xat.rep': 'xat.rep',
  'xat.envia': 'xat.envia',
};
/** Tots els ids de so d'una entrada d'una taula (expandeix `obj.xxx.*`). */
export function idsDeTaula(entrada) {
  if (!entrada || entrada.mut) return [];
  return [].concat(entrada).flatMap((id) => (id.endsWith('.*') ? OBJECTES_IDS.map((o) => id.slice(0, -1) + o) : [id]));
}

/* ================================================================ l'motor */

const FASES_NIT = new Set(['nit']);

class Sfx {
  constructor() {
    this.ctx = null;
    this.llavor = 0x5eed1234;
    this.oient = { x: 0, z: 0, gir: 0, situat: false };
    this.vius = new Set();
    this.ultim = new Map(); // antirepetició: clau → temps
    this.emissors = new Map();
    this.stats = { iniciades: 0, descartades: 0, robades: 0, lluny: 0, repetides: 0, hrtf: 0, hrtfVius: 0, ducks: 0 };
    this.parets = null;
    this.perfilOient = perfilEn(0, 0);
    this.cos = { vida: 100, vidaMax: 100, susto: 0, mort: false, estres: 0, nivell: 0, proxBatec: 0, proxResp: 0 };
    this.corrAte = 0; // fins quan compta com a «corrent» (últim pas de córrer)
    this.remots = new Map(); // id → {x,z,vx,vz,acc,sup}
    this.vP = null; // última vista (diff)
    this.tmr = null;
    this._bufSoroll = null;
    this._duckT = 0;
    this.config = { ...CFG };
    this.actiu = true;
    this.inf = []; // vista.infeccio
    this.infCapes = { 1: { veu: null, int: 0 }, 2: { veu: null, int: 0 }, 3: { veu: null, int: 0 } };
    this.infProx = { resp: 0, gota: 0, clic: 0, xiu: 0, batec: 0 };
    this.nivellOient = 0;
    this.facInf = 1; // el zumbit infectat amaga el brunzit dels fluorescents
    this.faseAnt = null;
    this.bossVist = false;
    this.ultEvInf = 0;
    this.ultEvInf = 0;
  }

  /* ----------------------------------------------------------- arrencada */

  /** Idempotent. Cal cridar-ho al muntar el joc; no sona res fins que `so` tingui context en marxa. */
  init() {
    if (this.iniciat) return this;
    this.iniciat = true;
    if (typeof window !== 'undefined') {
      window.Sfx = this;
      try {
        const aj = window.Ajustos;
        // La qualitat baixa estreny els límits: menys HRTF i menys veus.
        const aplica = () => {
          const q = aj?.get?.('qualitat');
          const baixa = q === 'baixa';
          this.config.maxVeus = baixa ? 16 : CFG.maxVeus;
          this.config.maxHrtf = baixa ? 3 : CFG.maxHrtf;
        };
        aplica();
        aj?.on?.('canvi', (clau) => {
          if (clau === 'qualitat' || clau === '*') aplica();
          else if (!/^volum|silenci/.test(clau)) this.sona('ui.confirma', { clau: 'aj-canvi' }); // els volums ja es senten sols
        });
        aj?.on?.('obre', () => this.sona('ui.pausa.obre'));
        aj?.on?.('tanca', () => this.sona('ui.pausa.tanca'));
      } catch { /* sense Ajustos: valors per defecte */ }
    }
    this.tmr = setInterval(() => this.tick(), 100);
    return this;
  }

  /**
   * Una acció del client contra el servidor ha anat bé (`enviaAccio` de joc-nit.js): el so de la ruta.
   * Els esdeveniments que arriben per la vista (cura, infecció, minijoc cooperatiu) NO es repeteixen aquí.
   * @param {string} ruta p. ex. '/usa-objecte'
   * @param {object} cos el que s'ha enviat (tipus, resultat...)
   * @param {object} r la resposta
   */
  alRuta(ruta, cos = {}, r = {}) {
    const r0 = String(ruta).replace(/^\/api\/nit/, '');
    switch (r0) {
      case '/mira': this.sona('accio.mira'); break;
      case '/habilitat': this.sona(r.atordits != null ? 'hab.crit' : 'reanima'); break;
      case '/minijoc/obre': this.sona('minijoc.obre'); if (r.mode === 'parella') this.sona('minijoc.equip'); break;
      case '/minijoc/resultat':
        if (r.abandonat || cos.resultat?.motiu === 'esc') this.sona('minijoc.abandona');
        else this.sona((r.exit ?? cos.resultat?.ok) ? (r.final ? 'minijoc.complet' : 'minijoc.encert') : 'minijoc.fallo');
        break;
      case '/agafa-pistola': this.sona('arma.agafa'); break;
      case '/agafa-objecte': this.objecte(r.tipus, 'agafa'); break;
      case '/usa-objecte': this.objecte(cos.tipus, 'usa'); break;
      case '/deixa-objecte': this.sona('obj.deixa'); break;
      case '/llanca-objecte': {
        this.sona('obj.llança');
        if (!r.entregat && r.x != null) setTimeout(() => this.sona('obj.cau', { x: r.x, z: r.z, superficie: perfilEn(r.x, r.z).superficie, clau: 'cau' }), 600);
        break;
      }
      case '/segueix': this.sona('ui.confirma'); break;
      default: break; // /cura, /dispara, /infeccio/*: ja sonen per la vista o pel gest local
    }
  }

  /** Atura el temporitzador i tots els sons (sortir del joc / les proves). */
  destrueix() {
    clearInterval(this.tmr);
    this.tmr = null;
    this.iniciat = false;
    this.apagaTot();
  }

  rnd() {
    // mulberry32: reproduïble, sense ratxes (vegeu `so.variacio`, que és el mateix esperit)
    let t = (this.llavor += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  soroll() {
    if (!this._bufSoroll || this._bufSoroll.sampleRate !== this.ctx.sampleRate) {
      const sr = this.ctx.sampleRate;
      const b = this.ctx.createBuffer(1, Math.floor(sr * 2), sr);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = this.rnd() * 2 - 1;
      this._bufSoroll = b;
    }
    return this._bufSoroll;
  }

  /**
   * Munta el graf sobre el context de `so` (o un altre donat: les proves).
   * @param {AudioContext} [ctx]
   * @param {{destí?:AudioNode, senseReverb?:boolean}} [op]
   */
  munta(ctx = so.ctx, op = {}) {
    const c = ctx;
    this.ctx = c;
    this.sortida = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 10;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.16;
    this.dry = c.createGain();
    this.dry.connect(comp);
    comp.connect(this.sortida);
    this.sortida.connect(op.desti || so.canals?.efectes || c.destination);
    this.retorns = {};
    if (!op.senseReverb) {
      const specs = {
        petita: [0.45, 0.004, [[0.007, 0.5], [0.013, 0.3]], 0.85],
        mitjana: [0.95, 0.008, [[0.014, 0.45], [0.027, 0.3], [0.041, 0.2]], 0.75],
        gran: [1.6, 0.014, [[0.024, 0.4], [0.049, 0.3], [0.079, 0.2]], 0.7],
        passadis: [2.0, 0.018, [[0.031, 0.45], [0.06, 0.3], [0.094, 0.22], [0.13, 0.15]], 0.8],
        inf2: [1.5, 0.012, [[0.02, 0.4], [0.041, 0.35], [0.07, 0.3]], 0.3], // humida i fosca
        inf3: [2.8, 0.02, [[0.03, 0.4], [0.07, 0.4], [0.12, 0.35], [0.19, 0.3]], 0.2], // cau: llarga i molt fosca
      };
      for (const [nom, [seg, pre, refl, clar]] of Object.entries(specs)) {
        const conv = c.createConvolver();
        conv.normalize = true;
        conv.buffer = this.resposta(seg, pre, refl, clar);
        const ent = c.createGain();
        ent.connect(conv);
        conv.connect(comp);
        this.retorns[nom] = ent;
      }
    }
    return this;
  }

  /** Resposta d'impuls: soroll amb caiguda exponencial, tancant-se; `clar` = brillantor (superfícies dures). */
  resposta(segons, preretard, reflexions, clar) {
    const c = this.ctx;
    const sr = c.sampleRate;
    const n = Math.max(1, Math.floor(sr * segons));
    const ir = c.createBuffer(2, n, sr);
    const tau = segons / 5.5;
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      const ret = Math.floor((preretard + ch * 0.0016) * sr);
      let f = 0;
      for (let i = ret; i < n; i++) {
        const sobre = Math.exp(-(i - ret) / sr / tau);
        f += (clar * 0.75 * sobre + 0.05) * (this.rnd() * 2 - 1 - f);
        d[i] = f * sobre;
      }
      for (const [q, a] of reflexions) {
        const i = ret + Math.floor(q * sr) + ch * 23;
        if (i < n) d[i] += a * (ch ? 0.84 : 1);
      }
    }
    return ir;
  }

  /** Hi ha context en marxa i no s'ha silenciat? Crea el graf el primer cop. */
  preparat() {
    if (!this.actiu) return false;
    if (!this.ctx) {
      if (!so.ctx) {
        try { so.desperta?.(); } catch { /* sense navegador */ }
        return false;
      }
      if (!so.canals) return false;
      this.munta(so.ctx);
    }
    if (this.ctx.state && this.ctx.state !== 'running') return false;
    return !so.mut;
  }

  /* ------------------------------------------------------------- l'oient */

  /** On és l'oient i cap on mira (a cada fotograma). El gir és el del motor 3D. */
  escolta(x, z, gir) {
    const o = this.oient;
    o.x = x; o.z = z; o.gir = gir; o.situat = true;
    const L = this.ctx?.listener;
    if (!L) return;
    const fx = -Math.sin(gir);
    const fz = -Math.cos(gir);
    if (L.positionX) {
      L.positionX.value = x; L.positionY.value = 0; L.positionZ.value = z;
      L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else if (L.setPosition) {
      L.setPosition(x, 0, z);
      L.setOrientation(fx, 0, fz, 0, 1, 0);
    }
    if ((this._ptick = (this._ptick || 0) + 1) % 15 === 1) this.perfilOient = perfilEn(x, z);
  }

  paretsMon() {
    if (!this.parets) {
      try { this.parets = generaParets(); } catch { this.parets = []; }
    }
    return this.parets;
  }

  distancia(x, z) {
    return this.oient.situat ? Math.hypot(x - this.oient.x, z - this.oient.z) : 0;
  }

  /** Quantes parets hi ha entre l'oient i el punt. */
  oclusio(x, z) {
    if (!this.oient.situat) return 0;
    return comptaParets(this.paretsMon(), this.oient.x, this.oient.z, x, z);
  }

  /* -------------------------------------------------------- fer sonar */

  /**
   * Fa sonar un esdeveniment de la taula.
   * @param {string} id
   * @param {{x?:number, z?:number, vol?:number, pitch?:number, clau?:string, prio?:number, [k:string]:any}} [op]
   *   Amb x,z el so és 3D; sense, va centrat (cos, interfície).
   * @returns la veu, o null si s'ha descartat (lluny, repetit, sense veus lliures o sense àudio)
   */
  sona(id, op = {}) {
    const def = EVENTS[id];
    if (!def || !this.preparat()) return null;
    const c = this.ctx;
    const now = c.currentTime;
    const clau = op.clau || id;
    if (def.rep) {
      const ult = this.ultim.get(clau);
      if (ult != null && now - ult < def.rep) { this.stats.repetides++; return null; }
    }
    const espacial = def.espacial && op.x != null && op.z != null && this.oient.situat;
    const dist = espacial ? this.distancia(op.x, op.z) : 0;
    if (espacial && dist > this.config.abast * def.abast) { this.stats.lluny++; return null; }
    const aud = espacial ? atenuacio(dist) : 1;
    const prioEf = prioritatEfectiva(op.prio ?? def.prio, aud);

    if (this.vius.size >= this.config.maxVeus) {
      const v = triaVictima(this.vius, prioEf);
      if (!v) { this.stats.descartades++; return null; }
      this.treu(v, 0.04);
      this.stats.robades++;
    }
    this.ultim.set(clau, now);

    const t0 = now + 0.005;
    const k = (op.pitch ?? 1) * (1 + def.varia * (this.rnd() * 2 - 1));
    const veu = new Veu(this, id, def, op, t0);
    veu.k = k;
    veu.prioEf = prioEf;
    veu.inici = now;
    veu.protegida = false;
    veu.espacial = espacial;
    veu.x = op.x; veu.z = op.z;

    // Graf: ent → oclusió → [panner] → guany → sec + reverb
    const ent = c.createGain();
    veu.ent = ent;
    const vol = (op.vol ?? 1) * def.vol * (1 + 0.17 * (this.rnd() * 2 - 1));
    const sal = c.createGain();
    sal.gain.value = Math.max(0.0002, vol * (op.gran ?? 1));
    veu.sal = sal;
    const oc = c.createBiquadFilter();
    oc.type = 'lowpass';
    oc.Q.value = 0.5;
    veu.oc = oc;
    const parets = espacial ? this.oclusio(op.x, op.z) : 0;
    veu.parets = parets;
    oc.frequency.value = espacial ? tallOclusio(dist, parets) : 20000;
    ent.connect(oc);
    let cap = oc;
    if (espacial) {
      const pan = c.createPanner();
      const hrtf = this.stats.hrtfVius < this.config.maxHrtf;
      pan.panningModel = hrtf ? 'HRTF' : 'equalpower';
      veu.hrtf = hrtf;
      if (hrtf) { this.stats.hrtfVius = (this.stats.hrtfVius || 0) + 1; this.stats.hrtf++; }
      pan.distanceModel = 'inverse';
      pan.refDistance = this.config.ref;
      pan.rolloffFactor = this.config.rolloff;
      pan.maxDistance = 200;
      this._posa(pan, op.x, op.z);
      veu.pan = pan;
      oc.connect(pan);
      cap = pan;
      sal.gain.value *= Math.pow(guanyOclusio(parets), 1);
    }
    cap.connect(sal);
    sal.connect(this.dry);
    const classe = op.sala ? op.sala.classe : classeInfectada(this.nivellOient, this.perfilOient.classe);
    const ret = this.retorns[classe];
    if (ret) {
      const env = c.createGain();
      // Més reverb com més lluny (la proporció directe/reverb és la pista de distància) i darrere d'una paret.
      env.gain.value = (def.reverb ?? 0.32) * (0.35 + 0.65 * clamp(dist / 22, 0, 1) + 0.12 * parets) * [1, 1.2, 1.35, 1.5][this.nivellOient];
      sal.connect(env);
      env.connect(ret);
      veu.env = env;
    }
    try {
      def.build(veu, { ...op, k });
    } catch (e) {
      this.treu(veu, 0);
      if (typeof console !== 'undefined') console.error('[sfx]', id, e);
      return null;
    }
    this.vius.add(veu);
    this.stats.iniciades++;
    if (!veu.llarga) {
      veu.timer = setTimeout(() => this.treu(veu, 0), Math.max(0, (veu.fi - now) * 1000) + 250);
    } else {
      veu.protegida = false;
    }
    if (def.duck) this.duck(def.duck === true ? undefined : def.duck);
    return veu;
  }

  _posa(pan, x, z) {
    if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = 0; pan.positionZ.value = z; } else pan.setPosition?.(x, 0, z);
  }

  /** Desmunta una veu (amb un petit fade-out si cal evitar un clic). */
  treu(v, fade = 0.06) {
    if (!this.vius.has(v)) return;
    this.vius.delete(v);
    if (v.hrtf) this.stats.hrtfVius = Math.max(0, (this.stats.hrtfVius || 1) - 1);
    clearTimeout(v.timer);
    const c = this.ctx;
    const t = c.currentTime;
    if (fade > 0) {
      v.sal.gain.cancelScheduledValues(t);
      v.sal.gain.setValueAtTime(v.sal.gain.value, t);
      v.sal.gain.linearRampToValueAtTime(0.0001, t + fade);
    }
    const fi = () => {
      for (const f of v.fonts) { try { f.stop(); } catch { /* ja parat */ } }
      for (const n of [...v.nodes, v.ent, v.oc, v.pan, v.sal, v.env]) { try { n?.disconnect(); } catch { /* fet */ } }
    };
    if (fade > 0) setTimeout(fi, fade * 1000 + 30); else fi();
  }

  apagaTot() {
    for (const v of [...this.vius]) this.treu(v, 0.05);
    this.emissors.clear();
    this.remots.clear();
    this.vP = null;
    this.faseAnt = null;
    this.cos.mort = true;
  }

  /* --------------------------------------------------------------- ducking */

  /** Abaixa la música (el guany `out` del motor de BandaSonora) i la deixa tornar. */
  duck(o = {}) {
    const m = (typeof globalThis !== 'undefined' && globalThis.BandaSonora?.motor?.out) || null;
    if (!m || !this.ctx) return;
    const { prof, mant, rel } = { ...this.config.duck, ...o };
    const t = this.ctx.currentTime;
    const g = m.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(1 - prof, t, 0.012);
    g.setTargetAtTime(1, t + mant, rel / 3);
    this.stats.ducks = (this.stats.ducks || 0) + 1;
  }

  /* ------------------------------------------------------ API de conveniència */

  _sup(x, z) {
    return perfilEn(x, z).superficie;
  }

  /**
   * Una passa. `propi`: del jugador (centrat, forta); si no, 3D a (x,z).
   * @param {{x?:number, z?:number, propi?:boolean, correr?:boolean, agaxat?:boolean}} o
   */
  passa(o = {}) {
    const propi = o.propi !== false && o.x == null;
    const x = propi ? this.oient.x : o.x;
    const z = propi ? this.oient.z : o.z;
    const mode = o.agaxat ? 'agaxat' : o.correr ? 'corre' : 'camina';
    const sup = o.superficie || this._sup(x, z);
    this.peu = !this.peu;
    if (propi && this.ctx) this.corrAte = o.correr ? this.ctx.currentTime + 1.4 : 0;
    return this.sona(`pas.${sup}.${mode}`, {
      x: propi ? undefined : x, z: propi ? undefined : z, peu: this.peu, clau: propi ? 'pas-propi' : `pas-${o.id ?? ''}`, prio: propi ? 5 : 2.5, vol: propi ? 0.85 : 1,
    });
  }

  /** Un tret. Propi: centrat; d'un altre: 3D. L'eco depèn de la sala on es dispara. */
  dispar(o = {}) {
    const x = o.x ?? this.oient.x;
    const z = o.z ?? this.oient.z;
    const perfil = perfilEn(x, z);
    const sala = { ...perfil, classe: classeInfectada(this.nivellOient, perfil.classe) }; // una sala infectada ressona fosca i llarga
    return this.sona('arma.dispar', { x: o.x, z: o.z, eco: ecoSala(sala), sala, vol: o.x == null ? 0.9 : 1, clau: o.x == null ? 'dispar-propi' : `dispar-${o.id ?? ''}` });
  }

  porta(obre, o = {}) {
    return this.sona(obre ? 'porta.obre' : 'porta.tanca', o);
  }

  /** Recollir (`agafa`) o usar un objecte del catàleg de `server/objectes.js`. */
  objecte(id, accio = 'usa', o = {}) {
    const ev = `obj.${accio}.${id}`;
    return EVENTS[ev] ? this.sona(ev, o) : null;
  }

  /**
   * Un zombi (de la vista): `tipus` = grunyit | rugit | jadeig | arrossega | ataca.1-3 | mossegada | porta |
   * aturdit | mor | aixeca | alerta | boss.rugit. Cada id té la seva veu (to i timbre); el boss, més a
   * prop, més greu i més fort. Les parets l'amorteixen (oclusió) però no l'amaguen: se sent a través.
   */
  zombi(e, tipus = 'grunyit') {
    const dist = this.distancia(e.x, e.z);
    const variant = e.boss ? { ...VARIANT_BASE, pitch: 1 } : variantZombi(e.id);
    // Boss: a 30 m sona a 0,8 del seu to; a 2 m, a 0,52.
    const pitch = e.boss ? 0.52 + 0.28 * clamp(dist / 30, 0, 1) : variant.pitch;
    const gran = e.boss ? 1 + 0.5 * (1 - clamp(dist / 25, 0, 1)) : 1;
    return this.sona(`zombi.${tipus}`, { x: e.x, z: e.z, boss: !!e.boss, pitch, gran, variant, clau: `z-${tipus}-${e.id ?? ''}` });
  }

  /* ----------------------------------------------------- estat del cos */

  /** Vida, por i mort del jugador: governen el batec i la respiració (l'esforç el posen els passos de córrer). */
  estatCos({ vida = 100, vidaMax = 100, susto = 0, mort = false } = {}) {
    Object.assign(this.cos, { vida, vidaMax, susto, mort });
    this.refrescaCos(this.ctx?.currentTime ?? 0);
  }

  refrescaCos(now) {
    const c = this.cos;
    c.corrent = now < this.corrAte;
    c.estres = estresDe({ vida: c.vida, vidaMax: c.vidaMax, susto: c.susto, corrent: c.corrent });
    c.nivell = nivellRespiracio(c.estres, c.corrent);
  }

  /* ----------------------------------------------------------- emissors */

  /**
   * Un emissor ambiental (fluorescent, monitor, goteig, generador, alarma, ràdio).
   * @param {string} id
   * @param {'fluorescent'|'monitor'|'goteig'|'generador'|'alarma'|'radio'} tipus
   */
  emissor(id, tipus, o = {}) {
    if (this.emissors.has(id)) { Object.assign(this.emissors.get(id), o); return this.emissors.get(id); }
    const e = { id, tipus, x: o.x, z: o.z, estat: 'viu', bpm: o.bpm ?? 74, critic: !!o.critic, proxim: 0, veu: null, ...o, creat: this.ctx?.currentTime ?? 0 };
    this.emissors.set(id, e);
    return e;
  }

  treuEmissor(id) {
    const e = this.emissors.get(id);
    if (!e) return;
    if (e.veu) this.treu(e.veu, 0.3);
    this.emissors.delete(id);
  }

  /** Emissors fixos d'una nit: un fluorescent al centre de cada sala i passadís, goteres, generador al magatzem. */
  ambientNit() {
    for (const s of SALES) {
      this.emissor(`llum-${s.id}`, 'fluorescent', { x: (s.x[0] + s.x[1]) / 2, z: (s.z[0] + s.z[1]) / 2 });
    }
    for (const p of PASSADISSOS) {
      const cx = (p.x[0] + p.x[1]) / 2;
      const cz = (p.z[0] + p.z[1]) / 2;
      if (p.id === 'v') { this.emissor('llum-v-a', 'fluorescent', { x: cx, z: -9 }); this.emissor('llum-v-b', 'fluorescent', { x: cx, z: 9 }); this.emissor('llum-v-c', 'fluorescent', { x: cx, z: 26 }); } else {
        this.emissor(`llum-${p.id}-a`, 'fluorescent', { x: cx - 17, z: cz });
        this.emissor(`llum-${p.id}-b`, 'fluorescent', { x: cx + 17, z: cz });
      }
    }
    const mag = SALES.find((s) => s.id === 'magatzem');
    if (mag) this.emissor('generador', 'generador', { x: mag.x[1] - 3, z: mag.z[0] + 3 });
    const gotes = [['urgencies', 0.3, 0.7], ['uci', 0.7, 0.3], ['entrada', 0.6, 0.5]];
    for (const [sid, fx, fz] of gotes) {
      const s = SALES.find((q) => q.id === sid);
      if (s) this.emissor(`goteig-${sid}`, 'goteig', { x: s.x[0] + (s.x[1] - s.x[0]) * fx, z: s.z[0] + (s.z[1] - s.z[0]) * fz });
    }
  }

  /** Les llums s'apaguen o tornen (situació «apagada»): els fluorescents callen i el generador es nota més. */
  llums(enMarxa) {
    if (this.llumsOn === enMarxa) return;
    const primer = this.llumsOn === undefined;
    this.llumsOn = enMarxa;
    if (primer && enMarxa) return;
    this.sona(enMarxa ? 'llum.torna' : 'llum.apagon');
    for (const e of this.emissors.values()) {
      if (e.tipus === 'fluorescent' && e.veu) { this.treu(e.veu, enMarxa ? 0.05 : 0.5); e.veu = null; }
    }
  }

  /** Un monitor d'ECG a un llit; `mor()` el converteix en línia plana i després s'apaga. */
  monitor(id, o = {}) {
    return this.emissor(`monitor-${id}`, 'monitor', { ...o });
  }

  /* ---------------------------------------------------------------- tick */

  tick() {
    if (!this.ctx || !this.preparat()) return;
    const now = this.ctx.currentTime;
    this._cos(now);
    this._infeccio(now);
    this._emissors(now);
    this._remots(now);
  }

  _cos(now) {
    const c = this.cos;
    if (c.mort || !this.actiu) return;
    this.refrescaCos(now);
    const { estres, nivell, corrent } = c;
    if (estres > 0.22 && now >= c.proxBatec) {
      const bpm = bpmDe(estres);
      this.sona('cos.batec', { forca: 0.25 + 0.75 * estres, clau: 'batec' });
      c.proxBatec = now + 60 / bpm;
    }
    if ((nivell > 0 || corrent) && now >= c.proxResp) {
      this.sona('cos.respira', { nivell, clau: 'respira' });
      c.proxResp = now + [1.2, 0.8, 0.46][nivell] * 1.1;
    }
  }

  _emissors(now) {
    if (!this.emissors.size) return;
    const llargs = [];
    for (const e of this.emissors.values()) {
      if (e.x == null) continue;
      e.dist = this.distancia(e.x, e.z);
      if (e.tipus === 'fluorescent' || e.tipus === 'generador' || e.tipus === 'radio' || e.persistent) llargs.push(e);
      else this._discret(e, now);
    }
    // Brunzits: només els més propers (límit) i dins l'abast; els altres no gasten veu.
    llargs.sort((a, b) => a.dist - b.dist);
    llargs.forEach((e, i) => {
      const id = { fluorescent: 'llum.brunzit', generador: 'generador', radio: 'radio.estatica' }[e.tipus];
      const apagat = e.tipus === 'fluorescent' && this.llumsOn === false;
      const dins = !apagat && i < this.config.maxLlargues && e.dist < this.config.abast * (EVENTS[id].abast || 1);
      if (dins && !e.veu) {
        e.veu = this.sona(id, { x: e.x, z: e.z, clau: `ll-${e.id}`, prio: 1.5 + (i < 3 ? 0.5 : 0) });
      } else if (!dins && e.veu) {
        this.treu(e.veu, 0.4);
        e.veu = null;
      } else if (e.veu && this.vius.has(e.veu)) {
        // Posició, distància i oclusió d'una font que dura: es refresquen sense refer-la.
        if (!e.proxRef || now >= e.proxRef) {
          e.proxRef = now + 0.3;
          const p = this.oclusio(e.x, e.z);
          e.veu.oc.frequency.setTargetAtTime(tallOclusio(e.dist, p), now, 0.1);
          e.veu.sal.gain.setTargetAtTime(Math.max(0.0002, EVENTS[id].vol * guanyOclusio(p) * (e.tipus === 'fluorescent' ? this.facInf : 1)), now, 0.1);
        }
        if (e.tipus === 'fluorescent' && now >= (e.proxParp ??= now + 4 + this.rnd() * 20)) {
          e.proxParp = now + 8 + this.rnd() * 30;
          if (this.rnd() < 0.55) {
            this.sona('llum.parpelleig', { x: e.x, z: e.z, clau: `parp-${e.id}` });
            e.veu.sal.gain.setTargetAtTime(0.0002, now, 0.004);
            e.veu.sal.gain.setTargetAtTime(Math.max(0.0002, EVENTS[id].vol), now + 0.35, 0.03);
          }
        }
      } else if (e.veu && !this.vius.has(e.veu)) {
        e.veu = null; // robada pel límit de veus: es torna a demanar al pròxim tick
      }
    });
  }

  _discret(e, now) {
    if (e.dist > this.config.abast * 0.5) return;
    if (e.proxim && now < e.proxim) return;
    const o = { x: e.x, z: e.z, clau: `em-${e.id}` };
    if (e.tipus === 'goteig') {
      this.sona('goteig', o);
      e.proxim = now + 0.8 + this.rnd() * 3.2;
    } else if (e.tipus === 'monitor') {
      if (e.estat === 'viu') {
        this.sona(e.critic ? 'monitor.alarma' : 'monitor.pip', { ...o, critic: e.critic });
        e.proxim = now + (e.critic ? 0.9 : 60 / e.bpm);
      } else if (e.estat === 'mor') {
        this.sona('monitor.plana', o);
        e.estat = 'apagat';
        e.proxim = now + 3.4;
      } else if (e.estat === 'apagat') {
        this.sona('monitor.apaga', o);
        this.emissors.delete(e.id);
      }
    } else if (e.tipus === 'alarma') {
      this.sona('alarma.puls', o);
      e.proxim = now + 0.95;
    }
  }

  /* ---- infecció de les sales ----------------------------------------- */

  /**
   * Posa les sales infectades (`vista.infeccio = [{sala, nivell, grau, progres}]`).
   * Si no hi ha `infeccioEv` (servidor sense llista d'esdeveniments), fa sonar el stinger comparant nivells.
   */
  infeccio(llista, primer = false, perDiferencia = true) {
    const nova = Array.isArray(llista) ? llista.filter((e) => e && e.sala != null) : [];
    if (!primer && perDiferencia) {
      for (const e of nova) {
        const abans = nivellSala(this.inf, e.sala);
        const ara = nivellSala(nova, e.sala);
        if (ara > abans) this.stingerInfeccio(e.sala, ara);
      }
    }
    this.inf = nova;
  }

  /** Una sala puja de nivell: stinger, més fort com més a prop (res a més de 45 m). */
  stingerInfeccio(sala, nivell) {
    const s = caixaSala(sala);
    if (!s) return;
    const d = distCaixa(s, this.oient.x, this.oient.z);
    if (d >= 45) return;
    this.sona('inf.puja', { nivell, gran: 0.35 + 0.65 * (1 - d / 45), clau: `inf-puja-${sala}` });
    try { globalThis.BandaSonora?.stinger?.('infectat'); } catch { /* la música és opcional */ }
  }

  /** Els esdeveniments nous de `vista.infeccioEv` (per id creixent): cada tipus té el seu so, 3D si té lloc. */
  esdevenimentsInfeccio(llista, portes = []) {
    if (!Array.isArray(llista)) return;
    for (const e of llista) {
      if (!(e.id > this.ultEvInf)) continue;
      this.ultEvInf = e.id;
      const s = caixaSala(e.sala);
      const centre = s ? { x: (s.x[0] + s.x[1]) / 2, z: (s.z[0] + s.z[1]) / 2 } : {};
      const clau = `iev-${e.id}`;
      const d = s ? distCaixa(s, this.oient.x, this.oient.z) : 0;
      const prop = clamp(1 - d / 45, 0.15, 1);
      switch (e.tipus) {
        case 'nivell': this.stingerInfeccio(e.sala, e.nivell); break;
        case 'baixa': if (d < 30) this.sona('inf.baixa', { clau }); break;
        case 'nido': if (d < 60) this.sona('inf.nido', { ...centre, gran: prop, clau }); break;
        case 'nido.mort': if (d < 60) this.sona('inf.nido.mort', { ...centre, gran: prop, clau }); break;
        case 'ferit': this.sona('inf.ferit', { ...centre, clau }); break;
        case 'brot': this.sona('inf.brot', { x: e.x ?? centre.x, z: e.z ?? centre.z, clau }); break;
        case 'sella': {
          const pt = portes.find((q) => q.sala === e.sala && q.paret === e.paret);
          this.sona('inf.sella', { x: pt?.x ?? centre.x, z: pt?.z ?? centre.z, clau });
          break;
        }
        case 'desinfecta': this.sona('inf.neteja', { ...centre, clau }); break;
        default: break; // 'inici' i futurs: res a sonar
      }
    }
  }

  _infeccio(now) {
    const I = intensitatsInfeccio(this.inf, this.oient.x, this.oient.z);
    const abans = this.nivellOient;
    this.nivellOient = this.oient.situat ? I.nivell : 0;
    this.facInf = 1 - 0.55 * I[1];
    if (abans === 0 && this.nivellOient > 0) this.sona('inf.entra', { nivell: this.nivellOient, clau: 'inf-entra' });
    if (abans > 0 && this.nivellOient === 0) this.sona('inf.surt', { clau: 'inf-surt' });
    for (const l of [1, 2, 3]) {
      const c = this.infCapes[l];
      c.int += (I[l] - c.int) * 0.1; // ~1 s de transició
      const id = `inf.ambient.${l}`;
      if (c.veu && !this.vius.has(c.veu)) c.veu = null;
      if (c.int > 0.02 && !c.veu) c.veu = this.sona(id, { clau: id, prio: 2 });
      if (c.veu) {
        if (c.int < 0.01) { this.treu(c.veu, 1); c.veu = null; } else c.veu.sal.gain.setTargetAtTime(Math.max(0.0002, EVENTS[id].vol * c.int), now, 0.25);
      }
    }
    const p = this.infProx;
    const al = (x) => x + this.rnd();
    const prop = (r) => { const a = this.rnd() * 6.283; const d = 3 + this.rnd() * r; return { x: this.oient.x + Math.cos(a) * d, z: this.oient.z + Math.sin(a) * d }; };
    if (I[2] > 0.3 && now >= p.resp) { this.sona('inf.respira', { ...prop(7), gran: I[2] }); p.resp = now + 3.5 + al(3.5); }
    if (I[2] > 0.3 && now >= p.gota) { this.sona('inf.goteig', { ...prop(9), gran: I[2] }); p.gota = now + 1.2 + al(2.8); }
    if (I[3] > 0.3 && now >= p.clic) { this.sona('inf.clic', { ...prop(8), gran: I[3] }); p.clic = now + 2 + al(4); }
    if (I[3] > 0.3 && now >= p.xiu) { this.sona('inf.xiuxiueig', { ...prop(6), gran: I[3] }); p.xiu = now + 7 + al(8); }
    if (I[3] > 0.3 && now >= p.batec) { this.sona('inf.batec', { gran: I[3] }); p.batec = now + 1.6; }
  }

  /* ---- remots (companys i zombis): els passos entre vistes ----- */

  _remots(now) {
    if (!this.remots.size) return;
    const dt = Math.min(0.2, now - (this._ultRem ?? now));
    this._ultRem = now;
    for (const [id, r] of this.remots) {
      if (r.mort) continue;
      if (r.zombi) {
        const dist = this.distancia(r.x, r.z);
        const z = { x: r.x, z: r.z, boss: r.boss, id: r.id };
        if (r.estat === 'persegueix') {
          if (dist < 24 && now >= (r.proxJade ??= now + 1.2)) { this.zombi(z, 'jadeig'); r.proxJade = now + 2 + this.rnd() * 1.5; }
          r.enc = r.vel < 0.3 ? (r.enc || 0) + dt : 0;
          if (r.enc > 0.8 && now >= (r.proxPorta ?? 0)) { this.zombi(z, 'porta'); r.proxPorta = now + 1.1 + this.rnd() * 0.4; } // encallat contra una porta
        } else if (r.estat === 'camina') {
          r.enc = 0;
          if (r.vel > 0.3 && now >= (r.proxArr ??= now + 1 + this.rnd() * 3)) { this.zombi(z, 'arrossega'); r.proxArr = now + 3 + this.rnd() * 4; }
          if (now >= (r.proxGrun ??= now + 4 + this.rnd() * 10)) { this.zombi(z, 'grunyit'); r.proxGrun = now + 8 + this.rnd() * 14; }
        }
      }
      if (r.vel < 0.4) continue;
      r.acc += r.vel * dt;
      const corre = r.zombi && r.estat === 'persegueix' && r.vel > 2.2;
      const gran = r.zombi ? (corre ? 1.5 : 1.05) : r.vel > 3.6 ? 1.9 : 1.4;
      if (r.acc >= gran) {
        r.acc -= gran;
        const x = r.x + r.vx * 0.1;
        const z = r.z + r.vz * 0.1;
        if (r.zombi) this.sona(corre ? 'pas.zombi.corre' : 'pas.zombi', { x, z, clau: `pz-${id}`, vol: r.boss ? 1.4 : 1, pitch: r.boss ? 0.6 : variantZombi(r.id).pitch });
        else this.passa({ x, z, id, correr: r.vel > 3.6, propi: false });
      }
    }
  }

  /* ------------------------------------------------ adaptador de la vista */

  /**
   * Tradueix la `vista()` del servidor a sons (per diferència amb l'anterior): TOT el que canvia fa algun
   * so; la taula `TAULA_VISTA` diu quin. Idempotent: cridable a cada vista rebuda.
   */
  alVista(v) {
    if (!v) return;
    const abans = this.vP;
    const ara = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const fase = v.fase || v.estat || 'nit';
    if (this.faseAnt != null && fase !== this.faseAnt) {
      if (fase === 'cinematica') this.sona('fase.cinematica');
      else if (fase === 'resultats') this.sona('fase.resultats');
      else if (fase === 'final') this.sona(v.final?.guanya ? 'fase.final.victoria' : 'fase.final.derrota');
    }
    this.faseAnt = fase;
    const enNit = fase === 'nit';
    const j = v.jo || {};
    if (!enNit) {
      if (abans?.enNit) { this.apagaTot(); this.infeccio([], true); this.faseAnt = fase; }
      this.vP = { enNit: false };
      return;
    }
    const entra = !abans?.enNit;
    if (entra) { // entrar a la nit
      this.cos.mort = false;
      this.llumsOn = undefined;
      this.bossVist = false;
      this.ambientNit();
      this.infeccio(v.infeccio, true);
      this.ultEvInf = Math.max(0, ...(v.infeccioEv || []).map((e) => e.id)); // l'historial d'abans de la nit no torna a sonar
      if (this.faseAnt != null && abans) this.sona('fase.nit.inici');
    }
    const P = entra ? null : abans;
    const dtv = P ? Math.max(0.05, ara - P.ara) : 0.3;

    // Jugador: ferit, mort, reaparició, habilitat a punt.
    const dany = !!(P && j.vida != null && P.vida != null && j.vida < P.vida - 0.5);
    if (P) {
      if (dany) this.sona('jugador.ferit', { vol: clamp((P.vida - j.vida) / 30, 0.5, 1.2) });
      if (P.viu !== false && j.viu === false) { this.sona('jugador.mor'); this.cos.mort = true; }
      if (P.viu === false && j.viu !== false) { this.cos.mort = false; this.sona('jugador.reneix'); }
      if (j.habilitat?.llesta && P.hab === false) this.sona('hab.llesta');
    }

    // Zombis: susto, alerta, atacs, dany, mort, aixecar-se, boss.
    let prop = Infinity;
    const zNous = new Map();
    for (const z of v.zombis || []) {
      const pz = P?.zombis.get(z.id);
      const vx = pz ? (z.x - pz.x) / dtv : 0;
      const vz = pz ? (z.z - pz.z) / dtv : 0;
      const atordit = (z.atordit || 0) > 0;
      zNous.set(z.id, { x: z.x, z: z.z, vida: z.vida, estat: z.estat, boss: !!z.boss, atordit });
      const mort = z.estat === 'mort';
      const r = this.remots.get(`z${z.id}`) || { acc: 0 };
      Object.assign(r, { x: z.x, z: z.z, vx, vz, vel: Math.hypot(vx, vz), zombi: true, boss: !!z.boss, mort, estat: z.estat, id: z.id });
      this.remots.set(`z${z.id}`, r);
      const d = this.distancia(z.x, z.z);
      if (!mort) prop = Math.min(prop, d * (z.estat === 'persegueix' || z.estat === 'ataca' ? 1 : 1.6));
      if (!pz) {
        if (z.boss && !this.bossVist && !mort) { this.bossVist = true; this.zombi(z, 'boss.rugit'); }
        continue;
      }
      if (pz.vida != null && z.vida < pz.vida && !mort) this.sona('impacte.carn', { x: z.x, z: z.z, clau: `ic-${z.id}`, vol: 0.8 });
      if (pz.estat !== 'mort' && mort) this.zombi(z, 'mor');
      if (pz.estat === 'mort' && !mort) this.zombi(z, 'aixeca');
      if (pz.estat !== 'persegueix' && z.estat === 'persegueix' && !mort) { this.zombi(z, 'alerta'); if (z.boss) this.zombi(z, 'boss.rugit'); }
      if (pz.estat !== 'ataca' && z.estat === 'ataca') this.zombi(z, `ataca.${1 + Math.floor(this.rnd() * 3)}`);
      if (z.estat === 'ataca' && dany && d < 5) this.zombi(z, 'mossegada');
      if (atordit && !pz.atordit) this.zombi(z, 'aturdit');
    }
    for (const id of [...this.remots.keys()]) if (id[0] === 'z' && !(v.zombis || []).some((z) => `z${z.id}` === id)) this.remots.delete(id);
    const susto = Number.isFinite(prop) ? clamp((16 - prop) / 16, 0, 1) : 0;
    this.estatCos({ vida: j.vida ?? 100, vidaMax: j.vidaMax ?? 100, susto, mort: j.viu === false });

    // Companys: passos, morts i reaparicions.
    const cNous = new Map();
    const cViu = new Map();
    for (const cm of v.companys || []) {
      if (cm.x == null) continue;
      cViu.set(cm.rol, cm.viu !== false && !cm.fora);
      if (P && P.cViu.get(cm.rol) === true && cm.viu === false) this.sona('company.mor', { x: cm.x, z: cm.z, clau: `cm-${cm.rol}` });
      if (P && P.cViu.get(cm.rol) === false && cm.viu !== false) this.sona('company.reneix', { x: cm.x, z: cm.z, clau: `cr-${cm.rol}` });
      if (cm.viu === false || cm.fora) continue;
      const pc = P?.companys.get(cm.rol);
      const vx = pc ? (cm.x - pc.x) / dtv : 0;
      const vz = pc ? (cm.z - pc.z) / dtv : 0;
      cNous.set(cm.rol, { x: cm.x, z: cm.z });
      const r = this.remots.get(`c${cm.rol}`) || { acc: 0 };
      Object.assign(r, { x: cm.x, z: cm.z, vx, vz, vel: Math.min(6, Math.hypot(vx, vz)), zombi: false, mort: false });
      this.remots.set(`c${cm.rol}`, r);
    }
    for (const id of [...this.remots.keys()]) if (id[0] === 'c' && !cNous.has(id.slice(1))) this.remots.delete(id);

    // Ferits: monitors, llits que rodolen, cura/mort.
    const fNous = new Map();
    for (const f of v.ferits || []) {
      fNous.set(f.id, { x: f.x, z: f.z });
      const pf = P?.ferits.get(f.id);
      if (!this.emissors.has(`monitor-${f.id}`)) {
        this.monitor(f.id, { x: f.x, z: f.z, bpm: f.fitxa === 'vermella' ? 118 : 74, critic: f.fitxa === 'vermella' });
        if (P) this.sona('llit.rodes', { x: f.x, z: f.z, clau: `ll-${f.id}` });
      } else if (pf && Math.hypot(f.x - pf.x, f.z - pf.z) > 0.25) {
        this.sona('llit.rodes', { x: f.x, z: f.z, clau: `ll-${f.id}` });
      }
    }
    if (P) {
      const curats = (v.curats ?? 0) > (P.curats ?? 0);
      for (const [id, pf] of P.ferits) {
        if (fNous.has(id)) continue;
        const m = this.emissors.get(`monitor-${id}`);
        if (curats) {
          this.sona('cura.fi', { x: pf.x, z: pf.z });
          if (m) m.estat = 'apagat';
        } else if (m) m.estat = 'mor';
      }
    }
    for (const id of [...this.emissors.keys()]) {
      if (id.startsWith('monitor-') && !fNous.has(id.slice(8)) && this.emissors.get(id).estat === 'viu') this.emissors.delete(id);
    }

    // Pistoles: una que apareix (cau a terra) o que se l'emporta un altre.
    const pistoles = new Map((v.pistoles || []).map((q) => [q.id, { x: q.x, z: q.z }]));
    if (P) {
      for (const [id, pi] of pistoles) if (!P.pistoles.has(id)) this.sona('arma.cau', { x: pi.x, z: pi.z, clau: `pc-${id}` });
      for (const [id, pi] of P.pistoles) if (!pistoles.has(id)) this.sona('arma.agafa', { x: pi.x, z: pi.z, clau: `pa-${id}` });
    }

    // Situacions i efectes: apagada, portes, alarmes, noves, resoltes.
    const ll = (v.sit?.llumsApagats || 0) > 0;
    this.llums(!ll);
    const sit = v.situacio;
    const clauSit = sit && sit.estat === 'activa' ? emissorDeSituacio(sit.id) : null;
    for (const t of ['alarma', 'generador', 'radio']) {
      const id = `situacio-${t}`;
      if (clauSit === t && sit.x != null) {
        if (!this.emissors.has(id)) {
          this.emissor(id, t, { x: sit.x, z: sit.z, persistent: t !== 'alarma' });
          if (t === 'generador') this.sona('generador.arrenca', { x: sit.x, z: sit.z });
          if (t === 'radio') this.sona('radio.crida', { x: sit.x, z: sit.z });
        }
      } else this.treuEmissor(id);
    }
    const sitIds = new Set((v.situacions || (sit ? [sit] : [])).map((q) => q.id));
    if (P) for (const q of v.situacions || (sit ? [sit] : [])) if (!P.sitIds.has(q.id)) this.sona('situacio.nova', { x: q.x, z: q.z, clau: `sn-${q.id}` });
    if (P && sit && P.sitId === sit.id && P.sitEstat === 'activa' && sit.estat === 'resolta') {
      this.sona(sit.exit ? 'minijoc.complet' : 'minijoc.fallo');
    }
    const portes = (v.sit?.portes || []).length;
    if (P && portes > P.portes) this.sona('porta.bloqueja', { x: v.sit.portes[portes - 1]?.x, z: v.sit.portes[portes - 1]?.z });

    // Minijocs cooperatius, xat i temps.
    const msgs = new Set((j.minijocMsgs || []).map((m) => m.seq));
    if (P) for (const m of msgs) if (!P.msgs.has(m)) { this.sona('minijoc.msg', { clau: 'mj-msg' }); break; }
    const convit = j.minijocConvit?.instancia ?? null;
    if (P && convit != null && convit !== P.convit) this.sona('minijoc.convit');
    const xatN = (v.xat || []).length;
    if (P && xatN > P.xatN) this.sona('xat.rep');
    const resta = v.restants;
    if (P && Number.isFinite(resta) && Number.isFinite(P.restants) && resta < P.restants) {
      for (const t of [30, 20, 10, 5, 4, 3, 2, 1]) if (P.restants > t && resta <= t) this.sona('nit.avis', { clau: `na-${t}` });
    }

    // Infecció de les sales.
    const perEv = Array.isArray(v.infeccioEv);
    this.infeccio(v.infeccio, false, !perEv);
    if (perEv) this.esdevenimentsInfeccio(v.infeccioEv, v.infeccioPortes);

    this.vP = {
      enNit: true, ara, vida: j.vida, viu: j.viu, curats: v.curats, zombis: zNous, companys: cNous, cViu, ferits: fNous,
      pistoles, portes, sitId: sit?.id, sitEstat: sit?.estat, sitIds, msgs, convit, xatN, restants: resta, hab: j.habilitat?.llesta,
    };
  }

  /**
   * Enganxa el so a una instància de `Zombis` (zombis.js) sense tocar aquest fitxer:
   * silencia els seus sons vells i redirigeix tret, buit, agafar, rebut, gruny i trets d'altres.
   */
  enganxaZombis(z) {
    if (!z || z._sfx) return z;
    z._sfx = true;
    z.so = { bufec() {}, to() {} }; // els sons vells, muts
    z.soDispar = () => this.dispar();
    z.soBuida = () => this.sona('arma.buit');
    z.soAgafa = () => {}; // agafar pistola/objecte sona des d'`alRuta`
    z.soRebut = () => {};
    // Els gruns, l'alerta i els atacs surten de `alVista` (per diferència de vistes): aquí callen perquè no sonin dues vegades.
    z.grunyeix = () => {};
    const tretAlie = z.tretAlie?.bind(z);
    if (tretAlie) {
      z.tretAlie = (t) => {
        const so0 = z.so;
        tretAlie(t);
        z.so = so0;
        this.dispar({ x: t.x, z: t.z, id: t.id });
        if (t.impacte) this.sona('impacte.carn', { x: t.x + t.dx * 10, z: t.z + t.dz * 10, vol: 0.7 });
        else this.sona('impacte.paret', { x: t.x + t.dx * 20, z: t.z + t.dz * 20, vol: 0.7, clau: 'imp-paret' });
      };
    }
    return z;
  }

  /* ---------------------------------------------------------------- proves */

  /**
   * Un analitzador estèreo (esquerra/dreta) penjat de la sortida final de `so`
   * (després del canal, el compressor i el volum general): és el que arriba
   * als altaveus. Només per a proves i per a la pàgina d'escolta.
   */
  mesura() {
    if (this.tap) return this.tap;
    const c = this.ctx;
    const sp = c.createChannelSplitter(2);
    (so.mestre || this.sortida).connect(sp);
    const mk = (i) => { const a = c.createAnalyser(); a.fftSize = 4096; a.smoothingTimeConstant = 0; sp.connect(a, i); return a; };
    const tot = c.createAnalyser();
    tot.fftSize = 8192;
    tot.smoothingTimeConstant = 0;
    (so.mestre || this.sortida).connect(tot);
    this.tap = { L: mk(0), R: mk(1), tot, sr: c.sampleRate };
    return this.tap;
  }
}

export const sfx = new Sfx();
export { Sfx };
if (typeof window !== 'undefined') window.Sfx = sfx;
