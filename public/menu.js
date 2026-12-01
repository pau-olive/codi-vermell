/* ==========================================================================
   CODI VERMELL — TOT EL QUE ENVOLTA LA PARTIDA
   --------------------------------------------------------------------------
   El joc (`joc-nit.js`) només sap jugar: entra en una sala i reparteix
   ferits. Tota la resta és aquí dins: el menú d'entrada, la sala d'espera,
   els ajustos, la pausa i la sortida.

   Les tres decisions que manen sobre aquest fitxer:

   1. JUGAR ÉS UN BOTÓ. Qui obre la pàgina ha de poder ser dins d'un hospital
      en dos clics (JUGAR → COMENÇAR LA NIT). Triar càrrec, posar-se nom i
      llegir les regles són coses que es poden fer, no coses que calgui fer:
      tot té un valor per defecte que ja serveix.

   2. TOT ES POT FER AMB TECLES, I LA TECLA ES VEU. No és una floritura
      d'accessibilitat: amb el punter capturat el navegador congela
      `clientX/clientY` a zero i CAP clic arriba enlloc. Per això, en obrir la
      pausa el primer que es fa és alliberar el punter, i per això cada botó
      porta la seva tecla escrita al damunt. Si una cosa només es pogués
      clicar, hi hauria partides de les quals no se'n podria sortir.

   3. MENTRE LA PAUSA ÉS OBERTA, EL TECLAT ÉS NOSTRE. El joc, els minijocs i
      la reunió escolten el teclat a `window`. Aquest mòdul escolta en fase
      de CAPTURA i atura la propagació mentre la pausa és oberta: si no, la
      W de «segueix» et feia caminar a cegues darrere del rètol de pausa.

   El menú viu en un node PROPI penjat de `<body>`, no dins de `#app`. El joc
   fa `arrel.innerHTML = plantilla()` quan arrenca, de manera que qualsevol
   cosa que hi deixéssim desapareixeria en començar a jugar; separats, el
   menú només s'amaga i torna intacte quan s'abandona la partida.
   ========================================================================== */

import { arrencaNit } from './joc-nit.js';
import { tutorialNit, tutorialFet } from './tutorial-nit.js';
import { Cinematica } from './cinematica.js';
import { so } from './so.js';
import { BandaSonora } from './banda-sonora.js';
import { INICI, zonaDe } from './mon.js';

/* ------------------------------------------------------------- el que es desa */

/** Les claus de `localStorage`. La del cine ja la fa servir `nit.html` d'abans. */
/**
 * Versió de la pel·lícula.
 *
 * Es puja cada cop que la cinemàtica canvia de contingut: així tothom la
 * torna a veure una vegada, també qui ja havia vist la d'abans.
 */
const VERSIO_PELICULA = 'nit-2026-10';

const CLAU = {
  ajustos: 'codi-vermell-ajustos',
  nom: 'codi-vermell-nom',
  rol: 'codi-vermell-rol',
  cine: 'codi-vermell-cine',
};

/**
 * Els ajustos de fàbrica.
 *
 * El so NO és aquí: el porta `so.js` amb la seva clau i el seu retall a
 * [0,1]. Duplicar-lo voldria dir dues veritats sobre el mateix volum.
 */
const AJUSTOS = {
  sensibilitat: 1, // multiplicador del gir; 1 és el que tenia el joc abans
  invertirY: false,
  subtitols: true,
  sacsejada: true,
};

/** Un ajust vàlid o el de fàbrica: `localStorage` el pot haver escrit qualsevol. */
function acota(v, min, max, defecte) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : defecte;
}

export function llegeixAjustos() {
  try {
    const cru = JSON.parse(localStorage.getItem(CLAU.ajustos) || '{}');
    return {
      sensibilitat: acota(cru.sensibilitat, 0.25, 3, AJUSTOS.sensibilitat),
      invertirY: cru.invertirY === true,
      subtitols: cru.subtitols !== false,
      sacsejada: cru.sacsejada !== false,
    };
  } catch {
    return { ...AJUSTOS }; // navegació privada o JSON fet malbé: tant se val
  }
}

/**
 * Desa i avisa qui ho hagi d'obeir.
 *
 * L'avís va per un esdeveniment de `window` i no per una crida directa a
 * cap objecte del joc a posta: així els ajustos es poden canviar amb una
 * partida en marxa (des de la pausa) sense que aquest fitxer hagi de saber
 * res de com està muntat el joc per dins.
 */
export function desaAjustos(a) {
  try {
    localStorage.setItem(CLAU.ajustos, JSON.stringify(a));
  } catch {
    /* privada o quota plena: valdrà només per aquesta estona */
  }
  aplicaAjustos(a);
  dispatchEvent(new CustomEvent('cv-ajustos', { detail: { ...a } }));
}

/**
 * El que es pot aplicar des de fora del joc.
 *
 * Els subtítols de la pel·lícula s'apaguen amb una classe a `<html>` i no
 * tocant `cinematica.js`: la pel·lícula es munta sola i no té cap ajust, i
 * una classe al document val igual per a la que s'està veient ara i per a la
 * que es vegi d'aquí a deu minuts.
 */
export function aplicaAjustos(a) {
  document.documentElement.classList.toggle('cv-sense-subtitols', !a.subtitols);
}

const llegeix = (clau, defecte) => {
  try {
    return localStorage.getItem(clau) ?? defecte;
  } catch {
    return defecte;
  }
};
const desa = (clau, valor) => {
  try {
    localStorage.setItem(clau, valor);
  } catch {
    /* igual que els ajustos: si no es pot desar, no passa res greu */
  }
};

/* ----------------------------------------------------------------- els càrrecs */

/**
 * Els quatre càrrecs, amb el color de triatge que ja fa servir el joc i la
 * sala on comencen.
 *
 * La sala NO s'escriu a mà: es demana a `mon.js` amb la posició de sortida
 * que fa servir el joc. Si demà algú mou la Logística de lloc, aquí hi
 * sortirà la sala nova sense que ningú se'n recordi.
 */
const CARRECS = [
  {
    id: 'direccio',
    nom: 'Direcció Mèdica',
    persona: 'Núria',
    triatge: 'vermell',
    fa: 'Decideix qui entra a quiròfan.',
  },
  {
    id: 'infermeria',
    nom: 'Supervisió d’Infermeria',
    persona: 'Oriol',
    triatge: 'taronja',
    fa: 'Posa les mans on en falten.',
  },
  {
    id: 'logistica',
    nom: 'Logística i Farmàcia',
    persona: 'Imma',
    triatge: 'groc',
    fa: 'El que no hi ha, no es pot repartir.',
  },
  {
    id: 'comunicacio',
    nom: 'Comunicació',
    persona: 'Èlia',
    triatge: 'verd',
    fa: 'Explica la nit a qui truqui.',
  },
];

