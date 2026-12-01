/* ==========================================================================
   CODI VERMELL — el fons 3D de la portada
   --------------------------------------------------------------------------
   Un passadís d'hospital de nit amb la llum d'emergència vermella que
   parpelleja, boira, i al fons una silueta (el zombi v5) que respira. La
   càmera avança a poc a poc i se't gira una mica, com si algú caminés.

   NO fa servir el motor del joc (`motor3d.js`): carregar l'hospital sencer
   per a un menú és absurd. És una escena pròpia de quatre caixes, amb
   textures fetes amb canvas (cap fitxer) i un sol GLB, el zombi, que es
   baixa a part, SENSE barra de càrrega i quan el navegador no té res més a
   fer: el menú surt al moment i el zombi s'hi va fent present.

   Cost: 3 llums puntuals, cap ombra, cap postproces (la vinyeta i el gra són
   CSS). Amb el preset «baix» renderitza a mitja resolució i a 30 fps, sense
   pols en suspensió i amb el LOD més petit. Si la pestanya no és visible o el
   menú s'amaga, el bucle s'atura del tot.

   Accessibilitat: amb `prefers-reduced-motion` no hi ha parpelleig (només una
   respiració lenta de la llum) i la càmera gairebé no es mou.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const RUTA_ZOMBI = 'model/v5/zombi';

/* ------------------------------------------------------------- textures */

/** Soroll determinista (perquè dues càrregues facin el mateix passadís). */
function aleatori(llavor) {
  let s = llavor >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function llenc(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function textura(c, repX = 1, repY = 1, color = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX, repY);
  t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Rajola de vinil gastada, amb juntes i taques. */
function texTerra() {
  const [c, g] = llenc(512, 512);
  const r = aleatori(7);
  g.fillStyle = '#5b6764';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.07})`;
    g.fillRect(r() * 512, r() * 512, 2 + r() * 14, 2 + r() * 14);
  }
  g.strokeStyle = 'rgba(8,12,12,.85)';
  g.lineWidth = 3;
  for (let i = 0; i <= 512; i += 256) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  // taques fosques i una línia groga de guia que s'esborra
  for (let i = 0; i < 7; i++) {
    const x = r() * 512, y = r() * 512, rad = 30 + r() * 80;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(10,6,6,.38)'); gr.addColorStop(1, 'rgba(10,6,6,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return textura(c, 2, 14);
}

/** Paret: sòcol verd fosc, pintura bruta a dalt, junta, taques d'humitat. */
function texParet() {
  const [c, g] = llenc(512, 512);
  const r = aleatori(21);
  const sup = g.createLinearGradient(0, 0, 0, 512);
  sup.addColorStop(0, '#9aa5a0'); sup.addColorStop(0.55, '#8f9a95'); sup.addColorStop(0.56, '#3d5a52'); sup.addColorStop(1, '#31493f');
  g.fillStyle = sup; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = `rgba(${r() < 0.55 ? '0,0,0' : '255,255,255'},${r() * 0.06})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 10, 1 + r() * 10);
  }
  g.fillStyle = 'rgba(20,24,22,.9)'; g.fillRect(0, 282, 512, 5); // junta
  g.fillStyle = 'rgba(210,215,210,.55)'; g.fillRect(0, 276, 512, 4); // cantell del sòcol
  for (let i = 0; i < 9; i++) { // humitat que baixa del sostre
    const x = r() * 512, ample = 20 + r() * 70, alt = 60 + r() * 180;
    const gr = g.createLinearGradient(0, 0, 0, alt);
    gr.addColorStop(0, 'rgba(40,34,26,.35)'); gr.addColorStop(1, 'rgba(40,34,26,0)');
    g.fillStyle = gr; g.fillRect(x, 0, ample, alt);
  }
  return textura(c, 8, 1);
}

function texSostre() {
  const [c, g] = llenc(256, 256);
  const r = aleatori(5);
  g.fillStyle = '#7d8783'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = `rgba(0,0,0,${r() * 0.07})`; g.fillRect(r() * 256, r() * 256, 2 + r() * 6, 2 + r() * 6);
  }
  g.strokeStyle = 'rgba(20,26,24,.9)'; g.lineWidth = 4; g.strokeRect(0, 0, 256, 256);
  return textura(c, 2, 16);
}

