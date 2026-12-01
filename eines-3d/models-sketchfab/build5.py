# Codi Vermell v5: importa un model de Sketchfab, el normalitza (1,8 m, peus a 0), el retargeteja amb les animacions
# del contracte (esquelet game_engine de v3) i exporta GLB + LOD1/LOD2.
import bpy, sys, os, re, math, json
from mathutils import Matrix, Vector, Quaternion
import os
# Carpeta de treball del Blender (textures, .blend i previsualitzacions). Per defecte, la del costat.
TREBALL = os.environ.get('CV_TREBALL', os.path.abspath('.'))
A = sys.argv[sys.argv.index('--') + 1:]
KEY, OUT = A[0], A[1]
OPT = dict(x.split('=', 1) for x in A[2:])
ROOT = os.path.join(TREBALL, 'cv-sk')
CFG = json.load(open(ROOT + '/cfg5.json'))[KEY]

def log(*a): print('PRINT', *a, flush=True)

# ---------------------------------------------------------------- mapes de noms
SRC_BONES = ['Root','pelvis','spine_01','spine_02','spine_03','neck_01','head']
for s in 'lr':
    SRC_BONES += ['clavicle_'+s,'upperarm_'+s,'lowerarm_'+s,'hand_'+s,'thigh_'+s,'calf_'+s,'foot_'+s,'ball_'+s]
    for f in ('index','middle','ring','pinky','thumb'):
        SRC_BONES += ['%s_%02d_%s' % (f, i, s) for i in (1, 2, 3)]
FING = {'index':'Index','middle':'Mid','ring':'Ring','pinky':'Pinky','thumb':'Thumb'}
def map_cc():
    m = {'pelvis':'Hip','spine_01':'Waist','spine_02':'Spine01','spine_03':'Spine02','neck_01':'NeckTwist01','head':'Head'}
    for s, S in (('l','L'),('r','R')):
        m.update({'clavicle_'+s:S+'_Clavicle','upperarm_'+s:S+'_Upperarm','lowerarm_'+s:S+'_Forearm','hand_'+s:S+'_Hand',
                  'thigh_'+s:S+'_Thigh','calf_'+s:S+'_Calf','foot_'+s:S+'_Foot','ball_'+s:S+'_ToeBase'})
        for f, F in FING.items():
            for i in (1, 2, 3): m['%s_%02d_%s' % (f, i, s)] = '%s_%s%d' % (S, F, i)
    return m
def map_mixamo():
    m = {'pelvis':'Hips','spine_01':'Spine','spine_02':'Spine1','spine_03':'Spine2','neck_01':'Neck','head':'Head'}
    for s, S in (('l','Left'),('r','Right')):
        m.update({'clavicle_'+s:S+'Shoulder','upperarm_'+s:S+'Arm','lowerarm_'+s:S+'ForeArm','hand_'+s:S+'Hand',
                  'thigh_'+s:S+'UpLeg','calf_'+s:S+'Leg','foot_'+s:S+'Foot','ball_'+s:S+'ToeBase'})
        for f, F in FING.items():
            for i in (1, 2, 3): m['%s_%02d_%s' % (f, i, s)] = '%sHand%s%d' % (S, F if f != 'middle' else 'Middle', i)
    return m
def map_mixamo_biped():
    m = map_mixamo(); m['pelvis'] = 'Biped'; return m
def map_biped3ds():
    m = {'pelvis':'Bip001 Pelvis','spine_01':'Bip001 Spine','spine_02':'Bip001 Spine1','neck_01':'Bip001 Neck','head':'Bip001 Head'}
    for s, S in (('l','L'),('r','R')):
        m.update({'clavicle_'+s:'Bip001 %s Clavicle'%S,'upperarm_'+s:'Bip001 %s UpperArm'%S,'lowerarm_'+s:'Bip001 %s Forearm'%S,'hand_'+s:'Bip001 %s Hand'%S,
                  'thigh_'+s:'Bip001 %s Thigh'%S,'calf_'+s:'Bip001 %s Calf'%S,'foot_'+s:'Bip001 %s Foot'%S,'ball_'+s:'Bip001 %s Toe0'%S,
                  'thumb_01_'+s:'Bip001 %s Finger0'%S,'thumb_02_'+s:'Bip001 %s Finger01'%S,'index_01_'+s:'Bip001 %s Finger1'%S,'index_02_'+s:'Bip001 %s Finger11'%S})
    return m
