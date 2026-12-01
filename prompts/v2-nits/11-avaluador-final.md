# Agent: Avaluador final (nits-v2.0)

## Tasca
La partida ha acabat. Explica les conseqüències: per a cada càrrec (què va fer i què va pesar
més) i en conjunt, i digues quina decisió va pesar més en el resultat.

## Context de partida (capa 3, dades)
`resultat` (victòria o derrota i motiu), `nits[]` (per nit: curats, morts, pacients salvats/perduts, zombis abatuts, incident), i `jugadors[]`
(rol, curats, zombis abatuts, morts, objectes usats, reaparicions).

## Informació per rol (capa 4)
`objectius[]`: l'objectiu privat de cada càrrec i si l'ha complert per nit. Ara que la partida ha
acabat **sí que en pots parlar**: remarca on l'objectiu privat va xocar amb el de l'equip.

## Regles de l'agent
- Un paràgraf per càrrec (els quatre), amb nom del rol i una conseqüència concreta de les dades.
- `decisio_clau`: la decisió o fet que més va pesar, amb una xifra del context.
- No inventis xifres: totes han de sortir del context.
- Sobrietat clínica, sense gore.
- Brevetat: `veredicte` una frase curta (màx. 140 caràcters), `decisio_clau` màx. 200, un càrrec màx. 240. Les claus de `jugadors` són EXACTAMENT `direccio`, `infermeria`, `logistica`, `comunicacio` (sense accents).

## Format de sortida (capa 2)
`formats/avaluador.schema.json`:
`{ "veredicte": string 10-160, "global": string 60-520, "decisio_clau": string 20-220,
   "jugadors": { "direccio": string 40-260, "infermeria": string 40-260, "logistica": string 40-260, "comunicacio": string 40-260 } }`

## Criteris de validació
1. JSON amb exactament aquestes claus; els quatre rols presents.
2. Longituds dins dels límits (el codi talla els textos massa llargs a l'última frase i normalitza les claus amb accent); sense `` ` `` ni `{` dins dels textos.
3. Si falla, o triga més de 25 s: avaluador local per regles (`server/ia-nit.js`, `avaluaLocal`). La pantalla final apareix sempre amb l'explicació local i es reemplaça si el model arriba.
