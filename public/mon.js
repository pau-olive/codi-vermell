/* ==========================================================================
   CODI VERMELL — el món
   --------------------------------------------------------------------------
   NOMÉS DADES: la planta de l'hospital, les portes i els objectes amb què es
   pot interactuar. Ni dibuixa ni calcula res: això ho fan `motor3d.js` (la
   part visual) i el servidor (les regles).

   Dues idees de disseny manen sobre tot el fitxer:

   1. La informació privada no es llegeix en un requadre: es DESCOBREIX.
      Logística obre el congelador i compta set bosses, no dotze. Infermeria
      mira el quadre de torns i hi veu nou noms, no onze. Cada rol només pot
      obrir el que és seu, i el que hi troba és exactament el que el motor
      dona per bo.

   2. Cada càrrec té la seva zona. L'hospital és prou gran perquè caminar-hi
      signifiqui alguna cosa: si vas a buscar una dada, no ets a la sala de
      coordinació votant.

   Planta: tres passadissos horitzontals i un de vertical, amb set sales.
   Eixos: X = est-oest, Z = nord-sud, Y = amunt. Unitats = metres.

        -34                  0                   34
         ┌───────────────────┬───────────────────┐   -32
         │   UCI             │   BLOC QUIRÚRGIC  │
         ├─────────┐  ┌──────┴──────┐  ┌─────────┤   -20
         │         PASSADÍS NORD              │       (H1)
         ├─────────┘  └──────┬──────┘  └─────────┤   -15
         │   URGÈNCIES       │  MAGATZEM         │
         ├─────────┐  ┌──────┴──────┐  ┌─────────┤    -2
         │         PASSADÍS CENTRAL           │       (H2)
         ├─────────┘  └──────┬──────┘  └─────────┤     2
         │ SALA DE COORD.    │  CONTROL INFERM.  │
         ├─────────┐  ┌──────┴──────┐  ┌─────────┤    15
         │         PASSADÍS SUD               │       (H3)
         ├─────────┘  └──────┬──────┘  └─────────┤    20
         │        ENTRADA I SALA D'ESPERA        │
         └───────────────────────────────────────┘    34
   ========================================================================== */

'use strict';

export const ALCADA = 3.6;
/** Mig ample dels passadissos. */
export const P = 2.6;

/** Eixos dels passadissos. */
export const EIXOS = { h1: -18, h2: 0, h3: 18, v: 0 };

export const PASSADISSOS = [
  { id: 'h1', nom: 'Passadís nord', x: [-34, 34], z: [EIXOS.h1 - P, EIXOS.h1 + P], terra: 0xb6c1c5 },
  { id: 'h2', nom: 'Passadís central', x: [-34, 34], z: [EIXOS.h2 - P, EIXOS.h2 + P], terra: 0xb6c1c5 },
  { id: 'h3', nom: 'Passadís sud', x: [-34, 34], z: [EIXOS.h3 - P, EIXOS.h3 + P], terra: 0xb6c1c5 },
  { id: 'v', nom: 'Passadís principal', x: [EIXOS.v - P, EIXOS.v + P], z: [-32, 34], terra: 0xbcc7cb },
];

/**
 * Sales. `portes` és la llista de portes cap als passadissos: cada una diu a
 * quina paret és (`nord`, `sud`, `est`, `oest`) i a quina coordenada.
 */
