/* ==========================================================================
   CODI VERMELL — POSTPROCES I QUALITAT ALTA (ULTRA)
   --------------------------------------------------------------------------
   Tot el que fa gran la qualitat grafica d'ULTRA, en un sol mòdul que el motor
   (`motor3d.js`) enganxa amb tres línies: `new Postproces(motor)`, `post.aplica(q)`
   al final d'`aplicaQualitat()` i `post.render(dt)` en lloc de `render.render()`.

     · Pipeline de postprocés amb EffectComposer (addons de Three r160 copiats a
       `vendor/post/`, sense CDN): GTAO (oclusio ambiental), bloom, tone mapping
       ACES/AgX, FXAA/SMAA, MSAA 4x sobre el buffer, boira volumetrica barata i
       profunditat de camp (un sol pas amb el buffer de profunditat), correccio
       de color, vinyeta i, a part, el gra del motor. Cada efecte te la seva clau
       `Qualitat.*`. Tot apagat = NO es carrega res (els addons s'importen en
       calent nomes quan cal) i es dibuixa directe com sempre: cost zero.
     · Ombres: tipus PCF / PCF suau / VSM, ombra de la llanterna del jugador,
       fins a 2 fluorescents amb ombra, distancia de l'ombra de lluna.
     · Ombres de contacte (taques suaus sota la gent i el mobiliari; 1 draw call).
     · Reflexos: intensitat global i terra de vinil «mullat» (menys rugositat).
     · Textures en calent: les dibuixades per `textures.js` es tornen a pintar a
       2x/4x; les dels models GLB es redueixen a 512/1k/2k (i es restauren).
     · GPU dedicada + fps sobrats en l'autodeteccio => es prova ULTRA i, si no hi
       arriba (<40 fps), es torna a ALTA sense que el jugador ho noti.

   Res no es dibuixa a pantalla fora d'Ajustos (cap comptador).
   ========================================================================== */

import * as THREE from './vendor/three.module.min.js';
import { Qualitat } from './qualitat.js';
import * as tex from './textures.js';

const TM = {
  cap: THREE.NoToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping,
};
const TIPUS_OMBRA = { pcf: THREE.PCFShadowMap, suau: THREE.PCFSoftShadowMap, vsm: THREE.VSMShadowMap };

/* ------------------------------------------------------------------ shaders */

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;

/** Profunditat de camp lleugera + boira volumetrica barata (llegeix el buffer de profunditat). */
const PROFUNDITAT = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    cameraNear: { value: 0.1 }, cameraFar: { value: 80 },
    focus: { value: 7 }, dof: { value: 0 }, boira: { value: 0 },
    colorBoira: { value: new THREE.Color(0x0a1820) }, colorLlum: { value: new THREE.Color(0x9fb9d8) },
    resolution: { value: new THREE.Vector2(1, 1) }, time: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: `
uniform sampler2D tDiffuse; uniform sampler2D tDepth;
uniform float cameraNear; uniform float cameraFar; uniform float focus; uniform float dof; uniform float boira;
uniform vec3 colorBoira; uniform vec3 colorLlum; uniform vec2 resolution; uniform float time;
varying vec2 vUv;
#include <packing>
float distA( vec2 uv ) { return -perspectiveDepthToViewZ( texture2D( tDepth, uv ).x, cameraNear, cameraFar ); }
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float soroll( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {
  vec3 col = texture2D( tDiffuse, vUv ).rgb;
  float d = distA( vUv );
  if ( dof > 0.001 ) {
    // lluny desenfocat, i molt a prop una mica; el pla de focus es a «focus» metres
    float coc = smoothstep( focus, focus * 3.0, d ) + ( 1.0 - smoothstep( 0.3, focus * 0.45, d ) ) * 0.5;
    coc = clamp( coc, 0.0, 1.0 ) * dof * 7.0 * ( resolution.y / 1080.0 );
    if ( coc > 0.6 ) {
      vec3 acc = col; float pes = 1.0;
      float ang = hash( vUv * resolution + time ) * 6.2831;
      for ( int i = 1; i <= 12; i++ ) {
        float r = sqrt( float( i ) / 12.0 ) * coc;
        float a = ang + float( i ) * 2.39996;
        vec2 uv = vUv + vec2( cos( a ), sin( a ) ) * r / resolution;
        // no es tira color d'un objecte mes proper cap a un de mes lluny (evita halos)
        float w = step( d - 0.6, distA( uv ) ) ;
        acc += texture2D( tDiffuse, uv ).rgb * w; pes += w;
      }
      col = acc / pes;
    }
  }
  if ( boira > 0.001 ) {
    float f = 1.0 - exp( -d * 0.035 * boira );
    vec2 q = vUv - 0.5; q.x *= resolution.x / resolution.y;
    float feix = exp( -dot( q, q ) * 4.5 );          // el con de la llanterna: al centre
    float n = soroll( vUv * vec2( 5.0, 3.0 ) + vec2( time * 0.04, time * 0.025 ) + d * 0.08 );
    float dens = f * ( 0.7 + 0.6 * n );
    col = mix( col, colorBoira, clamp( dens * 0.45, 0.0, 0.7 ) );
    col += colorLlum * feix * f * ( 0.55 + 0.9 * n ) * boira * 0.16;
  }
  gl_FragColor = vec4( col, 1.0 );
}`,
};

