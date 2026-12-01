/**
 * CODI VERMELL — les regles de les quatre nits.
 * =============================================
 *
 * El joc en dues frases:
 *
 *   Sou quatre de guàrdia a un hospital. Quatre nits, quatre onades:
 *   entren ferits, després infectats, després zombis, i la quarta nit
 *   arriba el ZOMBI ZERO.
 *
 * Fases (vegeu docs/contracte-zombis.md)
 * --------------------------------------
 *   vestidor   encara no ha començat ningú (sala oberta)
 *   cinematica incident de la nit (auto-timeout 12 s, o /segueix)
 *   nit        la nit jugable (segons_nit, 150 per defecte)
 *   resultats  rol i estadístiques de cadascú (auto-timeout 12 s, o /segueix)
 *   final      victòria o derrota
 *
 * Què es fa a la nit
 * ------------------
 *   E (curt)  mirar    veus de debò com està el ferit (i si és infectat). 2 s.
 *   E (llarg) curar    se'n va a casa. 3 s (1,5 s la infermeria).
 *   Un ferit INFECTAT que ningú cura a temps es converteix en zombi.
 *   Els zombis persegueixen i maten. Qui mor reapareix la nit següent
 *   (a la 4, als 20 s, a l'entrada).
 *   Nit 4: pistoles per terra (E), munició limitada, es dispara amb una
 *   direcció (dx, dz). Si cau el zombi zero, guanya l'equip.
 *
 * Aquest mòdul són NOMÉS les regles. No sap res d'HTTP ni de 3D i la IA dels
 * zombis és a `zombis.js`: es pot jugar una partida sencera des d'una prova,
 * amb un rellotge de mentida (tot rep `quan` en ms).
 */

'use strict';

const ROLS = ['direccio', 'infermeria', 'logistica', 'comunicacio'];

const NITS = 4;
/** Segons que dura la cinemàtica / els resultats si ningú fa «segueix». */
const SEGONS_AUTO = 12;
/** La cinemàtica de la nit porta veu en off (incident + objectiu, uns 30 s): el client mana i diu «segueix» quan acaba la locució; això és la xarxa de seguretat. */
const SEGONS_CINE = 60;
/** A la nit 4, quant triga a reaparèixer qui ha mort. */
const REneix_NIT4 = 20;

/** Quant costa cada cosa, en segons. Mirar és barat. */
const DURADA = { mirar: 2, curar: 3 };

/** A quina distància es pot tocar un llit. */
const ABAST = 4.5;
/** A quina distància es pot agafar una pistola. */
const ABAST_PISTOLA = 2.6;

/* ------------------------------------------------------------ equilibri */
/** Tot el que es pot tocar per equilibrar, en un sol lloc. */
const CFG = {
  vidaJugador: 100,
  vidaDireccio: 100,
  zombi: { vida: 2, vel_patrulla: 1.0, vel_persegueix: 2.5, dany: 8, cadencia: 1.3, abast: 1.5, radi: 0.9 },
  boss: { vida: 40, vel_patrulla: 1.2, vel_persegueix: 2.8, dany: 20, cadencia: 1.6, abast: 2.0, radi: 1.3 },
  pistola: { municio: 999, infinita: true, abast: 22, cadencia: 0.55, radi_extra: 0 },
  danyDireccio: 2,
  extraLogistica: 4,
  perCuradesMunicio: 6, // cada tantes cures a les nits 1-3, una pistola més
  nit4: { pistoles: 6, zombis_inici: 8, refors_cada: 8, max_vius: 11 }, // 23/10: bales infinites -> molts més enemics
  // Cada nit és més llarga i porta més de tot (Pau: «de la 2a ronda, més llarga, més clients i més de tot»).
  // Segons de la nit jugable. Les proves en temps curt escalen aquests valors (vegeu creaPartida: segons_nit).
  durada: { 1: 30, 2: 170, 3: 220, 4: 280 }, // la primera nit és una introducció curta
  nitsZombis: { 1: 0, 2: 5, 3: 8 },
  // APERTURA PROGRESSIVA: sales obertes cada nit (la resta, amb la porta tancada: sense pacients, objectes,
  // situacions, zombis ni infecció, i sense camí per a bots i zombis). Els passadissos sempre són oberts.
  salesObertes: {
    1: ['entrada', 'urgencies', 'coordinacio'],
    2: ['entrada', 'urgencies', 'coordinacio', 'infermeria', 'magatzem'],
    3: ['entrada', 'urgencies', 'coordinacio', 'infermeria', 'magatzem', 'quirofan'],
    4: ['entrada', 'urgencies', 'coordinacio', 'infermeria', 'magatzem', 'quirofan', 'uci'],
  },
  // Màxim de zombis normals vius a la vegada (refors, infecció de sales i conversions). Pocs, però més perillosos.
  maxVius: { 1: 0, 2: 5, 3: 8, 4: 11 },
  // Els zombis també ataquen els pacients al llit.
  pacient: { salut: 160, infecta: 0.25 },
  infectats: { 1: 0, 2: 2, 3: 3, 4: 1 },
  ferits: { 1: 17, 2: 29, 3: 34, 4: 20 }, // 23/10: un pacient per llit de les sales obertes (17/29/34/39 llits)
  // Els ferits arriben en oleades escalonades.
  oleades: { 1: 2, 2: 3, 3: 4, 4: 2 },
  // Refors de zombis durant la nit: cada `cada` s arriba un zombi (fins a `max` de vius).
  refors: { 2: { cada: 16, max: 5 }, 3: { cada: 10, max: 8 } }, // la nit 4 fa servir nit4.refors_cada/max_vius
  // Corredors (ràpids, fràgils) des de la nit 3: fracció dels zombis nous.
  corredor: { vida: 1, vel_patrulla: 1.3, vel_persegueix: 2.9, dany: 8, cadencia: 1.0, abast: 1.5, radi: 0.8 },
  fraccioCorredor: { 3: 0.2, 4: 0.3 },
  aguantaInfectat: 100,
  atordiment: 5,
  cdDistraccio: 25,
  radiDistraccio: 14,
};

