# -*- coding: utf-8 -*-
"""Reskin v3 (hibrid): fotos de cap generades amb IA projectades sobre el cap MakeHuman, pell/roba amb mostres IA,
import os
# Carpeta de treball del Blender (textures, .blend i previsualitzacions). Per defecte, la del costat.
TREBALL = os.environ.get('CV_TREBALL', os.path.abspath('.'))
mapa de normals i mandibula desencaixada. Es crida des de build_v3.py (dins Blender)."""
import bpy, os, math, json
import numpy as np
from mathutils import Vector

TEXDIR = os.path.join(TREBALL, 'cv-models/tex')

def load_np(path):
    """imatge -> array HxWx3 float (fila 0 = dalt)"""
    im = bpy.data.images.load(path, check_existing=False); im.colorspace_settings.name = 'sRGB'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3].copy()
    bpy.data.images.remove(im); return a

def get_px(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(img.size[1], img.size[0], 4)
def set_px(img, a):
    img.pixels.foreach_set(a.astype(np.float32).ravel()); img.update(); img.pack()

def bilinear(a, u, v):
    h, w = a.shape[:2]
    u = np.clip(u, 0, w - 1.001); v = np.clip(v, 0, h - 1.001)
    x0 = u.astype(int); y0 = v.astype(int); fx = (u - x0)[..., None]; fy = (v - y0)[..., None]
    return (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x0 + 1] * fx * (1 - fy) + a[y0 + 1, x0] * (1 - fx) * fy + a[y0 + 1, x0 + 1] * fx * fy)

def blur(a, r):
    """desenfocament separable ràpid (caixa x3) sobre HxW o HxWxC"""
    from numpy.lib.stride_tricks import sliding_window_view as sw
    out = a
    for _ in range(3):
        k = 2 * r + 1
        pad = [(r, r), (0, 0)] + [(0, 0)] * (out.ndim - 2)
        c = np.cumsum(np.pad(out, pad, mode='edge'), axis=0); out = (c[k - 1:] - np.concatenate([np.zeros_like(c[:1]), c[:-k]])) / k
        pad = [(0, 0), (r, r)] + [(0, 0)] * (out.ndim - 2)
        c = np.cumsum(np.pad(out, pad, mode='edge'), axis=1); out = (c[:, k - 1:] - np.concatenate([np.zeros_like(c[:, :1]), c[:, :-k]], axis=1)) / k
    return out

def tile_to(a, h, w):
    """mostra -> h x w repetint-la en mosaic amb retall central (miralls als costats per ocultar costures)"""
    sh, sw_ = a.shape[:2]
    m = np.concatenate([a, a[:, ::-1]], axis=1); m = np.concatenate([m, m[::-1]], axis=0)
    ys = np.arange(h) % m.shape[0]; xs = np.arange(w) % m.shape[1]
    return m[ys][:, xs]

def fit_square(a, size):
    h, w = a.shape[:2]; s = min(h, w); y0 = (h - s) // 2; x0 = (w - s) // 2
    a = a[y0:y0 + s, x0:x0 + s]
    k = size / s
    ys = (np.arange(size) / k).astype(int); xs = (np.arange(size) / k).astype(int)
    return a[np.clip(ys, 0, s - 1)][:, np.clip(xs, 0, s - 1)]

def world_verts(o):
    return np.array([tuple(o.matrix_world @ v.co) for v in o.data.vertices])

def head_landmarks(parts):
    E = world_verts(parts['eyes']); T = world_verts(parts['teeth'])
    eye_z = float(E[:, 2].mean()); eye_x = float(np.abs(E[:, 0]).max() * 0 + (E[E[:, 0] > 0][:, 0].mean()))
    return dict(eye_z=eye_z, eye_half=eye_x, scale=eye_x / 0.0307, teeth_z=(float(T[:, 2].min()), float(T[:, 2].max())))