/** Ultim pas (espai de pantalla): color subtil, vinyeta suau i gra fi opcional. */
const FINAL = {
  uniforms: {
    tDiffuse: { value: null }, color: { value: 0 }, vinyeta: { value: 0 }, gra: { value: 0 },
    resolution: { value: new THREE.Vector2(1, 1) }, time: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: `
uniform sampler2D tDiffuse; uniform float color; uniform float vinyeta; uniform float gra; uniform vec2 resolution; uniform float time;
varying vec2 vUv;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
void main() {
  vec3 c = texture2D( tDiffuse, vUv ).rgb;
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  if ( color > 0.0 ) {
    // ombres cap al blau-verd gelat, llums cap a un blanc una mica calid; desatura un pel
    vec3 ombra = vec3( 0.90, 1.00, 1.10 ); vec3 llum = vec3( 1.06, 1.02, 0.96 );
    vec3 tint = mix( ombra, llum, smoothstep( 0.05, 0.75, l ) );
    c = mix( c, c * tint, color );
    c = mix( vec3( l ), c, 1.0 - 0.12 * color );
  }
  if ( vinyeta > 0.0 ) {
    vec2 q = ( vUv - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
    c *= 1.0 - vinyeta * 0.7 * smoothstep( 0.35, 1.05, length( q ) );
  }
  if ( gra > 0.0 ) {
    float n = hash( vUv * resolution + fract( time ) * 91.7 ) - 0.5;
    c += n * gra * 0.22 * ( 1.0 - l * 0.6 );
  }
  gl_FragColor = vec4( max( c, 0.0 ), 1.0 );
}`,
};

/* ----------------------------------------------------------------- utilitats */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Hi ha GPU dedicada (o Apple Silicon)? Programari i integrades de baixa gamma no compten. */
export function gpuDedicada(gl) {
  try {
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const nom = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft/i.test(nom)) return { nom, dedicada: false };
    return { nom, dedicada: /nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|\brx ?\d|apple m\d|apple gpu|intel\(r\) arc|\barc\b/i.test(nom) };
  } catch {
    return { nom: '?', dedicada: false };
  }
}