/** Sales obertes de la nit actual d'una partida (o d'una nit: `obertes(p)` / `obertesNit(3)`). */
const obertesNit = (nit) => CFG.salesObertes[Math.min(Math.max(Number(nit) || 1, 1), 4)];
const obertes = (p) => obertesNit(p.nit);
/** Les sales que s'obren aquesta nit (les de la nit 1 no es compten com a «noves»). */
/** Per a proves que necessiten tot l'hospital obert des de la nit 1 (no es fa servir al joc). */
function totesOberts() {
  const tot = SALES.map((s) => s.id);
  for (const k of [1, 2, 3, 4]) CFG.salesObertes[k] = [...tot];
}
const salesNoves = (nit) => (nit <= 1 ? [] : obertesNit(nit).filter((id) => !obertesNit(nit - 1).includes(id)));

/** Els llocs de l'hospital on hi ha llits, amb el nom que es llegeix. */
const SALES = [
  { id: 'uci', nom: 'UCI', llits: [[-28, -27], [-21, -24], [-14, -28], [-8, -24], [-6, -29]] },
  { id: 'quirofan', nom: 'QUIRÒFAN', llits: [[8, -27], [16, -24], [24, -28], [30, -24], [20.6, -25]] },
  { id: 'urgencies', nom: 'URGÈNCIES', llits: [[-28, -12], [-20, -6], [-13, -12], [-7, -6], [-16, -8.4], [-20, -10.4]] },
  { id: 'magatzem', nom: 'MAGATZEM', llits: [[8, -12], [14, -6], [24, -12], [30, -7], [15.6, -12.4], [6.6, -6.4]] },
  { id: 'coordinacio', nom: 'COORDINACIÓ', llits: [[-28, 5], [-21, 12], [-13, 6], [-7, 12], [-30, 11.6], [-6, 5.6]] },
  { id: 'infermeria', nom: 'INFERMERIA', llits: [[8, 5], [14, 12], [24, 6], [30, 12], [16.6, 5.6], [20.6, 11.6]] },
  { id: 'entrada', nom: 'SALA D’ESPERA', llits: [[-24, 24], [-12, 27], [0, 24], [12, 27], [24, 24]] },
];

/** On cau una pistola a la nit 4 (sales diferents, lluny dels llits). */
const PUNTS_PISTOLA = [
  [-20, -22], [20, -22], [-20, -9], [20, -9], [-20, 9], [20, 9], [-8, 22], [8, 22], [0, -10], [0, 8],
];

/** On reapareix qui ha mort (a l'entrada) i on comença cadascú. */
const ENTRADA = { x: 0, z: 26 };
const INICI = {
  direccio: { x: -20, z: -24 },
  infermeria: { x: 18, z: 8 },
  logistica: { x: 18, z: -9 },
  comunicacio: { x: -18, z: 8 },
};
/** Sala de casa de cada càrrec i on comença si encara és tancada. */
const SALA_CASA = { direccio: 'uci', infermeria: 'infermeria', logistica: 'magatzem', comunicacio: 'coordinacio' };
const INICI_ALT = {
  direccio: { x: -18, z: -9 }, // urgències
  infermeria: { x: -10, z: 9.5 }, // coordinació
  logistica: { x: -6, z: 22.5 }, // sala d'espera
  comunicacio: { x: -18, z: 8 },
};
/** On comença un càrrec la nit `nit`: a casa si la sala és oberta, si no en una d'oberta. */
const iniciDe = (rol, nit) => (obertesNit(nit).includes(SALA_CASA[rol]) ? INICI[rol] : INICI_ALT[rol]);

/** Les habilitats de cada càrrec. */
const HABILITATS = {
  direccio: {
    nom: 'Punteria',
    text: 'Les teves bales fan el doble de mal.',
    activa: false,
  },
  infermeria: {
    nom: 'Reanimar',
    text: 'Cures el doble de ràpid. Pots reanimar un company mort a prop (un cop per nit).',
    activa: true,
  },
  logistica: {
    nom: 'Munició',
    text: 'Cada pistola que agafes porta 4 bales més.',
    activa: false,
  },
  comunicacio: {
    nom: 'Distracció',
    text: 'Un crit: els zombis propers queden atordits uns segons (cada 25 s).',
    activa: true,
  },
};

