/* ==========================================================================
   CODI VERMELL — EL TUTORIAL DE LA NIT
   --------------------------------------------------------------------------
   Un minut, jugat, la primera vegada.

   Per què existeix això havent-hi una pel·lícula de vuitanta-set segons que
   explica el joc: perquè mirar un vídeo no és aprendre a jugar. Qui l'havia
   vista arribava igualment a l'hospital sense saber on anar, es plantava
   davant d'un llit sense saber què fer-hi, i guanyava o perdia sense entendre
   per què. Les regles ja eren simples; el que faltava era haver-les fet una
   vegada amb les mans.

   Les quatre decisions que manen sobre aquest fitxer:

   1. ES JUGA, NO ES LLEGEIX. No hi ha cap pantalla de text ni cap paret de
      regles. Hi ha una veu que diu UNA cosa, el jugador la fa, i la veu diu
      la següent. El rètol escrit és el pla B de la veu —no tothom té el so
      engegat— i per això cap frase no passa dels 40 caràcters: el que no es
      llegeix d'una ullada mentre camines, no es llegeix.

   2. CADA PAS MIRA L'ESTAT REAL DEL JOC, no un botó de «següent». És l'única
      cosa que es reaprofita del tutorial del joc antic (`tutorial.js`, en
      Quim el zelador) i val per dues coses alhora: no es pot avançar sense
      haver fet la cosa, i tampoc es queda encallat si el jugador la fa pel
      seu compte abans d'hora.

   3. RES NO APAREIX A LA PANTALLA FINS QUE NO TOCA. Les tecles que encara no
      toquen es bloquegen de debò, en fase de captura (E, F i T).

   4. UN SOL LLIT, UN ZOMBI, UNA PISTOLA. Sense rellotge, sense rondes i sense
      que es mori ningú. La nit d'aquí dins no és el servidor: és l'objecte
      `NitTutorial`, que respon les mateixes rutes (`/mira`, `/cura`,
      `/agafa-pistola`, `/dispara`) amb un guió escrit a mà. Ensenya el mateix
      que el joc: curar, un zombi que ve, agafar una pistola i disparar.

   TRAMPA QUE JA ENS HA COSTAT HORES: amb el punter capturat el navegador
   congela `clientX/clientY` a zero i CAP clic arriba enlloc. Aquí no hi ha
   res per clicar: la tecla de saltar surt escrita i és una tecla.
   ========================================================================== */

'use strict';

import { arrencaNit } from './joc-nit.js';
import { INICI, zonaDe } from './mon.js';
import { so } from './so.js';

/* --------------------------------------------------------------- memòria */

/**
 * Versió del tutorial, dins de la clau que es desa.
 *
 * Es puja cada cop que el guió canvia de contingut, igual que
 * `VERSIO_PELICULA` a `menu.js`: qui ja l'havia jugat el torna a jugar una
 * vegada en comptes de quedar-se amb un tutorial que ja no explica el joc
 * que hi ha. Va dins del valor i no al nom de la clau perquè `localStorage`
 * no s'ompli d'una clau morta per cada versió.
 */
export const VERSIO_TUTORIAL = 'nit-2026-10d';

/** La clau pròpia. La de `tutorial.js` era del joc antic i no es toca. */
export const CLAU_TUTORIAL = 'codi-vermell-tutorial-nit';

export function tutorialFet() {
  try {
    return localStorage.getItem(CLAU_TUTORIAL) === VERSIO_TUTORIAL;
  } catch {
    // Navegació privada: el tornarà a veure. Val més ensenyar dues vegades
    // que deixar algú dins d'un hospital sense haver-li dit res.
    return false;
  }
}

function marcaFet() {
  try {
    localStorage.setItem(CLAU_TUTORIAL, VERSIO_TUTORIAL);
  } catch {
    /* igual que els ajustos: si no es pot desar, valdrà per aquesta estona */
  }
}

/* ------------------------------------------------------------- l'hospital */

