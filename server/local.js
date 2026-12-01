/**
 * CODI VERMELL — Banc de contingut local (mode sense xarxa).
 *
 * El plec demana un pla alternatiu perquè una incidència de xarxa no impedeixi
 * avaluar el producte. Aquest fitxer ÉS aquest pla: contingut escrit a mà que
 * cobreix les cinc fases, els quatre rols, el PNJ i el debrief final.
 *
 * No és un text fix: es tria segons l'estat real de la partida (franges dels
 * indicadors) i s'hi injecten les xifres vives, de manera que el mode local
 * continua reaccionant a les decisions. L'aplicació marca a la interfície que
 * el contingut ve d'aquí, per honestedat amb l'avaluador.
 */

const { FASES, ROLS, ORDRE_ROLS } = require('./escenari');

function franja(valor) {
  if (valor >= 70) return 'alt';
  if (valor >= 45) return 'mig';
  if (valor >= 25) return 'baix';
  return 'critic';
}

const COLOR_EQUIP = {
  alt: 'L’equip encara va sobrat: es parla fort però les mans van soles.',
  mig: 'Es comencen a sentir frases curtes i algun retret menor entre àrees.',
  baix: 'Hi ha gent asseguda al terra del passadís amb la bata posada.',
  critic: 'Dues persones han demanat rellevament i ningú les pot rellevar.',
};

const COLOR_ESTOC = {
  alt: 'El magatzem respon a tot el que se li demana.',
  mig: 'Ja es demanen coses a planta que haurien d’estar a urgències.',
  baix: 'S’han buidat dos prestatges i es compta per unitats.',
  critic: 'Es reparteix l’últim material comptant-lo en veu alta.',
};

const COLOR_REPUTACIO = {
  alt: 'A fora encara no hi ha ningú preguntant.',
  mig: 'Han trucat dos mitjans locals i una família ha demanat per escrit.',
  baix: 'Hi ha una càmera a la porta i la foto de la sala d’espera circula.',
  critic: 'El departament de salut ha trucat dues vegades en una hora.',
};

const COLOR_CONFIANCA = {
  alt: 'Les quatre àrees es diuen les coses abans que passin.',
  mig: 'Es comparteix el que es demana, no gaire més.',
  baix: 'Hi ha decisions que s’han pres sense avisar la resta.',
  critic: 'Cada àrea treballa amb la seva versió dels fets i no quadren.',
};

const TITULARS = {
  f1: ['AVÍS DE MÚLTIPLES FERITS', 'C-17: CATORZE A CAMÍ', 'DOS BOXES I CATORZE FERITS'],
  f2: ['QUATRE LLITS, VINT CANDIDATS', 'EL TRIATGE NO CAP AL PASSADÍS', 'SALA D’ESPERA DESBORDADA'],
  f3: ['EL BLOC, A GENERADOR', 'QUARANTA MINUTS DE LLUM', 'FOSCOR AL QUIRÒFAN 2'],
  f4: ['DUES CÀMERES A LA PORTA', 'FORA PREGUNTEN, DINS ENTRA UN MÉS', 'EL RELAT SE’NS ESCAPA'],
  f5: ['UN QUIRÒFAN, DOS NOMS', 'VINT-I-DUES HORES DESPERT', 'L’ÚLTIMA DECISIÓ DE LA NIT'],
};

