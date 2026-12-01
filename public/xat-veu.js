/* ==========================================================================
   CODI VERMELL — XAT AMB VEU
   --------------------------------------------------------------------------
   · VEU → TEXT: mantens V (push-to-talk), el navegador transcriu
     (Web Speech API, ca-ES / es-ES) i en deixar anar la tecla el text surt
     al xat amb el teu càrrec com a autor. Si el navegador no ho admet, un avís
     breu i s'obre el xat de text.
   · TEXT → VEU: el que diuen els companys al xat i l'inici de cada nit es
     llegeixen amb speechSynthesis en català, amb to i ritme diferents per càrrec.
   · SUBTÍTOLS: cada frase dita (o llegida) surt un moment a baix i s'esvaeix.

   NETEJA: no hi ha res fix a la pantalla. L'única marca és una petita
   pastilla «escoltant…» MENTRE es manté la tecla de veu.

   Les parts sense DOM (perfils de veu, tria de veu, màquina del micròfon)
   s'exporten i es proven des de Node.
   ========================================================================== */

/** To i ritme per càrrec (i narrador). Diferents a l'orella, no exagerats. */
export const PERFILS_VEU = {
  direccio: { to: 0.78, ritme: 0.95 },
  infermeria: { to: 1.3, ritme: 1.03 },
  logistica: { to: 0.62, ritme: 0.9 },
  comunicacio: { to: 1.08, ritme: 1.12 },
  narrador: { to: 0.9, ritme: 0.88 },
};
const ORDRE = ['direccio', 'infermeria', 'logistica', 'comunicacio', 'narrador'];
export const COLOR_ROL = { direccio: '#ff4d5e', infermeria: '#ff8a3d', logistica: '#ffd23f', comunicacio: '#3ddc97', narrador: '#9db0ab' };

/** Tria una veu: catalana si n'hi ha, si no castellana; amb diverses, una per càrrec. */
export function triaVeu(veus, rol) {
  const llista = Array.from(veus || []);
  const per = (p) => llista.filter((v) => String(v.lang || '').toLowerCase().replace('_', '-').startsWith(p));
  const triades = per('ca').length ? per('ca') : per('es');
  if (!triades.length) return null;
  const i = Math.max(0, ORDRE.indexOf(rol));
  return triades[i % triades.length];
}

/** El text d'una transcripció, net i dins el límit del servidor (200). */
export function normalitzaTranscripcio(t) {
  let n = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  if (!n) return '';
  n = n[0].toUpperCase() + n.slice(1);
  return n.slice(0, 200);
}

/** Quant de temps es veu un subtítol (ms): més text, més temps; text lent = més temps. */
export function duradaSubtitol(text, velocitat = 1) {
  const v = Math.max(0.5, Math.min(2, velocitat || 1));
  return Math.max(2500, Math.min(12000, (2000 + String(text).length * 55) / v));
}

/**
 * Màquina del micròfon, sense DOM. `env.SpeechRecognition` és el constructor
 * (o res). Estats: inactiu | escoltant | no-suportat | error.
 */
export class Mic {
  constructor({ env, idioma = () => 'ca-ES', alText = () => {}, alEstat = () => {}, alParcial = () => {} }) {
    this.Ctor = env?.SpeechRecognition || env?.webkitSpeechRecognition || null;
    this.idioma = idioma;
    this.alText = alText;
    this.alEstat = alEstat;
    this.alParcial = alParcial;
    this.estat = this.Ctor ? 'inactiu' : 'no-suportat';
    this.rec = null;
    this.finals = '';
  }

  get suportat() { return !!this.Ctor; }

  posa(estat, detall) {
    this.estat = estat;
    this.alEstat(estat, detall);
  }

