/* ==========================================================================
   CODI VERMELL — so
   --------------------------------------------------------------------------
   Tots els efectes es generen en directe amb la Web Audio API: oscil·ladors
   i soroll blanc filtrat. Cap fitxer d'àudio.

   Per què sintetitzats i no mostres:

   · El projecte presumeix d'arrencar sense `npm install` i sense xarxa. Un
     banc de WAV serien megues al repositori i una petició per cada so.
   · Es poden modular. La passa del peu dret no és el mateix fitxer que la de
     l'esquerre reproduït dues vegades: canvia el filtre, el to i la
     panoràmica, i per això no sona a bucle.
   · Un hospital de nit demana sons sobris. Amb dos oscil·ladors és més fàcil
     quedar-se curt que passar-se, i aquí passar-se seria pitjor.

   LA MESCLA. Abans cada efecte penjava del guany mestre i es sentia sec, com
   si l'hospital fos una cabina d'assaig. Ara hi ha una taula de mescla:

     efecte → bus (sec | cambra | passadís) ─┬─────────────→ canal efectes ─┐
                                             └→ convolució ─→ canal efectes ─┤
     brunzit de fons ──────────────────────────────────────→ canal ambient ─┼→ compressor → volum general → altaveus
     veu d'en Quim ────────────────────────────────────────→ canal veu ─────┘

   · Les **convolucions** fan servir respostes d'impuls generades aquí mateix
     (soroll amb caiguda exponencial): una curta de cambra i una llarga de
     passadís. Cada efecte tria quant n'hi vol, perquè no tot sona al mateix
     lloc: una porta batent ressona passadís avall, el tic d'obrir una fitxa
     que tens a les mans no ressona en absolut.
   · El **compressor** va abans del volum general i no després: així comprimeix
     sempre al mateix nivell nominal —baixar el volum no ha de canviar com
     sona la mescla, només com de fort— i evita que tres efectes alhora
     (passa + porta + avís) se sumin per sobre d'1 i cruixin.
   · Tres **canals** amb guany propi (efectes, ambient, veu) perquè el jugador
     pugui abaixar el brunzit sense perdre els avisos, o la veu del tutorial
     sense quedar-se sense món.

   Dues coses que la plataforma imposa i que marquen el disseny:

   · L'AudioContext neix suspès mentre l'usuari no hagi tocat res, i un que
     es crea abans d'hora es queda mut per sempre en alguns navegadors. Per
     això la construcció és mandrosa: `desperta()` es crida al primer clic o
     tecla —crea el context o el reprèn— i tots els mètodes callen si encara
     no n'hi ha cap.
   · `exponentialRampToValueAtTime` no pot arribar a zero, així que les
     caigudes van a 0.0001. A la pràctica és silenci.

   S'exporta una sola instància per pestanya i no la classe. El HUD es torna a
   muntar a cada fase, i amb una instància per HUD la partida de cinc fases
   obriria cinc AudioContext: els navegadors en permeten sis per pestanya i el
   sisè falla sense dir res. Un de compartit, i el brunzit s'atura i es torna a
   engegar a cada fase.
   ========================================================================== */

'use strict';

const CLAU_MUT = 'codi-vermell-so';
const CLAU_VOLUMS = 'codi-vermell-volums';

/**
 * Volums de sortida de fàbrica. El general no arriba a 1 a propòsit: deixa
 * marge per a la suma d'efectes simultanis, i qui en vulgui més el té a mà.
 */
const DEFECTE = { general: 0.7, efectes: 0.85, ambient: 0.5, veu: 1 };

/** Un volum vàlid és un número entre 0 i 1; qualsevol altra cosa, el de fàbrica. */
function acota(v, perDefecte) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : perDefecte;
}

/** Si s'ha silenciat en una partida anterior, es respecta. */
function mutDesat() {
  try {
    return false; // 22/10: el silenci no es recorda entre partides
  } catch {
    return false; // navegació privada: so engegat i prou
  }
}