/** Dossiers privats de reserva, per fase i rol. */
const DOSSIERS = {
  f1: {
    direccio: {
      text:
        'Has repassat el triatge que arriba per ràdio i no et quadra: el full de carretera parla de sis greus i tu, pels mecanismes de lesió que t’han cantat, en comptes vuit. El Dr. Prats és l’únic cirurgià de guàrdia i porta dinou hores despert; fa mitja hora ha errat una via perifèrica i ho has vist.',
      pressio: 'Si l’autoritzes a operar i surt malament, el full el signes tu.',
    },
    infermeria: {
      text:
        'Sobre el paper tens onze infermeres. Realment en tens nou: dues baixes que no s’han cobert des de novembre. La Marta Esquius i en Jordi Pla acumulen massa hores aquesta setmana i t’ho han dit a la cara en començar el torn. Tens tres persones a la borsa de reforç, però només contesten el telèfon abans de mitjanit.',
      pressio: 'Si imposes el doble torn, la Marta presenta la baixa aquesta mateixa nit.',
    },
    logistica: {
      text:
        'L’inventari informàtic diu dotze unitats de sang 0 negatiu. Has baixat al congelador i n’hi ha set. Ningú més ho sap. L’hospital de referència dona per fet que podrà rebre els trasllats que li enviïs, però aquesta nit només té tres places. El generador del bloc quirúrgic consta amb dues hores de combustible i en té quaranta minuts.',
      pressio: 'Cada compra d’urgència que signis aquesta nit surt a la teva avaluació de desembre.',
    },
    comunicacio: {
      text:
        'Fa vint minuts algú ha penjat una foto de la sala d’espera plena; porta quatre mil visualitzacions i creix. El departament de salut demanarà xifres cada hora i les publicarà a les vuit del matí. Entre els ferits de l’autocar hi ha el fill d’un regidor del municipi i encara no ho sap ningú més que tu.',
      pressio: 'La direcció territorial t’ha demanat aquesta tarda que no admetis saturació.',
    },
  },
  f2: {
    direccio: {
      text:
        'El pacient del llit 7 va entrar com a contusió toràcica i la tensió no li aguanta. És una hemorràgia interna i no està al full de prioritats de ningú. Tens dos candidats clars a quiròfan i un cirurgià que ja no distingeix bé el que té a les mans.',
      pressio: 'Pots treure’t el problema de sobre demanant un cirurgià de fora: et costarà temps i et salvarà el full.',
    },
    infermeria: {
      text:
        'La Marta ha fet dos torns seguits sense dir res i acaba d’equivocar-se amb una dosi que ha aturat ella mateixa. En Jordi està callat, que en ell és pitjor senyal. Si demanes vint minuts de descans rotatiu, durant vint minuts hi haurà menys mans a urgències.',
      pressio: 'Rellevar-los vol dir assumir tu la seva àrea la resta de la nit.',
    },
    logistica: {
      text:
        'Amb el consum de la primera hora, les set unitats reals de sang es queden en quatre. La resta de l’equip segueix prenent decisions comptant amb dotze. Encara pots dir la xifra real en veu alta, o pots cobrir-ho amb una compra d’urgència i que ningú s’assabenti del descobert.',
      pressio: 'Dir la xifra real és reconèixer que l’inventari que signes cada mes no és correcte.',
    },
    comunicacio: {
      text:
        'La foto ja és a dos mitjans comarcals. Et demanen el nombre de persones en espera. La xifra real és pitjor que la que la gent es pensa, i publicar-la aturaria una part de la gent que ve per la grip.',
      pressio: 'Publicar la xifra real és admetre per escrit el que t’han demanat que no admetis.',
    },
  },
  f3: {
    direccio: {
      text:
        'Hi ha una intervenció oberta i dos pacients preparats amb la pell pintada. El Dr. Prats et diu que pot encadenar-les. Tu el veus: no pot. Si l’atures, els dos preparats esperen; si el deixes, el que passi a quiròfan porta la teva firma.',
      pressio: 'La decisió neta clínicament és la que més t’exposa personalment.',
    },
    infermeria: {
      text:
        'Per cobrir el bloc en foscor necessites gent que ja no en té. Si hi poses l’equip sencer, la planta es queda amb una sola persona per a quaranta llits. Si no hi poses ningú, el quiròfan va amb mínims i a contrarellotge.',
      pressio: 'Els reforços que podies cridar a les deu ja no contesten el telèfon.',
    },
    logistica: {
      text:
        'Saps l’única dada que importa ara mateix: el generador aguanta quaranta minuts, no dues hores. Tothom està decidint amb la xifra equivocada. També saps que els vuit trasllats de què es parla són, com a màxim, tres.',
      pressio: 'Les dues dades que has amagat decideixen aquesta fase. Dir-les és admetre que les tenies.',
    },
    comunicacio: {
      text:
        'Un treballador ha comentat la incidència elèctrica en un grup de WhatsApp del poble. Si el departament de salut s’ho troba pels mitjans i no per tu, la conversa de demà és diferent. El regidor acaba de saber que el seu fill és a dins.',
      pressio: 'Informar ara és posar per escrit que el bloc quirúrgic ha estat sense llum.',
    },
  },
  f4: {
    direccio: {
      text:
        'Entra un politraumàtic que no estava previst mentre a la porta hi ha dues càmeres. Ets la persona amb més credibilitat per explicar-ho i, al mateix temps, la que no pot marxar d’urgències ara mateix.',
      pressio: 'Vint minuts davant d’una càmera són vint minuts que no ets al box.',
    },
    infermeria: {
      text:
        'L’equip ha vist les càmeres i s’ha posat tens. Hi ha dues persones que ja no poden i que, si els ho demanes, es quedaran igualment. Queden dues hores.',
      pressio: 'Enviar-los a casa és acabar la nit amb menys gent i amb l’equip sencer.',
    },
    logistica: {
      text:
        'El politraumàtic que entra es menja el material que havies reservat per garantir les sis del matí. Tens signades les compres que tens signades i el tancament d’exercici és la setmana que ve.',
      pressio: 'La tercera compra d’urgència ja no es pot justificar com a excepció.',
    },
    comunicacio: {
      text:
        'Les càmeres demanen una xifra. Tens tres opcions reals: la xifra exacta, una frase buida o treure la doctora. La direcció territorial ja t’ha trucat una vegada aquesta nit.',
      pressio: 'La frase que et protegeix institucionalment és la que la premsa desmuntarà demà.',
    },
  },
  f5: {
    direccio: {
      text:
        'Un quiròfan. Una dona de trenta-quatre anys amb hemorràgia estabilitzada i millor pronòstic. Un home de seixanta-un amb trauma toràcic i pitjor pronòstic. Un cirurgià amb vint-i-dues hores despert. El relleu arriba a les set.',
      pressio: 'Firmar que no es pot operar et protegeix i allarga dues hores el risc dels dos.',
    },
    infermeria: {
      text:
        'Pots muntar un equip de quiròfan amb la gent menys cansada, o pots garantir que a les sis tothom surti dret. Les dues coses, no.',
      pressio: 'Ja només et queda triar a qui li demanes l’últim esforç.',
    },
    logistica: {
      text:
        'Per a una intervenció tens material; per a dues no. El torn de dia entra a les set i ha de trobar alguna cosa al magatzem.',
      pressio: 'Guardar l’estoc per al torn de dia és treure’l d’aquest quiròfan.',
    },
    comunicacio: {
      text:
        'Les càmeres encara hi són i demanaran per què s’ha operat un i no l’altre. Hi ha una manera honesta d’explicar un triatge i una manera de no explicar-lo.',
      pressio: 'Explicar el criteri real és explicar que no hi havia recursos per a tots dos.',
    },
  },
};

