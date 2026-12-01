# -*- coding: utf-8 -*-
"""Genera personatges realistes amb MPFB (MakeHuman, assets CC0) dins Blender i els exporta a GLB amb LOD.
import os
# Carpeta de treball del Blender (textures, .blend i previsualitzacions). Per defecte, la del costat.
TREBALL = os.environ.get('CV_TREBALL', os.path.abspath('.'))
Us: blender -b --python build.py -- --qui zombi|boss|metge|infermera|seguretat|pacient --surt DIR [--previsio DIR]"""
import bpy, os, sys, math, random, argparse, bmesh
import numpy as np
from mathutils import Vector, Quaternion, Matrix
sys.path.insert(0, os.path.join(TREBALL, 'cv-models'))
sys.path.insert(0, os.path.join(TREBALL, 'cv-models/v3'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser(); ap.add_argument('--qui', required=True); ap.add_argument('--surt', required=True)
ap.add_argument('--previsio', default=''); ap.add_argument('--render', default=''); ap.add_argument('--hide', default=''); ap.add_argument('--clay', action='store_true'); ap.add_argument('--sense-anim', action='store_true'); ap.add_argument('--lods', default='0,1,2')
A = ap.parse_args(argv)

bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
for _o in list(bpy.data.objects): bpy.data.objects.remove(_o)
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
D = LocationService.get_user_data()
def P(*a): return os.path.join(D, *a)

# ------------------------------------------------------------------ definicions
# tint = (r,g,b, força): la textura de la peça es barreja cap a aquest color conservant el relleu (lluminositat)
SPECS = {
 'metge': dict(gender=1.0, age=0.62, muscle=0.45, weight=0.45, height=0.62, race=(0,0,1), skin='middleage_caucasian_male',
   hair=('short02', (0.10,0.09,0.08)), brows='eyebrow001', lash='eyelashes01',
   clothes=[('male_casualsuit01', (0.22,0.58,0.52,0.95)), ('shoes03', (0.92,0.92,0.92,0.9))], escala=1.0),
 'infermera': dict(gender=0.0, age=0.5, muscle=0.4, weight=0.45, height=0.5, race=(0,0,1), skin='young_caucasian_female',
   hair=('ponytail01', (0.30,0.20,0.10)), brows='eyebrow002', lash='eyelashes02',
   clothes=[('joepal_crude_t-shirt_female', (0.20,0.60,0.72,0.95)), ('toigo_wool_pants', (0.20,0.60,0.72,0.95)), ('shoes02', (0.92,0.92,0.92,0.9))], escala=1.0),
 'seguretat': dict(gender=1.0, age=0.5, muscle=0.8, weight=0.6, height=0.8, race=(0,0,1), skin='young_caucasian_male2',
   hair=('short04', (0.05,0.05,0.05)), brows='eyebrow001', lash='eyelashes01',
   clothes=[('namuhekam_male_polo_shirt', (0.05,0.08,0.17,0.95)), ('toigo_wool_pants', (0.05,0.06,0.09,0.95)), ('shoes04', (0.04,0.04,0.04,0.95))], escala=1.0),
 'pacient': dict(gender=0.9, age=0.85, muscle=0.2, weight=0.3, height=0.45, race=(0,0,1), skin='old_caucasian_male',
   hair=('short01', (0.75,0.75,0.75)), brows='eyebrow003', lash='eyelashes01',
   clothes=[('elvs_crude_t-shirt_male', (0.66,0.80,0.90,0.95)), ('toigo_wool_pants', (0.66,0.80,0.90,0.95))], escala=1.0),
 'zombi': dict(gender=1.0, age=0.6, muscle=0.35, weight=0.3, height=0.55, race=(0,0,1), skin='middleage_caucasian_male',
   hair=('short04', (0.14,0.11,0.09)), brows='eyebrow001', lash='eyelashes01', zombi=1,
   clothes=[('elvs_crude_t-shirt_male', (0.42,0.52,0.56,0.9)), ('cortu_cargo_pants', (0.30,0.33,0.34,0.9))], escala=1.0),
 'zombi2': dict(gender=0.0, age=0.5, muscle=0.3, weight=0.3, height=0.45, race=(0,0,1), skin='young_caucasian_female',
   hair=('ponytail01', (0.08,0.06,0.05)), brows=None, lash='eyelashes02', zombi=1,
   clothes=[('joepal_crude_t-shirt_female', (0.20,0.60,0.72,0.9)), ('toigo_wool_pants', (0.20,0.60,0.72,0.9))], escala=1.0),
 'corredor': dict(gender=1.0, age=0.4, muscle=0.0, weight=0.0, height=0.6, race=(0,0,1), skin='middleage_caucasian_male',
   hair=('short04', (0.10,0.08,0.06)), brows='eyebrow001', lash='eyelashes01', zombi=1,
   clothes=[('cortu_cargo_pants', (0.30,0.33,0.34,0.9))], escala=1.0),
 'boss': dict(gender=1.0, age=0.7, muscle=1.0, weight=0.85, height=1.0, race=(0,0,1), skin='middleage_caucasian_male',
   hair=None, brows=None, lash='eyelashes01', zombi=2,
   clothes=[('cortu_cargo_pants', (0.30,0.34,0.36,0.9))], escala=1.18),
}
S = SPECS[A.qui]
random.seed(hash(A.qui) & 0xffff); np.random.seed(hash(A.qui) & 0xffff)

# ------------------------------------------------------------------ textures
def img_of(mat):
    if not mat or not mat.use_nodes: return []
    return [n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]

def basecolor_image(mat):
    if not mat or not mat.use_nodes: return None
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            l = n.inputs['Base Color'].links
            if l and l[0].from_node.type == 'TEX_IMAGE': return l[0].from_node.image
    return None

def get_px(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32); img.pixels.foreach_get(a); return a.reshape(img.size[1], img.size[0], 4)
def set_px(img, a):
    img.pixels.foreach_set(a.ravel()); img.update(); img.pack()

def fbm(h, w, octs=5, base=4):
    out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octs):
        n = base * 2 ** o
        g = np.random.rand(n + 1, n + 1).astype(np.float32)
        ys = np.linspace(0, n, h, endpoint=False); xs = np.linspace(0, n, w, endpoint=False)
        y0 = ys.astype(int); x0 = xs.astype(int); fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]; b = g[y0][:, x0 + 1]; c = g[y0 + 1][:, x0]; d = g[y0 + 1][:, x0 + 1]
        out += amp * (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy); tot += amp; amp *= 0.5
    return out / tot

def resize(img, mx):
    if max(img.size) > mx:
        k = mx / max(img.size); img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k))); img.pack()

def tint_image(img, rgb, k):
    a = get_px(img); lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)[..., None]
    # normalitza la lluminositat perquè el color final sigui el demanat, i hi conserva el relleu
    m = max(float(lum.mean()), 1e-3)
    tgt = np.array(rgb, np.float32)[None, None, :] * np.clip(lum / m, 0.15, 2.2)
    a[..., :3] = np.clip(a[..., :3] * (1 - k) + tgt * k, 0, 1); set_px(img, a)

