# Infecció de sales — disseny, equilibri i mapa de sons

Codi: `server/infeccio.js` (regles), `public/infeccio3d.js` (visual), ganxos mínims a `nit.js`, `zombis.js`, `companys.js`, `objectes.js`, `sales.js`, `index.js`, `joc-nit.js`, `ajustos.js`. Contracte de dades: secció «Infecció de sales» de `docs/contracte-zombis.md`.

## Model
Grau 0..3 per sala → nivell 0 neta, 1 contaminada, 2 infectada, 3 niu. Pas d'1 s (`infeccio.avanca`, des de `nit.actualitza`). Estat a `p.inf` (JSON simple, es desa amb la sala). Daus propis (mulberry32 amb la llavor de la partida i la nit): no toca `p.rng`, la partida és repetible.

Veïnat (graf de portes): uci–quirofan, uci–urgencies, quirofan–magatzem, urgencies–magatzem, urgencies–coordinacio, magatzem–infermeria, coordinacio–infermeria, coordinacio–entrada, infermeria–entrada.

Entre nits: es conserva el 75 % del grau; les sales ≥ 1 sumen +0,25; les ≥ 2 empenyen els veïns (+0,15); una sala nova (veïna d'una infectada) s'infecta a 1,0; la nit 4 força un niu (la pitjor, 2,6) i una altra sala ≥ 2 i limita la resta per sota del nivell 3.

## Equilibri (200 partides, 4 bots)
Els números canvien quan altres agents toquen `nit.CFG` (durades, ferits, boss). Mesures d'aquesta feina (21/10/2026):
- Sense infecció (`CV_SENSE_INFECCIO=1`): 89,0 % de victòria; morts de jugador per nit 0,00 / 0,01 / 0,23 / 1,25 (amb el `nit.CFG` de l'altre agent: boss 70, nits 120/170/220/280 s).
- Amb infecció (valors per defecte de `CFG`): **66,0 %** de victòria; morts per nit 0,00 / 0,01 / 0,79 / 3,94; brots de zombis per nit 0 / 0,3 / 1,5 / 3,5; ferits infectats per la sala 0 / 0,14 / 0,9 / 1,2; reaparicions a la nit 4: 2,9 per partida.
- La infecció està calibrada contra aquest `nit.CFG`, sense tocar `boss.vida`; si l'altre agent el retoca, cal tornar a mesurar.
- Palanques per retocar: `CFG.creix`, `CFG.brotCada`, `CFG.brotNit4`, `CFG.brotMaxVius`, `CFG.zombiVel`, `nit.CFG.boss.vida` (±1 punt de vida del boss ≈ ±2,5 punts de victòria).

## Controls (cap indicador a pantalla)
- **C** (mantenir) neteja la sala; **B** sella la porta més propera; **R** amb antídot desinfecta. Configurables a Ajustos (`netejar`, `sellar`).
- Una sola pista (`flaix`) la primera vegada que s'entra en una sala de nivell ≥ 2 (es recorda a localStorage).

## El que es veu (client)
| grau | què |
|---|---|
| 0,1-1,5 | taques de llim al terra, tolls de sang, esporades verdoses fines; llum un 20 % més fluixa i verdosa; boira lleugerament verda i més curta |
| 1,5-2,5 | venes al terra i a les parets (creixen segment a segment), floridura al sostre, cortines esquinçades que cauen, llits tacats, llums que parpellegen; boira espessa |
| 2,5-3 | niu al racó (massa orgànica que batega amb doble batec, tentacles al sostre i les parets), llum vermella molt fluixa, esporades rogenques |
El client segueix `grau` amb un lleuger retard (0,35 graus/s, ×2,2 si el salt és gran): no hi ha salts. El minimapa tenyeix la sala de verd i després de vermell (subtil, sense llegenda). Qualitat: `particules` retalla les esporades i `sang` desactiva tolls i taques de llit.

## Mapa esdeveniment → so (`public/sfx.js` ja ho porta: categoria `infeccio`)
| esdeveniment (`vista.infeccioEv.tipus`) | so | notes |
|---|---|---|
| `nivell` (puja) | `inf.puja` | stinger, més fort com més a prop de la sala |
| `baixa` | `inf.baixa` | alleujament |
| `nido` | `inf.nido` | gran batec i cant greu (3D al centre de la sala) |
| `nido.mort` | `inf.nido.mort` | xiscle estrangulat i silenci |
| `ferit` | `inf.ferit` | espasme humit |
| `brot` | `inf.brot` | 3D a `x,z` del zombi |
| `sella` / `infeccioPortes` | `inf.sella` | tanc, barres i vapor, 3D a la porta |
| `desinfecta` | `inf.neteja` | polvoritzador i fregat |
| ambient per nivell de la sala on ets | `inf.ambient.1/2/3` + `inf.respira`, `inf.goteig`, `inf.clic`, `inf.xiuxiueig`, `inf.batec` (niu) | capes que es barregen amb `intensitatsInfeccio(vista.infeccio, x, z)`; `inf.entra` / `inf.surt` en creuar la porta |
Els noms que apareixen a la petició (`infeccio.nivell`, `infeccio.nido`…) són els tipus d'esdeveniment del servidor (`nivell`, `nido`, `brot`, …).

## Pendent / limitacions
- Els taulons de les portes sellades són només visuals: ni zombis ni jugadors hi topen.
- La neteja d'equip no té minijoc propi (és mantenir tecla); es podria lligar a una situació de nit.
- No s'ha pogut mesurar fps reals (swiftshader); el cost és ~6-12 malles per sala infectada i cap llum real nova.
