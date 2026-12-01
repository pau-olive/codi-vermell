/* ==========================================================================
   CODI VERMELL — l'hospital modelat
   --------------------------------------------------------------------------
   Canvia l'arquitectura de caixes que genera `motor3d.js` per un model fet
   amb Blender (`model/hospital.glb`): parets amb sòcol i passamà de debò,
   fals sostre amb lluminàries encastades, llindars, marcs de finestra, el
   mobiliari de cada sala (armaris, piques, prestatgeries, cadires,
   pantalles, cortines, rellotges) i la senyalística en català. La llum hi
   va CUITA a un mapa de llum de 4096 px fet amb Cycles a la gràfica, i els
   reflexos (el vinil del terra, l'inox) surten d'un mapa d'entorn que es
   captura a cada sala quan el model arriba.

   TRES REGLES QUE MANEN SOBRE TOT EL FITXER
   -----------------------------------------

   1. NO ES TOCA `motor3d.js`. Aquest fitxer el comparteixen el joc nou i el
      vell i hi treballa més gent. Tot el que es fa aquí es fa des de fora,
      embolcallant mètodes del prototipus de `Motor3D`. Qui ho engega és una
      línia a `nit.html` i prou: treu-la i el joc torna a ser exactament el
      que era.

   2. SI EL MODEL NO HI ÉS, NO PASSA RES. El fitxer `.glb` pesa i pot no
      arribar (xarxa lenta, desplegament a mitges, algú que l'esborra). En
      aquest cas el joc es queda amb la geometria de sempre, que continua
      sent correcta. Per això el motor construeix SEMPRE les seves caixes:
      el que fem és agafar-les en un grup a part i, quan el model arriba,
      treure'l de l'escena. Si no arriba mai, s'hi queda.

   3. LES COL·LISIONS NO ES TOQUEN. El jugador continua xocant contra
      `motor.parets`, que surt de `mon.js`. El model està modelat sobre
      aquestes mateixes caixes (vegeu `eines-3d/planta.mjs`), de manera que
      el que es veu i el que atura són la mateixa paret. Aquest fitxer no
      afegeix ni treu ni una sola caixa de PARET. El que sí que hi afegeix és
      el mobiliari del model que arriba a l'alçada del cos (armaris,
      prestatgeries, cadires): les seves capses venen dins del `.glb`
      (`gltf.scene.userData.cossos`, vegeu `eines-3d/hospital.py`) i
      s'afegeixen a `motor.cossos`, que és el que ja fa servir el motor per
      al mobiliari d'`omple()` i de `mobiliari.js`.

   QUÈ SUBSTITUEIX I QUÈ NO
   ------------------------
   Substitueix: parets, terres, fals sostre, carcasses de fluorescent i
   reixetes de retorn d'aire (`aixecaParets`, `aixecaSuperficies`,
   `posaFluorescents`, `posaReixetes`).

   I també les capses grises que el motor repartia a l'atzar per les sales
   (`omple()`): el model porta el seu mobiliari, arrambat a les parets.

   NO substitueix, i a posta: les portes (s'obren i es tanquen, són del
   motor), els cartells i les fletxes de terra (`senyalitza`), els vidres de
   les finestres (la textura de nit amb la ciutat al fons val la pena), el
   mobiliari a mà de `mobiliari.js` (sèrums, monitors, carros al costat de
   qui els fa servir), la gent i els objectes. El model els deixa lloc a tots.
   ========================================================================== */

'use strict';

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import './carrega.js';
import { Motor3D } from './motor3d.js';
import { ALCADA, SALES, PASSADISSOS } from './mon.js';
import * as tex from './textures.js';

const RUTA = 'model/hospital.glb';

