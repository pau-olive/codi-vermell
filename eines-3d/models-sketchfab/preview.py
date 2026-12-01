import bpy,sys,math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
src,out=a[0],a[1]; views=a[2].split(',') if len(a)>2 else ['body','head']
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ms=[o for o in bpy.data.objects if o.type=='MESH' and o.name!='Icosphere']
bpy.context.view_layer.update()
def bb():
    mn=Vector((1e9,)*3);mx=Vector((-1e9,)*3)
    for o in ms:
        for c in o.bound_box:
            w=o.matrix_world@Vector(c)
            for i in range(3): mn[i]=min(mn[i],w[i]);mx[i]=max(mx[i],w[i])
    return mn,mx
mn,mx=bb(); H=mx.z-mn.z; cx=(mn.x+mx.x)/2; cy=(mn.y+mx.y)/2
print('BBOX',tuple(mn),tuple(mx),'tris',sum(len(o.data.polygons) for o in ms))
sc=bpy.context.scene
sc.render.engine='CYCLES';sc.cycles.samples=48;sc.cycles.use_denoising=True
try:
    pr=bpy.context.preferences.addons['cycles'].preferences;pr.compute_device_type='OPTIX';pr.get_devices()
    for d in pr.devices:d.use=True
    sc.cycles.device='GPU'
except Exception as e:print('gpu?',e)
sc.render.resolution_x,sc.render.resolution_y=700,900
w=bpy.data.worlds.new('w');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(0.02,0.03,0.04,1);sc.world=w
def light(n,loc,rot,e,col,size):
    L=bpy.data.lights.new(n,'AREA');L.energy=e*H*H/3.2;L.color=col;L.size=size*H/1.8
    o=bpy.data.objects.new(n,L);o.location=loc;o.rotation_euler=rot;sc.collection.objects.link(o)
k=H/1.8
light('top',(cx+.3*k,cy-.8*k,mn.z+3*k),(math.radians(20),0,0),260,(0.75,0.9,1.0),1.2)
light('fill',(cx-2*k,cy-2.5*k,mn.z+1.2*k),(math.radians(80),0,math.radians(-40)),40,(1.0,0.8,0.7),1.5)
bpy.ops.mesh.primitive_plane_add(size=30*k,location=(cx,cy,mn.z));m=bpy.data.materials.new('f');m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(0.12,0.13,0.14,1);bpy.context.active_object.data.materials.append(m)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam
t=bpy.data.objects.new('t',None);sc.collection.objects.link(t)
c=cam.constraints.new('TRACK_TO');c.target=t;c.track_axis='TRACK_NEGATIVE_Z';c.up_axis='UP_Y'
hz=mn.z+H*0.93
specs={'body':((cx+2.2*k,cy-4.2*k,mn.z+1.3*k),(cx,cy,mn.z+0.9*k),50),'head':((cx+.3*k,cy-1.0*k,hz+.03*k),(cx,cy,hz),85),'back':((cx-2.2*k,cy+4.2*k,mn.z+1.3*k),(cx,cy,mn.z+0.9*k),50),'front':((cx,cy-5*k,mn.z+0.9*k),(cx,cy,mn.z+0.9*k),50)}
for v in views:
    loc,tg,lens=specs[v];cam.location=loc;t.location=tg;cam.data.lens=lens
    sc.render.filepath=out+'_'+v+'.png';bpy.ops.render.render(write_still=True)