def decay_skin(img, nivell):
    """pell putrefacta: verdor grisós, venes violàcies, taques fosques, ferides i sang"""
    h, w = img.size[1], img.size[0]
    a = get_px(img); lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)[..., None]
    pal = np.array([0.36, 0.45, 0.30], np.float32) if nivell == 1 else np.array([0.30, 0.36, 0.32], np.float32)
    mott = (0.55 + fbm(h, w, 5, 4) * 0.9)[..., None]
    base = pal[None, None, :] * (0.35 + lum * 0.85) * mott
    a[..., :3] = a[..., :3] * 0.1 + base * 0.9
    n1 = fbm(h, w, 6, 3); n2 = fbm(h, w, 5, 9)
    # taques fosques/morades (hematomes)
    mor = np.clip((n1 - 0.48) * 4, 0, 1)[..., None]
    a[..., :3] = a[..., :3] * (1 - 0.75 * mor) + np.array([0.20, 0.10, 0.20], np.float32) * 0.75 * mor
    # venes: línies fines on el soroll creua un valor
    vena = np.clip(1 - np.abs(n2 - 0.5) * 30, 0, 1)[..., None] * (n1[..., None] > 0.45)
    a[..., :3] = a[..., :3] * (1 - 0.6 * vena) + np.array([0.22, 0.20, 0.34], np.float32) * 0.6 * vena
    # sang seca i fresca
    sang = np.clip((fbm(h, w, 6, 5) - 0.56) * 7, 0, 1)[..., None]
    a[..., :3] = a[..., :3] * (1 - 0.8 * sang) + np.array([0.30, 0.02, 0.02], np.float32) * 0.8 * sang
    # ferides: el·lipses vermelles fosques amb vora
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for _ in range(30 if nivell == 1 else 50):
        cy, cx = random.random() * h, random.random() * w; r = (0.012 + random.random() * 0.03) * w
        d = np.sqrt(((xx - cx) / (r * (0.6 + random.random()))) ** 2 + ((yy - cy) / r) ** 2)
        core = np.clip(1 - d, 0, 1)[..., None]; ring = np.clip(1 - np.abs(d - 1.15) * 3, 0, 1)[..., None]
        a[..., :3] = a[..., :3] * (1 - 0.9 * core) + np.array([0.12, 0.005, 0.005], np.float32) * 0.9 * core
        a[..., :3] = a[..., :3] * (1 - 0.5 * ring) + np.array([0.45, 0.10, 0.10], np.float32) * 0.5 * ring
    a[..., 3] = 1; set_px(img, a)

def stain_cloth(img, intensitat=1.0):
    h, w = img.size[1], img.size[0]; a = get_px(img)
    suc = np.clip((fbm(h, w, 6, 3) - 0.40) * 3, 0, 1)[..., None] * 0.8 * intensitat
    a[..., :3] = a[..., :3] * 0.7 * (1 - suc) + np.array([0.12, 0.10, 0.06], np.float32) * suc + a[..., :3] * 0.3 * (1 - suc)
    sang = np.clip((fbm(h, w, 6, 4) - 0.63) * 8, 0, 1)[..., None] * intensitat
    a[..., :3] = a[..., :3] * (1 - 0.85 * sang) + np.array([0.28, 0.01, 0.01], np.float32) * 0.85 * sang
    set_px(img, a)

# ------------------------------------------------------------------ construcció
r_af, r_as, r_ca = S['race']
md = {"gender": S['gender'], "age": S['age'], "muscle": S['muscle'], "weight": S['weight'], "proportions": 0.5, "height": S['height'],
      "race": {"african": r_af, "asian": r_as, "caucasian": r_ca}}
base = HumanService.create_human(mask_helpers=True, detailed_helpers=False, extra_vertex_groups=False, feet_on_ground=True, scale=0.1, macro_detail_dict=md)
rig = HumanService.add_builtin_rig(base, 'game_engine', import_weights=True)
skin_dir = S['skin']
HumanService.set_character_skin(P('skins', skin_dir, skin_dir + '.mhmat'), base, skin_type='GAMEENGINE')
parts = {'body': base}
def add(key, path, typ, mat='MAKESKIN'):
    o = HumanService.add_mhclo_asset(path, base, asset_type=typ, material_type=mat); parts[key] = o; return o
add('eyes', P('eyes', 'high-poly', 'high-poly.mhclo'), 'Eyes')
if S.get('brows'): add('brows', P('eyebrows', S['brows'], S['brows'] + '.mhclo'), 'Eyebrows')
if S.get('lash'): add('lash', P('eyelashes', S['lash'], S['lash'] + '.mhclo'), 'Eyelashes')
if S.get('hair'): add('hair', P('hair', S['hair'][0], S['hair'][0] + '.mhclo'), 'Hair')
add('teeth', P('teeth', 'teeth_base', 'teeth_base.mhclo'), 'Teeth')
for cn, tn in S['clothes']:
    add('c_' + cn, P('clothes', cn, cn + '.mhclo'), 'Clothes', 'GAMEENGINE')

# --- treu la geometria d'ajuda (helpers) i les formes de clau
bpy.context.view_layer.objects.active = base
if base.data.shape_keys:
    bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
for m in list(base.modifiers):
    if m.type == 'MASK': base.modifiers.remove(m)
bm = bmesh.new(); bm.from_mesh(base.data); bm.verts.ensure_lookup_table()
gi = base.vertex_groups['body'].index if 'body' in base.vertex_groups else None
dele = []
if gi is not None:
    dl = bm.verts.layers.deform.verify()
    dele = [v for v in bm.verts if gi not in v[dl] or v[dl][gi] < 0.5]
    bmesh.ops.delete(bm, geom=dele, context='VERTS')
bm.to_mesh(base.data); bm.free()
print('· cos net: vèrtexs', len(base.data.vertices), 'esborrats', len(dele))
for o in parts.values():
    if o.type == 'MESH' and o.data.shape_keys and o is not base:
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

# --- textures segons el rol
def imgs_of_obj(o):
    return [i for m in o.data.materials for i in img_of(m)]
def dup_images(o):
    for m in o.data.materials:
        if m and m.use_nodes:
            imgs = [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]
            # nodes d'alfa/difús del mateix fitxer comparteixen la còpia (el glTF només n'agafa una)
            for n in imgs:
                n.image.name  # noqa
            base = {}
            for n in imgs:
                key = n.image.filepath or n.image.name.rsplit('.0', 1)[0]
                if key not in base:
                    c = n.image.copy(); c.name = o.name + '_' + os.path.basename(key); base[key] = c
                n.image = base[key]
for o in parts.values(): dup_images(o)

z = S.get('zombi', 0)
skin_img = basecolor_image(base.data.materials[0])
print('· imatge pell', skin_img and (skin_img.name, tuple(skin_img.size)))
if skin_img:
    resize(skin_img, 2048 if False else 1024)
    if z: decay_skin(skin_img, z)
