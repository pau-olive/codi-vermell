import bpy, sys, math, os
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]
src, out = A[0], A[1]
rotz = float(A[2]) if len(A) > 2 else -90
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.name == 'Icosphere': bpy.data.objects.remove(o, do_unlink=True)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
for o in ms:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.data.objects):
    if o.type == 'EMPTY': bpy.data.objects.remove(o, do_unlink=True)
for o in ms:
    if o.data.shape_keys:
        for k in list(o.data.shape_keys.key_blocks): o.shape_key_remove(k)
def bbox():
    pts = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]
    return Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))), Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
mn, mx = bbox(); L = mx.x - mn.x
s = 0.22 / L
R = Matrix.Rotation(math.radians(rotz), 4, 'Z')
for o in ms: o.matrix_world = R @ Matrix.Scale(s, 4) @ o.matrix_world
bpy.context.view_layer.update()
mn, mx = bbox()
# origen al mànec: y = darrera + 28 % de la llargada, z = 28 % de l'alçada, x centre
org = Vector(((mn.x + mx.x) / 2, mn.y + 0.30 * (mx.y - mn.y), mn.z + 0.30 * (mx.z - mn.z)))
for o in ms: o.matrix_world = Matrix.Translation(-org) @ o.matrix_world
bpy.ops.object.select_all(action='DESELECT')
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# textures <= 1024
for im in bpy.data.images:
    if im.size[0] and max(im.size) > 1024:
        f = 1024 / max(im.size); im.scale(int(im.size[0] * f), int(im.size[1] * f))
tris = sum(len(o.data.polygons) for o in ms)
mn, mx = bbox()
print('PRINT pistola tris', tris, 'bbox', tuple(round(x, 3) for x in mn), tuple(round(x, 3) for x in mx))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=80, export_yup=True, export_animations=False, use_selection=False, export_cameras=False, export_lights=False)
print('PRINT EXPORT', out, os.path.getsize(out) // 1024, 'KB')
