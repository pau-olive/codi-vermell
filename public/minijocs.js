/* ==========================================================================
   CODI VERMELL — els tres minijocs del peu del llit
   --------------------------------------------------------------------------
   Davant d'un llit pots fer tres coses, i aquestes tres coses són el joc.
   Si fossin botons, la nit de guàrdia seria un formulari: cliques, s'omple
   una barra, i mentre s'omple no et passa res. El que fa que un hospital a
   les quatre de la matinada sigui tens no és la barra, és que mentre tens
   les mans dins d'un pacient NO MIRES QUI ENTRA. Per això els tres minijocs
   són gestos que ocupen els dits i tapen la vista, i per això duren el que
   duren.

   Les tres decisions grosses, i el perquè:

   · TRES GESTOS DIFERENTS, NO TRES VELOCITATS DEL MATEIX.
     Mirar és PICAR a temps (ritme), curar és PRÉMER I DEIXAR ANAR al punt
     (precisió), canviar la fitxa és ESCRIURE (seqüència llarga). Si els tres
     fossin «prem l'espai quan s'il·lumini», el jugador no notaria que està
     fent coses diferents, i la fitxa —que és la jugada del traïdor— se sentiria
     igual que prendre el pols. El gest ha de dir què estàs fent.

   · EL RELLOTGE NO ÉS UNA TRAMPA, ÉS UN COMPTADOR DE QUANT T'HI ESTÀS.
     Les durades de l'encàrrec (2 s / 3 s / 3 s) són el que costa fer-ho BÉ,
     no un termini que et mata. Quan la barra s'acaba, el minijoc NO falla:
     entra en «fora de temps», es posa en vermell i el comptador puja. Aquí
     el càstig per fallar ja existeix i és el bo —t'allargues, i a l'hospital
     allargar-se vol dir que algú et veu—, així que no cal afegir-n'hi cap de
     fals. Fallar = repetir el gest, mai perdre l'acció.

   · ESC SEMPRE FUNCIONA, I NO HA FET RES.
     Qualsevol dels tres es pot deixar a mitges. Mirar i curar tornen `false`,
     la fitxa torna `null`. Deixar-ho no és un fracàs: és retirar la mà perquè
     has sentit passes al passadís, i és una jugada legítima —sobretot la del
     traïdor, que ha de poder abortar.

   · EL PUNTER ES DEIXA ANAR I ES POT JUGAR TOT AMB TECLES.
     Amb el punter capturat el ratolí mou la càmera, i a més el navegador
     congela `clientX/clientY`: cap clic arribaria aquí. Per això s'allibera
     en obrir. No es torna a capturar en acabar a propòsit: `requestPointerLock`
     vol un gest de l'usuari i qui mana sobre la càmera és el joc, no nosaltres.
     (Deixar-lo anar té un efecte lateral que ens va bé: el joc buida les
     tecles premudes, així que no es queda caminant sol mentre jugues.)

   · ES SENTEN. Un gest sense so no es nota que ha passat, i aquí el jugador
     està mirant una franja de tres píxels: la confirmació ha d'arribar per
     una altra porta. Cada minijoc té la seva veu i és la de l'aparell que
     tens a les mans —el monitor pita, el segell pica, la cartolina
     ratlla—, no una fanfàrria. L'únic so que no surt de cap aparell és el
     batec del minijoc de la fitxa, i és a posta: és el teu.

   · TRES ACCIONS, CATORZE MINIJOCS: CADA ACCIÓ TÉ VARIANTS.
     En una nit es mira vint vegades. Amb un sol minijoc per acció, a la
     cinquena ja no es juga: es repeteix de memòria, i un gest que es fa de
     memòria deixa de tapar la vista —que és tota la raó de ser d'això—.
     Per això cada acció té diverses maneres de fer-se i se'n tria una a
     l'atzar, mai dues vegades la mateixa seguida (19/10: de vuit a catorze,
     dues variants noves per acció, reutilitzant el mateix motor de judici
     —`finestra()`, la franja que s'eixampla, la safata de lletres— que les
     originals):

       mirar  → auscultar (l'electro) · pols (el ritme) · pupil·les (la llum)
                · saturació (el pulsioxímetre) · reompliment capil·lar
       curar  → estabilitzar (prem i deixa) · compressions (ritme sostingut)
                · hemorràgia (seqüència d'instruments) · la via (seqüència,
                un altre ritual) · la mascareta (ritme, més lent)

     Les variants d'una acció NO canvien ni el que es demana ni el que costa:
     totes les de mirar es juguen en els mateixos ~2 s i totes les de curar en ~3 s, perquè l'equilibri de la nit està mesurat amb aquests
     números (vegeu `server/nit.js`) i una variant més curta seria una drecera.
     El que canvia és el GEST, i per tant el que has d'aprendre a fer.

   Contracte:
     mirar(arrel, { nom, sala })            → Promise<boolean>
     curar(arrel, { nom, color, sala })     → Promise<boolean>

   Les tres accepten `variant` a les opcions per demanar-ne una de concreta
   (el banc de proves i les proves automàtiques ho fan servir); el joc no la
   passa mai, i llavors es tria sola.
   ========================================================================== */

'use strict';

// Només per sonar. Si `so.js` no hi fos o canviés, els minijocs es juguen
// igual: cada crida va embolicada i el pitjor que pot passar és el silenci.
import { so } from './so.js';

/* ------------------------------------------------------------------ dades */

/** Els tres codis de triatge. El to surt de les variables del projecte. */
const COLORS = {
  roig: { nom: 'ROIG', to: '#ff4d5e', diu: 'crític' },
  groc: { nom: 'GROC', to: '#ffd23f', diu: 'urgent' },
  verd: { nom: 'VERD', to: '#3ddc97', diu: 'pot esperar' },
};
const ORDRE_COLORS = ['roig', 'groc', 'verd'];

/**
 * La FORMA de cada codi, que és la que fa que el joc es pugui jugar sense
 * distingir els colors.
 *
 * Són exactament les mateixes del mapa i de les fitxes dels llits
 * (`llits.js`): un daltònic que ha après que el cercle és el crític no ha de
 * tornar a aprendre-ho quan obre un minijoc. Si algú canvia les d'allà, ha de
 * canviar aquestes; hi ha una prova que ho comprova.
 */
const FORMES = { roig: 'cercle', groc: 'triangle', verd: 'quadrat' };

const FOSFOR = '#3ddc97';

/** El codi de triatge tal com es pinta a tot arreu: forma + nom + color. */
function pastilla(clau) {
  const c = COLORS[clau];
  if (!c) return '';
  return `<span class="mj-pastilla" style="--t:${c.to}"><i class="mj-forma" data-forma="${FORMES[clau]}"></i><b>${c.nom}</b></span>`;
}

/** La línia que recorda què diu la fitxa del llit que estàs tocant. */
function fitxaAlsPeus(clau) {
  const c = COLORS[clau];
  if (!c) return '';
  return `<p class="mj-codi">fitxa als peus del llit: ${pastilla(clau)} · ${c.diu}</p>`;
}

/* Durades de referència: el que costa fer-ho net. No són terminis. */
const DURADA = { mirar: 2000, curar: 3000 };

/* Només hi pot haver un minijoc obert. Si n'arriba un altre, el de davant es
   cancel·la: val més que el jugador perdi una acció que quedar-se amb dues
   capes de teclat barallant-se pel mateix espai. */
let obert = null;

/* --------------------------------------------------------------- utilitats */

const quantitat = (n) => n.toFixed(1).replace('.', ',');
const entre = (v, a, b) => Math.max(a, Math.min(b, v));
const atzar = (a, b) => a + Math.random() * (b - a);

/** Les tecles «de debò» d'aquest joc: espai o entrada. Cap d'elles és una
 *  tecla de moviment, perquè el jugador ve de caminar amb WASD i no ha de
 *  tocar res que li recordi a conduir. */
const esConfirmar = (codi) => codi === 'Space' || codi === 'Enter' || codi === 'NumpadEnter';

/** La lletra d'una tecla, en majúscula, o '' si no és una lletra. */
const lletraDe = (e) => {
  const k = e.key?.toUpperCase?.() || '';
  return /^[A-ZÀ-Ü]$/.test(k) ? k : '';
};

/**
 * LES LLETRES QUE ARRIBEN MENTRE LA TINTA S'EIXUGA ES GUARDEN, NO ES PERDEN.
 *
 * La tinta (el retard entre lletra i lletra de la fitxa i de l'hemorràgia)
 * és cadència, no un filtre. Abans, una tecla premuda dins d'aquell retard
 * s'ignorava en silenci, i qui escriu «ROIG» com escriu qualsevol paraula —a
 * cent i escaig mil·lisegons per lletra— perdia la O sense saber-ho, la I
 * queia on tocava la O i era TACA. Escriure de pressa i bé acabava sent
 * fallar, que és el pitjor que pot fer un minijoc. Ara les lletres esperen
 * el seu torn i s'escriuen a la cadència de la tinta: el gest dura el mateix,
 * però el que has teclejat és el que queda escrit.
 */
function cuaDeLletres() {
  const cua = [];
  return {
    desa(e) { if (cua.length < 8) cua.push({ code: e.code, key: e.key }); },
    treu() { return cua.shift(); },
    buida() { cua.length = 0; },
    get n() { return cua.length; },
  };
}

/* ------------------------------------------------------------------- la veu

   Tot el que sona aquí surt d'un aparell que tens a un pam: va al bus `sec`
   (sense cua de passadís) i SENSE posició, perquè no ve de cap lloc del
   mapa, ve de les teves mans. És la diferència amb els sons de `llits.js`,
   que sí que venen d'un llit concret i a vint metres.

   Cada so va dins d'un `try`: un minijoc que peta perquè no s'ha pogut fer
   un bip seria canviar una molèstia per una partida perduda.
*/
const veu = {
  /** El context d'àudio vol un gest de l'usuari; obrir un minijoc ho és. */
  desperta() { try { so.desperta?.(); } catch { /* mut i avall */ } },

  /** Un bip de monitor: el batec que has encertat. */
  bip() {
    try {
      so.to?.('sine', 1760, 1760, { pic: 0.1, durada: 0.075, atac: 0.003, eco: 'sec', varia: 0.002 });
    } catch { /* mut */ }
  },

  /** Un pas fet: dues notes que pugen, i com més avançat, més amunt. */
  pas(i) {
    try {
      const f = [466.16, 587.33, 739.99][i] || 587.33;
      so.to?.('triangle', f, f, { pic: 0.14, durada: 0.13, atac: 0.004, eco: 'sec', varia: 0.004 });
      so.to?.('triangle', f * 1.5, f * 1.5, { pic: 0.09, durada: 0.2, atac: 0.004, retard: 0.06, eco: 'sec', varia: 0.004 });
    } catch { /* mut */ }
  },

  /** Res greu: un brunzit curt d'aparell que diu que no. */
  no() {
    try {
      so.to?.('square', 148, 116, { pic: 0.1, durada: 0.15, atac: 0.004, talla: 650, eco: 'sec' });
    } catch { /* mut */ }
  },

  /** La mà que es tanca sobre una tecla: el clic de prémer. */
  clic(agut = false) {
    try {
      so.bufec?.({ tipus: 'bandpass', f0: agut ? 2600 : 1500, q: 5, pic: 0.11, durada: 0.028, atac: 0.001, eco: 'sec' });
    } catch { /* mut */ }
  },

  /** El pit que s'enfonsa sota les mans: greu, sord i sense cap to clar. */
  pit() {
    try {
      so.bufec?.({ f0: 420, f1: 88, q: 0.7, pic: 0.36, durada: 0.1, atac: 0.002, eco: 'sec', varia: 0.05 });
      so.to?.('sine', 96, 62, { pic: 0.16, durada: 0.12, atac: 0.004, eco: 'sec', varia: 0.03 });
    } catch { /* mut */ }
  },

  /**
   * El rascle sobre la cartolina: paper, no un bip.
   *
   * S'encarreguen dos rascats per passada amb `retard` en comptes de fer-ne
   * un per fotograma: a tres imatges per segon, un so per fotograma seria un
   * tartamudeig, i un sol so de 460 ms no es podria tallar quan el jugador
   * deixa anar l'espai a mitges. Dos trossos curts no es noten tallats.
   */
  rascada(retard = 0) {
    try {
      so.bufec?.({ tipus: 'bandpass', f0: 2300, f1: 950, q: 1.3, pic: 0.1, durada: 0.19, atac: 0.012, retard, eco: 'sec', varia: 0.08 });
    } catch { /* mut */ }
  },

  /** El segell que marca. Un cop de fusta sobre cartó. */
  cop() {
    try {
      so.bufec?.({ f0: 900, f1: 170, q: 0.8, pic: 0.42, durada: 0.13, atac: 0.002, eco: 'sec' });
      so.to?.('triangle', 128, 78, { pic: 0.2, durada: 0.17, atac: 0.003, eco: 'sec', varia: 0.02 });
    } catch { /* mut */ }
  },

  /** Tot fet. Tres notes que es tanquen; mai una fanfàrria. */
  llest() {
    try {
      [587.33, 783.99, 1174.66].forEach((f, i) => {
        so.to?.('triangle', f, f, { pic: 0.13 - i * 0.03, durada: 0.3 - i * 0.05, atac: 0.008, retard: i * 0.075, eco: 'cambra', varia: 0.003 });
      });
    } catch { /* mut */ }
  },

  /**
   * EL TEU BATEC, amb `retard` segons de marge.
   *
   * El marge no és un caprici: aquest joc es prova en una màquina que dibuixa
   * dues imatges per segon, i un batec disparat des del fotograma arriba
   * quan arriba —fins a mig segon tard—, de manera que el cor va a batzegades
   * i deixa de ser un cor. `so.js` encarrega la nota al rellotge d'àudio, que
   * no s'immuta encara que el dibuix s'ofegui: per això els batecs
   * s'encarreguen per endavant i amb l'instant exacte.
   */
  batec(retard, forca = 1) {
    try {
      so.bufec?.({ f0: 150, f1: 48, q: 0.9, pic: 0.5 * forca, durada: 0.12, atac: 0.004, retard, eco: 'sec' });
      so.bufec?.({ f0: 120, f1: 42, q: 0.9, pic: 0.3 * forca, durada: 0.1, atac: 0.004, retard: retard + 0.17, eco: 'sec' });
    } catch { /* mut */ }
  },
};

/* ============================================================== la bastida
   Tot el que comparteixen els tres: la capa, la capçalera amb qui tens al
   llit, el rellotge, el peu amb les tecles, el bucle de fotogrames i el
   teclat. Els minijocs només escriuen dins del cos i criden `acaba()`.
   ========================================================================= */

class Sessio {
  /**
   * @param {HTMLElement} arrel  on penjar-ho (es treu sempre en acabar)
   * @param {object} conf  mena, gest, sota, nom, sala, durada, accent,
   *                       cancellat (què es torna amb ESC), pistes, exposa
   */
  constructor(arrel, conf) {
    this.conf = conf;
    this.arrel = arrel || document.body;
    this.acabada = false;
    this.t0 = performance.now();
    this.foraDeTemps = false;
    // Quant fa que no es repinta la pantalla. Vegeu `retard()`.
    this.dt = 16;
    this.tPintat = 0;
    this.promesa = new Promise((res) => { this.entrega = res; });

    // El ratolí, per la càmera, no per aquí. Vegeu la capçalera del fitxer.
    try { document.exitPointerLock?.(); } catch { /* si no hi era, tant se val */ }
    // Obrir un minijoc és un gest de l'usuari, que és justament el que el
    // navegador demana per deixar sonar res. Val per a la pàgina de proves,
    // on ningú no ha despertat l'àudio abans.
    veu.desperta();

    const c = conf.accent || FOSFOR;
    this.capa = document.createElement('div');
    this.capa.className = 'mj';
    this.capa.dataset.mena = conf.mena;
    // Quina VARIANT de l'acció s'està jugant. Va al DOM perquè el CSS hi pugui
    // agafar (cada variant té la seva pell) i perquè les proves sàpiguen què
    // els ha tocat sense endevinar-ho pel contingut de la caixa.
    if (conf.variant) this.capa.dataset.variant = conf.variant;
    // L'instant en què s'ha obert, amb el rellotge de la pàgina. És l'únic
    // ganxo que hi ha per poder JUGAR això des d'una prova: en una màquina
    // que dibuixa cinc imatges per segon no es pot esperar a veure una porta
    // encesa per prémer-hi: quan es veu, ja ha passat. Amb l'instant d'obrir
    // i les constants del minijoc, una prova sap quan cau cada batec, que és
    // el que sap també el jugador que hi juga mirant.
    this.capa.dataset.t0 = String(Math.round(this.t0));
    this.capa.style.setProperty('--c', c);
    this.capa.setAttribute('role', 'dialog');
    this.capa.setAttribute('aria-modal', 'true');
    this.capa.setAttribute('aria-label', conf.gest);
    /* L'ORDRE VA A DALT I GROSSA, NO AL PEU. Abans la tecla i el que s'havia
       de fer eren a la línia de sota, en lletra petita i grisa, i el jugador
       que obria un minijoc per primera vegada mirava el dibuix, no el peu:
       en Pau en va trobar d'«impossibles» que només eren mal explicats. Ara
       la primera cosa que es llegeix sota el nom del gest és QUÈ PREMS i
       QUAN, amb la tecla dibuixada, i canvia a cada fase (`pistes()`). */
    this.capa.innerHTML = `
      <div class="mj-fons"></div>
      <div class="mj-caixa">
        <header class="mj-cap">
          <span class="mj-gest"><b>${conf.gest}</b><i>${conf.sota}</i></span>
          <span class="mj-qui">
            <b>${conf.nom || 'PACIENT'}</b>
            <i>${conf.sala || ''}</i>
          </span>
        </header>
        <div class="mj-rellotge">
          <div class="mj-barra"><i></i></div>
          <span class="mj-xifra">${quantitat(conf.durada / 1000)} s</span>
        </div>
        <p class="mj-ordre mj-pistes">${conf.pistes || ''}</p>
        <p class="mj-avis" hidden></p>
        <p class="mj-tardana" hidden></p>
        <div class="mj-cos"></div>
        <footer class="mj-peu">
          <span class="mj-deixar"><kbd>ESC</kbd> deixar-ho</span>
        </footer>
      </div>`;
    this.arrel.appendChild(this.capa);

    this.caixa = this.capa.querySelector('.mj-caixa');
    this.cos = this.capa.querySelector('.mj-cos');
    this.ampolla = this.capa.querySelector('.mj-barra > i');
    this.xifra = this.capa.querySelector('.mj-xifra');
    this.avis = this.capa.querySelector('.mj-avis');
    this.tardana = this.capa.querySelector('.mj-tardana');

    this.lliga();
  }

  /* ------------------------------------------------------------- el teclat
     Es captura a `window` en fase de captura i es para la propagació: els
     tres escoltadors de tecles del joc 3D són de bombolla a `window`, així
     que així no reben ni una W mentre dura el minijoc. Es deixen passar les
     combinacions amb Ctrl/Alt/Meta perquè el navegador continuï sent un
     navegador (F5, les eines de desenvolupament, canviar de pestanya). */
  lliga() {
    const meu = (e) => !(e.ctrlKey || e.altKey || e.metaKey);

    this.enBaix = (e) => {
      if (!meu(e)) return;
      // Es continua parant la propagació encara que el minijoc ja estigui
      // decidit: una segona tecla de més (un ESPAI que rebota) arribaria al
      // joc de sota i el faria saltar. Vegeu `desUneix`.
      e.stopImmediatePropagation();
      if (this.acabada) return;
      if (e.code === 'Escape') { e.preventDefault(); this.acaba(this.conf.cancellat, 'esc'); return; }
      // Repetició automàtica fora: la del sistema operatiu convertiria
      // qualsevol gest de prémer en una metralleta.
      if (!e.repeat && this.tecla) this.tecla(e);
      if (esConfirmar(e.code) || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
    };
    /* ELS `keyup` ES DEIXEN PASSAR. Abans també es tallaven, i qui obria un
       minijoc caminant (la W premuda) la deixava anar a dins: el joc no se
       n'assabentava mai i, en tancar, el personatge continuava caminant sol
       contra la paret. Al joc de sota un `keyup` només treu una tecla de la
       llista de premudes (i la E, que ja no té cap acció pendent), així que
       deixar-lo arribar no li pot fer fer res que no toqui. */
    this.enAlt = (e) => {
      if (!meu(e)) return;
      if (!this.acabada && this.amunt) this.amunt(e);
    };
    /* Si la finestra perd el focus amb l'espai premut (una notificació, un
       Alt+Tab), el `keyup` no arribarà mai: es fa com si s'hagués deixat
       anar, perquè cap gest d'aguantar no es quedi enganxat. */
    this.enPerdre = () => {
      if (!this.acabada && this.amunt) this.amunt({ code: 'Space', key: ' ', perdut: true });
      if (!this.acabada && this.clicAlt) this.clicAlt({ perdut: true });
    };
    // El ratolí serveix per a tot el que serveix l'espai: qui tingui la mà
    // al ratolí no ha d'anar a buscar el teclat per prémer una cosa.
    this.enClic = (e) => { if (!this.acabada && this.clic) this.clic(e); };
    this.enClicAlt = (e) => { if (!this.acabada && this.clicAlt) this.clicAlt(e); };

    addEventListener('keydown', this.enBaix, true);
    addEventListener('keyup', this.enAlt, true);
    this.capa.addEventListener('mousedown', this.enClic);
    addEventListener('mouseup', this.enClicAlt, true);
    addEventListener('blur', this.enPerdre);

    this.fotograma = this.fotograma.bind(this);
    this.raf = requestAnimationFrame(this.fotograma);
  }

  /**
   * Deixa d'escoltar. Es crida una mica DESPRÉS d'acabar, no al moment.
   *
   * El gest que tanca un minijoc és una tecla (o un botó del ratolí) que
   * encara s'ha de deixar anar, i si es desenganxa tot a l'instant aquell
   * `keyup` o `mouseup` cau al joc de sota, que es pensa que és seu. Dues
   * dècimes de sordesa no es noten i ho eviten. Però si mentrestant s'obre
   * un altre minijoc, aquest es desenganxa a l'acte (ho fa `nova`): si no,
   * seria ell qui s'empassaria les tecles del nou.
   */
  desUneix() {
    if (this.desunit) return;
    this.desunit = true;
    if (obert === this) obert = null;
    removeEventListener('keydown', this.enBaix, true);
    removeEventListener('keyup', this.enAlt, true);
    removeEventListener('mouseup', this.enClicAlt, true);
    removeEventListener('blur', this.enPerdre);
  }

  /* ------------------------------------------------------------- el rellotge
     Mostra el temps que queda. Quan s'acaba no passa res dolent de cop: es
     posa vermell i compta cap amunt. Vegeu la capçalera del fitxer. */
  fotograma(ara) {
    if (this.acabada) return;
    this.raf = requestAnimationFrame(this.fotograma);
    const t = ara - this.t0;
    // Mitjana suau: un fotograma solt que triga no ha de moure les regles.
    if (this.tPintat) this.dt = this.dt * 0.7 + (t - this.tPintat) * 0.3;
    this.tPintat = t;
    const restant = this.conf.durada - t;

    this.ampolla.style.width = `${entre(restant / this.conf.durada, 0, 1) * 100}%`;
    if (restant >= 0) {
      this.xifra.textContent = `${quantitat(restant / 1000)} s`;
    } else {
      this.xifra.textContent = `+${quantitat(-restant / 1000)} s`;
      if (!this.foraDeTemps) {
        this.foraDeTemps = true;
        this.capa.classList.add('mj-tard');
        this.tardana.textContent = this.conf.tard || "T'HI ESTÀS ALLARGANT";
        this.tardana.hidden = false;
      }
    }
    if (this.pinta) this.pinta(t, ara);
  }

  /**
   * Quin instant és ARA, de debò.
   *
   * Això no és un detall: els gestos es jutgen amb aquest rellotge i no amb
   * el del darrer fotograma pintat. Si es fes servir el del fotograma, en una
   * màquina que va a 20 imatges per segon la finestra bona es desplaçaria fins
   * a 50 ms respecte del que el jugador veu, i deixar anar l'espai al mig de
   * la franja comptaria com fallar. Es va veure provant-ho en un servidor
   * sense targeta gràfica, on el minijoc de curar es feia impossible.
   */
  temps() { return performance.now() - this.t0; }

  /**
   * Quant de temps fa que la pantalla menteix.
   *
   * El jugador reacciona al que VEU, i el que veu és el darrer fotograma
   * pintat. En un ordinador que va bé això són 16 ms i no importa; en una
   * màquina sense targeta gràfica —el servidor on es proven aquestes coses
   * va a TRES imatges per segon dins del joc 3D— el darrer fotograma pot
   * tenir mig segon, i llavors el joc jutja amb un rellotge que el jugador
   * no pot veure: la porta es pinta encesa quan el batec ja ha passat, i
   * picar-hi compta com fallar.
   *
   * Per això cada minijoc amplia el que accepta amb aquest retard. No fa el
   * joc més fàcil on va fi (16 ms no es noten); fa que allà on va a batzegades
   * continuï sent honest, que és diferent.
   *
   * El topall de 90 ms no és arbitrari: compensa fins a unes quinze imatges
   * per segon, que és el límit del que una persona pot seguir. Més avall no
   * s'hi val a regalar marge —amb mig segon de coixí la porta es quedaria
   * encesa gairebé sempre i el gest desapareixeria—, i a tres imatges per
   * segon el problema no és el minijoc: és que el joc sencer no es pot jugar.
   */
  retard() { return Math.min(Math.max(this.dt, 16), 90); }

  /**
   * L'encert o l'errada, a TOTA la caixa: un llampec verd o una sacsejada
   * vermella de la vora. El rètol del mig es llegeix si el mires; això es veu
   * de reüll, que és on tens els ulls quan mires la franja.
   */
  marca(mena) {
    const c = this.caixa;
    if (!c) return;
    c.classList.remove('mj-be', 'mj-mal');
    void c.offsetWidth;
    c.classList.add(mena === 'be' ? 'mj-be' : 'mj-mal');
  }

  /** Un rètol curt al mig: «MASSA FORT», «ARTEFACTE»... Desapareix sol. */
  diu(text, mena = '', ms = 700) {
    if (mena === 'be' || mena === 'malament') this.marca(mena === 'be' ? 'be' : 'mal');
    this.avis.textContent = text;
    this.avis.className = `mj-avis ${mena}`;
    this.avis.hidden = false;
    clearTimeout(this.rellotgeAvis);
    // Reinicia l'animació: dos errors seguits han de pampallugar dues vegades.
    this.avis.style.animation = 'none';
    void this.avis.offsetWidth;
    this.avis.style.animation = '';
    this.rellotgeAvis = setTimeout(() => { this.avis.hidden = true; }, ms);
  }

  pistes(html) { this.capa.querySelector('.mj-pistes').innerHTML = html; }

  /**
   * Tanca i entrega el resultat.
   * Si ha sortit bé es deixa un instant de celebració (la capa es tenyeix i
   * el gest queda marcat) perquè el jugador vegi QUE ho ha aconseguit abans
   * de tornar a l'hospital; si ho deixa amb ESC, fora immediatament, que per
   * alguna cosa ho deixa.
   */
  acaba(valor, motiu = 'fet') {
    if (this.acabada) return;
    this.acabada = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rellotgeAvis);
    setTimeout(() => this.desUneix(), 180);

    this.valor = valor;
    if (motiu === 'fet') {
      this.capa.classList.add('mj-ok');
      this.capa.dataset.resultat = 'fet';
      this.rellotgeTreure = setTimeout(() => this.treu(), this.conf.celebra || 260);
    } else {
      this.capa.dataset.resultat = 'deixat';
      this.treu();
    }
  }