/** Els volums de l'última partida, si hi ha manera de recordar-los. */
function volumsDesats() {
  try {
    const cru = localStorage.getItem(CLAU_VOLUMS);
    if (!cru) return { ...DEFECTE };
    const v = JSON.parse(cru);
    return {
      general: Math.max(0.2, acota(v.general, DEFECTE.general)), // mai desat a 0 (22/10)
      efectes: acota(v.efectes, DEFECTE.efectes),
      ambient: acota(v.ambient, DEFECTE.ambient),
      veu: acota(v.veu, DEFECTE.veu),
    };
  } catch {
    return { ...DEFECTE }; // privada, quota plena o JSON fet malbé: tant se val
  }
}

class So {
  constructor() {
    this.ctx = null;
    this.mestre = null;
    this.canals = null;
    this.mut = mutDesat();
    this.volums = volumsDesats();
    this.peuDret = false;
    this.brunzit = null;
    this.bufer = null;
    this.gra = 0.37; // llavor de la seqüència de variació
    this.vius = 0; // cadenes d'efecte sonant ara mateix; ha de tornar a 0 tot sol
    // L'oient: on és el jugador i cap on mira. Ho refresca el HUD a cada
    // fotograma amb `escolta()`; si no en sap res, tot sona centrat.
    this.oient = { x: 0, z: 0, gir: 0, situat: false };
    this.fontPuntual = null; // pista d'on ve el pròxim efecte (vegeu `desDe`)
    // Veus locutades registrades: {element, alGraf}. Vegeu `registraVeu`.
    this.veus = [];
  }

  /**
   * Crea el context o el reprèn. S'ha de cridar des d'un gest de l'usuari.
   * És idempotent i barata: es crida a cada tecla sense pensar-hi.
   */
  desperta() {
    if (this.ctx && this.ctx.state === 'running') return;
    if (!this.ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return; // sense Web Audio el joc va igual, només que mut
      this.ctx = new Context();
      this.muntaMescla();
    }
    // Si la política del navegador l'ha deixat suspès, es desperta. La
    // promesa es pot rebutjar si encara no hi ha hagut gest: no és un error.
    this.ctx.resume?.().catch(() => {});
  }

  /* ------------------------------------------------------------- la mescla */

  /**
   * Munta la taula de mescla sobre `this.ctx`. Va a part de `desperta()`
   * perquè el context es pot donar de fora: les proves rendeixen cada efecte
   * en un OfflineAudioContext per mesurar-ne el pic, i amb això els arriba
   * exactament la mateixa cadena que sent el jugador.
   */
  muntaMescla() {
    const c = this.ctx;

    this.mestre = c.createGain();
    this.mestre.gain.value = this.mut ? 0 : this.volums.general;
    this.mestre.connect(c.destination);

    // Llindar baix i ràtio curta: no és un compressor d'efecte, és una xarxa
    // de seguretat perquè coincidir tres sons no acabi en distorsió.
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 14;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(this.mestre);

    this.mescla = c.createGain();
    this.mescla.connect(comp);

    this.canals = {};
    for (const nom of ['efectes', 'ambient', 'veu']) {
      const g = c.createGain();
      g.gain.value = this.volums[nom];
      g.connect(this.mescla);
      this.canals[nom] = g;
    }

    // Les dues sales. La curta és una habitació petita amb mobles; la llarga,
    // el passadís de llosa i sostre dur on se sent venir la gent de lluny.
    const cambra = this.convolucio(0.42, { preretard: 0.004, reflexions: [[0.011, 0.5], [0.019, 0.33]] });
    const passadis = this.convolucio(1.7, { preretard: 0.016, reflexions: [[0.028, 0.44], [0.053, 0.3], [0.081, 0.2]] });

    // Els retorns entren al canal d'efectes i no a la mescla: així abaixar
    // «efectes» s'emporta també la seva reverberació, i no queda el fantasma
    // d'un so que ja no se sent.
    const retorn = (conv, quantitat) => {
      const env = c.createGain();
      env.gain.value = quantitat;
      env.connect(conv);
      conv.connect(this.canals.efectes);
      return env;
    };

    this.busSec = c.createGain();
    this.busSec.connect(this.canals.efectes);

    this.busCambra = c.createGain();
    this.busCambra.connect(this.canals.efectes);
    this.busCambra.connect(retorn(cambra, 0.5));

    this.busPassadis = c.createGain();
    this.busPassadis.connect(this.canals.efectes);
    this.busPassadis.connect(retorn(cambra, 0.28));
    this.busPassadis.connect(retorn(passadis, 0.42));
  }

