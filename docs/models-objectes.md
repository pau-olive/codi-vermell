# Objectes i mobiliari realistes d'Internet (v5) — 22/10/2026

Per ordre de Pau («tots els objectes, de l'Internet»): models 3D realistes, PBR, descarregats de **Sketchfab** (API oficial, CC-BY 4.0)
i **Poly Haven** (CC0), reconvertits a GLB optimitzat. **48 models** a `public/model/v5/`. Autors, llicència, URL i UID de cadascun:
`public/model/CREDITS.txt` (secció «v5/objectes i v5/mobiliari»). **Cal mostrar l'atribució CC-BY als crèdits del joc.**
Captures de comprovació (llum de hospital fosc; per cada model: a prop · a escala amb un maniquí de 1,8 m · de cara): `eines-3d/captures/objectes-v5/sheet_1..8.jpg`.

## Convencions (iguals per a tots els GLB)
- **Unitats: metres reals.** Eix vertical Y (glTF). Una sola escala uniforme; no cal tornar a escalar res.
- **Origen: centre de la base** (centre X/Z de la caixa, Y = 0 al terra). Posar el GLB a `(x, 0, z)` el deixa assegut al terra.
- **Davant = +Z** (glTF/three.js): el costat de les portes, de la pantalla o del teclat mira a +Z. `gir = 0` el deixa mirant a +Z, com els mobles actuals.
  Excepció: llits, camilles, la nevera i el cos cobert **no tenen un davant clar**: la dimensió llarga va a l'eix X i el capçal és a −X (vegeu les captures).
- Un sol node de malla per fitxer, amb el nom del fitxer (`farmaciola`, `llit-hospital`...), i els materials originals PBR (color, normal, metall-rugositat). Textures WebP (algunes JPEG) ≤ 1024 px; cap fitxer passa d'1,5 MB excepte el llit d'hospital (1,9 MB).
- **Els objectes de l'inventari són a mida real (5–30 cm): a la mà o al terra es veuen minúsculs.** El client els ha d'escalar per llegir-los (suggerit ×2,5–×3 al món). Els rètols «E» i el resplendor segueixen igual.
- Extensió glTF usada: `EXT_texture_webp` (el `GLTFLoader` de three.js la suporta; en navegadors molt antics, mantenir el model procedural com a recanvi). Cap animació, càmera ni llum.

## 1. Mapa tipus d'inventari → fitxer (`server/objectes.js`, `public/inventari.js`)
| id (`CATALEG`) | fitxer | nota |
|---|---|---|
| `farmaciola` | `objectes/farmaciola.glb` | maleta de primers auxilis verda (Poly Haven); l'accent vermell el posa el resplendor |
| `adrenalina` | `objectes/adrenalina.glb` | xeringa metàl·lica (0,16 m) |
| `sedant` | `objectes/sedant.glb` | pot de pastilles + una càpsula |
| `llanterna` | `objectes/llanterna.glb` | llanterna de mà gran, groga, lent a +Z. Alternativa de tub: `objectes/llanterna-ma.glb` |
| `clau` | `objectes/clau.glb` | clau antiga + cadenat (l'ítem és la parella) |
| `municio` | `objectes/municio.glb` | caixa de cartutxos 10 mm. Alternativa: `objectes/municio-caixa-metal.glb` (la caixa metàl·lica de bales, per als armaris) |
| `armilla` | `objectes/armilla.glb` | armilla antibales tàctica, davant a +Z (textura grisa: la menys bona del lot) |
| `radio` | `objectes/radio.glb` | walkie-talkie dret, pantalla a +Z (0,2 m) |
| `desfibril·lador` | `objectes/desfibril·lador.glb` | DEA portàtil blanc. **El nom té un punt volat (U+00B7)**: a la URL cal `encodeURIComponent('desfibril·lador')` |
| `antidot` | `objectes/antidot.glb` | flascó de vidre amb líquid vermell, tap blanc |
| pistola | — | la fa un altre agent; no s'ha tocat |

| fitxer | font · llicència | triangles | amplada × alçada × fondària (m) | KB |
|---|---|---|---|---|
| `adrenalina.glb` | Sketchfab `e42ed0c1` PUBG Mobile Adrenaline Syringe (CC-BY, Rex) | 2940 | 0.16 × 0.05 × 0.01 | 228 |
| `antidot.glb` | Sketchfab `90d4bead` Lab/medicine bottle (CC-BY, Sousinho) | 1220 | 0.04 × 0.14 × 0.07 | 288 |
| `armilla.glb` | Sketchfab `ce92c014` Combat Vest (CC-BY, csheffield) | 9000 | 0.44 × 0.50 × 0.39 | 808 |
| `clau.glb` | Sketchfab `4db4428c` Old Lock and Key (CC-BY, Tiago Lopes) | 1688 | 0.18 × 0.02 × 0.18 | 627 |
| `desfibril·lador.glb` | Sketchfab `faff5cbb` IPAD SP1 Automated External Defi (CC-BY, R3D Reality) | 4896 | 0.29 × 0.30 × 0.08 | 227 |
| `farmaciola.glb` | Poly Haven `medical_box` (CC0) | 3718 | 0.30 × 0.06 × 0.20 | 397 |
| `llanterna.glb` | Poly Haven `pastic_torch_6v` (CC0) | 4352 | 0.15 × 0.15 × 0.24 | 320 |
| `llanterna-ma.glb` | Poly Haven `small_plastic_torch` (CC0) | 6000 | 0.10 × 0.05 × 0.22 | 472 |
| `municio.glb` | Sketchfab `d6f4264e` 10mm Ammo Box (CC-BY, VladIG_CG) | 2911 | 0.05 × 0.03 × 0.12 | 430 |
| `municio-caixa-metal.glb` | Poly Haven `ammo_box` (CC0) | 4382 | 0.09 × 0.18 × 0.26 | 276 |
| `radio.glb` | Sketchfab `0b44c0e7` Portable Radio – Walkie Talkie ( (CC-BY, KrylatovKim) | 4841 | 0.07 × 0.20 × 0.04 | 412 |
| `sedant.glb` | Sketchfab `78cd0ddf` Pill Bottle_Morphine medicine bo (CC-BY, Mehdi Shahsavan) | 7817 | 0.14 × 0.14 × 0.07 | 483 |

## 2. Mobiliari: mapa a `MOBLES` (`public/mobiliari.js`) i `MOBLES_OBJ` (`server/objectes.js`)
| tipus actual | fitxer v5 | comentari |
|---|---|---|
| `serum` | `mobiliari/gotero.glb` | suport de sèrum amb bossa i equip (1,9 m) |
| `monitor` | `mobiliari/monitor-ecg.glb` | monitor de constants sobre peu amb rodes i cistella (1,5 m) |
| `tauleta` | `mobiliari/taula-llit.glb` | taula auxiliar de llit regulable amb rodes |
| `carro` (mobiliari.js i `MOBLES_OBJ`) | `mobiliari/carro-medicacio.glb` (calaixos vermells i blancs, colors plans) o `mobiliari/carro-industrial.glb` (metall verd rovellat, més terrorífic) | |
| `cadira` | `mobiliari/cadira-oficina.glb` / `mobiliari/cadira-plastic.glb` | |
| `cadiraRodes` | `mobiliari/cadira-rodes.glb` (seient blau) o `mobiliari/cadira-rodes-b.glb` (vella, rovellada) | |
| `llitera` | `mobiliari/camilla.glb` (camilla d'exploració fosca) | |
| llits de la nit (`llits.js`) | `mobiliari/llit-hospital.glb` (modern, ajustable) o `mobiliari/llit-vell.glb` (de barrots, terror) | capçal a −X |
| `cortina` | `mobiliari/cortina-llit.glb` | biombo amb cortina i rodes |
| `paperera` | `mobiliari/cubell-escombraries.glb` (cubell metàl·lic rovellat) o `mobiliari/bossa-escombraries.glb` | |
| `extintor` | `mobiliari/extintor.glb` | amb peanya (rètol en coreà) |
| `taula`, `taulell` | `mobiliari/taula-oficina.glb` | escriptori metàl·lic 1,5 m |
| `prestatge` (objectes) | `mobiliari/prestatge.glb` | prestatgeria d'acer amb 5 baldes de fusta (1,9 m); **cal mesurar les baldes per ajustar `BALDES`** |
| `armari` (objectes) | `mobiliari/armari-medicines.glb` (taquilla metàl·lica 1,9 m) o `mobiliari/armari-paret.glb` / `armari-paret-b.glb` (de paret, a 1,3–1,5 m) | |
| `mesita` (objectes) | `mobiliari/mesita.glb` | tauleta de nit de fusta amb calaix (0,6 m) |
| `maquina` | `mobiliari/generador.glb` | grup electrogen |
| llums | `mobiliari/fluorescent.glb` | pantalla de 1,2 m, penjar a ~2,6 m |
| portes | `mobiliari/porta-doble.glb` | porta batent doble d'hospital 1,96 × 2,1 m |
| nous (ambient) | `taquilla`, `nevera`, `camilla-quirofan`, `desfibril·lador-mural`, `caixa-fusibles`, `televisor`, `camera-seguretat`, `alarma-incendis`, `crosses`, `cos-cobert` (bossa de cadàver) | |

| fitxer | font · llicència | triangles | amplada × alçada × fondària (m) | KB |
|---|---|---|---|---|
| `alarma-incendis.glb` | Poly Haven `fire_alarm` (CC0) | 2705 | 0.10 × 0.15 × 0.03 | 348 |
| `armari-medicines.glb` | Sketchfab `41f55ae5` Locker (CC-BY, neverfollow81) | 446 | 0.39 × 1.90 × 0.49 | 177 |
| `armari-paret.glb` | Sketchfab `eb03b64d` Metal Wall Cabinet (CC-BY, Andersta Studios) | 2350 | 0.41 × 0.65 × 0.28 | 311 |
| `armari-paret-b.glb` | Sketchfab `3251d739` Medicine Wall Cupboard, Hospital (CC-BY, Medical Modeller) | 354 | 0.44 × 0.60 × 0.23 | 34 |
| `bossa-escombraries.glb` | Poly Haven `trashbag` (CC0) | 4482 | 0.55 × 0.60 × 0.48 | 358 |
| `cadira-oficina.glb` | Sketchfab `b228a29f` Office Chair (CC-BY, Red Fox / nokillnando) | 9450 | 0.73 × 0.95 × 0.70 | 933 |
| `cadira-plastic.glb` | Poly Haven `plastic_monobloc_chair_01` (CC0) | 3356 | 0.62 × 0.85 × 0.61 | 379 |
| `cadira-rodes.glb` | Poly Haven `wheelchair_01` (CC0) | 14000 | 0.71 × 0.95 × 0.94 | 770 |
| `cadira-rodes-b.glb` | Sketchfab `54911b7d` Wheelchair (CC-BY, Maxence Rouillet) | 9518 | 0.64 × 0.95 × 0.96 | 446 |
| `caixa-fusibles.glb` | Poly Haven `power_box_01` (CC0) | 9000 | 0.46 × 0.50 × 0.40 | 655 |
| `camera-seguretat.glb` | Poly Haven `security_camera_01` (CC0) | 5999 | 0.12 × 0.21 × 0.40 | 381 |
| `camilla.glb` | Sketchfab `41c14888` Post apocalyptic examination tab (CC-BY, Sousinho) | 7260 | 0.67 × 1.01 × 1.90 | 456 |
| `camilla-quirofan.glb` | Sketchfab `f92ebb77` C Arm Neurosurgery Operating Tab (CC-BY, INGSOC1984) | 9230 | 0.98 × 1.48 × 2.00 | 519 |
| `carro-industrial.glb` | Poly Haven `industrial_storage_cart` (CC0) | 10000 | 1.00 × 0.86 × 0.69 | 662 |
| `carro-medicacio.glb` | Sketchfab `fc17f6f7` Cabinet on wheels (CC-BY, cig3d) | 5806 | 0.75 × 0.90 × 0.56 | 192 |
| `cortina-llit.glb` | Sketchfab `521e1c0d` Curtain -Emergency -Injection -H (CC-BY, Mehdi Shahsavan) | 7754 | 0.48 × 1.65 × 0.57 | 486 |
| `cos-cobert.glb` | Sketchfab `b29baa9d` Body Bag01 (CC-BY, AaronJC) | 1582 | 0.84 × 0.32 × 1.90 | 312 |
| `crosses.glb` | Poly Haven `vintage_crutches_01` (CC0) | 5999 | 0.29 × 1.20 × 0.15 | 415 |
| `cubell-escombraries.glb` | Poly Haven `metal_trash_can` (CC0) | 7532 | 0.60 × 0.70 × 0.42 | 711 |
| `desfibril·lador-mural.glb` | Sketchfab `997cdb42` UK Automated External Defibrilla (CC-BY, Warcub) | 3619 | 0.38 × 0.50 × 0.24 | 281 |
| `extintor.glb` | Poly Haven `korean_fire_extinguisher_01` (CC0) | 9913 | 0.26 × 0.60 × 0.33 | 1003 |
| `fluorescent.glb` | Sketchfab `07c2805b` Weathered Fluorescent Light/Lamp (CC-BY, Mark Peters) | 1196 | 1.20 × 0.09 × 0.17 | 526 |
| `generador.glb` | Poly Haven `portable_generator` (CC0) | 12000 | 0.80 × 0.56 × 0.55 | 1188 |
| `gotero.glb` | Sketchfab `b503f574` Iv drip stand (CC-BY, saba.nazir) | 7998 | 0.56 × 1.90 × 0.46 | 291 |
| `llit-hospital.glb` | Sketchfab `0e974ea6` Hospital Bed (CC-BY, Ansh_Singla) | 19999 | 2.10 × 1.09 × 1.42 | 1949 |
| `llit-vell.glb` | Sketchfab `f8c13a19` Hospital Bed (CC-BY, loxfear) | 3988 | 1.95 × 1.46 × 1.28 | 458 |
| `megafon.glb` | Poly Haven `Megaphone_01` (CC0) | 8000 | 0.37 × 0.30 × 0.23 | 381 |
| `mesita.glb` | Poly Haven `painted_wooden_nightstand` (CC0) | 470 | 0.49 × 0.60 × 0.50 | 319 |
| `monitor-ecg.glb` | Sketchfab `84aa2c97` medical monitor (CC-BY, brodys_arts) | 4921 | 0.71 × 1.50 × 0.73 | 321 |
| `nevera.glb` | Sketchfab `6b2862c2` Old Fridge (CC-BY, sergeilihandristov) | 1038 | 0.75 × 1.60 × 0.77 | 446 |
| `porta-doble.glb` | Sketchfab `80b9534a` hospitalDoor Double swing (CC-BY, azizcharfeddine1997) | 9000 | 1.96 × 2.10 × 0.28 | 818 |
| `prestatge.glb` | Poly Haven `steel_frame_shelves_01` (CC0) | 4348 | 0.97 × 1.90 × 0.45 | 296 |
| `taquilla.glb` | Sketchfab `41f55ae5` Locker (CC-BY, neverfollow81) | 1224 | 1.04 × 1.80 × 0.45 | 209 |
| `taula-llit.glb` | Sketchfab `e3ef6fd5` Adjustable Bedside Table (CC-BY, Ethan Cragun) | 3036 | 0.44 × 0.95 × 0.74 | 172 |
| `taula-oficina.glb` | Poly Haven `metal_office_desk` (CC0) | 6898 | 1.50 × 0.59 × 0.71 | 381 |
| `televisor.glb` | Poly Haven `television_02` (CC0) | 2310 | 0.39 × 0.40 × 0.34 | 218 |

## 3. Com enllaçar-ho (NO s'han editat `mobiliari.js` ni `inventari.js`; proposta)
```js
// public/models-v5.js (nou): carrega un GLB de v5 un sol cop i el clona
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const cau = new Map(), gl = new GLTFLoader();
export function v5(cat, id) {                      // cat: 'objectes' | 'mobiliari'
  const k = cat + '/' + encodeURIComponent(id);
  if (!cau.has(k)) cau.set(k, gl.loadAsync(`model/v5/${k}.glb`));
  return cau.get(k).then(g => g.scene.clone(true));   // origen a la base, davant +Z, metres
}
// inventari.js · modelDe(tipus): retornar el grup i omplir-lo en carregar
//   const g = new THREE.Group(); v5('objectes', tipus).then(m => { m.scale.setScalar(2.6); g.add(m); }); return g;
//   (si falla la càrrega, es manté el model procedural actual com a recanvi)
// mobiliari.js · poblaMobiliari: igual amb el mapa de la taula 2; posar a (x, 0, z) i rotation.y = gir.
```
Notes: els materials són PBR (`MeshStandardMaterial`): amb la llum fosca del joc cal una mica d'`HemisphereLight`/ambient o l'`emissiva` actual per llegir-los. ~23 MB en total: carregar per sala. `renderer.outputColorSpace = SRGBColorSpace`.

## 4. Eines (reproduïbles)
- `eines-3d/models-objectes/converteix.py` — Blender: importa, aplica transformacions, retalla, escala real, origen, decimat, textures, GLB. Configuració: `config.json` (id, font, alçada o llargada real, rotació, màxim de triangles).
- `eines-3d/models-objectes/renders.py` + `montage.py` — renders EEVEE de comprovació; `inspecciona.py` — mides/triangles dels originals.
- Conversió: `blender --background --factory-startup --python converteix.py -- in v5 config.json [id ...]`.
- Textures d'un sol canal (p. ex. opacitat) fallen en WebP: posar `"img": "JPEG"` a la config del model.

## 5. Descartats i no cobert
- Descartats per aspecte: porta d'hospital simple (blanca llisa), cortina penjant (textura trencada), llanterna vermella amb reflector, conjunt de ràdio de camp (peces escampades), tubs fluorescents solts, un segon farmaciola (inclinat). El carro de medicació només té colors plans: es manté però és el més «de videojoc» del lot; l'armilla té la textura més pobra.
- **No cobert**: cos tapat amb llençol blanc (només bossa de cadàver negra), sang/decals (res CC0/CC-BY decent; segueix valent la textura de v4), pistola (altre agent), tamboret, dispensador de gel, caixes de cartró, punxants, fregona, planta, màquina expenedora, bombones d'oxigen, porta simple. Poly Haven en té alguns (`metal_stool_01`, `cardboard_box_01`, `plastic_crate_*`, `wooden_crate_*`, `plunger`): falten per baixar i convertir.
- Sketchfab (compte bàsic): un 429 de «Too many requests» durant les 30 descàrregues; el guió reintenta amb espera.