  /**
   * Treu la capa de la pantalla i entrega el resultat.
   *
   * Separat de `acaba` perquè es pugui avançar: un minijoc que ha sortit bé
   * es queda un moment a la pantalla celebrant-ho, i durant aquell moment
   * encara ocupa la finestra. Si en aquella estona n'arriba un altre, el que
   * se'n va no pot esperar-se el seu torn —es veurien els dos alhora—, i per
   * això `nova` el fa fora a l'instant.
   */
  treu() {
    if (this.tret) return;
    this.tret = true;
    clearTimeout(this.rellotgeTreure);
    this.capa.remove();
    this.entrega(this.valor);
  }
}

/**
 * Obre una sessió i garanteix que només n'hi ha una a la pantalla.
 *
 * Això no és una precaució teòrica: al joc es pot prémer la tecla de mirar i
 * la de canviar la fitxa gairebé alhora, i dues capes a pantalla completa
 * l'una damunt de l'altra —amb el HUD enmig— deixen el jugador sense saber
 * què està jugant ni quina tecla va a quin lloc. Qui obre una finestra que
 * tapa tota la pantalla és qui ha de respondre que n'hi hagi una de sola, i
 * no es confia en què el client ho faci bé: aquí es fa igualment.
 */
function nova(arrel, conf) {
  const anterior = obert;
  anterior?.acaba(anterior.conf.cancellat, 'esc');
  anterior?.desUneix();
  anterior?.treu();          // encara que estigués celebrant: fora ara
  // I si per un camí que no hem previst (dues còpies del mòdul, un client que
  // ha perdut el fil) en queda alguna de penjada, també fora.
  for (const v of document.querySelectorAll('.mj[data-mena]')) v.remove();
  const s = new Sessio(arrel, conf);
  obert = s;
  return s;
}


/* ====================================================== el ritme, en un lloc
   Dues de les variants de mirar i una de curar jutgen «has picat a temps?», i
   la regla ha d'estar escrita UNA vegada. Quan `mirar` la tenia duplicada
   (una còpia per dibuixar la porta i una per jutjar el cop) la porta
   s'encenia amb un batec que ja havia passat i el joc deia que havies fallat
   una cosa que havies encertat. D'aquí que el dibuix i el judici cridin
   exactament la mateixa funció.

   · `primer` és l'instant del batec número 0 (ms des que s'obre el minijoc).
   · `k >= 0` perquè abans d'obrir això no hi havia cap pacient: un batec que
     no s'ha pintat mai no es pot encertar.
   · Al costat de «tard» s'hi suma el retard de la pantalla: qui pica mirant
     un fotograma vell arriba tard per força, i no és culpa seva. Vegeu
     `Sessio.retard()`.
   ========================================================================= */
function finestra(t, { primer, periode, porta, retard = 0, vistos = null }) {
  const k = Math.round((t - primer) / periode);
  const desfase = t - (primer + k * periode);
  const dins = k >= 0 && !(vistos && vistos.has(k))
    && desfase >= -porta && desfase <= porta + retard;
  return { k, desfase, dins };
}

/* ========================================================== 1. MIRAR (~2 s)
   «Pren-li les constants.»

   Tres maneres de saber com està algú, i totes tres acaben amb un número:

     · AUSCULTAR  — l'electro: pica quan l'espiga entra a la porta.
     · POLS       — el ritme: pica amb el batec, sense cap línia que t'avisi.
     · PUPIL·LES  — la llum: atura el raig sobre la pupil·la.

   Per què mirar en té tres i no una: és l'acció que més es repeteix per
   partida (t'has d'ensumar com està cadascú abans de decidir res) i, per
   tant, la que primer s'automatitza. Les tres demanen el mateix esforç i
   duren el mateix; el que canvia és on has de posar l'atenció.
   ========================================================================= */

/* ---------------------------------------------------- 1a. AUSCULTAR (~2 s)
   GEST: picar a temps amb el batec. Surt una tira d'electro de debò que
   avança cap a l'esquerra, i al mig hi ha una porta. Quan l'espiga R entra
   dins la porta, piques. Tres batecs i ja ho tens.

   Per què aquesta és la variant de referència:

   · Picar seguint un ritme es fa de memòria a la tercera vegada; apuntar amb
     precisió, no. Per a l'acció que més es repeteix, el gest barat és el bo.

   · La tira es dibuixa també A LA DRETA de la porta, és a dir, el FUTUR.
     Això no és decoració: veure venir l'espiga és el que converteix el gest
     en anticipació en comptes de reflexos, i els reflexos són el que faria
     que un jugador lent no pogués jugar. Aquí no cal ser ràpid, cal mirar.

   · La porta és ampla (±130 ms) i es veu: el que es pot tocar està pintat.
     Una tolerància invisible sembla injusta encara quan és generosa.

   · Per què no es pot guanyar fent metralla amb l'espai: picar fora de la
     porta fa soroll a la línia (un artefacte, com a la vida) i tapa l'entrada
     un quart de segon. No et treu res; només no et deixa fer trampes.

   · I el número que en surt és de debò: les pulsacions es calculen amb els
     temps dels TEUS tres cops. El minijoc no s'inventa com està el pacient
     —això és feina del joc—, mesura el que el jugador ha mesurat.
   ------------------------------------------------------------------------ */

const PERIODE = 620;    // ms entre batecs → ~97 bpm, el pols d'algú que està mal
const FASE_R = 0.29;    // on cau l'espiga dins del cicle
const PORTA = 130;      // ms de tolerància a cada banda
const CALEN = 3;        // batecs per tenir-ho
const ARTEFACTE = 250;  // ms sords després d'un cop fora de lloc
const ENTRADA = 520;    // quan arriba el primer batec: temps de situar-se

/** L'ona, com a suma de campanes. P, Q, R, S i T, cada una al seu lloc. */
function corbaEcg(p) {
  const g = (mu, sigma, amp) => {
    let d = p - mu;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    return amp * Math.exp(-(d * d) / (2 * sigma * sigma));
  };
  return g(0.14, 0.022, 0.13) + g(0.262, 0.006, -0.12) + g(FASE_R, 0.0075, 1)
       + g(0.318, 0.009, -0.3) + g(0.47, 0.045, 0.26);
}

function mirarAuscultar(arrel, { nom, sala } = {}, variant = {}) {
  const s = nova(arrel, {
    mena: 'mirar',
    variant: variant.clau,
    gest: 'PREN-LI LES CONSTANTS',
    sota: 'tres batecs i sabràs com està',
    nom, sala,
    durada: DURADA.mirar,
    accent: FOSFOR,
    cancellat: false,
    /* El número que surt al final (les teves pulsacions) és tot el premi
       d'aquest minijoc, i amb els 260 ms de celebració per omissió, en una
       màquina que dibuixa dues imatges per segon, es pintava ZERO vegades:
       el jugador prenia el pols i no arribava a saber quin era. */
    celebra: 650,
    pistes: 'prem <kbd>ESPAI</kbd> quan el pic del batec passi per la <b>franja verda</b> · tres vegades',
  });

  s.cos.innerHTML = `
    <div class="mj-monitor">
      <canvas class="mj-ecg"></canvas>
      <div class="mj-porta"></div>
    </div>
    <ol class="mj-batecs">
      ${[1, 2, 3].map((i) => `<li><b>BATEC ${i}</b><span>—</span></li>`).join('')}
    </ol>`;

  const llenc = s.cos.querySelector('.mj-ecg');
  const ctx = llenc.getContext('2d');
  const porta = s.cos.querySelector('.mj-porta');
  const files = [...s.cos.querySelectorAll('.mj-batecs li')];

  const presos = [];        // instants (ms) dels cops bons
  const vistos = new Set(); // índexs de batec ja comptats: un batec, un cop
  let sordFins = -1;
  let fogonada = -1e9;      // quan es va encertar, per al llampec
  let brutícia = -1e9;      // quan es va errar, per a l'artefacte a la línia

  // La porta: amplada igual a la tolerància, perquè es vegi el que val.
  const xPorta = 0.6;
  let vel = 0;              // px/ms, es recalcula amb la mida real

  const batecALaPorta = (t) => finestra(t, {
    primer: ENTRADA, periode: PERIODE, porta: PORTA, retard: s.retard(), vistos,
  });

  s.pinta = (t) => {
    const ample = llenc.clientWidth || 600;
    const alt = llenc.clientHeight || 150;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (llenc.width !== Math.round(ample * dpr)) {
      llenc.width = Math.round(ample * dpr);
      llenc.height = Math.round(alt * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    vel = ample / (PERIODE * 2.6);
    const px = ample * xPorta;
    porta.style.left = `${px - PORTA * vel}px`;
    porta.style.width = `${2 * PORTA * vel}px`;

    porta.classList.toggle('encesa', batecALaPorta(t).dins);

    // La línia. Dues passades: el passat ben encès, el futur apagat, perquè
    // es vegi d'on ve el temps sense que sembli que ja ha passat.
    const tEcg = t - (ENTRADA - FASE_R * PERIODE);
    ctx.clearRect(0, 0, ample, alt);
    const mig = alt * 0.56;
    const amp = alt * 0.34;
    const soroll = Math.max(0, 1 - (t - brutícia) / ARTEFACTE);
    for (const futur of [true, false]) {
      ctx.beginPath();
      ctx.lineWidth = futur ? 1.3 : 2;
      ctx.strokeStyle = futur ? 'rgba(61,220,151,.33)' : FOSFOR;
      ctx.lineJoin = 'round';
      const x0 = futur ? px : 0;
      const x1 = futur ? ample : px + 1;
      for (let x = x0; x <= x1; x += 1) {
        const tx = tEcg + (x - px) / vel;
        const p = (((tx % PERIODE) + PERIODE) % PERIODE) / PERIODE;
        let y = mig - corbaEcg(p) * amp;
        if (!futur && soroll > 0) y += (Math.random() - 0.5) * soroll * amp * 0.9;
        if (x === x0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // El llampec de l'encert: un punt que s'infla i s'apaga sobre la porta.
    const edat = t - fogonada;
    if (edat < 320) {
      const q = 1 - edat / 320;
      ctx.beginPath();
      ctx.arc(px, mig - amp, 4 + 13 * (1 - q), 0, 7);
      ctx.strokeStyle = `rgba(221,232,228,${q})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  };

  const prova = () => {
    const ara = s.temps();
    if (ara < sordFins) return;
    const { k, dins } = batecALaPorta(ara);
    // Un segon cop sobre un batec que ja has comptat no és fallar, és un dit
    // que ha rebotat: s'ignora i prou. Cobrar-li l'artefacte castigaria el
    // jugador per una cosa que no ha fet malament.
    if (vistos.has(k)) return;
    if (!dins) {
      // Fora de lloc. No es perd res: la línia fa soroll i cal tornar-ho a
      // provar al batec següent.
      brutícia = ara;
      sordFins = ara + ARTEFACTE;
      s.diu('ARTEFACTE', 'malament', 480);
      veu.no();
      return;
    }
    vistos.add(k);
    presos.push(ara);
    fogonada = ara;
    veu.bip();
    s.marca('be');
    const i = presos.length - 1;
    const salt = i === 0 ? null : presos[i] - presos[i - 1];
    files[i].classList.add('fet');
    files[i].querySelector('span').textContent = salt ? `${Math.round(salt)} ms` : 'referència';
    if (presos.length < CALEN) return;

    // Pulsacions amb els intervals del jugador. És la seva mesura, no la nostra.
    const salts = presos.slice(1).map((v, j) => v - presos[j]);
    const mitjana = salts.reduce((a, b) => a + b, 0) / salts.length;
    const bpm = Math.round(60000 / mitjana);
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">PULS <b>${bpm}</b> bpm · constants preses</p>`);
    veu.llest();
    s.acaba(true);
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) prova(); };
  s.clic = () => prova();
  return s.promesa;
}

/* -------------------------------------------------------- 1b. POLS (~2 s)
   GEST: picar amb el batec, però SENSE la línia. Tens els dits al coll del
   pacient: una anella s'estreny i, quan arriba a l'artèria, pica. Quatre
   batecs.

   Per què aquesta variant existeix i en què es diferencia de l'electro:

   · A l'electro llegeixes una gràfica; aquí et fies d'una anella que es tanca
     i del so. És el mateix esforç amb l'atenció a un altre lloc, i per això
     la cinquena vegada que mires un pacient no és la cinquena vegada que fas
     el mateix gest.

   · L'anella que s'estreny és el futur, igual que la part dreta de la tira de
     l'electro: arriba a l'artèria exactament sobre el batec. Sense ella això
     seria un joc de reflexos, i els reflexos exclouen.

   · Quatre batecs i no tres perquè el període és més curt (540 ms, el pols
     d'algú que ja ha entrat en taquicàrdia): amb tres s'acabaria massa
     aviat, i les variants d'una acció han de costar el mateix. Vegeu la
     capçalera del fitxer.

   · Picar fora de lloc no et treu res: la mà perd el pols un moment
     («HAS PERDUT EL POLS») i el tornes a buscar al batec següent.
   ------------------------------------------------------------------------ */

const POLS = {
  periode: 540,   // ms entre batecs → ~111 bpm
  primer: 460,    // el primer batec: temps de posar els dits
  porta: 150,     // ms de tolerància a cada banda
  calen: 4,       // batecs per tenir-ho
  sord: 230,      // ms sords després d'un cop fora de lloc
};

function mirarPols(arrel, { nom, sala } = {}, variant = {}) {
  const s = nova(arrel, {
    mena: 'mirar',
    variant: variant.clau,
    gest: 'PREN-LI EL POLS',
    sota: 'quatre batecs sota els dits',
    nom, sala,
    durada: DURADA.mirar,
    accent: FOSFOR,
    cancellat: false,
    celebra: 650,
    pistes: 'prem <kbd>ESPAI</kbd> quan l’anella es tanqui sobre el <b>cercle</b> · quatre vegades',
  });

  s.cos.innerHTML = `
    <div class="mj-monitor mj-coll">
      <canvas class="mj-arteria"></canvas>
      <div class="mj-diana"><b>ARA</b></div>
    </div>
    <ol class="mj-batecs">
      ${[1, 2, 3, 4].map((i) => `<li><b>BATEC ${i}</b><span>—</span></li>`).join('')}
    </ol>`;

  const llenc = s.cos.querySelector('.mj-arteria');
  const ctx = llenc.getContext('2d');
  const diana = s.cos.querySelector('.mj-diana');
  const files = [...s.cos.querySelectorAll('.mj-batecs li')];

  const presos = [];
  const vistos = new Set();
  let sordFins = -1;
  let fogonada = -1e9;
  let perdut = -1e9;
  // Fins a quin instant ja hi ha batecs encarregats al rellotge d'àudio: aquí
  // el so no és un adorn, és la meitat de la informació. Vegeu `veu.batec`.
  let batecsFins = 0;

  const batecALaPorta = (t) => finestra(t, {
    primer: POLS.primer, periode: POLS.periode, porta: POLS.porta, retard: s.retard(), vistos,
  });

  s.pinta = (t) => {
    const ample = llenc.clientWidth || 600;
    const alt = llenc.clientHeight || 150;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (llenc.width !== Math.round(ample * dpr)) {
      llenc.width = Math.round(ample * dpr);
      llenc.height = Math.round(alt * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, ample, alt);

    // Els batecs s'encarreguen per endavant perquè el rellotge d'àudio els
    // col·loqui ell: disparats des del fotograma, en una màquina que en
    // dibuixa dos per segon, el pols anava a salts de mig segon.
    const ara = s.temps();
    if (!batecsFins) batecsFins = POLS.primer;
    while (batecsFins < ara + 600) {
      // Els que ja han passat no es toquen: si el primer fotograma arriba
      // tard (passa, en aquesta màquina), encarregar-los tots a l'instant
      // zero seria un redoble, no un pols.
      if (batecsFins > ara - 60) veu.batec((batecsFins - ara) / 1000, 0.8);
      batecsFins += POLS.periode;
    }

    const cx = ample / 2;
    const cy = alt * 0.52;
    const r = Math.min(alt * 0.3, 44);
    const { k, desfase, dins } = batecALaPorta(t);
    diana.classList.toggle('encesa', dins);

    // L'ARTÈRIA: un cercle que s'infla sobre el batec i torna de seguida.
    const prop = Math.exp(-((desfase / 110) ** 2));
    ctx.beginPath();
    ctx.arc(cx, cy, r * (0.84 + 0.2 * prop), 0, 7);
    ctx.fillStyle = `rgba(61,220,151,${0.1 + 0.16 * prop})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = FOSFOR;
    ctx.stroke();

    // L'ANELLA QUE S'ESTRENY: ve de fora i arriba a l'artèria sobre el batec.
    // Si el batec que ve ja no compta (l'has encertat) no es dibuixa: una
    // anella que es tanca sobre res convidaria a picar de nou.
    const seguent = desfase > 0 ? k + 1 : k;
    if (seguent >= 0 && !vistos.has(seguent)) {
      const falta = POLS.primer + seguent * POLS.periode - t;
      const q = entre(falta / POLS.periode, 0, 1);
      // L'anella ve de fora, però no de MÉS enllà de la caixa: retallada per
      // dalt i per baix semblava un arc i no una anella que es tanca, i el
      // que ha de llegir el jugador és justament que es tanca.
      const radi = Math.min(r * (0.84 + 1.5 * q), Math.min(alt, ample) * 0.46);
      ctx.beginPath();
      ctx.arc(cx, cy, radi, 0, 7);
      ctx.lineWidth = dins ? 3 : 1.6;
      ctx.strokeStyle = dins ? '#dde8e4' : `rgba(61,220,151,${0.3 + 0.4 * (1 - q)})`;
      ctx.stroke();
    }

    // El llampec de l'encert i la taca de l'errada, al mateix lloc.
    const edat = t - fogonada;
    if (edat < 300) {
      const q = 1 - edat / 300;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (0.9 + 0.9 * (1 - q)), 0, 7);
      ctx.strokeStyle = `rgba(221,232,228,${q})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (t - perdut < POLS.sord) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.5, 0, 7);
      ctx.fillStyle = 'rgba(255,77,94,.3)';
      ctx.fill();
    }
  };

  const prova = () => {
    const ara = s.temps();
    if (ara < sordFins) return;
    const { k, dins } = batecALaPorta(ara);
    if (vistos.has(k)) return;   // el dit ha rebotat: no és fallar
    if (!dins) {
      perdut = ara;
      sordFins = ara + POLS.sord;
      s.diu('HAS PERDUT EL POLS', 'malament', 480);
      veu.no();
      return;
    }
    vistos.add(k);
    presos.push(ara);
    fogonada = ara;
    veu.bip();
    s.marca('be');
    const i = presos.length - 1;
    const salt = i === 0 ? null : presos[i] - presos[i - 1];
    files[i].classList.add('fet');
    files[i].querySelector('span').textContent = salt ? `${Math.round(salt)} ms` : 'referència';
    if (presos.length < POLS.calen) return;

    const salts = presos.slice(1).map((v, j) => v - presos[j]);
    const mitjana = salts.reduce((a, b) => a + b, 0) / salts.length;
    const bpm = Math.round(60000 / mitjana);
    // Si els TEUS intervals ballen molt, el que has mesurat és un pols que no
    // es deixa comptar. És el número que t'enduus, amb el seu dubte inclòs.
    const ball = Math.max(...salts) - Math.min(...salts);
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">PULS <b>${bpm}</b> bpm · ${
      ball < 110 ? 'ritme regular' : 'ritme irregular'
    }</p>`);
    veu.llest();
    s.acaba(true);
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) prova(); };
  s.clic = () => prova();
  return s.promesa;
}

/* ---------------------------------------------------- 1c. PUPIL·LES (~2 s)
   GEST: aturar un punt de llum. Passes la llanterna per davant dels ulls —el
   raig va i ve— i l'has d'aturar justament sobre la pupil·la. Tres mirades:
   l'ull dret, l'esquerre i el reflex consensual (il·lumines un i mires
   l'altre, que també s'ha de tancar).

   Per què aquesta variant:

   · És l'única de mirar que NO va amb el ritme: aquí no hi ha cap batec, hi
     ha un punt que es mou i un lloc on ha de parar. Qui s'hagi fet un callo
     amb l'electro no té res a fer de memòria.

   · El raig va i ve a poc a poc (760 ms per passada) i la pupil·la es veu: el
     gest és esperar el moment, no reaccionar-hi. Tornem a no demanar
     reflexos.

   · Si la llum no cau on toca, la pupil·la no es mou i ho diu («NO
     REACCIONA»); el raig continua anant i venint i ho tornes a provar. Com a
     la resta del fitxer: fallar costa temps, mai l'acció.

   · I si t'hi encalles, la pupil·la s'eixampla (fins a dues errades): la
     mateixa mà que tremola menys de la variant de curar. No és el joc
     perdonant d'amagat, és que ja saps què has de fer i repetir-ho igual no
     ensenya res.
   ------------------------------------------------------------------------ */

/* Els números, amb temps de persona (19/10). Abans la pupil·la feia el 15 %
   d'un recorregut de 760 ms: 114 ms en total, ±57, i el raig arrencava als
   240 ms, abans que ningú hagués trobat on era la pupil·la. Amb l'error
   normal d'algú que anticipa (σ ≈ 60 ms) això és encertar-ne poc més de la
   meitat, i en calen tres seguides. Ara són 200 ms (±100) i el raig espera
   quatre dècimes; tot plegat costa el mateix que les altres dues mirades.
   (Amb 176 ms, el jugador simulat de `minijocs-huma.js` encara en fallava
   una de cada deu a 20 fps: era la més justa de les catorze.) */
const PUPILA = {
  passada: 800,     // ms que triga el raig a travessar d'una banda a l'altra
  entrada: 400,     // ms abans que el raig arrenqui: temps de veure on vas
  zona: 0.25,       // amplada de la pupil·la, en fracció del recorregut
  cec: 280,         // ms que la llum no val res després d'errar
  mirades: [
    { nom: 'ULL DRET', diu: 'resposta directa', ull: 0 },
    { nom: 'ULL ESQUERRE', diu: 'resposta directa', ull: 1 },
    { nom: 'REFLEX CONSENSUAL', diu: 'il·lumines un, es tanca l’altre', ull: 1, creuat: 0 },
  ],
};

function mirarPupilles(arrel, { nom, sala } = {}, variant = {}) {
  const s = nova(arrel, {
    mena: 'mirar',
    variant: variant.clau,
    gest: 'MIRA-LI LES PUPIL·LES',
    sota: 'atura la llum sobre la pupil·la',
    nom, sala,
    durada: DURADA.mirar,
    accent: FOSFOR,
    cancellat: false,
    celebra: 650,
    pistes: 'prem <kbd>ESPAI</kbd> quan la llum passi per la <b>zona verda</b> · tres vegades',
  });

  s.cos.innerHTML = `
    <div class="mj-ulls">
      ${[0, 1].map((i) => `
        <div class="mj-ull" data-ull="${i}">
          <i class="mj-iris"><b class="mj-pupila"></b></i>
          <span>${i === 0 ? 'DRET' : 'ESQUERRE'}</span>
        </div>`).join('')}
    </div>
    <ol class="mj-passes">
      ${PUPILA.mirades.map((m, i) => `<li data-i="${i}"><b>${i + 1}</b><span>${m.nom}</span></li>`).join('')}
    </ol>
    <div class="mj-mesura">
      <p class="mj-que"><b></b><i></i></p>
      <div class="mj-carril">
        <div class="mj-zona"></div>
        <div class="mj-llum"></div>
      </div>
      <div class="mj-escala"><span>temporal</span><span>nasal</span></div>
    </div>`;

  const ulls = [...s.cos.querySelectorAll('.mj-ull')];
  const fitxes = [...s.cos.querySelectorAll('.mj-passes li')];
  const carril = s.cos.querySelector('.mj-carril');
  const zona = s.cos.querySelector('.mj-zona');
  const llum = s.cos.querySelector('.mj-llum');
  const que = s.cos.querySelector('.mj-que');

  let i = 0;              // quina mirada toca
  let banda = [0, 0];     // on és la pupil·la, en fracció del carril
  let cecFins = -1;
  const errades = [0, 0, 0];
  let total = 0;

  /** On és el raig ara: va i ve, i abans de `entrada` encara no ha sortit. */
  const posicio = (t) => {
    const tt = Math.max(0, t - PUPILA.entrada);
    const f = (tt % (2 * PUPILA.passada)) / PUPILA.passada;  // 0..2
    return f <= 1 ? f : 2 - f;
  };

  let centre = 0.5;
  /**
   * Planta la pupil·la de la mirada que toca.
   *
   * `mou` diu si canvia de lloc. Canvia quan passes a la mirada següent (és
   * un altre ull), però NO quan falles: abans es movia també en fallar, i
   * aleshores cada errada et deixava amb una cosa nova per mirar just quan
   * ja havies agafat el compàs del raig. Ara la pupil·la es queda on era i
   * només s'eixampla, com la franja de curar.
   */
  const planta = (mou = true) => {
    const m = PUPILA.mirades[i];
    // La pupil·la s'eixampla si t'hi encalles, i es veu. Vegeu la capçalera.
    const ample = PUPILA.zona * (1 + Math.min(2, errades[i]) * 0.25);
    if (mou) centre = atzar(0.18 + ample / 2, 0.82 - ample / 2);
    centre = entre(centre, ample / 2 + 0.02, 0.98 - ample / 2);
    banda = [centre - ample / 2, centre + ample / 2];
    zona.style.left = `${banda[0] * 100}%`;
    zona.style.width = `${ample * 100}%`;
    // Al DOM, com la franja de curar: el que el joc jutja es pot comprovar.
    carril.dataset.min = banda[0].toFixed(3);
    carril.dataset.max = banda[1].toFixed(3);
    que.querySelector('b').textContent = m.nom;
    que.querySelector('i').textContent = errades[i] ? `${m.diu} · t’obro marge` : m.diu;
    zona.classList.toggle('ampla', errades[i] > 0);
    ulls.forEach((u, j) => u.classList.toggle('mirant', j === m.ull));
    fitxes.forEach((f, j) => f.classList.toggle('ara', j === i));
  };

  s.pinta = (t) => {
    const m = PUPILA.mirades[i];
    if (!m) return;
    const p = posicio(t);
    llum.style.left = `${p * 100}%`;
    const dins = p >= banda[0] && p <= banda[1] && t >= cecFins;
    carril.classList.toggle('encesa', dins);
    ulls[m.ull]?.classList.toggle('il', dins);
  };

  const prova = () => {
    const ara = s.temps();
    if (ara < cecFins || ara < PUPILA.entrada) return;
    const p = posicio(ara);
    // No es mira un punt, es mira el TROS que va des d'on el jugador veia la
    // llum fins a on és de debò quan prem. En un equip que va fi són el
    // mateix número; en un de lent, és l'única manera que aturar-la on es veu
    // la pupil·la compti com aturar-la a la pupil·la. Vegeu `Sessio.retard()`.
    const abans = posicio(ara - s.retard());
    const baix = Math.min(p, abans);
    const alt = Math.max(p, abans);
    const m = PUPILA.mirades[i];
    if (alt < banda[0] || baix > banda[1]) {
      errades[i] += 1;
      total += 1;
      cecFins = ara + PUPILA.cec;
      carril.classList.add('errat');
      setTimeout(() => carril.classList.remove('errat'), 240);
      s.diu('NO REACCIONA', 'malament', 480);
      veu.no();
      planta(false);
      return;
    }
    // Reacciona: la pupil·la es tanca. Al reflex consensual es tanca la de
    // l'ALTRE ull, que és justament el que s'estava comprovant.
    ulls[m.ull].classList.add('reacciona');
    if (m.creuat !== undefined) ulls[m.creuat].classList.add('reacciona');
    setTimeout(() => ulls.forEach((u) => u.classList.remove('reacciona')), 420);
    fitxes[i].classList.add('fet');
    fitxes[i].classList.remove('ara');
    veu.pas(i);
    i += 1;
    if (i >= PUPILA.mirades.length) {
      que.querySelector('b').textContent = 'REACTIVES';
      que.querySelector('i').textContent = 'isocòriques i normoreactives';
      carril.classList.remove('encesa');
      s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">PUPIL·LES <b>${
        total ? 'mandroses' : 'reactives'
      }</b> · ${total ? `${total} mirad${total === 1 ? 'a' : 'es'} de més` : 'a la primera'}</p>`);
      veu.llest();
      s.acaba(true);
      return;
    }
    s.diu('ES TANCA', 'be', 400);
    cecFins = ara + 150;
    planta();
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) prova(); };
  s.clic = () => prova();

  planta();
  return s.promesa;
}

