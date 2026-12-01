/* =============================================================================
   CODI VERMELL — la locució de les cinemàtiques de nit
   -----------------------------------------------------------------------------
   Llegeix en veu alta, com una narració, el MATEIX text que surt a pantalla:
   primer l'incident de la nit (títol + text) i després l'objectiu privat del
   teu càrrec. Per a cada tros tria la millor font disponible:

     1. l'mp3 gravat (`veu/cine-nitN-text.mp3`, `veu/cine-obj-<id>.mp3`) si el
        text és el de sèrie (incidents.js, objectius.js);
     2. si el director d'IA ha escrit un altre text, l'mp3 que fa el servidor
        amb edge-tts (`POST /api/veu`, amb memòria: el mateix text, un sol cop);
     3. si tampoc, el `speechSynthesis` del navegador (ca-ES, si no es-ES).

   Obeeix els ajustos de veu (canal «Veu» del so, silenci, volum de veu ×
   general, o el mateix volum pel pla B de `speechSynthesis`), abaixa la banda
   sonora mentre parla i es pot tallar en qualsevol moment amb `atura()` (ESPAI).
   ============================================================================= */
import { INCIDENTS } from './incidents.js';
import { triaVeu, PERFILS_VEU } from './xat-veu.js';

/** Caràcters per segon d'una locució en català (edge-tts -4 %): per estimar la durada abans de saber-la. */
const CARS_PER_SEGON = 12.5;
const IDS_OBJECTIU = ['baixes_zero', 'reserva', 'sobrants', 'vies_obertes'];

/** El que es diu de l'incident: el mateix que es llegeix a pantalla. */
export const textIncident = (inc) => [inc?.titol, inc?.text].filter(Boolean).join('. ');
/** El que es diu de l'objectiu privat. */
export const textObjectiu = (o) => (o?.titol ? `El teu objectiu: ${o.titol}. ${o.text || ''}`.trim() : '');

/** Els trossos a locutar, amb la font gravada quan el text és el de sèrie. */
export function trossos({ nit = 1, incident = null, objectiu = null } = {}) {
  const llista = [];
  const base = INCIDENTS[nit - 1];
  const tI = textIncident(incident);
  if (tI) {
    const gravat = base && textIncident(base) === tI;
    llista.push({ id: 'incident', text: tI, url: gravat ? `veu/cine-nit${nit}-text.mp3` : null });
  }
  const tO = textObjectiu(objectiu);
  if (tO) {
    llista.push({ id: 'objectiu', text: tO, url: IDS_OBJECTIU.includes(objectiu.id) ? `veu/cine-obj-${objectiu.id}.mp3` : null });
  }
  return llista;
}

/** Segons que durarà tot plegat (estimació, per repartir-hi els plans de càmera). */
export const duradaEstimada = (llista) => llista.reduce((s, t) => s + t.text.length / CARS_PER_SEGON + 0.5, 0);

export class NarracioCine {
  /**
   * @param {object} o `so` (so.js), `banda` (BandaSonora), `trossos`, `alTros(id)` (quan comença cada tros),
   *   `alAcabar()` (quan ha dit tot o s'ha tallat).
   */
  constructor({ so = null, banda = null, trossos: llista = [], alTros = null, alAcabar = null } = {}) {
    this.so = so;
    this.banda = banda;
    this.llista = llista;
    this.alTros = alTros;
    this.alAcabar = alAcabar;
    this.viu = false;
    this.fet = false;
    this.audio = null;
    this.font = []; // diagnòstic: 'mp3' | 'servidor' | 'navegador' per tros
    this.tallaEspera = null;
  }

  /** Els ajustos de veu diuen que no s'ha de sentir res? */
  muda() {
    const A = typeof window !== 'undefined' ? window.Ajustos : null;
    const get = (k, d) => { try { const v = A?.get(k); return v === undefined ? d : v; } catch { return d; } };
    if (get('silenci', false) || this.so?.mut) return true;
    return this.volum() <= 0;
  }

  /** Volum 0..1 de la veu: canal «Veu» × general (els mateixos controls del so). */
  volum() {
    const A = typeof window !== 'undefined' ? window.Ajustos : null;
    const get = (k, d) => { try { const v = A?.get(k); return v === undefined ? d : v; } catch { return d; } };
    const v = this.so?.volums ? this.so.volums.veu * this.so.volums.general : get('volumVeu', 1) * get('volumMaestre', 0.7);
    return Math.max(0, Math.min(1, v));
  }

