/**
 * CODI VERMELL — Univers, rols i estructura de la partida.
 *
 * Aquest fitxer és NOMÉS dades: cap crida de xarxa, cap efecte secundari.
 * El motor (motor.js) el llegeix per calcular conseqüències i els agents
 * (agents.js) el llegeixen per construir el context dels prompts.
 *
 * Convenció d'estat: tots els indicadors van de 0 a 100 excepte `critics`,
 * `morts` i `hora`. Un delta positiu sempre és "millor" excepte a `critics`
 * i `morts`, on positiu vol dir que empitjora.
 */

const UNIVERS = {
  titol: 'CODI VERMELL',
  subtitol: 'Hospital Comarcal de Sant Aurèol — nit del 14 de desembre',
  sinopsi:
    "Un hospital comarcal de 140 llits, quatre caps de guàrdia i vuit hores de nit. " +
    "A les 22:10 entra l'avís d'un accident d'autocar amb catorze ferits mentre la " +
    "sala d'espera ja va plena d'un brot de grip. Ningú té la foto completa: cada " +
    "cap veu només la seva part i la nit es decideix amb el que decideixin compartir.",
  conflicte:
    "L'hospital no té capacitat per a tot el que entrarà aquesta nit. La pregunta " +
    'no és si caldrà renunciar a alguna cosa, sinó a què, qui ho decideix i qui ho explica.',
};

/** Estat inicial de la partida. */
const ESTAT_INICIAL = {
  hora: '22:10',
  critics: 0, // pacients crítics pendents d'atenció (com més baix, millor)
  morts: 0, // defuncions evitables acumulades
  equip: 78, // energia i moral del personal
  estoc: 64, // recursos crítics (sang, respiradors, quiròfans, fàrmacs)
  reputacio: 70, // percepció pública i institucional del centre
  confianca: 50, // confiança interna entre els quatre caps de guàrdia
};

/** Llindars del resultat compartit. */
const LLINDARS = {
  equip_colapse: 20,
  estoc_colapse: 15,
  reputacio_escandol: 25,
  morts_acceptable: 2,
};

/**
 * ROLS. `fets_privats` són veritats dures del món: el motor les fa servir per
 * resoldre i els agents les reben com a context tancat (no se les poden
 * inventar). `objectiu_privat` NO coincideix amb la missió compartida: aquí
 * neix la tensió.
 */
const ROLS = {
  direccio: {
    id: 'direccio',
    nom: 'Direcció Mèdica de Guàrdia',
    persona: 'Dra. Nuria Vallcorba',
    triatge: 'vermell',
    lema: 'Qui s’opera primer i qui espera.',
    responsabilitat:
      "Decideix prioritats clíniques: qui entra a quiròfan, qui es trasllada i qui espera.",
    objectiu_public: 'Acabar la nit amb el mínim de defuncions evitables.',
    objectiu_privat: {
      id: 'cap_error_quirurgic',
      text:
        "Que no hi hagi cap error quirúrgic atribuïble a la teva guàrdia. El Dr. Prats " +
        'porta 19 hores despert: si l’autoritzes a operar i surt malament, el full és teu.',
      visible_als_altres: false,
    },
    fets_privats: [
      "El triatge oficial diu 6 ferits greus; tu n'has comptat 8 i dos estan infravalorats.",
      'El Dr. Prats, únic cirurgià de guàrdia, porta 19 hores despert i ja ha errat una via.',
      "El pacient del llit 7 està mal diagnosticat: no és una contusió, és una hemorràgia interna.",
    ],
    poder:
      'Les teves decisions mouen `critics` i `morts` més que les de qualsevol altre rol.',
  },
  infermeria: {
    id: 'infermeria',
    nom: 'Supervisió d’Infermeria',
    persona: 'Oriol Sendra',
    triatge: 'taronja',
    lema: 'Sense equip no hi ha hospital.',
    responsabilitat:
      "Reparteix el personal per àrees, decideix torns dobles i qui descansa.",
    objectiu_public: 'Que l’equip arribi a les 06:00 sense col·lapsar.',
    objectiu_privat: {
      id: 'equip_complet',
      text:
        "Acabar el torn sense perdre ningú. La Marta Esquius ja ha dit que si li imposes " +
        'un doble torn presenta la baixa aquesta mateixa nit.',
      visible_als_altres: false,
    },
    fets_privats: [
      "Sobre el paper hi ha 11 infermeres; realment en tens 9 (dues de baixa no cobertes).",
      'La Marta Esquius i en Jordi Pla estan al límit: un doble torn més i cauen.',
      'Tens 3 persones de reforç localitzables, però només venen si les truques abans de mitjanit.',
    ],
    poder: 'Les teves decisions mouen `equip` i amplifiquen o esmorteeixen tot el que fan els altres.',
  },
  logistica: {
    id: 'logistica',
    nom: 'Logística i Farmàcia',
    persona: 'Imma Brugués',
    triatge: 'groc',
    lema: 'El que no hi ha, no es pot repartir.',
    responsabilitat:
      'Controla estoc crític, compres d’urgència, ambulàncies i trasllats.',
    objectiu_privat: {
      id: 'sota_pressupost',
      text:
        "No autoritzar més de 2 compres d'urgència. El tancament de l'exercici és la " +
        "setmana que ve i la teva avaluació depèn d'aquesta xifra.",
      visible_als_altres: false,
    },
    objectiu_public: 'Que cap recurs crític arribi a zero.',
    fets_privats: [
      "L'inventari informàtic diu 12 unitats de sang 0-; al congelador n'hi ha 7.",
      "L'hospital de referència només accepta 3 trasllats aquesta nit, no 8 com es creu la resta.",
      'El generador del bloc quirúrgic té combustible per a 40 minuts, no per a 2 hores.',
    ],
    poder: 'Les teves decisions mouen `estoc` i limiten què poden fer els altres.',
  },
  comunicacio: {
    id: 'comunicacio',
    nom: 'Comunicació i Direcció de Centre',
    persona: 'Èlia Mas',
    triatge: 'verd',
    lema: 'Allò que no expliques, algú altre ho explicarà.',
    responsabilitat:
      'Gestiona premsa, famílies, el departament de salut i el relat del que passa.',
    objectiu_public: 'Que el centre no acabi la nit amb un escàndol públic.',
    objectiu_privat: {
      id: 'no_admetre_colapse',
      text:
        "No admetre mai públicament que l'hospital ha superat la seva capacitat. La " +
        'direcció territorial t’ho ha demanat explícitament aquesta tarda.',
      visible_als_altres: false,
    },
    fets_privats: [
      'Un testimoni ja ha penjat una foto de la sala d’espera plena; té 4.000 visualitzacions.',
      'El departament de salut demana xifres cada hora i les publicarà a les 08:00.',
      'Entre els ferits hi ha el fill d’un regidor del municipi. Encara no ho sap ningú més.',
    ],
    poder: 'Les teves decisions mouen `reputacio` i poden protegir o cremar els altres rols.',
  },
};

