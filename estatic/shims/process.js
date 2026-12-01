// `process` per al navegador: la demo sempre va en mode local (cap crida a cap model).
export const process = {
  env: { CV_MODE: 'local' },
  argv: [],
  pid: 1,
  platform: 'browser',
  cwd: () => '/',
  nextTick: (f, ...a) => queueMicrotask(() => f(...a)),
  on() {},
};
