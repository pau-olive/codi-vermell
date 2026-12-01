/* ==========================================================================
   CODI VERMELL — QUALITAT GRAFICA
   --------------------------------------------------------------------------
   Una sola font de veritat per a les opcions grafiques que el motor sap
   aplicar en calent. Funciona sol (guarda a localStorage) i, si hi ha el
   panell d'ajustos, hi parla: llegeix `Ajustos.get('qualitat.<clau>')` i
   reacciona a `Ajustos.on('canvi', ...)` (vegeu docs/rendiment.md).

       import { Qualitat } from './qualitat.js';   // o window.Qualitat
       Qualitat.get('escala');                    // valor efectiu
       Qualitat.set({ ombres: 'reals' });         // canvia i avisa el motor
       Qualitat.preset('ultra');                  // baix | mig | alt | ultra
       Qualitat.on((clau, valor, tot) => ...);    // retorna «desapunta»

   Res no es dibuixa a pantalla (cap comptador de fps; nomes amb ?depura).
   ========================================================================== */

const CLAU_DESAT = 'codi-vermell-qualitat';
// Versio dels ajustos grafics: si el jugador en tenia un de guardat d'abans (ultra, alt pesat), es torna a Classic una sola vegada.
try { if (typeof localStorage !== 'undefined' && localStorage.getItem('codi-vermell-q-v3') !== '1') { localStorage.removeItem(CLAU_DESAT); localStorage.setItem('codi-vermell-q-v3', '1'); } } catch { /* privada */ }

