/**
 * CODI VERMELL — Gestió de partides (sales, torns i cicle de vida).
 *
 * Màquina d'estats d'una partida:
 *
 *   vestidor ──▶ briefing ──▶ decisio ──▶ resolucio ──▶ (fase+1) briefing
 *                                             └──────▶ final
 *
 * Les partides viuen en memòria i es desen a `dades/partides/<codi>.json` a
 * cada transició. Si el servidor es reinicia a mitja demostració, la partida
 * es recupera: és un requisit pràctic del dia de la defensa, no un luxe.
 */

const fs = require('fs');
const path = require('path');
const motor = require('./motor');
const agents = require('./agents');
const bot = require('./bot');
const {
  FASES,
  ROLS,
  ORDRE_ROLS,
  ESTAT_INICIAL,
  DIFICULTATS,
  HABILITATS,
  COST_DE_CALLAR,
} = require('./escenari');

const DIR_DADES = path.join(__dirname, '..', 'dades', 'partides');
fs.mkdirSync(DIR_DADES, { recursive: true });

const partides = new Map();

const SEGONS_PER_FASE = Number(process.env.CV_SEGONS_FASE || 150);

function codiNou() {
  const lletres = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c = '';
  for (let i = 0; i < 4; i++) c += lletres[Math.floor(Math.random() * lletres.length)];
  return partides.has(c) ? codiNou() : c;
}

function desa(p) {
  try {
    fs.writeFileSync(path.join(DIR_DADES, `${p.codi}.json`), JSON.stringify(p, null, 1));
  } catch (e) {
    console.error('[partides] no s’ha pogut desar', p.codi, e.message);
  }
}

function carrega(codi) {
  if (partides.has(codi)) return partides.get(codi);
  const f = path.join(DIR_DADES, `${codi}.json`);
  if (!fs.existsSync(f)) return null;
  try {
    const p = JSON.parse(fs.readFileSync(f, 'utf8'));
    partides.set(codi, p);
    return p;
  } catch {
    return null;
  }
}

function crea(opcions = {}) {
  const codi = opcions.codi || codiNou();
  const dif = DIFICULTATS[opcions.dificultat] || DIFICULTATS.normal;
  const p = {
    codi,
    creada: new Date().toISOString(),
    estat_sala: 'vestidor',
    fase_index: 0,
    estat: motor.clona(ESTAT_INICIAL),
    memoria: { compres: 0, revelacions: [], accions: [], flags: {} },
    objectius_acumulat: {},
    jugadors: {}, // rol -> { nom, fitxa, vist }
    cobert_per_ia: {}, // rol -> true
    cervells: {}, // rol -> el cap del company que porta la IA, dura tota la nit
    habilitats_usades: {}, // rol -> { fase, quan }; una habilitat per nit
    fase: null, // contingut de la fase en curs
    eleccions: { vots: {}, accions: {}, comparticions: {}, llestos: {} },
    consultes: {}, // rol -> [{pregunta, resposta, to, dada}]
    xat: [], // { rol, text, quan } — el que es diuen entre ells
    historial: [],
    resolucio: null,
    final: null,
    dificultat: dif.id,
    // Qui mana sobre el temps de fase, per ordre: el que demana qui crea la
    // sala, després `CV_SEGONS_FASE` si algú l'ha posada expressament (la fa
    // servir la gravació del vídeo, que necessita fases llargues), i només
    // llavors el valor de la dificultat.
    //
    // Abans la dificultat guanyava sempre, i això es menjava en silenci la
    // variable d'entorn: la gravació demanava fases de 900 s, en rebia 150, i
    // la partida es resolia sola a mitja gravació.
    segons_per_fase:
      Number(opcions.segons_per_fase) ||
      (process.env.CV_SEGONS_FASE ? Number(process.env.CV_SEGONS_FASE) : 0) ||
      dif.segons_fase ||
      SEGONS_PER_FASE,
    acaba_el: null,
    traca_ia: [],
    versio_prompts: 'v1',
  };
  partides.set(codi, p);
  desa(p);
  return p;
}

