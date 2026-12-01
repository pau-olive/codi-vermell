/**
 * Configuració de les proves d'extrem a extrem.
 *
 *   npm run prova:e2e
 *
 * Les proves arrenquen el servidor elles mateixes en mode local (sense xarxa),
 * perquè han de ser deterministes i no poden dependre ni de la latència ni de
 * la quota d'un model.
 */

const path = require('path');
const { defineConfig, devices } = require('@playwright/test');

// EL `DISPLAY` HERETAT DEIXA EL NAVEGADOR SENSE WEBGL. Es treu aquí.
//
// Aquest servidor sol tenir `DISPLAY=localhost:12.0` apuntant a una sessió
// SSH que ja és morta. Amb una pantalla declarada, el Chromium prova d'anar
// per X11, l'ANGLE es queda a `xcb_connect()` i **no hi ha context WebGL**:
// tot el que sigui 3D no arrenca i l'únic que es veu és un «could not create
// a WebGL context» que no diu res de la causa. Sense la variable, el mateix
// Chromium pinta per EGL i tira.
if (process.platform !== 'win32') delete process.env.DISPLAY;

// ELS ARGUMENTS DEL NAVEGADOR DEPENEN DE LA MÀQUINA.
//
// Mesurat amb el joc carregat, 1280×760:
//
//   portàtil (Windows), Direct3D 11 ············ 60,1 fps  ← la targeta de debò
//   portàtil, per omissió ·······················10,9 fps
//   servidor (Linux), EGL ·······················14,6 fps
//   servidor, programari pur ·····················8,6 fps
//
// Al servidor les dues acaben a SwiftShader —la targeta Intel penja del grup
// `render` i l'usuari no hi és—, però per EGL s'hi arriba molt millor. Al
// portàtil es pinta amb la targeta i el bucle toca el sostre dels 60 que
// marca el navegador: les proves de 3D hi van cinc vegades més de pressa.
const ARGS_NAVEGADOR = [
  ...(process.platform === 'win32'
    ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
    : ['--use-gl=egl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']),
  '--autoplay-policy=no-user-gesture-required',
];

const PORT = 4372;
const ARREL = path.join(__dirname, '..', '..');

module.exports = defineConfig({
  testDir: __dirname,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false, // les partides comparteixen servidor
  workers: 1,
  outputDir: path.join(__dirname, "..", "..", "test-results-zombis"),
  retries: 0,
  // Ruta absoluta: els camins relatius del reporter es resolen contra el
  // `testDir`, i l'informe acabava a `tests/e2e/tests/informes/`.
  reporter: [['list'], ['json', { outputFile: path.join(ARREL, 'tests', 'informes', 'e2e-zombis.json') }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'ca-ES',
    colorScheme: 'dark',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // El joc és 3D: sense WebGL per programari, el Chromium sense finestra no
  // dibuixa res i totes les proves fallarien per una raó que no té res a
  // veure amb el joc.
  projects: [
    {
      name: 'escriptori',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1500, height: 950 },
        launchOptions: { args: ARGS_NAVEGADOR },
      },
    },
  ],
  webServer: {
    command: 'node server/index.js',
    cwd: ARREL,
    port: PORT,
    reuseExistingServer: false,
    env: {
      CV_PORT: String(PORT),
      CV_MODE: 'local',
      CV_SEGONS_FASE: '9999',
    },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