FLAV = {'cc': map_cc, 'mixamo': map_mixamo, 'mixamo_biped': map_mixamo_biped, 'biped3ds': map_biped3ds}

def norm(n):
    n = re.sub(r'_\d+$', '', n)
    return n.replace('mixamorig:', '').replace('CC_Base_', '')

# ---------------------------------------------------------------- escena
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 24
_gp = ROOT + '/models/' + CFG['dir'] + '/scene.gltf'
_g = json.load(open(_gp)); _g.pop('animations', None)
json.dump(_g, open(ROOT + '/models/' + CFG['dir'] + '/scene_noanim.gltf', 'w'))
bpy.ops.import_scene.gltf(filepath=ROOT + '/models/' + CFG['dir'] + '/scene_noanim.gltf')
ob_all = list(bpy.data.objects)
for o in ob_all:
    if o.name == 'Icosphere': bpy.data.objects.remove(o, do_unlink=True)
_a = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if not _a:
    _d = bpy.data.armatures.new('dummy'); _o = bpy.data.objects.new('dummy', _d); sc.collection.objects.link(_o); _a = [_o]
arm = _a[0]
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.context.view_layer.update()
A0 = arm.matrix_world.copy()
# treu parents (empties del glTF) conservant transformacio mundial
for o in [arm] + meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.data.objects):
    if o.type == 'EMPTY': bpy.data.objects.remove(o, do_unlink=True)
# animacions pròpies del model fora
for o in [arm] + meshes:
    if o.animation_data: o.animation_data_clear()
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
arm.data.pose_position = 'POSE'
# shape keys fora
for o in meshes:
    if o.data.shape_keys: 
        for k in list(o.data.shape_keys.key_blocks): o.shape_key_remove(k)
# cou la pose del glTF (node rest) a la malla: el bind pose pot diferir de la pose de nodes (models Mixamo/CC d'Sketchfab)
for o in meshes:
    for md in list(o.modifiers):
        if md.type == 'ARMATURE':
            with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
                try: bpy.ops.object.modifier_apply(modifier=md.name)
                except Exception as e: log('bake err', o.name, str(e)[:80])
# meshes a descartar
drop = CFG.get('drop', [])
def matnames(o): return ' '.join((m.name if m else '') for m in o.data.materials).lower() + ' ' + o.name.lower()
for o in list(meshes):
    if any(d in matnames(o) for d in drop):
        bpy.data.objects.remove(o, do_unlink=True); meshes.remove(o)
# alçada
ign = CFG.get('hignore', ['hair', 'hawk', 'transparen', 'lash'])
zs = []; xs = []; ys = []
for o in meshes:
    if any(d in matnames(o) for d in ign): continue
    mw = o.matrix_world
    for v in o.data.vertices:
        q = mw @ v.co; zs.append(q.z); xs.append(q.x); ys.append(q.y)
zmin, zmax = min(zs), max(zs); H = zmax - zmin
cxm = (min(xs)+max(xs))/2 if CFG.get('rig') == 'auto' else 0; cym = (min(ys)+max(ys))/2 if CFG.get('rig') == 'auto' else 0
target_h = CFG.get('height', 1.8)
s = target_h / H
log('H', H, 'scale', s)
M = Matrix.Scale(s, 4)
T = Matrix.Translation((-cxm * s, -cym * s, -zmin * s))
sel = [arm] + meshes
for o in sel: o.matrix_world = T @ M @ o.matrix_world
bpy.ops.object.select_all(action='DESELECT')
for o in sel: o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# centrat en X/Y (pelvis a x=0)
bpy.context.view_layer.update()

