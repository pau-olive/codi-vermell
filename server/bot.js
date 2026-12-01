/**
 * IA dels companys — sense model de llenguatge.
 * =============================================
 *
 * Els rols que no cobreix cap persona els juga aquesta IA. No hi ha cap
 * crida a cap servei: tot passa aquí dins, en mil·lisegons, igual el dia de
 * la defensa que sense xarxa.
 *
 * No és una taula de respostes. És un agent clàssic de videojoc amb les
 * quatre peces de sempre:
 *
 *   1. CREENCES  — què sap i què es pensa. Cada bot coneix de cert els seus
 *      tres fets privats i NO coneix els dels altres fins que algú els posa
 *      sobre la taula. A més es fa una idea de com de cooperatius són els
 *      companys mirant com han votat abans.
 *
 *   2. UTILITAT  — què vol. Barreja la puntuació de l'equip amb el seu
 *      objectiu privat. La barreja la fixa la dificultat: un company fàcil
 *      pesa l'equip, un difícil es pesa a ell.
 *
 *   3. CERCA     — com tria. Aquí hi ha la gràcia: `motor.resolFase()` és una
 *      funció pura, així que el bot pot JUGAR la fase al cap abans de
 *      decidir-la de debò. Prova les seves opcions, i per a cada una fa la
 *      mitjana del que passaria segons com votin els altres (expectimax).
 *      Els bots difícils miren una fase més enllà.
 *
 *   4. MODEL DELS ALTRES — amb qui juga. Cada rol té un indicador que
 *      defensa; d'això en surt una distribució de vots, no una certesa.
 *
 * I una cinquena peça que no és IA de decisió sinó de presència: la frase
 * que diu al xat es GENERA a partir de la decisió que ha pres i del que sap,
 * amb una gramàtica. Per això encaixa sempre amb el que acaba de fer.
 */

const motor = require('./motor');
const { ROLS, ORDRE_ROLS, FASES, DIFICULTATS } = require('./escenari');

/** L'indicador que cada rol defensa per ofici. */
const INCLINACIO = {
  direccio: 'critics',
  infermeria: 'equip',
  logistica: 'estoc',
  comunicacio: 'reputacio',
};

/** Com s'anomena cada indicador quan un company en parla en veu alta. */
const EN_VEU_ALTA = {
  critics: 'la gent que espera',
  morts: 'les vides',
  equip: 'l’equip',
  estoc: 'el material',
  reputacio: 'la imatge del centre',
  confianca: 'que ens refiem els uns dels altres',
};

/** Fins a quantes fases endavant mira cada nivell. */
const PROFUNDITAT = { facil: 1, normal: 1, dificil: 2 };

// ---------------------------------------------------------------------------
// 1. CREENCES
// ---------------------------------------------------------------------------

/**
 * Crea el cap d'un company. Es guarda a la partida i dura tota la nit: el
 * que aprèn a la fase 2 encara ho sap a la fase 5.
 */
function creaCervell(rol, dificultatId) {
  const dif = DIFICULTATS[dificultatId] || DIFICULTATS.normal;
  return {
    rol,
    dificultat: dif.id,
    // Fets propis: els sap de cert. Fets d'altri: només els que algú ha dit.
    sap_dels_altres: {},
    // Quant es refia de cada company (0..1). Puja quan algú vota per l'equip
    // o comparteix una dada; baixa quan calla mentre tot s'enfonsa.
    confia_en: Object.fromEntries(ORDRE_ROLS.filter((r) => r !== rol).map((r) => [r, 0.5])),
    // Fets que ja ha dit, per no repetir-se mai.
    ja_dits: [],
    ultima_queixa: null,
  };
}

/**
 * Actualitza les creences amb el que ha passat de debò a la fase anterior.
 * És l'únic lloc on el bot aprèn.
 */
function observa(cervell, resolucio, fase) {
  if (!resolucio || !fase) return;

  // Qui ha compartit una dada, puja. Qui ha callat amb la nit tensa, baixa.
  for (const [rol, fets] of Object.entries(resolucio.comparticions || {})) {
    if (rol === cervell.rol) continue;
    if (fets && fets.length) {
      cervell.confia_en[rol] = Math.min(1, (cervell.confia_en[rol] ?? 0.5) + 0.2);
      cervell.sap_dels_altres[rol] = [...new Set([...(cervell.sap_dels_altres[rol] || []), ...fets])];
    } else {
      cervell.confia_en[rol] = Math.max(0, (cervell.confia_en[rol] ?? 0.5) - 0.07);
    }
  }

  // Qui ha votat l'opció que més ajudava el conjunt, puja.
  const millorPerEquip = fase.collectiva.opcions
    .slice()
    .sort((a, b) => valorDeltes(b.efectes) - valorDeltes(a.efectes))[0];
  for (const [rol, vot] of Object.entries(resolucio.vots || resolucio.recompte_vots || {})) {
    if (rol === cervell.rol) continue;
    if (vot === millorPerEquip?.id) {
      cervell.confia_en[rol] = Math.min(1, (cervell.confia_en[rol] ?? 0.5) + 0.1);
    }
  }
}

