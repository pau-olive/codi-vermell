/**
 * CODI VERMELL — Orquestració dels agents.
 *
 * Cada funció d'aquest fitxer segueix sempre el mateix cicle:
 *
 *   1. Munta el prompt per capes          (prompting.js)
 *   2. Crida la cadena de proveïdors      (llm.js)
 *   3. Valida la sortida contra l'esquema (validacio.js)
 *   4. Si falla per poc, repara i torna a validar
 *   5. Si falla del tot o no hi ha xarxa, contingut local (local.js)
 *   6. Registra a la traça QUÈ ha passat, perquè sigui auditable
 *
 * El pas 6 no és decoratiu: la pantalla final i l'informe de proves ensenyen
 * quantes respostes han calgut reparar i quantes han caigut al mode local.
 */

const prompting = require('./prompting');
const llm = require('./llm');
const validacio = require('./validacio');
const local = require('./local');
const { FASES, ROLS, ORDRE_ROLS, SUGGERIMENTS_PNJ, DIFICULTATS } = require('./escenari');

/**
 * Quins agents fan servir el model i quins van sempre pel banc local.
 *
 * Una partida de cinc fases amb quatre rols coberts gasta:
 *   director   5  (1 per fase)      ← el jugador el llegeix sempre
 *   arbitre    5  (1 per fase)      ← el jugador el llegeix sempre
 *   avaluador  1  (final)           ← el jugador el llegeix sempre
 *   pnj        0-3 (si truca)       ← el jugador el llegeix si truca
 *   suplents   15 (3 rols x 5 fases) ← ningú llegeix el seu raonament
 *   ──────────────────────────────
 *   28 crides
 *
 * La capa gratuïta d'OpenRouter dona 50 peticions al DIA, així que amb els
 * suplents al model no hi caben ni dues partides. I els suplents són
 * precisament l'agent que menys es nota: la seva sortida són un vot i una
 * acció, i el banc local ja els decideix amb una heurística per càrrec.
 *
 * Per això per defecte els suplents van pel banc local: la partida baixa a 11
 * crides i hi caben quatre partides diàries, amb el model dedicat a tot el
 * text que el jugador llegeix de debò. `CV_AGENTS_IA` permet canviar-ho.
 */