if z:
    # ulls tèrbols
    for m in parts['eyes'].data.materials:
        for i in img_of(m): tint_image(i, (0.88, 0.90, 0.80), 1.0)
for key, o in parts.items():
    if key.startswith('c_'):
        cn = key[2:]; tint = dict(S['clothes'])[cn]
        bi = basecolor_image(o.data.materials[0])
        if bi:
            resize(bi, 1024); tint_image(bi, tint[:3], tint[3])
            _a = get_px(bi); _a[..., 3] = 1.0; set_px(bi, _a)
            if z: stain_cloth(bi, 1.0 if z == 1 else 1.3)
    if key == 'hair' and S['hair']:
        for i in imgs_of_obj(o):
            tint_image(i, S['hair'][1], 0.9)
# la resta de textures a 1k
for o in parts.values():
    for i in imgs_of_obj(o): resize(i, 1024)


# ================================================================== V3: reskin hibrid amb IA
import v3, importlib; importlib.reload(v3)
import v3cfg; importlib.reload(v3cfg)
CF = v3cfg.CFG[A.qui]
TX = v3.TEXDIR
wl = v3.head_landmarks(parts)
print('· landmarks malla', wl)
skin_img = basecolor_image(base.data.materials[0])
skin_img.scale(2048, 2048)
sk = get_px(skin_img)
sk = sk[::-1].copy()
lum0 = (sk[..., 0] * 0.3 + sk[..., 1] * 0.59 + sk[..., 2] * 0.11)
photo = v3.load_np(TX + '/' + CF['photo'])
if os.environ.get('V3GRID'):
    g = np.ones_like(photo) * 0.8
    yy, xx = np.mgrid[0:photo.shape[0], 0:photo.shape[1]]
    g[(xx % 100) < 4] = (0, 0, 0); g[(yy % 100) < 4] = (0.8, 0, 0)
    g[abs(xx - (CF['lm']['eyeL'][0] + CF['lm']['eyeR'][0]) / 2) < 5] = (0, 0.5, 0)
    g[abs(yy - CF['lm']['mouth']) < 5] = (0, 0, 1); g[abs(yy - (CF['lm']['eyeL'][1])) < 5] = (1, 0, 1)
    photo = g
ey = (CF['lm']['eyeL'][1] + CF['lm']['eyeR'][1]) / 2; ex = (CF['lm']['eyeL'][0] + CF['lm']['eyeR'][0]) / 2
dist = abs(CF['lm']['eyeR'][0] - CF['lm']['eyeL'][0])
ch = photo[int(ey + 0.30 * (CF['lm']['mouth'] - ey)):int(ey + 0.60 * (CF['lm']['mouth'] - ey)), int(ex - 0.95 * dist):int(ex - 0.45 * dist)]
ch2 = photo[int(ey + 0.30 * (CF['lm']['mouth'] - ey)):int(ey + 0.60 * (CF['lm']['mouth'] - ey)), int(ex + 0.45 * dist):int(ex + 0.95 * dist)]
cheek = np.concatenate([ch.reshape(-1, 3), ch2.reshape(-1, 3)]).mean(0)
print('· to de pell de la foto', cheek)
if CF.get('swatch'):
    sw = v3.fit_square(v3.load_np(TX + '/' + CF['swatch']), 1024)
    sw = np.clip(sw * (cheek / np.maximum(sw.reshape(-1, 3).mean(0), 1e-3)) ** CF.get('match', 0.8), 0, 1)
    til = v3.tile_to(sw, 2048, 2048)
    ratio = np.clip(lum0 / max(float(lum0.mean()), 1e-3), 0.55, 1.35)[..., None] ** 0.55
    newsk = np.clip(til * ratio * CF.get('swatch_gain', 1.0) * np.array(CF.get('tint', (1, 1, 1)), np.float32), 0, 1)
    # normals a partir de la mostra
    hh = (til[..., 0] * 0.3 + til[..., 1] * 0.59 + til[..., 2] * 0.11)
    hh = hh - v3.blur(hh, 12)
    nmap = v3.sobel_normal(hh, CF.get('normal', 5.0))
    nmap = (nmap[0::2, 0::2] + nmap[1::2, 0::2] + nmap[0::2, 1::2] + nmap[1::2, 1::2]) / 4
else:
    # humans: la pell MakeHuman es retinta cap al to de la foto (mans, braços, coll) conservant relleu
    m = max(float(lum0.mean()), 1e-3)
    newsk = np.clip(cheek[None, None, :] * np.clip(lum0 / m, 0.3, 1.6)[..., None] ** 0.8, 0, 1)
    nmap = None
jaw = 0.0
if CF.get('jaw') == 'auto':
    lmx = CF['lm']; rp = (lmx['chin'] - lmx['mouth']) / (lmx['mouth'] - ey)
    jaw = max(0.0, (rp - 0.833)) * 0.072 * wl['scale'] * CF.get('jaw_gain', 1.0)
mapper = v3.make_mapper(CF['lm'], wl, jaw=jaw)
zb = wl['eye_z'] - 0.135; zt = wl['eye_z'] + CF.get('top', 0.075)
v3.set_td(skin_img, newsk)
if jaw > 0:
    v3.jaw_drop(parts, wl, jaw, CF.get('jaw_x', 0.0))
out = v3.project_photo(base, skin_img, photo, mapper, zb, zt)
v3.set_td(skin_img, out)
if A.render:
    skin_img.filepath_raw = A.render + '/' + A.qui + '_skin.png'; skin_img.file_format = 'PNG'; skin_img.save()
if nmap is not None:
    v3.add_normal_map(base.data.materials[0], nmap, A.qui + '_pell_n', CF.get('normal_strength', 1.0))