AUTO_RIG = CFG.get('rig') == 'auto'
if AUTO_RIG:
    before_ = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ROOT + '/src/' + CFG['src'] + '.glb')
    new_ = [o for o in bpy.data.objects if o not in before_]
    newarm = [o for o in new_ if o.type == 'ARMATURE'][0]
    for o in new_:
        if o.type == 'MESH' or (o.type == 'EMPTY'): bpy.data.objects.remove(o, do_unlink=True)
    for a_ in list(bpy.data.actions): bpy.data.actions.remove(a_)
    newarm.animation_data_clear()
    newarm.parent = None; newarm.name = 'esquelet'
    sf = target_h / 1.78
    newarm.scale = (sf, sf, sf); newarm.location = (CFG.get('cx', 0), CFG.get('cy', 0), 0)
    bpy.context.view_layer.objects.active = newarm
    bpy.ops.object.select_all(action='DESELECT'); newarm.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # clatell: ajust de proporcions (pose a T/A) no es fa; pesos automatics
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    newarm.select_set(True); bpy.context.view_layer.objects.active = newarm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    bpy.data.objects.remove(arm, do_unlink=True)
    arm = newarm
    for o in meshes: log('pesos', o.name, len(o.vertex_groups))
else:
    # ---------------------------------------------------------------- reconstruccio de l'esquelet a partir de la jerarquia glTF
    import numpy as np
    gj = json.load(open(ROOT + '/models/' + CFG['dir'] + '/scene.gltf'))
    gn = gj['nodes']
    gpar = {}
    for i, n in enumerate(gn):
        for c in n.get('children', []): gpar[c] = i
    def nmat(n):
        if 'matrix' in n: return np.array(n['matrix'], dtype=float).reshape(4, 4).T
        m = np.eye(4)
        t = n.get('translation', [0, 0, 0]); q = n.get('rotation', [0, 0, 0, 1]); sc_ = n.get('scale', [1, 1, 1])
        x, y, z, w = q
        R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
        m[:3, :3] = R * np.array(sc_); m[:3, 3] = t
        return m
    W = {}
    def wmat(i):
        if i in W: return W[i]
        m = nmat(gn[i]); W[i] = (wmat(gpar[i]) @ m) if i in gpar else m
        return W[i]
    joints = gj['skins'][0]['joints']
    jset = set(joints)
    def jparent(i):
        p = gpar.get(i)
        while p is not None and p not in jset: p = gpar.get(p)
        return p
    fullM = T @ M
    IBMW = {}
    if CFG.get('ibm'):
        sk0 = gj['skins'][0]; a_ = gj['accessors'][sk0['inverseBindMatrices']]; bv_ = gj['bufferViews'][a_['bufferView']]
        buf_ = open(ROOT + '/models/' + CFG['dir'] + '/' + gj['buffers'][bv_['buffer']]['uri'], 'rb').read()
        ib_ = np.frombuffer(buf_, dtype=np.float32, count=a_['count']*16, offset=bv_.get('byteOffset', 0) + a_.get('byteOffset', 0)).reshape(-1, 4, 4).transpose(0, 2, 1)
        for k_, n_ in enumerate(sk0['joints']):
            if np.abs(ib_[k_] - np.eye(4)).max() > 1e-6: IBMW[n_] = np.linalg.inv(ib_[k_])[:3, 3]
        log('ibm joints', len(IBMW), 'de', len(sk0['joints']))
    def bpos(i):
        if i in IBMW:
            g = IBMW[i]; return fullM @ A0 @ Vector((g[0], -g[2], g[1]))
        g = wmat(i)[:3, 3]
        return fullM @ Vector((g[0], -g[2], g[1]))
    jn = {i: gn[i]['name'] for i in joints}
    flav = FLAV[CFG['flavor']]()
    n2c = {}  # nom node -> nom contracte
    for cn, tn in flav.items():
        for i in joints:
            if norm(jn[i]) == tn: n2c[i] = cn
    log('mapped', len(n2c), 'de', len(flav))
    for cn in flav:
        if cn not in n2c.values(): log('FALTA', cn)
    c2i = {cn: i for i, cn in n2c.items()}
    newarm_d = bpy.data.armatures.new('esquelet')
    newarm = bpy.data.objects.new('esquelet', newarm_d)
    sc.collection.objects.link(newarm)
    bpy.context.view_layer.objects.active = newarm
    bpy.ops.object.mode_set(mode='EDIT')
    ebs = {}
    cname = lambda i: n2c.get(i, jn[i])
    for i in joints:
        ebs[i] = newarm_d.edit_bones.new(cname(i)); ebs[i].head = bpos(i); ebs[i].tail = bpos(i) + Vector((0, 0, 0.05))
    CH = {'pelvis':'spine_01','spine_01':'spine_02','spine_02':'spine_03','spine_03':'neck_01','neck_01':'head'}
    for s_ in 'lr':
        CH.update({'clavicle_'+s_:'upperarm_'+s_,'upperarm_'+s_:'lowerarm_'+s_,'lowerarm_'+s_:'hand_'+s_,'hand_'+s_:'middle_01_'+s_,'thigh_'+s_:'calf_'+s_,'calf_'+s_:'foot_'+s_,'foot_'+s_:'ball_'+s_})
        for f in ('index','middle','ring','pinky','thumb'):
            for k in (1, 2): CH['%s_%02d_%s' % (f, k, s_)] = '%s_%02d_%s' % (f, k+1, s_)
    for i in joints:
        p = jparent(i)
        if p is not None: ebs[i].parent = ebs[p]
    for i in joints:
        e = ebs[i]; cn = n2c.get(i)
        tail = None
        if cn in CH and c2i.get(CH[cn]) is not None: tail = bpos(c2i[CH[cn]])
        elif cn == 'head': tail = e.head + Vector((0, 0, 0.12 * target_h / 1.8))
        elif cn and cn.startswith('ball_'): tail = e.head + Vector((0, -0.08 * target_h / 1.8, 0))
        elif cn and re.match(r'(index|middle|ring|pinky|thumb)_03_', cn) and e.parent is not None: tail = e.head + (e.head - e.parent.head) * 0.7
        else:
            ch = [c for c in gn[i].get('children', []) if c in jset]
            if ch: tail = bpos(ch[0])
        if tail is None or (tail - e.head).length < 0.004: 
            d = (e.head - e.parent.head) if e.parent is not None else Vector((0, 0, 1))
            if d.length < 1e-6: d = Vector((0, 0, 1))
            tail = e.head + d.normalized() * 0.03
        e.tail = tail; e.roll = 0
    r = newarm_d.edit_bones.new('Root'); r.head = (0, 0, 0); r.tail = (0, 0.2, 0); r.roll = 0
    for e in newarm_d.edit_bones:
        if e.parent is None and e.name != 'Root': e.parent = r
    bpy.ops.object.mode_set(mode='OBJECT')
    ren = {jn[i]: cname(i) for i in joints}
    for o in meshes:
        for vg in o.vertex_groups:
            if vg.name in ren: vg.name = ren[vg.name]
        o.parent = None
        for md in list(o.modifiers):
            if md.type == 'ARMATURE': o.modifiers.remove(md)
        mm = o.modifiers.new('Armature', 'ARMATURE'); mm.object = newarm
        o.parent = newarm
    bpy.data.objects.remove(arm, do_unlink=True)
    arm = newarm
    bpy.context.view_layer.update()
