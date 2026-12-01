/* ==========================================================================
   CODI VERMELL — RESUM DE LA PARTIDA
   --------------------------------------------------------------------------
   Una sola pantalla, poc text: les quatre nits en una fila cada una, qui ha
   destacat i una frase —generada per regles a partir de `resultats`/`final`—
   sobre què es podria haver fet diferent. Es pot treure durant la partida
   (tecla J) i en acabar. Botons: Exporta (text) i Reinicia.

   Llegeix `window.__NIT.vista` (contracte: docs/contracte-zombis.md). Tot el
   que no arribi encara del servidor s'omet sense error.
   Les funcions pures s'exporten i es proven des de Node.
   ========================================================================== */

export const NOM_ROL = { direccio: 'Direcció', infermeria: 'Infermeria', logistica: 'Logística', comunicacio: 'Comunicació' };
const ROLS = Object.keys(NOM_ROL);

const num = (x) => (Number.isFinite(x) ? x : 0);
const plural = (n, u, p) => `${n} ${n === 1 ? u : p}`;

/** Punts d'un jugador en una nit (per triar l'MVP): curar i abatre sumen, morir resta. */
export function punts(j) {
  return num(j.curats) * 2 + num(j.zombisMorts) * 3 - num(j.morts) * 2;
}

/**
 * Les dades del resum a partir d'una vista i de l'historial recollit durant la
 * partida (`historial.incidents[nit]`, `historial.reapareixences[nit]`).
 */
export function construeixResum(vista, historial = {}) {
  const v = vista || {};
  const resultats = Array.isArray(v.resultats) ? v.resultats : [];
  const nits = resultats.map((r) => ({
    nit: r.nit,
    titol: historial.incidents?.[r.nit] || '',
    curats: num(r.curats),
    morts: num(r.morts),
    zombisMorts: num(r.zombisMorts),
    reapareixences: num(historial.reapareixences?.[r.nit]),
    objectes: num(historial.objectes?.[r.nit]),
  }));

  // Totals per càrrec, sumant les nits (i el final si hi és).
  const perRol = {};
  for (const rol of ROLS) perRol[rol] = { rol, curats: 0, zombisMorts: 0, morts: 0, punts: 0 };
  for (const r of resultats) {
    for (const j of r.jugadors || []) {
      const t = perRol[j.rol];
      if (!t) continue;
      t.curats += num(j.curats);
      t.zombisMorts += num(j.zombisMorts);
      t.morts += num(j.morts);
      t.punts += punts(j);
    }
  }
  const rols = ROLS.map((r) => perRol[r]);
  const hiHaDades = resultats.some((r) => (r.jugadors || []).length);
  const mvp = hiHaDades ? [...rols].sort((a, b) => b.punts - a.punts)[0] : null;
  const f = v.final || null;
  const totals = {
    curats: nits.reduce((a, n) => a + n.curats, 0),
    morts: nits.reduce((a, n) => a + n.morts, 0),
    zombisMorts: nits.reduce((a, n) => a + n.zombisMorts, 0),
  };
  const resum = { nits, rols, mvp: mvp && mvp.punts > 0 ? mvp.rol : null, final: f, totals };
  resum.consell = fraseMillorar(resum, v);
  return resum;
}

