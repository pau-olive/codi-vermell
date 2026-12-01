/**
 * IA DEL JOC DE LES 4 NITS (server/ia-nit.js).
 * ============================================
 *
 * Dos agents amb model de llenguatge real (OpenRouter, via `llm.js`) i un
 * banc local de reserva per a cadascun:
 *
 *   1. DIRECTOR D'INCIDENTS  escriu l'incident (cinemàtica) de cada nit a
 *      partir de l'estat REAL de la partida. Es demana amb antelació (en
 *      acabar la nit anterior; la nit 1, en crear la sala) perquè la
 *      cinemàtica no esperi mai. Termini 9 s.
 *   2. AVALUADOR FINAL       explica les conseqüències per càrrec i en
 *      conjunt. La pantalla final surt sempre amb l'explicació local per
 *      regles, i es reemplaça si el model respon a temps (25 s).
 *
 * Prompts versionats a `prompts/v2-nits/` (sistema, tasca/context/rol/regles/
 * format/criteris, esquemes). La sortida és JSON i es VALIDA abans d'acceptar-la.
 * Si el model falla, triga o la validació no passa → banc local (`origen:'local'`).
 * `CV_MODE=local` o sense `OPENROUTER_API_KEY`: ni es crida el model.
 *
 * Mai bloqueja la partida: tot és asíncron i els resultats s'apliquen
 * a `p.iaNit` quan arriben.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const llm = require('./llm');

const VERSIO = 'nits-v2.0';
const DIR_PROMPTS = path.join(__dirname, '..', 'prompts', 'v2-nits');
// L'incident es demana mentre es veuen els resultats de la nit anterior (12 s) o a la sala d'espera, així que
// el termini pot ser de 9 s sense que la cinemàtica esperi. Mesurat amb OpenRouter gratuït: 6-8 s.
const TERMINI_INCIDENT_MS = Number(process.env.CV_IA_INCIDENT_MS || 9000);
const TERMINI_FINAL_MS = Number(process.env.CV_IA_FINAL_MS || 25000);

/* ------------------------------------------------------------- prompts */

let CACHE_PROMPTS = null;
function prompts() {
  if (!CACHE_PROMPTS) {
    const llegeix = (f) => fs.readFileSync(path.join(DIR_PROMPTS, f), 'utf8');
    CACHE_PROMPTS = {
      sistema: llegeix('00-sistema.md'),
      director: llegeix('10-director-incidents.md'),
      avaluador: llegeix('11-avaluador-final.md'),
      esqIncident: llegeix('formats/incident.schema.json'),
      esqAvaluador: llegeix('formats/avaluador.schema.json'),
    };
  }
  return CACHE_PROMPTS;
}

/** Les capes 0-2 (estàtiques) en un sol missatge de sistema. */
function sistemaDe(agent) {
  const P = prompts();
  const esq = agent === 'director' ? P.esqIncident : P.esqAvaluador;
  return `${P.sistema}\n\n${agent === 'director' ? P.director : P.avaluador}\n\n## Esquema JSON (obligatori)\n${esq}`;
}

/* ------------------------------------------------------ crida al model */

// Les proves hi posen un model simulat.
let mock = null;
function _setGenera(fn) { mock = fn; }

/** Hi ha model per cridar? (CV_MODE=local o sense clau → no, pla sense xarxa.) */
function activa() {
  if (mock) return true;
  return process.env.CV_MODE !== 'local' && !!process.env.OPENROUTER_API_KEY;
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Crida el model amb termini dur: passat el termini, es dona per perdut. */
async function crida(agent, usuari, termini, opcions = {}) {
  const genera = mock || llm.genera;
  const sistema = sistemaDe(agent);
  const t0 = Date.now();
  let r;
  try {
    r = await Promise.race([
      genera(sistema, JSON.stringify(usuari), { temperatura: 0.8, max_tokens: 700, timeout_ms: termini, fins: t0 + termini, ...opcions }),
      espera(termini).then(() => ({ ok: false, motiu: 'temps esgotat' })),
    ]);
  } catch (e) {
    r = { ok: false, motiu: String(e.message || e) };
  }
  r.ms = Date.now() - t0;
  return r;
}

function parsejaJSON(text) {
  try { return JSON.parse(text); } catch { /* prova d'extreure l'objecte */ }
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)); } catch { /* res */ } }
  return null;
}

/* ----------------------------------------------------------- validació */