function texPorta() {
  const [c, g] = llenc(128, 256);
  g.fillStyle = '#4c5a55'; g.fillRect(0, 0, 128, 256);
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(10, 10, 108, 236);
  g.fillStyle = '#0a1311'; g.fillRect(34, 36, 60, 70); // finestreta
  g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(34, 36, 60, 5);
  g.fillStyle = '#c9ccc8'; g.fillRect(100, 128, 8, 4); // maneta
  return textura(c);
}

/** Halo radial per a la resplendor vermella (sprite additiu). */
function texHalo() {
  const [c, g] = llenc(256, 256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,.55)');
  gr.addColorStop(0.5, 'rgba(255,255,255,.14)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/* ------------------------------------------------------------ el passadís */

const AMPLE = 3.2;
const ALT = 2.9;
const LLARG = 40;
const Z_FONS = -LLARG + 4;

function muntaPassadis(escena, baix) {
  const mat = (o) => new THREE.MeshStandardMaterial(o);

  const terra = new THREE.Mesh(
    new THREE.PlaneGeometry(AMPLE, LLARG),
    mat({ map: texTerra(), roughness: 0.34, metalness: 0.12, color: 0xb8c4c0 }),
  );
  terra.rotation.x = -Math.PI / 2;
  terra.position.z = -LLARG / 2 + 4;
  escena.add(terra);

  const sostre = new THREE.Mesh(new THREE.PlaneGeometry(AMPLE, LLARG), mat({ map: texSostre(), roughness: 0.95 }));
  sostre.rotation.x = Math.PI / 2;
  sostre.position.set(0, ALT, -LLARG / 2 + 4);
  escena.add(sostre);

  const texP = texParet();
  for (const costat of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(LLARG, ALT), mat({ map: texP, roughness: 0.82 }));
    p.rotation.y = -costat * Math.PI / 2;
    p.position.set(costat * AMPLE / 2, ALT / 2, -LLARG / 2 + 4);
    escena.add(p);
  }
  const fons = new THREE.Mesh(new THREE.PlaneGeometry(AMPLE, ALT), mat({ color: 0x2a3330, roughness: 0.9 }));
  fons.position.set(0, ALT / 2, Z_FONS);
  escena.add(fons);

  // Portes cada 5 m, alternades; una d'oberta (fosca) per on «surten».
  const texPorta1 = texPorta();
  const matPorta = mat({ map: texPorta1, roughness: 0.6 });
  const matMarc = mat({ color: 0x38423f, roughness: 0.7 });
  for (let i = 1; i < 7; i++) {
    for (const costat of [-1, 1]) {
      const z = 0.5 - i * 5.2 - (costat > 0 ? 2.4 : 0);
      const marc = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.25, 1.3), matMarc);
      marc.position.set(costat * (AMPLE / 2 - 0.03), 1.12, z);
      escena.add(marc);
      const porta = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 1.1), matPorta);
      porta.position.set(costat * (AMPLE / 2 - 0.08), 1.08, z);
      escena.add(porta);
    }
  }

  // Passamà al llarg de les dues parets (fa de profunditat i de reflex).
  const matMa = mat({ color: 0x9aa09c, roughness: 0.3, metalness: 0.7 });
  for (const costat of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, LLARG, 8), matMa);
    m.rotation.x = Math.PI / 2;
    m.position.set(costat * (AMPLE / 2 - 0.08), 0.95, -LLARG / 2 + 4);
    escena.add(m);
  }

  // Canonades al sostre.
  const matCan = mat({ color: 0x3a4240, roughness: 0.6, metalness: 0.4 });
  for (const x of [-1.1, -0.95]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, LLARG, 8), matCan);
    c.rotation.x = Math.PI / 2;
    c.position.set(x, ALT - 0.12, -LLARG / 2 + 4);
    escena.add(c);
  }

  // Fluorescents: la majoria morts; dos encara fan el que poden.
  const fluor = [];
  const geoF = new THREE.BoxGeometry(0.28, 0.07, 1.3);
  for (let i = 0; i < 8; i++) {
    const viu = i === 1 || i === 4;
    const m = new THREE.MeshStandardMaterial({
      color: 0x2b302f,
      emissive: viu ? 0xcfe6dc : 0x6a7470,
      emissiveIntensity: viu ? 1 : 0.03,
      roughness: 0.5,
    });
    const f = new THREE.Mesh(geoF, m);
    f.position.set(0, ALT - 0.04, 0.5 - i * 5);
    escena.add(f);
    if (viu) fluor.push(m);
  }

  // Una llitera abandonada contra la paret, a mitja distància.
  const llit = new THREE.Group();
  const matL = mat({ color: 0xaab3af, roughness: 0.45, metalness: 0.5 });
  const matM = mat({ color: 0x6d7f7a, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.07, 2.0), matL);
  base.position.y = 0.62;
  const matalas = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, 1.9), matM);
  matalas.position.y = 0.72;
  llit.add(base, matalas);
  for (const [x, z] of [[-0.34, -0.9], [0.34, -0.9], [-0.34, 0.9], [0.34, 0.9]]) {
    const pota = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 6), matL);
    pota.position.set(x, 0.3, z);
    llit.add(pota);
  }
  llit.position.set(-1.0, 0, -7.2);
  llit.rotation.y = 0.12;
  escena.add(llit);

  // Pòsters de paret (rectangles pàl·lids) per trencar el pla.
  const matCart = mat({ color: 0x8c928d, roughness: 0.9 });
  for (const [x, z] of [[-1, -3.2], [1, -9.5], [-1, -13.5]]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.8, 0.55), matCart);
    c.position.set(x * (AMPLE / 2 - 0.02), 1.55, z);
    escena.add(c);
  }
  void baix;
  return { fluor };
}

