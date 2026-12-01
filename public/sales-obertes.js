/* ==========================================================================
   CODI VERMELL — SALES TANCADES QUE ES VAN OBRINT
   --------------------------------------------------------------------------
   `vista.salesObertes` (ids de sala) diu quines sales són obertes aquesta nit
   i `vista.salesNoves`, les que s'obren just ara. La resta tenen la porta
   TANCADA DE DEBÒ:

     · la fulla porta taulons creuats, una cinta vermella i un cadenat, i el
       vidre és negre (la llum de la sala és apagada: `terror.js`);
     · no es pot obrir (la E diu «la porta no cedeix») i, com que la fulla és
       tancada, no es pot creuar (les col·lisions les porta el motor);
     · el minimapa les mostra fosques i buides;
     · no es pinten els zombis, els pacients ni les pistoles que hi hagi;
     · en començar la nit, la porta de la sala nova s'obre amb animació i so
       (cadenes que cauen i porta que cedeix) i la cinemàtica la pot ensenyar.

   Sense indicadors ni textos: és tot al món.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { SALES, zonaDe } from './mon.js';
import { sfx } from './sfx.js';

const FUSTA = new THREE.MeshLambertMaterial({ color: 0x4a3322 });
const CINTA = new THREE.MeshLambertMaterial({ color: 0xb01212 });
const FERRO = new THREE.MeshLambertMaterial({ color: 0x8a8f94 });

/** Les sales que el servidor obre i tanca (`server/nit.js`, salesObertes). Les altres zones són sempre obertes. */
const SALES_SERVIDOR = ['uci', 'quirofan', 'urgencies', 'magatzem', 'coordinacio', 'infermeria', 'entrada'];

/** La sala (de `mon.SALES`) a la qual dona una porta: la més propera al seu punt. */
function salaDeLaPorta(p) {
  let millor = null;
  for (const s of SALES) {
    const dx = Math.max(s.x[0] - p.x, 0, p.x - s.x[1]);
    const dz = Math.max(s.z[0] - p.z, 0, p.z - s.z[1]);
    const d = Math.hypot(dx, dz);
    if (!millor || d < millor.d) millor = { s, d };
  }
  return millor && millor.d < 2.5 ? millor.s : null;
}

export class SalesObertes {
  constructor(joc) {
    this.joc = joc;
    this.obertes = null; // Set d'ids, o null mentre no se sap res (tot obert)
    this.portes = new Map(); // id de sala -> [{porta, pivot, decor}]
    this.tancadesPortes = new Set(); // ids de porta (per a la E)
    this.nova = null;
  }

  munta() {
    const m = this.joc.motor;
    for (const p of m.portes) {
      const s = salaDeLaPorta(p);
      if (!s) continue;
      if (!this.portes.has(s.id)) this.portes.set(s.id, []);
      this.portes.get(s.id).push({ porta: p, pivot: m.meshPortes.get(p.id), decor: null });
    }
    this.joc.portesTancades = this.tancadesPortes;
    return this;
  }

  /** És tancada la sala amb aquest id? (Sense dades del servidor, no.) */
  esTancada(id) {
    return !!this.obertes && SALES_SERVIDOR.includes(id) && !this.obertes.has(id);
  }

  /** Hi ha alguna cosa dins d'una sala tancada en aquesta posició? */
  dinsTancada(x, z) {
    const s = zonaDe(x, z);
    return !!s && this.esTancada(s.id);
  }

  /** Treu del que es pinta tot el que és dins de sales tancades. */
  filtra(v) {
    if (!this.obertes) return;
    for (const clau of ['zombis', 'ferits', 'pistoles']) {
      if (Array.isArray(v[clau])) v[clau] = v[clau].filter((e) => !this.dinsTancada(e.x, e.z));
    }
  }

  /** Cada vista: tanca les sales que no són obertes i obre les noves. */
  aplica(v) {
    if (!Array.isArray(v.salesObertes)) return;
    const noves = new Set(v.salesNoves || []);
    const fase = v.fase || v.estat;
    // A la cinemàtica, la sala nova encara és tancada: s'obre a mig pla (vegeu `obreNoves`).
    const encaraTancades = fase === 'cinematica' ? noves : new Set();
    const set = new Set(v.salesObertes.filter((id) => !encaraTancades.has(id)));
    const primera = this.obertes == null;
    this.obertes = set;
    this.nova = noves.size ? [...noves][0] : null;
    for (const [id, llista] of this.portes) {
      const tancada = SALES_SERVIDOR.includes(id) && !set.has(id);
      for (const e of llista) {
        if (tancada) this.tanca(e, primera);
        else if (e.decor) this.obre(e);
      }
    }
    this.joc.terror?.posaTancades?.(this.obertes, SALES_SERVIDOR);
    // Si la nit comença ja sense cinemàtica (hi entres a mig camí), les noves s'obren de seguida.
    if (fase === 'nit' && noves.size && !this.jaObertes?.has(v.nit)) this.obreNoves([...noves]);
    if (fase === 'cinematica' && noves.size && this.cinema !== v.nit) {
      this.cinema = v.nit;
      // A mig pla de la cinemàtica (~4 s): la porta cedeix.
      clearTimeout(this.tempsObre);
      this.tempsObre = setTimeout(() => this.obreNoves([...noves]), 4200);
    }
  }