for m_ in base.data.materials:
    pbs = [n for n in m_.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']
    for pb_ in pbs: pb_.inputs['Roughness'].default_value = CF.get('rough', 0.62)
# roba
for key, o in parts.items():
    if not key.startswith('c_'): continue
    cn = key[2:]
    cc = CF.get('cloth', {}).get(cn)
    if not cc: continue
    bi = basecolor_image(o.data.materials[0])
    if cc.get('cut') is not None:
        v3.cut_below(o, cc['cut'], cc.get('rag', 0.03), seed=hash(cn) & 255)
    if cc.get('swatch') and bi:
        bi.scale(1024, 1024)
        sw2 = v3.fit_square(v3.load_np(TX + '/' + cc['swatch']), 1024)
        til2 = v3.tile_to(sw2, 1024, 1024)
        a0 = get_px(bi)[::-1]; l0 = (a0[..., 0] * 0.3 + a0[..., 1] * 0.59 + a0[..., 2] * 0.11)
        rr = np.clip(l0 / max(float(l0.mean()), 1e-3), 0.5, 1.5)[..., None] ** 0.5
        res = np.clip(til2 * rr * cc.get('gain', 1.0), 0, 1)
        v3.set_px(bi, np.concatenate([res[::-1], np.ones(res.shape[:2] + (1,), np.float32)], -1))
        if cc.get('normal'):
            hh = til2[..., 0] * 0.3 + til2[..., 1] * 0.59 + til2[..., 2] * 0.11; hh = hh - v3.blur(hh, 6)
            v3.add_normal_map(o.data.materials[0], v3.sobel_normal(hh, cc['normal']), A.qui + '_' + cn + '_n', 0.8)
hair_c = photo[int(max(0, ey - 1.55 * (CF['lm']['mouth'] - ey))):int(max(1, ey - 1.30 * (CF['lm']['mouth'] - ey))), int(ex - 0.5 * dist):int(ex + 0.5 * dist)].reshape(-1, 3).mean(0)
print('· to cabell foto', hair_c)
if 'hair' in parts and S.get('hair') and CF.get('hair_photo', True):
    for i in imgs_of_obj(parts['hair']): tint_image(i, tuple(float(x) for x in hair_c), 0.92)
if 'brows' in parts:
    bpy.data.objects.remove(parts.pop('brows'), do_unlink=True)
if S.get('zombi'):
    for m in parts['eyes'].data.materials:
        for i in img_of(m):
            a_ = get_px(i); hh_, ww_ = a_.shape[:2]
            nz_ = v3.blur(np.random.rand(hh_, ww_).astype(np.float32), 10); nz_ = (nz_ - nz_.min()) / max(1e-6, nz_.max() - nz_.min())
            ring_ = np.clip(1 - np.abs(np.hypot(*(np.mgrid[0:hh_, 0:ww_] - hh_ / 2.0)) - hh_ * 0.11) / 14.0, 0, 1)
            col_ = (0.80 + 0.14 * nz_ - 0.12 * ring_)[..., None] * np.array([0.98, 1.0, 0.93], np.float32)
            a_[..., :3] = np.clip(col_, 0, 1); set_px(i, a_)
if A.render:
    import rend
    rend.EYE_Z = wl['eye_z']
    os.makedirs(A.render, exist_ok=True)
    for k_ in [x for x in A.hide.split(',') if x]: parts[k_].hide_render = True; parts[k_].hide_viewport = True
    for tr in ([] if A.sense_anim else []): pass
    if A.clay:
        for l_ in list(base.data.materials[0].node_tree.links): base.data.materials[0].node_tree.links.remove(l_)
    rend.render_views(A.render + '/' + A.qui, views=tuple(CF.get('views', ('face', 'front', 'three'))), samples=32, res=(700, 900))
    sys.exit(0)

# --- nom net dels objectes/materials
rig.name = 'esquelet'
for k, o in parts.items(): o.name = A.qui + '_' + k
for i, o in enumerate(parts.values()):
    for m in o.data.materials:
        if m: m.name = A.qui + '_' + o.name.split('_', 1)[1]

# ------------------------------------------------------------------ escala
rig.scale = (S['escala'],) * 3
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(TREBALL, 'cv-models/%s.blend') % A.qui)
print('FET construcció', A.qui)

# --- l'esquelet de MPFB surt desplaçat en vertical respecte a la malla: s'alinea (peus del cos a terra)
_zs = [(base.matrix_world @ v.co).z for v in base.data.vertices]
_bz_min = min(min(b.head_local.z, b.tail_local.z) for b in rig.data.bones if b.name not in ('Root',))
_bz_max = max(max(b.head_local.z, b.tail_local.z) for b in rig.data.bones)
_dz_bot = min(_zs) - _bz_min; _dz_top = max(_zs) - _bz_max
print('· alineació esquelet: dz peus', round(_dz_bot, 3), 'dz cap', round(_dz_top, 3))
_dz = (_dz_bot + _dz_top) / 2 if abs(_dz_bot - _dz_top) < 0.1 else _dz_bot
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for eb in rig.data.edit_bones:
    eb.head.z += _dz; eb.tail.z += _dz
_r = rig.data.edit_bones.get('Root')
if _r:
    _d = -_r.head.z; _r.head.z += _d; _r.tail.z += _d
bpy.ops.object.mode_set(mode='OBJECT')

# --- pesos de la roba: transferits des del cos (més fiable que els interpolats de MakeHuman)
for key, o in parts.items():
    if not key.startswith('c_'): continue
    o.vertex_groups.clear()
    for vg in base.vertex_groups: o.vertex_groups.new(name=vg.name)
    md = o.modifiers.new('wt', 'DATA_TRANSFER')
    md.object = base; md.use_vert_data = True; md.data_types_verts = {'VGROUP_WEIGHTS'}
    md.vert_mapping = 'POLYINTERP_NEAREST'; md.layers_vgroup_select_src = 'ALL'; md.layers_vgroup_select_dst = 'NAME'
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_move_to_index(modifier='wt', index=0)
        bpy.ops.object.modifier_apply(modifier='wt')
    print('· pesos transferits', key, len(o.vertex_groups))

# ===========================================================================
#  ANIMACIONS (procedurals sobre l'esquelet game_engine, eixos de món)
#  Personatge mira a -Y, esquerra = +X. rx+ = inclinar endavant (tronc/cap),
#  cuixa/braç endavant = rx-, genoll/colze flexionat = calf rx+ / avantbrac rx-.
# ===========================================================================
D2R = math.pi / 180
def Q(rx=0, ry=0, rz=0):
    return (Quaternion((0, 0, 1), rz * D2R) @ Quaternion((0, 1, 0), ry * D2R) @ Quaternion((1, 0, 0), rx * D2R))
bones = {b.name: b for b in rig.data.bones}
M3 = {n: b.matrix_local.to_3x3().normalized() for n, b in bones.items()}
RESTDIR = {n: (b.tail_local - b.head_local).normalized() for n, b in bones.items()}
PARENT = {n: (b.parent.name if b.parent else None) for n, b in bones.items()}
ORDER = [b.name for b in rig.data.bones]   # pares abans que fills
# les ossos s'ordenen perquè el pare vagi abans
def depth(n):
    d = 0
    while PARENT[n]: n = PARENT[n]; d += 1
    return d
ORDER.sort(key=depth)

class Pose:
    def __init__(self):
        self.rel = {}; self.absq = {}; self.loc = {}
    def r(self, bone, rx=0, ry=0, rz=0):
        self.rel[bone] = Q(rx, ry, rz); return self
    def aim(self, bone, d, roll=0):
        self.aims = getattr(self, 'aims', {}); self.aims[bone] = Vector(d).normalized(); return self
    def move(self, bone, v): self.loc[bone] = Vector(v); return self
    def solve(self):
        tot = {}
        for n in ORDER:
            p = PARENT[n]; tp = tot.get(p, Quaternion()) if p else Quaternion()
            if n in getattr(self, 'aims', {}):
                dw = tot.get('Root', Quaternion()) @ self.aims[n]
                cur = tp @ RESTDIR[n]
                t = cur.rotation_difference(dw) @ tp
            elif n in self.absq: t = tot.get('Root', Quaternion()) @ self.absq[n]
            elif n in self.rel: t = self.rel[n] @ tp
            else: t = tp
            tot[n] = t
        out = {}
        for n in ORDER:
            p = PARENT[n]; tp = tot.get(p, Quaternion()) if p else Quaternion()
            local = tp.inverted() @ tot[n]
            m = M3[n]
            q = (m.inverted() @ local.to_matrix() @ m).to_quaternion()
            loc = (m.inverted() @ self.loc[n]) if n in self.loc else Vector()
            out[n] = (q, loc)
        return out