/**
 * Els llocs on hi ha llits, per sala.
 *
 * És una còpia de la taula `LLOCS` de `server/nit.js`. No es demana al
 * servidor a posta: el tutorial es juga sense sala, sense codi i sense cap
 * petició, i hauria de poder-se jugar amb el servidor apagat. Si algun dia
 * les dues taules divergeixen, l'única conseqüència és que un llit del
 * tutorial quedi un metre desplaçat.
 */
const LLITS_SALA = {
  uci: [[-28, -27], [-21, -24], [-14, -28], [-8, -24]],
  quirofan: [[8, -27], [16, -24], [24, -28], [30, -24]],
  urgencies: [[-28, -12], [-20, -6], [-13, -12], [-7, -6]],
  magatzem: [[8, -12], [14, -6], [24, -12], [30, -7]],
  coordinacio: [[-28, 5], [-21, 12], [-13, 6], [-7, 12]],
  infermeria: [[8, 5], [14, 12], [24, 6], [30, 12]],
  entrada: [[-24, 24], [-12, 27], [0, 24], [12, 27], [24, 24]],
};

/**
 * Els dos llits del tutorial, a la sala d'on surt aquest càrrec.
 *
 * Tot passa a la teva sala: ni portes, ni passadissos, ni travessar
 * l'hospital. Qui encara no sap que la E mira no ha d'aprendre alhora que
 * les portes s'obren amb la mateixa tecla.
 *
 *   a — el primer, i el que es tria mirant CAP ON MIRES EN NÉIXER. Ha de ser
 *       el que tens més al davant d'entre els que queden a una caminada (de
 *       cinc a catorze metres). Els dos criteris hi són pels dos motius que
 *       es van veure provant-ho: si se'n tria un de més a prop, no camines
 *       enlloc i la fletxa no haurà servit de res; i si se'n tria un que et
 *       queda a l'esquena, els primers deu segons de joc de la teva vida els
 *       passes mirant una paret i girant el cap a cegues buscant què és
 *       «aquell llit».
 *   b — el de la fitxa que menteix, i el llit on acaba tota la lliçó. És el
 *       més a prop d'A, perquè quan apareix tu ets a l'A: el pas que importa
 *       és el que descobreix, no el passeig.
 *
 * Tot el final passa damunt d'aquest segon llit i no en un tercer a l'altra
 * punta de la sala. Es va provar així i no funcionava: la fletxa assenyalava
 * un llit a onze metres que quedava darrere d'un envà, i la frase que ho
 * explica tot —«si el veus ajupit sobre un llit»— es deia mentre el jugador
 * mirava una paret. El que s'ha de reconèixer, s'ha de veure.
 */
function llocsDe(rol) {
  const i = INICI[rol] || INICI.direccio;
  const zona = zonaDe(i.x, i.z);
  // El conveni de `gir` és el del motor: mirada = (−sin, −cos).
  const mx = -Math.sin(i.gir || 0);
  const mz = -Math.cos(i.gir || 0);
  const caselles = (LLITS_SALA[zona?.id] || LLITS_SALA.urgencies).map(([x, z]) => {
    const d = Math.hypot(x - i.x, z - i.z) || 0.001;
    return {
      x,
      z,
      sala: zonaDe(x, z)?.nom || zona?.nom || 'URGÈNCIES',
      d,
      // 1 = just al davant, 0 = de costat, −1 = a l'esquena.
      davant: ((x - i.x) * mx + (z - i.z) * mz) / d,
    };
  });
  const aCami = caselles.filter((c) => c.d >= 5 && c.d <= 14);
  const a = (aCami.length ? aCami : caselles).sort((u, v) => v.davant - u.davant || u.d - v.d)[0];
  const b =
    caselles
      .filter((c) => c !== a)
      .sort((u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z))[0] || a;
  return { a, b };
}


/* ====================================================== L A   N I T   F A L S A */

/**
 * La nit escrita a mà del tutorial: respon `vista()` i `post(ruta, cos)` com
 * el servidor del contracte (`docs/contracte-zombis.md`), però amb un guió.
 * Un llit (A), després un zombi que ve de lluny, una pistola per terra i un
 * tret. Sense rellotge, sense rondes i sense cap mort de debò.
 */
