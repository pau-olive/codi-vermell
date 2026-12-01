/* ==========================================================================
   CODI VERMELL — PANELL D'AJUSTOS
   --------------------------------------------------------------------------
   UNA sola font de veritat per a tot el que el jugador pot tocar: so, ratolí,
   càmera, qualitat gràfica, minimapa, subtítols, text, daltonisme i tecles.

   Qualsevol mòdul el llegeix així (vegeu docs/ajustos-xat-resum.md):

       Ajustos.get('fov')                       // el valor d'ara
       Ajustos.on('canvi', (clau, valor, tots) => …)   // retorna «desapunta»
       Ajustos.tecla('veu')                     // el `code` de la tecla d'una acció

   Obrir:  P dins la partida · botó «Ajustos» de la pausa (ESC) i de la portada
           · `Ajustos.obre()`. Tancar: ESC o P.

   Funciona AMB el punter capturat (tot va per teclat: ↑↓ canvia de control,
   ←→ el mou, ESC tanca) i SENSE (ratolí). En obrir-se allibera el punter.

   Persistència: `localStorage` sempre dins de try/catch (navegació privada).
   Compatibilitat: els quatre ajustos d'abans (sensibilitat, invertirY,
   sacsejada, subtitols) es continuen escrivint a `codi-vermell-ajustos` i
   s'avisa amb l'esdeveniment `cv-ajustos`, que és el que ja escolta
   `joc-nit.js`. El volum el porta `so.js` (una sola veritat: aquí no es
   duplica).

   El fitxer es pot importar des de Node (proves unitàries): res no toca el
   DOM fins que hi ha `document`.
   ========================================================================== */

const CLAU = 'codi-vermell-ajustos-v2';
const CLAU_ANTIGA = 'codi-vermell-ajustos';

/* ----------------------------------------------------------- tecles i accions */

/** Accions amb tecla configurable. `joc: true` = les rep el joc (es tradueixen). */
export const ACCIONS = {
  endavant: { nom: 'Endavant', defecte: 'KeyW', joc: true, grup: 'Moviment' },
  enrere: { nom: 'Enrere', defecte: 'KeyS', joc: true, grup: 'Moviment' },
  esquerra: { nom: 'Esquerra', defecte: 'KeyA', joc: true, grup: 'Moviment' },
  dreta: { nom: 'Dreta', defecte: 'KeyD', joc: true, grup: 'Moviment' },
  correr: { nom: 'Córrer', defecte: 'ShiftLeft', joc: true, grup: 'Moviment' },
  saltar: { nom: 'Saltar', defecte: 'Space', joc: true, grup: 'Moviment' },
  interactuar: { nom: 'Mirar, curar, agafar', defecte: 'KeyE', joc: true, grup: 'Accions' },
  disparar: { nom: 'Disparar', defecte: 'KeyF', joc: true, grup: 'Accions' },
  habilitat: { nom: 'Habilitat del càrrec', defecte: 'KeyQ', joc: true, grup: 'Accions' },
  usar: { nom: 'Usar objecte', defecte: 'KeyR', joc: true, tradueix: true, grup: 'Accions' },
  deixar: { nom: 'Deixar objecte', defecte: 'KeyG', joc: true, tradueix: true, grup: 'Accions' },
  netejar: { nom: 'Netejar sala infectada (manté)', defecte: 'KeyC', joc: true, tradueix: true, grup: 'Accions' },
  sellar: { nom: 'Sellar porta (infecció)', defecte: 'KeyB', joc: true, tradueix: true, grup: 'Accions' },
  llancar: { nom: 'Llançar objecte', defecte: 'KeyX', joc: true, tradueix: true, grup: 'Accions' },
  inventari: { nom: 'Inventari', defecte: 'Tab', joc: true, tradueix: true, grup: 'Accions' },
  ranura1: { nom: 'Ranura 1', defecte: 'Digit1', joc: true, tradueix: true, grup: 'Ranures' },
  ranura2: { nom: 'Ranura 2', defecte: 'Digit2', joc: true, tradueix: true, grup: 'Ranures' },
  ranura3: { nom: 'Ranura 3', defecte: 'Digit3', joc: true, tradueix: true, grup: 'Ranures' },
  ranura4: { nom: 'Ranura 4', defecte: 'Digit4', joc: true, tradueix: true, grup: 'Ranures' },
  ranura5: { nom: 'Ranura 5', defecte: 'Digit5', joc: true, tradueix: true, grup: 'Ranures' },
  ranura6: { nom: 'Ranura 6', defecte: 'Digit6', joc: true, tradueix: true, grup: 'Ranures' },
  xat: { nom: 'Xat de text', defecte: 'KeyT', joc: true, grup: 'Interfície' },
  mapa: { nom: 'Minimapa', defecte: 'KeyN', joc: true, grup: 'Interfície' },
  musica: { nom: 'Música', defecte: 'KeyM', joc: true, tradueix: true, grup: 'Interfície' },
  veu: { nom: 'Parlar (manté)', defecte: 'KeyV', joc: false, grup: 'Interfície' },
  ajustos: { nom: 'Ajustos', defecte: 'KeyP', joc: false, grup: 'Interfície' },
  resum: { nom: 'Resum', defecte: 'KeyJ', joc: false, grup: 'Interfície' },
};

/** Una tecla vàlida: un `KeyboardEvent.code` normal. ESC no es pot assignar mai. */
export function codiValid(c) {
  return typeof c === 'string' && /^[A-Za-z0-9]{2,20}$/.test(c) && c !== 'Escape' && c !== 'Enter' && c !== 'Mouse0';
}