def arm(p, side, up, fore=None, hand=None):
    k = 1 if side == 'l' else -1
    d = lambda v: (k * v[0], v[1], v[2])
    p.aim('upperarm_' + side, d(up)); p.aim('lowerarm_' + side, d(fore or up)); p.aim('hand_' + side, d(hand or fore or up))

L = lambda b: b + '_l'
R_ = lambda b: b + '_r'
sin, cos = math.sin, math.cos
def sm(x): return x * x * (3 - 2 * x)
def clamp(x, a=0, b=1): return max(a, min(b, x))

def zdir(side, fwd, up, out):
    s = 1 if side == 'l' else -1
    return (s * out, -fwd, up)

def anim_zombi_walk(t, run=False, boss=False):
    f = 2 * math.pi * t
    amp = 1.0 if not run else 1.5
    p = Pose()
    lean = 14 if not run else 24
    p.r('spine_01', rx=lean * 0.4 + 2 * sin(2 * f)); p.r('spine_02', rx=lean * 0.35, rz=-7 * sin(f)); p.r('spine_03', rx=lean * 0.3, rz=-4 * sin(f))
    p.r('neck_01', rx=10, rz=3 * sin(f)); p.r('head', rx=10 + 4 * sin(2 * f), ry=7 * sin(f + 1), rz=4 * sin(f * 0.5))
    p.r('pelvis', rz=8 * sin(f) * amp, ry=3 * sin(f)); p.move('pelvis', (0, 0, -0.04 * amp + 0.02 * amp * cos(2 * f)))
    a = 28 * amp
    th_l = a * sin(f); th_r = -th_l
    p.r('thigh_l', rx=-th_l - 4); p.r('thigh_r', rx=-th_r - 4)
    kl = 8 + 38 * amp * max(0, sin(f + 1.4)); kr = 8 + 38 * amp * max(0, sin(f + 1.4 + math.pi))
    p.r('calf_l', rx=kl); p.r('calf_r', rx=kr)
    p.r('foot_l', rx=-10 + 10 * sin(f)); p.r('foot_r', rx=-10 - 10 * sin(f))
    # braços cap endavant (zombi clàssic), un més alt que l'altre, amb vaivé
    for side in ('l', 'r'):
        k = 1 if side == 'l' else -1
        up = 0.10 + 0.10 * sin(f + (0 if side == 'l' else math.pi)) + (0.1 if side == 'l' else -0.05)
        arm(p, side, (0.30, -1, up), (0.12, -1, up + 0.12 + 0.08 * sin(f * 2 + k)), (0.10, -0.8, up - 0.45))
    p.r('clavicle_l', rx=0); p.r('clavicle_r', rx=0)
    return p

def anim_zombi_idle(t):
    f = 2 * math.pi * t
    p = Pose()
    p.r('spine_01', rx=7 + 1.5 * sin(f), rz=2 * sin(f * 0.5)); p.r('spine_02', rx=8 + 1.5 * sin(f), rz=-3 * sin(f * 0.5)); p.r('spine_03', rx=5)
    p.r('neck_01', rx=10, rz=4 * sin(f * 0.5)); p.r('head', rx=14, ry=9 * sin(f * 0.5 + 1), rz=-5 + 3 * sin(f))
    p.r('pelvis', rz=3 * sin(f * 0.5), ry=2 * sin(f * 0.5 + 0.5)); p.move('pelvis', (0.01 * sin(f * 0.5), 0, -0.015 + 0.006 * sin(f)))
    p.r('thigh_l', rx=-5); p.r('thigh_r', rx=3); p.r('calf_l', rx=6); p.r('calf_r', rx=8)
    for side in ('l', 'r'):
        k = 1 if side == 'l' else -1
        arm(p, side, (0.30, -0.45 + 0.05 * sin(f + k), -0.85), (0.15, -0.9, -0.40 + 0.05 * sin(f * 0.5 + k)), (0.10, -0.6, -0.75))
    return p

def anim_zombi_attack(t):
    # t 0..1: preparació (0-0.35), cop endavant (0.35-0.6), recuperació
    p = Pose()
    if t < 0.35: u = sm(t / 0.35); lunge = -0.35 * u
    elif t < 0.6: u = 1 - sm((t - 0.35) / 0.25); lunge = -0.35 + 1.35 * sm((t - 0.35) / 0.25)
    else: lunge = 1.0 - sm((t - 0.6) / 0.4)
    lunge = clamp(lunge, -0.35, 1.0)
    p.r('spine_01', rx=10 + 22 * lunge); p.r('spine_02', rx=8 + 20 * lunge); p.r('spine_03', rx=5 + 10 * lunge)
    p.r('neck_01', rx=6 + 12 * lunge); p.r('head', rx=10 + 22 * lunge, rz=6 * sin(t * 12) * lunge)
    p.r('pelvis', rz=-6 * lunge); p.move('pelvis', (0, -0.18 * lunge, -0.07 * lunge))
    p.r('thigh_l', rx=-30 * lunge - 6); p.r('thigh_r', rx=18 * lunge); p.r('calf_l', rx=14 + 10 * lunge); p.r('calf_r', rx=10 + 20 * lunge)
    for side in ('l', 'r'):
        k = 1 if side == 'l' else -1
        if lunge < 0:
            arm(p, side, (0.55, -0.2, 0.8), (0.25, -0.5, 0.85), (0.2, -0.6, 0.6))
        else:
            arm(p, side, (0.30 - 0.15 * lunge, -0.7 - 0.3 * lunge, 0.45 - 0.55 * lunge), (0.2, -1, 0.1 - 0.4 * lunge), (0.1, -0.8, -0.5 * lunge))
    return p

def anim_zombi_hit(t):
    p = Pose(); u = sin(math.pi * clamp(t))
    p.r('spine_01', rx=-12 * u); p.r('spine_02', rx=-10 * u, rz=8 * u); p.r('spine_03', rx=-6 * u); p.r('head', rx=-18 * u, rz=-10 * u); p.r('neck_01', rx=-8 * u)
    p.move('pelvis', (0, 0.07 * u, -0.03 * u)); p.r('pelvis', rx=-4 * u)
    for side in ('l', 'r'):
        k = 1 if side == 'l' else -1
        arm(p, side, (0.5 + 0.4 * u, -0.1 - 0.3 * (1 - u), -0.7 + 0.1 * u), (0.4 + 0.2 * u, -0.4 * (1 - u), -0.8))
    p.r('thigh_l', rx=-6 * u); p.r('thigh_r', rx=10 * u); p.r('calf_l', rx=8 * u); p.r('calf_r', rx=8 * u)
    return p

