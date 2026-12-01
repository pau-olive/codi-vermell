# Models 3D realistes (public/model/)

Generats al portàtil amb GPU (Blender 4.5 headless + RTX/OptiX) amb `eines-3d/models-realistes/`.
Fonts i llicències: `public/model/CREDITS.txt`.

## Fitxers
| Fitxer | Contingut | Triangles | Mida |
|---|---|---|---|
| `zombi.glb` | zombi, LOD0, amb TOTES les animacions | ~40k | ~2,6 MB |
| `zombi_lod1.glb` / `zombi_lod2.glb` | LOD mitjà (~15k) / baix (~3,6k), SENSE animacions | | 0,6 / 0,2 MB |
| `pistola.glb` | pistola, ~0,25 m, origen al mànec, canó cap a -Z de glTF (+Y Blender), mànec cap avall | 2,4k | 63 KB |
| `zombi-boss.glb` (+`_lod1`,`_lod2`) | Zombi Zero: x1,18 (~2,1 m), muscular, pell grisa-verda, sense cabell, mateixes animacions | ~41k | 2,4 MB |
| `personas/metge.glb`, `infermera.glb`, `seguretat.glb`, `pacient.glb` (+`_lod1`,`_lod2`) | persones realistes (scrubs verds, scrubs turquesa, uniforme blau marí, pijama blau clar); LOD0 amb totes les animacions | ~35-41k | 3,4-3,8 MB |

Els LOD no porten animacions: el client carrega els clips de `zombi.glb` i els aplica al LOD que toqui
(mateix esquelet, mateixos noms d'os, `AnimationMixer` per nom d'os). Textures WebP (extensió `EXT_texture_webp`,
`GLTFLoader` de three ho suporta): 1024 px al LOD0, 512 al LOD1, 256 al LOD2.

## Càrrega
```js
const g = await new GLTFLoader().loadAsync('/model/zombi.glb');
const mixer = new THREE.AnimationMixer(g.scene);
const clip = THREE.AnimationClip.findByName(g.animations, 'walk');
mixer.clipAction(clip).play();
// LOD: carregar zombi_lod1.glb, i fer mixer = new AnimationMixer(lod1.scene) amb els clips de zombi.glb
```
Cos ~1,75-1,8 m, peus a y=0, mira cap a +Z de glTF (convenció glTF). Les animacions no mouen l'arrel
(sense root motion), excepte `death*`, `get_up`, `crawl`, `fall` que tomben el cos amb l'os `Root`.

## Esquelet (família "humà" i "zombi": el mateix, 53 ossos, estil Unreal "game_engine" de MPFB)
`Root, pelvis, spine_01..03, neck_01, head, clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r,
index_01..03_l/r, middle_*, ring_*, pinky_*, thumb_01..03_*, thigh_l/r, calf_l/r, foot_l/r, ball_l/r`.
Per enganxar la pistola: os `hand_r`.

## Animacions (en minúscules; durada en s; L = bucle)
Zombi i boss (nomenclatura del contracte primer):
idle 3,0 L · walk 1,3 L · run 0,75 L · attack 0,9 · death 1,6 · hit 0,5 ·
limp 1,6 L · crawl 1,5 L · roar 2,2 · attack_bite 1,1 · bite 0,8 L · attack_charge 1,0 (= charge) · stunned 2,4 L ·
get_up 2,4 · climb 1,6 L · bang_door 1,0 L · slam 1,5 (cop de terra del boss) · death_forward 1,7 · death_side 1,5.
(El boss: walk/run/limp x1,25 més lentes.)

Persones (metge, infermera, seguretat, pacient; mateix esquelet):
idle 4,0 L · walk 1,1 L · run 0,7 L · death 1,6 · talk 3,0 L · limp 1,4 L · crouch_walk 1,3 L · crouch 2,0 L · turn 1,0 ·
jump 1,0 · vault 1,4 · look_around 4,0 L · pickup_floor 1,8 · pickup_shelf 1,4 · open_door 1,5 · treat 1,6 L ·
cpr 1,0 L · sit 2,0 · write 3,0 L · aim 1,0 L · shoot 0,5 · reload 2,2 · push 1,2 L · drag 1,2 L · punch 0,7 ·
dodge 0,8 · scared 1,5 L · fall 1,0 · get_up 2,0 (reaparició) · celebrate 1,6 L · point 1,4 · call 1,6.