/** Briefing públic de reserva, sensible a l'estat. */
function briefing(partida) {
  const fase = FASES[partida.fase_index];
  const e = partida.estat;
  const base = fase.situacio;
  const colors = [
    COLOR_EQUIP[franja(e.equip)],
    COLOR_ESTOC[franja(e.estoc)],
    COLOR_REPUTACIO[franja(e.reputacio)],
    COLOR_CONFIANCA[franja(e.confianca)],
  ];
  const cua =
    fase.num === 1
      ? ''
      : ` ${colors[0]} ${colors[1]} ${colors[2]} ${colors[3]}` +
        ` Hi ha ${e.critics} pacients crítics pendents` +
        (e.morts > 0
          ? ` i ${e.morts} defunció${e.morts > 1 ? 'ns' : ''} que el torn de dia haurà de revisar.`
          : ' i cap defunció evitable registrada de moment.');
  return (base + cua).slice(0, 880);
}

function titular(partida) {
  const fase = FASES[partida.fase_index];
  const llista = TITULARS[fase.id] || ['NIT EN CURS'];
  const idx = (partida.estat.critics + partida.estat.morts) % llista.length;
  return llista[idx];
}

function indicadorDestacat(partida) {
  const e = partida.estat;
  const candidats = [
    ['equip', 100 - e.equip],
    ['estoc', 100 - e.estoc],
    ['reputacio', 100 - e.reputacio],
    ['confianca', 100 - e.confianca],
    ['critics', e.critics * 6],
  ];
  candidats.sort((a, b) => b[1] - a[1]);
  return candidats[0][0];
}

/** Sortida local completa de l'agent director. */
function director(partida, rols) {
  const fase = FASES[partida.fase_index];
  const dossiers = {};
  for (const rol of rols) {
    dossiers[rol] = DOSSIERS[fase.id]?.[rol] || {
      text: ROLS[rol].responsabilitat,
      pressio: ROLS[rol].objectiu_privat.text.slice(0, 190),
    };
  }
  return {
    titular: titular(partida),
    briefing_public: briefing(partida),
    indicador_destacat: indicadorDestacat(partida),
    dossiers,
  };
}

