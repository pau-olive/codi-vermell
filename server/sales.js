/**
 * Les sales del joc nou.
 *
 * Una sala és una partida amb el seu codi de quatre lletres. Hi caben fins a
 * quatre persones; els llocs que queden buits els juga la màquina
 * (`companys.js`), i un dels quatre —persona o màquina, als daus— és qui la
 * lia.
 *
 * El rellotge el porta el servidor, no els navegadors: així ningú no pot
 * guanyar temps endarrerint el seu, i tothom veu el mateix hospital.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const nit = require('./nit');
const companys = require('./companys');
const objectes = require('./objectes');
const situacions = require('./situacions-nit');

const DIR = path.join(__dirname, '..', 'dades', 'nits');
fs.mkdirSync(DIR, { recursive: true });

const sales = new Map();

/** Cada quant batega la partida. Mig segon és prou fi per caminar. */
const BATEC = 500;
/**
 * Quant triga una sala a adormir-se quan ningú la mira.
 *
 * El client demana la vista contínuament mentre algú juga; si durant mig
 * minut no la demana ningú, és que no hi ha ningú i no té cap sentit seguir
 * fent caminar tres bots per un hospital buit. En despertar, el rellotge de
 * la ronda es desplaça el que ha durat la dormida, de manera que ningú no
 * perd temps de joc per haver-se desconnectat un moment.
 */
const S_ADORM = 30000;

/** Quant triga una sala abandonada a esborrar-se de la memòria. */
const S_OBLIDA = 30 * 60 * 1000;

function codiNou() {
  const lletres = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c = '';
  for (let i = 0; i < 4; i++) c += lletres[Math.floor(Math.random() * lletres.length)];
  return sales.has(c) ? codiNou() : c;
}

function crea(opcions = {}) {
  const codi = (opcions.codi || codiNou()).toUpperCase();
  const partida = nit.creaPartida({
    llavor: opcions.llavor || Date.now(),
    segons_nit: Number(opcions.segons_nit || opcions.segons_ronda) || Number(process.env.CV_SEGONS_RONDA) || 150,
  });

  // L'incident de la nit 1 es demana ja (no bloqueja; sense model queda el fix).
  require('./ia-nit').preparaIncident(partida, 1);

  const sala = {
    codi,
    partida,
    jugadors: {}, // rol -> { nom, vist_a: Date }
    ultimContacte: Date.now(),
    dormida: null, // quan es va adormir, per recuperar el temps en despertar
    caps: {}, // rol -> cap de company de la màquina
    xat: [],
    // On és cada persona, per a la foto del mapa i perquè els companys
    // sàpiguen si els estan mirant.
    posicions: {},
    batec: null,
  };
  sales.set(codi, sala);
  return sala;
}

const carrega = (codi) => sales.get(String(codi || '').toUpperCase()) || null;

/** Entrar a una sala agafant un càrrec. */
function uneix(sala, rol, nom) {
  if (!nit.ROLS.includes(rol)) return { error: 'aquest càrrec no existeix' };
  if (sala.jugadors[rol]) return { error: 'aquest càrrec ja és agafat' };
  sala.jugadors[rol] = { nom: String(nom || '').slice(0, 24) || companys.PERSONES[rol] };
  sala.partida.persones = Object.fromEntries(Object.keys(sala.jugadors).map((r) => [r, true]));
  delete sala.caps[rol];
  return { ok: true };
}

/**
 * Deixar la partida.
 *
 * El càrrec torna a quedar lliure i **el cobreix la màquina de seguida**.
 * Sense això, qui marxava deixava un forat: el seu càrrec seguia constant
 * com a persona, cap company de la màquina l'ocupava, i l'equip es quedava
 * amb un menys sense que res ho expliqués. I si era qui la liava, la partida
 * ja no es podia guanyar mai.
 */
function surt(sala, rol) {
  if (!sala.jugadors[rol]) return { error: 'aquest càrrec no és de ningú' };
  const onEra = sala.posicions[rol];
  delete sala.jugadors[rol];
  delete sala.posicions[rol];
  if (sala.partida.fase !== 'final') {
    const cap = companys.creaCap(rol);
    // Continua des d'on era la persona, no des de casa: si no, el company
    // apareixia de cop a l'altra punta de l'hospital.
    if (onEra?.x != null) Object.assign(cap, companys.aTerra(onEra.x, onEra.z));
    cap.spawnId = sala.partida.jugs[rol].spawnId;
    sala.caps[rol] = cap;
  }
  desa(sala);
  return { ok: true, el_cobreix: companys.PERSONES[rol] };
}

