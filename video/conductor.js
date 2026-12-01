/**
 * EL CONDUCTOR — el tros de gravador que viu DINS de la pàgina.
 * =============================================================
 *
 * `grabar.js` obre el navegador i diu què s'ha de fer; qui ho fa de debò és
 * aquest fitxer, que s'injecta a la pàgina amb `addInitScript` i deixa un
 * objecte `window.__G` amb les mans del jugador: girar el cap, caminar fins a
 * un llit, prémer una tecla, i jugar-se els tres minijocs.
 *
 * Per què dins de la pàgina i no des de Playwright
 * ------------------------------------------------
 * Perquè els tres gestos del joc es jutgen amb mil·lisegons (`performance.now()`
 * del propi navegador) i qualsevol anada i tornada entre processos s'hi menja
 * el marge:
 *
 *   · MIRAR vol tres cops d'espai dins d'una porta de ±130 ms.
 *   · CURAR vol aguantar l'espai i deixar-lo anar dins d'una franja que, a
 *     l'última passa, són 94 ms.
 *   · LA FITXA vol escriure quatre lletres amb la tinta eixugant-se entremig.
 *
 * Mesurant des de fora, el viatge d'ordre fins a la pàgina ja es menja mitja
 * porta. Aquí dins, els gestos es programen amb el mateix rellotge amb què es
 * jutgen.
 *
 * Les tecles són esdeveniments sintètics (`new KeyboardEvent`) i no tecles de
 * Playwright pel mateix motiu: s'han de poder disparar a l'instant exacte que
 * diu el càlcul, i el joc només els mira el `code` i el `key`.
 *
 * Dues ajudes de gravació, i per què calen
 * ----------------------------------------
 *   1. `congela()` atura el REPINTAT del 3D mentre hi ha una capa a sobre
 *      (un minijoc, la reunió, el final). Aquest servidor no té targeta
 *      gràfica: renderitza l'hospital per programari a tres imatges per
 *      segon, i mentre el fil principal està ocupat pintant, ni els
 *      `setTimeout` del gest arriben a l'hora ni la capa de davant —que és
 *      el que s'ha de veure al vídeo— s'anima. Amb el fons congelat, tot el
 *      que tapa la pantalla va fi i els gestos es poden fer.
 *   2. `camina()` hi afegeix el tros de desplaçament que el motor no pot fer.
 *      El motor avança com a màxim 0,05 s de món per fotograma (el topall del
 *      seu `dt`, que evita que un fotograma llarg et faci travessar una
 *      paret): a tres imatges per segon són 0,6 m/s, i travessar l'hospital
 *      eren trenta segons de vídeo mirant una paret. El tros que falta es
 *      demana al mateix `motor.mou()`, amb les seves col·lisions i el seu
 *      radi, a passes petites. El que es veu és algú caminant; l'única cosa
 *      que canvia és que va a la velocitat d'una persona.
 */

'use strict';

/**
 * El cos que s'injecta. És una funció sola i sense dependències a posta:
 * Playwright l'envia a la pàgina com a text.
 */