# ---------------------------------------------------------------- font d'animacions
srcf = ROOT + '/src/' + CFG['src'] + '.glb'
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=srcf)
new = [o for o in bpy.data.objects if o not in before]
SRC = [o for o in new if o.type == 'ARMATURE'][0]
for o in new:
    if o.type == 'MESH' or (o.type == 'EMPTY' and o is not SRC): bpy.data.objects.remove(o, do_unlink=True)
SRC.name = 'SRC'
acts = {a.name: a for a in bpy.data.actions if a.users > 0 or True}
# separa accions de la font
src_actions = [a for a in bpy.data.actions if a.name in CFG.get('clips', []) or not CFG.get('clips')]
for a_ in src_actions: a_.name = 'SRC_' + a_.name
log('clips font', [a.name for a in src_actions])
sbones = SRC.data.bones; tbones = arm.data.bones
def rot3(m): return m.to_3x3().normalized()
def dir_(b): 
    d = (b.tail_local - b.head_local); return d.normalized()
mapped = [n for n in SRC_BONES if n in tbones and n in sbones]
log('mapped final', len(mapped))
# rest relatiu del target
tl = {b.name: b.matrix_local.copy() for b in tbones}
tpar = {b.name: (b.parent.name if b.parent else None) for b in tbones}
sl = {b.name: b.matrix_local.copy() for b in sbones}
spar = {b.name: (b.parent.name if b.parent else None) for b in sbones}
# ordre jeràrquic target
order = []
def visit(b):
    order.append(b.name)
    for c in b.children: visit(c)