/** Nom curt llegible d'un `code`: KeyW → W, ArrowUp → ↑. */
export function nomTecla(c) {
  if (!c) return '—';
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^Mouse\d$/.test(c)) return ({ Mouse1: 'Clic mig', Mouse2: 'Clic dret' })[c] || `Ratolí ${c.slice(5)}`;
  if (/^Numpad/.test(c)) return `Num ${c.slice(6)}`;
  const m = { Space: 'Espai', ShiftLeft: 'Maj ←', ShiftRight: 'Maj →', ControlLeft: 'Ctrl ←', ControlRight: 'Ctrl →', AltLeft: 'Alt ←', AltRight: 'Alt →', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`' };
  return m[c] || c;
}

/* ------------------------------------------------------------------- esquema */

/** Perfils gràfics: cada un fixa tots els ajustos de qualitat de cop. */
const FX_NETS = { ssao: false, aoForca: 0.9, bloom: false, bloomForca: 0.35, tonemapping: 'cap', exposicio: 1, colorGrading: 0, vinyeta: 0, dof: 0, boiraVol: 0,
  ombraTipus: 'pcf', ombraMida: '1024', ombraLlanterna: false, ombraLlums: 0, ombraDistancia: 16, contacte: false, reflexos: 1, terraMullat: 0, texturaMida: '1024', llums: 6 };
// Han de coincidir amb `PRESETS` de qualitat.js (hi ha una prova que ho comprova).
export const PERFILS = {
  baixa: { ...FX_NETS, escalaRender: 0.6, limitFps: '30', ombres: false, antialias: 'cap', distancia: 50, textures: 'baixa', lod: 0.5, particules: 0.3, sang: false, grano: false, llums: 3, texturaMida: '512' },
  mitjana: { ...FX_NETS, escalaRender: 0.85, limitFps: '60', ombres: true, antialias: 'cap', distancia: 65, textures: 'mitjana', lod: 1, particules: 0.6, sang: true, grano: false, llums: 4 },
  alta: { ...FX_NETS, escalaRender: 1, limitFps: '0', ombres: true, antialias: 'msaa', distancia: 80, textures: 'alta', lod: 1, particules: 1, sang: true, grano: false },
  ultra: { ...FX_NETS, escalaRender: 1.25, limitFps: '0', ombres: true, antialias: 'smaa', distancia: 110, textures: 'alta', lod: 2, particules: 1, sang: true, grano: false, llums: 8,
    ssao: true, bloom: true, tonemapping: 'aces', exposicio: 1.15, colorGrading: 0.4, vinyeta: 0.2, boiraVol: 0.4, ombraTipus: 'suau', ombraMida: '2048', ombraLlanterna: true, ombraLlums: 0, ombraDistancia: 22, contacte: true, reflexos: 1.2, terraMullat: 0.5, texturaMida: '2048' },
  ultramax: { ...FX_NETS, escalaRender: 1.5, limitFps: '0', ombres: true, antialias: 'smaa', distancia: 130, textures: 'alta', lod: 2, particules: 1, sang: true, grano: false, llums: 10,
    ssao: true, aoForca: 1, bloom: true, bloomForca: 0.45, tonemapping: 'aces', exposicio: 1.15, colorGrading: 0.5, vinyeta: 0.25, dof: 0.5, boiraVol: 0.55, ombraTipus: 'suau', ombraMida: '4096', ombraLlanterna: true, ombraLlums: 1, ombraDistancia: 28, contacte: true, reflexos: 1.5, terraMullat: 0.7, texturaMida: '4096' },
};
const CLAUS_PERFIL = Object.keys(PERFILS.alta);

const SN = (clau, nom, defecte, detall = '', extra = {}) => ({ clau, tipus: 'interruptor', defecte, nom, detall, ...extra });
const RANG = (clau, nom, min, max, pas, defecte, fmt, detall = '') => ({ clau, tipus: 'rang', min, max, pas, defecte, nom, detall, fmt });
const OPC = (clau, nom, opcions, defecte, detall = '') => ({ clau, tipus: 'opcions', opcions, defecte, nom, detall });

/**
 * Cada ajust: tipus (rang | interruptor | opcions), límits i valor de fàbrica,
 * i la pestanya on viu (`pest`). El panell es construeix d'aquí i `neteja` en
 * valida els valors: un sol lloc. Les claus són l'API per als altres mòduls.
 */
export const ESQUEMA = [
  { grup: 'Perfil', pest: 'grafics', claus: [
    OPC('qualitat', 'Qualitat gràfica', { baixa: 'Baixa', mitjana: 'Mitjana', alta: 'Clàssic (recomanat)', ultra: 'Ultra', ultramax: 'Ultra+', personalitzada: 'Personalitzada' }, 'alta'),
  ] },
  { grup: 'Rendiment', pest: 'grafics', claus: [
    RANG('escalaRender', 'Escala de render', 0.5, 2, 0.05, 1, 'tant', 'per sobre del 100 % és supermostreig'),
    OPC('limitFps', 'Límit de FPS', { 0: 'Sense límit', 30: '30', 60: '60', 120: '120' }, '0'),
    RANG('distancia', 'Distància de dibuix', 40, 160, 5, 80, 'm'),
    RANG('llums', 'Llums reals', 2, 12, 1, 6, 'n'),
    OPC('antialias', 'Antialiasing', { cap: 'Cap', fxaa: 'FXAA', smaa: 'SMAA', msaa: 'MSAA 4×' }, 'msaa'),
  ] },
  { grup: 'Ombres i detall', pest: 'grafics', claus: [
    SN('ombres', 'Ombres', true),
    OPC('ombraTipus', 'Tipus d’ombra', { pcf: 'Dura (PCF)', suau: 'Suau (PCF suau)', vsm: 'Molt suau (VSM)' }, 'pcf'),
    OPC('ombraMida', 'Resolució de l’ombra', { 512: '512', 1024: '1K', 2048: '2K', 4096: '4K' }, '1024'),
    RANG('ombraDistancia', 'Distància de l’ombra de lluna', 8, 40, 2, 16, 'm'),
    SN('ombraLlanterna', 'Ombres de la llanterna', false),
    RANG('ombraLlums', 'Fluorescents amb ombra', 0, 2, 1, 0, 'n', 'màxim; costa molt'),
    SN('contacte', 'Ombres de contacte', false, 'sota la gent i el mobiliari'),
    OPC('textures', 'Filtrat de textures', { baixa: 'Baix', mitjana: 'Mitjà', alta: 'Alt' }, 'alta'),
    OPC('texturaMida', 'Mida de les textures', { 512: '512', 1024: '1K', 2048: '2K', 4096: '4K' }, '1024'),
    RANG('lod', 'Detall de lluny (LOD)', 0.5, 2, 0.25, 1, 'x'),
    RANG('particules', 'Partícules', 0, 1, 0.1, 1, 'tant'),
    SN('sang', 'Sang', true),
  ] },
  { grup: 'Postprocés', pest: 'grafics', claus: [
    SN('ssao', 'Oclusió ambiental (GTAO)', false),
    RANG('aoForca', 'Força de l’oclusió', 0.2, 1.5, 0.05, 0.9, 'tant'),
    SN('bloom', 'Bloom', false, 'fluorescents, llanterna i trets'),
    RANG('bloomForca', 'Força del bloom', 0, 1.5, 0.05, 0.35, 'tant'),
    OPC('tonemapping', 'Tone mapping', { cap: 'Cap', aces: 'ACES', agx: 'AgX' }, 'cap'),
    RANG('exposicio', 'Exposició', 0.5, 1.8, 0.05, 1, 'x', 'amb tone mapping'),
    RANG('colorGrading', 'Correcció de color', 0, 1, 0.05, 0, 'tant'),
    RANG('vinyeta', 'Vinyeta suau', 0, 1, 0.05, 0, 'tant'),
    RANG('boiraVol', 'Boira volumètrica', 0, 1, 0.05, 0, 'tant'),
    RANG('dof', 'Profunditat de camp', 0, 1, 0.05, 0, 'tant'),
    RANG('reflexos', 'Reflexos', 0, 2, 0.1, 1, 'x'),
    RANG('terraMullat', 'Terra de vinil mullat', 0, 1, 0.05, 0, 'tant'),
    SN('grano', 'Gra de pel·lícula', false),
    SN('terror', 'Foscor intensa de terror (llanterna i llums que fallen; cal tornar a carregar la nit)', false),
  ] },
  { grup: 'Imatge', pest: 'grafics', claus: [
    RANG('fov', 'Camp de visió', 60, 110, 1, 74, 'graus'),
    RANG('brillo', 'Brillantor', 0.7, 1.3, 0.05, 1, 'tant'),
    RANG('contrast', 'Contrast', 0.7, 1.3, 0.05, 1, 'tant'),
  ] },
  { grup: 'Volum', pest: 'so', claus: [
    RANG('volumMaestre', 'General', 0, 1, 0.01, 0.7, 'tant'),
    RANG('volumMusica', 'Música', 0, 1, 0.01, 0.5, 'tant'),
    RANG('volumEfectes', 'Efectes', 0, 1, 0.01, 0.85, 'tant'),
    RANG('volumVeu', 'Veu', 0, 1, 0.01, 1, 'tant'),
    RANG('volumAmbient', 'Ambient', 0, 1, 0.01, 0.5, 'tant'),
    SN('silenci', 'Silenciar-ho tot', false),
  ] },
  { grup: 'Àudio', pest: 'so', claus: [
    OPC('audio3d', 'Àudio 3D', { estereo: 'Estèreo', hrtf: 'HRTF (auriculars)' }, 'estereo'),
    SN('reverbSala', 'Reverberació per sala', true),
    OPC('rangDinamic', 'Rang dinàmic', { normal: 'Normal', nit: 'Nit (més pla)' }, 'normal'),
    SN('subtitolsSons', 'Subtítols de sons', false),
    SN('silenciarFocus', 'Silenciar en perdre el focus', false),
    SN('mono', 'Mono', false),
  ] },
  { grup: 'Ratolí i càmera', pest: 'joc', claus: [
    RANG('sensibilitat', 'Sensibilitat del ratolí', 0.25, 3, 0.05, 1, 'x'),
    SN('invertirY', 'Invertir l’eix vertical', false),
    SN('sacsejada', 'Sacsejada de càmera', true),
  ] },
  { grup: 'Pantalla', pest: 'joc', claus: [
    OPC('minimapa', 'Minimapa', { ocult: 'Amagat', petit: 'Petit', gran: 'Gran' }, 'petit'),
    OPC('daltonisme', 'Daltonisme', { cap: 'Cap', formes: 'Formes a les fitxes', alt: 'Formes + alt contrast' }, 'cap'),
    OPC('idioma', 'Idioma', { ca: 'Català' }, 'ca'),
  ] },
  { grup: 'Text i veu', pest: 'joc', claus: [
    SN('subtitols', 'Subtítols', true),
    OPC('subtitolsMida', 'Mida dels subtítols', { petit: 'Petita', mitja: 'Mitjana', gran: 'Gran', moltgran: 'Molt gran' }, 'mitja'),
    OPC('subtitolsFons', 'Fons dels subtítols', { cap: 'Sense fons', suau: 'Fons suau', opac: 'Fons opac' }, 'suau'),
    RANG('velocitatText', 'Velocitat del text', 0.5, 2, 0.1, 1, 'x'),
    SN('micActiu', 'Parlar al xat (tecla de veu)', true),
    OPC('idiomaMic', 'Idioma del micròfon', { 'ca-ES': 'Català', 'es-ES': 'Castellà' }, 'ca-ES'),
    SN('llegirXat', 'Llegir el xat en veu alta', true),
    SN('narracioNit', 'Narrar l’inici de cada nit', true),
  ] },
];

export const PESTANYES = [['grafics', 'Gràfics'], ['so', 'So'], ['controls', 'Controls'], ['joc', 'Joc']];

const PLANA = ESQUEMA.flatMap((g) => g.claus);
const PER_CLAU = Object.fromEntries(PLANA.map((c) => [c.clau, c]));

/** El valor de fàbrica de tot (inclou `tecles`). */
export const DEFECTE = Object.freeze({
  ...Object.fromEntries(PLANA.map((c) => [c.clau, c.defecte])),
  tecles: Object.freeze(Object.fromEntries(Object.entries(ACCIONS).map(([a, d]) => [a, d.defecte]))),
});

const acota = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);

/** Valida UN valor segons l'esquema; torna el de fàbrica si no val. */
export function validaClau(clau, v) {
  const c = PER_CLAU[clau];
  if (!c) return undefined;
  if (c.tipus === 'rang') {
    const n = acota(v, c.min, c.max, c.defecte);
    return Math.round(n / c.pas) * c.pas > c.max ? c.max : +(Math.round(n / c.pas) * c.pas).toFixed(4);
  }
  if (c.tipus === 'interruptor') return typeof v === 'boolean' ? v : c.defecte;
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(c.opcions, v) ? v : c.defecte;
}

/** Tecles: només accions conegudes, codis vàlids, i mai dues accions a la mateixa tecla. */
export function netejaTecles(brut) {
  const out = { ...DEFECTE.tecles };
  const usades = new Map();
  for (const a of Object.keys(ACCIONS)) {
    const c = brut && typeof brut === 'object' ? brut[a] : null;
    const val = codiValid(c) ? c : ACCIONS[a].defecte;
    if (usades.has(val)) {
      // Conflicte (JSON manipulat): la segona torna a la seva.
      out[a] = ACCIONS[a].defecte;
      if (usades.has(out[a])) out[a] = null;
    } else out[a] = val;
    if (out[a]) usades.set(out[a], a);
  }
  // Un null (no hauria de passar) es deixa sense tecla en comptes de duplicar.
  return out;
}

/** Valida l'objecte sencer: el que sigui que hi hagi al disc, torna una cosa utilitzable. */
export function neteja(brut) {
  const b = brut && typeof brut === 'object' ? brut : {};
  const out = {};
  for (const c of PLANA) out[c.clau] = validaClau(c.clau, b[c.clau]);
  out.tecles = netejaTecles(b.tecles);
  return out;
}

/** Quin perfil de qualitat és aquest conjunt d'ajustos (o `personalitzada`). */
export function perfilDe(a) {
  for (const [nom, q] of Object.entries(PERFILS)) {
    if (CLAUS_PERFIL.every((k) => (typeof q[k] === 'number' ? Math.abs(a[k] - q[k]) < 0.03 : a[k] === q[k]))) return nom;
  }
  return 'personalitzada';
}

/* ------------------------------------------------------------------ el magatzem */

/**
 * Crea una instància. `opcions.emmagatzem` és un objecte tipus `localStorage`
 * (a les proves, un fals); `opcions.so` i `opcions.motor` ho són del so i del joc.
 * Es crida una vegada en el navegador (vegeu el final) però es pot cridar a Node.
 */
export function creaAjustos(opcions = {}) {
  const emmagatzem = opcions.emmagatzem;
  const escoltadors = { canvi: new Set(), obre: new Set(), tanca: new Set() };
  let estat = neteja(null);
  let so = opcions.so || null;

  const llegeix = () => {
    try {
      const cru = emmagatzem?.getItem(CLAU);
      if (cru) {
        const e = neteja(JSON.parse(cru));
        e.silenci = false; // 22/10: el silenci no es recorda entre partides (deixava el joc mut sense saber-ho)
        if (e.volumMaestre < 0.2) e.volumMaestre = 0.7;
        // Versio 3: tothom torna al perfil Classic una sola vegada (abans podia tenir Ultra o ajustos pesats guardats).
        if (emmagatzem?.getItem('codi-vermell-gfx-v3') !== '1') {
          for (const k of CLAUS_PERFIL) e[k] = PERFILS.alta[k];
          e.qualitat = 'alta';
          try { emmagatzem?.setItem('codi-vermell-gfx-v3', '1'); } catch { /* privada */ }
        }
        return e;
      }
      // Primera vegada: es recullen els quatre d'abans, per no perdre-ho.
      const vell = JSON.parse(emmagatzem?.getItem(CLAU_ANTIGA) || '{}');
      return neteja({ sensibilitat: vell.sensibilitat, invertirY: vell.invertirY, sacsejada: vell.sacsejada, subtitols: vell.subtitols });
    } catch {
      return neteja(null);
    }
  };

  const desa = () => {
    try {
      emmagatzem?.setItem(CLAU, JSON.stringify(estat));
      // Mirall per als lectors d'abans (joc-nit.js, menu.js, tutorials).
      let vell = {};
      try { vell = JSON.parse(emmagatzem?.getItem(CLAU_ANTIGA) || '{}') || {}; } catch { /* ignorat */ }
      emmagatzem?.setItem(CLAU_ANTIGA, JSON.stringify({
        ...vell, sensibilitat: estat.sensibilitat, invertirY: estat.invertirY, sacsejada: estat.sacsejada, subtitols: estat.subtitols,
      }));
    } catch { /* privada o quota plena: val només per aquesta sessió */ }
  };

  const avisa = (tipus, ...args) => {
    for (const f of [...escoltadors[tipus]]) {
      try { f(...args); } catch (e) { if (typeof console !== 'undefined') console.error('[ajustos]', e); }
    }
  };

  /** Del so (veritat única dels volums) cap a l'estat, per a no desfasar-se. */
  const sincronitzaDelSo = () => {
    if (!so?.volums) return;
    estat.volumMaestre = validaClau('volumMaestre', so.volums.general);
    estat.volumEfectes = validaClau('volumEfectes', so.volums.efectes);
    estat.volumVeu = validaClau('volumVeu', so.volums.veu);
    if (typeof so.mut === 'boolean') estat.silenci = so.mut;
    estat.volumAmbient = validaClau('volumAmbient', so.volums.ambient);
    const b = bandaSonora();
    if (b) estat.volumMusica = validaClau('volumMusica', b.volum());
  };

  /** Mono: el destí del context d'àudio es redueix a un sol canal (si es pot). */
  function monoDestinacio(on) {
    try {
      const d = so?.ctx?.destination;
      if (!d) return;
      d.channelCountMode = on ? 'explicit' : 'max';
      d.channelCount = on ? 1 : d.maxChannelCount;
      d.channelInterpretation = 'speakers';
    } catch { /* un navegador que no ho deixa: queda estèreo */ }
  }

  function bandaSonora() {
    return typeof window !== 'undefined' && window.BandaSonora?.volum ? window.BandaSonora : null;
  }

  /** Empeny un ajust cap a qui l'ha d'obeir. */
  const aplica = (clau) => {
    if (clau === 'volumMaestre') so?.posaVolum?.('general', estat.volumMaestre);
    else if (clau === 'volumEfectes') so?.posaVolum?.('efectes', estat.volumEfectes);
    else if (clau === 'volumVeu') so?.posaVolum?.('veu', estat.volumVeu);
    else if (clau === 'volumAmbient') so?.posaVolum?.('ambient', estat.volumAmbient);
    else if (clau === 'mono') monoDestinacio(estat.mono);
    else if (clau === 'volumMusica') {
      bandaSonora()?.volum(estat.volumMusica);
    } else if (clau === 'silenci') {
      if (so && typeof so.mut === 'boolean' && so.mut !== estat.silenci) so.silencia?.();
    }
    if (typeof document !== 'undefined') aplicaDocument(clau, estat);
  };

  const api = {
    get(clau) {
      if (clau === 'tecles') return { ...estat.tecles };
      return Object.prototype.hasOwnProperty.call(estat, clau) ? estat[clau] : undefined;
    },
    tot() { return { ...estat, tecles: { ...estat.tecles } }; },
    /** El `code` d'una acció (`'veu'` → `'KeyV'`). */
    tecla(accio) { return estat.tecles[accio] ?? ACCIONS[accio]?.defecte ?? null; },
    set(clau, valor) {
      if (clau === 'tecles') return false;
      if (!PER_CLAU[clau]) return false;
      const v = validaClau(clau, valor);
      if (estat[clau] === v) return true;
      estat[clau] = v;
      // El perfil mana sobre les claus de qualitat; i qualsevol d'elles torna el perfil «personalitzada».
      if (clau === 'qualitat' && PERFILS[v]) {
        for (const [k, x] of Object.entries(PERFILS[v])) estat[k] = x;
        for (const k of CLAUS_PERFIL) { aplica(k); avisa('canvi', k, estat[k], api.tot()); }
      } else if (CLAUS_PERFIL.includes(clau)) {
        estat.qualitat = perfilDe(estat);
        avisa('canvi', 'qualitat', estat.qualitat, api.tot());
      }
      aplica(clau);
      desa();
      avisa('canvi', clau, v, api.tot());
      avisaAntic();
      return true;
    },
    /** Assigna una tecla a una acció; si ja la tenia una altra, s'intercanvien. */
    posaTecla(accio, codi) {
      if (!ACCIONS[accio] || !codiValid(codi)) return false;
      const altra = Object.keys(estat.tecles).find((a) => a !== accio && estat.tecles[a] === codi);
      if (altra) estat.tecles[altra] = estat.tecles[accio];
      estat.tecles[accio] = codi;
      desa();
      avisa('canvi', 'tecles', api.get('tecles'), api.tot());
      return true;
    },
    /** Quina altra acció fa servir ja aquest codi (o null). */
    conflicte(accio, codi) {
      return Object.keys(estat.tecles).find((a) => a !== accio && estat.tecles[a] === codi) || null;
    },
    /** Torna a la fàbrica els ajustos d'una pestanya (`controls` = les tecles). */
    reiniciaPestanya(pest) {
      if (pest === 'controls') return api.reiniciaTecles();
      for (const g of ESQUEMA) if (g.pest === pest) for (const c of g.claus) { estat[c.clau] = c.defecte; }
      if (pest === 'grafics') estat.qualitat = perfilDe(estat);
      for (const g of ESQUEMA) if (g.pest === pest) for (const c of g.claus) aplica(c.clau);
      desa();
      avisa('canvi', '*', null, api.tot());
      avisaAntic();
    },
    /** Torna només les tecles a les de fàbrica. */
    reiniciaTecles() {
      estat.tecles = { ...DEFECTE.tecles };
      desa();
      avisa('canvi', 'tecles', api.get('tecles'), api.tot());
    },
    reinicia() {
      const nou = neteja(null);
      // Els volums s'han de tornar a empènyer cap al so.
      estat = nou;
      for (const c of PLANA) aplica(c.clau);
      desa();
      avisa('canvi', '*', null, api.tot());
      avisaAntic();
    },
    on(tipus, f) {
      if (!escoltadors[tipus] || typeof f !== 'function') return () => {};
      escoltadors[tipus].add(f);
      return () => escoltadors[tipus].delete(f);
    },
    off(tipus, f) { escoltadors[tipus]?.delete(f); },
    /** Per a la capa del navegador: el «so» i l'avís d'obertura. */
    _avisa: avisa,
    _posaSo(s) { so = s; sincronitzaDelSo(); },
    _sincronitzaDelSo: sincronitzaDelSo,
    _aplicaTot() { for (const c of PLANA) aplica(c.clau); },
    _estat: () => estat,
    ESQUEMA, DEFECTE, ACCIONS, PESTANYES, PERFILS, nomTecla,
    obre: () => {}, tanca: () => {}, alterna: () => {}, obert: false,
  };

  /** L'esdeveniment d'abans, que `joc-nit.js` encara escolta. */
  function avisaAntic() {
    if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
    try {
      window.dispatchEvent(new CustomEvent('cv-ajustos', { detail: { sensibilitat: estat.sensibilitat, invertirY: estat.invertirY, sacsejada: estat.sacsejada, subtitols: estat.subtitols } }));
    } catch { /* ignorat */ }
  }

  estat = llegeix();
  return api;
}

/* ---------------------------------------------------- efectes sobre el document */

const MIDES_SUB = { petit: '0.9rem', mitja: '1.15rem', gran: '1.5rem', moltgran: '2rem' };
const FONS_SUB = { cap: 'transparent', suau: 'rgba(0,0,0,.55)', opac: 'rgba(0,0,0,.94)' };

function aplicaDocument(clau, a) {
  const arrel = document.documentElement;
  if (!arrel) return;
  if (clau === 'subtitols') arrel.classList.toggle('cv-sense-subtitols', !a.subtitols);
  if (clau === 'subtitolsMida') arrel.style.setProperty('--cv-sub-mida', MIDES_SUB[a.subtitolsMida]);
  if (clau === 'subtitolsFons') arrel.style.setProperty('--cv-sub-fons', FONS_SUB[a.subtitolsFons]);
  if (clau === 'velocitatText') arrel.style.setProperty('--cv-text-vel', String(a.velocitatText));
  if (clau === 'minimapa') arrel.dataset.cvMinimapa = a.minimapa;
  if (clau === 'daltonisme') {
    arrel.classList.toggle('cv-formes', a.daltonisme !== 'cap');
    arrel.classList.toggle('cv-alt-contrast', a.daltonisme === 'alt');
  }
  if (clau === 'particules') arrel.style.setProperty('--cv-particules', String(a.particules));
  if (clau === 'brillo' || clau === 'contrast') {
    arrel.style.setProperty('--cv-brillo', String(a.brillo));
    arrel.style.setProperty('--cv-contrast', String(a.contrast));
    arrel.classList.toggle('cv-filtre', a.brillo !== 1 || a.contrast !== 1);
  }
  if (clau === 'sang') arrel.classList.toggle('cv-sense-sang', !a.sang);
  if (clau === 'grano') arrel.classList.toggle('cv-grano', !!a.grano);
  if (clau === 'subtitolsSons') arrel.classList.toggle('cv-subtitols-sons', !!a.subtitolsSons);
}

/* ---------------------------------------------------------------- el navegador */

export const Ajustos = creaAjustos({
  emmagatzem: (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } })(),
});

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.Ajustos = Ajustos;
  arrenca();
}

function arrenca() {
  const A = Ajustos;
  const estat = A._estat();
  const URL_BASE = new URL('.', import.meta.url).href;

  // La fulla d'estil viatja amb el mòdul: les pàgines només han de portar el <script>.
  if (!document.querySelector('link[data-cv-ajustos]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = `${URL_BASE}ajustos.css`;
    l.dataset.cvAjustos = '1';
    document.head.appendChild(l);
  }

  // Ajustos «de document» des del primer moment.
  for (const c of PLANA) aplicaDocument(c.clau, estat);

  // El so és una veritat única: es carrega a part (no existeix a Node) i s'hi
  // sincronitza. Si el jugador no havia tocat els volums, no es trepitja res.
  import('./so.js').then((m) => {
    A._posaSo(m.so);
    // El que el jugador hagi triat aquí es reaplica; els volums venen del so.
    A._avisa('canvi', '*', null, A.tot());
  }).catch(() => { /* sense so: els volums queden en memòria */ });

  /* -- motor 3D: FOV, resolució, ombres, minimapa --------------------------- */
  let motorVist = null;
  let jocVist = null;
  const aplicaMotor = () => {
    const joc = window.__NIT;
    const motor = joc?.motor;
    if (!motor?.camera) return;
    const a = A._estat();
    if (jocVist !== joc) {
      jocVist = joc;
      motorVist = null;
      // Una partida nova: el minimapa comença com el jugador el vol.
      if (joc.mapaMida === undefined) joc.mapaMida = { ocult: 0, petit: 1, gran: 2 }[a.minimapa] ?? 1;
    }
    if (Math.abs(motor.camera.fov - a.fov) > 0.01) {
      motor.camera.fov = a.fov;
      motor.camera.updateProjectionMatrix?.();
    }
    if (Math.abs(motor.camera.far - a.distancia) > 0.01) {
      motor.camera.far = a.distancia;
      motor.camera.updateProjectionMatrix?.();
    }
    // La resolució adaptativa del motor (ratio) treballa SOTA el sostre del jugador (ratioMax).
    const sostre = Math.max(0.5, Math.min(Math.min(window.devicePixelRatio || 1, 1.5) * a.escalaRender, 2));
    if (motorVist !== `${sostre}|${a.ombres}`) {
      motorVist = `${sostre}|${a.ombres}`;
      try {
        motor.ratioMax = sostre;
        if (motor.ratio !== undefined) motor.ratio = Math.min(motor.ratio, sostre);
        motor.render?.setPixelRatio?.(motor.ratio ?? sostre);
        motor.mida?.(window.innerWidth, window.innerHeight);
        if (motor.render?.shadowMap) motor.render.shadowMap.enabled = !!a.ombres;
      } catch { /* un motor diferent: no passa res */ }
    }
    // Límit de FPS: el motor es dibuixa només si ha passat prou temps.
    if (!motor.__cvFps) {
      const pasOriginal = motor.pas.bind(motor);
      let ultim = 0;
      motor.pas = (bloquejat) => {
        const lim = Number(A.get('limitFps')) || 0;
        const ara = performance.now();
        if (lim && ara - ultim < 1000 / lim - 1) return;
        ultim = ara;
        return pasOriginal(bloquejat);
      };
      motor.__cvFps = true;
    }
    for (const k of ['particules', 'lod', 'sang', 'ssao', 'bloom', 'grano', 'textures', 'antialias', 'ombres']) {
      motor[`qualitat_${k}`] = a[k];
    }
    motor.qualitatParticules = a.particules;
    joc.qualitatParticules = a.particules;
  };
  A.on('canvi', (clau) => {
    if (clau === 'minimapa' || clau === '*') {
      const joc = window.__NIT;
      if (joc) joc.mapaMida = { ocult: 0, petit: 1, gran: 2 }[A.get('minimapa')] ?? 1;
    }
    if (['fov', 'distancia', 'escalaRender', 'ombres', 'particules', 'lod', 'limitFps', '*'].includes(clau)) { motorVist = null; aplicaMotor(); }
  });
  setInterval(aplicaMotor, 700);

  // 22/10: un silenci desat (p. ex. per perdre el focus) feia que el joc no sonés mai més. A cada càrrega, so engegat.
  if (A.get('silenci')) A.set('silenci', false);
  // Silenciar en perdre el focus (només si el jugador no l'havia silenciat ja).
  let silenciatPerFocus = false;
  const focus = (perdut) => {
    if (!A.get('silenciarFocus')) perdut = false;
    if (perdut && !A.get('silenci') && !silenciatPerFocus) { silenciatPerFocus = true; A.set('silenci', true); }
    else if (!perdut && silenciatPerFocus) { silenciatPerFocus = false; A.set('silenci', false); }
  };
  // Només compta perdre un focus que s'havia tingut (un navegador sense finestra mai no el té).
  let tingutFocus = document.hasFocus();
  addEventListener('blur', () => { if (tingutFocus) focus(true); });
  addEventListener('focus', () => { tingutFocus = true; focus(false); });
  document.addEventListener('visibilitychange', () => focus(document.hidden));

  // Si la música (banda sonora) arriba tard, el seu volum passa a ser el que es llegeix.
  const iv = setInterval(() => {
    if (window.BandaSonora?.volum) {
      A._sincronitzaDelSo();
      clearInterval(iv);
    }
  }, 1000);
  setTimeout(() => clearInterval(iv), 120000);

  /* -- tecles: traducció de les assignades i obertura del panell ---------- */
  const escrivint = (e) => {
    const t = e.target;
    return !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.closest?.('.cv-aj') || t?.isContentEditable;
  };
  addEventListener('keydown', tecladaGlobal, true);
  addEventListener('keyup', tecladaGlobal, true);

  function tecladaGlobal(e) {
    if (e.__cvRemap) return;
    const tipus = e.type;
    // 1. Panell obert: és seu tot el teclat.
    if (A.obert) {
      if (tipus === 'keyup') { e.stopImmediatePropagation(); return; }
      return tecladaPanell(e);
    }
    // 2. Obrir el panell (només dins la partida; a la portada la P és la pel·lícula).
    if (tipus === 'keydown' && e.code === A.tecla('ajustos') && !e.repeat && enPartida() && !escrivint(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      A.obre();
      return;
    }
    // 3. Tecles reassignades: es tradueixen a les de sempre (el joc, l'inventari i
    //    la banda sonora llegeixen `e.code`: així no cal tocar-los).
    if (!traduible() || escrivint(e)) return;
    const t = A._estat().tecles;
    let real = null;
    for (const [acc, d] of Object.entries(ACCIONS)) if (d.tradueix && t[acc] === e.code && t[acc] !== d.defecte) real = d.defecte;
    if (real) { e.stopImmediatePropagation(); e.preventDefault(); envia(tipus, real, e.repeat); return; }
    for (const [acc, d] of Object.entries(ACCIONS)) {
      if (d.tradueix && d.defecte === e.code && t[acc] !== d.defecte) { e.stopImmediatePropagation(); return; }
    }
  }

  /** Només durant la nit i fora de minijocs: a la resta cada tecla és la de sempre. */
  function traduible() {
    const j = window.__NIT;
    return !!j && (j.fase === 'nit' || j.fase === undefined) && !j.ocupat && !A.obert;
  }
  const clauDe = (c) => (/^Key[A-Z]$/.test(c) ? c.slice(3).toLowerCase() : c);
  function envia(tipus, codi, repeat = false) {
    const ev = new KeyboardEvent(tipus, { code: codi, key: clauDe(codi), repeat, bubbles: true, cancelable: true });
    ev.__cvRemap = true;
    window.dispatchEvent(ev);
  }

  /* -- botons del ratolí assignats a una acció (clic mig, laterals…) ------ */
  const botoARatoli = (e) => {
    if (e.__cvRemap || !traduible() || A.obert) return;
    const t = A._estat().tecles;
    for (const [acc, d] of Object.entries(ACCIONS)) {
      if (d.joc && t[acc] === `Mouse${e.button}`) {
        e.preventDefault();
        e.stopImmediatePropagation();
        envia(e.type === 'mousedown' ? 'keydown' : 'keyup', d.tradueix ? d.defecte : t[acc]);
        return;
      }
    }
  };
  addEventListener('mousedown', botoARatoli, true);
  addEventListener('mouseup', botoARatoli, true);

  /* -- mando: moviment, mirada i botons fixos, sense configuració --------- */
  // Accions del joc que el mando dispara. Les que llegeix `joc-nit.js` per `Ajustos.tecla`
  // reben la tecla assignada; les que l'inventari/banda tenen fixes, la de sempre.
  const codiAccio = (acc) => (ACCIONS[acc].tradueix ? ACCIONS[acc].defecte : A.tecla(acc));
  const BOTONS_MANDO = { 0: 'saltar', 1: 'deixar', 2: 'interactuar', 3: 'usar', 4: 'inventari', 5: 'habilitat', 6: 'correr', 7: 'disparar', 8: 'mapa' };
  const gpPremuts = new Set();
  const gpTecla = (codi, on) => {
    if (on === gpPremuts.has(codi)) return;
    if (on) gpPremuts.add(codi); else gpPremuts.delete(codi);
    envia(on ? 'keydown' : 'keyup', codi);
  };
  const sondaMando = () => {
    const gp = [...(navigator.getGamepads?.() || [])].find(Boolean);
    const j = window.__NIT;
    if (!gp || !traduible()) { for (const c of [...gpPremuts]) gpTecla(c, false); return; }
    const ax = gp.axes || [];
    const mort = 0.3;
    gpTecla(codiAccio('endavant'), (ax[1] || 0) < -mort);
    gpTecla(codiAccio('enrere'), (ax[1] || 0) > mort);
    gpTecla(codiAccio('esquerra'), (ax[0] || 0) < -mort);
    gpTecla(codiAccio('dreta'), (ax[0] || 0) > mort);
    for (const [b, acc] of Object.entries(BOTONS_MANDO)) gpTecla(codiAccio(acc), !!gp.buttons[b]?.pressed);
    const m = j.motor;
    if (m && !j.mort) {
      const dx = Math.abs(ax[2] || 0) > mort ? ax[2] : 0;
      const dy = Math.abs(ax[3] || 0) > mort ? ax[3] : 0;
      const sens = 0.045 * (A.get('sensibilitat') || 1);
      m.gir -= dx * sens;
      m.inclinacio = Math.max(-1.2, Math.min(1.2, m.inclinacio - dy * sens * (A.get('invertirY') ? -1 : 1)));
    }
  };
  let timerMando = null;
  addEventListener('gamepadconnected', () => { if (!timerMando) timerMando = setInterval(sondaMando, 16); });

  function enPartida() {
    return !!(window.__MENU?.joc || window.__NIT);
  }

  /* -- el panell ---------------------------------------------------------- */
  let capa = null;
  let tornaFocus = null;

  const fmt = (c, v) => {
    if (c.fmt === 'tant') return `${Math.round(v * 100)} %`;
    if (c.fmt === 'x') return `× ${v.toFixed(2).replace('.', ',')}`;
    if (c.fmt === 'graus') return `${Math.round(v)}°`;
    if (c.fmt === 'm') return `${Math.round(v)} m`;
    if (c.fmt === 'n') return String(Math.round(v));
    return String(v);
  };

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function construeix() {
    capa = el('div', 'cv-aj');
    capa.setAttribute('role', 'dialog');
    capa.setAttribute('aria-modal', 'true');
    capa.setAttribute('aria-label', 'Ajustos');
    capa.hidden = true;
    const caixa = el('div', 'cv-aj-caixa');
    const cap = el('div', 'cv-aj-cap');
    cap.append(el('span', 'cv-aj-etiqueta', 'De guàrdia'), el('h2', 'cv-aj-titol', 'AJUSTOS'));
    const pest = el('div', 'cv-aj-pestanyes');
    for (const [k, t] of PESTANYES) {
      const b = el('button', 'cv-aj-pestanya cv-aj-ctl', t);
      b.type = 'button';
      b.dataset.ajPest = k;
      pest.append(b);
    }
    cap.append(pest);
    const peu = el('div', 'cv-aj-peu');
    const bReset = el('button', 'cv-aj-boto fantasma', 'Valors de fàbrica');
    bReset.type = 'button';
    bReset.dataset.ajAccio = 'reinicia';
    const bTanca = el('button', 'cv-aj-boto', 'Tornar (ESC)');
    bTanca.type = 'button';
    bTanca.dataset.ajAccio = 'tanca';
    peu.append(bReset, bTanca);
    const cossos = {};
    for (const [k] of PESTANYES) {
      const c = el('div', 'cv-aj-cos');
      c.dataset.v = k;
      c.hidden = true;
      cossos[k] = c;
    }
    for (const g of ESQUEMA) {
      const s2 = el('section', 'cv-aj-grup');
      s2.append(el('h3', 'cv-aj-grup-nom', g.grup));
      for (const c of g.claus) s2.append(filaControl(c));
      cossos[g.pest].append(s2);
    }
    const cos = cossos.grafics;
    const ctrl = cossos.controls;
    const grups = {};
    for (const [acc, d] of Object.entries(ACCIONS)) {
      if (!grups[d.grup]) {
        const sec = el('section', 'cv-aj-grup');
        sec.append(el('h3', 'cv-aj-grup-nom', d.grup));
        const graella = el('div', 'cv-aj-tecles');
        sec.append(graella);
        ctrl.append(sec);
        grups[d.grup] = graella;
      }
      const f = el('div', 'cv-aj-tecla');
      f.append(el('span', 'cv-aj-nom', d.nom));
      const b = el('button', 'cv-aj-boto tecla cv-aj-ctl');
      b.type = 'button';
      b.dataset.ajTecla = acc;
      f.append(b);
      grups[d.grup].append(f);
    }
    const avis = el('p', 'cv-aj-avis');
    avis.dataset.ajAvis = '1';
    caixa.append(cap, ...Object.values(cossos), avis, peu);
    capa.append(caixa);
    document.body.append(capa);

    capa.addEventListener('input', (e) => {
      const n = e.target.closest?.('[data-aj]');
      if (!n) return;
      const c = PER_CLAU[n.dataset.aj];
      const v = c.tipus === 'rang' ? Number(n.value) : c.tipus === 'interruptor' ? n.checked : n.value;
      A.set(c.clau, v);
    });
    capa.addEventListener('click', (e) => {
      const b = e.target.closest?.('button');
      if (!b) { if (e.target === capa) A.tanca(); return; }
      if (b.dataset.ajAccio === 'tanca') A.tanca();
      else if (b.dataset.ajAccio === 'reinicia') { A.reiniciaPestanya(vistaActual); avisa(''); refresca(); }
      else if (b.dataset.ajPest) vesA(b.dataset.ajPest);
      else if (b.dataset.ajTecla) { enRebind = { accio: b.dataset.ajTecla, boto: b }; pendent = null; avisa(''); refresca(); }
    });
    // Un botó del ratolí també es pot assignar (clic mig, laterals).
    capa.addEventListener('mousedown', (e) => {
      if (!enRebind || e.button === 0 || e.button > 4) return;
      e.preventDefault();
      assigna(enRebind.accio, `Mouse${e.button}`);
    });
    capa.addEventListener('contextmenu', (e) => { if (enRebind) e.preventDefault(); });
  }

  let vistaActual = 'grafics';
  let enRebind = null; // { accio, boto }
  let pendent = null; // conflicte per confirmar { accio, codi }

  function avisa(text) {
    const n = capa?.querySelector('[data-aj-avis]');
    if (n) n.textContent = text;
  }

  function vesA(v) {
    vistaActual = v;
    enRebind = null;
    for (const c of capa.querySelectorAll('[data-v]')) { c.hidden = c.dataset.v !== v; if (!c.hidden) c.scrollTop = 0; }
    for (const b of capa.querySelectorAll('[data-aj-pest]')) b.classList.toggle('actiu', b.dataset.ajPest === v);
    const r = capa.querySelector('[data-aj-accio="reinicia"]');
    r.textContent = 'Restableix';
    refresca();
  }

  /** Assigna una tecla; si ja és d'una altra acció, cal confirmar (es intercanvien). */
  function assigna(accio, codi) {
    const altra = A.conflicte(accio, codi);
    if (altra && !(pendent && pendent.accio === accio && pendent.codi === codi)) {
      pendent = { accio, codi };
      avisa(`${nomTecla(codi)} ja és de «${ACCIONS[altra].nom}». Torna-la a prémer per intercanviar-les.`);
      return;
    }
    A.posaTecla(accio, codi);
    enRebind = null;
    pendent = null;
    avisa(altra ? `Intercanviades amb «${ACCIONS[altra].nom}».` : '');
    refresca();
  }

  function filaControl(c) {
    const f = el('label', 'cv-aj-fila');
    const nom = el('span', 'cv-aj-nom', c.nom);
    if (c.detall) nom.append(el('small', '', c.detall));
    let ctl;
    if (c.tipus === 'rang') {
      ctl = el('input');
      ctl.type = 'range';
      Object.assign(ctl, { min: c.min, max: c.max, step: c.pas });
    } else if (c.tipus === 'interruptor') {
      ctl = el('input');
      ctl.type = 'checkbox';
    } else {
      ctl = el('select');
      for (const [k, t] of Object.entries(c.opcions)) {
        const o = el('option', '', t);
        o.value = k;
        ctl.append(o);
      }
    }
    ctl.dataset.aj = c.clau;
    ctl.classList.add('cv-aj-ctl');
    const sortida = el('output', 'cv-aj-valor');
    sortida.dataset.ajSortida = c.clau;
    f.append(nom, ctl, sortida);
    return f;
  }

  function refresca() {
    if (!capa) return;
    A._sincronitzaDelSo();
    const a = A._estat();
    for (const b of capa.querySelectorAll('[data-aj-tecla]')) {
      const esperant = enRebind?.boto === b;
      b.textContent = esperant ? 'prem…' : nomTecla(a.tecles[b.dataset.ajTecla]);
      b.classList.toggle('esperant', esperant);
      b.classList.toggle('canviada', a.tecles[b.dataset.ajTecla] !== ACCIONS[b.dataset.ajTecla].defecte);
    }
    for (const c of PLANA) {
      const n = capa.querySelector(`[data-aj="${c.clau}"]`);
      if (!n) continue;
      if (c.tipus === 'interruptor') n.checked = !!a[c.clau];
      else n.value = String(a[c.clau]);
      const s = capa.querySelector(`[data-aj-sortida="${c.clau}"]`);
      if (s) s.textContent = c.tipus === 'rang' ? fmt(c, a[c.clau]) : c.tipus === 'interruptor' ? (a[c.clau] ? 'SÍ' : 'NO') : '';
    }
  }

  function tecladaPanell(e) {
    if (enRebind) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') { enRebind = null; pendent = null; avisa(''); refresca(); return; }
      if (!codiValid(e.code)) return;
      assigna(enRebind.accio, e.code);
      return;
    }
    const dins = capa.contains(document.activeElement);
    // Es preserva el que fa el navegador amb Tab, Espai, Enter i el text de camps.
    if (e.code === 'Escape' || (e.code === A.tecla('ajustos') && e.code !== 'Enter')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      A.tanca();
      return;
    }
    e.stopImmediatePropagation(); // el joc no veu res mentre hi ha el panell
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      const ctls = [...capa.querySelectorAll('.cv-aj-ctl')].filter((n) => n.offsetParent);
      const actiu = document.activeElement;
      // Els <select> fan servir ↑↓ per canviar d'opció; amb Tab es passa d'un a l'altre.
      if (actiu?.tagName === 'SELECT') return;
      e.preventDefault();
      const i = ctls.indexOf(actiu);
      const n = e.code === 'ArrowDown' ? (i + 1) % ctls.length : (i <= 0 ? ctls.length - 1 : i - 1);
      ctls[n]?.focus();
      return;
    }
    if (!dins) {
      // Sense res enfocat: la primera fletxa enfoca el primer control.
      if (e.code.startsWith('Arrow')) { e.preventDefault(); [...capa.querySelectorAll('.cv-aj-ctl')].find((n) => n.offsetParent)?.focus(); }
      return;
    }
    const act = document.activeElement;
    // Casella: ← i → també la canvien.
    if (act?.type === 'checkbox' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
      e.preventDefault();
      act.checked = e.code === 'ArrowRight';
      act.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // Les lletres soltes no han de fer res al joc (ja s'ha aturat): res més a fer.
  }

  A.obre = () => {
    if (A.obert) return;
    if (!capa) construeix();
    tornaFocus = document.activeElement;
    document.exitPointerLock?.();
    try { window.__NIT?.motor?.tecles?.clear?.(); } catch { /* ignorat */ }
    A.obert = true;
    capa.hidden = false;
    vesA(vistaActual);
    // El primer control, perquè el teclat funcioni des del primer instant.
    (capa.querySelector('.cv-aj-ctl'))?.focus({ preventScroll: true });
    A._avisa('obre');
  };
  A.tanca = () => {
    if (!A.obert) return;
    A.obert = false;
    enRebind = null;
    capa.hidden = true;
    try { tornaFocus?.blur?.(); document.activeElement?.blur?.(); } catch { /* ignorat */ }
    A._avisa('tanca');
  };
  A.alterna = () => (A.obert ? A.tanca() : A.obre());

  // Sincronització: si el volum canvia des de fora (la pausa antiga), el panell obert ho segueix.
  A.on('canvi', () => { if (A.obert) refresca(); });

  // Els mòduls germans (xat amb veu i resum) viatgen amb aquest.
  if (!/[?&]sense-extres\b/.test(location.search)) {
    import('./xat-veu.js').catch((e) => console.warn('[ajustos] xat-veu no s’ha carregat', e));
    import('./resum.js').catch((e) => console.warn('[ajustos] resum no s’ha carregat', e));
  }
}

export default Ajustos;
