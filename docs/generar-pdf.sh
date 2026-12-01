#!/usr/bin/env bash
#
# Genera els dos documents en PDF a partir de l'HTML.
#   bash docs/generar-pdf.sh
#
# Fa servir el Chromium de Playwright (ja és una dependència de
# desenvolupament) en mode headless, amb mida A4 i sense capçaleres ni peus
# del navegador. Els HTML són la font: els PDF no s'editen mai a mà.

set -euo pipefail
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

node - "$AQUI" <<'JS'
const path = require('path');
const { chromium } = require('@playwright/test');

const dir = process.argv[2];
const feines = [
  ['dossier.html', 'CODI-VERMELL-Dossier-de-disseny.pdf'],
  ['fitxa-comercial.html', 'CODI-VERMELL-Fitxa-comercial.pdf'],
];

(async () => {
  const nav = await chromium.launch();
  const pag = await nav.newPage();
  for (const [origen, desti] of feines) {
    await pag.goto('file://' + path.join(dir, origen), { waitUntil: 'networkidle' });
    await pag.emulateMedia({ media: 'print' });
    const sortida = path.join(dir, desti);
    await pag.pdf({
      path: sortida,
      format: 'A4',
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    const fs = require('fs');
    console.log(`  ${desti}  ${Math.round(fs.statSync(sortida).size / 1024)} KB`);
  }
  await nav.close();
})();
JS
