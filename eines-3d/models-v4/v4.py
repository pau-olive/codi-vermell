# -*- coding: utf-8 -*-
"""Biblioteca de textures v4: TOT surt de fotografies / materials PBR reals (ambientCG CC0, Wikimedia CC0/PD)
import os
# Carpeta de treball del Blender (textures, .blend i previsualitzacions). Per defecte, la del costat.
TREBALL = os.environ.get('CV_TREBALL', os.path.abspath('.'))
i de les skins CC0 de la comunitat MakeHuman. Cap imatge generada amb IA. Dins Blender (numpy).
Els mapes (mascares de sang, ferides, venes) es calculen a partir del color de les fotos reals."""
import bpy, numpy as np, math, os
import v3 as V

LIB = os.path.join(TREBALL, 'cv-v4/lib')
_c = {}

def lib(name):
    if name not in _c: _c[name] = V.load_np(LIB + '/' + name)
    return _c[name]

def lum(a): return a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11

def rsz(a, h, w):
    ys = np.linspace(0, a.shape[0] - 1.001, h); xs = np.linspace(0, a.shape[1] - 1.001, w)
    gx, gy = np.meshgrid(xs, ys)
    if a.ndim == 2: return V.bilinear(a[..., None], gx, gy)[..., 0]
    return V.bilinear(a, gx, gy)

def crop(a, fx, fy, fw, fh):
    H, W = a.shape[:2]
    return a[int(fy * H):int((fy + fh) * H), int(fx * W):int((fx + fw) * W)]

def rcrop(a, rng, side_frac, h, w):
    """retall quadrat aleatori de la foto, reescalat a h x w"""
    H, W = a.shape[:2]; s = int(min(H, W) * side_frac)
    y0 = rng.randint(0, max(1, H - s)); x0 = rng.randint(0, max(1, W - s))
    return rsz(a[y0:y0 + s, x0:x0 + s], h, w)

def mirror_tile(a, h, w):
    return V.tile_to(a, h, w)

def fbm(h, w, rng, octs=5, base=4):
    out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octs):
        n = base * 2 ** o
        g = rng.rand(n + 1, n + 1).astype(np.float32)
        ys = np.linspace(0, n, h, endpoint=False); xs = np.linspace(0, n, w, endpoint=False)
        y0 = ys.astype(int); x0 = xs.astype(int); fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]; b = g[y0][:, x0 + 1]; c = g[y0 + 1][:, x0]; d = g[y0 + 1][:, x0 + 1]
        out += amp * (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy); tot += amp; amp *= 0.5
    out /= tot
    return (out - out.min()) / max(1e-6, out.max() - out.min())

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def mix(a, b, m):
    return a * (1 - m[..., None]) + b * m[..., None]

# ------------------------------------------------------------------ detall real de pell (porus)
def pore_hp(h, w, rng, photo='Image_skin_texture.jpg', frac=0.35, tile=1):
    p = lib(photo)
    c = rcrop(p, rng, frac, 1024, 1024)
    l = lum(c); hp = l - V.blur(l, 3)
    t = mirror_tile(hp[..., None], 1024 * tile, 1024 * tile)[..., 0]
    t = rsz(t, h, w) if t.shape[0] != h else t
    return np.clip(t / max(1e-6, t.std()), -2.5, 2.5)

# ------------------------------------------------------------------ sang (color i forma de fotos reals)
def blood_alpha(h, w, rng, scale=0.55, gain=4.0, thr=0.12):
    p = lib('Cloth_strips_with_blood_Public_Domain.jpg')
    c = rcrop(p, rng, scale, h, w)
    if rng.rand() < 0.5: c = c[:, ::-1]
    if rng.rand() < 0.5: c = c[::-1]
    r = c[..., 0] - np.maximum(c[..., 1], c[..., 2]) * 1.0
    return np.clip((r - 0.28 - thr * 0.5) * gain, 0, 1).astype(np.float32), c

