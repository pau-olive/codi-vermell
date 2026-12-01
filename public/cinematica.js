/**
 * La cinemàtica d'obertura.
 * ========================
 *
 * Abans de triar càrrec, el jugador veu una pel·lícula curta: la càmera
 * recorre l'hospital de debò —el mateix que jugarà d'aquí a un minut—, amb
 * la gent als seus llocs, veu en off i subtítols.
 *
 * Per què al motor del joc i no un vídeo gravat:
 *   · Pesa zero. Un MP4 d'un minut i mig a 1080p són desenes de megues que
 *     s'han de baixar abans de jugar; això ja està tot descarregat.
 *   · S'adapta a qualsevol pantalla i a qualsevol relació d'aspecte.
 *   · Si demà es canvia una sala, la cinemàtica ja ensenya la sala nova.
 *
 * Cada pla té un punt de sortida i un d'arribada, i la càmera hi viatja amb
 * una corba suau. Es mira sempre un punt concret de l'escena, de manera que
 * el moviment acompanya el que s'explica i no és un passeig a l'atzar.
 *
 * Per què dura noranta segons i no tres minuts: el joc es pot explicar en
 * quatre frases (quatre de guàrdia, un traïdor, una fitxa de color als peus
 * del llit, tres segons per canviar-la). Tot el que s'hi afegeixi per sobre
 * no explica millor el joc, només retarda la partida; i qui es queda
 * esperant la pel·lícula acaba prement ESPAI sense haver entès res.
 *
 * Es pot saltar amb ESPAI o amb ESC: ningú ha de veure-la dues vegades.
 */

import * as THREE from './vendor/three.module.min.js';
import { Motor3D } from './motor3d.js';
import * as mon from './mon.js';
import { INCIDENTS } from './incidents.js';
import { sfx } from './sfx.js'; // efectes (ambient de la cinemàtica)
import { BandaSonora } from './banda-sonora.js';
import { NarracioCine, trossos, duradaEstimada } from './narracio-cine.js'; // veu en off del text de pantalla

/**
 * El guió. `diu` és el subtítol (curt, es llegeix de passada) i `veu` és el
 * fitxer locutat, que pot dir una mica més i amb més calma.
 *
 * `de` i `a` són [x, alçada, z] de la càmera; `mira` i `miraA`, el punt que
 * té al centre del quadre.
 *
 * Les `durada` surten de mesurar els MP3 amb `ffprobe` (ho fa
 * `video/veus-cine.sh`) i afegir-hi mig segon per no encavalcar la frase
 * següent amb la cua de l'anterior. No s'inventen: un pla més curt que la
 * seva frase talla la veu a mitja paraula.
 */
