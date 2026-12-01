/* ==========================================================================
   CODI VERMELL — UNA PARTIDA FALSA, PER PROVAR EL CLIENT SENSE SERVIDOR
   --------------------------------------------------------------------------
   Compleix el contracte de `docs/contracte-zombis.md` en un sol jugador:
   respon `vista()` i `post(ruta, cos)` com el servidor, i és també el que fa
   servir el tutorial (`nitPropia`).

   NO és el joc. Les regles de debò són a `server/` i manen sempre que el
   servidor respongui. Això és prou perquè es vegin totes les pantalles
   (cinemàtica, nit, zombis, pistola, mort, resultats, final) sense backend.
   ========================================================================== */

const SALES = [
  ['UCI', [[-28, -27], [-21, -24], [-14, -28], [-8, -24]]],
  ['QUIRÒFAN', [[8, -27], [16, -24], [24, -28], [30, -24]]],
  ['URGÈNCIES', [[-28, -12], [-20, -6], [-13, -12], [-7, -6]]],
  ['MAGATZEM', [[8, -12], [14, -6], [24, -12], [30, -7]]],
  ['COORDINACIÓ', [[-28, 5], [-21, 12], [-13, 6], [-7, 12]]],
  ['INFERMERIA', [[8, 5], [14, 12], [24, 6], [30, 12]]],
  ['SALA D’ESPERA', [[-24, 24], [-12, 27], [0, 24], [12, 27]]],
];

import { INCIDENTS as INCIDENTS_FALSOS } from './incidents.js';

const SALES_OBERTES = {
  1: ['entrada', 'urgencies', 'coordinacio'],
  2: ['entrada', 'urgencies', 'coordinacio', 'infermeria', 'magatzem'],
  3: ['entrada', 'urgencies', 'coordinacio', 'infermeria', 'magatzem', 'quirofan'],
  4: ['entrada', 'urgencies', 'coordinacio', 'infermeria', 'magatzem', 'quirofan', 'uci'],
};

const NOMS_COMPANYS = { infermeria: 'Oriol', logistica: 'Imma', comunicacio: 'Èlia', direccio: 'Marc' };
const PUNTS_PISTOLES = [[-12, -9], [20, 8], [0, 22]];

export class NitFalsa {
  constructor({ rol = 'direccio', segons_nit = 150, segons_cine = 12, reneix4 = 20 } = {}) {
    this.rol = rol;
    this.segonsNit = segons_nit;
    this.segonsCine = segons_cine;
    this.reneix4 = reneix4;
    this.reinicia();
  }

  reinicia() {
    this.nit = 1;
    this.fase = 'cinematica';
    this.tFase = Date.now();
    this.xat = [];
    this.resultats = [];
    this.final = null;
    this.pos = { x: 0, z: 0 };
    this.stats = {};
    this.preparaNit();
  }

  get t() { return (Date.now() - this.tFase) / 1000; }

  preparaNit() {
    this.curats = 0;
    this.mortsNit = 0;
    this.zMorts = 0;
    this.vida = 100;
    this.viu = true;
    this.reneixAt = null;
    this.pistola = null;
    this.ultimTic = Date.now();
    this.ferits = [];
    for (let i = 0; i < 8; i++) {
      const [sala, llits] = SALES[i % SALES.length];
      const [x, z] = llits[i % llits.length];
      const greu = i % 3 === 0;
      const color = greu ? 'roig' : i % 2 ? 'groc' : 'verd';
      this.ferits.push({
        id: `n${this.nit}f${i}`, nom: `Pacient ${i + 1}`, sala, x, z,
        real: color, fitxa: color, mirat: false, entra: i * 3, aguanta: greu ? 60 : 999, fora: false,
      });
    }
    const quants = [0, 1, 2, 3][this.nit - 1];
    this.zombis = [];
    for (let i = 0; i < quants; i++) {
      this.zombis.push({
        id: `z${this.nit}-${i}`, x: 28 - i * 6, z: -20 + i * 14, vida: 3, vidaMax: 3, estat: 'camina', boss: false, atac: 0,
        tipus: this.nit >= 3 && i === 2 ? 'corredor' : 'normal',
      });
    }
    if (this.nit === 4) {
      this.zombis.push({ id: 'zero', x: 0, z: -4, vida: 10, vidaMax: 10, estat: 'camina', boss: true, atac: 0 });
      this.pistoles = PUNTS_PISTOLES.map(([x, z], i) => ({ id: `p${i}`, x, z, municio: 999 }));
    } else {
      this.pistoles = [];
    }
  }

  jugadors() {
    const base = ['direccio', 'infermeria', 'logistica', 'comunicacio'];
    return base.map((rol) => {
      const jo = rol === this.rol;
      return {
        nom: jo ? 'Tu' : NOMS_COMPANYS[rol], rol, viu: jo ? this.viu : true,
        curats: jo ? this.curats : 1 + (rol.length % 3), zombisMorts: jo ? this.zMorts : this.nit > 1 ? rol.length % 3 : 0,
        morts: jo && !this.viu ? 1 : 0, mort_per: jo && !this.viu ? 'zombi' : null,
      };
    });
  }