  /**
   * Un ConvolverNode amb resposta d'impuls feta per codi: soroll amb caiguda
   * exponencial, un passabaix d'un pol que es va tancant —en qualsevol sala
   * els aguts moren abans que els greus— i tres o quatre reflexions
   * primerenques, que són les que diuen a l'orella si el lloc és estret.
   *
   * Els dos canals es generen amb soroll independent i uns mil·lisegons de
   * desfasament: sense això la cua surt idèntica a les dues orelles i sona a
   * efecte, no a sala.
   */
  convolucio(segons, { preretard = 0, reflexions = [] } = {}) {
    const c = this.ctx;
    const sr = c.sampleRate;
    const n = Math.max(1, Math.floor(sr * segons));
    const ir = c.createBuffer(2, n, sr);
    const tau = segons / 5.5; // a la cua li queda ~0,4 % de l'energia inicial

    for (let canal = 0; canal < 2; canal++) {
      const d = ir.getChannelData(canal);
      const retard = Math.floor((preretard + canal * 0.0017) * sr);
      let filtrat = 0;
      for (let i = 0; i < n; i++) {
        if (i < retard) continue;
        const t = (i - retard) / sr;
        const sobre = Math.exp(-t / tau);
        filtrat += (0.7 * sobre + 0.06) * (Math.random() * 2 - 1 - filtrat);
        d[i] = filtrat * sobre;
      }
      for (const [quan, amplitud] of reflexions) {
        const i = retard + Math.floor(quan * sr) + canal * 29;
        if (i < n) d[i] += amplitud * (canal ? 0.82 : 1);
      }
    }

    const conv = c.createConvolver();
    conv.normalize = true; // iguala l'energia de les dues sales: els enviaments manen
    conv.buffer = ir;
    return conv;
  }

  /* ------------------------------------------------------------ el jugador */

  /** On és l'oient i cap on mira. El HUD ho crida a cada fotograma. */
  escolta(x, z, gir) {
    this.oient.x = x;
    this.oient.z = z;
    this.oient.gir = gir;
    this.oient.situat = true;
  }

  /**
   * «El pròxim efecte ve d'aquí.» Serveix per a les portes: qui sap si una
   * porta s'obre o es tanca és el motor 3D, que no té per què saber res de
   * panoràmiques; qui sap on és la porta respecte de l'oient és el HUD. El
   * HUD deixa la pista i el motor fa sonar la porta tot seguit.
   *
   * La pista caduca de seguida (0,2 s) perquè una porta que no arribés a
   * sonar no desplaci el següent so que toqui.
   */
  desDe(font) {
    this.fontPuntual = font && Number.isFinite(font.x) ? { x: font.x, z: font.z, quan: Date.now() } : null;
  }

  /** Recull la pista si encara és fresca. */
  recullFont(font) {
    if (font) return font;
    const p = this.fontPuntual;
    this.fontPuntual = null;
    return p && Date.now() - p.quan < 200 ? p : null;
  }

