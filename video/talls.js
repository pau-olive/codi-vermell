/**
 * Decideix quina imatge va a cada bloc de narració.
 *
 *   node video/talls.js <durades.tsv>   →  TSV: id, font, inici, objectiu, disponible
 *
 * La regla és que **la veu mana**: la durada de cada tall és exactament la
 * del seu fitxer de narració, que `muntar.sh` ha mesurat amb ffprobe.
 *
 * D'on surt la imatge ho diu el guió (`narracio.js`, camp `font`):
 *
 *   { gravacio: 'marca' }  un tros de la partida gravada. L'inici és el
 *                          marcador que `grabar.js` va escriure a
 *                          `escenes.json` mentre jugava, i el material
 *                          disponible arriba fins al marcador següent.
 *   { retol: 'nom' }       un cartell PNG. No té inici ni final: dura el que
 *                          dura la veu.
 *
 * Per què l'ordre dels blocs NO mana sobre el de la gravació
 * ---------------------------------------------------------
 * La versió d'abans anava amb un cursor que només avançava, i qualsevol bloc
 * que volgués tornar enrere es quedava amb el tros que tocava al cursor. Amb
 * el joc nou això no val: la pel·lícula d'obertura es grava tota seguida al
 * principi i els seus plans surten repartits pel vídeo —l'entrada al
 * començament, el primer pla de la fitxa al segon bloc i el de l'ajupit al
 * mig—, de manera que cada bloc va a buscar el seu marcador i prou.
 *
 * Si un bloc de narració és més llarg que el seu tros de gravació, NO es
 * retalla la veu: `muntar.sh` congela l'últim fotograma la resta del temps.
 * Val més una pausa que perdre mitja frase.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'sortida');
const guio = require('./narracio');
const resum = JSON.parse(fs.readFileSync(path.join(DIR, 'escenes.json'), 'utf8'));

const durades = new Map(
  fs
    .readFileSync(process.argv[2], 'utf8')
    .trim()
    .split('\n')
    .map((l) => l.split('\t'))
    .map(([id, dur]) => [id, Number(dur)]),
);

/**
 * Quant abans del marcador comença el tall. Cinc segons, i no mig.
 *
 * El rellotge del gravador i el del fitxer de vídeo no van exactament igual:
 * Playwright escriu cada fotograma amb l'instant en què el navegador l'ha
 * pintat, i en una màquina que renderitza per programari se'n perden pel camí
 * —mesurat en aquesta: el minijoc de curar passava al segon 235 del vídeo
 * quan el gravador l'havia marcat al 239. La diferència creix al llarg de la
 * gravació i no es pot saber per endavant.
 *
 * Per això cada tall comença cinc segons abans del seu marcador i el gravador
 * s'espera uns segons abans de fer l'acció: amb aquest coixí a banda i banda,
 * el gest cau sempre dins del tros, encara que el desfasament sigui de cinc
 * segons amunt o avall. El que es veu de més és l'arribada al llit, que
 * tampoc fa cap mal.
 */
const MARGE = 5.0;

/**
 * El tros de gravació d'un marcador: des d'ell fins al marcador següent.
 *
 * Es talla al següent a posta. Un bloc que es menja l'escena de després
 * ensenya una cosa mentre la veu n'explica una altra, i això es nota molt
 * més que un fotograma congelat al final.
 */
function tros(marca) {
  const i = resum.escenes.findIndex((e) => e.nom === marca);
  if (i < 0) return null;
  const inici = Math.max(0, resum.escenes[i].t - MARGE);
  const seguent = resum.escenes[i + 1] ? resum.escenes[i + 1].t : resum.durada_s;
  return { inici, fins: Math.max(inici + 0.5, seguent) };
}

let avisos = 0;

for (const bloc of guio) {
  const dur = durades.get(bloc.id);
  if (!dur) continue;

  if (bloc.font?.retol) {
    process.stdout.write(
      [bloc.id, `retol:${bloc.font.retol}`, '0.00', dur.toFixed(2), dur.toFixed(2)].join('\t') + '\n',
    );
    continue;
  }

  const marca = bloc.font?.gravacio;
  let t = tros(marca);
  if (!t) {
    // Un bloc NO es pot saltar mai. La veu va tota seguida en una sola
    // pista, de manera que un bloc sense imatge no deixa un forat: desplaça
    // tota la resta del vídeo i la narració queda parlant d'una altra cosa
    // fins al final. Val més ensenyar el principi de la gravació.
    console.error(`  avís: el bloc ${bloc.id} demana el marcador «${marca}», que no s'ha gravat`);
    avisos++;
    t = { inici: 0, fins: resum.durada_s };
  }

  const disponible = Math.max(0.5, t.fins - t.inici);
  if (disponible < dur - 0.5) {
    console.error(
      `  avís: ${bloc.id} té ${disponible.toFixed(1)} s d'imatge per a ${dur.toFixed(1)} s de veu` +
        ` (es congelarà ${(dur - disponible).toFixed(1)} s)`,
    );
    avisos++;
  }

  process.stdout.write(
    [
      bloc.id,
      `gravacio:${resum.rol || 'logistica'}`,
      t.inici.toFixed(2),
      dur.toFixed(2),
      Math.min(dur, disponible).toFixed(2),
    ].join('\t') + '\n',
  );
}

if (avisos) console.error(`  (${avisos} avís(os): el muntatge segueix igualment)`);
