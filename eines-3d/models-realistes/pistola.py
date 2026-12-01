# Pistola semiautomàtica modelada a mà (CC0, obra pròpia). Canó cap a +Y de Blender (= -Z de glTF), mànec cap avall, origen al mànec.
import bpy, math, sys, os, bmesh
import os
# Carpeta de treball del Blender (textures, .blend i previsualitzacions). Per defecte, la del costat.
TREBALL = os.environ.get('CV_TREBALL', os.path.abspath('.'))
sys.path.insert(0, os.path.join(TREBALL, 'cv-models'))
out = sys.argv[sys.argv.index('--') + 1]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def mat(name, col, met, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = met; b.inputs['Roughness'].default_value = rough; return m
steel = mat('pistola_acer', (0.16, 0.17, 0.18), 0.95, 0.32); poly = mat('pistola_polimer', (0.035, 0.035, 0.04), 0.0, 0.55); white = mat('pistola_mira', (0.9, 0.9, 0.85), 0.0, 0.5)
parts = []
def box(name, size, loc, m, bev=0.0015, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 3; bpy.ops.object.modifier_apply(modifier='b')
    o.data.materials.append(m); parts.append(o); return o
def cyl(name, r, l, loc, m, rot=(math.pi / 2, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=l, location=loc, rotation=rot, vertices=24); o = bpy.context.active_object; o.name = name
    o.data.materials.append(m); bpy.ops.object.shade_smooth(); parts.append(o); return o
box('corredera', (0.026, 0.195, 0.032), (0, 0.065, 0.045), steel, 0.003)
box('cano', (0.016, 0.02, 0.016), (0, 0.17, 0.045), steel, 0.002)
cyl('boca', 0.0055, 0.012, (0, 0.168, 0.04), steel)
box('armadura', (0.024, 0.16, 0.026), (0, 0.045, 0.016), poly, 0.004)
box('mango', (0.03, 0.05, 0.11), (0, -0.026, -0.04), poly, 0.006, rot=(math.radians(-14), 0, 0))
box('carregador', (0.027, 0.047, 0.018), (0, -0.045, -0.103), poly, 0.003, rot=(math.radians(-14), 0, 0))
box('guarda1', (0.022, 0.006, 0.03), (0, 0.045, -0.006), poly, 0.002)
box('guarda2', (0.022, 0.06, 0.006), (0, 0.075, -0.019), poly, 0.002)
box('guarda3', (0.022, 0.006, 0.03), (0, 0.105, -0.006), poly, 0.002)
box('gallet', (0.008, 0.006, 0.022), (0, 0.062, 0.0), steel, 0.001, rot=(math.radians(15), 0, 0))
box('mira_davant', (0.004, 0.006, 0.008), (0, 0.155, 0.065), white, 0.0008)
box('mira_darrere', (0.012, 0.008, 0.007), (0, -0.018, 0.063), poly, 0.0008)
box('ranura', (0.028, 0.05, 0.004), (0, 0.04, 0.033), poly, 0.001)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join()
g = bpy.context.active_object; g.name = 'pistola'
# escala: el model fa uns 0,22 m de llarg; s'ajusta a 0,25
bb = [g.matrix_world @ v.co for v in g.data.vertices]; L = max(v.y for v in bb) - min(v.y for v in bb); k = 0.25 / L
g.scale = (k, k, k); bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.shade_smooth()
# origen al mànec (centre del mànec): ja és prop de (0,-0.026,-0.04)*k
bpy.context.scene.cursor.location = (0, -0.026 * k, -0.035 * k); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
g.location = (0, 0, 0)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, use_selection=False)
print('EXPORT', out, os.path.getsize(out) // 1024, 'KB', len(g.data.polygons), 'polys')
# previsio
import rend
g.rotation_euler = (0, 0, math.radians(-90)); bpy.context.view_layer.update()
sc = bpy.context.scene
for o in [x for x in bpy.data.objects if x is not g]: pass
g.location = (0, 0, 1.0)
rend.render_views(os.path.join(TREBALL, 'cv-models/prev/pistola'), views=('head',), samples=48, res=(900, 700))