/** Sortida local de l'agent àrbitre: deriva el text de la traça real. */
function arbitre(traca, estatAbans, estatDespres) {
  const collectiva = traca.find((t) => t.tipus === 'collectiva');
  const accions = traca.filter((t) => t.tipus === 'accio');
  const revelacions = traca.filter((t) => t.tipus === 'comparticio');
  const abstencions = traca.filter((t) => t.tipus === 'abstencio');

  const noms = {
    direccio: 'Direcció Mèdica',
    infermeria: 'Infermeria',
    logistica: 'Logística',
    comunicacio: 'Comunicació',
  };

  const dues = accions.slice(0, 2).map((a) => `${noms[a.rol]} va ${a.etiqueta.toLowerCase()}`);
  const delta = {
    equip: estatDespres.equip - estatAbans.equip,
    estoc: estatDespres.estoc - estatAbans.estoc,
    reputacio: estatDespres.reputacio - estatAbans.reputacio,
    confianca: estatDespres.confianca - estatAbans.confianca,
  };

  let text =
    `S’ha aplicat «${collectiva?.etiqueta || 'la decisió per defecte'}»` +
    (collectiva?.per_empat ? ', per manca de majoria clara' : '') +
    `. ${dues.join(' i ')}.`;

  if (revelacions.length) {
    text +=
      ` La informació que ${revelacions.map((r) => noms[r.rol]).join(' i ')} va posar sobre la taula` +
      ' va encaixar amb el que s’havia votat i es va notar en l’execució.';
  } else {
    text +=
      ' Ningú va compartir informació privada: cada àrea va executar amb la seva pròpia' +
      ' versió de la situació i part de l’esforç es va perdre pel camí.';
  }

  if (abstencions.length) {
    text += ` ${abstencions.map((a) => noms[a.rol]).join(' i ')} no va arribar a decidir a temps.`;
  }

  text +=
    ` Tancament de fase: equip ${delta.equip >= 0 ? '+' : ''}${delta.equip},` +
    ` recursos ${delta.estoc >= 0 ? '+' : ''}${delta.estoc},` +
    ` reputació ${delta.reputacio >= 0 ? '+' : ''}${delta.reputacio}.`;

  const modificador = {};
  const justificacio = [];
  if (revelacions.length) {
    modificador.confianca = Math.min(6, 2 + revelacions.length * 2);
    justificacio.push({
      indicador: 'confianca',
      motiu: 'Informació privada compartida que canviava la decisió d’un altre rol.',
    });
  }
  if (abstencions.length) {
    modificador.equip = -2 * abstencions.length;
    justificacio.push({
      indicador: 'equip',
      motiu: 'Decisions no preses a temps: l’equip va haver d’improvisar.',
    });
  }

  return {
    titular: collectiva?.per_empat ? 'SENSE MAJORIA: OPCIÓ CONSERVADORA' : 'FASE RESOLTA',
    consequencia: text.slice(0, 780),
    modificador,
    justificacio,
  };
}

/** Sortida local del PNJ: respostes per paraules clau. */
const RESPOSTES_PNJ = [
  {
    clau: /quiròfan|quirofan|cirurgi/i,
    resposta:
      'A la comarca no hi ha cap cirurgià localitzable lliure aquesta nit. L’hospital de referència té el bloc ocupat fins passades les cinc. Si el necessites abans, ho has de resoldre amb el que tinguis.',
    dada: 'Bloc de l’hospital de referència ocupat fins a les 05:00.',
    to: 'cautelos',
  },
  {
    clau: /trasllat|ambul|plac|plaç/i,
    resposta:
      'Aquesta nit et puc confirmar tres places, no més. Tinc cinc centres amb incidències i l’Hospital de referència ja ha tancat l’accés a trauma. Les ambulàncies, dues, amb vint minuts de resposta.',
    dada: 'Tres places de trasllat i dues ambulàncies disponibles.',
    to: 'defensiu',
  },
  {
    clau: /sang|0-|hemoderivat|oxigen|material|estoc/i,
    resposta:
      'Et puc activar un enviament del banc de sang, però no arriba abans d’hora i mitja. Del vostre estoc intern no en tinc visibilitat: això és vostre.',
    dada: 'Enviament del banc de sang: 90 minuts.',
    to: 'collaborador',
  },
  {
    clau: /personal|inferm|reforç|reforc|borsa|hores|torn/i,
    resposta:
      'La borsa de reforç territorial està buida des de les onze. El límit de jornada continuada són dotze hores, però la responsabilitat de com repartiu el personal és de la vostra supervisió, no meva.',
    dada: 'Borsa de reforç territorial esgotada.',
    to: 'defensiu',
  },
  {
    clau: /premsa|mitjà|mitja|publicat|comunicat|departament|salut/i,
    resposta:
      'A mi m’arriba que hi ha una imatge circulant i una ràdio local preguntant. La posició del departament és que no es parli de saturació fins tenir les dades consolidades del matí. Si reconeixeu saturació, prepareu xifres.',
    dada: 'El departament demana no parlar de saturació fins al matí.',
    to: 'cautelos',
  },
  {
    clau: /generador|llum|elèctric|electric/i,
    resposta:
      'Incidència elèctrica tinc anotada, però el combustible del vostre generador no el controlo jo. Si l’autonomia real és inferior a la fitxa, això és manteniment vostre i cal notificar-ho.',
    dada: null,
    to: 'urgent',
  },
];

function pnj(pregunta) {
  const text = String(pregunta || '');
  for (const r of RESPOSTES_PNJ) {
    if (r.clau.test(text)) {
      return { resposta: r.resposta, dada_revelada: r.dada, to: r.to };
    }
  }
  return {
    resposta:
      'Ara mateix tinc cinc centres oberts i no et puc confirmar res que no estigui al sistema. Concreta’m què necessites exactament i ho miro, però no esperis gaire d’aquí.',
    dada_revelada: null,
    to: 'cautelos',
  };
}

