# Banda sonora (public/banda-sonora.js)

Música procedural amb Web Audio: **cap fitxer d'àudio, funciona sense xarxa**.
Comparteix l'`AudioContext` de `so.js` i penja del seu volum general (la **N**
de `so.js` silencia també la música). No s'ha baixat cap mostra, per tant no hi
ha res a `public/model/CREDITS.txt`.

## Com està feta

Cinc **capes** sempre vives que només canvien de volum amb una rampa
(`setTargetAtTime`, el crossfade, 1,8 s per defecte): `pad` (acords), `pols`
(batec), `perc`, `tensio` (clúster dissonant + soroll) i `melodia` (leitmotiv).
L'estat musical és una funció pura de **fase + situació + amenaça + rol**
(`combina()`), per això es pot provar des de Node sense àudio.

| Entrada | Efecte |
|---|---|
| fase | cinemàtica: tensió i tempo creixen de la nit 1 a la 4 · nit 1-2 calma, 3-4 alerta · resultats: trist (≥2 morts) o èpic · final: victòria / derrota |
| situació | taula `id → tipus` (`SITUACIONS`), tipus → increments de capes + stinger (`TIPUS`) |
| amenaça | distància al zombi més proper: més pols, tensió, tempo i percussió |
| rol | el leitmotiv del rol s'infiltra a la capa de melodia; a la targeta de resultats passa a primer pla |

### Leitmotivs (un per rol, ROLS de `server/nit.js`)

| rol | timbre | escala | arrel | tempo |
|---|---|---|---|---|
| direccio | llautó (serres desafinades + passabaix que s'obre) | lidi | D3 | 88 |
| infermeria | campana (sinus + parcials, caiguda llarga) | pentatònica menor | A3 | 58 |
| logistica | pols quadrat (pluck mecànic) | mixolidi | E3 | 112 |
| comunicacio | campana FM inharmònica | tons sencers | G4 | 76 |

### Situacions
`resolSituacio(id, {tipus, etiquetes})` mira, per ordre: id exacte → tipus /
etiquetes que doni el catàleg → paraules de l'id (`apag|foscor`, `infect|zombi`,
`alarm|critic`, `generador|avaria`, `radio|telefon`…) → **`neutre`** (mai buit).
Tipus: `foscor`, `emergencia`, `infeccio`, `mecanic`, `ajuda`, `comunicacio`,
`logistica`, `persecucio` (sostinguda), `boss` (sostinguda), `arma`, `mort`,
`reneix`, `neutre`. Si existeix `public/situacions.js`, `carregaCataleg()` el
llegeix (qualsevol export amb objectes `{id, tipus?, etiquetes?}`) i usa el
`tipus`/`etiquetes` de cada entrada. Les situacions no sostingudes tornen soles a
la fase en acabar la seva `durada`; `situacio(null)` les treu abans.

## API

```js
import { BandaSonora } from './banda-sonora.js';   // també window.BandaSonora

BandaSonora.init();                       // un cop; no sona fins al primer gest (clic/tecla/toc)
BandaSonora.fase('cinematica', { nit: 2 });          // menu | cinematica | nit | resultats | final
BandaSonora.fase('resultats',  { nit: 2, morts: 3 });  // morts>=2 → trist
BandaSonora.fase('final',      { guanya: true });      // + stinger victoria/derrota
BandaSonora.situacio('apagon');           // id del catàleg; stinger + capes. situacio(null) neteja
BandaSonora.rol('infermeria');            // leitmotiv del teu rol dins l'ambient; rol(null) el treu
BandaSonora.rolTargeta('logistica', 6);   // targeta de la pantalla de resultats: leitmotiv en primer pla N s
BandaSonora.amenaça(12, { persegueix: true });  // distància al zombi (m); null = cap. Cridable cada fotograma
BandaSonora.stinger('pistola');           // incident alarma apagon infectat mecanic confirma telefon avis boss
                                          // persegueix zombi pistola dispar mort reapareix victoria derrota
BandaSonora.mute();                       // silencia NOMÉS la música (retorna true si sona). Tecla M
BandaSonora.volum(0.4);                   // 0..1, es recorda a localStorage ('codi-vermell-musica')
```

La tecla **M** la instal·la `init()` (a la fase `final` la M du al menú, i allà
la música es silencia amb Majúscula+M; `init({tecla:false})` ho desactiva).

## Punts d'integració al cliente

L'opció còmoda són dues crides d'adaptador, que ja tradueixen la `vista()` del
servidor (contracte de zombis) a les crides de dalt:

1. `BandaSonora.init()` — al muntar el joc, al costat de `so.desperta()`.
2. `BandaSonora.alVista(v, { rol: this.rol })` — a cada `vista()` rebuda (just
   després de `this.vista = v` a `joc-nit.js`). Idempotent: només actua quan
   canvia `fase`/`nit`. Fa: `fase()` (amb `morts` de l'últim `resultats` i
   `final.guanya`), `rol()`, `rolTargeta(rol)` en entrar a resultats, `situacio('boss')`
   quan hi ha un zombi `boss` viu a la nit 4, `situacio('pistola')` en agafar-ne una,
   stinger `dispar` quan baixa la munició, `situacio('mort')`/`('reneix')` quan
   `jo.viu` canvia, i `situacio(id)` per cada `v.situacio.id` / `v.situacions[].id` nou.
   Entén també l'`estat` antic (`'nit'`, `'final'`…).
3. `BandaSonora.alFotograma(x, z)` — dins el bucle de render, amb la posició del
   jugador (junt amb `so.escolta`): calcula la distància al zombi no mort més
   proper de l'última vista i crida `amenaça()` (marca `persegueix` si l'estat és
   `persegueix`/`ataca`).

Crides manuals que l'adaptador **no** pot endevinar:
- targeta d'un altre jugador a la pantalla de resultats (hover/clic):
  `BandaSonora.rolTargeta(rol)`;
- persecució explícita fora del servidor: `situacio('persecucio')` … `situacio(null)`.

## Proves

- `node --test tests/banda-sonora.test.js` — lògica: taula situació→música
  completa per a totes les situacions i els 4 rols, fases, amenaça, adaptador.
  (Si existeix `public/situacions.js`, comprova que cada entrada té música.)
- `node tests/banda.prova.js` — Chromium real amb autoplay: fases, situacions,
  rols, amenaça, stingers, crossfade, mute/volum, autoplay (sense la bandera, no
  hi ha context fins al clic). Mesura RMS, pic (clipping), NaN, salts (clicks),
  centroide i empremta espectral amb un `AnalyserNode`. Informe a
  `tests/so-resultats.json`. Es pot executar sense el servidor del joc.
- `node tests/banda.prova.js --servidor` i obrir `/banda-prova.html` per
  escoltar-ho a mà (botons de tot, espectre en directe, tecla M).