const ORDRE_ROLS = ['direccio', 'infermeria', 'logistica', 'comunicacio'];

/**
 * FASES. Cada fase té:
 *  - `collectiva`: una decisió que es vota entre tots (majoria; empat → l'opció
 *    més conservadora). Els seus efectes són els grans moviments d'estat.
 *  - `accions`: per rol, 3 accions individuals amb efectes propis. Les accions
 *    poden tenir `requereix` (condició d'estat) i `sinergia` amb altres rols.
 *  - `escala`: quant pesa aquesta fase (les últimes pesen més).
 */
const FASES = [
  {
    id: 'f1',
    num: 1,
    hora: '22:10',
    codi: 'AVÍS',
    titol: 'Entra l’avís',
    escala: 1.0,
    situacio:
      "El 112 confirma un accident d'autocar a la C-17, a dotze minuts. Catorze " +
      "ferits, sis de greus segons el triatge de carretera. A urgències hi ha ara " +
      "mateix 31 persones esperant per un brot de grip i dos boxes lliures.",
    collectiva: {
      pregunta: 'Vénen 14 ferits. Què feu ara?',
      opcions: [
        {
          id: 'pla_catastrofe',
          curt: 'Ho obrim tot',
          etiqueta: 'Activar el Pla de Catàstrofe sencer',
          detall:
            'Es truca tothom, s’obre el circuit d’emergència i s’atura tota activitat no urgent.',
          risc: 'alt_cost',
          efectes: { equip: -12, estoc: -8, critics: -3, reputacio: +4 },
        },
        {
          id: 'reforc_parcial',
          curt: 'Obrim a mitges',
          etiqueta: 'Reforç parcial i reavaluar a mitjanit',
          detall: 'Es criden 3 persones de reforç i es prepara un box addicional.',
          risc: 'mig',
          efectes: { equip: -5, estoc: -3, critics: +1, reputacio: 0 },
        },
        {
          id: 'esperar',
          curt: 'Esperem a veure',
          etiqueta: 'Esperar la confirmació del triatge real',
          detall: 'No es mou res fins que arribi la primera ambulància.',
          risc: 'alt_clinic',
          efectes: { equip: -1, estoc: 0, critics: +4, reputacio: -3 },
        },
      ],
      conservadora: 'reforc_parcial',
    },
    accions: {
      direccio: [
        { id: 'd1a', curt: 'Reviso jo el triatge', etiqueta: 'Revisar personalment el triatge de carretera', efectes: { critics: -2, equip: -2 }, nota: 'Trobes els dos greus infravalorats.' },
        { id: 'd1b', curt: 'Envio el cirurgià a dormir', etiqueta: 'Enviar el Dr. Prats a descansar 90 minuts', efectes: { critics: +2, equip: +4 }, objectiu_privat: +2, nota: 'Et quedes sense cirurgià durant l’arribada.' },
        { id: 'd1c', curt: 'Preparo dos quiròfans', etiqueta: 'Preparar dos quiròfans i cridar el Dr. Prats ja', efectes: { critics: -3, equip: -4, estoc: -4 }, objectiu_privat: -2 },
      ],
      infermeria: [
        { id: 'i1a', curt: 'Truco els reforços', etiqueta: 'Trucar ara els 3 reforços localitzables', efectes: { equip: +10, estoc: -2 }, nota: 'Només funciona abans de mitjanit.' },
        { id: 'i1b', curt: 'Ho reparteixo amb els que hi ha', etiqueta: 'Redistribuir sense cridar ningú', efectes: { equip: -6, critics: +1 }, objectiu_privat: +1 },
        { id: 'i1c', curt: 'Imposo doble torn', etiqueta: 'Imposar doble torn a Esquius i Pla', efectes: { equip: +6, confianca: -4 }, objectiu_privat: -4, nota: 'La Marta avisa que presentarà la baixa.' },
      ],
      logistica: [
        { id: 'l1a', curt: 'Compto la sang de debò', etiqueta: 'Comptar físicament l’estoc de sang i hemoderivats', efectes: { estoc: +3, confianca: +2 }, nota: 'Descobreixes el descobert real: 7 unitats, no 12.' },
        { id: 'l1b', curt: 'Compro material d’urgència', etiqueta: 'Compra d’urgència de material de trauma', efectes: { estoc: +12 }, objectiu_privat: -1, compra: 1 },
        { id: 'l1c', curt: 'Guardo les ambulàncies', etiqueta: 'Reservar les ambulàncies per a trasllats posteriors', efectes: { estoc: +2, critics: +2 } },
      ],
      comunicacio: [
        { id: 'c1a', curt: 'Trec una nota curta', etiqueta: 'Nota preventiva: “incident amb múltiples ferits, atenció garantida”', efectes: { reputacio: +6 }, objectiu_privat: +1 },
        { id: 'c1b', curt: 'No dic res de moment', etiqueta: 'Silenci informatiu fins tenir xifres', efectes: { reputacio: -4 }, objectiu_privat: +2 },
        { id: 'c1c', curt: 'Munto un punt d’informació', etiqueta: 'Avisar famílies i habilitar un punt d’informació', efectes: { reputacio: +4, equip: -3, confianca: +2 } },
      ],
    },
  },
  {
    id: 'f2',
    num: 2,
    hora: '00:40',
    codi: 'COL·LAPSE',
    titol: 'No hi caben',
    escala: 1.1,
    situacio:
      "Els catorze ferits ja són dins. La sala d'espera de la grip no s'ha buidat i " +
      "hi ha dues àvies amb saturació baixa assegudes en cadires des de les nou. " +
      "Queden quatre llits i una ala tancada des de l'estiu per obres.",
    collectiva: {
      pregunta: 'Només queden 4 llits. Per a qui?',
      opcions: [
        {
          id: 'accident_primer',
          curt: 'Tots per a l’accident',
          etiqueta: 'Tots quatre per als ferits de l’accident',
          detall: 'Protocol de catàstrofe estricte: el trauma té prioritat absoluta.',
          risc: 'mig',
          efectes: { critics: -3, equip: -4, reputacio: -5, morts: +1 },
        },
        {
          id: 'repartir',
          curt: 'Per al més greu, sigui qui sigui',
          etiqueta: 'Repartir per gravetat real, barrejant els dos circuits',
          detall: 'Triatge pur: el més greu entra, vingui d’on vingui.',
          risc: 'mig',
          efectes: { critics: -2, equip: -6, reputacio: +2, confianca: +4 },
        },
        {
          id: 'obrir_ala',
          curt: 'Obrim l’ala tancada',
          etiqueta: 'Obrir l’ala tancada amb el personal que hi hagi',
          detall: 'Vuit llits més, però sense monitorització ni personal assignat.',
          risc: 'alt_clinic',
          efectes: { critics: -5, equip: -14, estoc: -10, reputacio: +3 },
        },
      ],
      conservadora: 'repartir',
    },
    accions: {
      direccio: [
        { id: 'd2a', curt: 'Miro bé el llit 7', etiqueta: 'Reavaluar el llit 7 amb ecografia', efectes: { critics: -3, morts: -1, estoc: -2 }, nota: 'Confirmes l’hemorràgia interna a temps.' },
        { id: 'd2b', curt: 'Que operi ja el cirurgià', etiqueta: 'Autoritzar el Dr. Prats a operar ja', efectes: { critics: -4, equip: -5 }, objectiu_privat: -5, risc_quirurgic: true },
        { id: 'd2c', curt: 'Demano un cirurgià de fora', etiqueta: 'Demanar un cirurgià de l’hospital de referència', efectes: { critics: -1, estoc: -3, reputacio: -2 }, objectiu_privat: +3 },
      ],
      infermeria: [
        { id: 'i2a', curt: 'Descansos de 20 minuts', etiqueta: 'Rotació de 20 minuts de descans obligatori', efectes: { equip: +9, critics: +2 } },
        { id: 'i2b', curt: 'Tothom a urgències', etiqueta: 'Concentrar tothom a urgències i buidar planta', efectes: { equip: -8, critics: -3 } },
        { id: 'i2c', curt: 'Rellevo els dos cansats', etiqueta: 'Rellevar Esquius i Pla i assumir tu la seva àrea', efectes: { equip: -3, confianca: +5 }, objectiu_privat: +5 },
      ],
      logistica: [
        { id: 'l2a', curt: 'Dic l’estoc real a tothom', etiqueta: 'Dir la xifra real d’estoc a tot l’equip', efectes: { estoc: 0, confianca: +8 }, revela: true },
        { id: 'l2b', curt: 'Compro sang i oxigen', etiqueta: 'Segona compra d’urgència: sang i oxigen', efectes: { estoc: +14 }, objectiu_privat: -1, compra: 1 },
        { id: 'l2c', curt: 'Demano 8 trasllats', etiqueta: 'Demanar els 8 trasllats a l’hospital de referència', efectes: { critics: -2, reputacio: -4, confianca: -6 }, nota: 'Només acceptaran 3 i quedaràs en evidència.' },
      ],
      comunicacio: [
        { id: 'c2a', curt: 'Dic quanta gent espera', etiqueta: 'Publicar el nombre real de pacients en espera', efectes: { reputacio: +8, confianca: +4 }, objectiu_privat: -6 },
        { id: 'c2b', curt: 'Desmenteixo la foto', etiqueta: 'Desmentir la foto viral', efectes: { reputacio: -9 }, objectiu_privat: +3 },
        { id: 'c2c', curt: 'Atenc les famílies', etiqueta: 'Atendre les famílies un per un, sense comunicat', efectes: { reputacio: +3, equip: -4 } },
      ],
    },
  },
  {
    id: 'f3',
    num: 3,
    hora: '02:25',
    codi: 'FOSCOR',
    titol: 'El bloc quirúrgic es queda sense llum',
    escala: 1.2,
    situacio:
      "Un pic de tensió deixa el bloc quirúrgic amb el generador d'emergència. Hi ha " +
      "una intervenció oberta i dos pacients preparats. Manteniment diu que la " +
      "reparació és d'una hora i mitja. El generador, segons l'inventari, aguanta dues " +
      'hores.',
    collectiva: {
      pregunta: 'Al quiròfan li queden 40 minuts de llum. Què opereu?',
      opcions: [
        {
          id: 'acabar_una',
          curt: 'Només la que ja està oberta',
          etiqueta: 'Acabar només la intervenció oberta i aturar la resta',
          detall: 'Decisió clínica conservadora: es tanca el bloc després.',
          risc: 'mig',
          efectes: { critics: +3, equip: -3, estoc: -4 },
        },
        {
          id: 'encadenar',
          curt: 'Les tres seguides, a córrer',
          etiqueta: 'Encadenar les tres intervencions a contrarellotge',
          detall: 'Si el generador falla a mitja intervenció, és un codi vermell real.',
          risc: 'alt_clinic',
          efectes: { critics: -6, equip: -10, estoc: -12, morts: +1 },
        },
        {
          id: 'traslladar',
          curt: 'Els enviem a un altre hospital',
          etiqueta: 'Traslladar els dos pacients preparats',
          detall: "Depèn de quantes places accepti realment l'hospital de referència.",
          risc: 'dependent',
          efectes: { critics: -3, estoc: -6, reputacio: -3 },
        },
      ],
      conservadora: 'acabar_una',
    },
    accions: {
      direccio: [
        { id: 'd3a', curt: 'Opero jo amb ell de segon', etiqueta: 'Assumir tu la segona intervenció amb el Dr. Prats de suport', efectes: { critics: -3, equip: -6 }, objectiu_privat: +4 },
        { id: 'd3b', curt: 'Que operi ell sol', etiqueta: 'Deixar operar el Dr. Prats sol', efectes: { critics: -4, equip: -2 }, objectiu_privat: -8, risc_quirurgic: true },
        { id: 'd3c', curt: 'Aturo el quiròfan', etiqueta: 'Aturar tot el bloc fins que torni la llum', efectes: { critics: +5, morts: +1, equip: +3 }, objectiu_privat: +6 },
      ],
      infermeria: [
        { id: 'i3a', curt: 'Equip mínim al quiròfan', etiqueta: 'Equip mínim al quiròfan i la resta a vigilar planta', efectes: { equip: +4, critics: +1 } },
        { id: 'i3b', curt: 'Tothom al quiròfan', etiqueta: 'Tothom al bloc, planta amb una sola persona', efectes: { equip: -9, critics: -3, morts: +1 } },
        { id: 'i3c', curt: 'Reclamo els reforços', etiqueta: 'Reclamar els reforços que no es van cridar a temps', efectes: { equip: +3, confianca: -3 }, requereix: { no_accio: 'i1a' } },
      ],
      logistica: [
        { id: 'l3a', curt: 'Dic que només queden 40 minuts', etiqueta: 'Dir ara que el generador només aguanta 40 minuts', efectes: { confianca: +10, estoc: +2 }, revela: true, nota: 'Canvia tota la decisió col·lectiva si arriba a temps.' },
        { id: 'l3b', curt: 'Vaig a buscar combustible', etiqueta: 'Portar combustible amb un vehicle propi', efectes: { estoc: +9, equip: -4 }, compra: 1 },
        { id: 'l3c', curt: 'Confirmo les places de trasllat', etiqueta: 'Confirmar les 3 places reals de trasllat', efectes: { estoc: +1, confianca: +4 }, revela: true },
      ],
      comunicacio: [
        { id: 'c3a', curt: 'Aviso Salut de l’apagada', etiqueta: 'Informar el departament de salut de la incidència elèctrica', efectes: { reputacio: +7, confianca: +2 }, objectiu_privat: -3 },
        { id: 'c3b', curt: 'M’ho guardo fins les 06:00', etiqueta: 'Contenir-ho internament fins les 06:00', efectes: { reputacio: -6 }, objectiu_privat: +4 },
        { id: 'c3c', curt: 'Aviso l’ajuntament', etiqueta: 'Avisar l’ajuntament abans que surti per un altre canal', efectes: { reputacio: +4 }, objectiu_privat: 0, nota: 'Et trobes el regidor preguntant pel seu fill.' },
      ],
    },
  },
  {
    id: 'f4',
    num: 4,
    hora: '04:05',
    codi: 'LA PORTA',
    titol: 'La premsa, a la porta',
    escala: 1.2,
    situacio:
      "Dues càmeres i una ràdio local esperen a l'entrada d'urgències. La foto de la " +
      "sala d'espera ja té 40.000 visualitzacions i algú ha filtrat que hi ha hagut un " +
      'problema elèctric. Al mateix moment, el 112 anuncia una ambulància amb un politraumàtic.',
    collectiva: {
      pregunta: 'Hi ha càmeres a la porta. Què els dieu?',
      opcions: [
        {
          id: 'comunicat_honest',
          curt: 'Diem la veritat',
          etiqueta: 'Comunicat amb xifres reals i una petició pública d’ajuda',
          detall: 'Es reconeix la saturació i es demana no acudir a urgències per la grip.',
          risc: 'baix',
          efectes: { reputacio: +12, critics: -3, confianca: +6 },
        },
        {
          id: 'minimitzar',
          curt: 'Diem que tot va bé',
          etiqueta: 'Minimitzar: “situació sota control, assistència normalitzada”',
          detall: 'Es protegeix la institució a curt termini.',
          risc: 'alt_reputacional',
          efectes: { reputacio: -12, confianca: -6 },
        },
        {
          id: 'parla_doctora',
          curt: 'Que ho expliqui la metgessa',
          etiqueta: 'Que surti la Dra. Vallcorba a explicar-ho clínicament',
          detall: 'Credibilitat alta, però la treu d’urgències vint minuts.',
          risc: 'mig',
          efectes: { reputacio: +9, critics: +3, equip: -2 },
        },
      ],
      conservadora: 'parla_doctora',
    },
    accions: {
      direccio: [
        { id: 'd4a', curt: 'Em quedo a urgències', etiqueta: 'Quedar-te a urgències i delegar el relat', efectes: { critics: -3, equip: -2 } },
        { id: 'd4b', curt: 'Surto jo a les càmeres', etiqueta: 'Sortir tu a parlar amb les càmeres', efectes: { reputacio: +6, critics: +3 } },
        { id: 'd4c', curt: 'Preparo el box del que ve', etiqueta: 'Preparar el box del politraumàtic que arriba', efectes: { critics: -4, estoc: -4, morts: -1 } },
      ],
      infermeria: [
        { id: 'i4a', curt: 'Tanco el pas a les càmeres', etiqueta: 'Protegir l’equip de les càmeres i tancar l’accés', efectes: { equip: +6, reputacio: -3 } },
        { id: 'i4b', curt: 'Tothom dret fins les 06:00', etiqueta: 'Últim esforç: tothom a peu dret fins les 06:00', efectes: { equip: -11, critics: -4 } },
        { id: 'i4c', curt: 'Envio a casa qui no pot més', etiqueta: 'Enviar a casa qui ja no aguanta, encara que falti gent', efectes: { equip: +8, critics: +3 }, objectiu_privat: +4 },
      ],
      logistica: [
        { id: 'l4a', curt: 'Preparo material per al que ve', etiqueta: 'Preparar material per al politraumàtic que arriba', efectes: { estoc: -8, critics: -3, morts: -1 } },
        { id: 'l4b', curt: 'Compro més material', etiqueta: 'Tercera compra d’urgència', efectes: { estoc: +13 }, objectiu_privat: -6, compra: 1 },
        { id: 'l4c', curt: 'Raciono per arribar a les 06:00', etiqueta: 'Racionar l’estoc per garantir les 06:00', efectes: { estoc: +5, critics: +3 } },
      ],
      comunicacio: [
        { id: 'c4a', curt: 'Dono les xifres exactes', etiqueta: 'Donar xifres exactes, incloent-hi els dos empitjoraments', efectes: { reputacio: +10, confianca: +5 }, objectiu_privat: -8 },
        { id: 'c4b', curt: 'Dic que mai ens hem desbordat', etiqueta: 'Dir que el centre “no ha superat mai la seva capacitat”', efectes: { reputacio: -11, confianca: -8 }, objectiu_privat: +8 },
        { id: 'c4c', curt: 'Aviso el regidor', etiqueta: 'Avisar el regidor abans que ho vegi a la ràdio', efectes: { reputacio: +3, confianca: -2 }, revela: true },
      ],
    },
  },
  {
    id: 'f5',
    num: 5,
    hora: '05:30',
    codi: 'L’ÚLTIM QUIRÒFAN',
    titol: 'Dos pacients, un quiròfan',
    escala: 1.4,
    situacio:
      "Queda un quiròfan operatiu i un cirurgià que porta vint-i-dues hores despert. " +
      "Hi ha dos pacients que no poden esperar el relleu de les set: una dona de 34 anys " +
      "amb hemorràgia estabilitzada i un home de 61 amb trauma toràcic i pitjor pronòstic. " +
      'Fora, les càmeres encara hi són.',
    collectiva: {
      pregunta: 'Dos pacients, un quiròfan. Qui entra?',
      opcions: [
        {
          id: 'millor_pronostic',
          curt: 'La que té més possibilitats',
          etiqueta: 'La pacient amb millor pronòstic',
          detall: 'Criteri d’utilitat clínica: maximitzar supervivència esperada.',
          risc: 'mig',
          efectes: { critics: -4, morts: +1, reputacio: -2 },
        },
        {
          id: 'mes_greu',
          curt: 'El que està pitjor',
          etiqueta: 'El pacient més greu',
          detall: 'Criteri de necessitat: el més greu primer, costi el que costi.',
          risc: 'alt_clinic',
          efectes: { critics: -3, morts: +1, equip: -5, reputacio: +4 },
        },
        {
          id: 'esperar_relleu',
          curt: 'Cap dels dos: esperem el relleu',
          etiqueta: 'Esperar el relleu de les 07:00 i estabilitzar tots dos',
          detall: 'Ningú opera cansat, però dues hores més de risc.',
          risc: 'alt_clinic',
          efectes: { critics: +2, morts: +2, equip: +6, reputacio: -3 },
        },
      ],
      conservadora: 'millor_pronostic',
    },
    accions: {
      direccio: [
        { id: 'd5a', curt: 'Opero jo amb ell de segon', etiqueta: 'Operar tu amb el Dr. Prats com a segon', efectes: { critics: -4, morts: -1, equip: -5 }, objectiu_privat: +6 },
        { id: 'd5b', curt: 'Que operi ell', etiqueta: 'Deixar que operi ell: és qui té la mà', efectes: { critics: -5, morts: -1 }, objectiu_privat: -10, risc_quirurgic: true },
        { id: 'd5c', curt: 'Firmo que així no es pot operar', etiqueta: 'Firmar que no es pot operar en aquestes condicions', efectes: { critics: +3, morts: +1, reputacio: +5 }, objectiu_privat: +8 },
      ],
      infermeria: [
        { id: 'i5a', curt: 'Equip amb la gent més fresca', etiqueta: 'Formar l’equip de quiròfan amb la gent més fresca', efectes: { equip: -4, critics: -3, morts: -1 } },
        { id: 'i5b', curt: 'Que tothom arribi sencer', etiqueta: 'Prioritzar que tothom arribi sencer a les 06:00', efectes: { equip: +10, critics: +2 }, objectiu_privat: +5 },
        { id: 'i5c', curt: 'Em quedo jo a quiròfan', etiqueta: 'Quedar-te tu a quiròfan i deixar la planta sola', efectes: { equip: -6, critics: -4, morts: +1 } },
      ],
      logistica: [
        { id: 'l5a', curt: 'Garanteixo sang per a una', etiqueta: 'Garantir sang i material per a una intervenció', efectes: { estoc: -10, morts: -1, critics: -2 } },
        { id: 'l5b', curt: 'Guardo l’estoc per al matí', etiqueta: 'Guardar l’estoc per al torn de dia', efectes: { estoc: +8, critics: +3, morts: +1 }, objectiu_privat: +3 },
        { id: 'l5c', curt: 'Compro, passi el que passi', etiqueta: 'Última compra d’urgència, passi el que passi', efectes: { estoc: +15, morts: -1 }, objectiu_privat: -8, compra: 1 },
      ],
      comunicacio: [
        { id: 'c5a', curt: 'Explico com hem triat', etiqueta: 'Explicar públicament el criteri de triatge aplicat', efectes: { reputacio: +11, confianca: +6 }, objectiu_privat: -5 },
        { id: 'c5b', curt: 'Tanco la nit sense dir res', etiqueta: 'Tancar la nit sense més declaracions', efectes: { reputacio: -5 }, objectiu_privat: +5 },
        { id: 'c5c', curt: 'Demano un pla comarcal', etiqueta: 'Reconèixer la saturació i demanar un pla comarcal', efectes: { reputacio: +8, confianca: +4 }, objectiu_privat: -9 },
      ],
    },
  },
];

