/* ==========================================================================
   CODI VERMELL — llits, ferits i FITXES de triatge
   --------------------------------------------------------------------------
   Aquest mòdul posa dins del món 3D l'única cosa que el jugador mira de debò
   per decidir on corre: la FITXA de colors als peus de cada llit. Tot el que
   hi ha aquí està subordinat a una pregunta: «des de quinze metres, i de nit,
   es distingeix un llit roig d'un verd?».

   Les decisions que val la pena explicar:

   · LA FITXA NO S'IL·LUMINA, S'EMET. El cartell va amb `MeshBasicMaterial`:
     no rep llum. Un hospital de nit té cantonades negres i els llums de
     sostre van cada vint metres; amb un material il·luminat, la fitxa del
     llit del fons quedava marró fos i la decisió del jugador depenia de si
     el llit havia caigut sota un fluorescent o no. Sense llum, el roig és el
     mateix roig a tot arreu i la boira continua fent la seva feina (el
     `basic` sí que respecta el `fog`), de manera que la distància encara es
     nota.

   · LA FITXA ES LLEGEIX TRES VEGADES, a tres distàncies diferents. De molt
     lluny, el FAR de dalt del pal: una llàntia de color sencera, que no té
     angle mort i que la boira converteix en un punt de color. De lluny, el
     BASSAL de
     color a terra i la SILUETA del símbol (cercle, triangle, quadrat): la
     forma salva el cas de qui no distingeix el roig del verd i el cas de qui
     mira des de vint metres. De prop, la PARAULA escrita. Si només hi hagués
     text, el joc seria il·legible a la distància on es pren la decisió.

   · EL ROIG CRIDA I EL VERD CALLA. El far roig batega i obre el bassal; el
     groc batega fluix; el verd es queda quiet. L'urgència ha de ser un
     moviment a la cua de l'ull, no una cosa que s'hagi d'anar a llegir.

   · EL CARTELL ES VEU DES DE TOTS ELS COSTATS. És una capsa prima amb la
     mateixa textura al davant i al darrere (les UV de `BoxGeometry` no
     surten mirallades), i al darrere hi penja una ALETA perpendicular, com
     un rètol de passadís. Això últim va sortir d'una prova: amb un sol
     plafó, un llit mirat de perfil es quedava en una ratlla de cinc
     centímetres i, a quinze metres, un roig i un verd eren el mateix pal.
     L'aleta va DARRERE i no creuant el plafó —que és on es va posar primer—
     perquè així, de cara, queda amagada del tot: creuant-lo hi feia una
     cicatriu que partia el símbol i es menjava una lletra de la paraula. I
     per això el joc no ha de decidir cap on gira cada llit: tant se val per
     quin passadís hi arribis.

   · L'AJUPIT ÉS EL GEST QUE DELATA. Canviar una fitxa és el «ventilar»
     d'aquest joc, i per tant la postura no pot ser discreta: el cos baixa 40
     cm de debò (el maluc a 0,44 m), els genolls s'obren perquè la silueta
     sigui ampla des de qualsevol angle, va DESPLAÇAT mig metre a un costat
     del pal perquè el cartell no se'l mengi, i el cap acaba per sota del
     cartell. Aquesta última cosa és la clau: no cal comparar l'ajupit amb
     ningú, es compara amb el pal del seu propi llit, que sempre hi és i
     sempre fa dos metres.

   · PRIMER EL SENYAL, DESPRÉS EL DETALL. Aquest servidor dibuixa per
     programari i va a dues o tres imatges per segon. A partir de 40 m el
     llit, el ferit i el qui hi fa feina deixen de dibuixar-se, però el pal,
     el cartell, el far i el bassal es queden fins als 85 m. El que es retira
     és l'escenografia; la informació de joc no es retira mai.

   · UN LLIT NO DESAPAREIX: ES BUIDA. Un ferit que marxa de la llista del
     servidor ho fa per un dels dos motius que decideixen la partida —se l'han
     endut curat o s'ha mort— i treure'l de l'escena a l'instant era tirar a
     les escombraries l'única informació que el jugador necessita per saber si
     està perdent. Ara cada sortida té el seu COMIAT (vegeu `comiat`), i els
     dos estan fets per ser llegits de lluny i a dues imatges per segon: el
     que canvia és el COLOR DE LA LLÀNTIA i la CARA DE LA FITXA, no cap
     moviment fi. La mort apaga el far, tomba la fitxa i tapa el cos; l'alta
     encén el far en blanc i s'endú la fitxa amunt. Dos gestos oposats, per
     no haver de llegir res.

   · DE QUÈ SE'N VA UN LLIT, SI EL SERVIDOR NO HO DIU. La vista només porta
     els ferits que són al llit: quan un plega, el motiu no hi ve escrit. Es
     pot saber igualment perquè les regles no deixen gaire marge: durant una
     ronda, un llit només es buida si algú l'ha curat o si el ferit s'ha mort
     (els grocs i els verds aguanten tota la ronda i se'n van quan s'acaba,
     tots alhora). Per tant: si algú estava curant allà fa un moment —tu,
     marcat amb `marca`, o un company amb `fent`— és una alta; si no, és una
     mort. I quan plega mitja sala de cop, és el canvi de ronda i no es
     celebra res. Si algun dia el joc ho vol dir clar, `mor(id)` i `alta(id)`
     hi són.

   · RES NOU DINS D'`anima()`. Geometries, materials i textures es creen un
     sol cop per mòdul i es comparteixen entre tots els llits. Les figures es
     construeixen el dia que es necessiten (un llit on no ha passat res mai
     no paga cap persona) i després es reaprofiten: canviar d'acció només
     gira articulacions. Els comiats tampoc no creen res al bucle: el llençol
     i els materials de gris i de blanc es demanen quan comença el comiat, i
     tots fan servir les mateixes menes de material que ja hi ha a l'escena
     perquè Three no hagi de compilar cap programa nou justament al fotograma
     en què es mor algú.
   ========================================================================== */

'use strict';

// El projecte només té aquest fitxer de Three a `vendor/`. Importar-ne un
// altre nom carregaria una SEGONA còpia de la llibreria i els objectes
// d'aquest mòdul no serien de la mateixa classe que els de l'escena.
import * as THREE from './vendor/three.module.min.js';
import { creaPacientEstirat, creaFigura } from './personatges.js';
import { posaLlitV5 } from './models-v5.js'; // llit d'hospital realista (v5), de càrrega diferida
import { animador, pecaModel } from './persones3d.js';
import { COLORS_ROL, SALES, zonaDe } from './mon.js';
// El pal del cartell modelat a Blender, si hi és (vegeu `mobiliari3d.js`).
import { moble } from './mobiliari3d.js';
// El so va a part del dibuix a posta: el comiat d'un llit s'ha de poder
// SENTIR des d'on no es veu (un hospital és tot cantonades), i `so.js` ja
// sap panoramitzar i atenuar respecte d'on és el jugador.
import { so } from './so.js';
import { PersonesReals } from './persones-reals.js'; // companys amb model realista i animació

/* ------------------------------------------------------------- constants */

/**
 * Els tres colors del triatge. No són els de `mon.js` (els dels càrrecs):
 * aquests han de cridar més, perquè es miren de lluny i a contrallum de la
 * foscor. El roig va cap al taronja-vermell saturat i el verd cap al verd
 * aigua, que és el parell que més es distingeix a poca resolució.
 */
const COLORS_FITXA = {
  roig: 0xff2e3c,
  groc: 0xffc22e,
  verd: 0x2fd98b,
};

/** Quin color es dibuixa si arriba una fitxa que no coneixem. */
const COLOR_DESCONEGUT = 0x7f8c94;

/** Símbol de cada color: la forma fa la feina quan el color ja no. */
const SIMBOLS = { roig: 'cercle', groc: 'triangle', verd: 'quadrat' };

/** Com batega cada color: amplitud i ritme del far i del bassal. */
const BATEC = {
  roig: { ample: 0.42, ritme: 3.4 },
  groc: { ample: 0.16, ritme: 1.5 },
  verd: { ample: 0.0, ritme: 1.0 },
};

/** Ofici de cada càrrec, per triar la silueta del company. */
const OFICI_ROL = {
  direccio: 'metge',
  infermeria: 'infermer',
  logistica: 'zelador',
  comunicacio: 'metge',
};

/** El càrrec escrit, per al rètol que cada company porta al damunt. */
const CARREC_ROL = {
  direccio: 'DIRECCIÓ',
  infermeria: 'INFERMERIA',
  logistica: 'LOGÍSTICA',
  comunicacio: 'COMUNICACIÓ',
};

/** Què fa, dit com es diu: és la segona línia del rètol. */
const QUE_FA = {
  mirant: 'mirant el pacient',
  curant: 'curant',
};

/* Com es mou la figura d'un company entre dues notícies del servidor.

   El servidor diu on és cadascú a cada batec (mig segon) i el navegador ho
   pregunta cada 0,7 s; els bots caminen a 3,4 m/s. La figura, en canvi,
   anava a 1,7 fixos cap a l'última posició: es quedava enrere, i quan el
   retard passava de sis metres feia una estrebada a deu metres per segon.
   Això era el «salta».

   Ara es fa com als jocs en xarxa: es guarden les últimes posicions amb
   l'hora en què el servidor les va saber, i la figura es dibuixa una mica
   en el PASSAT (`RETARD`), entre les dues mostres que hi toquen. Sempre té
   una mostra cap on anar i hi va a la velocitat de debò, sense parar i
   arrencar a cada notícia. */
// Segons. La posició més nova pot tenir fins a 1,2 s quan arriba (el
// batec és de 0,5 i el navegador pregunta cada 0,7): amb menys retard, la
// figura s'atura a esperar la notícia següent i després arrenca de cop.
const RETARD = 1.1;
// Si tot i així s'acaben les mostres, segueix el camí que duia aquesta
// estona i prou. Més enllà, estirar-lo seria inventar on és.
const ESTIRA = 0.4;
const SALT = 14; // metres: més lluny que això no és caminar, és reaparèixer

/* Distàncies de treball, al quadrat per no fer arrels dins del bucle.
   Els 40 m del detall no són un número rodó: són on la boira del joc (que
   comença als 18 i tanca als 74) ja s'ha menjat prou el llit perquè, quan
   deixi de dibuixar-se, no es vegi el salt. Retallant als 30 m el llit
   apareixia de cop encara ben nítid. */
const DETALL = 40 * 40;
const SENYAL = 85 * 85;

/** Fins a on es considera que «tens al davant» un llit, i amb quin con. */
const ABAST_MIRADA = 6.5;
const CON_MIRADA = 0.74; // cosinus: uns 42° a cada banda

/* Quant dura cada comiat, en segons.
   La mort va llarga perquè és el que et fa perdre la nit i no es pot passar
   per alt: has de tenir temps de girar-te i veure-ho encara passant. L'alta
   va curta perquè en faràs vint per partida i el que ve després —tornar a
   córrer— és la part bona. */
const COMIAT = { mort: 3.4, alta: 1.5 };

/** Quants llits han de plegar alhora per entendre que és un canvi de ronda. */
const PLEGADA = 3;

/** Quanta estona compta com «algú estava curant aquí fa un moment». */
const RASTRE_CURA = 4.5;

/* El vocabulari de les accions no és el mateix a cada banda del cable: el
   servidor diu què vol fer algú (`mirar`, `curar`, `canviar`) i aquí es diu
   quina POSTURA fa (`mirant`, `curant`, `fitxa`). Sense aquesta taula, els
   companys només se'ls veia ajupits —l'únic nom que coincidia per casualitat
   era `fitxa`— i qui estava prenent el pols o estabilitzant algú es quedava
   dret com un pal al mig del passadís. */
const POSTURA = {
  mirar: 'mirant', mirant: 'mirant',
  curar: 'curant', curant: 'curant',
};

/** Les sales de debò (no els passadissos), per saber quan ENTRES en una. */
const ES_SALA = new Set(SALES.map((s) => s.id));