function uneix(p, rol, nom) {
  if (!ROLS[rol]) return { error: 'rol desconegut' };
  if (p.jugadors[rol] && p.jugadors[rol].fitxa !== nom) {
    return { error: 'aquest rol ja està agafat' };
  }
  p.jugadors[rol] = { nom: nom || ROLS[rol].persona, fitxa: nom, des_de: Date.now() };
  delete p.cobert_per_ia[rol];
  desa(p);
  return { ok: true };
}

function surt(p, rol) {
  delete p.jugadors[rol];
  desa(p);
  return { ok: true };
}

/** Els rols sense persona els cobreix l'agent suplent. */
function assignaCoberts(p) {
  for (const rol of ORDRE_ROLS) {
    if (!p.jugadors[rol]) p.cobert_per_ia[rol] = true;
    else delete p.cobert_per_ia[rol];
  }
}

/* ------------------------------------------------------------------ */
/* Transicions                                                        */
/* ------------------------------------------------------------------ */

async function comenca(p) {
  const humans = Object.keys(p.jugadors).length;
  if (humans === 0) {
    // Permès: partida de demostració amb els quatre rols cobertos per IA.
    p.mode_demostracio = true;
  }
  assignaCoberts(p);
  p.estat_sala = 'briefing';
  p.fase_index = 0;
  desa(p);
  await obreFase(p);
  return p;
}

async function obreFase(p) {
  const fase = FASES[p.fase_index];
  p.eleccions = { vots: {}, accions: {}, comparticions: {}, llestos: {}, frases: {} };
  p.resolucio = null;
  p.estat.hora = fase.hora;

  const r = await agents.director(p);
  p.fase = {
    id: fase.id,
    num: fase.num,
    hora: fase.hora,
    codi: fase.codi,
    titol: fase.titol,
    titular: r.dades.titular,
    briefing: r.dades.briefing_public,
    indicador_destacat: r.dades.indicador_destacat,
    dossiers: r.dades.dossiers,
    pregunta: fase.collectiva.pregunta,
    opcions: fase.collectiva.opcions.map((o) => ({
      id: o.id,
      // `curt` és el que es llegeix jugant; `etiqueta` és la versió llarga,
      // que es queda per a la pantalla de resolució i el debrief.
      curt: o.curt || o.etiqueta,
      etiqueta: o.etiqueta,
      detall: o.detall,
      risc: o.risc,
    })),
    accions: Object.fromEntries(
      ORDRE_ROLS.map((rol) => [
        rol,
        (fase.accions[rol] || []).map((a) => ({
          id: a.id,
          curt: a.curt || a.etiqueta,
          etiqueta: a.etiqueta,
          nota: a.nota || null,
        })),
      ]),
    ),
    origen_ia: r.origen,
    meta_ia: r.meta,
  };
  p.traca_ia.push({ fase: fase.id, agent: 'director', origen: r.origen, ...r.meta });
  p.estat_sala = 'decisio';
  p.acaba_el = Date.now() + p.segons_per_fase * 1000;
  desa(p);

  // Els rols coberts juguen de seguida: cada un amb el seu cap, que recorda
  // tota la nit. No surten a internet —la decisió la calculen aquí— així que
  // van en sèrie i igualment triguen mil·lisegons.
  const coberts = Object.keys(p.cobert_per_ia);
  for (const rol of coberts) {
    try {
      if (!p.cervells[rol]) p.cervells[rol] = bot.creaCervell(rol, p.dificultat);
      // El company aprèn del que va passar a la fase anterior abans de jugar.
      if (p.historial.length) {
        const ultima = p.historial[p.historial.length - 1];
        bot.observa(p.cervells[rol], ultima, FASES[p.fase_index - 1]);
      }
      const d = bot.juga({
        rol,
        fase,
        estat: p.estat,
        memoria: p.memoria,
        objectius_acumulat: p.objectius_acumulat,
        cervell: p.cervells[rol],
      });
      p.eleccions.vots[rol] = d.vot;
      p.eleccions.accions[rol] = d.accio;
      p.eleccions.comparticions[rol] = d.comparteix || [];
      p.eleccions.frases[rol] = d.frase_publica;
      p.eleccions.llestos[rol] = true;
      // Els companys que porta la màquina PARLEN pel xat. Si no, la sala és
      // un lloc on tres persones callen i no sembla que hi hagi ningú.
      if (d.frase_publica) parla(p, rol, d.frase_publica);
      p.traca_ia.push({ fase: fase.id, agent: `company:${rol}`, origen: 'cerca local', ...d._perque });
    } catch (e) {
      console.error('[company]', rol, e.message);
    }
  }
  if (coberts.length) desa(p);
  return p;
}