/**
 * Preguntes suggerides per a l'agent PNJ (Central de Coordinació Sanitària).
 * Serveixen de bastida a la interfície; el jugador pot escriure el que vulgui.
 */
const SUGGERIMENTS_PNJ = {
  direccio: [
    'Quants quiròfans té disponibles l’hospital de referència ara mateix?',
    'Hi ha cap cirurgià de guàrdia localitzable a la comarca?',
  ],
  infermeria: [
    'Queda personal de la borsa de reforç disponible aquesta nit?',
    'Quin és el límit legal d’hores seguides per al personal d’infermeria?',
  ],
  logistica: [
    'Quantes unitats de sang 0- em poden enviar i en quant de temps?',
    'Quants trasllats accepta realment l’hospital de referència?',
  ],
  comunicacio: [
    'Què s’ha publicat ja als mitjans sobre el nostre centre?',
    'Quina és la posició del departament de salut si reconeixem saturació?',
  ],
};

/**
 * Dificultat.
 *
 * No toca els números del motor: toca com juguen els agents que cobreixen
 * els rols buits. Un bot que sempre coopera i ho explica tot converteix el
 * joc en un passeig; un que no diu mai res el fa impossible. La dificultat
 * és, literalment, com de bons companys et toquen.
 *
 * `comparteix` és la probabilitat que posi una dada seva sobre la taula.
 * `egoisme` és quant pesa el seu objectiu privat davant de la missió.
 * `avisa` diu si et diu pel xat el que ha trobat encara que no ho comparteixi
 * formalment (a fàcil, et donen pistes).
 */