/**
 * Qui demana menys moviment no ha de perdre informació, però sí les
 * pampallugues: el far d'un llit on s'acaba de morir algú parpelleja com un
 * fluorescent fonent-se, i això és exactament el que aquesta preferència
 * existeix per evitar. El comiat es fa igual; el parpelleig, no.
 */
const pocMoviment = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

/* ------------------------------------------------------------ geometries */

/* Es creen en carregar el mòdul i no es tornen a crear mai. Vuit llits amb
   geometries pròpies voldria dir vuit buffers a la GPU per dibuixar vuit
   vegades el mateix pal. */
const G = {
  pal: new THREE.BoxGeometry(0.075, 2.0, 0.075),
  // El cartell és una capsa i no un pla: amb un pla de dues cares la lletra
  // surt del revés pel darrere, i amb la capsa no.
  cartell: new THREE.BoxGeometry(0.98, 0.98, 0.07),
  // Aleta perpendicular, més curta que el cartell: va penjada al darrere i
  // ha de quedar sencera dins de la seva silueta, perquè de cara no se'n
  // vegi ni una vora.
  aleta: new THREE.BoxGeometry(0.62, 0.68, 0.05),
  bracet: new THREE.BoxGeometry(0.05, 0.05, 0.4),
  // El far és la part que no té angle mort: una llàntia de color sencera al
  // capdamunt del pal. Petita (una boleta de 10 cm) es perdia a vint metres;
  // amb trenta centímetres de color pur és el que es veu quan el cartell
  // encara és una ratlla.
  llantia: new THREE.CylinderGeometry(0.15, 0.15, 0.32, 10),
  far: new THREE.SphereGeometry(0.155, 10, 7),
  casquet: new THREE.CylinderGeometry(0.06, 0.1, 0.09, 8),
  xip: new THREE.BoxGeometry(0.34, 0.34, 0.05),
  // El segell de FITXA FALSA: una franja que travessa el cartell de biaix,
  // més ampla que ell, perquè sobresurti pels dos costats i es vegi de lluny.
  // Fa 30 cm de gruix a posta: TRAVESSA el cartell i el pal i surt per les
  // dues cares, perquè el cartell es veu des dels dos costats i el segell
  // també (amb 20 cm, el pal li quedava al davant i el partia per la meitat).
  segell: new THREE.BoxGeometry(1.36, 0.44, 0.3),
  marcaMirat: new THREE.BoxGeometry(0.14, 0.06, 0.14),
  bassal: new THREE.PlaneGeometry(2.1, 1.8),
  /* El llençol que tapa un mort. És una capsa i no un pla perquè ha
     d'ENGOLIR el cos, no passar-li pel damunt: amb un pla, el nas i els
     genolls sortien per sobre i allò semblava una tovallola mal posada. Fa
     26 cm d'alt (de 0,97 a 1,23 m) que és el gruix d'algú estirat amb la
     manta, i tapa de peus a capçal (2,08 m). */
  llencol: new THREE.BoxGeometry(1.06, 0.26, 2.08),
  /* --- afegits del company, que van sobre una figura ja feta */
  armilla: new THREE.BoxGeometry(0.4, 0.3, 0.27),
  gorra: new THREE.SphereGeometry(0.126, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
  xapa: new THREE.SphereGeometry(0.05, 7, 5),
};
// El bassal es dibuixa ajagut a terra: es gira la geometria un sol cop aquí
// en comptes de girar cada malla que la faci servir.
G.bassal.rotateX(-Math.PI / 2);
/* El llençol creix des dels PEUS cap al capçal, i per créixer en una sola
   direcció li cal tenir l'origen en un extrem: es desplaça la geometria mig
   llençol cap al capçal perquè `scale.z` el vagi estirant des de z = 0 (que
   al llit són els peus) i no des del mig, que el faria sortir per les dues
   bandes alhora. Cap al capçal és el sentit que té: és així com es tapa algú. */
G.llencol.translate(0, 0, -1.04);

/* -------------------------------------------------------------- textures */

const memoria = new Map();
function recorda(clau, fes) {
  if (!memoria.has(clau)) memoria.set(clau, fes());
  return memoria.get(clau);
}

function css(hex) {
  return `rgb(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255})`;
}

/** Dibuixa el símbol de la fitxa centrat a (cx, cy) amb radi r. */
function simbol(g, quin, cx, cy, r) {
  if (quin === 'ratlla') {
    // La ratlla plana del monitor. És el símbol de la fitxa d'un mort i va
    // d'una vora a l'altra a posta: les altres tres formes són TANCADES
    // (cercle, triangle, quadrat) i aquesta és l'única oberta, de manera que
    // de lluny ja no s'ha de distingir cap dibuix, només que «allà no hi ha
    // figura».
    g.fillRect(cx - r * 1.15, cy - r * 0.1, r * 2.3, r * 0.2);
    return;
  }
  if (quin === 'visto') {
    // El vistiplau de l'alta. Es dibuixa amb traç i no amb farciment perquè
    // una marca de retolador és el que de debò hi ha en una fitxa que algú
    // ha tancat a mà.
    g.save();
    g.strokeStyle = g.fillStyle;
    // Amb la unió en punta (`miter`) i un traç gruixut, el vèrtex de sota
    // treia una espina llarguíssima i el vistiplau semblava una fletxa cap
    // avall, que vol dir just el contrari del que ha de dir.
    g.lineWidth = r * 0.36;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - r * 0.86, cy + r * 0.08);
    g.lineTo(cx - r * 0.26, cy + r * 0.66);
    g.lineTo(cx + r * 0.9, cy - r * 0.72);
    g.stroke();
    g.restore();
    return;
  }
  g.beginPath();
  if (quin === 'triangle') {
    // Triangle amb la punta amunt i una mica rebaixat: un triangle equilàter
    // exacte, dins d'un quadrat, sembla més petit que el cercle i el quadrat.
    g.moveTo(cx, cy - r * 1.05);
    g.lineTo(cx + r, cy + r * 0.75);
    g.lineTo(cx - r, cy + r * 0.75);
    g.closePath();
  } else if (quin === 'quadrat') {
    g.rect(cx - r * 0.86, cy - r * 0.86, r * 1.72, r * 1.72);
  } else {
    g.arc(cx, cy, r, 0, Math.PI * 2);
  }
  g.fill();
}

/**
 * La cara de la fitxa. Tot el quadrat és del color del triatge perquè el que
 * arriba a quinze metres és la TACA, no el dibuix: el símbol i la paraula van
 * en fosc a sobre, que és el que deixa que el color domini. Al revés (color
 * sobre fons fosc) el cartell es llegia més bé de prop i molt pitjor de
 * lluny, que és just on cal.
 */
function telaFitxa(nom, color, op = {}) {
  return recorda(`fitxa-${nom}`, () => {
    const N = 256;
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const g = c.getContext('2d');
    const fosc = op.tinta || '#0a0f12';

    const pinta = () => {
      g.fillStyle = fosc;
      g.fillRect(0, 0, N, N);
      g.fillStyle = css(color);
      g.fillRect(11, 11, N - 22, N - 22);
      // Una ratlla fosca separa el símbol de la paraula: sense ella, de prop,
      // la lletra i el dibuix es llegien com una sola taca.
      g.fillStyle = fosc;
      g.fillRect(28, 168, N - 56, 5);
      simbol(g, op.simbol || SIMBOLS[nom] || 'cercle', N / 2, 92, 58);

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '700 62px "Barlow Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif';
      g.fillText((op.paraula || nom).toUpperCase(), N / 2, 212, N - 44);
    };

    pinta();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    // El cartell es mira gairebé sempre de biaix, des del fons de la sala:
    // és exactament el cas on l'anisotropia salva la lletra.
    t.anisotropy = 16;
    // La tipografia arriba per `woff2` i pot no ser-hi quan es construeix
    // l'escena. Sense aquest redibuix, les fitxes es quedarien amb la lletra
    // de reserva per sempre.
    document.fonts?.ready.then(() => {
      pinta();
      t.needsUpdate = true;
    });
    return t;
  });
}

/**
 * La cara de l'aleta: el mateix color i el mateix símbol, sense la paraula.
 * És més estreta i es mira de biaix: la lletra no hi cabria sense encongir-la
 * fins a fer-la il·legible, i el que ha de fer l'aleta és donar COLOR i FORMA
 * des dels costats. La paraula ja la portarà el cartell gros quan t'hi posis
 * de cara.
 */
function telaAleta(nom, color) {
  return recorda(`aleta-${nom}`, () => {
    const A = 176;
    const H = 192;
    const c = document.createElement('canvas');
    c.width = A;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0a0f12';
    g.fillRect(0, 0, A, H);
    g.fillStyle = css(color);
    g.fillRect(9, 11, A - 18, H - 22);
    g.fillStyle = '#0a0f12';
    simbol(g, SIMBOLS[nom] || 'cercle', A / 2, H / 2, 52);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  });
}

/**
 * El segell de la MENTIDA: «FALSA» en gros i, al costat, el color de debò.
 *
 * Abans era un xip d'un terç del cartell amb una admiració, a un costat: de
 * prop es llegia, però qui l'havia de llegir és qui ve corrent des de l'altra
 * punta de la sala, i allà era un quadradet. Ara és una franja que creua el
 * cartell de biaix, com el segell d'un document anul·lat: blanc i negre a
 * l'esquerra (FALSA, que no depèn del color i el veu un daltònic) i el color
 * de debò amb la seva paraula a la dreta, que és el que has de fer.
 *
 * I continua sense ser cap secret regalat: el segell NO EXISTEIX fins que has
 * anat fins al llit i l'has mirat, i només existeix a la teva pantalla.
 */
function telaMentida(nom, color) {
  return recorda(`mentida-${nom}`, () => {
    const A = 512;
    const H = 166;
    const c = document.createElement('canvas');
    c.width = A;
    c.height = H;
    const g = c.getContext('2d');
    const pinta = () => {
      g.fillStyle = css(color);
      g.fillRect(0, 0, A, H);
      g.fillStyle = '#f4fbf8';
      g.fillRect(12, 12, 292, H - 24);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#0a0f12';
      g.font = '700 112px "Barlow Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif';
      g.fillText('FALSA', 158, H / 2 + 6, 270);
      // A la dreta, el color de debò: el símbol i la paraula, en fosc sobre
      // el color, com a la fitxa bona que hi hauria d'haver.
      simbol(g, SIMBOLS[nom] || 'cercle', 360, H / 2, 34);
      g.font = '700 54px "Barlow Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif';
      g.fillText('ÉS', 448, H / 2 - 30, 100);
      g.fillText(nom.toUpperCase(), 448, H / 2 + 30, 100);
    };
    pinta();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    document.fonts?.ready.then(() => {
      pinta();
      t.needsUpdate = true;
    });
    return t;
  });
}

