# Efectes de so 3D (`public/sfx.js`)

Sistema d'efectes per a un joc de terror: **tot sintetitzat** amb Web Audio (soroll filtrat, oscil·ladors,
envolvents). Cap fitxer d'àudio, cap mostra: res a `public/model/CREDITS.txt`. Funciona sense xarxa.

> **Honestedat:** s'ha provat amb mesures (AnalyserNode en Chromium) i amb lògica en Node. **Ningú no ho ha
> escoltat amb orelles.** Els nivells i el timbre són una primera passada raonada; cal una escolta amb
> auriculars (`tests/sfx-prova.html`) per afinar-los.

## Com està muntat

```
font ─► [passabaix d'oclusió + aire] ─► PannerNode (HRTF) ─► guany ─┬─► sec ─┐
                                                                    └─► reverb de la sala ─┤
                                              compressor ◄───────────────────────────────┘
                                                  └─► so.canals.efectes ─► (mescla de so.js: compressor → volum general)
```

* **Volums i silenci:** penja del canal `efectes` de `so.js`. Els volums d'Ajustos (general, efectes) i la **N**
  (silenci total, `so.mut`) li arriben sols. La tecla **M** és de la música (`BandaSonora.mute`) i no calla els
  efectes, a propòsit. La qualitat gràfica «baixa» d'Ajustos estreny els límits (16 veus, 3 HRTF).
* **3D:** `PannerNode` HRTF (només per a les 8 veus més importants alhora; la resta, `equalpower`), atenuació
  `inverse` (ref 1,6 m, rolloff 1,25). `sfx.escolta(x, z, gir)` es crida a cada fotograma i mou l'`AudioListener`.
* **Oclusió:** es compten les parets (`colisions.js::generaParets`) que creuen la línia oient→font. Cada paret
  tanca un passabaix (×0,22) i treu 4,4 dB; a més l'aire suma un passabaix amb la distància. Un zombi darrere
  d'una paret **se sent, amortit** (no es talla).
* **Reverb per sala:** quatre convolucions generades per codi (petita, mitjana, gran, passadís) triades per
  *volum útil* de la sala de l'oient (mida × farciment de mobles: un magatzem ple de prestatges ressona menys
  que l'entrada buida) + dues d'infecció (`inf2`, `inf3`). Més reverb com més lluny és la font.
  L'eco d'un tret depèn de la sala on es dispara (retard `2·radi/343`).
* **Variació:** cada repetició desafina ±4 %, canvia ±1,5 dB i entra per un punt diferent del soroll
  (seqüència reproduïble, `sfx.llavor`). Els passos alternen peu.
* **Cua de prioritats:** màxim **24 veus** (`CFG.maxVeus`). Prioritat efectiva = prioritat + 3·audibilitat;
  si està plena es roba la veu menys important/audible (la més vella si hi ha empat); un esdeveniment pitjor
  que tot el que sona es descarta. Un tret, la mort o un rugit sempre entren. Antirepetició (`rep`) per
  esdeveniment i per font (`clau`). Brunzits/generadors vius: màxim 8 i només els més propers.
* **Ducking:** els esdeveniments forts (`duck`) abaixen el guany `out` del motor de `BandaSonora` (~-6 dB un
  tret, més en un rugit del boss o la mort) i el deixen tornar en ~1 s. No cal tocar `banda-sonora.js`.

## Taula d'esdeveniments (`EVENTS`)

Cada fitxa: `cat`, `prio`, `rep`, `vol`, `abast`, `duck`, `desc` i la funció que sintetitza. Més de 130.

