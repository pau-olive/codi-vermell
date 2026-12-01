/**
 * CODI VERMELL — Servidor.
 *
 * HTTP amb els mòduls natius de Node: zero dependències de producció, de manera
 * que el projecte arrenca amb `node server/index.js` sense `npm install` i
 * sense accés a internet. Serveix la interfície de `public/` i una API JSON.
 *
 * Variables d'entorn: vegeu `.env.example`.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

// `.env` s'ha de carregar ABANS que llm.js llegeixi el model configurat.
require('./carrega-env')();

const partides = require('./partides');
const sales = require('./sales');
const nitRegles = require('./nit');
const objectes = require('./objectes');
const situacionsNit = require('./situacions-nit');

/** Qui és humà, on és cadascú i quins bots hi ha: el que necessiten les situacions. */
function ctxSituacions(sala) {
  return {
    humans: nitRegles.ROLS.filter((r) => sala.jugadors[r]),
    pos: (r) => sales.onEs(sala, r),
    caps: Object.values(sala.caps),
  };
}
const agents = require('./agents');
const llm = require('./llm');
const escenari = require('./escenari');

const PORT = Number(process.env.CV_PORT || 4310);
const HOST = process.env.CV_HOST || '0.0.0.0';
const DIR_PUBLIC = path.join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  // Les veus del tutorial s'anaven servint com a `application/octet-stream`:
  // Safari i algun Chromium es neguen a reproduir àudio sense un tipus d'àudio
  // declarat, i en Quim es quedava mut sense que res ho digués.
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