/**
 * COM ES REPARTEIX LA LLUM ENTRE EL MODEL I EL MOTOR
 * ---------------------------------------------------
 * L'arquitectura (parets, terra, sostre) duu la llum CUITA als vèrtexs i no
 * rep els punts de llum del motor: el seu material és `MeshBasicMaterial`.
 * Tot el que es mou —la gent, els llits, el mobiliari, les portes, els
 * objectes— continua sent del motor i continua rebent-los.
 *
 * Es va provar primer amb `MeshLambertMaterial`, que sí que els rep, i no
 * funcionava per dues raons alhora:
 *
 *   · Es multiplicava dues vegades. La llum cuita és un MULTIPLICADOR de la
 *     textura; si a sobre el resultat es torna a multiplicar per la llum de
 *     temps real, un passadís normal es queda al vint per cent del que era.
 *     La planta sencera es veia negra. (Primera prova: 1,26 imatges per
 *     segon i no s'hi veia res.)
 *
 *   · Costava caríssim. `MeshLambertMaterial` resol la llum per VÈRTEX i el
 *     joc té una trentena de punts de llum encesos: 38.000 vèrtexs per
 *     trenta llums, a cada imatge, en un servidor que dibuixa per
 *     programari. És la factura més gran de tota l'escena, i es paga per una
 *     llum que ja està cuita al fitxer.
 *
 * Els punts de llum del motor es deixen gairebé sencers, doncs: ja no
 * il·luminen cap paret, però el batec de color en entrar en una sala i el
 * parpelleig dels tubs del passadís continuen fent-se damunt del mobiliari i
 * de la gent, que és on es veuen.
 */
const REBAIXA_LLUM = 0.82;
const REBAIXA_AMBIENT = 0.9;

/** Per rentar un color de sala cap al blanc sense crear-ne un a cada malla. */
const BLANC = new THREE.Color(0xffffff);

/** Estat visible des de fora, per a les proves. */
export const estat = {
  carregat: false,
  error: null,
  ms: 0,
  malles: 0,
  triangles: 0,
  mapaDeLlum: false,
  portes: 0,      // fulles de porta modelades (vegeu `vesteixPortes()`)
  entorns: 0,
  cossos: [],
};

/* ------------------------------------------------------------- materials */

/**
 * LA LLUM DE L'ARQUITECTURA ÉS LA CUITA, I PROU.
 *
 * Els materials del model són `MeshStandardMaterial` (el que dona reflexos
 * de debò: el vinil brilla a contrallum, l'inox reflecteix els tubs), però
 * amb una retallada: NO sumen els punts de llum del motor. La seva llum
 * difusa és el mapa de llum (`lightMap`) i l'especular, el mapa d'entorn.
 *
 * Per què es treuen els punts de llum: el mapa ja porta la llum dels
 * fluorescents, i sumar-hi la del motor la multiplicaria dues vegades (la
 * primera prova amb llum de temps real deixava els passadissos al 20 %).
 * I perquè són cars: una trentena de punts per píxel, a tota la pantalla.
 * Es fa substituint el tros del programa que els recorre per un que només
 * declara les variables; la resta del càlcul físic queda intacte.
 */
const NOMES_INDIRECTA = `
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
IncidentLight directLight;
vec3 iblIrradiance = vec3( 0.0 );
vec3 irradiance = vec3( 0.0 );
vec3 radiance = vec3( 0.0 );
vec3 clearcoatRadiance = vec3( 0.0 );
`;

function nomesCuita(material) {
  material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_fragment_begin>', NOMES_INDIRECTA)
      // El mapa d'entorn només fa reflex: la llum difusa ja és al mapa.
      // El mapa de llum, amb CONTRAST: elevat a una potència, el que és fosc
      // s'enfosqueix més que no pas el que és clar. És el que fa la NIT:
      // bassals de llum sota cada tub i cantonades que es perden, en comptes
      // d'una sala il·luminada per igual com si fos de dia.
      .replace(
        '#include <lights_fragment_maps>',
        THREE.ShaderChunk.lights_fragment_maps.replace(
          'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;',
          `vec3 lightMapIrradiance = pow( lightMapTexel.rgb, vec3( ${CONTRAST.toFixed(3)} ) ) * lightMapIntensity;`,
        ) + '\n\tiblIrradiance = vec3( 0.0 );',
      );
  };
  material.customProgramCacheKey = () => 'hospital-cuit';
  return material;
}