| Categoria | Ids |
|---|---|
| Passos (3 superfícies × 3 maneres) | `pas.{vinil,baldosa,metall}.{camina,corre,agaxat}`, `pas.zombi`, `pas.zombi.corre` |
| Cos | `cos.respira` (3 nivells), `cos.batec`, `jugador.ferit/mor/reneix/salta/aterra`, `company.mor/reneix` |
| Portes, cortines, llits | `porta.obre/tanca/cop/bloqueja`, `cortina.mou`, `llit.rodes`, `llit.fre` |
| Monitors | `monitor.pip/alarma/plana/apaga` (es calla en morir el pacient: línia plana i apagat) |
| Ambient | `llum.brunzit/parpelleig/apagon/torna`, `goteig`, `generador(.arrenca)`, `alarma.puls`, `radio.estatica/crida` |
| Pistola | `arma.dispar/buit/cerrojo/recarrega/casquet/agafa/cau`, `impacte.paret/carn`, `vidre.trenca` |
| Zombis | `zombi.grunyit/jadeig/arrossega/rugit/mossegada/ataca.1-3/porta/aturdit/mor/aixeca/alerta/boss.rugit` |
| Objectes (10 del catàleg) | `obj.agafa.<id>`, `obj.usa.<id>` per a farmaciola, adrenalina, sedant, llanterna, clau, municio, armilla, radio, desfibril·lador, antidot; `obj.deixa`, `obj.llança`, `obj.cau`, `armilla.impacte` |
| Minijocs / accions | `minijoc.obre/encert/fallo/clic/complet/abandona/msg/convit/equip/equip.sincro`, `accio.mira`, `cura.inici/fi`, `reanima`, `hab.crit/llesta`, `situacio.nova` |
| Interfície / fases | `ui.confirma/cancela/tria/avis/error/pausa.obre/pausa.tanca`, `xat.envia/rep`, `nit.avis`, `fase.*` |
| Infecció | veure més avall |

## Zombis a fons

* **Cada zombi té la seva veu:** `variantZombi(id)` (pura, estable) dóna to (0,82-1,24), timbre
  (serra/quadrada/triangle), aspror FM, formant i ronquera. El boss és sempre greu, **més a prop → més greu i més
  fort** (pitch 0,52 a 2 m, 0,80 a 30 m).
* **Alerta:** quan un zombi passa a `persegueix` fa `zombi.alerta` (xiscle), també a través de parets; el boss
  afegeix `zombi.boss.rugit`.
* **Atacs:** `ataca.1-3` (a l'atzar en entrar a `ataca`), `mossegada` si en aquell mateix instant et fereixen,
  `aturdit` (`atordit>0` a la vista), `mor`, `aixeca` (de `mort` a un altre estat).
* **Entre vistes:** passos (`pas.zombi`, `pas.zombi.corre` si persegueix ràpid), `jadeig` mentre et persegueix,
  `arrossega` i gruny ocasional quan vaga, i **cops de porta** (`zombi.porta`) si et persegueix però no avança
  (encallat contra una porta).

## Infecció de les sales

El servidor (`server/infeccio.js`) envia a `vista()`: `infeccio: [{sala, nivell 0-3, grau, progres}]`,
`infeccioEv: [{id, tipus, sala, ...}]` i `infeccioPortes`. `sfx.alVista(v)` s'hi **enganxa sol** (no cal cap
crida més); tot és so, cap indicador a la pantalla.