/** Els incidents, un per nit, de més rar a l'apocalipsi. */
const INCIDENTS = [
  {
    titol: 'L’accident de l’autopista',
    text: 'Un autobús escolar i tres cotxes s’han encadenat a la C-16, a mitja nit. Arriben ferits per tot arreu, amb talls i mossegades que no semblen d’accident. Algú diu que ha vist un home aixecar-se després d’un cop impossible. Només teniu oberts l’entrada, urgències i coordinació; la resta d’ales són condemnades amb cinta i cadenat. Calma: només cal atendre’ls.',
  },
  {
    titol: 'Febre sense nom',
    text: 'Els ferits d’ahir no es recuperen. Tenen els ulls blancs, la pell freda i una febre que no baixa. Un auxiliar jura que ha sentit grunys al soterrani. A la ràdio parlen d’un brot a la ciutat. Alguns pacients no s’han d’abandonar al llit. Aquesta nit s’obren l’ala d’infermeria i el magatzem.',
  },
  {
    titol: 'Quarantena trencada',
    text: 'La policia ha abandonat els controls. Els infectats ja no es queden al llit: es llevaran i caminaran pels passadissos. La ciutat crema. Si no els cureu a temps, es giraran contra vosaltres. Corre, atura’ls o amaga’t. Han trencat els cadenats del quiròfan: també s’obre.',
  },
  {
    titol: 'L’última nit',
    text: 'Han forçat les portes. Una cosa enorme, el pacient zero, camina pels passadissos i arrossega tota la ciutat darrere seu. Hi ha pistoles escampades per l’hospital i poques bales. Mateu-lo, o no veurem l’alba. S’ha obert l’última ala, la UCI: tot l’hospital és vostre.',
  },
];

/**
 * Daus repetibles: la mateixa llavor, la mateixa partida.
 * Es descarten els deu primers valors (xorshift amb llavors petites).
 */
function daus(llavor) {
  let x = llavor >>> 0 || 1;
  const seguent = () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
  for (let i = 0; i < 10; i++) seguent();
  return seguent;
}

const NOMS = [
  'Dona, 34', 'Home, 61', 'Noi, 17', 'Dona, 78', 'Home, 45', 'Nena, 9',
  'Home, 23', 'Dona, 52', 'Home, 70', 'Dona, 29', 'Noi, 15', 'Home, 38',
  'Dona, 66', 'Home, 19', 'Dona, 41', 'Home, 55', 'Dona, 12', 'Home, 84',
];

const jugadorNou = (rol) => ({
  rol,
  viu: true,
  vida: CFG.vidaJugador,
  vidaMax: CFG.vidaJugador,
  pistola: null,
  morT: null, // segon de la nit en què va morir
  reneixT: null, // segon de la nit en què reapareix (només nit 4)
  spawn: { ...INICI[rol] },
  spawnId: 0,
  habilitatT: -Infinity, // quan la va fer servir per última vegada
  habilitatNit: 0,
  ultimTret: -Infinity,
  cos: null, // on va morir
  ultimaCausa: null,
  nitStats: statsBuit(),
  totalStats: statsBuit(),
});

function statsBuit() {
  return { curats: 0, zombisMorts: 0, morts: 0, mort_per: null, objectesUsats: 0, reapariciones: 0 };
}

/**
 * Munta una partida sencera: 4 nits. Els ferits de totes les nits es
 * generen aquí (repetibles amb la llavor).
 */
function creaPartida({ llavor = Date.now(), segons_nit, segons_ronda = 150, nits = NITS } = {}) {
  const d = daus(llavor);
  // Duració de cada nit: CFG.durada, o escalada si es dona `segons_nit` (proves en temps curt:
  // la nit 1 dura `segons_nit` i les altres en proporció).
  const base = segons_nit || null;
  const durades = [];
  for (let nit = 1; nit <= nits; nit++) {
    durades.push(base ? Math.max(5, nit === 1 ? Math.round(base) : Math.round((base * CFG.durada[nit]) / 120)) : CFG.durada[nit]); // 120 = referència fixa (durada antiga de la nit 1)
  }
  const segons1 = durades[0];
  void segons_ronda;

  const ferits = [];
  for (let nit = 1; nit <= nits; nit++) {
    const segons = durades[nit - 1];
    const quants = CFG.ferits[nit] ?? 0;
    const ola = Math.max(1, CFG.oleades[nit] || 1);
    const infectats = new Set();
    // Els infectats són escollits a l'atzar d'entre els no greus.
    while (infectats.size < Math.min(CFG.infectats[nit] ?? 0, quants)) {
      infectats.add(Math.floor(d() * quants));
    }
    // Un llit per pacient: tots els llits de les sales obertes, barrejats (si en sobren pacients, es repeteixen).
    const llitsN = SALES.filter((s) => obertesNit(nit).includes(s.id)).flatMap((s) => s.llits.map((l) => ({ sala: s, llit: l })));
    for (let i = llitsN.length - 1; i > 0; i--) {
      const j = Math.floor(d() * (i + 1));
      [llitsN[i], llitsN[j]] = [llitsN[j], llitsN[i]];
    }
    for (let i = 0; i < quants; i++) {
      const { sala, llit } = llitsN[i % llitsN.length];
      const infectat = infectats.has(i);
      const greu = !infectat && d() < 0.4;
      const real = greu ? 'roig' : infectat ? 'groc' : d() < 0.5 ? 'groc' : 'verd';
      ferits.push({
        id: `n${nit}p${i + 1}`,
        ronda: nit, // alias per a codi vell
        nit,
        nom: NOMS[(ferits.length + Math.floor(d() * 3)) % NOMS.length],
        sala: sala.id,
        sala_nom: sala.nom,
        x: llit[0],
        z: llit[1],
        real,
        fitxa: real,
        infectat,
        // Oleades escalonades: cada ola arriba de cop (amb un petit goteig dins).
        entra: Math.round(
          ((Math.floor((i * ola) / quants) / ola) * 0.75 + ((i % Math.ceil(quants / ola)) / quants) * 0.12) * segons,
        ),
        // Un vermell aguanta poc; un infectat triga a girar-se; la resta se'n va sol.
        aguanta: greu ? 35 : infectat ? CFG.aguantaInfectat : segons,
        mirat_per: [],
        curat_per: null,
        mort: false,
        convertit: false,
        salut: CFG.pacient.salut,
      });
    }
  }

  const p = {
    llavor,
    nits,
    segons_nit: segons1,
    segons_ronda: segons1, // alias
    durades, // segons de cada nit (la actual és segons_nit)
    fase: 'vestidor',
    estat: 'vestidor', // alias de fase per a codi vell
    nit: 1,
    ronda: 1,
    comenca: null, // ms: inici de la nit jugable
    faseDesde: null, // ms: inici de la fase actual
    ferits,
    zombis: [],
    pistoles: [],
    trets: [],
    jugs: Object.fromEntries(ROLS.map((r) => [r, jugadorNou(r)])),
    pos: {},
    resultats: [],
    final_: null,
    morts: 0, // pacients morts
    curats: 0,
    zt: 0,
    zid: 0,
    pid: 0,
    ultimRefors: 0,
    municioExtra: 0,
    fora: [], // alias buit (ja no hi ha expulsions)
    rng: d,
  };
  return p;
}

