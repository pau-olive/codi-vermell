import bpy,sys,os
sys.path.insert(0,os.getcwd())
args=sys.argv[sys.argv.index('--')+1:]
src,out=args[0],args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
ms=[o for o in bpy.data.objects if o.type=='MESH']
tri=sum(len(o.data.polygons) for o in ms)
from mathutils import Vector
mn=Vector((1e9,)*3); mx=Vector((-1e9,)*3)
for o in ms:
    for c in o.bound_box:
        w=o.matrix_world@Vector(c)
        for i in range(3): mn[i]=min(mn[i],w[i]); mx[i]=max(mx[i],w[i])
print('FACES',tri,'BBOX',tuple(mn),tuple(mx),'ARM',[a.name for a in bpy.data.armatures],'ACT',[a.name for a in bpy.data.actions][:20])
# escala a 1.8m i peus a 0
h=mx[2]-mn[2]
import mathutils
for o in bpy.data.objects:
    if o.parent is None: o.scale*=1.8/h; 
bpy.context.view_layer.update()
mn2=min((o.matrix_world@Vector(c))[2] for o in ms for c in o.bound_box)
for o in bpy.data.objects:
    if o.parent is None: o.location.z-=mn2

def mat_tex(prefix_dir):
    import glob
    for o in ms:
        for slot in o.material_slots:
            m=slot.material; nm=(m.name if m else o.name).lower()
            key='outfit' if 'outfit' in nm or 'outfit' in o.name.lower() else 'body'
            def f(suf):
                r=[p for p in glob.glob(prefix_dir+'/*'+suf+'.png') if (('Outfit' in p)==(key=='outfit'))]
                return r[0] if r else None
            m=bpy.data.materials.new(o.name+'_m') if not m else m
            m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
            out=nt.nodes.new('ShaderNodeOutputMaterial'); b=nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0],out.inputs[0])
            bc=f('BaseColor')
            if bc:
                t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(bc); nt.links.new(t.outputs[0],b.inputs['Base Color'])
            nm_=f('Normal')
            if nm_:
                t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(nm_); t.image.colorspace_settings.name='Non-Color'
                n=nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0],n.inputs[1]); nt.links.new(n.outputs[0],b.inputs['Normal'])
            orm=f('OcclusionRoughnessMetallic')
            if orm:
                t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(orm); t.image.colorspace_settings.name='Non-Color'
                sp=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0],sp.inputs[0]); nt.links.new(sp.outputs[1],b.inputs['Roughness']); nt.links.new(sp.outputs[2],b.inputs['Metallic'])
            slot.material=m
            print('MAT',o.name,nm,bc)
if len(args)>2: mat_tex(args[2])
import rend
rend.render_views(out,views=('front','three','head'),res=(700,900),samples=32)
