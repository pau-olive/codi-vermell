// Mòduls de Node que al navegador no fan falta: http (no hi ha servidor),
// child_process (la veu en off cau al speechSynthesis del navegador) i crypto.
module.exports = {
  createServer: () => ({ listen() {}, on() {}, close() {} }),
  execFile: (...a) => { const cb = a.find((x) => typeof x === 'function'); if (cb) setTimeout(() => cb(new Error('no disponible al navegador'))); },
  createHash: () => {
    let s = '';
    const h = { update: (t) => { s += String(t); return h; }, digest: () => {
      let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0;
      return x.toString(16).padStart(8, '0').repeat(5);
    } };
    return h;
  },
  randomBytes: (n) => ({ toString: () => Array.from({ length: n }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('') }),
  randomUUID: () => crypto.randomUUID(),
};
