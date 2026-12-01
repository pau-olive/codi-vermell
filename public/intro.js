/* ==========================================================================
   CODI VERMELL — la intro
   --------------------------------------------------------------------------
   Explica DE QUÈ VA EL JOC abans de deixar-te entrar.

   Això va néixer d'una queixa que tenia tota la raó: el joc explicava quines
   tecles s'havien de prémer i quines feines calia fer, però enlloc no deia
   què estava passant ni per què havies de fer res. Saber que has de «votar a
   la pissarra» no serveix de res si no saps que hi ha catorze ferits a camí i
   dos llits lliures.

   Sis pantalles, una idea per pantalla, amb un dibuix i dues frases. Es
   llegeix en quaranta segons, es pot saltar, i es narra en veu alta perquè
   algú que no té ganes de llegir també s'assabenti.
   ========================================================================== */

'use strict';

import { so } from './so.js';

const COLORS = {
  direccio: '#ff4d5e',
  infermeria: '#ff8a3d',
  logistica: '#ffd23f',
  comunicacio: '#3ddc97',
};

/**
 * Les pantalles.
 *
 *  `titol`  — dues o tres paraules, en gran.
 *  `diu`    — una o dues frases curtes. És el que es llegeix.
 *  `veu`    — el que es locuta; pot ser una mica més llarg i natural.
 *  `dibuix` — un SVG. Res d'imatges: pesen, s'han de mantenir i aquí no
 *             aporten res que no faci un dibuix de quatre línies.
 */