/**
 * Quanta llum fa el mapa. El `.glb` el porta dividit per `MARGE_LLUM` (2,0,
 * vegeu `eines-3d/hospital.py`) perquè els bassals de llum puguin passar
 * d'1, i Three el divideix per π en la part difusa. `EXPOSICIO` és el que
 * es toca si tot plegat es veu massa clar o massa fosc.
 */
const MARGE_LLUM = 2.0;
const EXPOSICIO = 1.0;
/** Potència del mapa de llum (vegeu `nomesCuita()`): 1 és la llum tal qual. */
const CONTRAST = 1.5;
const INTENSITAT_LLUM = Math.PI * MARGE_LLUM * EXPOSICIO;

/** Com és cada superfície: rugositat, metall i quant de reflex. */
const ACABATS = {
  terra: { roughness: 0.3, metalness: 0, env: 0.55 },
  guia: { roughness: 0.35, metalness: 0, env: 0.4 },
  paret: { roughness: 0.85, metalness: 0, env: 0.12 },
  passama: { roughness: 0.4, metalness: 0, env: 0.35 },
  sostre: { roughness: 0.95, metalness: 0, env: 0.05 },
  inox: { roughness: 0.32, metalness: 0.85, env: 1.0 },
  marc: { roughness: 0.4, metalness: 0.6, env: 0.8 },
  carcassa: { roughness: 0.5, metalness: 0.4, env: 0.5 },
  vidre: { roughness: 0.05, metalness: 0, env: 1.2 },
  laminat: { roughness: 0.45, metalness: 0, env: 0.35 },
  fusta: { roughness: 0.55, metalness: 0, env: 0.3 },
  taulell: { roughness: 0.35, metalness: 0, env: 0.45 },
  plastic: { roughness: 0.5, metalness: 0, env: 0.3 },
  vermell: { roughness: 0.4, metalness: 0, env: 0.4 },
  pissarra: { roughness: 0.2, metalness: 0, env: 0.5 },
  blanc: { roughness: 0.4, metalness: 0, env: 0.35 },
};
const ACABAT_PER_OMISSIO = { roughness: 0.7, metalness: 0, env: 0.2 };

/** Els que fan llum: es dibuixen encesos, sense llum cuita ni reflex. */
const ENCESOS = {
  llum: 0xeaf6ff,
  llumnit: 0x46525b,          // el tub apagat de cada dos dels passadissos
  llumfreda: 0xbfe2f2,
  pantalla: 0x58c8d2,
  pantallavending: 0xffefd2,
  sortida: 0x22d46c,
};

/** Totes les superfícies que reflecteixen, per posar-los l'entorn després. */
const reflectors = [];

/**
 * EL PUNT QUE ES PERD PEL CAMÍ.
 *
 * Els materials del `.glb` es diuen `terra.uci`, `paret.magatzem`,
 * `guia.urgencies`... però el `GLTFLoader` de Three passa els noms de node
 * per `PropertyBinding.sanitizeNodeName()`, que TREU els punts: dins del joc
 * aquell node es diu `terrauci`. Confiar en una de les dues escriptures vol
 * dir que el dia que es canviï de versió de Three o d'exportador, tot el
 * model es queda sense les textures del joc i ningú no se n'adona. Per això
 * la clau es normalitza: fora punts i tot a minúscula.
 */
const clau = (nom) => String(nom || '').replace(/\./g, '').toLowerCase();

/** La zona (sala o passadís) d'un nom de material com `terra.uci`. */
function zonaDe(nom, prefix) {
  const id = nom.slice(prefix.length);
  return SALES.find((s) => s.id === id) || PASSADISSOS.find((p) => p.id === id) || null;
}

/**
 * Els colors del mobiliari surten del `.glb`, que els porta rebaixats al
 * 52 % (és l'albedo amb què Blender calcula els rebots de la llum, vegeu
 * `ALBEDO` a `hospital.py`). Aquí es tornen al color de debò.
 */
const ALBEDO_COCCIO = 0.52;
function colorDe(original) {
  const c = original?.color ? original.color.clone() : new THREE.Color(0.6, 0.6, 0.6);
  c.multiplyScalar(1 / ALBEDO_COCCIO);
  return new THREE.Color().setRGB(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b), THREE.SRGBColorSpace);
}