/** Com de bo és un paquet d'efectes per al conjunt, a l'engròs. */
function valorDeltes(efectes) {
  let v = 0;
  for (const [k, n] of Object.entries(efectes || {})) {
    v += motor.esMillora(k, n) ? Math.abs(n) : -Math.abs(n);
  }
  return v;
}

// ---------------------------------------------------------------------------
// 2. UTILITAT
// ---------------------------------------------------------------------------

/**
 * Què val una nit per a aquest company.
 *
 * `equip` és la puntuació compartida que surt al final de la partida.
 * `propi` és com li va el seu objectiu secret. La dificultat decideix quant
 * pesa cada cosa: és literalment com d'egoista és el company que et toca.
 */
function utilitat(cervell, estat, memoria, objectiusAcumulat) {
  const dif = DIFICULTATS[cervell.dificultat] || DIFICULTATS.normal;
  const equip = motor.puntuacioCompartida(estat).total;

  const privats = motor.avaluaObjectiusPrivats(estat, memoria, objectiusAcumulat || {});
  const meu = privats[cervell.rol] || {};
  const propi = motor.acota((meu.assolit ? 70 : 20) + motor.acota(meu.marge || 0, -25, 25), 0, 100);

  // Por dura: una nit amb morts o amb l'equip trencat no la vol ningú, ni el
  // més egoista. Sense això els bots difícils jugaven a cremar l'hospital.
  let por = 0;
  if (estat.morts > 2) por += (estat.morts - 2) * 9;
  if (estat.equip < 25) por += (25 - estat.equip) * 1.2;
  if (estat.critics > 14) por += (estat.critics - 14) * 1.5;

  return (1 - dif.egoisme) * equip + dif.egoisme * propi - por;
}

// ---------------------------------------------------------------------------
// 3. MODEL DELS ALTRES
// ---------------------------------------------------------------------------

/**
 * Com creu el bot que votarà un company: distribució, no certesa.
 *
 * Barreja dues coses — l'interès del seu ofici (l'indicador que defensa) i
 * com de cooperatiu l'ha vist. Amb un company de qui es refia, el bot li
 * suposa més vot d'equip.
 */
function prediuVot(cervell, altre, fase) {
  const clau = INCLINACIO[altre];
  const confia = cervell.confia_en[altre] ?? 0.5;
  const punts = fase.collectiva.opcions.map((o) => {
    const propi = o.efectes?.[clau] ?? 0;
    const interes = motor.esMillora(clau, propi) ? Math.abs(propi) : -Math.abs(propi);
    return { id: o.id, p: Math.exp(((1 - confia) * interes + confia * valorDeltes(o.efectes)) / 4) };
  });
  const suma = punts.reduce((a, b) => a + b.p, 0) || 1;
  return punts.map((x) => ({ id: x.id, p: x.p / suma }));
}

/** L'acció que el bot suposa que triarà un altre: la que més li convé a ell. */
function prediuAccio(altre, fase) {
  const acc = fase.accions[altre] || [];
  return acc.slice().sort((a, b) => (b.objectiu_privat || 0) - (a.objectiu_privat || 0))[0]?.id;
}

// ---------------------------------------------------------------------------
// 4. CERCA
// ---------------------------------------------------------------------------

/**
 * Juga la fase al cap: munta unes eleccions completes i crida el motor de
 * veritat. Res de models aproximats — el bot i el jugador fan servir
 * exactament les mateixes regles.
 */
function simula(fase, estat, memoria, vots, accions, comparticions) {
  try {
    return motor.resolFase(estat, fase, { vots, accions, comparticions }, memoria);
  } catch {
    return null;
  }
}

/**
 * Valor esperat d'una jugada pròpia, fent la mitjana sobre com poden votar
 * els altres. Amb 3 companys i 3 opcions són 27 mons; cap problema.
 */
