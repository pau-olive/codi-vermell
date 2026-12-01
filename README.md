<p align="center"><img src="docs/cover.png" alt="Codi Vermell" width="100%"></p>

# Codi Vermell

Joc 3D cooperatiu de navegador, en català: quatre persones de guàrdia en un hospital comarcal aguanten quatre nits de ferits, infectats i zombis, cadascuna amb una part de la informació i un objectiu privat.

[![Llicència: MIT](https://img.shields.io/badge/llic%C3%A8ncia-MIT-blue.svg)](LICENSE)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-f7df1e)
![Three.js](https://img.shields.io/badge/Three.js-r160-000000)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A518-339933)
![Estat](https://img.shields.io/badge/estat-funcional-brightgreen)

**Demo jugable:** https://pau-olive.github.io/codi-vermell/ (un jugador, els altres tres càrrecs els juga la màquina; cal un navegador amb WebGL).

> **Resumen en castellano.** Codi Vermell es un juego 3D en primera persona que se juega en el navegador, hecho como
> proyecto de clase. Sois cuatro de guardia en un hospital durante cuatro noches: primero entran heridos, luego
> infectados, después zombis y, la cuarta noche, el zombi cero. Cada cargo (Dirección, Enfermería, Logística y
> Comunicación) tiene una habilidad, ve solo parte de la información y tiene un objetivo privado que choca con el del
> grupo. Los cargos libres los juegan agentes sin modelo de lenguaje; un director de incidentes y un evaluador final
> pueden usar un LLM (OpenRouter) con texto local de reserva, y el motor valida todo lo que propone el modelo.
> El servidor es Node.js sin dependencias de producción y hay 353 pruebas automáticas. La demo de GitHub Pages ejecuta
> **el mismo servidor dentro del navegador** (empaquetado con esbuild), así que es el juego real, no una maqueta.
> El resto del README está en catalán, el idioma del juego.

## Què fa

- **Quatre nits de dificultat creixent** (120, 170, 220 i 280 s), cadascuna amb una cinemàtica abans i uns resultats després. Una partida dura uns 14-15 minuts.
- **Informació asimètrica de debò**: el servidor només envia a cada càrrec el que li toca (`sales.vista()`), no s'amaga res amb CSS. L'estat real d'un ferit només el veu qui l'ha mirat.
- **Equips d'1 a 4 persones** des de dispositius diferents amb un codi de sala de 4 lletres; els càrrecs buits els juguen agents (percepció, camins, curar, fugir, disparar).
- **Situacions i minijocs d'equip** amb seients (A-D): cada seient veu una part del problema i s'ha de resoldre parlant (micròfon o xat).
- **IA de llenguatge acotada**: un director d'incidents escriu la cinemàtica de cada nit a partir de l'estat real i un avaluador final explica les conseqüències per càrrec. Sortida en JSON validada; si falla o no hi ha xarxa, text local a l'instant.
- **Funciona sense internet**: servidor, models 3D, fonts i veus són al repositori. `CV_MODE=local` no fa cap crida a fora.

## Captures

Captures reals de la demo de GitHub Pages (Chromium headless amb SwiftShader, per això la llum és la del perfil de qualitat baix).

| Portada | Sala i càrrecs |
|---|---|
| ![Portada](docs/screenshots/01-portada.png) | ![Sala](docs/screenshots/02-sala.png) |
| **Cinemàtica de la nit 1** | **La nit: control d'infermeria** |
| ![Cinemàtica](docs/screenshots/03-cinematica.png) | ![Nit](docs/screenshots/04-nit.png) |
| **Tutorial integrat** | **Resultats de la nit** |
| ![Tutorial](docs/screenshots/03a-tutorial.png) | ![Resultats](docs/screenshots/06-resultats.png) |
| **Nit 2: pistola i fitxa d'un pacient** | **Cinemàtica de la nit 3 amb l'objectiu privat** |
| ![Nit 2](docs/screenshots/07-nit2.png) | ![Nit 3](docs/screenshots/08-cinematica-nit3.png) |

<p align="center"><img src="docs/screenshots/joc.gif" alt="Recorregut per les pantalles del joc" width="640"><br><sub>Recorregut per les pantalles d'una partida (les mateixes captures, en seqüència).</sub></p>

## Arquitectura

```mermaid
flowchart LR
  subgraph Navegador
    UI[menu.js / joc-nit.js<br>HUD, minijocs, so]
    R3D[Three.js<br>hospital, gent, zombis]
  end
  subgraph Servidor["server/ (Node, sense dependències)"]
    API[index.js<br>API JSON]
    S[sales.js<br>sales, batec, vista per càrrec]
    N[nit.js<br>regles pures]
    AG[companys.js · zombis.js<br>agents sense model]
    SIT[situacions-nit.js · infeccio.js · objectes.js]
    IA[ia-nit.js + llm.js<br>director i avaluador]
  end
  LLM[(OpenRouter<br>opcional)]
  UI -- fetch /api/nit --> API --> S --> N
  S --> AG
  S --> SIT
  S --> IA -. "si hi ha clau" .-> LLM
  IA -- "text local si falla" --> S
```

- **El motor decideix i els agents proposen.** `nit.js` són funcions pures amb el rellotge injectat; tot el que fa un agent o el model passa per les regles i la validació.
- **`sales.js`** guarda cada partida a memòria, fa batre la simulació cada 500 ms i construeix la vista filtrada de cada càrrec.
- **Demo estàtica**: `estatic/servidor-navegador.js` empaqueta `server/` amb esbuild (amb `fs`, `path`, `vm` i `http` substituïts per versions mínimes) i intercepta `fetch('/api/...')` cap a la mateixa taula de rutes de `server/index.js`.

```
Node (multijugador)                    GitHub Pages (un jugador)
navegador --HTTP--> server/index.js    navegador --fetch interceptat--> server/ empaquetat a la pestanya
```

## Tecnologies

- JavaScript (mòduls ES al client, CommonJS al servidor), HTML i CSS sense framework
- Three.js r160 allotjat al repositori (`public/vendor/`), postprocessat, LOD i culling propis
- Node.js 18+ amb només mòduls natius (`http`, `fs`)
- Web Audio (música i efectes sintetitzats), Web Speech (veu de recanvi)
- OpenRouter (opcional) per al director d'incidents i l'avaluador final
- Blender 4.5 + MakeHuman/MPFB per als models (scripts a `eines-3d/`)
- Proves: `node:test` i Playwright; esbuild per a la demo estàtica; GitHub Actions per publicar-la

## Posada en marxa

Requisits: Node.js 18 o superior. Per jugar no cal `npm install` ni internet.

```bash
git clone https://github.com/pau-olive/codi-vermell.git
cd codi-vermell
CV_MODE=local node server/index.js
```

Obre http://localhost:4310. Per jugar en equip, la resta entra des del seu dispositiu a `http://<ip-de-la-màquina>:4310` amb el codi de la sala.

### Configuració

Totes les variables són opcionals i estan a [.env.example](.env.example) (sense cap clau): `cp .env.example .env`.

| Variable | Per defecte | Què fa |
|---|---|---|
| `CV_MODE` | (buit) | `local` no fa cap crida a cap servei de fora |
| `CV_PORT`, `CV_HOST` | `4310`, `0.0.0.0` | On escolta el servidor |
| `CV_SEGONS_RONDA` | `150` | Durada de la nit 1 (la resta s'escalen) |
| `OPENROUTER_API_KEY` | (buit) | Activa el director d'incidents i l'avaluador amb model. Sense clau, banc local |
| `CV_MODEL`, `CV_MODELS_RESERVA` | models gratuïts | Cadena de models d'OpenRouter |
| `CV_IA_INCIDENT_MS`, `CV_IA_FINAL_MS` | `9000`, `25000` | Termini dur de cada agent amb model |
| `CV_EDGE_TTS` | `~/.venv-tts/bin/edge-tts` | Veu en off neuronal de les cinemàtiques. Si no hi és, la posa el navegador |

### Demo estàtica (la mateixa que GitHub Pages)

```bash
npm install --include=dev      # esbuild i Playwright (només de desenvolupament)
npm run estatic                # genera _site/
python3 -m http.server 4311 -d _site   # o qualsevol servidor de fitxers
```

Obre http://localhost:4311. El workflow `.github/workflows/pages.yml` fa el mateix (proves + `npm run estatic`) a cada push a `main` i ho publica.

## Ús

| Tecla | Què fa |
|---|---|
| WASD + ratolí | Moure's i mirar (clic per capturar el punter) |
| E | Mirar un llit (curt), curar-lo (mantingut), agafar objectes o una pistola |
| F o clic | Disparar (amb pistola) |
| Q | Habilitat del càrrec |
| 1-6, R, G, X | Inventari: triar, usar, deixar, llançar a un company |
| C (mantingut) / B | Netejar una sala infectada / sellar la porta més propera |
| V (mantingut), T | Parlar pel micròfon, xat de text |
| N, P, J, ESC | Minimapa, ajustos, resum, pausa |

Flux: **Jugar** obre una sala; tria càrrec (Direcció, Infermeria, Logística o Comunicació) i **Començar la nit**. La primera ronda és un tutorial curt (ESPAI el salta). El mode clàssic del primer prototip (cinc fases amb votacions) es conserva a `/vell.html`.

### Proves

```bash
npm install --include=dev
npm run prova                                  # 353 proves unitàries i d'integració (~1 min)
node tests/zombis-equilibri.prova.js 200       # 200 partides senceres amb 4 bots
npm run prova:robustesa                        # 27 casos de la capa de llenguatge
npx playwright install chromium
npx playwright test --config tests/e2e/playwright.zombis.config.js   # extrem a extrem
```

Les proves arrenquen el servidor en mode local: són deterministes i no toquen la xarxa. Detall a [tests/QUE-ES-PROVA.md](tests/QUE-ES-PROVA.md).

## Estructura del repositori

```
server/        Regles (nit.js), sales, agents, zombis, situacions, infecció, objectes, IA i API HTTP
public/        Client: Three.js, HUD, minijocs, so, models GLB (public/model/) i veus
prompts/       Prompts versionats amb esquemes JSON: v2-nits/ (joc actual) i v1/ (mode clàssic)
estatic/       Empaquetat del servidor per al navegador i construcció de la demo de Pages
tests/         Proves unitàries, d'equilibri, de robustesa i e2e amb Playwright
eines-3d/      Scripts de Blender i de mesura (hospital, mobiliari, persones, conversió de models)
docs/          Dossier de disseny, fitxa comercial, contractes i notes tècniques de cada part
entrega/       Paquet portable per a Windows i guió de la defensa
video/         Scripts del vídeo de demostració (gravació amb Playwright, veus i muntatge amb ffmpeg)
```

## Decisions tècniques

- **El model de llenguatge només escriu text.** El director d'incidents i l'avaluador retornen JSON que el codi valida (claus exactes, longituds, cap informació privada) i repara si pot. Si no arriba a temps (9 s / 25 s) o no passa la validació, surt el text local i ningú ho nota. Cada text porta `origen: "ia"` o `"local"`.
- **Informació privada filtrada al servidor**, no amagada al client: `sales.vista(sala, rol)` construeix una vista diferent per a cada càrrec. És el que fa que el joc d'informació asimètrica no es pugui fer trampes amb les eines del navegador.
- **Zero dependències de producció.** Només mòduls natius de Node: el dia de la defensa s'arrenca amb `node server/index.js` sense `npm install` ni xarxa.
- **La demo de Pages és el servidor real.** En comptes de mantenir un fals servidor per al navegador, esbuild empaqueta `server/` sencer i un `fetch` interceptat crida la mateixa taula `RUTES` de `index.js` amb petició i resposta fetes a mida.
- **Equilibri mesurat, no intuït.** `tests/zombis-equilibri.prova.js` juga centenars de partides amb bots i s'ajusten les nits fins a una victòria al voltant del 63 % (darrera mesura: 63,0 % en 200 partides).

## Estat i següents passos

Funcional. Projecte acadèmic acabat i defensat; el joc es pot jugar de cap a peus en local i a la demo.

- La demo de GitHub Pages és d'un sol jugador: les sales viuen a la pestanya, així que l'enllaç de sala no serveix per convidar ningú. Per jugar en equip cal el servidor de Node.
- Al Chromium sense GPU (SwiftShader) el joc va a pocs fotogrames; amb gràfica normal va a 60 fps (mesures a `docs/rendiment.md`).
- L'equilibri està mesurat amb bots; amb persones no.
- Pendent: registrar partides amb jugadors externs i passar els textos d'interfície a més idiomes.

## Llicència

Codi sota llicència [MIT](LICENSE), Pau Olivé.

Els recursos de tercers mantenen la seva llicència: models 3D, textures i objectes de MakeHuman, Poly Haven, ambientCG i Wikimedia Commons (CC0 i domini públic) i de Sketchfab (CC BY 4.0). L'atribució completa és a [public/model/CREDITS.txt](public/model/CREDITS.txt), que el joc també mostra a la pantalla de crèdits. Three.js és MIT. Les textures de cara dels zombis (models v3) són generades amb IA i la veu de les cinemàtiques és síntesi neuronal. L'Hospital Comarcal de Sant Aurèol i tots els fets del joc són ficció.

## Autor

Pau Olivé - https://pau-olive.github.io - https://github.com/pau-olive
