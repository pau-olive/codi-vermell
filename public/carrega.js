/* ==========================================================================
   CODI VERMELL — barra de carrega
   --------------------------------------------------------------------------
   Una linia fina a dalt de tot, sense text, amb el progres REAL de les
   descarregues dels models (.glb). S'enganxa a `GLTFLoader.load`, de manera
   que no cal tocar cap carregador: tot el que es baixi a partir de la
   importacio d'aquest modul compta. Quan l'ultima descarrega acaba, la barra
   s'esvaeix i desapareix.
   ========================================================================== */

import { GLTFLoader } from './vendor/GLTFLoader.js';

const fonts = new Map(); // peticio -> {carregat, total, fet}
let barra = null;
let pendents = 0;
let tanca = null;

function pinta() {
  if (typeof document === 'undefined') return;
  if (!barra) {
    barra = document.createElement('div');
    barra.setAttribute('aria-hidden', 'true');
    barra.style.cssText =
      'position:fixed;left:0;top:0;height:2px;width:0;z-index:99999;pointer-events:none;' +
      'background:#cfd9df;opacity:.85;transition:width .25s ease-out,opacity .4s ease';
    (document.body || document.documentElement).appendChild(barra);
  }
  let c = 0;
  let t = 0;
  for (const f of fonts.values()) {
    c += f.fet ? f.total || f.carregat : f.carregat;
    t += f.total || f.carregat;
  }
  barra.style.width = `${t > 0 ? Math.min(100, (c / t) * 100) : 0}%`;
}

function acabaTot() {
  if (!barra) return;
  barra.style.width = '100%';
  clearTimeout(tanca);
  tanca = setTimeout(() => {
    if (pendents > 0 || !barra) return;
    barra.style.opacity = '0';
    const b = barra;
    barra = null;
    setTimeout(() => b.remove(), 500);
  }, 250);
}

const original = GLTFLoader.prototype.load;
GLTFLoader.prototype.load = function load(url, onLoad, onProgress, onError) {
  const f = { carregat: 0, total: 0, fet: false };
  fonts.set(url, f);
  pendents++;
  pinta();
  const fi = () => {
    if (f.fet) return;
    f.fet = true;
    pendents--;
    pinta();
    if (pendents <= 0) acabaTot();
  };
  return original.call(
    this,
    url,
    (g) => {
      try {
        onLoad?.(g);
      } finally {
        fi();
      }
    },
    (ev) => {
      if (ev && ev.lengthComputable) {
        f.carregat = ev.loaded;
        f.total = ev.total;
        pinta();
      } else if (ev) {
        f.carregat = ev.loaded || 0;
      }
      onProgress?.(ev);
    },
    (e) => {
      try {
        onError?.(e);
      } finally {
        fi();
      }
    },
  );
};