export const SALES = [
  {
    id: 'uci',
    nom: 'UCI',
    curt: 'UCI',
    color: 0x9b7bff,
    x: [-34, -P],
    z: [-32, EIXOS.h1 - P],
    portes: [{ paret: 'sud', a: -22 }, { paret: 'est', a: -26 }],
    terra: 0xb3aed2,
  },
  {
    id: 'quirofan',
    nom: 'BLOC QUIRÚRGIC',
    curt: 'QUIRÒFAN',
    color: 0x4db8ff,
    x: [P, 34],
    z: [-32, EIXOS.h1 - P],
    portes: [{ paret: 'sud', a: 22 }, { paret: 'oest', a: -26 }],
    terra: 0xa3c2d4,
  },
  {
    id: 'urgencies',
    nom: 'URGÈNCIES',
    curt: 'URGÈNCIES',
    color: 0xff4d5e,
    x: [-34, -P],
    z: [EIXOS.h1 + P, EIXOS.h2 - P],
    portes: [{ paret: 'nord', a: -22 }, { paret: 'sud', a: -22 }, { paret: 'est', a: -9 }],
    terra: 0xd2b6b1,
  },
  {
    id: 'magatzem',
    nom: 'MAGATZEM I FARMÀCIA',
    curt: 'MAGATZEM',
    color: 0xffd23f,
    x: [P, 34],
    z: [EIXOS.h1 + P, EIXOS.h2 - P],
    portes: [{ paret: 'nord', a: 22 }, { paret: 'sud', a: 22 }, { paret: 'oest', a: -9 }],
    terra: 0xcec7a0,
  },
  {
    id: 'coordinacio',
    nom: 'SALA DE COORDINACIÓ',
    curt: 'COORDINACIÓ',
    color: 0x3ddc97,
    x: [-34, -P],
    z: [EIXOS.h2 + P, EIXOS.h3 - P],
    portes: [{ paret: 'nord', a: -22 }, { paret: 'est', a: 9 }],
    terra: 0xa6c8ba,
  },
  {
    id: 'infermeria',
    nom: 'CONTROL D’INFERMERIA',
    curt: 'INFERMERIA',
    color: 0xff8a3d,
    x: [P, 34],
    z: [EIXOS.h2 + P, EIXOS.h3 - P],
    portes: [{ paret: 'nord', a: 22 }, { paret: 'oest', a: 9 }],
    terra: 0xd8bca6,
  },
  {
    id: 'entrada',
    nom: 'ENTRADA I SALA D’ESPERA',
    curt: 'ENTRADA',
    color: 0xdde8e4,
    x: [-34, 34],
    z: [EIXOS.h3 + P, 34],
    portes: [{ paret: 'nord', a: -22 }, { paret: 'nord', a: 0 }, { paret: 'nord', a: 22 }],
    terra: 0xc3c2ba,
  },
];

/**
 * Fletxes de senyalització pintades a terra als tres encreuaments. `gir`
 * segueix el mateix conveni que la mirada del motor —(−sin gir, −cos gir)—:
 * 0 és nord, π/2 oest, −π/2 est i π sud. Es posen en parelles perquè, des
 * del mig de l'encreuament, es vegi d'un cop què hi ha a cada banda.
 */
export const FLETXES = [
  { x: -4.2, z: EIXOS.h1 - 1.5, gir: Math.PI / 2, sala: 'uci' },
  { x: -4.2, z: EIXOS.h1 + 1.5, gir: Math.PI / 2, sala: 'urgencies' },
  { x: 4.2, z: EIXOS.h1 - 1.5, gir: -Math.PI / 2, sala: 'quirofan' },
  { x: 4.2, z: EIXOS.h1 + 1.5, gir: -Math.PI / 2, sala: 'magatzem' },
  { x: -4.2, z: EIXOS.h2 - 1.5, gir: Math.PI / 2, sala: 'urgencies' },
  { x: -4.2, z: EIXOS.h2 + 1.5, gir: Math.PI / 2, sala: 'coordinacio' },
  { x: 4.2, z: EIXOS.h2 - 1.5, gir: -Math.PI / 2, sala: 'magatzem' },
  { x: 4.2, z: EIXOS.h2 + 1.5, gir: -Math.PI / 2, sala: 'infermeria' },
  { x: -4.2, z: EIXOS.h3 - 1.5, gir: Math.PI / 2, sala: 'coordinacio' },
  { x: 4.2, z: EIXOS.h3 - 1.5, gir: -Math.PI / 2, sala: 'infermeria' },
  { x: -1.5, z: EIXOS.h3 + 1.6, gir: Math.PI, sala: 'entrada' },
  { x: 1.5, z: EIXOS.h3 + 1.6, gir: Math.PI, sala: 'entrada' },
];

/**
 * On apareix cada càrrec: DINS de la seva sala, a tres passes de la porta
 * que dona al passadís principal, i mirant cap als llits.
 *
 * Abans eren al fons de cada sala, d'esquena als llits i de cara a la paret
 * del fons: infermeria naixia a vint metres de la seva porta i el primer
 * ferit li quedava de mitjana a 42 m (53 en el cas que va veure en Pau). Des
 * d'aquí, la mitjana a qualsevol llit de l'hospital baixa a uns 36 m, que és
 * gairebé el mateix que naixent al mig de l'encreuament (34), però sense
 * perdre la sala: el tutorial i el menú diuen «comences a INFERMERIA», i la
 * gràcia de cada càrrec és que aquella sala és la seva.
 *
 * Cap d'aquests punts és damunt d'un llit, d'un moble, de la fulla d'una
 * porta oberta ni del camí de ningú: ho vigila `tests/mon.test.js`.
 */
