/* ==========================================================================
   CODI VERMELL — la partida en primera persona
   --------------------------------------------------------------------------
   Uneix el motor 3D amb l'estat que porta el servidor i dibuixa el HUD.

   Regla que mana sobre tota la pantalla: **poc text**. Un titular de dues
   paraules i una xifra gran es llegeixen caminant; un paràgraf, no. Tot el
   que calgui llegir amb calma va a una targeta que s'obre a propòsit i que
   atura el temps de reacció del jugador, no al marge de la pantalla.

   Les tres coses que cal fer cada fase surten sempre a baix, com a tres
   icones amb el seu estat. Si no saps què fer, mires allà.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { Motor3D } from './motor3d.js';
import { Tutorial } from './tutorial.js';
import { so } from './so.js';
import * as mon from './mon.js';

const NOMS_CURTS = {
  direccio: 'DIRECCIÓ MÈDICA',
  infermeria: 'INFERMERIA',
  logistica: 'LOGÍSTICA',
  comunicacio: 'COMUNICACIÓ',
};

const COLOR_CSS = {
  direccio: '#ff4d5e',
  infermeria: '#ff8a3d',
  logistica: '#ffd23f',
  comunicacio: '#3ddc97',
};

export class Joc3D {
  /**
   * @param {HTMLElement} arrel on es munta tot
   * @param {object} api {decideix, llest, consulta, comparteix}
   */
  constructor(arrel, api) {
    this.arrel = arrel;
    this.api = api;
    this.vista = null;
    this.rol = null;
    this.motor = null;
    this.obert = null; // targeta oberta
    this.mapaGran = false;
    this.descoberts = new Set();
    this.tutorial = null;
    this.viu = false;
    this.so = so; // compartit: un sol AudioContext per a tota la partida
    this.passesFetes = 0; // mig cicle de balanceig = una passa
    this.limitTemps = null; // instant en què s'acaba la fase, per avisar-ne
    this.avisat = false;
    // El punter ja s'ha capturat alguna vegada? Només la primera anivella la
    // vista: les altres l'han de respectar (vegeu `canviLock`).
    this.jaCapturat = false;
    this.sordMirada = 0; // fins quan s'ignora el moviment del ratolí
  }

  /* ------------------------------------------------------------- muntatge */

  munta(vista, rol) {
    this.rol = rol;
    this.vista = vista;
    this.arrel.innerHTML = plantillaHUD();
    this.llenc = this.arrel.querySelector('#llenc');
    this.motor = new Motor3D(this.llenc, rol, this.so);
    this.motor.posaObjectes(mon.objectesDe(rol));

    const inici = mon.INICI[rol] || { x: 0, z: 0, gir: 0 };
    this.motor.situa(inici.x, inici.z, inici.gir);

    this.pintaMissio();
    this.arrel.querySelector('#xat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.envia(this.arrel.querySelector('#xat-text').value);
    });
    this.arrel.querySelector('#xat-obre').addEventListener('click', (e) => {
      e.stopPropagation();
      this.obreXat();
    });
    this.lligaControls();
    this.redimensiona();
    // Aquí ja hi ha hagut gest de l'usuari (el botó de començar la nit), per
    // tant el context d'àudio pot néixer despert i el brunzit dels
    // fluorescents hi és des del primer fotograma.
    this.so.desperta();
    this.so.ambient();
    this.lligaSo();
    this.pintaEstatSo();
    this.pintaEstatPunter(document.pointerLockElement === this.llenc);
    this.viu = true;
    this.bucle();
    this.actualitza(vista);

    // El tutorial només surt a la primera fase i si no s'ha fet mai. Ensenyar
    // dues vegades el mateix molesta més que no ensenyar.
    if (vista.fase?.num === 1 && !Tutorial.jaFet()) this.tutorial = new Tutorial(this);
    // La veu d'en Quim entra a la mescla pel canal de veu: així el jugador la
    // pot abaixar sense abaixar l'hospital. S'enganxa des d'aquí i no des del
    // tutorial perquè qui sap que hi ha una taula de mescla és el HUD.
    if (this.tutorial) this.so.registraVeu(this.tutorial.veu);
  }

  desmunta() {
    this.viu = false;
    this.so.aturaAmbient();
    clearTimeout(this.tempsMescla);
    this.tutorial?.node?.remove();
    this.tutorial = null;
    if (this.desllig) this.desllig();
    if (this.motor) this.motor.render.dispose();
    this.motor = null;
    document.exitPointerLock?.();
  }

  /* ------------------------------------------------------------- controls */

  lligaControls() {
    const t = (e) => {
      // Mentre s'escriu al xat, les tecles són text, no comandes: si no, dir
      // «wasd» et faria caminar i la «e» t'obriria la targeta del davant.
      if (this.escrivint) return;
      if (this.obert && e.code !== 'Escape' && !e.code.startsWith('Digit')) return;
      this.motor.tecles.add(e.code);
    };
    const amunt = (e) => this.motor.tecles.delete(e.code);

    const premut = (e) => {
      // Qualsevol tecla serveix de gest per desbloquejar l'àudio: si el
      // jugador ha entrat amb el teclat i no ha clicat enlloc, el context
      // encara està suspès i sense això no sonaria res de tota la partida.
      this.so.desperta();

      // Amb el cursor dins d'una caixa de text les tecles són text, no
      // dreceres: escrivint «informe» a la pregunta del telèfon, la N
      // silenciava el joc i la E tancava la targeta amb la pregunta a mitges.
      const escrivint = e.target instanceof HTMLInputElement;

      if (e.code === 'KeyN' && !escrivint) {
        this.so.silencia();
        this.pintaEstatSo();
        return;
      }
      // Volum amb + i −. Es mira `e.key` i no `e.code` perquè el signe més
      // viu en tecles diferents segons el teclat (i al numèric a part), i el
      // que importa és el caràcter que el jugador creu que està prement.
      if (!escrivint && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_')) {
        this.so.ajustaVolum(e.key === '+' || e.key === '=' ? 1 : -1);
        // Pujar el volum amb el so silenciat no diria res: es treu el silenci.
        if (this.so.mut && (e.key === '+' || e.key === '=')) this.so.silencia();
        this.pintaEstatSo();
        // S'ensenya la mescla una estona: veure la barra moure's és la meitat
        // de la informació, i tornar-la a plegar sola no distreu.
        this.ensenyaMescla();
        return;
      }
      // Tecles d'acció
      //
      // ESC vol dir sempre el mateix: DEIXA'M ANAR. Tanca el que hi hagi
      // obert i deixa el ratolí lliure, mai el torna a agafar. Si el tornava
      // a agafar, prémer ESC per clicar un botó del HUD no servia de res: el
      // joc et robava el punter abans que arribessis enlloc.
      if (e.code === 'Escape') {
        // El xat anava a part i quedava fora: prement T sense voler i ESC
        // després, les tecles seguien sent text (no caminaves) i el ratolí no
        // tornava mai. L'única sortida era prémer Enter, que no ho diu ningú.
        if (this.escrivint) this.tancaXat(false);
        else if (this.obert) this.tanca(false);
        else if (this.mapaGran) this.mapa(false);
        else document.exitPointerLock?.();
        return;
      }
      if (e.code === 'Tab') {
        e.preventDefault();
        this.mapa(!this.mapaGran);
        return;
      }
      if (this.obert) {
        if (escrivint) return;
        const n = Number(e.code.replace('Digit', ''));
        if (n >= 1 && n <= 9) this.triaOpcio(n - 1);
        if (e.code === 'KeyE' || e.code === 'Enter') this.tanca();
        return;
      }
      if (e.code === 'KeyE') this.interactua();
      if (e.code === 'KeyM') this.mapa(!this.mapaGran);
      if (e.code === 'KeyT' || e.code === 'Enter') {
        e.preventDefault();
        this.obreXat();
      }
      // Saltar: no serveix per a res mecànicament, però un joc en primera
      // persona on no pots saltar se sent trencat.
      if (e.code === 'Space') this.motor.salta();
    };

    const mou = (e) => {
      if (document.pointerLockElement !== this.llenc || this.obert) return;
      // Els primers mil·lisegons després d'agafar el punter no són ningú
      // girant el cap: són el cursor recol·locant-se al centre de la
      // pantalla, i el navegador ho reparteix en uns quants esdeveniments
      // petits que el llindar de sota no enxampa. Es fan orelles sordes per
      // rellotge, que és el que de debò evita entrar mirant al sostre.
      if (performance.now() < (this.sordMirada || 0)) return;
      // I un salt enorme en un sol esdeveniment tampoc: és el mateix efecte
      // quan arriba de cop.
      if (Math.abs(e.movementX) > 180 || Math.abs(e.movementY) > 180) return;
      this.motor.gir -= e.movementX * 0.0022;
      this.motor.inclinacio = Math.max(
        -1.2,
        Math.min(1.2, this.motor.inclinacio - e.movementY * 0.0022),
      );
    };

    const clic = () => {
      this.so.desperta();
      if (this.obert || this.mapaGran) return;
      this.capturaPunter();
    };

    const canviLock = () => {
      const actiu = document.pointerLockElement === this.llenc;
      this.arrel.querySelector('#clic-per-jugar')?.classList.toggle('ocult', actiu);
      this.pintaEstatPunter(actiu);
      if (!actiu) this.motor.tecles.clear();
      if (actiu) {
        // AQUÍ HI HAVIA EL «CADA VEGADA QUE ENTRO EN UNA SALA ES REINICIA».
        //
        // Hi havia un `this.motor.inclinacio = 0` sense condicions, posat per
        // evitar que el salt del cursor en capturar el punter et deixés
        // mirant al sostre. El problema és que el punter es torna a capturar
        // CADA VEGADA que es tanca una targeta —i entrar en una sala és anar
        // a obrir-hi alguna cosa—, de manera que cada cop que feies la teva
        // feina la vista et queia de cop a l'horitzó i semblava que el joc es
        // reiniciés. Ara el salt es resol on toca (ignorant el moviment just
        // després de capturar, a `mou`) i la vista només s'anivella la
        // primera vegada, que és quan el jugador encara no ha mirat enlloc.
        if (!this.jaCapturat) {
          this.jaCapturat = true;
          this.motor.inclinacio = 0;
        }
        this.sordMirada = performance.now() + 140;
      }
    };

    addEventListener('keydown', t);
    addEventListener('keydown', premut);
    addEventListener('keyup', amunt);
    addEventListener('mousemove', mou);
    addEventListener('resize', () => this.redimensiona());
    // El clic s'escolta a tota l'arrel, no només al canvas.
    //
    // El cartell «Clica per jugar» cobreix la pantalla sencera per sobre del
    // canvas, així que el clic queia sempre damunt del cartell i mai arribava
    // al `requestPointerLock`: el joc es quedava sense poder-se moure. No ho
    // va veure cap prova perquè totes amagaven el cartell i simulaven el
    // bloqueig del punter; provaven la mecànica, no la porta d'entrada.
    this.arrel.addEventListener('click', (e) => {
      // El ratolí només el torna a agafar el joc si cliques LA IMATGE.
      //
      // Abans el capturava qualsevol clic a la pantalla, i això feia que
      // prement ESC per poder clicar una cosa, el primer clic se l'empassés
      // el joc i tornessis a quedar atrapat. Ara els botons, el mapa i el
      // xat es cliquen com en qualsevol pàgina, i per tornar a moure't
      // cliques l'hospital.
      if (e.target !== this.llenc) return;
      clic();
    });
    document.addEventListener('pointerlockchange', canviLock);

    this.desllig = () => {
      removeEventListener('keydown', t);
      removeEventListener('keydown', premut);
      removeEventListener('keyup', amunt);
      removeEventListener('mousemove', mou);
      document.removeEventListener('pointerlockchange', canviLock);
    };
  }

  redimensiona() {
    if (!this.motor) return;
    this.motor.mida(innerWidth, innerHeight);
  }

  /* ---------------------------------------------------------------- bucle */

  bucle() {
    if (!this.viu) return;
    requestAnimationFrame(() => this.bucle());
    this.motor.pas(!!this.obert || this.mapaGran || document.pointerLockElement !== this.llenc);
    // L'oient va on va la càmera. Es refresca a cada fotograma perquè la
    // panoràmica d'un efecte es calcula amb la posició de l'instant en què es
    // dispara: amb un oient actualitzat de tant en tant, girar-se mentre
    // camines no canviaria de quin costat et sonen les coses.
    const ull = this.motor.camera.position;
    this.so.escolta(ull.x, ull.z, this.motor.gir);
    this.sonaCaminar();
    this.sonaUrgencia();
    this.pintaMira();
    this.pintaEtiquetes();
    this.pintaRetolSala();
    this.pintaBruixola();
    this.tutorial?.passa();
    if (this.mapaGran || this.tic % 10 === 0) this.pintaMapa();
    this.tic = (this.tic || 0) + 1;
  }

  /* ------------------------------------------------------------------- so */

  /**
   * Les passes surten del balanceig de la càmera, no d'un temporitzador
   * propi: `passeig` només avança quan el jugador es mou de debò i el peu
   * toca terra cada mig cicle. Lligant-ho al comptador del motor, el so i el
   * capcineig no es poden desacompassar ni quan baixen els fotogrames.
   */
  sonaCaminar() {
    // `passeig` no existeix fins al primer fotograma de moviment i un NaN aquí
    // dispararia una passa a cada fotograma per sempre més.
    const mitjosCicles = Math.floor((this.motor.passeig || 0) / Math.PI + 0.5);
    if (mitjosCicles === this.passesFetes) return;
    this.passesFetes = mitjosCicles;
    this.so.passa();
  }

  /**
   * L'avís dels últims vint segons.
   *
   * El cronòmetre que arriba del servidor és una xifra d'un instant, i el
   * HUD només es repinta quan canvia alguna cosa estructural: esperar que
   * `actualitza()` vegi passar el segon 20 no funcionaria. Es compta aquí,
   * des de l'instant límit que s'ha desat a cada refresc.
   */
  sonaUrgencia() {
    if (this.avisat || !this.limitTemps) return;
    if (this.limitTemps - performance.now() > 20000) return;
    this.avisat = true;
    this.so.avis();
  }

  /**
   * Lliga el control de so del HUD.
   *
   * Els lliscants no van dins de `lligaControls()` perquè viuen al HUD, que es
   * torna a dibuixar a cada fase: els seus escoltadors moren amb el node i no
   * s'han de desfer a mà. Les tecles, en canvi, pengen de la finestra i sí.
   */
  lligaSo() {
    const control = this.arrel.querySelector('#so-control');
    if (!control) return;
    // El botó plega i desplega. Mentre el punter està bloquejat no hi ha
    // cursor per arrossegar res, per això el teclat ha de poder-ho tot.
    control.querySelector('#so-boto').onclick = (e) => {
      e.stopPropagation(); // si no, el clic arriba a l'arrel i torna a agafar el punter
      control.classList.toggle('plegat');
    };
    for (const canal of ['general', 'efectes', 'ambient', 'veu']) {
      const lliscant = control.querySelector(`#vol-${canal}`);
      lliscant.value = String(Math.round(this.so.volums[canal] * 100));
      lliscant.oninput = () => {
        this.so.desperta(); // tocar el lliscant ja és el gest que desbloqueja l'àudio
        this.so.posaVolum(canal, Number(lliscant.value) / 100);
        this.pintaEstatSo();
      };
      // Un lliscant amb el focus es menja les fletxes i la barra d'espai: amb
      // el valor ja posat, el teclat ha de tornar al joc.
      lliscant.onchange = () => lliscant.blur();
    }
    control.addEventListener('click', (e) => e.stopPropagation());
  }

  /** Desplega la mescla un moment (la fan servir les tecles + i −). */
  ensenyaMescla() {
    const control = this.arrel.querySelector('#so-control');
    if (!control) return;
    control.classList.remove('plegat');
    clearTimeout(this.tempsMescla);
    this.tempsMescla = setTimeout(() => control.classList.add('plegat'), 2200);
  }

  /**
   * El HUD ha de dir en quin estat està el so, no només quina tecla el toca.
   * Tres barretes fan de vúmetre del volum general: es llegeix de cua d'ull
   * sense haver de desplegar res.
   */
  pintaEstatSo() {
    const v = this.so.mut ? 0 : this.so.volums.general;
    const estat = this.arrel.querySelector('#so-estat');
    if (estat) estat.textContent = this.so.mut ? 'mut' : `${Math.round(v * 100)}%`;
    const icona = this.arrel.querySelector('#so-icona');
    if (icona) {
      const barres = v <= 0.001 ? 0 : v < 0.34 ? 1 : v < 0.67 ? 2 : 3;
      icona.textContent = '▮'.repeat(barres) + '▯'.repeat(3 - barres);
    }
    const lliscant = this.arrel.querySelector('#vol-general');
    if (lliscant) lliscant.value = String(Math.round(this.so.volums.general * 100));
    this.arrel.querySelector('#so-control')?.classList.toggle('mut', this.so.mut);
  }

  /* ------------------------------------------------------------ interacció */

  interactua() {
    const d = this.motor.davant;
    if (!d) return;
    if (d.mena === 'porta') {
      // La porta la fa sonar el motor, que és qui sap si s'obre o es tanca,
      // però no té per què saber res de panoràmiques. Se li deixa dit d'on ve
      // el so just abans; la pista caduca sola si la porta no arriba a sonar.
      this.so.desDe(d.dades);
      this.motor.accionaPorta(d.dades);
      return;
    }
    this.obre(d.dades);
  }

  obre(o) {
    this.obert = o;
    // Llegir-ho ÉS descobrir-ho. Abans això passava a `triaOpcio`, però una
    // targeta d'informació no té cap opció per triar: s'obria, es llegia, es
    // tancava, i el joc no se n'assabentava. Resultat: no es podia compartir
    // res perquè oficialment no havies vist res.
    if (o.tipus === 'privat' && !this.descoberts.has(o.id)) {
      this.descoberts.add(o.id);
      this.motor.marca(o.id, true);
      this.so.descobreix();
    } else {
      this.so.obre();
    }
    document.exitPointerLock?.();
    const caixa = this.arrel.querySelector('#targeta');
    caixa.innerHTML = this.contingutTargeta(o);
    caixa.classList.remove('ocult');
    caixa.querySelectorAll('[data-opcio]').forEach((b) => {
      b.onclick = () => this.triaOpcio(Number(b.dataset.opcio));
    });
    caixa.querySelector('#tanca-targeta')?.addEventListener('click', () => this.tanca());
    caixa.querySelector('#confirma-fase')?.addEventListener('click', async () => {
      caixa.querySelector('#confirma-fase').disabled = true;
      this.so.confirma();
      await this.api.llest();
      this.tanca();
    });
    const camp = caixa.querySelector('#pregunta-pnj');
    if (camp) {
      camp.focus();
      caixa.querySelector('#truca')?.addEventListener('click', async () => {
        const q = camp.value.trim();
        if (!q) return;
        caixa.querySelector('#truca').disabled = true;
        // El timbre sona des de l'aparell: és l'objecte que s'ha obert.
        this.so.telefon(o);
        await this.api.consulta(q);
        this.tanca();
      });
    }
  }

  /**
   * Tanca la targeta.
   *
   * `recuperaPunter` distingeix dues intencions que semblaven la mateixa: qui
   * tria una opció o prem E vol tornar a caminar (sí), i qui prem ESC vol el
   * ratolí lliure per clicar coses (no). Abans sempre es recuperava, i ESC
   * no alliberava res.
   */
  tanca(recuperaPunter = true) {
    this.obert = null;
    this.so.tanca();
    this.arrel.querySelector('#targeta')?.classList.add('ocult');
    if (recuperaPunter) this.capturaPunter();
  }

  async triaOpcio(i) {
    const o = this.obert;
    if (!o) return;
    const f = this.vista?.fase;
    if (!f) return;

    const falla = (motiu) => {
      this.so.error();
      const c = this.arrel.querySelector('#targeta');
      if (c) c.insertAdjacentHTML('beforeend', `<div class="avis-privat">${esc(motiu)}</div>`);
    };

    if (o.tipus === 'votacio') {
      if (!f.opcions?.[i]) return falla('Aquesta opció no existeix.');
      this.so.confirma();
      await this.api.decideix({ vot: f.opcions[i].id });
      this.tanca();
    } else if (o.tipus === 'accio') {
      if (!f.accions?.[i]) return falla('Aquesta acció no existeix per al teu càrrec.');
      this.so.confirma();
      await this.api.decideix({ accio: f.accions[i].id });
      this.tanca();
    } else if (o.tipus === 'habilitat') {
      const h = this.vista?.habilitat;
      if (!h || h.usada) return falla('Ja l’has fet servir aquesta nit.');
      if (!h.disponible) return falla(h.caduca ? `Només fins a la fase ${h.caduca}.` : 'Ara no toca.');
      const r = await this.api.habilitat?.();
      if (r?.error) return falla(r.error);
      this.so.confirma();
      // Si la habilitat ha ensenyat alguna cosa, s'ha de dir: si no, el
      // jugador la fa servir i no sap què ha comprat.
      if (r?.fet_revelat) this.avisa(`Has fet pública una dada teva: ${r.fet_revelat}`);
      else if (typeof r?.falta_informacio === 'number') {
        this.avisa(
          r.falta_informacio
            ? `${r.falta_informacio} dada(es) que ningú no ha dit encara peten aquesta fase.`
            : 'Tot el que importa ara ja està sobre la taula.',
        );
      }
      this.tanca();
    } else if (o.tipus === 'compartir') {
      const privats = mon.privatsDe(this.rol);
      const fet = privats[i];
      if (!fet) return falla('Això no és teu.');
      if (!this.descoberts.has(fet.id)) return falla('Primer has d’anar a veure-ho.');
      const actual = new Set(this.vista.la_meva_eleccio?.comparteix || []);
      if (actual.has(fet.fet)) return;
      actual.add(fet.fet);
      this.so.confirma();
      await this.api.decideix({ comparteix: [...actual] });
      this.tanca();
    }
  }

  /**
   * Un avís curt al mig de la pantalla. Dura poc i no tapa res: és per dir
   * el que acaba de passar quan el resultat no es veu enlloc.
   */
  avisa(text) {
    const f = this.arrel.querySelector('#flaix');
    if (!f) return;
    f.textContent = text;
    f.classList.remove('ocult');
    clearTimeout(this._flaix);
    this._flaix = setTimeout(() => f.classList.add('ocult'), 5200);
  }

  /** La teva habilitat, sempre a la vista: quina és, on és i si la tens. */
  pintaHabilitat() {
    const el = this.arrel.querySelector('#la-meva-habilitat');
    const h = this.vista?.habilitat;
    if (!el || !h) return;
    // Només es veu quan de debò la pots fer servir ara. Una barra permanent
    // amb una cosa que no toca és una cosa més a la pantalla i prou.
    // L'ORDRE IMPORTA: primer «ja feta», després amagar.
    //
    // Aquest `return` anava abans que res, de manera que en gastar
    // l'habilitat (`disponible` passa a fals) el rètol s'amagava amb el text
    // VELL a dins, encara dient «POTS». Qui el tornés a mirar —o qualsevol
    // prova que en llegís el contingut— hi trobava una cosa que ja no era
    // veritat.
    if (h.usada) {
      el.classList.remove('ocult');
      el.className = 'hab-feta';
      el.innerHTML = `<b>JA FETA</b>
      <span>${esc(h.nom)}</span>
      <i>ja feta aquesta nit</i>`;
      return;
    }
    if (!h.disponible) {
      el.classList.add('ocult');
      return;
    }
    el.classList.remove('ocult');
    const sala = mon.SALES?.find((x) => x.id === h.on);
    const estat = h.usada ? 'feta' : h.disponible ? 'llesta' : 'espera';
    el.className = `hab-${estat}`;
    // La dificultat va aquí i no a una cantonada: és el que explica per què
    // els companys t'expliquen coses o se les guarden.
    const dif = this.vista?.dificultat;
    const nivell = { facil: 'Companys que t’ajuden', normal: 'Cadascú mira pel seu', dificil: 'Se’n guarden coses' }[dif];
    // QUAN JA L'HAS FETA, HO HA DE DIR.
    //
    // Abans el rètol deia «POTS» sempre, tant si la tenies per gastar com si
    // ja l'havies feta servir: que era d'una manera o de l'altra només es
    // notava en una classe de CSS, que no es llegeix. O sigui que la
    // pantalla t'oferia una cosa que ja no podies fer, i t'hi acostaves per
    // res.
    el.innerHTML = `<b>POTS</b>
      <span>${esc(h.nom)}</span>
      <i>${esc(sala?.curt || sala?.nom || h.on)}</i>`;
  }

  /* --------------------------------------------------------- estat del joc */

  actualitza(vista) {
    this.vista = vista;
    if (!this.motor) return;
    const f = vista.fase;
    const meu = vista.la_meva_eleccio || {};

    // Es converteix el cronòmetre del servidor en un instant límit propi, que
    // és el que fa servir `sonaUrgencia()`. Quan en queden més de vint vol dir
    // que s'ha obert una fase nova: cal tornar a armar l'avís.
    if (vista.segons_restants == null) {
      this.limitTemps = null;
    } else {
      this.limitTemps = performance.now() + vista.segons_restants * 1000;
      if (vista.segons_restants > 20) this.avisat = false;
    }

    // Els fanalets s'apaguen a mesura que vas fent coses.
    for (const o of mon.objectesDe(this.rol)) {
      let fet = false;
      if (o.tipus === 'privat') fet = this.descoberts.has(o.id);
      else if (o.tipus === 'votacio') fet = !!meu.vot;
      else if (o.tipus === 'accio') fet = !!meu.accio;
      else if (o.tipus === 'llest') fet = !!meu.llest;
      this.motor.marca(o.id, fet);
    }

    const $ = (s) => this.arrel.querySelector(s);
    if ($('#hora')) $('#hora').textContent = vista.estat.hora;
    if ($('#fase')) $('#fase').textContent = `${f ? f.codi : ''}`;
    if ($('#fase-num')) $('#fase-num').textContent = f ? `${f.num}/${vista.total_fases}` : '';
    if ($('#crono')) {
      const s = vista.segons_restants;
      $('#crono').textContent =
        s == null ? '--:--' : `${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      $('#crono').classList.toggle('urgent', s != null && s <= 20);
    }

    // UNA SOLA COSA A FER, la d'ara.
    //
    // Abans hi havia la llista de les tres feines, la barra de la habilitat,
    // sis indicadors, l'objectiu privat, el xat i el minimapa a la vegada:
    // massa coses a la pantalla per saber què toca. Ara es diu una cosa, la
    // següent, i quan està feta es diu la següent.
    const privatsPendents = mon.privatsDe(this.rol).filter((p) => !this.descoberts.has(p.id));
    let ara;
    if (privatsPendents.length) {
      const seguent = privatsPendents[0];
      const sala = mon.SALES.find((x) => x.id === seguent.sala);
      ara = {
        // 25 caràcters i no 32: la regla del HUD és que res passi de 30, i hi
        // ha una prova que ho comprova. Amb «Ves a» al davant la frase se
        // saltava el límit sense dir res de més.
        que: `Mira el que només saps tu`,
        on: sala?.curt || sala?.nom || '',
        fetes: mon.privatsDe(this.rol).length - privatsPendents.length,
        total: mon.privatsDe(this.rol).length,
      };
    } else if (!meu.vot) {
      ara = { que: 'Voteu què fa l’equip', on: 'COORDINACIÓ' };
    } else if (!meu.accio) {
      const acc = mon.objectesDe(this.rol).find((o) => o.tipus === 'accio');
      const sala = mon.SALES.find((x) => x.id === acc?.sala);
      ara = { que: 'Fes la teva feina', on: sala?.curt || sala?.nom || '' };
    } else if (!meu.llest) {
      ara = { que: 'Confirma que has acabat', on: 'COORDINACIÓ' };
    } else {
      ara = { que: 'Fet. S’espera la resta de l’equip', on: '' };
    }

    const cont = $('#tasques');
    if (cont) {
      cont.innerHTML = `
        <div class="ara ${ara.on ? '' : 'esperant'}">
          <b>${esc(ara.que)}</b>
          ${ara.on ? `<i>${esc(ara.on)}</i>` : ''}
          ${ara.total ? `<u>${ara.fetes}/${ara.total}</u>` : ''}
        </div>`;
    }

    // UN SOL NÚMERO: com va la nit.
    //
    // N'hi havia sis a dalt a la dreta (ferits, morts, equip, material, fama,
    // confiança). Cada un volia dir una cosa i ningú se'ls mirava tots: el
    // resultat era «mil números» i cap idea de si anaves bé. Ara n'hi ha un
    // de sol, amb una paraula i un color. El detall és a la pantalla de
    // resolució, que és on toca aturar-se a llegir.
    const ind = $('#indicadors');
    if (ind) {
      const e = vista.estat;
      // La mateixa nota que es veurà al final, perquè el que mires mentre
      // jugues sigui exactament allò pel que et jutgen.
      const vides = Math.max(0, Math.min(100, 100 - e.morts * 22 - Math.max(0, e.critics - 8) * 3));
      const nota = Math.round(
        vides * 0.4 + e.equip * 0.18 + e.estoc * 0.12 + e.reputacio * 0.18 + e.confianca * 0.12,
      );
      const mots = [
        [30, 'La nit se us en va', 'molt-mal'],
        [50, 'Va malament', 'mal'],
        [68, 'Aguanteu', 'regular'],
        [100, 'Va bé', 'be'],
      ];
      const [, mot, classe] = mots.find(([t]) => nota <= t) || mots[mots.length - 1];
      const abans = this.notaAnterior;
      const fletxa = abans == null || nota === abans ? '' : nota > abans ? '▲' : '▼';
      this.notaAnterior = nota;
      ind.innerHTML = `
        <div class="nit ${classe}">
          <span class="nit-nom">COM VA LA NIT</span>
          <b class="nit-mot">${esc(mot)} ${fletxa}</b>
          <span class="nit-barra"><i style="width:${Math.max(3, nota)}%"></i></span>
        </div>`;
    }

    this.pintaXat(vista);
    this.pintaObjectiuPrivat(vista);
    if (this.tutorial) this.tutorial.comprova(this);
  }

  /* ------------------------------------------------------------- targetes */

  contingutTargeta(o) {
    const f = this.vista?.fase;
    const meu = this.vista?.la_meva_eleccio || {};
    const color = o.rol ? COLOR_CSS[o.rol] : '#dde8e4';
    const cap = `<header style="border-color:${color}"><span style="color:${color}">${o.icona || '●'}</span> ${esc(o.nom)}</header>`;
    const peu = `<footer>ESC per tancar</footer>`;

    if (o.tipus === 'privat' || o.tipus === 'public') {
      return `${cap}
        <div class="gran" style="color:${color}">${esc(o.dada || '')}</div>
        <div class="titular">${esc(o.titular || '')}</div>
        <p>${esc(o.detall || '')}</p>
        ${o.tipus === 'privat' ? `<div class="avis-privat">Només tu ho saps.</div>` : ''}
        ${peu}`;
    }

    if (o.tipus === 'votacio') {
      if (!f) return `${cap}<p>Encara no hi ha res a votar.</p>${peu}`;
      return `${cap}
        <div class="pregunta">${esc(f.pregunta)}</div>
        <ol class="opcions3d">
          ${f.opcions
            .map(
              (op, i) =>
                `<li><button data-opcio="${i}" class="${meu.vot === op.id ? 'triada' : ''}">
                   <kbd>${i + 1}</kbd><span>${esc(op.curt || op.etiqueta)}</span>
                 </button></li>`,
            )
            .join('')}
        </ol>${peu}`;
    }

    if (o.tipus === 'accio') {
      if (!f) return `${cap}<p>Encara no hi ha res a fer.</p>${peu}`;
      return `${cap}
        <div class="pregunta">Què fas tu?</div>
        <ol class="opcions3d">
          ${f.accions
            .map(
              (a, i) =>
                `<li><button data-opcio="${i}" class="${meu.accio === a.id ? 'triada' : ''}">
                   <kbd>${i + 1}</kbd><span>${esc(a.curt || a.etiqueta)}</span>
                 </button></li>`,
            )
            .join('')}
        </ol>${peu}`;
    }

    if (o.tipus === 'habilitat') {
      const h = this.vista?.habilitat;
      if (!h) return `${cap}<p>${esc(o.detall || '')}</p>${peu}`;
      if (h.usada) {
        return `${cap}
          <div class="pregunta">${esc(h.nom)}</div>
          <p>Ja l’has fet servir aquesta nit.</p>${peu}`;
      }
      if (!h.disponible) {
        return `${cap}
          <div class="pregunta">${esc(h.nom)}</div>
          <p>${esc(h.descripcio)}</p>
          <div class="avis-privat">${h.caduca ? `Només fins a la fase ${h.caduca}.` : 'Ara no toca.'}</div>
          ${peu}`;
      }
      return `${cap}
        <div class="pregunta">${esc(h.nom)}</div>
        <p>${esc(h.descripcio)}</p>
        <ol class="opcions3d">
          <li><button data-opcio="0"><kbd>1</kbd><span>${esc(h.verb)} — ara</span></button></li>
        </ol>
        <div class="avis-privat">${esc(h.preu)}</div>
        ${peu}`;
    }

    if (o.tipus === 'compartir') {
      const privats = mon.privatsDe(this.rol);
      const ja = new Set(meu.comparteix || []);
      return `${cap}
        <div class="pregunta">Què poses sobre la taula?</div>
        <ol class="opcions3d">
          ${privats
            .map((p, i) => {
              const vist = this.descoberts.has(p.id);
              const compartit = ja.has(p.fet);
              return `<li><button data-opcio="${i}" class="${compartit ? 'triada' : ''}" ${!vist || compartit ? 'disabled' : ''}>
                 <kbd>${i + 1}</kbd>
                 <span>${vist ? esc(p.titular || p.nom) + ' — ' + esc(p.dada || '') : 'Encara no ho has vist'}</span>
               </button></li>`;
            })
            .join('')}
        </ol>
        <div class="avis-privat">No es pot retirar.</div>
        ${peu}`;
    }

    if (o.tipus === 'telefon') {
      const c = this.vista?.jo?.consultes || [];
      const ultima = c[c.length - 1];
      return `${cap}
        <div class="pregunta">Central de Coordinació · Carme Rigau</div>
        ${ultima ? `<div class="resposta-pnj"><b>${esc(ultima.pregunta)}</b><p>${esc(ultima.resposta)}</p></div>` : '<p>Digues, que tinc cinc centres oberts.</p>'}
        <input id="pregunta-pnj" type="text" placeholder="Pregunta-li…" maxlength="200" />
        <button id="truca" class="boto3d">Trucar</button>
        ${peu}`;
    }

    if (o.tipus === 'estat') {
      const e = this.vista.estat;
      return `${cap}
        <div class="graella-estat">
          ${[
            ['Pacients crítics', e.critics],
            ['Defuncions', e.morts],
            ['Equip', e.equip],
            ['Recursos', e.estoc],
            ['Reputació', e.reputacio],
            ['Confiança', e.confianca],
          ]
            .map(([n, v]) => `<div><b>${v}</b><span>${n}</span></div>`)
            .join('')}
        </div>${peu}`;
    }

    if (o.tipus === 'llest') {
      const falta = !meu.vot ? 'Et falta votar.' : !meu.accio ? 'Et falta la teva acció.' : null;
      const quants = Object.values(this.vista.jugadors || {}).filter((j) => j.llest).length;
      return `${cap}
        ${falta ? `<div class="avis-privat">${falta}</div>` : ''}
        <div class="gran" style="color:#3ddc97">${quants}/4</div>
        <div class="titular">han confirmat</div>
        <button class="boto3d" id="confirma-fase" ${falta ? 'disabled' : ''}>
          ${meu.llest ? 'Esperant la resta…' : 'Confirmar'}
        </button>${peu}`;
    }

    return `${cap}<p>${esc(o.detall || '')}</p>${peu}`;
  }

  /* ---------------------------------------------------------- mira i mapa */

  pintaMira() {
    const d = this.motor?.davant;
    const cap = this.arrel.querySelector('#accio');
    if (!cap) return;
    if (!d) {
      cap.classList.add('ocult');
      return;
    }
    cap.classList.remove('ocult');
    if (d.mena === 'porta') {
      cap.innerHTML = `<kbd>E</kbd> ${d.dades.oberta ? 'Tancar' : 'Obrir'}`;
    } else {
      const o = d.dades;
      const fet = this.motor.objectes.get(o.id)?.fet;
      cap.innerHTML = `<kbd>E</kbd> <b style="color:${o.rol ? COLOR_CSS[o.rol] : '#dde8e4'}">${esc(o.nom)}</b>${fet ? ' <i>✓</i>' : ''}`;
    }
  }

  /**
   * La targeta que surt en entrar: qui ets i què has de fer.
   *
   * Sense això el joc comença amb un passadís i prou, i no se sap ni qui ets
   * ni per on començar. Tres línies i un botó: el que has de fer, en quin
   * ordre i a quina sala. La resta ja ho explica en Quim pel camí.
   */
  pintaMissio() {
    const cap = this.arrel.querySelector('#missio');
    if (!cap) return;
    const privats = mon.privatsDe(this.rol);
    const accio = mon.objectesDe(this.rol).find((o) => o.tipus === 'accio');
    const sala = (id) => mon.SALES.find((s) => s.id === id)?.curt || 'el passadís';

    this.arrel.querySelector('#missio-rol').textContent = NOMS_CURTS[this.rol] || '';
    this.arrel.querySelector('#missio-rol').style.color = COLOR_CSS[this.rol] || '#fff';
    this.arrel.querySelector('#missio-llista').innerHTML = [
      [`Mira les teves ${privats.length} coses`, sala(privats[0]?.sala)],
      ['Vota a la pissarra', 'COORDINACIÓ'],
      ['Fes la teva acció', sala(accio?.sala)],
      ['Confirma la fase', 'COORDINACIÓ'],
    ]
      .map(([que, on]) => `<li><b>${esc(que)}</b><i>${esc(on)}</i></li>`)
      .join('');

    this.arrel.querySelector('#missio-ok').onclick = () => {
      cap.remove();
      this.arrel.querySelector('#clic-per-jugar')?.classList.remove('ocult');
      this.capturaPunter();
      this.so.desperta();
    };
  }

  /**
   * Noms flotants a sobre de cada cosa, projectats del 3D al 2D.
   *
   * Es fan en HTML i no amb textures dins de l'escena per dues raons: el text
   * queda nítid a qualsevol resolució, i no cal generar ni mantenir cap
   * imatge. La projecció és la mateixa que fa la càmera, així que l'etiqueta
   * sempre cau just on és l'objecte.
   *
   * Sense això, un hospital ple de mobles és un hospital ple de mobles: no
   * saps quin és el congelador que has d'obrir fins que no t'hi plantes al
   * davant. Amb el nom a sobre, s'entén des de l'altra punta de la sala.
   */
  pintaEtiquetes() {
    const cap = this.arrel.querySelector('#etiquetes');
    if (!cap || !this.motor) return;

    if (!this.nodesEtiqueta) {
      this.nodesEtiqueta = new Map();
      for (const { dades } of this.motor.objectes.values()) {
        const d = document.createElement('div');
        d.className = 'etiqueta-3d';
        d.style.setProperty('--c', dades.rol ? COLOR_CSS[dades.rol] : '#9fb4ae');
        d.innerHTML = `<i>${dades.icona || '●'}</i><b>${esc(dades.nom)}</b>`;
        cap.appendChild(d);
        this.nodesEtiqueta.set(dades.id, d);
      }
    }

    const c = this.motor.camera;
    const mirada = { x: -Math.sin(this.motor.gir), z: -Math.cos(this.motor.gir) };
    for (const [id, node] of this.nodesEtiqueta) {
      const o = this.motor.objectes.get(id);
      if (!o) continue;
      const dx = o.dades.x - c.position.x;
      const dz = o.dades.z - c.position.z;
      const dist = Math.hypot(dx, dz);
      // Darrere de la càmera o massa lluny: fora. Si no, la pantalla
      // s'ompliria d'etiquetes de l'altra punta de l'hospital.
      const davant = (dx * mirada.x + dz * mirada.z) / (dist || 1);
      if (dist > 26 || davant < 0.35) {
        node.style.display = 'none';
        continue;
      }
      this.punt3d = this.punt3d || new THREE.Vector3();
      this.punt3d.set(o.dades.x, 2.35, o.dades.z);
      this.punt3d.project(c);
      if (this.punt3d.z > 1) {
        node.style.display = 'none';
        continue;
      }
      node.style.display = '';
      node.style.left = `${((this.punt3d.x + 1) / 2) * 100}%`;
      node.style.top = `${((1 - this.punt3d.y) / 2) * 100}%`;
      // Com més lluny, més discreta: així la que tens a tocar destaca.
      node.style.opacity = String(Math.max(0.3, 1 - dist / 30));
      node.classList.toggle('feta', !!o.fet);
      node.classList.toggle('a-prop', dist < 5);
    }
  }

  /* --------------------------------------------------------------- xat */

  /**
   * El xat amb els altres tres càrrecs.
   *
   * Això no és un extra: el joc ÉS parlar. Tot el disseny va de decidir junts
   * amb informació diferent, i sense un lloc on dir-se les coses l'asimetria
   * deixa de ser una tensió i només és un impediment. Hi faltava, i sense
   * això la partida no es pot jugar de debò.
   *
   * Sempre és obert —pots dir el que vulguis quan vulguis— però el joc avisa
   * quan toca de debò: quan ja has vist les teves coses i encara no heu votat.
   */
  obreXat() {
    // Si hi havia una targeta o el mapa oberts, es tanquen: voler parlar és
    // una intenció clara i no ha de fallar en silenci perquè tinguessis una
    // altra cosa oberta.
    // Sense el `false`, tancar la targeta tornava a demanar el punter just
    // abans d'alliberar-lo per escriure: un parpelleig de captura per a res.
    if (this.obert) this.tanca(false);
    if (this.mapaGran) this.mapa(false);
    this.escrivint = true;
    this.motor.tecles.clear();
    document.exitPointerLock?.();
    const caixa = this.arrel.querySelector('#xat');
    caixa.classList.add('actiu');
    this.arrel.querySelector('#xat-text').focus();
  }

  /**
   * Diu si el ratolí el té el joc o el té el jugador.
   *
   * Amb el punter capturat no hi ha cursor a la pantalla, i sense cursor no
   * hi ha manera de saber si un clic anirà a parar a un botó o al joc: el
   * jugador prova de clicar el xat, no passa res, i no entén per què. Això ho
   * diu en una línia, sempre visible, amb la tecla que ho canvia.
   */
  pintaEstatPunter(capturat) {
    const e = this.arrel.querySelector('#estat-punter');
    if (!e) return;
    e.classList.toggle('lliure', !capturat);
    e.innerHTML = capturat
      ? '<i>●</i> Ratolí al joc <kbd>ESC</kbd> per alliberar-lo'
      : '<i>○</i> Ratolí lliure <b>clica la imatge per jugar</b>';
  }

  /** Captura el punter sense que una excepció talli qui ho demana. */
  capturaPunter() {
    try {
      const r = this.llenc?.requestPointerLock?.();
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch {
      // Sense gest de l'usuari o sense focus el navegador s'hi nega. No és
      // cap problema: es tornarà a provar al següent clic.
    }
  }

  /** Tanca el xat. Vegeu `tanca()` per al perquè de `recuperaPunter`. */
  tancaXat(recuperaPunter = true) {
    this.escrivint = false;
    this.arrel.querySelector('#xat')?.classList.remove('actiu');
    const camp = this.arrel.querySelector('#xat-text');
    if (camp) {
      camp.value = '';
      // Sense treure-li el focus explícitament, el camp es queda escoltant
      // encara que el formulari s'hagi amagat i les tecles continuen sent
      // text: caminaves prement W i no es movia res.
      camp.blur();
    }
    if (recuperaPunter) this.capturaPunter();
  }

  async envia(text) {
    const net = text.trim();
    this.tancaXat();
    if (!net) return;
    await this.api.parla(net);
  }

  /** Pinta els últims missatges i l'avís de quan toca parlar. */
  pintaXat(vista) {
    const caixa = this.arrel.querySelector('#xat-missatges');
    if (!caixa) return;
    const msg = vista.xat || [];
    if (msg.length !== this.xatVistos) {
      this.xatVistos = msg.length;
      caixa.innerHTML = msg
        .slice(-6)
        .map(
          (m) =>
            `<div class="xat-linia" data-t="${m.triatge}">
               <b>${esc((m.nom || m.carrec).split(' ')[0])}</b>
               <span>${esc(m.text)}</span>
             </div>`,
        )
        .join('');
      caixa.scrollTop = caixa.scrollHeight;
      // Un missatge nou d'algú altre fa pampallugues: estàs caminant i no
      // mires el racó del xat.
      if (msg.length && msg[msg.length - 1].rol !== this.rol) {
        this.arrel.querySelector('#xat')?.classList.add('nou');
        clearTimeout(this.tempsXatNou);
        this.tempsXatNou = setTimeout(
          () => this.arrel.querySelector('#xat')?.classList.remove('nou'),
          2600,
        );
      }
    }

    this.pintaHabilitat();

    // Quan toca parlar: ja has vist les teves coses i encara no heu votat.
    const meu = vista.la_meva_eleccio || {};
    const totVist = mon.privatsDe(this.rol).every((p) => this.descoberts.has(p.id));
    const toca = totVist && !meu.vot;
    const avis = this.arrel.querySelector('#xat-moment');
    if (avis) {
      avis.classList.toggle('ocult', !toca);
      if (toca) avis.textContent = 'Ara toca parlar-ne';
    }
  }

  /**
   * El teu objectiu privat, sempre a la vista.
   *
   * Si no es veu, ocultar informació no té cap sentit: no saps què hi guanyes
   * ni què hi perds. Va a la pantalla amb el «per què» al costat, perquè la
   * decisió de callar sigui una decisió i no un descuit.
   */
  pintaObjectiuPrivat(vista) {
    const cap = this.arrel.querySelector('#el-meu-objectiu');
    if (!cap || !vista.jo) return;
    if (this.objectiuPintat) return;
    this.objectiuPintat = true;
    cap.style.setProperty('--c', COLOR_CSS[this.rol] || '#fff');
    // La primera frase i prou.
    //
    // L'objectiu sencer són quatre línies amb el perquè i el context; a la
    // pantalla, mentre camines, això és un mur de lletra que ningú llegeix.
    // El text complet continua a la targeta de missió del començament.
    const sencer = String(vista.jo.objectiu_privat || '');
    const curt = (sencer.split('. ')[0] || sencer).replace(/\.$/, '');
    this.arrel.querySelector('#objectiu-privat').textContent = curt;
    this.arrel.querySelector('#objectiu-perque').textContent = 'Dir-ho ajuda l’equip. Callar et salva a tu.';
  }

  /** Rètol gran en entrar en una sala: saber on ets sense obrir el mapa. */
  pintaRetolSala() {
    const r = this.arrel.querySelector('#retol-sala');
    if (!r || !this.motor) return;
    const c = this.motor.camera.position;
    const zona = mon.zonaDe(c.x, c.z);
    const id = zona?.id || null;
    if (id === this.salaActual) return;
    this.salaActual = id;
    const sala = mon.SALES.find((s) => s.id === id);
    if (!sala) {
      r.classList.add('ocult');
      return;
    }
    r.querySelector('b').textContent = sala.nom;
    r.querySelector('span').textContent = this.zonaDeQui(sala.id);
    r.style.setProperty('--c', '#' + sala.color.toString(16).padStart(6, '0'));
    r.classList.remove('ocult');
    clearTimeout(this.tempsRetol);
    this.tempsRetol = setTimeout(() => r.classList.add('ocult'), 2600);
  }

  /** De qui és aquesta sala, perquè se sàpiga si hi tens feina. */
  zonaDeQui(sala) {
    const teus = mon.objectesDe(this.rol).filter((o) => o.sala === sala && o.rol === this.rol);
    if (sala === 'coordinacio') return 'Aquí es vota';
    if (teus.length) return 'Hi tens feina';
    return 'De pas';
  }

  /**
   * Cap on queda la propera cosa que has de fer, i a quants metres.
   *
   * L'hospital fa seixanta metres de banda a banda i té set sales: sense
   * això, saber QUÈ has de fer no serveix de res perquè no saps ON és. La
   * fletxa apunta sempre al primer pendent de la llista —secrets, vot,
   * acció, confirmar— i desapareix quan ja ho has fet tot.
   */
  seguentObjectiu() {
    const meu = this.vista?.la_meva_eleccio || {};
    const pendent = mon.privatsDe(this.rol).find((p) => !this.descoberts.has(p.id));
    if (pendent) return { o: pendent, que: 'Mira què hi ha' };
    if (!meu.vot) return { o: mon.objecte('pissarra'), que: 'Vota' };
    const accio = mon.objectesDe(this.rol).find((o) => o.tipus === 'accio');
    if (!meu.accio && accio) return { o: accio, que: 'La teva acció' };
    if (!meu.llest) return { o: mon.objecte('confirmar'), que: 'Confirma' };
    return null;
  }

  pintaBruixola() {
    const b = this.arrel.querySelector('#brúixola');
    if (!b || !this.motor) return;
    const seg = this.seguentObjectiu();
    if (!seg?.o) {
      b.classList.add('ocult');
      return;
    }
    const c = this.motor.camera.position;
    const dx = seg.o.x - c.x;
    const dz = seg.o.z - c.z;
    const dist = Math.hypot(dx, dz);
    const angle = Math.atan2(-dx, -dz) - this.motor.gir;
    b.classList.remove('ocult');
    b.querySelector('span').style.transform = `rotate(${angle}rad)`;
    b.querySelector('b').textContent = seg.que;
    b.querySelector('i').textContent = `${Math.round(dist)} m`;
    // A tocar ja no cal fletxa: la tens al davant.
    b.classList.toggle('a-prop', dist < 4);
  }

  mapa(obre) {
    this.mapaGran = obre;
    this.arrel.querySelector('#mapa-gran')?.classList.toggle('ocult', !obre);
    if (obre) document.exitPointerLock?.();
    this.pintaMapa();
  }

  pintaMapa() {
    const petit = this.arrel.querySelector('#minimapa');
    const gran = this.arrel.querySelector('#mapa-llenc');
    if (petit) dibuixaMapa(petit, this.motor, this.rol, false);
    if (this.mapaGran && gran) dibuixaMapa(gran, this.motor, this.rol, true);
  }
}

/* ------------------------------------------------------------------ mapa */

function dibuixaMapa(llenc, motor, rol, gran) {
  if (!motor) return;
  const ctx = llenc.getContext('2d');
  const W = (llenc.width = llenc.clientWidth * devicePixelRatio);
  const H = (llenc.height = llenc.clientHeight * devicePixelRatio);
  const [x0, x1] = mon.LIMITS.x;
  const [z0, z1] = mon.LIMITS.z;
  const marge = gran ? 26 : 8;
  const k = Math.min((W - marge * 2) / (x1 - x0), (H - marge * 2) / (z1 - z0));
  const ox = (W - (x1 - x0) * k) / 2 - x0 * k;
  const oz = (H - (z1 - z0) * k) / 2 - z0 * k;
  const X = (x) => ox + x * k;
  const Z = (z) => oz + z * k;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = gran ? 'rgba(7,11,10,.97)' : 'rgba(7,11,10,.82)';
  ctx.fillRect(0, 0, W, H);

  // Passadissos
  ctx.fillStyle = '#16211f';
  for (const p of mon.PASSADISSOS) {
    ctx.fillRect(X(p.x[0]), Z(p.z[0]), (p.x[1] - p.x[0]) * k, (p.z[1] - p.z[0]) * k);
  }

  // Sales
  for (const s of mon.SALES) {
    const c = '#' + s.color.toString(16).padStart(6, '0');
    ctx.fillStyle = c + '22';
    ctx.fillRect(X(s.x[0]), Z(s.z[0]), (s.x[1] - s.x[0]) * k, (s.z[1] - s.z[0]) * k);
    ctx.strokeStyle = c + '99';
    ctx.lineWidth = gran ? 2 : 1;
    ctx.strokeRect(X(s.x[0]), Z(s.z[0]), (s.x[1] - s.x[0]) * k, (s.z[1] - s.z[0]) * k);
    if (gran) {
      ctx.fillStyle = c;
      ctx.font = `600 ${13 * devicePixelRatio}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(s.curt, X((s.x[0] + s.x[1]) / 2), Z((s.z[0] + s.z[1]) / 2));
    }
  }

  // Portes
  for (const p of motor.portes) {
    ctx.fillStyle = p.oberta ? '#3ddc97' : '#5c6b66';
    const w = (p.vertical ? 1.4 : 3.2) * k;
    const h = (p.vertical ? 3.2 : 1.4) * k;
    ctx.fillRect(X(p.x) - w / 2, Z(p.z) - h / 2, w, h);
  }

  // Objectes pendents
  for (const o of motor.objectes.values()) {
    const c = o.dades.rol ? COLOR_CSS[o.dades.rol] : '#8ea8a0';
    ctx.beginPath();
    ctx.arc(X(o.dades.x), Z(o.dades.z), (gran ? 5 : 3) * devicePixelRatio, 0, 7);
    ctx.fillStyle = o.fet ? '#44524e' : c;
    ctx.fill();
  }

  // El jugador i cap on mira
  const c = motor.camera.position;
  ctx.save();
  ctx.translate(X(c.x), Z(c.z));
  ctx.rotate(-motor.gir);
  ctx.beginPath();
  ctx.moveTo(0, -9 * devicePixelRatio);
  ctx.lineTo(6 * devicePixelRatio, 7 * devicePixelRatio);
  ctx.lineTo(-6 * devicePixelRatio, 7 * devicePixelRatio);
  ctx.closePath();
  ctx.fillStyle = COLOR_CSS[rol] || '#fff';
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------- plantilla */