export const PLANS = [
  {
    id: 'nit',
    acte: 'LA NIT',
    de: [0, 2.1, 33], a: [0, 1.9, 25],
    mira: [-8, 1.4, 29], miraA: [-8, 1.4, 29],
    durada: 6400,
    diu: 'Hospital comarcal. Nit de desembre.',
    veu: 'Hospital comarcal. Nit de desembre, les deu del vespre.',
  },
  {
    id: 'accident',
    acte: 'L’ACCIDENT',
    // Es manté l'entrada que ja hi havia: la càmera entra a urgències pel
    // passadís i troba el metge del taulell de triatge despatxant la trucada.
    de: [-18, 1.7, -2], a: [-20, 1.6, -7],
    mira: [-24, 1.4, -9], miraA: [-24, 1.4, -9.5],
    durada: 8600,
    diu: 'Un autocar s’ha estavellat. Entren ferits tota la nit.',
    veu: 'A les deu i deu sona el telèfon: un autocar s’ha estavellat. Entraran ferits tota la nit.',
  },
  {
    id: 'quatre',
    acte: 'SOU QUATRE',
    // Els dos de coordinació que parlen entre ells: «sou quatre» sobre una
    // sala buida no diu res, sobre dues persones discutint sí. S'hi entra en
    // diagonal des del sud-est i no de cara: alineats amb ells, el de davant
    // tapava el de darrere i el pla es quedava amb una sola persona.
    de: [-9.6, 1.76, 4.4], a: [-12.8, 1.7, 6],
    mira: [-16, 1.45, 10.6], miraA: [-16.4, 1.45, 11.4],
    durada: 8600,
    diu: 'Sou quatre de guàrdia. Que no se’n mori cap.',
    veu: 'Sou quatre de guàrdia i no vindrà ningú més. Teniu una sola feina: que no se’n mori cap.',
  },
  {
    id: 'ell',
    acte: 'PERÒ NO SÓN NOMÉS FERITS',
    // El del passadís central recolzat a la paret, mig a la foscor. És l'únic
    // pla de tota la pel·lícula amb una sola persona i cap sala al darrere:
    // la frase va d'algú que es queda a part.
    //
    // Pel mig del passadís i no arrambat a la paret del nord: des de tocar la
    // paret, la paret se'n menjava mig quadre i la figura quedava escorada.
    de: [-6.6, 1.72, 1.6], a: [-11.6, 1.68, -0.6],
    mira: [-14, 1.55, -2.2], miraA: [-14, 1.5, -2.2],
    durada: 7700,
    diu: 'Algunes mossegades no són d’un accident.',
    veu: 'Però no tots els ferits són el que semblen. Algunes mossegades no són d’un accident.',
  },
  {
    id: 'fitxa',
    acte: 'LA FITXA',
    // Primer pla de l'objecte central del joc. Tot el que es decideix aquesta
    // nit passa per un cartell de color als peus d'un llit, i si no se'n veu
    // cap de prop el jugador entra a la partida buscant un menú que no
    // existeix. L'enquadrament acaba a un metre i mig del cartell: hi caben
    // el color, el símbol, la paraula i la llàntia del capdamunt del pal.
    de: [-21.2, 1.9, -9.9], a: [-21.9, 1.6, -10.65],
    mira: [-22, 1.45, -12.05], miraA: [-22, 1.42, -12.2],
    durada: 11500,
    diu: 'Roig es mor. Groc espera. Verd no és res.',
    veu: 'Cada ferit porta una fitxa als peus del llit. Roig es mor. Groc espera. Verd no és res.',
  },
  {
    id: 'davant',
    acte: 'DAVANT DEL LLIT',
    // S'obre des del primer pla al llit sencer: la fitxa i el ferit al mateix
    // quadre, que són les dues coses que el jugador té davant quan juga. Es
    // mira el llit de cantó i no pels peus perquè de cara el cartell tapa
    // justament el ferit de qui s'està parlant.
    de: [-18.4, 1.95, -11.8], a: [-19.6, 1.9, -12.5],
    mira: [-21.7, 1.25, -13.5], miraA: [-21.9, 1.2, -13.8],
    durada: 8700,
    diu: 'Mirar-lo · Curar-lo',
    veu: 'Davant d’un llit pots mirar-lo, per saber com està de debò, o curar-lo.',
  },
  {
    id: 'tres',
    acte: 'ELS ZOMBIS',
    // A l'UCI hi ha algú ajupit sobre un llit i, al fons, una infermera que el
    // pot veure. El pla ha de contenir els dos: la frase no és «es tarda tres
    // segons», és «et veuen».
    //
    // S'hi entra pels peus del llit, que és d'on `llits.js` posa l'ajupit:
    // mig metre desplaçat del pal, de manera que al quadre hi caben el color
    // encès i la silueta baixa del costat, que és la imatge que delata.
    //
    // És el llit de llevant de l'UCI i no cap dels altres: els del mig tenen
    // la infermera que ja hi escriu, o un monitor, entre la càmera i el llit
    // —feien d'esquena a un metre de l'objectiu i tapaven l'escena—, i el de
    // ponent té al costat el faristol de direcció, que és vermell i des de
    // qualsevol entrada se'n menjava la cantonada esquerra.
    de: [-18.2, 1.62, -23.6], a: [-18.1, 1.52, -25.8],
    mira: [-18.4, 1.3, -27.6], miraA: [-18.5, 1.25, -28.3],
    durada: 8400,
    diu: 'Els morts es llevaran. Vigila els passadissos.',
    veu: 'Mentre cureu, els morts es llevaran. Vigileu els passadissos: si us atrapen, morireu.',
  },
  {
    id: 'ronda',
    acte: 'QUATRE NITS',
    // La taula de coordinació amb els dos que parlen al fons: aquí és on
    // s'acaba cada ronda, i convé que el jugador reconegui el lloc.
    //
    // S'hi entra per l'eix de la taula. Les dues passades anteriors anaven una
    // massa avall i l'altra massa amunt: per una banda la càmera passava per
    // damunt de la infermera de la carpeta i només se li veia una mà, i per
    // l'altra el terminal de confirmació quedava a dos metres de l'objectiu i
    // la seva pantalla encesa cremava mig quadre.
    de: [-29.6, 1.76, 9.4], a: [-24.2, 1.68, 9.9],
    mira: [-21, 1.25, 9.8], miraA: [-18.5, 1.4, 11],
    durada: 11800,
    diu: 'Quatre nits. Cada nit, pitjor.',
    veu: 'Seran quatre nits. En acabar cada una veureu què heu fet, i cada nit serà pitjor que l’anterior.',
  },
  {
    id: 'final',
    acte: 'QUÈ HAS DE FER',
    // Retirada d'urgències: arrenca davant del cartell roig del primer llit
    // i va enrere i amunt fins a tenir la sala sencera —els ferits, les
    // fitxes de colors i la gent que hi treballa— mentre la mirada no deixa
    // els llits. És el pla més llarg de la pel·lícula i el que es diu per
    // damunt és el resum del joc; ha d'ensenyar alhora el que has de cuidar
    // i la gent entre la qual hi ha ell.
    //
    // Abans anava pel passadís principal, i set dels quinze segons eren un
    // passadís sense ningú: un pla llarg que no ensenya ningú no és una
    // retirada, és una espera.
    de: [-21.3, 1.75, -10.4], a: [-15.5, 2.25, -7.5],
    mira: [-22, 1.4, -12.2], miraA: [-22, 1.25, -13.2],
    durada: 15600,
    diu: 'Cura. Dispara. Sobreviu al zombi zero.',
    veu: 'Cureu els ferits, busqueu pistoles per terra i dispareu. A la quarta nit arriba el zombi zero: si el feu caure, heu guanyat. Bona guàrdia.',
  },
];