/** Pols en suspensió, il·luminada pel vermell. */
function muntaPols(escena) {
  const n = 140;
  const pos = new Float32Array(n * 3);
  const r = aleatori(99);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (r() - 0.5) * (AMPLE - 0.3);
    pos[i * 3 + 1] = 0.2 + r() * (ALT - 0.4);
    pos[i * 3 + 2] = 3 - r() * 24;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(
    g,
    new THREE.PointsMaterial({ color: 0xff8a8a, map: texHalo(), size: 0.07, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }),
  );
  escena.add(p);
  return p;
}

/* -------------------------------------------------------------- el zombi */

/** Els GLB v3+ exporten els materials en mode blend: es deixen opacs. */
function netejaMaterials(escena) {
  const fets = new Set();
  escena.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    for (const m of [].concat(o.material)) {
      if (!m || fets.has(m)) continue;
      fets.add(m);
      const pel = /hair|lash|brow|beard|cilia|pelo|cabell/i.test(`${m.name} ${o.name}`);
      m.transparent = false;
      m.depthWrite = true;
      m.alphaTest = pel ? 0.45 : 0;
      m.needsUpdate = true;
    }
  });
}

async function baixaZombi(lod) {
  const r = await fetch(`${RUTA_ZOMBI}${lod}.glb`);
  if (!r.ok) return null;
  const b = await r.arrayBuffer();
  return new Promise((resol) => {
    try {
      new GLTFLoader().parse(b, '', (g) => resol(g), () => resol(null));
    } catch {
      resol(null);
    }
  });
}

/** Ossos que movem l'idle: si el model no els porta, no passa res. */
const OSSOS = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'clavicle_l', 'clavicle_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'pelvis'];

/* ------------------------------------------------------------------- API */

/**
 * Munta el fons dins `contenidor` i el posa a rodar.
 * @param {HTMLElement} contenidor
 * @param {{preset?:string, reduit?:boolean}} [o]
 */