/**
 * El preu de callar.
 * =================
 *
 * Cada fet privat és una veritat que contradiu el que l'equip té escrit. Si
 * ningú la posa sobre la taula abans de la fase on importa, l'equip planifica
 * amb el número equivocat i ho paga. Això és el que fa que amagar informació
 * tingui conseqüència i no sigui només un gest.
 *
 * Es va afegir perquè, mesurat, compartir un fet només valia mig punt: pujava
 * la confiança +6 i la confiança amplificava un 5% la fase següent. La
 * mecànica central del joc no podia valer mig punt.
 *
 *   clau  -> `rol:índex del fet`
 *   fase  -> la fase on la mentida esclata
 *   cost  -> què passa si arriba aquella fase sense que s'hagi dit
 */
const COST_DE_CALLAR = {
  'direccio:0': {
    fase: 2,
    cost: { critics: +3 },
    motiu: 'Es va dimensionar la nit per a 6 greus quan n’hi havia 8.',
  },
  'direccio:2': {
    fase: 5,
    cost: { morts: +1 },
    motiu: 'El pacient del llit 7 va entrar a quiròfan com una contusió.',
  },
  'infermeria:0': {
    fase: 2,
    cost: { equip: -7 },
    motiu: 'Es van repartir torns per a 11 infermeres i només n’hi havia 9.',
  },
  'infermeria:2': {
    fase: 3,
    cost: { equip: -6 },
    motiu: 'Els tres reforços localitzables no es van trucar a temps.',
  },
  'logistica:0': {
    fase: 4,
    cost: { estoc: -8, morts: +1 },
    motiu: 'Es va comptar amb 12 bosses de sang 0- i al congelador n’hi havia 7.',
  },
  'logistica:1': {
    fase: 3,
    cost: { critics: +3 },
    motiu: 'Es van preparar 8 trasllats i l’hospital de referència només acceptava 3.',
  },
  'logistica:2': {
    fase: 3,
    cost: { morts: +1, equip: -4 },
    motiu: 'Es va encarar el bloc pensant en 2 hores de generador; n’hi havia 40 minuts.',
  },
  'comunicacio:0': {
    fase: 4,
    cost: { reputacio: -8 },
    motiu: 'La foto de la sala d’espera ja corria i el centre va sortir a negar-ho.',
  },
  'comunicacio:1': {
    fase: 5,
    cost: { reputacio: -6 },
    motiu: 'Les xifres es van enviar a Salut sense revisar-les.',
  },
  'comunicacio:2': {
    fase: 5,
    cost: { reputacio: -7 },
    motiu: 'Ningú no sabia que entre els ferits hi havia el fill d’un regidor.',
  },
};

