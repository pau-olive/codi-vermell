#!/usr/bin/env bash
#
# Construeix entrega/CODI-VERMELL-entrega/ i el zip per a Windows.
#   bash entrega/construeix-paquet.sh
#
# Copia del repositori NOMES el que fa falta per jugar (server/, public/, prompts/,
# eines-3d/planta.json), hi afegeix Node portable (es baixa una vegada a ~/cv-dl/node-win,
# amb comprovacio de sha256 contra nodejs.org), els PDF i els crèdits.
# No copia .env ni cap clau.
set -euo pipefail
ARREL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENT="$ARREL/entrega"
DEST="$ENT/CODI-VERMELL-entrega"
NODE_VER="${NODE_VER:-$(node -p 'process.versions.node')}"
CACHE="${CV_CACHE_NODE:-$HOME/cv-dl/node-win}"
ZIPNODE="node-v$NODE_VER-win-x64.zip"

mkdir -p "$CACHE"
if [ ! -f "$CACHE/$ZIPNODE" ]; then
  curl -sSf -o "$CACHE/$ZIPNODE" "https://nodejs.org/dist/v$NODE_VER/$ZIPNODE"
fi
ESPERAT="$(curl -sSf "https://nodejs.org/dist/v$NODE_VER/SHASUMS256.txt" | grep " $ZIPNODE\$" | cut -d' ' -f1)"
REAL="$(sha256sum "$CACHE/$ZIPNODE" | cut -d' ' -f1)"
[ "$ESPERAT" = "$REAL" ] || { echo "sha256 de Node no coincideix"; exit 1; }

rm -rf "$DEST" "$ENT/CODI-VERMELL-entrega.zip"
mkdir -p "$DEST/joc/eines-3d" "$DEST/joc/dades" "$DEST/node"
rsync -a --exclude='*.spec.js' --exclude='*-prova.html' --exclude='*.tmp.*' "$ARREL/public" "$ARREL/server" "$ARREL/prompts" "$DEST/joc/"
cp "$ARREL/eines-3d/planta.json" "$DEST/joc/eines-3d/"
cp "$ARREL/package.json" "$ARREL/README.md" "$ARREL/.env.example" "$DEST/joc/"
# El paquet no porta cap dependencia de desenvolupament.
node -e "const f='$DEST/joc/package.json';const p=require(f);delete p.devDependencies;require('fs').writeFileSync(f,JSON.stringify(p,null,2))"

TMP="$(mktemp -d)"; unzip -q "$CACHE/$ZIPNODE" -d "$TMP"
cp "$TMP"/node-v*/node.exe "$TMP"/node-v*/LICENSE "$DEST/node/"
rm -rf "$TMP"

cp "$ENT/jugar.cmd" "$ENT/LLEGEIX-ME.txt" "$DEST/"
cp "$ARREL/public/model/CREDITS.txt" "$DEST/CREDITS.txt"
cp "$ARREL"/docs/CODI-VERMELL-Dossier-de-disseny.pdf "$ARREL"/docs/CODI-VERMELL-Fitxa-comercial.pdf "$DEST/"
cp "$ENT/GUIO-DEFENSA.md" "$DEST/"

( cd "$ENT" && zip -qr CODI-VERMELL-entrega.zip CODI-VERMELL-entrega )
du -sh "$DEST" "$ENT/CODI-VERMELL-entrega.zip"
echo "Fet: $ENT/CODI-VERMELL-entrega.zip"