  /** Comença a escoltar (tecla avall). */
  prem() {
    if (!this.Ctor) return this.posa('no-suportat');
    if (this.rec) return;
    this.finals = '';
    let r;
    try {
      r = new this.Ctor();
    } catch {
      return this.posa('error', 'no s’ha pogut obrir el micròfon');
    }
    this.rec = r;
    r.lang = this.idioma();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      let parcial = '';
      for (let i = e.resultIndex || 0; i < e.results.length; i++) {
        const res = e.results[i];
        const t = res[0]?.transcript || '';
        if (res.isFinal) this.finals += `${t} `;
        else parcial += t;
      }
      this.alParcial(`${this.finals}${parcial}`.trim());
    };
    r.onerror = (e) => {
      const c = e?.error;
      if (c === 'no-speech' || c === 'aborted') return;
      this.rec = null;
      this.posa('error', c === 'not-allowed' || c === 'service-not-allowed' ? 'permís de micròfon denegat' : c === 'audio-capture' ? 'no es troba cap micròfon' : 'el reconeixement de veu ha fallat');
    };
    r.onend = () => {
      const text = normalitzaTranscripcio(this.finals);
      const tenia = this.rec === r;
      this.rec = null;
      this.finals = '';
      if (this.estat === 'error') return;
      this.posa('inactiu');
      if (tenia && text) this.alText(text);
    };
    try {
      r.start();
      this.posa('escoltant');
    } catch {
      this.rec = null;
      this.posa('error', 'no s’ha pogut obrir el micròfon');
    }
  }

  /** Deixa d'escoltar (tecla amunt): el text definitiu arriba a `alText`. */
  solta() {
    if (!this.rec) return;
    try { this.rec.stop(); } catch { /* ja parat */ }
  }
}

/* ---------------------------------------------------------------- navegador */

if (typeof window !== 'undefined' && typeof document !== 'undefined') arrenca();