const AGENTS_AMB_MODEL = new Set(
  (process.env.CV_AGENTS_IA || 'company_reunio,director,arbitre,avaluador,pnj')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const registre = {
  crides: [],
  reparacions: 0,
  invalides: 0,
  locals: 0,
  reintents: 0,
};

function anota(entrada) {
  registre.crides.push({ ...entrada, quan: new Date().toISOString() });
  if (registre.crides.length > 300) registre.crides.shift();
  if (entrada.reparat) registre.reparacions++;
  if (entrada.origen === 'local') registre.locals++;
  if (entrada.origen === 'reintent') registre.reintents++;
  if (entrada.invalid) registre.invalides++;
}

/**
 * Cicle complet per a un agent.
 * @returns {{dades:object, origen:'ia'|'local', meta:object}}
 */
async function executa(agent, blocsUsuari, reservaLocal, opcions = {}) {
  if (!AGENTS_AMB_MODEL.has(agent)) {
    anota({ agent, origen: 'local', motiu: 'agent configurat per anar pel banc local' });
    return {
      dades: reservaLocal(),
      origen: 'local',
      meta: { motiu: 'aquest agent va pel banc local per estalviar quota', proveidor: null, ms: null },
    };
  }

  const esquema = prompting.CAPES[agent].esquema;
  const sistema = prompting.sistema(agent);
  const usuari = prompting.usuari(blocsUsuari);

  // Un reintent abans de rendir-se.
  //
  // Les sortides que no compleixen el contracte són esporàdiques, no
  // sistemàtiques: al diagnòstic, el mateix prompt del director que havia
  // fallat durant una gravació va donar tres respostes vàlides de tres. Un
  // reintent només gasta quota quan la primera crida falla, i estalvia que la
  // primera pantalla de la partida —la més visible— caigui al banc local per
  // una resposta rara.
  const MAX_INTENTS = Number(process.env.CV_REINTENTS || 2);
  let ultim = { motiu: 'cap intent', errors: null, proveidor: null, ms: null };

  for (let intent = 1; intent <= MAX_INTENTS; intent++) {
    const r = await llm.genera(sistema, usuari, opcions);

    if (!r.ok) {
      // Si no hi ha cap model disponible, reintentar no serveix de res.
      ultim = { motiu: r.motiu, errors: null, proveidor: null, ms: null };
      break;
    }

    let v = validacio.valida(r.text, esquema);
    let reparat = false;
    let reparacions = [];

    if (!v.ok && v.dades) {
      const rep = validacio.repara(v.dades, esquema);
      if (rep.ok) {
        v = { ok: true, dades: rep.dades, errors: [] };
        reparat = true;
        reparacions = rep.reparacions;
      } else {
        v = { ok: false, dades: rep.dades, errors: rep.errors };
      }
    }

    if (v.ok) {
      anota({
        agent,
        origen: 'ia',
        proveidor: r.proveidor,
        model: r.model,
        ms: r.ms,
        reparat,
        reparacions,
        intent,
      });
      return {
        dades: v.dades,
        origen: 'ia',
        meta: { proveidor: r.proveidor, model: r.model, ms: r.ms, reparat, reparacions, intent },
      };
    }

    ultim = {
      motiu: 'la resposta del model no complia el contracte',
      errors: v.errors?.slice(0, 5),
      proveidor: r.proveidor,
      ms: r.ms,
    };
    anota({
      agent,
      origen: 'reintent',
      invalid: true,
      motiu: ultim.motiu,
      errors: ultim.errors,
      proveidor: r.proveidor,
      intent,
    });
  }

  anota({ agent, origen: 'local', motiu: ultim.motiu, errors: ultim.errors });
  return { dades: reservaLocal(), origen: 'local', meta: ultim };
}

/* ------------------------------------------------------------------ */
/* Agent 1 — Director de partida                                      */
/* ------------------------------------------------------------------ */

async function director(partida) {
  const fase = FASES[partida.fase_index];
  const rols = ORDRE_ROLS;

  const blocs = {
    'capa_3_context_de_partida': prompting.contextPartida(partida, {
      rols_demanats: rols,
    }),
    'capa_4_informacio_privada_per_rol': rols.reduce((acc, rol) => {
      acc[rol] = prompting.contextRol(rol);
      return acc;
    }, {}),
    'tasca':
      'Genera el briefing públic de la fase actual i un dossier privat per a cada ' +
      'rol de `rols_demanats`. El dossier de cada rol només pot fer servir la seva ' +
      'informació privada.',
  };

  return executa('director', blocs, () => local.director(partida, rols), {
    temperatura: 0.75,
    max_tokens: 1800,
  });
}

/* ------------------------------------------------------------------ */
/* Agent 2 — Àrbitre / resolutor                                      */
/* ------------------------------------------------------------------ */

async function arbitre(partida, traca, estatAbans, estatDespres) {
  const blocs = {
    'capa_3_context_de_partida': prompting.contextPartida(partida),
    'traca_determinista_de_la_fase': {
      estat_abans: estatAbans,
      estat_despres: estatDespres,
      esdeveniments: traca,
      nota:
        'Aquests efectes ja estan aplicats. El teu modificador és un ajust addicional ' +
        'per la coordinació, acotat a ±8 per indicador.',
    },
    'tasca':
      'Narra la conseqüència de la combinació concreta de decisions i proposa el ' +
      'modificador de coordinació amb la seva justificació.',
  };

  return executa('arbitre', blocs, () => local.arbitre(traca, estatAbans, estatDespres), {
    temperatura: 0.6,
    max_tokens: 1000,
  });
}

/* ------------------------------------------------------------------ */
/* Agent 3 — PNJ: Central de Coordinació Sanitària                    */
/* ------------------------------------------------------------------ */

async function pnj(partida, rol, pregunta, historialConsultes = []) {
  const blocs = {
    'capa_3_context_de_partida': prompting.contextPartida(partida),
    'dades_xarxa': {
      places_trasllat_reals: 3,
      ambulancies_disponibles: 2,
      resposta_ambulancia_min: 20,
      bloc_hospital_referencia: 'ocupat fins a les 05:00',
      borsa_reforc_territorial: 'esgotada des de les 23:00',
      enviament_banc_de_sang_min: 90,
      posicio_departament: 'no parlar de saturació fins a les dades consolidades del matí',
      visibilitat_interna_hospital: 'cap',
    },
    'qui_truca': { rol, carrec: ROLS[rol].nom, persona: ROLS[rol].persona },
    'consultes_previes_d_aquest_rol': historialConsultes.slice(-3),
    'entrada_del_jugador': prompting.textJugador(pregunta),
    'tasca':
      'Respon com la Carme Rigau al telèfon. Si la pregunta és sobre l’interior de ' +
      'l’hospital, digues que no en tens visibilitat.',
  };

  return executa('pnj', blocs, () => local.pnj(pregunta), {
    temperatura: 0.8,
    max_tokens: 500,
  });
}

/* ------------------------------------------------------------------ */
/* Agent 6 — El company que parla a la reunió (joc nou)               */
/* ------------------------------------------------------------------ */

/**
 * El que diu un company de la màquina quan us reuniu.
 *
 * És l'únic agent de llenguatge del joc nou, i hi fa falta de debò: sense
 * ell la reunió és llegir un informe en silenci mentre tres persones et
 * miren sense dir res. Amb ell, t'has de defensar de tres que parlen —i un
 * dels tres menteix.
 *
 * Rep NOMÉS el que aquest company sap: on era ell, què va veure amb els seus
 * ulls i el registre públic de la reunió. Si la lia, també ho sap; si no, el
 * prompt no porta aquesta informació enlloc, de manera que no la pot filtrar
 * encara que vulgui.
 */
async function companyReunio(partida, rol, cap, reunio, persones, xatPrevi = []) {
  const laLia = partida.qui_la_lia === rol;
  const blocs = {
    'qui_ets': {
      carrec: rol,
      com_et_diuen: persones[rol],
      la_lies_tu: laLia,
      ...(laLia
        ? { el_teu_objectiu: 'Que en morin tres. Ningú no ho ha de saber.' }
        : { el_teu_objectiu: 'Que no se’n mori cap i trobar qui us la juga.' }),
    },
    'el_que_sap_tothom': {
      ronda: reunio.ronda,
      morts_aquesta_ronda: reunio.morts,
      // Es treu l'identificador intern del ferit (`r1p6` i companyia).
      //
      // Un company el va repetir tal qual a la reunió —«el pas de r1p6 de
      // roig a verd»— i allò no és una cosa que digui ningú: trenca l'escena
      // de cop. Si no hi és al context, no el pot dir.
      fitxes_canviades: reunio.fitxes.map(({ ferit, ...resta }) => resta),
      ja_son_fora: reunio.fora,
      nota: 'El registre diu QUÈ i QUAN i a quina sala era cadascú. No diu mai QUI la va tocar.',
    },
    'el_que_has_vist_tu': (cap?.ha_vist || []).map((v) => ({
      quan: v.quan,
      sala: v.sala,
      pacient: v.nom,
      qui: persones[v.qui] || v.qui,
      nota: 'El vas veure ajupit sobre la fitxa.',
    })),
    'les_sales_que_existeixen': [
      'UCI', 'QUIRÒFAN', 'URGÈNCIES', 'MAGATZEM',
      'COORDINACIÓ', 'INFERMERIA', 'SALA D’ESPERA', 'PASSADÍS',
    ],
    'el_que_ja_s_ha_dit': xatPrevi.slice(-6).map((m) => ({ qui: m.nom, text: m.text })),
    'tasca':
      'Digues UNA frase, dues com a màxim, com les diria una persona cansada a ' +
      'les tres de la matinada. Parla del que has fet o vist, amb sala i hora si ' +
      'les tens. Si el registre t’assenyala, explica-ho.',
  };

  const reserva = () => local.companyReunio(rol, cap, reunio, persones, laLia);
  const r = await executa('company_reunio', blocs, reserva, {
    temperatura: 0.9,
    max_tokens: 220,
    // VUIT SEGONS I NO MÉS.
    //
    // Per omissió una crida espera noranta segons, i això té sentit per a
    // una deliberació llarga però no per a una frase de reunió: la reunió
    // sencera té un sostre de vint segons i els companys parlen a partir del
    // segon dos. Una espera de noranta se'l salta de llarg i deixa el torn
    // mut. Amb vuit, si el model no contesta de seguida entra el banc de
    // frases escrites a mà, que sempre diu alguna cosa amb sentit.
    timeout_ms: 8000,
  });

  // Una comprovació que l'esquema no pot fer: que la frase no es carregui
  // l'escena.
  //
  // El contracte diu que «frase» és text d'entre 12 i 180 caràcters, i això
  // ho compleix igualment una frase que digui «jo era a la comunicació» —el
  // càrrec fet servir com si fos un lloc, que no vol dir res— o que reciti
  // un identificador intern. Un contracte et diu que la resposta encaixa; no
  // et diu que serveixi. Si no serveix, es fa servir el banc escrit a mà,
  // que sempre diu una cosa amb sentit.
  const frase = String(r?.dades?.frase || '');
  // Sense `\b` al final: en JavaScript una vocal accentuada no compta com a
  // lletra, de manera que `\b` darrere de «comunicació» no casava mai i el
  // detector deixava passar justament el cas que buscava.
  // Només amb la preposició «a», que és la de lloc: «de la direcció que ha
  // pres això» és català normal i no s'ha de retallar.
  const carrecsQueNoSonLloc = /(^|\s)a\s+(la\s+)?(comunicaci[óo]|log[íi]stica|direcci[óo])(\s|,|\.|$)/i;
  const idIntern = /\br\d+p\d+\b/i;
  if (carrecsQueNoSonLloc.test(frase) || idIntern.test(frase)) {
    return { ...r, dades: reserva(), origen: 'local', motiu: 'la frase no se sostenia' };
  }
  return r;
}

/* ------------------------------------------------------------------ */
/* Agent 4 — Avaluador final                                          */
/* ------------------------------------------------------------------ */

async function avaluador(partida, punts, categoria, privats) {
  const blocs = {
    'capa_3_context_de_partida': prompting.contextPartida(partida),
    'resultat_ja_calculat': {
      puntuacio: punts,
      categoria: { id: categoria.id, titol: categoria.titol, resum: categoria.resum },
      objectius_privats: privats,
      avis: 'Aquests valors són definitius. No els puguis ni els contradiguis.',
    },
    'historial_complet': partida.historial,
    'tasca': 'Escriu el debrief final seguint l’estructura de la teva capa d’especialitat.',
  };

  return executa('avaluador', blocs, () => local.avaluador(partida, punts, categoria, privats), {
    temperatura: 0.65,
    max_tokens: 1600,
  });
}

/* ------------------------------------------------------------------ */
/* Agent 5 — Jugador suplent (rol cobert per IA)                      */
/* ------------------------------------------------------------------ */

async function rolCobert(partida, rol, briefingPublic, dossierPropi) {
  const fase = FASES[partida.fase_index];
  const dif = DIFICULTATS[partida.dificultat] || DIFICULTATS.normal;
  const historialPropi = partida.historial.map((h) => ({
    fase: h.fase,
    la_meva_accio: h.accions?.[rol] || null,
    el_meu_vot: h.vots?.[rol] || null,
    el_que_vaig_dir: h.frases?.[rol] || null,
  }));

  const blocs = {
    'capa_3_context_de_partida': prompting.contextPartida(partida),
    'capa_4_el_meu_rol': prompting.contextRol(rol),
    'el_que_veig_aquesta_fase': {
      briefing_public: briefingPublic,
      el_meu_dossier: dossierPropi,
    },
    'opcions_de_votacio': fase.collectiva.opcions.map((o) => ({
      id: o.id,
      etiqueta: o.etiqueta,
      detall: o.detall,
    })),
    'les_meves_accions_possibles': (fase.accions[rol] || []).map((a) => ({
      id: a.id,
      etiqueta: a.etiqueta,
    })),
    'historial_propi': historialPropi,
    'com_jugues': {
      nivell: dif.nom,
      quant_comparteixes: dif.comparteix,
      quant_pesa_el_teu_objectiu_privat: dif.egoisme,
      avises_els_altres: dif.avisa,
      nota:
        'Aquests números diuen com de bon company ets. `quant_comparteixes` és la ' +
        'tendència a posar una dada teva sobre la taula; `quant_pesa_el_teu_objectiu_privat` ' +
        'és quant mires per tu abans que per l’equip (1 = només per tu). Si ' +
        '`avises_els_altres` és cert, la teva frase pública ha de donar una pista útil ' +
        'encara que no comparteixis el fet formalment; si és fals, la frase ha de ser ' +
        'cordial però buida.',
    },
    'tasca':
      'Decideix el teu vot, la teva acció, si comparteixes algun fet privat (índexs) ' +
      'i què dius en veu alta a la sala. La frase pública la llegiran els altres al ' +
      'xat: que sigui una frase de persona, curta i concreta.',
  };

  const r = await executa('rol_cobert', blocs, () => local.rolCobert(rol, fase, partida.estat, dif), {
    temperatura: 0.85,
    max_tokens: 600,
  });

  // Validació semàntica: els ids han d'existir de debò. Un id inventat és
  // l'error més probable d'aquest agent i el més perillós per al motor.
  const idsVot = fase.collectiva.opcions.map((o) => o.id);
  const idsAccio = (fase.accions[rol] || []).map((a) => a.id);
  const correccions = [];
  if (!idsVot.includes(r.dades.vot)) {
    correccions.push(`vot "${r.dades.vot}" inexistent → conservadora`);
    r.dades.vot = fase.collectiva.conservadora;
  }
  if (!idsAccio.includes(r.dades.accio)) {
    correccions.push(`accio "${r.dades.accio}" inexistent → primera opció`);
    r.dades.accio = idsAccio[0];
  }
  const maxFets = ROLS[rol].fets_privats.length;
  r.dades.comparteix = (r.dades.comparteix || []).filter((i) => i >= 0 && i < maxFets);
  if (correccions.length) {
    r.meta.correccions = correccions;
    registre.invalides++;
  }
  return r;
}

function estatAgents() {
  const perAgentConfig = Object.fromEntries(
    Object.keys(prompting.CAPES).map((a) => [
      a,
      // El rol cobert ja no el decideix cap model: el juga la IA de
      // `bot.js`, que cerca damunt del motor del joc. Dir-ne «banc local»
      // seria enganyós, perquè no és un recanvi sinó com es juga sempre.
      a === 'rol_cobert' ? 'IA pròpia (cerca)' : AGENTS_AMB_MODEL.has(a) ? 'model' : 'banc local',
    ]),
  );
  const perAgent = {};
  for (const c of registre.crides) {
    const a = (perAgent[c.agent] = perAgent[c.agent] || { ia: 0, local: 0, reparades: 0, reintents: 0 });
    if (c.origen === 'ia') a.ia++;
    else if (c.origen === 'reintent') a.reintents++;
    else a.local++;
    if (c.reparat) a.reparades++;
  }
  return {
    configuracio_agents: perAgentConfig,
    total_crides: registre.crides.length,
    reparacions: registre.reparacions,
    reintents: registre.reintents,
    sortides_invalides: registre.invalides,
    caigudes_a_local: registre.locals,
    per_agent: perAgent,
    model: llm.estat(),
  };
}

module.exports = {
  companyReunio,
  director,
  arbitre,
  pnj,
  avaluador,
  rolCobert,
  estatAgents,
  registre,
  SUGGERIMENTS_PNJ,
};
