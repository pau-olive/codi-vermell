/* ==========================================================================
   CODI VERMELL — banda sonora
   --------------------------------------------------------------------------
   Música procedural amb Web Audio, sense cap fitxer (funciona sense xarxa).
   Comparteix l'AudioContext de `so.js` (un sol context per pestanya) i penja
   de la seva sortida general, de manera que la N i el volum general també
   manen sobre la música.

   MODEL. La música no són "cançons": són CINC CAPES que sonen sempre i només
   canvien de volum amb una rampa suau (el crossfade):

     pad     acords sostinguts (serra desafinada + passabaix)
     pols    batec greu, com un cor
     perc    soroll rítmic i toms
     tensio  clúster dissonant + soroll que puja
     melodia el leitmotiv (del ROL) o un motiu genèric

   L'estat musical és una funció PURA de quatre entrades (vegeu `combina`):
   fase, situació, amenaça (distància al zombi) i rol. Això fa que les
   taules es puguin provar des de Node sense tocar l'àudio.

   Cada ROL té el seu leitmotiv: escala, tempo, arrel i TIMBRE propis.
     direccio     llautó (serres), lidi,           88 bpm  — marxa solemne
     infermeria   campana (sinus+parcials), pent. menor, 58 bpm — arpegi tou
     logistica    pols quadrat (pluck), mixolidi, 112 bpm — ostinato mecànic
     comunicacio  campana FM, tons sencers,        76 bpm  — sincopat de ping

   AUTOPLAY. Res no sona fins al primer gest (clic/tecla/toc): `init()`
   registra els oients, el primer gest desperta `so` i engega el motor. Tot el
   que es demani abans s'aplica llavors.
   ========================================================================== */

'use strict';

import { so } from './so.js';

/* ============================================================ LÒGICA PURA */

export const ROLS = ['direccio', 'infermeria', 'logistica', 'comunicacio'];
export const CAPES = ['pad', 'pols', 'perc', 'tensio', 'melodia'];
export const FASES = ['menu', 'cinematica', 'nit', 'resultats', 'final'];

