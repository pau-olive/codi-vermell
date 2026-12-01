/* ==========================================================================
   CODI VERMELL — situacions de nit
   --------------------------------------------------------------------------
   Esdeveniments aleatoris d'una nit. Aquest fitxer és NOMÉS DADES + quatre
   funcions pures (sense DOM, sense xarxa): el servidor les pot importar per
   triar i aplicar efectes, i el client per mostrar el text i arrencar el
   minijoc (`minijoc(id, arrel, opcions)` de minijocs.js).

   Una situació:
     id          clau única
     nom, text   català, per a la pantalla
     minNit/maxNit  nits (1..4) on pot sortir
     pes         probabilitat relativa dins el sorteig
     minijocs    [{ id, rols? }]  què s'ha de jugar (ids del CATALEG)
     qui         'un' (el primer que hi arribi) | 'parella' (dos jugadors; si només
                 n'hi ha un, el minijoc fa servir el bot) | 'tots'
     exit / fracas   efectes en forma de dades, veure EFECTES
   ========================================================================== */

/** Claus d'efecte permeses (els valors són números; +/-). */
export const EFECTES = {
  temps: 'segons afegits (+) o trets (−) al rellotge de la nit',
  ferits: 'ferits nous que arriben',
  zombis: 'zombis nous que apareixen',
  municio: 'bales afegides a les pistoles de terra',
  curats: 'pacients que es donen per salvats d\'entrada',
  vidaPacients: 'segons de vida afegits (+) o trets (−) a cada ferit',
  soroll: '0..1: com d\'atrets queden els zombis cap a la sala de la situació',
  llumsApagats: 'segons de foscor (el client amaga la llum)',
  portesBloquejades: 'portes que queden tancades un temps',
  cura: 'multiplicador de la velocitat de curar (1 = igual)',
};

const S = (id, nom, minNit, maxNit, pes, text, minijocs, qui, exit, fracas) =>
  ({ id, nom, minNit, maxNit, pes, text, minijocs, qui, exit, fracas });

