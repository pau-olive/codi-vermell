/**
 * CODI VERMELL — Capa de model.
 *
 * Un sol proveïdor: **OpenRouter**. La resiliència no es busca canviant de
 * proveïdor sinó recorrent una cadena de MODELS dins d'OpenRouter, perquè el
 * mode de fallada real de la capa gratuïta no és que caigui el servei: és que
 * un model concret et talli per límit de ritme (HTTP 429) uns segons.
 *
 * Cadena de resposta:
 *   1. Model principal        (CV_MODEL)
 *   2. Models de reserva       (CV_MODELS_RESERVA, separats per comes)
 *   3. Mode local              (banc de contingut preescrit, sense xarxa)
 *
 * El mode local NO és un error: és el pla alternatiu previst per a la defensa.
 * Si cau la xarxa, la partida continua sent jugable de punta a punta i la
 * interfície ho indica amb un distintiu.
 *
 * Zero dependències: s'usa el `fetch` natiu de Node 18+.
 */

const URL_API = 'https://openrouter.ai/api/v1/chat/completions';

/** Models que el catàleg ja no serveix. No s'hi torna en tota la sessió. */
const morts = new Set();

const MODEL_PRINCIPAL = process.env.CV_MODEL || 'google/gemma-4-31b-it:free';
const MODELS_RESERVA = (
  process.env.CV_MODELS_RESERVA ||
  'nvidia/nemotron-3-super-120b-a12b:free,google/gemma-4-26b-a4b-it:free,dots-studio/dots-3-note-preview:free'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Molts dels models gratuïts d'OpenRouter són models de raonament: gasten
 * tokens pensant abans d'escriure i, amb un pressupost curt, es queden sense
 * tokens a mig raonar i tornen contingut BUIT (`finish_reason: "length"`).
 *
 * Mesurat amb el prompt real del director sobre el model principal:
 *   reasoning effort:low      → 7.026 tokens de sortida (4.795 de raonament), 1.046 ms
 *   reasoning exclude:true    → 7.847 tokens de sortida (5.749 de raonament),   737 ms
 *   reasoning enabled:false   →   760 tokens de sortida (0 de raonament),      1.007 ms
 *
 * Les tres donen una sortida vàlida, així que es desactiva el raonament: la
 * qualitat no en depèn (el prompt ja porta l'estructura decidida) i el consum
 * baixa deu vegades, cosa que importa de debò en una capa gratuïta amb límit
 * de tokens per minut. `CV_RAONAMENT` permet tornar-lo a engegar.
 */
const MAX_TOKENS_DEFECTE = Number(process.env.CV_MAX_TOKENS || 4000);
const ESFORC_RAONAMENT = process.env.CV_RAONAMENT || 'cap';

function hiHaClau() {
  return !!process.env.OPENROUTER_API_KEY;
}

/**
 * Models apartats temporalment.
 *
 * La capa gratuïta d'OpenRouter no limita per minut sinó **per dia**: 50
 * peticions i s'acaba («Rate limit exceeded: free-models-per-day»). Quan un
 * model dona aquest error, tornar-hi no serveix de res fins al reinici del
 * comptador, i insistir-hi té un cost real: una partida amb 28 crides es
 * menjava 84 peticions fallides abans de caure al banc local, i cada fase
 * s'endarreria segons per no res.
 *
 * Per això el model s'aparta fins a la mitjanit UTC i la partida passa al banc
 * local directament, sense esperes.
 */
const apartats = new Map(); // model -> timestamp en què es pot tornar a provar

function mitjanitUTC() {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 5);
}

function aparta(model, fins, motiu) {
  apartats.set(model, { fins, motiu });
}

function estaApartat(model) {
  const a = apartats.get(model);
  if (!a) return false;
  if (Date.now() >= a.fins) {
    apartats.delete(model);
    return false;
  }
  return true;
}

function cadenaModels() {
  const tots = [MODEL_PRINCIPAL, ...MODELS_RESERVA.filter((m) => m !== MODEL_PRINCIPAL)].filter(
    (m) => !morts.has(m),
  );
  const disponibles = tots.filter((m) => !estaApartat(m));
  return disponibles.length ? disponibles : [];
}

/**
 * Cua d'una sola crida alhora, amb una separació mínima.
 *
 * Els quatre agents suplents d'una fase sortien en paral·lel i això era una
 * ràfega de quatre peticions idèntiques en el temps: la manera més ràpida de
 * trobar un límit de ritme. Serialitzar-les no alenteix la partida de manera
 * perceptible (cada crida va per sota del segon) i fa el consum previsible.
 */
const SEPARACIO_MS = Number(process.env.CV_SEPARACIO_MS || 250);
let cua = Promise.resolve();
let ultima = 0;

function enCua(fn) {
  const seguent = cua.then(async () => {
    const espera = Math.max(0, SEPARACIO_MS - (Date.now() - ultima));
    if (espera) await new Promise((r) => setTimeout(r, espera));
    try {
      return await fn();
    } finally {
      ultima = Date.now();
    }
  });
  cua = seguent.catch(() => {});
  return seguent;
}

/** Estat observable per la interfície i les proves. */
const metriques = {
  crides: 0,
  per_model: {},
  fallades: [],
  mode_local: 0,
  latencia_ms: [],
  tokens: { entrada: 0, sortida: 0, raonament: 0 },
};

function registra(model, ms, ok, motiu) {
  metriques.crides++;
  const m = (metriques.per_model[model] = metriques.per_model[model] || { ok: 0, ko: 0 });
  if (ok) {
    m.ok++;
    metriques.latencia_ms.push(ms);
  } else {
    m.ko++;
    metriques.fallades.push({ model, motiu, quan: new Date().toISOString() });
    if (metriques.fallades.length > 50) metriques.fallades.shift();
  }
}

async function cridaModel(model, sistema, usuari, opcions) {
  const t0 = Date.now();
  const cos = {
    model,
    messages: [
      { role: 'system', content: sistema },
      { role: 'user', content: usuari },
    ],
    temperature: opcions.temperatura ?? 0.7,
    max_tokens: opcions.max_tokens ?? MAX_TOKENS_DEFECTE,
    response_format: { type: 'json_object' },
    reasoning: ESFORC_RAONAMENT === 'cap' ? { enabled: false } : { effort: ESFORC_RAONAMENT },
  };

  try {
    const r = await fetch(URL_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'HTTP-Referer': 'https://codi-vermell.local',
        'X-Title': 'Codi Vermell',
      },
      body: JSON.stringify(cos),
      signal: AbortSignal.timeout(opcions.timeout_ms ?? 90000),
    });
    const ms = Date.now() - t0;

    if (!r.ok) {
      const detall = (await r.text()).slice(0, 240);
      // Un 404 vol dir que el model ha desaparegut del catàleg: no és un
      // problema passatger, i tornar-hi cada crida només fa perdre temps.
      // Va passar de debò: el model principal es va retirar d'OpenRouter i la
      // cadena el seguia demanant a cada jugada.
      if (r.status === 404) {
        morts.add(model);
        console.error('[llm] el model', model, 'ja no existeix; fora de la cadena');
      }
      let motiu = r.status === 429 ? 'límit de ritme (429)' : `HTTP ${r.status}`;
      if (r.status === 429) {
        if (/per-day|free-models-per-day|per dia/i.test(detall)) {
          motiu = 'quota diària de models gratuïts esgotada';
          aparta(model, mitjanitUTC(), motiu);
        } else {
          // Límit per minut o per model: 90 segons de descans i es torna a provar.
          motiu = 'límit de ritme temporal';
          aparta(model, Date.now() + 90000, motiu);
        }
      }
      registra(model, ms, false, `${motiu}: ${detall}`);
      return { ok: false, motiu, detall };
    }

    const j = await r.json();
    const text = j?.choices?.[0]?.message?.content || '';
    const us = j?.usage || {};
    metriques.tokens.entrada += us.prompt_tokens || 0;
    metriques.tokens.sortida += us.completion_tokens || 0;
    metriques.tokens.raonament += us.completion_tokens_details?.reasoning_tokens || 0;

    if (!text.trim()) {
      const motiu =
        j?.choices?.[0]?.finish_reason === 'length'
          ? 'resposta buida: el raonament s’ha menjat el pressupost de tokens'
          : 'resposta buida';
      registra(model, ms, false, motiu);
      return { ok: false, motiu };
    }

    registra(model, ms, true);
    return { ok: true, text, model, ms, proveidor: 'OpenRouter', us };
  } catch (e) {
    const ms = Date.now() - t0;
    const motiu = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'temps esgotat' : String(e.message || e);
    registra(model, ms, false, motiu);
    return { ok: false, motiu };
  }
}