/* ============================================================== rellotge */

/** Segons (enters) de la nit jugable. */
const ara = (p, quan = Date.now()) =>
  p.comenca ? Math.max(0, Math.round((quan - p.comenca) / 1000)) : 0;

/** Segons amb decimals. */
const tf = (p, quan = Date.now()) => (p.comenca ? Math.max(0, (quan - p.comenca) / 1000) : 0);

function canviaFase(p, fase, quan) {
  p.fase = fase;
  p.estat = fase;
  p.faseDesde = quan;
}

/** Arrenca la partida: cinemàtica de la nit 1. */
function comencaPartida(p, quan = Date.now()) {
  if (p.fase !== 'vestidor') return p;
  p.nit = 1;
  p.ronda = 1;
  canviaFase(p, 'cinematica', quan);
  return p;
}

function comencaNit(p, quan) {
  p.segons_nit = p.durades[Math.min(p.nit, p.durades.length) - 1];
  p.segons_ronda = p.segons_nit;
  canviaFase(p, 'nit', quan);
  p.comenca = quan;
  p.ronda = p.nit;
  p.zt = 0;
  p.ultimRefors = 0;
  p.zombis = [];
  p.pistoles = [];
  p.trets = [];
  p.zid = p.zid || 0;
  for (const rol of ROLS) {
    const j = p.jugs[rol];
    j.nitStats = statsBuit();
    if (!j.viu) j.nitStats.reapariciones++;
    j.viu = true;
    j.vida = j.vidaMax;
    j.morT = null;
    j.reneixT = null;
    j.cos = null;
    // 22/10: a partir de la nit 2 s'hi comença amb la pistola i bales (la nit 1, sense arma).
    j.pistola = p.nit >= 2 ? { municio: CFG.pistola.municio } : null;
    j.habilitatT = -Infinity;
    j.ultimTret = -Infinity;
    j.spawn = { ...iniciDe(rol, p.nit) };
    j.spawnId++;
    p.pos[rol] = { x: j.spawn.x, z: j.spawn.z, quan };
  }
  require('./planta').fixa(obertes(p));
  require('./objectius').resetNit(p); // comptadors dels objectius privats d'aquesta nit
  require('./zombis').iniciaNit(p);
  require('./infeccio').iniciaNit(p); // infecció de sales (server/infeccio.js)
  if (p.nit === 4) {
    const mun = CFG.pistola.municio;
    const extra = Math.floor(p.curats3 / CFG.perCuradesMunicio) || 0;
    const quantes = CFG.nit4.pistoles + extra;
    const punts = [...PUNTS_PISTOLA];
    for (let i = 0; i < quantes; i++) {
      // Repartides per tot l'hospital; si en sobren, es reutilitzen punts amb una mica de desplaçament.
      const b = punts[i % punts.length];
      const k = Math.floor(i / punts.length);
      p.pistoles.push({ id: `g${++p.pid}`, x: b[0] + k * 1.2, z: b[1] + k * 0.8, municio: mun });
    }
  }
  require('./situacions-nit').iniciaNit(p); // situacions de la nit (server/situacions-nit.js)
  return p;
}