for b in tbones:
    if b.parent is None: visit(b)
qa = {}
for n in mapped:
    if n == 'Root': qa[n] = Matrix.Identity(3); continue
    qa[n] = dir_(tbones[n]).rotation_difference(dir_(sbones[n])).to_matrix()
sratio = (tl['pelvis'].translation.z) / (sl['pelvis'].translation.z)
log('ratio pelvis', sratio)
# prepara pose bones
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
bpy.ops.object.mode_set(mode='OBJECT')
arm.animation_data_create()
SRC.animation_data_create()
out_actions = []
for sa in src_actions:
    SRC.animation_data.action = sa
    f0, f1 = int(sa.frame_range[0]), int(sa.frame_range[1])
    na = bpy.data.actions.new(sa.name[4:]); na.use_fake_user = True
    arm.animation_data.action = na
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        sp = {n: SRC.pose.bones[n].matrix.copy() for n in mapped}
        # món src pose de tots els ossos (per natural de pelvis)
        Pw = {}
        for n in order:
            par = tpar[n]
            Pp = Pw[par] if par else Matrix.Identity(4)
            rel = (tl[par].inverted() @ tl[n]) if par else tl[n]
            if n in mapped:
                dlt = rot3(sp[n]) @ rot3(sl[n]).inverted()
                O = dlt @ qa[n] @ rot3(tl[n])
                nat = (Pp @ rel).translation
                if n == 'Root':
                    head = Vector((0, 0, 0)) + (sp[n].translation - sl[n].translation) * sratio
                elif n == 'pelvis':
                    sP = spar[n]
                    sPp = SRC.pose.bones[sP].matrix if sP else Matrix.Identity(4)
                    srel = (sl[sP].inverted() @ sl[n]) if sP else sl[n]
                    snat = (sPp @ srel).translation
                    head = nat + (sp[n].translation - snat) * sratio
                else: head = nat
                P = Matrix.Translation(head) @ O.to_4x4()
            else:
                P = Pp @ rel
            Pw[n] = P
            if n in mapped:
                basis = rel.inverted() @ Pp.inverted() @ P
                pb = arm.pose.bones[n]
                loc, q, _ = basis.decompose()
                pb.location = loc; pb.rotation_quaternion = q
                pb.keyframe_insert('location', frame=f); pb.keyframe_insert('rotation_quaternion', frame=f)
    out_actions.append(na)
log('retarget fet', len(out_actions))
SRC.animation_data_clear()
bpy.data.objects.remove(SRC, do_unlink=True)
arm.animation_data.action = None
for tr in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(tr)
for na in out_actions:
    tr = arm.animation_data.nla_tracks.new(); tr.name = na.name
    st = tr.strips.new(na.name, int(na.frame_range[0]), na); st.name = na.name

