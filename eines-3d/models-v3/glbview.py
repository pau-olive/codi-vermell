import bpy, sys, math
a = sys.argv[sys.argv.index('--')+1:]
glb, out, act, frame = a[0], a[1], a[2], int(a[3])
head_z = float(a[4]) if len(a) > 4 else 1.65
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if arm and act != 'none' and act in bpy.data.actions:
    arm[0].animation_data_create().action = bpy.data.actions[act]
    for tr in (arm[0].animation_data.nla_tracks or []): tr.mute = True
bpy.context.scene.frame_set(frame)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = True
    sc.cycles.device = 'GPU'
except Exception as e: print('gpu?', e)
sc.render.resolution_x, sc.render.resolution_y = 700, 900
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.03, 0.04, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0; sc.world = w
def light(name, kind, loc, rot, energy, color, size=1.0):
    L = bpy.data.lights.new(name, kind); L.energy = energy; L.color = color
    if kind == 'AREA': L.size = size
    o = bpy.data.objects.new(name, L); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
# luz de hospital oscuro: fluorescente frio cenital + relleno debil calido
light('top', 'AREA', (0.3, -0.8, 3.0), (math.radians(20), 0, 0), 260, (0.75, 0.9, 1.0), 1.2)
light('fill', 'AREA', (-2.0, -2.5, 1.2), (math.radians(80), 0, math.radians(-40)), 25, (1.0, 0.8, 0.7), 1.5)
bpy.ops.mesh.primitive_plane_add(size=30); m = bpy.data.materials.new('f'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.12, 0.13, 0.14, 1); bpy.context.active_object.data.materials.append(m)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
t = bpy.data.objects.new('t', None); sc.collection.objects.link(t)
c = cam.constraints.new('TRACK_TO'); c.target = t; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
specs = {'body': ((2.2, -4.2, 1.3), (0, 0, 0.9), 50), 'face': ((0.3, -1.0, head_z + 0.03), (0, 0, head_z), 85), 'bust': ((0.9, -2.2, head_z - 0.1), (0, 0, head_z - 0.25), 60)}
for v, (loc, tg, lens) in specs.items():
    cam.location = loc; t.location = tg; cam.data.lens = lens
    sc.render.filepath = out + '_' + v + '.png'; bpy.ops.render.render(write_still=True)