function llencaTextura() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, 'rgba(0,0,0,0.85)');
  r.addColorStop(0.45, 'rgba(0,0,0,0.45)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------------- classe */

export class Postproces {
  constructor(motor) {
    this.m = motor;
    this.r = motor.render;
    this.q = null;
    this.A = null; // addons carregats
    this.carregant = false;
    this.error = null;
    this.composer = null;
    this.clau = '';
    this.t0 = performance.now() / 1000;
    this.v2 = new THREE.Vector2();
    this.midaClau = '';
    this.escan = 0;
    this.blobs = null;
    this.estatics = null;
    this.basesMat = new WeakMap();
    this.textureCap = 99999;
    this.verif = null;
    const gl = this.r.getContext();
    const g = gpuDedicada(gl);
    this.gpu = g.nom;
    Qualitat.gpuDedicada = g.dedicada;
    this.nativeAA = !!gl.getContextAttributes?.()?.antialias;
    // per a les proves i l'informe
    this.info = { gpu: g.nom, dedicada: g.dedicada };
  }

  /* ------------------------------------------------------------ estructura */

  /** Quins efectes demana la qualitat (nomes els de postproces). */
  efectes(q) {
    const aa = q.antialias;
    const msaaPost = aa === 'msaa' && !this.nativeAA;
    const fx = {
      ao: !!q.ao,
      bloom: !!q.bloom && q.bloomForca > 0,
      tm: q.tonemapping !== 'cap',
      grade: q.colorGrading > 0 || q.vinyeta > 0,
      prof: q.dof > 0 || q.boiraVol > 0,
      aa: aa === 'fxaa' || aa === 'smaa' ? aa : 'cap',
      msaaPost,
    };
    fx.actiu = fx.ao || fx.bloom || fx.tm || fx.grade || fx.prof || fx.aa !== 'cap' || msaaPost;
    // MSAA nadiu + efectes: el buffer tambe porta MSAA (no amb profunditat llegible).
    fx.samples = (aa === 'msaa' && (fx.actiu) && !fx.prof) ? 4 : 0;
    return fx;
  }

  /** Aplica una qualitat (la crida el motor al final d'`aplicaQualitat`). */
  aplica(q) {
    this.q = q;
    const fx = this.efectes(q);
    if (!fx.actiu) this.desactiva();
    else if (!this.A) this.carrega();
    else {
      const clau = JSON.stringify([fx.ao, fx.bloom, fx.tm, fx.grade, fx.prof, fx.aa, fx.samples]);
      if (clau !== this.clau || !this.composer) this.construeix(fx, clau);
      this.uniformes();
    }
    this.aplicaOmbres();
    this.aplicaContacte();
    this.escaneja(true);
    this.aplicaTextures();
  }

  carrega() {
    if (this.carregant || this.error) return;
    this.carregant = true;
    const V = './vendor/post/';
    Promise.all([
      import(`${V}postprocessing/EffectComposer.js`), import(`${V}postprocessing/RenderPass.js`),
      import(`${V}postprocessing/ShaderPass.js`), import(`${V}postprocessing/GTAOPass.js`),
      import(`${V}postprocessing/UnrealBloomPass.js`), import(`${V}postprocessing/SMAAPass.js`),
      import(`${V}postprocessing/OutputPass.js`), import(`${V}shaders/FXAAShader.js`),
    ]).then(([ec, rp, sp, gt, ub, sm, op, fx]) => {
      this.A = {
        EffectComposer: ec.EffectComposer, RenderPass: rp.RenderPass, ShaderPass: sp.ShaderPass, GTAOPass: gt.GTAOPass,
        UnrealBloomPass: ub.UnrealBloomPass, SMAAPass: sm.SMAAPass, OutputPass: op.OutputPass, FXAAShader: fx.FXAAShader,
      };
      this.carregant = false;
      if (this.q) this.aplica(this.q);
    }).catch((e) => {
      this.carregant = false;
      this.error = e;
      console.warn('Postproces: no s ha pogut carregar, es dibuixa directe', e);
    });
  }

  desactiva() {
    if (this.composer) {
      this.composer.dispose?.();
      for (const p of this.composer.passes) p.dispose?.();
      this.composer = null;
      this.clau = '';
    }
    this.r.toneMapping = THREE.NoToneMapping;
    this.r.info.autoReset = true;
  }

  construeix(fx, clau) {
    const A = this.A;
    const q = this.q;
    // refer-ho sencer: nomes passa en canviar d'efectes, mai a cada fotograma
    if (this.composer) {
      this.composer.dispose?.();
      for (const p of this.composer.passes) p.dispose?.();
    }
    const pr = this.r.getPixelRatio();
    const s = this.r.getSize(this.v2);
    const w = Math.max(2, Math.round(s.x * pr));
    const h = Math.max(2, Math.round(s.y * pr));
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: fx.samples,
      depthTexture: fx.prof ? new THREE.DepthTexture(w, h) : undefined,
    });
    const c = new A.EffectComposer(this.r, rt);
    c.setPixelRatio(1);
    c.addPass(new A.RenderPass(this.m.escena, this.m.camera));
    this.passes = {};
    if (fx.prof) {
      const p = new A.ShaderPass(PROFUNDITAT);
      const orig = p.render.bind(p);
      p.render = (r, wb, rb, ...rest) => { p.uniforms.tDepth.value = rb.depthTexture; return orig(r, wb, rb, ...rest); };
      c.addPass(p);
      this.passes.prof = p;
    }
    if (fx.ao) {
      const p = new A.GTAOPass(this.m.escena, this.m.camera, w, h);
      p.output = A.GTAOPass.OUTPUT.Default;
      c.addPass(p);
      this.passes.ao = p;
    }
    if (fx.bloom) {
      const p = new A.UnrealBloomPass(new THREE.Vector2(w, h), q.bloomForca, 0.55, 0.8);
      c.addPass(p);
      this.passes.bloom = p;
    }
    c.addPass(new A.OutputPass());
    if (fx.aa === 'smaa') c.addPass(new A.SMAAPass(w, h));
    else if (fx.aa === 'fxaa') {
      const p = new A.ShaderPass(A.FXAAShader);
      c.addPass(p);
      this.passes.fxaa = p;
    }
    if (fx.grade) {
      const p = new A.ShaderPass(FINAL);
      c.addPass(p);
      this.passes.final = p;
    }
    c.setSize(w, h);
    this.composer = c;
    this.clau = clau;
    this.midaClau = '';
    this.r.info.autoReset = false;
    this.uniformes();
  }

  /** Valors que poden canviar sense refer el pipeline (forca, exposicio...). */
  uniformes() {
    const q = this.q;
    if (!q || !this.composer) return;
    this.r.toneMapping = TM[q.tonemapping] ?? THREE.NoToneMapping;
    this.r.toneMappingExposure = q.exposicio;
    const P = this.passes;
    if (P.bloom) P.bloom.strength = q.bloomForca;
    if (P.ao) {
      P.ao.blendIntensity = q.aoForca;
      const fort = q.aoForca >= 1 || q.escala >= 1.4;
      P.ao.updateGtaoMaterial({ radius: fort ? 0.55 : 0.45, distanceExponent: 1, thickness: 1.2, scale: 1.1, samples: fort ? 24 : 16, distanceFallOff: 1, screenSpaceRadius: false });
      P.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: fort ? 24 : 16 });
    }
    if (P.prof) {
      P.prof.uniforms.dof.value = q.dof;
      P.prof.uniforms.boira.value = q.boiraVol;
    }
    if (P.final) {
      P.final.uniforms.color.value = q.colorGrading;
      P.final.uniforms.vinyeta.value = q.vinyeta;
      P.final.uniforms.gra.value = 0; // el gra el porta el motor (superposicio), no es duplica
    }
  }

  /* --------------------------------------------------------------- bucle */

  /** Dibuixa un fotograma amb el pipeline. Torna false si cal dibuixar directe. */
  render(dt = 0.016) {
    this.mesura();
    const t = performance.now() / 1000;
    if (t - this.escan > 2.5) this.escaneja(false);
    this.actualitzaContacte();
    const c = this.composer;
    if (!c) return false;
    const pr = this.r.getPixelRatio();
    const s = this.r.getSize(this.v2);
    const w = Math.max(2, Math.round(s.x * pr));
    const h = Math.max(2, Math.round(s.y * pr));
    const clau = `${w}x${h}`;
    if (clau !== this.midaClau) {
      this.midaClau = clau;
      c.setSize(w, h);
      const P = this.passes;
      if (P.fxaa) P.fxaa.uniforms.resolution.value.set(1 / w, 1 / h);
      for (const k of ['prof', 'final']) if (P[k]) P[k].uniforms.resolution.value.set(w, h);
    }
    const P = this.passes;
    const tt = t - this.t0;
    if (P.prof) {
      P.prof.uniforms.cameraNear.value = this.m.camera.near;
      P.prof.uniforms.cameraFar.value = this.m.camera.far;
      P.prof.uniforms.time.value = tt;
    }
    if (P.final) P.final.uniforms.time.value = tt;
    this.r.info.reset();
    c.render(dt);
    return true;
  }

  /** Autodeteccio ultra: si s'ha triat sol i no arriba a 40 fps, torna a «alta». */
  mesura() {
    if (!Qualitat.pendentVerificar) { this.verif = null; return; }
    const ara = performance.now();
    if (!this.verif) this.verif = { ini: ara, n: 0, t0: 0 };
    const v = this.verif;
    if (ara - v.ini < 2500) return; // compilacio de shaders
    if (!v.t0) { v.t0 = ara; v.n = 0; return; }
    v.n++;
    if (ara - v.t0 >= 5000) {
      const fps = (v.n * 1000) / (ara - v.t0);
      this.info.fpsUltra = fps;
      this.verif = null;
      if (fps < 40) Qualitat.baixaDeUltra();
      else Qualitat.pendentVerificar = false;
    }
  }

  /* --------------------------------------------------------------- ombres */

  trobaLlanterna() {
    if (this.spot && this.spot.parent) return this.spot;
    this.spot = this.m.camera.children.find((o) => o.isSpotLight) || null;
    return this.spot;
  }

  aplicaOmbres() {
    const q = this.q;
    const m = this.m;
    if (!q) return;
    const on = q.ombres === 'reals';
    const sm = this.r.shadowMap;
    const tipus = TIPUS_OMBRA[q.ombraTipus] ?? THREE.PCFShadowMap;
    let recompila = false;
    if (on && sm.type !== tipus) { sm.type = tipus; recompila = true; }
    const radi = q.ombraTipus === 'vsm' ? 4 : q.ombraTipus === 'suau' ? 2 : 1;
    if (m.lluna?.castShadow) {
      const sh = m.lluna.shadow;
      const d = q.ombraDistancia;
      if (sh.camera.right !== d) {
        Object.assign(sh.camera, { left: -d, right: d, top: d, bottom: -d });
        sh.camera.updateProjectionMatrix();
      }
      sh.radius = radi;
      sh.blurSamples = 8;
    }
    const mida = Number(q.ombraMida) || 1024;
    const llanterna = this.trobaLlanterna();
    if (llanterna) {
      const v = on && !!q.ombraLlanterna;
      if (llanterna.castShadow !== v) { llanterna.castShadow = v; recompila = true; }
      if (v) {
        const sh = llanterna.shadow;
        if (sh.mapSize.x !== mida) { sh.mapSize.set(mida, mida); sh.map?.dispose(); sh.map = null; }
        sh.camera.near = 0.15;
        sh.camera.far = llanterna.distance || 34;
        sh.bias = -0.0004;
        sh.normalBias = 0.02;
        sh.radius = radi;
        sh.blurSamples = 8;
      }
    }
    // fluorescents (la piscina de llums reals): el/s mes proper/s amb ombra
    const mp = Math.max(512, mida >> 1);
    m.piscina?.forEach((pl, k) => {
      const v = on && k < q.ombraLlums;
      if (pl.castShadow !== v) { pl.castShadow = v; recompila = true; }
      if (v) {
        const sh = pl.shadow;
        if (sh.mapSize.x !== mp) { sh.mapSize.set(mp, mp); sh.map?.dispose(); sh.map = null; }
        sh.camera.near = 0.3;
        sh.camera.far = pl.distance || 26;
        sh.bias = -0.003;
        sh.normalBias = 0.03;
        sh.radius = radi;
      }
    });
    if (recompila) m.recompilaMaterials?.();
    if (on && (q.ombraLlanterna || q.ombraLlums > 0)) m.marcaOmbres?.();
  }

  /* ------------------------------------------------------ contacte (taques) */

  aplicaContacte() {
    const on = !!this.q?.contacte;
    if (on && !this.blobs) {
      const mat = new THREE.MeshBasicMaterial({ map: llencaTextura(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.blobs = new THREE.InstancedMesh(geo, mat, 192);
      this.blobs.frustumCulled = false;
      this.blobs.renderOrder = 3;
      this.blobs.name = 'ombres-contacte';
      this.blobs.count = 0;
      this.m.escena.add(this.blobs);
    }
    if (this.blobs) this.blobs.visible = on;
  }

  actualitzaContacte() {
    const b = this.blobs;
    if (!b || !b.visible) return;
    const m = this.m;
    const cam = m.camera.position;
    if (!this.estatics && m.cossos?.length) {
      // els cossos del mobiliari i dels pacients estirats, mesurats un cop pel motor
      this.estatics = m.cossos.filter((c) => Number.isFinite(c.x) && Number.isFinite(c.z)).map((c) => ({ x: c.x, z: c.z, a: Math.max(0.5, (c.ample || 0.6) * 1.35), f: Math.max(0.5, (c.fons || 0.6) * 1.35) }));
    }
    const mat = this._mat || (this._mat = new THREE.Matrix4());
    const pos = this._pos || (this._pos = new THREE.Vector3());
    const sc = this._sc || (this._sc = new THREE.Vector3());
    const rot = this._rot || (this._rot = new THREE.Quaternion());
    let n = 0;
    const MAX = 192;
    const aprop = 26 * 26;
    for (const e of this.estatics || []) {
      if (n >= MAX) break;
      if ((e.x - cam.x) ** 2 + (e.z - cam.z) ** 2 > aprop) continue;
      pos.set(e.x, 0.025, e.z);
      sc.set(e.a, 1, e.f);
      b.setMatrixAt(n++, mat.compose(pos, rot, sc));
    }
    const gent = m.gent?.gent || [];
    for (const p of gent) {
      if (n >= MAX) break;
      const g = p.grup;
      if (!g || !g.visible || p.postura === 'estirat') continue;
      const x = g.position.x, z = g.position.z;
      if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > aprop) continue;
      pos.set(x, 0.03, z);
      sc.set(0.95, 1, 0.95);
      b.setMatrixAt(n++, mat.compose(pos, rot, sc));
    }
    // zombis vius (Zombis.ents: id -> entitat amb `grup`)
    const zs = (typeof window !== 'undefined' && window.__NIT?.zombis?.ents) || null;
    if (zs) {
      for (const z of zs.values()) {
        if (n >= MAX) break;
        const g = z.grup;
        if (!g || z.mort || g.visible === false) continue;
        pos.set(g.position.x, 0.03, g.position.z);
        const k = z.boss ? 1.5 : 1.05;
        sc.set(k, 1, k);
        b.setMatrixAt(n++, mat.compose(pos, rot, sc));
      }
    }
    b.count = n;
    b.instanceMatrix.needsUpdate = true;
  }

  /* -------------------------------------------- reflexos, textures, vigilancia */

  /** Cada pocs segons: materials nous (model carregat), textures GLB i llanterna. */
  escaneja(forca) {
    this.escan = performance.now() / 1000;
    const q = this.q;
    if (!q) return;
    if (!forca && !this.spot) this.aplicaOmbres();
    const terra = tex.terraVinil?.();
    const refl = q.reflexos;
    const moll = q.terraMullat;
    const cap = Number(q.texturaMida) || 4096;
    const toca = refl !== 1 || moll > 0 || this.reflexAplicat;
    const vistes = new Set();
    this.m.escena.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
      if (!mats) return;
      for (const mt of mats) {
        if (vistes.has(mt)) continue;
        vistes.add(mt);
        if (toca && mt.isMeshStandardMaterial && mt.envMap) this.reflex(mt, terra, refl, moll);
        if (cap < 4096 || this.textureCap < 4096) this.capaTextures(mt, cap);
      }
    });
    if (toca) this.reflexAplicat = refl !== 1 || moll > 0;
    this.textureCap = cap;
    if (!forca && this.q.ombres === 'reals' && (q.ombraLlanterna || q.ombraLlums > 0)) this.m.marcaOmbres?.();
  }

  reflex(mt, terra, refl, moll) {
    let b = this.basesMat.get(mt);
    if (!b) {
      b = { env: mt.envMapIntensity, rug: mt.roughness };
      this.basesMat.set(mt, b);
    }
    const esTerra = terra && mt.map === terra;
    const env = b.env * refl * (esTerra ? 1 + moll * 2.2 : 1);
    const rug = esTerra ? b.rug * (1 - 0.65 * moll) : b.rug;
    if (Math.abs(mt.envMapIntensity - env) > 1e-4) mt.envMapIntensity = env;
    if (Math.abs(mt.roughness - rug) > 1e-4) mt.roughness = rug;
  }

  /** Redueix (o restaura) les textures de imatge dels models GLB a `cap` px. */
  capaTextures(mt, cap) {
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'lightMap']) {
      const t = mt[k];
      if (!t || t.isCanvasTexture || !t.image) continue;
      const orig = t.userData.__orig || t.image;
      const w = orig.width || orig.videoWidth;
      const h = orig.height || orig.videoHeight;
      if (!w || !h) continue;
      const max = Math.max(w, h);
      if (max > cap) {
        const f = cap / max;
        if (t.userData.__cap === cap) continue;
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * f));
        c.height = Math.max(1, Math.round(h * f));
        try {
          c.getContext('2d').drawImage(orig, 0, 0, c.width, c.height);
        } catch { continue; }
        t.userData.__orig = orig;
        t.userData.__cap = cap;
        t.image = c;
        t.dispose();
        t.needsUpdate = true;
      } else if (t.userData.__orig && t.userData.__cap !== undefined) {
        t.image = t.userData.__orig;
        t.userData.__cap = undefined;
        t.dispose();
        t.needsUpdate = true;
      }
    }
  }

  aplicaTextures() {
    const q = this.q;
    if (!q) return;
    const k = Math.max(1, (Number(q.texturaMida) || 1024) / 1024);
    if (tex.escalaActual?.() === k) return;
    // carrega diferida: no es repinten les textures en el mateix fotograma que el canvi
    clearTimeout(this._tt);
    this._tt = setTimeout(() => { try { tex.resolucio?.(k); } catch { /* sense canvas */ } }, 120);
  }
}

if (typeof window !== 'undefined') window.Postproces = Postproces;