# ---------------------------------------------------------------- brutícia / sang a les textures de roba
def up(a, h, w):
    yi = np.linspace(0, a.shape[0]-1, h); y0 = np.floor(yi).astype(int); y1 = np.minimum(y0+1, a.shape[0]-1); fy = (yi-y0)[:, None]
    xi = np.linspace(0, a.shape[1]-1, w); x0 = np.floor(xi).astype(int); x1 = np.minimum(x0+1, a.shape[1]-1); fx = (xi-x0)[None, :]
    return a[y0][:, x0]*(1-fy)*(1-fx) + a[y0][:, x1]*(1-fy)*fx + a[y1][:, x0]*fy*(1-fx) + a[y1][:, x1]*fy*fx
def fbm(h, w, seed, base=6, octs=5):
    rng = np.random.default_rng(seed); n = np.zeros((h, w)); amp = 1.0; tot = 0
    for o in range(octs):
        g = rng.random((base*2**o+1, base*2**o+1)); n += up(g, h, w)*amp; tot += amp; amp *= 0.55
    return n/tot
def tint_image(im, mul, grime, gcol, blood, seed):
    if max(im.size) > 2048:
        f = 2048/max(im.size); im.scale(int(im.size[0]*f), int(im.size[1]*f))
    w, h = im.size
    px = np.empty(w*h*4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    rgb = px[..., :3]*np.array(mul, dtype=np.float32)
    if grime > 0:
        m = np.clip((fbm(h, w, seed)-0.42)*3.0, 0, 1)*grime
        # mes brutor a la part baixa (suggerim terra/arrossegament) i sutge
        rgb = rgb*(1-m[..., None]) + rgb*np.array(gcol, dtype=np.float32)*m[..., None]
    if blood > 0:
        mb = np.clip((fbm(h, w, seed+7, base=4)-0.60)*5.0, 0, 1)*blood
        rgb = rgb*(1-mb[..., None]) + np.array([0.16, 0.012, 0.01], dtype=np.float32)*mb[..., None]
    px[..., :3] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px.ravel()); im.update()
    try:
        _tp = ROOT + '/out/tint_%s_%s.png' % (KEY, re.sub(r'[^A-Za-z0-9]', '_', im.name))
        sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
        sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '8'
        im.save_render(_tp, scene=sc)
        im.filepath = _tp; im.source = 'FILE'; im.reload(); im.pack()
    except Exception as e: log('pack err', str(e)[:80])