/** Tanca la nit en curs i passa a resultats (o al final). */
function acabaNit(p, quan, motiu) {
  const situacions = require('./situacions-nit').resum(p);
  const jugadors = ROLS.map((rol) => resumJugador(p, rol, 'nit'));
  const zm = jugadors.reduce((s, j) => s + j.zombisMorts, 0);
  const entrada = {
    nit: p.nit,
    incident: { ...INCIDENTS[Math.min(p.nit, NITS) - 1] },
    curats: jugadors.reduce((s, j) => s + j.curats, 0),
    morts: jugadors.reduce((s, j) => s + j.morts, 0),
    pacientsMorts: p.ferits.filter((f) => f.nit === p.nit && f.mort).length,
    pacientsConvertits: p.ferits.filter((f) => f.nit === p.nit && f.convertit).length,
    pacientsAtacats: p.ferits.filter((f) => f.nit === p.nit && f.atacatPer).length,
    // Pacients que han arribat aquesta nit i han sortit vius (curats o sortits per ells mateixos) / els que s'han perdut (morts o girats en zombi).
    pacientsSalvats: p.ferits.filter((f) => f.nit === p.nit && f.entra <= p.segons_nit && !f.mort && !f.convertit).length,
    pacientsPerduts: p.ferits.filter((f) => f.nit === p.nit && (f.mort || f.convertit)).length,
    zombisMorts: zm,
    situacions,
    jugadors,
  };
  entrada.objectius = require('./objectius').avalua(p, entrada); // objectius privats: només es mostren aquí
  p.resultats.push(entrada);
  // Acumula
  for (const rol of ROLS) {
    const j = p.jugs[rol];
    j.totalStats.curats += j.nitStats.curats;
    j.totalStats.zombisMorts += j.nitStats.zombisMorts;
    j.totalStats.morts += j.nitStats.morts;
    j.totalStats.objectesUsats += j.nitStats.objectesUsats;
    j.totalStats.reapariciones += j.nitStats.reapariciones;
    if (j.nitStats.mort_per) j.totalStats.mort_per = j.nitStats.mort_per;
  }
  if (p.nit <= 3) p.curats3 = (p.curats3 || 0) + entrada.curats;
  if (motiu) {
    p.final_ = {
      guanya: motiu.guanya,
      motiu: motiu.text,
      jugadors: ROLS.map((rol) => resumJugador(p, rol, 'total')),
    };
    canviaFase(p, 'final', quan);
    p.final_.objectius = require('./objectius').resumFinal(p);
    require('./ia-nit').avaluaFinal(p); // explicació amb IA (o local per regles); no bloqueja
  } else {
    canviaFase(p, 'resultats', quan);
    require('./ia-nit').preparaIncident(p, p.nit + 1, p.persones); // incident de la nit que ve, amb antelació
  }
  return p;
}

function resumJugador(p, rol, quin) {
  const j = p.jugs[rol];
  const s = quin === 'nit' ? j.nitStats : j.totalStats;
  return {
    rol,
    viu: j.viu,
    curats: s.curats,
    zombisMorts: s.zombisMorts,
    morts: s.morts,
    mort_per: s.mort_per,
    objectesUsats: s.objectesUsats,
    reapariciones: s.reapariciones,
  };
}

/** Passa de fase (cinemàtica → nit, resultats → cinemàtica següent). */
function segueix(p, quan = Date.now()) {
  actualitza(p, quan);
  if (p.fase === 'cinematica') comencaNit(p, quan);
  else if (p.fase === 'resultats') {
    p.nit++;
    p.ronda = p.nit;
    canviaFase(p, 'cinematica', quan);
  } else return { error: 'ara no toca' };
  return { ok: true, fase: p.fase, nit: p.nit };
}

/**
 * Tot el que passa amb el temps: ferits que es moren o es converteixen,
 * zombis que avancen, reaparicions, final de nit.
 */
function actualitza(p, quan = Date.now()) {
  if (p.fase === 'cinematica' && quan - p.faseDesde >= SEGONS_CINE * 1000) {
    comencaNit(p, quan);
    return p;
  }
  if (p.fase === 'resultats' && quan - p.faseDesde >= SEGONS_AUTO * 1000) {
    p.nit++;
    p.ronda = p.nit;
    canviaFase(p, 'cinematica', quan);
    return p;
  }
  if (p.fase !== 'nit') return p;
  require('./planta').fixa(obertes(p));

  const t = tf(p, quan);
  // Ferits
  for (const f of p.ferits) {
    if (f.nit !== p.nit || f.curat_per || f.mort || f.convertit) continue;
    if (t >= f.entra + f.aguanta) {
      if (f.infectat) {
        // Si ja hi ha prou zombis vius, el pacient infectat simplement mor.
        const vius = p.zombis.filter((z) => z.estat !== 'mort' && !z.boss).length;
        if (vius >= require('./zombis').escala(p, CFG.maxVius[p.nit] ?? 99) + 1) {
          f.mort = true;
          f.mort_a = Math.round(t);
          f.mort_per = 'infeccio';
          p.morts++;
          continue;
        }
        f.convertit = true;
        require('./zombis').converteix(p, f, t);
      } else if (f.real === 'roig') {
        f.mort = true;
        f.mort_a = Math.round(t);
        p.morts++;
      } else {
        f.curat_per = 'sol';
      }
    }
  }
  // Zombis (en passos fixos) i reaparicions
  require('./zombis').avanca(p, t);
  require('./situacions-nit').avanca(p, t);
  require('./infeccio').avanca(p, t);
  if (p.nit === 4) {
    for (const rol of ROLS) {
      const j = p.jugs[rol];
      if (!j.viu && j.reneixT != null && t >= j.reneixT) reneix(p, rol, quan);
    }
  }
  require('./zombis').reforsos(p, t);

  // Final de la nit
  if (p.nit === 4) {
    const boss = p.zombis.find((z) => z.boss);
    if (boss && boss.estat === 'mort') {
      acabaNit(p, quan, { guanya: true, text: 'Heu abatut el zombi zero. L’hospital respira: la nit s’acaba.' });
    } else if (ROLS.every((r) => !p.jugs[r].viu)) {
      acabaNit(p, quan, { guanya: false, text: 'Heu caigut tots alhora. El zombi zero ha guanyat.' });
    } else if (t >= p.segons_nit) {
      acabaNit(p, quan, { guanya: false, text: 'S’ha acabat el temps: el zombi zero continua dret.' });
    }
  } else if (t >= p.segons_nit) {
    acabaNit(p, quan, null);
  }
  return p;
}

