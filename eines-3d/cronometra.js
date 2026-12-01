// node cronometra.js <nom> <ordre...>  : executa l'ordre, desa el log a %CV_OUT%\<nom>.log i el temps a temps.txt
const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const out = process.env.CV_OUT || '.'; fs.mkdirSync(out, { recursive: true });
const nom = process.argv[2]; const cmd = process.argv.slice(3).join(' ');
const fd = fs.openSync(path.join(out, nom + '.log'), 'w'); const t = Date.now();
const r = spawnSync(cmd, { shell: true, stdio: ['ignore', fd, fd], cwd: process.cwd() });
const s = ((Date.now() - t) / 1000).toFixed(0);
fs.appendFileSync(path.join(out, 'temps.txt'), `${nom}\trc=${r.status}\t${s}s\n`);