export const LLISTA = [
  S('apagada', 'Apagada general', 1, 4, 10, 'Salten els ploms i tot queda a les fosques. Algú ha de tornar a pujar el quadre elèctric.',
    [{ id: 'quadre' }], 'un', { llumsApagats: -20 }, { llumsApagats: 45, soroll: 0.3 }),
  S('generador-baix', 'El generador s\'ha calat', 1, 4, 8, 'El generador de reserva tussa i s\'atura. Sense ell, els respiradors deixaran de funcionar.',
    [{ id: 'generador' }], 'un', { vidaPacients: 10 }, { vidaPacients: -10, llumsApagats: 20 }),
  S('ferit-critic', 'Ferit crític a urgències', 1, 4, 12, 'Un home arriba sense pols. Cal reanimar-lo entre dos mentre la resta aguanta.',
    [{ id: 'reanimacio' }], 'parella', { curats: 1 }, { zombis: 0, vidaPacients: -8 }),
  S('sala-infectada', 'Sala infectada', 2, 4, 9, 'Hi ha infectats entre els ingressats. Cal analitzar les mostres per saber quin és abans que mossegui.',
    [{ id: 'analisi' }], 'un', { zombis: -1 }, { zombis: 1, soroll: 0.4 }),
  S('ambulancia-ferit', 'Ambulància amb un ferit', 1, 3, 10, 'Una ambulància arriba a la porta amb un ferit a la camilla. Cal portar-lo dins entre dos sense ensopegar.',
    [{ id: 'camilla' }], 'parella', { ferits: 1, curats: 1 }, { ferits: 1, temps: -10 }),
  S('porta-encallada', 'Porta encallada', 1, 4, 8, 'La porta d\'una sala no s\'obre. El codi s\'ha de dictar des de fora i picar-lo a dins.',
    [{ id: 'porta-simbols' }], 'parella', { temps: 15 }, { portesBloquejades: 1, temps: -15 }),
  S('falta-medicina', 'Falta una medicina', 1, 4, 10, 'La nevera de medicines és buida. Cal trobar el fàrmac exacte a la farmaciola de reserva.',
    [{ id: 'farmaciola' }], 'un', { cura: 1.2 }, { cura: 0.8 }),
  S('alarma-intrusos', 'Alarma de l\'ala nord', 2, 4, 8, 'Sona una alarma: algú ha forçat l\'ala nord. Si no es desactiva atraurà tots els zombis.',
    [{ id: 'bomba' }], 'parella', { soroll: -0.2 }, { soroll: 0.6, zombis: 1 }),
  S('radio-avis', 'Radio que avisa', 1, 4, 9, 'Una emissora d\'emergència crepita a la ràdio. Si la sintonitzeu us dirà d\'on vénen els pròxims ferits.',
    [{ id: 'radio' }], 'un', { temps: 10, municio: 2 }, {}),
  S('finestra-trencada', 'Finestra trencada', 2, 4, 10, 'Els zombis han trencat una finestra de la planta baixa. Cal barricar-la entre dos abans que entrin.',
    [{ id: 'barricada-doble' }], 'parella', { zombis: -1 }, { zombis: 2, soroll: 0.5 }),
  S('barricada-urgencies', 'Barricar urgències', 2, 4, 9, 'La porta d\'urgències cedeix. Un sol jugador pot reforçar-la clavant taulons.',
    [{ id: 'barricada' }], 'un', { zombis: -1 }, { zombis: 1 }),
  S('hemorragia', 'Hemorràgia al quiròfan', 1, 4, 8, 'Un pacient sagna d\'una ferida profunda. Cal tancar-la amb punts abans que perdi massa sang.',
    [{ id: 'sutura' }], 'un', { curats: 1 }, { vidaPacients: -15 }),
  S('fragments', 'Fragments d\'os', 2, 4, 7, 'Un ferit té esquirles d\'os a la cama. Un llegeix la radiografia i l\'altre opera amb les pinces.',
    [{ id: 'quirofan' }], 'parella', { curats: 1, cura: 1.1 }, { vidaPacients: -12 }),
  S('triatge-massiu', 'Arriben tots de cop', 1, 4, 12, 'Tres ferits entren alhora. Cal triar qui passa primer.',
    [{ id: 'triatge' }], 'un', { curats: 1 }, { vidaPacients: -10 }),
  S('armari-bloquejat', 'Armari bloquejat', 1, 3, 8, 'L\'armari dels estupefaents té un codi nou apuntat en un paper. Memoritza\'l abans que se\'n vagi la llum.',
    [{ id: 'armari' }], 'un', { cura: 1.15 }, {}),
  S('bomba-gas', 'Bombona de gas', 3, 4, 6, 'Una bombona d\'oxigen amb una vàlvula trencada pot esclatar. Un veu les connexions i l\'altre té el manual.',
    [{ id: 'bomba' }], 'parella', { zombis: -2 }, { zombis: 1, ferits: 1 }),
  S('infectat-ocult', 'L\'infectat que s\'amaga', 2, 4, 8, 'Un dels pacients tremola i ha deixat de parlar. Cal una anàlisi ràpida.',
    [{ id: 'analisi' }, { id: 'triatge' }], 'un', { zombis: -1 }, { zombis: 1, soroll: 0.3 }),
  S('subministrament', 'Subministrament de bales', 3, 4, 7, 'Una furgoneta de l\'exèrcit ha deixat una caixa a la porta. El pany té un codi de símbols.',
    [{ id: 'porta-simbols' }], 'parella', { municio: 6 }, { municio: 1 }),
  S('quadre-oxigen', 'Pressió d\'oxigen baixa', 1, 4, 7, 'Els respiradors fan pampallugues: cal ajustar els interruptors del quadre de gasos.',
    [{ id: 'quadre' }], 'un', { vidaPacients: 12 }, { vidaPacients: -10 }),
  S('camilla-evacuacio', 'Evacuació d\'urgència', 3, 4, 7, 'Cal baixar un pacient crític per l\'escala fins al garatge. Camilla a dos.',
    [{ id: 'camilla' }], 'parella', { curats: 1, temps: 10 }, { temps: -15, soroll: 0.4 }),
  S('doble-front', 'Doble front', 3, 4, 6, 'Una finestra cedeix i un ferit s\'ofega alhora. Un grup barrica, l\'altre reanima.',
    [{ id: 'barricada-doble' }, { id: 'reanimacio' }], 'tots', { zombis: -1, curats: 1 }, { zombis: 2, vidaPacients: -10 }),
  S('ona-final', 'Última barrera', 4, 4, 14, 'Ve la onada final. Cal reforçar l\'entrada principal i muntar el generador de llum.',
    [{ id: 'barricada-doble' }, { id: 'generador' }], 'tots', { zombis: -2, municio: 3 }, { zombis: 2, llumsApagats: 30 }),
  S('ferida-cap', 'Ferida al cap', 1, 4, 8, 'Un ferit amb ferida oberta al cap necessita sutura fina i pols constant.',
    [{ id: 'sutura' }], 'un', { curats: 1 }, { vidaPacients: -10 }),
  S('torn-silenci', 'Silenci estrany', 2, 4, 6, 'Els passadissos callen. Alguna cosa s\'acosta; sintonitzeu la ràdio per saber què.',
    [{ id: 'radio' }], 'un', { zombis: -1 }, { zombis: 1 }),
  S('refugiats', 'Refugiats a la porta', 2, 3, 7, 'Un parell de supervivents truquen a la porta de quarantena. Cal obrir el pany de símbols abans que els vegi un zombi.',
    [{ id: 'porta-simbols' }], 'parella', { ferits: 2, municio: 2 }, { zombis: 1 }),
];