function valorEsperat(cervell, fase, estat, memoria, objectius, jugada, profunditat) {
  const altres = ORDRE_ROLS.filter((r) => r !== cervell.rol);
  const distribucions = altres.map((r) => ({ rol: r, opcions: prediuVot(cervell, r, fase) }));

  const accionsBase = {};
  for (const r of altres) accionsBase[r] = prediuAccio(r, fase);
  accionsBase[cervell.rol] = jugada.accio;

  const comparticions = { [cervell.rol]: jugada.comparteix };

  let total = 0;
  let pes = 0;
  const recorre = (i, vots, p) => {
    if (p < 0.02) return; // mons que pràcticament no passaran: no els val la pena
    if (i === distribucions.length) {
      const res = simula(fase, estat, memoria, { ...vots, [cervell.rol]: jugada.vot }, accionsBase, comparticions);
      if (!res) return;
      let u = utilitat(cervell, res.estat, res.memoria, sumaObjectius(objectius, res.objectiusDelta));
      // Una fase més enllà: els bots difícils veuen venir el que els altres
      // encara no veuen.
      if (profunditat > 1) {
        const seg = FASES[fase.num]; // fase.num és 1-based, així que això és la següent
        if (seg) {
          const millor = millorJugadaSimple(cervell, seg, res.estat, res.memoria, objectius);
          if (millor) u = 0.6 * u + 0.4 * millor.valor;
        }
      }
      total += u * p;
      pes += p;
      return;
    }
    for (const op of distribucions[i].opcions) {
      recorre(i + 1, { ...vots, [distribucions[i].rol]: op.id }, p * op.p);
    }
  };
  recorre(0, {}, 1);
  return pes > 0 ? total / pes : -Infinity;
}

/** Suma els marges d'objectiu privat que ha donat una fase. */
function sumaObjectius(acumulat, delta) {
  const out = { ...(acumulat || {}) };
  for (const [r, v] of Object.entries(delta || {})) out[r] = (out[r] || 0) + v;
  return out;
}

/** Cerca barata, sense expectimax, per a l'ullada a la fase següent. */
function millorJugadaSimple(cervell, fase, estat, memoria, objectius) {
  const accions = fase.accions[cervell.rol] || [];
  let millor = null;
  for (const o of fase.collectiva.opcions) {
    for (const a of accions) {
      const vots = Object.fromEntries(ORDRE_ROLS.map((r) => [r, r === cervell.rol ? o.id : prediuVot(cervell, r, fase)[0].id]));
      const acc = Object.fromEntries(ORDRE_ROLS.map((r) => [r, r === cervell.rol ? a.id : prediuAccio(r, fase)]));
      const res = simula(fase, estat, memoria, vots, acc, {});
      if (!res) continue;
      const valor = utilitat(cervell, res.estat, res.memoria, sumaObjectius(objectius, res.objectiusDelta));
      if (!millor || valor > millor.valor) millor = { valor, vot: o.id, accio: a.id };
    }
  }
  return millor;
}

/**
 * Val la pena posar una dada meva sobre la taula?
 *
 * Es mesura, no s'endevina: el bot simula la mateixa fase amb la dada
 * compartida i sense, i es queda la diferència. Compartir puja la confiança
 * (i la confiança multiplica el que surt bé), però ensenya les cartes. Si la
 * diferència supera el seu llindar de generositat, parla.
 */
function decideixCompartir(cervell, fase, estat, memoria, objectius, jugada) {
  const dif = DIFICULTATS[cervell.dificultat] || DIFICULTATS.normal;
  const meus = ROLS[cervell.rol].fets_privats.map((_, i) => i).filter((i) => !cervell.ja_dits.includes(i));
  if (!meus.length) return { comparteix: [], guany: 0 };

  // Es valora a DUES fases. Compartir no et paga res ara: puja la confiança,
  // i la confiança multiplica el que surt bé a la fase SEGÜENT (ho diu el
  // motor). Mesurat a una sola fase, el guany sortia 0,0 i cap company
  // compartia mai — que és just el contrari del joc que volem.
  const sense = valorEsperat(cervell, fase, estat, memoria, objectius, { ...jugada, comparteix: [] }, 2);
  let millor = { comparteix: [], guany: 0 };
  for (const i of meus) {
    const amb = valorEsperat(cervell, fase, estat, memoria, objectius, { ...jugada, comparteix: [i] }, 2);
    const guany = amb - sense;
    if (guany > millor.guany) millor = { comparteix: [i], guany };
  }
  // El llindar és la generositat: el fàcil comparteix gairebé a la primera,
  // el difícil només si li surt molt a compte.
  const llindar = (1 - dif.comparteix) * 6;
  return millor.guany >= llindar ? millor : { comparteix: [], guany: millor.guany };
}

// ---------------------------------------------------------------------------
// 5. LA FRASE
// ---------------------------------------------------------------------------

/**
 * Genera el que diu en veu alta a partir del que ha decidit. No hi ha
 * respostes guardades: la frase es construeix amb la dada que comparteix (si
 * en comparteix), el que defensa el seu vot i a qui es dirigeix.
 */
