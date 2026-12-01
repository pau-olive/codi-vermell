/* ==========================================================================
   CODI VERMELL — ELS ZOMBIS, LES PISTOLES I ELS DISPARS
   --------------------------------------------------------------------------
   Tot el que l'onada té de 3D i que no són llits ni gent de l'hospital:

     · els zombis (`vista.zombis`), amb el model de `model/zombi.glb` i les
       seves animacions (idle, walk, run, attack, death) o, si el fitxer no hi
       és, un cos procedural que camina, estira els braços i cau;
     · el zombi zero (boss): `model/zombi-boss.glb` o el mateix cos més gran,
       més fosc i amb els ulls encesos;
     · les pistoles per terra (`vista.pistoles`), amb un far de llum perquè es
       vegin de lluny dins l'hospital fosc;
     · la pistola a la mà del jugador, el fogonazo, el traçador i l'impacte.

   El servidor és qui mana: aquí només es dibuixa el que diu la vista i es
   suavitza el moviment entre dues vistes (arriben cada ~0,7 s).

   Cap GLB és obligatori. Els tres es baixen en segon pla i, mentre no han
   arribat (o si no hi són), el joc es juga igual amb les peces procedurals.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { Rig, preparaModelAmb, carrega, RUTA_ZOMBIS, RESPALDO_ZOMBIS } from './rigs.js';

const RUTES = {
  zombi: 'model/zombi.glb',
  boss: 'model/zombi-boss.glb',
  pistola: 'model/pistola.glb',
};

/** Alçada d'un zombi normal, en metres, i de qui hi fa de boss. */
const ALCADA = 1.8;
const ALCADA_BOSS = 2.7;
const ESCALA_ZOMBI = 1.5; // 23/10: zombis molt més grans (el radi de tret del servidor creix igual)
const ESCALA_BOSS = 1.3;

/** Quant triga un cos mort a desaparèixer de l'escena, en segons. */
const TEMPS_CADAVER = 4;

/**
 * Noms de clip que es reconeixen als GLB (en minúscules, per «conté»). Qualsevol
 * animació d'aquesta llista es carrega; les que no hi són es fan amb un clip
 * proper (córrer → caminar, atordit → quiet) perquè un model amb menys
 * animacions funcioni igual.
 */
const ALIES = {
  idle: ['idle', 'stand', 'quiet'],
  walk: ['walk', 'shamble', 'cam'],
  run: ['run', 'sprint', 'corr'],
  attack: ['attack', 'bite', 'punch', 'atac', 'swipe'],
  death: ['death', 'die', 'dead', 'mor'],
  stun: ['stun', 'dazed', 'stagger', 'atord'],
  scream: ['scream', 'roar', 'crit'],
  crawl: ['crawl', 'arrossega'],
};

const RAD_ABAST_TRAÇADOR = 45;

const MAT = {
  pell: () => new THREE.MeshLambertMaterial({ color: 0x7c9a6a }),
  roba: () => new THREE.MeshLambertMaterial({ color: 0x4a5a5f }),
  roba2: () => new THREE.MeshLambertMaterial({ color: 0x5b3a3a }),
  ull: () => new THREE.MeshBasicMaterial({ color: 0xffe14a }),
  ullBoss: () => new THREE.MeshBasicMaterial({ color: 0xff2020 }),
  metall: () => new THREE.MeshLambertMaterial({ color: 0x23282c }),
  metall2: () => new THREE.MeshLambertMaterial({ color: 0x4b545a }),
};

