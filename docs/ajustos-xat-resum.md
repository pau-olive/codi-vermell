# Ajustos, xat amb veu i resum

Regla de Pau: pantalla neta. Res fix a la pantalla; tot apareix quan cal i
s'esvaeix. Un sol `<script type="module" src="./ajustos.js">` a la pàgina
carrega els tres mòduls (`xat-veu.js` i `resum.js` viatgen amb ell; cada un
porta el seu CSS). A `nit.html` ja hi és. `nit-prova.html` el pot portar igual.

## Ajustos (`public/ajustos.js`)

Obrir: **P** dins la partida, botó Ajustos de la pausa (ESC) o `Ajustos.obre()`.
Tancar: ESC o P. Amb punter capturat: ↑↓ canvia de control, ←→ el mou. Sense
punter: ratolí. En obrir-se allibera el punter.

Visible al panell: volum general, música, efectes, veu, sensibilitat del
ratolí, qualitat gràfica (perfil baixa/mitjana/alta), minimapa (amagat/petit/
gran), subtítols (sí/no) i mida. Botó «Valors de fàbrica».

API per a altres mòduls (`window.Ajustos` o `import { Ajustos } from './ajustos.js'`):

```js
Ajustos.get('fov')                    // valor actual
Ajustos.set('minimapa', 'gran')
const off = Ajustos.on('canvi', (clau, valor, tots) => {})   // clau '*' = reinici
Ajustos.on('obre' | 'tanca', fn)
Ajustos.tecla('veu')                  // 'KeyV' (accions: veu, ajustos, resum)
Ajustos.tot(); Ajustos.reinicia(); Ajustos.obre(); Ajustos.tanca()
```

Claus: `volumMaestre volumMusica volumEfectes volumVeu silenci` (0-1; el so de
debò és `so.js`, i la música `BandaSonora.volum` si hi és: una sola veritat),
`sensibilitat` (0,25-3), `invertirY`, `sacsejada`, `fov` (60-110),
`qualitat` / `ombres` / `resolucio` (0,5-1) / `particules` (0-1),
`minimapa` (ocult|petit|gran), `subtitols`, `subtitolsMida`, `subtitolsFons`,
`velocitatText`, `idioma` (només `ca`), `micActiu`, `idiomaMic` (ca-ES|es-ES),
`llegirXat`, `narracioNit`, `daltonisme`. Els que no són al panell (per
netedat) es poden llegir/escriure igualment per l'API.

Aplicació automàtica: volums → `so`/`BandaSonora`; FOV, resolució (pixel ratio),
ombres (si el motor en té) i `minimapa` → `window.__NIT.motor`/`mapaMida`;
subtítols → classe `cv-sense-subtitols`, variables CSS `--cv-sub-mida`,
`--cv-sub-fons`, `--cv-text-vel`, `--cv-particules`; daltonisme → classes
`cv-formes` / `cv-alt-contrast` a `<html>`. Els mòduls que facin partícules
han de llegir `Ajustos.get('particules')` (`motor.qualitatParticules` també).
Sensibilitat, invertirY i sacsejada arriben a `joc-nit.js` pel mirall
`codi-vermell-ajustos` + esdeveniment `cv-ajustos` (el de sempre).

Persistència: `localStorage['codi-vermell-ajustos-v2']`, tot dins de try/catch.

## Xat amb veu (`public/xat-veu.js`)

- **V (mantinguda)**: Web Speech API (ca-ES per defecte, es-ES amb `idiomaMic`).
  En deixar-la anar, el text surt al xat (`joc.diu`, el servidor hi posa el
  càrrec com a autor). Mentre es manté, una pastilla «escoltant…»; res més.
- Sense suport (Firefox…): avís de 3 s «Escriu amb T» i s'obre el xat de text.
  Permís denegat / sense micro: avís breu.