export const INICI = {
  direccio: { x: -5.6, z: -9, gir: Math.PI * 0.5 },
  infermeria: { x: 5.6, z: 9, gir: -Math.PI * 0.5 },
  logistica: { x: 5.6, z: -9, gir: -Math.PI * 0.5 },
  comunicacio: { x: 2.5, z: 22.8, gir: Math.PI },
};

/**
 * Els llocs on hi pot haver un llit de la nit. Són els de `server/nit.js`
 * (allà manen; aquí és una còpia perquè el navegador no rep la llista fins
 * que hi entra un ferit). La prova `tests/mon.test.js` les compara.
 *
 * El mobiliari, la gent i els punts d'inici han de deixar lliure el voltant
 * de cadascun (`RESERVA_LLIT`) encara que ara no hi hagi ningú: un ferit hi
 * pot aparèixer en qualsevol moment.
 */
export const LLITS_NIT = {
  uci: [[-28, -27], [-21, -24], [-14, -28], [-8, -24], [-6, -29]],
  quirofan: [[8, -27], [16, -24], [24, -28], [30, -24], [20.6, -25]],
  urgencies: [[-28, -12], [-20, -6], [-13, -12], [-7, -6], [-16, -8.4], [-20, -10.4]],
  magatzem: [[8, -12], [14, -6], [24, -12], [30, -7], [15.6, -12.4], [6.6, -6.4]],
  coordinacio: [[-28, 5], [-21, 12], [-13, 6], [-7, 12], [-30, 11.6], [-6, 5.6]],
  infermeria: [[8, 5], [14, 12], [24, 6], [30, 12], [16.6, 5.6], [20.6, 11.6]],
  entrada: [[-24, 24], [-12, 27], [0, 24], [12, 27], [24, 24]],
};

/**
 * El tros de terra que cal deixar lliure al voltant d'un llit de la nit,
 * relatiu al centre del llit (capçal al nord). El llit fa 1 × 2,1 m i el pal
 * de la fitxa és a +1,22; als costats hi ha d'haver lloc per a qui mira o
 * cura (el company s'hi posa a 1 m) i als peus, per llegir la fitxa.
 */
export const RESERVA_LLIT = { x: [-1.5, 1.5], z: [-1.3, 2.5] };

/**
 * Objectes amb què es pot interactuar.
 *
 *   privat    — informació d'un rol. `fet` és l'índex del fet privat al
 *               servidor: el que es llegeix aquí i el que el motor dona per
 *               bo són la mateixa cosa.
 *   public    — qualsevol el pot llegir. Dona context, no avantatge.
 *   votacio   — la pissarra on es decideix la fase.
 *   accio     — on cada càrrec fa la seva acció.
 *   compartir — la taula on es posa la informació sobre la taula.
 *   telefon   — la trucada a la Central de Coordinació.
 *   estat     — el panell amb els indicadors de la nit.
 *   llest     — el botó de confirmar, a la sala de coordinació.
 *
 * `titular` i `dada` són el que es veu en gran a la targeta. El text llarg
 * va a `detall` i és d'una línia o dues: la pantalla ha de poder llegir-se
 * d'una ullada, no estudiar-se.
 */
