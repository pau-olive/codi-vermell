/* =============================================================================
   CODI VERMELL — la mà que sosté la pistola (primera persona)
   -----------------------------------------------------------------------------
   Mà i avantbraç amb volum (malles el·lipsoïdals i càpsules) enganxats a la
   càmera, a baix a la dreta. Els colors porten la il·luminació «cuita» als
   vèrtexs (llum a dalt-esquerra-darrere + fosc a les cavitats): materials
   bàsics, sense ombres ni llums, ~20 malles i cap geometria nova per fotograma.
   Segueix la pistola de `zombis.js` (`zombis.mà`, amb el model pistola.glb):
   en copia posició, retrocés i visibilitat, i hi afegeix el balanceig en
   caminar i una petita coça de l'avantbraç en disparar.
   S'amaga sense pistola, mort, minijoc/xat obert o fora de la nit.
   ============================================================================= */
import * as THREE from './vendor/three.module.min.js';

const PELL = 0xb07858; // pell: to càlid mitjà
const PELL_FOSCA = 0x6e4030; // fons dels plecs entre dits
const BATA = 0x2a8591; // màniga de bata quirúrgica verd-blau
const BATA_FOSCA = 0x123f4a;
const PUNY = 0xa9dbe2; // borde clar de la màniga
const LLUM = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();

