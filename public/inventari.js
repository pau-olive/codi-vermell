/* ==========================================================================
   CODI VERMELL — objectes útils i inventari (client)
   --------------------------------------------------------------------------
   Regla de Pau: MOLT NET. Per això:

     · No hi ha barra permanent. Només es veu, petit i uns instants, l'objecte
       que portes a la mà quan el canvies, el fas servir o l'agafes.
     · L'inventari sencer (TAB) només es veu mentre el tens premut.
     · Els objectes del món es reconeixen per la FORMA i un resplendor suau.
       Cap icona flotant ni rètol: només una «E» petita quan en tens un a
       l'abast i el mires.

   Tecles (amb el punter capturat no hi ha clics de HUD, tot va amb tecles):
     E        agafar l'objecte que mires      1-6   triar ranura
     R / clic dret   fer servir el de la mà   G     deixar-lo a terra
     TAB (mantenir)  veure l'inventari i què fa cada cosa

   Les dades (catàleg, mobles) arriben del servidor (`GET /api/objectes`,
   `server/objectes.js`): aquí no hi ha cap còpia. Contracte a
   `docs/contracte-objectes.md`.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { generaParets } from './colisions.js';
import { ABAST_E, triaCandidat } from './inventari-abast.js';
import { posaObjecteV5 } from './models-v5.js'; // objectes realistes (v5), amb el procedural de recanvi

const SEGONS_MA = 1.8; // quant es veu l'objecte de la mà

/* ----------------------------------------------------------- materials */

