/* ==========================================================================
   CODI VERMELL — textures de l'hospital
   --------------------------------------------------------------------------
   Totes les superfícies de l'edifici es dibuixen aquí amb canvas 2D i surten
   com a `CanvasTexture`. No hi ha cap fitxer d'imatge a propòsit: el joc
   s'ha de poder ensenyar sense xarxa, i així la mateixa funció torna a
   generar la paret amb el color de la sala que toqui sense duplicar recursos.

   Tres regles que aguanten tot el fitxer:

   · Cada textura es genera UNA vegada i es guarda (`recorda`). El bucle de
     dibuix del motor no n'ha de crear cap.

   · La mida es tria pels metres que cobreix i per la distància a què es
     mira, no per potències de dos boniques. Una rajola de terra la trepitges
     a un metre; una placa de fals sostre és a més de tres metres i amb un
     terç de densitat ja no es distingeix. Cap textura de 1024.

   · El soroll surt d'un generador repetible, mai de `Math.random`: la planta
     ha de ser idèntica a cada partida, perquè el mapa del HUD hi serveixi.
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';

/** Magatzem de textures ja generades, per clau. */
const memoria = new Map();
const fabriques = new Map();
function recorda(clau, fes) {
  if (!memoria.has(clau)) {
    fabriques.set(clau, fes);
    memoria.set(clau, fes());
  }
  return memoria.get(clau);
}

/** Multiplicador de resolucio de les textures dibuixades (1 = 256 px/rajola; 2 = 512; 4 = 1024). */
let ESCALA = 1;
export function escalaActual() { return ESCALA; }
/**
 * Canvia en calent la resolucio de TOTES les textures procedurals (qualitat grafica):
 * es tornen a dibuixar a la nova mida i es canvia la imatge de la textura que ja
 * esta a l'escena (el material no se n'entera). Torna true si hi ha hagut canvi.
 */
export function resolucio(k) {
  const n = Math.max(0.5, Math.min(4, Number(k) || 1));
  if (n === ESCALA) return false;
  ESCALA = n;
  for (const [clau, fes] of fabriques) {
    const vell = memoria.get(clau);
    if (!vell?.isTexture) continue;
    try {
      const nou = fes();
      vell.image = nou.image;
      vell.dispose(); // la mida canvia: la GPU l'ha de tornar a reservar
      vell.needsUpdate = true;
      nou.dispose();
    } catch { /* una textura que no es pot refer es queda com estava */ }
  }
  return true;
}

