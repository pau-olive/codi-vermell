import bpy, sys, os, json
import os
# Carpeta de treball del Blender (textures, .blend i previsualitzacions). Per defecte, la del costat.
TREBALL = os.environ.get('CV_TREBALL', os.path.abspath('.'))
A = sys.argv[sys.argv.index('--') + 1:]
KEY, OUTDIR, STEM = A[0], A[1], A[2]
OPT = dict(x.split('=', 1) for x in A[3:])
ROOT = os.path.join(TREBALL, 'cv-sk')
CFG = json.load(open(ROOT + '/cfg5.json'))[KEY]
def log(*a): print('PRINT', *a, flush=True)
bpy.ops.wm.open_mainfile(filepath=ROOT + '/out/%s.blend' % KEY)
os.makedirs(OUTDIR, exist_ok=True)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
meshes = lambda: [o for o in bpy.data.objects if o.type == 'MESH']
def tris(): return sum(len(o.data.loop_triangles) if (o.data.calc_loop_triangles() or True) else 0 for o in meshes())
def cap_images(big, small):
    big_imgs = set()
    for o in meshes():
        for m in o.data.materials:
            if not m or not m.use_nodes: continue
            isbig = any(k in (m.name + o.name).lower() for k in CFG.get('bigmat', ['skin', 'body', 'head', 'face']))
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image:
                    if isbig: big_imgs.add(n.image.name)
    for im in bpy.data.images:
        if im.size[0] == 0: continue
        cap = big if im.name in big_imgs else small
        mx = max(im.size)
        if mx > cap:
            f = cap / mx
            im.scale(max(4, int(im.size[0] * f)), max(4, int(im.size[1] * f)))
def decimate_to(target):
    t = tris()
    if t <= target: return
    r = target / t
    for o in meshes():
        n = len(o.data.polygons)
        if n < 300: continue
        md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = max(0.02, r * (1.0 if n > 1500 else 1.0)); md.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = o
        while o.modifiers[0].name != 'dec': bpy.ops.object.modifier_move_up(modifier='dec')
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier='dec')
def exporta(path, anim):
    kw = dict(filepath=path, export_format='GLB', export_animations=anim, export_animation_mode='NLA_TRACKS', export_apply=False,
              export_image_format='WEBP', export_yup=True, use_selection=False, export_cameras=False, export_lights=False,
              export_optimize_animation_size=True, export_skins=True, export_morph=False, export_image_quality=int(OPT.get('q', 78)))
    bpy.ops.export_scene.gltf(**kw)
    log('EXPORT', path, os.path.getsize(path) // 1024, 'KB', 'tris', tris())
LOD0 = int(OPT.get('t0', 60000)); 
decimate_to(LOD0)
cap_images(int(OPT.get('big', 2048)), int(OPT.get('small', 1024)))
exporta(OUTDIR + '/' + STEM + '.glb', True)
for lod, tg, big, small in ((1, 15000, 512, 512), (2, 4000, 256, 256)):
    decimate_to(tg); cap_images(big, small)
    # LOD sense animacions
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(tr)
    exporta(OUTDIR + '/%s_lod%d.glb' % (STEM, lod), False)