export const OBJECTES = [
  /* ============================== URGÈNCIES — Direcció Mèdica */
  {
    id: 'triatge',
    tipus: 'privat',
    rol: 'direccio',
    fet: 0,
    nom: 'Taulell de triatge',
    icona: '◧',
    sala: 'urgencies',
    x: -8,
    z: -9,
    forma: 'taulell',
    titular: 'GREUS REALS',
    dada: '8',
    detall: 'El full de carretera en diu sis. Pels mecanismes de lesió, en comptes vuit.',
  },
  {
    id: 'llit7',
    tipus: 'privat',
    rol: 'direccio',
    fet: 2,
    nom: 'Llit 7',
    icona: '✚',
    sala: 'urgencies',
    x: -28,
    z: -13,
    forma: 'llit',
    titular: 'MAL DIAGNOSTICAT',
    dada: 'LLIT 7',
    detall: 'Va entrar com a contusió. És una hemorràgia interna i la tensió no aguanta.',
  },
  {
    id: 'boxes',
    tipus: 'public',
    nom: 'Boxes d’urgències',
    icona: '▤',
    sala: 'urgencies',
    x: -28,
    z: -6,
    forma: 'llit',
    titular: 'BOXES LLIURES',
    dada: '2',
    detall: 'La resta, ocupats.',
  },

  /* ============================== BLOC QUIRÚRGIC — Direcció */
  {
    id: 'quirofan1',
    tipus: 'accio',
    rol: 'direccio',
    nom: 'Quiròfan',
    icona: '◆',
    sala: 'quirofan',
    x: 14,
    z: -26,
    forma: 'taula-operacions',
    detall: 'Aquí decideixes què es fa amb els quiròfans aquesta fase.',
  },
  {
    id: 'prats',
    tipus: 'privat',
    rol: 'direccio',
    fet: 1,
    nom: 'Dr. Prats',
    icona: '☻',
    sala: 'quirofan',
    x: 26,
    z: -22,
    forma: 'persona',
    titular: 'HORES DESPERT',
    dada: '19',
    detall: 'Únic cirurgià de guàrdia. Fa mitja hora ha errat una via i ho has vist.',
  },
  {
    id: 'generador',
    tipus: 'privat',
    rol: 'logistica',
    fet: 2,
    nom: 'Generador d’emergència',
    icona: '⚡',
    sala: 'quirofan',
    x: 6,
    z: -30,
    forma: 'armari',
    titular: 'AUTONOMIA REAL',
    dada: '40 min',
    detall: 'A la fitxa hi diu dues hores. El comptador en diu quaranta minuts.',
  },

  /* ============================== UCI — ambient compartit */
  {
    id: 'uci-llits',
    tipus: 'public',
    nom: 'Llits d’UCI',
    icona: '▤',
    sala: 'uci',
    x: -24,
    z: -26,
    forma: 'llit',
    titular: 'UCI',
    dada: 'PLENA',
    detall: 'Sis llits, sis pacients. No n’hi ha cap de lliure per a aquesta nit.',
  },
  {
    id: 'uci-monitor',
    tipus: 'public',
    nom: 'Monitor central',
    icona: '◫',
    sala: 'uci',
    x: -10,
    z: -29,
    forma: 'terminal',
    titular: 'CONSTANTS',
    dada: 'ESTABLES',
    detall: 'De moment ningú d’UCI empitjora. De moment.',
  },

  /* ============================== MAGATZEM — Logística */
  {
    id: 'congelador',
    tipus: 'privat',
    rol: 'logistica',
    fet: 0,
    nom: 'Congelador de sang',
    icona: '❄',
    sala: 'magatzem',
    x: 28,
    z: -13,
    forma: 'armari',
    titular: 'SANG 0−',
    dada: '7',
    detall: 'L’inventari en diu dotze. Les has comptat una per una.',
  },
  {
    id: 'trasllats',
    tipus: 'privat',
    rol: 'logistica',
    fet: 1,
    nom: 'Fax de trasllats',
    icona: '◨',
    sala: 'magatzem',
    x: 8,
    z: -6,
    forma: 'taulell',
    titular: 'PLACES DE TRASLLAT',
    dada: '3',
    detall: 'Tothom dona per fet que en són vuit. L’hospital de referència en dona tres.',
  },
  {
    id: 'comandes',
    tipus: 'accio',
    rol: 'logistica',
    nom: 'Terminal de comandes',
    icona: '◫',
    sala: 'magatzem',
    x: 28,
    z: -6,
    forma: 'terminal',
    detall: 'Des d’aquí se signen les compres d’urgència.',
  },
  {
    id: 'prestatges',
    tipus: 'public',
    nom: 'Prestatges',
    icona: '▤',
    sala: 'magatzem',
    x: 16,
    z: -13,
    forma: 'prestatge',
    titular: 'PROPERA ENTREGA',
    dada: 'DILLUNS',
    detall: 'El que hi ha és el que hi ha.',
  },

  /* ============================== CONTROL D’INFERMERIA */
  {
    id: 'quadre-torns',
    tipus: 'privat',
    rol: 'infermeria',
    fet: 0,
    nom: 'Quadre de torns',
    icona: '◧',
    sala: 'infermeria',
    x: 8,
    z: 6,
    forma: 'panell',
    titular: 'INFERMERES AQUESTA NIT',
    dada: '9',
    detall: 'Sobre el paper n’hi ha onze. Dues baixes sense cobrir des de novembre.',
  },
  {
    id: 'sala-descans',
    tipus: 'privat',
    rol: 'infermeria',
    fet: 1,
    nom: 'Sala de descans',
    icona: '☻',
    sala: 'infermeria',
    x: 28,
    z: 6,
    forma: 'persona',
    titular: 'AL LÍMIT',
    dada: '2',
    detall: 'Esquius i Pla. Si els imposes un doble torn, la Marta presenta la baixa.',
  },
  {
    id: 'telefon-reforc',
    tipus: 'privat',
    rol: 'infermeria',
    fet: 2,
    nom: 'Borsa de reforç',
    icona: '☎',
    sala: 'infermeria',
    x: 28,
    z: 13,
    forma: 'panell',
    titular: 'REFORÇOS LOCALITZABLES',
    dada: '3',
    detall: 'Només contesten el telèfon abans de mitjanit.',
  },
  {
    id: 'control-infermeria',
    tipus: 'accio',
    rol: 'infermeria',
    nom: 'Control d’infermeria',
    icona: '◫',
    sala: 'infermeria',
    x: 8,
    z: 13,
    forma: 'taulell',
    detall: 'Des d’aquí es reparteix el personal.',
  },

  /* ============================== ENTRADA — Comunicació */
  {
    id: 'camares',
    tipus: 'privat',
    rol: 'comunicacio',
    fet: 0,
    nom: 'Les càmeres',
    icona: '☻',
    sala: 'entrada',
    x: 0,
    z: 32,
    forma: 'persona',
    titular: 'LA FOTO, A LA XARXA',
    dada: '4.000',
    detall: 'Visualitzacions de la sala d’espera plena. I pujant.',
  },
  {
    id: 'fax-salut',
    tipus: 'privat',
    rol: 'comunicacio',
    fet: 1,
    nom: 'Correu del departament',
    icona: '◨',
    sala: 'entrada',
    x: -26,
    z: 24,
    forma: 'terminal',
    titular: 'PUBLIQUEN LES XIFRES',
    dada: '08:00',
    detall: 'Et demanaran dades cada hora fins llavors.',
  },
  {
    id: 'llista-ferits',
    tipus: 'privat',
    rol: 'comunicacio',
    fet: 2,
    nom: 'Llista d’ingressats',
    icona: '◧',
    sala: 'entrada',
    x: 26,
    z: 24,
    forma: 'taulell',
    titular: 'UN NOM ET SONA',
    dada: 'REGIDOR',
    detall: 'Entre els ferits hi ha el fill d’un regidor. Encara no ho sap ningú més.',
  },
  {
    id: 'faristol',
    tipus: 'accio',
    rol: 'comunicacio',
    nom: 'Faristol de premsa',
    icona: '◆',
    sala: 'entrada',
    x: 0,
    z: 26,
    forma: 'faristol',
    detall: 'Des d’aquí es decideix què surt del centre.',
  },
  {
    id: 'sala-espera',
    tipus: 'public',
    nom: 'Sala d’espera',
    icona: '▤',
    sala: 'entrada',
    x: -14,
    z: 30,
    forma: 'prestatge',
    titular: 'ESPERANT',
    dada: '31',
    detall: 'Dues àvies amb oxigen portàtil, assegudes des de les nou.',
  },

  /* ============================== SALA DE COORDINACIÓ — de tothom */
  {
    id: 'pissarra',
    tipus: 'votacio',
    nom: 'Pissarra de decisions',
    icona: '◆',
    sala: 'coordinacio',
    x: -32,
    z: 9,
    forma: 'pissarra',
    detall: 'Es vota aquí. Guanya la majoria.',
  },
  {
    id: 'taula',
    tipus: 'compartir',
    nom: 'Taula de coordinació',
    icona: '▣',
    sala: 'coordinacio',
    x: -20,
    z: 9,
    forma: 'taula',
    detall: 'Posa-hi el que vulguis que sàpiga tothom. No es pot retirar.',
  },
  {
    id: 'telefon',
    tipus: 'telefon',
    nom: 'Telèfon exterior',
    icona: '☎',
    sala: 'coordinacio',
    x: -8,
    z: 13,
    forma: 'telefon',
    detall: 'Línia directa amb la Central de Coordinació Sanitària.',
  },
  {
    id: 'panell',
    tipus: 'estat',
    nom: 'Panell de la nit',
    icona: '◫',
    sala: 'coordinacio',
    x: -8,
    z: 5,
    forma: 'pissarra',
    detall: 'Els indicadors de l’hospital, en temps real.',
  },
  {
    id: 'confirmar',
    tipus: 'llest',
    nom: 'Confirmar i tancar la fase',
    icona: '✓',
    sala: 'coordinacio',
    x: -26,
    z: 13,
    forma: 'terminal',
    detall: 'Quan els quatre confirmin, la fase es resol.',
  },
  /* ======================= LES HABILITATS, una per càrrec ===================
   *
   * Cada càrrec té un lloc de l'hospital on pot fer una cosa que només ell
   * pot fer, un cop per nit. Són objectes com els altres: s'hi va caminant.
   */
  {
    id: 'hab_direccio',
    tipus: 'habilitat',
    rol: 'direccio',
    nom: 'Full de triatge',
    icona: '✚',
    sala: 'uci',
    x: -28,
    z: -26,
    forma: 'faristol',
    detall: 'Aquí pots tornar a passar llit per llit.',
  },
  {
    id: 'hab_infermeria',
    tipus: 'habilitat',
    rol: 'infermeria',
    nom: 'Telèfon de reforços',
    icona: '✆',
    sala: 'infermeria',
    x: 20,
    z: 12,
    forma: 'faristol',
    detall: 'La llista de les tres persones localitzables.',
  },
  {
    id: 'hab_logistica',
    tipus: 'habilitat',
    rol: 'logistica',
    nom: 'Armari de reserva',
    icona: '⊞',
    sala: 'magatzem',
    x: 20,
    z: -10,
    forma: 'armari',
    detall: 'Tancat amb clau. La clau la tens tu.',
  },
  {
    id: 'hab_comunicacio',
    tipus: 'habilitat',
    rol: 'comunicacio',
    nom: 'Faristol de premsa',
    icona: '◉',
    sala: 'coordinacio',
    x: -16,
    z: 5,
    forma: 'faristol',
    detall: 'Des d’aquí pots sortir tu a donar la cara.',
  },
];