function json(res, codi, dades) {
  const cos = JSON.stringify(dades);
  res.writeHead(codi, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(cos);
}

function llegeixCos(req) {
  return new Promise((resolve) => {
    let dades = '';
    req.on('data', (c) => {
      dades += c;
      if (dades.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(dades ? JSON.parse(dades) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function serveixEstatic(req, res, ruta) {
  let rel = decodeURIComponent(ruta);
  // L'arrel porta al joc nou.
  //
  // El joc antic (quatre càrrecs votant decisions amb sis indicadors) es
  // queda servit a `/vell.html` i les seves rutes `/api/partida...` segueixen
  // funcionant: és el que descriuen el dossier i el vídeo de l'entrega, i no
  // es llença fins que estiguin refets.
  if (rel === '/' || rel === '') rel = '/nit.html';
  if (rel === '/vell.html') rel = '/index.html';
  const fitxer = path.normalize(path.join(DIR_PUBLIC, rel));
  if (!fitxer.startsWith(DIR_PUBLIC)) {
    res.writeHead(403).end('prohibit');
    return;
  }
  fs.readFile(fitxer, (err, cos) => {
    if (err) {
      // SPA: qualsevol ruta desconeguda cau a l'índex.
      fs.readFile(path.join(DIR_PUBLIC, 'index.html'), (e2, idx) => {
        if (e2) res.writeHead(404).end('no trobat');
        else res.writeHead(200, { 'Content-Type': MIME['.html'] }).end(idx);
      });
      return;
    }
    const ext = path.extname(fitxer).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=60',
    });
    res.end(cos);
  });
}

/** Resol la fase automàticament si tothom està llest o s'ha esgotat el temps. */
async function potserResol(p) {
  if (p.estat_sala !== 'decisio') return;
  if (partides.totsLlestos(p)) return partides.resol(p, 'tothom llest');
  if (partides.tempsEsgotat(p)) return partides.resol(p, 'temps esgotat');
}

const RUTES = {
  'GET /api/salut': async (req, res) => {
    json(res, 200, {
      ok: true,
      versio: require('../package.json').version,
      model: llm.estat(),
      partides_actives: partides.llista().length,
      segons_per_fase: partides.SEGONS_PER_FASE,
    });
  },

  'GET /api/escenari': async (req, res) => {
    json(res, 200, {
      univers: escenari.UNIVERS,
      rols: Object.values(escenari.ROLS).map((r) => ({
        id: r.id,
        nom: r.nom,
        persona: r.persona,
        triatge: r.triatge,
        lema: r.lema,
        responsabilitat: r.responsabilitat,
        objectiu_public: r.objectiu_public,
      })),
      fases: escenari.FASES.map((f) => ({ id: f.id, num: f.num, hora: f.hora, codi: f.codi, titol: f.titol })),
      dificultats: Object.values(escenari.DIFICULTATS).map((d) => ({
        id: d.id,
        nom: d.nom,
        descripcio: d.descripcio,
      })),
      llindars: escenari.LLINDARS,
    });
  },

  'GET /api/agents': async (req, res) => json(res, 200, agents.estatAgents()),

  'POST /api/partida': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.crea({
      segons_per_fase: cos.segons_per_fase,
      dificultat: cos.dificultat,
    });
    json(res, 201, { codi: p.codi, dificultat: p.dificultat });
  },

  'GET /api/partida': async (req, res, q) => {
    const p = partides.carrega((q.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    await potserResol(p);
    json(res, 200, q.rol ? partides.vista(p, q.rol) : partides.vistaPublica(p));
  },

  'POST /api/partida/uneix': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const r = partides.uneix(p, cos.rol, cos.nom);
    if (r.error) return json(res, 409, r);
    json(res, 200, partides.vista(p, cos.rol));
  },

  'POST /api/partida/surt': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    json(res, 200, partides.surt(p, cos.rol));
  },

  'POST /api/partida/comenca': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    if (p.estat_sala !== 'vestidor') return json(res, 409, { error: 'la partida ja ha començat' });
    await partides.comenca(p);
    json(res, 200, partides.vista(p, cos.rol));
  },

  'POST /api/partida/decideix': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const r = partides.decideix(p, cos.rol, cos);
    if (r.error) return json(res, 400, r);
    json(res, 200, partides.vista(p, cos.rol));
  },

  'POST /api/partida/llest': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const r = partides.llest(p, cos.rol, cos.valor !== false);
    if (r.error) return json(res, 400, r);
    await potserResol(p);
    json(res, 200, partides.vista(p, cos.rol));
  },

  'POST /api/partida/resol': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    await partides.resol(p, 'forçat per l’amfitrió');
    json(res, 200, partides.vista(p, cos.rol));
  },

  'POST /api/partida/seguent': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    await partides.seguent(p);
    json(res, 200, partides.vista(p, cos.rol));
  },

  'POST /api/partida/consulta': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const r = await partides.consulta(p, cos.rol, cos.pregunta);
    if (r.error) return json(res, 400, r);
    json(res, 200, r);
  },

  'POST /api/partida/habilitat': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const r = partides.usaHabilitat(p, cos.rol);
    if (r.error) return json(res, 409, r);
    json(res, 200, { ...r, vista: partides.vista(p, cos.rol) });
  },

  'POST /api/partida/parla': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const r = partides.parla(p, cos.rol, cos.text);
    if (r.error) return json(res, 400, r);
    json(res, 200, { ok: true, xat: (p.xat || []).slice(-40) });
  },

  'POST /api/partida/reinicia': async (req, res) => {
    const cos = await llegeixCos(req);
    const p = partides.carrega((cos.codi || '').toUpperCase());
    if (!p) return json(res, 404, { error: 'partida no trobada' });
    const nova = await partides.reinicia(p, { mantenir_jugadors: cos.mantenir_jugadors !== false });
    json(res, 200, partides.vista(nova, cos.rol));
  },

  /* ==================================================================
     EL JOC NOU: la nit de l'hospital.
     ==================================================================
     Rutes a part de les del joc antic: no es trepitgen, i així el que ja
     funcionava segueix funcionant mentre el nou es fa. */

  'POST /api/nit': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.crea(cos || {});
    json(res, 200, { codi: sala.codi });
  },

  'GET /api/nit': async (req, res, q) => {
    // El router dona els paràmetres com un objecte pla, no com a
    // URLSearchParams: `q.codi`, no `q.get('codi')`.
    const sala = sales.carrega(q.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    json(res, 200, sales.vista(sala, q.rol));
  },

  'POST /api/nit/uneix': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    const r = sales.uneix(sala, cos.rol, cos.nom);
    if (r.error) return json(res, 409, r);
    json(res, 200, sales.vista(sala, cos.rol));
  },

  'POST /api/nit/surt': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    const r = sales.surt(sala, cos.rol);
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/comenca': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.comenca(sala);
    json(res, 200, sales.vista(sala, cos.rol));
  },

  'POST /api/nit/mira': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    // La posició la posa el servidor, no el navegador (vegeu `sales.onEs`).
    const r = nitRegles.mira(sala.partida, cos.rol, cos.ferit, sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z });
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/cura': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    // La posició la posa el servidor, no el navegador (vegeu `sales.onEs`).
    const r = nitRegles.cura(sala.partida, cos.rol, cos.ferit, sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z });
    json(res, r.error ? 409 : 200, r);
  },

  'GET /api/objectes': async (req, res) => json(res, 200, objectes.cataleg()),

  'POST /api/nit/agafa-objecte': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const pos = sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z };
    const r = objectes.agafa(sala.partida, cos.rol, cos.id, pos, cos.canvia || null);
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/usa-objecte': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const pos = sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z };
    const r = objectes.usa(sala.partida, cos.rol, cos.tipus, cos.objectiu || null, { pos });
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/llanca-objecte': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const pos = sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z };
    const r = objectes.llanca(sala.partida, cos.rol, cos.tipus, { dx: Number(cos.dx), dz: Number(cos.dz), fuerza: Number(cos.fuerza) }, pos);
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/deixa-objecte': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const pos = sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z };
    const r = objectes.deixa(sala.partida, cos.rol, cos.tipus, pos);
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/agafa-pistola': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = nitRegles.agafaPistola(sala.partida, cos.rol, cos.id, sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z });
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/dispara': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = nitRegles.dispara(sala.partida, cos.rol, { dx: Number(cos.dx), dz: Number(cos.dz) }, sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z });
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/infeccio/neteja': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = require('./infeccio').neteja(sala.partida, cos.rol, sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z });
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/infeccio/sella': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = require('./infeccio').sella(sala.partida, cos.rol, sales.onEs(sala, cos.rol) || { x: cos.x, z: cos.z });
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/habilitat': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = nitRegles.habilitat(sala.partida, cos.rol);
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/segueix': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = nitRegles.segueix(sala.partida);
    json(res, r.error ? 409 : 200, r.error ? r : { ...r, vista: sales.vista(sala, cos.rol) });
  },

  /* Situacions de la nit i minijocs cooperatius (server/situacions-nit.js). */
  'POST /api/nit/minijoc/obre': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = situacionsNit.obre(sala.partida, cos.rol, cos, ctxSituacions(sala));
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/minijoc/msg': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = situacionsNit.msg(sala.partida, cos.rol, cos);
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/minijoc/resultat': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = situacionsNit.resultat(sala.partida, cos.rol, cos);
    json(res, r.error ? 409 : 200, r.error ? r : { ...r, vista: sales.vista(sala, cos.rol) });
  },

  'POST /api/nit/minijoc/bot': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.desperta(sala);
    const r = situacionsNit.demanaBot(sala.partida, cos.rol, cos, ctxSituacions(sala));
    json(res, r.error ? 409 : 200, r);
  },

  'POST /api/nit/onsoc': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.onSoc(sala, cos.rol, cos.x, cos.z, cos.sala, cos.fent, cos.alt);
    json(res, 200, { ok: true });
  },

  'POST /api/nit/parla': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    const r = sales.parla(sala, cos.rol, cos.text);
    json(res, r.error ? 400 : 200, r);
  },

  'POST /api/nit/reinicia': async (req, res) => {
    const cos = await llegeixCos(req);
    const sala = sales.carrega(cos.codi);
    if (!sala) return json(res, 404, { error: 'sala no trobada' });
    sales.reinicia(sala);
    json(res, 200, sales.vista(sala, cos.rol));
  },

  /* Veu en off del text de la cinemàtica (edge-tts, amb memòria). 204 = que el navegador ho llegeixi. */
  'POST /api/veu': async (req, res) => {
    const cos = await llegeixCos(req);
    const f = await require('./tts').sintetitza(cos.text);
    if (!f) { res.writeHead(204, { 'Cache-Control': 'no-store' }).end(); return; }
    fs.readFile(f, (err, mp3) => {
      if (err) { res.writeHead(204).end(); return; }
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' }).end(mp3);
    });
  },

  'GET /api/nits': async (req, res) => json(res, 200, sales.llista()),

  'GET /api/partides': async (req, res) => json(res, 200, partides.llista()),
};