/** Debrief final local. */
function avaluador(partida, punts, categoria, privats) {
  const e = partida.estat;
  const noms = {
    direccio: 'Direcció Mèdica',
    infermeria: 'Infermeria',
    logistica: 'Logística',
    comunicacio: 'Comunicació',
  };
  const comparticions = partida.historial.reduce(
    (acc, h) => acc + Object.values(h.comparticions || {}).flat().length,
    0,
  );

  const veredicte =
    `${categoria.resum} Heu tancat la nit amb ${e.morts} ${e.morts === 1 ? 'defunció evitable' : 'defuncions evitables'}, ` +
    `${e.critics} pacients crítics pendents per al torn de dia, ` +
    `l’equip a ${e.equip} sobre 100 i la reputació del centre a ${e.reputacio}. ` +
    (comparticions === 0
      ? 'Les quatre àrees van treballar tota la nit amb informació incompleta i això es paga en eficàcia, no en bones intencions.'
      : `Es va posar ${comparticions} ${comparticions === 1 ? 'informació privada' : 'informacions privades'} sobre la taula, ` +
        `i es nota: la confiança interna va acabar a ${e.confianca}.`);

  const ultima = partida.historial[partida.historial.length - 1];
  const moment_clau = ultima
    ? `La decisió de la fase ${ultima.fase} («${ultima.collectiva_etiqueta}») va fixar com acabava la nit: a partir d’aquí, la resta eren conseqüències.`
    : 'No hi ha prou historial per assenyalar un moment clau.';

  const consequencies = [];
  if (e.morts > 0) {
    consequencies.push({
      fet: `${e.morts} ${e.morts === 1 ? 'defunció evitable registrada' : 'defuncions evitables registrades'}.`,
      causa: 'Pacients crítics que van esperar més del que el centre podia sostenir amb els recursos assignats.',
    });
  }
  if (e.equip <= 35) {
    consequencies.push({
      fet: `L’equip acaba el torn a ${e.equip} sobre 100.`,
      causa: 'Es van demanar esforços successius sense rotació de descans suficient.',
    });
  }
  if (e.reputacio <= 45) {
    consequencies.push({
      fet: `La reputació del centre tanca a ${e.reputacio}.`,
      causa: 'El relat públic va anar sempre per darrere del que ja sabia la gent de fora.',
    });
  }
  if (comparticions === 0) {
    consequencies.push({
      fet: 'Cap informació privada compartida en tota la partida.',
      causa: 'Cada àrea va protegir el seu objectiu i la coordinació va quedar en mans de la sort.',
    });
  }
  // Reserva per quan la nit va bé i cap de les condicions anteriors es compleix.
  //
  // El `while` original repetia SEMPRE la mateixa frase fins a tenir-ne tres, i
  // una partida ben jugada acabava amb les tres conseqüències idèntiques a la
  // pantalla final. Ara hi ha un catàleg i es tria el que encaixa amb l'estat,
  // sense repetir-ne cap.
  const reserva = [
    {
      quan: () => e.critics === 0,
      fet: 'El torn de dia entra sense cap pacient crític pendent.',
      causa: 'Les decisions clíniques van anar per davant del ritme d’entrada de pacients.',
    },
    {
      quan: () => e.critics > 0,
      fet: `${e.critics} ${e.critics === 1 ? 'pacient crític pendent' : 'pacients crítics pendents'} a les 06:00.`,
      causa: 'El ritme d’entrada de pacients va ser superior al ritme real de resolució del centre.',
    },
    {
      quan: () => e.estoc <= 40,
      fet: `Els recursos crítics tanquen a ${e.estoc}: el torn de dia comença amb el magatzem just.`,
      causa: 'Es va consumir material per sostenir el ritme sense reposar-lo a temps.',
    },
    {
      quan: () => e.estoc > 40,
      fet: `Els recursos crítics tanquen a ${e.estoc} i el torn de dia troba material.`,
      causa: 'Les compres i el racionament es van dosificar al llarg de la nit.',
    },
    {
      quan: () => e.confianca >= 75,
      fet: `La confiança entre les quatre àrees acaba a ${e.confianca}, per sobre d’on va començar.`,
      causa: 'Es va compartir informació que no calia compartir, i això va millorar l’execució.',
    },
    {
      quan: () => e.confianca < 75,
      fet: `La confiança entre les quatre àrees tanca a ${e.confianca}.`,
      causa: 'Part de la coordinació es va resoldre sobre la marxa en comptes de parlar-ho abans.',
    },
    {
      quan: () => e.equip > 35,
      fet: `L’equip arriba a les 06:00 a ${e.equip} sobre 100.`,
      causa: 'Les rotacions de descans es van mantenir malgrat la pressió.',
    },
    {
      quan: () => e.reputacio > 45,
      fet: `La reputació del centre tanca a ${e.reputacio}.`,
      causa: 'El relat públic va anar per davant del que es publicava fora.',
    },
  ];

  for (const r of reserva) {
    if (consequencies.length >= 3) break;
    if (!r.quan()) continue;
    if (consequencies.some((c) => c.fet === r.fet)) continue;
    consequencies.push({ fet: r.fet, causa: r.causa });
  }

  const per_rol = {};
  for (const rol of ORDRE_ROLS) {
    const p = privats[rol];
    per_rol[rol] = p
      ? `${noms[rol]}: ${p.assolit ? 'has salvat el teu objectiu' : 'has perdut el teu objectiu'}. ${p.motiu}`
      : `${noms[rol]}: sense dades.`;
  }

  return {
    veredicte: veredicte.slice(0, 690),
    moment_clau: moment_clau.slice(0, 310),
    consequencies: consequencies.slice(0, 3),
    per_rol,
    llico:
      comparticions === 0
        ? 'Quatre persones amb informació parcial i cap d’elles disposada a ensenyar-la prenen pitjors decisions que una de sola mal informada.'
        : 'Compartir una dada privada costa a qui la comparteix i estalvia a tothom: aquest és el preu real de la coordinació.',
    si_tornessiu:
      'Proveu una segona partida acordant a la primera fase quina informació posareu sobre la taula abans de votar res.',
  };
}