/* ------------------------------------------------- 1d. SATURACIÓ (~2 s)
   GEST: el mateix judici que `auscultar` i `pols` —el batec que entra a la
   porta, vegeu `finestra()` a la capçalera d'aquesta secció— amb un tercer
   aparell a les mans: el pulsioxímetre al dit. No calia inventar una regla
   nova; calia un aparell que es dibuixés diferent (un sol pic al mig del
   cicle, no l'ona completa de l'electro ni l'anella del pols) perquè la
   quarta vegada que es mira algú tampoc sigui la mateixa.
   ------------------------------------------------------------------------ */

const SAT = {
  periode: 600,    // ms entre tons → ~100 bpm
  entrada: 500,    // temps de posar el dit al pulsioxímetre
  porta: 130,      // ms de tolerància a cada banda
  calen: 3,        // tons per tenir-ho
  artefacte: 250,  // ms sords després d'un cop fora de lloc
};

/** El pols del pulsioxímetre: un sol pic, al mig del cicle i no al 29 %. */
function corbaSat(p) {
  let d = p - 0.5;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return Math.exp(-(d * d) / (2 * 0.05 * 0.05));
}

function mirarSaturacio(arrel, { nom, sala } = {}, variant = {}) {
  const s = nova(arrel, {
    mena: 'mirar',
    variant: variant.clau,
    gest: 'COMPROVA LA SATURACIÓ',
    sota: 'tres tons i sabràs si li arriba l’oxigen',
    nom, sala,
    durada: DURADA.mirar,
    accent: FOSFOR,
    cancellat: false,
    celebra: 650,
    pistes: 'prem <kbd>ESPAI</kbd> quan el pic del to passi per la <b>franja verda</b> · tres vegades',
  });

  s.cos.innerHTML = `
    <div class="mj-monitor">
      <canvas class="mj-ecg"></canvas>
      <div class="mj-porta"></div>
    </div>
    <ol class="mj-batecs">
      ${[1, 2, 3].map((i) => `<li><b>TO ${i}</b><span>—</span></li>`).join('')}
    </ol>`;

  const llenc = s.cos.querySelector('.mj-ecg');
  const ctx = llenc.getContext('2d');
  const porta = s.cos.querySelector('.mj-porta');
  const files = [...s.cos.querySelectorAll('.mj-batecs li')];

  const presos = [];
  const vistos = new Set();
  let sordFins = -1;
  let fogonada = -1e9;
  let brutícia = -1e9;

  const xPorta = 0.6;
  let vel = 0;

  const toALaPorta = (t) => finestra(t, {
    primer: SAT.entrada, periode: SAT.periode, porta: SAT.porta, retard: s.retard(), vistos,
  });

  s.pinta = (t) => {
    const ample = llenc.clientWidth || 600;
    const alt = llenc.clientHeight || 150;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (llenc.width !== Math.round(ample * dpr)) {
      llenc.width = Math.round(ample * dpr);
      llenc.height = Math.round(alt * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    vel = ample / (SAT.periode * 2.6);
    const px = ample * xPorta;
    porta.style.left = `${px - SAT.porta * vel}px`;
    porta.style.width = `${2 * SAT.porta * vel}px`;

    porta.classList.toggle('encesa', toALaPorta(t).dins);

    const tOna = t - (SAT.entrada - 0.5 * SAT.periode);
    ctx.clearRect(0, 0, ample, alt);
    const mig = alt * 0.56;
    const amp = alt * 0.34;
    const soroll = Math.max(0, 1 - (t - brutícia) / SAT.artefacte);
    for (const futur of [true, false]) {
      ctx.beginPath();
      ctx.lineWidth = futur ? 1.3 : 2;
      ctx.strokeStyle = futur ? 'rgba(61,220,151,.33)' : FOSFOR;
      ctx.lineJoin = 'round';
      const x0 = futur ? px : 0;
      const x1 = futur ? ample : px + 1;
      for (let x = x0; x <= x1; x += 1) {
        const tx = tOna + (x - px) / vel;
        const p = (((tx % SAT.periode) + SAT.periode) % SAT.periode) / SAT.periode;
        let y = mig - corbaSat(p) * amp;
        if (!futur && soroll > 0) y += (Math.random() - 0.5) * soroll * amp * 0.9;
        if (x === x0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const edat = t - fogonada;
    if (edat < 320) {
      const q = 1 - edat / 320;
      ctx.beginPath();
      ctx.arc(px, mig - amp, 4 + 13 * (1 - q), 0, 7);
      ctx.strokeStyle = `rgba(221,232,228,${q})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  };

  const prova = () => {
    const ara = s.temps();
    if (ara < sordFins) return;
    const { k, dins } = toALaPorta(ara);
    if (vistos.has(k)) return;
    if (!dins) {
      brutícia = ara;
      sordFins = ara + SAT.artefacte;
      s.diu('ARTEFACTE', 'malament', 480);
      veu.no();
      return;
    }
    vistos.add(k);
    presos.push(ara);
    fogonada = ara;
    veu.bip();
    s.marca('be');
    const i = presos.length - 1;
    const salt = i === 0 ? null : presos[i] - presos[i - 1];
    files[i].classList.add('fet');
    files[i].querySelector('span').textContent = salt ? `${Math.round(salt)} ms` : 'referència';
    if (presos.length < SAT.calen) return;

    const salts = presos.slice(1).map((v, j) => v - presos[j]);
    const mitjana = salts.reduce((a, b) => a + b, 0) / salts.length;
    const bpm = Math.round(60000 / mitjana);
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">SpO<sub>2</sub> <b>97</b> % · ${bpm} bpm</p>`);
    veu.llest();
    s.acaba(true);
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) prova(); };
  s.clic = () => prova();
  return s.promesa;
}

/* ------------------------------------------- 1e. REOMPLIMENT CAPIL·LAR (~2 s)
   GEST: el mateix que `pupil·les` —aturar un punt que va i ve sobre una zona
   que es veu, vegeu la capçalera de `pupil·les` per al perquè— aplicat a un
   altre lloc del cos: prems el llit de l'ungla i mires quant triga a tornar
   el color. Dues preses i no tres: qui ja ha jugat a pupil·les coneix el
   gest, i aquí el que s'aprèn és ON mirar, no com.
   ------------------------------------------------------------------------ */

const REOMPLIMENT = {
  passada: 830,   // una mica més lent que `pupil·les`: és una variant nova
  entrada: 400,
  zona: 0.22,
  cec: 280,
  passes: [
    { nom: 'MÀ DRETA', diu: 'prem el llit de l’ungla' },
    { nom: 'MÀ ESQUERRA', diu: 'prem el llit de l’ungla' },
  ],
};

function mirarReompliment(arrel, { nom, sala } = {}, variant = {}) {
  const s = nova(arrel, {
    mena: 'mirar',
    variant: variant.clau,
    gest: 'REOMPLIMENT CAPIL·LAR',
    sota: 'prem l’ungla i mira quant triga a tornar el color',
    nom, sala,
    durada: DURADA.mirar,
    accent: FOSFOR,
    cancellat: false,
    celebra: 650,
    pistes: 'prem <kbd>ESPAI</kbd> quan el punt passi per la <b>zona verda</b> · dues vegades',
  });

  s.cos.innerHTML = `
    <ol class="mj-passes">
      ${REOMPLIMENT.passes.map((m, j) => `<li data-i="${j}"><b>${j + 1}</b><span>${m.nom}</span></li>`).join('')}
    </ol>
    <div class="mj-mesura">
      <p class="mj-que"><b></b><i></i></p>
      <div class="mj-carril">
        <div class="mj-zona"></div>
        <div class="mj-llum"></div>
      </div>
      <div class="mj-escala"><span>blanc</span><span>rosat</span></div>
    </div>`;

  const fitxes = [...s.cos.querySelectorAll('.mj-passes li')];
  const carril = s.cos.querySelector('.mj-carril');
  const zona = s.cos.querySelector('.mj-zona');
  const llum = s.cos.querySelector('.mj-llum');
  const que = s.cos.querySelector('.mj-que');

  let i = 0;
  let centre = 0.5;
  let banda = [0, 0];
  let cecFins = -1;
  const errades = [0, 0];
  let total = 0;

  const posicio = (t) => {
    const tt = Math.max(0, t - REOMPLIMENT.entrada);
    const f = (tt % (2 * REOMPLIMENT.passada)) / REOMPLIMENT.passada;
    return f <= 1 ? f : 2 - f;
  };

  /** Com a `pupil·les`: la zona només es mou quan avances, no quan falles. */
  const planta = (mou = true) => {
    const m = REOMPLIMENT.passes[i];
    const ample = REOMPLIMENT.zona * (1 + Math.min(2, errades[i]) * 0.25);
    if (mou) centre = atzar(0.18 + ample / 2, 0.82 - ample / 2);
    centre = entre(centre, ample / 2 + 0.02, 0.98 - ample / 2);
    banda = [centre - ample / 2, centre + ample / 2];
    zona.style.left = `${banda[0] * 100}%`;
    zona.style.width = `${ample * 100}%`;
    carril.dataset.min = banda[0].toFixed(3);
    carril.dataset.max = banda[1].toFixed(3);
    que.querySelector('b').textContent = m.nom;
    que.querySelector('i').textContent = errades[i] ? `${m.diu} · t’obro marge` : m.diu;
    zona.classList.toggle('ampla', errades[i] > 0);
    fitxes.forEach((f, j) => f.classList.toggle('ara', j === i));
  };

  s.pinta = (t) => {
    const m = REOMPLIMENT.passes[i];
    if (!m) return;
    const p = posicio(t);
    llum.style.left = `${p * 100}%`;
    const dins = p >= banda[0] && p <= banda[1] && t >= cecFins;
    carril.classList.toggle('encesa', dins);
  };

  const prova = () => {
    const ara = s.temps();
    if (ara < cecFins || ara < REOMPLIMENT.entrada) return;
    const p = posicio(ara);
    const abans = posicio(ara - s.retard());
    const baix = Math.min(p, abans);
    const alt = Math.max(p, abans);
    if (alt < banda[0] || baix > banda[1]) {
      errades[i] += 1;
      total += 1;
      cecFins = ara + REOMPLIMENT.cec;
      carril.classList.add('errat');
      setTimeout(() => carril.classList.remove('errat'), 240);
      s.diu('ENCARA PÀL·LID', 'malament', 480);
      veu.no();
      planta(false);
      return;
    }
    fitxes[i].classList.add('fet');
    fitxes[i].classList.remove('ara');
    veu.pas(i);
    i += 1;
    if (i >= REOMPLIMENT.passes.length) {
      que.querySelector('b').textContent = 'PERFÓS';
      que.querySelector('i').textContent = 'reompliment normal';
      carril.classList.remove('encesa');
      s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">REOMPLIMENT <b>${
        total ? 'lent' : 'immediat'
      }</b> · ${total ? `${total} comprovaci${total === 1 ? 'ó' : 'ons'} de més` : 'a la primera'}</p>`);
      veu.llest();
      s.acaba(true);
      return;
    }
    s.diu('TORNA EL COLOR', 'be', 400);
    cecFins = ara + 150;
    planta();
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) prova(); };
  s.clic = () => prova();

  planta();
  return s.promesa;
}

/* ========================================================== 2. CURAR (~3 s)
   «Estabilitza'l.»

   Tres maneres de treure algú del llit, i cap no es pot fer sense mirar:

     · ESTABILITZAR — prem i deixa anar dins la franja, tres passes.
     · COMPRESSIONS — manté TU el ritme, sense cap metrònom que t'ho digui.
     · HEMORRÀGIA   — la seqüència d'instruments, i al final fes pressió.

   Curar és l'acció que decideix la nit (un roig que no es cura es mor), i és
   la que més temps té: 3 s. Les tres variants gasten aquests 3 s en coses
   diferents —precisió, constància i ordre— perquè el jugador que ja domina
   una no les domina totes.
   ========================================================================= */

/* ------------------------------------------------- 2a. ESTABILITZAR (~3 s)
   GEST: prémer i deixar anar al punt. Tres passes —pressió, sutura,
   analgèsia—, i a cada una s'aguanta l'espai per pujar una agulla i es deixa
   anar dins de la franja verda.

   Per què aquesta és la variant de referència:

   · Havia de ser «una mica més exigent que mirar, però que no frustri». Un
     gest d'aguantar i deixar anar té exactament aquesta forma: controlar-lo
     no demana reflexos (mana el dit que aixeques, i el pots aixecar quan
     vulguis), però sí mirar l'agulla. Es domina de seguida i no s'automatitza
     mai del tot, que és el que vols del gest que faràs vint vegades.

   · La franja canvia de lloc cada vegada. Si fos sempre al mateix punt, a la
     tercera cura ja comptaries «un, dos, ara» sense mirar la pantalla —i un
     minijoc que es pot fer sense mirar no tapa la vista, que és tota la raó
     de ser d'això.

   · Tres passes i no una, perquè curar algú no és una acció, és una
     seqüència, i perquè tres rondes curtes es poden abandonar a mitges amb
     ESC havent fet res. L'agulla va accelerant a cada passa: la darrera,
     l'analgèsia, és on es juga la cura.

   · Passar-se de llarg no et castiga, et torna a zero. Prémer massa mata, i
     el joc ho diu («MASSA»), però el preu és el temps que has gastat: el
     mateix preu que té tot aquí.
   ------------------------------------------------------------------------ */

/* `ms` és el que triga l'agulla de zero a dalt; `ample`, la franja en
   fracció del recorregut. La franja en mil·lisegons (ms × ample) és el que
   compta per a qui hi juga, i ABANS era de 150, 120 i 94 ms: a la tercera
   passa calia deixar anar l'espai amb ±47 ms de precisió, que una persona
   que mira una agulla (σ ≈ 60 ms) encerta una de cada dues vegades. Era «la
   prova impossible» d'en Pau. Ara són 221, 194 i 168 ms: continua
   accelerant i continua costant més la darrera, però s'hi arriba. */
const PASSES_CURA = [
  { nom: 'PRESSIÓ',   diu: 'comprimeix la ferida',        ms: 920, ample: 0.24 },
  { nom: 'SUTURA',    diu: 'tanca-la sense estirar',      ms: 880, ample: 0.22 },
  { nom: 'ANALGÈSIA', diu: 'la dosi justa, ni una gota més', ms: 840, ample: 0.20 },
];

function curarEstabilitza(arrel, { nom, color, sala } = {}, variant = {}) {
  const codi = COLORS[color] || null;
  const s = nova(arrel, {
    mena: 'curar',
    variant: variant.clau,
    gest: 'ESTABILITZA’L',
    sota: 'tres passes: prem i deixa anar dins la franja',
    nom, sala,
    durada: DURADA.curar,
    accent: codi ? codi.to : FOSFOR,
    cancellat: false,
    // Mig segon per llegir com t'ha sortit. Vegeu `mirar`: amb els 260 ms
    // d'abans, el rètol final no s'arribava a dibuixar.
    celebra: 520,
    pistes: 'aguanta <kbd>ESPAI</kbd> i deixa’l anar quan l’agulla sigui a la <b>franja verda</b>',
  });

  s.cos.innerHTML = `
    ${fitxaAlsPeus(color)}
    <ol class="mj-passes">
      ${PASSES_CURA.map((p, i) => `<li data-i="${i}"><b>${i + 1}</b><span>${p.nom}</span></li>`).join('')}
    </ol>
    <div class="mj-mesura">
      <p class="mj-que"><b></b><i></i></p>
      <div class="mj-calibre">
        <div class="mj-franja"></div>
        <div class="mj-agulla"></div>
      </div>
      <div class="mj-escala"><span>gens</span><span>massa</span></div>
    </div>`;

  const fitxes = [...s.cos.querySelectorAll('.mj-passes li')];
  const calibre = s.cos.querySelector('.mj-calibre');
  const franja = s.cos.querySelector('.mj-franja');
  const agulla = s.cos.querySelector('.mj-agulla');
  const que = s.cos.querySelector('.mj-que');

  let i = 0;         // passa actual
  let nivell = 0;    // 0..1
  let prement = false;
  let tPrem = 0;
  let banda = [0, 0];
  let bloquejatFins = -1; // petita pausa després del cop, per llegir-lo
  const errades = [0, 0, 0]; // quantes n'has fallat a cada passa
  let total = 0;             // i quantes en total, per al rètol final

  /**
   * Planta la franja de la passa que toca.
   *
   * LA FRANJA S'EIXAMPLA SI T'HI ENCALLES, i això és la diferència entre un
   * gest que es domina i un gest que cansa. Aquest minijoc es fa vint
   * vegades per partida: el dia que la tercera passa se't resisteix tres
   * cops seguits, repetir-la amb la mateixa dificultat no ensenya res —ja
   * saps què has de fer— i només et pren la nit. Cada errada obre la franja
   * un 22 %, fins a un 44 %, i es veu: la franja és més ampla a la pantalla
   * i el peu ho diu. No és el joc que et perdona d'amagat, és una mà que et
   * tremola menys perquè ja hi has estat.
   */
  const planta = () => {
    const p = PASSES_CURA[i];
    const ample = p.ample * (1 + Math.min(2, errades[i]) * 0.22);
    const centre = atzar(0.4 + ample / 2, 0.92 - ample / 2);
    banda = [centre - ample / 2, centre + ample / 2];
    franja.style.left = `${banda[0] * 100}%`;
    franja.style.width = `${ample * 100}%`;
    // Es publiquen al DOM perquè la franja és informació del joc, no un secret:
    // la interfície l'ensenya, i així també es pot comprovar de fora.
    calibre.dataset.min = banda[0].toFixed(3);
    calibre.dataset.max = banda[1].toFixed(3);
    que.querySelector('b').textContent = p.nom;
    que.querySelector('i').textContent = errades[i] ? `${p.diu} · t’obro marge` : p.diu;
    franja.classList.toggle('ampla', errades[i] > 0);
    nivell = 0;
    prement = false;
    fitxes.forEach((f, j) => f.classList.toggle('ara', j === i));
  };

  const amunt = () => {
    if (!prement) return;
    const ara = s.temps();
    prement = false;
    calibre.classList.remove('prement');
    // No es mira un punt, es mira el TROS que va des d'on el jugador veia
    // l'agulla fins a on és de debò quan aixeca el dit. Si la franja toca
    // aquest tros, la passa és bona. En un equip que va fi els dos extrems
    // són el mateix número i no canvia res; en un de lent, és l'única manera
    // que deixar anar on es veu la franja compti com deixar-la anar a la
    // franja.
    nivell = entre((ara - tPrem) / PASSES_CURA[i].ms, 0, 1);
    const baix = Math.max(nivell - s.retard() / PASSES_CURA[i].ms, 0);
    agulla.style.left = `${nivell * 100}%`;
    if (baix <= banda[1] && nivell >= banda[0]) {
      fitxes[i].classList.add('fet');
      fitxes[i].classList.remove('ara');
      veu.pas(i);
      i += 1;
      if (i >= PASSES_CURA.length) {
        que.querySelector('b').textContent = 'ESTABLE';
        que.querySelector('i').textContent = 'constants aguantant';
        /* El número que te n'endús. No és una puntuació —aquí no es puntua
           res— és el que has trigat i si t'ha sortit net, que és l'única cosa
           que el jugador pot millorar fent-ho vint vegades. */
        s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">ESTABILITZAT en <b>${quantitat(ara / 1000)}</b> s · ${
          total ? `${total} correcci${total === 1 ? 'ó' : 'ons'}` : 'sense una errada'
        }</p>`);
        veu.llest();
        s.acaba(true);
        return;
      }
      s.diu('BÉ', 'be', 420);
      bloquejatFins = ara + 170;
      planta();
    } else {
      s.diu(nivell < banda[0] ? 'FLUIX' : 'MASSA', 'malament', 520);
      veu.no();
      errades[i] += 1;
      total += 1;
      calibre.classList.add('errat');
      setTimeout(() => calibre.classList.remove('errat'), 240);
      nivell = 0;
      bloquejatFins = ara + 170;
      // Es torna a plantar la franja: amb l'errada apuntada, surt més ampla
      // i en un altre lloc. Repetir el gest exacte que acaba de fallar és el
      // que fa que un minijoc es faci llarg.
      planta();
    }
  };

  const avall = () => {
    const ara = s.temps();
    if (prement || ara < bloquejatFins) return;
    prement = true;
    tPrem = ara;
    calibre.classList.add('prement');
    veu.clic();
  };

  s.pinta = (t) => {
    if (prement) {
      nivell = (t - tPrem) / PASSES_CURA[i].ms;
      if (nivell > 1) {
        // Se li ha anat de la mà. Avís clar i a començar la passa.
        nivell = 1;
        prement = false;
        calibre.classList.remove('prement');
        calibre.classList.add('errat');
        setTimeout(() => calibre.classList.remove('errat'), 240);
        s.diu('MASSA', 'malament', 520);
        veu.no();
        errades[i] += 1;
        total += 1;
        nivell = 0;
        bloquejatFins = t + 170;
        planta();
      }
    }
    const q = entre(nivell, 0, 1);
    agulla.style.left = `${q * 100}%`;
    calibre.classList.toggle('bo', q >= banda[0] && q <= banda[1]);
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) avall(); };
  s.amunt = (e) => { if (esConfirmar(e.code)) amunt(); };
  s.clic = (e) => { e.preventDefault(); avall(); };
  s.clicAlt = () => amunt();

  planta();
  return s.promesa;
}

/* ------------------------------------------------- 2b. COMPRESSIONS (~3 s)
   GEST: mantenir un ritme. Quatre compressions bones seguides al compàs de
   120 per minut, i el compàs el poses TU: no hi ha cap metrònom que
   t'il·lumini quan has de prémer, només un calibre que, després de cada
   compressió, et diu si has anat de pressa o a poc a poc.

   Per què aquesta variant, i per què és la que millor es juga en un ordinador
   dolent:

   · És l'única de les vuit que no depèn de VEURE res en el moment exacte. A
     la màquina on es prova això —tres imatges per segon dins del joc— totes
     les variants que demanen picar sobre una finestra es juguen amb mig
     fotograma de retard; aquesta no, perquè el compàs el portes a dins. El
     calibre el mires ENTRE compressions, quan tens temps.

   · El gest és el contrari del de `estabilitzar`: allà aguantes i mires,
     aquí piques sense mirar i comptes. Dues cures seguides no se senten
     iguals.

   · Sortir del compàs no reinicia la sèrie: en perds una. Reiniciar-la del
     tot amb un dit que s'ha avançat 60 ms seria el càstig fals que aquest
     fitxer no vol enlloc; perdre'n una vol dir una compressió més, i això ja
     és el preu —temps— que val tot aquí.

   · I la banda bona s'eixampla si te n'has sortit del compàs dues vegades,
     com la franja de `estabilitzar` i la pupil·la de `pupil·les`: a la
     tercera no et cal la lliçó, et cal poder continuar.
   ------------------------------------------------------------------------ */

