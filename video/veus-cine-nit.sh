#!/usr/bin/env bash
#
# Veu en off de la cinemàtica de cada nit (4 incidents).
#
#   bash video/veus-cine-nit.sh
#
# El text de la veu és `veu` de `public/incidents.js`; titol i text han de ser IDÈNTICS als
# que envia el servidor a `incident` (`server/nit.js`): el client només fa sonar la veu si el
# text coincideix. Genera `public/veu/cine-nit1.mp3` ... `cine-nit4.mp3`.
set -euo pipefail
export LC_ALL=C
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARREL="$(dirname "$AQUI")"
DESTI="$ARREL/public/veu"
VEU="${CV_VEU:-ca-ES-EnricNeural}"
RITME="${CV_RITME_CINE:--4%}"
EDGE_TTS="${CV_EDGE_TTS:-$HOME/.venv-tts/bin/edge-tts}"
[ -x "$EDGE_TTS" ] || { echo "falta edge-tts a $EDGE_TTS"; exit 1; }
mkdir -p "$DESTI"

node - "$ARREL" <<'JS' > /tmp/frases-cine-nit.tsv
const fs = require('fs');
const path = require('path');
const codi = fs.readFileSync(path.join(process.argv[2], 'public', 'incidents.js'), 'utf8')
  .replace('export const INCIDENTS =', 'return');
const llista = new Function(codi)();
llista.forEach((x, i) => {
  process.stdout.write(`${i + 1}\t${x.veu}\n`);
});
JS

while IFS=$'\t' read -r -u 3 N TEXT; do
  MP3="$DESTI/cine-nit$N.mp3"
  "$EDGE_TTS" --voice "$VEU" --rate "$RITME" --text "$TEXT" --write-media "$MP3" >/dev/null
  SEG=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$MP3")
  printf '  nit %s  %6.2fs  %s\n' "$N" "$SEG" "$TEXT"
done 3< /tmp/frases-cine-nit.tsv

# --- Locució del TEXT COMPLET de pantalla (títol + text de l'incident) i dels objectius privats ---
# `public/veu/cine-nitN-text.mp3` i `public/veu/cine-obj-<id>.mp3`: els fa servir `narracio-cine.js`
# quan el text que arriba és el de sèrie; si el director d'IA en canvia el text, el servidor (`/api/veu`)
# o el navegador el sintetitzen.
node - "$ARREL" <<'JS' > /tmp/frases-cine-text.tsv
const fs = require('fs');
const path = require('path');
const codi = fs.readFileSync(path.join(process.argv[2], 'public', 'incidents.js'), 'utf8')
  .replace('export const INCIDENTS =', 'return');
new Function(codi)().forEach((x, i) => process.stdout.write(`cine-nit${i + 1}-text\t${x.titol}. ${x.text}\n`));
const obj = fs.readFileSync(path.join(process.argv[2], 'server', 'objectius.js'), 'utf8');
const re = /id: '([a-z_]+)',\s*titol: '([^']+)',\s*text: '([^']+)'/g;
let m;
while ((m = re.exec(obj))) process.stdout.write(`cine-obj-${m[1]}\tEl teu objectiu: ${m[2]}. ${m[3]}\n`);
JS
while IFS=$'\t' read -r -u 3 NOM TEXT; do
  MP3="$DESTI/$NOM.mp3"
  "$EDGE_TTS" --voice "$VEU" --rate "$RITME" --text "$TEXT" --write-media "$MP3" >/dev/null
  SEG=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$MP3")
  printf '  %-22s %6.2fs\n' "$NOM" "$SEG"
done 3< /tmp/frases-cine-text.tsv
