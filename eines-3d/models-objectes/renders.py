"""Renders de comprovació (Blender/Cycles, llum de hospital fosc).
Ús: blender --background --factory-startup --python renders.py -- <v5-dir> <sortida-dir> [cat/id ...]
Per cada GLB: <id>_a.png (a prop, 3/4), <id>_b.png (a escala, al costat d'un humà de 1,8 m) i <id>_c.png (davant, cara +Z de glTF).
"""
import bpy, sys, os, math, glob, mathutils

a = sys.argv[sys.argv.index('--') + 1:]
V5, OUT = os.path.abspath(a[0]), os.path.abspath(a[1])
EEVEE = '--eevee' in a
sel = [x for x in a[2:] if x != '--eevee']
os.makedirs(OUT, exist_ok=True)
fitxers = []
for cat in ('objectes', 'mobiliari'):
    for f in sorted(glob.glob(os.path.join(V5, cat, '*.glb'))):
        k = cat + '/' + os.path.basename(f)[:-4]
        if not sel or k in sel:
            fitxers.append((k, f))


def escena():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if EEVEE else 'CYCLES'
    sc.cycles.samples = 32
    sc.cycles.use_denoising = True
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'OPTIX'; p.get_devices()
        for d in p.devices: d.use = (d.type != 'CPU')
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('CV> sense GPU', e)
    sc.render.resolution_x, sc.render.resolution_y = 640, 480
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.014, 0.018, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    # terra de formigó fosc
    bpy.ops.mesh.primitive_plane_add(size=14)
    t = bpy.context.object; t.name = 'terra'
    m = bpy.data.materials.new('t'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.05, 0.052, 0.055, 1); b.inputs['Roughness'].default_value = 0.6
    t.data.materials.append(m)
    return sc


def llum(cx, cz, alt, pot, col, mida):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = pot; d.color = col; d.size = mida
    o = bpy.data.objects.new('l', d); bpy.context.scene.collection.objects.link(o)
    o.location = (cx, cz, alt); o.rotation_euler = (0, 0, 0)
    return o


def humà(x):
    # maniquí de 1,8 m (cos + cap), gris mat
    m = bpy.data.materials.new('h'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.35, 0.3, 0.28, 1)
    for (r, h, z) in ((0.17, 0.75, 0.9), (0.09, 0.8, 0.4)):
        pass
    bpy.ops.mesh.primitive_cylinder_add(radius=0.2, depth=0.6, location=(x, 0, 1.25))
    bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=0.85, location=(x - 0.1, 0, 0.425))
    bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=0.85, location=(x + 0.1, 0, 0.425))
    bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11, location=(x, 0, 1.69))
    bpy.context.object.data.materials.append(m)


def cam(pos, mira, lent=40):
    c = bpy.data.cameras.new('c'); c.lens = lent
    o = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(o)
    o.location = pos
    d = mathutils.Vector(mira) - mathutils.Vector(pos)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o
    return o


for k, f in fitxers:
    nom = k.split('/')[1]
    for mode in ('a', 'b', 'c'):
        sc = escena()
        n0 = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f)
        nous = [o for o in bpy.data.objects if o not in n0 and o.type == 'MESH']
        mn = mathutils.Vector((1e9,) * 3); mx = mathutils.Vector((-1e9,) * 3)
        for o in nous:
            for c in o.bound_box:
                w = o.matrix_world @ mathutils.Vector(c)
                mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
        d = mx - mn; ctr = (mn + mx) / 2
        diag = d.length
        if mode == 'a':
            # llum freda de sostre a prop + cantó càlid feble (monitor/emergència)
            llum(ctr.x + 0.4, ctr.y - 0.3, mx.z + diag * 0.9, 110 * max(0.3, diag) ** 2 * 6, (0.85, 0.95, 1.0), diag)
            llum(ctr.x - diag, ctr.y - diag * 1.2, ctr.z, 18 * max(0.3, diag) ** 2 * 6, (1.0, 0.7, 0.5), diag)
            dist = diag * 1.55
            cam((ctr.x + dist * 0.7, ctr.y - dist * 0.8, ctr.z + diag * 0.45), (ctr.x, ctr.y, ctr.z), 45)
        elif mode == 'c':
            # davant (cara +Z de glTF = -Y de Blender), llum frontal
            llum(ctr.x, ctr.y - diag * 1.2, mx.z + diag * 0.7, 120 * max(0.3, diag) ** 2 * 6, (0.85, 0.95, 1.0), diag)
            cam((ctr.x, ctr.y - diag * 2.0, ctr.z + diag * 0.1), (ctr.x, ctr.y, ctr.z), 40)
        else:
            humà(max(0.8, d.x / 2 + 0.55))
            llum(0.5, -0.5, 2.6, 350, (0.85, 0.95, 1.0), 1.5)
            cam((0.8, -4.6, 1.3), (max(0.8, d.x / 2 + 0.55) / 2, 0, 0.9), 35)
        sc.render.filepath = os.path.join(OUT, f'{nom}_{mode}.png')
        bpy.ops.render.render(write_still=True)
    print('CV> render', k, f'{d.x:.2f}x{d.z:.2f}x{d.y:.2f}', flush=True)
