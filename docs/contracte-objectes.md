# Contracte dels OBJECTES ÚTILS i l'INVENTARI (afegit a `contracte-zombis.md`, no el trenca)

Regla de Pau: **molt net**. Cap barra permanent, cap rètol, cap tooltip fix.
Codi: `server/objectes.js` (dades + regles), `public/inventari.js` + `inventari.css` (client), `tests/objectes.test.js`.

## Catàleg (10 objectes, cadascun amb un efecte únic)
| id | efecte | què fa |
|----|--------|--------|
| farmaciola | cura | +60 vida a tu |
| adrenalina | estabilitza | cura a l'acte un ferit crític (fitxa real roja) a <4,5 m, sense minijoc |
| sedant | adorm | zombi més proper (<8 m) atordit 10 s (el zero, 4 s) |
| llanterna | il·lumina | 75 s de llum; zombis a <7 m van a la meitat de velocitat |
| clau | obre | obre l'armari de seguretat tancat més proper (<3,2 m) |
| municio | recarrega | +6 bales a la pistola (cal portar-la) |
| armilla | protegeix | -60 % dany als propers 4 cops |
| radio | revela | 20 s: posició dels zombis (resplendor vermell) i ferits per entrar |
| desfibril·lador | reviu | reanima un company mort al moment (mitja vida, on va caure) |
| antidot | desinfecta | cura la infecció d'un ferit proper; davant el zombi zero (<5 m) li treu 12 de vida |

Cada ítem: `{id, nom, descripcio, efecte, usos:1, raresa:'comuna'|'poc comuna'|'rara', apilable, max, color, llocs}`.
`GET /api/objectes` -> `{ranures:6, objectes:[...sense llocs], mobles:[...], baldes, mides}` (el client no té cap còpia).
Retirats per la regla «el mínim que tingui sentit»: piles, bengala, barricada (duplicaven llanterna/sedant).

## Mobles i repartiment
- `MOBLES_OBJ`: 36 mobles (prestatge, armari, mesita, carro) contra parets + 22 punts de `terra`. Triats contra la planta: lluny de portes (2,6 m), llits de la nit (`RESERVA_LLIT`), `MOBLES`, `GENT` i objectes de `mon.js`.
- Cada moble té baldes reals (`BALDES`): els objectes surten a la `y` de la balda.
- Armaris `tancat:true` (a MAGATZEM): cal una `clau`; el material bo (desfibril·lador, antídot, munició, adrenalina, armilla) hi va de nit 2+.
- Repartiment DETERMINISTA per `(p.llavor, nit)`: nit 1 = 14 objectes, 2 = 18, 3 = 22, 4 = 26, per pes de raresa i repartits per sales.
- Nit 4 garantit: 2 antídots i 4 caixes de munició a llocs oberts i sales diferents. Nits 2+: una clau a un lloc obert.
- Es reparteix mandrosament (`assegura(p)`) quan canvia `p.nit`; l'inventari es conserva entre nits, els efectes no.

## Estat a la vista (`sales.vista`)
- `objectes: [{id, tipus, x, y, z, tancat?}]`
- `jo.inventari: [{tipus, n}]` (màx. 6 ranures; apilables fins a `max`)
- `efectes: {llanterna?:segons, armilla?:cops, radio?:segons}`, `radar: {zombis:[{x,z,boss}], ferits_per_entrar}|null` (només amb ràdio)
Estat intern: `p.obj` (només arrays/números, es pot desar a JSON).

## Accions HTTP (cos `{codi, rol, ...}`; posició = la del servidor, `sales.onEs`)
- `POST /api/nit/agafa-objecte {id}` -> `{ok, tipus, nom, inventari}` · errors 409: massa lluny, tancat, mans plenes, ja no hi és
- `POST /api/nit/usa-objecte {tipus, objectiu?}` -> `{ok, tipus, efecte, text, inventari}`; només gasta l'exemplar si l'efecte s'aplica
- `POST /api/nit/deixa-objecte {tipus}` -> `{ok, id, inventari}` (cau als peus)
Només a la nit i viu. Qui mor deixa caure tot l'inventari (`moriu`). `nitStats.objectesUsats` s'incrementa.

## Ganxos a les regles (mínims)
- `nit.fesMal`: `objectes.reduceixDany` (armilla) i `objectes.moriu`
- `zombis.pas`: `objectes.factorZombi` (llanterna) a la velocitat
- `sales.vista` (afegeix els camps) i batec (`objectes.botsPas`) · `index.js` (rutes)
- Efectes sobre zombis/ferits/jugadors: `adaptador()` a `objectes.js` (un sol lloc que sap on viuen: `p.jugs`, `p.zombis`, `p.ferits`).

## Bots (sense LLM)
`botTick`: recull el que té a <1,9 m; vida <45 % farmaciola; zombi <5 m sedant; <9 m llanterna/armilla; pistola <3 bales munició; adrenalina i desfibril·lador quan toca. Equilibri mesurat (`tests/objectes-equilibri.prova.js`): +2 punts de victòria aprox.

## Client (tecles; amb el punter capturat no hi ha clics)
- **E** agafa el que mires (<2,4 m): només surt una «E» petita.
- **1-6** tria ranura i en mostra la icona uns 1,8 s (petita, avall a la dreta). **R** o clic dret el fa servir; **G** el deixa.
- **TAB mantingut** obre l'inventari (descripció de la ranura triada); en deixar-lo, desapareix.
- Món: models procedurals distints per tipus + resplendor suau que respira; llanterna = SpotLight a la càmera; ràdio = resplendor vermell sobre els zombis (sense profunditat).
- Hooks a `joc-nit.js` (8 línies): import, `munta`, `aplica`, `bucle`, tecles/`amunt`, clic dret, `premE`, `desmunta`.