class NitTutorial {
  constructor(rol) {
    this.rol = rol;
    const l = llocsDe(rol);
    this.curats = 0;
    this.l = l;
    this.ferits = [
      { id: 'tut-a', nom: 'Home, 52', sala: l.a.sala, x: l.a.x, z: l.a.z, fitxa: 'verd', real: 'verd', mirat: false, hi_es: true, fora: false },
    ];
    this.companys = [];
    this.zombis = [];
    this.pistoles = [];
    this.pistola = null;
    this.pos = { x: 0, z: 0 };
  }

  troba(id) {
    return this.ferits.find((f) => f.id === id) || null;
  }

  /** Un zombi que camina cap a on ets tu, des de uns quinze metres. */
  posaZombi() {
    const p = this.pos;
    this.zombis = [{ id: 'tut-z', x: p.x + 9, z: p.z - 9, vida: 1, vidaMax: 1, estat: 'camina', boss: false }];
  }

  posaPistola() {
    const p = this.pos;
    this.pistoles = [{ id: 'tut-p', x: p.x - 2.2, z: p.z - 1.5, municio: 999 }];
  }

  vista() {
    const z = this.zombis[0];
    if (z && z.estat !== 'mort') {
      // Arriba a poc a poc, i s'atura a sis metres perquè al tutorial no et pegui.
      const dx = this.pos.x - z.x;
      const dz = this.pos.z - z.z;
      const d = Math.hypot(dx, dz);
      if (d > 6) {
        z.x += (dx / d) * 0.35;
        z.z += (dz / d) * 0.35;
        z.estat = 'camina';
      } else {
        z.estat = 'persegueix';
      }
    }
    return {
      fase: 'nit',
      estat: 'nit',
      nit: 1,
      totalNits: 4,
      restants: 9999,
      curats: this.curats,
      ferits: this.ferits
        .filter((f) => f.hi_es && !f.fora)
        .map((f) => ({ id: f.id, nom: f.nom, sala: f.sala, x: f.x, z: f.z, fitxa: f.fitxa, real: f.mirat ? f.real : null, mirat: f.mirat })),
      companys: this.companys,
      zombis: this.zombis.map((q) => ({ ...q })),
      pistoles: this.pistoles.map((q) => ({ ...q })),
      jo: { viu: true, vida: 100, vidaMax: 100, reneixEn: null, pistola: this.pistola ? { ...this.pistola } : null },
      resultats: [],
      final: null,
      xat: [],
      qui: {},
    };
  }

  post(ruta, cos = {}) {
    if (ruta === '/onsoc') {
      this.pos = { x: cos.x, z: cos.z };
      return { ok: true };
    }
    const f = this.troba(cos.ferit);
    if (ruta === '/mira' && f) {
      f.mirat = true;
      return { ok: true, real: f.real, nom: f.nom };
    }
    if (ruta === '/cura' && f) {
      f.fora = true;
      this.curats++;
      return { ok: true, era: f.real, nom: f.nom };
    }
    if (ruta === '/agafa-pistola') {
      const q = this.pistoles.find((g) => g.id === cos.id);
      if (!q) return { error: 'aquesta pistola ja no hi és' };
      this.pistola = { municio: q.municio };
      this.pistoles = [];
      return { ok: true, municio: q.municio };
    }
    if (ruta === '/dispara') {
      if (!this.pistola || this.pistola.municio <= 0) return { error: 'sense munició' };
      if (this.pistola.municio < 999) this.pistola.municio--; // bales infinites
      const z = this.zombis[0];
      let encert = false;
      if (z && z.estat !== 'mort') {
        const n = Math.hypot(cos.dx, cos.dz) || 1;
        const rx = z.x - this.pos.x;
        const rz = z.z - this.pos.z;
        const al = (rx * cos.dx + rz * cos.dz) / n;
        const perp = Math.abs(rx * cos.dz - rz * cos.dx) / n;
        if (al > 0 && perp < 1.4) {
          z.estat = 'mort';
          z.vida = 0;
          encert = true;
        }
      }
      return { ok: true, municio: this.pistola.municio, encert };
    }
    return { ok: true };
  }
}

