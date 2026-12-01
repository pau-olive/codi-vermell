# Rendiment (nit amb zombis)

Mesura: `node eines-3d/mesura-rendiment.js <etiqueta>` (Chromium amb swiftshader, 1280x720, sense GPU; els fps absoluts no valen, la proporció sí).

| | abans | després |
|---|---|---|
| PointLight a l'escena | 37 | 6 (piscina, nombre fix) |
| fps (programari) | 0,47 | 1,7-2,0 (x4) |
| draw calls | 861 | 839-861 |
| triangles | 484 k | 468-484 k |
| càrrega fins al motor | 1,5 s | 0,6-1,0 s |
| descàrrega | 17,9 MB | 18 MB |

## Segona passada (geometria, carrega)

| | abans | despres |
|---|---|---|
| draw calls | 861 | 500-560 |
| triangles | 484 k | 250-270 k |
| PointLight | 37 | 6 |

- Persones amb esquelet: LOD per distancia (a mes de 10 m geometria decimada per agrupacio de vertexs en graella de 4 cm; peces petites com ulls o boca amagades; a mes de 38 m no es dibuixen) i no es dibuixen les persones dins d'una sala tancada si ets fora (o al reves). Skinned malles dibuixades: 262 -> 67.
- Mobiliari quiet: fusionat per material i cel.la de 14 m (mergeGeometries), un cop capturats els reflexos (`Motor3D.fusionaMobiliari`). Les pantalles que parpellegen no es fusionen.
- Zombis: fora els PointLight del boss i de les pistoles (el far i l'anell ja es veuen sols).
- Barra de carrega: `public/carrega.js`, una linia de 2 px a dalt, sense text, amb el progres real de les descarregues GLB (s'enganxa a `GLTFLoader.load`). S'esvaeix en acabar.
- Els nombres de draw calls varien entre mesures perque la gent es mou; no s'arriba als 250 calls: queden els trossos de mobiliari fusionats per cel.la (~100), la gent amb peces rigides (~170) i l'arquitectura (~60).

## Portàtil amb GPU
No s'ha aconseguit mesurar en remot. Els fps reals sobre Intel queden SENSE verificar.

## Models de zombi
Encara no existeixen `public/model/zombi.glb`, `zombi-boss.glb` ni `pistola.glb`; `zombis.js` els carrega quan hi siguin i mentrestant fa servir el cos procedural.

## Primera passada
- Llums: els 31 llums de sala/passadís són virtuals (parpelleig i batec iguals); a cada fotograma els 6 més propers a la càmera s'assignen a 6 PointLight reals. El shader paga per llum, i aquest és el canvi gros.
- Resolució adaptativa (pixelRatio màx. 1,5; baixa fins a 0,6 si <45 fps, puja si >58). Cap indicador a pantalla; log a consola només amb `?depura`.
- Càmera far 160 -> 80 (la boira acaba a 74).


## Qualitat grafica (API per al panell d'ajustos)

Modul `public/qualitat.js` (tambe `window.Qualitat`) i `Motor3D.aplicaQualitat()`. Tot s'aplica en calent, sense recarregar; no hi ha cap indicador a pantalla (fps nomes amb `?depura`).

```js
Qualitat.preset('baix'|'mig'|'alt'|'ultra')  // tambe accepta baixa/mitjana/alta
Qualitat.set({ ombres: 'reals', fps: 60 })    // canvis propis sobre el preset
Qualitat.get('escala'); Qualitat.tot(); Qualitat.on((clau, valor, tot) => ...)
Qualitat.ESQUEMA                              // tipus, limits i noms de cada opcio
```

Opcions (`Qualitat.ESQUEMA`): escala (0,5-1,5), fps (0/30/60), ombres (cap|reals), ombraMida (512-4096), antialias (cap|msaa), distancia (50-160), boira (0,6-1,6), anisotropia (1/4/8/16), lod (0,5-2), particules (0-1), sang, llums (2-12, llums reals), fov (60-110), brillantor i contrast (0,7-1,4, filtre CSS del canvas), grano (0-0,15; superposicio opcional, 0 per defecte), auto (resolucio adaptativa).

Relacio amb `Ajustos`: si el panell hi es, `Qualitat.get` llegeix primer `Ajustos.get('qualitat.<clau>')` i despres les claus que el panell ja te (escalaRender, limitFps, ombres, antialias, distancia, lod, particules, sang, fov, textures->anisotropia, grano); el que el panell no te (ombraMida, boira, llums, brillantor, contrast) ve del preset. `Ajustos.on('canvi')` fa que el motor reapliqui; `Qualitat.preset()` escriu `Ajustos.set('qualitat', ...)`. El motor porta ell mateix el limit de fps (`motor.__cvFps = true`), aixi que el panell no ha d'embolcallar `motor.pas`.

Autodeteccio: els primers segons (a partir d'1,5 s, finestra de 4 s) mesura els fps: >=56 alt, >=38 mig, si no baix. Nomes la primera vegada (despres respecta el que triï el jugador). La resolucio adaptativa continua (baixa fins a 0,6x l'escala si no hi arriba al limit).

Presets: baix (0,6x, 30 fps, sense ombres, 3 llums, LOD 0,6), mig (0,85x, 60 fps, 4 llums), alt (1x, ombres reals 1024, MSAA, 6 llums), ultra (1,25x, ombres 2048, 8 llums, LOD 2, distancia 110).

NO implementat (no hi ha cap llibreria de postproces al repositori): SSAO, bloom, FXAA/SMAA, contacte d'ombres, mida de textura 1k/2k en calent (la `textures` del panell nomes marca l'anisotropia), vsync (el decideix el navegador). MSAA nomes s'aplica en crear el motor (cal recarregar). Les ombres reals son de la llum de lluna (suau) sobre mobiliari i gent; l'arquitectura porta la llum cuita.

Frontera amb `ajustos.js`: el panell encara escriu `motor.camera.far/fov` i `motor.ratioMax`; coincideixen amb els valors de `Qualitat` perque venen de les mateixes claus.