  /** Obre amb animació i so les sales noves. */
  obreNoves(ids) {
    this.jaObertes ??= new Set();
    for (const id of ids) {
      for (const e of this.portes.get(id) || []) {
        this.obre(e);
        e.porta.oberta = true; // el motor l'anima i actualitza les col·lisions
        try {
          sfx.sona('porta.bloqueja', { x: e.porta.x, z: e.porta.z });
          setTimeout(() => sfx.sona('porta.obre', { x: e.porta.x, z: e.porta.z }), 450);
        } catch { /* sense so */ }
      }
      this.obertes?.add(id);
    }
    if (this.joc.vista?.nit) this.jaObertes.add(this.joc.vista.nit);
    this.joc.terror?.posaTancades?.(this.obertes, SALES_SERVIDOR);
  }

  /** Una porta tancada de debò: taulons, cinta, cadenat i vidre negre; fulla tancada i bloquejada. */
  tanca(e, immediat) {
    const { porta, pivot } = e;
    this.tancadesPortes.add(porta.id);
    if (immediat || porta.oberta) {
      porta.oberta = false;
      porta.obertura = 0;
      porta.angle = 0;
      if (pivot) pivot.rotation.y = 0;
    }
    if (!pivot || e.decor) return;
    const d = new THREE.Group();
    const horitzontal = !porta.vertical;
    const A = 3.2; // AMPLE_PORTA
    const posa = (mesh, x, y, z, rot = 0) => {
      mesh.position.set(horitzontal ? x : z, y, horitzontal ? z : x);
      mesh.rotation.y = horitzontal ? 0 : Math.PI / 2;
      mesh.rotateZ(rot);
      d.add(mesh);
    };
    // Dos taulons creuats a cada cara.
    for (const cara of [-0.13, 0.13]) {
      posa(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 0.05), FUSTA), A / 2, 1.1, cara, 0.42);
      posa(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 0.05), FUSTA), A / 2, 1.1, cara, -0.38);
      posa(new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.07, 0.03), CINTA), A / 2, 1.55, cara * 1.2, 0.05);
    }
    // El cadenat al mig.
    posa(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.12), FERRO), A / 2, 1.0, 0);
    pivot.add(d);
    e.decor = d;
    // El vidre, negre (la llum de dins és apagada).
    const v = pivot.userData?.vidre;
    if (v && !e.vidre) {
      e.vidre = { color: v.color.clone(), emissiveIntensity: v.emissiveIntensity, opacity: v.opacity };
      v.color.set(0x000000);
      v.emissiveIntensity = 0;
      v.opacity = 0.97;
    }
  }

  /** Es treuen els taulons (cauen) i el vidre torna a ser com era. */
  obre(e) {
    this.tancadesPortes.delete(e.porta.id);
    if (e.decor) {
      e.decor.parent?.remove(e.decor);
      e.decor = null;
    }
    const v = e.pivot?.userData?.vidre;
    if (v && e.vidre) {
      v.color.copy(e.vidre.color);
      v.emissiveIntensity = e.vidre.emissiveIntensity;
      v.opacity = e.vidre.opacity;
      e.vidre = null;
    }
  }

  /** On mirar per ensenyar la porta de la sala nova a la cinemàtica (o null). */
  alaNova() {
    if (!this.nova) return null;
    const e = (this.portes.get(this.nova) || [])[0];
    const s = SALES.find((q) => q.id === this.nova);
    if (!e || !s) return null;
    const cx = (s.x[0] + s.x[1]) / 2;
    const cz = (s.z[0] + s.z[1]) / 2;
    let dx = cx - e.porta.x;
    let dz = cz - e.porta.z;
    const n = Math.hypot(dx, dz) || 1;
    dx /= n;
    dz /= n;
    const px = e.porta.x + (e.porta.vertical ? 0 : 1.6);
    const pz = e.porta.z + (e.porta.vertical ? 1.6 : 0);
    return {
      de: [px - dx * 6, 1.75, pz - dz * 6],
      a: [px - dx * 3.4, 1.7, pz - dz * 3.4],
      mira: [px, 1.4, pz],
      miraA: [px + dx * 1.5, 1.35, pz + dz * 1.5],
    };
  }
}