function plantillaHUD() {
  return `
  <canvas id="llenc"></canvas>

  <div id="missio">
    <div class="missio-caixa">
      <span class="etiqueta">Ets</span>
      <h2 id="missio-rol"></h2>
      <ol id="missio-llista"></ol>
      <button id="missio-ok">Entesos, comencem</button>
      <small>WASD moure · ratolí mirar · E usar</small>
    </div>
  </div>
  <div id="clic-per-jugar" class="ocult">
    <b>Clica la imatge per moure't</b>
    <span>ESC allibera el ratolí per clicar els botons</span>
  </div>

  <div id="hud">
    <div id="dalt-esq">
      <div class="rellotge"><b id="hora">22:10</b><span>FASE <i id="fase-num">1/5</i></span></div>
      <div class="fase-nom" id="fase">AVÍS</div>
    </div>
    <!-- Qui té el ratolí ara mateix. El text el posa pintaEstatPunter(). -->
    <div id="estat-punter" class="lliure"><i>○</i> Ratolí lliure <b>clica la imatge per jugar</b></div>
    <div id="objectiu-barra">
      <b>OBJECTIU</b>
      <span>Aguantar fins a les 06:00</span>
    </div>

    <div id="dalt-dre">
      <div id="crono">--:--</div>
      <div id="indicadors"></div>
    </div>

    <!-- Avisos curts: el joc t'ha de dir què acaba de passar quan fas una
         cosa que no es veu a la pantalla (una habilitat, per exemple). -->
    <div id="flaix" class="ocult"></div>

    <!-- La fletxa cap on has d'anar. Diu la direcció i els metres i prou: el
         QUÈ ja ho diu la línia de baix, i repetir-ho era una cosa més per
         llegir. -->
    <div id="brúixola" class="ocult"><span>▲</span><b></b><i></i></div>

    <div id="mira"><span></span></div>
    <div id="accio" class="ocult"></div>


    <div id="baix">
      <div id="la-meva-habilitat" class="ocult"></div>
      <div id="tasques"></div>
      <div id="ajuda">
        <kbd>WASD</kbd> moure’t <kbd>E</kbd> fer servir <kbd>TAB</kbd> mapa <kbd>T</kbd> parlar
      </div>
    </div>

    <!-- El so es toca des d'aquí. Plegat és un botó amb el volum escrit, que
         és l'única cosa que es vol saber mentre camines; desplegat, la taula
         de mescla sencera. Va a la cantonada de baix a la dreta perquè és
         l'únic racó del HUD sense res a sobre: ni tasques, ni minimapa, ni
         etiquetes flotants. -->
    <div id="so-control" class="plegat">
      <button id="so-boto" type="button" title="Mescla de so (N silencia, + i − volum)">
        <i id="so-icona" aria-hidden="true">▮▮▮</i><span id="so-estat">so</span>
      </button>
      <div id="so-mescla">
        <label><span>general</span><input id="vol-general" type="range" min="0" max="100" step="1"></label>
        <label><span>efectes</span><input id="vol-efectes" type="range" min="0" max="100" step="1"></label>
        <label><span>ambient</span><input id="vol-ambient" type="range" min="0" max="100" step="1"></label>
        <label><span>veu</span><input id="vol-veu" type="range" min="0" max="100" step="1"></label>
      </div>
    </div>

    <div id="xat">
      <div id="xat-moment" class="ocult"></div>
      <div id="xat-missatges"></div>
      <form id="xat-form">
        <input id="xat-text" type="text" maxlength="240" placeholder="Escriu i prem Enter" autocomplete="off" />
      </form>
      <button id="xat-obre" type="button"><kbd>T</kbd> Parlar amb l’equip</button>
    </div>

    <div id="el-meu-objectiu">
      <span class="etiqueta">Només per a tu</span>
      <p id="objectiu-privat"></p>
      <small id="objectiu-perque"></small>
    </div>

    <canvas id="minimapa"></canvas>
    <div id="etiquetes"></div>
    <div id="retol-sala" class="ocult"><b></b><span></span></div>
  </div>

  <div id="targeta" class="ocult"></div>

  <div id="mapa-gran" class="ocult">
    <canvas id="mapa-llenc"></canvas>
    <div class="llegenda-mapa">
      <span><i style="background:#3ddc97"></i> porta oberta</span>
      <span><i style="background:#5c6b66"></i> porta tancada</span>
      <span><i style="background:#fff"></i> on ets</span>
      <b>TAB per tancar</b>
    </div>
  </div>`;
}

function esc(t) {
  return String(t == null ? '' : t).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

export { NOMS_CURTS, COLOR_CSS };
