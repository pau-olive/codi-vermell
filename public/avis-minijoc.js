/* =============================================================================
   CODI VERMELL — avís de minijoc d'equip
   -----------------------------------------------------------------------------
   Un toast discret (arrel .nit-avis-minijoc) + so curt quan hi ha un minijoc
   d'equip disponible o obert. Fa servir la vista que ja envia el servidor:
     · vista.jo.minijocConvit  → un company l'ha obert i et convida;
     · vista.situacions[]      → situacions d'equip actives (qui === 'equip').
   Una sola vegada per convit / situació.
   ============================================================================= */
import { so } from './so.js';

const NOM_ROL = { direccio: 'Direcció', infermeria: 'Infermeria', logistica: 'Logística', comunicacio: 'Comunicació' };

function tecla() {
  const w = typeof window !== 'undefined' ? window : null;
  const c = w?.Ajustos?.tecla?.('interactuar') || 'KeyE';
  return w?.Ajustos?.nomTecla?.(c) || String(c).replace(/^Key|^Digit/, '');
}

const CSS = `.nit-avis-minijoc {
  position: absolute; top: 14%; left: 50%; transform: translateX(-50%);
  max-width: min(560px, 90vw); padding: 8px 14px; display: flex; flex-direction: column; gap: 2px;
  background: rgba(12, 18, 24, .82); color: #eaf1f4; border-left: 3px solid #4fd0c4;
  font: 13px/1.3 system-ui, sans-serif; pointer-events: none; z-index: 40;
  transition: opacity .25s;
}
.nit-avis-minijoc b { font-size: 14px; color: #7ff0e4; }
.nit-avis-minijoc.ocult { opacity: 0; }`;

export class AvisMinijoc {
  constructor(arrel) {
    this.arrel = arrel;
    this.vistos = new Set();
    this.fase = null;
    this.n = null;
    this.temps = null;
  }

  element() {
    if (this.n && this.n.isConnected) return this.n;
    if (!document.getElementById('avis-minijoc-css')) {
      const st = document.createElement('style');
      st.id = 'avis-minijoc-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    const n = document.createElement('div');
    n.className = 'nit-avis-minijoc ocult';
    n.setAttribute('role', 'status');
    n.setAttribute('aria-live', 'polite');
    (this.arrel || document.body).appendChild(n);
    this.n = n;
    return n;
  }

  mostra(titol, detall, ms = 6000) {
    const n = this.element();
    n.innerHTML = '';
    const a = document.createElement('b');
    a.textContent = titol;
    const b = document.createElement('span');
    b.textContent = detall;
    n.append(a, b);
    n.classList.remove('ocult');
    try { so.confirma?.(); } catch { /* sense àudio no passa res */ }
    clearTimeout(this.temps);
    this.temps = setTimeout(() => n.classList.add('ocult'), ms);
  }

  actualitza(v, fase) {
    if (fase !== 'nit' || !v) { if (this.n) this.n.classList.add('ocult'); this.vistos.clear(); return; }
    const convit = v.jo?.minijocConvit;
    if (convit) {
      const clau = `c:${convit.instancia}`;
      if (!this.vistos.has(clau)) {
        this.vistos.add(clau);
        const sit = (v.situacions || []).find((q) => q.id === convit.situacio);
        const qui = NOM_ROL[convit.de] || convit.de || 'Un company';
        this.mostra(`${sit?.nom || 'Minijoc d\u2019equip'} obert`, `${qui} t\u2019hi convida${sit?.sala_nom ? ` \u00b7 ${sit.sala_nom}` : ''} \u00b7 [${tecla()}] per unir-t\u2019hi`);
      }
      return;
    }
    for (const s of v.situacions || []) {
      if (s.estat !== 'activa' || s.qui !== 'equip') continue;
      const clau = `s:${s.id}`;
      if (this.vistos.has(clau)) continue;
      this.vistos.add(clau);
      this.mostra(`Minijoc d\u2019equip: ${s.nom}`, `${s.sala_nom || ''} \u00b7 acosta-t\u2019hi i [${tecla()}] per ${s.ocupada ? 'unir-t\u2019hi' : 'obrir-lo'}`);
      break;
    }
  }
}