/**
 * EL GUIÓ. Cada pas mira l'estat real del joc (no hi ha botó «següent») i cap
 * frase passa dels 40 caràcters. `veu` es locuta (`bash video/veus-tutorial-nit.sh`).
 */
const PASSOS = [
  {
    id: 'ves',
    diu: 'Ves a aquell llit',
    veu: 'Bona nit. Comencem a poc a poc: camina cap a aquell llit.',
    comprova: (t) => t.aProp('tut-a', 4.2),
  },
  {
    id: 'mira',
    diu: 'Mira com està',
    tecla: 'E',
    veu: 'Molt bé. Mira com està: prem la E i pren-li les constants.',
    obre: ['KeyE'],
    mostra: 'tut-mirar',
    comprova: (t) => t.ferit('tut-a').mirat || t.ferit('tut-a').fora,
  },
  {
    id: 'cura',
    diu: 'Està verd. Cura’l',
    tecla: 'E mantinguda',
    veu:
      'Està verd: no li passa res greu. Cura’l mantenint la E premuda i se’n va a casa. ' +
      'Això és el que faràs tota la nit.',
    mostra: 'tut-curar',
    comprova: (t) => t.ferit('tut-a').fora,
  },
  {
    id: 'zombi',
    diu: 'Els morts es llevaran',
    veu: 'Però no tots es queden al llit. Mira: ve un zombi. Si t’atrapa, mors.',
    abans: (t) => t.nit.posaZombi(),
  },
  {
    id: 'pistola',
    diu: 'Agafa la pistola',
    tecla: 'E',
    veu: 'Hi ha una pistola per terra. Acosta-t’hi i agafa-la amb la E.',
    abans: (t) => t.nit.posaPistola(),
    comprova: (t) => !!t.nit.pistola,
  },
  {
    id: 'dispara',
    diu: 'Apunta i dispara',
    tecla: 'Clic o F',
    veu: 'Apunta-li i dispara: clic esquerre, o la F. Tens poques bales.',
    obre: ['KeyF'],
    comprova: (t) => t.nit.zombis[0]?.estat === 'mort',
  },
  {
    id: 'ja',
    diu: 'Ja saps jugar',
    veu: 'Ja saps jugar. Són quatre nits, i a l’última arriba el zombi zero.',
  },
];

/* --------------------------------------------------------------- ajudes */

/** Les tecles d'acció del joc. Tot el que no és aquí, passa sempre. */
const TECLES_ACCIO = ['KeyE', 'KeyF', 'KeyT'];

/**
 * Quant ha de ser a la pantalla un pas que no demana res.
 *
 * S'espera la frase sencera I aquest mínim, les dues coses. El mínim hi és
 * perquè la frase més curta del guió («Ja saps jugar») dura dos segons: fent
 * cas només de la veu, el tutorial s'acabava abans que ningú hagués llegit
 * que s'acabava. I el càlcul surt del text i no d'un número escrit a mà
 * perquè és el pla B de quan el navegador no deixa sonar res: si demà la
 * frase canvia, l'espera s'hi ajusta sola.
 */
const esperaDe = (pas) => Math.max(3600, (pas.veu || pas.diu || '').length * 70);

/** Hi ha cap minijoc obert? Mentre n'hi hagi, les tecles són d'ell. */
const enMinijoc = () => !!document.querySelector('.mj, .nit-minijoc');

