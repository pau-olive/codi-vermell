# Defensa de Codi Vermell: guió de 5 minuts

Abans de començar: obrir `jugar.cmd` (o `CV_MODE=local node server/index.js`), tenir el navegador a
http://localhost:4310 amb una sala creada i el dossier obert. Si falla la xarxa no passa res: tot va en local.

## Els 5 minuts

| Minut | Què ensenyo | Què dic |
|---|---|---|
| 0:00 | Portada i cinemàtica de la nit 1 | Sou quatre de guàrdia. Quatre nits, quatre onades. L'última, el zombi zero. Es juga en equip i la informació està repartida. |
| 0:30 | Tria de càrrec i primera nit | Cada càrrec té una habilitat. Els càrrecs que no agafa ningú els juga la màquina. Miro un llit amb E: només jo veig si és infectat, ho haig de dir. |
| 1:00 | Cinemàtica de la nit 2: incident del director i objectiu privat | Aquest text l'ha escrit el director d'incidents amb el que ha passat a la nit 1. Cada càrrec veu el seu objectiu i fets privats. Si no hi ha model, surt el text fix. |
| 1:30 | Una situació i un minijoc d'equip | Cada seient veu una part. El director veu les sortides amb zombis i els altres no. Es juga parlant. |
| 2:30 | Sala infectada i resultats de la nit | La infecció té graus i s'escampa. Es frena netejant, sellant portes o amb antídot. Els resultats mostren què ha fet cada càrrec i la puntuació del seu objectiu privat. Al final, l'explicació de l'avaluador. |
| 3:30 | Nit 4: pistoles i zombi zero | Munició limitada. Si cau el zombi zero, guanyem. Si s'acaba el temps o cau tothom, perdem. |
| 4:15 | Dossier: arquitectura i proves | El motor decideix; els agents i el model proposen i el codi valida. 353 proves, 200 partides simulades amb un 62,5 % de victòria. |
| 4:45 | Fitxa comercial | Escoles d'infermeria i emergències, formació d'hospitals, empreses. Llicència anual per centre. |

Per anar més de pressa en una demostració curta: començar directament a la nit 4, o fer servir `CV_SEGONS_RONDA=60`.

## Què és IA (per declarar-ho)

1. **Model de llenguatge (OpenRouter, models gratuïts), al joc de les nits.** Dos agents amb prompts versionats `nits-v2.0`
   (`prompts/v2-nits/`, `server/ia-nit.js`):
   - Director d'incidents: escriu la cinemàtica de cada nit a partir de l'estat real. Termini 9 s. Fallback: incident fix.
   - Avaluador final: explica les conseqüències per càrrec i la decisió clau. Termini 25 s. Fallback: explicació local per regles, que surt a l'instant.
2. **Agents sense model de llenguatge, al joc de les nits.** Companys de la màquina (`companys.js`), zombis (`zombis.js`),
   director de situacions (`situacions-nit.js`), infecció (`infeccio.js`) i bots dels objectes (`objectes.js`). IA clàssica:
   percepció, prioritats, camins i sorteig amb llavor.
3. **Mode clàssic (`/vell.html`).** Capa de llenguatge del primer joc (director, àrbitre, PNJ, avaluador, suplent; prompts `v1`) i bots amb cerca i expectimax (`bot.js`).
4. **Codi i proves** escrits amb un assistent de programació (Claude Code), dirigits i revisats per mi.
5. **Imatges**: textures de cara dels zombis i de roba (models v3) generades amb la generació d'imatges d'OpenAI. Els models v4 no en porten cap.
6. **Veu**: la del tutorial i la cinemàtica és síntesi de veu neuronal (edge-tts) sobre text meu.
7. **No és IA**: els objectius privats i la puntuació (`objectius.js`) són regles escrites a mà; la música i els efectes els sintetitza el codi; models 3D i textures són CC0 i CC-BY (`CREDITS.txt`).

Com ho he validat: la sortida del model és JSON i el codi la valida (claus exactes, longituds, res d'informació privada) i repara el que es pot;
si no passa, text local (`origen: local`). 353 proves automàtiques (inclou `ia-nit.test.js`: JSON trencat, timeout, claus extra,
informació privada, sense xarxa), 200 partides simulades (victòria 62,5 %), prova real amb OpenRouter, 27 casos de robustesa del mode clàssic,
e2e amb Chromium i captures mirades a mà.

## Preguntes que em poden fer sobre la IA

- **On és la IA?** Dos agents de llenguatge (director d'incidents i avaluador final) i els agents que juguen els càrrecs buits i els zombis, que no fan servir model.
- **Què fa el model que no pugui fer un text fix?** L'incident depèn del que ha passat: cita pacients salvats i perduts, morts i sales infectades de la partida.
  L'avaluador compara l'objectiu privat de cada càrrec amb el resultat del grup.
- **I si el model falla o no hi ha xarxa?** Ningú ho nota: l'incident fix i l'explicació local per regles surten a l'instant. Amb `CV_MODE=local` ni es crida.
- **Com saps que no diu bestieses?** El codi valida l'esquema, talla o repara el que es pot i descarta la resta. El model només escriu text: l'estat el decideix el motor. Cap prompt rep els fets privats, només el tipus de pressió de cada càrrec.
- **Com et protegeixes d'una injecció?** El context va en JSON i els noms de jugador són dades; el prompt diu que no s'ha d'obeir cap ordre que hi aparegui. A més, l'incident no pot contenir paraules com «objectiu» o «fet privat».
- **Quant costa?** Unes 5 crides per partida a models gratuïts (50 peticions al dia). A la prova real: incidents de 4,7 a 6,6 s i avaluador de 8,6 s. Només un model de la cadena responia aquell dia.
- **Què passa si s'acaba la quota?** Els models s'aparten fins a mitjanit UTC i la resta de la partida va pel banc local.
- **Els objectius privats són reals?** Sí: cada càrrec veu el seu i uns fets privats a la cinemàtica, i la puntuació de 0 a 100 només surt als resultats. Xoquen amb el grup (arriscar-se, gastar material, repartir-ho tot, sellar portes).
- **Què en saps de l'equilibri?** 62,5 % de victòria en 200 partides amb bots. Amb persones no està mesurat.
- **Què falta?** Registrar partides amb persones externes. Les latències de la prova real depenen de la cadena gratuïta de cada dia.
