/* ==========================================================================
   CODI VERMELL — LA GENT D'AMBIENT, amb els models nous
   --------------------------------------------------------------------------
   La població de l'hospital (`mon.GENT`, a `personatges.js`) fa servir les
   figures antigues, de caricatura. Aquí se SUBSTITUEIXEN pels GLB nous
   (`persones-reals.js`): cada figura vella s'amaga i al seu lloc hi va una
   persona del model que toca (metge, infermera, seguretat; els familiars i
   els pacients, el pijama), amb la postura que li correspon (escriure,
   seure, empènyer, parlar) i, si camina, caminant. Els pacients estirats
   fan la pose final de `death` (el cos tombat) damunt del llit.

   Si els models no arriben, queden les figures velles: no es queda buit.
   ========================================================================== */

import { PersonesReals } from './persones-reals.js';

const MODEL = { metge: 'metge', infermer: 'infermera', zelador: 'seguretat', familiar: 'pacient', periodista: 'seguretat', pacient: 'pacient' };
const POSE = { escriu: 'write', assegut: 'sit', empeny: 'push', parla: 'talk', mobil: 'call', microfon: 'talk', camera: 'idle' };
/** Alçada del matalàs, on s'estira el pacient. */
const ALT_LLIT = 0.62;

export class GentReal {
  constructor(joc) {
    this.joc = joc;
    this.llista = [];
  }

  async munta() {
    await PersonesReals.preparat;
    if (!PersonesReals.llest || !this.joc.motor) return this;
    const gent = this.joc.motor.gent;
    const escena = this.joc.motor.escena;
    for (const p of gent.gent.slice(0, gent.ambients ?? gent.gent.length)) {
      const nom = MODEL[p.ofici] || 'metge';
      const persona = PersonesReals.model(nom);
      if (!persona) continue;
      const estirat = p.postura === 'estirat' || (p.llit !== undefined && p.ofici === 'pacient' && !p.ruta && p.estirat);
      p.grup.parent?.remove(p.grup); // la figura vella FORA de l'escena (no nomes amagada): una sola persona per cap
      persona.grup.position.copy(p.grup.position);
      persona.grup.rotation.y = p.grup.rotation.y;
      if (estirat) persona.grup.position.y = ALT_LLIT;
      escena.add(persona.grup);
      this.llista.push({ p, persona, estirat, pose: p.ruta ? null : POSE[p.postura] || null, ant: p.grup.position.clone() });
    }
    return this;
  }

  /** Cada fotograma: segueix la figura vella (que camina o no) i anima la nova. */
  fotograma(dt) {
    if (!this.llista.length) return;
    const cam = this.joc.motor.camera.position;
    for (const e of this.llista) {
      const g = e.p.grup;
      // La figura vella continua fent el recorregut: la nova en copia el lloc.
      e.persona.grup.position.x = g.position.x;
      e.persona.grup.position.z = g.position.z;
      e.persona.grup.rotation.y = g.rotation.y;
      if (g.visible) g.visible = false; // `actualitzaLOD` la pot tornar a encendre
      const dist = Math.hypot(g.position.x - cam.x, g.position.z - cam.z);
      const vel = Math.hypot(g.position.x - e.ant.x, g.position.z - e.ant.z) / Math.max(dt, 1e-3);
      e.ant.copy(g.position);
      e.persona.actualitza(dt, { vel, dist, pose: e.pose, viu: !e.estirat });
    }
  }
}
