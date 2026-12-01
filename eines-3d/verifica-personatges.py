# Renders de verificacio (llum d'hospital fosc, Cycles/OptiX) d'una llista de GLB.
# Blender: --python verifica-personatges.py -- --llista a,b,c [--mostres 40] [--res 700x900] [--head 1.65]
# Busca <nom>.glb a CV_IN (recursiu) i deixa <nom>_body/face/bust.png a CV_OUT.
import bpy, sys, os, math, glob, time
a = sys.argv[sys.argv.index('--')+1:]
def opt(n, d): return a[a.index(n)+1] if n in a else d
noms = opt('--llista', '').split(',')
mostres = int(opt('--mostres', 40)); rx, ry = [int(x) for x in opt('--res', '700x900').split('x')]
tipus = opt('--dispositiu', 'OPTIX').upper(); denoise = '--sense-denoise' not in a
head_z = float(opt('--head', 1.65))
IN = os.environ.get('CV_IN', '.'); OUT = os.environ.get('CV_OUT', '.'); os.makedirs(OUT, exist_ok=True)
for nom in [n for n in noms if n]:
    t0 = time.time()
    f = glob.glob(os.path.join(IN, '**', nom + '.glb'), recursive=True)
    if not f: print('FALTA', nom); continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f[0])
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    acts = list(bpy.data.actions)
    act = next((x for x in acts if 'idle' in x.name.lower()), acts[0] if acts else None)
    if arm and act:
        arm[0].animation_data_create().action = act
        for tr in (arm[0].animation_data.nla_tracks or []): tr.mute = True
    sc = bpy.context.scene; sc.frame_set(1)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = mostres; sc.cycles.use_denoising = denoise
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = tipus if tipus != 'CPU' else 'NONE'; pr.get_devices()
        for d in pr.devices: d.use = (d.type == tipus)
        sc.cycles.device = 'GPU' if tipus != 'CPU' else 'CPU'
        if nom == noms[0]: print('DEVICES', [(d.name, d.type, d.use) for d in pr.devices])
    except Exception as e: print('gpu?', e)
    sc.render.resolution_x, sc.render.resolution_y = rx, ry
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.03, 0.04, 1); sc.world = w
    def light(n, loc, rot, e, col, size):
        L = bpy.data.lights.new(n, 'AREA'); L.energy = e; L.color = col; L.size = size
        o = bpy.data.objects.new(n, L); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
    light('top', (0.3, -0.8, 3.0), (math.radians(20), 0, 0), 260, (0.75, 0.9, 1.0), 1.2)
    light('fill', (-2.0, -2.5, 1.2), (math.radians(80), 0, math.radians(-40)), 25, (1.0, 0.8, 0.7), 1.5)
    bpy.ops.mesh.primitive_plane_add(size=30); m = bpy.data.materials.new('f'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.12, 0.13, 0.14, 1); bpy.context.active_object.data.materials.append(m)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    t = bpy.data.objects.new('t', None); sc.collection.objects.link(t)
    c = cam.constraints.new('TRACK_TO'); c.target = t; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    for v, (loc, tg, lens) in {'body': ((2.2, -4.2, 1.3), (0, 0, 0.9), 50), 'face': ((0.3, -1.0, head_z + 0.03), (0, 0, head_z), 85), 'bust': ((0.9, -2.2, head_z - 0.1), (0, 0, head_z - 0.25), 60)}.items():
        cam.location = loc; t.location = tg; cam.data.lens = lens
        sc.render.filepath = os.path.join(OUT, '%s_%s.png' % (nom, v)); bpy.ops.render.render(write_still=True)
    print('FET', nom, '%.1fs' % (time.time() - t0))
