/* ==========================================================================
   CODI VERMELL — INFECCIÓ DE LES SALES (client 3D)
   --------------------------------------------------------------------------
   Regla de Pau: pantalla MOLT neta. Aquí no hi ha cap barra, text ni icona:
   la infecció es VEU al món, a la pròpia sala, i avança suaument.

     nivell 1  contaminada  taques fosques al terra, llum més apagada i verdosa,
                            algun toll de sang, esporades fines.
     nivell 2  infectada    venes al terra i a les parets, floridura al sostre,
                            cortines esquinçades, llits tacats, llums que
                            parpellegen i viren, boira d'esporades.
     nivell 3  niu          massa orgànica que batega al racó, tentacles cap al
                            sostre, llum vermella apagada, l'aire espès.

   Dades: `vista.infeccio = [{sala, nivell, grau, progres}]` i
   `vista.infeccioPortes` (taulons a les portes sellades). `grau` (0..3) és
   continu: el client el segueix amb un lleuger retard perquè mai hi hagi
   salts. Tot són decals/textures procedurals (canvas) i quatre malles
   senzilles; res de llums reals noves (es tenyeixen les virtuals del motor).
   Qualitat: `Qualitat.get('particules'|'sang')` retalla el que és opcional.

   Tecles (configurables a Ajustos: `netejar`, `sellar`):
     C (mantenir)  netejar la sala on ets, tots junts va més de pressa
     B             sellar la porta més propera (frena la propagació 60 s)
   L'antídot (R) desinfecta la sala sense mantenir res.

   Contracte i mapa de sons: docs/contracte-zombis.md i docs/infeccio.md.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { ALCADA, SALES, LLITS_NIT } from './mon.js';
import { Qualitat } from './qualitat.js';
import { mergeVertices } from './vendor/BufferGeometryUtils.js';

const VELOCITAT = 0.35; // graus per segon amb què el client segueix el servidor
const VERD = new THREE.Color(0x8fd87a);
const ROIG = new THREE.Color(0xff3b2a);
const TINTA_VERDA = new THREE.Color(0x07140a);
const TINTA_ROJA = new THREE.Color(0x2c0707);
const NET = 0.17; // separació de la paret on s'enganxen els decals
const CADA_NETEJA = 0.5;
const CLAU_PISTA = 'codi-vermell-pista-infeccio';

const sm = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rng(llavor) {
  let s = (llavor >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), s | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------ textures */