/** Cada opcio: tipus, limits i descripcio (el panell se'n pot construir). */
export const ESQUEMA = {
  escala:    { tipus: 'rang', min: 0.5, max: 2, pas: 0.05, nom: 'Escala de render', detall: 'multiplica la resolucio (1 = la de la pantalla; >1 = supermostreig)' },
  fps:       { tipus: 'opcions', valors: [0, 30, 60], nom: 'Limit de fps', detall: '0 = sense limit; vsync el decideix el navegador' },
  ombres:    { tipus: 'opcions', valors: ['cap', 'reals'], nom: 'Ombres' },
  ombraMida: { tipus: 'opcions', valors: [512, 1024, 2048, 4096], nom: 'Resolucio de l ombra' },
  antialias: { tipus: 'opcions', valors: ['cap', 'fxaa', 'smaa', 'msaa'], nom: 'Antialiasing', detall: 'FXAA/SMAA son de postproces; MSAA 4x va sobre el buffer de postproces (en calent)' },
  distancia: { tipus: 'rang', min: 50, max: 160, pas: 10, nom: 'Distancia de dibuix' },
  boira:     { tipus: 'rang', min: 0.6, max: 1.6, pas: 0.1, nom: 'Boira (1 = normal)' },
  anisotropia: { tipus: 'opcions', valors: [1, 4, 8, 16], nom: 'Anisotropia de textures' },
  lod:       { tipus: 'rang', min: 0.5, max: 2, pas: 0.1, nom: 'Qualitat del LOD (radis)' },
  particules: { tipus: 'rang', min: 0, max: 1, pas: 0.1, nom: 'Particules' },
  sang:      { tipus: 'interruptor', nom: 'Decals de sang' },
  llums:     { tipus: 'rang', min: 2, max: 12, pas: 1, nom: 'Llums reals a l escena' },
  fov:       { tipus: 'rang', min: 60, max: 110, pas: 1, nom: 'Camp de visio' },
  brillantor: { tipus: 'rang', min: 0.7, max: 1.4, pas: 0.05, nom: 'Brillantor' },
  contrast:  { tipus: 'rang', min: 0.7, max: 1.4, pas: 0.05, nom: 'Contrast' },
  grano:     { tipus: 'rang', min: 0, max: 0.15, pas: 0.01, nom: 'Gra de pel.licula (opcional)' },
  auto:      { tipus: 'interruptor', nom: 'Resolucio adaptativa automatica' },
  // --- postproces (public/postproces.js): tot apagat = cap cost
  ao:        { tipus: 'interruptor', nom: 'Oclusio ambiental (GTAO)' },
  aoForca:   { tipus: 'rang', min: 0.2, max: 1.5, pas: 0.05, nom: 'Forca de l oclusio ambiental' },
  bloom:     { tipus: 'interruptor', nom: 'Bloom (fluorescents, llanterna, trets)' },
  bloomForca: { tipus: 'rang', min: 0, max: 1.5, pas: 0.05, nom: 'Forca del bloom' },
  tonemapping: { tipus: 'opcions', valors: ['cap', 'aces', 'agx'], nom: 'Tone mapping' },
  exposicio: { tipus: 'rang', min: 0.5, max: 1.8, pas: 0.05, nom: 'Exposicio (amb tone mapping)' },
  colorGrading: { tipus: 'rang', min: 0, max: 1, pas: 0.05, nom: 'Correccio de color subtil' },
  vinyeta:   { tipus: 'rang', min: 0, max: 1, pas: 0.05, nom: 'Vinyeta suau' },
  dof:       { tipus: 'rang', min: 0, max: 1, pas: 0.05, nom: 'Profunditat de camp lleugera' },
  boiraVol:  { tipus: 'rang', min: 0, max: 1, pas: 0.05, nom: 'Boira volumetrica barata' },
  // --- ombres, contacte i reflexos
  ombraTipus: { tipus: 'opcions', valors: ['pcf', 'suau', 'vsm'], nom: 'Tipus d ombra (PCF / PCF suau / VSM)' },
  ombraLlanterna: { tipus: 'interruptor', nom: 'Ombres de la llanterna' },
  ombraLlums: { tipus: 'rang', min: 0, max: 2, pas: 1, nom: 'Fluorescents amb ombra (maxim)' },
  ombraDistancia: { tipus: 'rang', min: 8, max: 40, pas: 2, nom: 'Distancia de l ombra de lluna (m)' },
  contacte:  { tipus: 'interruptor', nom: 'Ombres de contacte (gent i mobiliari)' },
  reflexos:  { tipus: 'rang', min: 0, max: 2, pas: 0.1, nom: 'Intensitat dels reflexos' },
  terraMullat: { tipus: 'rang', min: 0, max: 1, pas: 0.05, nom: 'Terra de vinil mullat' },
  texturaMida: { tipus: 'opcions', valors: [512, 1024, 2048, 4096], nom: 'Mida de les textures' },
};

const BASE = {
  escala: 1, fps: 0, ombres: 'cap', ombraMida: 1024, antialias: 'cap', distancia: 80, boira: 1,
  anisotropia: 4, lod: 1, particules: 1, sang: true, llums: 6, fov: 74,
  brillantor: 1.35, contrast: 1.05, grano: 0, auto: false, // sense resolucio adaptativa: el canvi de pixelRatio al vol feia parpellejar la imatge
 
  ao: false, aoForca: 0.9, bloom: false, bloomForca: 0.35, tonemapping: 'cap', exposicio: 1,
  colorGrading: 0, vinyeta: 0, dof: 0, boiraVol: 0,
  ombraTipus: 'pcf', ombraLlanterna: false, ombraLlums: 0, ombraDistancia: 16, contacte: false,
  reflexos: 1, terraMullat: 0, texturaMida: 1024,
};

