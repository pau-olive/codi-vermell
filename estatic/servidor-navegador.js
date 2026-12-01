/* ==========================================================================
   CODI VERMELL — EL SERVIDOR DINS DEL NAVEGADOR (demo de GitHub Pages)
   --------------------------------------------------------------------------
   GitHub Pages només serveix fitxers. Perquè la demo sigui el joc de debò i
   no una imitació, aquest fitxer empaqueta `server/` tal com és (les mateixes
   regles, bots, zombis i situacions) i intercepta `fetch('/api/...')`: cada
   petició va a la mateixa taula de rutes de `server/index.js`, amb una petició
   i una resposta fetes a mida en comptes de les de `http`.

   Diferències amb el servidor de Node: una sola persona per partida (els altres
   tres càrrecs els juga la màquina), sempre en mode local (cap model de
   llenguatge) i la veu en off la posa el `speechSynthesis` del navegador.
   ========================================================================== */
const { RUTES } = require('../server/index.js');

const fetchOriginal = window.fetch.bind(window);

function resposta(status, cos, capçaleres = {}) {
  const buit = status === 204 || status === 304;
  return new Response(buit ? null : cos, { status, headers: capçaleres });
}

window.fetch = async function fetchAmbServidor(input, init = {}) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, location.href);
  const i = url.pathname.indexOf('/api/');
  if (url.origin !== location.origin || i < 0) return fetchOriginal(input, init);

  const metode = String(init.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
  const clau = `${metode} ${url.pathname.slice(i)}`;
  const ruta = RUTES[clau];
  if (!ruta) return resposta(404, JSON.stringify({ error: 'ruta no trobada' }), { 'Content-Type': 'application/json' });

  const cos = init.body == null ? '' : String(init.body);
  return new Promise((resolve) => {
    const req = {
      method: metode,
      url: url.pathname + url.search,
      headers: { host: location.host },
      on(event, cb) {
        if (event === 'data' && cos) setTimeout(() => cb(cos));
        if (event === 'end') setTimeout(cb);
        return req;
      },
      destroy() {},
    };
    let status = 200;
    let capçaleres = {};
    const res = {
      writeHead(s, h) { status = s; capçaleres = h || {}; return res; },
      setHeader(k, v) { capçaleres[k] = v; },
      end(dades) { resolve(resposta(status, dades == null ? null : dades, capçaleres)); },
    };
    Promise.resolve()
      .then(() => ruta(req, res, Object.fromEntries(url.searchParams)))
      .catch((e) => {
        console.error('[api local]', clau, e);
        resolve(resposta(500, JSON.stringify({ error: 'error intern', detall: String(e.message || e) }), { 'Content-Type': 'application/json' }));
      });
  });
};

window.CV_SERVIDOR_AL_NAVEGADOR = true;