/**
 * Els ferits que surten a la pel·lícula, amb el color de la fitxa que porten
 * als peus del llit. Són els mateixos llocs on `mon.GENT` té els pacients
 * d'ambient estirats, que per això es retiren: el llit, el ferit i el senyal
 * els posa `llits.js` sencers.
 *
 * Els colors estan repartits a posta. Si tots fossin rojos, el pla de la
 * fitxa explicaria mitja regla; el primer pla el fa el de roig d'urgències,
 * perquè el roig és el que el jugador ha de reconèixer de lluny.
 */
const FERITS = [
  { id: 'cine-u1', nom: 'UCI 1', sala: 'uci', x: -27, z: -29.6, fitxa: 'verd' },
  { id: 'cine-u2', nom: 'UCI 2', sala: 'uci', x: -22.5, z: -29.6, fitxa: 'groc' },
  { id: 'cine-u3', nom: 'UCI 3', sala: 'uci', x: -18.5, z: -29.6, fitxa: 'roig' },
  { id: 'cine-g1', nom: 'Box 3', sala: 'urgencies', x: -22, z: -13.5, fitxa: 'roig' },
  { id: 'cine-g2', nom: 'Box 5', sala: 'urgencies', x: -12, z: -13.5, fitxa: 'verd' },
];

/**
 * El llit damunt del qual, al pla de «tres segons», hi ha algú ajupit. Va
 * roig a posta: el que la frase insinua és que algú està a punt de tornar
 * verd el llit que es mor, i això només es llegeix si la fitxa que té a les
 * mans és la que crida.
 */
const LLIT_TOCAT = 'cine-u3';

