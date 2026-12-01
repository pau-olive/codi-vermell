# Models v5 (Sketchfab, CC BY) - 22/10/2026

`public/model/v5/`: mateixos noms de fitxer i mateix contracte que v3 (`docs/models.md`), SENSE sobreescriure v3/v4/actuals.
Cada fitxer porta les animacions del contracte (zombis: idle, walk, run, attack, death, hit, limp, crawl, roar...; persones: idle, walk,
run, crouch_walk, jump, pickup_*, open_door, treat, cpr, aim, shoot, reload, death, get_up...) amb els noms d'os del contracte
(`Root, pelvis, spine_01..03, neck_01, head, clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r, dits, thigh, calf, foot, ball`).
Els ossos propis del model (cara, twist...) es mantenen. `hand_r` serveix per enganxar la pistola. 1,8 m (boss 2,12 m), peus a y=0, mira cap a +Z glTF.

| Fitxer | Model (autor) | LOD0 tris / mida | Notes |
|---|---|---|---|
| zombi.glb | Realistic Zombie Hitman (Jungle Jim) | 60k / 6,1 MB | cara fotorealista, camisa i pantalo embrutats per nosaltres |
| zombi2.glb | .fuse female zombie 1 (Leonardo Carvalho) | 21k / 2,6 MB | zombi dona |
| zombi-corredor.glb | Zombie Oscar Creativo (OSCAR CREATIVO) | 60k / 5,3 MB | cadaveric, calavera; el mes aterrador |
| zombi-boss.glb | Zombie Mutant (Regulator) | 26k / 2,0 MB | escorxat/muscular, rig automatic nostre (pesos automatics) |
| personas/metge.glb | Doctor (BrushDip) | 13k / 1,6 MB | bata blanca; cara estilitzada |
| personas/infermera.glb | Nurse Surgical Rigged (bachelorgkv) | 60k / 6 MB | escrub blau, mascareta |
| personas/seguretat.glb | Security Guard Rigged (Q.SARDOR) | 13k / 2,2 MB | uniforme gris |
| personas/pacient.glb | Alina Ip (Jungle Jim) | 60k / 7,1 MB | samarreta/pantalo en color pla blau-gris (pijama), no bata real |
| pistola.glb | 9mm Pistol (TORI106) | 4,7k / 0,7 MB | 0,22 m, canó cap a +Y Blender (-Z glTF), origen al mànec |

Cada model te `_lod1` (~15k tris, 512 px) i `_lod2` (~4-5k tris, 256 px) sense animacions (mateixos ossos).
Llicencies, autors, URL i UID: `public/model/CREDITS.txt`.

## Pipeline (`eines-3d/models-sketchfab/`)
1. `s.py`/`sheet.py`/`dl.py`: cerca i baixada amb l'API de Sketchfab (el token es llegeix de `~/.sketchfab_token`, mai es guarda al repo).
2. `build5.py <clau> x` (Blender headless; `cfg5.json` descriu cada model): importa el glTF SENSE animacions (el pose de nodes = pose visible),
   cou el pose a la malla, normalitza a 1,8 m, **reconstrueix l'esquelet des de la jerarquia de nodes del glTF** amb els noms del contracte
   (l'importador de Blender col.loca malament els ossos dels rigs d'Sketchfab) i **retargeteja** les animacions de v3 (`src/zombi.glb`, `src/metge.glb`)
   amb una transferencia de rotacions en espai mon (compensant la pose de repos). Per models sense esquelet (`"rig":"auto"`) clona l'esquelet de v3 i pesos automatics.
   Opcional `tint`: brutícia/sang/tint a textures de roba.
3. `export5.py <clau> <dir> <nom>`: decimacio (LOD0<=60k, LOD1 15k, LOD2 4k), textures WebP <=2048/1024, exporta GLB + LOD.
4. `rpose.py`: renders de prova (llum d'hospital fosc), `pistol5.py`: pistola.

## Limitacions
- Les animacions son les procedurals de v3 retargetejades (no mocap): llegibles pero estilitzades. Els packs Quaternius (ual1/ual2) no s'han fet servir.
- Metge: cara estilitzada (no fotorealista); infermera: la malla del cos treu un tros de pell a les cuixes; pacient: roba retintada, no bata real.
- No s'han baixat props d'hospital.