const MODES = {
  menor: [0, 3, 7],
  major: [0, 4, 7],
  dis: [0, 1, 6], // clúster amb trítono
  sus: [0, 5, 7],
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const capes = (o) => ({ pad: 0, pols: 0, perc: 0, tensio: 0, melodia: 0, ...o });

/**
 * Música de FASE. `nit` (1..4) fa créixer la tensió de la cinemàtica; a la nit
 * jugable la 1-2 és tranquil·la i la 3-4 d'alerta. Resultats: trista si hi ha
 * dues o més morts, èpica si no. Final: victòria o derrota.
 */
export function estatFase(nom, { nit = 1, morts = 0, guanya = false } = {}) {
  const n = Math.round(clamp(nit, 1, 4));
  const k = (n - 1) / 3; // 0..1
  switch (nom) {
    case 'cinematica':
      return {
        nom: `cinematica-${n}`, arrel: 55 * 2 ** ((n - 1) / 12), mode: 'dis' , disson: 0.2 + 0.8 * k, brillantor: 500 + 900 * k,
        tempo: 52 + 24 * k,
        capes: capes({ pad: 0.5, pols: 0.12 + 0.55 * k, perc: n >= 3 ? 0.12 + 0.2 * (n - 3) : 0, tensio: 0.25 + 0.6 * k, melodia: 0 }),
      };
    case 'nit': {
      const alerta = n >= 3;
      return {
        nom: alerta ? `nit-alerta-${n}` : `nit-calma-${n}`, arrel: 55, mode: alerta ? 'dis' : 'menor', disson: alerta ? 0.4 + 0.2 * (n - 3) : 0.1,
        brillantor: alerta ? 900 + 300 * (n - 3) : 600, tempo: alerta ? 100 + 20 * (n - 3) : 56 + 6 * (n - 1),
        capes: capes(alerta
          ? { pad: 0.4, pols: 0.45 + 0.15 * (n - 3), perc: 0.25 + 0.3 * (n - 3), tensio: 0.3 + 0.25 * (n - 3), melodia: 0 }
          : { pad: 0.45, pols: 0.18, perc: 0, tensio: 0.08 + 0.06 * (n - 1), melodia: 0 }),
      };
    }
    case 'resultats': {
      const trist = morts >= 2;
      return trist
        ? { nom: 'resultats-trist', arrel: 55 * 2 ** (-2 / 12), mode: 'menor', disson: 0, brillantor: 700, tempo: 50, capes: capes({ pad: 0.6, melodia: 0.55, pols: 0.05 }) }
        : { nom: 'resultats-epic', arrel: 55 * 2 ** (3 / 12), mode: 'major', disson: 0, brillantor: 1800, tempo: 84, capes: capes({ pad: 0.6, melodia: 0.5, pols: 0.35, perc: 0.3 }) };
    }
    case 'final':
      return guanya
        ? { nom: 'final-victoria', arrel: 55 * 2 ** (5 / 12), mode: 'major', disson: 0, brillantor: 2400, tempo: 96, capes: capes({ pad: 0.7, melodia: 0.6, pols: 0.4, perc: 0.5 }) }
        : { nom: 'final-derrota', arrel: 55 * 2 ** (-4 / 12), mode: 'menor', disson: 0.45, brillantor: 450, tempo: 44, capes: capes({ pad: 0.5, tensio: 0.4, melodia: 0.3 }) };
    case 'menu':
    default:
      return { nom: 'menu', arrel: 55, mode: 'sus', disson: 0, brillantor: 800, tempo: 60, capes: capes({ pad: 0.5, melodia: 0.2 }) };
  }
}

/**
 * Tipus musicals de situació. `capes` són increments sobre la fase; `durada`
 * (s) és quant dura abans de tornar sol a la fase (null = fins que es cridi
 * `situacio(null)`); `stinger` sona un cop en entrar.
 */
export const TIPUS = {
  foscor: { capes: { pad: -0.2, tensio: 0.4, pols: 0.2 }, mode: 'dis', disson: 0.3, tempoMul: 0.9, stinger: 'apagon', durada: 18 },
  emergencia: { capes: { perc: 0.4, pols: 0.3, tensio: 0.15 }, tempoMul: 1.25, stinger: 'alarma', durada: 14 },
  infeccio: { capes: { tensio: 0.5, pols: 0.2 }, mode: 'dis', disson: 0.5, stinger: 'infectat', durada: 16 },
  mecanic: { capes: { perc: 0.2, tensio: 0.15 }, tempoMul: 1.1, stinger: 'mecanic', durada: 12 },
  ajuda: { capes: { pad: 0.1, melodia: 0.3, tensio: -0.2 }, stinger: 'confirma', durada: 10 },
  comunicacio: { capes: { melodia: 0.25, tensio: 0.05 }, stinger: 'telefon', durada: 10 },
  logistica: { capes: { perc: 0.15, pols: 0.1 }, tempoMul: 1.05, stinger: 'avis', durada: 10 },
  persecucio: { capes: { pols: 0.6, perc: 0.6, tensio: 0.3 }, tempoMul: 1.5, stinger: 'persegueix', durada: null },
  boss: { capes: { tensio: 0.5, pols: 0.4, perc: 0.5, pad: 0.2 }, mode: 'dis', disson: 1, arrelSemi: -5, tempoMul: 1.2, stinger: 'boss', durada: null },
  arma: { capes: { perc: 0.2, tensio: 0.1 }, stinger: 'pistola', durada: 6 },
  mort: { capes: { pad: 0.15, tensio: -0.2, pols: -0.2, perc: -0.3, melodia: 0.2 }, mode: 'menor', disson: 0, stinger: 'mort', durada: 12 },
  reneix: { capes: { pad: 0.1, melodia: 0.25 }, mode: 'major', stinger: 'reapareix', durada: 8 },
  silenci: { capes: { pad: -0.25, perc: -1, pols: 0.05, tensio: 0.25 }, mode: 'dis', disson: 0.4, tempoMul: 0.8, stinger: 'avis', durada: 14 },
  neutre: { capes: { tensio: 0.1 }, stinger: 'avis', durada: 8 },
};

/** Id de situació -> tipus. Els ids del catàleg real que no hi siguin cauen a PARAULES i després a 'neutre'. */
export const SITUACIONS = {
  apagon: 'foscor', apagada: 'foscor', foscor: 'foscor', llums_fora: 'foscor',
  ferit_critic: 'emergencia', ferit_critico: 'emergencia', alarma: 'emergencia', alarma_incendi: 'emergencia', codi_vermell: 'emergencia', hemorragia: 'emergencia', parada_cardiaca: 'emergencia',
  sala_infectada: 'infeccio', infectat: 'infeccio', infectats: 'infeccio', quarantena: 'infeccio', mossegada: 'infeccio', contagi: 'infeccio',
  generador: 'mecanic', averia: 'mecanic', ascensor: 'mecanic', porta_encallada: 'mecanic', aigua: 'mecanic', gas: 'mecanic',
  curar: 'ajuda', medicacio: 'ajuda', descans: 'ajuda', ajuda: 'ajuda', rescat: 'ajuda',
  telefon: 'comunicacio', radio: 'comunicacio', trucada: 'comunicacio', missatge: 'comunicacio', familiar: 'comunicacio',
  falta_oxigen: 'logistica', subministrament: 'logistica', farmacia: 'logistica', magatzem: 'logistica', falta_material: 'logistica', sang: 'logistica',
  persecucio: 'persecucio', perseguit: 'persecucio',
  boss: 'boss', zombi_zero: 'boss', zombi_boss: 'boss',
  pistola: 'arma', dispar: 'arma', arma: 'arma',
  mort: 'mort', mor: 'mort',
  // Catàleg real (public/situacions.js), ids amb guionet normalitzats a guió baix.
  generador_baix: 'mecanic', ambulancia_ferit: 'emergencia', falta_medicina: 'logistica', alarma_intrusos: 'emergencia',
  radio_avis: 'comunicacio', finestra_trencada: 'infeccio', barricada_urgencies: 'emergencia', fragments: 'ajuda',
  triatge_massiu: 'emergencia', armari_bloquejat: 'mecanic', bomba_gas: 'mecanic', infectat_ocult: 'infeccio',
  quadre_oxigen: 'logistica', camilla_evacuacio: 'emergencia', doble_front: 'emergencia', ona_final: 'emergencia',
  ferida_cap: 'emergencia', torn_silenci: 'silenci', refugiats: 'ajuda',
  reneix: 'reneix', reapareix: 'reneix',
};

/** Paraules a l'id/etiquetes per a ids desconeguts (primera que coincideix). */
const PARAULES = [
  [/boss|zero/, 'boss'],
  [/persegu|corre|fuig/, 'persecucio'],
  [/apag|foscor|llum|electric|corrent/, 'foscor'],
  [/infect|zombi|mossega|contagi|quarant|virus/, 'infeccio'],
  [/alarm|critic|crític|urgen|hemorr|parada|incendi|sang_|ferit/, 'emergencia'],
  [/generador|avari|averi|ascensor|encallad|aigua|gas|fuita|mecan/, 'mecanic'],
  [/cura|medic|ajuda|calma|descans|rescat|supervivent/, 'ajuda'],
  [/radio|telefon|trucad|comunic|missatge|veu|megafon/, 'comunicacio'],
  [/subminis|stock|falta|magatzem|oxigen|farmaci|material|logist|recurs/, 'logistica'],
  [/pistol|dispar|arma|municio/, 'arma'],
  [/mort|morir|cadaver/, 'mort'],
];

/**
 * Resol una situació a un tipus musical. Ordre: id exacte -> etiquetes/tipus
 * donats -> paraules de l'id -> 'neutre'. Mai torna res buit.
 * @returns {{id:string, tipus:string, via:string, def:object}}
 */
export function resolSituacio(id, { tipus = null, etiquetes = [] } = {}) {
  const clau = String(id ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]+/g, '_');
  const dona = (t, via) => ({ id: clau, tipus: t, via, def: TIPUS[t] });
  if (SITUACIONS[clau]) return dona(SITUACIONS[clau], 'id');
  for (const e of [tipus, ...etiquetes].filter(Boolean)) {
    const c = String(e).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (TIPUS[c]) return dona(c, 'etiqueta');
    if (SITUACIONS[c]) return dona(SITUACIONS[c], 'etiqueta');
    for (const [re, t] of PARAULES) if (re.test(c)) return dona(t, 'etiqueta');
  }
  for (const [re, t] of PARAULES) if (re.test(clau)) return dona(t, 'paraula');
  return dona('neutre', 'defecte');
}