/** Suavitzat: surt a poc a poc i frena al final. */
function suau(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function barreja(a, b, k) {
  return a + (b - a) * k;
}

export class Cinematica {
  /**
   * @param {HTMLElement} arrel on es penja
   * @param {object} opcions `quanAcabi` i `so` (per baixar la música de fons)
   */
  constructor(arrel, { quanAcabi, so } = {}) {
    this.arrel = arrel;
    this.quanAcabi = quanAcabi;
    this.so = so;
    this.i = 0;
    this.viva = true;
    this.munta();
  }

  munta() {
    const d = document.createElement('div');
    d.id = 'cine';
    d.innerHTML = `
      <canvas id="cine-llenc"></canvas>
      <div class="cine-barra dalt"></div>
      <div class="cine-barra baix"></div>
      <div id="cine-acte"></div>
      <div id="cine-diu"></div>
      <div id="cine-carrega" role="status">PREPARANT CINEMÀTICA…</div>
      <div id="cine-progres"><i></i></div>
      <div id="cine-fosc"></div>`;
    this.arrel.appendChild(d);
    this.node = d;

    this.llenc = d.querySelector('#cine-llenc');
    this.acte = d.querySelector('#cine-acte');
    this.diu = d.querySelector('#cine-diu');
    this.progres = d.querySelector('#cine-progres i');
    this.fosc = d.querySelector('#cine-fosc');
    this.salta = d.querySelector('#cine-salta');
    this.carrega = d.querySelector('#cine-carrega');
    this.carregant = true;

    this.motor = new Motor3D(this.llenc, 'direccio', this.so);
    // Els llocs on es juga —la taula de coordinació, els llits, el taulell de
    // triatge— han de sortir a la pel·lícula: si no, s'explica «us reuniu
    // aquí» damunt d'una sala buida i no se sap de què es parla. Hi van els de
    // tots els càrrecs, que aquí encara no se n'ha triat cap.
    this.motor.posaObjectes(mon.OBJECTES);
    // Fora els fanalets. Dins del joc assenyalen on pots interactuar i són
    // imprescindibles; en una pel·lícula són esferes blanques flotant pel
    // sostre i semblen un error de dibuix. La llum càlida de sota sí que es
    // queda: és la que fa que el moble es vegi.
    for (const o of this.motor.objectes.values()) {
      if (o.halo) o.halo.visible = false;
      if (o.llum) o.llum.intensity = 0.35;
    }
    this.posaEscenografia();
    this.redimensiona();
    addEventListener('resize', (this.ajusta = () => this.redimensiona()));

    this.veu = new Audio();
    this.veu.preload = 'auto';
    this.so?.registraVeu?.(this.veu);

    // 23/10: la pel·lícula NO es pot saltar (ni ESPAI, ni ESC, ni botó): s'ha de veure sencera.
    this.tecla = () => {};

    // Ganxo de proves: deixa saltar de pla des de fora per poder mirar els
    // enquadraments un per un sense veure's la cinemàtica sencera.
    if (typeof window !== 'undefined') window.__cineObj = this;

    this.comenca();
    // Deixa que el primer pla i l'àudio comencin abans d'acceptar un salt:
    // evita salts accidentals mentre el navegador encara està carregant.
    setTimeout(() => {
      if (!this.viva) return;
      this.carregant = false;
      this.carrega.remove();
    }, 1200);
  }

  /**
   * El que hi ha a la pel·lícula i no a la partida: les fitxes de triatge i la
   * persona ajupida sobre un llit de l'UCI.
   *
   * Viu aquí i no a `mon.js` a posta. `mon.js` és l'hospital que es juga i el
   * toquen totes les parts del joc; això altres són atrezzo d'un pla concret,
   * i una persona ajupida sobre un llit per sempre seria un veí estrany al
   * mig d'una partida. S'afegeix després de `posaObjectes`, que buida els
   * convidats de la població.
   */
  async posaEscenografia() {
    // `llits.js` és qui dibuixa la fitxa dins del joc: pal de dos metres als
    // peus del llit, cartell amb el color i el símbol per les dues cares,
    // llàntia al capdamunt i bassal de color a terra. La pel·lícula l'ha de
    // fer servir i no pintar-se'n una de pròpia: si la cinemàtica ensenyés un
    // altre objecte, estaria ensenyant un joc que no existeix, i el dia que
    // es canviï el senyal quedarien dues versions.
    //
    // Es carrega amb un `import()` dins d'un `try`, el mateix que fa el bucle
    // de joc: hi ha quatre persones tocant el projecte alhora i la pel·lícula
    // no es pot quedar en negre perquè un company tingui el seu mòdul a mig
    // desar. Sense ell es veu l'hospital igual, només que sense senyals.
    let Llits;
    try {
      ({ Llits } = await import('./llits.js'));
    } catch {
      return;
    }
    if (!this.viva) return;

    // Els pacients d'ambient que ocupen aquests llocs se'n van: `llits.js`
    // porta el seu propi llit amb el seu propi ferit, i deixar-los tots dos
    // és un cos dins d'un altre.
    const gent = this.motor.gent;
    for (let i = gent.gent.length - 1; i >= 0; i--) {
      const p = gent.gent[i];
      if (!FERITS.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 1.5)) continue;
      this.motor.escena.remove(p.grup);
      gent.gent.splice(i, 1);
      if (i < gent.ambients) gent.ambients--;
    }

    this.llits = new Llits(this.motor.escena);
    this.llits.actualitza(FERITS);
    // L'ajupit del pla «tres segons». La postura la posa `llits.js`: el maluc
    // a 0,44 m, els genolls oberts i els braços cap al cartell. Aquí no es
    // toca res; només es diu quin llit s'està tocant.
    this.llits.marca(LLIT_TOCAT, 'fitxa');

    // El testimoni. La frase del pla és «qui passi, et veu», i una sala amb
    // l'ajupit tot sol la desmenteix: ha d'haver-hi algú mirant dins del
    // mateix quadre. La infermera que l'UCI ja té escrivint queda darrere de
    // la càmera en aquest enquadrament, de manera que n'hi va una altra al
    // fons, girada cap aquí.
    gent.afegeix(this.motor.escena, {
      ofici: 'infermer',
      postura: 'carpeta',
      x: -14.5,
      z: -30.6,
      gir: 2.265,
    });
  }

  redimensiona() {
    const a = this.node.clientWidth || innerWidth;
    const b = this.node.clientHeight || innerHeight;
    this.motor.camera.aspect = a / b;
    this.motor.camera.updateProjectionMatrix();
    this.motor.render.setSize(a, b, false);
  }

  /** Apunta la càmera a un punt del món. */
  encara(x, y, z) {
    const c = this.motor.camera.position;
    this.motor.gir = Math.atan2(-(x - c.x), -(z - c.z));
    const pla = Math.hypot(x - c.x, z - c.z);
    this.motor.inclinacio = Math.atan2(y - c.y, pla);
  }

  comenca() {
    this.t0 = performance.now();
    this.pla(0);
    this.bucle();
  }

  pla(i) {
    const p = PLANS[i];
    if (!p) return this.acaba();
    this.i = i;
    this.inici = performance.now();
    this.acte.textContent = p.acte;
    this.diu.textContent = p.diu;
    this.acte.classList.remove('entra');
    void this.acte.offsetWidth; // reinicia l'animació
    this.acte.classList.add('entra');
    this.fosc.classList.add('fon');
    setTimeout(() => this.fosc?.classList.remove('fon'), 520);
    try {
      this.veu.src = `veu/cine-${p.id}.mp3`;
      this.veu.play().catch(() => {});
    } catch {
      /* sense àudio la cinemàtica continua igual: els subtítols hi són */
    }
  }

  bucle() {
    if (!this.viva) return;
    requestAnimationFrame(() => this.bucle());
    const p = PLANS[this.i];
    if (!p) return;

    const k = Math.min(1, (performance.now() - this.inici) / p.durada);
    const s = suau(k);
    const c = this.motor.camera.position;
    c.set(barreja(p.de[0], p.a[0], s), barreja(p.de[1], p.a[1], s), barreja(p.de[2], p.a[2], s));
    this.encara(
      barreja(p.mira[0], p.miraA[0], s),
      barreja(p.mira[1], p.miraA[1], s),
      barreja(p.mira[2], p.miraA[2], s),
    );

    // `pas(true)` anima la gent, els llums i les pantalles sense moure ningú.
    // Després es torna a fixar l'alçada: el motor la hi posa a l'alçada dels
    // ulls d'una persona dreta, i una càmera de cinema no camina.
    // `llits.js` vol el seu propi rellotge: és qui fa bategar el roig, obrir
    // el bassal i pujar i baixar l'ajupit.
    const ara = performance.now() / 1000;
    this.llits?.anima(ara, Math.min(0.1, ara - (this.tLlits ?? ara)));
    this.tLlits = ara;

    const y = c.y;
    this.motor.pas(true);
    this.motor.camera.position.y = y;
    this.motor.camera.rotation.set(this.motor.inclinacio, this.motor.gir, 0, 'YXZ');
    this.motor.render.render(this.motor.escena, this.motor.camera);

    const total = PLANS.reduce((a, x) => a + x.durada, 0);
    const fets = PLANS.slice(0, this.i).reduce((a, x) => a + x.durada, 0);
    this.progres.style.width = `${(((fets + k * p.durada) / total) * 100).toFixed(2)}%`;

    if (k >= 1) this.pla(this.i + 1);
  }

  acaba() {
    if (!this.viva) return;
    this.viva = false;
    this.veu?.pause();
    removeEventListener('keydown', this.tecla);
    removeEventListener('resize', this.ajusta);
    try {
      this.motor.render.dispose();
    } catch {
      /* si el context ja ha marxat, tant se val */
    }
    this.node.classList.add('surt');
    setTimeout(() => {
      this.node.remove();
      this.quanAcabi?.();
    }, 420);
    try {
      localStorage.setItem('codi-vermell-cine', 'vista');
      // Les pantalles de l'intro diuen el mateix que acaba de dir la
      // pel·lícula. Encadenar-les seria fer esperar un minut més per sentir
      // dues vegades la mateixa cosa; qui la vulgui llegir la té al botó de
      // les normes.
      localStorage.setItem('codi-vermell-intro', 'vista');
    } catch {
      /* navegació privada: la tornarà a veure, tampoc passa res */
    }
  }

  /** Només surt el primer cop. Es pot tornar a veure des de les normes. */
  static jaVista() {
    try {
      return localStorage.getItem('codi-vermell-cine') === 'vista';
    } catch {
      return false;
    }
  }
}