function fesMaterial(nomCru, original, llum) {
  const nom = clau(nomCru);

  if (Object.hasOwn(ENCESOS, nom)) return new THREE.MeshBasicMaterial({ color: ENCESOS[nom] });

  /* --------------------------------------------------- la capa d'orientació
   * Les balises i els rètols NO porten llum cuita a posta: són
   * senyalització, i una senyal que s'apaga quan el passadís és fosc no
   * serveix de res.
   */
  if (nom.startsWith('balisa')) {
    const sala = SALES.find((s) => s.id === nom.slice(6));
    const color = new THREE.Color(sala ? sala.color : 0xdcf0ff);
    return new THREE.MeshBasicMaterial({ color: color.lerp(BLANC, 0.3) });
  }
  if (nom.startsWith('retol')) return new THREE.MeshBasicMaterial({ color: 0xdfeef4, side: THREE.DoubleSide });

  // Tota la resta: la llum cuita, més el reflex. Sense mapa de llum (un
  // `.glb` vell), el material es queda il·luminat del tot, com abans.
  const tipus = Object.keys(ACABATS).find((k) => nom.startsWith(k));
  const acabat = ACABATS[tipus] || ACABAT_PER_OMISSIO;
  const o = {
    lightMap: llum,
    lightMapIntensity: llum ? INTENSITAT_LLUM : 1,
    roughness: acabat.roughness,
    metalness: acabat.metalness,
    envMapIntensity: acabat.env,
  };

  if (nom.startsWith('paret')) {
    const sala = SALES.find((s) => s.id === nom.slice(5));
    // Les parets del mur exterior no són de cap sala: el gris neutre del
    // motor és el que els toca.
    o.map = tex.paretPintada(sala ? sala.color : 0x7f8c93, ALCADA);
  } else if (nom.startsWith('terra')) {
    const zona = zonaDe(nom, 'terra');
    o.map = tex.terraVinil();
    o.color = new THREE.Color(zona ? zona.terra : 0xb6c1c5);
  } else if (nom === 'sostre') {
    o.map = tex.sostrePlaques();
    o.color = new THREE.Color(0xbcc6ca);
  } else if (nom === 'reixeta') {
    o.map = tex.reixetaSostre();
  } else if (nom.startsWith('passama')) {
    o.color = new THREE.Color(0xb4bcc0); // la barana, en gris neutre
  } else if (nom.startsWith('guia')) {
    const sala = SALES.find((s) => s.id === nom.slice(4));
    o.color = new THREE.Color(0xc6ced1); // les guies de color, en gris neutre
  } else {
    o.color = colorDe(original);
  }
  // Un `.glb` vell, amb la llum cuita als vèrtexs i sense mapa: el material
  // de sempre, que no rep cap llum i multiplica pel color de vèrtex.
  if (!llum) return new THREE.MeshBasicMaterial({ vertexColors: true, map: o.map || null, color: o.color || 0xffffff });
  // El mobiliari és fet de capses obertes i cortines d'una sola cara.
  if (!/^(paret|terra|sostre)/.test(nom)) o.side = THREE.DoubleSide;
  const m = nomesCuita(new THREE.MeshStandardMaterial(o));
  const zona = /^(terra|paret|passama|guia)(.*)$/.exec(nom);
  m.userData.zona = zona ? zona[2] : null;
  reflectors.push(m);
  return m;
}

/**
 * ELS REFLEXOS. Un mapa d'entorn per zona, capturat amb el model ja posat:
 * el vinil de l'UCI reflecteix els tubs de l'UCI, no els del passadís. Es fa
 * UNA vegada, en arribar el model, a 128 px per cara (el reflex d'un vinil
 * mat no en vol més). El mobiliari, que és el mateix material a totes les
 * sales, fa servir el del passadís central.
 */
