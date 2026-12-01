# Models 3D d'Internet (via "models ja fets") - estat 22/10/2026

## Resultat curt
Els models fotorealistes bons (Sketchfab, Mixamo, Fab/Quixel, CGTrader, TurboSquid) NO es poden baixar sense compte:
no hi ha cap sessio ni token guardats. Sketchfab permet CERCAR sense token
(API publica) pero la descarrega exigeix token d'API (gratuit amb compte). Mixamo exigeix compte Adobe (gratuit).
Meshy/CGTrader/TurboSquid/Open3dModel: login o 403.

## Baixat i provat
- OpenGameArt "Male City Zombie" (Rikindle3D, CC0): PBR 4k, 24k tris, anims Mixamo (idle/walk/run/attack x3/death/hit/scream).
  Renders a `~/cv-dl/oga-citycity` (veure eines-3d/models-internet/view.py): UVs trencades, aspecte de roba fosca, NO fotorealista -> DESCARTAT.
- Quaternius Universal Animation Library 1 i 2 (CC0, itch.io, descarrega sense login): 86 anims keyframed (idle, walk, jog, sprint,
  crouch, pistol aim/shoot/reload, death, hit, pickup, interact, punch, Zombie_Idle/Walk/Scratch...). Esquelet amb els mateixos noms d'os
  que el nostre (UE "game_engine": pelvis, spine_01..03, upperarm_l, ... excepte Head/root). Candidat per substituir les anims procedurals
  retargetejant per nom d'os (cal compensar pose de repos). A `~/cv-dl/ual1`, `~/cv-dl/ual2` (fora del repo).

## Falta (necessita Pau)
1. Token d'API de Sketchfab (sketchfab.com/settings#password, gratuit) -> baixar CC0/CC-BY filtrant per `downloadable=true`.
2. Compte Adobe (Mixamo) per a zombies/personatges + mocap; o login Epic (Fab/Quixel, MetaHuman).
