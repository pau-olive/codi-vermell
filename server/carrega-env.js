/**
 * Carrega `.env` a `process.env` sense cap dependència.
 * Les variables ja presents a l'entorn manen sobre el fitxer, de manera que
 * `CV_MODE=local npm start` funciona encara que el `.env` digui una altra cosa.
 */
const fs = require('fs');
const path = require('path');

module.exports = function carregaEnv(fitxer) {
  const f = fitxer || path.join(__dirname, '..', '.env');
  if (!fs.existsSync(f)) return process.env;
  for (const linia of fs.readFileSync(f, 'utf8').split('\n')) {
    const net = linia.trim();
    if (!net || net.startsWith('#')) continue;
    const i = net.indexOf('=');
    if (i === -1) continue;
    const clau = net.slice(0, i).trim();
    let valor = net.slice(i + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    if (!(clau in process.env)) process.env[clau] = valor;
  }
  return process.env;
};
