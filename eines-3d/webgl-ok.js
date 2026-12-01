const { chromium } = require('playwright');
const VARIANTS = {
  'actual': ['--use-gl=swiftshader','--enable-unsafe-swiftshader'],
  'angle-swiftshader': ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'],
  'swiftshader+shm': ['--use-gl=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox','--no-sandbox'],
  'angle+shm': ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox','--no-sandbox','--in-process-gpu'],
};
(async () => {
  for (const [nom, args] of Object.entries(VARIANTS)) {
    let b;
    try {
      b = await chromium.launch({ args });
      const p = await b.newPage();
      const r = await p.evaluate(() => {
        const c = document.createElement('canvas');
        const g = c.getContext('webgl2') || c.getContext('webgl');
        return g ? g.getParameter(g.RENDERER) : 'CAP CONTEXT';
      });
      console.log(nom.padEnd(20), '→', r);
    } catch (e) { console.log(nom.padEnd(20), '→ ERROR', String(e.message).slice(0,80)); }
    finally { if (b) await b.close().catch(()=>{}); }
  }
})();