- **Text → veu**: els missatges dels companys (`vista.xat`) i l'inici de cada
  nit es llegeixen amb `speechSynthesis` en català (veu catalana si n'hi ha),
  to i ritme propis per càrrec. Maj+V calla/torna a llegir. També
  `XatVeu.parla(text, rol)` i `XatVeu.narra(text)` per a altres mòduls.
- **Subtítols** passatgers de tot el que es diu (s'esvaeixen sols).
- La V no fa res durant un minijoc (`joc.ocupat`).

## Resum (`public/resum.js`)

Tecla **J** (durant la partida o al final). Una pantalla: 4 nits (curats ·
morts · zombis), MVP per càrrec, una frase de «què millorar» per regles,
botons Exporta (text + porta-retalls) i Reinicia. Llegeix `vista.resultats` /
`vista.final` (contracte) i recull del `vista` el títol de cada nit i les
reaparicions; el que el servidor no envia, s'omet. Funcions pures
`construeixResum`, `fraseMillorar`, `aText` provades des de Node.

## Proves

- Unitàries: `node --test tests/ajustos.test.js tests/xat-veu.test.js tests/resum.test.js`
- E2E (Chromium, mocks de SpeechRecognition/speechSynthesis, contra
  `/nit-prova.html`): `CV_AJ_PORT=4364 npx playwright test --config tests/e2e/playwright.ajustos.config.js`
  (el port 4364 el fa servir també `objectes.prova.js`: no executar-los alhora).

## Pestanyes (P): Gràfics · So · Controls · Joc

Cada pestanya té «Restableix» (només la seva). Tot persisteix a `localStorage['codi-vermell-ajustos-v2']` (try/catch).

**Gràfics.** `qualitat` = perfil `baixa|mitjana|alta|ultra|personalitzada` (`Ajustos.PERFILS` té els valors; tocar qualsevol clau del perfil passa a `personalitzada`). Claus: `escalaRender` (0,5-1: és el sostre `motor.ratioMax`; la resolució adaptativa del motor treballa per sota), `limitFps` ('0'|'30'|'60'|'120', string; el motor es dibuixa a aquest ritme), `distancia` (40-120 → `camera.far`), `antialias` (bool; només es pot aplicar en crear el context), `ombres`, `textures` (baixa|mitjana|alta), `lod` (0,5-2), `particules` (0-1), `sang`, `ssao`, `bloom`, `grano`, `fov`, `brillo`, `contrast` (0,7-1,3; filtre CSS al llenç, classe `cv-filtre`). Ho aplica ajustos.js: fov, distància, escala, límit FPS, ombres (`shadowMap`), brillo/contrast, classe `cv-sense-sang`, `cv-grano`. La resta es publica a `motor.qualitat_<clau>` i a `Ajustos.get()` perquè la consumeixi l'agent de rendiment (antialias, textures, lod, ssao, bloom, particules). Si docs/rendiment.md defineix altres noms `qualitat.*`, cal fer-ne el mapa a `aplicaMotor()`.

**So.** `volumMaestre`, `volumMusica` (→ `BandaSonora.volum`), `volumEfectes`, `volumVeu`, `volumAmbient` (canals de `so.js`), `silenci`, `audio3d` ('estereo'|'hrtf'), `reverbSala`, `rangDinamic` ('normal'|'nit'), `subtitolsSons` (classe `cv-subtitols-sons`), `silenciarFocus` (silencia en perdre el focus de la finestra o amagar la pestanya), `mono` (el destí del context passa a 1 canal). `audio3d`, `reverbSala`, `rangDinamic` i `subtitolsSons` els ha de llegir qui faci el so (`sfx.js`, `banda-sonora.js`): `Ajustos.get(clau)` + `Ajustos.on('canvi')`.

**Controls.** Accions amb la seva tecla: moviment (endavant, enrere, esquerra, dreta, correr, saltar), interactuar, disparar, habilitat, usar, deixar, inventari, ranura1-6, xat, mapa, musica, veu, ajustos, resum. Es reassigna clicant i prement una tecla o un botó del ratolí (`Mouse1`… clic mig i laterals). Si ja és d'una altra acció, avís i cal tornar-la a prémer per intercanviar-les. `Ajustos.tecla(accio)` dóna el `code`; `Ajustos.nomTecla(code)` el text. `joc-nit.js` ja llegeix `Ajustos.tecla`. Per a les accions amb `tradueix: true` (usar, deixar, inventari, ranures, musica) que `inventari.js` i `banda-sonora.js` llegeixen amb tecla fixa, ajustos.js tradueix la tecla assignada a la de sempre (esdeveniment sintètic) només durant la nit i fora de minijocs; així no cal tocar-los. Els minijocs conserven les seves tecles pròpies. Mando: moviment, mirada i botons fixos (A saltar, B deixar, X interactuar, Y usar, LB inventari, RB habilitat, LT córrer, RT disparar, Select minimapa).

**Joc.** sensibilitat, invertirY, sacsejada, minimapa, daltonisme, idioma, subtítols (+mida, fons, velocitat), micròfon, lectura del xat, narració.