done_imgs = set()
for k, tt in enumerate(CFG.get('tint', [])):
    for o in meshes:
        for m in o.data.materials:
            if not m or not m.use_nodes or tt['m'] not in (m.name + ' ' + o.name).lower(): continue
            bsdf = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']
            if not bsdf: continue
            inp = bsdf[0].inputs['Base Color']
            if 'flat' in tt:
                for l_ in list(m.node_tree.links):
                    if l_.to_socket.name in ('Base Color', 'Alpha', 'Specular Tint', 'Roughness'): m.node_tree.links.remove(l_)
                inp.default_value = tuple(tt['flat']) + (1.0,); bsdf[0].inputs['Alpha'].default_value = 1.0
                bsdf[0].inputs['Roughness'].default_value = tt.get('rough', 0.85)
                log('flat', m.name); continue
            if 'factor' in tt and inp.is_linked:
                # material net: Principled + difusa (x factor) + normal
                old = m; dif = inp.links[0].from_node.image
                nrm = None
                for n_ in old.node_tree.nodes:
                    if n_.type == 'TEX_IMAGE' and n_.image and n_.image.name.lower().find('normal') >= 0: nrm = n_.image
                nm_ = bpy.data.materials.new(old.name + '_v5'); nm_.use_nodes = True; nt_ = nm_.node_tree
                for n_ in list(nt_.nodes): nt_.nodes.remove(n_)
                out_ = nt_.nodes.new('ShaderNodeOutputMaterial'); bs_ = nt_.nodes.new('ShaderNodeBsdfPrincipled')
                nt_.links.new(bs_.outputs[0], out_.inputs[0]); bs_.inputs['Roughness'].default_value = tt.get('rough', 0.8)
                ti_ = nt_.nodes.new('ShaderNodeTexImage'); ti_.image = dif
                mx_ = nt_.nodes.new('ShaderNodeMixRGB'); mx_.blend_type = 'MULTIPLY'; mx_.inputs[0].default_value = 1.0
                mx_.inputs[2].default_value = tuple(tt['factor']) + (1.0,)
                nt_.links.new(ti_.outputs['Color'], mx_.inputs[1]); nt_.links.new(mx_.outputs[0], bs_.inputs['Base Color'])
                if nrm:
                    tn_ = nt_.nodes.new('ShaderNodeTexImage'); tn_.image = nrm; nrm.colorspace_settings.name = 'Non-Color'
                    nmn_ = nt_.nodes.new('ShaderNodeNormalMap'); nt_.links.new(tn_.outputs['Color'], nmn_.inputs['Color']); nt_.links.new(nmn_.outputs['Normal'], bs_.inputs['Normal'])
                for o2 in meshes:
                    for sl in o2.material_slots:
                        if sl.material is old: sl.material = nm_
                log('factor', old.name, 'nou material'); continue
            if inp.is_linked and inp.links[0].from_node.type == 'TEX_IMAGE':
                im = inp.links[0].from_node.image
                if im.name in done_imgs: continue
                done_imgs.add(im.name)
                tint_image(im, tt.get('mul', [1, 1, 1]), tt.get('grime', 0), tt.get('gcol', [0.35, 0.28, 0.2]), tt.get('blood', 0), 100+k)
                log('tint', m.name, im.name)
                for l_ in list(m.node_tree.links):
                    if l_.to_socket.name in ('Specular Tint', 'Roughness', 'Specular IOR Level'): m.node_tree.links.remove(l_)
                bsdf[0].inputs['Roughness'].default_value = tt.get('rough', 0.8)
                for n_ in list(m.node_tree.nodes):
                    if n_.type == 'TEX_IMAGE' and n_.image and 'specularGlossiness' in n_.image.name: m.node_tree.nodes.remove(n_)
            elif not inp.is_linked:
                c = list(inp.default_value); inp.default_value = (c[0]*tt.get('mul', [1, 1, 1])[0], c[1]*tt.get('mul', [1, 1, 1])[1], c[2]*tt.get('mul', [1, 1, 1])[2], 1)

# imatges d'1 canal (gris) no s'exporten be a glTF: les passem a RGBA
for m_ in bpy.data.materials:
    if not m_.use_nodes: continue
    for n_ in m_.node_tree.nodes:
        if n_.type == 'TEX_IMAGE' and n_.image and n_.image.channels < 3 and not n_.image.name.endswith('_rgb'):
            im0 = n_.image; w_, h_ = im0.size
            if w_ == 0: continue
            im1 = bpy.data.images.new(im0.name + '_rgb', w_, h_, alpha=False)
            buf_ = np.empty(w_*h_*4, dtype=np.float32); im0.pixels.foreach_get(buf_); buf_[3::4] = 1.0
            im1.pixels.foreach_set(buf_)
            _pp = ROOT + '/out/rgb_%s_%s.png' % (KEY, re.sub(r'[^A-Za-z0-9]', '_', im0.name))
            sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'; sc.render.image_settings.color_depth = '8'
            im1.save_render(_pp, scene=sc)
            im1 = bpy.data.images.load(_pp); im1.pack(); im1.name = im0.name + '_rgb'
            im1.colorspace_settings.name = im0.colorspace_settings.name
            n_.image = im1; log('gris->rgb', im0.name, im0.channels)
arm.data.pose_position = 'POSE'
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/out/%s.blend' % KEY)
log('guardat blend')