const COMPRESSIO = {
  objectiu: 500,   // ms entre compressions → 120 per minut, el que toca
  banda: 150,      // ms de tolerància a cada banda
  marge: 60,       // ms que s'obre la banda per cada errada (fins a dues)
  calen: 4,        // compressions bones per tenir-ho
  escala: 800,     // ms que ocupa el calibre de punta a punta
  pausa: 120,      // ms sords: un rebot del dit no és una compressió
};

/** On cau un interval dins del calibre: el mig és el compàs bo. */
function marcaRitme(ms) {
  return entre(0.5 + (ms - COMPRESSIO.objectiu) / COMPRESSIO.escala, 0, 1);
}

function curarCompressions(arrel, { nom, color, sala } = {}, variant = {}) {
  const codi = COLORS[color] || null;
  const s = nova(arrel, {
    mena: 'curar',
    variant: variant.clau,
    gest: 'COMPRIMEIX-LI EL PIT',
    sota: 'quatre compressions seguides, sempre al mateix compàs',
    nom, sala,
    durada: DURADA.curar,
    accent: codi ? codi.to : FOSFOR,
    cancellat: false,
    celebra: 560,
    pistes: 'prem <kbd>ESPAI</kbd> <b>dues vegades per segon</b>, sempre al mateix ritme',
  });

  s.cos.innerHTML = `
    ${fitxaAlsPeus(color)}
    <div class="mj-pit">
      <div class="mj-estern"><i></i></div>
      <p class="mj-compte"><b>0</b><span>/ ${COMPRESSIO.calen} bones</span></p>
    </div>
    <ol class="mj-passes">
      ${Array.from({ length: COMPRESSIO.calen }, (_, i) => `<li data-i="${i}"><b>${i + 1}</b><span>COMPRESSIÓ</span></li>`).join('')}
    </ol>
    <div class="mj-mesura">
      <p class="mj-que"><b>COMENÇA</b><i>prem una vegada per agafar el compàs</i></p>
      <div class="mj-calibre">
        <div class="mj-franja"></div>
        <div class="mj-agulla"></div>
      </div>
      <div class="mj-escala"><span>massa de pressa</span><span>massa a poc a poc</span></div>
    </div>`;

  const estern = s.cos.querySelector('.mj-estern');
  const compte = s.cos.querySelector('.mj-compte > b');
  const fitxes = [...s.cos.querySelectorAll('.mj-passes li')];
  const calibre = s.cos.querySelector('.mj-calibre');
  const franja = s.cos.querySelector('.mj-franja');
  const agulla = s.cos.querySelector('.mj-agulla');
  const que = s.cos.querySelector('.mj-que');

  let bones = 0;
  let errades = 0;
  let darrera = -1;          // instant de la darrera compressió
  let tCop = -1e9;           // per a l'enfonsament del pit
  let banda = [0, 0];
  const bons = [];           // els intervals que han comptat, per al rètol

  const planta = () => {
    const tol = COMPRESSIO.banda + Math.min(2, errades) * COMPRESSIO.marge;
    banda = [marcaRitme(COMPRESSIO.objectiu - tol), marcaRitme(COMPRESSIO.objectiu + tol)];
    franja.style.left = `${banda[0] * 100}%`;
    franja.style.width = `${(banda[1] - banda[0]) * 100}%`;
    // Com a `estabilitzar`: el que el joc jutja es pot llegir des de fora.
    calibre.dataset.min = banda[0].toFixed(3);
    calibre.dataset.max = banda[1].toFixed(3);
    franja.classList.toggle('ampla', errades > 0);
  };

  const apunta = () => {
    compte.textContent = String(bones);
    fitxes.forEach((f, j) => {
      f.classList.toggle('fet', j < bones);
      f.classList.toggle('ara', j === bones);
    });
  };

  const avall = () => {
    const ara = s.temps();
    if (darrera >= 0 && ara - darrera < COMPRESSIO.pausa) return;
    tCop = ara;
    estern.classList.add('enfonsat');
    setTimeout(() => estern.classList.remove('enfonsat'), 110);
    veu.pit();

    if (darrera < 0) {
      // La primera no es jutja: és la que posa el compàs. Sense ella hauríem
      // d'inventar-nos un metrònom, i llavors això seria una altra vegada
      // «prem quan s'il·lumini».
      darrera = ara;
      que.querySelector('b').textContent = 'MANTÉN EL COMPÀS';
      que.querySelector('i').textContent = 'dues per segon, sense pensar-hi';
      return;
    }

    const salt = ara - darrera;
    darrera = ara;
    agulla.style.left = `${marcaRitme(salt) * 100}%`;
    const tol = COMPRESSIO.banda + Math.min(2, errades) * COMPRESSIO.marge;
    const bo = Math.abs(salt - COMPRESSIO.objectiu) <= tol;

    if (!bo) {
      errades += 1;
      // Se'n perd UNA, no la sèrie. Vegeu la capçalera de la variant.
      bones = Math.max(0, bones - 1);
      calibre.classList.add('errat');
      setTimeout(() => calibre.classList.remove('errat'), 240);
      s.diu(salt < COMPRESSIO.objectiu ? 'MASSA DE PRESSA' : 'MASSA A POC A POC', 'malament', 500);
      veu.no();
      apunta();
      planta();
      return;
    }

    bones += 1;
    bons.push(salt);
    veu.pas(Math.min(2, bones - 1));
    apunta();
    if (bones < COMPRESSIO.calen) {
      s.diu('BÉ', 'be', 320);
      return;
    }
    const mitjana = bons.slice(-COMPRESSIO.calen).reduce((a, b) => a + b, 0) / Math.min(bons.length, COMPRESSIO.calen);
    que.querySelector('b').textContent = 'ESTABLE';
    que.querySelector('i').textContent = 'torna a tenir pols';
    calibre.classList.remove('bo');
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">ESTABILITZAT a <b>${
      Math.round(60000 / mitjana)
    }</b> compressions/min · ${errades ? `${errades} fora de compàs` : 'sense sortir del compàs'}</p>`);
    veu.llest();
    s.acaba(true);
  };

  s.pinta = (t) => {
    // L'enfonsament del pit es dibuixa aquí i no amb una transició del CSS
    // perquè qui demana menys moviment no ha de perdre la informació: la
    // compressió s'ha de VEURE encara que les animacions estiguin apagades.
    const edat = t - tCop;
    const q = edat < 170 ? 1 - edat / 170 : 0;
    estern.style.setProperty('--enfonsa', q.toFixed(3));
    /* EL CALIBRE, MENTRE ESPERES. L'agulla no es queda clavada on va caure
       l'última compressió: a mesura que passa el temps llisca cap a «massa a
       poc a poc», i la franja s'encén quan ja ets dins del compàs bo. És el
       mateix que fa la porta de l'electro —el que es pot encertar està
       pintat— i aquí és el que fa que el compàs s'aprengui en comptes
       d'haver-lo d'endevinar: la primera vegada el mires, i a la tercera
       compressió ja no et cal. */
    if (darrera >= 0 && bones < COMPRESSIO.calen) {
      const obert = t - darrera;
      if (obert > COMPRESSIO.objectiu) agulla.style.left = `${marcaRitme(obert) * 100}%`;
      calibre.classList.toggle('bo', Math.abs(obert - COMPRESSIO.objectiu)
        <= COMPRESSIO.banda + Math.min(2, errades) * COMPRESSIO.marge);
    }
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) avall(); };
  s.clic = (e) => { e.preventDefault(); avall(); };

  planta();
  apunta();
  return s.promesa;
}

/* --------------------------------------------------- 2c. HEMORRÀGIA (~3 s)
   GEST: una seqüència curta de tecles. Tens quatre coses a la safata, cada
   una amb la seva lletra, i les has d'anar demanant EN ORDRE; al final
   aguantes la pressió sobre la gasa fins que la ferida queda seca.

   Per què aquesta variant:

   · És l'única de curar que es juga amb LLETRES, i això la fa sentir de
     pressa i amb maldecaps: has de llegir i prémer, llegir i prémer, i cada
     vegada és una lletra diferent perquè les eines es barregen a cada cura.
     No hi ha memòria muscular possible.

   · Es veuen les QUATRE des del principi, no només la que toca: igual que la
     part dreta de la tira de l'electro, veure què ve és el que fa que això
     sigui ordre i no reflexos.

   · La sang que perd el pacient és un número que puja a la pantalla mentre
     dubtes. És el mateix recurs que el comptador d'exposició de la fitxa: no
     cal inventar-se cap càstig si el temps ja en té un de material.

   · Prémer la tecla equivocada no et fa perdre res: taca, un pèl de retard i
     la mateixa eina continua esperant. Fallar costa temps, mai l'acció.
   ------------------------------------------------------------------------ */

const EINES = [
  { t: 'G', nom: 'GASA',       diu: 'tapona la ferida' },
  { t: 'P', nom: 'PINÇA',      diu: 'agafa el vas que sagna' },
  { t: 'C', nom: 'COMPRESSA',  diu: 'a sobre i aguanta' },
  { t: 'T', nom: 'TORNIQUET',  diu: 'per sobre de la ferida' },
  { t: 'B', nom: 'BENA',       diu: 'embena fort' },
  { t: 'S', nom: 'SUTURA',     diu: 'tanca el que queda obert' },
];

const HEMO = {
  passes: 4,       // eines per demanar
  tinta: 140,      // ms entre eina i eina: la mà no és una metralleta
  taca: 240,       // ms de retard quan t'equivoques de tecla
  pressio: 900,    // ms aguantant la pressió final
  sang: 0.042,     // ml de pèrdua per mil·lisegon (~42 ml/s)
};

function curarHemorragia(arrel, { nom, color, sala } = {}, variant = {}) {
  const codi = COLORS[color] || null;
  const s = nova(arrel, {
    mena: 'curar',
    variant: variant.clau,
    gest: 'ATURA-LI L’HEMORRÀGIA',
    sota: 'demana les eines en ordre i fes pressió',
    nom, sala,
    durada: DURADA.curar,
    accent: codi ? codi.to : FOSFOR,
    cancellat: false,
    celebra: 580,
    tard: 'ESTÀ PERDENT SANG',
    pistes: 'prem la <kbd>lletra</kbd> de l’eina que toca',
  });

  // Les eines es barregen a cada cura: la seqüència no es pot memoritzar.
  // Barreja de debò i no un `sort` amb l'atzar dins, que surt esbiaixat i
  // acabaria posant gairebé sempre la gasa primera.
  const bossa = [...EINES];
  for (let j = bossa.length - 1; j > 0; j--) {
    const k = Math.floor(Math.random() * (j + 1));
    [bossa[j], bossa[k]] = [bossa[k], bossa[j]];
  }
  const safata = bossa.slice(0, HEMO.passes);

  s.cos.innerHTML = `
    ${fitxaAlsPeus(color)}
    <p class="mj-perdua">PÈRDUA <span>0 ml</span></p>
    <ol class="mj-eines">
      ${safata.map((e, i) => `
        <li data-i="${i}" data-tecla="${e.t}">
          <kbd>${e.t}</kbd><b>${e.nom}</b><i>${e.diu}</i>
        </li>`).join('')}
    </ol>
    <div class="mj-aguantar" hidden>
      <p class="mj-instruccio">aguanta la pressió fins que quedi seca</p>
      <div class="mj-aguanta"><i></i><b>PRESSIÓ</b></div>
    </div>`;

  const perdua = s.cos.querySelector('.mj-perdua > span');
  const caselles = [...s.cos.querySelectorAll('.mj-eines li')];
  const caixaPressio = s.cos.querySelector('.mj-aguantar');
  const pressio = s.cos.querySelector('.mj-aguanta');
  const omple = pressio.querySelector('i');

  let fase = 'eines';
  let i = 0;
  let tintaFins = -1;
  let prement = false;
  let tPrem = 0;
  let taques = 0;
  const cua = cuaDeLletres();
  const demana = () => s.pistes(`prem <kbd>${safata[i].t}</kbd> · ${safata[i].nom.toLowerCase()}`);

  s.capa.dataset.fase = fase;
  caselles[0].classList.add('ara');
  demana();

  const aPressio = () => {
    fase = 'pressio';
    s.capa.dataset.fase = fase;
    caixaPressio.hidden = false;
    s.pistes('aguanta <kbd>ESPAI</kbd> fins que quedi seca');
    veu.pas(2);
  };

  s.pinta = (t) => {
    perdua.textContent = `${Math.round(t * HEMO.sang)} ml`;
    while (fase === 'eines' && cua.n && s.temps() >= tintaFins) eina(cua.treu());
    if (fase !== 'pressio') return;
    const q = prement ? entre((t - tPrem) / HEMO.pressio, 0, 1) : 0;
    omple.style.transform = `scaleX(${q})`;
    if (q < 1) return;
    pressio.classList.add('marcat');
    veu.cop();
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">HEMORRÀGIA ATURADA · pèrdua <b>${
      Math.round(t * HEMO.sang)
    }</b> ml${taques ? ` · ${taques} eina${taques === 1 ? '' : 'es'} mal demanada${taques === 1 ? '' : 'es'}` : ''}</p>`);
    veu.llest();
    s.acaba(true);
  };

  /** Demana una eina. Vegeu `cuaDeLletres` per què no es mira la tinta aquí. */
  const eina = (e) => {
    const ara = s.temps();
    const k = lletraDe(e);
    if (!k || fase !== 'eines') return;
    if (k === safata[i].t) {
      caselles[i].classList.remove('ara');
      caselles[i].classList.add('fet');
      veu.clic(true);
      s.marca('be');
      tintaFins = ara + HEMO.tinta;
      i += 1;
      if (i >= safata.length) { cua.buida(); aPressio(); return; }
      caselles[i].classList.add('ara');
      demana();
      return;
    }
    // Eina equivocada: la ferida continua oberta i tu hi has perdut temps.
    // El que hi havia a la cua darrere d'una errada ja no val: era escrit
    // pensant que aquesta anava bé.
    taques += 1;
    cua.buida();
    const casella = caselles[i];
    casella.classList.add('taca');
    setTimeout(() => casella.classList.remove('taca'), HEMO.taca);
    tintaFins = ara + HEMO.taca;
    s.diu(`NO · ÉS LA ${safata[i].t}`, 'malament', 520);
    veu.no();
  };

  s.tecla = (e) => {
    if (fase === 'eines') {
      if (!lletraDe(e)) return;
      if (s.temps() < tintaFins || cua.n) { cua.desa(e); return; }
      eina(e);
      return;
    }
    if (fase === 'pressio' && esConfirmar(e.code) && !prement) {
      prement = true;
      tPrem = s.temps();
      pressio.classList.add('prement');
      veu.clic();
    }
  };

  const solta = () => {
    if (fase !== 'pressio' || !prement) return;
    prement = false;
    pressio.classList.remove('prement');
    omple.style.transform = 'scaleX(0)';
    s.diu('TORNA A SAGNAR', 'malament', 500);
    veu.no();
  };

  s.amunt = (e) => { if (esConfirmar(e.code)) solta(); };
  s.clic = (e) => {
    if (fase !== 'pressio' || prement || !e.target.closest?.('.mj-aguanta')) return;
    e.preventDefault();
    prement = true;
    tPrem = s.temps();
    pressio.classList.add('prement');
    veu.clic();
  };
  s.clicAlt = () => solta();

  return s.promesa;
}

/* ------------------------------------------------------- 2d. LA VIA (~3 s)
   GEST: la mateixa seqüència de lletres que `hemorràgia` —demanar-les EN
   ORDRE, amb la cua de lletres perquè escriure de pressa no faci taques,
   vegeu `cuaDeLletres`— aplicada a punxar una via en comptes d'aturar una
   ferida. Canvia la safata (desinfectar, punxar, fixar, etiquetar...) i el
   gest final: no és fer pressió, és deixar el degoteig fixat sense que es
   mogui. És el mateix esforç —llegir i prémer, llegir i prémer— amb un
   altre ritual, igual que `segellar` i `rascar` ho són per a la fitxa.
   ------------------------------------------------------------------------ */

const EINES_VIA = [
  { t: 'D', nom: 'DESINFECTA', diu: 'alcohol a la pell' },
  { t: 'V', nom: 'VIA',        diu: 'insereix el catèter' },
  { t: 'F', nom: 'FIXA',       diu: 'esparadrap per sobre' },
  { t: 'E', nom: 'ETIQUETA',   diu: 'data i hora' },
  { t: 'R', nom: 'REGULA',     diu: 'obre el degoteig' },
  { t: 'C', nom: 'COMPROVA',   diu: 'retorn venós' },
];