/** El cos de reserva d'un zombi. Mira cap a +Z, com un GLB de Blender. */
function cosProcedural(boss) {
  const g = new THREE.Group();
  const pell = boss ? new THREE.MeshLambertMaterial({ color: 0x8a4a3c }) : MAT.pell();
  const roba = boss ? new THREE.MeshLambertMaterial({ color: 0x2b1417 }) : MAT.roba();
  const pantalo = boss ? new THREE.MeshLambertMaterial({ color: 0x1b1214 }) : MAT.roba2();

  const tors = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 0.28), roba);
  tors.position.y = 1.18;
  tors.rotation.x = 0.18; // una mica encorbat
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), pell);
  cap.position.set(0, 1.64, 0.06);
  const ullE = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), boss ? MAT.ullBoss() : MAT.ull());
  ullE.position.set(-0.07, 1.67, 0.21);
  const ullD = ullE.clone();
  ullD.position.x = 0.07;

  const braç = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.4, 0.04);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.12), pell);
    m.position.y = -0.3;
    pivot.add(m);
    pivot.rotation.x = -1.35;
    return pivot;
  };
  const bE = braç(-0.34);
  const bD = braç(0.34);

  const cama = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.82, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.82, 0.17), pantalo);
    m.position.y = -0.41;
    pivot.add(m);
    return pivot;
  };
  const cE = cama(-0.14);
  const cD = cama(0.14);

  g.add(tors, cap, ullE, ullD, bE, bD, cE, cD);
  g.userData = { bE, bD, cE, cD, tors, cap };
  if (boss) g.scale.setScalar(ALCADA_BOSS / 1.85);
  return g;
}

/** La barra de vida que va al damunt de cada zombi (un sprite amb canvas). */
function creaBarra(boss) {
  const llenc = document.createElement('canvas');
  llenc.width = 96;
  llenc.height = 12;
  const tex = new THREE.CanvasTexture(llenc);
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(boss ? 1.5 : 0.9, boss ? 0.19 : 0.115, 1);
  sprite.renderOrder = 10;
  return { sprite, llenc, tex, ultim: null };
}

function pintaBarra(b, fraccio, boss) {
  const clau = Math.round(fraccio * 48);
  if (b.ultim === clau) return;
  b.ultim = clau;
  const c = b.llenc.getContext('2d');
  c.clearRect(0, 0, 96, 12);
  c.fillStyle = 'rgba(0,0,0,.72)';
  c.fillRect(0, 0, 96, 12);
  c.fillStyle = boss ? '#ff8a3d' : '#ff4d5e';
  c.fillRect(2, 2, Math.max(0, 92 * fraccio), 8);
  b.tex.needsUpdate = true;
}

/** Una pistola procedural: serveix per terra i a la mà. Canó cap a -Z. */
function pistolaProcedural() {
  const g = new THREE.Group();
  const cos = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.26), MAT.metall());
  cos.position.set(0, 0.04, -0.03);
  const can = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.1), MAT.metall2());
  can.position.set(0, 0.045, -0.2);
  const mànec = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.06), MAT.metall());
  mànec.position.set(0, -0.04, 0.06);
  mànec.rotation.x = -0.25;
  g.add(cos, can, mànec);
  return g;
}

export { cosProcedural };

export class Zombis {
  constructor(escena, camera, so) {
    this.escena = escena;
    this.camera = camera;
    this.so = so;
    this.ents = new Map(); // zombis: id -> entitat
    this.pistoles = new Map(); // pistoles per terra: id -> entitat
    this.fx = []; // efectes de curta vida
    this.modelsRig = null;
    this.gltfPistola = null;
    this.estat = { zombi: false, boss: false, pistola: false };

    // La càmera ha d'estar a l'escena perquè la pistola de la mà (filla de la
    // càmera) es pinti.
    escena.add(camera);
    this.mà = this.muntaMà();
    this.mà.visible = false;
    camera.add(this.mà);
    this.retrocés = 0;
    this.llumDispar = new THREE.PointLight(0xffd9a0, 0, 14, 1.6);
    this.llumDispar.position.set(0.15, -0.1, -0.9);
    camera.add(this.llumDispar);
    this.tFlaix = 0;

    this.preparat = this.carregaModels();
  }

  /* -------------------------------------------------------------- models */

  async carregaModels() {
    // Els zombis (i el boss) amb tres nivells de detall i totes les animacions
    // (`rigs.js`, docs/models.md); la pistola, un sol GLB.
    const [z, z2, c, b, g] = await Promise.all([
      preparaModelAmb('zombi', [RUTA_ZOMBIS, RESPALDO_ZOMBIS]),
      preparaModelAmb('zombi2', [RUTA_ZOMBIS, RESPALDO_ZOMBIS]),
      preparaModelAmb('zombi-corredor', [RUTA_ZOMBIS, RESPALDO_ZOMBIS]),
      preparaModelAmb('zombi-boss', [RUTA_ZOMBIS, RESPALDO_ZOMBIS]),
      carrega(`${RUTA_ZOMBIS}/pistola.glb`).then((g) => g || carrega(RUTES.pistola)),
    ]);
    // Si a la ruta nova falta algun (o és la versió d'abans, que només en té dos), cau en el zombi normal.
    this.modelsRig = { zombi: z, zombi2: z2 || z, corredor: c || z, boss: b };
    this.estat = { zombi: !!z, boss: !!b, pistola: !!g };
    this.gltfPistola = g;
    // Si algun zombi ja és a l'escena amb el cos de reserva, se li canvia.
    for (const e of this.ents.values()) this.posaModel(e);
    for (const p of this.pistoles.values()) this.posaModelPistola(p);
    this.posaPistolaMa();
  }