  tic() {
    const ara = Date.now();
    let dt = Math.min(1.5, (ara - this.ultimTic) / 1000);
    this.ultimTic = ara;
    if (this.fase === 'cinematica' && this.t >= this.segonsCine) this.canvia('nit');
    else if (this.fase === 'resultats' && this.t >= this.segonsCine) this.seguent();
    if (this.fase !== 'nit') return;
    while (dt > 0) {
      const pas = Math.min(0.1, dt);
      dt -= pas;
      this.pasSim(pas);
    }
    if (this.fase !== 'nit') return;
    if (this.t >= this.segonsNit) this.acabaNit(false);
  }

  pasSim(dt) {
    if (!this.viu && this.reneixAt && Date.now() >= this.reneixAt && this.nit === 4) {
      this.viu = true;
      this.vida = 100;
      this.reneixAt = null;
    }
    for (const z of this.zombis) {
      if (z.estat === 'mort') continue;
      const dx = this.pos.x - z.x;
      const dz = this.pos.z - z.z;
      const d = Math.hypot(dx, dz) || 1;
      if (this.viu && d < 1.3) {
        z.estat = 'ataca';
        this.vida -= (z.boss ? 18 : 9) * dt;
        this.danyAcum = (this.danyAcum || 0) + (z.boss ? 18 : 9) * dt;
        if (this.danyAcum > 8) { this.danyAcum = 0; this.dany = { seq: (this.dany?.seq || 0) + 1, intensitat: z.boss ? 0.8 : 0.4, angle: Math.atan2(z.x - this.pos.x, z.z - this.pos.z) }; }
        if (this.vida <= 0) {
          this.viu = false;
          this.vida = 0;
          this.reneixAt = Date.now() + (this.nit === 4 ? this.reneix4 * 1000 : 9e9);
        }
      } else if (this.viu && d < 14) {
        z.estat = 'persegueix';
        z.x += (dx / d) * (z.boss ? 2.4 : 2.9) * dt;
        z.z += (dz / d) * (z.boss ? 2.4 : 2.9) * dt;
      } else {
        z.estat = 'camina';
        z.x += Math.sin(z.id.length + this.t * 0.3) * 0.8 * dt;
        z.z += Math.cos(z.id.length + this.t * 0.25) * 0.8 * dt;
      }
    }
    for (const f of this.ferits) {
      if (!f.fora && this.t >= f.entra + f.aguanta && f.real === 'roig') f.fora = true;
    }
    const tots = this.zombis.filter((z) => z.boss);
    if (this.nit === 4 && tots.length && tots.every((z) => z.estat === 'mort')) this.acabaNit(true);
    if (this.nit === 4 && !this.viu && !this.reneixAt) this.acabaNit(false);
  }

  canvia(fase) {
    this.fase = fase;
    this.tFase = Date.now();
    this.ultimTic = Date.now();
  }

  acabaNit(guanya) {
    this.resultats.push({
      nit: this.nit, curats: this.curats, morts: this.viu ? 0 : 1, zombisMorts: this.zMorts, jugadors: this.jugadors(),
      objectius: ['direccio', 'infermeria', 'logistica', 'comunicacio'].map((rol, i) => ({ rol, id: `o${i}`, titol: ['Cap mort', 'Curar 3', 'Repartir munició', 'Avisar a temps'][i], cumplit: i % 2 === 0, punts: 50 + i * 10, detall: 'prova' })),
    });
    if (this.nit >= 4) {
      this.final = {
        guanya,
        motiu: guanya ? 'Heu abatut el zombi zero' : 'S’ha acabat el temps',
        jugadors: this.jugadors(),
        objectius: ['direccio', 'infermeria', 'logistica', 'comunicacio'].map((rol, i) => ({ rol, titol: ['Cap mort', 'Curar 3', 'Repartir munició', 'Avisar a temps'][i], cumplits: 2 + (i % 2), nits: 4, punts: 60 + i * 5 })),
        explicacio: { veredicte: guanya ? 'Victòria treballada' : 'Derrota evitable', global: 'Heu aguantat gràcies a l equip.', decisio_clau: 'Anar a buscar la pistola a la nit 4 va decidir la partida.', jugadors: { direccio: 'Va coordinar l equip.', infermeria: 'Va curar els ferits.', logistica: 'Va repartir la munició.', comunicacio: 'Va avisar a temps.' }, origen: 'local' },
      };
      this.canvia('final');
    } else {
      this.canvia('resultats');
    }
  }

  seguent() {
    this.nit++;
    this.preparaNit();
    this.canvia('cinematica');
  }