const PANTALLES = [
  {
    id: 'nit',
    titol: 'UNA NIT',
    diu: 'Hospital comarcal. Les deu del vespre. Un autocar s’acaba d’estavellar a la C-17.',
    veu: 'Hospital comarcal de Sant Aurèol. Les deu del vespre. Un autocar s’acaba d’estavellar a la carretera C-17.',
    dibuix: `
      <rect x="18" y="52" width="124" height="52" rx="2" fill="#1b2a2e" stroke="#3d5b63"/>
      <rect x="30" y="62" width="14" height="12" fill="#2c4a52"/>
      <rect x="52" y="62" width="14" height="12" fill="#cfe4ec"/>
      <rect x="74" y="62" width="14" height="12" fill="#2c4a52"/>
      <rect x="96" y="62" width="14" height="12" fill="#cfe4ec"/>
      <rect x="118" y="62" width="14" height="12" fill="#2c4a52"/>
      <rect x="68" y="82" width="24" height="22" fill="#0f1a1d"/>
      <path d="M74 36h12v10h10v12H74z" fill="#ff4d5e" opacity=".9"/>
      <path d="M80 30v6M86 36h6" stroke="#ff4d5e" stroke-width="2"/>
      <circle cx="80" cy="24" r="9" fill="#ff4d5e" opacity=".25"/>`,
  },
  {
    id: 'no-caben',
    titol: 'NO HI CABEN',
    diu: 'Catorze ferits a camí. Dos llits lliures i trenta-una persones ja esperant.',
    veu: 'Catorze ferits, sis de greus, a dotze minuts. A urgències hi ha dos llits lliures i trenta-una persones esperant des de fa hores.',
    dibuix: `
      <g fill="#3d5b63">
        <rect x="14" y="40" width="26" height="14" rx="2"/>
        <rect x="14" y="62" width="26" height="14" rx="2"/>
      </g>
      <g fill="#243439">
        <rect x="48" y="40" width="26" height="14" rx="2"/><rect x="48" y="62" width="26" height="14" rx="2"/>
        <rect x="82" y="40" width="26" height="14" rx="2"/><rect x="82" y="62" width="26" height="14" rx="2"/>
        <rect x="116" y="40" width="26" height="14" rx="2"/><rect x="116" y="62" width="26" height="14" rx="2"/>
      </g>
      <g fill="#ff4d5e">
        <circle cx="54" cy="47" r="4"/><circle cx="54" cy="69" r="4"/>
        <circle cx="88" cy="47" r="4"/><circle cx="88" cy="69" r="4"/>
        <circle cx="122" cy="47" r="4"/><circle cx="122" cy="69" r="4"/>
      </g>
      <text x="80" y="100" font-size="13" fill="#9db0ab" text-anchor="middle" font-family="monospace">2 lliures · 31 esperant</text>`,
  },
  {
    id: 'sou-quatre',
    titol: 'SOU QUATRE',
    diu: 'Quatre caps de guàrdia. Cada nit, cada decisió, es pren entre tots.',
    veu: 'Hi ha quatre caps de guàrdia: direcció mèdica, infermeria, logística i comunicació. Les decisions es prenen entre tots.',
    dibuix: `
      ${['#ff4d5e', '#ff8a3d', '#ffd23f', '#3ddc97']
        .map(
          (c, i) => `
        <g transform="translate(${22 + i * 34},40)">
          <circle cx="0" cy="0" r="9" fill="#e8d9c5"/>
          <path d="M-13 34c0-8 6-13 13-13s13 5 13 13z" fill="${c}"/>
        </g>`,
        )
        .join('')}
      <text x="80" y="98" font-size="12" fill="#9db0ab" text-anchor="middle" font-family="monospace">tots decidiu junts</text>`,
  },
  {
    id: 'secrets',
    titol: 'CADASCÚ SAP UNA COSA',
    diu: 'Tu saps coses que els altres no. No te les donen: les has de trobar per l’hospital.',
    veu: 'Però cadascú sap coses que els altres no. Ningú no te les dona: les has d’anar a buscar tu mateix per l’hospital.',
    dibuix: `
      <g transform="translate(34,44)">
        <circle cx="0" cy="0" r="10" fill="#e8d9c5"/>
        <path d="M-14 36c0-9 6-14 14-14s14 5 14 14z" fill="#ffd23f"/>
      </g>
      <g opacity=".3">
        <circle cx="106" cy="38" r="9" fill="#e8d9c5"/>
        <path d="M93 72c0-8 6-13 13-13s13 5 13 13z" fill="#ff4d5e"/>
      </g>
      <rect x="54" y="22" width="62" height="24" rx="3" fill="#1b2422" stroke="#ffd23f"/>
      <text x="85" y="38" font-size="13" fill="#ffd23f" text-anchor="middle" font-family="monospace">7, no 12</text>
      <text x="80" y="100" font-size="11" fill="#9db0ab" text-anchor="middle" font-family="monospace">només tu ho saps</text>`,
  },
  {
    id: 'dilema',
    titol: 'DIR-HO O CALLAR',
    diu: 'Compartir-ho fa que tot l’equip vagi millor. Però sovint va contra el teu interès.',
    veu: 'I aquí hi ha el dilema: compartir el que saps fa que tot l’equip vagi millor, però gairebé sempre va contra el teu interès personal. Cadascú té el seu objectiu privat.',
    dibuix: `
      <path d="M80 26v24" stroke="#5c6b66" stroke-width="2"/>
      <path d="M80 50 46 72M80 50l34 22" stroke="#5c6b66" stroke-width="2"/>
      <rect x="18" y="72" width="56" height="26" rx="3" fill="#13231d" stroke="#3ddc97"/>
      <text x="46" y="89" font-size="11" fill="#3ddc97" text-anchor="middle" font-family="monospace">l’equip</text>
      <rect x="86" y="72" width="56" height="26" rx="3" fill="#241317" stroke="#ff4d5e"/>
      <text x="114" y="89" font-size="11" fill="#ff4d5e" text-anchor="middle" font-family="monospace">tu</text>
      <circle cx="80" cy="22" r="7" fill="#ffd23f"/>`,
  },
  {
    id: 'preu',
    titol: 'EL PREU DE CALLAR',
    diu: 'Si calles, l’equip decideix amb el número equivocat. I algú ho paga.',
    veu:
      'I si calles, passa això: l’inventari diu dotze bosses de sang, però al congelador només n’hi ha set. Si ningú ho diu, l’equip planifica la nit amb dotze. Quan arriba el moment, no hi són. Cada cosa que amagues té un preu concret, i al final de cada moment veuràs exactament què ha costat.',
    dibuix: `
      <rect x="16" y="26" width="58" height="34" rx="3" fill="#13231d" stroke="#3ddc97"/>
      <text x="45" y="48" font-size="15" fill="#3ddc97" text-anchor="middle" font-family="monospace">12</text>
      <text x="45" y="72" font-size="9" fill="#5c6b66" text-anchor="middle" font-family="monospace">al paper</text>
      <rect x="86" y="26" width="58" height="34" rx="3" fill="#241317" stroke="#ff4d5e"/>
      <text x="115" y="48" font-size="15" fill="#ff4d5e" text-anchor="middle" font-family="monospace">7</text>
      <text x="115" y="72" font-size="9" fill="#5c6b66" text-anchor="middle" font-family="monospace">de debò</text>
      <path d="M74 43h12" stroke="#5c6b66" stroke-width="2" stroke-dasharray="3 3"/>
      <text x="80" y="96" font-size="10" fill="#ff4d5e" text-anchor="middle" font-family="monospace">ningú ho va dir</text>`,
  },
  {
    id: 'objectiu',
    titol: 'FINS A LES 06:00',
    diu: 'Cinc moments durant la nit. A cada un: busca, decidiu, actua. I es veu què ha passat.',
    veu: 'La nit té cinc moments. A cada un: busques el que saps, decidiu entre tots, fas la teva feina, i després es veu què ha passat. L’objectiu és arribar a les sis del matí amb l’hospital dret.',
    dibuix: `
      <line x1="16" y1="64" x2="144" y2="64" stroke="#3d5b63" stroke-width="2"/>
      ${[0, 1, 2, 3, 4]
        .map(
          (i) => `<circle cx="${22 + i * 29}" cy="64" r="7" fill="${i === 0 ? '#ff4d5e' : '#243439'}" stroke="#5c6b66"/>`,
        )
        .join('')}
      <text x="22" y="88" font-size="10" fill="#9db0ab" text-anchor="middle" font-family="monospace">22:10</text>
      <text x="138" y="88" font-size="10" fill="#3ddc97" text-anchor="middle" font-family="monospace">06:00</text>`,
  },
];