function reneix(p, rol, quan) {
  const j = p.jugs[rol];
  j.viu = true;
  j.vida = j.vidaMax;
  j.morT = null;
  j.reneixT = null;
  j.cos = null;
  j.spawn = { x: ENTRADA.x + (ROLS.indexOf(rol) - 1.5) * 2, z: ENTRADA.z };
  j.spawnId++;
  j.nitStats.reapariciones++;
  p.pos[rol] = { x: j.spawn.x, z: j.spawn.z, quan };
}

/** Un jugador rep mal. Torna true si ha mort. */
function fesMal(p, rol, dany, causa, t, origen) {
  const j = p.jugs[rol];
  if (!j || !j.viu) return false;
  dany = require('./objectes').reduceixDany(p, rol, dany); // armilla
  j.vida -= dany;
  // Esdeveniment de dany per al client (que no mostra la barra de vida, només la sang a pantalla).
  if (dany > 0) {
    const pos = p.pos[rol];
    let dx = 0;
    let dz = 0;
    if (origen && pos) {
      const d = Math.hypot(origen.x - pos.x, origen.z - pos.z) || 1;
      dx = (origen.x - pos.x) / d;
      dz = (origen.z - pos.z) / d;
    }
    j.danyRebut = {
      seq: (j.danyRebut?.seq || 0) + 1,
      intensitat: Math.round(Math.min(1, dany / (j.vidaMax * 0.35)) * 100) / 100,
      dx: Math.round(dx * 100) / 100,
      dz: Math.round(dz * 100) / 100,
      angle: origen && pos ? Math.round(Math.atan2(dx, dz) * 100) / 100 : null,
      tipus: causa === 'caiguda' ? 'caiguda' : 'zombi',
      t: Math.round(t * 10) / 10,
    };
  }
  if (j.vida > 0) return false;
  j.vida = 0;
  j.viu = false;
  j.morT = t;
  j.ultimaCausa = causa;
  j.nitStats.morts++;
  j.nitStats.mort_per = causa;
  const pos = p.pos[rol];
  j.cos = pos ? { x: pos.x, z: pos.z } : { x: INICI[rol].x, z: INICI[rol].z };
  j.reneixT = p.nit === 4 ? t + REneix_NIT4 : null;
  require('./objectes').moriu(p, rol, j.cos); // deixa caure l'inventari
  if (j.pistola) {
    p.pistoles.push({ id: `g${++p.pid}`, x: j.cos.x, z: j.cos.z, municio: j.pistola.municio });
    j.pistola = null;
  }
  return true;
}

/* ============================================================ accions */

/** Un zombi ataca un pacient al llit: perd salut, pot infectar-se i mor si ningú el defensa. */
function feriFerit(p, f, dany, t) {
  if (f.mort || f.curat_per || f.convertit) return false;
  if (f.salut == null) f.salut = CFG.pacient.salut;
  f.salut -= dany;
  f.atacatPer = true;
  f.atacatT = t;
  if (!f.infectat && p.rng() < CFG.pacient.infecta) {
    f.infectat = true;
    f.infectatPerZombi = true;
    f.aguanta = Math.min(f.aguanta, t - f.entra + CFG.aguantaInfectat * 0.6);
  }
  if (f.salut <= 0) {
    f.salut = 0;
    f.mort = true;
    f.mort_a = Math.round(t);
    f.mort_per = 'zombi';
    p.morts++;
    return true;
  }
  return false;
}

function ferit(p, id) {
  return p.ferits.find((f) => f.id === id);
}

/** Els ferits d'aquesta nit que ara mateix són al llit. */
function alLlit(p, t) {
  return p.ferits.filter(
    (f) => f.nit === p.nit && !f.curat_per && !f.mort && !f.convertit && t >= f.entra,
  );
}

function aprop(f, x, z) {
  return x == null || Math.hypot(f.x - x, f.z - z) <= ABAST;
}

function comprova(p, rol, quan) {
  actualitza(p, quan);
  if (p.fase !== 'nit') return { error: 'ara no toca' };
  const j = p.jugs[rol];
  if (!j) return { error: 'aquest càrrec no existeix' };
  if (!j.viu) return { error: 'ets mort' };
  return null;
}

/** Mirar un ferit: en veus l'estat de debò (i si és infectat). Només tu. */
function mira(p, rol, id, { x, z } = {}, quan = Date.now()) {
  const e = comprova(p, rol, quan);
  if (e) return e;
  const f = ferit(p, id);
  if (!f) return { error: 'aquest ferit no existeix' };
  if (!alLlit(p, ara(p, quan)).includes(f)) return { error: 'aquest llit és buit' };
  if (!aprop(f, x, z)) return { error: 'ets massa lluny' };
  if (!f.mirat_per.includes(rol)) f.mirat_per.push(rol);
  return { ok: true, real: f.real, fitxa: f.fitxa, infectat: f.infectat, nom: f.nom, sala: f.sala_nom };
}

/** Durada de curar per a un càrrec (segons). */
const duradaCurar = (rol, p) => (rol === 'infermeria' ? DURADA.curar / 2 : DURADA.curar) / (p?.sit?.cura || 1);

