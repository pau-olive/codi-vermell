#!/usr/bin/env bash
#
# Veu de la intro que explica de què va el joc.
#
#   bash video/veus-intro.sh
#
# El text surt de `public/intro.js`, així que no hi ha dues versions del
# mateix: si es canvia una frase, es torna a generar el seu àudio i prou.
# Es locuta el camp `veu:` (més natural i una mica més llarg) i no el `diu:`
# (que és el que es llegeix a la pantalla).

set -euo pipefail
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARREL="$(dirname "$AQUI")"
DESTI="$ARREL/public/veu"
VEU="${CV_VEU:-ca-ES-EnricNeural}"
EDGE_TTS="${CV_EDGE_TTS:-$HOME/.venv-tts/bin/edge-tts}"

[ -x "$EDGE_TTS" ] || { echo "falta edge-tts a $EDGE_TTS"; exit 1; }
mkdir -p "$DESTI"

node - "$ARREL" <<'JS' > /tmp/frases-intro.tsv
const fs = require('fs');
const path = require('path');
const codi = fs.readFileSync(path.join(process.argv[2], 'public', 'intro.js'), 'utf8');
for (const b of codi.split(/\n  \{\n/).slice(1)) {
  const id = b.match(/id:\s*'([^']+)'/)?.[1];
  const veu = b.match(/veu:\s*'((?:[^'\\]|\\.)*)'/)?.[1];
  const diu = b.match(/diu:\s*'((?:[^'\\]|\\.)*)'/)?.[1];
  const text = (veu || diu || '').replace(/\\'/g, "'");
  if (id && text) process.stdout.write(`${id}\t${text}\n`);
}
JS

N=0
while IFS=$'\t' read -r -u 3 ID TEXT; do
  MP3="$DESTI/intro-$ID.mp3"
  if [ ! -f "$MP3" ] || [ "$ARREL/public/intro.js" -nt "$MP3" ]; then
    "$EDGE_TTS" --voice "$VEU" --rate "+2%" --text "$TEXT" --write-media "$MP3" >/dev/null
  fi
  N=$((N+1))
  printf '  %-14s %s\n' "$ID" "$(du -h "$MP3" | cut -f1)"
done 3< /tmp/frases-intro.tsv
echo "  $N veus d'intro"
