/* ==========================================================================
   CODI VERMELL — RESULTATS DE LA NIT i PANTALLA FINAL
   --------------------------------------------------------------------------
   Substitueixen la reunió: ja no es vota res ni se sospita de ningú. En
   acabar cada nit es llegeix què ha passat i què ha fet cadascú segons el
   seu càrrec; en acabar la quarta, si heu guanyat o heu perdut.

   Dues funcions pures de DOM: reben la vista del servidor i tornen un
   objecte `{actualitza, tanca}`. No parlen amb el servidor: avisen amb els
   ganxos `onSegueix` / `onReinicia` / `alMenu`.

   Res no és clicable com a única via: cada botó porta la tecla escrita
   (ESPAI continuar, R tornar a jugar, M menú), perquè amb el punter
   capturat el navegador no lliura els clics.
   ========================================================================== */

const esc = (t) =>
  String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

export const NOM_ROL = {
  direccio: 'DIRECCIÓ',
  infermeria: 'INFERMERIA',
  logistica: 'LOGÍSTICA',
  comunicacio: 'COMUNICACIÓ',
};
const COLOR_ROL = {
  direccio: '#ff4d5e',
  infermeria: '#ff8a3d',
  logistica: '#ffd23f',
  comunicacio: '#3ddc97',
};
/** Què fa cada càrrec, en una frase, perquè es llegeixi al costat de les xifres. */
const FEINA_ROL = {
  direccio: 'coordina l’equip',
  infermeria: 'cura més de pressa',
  logistica: 'troba el material',
  comunicacio: 'avisa els companys',
};

const MORT_PER = { zombi: 'mort per un zombi', ferit: 'mort per les ferides' };

function plural(n, u, p) {
  return `${n} ${n === 1 ? u : p}`;
}

/** La frase que resumeix la nit, escrita a mà i no com una llista de xifres. */
function resum(r) {
  const peces = [];
  peces.push(r.curats ? `Heu curat ${plural(r.curats, 'ferit', 'ferits')}` : 'No heu curat ningú');
  if (r.zombisMorts) peces.push(`abatut ${plural(r.zombisMorts, 'zombi', 'zombis')}`);
  const morts = r.morts || 0;
  const cap = morts ? `i ${plural(morts, 'company ha mort', 'companys han mort')}` : 'i no ha mort cap company';
  return `${peces.join(', ')} ${cap}.`;
}

function filaJugador(j, jo, obj = null, explicacio = '', max = 1) {
  const pct = (v) => Math.max(4, Math.round(((v || 0) / Math.max(1, max)) * 100));
  const rol = j.rol;
  const estat = j.viu === false
    ? `<em class="mort">${esc(MORT_PER[j.mort_per] || 'mort')}</em>`
    : '<em class="viu">viu</em>';
  return `
    <li class="${rol === jo ? 'jomateix' : ''} ${j.viu === false ? 'caigut' : ''}" style="--c:${COLOR_ROL[rol] || '#9db0ab'}">
      <div class="nit-res-nom">
        <b>${esc(j.nom || NOM_ROL[rol] || rol)}${rol === jo ? ' <i>(tu)</i>' : ''}</b>
        <small>${esc(NOM_ROL[rol] || rol)} · ${esc(FEINA_ROL[rol] || '')}</small>
        ${estat}
      </div>
      ${obj ? `<p class="nit-res-obj ${obj.cumplit === false ? 'no' : 'si'}" title="${esc(obj.detall || '')}">${obj.cumplit === false ? '✗' : '✓'} ${esc(obj.titol || '')}${obj.cumplits != null ? ` · ${esc(obj.cumplits)}/${esc(obj.nits ?? 4)}` : ''}</p>` : ''}
      ${explicacio ? `<p class="nit-res-expl" data-rol="${esc(rol)}">${esc(explicacio)}</p>` : ''}
      <div class="nit-res-xifres">
        <span><b>${esc(j.curats ?? 0)}</b>curats</span>
        <span><b>${esc(j.zombisMorts ?? 0)}</b>zombis abatuts</span>
        <span><b>${esc(j.morts ?? 0)}</b>${(j.morts ?? 0) === 1 ? 'mort' : 'morts'}</span>
      </div>
      <div class="nit-res-barres">
        <i class="cur" style="--w:${pct(j.curats)}%" title="curats"></i>
        <i class="zom" style="--w:${pct(j.zombisMorts)}%" title="zombis abatuts"></i>
      </div>
    </li>`;
}

/**
 * Resultats d'una nit.
 *
 * @param {HTMLElement} capa on es penja
 * @param {object} v vista del servidor
 * @param {object} o `rol` (el meu), `segons` (compte enrere visible),
 *   `onSegueix` (quan es prem ESPAI o ENTER)
 */