function curarVia(arrel, { nom, color, sala } = {}, variant = {}) {
  const codi = COLORS[color] || null;
  const s = nova(arrel, {
    mena: 'curar',
    variant: variant.clau,
    gest: 'POSA-LI UNA VIA',
    sota: 'demana els passos en ordre i fixa-la',
    nom, sala,
    durada: DURADA.curar,
    accent: codi ? codi.to : FOSFOR,
    cancellat: false,
    celebra: 580,
    tard: 'LA VIA ES POT INFILTRAR',
    pistes: 'prem la <kbd>lletra</kbd> del pas que toca',
  });

  // Barreja de debò, com a `hemorràgia`: vegeu la capçalera d'aquella.
  const bossa = [...EINES_VIA];
  for (let j = bossa.length - 1; j > 0; j--) {
    const k = Math.floor(Math.random() * (j + 1));
    [bossa[j], bossa[k]] = [bossa[k], bossa[j]];
  }
  const safata = bossa.slice(0, HEMO.passes);
  const cua = cuaDeLletres();

  s.cos.innerHTML = `
    ${fitxaAlsPeus(color)}
    <p class="mj-perdua">PASSOS FETS <span>0 / ${safata.length}</span></p>
    <ol class="mj-eines">
      ${safata.map((e, i) => `
        <li data-i="${i}" data-tecla="${e.t}">
          <kbd>${e.t}</kbd><b>${e.nom}</b><i>${e.diu}</i>
        </li>`).join('')}
    </ol>
    <div class="mj-aguantar" hidden>
      <p class="mj-instruccio">aguanta per fixar el degoteig</p>
      <div class="mj-aguanta"><i></i><b>FIXAR</b></div>
    </div>`;

  const fets = s.cos.querySelector('.mj-perdua > span');
  const caselles = [...s.cos.querySelectorAll('.mj-eines li')];
  const caixaPressio = s.cos.querySelector('.mj-aguantar');
  const pressio = s.cos.querySelector('.mj-aguanta');
  const omple = pressio.querySelector('i');

  let fase = 'eines';
  let i = 0;
  let tintaFins = -1;
  let prement = false;
  let tPrem = 0;
  let taques = 0;

  s.capa.dataset.fase = fase;
  caselles[0].classList.add('ara');
  const demana = () => s.pistes(`prem <kbd>${safata[i].t}</kbd> · ${safata[i].nom.toLowerCase()}`);
  demana();

  const aFixar = () => {
    fase = 'pressio';
    s.capa.dataset.fase = fase;
    caixaPressio.hidden = false;
    s.pistes('aguanta <kbd>ESPAI</kbd> fins que quedi fixada');
    veu.pas(2);
  };

  /** Demana un pas. Vegeu `cuaDeLletres` per què no es mira la tinta aquí. */
  const pas = (e) => {
    const ara = s.temps();
    const k = lletraDe(e);
    if (!k || fase !== 'eines') return;
    if (k === safata[i].t) {
      caselles[i].classList.remove('ara');
      caselles[i].classList.add('fet');
      veu.clic(true);
      s.marca('be');
      fets.textContent = `${i + 1} / ${safata.length}`;
      tintaFins = ara + HEMO.tinta;
      i += 1;
      if (i >= safata.length) { cua.buida(); aFixar(); return; }
      caselles[i].classList.add('ara');
      demana();
      return;
    }
    taques += 1;
    cua.buida();
    const casella = caselles[i];
    casella.classList.add('taca');
    setTimeout(() => casella.classList.remove('taca'), HEMO.taca);
    tintaFins = ara + HEMO.taca;
    s.diu(`NO · ÉS LA ${safata[i].t}`, 'malament', 440);
    veu.no();
  };

  s.pinta = (t) => {
    while (fase === 'eines' && cua.n && s.temps() >= tintaFins) pas(cua.treu());
    if (fase !== 'pressio') return;
    const q = prement ? entre((t - tPrem) / HEMO.pressio, 0, 1) : 0;
    omple.style.transform = `scaleX(${q})`;
    if (q < 1) return;
    pressio.classList.add('marcat');
    veu.cop();
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">VIA POSADA${
      taques ? ` · ${taques} pas${taques === 1 ? '' : 'os'} mal demanat${taques === 1 ? '' : 's'}` : ''
    }</p>`);
    veu.llest();
    s.acaba(true);
  };

  s.tecla = (e) => {
    if (fase === 'eines') {
      if (!lletraDe(e)) return;
      if (s.temps() < tintaFins || cua.n) { cua.desa(e); return; }
      pas(e);
      return;
    }
    if (fase === 'pressio' && esConfirmar(e.code) && !prement) {
      prement = true;
      tPrem = s.temps();
      pressio.classList.add('prement');
      veu.clic();
    }
  };

  const solta = () => {
    if (fase !== 'pressio' || !prement) return;
    prement = false;
    pressio.classList.remove('prement');
    omple.style.transform = 'scaleX(0)';
    s.diu('ES MOU', 'malament', 500);
    veu.no();
  };

  s.amunt = (e) => { if (esConfirmar(e.code)) solta(); };
  s.clic = (e) => {
    if (fase !== 'pressio' || prement || !e.target.closest?.('.mj-aguanta')) return;
    e.preventDefault();
    prement = true;
    tPrem = s.temps();
    pressio.classList.add('prement');
    veu.clic();
  };
  s.clicAlt = () => solta();

  return s.promesa;
}

/* ---------------------------------------------------- 2e. LA MASCARETA (~3 s)
   GEST: el mateix compàs que `compressions` —el poses TU, sense cap
   metrònom que t'il·lumini, vegeu la capçalera d'aquella variant per al
   perquè— amb una bossa de ventilació en comptes del pit. El ritme és més
   lent (una insuflació cada tres quarts de segon, no dues compressions per
   segon) i calen tres de bones, no quatre: el gest de prémer i deixar anar
   la bossa sencera ja dura més que un cop sec al pit.
   ------------------------------------------------------------------------ */

const OXIGEN = {
  objectiu: 750,   // ms entre insuflacions → una cada tres quarts de segon
  banda: 170,      // ms de tolerància a cada banda
  marge: 70,       // ms que s'obre la banda per cada errada (fins a dues)
  calen: 3,        // insuflacions bones per tenir-ho
  escala: 900,     // ms que ocupa el calibre de punta a punta
  pausa: 160,      // ms sords: un rebot de la mà no és una insuflació
};

/** On cau un interval dins del calibre. Igual que `marcaRitme`, amb el seu
 *  propi compàs: no es toca `marcaRitme` perquè una prova la comprova
 *  directament contra `COMPRESSIO.objectiu`. */
const marcaOxigen = (ms) => entre(0.5 + (ms - OXIGEN.objectiu) / OXIGEN.escala, 0, 1);

function curarMascareta(arrel, { nom, color, sala } = {}, variant = {}) {
  const codi = COLORS[color] || null;
  const s = nova(arrel, {
    mena: 'curar',
    variant: variant.clau,
    gest: 'VENTILA’L AMB LA BOSSA',
    sota: 'tres insuflacions seguides, sempre al mateix compàs',
    nom, sala,
    durada: DURADA.curar,
    accent: codi ? codi.to : FOSFOR,
    cancellat: false,
    celebra: 560,
    pistes: 'prem <kbd>ESPAI</kbd> <b>a poc a poc, una cada ¾ de segon</b>, sempre al mateix ritme',
  });

  s.cos.innerHTML = `
    ${fitxaAlsPeus(color)}
    <div class="mj-pit">
      <div class="mj-estern"><i></i></div>
      <p class="mj-compte"><b>0</b><span>/ ${OXIGEN.calen} bones</span></p>
    </div>
    <ol class="mj-passes">
      ${Array.from({ length: OXIGEN.calen }, (_, i) => `<li data-i="${i}"><b>${i + 1}</b><span>INSUFLACIÓ</span></li>`).join('')}
    </ol>
    <div class="mj-mesura">
      <p class="mj-que"><b>COMENÇA</b><i>prem una vegada per agafar el compàs</i></p>
      <div class="mj-calibre">
        <div class="mj-franja"></div>
        <div class="mj-agulla"></div>
      </div>
      <div class="mj-escala"><span>massa de pressa</span><span>massa a poc a poc</span></div>
    </div>`;

  const estern = s.cos.querySelector('.mj-estern');
  const compte = s.cos.querySelector('.mj-compte > b');
  const fitxes = [...s.cos.querySelectorAll('.mj-passes li')];
  const calibre = s.cos.querySelector('.mj-calibre');
  const franja = s.cos.querySelector('.mj-franja');
  const agulla = s.cos.querySelector('.mj-agulla');
  const que = s.cos.querySelector('.mj-que');

  let bones = 0;
  let errades = 0;
  let darrera = -1;
  let tCop = -1e9;
  let banda = [0, 0];
  const bons = [];

  const planta = () => {
    const tol = OXIGEN.banda + Math.min(2, errades) * OXIGEN.marge;
    banda = [marcaOxigen(OXIGEN.objectiu - tol), marcaOxigen(OXIGEN.objectiu + tol)];
    franja.style.left = `${banda[0] * 100}%`;
    franja.style.width = `${(banda[1] - banda[0]) * 100}%`;
    calibre.dataset.min = banda[0].toFixed(3);
    calibre.dataset.max = banda[1].toFixed(3);
    franja.classList.toggle('ampla', errades > 0);
  };

  const apunta = () => {
    compte.textContent = String(bones);
    fitxes.forEach((f, j) => {
      f.classList.toggle('fet', j < bones);
      f.classList.toggle('ara', j === bones);
    });
  };

  const avall = () => {
    const ara = s.temps();
    if (darrera >= 0 && ara - darrera < OXIGEN.pausa) return;
    tCop = ara;
    estern.classList.add('enfonsat');
    setTimeout(() => estern.classList.remove('enfonsat'), 110);
    veu.pit();

    if (darrera < 0) {
      darrera = ara;
      que.querySelector('b').textContent = 'MANTÉN EL COMPÀS';
      que.querySelector('i').textContent = 'una insuflació cada ¾ de segon';
      return;
    }

    const salt = ara - darrera;
    darrera = ara;
    agulla.style.left = `${marcaOxigen(salt) * 100}%`;
    const tol = OXIGEN.banda + Math.min(2, errades) * OXIGEN.marge;
    const bo = Math.abs(salt - OXIGEN.objectiu) <= tol;

    if (!bo) {
      errades += 1;
      bones = Math.max(0, bones - 1);
      calibre.classList.add('errat');
      setTimeout(() => calibre.classList.remove('errat'), 240);
      s.diu(salt < OXIGEN.objectiu ? 'MASSA DE PRESSA' : 'MASSA A POC A POC', 'malament', 500);
      veu.no();
      apunta();
      planta();
      return;
    }

    bones += 1;
    bons.push(salt);
    veu.pas(Math.min(2, bones - 1));
    apunta();
    if (bones < OXIGEN.calen) {
      s.diu('BÉ', 'be', 320);
      return;
    }
    const mitjana = bons.slice(-OXIGEN.calen).reduce((a, b) => a + b, 0) / Math.min(bons.length, OXIGEN.calen);
    que.querySelector('b').textContent = 'VENTILAT';
    que.querySelector('i').textContent = 'satura de nou';
    calibre.classList.remove('bo');
    s.cos.insertAdjacentHTML('beforeend', `<p class="mj-lectura">${
      Math.round(60000 / mitjana)
    } insuflacions/min · ${errades ? `${errades} fora de compàs` : 'sense sortir del compàs'}</p>`);
    veu.llest();
    s.acaba(true);
  };

  s.pinta = (t) => {
    const edat = t - tCop;
    const q = edat < 170 ? 1 - edat / 170 : 0;
    estern.style.setProperty('--enfonsa', q.toFixed(3));
    if (darrera >= 0 && bones < OXIGEN.calen) {
      const obert = t - darrera;
      if (obert > OXIGEN.objectiu) agulla.style.left = `${marcaOxigen(obert) * 100}%`;
      calibre.classList.toggle('bo', Math.abs(obert - OXIGEN.objectiu)
        <= OXIGEN.banda + Math.min(2, errades) * OXIGEN.marge);
    }
  };

  s.tecla = (e) => { if (esConfirmar(e.code)) avall(); };
  s.clic = (e) => { e.preventDefault(); avall(); };

  planta();
  apunta();
  return s.promesa;
}

/* ===================================================== el sorteig i la porta

   Catorze minijocs i tres portes. Qui crida `mirar` no ha de saber que hi ha
   variants: demana l'acció i li surt una de les maneres de fer-la.

   LA REGLA DEL SORTEIG, que és tota la raó d'això: mai dues vegades seguides
   la mateixa. A l'atzar pur, amb tres variants, una de cada tres vegades et
   repetiria el mateix minijoc i una de cada nou te'l repetiria dos cops, i
   llavors tornaries a tenir el problema que es volia resoldre —fer vint
   vegades el mateix— just quan més es nota. Guardant què va sortir l'última
   vegada, la varietat es garanteix en comptes d'esperar-la.

   `esperat` és el que costa jugar la variant fent-ho bé, en mil·lisegons. No
   el fa servir el joc: el fan servir les proves, que comproven que totes les
   variants d'una acció costen aproximadament el mateix. Si algun dia algú
   afegeix una variant de curar que es faci en un segon, la prova ha de petar
   abans que la variant arribi a una partida: seria una drecera per curar, i
   curar de pressa és exactament el que la nit no pot permetre (vegeu
   `server/nit.js`).
   ========================================================================= */

const VARIANTS = {
  mirar: [
    { clau: 'auscultar', nom: 'auscultar', fn: mirarAuscultar, esperat: ENTRADA + (CALEN - 1) * PERIODE },
    { clau: 'pols', nom: 'prendre el pols', fn: mirarPols, esperat: POLS.primer + (POLS.calen - 1) * POLS.periode },
    // Tres mirades, i cada una s'espera que el raig torni a passar per la
    // pupil·la: de mitjana, mig recorregut per mirada.
    { clau: 'pupilles', nom: 'les pupil·les', fn: mirarPupilles, esperat: PUPILA.entrada + PUPILA.mirades.length * PUPILA.passada * 0.7 },
    { clau: 'saturacio', nom: 'la saturació', fn: mirarSaturacio, esperat: SAT.entrada + (SAT.calen - 1) * SAT.periode },
    { clau: 'reompliment', nom: 'el reompliment capil·lar', fn: mirarReompliment, esperat: REOMPLIMENT.entrada + REOMPLIMENT.passes.length * REOMPLIMENT.passada * 0.7 },
  ],
  curar: [
    // Les tres passes s'aguanten, de mitjana, fins al mig de la franja (que
    // es planta entre el 40 % i el 92 % del recorregut), més les pauses de
    // lectura entre passa i passa.
    { clau: 'estabilitza', nom: 'estabilitzar', fn: curarEstabilitza, esperat: 0.66 * PASSES_CURA.reduce((a, p) => a + p.ms, 0) + 2 * 170 },
    { clau: 'compressions', nom: 'compressions', fn: curarCompressions, esperat: 300 + COMPRESSIO.calen * COMPRESSIO.objectiu },
    { clau: 'hemorragia', nom: 'l’hemorràgia', fn: curarHemorragia, esperat: HEMO.passes * (HEMO.tinta + 190) + HEMO.pressio },
    // Mateixa fórmula que `hemorragia`, amb el mateix HEMO: és la seqüència
    // de lletres de debò, només amb una altra safata i un altre final.
    { clau: 'via', nom: 'la via', fn: curarVia, esperat: HEMO.passes * (HEMO.tinta + 190) + HEMO.pressio },
    // 23/10: fora «ventila'l amb la bossa» (curarMascareta): ja no es juga.
  ],
};

/* Què va sortir l'última vegada, per acció. */
const darrera = { mirar: null, curar: null };

/**
 * Tria quina variant es juga, i se'n recorda.
 *
 * @param {'mirar'|'curar'} mena
 * @param {string} [demanada]  clau d'una variant concreta (banc de proves)
 */
function triaVariant(mena, demanada) {
  const llista = VARIANTS[mena];
  const forcada = demanada && llista.find((v) => v.clau === demanada);
  const tria = forcada || (() => {
    const altres = llista.filter((v) => v.clau !== darrera[mena]);
    const d = altres.length ? altres : llista;
    return d[Math.floor(Math.random() * d.length)];
  })();
  darrera[mena] = tria.clau;
  return tria;
}

function juga(mena, arrel, dades) {
  const v = triaVariant(mena, dades?.variant);
  return v.fn(arrel, dades || {}, v);
}

/** Mirar un pacient. Torna `true` si se n'ha sortit; `false` si ho ha deixat. */
export function mirar(arrel, dades = {}) { return juga('mirar', arrel, dades); }

/** Curar-lo. Torna `true` si se n'ha sortit; `false` si ho ha deixat. */
export function curar(arrel, dades = {}) {
  // `dades.cura` és `sit.cura` del servidor (una situació de nit pot accelerar o alentir la cura):
  // 1 = normal. Per sobre d'1, el que cal fer i el temps es divideixen per aquest nombre.
  const f = Number(dades.cura);
  if (!(f > 1.05)) return juga('curar', arrel, dades);
  const antic = {
    dur: DURADA.curar,
    passes: PASSES_CURA.map((p) => p.ms),
    comp: COMPRESSIO.calen,
    oxi: OXIGEN.calen,
    hemo: HEMO.passes,
    pressio: HEMO.pressio,
  };
  DURADA.curar = Math.round(DURADA.curar / f);
  PASSES_CURA.forEach((p) => { p.ms = Math.round(p.ms / f); });
  COMPRESSIO.calen = Math.max(2, Math.round(COMPRESSIO.calen / f));
  OXIGEN.calen = Math.max(2, Math.round(OXIGEN.calen / f));
  HEMO.passes = Math.max(2, Math.round(HEMO.passes / f));
  HEMO.pressio = Math.round(HEMO.pressio / f);
  const restaura = () => {
    DURADA.curar = antic.dur;
    PASSES_CURA.forEach((p, i) => { p.ms = antic.passes[i]; });
    COMPRESSIO.calen = antic.comp;
    OXIGEN.calen = antic.oxi;
    HEMO.passes = antic.hemo;
    HEMO.pressio = antic.pressio;
  };
  const promesa = juga('curar', arrel, dades);
  Promise.resolve(promesa).then(restaura, restaura);
  return promesa;
}


/**
 * Tanca el que hi hagi obert, com si s'hagués premut ESC. Torna si n'hi havia.
 *
 * És per al joc, quan la nit s'acaba amb un minijoc a mitges (s'ha acabat la
 * ronda, comença la reunió): sense això la capa es quedava a sobre de la
 * reunió i s'empassava el teclat —inclosa la tecla de votar— fins que el
 * jugador s'adonava que havia de prémer ESC. L'acció torna buida (`false` o
 * `null`), que és el que toca: no s'ha acabat.
 */
export function tanca() {
  const s = obert;
  if (!s) return false;
  s.acaba(s.conf.cancellat, 'esc');
  s.desUneix();
  s.treu();
  return true;
}

/**
 * Les tripes, per a les proves i per al banc de `minijocs-prova.html`.
 *
 * No ho fa servir el joc. És aquí perquè les coses que es poden provar de
 * fora no s'han de provar endevinant-les pel DOM: el catàleg de variants, la
 * regla del sorteig i les durades són fets d'aquest fitxer, i si algú els
 * canvia ha de petar una prova, no una partida.
 */
/* `K` són els números dels gestos, en un sol lloc: el jugador humà simulat
   (`tests/e2e/minijocs-huma.js`) i les proves els llegeixen d'aquí en comptes
   de copiar-los, i així no poden quedar desfasats. */
const K = {
  ECG: { periode: PERIODE, entrada: ENTRADA, porta: PORTA, calen: CALEN },
  POLS,
  PUPILA: { passada: PUPILA.passada, entrada: PUPILA.entrada, zona: PUPILA.zona },
  SAT,
  REOMPLIMENT: { passada: REOMPLIMENT.passada, entrada: REOMPLIMENT.entrada, zona: REOMPLIMENT.zona },
  CURA_MS: PASSES_CURA.map((p) => p.ms),
  CURA_AMPLE: PASSES_CURA.map((p) => p.ample),
  COMPRESSIO,
  OXIGEN,
  HEMO,
};

export const intern = { VARIANTS, triaVariant, DURADA, finestra, corbaEcg, marcaRitme, COLORS, FORMES, K };


/* ==========================================================================
   NOUS MINIJOCS (21/10/2026) — hospital de nit amb zombis
   --------------------------------------------------------------------------
   Pau va demanar «muchos minijuegos y situaciones, juegos cooperativos». Els
   tres de sempre (mirar / curar) NO es toquen. Aquests són un catàleg
   a part, que arrenca amb `minijoc(id, arrel, opcions)` i entrega sempre:

     { ok, id, mode:'sol'|'bot'|'parella', rol:'A'|'B', ms, errors, motiu? }

   Inspiració (cerca web + coneixement de joc): Keep Talking and Nobody
   Explodes (un veu la bomba, l'altre el manual: informació asimètrica),
   Overcooked (coordinació forçada), Among Us (tasques curtes de cables i
   targetes), Operation (el filferro que brunz), Lethal Company (quadre
   elèctric i ràdio), Project Zomboid (barricar finestres), It Takes Two
   (accions en parella sincronitzades).
   https://igf.com/content/keep-talking-and-nobody-explodes
   https://pixelpoppers.com/review/keep-talking-and-nobody-explodes/

   Regles que es mantenen de la casa:
   · Tot es juga amb TECLAT (cap clic imprescindible, el punter s'allibera en
     obrir com a `Sessio`). Els números són tecles 1-9, no botons.
   · El temps no mata: la barra es posa vermella i l'esperes. Errar = repetir
     i sumar a `errors`; el servidor pot usar `errors` per puntuar.
   · COOPERATIUS: dos rols (A/B) amb informació diferent. El transport és
     `opcions.coop = { rol, seed, envia(msg), escolta(fn)→off }`. Sense
     `coop` juga el mode `bot`: un company simulat parla el MATEIX protocol
     (i et diu coses per la ràdio amb retard humà). Tots dos clients
     construeixen l'escenari amb la mateixa `seed`, així només viatgen
     esdeveniments petits (vegeu docs/minijocs-situacions.md).
   ========================================================================== */

/** Generador pseudoaleatori determinista (mulberry32). Mateixa llavor = mateix escenari. */
function rng(llavor) {
  let a = (llavor >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const barreja = (r, llista) => {
  const v = [...llista];
  for (let j = v.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [v[j], v[k]] = [v[k], v[j]]; }
  return v;
};
const digitDe = (e) => { const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code || ''); return m ? +m[1] : 0; };
const coma = (n) => String(n).replace('.', ',');

const NOUS = {};
const defineix = (id, meta) => { NOUS[id] = { id, ...meta }; };

/**
 * Obre un minijoc nou. `opcions`: { nom, sala, seed, rol, coop, jugadors, rolEquip }.
 *  · `rol`/`coop.rol`: el teu seient ('A'..'D'); `jugadors`: quants seients (2-4 als d'equip).
 *  · `rolEquip`: el teu rol de la partida ('direccio'...); si coincideix amb `rolLider` del minijoc,
 *    tens el bonus (vegeu `bonus` al CATALEG) i el resultat porta `lider:true`.
 *  · `coop.bots`: seients que ha de simular AQUEST client (la resta són humans remots).
 * @returns {Promise<{ok:boolean,id:string,mode:string,rol:string,ms:number,errors:number,lider:boolean,jugadors:number}>}
 */
export function minijoc(id, arrel, opcions = {}) {
  const meta = NOUS[id];
  if (!meta) return Promise.resolve({ ok: false, id, motiu: 'desconegut', mode: 'sol', rol: 'A', ms: 0, errors: 0, lider: false, jugadors: 1 });
  const seed = ((opcions.coop?.seed ?? opcions.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0) || 1;
  const parella = !!(meta.coop && opcions.coop && typeof opcions.coop.envia === 'function');
  const lim = meta.jugadors || { min: 2, max: 2 };
  const demanats = Number(opcions.coop?.jugadors ?? opcions.jugadors) || lim.max;
  const n = meta.coop ? Math.max(lim.min, Math.min(lim.max, demanats)) : 1;
  const seients = 'ABCD'.slice(0, n).split('');
  const volgut = (parella ? opcions.coop.rol : opcions.rol) || 'A';
  const rol = seients.includes(volgut) ? volgut : 'A';
  const mode = !meta.coop ? 'sol' : parella ? 'parella' : 'bot';
  const lider = !!meta.rolLider && opcions.rolEquip === meta.rolLider;

  const s = nova(arrel, {
    mena: 'nou', variant: id,
    gest: meta.titol + (meta.coop ? ` · ${meta.rols[rol]}` : ''),
    sota: meta.sota, nom: opcions.nom || 'GUÀRDIA DE NIT', sala: opcions.sala || 'HOSPITAL',
    durada: meta.durada, accent: meta.accent || FOSFOR,
    cancellat: { ok: false, id, motiu: 'esc', mode, rol, ms: 0, errors: 0, lider, jugadors: n },
    celebra: 650, tard: meta.tard || 'ES FA TARD...',
    pistes: (() => { const p = typeof meta.pista === 'object' ? meta.pista[rol] : meta.pista; return typeof p === 'function' ? p(n) : p; })(),
  });
  s.capa.dataset.coop = meta.coop ? mode : '';
  s.capa.dataset.rol = rol;
  s.capa.dataset.jugadors = String(n);

  const timers = new Set();
  const espera = (ms, fn) => {
    const t = setTimeout(() => { timers.delete(t); if (!s.acabada) fn(); }, ms);
    timers.add(t); return t;
  };
  s.promesa.then(() => { timers.forEach(clearTimeout); });

  // La veu dels companys simulats (dos humans parlen pel seu canal).
  const veuEl = document.createElement('p');
  veuEl.className = 'nj-veu'; veuEl.hidden = true;
  s.cos.insertAdjacentElement('afterend', veuEl);

  const mans = [], bots = [];
  const aMans = (m) => { if (!s.acabada) mans.forEach((h) => h(m)); };
  const aBots = (m, menys) => bots.forEach((b) => { if (b !== menys) b.handlers.forEach((h) => h(m)); });
  const porta = { sobre: (fn) => mans.push(fn), envia() {} };
  const remot = parella ? (m) => { try { opcions.coop.envia(m); } catch { /* xarxa caiguda: el joc continua */ } } : () => {};
  porta.envia = (m) => { const x = { ...m, de: rol }; remot(x); espera(90, () => aBots(x)); };
  if (parella) {
    const off = opcions.coop.escolta?.((m) => { if (!s.acabada && m) { aMans(m); aBots(m); } });
    if (typeof off === 'function') s.promesa.then(off);
  }
  const botSeients = mode === 'bot' ? seients.filter((x) => x !== rol)
    : parella ? (opcions.coop.bots || []).filter((x) => seients.includes(x) && x !== rol) : [];
  for (const seat of botSeients) {
    const b = {
      rol: seat, handlers: [], espera,
      r: rng(seed ^ Math.imul(seat.charCodeAt(0), 2654435761)),
      sobre(fn) { b.handlers.push(fn); },
      envia(m) { const x = { ...m, de: seat }; remot(x); espera(90, () => { aMans(x); aBots(x, b); }); },
      diu(text) { b.envia({ t: 'diu', text }); },
    };
    bots.push(b);
  }
  porta.sobre((m) => {
    if (m.t !== 'diu') return;
    veuEl.textContent = `${mode === 'bot' || botSeients.includes(m.de) ? 'COMPANY (IA)' : 'COMPANY'}: ${m.text}`;
    veuEl.hidden = false; veu.clic(true);
  });

  const c = {
    s, id, rol, mode, seed, porta, espera, n, seients, lider, r: rng(seed), novaR: () => rng(seed), errors: 0,
    bot: bots[0] || null, perdonat: false,
    err(text) {
      // Bonus d'errades: qui lidera el minijoc té la primera errada perdonada.
      if (lider && meta.bonus?.tipus === 'errors' && !c.perdonat) { c.perdonat = true; s.diu('PERDONAT · ' + text, '', 700); return; }
      c.errors += 1; s.diu(text, 'malament', 650); veu.no();
    },
    fi(extra = {}) {
      if (s.acabada) return;
      veu.llest();
      s.acaba({ ok: true, id, mode, rol, ms: Math.round(s.temps()), errors: c.errors, lider, jugadors: n, ...extra });
    },
  };
  meta.fn(c);
  if (meta.bot) for (const b of bots) meta.bot(b, c);
  return s.promesa;
}

/* ====================================================== SOLS (13 minijocs) */

const kb = (k) => `<kbd>${k}</kbd>`;

/* 1. BARRICADA — Project Zomboid: clavar taulons a la finestra. Dues mans
   que s'alternen (← →); repetir la mateixa mà fa rebotar el martell. */
defineix('barricada', {
  titol: 'BARRICADA LA FINESTRA', sota: 'tres taulons, quatre claus cadascun', durada: 9000, accent: '#ff8a3d',
  pista: `alterna <kbd>←</kbd> <kbd>→</kbd> (o <kbd>A</kbd> <kbd>D</kbd>) a cada cop de martell`,
  inspirat: 'Project Zomboid',
  fn(c) {
    const { s } = c; const T = 3, P = 4;
    s.cos.innerHTML = `<ul class="nj-taulons">${'<li><i></i><i></i><i></i><i></i></li>'.repeat(T)}</ul>`;
    const claus = [...s.cos.querySelectorAll('.nj-taulons i')];
    let darrera = null, n = 0;
    s.tecla = (e) => {
      const k = (e.code === 'ArrowLeft' || e.code === 'KeyA') ? 'ESQ' : (e.code === 'ArrowRight' || e.code === 'KeyD') ? 'DRE' : null;
      if (!k) return;
      if (k === darrera) { c.err('ALTERNA LES MANS'); return; }
      darrera = k; claus[n].classList.add('fet'); n += 1; veu.pit();
      s.marca('be');
      if (n >= T * P) c.fi();
    };
  },
});

/* 2. QUADRE ELÈCTRIC — Lethal Company: deixa els interruptors com el pla. */
defineix('quadre', {
  titol: 'QUADRE ELÈCTRIC', sota: 'torna a posar els fusibles com diu el pla', durada: 10000, accent: '#ffd23f',
  pista: `deixa els interruptors de baix iguals que el model de dalt (<kbd>1</kbd>–<kbd>6</kbd>)`,
  inspirat: 'Lethal Company / Among Us',
  fn(c) {
    const { s, r } = c; const N = 6;
    const obj = Array.from({ length: N }, () => r() < 0.5);
    const mal = barreja(r, [0, 1, 2, 3, 4, 5]).slice(0, 3 + (r() < 0.5 ? 1 : 0));
    const ara = obj.map((v, i) => (mal.includes(i) ? !v : v));
    const fila = (cls, llista, nums) => `<div class="nj-fila ${cls}">${llista.map((v, i) =>
      `<span class="nj-int${v ? ' on' : ''}" data-i="${i}">${nums ? kb(i + 1) : ''}<b>${v ? 'ON' : 'OFF'}</b></span>`).join('')}</div>`;
    s.cos.innerHTML = `${fila('pla', obj, false)}<hr class="nj-sep">${fila('quadre', ara, true)}`;
    const ints = [...s.cos.querySelectorAll('.quadre .nj-int')];
    s.tecla = (e) => {
      const d = digitDe(e); if (d < 1 || d > N) return;
      ara[d - 1] = !ara[d - 1]; veu.clic(true);
      ints[d - 1].classList.toggle('on', ara[d - 1]); ints[d - 1].querySelector('b').textContent = ara[d - 1] ? 'ON' : 'OFF';
      if (ara.every((v, i) => v === obj[i])) c.fi();
    };
  },
});

/* 3. ARMARI — memoritza el codi del paper abans que s'amagui. */
defineix('armari', {
  titol: 'ARMARI DE MEDICINES', sota: 'memoritza el codi i escriu-lo', durada: 11000, accent: '#4db8ff',
  pista: 'mira el codi: <b>s’amaga en 3 segons</b>',
  inspirat: 'Escape rooms / Among Us',
  fn(c) {
    const { s, r } = c;
    const codi = Array.from({ length: 4 }, () => 1 + Math.floor(r() * 9)).join('');
    s.cos.innerHTML = `<p class="nj-gran nj-codi" data-x="codi">${codi}</p><p class="nj-etq" data-x="entrada">&nbsp;</p>`;
    const g = s.cos.querySelector('[data-x=codi]'), ent = s.cos.querySelector('[data-x=entrada]');
    let fase = 'veu', escrit = '';
    const mostra = (ms) => {
      fase = 'veu'; escrit = ''; g.textContent = codi; ent.textContent = ' ';
      s.pistes(`mira el codi: <b>s’amaga en ${Math.round(ms / 1000)} s</b>`);
      c.espera(ms, () => { fase = 'escriu'; g.textContent = '····'; s.pistes('escriu els 4 números del codi'); });
    };
    mostra(3200);
    s.tecla = (e) => {
      const d = digitDe(e); if (fase !== 'escriu' || d < 1) return;
      escrit += d; veu.clic(true); ent.textContent = escrit.padEnd(4, '·');
      if (escrit.length < 4) return;
      if (escrit === codi) { g.textContent = codi; c.fi(); }
      else { c.err('NO ÉS AQUEST'); mostra(2000); }
    };
  },
});

/* 4. FARMACIOLA — fàrmacs amb noms gairebé iguals. */
const FARMACS = [
  ['AMOXICIL·LINA', 'AMPICIL·LINA', 'AMLODIPINA', 'AMIODARONA', 'AMITRIPTILINA', 'AMOXAPINA'],
  ['ATROPINA', 'ADRENALINA', 'NORADRENALINA', 'ATENOLOL', 'ATORVASTATINA', 'ALBUTEROL'],
];
defineix('farmaciola', {
  titol: 'FARMACIOLA', sota: 'agafa el fàrmac EXACTE de la recepta', durada: 10000, accent: '#3ddc97',
  pista: `llegeix la recepta i prem el <kbd>número</kbd> de l’ampolla`,
  inspirat: 'Operation / Papers Please',
  fn(c) {
    const { s, r } = c; let ronda = 0; const RONDES = 2; let bons = [];
    const nova_ = () => {
      const llista = FARMACS[ronda]; const bo = llista[Math.floor(r() * llista.length)];
      const ordre = barreja(r, llista); bons = ordre.map((n) => n === bo);
      s.cos.innerHTML = `<p class="nj-recepta">RECEPTA: <b>${bo}</b></p>
        <ul class="nj-prestatge">${ordre.map((n, i) => `<li>${kb(i + 1)}<span>${n}</span></li>`).join('')}</ul>`;
    };
    nova_();
    s.tecla = (e) => {
      const d = digitDe(e); if (d < 1 || d > bons.length) return;
      if (!bons[d - 1]) { c.err('AQUEST NO'); return; }
      veu.pas(ronda); ronda += 1;
      if (ronda >= RONDES) c.fi(); else nova_();
    };
  },
});

/* 5. RÀDIO — Lethal Company: sintonitza l'emissora del servei d'emergències. */
defineix('radio', {
  titol: 'SINTONITZA LA RÀDIO', sota: 'busca el senyal i aguanta-hi', durada: 14000, accent: '#4db8ff',
  pista: `mou <kbd>←</kbd> <kbd>→</kbd> fins que el senyal s’ompli; <b>aguanta-hi 1 segon</b>`,
  inspirat: 'Lethal Company',
  fn(c) {
    const { s, r } = c;
    const obj = Math.round((90 + r() * 16) * 10) / 10;
    let f = obj + (r() < 0.5 ? -1 : 1) * (7 + r() * 3);
    f = Math.max(88, Math.min(108, f));
    const MSG = 'ATENCIO UNITAT TRES AMBULANCIA EN CAMI';
    s.cos.innerHTML = `<p class="nj-gran" data-x="f">--,- MHz</p>
      <div class="nj-mesura"><i data-x="sen"></i></div>
      <p class="nj-etq" data-x="msg">&nbsp;</p>`;
    const fEl = s.cos.querySelector('[data-x=f]'), sen = s.cos.querySelector('[data-x=sen]');
    const msg = s.cos.querySelector('[data-x=msg]');
    const premuts = new Set(); let ult = null, bloc = 0, quadre = 0;
    const dir = (e) => (e.code === 'ArrowLeft' || e.code === 'KeyA') ? -1 : (e.code === 'ArrowRight' || e.code === 'KeyD') ? 1 : 0;
    s.tecla = (e) => { const d = dir(e); if (d) premuts.add(d); };
    s.amunt = (e) => { const d = dir(e); if (d) premuts.delete(d); };
    s.pinta = (t) => {
      const dt = ult == null ? 0 : Math.min(0.1, (t - ult) / 1000); ult = t;
      let v = 0; for (const d of premuts) v += d;
      f = Math.max(88, Math.min(108, f + v * 6 * dt));
      const sen_ = Math.max(0, 1 - Math.abs(f - obj) / 8);
      const dins = Math.abs(f - obj) <= 0.5;
      bloc = dins ? Math.min(1100, bloc + dt * 1000) : Math.max(0, bloc - dt * 1500);
      s.capa.dataset.f = f.toFixed(2); s.capa.dataset.obj = String(obj); s.capa.dataset.senyal = sen_.toFixed(2);
      sen.style.transform = `scaleX(${sen_})`;
      if ((quadre++ & 3) === 0) {
        fEl.textContent = `${coma(f.toFixed(1))} MHz`;
        msg.textContent = [...MSG].map((ch) => (ch === ' ' || Math.random() < sen_ * 1.05 ? ch : '▒')).join('');
      }
      if (bloc >= 1100) { msg.textContent = MSG; c.fi(); }
    };
  },
});

/* 6. GENERADOR — fes rodar el motor picant ESPAI sense parar. */
defineix('generador', {
  titol: 'ARRENCA EL GENERADOR', sota: 'estira la corda fins que agafi', durada: 8000, accent: '#ffd23f',
  pista: `pica <kbd>ESPAI</kbd> sense parar; si pares, el motor es cala`,
  inspirat: 'Lethal Company / Project Zomboid',
  fn(c) {
    const { s } = c; let rpm = 0, ult = null;
    s.cos.innerHTML = `<div class="nj-mesura nj-gran-m"><i data-x="rpm"></i></div>`;
    const el = s.cos.querySelector('[data-x=rpm]');
    s.tecla = (e) => { if (esConfirmar(e.code)) { rpm = Math.min(1, rpm + 0.09); veu.clic(); if (rpm >= 1) c.fi(); } };
    s.pinta = (t) => {
      const dt = ult == null ? 0 : Math.min(0.1, (t - ult) / 1000); ult = t;
      rpm = Math.max(0, rpm - 0.22 * dt);
      el.style.transform = `scaleX(${rpm})`;
      s.capa.dataset.rpm = rpm.toFixed(2);
      if (rpm >= 0.999) c.fi();
    };
  },
});

/* 7. SUTURA — Operation: el filferro. Segueix la ferida sense tocar la vora. */
defineix('sutura', {
  titol: 'SUTURA', sota: 'segueix la ferida sense tocar la vora', durada: 12000, accent: '#ff4d5e',
  pista: `l’agulla avança sola; mou-la amunt i avall amb <kbd>↑</kbd> <kbd>↓</kbd>`,
  inspirat: 'Operation / buzz wire',
  fn(c) {
    const { s } = c; const W = 460, H = 150, MIG = 26;
    const cy = (x) => H / 2 + 30 * Math.sin(x / 60) + 10 * Math.sin(x / 26);
    s.cos.innerHTML = `<canvas class="nj-llenc" width="${W}" height="${H}"></canvas>`;
    const cv = s.cos.querySelector('canvas'), g = cv.getContext('2d');
    let x = 0, y = cy(0), ult = null, flaix = 0; const premuts = new Set();
    const dir = (e) => (e.code === 'ArrowUp' || e.code === 'KeyW') ? -1 : (e.code === 'ArrowDown' || e.code === 'KeyS') ? 1 : 0;
    s.tecla = (e) => { const d = dir(e); if (d) premuts.add(d); };
    s.amunt = (e) => { const d = dir(e); if (d) premuts.delete(d); };
    s.pinta = (t) => {
      const dt = ult == null ? 0 : Math.min(0.1, (t - ult) / 1000); ult = t;
      let v = 0; for (const d of premuts) v += d;
      x += 85 * dt; y = Math.max(0, Math.min(H, y + v * 140 * dt));
      if (Math.abs(y - cy(x)) > MIG) {
        x = Math.max(0, x - 70); y = cy(x); c.err('BRRR! HAS TOCAT LA VORA'); flaix = 14;
      }
      s.capa.dataset.y = y.toFixed(1); s.capa.dataset.cy = cy(x).toFixed(1); s.capa.dataset.x = x.toFixed(0);
      g.clearRect(0, 0, W, H);
      g.fillStyle = flaix > 0 ? '#3a1015' : '#111b19'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#ff4d5e'; g.lineWidth = 2;
      for (const sg of [-1, 1]) { g.beginPath(); for (let i = 0; i <= W; i += 4) { const yy = cy(i) + sg * MIG; if (i) g.lineTo(i, yy); else g.moveTo(i, yy); } g.stroke(); }
      g.strokeStyle = '#3ddc97'; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(0, cy(0)); for (let i = 4; i <= W; i += 4) g.lineTo(i, cy(i)); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#dde8e4'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
      if (flaix > 0) flaix -= 1;
      if (x >= W) c.fi();
    };
  },
});

/* 8. TRIATGE — classifica tres ferits pels símptomes. */
const CASOS = [
  ['roig', 'No respira i té els llavis blavosos'], ['roig', 'Hemorràgia a la cuixa que no s’atura'], ['roig', 'Inconscient, sense pols'],
  ['groc', 'Fractura oberta a la cama, conscient'], ['groc', 'Mossegada fresca a la mà i ja té febre'], ['groc', 'Cremada greu a l’avantbraç'],
  ['verd', 'Tall petit al dit, sagna poc'], ['verd', 'Es gira el turmell però camina sol'], ['verd', 'Molt nerviós, respira bé i parla'],
];
const TRI_TECLA = { KeyR: 'roig', KeyG: 'groc', KeyV: 'verd' };
defineix('triatge', {
  titol: 'TRIATGE ÀGIL', sota: 'tres ferits, un color cadascun', durada: 12000, accent: '#ff4d5e',
  pista: 'classifica el ferit segons com està',
  inspirat: 'Triatge START real',
  fn(c) {
    const { s, r } = c; const cas = barreja(r, CASOS).slice(0, 3); let i = 0;
    const pinta = () => {
      s.cos.innerHTML = `<p class="nj-recepta">FERIT: <b>${cas[i][1]}</b></p>
        <div class="nj-fila">${['roig', 'groc', 'verd'].map((k) => `<span class="nj-int">${kb(k === 'roig' ? 'R' : k === 'groc' ? 'G' : 'V')}${pastilla(k)}</span>`).join('')}</div>`;
    };
    pinta();
    s.tecla = (e) => {
      const k = TRI_TECLA[e.code]; if (!k) return;
      if (k !== cas[i][0]) { c.err('AQUEST NO ÉS ' + COLORS[k].nom); return; }
      veu.pas(i); i += 1; if (i >= 3) c.fi(); else pinta();
    };
  },
});

/* 9. ANÀLISI — troba la mostra infectada (≥ 2 valors alts). */
defineix('analisi', {
  titol: 'ANÀLISI DE SANG', sota: 'quina mostra és la infectada?', durada: 16000, accent: '#ff4d5e',
  pista: `INFECTAT = <b>almenys DOS valors alts</b> (febre ≥ 38,5 · pols ≥ 110 · leucòcits ≥ 15). Prem el <kbd>número</kbd>`,
  inspirat: 'The Thing (prova de sang) / deducció',
  fn(c) {
    const { s, r } = c; let ronda = 0; const RONDES = 2; let bo = 0;
    const rang = (a, b) => a + Math.floor(r() * (b - a + 1));
    const mostra = (alts) => ({
      feb: alts[0] ? rang(385, 405) / 10 : rang(360, 379) / 10,
      pols: alts[1] ? rang(110, 140) : rang(60, 95),
      leu: alts[2] ? rang(15, 25) : rang(5, 10),
    });
    const nova_ = () => {
      bo = Math.floor(r() * 6);
      const files = Array.from({ length: 6 }, (_, i) => {
        let alts;
        if (i === bo) { const lliure = Math.floor(r() * 3); alts = [true, true, true]; if (r() < 0.6) alts[lliure] = false; }
        else { alts = [false, false, false]; if (r() < 0.55) alts[Math.floor(r() * 3)] = true; }
        return mostra(alts);
      });
      s.cos.innerHTML = `<table class="nj-taula"><tr><th></th><th>FEBRE</th><th>POLS</th><th>LEUC.</th></tr>${files.map((m, i) =>
        `<tr><td>${kb(i + 1)}</td><td>${coma(m.feb.toFixed(1))}</td><td>${m.pols}</td><td>${m.leu}</td></tr>`).join('')}</table>`;
    };
    nova_();
    s.tecla = (e) => {
      const d = digitDe(e); if (d < 1 || d > 6) return;
      if (d - 1 !== bo) { c.err('AQUESTA ÉS SANA'); return; }
      veu.pas(ronda); ronda += 1; if (ronda >= RONDES) c.fi(); else nova_();
    };
  },
});

/* ============================================================ COOPERATIUS
   Sis minijocs on cada jugador veu una part diferent. Cada `fn` serveix els
   dos rols; cada `bot` fa de company quan només hi ha un jugador. */

const COLS_B = [['vermell', '#ff4d5e'], ['blau', '#4db8ff'], ['groc', '#ffd23f'], ['blanc', '#f0f4f2'], ['negre', '#5b6663']];
const reglaBomba = (cs) => {
  if (!cs.includes('vermell')) return { i: 1, n: 1 };
  if (cs[3] === 'blanc') return { i: 3, n: 2 };
  if (cs.filter((k) => k === 'blau').length > 1) return { i: cs.lastIndexOf('blau'), n: 3 };
  return { i: 0, n: 4 };
};
const MANUAL_BOMBA = [
  'Si NO hi ha cap cable vermell, talla el SEGON cable.',
  'Altrament, si l’últim cable (el 4) és blanc, talla l’ÚLTIM.',
  'Altrament, si hi ha MÉS D’UN cable blau, talla l’últim blau.',
  'Altrament, talla el PRIMER cable.',
];

/* C1. BOMBA — Keep Talking: A veu els cables, B té el manual. */
defineix('bomba', {
  coop: true, rols: { A: 'ARTIFICIER (veu els cables)', B: 'MANUAL (llegeix les regles)' },
  titol: 'DESACTIVA LA BOMBA', sota: 'l’un veu la bomba, l’altre té el manual', durada: 40000, accent: '#ff4d5e',
  pista: { A: `Talla el cable correcte amb <kbd>1</kbd>–<kbd>4</kbd>. El manual el té el teu company: descriu-li els cables.`, B: `Busca la regla que toca i digues-li quin cable ha de tallar (o marca’l amb <kbd>1</kbd>–<kbd>4</kbd>).` },
  inspirat: 'Keep Talking and Nobody Explodes',
  fn(c) {
    const { s, r, rol, porta } = c; const RONDES = 2;
    const bombes = Array.from({ length: RONDES }, () => Array.from({ length: 4 }, () => COLS_B[Math.floor(r() * 5)][0]));
    let ronda = 0; const hex = Object.fromEntries(COLS_B);
    const pinta = () => {
      if (rol === 'A') {
        s.cos.innerHTML = `<ul class="nj-cables">${bombes[ronda].map((k, i) => `<li data-c="${k}">${kb(i + 1)}<i style="background:${hex[k]}"></i><b>${k.toUpperCase()}</b></li>`).join('')}</ul>`;
      } else {
        s.cos.innerHTML = `<ol class="nj-manual">${MANUAL_BOMBA.map((t) => `<li>${t}</li>`).join('')}</ol>`;
      }
    };
    pinta();
    const aplicaTall = (i) => {
      if (reglaBomba(bombes[ronda]).i === i) { veu.cop(); ronda += 1; if (ronda >= RONDES) c.fi(); else pinta(); }
      else c.err('BIP! CABLE EQUIVOCAT');
    };
    porta.sobre((m) => {
      if (m.t === 'tall' && rol === 'B' && m.ronda === ronda) aplicaTall(m.i);
    });
    s.tecla = (e) => {
      const d = digitDe(e); if (d < 1 || d > 4) return;
      if (rol === 'A') { porta.envia({ t: 'tall', ronda, i: d - 1 }); aplicaTall(d - 1); }
      else porta.envia({ t: 'ordre', i: d - 1 });
    };
  },
  bot(b, c) {
    const r = c.novaR(); const RONDES = 2;
    const bombes = Array.from({ length: RONDES }, () => Array.from({ length: 4 }, () => COLS_B[Math.floor(r() * 5)][0]));
    let ronda = 0;
    if (b.rol === 'B') { // el bot té el manual: diu la regla que toca
      const diu = () => b.espera(2200, () => b.diu(`Mira la regla ${reglaBomba(bombes[ronda]).n}: "${MANUAL_BOMBA[reglaBomba(bombes[ronda]).n - 1]}"`));
      diu();
      b.sobre((m) => { if (m.t === 'tall') { if (reglaBomba(bombes[ronda]).i === m.i) ronda += 1; if (ronda < RONDES) diu(); } });
    } else { // el bot veu els cables: els canta i talla quan el jugador marca
      const canta = () => b.espera(1200, () => b.diu('Cables: ' + bombes[ronda].map((k, i) => `${i + 1} ${k}`).join(', ') + '.'));
      canta();
      b.sobre((m) => {
        if (m.t !== 'ordre') return;
        b.espera(800, () => {
          const bo = reglaBomba(bombes[ronda]).i === m.i; b.envia({ t: 'tall', ronda, i: m.i });
          if (bo) { ronda += 1; if (ronda < RONDES) canta(); } else b.diu('Ui! Torna a mirar el manual.');
        });
      });
    }
  },
});

/* C2. REANIMACIÓ — A comprimeix (4), B ventila: coordinació sense veure's. */
defineix('reanimacio', {
  coop: true, rols: { A: 'COMPRESSIONS', B: 'VENTILACIÓ' },
  titol: 'REANIMACIÓ A DOS', sota: '4 compressions, 1 ventilació, tres cicles', durada: 22000, accent: '#ff4d5e',
  pista: { A: `Comprimeix amb <kbd>ESPAI</kbd>. El teu company compta: para quan ho digui.`, B: `Compta les compressions del company. Ventila amb <kbd>V</kbd> quan siguin quatre.` },
  inspirat: 'Overcooked (coordinació) / RCP real 30:2 simplificada',
  fn(c) {
    const { s, rol, porta } = c; const PER = 4, CICLES = 3; let comp = 0, cicles = 0;
    const pinta = () => {
      const dots = rol === 'B' ? `<p class="nj-gran" data-x="d">${'●'.repeat(comp)}${'○'.repeat(PER - comp)}</p></p>` : '<p class="nj-gran">♥</p>';
      s.cos.innerHTML = dots;
    };
    pinta();
    const aplica = (ev) => {
      if (ev === 'comp') { if (comp >= PER) { c.err('MASSA COMPRESSIONS'); return; } comp += 1; veu.pit(); }
      else { if (comp !== PER) { c.err('LA BOSSA ESTÀ BUIDA: ENCARA NO'); return; } comp = 0; cicles += 1; veu.cop(); if (cicles >= CICLES) { pinta(); c.fi(); return; } }
      pinta();
    };
    porta.sobre((m) => { if (m.t === 'comp' || m.t === 'vent') aplica(m.t); });
    s.tecla = (e) => {
      if (rol === 'A' && esConfirmar(e.code)) { porta.envia({ t: 'comp' }); aplica('comp'); }
      if (rol === 'B' && e.code === 'KeyV') { porta.envia({ t: 'vent' }); aplica('vent'); }
    };
  },
  bot(b) {
    if (b.rol === 'B') { // el bot ventila després de comptar 4
      let n = 0;
      b.sobre((m) => {
        if (m.t === 'comp') { n += 1; if (n === 4) b.espera(450, () => { b.diu('Ara ventilo!'); b.envia({ t: 'vent' }); n = 0; }); }
      });
    } else { // el bot comprimeix, i espera que el jugador ventili
      const cicle = (ini) => { for (let k = 0; k < 4; k++) b.espera(ini + k * 520, () => b.envia({ t: 'comp' })); };
      b.espera(500, () => b.diu('Comprimeixo. Ventila quan en porti quatre!'));
      cicle(900);
      b.sobre((m) => { if (m.t === 'vent') b.espera(700, () => cicle(0)); });
    }
  },
});

/* C3. BARRICADA A DOS — A aguanta el taulell, B clava; sense A, B es colpeja els dits. */
defineix('barricada-doble', {
  coop: true, rols: { A: 'AGUANTA EL TAULELL', B: 'MARTELL' },
  titol: 'BARRICADA A DOS', sota: 'un aguanta, l’altre clava sis claus', durada: 16000, accent: '#ff8a3d',
  pista: { A: `Mantén <kbd>ESPAI</kbd> per aguantar el taulell mentre l’altre clava.`, B: `Clava amb <kbd>H</kbd>, només mentre el taulell estigui fermat.` },
  inspirat: 'Project Zomboid / It Takes Two',
  fn(c) {
    const { s, rol, porta } = c; const N = 6; let subj = false, claus = 0, ult = -1e9;
    s.cos.innerHTML = `<p class="nj-gran" data-x="st">&nbsp;</p>`;
    const st = s.cos.querySelector('[data-x=st]');
    const pinta = () => {
      st.textContent = subj ? 'TAULELL FERMAT' : 'TAULELL LLIURE';
      st.classList.toggle('bo', subj);
    };
    pinta();
    porta.sobre((m) => {
      if (m.t === 'sub') { subj = !!m.on; pinta(); }
      if (m.t === 'clau') { if (m.ok) { claus = m.n; veu.pit(); } pinta(); if (claus >= N) c.fi(); }
    });
    const premAguanta = () => { if (rol !== 'A' || subj) return; subj = true; porta.envia({ t: 'sub', on: 1 }); veu.clic(); pinta(); };
    const deixa = () => { if (rol !== 'A' || !subj) return; subj = false; porta.envia({ t: 'sub', on: 0 }); pinta(); };
    s.tecla = (e) => {
      if (rol === 'A' && esConfirmar(e.code)) premAguanta();
      if (rol === 'B' && e.code === 'KeyH') {
        if (s.temps() - ult < 280) return; ult = s.temps();
        if (!subj) { c.err('ET COLPEJES ELS DITS: EL TAULELL NO ESTÀ FERMAT'); porta.envia({ t: 'clau', ok: 0 }); return; }
        claus += 1; porta.envia({ t: 'clau', ok: 1, n: claus }); veu.pit(); pinta(); if (claus >= N) c.fi();
      }
    };
    s.amunt = (e) => { if (esConfirmar(e.code)) deixa(); };
    s.clicAlt = () => deixa();
  },
  bot(b) {
    if (b.rol === 'A') { // el bot aguanta, i a mig camí es deixa anar un moment
      let n = 0; b.espera(700, () => { b.diu('Aguanto el taulell!'); b.envia({ t: 'sub', on: 1 }); });
      b.sobre((m) => {
        if (m.t === 'clau' && m.ok) {
          n = m.n;
          if (n === 3) b.espera(250, () => {
            b.envia({ t: 'sub', on: 0 }); b.diu('Un moment, reajusto la fusta...');
            b.espera(1300, () => { b.envia({ t: 'sub', on: 1 }); b.diu('Ja! Endavant.'); });
          });
        }
      });
    } else { // el bot clava mentre el jugador aguanta
      let subj = false, n = 0, viu = false;
      const cop = () => { viu = false; if (!subj || n >= 6) return; n += 1; b.envia({ t: 'clau', ok: 1, n }); if (n < 6) { viu = true; b.espera(620, cop); } };
      b.sobre((m) => { if (m.t === 'sub') { subj = !!m.on; if (subj && !viu && n < 6) { viu = true; b.espera(600, cop); } } });
      b.espera(400, () => b.diu('Tu aguanta, jo clavo.'));
    }
  },
});

/* C4. CODI DE LA PORTA — A veu el codi en símbols, B té el teclat. */
const SIMBOLS = [['★', 'estrella'], ['▲', 'triangle'], ['●', 'cercle'], ['■', 'quadrat'], ['♥', 'cor'], ['✚', 'creu']];
defineix('porta-simbols', {
  coop: true, rols: { A: 'LLEGEIX EL CODI', B: 'TECLAT' },
  titol: 'PORTA DE QUARANTENA', sota: 'un veu el codi, l’altre té el teclat', durada: 24000, accent: '#4db8ff',
  pista: { A: `Dicta cada símbol del codi, en ordre, amb <kbd>ESPAI</kbd>.`, B: `Prem la tecla del símbol que et dicta el company.` },
  inspirat: 'Keep Talking (Símbols)',
  fn(c) {
    const { s, r, rol, porta } = c;
    const seq = barreja(r, [0, 1, 2, 3, 4, 5]).slice(0, 4), tecles = barreja(r, [0, 1, 2, 3, 4, 5]);
    let pos = 0, dictats = 0;
    const pinta = () => {
      if (rol === 'A') {
        s.cos.innerHTML = `<p class="nj-gran nj-codi">${seq.map((k, i) => `<span class="${i < pos ? 'bo' : ''}">${SIMBOLS[k][0]}</span>`).join(' ')}</p>`;
      } else {
        s.cos.innerHTML = `<ul class="nj-prestatge nj-dos">${tecles.map((k, i) => `<li>${kb(i + 1)}<span>${SIMBOLS[k][0]} ${SIMBOLS[k][1]}</span></li>`).join('')}</ul>
          <p class="nj-etq" data-x="d">&nbsp;</p>`;
      }
    };
    pinta();
    const aplicaTecla = (sim) => {
      if (sim === seq[pos]) { pos += 1; veu.pas(pos % 3); if (pos >= 4) { pinta(); c.fi(); return; } }
      else { c.err('CODI ERRONI: TORNEU A COMENÇAR'); pos = 0; dictats = 0; }
      pinta();
    };
    porta.sobre((m) => {
      if (m.t === 'dicta' && rol === 'B') { const d = s.cos.querySelector('[data-x=d]'); if (d) d.textContent = `El company dicta: ${SIMBOLS[m.s][1].toUpperCase()}`; }
      if (m.t === 'tecla') aplicaTecla(m.s);
    });
    s.tecla = (e) => {
      if (rol === 'A' && esConfirmar(e.code) && dictats < 4 && dictats <= pos) {
        porta.envia({ t: 'dicta', s: seq[dictats] }); dictats += 1; veu.clic(true); pinta();
      }
      if (rol === 'B') { const d = digitDe(e); if (d < 1 || d > 6) return; const sim = tecles[d - 1]; porta.envia({ t: 'tecla', s: sim }); aplicaTecla(sim); }
    };
  },
  bot(b, c) {
    const r = c.novaR(); const seq = barreja(r, [0, 1, 2, 3, 4, 5]).slice(0, 4); let pos = 0;
    if (b.rol === 'A') { // el bot dicta
      const dicta = () => b.espera(900, () => { b.diu(`El següent símbol és: ${SIMBOLS[seq[pos]][1].toUpperCase()}`); b.envia({ t: 'dicta', s: seq[pos] }); });
      dicta();
      b.sobre((m) => { if (m.t !== 'tecla') return; if (m.s === seq[pos]) pos += 1; else { pos = 0; b.diu('Ho repetim des del principi.'); } if (pos < 4) dicta(); });
    } else { // el bot prem el que el jugador dicta
      b.sobre((m) => { if (m.t === 'dicta') b.espera(700, () => { b.envia({ t: 'tecla', s: m.s }); }); });
      b.espera(500, () => b.diu('Dicta’m els símbols amb ESPAI i els vaig picant.'));
    }
  },
});

/* C5. QUIRÒFAN — A veu la radiografia, B té les pinces i no veu on és el fragment. */
defineix('quirofan', {
  coop: true, rols: { A: 'RADIOGRAFIA', B: 'PINCES' },
  titol: 'EXTRACCIÓ DE FRAGMENTS', sota: 'tres fragments d’os: un guia, l’altre opera', durada: 36000, accent: '#ff4d5e',
  pista: { A: `Guia el company amb les <kbd>fletxes</kbd>; <kbd>ESPAI</kbd> vol dir «aquí!».`, B: `Mou les pinces amb les <kbd>fletxes</kbd> i extreu amb <kbd>ESPAI</kbd> quan t’ho diguin.` },
  inspirat: 'Operation (joc de taula) / Keep Talking (Laberint)',
  fn(c) {
    const { s, r, rol, porta } = c; const COLS = 6, FILES = 4, COLN = 'ABCDEF';
    const cel = barreja(r, Array.from({ length: COLS * FILES }, (_, i) => i)).slice(0, 3).map((i) => ({ x: i % COLS, y: Math.floor(i / COLS) }));
    let k = 0, cur = { x: 0, y: 0 };
    s.cos.innerHTML = `<div class="nj-graella" style="--cols:${COLS}">${Array.from({ length: COLS * FILES }, () => '<i></i>').join('')}</div><p class="nj-etq" data-x="t">&nbsp;</p>`;
    const cels = [...s.cos.querySelectorAll('.nj-graella i')], tEl = s.cos.querySelector('[data-x=t]');
    const pinta = () => {
      cels.forEach((e, i) => {
        const x = i % COLS, y = Math.floor(i / COLS);
        e.className = '';
        if (rol === 'A' && k < 3 && cel[k].x === x && cel[k].y === y) e.classList.add('frag');
        if (cur.x === x && cur.y === y) e.classList.add('cur');
      });
    };
    pinta();
    const FL = { ArrowLeft: [-1, 0, '←'], ArrowRight: [1, 0, '→'], ArrowUp: [0, -1, '↑'], ArrowDown: [0, 1, '↓'], KeyA: [-1, 0, '←'], KeyD: [1, 0, '→'], KeyW: [0, -1, '↑'], KeyS: [0, 1, '↓'] };
    const extreu = (x, y) => {
      if (cel[k].x === x && cel[k].y === y) { veu.cop(); k += 1; if (k >= 3) { pinta(); c.fi(); return; } }
      else c.err('AQUÍ NO: ÉS TEIXIT SA');
      pinta();
    };
    porta.sobre((m) => {
      if (m.t === 'mou') { cur = { x: m.x, y: m.y }; pinta(); }
      if (m.t === 'extreu') extreu(m.x, m.y);
      if (m.t === 'guia' && rol === 'B') tEl.textContent = m.d === '!' ? 'AQUÍ!' : m.d;
    });
    s.tecla = (e) => {
      const f = FL[e.code];
      if (rol === 'B') {
        if (f) { cur = { x: Math.max(0, Math.min(COLS - 1, cur.x + f[0])), y: Math.max(0, Math.min(FILES - 1, cur.y + f[1])) }; porta.envia({ t: 'mou', ...cur }); veu.clic(true); pinta(); }
        else if (esConfirmar(e.code)) { porta.envia({ t: 'extreu', ...cur }); extreu(cur.x, cur.y); }
      } else if (f) { porta.envia({ t: 'guia', d: f[2] }); veu.clic(true); }
      else if (esConfirmar(e.code)) porta.envia({ t: 'guia', d: '!' });
    };
  },
  bot(b, c) {
    const r = c.novaR(); const COLS = 6, FILES = 4;
    const cel = barreja(r, Array.from({ length: COLS * FILES }, (_, i) => i)).slice(0, 3).map((i) => ({ x: i % COLS, y: Math.floor(i / COLS) }));
    let k = 0, cur = { x: 0, y: 0 }, tim = null;
    if (b.rol === 'A') { // el bot guia amb paraules
      const pista = () => {
        clearTimeout(tim); tim = b.espera(900, () => {
          if (k >= 3) return; const t = cel[k];
          if (t.x === cur.x && t.y === cur.y) return b.diu('Aquí! Extreu!');
          b.diu(t.x !== cur.x ? (t.x > cur.x ? 'Una mica a la dreta.' : 'Una mica a l’esquerra.') : (t.y > cur.y ? 'Baixa una.' : 'Puja una.'));
        });
      };
      pista();
      b.sobre((m) => {
        if (m.t === 'mou') { cur = { x: m.x, y: m.y }; pista(); }
        if (m.t === 'extreu') { if (cel[k].x === m.x && cel[k].y === m.y) { k += 1; b.diu('Un fora!'); } else b.diu('Ui, aquí no.'); pista(); }
      });
    } else { // el bot mou les pinces segons les indicacions del jugador
      b.sobre((m) => {
        if (m.t !== 'guia') return;
        b.espera(450, () => {
          if (m.d === '!') return b.envia({ t: 'extreu', ...cur });
          const d = { '←': [-1, 0], '→': [1, 0], '↑': [0, -1], '↓': [0, 1] }[m.d]; if (!d) return;
          cur = { x: Math.max(0, Math.min(COLS - 1, cur.x + d[0])), y: Math.max(0, Math.min(FILES - 1, cur.y + d[1])) };
          b.envia({ t: 'mou', ...cur });
        });
      });
      b.espera(500, () => b.diu('Guia’m amb les fletxes i digues ESPAI quan sigui aquí.'));
    }
  },
});

/* C6. CAMILLA — It Takes Two: dos portadors, passos alternats. */
defineix('camilla', {
  coop: true, rols: { A: 'PORTADOR DAVANTER (A)', B: 'PORTADOR DARRERE (L)' },
  titol: 'PORTEU LA CAMILLA', sota: 'deu passos, alternats, fins a l’ambulància', durada: 16000, accent: '#3ddc97',
  pista: { A: `Prem <kbd>A</kbd>: un pas cadascú, mai dos seguits.`, B: `Prem <kbd>L</kbd>: un pas cadascú, mai dos seguits.` },
  inspirat: 'It Takes Two / Heave Ho',
  fn(c) {
    const { s, rol, porta } = c; const N = 10; let n = 0, ultim = null;
    s.cos.innerHTML = `<ul class="nj-passos">${'<li></li>'.repeat(N)}</ul>`;
    const llis = [...s.cos.querySelectorAll('.nj-passos li')];
    const pinta = () => { llis.forEach((l, i) => l.classList.toggle('fet', i < n)); };
    pinta();
    const aplica = (qui) => {
      if (qui === ultim) { c.err('ENSOPEGUEU! UN PAS CADASCÚ'); n = Math.max(0, n - 2); ultim = null; pinta(); return; }
      n += 1; ultim = qui; veu.pas(n % 3); pinta(); if (n >= N) c.fi();
    };
    porta.sobre((m) => { if (m.t === 'pas') aplica(m.rol); });
    s.tecla = (e) => {
      const meu = rol === 'A' ? (e.code === 'KeyA' || e.code === 'ArrowLeft') : (e.code === 'KeyL' || e.code === 'ArrowRight');
      if (meu) { porta.envia({ t: 'pas', rol }); aplica(rol); }
    };
  },
  bot(b, c) {
    let ultim = null;
    const toca = () => b.espera(430 + Math.floor(b.r() * 220), () => { if (ultim !== b.rol) { ultim = b.rol; b.envia({ t: 'pas', rol: b.rol }); } });
    b.sobre((m) => { if (m.t === 'pas') { ultim = m.rol; if (m.rol !== b.rol) toca(); } });
    if (b.rol === 'A') b.espera(800, () => { ultim = 'A'; b.diu('Jo començo. Un pas cadascú!'); b.envia({ t: 'pas', rol: 'A' }); });
  },
});


/* ==========================================================================
   MINIJOCS D'EQUIP PER ROL (21/10/2026) — 2 a 4 jugadors
   --------------------------------------------------------------------------
   Pau: «minijuegos de equipo según cada rol». Cada rol (Direcció, Infermeria,
   Logística, Comunicació) lidera dos minijocs on és el protagonista i necessita
   els altres. Dades de cada un (a CATALEG): `rolLider`, `jugadors:{min,max}`,
   `bonus`. Qui el lidera (opcions.rolEquip === rolLider) juga amb avantatge
   —menys passos o la primera errada perdonada— però tothom pot jugar-lo.

   Seients 'A'..'D' (A és sempre el seient del líder). Els humans que falten els
   cobreixen bots: sense `opcions.coop` tots els altres seients són bots; amb
   `opcions.coop` es pot passar `coop.bots:['C']` (els seients que ha de simular
   aquest client). TOTS els missatges es difonen a tothom i porten `de` (el
   seient que els envia); res no depèn de que el servidor els encamini A↔B.
   Tot el que cal saber de l'altre arriba per un canal DINS el joc (ordres,
   dictats, peticions), de manera que també es pot jugar sense veu.
   ========================================================================== */

const SEG_EX = (c) => c.seients.slice(1);           // seients que executen
const FLX = [['ArrowLeft', 'KeyA', 0, '←'], ['ArrowUp', 'KeyW', 1, '↑'], ['ArrowRight', 'KeyD', 2, '→']];
const flxDe = (e) => { const f = FLX.find((x) => x[0] === e.code || x[1] === e.code); return f ? f[2] : -1; };

/* ------------------------------------------------------------ DIRECCIÓ */

/* D1. EVACUACIÓ — el director veu quines sortides són segures i ordena. */
const plaEvac = (r, n, lider) => Array.from({ length: lider ? 2 : 3 }, (_, i) => ({ e: 'BCD'[i % (n - 1)], mort: Math.floor(r() * 3) }));
defineix('evacuacio', {
  coop: true, jugadors: { min: 2, max: 4 }, rolLider: 'direccio', bonus: { tipus: 'passes', text: 'una evacuació menys' },
  rols: { A: 'DIRECTOR (veu el mapa)', B: 'EXECUTOR', C: 'EXECUTOR', D: 'EXECUTOR' },
  titol: 'EVACUACIÓ', sota: 'el director veu les sortides, els altres ho fan', durada: 20000, accent: '#4db8ff',
  pista: { A: 'Veus quines sortides tenen zombis (☠). Ordena per on surt cada company: <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd>.',
    B: 'No veus el mapa. Fes la sortida que t’ordena el director.', C: 'No veus el mapa. Fes la sortida que t’ordena el director.', D: 'No veus el mapa. Fes la sortida que t’ordena el director.' },
  inspirat: 'Overcooked (cuiner que dirigeix) / Keep Talking',
  fn(c) {
    const { s, r, rol, porta, n } = c; const plan = plaEvac(r, n, c.lider); let ro = 0, ordenat = null;
    const pinta = () => {
      const q = plan[ro].e;
      if (rol === 'A') {
        s.cos.innerHTML = `<p class="nj-etq" data-x="qui">${ordenat === null ? `Ordena a ${q}` : `Esperant ${q}...`}</p>
          <div class="nj-fila">${FLX.map((f, k) => `<span class="nj-int${plan[ro].mort === k ? ' mal' : ''}" data-k="${k}"><b>${f[3]}</b>${plan[ro].mort === k ? '<i>☠</i>' : ''}</span>`).join('')}</div>`;
      } else {
        const meu = rol === q;
        s.cos.innerHTML = `<p class="nj-gran" data-x="ordre">${ordenat !== null && meu ? 'SURT PER ' + FLX[ordenat][3] : meu ? 'ESPERA L’ORDRE' : '...'}</p>
          <p class="nj-etq" data-x="aj">${ordenat !== null && meu ? `prem ${FLX[ordenat][3]}` : ' '}</p>`;
      }
    };
    pinta();
    porta.sobre((m) => {
      if (m.t === 'ordre' && m.ro === ro) { ordenat = m.k; pinta(); }
      if (m.t === 'fet' && m.ro === ro) { ro += 1; ordenat = null; veu.pas(ro % 3); if (ro >= plan.length) return c.fi(); pinta(); }
    });
    s.tecla = (e) => {
      const k = flxDe(e); if (k < 0) return;
      if (rol === 'A') {
        if (ordenat !== null) return;
        if (plan[ro].mort === k) return c.err('☠ ZOMBIS PER AQUÍ');
        ordenat = k; porta.envia({ t: 'ordre', ro, k, a: plan[ro].e }); pinta();
      } else if (rol === plan[ro].e && ordenat !== null) {
        if (k !== ordenat) return c.err('AQUESTA NO ÉS LA SORTIDA');
        porta.envia({ t: 'fet', ro }); ro += 1; ordenat = null; veu.pas(ro % 3); if (ro >= plan.length) return c.fi(); pinta();
      }
    };
  },
  bot(b, c) {
    const plan = plaEvac(c.novaR(), c.n, c.lider); let ro = 0;
    b.sobre((m) => { if (m.t === 'fet' && m.ro === ro) { ro += 1; if (b.rol === 'A' && ro < plan.length) ordena(); } });
    const ordena = () => b.espera(1100, () => {
      const k = [0, 1, 2].filter((x) => x !== plan[ro].mort)[Math.floor(b.r() * 2)];
      b.diu('Sortiu per ' + FLX[k][3]); b.envia({ t: 'ordre', ro, k, a: plan[ro].e });
    });
    if (b.rol === 'A') ordena();
    else b.sobre((m) => { if (m.t === 'ordre' && m.a === b.rol && m.ro === ro) b.espera(700, () => { b.envia({ t: 'fet', ro }); ro += 1; }); });
  },
});

/* D2. COBERTURA — A i C apunten, B recarrega a cegues. */
function simCobertura(seed) {
  const r = rng(seed ^ 0xC0B3); const z = []; let t = 0, seg = 0.8, id = 0;
  return {
    z,
    dispara(l) { const q = z.filter((x) => x.l === l).sort((a, b) => b.p - a.p)[0]; if (!q) return false; z.splice(z.indexOf(q), 1); return true; },
    pas(dt, atac) {
      t += dt; if (t >= seg) { z.push({ id: ++id, l: Math.floor(r() * 3), p: 0 }); seg = t + 2 + r() * 0.8; }
      for (const q of [...z]) { q.p += 0.2 * dt; if (q.p >= 1) { z.splice(z.indexOf(q), 1); atac(q); } }
    },
    mesCalent() { return z.slice().sort((a, b) => b.p - a.p)[0]; },
  };
}
const LLETRES_RL = ['R', 'E', 'C', 'A', 'M'];
const seqRecarrega = (seed) => { const rr = rng(seed ^ 0xB10C); return Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => LLETRES_RL[Math.floor(rr() * LLETRES_RL.length)])); };
defineix('cobertura', {
  coop: true, jugadors: { min: 2, max: 3 }, rolLider: 'direccio', bonus: { tipus: 'errors', text: 'et perdonen la primera errada' },
  rols: { A: 'TIRADOR (cobreix)', B: 'RECARREGA', C: 'SEGON TIRADOR' },
  titol: 'COBREIX-LO', sota: 'un recarrega a cegues, l’altre dispara', durada: 24000, accent: '#ff4d5e',
  pista: { A: 'Cobreix el company: <kbd>←</kbd> <kbd>→</kbd> tria carril, <kbd>ESPAI</kbd> dispara. Que no arribin a baix.', B: n => `Recarrega: escriu les lletres que veus, tres cops. No veus els zombis: ${n >= 3 ? 'et cobreixen' : 'et cobreix'}.`, C: 'Ajuda a cobrir: <kbd>←</kbd> <kbd>→</kbd> tria carril, <kbd>ESPAI</kbd> dispara.' },
  inspirat: 'Left 4 Dead / Overcooked',
  fn(c) {
    const { s, r, rol, porta } = c; const seqs = seqRecarrega(c.seed);
    if (rol === 'B') {
      let cic = 0, k = 0;
      const pinta = () => { s.cos.innerHTML = `<p class="nj-gran nj-codi" data-x="seq">${seqs[cic].map((l, i) => `<span class="${i < k ? 'bo' : ''}">${l}</span>`).join(' ')}</p>`; };
      pinta();
      porta.sobre((m) => { if (m.t === 'ataca') { k = 0; s.diu('ATACAT!', 'malament', 600); veu.no(); pinta(); } if (m.t === 'fi') c.fi(); });
      s.tecla = (e) => {
        const l = lletraDe(e); if (!l) return;
        if (l !== seqs[cic][k]) { k = 0; c.err('LLETRA EQUIVOCADA'); pinta(); return; }
        k += 1; veu.clic(true);
        if (k >= 4) { k = 0; cic += 1; veu.pas(cic % 3); if (cic >= 3) { porta.envia({ t: 'fi' }); return c.fi(); } }
        pinta();
      };
      return;
    }
    // Tiradors (A i C): veuen els carrils. A porta la simulació.
    const sim = rol === 'A' ? simCobertura(c.seed) : null; let zs = [], carril = 1;
    s.cos.innerHTML = `<div class="nj-carrils">${[0, 1, 2].map((l) => `<div class="nj-carril" data-l="${l}"></div>`).join('')}</div>`;
    const cars = [...s.cos.querySelectorAll('.nj-carril')];
    const pinta = () => cars.forEach((el, l) => {
      el.classList.toggle('sel', l === carril);
      el.innerHTML = zs.filter((q) => q[0] === l).map((q) => `<i class="nj-z" data-p="${q[1].toFixed(2)}" style="top:${Math.min(q[1], 0.95) * 100}%">☠</i>`).join('');
    });
    pinta();
    if (sim) {
      let t0 = performance.now(), tic = 0;
      const bucle = () => {
        const ara = performance.now(); sim.pas(Math.min(0.2, (ara - t0) / 1000), () => { porta.envia({ t: 'ataca' }); c.err('ET MENGEN EL COMPANY'); }); t0 = ara;
        zs = sim.z.map((q) => [q.l, q.p]); pinta(); if ((tic++ & 1) === 0) porta.envia({ t: 'z', z: zs });
        c.espera(80, bucle);
      };
      bucle();
      porta.sobre((m) => { if (m.t === 'dispar') sim.dispara(m.l); if (m.t === 'fi') c.fi(); });
    } else porta.sobre((m) => { if (m.t === 'z') { zs = m.z; pinta(); } if (m.t === 'fi') c.fi(); });
    s.tecla = (e) => {
      const k = flxDe(e);
      if (k === 0 || k === 2) { carril = Math.max(0, Math.min(2, carril + k - 1)); pinta(); }
      else if (esConfirmar(e.code)) {
        veu.cop();
        if (sim) { if (sim.dispara(carril)) { zs = sim.z.map((q) => [q.l, q.p]); pinta(); } } else porta.envia({ t: 'dispar', l: carril });
      }
    };
  },
  bot(b, c) {
    const seqs = seqRecarrega(c.seed);
    if (b.rol === 'B') { // el bot recarrega
      let cic = 0, k = 0, pausa = false;
      const tecla = () => b.espera(480, () => {
        if (pausa) { pausa = false; return tecla(); }
        k += 1; if (k >= 4) { k = 0; cic += 1; if (cic >= 3) return b.envia({ t: 'fi' }); } tecla();
      });
      b.sobre((m) => { if (m.t === 'ataca') { k = 0; pausa = true; } });
      b.espera(900, tecla);
    } else if (b.rol === 'A') { // el bot porta la simulació i dispara
      const sim = simCobertura(c.seed); let t0 = performance.now(), tic = 0;
      const bucle = () => { const ara = performance.now(); sim.pas(Math.min(0.2, (ara - t0) / 1000), () => b.envia({ t: 'ataca' })); t0 = ara;
        if ((tic++ & 1) === 0) b.envia({ t: 'z', z: sim.z.map((q) => [q.l, q.p]) }); b.espera(80, bucle); };
      bucle();
      b.sobre((m) => { if (m.t === 'dispar') sim.dispara(m.l); });
      const tira = () => b.espera(1500, () => { const q = sim.mesCalent(); if (q && q.p > 0.35) sim.dispara(q.l); tira(); });
      tira();
    } else { // segon tirador bot
      let zs = []; b.sobre((m) => { if (m.t === 'z') zs = m.z; });
      const tira = () => b.espera(1700, () => { const q = zs.slice().sort((x, y) => y[1] - x[1])[0]; if (q && q[1] > 0.3) b.envia({ t: 'dispar', l: q[0] }); tira(); });
      tira();
    }
  },
});

/* ---------------------------------------------------------- INFERMERIA */

const SINT = [['Hemorràgia', 'Àcid tranexàmic'], ['Dolor intens', 'Morfina'], ['Infecció', 'Antibiòtic'], ['Xoc', 'Adrenalina']];
const LLITS_TR = { roig: 'UCI', groc: 'Planta', verd: 'Espera' }; const ORD_C = ['roig', 'groc', 'verd'];
const plaTriatge = (r, lider) => Array.from({ length: lider ? 2 : 3 }, () => ({ s: Math.floor(r() * 4), c: ORD_C[Math.floor(r() * 3)] }));

/* I1. TRIATGE EN CADENA — A estabilitza, B el medicament, C el llit. */
defineix('triatge-cadena', {
  coop: true, jugadors: { min: 2, max: 3 }, rolLider: 'infermeria', bonus: { tipus: 'passes', text: 'un pacient menys' },
  rols: { A: 'ESTABILITZA', B: 'MEDICAMENT', C: 'CAMILLA I LLIT' },
  titol: 'TRIATGE EN CADENA', sota: 'estabilitzar, medicar i portar al llit', durada: 24000, accent: '#ff4d5e',
  pista: { A: 'Pica <kbd>ESPAI</kbd> perquè no perdi el pols. Quan vegis el pacient, dicta’l amb <kbd>D</kbd>.',
    B: n => n >= 3 ? 'Quan l’A dicti el pacient, tria el medicament <kbd>1</kbd>–<kbd>4</kbd>.' : 'Quan l’A dicti el pacient: medicament <kbd>1</kbd>–<kbd>4</kbd> i després llit <kbd>1</kbd>–<kbd>3</kbd>.',
    C: 'Quan l’A dicti el pacient, tria el llit <kbd>1</kbd>–<kbd>3</kbd> segons el color.' },
  inspirat: 'Overcooked (cadena) / triatge START',
  fn(c) {
    const { s, r, rol, porta, n } = c; const pats = plaTriatge(r, c.lider); const bedB = n < 3;
    let ro = 0, dictat = false, estable = true, med = false, llit = false, fase = 'med', est = 0.7;
    const pat = () => pats[ro];
    const pinta = () => {
      if (rol === 'A') s.cos.innerHTML = `<p class="nj-recepta">PACIENT: <b data-x="pac">${SINT[pat().s][0]}</b> ${pastilla(pat().c)}</p><div class="nj-mesura nj-gran-m"><i data-x="est" style="transform:scaleX(${est})"></i></div>`;
      else {
        const taulaB = `<ul class="nj-prestatge">${SINT.map((x, i) => `<li>${kb(i + 1)}<span>${x[0]} → ${x[1]}</span></li>`).join('')}</ul>`;
        const taulaC = `<ul class="nj-prestatge">${ORD_C.map((k, i) => `<li>${kb(i + 1)}<span>${COLORS[k].nom} → ${LLITS_TR[k]}</span></li>`).join('')}</ul>`;
        const quin = rol === 'B' ? (bedB && fase === 'llit' ? taulaC : taulaB) : taulaC;
        s.cos.innerHTML = `<p class="nj-etq" data-x="dic">${dictat ? (rol === 'C' || (rol === 'B' && fase === 'llit') ? 'Pacient: ' + COLORS[pat().c].nom : 'Pacient: ' + SINT[pat().s][0]) : 'Espera que l’A dicti el pacient'}</p>${quin}<p class="nj-etq" data-x="est">${estable ? ' ' : 'PACIENT INESTABLE: espera l’A'}</p>`;
      }
    };
    pinta();
    const seg = () => { if (med && llit) { ro += 1; med = llit = dictat = false; fase = 'med'; veu.pas(ro % 3); if (ro >= pats.length) return c.fi(); } pinta(); };
    porta.sobre((m) => {
      if (m.t === 'dicta' && m.ro === ro) { dictat = true; pinta(); }
      if (m.t === 'est') { estable = !!m.v; pinta(); }
      if (m.t === 'med' && m.ro === ro) { med = true; seg(); }
      if (m.t === 'llit' && m.ro === ro) { llit = true; seg(); }
    });
    if (rol === 'A') {
      let t0 = performance.now();
      const bucle = () => {
        const ara = performance.now(); est = Math.max(0, est - 0.2 * (ara - t0) / 1000); t0 = ara;
        const era = estable; if (estable && est < 0.25) estable = false; else if (!estable && est >= 0.5) estable = true;
        if (era !== estable) porta.envia({ t: 'est', v: estable });
        const el = s.cos.querySelector('[data-x=est]'); if (el) { el.style.transform = `scaleX(${est})`; el.parentElement.classList.toggle('mal', !estable); }
        c.espera(100, bucle);
      };
      bucle();
    }
    s.tecla = (e) => {
      if (rol === 'A') {
        if (esConfirmar(e.code)) { est = Math.min(1, est + 0.14); veu.clic(); }
        if (e.code === 'KeyD' && !dictat) { dictat = true; porta.envia({ t: 'dicta', ro, s: pat().s, c: pat().c }); veu.clic(true); }
        return;
      }
      const d = digitDe(e); if (!d) return;
      if (!dictat) return s.diu('ESPERA EL PACIENT', '', 500);
      if (!estable) return s.diu('INESTABLE', 'malament', 500);
      if (rol === 'B' && fase === 'med' && !med) {
        if (d !== pat().s + 1) return c.err('AQUEST MEDICAMENT NO');
        med = true; porta.envia({ t: 'med', ro }); veu.pas(0); if (bedB) { fase = 'llit'; pinta(); } else seg();
      } else if ((rol === 'C' || (rol === 'B' && bedB && fase === 'llit')) && !llit) {
        if (d !== ORD_C.indexOf(pat().c) + 1) return c.err('AQUEST LLIT NO');
        llit = true; porta.envia({ t: 'llit', ro }); veu.pas(1); seg();
      }
    };
  },
  bot(b, c) {
    const pats = plaTriatge(c.novaR(), c.lider); let ro = 0, med = false, llit = false, estable = true;
    const avansa = () => { if (med && llit) { ro += 1; med = llit = false; if (ro < pats.length) nou(); } };
    const nou = () => { if (b.rol === 'A') b.espera(1000, () => {
      b.diu('Pacient: ' + SINT[pats[ro].s][0] + ', ' + COLORS[pats[ro].c].nom); b.envia({ t: 'dicta', ro, s: pats[ro].s, c: pats[ro].c });
      if (ro === 1) b.espera(1100, () => { b.diu('Perdo el pols! Espereu...'); b.envia({ t: 'est', v: false }); b.espera(1600, () => b.envia({ t: 'est', v: true })); });
    }); };
    b.sobre((m) => {
      if (m.t === 'est') estable = !!m.v;
      if (m.t === 'med' && m.ro === ro) med = true;
      if (m.t === 'llit' && m.ro === ro) llit = true;
      avansa();
      if (m.t === 'dicta' && m.ro === ro) {
        if (b.rol === 'B') b.espera(1600, function f() { if (!estable) return b.espera(500, f); b.envia({ t: 'med', ro }); med = true; avansa(); });
        if (b.rol === 'C') b.espera(2200, function f() { if (!estable) return b.espera(500, f); b.envia({ t: 'llit', ro }); llit = true; avansa(); });
      }
    });
    nou();
  },
});

const INS = ['Bisturí', 'Pinça', 'Sutura', 'Cotó', 'Separador', 'Tisores'];
const plaCirurgia = (r, lider) => ({ passos: barreja(r, [0, 1, 2, 3, 4, 5]).slice(0, lider ? 3 : 4), safata: barreja(r, [0, 1, 2, 3, 4, 5]) });

/* I2. CIRURGIA D'URGÈNCIA — cirurgià demana, instrumentista passa, anestesista vigila. */
defineix('cirurgia', {
  coop: true, jugadors: { min: 2, max: 3 }, rolLider: 'infermeria', bonus: { tipus: 'passes', text: 'un pas menys' },
  rols: { A: 'CIRURGIÀ', B: 'INSTRUMENTISTA', C: 'ANESTESISTA' },
  titol: 'CIRURGIA D’URGÈNCIA', sota: 'cirurgià, instrumentista i anestesista', durada: 28000, accent: '#ff4d5e',
  pista: { A: 'Demana l’instrument de cada pas amb <kbd>ESPAI</kbd>. Si l’anestèsia és baixa, espera.',
    B: n => n >= 3 ? 'Passa l’instrument demanat: <kbd>1</kbd>–<kbd>6</kbd>.' : 'Passa l’instrument demanat: <kbd>1</kbd>–<kbd>6</kbd>. L’anestèsia va sola.',
    C: 'Mantén l’anestèsia dins la zona verda amb <kbd>↑</kbd> <kbd>↓</kbd>.' },
  inspirat: 'Operation / Overcooked',
  fn(c) {
    const { s, r, rol, porta, n } = c; const pla = plaCirurgia(r, c.lider); let pas = 0, demanat = false, anOk = true, v = 0.5;
    const pinta = () => {
      if (rol === 'A') s.cos.innerHTML = `<ol class="nj-manual">${pla.passos.map((x, i) => `<li class="${i < pas ? 'fet' : i === pas ? 'ara' : ''}">${INS[x]}</li>`).join('')}</ol><p class="nj-etq" data-x="an">${anOk ? ' ' : 'ANESTÈSIA BAIXA'}</p>`;
      else if (rol === 'B') s.cos.innerHTML = `<p class="nj-etq" data-x="dem">${demanat ? 'Demana: ' + INS[pla.passos[pas]] : 'Espera la comanda'}</p><ul class="nj-prestatge">${pla.safata.map((x, i) => `<li>${kb(i + 1)}<span>${INS[x]}</span></li>`).join('')}</ul><p class="nj-etq" data-x="an">${anOk ? ' ' : 'ANESTÈSIA BAIXA'}</p>`;
      else s.cos.innerHTML = `<div class="nj-zona"><i class="nj-zona-b"></i><i class="nj-marca" data-x="v" style="left:${v * 100}%"></i></div>`;
    };
    pinta();
    porta.sobre((m) => {
      if (m.t === 'demana' && m.i === pas) { demanat = true; pinta(); }
      if (m.t === 'dona' && m.i === pas) { pas += 1; demanat = false; veu.pas(pas % 3); if (pas >= pla.passos.length) return c.fi(); pinta(); }
      if (m.t === 'an') { anOk = !!m.ok; pinta(); }
    });
    if (rol === 'C') {
      let t0 = performance.now(), dr = 0.09, canvi = 0, ok = true;
      const bucle = () => {
        const ara = performance.now(), dt = (ara - t0) / 1000; t0 = ara; canvi -= dt;
        if (canvi <= 0) { dr = (Math.random() < 0.5 ? -1 : 1) * (0.07 + Math.random() * 0.06); canvi = 2 + Math.random() * 1.5; }
        v = Math.max(0, Math.min(1, v + dr * dt));
        const bo = v >= 0.3 && v <= 0.7; if (bo !== ok) { ok = bo; porta.envia({ t: 'an', ok }); }
        s.capa.dataset.v = v.toFixed(2); const el = s.cos.querySelector('[data-x=v]'); if (el) { el.style.left = `${v * 100}%`; el.classList.toggle('mal', !ok); }
        c.espera(80, bucle);
      };
      bucle();
      s.tecla = (e) => { const f = e.code === 'ArrowUp' || e.code === 'KeyW' ? 1 : e.code === 'ArrowDown' || e.code === 'KeyS' ? -1 : 0; if (f) { v = Math.max(0, Math.min(1, v + f * 0.1)); veu.clic(true); } };
      return;
    }
    s.tecla = (e) => {
      if (rol === 'A' && esConfirmar(e.code)) {
        if (!anOk) return s.diu('ANESTÈSIA BAIXA', 'malament', 500);
        if (demanat) return; demanat = true; porta.envia({ t: 'demana', i: pas }); veu.clic(true); pinta();
      }
      if (rol === 'B') {
        const d = digitDe(e); if (d < 1 || d > 6) return;
        if (!demanat) return s.diu('ENCARA NO T’HO HAN DEMANAT', '', 600);
        if (!anOk) return s.diu('ANESTÈSIA BAIXA', 'malament', 500);
        if (pla.safata[d - 1] !== pla.passos[pas]) return c.err('AQUEST NO ÉS L’INSTRUMENT');
        porta.envia({ t: 'dona', i: pas }); pas += 1; demanat = false; veu.cop(); if (pas >= pla.passos.length) return c.fi(); pinta();
      }
    };
  },
  bot(b, c) {
    const pla = plaCirurgia(c.novaR(), c.lider); let pas = 0, demanat = false, anOk = true;
    const demana = () => b.espera(900, function f() { if (!anOk) return b.espera(400, f); if (pas < pla.passos.length && !demanat) { demanat = true; b.diu('Bisturí... no: ' + INS[pla.passos[pas]]); b.envia({ t: 'demana', i: pas }); } });
    const dona = () => b.espera(1000, function f() { if (!anOk) return b.espera(400, f); b.envia({ t: 'dona', i: pas }); pas += 1; demanat = false; });
    b.sobre((m) => {
      if (m.t === 'an') anOk = !!m.ok;
      if (m.t === 'demana' && m.i === pas) { demanat = true; if (b.rol === 'B') dona(); }
      if (m.t === 'dona' && m.i === pas) { pas += 1; demanat = false; if (b.rol === 'A' && pas < pla.passos.length) demana(); }
    });
    if (b.rol === 'A') demana();
    if (b.rol === 'C') b.espera(3500, () => { b.diu('L’anestèsia baixa, ho corregeixo.'); b.envia({ t: 'an', ok: false }); b.espera(1500, () => b.envia({ t: 'an', ok: true })); });
  },
});

/* ------------------------------------------------------------ LOGÍSTICA */

const ITEMS_R = ['Farmaciola', 'Corda', 'Bateria', 'Gasa', 'Oli', 'Fusible'];
function plaReparteix(r, n, lider) {
  const T = lider ? 3 : 4, ex = 'BCD'.slice(0, n - 1).split('');
  const items = barreja(r, [0, 1, 2, 3, 4, 5]).slice(0, T);
  const necessitats = items.map((it, i) => ({ e: ex[i % ex.length], item: it }));
  const stock = barreja(r, items.flatMap((it) => [{ item: it, exp: false, usat: false }, { item: it, exp: true, usat: false }]));
  return { T, necessitats, stock };
}
/* L1. REPARTIMENT DE MATERIAL — el logístic té el magatzem, els altres necessiten coses. */
defineix('reparteix', {
  coop: true, jugadors: { min: 2, max: 4 }, rolLider: 'logistica', bonus: { tipus: 'passes', text: 'una comanda menys' },
  rols: { A: 'MAGATZEM (veu l’estoc)', B: 'PLANTA', C: 'PLANTA', D: 'PLANTA' },
  titol: 'REPARTIMENT DE MATERIAL', sota: 'el magatzem té l’estoc, la planta les necessitats', durada: 28000, accent: '#ffd23f',
  pista: { A: 'Dona a cada company el que demana, <b>sense lots caducats</b>: tecla <kbd>1</kbd>–<kbd>8</kbd> de la prestatgeria.',
    B: 'Prem <kbd>ESPAI</kbd> per demanar el que necessites al magatzem.', C: 'Prem <kbd>ESPAI</kbd> per demanar el que necessites al magatzem.', D: 'Prem <kbd>ESPAI</kbd> per demanar el que necessites al magatzem.' },
  inspirat: 'Overcooked / Project Zomboid (inventari)',
  fn(c) {
    const { s, r, rol, porta, n } = c; const pla = plaReparteix(r, n, c.lider); let servits = 0, cua = [], demanat = false;
    const meves = pla.necessitats.filter((x) => x.e === rol); let mi = 0;
    const pinta = () => {
      if (rol === 'A') {
        const q = cua[0];
        s.cos.innerHTML = `<p class="nj-recepta" data-x="req">${q ? `${q.e} DEMANA: <b>${ITEMS_R[q.item]}</b>` : 'Esperant comandes...'}</p>
          <ul class="nj-prestatge">${pla.stock.map((x, i) => `<li class="${x.usat ? 'usat' : ''}" data-i="${i}">${kb(i + 1)}<span>${ITEMS_R[x.item]} · ${x.exp ? 'caducat' : 'lot ok'}</span></li>`).join('')}</ul>`;
      } else s.cos.innerHTML = `<p class="nj-recepta" data-x="nec">${mi < meves.length ? `NECESSITES: <b>${ITEMS_R[meves[mi].item]}</b>` : 'TOT REBUT'}</p><p class="nj-etq" data-x="est">${demanat ? 'demanat, espera...' : mi < meves.length ? 'prem ESPAI per demanar-ho' : ' '}</p>`;
    };
    pinta();
    porta.sobre((m) => {
      if (m.t === 'demana' && rol === 'A') { cua.push({ e: m.de, item: m.item }); pinta(); }
      if (m.t === 'entrega') { servits += 1; veu.pas(servits % 3); if (m.e === rol) { mi += 1; demanat = false; } if (servits >= pla.T) return c.fi(); pinta(); }
    });
    s.tecla = (e) => {
      if (rol === 'A') {
        const d = digitDe(e); if (d < 1 || d > pla.stock.length) return;
        const q = cua[0]; if (!q) return s.diu('NINGÚ HO HA DEMANAT', '', 500);
        const x = pla.stock[d - 1];
        if (x.usat || x.item !== q.item || x.exp) return c.err(x.exp ? 'AQUEST LOT ESTÀ CADUCAT' : 'AIXÒ NO ÉS EL QUE DEMANA');
        x.usat = true; cua.shift(); servits += 1; porta.envia({ t: 'entrega', e: q.e }); veu.cop(); if (servits >= pla.T) return c.fi(); pinta();
      } else if (esConfirmar(e.code) && !demanat && mi < meves.length) {
        demanat = true; porta.envia({ t: 'demana', item: meves[mi].item }); veu.clic(true); pinta();
      }
    };
  },
  bot(b, c) {
    const pla = plaReparteix(c.novaR(), c.n, c.lider); const meves = pla.necessitats.filter((x) => x.e === b.rol); let mi = 0, cua = [], ocupat = false;
    const demana = (ms) => b.espera(ms, () => { if (mi < meves.length) b.envia({ t: 'demana', item: meves[mi].item }); });
    const serveix = () => { if (ocupat || !cua.length) return; ocupat = true; b.espera(1200, () => {
      const q = cua.shift(); const x = pla.stock.find((y) => !y.usat && !y.exp && y.item === q.item); if (x) x.usat = true;
      b.diu('Aquí tens: ' + ITEMS_R[q.item]); b.envia({ t: 'entrega', e: q.e }); ocupat = false; serveix(); }); };
    if (b.rol === 'A') b.sobre((m) => { if (m.t === 'demana') { cua.push({ e: m.de, item: m.item }); serveix(); } });
    else { b.sobre((m) => { if (m.t === 'entrega' && m.e === b.rol) { mi += 1; demana(1000); } }); demana(700 + 450 * 'BCD'.indexOf(b.rol)); }
  },
});

const PEC = ['Bugia', 'Filtre', 'Corretja', 'Fusible', 'Bobina'];
function plaGenerador(r, n, lider) {
  const ordre = barreja(r, [0, 1, 2, 3, 4]).slice(0, lider ? 4 : 5), ex = 'BCD'.slice(0, n - 1).split('');
  const amo = (p) => ex[p % ex.length];
  const llistes = Object.fromEntries(ex.map((e) => [e, barreja(r, [0, 1, 2, 3, 4].filter((p) => amo(p) === e))]));
  return { ordre, amo, llistes };
}
/* L2. REPARA EL GENERADOR — les peces les tenen els altres. */
defineix('repara-generador', {
  coop: true, jugadors: { min: 2, max: 4 }, rolLider: 'logistica', bonus: { tipus: 'passes', text: 'una peça menys' },
  rols: { A: 'MECÀNIC (veu el plànol)', B: 'PECES', C: 'PECES', D: 'PECES' },
  titol: 'REPARA EL GENERADOR', sota: 'el mecànic demana, els altres tenen les peces', durada: 28000, accent: '#ffd23f',
  pista: { A: 'Demana la peça de cada pas amb <kbd>ESPAI</kbd>, en l’ordre del plànol.',
    B: 'Quan el mecànic demani una peça que tens, prem el seu número. No la tens? Que la passi un altre.', C: 'Quan el mecànic demani una peça que tens, prem el seu número. No la tens? Que la passi un altre.', D: 'Quan el mecànic demani una peça que tens, prem el seu número. No la tens? Que la passi un altre.' },
  inspirat: 'Lethal Company / Overcooked',
  fn(c) {
    const { s, r, rol, porta, n } = c; const pla = plaGenerador(r, n, c.lider); let pas = 0, demanat = false;
    const pinta = () => {
      if (rol === 'A') s.cos.innerHTML = `<ol class="nj-manual">${pla.ordre.map((p, i) => `<li class="${i < pas ? 'fet' : i === pas ? 'ara' : ''}">${PEC[p]}</li>`).join('')}</ol>`;
      else s.cos.innerHTML = `<p class="nj-etq" data-x="dem">${demanat ? 'A demana: ' + PEC[pla.ordre[pas]] : 'Espera la comanda'}</p><ul class="nj-prestatge">${pla.llistes[rol].map((p, i) => `<li>${kb(i + 1)}<span>${PEC[p]}</span></li>`).join('')}</ul>`;
    };
    pinta();
    porta.sobre((m) => {
      if (m.t === 'demana' && m.i === pas) { demanat = true; pinta(); }
      if (m.t === 'passa' && m.i === pas) { pas += 1; demanat = false; veu.pas(pas % 3); if (pas >= pla.ordre.length) return c.fi(); pinta(); }
    });
    s.tecla = (e) => {
      if (rol === 'A') { if (esConfirmar(e.code) && !demanat) { demanat = true; porta.envia({ t: 'demana', i: pas, p: pla.ordre[pas] }); veu.clic(true); pinta(); } return; }
      const d = digitDe(e); if (d < 1 || d > pla.llistes[rol].length) return;
      if (!demanat) return s.diu('ENCARA NO ÉS EL TEU TORN', '', 500);
      if (pla.llistes[rol][d - 1] !== pla.ordre[pas]) return c.err('AQUESTA PEÇA NO ÉS LA DEMANADA');
      porta.envia({ t: 'passa', i: pas }); pas += 1; demanat = false; veu.cop(); if (pas >= pla.ordre.length) return c.fi(); pinta();
    };
  },
  bot(b, c) {
    const pla = plaGenerador(c.novaR(), c.n, c.lider); let pas = 0;
    const demana = () => b.espera(950, () => { b.diu('Necessito: ' + PEC[pla.ordre[pas]]); b.envia({ t: 'demana', i: pas, p: pla.ordre[pas] }); });
    b.sobre((m) => {
      if (m.t === 'passa' && m.i === pas) { pas += 1; if (b.rol === 'A' && pas < pla.ordre.length) demana(); }
      if (m.t === 'demana' && b.rol !== 'A' && pla.amo(m.p) === b.rol) b.espera(900, () => { b.envia({ t: 'passa', i: m.i }); pas += 1; });
    });
    if (b.rol === 'A') demana();
  },
});

/* -------------------------------------------------------- COMUNICACIÓ */

const MORSE = ['·−', '−···', '−·−·', '−··', '·', '··−·'], SENYALS = ['▲', '●', '■', '♥', '★', '✚'];
function plaRadio(r, lider) {
  const lletres = barreja(r, [0, 1, 2, 3, 4, 5]).slice(0, lider ? 2 : 3);
  const sym = barreja(r, [0, 1, 2, 3, 4, 5]); // sym[lletra] = símbol
  const porta_ = barreja(r, [1, 2, 3, 4, 5, 6]); // porta_[símbol] = porta
  const filesB = barreja(r, [0, 1, 2, 3, 4, 5]);  // ordre de les files de B (lletres)
  return { lletres, sym, porta_, filesB };
}
const puntsMorse = (p) => [...p].join(' ');
/* C1. RADIO I SINCRONITZACIÓ — escoltar, traduir a senyals, obrir la porta. */
defineix('radio-codi', {
  coop: true, jugadors: { min: 2, max: 3 }, rolLider: 'comunicacio', bonus: { tipus: 'errors', text: 'et perdonen la primera errada' },
  rols: { A: 'ESCOLTA LA RÀDIO', B: 'TRADUEIX', C: 'OBRE LA PORTA' },
  titol: 'RADIO I SENYALS', sota: 'escoltar, traduir i obrir la porta correcta', durada: 28000, accent: '#4db8ff',
  pista: { A: 'Reps un missatge en morse. Transmet-lo amb <kbd>ESPAI</kbd>.',
    B: n => n >= 3 ? 'Busca el morse rebut a la taula i prem el seu número: envies el senyal.' : 'Busca el morse a la taula (número); després tria la porta del senyal.',
    C: 'Segons el senyal que arriba, obre la porta correcta (<kbd>1</kbd>–<kbd>6</kbd>).' },
  inspirat: 'Keep Talking (Morse) / Among Us',
  fn(c) {
    const { s, r, rol, porta, n } = c; const pla = plaRadio(r, c.lider); let ro = 0, tx = false, senyal = null, fase = 'sen';
    const L = () => pla.lletres[ro];
    const pinta = () => {
      if (rol === 'A') s.cos.innerHTML = `<p class="nj-gran nj-codi" data-x="m">${puntsMorse(MORSE[L()])}</p><p class="nj-etq">${tx ? 'transmès' : ' '}</p>`;
      else {
        const rowsB = `<ul class="nj-prestatge nj-dos">${pla.filesB.map((l, i) => `<li data-i="${i}">${kb(i + 1)}<span>${puntsMorse(MORSE[l])} → ${SENYALS[pla.sym[l]]}</span></li>`).join('')}</ul>`;
        const rowsC = `<ul class="nj-prestatge nj-dos">${SENYALS.map((g, i) => `<li>${kb(pla.porta_[i])}<span>${g} → porta ${pla.porta_[i]}</span></li>`).join('')}</ul>`;
        const queB = rol === 'B' && !(n < 3 && fase === 'porta');
        const info = rol === 'B' && queB ? (tx ? `Morse rebut: ${puntsMorse(MORSE[L()])}` : 'Espera el missatge') : (senyal !== null ? `Senyal: ${SENYALS[senyal]}` : 'Espera el senyal');
        s.cos.innerHTML = `<p class="nj-etq" data-x="info">${info}</p>${queB ? rowsB : rowsC}`;
      }
    };
    pinta();
    const avança = () => { ro += 1; tx = false; senyal = null; fase = 'sen'; veu.pas(ro % 3); if (ro >= pla.lletres.length) return c.fi(); pinta(); };
    porta.sobre((m) => {
      if (m.t === 'tx' && m.ro === ro) { tx = true; pinta(); }
      if (m.t === 'senyal' && m.ro === ro) { senyal = m.sym; pinta(); }
      if (m.t === 'porta' && m.ro === ro) avança();
    });
    s.tecla = (e) => {
      if (rol === 'A') { if (esConfirmar(e.code) && !tx) { tx = true; porta.envia({ t: 'tx', ro }); veu.clic(true); pinta(); } return; }
      const d = digitDe(e); if (!d) return;
      if (rol === 'B' && !(n < 3 && fase === 'porta')) {
        if (!tx) return s.diu('ENCARA NO HI HA MISSATGE', '', 500);
        if (d < 1 || d > 6) return;
        if (pla.filesB[d - 1] !== L()) return c.err('AQUEST MORSE NO ÉS');
        senyal = pla.sym[L()]; porta.envia({ t: 'senyal', ro, sym: senyal }); veu.pas(0); if (n < 3) fase = 'porta'; pinta();
      } else if (rol === 'C' || (rol === 'B' && n < 3 && fase === 'porta')) {
        if (senyal === null) return s.diu('ENCARA NO HI HA SENYAL', '', 500);
        if (d !== pla.porta_[senyal]) return c.err('AQUESTA PORTA NO');
        porta.envia({ t: 'porta', ro }); avança();
      }
    };
  },
  bot(b, c) {
    const pla = plaRadio(c.novaR(), c.lider); let ro = 0;
    const tx = () => b.espera(1000, () => { b.diu('Rebo: ' + puntsMorse(MORSE[pla.lletres[ro]])); b.envia({ t: 'tx', ro }); });
    b.sobre((m) => {
      if (m.t === 'porta' && m.ro === ro) { ro += 1; if (b.rol === 'A' && ro < pla.lletres.length) tx(); }
      if (m.t === 'tx' && m.ro === ro && b.rol === 'B') b.espera(1100, () => b.envia({ t: 'senyal', ro, sym: pla.sym[pla.lletres[ro]] }));
      if (m.t === 'senyal' && m.ro === ro && b.rol === 'C') b.espera(1000, () => { b.envia({ t: 'porta', ro }); ro += 1; });
    });
    if (b.rol === 'A') tx();
  },
});

const plaMega = (r, lider) => Array.from({ length: lider ? 1 : 2 }, () => ({ to: 1 + Math.floor(r() * 5), vol: 1 + Math.floor(r() * 5), atrau: r() < 0.5, sala: ['nord', 'sud', 'est', 'oest'][Math.floor(r() * 4)] }));
/* C2. MEGAFONIA — atrau o allunya els zombis amb el to i el volum exactes. */
defineix('megafonia', {
  coop: true, jugadors: { min: 2, max: 3 }, rolLider: 'comunicacio', bonus: { tipus: 'passes', text: 'una emissió menys' },
  rols: { A: 'CAP DE COMUNICACIÓ', B: 'TO', C: 'VOLUM' },
  titol: 'MEGAFONIA', sota: 'el to i el volum exactes per atreure o allunyar', durada: 24000, accent: '#4db8ff',
  pista: { A: 'Dicta l’ordre amb <kbd>ESPAI</kbd>. Quan el to i el volum coincideixen, emet amb <kbd>ESPAI</kbd>.',
    B: n => n >= 3 ? 'Posa el to que dicta el cap: <kbd>←</kbd> <kbd>→</kbd>.' : 'To <kbd>←</kbd> <kbd>→</kbd> i volum <kbd>↑</kbd> <kbd>↓</kbd> segons el cap.',
    C: 'Posa el volum que dicta el cap: <kbd>↑</kbd> <kbd>↓</kbd>.' },
  inspirat: 'Lethal Company / Dead Rising',
  fn(c) {
    const { s, r, rol, porta, n } = c; const pla = plaMega(r, c.lider); let ro = 0, dictat = false, to = 3, vol = 3;
    const T = () => pla[ro];
    const pinta = () => {
      const o = T();
      if (rol === 'A') s.cos.innerHTML = `<p class="nj-recepta" data-x="ord"><b>${o.atrau ? 'ATRAU' : 'ALLUNYA'}</b> ELS ZOMBIS (${o.sala}): TO <b>${o.to}</b> · VOLUM <b>${o.vol}</b></p><p class="nj-etq" data-x="ara">ara: to ${to} · volum ${vol}</p>`;
      else s.cos.innerHTML = `<p class="nj-etq" data-x="dic">${dictat ? `El cap dicta: to ${o.to}, volum ${o.vol}` : 'Espera l’ordre'}</p>${rol === 'C' ? '' : `<p class="nj-gran" data-x="to">TO ${to}</p>`}${rol === 'C' || n < 3 ? `<p class="nj-gran" data-x="vol">VOLUM ${vol}</p>` : ''}`;
    };
    pinta();
    porta.sobre((m) => {
      if (m.t === 'ordre' && m.ro === ro) { dictat = true; pinta(); }
      if (m.t === 'to') { to = m.v; pinta(); }
      if (m.t === 'vol') { vol = m.v; pinta(); }
      if (m.t === 'emet' && m.ro === ro) { ro += 1; dictat = false; veu.pas(ro % 3); if (ro >= pla.length) return c.fi(); pinta(); }
    });
    s.tecla = (e) => {
      if (rol === 'A') {
        if (!esConfirmar(e.code)) return;
        if (!dictat) { dictat = true; porta.envia({ t: 'ordre', ro, to: T().to, vol: T().vol }); veu.clic(true); return; }
        if (to !== T().to || vol !== T().vol) return c.err('AQUEST NO ÉS EL TO I EL VOLUM');
        porta.envia({ t: 'emet', ro }); ro += 1; dictat = false; veu.cop(); if (ro >= pla.length) return c.fi(); pinta(); return;
      }
      const f = flxDe(e), up = e.code === 'ArrowUp' || e.code === 'KeyW', dw = e.code === 'ArrowDown' || e.code === 'KeyS';
      if ((rol === 'B') && (f === 0 || f === 2)) { to = Math.max(1, Math.min(5, to + f - 1)); porta.envia({ t: 'to', v: to }); veu.clic(true); pinta(); }
      if ((rol === 'C' || (rol === 'B' && n < 3)) && (up || dw)) { vol = Math.max(1, Math.min(5, vol + (up ? 1 : -1))); porta.envia({ t: 'vol', v: vol }); veu.clic(true); pinta(); }
    };
  },
  bot(b, c) {
    const pla = plaMega(c.novaR(), c.lider); let ro = 0, to = 3, vol = 3, enviat = false;
    const mou = (nom, get, set) => { const f = () => b.espera(600, () => { const o = pla[ro][nom]; if (get() === o) return; set(get() + Math.sign(o - get())); b.envia({ t: nom, v: get() }); f(); }); f(); };
    const prova = () => b.espera(800, () => { if (to === pla[ro].to && vol === pla[ro].vol && !enviat) { enviat = true; b.diu('Emetem!'); b.envia({ t: 'emet', ro }); ro += 1; enviat = false; if (ro < pla.length) b.espera(1000, dicta); } });
    b.sobre((m) => {
      if (m.t === 'to') { to = m.v; if (b.rol === 'A') prova(); }
      if (m.t === 'vol') { vol = m.v; if (b.rol === 'A') prova(); }
      if (m.t === 'emet' && m.ro === ro) { ro += 1; enviat = false; if (b.rol === 'A' && ro < pla.length) b.espera(1000, dicta); }
      if (m.t === 'ordre' && m.ro === ro) { if (b.rol === 'B') mou('to', () => to, (v) => { to = v; }); if (b.rol === 'C' || (b.rol === 'B' && c.n < 3)) mou('vol', () => vol, (v) => { vol = v; }); }
    });
    const dicta = () => { b.diu(`To ${pla[ro].to}, volum ${pla[ro].vol}`); b.envia({ t: 'ordre', ro, to: pla[ro].to, vol: pla[ro].vol }); prova(); };
    if (b.rol === 'A') b.espera(1200, dicta);
  },
});

/** Catàleg públic: tot el que cal per llistar, filtrar i mostrar minijocs nous. */
export const CATALEG = Object.values(NOUS).map((m) => ({
  id: m.id, titol: m.titol, sota: m.sota, cooperatiu: !!m.coop, rols: m.rols || null,
  duradaMs: m.durada, inspirat: m.inspirat || '',
  rolLider: m.rolLider || null, jugadors: m.jugadors || (m.coop ? { min: 2, max: 2 } : { min: 1, max: 1 }), bonus: m.bonus || null,
}));
export const intern2 = { NOUS, rng, barreja, reglaBomba, MANUAL_BOMBA };