  comenca() {
    if (this.viu || !this.llista.length) { this.acaba(); return false; }
    this.viu = true;
    this.banda?.abaixa?.(true);
    this.executa();
    return true;
  }

  /** Està parlant (o a punt) ara mateix? La cinemàtica no s'acaba mentre sigui cert. */
  narrant() { return this.viu && !this.fet; }

  async executa() {
    for (const tros of this.llista) {
      if (!this.viu) return;
      this.alTros?.(tros.id);
      if (this.muda()) continue;
      await this.diu(tros);
      if (!this.viu) return;
      await new Promise((r) => { this.tallaEspera = setTimeout(r, 350); });
    }
    this.acaba();
  }

  /** Locuta un tros amb la millor font; resol quan acaba (o si no hi ha manera de sonar). */
  async diu(tros) {
    let url = tros.url;
    let font = 'mp3';
    if (!url) {
      url = await this.delServidor(tros.text);
      font = 'servidor';
    }
    if (!this.viu) return;
    if (url) {
      const ok = await this.sonaMp3(url);
      if (ok) { this.font.push(font); return; }
      if (!this.viu) return;
    }
    this.font.push('navegador');
    await this.sonaNavegador(tros.text);
  }

  /** L'mp3 sintetitzat pel servidor (blob). `null` si no hi és o triga massa. */
  async delServidor(text) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 7000);
      const r = await fetch('/api/veu', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: ctl.signal,
      });
      clearTimeout(t);
      if (r.status !== 200) return null;
      const b = await r.blob();
      return b.size > 1000 ? URL.createObjectURL(b) : null;
    } catch {
      return null;
    }
  }

  sonaMp3(url) {
    return new Promise((resolve) => {
      try {
        const a = new Audio(url);
        this.audio = a;
        this.so?.registraVeu?.(a);
        if (!this.so) a.volume = this.volum();
        let acabat = false;
        const fi = (ok) => { if (acabat) return; acabat = true; clearTimeout(guarda); resolve(ok); };
        a.addEventListener('ended', () => fi(true));
        a.addEventListener('error', () => fi(false));
        const guarda = setTimeout(() => fi(a.currentTime > 0), 60000);
        const p = a.play();
        if (p?.catch) p.catch(() => fi(false));
        this.talla = () => { try { a.pause(); } catch { /* res */ } fi(true); };
      } catch {
        resolve(false);
      }
    });
  }

  sonaNavegador(text) {
    return new Promise((resolve) => {
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
      const Utt = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null;
      if (!synth || !Utt) { resolve(); return; }
      try {
        synth.cancel();
        const u = new Utt(String(text));
        const perfil = PERFILS_VEU.narrador;
        const v = triaVeu(synth.getVoices?.(), 'narrador');
        u.lang = v?.lang || 'ca-ES';
        if (v) u.voice = v;
        u.pitch = perfil.to;
        u.rate = perfil.ritme;
        u.volume = this.volum();
        let acabat = false;
        const fi = () => { if (acabat) return; acabat = true; clearTimeout(guarda); resolve(); };
        u.onend = fi;
        u.onerror = fi;
        // Sense veus instal·lades alguns navegadors no disparen mai `onend`.
        const guarda = setTimeout(fi, Math.min(45000, 3000 + (text.length / CARS_PER_SEGON) * 1400));
        this.talla = () => { try { synth.cancel(); } catch { /* res */ } fi(); };
        synth.speak(u);
      } catch {
        resolve();
      }
    });
  }

  acaba() {
    if (this.fet) return;
    this.fet = true;
    this.viu = false;
    clearTimeout(this.tallaEspera);
    this.banda?.abaixa?.(false);
    this.alAcabar?.();
  }

  /** ESPAI / sortir: talla la veu a l'instant i torna la música. */
  atura() {
    const eraViu = this.viu;
    this.viu = false;
    try { this.talla?.(); } catch { /* res */ }
    try { this.audio?.pause(); } catch { /* res */ }
    try { window.speechSynthesis?.cancel(); } catch { /* res */ }
    clearTimeout(this.tallaEspera);
    if (eraViu || !this.fet) this.acaba();
  }
}