export function pintaResultats(capa, v, { rol, segons = 12, onSegueix } = {}) {
  const llista = v.resultats || [];
  const r = llista.find((x) => x.nit === v.nit) || llista[llista.length - 1] || { nit: v.nit, jugadors: [] };
  const ultima = r.nit >= (v.totalNits || 4);

  const n = document.createElement('div');
  n.className = 'nit-resultats';
  n.innerHTML = `
    <div class="nit-res-caixa">
      <span class="nit-et">NIT ${esc(r.nit)} DE ${esc(v.totalNits || 4)}</span>
      <h2>${r.morts ? 'Hem tingut baixes' : 'Heu aguantat la nit'}</h2>
      <p class="nit-res-resum">${esc(resum(r))}</p>
      <ul class="nit-res-jugadors">${(r.jugadors || []).map((j) => filaJugador(j, rol, (r.objectius || []).find((o) => o.rol === j.rol), '', Math.max(1, ...(r.jugadors || []).flatMap((x) => [x.curats || 0, x.zombisMorts || 0])))).join('')}</ul>
      <div class="nit-res-sortides">
        <button type="button" class="nit-segueix"><kbd>ESPAI</kbd> Continuar</button>
      </div>
    </div>`;
  capa.appendChild(n);


  let fet = false;
  const segueix = () => {
    if (fet) return;
    fet = true;
    n.querySelector('.nit-segueix').disabled = true;
    onSegueix?.();
  };
  n.querySelector('.nit-segueix').addEventListener('click', segueix);
  const tecla = (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      segueix();
    }
  };
  addEventListener('keydown', tecla);

  return {
    tanca() {
      removeEventListener('keydown', tecla);
      n.remove();
    },
  };
}

/** Suma les estadístiques de totes les nits per jugador (si el servidor no ho ha fet). */
function totals(v) {
  const per = new Map();
  for (const r of v.resultats || []) {
    for (const j of r.jugadors || []) {
      const t = per.get(j.rol) || { rol: j.rol, nom: j.nom, curats: 0, zombisMorts: 0, morts: 0, viu: true, mort_per: null };
      t.nom = j.nom || t.nom;
      t.curats += j.curats || 0;
      t.zombisMorts += j.zombisMorts || 0;
      t.morts += j.morts || 0;
      t.viu = j.viu !== false;
      t.mort_per = j.mort_per || t.mort_per;
      per.set(j.rol, t);
    }
  }
  return [...per.values()];
}

/**
 * La pantalla final: victòria o derrota, per què, i les estadístiques per
 * càrrec de tota la partida.
 */
export function pintaFinal(capa, v, { rol, alMenu, onReinicia } = {}) {
  const f = v.final || {};
  const guanya = !!f.guanya;

  const n = document.createElement('div');
  n.className = `nit-final ${guanya ? 'guanyes' : 'perds'}`;
  const cos = (vf) => {
    const ff = vf.final || {};
    const jugadors = (ff.jugadors && ff.jugadors.length ? ff.jugadors : totals(vf));
    const ex = ff.explicacio || null;
    const objectius = ff.objectius || [];
    return `
      <span class="nit-et">${guanya ? 'VICTÒRIA' : 'DERROTA'}</span>
      <h2>${guanya ? 'EL ZOMBI ZERO HA CAIGUT' : 'L’HOSPITAL HA CAIGUT'}</h2>
      <p>${esc(ff.motiu || (guanya ? 'Heu sobreviscut a les quatre nits.' : 'No heu aguantat la nit.'))}</p>
      ${ex ? `<div class="nit-final-expl">
        ${ex.veredicte ? `<b>${esc(ex.veredicte)}</b>` : ''}
        ${ex.global ? `<p>${esc(ex.global)}</p>` : ''}
        ${ex.decisio_clau ? `<p class="clau">${esc(ex.decisio_clau)}</p>` : ''}
      </div>` : ''}
      <ul class="nit-res-jugadors">${jugadors.map((j) => filaJugador(
        j, rol, objectius.find((o) => o.rol === j.rol), ex?.jugadors?.[j.rol] || '', Math.max(1, ...jugadors.flatMap((x) => [x.curats || 0, x.zombisMorts || 0])),
      )).join('')}</ul>
      <div class="nit-final-sortides">
        <button type="button" class="nit-torna"><kbd>R</kbd> Una altra partida</button>
        ${alMenu ? '<button type="button" class="nit-al-menu"><kbd>M</kbd> Tornar al menú</button>' : ''}
      </div>`;
  };
  const caixa = document.createElement('div');
  caixa.className = 'nit-final-caixa';
  n.appendChild(caixa);
  const pinta = (vf) => {
    caixa.innerHTML = cos(vf);
    caixa.querySelector('.nit-torna').addEventListener('click', () => onReinicia?.());
    caixa.querySelector('.nit-al-menu')?.addEventListener('click', () => alMenu?.());
  };
  pinta(v);
  capa.appendChild(n);
  let ultim = JSON.stringify(f.explicacio || null) + JSON.stringify(f.objectius || null);
  return {
    // L'explicació del model pot arribar uns segons després de la local: es repinta si ha canviat.
    actualitza(vf) {
      const clau = JSON.stringify(vf.final?.explicacio || null) + JSON.stringify(vf.final?.objectius || null);
      if (clau === ultim) return;
      ultim = clau;
      pinta(vf);
    },
    tanca: () => n.remove(),
  };
}