/** Leitmotiv de cada rol. motiu: [[grau|null, durada en meitats de temps]...]; grau 7 = octava. */
export const LEITMOTIVS = {
  direccio: {
    nom: 'Direcció', timbre: 'llauto', arrel: 146.83, escala: [0, 2, 4, 6, 7, 9, 11], tempo: 88, nivell: 1.5,
    motiu: [[0, 2], [4, 1], [7, 2], [4, 1], [5, 2], [2, 2], [4, 3], [null, 1], [0, 2], [4, 1], [7, 1], [9, 3], [null, 1]],
  },
  infermeria: {
    nom: 'Infermeria', timbre: 'campana', arrel: 220, escala: [0, 3, 5, 7, 10], tempo: 58, nivell: 1,
    motiu: [[0, 2], [2, 2], [4, 2], [7, 2], [4, 2], [3, 2], [2, 2], [1, 2], [null, 2]],
  },
  logistica: {
    nom: 'Logística', timbre: 'pols', arrel: 164.81, escala: [0, 2, 4, 5, 7, 9, 10], tempo: 112, nivell: 1.6,
    motiu: [[0, 1], [0, 1], [2, 1], [0, 1], [4, 1], [0, 1], [2, 1], [0, 1], [0, 1], [0, 1], [5, 1], [0, 1], [4, 1], [null, 1], [2, 1], [null, 1]],
  },
  comunicacio: {
    nom: 'Comunicació', timbre: 'fm', arrel: 392, escala: [0, 2, 4, 6, 8, 10], tempo: 76, nivell: 1.4,
    motiu: [[0, 1], [null, 1], [3, 2], [1, 1], [null, 2], [4, 1], [2, 2], [null, 1], [5, 3], [null, 2]],
  },
};

/** Motiu genèric (sense rol): campana lenta en menor. */
export const GENERIC = {
  nom: 'Genèric', timbre: 'campana', arrel: 220, escala: [0, 3, 5, 7, 10], tempo: 52, nivell: 0.7,
  motiu: [[0, 4], [2, 4], [1, 4], [null, 4], [3, 4], [2, 4], [0, 6], [null, 2]],
};

/** Freqüència d'un grau (pot passar de l'escala: cada len graus = una octava). */
export function freqGrau(lm, grau) {
  const len = lm.escala.length;
  const oct = Math.floor(grau / len);
  const idx = ((grau % len) + len) % len;
  return lm.arrel * 2 ** ((lm.escala[idx] + 12 * oct) / 12);
}

/** Amenaça 0..1 a partir de la distància en metres (≤3 m: 1; ≥30 m o buit: 0). */
export function nivellAmenaca(distancia) {
  if (distancia == null || !Number.isFinite(distancia)) return 0;
  return clamp(((30 - distancia) / 27)) ** 1.5;
}

/**
 * L'estat musical final. Pura i determinista.
 * @param {{fase?:object, situacio?:object|null, amenaca?:number, persegueix?:boolean, rol?:string|null, destacat?:string|null}} s
 */
export function combina({ fase, situacio = null, amenaca = 0, persegueix = false, rol = null, destacat = null }) {
  const f = fase || estatFase('menu');
  const c = { ...f.capes };
  let tempo = f.tempo;
  let mode = f.mode;
  let disson = f.disson;
  let arrel = f.arrel;
  if (situacio?.def) {
    const d = situacio.def;
    for (const k of Object.keys(d.capes || {})) c[k] += d.capes[k];
    if (d.mode) mode = d.mode;
    if (d.disson != null) disson = Math.max(disson, d.disson);
    if (d.tempoMul) tempo *= d.tempoMul;
    if (d.arrelSemi) arrel *= 2 ** (d.arrelSemi / 12);
  }
  const a = clamp(amenaca);
  if (a > 0) {
    c.tensio += 0.6 * a;
    c.pols += 0.7 * a;
    c.perc += 0.45 * a * a;
    tempo *= 1 + 0.6 * a;
    disson = Math.max(disson, 0.5 * a);
    if (persegueix && a > 0.2) { c.perc += 0.3; c.pols += 0.15; tempo *= 1.2; }
  }
  const leit = rol && LEITMOTIVS[rol] ? rol : null;
  if (leit) c.melodia += 0.3; // el teu rol s'infiltra a l'ambient
  if (destacat && LEITMOTIVS[destacat]) { c.melodia = Math.max(c.melodia, 0.95); c.pad *= 0.6; c.perc *= 0.4; c.tensio *= 0.4; c.pols *= 0.4; }
  for (const k of CAPES) c[k] = clamp(c[k]);
  return {
    capes: c, tempo: clamp(tempo, 30, 170), mode, accord: MODES[mode] || MODES.menor, disson: clamp(disson),
    arrel, brillantor: f.brillantor, fase: f.nom, rol: destacat && LEITMOTIVS[destacat] ? destacat : leit,
    amenaca: a,
  };
}

/** Taula completa situació -> música (per als tests i per documentar). */
export function taulaSituacions(ids = Object.keys(SITUACIONS)) {
  return ids.map((id) => {
    const r = resolSituacio(id);
    return { id, tipus: r.tipus, via: r.via, stinger: r.def.stinger, capes: r.def.capes };
  });
}