/** La frase de «què es podria haver fet diferent», per regles. Sempre una i en català. */
export function fraseMillorar(r, vista = {}) {
  const f = r.final;
  const morts = (vista.resultats || []).flatMap((x) => x.jugadors || []).filter((j) => j.viu === false);
  const perZombi = morts.filter((j) => j.mort_per === 'zombi').length;
  const perFerit = morts.filter((j) => j.mort_per === 'ferit').length;
  const nitsSensePistola = r.nits.filter((n) => n.nit >= 2 && n.nit < 4 && n.zombisMorts === 0).length;
  if (!r.nits.length) return 'Encara no hi ha cap nit acabada.';
  if (f && f.guanya === false && /temps/i.test(f.motiu || '')) return 'Heu arribat tard al zombi zero: agafeu les pistoles abans i aneu-hi junts.';
  if (f && f.guanya === false && r.totals.morts >= 3) return 'Heu caigut massa de pressa: no aneu sols pels passadissos quan hi ha zombis.';
  if (perZombi >= 2) return 'Els zombis s’han endut gent: aneu en parella i no els doneu l’esquena.';
  if (perFerit >= 1) return 'Algú s’ha mort per les ferides: cureu primer les fitxes roges.';
  if (nitsSensePistola >= 1) return 'Cap zombi abatut abans de la nit final: pràctica de tir d’hora, la quarta nit no perdona.';
  if (r.totals.curats === 0) return 'No s’ha curat ningú: aneu cap als llits abans que arribin més ferits.';
  if (f && f.guanya) return 'Bona nit: repartiu-vos millor les sales i aneu més de pressa encara.';
  return 'Repartiu-vos les sales i guardeu la munició per al zombi zero.';
}

/** El resum com a text pla, per exportar. */
export function aText(r) {
  const l = ['CODI VERMELL — resum', ''];
  if (r.final) l.push(`${r.final.guanya ? 'HEU GUANYAT' : 'HEU PERDUT'}${r.final.motiu ? `: ${r.final.motiu}` : ''}`, '');
  for (const n of r.nits) {
    l.push(`Nit ${n.nit}${n.titol ? ` — ${n.titol}` : ''}: ${plural(n.curats, 'curat', 'curats')}, ${plural(n.morts, 'mort', 'morts')}${n.reapareixences ? `, ${plural(n.reapareixences, 'reaparició', 'reaparicions')}` : ''}, ${plural(n.zombisMorts, 'zombi abatut', 'zombis abatuts')}${n.objectes ? `, ${plural(n.objectes, 'objecte usat', 'objectes usats')}` : ''}`);
  }
  l.push('');
  for (const j of r.rols) l.push(`${NOM_ROL[j.rol]}${r.mvp === j.rol ? ' (MVP)' : ''}: ${j.curats} curats, ${j.zombisMorts} zombis, ${j.morts} morts`);
  l.push('', r.consell);
  return l.join('\n');
}

/* ---------------------------------------------------------------- navegador */

if (typeof window !== 'undefined' && typeof document !== 'undefined') arrenca();

