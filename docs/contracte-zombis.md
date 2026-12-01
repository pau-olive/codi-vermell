# Contracte NOU del joc (nits = onades, zombis) — font de veritat per a tots els agents

Branca git: zombis (worktree ~/cv-zombis). Producció (port 4310, ~/codi-vermell) NO es toca. Prova en un port propi (CV_PORT).

## Regles
- SENSE reunions, SENSE votacions, SENSE traïdor/expulsions. Es treuen del flux (el codi vell pot quedar, però no s'usa).
- La partida són 4 NITS = 4 ONADES. Cada nit: (1) CINEMÀTICA d'incident, (2) NIT jugable (~150 s), (3) RESULTATS de la nit.
- Nits 1-3: arriben ferits (mecàniques existents: mirar/curar, minijocs) i, creixent, infectats. Nits 2-3: 1-2 zombis vagant (poden matar).
- Nit 4 (última): ONADA FINAL. Hi ha zombis + el ZOMBI ZERO (boss, més vida). PISTOLES per terra a diverses sales (agafar amb E, disparar amb clic/tecla; BALES INFINITES: `municio` val 999 i disparar no la gasta; el client mostra ∞). Guanya l'equip si es mata el zombi zero abans que s'acabi el temps. Perd si el temps s'acaba o tots són morts alhora.
- Un jugador pot MORIR per zombis. El mort mira (càmera espectador) fins a l'inici de la nit següent, on APAREIX de nou. A la nit 4 reneix als 20 s a l'entrada.
- Els ROLS (càrrecs) continuen, cadascun amb habilitat útil contra la nit. Es mostren a la pantalla de resultats de CADA nit amb el que ha fet cadascú.
- Idioma de tota la UI i veu: CATALÀ.

## Estat (vista() del servidor) — camps nous
- fase: 'cinematica' | 'nit' | 'resultats' | 'final'
- nit: 1..4, totalNits: 4
- incident: { titol, text }
- zombis: [{ id, x, z, vida, vidaMax, estat:'camina'|'persegueix'|'ataca'|'mort', boss:bool }]
- pistoles: [{ id, x, z, municio }]
- jo: { viu, reneixEn, pistola:{municio}|null, vida, vidaMax }
- resultats: [{ nit, curats, morts, zombisMorts, jugadors:[{ nom, rol, viu, curats, zombisMorts, morts, mort_per:null|'zombi'|'ferit' }] }]
- final: { guanya, motiu, jugadors:[...] }
## Accions HTTP (a més de les existents)
- POST /api/nit/agafa-pistola {id}
- POST /api/nit/dispara {dx, dz}
- POST /api/nit/segueix  (CINEMÀTICA→NIT i RESULTATS→següent CINEMÀTICA; qualsevol jugador; auto-timeout 60 s a la cinemàtica (porta veu en off: el client mana i diu «segueix» quan la locució acaba) i 12 s als resultats)
## Models (agent Blender → client)
- public/model/zombi.glb (animacions: idle, walk, run, attack, death; ~1,8 m)
- public/model/zombi-boss.glb
- public/model/pistola.glb (~0,25 m, origen al mànec)
- public/model/CREDITS.txt (autor, llicència i URL de CADA model baixat; només CC0 / CC-BY)
El client carrega els GLB com ja fa persones3d.js i té FALLBACK procedural si manquen.

## Situacions de nit i minijocs cooperatius (servidor: `server/situacions-nit.js`)

Cada nit el servidor tria, amb `triaSituacions` i una llavor derivada de la partida (determinista), 1/2/2/3 situacions
de `public/situacions.js` (nits 1..4), cadascuna en una sala diferent. Surten escalonades (la primera al ~10 % de la nit, les
següents cada ~30 %) i **caduquen** a la meitat de la nit aproximadament (50/45/40/35 %): si ningú les resol s'aplica el
`fracas` del catàleg, més dur a cada nit (×0,7 / ×1 / ×1,25 / ×1,5 als efectes dolents). Si no hi ha cap humà que les agafi,
els **companys de la màquina** hi van caminant, hi treballen uns segons i les resolen (85 % d'èxit); quan hi ha humans esperen ~28 s.
La pantalla ha de continuar neta: el servidor no exigeix cap indicador; tot el que segueix és dada perquè el client en faci el que vulgui.

### Camps nous a `vista()` (GET /api/nit, i la `vista` de les respostes)

- `situacio`: la situació actual (la primera `activa`; si no n'hi ha, l'última resolta fa <12 s) o `null`:
  `{ id, nom, text, sala, sala_nom, x, z, estat:'activa'|'resolta'|'fracas', exit:true|false|null, motiu:null|'exit'|'errors'|'fracas'|'caducada',
  qui:'un'|'parella'|'tots', minijocs:[id...], progres:n, seguent:id|null, restants:s, ocupada:bool, instancia:id|null, efectes:{...}|null }`.
  `x,z` és un punt caminable dins de `sala` (ids de `SALES`: uci, quirofan, urgencies, magatzem, coordinacio, infermeria, entrada).
  `ocupada` = algú altre hi té un minijoc obert. `instancia` = la teva instància oberta (si n'hi ha).
- `situacions`: totes les visibles (actives + resoltes fa <12 s), mateixa forma. Només n'hi ha durant la fase `nit`.
- `sit`: estat global dels efectes: `{ cura, llumsApagats, portes, soroll }`.
  - `cura`: multiplicador de la velocitat de curar (1 = normal). El client ha de dividir la durada del manteniment de curar (3 s; 1,5 s infermeria) per aquest número.
  - `llumsApagats`: segons de foscor que queden (0 = llum normal).
  - `portes`: `[{ sala, paret, x, z, restants }]` portes que han quedat tancades (el servidor no les fa servir per als camins; el client les pot pintar/bloquejar).
  - `soroll`: 0..1 informatiu.
- `jo.minijocMsgs`: missatges del relé adreçats a tu: `[{ seq, de, msg, instancia }]` (vida 15 s). **Es repeteixen a cada vista fins que caduquen: ignora els `seq` que ja has passat a `escolta`**.
- `jo.minijocConvit`: `{ instancia, situacio, minijoc, de, rol:'B' }` si algú t'ha convidat a ser el seu company en un minijoc cooperatiu; crida `obre` amb la teva mateixa `situacio` per entrar-hi. Si no, `null`.
- `resultats[i].situacions`: `[{ id, nom, sala, sala_nom, exit, motiu, participants:[rols] }]` de la nit (per a la pantalla de resultats).
- Els efectes es veuen a les dades que ja hi eren: nous `ferits` (amb `id` que comença per `s<nit>x`), `zombis`, `pistoles[].municio`, la nit pot allargar-se o escurçar-se (`segons`, `restants`).

### Accions HTTP (totes `POST`, JSON, amb `codi` i `rol` com la resta)

1. `POST /api/nit/minijoc/obre {codi, rol, situacio}` (el jugador ha de ser a ≤10 m de `x,z` si el servidor en sap la posició via `onsoc`).
   Torna `{ ok, instancia, situacio, minijoc, k, seed, mode:'sol'|'bot'|'parella', rol:'A'|'B', rols:{<rol del joc>:'A'|'B'}, company:{rol,nom}|null, esperant?, convida? }`.
   - Cada crida obre el minijoc següent de la situació (`k`); repetir-la mentre la instància és oberta torna la mateixa.
   - `mode:'sol'`: minijoc individual. `mode:'bot'`: cooperatiu sense company humà viu; el bot `company` (nom per a «INFERMERA (IA)») fa de B: el client passa `minijoc(id, arrel, { rol, ... })` **sense** `coop` (el company simulat de minijocs.js).
   - `mode:'parella'`: cooperatiu i hi ha un altre humà viu. Tu ets A i `esperant:true`; el company veu `jo.minijocConvit` i crida `obre` amb la mateixa situació: rep `rol:'B'` i el **mateix `seed`**. Tots dos arrenquen `minijoc(id, arrel, { coop:{ rol, seed, envia, escolta } })`.
   - Errors (409): `ara no toca`, `ets mort`, `aquesta situació no és activa`, `ets massa lluny`, `ja hi ha algú fent-ho`, `ja està feta`.
2. `POST /api/nit/minijoc/msg {codi, rol, instancia, msg, des?}`: `msg` és l'objecte que el minijoc passa a `envia` (JSON, ≤600 caràcters). Torna `{ ok, seq, msgs:[{seq,de,msg}] }` amb els missatges de l'altre amb `seq > des`; així una sola crida envia i rep. Cua de ~15 s per instància, màx. 40.
3. `POST /api/nit/minijoc/resultat {codi, rol, instancia, resultat}` amb l'objecte que torna `minijoc()` (`{ok, errors, ms, motiu?}`). Torna
   `{ ok, situacio, estat, exit:true|false|null, final:bool, seguent?, efectes, errors, vista }`.
   - `ok:false` amb `motiu:'esc'` = abandona: no passa res, la situació continua oberta (`abandonat:true`).
   - Fracàs si `ok:false` o `errors ≥ 5`; el primer fracàs tanca la situació. Si té més d'un minijoc, `final:false` + `seguent` fins al darrer.
   - Els dos jugadors d'una parella poden enviar resultat: el primer decideix, el segon rep el mateix veredicte (`repetit:true`).
   - `ms` o temps real < 1 s amb `ok:true` → 409 `massa de pressa`.
4. `POST /api/nit/minijoc/bot {codi, rol, instancia}`: només per a qui ha obert (A) una parella quan el company no arriba (el client pot oferir-ho als ~8 s): passa la instància a `mode:'bot'` i torna el mateix format que `obre`.

### Què ha de cridar el client (resum)

1. Llegir `vista.situacio` (o `situacions`) i pintar el que decideixi (cartell i lloc al mapa amb `sala`/`x,z`; dada de `restants`).
2. Quan el jugador arriba a `x,z` i prem la tecla: `obre` → arrencar `minijoc()` amb `mode`/`rol`/`seed`.
3. Si és `parella`: `escolta` pren de `jo.minijocMsgs` (dedup per `seq`) i `envia` crida `msg`.
4. En acabar: `resultat` amb l'objecte de `minijoc()`; refrescar amb la `vista` que torna. Si `seguent`, tornar a `obre`.
5. Aplicar `sit.cura`, `sit.llumsApagats` i `sit.portes` a la presentació.
6. Si `jo.minijocConvit` no és null, avisar el jugador i, si accepta, `obre` amb la `situacio` del convit.

## Escalat de dificultat per nit (nit.CFG)

Cada nit és més llarga i porta més de tot. Tot és parametrizable a `nit.CFG`.

| | Nit 1 | Nit 2 | Nit 3 | Nit 4 |
|---|---|---|---|---|
| Durada (s) `CFG.durada` | 120 | 170 | 220 | 280 |
| Ferits (clients) `CFG.ferits` | 10 | 14 | 17 | 6 |
| Oleades d'arribada `CFG.oleades` | 2 | 3 | 4 | 2 |
| Infectats `CFG.infectats` | 0 | 2 | 3 | 1 |
| Zombis a l'inici | 0 | 1 | 2 | 3 + zombi zero |
| Refors `CFG.refors` / `CFG.nit4` | - | 1 cada 90 s (màx 2) | 1 cada 90 s (màx 2) | 1 cada 28 s (màx 6) |
| Corredors `CFG.fraccioCorredor` | - | - | 20 % | 30 % |

- Els ferits arriben en **oleades** escalonades (cada ola entra de cop amb un petit goteig).
- **Corredors** (`zombis[].tipus = 'corredor'`; la resta `'normal'` o `'boss'`): més ràpids i fràgils.
- Proves en temps curt: `creaPartida({ segons_nit: N })` fixa la nit 1 a N s i escala les altres en proporció (N·durada/120). `CV_SEGONS_RONDA` fa el mateix a la sala.
- **vista()**: `tempsNit` (durada de la nit actual; pot canviar si una situació l'allarga) i `duradesNits` (les quatre durades). `restants` segueix sent el temps que queda.
- Les situacions (`server/situacions-nit.js`), els objectes i la infecció de sales (`server/infeccio.js`) els escalen els seus propis agents.

### Equilibri mesurat (`node tests/zombis-equilibri.prova.js 200`, 4 bots, amb situacions i infecció)

- Victòria de l'equip **60 %** (zombi zero abatut 120 de 200; derrota per temps 49; tots morts 31).
- Morts de jugador per nit (1/2/3/4): 0 / 0,01 / 0,80 / 4,01; el 78 % de les partides té almenys una mort.
- Pacients morts per nit: 0,2 / 0,9 / 2,2 / 1,8. Infectats convertits en zombi: 0 / 0,4 / 1,5 / 1,5.
- Zombi zero: 70 de vida; pistoles de 6 bales.

### Minijocs d'equip al servidor (implementat)

- `obre` per a una situació `qui:'equip'`: seients previstos = qui obre + els altres humans vius (fins a `jugadors.max`); `jugadors = clamp(humans, min, max)`. El seient `A` és per a qui té `rolLider` si és humà; la resta, qui obre primer i després per ordre de càrrec. Resposta: `{ jugadors, rols:{rol:seient}, rol, bots:['C'..], botsDe, companys:[{rol,nom,seient}], lider, convida, mode:'bot'|'parella'|'equip' }`. El client de `botsDe` (qui ha obert) simula `coop.bots`.
- Cada convidat veu `jo.minijocConvit` (amb el seu `rol` de seient) i crida `obre` amb la mateixa situació.
- `msg` es difon a TOTS els altres seients (`jo.minijocMsgs` i la resposta de `msg` porten `{seq, de, seient, msg}`; el remitent no rep el seu).
- `POST /minijoc/bot` (qui ha obert) converteix els convidats que no han vingut en seients de bot.
- `triaSituacions` rep `rols` (els 4 càrrecs, bots inclosos), així que les 8 situacions d'equip entren al sorteig (rolLider present ×3).

## Sense «canviar la fitxa» (decisió de Pau)

L acció F / `canviaFitxa` i el seu endpoint s han eliminat. Les fitxes de colors (roig, groc, verd) són només lectura de l estat del pacient i són **sempre honestes** (`fitxa === real`). Mirar continua revelant `real` i `infectat`. `vista()` ja no porta `la_lio_jo`; `fora` es manté (sempre buit) per compatibilitat. `nit.DURADA` només té `mirar` i `curar`. Equilibri sense canvis (60 %).

## Infecció de sales (servidor: `server/infeccio.js`; client: `public/infeccio3d.js`; detall a `docs/infeccio.md`)

Cada sala de `nit.SALES` (no els passadissos) té un **grau** continu 0..3 i un **nivell** 0 neta · 1 contaminada · 2 infectada · 3 niu
(llindars 0,5 / 1,5 / 2,5, amb histèresi en baixar). La nit 1 comença amb 1-2 sales a nivell 1 (mai l'entrada); creix amb el temps,
es propaga als veïns (graf de portes) i entre nits s'agreuja si ningú no la frena; la nit 4 parteix d'un niu i, com a mínim, una altra sala
infectada. La pantalla ha de continuar neta: tot és dada, el client ho mostra al món (res d'indicadors).

### Camps nous a `vista()` (GET /api/nit i la `vista` de les respostes)
- `infeccio`: `[{ sala, nivell, grau, progres }]` per a les 7 sales (`grau` 0..3 continu, `progres` 0..1 dins del nivell). Sempre present (tot a 0 si no hi ha infecció).
- `infeccioEv`: últims esdeveniments `[{ id, t, tipus, sala?, nivell?, de?, paret?, x?, z?, ferit? }]` (`id` creixent: dedupliqueu per `id`).
  Tipus: `inici` · `nivell` (puja, amb `de`→`nivell`) · `baixa` · `nido` / `nido.mort` · `brot` (zombi nou a `x,z`) · `ferit` (un ferit s'ha infectat per la sala) · `sella` (amb `paret`) · `desinfecta` (antídot).
- `infeccioPortes`: `[{ sala, paret, x, z, restants }]` portes sellades (el servidor no les bloqueja: frenen la infecció; el client hi pot posar taulons).

### Efectes de joc (`CFG` a `server/infeccio.js`, tot equilibrable)
- **Zombis**: sales de nivell 2 treuen un zombi cada ~55 s (des de la nit 2) i el niu cada ~30 s (des de la nit 1; a la nit 4, ×3,5), amb un límit de zombis vius per nit i mai a < 9 m d'un jugador viu. Els zombis dins d'una sala infectada van +5 % / +10 % de velocitat i veuen 1,5 / 3 m més lluny.
- **Ferits**: un infectat sense curar es gira més de pressa (+25 % per nivell de la sala); des de la nit 2, en sales de nivell ≥ 2 un ferit sa (no crític) es pot infectar.
- **Fonts** (graus/s): infectat sense curar 0,0035 · cadàver 0,0025 · zombi 0,003 · boss 0,012; creixement propi 0,0022 × nivell; propagació 0,0016 × (grau veí − 0,9). **Frens**: persona viva a dins −0,001, llanterna encesa −0,002, portes sellades (−80 % de l'exposició d'aquella sala).
- **Desinfectar**: (a) **antídot** (R) a la sala: −1 grau (primer cura un pacient infectat o fa mal al zombi zero si hi ha cas; si no, desinfecta la sala; no es gasta si no hi ha res); (b) **netejar en equip** (`POST /api/nit/infeccio/neteja`, repetit mentre es manté la tecla, 1,5 s de finestra): −0,035/s per persona, +25 % per company; (c) **sellar** (`POST /api/nit/infeccio/sella`): la porta més propera (≤ 3,6 m), 60 s, màx. 4 alhora.
- **Bots** (`infeccio.botsPas`, sense LLM): un bot lliure (ni cura, ni fuig, ni dispara) va a la sala de nivell ≥ 2 pitjor sense zombis i la neteja (un a la vegada, màx. 28 s, s'atura si un zombi és a < 7 m); a la nit 4 només hi van els sense pistola. Els bots no van a ferits de sales-niu ni fan ronda per elles (`companys.js`).

### Accions HTTP (cos `{codi, rol}`, posició = la del servidor)
- `POST /api/nit/infeccio/neteja` → `{ok, sala, nivell, grau}` · 409: `ara no toca`, `ets mort`, `cal ser dins d'una sala`, `la sala ja està neta`.
- `POST /api/nit/infeccio/sella` → `{ok, sala, paret, restants}` · 409: `no hi ha cap porta a prop`, `aquesta porta ja és sellada`, `ja hi ha massa portes sellades`.
- `POST /api/nit/usa-objecte {tipus:'antidot'}` dins una sala infectada (sense pacient infectat ni boss a prop) → `{ok, sala, nivell, text}`.

### Equilibri
`node tests/zombis-equilibri.prova.js 200` (infecció activa; `CV_SENSE_INFECCIO=1` la desactiva) i `node tests/infeccio-equilibri.prova.js 200`
(brots, ferits infectats i nivells per nit; `CV_INF='{"creix":0.002}'` i `CV_BOSS=<vida>` per provar valors). Mesurat: vegeu `docs/infeccio.md`.

### Sons (per a `public/sfx.js`, ja integrat)
Mapa esdeveniment → so a `docs/infeccio.md` (`inf.puja`, `inf.nido`, `inf.brot`, `inf.neteja`, `inf.sella`, ambient per nivell…).

## Salt (client)

El client envia a `POST /api/nit/onsoc` el camp extra `alt` (m): l alçada dels peus mentre salta (0 a terra, fins a ~1 m;
sobre un llit baix o una caixa en pot valer 0,65). El servidor l usa: un cop de zombi no entra si `alt > 0,45` i s ha dit fa menys de 0,5 s (`nit.fesMal`). `sit.cura` (velocitat de curar) encara no accelera el minijoc de curar: la
durada la fixa `minijocs.js` (DURADA.curar) i el client no la modifica.

## Menys zombis, més perillosos; ataquen jugadors i pacients (decisió de Pau)

- **Màxim de zombis normals vius a la vegada** (`nit.CFG.maxVius`): 0 / 3 / 5 / 7 per nit (+ el zombi zero a la 4; 23/10, bales infinites; equilibri amb bots ~60 %). S'aplica als refors (`CFG.refors`, `CFG.nit4`), als brots de la infecció de sales (`infeccio.CFG.brotMaxVius`), a les situacions (+1 de marge) i a les conversions (si ja n'hi ha prou, el pacient infectat mor en lloc de girar-se: `ferit.mort_per = 'infeccio'`).
- Cada zombi és més amenaçador: 3 de vida, 14 de mal, 2,5 m/s.
- **Els zombis també ataquen els pacients al llit.** Trien objectiu entre jugadors vius i pacients (distància; un pacient quiet pesa 2,5 m menys que un jugador, i qui ja persegueix té un bonus de 8 m perquè no torni al llit si l'han atret). El pacient perd `salut` (160) per cada mossegada, s'infecta amb un 25 % per cop i mor (`mort_per: 'zombi'`) si ningú el defensa.
- **Els bots defensen els pacients**: disparen (si van armats), la comunicació crida (atordeix) i el desarmat més proper fa de reclam (s'acosta a 3 m perquè el zombi canviï d'objectiu i fuig).
- `vista().ferits[]`: `salut` (0-160) i `atacat` (true els 3 s després d'un mos). `vista().zombis[]`: `ferit` (id del pacient que està mossegant, o null).
- `resultats[i]`: `pacientsSalvats`, `pacientsPerduts` (morts + girats), `pacientsAtacats` (a més de `pacientsMorts` i `pacientsConvertits`).
- **El jugador NO té barra de vida visible.** La vida (`jo.vida`, `jo.vidaMax`) segueix existint al servidor (diversos cops maten) però **el client no l'ha de mostrar**. Per pintar sang a pantalla: `jo.danyRebut = { seq, intensitat, dx, dz, angle, tipus, t }`:
  - `seq` creix a cada cop (el client reacciona quan canvia); `intensitat` 0-1 (mal / 35 % de la vida);
  - `dx, dz` = vector unitari **en coordenades de món** del jugador cap a qui ha pegat, `angle = atan2(dx, dz)`; el client el resta del `yaw` de la càmera per posar la sang al costat que toca (el servidor no coneix la càmera). `null/0` si no hi ha origen (caiguda);
  - `tipus`: `'zombi'` o `'caiguda'`; `t` = segon de la nit.

### Equilibri (`node tests/zombis-equilibri.prova.js 200`)
- Victòria **65,5 %**; el 87 % de partides té alguna mort de jugador.
- Morts de jugador per nit (1/2/3/4): 0,01 / 0,28 / 0,96 / 2,65 (reaparicions a la nit 4: 2,1).
- Pacients morts per nit: 0,2 / 1,2 / 4,3 / 3,0; girats en zombi: 0 / 0,5 / 1,1 / 0,8.

## Apertura progressiva de sales

Cada nit s'obren més sales (Pau: «després de cada ronda s'han d'anar obrint més sales»). Les tancades tenen la porta condemnada (cinta/cadenat) i **no hi ha res a dins**: ni pacients, ni objectes, ni situacions, ni zombis, ni infecció; i ningú no hi pot entrar (bots i zombis no tenen camí; el tret i la visió no travessen la porta).

| Nit | Sales obertes (`nit.CFG.salesObertes[nit]`) | Noves |
|---|---|---|
| 1 | entrada, urgències, coordinació | - |
| 2 | + infermeria, magatzem | infermeria, magatzem |
| 3 | + quiròfan | quirofan |
| 4 | tot (+ UCI) | uci |

- Els passadissos són sempre oberts. Els ids són els de `nit.SALES` (`uci, quirofan, urgencies, magatzem, coordinacio, infermeria, entrada`).
- **vista()**: `salesObertes: [ids]` i `salesNoves: [ids]` (les que s'obren aquesta nit; buit la nit 1). Ja són correctes **a la fase `cinematica`** de la nit que ve (depenen només de `nit`), de manera que el client les pot anunciar a la cinemàtica i il·luminar/obrir-les en començar la nit. El client ha de tancar físicament (col·lisions) les portes de les sales que no són a `salesObertes`; el servidor no mou els jugadors humans. Els textos de `incident` de cada nit mencionen l'ala que s'obre.
- Els càrrecs que tenen la sala de casa tancada comencen en una sala oberta (`nit.iniciDe`, `jo.spawn`): la UCI → urgències, el magatzem → sala d'espera.
- Reparteix: ferits (i oleades) només a sales obertes; `objectes.reparteix` només usa les rànures d'aquestes sales (la munició des de la nit 2, els armaris de seguretat des que s'obre el magatzem); situacions i zombis (`origenLluny`, patrulla, refors) només a sales obertes; la infecció no sembra ni s'estén a sales tancades, i les que s'obren poden portar la infecció ja a dins (55 % de probabilitat de nivell 1-2).
- Camins: `planta.js` té un graf per cada conjunt de sales obertes (`P.ctx(ob)`); `cami/metres/aTerra/veu/llargLliure` accepten `ob` (o fan servir la partida actual, fixada per `P.fixa(nit.obertes(p))` a cada punt d'entrada).
- Proves que necessiten tot l'hospital des de la nit 1 criden `nit.totesOberts()` (infecció, situacions).
- `tests/objectes-abast.test.js` comprova que els objectes de cada nit són a sales obertes i continuen sent tots abastables.
- Equilibri (`node tests/zombis-equilibri.prova.js 200`): victòria **63 %**; morts de jugador per nit (1/2/3/4) 0 / 0,55 / 1,46 / 3,31; pacients morts 0,35 / 1,1 / 5,7 / 3,3.

## IA real (director d'incidents i avaluador) i objectius privats

**IA** (`server/ia-nit.js`; prompts versionats a `prompts/v2-nits/`, vegeu `prompts/VERSIONS.md`; versió **nits-v2.0**). Només OpenRouter (`llm.js`, amb la seva cadena de models i l'apartat per quota diària).
- **Director d'incidents**: genera `incident {titol,text}` de la nit a partir de l'estat real (curats, pacients salvats/perduts, morts, sales infectades, objectes usats, situacions, ala que s'obre, rols). Es demana amb antelació (en acabar la nit anterior; la nit 1, en crear la sala) amb termini de 9 s; a la vista, `incident.origen` és `'ia'` o `'local'` (banc fix `nit.INCIDENTS`) i un cop mostrat l'incident **no canvia**. Sortida JSON validada (claus exactes, longituds, res d'informació privada; si falta l'ala nova, es repara afegint-la).
- **Avaluador final**: a `final`, `final.explicacio = { veredicte, global, decisio_clau, jugadors:{rol:text}, origen:'ia'|'local', model?, motiu? }`. Hi ha sempre l'explicació local per regles a l'instant; si el model respon vàlid en 25 s, la reemplaça (el client pot refrescar `final.explicacio` mentre és a la pantalla final).
- `CV_MODE=local` o sense `OPENROUTER_API_KEY`: no es crida cap model (pla sense xarxa). `CV_IA_INCIDENT_MS` / `CV_IA_FINAL_MS` ajusten els terminis.

**Objectius privats** (`server/objectius.js`), no coincideixen del tot amb el del grup:
| Càrrec | Objectiu | Xoca amb |
|---|---|---|
| Direcció | Baixes zero: màxim de pacients vius i cap baixa de l'equip | arriscar-se per matar el zombi zero |
| Infermeria | Reserva crítica: no gastar antídots/desfibril·lador/adrenalina si no és un cas crític | gastar-los per seguretat |
| Logística | Sobrants: acabar amb farmacioles i sedants | repartir-ho tot |
| Comunicació | Vies obertes: cap porta segellada i la ràdio usada | segellar-ho tot contra la infecció |

- `vista().objectiuPrivat = { rol, id, titol, text, nit, fets:[text] }`: **només el del teu càrrec**, amb fets privats. El client el mostra **només a la cinemàtica** de la nit (sense indicadors durant la nit).
- `resultats[i].objectius = [{ rol, id, titol, cumplit, punts 0-100, detall }]` (els quatre; visible a la pantalla de resultats) i `final.objectius = [{ rol, id, titol, cumplits, nits, punts }]`.
- Els bots hi juguen: la logística i la comunicació van a buscar farmacioles/munició i la ràdio i guarden un sobrant, la direcció atén els pacients abans de caçar el zombi zero, la infermeria només gasta material en casos crítics.
- Complerts per nit amb 4 bots (nit 1/2/3/4): direcció 100/58/23/5 %, infermeria 100 %, logística 90/93/78/28 %, comunicació 13/95/70/8 %. Victòria **62,5 %** (200 partides), morts per nit 0 / 0,49 / 0,96 / 3,14.

### Prova contra OpenRouter real (22/10) i ajustos
- Terminis: incident **9 s** (es demana durant la pantalla de resultats o a la sala d'espera, així que la cinemàtica no espera), avaluador final **25 s** (surt amb la local i es reemplaça). `CV_IA_INCIDENT_MS` / `CV_IA_FINAL_MS`.
- Mesurat amb la cadena gratuïta: només respon `dots-studio/dots-3-note-preview:free` (gemma 31b/26b: 429 temporal; nemotron: 404, ja fora de la cadena). Incidents: 4,7-6,6 s, 4 de 4 vàlids; avaluador: 8,6 s.
- Reparacions deterministes afegides per respostes reals: text d'incident massa llarg tallat a l'última frase; claus de rol amb accent (`logística`) normalitzades; textos de l'avaluador tallats al límit.
- Crides per partida: **5** (4 incidents + 1 avaluador) quan el model respon; 4 més la primera vegada del dia si la cadena té models caiguts (després `llm.js` els aparta). `llm.genera` accepta `fins` (terme dur) perquè una crida abandonada no gasti quota provant més models.
- Quota diària (429 «free-models-per-day»): 4 crides fallides un sol cop, tots els models apartats fins a mitjanit UTC i la resta de la partida va pel banc local a l'instant, sense errors.

## Veu en off de les cinemàtiques (23/10)
- `public/narracio-cine.js` llegeix en veu alta el text de pantalla: incident (títol + text) i després l'objectiu privat. Fonts, per ordre: mp3 gravat (`veu/cine-nitN-text.mp3`, `veu/cine-obj-<id>.mp3`, es regeneren amb `video/veus-cine-nit.sh`), `POST /api/veu {text}` (edge-tts al servidor amb memòria a `dades/veu-cache/`; 204 si no pot) i `speechSynthesis` del navegador.
- Obeeix el canal «Veu» del so i el silenci; la banda sonora baixa a 0,3 mentre parla (`BandaSonora.abaixa`); ESPAI talla la veu. Els plans de càmera s'allarguen fins a 12 s perquè duri el mateix que la locució i l'últim es manté mentre parla (màx. 50 s).
- Les caixes de munició ja no es reparteixen: en lloc seu, `objectes.EXTRES_UTILS` (farmacioles, sedants, armilles, adrenalina) garantits des de la nit 2.