/** Curar: se'n va a casa. */
function cura(p, rol, id, { x, z } = {}, quan = Date.now()) {
  const e = comprova(p, rol, quan);
  if (e) return e;
  const f = ferit(p, id);
  if (!f) return { error: 'aquest ferit no existeix' };
  if (!alLlit(p, ara(p, quan)).includes(f)) return { error: 'aquest llit és buit' };
  if (!aprop(f, x, z)) return { error: 'ets massa lluny' };
  f.curat_per = rol;
  p.curats++;
  p.jugs[rol].nitStats.curats++;
  return { ok: true, era: f.real, infectat: f.infectat, nom: f.nom, sala: f.sala_nom };
}

/** Agafar una pistola del terra. */
function agafaPistola(p, rol, id, { x, z } = {}, quan = Date.now()) {
  const e = comprova(p, rol, quan);
  if (e) return e;
  const g = p.pistoles.find((q) => q.id === id);
  if (!g) return { error: 'aquesta pistola no hi és' };
  const pos = x != null ? { x, z } : p.pos[rol];
  if (pos && Math.hypot(g.x - pos.x, g.z - pos.z) > ABAST_PISTOLA) return { error: 'ets massa lluny' };
  const j = p.jugs[rol];
  const extra = rol === 'logistica' ? CFG.extraLogistica : 0;
  // Bales infinites: la pistola sempre en té (no se sumen ni es limiten).
  j.pistola = { municio: CFG.pistola.infinita ? CFG.pistola.municio : Math.min(24, (j.pistola?.municio || 0) + g.municio + extra) };
  p.pistoles = p.pistoles.filter((q) => q !== g);
  return { ok: true, municio: j.pistola.municio };
}

/** Disparar en una direcció (dx, dz). */
function dispara(p, rol, { dx, dz } = {}, { x, z } = {}, quan = Date.now()) {
  const e = comprova(p, rol, quan);
  if (e) return e;
  const j = p.jugs[rol];
  if (!j.pistola) return { error: 'no tens cap pistola' };
  if (j.pistola.municio <= 0 && !CFG.pistola.infinita) return { error: 'sense munició' };
  const n = Math.hypot(dx, dz);
  if (!(n > 1e-6)) return { error: 'direcció no vàlida' };
  require('./planta').fixa(obertes(p));
  const t = tf(p, quan);
  if (t - j.ultimTret < CFG.pistola.cadencia - 1e-6) return { error: 'massa de pressa' };
  const pos = x != null ? { x, z } : p.pos[rol];
  if (!pos) return { error: 'no sé on ets' };
  j.ultimTret = t;
  if (!CFG.pistola.infinita) j.pistola.municio--;
  const r = require('./zombis').tret(p, rol, pos, dx / n, dz / n, rol === 'direccio' ? CFG.danyDireccio : 1, t);
  p.trets.push({ rol, x: pos.x, z: pos.z, dx: dx / n, dz: dz / n, t: Math.round(t * 10) / 10, impacte: !!r.zombi });
  if (p.trets.length > 12) p.trets.shift();
  return { ok: true, impacte: !!r.zombi, zombi: r.zombi || null, mort: !!r.mort, municio: j.pistola.municio };
}

/** Habilitat activa del càrrec. */
function habilitat(p, rol, quan = Date.now()) {
  const e = comprova(p, rol, quan);
  if (e) return e;
  const j = p.jugs[rol];
  const t = tf(p, quan);
  const h = HABILITATS[rol];
  if (!h.activa) return { error: 'la teva habilitat és passiva' };
  const pos = p.pos[rol];
  if (!pos) return { error: 'no sé on ets' };
  if (rol === 'comunicacio') {
    if (t - j.habilitatT < CFG.cdDistraccio) return { error: 'encara no està a punt' };
    let n = 0;
    for (const z of p.zombis) {
      if (z.estat === 'mort') continue;
      if (Math.hypot(z.x - pos.x, z.z - pos.z) <= CFG.radiDistraccio) {
        z.atordit = Math.max(z.atordit || 0, z.boss ? CFG.atordiment * 0.5 : CFG.atordiment);
        n++;
      }
    }
    j.habilitatT = t;
    return { ok: true, atordits: n };
  }
  if (rol === 'infermeria') {
    if (j.habilitatNit === p.nit) return { error: 'ja ho has fet aquesta nit' };
    const mort = ROLS.map((r) => p.jugs[r]).find(
      (o) => !o.viu && o.cos && Math.hypot(o.cos.x - pos.x, o.cos.z - pos.z) <= ABAST,
    );
    if (!mort) return { error: 'no hi ha cap company mort a prop' };
    mort.viu = true;
    mort.vida = Math.round(mort.vidaMax / 2);
    mort.morT = null;
    mort.reneixT = null;
    mort.nitStats.mort_per = null;
    mort.spawn = { x: mort.cos.x, z: mort.cos.z };
    mort.spawnId++;
    mort.nitStats.reapariciones++;
    p.pos[mort.rol] = { x: mort.cos.x, z: mort.cos.z, quan };
    mort.cos = null;
    j.habilitatNit = p.nit;
    j.habilitatT = t;
    return { ok: true, reanimat: mort.rol };
  }
  return { error: 'sense habilitat activa' };
}

/** On ets. El client ho va dient (i els bots a cada pas). */
function onSoc(p, rol, x, z, sala, quan = Date.now()) {
  if (!ROLS.includes(rol)) return;
  const j = p.jugs[rol];
  if (j && !j.viu) return;
  p.pos[rol] = { x, z, sala, quan };
}

/* =============================================================== vista */