/** Soroll repetible (congruencial lineal): la mateixa planta cada partida. */
function daus(llavor) {
  let n = llavor >>> 0;
  return () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

function tela(ample, alt) {
  const c = document.createElement('canvas');
  c.width = Math.round(ample * ESCALA);
  c.height = Math.round(alt * ESCALA);
  const g = c.getContext('2d');
  if (ESCALA !== 1) g.scale(ESCALA, ESCALA); // el dibuix segueix en pixels «logics»
  return [c, g];
}

/** Un color de `mon.js` (0xrrggbb) tal com l'entén el canvas. */
function css(hex, alfa = 1) {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r},${g},${b},${alfa})`;
}

/**
 * @param {'tota'|'horitzontal'|'cap'} repeticio per quins eixos es repeteix.
 *   La paret, per exemple, només es repeteix en horitzontal: la textura
 *   descriu tota l'alçada d'un cop i repetir-la en vertical faria dos sòcols.
 */
function acaba(canvas, repeticio = 'tota') {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = repeticio === 'cap' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapT = repeticio === 'tota' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  // Les textures de color s'han de declarar en sRGB o el renderitzat les
  // torna a corregir i tot queda blanquinós i pla.
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; // el terra es mira gairebé de cantell: sense això, pasta
  return t;
}

/* ------------------------------------------------------------ coordenades */

/**
 * Escala les UV d'un pla perquè la textura es repeteixi cada `metres` en
 * comptes d'estirar-se una sola vegada. Es fa a la geometria i no a
 * `texture.repeat` perquè així totes les sales, que tenen mides diferents,
 * comparteixen UNA textura amb la rajola sempre de la mateixa mida real.
 */
export function uvPla(geo, ample, fons, metres) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * (ample / metres), uv.getY(i) * (fons / metres));
  }
  uv.needsUpdate = true;
}

/**
 * UV d'una caixa de paret: la textura es repeteix cada `metres` en
 * horitzontal i va de terra (v=0) a sostre (v=1) d'una sola tirada, que és
 * on hi ha el sòcol i la franja de la barana.
 *
 * Es calculen des de la posició i la normal de cada vèrtex, i no cara per
 * cara, perquè les parets van subdividides: amb `MeshLambertMaterial` la
 * llum es resol per vèrtex, i una paret de trenta metres amb quatre
 * cantonades només rep la llum a les cantonades. Comptant per normal, la
 * fórmula val igual amb una subdivisió o amb cinquanta.
 */
export function uvCaixa(geo, alcada, metres) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const perfil = Math.abs(nor.getX(i)) > 0.5; // cara que mira a est o oest
    const horitzontal = Math.abs(nor.getY(i)) > 0.5; // tapa de dalt o de baix
    uv.setXY(
      i,
      (perfil ? pos.getZ(i) : pos.getX(i)) / metres,
      horitzontal ? pos.getZ(i) / metres : pos.getY(i) / alcada + 0.5,
    );
  }
  uv.needsUpdate = true;
}

/* ----------------------------------------------------------------- terra */

/** Metres que cobreix una passada de la textura de terra. */
export const METRES_TERRA = 2.4;

/**
 * Vinil hospitalari: rajola de 60 cm amb junta fina, gra i ratlles de
 * desgast. Es dibuixa gairebé blanc a propòsit perquè el color de cada sala
 * el posi el material (`color` multiplica el mapa): així set sales tenyides
 * de diferent comparteixen una sola textura.
 */
export function terraVinil() {
  return recorda('terra', () => {
    const N = 256; // 107 px/m: la junta de la rajola encara es veu de prop
    const [c, g] = tela(N, N);
    const atzar = daus(1907);
    const rajola = N / 4;

    g.fillStyle = '#d2d2cd';
    g.fillRect(0, 0, N, N);

    // Cada rajola amb el seu to: el vinil no surt mai uniforme de fàbrica.
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const to = 198 + Math.floor(atzar() * 18);
        g.fillStyle = `rgb(${to},${to},${to - 3})`;
        g.fillRect(i * rajola, j * rajola, rajola, rajola);
      }
    }

    // Gra: pigment del vinil, molt fi i molt poc contrastat.
    for (let i = 0; i < 9000; i++) {
      const fosc = atzar() > 0.5;
      g.fillStyle = fosc ? 'rgba(90,92,88,0.1)' : 'rgba(255,255,255,0.13)';
      g.fillRect(atzar() * N, atzar() * N, 1 + atzar(), 1 + atzar());
    }

    // Junta entre rajoles: una ombra i un reflex, que és com es veu de debò.
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      const p = i * rajola;
      g.strokeStyle = 'rgba(120,124,120,0.5)';
      g.beginPath();
      g.moveTo(p, 0); g.lineTo(p, N); g.moveTo(0, p); g.lineTo(N, p);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(p + 1.5, 0); g.lineTo(p + 1.5, N); g.moveTo(0, p + 1.5); g.lineTo(N, p + 1.5);
      g.stroke();
      g.lineWidth = 2;
    }

    // Desgast: el passadís d'un hospital està polit pel mig i mat als costats.
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = atzar() * N;
      g.strokeStyle = atzar() > 0.45 ? 'rgba(255,255,255,0.1)' : 'rgba(110,112,108,0.07)';
      g.lineWidth = 1 + atzar() * 5;
      g.beginPath();
      g.moveTo(-10, y);
      g.bezierCurveTo(N * 0.3, y + (atzar() - 0.5) * 14, N * 0.7, y + (atzar() - 0.5) * 14, N + 10, y);
      g.stroke();
    }

    return acaba(c);
  });
}

/* ----------------------------------------------------------------- paret */

/**
 * Metres d'amplada que cobreix una passada de la textura de paret.
 *
 * Eren 2,4 i es notava: en un passadís de seixanta metres la mateixa taca
 * de pintura sortia vint-i-cinc vegades i la paret es llegia com un mur de
 * maons. A 4,8 el patró es repeteix la meitat de vegades i, com que la junta
 * de plaques es pinta cada 2,4, el ritme de l'edifici no canvia: el que
 * desapareix és la repetició del soroll, no la de l'arquitectura.
 */
export const METRES_PARET = 4.8;

/** Alçada de la barana de passadís, en metres (de terra a la vora de dalt). */
const BARANA = { baix: 0.68, dalt: 0.78 };

/**
 * Paret pintada amb sòcol i barana de passadís. La textura descriu l'alçada
 * SENCERA (v=0 a terra, v=1 al sostre), que és per això que no es repeteix
 * en vertical: la franja de la barana ha de quedar sempre a la mateixa
 * alçada real.
 *
 * La barana va BAIXA (68–78 cm) i prima a propòsit. A l'alçada de manual
 * —90 cm i 16 cm de gruix— passava una cosa que no es veu fins que mires la
 * planta de lluny: la franja i les espatlles de la gent dreta queden a la
 * mateixa distància de l'horitzó, i de trenta metres estant semblava que
 * tothom caminés amb els braços en creu. Baixant-la al terç inferior de la
 * paret, la ratlla cau tres vegades més avall que cap espatlla a qualsevol
 * distància, i ja no hi ha confusió possible.
 *
 * @param {number} colorFranja color de la sala; és l'únic que canvia d'una
 *   paret a l'altra, i per això la textura es guarda per color.
 * @param {number} alcada alçada real de la paret, per situar-hi la barana.
 */
export function paretPintada(colorFranja, alcada) {
  colorFranja = 0x8c979c; // hospital net: cap franja de color a les parets (nomes un gris neutre)
  return recorda(`paret-${colorFranja}-${alcada}`, () => {
    const A = 192; // 40 px/m: la paret amb prou feines té detall horitzontal
    const H = 256;
    const [c, g] = tela(A, H);
    const atzar = daus(colorFranja ^ 0x5bd1);
    const y = (metres) => H - (metres / alcada) * H; // alçada real → píxel

    // Degradat de pintura: a l'hospital la llum ve del sostre i la part baixa
    // de la paret sempre queda una mica més apagada.
    const pintura = g.createLinearGradient(0, 0, 0, H);
    pintura.addColorStop(0, '#bcc5c4');
    pintura.addColorStop(0.55, '#adb6b5');
    pintura.addColorStop(1, '#949d9c');
    g.fillStyle = pintura;
    g.fillRect(0, 0, A, H);

    // Ombrejat gran i difús en comptes de taques petites: el contrast de les
    // taques és el que feia semblar maons, perquè totes feien el mateix mig
    // metre. Aquestes fan metres i s'esvaeixen, de manera que a tres passes
    // ja no són cap forma, només un desnivell de to.
    for (let i = 0; i < 14; i++) {
      const cx = atzar() * A;
      const cy = atzar() * H;
      const r = 24 + atzar() * 60;
      const bafa = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      const clar = atzar() > 0.5;
      bafa.addColorStop(0, clar ? 'rgba(255,255,255,0.07)' : 'rgba(132,142,142,0.07)');
      bafa.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = bafa;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    // Passades de corró: verticals, de dalt a baix i gairebé invisibles una a
    // una. És el que fa que la pintura es llegeixi com a pintura.
    for (let i = 0; i < 52; i++) {
      g.fillStyle = atzar() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(140,150,150,0.028)';
      g.fillRect(atzar() * A, 0, 1 + atzar() * 7, H);
    }

    // Barana de passadís: perfil de color amb l'ombra just a sota, que és el
    // que la fa semblar un relleu i no una ratlla pintada. L'alfa és baix
    // perquè el to de la sala s'insinuï sense cridar des del fons del
    // passadís, que és on competeix amb el text clar del HUD.
    const dalt = y(BARANA.dalt);
    const baix = y(BARANA.baix);
    g.fillStyle = css(colorFranja, 0.58);
    g.fillRect(0, dalt, A, baix - dalt);
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.fillRect(0, dalt, A, 1);
    g.fillStyle = 'rgba(26,34,36,0.28)';
    g.fillRect(0, baix - 1, A, 3);

    // Sòcol de goma: fosc, mat i ratllat de les lliteres que hi freguen.
    const socol = y(0.16);
    g.fillStyle = '#39423f';
    g.fillRect(0, socol, A, H - socol);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, socol, A, 2);
    for (let i = 0; i < 22; i++) {
      g.fillStyle = 'rgba(210,216,214,0.1)';
      g.fillRect(atzar() * A, socol + 3 + atzar() * (H - socol - 5), 4 + atzar() * 20, 1);
    }

    // Juntes verticals entre plaques: dues per passada, de manera que la
    // placa continua fent 2,4 m encara que la textura en cobreixi 4,8.
    for (const u of [0, A / 2]) {
      g.fillStyle = 'rgba(146,155,154,0.28)';
      g.fillRect(u, 0, 1, socol);
      g.fillStyle = 'rgba(255,255,255,0.14)';
      g.fillRect(u + 1, 0, 1, socol);
    }

    return acaba(c, 'horitzontal');
  });
}

/* ---------------------------------------------------------------- sostre */

/** Metres que cobreix una passada de la textura de sostre. */
export const METRES_SOSTRE = 4.8;

/**
 * Fals sostre registrable: plaques de 60 cm sobre perfileria. A 3,6 m
 * d'alçada la vista hi arriba de cantell, de manera que 53 px/m ja és més
 * del que es distingeix.
 *
 * Abans aquesta textura portava a dins una reixeta de ventilació i un
 * difusor. Mirant el sostre des del passadís es veia l'engany de seguida:
 * la mateixa reixeta sortia cada 4,8 m, en filera, fins al fons. Una placa
 * repetida no es nota perquè totes les plaques són iguals de debò; una
 * reixeta repetida sí. Ara les reixetes són geometria escampada
 * (`reixetaSostre`) i aquí només hi queda el que de debò és regular.
 */
export function sostrePlaques() {
  return recorda('sostre', () => {
    const N = 256;
    const [c, g] = tela(N, N);
    const atzar = daus(4211);
    const placa = N / 8;

    g.fillStyle = '#9aa3a6';
    g.fillRect(0, 0, N, N);

    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const to = 142 + Math.floor(atzar() * 14);
        g.fillStyle = `rgb(${to},${to + 5},${to + 7})`;
        g.fillRect(i * placa, j * placa, placa, placa);
        // Puntejat de la fibra acústica.
        for (let k = 0; k < 26; k++) {
          g.fillStyle = 'rgba(70,78,82,0.25)';
          g.fillRect(i * placa + atzar() * placa, j * placa + atzar() * placa, 1, 1);
        }
      }
    }

    // Perfileria vista: l'alumini agafa la llum, i és el que fa que es llegeixi
    // com un sostre i no com una paret grisa posada a dalt.
    for (let i = 0; i <= 8; i++) {
      const p = i * placa;
      g.fillStyle = 'rgba(190,200,204,0.9)';
      g.fillRect(p - 1, 0, 3, N);
      g.fillRect(0, p - 1, N, 3);
      g.fillStyle = 'rgba(60,68,72,0.45)';
      g.fillRect(p + 2, 0, 1, N);
      g.fillRect(0, p + 2, N, 1);
    }

    return acaba(c);
  });
}

/**
 * Reixeta de retorn d'aire, de la mida d'una placa de fals sostre. Va a part
 * de `sostrePlaques` perquè el motor la pugui posar on vulgui i no cada 4,8 m.
 */
export function reixetaSostre() {
  return recorda('reixeta', () => {
    const N = 64;
    const [c, g] = tela(N, N);
    g.fillStyle = '#737d82';
    g.fillRect(0, 0, N, N);
    g.fillStyle = 'rgba(190,200,204,0.8)';
    g.fillRect(0, 0, N, 2);
    g.fillRect(0, 0, 2, N);
    g.fillStyle = 'rgba(28,34,38,0.8)';
    // Lames inclinades: la banda clara de sota és el cantell que agafa la llum.
    for (let k = 0; k < 9; k++) {
      g.fillRect(4, 5 + k * 6.4, N - 8, 3.6);
      g.fillStyle = 'rgba(150,162,168,0.3)';
      g.fillRect(4, 8.6 + k * 6.4, N - 8, 1);
      g.fillStyle = 'rgba(28,34,38,0.8)';
    }
    return acaba(c, 'cap');
  });
}

/* ----------------------------------------------------------------- porta */

/**
 * Mides de l'espiell. Viuen aquí perquè el forat que dibuixa la textura i el
 * vidre de debò que el motor hi encasta a sobre han de ser la mateixa cosa:
 * si es descompassen, es veu el marc pintat per fora del vidre.
 */
export const ESPIELL = { ample: 0.5, alt: 1.3, alcada: 2.0 };

/**
 * Fulla de porta de pas: laminat clar amb bastiment, espiell allargat i xapa
 * de protecció a baix. Va sense repetir-se: la textura és la porta sencera.
 */
export function fullaPorta(ample, alt) {
  return recorda(`porta-${ample}-${alt}`, () => {
    const A = 192;
    const H = 192;
    const [c, g] = tela(A, H);
    const atzar = daus(8821);

    // Faig de porta tècnica: clar però gens daurat. Amb el to anterior, més
    // taronja, la porta era l'objecte més saturat de l'hospital i se't
    // menjava el cartell de la sala que té just a sobre.
    const fusta = g.createLinearGradient(0, 0, A, H);
    fusta.addColorStop(0, '#c3b79b');
    fusta.addColorStop(0.5, '#b8ab8f');
    fusta.addColorStop(1, '#a89c81');
    g.fillStyle = fusta;
    g.fillRect(0, 0, A, H);

    // Veta vertical del laminat. Poques i fluixes: amb les d'abans, el
    // laminat semblava cartró ondulat a tres metres.
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = atzar() > 0.5 ? 'rgba(118,104,78,0.09)' : 'rgba(238,230,212,0.09)';
      g.lineWidth = 0.5 + atzar() * 1.1;
      const x = atzar() * A;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + (atzar() - 0.5) * 6, H * 0.4, x + (atzar() - 0.5) * 6, H * 0.7, x, H);
      g.stroke();
    }

    // Cantell: una porta sense vora sembla un cartró enganxat a la paret.
    g.strokeStyle = 'rgba(70,58,40,0.55)';
    g.lineWidth = 4;
    g.strokeRect(2, 2, A - 4, H - 4);

    // Espiell allargat, al mateix lloc exacte que el vidre de debò.
    const vw = (ESPIELL.ample / ample) * A;
    const vh = (ESPIELL.alt / alt) * H;
    const vx = A / 2 - vw / 2;
    const vy = H * (1 - ESPIELL.alcada / alt) - vh / 2;
    g.fillStyle = '#9aa6a4';
    g.fillRect(vx - 5, vy - 5, vw + 10, vh + 10);
    g.fillStyle = '#1b2528';
    g.fillRect(vx, vy, vw, vh);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(vx, vy, vw * 0.4, vh);

    // Maneta de palanca i escut, a 1,05 m.
    const my = H * (1 - 1.05 / alt);
    g.fillStyle = '#8f9a99';
    g.fillRect(A * 0.78, my - 9, 7, 20);
    g.fillRect(A * 0.68, my - 2.5, 18, 5);

    // Xapa antiempentes: la marca d'hospital, de tant com hi piquen els carros.
    g.fillStyle = 'rgba(176,186,186,0.85)';
    g.fillRect(6, H - 36, A - 12, 30);
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.fillRect(6, H - 36, A - 12, 2);

    return acaba(c, 'cap');
  });
}

/* --------------------------------------------------------------- cartells */

/**
 * Mida en píxels del cartell. Viu fora de la funció perquè el motor en pugui
 * treure la proporció del pla on l'enganxa: si el rectangle de món no té la
 * mateixa relació que la tela, la lletra surt estirada i el cartell deixa de
 * llegir-se just a la distància on importa.
 */
export const CARTELL = [512, 80];

/**
 * Cartell de sala, del tipus que penja a sobre de cada porta. El text es
 * dibuixa aquí i no amb un sprite de DOM perquè ha d'estar DINS del món:
 * ha de tapar-se amb les parets i apagar-se amb la distància com tot.
 *
 * La tipografia pot no estar carregada encara quan es construeix l'escena
 * (el `woff2` arriba de manera asíncrona), així que es redibuixa un sol cop
 * quan el navegador diu que ja hi és. Sense això els cartells es queden amb
 * la lletra de reserva per sempre.
 */
export function cartellSala(text, color) {
  return recorda(`cartell-${text}-${color}`, () => {
    const [A, H] = CARTELL;
    const [c, g] = tela(A, H);

    const pinta = () => {
      g.clearRect(0, 0, A, H);
      g.fillStyle = '#0d1418';
      g.fillRect(0, 0, A, H);
      // Marc clar: el cartell va enganxat a la llinda, que és la peça més
      // clara de tot l'edifici. Sense vora, el rectangle fosc es fonia amb
      // l'ombra del marc i no se sabia on començava.
      g.strokeStyle = 'rgba(214,228,230,0.55)';
      g.lineWidth = 3;
      g.strokeRect(1.5, 1.5, A - 3, H - 3);
      // Testera de color: identifica la sala de lluny, quan el text encara
      // no es llegeix.
      g.fillStyle = css(color);
      g.fillRect(3, 3, 13, H - 6);
      g.fillRect(A - 16, 3, 13, H - 6);

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '700 54px "Barlow Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif';
      // Una ombra tova sota la lletra: a quinze metres el text ja ocupa un
      // grapat de píxels i és el contrast, no la mida, el que el salva.
      g.shadowColor = 'rgba(0,0,0,0.9)';
      g.shadowBlur = 8;
      g.fillStyle = '#f2f8f6';
      g.fillText(text, A / 2, H / 2 + 2, A - 52);
      g.shadowBlur = 0;
    };

    pinta();
    const t = acaba(c, 'cap');
    // El cartell es llegeix gairebé sempre de biaix, des del fons del
    // passadís: és on l'anisotropia es nota, i és barata en una sola textura.
    t.anisotropy = 16;
    document.fonts?.ready.then(() => {
      pinta();
      t.needsUpdate = true;
    });
    return t;
  });
}

/* ---------------------------------------------------------------- fletxes */

/**
 * Fletxa de senyalització per pintar a terra. Blanca i amb transparència
 * perquè el color el posi el material: una sola textura serveix per a les
 * set sales.
 */
export function fletxaTerra() {
  return recorda('fletxa', () => {
    const N = 64;
    const [c, g] = tela(N, N);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(32, 4);
    g.lineTo(58, 30);
    g.lineTo(43, 30);
    g.lineTo(43, 60);
    g.lineTo(21, 60);
    g.lineTo(21, 30);
    g.lineTo(6, 30);
    g.closePath();
    g.fill();
    return acaba(c, 'cap');
  });
}

/* --------------------------------------------------------------- finestres */

/**
 * Finestra de façana amb la nit a fora. Les parets de perímetre eren l'únic
 * tros de l'hospital sense cap detall —seixanta metres de pintura seguida— i,
 * sobretot, res no deia que fos de nit: tot l'edifici es veia igual de clar
 * des de dins i no hi havia manera de saber-ho.
 *
 * El vidre es dibuixa gairebé negre i es penja d'un material SENSE llum, de
 * manera que els fluorescents de la sala no el poden aclarir: la finestra es
 * queda fosca encara que la sala s'encengui, que és exactament el que passa
 * de nit i el que fa que la resta es llegeixi com a interior.
 */
export function finestraNit() {
  return recorda('finestra', () => {
    const A = 128;
    const H = 96;
    const [c, g] = tela(A, H);
    const atzar = daus(3307);

    // Vidre: una mica menys negre a baix, que és on hi ha els llums del
    // pàrquing i de la ciutat; negre del tot a dalt, que és cel.
    const nit = g.createLinearGradient(0, 0, 0, H);
    nit.addColorStop(0, '#070d14');
    nit.addColorStop(0.72, '#0b1620');
    nit.addColorStop(1, '#16242c');
    g.fillStyle = nit;
    g.fillRect(0, 0, A, H);

    // Quatre llums llunyans a la línia de l'horitzó. Prou pocs perquè es
    // llegeixin com a façanes d'enfront i no com a estrelles.
    for (let i = 0; i < 4; i++) {
      const x = 8 + atzar() * (A - 16);
      const y = H * (0.6 + atzar() * 0.25);
      const r = 3 + atzar() * 4;
      const llum = g.createRadialGradient(x, y, 0, x, y, r);
      llum.addColorStop(0, 'rgba(255,226,160,0.55)');
      llum.addColorStop(1, 'rgba(255,226,160,0)');
      g.fillStyle = llum;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Reflex del fluorescent de dins, en diagonal: és el que delata que hi ha
    // un vidre i no un forat negre a la paret.
    g.save();
    g.globalAlpha = 0.09;
    g.strokeStyle = '#cfe6f5';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(A * 0.1, H);
    g.lineTo(A * 0.55, -6);
    g.stroke();
    g.restore();

    // Fusteria: muntant central i travesser, i el marc per fora.
    g.fillStyle = '#7d8a90';
    g.fillRect(A / 2 - 2, 0, 4, H);
    g.fillRect(0, H * 0.32 - 2, A, 4);
    g.fillStyle = '#9aa7ad';
    g.fillRect(0, 0, A, 5);
    g.fillRect(0, H - 5, A, 5);
    g.fillRect(0, 0, 5, H);
    g.fillRect(A - 5, 0, 5, H);
    // Cantell inferior il·luminat: l'ampit agafa la llum de la sala.
    g.fillStyle = 'rgba(226,238,242,0.5)';
    g.fillRect(0, H - 5, A, 2);

    return acaba(c, 'cap');
  });
}