/**
 * Genera text recorrent la cadena de models d'OpenRouter.
 * Si cap respon, retorna `{ok:false, local:true}` i qui crida fa servir el
 * banc local (`local.js`).
 */
async function genera(sistema, usuari, opcions = {}) {
  if (process.env.CV_MODE === 'local') {
    metriques.mode_local++;
    return { ok: false, local: true, motiu: 'mode local forçat (CV_MODE=local)' };
  }
  if (!hiHaClau()) {
    metriques.mode_local++;
    return { ok: false, local: true, motiu: 'falta OPENROUTER_API_KEY' };
  }

  const disponibles = cadenaModels();
  if (!disponibles.length) {
    metriques.mode_local++;
    const motius = [...apartats.entries()].map(([m, a]) => `${m}: ${a.motiu}`);
    return {
      ok: false,
      local: true,
      motiu: motius.length ? `tots els models apartats (${motius.join('; ')})` : 'cap model configurat',
    };
  }

  const intents = [];
  for (const model of disponibles) {
    // `fins`: terme dur de qui crida (si ja l'ha abandonat, no es gasta quota provant més models).
    if (opcions.fins && Date.now() >= opcions.fins) break;
    const r = await enCua(() => cridaModel(model, sistema, usuari, opcions));
    if (r.ok) return { ...r, intents };
    intents.push({ model, motiu: r.motiu });
  }

  metriques.mode_local++;
  return { ok: false, local: true, motiu: 'cap model d’OpenRouter ha respost', intents };
}

function estat() {
  const lat = metriques.latencia_ms;
  return {
    proveidor: 'OpenRouter',
    model_principal: MODEL_PRINCIPAL,
    models_reserva: MODELS_RESERVA,
    mode: process.env.CV_MODE === 'local' || !hiHaClau() ? 'local' : 'ia',
    crides: metriques.crides,
    per_model: metriques.per_model,
    mode_local: metriques.mode_local,
    latencia_mitjana_ms: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
    latencia_p95_ms: lat.length
      ? lat.slice().sort((a, b) => a - b)[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))]
      : null,
    tokens: metriques.tokens,
    models_apartats: [...apartats.entries()].map(([model, a]) => ({
      model,
      motiu: a.motiu,
      fins: new Date(a.fins).toISOString(),
    })),
    ultimes_fallades: metriques.fallades.slice(-5),
  };
}

module.exports = { genera, estat, metriques, cadenaModels, URL_API, MODEL_PRINCIPAL, apartats };