def anim_death(t, zombi=True):
    p = Pose(); u = sm(clamp(t / 0.85))     # cau fins al 85 %, després es queda quiet
    knee = sin(math.pi * clamp(t / 0.5)) * 1.0
    p.r('Root', rx=-92 * u)
    p.move('Root', (0, 0.35 * u * 0 + 0.06 * u, 0.13 * u))
    p.r('spine_01', rx=-6 * u); p.r('head', rx=-10 * u, rz=12 * u); p.r('neck_01', rx=-6 * u)
    p.r('thigh_l', rx=-6 * u - 14 * knee, rz=4 * u); p.r('thigh_r', rx=3 * u, rz=-8 * u); p.r('calf_l', rx=10 * u + 20 * knee); p.r('calf_r', rx=12 * u)
    for side in ('l', 'r'):
        k = 1 if side == 'l' else -1
        arm(p, side, (0.4 + 0.5 * u, -0.1 - 0.4 * (1 - u), -0.85 * (1 - u)), (0.5 + 0.5 * u, -0.3 * (1 - u) + 0.1 * u, -0.8 * (1 - u)))
    return p

# --- persones
def anim_h_idle(t):
    f = 2 * math.pi * t; p = Pose()
    p.r('spine_02', rx=1 + 0.8 * sin(f)); p.r('spine_03', rx=0.8 * sin(f + 0.3)); p.r('head', rx=0.8 * sin(f + 0.8), rz=1.5 * sin(f * 0.5))
    p.move('pelvis', (0, 0, 0.003 * sin(f)))
    for side in ('l', 'r'):
        arm(p, side, (0.25, -0.04 + 0.01 * sin(f), -0.96), (0.2, -0.28, -0.9), (0.15, -0.3, -0.9))
    return p
def anim_h_walk(t, run=False):
    f = 2 * math.pi * t; p = Pose(); a = 1.0 if not run else 1.6
    p.r('spine_01', rx=(3 if not run else 12)); p.r('spine_02', rx=(2 if not run else 8), rz=-6 * sin(f) * a); p.r('spine_03', rx=2, rz=-3 * sin(f))
    p.r('head', rx=(0 if not run else -6), rz=3 * sin(f)); p.r('pelvis', rz=6 * sin(f) * a); p.move('pelvis', (0, 0, -0.03 * a + 0.02 * a * cos(2 * f)))
    tl = 26 * a * sin(f)
    p.r('thigh_l', rx=-tl); p.r('thigh_r', rx=tl)
    p.r('calf_l', rx=6 + 38 * a * max(0, sin(f + 1.5))); p.r('calf_r', rx=6 + 38 * a * max(0, sin(f + 1.5 + math.pi)))
    p.r('foot_l', rx=-6 * sin(f)); p.r('foot_r', rx=6 * sin(f))
    sw = 22 * a
    for side, sg in (('l', 1), ('r', -1)):
        sw_ = sw * sin(f) * sg
        fw = lambda y, z: (y * cos(sw_ * D2R) - z * sin(sw_ * D2R) * 0, y)
        up_y = -sin(sw_ * D2R); up_z = -cos(sw_ * D2R)
        bend = (0.25 + (0.5 if run else 0.0) + 0.25 * max(0, -sin(f) * sg))
        arm(p, side, (0.22, up_y, up_z), (0.2, up_y - bend, up_z * (1 - 0.3 * bend)), (0.15, up_y - bend, up_z * 0.9))
    return p
def anim_h_talk(t):
    f = 2 * math.pi * t; p = anim_h_idle(t)
    arm(p, 'r', (0.35, -0.4 + 0.1 * sin(f * 2), -0.75), (0.2, -0.9, 0.2 + 0.2 * sin(f * 2)), (0.2, -0.9, 0.1))
    arm(p, 'l', (0.25, -0.1, -0.95), (0.2, -0.35, -0.9), (0.15, -0.4, -0.9))
    p.r('head', rx=2 * sin(f), rz=5 * sin(f * 0.5)); p.r('spine_03', rx=2, rz=3 * sin(f * 0.5))
    return p
def anim_h_treat(t):
    f = 2 * math.pi * t; p = Pose()
    p.r('spine_01', rx=12); p.r('spine_02', rx=14); p.r('spine_03', rx=8); p.r('head', rx=8 + 2 * sin(f)); p.move('pelvis', (0, 0.05, -0.04))
    p.r('thigh_l', rx=-14); p.r('thigh_r', rx=-8); p.r('calf_l', rx=14); p.r('calf_r', rx=10)
    for side in ('l', 'r'):
        k = 1 if side == 'l' else -1
        arm(p, side, (0.2, -0.5 + 0.04 * sin(f + k), -0.85), (0.1, -0.95, -0.3 + 0.05 * sin(f * 2 + k)), (0.08, -0.95, -0.35))
    return p
def anim_h_crouch(t):
    f = 2 * math.pi * t; p = Pose()
    p.r('spine_01', rx=18); p.r('spine_02', rx=10); p.r('head', rx=-8)
    p.move('pelvis', (0, 0.12, -0.32)); p.r('pelvis', rx=6)
    p.r('thigh_l', rx=-85); p.r('thigh_r', rx=-85); p.r('calf_l', rx=120); p.r('calf_r', rx=120); p.r('foot_l', rx=-30); p.r('foot_r', rx=-30)
    arm(p, 'l', (0.2, -0.4, -0.85), (0.1, -0.9, -0.4)); arm(p, 'r', (0.2, -0.4, -0.85), (0.1, -0.9, -0.4))
    return p

exec(open(os.path.join(TREBALL, 'cv-models/anims_lib.py'), encoding='utf-8').read(), globals())

def anim_h_limp(t):
    f = 2 * math.pi * t; p = Pose()
    p.r('spine_01', rx=6, rz=0); p.r('spine_02', rx=4, ry=6 * sin(f)); p.r('head', rx=5, rz=3 * sin(f)); p.r('pelvis', rz=6 * sin(f), ry=8 * sin(f)); p.move('pelvis', (0, 0, -0.05 + 0.04 * max(0, sin(f)) * -1))
    p.r('thigh_l', rx=-18 * sin(f)); p.r('thigh_r', rx=-8 * -sin(f) - 6); p.r('calf_l', rx=6 + 24 * max(0, sin(f + 1.5))); p.r('calf_r', rx=6 + 8 * max(0, -sin(f)))
    arm(p, 'l', (0.3, 0.05, -0.95), (0.25, -0.3, -0.9), (0.2, -0.3, -0.9)); arm(p, 'r', (0.15, -0.5, -0.8), (0.0, -0.9, -0.3), (0.0, -0.9, -0.3))
    return p
