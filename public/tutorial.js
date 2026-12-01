/* ==========================================================================
   CODI VERMELL — tutorial
   --------------------------------------------------------------------------
   En Quim, zelador del torn de nit, t'espera on apareixes i no se'n va fins
   que saps jugar. Et parla d'una frase en una frase i t'assenyala on has
   d'anar amb una fletxa a la pantalla i un punt al minimapa.

   Com està fet, i per què:

   · Cada pas té una `comprova()` que mira l'estat REAL del joc, no un botó de
     «següent». Així no es pot avançar sense haver fet la cosa, i tampoc es
     queda encallat si el jugador la fa pel seu compte abans d'hora.

   · El tutorial no bloqueja res. Pots ignorar en Quim i jugar: és una guia,
     no una gàbia. Si fas els passos desordenats, ell se salta els que ja has
     complert.

   · Es pot saltar sencer amb una tecla, i no torna a sortir en les fases
     següents: ensenyar dues vegades el mateix molesta més que no ensenyar.

   · En Quim PARLA. Els àudios són fitxers del projecte generats amb un
     sintetitzador de veu neuronal català (`video/veus-tutorial.sh`), no la
     síntesi del navegador: `speechSynthesis` no garanteix cap veu catalana i
     en molts equips llegiria el català amb accent castellà, o no diria res.
     Es pot silenciar, i si el navegador bloqueja la reproducció automàtica
     el tutorial funciona igual: la frase sempre és a la pantalla.
   ========================================================================== */

'use strict';

import * as mon from './mon.js';

/**
 * Els passos, en ordre.
 *
 *  `diu`  — el que surt escrit. **Màxim 30 caràcters**: el que no es llegeix
 *           d'un cop d'ull mentre camines, no es llegeix.
 *  `veu`  — el que diu en veu alta, que pot ser una mica més natural. Si no
 *           hi és, es diu el mateix que està escrit.
 *  `on`   — cap a on apunta la fletxa.
 */
const PASSOS = [
  {
    id: 'mirar',
    diu: 'Mou el ratolí per mirar.',
    comprova: (j, estat) => estat.haGirat,
  },
  {
    id: 'caminar',
    diu: 'Camina amb W A S D.',
    veu: 'Camina amb les tecles W, A, S i D. Amb majúscules, corres.',
    comprova: (j, estat) => estat.distancia > 6,
  },
  {
    id: 'mapa',
    diu: 'TAB obre el mapa.',
    veu: 'Prem la tecla tabulador per obrir el mapa. La fletxa ets tu.',
    comprova: (j, estat) => estat.haObertMapa,
  },
  {
    id: 'privat',
    diu: 'Ves al teu color i prem E.',
    veu: 'Les llums del teu color són coses teves. Ves-hi i prem la tecla E.',
    on: (j) => mon.privatsDe(j.rol)[0],
    comprova: (j) => j.descoberts.size >= 1,
  },
  {
    id: 'tot-privat',
    diu: 'Busca’n dues més.',
    veu: 'Això només ho saps tu. Busca les altres dues coses teves.',
    on: (j) => mon.privatsDe(j.rol).find((p) => !j.descoberts.has(p.id)),
    comprova: (j) => j.descoberts.size >= 3,
  },
  {
    id: 'portes',
    diu: 'Ves a coordinació.',
    veu: 'Les portes també s’obren amb E. Ves fins a la sala de coordinació.',
    on: () => mon.objecte('pissarra'),
    comprova: (j, estat) => estat.sala === 'coordinacio',
  },
  {
    id: 'votar',
    diu: 'Vota a la pissarra.',
    veu: 'A la pissarra es vota el que farà tot l’equip.',
    on: () => mon.objecte('pissarra'),
    comprova: (j) => !!j.vista?.la_meva_eleccio?.vot,
  },
  {
    id: 'compartir',
    diu: 'A la taula ho pots dir.',
    veu: 'A la taula pots explicar a tothom el que només saps tu. Et costa, però ajuda l’equip.',
    on: () => mon.objecte('taula'),
    comprova: (j, estat) => estat.haVistTaula,
    opcional: true,
  },
  {
    id: 'actuar',
    diu: 'Ara la teva acció.',
    veu: 'Ara la teva feina. Torna a la teva zona i fes la teva acció.',
    on: (j) => mon.objectesDe(j.rol).find((o) => o.tipus === 'accio'),
    comprova: (j) => !!j.vista?.la_meva_eleccio?.accio,
  },
  {
    id: 'habilitat',
    diu: 'Tens una cosa només teva.',
    veu:
      'Cada càrrec té una habilitat que només pot fer ell, un cop per nit. La teva t’espera al lloc que et marca la pantalla. Fes-hi un cop d’ull: no cal que la facis servir ara, però has de saber que la tens.',
    on: (j) => mon.objectesDe(j.rol).find((o) => o.tipus === 'habilitat'),
    comprova: (j, estat) => estat.haVistHabilitat,
    opcional: true,
  },
  {
    id: 'confirmar',
    diu: 'Confirma i ja està.',
    veu: 'Ja ho tens. Torna a coordinació i confirma la fase.',
    on: () => mon.objecte('confirmar'),
    comprova: (j) => !!j.vista?.la_meva_eleccio?.llest,
  },
];

export class Tutorial {
  constructor(joc) {
    this.joc = joc;
    this.i = 0;
    this.actiu = true;
    this.veu = new Audio();
    this.veu.volume = 0.95;
    this.ambVeu = Tutorial.volVeu();
    this.estat = {
      haGirat: false,
      distancia: 0,
      haObertMapa: false,
      sala: null,
      haVistTaula: false,
      haVistHabilitat: false,
    };
    this.girInicial = joc.motor.gir;
    this.puntInicial = { x: joc.motor.camera.position.x, z: joc.motor.camera.position.z };
    this.munta();
  }

