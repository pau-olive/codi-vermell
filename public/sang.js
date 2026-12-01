/* ==========================================================================
   CODI VERMELL — LA SANG A LA PANTALLA (no hi ha barra de vida)
   --------------------------------------------------------------------------
   Regla de Pau: el jugador no veu cap barra, número ni indicador de vida.
   Només es veu què li passa:

     · un cop (`jo.danyRebut` {seq, intensitat, angle}): esquitxos i taques
       vermelles a les vores i, si és fort, al centre; s'acumulen si els cops
       van seguits, rellisquen cap avall i s'esvaeixen a poc a poc;
     · estar molt ferit (vida interna baixa): la pantalla queda tacada de
       vermell a les vores, sense cap xifra;
     · morir: la sang tapa la pantalla abans que arrenqui la càmera d'espectador.

   El destell vermell i el tremolor de càmera els porta `joc-nit.js`; el so
   (cop, queixa, batec i respiració) és de `sfx.js`.

   És un sol `<canvas>` 2D de baixa resolució (256x160, escalat per CSS) que es
   repinta a ~20 Hz només quan hi ha alguna cosa a dibuixar; la quantitat
   d'esquitxos la multiplica `Qualitat.get('particules')`.
   ========================================================================== */

const MAX_TAQUES = 70;
const W = 256;
const H = 160;
const HZ = 1 / 20;

let factorQualitat = () => 1;
import('./qualitat.js')
  .then((m) => {
    if (m?.Qualitat?.get) factorQualitat = () => Math.max(0, Math.min(1, Number(m.Qualitat.get('particules') ?? 1)));
  })
  .catch(() => { /* sense panell de qualitat: tot */ });

const alea = (a, b) => a + Math.random() * (b - a);

export class Sang {
  /** @param {HTMLCanvasElement} llenc */
  constructor(llenc) {
    this.llenc = llenc;
    llenc.width = W;
    llenc.height = H;
    this.c = llenc.getContext('2d');
    this.taques = [];
    this.base = 0; // 0..1: com de ferit estàs (tacat permanent a les vores)
    this.tapa = 0; // 0..1: la sang de la mort
    this.tapaObj = 0;
    this.acum = 0;
    this.brut = false;
  }

  /**
   * Un cop. `angle` és l'angle del món cap on és qui t'ha pegat i `gir` cap on mires:
   * l'esquitxada surt per aquell costat de la pantalla (si no se sap, a l'atzar).
   */
  cop({ intensitat = 0.5, angle = null, gir = 0 } = {}) {
    const q = factorQualitat();
    if (q <= 0) return;
    const i = Math.max(0.1, Math.min(1, intensitat));
    const n = Math.max(2, Math.round((3 + i * 9) * q));
    // On: a la vora per on ve el cop (relatiu al que mires), amb dispersió.
    let dx;
    let dy;
    if (angle == null) {
      const a = Math.random() * Math.PI * 2;
      dx = Math.sin(a);
      dy = -Math.cos(a);
    } else {
      const davant = Math.atan2(-Math.sin(gir), -Math.cos(gir));
      const rel = angle - davant;
      dx = -Math.sin(rel);
      dy = -Math.cos(rel);
    }
    for (let k = 0; k < n; k++) {
      const vora = Math.random() < 0.75 - i * 0.25; // els cops forts també arriben al mig
      const px = vora ? W * (0.5 + dx * alea(0.28, 0.5)) + alea(-30, 30) : W * alea(0.25, 0.75);
      const py = vora ? H * (0.5 + dy * alea(0.28, 0.5)) + alea(-20, 20) : H * alea(0.25, 0.75);
      this.afegeix({
        x: px, y: py, r: alea(5, 12 + i * 22), a: alea(0.55, 0.9),
        vy: Math.random() < 0.6 ? alea(1.5, 6) * (0.4 + i) : 0, // les que regalimen
        vida: alea(0.9, 1.6), // s'esvaeix en 1-2 s (22/10)
        gotes: Array.from({ length: 2 + Math.floor(Math.random() * 4) }, () => ({ dx: alea(-1, 1) * 22, dy: alea(-1, 1) * 16, r: alea(1, 4) })),
      });
    }
    this.brut = true;
  }

  afegeix(t) {
    t.edat = 0;
    this.taques.push(t);
    if (this.taques.length > MAX_TAQUES) this.taques.shift();
  }