const servidor = http.createServer(async (req, res) => {
  // WHATWG URL en comptes de `url.parse()`: el segon està desaconsellat des de
  // Node 22 i omplia la consola d'avisos a cada petició.
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const clau = `${req.method} ${u.pathname}`;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (RUTES[clau]) {
    try {
      return await RUTES[clau](req, res, Object.fromEntries(u.searchParams));
    } catch (e) {
      console.error('[api]', clau, e);
      return json(res, 500, { error: 'error intern', detall: String(e.message || e) });
    }
  }

  if (u.pathname.startsWith('/api/')) return json(res, 404, { error: 'ruta no trobada' });
  return serveixEstatic(req, res, u.pathname);
});

if (require.main === module) {
  servidor.listen(PORT, HOST, () => {
    const estat = llm.estat();
    console.log('');
    console.log('  ╔══════════════════════════════════════════════╗');
    console.log('  ║   CODI VERMELL — simulació de crisi           ║');
    console.log('  ╚══════════════════════════════════════════════╝');
    console.log(`  Interfície:  http://localhost:${PORT}`);
    console.log(`  Mode IA:     ${estat.mode === 'ia' ? 'OpenRouter · ' + estat.model_principal : 'banc local (sense xarxa)'}`);
    if (estat.mode === 'ia' && estat.models_reserva.length) {
      console.log(`  Reserva:     ${estat.models_reserva.join(', ')}`);
    }
    console.log(`  Temps/fase:  ${partides.SEGONS_PER_FASE}s`);
    console.log('');
  });
}

module.exports = { servidor, PORT, RUTES };