Equivalència amb noms demanats: caminar=walk, correr=run, agacharse=crouch/crouch_walk, girar=turn, saltar/vallar=jump/vault,
mirar alrededor=look_around, recoger=pickup_floor/pickup_shelf, abrir=open_door, curar=treat, RCP=cpr, sentarse/escribir=sit/write,
apuntar/disparar/recargar=aim/shoot/reload, empujar/arrastrar=push/drag, golpear=punch, esquivar=dodge, asustado=scared,
herido=limp, caer=fall, levantarse=get_up, celebrar=celebrate, señalar/llamar=point/call.
Les animacions són PROCEDURALS (keyframes de postura sobre l'esquelet, no mocap): llegibles però estilitzades.

## Reconstruir
`eines-3d/models-realistes/bb.sh build.py --qui zombi|boss|metge|infermera|seguretat|pacient --surt DIR`
(MPFB + assets CC0 instal·lats al portàtil; veure comentaris de build.py).

## Models v3 (`public/model/v3/`): personatges hibrids amb textures IA (22/10/2026)

Motiu: els models de `public/model/` (MakeHuman + textures procedurals) es veien "de videojoc barat". La v3 manté la
malla/esquelet/animacions (mateix contracte, mateixos noms d'os i de clips) i canvia tota la pell, la cara i la roba.
NO sobreescriu els actuals; per activar-los cal apuntar el client a `/model/v3/...`.

| Fitxer (a `public/model/v3/`) | Qui | LOD0 |
|---|---|---|
| `zombi.glb` (+`_lod1`,`_lod2`) | zombi normal 1 (pacient, bata blava bruta) | ~5,9 MB |
| `zombi2.glb` | zombi normal 2 (dona, granota turquesa bruta) | ~5,9 MB |
| `zombi-corredor.glb` | zombi corredor (esquelètic, mandíbula cridant) | ~4,6 MB |
| `zombi-boss.glb` | Zombi Zero (x1,18, parracs) | ~4,5 MB |
| `personas/metge.glb`, `infermera.glb`, `seguretat.glb`, `pacient.glb` | equip, cara fotorealista | 3,3-3,7 MB |

Totes porten les mateixes animacions que `public/model/` (idle, walk, run, attack...). Cal que cada fitxer < 8 MB: complert.
Textures: pell 2048 (WebP), normal map 1024 (zombis), roba 1024; LOD1 512, LOD2 256.

### Com es fa (pipeline)
1. **Concepte** (`eines-3d/ia-3d/concept/`): imatges fotorealistes cos sencer, generades amb la generació d'imatges de
   Codex/ChatGPT (un prompt per personatge; l'script de generació depenia d'una instal·lació local i no és al repositori). El filtre rebutja ferides gràfiques: es demana "prosthetic makeup" i surt igualment.
2. **Textures IA** (`eines-3d/ia-3d/tex/`): `h-*.jpg` fotos de cap frontals i `s-*.jpg` mostres de pell/roba.
3. **Blender** (`eines-3d/models-v3/`, `build_v3.py` + `v3.py` + `v3cfg.py`; s'executa al portàtil amb GPU, amb MPFB com `build.py`):
   - projecció frontal de la foto de cap sobre l'UV del cap MakeHuman (landmarks d'ulls/boca/barbeta a `v3cfg.py`),
   - mandíbula desencaixada: s'han baixat els vèrtexs de la barbeta i les dents inferiors segons la foto (`jaw='auto'`),
   - pell dels zombis = mostra IA tessel·lada + normal map derivat (relleu de ferides, venes), ulls lletosos,
   - roba: mostres de tela (bata d'hospital, escrub, sac) amb normal map, pantalons tallats i esquinçats,
   - cabells de color de la foto, celles de la malla fora (ja són a la foto).
4. Export GLB amb LOD i animacions (`exp_all.sh`).
Reconstruir un: `blender --background --python eines-3d/models-v3/build_v3.py -- zombi` (fa falta `tex/*.png` a `$CV_TREBALL/cv-models/tex`,
que són els PNG originals de `eines-3d/ia-3d/{concept,tex}`; al repo només es guarden JPG).

### Prova imatge-a-3D descartada
`eines-3d/ia-3d/gen3d.py` (TripoSR, MIT) va funcionar a la RTX 5060 amb 4,4 GB de VRAM (malla 384^3 en 38 s, env. venv a `C:\IA\img3d`),
però en cos sencer la cara queda en escalons i sense trets (`verificacio/prova-triposr-descartada.jpg`): inservible de prop.
Hunyuan3D-2 no es pot usar: la seva llicència exclou la UE. TRELLIS/SF3D demanen més VRAM o compte HF; no provats.

### Limitacions conegudes (v3)
- Geometria encara MakeHuman (13k vèrtexs al cos): de prop la silueta/roba es veu de joc; la cara i la pell sí són fotorealistes.
- Els humans no porten encara bata blanca, estetoscopi ni equipament dels conceptes.
- Ferides/mandíbula nomes són textura + baixada de barbeta; l'interior de la boca és un forat fosc.
- La foto es projecta frontalment: de perfil la cara s'estira una mica a les orelles.

## Models v4 (`public/model/v4/`): textures reals, sense IA (22/10/2026)

Mateixos noms, esquelet i animacions que v3 (comprovat: 20 clips zombis / 32 persones, 53 ossos), LOD1/LOD2, textures WebP <=2k, <6 MB per LOD0.
NO sobreescriu v3 ni els actuals. Fonts i llicencies de CADA recurs: `public/model/CREDITS.txt` (apartat v4).
- Pell: skins CC0 de MakeHuman Community (sohh/bobby_03 zombi, OnlyTheGhosts, Toigo, jartur69) + porus de fotos reals (Wikimedia CC0) + normal PBR real (ambientCG Leather029/033A).
- Sang: color/forma de fotos reals (Wikimedia CC0/PD). Carn exposada: foto OldSkin + cuir roig ambientCG; os: Ivory001A; venes: foto real; bruticia: SurfaceImperfections013.
- Roba: teles fotografiques ambientCG (Fabric017/019/081A/081B/005/075/041/029) amb normal map real. Metge: bata blanca (cardigan Mindfront CC-BY) + estetoscopi (punkduck CC-BY). Seguretat: uniforme EMT d'Elvaerwyn (CC-BY) recolorat a blau mari.
- Ulls humans: iris original MakeHuman retintat (ja no vermellosos). Ulls zombi: esclera lletosa amb venes d'una foto real.
- Cap imatge generada amb IA; les cares AI de v3 NO s'hi usen (les cares son de skins MakeHuman).
Reconstruir: `blender --background --python eines-3d/models-v4/build_v4.py` (llibreria a `$CV_TREBALL/cv-v4/lib` = eines-3d/tex-reals/lib; skins instal.lades al directori MPFB).
Comparatives v3/v4 a `eines-3d/models-v4/verificacio/` (fila de dalt v3, de baix v4).

### Valoracio honesta v4 vs v3
- Millor: roba i equipament dels humans (tela real, bata blanca, estetoscopi, uniforme), pell humana natural, ulls, sense IA; el boss ja no es "malles verdes" (pell grisa esquerdada amb relleu).
- Pitjor: zombis normals i boss son menys espantosos i menys detallats que v3; la carn exposada es veu plana; la bata del metge es veu inflada (cardigan) amb retalls de l'escrub; el uniforme de seguretat conserva l'emblema blanc de la Creu Roja.
- Geometria encara MakeHuman. Recomanacio: humans a v4; zombis a v3 fins a millorar v4.
