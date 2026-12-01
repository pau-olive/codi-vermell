// `path` de Node reduït al que fa servir el servidor (POSIX).
function normalize(p) {
  const abs = p.startsWith('/');
  const out = [];
  for (const t of p.split('/')) {
    if (!t || t === '.') continue;
    if (t === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); }
    else out.push(t);
  }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
}
const join = (...p) => normalize(p.filter(Boolean).join('/'));
const resolve = (...p) => {
  let r = '';
  for (const x of p) r = x.startsWith('/') ? x : `${r}/${x}`;
  return normalize(r.startsWith('/') ? r : `/${r}`);
};
const dirname = (p) => { const n = normalize(p); const i = n.lastIndexOf('/'); return i <= 0 ? (i === 0 ? '/' : '.') : n.slice(0, i); };
const basename = (p, ext) => { const b = normalize(p).split('/').pop(); return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; };
module.exports = { normalize, join, resolve, dirname, basename, extname, sep: '/', posix: null };
module.exports.posix = module.exports;
