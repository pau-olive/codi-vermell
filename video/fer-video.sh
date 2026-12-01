#!/usr/bin/env bash
# Grava i munta el vídeo de demostració de punta a punta.
#
#   bash video/fer-video.sh            # amb els agents d'IA
#   CV_MODE=local bash video/fer-video.sh
#
# Pensat per executar-se desacoblat (setsid) perquè sobrevisqui al tancament de
# la sessió. Deixa el resultat a `video/sortida/fer-video.log`.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
LOG=video/sortida-log.txt
mkdir -p video/sortida
{
  echo "=== INICI $(date '+%F %T') · mode ${CV_MODE:-ia} ==="
  CV_PORT_VIDEO="${CV_PORT_VIDEO:-4325}" node video/grabar.js
  echo "--- gravació feta, muntant ---"
  bash video/muntar.sh
  echo "=== FI $(date '+%F %T') ==="
  if [ -f video/sortida/codi-vermell-demostracio.mp4 ]; then
    D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 video/sortida/codi-vermell-demostracio.mp4)
    echo "LLEST · $(LC_ALL=C awk -v d="$D" 'BEGIN{printf "%d:%02d", int(d/60), d%60}') · $(du -h video/sortida/codi-vermell-demostracio.mp4 | cut -f1)"
    python3 - <<'PY'
import json
d = json.load(open('video/sortida/escenes.json'))
r = d.get('resultat') or {}
print('  partida:', r.get('categoria'), r.get('punts'), 'punts')
print('  IA:', json.dumps(r.get('resum_ia'), ensure_ascii=False))
PY
  else
    echo "NO S'HA GENERAT EL VÍDEO"
  fi
} >> "$LOG" 2>&1