/** Taca tova per al bassal de terra: un degradat radial en blanc i alfa. */
function telaResplendor() {
  return recorda('resplendor', () => {
    const N = 64;
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const g = c.getContext('2d');
    const d = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    d.addColorStop(0, 'rgba(255,255,255,0.95)');
    d.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d;
    g.fillRect(0, 0, N, N);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/* ------------------------------------------------------------- materials */

/**
 * Els materials de cada color es comparteixen entre tots els llits d'aquell
 * color. Això té un efecte volgut: quan el roig batega, bateguen TOTS els
 * rojos alhora i amb una sola escriptura per fotograma. Una urgència a
 * contratemps de l'altra semblaria decoració; totes al mateix compàs
 * semblen una alarma.
 */
function joc(nom) {
  return recorda(`joc-${nom}`, () => {
    const color = COLORS_FITXA[nom] ?? COLOR_DESCONEGUT;
    return {
      color,
      batec: BATEC[nom] || BATEC.verd,
      cara: new THREE.MeshBasicMaterial({ map: telaFitxa(nom, color) }),
      aleta: new THREE.MeshBasicMaterial({ map: telaAleta(nom, color) }),
      far: new THREE.MeshBasicMaterial({ color }),
      bassal: new THREE.MeshBasicMaterial({
        map: telaResplendor(),
        color,
        transparent: true,
        // Sense això, el bassal tallava el terra i els peus de qui s'hi
        // ajupia: el que ha de fer és tenyir el que ja hi ha, no tapar-ho.
        depthWrite: false,
        opacity: 0.5,
      }),
      mentida: new THREE.MeshBasicMaterial({ map: telaMentida(nom, color) }),
    };
  });
}

const materials = {
  get pal() {
    return recorda('mat-pal', () => new THREE.MeshLambertMaterial({ color: 0x6d7a7e, emissive: 0x6d7a7e, emissiveIntensity: 0.18 }));
  },
  get cantell() {
    return recorda('mat-cantell', () => new THREE.MeshLambertMaterial({ color: 0x141b1f, emissive: 0x141b1f, emissiveIntensity: 0.1 }));
  },
  get mirat() {
    return recorda('mat-mirat', () => new THREE.MeshBasicMaterial({ color: 0xdff2ec }));
  },
  /* --------------------------------------------------- els dos comiats
     Tots tres són de la MATEIXA MENA que materials que l'escena ja dibuixa
     (bàsic amb textura com les fitxes, bàsic de color pla com els fars,
     Lambert amb emissiu com els pals). Això no és casualitat: Three compila
     un programa per combinació, i estrenar-ne un just al fotograma en què es
     mor algú vol dir que el joc es queda clavat mig segon justament allà. */

  /** El far d'un llit on ja no hi ha ningú: gris de llum fosa. */
  get apagat() {
    return recorda('mat-apagat', () => new THREE.MeshBasicMaterial({ color: 0x2b363b }));
  },
  /** El far d'una alta: blanc d'hospital, un instant. */
  get encesa() {
    return recorda('mat-encesa', () => new THREE.MeshBasicMaterial({ color: 0xf2fffa }));
  },
  /** La cara de la fitxa d'un mort i la d'una alta. */
  get caraMorta() {
    return recorda('mat-cara-morta', () => new THREE.MeshBasicMaterial({
      map: telaFitxa('morta', 0x36444a, { simbol: 'ratlla', paraula: 'mort' }),
    }));
  },
  get caraAlta() {
    return recorda('mat-cara-alta', () => new THREE.MeshBasicMaterial({
      // Blanc i no verd: el verd ja vol dir «pot esperar» i aquí voldria dir
      // dues coses alhora. Un llit tancat és paper blanc.
      map: telaFitxa('alta', 0xeef7f2, { simbol: 'visto', paraula: 'alta' }),
    }));
  },
  /** El llençol. Clar i una mica emissiu: de nit s'ha de veure de lluny. */
  get llencol() {
    return recorda('mat-llencol', () => new THREE.MeshLambertMaterial({
      color: 0xe8eff0, emissive: 0xe8eff0, emissiveIntensity: 0.22,
    }));
  },

  /** Color del càrrec, per a l'armilla i la gorra dels companys. */
  rol(rol) {
    const color = COLORS_ROL[rol] ?? COLOR_DESCONEGUT;
    return recorda(`mat-rol-${rol}`, () => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.5 }));
  },
  rolViu(rol) {
    const color = COLORS_ROL[rol] ?? COLOR_DESCONEGUT;
    return recorda(`mat-rolviu-${rol}`, () => new THREE.MeshBasicMaterial({ color }));
  },
};

/* ----------------------------------------------------------- el rètol */

/**
 * El rètol que porta cada company sobre el cap: el nom, el càrrec i, si és
 * a prop, què fa.
 *
 * La gent de l'hospital (`Poblacio` del motor) es vesteix igual que els
 * companys, i amb l'armilla i la gorra sols NO es distingia qui jugava i qui
 * era decorat: a vint metres i amb la llum de nit tots eren un pijama verd.
 * Era la meitat del «no veig els altres». El rètol és el que diu «aquest
 * compta», i va en el color del càrrec, que és el mateix del menú i de la
 * reunió.
 *
 * Es dibuixa en un canvas propi per company (no es comparteix: cadascú té
 * el seu nom) i només es torna a pintar quan canvia el que diu.
 */
function creaRetol(rol) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: t,
    transparent: true,
    // Sense boira: la figura s'esvaeix a la foscor del passadís com tothom,
    // però el rètol no, i així se sap on és cadascú encara que el cos ja
    // sigui una ombra. Amb profunditat, això sí: una paret el tapa, que
    // veure la gent a través dels murs canviaria el joc.
    fog: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 10;
  const r = { sprite, canvas: c, tex: t, rol, text: null };
  return r;
}

/** Pinta el rètol si el que ha de dir ha canviat. */
function pintaRetol(r, nom, que) {
  const clau = `${nom}|${que || ''}`;
  if (r.text === clau) return;
  r.text = clau;
  const g = r.canvas.getContext('2d');
  const W = r.canvas.width;
  const H = r.canvas.height;
  const color = css(COLORS_ROL[r.rol] ?? COLOR_DESCONEGUT);
  g.clearRect(0, 0, W, H);
  // La placa: fosca i mig transparent, amb una franja del color del càrrec.
  // La franja és el que es llegeix quan la lletra ja és massa petita.
  const alt = que ? 150 : 104;
  const y0 = H - alt;
  g.fillStyle = 'rgba(6, 10, 14, 0.78)';
  arrodonit(g, 6, y0, W - 12, alt - 4, 18);
  g.fill();
  g.fillStyle = color;
  arrodonit(g, 6, y0, 22, alt - 4, 10);
  g.fill();
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#ffffff';
  g.font = '700 58px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillText(nom, 46, y0 + 40, 270);
  const ample = Math.min(270, g.measureText(nom).width);
  g.fillStyle = color;
  g.font = '700 36px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillText(CARREC_ROL[r.rol] || r.rol, 46 + ample + 16, y0 + 44, W - 76 - ample - 16);
  if (que) {
    g.fillStyle = '#ffd23f';
    g.font = '600 38px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.fillText(`▸ ${QUE_FA[que] || que}`, 46, y0 + 104, W - 70);
  }
  r.tex.needsUpdate = true;
}