  /**
   * Paneig i distància d'una font del món.
   *
   * Es fa amb un StereoPanner i trigonometria a mà, i NO amb PannerNode +
   * AudioListener, perquè:
   *
   * · L'hospital és pla: tot sona a l'alçada de les orelles. De les tres
   *   dimensions del PannerNode només faríem servir l'azimut, que aquí és una
   *   resta d'angles —el motor ja guarda el gir com un sol número.
   * · El PannerNode vol que li refresquis posició I orientació (dos vectors)
   *   a cada fotograma per a cada so viu, i amb HRTF afegeix filtres per node.
   *   Els nostres efectes duren desenes de mil·lisegons: es paga el cost sense
   *   que l'orella arribi a notar-ne el benefici.
   * · L'AudioListener és del context, i el context sobreviu entre fases. Un
   *   oient nostre, en canvi, es torna a situar sol al primer fotograma.
   *
   * El que sí que es copia d'un panoramitzador de debò: atenuació amb la
   * distància i una mica menys de volum per al que tens a l'esquena.
   */
  situa(font) {
    if (!font || !this.oient.situat) return { pan: 0, guany: 1 };
    const dx = font.x - this.oient.x;
    const dz = font.z - this.oient.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) return { pan: 0, guany: 1 };
    const sin = Math.sin(this.oient.gir);
    const cos = Math.cos(this.oient.gir);
    // Amb el gir del motor, mires cap a (-sin, -cos) i tens la dreta a (cos, -sin).
    const costat = (dx * cos - dz * sin) / dist;
    const davant = (-dx * sin - dz * cos) / dist;
    // Molt a prop no es panoramitza: un so a un metre i mig a la dreta ja
    // sona pràcticament a sobre, i obrir-lo del tot marejaria.
    const pan = costat * 0.9 * Math.min(1, dist / 1.5);
    const esquena = davant < 0 ? 0.82 : 1;
    return { pan, guany: Math.max(0.12, esquena / (1 + Math.max(0, dist - 1.5) * 0.3)) };
  }

  /* --------------------------------------------------------------- volums */

  /** Alterna so i silenci, i ho recorda per a la propera partida. */
  silencia() {
    this.mut = !this.mut;
    try {
      localStorage.setItem(CLAU_MUT, this.mut ? 'mut' : 'so');
    } catch {
      /* navegació privada: val només per aquesta partida */
    }
    this.aplicaGeneral();
    return !this.mut;
  }

  /**
   * Posa el guany d'un canal (general, efectes, ambient o veu). Torna el
   * valor que ha quedat, que és el que ha de pintar el HUD: aquí és on es
   * decideix el retall a [0,1], i no al control lliscant.
   */
  posaVolum(canal, valor) {
    if (!(canal in this.volums)) return 0;
    this.volums[canal] = acota(valor, this.volums[canal]);
    try {
      localStorage.setItem(CLAU_VOLUMS, JSON.stringify(this.volums));
    } catch {
      /* igual que el silenci: si no es pot desar, només val per aquesta partida */
    }
    if (canal === 'general') this.aplicaGeneral();
    else if (this.canals) this.rampa(this.canals[canal].gain, this.volums[canal]);
    if (canal === 'veu' || canal === 'general') this.aplicaVeuDirecta();
    return this.volums[canal];
  }

  /**
   * Puja o baixa el volum general. Les tecles + i − demanen passos iguals a
   * l'orella, no al número: de 0,05 a 0,10 es nota molt més que de 0,90 a
   * 0,95, i per això el pas és proporcional amb un mínim.
   */
  ajustaVolum(sentit) {
    const v = this.volums.general;
    const pas = Math.max(0.05, v * 0.18);
    // Pujar des de zero amb un pas proporcional no arrencaria mai.
    return this.posaVolum('general', sentit > 0 ? v + pas : v - pas);
  }

  /** Rampa curta: tallar o saltar un guany de cop fa un clac ben audible. */
  rampa(parametre, valor) {
    const t = this.ctx.currentTime;
    parametre.cancelScheduledValues(t);
    parametre.setValueAtTime(parametre.value, t);
    parametre.linearRampToValueAtTime(valor, t + 0.12);
  }

  aplicaGeneral() {
    if (this.mestre) this.rampa(this.mestre.gain, this.mut ? 0 : this.volums.general);
    this.aplicaVeuDirecta();
  }

  /**
   * Enganxa una veu locutada al canal de veu. N'hi ha dues: la narració de la
   * intro i en Quim del tutorial, cada una amb el seu element `Audio`.
   *
   * Hi ha dos camins i tots dos han d'acabar obeint el control de volum:
   *
   * · **Pel graf.** Un MediaElementSource se'n du TOT el so de l'element cap a
   *   la mescla i el canal de veu li fa de volum. Però se'l du del tot: si el
   *   context estigués suspès, la veu emmudiria i la intro es quedaria sense
   *   explicar-se. Per això només s'hi enganxa amb el context despert.
   * · **Pel `.volume`.** La intro sona abans que l'usuari hagi tocat res, i
   *   per tant abans que existeixi l'AudioContext: allà no hi ha mescla on
   *   enganxar-la. Se li governa el `.volume` imitant el que faria la mescla.
   *
   * La llista de veus no creix: un element per intro i un per tutorial, i la
   * intro només es pot tornar a veure a mà. Cal recordar-les totes perquè
   * baixar el canal de veu ha de fer efecte sobre les que van pel pla B
   * encara que ara mateix no parlin.
   */
  registraVeu(element) {
    if (!element) return false;
    let fitxa = this.veus.find((v) => v.element === element);
    if (!fitxa) {
      fitxa = { element, alGraf: false };
      this.veus.push(fitxa);
    }
    if (!fitxa.alGraf && this.ctx && this.ctx.state === 'running' && this.canals) {
      try {
        // No es desconnecta la veu anterior: un element capturat un cop ja no
        // torna a sonar pels altaveus pel seu compte, i desenganxar-la del
        // canal la deixaria muda per sempre.
        this.ctx.createMediaElementSource(element).connect(this.canals.veu);
        fitxa.alGraf = true;
        element.volume = 1; // el guany el porta el canal
      } catch {
        /* ja capturat o navegador que no ho deixa: es queda amb el pla B */
      }
    }
    this.aplicaVeuDirecta();
    return fitxa.alGraf;
  }

  /**
   * Pla B de la veu: el volum de l'element imita el que faria la mescla —el
   * canal de veu multiplicat pel general, i zero si s'ha silenciat.
   */
  aplicaVeuDirecta() {
    const v = this.mut ? 0 : this.volums.veu * this.volums.general;
    const volum = Math.max(0, Math.min(1, v));
    for (const fitxa of this.veus) {
      if (!fitxa.alGraf) fitxa.element.volume = volum;
    }
  }

  /* --------------------------------------------------------------- utillatge */

  /** Soroll blanc d'un sol ús compartit: mig segon en bucle ja no es reconeix. */
  sorollBlanc() {
    if (!this.bufer) {
      const mostres = Math.floor(this.ctx.sampleRate * 0.5);
      this.bufer = this.ctx.createBuffer(1, mostres, this.ctx.sampleRate);
      const dades = this.bufer.getChannelData(0);
      for (let i = 0; i < mostres; i++) dades[i] = Math.random() * 2 - 1;
    }
    return this.bufer;
  }

  /**
   * Un número a [-1,1] per desafinar i despentinar cada repetició.
   *
   * No és `Math.random()`: és la seqüència de la secció daurada (cada crida
   * salta 0,618 de la volta). Reparteix igual de bé, però no té ratxes —amb
   * l'atzar pur, dues passes seguides poden sortir clavades, que és
   * precisament el que es vol evitar— i és reproduïble, així que les mesures
   * d'una prova valen per a la següent.
   */
  variacio() {
    this.gra = (this.gra + 0.6180339887498949) % 1;
    return this.gra * 2 - 1;
  }

  /** A quin bus va un efecte segons on se suposa que sona. */
  bus(eco) {
    if (!this.canals) return this.mestre;
    if (eco === 'sec') return this.busSec;
    if (eco === 'passadis') return this.busPassadis;
    return this.busCambra;
  }

  /**
   * Tanca la cadena d'un efecte: sobre d'amplitud, panoràmica, bus de sala i
   * autodestrucció.
   *
   * Cada efecte es munta i es desmunta sol. Si no, el graf creixeria una
   * branca per passa: cinc minuts de passadís són unes mil cadenes penjades i
   * el fil d'àudio es comença a ofegar. `vius` ho fa comprovable des de fora:
   * quan calla tot ha de tornar a zero.
   */
  rajola(cadena, t, op) {
    const c = this.ctx;
    const lloc = this.situa(op.font);
    // El pic es retalla per sota d'1: un sol efecte no ha de poder saturar ni
    // amb la variació i la distància a favor.
    const pic = Math.max(0.0002, Math.min(0.9, op.pic * lloc.guany));

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(pic, t + (op.atac ?? 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + op.durada);
    cadena.push(g);

    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, (op.pan ?? 0) + lloc.pan));
      cadena.push(p);
    }

    for (let i = 0; i < cadena.length - 1; i++) cadena[i].connect(cadena[i + 1]);
    cadena[cadena.length - 1].connect(this.bus(op.eco));

    const origen = cadena[0];
    // Només el soroll entra per un punt desplaçat del búfer; un oscil·lador no
    // té res per on començar més enllà de la seva fase.
    if (op.desfasa) origen.start(t, op.desfasa);
    else origen.start(t);
    const fi = t + op.durada + 0.06;
    origen.stop(fi);
    this.vius++;

    let desmuntada = false;
    const desmunta = () => {
      if (desmuntada) return;
      desmuntada = true;
      for (const n of cadena) n.disconnect();
      this.vius--;
      origen.onended = null; // el tancament reté la cadena sencera: s'ha de deixar anar
      clearTimeout(xarxa);
    };
    origen.onended = desmunta;
    // Xarxa de seguretat. Amb el fil principal ofegat —300 efectes mentre es
    // renderitza en 3D— Chrome ha deixat de disparar algun `ended`, i una
    // cadena per efecte que no es desconnecta mai és exactament la fuga que
    // això havia d'evitar. El rellotge no depèn del fil d'àudio: arriba tard,
    // però arriba. Es mesura comptant `vius` després d'una ràfega.
    const xarxa = setTimeout(desmunta, Math.max(0, (fi - c.currentTime) * 1000) + 400);
  }

  /**
   * Una nota. `f1` diferent de `f0` la fa lliscar; `talla` li posa un filtre
   * passabaix, imprescindible amb ones quadrades si no es vol fer mal a l'orella.
   */
  to(tipus, f0, f1, op) {
    if (this.mut || !this.ctx) return;
    const t = this.ctx.currentTime + (op.retard || 0);
    const d = op.varia ?? 0.02; // dues notes iguals seguides canten
    const k = 1 + d * this.variacio();
    const o = this.ctx.createOscillator();
    o.type = tipus;
    o.frequency.setValueAtTime(f0 * k, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * k), t + op.durada);

    const cadena = [o];
    if (op.talla) {
      const filtre = this.ctx.createBiquadFilter();
      filtre.type = 'lowpass';
      filtre.frequency.value = op.talla;
      cadena.push(filtre);
    }
    this.rajola(cadena, t, { ...op, font: this.recullFont(op.font), pic: op.pic * (1 + 0.1 * this.variacio()) });
  }

  /** Soroll filtrat: la matèria primera de les passes, les portes i l'aire. */
  bufec(op) {
    if (this.mut || !this.ctx) return;
    const t = this.ctx.currentTime + (op.retard || 0);
    const d = op.varia ?? 0.06; // el filtre és el «color» del cop: aquí la variació es nota més
    const k = 1 + d * this.variacio();
    const font = this.ctx.createBufferSource();
    font.buffer = this.sorollBlanc();
    font.loop = true;
    // Entrar per un punt diferent del soroll és el que fa que dues passes no
    // siguin el mateix cop amb un altre volum: canvia el gra, no la mida.
    const desfasa = Math.abs(this.variacio()) * 0.4;

    const filtre = this.ctx.createBiquadFilter();
    filtre.type = op.tipus || 'lowpass';
    filtre.Q.value = op.q ?? 1;
    filtre.frequency.setValueAtTime(op.f0 * k, t);
    if (op.f1) filtre.frequency.exponentialRampToValueAtTime(op.f1 * k, t + op.durada);

    this.rajola([font, filtre], t, {
      ...op,
      desfasa,
      font: this.recullFont(op.font),
      pic: op.pic * (1 + 0.12 * this.variacio()),
    });
  }

  /* ----------------------------------------------------------------- efectes */

  /**
   * Una passa. Alterna peu: el dret sona un pèl més clar i a la dreta.
   * Sola de goma sobre linòleum = cop de soroll fosc molt curt, amb un toc
   * de cos greu a sota perquè tingui pes. Va al bus de passadís: caminar és
   * el so que més diu en quina mena de lloc ets.
   *
   * El pic demanat és alt (0,55) perquè el passabaix sobre soroll blanc se'n
   * menja la major part: a la sortida una passa fa unes poques centèsimes.
   * Si es toca aquest número cal tornar a mesurar amb l'OfflineAudioContext:
   * el que es demana i el que se sent no tenen res a veure.
   */
  passa() {
    this.peuDret = !this.peuDret;
    const pan = this.peuDret ? 0.22 : -0.22;
    this.bufec({
      f0: this.peuDret ? 900 : 740,
      f1: 190,
      q: 0.7,
      pic: 0.55,
      durada: 0.085,
      atac: 0.003,
      pan,
      eco: 'passadis',
    });
    this.to('triangle', this.peuDret ? 104 : 92, 56, {
      pic: 0.16,
      durada: 0.075,
      atac: 0.004,
      pan,
      eco: 'passadis',
      varia: 0.03,
    });
  }

  /**
   * Porta batent d'hospital. Tres gestos: la maneta, la fulla que es mou i,
   * només en tancar, el topall. Obrint el filtre puja (s'allunya la fulla) i
   * tancant baixa fins al cop. És el so que més es beneficia del passadís:
   * el topall ha de tornar de lluny.
   */
  porta(obrint, font) {
    const lloc = this.recullFont(font);
    this.bufec({ tipus: 'bandpass', f0: 2600, f1: 1700, q: 6, pic: 0.12, durada: 0.05, atac: 0.002, eco: 'cambra', font: lloc });
    this.bufec({
      f0: obrint ? 320 : 760,
      f1: obrint ? 900 : 240,
      q: 0.9,
      pic: 0.11,
      durada: 0.34,
      atac: 0.08,
      retard: 0.03,
      eco: 'passadis',
      font: lloc,
    });
    if (obrint) this.to('sine', 74, 52, { pic: 0.12, durada: 0.26, atac: 0.06, retard: 0.04, eco: 'passadis', font: lloc });
    else this.to('triangle', 124, 46, { pic: 0.22, durada: 0.2, atac: 0.004, retard: 0.3, eco: 'passadis', font: lloc });
  }

  /**
   * Targeta que s'obre: un tic que puja, res més.
   *
   * Els sons d'interfície (obrir, tancar, confirmar, error) van secs a
   * propòsit. No passen a l'hospital, passen a les mans del jugador: posar-hi
   * cua els allunyaria i els faria competir amb el que sí que sona al món.
   */
  obre() {
    this.to('sine', 520, 760, { pic: 0.2, durada: 0.1, atac: 0.004, eco: 'sec' });
    this.bufec({ tipus: 'highpass', f0: 3200, q: 0.7, pic: 0.045, durada: 0.035, atac: 0.002, eco: 'sec' });
  }

  /** I que es tanca: el mateix tic a l'inrevés i més curt. */
  tanca() {
    this.to('sine', 700, 430, { pic: 0.19, durada: 0.085, atac: 0.004, eco: 'sec' });
  }

  /**
   * Un secret llegit per primera vegada. Tres notes que pugen (do-sol-do),
   * cada una més fluixa: sona a troballa i s'apaga abans de semblar premi
   * d'arcade. Aquestes sí que van amb una mica de cambra: és l'únic premi del
   * joc i mereix una engruna d'aire.
   */
  descobreix() {
    [523.25, 783.99, 1046.5].forEach((f, i) => {
      this.to('triangle', f, f, {
        pic: 0.17 - i * 0.045,
        durada: 0.42 - i * 0.06,
        atac: 0.012,
        retard: i * 0.09,
        eco: 'cambra',
        varia: 0.004, // afinat: tres notes d'un acord no es poden desafinar
      });
    });
  }

  /** Vot, acció o fase confirmada: dues notes curtes, la segona més amunt. */
  confirma() {
    this.to('triangle', 392, 392, { pic: 0.17, durada: 0.13, atac: 0.006, eco: 'sec', varia: 0.004 });
    this.to('triangle', 587.33, 587.33, { pic: 0.16, durada: 0.24, atac: 0.006, retard: 0.09, eco: 'sec', varia: 0.004 });
  }

  /** No es pot fer: brunzit greu i sord, el «no» dels aparells mèdics. */
  error() {
    this.to('square', 152, 128, { pic: 0.13, durada: 0.17, atac: 0.004, talla: 700, eco: 'sec' });
    this.to('square', 143, 120, { pic: 0.115, durada: 0.17, atac: 0.004, talla: 700, eco: 'sec' });
  }

  /**
   * Timbre de centraleta: dos tons alhora (440 i 480 Hz, com qualsevol
   * telèfon de taula) en dues ràfegues. Dues i no més: és una trucada, no
   * una alarma. Sona des d'on és l'aparell, que per això se li pot passar
   * l'objecte del món.
   */
  telefon(font) {
    const lloc = this.recullFont(font);
    for (const retard of [0, 0.62]) {
      for (const f of [440, 480]) {
        this.to('sine', f, f, {
          pic: 0.105,
          durada: 0.42,
          atac: 0.025,
          retard,
          eco: 'passadis',
          font: lloc,
          varia: 0.002, // el batec de 40 Hz entre els dos tons és el so; desafinar-los el mataria
        });
      }
    }
  }

  /**
   * Brunzit de fons: la xarxa elèctrica dels fluorescents (50 Hz i els seus
   * harmònics) i l'aire de la climatització. Molt baix, continu i sense cap
   * motiu rítmic, perquè la feina és que no se'n faci cas.
   *
   * No mira `this.mut`: es munta igualment i el guany mestre ja el silencia.
   * Si no, treure el silenci deixaria l'hospital mut per sempre.
   */
  ambient() {
    if (!this.ctx || this.brunzit) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 1.5); // entra de mica en mica
    g.connect(this.canals ? this.canals.ambient : this.mestre);

    const fonts = [];
    for (const [f, v] of [[50, 1], [100, 0.5], [150, 0.16]]) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const vol = this.ctx.createGain();
      vol.gain.value = v;
      o.connect(vol).connect(g);
      o.start(t);
      fonts.push(o);
    }

    const aire = this.ctx.createBufferSource();
    aire.buffer = this.sorollBlanc();
    aire.loop = true;
    const filtre = this.ctx.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.frequency.value = 240;
    filtre.Q.value = 0.5;
    const volAire = this.ctx.createGain();
    volAire.gain.value = 0.3;
    aire.connect(filtre).connect(volAire).connect(g);
    aire.start(t);
    fonts.push(aire);

    this.brunzit = { g, fonts };
  }

  /** Atura el brunzit amb una caiguda curta i desmunta la branca. */
  aturaAmbient() {
    if (!this.brunzit) return;
    const { g, fonts } = this.brunzit;
    this.brunzit = null;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    for (const f of fonts) f.stop(t + 0.45);
    fonts[0].onended = () => g.disconnect();
  }

  /**
   * Queden menys de vint segons: dos tocs aguts i secs, com un monitor.
   * Va a cambra i no sec perquè és l'únic so que ha d'aturar el jugador allà
   * on sigui: una mica de cua el fa sonar a megafonia i no a notificació.
   */
  avis() {
    for (const retard of [0, 0.17]) {
      this.to('square', 1180, 1180, {
        pic: 0.095,
        durada: 0.09,
        atac: 0.004,
        talla: 2600,
        retard,
        eco: 'cambra',
        varia: 0.004,
      });
    }
  }
}

export const so = new So();

// 22/10: qualsevol gest de l'usuari desbloqueja/reprèn l'àudio (cinemàtiques, minijocs, partida...).
if (typeof window !== 'undefined') {
  const gestSo = () => { try { so.desperta(); } catch { /* sense àudio */ } };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, gestSo, true);
}