/**
 * Fa servir la habilitat del càrrec. Una per nit i prou.
 *
 * S'aplica a l'instant sobre l'estat (no espera la resolució de la fase):
 * el jugador ha de veure que la seva habilitat fa alguna cosa quan la fa
 * servir, si no sembla que no hagi passat res.
 */
function usaHabilitat(p, rol) {
  const h = HABILITATS[rol];
  if (!h) return { error: 'aquest càrrec no té habilitat' };
  if (p.estat_sala !== 'decisio') return { error: 'ara no toca' };
  if (p.habilitats_usades[rol]) return { error: 'ja l’has feta servir aquesta nit' };
  const fase = FASES[p.fase_index];
  if (!h.quan.includes(fase.num)) {
    return { error: `la «${h.nom}» ja no serveix a aquestes hores` };
  }

  p.habilitats_usades[rol] = { fase: fase.num, quan: Date.now() };
  p.estat = motor.aplicaDeltes(p.estat, h.efectes, 1);
  if (h.compra) p.memoria.compres += h.compra;

  const avis = { habilitat: h.id, nom: h.nom, efectes: h.efectes };

  // La declaració controlada té preu: una dada teva es fa pública.
  if (h.revela_un_fet_propi) {
    const meus = ROLS[rol].fets_privats.map((_, i) => i);
    const pendents = meus.filter((i) => !p.memoria.flags[`compartit_${rol}:${i}`]);
    const idx = pendents.length ? pendents[0] : null;
    if (idx != null) {
      p.memoria.flags[`compartit_${rol}:${idx}`] = true;
      p.eleccions.comparticions[rol] = [...new Set([...(p.eleccions.comparticions[rol] || []), idx])];
      avis.fet_revelat = ROLS[rol].fets_privats[idx];
    }
  }

  // La reavaluació li diu si algú s'està guardant una dada que peta ara.
  if (h.revela_que_falta) {
    const perillen = Object.entries(COST_DE_CALLAR).filter(
      ([clau, c]) => c.fase === fase.num && !p.memoria.flags[`compartit_${clau}`],
    );
    avis.falta_informacio = perillen.length;
  }

  parla(p, rol, `${h.verb}: ${h.descripcio}`);
  p.traca_ia.push({ fase: fase.id, agent: `habilitat:${rol}`, origen: 'joc', habilitat: h.id });
  desa(p);
  return { ok: true, ...avis, estat: p.estat };
}

function decideix(p, rol, { vot, accio, comparteix }) {
  if (p.estat_sala !== 'decisio') return { error: 'la fase no accepta decisions ara' };
  if (!ROLS[rol]) return { error: 'rol desconegut' };
  const fase = FASES[p.fase_index];

  if (vot != null) {
    if (!fase.collectiva.opcions.some((o) => o.id === vot)) return { error: 'vot invàlid' };
    p.eleccions.vots[rol] = vot;
  }
  if (accio != null) {
    if (!(fase.accions[rol] || []).some((a) => a.id === accio)) return { error: 'acció invàlida' };
    p.eleccions.accions[rol] = accio;
  }
  if (Array.isArray(comparteix)) {
    const max = ROLS[rol].fets_privats.length;
    p.eleccions.comparticions[rol] = comparteix.filter(
      (i) => Number.isInteger(i) && i >= 0 && i < max,
    );
  }
  desa(p);
  return { ok: true };
}

function llest(p, rol, valor = true) {
  if (p.estat_sala !== 'decisio') return { error: 'la fase no accepta decisions ara' };
  p.eleccions.llestos[rol] = !!valor;
  desa(p);
  return { ok: true, tothom: totsLlestos(p) };
}

function totsLlestos(p) {
  return ORDRE_ROLS.every((rol) => p.eleccions.llestos[rol]);
}

function tempsEsgotat(p) {
  return p.acaba_el != null && Date.now() > p.acaba_el;
}