function arrodonit(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/* --------------------------------------------------------------- utilitats */

/** Hash estable d'un text: el mateix ferit té sempre la mateixa cara. */
function llavor(text) {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) {
    n ^= text.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return ((n >>> 0) % 1000) / 1000;
}

function posa(pare, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  pare.add(m);
  return m;
}

/**
 * Les articulacions que `personatges.js` no publica a `userData` però que
 * calen per tornar a posturar una figura ja feta: el maluc (per abaixar el
 * cos), el tronc (per inclinar-lo) i els avantbraços (per moure les mans).
 * Es treuen de l'arbre i no es toca el mòdul de personatges: aquí només es
 * llegeix l'estructura que ell ha muntat.
 */
function juntes(figura) {
  const u = figura.userData;
  return {
    arrel: figura,
    tors: u.tors,
    capGrup: u.capGrup,
    ulls: u.ulls,
    bracs: u.bracs,
    potes: u.potes,
    maluc: u.potes[0].cuixa.parent,
    tronc: u.tors.parent,
    avantbracs: u.bracs.map((b) => b.children.find((c) => c.isGroup)),
  };
}

/** Deixa una figura com estava abans de posturar-la, per no acumular girs. */
function neteja(j) {
  j.maluc.rotation.set(0, 0, 0);
  j.tronc.rotation.set(0, 0, 0);
  j.capGrup.rotation.set(0, 0, 0);
  for (let i = 0; i < 2; i++) {
    j.bracs[i].rotation.set(0, 0, 0);
    j.avantbracs[i].rotation.set(0, 0, 0);
    j.potes[i].cuixa.rotation.set(0, 0, 0);
    j.potes[i].canya.rotation.set(0, 0, 0);
  }
  j.arrel.position.set(0, 0, 0);
}

/* ----------------------------------------------------------------- el so

   Tres sons que els fa aquest mòdul i no `so.js` perquè són d'AQUÍ: surten
   d'un llit concret i porten la seva posició, de manera que es senten a la
   dreta o a l'esquerra i més fluix com més lluny siguis. És el que fa que un
   mort a l'altra ala existeixi encara que no el vegis.

   Tot va dins d'un `try`: si demà `so.js` canvia de contracte, el pitjor que
   pot passar és que la nit es quedi muda, no que no es dibuixi la mort.
*/

/**
 * LA MORT. Un cop sord al terra i la ratlla plana del monitor.
 *
 * La ratlla es fa amb QUATRE tons encavalcats i no amb un de llarg: el sobre
 * d'amplitud de `so.js` baixa en exponencial al llarg de tota la nota, de
 * manera que una nota d'un segon i mig no és una ratlla plana, és un sospir.
 * Quatre notes curtes que es trepitgen mantenen el to amunt i s'acaben de
 * cop, que és com sona un monitor de debò.
 */
function sonaMort(x, z) {
  try {
    const font = { x, z };
    so.bufec?.({ f0: 260, f1: 60, q: 0.8, pic: 0.5, durada: 0.55, atac: 0.008, eco: 'passadis', font });
    for (let i = 0; i < 4; i++) {
      so.to?.('triangle', 988, 988, {
        pic: 0.2, durada: 0.44, atac: i ? 0.02 : 0.012, retard: i * 0.3,
        eco: 'passadis', font, varia: 0.001, // un monitor no desafina
      });
    }
  } catch { /* sense so el joc va igual */ }
}

/** L'ALTA. Dues notes que pugen i l'aire d'una porta que es tanca bé. */
function sonaAlta(x, z) {
  try {
    const font = { x, z };
    so.to?.('triangle', 523.25, 523.25, { pic: 0.14, durada: 0.17, atac: 0.006, eco: 'cambra', font, varia: 0.004 });
    so.to?.('triangle', 783.99, 783.99, { pic: 0.13, durada: 0.3, atac: 0.006, retard: 0.1, eco: 'cambra', font, varia: 0.004 });
    so.bufec?.({ f0: 900, f1: 320, q: 0.6, pic: 0.14, durada: 0.3, atac: 0.05, retard: 0.04, eco: 'cambra', font });
  } catch { /* idem */ }
}

/**
 * ENTRAR EN UNA SALA. El clac del fluorescent i l'aire de l'habitació.
 *
 * El motor ja fa que el llum de la sala doni un batec en entrar-hi, però un
 * batec de llum amb l'ordinador a dues imatges per segon es pot perdre
 * sencer entre dos fotogrames. El so no es perd mai, i aquí és tot el que
 * fa falta: no cal cap rètol per saber que has canviat de lloc si el lloc
 * t'ho diu a l'orella.
 */
function sonaLlindar(ampla) {
  try {
    so.bufec?.({ tipus: 'bandpass', f0: 3100, f1: 2200, q: 7, pic: 0.09, durada: 0.045, atac: 0.002, eco: 'sec' });
    so.to?.('sine', ampla ? 54 : 72, ampla ? 42 : 60, {
      pic: 0.085, durada: 0.9, atac: 0.26, retard: 0.03, eco: 'cambra', varia: 0.02,
    });
  } catch { /* idem */ }
}

/* ------------------------------------------------------------- postures */

/*
   Les postures giren articulacions i prou, amb el mateix conveni que
   `personatges.js`: la figura mira cap a +Z. Cadascuna torna `{ anima }`, que
   és el poc que es belluga cada fotograma; així el bucle no ha de saber què
   s'està fent.

   COMPTE AMB EL SIGNE DEL GIR EN X, que no és el mateix a tot arreu i es va
   cobrar una tarda: depèn de cap on apunta la peça que penja de
   l'articulació. Braços i cames pengen cap avall (−Y), i allà un gir NEGATIU
   els tira endavant. El tronc i el cap, en canvi, creixen cap amunt (+Y), i
   allà és el gir POSITIU el que els inclina endavant. Posant un −0,55 al
   tronc, que és el que semblava lògic, l'ajupit es vinclava d'esquena enrere
   i semblava que caigués de cul en comptes de rebregar-se sobre la fitxa.
*/

const ACCIONS = {
  /**
   * MIRANT: dret al costat del llit, el cap cap al ferit i les mans juntes
   * al davant. És la postura que no delata res: s'ha de llegir de seguida
   * que algú és AL COSTAT i no ALS PEUS, perquè la diferència entre mirar un
   * ferit i canviar-li la fitxa és tota la partida.
   */
  mirant(j) {
    j.arrel.position.set(-1.02, 0, -0.1);
    j.arrel.rotation.y = Math.PI / 2; // de cara al llit
    // Gairebé recte. El tronc d'abans anava a 0,1 rad i de lluny era el
    // mateix que el de qui curava: tres accions i dues siluetes. Mirar és
    // estar DRET al costat —només baixa el cap— i curar és estar
    // INCLINAT A SOBRE, i la diferència s'ha de poder veure a quinze metres
    // sense comptar graus.
    j.tronc.rotation.x = 0.04;
    for (let i = 0; i < 2; i++) {
      j.bracs[i].rotation.x = -0.26;
      j.bracs[i].rotation.z = (i ? 1 : -1) * 0.14;
      j.avantbracs[i].rotation.x = -0.92;
      j.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.5;
    }
    j.capGrup.rotation.x = 0.38;
    // Balanceig molt lent: el que separa algú que vigila d'un maniquí dret.
    return { anima: (t) => { j.tronc.rotation.z = Math.sin(t * 0.7) * 0.03; } };
  },

  /**
   * CURANT: inclinat damunt del ferit amb les dues mans a sobre. El gest és
   * el de les mans, i va gros a posta: a quinze metres un avantbraç que es
   * mou dos centímetres no es veu, i el que ha de quedar clar és que allà
   * s'hi està treballant.
   */
  curant(j) {
    j.arrel.position.set(-0.86, 0, 0.08);
    j.arrel.rotation.y = Math.PI / 2;
    // Trenta-cinc graus d'esquena. Amb els dinou d'abans, a quinze metres
    // una persona de noranta píxels s'inclinava quatre píxels: sobre el
    // paper era una postura diferent i a la pantalla no ho era.
    j.tronc.rotation.x = 0.62;
    for (let i = 0; i < 2; i++) {
      // El colze ben doblegat (braç avall, avantbraç horitzontal). Amb el
      // braç estirat de cop, la figura semblava que empenyia el llit en
      // comptes d'atendre'l: el que diu «fa feina a sobre d'algú» és el
      // colze trencat, no la mà allargada.
      j.bracs[i].rotation.x = -0.62;
      j.bracs[i].rotation.z = (i ? 1 : -1) * 0.2;
      j.avantbracs[i].rotation.x = -0.95;
      j.avantbracs[i].rotation.y = (i ? -1 : 1) * 0.34;
    }
    // El cap acompanya el tronc: mirant-se les mans, no el sostre.
    j.capGrup.rotation.x = 0.22;
    return {
      anima: (t) => {
        // Les dues mans a contrafase: dues mans que pugen i baixen alhora
        // fan gimnàstica, i a contrafase fan feina.
        const s = Math.sin(t * 3.6);
        j.avantbracs[0].rotation.x = -0.95 + s * 0.3;
        j.avantbracs[1].rotation.x = -0.95 - s * 0.3;
        j.bracs[0].rotation.x = -0.62 + s * 0.12;
        j.bracs[1].rotation.x = -0.62 - s * 0.12;
      },
    };
  },

  /**
   * FITXA: AJUPIT sobre els peus del llit. El gest que delata.
   *
   * Tot està exagerat perquè es llegeixi a quinze metres i des de qualsevol
   * angle:
   *   · el cos baixa de debò. El maluc passa de 0,84 m a 0,44 m i els peus
   *     tornen a terra JUST A SOTA del maluc: la cuixa puja endavant i la
   *     canya torna enrere. Amb la cuixa horitzontal i la canya recta avall
   *     —que és com es va fer primer— els peus quedaven quaranta
   *     centímetres per davant i, de perfil, allò no era un ajupit sinó algú
   *     assegut en un tamboret, que no delata res.
   *   · els genolls s'obren 0,35 rad. De perfil un ajupit ja es llegeix, però
   *     de cara era una columna curta; amb els genolls oberts la silueta és
   *     ampla i baixa des de tots els costats, que és la forma que no es
   *     confon amb ningú dret.
   *   · el cap acaba a uns 1,1 m, molt per sota del cartell (1,9 m), que fa
   *     de regle. No cal tenir ningú dret a la vora per saber que aquell està
   *     ajupit: es compara amb el pal del llit.
   *   · els braços van estirats cap al cartell, no plegats: d'esquena, uns
   *     braços avançats són el que diu que s'està tocant alguna cosa.
   */
  fitxa(j) {
    const s = j.arrel.scale.x; // les figures no fan totes la mateixa alçada
    const CAIGUDA = 0.4; // metres que baixa el maluc, en unitats de la figura
    // Mig metre DESPLAÇAT a un costat del pal, no just al darrere. Al
    // darrere no tapava el cartell, que era el que es buscava, però passava
    // el contrari i era pitjor: el cartell el tapava a ELL, i de cara —que
    // és com hi arribes, pels peus del llit— l'ajupit era un parell de
    // sabates sota un rètol. De cantó, la silueta baixa queda sencera al
    // costat del color encès, que és la imatge que ha de delatar.
    j.arrel.position.set(0.52, -CAIGUDA * s + 0.02, 1.9);
    j.arrel.rotation.y = Math.PI + 0.62; // girat cap al pal, no cap al llit
    for (let i = 0; i < 2; i++) {
      const c = i ? 1 : -1;
      j.potes[i].cuixa.rotation.z = c * 0.35;
      j.potes[i].cuixa.rotation.x = -1.25;
      j.potes[i].canya.rotation.x = 2.0;
      // Els braços van ben amunt i endavant: ajupit, l'espatlla queda a 90
      // cm i el cartell comença als 93, de manera que unes mans «endavant»
      // sense més acabaven a l'alçada dels genolls i semblava que l'home
      // estigués collint alguna cosa de terra. Alçats, van a parar a la
      // fitxa, que és el que s'ha d'entendre.
      j.bracs[i].rotation.x = -2.2;
      j.bracs[i].rotation.z = c * 0.24;
      j.avantbracs[i].rotation.x = -0.5;
    }
    j.tronc.rotation.x = 0.55;
    j.capGrup.rotation.x = 0.3;
    return {
      anima: (t) => {
        // Puja i baixa tot el cos: el moviment d'un pam de qui fa força
        // ajupit. És el que fa que de lluny es vegi que allò és algú viu
        // enganxat a la fitxa i no una motxilla a terra.
        const b = Math.sin(t * 2.2);
        j.arrel.position.y = -CAIGUDA * s + 0.02 + b * 0.045;
        j.tronc.rotation.x = 0.55 + b * 0.07;
        j.avantbracs[0].rotation.x = -0.5 + Math.sin(t * 5.1) * 0.22;
        j.avantbracs[1].rotation.x = -0.5 - Math.sin(t * 5.1) * 0.22;
      },
    };
  },
};

/*
   LES ANIMACIONS DE BLENDER, si n'hi ha (vegeu `persones3d.js`).

   Les postures de dalt continuen decidint ON es posa la figura (al costat
   del llit, als peus...) i cap on mira; el GEST el fa el clip: `mira` dret
   i amb el cap a la gràfica, `cura` inclinat amb les dues mans a sobre,
   `ajup` arrupit davant de la fitxa (el maluc ja baixa dins del clip, i per
   això la figura torna a terra). Les tres siluetes es continuen distingint
   a quinze metres, que és el que mana. Sense model, `anim` és `null` i
   tot va com abans, amb les postures a mà.
*/
const CLIP_ACCIO = { mirant: 'mira', curant: 'cura', fitxa: 'ajup' };

function ambClip(actor, accio) {
  const a = actor.anim;
  const nom = CLIP_ACCIO[accio.nom];
  if (!a || !nom) return accio;
  const j = actor.juntes;
  const { x, z } = j.arrel.position;
  const gir = j.arrel.rotation.y;
  neteja(j);
  j.arrel.position.set(x, 0, z);
  j.arrel.rotation.y = gir;
  a.fes(nom);
  let abans = null;
  accio.anima = (t) => {
    a.avanca(abans === null ? 0 : Math.min(0.1, Math.max(0, t - abans)));
    abans = t;
  };
  return accio;
}

/* ================================================================= LLITS */

const BATES = [0xf0c8d0, 0xa9d6c4, 0xb9c8f0, 0xf5e0a0, 0xd6b9f0, 0xf4b98f, 0x9fd8e6, 0xcfe39a];
const MANTES = [0x6f8d9c, 0xb36a6a, 0x5f9a78, 0xc7a24f, 0x8468b0, 0xc9794a, 0x4f90a8, 0x7d9a45];
const PELLS = [0.78, 0.92, 1, 1.08, 0.66, 0.85];
/** Cada pacient del llit amb la seva bata, manta i to de pell: materials propis (clonats), sense cost de dibuix. */
function varietatPacient(g, id) {
  let h = 2166136261;
  for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  h >>>= 0;
  const bata = new THREE.Color(BATES[h % BATES.length]);
  const manta = new THREE.Color(MANTES[(h >> 3) % MANTES.length]);
  const pell = PELLS[(h >> 6) % PELLS.length];
  const fills = g.children.filter((c) => !c.isMesh || c.geometry);
  const figura = g.children.find((c) => c.isGroup && c.userData?.tors) || g.children.find((c) => c.isGroup && c.children.length > 3);
  figura?.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    o.material = o.material.clone();
    const c = o.material.color;
    if (!c) return;
    const lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
    if (lum > 0.55) c.copy(bata); // roba clara → bata de color
    else if (c.r > c.b && lum > 0.25) c.multiplyScalar(pell); // pell → to propi
  });
  const mantes = g.children.filter((c) => c.isMesh && c.material && !Array.isArray(c.material));
  for (const m of mantes.slice(-2)) {
    m.material = m.material.clone();
    m.material.color.copy(manta).multiplyScalar(m === mantes[mantes.length - 1] ? 1.15 : 1);
  }
}

export class Llits {
  /** @param {THREE.Scene} escena l'escena del joc */
  constructor(escena) {
    this.escena = escena;
    this.llits = new Map(); // id -> llit
    this.companys = new Map(); // rol -> company
    // Última posició coneguda del jugador. L'omple `elDeDavant()`, que el
    // bucle del joc ja crida cada fotograma: així el nivell de detall es pot
    // decidir sense demanar la càmera, que el contracte no passa.
    this.jugador = { x: 0, z: 0 };
    // Mentre ningú no hagi preguntat on mira el jugador no se sap on és, i
    // retallar per distància des de l'origen amagaria justament els llits de
    // l'altra punta de la planta. Fins a la primera crida es dibuixa tot.
    this.seguit = false;
    this.t = 0;
    // Llits que ja no són a la llista del servidor però que encara s'estan
    // acomiadant. Van en una llista a part de `this.llits` perquè no s'han de
    // poder mirar ni curar: són escena, no joc.
    this.sortints = [];
    // La sala on era el jugador l'última vegada que es va mirar. `undefined`
    // vol dir «encara no se sap»: néixer en una sala no és entrar-hi.
    this.sala = undefined;
  }

  /* ----------------------------------------------------------- els ferits */

