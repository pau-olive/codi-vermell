/* Construeix la demo estàtica (GitHub Pages) a `_site/` (o la carpeta que es passi).
 *
 *   npm run estatic            -> _site/
 *   npx serve _site            -> o qualsevol servidor de fitxers
 *
 * 1. Copia `public/` tal com és. La portada del joc de les nits (`nit.html`)
 *    passa a ser `index.html`, i el mode clàssic queda a `vell.html`, igual que
 *    al servidor de Node.
 * 2. Empaqueta `server/` per al navegador amb esbuild (estatic/servidor-navegador.js)
 *    i el posa com a primer script de les pàgines.
 */
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARREL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SORTIDA = path.resolve(ARREL, process.argv[2] || '_site');
const SHIMS = path.join(ARREL, 'estatic', 'shims');

fs.rmSync(SORTIDA, { recursive: true, force: true });
fs.cpSync(path.join(ARREL, 'public'), SORTIDA, {
  recursive: true,
  filter: (f) => !/\.tmp\./.test(f) && !/-prova\.html$/.test(f),
});
fs.renameSync(path.join(SORTIDA, 'index.html'), path.join(SORTIDA, 'vell.html'));
fs.renameSync(path.join(SORTIDA, 'nit.html'), path.join(SORTIDA, 'index.html'));
// Hi ha enllaços a `nit.html` des del mode clàssic: que segueixin funcionant.
fs.copyFileSync(path.join(SORTIDA, 'index.html'), path.join(SORTIDA, 'nit.html'));
fs.writeFileSync(path.join(SORTIDA, '.nojekyll'), '');

// Fitxers que el servidor llegeix amb `fs` en arrencar: van dins del paquet.
const virtuals = {};
function afegeix(rel) {
  const abs = path.join(ARREL, rel);
  if (fs.statSync(abs).isDirectory()) return fs.readdirSync(abs).forEach((f) => afegeix(path.join(rel, f)));
  virtuals[`/${rel.split(path.sep).join('/')}`] = fs.readFileSync(abs, 'utf8');
}
['prompts', 'public/situacions.js'].forEach(afegeix);

const fitxersVirtuals = {
  name: 'fitxers-virtuals',
  setup(b) {
    b.onResolve({ filter: /^fitxers-virtuals$/ }, () => ({ path: 'fitxers-virtuals', namespace: 'virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, () => ({ contents: JSON.stringify(virtuals), loader: 'json' }));
  },
};

await esbuild.build({
  entryPoints: [path.join(ARREL, 'estatic', 'servidor-navegador.js')],
  outfile: path.join(SORTIDA, 'servidor-navegador.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
  // Tots els mòduls del servidor viuen a /server: `__dirname` és el mateix per a tots.
  define: { __dirname: '"/server"', 'require.main': 'undefined' },
  inject: [path.join(SHIMS, 'process.js')],
  alias: {
    fs: path.join(SHIMS, 'fs.js'),
    path: path.join(SHIMS, 'path.js'),
    vm: path.join(SHIMS, 'vm.js'),
    http: path.join(SHIMS, 'buits.js'),
    child_process: path.join(SHIMS, 'buits.js'),
    crypto: path.join(SHIMS, 'buits.js'),
  },
  plugins: [fitxersVirtuals],
});

const ETIQUETA = '<script src="servidor-navegador.js"></script>';
for (const pagina of ['index.html', 'nit.html', 'vell.html']) {
  const f = path.join(SORTIDA, pagina);
  const html = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, html.replace(/<head>/i, `<head>\n    ${ETIQUETA}`));
}
const mida = fs.statSync(path.join(SORTIDA, 'servidor-navegador.js')).size;
console.log(`Demo estàtica a ${path.relative(ARREL, SORTIDA) || '.'} (servidor al navegador: ${(mida / 1024).toFixed(0)} KB)`);