  /** El cos modelat d'un zombi (clon amb esquelet propi dels tres nivells). */
  posaModel(e) {
    if (e.rig || !this.modelsRig) return;
    // Variants: el zombi zero, el corredor (`tipus` del servidor) i dos zombis normals alternats pel número de l'id.
    const n = Number(String(e.id).replace(/\D/g, '')) || 0;
    const m = (e.boss && this.modelsRig.boss)
      || (e.dades?.tipus === 'corredor' && this.modelsRig.corredor)
      || (n % 2 ? this.modelsRig.zombi2 : this.modelsRig.zombi);
    if (!m) return;
    const rig = new Rig(m);
    // El boss sense model propi: el mateix zombi, més gran.
    if (e.boss && !this.modelsRig.boss) rig.grup.scale.setScalar(ALCADA_BOSS / ALCADA);
    e.grup.remove(e.proc);
    e.grup.add(rig.grup);
    e.rig = rig;
    e.model = rig.grup;
    rig.estat('idle');
  }

  async posaModelPistola(p) {
    if (!this.gltfPistola || p.model) return;
    const m = this.gltfPistola.scene.clone(true);
    const caixa = new THREE.Box3().setFromObject(m);
    const llarg = Math.max(caixa.max.x - caixa.min.x, caixa.max.z - caixa.min.z, 0.01);
    m.scale.setScalar(0.75 / llarg); // 22/10: ben gran, inconfusible
    p.cos.remove(p.proc);
    p.cos.add(m);
    p.model = m;
  }

  /* ------------------------------------------------------- sincronització */

  /** Posa a l'escena el que diu la vista: zombis i pistoles. */
  actualitza(v) {
    const zs = v.zombis || [];
    const vistos = new Set();
    for (const z of zs) {
      vistos.add(z.id);
      let e = this.ents.get(z.id);
      if (!e) e = this.crea(z);
      if (e.vidaAbans != null && z.vida < e.vidaAbans && z.estat !== 'mort') e.hitT = 0.45;
      e.vidaAbans = z.vida;
      e.dades = z;
      this.nouSnapshot(e, z);
      const abans = e.estatSrv;
      e.estatSrv = z.estat;
      if (z.estat === 'mort' && !e.mort) this.mor(e);
      if (!e.mort && z.estat !== abans && (z.estat === 'persegueix' || z.estat === 'ataca')) this.grunyeix(e);

    }
    // Un zombi que el servidor ja no envia ha mort i s'ha netejat.
    for (const [id, e] of this.ents) {
      if (!vistos.has(id) && !e.mort) this.mor(e);
    }

    const ps = v.pistoles || [];
    const vistes = new Set();
    for (const p of ps) {
      vistes.add(p.id);
      let e = this.pistoles.get(p.id);
      if (!e) e = this.creaPistola(p);
      e.dades = p;
    }
    for (const [id, e] of this.pistoles) {
      if (vistes.has(id)) continue;
      this.escena.remove(e.grup);
      this.pistoles.delete(id);
    }
  }