def make_mapper(lm_photo, wl, scale=None, jaw=0.0):
    """lm_photo: eyeL(x,y) eyeR(x,y) mouth(y) chin(y) en píxels de la foto (esq/dreta com es veu a la foto).
    Retorna f(x,y,z mon) -> (u,v) píxels."""
    scale = wl['scale'] if scale is None else scale
    ex = (lm_photo['eyeL'][0] + lm_photo['eyeR'][0]) / 2; ey = (lm_photo['eyeL'][1] + lm_photo['eyeR'][1]) / 2
    dist = abs(lm_photo['eyeR'][0] - lm_photo['eyeL'][0])
    kx = dist / (2 * wl['eye_half'])
    z_eye = wl['eye_z']; z_mouth = z_eye - 0.072 * scale; z_chin = z_eye - 0.132 * scale - jaw
    ym, yc = lm_photo['mouth'], lm_photo['chin']
    s_up = (ym - ey) / (z_eye - z_mouth)
    def f(x, y, z):
        u = ex + x * kx
        v = np.where(z >= z_eye, ey - (z - z_eye) * s_up,
              np.where(z >= z_mouth, ey + (z_eye - z) / (z_eye - z_mouth) * (ym - ey),
                       ym + (z_mouth - z) / (z_mouth - z_chin) * (yc - ym)))
        return u, v
    return f

def project_photo(base, skin_img, photo, mapper, zmin, zmax, face_only=True, feather=14):
    """projecta la foto frontal sobre la textura (UV) del cos per als triangles del cap que miren endavant (-Y)"""
    W, H = skin_img.size
    out = get_px(skin_img)[::-1, :, :3].copy()     # fila 0 = dalt
    me = base.data; me.calc_loop_triangles()
    uvl = me.uv_layers.active.data
    mw = base.matrix_world
    co = np.array([tuple(mw @ v.co) for v in me.vertices])
    acc = np.zeros((H, W, 3), np.float32); wsum = np.zeros((H, W), np.float32)
    nt = 0
    for t in me.loop_triangles:
        vi = t.vertices; p = co[list(vi)]
        if p[:, 2].min() < zmin or p[:, 2].max() > zmax: continue
        n = np.cross(p[1] - p[0], p[2] - p[0]); ln = np.linalg.norm(n)
        if ln < 1e-12: continue
        n /= ln
        # normal real de la cara (mon): endavant = -Y
        face = -n[1]
        nrm = mw.to_3x3() @ Vector(t.normal)
        face = -nrm.normalized().y
        if face < 0.12: continue
        uv = np.array([tuple(uvl[l].uv) for l in t.loops])
        px = uv[:, 0] * W; py = (1 - uv[:, 1]) * H
        x0 = int(max(0, math.floor(px.min()))); x1 = int(min(W - 1, math.ceil(px.max())))
        y0 = int(max(0, math.floor(py.min()))); y1 = int(min(H - 1, math.ceil(py.max())))
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2])
        if abs(d) < 1e-9: continue
        l0 = ((py[1] - py[2]) * (gx - px[2]) + (px[2] - px[1]) * (gy - py[2])) / d
        l1 = ((py[2] - py[0]) * (gx - px[2]) + (px[0] - px[2]) * (gy - py[2])) / d
        l2 = 1 - l0 - l1
        m = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        if not m.any(): continue
        wp = l0[m][:, None] * p[0] + l1[m][:, None] * p[1] + l2[m][:, None] * p[2]
        pu, pv = mapper(wp[:, 0], wp[:, 1], wp[:, 2])
        col = bilinear(photo, pu, pv)
        wgt = np.clip((face - 0.12) / 0.5, 0, 1)
        ys, xs = np.nonzero(m)
        acc[y0 + ys, x0 + xs] = col; wsum[y0 + ys, x0 + xs] = np.maximum(wsum[y0 + ys, x0 + xs], wgt)
        nt += 1
    # suavitza la màscara perquè la barreja amb la pell veïna no tingui cantell
    mask = np.clip(blur(wsum, 3), 0, 1) * (wsum > 0)
    # on hi ha foto pintada, ompla els forats de píxels dins de l'illa (dilatació simple)
    out = out * (1 - mask[..., None]) + acc * mask[..., None]
    print('· projecció foto: triangles', nt)
    return out

def set_td(img, a):
    set_px(img, np.concatenate([a[::-1, :, :3], np.ones(a.shape[:2] + (1,), np.float32)], -1))