/* ==========================================================================
   SITUACIONS D'EQUIP (21/10): cada una la lidera un ROL i demana 2-4 jugadors.
   Només entren al sorteig si `triaSituacions` rep `rols` (els rols presents a
   l'equip): així el contracte de les 25 de dalt no canvia. `rolLider` és el
   rol que hi té avantatge (vegeu `bonus` de cada minijoc al CATALEG).
   `qui: 'equip'`; `jugadors` és el rang de seients. Si el servidor encara no
   sap encaminar més de dos seients, el client juga amb bots (mode 'bot').
   ========================================================================== */
const E = (id, nom, minNit, maxNit, pes, text, minijoc, rolLider, jugadors, exit, fracas) =>
  ({ id, nom, minNit, maxNit, pes, text, minijocs: [{ id: minijoc }], qui: 'equip', rolLider, jugadors, exit, fracas });

export const LLISTA_EQUIP = [
  E('evacuacio-urgent', 'Evacuació de la planta', 2, 4, 9, 'Els zombis pugen per l\'escala. El director veu quines sortides són segures i ha d\'ordenar per on marxa cada company.',
    'evacuacio', 'direccio', { min: 2, max: 4 }, { curats: 1, soroll: -0.2 }, { zombis: 1, vidaPacients: -8 }),
  E('cobertura-municio', 'Cobreix-me mentre recarrego', 3, 4, 8, 'Sense bales al carregador i amb zombis a prop: un recarrega a cegues i l\'altre el cobreix.',
    'cobertura', 'direccio', { min: 2, max: 3 }, { municio: 4, zombis: -1 }, { zombis: 1, soroll: 0.3 }),
  E('triatge-ferit', 'Triatge en cadena', 1, 4, 10, 'Entra un ferit greu: un l\'estabilitza, un altre prepara el medicament i un tercer el porta al llit.',
    'triatge-cadena', 'infermeria', { min: 2, max: 3 }, { curats: 1, vidaPacients: 8 }, { vidaPacients: -12 }),
  E('cirurgia-urgencia', 'Cirurgia d\'urgència', 2, 4, 8, 'Un ferit no pot esperar: quiròfan improvisat, cirurgià, instrumentista i anestesista.',
    'cirurgia', 'infermeria', { min: 2, max: 3 }, { curats: 1, cura: 1.1 }, { vidaPacients: -15 }),
  E('repartiment-material', 'Repartiment de material', 1, 4, 10, 'Arriba un camió de material. El magatzem ha de repartir-lo sense donar res caducat.',
    'reparteix', 'logistica', { min: 2, max: 4 }, { cura: 1.15, municio: 2 }, { cura: 0.85 }),
  E('generador-peces', 'Generador a peces', 1, 4, 9, 'El generador és desmuntat: cadascú guarda unes peces i el mecànic les va demanant.',
    'repara-generador', 'logistica', { min: 2, max: 4 }, { llumsApagats: -20, vidaPacients: 8 }, { llumsApagats: 40 }),
  E('radio-traduccio', 'Missatge de la ràdio', 1, 4, 9, 'Una emissora militar envia un missatge en morse. S\'ha d\'escoltar, traduir i obrir la porta del refugi correcta.',
    'radio-codi', 'comunicacio', { min: 2, max: 3 }, { municio: 4, ferits: 1 }, { zombis: 1 }),
  E('megafonia-esquer', 'Megafonia d\'esquer', 2, 4, 8, 'Els zombis esperen a la porta. Amb el to i el volum exactes de la megafonia es poden allunyar o portar a un altre pati.',
    'megafonia', 'comunicacio', { min: 2, max: 3 }, { zombis: -2, soroll: -0.3 }, { zombis: 1, soroll: 0.5 }),
];

