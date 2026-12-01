#!/usr/bin/env bash
#
# Regenera les captures del dossier (docs/img/nou-*.jpg) a partir del joc actual.
#   bash entrega/captures.sh
#
# 1. Passa les proves de pantalles i la verificacio final, que deixen els PNG a
#    tests/informes/captures/. 2. Els redueix a JPG de 900 px a docs/img/.
# Despres, bash docs/generar-pdf.sh per refer els PDF.
set -euo pipefail
ARREL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ARREL"
export DISPLAY=
nice -n 10 npx playwright test --config tests/e2e/playwright.zombis.config.js zombis-client.spec.js zombis-flux.spec.js || true
nice -n 10 node tests/e2e/verificacio-final.js || true
nice -n 10 npx playwright test --config tests/e2e/playwright.infeccio.config.js infeccio.spec.js || true
C=tests/informes/captures
mkdir -p docs/img
for par in "client-01-cinematica-nit1:nou-cinematica" "client-02-nit1:nou-nit1" "infeccio-nivell2-uci:nou-infeccio" "final-C2-minijoc-A:nou-minijoc" "client-12-resultats:nou-resultats" "flux-n4-4-tret:nou-boss"; do
  o=${par%%:*}; d=${par##*:}
  [ -f "$C/$o.png" ] && ffmpeg -nostdin -loglevel error -y -i "$C/$o.png" -vf scale=900:-1 -q:v 5 "docs/img/$d.jpg" && echo "  docs/img/$d.jpg"
done