function capturaEntorns(motor) {
  try {
    const render = motor.render;
    const pmrem = new THREE.PMREMGenerator(render);
    const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(0.1, 70, rt);
    const entorns = new Map();
    for (const z of [...SALES, ...PASSADISSOS]) {
      cam.position.set((z.x[0] + z.x[1]) / 2, 1.7, (z.z[0] + z.z[1]) / 2);
      cam.update(render, motor.escena);
      entorns.set(z.id, pmrem.fromCubemap(rt.texture).texture);
    }
    const comu = entorns.get('h2');
    for (const m of reflectors) {
      m.envMap = (m.userData.zona && entorns.get(m.userData.zona)) || comu;
      m.needsUpdate = true;
    }
    for (const m of reflectorsPorta) {
      m.envMap = comu;
      m.envMapIntensity = 0.8;
      m.needsUpdate = true;
    }
    rt.dispose();
    pmrem.dispose();
    estat.entorns = entorns.size;
    // Amb els reflexos ja posats, el mobiliari quiet es fusiona per material.
    motor.fusionaMobiliari?.();
  } catch (e) {
    console.warn('[hospital3d] sense reflexos:', e);
  }
}

/* ------------------------------------------------------------- la càrrega */

/**
 * Es comença a baixar el model tan aviat com es carrega aquest fitxer, no
 * quan arrenca la partida: entremig hi ha el menú, triar càrrec i esperar la
 * resta, que són segons de sobres perquè arribi sense que ningú esperi.
 */
const promesa = new Promise((resol) => {
  const t0 = performance.now();
  new GLTFLoader().load(
    RUTA,
    (gltf) => {
      const arrel = gltf.scene;
      arrel.name = 'hospital-modelat';
      let malles = 0;
      let triangles = 0;
      // El mapa de llum viatja a l'emissió dels materials (vegeu
      // `hospital.py`): s'agafa d'allà, una sola vegada per a tots.
      let llum = null;
      arrel.traverse((o) => {
        if (!llum && o.isMesh && o.material?.emissiveMap) llum = o.material.emissiveMap;
      });
      if (llum) llum.colorSpace = THREE.SRGBColorSpace;
      estat.mapaDeLlum = !!llum;
      // Les capses del mobiliari que atura (vegeu la regla 3).
      try {
        estat.cossos = JSON.parse(gltf.scene.userData?.cossos || '[]');
      } catch {
        estat.cossos = [];
      }
      arrel.traverse((o) => {
        if (!o.isMesh) return;
        malles++;
        const geo = o.geometry;
        triangles += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        o.material = fesMaterial(o.material?.name || o.name || '', o.material, llum);
        // L'arquitectura no es mou mai: avisar-ne Three li estalvia
        // recalcular la matriu de cada malla a cada imatge.
        o.matrixAutoUpdate = false;
        o.updateMatrix();
        // El retall per volum es deixa ENCÈS. Com que cada malla és un
        // material i cada material acaba sent d'una zona (terra.uci,
        // paret.entrada...), la seva capsa és la de la seva sala: des d'UCI,
        // mitja planta queda fora de la vista i no es dibuixa. En un
        // renderitzador per programari això és el que més es nota.
      });
      estat.carregat = true;
      estat.ms = Math.round(performance.now() - t0);
      estat.malles = malles;
      estat.triangles = triangles;
      console.info(`[hospital3d] model carregat · ${malles} malles · ${triangles} triangles · ${estat.ms} ms`);
      resol(arrel);
    },
    undefined,
    (e) => {
      // No és cap avaria: vol dir que es juga amb la geometria de sempre.
      estat.error = String(e?.message || e);
      console.warn('[hospital3d] sense model, es juga amb la geometria generada:', estat.error);
      resol(null);
    },
  );
});

/* ------------------------------------------------------------- les portes */

/**
 * LES PORTES, MODELADES A PART (`model/porta.glb`, de `eines-3d/porta.py`).
 *
 * Són l'única arquitectura que es mou, i per això no poden portar la llum
 * cuita de `hospital.glb`: una porta oberta s'enduria l'ombra de quan era
 * tancada. Van amb `MeshStandardMaterial` normal, il·luminades pels punts
 * de llum del motor com la gent, i amb el reflex del mapa d'entorn al metall.
 *
 * El motor continua sent l'amo de les portes: munta el pivot a la
 * frontissa, el gira, decideix on xoca la fulla i encén el vidre quan
 * l'apuntes (`pivot.userData.vidre`). Aquí només es canvia QUÈ penja del
 * pivot: la caixa texturada s'amaga (no s'esborra: si el model no arriba,
 * és la que es veu) i hi va una còpia del model. El vidre del model fa servir
 * el MATEIX material que el motor encén, de manera que apuntar una porta la
 * continua il·luminant.
 */
