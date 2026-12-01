/* ==========================================================================
   CODI VERMELL — PERSONES REALISTES (els companys), amb animació per estat
   --------------------------------------------------------------------------
   Un model per càrrec (`model/personas/`: metge, infermera, seguretat; el
   pacient és per als ferits) amb tres nivells de detall i `AnimationMixer`
   (vegeu `rigs.js` i docs/models.md). L'estat es tria de les dades que ja hi
   ha: la velocitat a què es mou, què fa (`mirant`/`curant`), si ha disparat i
   si és mort. Els companys de `llits.js` el fan servir quan és carregat; si
   falta qualsevol GLB, el joc segueix amb les figures de sempre.

       PersonesReals.preparat          Promise que es resol quan són llestos
       PersonesReals.llest             true quan ho són
       PersonesReals.crea(rol)         → Persona | null
       persona.actualitza(dt, {vel, dist, accio, viu})
       persona.dispara()               un tret: apunta, dispara i guarda l'arma
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { Rig, preparaModelAmb, carrega, RUTA_PERSONES, RUTA_ZOMBIS, RESPALDO_PERSONES } from './rigs.js';

/** Quin model fa cada càrrec. Comunicació comparteix el metge (en porta la gorra de color al rètol). */
const MODEL_ROL = {
  direccio: 'metge',
  infermeria: 'infermera',
  logistica: 'seguretat',
  comunicacio: 'infermera',
};
const NOMS = ['metge', 'infermera', 'seguretat', 'pacient'];

/** Quant de temps es veu l'arma a la mà després d'un tret. */
const SEGONS_ARMAT = 5;

const models = {};
let pistola = null;

export const PersonesReals = {
  llest: false,
  preparat: null,

  crea(rol) {
    if (!this.llest) return null;
    const m = models[MODEL_ROL[rol]] || models.metge;
    return m ? new Persona(m) : null;
  },

  /** Una persona amb el model `nom` (metge, infermera, seguretat o pacient). */
  model(nom) {
    return this.llest && models[nom] ? new Persona(models[nom]) : null;
  },

  /** El model de pacient (llits): per ara només es carrega. */
  pacient() {
    return models.pacient ? new Persona(models.pacient) : null;
  },
};

PersonesReals.preparat = (async () => {
  try {
    await Promise.all(
      NOMS.map(async (n) => {
        models[n] = await preparaModelAmb(`personas/${n}`, n === 'infermera' ? [RESPALDO_PERSONES] : [RUTA_PERSONES, RESPALDO_PERSONES]) // la infermera v5 te la pell travessant els pantalons: es queda la v4;
      }),
    );
    const g = (await carrega(`${RUTA_ZOMBIS}/pistola.glb`)) || (await carrega('model/pistola.glb'));
    pistola = g?.scene || null;
    PersonesReals.llest = !!(models.metge && models.infermera && models.seguretat);
  } catch {
    PersonesReals.llest = false;
  }
  return PersonesReals.llest;
})();

class Persona {
  constructor(model) {
    this.rig = new Rig(model);
    this.grup = this.rig.grup;
    this.armat = 0;
    this.mort = false;
    this.pistola = null;
    this.rig.estat('idle');
    // L'arma, a la mà dreta (os `hand_r`). Canó cap a -Z i mànec avall al
    // GLB de la pistola; a l'os cal girar-la perquè apunti endavant.
    const os = this.rig.osDe('hand_r');
    if (os && pistola) {
      this.pistola = pistola.clone(true);
      this.pistola.visible = false;
      this.pistola.scale.setScalar(1);
      this.pistola.position.set(0.0, 0.06, 0.04);
      this.pistola.rotation.set(0, Math.PI, Math.PI / 2);
      os.add(this.pistola);
    }
  }

  /** Un tret: surt l'arma, dispara un cop i s'amaga al cap d'uns segons. */
  dispara() {
    if (this.mort) return;
    this.armat = SEGONS_ARMAT;
    this.rig.estat('shoot', ['aim'], { repeteix: false, fosa: 0.05, alAcabar: () => { this.rig.cur = null; } });
    this.tir = 0.5;
  }

  actualitza(dt, { vel = 0, dist = 0, accio = null, viu = true, pose = null } = {}) {
    const r = this.rig;
    if (!viu) {
      if (!this.mort) {
        this.mort = true;
        r.estat('death', ['fall'], { repeteix: false, fosa: 0.1 });
      }
      r.update(dt, dist);
      return;
    }
    if (this.mort) {
      // Reapareix: s'aixeca.
      this.mort = false;
      r.estat('get_up', ['idle'], { repeteix: false, fosa: 0.1, alAcabar: () => { r.cur = null; } });
      this.alsText = 2;
    }
    this.armat = Math.max(0, this.armat - dt);
    this.tir = Math.max(0, (this.tir || 0) - dt);
    this.alsText = Math.max(0, (this.alsText || 0) - dt);
    if (this.pistola) this.pistola.visible = this.armat > 0;

    if (this.tir <= 0 && this.alsText <= 0) {
      let nom;
      let opcions = {};
      if (this.armat > 0 && vel < 0.4) nom = 'aim';
      else if (accio === 'curant') nom = 'treat';
      else if (pose && vel < 0.35) nom = pose;
      else if (accio === 'mirant') nom = 'look_around';
      else if (vel > 3.2) { nom = 'run'; opcions = { vel: Math.min(1.5, vel / 5) }; }
      else if (vel > 0.35) { nom = 'walk'; opcions = { vel: Math.min(1.6, Math.max(0.7, vel / 1.4)) }; }
      else nom = 'idle';
      // Un clip d'una sola vegada que ja ha acabat s'ha d'abandonar.
      if (r.cur && !r.cur.repeteix && r.cur.nom !== 'death') r.cur = null;
      const alt = { aim: ['idle'], treat: ['idle'], look_around: ['idle'], run: ['walk'], write: ['idle'], sit: ['idle'], push: ['walk'], talk: ['idle'], call: ['idle'] }[nom] || ['idle'];
      if (r.cur?.nom !== nom) r.estat(nom, alt, opcions);
      if (r.cur?.accio && opcions.vel) r.cur.accio.timeScale = opcions.vel;
    }
    r.update(dt, dist);
  }
}