def sobel_normal(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx = -gx * strength; ny = gy * strength      # (fila 0 dalt: invertim Y a l'escriure)
    nz = np.ones_like(h); n = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / n * 0.5 + 0.5, ny / n * 0.5 + 0.5, nz / n * 0.5 + 0.5], -1)

def add_normal_map(mat, arr, name, strength=1.0):
    """arr: HxWx3 (fila 0 = dalt) -> imatge no color connectada al Principled"""
    h, w = arr.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = arr[::-1]
    im.pixels.foreach_set(rgba.ravel()); im.pack()
    nt = mat.node_tree; pb = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = im
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = strength
    nt.links.new(tx.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], pb.inputs['Normal'])
    return im

def new_image_from(arr_topdown, name, srgb=True):
    h, w = arr_topdown.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = np.clip(arr_topdown[..., :3], 0, 1)[::-1]
    im.pixels.foreach_set(rgba.ravel()); im.pack(); return im

def replace_base_image(mat, new_img):
    """canvia la imatge de color base del material (i totes les còpies de nodes que la usen)"""
    nt = mat.node_tree
    pb = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    l = pb.inputs['Base Color'].links
    tx = l[0].from_node
    old = tx.image
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE' and n.image == old: n.image = new_img
    return tx

def jaw_drop(parts, wl, drop, shift_x=0.0, scale=None):
    scale = wl['scale'] if scale is None else scale
    """obre/desencaixa la mandíbula: baixa les vèrtexs per sota de la línia de la boca (cos + dents inferiors)"""
    base = parts['body']; z_eye = wl['eye_z']
    z_mouth = z_eye - 0.072 * scale; z_chin = z_eye - 0.132 * scale
    def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
    for key in ('body', 'teeth'):
        o = parts[key]; me = o.data; mw = o.matrix_world; mi = mw.inverted()
        co = np.array([tuple(mw @ v.co) for v in me.vertices])
        if key == 'body':
            front = (co[:, 1] < -0.015 * scale) & (co[:, 2] > z_chin - 0.10 * scale) & (np.abs(co[:, 0]) < 0.14 * scale) & (co[:, 2] < z_mouth + 0.004 * scale)
            # pes: 1 per sota la boca fins a la barbeta, i s'esvaeix cap al coll
            wgt = smooth((co[:, 2] - (z_chin - 0.09 * scale)) / (0.09 * scale)) * front
            # a la línia de la boca el pes cau perquè el llavi superior no es mogui
            wgt *= 1 - smooth((co[:, 2] - (z_mouth - 0.004 * scale)) / (0.008 * scale))
        else:
            tz0, tz1 = wl['teeth_z']; mid = (tz0 + tz1) / 2
            wgt = (co[:, 2] < mid + 0.001).astype(np.float32)
        # la barbeta (zona frontal) baixa tot; més endarrerida (cap a les orelles) baixa menys i giraria com a frontissa
        depth = np.clip((-co[:, 1] - 0.02 * scale) / (0.13 * scale), 0.15, 1.0)
        dz = -drop * wgt * (depth if key == 'body' else 1.0)
        dy = -0.012 * drop / 0.04 * wgt * 0   # sense avançament
        dx = shift_x * wgt
        for i, v in enumerate(me.vertices):
            if wgt[i] > 0:
                w = mi @ Vector((co[i, 0] + dx[i], co[i, 1], co[i, 2] + dz[i]))
                v.co = w
        me.update()
    print('· mandibula baixada', round(drop, 3))

def cut_below(o, zmax, rag=0.03, seed=1):
    """talla la peça per sota de zmax (amb vora esquinçada) -> pantalons curts / parracs"""
    import bmesh
    rng = np.random.RandomState(seed)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    mw = o.matrix_world
    dele = []
    for v in bm.verts:
        w = mw @ v.co
        th = zmax + rag * (math.sin(w.x * 55 + w.y * 31) * 0.5 + math.sin(w.x * 23 - w.y * 47) * 0.5)
        if w.z < th: dele.append(v)
    bmesh.ops.delete(bm, geom=dele, context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