async function resol(p, motiu = 'manual') {
  if (p.estat_sala === 'resolucio' || p.estat_sala === 'final') return p;
  if (p.estat_sala !== 'decisio') return p;
  p.estat_sala = 'resolucio';
  desa(p);

  const fase = FASES[p.fase_index];
  const estatAbans = motor.clona(p.estat);

  const res = motor.resolFase(estatAbans, fase, p.eleccions, p.memoria);
  p.memoria = res.memoria;
  for (const [rol, v] of Object.entries(res.objectiusDelta)) {
    p.objectius_acumulat[rol] = (p.objectius_acumulat[rol] || 0) + v;
  }

  const r = await agents.arbitre(p, res.traca, estatAbans, res.estat);
  const mod = motor.aplicaModificadorArbitre(res.estat, r.dades.modificador);
  p.estat = mod.estat;

  p.resolucio = {
    fase: fase.id,
    num: fase.num,
    titular: r.dades.titular,
    consequencia: r.dades.consequencia,
    collectiva: {
      opcio: res.votacio.opcio.id,
      etiqueta: res.votacio.opcio.etiqueta,
      recompte: res.votacio.recompte,
      per_empat: res.votacio.per_empat,
      abstencions: res.votacio.abstencions,
    },
    traca: res.traca,
    estat_abans: estatAbans,
    estat_despres: p.estat,
    modificador: { proposat: r.dades.modificador, aplicat: mod.aplicat, retallat: mod.retallat },
    justificacio: r.dades.justificacio || [],
    frases: p.eleccions.frases || {},
    comparticions_visibles: comparticionsVisibles(p),
    // El que ningú no va dir i què va costar. És la lliçó del joc: sense
    // ensenyar-ho, el jugador veu caure un indicador i no sap per què.
    va_costar_callar: res.traca
      .filter((t) => t.tipus === 'cost_de_callar')
      .map((t) => ({ motiu: t.motiu, efectes: t.efectes })),
    origen_ia: r.origen,
    meta_ia: r.meta,
    motiu_resolucio: motiu,
  };

  p.historial.push({
    fase: fase.id,
    num: fase.num,
    hora: fase.hora,
    titular: p.fase?.titular,
    collectiva: res.votacio.opcio.id,
    collectiva_etiqueta: res.votacio.opcio.etiqueta,
    vots: { ...p.eleccions.vots },
    accions: Object.fromEntries(
      ORDRE_ROLS.map((rol) => {
        const id = p.eleccions.accions[rol];
        const a = id ? motor.trobaAccio(fase, rol, id) : null;
        return [rol, a ? a.etiqueta : 'sense decidir'];
      }),
    ),
    comparticions: { ...p.eleccions.comparticions },
    frases: { ...p.eleccions.frases },
    estat_despres: motor.clona(p.estat),
  });

  p.traca_ia.push({ fase: fase.id, agent: 'arbitre', origen: r.origen, ...r.meta });
  p.acaba_el = null;
  desa(p);
  return p;
}

/** Els fets compartits es fan públics a tothom a partir de la resolució. */
function comparticionsVisibles(p) {
  const out = [];
  for (const h of [...p.historial, { comparticions: p.eleccions.comparticions, fase: p.fase?.id }]) {
    for (const [rol, idxs] of Object.entries(h.comparticions || {})) {
      for (const i of idxs || []) {
        const fet = ROLS[rol]?.fets_privats?.[i];
        if (fet) out.push({ rol, carrec: ROLS[rol].nom, fet, fase: h.fase });
      }
    }
  }
  return out;
}

async function seguent(p) {
  if (p.estat_sala !== 'resolucio') return p;
  if (p.fase_index + 1 >= FASES.length) return tanca(p);
  p.fase_index++;
  p.estat_sala = 'briefing';
  desa(p);
  return obreFase(p);
}

async function tanca(p) {
  p.estat_sala = 'final';
  p.estat.hora = '06:00';
  const punts = motor.puntuacioCompartida(p.estat);
  const categoria = motor.categoriaFinal(p.estat, punts);
  const privats = motor.avaluaObjectiusPrivats(p.estat, p.memoria, p.objectius_acumulat);
  const r = await agents.avaluador(p, punts, categoria, privats);

  p.final = {
    punts,
    categoria,
    objectius_privats: privats,
    tensio: motor.tensioFinal(punts, privats),
    debrief: r.dades,
    origen_ia: r.origen,
    meta_ia: r.meta,
    comparticions: comparticionsVisibles(p),
    estat_final: motor.clona(p.estat),
    resum_ia: resumIA(p),
  };
  p.traca_ia.push({ fase: 'final', agent: 'avaluador', origen: r.origen, ...r.meta });
  p.acaba_el = null;
  desa(p);
  return p;
}