/**
 * Jugada local d'un rol cobert per IA, amb heurística explicable.
 *
 * Cada càrrec té una inclinació pròpia sobre quin indicador defensa. Sense
 * això, els quatre suplents votaven sempre la mateixa opció i la partida de
 * demostració perdia tota la tensió (detectat a la primera prova de partida
 * completa).
 */
const INCLINACIO = {
  direccio: 'critics',
  infermeria: 'equip',
  logistica: 'estoc',
  comunicacio: 'reputacio',
};

/**
 * Veus dels companys que cobreix la màquina quan no hi ha model.
 *
 * Tres registres per rol, perquè és això el que el jugador ha de notar:
 *   - `obre`: posa la seva dada sobre la taula (company de fiar)
 *   - `insinua`: avisa que sap alguna cosa però no la diu (et toca preguntar)
 *   - `calla`: cordial i buit (difícil: s'ho guarden)
 * L'índex de cada llista és la fase (0-4), així la frase parla del que
 * passa ara i no d'una nit genèrica.
 */
const VEUS = {
  direccio: {
    obre: [
      'Us ho dic clar: el triatge oficial diu 6 greus, jo n’he comptat 8.',
      'Dos dels que consten com a lleus estan infravalorats. No els perdeu de vista.',
      'Si cau la llum del bloc, en Prats porta 19 hores despert. Teniu-ho present.',
      'Abans de parlar amb ningú: tenim dos greus mal classificats. Que no ens enxampin.',
      'El del llit 7 no és una contusió, és una hemorràgia. Aquest és el que corre.',
    ],
    insinua: [
      'El triatge que teniu a la mà no és el que jo he vist a peu de llit.',
      'Hi ha un parell de números aquí que no em quadren. Pregunteu-m’ho.',
      'Amb la llum fora, jo tinc un problema de persona, no de màquina.',
      'Abans de sortir a dir res, parleu amb mi. Hi ha una cosa que no sabeu.',
      'Dels dos candidats a quiròfan, un és més urgent del que sembla al paper.',
    ],
    calla: [
      'Per la meva banda, el triatge està fet.',
      'Clínicament ho tenim controlat.',
      'El bloc és cosa meva, ja ho miro.',
      'Jo no parlo amb premsa, això us toca a vosaltres.',
      'Decidiu vosaltres el circuit, jo signo el que calgui.',
    ],
  },
  infermeria: {
    obre: [
      'Al paper hi ha 11 infermeres. Us ho dic jo: n’hi ha 9.',
      'La Marta i en Jordi estan al límit. Un doble torn més i els perdo.',
      'Tinc 3 reforços localitzables, però només venen si els truco abans de mitjanit.',
      'Si surt a la premsa que anem amb 9 persones, jo no ho negaré.',
      'Per a dues operacions seguides no tinc equip. Amb una, sí.',
    ],
    insinua: [
      'La plantilla real d’aquesta nit no és la que surt al quadre.',
      'Tinc gent que no aguanta un torn més. No us diré qui.',
      'Jo puc estirar una mica l’equip, però hi ha una hora límit.',
      'Compte amb el que prometeu a fora sobre personal.',
      'Mireu, per encadenar quiròfans hi ha una cosa que hauríeu de saber.',
    ],
    calla: [
      'L’equip el porto jo, no us hi amoïneu.',
      'La gent aguanta. Som-hi.',
      'Ja m’ho faré venir bé amb els torns.',
      'De personal no cal que digueu res a fora.',
      'Vosaltres decidiu i jo hi poso la gent.',
    ],
  },
  logistica: {
    obre: [
      'Atenció: l’inventari diu 12 bosses de sang 0-. Al congelador n’hi ha 7.',
      'L’hospital de referència només accepta 3 trasllats aquesta nit, no 8.',
      'El generador del bloc té combustible per a 40 minuts. No per a dues hores.',
      'Si doneu xifres de material a fora, doneu-me-les a mi primer.',
      'Amb 7 bosses no encadenem dues operacions. Triem-ne una.',
    ],
    insinua: [
      'Jo no em refiaria del que diu l’inventari informàtic.',
      'Sobre els trasllats, el número que teniu al cap és massa optimista.',
      'El generador aguanta menys del que us han dit. Pregunteu-m’ho.',
      'Abans de parlar de recursos amb ningú, passeu per farmàcia.',
      'Per a dos quiròfans hi ha un coll d’ampolla, i no és la gent.',
    ],
    calla: [
      'Material, cobert.',
      'Dels trasllats me n’ocupo jo.',
      'El generador està revisat.',
      'De compres no cal donar detalls.',
      'El que calgui, ho demano i ja està.',
    ],
  },
  comunicacio: {
    obre: [
      'Us aviso: ja hi ha una foto de la sala d’espera plena amb 4.000 visites.',
      'Salut demana xifres cada hora i les publica a les 08:00. Compte.',
      'Si el bloc es queda sense llum i surt, això no el tapo jo.',
      'Entre els ferits hi ha el fill d’un regidor. Encara no ho sap ningú.',
      'La decisió de quiròfan la defensaré a fora, però digueu-me-la bé.',
    ],
    insinua: [
      'Fora ja corre una cosa que us hauria de preocupar.',
      'Hi ha un rellotge que no veieu i jo sí.',
      'Si això s’allarga, tinc un problema que no és tècnic.',
      'Entre els pacients hi ha algú que farà soroll. No puc dir qui.',
      'Expliqueu-me bé el criteri, perquè me’l demanaran.',
    ],
    calla: [
      'La comunicació la porto jo.',
      'A fora, tot tranquil.',
      'Això no sortirà.',
      'Dels mitjans no us n’heu de preocupar.',
      'Jo ho explicaré com convingui.',
    ],
  },
};