def blood_color(h, w, rng, dried=0.0):
    """color real de sang: fresca (vermell viu) o seca (vermell fosc/negre), de les fotos"""
    jar = crop(lib('Fake_blood.jpg'), 0.26, 0.10, 0.26, 0.55)
    fresh = crop(lib('Drawn_blood_from_wet_cupping_01.jpg'), 0.25, 0.30, 0.3, 0.3)
    a = rcrop(jar, rng, 0.8, h, w) * 1.1; b = rcrop(fresh, rng, 0.8, h, w)
    col = a * dried + b * (1 - dried)
    return np.clip(col, 0, 1) * np.array([1.0, 0.8, 0.8], np.float32)

def blood_splatter(rgb, h_map, rng, region, amount=1.0, dried=0.3, layers=3):
    H, W = rgb.shape[:2]
    for i in range(layers):
        al, _ = blood_alpha(H, W, rng, scale=rng.uniform(0.25, 0.7), thr=0.08 + 0.1 * rng.rand())
        # desplaça aleatoriament
        al = np.roll(np.roll(al, rng.randint(0, H), 0), rng.randint(0, W), 1)
        al = al * region * amount
        col = blood_color(H, W, rng, dried * rng.rand())
        rgb[:] = mix(rgb, col * np.array([0.85, 0.7, 0.7], np.float32), np.clip(al * 0.95, 0, 1))
        h_map -= al * 0.25
    return rgb

# ------------------------------------------------------------------ ferides de carn viva (foto OldSkin + cuir roig PBR)
def blob_mask(h, w, rng, n, rmin, rmax, region):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    n1 = fbm(h, w, rng, 4, 8)
    m = np.zeros((h, w), np.float32)
    for _ in range(n):
        for _t in range(40):
            cy, cx = rng.randint(0, h), rng.randint(0, w)
            if region[cy, cx] > 0.5: break
        r = rng.uniform(rmin, rmax) * w; sx = rng.uniform(0.5, 1.4)
        d = np.sqrt(((xx - cx) / (r * sx)) ** 2 + ((yy - cy) / r) ** 2) + (n1 - 0.5) * 0.9
        m = np.maximum(m, 1 - smooth(d, 0.65, 1.0))
    return m * region

def flesh_patch(rgb, hmap, m, rng):
    """pega carn exposada (texturada amb foto real de pell arrugada + cuir roig PBR) a la mascara m"""
    H, W = m.shape
    old = rcrop(lib('OldSkin.jpg'), rng, 0.6, H, W)
    meat = mirror_tile(lib('Leather005_Color.jpg'), H, W)
    lo = lum(old)
    flesh = np.clip(meat * 0.9 + (lo[..., None] - lo.mean()) * 0.8 * np.array([1.0, 0.5, 0.4], np.float32), 0, 1)
    flesh = flesh * np.array([0.85, 0.42, 0.42], np.float32) * 0.8
    core = smooth(m, 0.35, 0.9); rim = smooth(m, 0.02, 0.35) * (1 - core)
    rgb[:] = mix(rgb, np.array([0.30, 0.04, 0.05], np.float32) + 0 * rgb, rim * 0.8)
    rgb[:] = mix(rgb, flesh, core)
    dark = smooth(m, 0.75, 1.0) * 0.35
    rgb[:] = rgb * (1 - dark[..., None])
    hmap -= core * 1.2 - rim * 0.0
    hmap += (lo - lo.mean()) * core * 2.0
    return rgb

def bone_patch(rgb, hmap, m, rng):
    H, W = m.shape
    bone = mirror_tile(lib('Ivory001A_Color.jpg'), H, W) * np.array([0.80, 0.72, 0.58], np.float32)
    core = smooth(m, 0.45, 0.9); rim = smooth(m, 0.05, 0.45) * (1 - core)
    rgb[:] = mix(rgb, np.array([0.22, 0.03, 0.03], np.float32) + 0 * rgb, rim * 0.9)
    rgb[:] = mix(rgb, bone, core)
    hmap -= core * 0.8
    return rgb

def veins(rgb, rng, region, strength=0.6, color=(0.20, 0.17, 0.34)):
    H, W = region.shape
    p = lib('Vampire_watermelon_closeup.jpg')
    c = rcrop(p, rng, 0.9, H, W)
    r = c[..., 0] - 0.5 * (c[..., 1] + c[..., 2])
    a = np.clip((r - 0.06) * 3.5, 0, 1) * region
    a = np.clip(V.blur(a, 1), 0, 1)
    rgb[:] = mix(rgb, np.array(color, np.float32) + 0 * rgb, a * strength)
    return rgb