export function creaFons(contenidor, o = {}) {
  const preset = o.preset || 'alt';
  const baix = preset === 'baix';
  const reduit = o.reduit ?? (matchMedia?.('(prefers-reduced-motion: reduce)').matches || false);

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  contenidor.appendChild(canvas);

  const render = new THREE.WebGLRenderer({ canvas, antialias: !baix, powerPreference: 'high-performance', alpha: false });
  render.outputColorSpace = THREE.SRGBColorSpace;
  render.toneMapping = THREE.ACESFilmicToneMapping;
  render.toneMappingExposure = 1.0;
  render.setClearColor(0x050202, 1);

  const escena = new THREE.Scene();
  escena.fog = new THREE.FogExp2(0x140506, 0.09);
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 60);

  const { fluor } = muntaPassadis(escena, baix);
  const pols = baix ? null : muntaPols(escena);

  // Llums: la vermella del fons (la que retalla el zombi), la d'alarma del
  // sostre, i una de freda i poruga d'un fluorescent que no s'acaba de morir.
  escena.add(new THREE.HemisphereLight(0x2c3a38, 0x0e0606, 0.4));
  const llumFons = new THREE.PointLight(0xff1a22, 140, 26, 1.6);
  llumFons.position.set(0, 2.1, -17.5);
  const llumAlarma = new THREE.PointLight(0xff2a2a, 38, 12, 1.9);
  llumAlarma.position.set(0, 2.55, -4);
  const llumFreda = new THREE.PointLight(0xbfe9d8, 18, 9, 1.8);
  llumFreda.position.set(0, 2.55, -5);
  escena.add(llumFons, llumAlarma, llumFreda);

  // Resplendor additiva darrere del zombi: és el que fa de «boira il·luminada».
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texHalo(), color: 0xff1d26, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  halo.scale.set(9, 7, 1);
  halo.position.set(0, 1.5, -18.2);
  escena.add(halo);
  // Rètol de sortida (un rectangle vermell que crema).
  const rotol = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.22, 0.04),
    new THREE.MeshBasicMaterial({ color: 0xff3b3b, fog: false }),
  );
  rotol.position.set(0, 2.45, Z_FONS + 0.05);
  escena.add(rotol);

  // El zombi.
  const zombi = new THREE.Group();
  zombi.position.set(0.15, 0, -11.6);
  escena.add(zombi);
  const ossos = {};
  const repos = {};
  const mons = {};
  const paresMon = {};
  let zombiPresent = 0; // 0..1, perquè no aparegui de cop
  let zombiModel = null;
  const lod = baix || preset === 'mig' ? '_lod2' : '_lod1';
  const arrenca = () =>
    baixaZombi(lod).then((g) => {
      if (!g || morta) return;
      const m = g.scene;
      netejaMaterials(m);
      m.updateMatrixWorld(true);
      const caixa = new THREE.Box3().setFromObject(m);
      const alt = caixa.max.y - caixa.min.y || 1.8;
      m.scale.setScalar(1.84 / alt);
      m.position.y = -caixa.min.y * (1.84 / alt);
      for (const n of OSSOS) {
        const os = m.getObjectByName(n);
        if (!os) continue;
        ossos[n] = os;
        repos[n] = os.quaternion.clone();
        // Orientació de repòs al món (pròpia i del pare): amb això es poden
        // donar els girs en eixos del MÓN («baixa el braç») sense saber com
        // estan orientats els ossos del model.
        os.getWorldQuaternion((mons[n] = new THREE.Quaternion()));
        os.parent?.getWorldQuaternion((paresMon[n] = new THREE.Quaternion()));
      }
      zombi.add(m);
      zombiModel = m;
      zombi.visible = true;
    });
  zombi.visible = false;
  // Precàrrega DIFERIDA: quan el navegador no té res més a fer.
  const quanLliure = window.requestIdleCallback || ((f) => setTimeout(f, 350));
  quanLliure(arrenca, { timeout: 1500 });

  /* ------------------------------------------------------------ mides */
  let ample = 0;
  let alt = 0;
  const redimensiona = () => {
    const w = contenidor.clientWidth || innerWidth;
    const h = contenidor.clientHeight || innerHeight;
    if (w === ample && h === alt) return;
    ample = w; alt = h;
    const ratio = Math.min(devicePixelRatio || 1, baix ? 0.6 : preset === 'mig' ? 1 : 1.25);
    render.setPixelRatio(ratio);
    render.setSize(w, h, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    cam.aspect = w / h;
    // El passadís es desplaça cap a la dreta: el títol viu a l'esquerra.
    const desplaca = w / h > 1.2 ? -0.17 : 0;
    cam.setViewOffset(w, h, w * desplaca, 0, w, h);
    cam.fov = w / h > 1.2 ? 56 : 70;
    cam.updateProjectionMatrix();
  };
  const obs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(redimensiona) : null;
  obs?.observe(contenidor);
  redimensiona();

  /* ----------------------------------------------------------- el bucle */
  let morta = false;
  let aturada = false;
  let ultim = 0;
  let t = 0;
  let rafId = 0;
  const pas = baix ? 1000 / 30 : 1000 / 60;
  const r = aleatori(Date.now() & 0xffff);
  let propParpelleig = 5 + r() * 5; // s fins al proper cop d'apagada
  let parpelleigFins = 0;
  let aparicio = 0;
  let frames = 0;
  let comprova = 0;
  let amagat = false;

  /** Intensitat 0..1 de la llum vermella: respira i, de tant en tant, es talla. */
  function llumVermella(s) {
    const respira = 0.78 + 0.18 * Math.sin(s * 1.15) + 0.04 * Math.sin(s * 7.3);
    if (reduit) return respira;
    if (s > propParpelleig) {
      parpelleigFins = s + 0.55 + r() * 0.5;
      propParpelleig = s + 6 + r() * 9;
    }
    if (s < parpelleigFins) {
      // Com a màxim ~3 canvis per segon: res d'estroboscòpic.
      const k = Math.floor((parpelleigFins - s) * 6);
      return k % 2 ? 0.14 : 0.7 * respira;
    }
    return respira;
  }

  function fotograma(ara) {
    rafId = requestAnimationFrame(fotograma);
    if (aturada || document.hidden) { ultim = ara; return; }
    // Menú amagat (pel·lícula, pausa, partida): no es dibuixa res.
    if ((++comprova & 15) === 0) amagat = canvas.getClientRects().length === 0;
    if (amagat) { ultim = ara; return; }
    if (ara - ultim < pas - 2) return;
    const dt = Math.min(0.1, (ara - ultim) / 1000 || 0.016);
    ultim = ara;
    t += dt;
    aparicio = Math.min(1, aparicio + dt / 3.2);
    const ap = aparicio * aparicio * (3 - 2 * aparicio);

    const v = llumVermella(t);
    llumFons.intensity = 170 * v * ap;
    llumAlarma.intensity = 70 * (0.25 + 0.75 * Math.max(0, Math.sin(t * 1.9))) * (0.5 + 0.5 * v) * ap;
    halo.material.opacity = (0.34 + 0.5 * v) * ap;
    rotol.material.color.setRGB(1 * (0.35 + 0.65 * v), 0.16 * v, 0.16 * v);
    const fr = reduit ? 0.8 : (Math.sin(t * 23) * Math.sin(t * 5.1) > 0.55 ? 0.15 : 1) * (0.7 + 0.3 * Math.sin(t * 0.7));
    llumFreda.intensity = 11 * fr * ap;
    for (const m of fluor) m.emissiveIntensity = 0.6 * fr;
    escena.fog.density = 0.115 - 0.03 * ap;

    // Càmera: avança lentíssim (va i ve, perquè el bucle no es noti) i balanceja.
    const k = reduit ? 0.15 : 1;
    const avanca = (1 - Math.cos(t * 0.045)) * 1.9; // 0..3.8 m en ~140 s
    cam.position.set(
      Math.sin(t * 0.31) * 0.09 * k,
      1.58 + Math.sin(t * 0.8) * 0.018 * k,
      3.2 - avanca,
    );
    cam.lookAt(Math.sin(t * 0.17) * 0.55 * k + 0.1, 1.46 + Math.sin(t * 0.23) * 0.06 * k, -20);
    cam.rotateZ(Math.sin(t * 0.21) * 0.012 * k);

    // Zombi: respira, el cap oscil·la, els braços pengen i es balancegen.
    if (zombiModel) {
      zombiPresent = Math.min(1, zombiPresent + dt / 4);
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const gira = (nom, x, y, z) => {
        const os = ossos[nom];
        if (!os) return;
        e.set(x, y, z);
        q.setFromEuler(e);
        os.quaternion.copy(repos[nom]).multiply(q);
      };
      const sw = Math.sin(t * 0.55);
      const br = Math.sin(t * 1.1);
      gira('spine_01', 0.05 + 0.012 * br, 0.05 * sw, 0.03 * sw);
      gira('spine_02', 0.07 + 0.015 * br, 0.04 * sw, -0.02 * sw);
      gira('spine_03', 0.08 + 0.02 * br, 0, 0);
      gira('neck_01', 0.1, 0.1 * Math.sin(t * 0.33), 0.12 + 0.05 * Math.sin(t * 0.41));
      gira('head', 0.1, 0.12 * Math.sin(t * 0.29 + 1), 0.08 * Math.sin(t * 0.37));
      // Braços: de la T del model a una postura de zombi (un penja, l'altre
      // s'alça mig endavant), cada un amb el seu balanç lent.
      const mou = (nom, delta, deltaPare) => {
        const os = ossos[nom];
        if (!os) return;
        // local = inv(pareRepòs) · inv(deltaPare) · delta · mónRepòs
        const l = paresMon[nom].clone().invert();
        if (deltaPare) l.multiply(deltaPare.clone().invert());
        l.multiply(delta).multiply(mons[nom]);
        os.quaternion.copy(l);
      };
      const costat = (nom) => ossos[nom]?.getWorldPosition(new THREE.Vector3()).x;
      const eX = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
      const eZ = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
      const cx = costat('upperarm_l');
      const sl = cx > 0 ? -1 : 1; // el braç de +X baixa girant en negatiu sobre Z
      const dl = eX(-0.35 - 0.05 * sw).multiply(eZ(sl * (1.3 + 0.04 * Math.sin(t * 0.6))));
      const dr = eX(-1.05 - 0.06 * Math.sin(t * 0.52 + 1)).multiply(eZ(-sl * (1.2 + 0.05 * sw)));
      mou('upperarm_l', dl);
      mou('upperarm_r', dr);
      mou('lowerarm_l', eX(-0.55).multiply(dl), dl);
      mou('lowerarm_r', eX(-0.5 - 0.08 * br).multiply(dr), dr);
      zombi.position.z = -11.6 + 0.45 * Math.sin(t * 0.06); // s'acosta i s'allunya molt a poc a poc
      zombi.position.x = 0.15 + 0.12 * Math.sin(t * 0.09);
      zombi.rotation.y = 0.12 * Math.sin(t * 0.11);
      zombi.scale.setScalar(1);
      void zombiPresent;
    }

    if (pols) pols.rotation.y = Math.sin(t * 0.05) * 0.02, pols.position.y = Math.sin(t * 0.2) * 0.05;

    render.render(escena, cam);
    frames++;
    if (aparicio > 0.02 && !canvas.classList.contains('visible')) canvas.classList.add('visible');
  }
  rafId = requestAnimationFrame(fotograma);

  return {
    canvas,
    /** Fotogrames dibuixats i cost de l'últim (per mesurar des de les proves). */
    mesura: () => ({ fotogrames: frames, crides: render.info.render.calls, triangles: render.info.render.triangles, ratio: render.getPixelRatio() }),
    /** Pausa o reprèn (menú amagat). */
    pausa(si) { aturada = !!si; if (!si) ultim = performance.now(); },
    /** Desmunta del tot i allibera la GPU. */
    atura() {
      morta = true;
      cancelAnimationFrame(rafId);
      obs?.disconnect();
      escena.traverse((n) => {
        n.geometry?.dispose?.();
        for (const m of [].concat(n.material || [])) {
          for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) m?.[k]?.dispose?.();
          m?.dispose?.();
        }
      });
      render.dispose();
      render.forceContextLoss?.();
      canvas.remove();
    },
  };
}