const sense = (s) => typeof s === 'string' && !/[`{}]/.test(s) && !/\n\s*\n/.test(s);
const entre = (s, a, b) => typeof s === 'string' && s.trim().length >= a && s.trim().length <= b;
const PROHIBIDES = /objectiu|fet privat|motxilla de/i;

function validaIncident(o, ctx = {}) {
  const errors = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, errors: ['no és un objecte'] };
  const claus = Object.keys(o).sort().join(',');
  if (claus !== 'text,titol') errors.push(`claus incorrectes: ${claus}`);
  if (!entre(o.titol, 3, 60)) errors.push('titol fora de límits');
  // Reparació determinista: un text massa llarg es talla a l'última frase que hi càpiga.
  if (typeof o.text === 'string' && o.text.trim().length > 520) {
    const tall = o.text.trim().slice(0, 520);
    const fins = Math.max(tall.lastIndexOf('. '), tall.lastIndexOf('! '), tall.lastIndexOf('? '), tall.endsWith('.') ? 519 : -1);
    if (fins >= 119) o = { ...o, text: tall.slice(0, fins + 1) };
  }
  if (!entre(o.text, 120, 520)) errors.push('text fora de límits');
  if (!sense(o.titol) || !sense(o.text)) errors.push('caràcters no permesos');
  if (PROHIBIDES.test(`${o.titol} ${o.text}`)) errors.push('revela informació privada');
  if (errors.length) return { ok: false, errors };
  let text = o.text.trim();
  // Reparació determinista: l'ala nova s'ha de mencionar.
  const noves = (ctx.salesNoves || []).map((id) => nomSala(id));
  if (noves.length && !noves.some((n) => text.toLowerCase().includes(n.toLowerCase()))) {
    const afegit = ` S’obre l’ala: ${noves.join(' i ')}.`;
    text = (text.length + afegit.length > 520 ? text.slice(0, 520 - afegit.length).replace(/\s+\S*$/, '') : text) + afegit;
  }
  return { ok: true, dades: { titol: o.titol.trim(), text }, errors: [] };
}

/** Talla un text massa llarg a l'última frase (o paraula) que hi càpiga. */
function talla(s, max) {
  if (typeof s !== 'string' || s.trim().length <= max) return s;
  const t = s.trim().slice(0, max);
  const fi = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '));
  if (fi >= max * 0.5) return t.slice(0, fi + 1);
  return `${t.replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}…`;
}
const sensePunts = (k) => k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function validaAvaluador(o) {
  const errors = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, errors: ['no és un objecte'] };
  // Reparacions deterministes: claus de rol sense accents ("logística" → "logistica") i textos massa llargs tallats.
  if (o.jugadors && typeof o.jugadors === 'object' && !Array.isArray(o.jugadors)) {
    o = { ...o, jugadors: Object.fromEntries(Object.entries(o.jugadors).map(([k, v]) => [sensePunts(k), talla(v, 260)])) };
  }
  o = { ...o, veredicte: talla(o.veredicte, 160), global: talla(o.global, 520), decisio_clau: talla(o.decisio_clau, 220) };
  if (Object.keys(o).sort().join(',') !== 'decisio_clau,global,jugadors,veredicte') errors.push('claus incorrectes');
  if (!entre(o.veredicte, 10, 160)) errors.push('veredicte fora de límits');
  if (!entre(o.global, 60, 520)) errors.push('global fora de límits');
  if (!entre(o.decisio_clau, 20, 220)) errors.push('decisio_clau fora de límits');
  const j = o.jugadors;
  if (!j || typeof j !== 'object' || Object.keys(j).sort().join(',') !== 'comunicacio,direccio,infermeria,logistica') {
    errors.push('jugadors: falten càrrecs');
  } else {
    for (const r of Object.keys(j)) if (!entre(j[r], 40, 260) || !sense(j[r])) errors.push(`jugadors.${r} no vàlid`);
  }
  for (const k of ['veredicte', 'global', 'decisio_clau']) if (!sense(o[k])) errors.push(`${k}: caràcters no permesos`);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    dades: {
      veredicte: o.veredicte.trim(), global: o.global.trim(), decisio_clau: o.decisio_clau.trim(),
      jugadors: Object.fromEntries(Object.entries(o.jugadors).map(([k, v]) => [k, v.trim()])),
    },
    errors: [],
  };
}

const nomSala = (id) => require('./nit').SALES.find((s) => s.id === id)?.nom || id;

/* ===================================================== 1. DIRECTOR */

function estat(p) {
  return p.iaNit || (p.iaNit = { incidents: {}, servits: {}, avaluador: null });
}

/** L'incident fix (banc local) d'una nit. */
function incidentLocal(n) {
  const nit = require('./nit');
  return { ...nit.INCIDENTS[Math.min(n, nit.NITS) - 1] };
}

function resumAnterior(p) {
  const r = p.resultats[p.resultats.length - 1];
  if (!r) return null;
  const nit = require('./nit');
  const inf = (p.inf && p.inf.lvl) || {};
  return {
    nit: r.nit,
    pacients_salvats: r.pacientsSalvats,
    pacients_perduts: r.pacientsPerduts,
    morts_de_l_equip: r.morts,
    zombis_abatuts: r.zombisMorts,
    objectes_usats: r.jugadors.reduce((s, j) => s + (j.objectesUsats || 0), 0),
    sales_infectades: Object.entries(inf).filter(([, n]) => n >= 2).map(([id]) => nomSala(id)),
    situacions: (r.situacions || []).map((s) => ({ sala: s.sala_nom, exit: s.exit })),
    curats: r.curats,
    total_nits: nit.NITS,
  };
}

function contextIncident(p, n, persones = {}) {
  const nit = require('./nit');
  return {
    context_de_partida: {
      nit: n,
      total_nits: nit.NITS,
      sales_obertes: nit.obertesNit(n).map(nomSala),
      sales_noves: nit.salesNoves(n).map(nomSala),
      resum_anterior: resumAnterior(p),
    },
    informacio_per_rol: {
      rols_presents: nit.ROLS.map((r) => ({ rol: r, juga: persones[r] ? 'persona' : 'company' })),
      nota: 'Només per al to; no citis ni descriguis cap objectiu ni fet privat.',
    },
    tasca: `Escriu l'incident d'obertura de la nit ${n}.`,
  };
}

/**
 * Demana (sense bloquejar) l'incident de la nit `n` i el deixa a `p.iaNit.incidents[n]`.
 * Torna una promesa que sempre es resol (mai rebutja), útil per a les proves.
 */
function preparaIncident(p, n, persones = {}) {
  const E = estat(p);
  if (E.incidents[n]) return Promise.resolve(E.incidents[n]);
  const local = () => ({ ...incidentLocal(n), origen: 'local' });
  if (!activa()) {
    E.incidents[n] = { ...local(), motiu: 'sense model (mode local o sense clau)' };
    return Promise.resolve(E.incidents[n]);
  }
  // Mentre arriba, hi ha el local (no s'ha de poder quedar buit).
  E.incidents[n] = { ...local(), motiu: 'pendent', pendent: true };
  const nit = require('./nit');
  return crida('director', contextIncident(p, n, persones), TERMINI_INCIDENT_MS).then((r) => {
    let nou = null;
    let motiu = r.motiu;
    if (r.ok) {
      const v = validaIncident(parsejaJSON(r.text || ''), { salesNoves: nit.salesNoves(n) });
      if (v.ok) nou = { ...v.dades, origen: 'ia', model: r.model || 'simulat', ms: r.ms, prompt: VERSIO };
      else motiu = `validació: ${v.errors.join('; ')}`;
    }
    E.incidents[n] = nou || { ...local(), motiu: motiu || 'sense resposta' };
    return E.incidents[n];
  }).catch(() => E.incidents[n]);
}

/**
 * L'incident que ha de veure el client. Un cop mostrat (cinemàtica o nit) es
 * congela: no canvia de text a mig llegir si el model arriba tard.
 */
function incidentDe(p) {
  const E = estat(p);
  const n = Math.min(p.nit, 4);
  if (E.servits[n]) return E.servits[n];
  const brut = E.incidents[n] || { ...incidentLocal(n), origen: 'local' };
  const v = { titol: brut.titol, text: brut.text, origen: brut.origen };
  if (brut.model) v.model = brut.model;
  if (p.fase !== 'vestidor') E.servits[n] = v;
  return v;
}

/* ===================================================== 2. AVALUADOR */

function contextFinal(p) {
  const nit = require('./nit');
  const obj = require('./objectius');
  return {
    context_de_partida: {
      resultat: { guanya: p.final_.guanya, motiu: p.final_.motiu },
      nits: p.resultats.map((r) => ({
        nit: r.nit, incident: r.incident && r.incident.titol, curats: r.curats, morts: r.morts,
        pacients_salvats: r.pacientsSalvats, pacients_perduts: r.pacientsPerduts, zombis_abatuts: r.zombisMorts,
      })),
      jugadors: p.final_.jugadors.map((j) => ({
        rol: j.rol, curats: j.curats, zombis_abatuts: j.zombisMorts, morts: j.morts,
        objectes_usats: j.objectesUsats, reaparicions: j.reapariciones, viu_al_final: j.viu,
      })),
    },
    informacio_per_rol: {
      objectius: nit.ROLS.map((rol) => ({
        rol, objectiu: obj.DEFS[rol].titol, descripcio: obj.DEFS[rol].text,
        per_nit: p.resultats.map((r) => {
          const o = (r.objectius || []).find((x) => x.rol === rol);
          return o ? { nit: r.nit, cumplit: o.cumplit, punts: o.punts, detall: o.detall } : null;
        }).filter(Boolean),
      })),
    },
    tasca: 'Explica les conseqüències per càrrec i en conjunt.',
  };
}

/** Avaluador per regles (banc local): sempre disponible, sense xarxa. */
function avaluaLocal(p) {
  const f = p.final_;
  const obj = require('./objectius');
  const res = obj.resumFinal(p);
  const tot = (k) => p.resultats.reduce((s, r) => s + (r[k] || 0), 0);
  const salvats = tot('pacientsSalvats');
  const perduts = tot('pacientsPerduts');
  const morts = tot('morts');
  const per = Object.fromEntries(f.jugadors.map((j) => [j.rol, j]));
  const o = Object.fromEntries(res.map((x) => [x.rol, x]));
  const frase = (rol, base) => `${base} Objectiu privat «${o[rol].titol}»: ${o[rol].cumplits} de ${o[rol].nits} nits complertes (${o[rol].punts} punts de mitjana).`;
  const pes = f.guanya
    ? `El zombi zero va caure amb ${morts} baixes de l’equip i ${perduts} pacients perduts durant les quatre nits.`
    : `${f.motiu} Pesen sobretot les ${morts} baixes de l’equip i els ${perduts} pacients perduts.`;
  const clau = f.guanya
    ? `La decisió que més va pesar: arribar a la nit final amb ${salvats} pacients salvats i municions per acabar amb el zombi zero.`
    : `La decisió que més va pesar: no arribar a la nit final amb prou munició i vida per abatre el zombi zero (${morts} baixes acumulades).`;
  return {
    veredicte: f.guanya ? 'Heu sobreviscut a les quatre nits' : 'L’hospital ha caigut',
    global: `${pes} Salvats: ${salvats}.`,
    decisio_clau: clau,
    jugadors: {
      direccio: frase('direccio', `Direcció: ${per.direccio.curats} cures i ${per.direccio.zombisMorts} zombis abatuts, ${per.direccio.morts} cops mortals rebuts.`),
      infermeria: frase('infermeria', `Infermeria: ${per.infermeria.curats} cures i ${per.infermeria.objectesUsats} objectes usats, ${per.infermeria.reapariciones} reaparicions.`),
      logistica: frase('logistica', `Logística: ${per.logistica.curats} cures i ${per.logistica.objectesUsats} objectes usats, ${per.logistica.morts} baixes pròpies.`),
      comunicacio: frase('comunicacio', `Comunicació: ${per.comunicacio.curats} cures, ${per.comunicacio.zombisMorts} zombis abatuts, ${per.comunicacio.morts} baixes pròpies.`),
    },
    origen: 'local',
  };
}

/**
 * Arribada a `final`: deixa l'explicació local a `p.final_.explicacio` a l'instant
 * i demana la del model; si arriba vàlida a temps, la reemplaça.
 */
function avaluaFinal(p) {
  if (!p.final_) return Promise.resolve(null);
  const E = estat(p);
  p.final_.explicacio = avaluaLocal(p);
  E.avaluador = p.final_.explicacio;
  if (!activa()) return Promise.resolve(p.final_.explicacio);
  return crida('avaluador', contextFinal(p), TERMINI_FINAL_MS, { max_tokens: 1100 }).then((r) => {
    if (r.ok) {
      const v = validaAvaluador(parsejaJSON(r.text || ''));
      if (v.ok && p.final_) {
        p.final_.explicacio = { ...v.dades, origen: 'ia', model: r.model || 'simulat', ms: r.ms, prompt: VERSIO };
        E.avaluador = p.final_.explicacio;
      } else {
        p.final_.explicacio.motiu = v.ok ? 'partida reiniciada' : `validació: ${v.errors.join('; ')}`;
      }
    } else if (p.final_) {
      p.final_.explicacio.motiu = r.motiu;
    }
    return p.final_ && p.final_.explicacio;
  }).catch(() => p.final_ && p.final_.explicacio);
}

module.exports = {
  VERSIO, activa, preparaIncident, incidentDe, incidentLocal, avaluaFinal, avaluaLocal,
  validaIncident, validaAvaluador, sistemaDe, contextIncident, contextFinal, _setGenera,
};