  /** Com de ferit estàs (0..1): només tacat de les vores, sense cap xifra. */
  ferit(nivell) {
    nivell = 0; // 22/10: la sang NO es queda a la pantalla; només el cop, que s'esvaeix en 1-2 s
    const n = Math.max(0, Math.min(1, nivell));
    if (Math.abs(n - this.base) > 0.02) {
      if (n > this.base + 0.1 && factorQualitat() > 0) {
        // De cop més ferit: unes quantes taques que es queden mentre ho estiguis.
        for (let k = 0; k < 4; k++) this.afegeix({ x: alea(0, W), y: alea(0, H), r: alea(10, 26), a: 0.6, vy: 0, vida: 1e9, perm: true, gotes: [] });
      }
      this.base = n;
      this.brut = true;
    }
  }

  /** La mort: la sang tapa tota la pantalla en poc més d'un segon. */
  mor() {
    this.tapaObj = 1;
    const q = Math.max(0.4, factorQualitat());
    for (let k = 0; k < Math.round(26 * q); k++) {
      this.afegeix({ x: alea(0, W), y: alea(0, H), r: alea(20, 55), a: 0.85, vy: alea(0, 3), vida: 1e9, perm: true, gotes: [], retard: Math.random() * 0.9 });
    }
    this.brut = true;
  }

  /** Reaparició o nova nit: es neteja. */
  buida() {
    this.taques = [];
    this.base = 0;
    this.tapa = 0;
    this.tapaObj = 0;
    this.pinta();
    this.brut = false;
  }

  /** Cada fotograma: avança i, a ~20 Hz, repinta si cal. */
  anima(dt) {
    this.acum += dt;
    if (this.acum < HZ) return;
    const pas = this.acum;
    this.acum = 0;
    if (!this.brut && !this.taques.length && this.tapa === 0) return;
    this.tapa += (this.tapaObj - this.tapa) * Math.min(1, pas * 1.8);
    for (let k = this.taques.length - 1; k >= 0; k--) {
      const t = this.taques[k];
      t.edat += pas;
      if (t.retard > 0) { t.retard -= pas; continue; }
      if (t.perm) {
        // Les de «molt ferit» s'esvaeixen quan et recuperes; les de la mort es queden.
        if (!this.tapaObj && this.base < 0.05) t.a -= pas * 0.4;
      } else {
        t.a -= pas / t.vida;
        if (t.vy) t.y += t.vy * pas * 4;
      
      }
      if (t.a <= 0) this.taques.splice(k, 1);
    }
    this.pinta();
    this.brut = this.taques.length > 0 || this.tapa > 0.01 || this.base > 0;
  }

  pinta() {
    const c = this.c;
    c.clearRect(0, 0, W, H);
    // Les vores tacades per estar ferit.
    if (this.base > 0.02) {
      const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
      g.addColorStop(0, 'rgba(90,0,6,0)');
      g.addColorStop(1, `rgba(90,0,6,${0.6 * this.base})`);
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    for (const t of this.taques) {
      if (t.retard > 0) continue;
      const a = Math.max(0, Math.min(1, t.a));
      const g = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, t.r);
      g.addColorStop(0, `rgba(95,4,8,${a})`);
      g.addColorStop(0.7, `rgba(140,8,14,${a * 0.85})`);
      g.addColorStop(1, 'rgba(140,8,14,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      c.fill();
      for (const d of t.gotes) {
        c.fillStyle = `rgba(120,6,10,${a * 0.8})`;
        c.beginPath();
        c.arc(t.x + d.dx, t.y + d.dy, d.r, 0, Math.PI * 2);
        c.fill();
      }
      if (t.vy) {
        // El regalim: una línia que baixa des d'on era la taca.
        c.strokeStyle = `rgba(110,5,9,${a * 0.7})`;
        c.lineWidth = Math.max(1, t.r * 0.18);
        c.beginPath();
        c.moveTo(t.x, t.y - t.edat * t.vy * 4);
        c.lineTo(t.x, t.y);
        c.stroke();
      }
    }
    if (this.tapa > 0.01) {
      c.fillStyle = `rgba(70,0,4,${0.55 * this.tapa})`;
      c.fillRect(0, 0, W, H);
    }
  }
}