function vista(p, rol, quan = Date.now()) {
  actualitza(p, quan);
  const t = tf(p, quan);
  const jug = p.jugs[rol];
  const enNit = p.fase === 'nit';
  const inc = INCIDENTS[Math.min(p.nit, NITS) - 1];
  const jo = jug
    ? {
      viu: jug.viu,
      reneixEn: !jug.viu && jug.reneixT != null && enNit ? Math.max(0, Math.ceil(jug.reneixT - t)) : null,
      pistola: jug.pistola ? { municio: jug.pistola.municio } : null,
      // Vida interna del servidor: el client NO la mostra (només pinta sang amb danyRebut).
      vida: Math.max(0, Math.round(jug.vida)),
      danyRebut: jug.danyRebut ? { ...jug.danyRebut } : { seq: 0, intensitat: 0, dx: 0, dz: 0, angle: null, tipus: null, t: 0 },
      vidaMax: jug.vidaMax,
      habilitat: {
        nom: HABILITATS[rol].nom,
        text: HABILITATS[rol].text,
        activa: HABILITATS[rol].activa,
        llesta: !HABILITATS[rol].activa
          ? false
          : rol === 'infermeria'
            ? jug.habilitatNit !== p.nit
            : t - jug.habilitatT >= CFG.cdDistraccio,
      },
      spawn: { ...jug.spawn },
      spawnId: jug.spawnId,
    }
    : { viu: true, reneixEn: null, pistola: null, vida: 100, vidaMax: 100 };
  const sv = require('./situacions-nit').vista(p, rol, t);
  Object.assign(jo, sv.jo);
  return {
    ...require('./infeccio').vista(p), // infeccio, infeccioEv, infeccioPortes (docs/contracte-zombis.md)
    situacio: sv.situacio, // la situació actual (o null); docs/contracte-zombis.md
    situacions: sv.situacions,
    sit: sv.sit,
    fase: p.fase,
    estat: p.fase, // alias per a codi vell
    nit: p.nit,
    totalNits: p.nits,
    ronda: p.nit,
    rondes: p.nits,
    incident: require('./ia-nit').incidentDe(p), // {titol,text,origen:'ia'|'local'}
    objectiuPrivat: jug ? require('./objectius').privat(p, rol) : null, // només el del teu càrrec
    // Apertura progressiva: sales obertes aquesta nit (la cinemàtica ja mostra les de la nit que ve) i les que s'acaben d'obrir.
    salesObertes: [...obertesNit(p.nit)],
    salesNoves: salesNoves(p.nit),
    segons: p.segons_nit,
    // Durada d'aquesta nit i de les quatre (el client pot mostrar el temps sense indicadors a pantalla).
    tempsNit: p.segons_nit,
    duradesNits: [...p.durades],
    restants: enNit ? Math.max(0, Math.ceil(p.segons_nit - t)) : p.fase === 'cinematica' || p.fase === 'resultats'
      ? Math.max(0, Math.ceil((p.fase === 'cinematica' ? SEGONS_CINE : SEGONS_AUTO) - (quan - p.faseDesde) / 1000))
      : 0,
    // cinemàtica/resultats: segons que queden per l'auto-«segueix»
    autoSegueixEn: p.fase === 'cinematica' || p.fase === 'resultats'
      ? Math.max(0, Math.ceil((p.fase === 'cinematica' ? SEGONS_CINE : SEGONS_AUTO) - (quan - p.faseDesde) / 1000))
      : null,
    morts: p.morts,
    curats: p.curats,
    fora: [],
    ferits: enNit
      ? alLlit(p, t).map((f) => {
        const mirat = f.mirat_per.includes(rol);
        return {
          id: f.id, nom: f.nom, sala: f.sala_nom, x: f.x, z: f.z,
          fitxa: f.fitxa,
          salut: Math.max(0, Math.round(f.salut ?? CFG.pacient.salut)),
          atacat: f.atacatT != null && t - f.atacatT < 3,
          real: mirat ? f.real : null,
          infectat: mirat ? f.infectat : null,
          mirat,
        };
      })
      : [],
    zombis: enNit
      ? p.zombis.map((z) => ({
        id: z.id, x: round1(z.x), z: round1(z.z), vida: z.vida, vidaMax: z.vidaMax,
        estat: z.estat, boss: z.boss, tipus: z.tipus, ferit: z.estat === 'ataca' ? z.tFerit || null : null, rot: round1(z.rot || 0),
      }))
      : [],
    pistoles: enNit ? p.pistoles.map((g) => ({ id: g.id, x: g.x, z: g.z, municio: g.municio })) : [],
    trets: enNit ? p.trets.slice(-6) : [],
    jo,
    incidents: INCIDENTS.map((i) => ({ ...i })),
    resultats: p.resultats.map((r) => ({ ...r, jugadors: r.jugadors.map((j) => ({ ...j })) })),
    final: p.final_ ? { ...p.final_, jugadors: p.final_.jugadors.map((j) => ({ ...j })) } : null,
  };
}

const round1 = (v) => Math.round(v * 10) / 10;

module.exports = {
  ROLS, SALES, DURADA, ABAST, ABAST_PISTOLA, NITS, CFG, INCIDENTS, HABILITATS, INICI, ENTRADA,
  SEGONS_AUTO,
  SEGONS_CINE,
  obertes, obertesNit, salesNoves, totesOberts, iniciDe, SALA_CASA, creaPartida, comencaPartida, comencaNit, actualitza, ara, tf, alLlit, segueix,
  mira, cura, agafaPistola, dispara, habilitat, onSoc, vista, fesMal, feriFerit, duradaCurar,
};