function resumIA(p) {
  // Els reintents no són peticions resoltes: es compten a part per no inflar
  // ni el nombre de crides ni el de caigudes al banc local.
  const resolt = p.traca_ia.filter((t) => t.origen !== 'reintent');
  const total = resolt.length;
  const ia = resolt.filter((t) => t.origen === 'ia').length;
  const reintents = p.traca_ia.filter((t) => t.origen === 'reintent').length;
  const reparades = resolt.filter((t) => t.reparat).length;
  const latencies = resolt.filter((t) => t.ms).map((t) => t.ms);
  return {
    crides_agents: total,
    des_de_model: ia,
    des_de_banc_local: total - ia,
    reintents,
    sortides_reparades: reparades,
    latencia_mitjana_ms: latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null,
    proveidors: [...new Set(p.traca_ia.map((t) => t.proveidor).filter(Boolean))],
  };
}

async function reinicia(p, { mantenir_jugadors = true } = {}) {
  const jugadors = mantenir_jugadors ? p.jugadors : {};
  const segons = p.segons_per_fase;
  const codi = p.codi;
  partides.delete(codi);
  const nova = crea({ codi, segons_per_fase: segons });
  nova.jugadors = jugadors;
  desa(nova);
  return nova;
}

/* ------------------------------------------------------------------ */
/* Vista per rol: aquí es fa complir la informació asimètrica         */
/* ------------------------------------------------------------------ */

function vista(p, rol) {
  const esJugador = !!rol && !!ROLS[rol];
  const base = {
    codi: p.codi,
    estat_sala: p.estat_sala,
    fase_index: p.fase_index,
    total_fases: FASES.length,
    estat: p.estat,
    jugadors: Object.fromEntries(
      ORDRE_ROLS.map((r) => [
        r,
        {
          nom: ROLS[r].nom,
          persona: ROLS[r].persona,
          triatge: ROLS[r].triatge,
          lema: ROLS[r].lema,
          objectiu_public: ROLS[r].objectiu_public,
          ocupat: !!p.jugadors[r],
          nom_jugador: p.jugadors[r]?.fitxa || null,
          cobert_per_ia: !!p.cobert_per_ia[r],
          llest: !!p.eleccions.llestos[r],
        },
      ]),
    ),
    segons_restants: p.acaba_el ? Math.max(0, Math.round((p.acaba_el - Date.now()) / 1000)) : null,
    mode_demostracio: !!p.mode_demostracio,
    historial: p.historial.map((h) => ({
      fase: h.fase,
      num: h.num,
      hora: h.hora,
      titular: h.titular,
      collectiva_etiqueta: h.collectiva_etiqueta,
      accions: h.accions,
      frases: h.frases,
    })),
    comparticions: comparticionsVisibles(p),
    xat: (p.xat || []).slice(-40),
    dificultat: p.dificultat || 'normal',
    versio_prompts: p.versio_prompts,
  };

  if (p.fase) {
    base.fase = {
      id: p.fase.id,
      num: p.fase.num,
      hora: p.fase.hora,
      codi: p.fase.codi,
      titol: p.fase.titol,
      titular: p.fase.titular,
      briefing: p.fase.briefing,
      indicador_destacat: p.fase.indicador_destacat,
      pregunta: p.fase.pregunta,
      opcions: p.fase.opcions,
      origen_ia: p.fase.origen_ia,
      // El dossier privat i les accions NOMÉS del rol que demana la vista.
      dossier: esJugador ? p.fase.dossiers?.[rol] || null : null,
      accions: esJugador ? p.fase.accions?.[rol] || [] : [],
    };
    base.la_meva_eleccio = esJugador
      ? {
          vot: p.eleccions.vots[rol] || null,
          accio: p.eleccions.accions[rol] || null,
          comparteix: p.eleccions.comparticions[rol] || [],
          llest: !!p.eleccions.llestos[rol],
        }
      : null;
  }

  if (esJugador) {
    base.jo = {
      rol,
      nom: ROLS[rol].nom,
      persona: ROLS[rol].persona,
      triatge: ROLS[rol].triatge,
      responsabilitat: ROLS[rol].responsabilitat,
      objectiu_public: ROLS[rol].objectiu_public,
      objectiu_privat: ROLS[rol].objectiu_privat.text,
      fets_privats: ROLS[rol].fets_privats,
      suggeriments_pnj: agents.SUGGERIMENTS_PNJ[rol] || [],
      consultes: p.consultes[rol] || [],
    };
  }

  if (p.resolucio) base.resolucio = p.resolucio;

  // La teva habilitat: quina és, on es fa servir i si encara la tens.
  if (rol && HABILITATS[rol]) {
    const h = HABILITATS[rol];
    const faseNum = FASES[p.fase_index]?.num;
    base.habilitat = {
      ...h,
      usada: !!p.habilitats_usades[rol],
      disponible: !p.habilitats_usades[rol] && h.quan.includes(faseNum) && p.estat_sala === 'decisio',
      caduca: h.quan.length < FASES.length ? h.quan[h.quan.length - 1] : null,
    };
  }
  if (p.final) base.final = p.final;
  return base;
}