function frase(cervell, fase, estat, jugada, opcioVotada) {
  const dif = DIFICULTATS[cervell.dificultat] || DIFICULTATS.normal;
  const jo = ROLS[cervell.rol];

  // Si posa una dada sobre la taula, la dada ÉS la frase: és el moment útil.
  if (jugada.comparteix.length) {
    const fet = jo.fets_privats[jugada.comparteix[0]];
    const obertures = ['Us ho haig de dir:', 'Escolteu:', 'Abans de decidir:', 'Atenció:'];
    return `${obertures[fase.num % obertures.length]} ${minuscula(fet)}`;
  }

  // Si no la posa però avisa, assenyala on té el problema sense dir-lo.
  if (dif.avisa) {
    const clau = INCLINACIO[cervell.rol];
    const malament = (estat[clau] ?? 50) < 45 || estat.morts > 1;
    // Si l'opció toca el seu terreny, en parla; si no, parla del que més mou.
    const tocaElSeu = Object.prototype.hasOwnProperty.call(opcioVotada?.efectes || {}, clau);
    const motiu = EN_VEU_ALTA[tocaElSeu ? clau : principalDe(opcioVotada)];
    if (malament) return `Voto «${curt(opcioVotada.etiqueta)}». I sé una cosa que no quadra.`;
    return `Voto «${curt(opcioVotada.etiqueta)}»: em preocupa ${motiu}.`;
  }

  // I si s'ho guarda, parla del vot i prou.
  return `Voto «${curt(opcioVotada.etiqueta)}». Res més a dir.`;
}

/** L'indicador que més mou una opció: el que la frase ha d'anomenar. */
function principalDe(opcio) {
  const e = Object.entries(opcio?.efectes || {});
  if (!e.length) return 'confianca';
  return e.slice().sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0][0];
}

function minuscula(t) {
  return String(t).charAt(0).toLowerCase() + String(t).slice(1);
}

/**
 * Les etiquetes del guió són llargues; al xat han de cabre d'un cop d'ull.
 *
 * Eren de 42 i les frases senceres sortien de 120 caràcters: il·legibles de
 * passada, que és com es llegeix un xat mentre camines.
 */
function curt(t) {
  const s = String(t || '');
  return s.length <= 26 ? s : s.slice(0, 24).replace(/[\s,;:]+$/, '') + '…';
}

// ---------------------------------------------------------------------------
// Entrada pública
// ---------------------------------------------------------------------------

/**
 * Decideix la jugada d'un company. Torna exactament la mateixa forma que
 * demana el motor, així que un bot i una persona són intercanviables.
 */
function juga({ rol, fase, estat, memoria, objectius_acumulat, cervell }) {
  const cap = cervell || creaCervell(rol, 'normal');
  const dif = DIFICULTATS[cap.dificultat] || DIFICULTATS.normal;
  const profunditat = PROFUNDITAT[cap.dificultat] || 1;

  const accions = fase.accions[rol] || [];
  const mem = memoria || { compres: 0, revelacions: [], accions: [], flags: {} };

  // Cerca: cada vot x cada acció, valorat jugant la fase al cap.
  let millor = null;
  for (const o of fase.collectiva.opcions) {
    for (const a of accions) {
      const jugada = { vot: o.id, accio: a.id, comparteix: [] };
      const valor = valorEsperat(cap, fase, estat, mem, objectius_acumulat, jugada, profunditat);
      if (!millor || valor > millor.valor) millor = { ...jugada, valor, opcio: o };
    }
  }
  if (!millor) {
    const o = fase.collectiva.opcions[0];
    millor = { vot: o.id, accio: accions[0]?.id, comparteix: [], valor: 0, opcio: o };
  }

  // Un cop sap què farà, decideix si en parla.
  const c = decideixCompartir(cap, fase, estat, mem, objectius_acumulat, millor);
  millor.comparteix = c.comparteix;
  if (c.comparteix.length) cap.ja_dits.push(...c.comparteix);

  return {
    vot: millor.vot,
    accio: millor.accio,
    comparteix: millor.comparteix,
    frase_publica: frase(cap, fase, estat, millor, millor.opcio),
    // Traça, per poder ensenyar per què ha jugat així (i per als tests).
    _perque: {
      nivell: dif.nom,
      valor_esperat: Math.round(millor.valor * 10) / 10,
      profunditat,
      guany_de_compartir: Math.round(c.guany * 10) / 10,
      es_refia: cap.confia_en,
    },
  };
}

module.exports = { creaCervell, observa, juga, utilitat, prediuVot, INCLINACIO };
