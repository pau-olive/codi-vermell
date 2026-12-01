#!/usr/bin/env bash
# Munta el vídeo i deixa constància del resultat. Pensat per executar-se
# desacoblat (setsid) perquè sobrevisqui al tancament de la sessió.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p video/sortida; LOG=video/sortida/muntatge.log
{
  echo "=== INICI $(date '+%F %T') ==="
  bash video/muntar.sh
  R=$?
  echo "=== FI $(date '+%F %T') (codi $R) ==="
  if [ -f video/sortida/codi-vermell-demostracio.mp4 ]; then
    echo "LLEST: $(ls -la video/sortida/codi-vermell-demostracio.mp4 | awk '{print $5" bytes"}')"
    ffprobe -v error -show_entries format=duration -of csv=p=0 video/sortida/codi-vermell-demostracio.mp4
  else
    echo "NO S'HA GENERAT EL VÍDEO"
  fi
} >> "$LOG" 2>&1