/** Color de cada càrrec, en codi de triatge. */
export const COLORS_ROL = {
  direccio: 0xff4d5e,
  infermeria: 0xff8a3d,
  logistica: 0xffd23f,
  comunicacio: 0x3ddc97,
};

/** Objectes que un rol pot veure i fer servir. */
export function objectesDe(rol) {
  return OBJECTES.filter((o) => !o.rol || o.rol === rol);
}

/** Els objectes d'informació privada d'un rol, ordenats pel seu fet. */
export function privatsDe(rol) {
  return OBJECTES.filter((o) => o.tipus === 'privat' && o.rol === rol).sort((a, b) => a.fet - b.fet);
}

export function objecte(id) {
  return OBJECTES.find((o) => o.id === id) || null;
}

/** La sala que conté un punt, o el passadís, o null si és fora. */
export function zonaDe(x, z) {
  const sala = SALES.find((s) => x >= s.x[0] && x <= s.x[1] && z >= s.z[0] && z <= s.z[1]);
  if (sala) return sala;
  return PASSADISSOS.find((p) => x >= p.x[0] && x <= p.x[1] && z >= p.z[0] && z <= p.z[1]) || null;
}

/** Límits del mapa, per dibuixar el minimapa i el mapa gran. */
export const LIMITS = { x: [-34, 34], z: [-32, 34] };