  /**
   * Una actualització del servidor (~cada 0,5-0,7 s): s'apunta la posició i se'n treu la
   * velocitat real (m/s) entre dues actualitzacions; `anima` hi extrapola un moment
   * (curt, per no passar-se) i s'hi acosta sense frenades.
   */
  nouSnapshot(e, z) {
    const ara = performance.now() / 1000;
    const dtS = ara - e.tSnap;
    if (e.tSnap > 0 && dtS > 0.05) {
      const dx = z.x - e.tx;
      const dz = z.z - e.tz;
      const d = Math.hypot(dx, dz);
      if (d < 0.06) {
        e.svx *= 0.3;
        e.svz *= 0.3;
      } else if (d > 6) {
        e.salta = true; // teletransport real (reneix, convertit...): sense lliscar
        e.svx = e.svz = 0;
      } else {
        const v = Math.min(d / dtS, 4.5);
        const nx = (dx / d) * v;
        const nz = (dz / d) * v;
        e.svx = e.svx * 0.35 + nx * 0.65;
        e.svz = e.svz * 0.35 + nz * 0.65;
      }
    }
    e.tSnap = ara;
    e.tx = z.x;
    e.tz = z.z;
    e.srvRot = z.rot;
  }

  crea(z) {
    const grup = new THREE.Group();
    grup.position.set(z.x, 0, z.z);
    const proc = cosProcedural(!!z.boss);
    grup.add(proc);
    const barra = creaBarra(!!z.boss);
    barra.sprite.position.y = z.boss ? 3.1 : 2.1;
    // 23/10: sense barra de vida damunt dels zombis (ni el zero)
    if (z.boss) {
      const llum = new THREE.PointLight(0xff2a1a, 1.6, 9, 1.8);
      llum.position.y = 1.6;
      grup.add(llum);
    }
    grup.scale.setScalar(z.boss ? ESCALA_BOSS : ESCALA_ZOMBI); // 23/10: molt més grans
    this.escena.add(grup);
    const e = {
      id: z.id, grup, proc, barra, boss: !!z.boss, dades: z,
      x: z.x, z: z.z, tx: z.x, tz: z.z, yaw: z.rot || 0, svx: 0, svz: 0, tSnap: 0, vel: 0, srvRot: z.rot || 0, salta: false, corrent: false, caminant: false,
      fase: Math.random() * 6.28, mort: false, tMort: 0, model: null, rig: null, hitT: 0, vidaAbans: z.vida, roar: false,
      estatSrv: null, ultimGrunyit: -99, caiguda: 0,
    };
    this.ents.set(z.id, e);
    this.posaModel(e);
    return e;
  }