const RUTA_PORTA = 'model/porta.glb';

const promesaPorta = new Promise((resol) => {
  new GLTFLoader().load(
    RUTA_PORTA,
    (gltf) => resol(gltf.scene),
    undefined,
    (e) => {
      console.warn('[hospital3d] sense porta modelada, es queden les caixes:', String(e?.message || e));
      resol(null);
    },
  );
});

/** Els materials compartits de les portes (el color de sala va a part). */
let matsPorta = null;
function materialsPorta() {
  if (matsPorta) return matsPorta;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  matsPorta = {
    // Laminat d'alta pressió, clar i una mica satinat: el to és el de la
    // textura de sempre (`fullaPorta`), perquè la porta no canviï de color.
    fulla: std({ color: 0xbcb096, roughness: 0.55, metalness: 0, emissive: 0xbcb096, emissiveIntensity: 0.05 }),
    cantell: std({ color: 0x7d7262, roughness: 0.6, metalness: 0 }),
    xapa: std({ color: 0xc9cfd2, roughness: 0.38, metalness: 0.85 }),
    maneta: std({ color: 0xe1e6e8, roughness: 0.18, metalness: 1 }),
    goma: std({ color: 0x1d2224, roughness: 0.85, metalness: 0 }),
    marc: std({ color: 0x9aa6a8, roughness: 0.35, metalness: 0.7 }),
    lletra: new THREE.MeshBasicMaterial({ color: 0x20282b }),
  };
  return matsPorta;
}

/** El paracops, del color de la sala: un material per color, compartit. */
const franges = new Map();
function franjaDe(color) {
  if (!franges.has(color)) {
    franges.set(color, new THREE.MeshStandardMaterial({
      color, roughness: 0.45, metalness: 0, emissive: color, emissiveIntensity: 0.12,
    }));
  }
  return franges.get(color);
}

function vesteixPortes(motor, model) {
  if (!model || !motor.meshPortes) return;
  const m = materialsPorta();
  let n = 0;
  for (const p of motor.portes || []) {
    const pivot = motor.meshPortes.get(p.id);
    if (!pivot || pivot.userData.modelada) continue;
    const vidre = pivot.userData.vidre;
    const fulla = model.clone(true);
    fulla.name = 'porta-modelada';
    fulla.traverse((o) => {
      if (!o.isMesh) return;
      const nom = clau(o.material?.name || o.name).replace(/[0-9]+$/, '');
      if (nom === 'vidre') o.material = vidre || m.marc;
      else if (nom === 'franja') o.material = franjaDe(0xc6ced1);
      else o.material = m[nom] || m.fulla;
    });
    // El model va al llarg de X; les portes «verticals» del motor corren al
    // llarg de Z. Un quart de volta (−π/2 en Y) porta +X a +Z.
    if (p.vertical) fulla.rotation.y = -Math.PI / 2;
    // S'amaga TOT el que el motor hi havia penjat: la caixa texturada i, si
    // n'hi ha, la fulla senzilla de `mobiliari3d.js`. Aquesta és la que té
    // el paracops del color de la sala, la maneta i els rètols.
    for (const fill of pivot.children) fill.visible = false;
    pivot.add(fulla);
    pivot.userData.modelada = true;
    n++;
  }
  // El metall reflecteix el passadís central (el mateix entorn que el
  // mobiliari): sense mapa d'entorn, l'inox és gris pla.
  for (const k of ['xapa', 'maneta', 'marc']) reflectorsPorta.add(m[k]);
  estat.portes = n;
}

/** Els metalls de les portes, que reben l'entorn quan es captura. */
const reflectorsPorta = new Set();

/* --------------------------------------------------------------- el ganxo */

/**
 * Embolcalla els mètodes del motor. Es fa una sola vegada encara que el
 * fitxer s'importi dues, perquè hi ha dues pantalles que fan servir el motor
 * i embolcallar-lo dos cops faria el doble de feina.
 */
