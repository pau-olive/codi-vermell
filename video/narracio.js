/**
 * Guió de narració del vídeo de demostració.
 *
 * Cada bloc es converteix en un fitxer d'àudio amb un sintetitzador de veu
 * neuronal (`edge-tts`, veu catalana `ca-ES-EnricNeural`) i la seva durada
 * real, mesurada amb ffprobe, marca quant ha de durar aquella escena del
 * vídeo. És a dir: **la veu mana sobre el muntatge**, no al contrari. Així el
 * vídeo no queda mai desquadrat quan es retoca una frase.
 *
 * `font` diu d'on surt la imatge d'aquest bloc:
 *
 *   { gravacio: 'marca' }  un tros de la partida gravada, a partir del
 *                          marcador que `grabar.js` ha escrit mentre jugava.
 *   { retol: 'nom' }       un cartell generat amb Chromium (`retols.js`).
 *                          És per a l'única cosa que no es pot ensenyar
 *                          jugant: els números de l'equilibri.
 *
 * Regles del text, que és un treball de classe i alhora una demostració:
 *   · Català, frases curtes, to de presentació tècnica.
 *   · No es llegeix el que ja es llegeix a pantalla: s'explica el PERQUÈ.
 *   · Cada bloc ha de deixar una decisió de disseny defensable.
 */

module.exports = [
  {
    id: '01-la-nit',
    font: { gravacio: 'cine-nit' },
    text:
      'Hospital comarcal, nit de desembre. Un autocar s’ha estavellat i entraran ferits tota la nit. ' +
      'Sou quatre caps de guàrdia i no vindrà ningú més: teniu una sola feina, que no se’n mori cap. ' +
      'Però un de vosaltres vol el contrari. Vol que se’n morin tres, i no ho sap ningú més que ell.',
  },
  {
    id: '02-la-fitxa',
    font: { gravacio: 'cine-fitxa' },
    text:
      'Tot el joc passa per un cartró de colors als peus del llit: la fitxa de triatge. ' +
      'Roig vol dir que es mor d’aquí a trenta-cinc segons, groc que pot esperar i verd que no és res. ' +
      'El que veu tothom és la fitxa, no el pacient, i totes comencen dient la veritat. ' +
      'Per què una fitxa i no un secret dins del cap d’algú? Perquè una fitxa canviada deixa rastre, ' +
      'i sense rastre la votació del final seria tirar-ho a sorts.',
  },
  {
    id: '03-hospital',
    font: { gravacio: 'hospital' },
    text:
      'La partida es juga en primera persona, caminant per un hospital de setanta metres amb set sales. ' +
      'La pantalla només porta dues coses: una fletxa cap al pacient que més importa ara mateix ' +
      'i l’únic número del joc, els morts que portes. ' +
      'El color de cada fitxa puja en una columna encesa per damunt dels llits, perquè has de poder ' +
      'triar a qui vas des de l’altra punta del passadís.',
  },
  {
    id: '04-mirar',
    font: { gravacio: 'mirar' },
    text:
      'Davant d’un llit pots fer tres coses. La primera és mirar-lo: li prens les constants seguint el batec ' +
      'i saps com està de debò. Això només ho veus tu, i és l’única manera de descobrir que una fitxa menteix. ' +
      'Val dos segons perquè és el gest que faràs vint vegades per nit, i el que es repeteix no pot ser car.',
  },
  {
    id: '05-curar',
    font: { gravacio: 'curar' },
    text:
      'La segona és curar-lo: tres passes, prémer i deixar anar al punt, i se’n va a casa. ' +
      'Val tres segons, i aquest número està mesurat. Amb més, la nit mata sola i qui la lia hi sobra; ' +
      'amb menys, hi ha mans per a tothom i tampoc cal enganyar ningú.',
  },
  {
    id: '06-el-gest',
    font: { gravacio: 'fitxa' },
    text:
      'I la tercera és el cor del joc: canviar-li la fitxa. Tries el color, el transcrius lletra per lletra ' +
      'sobre la cartolina i aguantes el segell fins que marca. ' +
      'Són tres segons llargs amb el cap cot, i mentre escrius no veus el passadís: ' +
      'un comptador et diu quanta estona portes d’esquena. ' +
      'Es podia haver resolt amb una barra que s’omple, però una barra de tres segons es mira de reüll, ' +
      'i això havia de fer por.',
  },
  {
    id: '07-et-veuen',
    font: { gravacio: 'cine-tres' },
    text:
      'Perquè qui passi, et veu. Tres segons ajupit sobre un llit són la imatge que et delata, ' +
      'i els companys que porta la màquina se’n recorden: si t’han vist, ho diuen a la reunió amb la sala i l’hora.',
  },
  {
    id: '08-reunio',
    font: { gravacio: 'reunio' },
    text:
      'En acabar cada ronda us reuniu. Damunt la taula hi ha el registre: quina fitxa es va canviar, a quina hora, ' +
      'de quin color a quin, i a quina sala era cadascú en aquell segon. Mai qui. ' +
      'El plànol no diu metres, diu sales, i aquí és on hi ha joc: si éreu dos al mateix lloc, és un contra un i s’ha de parlar. ' +
      'Calen dos vots per fer fora algú, i si us equivoqueu de persona la nit s’acaba allà mateix i la guanya ell.',
  },
  {
    id: '09-agents',
    font: { gravacio: 'reunio-xat' },
    text:
      'Els càrrecs que no agafa ningú els juga la màquina, i hi fan una feina de debò. ' +
      'Caminen per l’hospital, només veuen el que tenen a la vista i decideixen a quin llit van: ' +
      'és un agent clàssic de cerca, sense cap model de llenguatge, i per això respon en mil·lisegons i no necessita xarxa. ' +
      'El que sí que porta model és el company que parla a la reunió. ' +
      'El seu prompt es munta per capes, la resposta ha de validar contra un contracte de sortida, ' +
      'i si no valida o no hi ha xarxa cau a un banc de frases local i la reunió continua igual.',
  },
  {
    id: '10-equilibri',
    font: { retol: 'equilibri-1' },
    text:
      'Un joc d’aquests s’ha de mesurar, no opinar. A la primera versió, amb quatre companys de la màquina ' +
      'i zero sabotatge, qui la lia guanyava el noranta-vuit per cent de les nits sense moure un dit: ' +
      'la nit matava sola i ell hi era de decoració.',
  },
  {
    id: '11-equilibri',
    font: { retol: 'equilibri-2' },
    text:
      'Van caldre quatre canvis: més ferits que mans, companys que no ho veuen tot, ' +
      'el registre de posicions a salts en comptes de continu, i un preu per acusar malament. ' +
      'Ara sabotejar guanya el vint-i-vuit per cent de les nits i quedar-se quiet, el disset. ' +
      'Aquests onze punts són la mesura que importa: el que decideix ell canvia la partida.',
  },
  {
    id: '12-final',
    font: { gravacio: 'final' },
    text:
      'Al final es destapa qui la liava i què va tocar cadascú, amb l’hora i la sala. ' +
      'Tres rondes, deu minuts, i a la següent el culpable és un altre: el mateix hospital no es juga mai igual. ' +
      'Codi Vermell. Que no se’n mori cap.',
  },
];