  /**
   * Posa l'escena d'acord amb la llista de ferits. S'hi pot cridar tantes
   * vegades com calgui: els llits que ja hi són no es tornen a construir,
   * només se'ls canvia la fitxa.
   *
   * @param {Array<{id:string,nom:string,sala:string,x:number,z:number,
   *                fitxa:string,real:?string,mirat:boolean,gir:?number}>} ferits
   *   `fitxa` és el color que es veu de lluny i `real` el de debò, que només
   *   arriba si aquest jugador ha mirat el llit. `gir` és opcional: per
   *   omissió el llit té el capçal al nord i la fitxa mira al sud, i com que
   *   el cartell es llegeix pels dos costats, l'omissió no fa cap mal.
   */
  actualitza(ferits) {
    const vius = new Set();
    for (const f of ferits || []) {
      vius.add(f.id);
      let l = this.llits.get(f.id);
      if (!l) {
        // Un ferit nou al mateix lloc on encara s'està acomiadant un altre:
        // passa quan entra algú just després d'una mort al mateix llit. El
        // comiat s'escurça en comptes de quedar-se dos llits encaixats l'un
        // dins de l'altre, que és el que es veia.
        this.esborraSortint(f.x, f.z);
        l = this.construeix(f);
        this.llits.set(f.id, l);
      }
      l.nom = f.nom || f.id;
      l.sala = f.sala || null;
      l.x = f.x;
      l.z = f.z;
      l.grup.position.set(f.x, 0, f.z);
      l.grup.rotation.y = f.gir || 0;
      this.posaFitxa(l, f);
    }
    /* Els ferits que ja no són a la llista han plegat. Cadascun té el seu
       comiat i, quan s'acaba, se'n va de l'escena de debò: un ferit que marxa
       no torna, i deixar-lo amagat amb el seu pacient i la seva persona és
       memòria i malles per a sempre.

       MITJA SALA DE COP NO ÉS UNA MATANÇA. En acabar la ronda, tots els
       ferits que queden desapareixen alhora de la llista perquè la ronda
       següent porta els seus. Acomiadant-los d'un en un, el canvi de ronda
       era una dotzena de monitors fent la ratlla plana a la vegada —i el
       jugador havia de creure's que acabava de perdre dotze pacients. */
    const hiHavia = this.llits.size;
    const plegats = [];
    for (const [id, l] of this.llits) {
      if (vius.has(id)) continue;
      plegats.push(l);
      this.llits.delete(id);
    }
    /* Dues maneres de reconèixer un canvi de ronda i no una desgràcia: que en
       pleguin uns quants alhora, o que no en quedi CAP. La segona hi és
       perquè una ronda es pot acabar amb dos llits ocupats i aleshores la
       primera no salta. Es demana que en marxin almenys dos, perquè el cas
       d'un sol llit a la planta que es buida sí que és una cosa que ha
       passat de debò i mereix el seu comiat. */
    const plegadaSencera = plegats.length >= 2 && plegats.length === hiHavia;
    const sencer = this.seguit && plegats.length < PLEGADA && !plegadaSencera;
    for (const l of plegats) {
      if (sencer) this.comiat(l);
      else this.escena.remove(l.grup);
    }
  }

  /** Un llit nou: estructura, ferit i senyal. */
  construeix(f) {
    const grup = new THREE.Group();
    const detall = new THREE.Group();
    const senyal = new THREE.Group();
    grup.add(detall, senyal);

    // El llit i el ferit surten sencers de `personatges.js`: baranes, rodes,
    // capçal, manta i una persona estirada amb cara. No s'hi toca res.
    const pacient = creaPacientEstirat(true, llavor(f.id));
    varietatPacient(pacient, f.id);
    detall.add(pacient);
    // El llit realista (v5) s'hi posa quan arriba; el d'abans s'amaga i la persona es queda.
    posaLlitV5(pacient);

    // El pal va just darrere dels peus (el llit acaba a z = +1,05) i fa dos
    // metres: aquesta alçada és la que deixa el cartell per damunt de les
    // baranes i el far per damunt de tot el que hi ha en una sala.
    const Z = 1.22;
    // Les peces de ferro del pal (el pal, el bracet, el casquet i la gàbia
    // del far) surten del model si n'hi ha, al mateix lloc que les capses.
    // El cartell, l'aleta, la llàntia i el far NO: són els que canvien de
    // color i de material segons la fitxa, i continuen sent del joc.
    const ferro = (nom, geo, x, y, z) => {
      const m = moble(nom);
      if (!m) return geo ? posa(senyal, geo, materials.pal, x, y, z) : null;
      m.position.set(x, y, z);
      senyal.add(m);
      return m;
    };
    ferro('l_pal', G.pal, 0, 1.0, Z);

    // Cartell: les cares del davant i del darrere porten la textura del color
    // i els quatre cantells van foscos, que és el que li dona vora i el
    // separa de la paret clara del fons.
    const cara = materials.cantell;
    const cartell = new THREE.Mesh(G.cartell, [cara, cara, cara, cara, cara, cara]);
    cartell.position.set(0, 1.42, Z + 0.07);
    senyal.add(cartell);

    // L'aleta mira a ±X (la seva cara gran és la de ±Z i el gir de 90° la
    // posa de costat), que és just d'on el cartell no es veu. Va 36 cm
    // darrere seu i penjada d'un bracet, a l'alçada que la deixa per damunt
    // de les baranes i de la manta: ha de ser un rètol sobre el llit, no una
    // planxa clavada a les cames del ferit.
    const aleta = new THREE.Mesh(G.aleta, [cara, cara, cara, cara, cara, cara]);
    aleta.rotation.y = Math.PI / 2;
    aleta.position.set(0, 1.55, Z - 0.36);
    senyal.add(aleta);
    ferro('l_bracet', G.bracet, 0, 1.84, Z - 0.21);

    ferro('l_casquet', G.casquet, 0, 1.96, Z);
    const llantia = posa(senyal, G.llantia, materials.pal, 0, 2.16, Z);
    ferro('l_llantia', null, 0, 2.16, Z); // la gàbia, només si hi ha model
    const far = posa(senyal, G.far, materials.pal, 0, 2.32, Z);

    // Bassal al terra, davant dels peus: és el que es veu quan s'enfila una
    // sala de llits i els cartells es tapen els uns als altres.
    const bassal = posa(senyal, G.bassal, materials.pal, 0, 0.015, Z + 0.65);

    // Xip de la mentida i marca de «ja l'has mirat»: es construeixen ara
    // perquè dins d'`anima()` no s'hi pot crear res, i es deixen apagats.
    // El segell creua el cartell de biaix, tapant-ne la meitat de baix: la
    // fitxa falsa encara es veu —és el que veuen els altres— però ratllada.
    // Va centrat al gruix del cartell i en surt per davant i per darrere
    // (vegeu `G.segell`): la primera prova el posava només davant, i qui
    // arribava per l'altre costat del llit no veia res.
    const vora = materials.cantell;
    const mentida = new THREE.Mesh(G.segell, [vora, vora, vora, vora, vora, vora]);
    mentida.position.set(0, 1.3, Z + 0.07);
    mentida.rotation.z = 0.2;
    senyal.add(mentida);
    mentida.visible = false;
    const mirat = posa(senyal, G.marcaMirat, materials.mirat, 0, 0.72, Z);
    mirat.visible = false;

    grup.scale.setScalar(1.5); // 23/10: llits (i pal i far) molt més grans; la caixa de col·lisió de joc-nit.js ho segueix
    this.escena.add(grup);
    return {
      id: f.id,
      nom: f.nom || f.id,
      grup, detall, senyal,
      pacient,
      ritme: 0.5 + llavor(f.id) * 0.18, // els sedats no respiren tots igual
      f: llavor(f.id),
      cartell, aleta, llantia, far, bassal, mentida, mirat,
      // El cos del ferit dins del grup del llit. `creaPacientEstirat` torna
      // llit i persona junts i només publica les articulacions a `userData`;
      // per abaixar-li el cap quan es mor cal el grup sencer, i l'únic fill
      // que és un grup és ell.
      cos: pacient.children.find((c) => c.isGroup) || null,
      fitxa: null,
      joc: null,
      actor: null, // la figura que hi fa alguna cosa; es crea el dia que cal
      accio: null,
      // Fins quan compta que algú estava curant aquí. És el que diu, quan el
      // llit es buida, si ha estat una alta o una mort (vegeu `comiat`).
      curantFins: -1e9,
      // Si el joc ho diu clar amb `mor()` o `alta()`, manda això i no la
      // deducció.
      sortida: null,
      // El crit d'arribada: quan entres a la sala, els llits que t'esperen
      // obren el bassal un instant, els de més a prop primer.
      crida: -1e9,
      // Fins quan es gronxa la fitxa perquè algú l'està canviant.
      tocada: -1e9,
      x: f.x,
      z: f.z,
    };
  }

  /** Canvia el color d'un llit ja construït (i la marca de mentida). */
  posaFitxa(l, f) {
    const nom = COLORS_FITXA[f.fitxa] ? f.fitxa : 'verd';
    if (l.fitxa !== nom) {
      l.fitxa = nom;
      l.joc = joc(nom);
      // Les cares 4 i 5 de la capsa són el davant i el darrere; els cantells
      // es queden foscos.
      l.cartell.material[4] = l.joc.cara;
      l.cartell.material[5] = l.joc.cara;
      // L'aleta: la textura a les dues cares grans i el color pla als
      // quatre cantells.
      for (let i = 0; i < 4; i++) l.aleta.material[i] = l.joc.far;
      l.aleta.material[4] = l.joc.aleta;
      l.aleta.material[5] = l.joc.aleta;
      l.llantia.material = l.joc.far;
      l.far.material = l.joc.far;
      l.bassal.material = l.joc.bassal;
    }
    l.mirat.visible = !!f.mirat;
    // La mentida només existeix si l'has anat a mirar TU. Si el servidor no
    // t'envia el color real, aquí no hi ha res a ensenyar: és exactament la
    // informació que fa que valgui la pena caminar fins al llit.
    const menteix = !!f.mirat && !!f.real && f.real !== nom;
    l.mentida.visible = menteix;
    // L'aleta del darrere repeteix el color mentider i, mirant des de
    // l'esquena del cartell, tapava mig segell. Si ja saps que menteix, fora.
    l.aleta.visible = !menteix;
    if (menteix) {
      // Només les dues cares grans porten el segell; els cantells, foscos.
      const m = joc(COLORS_FITXA[f.real] ? f.real : 'verd').mentida;
      l.mentida.material[4] = m;
      l.mentida.material[5] = m;
    }
  }

  /* ---------------------------------------------------------- les accions */

  /**
   * Anima el llit `id`: `'mirant'`, `'curant'`, `'fitxa'` o `null` per
   * aturar-ho. La figura d'un llit es construeix la primera vegada que hi
   * passa alguna cosa i després es reaprofita canviant-li la postura: en una
   * sala de vuit llits, muntar vuit persones per si de cas costa més que tot
   * l'edifici.
   */
  marca(id, que) {
    const l = this.llits.get(id);
    if (!l) return;
    que = que ? POSTURA[que] || que : null;
    // Qui cura deixa rastre, i el rastre sobreviu l'acció: entre el moment en
    // què el joc diu «ja no curo» i el moment en què el servidor treu el
    // ferit de la llista hi ha la volta sencera d'una vista (0,7 s). Sense
    // aquest marge, cada pacient que et curaves es moria a la pantalla.
    if (que === 'curant') l.curantFins = this.t + RASTRE_CURA;
    if (!que) {
      if (l.actor) l.actor.grup.visible = false;
      l.accio = null;
      return;
    }
    if (!ACCIONS[que]) return;
    if (!l.actor) {
      // Qui fa feina al llit és anònim a posta: el joc només diu que allà
      // passa alguna cosa, i qui és ho ha de deduir el jugador (per això hi
      // ha `company()`, amb el color del càrrec).
      const figura = creaFigura('infermer', 'dret', l.f);
      const grup = new THREE.Group();
      grup.add(figura);
      l.detall.add(grup);
      l.actor = { grup, figura, juntes: juntes(figura), anim: animador(figura) };
    }
    if (l.accio?.nom === que) return;
    neteja(l.actor.juntes);
    l.actor.grup.visible = true;
    l.accio = ambClip(l.actor, { nom: que, ...ACCIONS[que](l.actor.juntes) });
  }

  /* --------------------------------------------------------- els companys */

