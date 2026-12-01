# Minijocs nous i situacions de nit

Fitxers: `public/minijocs.js` (secció «NOUS MINIJOCS»), `public/minijocs.css` (prefix `nj-`),
`public/situacions.js` (dades + funcions pures), banc de proves `public/minijocs-prova.html`.
Els tres minijocs de sempre (`mirar`, `curar`, `fitxa`) no han canviat.

## Arrencar un minijoc

```js
import { minijoc, CATALEG } from './minijocs.js';
const r = await minijoc('quadre', document.body, { nom, sala });
// r = { ok, id, mode:'sol'|'bot'|'parella', rol:'A'|'B', ms, errors, motiu? }
```

- `ok:false, motiu:'esc'` si el jugador l'ha deixat amb ESC (no escriu res). El temps NO falla mai
  un minijoc; errar compta a `errors` (el servidor pot puntuar o aplicar una penalització amb això).
- Només un minijoc obert alhora (obrir-ne un altre cancel·la l'anterior); `tanca()` el tanca.
- Tot amb teclat; el punter s'allibera en obrir (igual que els antics).
- `CATALEG`: `[{ id, titol, sota, cooperatiu, rols:{A,B}|null, duradaMs, inspirat }]`.

### Minijocs

Sols (9): `barricada` (alternar ← →), `quadre` (interruptors 1-6), `armari` (memoritzar codi),
`farmaciola` (fàrmac de nom gairebé igual), `radio` (sintonitzar amb ← →), `generador` (picar ESPAI),
`sutura` (seguir la ferida amb ↑ ↓, tipus Operation), `triatge` (R/G/V), `analisi` (trobar la mostra infectada).

Cooperatius (6, informació asimètrica):

| id | rol A | rol B |
|----|-------|-------|
| `bomba` | veu els cables, talla amb 1-4 | llegeix el manual de regles |
| `reanimacio` | compressions (ESPAI), no veu el compte | ventila (V) quan en porta 4 |
| `barricada-doble` | aguanta el taulell (ESPAI mantingut) | clava (H) només si A aguanta |
| `porta-simbols` | veu el codi de símbols i el dicta (ESPAI) | teclat amb símbols barrejats (1-6) |
| `quirofan` | veu la radiografia i guia (fletxes, ESPAI = aquí) | mou les pinces a cegues i extreu |
| `camilla` | passos amb A | passos amb L, sempre alternats |

### Mode cooperatiu: transport i bot

`opcions.coop = { rol:'A'|'B', seed, envia(msg), escolta(fn) -> off }`. Els dos jugadors han de passar
la **mateixa `seed`**: l'escenari es construeix a cada client amb un generador determinista, i només
viatgen esdeveniments petits (`{t:'comp'}`, `{t:'tall',ronda,i}`, `{t:'pas',rol}`, ...). Cap missatge
conté dades secretes que l'altre no pugui deduir.
Sense `opcions.coop` (jugues sol) el minijoc va en `mode:'bot'`: un company simulat parla el mateix
protocol amb temps humans i et diu coses per una línia de text («INFERMERA (IA)»). `opcions.rol`
tria el rol propi (per defecte A).

### Què cal al servidor (descripció, no implementat)

Per al mode `parella`: un relé de missatges entre els dos jugadors d'una mateixa situació:
- `POST /api/nit/minijoc/obre {situacio, id}` -> `{ seed, rols:{ <jugadorA>:'A', <jugadorB>:'B' } }`
- `POST /api/nit/minijoc/msg {instancia, msg}` guarda el missatge a una cua curta (~15 s);
  `vista()` inclou `jo.minijocMsgs:[...]` perquè el client els passi a `escolta`.
- `POST /api/nit/minijoc/resultat {instancia, resultat}` amb l'objecte que retorna `minijoc()`; el
  servidor aplica `resolSituacio()` i els efectes. Si no hi ha segon jugador, no cal relé: va el bot.
Mentre no existeixin, tot funciona en mode `bot` o `sol`.

## Situacions (`public/situacions.js`)

25 situacions: `{ id, nom, text, minNit, maxNit, pes, minijocs:[{id}], qui:'un'|'parella'|'tots', exit, fracas }`.
`exit`/`fracas` són dades pures amb claus de `EFECTES` (segons de temps, zombis, ferits, bales,
curats, vida dels pacients, soroll, llums apagats, portes bloquejades, multiplicador de cura).

```js
import { triaSituacions, resolSituacio, situacio, LLISTA } from './situacions.js';
const triades = triaSituacions({ nit: 2, seed, quantes: 3, excloses: [] }); // determinista per seed
const { exit, efectes } = resolSituacio(triades[0], resultatMinijoc);       // o llista de resultats
```
`valida(idsMinijocs)` comprova el catàleg (la fa servir `tests/minijocs.test.js`).


## Minijocs d'equip per rol (2 a 4 jugadors)

Cada rol de la partida lidera **dos** minijocs on és el protagonista i necessita els altres. Dades a
`CATALEG`: `rolLider` (`direccio|infermeria|logistica|comunicacio`), `jugadors:{min,max}`, `bonus:{tipus,text}`.

| rol líder | id | jugadors | seients | bonus del líder |
|-----------|----|----------|---------|-----------------|
| Direcció | `evacuacio` | 2-4 | A director (veu les sortides marcades amb una calavera) · B/C/D executors | una evacuació menys |
| Direcció | `cobertura` | 2-3 | A tirador · B recarrega a cegues · C segon tirador | primera errada perdonada |
| Infermeria | `triatge-cadena` | 2-3 | A estabilitza (ESPAI) i dicta · B medicament · C llit | un pacient menys |
| Infermeria | `cirurgia` | 2-3 | A cirurgià · B instrumentista · C anestesista | un pas menys |
| Logística | `reparteix` | 2-4 | A magatzem (veu l'estoc i els lots caducats) · B/C/D demanen | una comanda menys |
| Logística | `repara-generador` | 2-4 | A mecànic (plànol) · B/C/D tenen les peces | una peça menys |
| Comunicació | `radio-codi` | 2-3 | A escolta (morse) · B tradueix a senyal · C obre la porta | primera errada perdonada |
| Comunicació | `megafonia` | 2-3 | A cap (veu l'ordre) · B to · C volum | una emissió menys |

Amb menys jugadors del màxim els seients es fusionen (p. ex. a 2 jugadors B fa de B i C). **El bonus no
impedeix que cap altre rol hi jugui**: només canvia la dificultat. Tot el que cal saber de l'altre arriba per
un canal dins del joc (ordres, dictats, peticions), així que es pot jugar sense veu.

### Opcions noves de `minijoc(id, arrel, opcions)`

- `jugadors`: quants seients (2-4; per defecte el màxim del minijoc). Tria `rol`/`coop.rol` = el teu seient `'A'..'D'`.
- `rolEquip`: el teu rol de la partida; si és `rolLider` el resultat porta `lider:true` i s'aplica el bonus.
- `coop.bots:['C']`: seients que ha de simular **aquest** client (mode mixt humans + bots). Sense `coop`,
  tots els altres seients són bots (`mode:'bot'`).
- El resultat afegeix `lider` i `jugadors`.

### Protocol i canvis pendents al servidor (descripció, NO implementat)

Els missatges són `{t, ..., de}` (`de` = seient emissor, l'afegeix el client) i **s'han de difondre a tots els altres
seients de la instància** (no només A↔B). Cal:
1. `POST /api/nit/minijoc/obre` ha d'assignar seients `A..D` (A = qui té `rolLider`, si és present) i convidar fins a
   `jugadors.max-1` humans; els seients sense humà els simula el client del primer humà (`coop.bots`).
2. `msg()` del relé: ara fixa `per` = l'altre de la parella; amb 3-4 seients ha de lliurar cada missatge a **tots** menys l'emissor.
3. `COOPERATIUS` de `server/situacions-nit.js` ha d'incloure els 8 ids nous i `qui:'equip'`. Mentre no sigui així el servidor els
   tracta com a minijocs individuals i el client els juga amb bots: **funciona, però sense humans al costat**.
4. `triaSituacions({nit, seed, quantes, excloses, rols})`: passar `rols` = rols presents a l'equip (p. ex. `nit.ROLS` filtrats
   per `humans`/bots vius). Sense `rols` el sorteig és exactament el de sempre (cap situació d'equip).

### Situacions d'equip

`LLISTA_EQUIP` (8, a `public/situacions.js`, `qui:'equip'`, amb `rolLider` i `jugadors`): `evacuacio-urgent`,
`cobertura-municio`, `triatge-ferit`, `cirurgia-urgencia`, `repartiment-material`, `generador-peces`, `radio-traduccio`,
`megafonia-esquer`. Només entren al sorteig quan es passa `rols`; les del rol present pesen ×3 i les d'un rol absent ×0.4.
`situacio(id)` i `valida()` les inclouen (`LLISTA` continua tenint les 25 d'abans, perquè el contracte no canvia).
L'audio (`banda-sonora.js`) les resol per paraula de l'id (cap queda «per defecte»).

## Punts d'integració pendents

- Servidor: triar situacions a l'inici de cada nit (`triaSituacions` amb una seed de la partida),
  aplicar `efectes` (només ell sap què és un «zombi nou» o «llum apagada») i el relé de parella.
- Client (`joc-nit.js`): on i com surt la situació (cartell + lloc al mapa), cridar `minijoc()` i enviar el resultat.
- Decidir si `errors` ≥ 3 ha de comptar com a fracàs parcial.

## Inspiració

Keep Talking and Nobody Explodes (bomba, símbols: informació asimètrica), Overcooked (coordinació),
Among Us (cables, tasques curtes), Operation (sutura, quiròfan), Lethal Company (quadre, ràdio, generador),
Project Zomboid (barricada), It Takes Two (camilla, barricada a dos).
Fonts consultades: https://igf.com/content/keep-talking-and-nobody-explodes ,
https://pixelpoppers.com/review/keep-talking-and-nobody-explodes/
