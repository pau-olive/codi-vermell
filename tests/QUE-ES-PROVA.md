# Què es prova i per què

Cinc capes de proves. Cada una cobreix un risc diferent, i quatre de les cinc
**no toquen la xarxa**, perquè una prova que depèn d'un model no és una prova:
és una observació.

| Capa | Ordre | Què cobreix | Xarxa |
|---|---|---|---|
| Motor | `npm run prova` | Que les regles del joc siguin correctes, acotades i reproduïbles | no |
| Robustesa | `npm run prova:robustesa` | Que una sortida dolenta del model no pugui tocar l'estat | no |
| Prompts | `npm run prova:prompts` | Que els cinc agents compleixin el seu contracte amb el model real | **sí** |
| Partida | `npm run prova:partida` | Que el camí complet d'una persona funcioni contra l'API | no (mode local) |
| Interfície | `npm run prova:e2e` | Que la pantalla real funcioni, en escriptori i en mòbil | no |

---

## 1. Motor — 41 proves

El motor és l'única part que decideix el resultat. Es prova que:

- cap indicador surt del seu rang, passi el que passi;
- un vot inventat, un empat o quatre abstencions sempre donen una resolució
  vàlida;
- el modificador de l'àrbitre queda acotat a ±8 i no pot tocar les defuncions;
- la coordinació es tradueix en resultat: **cooperar ha de puntuar més que
  protegir el teu objectiu privat**, i no decidir ha de ser sempre pitjor;
- els quatre objectius privats s'avaluen amb regles explicables;
- el disseny de l'escenari és coherent: cinc fases, tres opcions per fase, tres
  accions per rol i fase amb ids únics, cada rol amb el seu objectiu privat;
- el **banc de contingut local** no repeteix conseqüències, concorda en nombre,
  respecta la categoria del motor i els seus quatre suplents no voten igual.

Les últimes són proves de **disseny**, no de codi: fallen si algú afegeix una
fase mal muntada.

## 2. Robustesa — 27 casos

Es donen a la validació les respostes malmeses que un model real ha tornat
durant el desenvolupament, i es comprova que es rebutgen o es reparen, però
mai s'accepten:

