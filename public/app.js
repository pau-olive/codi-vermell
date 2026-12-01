/* ==========================================================================
   CODI VERMELL — client
   --------------------------------------------------------------------------
   JavaScript sense dependències ni pas de compilació: el navegador carrega
   aquest fitxer tal com està. Es manté un estat local mínim i es dibuixa tot
   a partir de la vista que retorna el servidor, que ja ve filtrada pel rol
   (el client MAI rep la informació privada dels altres: l'asimetria es fa
   complir al servidor, no amagant coses amb CSS).

   Sincronització per sondeig cada 1,2 s. S'ha triat sondeig i no websockets
   a propòsit: amb quatre clients a la mateixa aula és més que suficient i té
   molts menys modes de fallada el dia de la defensa.
   ========================================================================== */

import { Joc3D } from './joc3d.js';
import { Intro } from './intro.js';
import { Cinematica } from './cinematica.js';

const API = {
  async get(ruta) {
    const r = await fetch(ruta, { cache: 'no-store' });
    if (!r.ok) throw Object.assign(new Error('error ' + r.status), { dades: await r.json().catch(() => ({})) });
    return r.json();
  },
  async post(ruta, cos) {
    const r = await fetch(ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cos || {}),
    });
    const dades = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(dades.error || 'error ' + r.status), { dades });
    return dades;
  },
};

const S = {
  pantalla: 'portada', // portada | vestidor | partida
  codi: null,
  rol: null,
  nom: '',
  escenari: null,
  vista: null,
  vistaAnterior: null,
  error: null,
  treballant: false,
  sondeig: null,
  pregunta: '',
  espectador: false,
  joc: null, // la partida en primera persona
  dificultat: 'normal', // com juguen els companys que porta la màquina
};

const $ = (sel, dins = document) => dins.querySelector(sel);
const app = () => document.getElementById('app');

function esc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

/* ---------------------------------------------------------------- memòria */

