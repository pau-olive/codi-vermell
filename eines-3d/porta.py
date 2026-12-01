# -*- coding: utf-8 -*-
"""
===========================================================================
CODI VERMELL — la fulla de porta, modelada amb Blender
---------------------------------------------------------------------------
Les portes són l'única arquitectura que ES MOU: s'obren i es tanquen, i per
això no poden anar dins de `hospital.glb`, que té la llum cuita (una porta
oberta portaria enganxada l'ombra de quan era tancada). Van en un `.glb` a
part, sense llum cuita, i `public/hospital3d.js` en penja una còpia de cada
frontissa que ja munta `motor3d.js` (`meshPortes`). Si aquest fitxer no
arriba, es queden les caixes texturades de sempre.

    blender --background --factory-startup --python porta.py -- --surt porta.glb

EL CONTRACTE (el mateix que la caixa de `motor3d.js`, per poder-la substituir)
---------------------------------------------------------------------------
  · Coordenades DE JOC: X al llarg de la porta, Y amunt, Z el gruix.
  · L'origen és a la FRONTISSA, a terra: la fulla va de x=0 a x=AMPLE_PORTA
    i de y=0 a y=ALCADA−ALT_LLINDA, centrada en z (gruix GRUIX_FULLA). Així
    el pivot del motor la gira exactament igual que girava la caixa.
  · L'espiell és on diu `ESPIELL` de `public/textures.js` (centre a 2,0 m,
    0,5 × 1,3 m): és el mateix lloc on el motor encén el vidre quan apuntes
    la porta, i el material del vidre el posa el joc.
  · Els materials es diuen per la seva funció; els colors i l'acabat els
    posa `hospital3d.js`:
      fulla   laminat d'alta pressió (HPL), la cara de la porta
      cantell el cantell de la fulla, una mica més fosc
      xapa    inox raspallat: xapa de peus, placa d'empènyer, frontisses
      maneta  inox polit: la maneta de barra
      franja  el paracops horitzontal, del COLOR DE LA SALA
      goma    junta i topalls
      vidre   el vidre de l'espiell (el material el posa el motor)
      marc    el marc d'alumini de l'espiell
      lletra  el rètol «EMPENYEU» de la placa
===========================================================================
"""

import bpy
import bmesh
import math
import os
import sys

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(nom, per_defecte=None):
    if nom in argv:
        return argv[argv.index(nom) + 1]
    return per_defecte


RUTA_SURT = arg("--surt", "porta.glb")

# Les cotes del motor (`public/motor3d.js`, `public/colisions.js` i
# `public/textures.js`). Si en canvia una al joc, ha de canviar aquí.
AMPLE = 3.2           # AMPLE_PORTA
ALT = 3.6 - 0.5       # ALCADA − ALT_LLINDA
GRUIX = 0.16          # GRUIX_FULLA
ESP_AMPLE, ESP_ALT, ESP_Y = 0.5, 1.3, 2.0   # ESPIELL
ESP_X = AMPLE / 2

# Holgura: la fulla no toca ni el terra ni la llinda ni el brancal.
JOC = 0.012


def vb(x, y, z):
    """Coordenada de joc → Blender (Z amunt). Amb `export_yup` torna igual."""
    return (x, -z, y)


bpy.ops.wm.read_factory_settings(use_empty=True)
esc = bpy.context.scene
materials = {}


def material(nom):
    if nom not in materials:
        m = bpy.data.materials.new(nom)
        m.use_nodes = True
        materials[nom] = m
    return materials[nom]


def objecte(nom, bm, mats, suau=False):
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(material(m))
    ob = bpy.data.objects.new(nom, me)
    esc.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = suau
    return ob