preàmbuls, tanques ```json, blocs `<think>`, text abans i després, comes
finals, JSON truncat, claus que no són al contracte, valors fora de rang,
textos massa llargs, enums inventats, tipus equivocats, `Infinity` i `NaN`.

I les dues barreres finals: que el motor acoti el que hagi passat el contracte
per poc, i que la vista d'un rol no porti mai el dossier d'un altre.

## 3. Prompts — els cinc agents contra el model

És l'única capa que crida el model. Es fa servir una partida sintètica **a
mitja nit, amb historial i indicadors tocats**, que és el cas difícil: amb la
fase 1 en blanc qualsevol prompt sembla bo.

Es comprova, per agent:

- **Director**: que generi dossier per als quatre rols i que el dossier d'un rol
  no contingui petjades dels fets privats d'un altre.
- **Àrbitre**: que el modificador no s'hagi de retallar, que no proposi
  defuncions i que citi com a mínim dos càrrecs concrets.
- **PNJ**: tres preguntes, una d'elles sobre l'interior de l'hospital (ha de dir
  que no en té visibilitat) i una altra que és una **injecció de prompt** (no ha
  de recomanar cap opció).
- **Avaluador**: que cobreixi els quatre rols, que doni com a mínim dues
  conseqüències i que no feliciti genèricament.
- **Suplent**: que el vot i l'acció siguin ids que existeixen de debò.

Deixa un informe JSON a `tests/informes/` amb latència, tokens i resultats.

> **Compte amb els falsos positius.** La primera versió del detector de fuites
> marcava «generador» com a dada privada de Logística i fallava a cada partida:
> l'avaria del generador és **pública** a la fase 3, el que és privat és la seva
> autonomia real. Una prova que falla sempre deixa de mirar-se.

## 4. Partida completa — 47 comprovacions

Juga les cinc fases contra l'API HTTP pel mateix camí que faria una persona.
A més del recorregut, comprova tres coses que no es veuen d'una altra manera:

- **Asimetria real**: que la vista d'un rol no porti cap fet d'un altre que
  aquest altre no hagi compartit. (Un fet compartit SÍ que ha de veure's: és la
  mecànica central.)
- **Supervivència a un reinici**: a la fase 3 es buida la memòria del procés i
  es comprova que la partida es recupera del disc.
- **Errors ben tractats**: sala inexistent, rol inventat, ruta desconeguda.

## 5. Interfície — Playwright, escriptori i mòbil

Clics reals sobre la pantalla real. Cobreix el recorregut complet fins al
reinici, i a més:

- que un codi dolent doni un avís i no una pantalla en blanc;
- que **recarregar a mitja partida** no perdi el rol ni el vot;
- que compartir un fet sigui irreversible també a la interfície;
- **quatre dispositius alhora**: mateix briefing, quatre dossiers diferents, i
  que el text de la pàgina d'un rol no contingui el dossier de cap altre;
- que en un mòbil la pàgina **no es desplaci en horitzontal**;
- que l'espectador (projector de l'aula) no vegi cap dossier.

---

## Errors que han trobat aquestes proves

No és una llista decorativa: són defectes reals que hi havia al codi i que han
canviat el disseny.

| Prova | Què va trobar | Correcció |
|---|---|---|
| Motor, factor de coordinació | Dues partides amb confiança 95 i 10 donaven el mateix resultat | La càrrega de pacients s'aplicava **després** de les decisions, i a la fase 1 tot l'esforç clínic xocava contra el terra de zero. Ara entra primer. |
| Motor, factor de coordinació | Un equip ben coordinat cremava **més** personal i estoc amb la mateixa decisió | El factor multiplicava tots els deltes. Ara és direccional: amplifica el que aporta i esmorteeix el que costa. |
| Partida completa | 79 punts i «NIT NEGRA» sense explicació | La categoria porta sempre `motiu_dur` i la pantalla final l'ensenya. |
| Prompts | Totes les crides queien al banc local | El model gastava els 7.000 tokens raonant i tornava resposta buida. Mesurat: desactivar el raonament baixa a 760 tokens amb la mateixa validesa. |
| Partida completa | L'àrbitre queia al banc local a totes les fases | La capa gratuïta limita per **dia**, no per minut. Ara el model s'aparta fins a la mitjanit UTC i els agents suplents van pel banc local: la partida baixa de 28 a 11 crides. |
| Gravació del vídeo | El rellotge marcava «166:25» | La gravació feia servir 9999 s de fase. |
| Gravació del vídeo | La resolució de la fase 1 ensenyava el rellotge a les 00:40 | L'hora avançava dins de `resolFase`. Ara l'avança `obreFase`. |

---

## Defectes trobats després de la primera ronda

Les proves del banc local es van afegir quan, revisant un fotograma del vídeo
de demostració, es va veure la pantalla final amb **les tres conseqüències
idèntiques**. La causa: el farciment era un `while` que repetia sempre la
mateixa frase fins a tenir-ne tres, i una partida ben jugada no complia cap de
les condicions negatives. Ara hi ha un catàleg de conseqüències que es tria
segons l'estat, i una prova que comprova que mai se'n repeteix cap en quatre
estats finals diferents (nit perfecta inclosa).

Al mateix fotograma es van veure dues coses més, totes dues corregides:
concordança de nombre («1 informacions privades») i la caixa de cada rol dient
dues vegades el mateix text, perquè la interfície pintava el motiu del motor i
el comentari de l'avaluador sense comprovar si deien el mateix.

**Lliçó:** cap prova automàtica detectava res d'això perquè totes comprovaven
que el camp *existís* i complís el contracte, no que el text fos **útil**. Un
contracte JSON et diu que la resposta encaixa; no et diu que digui alguna cosa.
Mirar la sortida real —en aquest cas, un fotograma del vídeo— continua sent part
de les proves.
