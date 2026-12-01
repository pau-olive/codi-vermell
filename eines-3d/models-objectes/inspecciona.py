"""Blender: mira cada model baixat i imprimeix mida (m), triangles, materials i textures.
Ús: blender --background --python inspecciona.py -- <carpeta-in> <sortida.txt>
"""
import bpy, sys, os, glob, mathutils

a = sys.argv[sys.argv.index('--') + 1:]
arrel, sortida = a[0], a[1]
files = []
for d in sorted(os.listdir(arrel)):
    p = os.path.join(arrel, d)
    if d == 'ph':
        for n in sorted(os.listdir(p)):
            g = glob.glob(os.path.join(p, n, '*.gltf'))
            if g: files.append((n, g[0]))
    elif os.path.exists(os.path.join(p, 'model.glb')):
        files.append((d, os.path.join(p, 'model.glb')))

out = open(sortida, 'w', encoding='utf8')
for nom, f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.import_scene.gltf(filepath=f)
    except Exception as e:
        out.write(f'{nom} ERR {e}\n'); continue
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = 0
    mn = mathutils.Vector((1e9,) * 3); mx = mathutils.Vector((-1e9,) * 3)
    for o in meshes:
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
        for c in o.bound_box:
            w = o.matrix_world @ mathutils.Vector(c)
            mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
    d = mx - mn
    imgs = [(i.name[:18], i.size[0]) for i in bpy.data.images if i.size[0]]
    out.write(f'{nom[:10]:10} meshes={len(meshes):3} tris={tris:6} dim(x,y,z)=({d.x:.3f},{d.y:.3f},{d.z:.3f}) '
              f'mats={len(bpy.data.materials)} imgs={len(imgs)} maxtex={max([s for _, s in imgs] or [0])} '
              f'anim={len(bpy.data.actions)}\n')
    out.flush()
out.close()
