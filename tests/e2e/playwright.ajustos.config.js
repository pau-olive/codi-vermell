/** Proves e2e d'ajustos, xat amb veu i resum. Port propi: 4364 (mode local). */
const path = require('path');
const { defineConfig, devices } = require('@playwright/test');
if (process.platform !== 'win32') delete process.env.DISPLAY;
const PORT = Number(process.env.CV_AJ_PORT || 4364);
const ARGS = [
  ...(process.platform === 'win32'
    ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
    : ['--use-gl=egl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']),
  '--autoplay-policy=no-user-gesture-required',
];
module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /ajustos-xat-resum\.spec\.js/,
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1280, height: 760 },
    ...devices['Desktop Chrome'],
    launchOptions: { args: ARGS },
  },
  webServer: {
    command: 'node server/index.js',
    cwd: path.join(__dirname, '..', '..'),
    port: PORT,
    reuseExistingServer: false,
    env: { CV_PORT: String(PORT), CV_MODE: 'local', CV_SEGONS_FASE: '9999' },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