const PER_ID = new Map([...LLISTA, ...LLISTA_EQUIP].map((x) => [x.id, x]));

/** Una situació per id (o undefined). */
export const situacio = (id) => PER_ID.get(id);

/** Generador determinista (mateix que els minijocs). */
function rng(llavor) {
  let a = (llavor >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tria `quantes` situacions diferents per a una nit, amb sorteig ponderat i
 * determinista (la mateixa `seed` dóna sempre el mateix resultat: servidor i
 * clients poden coincidir sense parlar-se).
 * @param {{nit:number, seed:number, quantes?:number, excloses?:string[]}} o
 * @returns {object[]} situacions (referències al catàleg, no còpies)
 */
export function triaSituacions({ nit, seed, quantes = 3, excloses = [], rols = null }) {
  const r = rng(seed);
  const ok = (x) => nit >= x.minNit && nit <= x.maxNit && !excloses.includes(x.id);
  // Amb `rols` (els rols de l'equip) entren les situacions d'equip; les que lidera
  // un rol present pesen més, i les d'un rol absent, menys.
  const pes = (x) => (x.rolLider ? x.pes * (rols.includes(x.rolLider) ? 3 : 0.4) : x.pes);
  const pool = [...LLISTA.filter(ok), ...(Array.isArray(rols) ? LLISTA_EQUIP.filter(ok) : [])];
  const pesDe = (x) => (Array.isArray(rols) ? pes(x) : x.pes);
  const triades = [];
  while (triades.length < quantes && pool.length) {
    const total = pool.reduce((a2, x) => a2 + pesDe(x), 0);
    let v = r() * total, k = 0;
    while (k < pool.length - 1 && v >= pesDe(pool[k])) { v -= pesDe(pool[k]); k += 1; }
    triades.push(pool.splice(k, 1)[0]);
  }
  return triades;
}

/**
 * Efectes que s'han d'aplicar segons el resultat d'un minijoc:
 * `resultat` és el que entrega minijoc() ({ok, errors, ...}). Si hi ha més
 * d'un minijoc, es passa la llista i cal que TOTS siguin ok per a l'èxit.
 * @returns {{exit:boolean, efectes:object}}
 */
export function resolSituacio(sit, resultat) {
  const llista = Array.isArray(resultat) ? resultat : [resultat];
  const exit = llista.length > 0 && llista.every((x) => x && x.ok === true);
  return { exit, efectes: { ...(exit ? sit.exit : sit.fracas) } };
}

/** Comprova el catàleg (la prova unitària el crida). Torna la llista de problemes. */
export function valida(ids) {
  const mal = [];
  const vist = new Set();
  for (const x of [...LLISTA, ...LLISTA_EQUIP]) {
    if (vist.has(x.id)) mal.push(`id repetit ${x.id}`);
    vist.add(x.id);
    if (!(x.minNit >= 1 && x.maxNit <= 4 && x.minNit <= x.maxNit)) mal.push(`${x.id}: nits`);
    if (!x.text || !x.nom) mal.push(`${x.id}: sense text`);
    if (!x.minijocs.length) mal.push(`${x.id}: sense minijoc`);
    if (x.qui === 'equip' && !(x.rolLider && x.jugadors && x.jugadors.min >= 2 && x.jugadors.max <= 4)) mal.push(`${x.id}: equip sense rolLider/jugadors`);
    for (const m of x.minijocs) if (ids && !ids.includes(m.id)) mal.push(`${x.id}: minijoc desconegut ${m.id}`);
    for (const e of [x.exit, x.fracas]) for (const [k, v] of Object.entries(e)) {
      if (!(k in EFECTES)) mal.push(`${x.id}: efecte desconegut ${k}`);
      if (typeof v !== 'number') mal.push(`${x.id}: ${k} no és número`);
    }
  }
  return mal;
}