function llenc(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function textura(c, { repeteix = false, color = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeteix) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

/** Una taca irregular amb vora més clara (llim o sang). */
function taca(g, x, y, r, rr, [r0, g0, b0], a, vora) {
  const n = 14;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const q = r * (0.62 + rr() * 0.55);
    const px = x + Math.cos(ang) * q * (1 + 0.4 * Math.sin(i * 1.7));
    const py = y + Math.sin(ang) * q * 0.82;
    if (i === 0) g.moveTo(px, py); else g.quadraticCurveTo(x + Math.cos(ang - 0.2) * q * 1.15, y + Math.sin(ang - 0.2) * q, px, py);
  }
  g.closePath();
  const gr = g.createRadialGradient(x, y, r * 0.05, x, y, r * 1.1);
  gr.addColorStop(0, `rgba(${r0},${g0},${b0},${a})`);
  gr.addColorStop(0.72, `rgba(${r0},${g0},${b0},${a * 0.92})`);
  gr.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
  g.fillStyle = gr;
  g.fill();
  if (vora) {
    g.lineWidth = Math.max(1, r * 0.06);
    g.strokeStyle = `rgba(${vora[0]},${vora[1]},${vora[2]},${a * 0.45})`;
    g.stroke();
  }
}

/** Una vena que es ramifica. */
function vena(g, rr, x, y, ang, llarg, ample, prof, cor) {
  if (prof < 0 || llarg < 6) return;
  const passos = 5;
  let cx = x; let cy = y; let a = ang;
  for (let i = 0; i < passos; i++) {
    const l = llarg / passos;
    a += (rr() - 0.5) * 0.9;
    const nx = cx + Math.cos(a) * l;
    const ny = cy + Math.sin(a) * l;
    g.lineCap = 'round';
    g.lineWidth = ample * (1 - i / (passos * 1.3)) + 0.6;
    g.strokeStyle = cor.fosc;
    g.beginPath(); g.moveTo(cx, cy);
    g.quadraticCurveTo((cx + nx) / 2 + (rr() - 0.5) * l * 0.6, (cy + ny) / 2 + (rr() - 0.5) * l * 0.6, nx, ny);
    g.stroke();
    g.lineWidth *= 0.45;
    g.strokeStyle = cor.clar;
    g.stroke();
    if (rr() < 0.55) vena(g, rr, nx, ny, a + (rr() < 0.5 ? -1 : 1) * (0.5 + rr() * 0.6), llarg * 0.55, ample * 0.62, prof - 1, cor);
    cx = nx; cy = ny;
  }
}

function fesTextures(mida) {
  const T = {};
  const rr = rng(90210);
  const S = mida;
  const COR = { fosc: 'rgba(48,6,22,.92)', clar: 'rgba(170,32,52,.75)' };

  // Taques de llim fosc (terra, nivell 1).
  {
    const [c, g] = llenc(S, S);
    for (let i = 0; i < 20; i++) taca(g, rr() * S, rr() * S, S * (0.04 + rr() * 0.1), rr, [26, 44, 18], 0.8, [90, 120, 50]);
    for (let i = 0; i < 70; i++) taca(g, rr() * S, rr() * S, S * (0.004 + rr() * 0.012), rr, [20, 30, 14], 0.8);
    T.manxes = textura(c, { repeteix: true });
  }
  // Venes al terra (nivell 2).
  {
    const [c, g] = llenc(S, S);
    for (let i = 0; i < 6; i++) {
      const cx = rr() * S; const cy = rr() * S;
      taca(g, cx, cy, S * (0.03 + rr() * 0.05), rr, [70, 10, 34], 0.55);
      for (let k = 0; k < 4; k++) vena(g, rr, cx, cy, rr() * 6.28, S * (0.18 + rr() * 0.18), S * 0.012, 3, COR);
    }
    T.venes = textura(c, { repeteix: true });
  }
  // Venes que pugen per la paret: de baix a dalt, esvaint-se.
  {
    const [c, g] = llenc(S, S);
    for (let i = 0; i < 10; i++) vena(g, rr, rr() * S, S * 1.0, -Math.PI / 2 + (rr() - 0.5) * 0.9, S * (0.45 + rr() * 0.5), S * 0.014, 3, COR);
    for (let i = 0; i < 5; i++) taca(g, rr() * S, S * (0.93 + rr() * 0.07), S * (0.05 + rr() * 0.07), rr, [64, 12, 34], 0.8);
    g.globalCompositeOperation = 'destination-in';
    const f = g.createLinearGradient(0, 0, 0, S);
    f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(0.45, 'rgba(0,0,0,.55)'); f.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = f; g.fillRect(0, 0, S, S);
    T.paret = textura(c);
  }
  // Floridura del sostre: clústers + degoteig.
  {
    const [c, g] = llenc(S, S);
    for (let i = 0; i < 16; i++) {
      const x = rr() * S; const y = rr() * S; const r = S * (0.03 + rr() * 0.07);
      taca(g, x, y, r, rr, [18, 36, 14], 0.85, [70, 100, 40]);
      for (let k = 0; k < 7; k++) taca(g, x + (rr() - 0.5) * r * 2, y + (rr() - 0.5) * r * 2, r * 0.25, rr, [10, 22, 8], 0.9);
    }
    g.strokeStyle = 'rgba(30,60,22,.55)'; g.lineWidth = 2;
    for (let i = 0; i < 22; i++) { const x = rr() * S; const y = rr() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rr() - 0.5) * 6, y + 16 + rr() * 40); g.stroke(); }
    T.sostre = textura(c, { repeteix: true });
  }
  // Toll de sang (també serveix de taca al llit si es tenyeix).
  {
    const [c, g] = llenc(256, 256);
    taca(g, 128, 128, 104, rr, [88, 6, 10], 0.95, [40, 2, 4]);
    taca(g, 120, 120, 56, rr, [124, 12, 16], 0.9);
    g.fillStyle = 'rgba(255,200,200,.18)'; g.beginPath(); g.ellipse(104, 100, 22, 10, -0.5, 0, 6.3); g.fill();
    for (let i = 0; i < 9; i++) taca(g, 128 + (rr() - 0.5) * 220, 128 + (rr() - 0.5) * 220, 4 + rr() * 8, rr, [88, 6, 10], 0.9);
    T.sang = textura(c);
  }
  // Cortina esquinçada.
  {
    const [c, g] = llenc(256, 512);
    const base = g.createLinearGradient(0, 0, 256, 0);
    for (let i = 0; i <= 8; i++) base.addColorStop(i / 8, i % 2 ? '#5b7e82' : '#6f9498');
    g.fillStyle = base; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 10; i++) taca(g, rr() * 256, 120 + rr() * 380, 14 + rr() * 30, rr, [92, 40, 28], 0.5);
    for (let i = 0; i < 4; i++) taca(g, rr() * 256, 240 + rr() * 260, 12 + rr() * 20, rr, [20, 40, 18], 0.55);
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    // Vora de baix esquinçada.
    g.beginPath(); g.moveTo(0, 512);
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, 512 - 40 - rr() * 150 * (x > 80 && x < 190 ? 1.2 : 0.4));
    g.lineTo(256, 512); g.closePath(); g.fill();
    // Estrips i forats.
    for (let i = 0; i < 3; i++) { const x = 30 + rr() * 190; g.fillRect(x, 200 + rr() * 150, 6 + rr() * 8, 150 + rr() * 140); }
    for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(rr() * 256, 120 + rr() * 300, 8 + rr() * 16, 14 + rr() * 22, rr() * 3, 0, 6.3); g.fill(); }
    T.cortina = textura(c);
  }
  // Espora i resplendor.
  {
    const [c, g] = llenc(64, 64);
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    T.espora = textura(c);
  }
  // Taulons de les portes sellades.
  {
    const [c, g] = llenc(128, 32);
    g.fillStyle = '#4a3322'; g.fillRect(0, 0, 128, 32);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${20 + rr() * 30},${10 + rr() * 20},5,${rr() * 0.4})`; g.fillRect(rr() * 128, rr() * 32, 20 + rr() * 50, 1 + rr() * 2); }
    g.fillStyle = '#90908c'; for (const x of [10, 118]) { g.beginPath(); g.arc(x, 16, 3, 0, 6.3); g.fill(); }
    T.taulo = textura(c);
  }
  return T;
}

/* --------------------------------------------------------------- sales */

const SALA = Object.fromEntries(SALES.map((s) => [s.id, s]));

/** Mur d'una sala i punts de porta, en coordenades del món. */
function murs(s) {
  const [x0, x1] = s.x; const [z0, z1] = s.z;
  return {
    nord: { a: x0, b: x1, fix: z0 + NET, ny: 0, port: (s.portes || []).filter((p) => p.paret === 'nord').map((p) => p.a) },
    sud: { a: x0, b: x1, fix: z1 - NET, ny: Math.PI, port: (s.portes || []).filter((p) => p.paret === 'sud').map((p) => p.a) },
    oest: { a: z0, b: z1, fix: x0 + NET, ny: Math.PI / 2, port: (s.portes || []).filter((p) => p.paret === 'oest').map((p) => p.a) },
    est: { a: z0, b: z1, fix: x1 - NET, ny: -Math.PI / 2, port: (s.portes || []).filter((p) => p.paret === 'est').map((p) => p.a) },
  };
}

function matDecal(mapa, extra = {}) {
  return new THREE.MeshLambertMaterial({
    map: mapa, transparent: true, depthWrite: false, opacity: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra,
  });
}

export class Infeccio3D {
  constructor(joc) {
    this.joc = joc;
    this.obj = new Map(); // sala -> grau del servidor
    this.cur = new Map(); // sala -> grau que es veu
    this.sales = new Map(); // sala -> construcció
    this.portes = []; // portes sellades (dades)
    this.taulons = new Map();
    this.llumsOri = new Map();
    this.fogBase = null;
    this.fogK = 0;
    this.primer = true;
    this.netejaT = 0;
    this.netejant = false;
    this.t = 0;
  }

  /* ----------------------------------------------------------- muntatge */

  munta() {
    const motor = this.joc.motor;
    this.escena = motor.escena;
    const mida = Qualitat.get('anisotropia') > 1 && Qualitat.get('escala') >= 0.8 ? 512 : 256;
    this.T = fesTextures(mida);
    this.arrel = new THREE.Group();
    this.arrel.name = 'infeccio';
    this.escena.add(this.arrel);
    this.lligaTecles();
    return this;
  }

  desmunta() {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    this.escena?.remove(this.arrel);
    this.arrel?.traverse((o) => { o.geometry?.dispose?.(); if (o.material && !Array.isArray(o.material)) o.material.dispose?.(); });
    for (const t of Object.values(this.T || {})) t.dispose?.();
    this.sales.clear();
    this.motorLlums = null;
  }

  /** Construeix els elements d'una sala (la primera vegada que s'infecta). */
  construeix(id) {
    const s = SALA[id];
    if (!s) return null;
    const idx = SALES.indexOf(s);
    const rr = rng(1000 + idx * 77);
    const part = Qualitat.get('particules') ?? 1;
    const sang = Qualitat.get('sang') !== false;
    const [x0, x1] = s.x; const [z0, z1] = s.z;
    const w = x1 - x0; const h = z1 - z0;
    const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
    const T = this.T;
    const grup = new THREE.Group();
    grup.name = `infeccio-${id}`;
    const S = { id, grup, x0, x1, z0, z1, w, h, cx, cz, parts: [], rr, llits: LLITS_NIT[id] || [] };

    // Terra: taques i venes (dues capes amb escala diferent perquè no es vegi la repetició).
    const terra = (mapa, rep, y, extra) => {
      const m = matDecal(mapa.clone(), extra);
      m.map.needsUpdate = true;
      m.map.repeat.set(w / rep, h / rep);
      m.map.offset.set(rr(), rr());
      const g = new THREE.PlaneGeometry(w - 0.5, h - 0.5);
      g.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(cx, y, cz);
      mesh.renderOrder = 2;
      grup.add(mesh);
      return mesh;
    };
    S.terraA = terra(T.manxes, 7, 0.025);
    S.terraB = terra(T.venes, 9.5, 0.03, { emissive: new THREE.Color(0x5a0a1c), emissiveMap: T.venes, emissiveIntensity: 0.0 });

    // Sostre: floridura.
    {
      const m = matDecal(T.sostre.clone());
      m.map.needsUpdate = true;
      m.map.repeat.set(w / 8, h / 8);
      m.map.offset.set(rr(), rr());
      const g = new THREE.PlaneGeometry(w - 0.5, h - 0.5);
      g.rotateX(Math.PI / 2);
      S.sostre = new THREE.Mesh(g, m);
      S.sostre.position.set(cx, ALCADA - 0.04, cz);
      S.sostre.renderOrder = 2;
      grup.add(S.sostre);
    }

    // Tinta de la sala: l'arquitectura duu la llum cuita, així que el to i la foscor
    // d'una sala infectada es fan amb plans translúcids pegats a terra, sostre i parets
    // (sense tapar les portes). Costa 6-10 plans i cap llum real.
    {
      const tinta = (geo, x, y, z, ry = 0) => {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x07140a, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        m.position.set(x, y, z);
        m.rotation.y = ry;
        m.renderOrder = 6;
        grup.add(m);
        return m;
      };
      const gt = new THREE.PlaneGeometry(w - 0.5, h - 0.5); gt.rotateX(-Math.PI / 2);
      const gs = new THREE.PlaneGeometry(w - 0.5, h - 0.5); gs.rotateX(Math.PI / 2);
      S.tinta = { terra: tinta(gt, cx, 0.055, cz), sostre: tinta(gs, cx, ALCADA - 0.07, cz), parets: [] };
      for (const [nom, m] of Object.entries(murs(s))) {
        let ini = m.a + 0.25;
        const talls = [...m.port].sort((a, b) => a - b);
        const trams = [];
        for (const p of talls) { if (p - 1.2 > ini + 0.5) trams.push([ini, p - 1.2]); ini = p + 1.2; }
        if (m.b - 0.25 > ini + 0.5) trams.push([ini, m.b - 0.25]);
        for (const [a, b] of trams) {
          const pl = tinta(new THREE.PlaneGeometry(b - a, ALCADA - 0.1), 0, ALCADA / 2, 0, m.ny);
          const mig = (a + b) / 2;
          const fora = (nom === 'nord' || nom === 'sud') ? { x: mig, z: m.fix + (nom === 'nord' ? 0.05 : -0.05) } : { x: m.fix + (nom === 'oest' ? 0.05 : -0.05), z: mig };
          pl.position.x = fora.x; pl.position.z = fora.z;
          S.tinta.parets.push(pl);
        }
      }
    }

    // Parets: segments de venes amb un llindar propi (creixen un a un).
    const mp = murs(s);
    for (const [nom, m] of Object.entries(mp)) {
      let cursor = m.a + 0.5;
      const fi = m.b - 0.5;
      while (cursor < fi - 1.5) {
        let llarg = 2.4 + rr() * 2.8;
        let ini = cursor;
        let fin = Math.min(fi, cursor + llarg);
        // Que no tapi les portes: si en cau una, el segment acaba abans.
        const porta = m.port.find((a) => a + 1.6 > ini && a - 1.6 < fin);
        if (porta) {
          if (porta - 1.6 - ini > 1.8) fin = porta - 1.6; else { cursor = porta + 1.6; continue; }
        }
        cursor = fin + 0.6 + rr() * 2.2;
        if (fin - ini < 1.4 || rr() < 0.18) continue;
        llarg = fin - ini;
        const alt = 2.1 + rr() * 0.9;
        const mat = matDecal(T.paret);
        const geo = new THREE.PlaneGeometry(llarg, alt);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.y = m.ny;
        const mig = (ini + fin) / 2;
        if (nom === 'nord' || nom === 'sud') mesh.position.set(mig, alt / 2, m.fix);
        else mesh.position.set(m.fix, alt / 2, mig);
        if (rr() < 0.5) mesh.scale.x = -1;
        mesh.renderOrder = 2;
        grup.add(mesh);
        S.parts.push({ mesh, tipus: 'paret', llindar: 1.0 + rr() * 1.4 });
      }
    }

    // Tolls de sang.
    if (sang) {
      const n = Math.max(3, Math.round(8 * (0.4 + 0.6 * part)));
      for (let i = 0; i < n; i++) {
        const r = 0.7 + rr() * 1.5;
        const mat = matDecal(T.sang, { color: 0xffffff });
        const g = new THREE.PlaneGeometry(r * 1.7, r * 1.4);
        g.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(g, mat);
        mesh.position.set(x0 + 2 + rr() * (w - 4), 0.045, z0 + 2 + rr() * (h - 4));
        mesh.rotation.y = rr() * 6.28;
        mesh.renderOrder = 3;
        grup.add(mesh);
        S.parts.push({ mesh, tipus: 'toll', llindar: 0.35 + rr() * 2.3, r });
      }
    }

    // Llits tacats i cortines.
    for (const [bx, bz] of S.llits) {
      if (sang && rr() < 0.8) {
        const mat = matDecal(T.sang, { color: 0xd8d8a0 });
        const g = new THREE.PlaneGeometry(0.75, 0.95);
        g.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(g, mat);
        mesh.position.set(bx + (rr() - 0.5) * 0.15, 0.76, bz + (rr() - 0.5) * 0.5);
        mesh.rotation.y = (rr() - 0.5) * 0.6;
        mesh.renderOrder = 4;
        grup.add(mesh);
        S.parts.push({ mesh, tipus: 'taca', llindar: 0.8 + rr() * 1.5 });
      }
      if (rr() < 0.75) {
        const costat = rr() < 0.5 ? -1 : 1;
        const mat = new THREE.MeshLambertMaterial({ map: T.cortina, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, opacity: 1 });
        const alt = 2.5;
        const geo = new THREE.PlaneGeometry(1.7, alt, 8, 1);
        const pos = geo.attributes.position;
        for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 4.2) * 0.1 * (1 - pos.getY(k) / alt));
        geo.translate(0, -alt / 2, 0); // el pivot és dalt
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(bx + costat * 1.15, ALCADA - 0.35, bz + (rr() - 0.5) * 0.6);
        mesh.rotation.y = Math.PI / 2 + (rr() - 0.5) * 0.35;
        mesh.rotation.z = (rr() - 0.5) * 0.08;
        grup.add(mesh);
        S.parts.push({ mesh, tipus: 'cortina', llindar: 0.9 + rr() * 1.5 });
      }
    }

    // Esporades.
    {
      const N = Math.round(150 * Math.max(0.15, part));
      const pos = new Float32Array(N * 3);
      const fase = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        pos[i * 3] = x0 + 1 + rr() * (w - 2); pos[i * 3 + 1] = 0.2 + rr() * (ALCADA - 0.6); pos[i * 3 + 2] = z0 + 1 + rr() * (h - 2);
        fase[i] = rr() * 6.28;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ map: T.espora, size: 0.34, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x9ed67a, opacity: 0 });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      grup.add(pts);
      S.espores = { pts, pos, fase, N };
    }

    // Niu: massa orgànica al racó més lliure.
    {
      const racons = [[x0 + 3.2, z0 + 3.2], [x1 - 3.2, z0 + 3.2], [x0 + 3.2, z1 - 3.2], [x1 - 3.2, z1 - 3.2]];
      const lluny = (q) => Math.min(...S.llits.map(([bx, bz]) => Math.hypot(bx - q[0], bz - q[1])), 99);
      racons.sort((a, b) => lluny(b) - lluny(a));
      const [nx, nz] = racons[0];
      const niu = new THREE.Group();
      niu.position.set(nx, 0, nz);
      const matCarn = new THREE.MeshStandardMaterial({ color: 0x3a0b18, emissive: 0x5c0b1c, emissiveIntensity: 0.4, roughness: 0.38, metalness: 0.05 });
      const matClar = new THREE.MeshStandardMaterial({ color: 0x5d1a2c, emissive: 0x8c1830, emissiveIntensity: 0.3, roughness: 0.3 });
      const blob = (rad, x, y, z, mat, sx = 1, sy = 1, sz = 1) => {
        const g = new THREE.IcosahedronGeometry(rad, 3);
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const v = new THREE.Vector3().fromBufferAttribute(p, k);
          const n = 1 + 0.22 * Math.sin(v.x * 4.1 + v.y * 3.3) * Math.cos(v.z * 3.7 - v.y * 2.1) + 0.1 * Math.sin(v.x * 9 + v.z * 7);
          v.multiplyScalar(n);
          p.setXYZ(k, v.x, v.y, v.z);
        }
        const gl = mergeVertices(g);
        gl.computeVertexNormals();
        const m = new THREE.Mesh(gl, mat);
        m.position.set(x, y, z);
        m.scale.set(sx, sy, sz);
        niu.add(m);
        return m;
      };
      blob(1.15, 0, 0.9, 0, matCarn, 1.35, 0.95, 1.2);
      blob(0.7, 1.1, 0.5, 0.5, matClar, 1, 0.8, 1);
      blob(0.6, -1.0, 0.45, 0.7, matCarn, 1, 0.8, 1.1);
      blob(0.55, 0.3, 0.35, -1.1, matClar, 1.2, 0.7, 1);
      blob(0.42, 0.1, 1.9, 0.1, matClar, 0.8, 1.1, 0.8);
      // Tentacles: del niu cap al sostre i cap a les parets.
      const ar = rng(5000 + idx);
      const dirx = Math.sign(cx - nx) || 1; const dirz = Math.sign(cz - nz) || 1;
      for (let i = 0; i < 8; i++) {
        const pts = [];
        const alts = i < 4;
        const ex = alts ? (ar() - 0.5) * 1.6 : dirx * (1.2 + ar() * 1.8);
        const ez = alts ? (ar() - 0.5) * 1.6 : dirz * (1.2 + ar() * 1.8);
        const ey = alts ? ALCADA + 0.1 : 0.05;
        for (let k = 0; k <= 6; k++) {
          const u = k / 6;
          pts.push(new THREE.Vector3(ex * u + Math.sin(u * 5 + i) * 0.35, (alts ? 0.8 : 0.5) + (ey - (alts ? 0.8 : 0.5)) * Math.pow(u, alts ? 0.8 : 0.5) + (alts ? 0 : Math.sin(u * 3.1) * 0.3), ez * u + Math.cos(u * 4 + i) * 0.35));
        }
        const tub = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.03 + ar() * 0.04, 6), i % 2 ? matClar : matCarn);
        niu.add(tub);
      }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.espora, color: 0xff2a3a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.set(0, 1.2, 0);
      glow.scale.set(6, 4, 1);
      niu.add(glow);
      niu.scale.setScalar(0.001);
      niu.visible = false;
      grup.add(niu);
      S.niu = { grup: niu, matCarn, matClar, glow };
    }

    this.arrel.add(grup);
    return S;
  }

  /* ---------------------------------------------------------------- dades */

  /** Aplica `vista.infeccio` (cridat a cada vista del servidor). */
  actualitza(v) {
    if (!v) return;
    if (Array.isArray(v.infeccio)) {
      for (const e of v.infeccio) {
        if (!e || !SALA[e.sala]) continue;
        const g = Number.isFinite(e.grau) ? e.grau : (e.nivell ?? 0);
        this.obj.set(e.sala, g);
        if (this.primer || !this.cur.has(e.sala)) this.cur.set(e.sala, g);
      }
      this.primer = false;
    }
    if (Array.isArray(v.infeccioPortes)) this.portes = v.infeccioPortes;
  }

  /** Per a proves i captures: força el grau actual d'unes quantes sales. */
  fixa(llista, salt = true) {
    for (const [id, g] of Object.entries(llista || {})) {
      this.obj.set(id, g);
      if (salt) this.cur.set(id, g);
    }
    this.primer = false;
  }

  grau(id) { return this.cur.get(id) || 0; }

  /** On és el niu d'una sala (per a captures i proves). */
  posNiu(id) {
    const n = this.sales.get(id)?.niu?.grup?.position;
    return n ? { x: n.x, z: n.z } : null;
  }

  /** Color (CSS) d'una sala al minimapa, tenyit de manera subtil segons la infecció. */
  tintaMapa(id) {
    const g = this.grau(id);
    const s = SALA[id];
    if (!s || g < 0.15) return null;
    const base = new THREE.Color(s.color);
    const k = clamp(g / 3, 0, 1);
    base.lerp(VERD, clamp(g / 2, 0, 1) * 0.5).lerp(ROIG, sm((g - 1.8) / 1.2) * 0.65);
    const a = Math.round(0x26 + 0x18 * k);
    return `#${base.getHexString()}${a.toString(16).padStart(2, '0')}`;
  }

  /* -------------------------------------------------------------- fotograma */

  fotograma(t, dt) {
    if (!this.arrel || !this.joc.motor) return;
    this.t = t;
    dt = Math.min(dt || 0.016, 0.1);
    const cam = this.joc.motor.camera.position;
    // Segueix el servidor amb suavitat.
    for (const [id, g] of this.obj) {
      let c = this.cur.get(id) ?? 0;
      const d = g - c;
      if (Math.abs(d) > 1e-3) c += Math.sign(d) * Math.min(Math.abs(d), VELOCITAT * dt * (Math.abs(d) > 1 ? 2.2 : 1));
      this.cur.set(id, c);
      if (c > 0.05 && !this.sales.has(id)) this.sales.set(id, this.construeix(id));
    }
    let salaCam = null;
    for (const s of SALES) {
      if (cam.x >= s.x[0] && cam.x <= s.x[1] && cam.z >= s.z[0] && cam.z <= s.z[1]) salaCam = s.id;
    }
    for (const [id, S] of this.sales) {
      if (!S) continue;
      const g = this.cur.get(id) || 0;
      this.pintaSala(S, g, t, dt, cam);
    }
    this.pintaLlums(t, dt);
    this.pintaBoira(salaCam, dt);
    this.pintaPortes();
    this.pista(salaCam);
    this.neteja(t, salaCam);
  }

  pintaSala(S, g, t, dt, cam) {
    const visible = g > 0.03;
    S.grup.visible = visible;
    if (!visible) return;
    // Lluny i fora de la vista no cal animar res.
    const prop = cam.x > S.x0 - 38 && cam.x < S.x1 + 38 && cam.z > S.z0 - 38 && cam.z < S.z1 + 38;
    S.terraA.material.opacity = 0.9 * sm(g / 1.3);
    S.terraA.visible = false; // sense taques al terra
    const ven = sm((g - 0.9) / 1.5);
    S.terraB.material.opacity = 0.95 * ven;
    S.terraB.material.emissiveIntensity = 0.5 * sm((g - 2) / 1) * (0.8 + 0.2 * Math.sin(t * 2.4));
    S.terraB.visible = false; // sense venes al terra
    {
      const op = 0.18 * clamp(g, 0, 1) + 0.17 * clamp(g - 1, 0, 1) + 0.15 * clamp(g - 2, 0, 1);
      const col = TINTA_VERDA.clone().lerp(TINTA_ROJA, sm((g - 1.8) / 1.2));
      const T = S.tinta;
      for (const [m, f] of [[T.terra, 0.7], [T.sostre, 1], ...T.parets.map((q) => [q, 0.9])]) {
        m.material.color.copy(col);
        m.material.opacity = op * f;
        m.visible = op > 0.01;
      }
    }
    const flor = sm((g - 1.0) / 1.5);
    S.sostre.material.opacity = 0.92 * flor;
    S.sostre.visible = flor > 0.01;

    for (const p of S.parts) {
      const k = sm((g - p.llindar) / 0.7);
      p.mesh.visible = k > 0.01;
      if (!p.mesh.visible) continue;
      if (p.tipus === 'cortina') {
        p.mesh.scale.y = k; // es deixa caure
        p.mesh.material.opacity = 1;
      } else if (p.tipus === 'toll') {
        p.mesh.scale.setScalar(0.35 + 0.65 * k);
        p.mesh.material.opacity = 0.92 * k;
      } else if (p.tipus === 'paret') {
        p.mesh.material.opacity = 0.95 * k;
      } else {
        p.mesh.material.opacity = 0.85 * k;
      }
    }

    // Esporades.
    const E = S.espores;
    const kEsp = sm(g / 2.4) * (Qualitat.get('particules') ?? 1);
    E.pts.visible = kEsp > 0.02 && prop;
    if (E.pts.visible) {
      E.pts.material.opacity = 0.18 + 0.5 * kEsp;
      E.pts.material.size = 0.26 + 0.12 * (g / 3);
      E.pts.material.color.setHex(g > 2.2 ? 0xd8805a : 0x9ed67a);
      E.pts.geometry.setDrawRange(0, Math.round(E.N * kEsp));
      const a = E.pos;
      const lim = Math.round(E.N * kEsp);
      for (let i = 0; i < lim; i++) {
        const f = E.fase[i];
        a[i * 3] += Math.sin(t * 0.5 + f) * 0.18 * dt;
        a[i * 3 + 1] += (0.12 + 0.1 * Math.sin(f)) * dt;
        a[i * 3 + 2] += Math.cos(t * 0.4 + f * 1.3) * 0.18 * dt;
        if (a[i * 3 + 1] > ALCADA - 0.25) a[i * 3 + 1] = 0.2;
      }
      E.pts.geometry.attributes.position.needsUpdate = true;
    }

    // Niu.
    const N = S.niu;
    const kn = sm((g - 2.25) / 0.75);
    N.grup.visible = kn > 0.01;
    if (N.grup.visible) {
      const pols = Math.pow(Math.max(0, Math.sin(t * 6.9)), 3) * 0.7 + Math.pow(Math.max(0, Math.sin(t * 6.9 - 1.15)), 3) * 0.4;
      N.grup.scale.setScalar(Math.max(0.001, kn * (1 + 0.045 * pols)));
      N.matCarn.emissiveIntensity = 0.3 + 0.7 * pols;
      N.matClar.emissiveIntensity = 0.25 + 0.55 * pols;
      N.glow.material.opacity = (0.2 + 0.4 * pols) * kn;
    }
  }

  /** Les llums virtuals del motor: s'apaguen, virin a verd i després a vermell, parpellegen. */
  pintaLlums(t) {
    const llums = this.joc.motor.llums;
    if (!llums) return;
    for (const l of llums) {
      if (!l.sala) continue;
      if (!this.llumsOri.has(l)) this.llumsOri.set(l, { base: l.base, color: l.llum.color.clone() });
      const o = this.llumsOri.get(l);
      const g = this.cur.get(l.sala) || 0;
      if (g < 0.02) {
        if (l.__inf) { l.base = o.base; l.llum.color.copy(o.color); l.__inf = false; }
        continue;
      }
      l.__inf = true;
      const apaga = 0.22 * clamp(g, 0, 1) + 0.28 * clamp(g - 1, 0, 1) + 0.25 * clamp(g - 2, 0, 1);
      const cicle = Math.sin(t * 17 + l.fase) * Math.sin(t * 4.3 + l.fase * 2.1) * Math.sin(t * 1.3 + l.fase * 0.7);
      const parpelleig = g > 1.1 && cicle > 0.55 ? 1 - 0.65 * clamp(g - 1, 0, 1) : 1;
      l.base = o.base * (1 - apaga) * parpelleig;
      l.llum.color.copy(o.color).lerp(VERD, clamp(g / 1.6, 0, 1) * 0.55).lerp(ROIG, sm((g - 1.9) / 1.1) * 0.75);
    }
  }

  /** La boira s'espesseix i vira a verd/vermell dins la sala infectada. */
  pintaBoira(salaCam, dt) {
    const fog = this.joc.motor.escena.fog;
    if (!fog) return;
    const g = salaCam ? (this.cur.get(salaCam) || 0) : 0;
    const objectiu = clamp(g / 3, 0, 1);
    this.fogK += (objectiu - this.fogK) * Math.min(1, dt * 1.2);
    const k = this.fogK;
    if (!this.fogBase) this.fogBase = { color: fog.color.clone(), near: fog.near, far: fog.far, f: 1 };
    // `aplicaQualitat` reescriu near/far: es recupera la base dividint pel factor que hi vam posar.
    const baseNear = fog.near / this.fogBase.f;
    const baseFar = fog.far / this.fogBase.f;
    const f = 1 - 0.38 * sm(k * 1.2);
    fog.near = baseNear * f; fog.far = baseFar * (1 - 0.3 * sm(k * 1.2));
    this.fogBase.f = f;
    const verd = new THREE.Color(0x0c1c0b); const roig = new THREE.Color(0x230708);
    fog.color.copy(this.fogBase.color).lerp(verd, clamp(k * 2, 0, 1)).lerp(roig, sm((k - 0.6) / 0.4) * 0.9);
    const fons = this.joc.motor.escena.background;
    if (fons && fons.isColor) fons.copy(fog.color);
  }

  /** Taulons a les portes sellades. */
  pintaPortes() {
    const vius = new Set();
    for (const p of this.portes) {
      const clau = `${p.sala}:${p.paret}:${p.x}:${p.z}`;
      vius.add(clau);
      if (this.taulons.has(clau)) continue;
      const g = new THREE.Group();
      const horitz = p.paret === 'nord' || p.paret === 'sud'; // la paret va en x
      const dins = { nord: [0, 1], sud: [0, -1], est: [-1, 0], oest: [1, 0] }[p.paret];
      g.position.set(p.x + dins[0] * 0.22, 0, p.z + dins[1] * 0.22);
      g.rotation.y = horitz ? 0 : Math.PI / 2;
      const m = new THREE.MeshLambertMaterial({ map: this.T.taulo });
      for (const [y, gir] of [[0.65, 0.06], [1.2, -0.05], [1.75, 0.04]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 0.06), m);
        b.position.set((Math.random() - 0.5) * 0.1, y, 0);
        b.rotation.z = gir;
        g.add(b);
      }
      this.arrel.add(g);
      this.taulons.set(clau, g);
    }
    for (const [clau, g] of this.taulons) {
      if (vius.has(clau)) continue;
      this.arrel.remove(g);
      g.traverse((o) => { o.geometry?.dispose?.(); });
      this.taulons.delete(clau);
    }
  }

  /* --------------------------------------------------------------- tecles */

  lligaTecles() {
    const tecla = (accio, per) => (typeof window !== 'undefined' && window.Ajustos?.tecla?.(accio)) || per;
    const ok = () => this.joc.fase === 'nit' && !this.joc.mort && !this.joc.ocupada?.() && !this.joc.escrivint && !this.joc.cine?.viva;
    this.onKeyDown = (e) => {
      if (e.repeat || !ok() || document.pointerLockElement !== this.joc.llenc) return;
      if (e.code === tecla('netejar', 'KeyC')) this.netejant = true;
      else if (e.code === tecla('sellar', 'KeyB')) this.sella();
    };
    this.onKeyUp = (e) => { if (e.code === tecla('netejar', 'KeyC')) this.netejant = false; };
    this.onBlur = () => { this.netejant = false; };
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  /** Mentre es manté la tecla i ets en una sala infectada, demana neteja cada mig segon. */
  neteja(t, salaCam) {
    if (!this.netejant) return;
    if (this.joc.fase !== 'nit' || this.joc.mort) { this.netejant = false; return; }
    if (t - this.netejaT < CADA_NETEJA) return;
    this.netejaT = t;
    if (!salaCam || (this.cur.get(salaCam) || 0) < 0.1) return;
    try {
      const r = this.joc.post?.('/infeccio/neteja', {});
      r?.then?.((out) => { if (out?.vista) this.joc.aplica?.(out.vista); }).catch?.(() => {});
    } catch { /* sense xarxa: ignorat */ }
  }

  sella() {
    try {
      const r = this.joc.post?.('/infeccio/sella', {});
      r?.then?.((out) => {
        if (out?.error) this.joc.flaix?.(out.error, 'mal', 1800);
        else if (out?.ok) this.joc.flaix?.('porta sellada', 'bo', 1600);
      }).catch?.(() => {});
    } catch { /* ignorat */ }
  }

  /** Una sola pista, la primera vegada que entres en una sala infectada (nivell 2). */
  pista(salaCam) {
    if (this.pistaFeta || !salaCam || (this.cur.get(salaCam) || 0) < 1.6) return;
    this.pistaFeta = true;
    try { if (localStorage.getItem(CLAU_PISTA)) return; localStorage.setItem(CLAU_PISTA, '1'); } catch { /* sense emmagatzematge */ }
    const k = (a, d) => String(window.Ajustos?.tecla?.(a) || d).replace(/^Key/, '');
    this.joc.flaix?.(`Mantén ${k('netejar', 'KeyC')} per netejar la sala · ${k('sellar', 'KeyB')} sella la porta`, '', 4200);
  }
}
