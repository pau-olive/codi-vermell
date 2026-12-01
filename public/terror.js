/* ==========================================================================
   CODI VERMELL — L'HOSPITAL DE TERROR: foscor, llums que fallen i la llanterna
   --------------------------------------------------------------------------
   Una nit d'hospital, i de les bones: gairebé tot és a les fosques.

     · l'ambient baixa fins a un quart; les llums dels passadissos es tornen
       d'un blau fred i algunes, de tant en tant, d'un vermell d'emergència;
     · els fluorescents parpellegen i, per zones, s'apaguen uns segons i tornen;
     · la boira es tanca, gairebé negra;
     · el jugador porta una LLANTERNA (un con de llum al davant) que és el que
       li deixa veure; es fa lleugerament inestable de tant en tant;
     · les sales contaminades (infecció) són més fosques i verdoses;
     · `sit.llumsApagats` (una situació de nit) ho apaga gairebé tot.

   No afegeix cap llum real (la piscina del motor en té sis): modula la
   intensitat i el color dels sis punts de llum que el motor ja reparteix, i
   només hi suma la llanterna (un SpotLight). `Qualitat` ho respecta: amb les
   llums al mínim no hi ha llanterna.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { zonaDe } from './mon.js';
import { Qualitat } from './qualitat.js';

const BLAU = new THREE.Color(0x6f94ff);
const ROIG = new THREE.Color(0xff2a18);
const VERD = new THREE.Color(0x58ff7a);

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Un nombre de 0 a 1 que només depèn del text (estable entre fotogrames). */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export class Terror {
  constructor(joc) {
    this.joc = joc;
    this.actiu = true;
    this.fosc = 1; // 0..1: quant de terror (la cinemàtica el baixa una mica)
    this.llumK = 1; // sit.llumsApagats
    this.ambients = [];
    this.tubs = [];
  }

  munta() {
    const m = this.joc.motor;
    this.motor = m;
    // L'ambient que el motor ja porta (ambiental, hemisfèrica, lluna): es baixa i es refreda.
    for (const o of m.escena.children) {
      if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) {
        this.ambients.push({ o, base: o.intensity, color: o.color.clone() });
      }
    }
    // Els tubs fluorescents són d'un sol material compartit: s'abaixa el que encén.
    const vistos = new Set();
    m.escena.traverse((o) => {
      if (!o.isMesh || !o.material || vistos.has(o.material)) return;
      const mat = o.material;
      if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.5 && mat.emissiveIntensity >= 0.3
        && o.getWorldPosition(new THREE.Vector3()).y > 3.2) {
        vistos.add(mat);
        this.tubs.push({ mat, base: mat.emissiveIntensity });
      }
    });
    // La boira es tanca i es fa quasi negra.
    if (m.escena.fog) {
      m.escena.fog.color.set(0x02040a);
      m.escena.fog.near = 3;
      m.escena.fog.far = 38;
    }
    if (m.escena.background?.isColor) m.escena.background.set(0x02040a);
    // La piscina de llums del motor passa pel nostre filtre.
    const orig = m.assignaPiscina.bind(m);
    m.assignaPiscina = () => {
      orig();
      this.modulaPiscina();
    };
    // La llanterna: un con de llum que va amb la càmera.
    const spot = new THREE.SpotLight(0xe9f1ff, 22, 34, 0.46, 0.8, 1.15);
    spot.position.set(0.14, -0.12, 0.1);
    spot.target.position.set(0.02, -0.05, -6);
    m.camera.add(spot);
    m.camera.add(spot.target);
    this.spot = spot;
    // LA FOSCOR DE LA IMATGE. L'hospital porta la llum cuita a les textures: baixar
    // les llums reals gairebé no el fosqueja. Per això hi ha, sota el HUD, una capa
    // que el fa fosc de debò —clara al centre (el con de la llanterna) i negra a
    // les vores— amb un to blau fred, un llindar vermell d'emergència i un de verd
    // a les sales contaminades. Tot són dos o tres degradats CSS: no costa fps.
    const capa = document.createElement('div');
    capa.className = 'nit-fosc';
    capa.innerHTML = '<i class="nf-oscur"></i><i class="nf-fred"></i><i class="nf-verd"></i><i class="nf-roig"></i>';
    this.joc.llenc.after(capa);
    this.capa = capa;
    this.t0 = performance.now() / 1000;
    return this;
  }

  /** Cada fotograma: ambient, tubs i llanterna. */
  fotograma(t, dt) {
    const joc = this.joc;
    const enNit = joc.fase === 'nit' && !joc.cine?.viva;
    const fosc = this.fosc;
    this.llumK += ((this.llumObj ?? 1) - this.llumK) * Math.min(1, dt * 2.5);
    // L'ambient: un quart del que el motor posaria, més fred.
    const k = 0.2 + 0.8 * (1 - fosc);
    for (const a of this.ambients) {
      a.o.intensity = a.base * k * this.llumK;
      a.o.color.copy(a.color).lerp(BLAU, 0.35 * fosc);
    }
    for (const tb of this.tubs) tb.mat.emissiveIntensity = tb.base * (0.28 + 0.72 * (1 - fosc)) * (0.35 + 0.65 * this.llumK);
    // La llanterna: només a la nit, viu, i si la qualitat ho permet.
    const llumsMin = (Qualitat.get('llums') ?? 6) <= 3;
    const viu = enNit && !joc.mort && !llumsMin;
    let inten = viu ? 22 : 0;
    // De tant en tant s'espanta (un petit parpelleig).
    const c = Math.sin(t * 9.7) * Math.sin(t * 2.3 + 1.1) * Math.sin(t * 0.7);
    if (c > 0.82) inten *= 0.45;
    this.spot.intensity += (inten - this.spot.intensity) * Math.min(1, dt * 12);
    this.pintaCapa(t, enNit);
  }

  /** Les sales tancades (per `sales-obertes.js`): sense llum. */
  posaTancades(obertes, tots) {
    this.tancades = new Set((tots || []).filter((id) => !obertes?.has?.(id)));
  }

  /** Actualitza la capa fosca: centre i vores, segons les falles de la zona on ets i la llanterna. */
  pintaCapa(t, enNit) {
    if (!this.capa) return;
    const m = this.motor;
    const p = m.camera.position;
    const z = zonaDe(p.x, p.z);
    const id = z?.id || `p${Math.floor(p.x / 16)}_${Math.floor(p.z / 16)}`;
    const { f, h } = this.estatZona(id, !z, t);
    const apagat = clamp(1 - f / (z ? 0.2 : 0.1), 0, 1); // 0 = llum normal, 1 = apagada
    const emergencia = !z && h > 0.7;
    const g = z ? clamp((this.joc.inf3d?.cur?.get?.(z.id)) || 0, 0, 2) : 0;
    const lleu = 1 - this.fosc; // la cinemàtica (fosc < 1) es veu més
    const llanterna = enNit && !this.joc.mort && this.spot.intensity > 4;
    let centre = (llanterna ? 0.42 : 0.62) - lleu * 0.3 + apagat * 0.4 + g * 0.06;
    let vora = 0.93 - lleu * 0.25 + apagat * 0.05;
    centre = clamp(centre * (2 - this.llumK), 0.2, 0.97);
    vora = clamp(vora * (2 - this.llumK), 0.5, 0.99);
    const st = this.capa.style;
    st.setProperty('--c', centre.toFixed(3));
    st.setProperty('--e', vora.toFixed(3));
    st.setProperty('--r', emergencia ? (0.7 + 0.3 * Math.sin(t * 2.4)).toFixed(2) : '0');
    st.setProperty('--v', clamp(g / 1.6, 0, 1).toFixed(2));
    st.opacity = enNit || this.joc.cine?.viva ? '1' : '0';
  }

  /** Quanta llum té una zona ara mateix (0..1.5) segons les seves falles, i el seu «número» estable. */
  estatZona(id, corredor, t) {
    const h = hash(id);
    // Foscor base: les sales una mica més vistes que els passadissos.
    let f = corredor ? 0.1 : 0.2;
    // Falles per zona: cada «finestra» de 20-45 s hi ha un 40 % de possibilitats que s'apagui uns segons.
    const lloc = 18 + h * 26;
    const finestra = Math.floor(t / lloc);
    const r = hash(`${id}#${finestra}`);
    if (r < 0.4) {
      const dins = (t % lloc) / lloc;
      const ini = 0.15 + r * 0.9;
      const dura = 0.08 + r * 0.2;
      if (dins > ini && dins < ini + dura) {
        const batec = Math.sin(t * 31 + h * 9) * Math.sin(t * 7.3);
        f *= dins < ini + 0.02 || dins > ini + dura - 0.02 ? (batec > 0 ? 0.6 : 0.03) : 0.02;
      }
    }
    // Parpelleig de tub vell.
    const cicle = Math.sin(t * 17 + h * 40) * Math.sin(t * 3.1 + h * 11) * Math.sin(t * 0.9 + h * 5);
    if (cicle > 0.7) f *= 0.35;
    return { f, h };
  }

  /** Les sis llums reals del motor: foscor, blau/vermell i falles per zones. */
  modulaPiscina() {
    const t = performance.now() / 1000;
    const inf = this.joc.inf3d?.cur;
    for (const pl of this.motor.piscina) {
      if (!pl.intensity) continue;
      const z = zonaDe(pl.position.x, pl.position.z);
      const corredor = !z;
      if (z && this.tancades?.has(z.id)) { pl.intensity = 0; continue; }
      const id = z?.id || `p${Math.floor(pl.position.x / 16)}_${Math.floor(pl.position.z / 16)}`;
      const { f: f0, h } = this.estatZona(id, corredor, t);
      let f = f0;
      // Color: blau fred; alguns punts de passadís, vermell d'emergència.
      const emergencia = corredor && h > 0.7;
      if (emergencia) { pl.color.lerp(ROIG, 0.92); f *= 1.5; } else pl.color.lerp(BLAU, corredor ? 0.78 : 0.4);
      // Sales contaminades: més fosques i verdoses.
      const g = z ? clamp(inf?.get?.(z.id) || 0, 0, 3) : 0;
      if (g > 0.02) { f *= 1 - 0.4 * clamp(g, 0, 1.4); pl.color.lerp(VERD, clamp(g / 1.6, 0, 1) * 0.6); }
      pl.intensity *= this.llumK * (f * this.fosc + (1 - this.fosc));
    }
  }

  destrueix() {
    this.capa?.remove?.();
    this.motor?.camera?.remove?.(this.spot);
    this.motor?.camera?.remove?.(this.spot?.target);
  }
}