let enganxat = false;

export function enganxa() {
  if (enganxat) return;
  enganxat = true;

  // `omple()` és el que escampava capses grises per les sales: el model
  // porta el seu mobiliari, i les capses només es queden si no arriba. Com
  // que van a parar al grup provisional i no a l'escena, el motor tampoc no
  // en mesura cap cos de col·lisió (`mesuraCossos()` només mira l'escena).
  const BUIDES = ['aixecaParets', 'aixecaSuperficies', 'posaFluorescents', 'posaReixetes', 'omple'];
  const original = {};
  for (const nom of BUIDES) original[nom] = Motor3D.prototype[nom];
  const construeixOriginal = Motor3D.prototype.construeix;

  Motor3D.prototype.construeix = function construeixAmbModel() {
    // Les caixes del motor es construeixen SEMPRE (vegeu la regla 2), però
    // se'n recullen totes en un grup en comptes de deixar-les soltes per
    // l'escena. Es fa interceptant `escena.add` només mentre corren aquests
    // quatre mètodes: així no cal saber quantes malles fa cadascun ni
    // anar-les buscant després per l'escena.
    const provisional = new THREE.Group();
    provisional.name = 'arquitectura-generada';
    const afegeixReal = this.escena.add.bind(this.escena);

    for (const nom of BUIDES) {
      this[nom] = function (...args) {
        this.escena.add = (...fills) => {
          provisional.add(...fills);
          return this.escena;
        };
        try {
          return original[nom].apply(this, args);
        } finally {
          delete this.escena.add;
        }
      };
    }

    construeixOriginal.call(this);

    for (const nom of BUIDES) delete this[nom];
    afegeixReal(provisional);
    this.arquitecturaGenerada = provisional;

    // Quan el model arriba, la geometria provisional surt de l'escena. Si no
    // arriba, s'hi queda i el joc és el de sempre.
    // Les portes van per lliure: no depenen de l'hospital modelat.
    promesaPorta.then((porta) => vesteixPortes(this, porta));

    promesa.then((model) => {
      if (!model) {
        // Sense model, el mobiliari d'`omple()` es queda; però s'havia
        // construït dins del grup provisional, fora de l'escena, i el motor
        // no l'havia pogut mesurar: es travessaria. Es torna a l'escena i
        // se n'afegeixen els cossos que faltin.
        for (const f of [...provisional.children]) afegeixReal(f);
        if (typeof this.mesuraCossos === 'function' && Array.isArray(this.cossos)) {
          const ja = new Set(this.cossos.map((c) => `${c.x}|${c.z}`));
          for (const c of this.mesuraCossos()) if (!ja.has(`${c.x}|${c.z}`)) this.cossos.push(c);
        }
        return;
      }
      this.escena.remove(provisional);
      this.escena.add(model.clone(true));
      this.rebaixaLlums();
      // El mobiliari del model atura (regla 3). `cossos` el posa el motor en
      // construir-se; si una versió del motor no en tingués, no es toca res.
      if (Array.isArray(this.cossos)) this.cossos.push(...estat.cossos);
      // Els reflexos, un cop l'escena ja hi és sencera i pintada una vegada.
      requestAnimationFrame(() => requestAnimationFrame(() => capturaEntorns(this)));
    });
  };

  /**
   * Abaixa els llums de temps real perquè no se sumin a la llum cuita.
   * Vegeu el comentari de `REBAIXA_LLUM`.
   */
  Motor3D.prototype.rebaixaLlums = function rebaixaLlums() {
    for (const l of this.llums || []) {
      l.base *= REBAIXA_LLUM;
      l.llum.intensity *= REBAIXA_LLUM;
    }
    this.escena.traverse((o) => {
      if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) {
        o.intensity *= REBAIXA_AMBIENT;
      }
    });
  };
}

// Ganxo de proves, com la resta del joc: des de fora es pot mirar si el
// model hi és sense haver d'endevinar-ho per la imatge.
if (typeof window !== 'undefined') window.__HOSPITAL3D = estat;

enganxa();