  /**
   * On és un company i què hi fa. Es crida amb la posició nova cada vegada
   * que es sap: la figura no hi salta, hi camina (vegeu `passeja`), perquè
   * el que diu que algú ha anat d'un llit a l'altre és el camí, no el lloc.
   *
   * @param {string} rol direccio | infermeria | logistica | comunicacio
   * @param {?string} fent 'mirant' | 'curant' | 'fitxa' | null
   * @param {string} [nom] com es diu, per al rètol (si no, el càrrec)
   * @param {number} [quan] hora del servidor (ms) en què era allà; sense,
   *   es pren l'hora d'arribada, que tremola més però també serveix
   */
  company(rol, x, z, fent, nom, quan) {
    if (x == null || z == null) return null;
    let c = this.companys.get(rol);
    // Els models realistes arriben després de la primera vista: es canvia la figura vella.
    if (c && !c.real && PersonesReals.llest) {
      this.escena.remove(c.grup);
      this.companys.delete(rol);
      c = null;
    }
    if (!c) {
      c = this.construeixCompany(rol, x, z);
      this.companys.set(rol, c);
    }
    c.grup.visible = true;
    c.fora = false;
    if (nom) c.nom = nom;
    this.mostra(c, x, z, quan);
    c.desti.x = x;
    c.desti.z = z;
    // El servidor diu la INTENCIÓ (`curar`) i aquí es necessita la POSTURA
    // (`curant`). Vegeu `POSTURA`: fins ara només coincidia `fitxa`, i per
    // això dels companys només se'n veia el gest que delata.
    const accio = POSTURA[fent] || null;
    /* Un company enganxat a un llit hi deixa el rastre de què hi fa. Serveix
       per a dues coses i les dues es veuen de lluny: que el llit es buidi amb
       una alta i no amb una mort quan és ell qui l'ha curat, i que la fitxa
       es gronxi mentre ell l'està canviant —el gronxar es veu de més lluny
       que l'ajupit, i delata igual. */
    if (accio) {
      const seu = this.llitMesProper(x, z, 3.5);
      if (seu) {
        if (accio === 'curant') seu.curantFins = this.t + RASTRE_CURA;
      }
    }
    if (c.real) {
      c.accio = accio ? { nom: accio, anima() {} } : null;
    } else if (accio !== (c.accio?.nom || null)) {
      neteja(c.juntes);
      if (accio) {
        // La postura es fa sobre la figura, i la posició de l'acció (al
        // costat del llit, als peus...) està pensada per a un llit: quan és
        // un company solt, se li treu el desplaçament i es queda ajupit allà
        // on és, que és on el joc diu que és.
        c.accio = { nom: accio, ...ACCIONS[accio](c.juntes) };
        c.juntes.arrel.position.x = 0;
        c.juntes.arrel.position.z = 0;
        c.juntes.arrel.rotation.y = 0;
        ambClip(c, c.accio);
        // ...i se'l gira cap al llit que té a tocar. Sense això, un company
        // ajupit es quedava mirant cap on caminava i sortia d'esquena a la
        // fitxa que està canviant, que és precisament el que s'ha de veure.
        const prop = this.llitMesProper(x, z, 3.5);
        if (prop) {
          c.gir = Math.atan2(prop.x - x, prop.z - z);
          c.grup.rotation.y = c.gir;
        }
      } else {
        c.accio = null;
      }
    }
    return c;
  }

  /**
   * Apunta on era un company i quan (vegeu `RETARD`).
   *
   * L'hora del servidor es passa a l'hora d'aquí amb el desfasament MÍNIM
   * vist: la notícia que ha arribat més de pressa és la que menys ha
   * esperat pel camí. Puja a poc a poc a cada notícia perquè, si els
   * rellotges es van separant, no es quedi clavat en un valor vell.
   */
  mostra(c, x, z, quan) {
    const ara = performance.now() / 1000;
    let t = ara;
    if (Number.isFinite(quan)) {
      const q = quan / 1000;
      const desfas = ara - q;
      c.desfas = c.desfas == null ? desfas : Math.min(desfas, c.desfas + 0.02);
      t = q + c.desfas;
    }
    const m = c.mostres;
    const ult = m[m.length - 1];
    if (ult && Math.hypot(x - ult.x, z - ult.z) > SALT) {
      // Reapareix lluny: el camí d'abans ja no val per a res.
      m.length = 0;
    } else if (ult && t <= ult.t + 0.01) {
      // La mateixa posició que ja teníem (dues preguntes dins del mateix
      // batec), o una notícia que arriba desordenada: no fa camí nou.
      if (Math.abs(t - ult.t) <= 0.01) { ult.x = x; ult.z = z; }
      return;
    }
    m.push({ t, x, z });
    if (m.length > 12) m.shift();
  }