function arrenca() {
  const URL_BASE = new URL('.', import.meta.url).href;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = `${URL_BASE}resum.css`;
  document.head.appendChild(l);

  const joc = () => window.__NIT || window.__MENU?.joc || null;
  const historial = { incidents: {}, reapareixences: {}, objectes: {} };
  let viuAbans = null;
  let jocVist = null;

  /** Recull el que la vista no guarda: títol de cada nit i reaparicions. */
  const alimenta = (v) => {
    if (!v) return;
    if (v.nit && v.incident?.titol) historial.incidents[v.nit] = v.incident.titol;
    const viu = v.jo ? v.jo.viu !== false : null;
    if (viu === true && viuAbans === false && v.nit) historial.reapareixences[v.nit] = (historial.reapareixences[v.nit] || 0) + 1;
    if (viu !== null) viuAbans = viu;
  };
  setInterval(() => {
    const j = joc();
    if (j !== jocVist) {
      jocVist = j;
      for (const k of Object.keys(historial)) historial[k] = {};
      viuAbans = null;
    }
    alimenta(j?.vista);
  }, 500);

  let capa = null;
  const obert = () => !!capa && !capa.hidden;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const pinta = () => {
    const v = joc()?.vista;
    const r = construeixResum(v, historial);
    capa.replaceChildren();
    const caixa = el('div', 'rs-caixa');
    caixa.append(el('h2', 'rs-titol', r.final ? (r.final.guanya ? 'Heu guanyat' : 'Heu perdut') : 'Resum'));
    if (r.final?.motiu) caixa.append(el('p', 'rs-motiu', r.final.motiu));
    const taula = el('div', 'rs-nits');
    for (let i = 1; i <= 4; i++) {
      const n = r.nits.find((x) => x.nit === i);
      const f = el('div', `rs-nit${n ? '' : ' buida'}`);
      f.append(el('b', '', `Nit ${i}`));
      if (n) {
        f.append(el('span', 'rs-titol-nit', n.titol));
        f.append(el('span', '', `${n.curats} curats · ${n.morts} morts · ${n.zombisMorts} zombis`));
      } else f.append(el('span', '', '—'));
      taula.append(f);
    }
    caixa.append(taula);
    if (r.rols.some((x) => x.punts || x.curats || x.zombisMorts || x.morts)) {
      const q = el('div', 'rs-rols');
      for (const j of r.rols) {
        const f = el('span', `rs-rol${r.mvp === j.rol ? ' mvp' : ''}`);
        f.textContent = `${NOM_ROL[j.rol]}${r.mvp === j.rol ? ' · MVP' : ''}`;
        q.append(f);
      }
      caixa.append(q);
    }
    caixa.append(el('p', 'rs-consell', r.consell));
    const peu = el('div', 'rs-peu');
    const bE = el('button', 'rs-boto', 'Exporta');
    bE.type = 'button';
    bE.dataset.rs = 'exporta';
    const bR = el('button', 'rs-boto fantasma', 'Reinicia');
    bR.type = 'button';
    bR.dataset.rs = 'reinicia';
    const bT = el('button', 'rs-boto fantasma', 'Tanca');
    bT.type = 'button';
    bT.dataset.rs = 'tanca';
    peu.append(bE, bR, bT);
    caixa.append(peu);
    capa.append(caixa);
    capa.dataset.text = aText(r);
    return r;
  };

  const exporta = () => {
    const text = capa.dataset.text || '';
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      a.download = 'codi-vermell-resum.txt';
      document.body.append(a);
      a.click();
      a.remove();
    } catch { /* sense descàrrega: queda el porta-retalls */ }
    try { navigator.clipboard?.writeText(text); } catch { /* ignorat */ }
    window.__resumExportat = text;
  };

  const obre = () => {
    if (!capa) {
      capa = el('div', 'rs');
      capa.setAttribute('role', 'dialog');
      capa.setAttribute('aria-label', 'Resum de la partida');
      capa.hidden = true;
      document.body.append(capa);
      capa.addEventListener('click', (e) => {
        const b = e.target.closest?.('button');
        if (!b) return;
        if (b.dataset.rs === 'tanca') tanca();
        else if (b.dataset.rs === 'exporta') exporta();
        else if (b.dataset.rs === 'reinicia') {
          tanca();
          const j = joc();
          if (typeof j?.tornaAJugar === 'function') j.tornaAJugar();
          else j?.post?.('/reinicia', {});
        }
      });
    }
    document.exitPointerLock?.();
    try { joc()?.motor?.tecles?.clear?.(); } catch { /* ignorat */ }
    alimenta(joc()?.vista);
    pinta();
    capa.hidden = false;
    capa.querySelector('button')?.focus({ preventScroll: true });
  };
  const tanca = () => { if (capa) capa.hidden = true; };

  addEventListener('keydown', (e) => {
    if (e.__cvRemap) return;
    if (obert()) {
      if (e.code === 'Escape' || e.code === (window.Ajustos?.tecla?.('resum') || 'KeyJ')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        tanca();
      } else if (!/^(Tab|Enter|Space)$/.test(e.code)) e.stopImmediatePropagation();
      return;
    }
    if (e.code !== (window.Ajustos?.tecla?.('resum') || 'KeyJ') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!joc() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') || window.Ajustos?.obert || joc()?.ocupat) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    obre();
  }, true);

  window.Resum = { obre, tanca, alimenta, construeix: (v) => construeixResum(v, historial), obert };
}
