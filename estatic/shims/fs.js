// `fs` virtual: només lectura dels fitxers que el servidor llegeix en arrencar
// (prompts i catàleg de situacions), empaquetats a la compilació. Escriure no fa res:
// al navegador les sales viuen a la memòria de la pestanya.
const FITXERS = require('fitxers-virtuals');
const enoent = (f) => Object.assign(new Error(`ENOENT: ${f}`), { code: 'ENOENT' });
module.exports = {
  existsSync: (f) => Object.prototype.hasOwnProperty.call(FITXERS, f),
  readFileSync(f) { if (!this.existsSync(f)) throw enoent(f); return FITXERS[f]; },
  readFile(f, a, b) { const cb = typeof a === 'function' ? a : b; try { cb(null, this.readFileSync(f)); } catch (e) { cb(e); } },
  readdirSync: (d) => Object.keys(FITXERS).filter((f) => f.startsWith(`${d}/`)).map((f) => f.slice(d.length + 1)).filter((f) => !f.includes('/')),
  statSync(f) { if (!this.existsSync(f)) throw enoent(f); return { size: FITXERS[f].length, isFile: () => true, isDirectory: () => false }; },
  writeFileSync() {},
  mkdirSync() {},
  unlinkSync() {},
  renameSync() {},
  appendFileSync() {},
};