* **Ambient per nivell** (capes que s'acumulen, amb transició de ~1 s en entrar/sortir; a fora d'una sala
  infectada s'hi sent un eco que s'esvaeix en 14 m, màx. 0,6):
  1. silenci i **zumbit** (sinus que bateguen + xiulet) — i el brunzit dels fluorescents s'amaga a la meitat;
  2. + **respiració humida** i **goteig viscós** a prop teu;
  3. + **batec orgànic del niu** (cada 1,6 s, més es nota que s'escolta), **chasquits** a les parets i
     **xiuxiueigs greus**.
* **Entrar/sortir:** `inf.entra` (l'aire s'espesseix) / `inf.surt`.
* **Reverb per nivell:** nivell 2 → `inf2` (1,5 s, fosca), nivell 3 → `inf3` (2,8 s, molt fosca); a nivell 1 només
  puja el reverb un 20 %.
* **Esdeveniments** (`infeccioEv`, un cop per `id`; l'historial d'abans de la nit no torna a sonar):
  `nivell` → **stinger `inf.puja`** (més fort com més a prop; callat a >45 m; també `BandaSonora.stinger('infectat')`),
  `baixa` → `inf.baixa`, `nido` / `nido.mort` → `inf.nido` / `inf.nido.mort`, `ferit` → `inf.ferit`,
  `brot` → `inf.brot` a `x,z`, `sella` → `inf.sella` a la porta, `desinfecta` → `inf.neteja`.
  Sense `infeccioEv` es fa el stinger comparant nivells entre vistes.
* **Ganxo musical:** la música ja té el tipus `infeccio` a `BandaSonora.situacio`; aquest sistema **no** el
  canvia (és una capa pròpia d'efectes) i només dispara l'stinger. Per inclinar també la música d'una sala
  infectada, crida `BandaSonora.situacio('infeccio')` des de l'adaptador de banda.

## Que no quedi cap acció muda

`TAULA_RUTES`, `TAULA_VISTA`, `TAULA_JO` i `TAULA_CLIENT` (a `sfx.js`) diuen quin so fa cada ruta del servidor,
cada **esdeveniment** de `vista()`/`jo` i cada esdeveniment del client. Les **dades** (durades, comptadors,
escales, àlies: `tempsNit`, `duradesNits`, `segons`, `vidaMax`...) són a `DADES_VISTA`/`DADES_JO` o fan pinta de
dada (`PATRO_DADA`) i no necessiten so.

`tests/sfx.test.js` falla si:
* una ruta que el client crida (`enviaAccio`/`post` a `public/*.js`) no és a `TAULA_RUTES`;
* un camp de `vista()` o `jo` (llegit del servidor real) no és ni dada ni esdeveniment amb so;
* una taula apunta a un so que no existeix, o un objecte del catàleg no té agafar/usar.

Si el servidor afegeix un **esdeveniment** nou: afegeix l'`E('id', ...)`, la fila a la taula i, si cal, el
disparador a `alVista`/`alRuta`. Si és una **dada**: afegeix-lo a `DADES_VISTA`.

## Integració (a `public/joc-nit.js`, ja feta)

```js
import { sfx } from './sfx.js';
sfx.init();                              // al muntar, al costat de so.ambient()
sfx.alVista(v);                          // a cada vista rebuda (després de this.fase = fase)
sfx.escolta(x, z, gir);                  // a cada fotograma, al costat de so.escolta
sfx.passa({ propi: true, correr, agaxat });   // en lloc de so.passa()
sfx.enganxaZombis(this.zombis);          // redirigeix tret/buit/rebut/gruny/trets aliens de zombis.js
sfx.alRuta(ruta, cos, resposta);         // dins enviaAccio: agafar, usar, deixar, llançar, minijocs, habilitat...
sfx.apagaTot();                          // en desmuntar el joc
```
Altres: `sfx.sona(id, {x, z, vol, pitch, clau})`, `sfx.zombi(e, tipus)`, `sfx.dispar()`, `sfx.objecte(id, 'agafa'|'usa')`,
`sfx.emissor(id, tipus, {x, z})`, `sfx.estatCos(...)`, `sfx.llums(bool)`, `window.Sfx`. Ajustos: el panell de
pausa fa `ui.pausa.obre/tanca` i els canvis de configuració `ui.confirma`.

## Proves

* `node --test tests/sfx.test.js` — lògica: taula completa, atenuació, oclusió amb la planta real, reverb,
  prioritats i límit de veus (context fals), antirepetició, variants de zombi, adaptador de la vista (jugador,
  zombis, ferits/monitors, apagada, infecció amb i sense `infeccioEv`), ducking, **cap acció muda**.
* `node tests/sfx.prova.js` — Chromium real + `AnalyserNode` estèreo sobre la sortida final; escriu
  `tests/sfx-resultats.json`: cada esdeveniment sona (sense NaN, clipping ni salts), atenuació monòtona,
  panning esquerra/dreta amb HRTF i amb el gir, oclusió (menys aguts i volum), cua de reverb de sala gran >
  magatzem, límit de 24 veus amb tret i mort garantits, ducking i retorn, variació, batec/respiració,
  monitor que s'apaga, boss, veus de zombi diferents, rugit a través de paret, ambient i transició per
  nivell d'infecció, stinger, reverb per nivell, volums i silenci.
* `node tests/sfx.prova.js --servidor` i obrir `/sfx-prova.html` (port 4398): mapa clicable, sliders de
  distància/angle/gir, tots els esdeveniments en botons, ambients, boss que s'acosta, estrès del cos.