def caixa(bm, x0, x1, y0, y1, z0, z1, mat=0):
    """Una caixa en coordenades de joc dins d'un bmesh."""
    vs = [bm.verts.new(vb(x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    # índex = ix*4 + iy*2 + iz
    cares = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    for c in cares:
        f = bm.faces.new([vs[i] for i in c])
        f.material_index = mat
    return vs


def bisella(ob, ample, segments=2):
    """Arrodoneix les arestes: el reflex al cantell és el que fa «objecte»."""
    md = ob.modifiers.new("bisell", "BEVEL")
    md.width = ample
    md.segments = segments
    md.limit_method = "ANGLE"
    md.angle_limit = math.radians(40)
    md.harden_normals = False
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=md.name)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    for p in ob.data.polygons:
        p.use_smooth = True
    # Normals per angle: llises als bisells, dures a les cares planes.
    try:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    except Exception:  # noqa: BLE001
        pass


x0, x1 = JOC, AMPLE - JOC
y0, y1 = JOC, ALT - JOC
g = GRUIX / 2

# ------------------------------------------------------------------ la fulla
# Un sol bloc amb el cantell bisellat. La cara i el cantell són dos
# materials: el cantell d'un HPL és la tapa de PVC, més fosca.
bm = bmesh.new()
caixa(bm, x0, x1, y0, y1, -g, g, 0)
fulla = objecte("fulla", bm, ["fulla", "cantell"])
for p in fulla.data.polygons:
    # Les cares que miren en ±X o ±Y (en Blender, ±X i ±Z) són cantell.
    n = p.normal
    p.material_index = 1 if abs(n.y) < 0.5 else 0
bisella(fulla, 0.018, 3)

# ------------------------------------------------- les peces de cada cara
# Tot el que hi ha a les dues cares es fa una vegada per cara (s = ±1).
peces = {"xapa": bmesh.new(), "franja": bmesh.new(), "goma": bmesh.new(),
         "marc": bmesh.new(), "vidre": bmesh.new(), "maneta": bmesh.new()}

for s in (-1, 1):
    zc = s * g                      # la cara
    def z(a, b):
        """De `a` a `b` metres per fora de la cara."""
        return (zc + s * a, zc + s * b) if s > 0 else (zc + s * b, zc + s * a)

    # Xapa de peus d'inox: on piquen els carros i les cadires de rodes.
    caixa(peces["xapa"], x0 + 0.04, x1 - 0.04, 0.03, 0.34, *z(0.0, 0.003))
    # Paracops: banda contínua a l'alçada del passamà de la paret, del color
    # de la sala. És el que lliga la porta amb el passadís i el que es
    # llegeix de lluny quan el cartell encara no.
    caixa(peces["franja"], x0 + 0.03, x1 - 0.03, 0.86, 1.02, *z(0.0, 0.016))
    caixa(peces["goma"], x0 + 0.03, x1 - 0.03, 0.855, 0.865, *z(0.0, 0.018))
    caixa(peces["goma"], x0 + 0.03, x1 - 0.03, 1.015, 1.025, *z(0.0, 0.018))
    # Placa d'empènyer, a l'altura de la mà i a la banda que s'obre. Només
    # a la cara de −Z: a l'altra hi ha la maneta.
    if s < 0:
        caixa(peces["xapa"], AMPLE - 0.38, AMPLE - 0.20, 1.12, 1.62, *z(0.0, 0.003))

    # L'espiell: marc d'alumini sortint i vidre ENFONSAT dins del marc (no
    # és un forat de debò —la fulla és massissa i el motor la fa servir de
    # caixa—, però amb el marc sortint i el vidre a ras de la cara, l'ull
    # hi llegeix profunditat).
    ex0, ex1 = ESP_X - ESP_AMPLE / 2, ESP_X + ESP_AMPLE / 2
    ey0, ey1 = ESP_Y - ESP_ALT / 2, ESP_Y + ESP_ALT / 2
    m = 0.045
    caixa(peces["marc"], ex0 - m, ex1 + m, ey1, ey1 + m, *z(0.0, 0.014))
    caixa(peces["marc"], ex0 - m, ex1 + m, ey0 - m, ey0, *z(0.0, 0.014))
    caixa(peces["marc"], ex0 - m, ex0, ey0, ey1, *z(0.0, 0.014))
    caixa(peces["marc"], ex1, ex1 + m, ey0, ey1, *z(0.0, 0.014))
    caixa(peces["vidre"], ex0, ex1, ey0, ey1, *z(0.0, 0.004))

# Maneta de barra en D, només per la cara de +Z (la que estira). Tub amb
# dos peus: es fa amb un cilindre doblegat per un camí.
def tub(bm, punts, r, n=10):
    import mathutils
    anells = []
    for i, p in enumerate(punts):
        a = punts[max(0, i - 1)]
        b = punts[min(len(punts) - 1, i + 1)]
        d = mathutils.Vector(b) - mathutils.Vector(a)
        d.normalize()
        ref = mathutils.Vector((0, 0, 1)) if abs(d.z) < 0.9 else mathutils.Vector((1, 0, 0))
        u = d.cross(ref).normalized()
        w = d.cross(u).normalized()
        anell = []
        for k in range(n):
            t = 2 * math.pi * k / n
            q = mathutils.Vector(p) + (u * math.cos(t) + w * math.sin(t)) * r
            anell.append(bm.verts.new(q))
        anells.append(anell)
    for a, b in zip(anells, anells[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(list(reversed(anells[0])))
    bm.faces.new(anells[-1])


hx = AMPLE - 0.29
cami = []
R = 0.06          # radi del colze
SURT = 0.07       # quant se separa de la cara
for i in range(7):
    a = (i / 6) * (math.pi / 2)
    cami.append(vb(hx, 1.62 - R + R * math.cos(a), g + SURT * math.sin(a)))
for i in range(1, 6):
    cami.append(vb(hx, 1.62 - R - (0.60 - 2 * R) * i / 6, g + SURT))
for i in range(7):
    a = (math.pi / 2) * (1 - i / 6)
    cami.append(vb(hx, 1.02 + R - R * math.cos(a), g + SURT * math.sin(a)))
tub(peces["maneta"], cami, 0.014, 12)
# Les roses on s'agafa la maneta.
for yy in (1.62, 1.02):
    caixa(peces["maneta"], hx - 0.025, hx + 0.025, yy - 0.025, yy + 0.025, g, g + 0.012)

# Frontisses: tres canons a la vora de la frontissa.
for yy in (0.35, 1.55, 2.75):
    c = []
    for k in range(9):
        c.append(vb(0.0, yy - 0.09 + 0.18 * k / 8, g + 0.004))
    tub(peces["xapa"], c, 0.018, 10)

# Topall de goma a terra (on la fulla para quan s'obre del tot).
caixa(peces["goma"], AMPLE - 0.12, AMPLE - 0.04, 0.0, JOC + 0.002, -0.03, 0.03)

obs = [fulla]
for nom, bm in peces.items():
    ob = objecte(nom, bm, [nom], suau=nom in ("maneta",))
    if nom in ("franja", "marc", "xapa"):
        bisella(ob, 0.004 if nom != "franja" else 0.007, 2)
    obs.append(ob)

# ------------------------------------------------- rètols, en català
# «EMPENYEU» a la placa (cara −Z) i «ESTIREU» damunt de la maneta (cara +Z).
for s, text, y in ((-1, "EMPENYEU", 1.37), (1, "ESTIREU", 1.74)):
    cu = bpy.data.curves.new("lletra", "FONT")
    cu.body = text
    cu.size = 0.026
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.0006
    ob = bpy.data.objects.new("lletra", cu)
    esc.collection.objects.link(ob)
    cu.materials.append(material("lletra"))
    ob.location = vb(AMPLE - 0.29, y, s * (g + (0.0045 if s < 0 else 0.0015)))
    # El text de Blender mira cap a +Z (amunt): girat 90° en X mira cap a
    # −Y de Blender, que és +Z de joc; per a l'altra cara, mitja volta més.
    ob.rotation_euler = (math.pi / 2, 0, 0 if s > 0 else math.pi)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obs.append(bpy.context.view_layer.objects.active)

# Tot el que és del mateix material, junt: una porta = sis o set crides.
print("· exportació")
for o in obs:
    o.select_set(True)
total = sum(len(o.data.polygons) for o in obs if o.type == "MESH")
opcions = {
    "filepath": os.path.abspath(RUTA_SURT),
    "export_format": "GLB",
    "use_selection": False,
    "export_apply": True,
    "export_yup": True,
    "export_normals": True,
    "export_texcoords": False,
    "export_materials": "EXPORT",
    "export_cameras": False,
    "export_lights": False,
    "export_animations": False,
    "export_extras": False,
}
conegudes = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
bpy.ops.export_scene.gltf(**{k: v for k, v in opcions.items() if k in conegudes})
print("FET: %s · %.1f KB · %d cares" % (RUTA_SURT, os.path.getsize(os.path.abspath(RUTA_SURT)) / 1024, total))
