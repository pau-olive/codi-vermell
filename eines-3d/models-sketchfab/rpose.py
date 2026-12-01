import bpy,sys,math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
src,out,views=a[0],a[1],a[2].split(',')
clips=a[3].split(',') if len(a)>3 else ['none']   # clip:frame
if src.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=src)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
sc=bpy.context.scene
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
sc.render.engine='CYCLES';sc.cycles.samples=int(24);sc.cycles.use_denoising=True
try:
    pr=bpy.context.preferences.addons['cycles'].preferences;pr.compute_device_type='OPTIX';pr.get_devices()
    for d in pr.devices:d.use=True
    sc.cycles.device='GPU'
except Exception as e:print('gpu?',e)
sc.render.resolution_x,sc.render.resolution_y=int(a[4]) if len(a)>4 else 600,int(a[5]) if len(a)>5 else 800
w=bpy.data.worlds.new('w');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(0.02,0.03,0.04,1);sc.world=w
def light(n,loc,rot,e,col,size):
    L=bpy.data.lights.new(n,'AREA');L.energy=e;L.color=col;L.size=size
    o=bpy.data.objects.new(n,L);o.location=loc;o.rotation_euler=rot;sc.collection.objects.link(o)
light('top',(.3,-.8,3),(math.radians(20),0,0),260,(0.75,0.9,1.0),1.2)
light('fill',(-2,-2.5,1.2),(math.radians(80),0,math.radians(-40)),40,(1.0,0.8,0.7),1.5)
bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,0));m=bpy.data.materials.new('f');m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(0.12,0.13,0.14,1);bpy.context.active_object.data.materials.append(m)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam
t=bpy.data.objects.new('t',None);sc.collection.objects.link(t)
c=cam.constraints.new('TRACK_TO');c.target=t;c.track_axis='TRACK_NEGATIVE_Z';c.up_axis='UP_Y'
hz=float(a[6]) if len(a)>6 else 1.68
specs={'body':((2.2,-4.2,1.3),(0,0,0.9),50),'front':((0,-4.2,1.0),(0,0,0.9),50),'head':((.3,-1.0,hz+.03),(0,0,hz),85),'side':((4.2,-.5,1.0),(0,0,0.9),50),'low':((1.5,-2.2,0.3),(0,0,0.8),40),'wide':((3,-5,1.5),(0,0,0.7),38)}
for cf in clips:
    nm,fr=(cf.split(':')+['1'])[:2]
    if src.endswith('.blend'):
        if arm.animation_data:
            for tr in arm.animation_data.nla_tracks: tr.mute=(tr.name!=nm)
    else:
        cand=[a for a in bpy.data.actions if a.name==nm or a.name.endswith('|'+nm)]
        if arm.animation_data is None: arm.animation_data_create()
        for tr in arm.animation_data.nla_tracks: tr.mute=True
        arm.animation_data.action=cand[0] if cand else None
        if not cand and nm!='none': print('PRINT noaction',nm,[a.name for a in bpy.data.actions][:5])
    if nm=='none':
        for pb in arm.pose.bones: pb.location=(0,0,0); pb.rotation_quaternion=(1,0,0,0)
    sc.frame_set(int(fr)); bpy.context.view_layer.update()
    for v in views:
        loc,tg,lens=specs[v];cam.location=loc;t.location=tg;cam.data.lens=lens
        sc.render.filepath='%s_%s_%s.png'%(out,nm,v);bpy.ops.render.render(write_still=True)