def grime(rgb, rng, amount=0.5, region=None):
    """brutícia real: imperfeccions de superficie PBR (ambientCG) + mottling"""
    H, W = rgb.shape[:2]
    g = mirror_tile(lib('SurfaceImperfections013_Color.jpg'), H, W)
    gl = lum(g); gl = (gl - gl.min()) / max(1e-6, gl.max() - gl.min())
    n = fbm(H, W, rng, 5, 3)
    d = np.clip((n - 0.35) * 2.2, 0, 1) * (0.35 + 0.65 * (1 - gl))
    d *= amount
    if region is not None: d = d * region
    rgb[:] = rgb * (1 - 0.8 * d[..., None]) * (1 - 0.0) + np.array([0.09, 0.07, 0.04], np.float32) * 0.0
    return rgb

# ------------------------------------------------------------------ mapes de normals
def to_n(h, strength):
    return V.sobel_normal(h, strength)

def udn(a, b):
    """barreja de normals (UDN): a, b en 0..1"""
    n = (a - 0.5) * 2 + (b - 0.5) * 2; n[..., 2] = (a[..., 2] - 0.5) * 2 * (b[..., 2] - 0.5) * 2
    l = np.sqrt((n ** 2).sum(-1, keepdims=True)); return n / np.maximum(l, 1e-6) * 0.5 + 0.5

def real_normal(name, H, W, rep=1.0):
    n = lib(name)
    if rep != 1.0:
        k = max(1, int(round(rep)))
        n = np.tile(n, (1, 1, 1))  # sense canvi: replicacio per mirall trenca normals; usem tile pla
        n = np.tile(n, (k, k, 1))
    return rsz(n, H, W)

def tile_normal(name, H, W, k=2):
    n = lib(name)
    n = np.tile(n, (k, k, 1))
    return rsz(n, H, W)

# ------------------------------------------------------------------ roba amb tela real
def fabric_cloth(orig_top, fab, H, W, rep=2, gain=1.0, lumpow=0.5, tint=None):
    """textura de roba: tela fotografica ambientCG, modulada per la lluminositat del patro original (costures)"""
    f = lib(fab + '_Color.jpg')
    t = np.tile(f, (rep, rep, 1)); t = rsz(t, H, W)
    l0 = lum(orig_top); rr = np.clip(l0 / max(float(l0.mean()), 1e-3), 0.55, 1.45)[..., None] ** lumpow
    out = t * rr * gain
    if tint is not None: out = out * np.array(tint, np.float32)
    return np.clip(out, 0, 1)


# ------------------------------------------------------------------ receptes de pell
SKDIR = os.path.join(os.environ.get('CV_MPFB_DATA', os.path.expanduser('~/mpfb/data')), 'skins') + '/'
SKIN_PNG = {
    'sohh': 'sohh_female_zombie_skin/sohh_Zombie_Female_diffuse.png',
    'naim': 'naim_abbassi_zombie_skin/Zombie.png',
    'bobby': 'bobby_03_grey_skinned_person/greyskinned_person.png',
    'old_f': 'onlytheghosts_old_eurasian_female/old_eurasian_female_diffuse.png',
}

def load_skin(key, S=2048):
    a = V.load_np(SKDIR + SKIN_PNG[key])
    return rsz(a, S, S)