function desaSessio() {
  try {
    localStorage.setItem('codi-vermell', JSON.stringify({ codi: S.codi, rol: S.rol, nom: S.nom }));
  } catch {
    /* navegació privada: la partida funciona igual, només no es recorda */
  }
}
/** Llegeix la sessió desada. NO toca l'estat: qui crida decideix què en fa. */
function recuperaSessio() {
  try {
    return JSON.parse(localStorage.getItem('codi-vermell') || '{}');
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ indicadors */

const INDICADORS = [
  { clau: 'critics', nom: 'crítics', max: 20, invers: true },
  { clau: 'morts', nom: 'defuncions', max: 6, invers: true },
  { clau: 'equip', nom: 'equip', max: 100 },
  { clau: 'estoc', nom: 'recursos', max: 100 },
  { clau: 'reputacio', nom: 'reputació', max: 100 },
  { clau: 'confianca', nom: 'confiança', max: 100 },
];

function nivell(ind, valor) {
  const pct = ind.invers ? 100 - (valor / ind.max) * 100 : valor;
  if (pct <= 18) return 'critic';
  if (pct <= 40) return 'baix';
  return 'ok';
}

function riscGlobal(e) {
  if (!e) return 'baix';
  const mal =
    (e.equip <= 30 ? 1 : 0) +
    (e.estoc <= 25 ? 1 : 0) +
    (e.reputacio <= 35 ? 1 : 0) +
    (e.critics >= 10 ? 1 : 0) +
    (e.morts >= 2 ? 1 : 0);
  return ['baix', 'mig', 'alt', 'critic', 'critic', 'critic'][mal];
}

/* ------------------------------------------------------------------ parts */

function tiraECG(risc) {
  return `
    <div class="ecg" data-risc="${risc}" aria-hidden="true">
      <svg viewBox="0 0 190 64" preserveAspectRatio="none">
        <path class="traç" d="M0 40 H28 l5 -3 4 1 6 -24 7 44 6 -20 5 2 H88 l6 -3 4 1 6 -24 7 44 6 -20 5 2 H146 l6 -3 4 1 6 -24 7 44 6 -20 5 2 H190" />
      </svg>
    </div>`;
}

function barraIndicadors(estat, anterior, destacat) {
  return `<div class="indicadors">${INDICADORS.map((ind) => {
    const v = estat[ind.clau] ?? 0;
    const prev = anterior ? anterior[ind.clau] : null;
    const d = prev == null ? 0 : v - prev;
    const niv = nivell(ind, v);
    const pct = Math.max(2, Math.min(100, ind.invers ? 100 - (v / ind.max) * 100 : v));
    const bo = ind.invers ? d < 0 : d > 0;
    return `
      <div class="indicador${destacat === ind.clau ? ' destacat' : ''}" data-nivell="${niv}" data-clau="${ind.clau}">
        <div class="nom">${ind.nom}</div>
        <div class="valor">${v}${d !== 0 ? `<span class="delta ${bo ? 'puja' : 'baixa'}">${d > 0 ? '+' : ''}${d}</span>` : ''}</div>
        <div class="barreta"><i style="width:${pct}%"></i></div>
      </div>`;
  }).join('')}</div>`;
}

function distintiuOrigen(origen) {
  return origen === 'ia'
    ? '<span class="distintiu ia">Generat per agent d’IA</span>'
    : '<span class="distintiu local">Banc local (sense xarxa)</span>';
}


/* ----------------------------------------------------- fitxes dels càrrecs */

/**
 * El que es veu a la tria de personatge. Res d'això decideix el joc: és per
 * saber, abans de triar, què faràs i on seràs. El secret s'insinua però no
 * es diu: descobrir-lo ja és part de la partida.
 */
const FITXES = {
  direccio: {
    on: 'Urgències i quiròfan',
    fas: 'Decideixes qui s’opera i qui espera',
    secret: 'Saps alguna cosa del cirurgià de guàrdia que no hauries de callar',
    tens: 'Mous vides i defuncions més que ningú',
  },
  infermeria: {
    on: 'Control d’infermeria',
    fas: 'Reparteixes el personal i els descansos',
    secret: 'Saps quanta gent tens de debò aquesta nit',
    tens: 'El teu equip amplifica o esmorteeix tot el que fan els altres',
  },
  logistica: {
    on: 'Magatzem i farmàcia',
    fas: 'Controles estoc, compres i trasllats',
    secret: 'Has comptat una cosa i no quadra amb el que diu el paper',
    tens: 'El que no hi ha, ningú el pot repartir',
  },
  comunicacio: {
    on: 'Entrada i sala d’espera',
    fas: 'Gestiones premsa, famílies i el relat',
    secret: 'Ja circula alguna cosa a fora que els altres no han vist',
    tens: 'Pots protegir o cremar la resta de càrrecs',
  },
};

/** Silueta de cada càrrec, amb el color del seu codi de triatge. */
function avatar(rol, color) {
  const barret = {
    direccio: '<path d="M14 20h20v3H14z" fill="#e8eeec"/><path d="M22 14h4v12h-4z" fill="#e8eeec"/><path d="M18 18h12v4H18z" fill="#e8eeec"/>',
    infermeria: '<path d="M16 19h16v4H16z" fill="#e8eeec"/>',
    logistica: '<path d="M14 21h20v3H14zM17 16h14v5H17z" fill="#cfae3a"/>',
    comunicacio: '<rect x="30" y="16" width="4" height="10" rx="2" fill="#e8eeec"/><circle cx="32" cy="14" r="3" fill="#e8eeec"/>',
  }[rol] || '';
  return `<svg viewBox="0 0 48 56" class="avatar" aria-hidden="true">
    <path d="M6 56c0-11 8-18 18-18s18 7 18 18z" fill="${color}"/>
    <circle cx="24" cy="27" r="11" fill="#e8d9c5"/>
    <circle cx="20" cy="27" r="1.8" fill="#2a2420"/>
    <circle cx="28" cy="27" r="1.8" fill="#2a2420"/>
    <path d="M20.5 33q3.5 2.2 7 0" stroke="#2a2420" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    ${barret}
  </svg>`;
}

/* ================================================================ PORTADA */

function pintaPortada() {
  const u = S.escenari?.univers;
  const rols = S.escenari?.rols || [];
  app().innerHTML = `
    <div class="portada">
      <section class="portada-esq">
        <div class="marca">
          <h1 class="marca-codi"><span>CODI</span><span>VERMELL</span></h1>
          <p class="marca-lloc">${esc(u?.subtitol || '')}</p>
          <p class="marca-sinopsi serif">${esc(u?.sinopsi || '')}</p>
        </div>
        <div class="portada-peu">
          <div><strong>4</strong><span class="etiqueta">rols</span></div>
          <div><strong>5</strong><span class="etiqueta">fases</span></div>
          <div><strong>5</strong><span class="etiqueta">agents d’IA</span></div>
          <div><strong>12′</strong><span class="etiqueta">partida</span></div>
        </div>
      </section>

      <section class="portada-dre">
        <div>
          <span class="etiqueta">Els quatre caps de guàrdia</span>
          <div class="graella-rols" style="margin-top:10px">
            ${rols
              .map(
                (r) => `
              <div class="fitxa-rol" data-triatge="${r.triatge}">
                <div class="barra"></div>
                <div><h3>${esc(r.nom)}</h3><p>${esc(r.lema)}</p></div>
                <div class="estat-rol">${esc(r.triatge)}</div>
              </div>`,
              )
              .join('')}
          </div>
        </div>

        <hr class="fi" />

        <div class="camp">
          <label class="etiqueta" for="nom">El teu nom</label>
          <input id="nom" type="text" placeholder="Com et diuen a la sala" value="${esc(S.nom)}" maxlength="24" />
        </div>

        <div class="camp">
          <label class="etiqueta">Com volràs els companys que porta la màquina</label>
          <div class="tria-dificultat" id="dificultats">
            ${(S.escenari?.dificultats || [])
              .map(
                (d) => `<button type="button" data-dif="${d.id}" class="${(S.dificultat || 'normal') === d.id ? 'triada' : ''}">
                  <b>${esc(d.nom)}</b><span>${esc(d.descripcio)}</span>
                </button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="fila">
          <button class="boto" id="btn-crear">Obrir una sala nova</button>
        </div>

        <div class="camp">
          <label class="etiqueta" for="codi">O entra en una sala existent</label>
          <div class="fila">
            <input id="codi" type="text" placeholder="CODI" maxlength="4" style="max-width:150px;text-transform:uppercase;letter-spacing:.3em" />
            <button class="boto fantasma" id="btn-entrar">Entrar</button>
          </div>
        </div>

        ${
          S.anterior
            ? `<button class="boto fantasma" id="btn-tornar" style="border-color:var(--fosfor);color:var(--fosfor)">
                 Tornar a la sala ${esc(S.anterior.codi)}
               </button>`
            : ''
        }
        ${S.error ? `<div class="avis">${esc(S.error)}</div>` : ''}
        <p style="color:var(--tinta-3);font-size:.78rem;margin:0">
          Es pot jugar amb 1 a 4 persones: els rols que quedin buits els juga un agent d’IA
          amb el seu propi objectiu privat.
        </p>
      </section>
    </div>`;

  document.querySelectorAll('[data-dif]').forEach((b) => {
    b.onclick = () => {
      S.dificultat = b.dataset.dif;
      // Només es marca la tria. Abans es repintava la pantalla sencera, i
      // això destruïa i tornava a crear tots els botons: qui cliqués la
      // dificultat i de seguida «Obrir una sala» es trobava el botó canviat
      // sota el dit.
      document
        .querySelectorAll('[data-dif]')
        .forEach((x) => x.classList.toggle('triada', x === b));
    };
  });

  $('#btn-crear').onclick = async () => {
    S.nom = $('#nom').value.trim();
    try {
      const r = await API.post('/api/partida', { dificultat: S.dificultat || 'normal' });
      S.codi = r.codi;
      S.error = null;
      desaSessio();
      await refresca();
      S.pantalla = 'vestidor';
      pinta();
      arrencaSondeig();
    } catch (e) {
      S.error = 'No s’ha pogut obrir la sala: ' + e.message;
      pinta();
    }
  };

  $('#btn-entrar').onclick = async () => {
    S.nom = $('#nom').value.trim();
    const codi = $('#codi').value.trim().toUpperCase();
    if (codi.length !== 4) {
      S.error = 'El codi de sala té 4 lletres.';
      return pinta();
    }
    S.codi = codi;
    try {
      await refresca();
      S.error = null;
      S.pantalla = 'vestidor';
      desaSessio();
      pinta();
      arrencaSondeig();
    } catch {
      S.error = 'No existeix cap sala amb el codi ' + codi + '.';
      S.codi = null;
      pinta();
    }
  };

  const tornar = $('#btn-tornar');
  if (tornar) {
    tornar.onclick = async () => {
      S.codi = S.anterior.codi;
      S.rol = S.anterior.rol || null;
      try {
        await refresca();
        S.pantalla = 'vestidor';
        pinta();
        arrencaSondeig();
      } catch {
        S.anterior = null;
        S.codi = null;
        S.error = 'Aquella sala ja no existeix.';
        pinta();
      }
    };
  }

  $('#codi').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#btn-entrar').click();
  });
}

/* =============================================================== VESTIDOR */

function pintaVestidor() {
  // Si les normes són obertes, hi són: el refresc no te les ha de tancar.
  if (S.normesObertes && S.rol) return pintaNormes();

  // La primera vegada de totes, la cinemàtica. Dos minuts d'hospital de nit
  // explicant la història, qui ets i què hauràs de fer. Va abans que res:
  // ningú ha de triar un càrrec sense saber a què juga.
  if (!Cinematica.jaVista() && !S.cineOberta) {
    S.cineOberta = true;
    new Cinematica(app(), {
      so: S.so,
      quanAcabi: () => {
        S.cineOberta = false;
        pinta();
      },
    });
    return;
  }

  // Després, les pantalles de l'intro: el mateix, resumit i per llegir.
  if (!Intro.jaVista() && !S.introOberta) {
    S.introOberta = true;
    new Intro(app(), S.rol, () => {
      S.introOberta = false;
      pinta();
    });
    return;
  }
  const v = S.vista;
  const jug = v.jugadors;
  const ocupats = Object.values(jug).filter((j) => j.ocupat).length;
  const triat = S.rol ? jug[S.rol] : null;

  app().innerHTML = `
    <div class="tria">
      <header class="tria-cap">
        <div>
          <span class="etiqueta">Sala ${esc(v.codi)} · ${ocupats} ${ocupats === 1 ? 'persona' : 'persones'}</span>
          <h1>TRIA EL TEU CÀRREC</h1>
        </div>
        <div class="camp" style="max-width:230px">
          <label class="etiqueta" for="nom2">El teu nom</label>
          <input id="nom2" type="text" value="${esc(S.nom)}" maxlength="24" placeholder="Com et diuen" />
        </div>
      </header>

      <div class="graella-tria">
        ${Object.entries(jug)
          .map(([id, j]) => {
            const f = FITXES[id] || {};
            const meu = S.rol === id;
            const blocat = j.ocupat && !meu;
            const color = { vermell: '#ff4d5e', taronja: '#ff8a3d', groc: '#ffd23f', verd: '#3ddc97' }[j.triatge];
            return `
            <button class="carta${meu ? ' meva' : ''}" data-rol="${id}" ${blocat ? 'disabled' : ''} style="--c:${color}">
              <div class="carta-dalt">${avatar(id, color)}</div>
              <h3>${esc(j.nom)}</h3>
              <div class="estat-carta">${meu ? 'ETS TU' : j.ocupat ? esc(j.nom_jugador || 'ocupat') : 'LLIURE'}</div>
              <dl>
                <dt>On ets</dt><dd>${esc(f.on || '')}</dd>
                <dt>Què fas</dt><dd>${esc(f.fas || '')}</dd>
                <dt>Només tu saps</dt><dd>${esc(f.secret || '')}</dd>
              </dl>
            </button>`;
          })
          .join('')}
      </div>

      <footer class="tria-peu">
        ${
          S.anterior
            ? `<button class="boto fantasma" id="btn-tornar" style="border-color:var(--fosfor);color:var(--fosfor)">
                 Tornar a la sala ${esc(S.anterior.codi)}
               </button>`
            : ''
        }
        ${S.error ? `<div class="avis">${esc(S.error)}</div>` : ''}
        <div class="fila">
          <button class="boto" id="btn-normes" ${S.treballant ? 'disabled' : ''}>
            ${S.treballant ? 'Obrint la nit…' : triat ? 'Continuar' : 'Jugar sense càrrec (espectador)'}
          </button>
          <button class="boto fantasma" id="btn-sortir">Sortir</button>
        </div>
        <p>Els càrrecs que quedin lliures els juga un agent d’IA amb el seu propi objectiu.</p>
      </footer>
    </div>`;

  document.querySelectorAll('.carta[data-rol]').forEach((b) => {
    b.onclick = async () => {
      S.nom = $('#nom2').value.trim();
      try {
        await API.post('/api/partida/uneix', { codi: S.codi, rol: b.dataset.rol, nom: S.nom || null });
        S.rol = b.dataset.rol;
        S.error = null;
        desaSessio();
        await refresca();
        pinta();
      } catch (e) {
        S.error = e.message;
        pinta();
      }
    };
  });

  $('#btn-normes').onclick = () => pintaNormes();
  $('#btn-sortir').onclick = async () => {
    if (S.rol) await API.post('/api/partida/surt', { codi: S.codi, rol: S.rol }).catch(() => {});
    S.codi = null;
    S.rol = null;
    S.vista = null;
    S.anterior = null;
    S.pantalla = 'portada';
    atura();
    try {
      localStorage.removeItem('codi-vermell');
    } catch {
      /* res */
    }
    pinta();
  };
}

/**
 * Les normes, abans d'entrar.
 *
 * Quatre regles i prou. Si cal llegir més que això per entendre un joc, el
 * problema no és del jugador.
 */
function pintaNormes() {
  // Queda apuntat que les normes són obertes.
  //
  // Sense això, el refresc periòdic de la sala tornava a pintar la tria de
  // càrrec i et tirava fora de les normes a mitja lectura —i amb quatre
  // persones entrant, passava cada pocs segons. Es va veure a la prova de
  // quatre dispositius alhora, que es quedava encallada just aquí.
  S.normesObertes = true;
  const color = S.rol
    ? { direccio: '#ff4d5e', infermeria: '#ff8a3d', logistica: '#ffd23f', comunicacio: '#3ddc97' }[S.rol]
    : '#3ddc97';
  app().innerHTML = `
    <div class="normes">
      <span class="etiqueta">Abans de començar</span>
      <h1>QUATRE NORMES</h1>
      <ol>
        <li><i>①</i><div><b>Cadascú sap coses diferents</b><p>Busca-les per l’hospital. Les teves llums són del teu color.</p></div></li>
        <li><i>②</i><div><b>Es vota en grup, s’actua sol</b><p>La pissarra decideix el que fa l’equip. La teva acció la fas a la teva zona.</p></div></li>
        <li><i>③</i><div><b>Compartir ajuda i costa</b><p>Puja l’eficàcia de tothom, però sovint va contra el teu objectiu personal.</p></div></li>
        <li><i>④</i><div><b>Cinc fases i s’acaba</b><p>De les 22:10 a les 06:00. El que decideixis ara condiciona el que podràs fer després.</p></div></li>
      </ol>
      <div class="controls-normes">
        <span><kbd>W A S D</kbd> moure’t</span>
        <span><kbd>ratolí</kbd> mirar</span>
        <span><kbd>E</kbd> interactuar i obrir portes</span>
        <span><kbd>TAB</kbd> mapa</span>
      </div>
      <div class="fila">
        <button class="boto" id="btn-comenca" style="background:${color};color:#06110d">Començar la nit</button>
        <button class="boto fantasma" id="btn-veure-cine">Tornar a veure la pel·lícula</button>
        <button class="boto fantasma" id="btn-veure-intro">De què va, en quatre pantalles</button>
        <button class="boto fantasma" id="btn-enrere">Tornar</button>
      </div>
    </div>`;

  $('#btn-enrere').onclick = () => {
    S.normesObertes = false;
    pinta();
  };
  $('#btn-veure-intro').onclick = () => new Intro(app(), S.rol, () => pintaNormes());
  const btnCine = $('#btn-veure-cine');
  if (btnCine) {
    btnCine.onclick = () =>
      new Cinematica(app(), { so: S.so, quanAcabi: () => pintaNormes() });
  }
  $('#btn-comenca').onclick = async () => {
    S.normesObertes = false;
    const b = $('#btn-comenca');
    b.disabled = true;
    b.textContent = 'Obrint la nit…';
    try {
      await API.post('/api/partida/comenca', { codi: S.codi, rol: S.rol });
      S.error = null;
    } catch (e) {
      // Si ja ha començat (un altre jugador l'ha obert), no és cap error.
      if (!/ja ha començat/i.test(e.message)) S.error = e.message;
    }
    await refresca();
    pinta();
  };
}

/* ================================================================ CAPÇAL */

function pintaCapcalera() {
  const v = S.vista;
  const f = v.fase;
  const seg = v.segons_restants;
  const urgent = seg != null && seg <= 20;
  return `
    <header class="capcalera">
      <div class="capcalera-dalt">
        <div class="rellotge">
          <span class="etiqueta">hora</span>
          <span class="hora">${esc(v.estat.hora)}</span>
        </div>
        <div class="fase-info">
          <span class="codi-fase">FASE ${f ? f.num : '—'}/${v.total_fases} · ${esc(f?.codi || '')}</span>
          <div class="titular">${esc(f?.titular || f?.titol || '')}</div>
        </div>
        ${tiraECG(riscGlobal(v.estat))}
        <div class="cronometre${urgent ? ' urgent' : ''}">
          <span class="etiqueta">${v.estat_sala === 'decisio' ? 'decisió' : v.estat_sala}</span>
          <span class="temps">${seg != null ? `${String(Math.floor(seg / 60)).padStart(2, '0')}:${String(seg % 60).padStart(2, '0')}` : '––:––'}</span>
        </div>
      </div>
      ${barraIndicadors(v.estat, S.vistaAnterior?.estat, f?.indicador_destacat)}
    </header>`;
}

/* ================================================================ DECISIÓ */

/**
 * La fase de decisió es juga en primera persona.
 *
 * El 2D es queda per a tot el que es llegeix amb calma —la portada, el
 * vestidor, la resolució i el final—, i el 3D per a tot el que es juga. No té
 * sentit llegir un informe caminant, ni votar mirant una llista quan pots
 * anar fins a la pissarra.
 */
function pintaDecisio() {
  const v = S.vista;
  if (!v.jo) {
    // Espectador: segueix la partida pel projector, sense jugar-hi.
    return pintaEspectador();
  }
  if (!S.joc) {
    S.joc = new Joc3D(app(), {
      decideix: async (canvi) => {
        await API.post('/api/partida/decideix', { codi: S.codi, rol: S.rol, ...canvi });
        await refresca();
        S.joc?.actualitza(S.vista);
      },
      llest: async () => {
        await API.post('/api/partida/llest', { codi: S.codi, rol: S.rol, valor: true }).catch(() => {});
        await refresca();
        S.joc?.actualitza(S.vista);
      },
      parla: async (text) => {
        await API.post('/api/partida/parla', { codi: S.codi, rol: S.rol, text }).catch(() => {});
        await refresca();
        S.joc?.actualitza(S.vista);
      },
      habilitat: async () => {
        const r = await API.post('/api/partida/habilitat', { codi: S.codi, rol: S.rol }).catch(
          (e) => ({ error: e?.message || 'no s’ha pogut fer servir' }),
        );
        await refresca();
        S.joc?.actualitza(S.vista);
        return r;
      },
      consulta: async (pregunta) => {
        await API.post('/api/partida/consulta', { codi: S.codi, rol: S.rol, pregunta }).catch(() => {});
        await refresca();
        S.joc?.actualitza(S.vista);
      },
    });
    S.joc.munta(v, S.rol);
  } else {
    S.joc.actualitza(v);
  }
}

/** Vista d'espectador: el briefing i l'estat, sense informació de ningú. */
function pintaEspectador() {
  const v = S.vista;
  const f = v.fase;
  app().innerHTML = `
    ${pintaCapcalera()}
    <div class="tauler">
      <div class="columna">
        <div class="bloc apareix briefing">
          <span class="etiqueta">Briefing · ${esc(f.hora)} · ${esc(f.titol)}</span>
          <h2>${esc(f.titular)}</h2>
          <p class="serif">${esc(f.briefing)}</p>
          <div style="margin-top:12px">${distintiuOrigen(f.origen_ia)}</div>
        </div>
        <div class="bloc"><div class="avis">Estàs en mode espectador: pots seguir la partida al projector, però no decidir.</div></div>
      </div>
      <aside class="columna lateral">
        <div class="bloc">
          <span class="etiqueta">A la sala</span>
          <div class="equip-sala">
            ${Object.entries(v.jugadors)
              .map(
                ([id, j]) => `
              <div class="membre" data-triatge="${j.triatge}">
                <div class="barra"></div>
                <div class="qui"><strong>${esc(j.nom)}</strong>
                  <span>${j.cobert_per_ia ? 'agent d’IA' : esc(j.nom_jugador || j.persona)}</span></div>
                <div class="senyal ${j.llest ? 'llest' : j.cobert_per_ia ? 'ia' : ''}">${j.llest ? 'llest' : j.cobert_per_ia ? 'IA' : 'decidint'}</div>
              </div>`,
              )
              .join('')}
          </div>
        </div>
        ${
          v.comparticions?.length
            ? `<div class="bloc"><span class="etiqueta">Sobre la taula</span>
                 <div class="taula-compartida">${v.comparticions
                   .map((c) => `<div class="compartit-item"><strong>${esc(c.carrec)}</strong><br />${esc(c.fet)}</div>`)
                   .join('')}</div></div>`
            : ''
        }
      </aside>
    </div>`;
}

function votsVisibles(opcioId) {
  // Durant la fase només es veuen els vots ja confirmats (senyal "llest"),
  // per no delatar qui està dubtant.
  const v = S.vista;
  const out = {};
  for (const [rol, j] of Object.entries(v.jugadors || {})) {
    if (j.llest && v.la_meva_eleccio && rol === S.rol && v.la_meva_eleccio.vot === opcioId) {
      out[rol] = j.triatge;
    }
  }
  return out;
}

function pintaTelefon(jo) {
  return `
    <div class="bloc">
      <span class="etiqueta">Telèfon exterior</span>
      <div class="telefon">
        <div class="qui">Central de Coordinació Sanitària · Carme Rigau</div>
        <div class="conversa" id="conversa">
          ${
            (jo.consultes || []).length
              ? jo.consultes
                  .map(
                    (c) => `
                <div class="missatge meu">${esc(c.pregunta)}</div>
                <div class="missatge seu">
                  <span class="to">${esc(c.to)}${c.origen_ia === 'local' ? ' · banc local' : ''}</span>
                  ${esc(c.resposta)}
                  ${c.dada ? `<span class="dada">▸ ${esc(c.dada)}</span>` : ''}
                </div>`,
                  )
                  .join('')
              : '<div class="missatge seu"><span class="to">en espera</span>Digues, que tinc cinc centres oberts.</div>'
          }
        </div>
        ${
          (jo.suggeriments_pnj || []).length && !(jo.consultes || []).length
            ? `<div class="suggeriments">${jo.suggeriments_pnj.map((s) => `<button data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>`
            : ''
        }
        <div class="camp">
          <textarea id="pregunta" rows="2" placeholder="Pregunta-li el que necessitis…" maxlength="300">${esc(S.pregunta)}</textarea>
        </div>
        <button class="boto fantasma" id="btn-truca" style="width:100%;margin-top:8px">Trucar</button>
      </div>
    </div>`;
}

function muntaTelefon() {
  const t = $('#btn-truca');
  if (!t) return;
  document.querySelectorAll('[data-sug]').forEach((b) => {
    b.onclick = () => {
      $('#pregunta').value = b.dataset.sug;
      t.click();
    };
  });
  const area = $('#pregunta');
  area.oninput = () => {
    S.pregunta = area.value;
  };
  t.onclick = async () => {
    const q = area.value.trim();
    if (!q) return;
    t.disabled = true;
    t.textContent = 'Truca…';
    S.pregunta = '';
    try {
      await API.post('/api/partida/consulta', { codi: S.codi, rol: S.rol, pregunta: q });
      await refresca();
      pinta();
      const c = $('#conversa');
      if (c) c.scrollTop = c.scrollHeight;
    } catch (e) {
      S.error = e.message;
      pinta();
    }
  };
}

async function decideix(canvi) {
  try {
    await API.post('/api/partida/decideix', { codi: S.codi, rol: S.rol, ...canvi });
    S.error = null;
    await refresca();
    pinta();
  } catch (e) {
    S.error = e.message;
    pinta();
  }
}

/* ============================================================== RESOLUCIÓ */

const NOM_ROL = {
  direccio: 'Direcció Mèdica',
  infermeria: 'Infermeria',
  logistica: 'Logística',
  comunicacio: 'Comunicació',
};

function pintaResolucio() {
  const v = S.vista;
  const r = v.resolucio;
  const a = r.estat_abans;
  const d = r.estat_despres;
  const ultima = v.fase_index + 1 >= v.total_fases;

  app().innerHTML = `
    ${pintaCapcalera()}
    <div class="resolucio">
      <div class="apareix">
        <span class="etiqueta">Fase ${r.num} resolta · ${esc(r.motiu_resolucio)}</span>
        <h2 class="resolucio-titular">${esc(r.titular)}</h2>
        <p class="serif">${esc(r.consequencia)}</p>
        <div style="margin-top:12px">${distintiuOrigen(r.origen_ia)}</div>
      </div>

      ${(() => {
        // UNA frase, no sis xifres.
        //
        // Sis caixes amb «+3 −14 −5 +1 …» no diuen si la nit va bé o
        // malament: diuen que hi ha sis números. Es calcula la mateixa nota
        // que es veu jugant i que mana al final, i es diu en paraules què ha
        // passat. Qui vulgui els sis números els té a un clic.
        const nota = (e) =>
          Math.round(
            Math.max(0, Math.min(100, 100 - e.morts * 22 - Math.max(0, e.critics - 8) * 3)) * 0.4 +
              e.equip * 0.18 +
              e.estoc * 0.12 +
              e.reputacio * 0.18 +
              e.confianca * 0.12,
          );
        const canvi = nota(d) - nota(a);
        const cls = canvi > 2 ? 'puja' : canvi < -2 ? 'baixa' : 'igual';
        const frase =
          canvi > 8
            ? 'La nit ha millorat molt'
            : canvi > 2
              ? 'La nit ha millorat'
              : canvi < -8
                ? 'La nit ha empitjorat molt'
                : canvi < -2
                  ? 'La nit ha empitjorat'
                  : 'La nit segueix igual';
        return `<div class="com-va ${cls} apareix">
          <b>${frase}</b>
          <span>${canvi > 0 ? '+' : ''}${canvi} punts · ara ${nota(d)} de 100</span>
          <button class="boto fantasma" id="btn-detall">Veure els números</button>
        </div>
        <div class="deltes apareix ocult" id="detall-xifres">
          ${INDICADORS.map((ind) => {
            const dv = (d[ind.clau] ?? 0) - (a[ind.clau] ?? 0);
            const bo = ind.invers ? dv < 0 : dv > 0;
            const c = dv === 0 ? 'igual' : bo ? 'puja' : 'baixa';
            return `<div class="delta-caixa">
              <div class="nom">${ind.nom}</div>
              <div class="xifra ${c}">${dv > 0 ? '+' : ''}${dv}</div>
            </div>`;
          }).join('')}
        </div>`;
      })()}

      <div class="apareix" style="margin-bottom:26px">
        <span class="etiqueta">Decisió col·lectiva</span>
        <h3 style="margin:5px 0 4px;font-size:1.25rem">${esc(r.collectiva.etiqueta)}</h3>
        <p style="color:var(--tinta-3);font-size:.84rem;margin:0">
          ${
            r.collectiva.per_empat
              ? 'Sense majoria clara: s’ha aplicat l’opció conservadora de la fase.'
              : 'Aprovada per majoria.'
          }
          ${r.collectiva.abstencions?.length ? `Abstencions: ${r.collectiva.abstencions.map((x) => NOM_ROL[x]).join(', ')}.` : ''}
        </p>
      </div>

      ${
        r.va_costar_callar?.length
          ? `<div class="apareix cost-callar" style="margin-bottom:26px">
              <span class="etiqueta">El que ningú no va dir</span>
              ${r.va_costar_callar
                .map(
                  (c) => `<div class="traca-linia es-colapse">
                    <span class="qui">ningú ho va dir</span>
                    <span>${esc(c.motiu)}</span>
                    <span class="efecte">${formataEfectes(c.efectes)}</span>
                  </div>`,
                )
                .join('')}
              <p style="color:var(--tinta-3);font-size:.8rem;margin:8px 0 0">
                Algú del torn ho sabia. Si ho hagués dit abans d’aquesta fase, no hauria passat.
              </p>
            </div>`
          : ''
      }

      <div class="apareix" style="margin-bottom:26px">
        <span class="etiqueta">Què ha fet cadascú</span>
        <div class="traca" style="margin-top:9px">
          ${r.traca
            .filter((t) => ['accio', 'abstencio', 'comparticio', 'colapse', 'critics_sense_atendre'].includes(t.tipus))
            .map((t) => {
              if (t.tipus === 'accio') {
                return `<div class="traca-linia${t.anullada ? ' anullada' : ''}">
                  <span class="qui">${esc(NOM_ROL[t.rol] || t.rol)}</span>
                  <span>${esc(t.etiqueta)}${t.nota ? ` <em style="color:var(--tinta-3)">— ${esc(t.nota)}</em>` : ''}</span>
                  <span class="efecte">${formataEfectes(t.efectes)}</span>
                </div>`;
              }
              if (t.tipus === 'abstencio') {
                return `<div class="traca-linia es-colapse">
                  <span class="qui">${esc(NOM_ROL[t.rol] || t.rol)}</span>
                  <span>No va decidir a temps</span><span class="efecte">confiança −3</span></div>`;
              }
              if (t.tipus === 'comparticio') {
                return `<div class="traca-linia">
                  <span class="qui">${esc(NOM_ROL[t.rol] || t.rol)}</span>
                  <span>Va posar informació privada sobre la taula</span>
                  <span class="efecte">confiança +8</span></div>`;
              }
              if (t.tipus === 'colapse') {
                return `<div class="traca-linia es-colapse">
                  <span class="qui">col·lapse</span>
                  <span>L’indicador «${esc(t.indicador)}» ha baixat del llindar i s’ha propagat</span>
                  <span class="efecte">—</span></div>`;
              }
              return `<div class="traca-linia es-colapse">
                  <span class="qui">sense atendre</span>
                  <span>Pacients crítics que han esperat massa</span>
                  <span class="efecte">defuncions +${t.morts}</span></div>`;
            })
            .join('')}
        </div>
      </div>

      ${
        Object.keys(r.frases || {}).length
          ? `<div class="apareix" style="margin-bottom:26px">
               <span class="etiqueta">Què s’ha dit a la sala</span>
               <div class="equip-sala" style="margin-top:9px">
                 ${Object.entries(r.frases)
                   .map(
                     ([rol, frase]) =>
                       `<div class="membre"><div class="barra"></div><div class="qui"><strong>${esc(NOM_ROL[rol] || rol)}</strong></div><div></div><div class="frase">«${esc(frase)}»</div></div>`,
                   )
                   .join('')}
               </div>
             </div>`
          : ''
      }

      <div class="apareix auditoria" style="margin-bottom:28px">
        <span class="etiqueta">Auditoria de l’agent àrbitre</span>
        <p style="margin:7px 0 0">
          L’àrbitre pot proposar un ajust de coordinació de com a màxim ±8 per indicador.
          El motor el valida i l’acota abans d’aplicar-lo: això evita que una resposta
          desmesurada del model trenqui la partida.
        </p>
        <dl>
          <dt>proposat</dt><dd>${esc(JSON.stringify(r.modificador.proposat || {}))}</dd>
          <dt>aplicat</dt><dd>${esc(JSON.stringify(r.modificador.aplicat || {}))}</dd>
          ${
            r.modificador.retallat?.length
              ? `<dt>retallat</dt><dd class="retallat">${esc(JSON.stringify(r.modificador.retallat))}</dd>`
              : ''
          }
        </dl>
        ${
          r.justificacio?.length
            ? `<ul style="margin:11px 0 0;padding-left:17px">${r.justificacio
                .map((j) => `<li><strong>${esc(j.indicador)}</strong>: ${esc(j.motiu)}</li>`)
                .join('')}</ul>`
            : ''
        }
      </div>

      <div class="fila">
        <button class="boto" id="btn-seguent">${ultima ? 'Veure el resultat de la nit' : `Continuar — fase ${r.num + 1}`}</button>
      </div>
    </div>`;

  const btnDetall = $('#btn-detall');
  if (btnDetall) {
    btnDetall.onclick = () => {
      const caixa = $('#detall-xifres');
      const obert = caixa.classList.toggle('ocult');
      btnDetall.textContent = obert ? 'Veure els números' : 'Amagar els números';
    };
  }

  $('#btn-seguent').onclick = async () => {
    const b = $('#btn-seguent');
    b.disabled = true;
    b.textContent = 'Obrint…';
    await API.post('/api/partida/seguent', { codi: S.codi, rol: S.rol }).catch(() => {});
    await refresca();
    pinta();
  };
}

function formataEfectes(e) {
  const noms = { equip: 'equip', estoc: 'rec.', reputacio: 'rep.', confianca: 'conf.', critics: 'crít.', morts: 'def.' };
  const parts = Object.entries(e || {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${noms[k] || k} ${v > 0 ? '+' : ''}${v}`);
  return parts.length ? parts.join('  ') : '—';
}

/* ================================================================== FINAL */

function pintaFinal() {
  const v = S.vista;
  const f = v.final;
  const dbf = f.debrief;

  app().innerHTML = `
    <div class="final">
      <div class="final-cap apareix">
        <div>
          <span class="etiqueta">06:00 · entra el torn de dia · sala ${esc(v.codi)}</span>
          <h1 class="final-titol" data-color="${f.categoria.color}">${esc(f.categoria.titol)}</h1>
        </div>
        <div class="final-punts">
          <div class="xifra">${f.punts.total}</div>
          <div class="de">punts de missió compartida</div>
        </div>
      </div>

      ${
        f.categoria.motiu_dur?.length
          ? `<div class="motiu-dur apareix">
               <span class="etiqueta">Llindars durs superats — manen sobre la puntuació</span>
               <ul style="margin:7px 0 0;padding-left:17px">${f.categoria.motiu_dur.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
             </div>`
          : ''
      }

      <div class="apareix" style="margin:26px 0">
        <span class="etiqueta">Veredicte</span>
        <p class="serif" style="font-size:1.1rem">${esc(dbf.veredicte)}</p>
        <p style="color:var(--tinta-2);font-size:.92rem"><strong style="font-family:var(--cond);letter-spacing:.1em">MOMENT CLAU · </strong>${esc(dbf.moment_clau)}</p>
        <div>${distintiuOrigen(f.origen_ia)}</div>
      </div>

      <div class="apareix">
        <span class="etiqueta">Conseqüències</span>
        ${dbf.consequencies
          .map(
            (c, i) => `
          <div class="consequencia-item">
            <div class="num">${String(i + 1).padStart(2, '0')}</div>
            <div>
              <span class="fet">${esc(c.fet)}</span>
              <p class="causa">${esc(c.causa)}</p>
            </div>
          </div>`,
          )
          .join('')}
      </div>

      <div class="apareix" style="margin-top:30px">
        <span class="etiqueta">Objectius privats — el que ningú més sabia</span>
        <div class="graella-final">
          ${Object.entries(f.objectius_privats)
            .map(
              ([rol, p]) => `
            <div class="caixa-objectiu ${p.assolit ? 'assolit' : 'fallat'}">
              <div class="cap">
                <h4>${esc(NOM_ROL[rol] || rol)}</h4>
                <span class="veredicte">${p.assolit ? 'assolit' : 'fallat'}</span>
              </div>
              <p class="obj">${esc(p.objectiu)}</p>
              <p class="motiu">${esc(p.motiu)}</p>
              ${
                // El comentari de l'avaluador només s'ensenya si aporta alguna
                // cosa: al banc local sol repetir el motiu literal, i la caixa
                // acabava dient dues vegades exactament el mateix.
                dbf.per_rol?.[rol] && !dbf.per_rol[rol].includes(p.motiu)
                  ? `<p class="motiu" style="margin-top:9px;color:var(--tinta-3)">${esc(dbf.per_rol[rol])}</p>`
                  : ''
              }
            </div>`,
            )
            .join('')}
        </div>
      </div>

      <div class="llico apareix">
        <span class="etiqueta">La tensió d’aquesta partida</span>
        <p class="serif" style="margin:6px 0 0">${esc(f.tensio)}</p>
        <p class="serif" style="margin:11px 0 0;color:var(--tinta-2)">${esc(dbf.llico)}</p>
      </div>

      <div class="apareix" style="margin:26px 0">
        <span class="etiqueta">Si hi tornéssiu</span>
        <p class="serif" style="margin:6px 0 0">${esc(dbf.si_tornessiu)}</p>
      </div>

      ${
        f.comparticions?.length
          ? `<div class="apareix" style="margin:26px 0">
               <span class="etiqueta">Informació que es va compartir (${f.comparticions.length})</span>
               <div class="taula-compartida" style="margin-top:9px">
                 ${f.comparticions.map((c) => `<div class="compartit-item"><strong>${esc(c.carrec)} · fase ${esc(c.fase)}</strong><br />${esc(c.fet)}</div>`).join('')}
               </div>
             </div>`
          : `<div class="apareix" style="margin:26px 0"><div class="avis">
               En tota la nit no es va compartir cap informació privada. Les quatre àrees
               van decidir sempre amb la seva pròpia versió dels fets.
             </div></div>`
      }

      <hr class="fi" />

      <div class="auditoria apareix">
        <span class="etiqueta">Com ha treballat la IA en aquesta partida</span>
        <dl>
          <dt>crides a agents</dt><dd>${f.resum_ia.crides_agents}</dd>
          <dt>resoltes pel model</dt><dd>${f.resum_ia.des_de_model}</dd>
          <dt>resoltes pel banc local</dt><dd>${f.resum_ia.des_de_banc_local}</dd>
          <dt>reintents</dt><dd>${f.resum_ia.reintents ?? 0}</dd>
          <dt>sortides reparades</dt><dd>${f.resum_ia.sortides_reparades}</dd>
          <dt>latència mitjana</dt><dd>${f.resum_ia.latencia_mitjana_ms != null ? f.resum_ia.latencia_mitjana_ms + ' ms' : '—'}</dd>
          <dt>proveïdors</dt><dd>${esc(f.resum_ia.proveidors.join(', ') || 'cap (mode local)')}</dd>
          <dt>versió de prompts</dt><dd>${esc(v.versio_prompts)}</dd>
        </dl>
      </div>

      <div class="fila" style="margin-top:30px">
        <button class="boto" id="btn-reinicia">Jugar una altra nit</button>
        <button class="boto fantasma" id="btn-sortir2">Sortir</button>
      </div>
    </div>`;

  $('#btn-reinicia').onclick = async () => {
    const b = $('#btn-reinicia');
    b.disabled = true;
    b.textContent = 'Preparant…';
    await API.post('/api/partida/reinicia', { codi: S.codi, rol: S.rol, mantenir_jugadors: true }).catch(() => {});
    S.vistaAnterior = null;
    await refresca();
    S.pantalla = 'vestidor';
    pinta();
  };
  $('#btn-sortir2').onclick = () => {
    S.codi = null;
    S.rol = null;
    S.vista = null;
    S.pantalla = 'portada';
    atura();
    desaSessio();
    pinta();
  };
}

/* ============================================================ carregant */

function pintaCarregant(text, sub) {
  app().innerHTML = `
    ${S.vista?.fase ? pintaCapcalera() : ''}
    <div class="carregant">
      <div class="punts">${esc(text)}</div>
      <small>${esc(sub || '')}</small>
    </div>`;
}

/* ================================================================= bucle */

function pinta() {
  const v = S.vista;
  // El 3D només viu durant la fase de decisió: en qualsevol altra pantalla
  // s'ha de desmuntar, o es queda el canvas enganxat a sobre.
  if (S.joc && v?.estat_sala !== 'decisio') {
    S.joc.desmunta();
    S.joc = null;
  }
  if (S.pantalla === 'portada' || !S.codi) return pintaPortada();
  if (!v) return pintaCarregant('CARREGANT LA SALA');
  if (v.estat_sala === 'vestidor') return pintaVestidor();
  if (v.estat_sala === 'briefing')
    return pintaCarregant(
      'EL DIRECTOR DE PARTIDA PREPARA LA FASE',
      'L’agent està escrivint el briefing públic i el dossier privat de cada rol.',
    );
  if (v.estat_sala === 'decisio') return pintaDecisio();
  if (v.estat_sala === 'resolucio' && !v.resolucio)
    return pintaCarregant('L’ÀRBITRE RESOL LA FASE', 'S’està calculant la conseqüència de la combinació de decisions.');
  if (v.estat_sala === 'resolucio') return pintaResolucio();
  if (v.estat_sala === 'final' && !v.final)
    return pintaCarregant('L’AVALUADOR ESCRIU EL DEBRIEF', 'Última crida de la partida.');
  if (v.estat_sala === 'final') return pintaFinal();
  return pintaCarregant('ESPERANT');
}

async function refresca() {
  if (!S.codi) return;
  const q = S.rol ? `?codi=${S.codi}&rol=${S.rol}` : `?codi=${S.codi}`;
  const nova = await API.get('/api/partida' + q);
  // Es guarda l'estat anterior per poder ensenyar els deltes a la capçalera.
  if (S.vista && JSON.stringify(S.vista.estat) !== JSON.stringify(nova.estat)) {
    S.vistaAnterior = S.vista;
  }
  S.vista = nova;
}

let dibuixantPerSondeig = false;

function arrencaSondeig() {
  atura();
  S.sondeig = setInterval(async () => {
    if (!S.codi || dibuixantPerSondeig) return;
    dibuixantPerSondeig = true;
    try {
      const abans = clauPantalla(S.vista);
      await refresca();
      const despres = clauPantalla(S.vista);
      // Es repinta tot només quan canvia alguna cosa estructural; si no, només
      // s'actualitza el cronòmetre, per no perdre el focus de la caixa de text.
      if (abans !== despres) pinta();
      else actualitzaCronometre();
    } catch {
      /* el servidor pot estar reiniciant-se: el següent tic ho tornarà a provar */
    }
    dibuixantPerSondeig = false;
  }, 1200);
}

function clauPantalla(v) {
  if (!v) return 'cap';
  return [
    v.estat_sala,
    v.fase_index,
    v.resolucio ? 'r' : '',
    v.final ? 'f' : '',
    JSON.stringify(v.estat),
    Object.values(v.jugadors || {})
      .map((j) => `${j.ocupat ? 1 : 0}${j.llest ? 1 : 0}${j.cobert_per_ia ? 1 : 0}${j.nom_jugador || ''}`)
      .join(''),
    (v.jo?.consultes || []).length,
    (v.comparticions || []).length,
    (v.xat || []).length,
    JSON.stringify(v.la_meva_eleccio || {}),
  ].join('|');
}

function actualitzaCronometre() {
  const v = S.vista;
  const c = document.querySelector('.cronometre');
  if (!c || v?.segons_restants == null) return;
  const s = v.segons_restants;
  c.classList.toggle('urgent', s <= 20);
  const t = c.querySelector('.temps');
  if (t) t.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function atura() {
  if (S.sondeig) clearInterval(S.sondeig);
  S.sondeig = null;
}

/* ================================================================ arrencada */

// Ganxo de proves: deixa veure l'estat del client des de fora per poder
// comprovar amb Playwright que el joc es pot jugar de debò (moure's, obrir
// portes, interactuar). No el fa servir res del joc.
if (typeof window !== 'undefined') window.__CV = S;

(async function arrenca() {
  const u = new URLSearchParams(location.search);
  if (u.get('sala')) S.codi = u.get('sala').toUpperCase();
  if (u.get('rol')) S.rol = u.get('rol');
  if (u.get('nom')) S.nom = u.get('nom');

  // La sessió desada NO et torna a ficar a la partida tot sol.
  //
  // Abans sí, i era molt empipador: obries el joc per començar-ne una de nova
  // i et trobaves dins de l'anterior sense haver-ho demanat. Ara només es
  // recupera el nom, i la partida es queda com una oferta a la portada.
  const anterior = recuperaSessio();
  if (anterior?.nom) S.nom = anterior.nom;
  S.anterior = !S.codi && anterior?.codi ? anterior : null;

  try {
    S.escenari = await API.get('/api/escenari');
  } catch {
    app().innerHTML =
      '<div class="carregant"><div class="punts">SENSE SERVIDOR</div><small>Arrenca l’aplicació amb <code>npm start</code> i torna a carregar.</small></div>';
    return;
  }

  // Si la partida oferta ja no existeix, no se n'ofereix el retorn.
  if (S.anterior) {
    try {
      await API.get(`/api/partida?codi=${S.anterior.codi}`);
    } catch {
      S.anterior = null;
    }
  }

  if (S.codi) {
    try {
      if (u.get('rol')) {
        await API.post('/api/partida/uneix', { codi: S.codi, rol: S.rol, nom: S.nom || null }).catch(() => {});
      }
      await refresca();
      S.pantalla = 'vestidor';
      desaSessio();
      arrencaSondeig();
    } catch {
      S.codi = null;
      S.rol = null;
      S.pantalla = 'portada';
    }
  }
  pinta();
})();