/** Vista d'espectador (projector de l'aula): sense cap dossier privat. */
function vistaPublica(p) {
  const v = vista(p, null);
  v.espectador = true;
  return v;
}

async function consulta(p, rol, pregunta) {
  if (!ROLS[rol]) return { error: 'rol desconegut' };
  const historial = p.consultes[rol] || [];
  if (historial.length >= 3 * FASES.length) return { error: 'has esgotat les consultes' };
  const r = await agents.pnj(p, rol, pregunta, historial);
  const entrada = {
    fase: p.fase?.id || null,
    pregunta: String(pregunta || '').slice(0, 400),
    resposta: r.dades.resposta,
    dada: r.dades.dada_revelada || null,
    to: r.dades.to,
    origen_ia: r.origen,
    quan: new Date().toISOString(),
  };
  p.consultes[rol] = [...historial, entrada];
  p.traca_ia.push({ fase: p.fase?.id, agent: 'pnj', origen: r.origen, ...r.meta });
  desa(p);
  return { ok: true, entrada };
}

/**
 * Diu alguna cosa a la resta de l'equip.
 *
 * El xat és el joc, no un afegit: tot el disseny va de decidir junts amb
 * informació diferent, i sense un lloc on dir-se les coses l'asimetria no és
 * una tensió, només un impediment. Per això els missatges viuen a la partida
 * i no en cap servei a part: queden a la traça, es desen amb ella i es poden
 * ensenyar al final.
 *
 * El text no es toca ni s'interpreta: és entre jugadors, no va a cap model.
 */
function parla(p, rol, text) {
  if (!ROLS[rol]) return { error: 'rol desconegut' };
  const net = String(text || '').trim().slice(0, 240);
  if (!net) return { error: 'missatge buit' };
  p.xat.push({
    rol,
    carrec: ROLS[rol].nom,
    triatge: ROLS[rol].triatge,
    nom: p.jugadors[rol]?.fitxa || ROLS[rol].persona,
    text: net,
    fase: p.fase_index + 1,
    quan: Date.now(),
  });
  // No cal guardar la nit sencera de conversa en memòria.
  if (p.xat.length > 200) p.xat.shift();
  desa(p);
  return { ok: true };
}

function llista() {
  return [...partides.values()].map((p) => ({
    codi: p.codi,
    estat_sala: p.estat_sala,
    fase: p.fase_index + 1,
    jugadors: Object.keys(p.jugadors).length,
    creada: p.creada,
  }));
}

module.exports = {
  crea,
  parla,
  carrega,
  uneix,
  surt,
  comenca,
  decideix,
  usaHabilitat,
  llest,
  totsLlestos,
  tempsEsgotat,
  resol,
  seguent,
  tanca,
  reinicia,
  vista,
  vistaPublica,
  consulta,
  llista,
  partides,
  SEGONS_PER_FASE,
};