  /** On s'ha de dibuixar un company ara, segons les mostres. */
  onDibuixa(c) {
    const m = c.mostres;
    if (!m.length) return c.desti;
    const tr = performance.now() / 1000 - RETARD;
    if (tr <= m[0].t) return m[0];
    for (let i = m.length - 1; i > 0; i--) {
      const a = m[i - 1];
      const b = m[i];
      if (tr >= a.t && tr <= b.t) {
        const k = (tr - a.t) / Math.max(1e-3, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
      }
    }
    // Més enllà de l'última: la notícia s'endarrereix. Es continua el camí
    // que duia una mica (`ESTIRA`) i després s'espera allà.
    const b = m[m.length - 1];
    const a = m[m.length - 2];
    if (!a) return b;
    const k = Math.min(tr - b.t, ESTIRA) / Math.max(1e-3, b.t - a.t);
    return { x: b.x + (b.x - a.x) * k, z: b.z + (b.z - a.z) * k };
  }

  /**
   * Un company que ja no és a la planta (l'han fet fora a la reunió). Abans
   * es quedava dret on era l'última vegada, per sempre, i semblava que algú
   * s'hagués encallat.
   */
  amagaCompany(rol) {
    const c = this.companys.get(rol);
    if (!c) return;
    c.grup.visible = false;
    c.fora = true;
  }

  /** El llit més proper a un punt dins d'un radi, o null. */
  llitMesProper(x, z, radi) {
    let millor = null;
    let d2 = radi * radi;
    for (const l of this.llits.values()) {
      const d = (l.x - x) ** 2 + (l.z - z) ** 2;
      if (d < d2) {
        d2 = d;
        millor = l;
      }
    }
    return millor;
  }

  /**
   * Un company amb el model realista (`persones-reals.js`): un GLB per càrrec,
   * tres nivells de detall i l'animació que toca (caminar, córrer, curar,
   * apuntar, caure, aixecar-se). Si els models no han arribat, `construeixCompany`
   * fa la figura de sempre.
   */
  construeixCompanyReal(rol, x, z, real) {
    const grup = new THREE.Group();
    grup.add(real.grup);
    grup.position.set(x, 0, z);
    const retol = creaRetol(rol);
    retol.sprite.position.y = 2.05;
    grup.add(retol.sprite);
    pintaRetol(retol, CARREC_ROL[rol] || rol, null);
    this.escena.add(grup);
    return {
      rol, grup, figura: real.grup, real, juntes: null, f: llavor(rol),
      x, z, desti: { x, z }, mostres: [], desfas: null, retol, nom: null, fora: false,
      gir: 0, recorregut: 0, accio: null, anim: null,
    };
  }

  construeixCompany(rol, x, z) {
    const real = PersonesReals.crea?.(rol);
    if (real) return this.construeixCompanyReal(rol, x, z, real);
    const f = llavor(rol);
    const figura = creaFigura(OFICI_ROL[rol] || 'infermer', 'camina', f);
    const grup = new THREE.Group();
    grup.add(figura);
    grup.position.set(x, 0, z);

    /* El color del càrrec no es pot pintar damunt la figura: els materials de
       `personatges.js` els comparteix tot l'hospital i canviar-ne un tenyiria
       tothom. Es posa a sobre: armilla al pit, gorra al cap i una xapa
       encesa. La gorra és el que es veu de lluny i des de dalt (és el punt
       més alt de la persona i no té angle mort) i l'armilla, de prop. */
    const j = juntes(figura);
    const tela = materials.rol(rol);
    // Amb el cos modelat, l'armilla de capsa sobre una figura amb pell feia
    // de motxilla. Es tenyeix la ROBA de debò —la bata, si en porta; si no,
    // la casaca—, que és una malla d'aquesta figura sola i el material es pot
    // canviar sense tenyir ningú més, i el cap porta el gorro de quiròfan
    // modelat. De lluny es llegeix igual o millor: tot el tors del color.
    const roba = figura.getObjectByName('cos-bata') || figura.getObjectByName('cos-roba');
    const gorro = pecaModel('cap.gorro');
    if (roba && gorro) {
      roba.material = tela;
      j.capGrup.add(new THREE.Mesh(gorro, tela));
    } else {
      posa(j.tronc, G.armilla, tela, 0, 0.44, 0);
      posa(j.capGrup, G.gorra, tela, 0, 0.1, -0.005);
    }
    posa(j.tronc, G.xapa, materials.rolViu(rol), 0.13, 0.55, 0.1).scale.set(1, 1, 0.5);

    // El rètol penja del grup i no de la figura: així no s'ajup amb ella ni
    // gira quan gira (un sprite sempre mira la càmera).
    const retol = creaRetol(rol);
    retol.sprite.position.y = 2.05;
    grup.add(retol.sprite);
    pintaRetol(retol, CARREC_ROL[rol] || rol, null);

    this.escena.add(grup);
    return {
      rol, grup, figura, juntes: j, f,
      x, z,
      desti: { x, z },
      mostres: [],
      desfas: null,
      retol,
      nom: null,
      fora: false,
      gir: 0,
      recorregut: f * 3, // perquè no comencin tots amb la mateixa cama
      accio: null,
      anim: animador(figura),
    };
  }

  /* ---------------------------------------------------------- els comiats */

  /**
   * El joc ho pot dir clar: aquest s'ha mort, aquell se l'han endut curat.
   * No cal —`comiat` ho deduirà— però si algun dia el client té la xifra de
   * morts a mà, amb això el comiat deixa de ser una deducció.
   */
  mor(id) { this.pistaSortida(id, 'mort'); }
  alta(id) { this.pistaSortida(id, 'alta'); }

  pistaSortida(id, mena) {
    const l = this.llits.get(id);
    if (l) l.sortida = mena;
  }

  /**
   * Comença el comiat d'un llit que acaba de plegar.
   *
   * Aquí es decideix QUÈ ha passat (vegeu la capçalera del fitxer) i es
   * prepara tot el que el bucle necessitarà: el llençol, els materials
   * grisos i el so. Dins d'`anima()` ja no es crea res.
   */
  comiat(l, mena) {
    const quin = mena || l.sortida || (l.curantFins > this.t ? 'alta' : 'mort');

    // Les marques de joc no sobreviuen el pacient: el xip de la mentida i la
    // marca de «ja l'has mirat» parlen d'algú que encara hi és.
    l.mentida.visible = false;
    l.mirat.visible = false;
    l.aleta.visible = true;
    // I qui hi estava fent feina ja no hi fa res.
    if (l.actor) l.actor.grup.visible = false;
    l.accio = null;
    l.cartell.rotation.z = 0;
    // Si algú hi estava tocant la fitxa, el far tornava a ser del seu color
    // al fotograma següent i es menjava el gris de la mort.
    l.tocada = -1e9;
    l.blanquejat = false;
    l.cartell.rotation.y = 0;
    l.far.material = l.joc.far;
    l.llantia.material = l.joc.far;

    if (quin === 'mort') {
      /* El llençol es demana ARA. És l'únic objecte nou de tot el comiat i es
         crea fora del bucle a posta: una capsa nova al fotograma de la mort
         es nota, i es nota just on no toca. */
      l.llencol = posa(l.detall, G.llencol, materials.llencol, 0, 1.1, 1.04);
      l.llencol.scale.z = 0.0001;
      l.llencol.visible = false;
      /* El cos es queda quiet d'una vegada: el pit a mig buidar (no a mitja
         inflada, que semblaria que agafa aire), els ulls tancats del tot i el
         cap caigut de costat. El cap és el que més es llegeix de prop i és
         l'únic gest de la mort que no és llum: la resta del comiat es veu de
         lluny, aquest es veu quan hi arribes. */
      const u = l.pacient.userData;
      u.tors.scale.set(1, 1, 1);
      if (u.ulls) {
        u.ulls[0].scale.y = 0.02;
        u.ulls[1].scale.y = 0.02;
      }
      u.capGrup.rotation.z = -0.44;
      if (l.cos) l.cos.position.y -= 0.03; // el cos s'enfonsa al matalàs
      sonaMort(l.x, l.z);
    } else {
      // L'alta: els ulls s'obren. És el regal de curar algú i va al cos, no
      // als rètols: el pacient et mira abans de marxar.
      const u = l.pacient.userData;
      if (u.ulls) {
        u.ulls[0].scale.y = 1;
        u.ulls[1].scale.y = 1;
      }
      sonaAlta(l.x, l.z);
    }

    /* El rellotge del comiat NO comença ara: comença al primer fotograma
       que el dibuixa (`t0: null`). És una diferència que a seixanta imatges
       per segon no existeix i que aquí ho és tot: amb l'ordinador a dues,
       entre el moment en què el servidor diu que algú s'ha mort i el
       fotograma següent hi pot haver mig segon, i si el rellotge arrenca
       amb l'avís, aquell mig segon se'l menja el parpelleig del far —el
       moment que t'havia de fer girar el cap— i la mort comença ja a mig
       fer. Arrencant al primer dibuix, el comiat dura els seus tres segons
       i mig de PANTALLA, que és l'únic temps que el jugador veu. */
    this.sortints.push({ l, mena: quin, t0: null });
  }

  /** Talla el comiat d'un llit que és on ara n'arriba un de nou. */
  esborraSortint(x, z) {
    for (let i = this.sortints.length - 1; i >= 0; i--) {
      const s = this.sortints[i];
      if ((s.l.x - x) ** 2 + (s.l.z - z) ** 2 > 0.04) continue;
      this.escena.remove(s.l.grup);
      this.sortints.splice(i, 1);
    }
  }

  /**
   * Un fotograma de cada comiat.
   *
   * Tot el que es belluga aquí és COLOR i ESCALA, i els canvis són salts i no
   * degradats. No és estalvi: és que l'ordinador on es juga això dibuixa dues
   * o tres imatges per segon, i un comiat de tres segons són sis fotogrames.
   * Una llàntia que s'enfosqueix a poc a poc en sis passos no s'apaga mai;
   * una llàntia que parpelleja i es queda grisa, sí.
   */
  animaComiats(t) {
    for (let i = this.sortints.length - 1; i >= 0; i--) {
      const s = this.sortints[i];
      const l = s.l;
      if (s.t0 === null) s.t0 = t;
      const q = (t - s.t0) / COMIAT[s.mena];
      if (q >= 1 || q < 0) {
        this.escena.remove(l.grup);
        this.sortints.splice(i, 1);
        continue;
      }
      // El comiat segueix les mateixes regles de distància que un llit viu:
      // el senyal es veu de lluny i l'escenografia només de prop.
      const d2 = (l.x - this.jugador.x) ** 2 + (l.z - this.jugador.z) ** 2;
      l.grup.visible = d2 <= SENYAL;
      l.detall.visible = d2 < DETALL;
      if (!l.grup.visible) continue;

      if (s.mena === 'mort') this.pintaMort(s, l, q, t);
      else this.pintaAlta(s, l, q);
    }
  }

  /**
   * LA MORT, en quatre temps. Cadascun es veu d'una distància diferent, i
   * això no és adornar-ho: és que has de poder entendre què ha passat tant
   * si hi eres al davant com si ho veus des del fons del passadís.
   *
   *   0 → 0,85 s   el far PARPELLEJA. És el que es veu des de seixanta
   *                metres i és el que et fa girar el cap. Dura tant perquè
   *                aquí es dibuixen dues imatges per segon: un parpelleig de
   *                dues dècimes es pot quedar sencer entre dos fotogrames i
   *                llavors no ha passat mai.
   *   0,85 s       el far es queda gris, el bassal es tanca i la fitxa
   *                canvia de cara: ja no diu un color, diu MORT.
   *   1,3 → 2,5 s  el llençol puja dels peus al capçal i tapa el cos.
   *   2,5 → 3,4 s  la fitxa CAU. És el gest final, i és l'invers del de
   *                l'alta (allà la fitxa se'n va amunt) perquè les dues
   *                coses s'han de poder distingir de molt lluny sense
   *                llegir-ne ni el color.
   */
  pintaMort(s, l, q, t) {
    if (q < 0.25) {
      // Parpelleig de fluorescent fonent-se. Amb `prefers-reduced-motion` es
      // fa un sol pas a gris: la informació hi és, l'estrobo no.
      const encesa = pocMoviment.matches ? q < 0.13 : Math.sin(t * 47) > -0.25;
      const m = encesa ? l.joc.far : materials.apagat;
      l.far.material = m;
      l.llantia.material = m;
      l.far.scale.setScalar(encesa ? 1.35 : 0.7);
      return;
    }
    /* El canvi de cara es fa un sol cop, i es recorda amb una bandera i no
       mirant quin material hi ha posat. Mirant el material, el parpelleig
       guanyava: si el seu últim fotograma queia en negre, la llàntia ja era
       `apagat` quan s'arribava aquí i la fitxa es quedava amb el color de
       sempre per sempre. Un mort amb la fitxa encara groga és la pitjor
       mentida que pot explicar aquest joc. */
    if (!s.apagat) {
      s.apagat = true;
      l.far.material = materials.apagat;
      l.llantia.material = materials.apagat;
      l.cartell.material[4] = materials.caraMorta;
      l.cartell.material[5] = materials.caraMorta;
      for (let k = 0; k < 6; k++) l.aleta.material[k] = materials.apagat;
      l.llencol.visible = true;
    }
    l.far.scale.setScalar(0.62);
    // El bassal es tanca de pressa: la llum que hi havia a terra és la que
    // deia «aquí hi ha un cas obert».
    l.bassal.scale.setScalar(Math.max(0, 1 - (q - 0.25) / 0.12));

    // El llençol, dels peus al capçal.
    const tapa = Math.max(0.0001, Math.min(1, (q - 0.38) / 0.35));
    l.llencol.scale.z = tapa;

    // I la fitxa cau cap a un costat, com un rètol que ningú no tornarà a
    // mirar. Cau de cop (en un terç del tram) i es queda: a dues imatges per
    // segon una caiguda lenta no és una caiguda, és un rètol tort.
    if (q > 0.75) l.cartell.rotation.z = -1.32 * Math.min(1, (q - 0.75) / 0.09);
  }

  /**
   * L'ALTA, en dos temps. Ha de donar gust i ha d'acabar de pressa: en faràs
   * vint per nit i el premi de debò és tornar a córrer.
   *
   *   0 → 0,6 s    el far s'encén BLANC i el bassal s'obre. És el contrari
   *                exacte de la mort i es llegeix igual de lluny.
   *   0,6 → 1,5 s  la fitxa canvia a ALTA i SE'N PUJA, com quan algú la
   *                despenja del llit. El far s'apaga sense drama.
   */
  pintaAlta(s, l, q) {
    // Una alenada fonda, de les que fas quan ja ha passat. Va aquí i no a
    // `anima()` perquè el llit ja no és a la llista de vius: durant el comiat
    // la respiració la porta el comiat, i per això un mort es queda
    // immediatament quiet i un alta encara agafa aire.
    l.pacient.userData.tors.scale.z = 1 + Math.sin(q * Math.PI) * 0.13;

    if (q < 0.4) {
      if (!s.encesa) {
        s.encesa = true;
        l.far.material = materials.encesa;
        l.llantia.material = materials.encesa;
      }
      const puja = q / 0.4;
      l.far.scale.setScalar(1 + puja * 0.9);
      l.bassal.scale.setScalar(1 + puja * 0.7);
      return;
    }
    if (!s.despenjada) {
      s.despenjada = true;
      l.cartell.material[4] = materials.caraAlta;
      l.cartell.material[5] = materials.caraAlta;
      for (let k = 0; k < 6; k++) l.aleta.material[k] = materials.caraAlta;
      l.far.material = materials.apagat;
      l.llantia.material = materials.apagat;
    }
    const va = (q - 0.4) / 0.6;
    l.far.scale.setScalar(Math.max(0.4, 1.9 - va * 1.5));
    l.bassal.scale.setScalar(Math.max(0, 1.7 - va * 1.7));
    // La fitxa se'n va amunt i el pal es queda sol.
    l.cartell.position.y = 1.42 + va * 0.55;
    l.aleta.position.y = 1.55 + va * 0.55;
  }

  /* -------------------------------------------------------- entrar en una sala */

  /**
   * On ets, i si acabes de canviar de lloc.
   *
   * No hi ha cap rètol que digui on ets, i això és volgut: el jugador s'ha
   * d'orientar per la forma de l'hospital. Però canviar de sala sí que s'ha
   * de NOTAR, perquè la decisió del joc és on vas, i per tant arribar és un
   * moment. Es nota per dues coses, i cap de les dues és text: el llindar
   * SONA (el clac del fluorescent i l'aire de l'habitació) i els llits que
   * t'esperen OBREN EL BASSAL un instant, els de més a prop primer. Això
   * últim no és decoració: és la llista del que has vingut a fer.
   */
  miraSala(x, z) {
    const zona = zonaDe(x, z);
    const id = zona?.id || null;
    if (id === this.sala) return;
    const primera = this.sala === undefined;
    this.sala = id;
    if (primera || !id) return; // néixer en un lloc no és entrar-hi
    const ampla = ES_SALA.has(id);
    sonaLlindar(ampla);
    if (!ampla) return; // un passadís no té llits que et cridin
    /* Quins llits són d'aquesta sala es decideix amb els LÍMITS de la zona i
       no amb el nom que porta el ferit: el servidor li posa el nom que es
       llegeix («BLOC QUIRÚRGIC») i la zona té un identificador («quirofan»),
       i encara que avui coincidissin, fer dependre el joc de dues llistes de
       noms escrites en dos fitxers diferents és demanar que algun dia una
       sala es quedi muda sense que ningú sàpiga per què. */
    for (const l of this.llits.values()) {
      if (l.x < zona.x[0] || l.x > zona.x[1] || l.z < zona.z[0] || l.z > zona.z[1]) continue;
      // L'escalonat surt de la distància: el llit que tens a tocar et crida
      // primer i el del fons, mig segon més tard. És el que fa que la crida
      // sembli una sala que es desperta i no un llum general.
      const d = Math.hypot(l.x - x, l.z - z);
      l.crida = this.t + Math.min(0.55, d * 0.03);
    }
  }

  /* ----------------------------------------------------------- la mirada */

  /**
   * Quin llit es té al davant. El conveni de `gir` és el del motor (0 = nord,
   * mirada = (−sin, −cos)), i es tria pel criteri de qui apunta: entre dos
   * llits dins del con, guanya el que queda més centrat en pantalla, no el
   * més a prop. Si no, passant pel mig d'una sala t'enganxava sempre el llit
   * del costat en comptes del que tens a tocar de la cara.
   */
  elDeDavant(posicio, gir) {
    const px = posicio?.x ?? 0;
    const pz = posicio?.z ?? 0;
    this.jugador.x = px;
    this.jugador.z = pz;
    this.seguit = true;
    this.miraSala(px, pz);

    const mx = -Math.sin(gir || 0);
    const mz = -Math.cos(gir || 0);
    let millor = null;
    let puntuacio = CON_MIRADA;
    for (const l of this.llits.values()) {
      const dx = l.x - px;
      const dz = l.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > ABAST_MIRADA || dist < 0.001) continue;
      const centrat = (dx * mx + dz * mz) / dist;
      if (centrat <= puntuacio) continue;
      puntuacio = centrat;
      millor = { id: l.id, nom: l.nom, dist };
    }
    return millor;
  }

  /* ----------------------------------------------------------- el bucle */