/* ========================================================== MOTOR D'ÀUDIO */

const CLAU = 'codi-vermell-musica';
const NIVELL_CAPA = { pad: 0.22, pols: 0.5, perc: 0.28, tensio: 0.2, melodia: 0.5 };
const LOOKAHEAD = 1.2;
const STINGERS = ['incident', 'alarma', 'apagon', 'infectat', 'mecanic', 'confirma', 'telefon', 'avis', 'boss', 'persegueix', 'zombi', 'pistola', 'dispar', 'mort', 'reapareix', 'victoria', 'derrota'];

function prefsDesades() {
  try {
    const j = JSON.parse(localStorage.getItem(CLAU) || '{}');
    return { vol: Number.isFinite(j.vol) ? clamp(j.vol) : 0.55, mut: j.mut === true };
  } catch {
    return { vol: 0.55, mut: false };
  }
}

class BandaSonora {
  constructor() {
    const p = prefsDesades();
    this.vol = p.vol;
    this.mutat = p.mut;
    this.config = { xfade: 1.8, nomesCapes: null };
    this.ctx = null;
    this.motor = null;
    this.analitzador = null;
    this.vius = 0; // veus (oscil·ladors d'una nota) vives ara mateix
    this.s = {
      fase: estatFase('menu'), faseNom: 'menu', situacio: null, sitFins: 0,
      amenaca: 0, amenacaObj: 0, persegueix: false, rol: null, destacat: null, destFins: 0,
    };
    this.cataleg = null;
    this.iniciat = false;
    this.arrencat = false;
    this.cursors = { pols: 0, perc: 0, mel: 0, melIdx: 0, melKey: '' };
    this.ultimZombi = -99;
    this.gra = 0.31;
    this.historial = []; // últimes crides, per als tests
  }

  /* ------------------------------------------------------------- arrencada */

  /**
   * Prepara la banda sonora (idempotent). No sona res fins al primer gest.
   * @param {{tecla?:boolean}} [opcions] tecla:false no instal·la la M.
   */
  init({ tecla = true } = {}) {
    if (this.iniciat) return this;
    this.iniciat = true;
    if (typeof window === 'undefined') return this;
    const gest = () => {
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) removeEventListener(ev, gest, true);
      this.arrenca();
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, gest, true);
    if (tecla) {
      addEventListener('keydown', (e) => {
        if (e.code !== 'KeyM' || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        // A la pantalla final la M du al menú (joc-nit.js): allà, Majúscula+M.
        if (this.s.faseNom === 'final' && !e.shiftKey) return;
        this.mute();
      });
    }
    this.carregaCataleg();
    // Si el context ja existeix i corre (altre mòdul l'ha despertat), arrenca.
    if (so.ctx && so.ctx.state === 'running') this.arrenca();
    return this;
  }

  /** Desperta `so`, munta el motor i comença a programar notes. */
  arrenca() {
    if (this.arrencat) return;
    so.desperta();
    if (!so.ctx) return;
    this.arrencat = true;
    this.munta(so.ctx);
  }

  /** Munta el motor sobre un context donat (els tests li'n poden passar un). */
  munta(ctx) {
    this.ctx = ctx;
    const c = ctx;
    const out = c.createGain();
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -14; lim.knee.value = 8; lim.ratio.value = 10; lim.attack.value = 0.003; lim.release.value = 0.15;
    const sortida = c.createGain();
    sortida.gain.value = this.mutat ? 0 : this.vol;
    out.connect(lim); lim.connect(sortida);
    sortida.connect(so.mestre || c.destination);
    const an = c.createAnalyser();
    an.fftSize = 8192; an.smoothingTimeConstant = 0;
    sortida.connect(an);
    this.analitzador = an;

    const capaG = {};
    for (const k of CAPES) { capaG[k] = c.createGain(); capaG[k].gain.value = 0; capaG[k].connect(out); }
    const stg = c.createGain(); stg.gain.value = 1; stg.connect(out);

    // PAD: 3 notes de l'acord × 2 serres desafinades + sub sinus, passabaix amb LFO lent.
    const padF = c.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 600; padF.Q.value = 0.7;
    padF.connect(capaG.pad);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.11;
    const lfoG = c.createGain(); lfoG.gain.value = 160; lfo.connect(lfoG); lfoG.connect(padF.frequency); lfo.start();
    const pad = [];
    for (let i = 0; i < 3; i++) for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det; o.frequency.value = 55 * 2;
      const g = c.createGain(); g.gain.value = 0.12; o.connect(g); g.connect(padF); o.start(); pad.push({ o, i });
    }
    const sub = c.createOscillator(); sub.type = 'sine'; sub.frequency.value = 55;
    const subG = c.createGain(); subG.gain.value = 0.35; sub.connect(subG); subG.connect(capaG.pad); sub.start();

    // TENSIÓ: dues serres (quinta que es va tancant cap al trítono) + soroll passabanda.
    const tA = c.createOscillator(); tA.type = 'sawtooth'; tA.frequency.value = 110;
    const tB = c.createOscillator(); tB.type = 'sawtooth'; tB.frequency.value = 165;
    const tF = c.createBiquadFilter(); tF.type = 'lowpass'; tF.frequency.value = 500; tF.Q.value = 2;
    const tG = c.createGain(); tG.gain.value = 0.3;
    const trem = c.createGain(); trem.gain.value = 0.7;
    const tLfo = c.createOscillator(); tLfo.frequency.value = 3;
    const tLfoG = c.createGain(); tLfoG.gain.value = 0.3; tLfo.connect(tLfoG); tLfoG.connect(trem.gain);
    tA.connect(tF); tB.connect(tF); tF.connect(tG); tG.connect(trem); trem.connect(capaG.tensio);
    const sor = c.createBufferSource(); sor.buffer = this.bufSoroll(c); sor.loop = true;
    const sF = c.createBiquadFilter(); sF.type = 'bandpass'; sF.frequency.value = 800; sF.Q.value = 1.5;
    const sG = c.createGain(); sG.gain.value = 0.25; sor.connect(sF); sF.connect(sG); sG.connect(capaG.tensio);
    tA.start(); tB.start(); tLfo.start(); sor.start();