/** Penja un full d'estil un sol cop. */
function full(nom) {
  if (document.querySelector(`link[href="${nom}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = nom;
  document.head.appendChild(l);
}

/* ====================================================== E L   T U T O R I A L */

export class TutorialNit {
  /**
   * @param {object} joc la `JocNit` ja muntada
   * @param {NitTutorial} nit la nit escrita a mà que li respon
   */
  constructor(joc, nit) {
    this.joc = joc;
    this.nit = nit;
    this.i = -1;
    this.viu = true;
    this.permes = new Set();
    this.t0 = 0;
    this.espera = 0;
    this.acabat = new Promise((fet) => {
      this.avisa = fet;
    });
    this.munta();
  }

  /* ------------------------------------------------------------- muntatge */

  munta() {
    const d = document.createElement('div');
    d.className = 'tut-nit';
    d.innerHTML = `
      <div class="tut-retol">
        <p class="tut-diu"></p>
        <span class="tut-tecla ocult"></span>
        <div class="tut-temps"><i></i></div>
      </div>
      <div class="tut-saltar"><kbd>ESPAI</kbd> saltar</div>`;
    this.joc.arrel.appendChild(d);
    this.node = d;
    this.retol = d.querySelector('.tut-retol');
    this.elDiu = d.querySelector('.tut-diu');
    this.elTecla = d.querySelector('.tut-tecla');
    this.elTemps = d.querySelector('.tut-temps i');

    // El HUD de la nit es descobreix per trossos. Vegeu `tutorial-nit.css`.
    this.joc.arrel.classList.add('tut');

    this.veu = new Audio();
    this.veu.preload = 'auto';
    so.registraVeu?.(this.veu);

    /* EL PANY DE LES TECLES, en fase de CAPTURA.
       El joc i els minijocs escolten el teclat a `window`; aquí s'hi arriba
       abans i s'atura la propagació de les tecles que encara no s'han
       ensenyat. Sense això, prémer la F al segon pas obre la cartolina de la
       fitxa —un minijoc de tres fases— quan ningú no ha dit encara què és
       una fitxa. Mentre hi ha un minijoc obert no es toca res: les tecles
       són seves, i empassar-se'n una el deixaria a mitges. */
    this.tecla = (e) => {
      if (!this.viu || e.ctrlKey || e.altKey || e.metaKey) return;
      if (enMinijoc()) return;
      // ESPAI (o H) salta el tutorial sencer d'un cop, sense passos intermedis.
      if (e.code === 'KeyH' || e.code === 'Space') {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.acaba(true);
        return;
      }
      if (!TECLES_ACCIO.includes(e.code) || this.permes.has(e.code)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    addEventListener('keydown', this.tecla, true);

    this.avanca();
    this.bucle();
  }

  /* ---------------------------------------------------------------- passos */

  /** El ferit tal com el veu la nit (no la vista, que amaga el color real). */
  ferit(id) {
    return this.nit.troba(id) || {};
  }

  /** Que n'estiguis a tocar, de debò: metres de món, no mirada. */
  aProp(id, metres) {
    const f = this.ferit(id);
    const p = this.joc.motor?.camera?.position;
    if (!p || f.x == null) return false;
    return Math.hypot(f.x - p.x, f.z - p.z) <= metres;
  }

  avanca() {
    this.i += 1;
    const pas = PASSOS[this.i];
    if (!pas) return this.acaba(false);
    for (const t of pas.obre || []) this.permes.add(t);
    if (pas.mostra) this.joc.arrel.classList.add(pas.mostra);
    try {
      pas.abans?.(this);
    } catch (e) {
      console.error('[tutorial] el pas', pas.id, 'no ha pogut canviar l’hospital', e);
    }
    // El canvi es veu ARA i no d'aquí a set-cents mil·lisegons, que és el que
    // triga la vista a tornar a demanar-se: un llit que apareix mig segon
    // després de la frase que l'anuncia sembla que el joc vagi endarrerit.
    this.joc.refresca?.();
    this.pinta(pas);
  }

  pinta(pas) {
    this.elDiu.textContent = pas.diu;
    this.elTecla.textContent = pas.tecla || '';
    this.elTecla.classList.toggle('ocult', !pas.tecla);
    // La barra de temps només té sentit on el pas s'acaba sol: on hi ha una
    // cosa a fer, el que marca el pas és el jugador.
    this.retol.classList.toggle('esperant', !pas.comprova);
    this.t0 = performance.now();
    this.espera = pas.comprova ? 0 : esperaDe(pas);
    this.parla(pas);
  }

  /**
   * La veu locutada del pas.
   *
   * Són fitxers del projecte (`public/veu/tut-*.mp3`, fets amb una veu
   * neuronal catalana) i no `speechSynthesis`: el sintetitzador del navegador
   * no garanteix cap veu catalana i en molts equips llegiria això amb accent
   * castellà, o directament no diria res. Si el navegador no vol reproduir
   * res, el tutorial funciona igual: la frase sempre és a la pantalla.
   */
  parla(pas) {
    try {
      this.veu.pause();
      this.veu.currentTime = 0;
      this.veu.src = `veu/tut-${pas.id}.mp3`;
      this.veu.play().catch(() => {});
    } catch {
      /* sense àudio: queda el rètol */
    }
  }

  /* ----------------------------------------------------------------- bucle */

  /**
   * Un fotograma propi.
   *
   * No s'enganxa al bucle del joc a posta: `joc-nit.js` no ha de saber que
   * existeix cap tutorial, i així el dia que es tregui no cal desfer-hi res.
   */
  bucle() {
    if (!this.viu) return;
    requestAnimationFrame(() => this.bucle());
    const pas = PASSOS[this.i];
    if (!pas) return;

    if (pas.comprova) {
      let voltes = 0;
      // Tants passos com en tingui de complerts: si ha fet dues coses de cop
      // (curar sense mirar), no se li demana una que ja no es pot fer.
      while (PASSOS[this.i]?.comprova?.(this) && voltes++ < PASSOS.length) this.avanca();
      return;
    }

    // Pas sense acció: quan s'ha acabat la frase i s'ha complert el mínim de
    // pantalla. Si el navegador no deixa sonar res, mana el rellotge tot sol.
    // La barra diu que això avança sol i que no s'espera res d'ell.
    const k = Math.min(1, (performance.now() - this.t0) / this.espera);
    this.elTemps.style.width = `${k * 100}%`;
    if (k >= 1 && (this.veu.paused || this.veu.ended)) this.avanca();
  }

  /* ----------------------------------------------------------------- final */

  acaba(saltat) {
    if (!this.viu) return;
    this.viu = false;
    removeEventListener('keydown', this.tecla, true);
    try {
      this.veu.pause();
    } catch {
      /* res */
    }
    this.node?.remove();
    for (const c of ['tut', ...PASSOS.map((p) => p.mostra).filter(Boolean)]) {
      this.joc.arrel.classList.remove(c);
    }
    this.saltat = saltat;
    this.avisa();
  }
}

/* ------------------------------------------------------------- l'entrada */

/**
 * Juga el tutorial i torna quan s'ha acabat (o quan l'han saltat).
 *
 * Munta una partida de debò —el mateix `joc-nit.js`, el mateix motor, els
 * mateixos minijocs— amb la nit escrita a mà de més amunt al lloc del
 * servidor, i la desmunta en acabar. Qui l'ha cridat es troba el node tal
 * com l'havia deixat i pot arrencar la partida de veritat.
 *
 * @param {HTMLElement} arrel on es munta (el mateix node de la partida)
 * @param {object} opcions {rol, nom}
 * @returns {Promise<{saltat:boolean}>}
 */
export async function tutorialNit(arrel, { rol = 'direccio', nom = 'Tu' } = {}) {
  full('tutorial-nit.css');
  const nit = new NitTutorial(rol);
  const joc = await arrencaNit(arrel, { rol, nom, nitPropia: nit });
  const tut = new TutorialNit(joc, nit);
  // Ganxos de proves. `__TUT` deixa mirar en quin pas som i saltar-lo des de
  // fora; `__NIT` és el mateix ganxo que posa el menú quan arrenca la
  // partida, i s'ha de posar també aquí: el tutorial és una `JocNit` com una
  // altra, i tot el que sap jugar-se el joc des de fora (el conductor del
  // gravador, les proves) el busca per aquest nom.
  if (typeof window !== 'undefined') {
    window.__TUT = tut;
    window.__NIT = joc;
  }
  await tut.acabat;
  try {
    joc.desmunta();
  } catch (e) {
    console.error('[tutorial] desmuntant', e);
  }
  arrel.innerHTML = '';
  arrel.className = '';
  marcaFet();
  return { saltat: !!tut.saltat };
}

export default tutorialNit;
export { NitTutorial, PASSOS, llocsDe };