  munta() {
    const d = document.createElement('div');
    d.id = 'tutorial';
    d.innerHTML = `
      <div class="quim">
        <div class="cara">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="17" r="9" fill="#e8d9c5"/>
            <path d="M8 46c0-9 7-15 16-15s16 6 16 15z" fill="#3ddc97"/>
            <rect x="15" y="6" width="18" height="6" rx="3" fill="#2a3330"/>
            <circle cx="20" cy="17" r="1.6" fill="#1b2422"/>
            <circle cx="28" cy="17" r="1.6" fill="#1b2422"/>
          </svg>
        </div>
        <div class="globus">
          <b>QUIM · zelador</b>
          <p id="tut-diu"></p>
          <div class="tut-botons">
            <button id="tut-salta"><kbd>H</kbd> Saltar</button>
            <button id="tut-muteja"><kbd>V</kbd> <span id="tut-veu">veu</span></button>
          </div>
        </div>
      </div>
      <div id="tut-fletxa" class="ocult"><span>▲</span><b id="tut-dist"></b></div>`;
    this.joc.arrel.appendChild(d);
    this.node = d;
    this.diu = d.querySelector('#tut-diu');
    this.fletxa = d.querySelector('#tut-fletxa');
    this.dist = d.querySelector('#tut-dist');

    this.saltar = (e) => {
      if (e.code === 'KeyH') this.acaba();
      if (e.code === 'KeyV') this.silencia();
      if (e.code === 'Tab') this.estat.haObertMapa = true;
    };
    d.querySelector('#tut-salta').onclick = () => this.acaba();
    d.querySelector('#tut-muteja').onclick = () => this.silencia();
    addEventListener('keydown', this.saltar);
    this.pinta();
  }

  acaba() {
    this.actiu = false;
    this.veu?.pause();
    this.node?.remove();
    removeEventListener('keydown', this.saltar);
    this.joc.tutorial = null;
    try {
      localStorage.setItem('codi-vermell-tutorial', 'fet');
    } catch {
      /* navegació privada: tornarà a sortir, tampoc passa res */
    }
  }

  pinta() {
    const pas = PASSOS[this.i];
    if (!pas) return this.acaba();
    this.diu.textContent = pas.diu;
    this.parla(pas.id);
    this.node.querySelector('#tut-veu').textContent = this.ambVeu ? 'veu' : 'mut';
  }

  /** Reprodueix la veu d'en Quim per a aquest pas. */
  parla(id) {
    if (!this.ambVeu) return;
    this.veu.src = `veu/${id}.mp3`;
    // Si el navegador bloqueja la reproducció automàtica, no passa res: la
    // frase és a la pantalla igualment.
    this.veu.play().catch(() => {});
  }

  silencia() {
    this.ambVeu = !this.ambVeu;
    try {
      localStorage.setItem('codi-vermell-veu', this.ambVeu ? 'si' : 'no');
    } catch {
      /* res */
    }
    if (!this.ambVeu) this.veu.pause();
    else this.parla(PASSOS[this.i]?.id);
    const e = this.node.querySelector('#tut-veu');
    if (e) e.textContent = this.ambVeu ? 'veu' : 'mut';
  }

  static volVeu() {
    try {
      return localStorage.getItem('codi-vermell-veu') !== 'no';
    } catch {
      return true;
    }
  }

  /** Es crida a cada fotograma des del bucle del joc. */
  passa() {
    if (!this.actiu) return;
    const m = this.joc.motor;
    if (!m) return;

    // Estat observat
    if (Math.abs(m.gir - this.girInicial) > 0.6) this.estat.haGirat = true;
    this.estat.distancia = Math.hypot(
      m.camera.position.x - this.puntInicial.x,
      m.camera.position.z - this.puntInicial.z,
    );
    const zona = mon.zonaDe(m.camera.position.x, m.camera.position.z);
    this.estat.sala = zona?.id || null;
    if (this.joc.obert?.tipus === 'compartir') this.estat.haVistTaula = true;
    if (this.joc.obert?.tipus === 'habilitat') this.estat.haVistHabilitat = true;

    // Avança tants passos com en tingui de complerts
    let voltes = 0;
    while (PASSOS[this.i] && PASSOS[this.i].comprova(this.joc, this.estat) && voltes++ < 12) {
      this.i++;
      this.pinta();
    }
    if (!PASSOS[this.i]) return this.acaba();

    // Fletxa cap a l'objectiu
    const pas = PASSOS[this.i];
    const objectiu = pas.on ? pas.on(this.joc) : null;
    if (!objectiu) {
      this.fletxa.classList.add('ocult');
      return;
    }
    const dx = objectiu.x - m.camera.position.x;
    const dz = objectiu.z - m.camera.position.z;
    const dist = Math.hypot(dx, dz);
    // Angle de l'objectiu respecte d'on mires: 0 = just al davant.
    const angle = Math.atan2(-dx, -dz) - m.gir;
    this.fletxa.classList.remove('ocult');
    this.fletxa.style.transform = `translate(-50%,-50%) rotate(${angle}rad)`;
    this.dist.textContent = `${Math.round(dist)} m`;
    this.dist.style.transform = `rotate(${-angle}rad)`;
  }

  comprova(joc) {
    this.joc = joc;
  }

  static jaFet() {
    try {
      return localStorage.getItem('codi-vermell-tutorial') === 'fet';
    } catch {
      return false;
    }
  }
}