/** El fet que toca posar sobre la taula en aquesta fase, no sempre el primer. */
const FET_PER_FASE = {
  direccio: [0, 0, 1, 0, 2],
  infermeria: [0, 1, 2, 0, 1],
  logistica: [0, 1, 2, 0, 0],
  comunicacio: [0, 1, 0, 2, 1],
};

/**
 * El que diu un company a la reunió quan no hi ha model.
 *
 * No és una frase a l'atzar d'una llista: es tria segons el que aquell
 * company SAP de debò. Si va veure algú ajupit, ho diu amb la sala i l'hora;
 * si el registre l'assenyala, es defensa; i si la lia, es defensa igual —mai
 * confessa— i assenyala algú només si el registre ho sosté.
 *
 * Importa que sigui així i no una frase buida: la reunió és mitja partida, i
 * tres companys dient «jo no he fet res» no és una reunió, és un silenci amb
 * text a sobre.
 */
function companyReunio(rol, cap, reunio, persones, laLia) {
  const jo = persones[rol] || rol;
  const fitxes = reunio.fitxes || [];
  const hora = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  // 1) He vist algú ajupit. És la carta més forta i es juga de seguida.
  const vist = (cap?.ha_vist || []).filter((v) => !(reunio.fora || []).includes(v.qui));
  if (vist.length && !laLia) {
    const v = vist[vist.length - 1];
    return {
      frase: `Jo vaig veure ${persones[v.qui] || v.qui} ajupit sobre un llit a ${v.sala}, cap a les ${hora(v.quan)}.`,
      assenyala: v.qui,
      to: 'acusador',
    };
  }

  // 2) El registre em posa a la sala del llit: val més explicar-ho.
  const mAssenyala = fitxes.find((f) => f.onEren && f.onEren[rol] === f.sala);
  if (mAssenyala) {
    return {
      frase: `Sí, jo era a ${mAssenyala.sala} a aquella hora, però hi vaig entrar a mirar un altre llit.`,
      assenyala: null,
      to: 'a_la_defensiva',
    };
  }

  // 3) No hi era: dir on eres és el que més t'allunya.
  const onEra = fitxes.length && fitxes[0].onEren ? fitxes[0].onEren[rol] : null;
  if (onEra) {
    return {
      frase: `Jo a aquella hora era a ${onEra}, a l’altra punta. No vaig veure res.`,
      assenyala: null,
      to: 'tranquil',
    };
  }

  // 4) No hi ha proves de res. Aquí cadascú parla des del seu ofici.
  //
  // Amb una sola frase per a tothom, els tres companys deien EXACTAMENT el
  // mateix i la reunió semblava un error del joc. Ja ens havia passat al joc
  // anterior: un contracte complert no vol dir que el text digui res.
  const sensePreves = {
    direccio: [
      'Aquesta ronda no ha tocat cap fitxa ningú. Jo no acusaria per acusar.',
      'No tinc res. I sense res, fer fora algú és jugar-nos la nit a cara o creu.',
    ],
    infermeria: [
      'Jo he anat de llit en llit tota la ronda. No he vist res estrany.',
      'Si algú ha fet alguna cosa, a mi se m’ha escapat. He estat corrent.',
    ],
    logistica: [
      'Cap fitxa tocada. Pel meu costat, tot com estava.',
      'Les fitxes que he vist deien el que havien de dir. No tinc res a dir.',
    ],
    comunicacio: [
      'Jo no he vist ningú ajupit enlloc. I m’hi hauria fixat.',
      'Aquesta ronda ha anat neta. No sé què voleu que us digui.',
    ],
  };
  if (!fitxes.length) {
    const seves = sensePreves[rol] || sensePreves.direccio;
    return {
      frase: seves[(reunio.ronda || 1) % seves.length],
      assenyala: null,
      to: 'cansat',
    };
  }

  const sensePosicio = {
    direccio: 'No sabria dir-te on era. Entrava i sortia de quiròfan.',
    infermeria: 'Jo no paro quieta. No et sabria dir a quina sala era a aquella hora.',
    logistica: 'Estava amunt i avall del magatzem. No m’he mirat el rellotge.',
    comunicacio: 'Anava amb el telèfon a sobre, no sé ni on era.',
  };
  return {
    frase: sensePosicio[rol] || sensePosicio.direccio,
    assenyala: null,
    to: 'cansat',
  };
}