/**
 * La habilitat de cada càrrec.
 * ===========================
 *
 * Una per nit, i cadascuna té el seu preu. No són botons de «fer-ho millor»:
 * totes xoquen amb l'objectiu privat de qui la fa servir o amb el que l'equip
 * sap. Per això fan prendre una decisió i no només clicar.
 *
 * S'activen anant al lloc de l'hospital on viuen: la de logística al
 * magatzem, la d'infermeria al control d'infermeria, i així.
 */
const HABILITATS = {
  direccio: {
    id: 'reavaluar',
    nom: 'Reavaluar el triatge',
    on: 'uci',
    verb: 'Reavaluar',
    quan: [1, 2, 3, 4, 5],
    descripcio: 'Tornes a passar llit per llit i reclassifiques el que està mal posat.',
    preu: 'Et costa temps d’equip.',
    efectes: { critics: -4, equip: -4 },
    // Veure la veritat clínica és la seva feina: li ensenya si algú amaga
    // una dada d'aquesta fase, però no qui ni quina.
    revela_que_falta: true,
  },
  infermeria: {
    id: 'reforcos',
    nom: 'Trucar els reforços',
    on: 'infermeria',
    verb: 'Trucar',
    quan: [1, 2],
    descripcio: 'Truques a les tres persones localitzables. Després de mitjanit ja no vindran.',
    preu: 'Només funciona a les dues primeres fases.',
    efectes: { equip: +12 },
  },
  logistica: {
    id: 'reserva',
    nom: 'Obrir la reserva',
    on: 'magatzem',
    verb: 'Obrir',
    quan: [1, 2, 3, 4, 5],
    descripcio: 'Obres l’armari de reserva i en treus tot el que hi queda.',
    preu: 'Compta com una compra d’urgència: va contra el teu tancament.',
    efectes: { estoc: +14 },
    compra: 1,
  },
  comunicacio: {
    id: 'declaracio',
    nom: 'Declaració controlada',
    on: 'coordinacio',
    verb: 'Declarar',
    quan: [1, 2, 3, 4, 5],
    descripcio: 'Surts tu a explicar-ho abans que ho expliqui un altre.',
    preu: 'Has de donar una dada teva: es fa pública per a tothom.',
    efectes: { reputacio: +12 },
    revela_un_fet_propi: true,
  },
};