const ROLS = CARRECS.map((c) => c.id);
const carrec = (id) => CARRECS.find((c) => c.id === id) || CARRECS[0];

/** On comença un càrrec, amb el nom de sala que es llegeix dins del joc. */
function onComenca(id) {
  const i = INICI[id];
  if (!i) return 'L’HOSPITAL';
  return zonaDe(i.x, i.z)?.nom || 'PASSADÍS';
}

const esc = (t) =>
  String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

/* ----------------------------------------------------------------- el servidor */

/**
 * Les quatre crides de sales que necessita el menú.
 *
 * Els errors no es llancen: tornen `{error}`. Una pantalla de menú ha de
 * poder dir «no hi ha cap sala amb aquest codi» en comptes de quedar-se en
 * blanc amb una excepció a la consola.
 */
const api = {
  async post(ruta, cos) {
    try {
      const r = await fetch(`/api/nit${ruta}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cos || {}),
      });
      return await r.json();
    } catch {
      return { error: 'el servidor no respon' };
    }
  },
  async vista(codi, rol) {
    try {
      const r = await fetch(`/api/nit?codi=${encodeURIComponent(codi)}&rol=${encodeURIComponent(rol)}`);
      return await r.json();
    } catch {
      return { error: 'el servidor no respon' };
    }
  },
  crea: (opcions) => api.post('', opcions || {}),
  uneix: (codi, rol, nom) => api.post('/uneix', { codi, rol, nom }),
};

/* =========================================================================== */

export class Menu {
  /**
   * @param {HTMLElement} arrel on es munta LA PARTIDA (`#app`). El menú es
   *   penja a part, de `<body>`, perquè el joc buida aquest node en arrencar.
   */
  constructor(arrel) {
    this.arrel = arrel;
    this.node = document.createElement('div');
    this.node.className = 'cv-menu';
    // Dos fills: el fons 3D (viu tot el menú, no es repinta mai) i la
    // pantalla (es reescriu a cada `pinta()`).
    this.node.innerHTML = '<div class="cv-fons" aria-hidden="true"></div><div class="cv-pantalla"></div>';
    this.fonsNode = this.node.querySelector('.cv-fons');
    this.pant = this.node.querySelector('.cv-pantalla');
    document.body.appendChild(this.node);
    this.fons = null;

    this.ajustos = llegeixAjustos();
    aplicaAjustos(this.ajustos);

    this.nom = llegeix(CLAU.nom, '');
    this.rol = ROLS.includes(llegeix(CLAU.rol, '')) ? llegeix(CLAU.rol, '') : 'direccio';
    this.codi = null;
    this.joc = null;
    this.pantalla = 'portada';
    this.avis = '';
    this.sala = null; // l'última vista de la sala d'espera
    this.rellotgeSala = null;
    this.pausa = null; // null | 'menu' | 'ajustos' | 'ajuda' | 'confirma'

    this.lligaTeclat();
    this.lligaClics();

    // El so de la portada: la música de fase «menu» (al primer gest, com
    // sempre; la M i els Ajustos manen) i el fons 3D, que es baixa quan el
    // navegador no té res més a fer.
    try { BandaSonora.init?.(); BandaSonora.fase?.('menu'); } catch { /* sense so: el menú va igual */ }
    this.iniciaFons();
  }

  /**
   * El fons 3D. Si la GPU no hi és, no falla: es queda el degradat del CSS.
   * Es carrega en diferit perquè el menú és al moment i el 3D no bloqueja res.
   */
  iniciaFons() {
    if (this.fons || this.fonsPendent || !this.fonsNode) return;
    this.fonsPendent = true;
    const arrenca = () => {
      import('./portada3d.js')
        .then(async (m) => {
          let preset = 'alt';
          try { preset = (await import('./qualitat.js')).Qualitat?.presetActual || 'alt'; } catch { /* alt */ }
          if (this.joc || this.arrencant) return;
          this.fons = m.creaFons(this.fonsNode, { preset });
        })
        .catch((e) => console.warn('[menú] fons 3D no disponible', e?.message || e))
        .finally(() => { this.fonsPendent = false; });
    };
    (window.requestIdleCallback || ((f) => setTimeout(f, 120)))(arrenca, { timeout: 800 });
  }

  paraFons() {
    this.fons?.atura();
    this.fons = null;
  }

  /* ------------------------------------------------------------------ arrencada */

  /**
   * La porta d'entrada: la pel·lícula el primer cop, i després el menú.
   *
   * Amb `?sala=ABCD` s'entra directament a la pantalla del codi amb el camp
   * ple: és el camí de qui ha rebut un enllaç, i fer-lo passar pel menú per
   * tornar a escriure un codi que ja porta a l'adreça seria absurd.
   */
  async arrenca() {
    const u = new URLSearchParams(location.search);
    const nom = u.get('nom');
    if (nom) this.nom = nom.slice(0, 24);
    if (ROLS.includes(u.get('rol'))) this.rol = u.get('rol');

    // La pel·lícula es torna a veure si ha canviat des de l'últim cop.
    //
    // Abans es desava només «vista», i quan la pel·lícula es va reescriure
    // sencera per al joc nou, qui ja havia vist la vella no la tornava a
    // veure mai: entrava directament a un joc que ningú li havia explicat.
    // Ara es desa la VERSIÓ, i canviant-la tothom la torna a veure un cop.
    const forcada = u.get('pelicula') === '1';
    if (forcada || llegeix(CLAU.cine, '') !== VERSIO_PELICULA) await this.pelicula();

    const sala = (u.get('sala') || '').toUpperCase();
    if (sala) {
      this.pantalla = 'codi';
      this.codiEscrit = sala;
      this.pinta();
      this.comprovaCodi(sala);
    } else {
      this.pinta();
    }
    return this;
  }

  /**
   * La pel·lícula.
   *
   * Es munta en un node de pas i no dins del menú perquè la cinemàtica ocupa
   * la pantalla sencera i, en acabar, el que ha de quedar és el menú tal com
   * estava, no un menú reconstruït.
   */
  pelicula() {
    const lloc = document.createElement('div');
    lloc.className = 'cv-cine';
    document.body.appendChild(lloc);
    this.node.hidden = true;
    return new Promise((fet) => {
      new Cinematica(lloc, { so, quanAcabi: fet });
    }).then(() => {
      lloc.remove();
      this.node.hidden = false;
      desa(CLAU.cine, VERSIO_PELICULA);
    });
  }

  /* -------------------------------------------------------------------- pintar */

  pinta() {
    if (this.pausa) return this.pintaPausa();
    this.node.hidden = false;
    this.node.dataset.pantalla = this.pantalla;
    this.pant.innerHTML = this[`vista_${this.pantalla}`]();
    if (this.pantalla === 'credits') this.carregaCredits();
    // El focus va on diu `autofocus` i, si la pantalla no ho diu, al primer
    // camp o botó que es pugui fer servir. Dues consultes i no una de sola
    // amb coma: `querySelector('[autofocus], input')` torna el primer en
    // ORDRE DE DOCUMENT, no el primer que casa amb el primer selector, i a
    // la sala d'espera el focus queia dins del camp de l'enllaç —de només
    // lectura— i allà la tecla ESPAI ja no començava la nit.
    const posa =
      this.node.querySelector('[autofocus]') ||
      this.node.querySelector('input:not([readonly]), button');
    posa?.focus?.({ preventScroll: true });
  }

  va(pantalla) {
    this.avis = '';
    this.pantalla = pantalla;
    this.pinta();
    so.confirma?.();
  }

  /** Un avís curt a la pantalla actual (codi dolent, servidor caigut...). */
  diu(text) {
    this.avis = text;
    this.pinta();
  }

  /* ------------------------------------------------------------------- portada */

  vista_portada() {
    // Cada càrrec amb el nom curt: la fitxa llarga (què fa, on comença) viu
    // a la pantalla del codi; aquí només cal triar, i en una línia.
    const curt = { direccio: 'Direcció', infermeria: 'Infermeria', logistica: 'Logística', comunicacio: 'Comunicació' };
    return `
    <div class="pt menu-portada">
      <div class="pt-centre">
        <div class="marca">
          <h1 class="marca-codi"><span>CODI</span><span>VERMELL</span></h1>
          <p class="pt-lema">Quatre nits. Un hospital. Cap sortida.</p>
        </div>

        <nav class="pt-opcions" aria-label="Menú principal">
          <button type="button" class="pt-op" data-fes="jugar" data-testid="menu-jugar" aria-keyshortcuts="Space" autofocus>Jugar</button>
          <button type="button" class="pt-op" data-fes="ves:codi" data-testid="menu-sala" aria-keyshortcuts="E">Unir-se a una sala</button>
          <button type="button" class="pt-op" data-fes="ves:ajustos" data-testid="menu-ajustos" aria-keyshortcuts="A">Ajustos</button>
          <button type="button" class="pt-op" data-fes="ves:credits" data-testid="menu-credits" aria-keyshortcuts="R">Crèdits</button>
        </nav>
        ${this.pintaAvis()}
      </div>

      <div class="pt-peu">
        <div class="pt-qui">
          <label class="pt-nom">
            <span class="pt-etiqueta">Nom</span>
            <input type="text" maxlength="24" data-camp="nom" value="${esc(this.nom)}"
                   placeholder="com et diran" autocomplete="off" aria-label="El teu nom" />
          </label>
          <div class="pt-carrecs" role="group" aria-label="El teu càrrec">
            <span class="pt-etiqueta">Càrrec</span>
            ${CARRECS.map((c, i) => `
            <button type="button" class="pt-carrec" data-rol="${c.id}" data-triatge="${c.triatge}"
                    aria-pressed="${this.rol === c.id}" aria-keyshortcuts="${i + 1}" title="${esc(c.nom)}">
              <i></i>${esc(curt[c.id])}
            </button>`).join('')}
          </div>
        </div>
        <p class="pt-tecles">
          <span><kbd>↑</kbd><kbd>↓</kbd> moure</span>
          <span><kbd>Intro</kbd> triar</span>
          <button type="button" class="pt-tecla" data-fes="ves:ajuda"><kbd>C</kbd> com es juga</button>
          <button type="button" class="pt-tecla" data-fes="pelicula"><kbd>P</kbd> pel·lícula</button>
          <span><kbd>M</kbd> música</span>
        </p>
      </div>
    </div>`;
  }

  /* ------------------------------------------------------------------ crèdits */

  vista_credits() {
    return `
    <div class="menu-full">
      <div class="menu-caixa ampla">
        <span class="etiqueta">Crèdits</span>
        <pre id="cv-credits" class="menu-credits" tabindex="0">carregant…</pre>
        <div class="fila menu-peu">
          <button type="button" class="boto" data-fes="enrere" autofocus><kbd>ESC</kbd> Tornar</button>
        </div>
      </div>
    </div>`;
  }

  /** Les atribucions dels models (CC-BY), el text de `model/CREDITS.txt` tal com és. */
  carregaCredits() {
    fetch('model/CREDITS.txt')
      .then((r) => (r.ok ? r.text() : 'No s’han pogut carregar els crèdits.'))
      .then((t) => { const n = this.node.querySelector('#cv-credits'); if (n) n.textContent = t; })
      .catch(() => {});
  }

  /**
   * Les quatre fitxes de triatge.
   *
   * `qui` és el `qui` de la vista d'una sala, quan n'hi ha: el que ja és
   * d'algú surt amb el seu nom i no es pot clicar. Sense `qui` (al menú) tot
   * és triable, perquè la sala encara no existeix.
   */
  graellaRols(qui = null) {
    return `<div class="graella-rols">${CARRECS.map((c, i) => {
      const pres = qui?.[c.id];
      const agafat = !!pres?.persona;
      const triat = this.rol === c.id && !agafat;
      const estat = agafat ? esc(pres.nom) : triat ? 'el teu càrrec' : `màquina · ${esc(c.persona)}`;
      const mena = agafat ? 'persona' : triat ? 'lliure' : 'ia';
      return `
      <button type="button" class="fitxa-rol${triat ? ' triat' : ''}" data-triatge="${c.triatge}"
              data-rol="${c.id}" ${agafat ? 'disabled' : ''} aria-pressed="${triat}">
        <i class="barra"></i>
        <div>
          <h3><kbd>${i + 1}</kbd> ${esc(c.nom)}</h3>
          <p>${esc(c.fa)} Comences a ${esc(onComenca(c.id))}.</p>
        </div>
        <span class="estat-rol ${mena}">${estat}</span>
      </button>`;
    }).join('')}</div>`;
  }

  pintaAvis() {
    return this.avis ? `<p class="menu-avis" role="alert">${esc(this.avis)}</p>` : '';
  }

  /* ---------------------------------------------------------- entrar en una sala */

  vista_codi() {
    return `
    <div class="menu-full">
      <div class="menu-caixa">
        <span class="etiqueta">Entrar en una sala</span>
        <h2 class="menu-titol">EL CODI</h2>
        <p class="menu-nota">Quatre lletres. Te l’ha de passar qui ha obert la sala.</p>

        <input type="text" class="menu-codi-camp" data-camp="codi" maxlength="4" autofocus
               value="${esc(this.codiEscrit || '')}" placeholder="····"
               autocomplete="off" autocapitalize="characters" spellcheck="false"
               inputmode="latin" aria-label="codi de la sala" />

        ${this.sala
          ? `<div class="menu-bloc">
               <span class="etiqueta">Càrrecs lliures a ${esc(this.sala.codi)}</span>
               ${this.graellaRols(this.sala.qui)}
             </div>`
          : ''}

        <label class="camp">
          <span class="etiqueta">El teu nom</span>
          <input type="text" maxlength="24" data-camp="nom" value="${esc(this.nom)}" autocomplete="off" />
        </label>

        ${this.pintaAvis()}

        <div class="fila menu-peu">
          <button type="button" class="boto" data-fes="entra"><kbd>INTRO</kbd> Entrar</button>
          <button type="button" class="boto fantasma" data-fes="ves:portada"><kbd>ESC</kbd> Enrere</button>
        </div>
      </div>
    </div>`;
  }

  /* ------------------------------------------------------------- sala d'espera */

  vista_sala() {
    const v = this.sala || {};
    const q = v.qui || {};
    const enllac = `${location.origin}${location.pathname}?sala=${this.codi}`;
    const persones = ROLS.filter((r) => q[r]?.persona).length;
    return `
    <div class="menu-full">
      <div class="menu-caixa ampla">
        <span class="etiqueta">Sala oberta · passa aquest codi</span>
        <b class="menu-codi-gros">${esc(this.codi || '····')}</b>

        <div class="fila menu-enllac">
          <input type="text" readonly data-camp="enllac" value="${esc(enllac)}" aria-label="enllaç de la sala" />
          <button type="button" class="boto fantasma" data-fes="copia"><kbd>L</kbd> Copiar</button>
        </div>

        <div class="menu-bloc">
          <span class="etiqueta">De guàrdia aquesta nit</span>
          <ul class="menu-qui">
            ${CARRECS.map((c) => {
              const d = q[c.id] || {};
              const jo = c.id === this.rol;
              return `<li data-triatge="${c.triatge}" class="${jo ? 'jo' : ''}">
                <i class="barra"></i>
                <div>
                  <b>${esc(d.nom || c.persona)}</b>
                  <small>${esc(c.nom)} · ${esc(onComenca(c.id))}</small>
                </div>
                <span class="${d.persona ? 'es-persona' : 'es-maquina'}">${
                  jo ? 'tu' : d.persona ? 'persona' : 'màquina'
                }</span>
              </li>`;
            }).join('')}
          </ul>
          <p class="menu-nota">${
            persones > 1
              ? `${persones} persones i ${4 - persones} de la màquina.`
              : 'Tres els juga la màquina. Si ve algú més, passa-li el codi abans de començar.'
          }</p>
        </div>

        ${this.pintaAvis()}

        <div class="menu-peu menu-sortides">
          <button type="button" class="boto menu-gros" data-fes="comenca" autofocus><kbd>ESPAI</kbd> Començar la nit</button>
          <div class="fila">
            <button type="button" class="boto fantasma" data-fes="ves:ajuda"><kbd>C</kbd> Com es juga</button>
            <button type="button" class="boto fantasma" data-fes="tanca-sala"><kbd>ESC</kbd> Sortir</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  /* -------------------------------------------------------------- com es juga */

  /**
   * L'ajuda, en sis línies.
   *
   * Això no és una retallada per mandra: una pantalla d'ajuda llarga no la
   * llegeix ningú, i el que no es llegeix no explica res. Tot el que no cap
   * aquí ja ho explica la pel·lícula o la primera ronda.
   */
  vista_ajuda() {
    return `
    <div class="menu-full">
      <div class="menu-caixa">
        <span class="etiqueta">Dues frases i sis línies</span>
        <h2 class="menu-titol">COM ES JUGA</h2>
        <p class="menu-premissa">
          Sou quatre de guàrdia. Entren ferits. Que no se’n mori cap.
          <b>Però cada nit els morts es lleven una mica més.</b>
        </p>
        <ul class="menu-regles">
          <li><kbd>WASD</kbd> caminar, el ratolí per mirar. El minimapa et diu on són els llits i els zombis.</li>
          <li>Davant d’un llit: <kbd>E</kbd> mirar com està de debò · <kbd>E</kbd> mantingut curar-lo.</li>
          <li>Quatre nits. A partir de la segona, els infectats es lleven i et poden matar.</li>
          <li>A la nit 4 hi ha <b>pistoles per terra</b>: <kbd>E</kbd> agafar, clic o <kbd>F</kbd> disparar. <kbd>Q</kbd> habilitat del càrrec.</li>
          <li>Guanyeu si cau el zombi zero abans que s’acabi el temps. Qui mor, reneix la nit següent.</li>
        </ul>
        <div class="fila menu-peu">
          <button type="button" class="boto" data-fes="enrere"><kbd>ESC</kbd> Entesos</button>
        </div>
      </div>
    </div>`;
  }

  /* ----------------------------------------------------------------- ajustos */

  vista_ajustos() {
    return `
    <div class="menu-full">
      <div class="menu-caixa ampla">
        <span class="etiqueta">Ajustos</span>
        <h2 class="menu-titol">AJUSTOS</h2>
        ${this.panellAjustos()}
        <div class="fila menu-peu">
          <button type="button" class="boto" data-fes="enrere"><kbd>ESC</kbd> Tornar</button>
        </div>
      </div>
    </div>`;
  }

  /**
   * El panell d'ajustos, compartit pel menú i per la pausa.
   *
   * És el mateix tros d'HTML als dos llocs perquè hi ha d'haver un sol lloc
   * on es canvia el so: dues còpies acaben sent dues pantalles diferents amb
   * dos comportaments, i la que s'arregla no és mai la que l'usuari obre.
   */
  panellAjustos() {
    const a = this.ajustos;
    const v = so.volums || { general: 0.7, efectes: 0.85, ambient: 0.5, veu: 1 };
    // El valor que es LLEGEIX i el valor que porta el control són coses
    // diferents: el control treballa amb números crus (0-100, 0,25-3) i la
    // pantalla ensenya el que vol dir (un tant per cent, un multiplicador).
    const lliscant = (clau, nom, valor, min, max, pas, detall, text) => `
      <label class="menu-ajust">
        <span class="menu-ajust-nom">${nom}${detall ? `<small>${detall}</small>` : ''}</span>
        <input type="range" data-ajust="${clau}" min="${min}" max="${max}" step="${pas}" value="${valor}" />
        <output data-per="${clau}">${text}</output>
      </label>`;
    const interruptor = (clau, nom, actiu, detall) => `
      <label class="menu-ajust menu-interruptor">
        <span class="menu-ajust-nom">${nom}<small>${detall || ''}</small></span>
        <input type="checkbox" data-ajust="${clau}" ${actiu ? 'checked' : ''} />
        <output data-per="${clau}">${actiu ? 'SÍ' : 'NO'}</output>
      </label>`;

    const tant = (x) => `${Math.round(x * 100)} %`;
    return `
    <div class="menu-ajustos">
      <div class="menu-grup">
        <span class="etiqueta">So</span>
        ${lliscant('so-general', 'General', Math.round(v.general * 100), 0, 100, 1, 'tot el so del joc', tant(v.general))}
        ${lliscant('so-efectes', 'Efectes', Math.round(v.efectes * 100), 0, 100, 1, 'passes, portes, monitors', tant(v.efectes))}
        ${lliscant('so-ambient', 'Ambient', Math.round(v.ambient * 100), 0, 100, 1, 'el brunzit de l’hospital', tant(v.ambient))}
        ${lliscant('so-veu', 'Veu', Math.round(v.veu * 100), 0, 100, 1, 'la narració de la pel·lícula', tant(v.veu))}
      </div>
      <div class="menu-grup">
        <span class="etiqueta">Ratolí i càmera</span>
        ${lliscant('sensibilitat', 'Sensibilitat del ratolí', a.sensibilitat.toFixed(2), 0.25, 3, 0.05, 'com de ràpid gires el cap', `× ${a.sensibilitat.toFixed(2).replace('.', ',')}`)}
        ${interruptor('invertirY', 'Invertir l’eix vertical', a.invertirY, 'amunt mira avall')}
        ${interruptor('sacsejada', 'Sacsejada de càmera', a.sacsejada, 'apaga-la si et mareges')}
        ${interruptor('subtitols', 'Subtítols de la pel·lícula', a.subtitols, 'els de la veu en off')}
      </div>
    </div>`;
  }

  /* ------------------------------------------------------------------- pausa */

  /**
   * La pausa, amb la trampa del punter al davant.
   *
   * El PRIMER que es fa és `exitPointerLock()`. Amb el punter capturat el
   * navegador congela el ratolí a (0,0) i els botons d'aquesta caixa no es
   * podrien clicar; per si de cas, cada un porta la seva tecla.
   *
   * La nit NO s'atura: el rellotge el porta el servidor i hi pot haver més
   * gent jugant. Això es diu a la caixa, que si no sembla una avaria.
   */
  obrePausa(mode = 'menu') {
    if (!this.joc) return;
    document.exitPointerLock?.();
    this.joc.motor?.tecles?.clear();
    this.pausa = mode;
    this.pausaSel = 0;
    this.pintaPausa();
    so.obre?.();
  }

  pintaPausa() {
    if (!this.capaPausa) {
      this.capaPausa = document.createElement('div');
      this.capaPausa.className = 'cv-pausa';
      document.body.appendChild(this.capaPausa);
    }
    this.capaPausa.hidden = false;
    this.node.hidden = true;
    const sala = this.codi ? ` · sala ${esc(this.codi)}` : '';

    if (this.pausa === 'ajustos') {
      this.capaPausa.innerHTML = `
        <div class="pausa-caixa ampla">
          <span class="etiqueta">Ajustos${sala}</span>
          ${this.panellAjustos()}
          <div class="fila menu-peu">
            <button type="button" class="boto" data-fes="pausa:menu"><kbd>ESC</kbd> Tornar</button>
          </div>
        </div>`;
    } else if (this.pausa === 'ajuda') {
      // La mateixa ajuda del menú, dins de la caixa de pausa: hi ha d'haver
      // una sola llista de regles al projecte, i no dues que es desincronitzin.
      this.capaPausa.innerHTML = `
        <div class="pausa-caixa ampla">
          ${this.vista_ajuda()
            .replace('menu-full', 'menu-dins')
            .replace('data-fes="enrere"', 'data-fes="pausa:menu"')}
        </div>`;
    } else if (this.pausa === 'credits') {
      // Atribucions dels models (CC-BY): el text de `model/CREDITS.txt`, tal com és.
      this.capaPausa.innerHTML = `
        <div class="pausa-caixa ampla">
          <span class="etiqueta">Crèdits</span>
          <pre id="cv-credits" style="max-height:58vh;overflow:auto;white-space:pre-wrap;font-size:.68rem;line-height:1.4;color:#9db0ab;margin:10px 0">carregant…</pre>
          <div class="fila menu-peu">
            <button type="button" class="boto" data-fes="pausa:menu"><kbd>ESC</kbd> Tornar</button>
          </div>
        </div>`;
      fetch('model/CREDITS.txt').then((r) => (r.ok ? r.text() : 'No s’han pogut carregar els crèdits.'))
        .then((t) => { const n = this.capaPausa?.querySelector('#cv-credits'); if (n) n.textContent = t; })
        .catch(() => {});
    } else if (this.pausa === 'confirma') {
      this.capaPausa.innerHTML = `
        <div class="pausa-caixa">
          <span class="etiqueta">Deixar la partida</span>
          <h2 class="menu-titol alerta">SEGUR?</h2>
          <p class="menu-nota">La nit segueix sense tu: un company de la màquina et substitueix.</p>
          <div class="fila menu-peu">
            <button type="button" class="boto alerta" data-fes="deixa-de-debo"><kbd>S</kbd> Sí, abandonar</button>
            <button type="button" class="boto fantasma" data-fes="pausa:menu"><kbd>ESC</kbd> No, segueixo</button>
          </div>
        </div>`;
    } else {
      this.capaPausa.innerHTML = `
        <div class="pausa-caixa">
          <h2 class="menu-titol">PAUSA</h2>
          <div class="pausa-opcions">
            <button type="button" class="boto" data-fes="segueix"><kbd>1</kbd> Continuar</button>
            <button type="button" class="boto fantasma" data-fes="pausa:ajustos"><kbd>2</kbd> Ajustos</button>
            <button type="button" class="boto alerta" data-fes="deixa"><kbd>3</kbd> Abandonar la partida</button>
            <button type="button" class="boto fantasma" data-fes="pausa:credits"><kbd>4</kbd> Crèdits</button>
          </div>
        </div>`;
    }
    const botons = [...this.capaPausa.querySelectorAll('.pausa-opcions button')];
    (botons[this.pausaSel || 0] || this.capaPausa.querySelector('button'))?.focus?.({ preventScroll: true });
  }

  tancaPausa() {
    this.pausa = null;
    if (this.capaPausa) this.capaPausa.hidden = true;
    so.tanca?.();
    // El punter no es recupera sol: el navegador el vol demanar amb un gest,
    // i el cartell «clica la imatge» del joc ja diu què s'ha de fer.
  }

  /* ------------------------------------------------------------------ accions */

  /** JUGAR: sala nova, hi entro, i a la sala d'espera. Un clic. */
  async jugar() {
    // Doble clic (o ESPAI amb el botó enfocat) obriria dues sales i et
    // deixaria a la segona amb algú esperant a la primera.
    if (this.creant) return;
    this.creant = true;
    this.desaTria();
    this.diu('obrint una sala…');
    try {
      const r = await api.crea({});
      if (!r.codi) return this.diu(r.error || 'no s’ha pogut obrir la sala');
      const u = await api.uneix(r.codi, this.rol, this.nom || carrec(this.rol).persona);
      if (u.error) return this.diu(u.error);
      this.codi = r.codi;
      this.sala = u;
      this.avis = '';
      this.pantalla = 'sala';
      this.pinta();
      this.vigilaSala();
    } finally {
      this.creant = false;
    }
  }

  /** Mira si un codi existeix i qui hi ha, per poder triar un càrrec lliure. */
  async comprovaCodi(codi) {
    const net = String(codi || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    this.codiEscrit = net;
    if (net.length < 4) {
      this.sala = null;
      return;
    }
    const v = await api.vista(net, this.rol);
    if (v.error) {
      this.sala = null;
      return this.diu(`no hi ha cap sala ${net}`);
    }
    this.sala = v;
    // Si el càrrec que portava triat ja és d'algú, se'n tria un de lliure
    // sol: val més entrar amb un altre càrrec que no pas quedar-se mirant un
    // error que no has provocat tu.
    if (v.qui?.[this.rol]?.persona) {
      const lliure = ROLS.find((r) => !v.qui[r]?.persona);
      if (lliure) this.rol = lliure;
    }
    this.avis = v.estat === 'nit' ? 'la nit ja ha començat: hi entraràs a mitja ronda' : '';
    this.pinta();
  }

  /** ENTRAR: agafo el càrrec en una sala que ja existeix. */
  async entra() {
    const net = String(this.codiEscrit || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (net.length < 4) return this.diu('el codi són quatre lletres');
    this.desaTria();
    const u = await api.uneix(net, this.rol, this.nom || carrec(this.rol).persona);
    if (u.error) {
      await this.comprovaCodi(net);
      return this.diu(u.error);
    }
    this.codi = net;
    this.sala = u;
    this.avis = '';
    this.pantalla = 'sala';
    this.pinta();
    this.vigilaSala();
  }

  /**
   * La sala d'espera es refresca sola.
   *
   * Dos motius: veure arribar la gent sense haver de recarregar, i enxampar
   * que algú altre ja ha premut «començar» —en aquest cas hi entrem de cap,
   * que si no et quedes mirant una sala d'espera d'una nit que ja corre.
   */
  vigilaSala() {
    clearInterval(this.rellotgeSala);
    this.rellotgeSala = setInterval(async () => {
      if (this.pantalla !== 'sala' || this.joc) return;
      const v = await api.vista(this.codi, this.rol);
      if (v.error || this.pantalla !== 'sala' || this.joc) return;
      if (v.estat !== 'vestidor') return this.comenca();
      const abans = JSON.stringify(this.sala?.qui || {});
      this.sala = v;
      if (JSON.stringify(v.qui) !== abans) this.pinta();
    }, 1800);
    this.rellotgeSala.unref?.();
  }

  paraSala() {
    clearInterval(this.rellotgeSala);
    this.rellotgeSala = null;
  }

  /** Sortir de la sala d'espera. No hi ha API per alliberar el càrrec: el
   *  deixem com estava i tornem al menú; la sala es morirà tota sola. */
  tancaSala() {
    this.paraSala();
    this.codi = null;
    this.sala = null;
    this.va('portada');
  }

  /** COMENÇAR: el menú s'aparta i el joc es queda la pantalla. */
  async comenca() {
    if (this.joc || this.arrencant) return;
    this.arrencant = true;
    this.paraSala();
    // La portada es fon a negre amb un latit i, un cop a negre, el menú
    // s'aparta i es lliura el fons 3D: així la partida no comença amb un salt.
    const vel = await this.fundit();
    this.node.hidden = true;
    this.paraFons();
    this.arrel.innerHTML = '<div class="carregant"><div class="punts">OBRINT L’HOSPITAL</div></div>';
    vel.surt();
    try {
      // EL TUTORIAL, UN SOL COP I ABANS DE LA NIT DE DEBÒ.
      //
      // Va aquí i no al botó de JUGAR perquè aquesta és la porta per on
      // s'entra a l'hospital per tots els camins (obrir sala, entrar amb un
      // codi, o que algú altre comenci la nit). I va ABANS d'`arrencaNit`
      // perquè la ronda no arrenca fins que el joc diu `/comenca`: el minut
      // de la lliçó no es menja cap minut de partida.
      //
      // Si la nit ja corre (hi entres a mitja ronda), no: fer esperar un
      // minut algú que ja té ferits a la planta seria pitjor que no explicar
      // res. Tornarà a sortir la propera vegada.
      if (this.sala?.estat !== 'nit') { // 23/10: el tutorial és la primera ronda, cada partida
        await tutorialNit(this.arrel, {
          rol: this.rol,
          nom: this.nom || carrec(this.rol).persona,
        });
        this.arrel.innerHTML =
          '<div class="carregant"><div class="punts">OBRINT L’HOSPITAL</div></div>';
      }
      this.joc = await arrencaNit(this.arrel, {
        codi: this.codi,
        rol: this.rol,
        nom: this.nom || carrec(this.rol).persona,
        // El càrrec ja és nostre: l'hem agafat en obrir o entrar a la sala.
        jaUnit: true,
        // El joc ens avisa quan s'acaba la nit per poder oferir el menú des
        // de la pantalla de final, en comptes de deixar «una altra nit» com
        // a única sortida.
        alMenu: () => this.abandona(),
      });
      // Ganxo de proves, com el que hi havia a `nit.html`.
      window.__NIT = this.joc;
      window.__MENU = this;
    } catch (e) {
      this.joc = null;
      this.arrel.innerHTML = '';
      this.node.hidden = false;
      this.diu(`no s’ha pogut obrir: ${e.message}`);
    }
    this.arrencant = false;
  }

  /**
   * ABANDONAR: es desmunta el joc i torna el menú.
   *
   * `desmunta()` del joc ja atura els rellotges, el so i el 3D; aquí només
   * cal buidar el node de la partida i tornar a ensenyar el menú. El càrrec
   * es queda agafat al servidor —no hi ha cap crida per deixar-lo— i això és
   * tot el que es pot fer sense tocar el servidor.
   */
  abandona() {
    // El servidor ho compta com a sortida i un company de la màquina el substitueix.
    try { this.joc?.post?.('/surt', {}); } catch { /* sense xarxa: es surt igualment */ }
    this.pausaSel = 0;
    this.tancaPausa();
    try {
      this.joc?.desmunta?.();
    } catch (e) {
      console.error('[menú] desmuntant el joc', e);
    }
    this.joc = null;
    this.arrel.innerHTML = '';
    this.arrel.className = '';
    this.codi = null;
    this.sala = null;
    this.avis = '';
    this.pantalla = 'portada';
    this.pinta();
    this.iniciaFons();
  }

  /**
   * El fundit a negre del pas a la partida: dos batecs de cor (so.js, que
   * respecta el volum i el silenci) i un velo negre amb un pols vermell.
   * Torna un `{surt()}` que el treu amb un altre fundit. Amb moviment reduït,
   * és un fundit curt, sense el pols.
   */
  fundit() {
    const reduit = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const vel = document.createElement('div');
    vel.className = `cv-fundit${reduit ? ' reduit' : ''}`;
    vel.setAttribute('aria-hidden', 'true');
    document.body.appendChild(vel);
    if (!reduit) {
      so.desperta?.();
      for (const [r, pic] of [[0, 0.3], [0.26, 0.22], [1.05, 0.3], [1.31, 0.22]]) {
        so.to?.('sine', 64, 34, { pic, durada: 0.3, atac: 0.012, retard: r, eco: 'sec' });
      }
    }
    requestAnimationFrame(() => requestAnimationFrame(() => vel.classList.add('on')));
    return new Promise((fet) =>
      setTimeout(() => fet({
        surt: () => {
          vel.classList.remove('on');
          vel.classList.add('surt');
          setTimeout(() => vel.remove(), 1400);
        },
      }), reduit ? 350 : 1500),
    );
  }

  desaTria() {
    desa(CLAU.nom, this.nom);
    desa(CLAU.rol, this.rol);
  }

  async copia() {
    const camp = this.node.querySelector('[data-camp="enllac"]');
    const text = camp?.value || '';
    let fet = false;
    try {
      await navigator.clipboard.writeText(text);
      fet = true;
    } catch {
      // Sense HTTPS o sense permís, el porta-retalls no existeix: se
      // selecciona el text perquè es pugui copiar amb les mans.
      camp?.select?.();
      try {
        fet = document.execCommand?.('copy') === true;
      } catch {
        fet = false;
      }
    }
    this.diu(fet ? 'enllaç copiat' : 'selecciona l’enllaç i copia’l tu');
  }

  /* ------------------------------------------------------------------- ajustos */

  canviaAjust(clau, valor) {
    if (clau.startsWith('so-')) {
      const canal = clau.slice(3);
      so.desperta?.();
      // Pujar el volum amb el so silenciat no diria res: es treu el silenci.
      if (so.mut && valor > 0) so.silencia?.();
      so.posaVolum?.(canal, valor / 100);
      // Un clic de mostra per sentir on queda el volum, però no un per
      // esdeveniment: arrossegant el control són cinquanta clics per segon i
      // allò deixa de ser una referència i passa a ser una metralladora.
      const ara = performance.now();
      if (ara - (this.ultimTast || 0) > 220) {
        this.ultimTast = ara;
        so.confirma?.();
      }
      return `${Math.round(valor)} %`;
    }
    if (clau === 'sensibilitat') {
      this.ajustos.sensibilitat = acota(valor, 0.25, 3, 1);
      desaAjustos(this.ajustos);
      return `× ${this.ajustos.sensibilitat.toFixed(2).replace('.', ',')}`;
    }
    this.ajustos[clau] = !!valor;
    desaAjustos(this.ajustos);
    return valor ? 'SÍ' : 'NO';
  }

  /* -------------------------------------------------------------------- clics */

  lligaClics() {
    const dins = (e) => {
      const b = e.target.closest?.('[data-fes], [data-rol]');
      if (!b) return;
      so.desperta?.();
      if (b.dataset.rol) {
        if (b.disabled) return;
        this.rol = b.dataset.rol;
        this.desaTria();
        so.descobreix?.();
        return this.pinta();
      }
      this.fes(b.dataset.fes);
    };
    // Dos llocs: el menú i la capa de pausa són nodes germans de `<body>`.
    this.node.addEventListener('click', dins);
    document.addEventListener('click', (e) => {
      if (this.capaPausa && !this.capaPausa.hidden && this.capaPausa.contains(e.target)) dins(e);
    });

    const escriu = (e) => {
      const c = e.target.dataset?.camp;
      if (c === 'nom') {
        this.nom = e.target.value.slice(0, 24);
        desa(CLAU.nom, this.nom);
      } else if (c === 'codi') {
        const net = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
        if (e.target.value !== net) e.target.value = net;
        this.codiEscrit = net;
        // Només es consulta el servidor quan ja hi ha les quatre lletres: una
        // petició per tecla serien quatre respostes i tres pantalles pintades
        // per no res.
        if (net.length === 4) this.comprovaCodi(net);
      }
    };
    this.node.addEventListener('input', escriu);

    const mouAjust = (e) => {
      const clau = e.target.dataset?.ajust;
      if (!clau) return;
      const valor = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
      const text = this.canviaAjust(clau, valor);
      const sortida = e.target.parentElement?.querySelector(`[data-per="${clau}"]`);
      // S'escriu el valor a mà i NO es torna a pintar la pantalla: repintar
      // mentre s'arrossega un control lliscant el treu de sota el dit.
      if (sortida) sortida.textContent = text;
    };
    this.node.addEventListener('input', mouAjust);
    document.addEventListener('input', (e) => {
      if (this.capaPausa && !this.capaPausa.hidden && this.capaPausa.contains(e.target)) mouAjust(e);
    });
  }

  fes(que) {
    if (!que) return;
    // Els ajustos són al panell únic d'ajustos.js (si no ha carregat, el d'aquí).
    if ((que === 'pausa:ajustos' || que === 'ves:ajustos') && window.Ajustos) return window.Ajustos.obre();
    if (que.startsWith('ves:')) {
      // D'on venim, per saber on torna l'ESC: l'ajuda s'obre des del menú i
      // també des de la sala d'espera, i tornar sempre a la portada et
      // trauria de la sala per haver llegit les regles.
      this.deOn = this.pantalla;
      return this.va(que.slice(4));
    }
    if (que.startsWith('pausa:')) {
      this.pausa = que.slice(6);
      return this.pintaPausa();
    }
    const accions = {
      jugar: () => this.jugar(),
      entra: () => this.entra(),
      comenca: () => this.comenca(),
      copia: () => this.copia(),
      'tanca-sala': () => this.tancaSala(),
      pelicula: async () => {
        this.node.hidden = true;
        await this.pelicula();
        this.pinta();
      },
      enrere: () => this.va(this.deOn === 'sala' ? 'sala' : 'portada'),
      segueix: () => this.tancaPausa(),
      deixa: () => {
        this.pausa = 'confirma';
        this.pintaPausa();
      },
      'deixa-de-debo': () => this.abandona(),
    };
    accions[que]?.();
  }

  /* ------------------------------------------------------------------- teclat */

  /**
   * UN sol escoltador, en fase de CAPTURA, per a tot el menú i la pausa.
   *
   * La captura és el que fa que funcioni: el joc, els minijocs i la reunió
   * escolten `keydown` a `window` en fase de bombolla, i mentre la pausa és
   * oberta aquí s'atura la propagació perquè cap tecla hi arribi. Sense
   * això, la W de «segueix» et feia caminar darrere del rètol.
   */
  lligaTeclat() {
    addEventListener(
      'keydown',
      (e) => {
        // Escrivint a un camp, les tecles són text. L'única excepció és ESC,
        // que sempre vol dir «surt d'aquí».
        const camp = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

        // El panell d'ajustos (P) té les seves pròpies tecles (reassignar, ESC).
        if (window.Ajustos?.obert) return;

        if (this.pausa) {
          e.stopPropagation();
          if (camp && e.key !== 'Escape') return;
          return this.teclaPausa(e);
        }

        if (this.joc) {
          // Amb el joc en marxa, l'única tecla nostra és ESC. I no es pren
          // si el jugador està escrivint al xat o fent un minijoc: allà ESC
          // ja vol dir una altra cosa (tancar el xat, cancel·lar l'acció).
          if (e.key !== 'Escape' || this.joc.escrivint || this.joc.ocupat) return;
          this.obrePausa('menu');
          return;
        }

        if (this.node.hidden) return; // la pel·lícula: ESPAI i ESC són seus
        this.teclaMenu(e, camp);
      },
      true,
    );

    // Els `keyup` també s'aturen mentre la pausa és oberta: si no, un `keyup`
    // de W arribava al joc i li esborrava una tecla que no havia premut mai
    // —inofensiu avui, trampa demà.
    addEventListener('keyup', (e) => { if (this.pausa) e.stopPropagation(); }, true);

    // Un sol ESC: amb el punter capturat el navegador consumeix el keydown; el joc avisa quan perd el punter.
    addEventListener('cv-demana-pausa', () => {
      if (!this.joc || this.pausa || window.Ajustos?.obert) return;
      this.obrePausa('menu');
    });
  }

  teclaPausa(e) {
    const prem = (fes) => {
      e.preventDefault();
      this.fes(fes);
    };
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.pausa === 'menu') return this.tancaPausa();
      this.pausa = 'menu';
      return this.pintaPausa();
    }
    if (this.pausa === 'confirma') {
      if (e.code === 'KeyS') return prem('deixa-de-debo');
      return;
    }
    // Dins dels ajustos i de l'ajuda, les lletres no fan res: l'única
    // sortida és ESC, i així no hi ha una A que obri el que ja tens obert.
    if (this.pausa !== 'menu') return;
    // Tres opcions: tecla escrita (1, 2, 3) o fletxes i INTRO.
    const OPCIONS = ['segueix', 'pausa:ajustos', 'deixa', 'pausa:credits'];
    const digit = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (digit >= 0) return prem(OPCIONS[digit]);
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      e.preventDefault();
      const d = e.code === 'ArrowDown' ? 1 : -1;
      this.pausaSel = (((this.pausaSel || 0) + d) % 4 + 4) % 4;
      this.capaPausa?.querySelectorAll('.pausa-opcions button')[this.pausaSel]?.focus?.({ preventScroll: true });
      return;
    }
    if (e.key === 'Enter') return prem(OPCIONS[this.pausaSel || 0]);
  }

  /** Mou el focus per les opcions de la portada (cicle). */
  mouOpcio(e, d) {
    const ops = [...this.node.querySelectorAll('.pt-op')];
    if (!ops.length) return;
    e.preventDefault();
    const i = ops.indexOf(document.activeElement);
    const n = i < 0 ? (d > 0 ? 0 : ops.length - 1) : (i + d + ops.length) % ops.length;
    ops[n].focus({ preventScroll: true });
    so.desperta?.();
    so.to?.('triangle', 520, 480, { pic: 0.05, durada: 0.06, atac: 0.004, eco: 'sec' });
  }

  teclaMenu(e, camp) {
    const prem = (fes) => {
      e.preventDefault();
      this.fes(fes);
    };
    if (e.key === 'Escape') {
      if (this.pantalla === 'portada') return;
      e.preventDefault();
      return this.fes(this.pantalla === 'sala' ? 'tanca-sala' : 'enrere');
    }
    // Amb un botó enfocat, ENTRA i ESPAI són SEUS: qui va amb el tabulador
    // fins a un càrrec i prem ENTRA vol triar aquell càrrec, no començar la
    // partida amb el que hi havia triat abans.
    const sobreBoto = document.activeElement?.tagName === 'BUTTON';
    if (e.key === 'Enter') {
      if (sobreBoto) return;
      if (this.pantalla === 'codi') return prem('entra');
      if (this.pantalla === 'sala') return prem('comenca');
      if (this.pantalla === 'portada' && !camp) return prem('jugar');
      return;
    }
    // Fletxes amunt/avall: es mouen per les opcions de la portada (també des
    // del camp del nom, on no volen dir res més: és una línia).
    if (this.pantalla === 'portada' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
      return this.mouOpcio(e, e.code === 'ArrowDown' ? 1 : -1);
    }
    // Les lletres soltes només valen si no s'està escrivint en un camp:
    // la P de «pel·lícula» no pot saltar mentre algú escriu «Pau» al nom.
    if (camp) return;
    if (e.code === 'Space') {
      if (sobreBoto) return;
      if (this.pantalla === 'portada') return prem('jugar');
      if (this.pantalla === 'sala') return prem('comenca');
      return;
    }
    if (this.pantalla === 'portada') {
      if (e.code === 'KeyR') return prem('ves:credits');
      if (e.code === 'KeyE') return prem('ves:codi');
      if (e.code === 'KeyC') return prem('ves:ajuda');
      if (e.code === 'KeyA') return prem('ves:ajustos');
      if (e.code === 'KeyP') return prem('pelicula');
      // Els números trien càrrec: és el camí més curt amb teclat.
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (n >= 0) {
        e.preventDefault();
        this.rol = ROLS[n];
        this.desaTria();
        return this.pinta();
      }
    }
    if (this.pantalla === 'sala') {
      if (e.code === 'KeyL') return prem('copia');
      if (e.code === 'KeyC') return prem('ves:ajuda');
    }
  }
}

/** Munta el menú i el deixa a la pantalla. */
export async function arrencaMenu(arrel) {
  const menu = new Menu(arrel);
  await menu.arrenca();
  return menu;
}

export default arrencaMenu;
export { CARRECS, CLAU };
