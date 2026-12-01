#!/usr/bin/env bash
#
# Genera la veu d'en Quim per al tutorial.
#
#   bash video/veus-tutorial.sh
#
# Les frases surten de `public/tutorial.js`, de manera que no hi ha dues
# versions del mateix text: si es canvia una frase, es torna a generar el seu
# àudio i prou.
#
# Els fitxers es desen a `public/veu/` i es serveixen com qualsevol altre
# recurs: la veu funciona sense xarxa, igual que la resta del joc. Es fa així
# i no amb la síntesi del navegador perquè `speechSynthesis` no garanteix cap
# veu catalana: en molts equips llegiria el català amb accent castellà o
# directament no diria res.

set -euo pipefail
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARREL="$(dirname "$AQUI")"
DESTI="$ARREL/public/veu"
VEU="${CV_VEU:-ca-ES-EnricNeural}"
EDGE_TTS="${CV_EDGE_TTS:-$HOME/.venv-tts/bin/edge-tts}"

[ -x "$EDGE_TTS" ] || { echo "falta edge-tts a $EDGE_TTS"; exit 1; }
mkdir -p "$DESTI"

node - "$ARREL" <<'JS' > /tmp/frases-tutorial.tsv
const fs = require('fs');
const path = require('path');
const codi = fs.readFileSync(path.join(process.argv[2], 'public', 'tutorial.js'), 'utf8');
// Les frases són els `diu:` del fitxer de passos.
// Es locuta el camp `veu:` si el pas en té; si no, el `diu:`. El text escrit
// està limitat a 30 caràcters i en veu alta quedaria sec.
const blocs = codi.split(/\n  \{\n/).slice(1);
for (const b of blocs) {
  const id = b.match(/id:\s*'([^']+)'/)?.[1];
  if (!id) continue;
  const veu = b.match(/veu:\s*'((?:[^'\\]|\\.)*)'/)?.[1];
  const diu = b.match(/diu:\s*'((?:[^'\\]|\\.)*)'/)?.[1];
  const text = (veu || diu || '').replace(/\\'/g, "'");
  if (text) process.stdout.write(`${id}\t${text}\n`);
}
JS

N=0
while IFS=$'\t' read -r -u 3 ID TEXT; do
  MP3="$DESTI/$ID.mp3"
  if [ ! -f "$MP3" ] || [ "$ARREL/public/tutorial.js" -nt "$MP3" ]; then
    "$EDGE_TTS" --voice "$VEU" --rate "+4%" --text "$TEXT" --write-media "$MP3" >/dev/null
  fi
  N=$((N+1))
  printf '  %-12s %s\n' "$ID" "$(du -h "$MP3" | cut -f1)"
done 3< /tmp/frases-tutorial.tsv

echo "  $N veus a public/veu/"