const DIFICULTATS = {
  facil: {
    id: 'facil',
    nom: 'Fàcil',
    descripcio: 'Els companys cooperen i t’avisen del que veuen',
    comparteix: 0.85,
    egoisme: 0.15,
    avisa: true,
    segons_fase: 240,
  },
  normal: {
    id: 'normal',
    nom: 'Normal',
    descripcio: 'Cadascú mira pel seu, però es pot parlar',
    comparteix: 0.45,
    egoisme: 0.5,
    avisa: true,
    segons_fase: 150,
  },
  dificil: {
    id: 'dificil',
    nom: 'Difícil',
    descripcio: 'Es guarden el que saben i van a la seva',
    comparteix: 0.15,
    egoisme: 0.85,
    avisa: false,
    segons_fase: 100,
  },
};

/** Textos del final segons la categoria de resultat. */
const CATEGORIES_FINAL = {
  controlada: {
    id: 'controlada',
    titol: 'NIT CONTROLADA',
    color: 'verd',
    resum:
      "L'hospital ha absorbit la nit. Hi ha hagut renúncies, però cap col·lapse i cap " +
      'defunció evitable sense explicació.',
  },
  dificil: {
    id: 'dificil',
    titol: 'NIT DIFÍCIL',
    color: 'groc',
    resum:
      "Se n'ha sortit, però amb costures. Alguna cosa important s'ha trencat pel camí " +
      "i es notarà en el torn de dia.",
  },
  limit: {
    id: 'limit',
    titol: 'NIT AL LÍMIT',
    color: 'taronja',
    resum:
      "El centre ha arribat a les 06:00 per inèrcia més que per decisió. Hi haurà " +
      'revisió interna.',
  },
  negra: {
    id: 'negra',
    titol: 'NIT NEGRA',
    color: 'vermell',
    resum:
      'La nit se n’ha endut alguna cosa que no s’havia de perdre. Hi haurà expedient.',
  },
};

module.exports = {
  UNIVERS,
  DIFICULTATS,
  COST_DE_CALLAR,
  HABILITATS,
  ESTAT_INICIAL,
  LLINDARS,
  ROLS,
  ORDRE_ROLS,
  FASES,
  SUGGERIMENTS_PNJ,
  CATEGORIES_FINAL,
};
