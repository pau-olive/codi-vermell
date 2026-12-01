#!/usr/bin/env bash
#
# La veu del tutorial de la nit.
#
#   bash video/veus-tutorial-nit.sh
#
# El text surt de `public/tutorial-nit.js` (el camp `veu:` de cada pas), de
# manera que no hi ha dues versions del mateix: si es canvia una frase, es
# torna a generar el seu àudio i prou. El rètol (`diu:`) NO es locuta: està
# retallat a 40 caràcters per poder-se llegir mentre camines i en veu alta
# quedaria sec.
#
# Es fa amb una veu neuronal catalana i no amb la síntesi del navegador perquè
# `speechSynthesis` no garanteix cap veu catalana: en molts equips llegiria
# això amb accent castellà o directament no diria res. Els fitxers es desen a
# `public/veu/` i es serveixen com qualsevol altre recurs: la veu funciona
# sense xarxa, igual que la resta del joc.
#
# A més de generar-los, els mesura amb `ffprobe` i diu quant dura el tutorial
# només de parlar. Serveix per a una cosa concreta: l'encàrrec és UN MINUT, i
# si la suma de les frases ja se'l menja, el guió és massa llarg i s'ha de
# retallar aquí i no a la pantalla del jugador.
#
# També esborra els `tut-*.mp3` d'identificadors que ja no són al guió: si no,
# quedaven a `public/veu/` veus de passos retirats i semblava que al tutorial
# hi faltessin trossos.

set -euo pipefail
# Els números es mesuren, no es llegeixen: amb la coma decimal del locale,
# `awk` i la sortida d'ffprobe es barallen.
export LC_ALL=C
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARREL="$(dirname "$AQUI")"
DESTI="$ARREL/public/veu"
GUIO="$ARREL/public/tutorial-nit.js"
VEU="${CV_VEU:-ca-ES-EnricNeural}"
# Una mica més lenta que el tutorial del joc antic: aquí s'explica mentre
# l'altre juga, i qui escolta ha de tenir temps de fer la cosa.
RITME="${CV_RITME_TUTORIAL:-+0%}"
EDGE_TTS="${CV_EDGE_TTS:-$HOME/.venv-tts/bin/edge-tts}"

[ -x "$EDGE_TTS" ] || { echo "falta edge-tts a $EDGE_TTS"; exit 1; }
mkdir -p "$DESTI"

node - "$GUIO" <<'JS' > /tmp/frases-tutorial-nit.tsv
const fs = require('fs');
const codi = fs.readFileSync(process.argv[2], 'utf8');
// El final es busca DES DE `const PASSOS`: abans del guió hi ha altres
// llistes que també s'acaben amb `];`, i buscant-lo des del principi la
// porció sortia buida i el fitxer es quedava sense cap veu, sense dir res.
const inici = codi.indexOf('const PASSOS');
const llista = codi.slice(inici, codi.indexOf('\n];', inici));
for (const b of llista.split(/\n  \{\n/).slice(1)) {
  const id = b.match(/id: '([^']+)'/)?.[1];
  // La frase pot ser una cadena o unes quantes sumades: al fitxer es parteixen
  // per no passar dels cent caràcters per línia, i aquí es tornen a ajuntar.
  const cru = b.match(/veu:\s*\n?\s*((?:'(?:[^'\\]|\\.)*'\s*\+?\s*)+)/)?.[1];
  if (!id || !cru) continue;
  const text = [...cru.matchAll(/'((?:[^'\\]|\\.)*)'/g)]
    .map((m) => m[1].replace(/\\'/g, "'"))
    .join('');
  process.stdout.write(`${id}\t${text}\n`);
}
JS

# Les veus de passos que ja no existeixen no s'han de quedar al disc.
VIUS=" $(cut -f1 /tmp/frases-tutorial-nit.tsv | tr '\n' ' ')"
for MP3 in "$DESTI"/tut-*.mp3; do
  [ -e "$MP3" ] || continue
  ID="$(basename "$MP3" .mp3)"; ID="${ID#tut-}"
  case "$VIUS" in *" $ID "*) ;; *) rm -f "$MP3"; echo "  (fora) $ID" ;; esac
done

N=0
TOTAL=0
while IFS=$'\t' read -r -u 3 ID TEXT; do
  MP3="$DESTI/tut-$ID.mp3"
  if [ ! -f "$MP3" ] || [ "$GUIO" -nt "$MP3" ]; then
    "$EDGE_TTS" --voice "$VEU" --rate "$RITME" --text "$TEXT" --write-media "$MP3" >/dev/null
  fi
  SEG=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$MP3")
  TOTAL=$(awk -v a="$TOTAL" -v s="$SEG" 'BEGIN{ printf "%.2f", a + s }')
  N=$((N+1))
  printf '  %-10s %6.2fs  %s\n' "$ID" "$SEG" "$TEXT"
done 3< /tmp/frases-tutorial-nit.tsv

printf '  %s passos · %s s només de parlar\n' "$N" "$TOTAL"