/* ==========================================================================
   LA CINEMÀTICA DE CADA NIT
   --------------------------------------------------------------------------
   Abans de cada onada, tres plans de la càmera recorrent l'hospital amb el
   títol i el text de l'incident (`incident.titol/text` que envia el servidor),
   veu en off i subtítols. Es pot saltar amb ESPAI.

   A diferència de la pel·lícula d'obertura, aquesta NO munta un motor propi:
   fa servir el del joc (que ja té l'hospital, els llums i la gent carregats)
   i només li mana la càmera. Un segon context WebGL per a dotze segons és
   càrrega que no cal.

   Quatre incidents progressius:
     1 · els ferits de l'accident        (hospital en calma)
     2 · els primers infectats           (llum tremolosa, algú pel passadís)
     3 · els morts caminen               (zombis als passadissos)
     4 · l'onada final, el zombi zero    (el boss a la porta)
   ========================================================================== */

const PLANS_NIT = {
  1: [
    { de: [0, 2.1, 33], a: [0, 1.9, 25], mira: [-8, 1.4, 29], miraA: [-8, 1.4, 29] },
    { de: [-18, 1.7, -2], a: [-20, 1.6, -7], mira: [-24, 1.4, -9], miraA: [-24, 1.4, -9.5] },
    { de: [-29.6, 1.76, 9.4], a: [-24.2, 1.68, 9.9], mira: [-21, 1.25, 9.8], miraA: [-18.5, 1.4, 11] },
  ],
  2: [
    { de: [-6.6, 1.72, 1.6], a: [-11.6, 1.68, -0.6], mira: [-14, 1.55, -2.2], miraA: [-14, 1.5, -2.2] },
    { de: [-9.6, 1.76, 4.4], a: [-12.8, 1.7, 6], mira: [-16, 1.45, 10.6], miraA: [-16.4, 1.45, 11.4] },
    { de: [-18.2, 1.62, -23.6], a: [-18.1, 1.52, -25.8], mira: [-18.4, 1.3, -27.6], miraA: [-18.5, 1.25, -28.3] },
  ],
  3: [
    { de: [-21.3, 1.75, -10.4], a: [-15.5, 2.25, -7.5], mira: [-22, 1.4, -12.2], miraA: [-22, 1.25, -13.2] },
    { de: [-18.2, 1.62, -23.6], a: [-18.1, 1.52, -25.8], mira: [-18.4, 1.3, -27.6], miraA: [-18.5, 1.25, -28.3] },
    { de: [-2, 1.7, 3], a: [-9, 1.7, 0.5], mira: [-16, 1.5, -2.4], miraA: [-16, 1.5, -2.4] },
  ],
  4: [
    { de: [0, 2.0, 15], a: [0, 1.9, 19], mira: [0, 1.7, 33], miraA: [0, 1.8, 30] },
    { de: [-2, 1.7, 3], a: [-9, 1.7, 0.5], mira: [-16, 1.5, -2.4], miraA: [-16, 1.7, -2.4] },
    { de: [-22, 1.8, -15], a: [-22, 1.75, -12.5], mira: [-22, 1.9, -6], miraA: [-22, 2.0, -7] },
  ],
};