  /**
   * Un fotograma. No s'hi crea res: només s'escriuen rotacions, escales i
   * opacitats de coses que ja existeixen.
   */
  anima(t, dt) {
    this.t = t;

    // El batec dels colors va per material compartit: una escriptura per
    // color i per fotograma, i no una per llit.
    for (const nom of Object.keys(COLORS_FITXA)) {
      const j = joc(nom);
      const b = j.batec.ample ? (Math.sin(t * j.batec.ritme) + 1) / 2 : 0;
      j.bassal.opacity = 0.34 + b * j.batec.ample * 1.5;
      j.farEscala = 1 + b * j.batec.ample;
    }

    for (const l of this.llits.values()) {
      const d2 = this.seguit ? (l.x - this.jugador.x) ** 2 + (l.z - this.jugador.z) ** 2 : 0;
      if (d2 > SENYAL) {
        // Tan lluny que la boira ja se l'ha menjat: ni senyal.
        l.grup.visible = false;
        continue;
      }
      l.grup.visible = true;
      /* DE PROP, EL CARTELL ES FA PETIT I PUJA. Plantat als peus del llit
         per mirar o curar, el cartell d'un metre quedava a l'alçada dels
         ulls i tapava el ferit sencer —i el que hi has anat a fer és
         mirar-lo a ell. De lluny és el que has de veure; a tocar, el color
         ja te'l diu el peu de pantalla. Va lliscant (no salta) entre els
         4,2 m i els 2,6 m del centre del llit (plantat als peus en sou a
         uns 2,7), i el segell de FITXA FALSA el segueix. */
      const dLlit = this.seguit ? Math.sqrt(d2) : 99;
      const lluny = Math.min(1, Math.max(0, (dLlit - 2.6) / 1.6));
      l.aprop = (l.aprop ?? lluny) + (lluny - (l.aprop ?? lluny)) * Math.min(1, dt * 8);
      const k = 0.42 + 0.58 * l.aprop;
      const puja = (1 - l.aprop) * 0.46; // just per sota de la llàntia (2,16 m)
      l.cartell.scale.setScalar(k);
      l.cartell.position.y = 1.42 + puja;
      l.mentida.scale.setScalar(k);
      l.mentida.position.y = 1.3 + puja + (1 - k) * 0.12;
      // El far creix amb el batec del seu color. És l'únic que es belluga
      // d'un llit que és a seixanta metres, i per això es fa sempre.
      const e = l.joc.farEscala || 1;
      l.far.scale.setScalar(e);
      // La llàntia només s'eixampla, no s'allarga: estirant-la en Y es
      // desenganxava del casquet i quedava flotant.
      l.llantia.scale.set(e, 1, e);
      /* La crida d'entrar a la sala: mig segon de bassal obert. Es fa amb
         l'ESCALA i no amb l'opacitat perquè els materials del bassal els
         comparteixen tots els llits d'un color —el batec és una sola
         escriptura per color i per fotograma, i això és el que el fa
         barat—, i tocar l'opacitat aquí obriria els bassals de tot
         l'hospital alhora. */
      const crida = t - l.crida;
      if (crida >= 0 && crida < 0.5) l.bassal.scale.setScalar(1 + Math.sin((crida / 0.5) * Math.PI) * 0.8);
      else if (l.bassal.scale.x !== 1) l.bassal.scale.setScalar(1);

      /* Mentre algú toca la fitxa, el cartell es GRONXA: és l'altra meitat
         del gest i es veu de més lluny que l'ajupit mateix —un rètol de mig
         metre que es belluga a dos metres del terra travessa una sala; una
         persona arrupida darrere d'un llit, no sempre. Per això va AQUÍ, al
         costat del senyal, i no amb l'escenografia: el gronxar es queda
         fins als 85 m i l'ajupit es retira als 40. Compta tant si la toques
         tu (`accio`) com si la toca un company (`tocada`), que és el cas que
         de debò importa: és l'única manera que el jugador enxampi ningú. */
      const toquen = l.accio?.nom === 'fitxa' || l.tocada > t;
      /* El gronxar d'abans (±6° a mig cicle per segon) no es veia: semblava
         el ventilador. Ara el cartell es BELLUGA com un full que algú
         arrenca i torna a penjar, i el far parpelleja en blanc, que és un
         senyal que cap altra cosa del joc fa i que es veu a l'altra punta de
         la sala. No es crea res: el blanc és el mateix material de la marca
         de «mirat». */
      if (toquen) {
        l.cartell.rotation.z = Math.sin(t * 7) * 0.26;
        l.cartell.rotation.y = Math.sin(t * 3.5) * 0.5;
        const blanc = Math.sin(t * 16) > 0;
        const m = blanc ? materials.mirat : l.joc.far;
        if (l.far.material !== m) {
          l.far.material = m;
          l.llantia.material = m;
        }
        l.blanquejat = true;
      } else if (l.blanquejat) {
        l.blanquejat = false;
        l.cartell.rotation.z = 0;
        l.cartell.rotation.y = 0;
        l.far.material = l.joc.far;
        l.llantia.material = l.joc.far;
      }
      // El segell de FALSA respira: és l'única cosa del llit que és teva.
      if (l.mentida.visible) l.mentida.scale.setScalar(1 + Math.sin(t * 5) * 0.05);

      const aprop = d2 < DETALL;
      l.detall.visible = aprop;
      if (!aprop) continue;

      // Respiració del ferit: infla el pit en l'eix Z del cos, que estirat de
      // cara al sostre és cap amunt. Lenta: els sedats no panteixen.
      const u = l.pacient.userData;
      const b = Math.sin(t * l.ritme + l.f * 6.283);
      u.tors.scale.z = 1 + b * 0.07;
      u.tors.scale.x = 1 + b * 0.025;
      if (u.ulls) {
        // Els ulls, gairebé sempre tancats: és un ferit, no algú que descansa.
        const obert = ((t * 0.12 + l.f) % 1) < 0.06 ? 1 : 0.1;
        u.ulls[0].scale.y = obert;
        u.ulls[1].scale.y = obert;
      }
      if (l.accio) l.accio.anima(t);
    }

    for (const c of this.companys.values()) this.passeja(c, t, dt);
    this.animaComiats(t);
  }

  /**
   * Fa caminar un company cap on el joc diu que és. La cadència de les cames
   * surt dels metres recorreguts i no del rellotge: lligada al rellotge, el
   * pas patina quan el company va a poc a poc i es queda curt quan corre.
   */
  passeja(c, t, dt) {
    // Un company es dibuixa SEMPRE, sigui on sigui de la planta: abans
    // s'amagava a partir dels 85 m, i la boira ja se'n cuida de lluny. El
    // que no es veu a través d'una paret ho tapa la paret.
    if (c.fora) return;
    const d2 = this.seguit ? (c.x - this.jugador.x) ** 2 + (c.z - this.jugador.z) ** 2 : 0;

    const on = this.onDibuixa(c);
    const dx = on.x - c.x;
    const dz = on.z - c.z;
    const falta = Math.hypot(dx, dz);
    let avanca = 0;
    if (falta > SALT) {
      // Tan lluny no hi ha camí per fer: és algú que reapareix (una ronda
      // nova, o la primera notícia després d'una estona). Hi és i prou.
      c.x = on.x;
      c.z = on.z;
      c.grup.position.set(c.x, 0, c.z);
    } else if (falta > 0.005) {
      // El punt interpolat ja avança a la velocitat de debò; aquí només es
      // suavitza el poc que queda (una mostra que arriba tard, o el pas de
      // «quiet» a «caminant»), sense que mai sigui un salt. Ajupit o curant
      // també s'hi arriba —abans no es movia fins que s'aixecava i es
      // quedava fent la feina a cinc metres del llit—, però sense girar-se:
      // la postura ja l'ha encarat al llit.
      avanca = falta * Math.min(1, dt * 10);
      c.x += (dx / falta) * avanca;
      c.z += (dz / falta) * avanca;
      c.grup.position.set(c.x, c.grup.position.y, c.z);
      // Es gira només si camina de debò (més de mig metre per segon): els
      // últims centímetres de la suavitzada no han de fer voltar ningú.
      if (!c.accio && avanca > 0.5 * dt) {
        // El gir va darrere del camí i no clavat a ell: a les cantonades la
        // persona gira, no es capgira.
        const desti = Math.atan2(dx, dz);
        const diferencia = Math.atan2(Math.sin(desti - c.gir), Math.cos(desti - c.gir));
        c.gir += diferencia * Math.min(1, dt * 6);
        c.grup.rotation.y = c.gir;
      }
    }

    // El rètol: mida constant a la pantalla (creix amb la distància), i la
    // línia de què fa només de prop, que és fins on es dibuixa la postura.
    // Llegir «ajupit a la fitxa» a l'altra punta de l'hospital seria
    // regalar el traïdor; veure'l ajupit des de la porta de la sala, no.
    const dist = Math.sqrt(d2);
    const s = Math.min(26, Math.max(1.15, dist * 0.22));
    c.retol.sprite.scale.set(s, s * 0.3125, 1);
    pintaRetol(c.retol, c.nom || CARREC_ROL[c.rol] || c.rol, d2 < DETALL ? c.accio?.nom : null);
    // Ajupit, el rètol baixa amb ell: un rètol a dos metres sobre algú
    // arrupit diria «aquí hi ha algú dret».
    c.retol.sprite.position.y = c.accio?.nom === 'fitxa' ? 1.3 : 1.98;

    if (c.real) {
      // El model realista porta la seva pròpia animació i el seu LOD.
      c.real.actualitza(dt, { vel: avanca / Math.max(dt, 1e-3), dist: Math.sqrt(d2), accio: c.accio?.nom, viu: true });
      return;
    }

    if (d2 > DETALL) return; // de lluny es mou de lloc, però no de cames

    if (c.accio) {
      c.accio.anima(t);
      return;
    }
    c.recorregut += avanca;
    const j = c.juntes;
    if (c.anim) {
      // Amb Blender: quiet (el pes d'un peu a l'altre, la respiració) o la
      // caminada escrutada per la distància, que és el que fa que el pas no
      // patini quan la interpolació frena. El bot del cos ja va dins del
      // clip.
      if (avanca < 0.0005) {
        c.anim.fes('quiet');
        c.anim.avanca(dt);
      } else {
        c.anim.fes('camina', { fosa: 0.15 });
        c.anim.posa(c.recorregut / 1.56, dt);
      }
      c.grup.position.y = 0;
      return;
    }
    if (avanca < 0.0005) {
      // Aturat: les cames quietes i una respiració, que és el que treu cara
      // de maniquí a algú plantat al mig d'un passadís.
      const r = Math.sin(t * 0.95 + c.f * 6.283);
      j.tors.scale.z = 1 + r * 0.05;
      for (let i = 0; i < 2; i++) {
        j.potes[i].cuixa.rotation.x = 0;
        j.potes[i].canya.rotation.x = 0;
        j.bracs[i].rotation.x = -0.08;
      }
      return;
    }
    const fase = (c.recorregut / 0.78) * Math.PI;
    const sin = Math.sin(fase);
    for (const [i, pota] of j.potes.entries()) {
      const s = i ? sin : -sin;
      pota.cuixa.rotation.x = -s * 0.5;
      pota.canya.rotation.x = Math.max(0, s) * 0.75;
    }
    for (const [i, brac] of j.bracs.entries()) {
      brac.rotation.x = (i ? -sin : sin) * 0.32;
      j.avantbracs[i].rotation.x = -0.3;
    }
    c.grup.position.y = Math.abs(sin) * 0.028;
  }

  /* -------------------------------------------------------------- neteja */

  /**
   * Treu tots els llits i els companys de l'escena. No es destrueixen
   * geometries, materials ni textures: són compartits amb els llits que es
   * tornin a posar després (canvi de fase, partida nova) i alliberar-los
   * voldria dir tornar a dibuixar quatre canvas i recompilar els shaders per
   * res.
   */
  buida() {
    for (const l of this.llits.values()) this.escena.remove(l.grup);
    this.llits.clear();
    // Els comiats a mitges també se'n van: s'acaba la fase i ja no hi ha
    // ningú per veure'ls.
    for (const s of this.sortints) this.escena.remove(s.l.grup);
    this.sortints.length = 0;
    // I la sala s'oblida, perquè tornar a entrar-hi després d'una reunió ha
    // de tornar a notar-se.
    this.sala = undefined;
    for (const c of this.companys.values()) this.escena.remove(c.grup);
    this.companys.clear();
  }
}
