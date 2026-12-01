#!/usr/bin/env bash
#
# Veu en off de la cinemàtica d'obertura.
#
#   bash video/veus-cine.sh
#
# El text surt de `public/cinematica.js`, de manera que no hi ha dues versions
# del mateix: si es canvia una frase, es torna a generar el seu àudio i prou.
# Es locuta el camp `veu:` (el que es diu) i no el `diu:` (el subtítol).
#
# A més de generar els MP3, mesura cada un amb `ffprobe` i escriu al costat
# quina `durada` li toca al pla. Es feia a ull i hi havia plans que tallaven la
# frase a mitja paraula i plans que es quedaven mig segon en silenci: la
# durada d'un pla no és una decisió artística, és la llargada del seu àudio.
# El marge de sota és per no encavalcar la cua d'una frase amb l'entrada de la
# següent.
#
# També esborra els `cine-*.mp3` d'identificadors que ja no són al guió: si no,
# quedaven a `public/veu/` veus d'escenes retirades i semblava que hi faltessin
# plans.

set -euo pipefail
# Els números es mesuren i es comparen, no es llegeixen: amb la coma decimal
# del locale del sistema, `printf` i `awk` es barallen amb la sortida d'ffprobe.
export LC_ALL=C
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARREL="$(dirname "$AQUI")"
DESTI="$ARREL/public/veu"
# Una mica més lenta que la resta: és una cinemàtica, no un tutorial.
VEU="${CV_VEU:-ca-ES-EnricNeural}"
RITME="${CV_RITME_CINE:--4%}"
EDGE_TTS="${CV_EDGE_TTS:-$HOME/.venv-tts/bin/edge-tts}"
# Marge entre el final de la frase i el tall de pla, en mil·lisegons.
MARGE="${CV_MARGE_CINE:-600}"

[ -x "$EDGE_TTS" ] || { echo "falta edge-tts a $EDGE_TTS"; exit 1; }
mkdir -p "$DESTI"

node - "$ARREL" <<'JS' > /tmp/frases-cine.tsv
const fs = require('fs');
const path = require('path');
const codi = fs.readFileSync(path.join(process.argv[2], 'public', 'cinematica.js'), 'utf8');
const llista = codi.slice(codi.indexOf('export const PLANS'), codi.indexOf('\n];'));
for (const b of llista.split(/\n  \{\n/).slice(1)) {
  const id = b.match(/id: '([^']+)'/)?.[1];
  const veu = b.match(/veu:\s*\n?\s*'((?:[^'\\]|\\.)*)'/)?.[1];
  const durada = b.match(/durada: (\d+)/)?.[1] || '0';
  if (id && veu) process.stdout.write(`${id}\t${durada}\t${veu.replace(/\\'/g, "'")}\n`);
}
JS

# Les veus de plans que ja no existeixen no s'han de quedar al disc.
VIUS=" $(cut -f1 /tmp/frases-cine.tsv | tr '\n' ' ')"
for MP3 in "$DESTI"/cine-*.mp3; do
  [ -e "$MP3" ] || continue
  ID="$(basename "$MP3" .mp3)"; ID="${ID#cine-}"
  case "$VIUS" in *" $ID "*) ;; *) rm -f "$MP3"; echo "  (fora) $ID" ;; esac
done

N=0
TOTAL=0
DESQUADRA=0
while IFS=$'\t' read -r -u 3 ID DURADA TEXT; do
  MP3="$DESTI/cine-$ID.mp3"
  if [ ! -f "$MP3" ] || [ "$ARREL/public/cinematica.js" -nt "$MP3" ]; then
    "$EDGE_TTS" --voice "$VEU" --rate "$RITME" --text "$TEXT" --write-media "$MP3" >/dev/null
  fi
  SEG=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$MP3")
  CAL=$(awk -v s="$SEG" -v m="$MARGE" 'BEGIN{ printf "%d", int((s*1000+m)/100+0.5)*100 }')
  TOTAL=$((TOTAL + CAL))
  N=$((N+1))
  AVIS=''
  if [ "$DURADA" != "$CAL" ]; then AVIS="  <-- posa durada: $CAL"; DESQUADRA=$((DESQUADRA+1)); fi
  printf '  %-10s %6.2fs  durada: %-6s%s\n' "$ID" "$SEG" "$DURADA" "$AVIS"
done 3< /tmp/frases-cine.tsv

printf '  %s veus · la pel·lícula hauria de durar %d,%01d s\n' \
  "$N" "$((TOTAL / 1000))" "$(((TOTAL % 1000) / 100))"
[ "$DESQUADRA" -eq 0 ] || echo "  $DESQUADRA plans amb la durada desquadrada respecte del seu àudio"