def anim_h_crouch_walk(t):
    f = 2 * math.pi * t; p = Pose(); p.move('pelvis', (0, 0.1, -0.28 + 0.015 * cos(2 * f))); p.r('pelvis', rz=4 * sin(f), rx=6)
    p.r('spine_01', rx=18); p.r('spine_02', rx=10, rz=-3 * sin(f)); p.r('head', rx=-10)
    p.r('thigh_l', rx=-60 - 22 * sin(f)); p.r('thigh_r', rx=-60 + 22 * sin(f)); p.r('calf_l', rx=85 + 20 * max(0, sin(f + 1.5))); p.r('calf_r', rx=85 + 20 * max(0, sin(f + 1.5 + math.pi)))
    p.r('foot_l', rx=-20); p.r('foot_r', rx=-20)
    arm(p, 'l', (0.2, -0.4, -0.85), (0.1, -0.9, -0.4)); arm(p, 'r', (0.2, -0.4, -0.85), (0.1, -0.9, -0.4))
    return p
def anim_z_limp(t, boss=False):
    p = anim_zombi_walk(t); f = 2 * math.pi * t
    p.rel['thigh_r'] = Q(rx=-(10 * sin(f)) - 4); p.rel['calf_r'] = Q(rx=10 + 6 * max(0, sin(f)))
    p.move('pelvis', (0.02 * sin(f), 0, -0.07 - 0.03 * max(0, -sin(f)))); p.rel['pelvis'] = Q(rx=0, ry=-8 * sin(f), rz=8 * sin(f))
    return p
def anim_z_crawl(t):
    f = 2 * math.pi * t; p = Pose()
    p.r('Root', rx=84); p.move('Root', (0, 0.0, 0.20))
    p.r('spine_01', rx=-8); p.r('spine_02', rx=-12, rz=6 * sin(f)); p.r('spine_03', rx=-8); p.r('neck_01', rx=-14); p.r('head', rx=-22, rz=5 * sin(f + 1))
    p.r('thigh_l', rx=-10 + 12 * sin(f), rz=4); p.r('thigh_r', rx=-10 - 12 * sin(f), rz=-4); p.r('calf_l', rx=20 + 10 * sin(f)); p.r('calf_r', rx=20 - 10 * sin(f))
    arm(p, 'l', (0.35, -0.2 + 0.0, 0.9 * sin(f) + 0.2), (0.3, -0.3, 0.9 * sin(f) + 0.3), (0.3, -0.3, 0.5 * sin(f) + 0.2))
    arm(p, 'r', (0.35, -0.2, -0.9 * sin(f) + 0.2), (0.3, -0.3, -0.9 * sin(f) + 0.3), (0.3, -0.3, -0.5 * sin(f) + 0.2))
    return p

def pack(d, order=None):
    return [(n, v[0], v[1], v[2]) for n, v in d.items() if v is not None]

if S.get('zombi'):
    ANIMS = [('idle', 3.0, True, anim_zombi_idle), ('walk', 1.3, True, anim_zombi_walk), ('run', 0.75, True, lambda t: anim_zombi_walk(t, True)),
             ('attack', 0.9, False, anim_zombi_attack), ('death', 1.6, False, anim_death), ('hit', 0.5, False, anim_zombi_hit),
             ('limp', 1.6, True, anim_z_limp), ('crawl', 1.5, True, anim_z_crawl)] + pack(Z)
    ANIMS.append(('charge', Z['attack_charge'][0], False, Z['attack_charge'][2]))
else:
    ANIMS = [('idle', 4.0, True, anim_h_idle), ('walk', 1.1, True, anim_h_walk), ('run', 0.7, True, lambda t: anim_h_walk(t, True)),
             ('death', 1.6, False, anim_death), ('talk', 3.0, True, anim_h_talk), ('limp', 1.4, True, anim_h_limp), ('crouch_walk', 1.3, True, anim_h_crouch_walk)] + pack(H)
if S.get('zombi') == 2:   # el boss va més a poc a poc i pesat
    ANIMS = [(n, T * 1.25 if n in ('walk', 'run', 'limp') else T, lp, fn) for n, T, lp, fn in ANIMS]
    ANIMS[-1:] = ANIMS[-1:]
for _n, _T, _l, _f in ANIMS: print('ANIM', _n, _T)

if A.previsio == 'TEST':
    for nm_, p_ in [('calf_l', Pose().r('calf_l', rx=40)), ('thigh_l', Pose().r('thigh_l', rx=-30)), ('upper', Pose().r('spine_01', rx=20))]:
        out = p_.solve()
        for bn, (q, loc) in out.items():
            rig.pose.bones[bn].rotation_mode = 'QUATERNION'; rig.pose.bones[bn].rotation_quaternion = q
        bpy.context.view_layer.update()
        for bn in ('calf_l', 'foot_l', 'thigh_l', 'head'):
            pb = rig.pose.bones[bn]; rest = bones[bn]
            d = (pb.tail - pb.head).normalized(); d0 = (rest.tail_local - rest.head_local).normalized()
            print('TEST', nm_, bn, 'angle moved deg', round(math.degrees(d.angle(d0)), 1), tuple(round(x, 2) for x in d))
        for bn in out: rig.pose.bones[bn].rotation_quaternion = Quaternion()
    sys.exit(0)
FPS = 30
def build_actions():
    ad = rig.animation_data_create()
    for pb in rig.pose.bones: pb.rotation_mode = 'QUATERNION'
    for nm, T, loop, fn in ANIMS:
        act = bpy.data.actions.new(nm); ad.action = act; LASTQ = {}
        n = max(2, int(round(T * FPS)))
        for k in range(n + 1):
            tt = (k / n) if not loop else (k / n)       # fase 0..1 (el bucle tanca per sí mateix: sin(2πt))
            ph = tt
            pose = fn(ph).solve()
            for bn, (q, loc) in pose.items():
                pb = rig.pose.bones[bn]
                prev = LASTQ.get(bn)
                if prev is not None and prev.dot(q) < 0: q = Quaternion((-q.w, -q.x, -q.y, -q.z))
                LASTQ[bn] = q.copy()
                pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=k + 1)
                if bn in ('pelvis', 'Root'):
                    pb.location = loc; pb.keyframe_insert('location', frame=k + 1)
        act.use_fake_user = True
    ad.action = None
    for nm, T, loop, fn in ANIMS:
        act = bpy.data.actions[nm]; tr = ad.nla_tracks.new(); tr.name = nm
        st = tr.strips.new(nm, 1, act); st.name = nm
    bpy.context.scene.render.fps = FPS

if not A.sense_anim:
    # les animacions dels periodes (sin(2π t)) es tanquen perquè t=1 == t=0
    build_actions()
    print('· animacions', [a[0] for a in ANIMS])