  creaPistola(p) {
    const grup = new THREE.Group();
    grup.position.set(p.x, 0, p.z);
    const cos = new THREE.Group();
    const proc = pistolaProcedural();
    proc.scale.setScalar(2.6);
    cos.add(proc);
    cos.position.y = 0.55;
    // Un far de llum i un anell a terra: dins d'un hospital fosc, una pistola
    // petita és invisible a deu metres, i l'única feina d'aquesta peça és
    // que la trobis.
    const far = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 6, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    far.position.y = 3;
    const anell = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.85, 28),
      new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    anell.rotation.x = -Math.PI / 2;
    anell.position.y = 0.03;
    const llum = new THREE.PointLight(0xffa640, 4, 12, 1.4);
    llum.position.y = 0.9;
    grup.add(cos, far, anell, llum);
    this.escena.add(grup);
    const e = { id: p.id, grup, cos, proc, far, anell, llum, dades: p, fase: Math.random() * 6.28, model: null };
    this.pistoles.set(p.id, e);
    this.posaModelPistola(e);
    return e;
  }

  mor(e) {
    e.mort = true;
    e.tMort = 0;
    e.barra.sprite.visible = false;
    e.rig?.estat('death', ['death_forward', 'death_side'], { repeteix: false, fosa: 0.1 });
  }

  /** On hi ha el zombi viu més a prop d'un punt (per al traçador i la fletxa). */
  elMesProper(x, z, { boss = false } = {}) {
    let millor = null;
    for (const e of this.ents.values()) {
      if (e.mort) continue;
      if (boss && !e.boss) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (!millor || d < millor.dist) millor = { zombi: e, dist: d };
    }
    return millor;
  }

  viusEn() {
    let n = 0;
    for (const e of this.ents.values()) if (!e.mort) n++;
    return n;
  }

  /* ------------------------------------------------------------- animació */

  anima(t, dt, jugador) {
    for (const [id, e] of this.ents) {
      dt = Math.min(dt, 0.1);
      const ant = { x: e.x, z: e.z };
      // Objectiu = última posició del servidor + velocitat * temps transcorregut (extrapolació
      // curta, màx. 0,6 s). S'hi va a velocitat pròpia + una correcció suau: segueix constant
      // en comptes de lliscar i parar a cada actualització.
      const edat = Math.min(0.6, Math.max(0, performance.now() / 1000 - e.tSnap));
      const objX = e.tx + e.svx * edat;
      const objZ = e.tz + e.svz * edat;
      if (e.salta || Math.hypot(objX - e.x, objZ - e.z) > 7) {
        e.x = e.tx; e.z = e.tz; e.salta = false; e.vel = 0;
      } else {
        e.x += e.svx * dt + (objX - e.x) * Math.min(1, dt * 3.5);
        e.z += e.svz * dt + (objZ - e.z) * Math.min(1, dt * 3.5);
      }
      const vInst = Math.hypot(e.x - ant.x, e.z - ant.z) / Math.max(dt, 0.001);
      e.vel += (vInst - e.vel) * Math.min(1, dt * 6);
      const vel = e.vel;
      e.grup.position.set(e.x, 0, e.z);

      if (e.mort) {
        e.tMort += dt;
        if (!e.rig) {
          // Cau cap enrere i s'enfonsa una mica.
          const f = Math.min(1, e.tMort / 0.7);
          e.proc.rotation.x = -f * (Math.PI / 2);
          e.proc.position.y = f * 0.12;
        }
        e.rig?.update(dt, Math.hypot(e.x - this.camera.position.x, e.z - this.camera.position.z));
        if (e.tMort > TEMPS_CADAVER - 1) {
          const f = (e.tMort - (TEMPS_CADAVER - 1));
          e.grup.position.y = -f * 0.5;
        }
        if (e.tMort > TEMPS_CADAVER) {
          this.escena.remove(e.grup);
          this.ents.delete(id);
        }
        continue;
      }

      // Cap on mira: cap on va (direcció suavitzada); parat o atacant, cap on diu el servidor.
      // El gir té velocitat màxima: els normals giren lents, els corredors de pressa.
      let yawObj = e.yaw;
      const sp = Math.hypot(e.svx, e.svz);
      if (sp > 0.3 && vel > 0.25) yawObj = Math.atan2(e.svx, e.svz);
      else if (e.srvRot != null) yawObj = e.srvRot;
      if (e.estatSrv === 'ataca' && jugador) {
        const d = Math.hypot(jugador.x - e.x, jugador.z - e.z);
        if (d < 4) yawObj = Math.atan2(jugador.x - e.x, jugador.z - e.z);
      }
      let dy = yawObj - e.yaw;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const giroMax = (e.boss ? 2.2 : e.dades?.tipus === 'corredor' ? 6 : 3.2) * dt;
      const pasGir = Math.abs(dy) * Math.min(1, dt * 7);
      e.yaw += Math.sign(dy) * Math.min(Math.abs(dy), pasGir, giroMax);
      e.grup.rotation.y = e.yaw;

      const esCorredor = e.dades?.tipus === 'corredor';
      // Córrer / caminar segons la velocitat REAL (amb histèresi), no només l'estat del servidor.
      e.corrent = e.estatSrv === 'persegueix' && vel > (e.corrent ? 1.5 : 1.9);
      const corre = e.corrent;
      const ataca = e.estatSrv === 'ataca';
      if (e.rig) {
        const r = e.rig;
        const atordit = /atord|stun/.test(e.estatSrv || '');
        const frac = e.dades?.vidaMax ? e.dades.vida / e.dades.vidaMax : 1;
        e.hitT = Math.max(0, e.hitT - dt);
        // Un cop rebut es nota: el clip `hit` va per damunt de tot mig segon.
        let nom;
        let alt = [];
        let opcions = {};
        if (e.hitT > 0 && r.tens('hit')) { nom = 'hit'; alt = ['idle']; opcions = { repeteix: false, fosa: 0.05 }; }
        else if (e.dades?.porta && r.tens('bang_door')) nom = 'bang_door';
        else if (atordit) { nom = 'stunned'; alt = ['idle']; }
        else if (ataca) {
          const tria = e.boss ? ['attack', 'slam'] : ['attack', 'attack_bite'];
          nom = tria[Math.floor(t * 0.7 + e.fase) % tria.length];
          alt = ['attack'];
        } else if (corre) { nom = frac < 0.35 ? 'limp' : 'run'; alt = ['walk']; }
        else if (vel > (e.caminant ? 0.15 : 0.3)) { nom = frac < 0.35 ? 'limp' : 'walk'; alt = ['walk']; }
        else { nom = 'idle'; }
        // El boss s'anuncia amb un bram la primera vegada que et persegueix.
        if (e.boss && corre && !e.roar && r.tens('roar')) {
          e.roar = true;
          e.roarT = 2.2;
        }
        e.roarT = Math.max(0, (e.roarT || 0) - dt);
        if (e.roarT > 0) { nom = 'roar'; alt = ['idle']; opcions = {}; }
        // Un clip d'una sola vegada que ja ha acabat no es queda enganxat.
        if (r.cur && !r.cur.repeteix && !r.cur.accio?.isRunning?.() && nom !== r.cur.nom) r.cur = null;
        e.caminant = nom === 'walk' || nom === 'limp' || nom === 'run';
        if (r.cur?.nom !== nom) {
          const loco = (n) => n === 'walk' || n === 'run' || n === 'limp';
          // Caminar <-> córrer manté la fase del pas (sense patinar) i es fon 0,25 s.
          if (loco(nom) && loco(r.cur?.nom)) opcions = { ...opcions, fosa: 0.25, sincro: true };
          else if (nom === 'idle' || loco(nom)) opcions = { ...opcions, fosa: 0.3 };
          r.estat(nom, alt, opcions);
        }
        if (r.cur?.accio && (nom === 'walk' || nom === 'limp')) r.cur.accio.timeScale = Math.min(1.7, Math.max(0.45, vel / 1.0));
        if (r.cur?.accio && nom === 'run') r.cur.accio.timeScale = Math.min(1.5, Math.max(0.6, vel / 2.8));
        // Amenaçador: els normals gronxen el cos; els corredors es llancen endavant.
        if (e.model && !e.boss) {
          const moure = Math.min(1, vel / 1.0);
          e.model.rotation.z = Math.sin(t * 1.6 + e.fase) * 0.06 * moure;
          e.model.rotation.x = esCorredor ? (corre ? 0.16 : 0.04) : 0.05 * moure;
        }
        r.update(dt, Math.hypot(e.x - this.camera.position.x, e.z - this.camera.position.z));
      } else {
        // Cos procedural: pas de zombi, braços endavant, atac amb cop.
        const u = e.proc.userData;
        const vit = (ataca ? 0 : corre ? 9 : vel > 0.2 ? 5 : 1.2);
        e.fase += dt * vit;
        const bal = Math.sin(e.fase);
        const amp = vel > 0.2 ? 0.7 : 0.08;
        u.cE.rotation.x = bal * amp;
        u.cD.rotation.x = -bal * amp;
        const braços = ataca ? -1.2 + Math.sin(t * 14) * 0.7 : -1.35 + Math.sin(e.fase * 0.5) * 0.12;
        u.bE.rotation.x = braços;
        u.bD.rotation.x = ataca ? -1.2 + Math.sin(t * 14 + 1.5) * 0.7 : braços;
        u.tors.rotation.x = 0.18 + (corre ? 0.22 : 0);
        e.proc.position.y = Math.abs(Math.sin(e.fase)) * (vel > 0.2 ? 0.04 : 0);
      }
    }

    for (const p of this.pistoles.values()) {
      p.cos.position.y = 0.55 + Math.sin(t * 2.2 + p.fase) * 0.07;
      p.cos.rotation.y = t * 1.3 + p.fase;
      p.far.material.opacity = 0.6 + Math.abs(Math.sin(t * 2 + p.fase)) * 0.35;
      p.anell.scale.setScalar(1 + Math.sin(t * 3 + p.fase) * 0.1);
    }

    // La pistola a la mà: es recupera del retrocés i se sacseja en caminar.
    this.retrocés = Math.max(0, this.retrocés - dt * 7);
    this.mà.position.set(0.24, -0.2 + Math.sin(t * 1.5) * 0.004, -0.48 + this.retrocés * 0.07);
    this.mà.rotation.x = this.retrocés * 0.35;

    if (this.tFlaix > 0) {
      this.tFlaix -= dt;
      this.llumDispar.intensity = this.tFlaix > 0 ? 7 * (this.tFlaix / 0.07) : 0;
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.edat += dt;
      const q = f.edat / f.vida;
      if (q >= 1) {
        this.escena.remove(f.obj);
        f.obj.geometry?.dispose?.();
        f.obj.material?.dispose?.();
        this.fx.splice(i, 1);
        continue;
      }
      f.obj.material.opacity = (1 - q) * (f.opac ?? 1);
      if (f.vel) {
        f.obj.position.addScaledVector(f.vel, dt);
        f.vel.y -= 5 * dt;
      }
    }
  }

  /* ----------------------------------------------------- pistola a la mà */

  /** La pistola de la mà, amb el model de `pistola.glb` (canó cap a -Z, origen al mànec). */
  posaPistolaMa() {
    if (!this.gltfPistola || this.mà.userData.model) return;
    const flaix = this.mà.userData.flaix;
    for (const f of [...this.mà.children]) if (f !== flaix) this.mà.remove(f);
    const m = this.gltfPistola.scene.clone(true);
    m.traverse((o) => { if (o.isMesh) o.renderOrder = 20; });
    this.mà.scale.setScalar(1.25);
    this.mà.add(m);
    this.mà.userData.model = m;
  }

  muntaMà() {
    const g = pistolaProcedural();
    g.scale.setScalar(1.35);
    // Quan l'ensenya la càmera, el canó apunta cap endavant (-Z).
    // Un fogonazo rodó i suau (un quadrat blanc a un pam de la càmera es veia com una caixa).
    const llenc = document.createElement('canvas');
    llenc.width = llenc.height = 64;
    const cx = llenc.getContext('2d');
    const grad = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,240,200,1)');
    grad.addColorStop(0.4, 'rgba(255,190,90,.55)');
    grad.addColorStop(1, 'rgba(255,150,40,0)');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, 64, 64);
    const flaix = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(llenc), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }),
    );
    flaix.scale.set(0.16, 0.16, 1);
    flaix.position.set(0, 0.05, -0.34);
    g.add(flaix);
    g.userData.flaix = flaix;
    g.traverse((o) => {
      if (o.isMesh) o.renderOrder = 20;
    });
    return g;
  }

  mostraMà(si) {
    this.mà.visible = !!si;
  }

  /* --------------------------------------------------------------- dispars */

  /**
   * Un tret: fogonazo, traçador cap on apunta la càmera, impacte al primer
   * zombi que tingui a la línia i so. Torna el zombi que s'ha encertat.
   */
  dispara() {
    const cam = this.camera;
    const origen = new THREE.Vector3();
    cam.getWorldPosition(origen);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
    const horiz = new THREE.Vector2(dir.x, dir.z);
    const h = horiz.length() || 1;

    // Primer zombi viu a la línia de tir (en planta; l'alçada no compta gaire
    // en un joc on el servidor apunta només amb dx/dz).
    let tocat = null;
    let distTocat = RAD_ABAST_TRAÇADOR;
    for (const e of this.ents.values()) {
      if (e.mort) continue;
      const rx = e.x - origen.x;
      const rz = e.z - origen.z;
      const al_llarg = (rx * dir.x + rz * dir.z) / (h * h);
      if (al_llarg <= 0 || al_llarg * h > RAD_ABAST_TRAÇADOR) continue;
      const perp = Math.abs(rx * dir.z - rz * dir.x) / h;
      if (perp < (e.boss ? 0.8 : 0.55) && al_llarg * h < distTocat) {
        tocat = e;
        distTocat = al_llarg * h;
      }
    }

    const boca = origen.clone().add(dir.clone().multiplyScalar(0.7));
    boca.y -= 0.12;
    boca.x += Math.cos(cam.rotation.y) * 0.15;
    boca.z += -Math.sin(cam.rotation.y) * 0.15;
    const fi = tocat
      ? new THREE.Vector3(tocat.x, tocat.boss ? 1.5 : 1.15, tocat.z)
      : origen.clone().add(dir.clone().multiplyScalar(RAD_ABAST_TRAÇADOR));
    this.traçador(boca, fi);
    if (tocat) this.impacte(fi, tocat.boss);

    this.retrocés = 1;
    this.tFlaix = 0.07;
    this.llumDispar.intensity = 7;
    const fl = this.mà.userData.flaix;
    fl.material.opacity = 1;
    setTimeout(() => {
      fl.material.opacity = 0;
    }, 60);
    this.soDispar();
    return tocat ? tocat.dades : null;
  }

  /** El tret d'un altre jugador o bot (`vista.trets`): traçador i, si toca, impacte. */
  tretAlie(t) {
    const a = new THREE.Vector3(t.x, 1.35, t.z);
    const fi = a.clone().add(new THREE.Vector3(t.dx, 0, t.dz).multiplyScalar(t.impacte ? 10 : 24));
    this.traçador(a.add(new THREE.Vector3(t.dx * 0.5, 0, t.dz * 0.5)), fi);
    if (t.impacte) this.impacte(fi.clone().setY(1.15), false);
    this.so?.bufec?.({ f0: 3000, f1: 300, q: 0.8, pic: 0.35, durada: 0.12, atac: 0.001, font: { x: t.x, z: t.z }, eco: 'passadis' });
  }

  traçador(a, b) {
    const long = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(0.012, 0.012, 1, 5);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a).lerp(b, 0.5);
    m.scale.set(1, long, 1);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    this.escena.add(m);
    this.fx.push({ obj: m, edat: 0, vida: 0.12 });
  }

  impacte(punt, boss) {
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({ color: boss ? 0xff8a3d : 0xb01a28, transparent: true, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.scale.setScalar(0.07 + Math.random() * 0.06);
      s.position.copy(punt);
      this.escena.add(s);
      this.fx.push({
        obj: s,
        edat: 0,
        vida: 0.35 + Math.random() * 0.2,
        vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3),
      });
    }
  }

  /* ----------------------------------------------------------------- so */

  soDispar() {
    const so = this.so;
    if (!so?.bufec) return;
    so.bufec({ f0: 4200, f1: 260, q: 0.8, pic: 0.75, durada: 0.16, atac: 0.001, eco: 'passadis' });
    so.to('square', 190, 45, { pic: 0.32, durada: 0.13, atac: 0.001, talla: 700, eco: 'passadis' });
  }

  soBuida() {
    this.so?.to?.('square', 1100, 700, { pic: 0.1, durada: 0.04, atac: 0.002, eco: 'sec', varia: 0 });
  }

  soAgafa() {
    this.so?.to?.('triangle', 330, 330, { pic: 0.16, durada: 0.07, atac: 0.003, eco: 'sec', varia: 0 });
    this.so?.to?.('triangle', 660, 660, { pic: 0.14, durada: 0.12, atac: 0.003, retard: 0.07, eco: 'sec', varia: 0 });
  }

  soRebut() {
    this.so?.bufec?.({ f0: 600, f1: 120, q: 0.8, pic: 0.5, durada: 0.2, atac: 0.002, eco: 'sec' });
    this.so?.to?.('sawtooth', 120, 60, { pic: 0.22, durada: 0.22, atac: 0.003, talla: 500, eco: 'sec' });
  }

  grunyeix(e) {
    const ara = performance.now() / 1000;
    if (ara - e.ultimGrunyit < 3.5) return;
    e.ultimGrunyit = ara;
    const so = this.so;
    if (!so?.to) return;
    const font = { x: e.x, z: e.z };
    const base = e.boss ? 52 : 78 + Math.random() * 25;
    so.to('sawtooth', base * 1.5, base, { pic: e.boss ? 0.5 : 0.3, durada: e.boss ? 1.1 : 0.7, atac: 0.08, talla: 380, font, eco: 'passadis', varia: 0.05 });
    so.bufec?.({ f0: 500, f1: 150, q: 2, pic: 0.18, durada: 0.6, atac: 0.1, font, eco: 'passadis' });
  }

  /* ---------------------------------------------------------------- neteja */

  buida() {
    for (const e of this.ents.values()) this.escena.remove(e.grup);
    for (const p of this.pistoles.values()) this.escena.remove(p.grup);
    for (const f of this.fx) this.escena.remove(f.obj);
    this.ents.clear();
    this.pistoles.clear();
    this.fx = [];
  }

  destrueix() {
    this.buida();
    this.camera.remove(this.mà);
    this.camera.remove(this.llumDispar);
  }
}