    this.motor = { capaG, stg, sortida, out, padF, pad, sub, tA, tB, tF, tLfo, sF, sor: this.bufSoroll(c), lfo };
    this.motor.nodesFixos = [lfo, tA, tB, tLfo, sor, sub, ...pad.map((p) => p.o)];
    const t = c.currentTime;
    this.cursors.pols = t + 0.1; this.cursors.perc = t + 0.1; this.cursors.mel = t + 0.1;
    this.aplica(true);
    this.timer = setInterval(() => this.bucle(), 100);
    this.bucle();
  }

  /** Desmunta el motor (tests / sortir del joc). */
  atura() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (!this.motor) return;
    const t = this.ctx.currentTime;
    this.motor.sortida.gain.cancelScheduledValues(t);
    this.motor.sortida.gain.setTargetAtTime(0, t, 0.05);
    const m = this.motor; this.motor = null; this.arrencat = false;
    setTimeout(() => { for (const n of m.nodesFixos) try { n.stop(); } catch { /* ja aturat */ } try { m.sortida.disconnect(); } catch { /* fet */ } }, 400);
  }

  bufSoroll(c) {
    if (this._buf && this._buf.sampleRate === c.sampleRate) return this._buf;
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this._buf = b;
    return b;
  }

  /* ------------------------------------------------------------------- API */

  /**
   * Canvi de fase del joc.
   * @param {'menu'|'cinematica'|'nit'|'resultats'|'final'} nom
   * @param {{nit?:number, morts?:number, guanya?:boolean}} [o]
   */
  fase(nom, o = {}) {
    const antic = this.s.faseNom;
    this.s.faseNom = nom;
    this.s.fase = estatFase(nom, o);
    this.s.situacio = null; // les situacions no travessen de fase
    this.s.persegueix = false;
    if (nom !== 'nit') this.s.amenacaObj = 0;
    this.nota('fase', { nom, ...o });
    if (nom === 'cinematica' && antic !== nom) this.stinger('incident');
    if (nom === 'final') this.stinger(o.guanya ? 'victoria' : 'derrota');
    this.aplica();
  }

  /**
   * Una situació del joc (id del catàleg). Fa sonar el stinger del seu tipus i
   * canvia les capes. `situacio(null)` la neteja.
   * @param {string|null} id
   * @param {{tipus?:string, etiquetes?:string[]}} [o] dades del catàleg, si es tenen
   */
  situacio(id, o = {}) {
    if (id == null) { this.s.situacio = null; this.nota('situacio', null); this.aplica(); return null; }
    const cat = this.cataleg?.get?.(String(id));
    const r = resolSituacio(id, { ...(cat ? { tipus: cat.tipus, etiquetes: cat.etiquetes || cat.tags || [cat.nom, cat.titol].filter(Boolean) } : {}), ...o });
    this.s.situacio = r;
    const d = r.def.durada;
    this.s.sitFins = d == null || !this.ctx ? Infinity : this.ctx.currentTime + d;
    this.nota('situacio', { id: r.id, tipus: r.tipus, via: r.via });
    if (r.def.stinger) this.stinger(r.def.stinger);
    this.aplica();
    return r;
  }

  /** Rol del jugador: el seu leitmotiv s'infiltra a la capa d'ambient. `rol(null)` el treu. */
  rol(nom) {
    this.s.rol = nom && LEITMOTIVS[nom] ? nom : null;
    this.nota('rol', this.s.rol);
    this.reiniciaMotiu();
    this.aplica();
  }

  /**
   * Pantalla de resultats: el leitmotiv d'un rol sona en primer pla uns segons.
   * @param {string} nom rol; @param {number} [segons=6]
   */
  rolTargeta(nom, segons = 6) {
    if (!LEITMOTIVS[nom]) return;
    this.s.destacat = nom;
    this.s.destFins = (this.ctx?.currentTime || 0) + segons;
    this.nota('rolTargeta', nom);
    this.reiniciaMotiu();
    this.aplica();
  }

  /**
   * Distància (m) al zombi més proper; cridable a cada fotograma. null/Infinity = cap.
   * @param {number|null} distancia @param {{persegueix?:boolean}} [o]
   */
  amenaça(distancia, { persegueix = false } = {}) {
    const a = nivellAmenaca(distancia);
    this.s.amenacaObj = a;
    this.s.persegueix = !!persegueix;
    if (a > 0.2 && this.s.amenaca <= 0.05 && this.ctx && this.ctx.currentTime - this.ultimZombi > 8) {
      this.ultimZombi = this.ctx.currentTime;
      this.stinger('zombi');
    }
  }
  amenaca(d, o) { return this.amenaça(d, o); } // àlies sense ç

  /** Stinger puntual (vegeu STINGERS). Els noms desconeguts es ignoren. */
  stinger(nom) {
    this.nota('stinger', nom);
    if (!this.motor || !STINGERS.includes(nom)) return false;
    this.sintetitza(nom, this.ctx.currentTime + 0.02);
    return true;
  }

  /** Silencia/reactiva NOMÉS la música (la N de so.js ho silencia tot). Torna true si sona. */
  mute() {
    this.mutat = !this.mutat;
    this.desaPrefs();
    this.aplicaVolum();
    return !this.mutat;
  }

  /** Volum de la música 0..1 (independent del general). */
  volum(v) {
    if (v !== undefined) { this.vol = clamp(v, 0, 1); this.desaPrefs(); this.aplicaVolum(); }
    return this.vol;
  }

  /** Llegeix `situacions.js` si existeix i en guarda el catàleg (per id). Silenciós si falta. */
  async carregaCataleg() {
    try {
      const mod = await import('./situacions.js');
      const c = new Map();
      const afegeix = (x) => { if (x && typeof x === 'object' && x.id != null) c.set(String(x.id), x); };
      for (const v of Object.values(mod)) {
        if (Array.isArray(v)) v.forEach(afegeix);
        else if (v && typeof v === 'object') { afegeix(v); for (const [k, e] of Object.entries(v)) if (e && typeof e === 'object' && (e.id != null || e.nom || e.titol || e.text)) afegeix(e.id != null ? e : { ...e, id: k }); }
      }
      if (c.size) this.cataleg = c;
    } catch { /* sense catàleg: tot va per la taula i les paraules */ }
    return this.cataleg;
  }

  /** Estat musical actual (calculat). */
  estat() {
    return combina({ fase: this.s.fase, situacio: this.s.situacio, amenaca: this.s.amenaca, persegueix: this.s.persegueix, rol: this.s.rol, destacat: this.s.destacat });
  }

  /* ------------------------------------------------ adaptador al joc */

  /**
   * Una sola crida per cada `vista()` del servidor (contracte de zombis):
   * deriva fase, nit, rol, morts/renaixements, pistola i boss. Idempotent: només
   * actua quan alguna cosa canvia. Accepta també l'`estat` antic ('nit','final'...).
   * @param {object} v vista del servidor
   * @param {{rol?:string}} [o]
   */
  alVista(v, { rol = null } = {}) {
    if (!v || typeof v !== 'object') return;
    const A = (this.ad ||= { clau: '', rol: null, viu: true, pistola: null, boss: false, sit: new Set(), zombis: [] });
    if (rol && rol !== A.rol) { A.rol = rol; this.rol(rol); }
    let fase = v.fase || ({ nit: 'nit', final: 'final', vestidor: 'menu', reunio: 'resultats' })[v.estat] || 'menu';
    if (!FASES.includes(fase)) fase = 'menu';
    const nit = Number(v.nit) || 1;
    const ultima = Array.isArray(v.resultats) ? v.resultats[v.resultats.length - 1] : null;
    const morts = Number(ultima?.morts) || 0;
    const guanya = !!(v.final ? v.final.guanya : false);
    const clau = `${fase}|${nit}|${fase === 'final' ? guanya : ''}`;
    if (clau !== A.clau) {
      A.clau = clau; A.boss = false; A.sit.clear();
      this.fase(fase, { nit, morts, guanya });
      if (fase === 'resultats' && A.rol) this.rolTargeta(A.rol, 7);
    }
    A.zombis = fase === 'nit' && Array.isArray(v.zombis) ? v.zombis.filter((z) => z && z.estat !== 'mort') : [];
    if (fase === 'nit') {
      if (nit >= 4 && !A.boss && A.zombis.some((z) => z.boss)) { A.boss = true; this.situacio('boss'); }
      const vius = [v.situacio, ...(Array.isArray(v.situacions) ? v.situacions : [])].map((s) => (s && typeof s === 'object' ? s.id : s)).filter(Boolean);
      for (const id of vius) if (!A.sit.has(id)) { A.sit.add(id); this.situacio(id); }
    }
    const jo = v.jo;
    if (jo) {
      if (A.viu && jo.viu === false) { A.viu = false; this.situacio('mort'); }
      else if (!A.viu && jo.viu === true) { A.viu = true; this.situacio('reneix'); }
      const mun = jo.pistola ? Number(jo.pistola.municio) : null;
      if (mun != null && A.pistola == null) this.situacio('pistola');
      else if (mun != null && A.pistola != null && mun < A.pistola) this.stinger('dispar');
      A.pistola = mun;
    }
  }

  /** Cridar a cada fotograma amb la posició del jugador: calcula la distància al zombi més proper. */
  alFotograma(x, z) {
    const zs = this.ad?.zombis;
    if (!zs || !zs.length || !Number.isFinite(x) || !Number.isFinite(z)) { if (this.s.amenacaObj) this.amenaça(null); return; }
    let d = Infinity; let pers = false;
    for (const q of zs) {
      const dd = Math.hypot(q.x - x, q.z - z);
      if (dd < d) { d = dd; pers = q.estat === 'persegueix' || q.estat === 'ataca'; }
    }
    this.amenaça(d, { persegueix: pers });
  }

  /* --------------------------------------------------------------- interns */

  nota(tipus, dada) {
    this.historial.push({ tipus, dada });
    if (this.historial.length > 200) this.historial.shift();
  }

  desaPrefs() {
    try { localStorage.setItem(CLAU, JSON.stringify({ vol: this.vol, mut: this.mutat })); } catch { /* privada */ }
  }

  aplicaVolum() {
    if (!this.motor) return;
    const t = this.ctx.currentTime;
    const g = this.motor.sortida.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(this.mutat ? 0 : this.vol * (this.duck ?? 1), t, this.duck < 1 ? 0.25 : 0.6);
  }

  /** Mentre algú parla (cinemàtica), la música baixa a un terç; en acabar torna. */
  abaixa(si) {
    this.duck = si ? 0.3 : 1;
    this.aplicaVolum();
  }

  reiniciaMotiu() {
    this.cursors.melIdx = 0;
    if (this.ctx) this.cursors.mel = Math.max(this.cursors.mel, this.ctx.currentTime + 0.05);
  }

  /** Porta els nodes persistents a l'estat calculat amb rampes (el crossfade). */
  aplica(immediat = false) {
    if (!this.motor) return;
    const c = this.ctx; const m = this.motor; const t = c.currentTime;
    const e = this.estat();
    const tc = immediat ? 0.01 : Math.max(0.05, this.config.xfade / 3);
    const solo = this.config.nomesCapes;
    for (const k of CAPES) {
      const v = solo && !solo.includes(k) ? 0 : e.capes[k] * NIVELL_CAPA[k];
      m.capaG[k].gain.setTargetAtTime(v, t, tc);
    }
    const arrelPad = e.arrel * 2;
    for (const p of m.pad) p.o.frequency.setTargetAtTime(arrelPad * 2 ** (e.accord[p.i] / 12), t, tc);
    m.sub.frequency.setTargetAtTime(e.arrel, t, tc);
    m.padF.frequency.setTargetAtTime(e.brillantor, t, tc);
    m.tA.frequency.setTargetAtTime(e.arrel * 2, t, tc);
    m.tB.frequency.setTargetAtTime(e.arrel * 2 * (1.5 - 0.0858 * e.disson - 0.06 * e.disson), t, tc);
    m.tF.frequency.setTargetAtTime(300 + 1800 * e.capes.tensio, t, tc);
    m.sF.frequency.setTargetAtTime(500 + 3500 * e.capes.tensio, t, tc);
    m.tLfo.frequency.setTargetAtTime(1.5 + e.tempo / 20, t, tc);
    this.ult = e;
  }

  bucle() {
    if (!this.motor) return;
    const c = this.ctx; const now = c.currentTime;
    // Expiracions
    if (this.s.situacio && now > this.s.sitFins) { this.s.situacio = null; this.nota('situacio', 'expirada'); this.s.dirty = true; }
    if (this.s.destacat && now > this.s.destFins) { this.s.destacat = null; this.reiniciaMotiu(); this.s.dirty = true; }
    // Amenaça suavitzada
    const dif = this.s.amenacaObj - this.s.amenaca;
    if (Math.abs(dif) > 0.005) { this.s.amenaca += dif * 0.35; this.s.dirty = true; }
    else if (dif !== 0) { this.s.amenaca = this.s.amenacaObj; this.s.dirty = true; }
    if (this.s.dirty) { this.s.dirty = false; this.aplica(); }
    const e = this.ult || this.estat();
    const fins = now + LOOKAHEAD;
    const K = this.cursors;
    const solo = this.config.nomesCapes;
    const actiu = (k) => e.capes[k] > 0.02 && (!solo || solo.includes(k));

    // POLS: lub-dub
    const bPols = 60 / e.tempo;
    if (K.pols < now) K.pols = now;
    while (K.pols < fins) {
      if (actiu('pols')) { this.llub(K.pols, 1); this.llub(K.pols + bPols * 0.22, 0.6); }
      K.pols += bPols;
    }
    // PERC: corxeres
    const dPerc = 30 / e.tempo;
    if (K.perc < now) K.perc = now;
    let pas = Math.round(K.perc / dPerc);
    while (K.perc < fins) {
      if (actiu('perc')) {
        if (pas % 4 === 0) this.tom(K.perc, 0.9, 90);
        else if (pas % 4 === 2) this.tom(K.perc, 0.5, 140);
        this.hat(K.perc, pas % 2 ? 0.5 : 0.25);
      }
      K.perc += dPerc; pas++;
    }
    // MELODIA
    const lm = e.rol ? LEITMOTIVS[e.rol] : GENERIC;
    const clauMel = e.rol || 'generic';
    if (K.melKey !== clauMel) { K.melKey = clauMel; K.melIdx = 0; K.mel = Math.max(now, K.mel); }
    if (K.mel < now) K.mel = now;
    const tempoMel = lm.tempo * (1 + (e.tempo / (this.s.fase.tempo || 60) - 1) * 0.4);
    const meitat = 30 / tempoMel;
    while (K.mel < fins) {
      const [grau, d] = lm.motiu[K.melIdx % lm.motiu.length];
      const durNota = d * meitat;
      if (grau != null && actiu('melodia')) this.veuMelodica(lm, freqGrau(lm, grau), K.mel, durNota);
      K.mel += durNota; K.melIdx++;
    }
  }

  /* ---- veus individuals. `vius` compta les que no han acabat. ---- */

  osc(tipus, f, t0, t1, desti) {
    const o = this.ctx.createOscillator(); o.type = tipus; o.frequency.setValueAtTime(f, t0);
    o.connect(desti); o.start(t0); o.stop(t1);
    this.vius++;
    o.onended = () => { this.vius--; try { o.disconnect(); } catch { /* fet */ } };
    return o;
  }

  env(t, pic, atac, durada, desti, final = 0.0001) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pic, t + atac);
    g.gain.exponentialRampToValueAtTime(final, t + durada);
    g.connect(desti);
    return g;
  }

  llub(t, v) {
    const g = this.env(t, 0.9 * v, 0.008, 0.28, this.motor.capaG.pols);
    const o = this.osc('sine', 80, t, t + 0.3, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.2);
  }

  tom(t, v, f) {
    const g = this.env(t, 0.8 * v, 0.004, 0.16, this.motor.capaG.perc);
    const o = this.osc('triangle', f * 1.6, t, t + 0.18, g);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
  }

  soroll(t, durada, pic, tipusFiltre, f, desti, atac = 0.002) {
    const s = this.ctx.createBufferSource(); s.buffer = this.bufSoroll(this.ctx);
    s.loopStart = 0; s.loop = true;
    const fl = this.ctx.createBiquadFilter(); fl.type = tipusFiltre; fl.frequency.value = f; fl.Q.value = 0.8;
    const g = this.env(t, pic, atac, durada, desti);
    s.connect(fl); fl.connect(g);
    s.start(t, Math.random()); s.stop(t + durada + 0.05);
    this.vius++;
    s.onended = () => { this.vius--; try { g.disconnect(); } catch { /* fet */ } };
    return fl;
  }

  hat(t, v) {
    this.soroll(t, 0.05, 0.3 * v, 'highpass', 6500, this.motor.capaG.perc);
  }

  /** Una nota d'un leitmotiv amb el timbre del rol. */
  veuMelodica(lm, f, t, dur) {
    const dest = this.motor.capaG.melodia;
    const v = lm.nivell;
    switch (lm.timbre) {
      case 'llauto': { // serres desafinades + passabaix que s'obre: metall solemne
        const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 1;
        fl.frequency.setValueAtTime(500, t); fl.frequency.linearRampToValueAtTime(2200, t + 0.08);
        const g = this.env(t, 0.34 * v, 0.04, Math.max(0.15, dur * 0.95), dest);
        fl.connect(g);
        for (const det of [-6, 6]) { const o = this.osc('sawtooth', f, t, t + dur + 0.1, fl); o.detune.value = det; }
        break;
      }
      case 'campana': { // sinus + parcials, caiguda llarga
        const g = this.env(t, 0.42 * v, 0.005, 1.8, dest);
        this.osc('sine', f, t, t + 1.9, g);
        const g2 = this.env(t, 0.16 * v, 0.005, 1.0, dest);
        this.osc('triangle', f * 2, t, t + 1.1, g2);
        const g3 = this.env(t, 0.07 * v, 0.003, 0.5, dest);
        this.osc('sine', f * 3.01, t, t + 0.6, g3);
        break;
      }
      case 'pols': { // quadrada ràpida amb filtre que cau: pluck mecànic
        const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 3;
        fl.frequency.setValueAtTime(3200, t); fl.frequency.exponentialRampToValueAtTime(380, t + 0.14);
        const g = this.env(t, 0.3 * v, 0.003, 0.2, dest);
        fl.connect(g);
        this.osc('square', f, t, t + 0.22, fl);
        break;
      }
      case 'fm': { // campana FM: modulador inharmònic
        const g = this.env(t, 0.4 * v, 0.003, 1.1, dest);
        const car = this.osc('sine', f, t, t + 1.2, g);
        const mod = this.ctx.createOscillator(); mod.frequency.value = f * 1.414;
        const mg = this.ctx.createGain(); mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.9);
        mod.connect(mg); mg.connect(car.frequency); mod.start(t); mod.stop(t + 1.2);
        this.vius++; mod.onended = () => { this.vius--; };
        break;
      }
      default: break;
    }
  }

  /* ---- stingers ---- */

  sintetitza(nom, t) {
    const d = this.motor.stg;
    const nt = (tipus, f0, f1, t0, dur, pic, fl) => {
      let dest = d;
      if (fl) { const b = this.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = fl; b.connect(d); dest = b; }
      const g = this.env(t0, pic, 0.006, dur, dest);
      const o = this.osc(tipus, f0, t0, t0 + dur + 0.05, g);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      return o;
    };
    const sw = (t0, dur, pic, f, tipus = 'lowpass') => this.soroll(t0, dur, pic, tipus, f, d, 0.01);
    switch (nom) {
      case 'incident': nt('sine', 110, 108, t, 3, 0.5); nt('sine', 164, 160, t, 2.2, 0.25); nt('sine', 271, 268, t, 1.5, 0.12); sw(t, 2.6, 0.12, 400); break;
      case 'alarma': for (let i = 0; i < 3; i++) { nt('square', 880, 880, t + i * 0.36, 0.16, 0.18, 1900); nt('square', 660, 660, t + i * 0.36 + 0.17, 0.16, 0.18, 1900); } break;
      case 'apagon': nt('sine', 240, 30, t, 1.3, 0.55); sw(t, 0.9, 0.2, 600); break;
      case 'infectat': nt('sawtooth', 233, 233, t, 1.6, 0.14, 900); nt('sawtooth', 247, 247, t, 1.6, 0.14, 900); nt('sawtooth', 330, 311, t + 0.1, 1.4, 0.09, 900); sw(t, 1.4, 0.12, 700); break;
      case 'mecanic': for (let i = 0; i < 3; i++) { nt('square', 70, 55, t + i * 0.2, 0.15, 0.3, 400); sw(t + i * 0.2, 0.08, 0.15, 1500); } break;
      case 'confirma': [523.25, 659.25, 783.99].forEach((f, i) => nt('sine', f, f, t + i * 0.09, 0.7, 0.28)); break;
      case 'telefon': for (let i = 0; i < 4; i++) nt('triangle', i % 2 ? 1320 : 1760, i % 2 ? 1320 : 1760, t + i * 0.12, 0.18, 0.2); break;
      case 'avis': for (const r of [0, 0.17]) nt('square', 1180, 1180, t + r, 0.09, 0.14, 2600); break;
      case 'boss': nt('sawtooth', 45, 45, t, 3, 0.4, 300); nt('sawtooth', 47.5, 47.5, t, 3, 0.4, 300); nt('sine', 90, 30, t, 1, 0.6); sw(t, 1.2, 0.2, 300); break;
      case 'persegueix': nt('sawtooth', 440, 466, t, 0.5, 0.2, 2500); nt('sawtooth', 622, 659, t, 0.5, 0.15, 2500); break;
      case 'zombi': { const o = nt('sawtooth', 75, 58, t, 1.1, 0.22, 700); o.detune.value = 15; sw(t, 1.0, 0.18, 500, 'bandpass'); break; }
      case 'pistola': sw(t, 0.05, 0.3, 3500, 'highpass'); nt('square', 1800, 900, t, 0.06, 0.15, 3000); sw(t + 0.12, 0.05, 0.25, 3000, 'highpass'); break;
      case 'dispar': nt('sine', 150, 38, t, 0.3, 0.7); sw(t, 0.28, 0.5, 3500); break;
      case 'mort': [330, 262, 220].forEach((f, i) => nt('sawtooth', f, f * 0.99, t + i * 0.45, 1.3, 0.14, 800)); break;
      case 'reapareix': [262, 330, 392, 523].forEach((f, i) => nt('sine', f, f, t + i * 0.1, 0.9, 0.22)); sw(t, 0.6, 0.12, 5000, 'highpass'); break;
      case 'victoria': [293.66, 369.99, 440, 587.33].forEach((f, i) => { nt('sawtooth', f, f, t + i * 0.2, 1.8 - i * 0.1, 0.17, 2200); }); break;
      case 'derrota': [220, 207.65, 196, 164.81].forEach((f, i) => nt('sawtooth', f, f * 0.98, t + i * 0.55, 2, 0.13, 600)); break;
      default: break;
    }
  }
}

export const STINGERS_LLISTA = STINGERS;
export const banda = new BandaSonora();
export { banda as BandaSonora };
if (typeof window !== 'undefined') window.BandaSonora = banda;