/**
 * Els zombis de cada cinemàtica: ZOMBIS DE DEBÒ (els mateixos de `zombis.js`,
 * amb `zombi.glb` animat o el cos de reserva) que caminen de `de` a `a` durant
 * tota la pel·lícula. `ataca` en fa un de quiet que colpeja una porta (que
 * tremola). `b` és el zombi zero. Cada nit en surten més i més a prop.
 */
const FIGURANTS = {
  2: [
    { de: [-27, -2.4], a: [-12.5, -1.4] },
    { de: [-22, -31], a: [-19, -26.5] },
  ],
  3: [
    { de: [-27, -2], a: [-14.5, -2.1] },
    { de: [-29, -1], a: [-17, -1.2] },
    { de: [-13, -31], a: [-18, -27] },
    { de: [-22.5, -12.4], a: [-22.5, -12.4], ataca: true },
  ],
  4: [
    { de: [0, 38], a: [-0.5, 27], b: true },
    { de: [3.5, 39], a: [2.5, 29.5] },
    { de: [-4, 40], a: [-5, 30.5] },
    { de: [-29, -2.4], a: [-13.5, -1.4] },
    { de: [-30, -1.2], a: [-16, -1.8] },
    { de: [-22, -3], a: [-22, -9.5], b2: true },
  ],
};