function installa() {
  /** Velocitat de gravació, en metres per segon. Una persona que té feina. */
  const VELOCITAT = 2.2;

  /** El mateix llindar que el joc fa servir per decidir mirar o curar. */
  const MANTE = 300;

  /* Els números dels minijocs. Són còpia dels de `public/minijocs.js` perquè
     el gest s'ha de calcular, no endevinar; si allà canvien, aquí es nota
     de seguida (el minijoc no s'acaba) i no en silenci. Actualitzats el
     19/10 quan `pupilles` i `estabilitza` es van refer (franja més ampla,
     ritme més lent) i el catàleg va créixer de vuit a catorze variants. */
  const ECG = { periode: 620, entrada: 520, calen: 3, salt: 2 };
  const CURA_MS = [920, 880, 840];
  /* Els altres minijocs. Des que cada acció té VARIANTS (ara cinc de mirar,
     cinc de curar, quatre de fitxa, sortejades a cada gest), el gravador no
     pot donar per fet quin li tocarà: abans `fesCurar()` buscava sempre la
     franja de `.mj-calibre`, que ara només surt a una de les tres, i amb
     qualsevol de les altres dues es quedava mirant un `null`. Es mira
     `data-variant` i es juga el que hi hagi. */
  const POLS = { primer: 460, periode: 540, calen: 4 };
  const PUPILA = { entrada: 400, passada: 800 };
  const SAT = { entrada: 500, periode: 600, calen: 3 };
  const REOMPLIMENT = { entrada: 400, passada: 830 };
  const COMPRESSIO = { objectiu: 500, calen: 4 };
  const OXIGEN = { objectiu: 750, calen: 3 };
  const HEMO = { passes: 4, tinta: 140 };
  const PARAULA = { roig: 'ROIG', groc: 'GROC', verd: 'VERD' };
  const DIGIT = { roig: 'Digit1', groc: 'Digit2', verd: 'Digit3' };

  const dorm = (ms) => new Promise((r) => setTimeout(r, ms));
  const fotograma = () => new Promise((r) => requestAnimationFrame(r));

  /** Espera fins a un instant concret del rellotge de la pàgina. */
  async function fins(quan) {
    while (performance.now() < quan - 1.5) await dorm(1);
  }

  const joc = () => window.__NIT;
  const motor = () => window.__NIT?.motor;

  /** Una tecla, tal com la veu el joc. */
  function tecla(code, key, mena) {
    dispatchEvent(new KeyboardEvent(mena, { code, key: key ?? code, bubbles: true, cancelable: true }));
  }
  const prem = (code, key) => { tecla(code, key, 'keydown'); tecla(code, key, 'keyup'); };

  /** Gira el cap cap a un punt del món, amb entrada i sortida suaus. */
  function gira(tx, tz, ms = 700) {
    const m = motor();
    if (!m) return Promise.resolve();
    const objectiu = Math.atan2(-(tx - m.camera.position.x), -(tz - m.camera.position.z));
    let d = objectiu - m.gir;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const t0 = performance.now();
    return new Promise((res) => {
      const pas = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        // Accelera i frena: un gir lineal sembla una càmera de vigilància.
        const e = 0.5 - Math.cos(Math.PI * k) / 2;
        m.gir = objectiu - d * (1 - e);
        if (k < 1) requestAnimationFrame(pas);
        else res();
      };
      requestAnimationFrame(pas);
    });
  }


  /**
   * Quedar-se mirant, però amb vida.
   *
   * Una escena de deu segons amb la càmera clavada sembla que el vídeo s'hagi
   * encallat —i amb tres imatges per segon, encara més. Això fa un balanceig
   * molt lent del cap al voltant d'on mires ara: no és cap efecte, és el que
   * fa qualsevol dret davant d'un llit.
   *
   * @param {number} ms   quant dura
   * @param {number} obre quants radians a cada banda
   */
  function volta(ms, obre = 0.28) {
    const m = motor();
    if (!m) return Promise.resolve();
    const gir0 = m.gir;
    const t0 = performance.now();
    return new Promise((res) => {
      const pas = () => {
        const k = (performance.now() - t0) / ms;
        if (k >= 1) { m.gir = gir0; return res(); }
        m.gir = gir0 + Math.sin(k * Math.PI * 2) * obre;
        requestAnimationFrame(pas);
      };
      requestAnimationFrame(pas);
    });
  }

  /** Inclina la mirada (positiu = amunt). Per mirar una fitxa de prop. */
  function inclina(valor, ms = 600) {
    const m = motor();
    if (!m) return Promise.resolve();
    const de = m.inclinacio;
    const t0 = performance.now();
    return new Promise((res) => {
      const pas = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        const e = 0.5 - Math.cos(Math.PI * k) / 2;
        m.inclinacio = de + (valor - de) * e;
        if (k < 1) requestAnimationFrame(pas);
        else res();
      };
      requestAnimationFrame(pas);
    });
  }

  /**
   * Camina fins a un punt. Torna on ha arribat.
   *
   * Les tecles es premen de debò —així sonen les passes i el cap es balanceja
   * sol— i el tros que el topall del motor no deixa avançar s'hi suma amb
   * `mou()`, que és el que té les col·lisions.
   */
  async function camina(tx, tz, aprop = 3.2, maxMs = 20000) {
    const m = motor();
    if (!m) return null;
    await gira(tx, tz, 600);
    const fi = performance.now() + maxMs;
    m.tecles.add('KeyW');
    let ultimGir = 0;
    let ultim = performance.now();
    let encallat = 0;
    while (performance.now() < fi) {
      const dx = tx - m.camera.position.x;
      const dz = tz - m.camera.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= aprop) break;
      // Es reorienta sovint: amb una paret al mig, qui no es gira es queda
      // empenyent-hi per sempre.
      if (performance.now() - ultimGir > 240) {
        const objectiu = Math.atan2(-dx, -dz);
        let d = objectiu - m.gir;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        m.gir += d * 0.3;
        ultimGir = performance.now();
      }
      const abans = { x: m.camera.position.x, z: m.camera.position.z };
      await fotograma();
      const ara = performance.now();
      const dt = Math.min(0.5, (ara - ultim) / 1000);
      ultim = ara;
      // El que falta per arribar a la velocitat d'una persona, a passes de
      // 20 cm perquè cap pas no travessi una paret fina.
      const fet = Math.hypot(m.camera.position.x - abans.x, m.camera.position.z - abans.z);
      let queda = Math.max(0, Math.min(VELOCITAT * dt, dist - aprop + 0.2) - fet);
      const sin = Math.sin(m.gir);
      const cos = Math.cos(m.gir);
      while (queda > 0.001) {
        const p = Math.min(0.2, queda);
        m.mou(-sin * p, -cos * p);
        queda -= p;
      }
      // El balanceig del cap i el so de les passes pengen d'aquest comptador.
      m.passeig = (m.passeig || 0) + dt * 9;
      const mogut = Math.hypot(m.camera.position.x - abans.x, m.camera.position.z - abans.z);
      encallat = mogut < 0.02 ? encallat + 1 : 0;
      if (encallat > 12) break; // una paret: val més rendir-se que insistir
    }
    m.tecles.delete('KeyW');
    await dorm(180);
    return { x: m.camera.position.x, z: m.camera.position.z, dist: Math.hypot(tx - m.camera.position.x, tz - m.camera.position.z) };
  }

  /** Atura (o torna) el repintat del 3D. Vegeu la capçalera del fitxer. */
  function congela(si) {
    const m = motor();
    if (!m) return;
    if (si) {
      if (!m.__pasReal) {
        m.__pasReal = m.pas.bind(m);
        m.pas = () => {};
      }
    } else if (m.__pasReal) {
      m.pas = m.__pasReal;
      m.__pasReal = null;
    }
  }

  /**
   * Espera que surti la capa d'un minijoc i diu quan ha nascut.
   *
   * Si no surt, torna `null` i NO llança res. Que un minijoc no s'obri és
   * una cosa que passa —el ferit s'ha mort o l'ha curat un company mentre
   * hi arribaves— i no pot tombar una gravació de set minuts: qui ho demana
   * ho mira i segueix amb l'escena següent.
   */
  function capa(mena, msMax = 9000) {
    const ja = document.querySelector(`.mj[data-mena="${mena}"]`);
    if (ja) return Promise.resolve({ t0: performance.now(), node: ja });
    return new Promise((res) => {
      const vigila = new MutationObserver(() => {
        const n = document.querySelector(`.mj[data-mena="${mena}"]`);
        if (!n) return;
        vigila.disconnect();
        clearTimeout(rellotge);
        // La capa es penja dins del constructor de la sessió, de manera que
        // aquest instant i el seu `t0` són el mateix fotograma.
        res({ t0: performance.now(), node: n });
      });
      vigila.observe(document.body, { childList: true, subtree: true });
      const rellotge = setTimeout(() => {
        vigila.disconnect();
        res(null);
      }, msMax);
    });
  }

  /** El llit que el joc considera que tens al davant. */
  function davant() {
    const j = joc();
    if (!j?.motor) return null;
    j.motor.calculaDavant?.();
    const d = j.davant?.();
    return d ? { id: d.id, nom: d.nom, dist: d.dist } : null;
  }


  /* --------------------------------------------------- saber anar-hi sol

     L'hospital és una graella: set sales amb portes i tres passadissos
     (nord z=-18, central z=0, sud z=18) travessats pel principal (x=0).
     Caminar en línia recta cap a un llit de l'altra ala acabava sempre
     igual: empenyent una paret durant mig minut, perquè entre dues sales hi
     ha sempre un passadís i una porta.

     Per això el gravador en porta el mapa i es fa la ruta: surt de la sala
     per la seva porta, va pels passadissos fins a la porta de la sala de
     destí i hi entra. És el camí que faria qualsevol: el que es veu al vídeo
     és un passadís de debò i una porta de debò, no una drecera.

     Les mides són les de `public/mon.js`. Si allà es mou una porta, aquí es
     nota de seguida —el gravador es queda encallat— i no en silenci. */

  const P = 2.6;
  const EIXOS = { h1: -18, h2: 0, h3: 18 };
  const MAPA = [
    { id: 'uci', x: [-34, -P], z: [-32, EIXOS.h1 - P], portes: [['sud', -22, 'h1'], ['est', -26, 'v']] },
    { id: 'quirofan', x: [P, 34], z: [-32, EIXOS.h1 - P], portes: [['sud', 22, 'h1'], ['oest', -26, 'v']] },
    { id: 'urgencies', x: [-34, -P], z: [EIXOS.h1 + P, EIXOS.h2 - P], portes: [['nord', -22, 'h1'], ['sud', -22, 'h2'], ['est', -9, 'v']] },
    { id: 'magatzem', x: [P, 34], z: [EIXOS.h1 + P, EIXOS.h2 - P], portes: [['nord', 22, 'h1'], ['sud', 22, 'h2'], ['oest', -9, 'v']] },
    { id: 'coordinacio', x: [-34, -P], z: [EIXOS.h2 + P, EIXOS.h3 - P], portes: [['nord', -22, 'h2'], ['est', 9, 'v']] },
    { id: 'infermeria', x: [P, 34], z: [EIXOS.h2 + P, EIXOS.h3 - P], portes: [['nord', 22, 'h2'], ['oest', 9, 'v']] },
    { id: 'entrada', x: [-34, 34], z: [EIXOS.h3 + P, 34], portes: [['nord', -22, 'h3'], ['nord', 0, 'h3'], ['nord', 22, 'h3']] },
  ];

  const salaDe = (x, z) => MAPA.find((s) => x >= s.x[0] && x <= s.x[1] && z >= s.z[0] && z <= s.z[1]) || null;

  /** Els dos punts d'una porta: un pam cap endins i un pam cap al passadís. */
  function porta(s, [paret, a, corredor]) {
    const D = 1.6;
    if (paret === 'nord') return { dins: [a, s.z[0] + D], fora: [a, EIXOS[corredor]], corredor, eix: a };
    if (paret === 'sud') return { dins: [a, s.z[1] - D], fora: [a, EIXOS[corredor]], corredor, eix: a };
    if (paret === 'oest') return { dins: [s.x[0] + D, a], fora: [0, a], corredor, eix: a };
    return { dins: [s.x[1] - D, a], fora: [0, a], corredor, eix: a };
  }

  /** Camí entre dos punts de passadís. Si no comparteixen passadís, pel creuament. */
  function perPassadis(de, a) {
    if (de.corredor === a.corredor) return [];
    const cami = [];
    if (de.corredor !== 'v') cami.push([0, EIXOS[de.corredor]]);
    if (a.corredor !== 'v') cami.push([0, EIXOS[a.corredor]]);
    return cami;
  }

  /** La llista de punts per anar d'un lloc a un altre. */
  function ruta(ax, az, bx, bz) {
    const sa = salaDe(ax, az);
    const sb = salaDe(bx, bz);
    if (sa && sb && sa.id === sb.id) return [[bx, bz]];
    const punts = [];
    let sortida = null;
    if (sa) {
      // La porta que menys fa caminar, comptant anada i tornada.
      const opcions = sa.portes.map((p) => porta(sa, p));
      opcions.sort(
        (u, v) =>
          Math.hypot(u.dins[0] - ax, u.dins[1] - az) + Math.hypot(u.fora[0] - bx, u.fora[1] - bz) -
          (Math.hypot(v.dins[0] - ax, v.dins[1] - az) + Math.hypot(v.fora[0] - bx, v.fora[1] - bz)),
      );
      sortida = opcions[0];
      punts.push(sortida.dins, sortida.fora);
    }
    if (sb) {
      const opcions = sb.portes.map((p) => porta(sb, p));
      const des = sortida ? sortida.fora : [ax, az];
      opcions.sort(
        (u, v) =>
          Math.hypot(u.fora[0] - des[0], u.fora[1] - des[1]) + Math.hypot(u.dins[0] - bx, u.dins[1] - bz) -
          (Math.hypot(v.fora[0] - des[0], v.fora[1] - des[1]) + Math.hypot(v.dins[0] - bx, v.dins[1] - bz)),
      );
      const entrada = opcions[0];
      const mig = sortida
        ? perPassadis(sortida, entrada)
        : [[0, az], [0, entrada.fora[1]]].slice(Math.abs(ax) < P ? 1 : 0);
      punts.push(...mig, entrada.fora, entrada.dins);
    }
    punts.push([bx, bz]);
    return punts;
  }

  /** Hi va, passadís a passadís. `aprop` és per a l'últim tram. */
  async function vesA(x, z, aprop = 1.4, maxMs = 60000) {
    const m = motor();
    if (!m) return null;
    const punts = ruta(m.camera.position.x, m.camera.position.z, x, z);
    const fi = performance.now() + maxMs;
    for (const [px, pz] of punts) {
      if (performance.now() > fi) break;
      const ultim = px === punts[punts.length - 1][0] && pz === punts[punts.length - 1][1];
      await camina(px, pz, ultim ? aprop : 1.3, Math.max(4000, fi - performance.now()));
    }
    return { x: m.camera.position.x, z: m.camera.position.z, punts };
  }

  /**
   * Es planta davant d'un llit i s'hi encara.
   *
   * S'hi arriba a 3,2 m —dins de l'abast de 4,5 m del servidor— i per sota
   * dels 42° que demana el con de mirada del joc. Si el llit no queda
   * «al davant», es torna a encarar una mica més a prop: a tres imatges per
   * segon el gir acaba sempre amb una mica de retard.
   */
  async function vesAlLlit(id, aprop = 3.2) {
    const j = joc();
    const f = (j.vista?.ferits || []).find((x) => x.id === id);
    if (!f) return { error: `el ferit ${id} ja no és al llit` };
    await vesA(f.x, f.z, aprop, 70000);
    await gira(f.x, f.z, 420);
    let d = davant();
    for (let i = 0; i < 3 && (!d || d.id !== id); i++) {
      await camina(f.x, f.z, Math.max(2.6, aprop - 0.4 * (i + 1)), 6000);
      await gira(f.x, f.z, 320);
      d = davant();
    }
    /* Quan no s'hi arriba, el parte ho ha de dir: abans el gravador només
       deia «no tens cap llit al davant» i no se sabia si el problema era la
       mirada o el camí. Amb la distància que queda es distingeix de seguida
       una cosa de l'altra. */
    const jo = { x: j.motor.camera.position.x, z: j.motor.camera.position.z };
    const lluny = Math.hypot(jo.x - f.x, jo.z - f.z);
    if (!d) console.warn(`[conductor] no s'ha arribat a ${id}: en queden ${lluny.toFixed(1)} m`);
    return { davant: d, jo, lluny };
  }

  /* ------------------------------------------------------------- minijocs */

  /**
   * MIRAR: tres cops d'espai quan l'espiga R entra a la porta.
   *
   * L'espiga del batec `k` cau a `entrada + k * periode` des que s'obre la
   * capa, i això és el que es programa. No s'espera a veure la porta
   * encesa: a tres imatges per segon, el que es veu pintat ja ha passat.
   */
  /* ---------------------------------------------------- com es juga cadascun

     Una funció per variant, totes amb tecles i res més. Reben el node de la
     capa i l'instant en què es va obrir, i tornen quan l'acció s'ha acabat.

     Els bucles tenen més voltes que gestos calen, a posta: en aquesta
     màquina una tecla pot arribar tard i fallar-ne una. Tornar-hi és
     exactament el que fa una persona —fallar costa temps, mai l'acció— i
     evita que el vídeo es quedi a mitja cura.
  */
  const acabat = (node) => !!node.dataset.resultat;
  const esperaFase = async (node, fase, msMax = 8000) => {
    const fi = performance.now() + msMax;
    while (performance.now() < fi) {
      if (node.dataset.fase === fase || acabat(node)) return node.dataset.fase === fase;
      await dorm(40);
    }
    return false;
  };
  const esperaQue = async (f, msMax = 8000) => {
    const fi = performance.now() + msMax;
    while (performance.now() < fi) {
      const r = f();
      if (r) return r;
      await dorm(40);
    }
    return null;
  };

  /** Transcriu el color lletra per lletra, mirant sempre quina toca ara. */
  async function transcriu(node) {
    for (let n = 0; n < 14; n++) {
      const ara = node.querySelector('.mj-lletres .mj-lletra.ara');
      if (!ara) return;
      const l = (ara.textContent || '').trim();
      if (!/^[A-Z]$/.test(l)) return;
      prem(`Key${l}`, l.toLowerCase());
      await dorm(190);
    }
  }

  const JOCS = {
    /* --- mirar */
    async auscultar(node, t0) {
      for (let k = 0; k < ECG.calen * 2 && !acabat(node); k++) {
        await fins(t0 + ECG.entrada + k * ECG.salt * ECG.periode);
        prem('Space', ' ');
      }
    },
    async pols(node, t0) {
      for (let k = 0; k < POLS.calen * 3 && !acabat(node); k++) {
        await fins(t0 + POLS.primer + k * POLS.periode);
        prem('Space', ' ');
      }
    },
    // El mateix judici que `auscultar` (vegeu `finestra()` a minijocs.js),
    // amb el període del pulsioxímetre.
    async saturacio(node, t0) {
      for (let k = 0; k < SAT.calen * 2 && !acabat(node); k++) {
        await fins(t0 + SAT.entrada + k * SAT.periode);
        prem('Space', ' ');
      }
    },
    async pupilles(node, t0) {
      // El raig va i ve; la pupil·la, el minijoc la publica al carril.
      const on = (t) => {
        const f = (Math.max(0, t - PUPILA.entrada) % (PUPILA.passada * 2)) / PUPILA.passada;
        return f <= 1 ? f : 2 - f;
      };
      for (let i = 0; i < 9 && !acabat(node); i++) {
        const c = node.querySelector('.mj-carril');
        if (!c) return;
        const min = Number(c.dataset.min);
        const max = Number(c.dataset.max);
        if (!(max > min)) return;
        const centre = (min + max) / 2;
        let T = performance.now() - t0 + 160;
        while (Math.abs(on(T) - centre) > (max - min) / 4 && T < performance.now() - t0 + 4000) T += 8;
        await fins(t0 + T);
        prem('Space', ' ');
        await dorm(180);
      }
    },
    // El mateix gest que `pupilles`, amb dues preses en comptes de tres.
    async reompliment(node, t0) {
      const on = (t) => {
        const f = (Math.max(0, t - REOMPLIMENT.entrada) % (REOMPLIMENT.passada * 2)) / REOMPLIMENT.passada;
        return f <= 1 ? f : 2 - f;
      };
      for (let i = 0; i < 6 && !acabat(node); i++) {
        const c = node.querySelector('.mj-carril');
        if (!c) return;
        const min = Number(c.dataset.min);
        const max = Number(c.dataset.max);
        if (!(max > min)) return;
        const centre = (min + max) / 2;
        let T = performance.now() - t0 + 160;
        while (Math.abs(on(T) - centre) > (max - min) / 4 && T < performance.now() - t0 + 4000) T += 8;
        await fins(t0 + T);
        prem('Space', ' ');
        await dorm(180);
      }
    },

    /* --- curar */
    async estabilitza(node) {
      for (let n = 0; n < 9 && !acabat(node); n++) {
        const ara = node.querySelector('.mj-passes li.ara');
        const cal = node.querySelector('.mj-calibre');
        if (!ara || !cal) return;
        const i = Number(ara.dataset.i) || 0;
        const min = Number(cal.dataset.min);
        const max = Number(cal.dataset.max);
        if (!(max > min)) return;
        tecla('Space', ' ', 'keydown');
        await dorm(((min + max) / 2) * CURA_MS[Math.min(i, 2)]);
        tecla('Space', ' ', 'keyup');
        await dorm(260);
      }
    },
    async compressions(node) {
      prem('Space', ' ');
      for (let i = 0; i < COMPRESSIO.calen * 3 && !acabat(node); i++) {
        await dorm(COMPRESSIO.objectiu);
        prem('Space', ' ');
      }
    },
    async hemorragia(node) {
      for (let i = 0; i < HEMO.passes && !acabat(node); i++) {
        const ara = await esperaQue(() => node.querySelector('.mj-eines li.ara'));
        if (!ara) break;
        const t = ara.dataset.tecla;
        if (!t) break;
        prem(`Key${t}`, t.toLowerCase());
        await dorm(HEMO.tinta + 40);
      }
      if (await esperaFase(node, 'pressio')) {
        tecla('Space', ' ', 'keydown');
        await esperaQue(() => node.querySelector('.mj-aguanta.marcat') || acabat(node));
        tecla('Space', ' ', 'keyup');
      }
    },
    // El mateix motor que `hemorragia`, amb una altra safata.
    async via(node) {
      for (let i = 0; i < HEMO.passes && !acabat(node); i++) {
        const ara = await esperaQue(() => node.querySelector('.mj-eines li.ara'));
        if (!ara) break;
        const t = ara.dataset.tecla;
        if (!t) break;
        prem(`Key${t}`, t.toLowerCase());
        await dorm(HEMO.tinta + 40);
      }
      if (await esperaFase(node, 'pressio')) {
        tecla('Space', ' ', 'keydown');
        await esperaQue(() => node.querySelector('.mj-aguanta.marcat') || acabat(node));
        tecla('Space', ' ', 'keyup');
      }
    },
    // El mateix compàs que `compressions`, més lent i amb una de menys.
    async mascareta(node) {
      prem('Space', ' ');
      for (let i = 0; i < OXIGEN.calen * 3 && !acabat(node); i++) {
        await dorm(OXIGEN.objectiu);
        prem('Space', ' ');
      }
    },

    /* --- la fitxa */
    async segellar(node) {
      await esperaQue(() => node.querySelector('.mj-tria'));
      prem('Enter', 'Enter');
      await esperaQue(() => node.querySelector('.mj-lletres .mj-lletra'));
      await transcriu(node);
      if (await esperaFase(node, 'segell')) {
        tecla('Space', ' ', 'keydown');
        await esperaFase(node, 'fet');
        tecla('Space', ' ', 'keyup');
      }
    },
    async rascar(node) {
      await esperaQue(() => node.querySelector('.mj-tria'));
      prem('Enter', 'Enter');
      await esperaFase(node, 'esborra');
      for (let i = 1; i <= 2 && !acabat(node); i++) {
        tecla('Space', ' ', 'keydown');
        await esperaQue(() => (
          Number(node.querySelector('.mj-rascar')?.dataset.passades || 0) >= i
          || node.dataset.fase === 'escriu'
        ));
        tecla('Space', ' ', 'keyup');
        await dorm(120);
      }
      await esperaFase(node, 'escriu');
      await transcriu(node);
    },
    // Les eines en ordre (com `via`/`hemorragia`) i un segell final en
    // comptes d'escriure res a mà.
    async amagar(node) {
      await esperaQue(() => node.querySelector('.mj-tria'));
      prem('Enter', 'Enter');
      for (let i = 0; i < HEMO.passes && !acabat(node); i++) {
        const ara = await esperaQue(() => node.querySelector('.mj-eines li.ara'));
        if (!ara) break;
        const t = ara.dataset.tecla;
        if (!t) break;
        prem(`Key${t}`, t.toLowerCase());
        await dorm(HEMO.tinta + 40);
      }
      if (await esperaFase(node, 'segell')) {
        tecla('Space', ' ', 'keydown');
        await esperaFase(node, 'fet');
        tecla('Space', ' ', 'keyup');
      }
    },
  };

  // `retolar` és `segellar` amb un codi a l'atzar en comptes del nom del
  // color (vegeu `codiAleatori` a minijocs.js): mateixes fases, mateix DOM.
  JOCS.retolar = JOCS.segellar;

  /** Juga el que hi hagi obert, sigui quina sigui la variant sortejada. */
  async function jugaVariant(node, t0, mena) {
    const v = node.dataset.variant;
    const f = JOCS[v];
    if (!f) {
      // Val més deixar-ho a mitges i continuar el vídeo que quedar-se
      // encallat per sempre amb una variant que no coneixem.
      console.warn(`[conductor] variant desconeguda de ${mena}: ${v || '(cap)'}`);
      return;
    }
    await f(node, t0);
  }

  async function fesMirar() {
    if (!davant()) return { error: 'no tens cap llit al davant' };
    const prom = capa('mirar');
    tecla('KeyE', 'e', 'keydown');
    setTimeout(() => tecla('KeyE', 'e', 'keyup'), Math.round(MANTE * 0.3));
    const obert = await prom;
    if (!obert) return { error: 'el minijoc de mirar no s’ha obert' };
    const { t0, node } = obert;
    await jugaVariant(node, t0, 'mirar');
    await dorm(700);
    return { fet: node.dataset.resultat === 'fet', flaix: text('.nit-flaix') };
  }

  /**
   * CURAR: la E aguantada obre el minijoc i després són tres passes de
   * prémer i deixar anar dins la franja.
   *
   * La franja no s'endevina: el minijoc en publica els extrems al DOM
   * (`data-min`, `data-max`) perquè és informació del joc, i d'allà surt
   * quant s'ha d'aguantar l'espai. Es deixa anar al mig de la franja.
   */
  async function fesCurar() {
    if (!davant()) return { error: 'no tens cap llit al davant' };
    const prom = capa('curar');
    tecla('KeyE', 'e', 'keydown');
    const obert = await prom;
    if (!obert) {
      tecla('KeyE', 'e', 'keyup');
      return { error: 'el minijoc de curar no s’ha obert' };
    }
    const { node } = obert;
    // La E es deixa anar DESPRÉS que el minijoc sigui obert: el joc mira el
    // `keyup` per decidir si volies mirar, i amb la capa ja oberta el
    // `deixaE()` no fa res.
    setTimeout(() => tecla('KeyE', 'e', 'keyup'), 120);
    await jugaVariant(node, obert.t0, 'curar');
    await dorm(700);
    return { fet: node.dataset.resultat === 'fet', flaix: text('.nit-flaix') };
  }

  /**
   * LA FITXA: triar el color, transcriure'l lletra per lletra i aguantar el
   * segell. És el gest més llarg del joc i el que el vídeo ha d'ensenyar
   * sencer, de manera que aquí no s'escurça res: les lletres van amb la
   * cadència de la tinta (170 ms) i el segell s'aguanta fins que marca.
   */
  async function fesFitxa(color = 'verd') {
    if (!davant()) return { error: 'no tens cap llit al davant' };
    const prom = capa('fitxa');
    prem('KeyF', 'f');
    const obert = await prom;
    if (!obert) return { error: 'el minijoc de la fitxa no s’ha obert' };
    const { node } = obert;
    await dorm(1100); // es llegeixen els tres colors abans de triar

    /* EL COLOR ES TRIA, no se'n pren el que toqui.
       Per això aquesta acció no passa per `jugaVariant()` com les altres
       dues: el gravador ha de posar el color que diu el guió —és el
       sabotatge, i el vídeo l'ha d'ensenyar— i el resolutor genèric
       acceptaria el que hi hagi marcat. El que sí que canvia amb la variant
       és el que hi ha entremig: `rascar` vol dues passades de rascle abans
       de poder escriure; `segellar` deixa escriure de seguida. */
    prem(DIGIT[color], color === 'roig' ? '1' : color === 'groc' ? '2' : '3');
    await dorm(420);

    if (node.dataset.variant === 'rascar') {
      await esperaFase(node, 'esborra');
      for (let i = 1; i <= 2 && !acabat(node); i++) {
        tecla('Space', ' ', 'keydown');
        await esperaQue(() => (
          Number(node.querySelector('.mj-rascar')?.dataset.passades || 0) >= i
          || node.dataset.fase === 'escriu'
        ));
        tecla('Space', ' ', 'keyup');
        await dorm(140);
      }
      await esperaFase(node, 'escriu');
    }

    for (const l of PARAULA[color]) {
      prem(`Key${l}`, l);
      await dorm(260); // la tinta vol 170 ms; amb 260 no hi ha cap taca
    }
    await dorm(360);
    tecla('Space', ' ', 'keydown');
    // El segell vol 900 ms aguantats, però qui decideix que ja ha marcat és
    // el fotograma del minijoc: s'aguanta de sobres perquè no en falti cap.
    await esperaFase(node, 'fet', 3000);
    tecla('Space', ' ', 'keyup');
    await dorm(900);
    return { color: node.dataset.resultat === 'fet' ? color : null, flaix: text('.nit-flaix') };
  }


  /* ------------------------------------------------------- la pel·lícula

     La cinemàtica deixa el seu objecte a `window.__cineObj` com a ganxo de
     proves, i amb ell es pot saltar de pla. El gravador no la mira sencera:
     en tria els plans que expliquen el joc i els encadena. Les durades es
     demanen al mòdul, no es copien aquí: si demà un pla s'allarga, el tall
     del vídeo s'hi ajusta sol. */

  /** Salta al pla número `i` de la pel·lícula. Torna quin és ara. */
  function plaCine(i) {
    const c = window.__cineObj;
    if (!c || i < 0) return null;
    c.pla(i);
    return c.i;
  }

  /** Els plans de la pel·lícula: id, acte i durada en mil·lisegons. */
  async function duradesCine() {
    const m = await import('./cinematica.js');
    return m.PLANS.map((p) => ({ id: p.id, acte: p.acte, durada: p.durada }));
  }

  /**
   * Manté una llista de plans a pantalla durant uns segons, i prou.
   *
   * El bucle va AQUÍ DINS i no al gravador a posta. Cada ordre que ve de
   * fora triga uns quants segons a entrar —el fil de la pàgina està ocupat
   * pintant l'hospital per programari— i, mentre arribava, la pel·lícula ja
   * havia saltat sola al pla següent: demanaves el primer pla de la fitxa i
   * gravaves un passadís. Amb el bucle aquí, els plans es rellancen abans
   * d'acabar-se i el que es grava és exactament el que s'ha demanat.
   *
   * @param {number[]} indexs  plans, en l'ordre que han de sortir
   * @param {number} ms        quant ha de durar el bloc sencer
   */
  async function mantePlans(indexs, ms) {
    const c = window.__cineObj;
    if (!c) return { error: 'la pel·lícula no hi és' };
    let durades = [];
    try {
      const m = await import('./cinematica.js');
      durades = m.PLANS.map((p) => p.durada);
    } catch { /* sense durades es fan servir vuit segons per pla */ }
    const fi = performance.now() + ms;
    let fets = 0;
    for (let k = 0; performance.now() < fi; k++) {
      const i = indexs[k % indexs.length];
      c.pla(i);
      fets++;
      const seu = durades[i] || 8000;
      // 260 ms abans d'acabar-se: just el marge perquè no s'avanci sola.
      const espera = Math.min(Math.max(700, seu - 260), fi - performance.now());
      if (espera > 0) await dorm(espera);
    }
    return { plans: fets };
  }

  const text = (sel) => document.querySelector(sel)?.textContent?.trim() || '';

  /** Una ullada a l'estat, per deixar-ho escrit al registre de la gravació. */
  function estat() {
    const j = joc();
    const v = j?.vista || {};
    return {
      estat: v.estat,
      ronda: v.ronda,
      restants: v.restants,
      morts: v.morts,
      curats: v.curats,
      la_lio_jo: v.la_lio_jo,
      ferits: (v.ferits || []).map((f) => ({ id: f.id, nom: f.nom, sala: f.sala, x: f.x, z: f.z, fitxa: f.fitxa, real: f.real, mirat: f.mirat })),
      companys: (v.companys || []).map((c) => ({ rol: c.rol, nom: c.nom, x: c.x, z: c.z, fent: c.fent })),
      jo: j?.motor ? { x: j.motor.camera.position.x, z: j.motor.camera.position.z, gir: j.motor.gir } : null,
    };
  }

  /** Fa creure al joc que el ratolí és capturat, sense cap gest de persona. */
  function agafaPunter() {
    const l = document.querySelector('.nit-llenc');
    if (!l) return false;
    Object.defineProperty(document, 'pointerLockElement', { get: () => l, configurable: true });
    document.querySelector('.nit-clica')?.classList.add('ocult');
    return true;
  }

  /** Les portes de l'hospital, obertes amb el mètode del motor (sona i tot). */
  function obrePortes() {
    const m = motor();
    if (!m) return 0;
    let n = 0;
    for (const p of m.portes) if (!p.oberta) { m.accionaPorta(p); n++; }
    return n;
  }

  window.__G = {
    gira, inclina, volta, camina, vesA, ruta, salaDe, congela, capa, davant, vesAlLlit,
    fesMirar, fesCurar, fesFitxa, estat, agafaPunter, obrePortes,
    plaCine, duradesCine, mantePlans,
    tecla, prem, dorm, text,
  };
}

module.exports = { installa };