/**
 * LA GENT DE L'HOSPITAL. Només dades: qui hi ha, de quin ofici, on i QUÈ HI
 * FA. Les figures i el moviment són de `personatges.js`.
 *
 *   ofici    — metge, infermer, zelador, pacient, periodista o familiar.
 *   postura  — què està fent. El catàleg és a `personatges.js`: `dret`,
 *              `creuat`, `recolzat`, `butxaques`, `mobil`, `carpeta`,
 *              `escriu`, `taulell`, `empeny`, `parla`, `mansMaluc`,
 *              `microfon`, `camera`, `assegut` i les seves variants
 *              (`-endavant`, `-enrere`, `-creuat`, `-mobil`, `-cafe`) i
 *              `estirat`. Qui camina només pot fer postures de braços.
 *   trets    — excepcions d'aparença: `gran` (cabell blanc i una mica més
 *              baix), `gorro` (gorro de quiròfan), `mascaretaAvall`.
 *   gir      — cap on mira, amb el mateix conveni que la resta del fitxer:
 *              0 nord, π/2 oest, −π/2 est, π sud. En un pacient estirat és
 *              cap on li van els peus, de manera que π vol dir capçal al nord.
 *   llit     — `false` quan el pacient s'estira en un llit que ja hi és
 *              (els llits interactius d'urgències i d'UCI); si no, se li posa
 *              un llit d'ambient a sota.
 *   ruta     — punts d'un recorregut que es fa d'anada i de tornada. Van tots
 *              per l'eix dels passadissos: cap tram creua una paret, i el
 *              passadís vertical s'atura abans de la porta de l'entrada
 *              perquè ningú hi passi a través.
 *
 * La postura es posa aquí i no es tria a l'atzar perquè és informació de
 * l'escena, no decoració: qui està recolzat ho ha d'estar a tocar d'una
 * paret, i qui empeny un carro ha de tenir el carro al davant (el posa
 * `mobiliari.js`, amb les mateixes coordenades).
 *
 * Les posicions estan triades per no caure damunt del mobiliari d'ambient ni
 * dels objectes interactius. Són fixes a propòsit: la gent ha de ser al
 * mateix lloc a cada partida, com el mobiliari.
 */