def uv_regions(S=2048):
    """regio de cos i cap en l'UV estandard de MakeHuman (illes de la pell zombi de sohh)"""
    sk = load_skin('sohh', S)
    isl = (lum(sk) > 0.03).astype(np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    head = ((xx > 0.62) & (yy > 0.17) & (yy < 0.93)).astype(np.float32)
    body = isl * (1 - head)
    # el cos queda a la dreta-esquerra: exclou la zona de mans/peus inferior (y>0.83) per a les ferides grans
    big = body * (yy < 0.80)
    return isl, head, body, big

def zombie_skin(kind, S=2048, seed=1):
    rng = np.random.RandomState(seed)
    isl, head, body, big = uv_regions(S)
    if kind == 'zombi':
        base = load_skin('sohh', S); base = base * np.array([0.98, 1.0, 0.93], np.float32)
        tintc = np.array([0.50, 0.58, 0.46], np.float32); tk = 0.55; nflesh, nbone = 4, 0; vein = 0.8; bl = 5; dirt = 1.0
    elif kind == 'zombi2':
        a = load_skin('sohh', S); b = load_skin('old_f', S)
        base = a * 0.55 + b * 0.45
        tintc = np.array([0.50, 0.60, 0.52], np.float32); tk = 0.55; nflesh, nbone = 4, 0; vein = 0.85; bl = 5; dirt = 1.0
    elif kind == 'corredor':
        base = load_skin('bobby', S) * 0.92
        base = base * 0.6 + load_skin('sohh', S) * 0.4 * np.array([1, 0.95, 0.9], np.float32)
        tintc = np.array([0.46, 0.50, 0.54], np.float32); tk = 0.5; nflesh, nbone = 3, 0; vein = 1.0; bl = 5; dirt = 0.9
    else:  # boss
        base = load_skin('bobby', S) * 0.62
        tintc = np.array([0.34, 0.40, 0.33], np.float32); tk = 0.35; nflesh, nbone = 7, 3; vein = 0.9; bl = 3; dirt = 0.9
    rgb = base.copy()
    l = lum(rgb)[..., None]
    rgb = rgb * (1 - tk) + tintc * (0.55 + 0.9 * l) * tk
    # porus reals (foto) com a detall de color i relleu
    hp = pore_hp(S, S, rng, 'Image_skin_texture.jpg', 0.30, 1)
    hp2 = pore_hp(S, S, rng, 'Human_skin_close_up.jpg', 0.30, 1)
    rgb = rgb * (1 + 0.035 * hp[..., None] + 0.025 * hp2[..., None])
    hmap = hp * 0.2 + hp2 * 0.12
    # taca / mottling
    mot = (0.8 + 0.4 * fbm(S, S, rng, 5, 3))[..., None]
    rgb = rgb * mot
    # venes (fotos reals de venes)
    rgb = veins(rgb, rng, isl, vein * (0.7 if kind != 'boss' else 1.0))
    if kind == 'boss':
        # pell esquerdada: cuir PBR real (ambientCG Leather033A) en mode multiplicar + normal real
        crk = mirror_tile(lib('Leather033A_Color.jpg'), S, S)
        crl = lum(crk); crl = (crl - crl.min()) / max(1e-6, crl.max() - crl.min())
        rgb = rgb * (0.45 + 1.0 * crl[..., None])
        rgb = np.clip(rgb * np.array([0.95, 1.0, 0.9], np.float32), 0, 1)
    # carn exposada, os
    for _ in range(1):
        if nflesh:
            m = blob_mask(S, S, rng, nflesh, 0.03 if kind != 'boss' else 0.045, 0.07 if kind != 'boss' else 0.10, big)
            rgb = flesh_patch(rgb, hmap, m, rng)
    if nbone:
        m = blob_mask(S, S, rng, nbone, 0.025, 0.05, big)
        rgb = bone_patch(rgb, hmap, m, rng)
    # brutícia i sang real
    rgb = grime(rgb, rng, dirt, isl)
    rgb = blood_splatter(rgb, hmap, rng, np.clip(isl * (0.35 + 0.65 * body + 0.7 * head), 0, 1), amount=1.3 if kind != 'boss' else 1.1, dried=0.5, layers=bl + 2)
    rgb = np.clip(rgb, 0, 1) * (isl[..., None] > 0) + base * 0
    # fora de les illes, color de la base (evita sagnat de bords)
    rgb = np.where(isl[..., None] > 0, rgb, np.clip(base, 0, 1))
    # normals: micro-pell PBR real (Leather029) + relleu del mapa de ferides/porus
    n_real = tile_normal('Leather029_NormalGL.jpg', S, S, 3)
    n_h = to_n(hmap, 1.4)
    nrm = udn(n_real, n_h)
    if kind == 'boss':
        nrm = udn(tile_normal('Leather033A_NormalGL.jpg', S, S, 2), nrm)
    return np.clip(rgb, 0, 1), nrm
