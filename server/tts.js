/**
 * CODI VERMELL — veu del servidor (text → mp3) amb edge-tts.
 *
 * Serveix la veu en off de les cinemàtiques quan el text no és el gravat (el
 * del director d'IA). El resultat es desa a `dades/veu-cache/<hash>.mp3`: el
 * mateix text només es sintetitza un cop. Sense `edge-tts` o sense xarxa torna
 * `null` i el client llegeix el text amb el `speechSynthesis` del navegador.
 * Sense shell: el text va com a argument d'`execFile`.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const DIR = path.join(__dirname, '..', 'dades', 'veu-cache');
const EDGE = process.env.CV_EDGE_TTS || path.join(process.env.HOME || '', '.venv-tts', 'bin', 'edge-tts');
const VEU = process.env.CV_VEU || 'ca-ES-EnricNeural';
const RITME = process.env.CV_RITME_CINE || '-4%';
const MAX_TEXT = 700;
const MAX_PER_MINUT = 30;

let actius = 0;
const quan = [];
const enCurs = new Map();

function netejaText(t) {
  return String(t || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

/** Torna la ruta de l'mp3 (cache o acabat de fer) o `null`. */
function sintetitza(text) {
  const net = netejaText(text);
  if (net.length < 2) return Promise.resolve(null);
  const nom = crypto.createHash('sha1').update(`${VEU}|${RITME}|${net}`).digest('hex').slice(0, 24);
  const fitxer = path.join(DIR, `${nom}.mp3`);
  if (fs.existsSync(fitxer)) return Promise.resolve(fitxer);
  if (enCurs.has(nom)) return enCurs.get(nom);
  const ara = Date.now();
  while (quan.length && ara - quan[0] > 60000) quan.shift();
  if (quan.length >= MAX_PER_MINUT || actius >= 2 || !fs.existsSync(EDGE)) return Promise.resolve(null);
  quan.push(ara);
  actius++;
  fs.mkdirSync(DIR, { recursive: true });
  const tmp = `${fitxer}.${process.pid}.tmp`;
  const p = new Promise((resolve) => {
    execFile(EDGE, ['--voice', VEU, `--rate=${RITME}`, '--text', net, '--write-media', tmp], { timeout: 20000 }, (err) => {
      actius--;
      enCurs.delete(nom);
      if (err || !fs.existsSync(tmp) || fs.statSync(tmp).size < 1000) {
        try { fs.unlinkSync(tmp); } catch { /* res */ }
        return resolve(null);
      }
      fs.renameSync(tmp, fitxer);
      resolve(fitxer);
    });
  });
  enCurs.set(nom, p);
  return p;
}

module.exports = { sintetitza, netejaText, MAX_TEXT };
