import bpy, os
EYE_Z = 1.62
from mathutils import Vector
def render_views(out_prefix, views=('front','three','head'), res=(800,1000), samples=48, hide=()):
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA','LIGHT') or o.name=='Cube': bpy.data.objects.remove(o)
    meshes = [o for o in bpy.data.objects if o.type=='MESH' and o.name not in hide]
    sc.render.engine='CYCLES'; sc.cycles.samples=samples
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type='OPTIX'; pr.get_devices()
        for d in pr.devices: d.use=True
        sc.cycles.device='GPU'
    except Exception as e: print('gpu?',e)
    sc.cycles.use_denoising=True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.image_settings.file_format='PNG'
    w=bpy.data.worlds.new('w'); w.use_nodes=True
    w.node_tree.nodes['Background'].inputs[0].default_value=(0.35,0.37,0.4,1); w.node_tree.nodes['Background'].inputs[1].default_value=0.8; sc.world=w
    key=bpy.data.objects.new('key',bpy.data.lights.new('key','AREA')); key.data.energy=300; key.data.size=2.5; key.location=(1.8,-2.5,2.6); sc.collection.objects.link(key)
    key.rotation_euler=(1.0,0.0,0.55)
    fill=bpy.data.objects.new('fill',bpy.data.lights.new('fill','AREA')); fill.data.energy=120; fill.data.size=3; fill.location=(-2.5,-2,1.5); fill.rotation_euler=(1.2,0,-0.9); sc.collection.objects.link(fill)
    rim=bpy.data.objects.new('rim',bpy.data.lights.new('rim','AREA')); rim.data.energy=150; rim.data.size=2; rim.location=(0,2.5,2.5); rim.rotation_euler=(-1.0,0,0); sc.collection.objects.link(rim)
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0,0,0)); fl=bpy.context.active_object
    m=bpy.data.materials.new('f'); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(0.25,0.25,0.27,1); fl.data.materials.append(m)
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
    cam.data.lens=50
    t=bpy.data.objects.new('t',None); sc.collection.objects.link(t)
    c=cam.constraints.new('TRACK_TO'); c.target=t; c.track_axis='TRACK_NEGATIVE_Z'; c.up_axis='UP_Y'
    specs={'front':((0,-4.6,0.95),(0,0,0.9)),'three':((2.6,-3.4,1.2),(0,0,0.9)),'head':((0.25,-1.1,1.62),(0,0,1.58)),'face':((0.0,-0.75,EYE_Z+0.01),(0,0,EYE_Z)),'face3':((0.35,-0.6,EYE_Z+0.02),(0,0,EYE_Z)),'side':((4.6,0,0.95),(0,0,0.9)),'back':((0,4.6,0.95),(0,0,0.9))}
    for v in views:
        cam.location, t.location = specs[v]
        sc.render.filepath=out_prefix+'_'+v+'.png'
        bpy.ops.render.render(write_still=True)