/**
 * Comença (o reprèn) una ronda.
 *
 * Els càrrecs que no ha agafat ningú els cobreix la màquina. Es creen aquí i
 * no en entrar perquè fins a l'últim moment algú pot ocupar-ne un.
 */
function comenca(sala) {
  const p = sala.partida;
  for (const rol of nit.ROLS) {
    if (!sala.jugadors[rol] && !sala.caps[rol]) {
      sala.caps[rol] = companys.creaCap(rol);
    }
  }
  // Comença la partida: cinemàtica de la nit 1 (si ja ha començat, no fa res).
  nit.comencaPartida(p);
  arrencaBatec(sala);
  return sala;
}

/**
 * El batec: fa caminar els companys de la màquina i mira si la ronda
 * s'acaba. Va al servidor perquè han de seguir jugant encara que el jugador
 * tanqui la pestanya un moment.
 */
function arrencaBatec(sala) {
  if (sala.batec) return;
  sala.batec = setInterval(() => {
    const p = sala.partida;
    // Ningú no mira: s'adorm. Aquesta és tota la diferència entre un servidor
    // que fa caminar bots per vint hospitals buits i un que no fa res.
    if (Date.now() - sala.ultimContacte > S_ADORM) {
      adorm(sala);
      return;
    }
    try {
      // Fases amb rellotge automàtic (cinemàtica → nit, resultats → següent).
      nit.actualitza(p);
      if (p.fase === 'nit') {
        const caps = Object.values(sala.caps);
        if (caps.length) {
          companys.pas(p, caps, BATEC / 1000, Date.now());
          objectes.botsPas(p, caps, Date.now());
          situacions.botsPas(p, caps, Date.now(), { humans: nit.ROLS.length - caps.length });
          require('./infeccio').botsPas(p, caps, Date.now());
          for (const cap of caps) {
            for (const text of cap.perDir?.splice(0) || []) parla(sala, cap.rol, text);
          }
        }
        // Hora (del servidor) del darrer pas: el navegador la fa servir per
        // dibuixar els bots caminant sense salts.
        sala.quanPas = Date.now();
        nit.actualitza(p);
      }
    } catch (e) {
      console.error('[sala]', sala.codi, e.message);
    }
    if (p.fase === 'final') paraBatec(sala);
  }, BATEC);
  sala.batec.unref?.();
}

function paraBatec(sala) {
  if (sala.batec) clearInterval(sala.batec);
  sala.batec = null;
}

/** Adorm una sala: para el batec i es recorda de quan ha estat. */
function adorm(sala) {
  if (sala.dormida) return;
  paraBatec(sala);
  sala.dormida = Date.now();
  desa(sala);
}

/**
 * Desperta una sala quan algú hi torna.
 *
 * El rellotge de la ronda es desplaça el que ha durat la dormida: si no, qui
 * se'n va un minut torna i es troba la ronda acabada i mig hospital mort
 * sense que ningú hi hagi fet res.
 */
function desperta(sala) {
  sala.ultimContacte = Date.now();
  if (!sala.dormida) return;
  const estona = Date.now() - sala.dormida;
  sala.dormida = null;
  const pp = sala.partida;
  if (pp.comenca) pp.comenca += estona;
  if (pp.faseDesde) pp.faseDesde += estona;
  for (const q of Object.values(pp.pos || {})) if (q.quan) q.quan += estona;
  if (['cinematica', 'nit', 'resultats'].includes(pp.fase)) arrencaBatec(sala);
}

/**
 * Les sales que ningú no ha tocat en mitja hora s'obliden.
 *
 * Sense això, cada partida provada es quedava per sempre a la memòria del
 * servidor amb el seu temporitzador: en un sol dia de proves n'hi havia
 * desenes. Un sol vigilant per a totes, no un per sala.
 */
const OBLIDADOR = setInterval(() => {
  const ara = Date.now();
  for (const [codi, sala] of sales) {
    if (ara - sala.ultimContacte > S_OBLIDA) {
      paraBatec(sala);
      sales.delete(codi);
    }
  }
}, 5 * 60 * 1000);
OBLIDADOR.unref?.();

function desa(sala) {
  try {
    const { batec, ...net } = sala;
    fs.writeFileSync(path.join(DIR, `${sala.codi}.json`), JSON.stringify(net, null, 1));
  } catch (e) {
    console.error('[sala] no s’ha pogut desar', sala.codi, e.message);
  }
}