/** Presets: nomes el que canvia respecte de BASE. Tots neteja, sense postproces. */
export const PRESETS = {
  baix:  { ...BASE, escala: 0.6, fps: 30, ombres: 'cap', distancia: 55, boira: 0.9, anisotropia: 1, lod: 0.6, particules: 0.3, sang: false, llums: 3, texturaMida: 512 },
  mig:   { ...BASE, escala: 0.85, fps: 60, ombres: 'cap', distancia: 70, anisotropia: 4, lod: 0.85, particules: 0.7, llums: 4 },
  alt:   { ...BASE, escala: 1, ombres: 'reals', ombraMida: 1024, ombraTipus: 'pcf', antialias: 'msaa', distancia: 80, anisotropia: 8, lod: 1, llums: 6, contacte: false, texturaMida: 1024 }, // «Clàssic»: l'aspecte i la fluïdesa d'abans
  ultra: { ...BASE, escala: 1.25, ombres: 'reals', ombraMida: 2048, ombraTipus: 'suau', antialias: 'smaa', distancia: 110, anisotropia: 16, lod: 2, llums: 8,
    ao: true, aoForca: 0.9, bloom: true, bloomForca: 0.35, tonemapping: 'aces', exposicio: 1.15, colorGrading: 0.4, vinyeta: 0.2, boiraVol: 0.4,
    ombraLlanterna: true, ombraLlums: 0, ombraDistancia: 22, contacte: true, reflexos: 1.2, terraMullat: 0.5, texturaMida: 2048 },
  'ultra+': { ...BASE, escala: 1.5, ombres: 'reals', ombraMida: 4096, ombraTipus: 'suau', antialias: 'smaa', distancia: 130, anisotropia: 16, lod: 2, llums: 10,
    ao: true, aoForca: 1, bloom: true, bloomForca: 0.45, tonemapping: 'aces', exposicio: 1.15, colorGrading: 0.5, vinyeta: 0.25, dof: 0.5, boiraVol: 0.55,
    ombraLlanterna: true, ombraLlums: 1, ombraDistancia: 28, contacte: true, reflexos: 1.5, terraMullat: 0.7, texturaMida: 4096 },
};

/** Els noms antics del panell d'ajustos (baixa/mitjana/alta) a presets. */
/** Clau del panell d'ajustos -> opcio d'aquest modul (amb conversio). */
const DE_AJUSTOS = {
  escalaRender: ['escala', (v) => v],
  limitFps: ['fps', (v) => ({ 30: 30, 60: 60 })[Number(v)] || 0],
  ombres: ['ombres', (v) => (v ? 'reals' : 'cap')],
  antialias: ['antialias', (v) => (v === true ? 'msaa' : v === false ? 'cap' : v)],
  // Claus noves del panell (postproces, ombres, reflexos): mateix nom, o el que indica cada linia.
  ssao: ['ao', (v) => !!v],
  bloom: ['bloom', (v) => !!v],
  llums: ['llums', (v) => v],
  aoForca: ['aoForca', (v) => v],
  bloomForca: ['bloomForca', (v) => v],
  tonemapping: ['tonemapping', (v) => v],
  exposicio: ['exposicio', (v) => v],
  colorGrading: ['colorGrading', (v) => v],
  vinyeta: ['vinyeta', (v) => v],
  dof: ['dof', (v) => v],
  boiraVol: ['boiraVol', (v) => v],
  ombraTipus: ['ombraTipus', (v) => v],
  ombraMida: ['ombraMida', (v) => v],
  ombraLlums: ['ombraLlums', (v) => v],
  ombraDistancia: ['ombraDistancia', (v) => v],
  reflexos: ['reflexos', (v) => v],
  terraMullat: ['terraMullat', (v) => v],
  ombraLlanterna: ['ombraLlanterna', (v) => !!v],
  contacte: ['contacte', (v) => !!v],
  texturaMida: ['texturaMida', (v) => Number(v)],
  distancia: ['distancia', (v) => v],
  lod: ['lod', (v) => v],
  particules: ['particules', (v) => v],
  sang: ['sang', (v) => !!v],
  fov: ['fov', (v) => v],
  textures: ['anisotropia', (v) => ({ baixa: 1, mitjana: 4, alta: 8 })[v] ?? 4],
  grano: ['grano', (v) => (v === true ? 0.06 : typeof v === 'number' ? v : 0)],
};
const A_AJUSTOS = Object.fromEntries(Object.entries(DE_AJUSTOS).map(([k, [o, f]]) => [o, [k, f]]));