  vista() {
    this.tic();
    const t = Math.round(this.t);
    const jo = {
      viu: this.viu,
      reneixEn: !this.viu ? (this.nit === 4 && this.reneixAt ? Math.max(0, Math.ceil((this.reneixAt - Date.now()) / 1000)) : Math.max(0, Math.ceil(this.segonsNit - this.t) + 12)) : 0,
      pistola: this.pistola ? { municio: this.pistola.municio } : null,
      danyRebut: this.dany || { seq: 0, intensitat: 0, angle: null },
      vida: Math.round(this.vida),
      vidaMax: 100,
    };
    return {
      fase: this.fase, estat: this.fase, nit: this.nit, totalNits: 4,
      // Obertura progressiva de sales (com el servidor: cada nit se'n sumen).
      salesObertes: SALES_OBERTES[Math.min(this.nit, 4)],
      salesNoves: this.nit <= 1 ? [] : SALES_OBERTES[Math.min(this.nit, 4)].filter((id) => !SALES_OBERTES[this.nit - 1].includes(id)),
      incident: INCIDENTS_FALSOS[this.nit - 1],
      objectiuPrivat: this.fase === 'cinematica' ? { rol: this.rol, id: 'cap-mort', titol: 'Que no mori ningú', text: 'Evita que cap pacient mori aquesta nit.', nit: this.nit, fets: ['Només tu saps que el pacient de l UCI és el més greu.'] } : null,
      restants: this.fase === 'nit' ? Math.max(0, Math.round(this.segonsNit - this.t)) : 0,
      rol: this.rol,
      ferits: this.ferits
        .filter((f) => !f.fora && this.fase === 'nit' && t >= f.entra)
        .map((f) => ({ id: f.id, nom: f.nom, sala: f.sala, x: f.x, z: f.z, fitxa: f.fitxa, real: f.mirat ? f.real : null, mirat: f.mirat })),
      companys: this.fase === 'nit' ? [
        { rol: 'infermeria', nom: 'Oriol', x: 18 - (t % 20), z: 8, fent: null, viu: true },
        { rol: 'logistica', nom: 'Imma', x: 18, z: -9 + (t % 14), fent: null, viu: true },
        { rol: 'comunicacio', nom: 'Èlia', x: -18 + (t % 16), z: 8, fent: null, viu: true },
      ].filter((c) => c.rol !== this.rol) : [],
      zombis: this.zombis.map((z) => ({ id: z.id, x: z.x, z: z.z, vida: z.vida, vidaMax: z.vidaMax, estat: z.estat, boss: z.boss, tipus: z.boss ? 'boss' : z.tipus })),
      pistoles: this.pistoles.map((p) => ({ ...p })),
      jo,
      resultats: this.resultats,
      final: this.final,
      xat: this.xat,
      qui: { direccio: { nom: 'Tu' }, infermeria: { nom: 'Oriol' }, logistica: { nom: 'Imma' }, comunicacio: { nom: 'Èlia' } },
    };
  }

  troba(id) { return this.ferits.find((f) => f.id === id); }

  post(ruta, cos = {}) {
    if (ruta === '/onsoc') { this.pos = { x: cos.x, z: cos.z }; return { ok: true }; }
    if (ruta === '/segueix') {
      if (this.fase === 'cinematica') this.canvia('nit');
      else if (this.fase === 'resultats') this.seguent();
      return { ok: true };
    }
    if (ruta === '/reinicia') { this.reinicia(); return { ok: true }; }
    if (ruta === '/comenca') return this.vista();
    if (ruta === '/parla') { this.xat.push({ rol: this.rol, nom: 'Tu', text: cos.text }); return { ok: true }; }
    if (this.fase !== 'nit') return { error: 'ara no toca' };
    if (!this.viu) return { error: 'ets mort' };
    const f = this.troba(cos.ferit);
    if (ruta === '/mira' && f) { f.mirat = true; return { ok: true, real: f.real, nom: f.nom }; }
    if (ruta === '/cura' && f) { f.fora = true; this.curats++; return { ok: true, era: f.real, nom: f.nom }; }
    if (ruta === '/agafa-pistola') {
      const p = this.pistoles.find((q) => q.id === cos.id);
      if (!p) return { error: 'aquesta pistola ja no hi és' };
      if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 4) return { error: 'ets massa lluny' };
      this.pistola = { municio: p.municio };
      this.pistoles = this.pistoles.filter((q) => q !== p);
      return { ok: true, municio: p.municio };
    }
    if (ruta === '/dispara') {
      if (!this.pistola || this.pistola.municio <= 0) return { error: 'sense munició' };
      if (this.pistola.municio < 999) this.pistola.municio--; // 999 = bales infinites
      const n = Math.hypot(cos.dx, cos.dz) || 1;
      const ux = cos.dx / n;
      const uz = cos.dz / n;
      let millor = null;
      for (const z of this.zombis) {
        if (z.estat === 'mort') continue;
        const rx = z.x - this.pos.x;
        const rz = z.z - this.pos.z;
        const al = rx * ux + rz * uz;
        const perp = Math.abs(rx * uz - rz * ux);
        if (al > 0 && perp < (z.boss ? 0.9 : 0.6) && (!millor || al < millor.al)) millor = { z, al };
      }
      if (millor) {
        millor.z.vida -= 1;
        if (millor.z.vida <= 0) { millor.z.estat = 'mort'; this.zMorts++; }
      }
      return { ok: true, municio: this.pistola.municio, encert: !!millor };
    }
    return { ok: true };
  }
}