/** Enganxa als vèrtexs el color il·luminat (llum fixa a l'espai de la pistola). */
function enlluna(geo, base, fosc = 0x000000) {
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const cl = new THREE.Color(base);
  const cf = new THREE.Color(fosc);
  const col = new Float32Array(n.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    const d = THREE.MathUtils.clamp(v.dot(LLUM) * 0.5 + 0.5, 0, 1); // 0 ombra .. 1 llum
    const ao = THREE.MathUtils.clamp(0.55 + 0.45 * (v.y * 0.5 + 0.5), 0, 1); // cares de sota, més fosques
    const k = Math.pow(d, 1.25) * ao;
    c.copy(cl).multiplyScalar(0.2 + 0.62 * k);
    if (fosc) c.lerp(cf, (1 - k) * 0.35);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

const MAT = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
const AMUNT = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();

export class MaPistola {
  constructor(zombis, camera) {
    this.zombis = zombis;
    this.camera = camera;
    this.pas = 0;
    this.grup = new THREE.Group();
    this.grup.visible = false;
    this.bras = new THREE.Group(); // avantbraç + màniga: pivota una mica en disparar
    this.bras.position.set(0.02, -0.03, 0.112);
    this.grup.add(this.bras);
    this.mà = new THREE.Group(); // palmell i dits: fixos a la pistola
    this.grup.add(this.mà);

    const afegeix = (pare, geo, base, fosc) => {
      const m = new THREE.Mesh(enlluna(geo, base, fosc), MAT);
      m.renderOrder = 19;
      m.frustumCulled = false;
      pare.add(m);
      return m;
    };
    const el = (pare, [x, y, z], [rx, ry, rz], [ex, ey, ez], base, fosc = PELL_FOSCA) => {
      const g = new THREE.SphereGeometry(1, 16, 12);
      g.scale(rx, ry, rz);
      g.rotateX(ex); g.rotateY(ey); g.rotateZ(ez);
      g.translate(x, y, z);
      return afegeix(pare, g, base, fosc);
    };
    /** Càpsula (dit) d'a a b. */
    const dit = (pare, a, b, r, base = PELL, fosc = PELL_FOSCA) => {
      const A = new THREE.Vector3(...a); const B = new THREE.Vector3(...b);
      const d = B.clone().sub(A);
      const g = new THREE.CapsuleGeometry(r, Math.max(0.001, d.length()), 6, 12);
      g.applyQuaternion(_q.setFromUnitVectors(AMUNT, d.clone().normalize()));
      g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      return afegeix(pare, g, base, fosc);
    };
    /** Tronc de con (màniga, puny) d'a a b, radis ra i rb. */
    const tronc = (pare, a, b, ra, rb, base, fosc = BATA_FOSCA) => {
      const A = new THREE.Vector3(...a); const B = new THREE.Vector3(...b);
      const d = B.clone().sub(A);
      const g = new THREE.CylinderGeometry(rb, ra, d.length(), 20, 1, false);
      g.applyQuaternion(_q.setFromUnitVectors(AMUNT, d.clone().normalize()));
      g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      return afegeix(pare, g, base, fosc);
    };

    // Coordenades a l'espai de la pistola (canó cap a -Z, +X a la dreta). El mànec del model fa uns
    // 3 cm d'ample i va de y=-0.043 a 0.02; la cara de davant és a z≈0.006 (a baix) .. -0.01 (a dalt).
    // Palmell darrere del mànec, dors de la mà i «paperina» sota el corredor.
    el(this.mà, [0.004, -0.014, 0.085], [0.027, 0.034, 0.036], [-0.25, 0, 0.1], PELL);
    el(this.mà, [-0.012, -0.02, 0.07], [0.016, 0.03, 0.026], [-0.2, 0, 0], PELL); // monticle del polze
    el(this.mà, [0.0, 0.03, 0.064], [0.021, 0.014, 0.026], [-0.2, 0, 0], PELL); // entre polze i índex
    // Polze a la banda esquerra, per sobre del mànec.
    dit(this.mà, [-0.024, 0.026, 0.06], [-0.027, 0.03, 0.0], 0.0102);
    dit(this.mà, [-0.027, 0.03, 0.0], [-0.026, 0.034, -0.045], 0.0092);
    // Índex estès al costat del guardamà (banda dreta); mig, anular i petit tanquen el mànec per davant.
    dit(this.mà, [0.022, 0.03, 0.055], [0.024, 0.03, -0.06], 0.0092);
    const fila = [[0.0, -0.0145, 0.0092], [-0.0175, -0.0085, 0.0088], [-0.034, -0.0035, 0.0078]];
    for (const [y, z, r] of fila) {
      dit(this.mà, [0.024, y, 0.052], [0.024, y, z], r); // costat dret (amagat)
      dit(this.mà, [0.024, y, z], [-0.017, y, z], r); // travessa el davant del mànec
      el(this.mà, [-0.019, y, z], [r, r, r * 1.05], [0, 0, 0], PELL); // punta del dit
      el(this.mà, [0.022, y, 0.056], [0.012, r * 1.05, 0.012], [0, 0, 0], PELL); // artell
    }
    // Canell i avantbraç de pell fins a la màniga.
    dit(this.mà, [0.01, -0.02, 0.1], [0.02, -0.03, 0.112], 0.0205);

    // Avantbraç sobre el pivot del braç (coordenades relatives al pivot).
    const Pv = this.bras.position;
    const rel = (x, y, z) => [x - Pv.x, y - Pv.y, z - Pv.z];
    tronc(this.bras, rel(0.02, -0.03, 0.112), rel(0.026, -0.045, 0.128), 0.0215, 0.032, PUNY, 0x4f8d96); // puny
    tronc(this.bras, rel(0.026, -0.045, 0.128), rel(0.029, -0.052, 0.14), 0.032, 0.034, BATA, BATA_FOSCA); // vora
    tronc(this.bras, rel(0.029, -0.052, 0.14), rel(0.07, -0.15, 0.21), 0.034, 0.055, BATA, BATA_FOSCA); // màniga
    camera.add(this.grup);
  }

  /** Cada fotograma. `actiu`: nit, viu i res obert. `vel`: velocitat de caminada (m/s). */
  anima(t, dt, actiu, vel = 0) {
    const src = this.zombis.mà;
    const vis = !!(actiu && src && src.visible);
    this.grup.visible = vis;
    if (!vis) return;
    this.pas += dt * Math.min(vel, 5) * 2.0;
    const amp = Math.min(vel / 3, 1.2);
    const bx = Math.sin(this.pas) * 0.006 * amp;
    const by = Math.abs(Math.cos(this.pas)) * 0.008 * amp;
    this.grup.position.set(src.position.x + bx, src.position.y + by, src.position.z);
    this.grup.rotation.set(src.rotation.x, src.rotation.y, src.rotation.z + bx * 1.5);
    this.grup.scale.copy(src.scale);
    // L'avantbraç fa una petita coça cap amunt i enrere amb el retrocés.
    const r = this.zombis.retrocés || 0;
    this.bras.rotation.set(-r * 0.12, 0, Math.sin(this.pas) * 0.01 * amp);
  }
}