function arrenca() {
  const URL_BASE = new URL('.', import.meta.url).href;
  if (!document.querySelector('link[data-cv-xatveu]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = `${URL_BASE}xat-veu.css`;
    l.dataset.cvXatveu = '1';
    document.head.appendChild(l);
  }
  const A = () => window.Ajustos;
  const get = (k, d) => { try { const v = A()?.get(k); return v === undefined ? d : v; } catch { return d; } };
  const joc = () => window.__NIT || window.__MENU?.joc || null;

  /* -- subtítols: només quan hi ha alguna cosa a dir ----------------------- */
  let capaSub = null;
  const subtitol = (nom, text, rol) => {
    if (!get('subtitols', true) || !text) return;
    if (!capaSub) {
      capaSub = document.createElement('div');
      capaSub.className = 'xv-sub';
      capaSub.setAttribute('aria-live', 'polite');
      document.body.appendChild(capaSub);
    }
    const p = document.createElement('p');
    p.style.setProperty('--c', COLOR_ROL[rol] || COLOR_ROL.narrador);
    const b = document.createElement('b');
    b.textContent = nom;
    p.append(b, ` ${text}`);
    capaSub.appendChild(p);
    while (capaSub.children.length > 3) capaSub.firstChild.remove();
    const ms = duradaSubtitol(text, get('velocitatText', 1));
    setTimeout(() => p.classList.add('se-va'), ms);
    setTimeout(() => p.remove(), ms + 600);
  };

  /* -- text → veu --------------------------------------------------------- */
  let enCua = 0;
  const parla = (text, rol = 'narrador') => {
    const synth = window.speechSynthesis;
    const Utt = window.SpeechSynthesisUtterance;
    if (!synth || !Utt || !text) return false;
    if (get('silenci', false) || !get('llegirXat', true)) return false;
    const vol = get('volumVeu', 1) * get('volumMaestre', 0.7);
    if (vol <= 0) return false;
    if (enCua > 4) { try { synth.cancel(); } catch { /* ignorat */ } enCua = 0; }
    const u = new Utt(String(text));
    const perfil = PERFILS_VEU[rol] || PERFILS_VEU.narrador;
    const v = triaVeu(synth.getVoices?.(), rol);
    u.lang = v?.lang || 'ca-ES';
    if (v) u.voice = v;
    u.pitch = perfil.to;
    u.rate = perfil.ritme;
    u.volume = Math.min(1, vol);
    const fi = () => { enCua = Math.max(0, enCua - 1); };
    u.onend = fi;
    u.onerror = fi;
    enCua++;
    try { synth.speak(u); } catch { fi(); return false; }
    return true;
  };

  const narra = (text) => { subtitol('', text, 'narrador'); return parla(text, 'narrador'); };

  /* -- veu → text -------------------------------------------------------- */
  let avis = null;
  const marca = (text, mena) => {
    if (!avis) {
      avis = document.createElement('div');
      avis.className = 'xv-mic';
      avis.hidden = true;
      document.body.appendChild(avis);
    }
    if (!text) { avis.hidden = true; return; }
    avis.hidden = false;
    avis.dataset.estat = mena;
    avis.textContent = text;
  };
  let tAvis = null;
  const avisBreu = (text) => { marca(text, 'avis'); clearTimeout(tAvis); tAvis = setTimeout(() => marca(''), 3500); };

  const envia = (text) => {
    const j = joc();
    subtitol('Tu', text, j?.rol);
    if (typeof j?.diu === 'function') j.diu(text);
    else {
      const camp = document.querySelector('.nit-xat input');
      const form = document.querySelector('.nit-xat form');
      if (camp && form) { camp.value = text; form.requestSubmit?.(); }
    }
  };

  const mic = new Mic({
    env: window,
    idioma: () => get('idiomaMic', 'ca-ES'),
    alText: (t) => { marca(''); envia(t); },
    alParcial: (t) => { if (mic.estat === 'escoltant') marca(t || 'escoltant…', 'escoltant'); },
    alEstat: (e, d) => {
      if (e === 'escoltant') marca('escoltant…', 'escoltant');
      else if (e === 'error') avisBreu(d || 'micròfon no disponible');
      else if (e === 'inactiu') marca('');
    },
  });

  const enJoc = () => !!joc() && !document.querySelector('.cv-aj:not([hidden])');
  const escrivint = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');

  let premuda = false;
  addEventListener('keydown', (e) => {
    const codi = A()?.tecla?.('veu') || 'KeyV';
    if (e.code !== codi || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!enJoc() || escrivint(e)) return;
    const j = joc();
    if (j?.ocupat || j?.fase !== 'nit' && j?.fase !== undefined) return; // un minijoc fa servir la V
    if (e.shiftKey) { // Maj+V: calla / torna a llegir el xat
      A()?.set?.('llegirXat', !get('llegirXat', true));
      if (!get('llegirXat', true)) { try { window.speechSynthesis?.cancel(); } catch { /* ignorat */ } }
      return;
    }
    if (!get('micActiu', true)) return;
    e.preventDefault();
    if (!mic.suportat) {
      avisBreu('Sense reconeixement de veu en aquest navegador. Escriu amb T.');
      try { j?.obreXat?.(); } catch { /* ignorat */ }
      return;
    }
    premuda = true;
    mic.prem();
  }, true);
  addEventListener('keyup', (e) => {
    if (e.code !== (A()?.tecla?.('veu') || 'KeyV') || !premuda) return;
    premuda = false;
    mic.solta();
  }, true);
  addEventListener('blur', () => { if (premuda) { premuda = false; mic.solta(); } });

  /* -- escolta la partida: xat dels companys i inici de nit --------------- */
  const vistos = new Map();
  let jocVist = null;
  let faseVista = null;
  let nitVista = null;
  const clau = (m) => `${m.rol}|${m.quan ?? ''}|${m.text}`;
  setInterval(() => {
    const j = joc();
    const v = j?.vista;
    if (!v) return;
    if (jocVist !== j) { jocVist = j; vistos.clear(); faseVista = null; nitVista = null; }
    const xat = Array.isArray(v.xat) ? v.xat : [];
    const nous = new Map();
    for (const m of xat) nous.set(clau(m), (nous.get(clau(m)) || 0) + 1);
    if (!vistos.size && !jocVist.__xvInicial) {
      // La primera vista: l'historial no es llegeix.
      jocVist.__xvInicial = true;
      for (const [k, n] of nous) vistos.set(k, n);
    } else {
      for (const m of xat) {
        const k = clau(m);
        const dits = vistos.get(k) || 0;
        const total = nous.get(k);
        // Si n'hi ha més que els ja vistos, aquest és nou (es compta per ordre).
        if (dits < total) {
          vistos.set(k, dits + 1);
          if (m.rol !== j.rol) { subtitol(m.nom || m.rol, m.text, m.rol); parla(m.text, m.rol); }
        }
      }
    }
    const fase = v.fase || v.estat;
    if (fase === 'nit' && (faseVista !== 'nit' || nitVista !== v.nit) && get('narracioNit', true) && v.incident?.titol) {
      narra(`Nit ${v.nit}. ${v.incident.titol}. ${v.incident.text || ''}`.trim());
    }
    faseVista = fase;
    nitVista = v.nit;
  }, 400);

  window.XatVeu = { preparat: () => !!jocVist?.__xvInicial, mic, parla, narra, subtitol, avis: avisBreu, estat: () => mic.estat };
}