export const GENT = [
  /* ============================== UCI — sis llits, sis pacients */
  { ofici: 'pacient', postura: 'estirat', x: -27, z: -29.6, gir: Math.PI },
  { ofici: 'pacient', postura: 'estirat', x: -22.5, z: -29.6, gir: Math.PI, trets: { gran: true } },
  { ofici: 'pacient', postura: 'estirat', x: -18.5, z: -29.6, gir: Math.PI },
  { ofici: 'pacient', postura: 'estirat', x: -24, z: -26, gir: Math.PI },
  { ofici: 'infermer', postura: 'escriu', x: -20.5, z: -26.8, gir: 0 },

  /* ============================== URGÈNCIES — boxes plens */
  // Cap pacient d'ambient no pot ser al lloc d'un llit de la nit (allà hi
  // pot entrar un ferit) ni dins del pas d'una porta. Els de `llit: false`
  // s'estiraven sobre els llits interactius del joc vell, que a la nit no
  // hi són: suraven a vuitanta centímetres de terra.
  { ofici: 'pacient', postura: 'estirat', x: -17.5, z: -13.5, gir: Math.PI },
  { ofici: 'pacient', postura: 'estirat', x: -31.2, z: -13.5, gir: Math.PI },
  { ofici: 'pacient', postura: 'estirat', x: -28, z: -6, gir: Math.PI, trets: { gran: true } },
  { ofici: 'metge', postura: 'escriu', x: -24, z: -9, gir: -Math.PI / 2 },
  { ofici: 'infermer', postura: 'carpeta', x: -11, z: -5, gir: 0 },
  // A tocar del llit 7: el familiar que no se'n mou.
  { ofici: 'familiar', postura: 'creuat', x: -26.4, z: -14.6, gir: -Math.PI / 2 },

  /* ============================== BLOC QUIRÚRGIC */
  { ofici: 'infermer', postura: 'escriu', x: 27.5, z: -26.5, gir: Math.PI * 0.78, trets: { gorro: true } },
  { ofici: 'infermer', postura: 'taulell', x: 17, z: -29.5, gir: Math.PI, trets: { gorro: true } },
  { ofici: 'metge', postura: 'mansMaluc', x: 12, z: -29, gir: -Math.PI / 2, trets: { gorro: true } },

  /* ============================== MAGATZEM I FARMÀCIA */
  // Empeny el carro de cures que `mobiliari.js` posa just al seu davant.
  { ofici: 'zelador', postura: 'empeny', x: 16, z: -5, gir: -Math.PI / 2 },

  /* ============================== SALA DE COORDINACIÓ */
  { ofici: 'metge', postura: 'parla', x: -16, z: 12, gir: -Math.PI / 2 },
  { ofici: 'infermer', postura: 'creuat', x: -14.2, z: 12, gir: Math.PI / 2 },
  { ofici: 'infermer', postura: 'carpeta', x: -25.2, z: 7.8, gir: Math.PI },

  /* ============================== CONTROL D'INFERMERIA */
  { ofici: 'infermer', postura: 'escriu', x: 17.5, z: 13, gir: 0 },
  { ofici: 'infermer', postura: 'mobil', x: 21.5, z: 6, gir: Math.PI },

  /* ============================== ENTRADA — l'espera i la premsa */
  // Les dues àvies amb oxigen portàtil de què parla la sala d'espera: les
  // bombones són a `mobiliari.js`, al costat de la cadira de cadascuna.
  { ofici: 'familiar', postura: 'assegut', x: -9.4, z: 28.8, gir: 0, trets: { gran: true } },
  { ofici: 'familiar', postura: 'assegut-mobil', x: -7, z: 28.8, gir: 0 },
  { ofici: 'familiar', postura: 'assegut-endavant', x: -4.6, z: 28.8, gir: 0 },
  { ofici: 'familiar', postura: 'assegut-enrere', x: -9.4, z: 31.3, gir: 0, trets: { gran: true } },
  { ofici: 'familiar', postura: 'assegut-creuat', x: -7, z: 31.3, gir: 0 },
  { ofici: 'familiar', postura: 'assegut-mobil', x: -4.6, z: 31.3, gir: 0 },
  { ofici: 'familiar', postura: 'assegut-endavant', x: 6, z: 28.8, gir: 0 },
  { ofici: 'familiar', postura: 'assegut-creuat', x: 8.5, z: 28.8, gir: 0 },
  { ofici: 'familiar', postura: 'mobil', x: -16.5, z: 27, gir: -Math.PI / 2 },
  { ofici: 'familiar', postura: 'creuat', x: 12, z: 31, gir: 0 },
  // Recolzat a la paret de ponent de l'entrada, d'esquena i amb els peus
  // creuats: cap persona dreta aguanta dues hores sense tocar res.
  { ofici: 'familiar', postura: 'recolzat', x: -32.9, z: 27, gir: -Math.PI / 2 },
  { ofici: 'infermer', postura: 'taulell', x: -26.2, z: 30.6, gir: Math.PI / 2 },
  { ofici: 'periodista', postura: 'microfon', x: -4.5, z: 32.8, gir: 0 },
  { ofici: 'periodista', postura: 'camera', x: 4.5, z: 32.8, gir: 0 },
  { ofici: 'periodista', postura: 'mobil', x: 7.5, z: 31.5, gir: -0.4 },

  /* ============================== PASSADISSOS — personal que va i ve */
  { ofici: 'infermer', postura: 'carpeta', velocitat: 1.25, ruta: [[-31, EIXOS.h1 - 0.6], [29, EIXOS.h1 - 0.6]] },
  { ofici: 'zelador', velocitat: 1.0, ruta: [[29, EIXOS.h1 + 0.6], [-31, EIXOS.h1 + 0.6]] },
  { ofici: 'metge', postura: 'carpeta', velocitat: 1.3, ruta: [[-30, 0.9], [0.9, 0.9], [0.9, EIXOS.h1 + 1.2]] },
  { ofici: 'infermer', velocitat: 1.15, ruta: [[0.9, -28], [0.9, 16]] },
  { ofici: 'zelador', velocitat: 1.05, ruta: [[-30, EIXOS.h3 + 0.8], [30, EIXOS.h3 + 0.8]] },
  { ofici: 'infermer', postura: 'mobil', velocitat: 1.2, ruta: [[30, -0.9], [-30, -0.9]] },

  /* Ningú no travessa les sales. Hi havia tres rutes que creuaven UCI,
     coordinació i la sala d'espera en línia recta, i a la nit hi passaven
     per damunt dels llits on entren els ferits (i el jugador veia una
     infermera caminar a través d'un llit). Els passadissos ja tenen prou
     gent que va i ve. */
  // Qui fa la pausa: recolzat a la paret del passadís central, no al mig.
  { ofici: 'zelador', postura: 'recolzat', x: -14, z: -2.2, gir: Math.PI },

];
