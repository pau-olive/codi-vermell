"""Converteix els models baixats d'Internet a GLB optimitzat per al joc (Blender 4.5).

Ús:
  blender --background --factory-startup --python converteix.py -- <carpeta-in> <carpeta-sortida> <config.json> [id ...]

config.json = llista de {id, cat, src, h|long, rot, origen, drop, tris, tex, max_kb}
  id      nom del fitxer de sortida (objectes/<id>.glb o mobiliari/<id>.glb)
  cat     'objectes' | 'mobiliari'
  src     'ph/<nom>' (Poly Haven, .gltf) o '<uid>' (Sketchfab, model.glb)
  h       alçada final en metres (eix vertical)      } un dels dos: es fa una
  long    dimensió més llarga final en metres        } sola escala uniforme
  rot     [rx,ry,rz] graus, abans de mesurar (Blender: Z amunt, el davant mira a -Y = +Z a glTF)
  origen  'base' (centre XZ, terra) | 'centre' | 'base-darrere' (terra, centre X, cara del darrere)
  drop    llista de subcadenes de noms d'objecte que s'eliminen (peus de foto, plans de terra...)
  tris    màxim de triangles (decimate col·lapse)
  tex     costat màxim de textura en px (1024 per defecte)
  max_kb  pes màxim del GLB (si el passa, baixa textures a 512/256)
"""
import bpy, sys, os, json, glob, math, mathutils

a = sys.argv[sys.argv.index('--') + 1:]
ENTRADA, SORTIDA, CONF = a[0], a[1], a[2]
nomes = set(a[3:])
conf = json.load(open(CONF, encoding='utf8'))


def neteja():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def importa(src):
    if src.startswith('ph/'):
        f = glob.glob(os.path.join(ENTRADA, src, '*.gltf'))[0]
    else:
        f = glob.glob(os.path.join(ENTRADA, src + '*', 'model.glb'))[0]
    bpy.ops.import_scene.gltf(filepath=f)


def bbox(o):
    """Caixa de la malla (coordenades locals; l'objecte té transformació identitat)."""
    import numpy as np
    n = len(o.data.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    o.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    return mathutils.Vector(co.min(axis=0).tolist()), mathutils.Vector(co.max(axis=0).tolist())


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def fes(c):
    neteja()
    importa(c['src'])
    sc = bpy.context.scene
    for o in list(sc.objects):
        if any(d.lower() in o.name.lower() for d in c.get('drop', [])) and o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    ms = [o for o in sc.objects if o.type == 'MESH']
    # desfem jerarquies conservant la transformació
    for o in ms:
        for m in list(o.modifiers):
            if m.type == 'ARMATURE':
                o.modifiers.remove(m)
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(sc.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    ms = [o for o in sc.objects if o.type == 'MESH']
    if not ms:
        raise RuntimeError('sense malles')
    for o in ms:
        o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(ms) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = c['id']; o.data.name = c['id']
    # rotació correctiva
    rx, ry, rz = c.get('rot', [0, 0, 0])
    if rx or ry or rz:
        o.data.transform(mathutils.Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ').to_matrix().to_4x4())
    # retalla: queda només un tros de la malla (p. ex. una taquilla de dues) segons fracció del bbox
    rt = c.get('retalla')
    if rt:
        import bmesh
        ax = 'xyz'.index(rt['eix'])
        mn, mx = bbox(o)
        lo = mn[ax] + (mx[ax] - mn[ax]) * rt['lo']; hi = mn[ax] + (mx[ax] - mn[ax]) * rt['hi']
        bm = bmesh.new(); bm.from_mesh(o.data)
        malament = [v for v in bm.verts if not (lo <= v.co[ax] <= hi)]
        bmesh.ops.delete(bm, geom=malament, context='VERTS')
        bm.to_mesh(o.data); bm.free()
    # escala real
    mn, mx = bbox(o); d = mx - mn
    if 'h' in c:
        s = c['h'] / d.z
    else:
        s = c['long'] / max(d.x, d.y, d.z)
    o.data.transform(mathutils.Matrix.Scale(s, 4))
    # origen
    mn, mx = bbox(o)
    cx, cy, cz = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2
    org = c.get('origen', 'base')
    if org == 'base':
        off = mathutils.Vector((cx, cy, mn.z))
    elif org == 'centre':
        off = mathutils.Vector((cx, cy, cz))
    elif org == 'base-darrere':  # darrere = +Y en Blender (el davant mira a -Y)
        off = mathutils.Vector((cx, mx.y, mn.z))
    else:
        raise RuntimeError('origen?')
    o.data.transform(mathutils.Matrix.Translation(-off))
    o.location = (0, 0, 0)
    # triangles
    if tris(o) > c.get('tris', 20000):
        bpy.ops.object.mode_set(mode='OBJECT')
        # triangulem primer perquè el decimate sigui net
        md = o.modifiers.new('tri', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier=md.name)
        md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = max(0.02, c.get('tris', 20000) / tris(o))
        bpy.ops.object.modifier_apply(modifier=md.name)
    for p in o.data.polygons:
        p.use_smooth = p.use_smooth
    return o


def exporta(o, c, ruta):
    tex = c.get('tex', 1024)
    maxkb = c.get('max_kb', 1500)
    for t in (tex, 1024, 512, 256):
        if t > tex:
            continue
        for im in bpy.data.images:
            if im.size[0] and max(im.size) > t:
                k = t / max(im.size)
                im.scale(max(4, int(im.size[0] * k)), max(4, int(im.size[1] * k)))
        bpy.ops.export_scene.gltf(filepath=ruta, export_format='GLB', use_selection=False,
                                  export_image_format=c.get('img','WEBP'), export_image_quality=82,
                                  export_apply=True, export_yup=True, export_cameras=False,
                                  export_lights=False, export_animations=False)
        kb = os.path.getsize(ruta) // 1024
        if kb <= maxkb:
            return kb, t
        tex = t // 2
    return kb, t


res = []
for c in conf:
    if nomes and c['id'] not in nomes:
        continue
    try:
        o = fes(c)
        mn, mx = bbox(o)
        os.makedirs(os.path.join(SORTIDA, c['cat']), exist_ok=True)
        ruta = os.path.join(SORTIDA, c['cat'], c['id'] + '.glb')
        kb, t = exporta(o, c, ruta)
        linia = (f"OK {c['cat']}/{c['id']}: tris={tris(o)} dim=({mx.x-mn.x:.3f},{mx.z-mn.z:.3f}h,{mx.y-mn.y:.3f}) "
                 f"mats={len(o.data.materials)} {kb}KB tex<={t}")
    except Exception as e:
        linia = f"ERR {c['id']}: {e}"
    print('CV>', linia, flush=True)
    res.append(linia)
open(os.path.join(SORTIDA, 'informe.txt'), 'a', encoding='utf8').write('\n'.join(res) + '\n')