/** Una porta que els zombis colpegen: la més propera a aquest punt, per nit. */
const PORTA_COLPEJADA = { 3: [-22.5, -13.5], 4: [-22, -14] };

const DURADA_PLA_NIT = 3600;

export class CinematicaNit {
  /**
   * @param {object} o `motor` (el del joc), `capa` (on van les barres i el
   *   text), `so`, `nit` (1..4), `incident` ({titol, text}) i `quanAcabi`.
   */
  constructor({ motor, capa, so, zombis = null, nit = 1, incident = null, quanAcabi = null, ala = null, objectiu = null }) {
    this.motor = motor;
    this.zombis = zombis;
    this.capa = capa;
    this.so = so;
    this.nit = Math.max(1, Math.min(4, nit));
    this.incident = incident || INCIDENTS[this.nit - 1];
    this.quanAcabi = quanAcabi;
    this.plans = PLANS_NIT[this.nit].slice();
    // Si aquesta nit s'obre una sala nova, l'últim pla ensenya la seva porta.
    if (ala) this.plans[this.plans.length - 1] = ala;
    this.viva = true;
    this.i = 0;
    this.inici = performance.now();
    this.camins = [];

    const d = document.createElement('div');
    d.className = `cn cn-nit${this.nit}`;
    d.innerHTML = `
      <div class="cn-barra dalt"></div>
      <div class="cn-barra baix"></div>
      <div class="cn-tinta"></div>
      <div class="cn-titol">
        <span class="cn-nit">NIT ${this.nit} DE 4</span>
        <h2></h2>
      </div>
      <div class="cn-diu"></div>
      <div class="cn-obj"></div>
      <div class="cn-fosc"></div>`;
    d.querySelector('h2').textContent = this.incident.titol || '';
    d.querySelector('.cn-diu').textContent = this.incident.text || '';
    // L'OBJECTIU PRIVAT del teu càrrec: només aquí, a la cinemàtica, i sobri. Mai durant la nit.
    const obj = d.querySelector('.cn-obj');
    if (objectiu?.titol) {
      const fets = (objectiu.fets || []).filter(Boolean).slice(0, 2).join(' · ');
      obj.innerHTML = `<b></b> <span></span><small></small>`;
      obj.querySelector('b').textContent = `El teu objectiu · ${objectiu.titol}`;
      obj.querySelector('span').textContent = objectiu.text || '';
      obj.querySelector('small').textContent = fets;
    } else {
      obj.remove();
    }
    capa.appendChild(d);
    this.node = d;
    this.fosc = d.querySelector('.cn-fosc');

    this.poseFigurants();
    this.so?.desperta?.(); // 22/10: l'àudio ha d'estar despert quan comença la cinemàtica
    this.ambient();
    this.iniciaVeu(objectiu);
    this.pla(0);
  }

  /** L'ambient sonor de la cinemàtica: alarma, passos i zombis llunyans segons la nit (sfx.js). */
  ambient() {
    const n = this.nit;
    const so = (id, o) => { try { sfx.sona(id, o); } catch { /* sense so */ } };
    so('fase.cinematica');
    let k = 0;
    const tic = () => {
      if (!this.viva) return;
      k++;
      so('alarma.puls');
      if (n >= 2 && k % 2 === 0) so(n >= 3 ? 'zombi.grunyit' : 'zombi.jadeig');
      if (n >= 3) so('pas.zombi');
      if (n === 4 && k === 3) so('zombi.boss.rugit');
      if (n >= 2 && k % 3 === 1) so('zombi.arrossega');
    };
    this.rellotgeAmb = setInterval(tic, 2200);
    setTimeout(tic, 500);
  }

  poseFigurants() {
    const llista = FIGURANTS[this.nit] || [];
    this.camins = llista.map((f, n) => ({ ...f, id: `cine-${n}` }));
    this.zombis?.actualitza({
      zombis: this.camins.map((f) => ({
        id: f.id, x: f.de[0], z: f.de[1], vida: 1, vidaMax: 0,
        estat: f.ataca ? 'ataca' : 'camina', boss: !!f.b, porta: !!f.ataca,
      })),
    });
    for (const f of this.camins) {
      const e = this.zombis?.ents.get(f.id);
      if (!e) continue;
      e.barra.sprite.visible = false;
    }
    // La porta que colpegen: es tanca i tremola mentre dura el pla.
    const pt = PORTA_COLPEJADA[this.nit];
    if (pt && this.motor.portes) {
      let millor = null;
      for (const p of this.motor.portes) {
        const d = Math.hypot((p.x ?? 0) - pt[0], (p.z ?? 0) - pt[1]);
        if (!millor || d < millor.d) millor = { p, d };
      }
      const pivot = millor && this.motor.meshPortes.get(millor.p.id);
      if (pivot) this.porta = { pivot, rot: pivot.rotation.y };
    }
  }