/** Qui és cadascú: persona o màquina, i com es diu. */
function qui(sala) {
  return Object.fromEntries(
    nit.ROLS.map((r) => [
      r,
      {
        nom: sala.jugadors[r]?.nom || companys.PERSONES[r],
        persona: !!sala.jugadors[r],
      },
    ]),
  );
}

/** El que veu un càrrec, amb tot el que necessita la pantalla. */
function vista(sala, rol) {
  desperta(sala);
  const p = sala.partida;
  const base = nit.vista(p, rol);
  // Objectes i inventari (server/objectes.js; docs/contracte-objectes.md).
  const obj = objectes.vista(p, rol, nit.tf(p));
  base.jo = { ...base.jo, inventari: obj.inventari };
  const noms = Object.fromEntries(nit.ROLS.map((r) => [r, sala.jugadors[r]?.nom || companys.PERSONES[r]]));
  const ambNom = (j) => ({ nom: noms[j.rol], ...j });
  return {
    codi: sala.codi,
    ...base,
    objectes: obj.objectes,
    oberts: obj.oberts,
    efectes: obj.efectes,
    radar: obj.radar || null,
    resultats: base.resultats.map((r) => ({ ...r, jugadors: r.jugadors.map(ambNom) })),
    final: base.final ? { ...base.final, jugadors: base.final.jugadors.map(ambNom) } : null,
    qui: qui(sala),
    persones: companys.PERSONES,
    companys: nit.ROLS.filter((r) => r !== rol).map((r) => {
      const cap = sala.caps[r];
      const pos = cap || sala.posicions[r] || null;
      const j = p.jugs[r];
      return {
        rol: r,
        nom: noms[r],
        x: pos?.x ?? null,
        z: pos?.z ?? null,
        fent: cap?.fent?.que || sala.posicions[r]?.fent || null,
        quan: (cap ? sala.quanPas : sala.posicions[r]?.quan) ?? null,
        persona: !!sala.jugadors[r],
        viu: j.viu,
        pistola: j.pistola ? { municio: j.pistola.municio } : null,
        fora: !j.viu,
      };
    }),
    xat: sala.xat.slice(-30),
    reunio: null,
    resultat: base.final,
  };
}

function parla(sala, rol, text) {
  const net = String(text || '').trim().slice(0, 200);
  if (!net) return { error: 'no has dit res' };
  sala.xat.push({
    rol,
    nom: sala.jugadors[rol]?.nom || companys.PERSONES[rol],
    text: net,
    quan: nit.ara(sala.partida),
  });
  if (sala.xat.length > 120) sala.xat.shift();
  return { ok: true };
}

/** On ets. Ho diu el client cada mig segon. */
function onSoc(sala, rol, x, z, sala_nom, fent, alt) {
  desperta(sala);
  sala.posicions[rol] = { x, z, sala: sala_nom, fent: fent || null, quan: Date.now() };
  nit.onSoc(sala.partida, rol, x, z, sala_nom, Date.now(), alt);
}

/**
 * On és algú de debò, segons el servidor.
 *
 * Les accions (mirar, curar, agafar una pistola) han de passar per aquí i no pel
 * que digui el client al moment de l'acció: si el client pot dir «sóc al
 * llit» quan vol, es pot curar mig hospital sense moure's, i la foto de la
 * reunió —que es fa amb aquesta mateixa posició— deixa de voler dir res.
 *
 * El client va dient on és cada mig segon, de manera que mentir aquí també
 * et mou al mapa de la reunió: la trampa es veu.
 */
function onEs(sala, rol) {
  const c = sala.caps[rol];
  if (c) return { x: c.x, z: c.z };
  const p = sala.posicions[rol];
  return p ? { x: p.x, z: p.z } : null;
}

/** Torna a jugar amb la mateixa gent i una nit nova. */
function reinicia(sala) {
  paraBatec(sala);
  const jugadors = sala.jugadors;
  const nova = nit.creaPartida({ llavor: Date.now(), segons_nit: sala.partida.segons_nit });
  sala.partida = nova;
  sala.jugadors = jugadors;
  sala.caps = {};
  sala.xat = [];
  sala.posicions = {};
  return sala;
}

function llista() {
  return [...sales.values()].map((s) => ({
    codi: s.codi,
    estat: s.partida.fase,
    fase: s.partida.fase,
    nit: s.partida.nit,
    ronda: s.partida.nit,
    persones: Object.keys(s.jugadors).length,
  }));
}

module.exports = {
  crea, carrega, uneix, surt, comenca, vista, parla, onSoc, onEs, adorm, desperta,
  reinicia, llista, qui, sales, BATEC,
};