if A.previsio == 'EXP':
    import rend
    for tr in rig.animation_data.nla_tracks: tr.mute = True
    pz = Pose(); arm(pz, 'l', (0.30, -1, 0.1), (0.12, -1, 0.2), (0.1, -0.8, -0.3)); arm(pz, 'r', (0.30, -1, 0.1), (0.12, -1, 0.2), (0.1, -0.8, -0.3))
    out = pz.solve()
    for bn, (q, loc) in out.items():
        rig.pose.bones[bn].rotation_mode = 'QUATERNION'; rig.pose.bones[bn].rotation_quaternion = q
    bpy.context.view_layer.update()
    for bn in ('clavicle_l','upperarm_l','lowerarm_l','hand_l','middle_01_l'):
        pb = rig.pose.bones[bn]; print('ARM2', bn, 'head', tuple(round(x,2) for x in pb.head), 'tail', tuple(round(x,2) for x in pb.tail), 'resthead', tuple(round(x,2) for x in bones[bn].head_local), 'resttail', tuple(round(x,2) for x in bones[bn].tail_local))
    print('RIGW', tuple(rig.location), tuple(rig.scale), tuple(rig.rotation_euler), 'basew', tuple(base.location), tuple(base.scale), 'parent', base.parent and base.parent.name, 'dims', tuple(round(x, 2) for x in base.dimensions))
    for bn in ('foot_l', 'head', 'pelvis'):
        print('BW', bn, tuple(round(x, 2) for x in (rig.matrix_world @ bones[bn].head_local)))
    zs = [(base.matrix_world @ v.co).z for v in base.data.vertices]; print('MESHZ', min(zs), max(zs))
    dg = bpy.context.evaluated_depsgraph_get(); ev = base.evaluated_get(dg); me = ev.to_mesh()
    rest = [v.co.copy() for v in base.data.vertices]
    for bn in ('lowerarm_l', 'hand_l', 'calf_l'):
        hr = rig.matrix_world @ bones[bn].head_local
        i = min(range(len(rest)), key=lambda k: (base.matrix_world @ rest[k] - hr).length)
        w = {base.vertex_groups[g.group].name: round(g.weight, 2) for g in base.data.vertices[i].groups}
        print('VERT', bn, 'rest', tuple(round(x, 2) for x in (base.matrix_world @ rest[i])), 'now', tuple(round(x, 2) for x in (ev.matrix_world @ me.vertices[i].co)), 'weights', w, 'mods', [m.type + ':' + str(getattr(m, 'object', None)) for m in base.modifiers])
    sys.exit(0)
    for vis in ('body', 'shirt'):
        for k_, o_ in parts.items():
            o_.hide_render = (k_ != 'body') if vis == 'body' else (k_ != 'c_elvs_crude_t-shirt_male')
        rend.render_views(os.path.join(TREBALL, 'cv-models/prev/x_') + vis, views=('three', 'front'), samples=16, res=(500, 650))
        for o in [o for o in bpy.data.objects if o.type in ('LIGHT', 'CAMERA') or o.name.startswith('Plane')]: bpy.data.objects.remove(o)
    sys.exit(0)
if A.previsio == 'TEST2':
    for tr in rig.animation_data.nla_tracks: tr.mute = True
    rig.animation_data.action = bpy.data.actions['walk']
    for fr in (1, 12, 20):
        bpy.context.scene.frame_set(fr); bpy.context.view_layer.update()
        exp = anim_zombi_walk((fr - 1) / 39.0).solve()
        for bn in ('pelvis', 'thigh_l', 'calf_l', 'foot_l', 'spine_01', 'head'):
            pb = rig.pose.bones[bn]; print('POSN', fr, bn, 'head', tuple(round(x, 2) for x in pb.head), 'rest', tuple(round(x, 2) for x in bones[bn].head_local), 'loc', tuple(round(x, 3) for x in pb.location))
        for bn in ('calf_l',):
            pb = rig.pose.bones[bn]
            print('T2', fr, bn, 'q=', tuple(round(x, 3) for x in pb.rotation_quaternion), 'exp', tuple(round(x, 3) for x in exp[bn][0]), 'n_keys', len(bpy.data.actions['walk'].fcurves) if hasattr(bpy.data.actions['walk'], 'fcurves') else '?')
    sys.exit(0)
if A.previsio and not A.sense_anim:
    import rend
    for spec in A.previsio.split(','):
        nm, fr, view = spec.split(':')
        for tr in rig.animation_data.nla_tracks: tr.mute = True
        rig.animation_data.action = bpy.data.actions[nm]
        bpy.context.scene.frame_set(int(fr)); bpy.context.view_layer.update()
        rend.render_views(os.path.join(TREBALL, 'cv-models/prev/p_%s_%s_%s') % (A.qui, nm, fr), views=(view,), samples=24, res=(600, 800))
        for o in [o for o in bpy.data.objects if o.type in ('LIGHT', 'CAMERA') or o.name.startswith('Plane')]: bpy.data.objects.remove(o)
    rig.animation_data.action = None
    for tr in rig.animation_data.nla_tracks: tr.mute = False

# ===========================================================================
#  LOD + exportació
# ===========================================================================
def triscount():
    t = 0
    for o in parts.values():
        o.data.calc_loop_triangles(); t += len(o.data.loop_triangles)
    return t

def decimate(o, ratio):
    if ratio >= 0.999: return
    md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = ratio
    while o.modifiers[0].name != 'dec':
        bpy.ops.object.modifier_move_up({'object': o}, modifier='dec') if False else None
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
        break
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_apply(modifier='dec')

def exporta(path, amb_anim=True):
    kw = dict(filepath=path, export_format='GLB', export_animations=(amb_anim and not A.sense_anim), export_animation_mode='NLA_TRACKS',
              export_apply=False, export_image_format='WEBP', export_yup=True, use_selection=False, export_cameras=False, export_lights=False,
              export_optimize_animation_size=True, export_skins=True, export_morph=False)
    try: bpy.ops.export_scene.gltf(**kw, export_image_quality=76)
    except TypeError:
        try: bpy.ops.export_scene.gltf(**kw)
        except TypeError as e: print('export err', e); kw.pop('export_morph'); bpy.ops.export_scene.gltf(**kw)
    print('EXPORT', path, os.path.getsize(path) // 1024, 'KB')

os.makedirs(A.surt, exist_ok=True)
nom_glb = {'zombi': 'zombi', 'boss': 'zombi-boss', 'corredor': 'zombi-corredor'}.get(A.qui, A.qui)
LODS = [(0, 1.0, 1.0, 1024, ()), (1, 0.38, 0.5, 512, ('teeth', 'lash')), (2, 0.10, 0.16, 256, ('teeth', 'lash', 'brows'))]
for lod, rb, rc, tex, drop in LODS:
    if str(lod) not in A.lods.split(','): continue
    if lod > 0:
        for key, o in list(parts.items()):
            if key in drop:
                bpy.data.objects.remove(o, do_unlink=True); parts.pop(key); continue
            decimate(o, rb if key == 'body' else rc if key.startswith('c_') else (0.6 if lod == 1 else 0.3) if key == 'hair' else 1.0)
            for i in imgs_of_obj(o): resize(i, tex)
    suf = '' if lod == 0 else '_lod%d' % lod
    out = os.path.join(A.surt, nom_glb + suf + '.glb')
    print('· LOD', lod, 'triangles', triscount())
    exporta(out, lod == 0)
print('FET', A.qui)
