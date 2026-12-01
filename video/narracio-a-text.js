/**
 * Treu el guió de narració en TSV (id, text) per a `muntar.sh`.
 *
 * Es fa amb un script i no amb un fitxer de text perquè el guió viu a
 * `narracio.js` i així no hi ha dues versions del mateix text. D'on surt la
 * imatge de cada bloc (`font`) no hi va: això només ho mira `talls.js`, que
 * sí que és Node i pot llegir el guió directament.
 */
'use strict';

const blocs = require('./narracio');

for (const b of blocs) {
  // El text va en una sola línia: els salts i les tabulacions trencarien el TSV.
  const net = b.text.replace(/\s+/g, ' ').trim();
  process.stdout.write(`${b.id}\t${net}\n`);
}