const mats = new Map();
function mat(color, { emi = 0.12, op = 1 } = {}) {
  const k = `${color}|${emi}|${op}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color, emissive: color, emissiveIntensity: emi, transparent: op < 1, opacity: op,
    });
    mats.set(k, m);
  }
  return m;
}
const geos = new Map();
function capsaGeo(w, h, d) {
  const k = `b${w}|${h}|${d}`;
  if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d));
  return geos.get(k);
}
function cilGeo(rt, rb, h, n = 10) {
  const k = `c${rt}|${rb}|${h}|${n}`;
  if (!geos.has(k)) geos.set(k, new THREE.CylinderGeometry(rt, rb, h, n));
  return geos.get(k);
}
function peca(pare, geo, m, x, y, z, gir) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  if (gir) o.rotation.set(gir[0] || 0, gir[1] || 0, gir[2] || 0);
  pare.add(o);
  return o;
}
const caixa = (pare, w, h, d, color, x, y, z, op) => peca(pare, capsaGeo(w, h, d), mat(color, { op }), x, y, z);

/* ------------------------------------------------- models dels objectes */

/**
 * Cada objecte té una forma pròpia, petita (≤ 25 cm) i amb l'origen a la
 * base. No són icones: són la cosa. Es reconeixen de lluny pel contorn i el
 * color.
 */
function modelDe(tipus) {
  const g = new THREE.Group();
  const M = Math;
  switch (tipus) {
    case 'farmaciola':
      caixa(g, 0.22, 0.14, 0.14, 0xf3f5f5, 0, 0.07, 0);
      caixa(g, 0.07, 0.02, 0.005, 0xe8453c, 0, 0.075, 0.073);
      caixa(g, 0.02, 0.07, 0.005, 0xe8453c, 0, 0.075, 0.073);
      caixa(g, 0.08, 0.015, 0.03, 0x8a959a, 0, 0.148, 0);
      break;
    case 'adrenalina':
      peca(g, cilGeo(0.017, 0.017, 0.15), mat(0xff9d2e), 0, 0.02, 0, [0, 0, M.PI / 2]);
      peca(g, cilGeo(0.005, 0.005, 0.05), mat(0xdddddd), 0.1, 0.02, 0, [0, 0, M.PI / 2]);
      peca(g, cilGeo(0.01, 0.01, 0.03), mat(0x444a4d), -0.09, 0.02, 0, [0, 0, M.PI / 2]);
      caixa(g, 0.01, 0.05, 0.05, 0x444a4d, -0.075, 0.02, 0);
      break;
    case 'sedant':
      peca(g, cilGeo(0.03, 0.032, 0.1), mat(0x9b6dff, { op: 0.85 }), 0, 0.05, 0);
      peca(g, cilGeo(0.022, 0.022, 0.03), mat(0x2b2f33), 0, 0.115, 0);
      caixa(g, 0.062, 0.04, 0.062, 0xf1f1f1, 0, 0.045, 0).scale.set(1.02, 1, 1.02);
      break;
    case 'llanterna':
      peca(g, cilGeo(0.032, 0.032, 0.17), mat(0xffd23f), 0, 0.034, 0, [0, 0, M.PI / 2]);
      peca(g, cilGeo(0.052, 0.036, 0.05), mat(0x2f3739), 0.11, 0.034, 0, [0, 0, M.PI / 2]);
      peca(g, cilGeo(0.04, 0.04, 0.004), mat(0xfff7c2, { emi: 0.8 }), 0.137, 0.034, 0, [0, 0, M.PI / 2]);
      break;
    case 'clau':
      peca(g, new THREE.TorusGeometry(0.03, 0.009, 6, 14), mat(0xd3dadd), -0.06, 0.01, 0, [M.PI / 2, 0, 0]);
      caixa(g, 0.11, 0.012, 0.014, 0xd3dadd, 0.015, 0.01, 0);
      caixa(g, 0.015, 0.012, 0.03, 0xd3dadd, 0.06, 0.01, 0.014);
      caixa(g, 0.015, 0.012, 0.022, 0xd3dadd, 0.04, 0.01, 0.01);
      break;
    case 'municio':
      caixa(g, 0.15, 0.075, 0.1, 0xd8b04a, 0, 0.0375, 0);
      caixa(g, 0.152, 0.02, 0.102, 0x3a3226, 0, 0.04, 0);
      caixa(g, 0.1, 0.002, 0.04, 0xf3e7b8, 0, 0.076, 0);
      break;
    case 'armilla':
      caixa(g, 0.24, 0.06, 0.2, 0x4e7ea8, 0, 0.03, 0);
      caixa(g, 0.2, 0.02, 0.05, 0x2f4d68, 0, 0.07, 0.05);
      caixa(g, 0.05, 0.022, 0.16, 0x2f4d68, -0.08, 0.071, -0.01);
      caixa(g, 0.05, 0.022, 0.16, 0x2f4d68, 0.08, 0.071, -0.01);
      break;
    case 'radio':
      caixa(g, 0.12, 0.19, 0.05, 0x2c3a35, 0, 0.095, 0);
      caixa(g, 0.08, 0.06, 0.006, 0x1c2421, 0, 0.12, 0.028);
      peca(g, cilGeo(0.012, 0.012, 0.01), mat(0x3ddc97, { emi: 0.9 }), 0.03, 0.05, 0.028, [M.PI / 2, 0, 0]);
      peca(g, cilGeo(0.004, 0.004, 0.18), mat(0xb6bfc2), 0.045, 0.28, 0);
      break;
    case 'desfibril·lador':
      caixa(g, 0.24, 0.14, 0.14, 0xd8434a, 0, 0.07, 0);
      caixa(g, 0.1, 0.03, 0.03, 0x2f3739, 0, 0.155, 0);
      caixa(g, 0.05, 0.05, 0.005, 0xffffff, -0.05, 0.08, 0.073);
      peca(g, cilGeo(0.035, 0.035, 0.012), mat(0x2f3739), 0.1, 0.14, 0.09, [M.PI / 2, 0, 0]);
      break;
    case 'antidot':
      peca(g, cilGeo(0.026, 0.034, 0.09), mat(0x4fd1ff, { op: 0.88, emi: 0.35 }), 0, 0.045, 0);
      peca(g, cilGeo(0.012, 0.026, 0.03), mat(0x4fd1ff, { op: 0.88, emi: 0.35 }), 0, 0.105, 0);
      peca(g, cilGeo(0.013, 0.013, 0.02), mat(0xb98a5a), 0, 0.13, 0);
      break;
    default:
      caixa(g, 0.1, 0.1, 0.1, 0xcccccc, 0, 0.05, 0);
  }
  // El model realista (v5) el substitueix quan arriba; si no, es veu aquest.
  posaObjecteV5(g, tipus);
  return g;
}

/* ------------------------------------------------ mobles (prestatges…) */

const FERRO = 0x7d8b92;
const BALDA = 0xb3bec2;
const BLANC = 0xe6ecec;

/** Els mobles es construeixen mirant a +Z (conveni del projecte). */
function moble(m, cat) {
  const g = new THREE.Group();
  const b = cat.baldes[m.tipus];
  const [w, d] = cat.mides[m.tipus];
  if (m.tipus === 'prestatge') {
    for (const sx of [-1, 1]) caixa(g, 0.04, 2.0, d, FERRO, sx * (w / 2 - 0.02), 1.0, 0);
    caixa(g, w, 0.02, d, FERRO, 0, 1.99, 0);
    caixa(g, w - 0.08, 1.9, 0.015, 0x95a1a3, 0, 0.98, -d / 2 + 0.01);
    for (const y of b.y) caixa(g, w - 0.08, 0.03, d - 0.02, BALDA, 0, y - 0.015, 0.005);
  } else if (m.tipus === 'armari') {
    for (const sx of [-1, 1]) caixa(g, 0.03, 1.9, d, BLANC, sx * (w / 2 - 0.015), 0.95, 0);
    caixa(g, w, 0.03, d, BLANC, 0, 1.9, 0);
    caixa(g, w, 0.06, d, 0x9aa5a8, 0, 0.03, 0);
    caixa(g, w - 0.06, 1.84, 0.015, 0xcfd8d9, 0, 0.95, -d / 2 + 0.01);
    for (const y of b.y) caixa(g, w - 0.06, 0.025, d - 0.04, BALDA, 0, y - 0.0125, 0);
    if (m.tancat) {
      // Portes massisses: no es veu què hi ha dins.
      g.userData.cadenat = caixa(g, 0.07, 0.09, 0.03, 0xe0a63a, 0.06, 1.0, d / 2 + 0.02);
      g.userData.portes = [
        caixa(g, w - 0.03, 1.84, 0.02, 0xaab4b8, 0, 0.95, d / 2 - 0.01),
        caixa(g, 0.01, 1.84, 0.025, 0x6f7b80, 0, 0.95, d / 2 - 0.005),
        g.userData.cadenat,
      ];
    } else {
      // Portes de vidre: els objectes de dins es veuen.
      caixa(g, w - 0.04, 1.8, 0.012, 0xa9d8e6, 0, 0.95, d / 2 - 0.01, 0.16);
      caixa(g, 0.015, 1.8, 0.02, 0x8b979b, 0, 0.95, d / 2 - 0.005);
    }
  } else if (m.tipus === 'mesita') {
    caixa(g, w - 0.04, 0.66, d - 0.04, 0xdfe5e6, 0, 0.33, 0);
    caixa(g, w, 0.04, d, 0xf1f4f4, 0, 0.72, 0);
    for (const y of [0.5, 0.25]) caixa(g, w - 0.08, 0.02, 0.01, 0x8b979b, 0, y, d / 2 - 0.015);
    caixa(g, 0.1, 0.015, 0.02, 0x59656a, 0, 0.56, d / 2 + 0.005);
  } else if (m.tipus === 'carro') {
    caixa(g, w, 0.03, d, 0xcfd6d8, 0, 0.905, 0);
    caixa(g, w, 0.03, d, 0xcfd6d8, 0, 0.42, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      caixa(g, 0.03, 0.88, 0.03, 0x8b979b, sx * (w / 2 - 0.03), 0.46, sz * (d / 2 - 0.03));
      peca(g, cilGeo(0.04, 0.04, 0.03, 8), mat(0x23282a), sx * (w / 2 - 0.03), 0.04, sz * (d / 2 - 0.03), [0, 0, M_PI2]);
    }
    caixa(g, w, 0.025, 0.025, 0x8b979b, 0, 0.99, -d / 2 + 0.03);
  }
  return g;
}
const M_PI2 = Math.PI / 2;

/* ---------------------------------------------------- icones (canvas 2D) */

const icones = new Map();
/** Una icona 64×64 de cada objecte, dibuixada un sol cop. */
export function icona(tipus, color = '#ffffff') {
  const k = `${tipus}|${color}`;
  if (icones.has(k)) return icones.get(k);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.lineJoin = 'round';
  x.lineCap = 'round';
  const rr = (X, Y, W, H, R, fill) => { x.beginPath(); x.roundRect(X, Y, W, H, R); x.fillStyle = fill; x.fill(); };
  switch (tipus) {
    case 'farmaciola':
      rr(10, 18, 44, 32, 5, '#f3f5f5'); rr(26, 12, 12, 8, 2, '#8a959a');
      rr(29, 24, 6, 20, 1, '#e8453c'); rr(22, 31, 20, 6, 1, '#e8453c'); break;
    case 'adrenalina':
      x.save(); x.translate(32, 32); x.rotate(-0.6);
      rr(-22, -6, 36, 12, 3, '#ff9d2e'); rr(14, -1.5, 14, 3, 1, '#ddd'); rr(-30, -9, 8, 18, 2, '#555'); rr(-8, -9, 4, 18, 1, '#444');
      x.restore(); break;
    case 'sedant':
      rr(21, 20, 22, 34, 6, '#9b6dff'); rr(25, 10, 14, 10, 2, '#2b2f33'); rr(21, 30, 22, 14, 1, '#f1f1f1'); break;
    case 'llanterna':
      x.save(); x.translate(32, 32); x.rotate(-0.7);
      rr(-26, -7, 38, 14, 3, '#ffd23f'); rr(12, -11, 14, 22, 3, '#2f3739'); rr(26, -8, 3, 16, 1, '#fff7c2');
      x.restore(); break;
    case 'clau':
      x.strokeStyle = '#d3dadd'; x.lineWidth = 5; x.beginPath(); x.arc(20, 32, 9, 0, 6.3); x.stroke();
      rr(28, 29, 28, 6, 2, '#d3dadd'); rr(46, 35, 5, 10, 1, '#d3dadd'); rr(37, 35, 5, 7, 1, '#d3dadd'); break;
    case 'municio':
      rr(8, 22, 48, 28, 3, '#d8b04a'); rr(8, 32, 48, 8, 0, '#3a3226'); rr(18, 25, 28, 5, 1, '#f3e7b8'); break;
    case 'armilla':
      x.fillStyle = '#4e7ea8'; x.beginPath(); x.moveTo(16, 12); x.lineTo(26, 12); x.lineTo(32, 22); x.lineTo(38, 12); x.lineTo(48, 12);
      x.lineTo(50, 50); x.lineTo(14, 50); x.closePath(); x.fill(); rr(30, 24, 4, 26, 0, '#2f4d68'); break;
    case 'radio':
      rr(18, 16, 28, 40, 4, '#2c3a35'); rr(23, 22, 18, 12, 2, '#1c2421'); x.fillStyle = '#3ddc97';
      x.beginPath(); x.arc(28, 44, 3.5, 0, 6.3); x.fill(); x.fillStyle = '#b6bfc2'; x.fillRect(40, 4, 2.5, 14); break;
    case 'desfibril·lador':
      rr(8, 22, 48, 30, 4, '#d8434a'); rr(22, 14, 20, 8, 2, '#2f3739'); rr(14, 30, 12, 12, 1, '#fff');
      x.fillStyle = '#2f3739'; x.beginPath(); x.arc(44, 38, 7, 0, 6.3); x.fill(); break;
    case 'antidot':
      x.fillStyle = '#4fd1ff'; x.beginPath(); x.moveTo(26, 22); x.lineTo(38, 22); x.lineTo(46, 52); x.lineTo(18, 52); x.closePath(); x.fill();
      rr(28, 8, 8, 14, 1, '#b98a5a'); rr(22, 36, 20, 4, 1, 'rgba(255,255,255,.5)'); break;
    default:
      rr(16, 16, 32, 32, 4, color);
  }
  const url = c.toDataURL();
  icones.set(k, url);
  return url;
}

/* ------------------------------------------------------------- resplendor */

let texGlow = null;
function glow() {
  if (texGlow) return texGlow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.28)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  texGlow = new THREE.CanvasTexture(c);
  return texGlow;
}
function resplendor(color, escala, op) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow(), color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  s.scale.set(escala, escala, 1);
  return s;
}

const nombre = (id) => [...String(id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);

/* ====================================================================== */

export class Inventari {
  constructor(joc) {
    this.joc = joc;
    this.cat = null;
    this.items = new Map(); // id -> {grup, glow, dades}
    this.inv = [];
    this.sel = 0;
    this.efectes = {};
    this.candidat = null;
    this.maFins = 0;
    this.panell = false;
    this.radar = [];
    this.cadenats = [];
    this.agafats = new Map(); // id -> hora: una vista en camí no els ha de ressuscitar
  }

  /* ---------------------------------------------------------- muntatge */

  async munta() {
    const joc = this.joc;
    if (!joc.api || !joc.motor) return this; // tutorial / nit falsa: sense objectes
    try {
      const r = await fetch(`${joc.api.base}/api/objectes`);
      this.cat = await r.json();
    } catch (e) {
      console.error('[inventari] no s’ha pogut carregar el catàleg', e);
      return this;
    }
    this.perId = Object.fromEntries(this.cat.objectes.map((o) => [o.id, o]));
    this.escena = joc.motor.escena;
    this.muntaCss();
    this.muntaDom();
    this.muntaMobles();
    this.muntaLlum();
    this.arrel3d = new THREE.Group();
    this.escena.add(this.arrel3d);
    return this;
  }

  muntaCss() {
    if (document.querySelector('link[data-inventari]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = new URL('./inventari.css', import.meta.url).href;
    l.dataset.inventari = '1';
    document.head.appendChild(l);
  }

  muntaDom() {
    const a = this.joc.arrel;
    const d = document.createElement('div');
    d.className = 'inv';
    d.innerHTML = `
      <div class="inv-e ocult"><kbd>E</kbd></div>
      <div class="inv-ma"><img alt="" /><b></b></div>
      <div class="inv-panell"><div class="inv-fila"></div><div class="inv-nom"></div><p class="inv-desc"></p>
        <p class="inv-tecles"><kbd>1-6</kbd> triar &nbsp; <kbd>R</kbd> fer servir &nbsp; <kbd>G</kbd> deixar &nbsp; <kbd>X</kbd> llançar</p></div>`;
    a.appendChild(d);
    this.dom = d;
    this.domE = d.querySelector('.inv-e');
    this.domMa = d.querySelector('.inv-ma');
    this.domPanell = d.querySelector('.inv-panell');
  }

  muntaMobles() {
    const grup = new THREE.Group();
    const cossos = [];
    for (const m of this.cat.mobles) {
      if (m.tipus === 'terra') continue;
      const g = moble(m, this.cat);
      g.position.set(m.x, 0, m.z);
      g.rotation.y = m.gir + Math.PI;
      grup.add(g);
      const [w, d] = this.cat.mides[m.tipus];
      const costat = Math.abs(Math.sin(m.gir)) > 0.5;
      cossos.push({ x: m.x, z: m.z, ample: costat ? d : w, fons: costat ? w : d });
      if (m.tancat) this.cadenats.push({ id: m.id, x: m.x, z: m.z, portes: g.userData.portes });
    }
    this.escena.add(grup);
    // Els mobles també aturen el jugador (sumats a la llista que ja hi ha).
    const motor = this.joc.motor;
    const abans = motor.cossosVius;
    motor.cossosVius = () => [...(abans ? abans() : []), ...cossos];
  }

  muntaLlum() {
    const cam = this.joc.motor.camera;
    const s = new THREE.SpotLight(0xfff1c8, 0, 18, 0.62, 0.55, 1.2);
    s.position.set(0, 0, 0);
    s.target.position.set(0, 0, -1);
    cam.add(s);
    cam.add(s.target);
    this.llanterna = s;
  }

  desmunta() {
    this.dom?.remove();
    if (this.arrel3d) this.escena?.remove(this.arrel3d);
  }

  /* ----------------------------------------------------------- la vista */

  actualitza(v) {
    if (!this.cat) return;
    const jo = v.jo || {};
    if (jo.inventari) {
      this.inv = jo.inventari;
      if (this.sel >= Math.max(1, this.inv.length) && this.inv.length) this.sel = this.inv.length - 1;
    }
    this.efectes = v.efectes || {};
    this.radar = v.radar?.zombis || [];
    const vius = new Set();
    for (const o of v.objectes || []) {
      if (o.tancat) continue; // dins d'un armari tancat: no es veu
      if (this.agafats.has(o.id) && performance.now() - this.agafats.get(o.id) < 4000) continue;
      vius.add(o.id);
      if (!this.items.has(o.id)) this.creaItem(o);
    }
    for (const [id, it] of this.items) {
      if (!vius.has(id)) {
        this.arrel3d.remove(it.grup);
        this.items.delete(id);
      }
    }
    for (const c of this.cadenats) {
      // Armari obert: les portes massisses desapareixen i es veu el que hi ha dins.
      const tancat = !(v.oberts || []).includes(c.id);
      for (const m of c.portes || []) m.visible = tancat;
    }
    this.pintaPanell();
  }

  creaItem(o) {
    const g = new THREE.Group();
    const m = modelDe(o.tipus);
    g.add(m);
    const color = new THREE.Color(this.perId[o.tipus]?.color || '#ffffff');
    const r = resplendor(color, 0.55, 0.3);
    r.position.y = 0.07;
    g.add(r);
    g.position.set(o.x, o.y, o.z);
    g.rotation.y = (nombre(o.id) % 628) / 100;
    this.arrel3d.add(g);
    // Llançat fa poc: vola en paràbola des d'on es va llançar (0,6 s).
    const anim = o.de ? { de: o.de, y0: o.y0 ?? 1.4, t0: performance.now(), dur: 600 } : null;
    this.items.set(o.id, { grup: g, glow: r, dades: o, fase: (nombre(o.id) % 100) / 16, anim });
  }

  /* --------------------------------------------------------- cada quadre */

  fotograma(t) {
    if (!this.cat) return;
    const joc = this.joc;
    const actiu = joc.fase === 'nit' && !joc.mort;
    this.arrel3d.visible = joc.fase === 'nit' || joc.fase === 'cinematica';

    // Resplendor suau que respira; el de l'objecte que mires, una mica més.
    for (const it of this.items.values()) {
      if (it.anim) this.vola(it);
      const forta = this.candidat?.id === it.dades.id ? 0.22 : 0;
      it.glow.material.opacity = 0.22 + forta + 0.08 * Math.sin(t * 1.6 + it.fase);
    }

    // Llanterna: una llum sobre la càmera mentre dura.
    if (this.llanterna) {
      const vol = (this.efectes.llanterna || 0) > 0 && actiu;
      const objectiu = vol ? 2.4 : 0;
      this.llanterna.intensity += (objectiu - this.llanterna.intensity) * 0.15;
    }

    // Ràdio: resplendor vermell sobre els zombis, a través de les parets.
    this.pintaRadar();

    // «E» quan en tens un a l'abast i el mires.
    this.candidat = actiu && !this.panell ? this.buscaCandidat() : null;
    this.domE.classList.toggle('ocult', !this.candidat);

    // L'objecte de la mà, només uns instants.
    const veu = actiu && performance.now() < this.maFins;
    this.domMa.classList.toggle('visible', veu);
    if (!actiu && this.panell) this.mostraPanell(false);
  }

  /** Un fotograma de la paràbola d'un objecte llançat (sense cap indicador). */
  vola(it) {
    const a = it.anim;
    const k = Math.min(1, (performance.now() - a.t0) / a.dur);
    const o = it.dades;
    it.grup.position.set(
      a.de[0] + (o.x - a.de[0]) * k,
      a.y0 * (1 - k) + o.y * k + 1.1 * 4 * k * (1 - k),
      a.de[1] + (o.z - a.de[1]) * k,
    );
    it.grup.rotation.x = k * 9;
    if (k >= 1) { it.grup.rotation.x = 0; it.grup.position.set(o.x, o.y, o.z); it.anim = null; }
  }

  buscaCandidat() {
    const m = this.joc.motor;
    this.parets = this.parets || generaParets();
    const llista = [];
    for (const it of this.items.values()) llista.push(it.dades);
    return triaCandidat(llista, m.camera.position, m.gir, m.inclinacio, this.parets);
  }

  pintaRadar() {
    const vol = (this.efectes.radio || 0) > 0 && this.joc.fase === 'nit';
    while (this.pool?.length > (vol ? this.radar.length : 0)) this.arrel3d.remove(this.pool.pop());
    if (!vol) return;
    this.pool = this.pool || [];
    while (this.pool.length < this.radar.length) {
      const s = resplendor(new THREE.Color('#ff3b3b'), 1.8, 0.8);
      s.material.depthTest = false;
      s.renderOrder = 10;
      this.arrel3d.add(s);
      this.pool.push(s);
    }
    this.radar.forEach((z, i) => this.pool[i].position.set(z.x, 1.1, z.z));
  }

  /* ----------------------------------------------------------- les mans */

  mostraMa() {
    const s = this.inv[this.sel];
    this.domMa.classList.toggle('buida', !s);
    const img = this.domMa.querySelector('img');
    img.style.visibility = s ? 'visible' : 'hidden';
    if (s) img.src = icona(s.tipus);
    this.domMa.querySelector('b').textContent = s && s.n > 1 ? `×${s.n}` : '';
    this.maFins = performance.now() + SEGONS_MA * 1000;
    this.pintaPanell();
  }

  pintaPanell() {
    if (!this.domPanell) return;
    const fila = this.domPanell.querySelector('.inv-fila');
    const cat = this.cat.ranures;
    fila.innerHTML = '';
    for (let i = 0; i < cat; i++) {
      const s = this.inv[i];
      const e = document.createElement('div');
      e.className = `inv-ran${i === this.sel ? ' sel' : ''}${s ? '' : ' buida'}`;
      e.innerHTML = `<i>${i + 1}</i>${s ? `<img alt="" src="${icona(s.tipus)}" />${s.n > 1 ? `<b>×${s.n}</b>` : ''}` : ''}`;
      fila.appendChild(e);
    }
    const s = this.inv[this.sel];
    const def = s && this.perId[s.tipus];
    this.domPanell.querySelector('.inv-nom').textContent = def ? def.nom : '';
    this.domPanell.querySelector('.inv-desc').textContent = def ? def.descripcio : 'Res a la mà.';
  }

  mostraPanell(si) {
    this.panell = si;
    this.domPanell.classList.toggle('obert', si);
    if (si) this.pintaPanell();
  }

  /* ------------------------------------------------------------- tecles */

  /** Torna true si la tecla ja és tractada. Només a la nit i viu. */
  tecla(e) {
    if (!this.cat) return false;
    if (e.code === 'Tab') {
      e.preventDefault();
      this.mostraPanell(true);
      return true;
    }
    const dig = /^Digit([1-6])$/.exec(e.code);
    if (dig) {
      this.sel = Number(dig[1]) - 1;
      window.Sfx?.sona?.('ui.tria');
      this.mostraMa();
      return true;
    }
    if (e.code === 'KeyR') { this.usa(); return true; }
    if (e.code === 'KeyG') { this.deixa(); return true; }
    if (e.code === 'KeyX') { this.llanca(); return true; }
    return false;
  }

  amunt(e) {
    if (e.code === 'Tab' && this.panell) this.mostraPanell(false);
  }

  /** E: agafar el que mires. Torna true si hi havia res per agafar. */
  premE() {
    const c = this.candidat;
    if (!c) return false;
    // Una pistola més a prop que l'objecte que mires: l'agafa la E de sempre.
    const cam = this.joc.motor.camera.position;
    const pis = this.joc.pistolaProxima?.();
    if (pis && pis.dist <= Math.hypot(c.x - cam.x, c.z - cam.z)) return false;
    this.agafa(c);
    return true;
  }

  async agafa(o) {
    if (this.agafant) return;
    this.agafant = true;
    try { await this.agafa2(o); } finally { this.agafant = false; }
  }

  async agafa2(o) {
    this.agafats.set(o.id, performance.now());
    // Mans plenes: la primera E avisa (missatge del servidor) i la segona, en
    // 3,5 s, canvia l'objecte de la mà per aquest.
    const def = this.perId[o.tipus];
    const plena = this.inv.length >= this.cat.ranures
      && !(def.apilable && this.inv.some((s) => s.tipus === o.tipus && s.n < def.max));
    const pend = this.pendentCanvi;
    const canvia = plena && pend && pend.id === o.id && performance.now() < pend.fins
      ? this.inv[this.sel]?.tipus : undefined;
    if (plena && !canvia) this.pendentCanvi = { id: o.id, fins: performance.now() + 3500 };
    const r = await this.joc.enviaAccio('/agafa-objecte', { id: o.id, canvia });
    if (!r) { this.agafats.delete(o.id); return; }
    this.pendentCanvi = null;
    this.inv = r.inventari;
    const i = this.inv.findIndex((s) => s.tipus === r.tipus);
    if (i >= 0) this.sel = i;
    const it = this.items.get(o.id);
    if (it) { this.arrel3d.remove(it.grup); this.items.delete(o.id); }
    this.joc.zombis?.soAgafa?.();
    this.mostraMa();
  }

  async usa() {
    const s = this.inv[this.sel];
    if (!s) { this.mostraMa(); return; }
    this.maFins = performance.now() + SEGONS_MA * 1000;
    const r = await this.joc.enviaAccio('/usa-objecte', { tipus: s.tipus });
    if (!r) return;
    this.inv = r.inventari;
    if (this.sel >= this.inv.length) this.sel = Math.max(0, this.inv.length - 1);
    if (r.text) this.joc.flaix(r.text, 'verd');
    this.mostraMa();
  }

  /** Llançar l'objecte de la mà cap on mires; com més amunt mires, més lluny va. */
  async llanca() {
    const s = this.inv[this.sel];
    if (!s) { this.mostraMa(); return; }
    const m = this.joc.motor;
    const dx = -Math.sin(m.gir);
    const dz = -Math.cos(m.gir);
    const fuerza = Math.max(0.15, Math.min(1, 0.5 + m.inclinacio * 0.9));
    const r = await this.joc.enviaAccio('/llanca-objecte', { tipus: s.tipus, dx, dz, fuerza });
    if (!r) return;
    this.inv = r.inventari;
    if (this.sel >= this.inv.length) this.sel = Math.max(0, this.inv.length - 1);
    if (r.entregat) this.joc.flaix(r.text, 'verd');
    else if (r.id && !this.items.has(r.id)) {
      const c = m.camera.position;
      this.creaItem({ id: r.id, tipus: r.tipus, x: r.x, y: 0, z: r.z, de: [c.x, c.z], y0: c.y - 0.2 });
    }
    this.mostraMa();
  }

  async deixa() {
    const s = this.inv[this.sel];
    if (!s) return;
    const r = await this.joc.enviaAccio('/deixa-objecte', { tipus: s.tipus });
    if (!r) return;
    this.inv = r.inventari;
    if (this.sel >= this.inv.length) this.sel = Math.max(0, this.inv.length - 1);
    this.mostraMa();
  }
}