export class Intro {
  /**
   * @param {HTMLElement} arrel on es munta
   * @param {string} rol el càrrec triat, per acolorir
   * @param {Function} quanAcabi
   */
  constructor(arrel, rol, quanAcabi) {
    this.arrel = arrel;
    this.rol = rol;
    this.quanAcabi = quanAcabi;
    this.i = 0;
    this.veu = new Audio();
    this.ambVeu = Intro.volVeu();
    // La narració entra a la mescla pel canal de veu, com la d'en Quim: si no,
    // seria l'únic so del joc que el control de volum no pot abaixar. Aquí
    // encara no hi ha hagut cap gest de l'usuari i per tant no hi ha
    // AudioContext, així que de moment el que farà és posar-li el volum que
    // toca; quan la mescla existeixi, les veus següents hi entraran de ple.
    so.registraVeu(this.veu);
    this.munta();
  }

  munta() {
    const d = document.createElement('div');
    d.id = 'intro';
    d.innerHTML = `
      <div class="intro-caixa">
        <div class="intro-dibuix"><svg viewBox="0 0 160 110" id="intro-svg"></svg></div>
        <h2 id="intro-titol"></h2>
        <p id="intro-diu"></p>
        <div class="intro-punts" id="intro-punts"></div>
        <div class="intro-botons">
          <button id="intro-salta">Saltar</button>
          <button id="intro-seguent">Següent</button>
        </div>
      </div>`;
    this.arrel.appendChild(d);
    this.node = d;

    d.querySelector('#intro-salta').onclick = () => this.acaba();
    d.querySelector('#intro-seguent').onclick = () => this.avanca();

    this.tecla = (e) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') {
        e.preventDefault();
        this.avanca();
      }
      if (e.code === 'Escape') this.acaba();
    };
    addEventListener('keydown', this.tecla);
    this.pinta();
  }

  pinta() {
    const p = PANTALLES[this.i];
    if (!p) return this.acaba();
    const n = this.node;
    n.querySelector('#intro-svg').innerHTML = p.dibuix;
    n.querySelector('#intro-titol').textContent = p.titol;
    n.querySelector('#intro-diu').textContent = p.diu;
    n.querySelector('#intro-punts').innerHTML = PANTALLES.map(
      (_, i) => `<i class="${i === this.i ? 'ara' : i < this.i ? 'feta' : ''}"></i>`,
    ).join('');
    n.querySelector('#intro-seguent').textContent =
      this.i === PANTALLES.length - 1 ? 'Comencem' : 'Següent';
    n.style.setProperty('--c', COLORS[this.rol] || '#3ddc97');
    this.parla(p.id);
  }

  avanca() {
    this.i++;
    if (this.i >= PANTALLES.length) return this.acaba();
    this.pinta();
  }

  parla(id) {
    if (!this.ambVeu) return;
    // El volum es torna a aplicar a cada frase: si el jugador ha tocat el
    // control durant una partida anterior de la mateixa pestanya, la intro
    // que es torni a veure ha de sortir al volum que ell va deixar.
    so.registraVeu(this.veu);
    this.veu.src = `veu/intro-${id}.mp3`;
    // Si el navegador bloqueja la reproducció automàtica no passa res: el
    // text sempre és a la pantalla.
    this.veu.play().catch(() => {});
  }

  acaba() {
    this.veu?.pause();
    this.node?.remove();
    removeEventListener('keydown', this.tecla);
    try {
      localStorage.setItem('codi-vermell-intro', 'vista');
    } catch {
      /* navegació privada: tornarà a sortir, tampoc passa res */
    }
    this.quanAcabi?.();
  }

  /** Només surt el primer cop: tornar-la a veure cada partida cansa. */
  static jaVista() {
    try {
      return localStorage.getItem('codi-vermell-intro') === 'vista';
    } catch {
      return false;
    }
  }

  static volVeu() {
    try {
      return localStorage.getItem('codi-vermell-veu') !== 'no';
    } catch {
      return true;
    }
  }
}

export { PANTALLES };