const ALIES = { baixa: 'baix', mitjana: 'mig', alta: 'alt', baix: 'baix', mig: 'mig', alt: 'alt', ultra: 'ultra', 'ultra+': 'ultra+', ultramax: 'ultra+' };
/** Nom del preset al panell d'ajustos. */
const A_PANELL = { baix: 'baixa', mig: 'mitjana', alt: 'alta', ultra: 'ultra', 'ultra+': 'ultramax' };

function valida(clau, v) {
  const e = ESQUEMA[clau];
  if (!e) return undefined;
  if (e.tipus === 'rang') {
    const n = Number(v);
    if (!Number.isFinite(n)) return BASE[clau];
    return Math.max(e.min, Math.min(e.max, n));
  }
  if (e.tipus === 'interruptor') return typeof v === 'boolean' ? v : BASE[clau];
  return e.valors.includes(v) ? v : e.valors.find((x) => String(x) === String(v)) ?? BASE[clau];
}

function llegeixDesat() {
  try {
    return JSON.parse(localStorage.getItem(CLAU_DESAT) || 'null');
  } catch {
    return null;
  }
}

function creaQualitat() {
  const oients = new Set();
  const desat = typeof localStorage !== 'undefined' ? llegeixDesat() : null;
  let preset = desat?.preset && PRESETS[desat.preset] ? desat.preset : null; // null = encara sense triar
  let propis = {}; // canvis sobre el preset
  if (desat?.propis && typeof desat.propis === 'object') {
    for (const [k, v] of Object.entries(desat.propis)) if (ESQUEMA[k]) propis[k] = valida(k, v);
  }
  // Sense autodeteccio: la mesura dels primers segons (compilacio de shaders, descarregues) triava «baixa» (resolucio x0,6) sense motiu.
  // Per defecte Classic ('alt'); nomes canvia si el jugador ho tria als Ajustos.
  if (!preset) preset = 'alt';
  let autodetectat = true;

  const desa = () => {
    try {
      localStorage.setItem(CLAU_DESAT, JSON.stringify({ preset, propis }));
    } catch { /* navegacio privada */ }
  };
  const avisa = (clau, valor) => {
    const tot = api.tot();
    for (const f of oients) {
      try { f(clau, valor, tot); } catch { /* un escoltador trencat no ha de parar els altres */ }
    }
  };
  const ajustos = () => (typeof window !== 'undefined' ? window.Ajustos : null);

  const api = {
    ESQUEMA,
    PRESETS,
    get presetActual() { return preset || 'alt'; },
    get autodetectat() { return autodetectat; },
    /** Valor efectiu: Ajustos 'qualitat.x' > canvi propi > preset. */
    get(clau) {
      if (!ESQUEMA[clau]) return undefined;
      let a;
      try { a = ajustos()?.get?.(`qualitat.${clau}`); } catch { a = undefined; }
      if (a !== undefined && a !== null) return valida(clau, a);
      // El panell d'ajustos (claus escalaRender, limitFps, ombres...) mana
      // sobre el preset propi quan hi és; el que no te el panell (ombraMida,
      // boira, llums, brillantor, contrast) ve del preset d'aqui.
      const m = A_AJUSTOS[clau];
      if (m && !(clau in propis)) {
        try {
          const v = ajustos()?.get?.(m[0]);
          if (v !== undefined && v !== null) return valida(clau, m[1](v));
        } catch { /* panell encara no llest */ }
      }
      if (clau in propis) return propis[clau];
      return PRESETS[preset || 'alt'][clau];
    },
    tot() {
      return Object.fromEntries(Object.keys(ESQUEMA).map((k) => [k, api.get(k)]));
    },
    /** Tria un preset i esborra els canvis propis. */
    preset(nom) {
      const n = ALIES[nom];
      if (!n) return false;
      api.pendentVerificar = false;
      preset = n;
      propis = {};
      autodetectat = true;
      desa();
      // El panell d'ajustos guarda el mateix perfil (si hi es), perque no el contradigui.
      try { ajustos()?.set?.('qualitat', A_PANELL[n]); } catch { /* sense panell */ }
      avisa('preset', n);
      return true;
    },
    /** Canvia una o diverses opcions; el preset passa a ser «personalitzat». */
    set(o) {
      let canvi = false;
      api.pendentVerificar = false;
      for (const [k, v] of Object.entries(o || {})) {
        if (!ESQUEMA[k]) continue;
        const x = valida(k, v);
        if (api.get(k) === x) continue;
        propis[k] = x;
        canvi = true;
        avisa(k, x);
      }
      if (canvi) {
        autodetectat = true;
        desa();
      }
      return canvi;
    },
    /** Hi ha opcions fora del preset? */
    /** El motor (postproces.js) ho posa: hi ha GPU dedicada (no programari ni integrada). */
    gpuDedicada: false,
    /** Ultra triat sol: postproces.js mesura els fps i, si no hi arriba, ho torna a «alt». */
    pendentVerificar: false,
    baixaDeUltra() {
      if (!api.pendentVerificar) return false;
      api.pendentVerificar = false;
      if (preset !== 'ultra' || Object.keys(propis).length) return false;
      preset = 'alt';
      desa();
      try { ajustos()?.set?.('qualitat', A_PANELL.alt); } catch { /* sense panell */ }
      avisa('preset', 'alt');
      return true;
    },
    get personalitzat() { return Object.keys(propis).length > 0; },
    /** Per a l'autodeteccio: nomes si el jugador no ha triat mai res. */
    cal_autodetectar() { return !autodetectat; },
    on(f) {
      oients.add(f);
      return () => oients.delete(f);
    },
    /** El motor ho crida un cop mesurat: tria preset segons els fps. */
    autodetecta(fps) {
      if (autodetectat) return null;
      let n = fps >= 56 ? 'alt' : fps >= 38 ? 'mig' : 'baix';
      // Per defecte ALT, també amb GPU dedicada: les mesures reals a una RTX 3070 donen ALT 60+ fps i
      // ULTRA 27-50. ULTRA és una opció manual als ajustos.
      const prova = false;
      preset = n;
      propis = {};
      // Es desa: la primera vegada tria sol i despres respecta el que triï el jugador.
      const antic = A_PANELL[n];
      autodetectat = true;
      desa();
      try { ajustos()?.set?.('qualitat', antic); } catch { /* sense panell */ }
      avisa('preset', n);
      if (prova) api.pendentVerificar = true; // despres de l'avis: el canvi del panell no el pot esborrar
      return n;
    },
  };

  // El panell d'ajustos: perfil antic i claus `qualitat.*`.
  const enganxa = (A) => {
    A.on?.('canvi', (clau, valor) => {
      if (clau === 'qualitat' && ALIES[valor]) {
        api.pendentVerificar = false;
        preset = ALIES[valor];
        propis = {};
        autodetectat = true;
        desa();
        avisa('preset', preset);
      } else if (clau === '*' || clau in DE_AJUSTOS) { if (clau !== '*') api.pendentVerificar = false; avisa(clau, valor); }
      else if (typeof clau === 'string' && clau.startsWith('qualitat.')) {
        const k = clau.slice(9);
        if (ESQUEMA[k]) avisa(k, api.get(k));
      }
    });
  };
  if (typeof window !== 'undefined') {
    let intents = 0;
    const cerca = setInterval(() => {
      if (window.Ajustos) {
        clearInterval(cerca);
        enganxa(window.Ajustos);
        avisa('*', null);
      } else if (++intents > 30) clearInterval(cerca);
    }, 500);
  }
  return api;
}

export const Qualitat = creaQualitat();
if (typeof window !== 'undefined') window.Qualitat = Qualitat;
