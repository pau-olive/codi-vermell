# Guió del vídeo de demostració — CODI VERMELL

Durada objectiu: **entre 3 i 5 minuts** (és el que demana el plec de
l'activitat). La durada real la decideix la veu: vegeu «com s'encaixa».

El vídeo es fa sol:

```bash
npm run video      # = node video/grabar.js && bash video/muntar.sh
```

`grabar.js` obre el servidor, obre UNA pestanya amb Playwright i **juga una
nit sencera**: mira la pel·lícula d'obertura, entra a la sala, camina per
l'hospital, mira i cura un ferit, en falseja la fitxa d'un altre, seu a la
reunió i vota. El que es veu al vídeo és l'aplicació de debò jugant-se, no
una maqueta ni un recorregut de pantalles.

## Estructura

| # | Bloc | Imatge | Què s'hi explica |
|---|------|--------|------------------|
| — | Rètol d'entrada | `titol.png` | Portada, 3,4 s |
| 1 | `01-la-nit` | pel·lícula: plans *nit, accident, quatre, ell* | De què va el joc, en vint segons |
| 2 | `02-la-fitxa` | pel·lícula: *fitxa, davant, fitxa* | La fitxa, i per què el joc va de fitxes i no de secrets |
| 3 | `03-hospital` | partida: primera persona | La fletxa, el compte de morts, els colors de lluny |
| 4 | `04-mirar` | partida: minijoc de mirar | Acció 1 — l'estat real només el veus tu |
| 5 | `05-curar` | partida: minijoc de curar | Acció 2 — i per què val tres segons |
| 6 | `06-el-gest` | partida: minijoc de la fitxa | Acció 3 — el cor del joc: tres segons ajupit |
| 7 | `07-et-veuen` | pel·lícula: pla *tres* | Qui passi, et veu |
| 8 | `08-reunio` | partida: la reunió | El registre sense noms i el plànol per sales |
| 9 | `09-agents` | partida: el xat de la reunió | Els agents: de cerca i de llenguatge |
| 10 | `10-equilibri` | cartell `equilibri-1.png` | El problema mesurat: 98 % sense fer res |
| 11 | `11-equilibri` | cartell `equilibri-2.png` | Els quatre canvis: 28 % contra 17 % |
| 12 | `12-final` | partida: la pantalla de final | Qui la liava, i una altra nit |
| — | Rètol de sortida | `final.png` | Tancament, 4 s |

## Com s'encaixa

**La veu mana.** Cada bloc de `narracio.js` es locuta amb un sintetitzador
neuronal (`edge-tts`, veu catalana `ca-ES-EnricNeural`, +8 % de velocitat) i la
durada real del MP3 és la que dura l'escena. Si es retoca una frase, el
muntatge s'hi ajusta sol i no cal tornar a gravar res.

Cada bloc diu d'on surt la seva imatge amb el camp `font`:

* `{ gravacio: 'marca' }` — un tros de la partida gravada, des del marcador
  que `grabar.js` va escriure mentre jugava fins al marcador següent.
* `{ retol: 'nom' }` — un cartell PNG. Només per als números de l'equilibri,
  que són l'única cosa que no es pot ensenyar jugant.

Si la veu d'un bloc és més llarga que la seva imatge, **no es retalla la veu**:
es congela l'últim fotograma. Val més una pausa que perdre mitja frase.

## Per què la pel·lícula d'obertura surt repartida

Tres plans de la cinemàtica expliquen el joc millor que cap partida: el primer
pla de la fitxa roja omplint la pantalla, i el de la persona ajupida sobre un
llit amb una infermera mirant-s'ho des del fons. Es graven tots al principi
—que és quan es veuen— i després van al bloc que els toca, encara que sigui al
mig del vídeo. `talls.js` ho permet a posta: cada bloc va a buscar el seu
marcador i no hi ha cap cursor que obligui a anar endavant.

## Per què es grava una sola pantalla

Perquè les altres tres les juga la màquina **al servidor** i es mouen soles:
des d'una pestanya ja es veuen els companys caminar per l'hospital i es llegeix
el que diuen a la reunió. Gravant-ne quatre alhora, dos dels `.webm` sortien
truncats i mitja pel·lícula quedava en blanc.

## Comprovacions que fa el muntatge

`muntar.sh` acaba mesurant el fitxer i **no es fia del seu propi registre**:

* que el flux de vídeo duri el mateix que el fitxer (hi va haver una versió que
  deia 4:17 i només tenia 98 s d'imatge),
* que la durada caigui entre 3 i 5 minuts,
* i deixa setze fotogrames repartits per tota la durada a `sortida/mostres/`
  per poder-los mirar un per un.