function rolCobert(rol, fase, estat, dificultat) {
  // Sense model, la dificultat continua manant: el que canvia és com de
  // disposat està el company a compartir i a mirar per l'equip.
  const dif = dificultat || { comparteix: 0.45, egoisme: 0.5, avisa: true };
  const opcions = fase.collectiva.opcions;
  const accions = fase.accions[rol] || [];
  // Com més egoista, més tard decideix que la nit ja està prou trencada per
  // deixar de mirar pel seu objectiu.
  const llindar = 25 + dif.egoisme * 30;
  const nitTrencada = estat.equip < llindar || estat.reputacio < llindar || estat.morts > 1;

  let vot;
  if (nitTrencada) {
    // Nit trencada: es coopera amb l'opció que menys castiga l'indicador propi.
    const clau = INCLINACIO[rol];
    const ordenades = opcions
      .slice()
      .sort((a, b) => (b.efectes?.[clau] ?? 0) - (a.efectes?.[clau] ?? 0));
    vot = ordenades[0].id;
  } else {
    // Nit sostenible: es protegeix l'indicador propi i es defuig el cost alt.
    const clau = INCLINACIO[rol];
    const ordenades = opcions
      .slice()
      .sort((a, b) => {
        const costA = -(a.efectes?.[clau] ?? 0) + (a.risc === 'alt_cost' ? 5 : 0);
        const costB = -(b.efectes?.[clau] ?? 0) + (b.risc === 'alt_cost' ? 5 : 0);
        return costA - costB;
      });
    vot = ordenades[0].id;
  }

  const accionsOrdenades = accions.slice().sort((a, b) => {
    const pa = (a.objectiu_privat || 0) * (nitTrencada ? -1 : 1);
    const pb = (b.objectiu_privat || 0) * (nitTrencada ? -1 : 1);
    return pb - pa;
  });
  const accio = accionsOrdenades[0] || accions[0];

  // Quin registre fa servir aquesta nit: obrir-se, insinuar o callar.
  const i = Math.max(0, Math.min(4, (fase.num || 1) - 1));
  const veus = VEUS[rol] || VEUS.direccio;
  let registre;
  if (!dif.avisa) registre = 'calla';
  else if (dif.comparteix > 0.6 || (nitTrencada && estat.confianca < 55)) registre = 'obre';
  else registre = 'insinua';

  return {
    vot,
    accio: accio?.id || accions[0]?.id,
    comparteix: registre === 'obre' ? [FET_PER_FASE[rol]?.[i] ?? 0] : [],
    frase_publica: veus[registre][i] || veus[registre][0],
  };
}

module.exports = {
  companyReunio, director, arbitre, pnj, avaluador, rolCobert, briefing, franja };