  /**
   * La locució: llegeix en veu alta el text que surt a pantalla (incident i objectiu privat), vegeu
   * `narracio-cine.js`. Els plans de càmera s'allarguen perquè duri el mateix que la veu.
   */
  iniciaVeu(objectiu) {
    const llista = trossos({ nit: this.nit, incident: this.incident, objectiu });
    const obj = this.node.querySelector('.cn-obj');
    this.durPla = Math.max(DURADA_PLA_NIT, Math.min(12000, ((duradaEstimada(llista) + 1.5) * 1000) / this.plans.length));
    // L'objectiu es mostra quan toca dir-lo (si hi ha veu); sense veu, des del principi.
    if (obj && llista.length > 1) obj.classList.add('espera');
    this.narracio = new NarracioCine({
      so: this.so,
      banda: BandaSonora,
      trossos: llista,
      alTros: (id) => { if (id === 'objectiu') obj?.classList.remove('espera'); },
      alAcabar: () => obj?.classList.remove('espera'),
    });
    window.__cineVeu = this.narracio; // ganxo de proves
    this.narracio.comenca();
  }

  pla(i) {
    this.i = i;
    // El temps de la pel·lícula s'acumula fotograma a fotograma (amb un sostre
    // per fotograma): si el navegador se'n va a l'altre barrio carregant el
    // model, no es perd la pel·lícula sencera mentre és fora.
    this.inici = this.acum || 0;
    this.fosc.classList.add('fon');
    setTimeout(() => this.fosc?.classList.remove('fon'), 380);
  }

  /** Un fotograma: posa la càmera del motor. Torna `false` si ja s'ha acabat. */
  fotograma() {
    if (!this.viva) return false;
    const p = this.plans[this.i];
    const ara = performance.now();
    this.acum = (this.acum || 0) + Math.min(100, ara - (this.ultimF || ara));
    this.ultimF = ara;
    const dPla = this.durPla || DURADA_PLA_NIT;
    const k = Math.min(1, (this.acum - this.inici) / dPla);
    const s = suau(k);
    const c = this.motor.camera.position;
    c.set(barreja(p.de[0], p.a[0], s), barreja(p.de[1], p.a[1], s), barreja(p.de[2], p.a[2], s));
    const x = barreja(p.mira[0], p.miraA[0], s);
    const y = barreja(p.mira[1], p.miraA[1], s);
    const z = barreja(p.mira[2], p.miraA[2], s);
    this.motor.gir = Math.atan2(-(x - c.x), -(z - c.z));
    this.motor.inclinacio = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z));

    // Els zombis caminen de `de` a `a` al llarg de tota la pel·lícula.
    const durTotal = this.plans.length * dPla;
    const f = Math.min(1, ((this.i + k) * dPla) / durTotal);
    for (const w of this.camins || []) {
      const e = this.zombis?.ents.get(w.id);
      if (!e) continue;
      e.tx = barreja(w.de[0], w.a[0], f);
      e.tz = barreja(w.de[1], w.a[1], f);
    }
    if (this.porta) {
      const tr = performance.now() / 1000;
      this.porta.pivot.rotation.y = Math.sin(tr * 17) * 0.05 * (Math.sin(tr * 3.1) > 0.2 ? 1 : 0.15);
    }

    if (k >= 1) {
      if (this.i + 1 >= this.plans.length) {
        // Mentre la veu encara parla, l'últim pla es manté (com a molt 50 s en total).
        if (this.narracio?.narrant() && this.acum < 50000) return true;
        this.acaba();
        return false;
      }
      this.pla(this.i + 1);
    }
    return true;
  }

  acaba() {
    if (!this.viva) return;
    this.viva = false;
    clearInterval(this.rellotgeAmb);
    this.narracio?.atura(); // talla la veu i torna la música
    if (this.porta) this.porta.pivot.rotation.y = this.porta.rot;
    this.zombis?.buida();
    this.node.classList.add('surt');
    setTimeout(() => this.node.remove(), 400);
    this.quanAcabi?.();
  }
}
