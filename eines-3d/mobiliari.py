# -*- coding: utf-8 -*-
"""
===========================================================================
CODI VERMELL — el mobiliari, modelat amb Blender
---------------------------------------------------------------------------
Tot el que el joc dibuixava amb CAPSES i no és ni l'edifici ni la gent: els
mobles de `public/mobiliari.js` (peus de sèrum, monitors, carros, cadires
de rodes...), els objectes interactius de `cosObjecte()` a
`public/motor3d.js` (llit, taulell, armari, prestatgeria, pissarra...) i el
pal del cartell de cada llit de `public/llits.js`. La fulla de les portes
no és aquí: la fa `porta.py` i la vesteix `hospital3d.js`.

    blender --background --factory-startup --python mobiliari.py -- \
            --surt mobiliari.glb [--mostres 64] [--sense-llum]

QUÈ SURT D'AQUÍ
---------------
Un sol `.glb` amb UNA MALLA PER OBJECTE, i cada malla porta tantes
primitives com materials té (acer, plàstic, goma, tela...). Els noms:

  · `m_<peça>`  — les de `mobiliari.js` (`m_serum`, `m_monitor`...)
  · `o_<forma>` — les de `cosObjecte()` (`o_llit`, `o_armari`...)
  · `l_pal`, `l_bracet`, `l_casquet`, `l_llantia` — el pal del cartell

Nom amb guió baix i sense punts a posta: el `GLTFLoader` passa els noms
de node per `sanitizeNodeName()`, que es menja els punts.

EL CONTRACTE: ON ÉS L'ORIGEN
----------------------------
Cada peça ocupa EXACTAMENT el lloc que ocupava el grup de capses que
substitueix: el mateix origen (el peu a y = 0, al centre), la mateixa
orientació (de cara a +Z) i, sobretot, la mateixa PETJADA a terra. Això
últim no és estètica: el motor mesura cada moble amb `Box3` per saber on
xoca el jugador (`mesuraCos()` de `motor3d.js`), i `tests/mon.test.js`
porta les mides apuntades. Un carro que fes deu centímetres més tancaria
un pas que ara és lliure. Per això les cotes de sota surten dels fitxers
del joc i les mides de fora no es toquen.

Les quatre peces del pal (`l_*`) van CENTRADES com les
`BoxGeometry` que substitueixen, perquè el joc les posa amb la mateixa
`position.set()` de sempre i només se'n canvia la geometria.

LA LLUM
-------
Aquests objectes no són d'una sala: el mateix carro va a l'UCI i al
magatzem, i el mateix pal de cartell va a vint llits. Una llum DIRECCIONAL
cuita no hi té sentit. El que sí que es cou —amb Cycles i a la gràfica— és
l'OCLUSIÓ AMBIENTAL de cada peça amb ella mateixa i amb el terra (la fosca
sota d'un carro, entre els prestatges, a l'interior de la paperera), com a
color de vèrtex. Al joc multiplica el color del material, i la llum de la
sala la posa el motor.

ELS MATERIALS
-------------
PBR de Blender (Principled): color, rugositat, metall i emissió, que
l'exportador de glTF converteix en `MeshStandardMaterial` sense passar per
cap taula. N'hi ha dos que el joc pinta per compte seu i que aquí només
porten un nom:

  · `accent`, `accentllum` — el color de la sala de l'objecte interactiu
    (`cosObjecte(o, color)`), mat o encès.
  · les PANTALLES no hi són: el monitor i la màquina de vending deixen el
    forat, i `mobiliari.js` hi continua posant la seva pantalla amb el
    traçat de constants, que és la que parpelleja.

COORDENADES
-----------
Com a tot el projecte: es construeix en coordenades DE JOC (X dreta, Y
amunt, Z endavant) i, al final, `BASE` ho passa a Blender (x, −z, y), que
amb `export_yup` torna a arribar al joc tal qual.
===========================================================================
"""

import bpy
import bmesh
import math
import os
import sys
import time

from mathutils import Matrix, Vector

# --------------------------------------------------------------- arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(nom, per_defecte=None):
    if nom in argv:
        return argv[argv.index(nom) + 1]
    return per_defecte


RUTA_SURT = arg("--surt", "mobiliari.glb")
MOSTRES = int(arg("--mostres", "64"))
SENSE_LLUM = "--sense-llum" in argv
NOMES = arg("--nomes")  # per provar una sola peça: --nomes m_serum
MIRA = arg("--mira")    # carpeta on deixar una foto de cada peça
# L'oclusió: com de fosc pot ser un racó (0 seria negre), i fins on mira.
MINIM = float(arg("--minim", "0.42"))
ABAST = float(arg("--abast", "0.35"))

PI = math.pi
# Joc (x, y, z) → Blender (x, −z, y). És una rotació pura (determinant 1):
# no capgira cap cara.
BASE = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

# ===========================================================================
#  MATERIALS
# ===========================================================================
# nom: (color sRGB 0-255, rugositat, metall, emissió)
# La rugositat i el metall són els de debò; l'emissió, només per a les
# coses que fan llum (pilots, la bossa del sèrum a contrallum, el focus de
# quiròfan). El color és el de cada cosa, no el del rebot: el joc el fa
# servir tal qual.
MATS = {
    "acer": ((168, 178, 181), 0.32, 0.75, 0),
    "crom": ((200, 207, 210), 0.18, 0.9, 0),
    "tub": ((112, 124, 127), 0.45, 0.55, 0),
    "fosc": ((44, 52, 55), 0.55, 0.1, 0),
    "carcassa": ((214, 220, 218), 0.42, 0.0, 0),
    "plastic": ((205, 214, 212), 0.5, 0.0, 0),
    "goma": ((30, 34, 36), 0.85, 0.0, 0),
    "tela": ((58, 68, 64), 0.9, 0.0, 0),
    "tela_blava": ((52, 74, 92), 0.88, 0.0, 0),
    "escuma": ((60, 72, 70), 0.75, 0.0, 0),
    "llencol": ((236, 241, 240), 0.85, 0.0, 0),
    "matalas": ((168, 196, 204), 0.6, 0.0, 0),
    "coixi": ((214, 226, 224), 0.85, 0.0, 0),
    "manta": ((111, 141, 156), 0.9, 0.0, 0),
    "bossa": ((236, 230, 178), 0.25, 0.0, 0.25),
    "liquid": ((190, 214, 200), 0.2, 0.0, 0.15),
    "via": ((224, 232, 230), 0.3, 0.0, 0.05),
    "pilot_verd": ((93, 242, 160), 0.4, 0.0, 2.5),
    "pilot_groc": ((255, 210, 63), 0.4, 0.0, 2.5),
    "pilot_roig": ((255, 77, 94), 0.4, 0.0, 2.5),
    "pantalleta": ((70, 190, 210), 0.2, 0.0, 1.4),
    "laminat": ((122, 134, 131), 0.45, 0.0, 0),
    "laminat_clar": ((196, 204, 202), 0.42, 0.0, 0),
    "taulell": ((182, 192, 194), 0.35, 0.0, 0),
    "fusta": ((128, 102, 74), 0.55, 0.0, 0),
    "fusta_fosca": ((84, 66, 50), 0.6, 0.0, 0),
    "groc": ((224, 182, 60), 0.5, 0.0, 0.08),
    "groc_fosc": ((184, 144, 46), 0.55, 0.0, 0),
    "roig": ((184, 57, 47), 0.4, 0.0, 0.05),
    "verd_gel": ((61, 220, 151), 0.4, 0.0, 0.5),
    "verd_oxigen": ((63, 122, 92), 0.4, 0.2, 0),
    "blanc": ((233, 238, 234), 0.6, 0.0, 0),
    "paper": ((236, 239, 233), 0.9, 0.0, 0),
    "cartro": ((154, 131, 99), 0.85, 0.0, 0),
    "cinta": ((200, 180, 140), 0.5, 0.0, 0),
    "fulla": ((62, 107, 74), 0.6, 0.0, 0.03),
    "fulla_clara": ((88, 138, 90), 0.6, 0.0, 0.03),
    "terra_test": ((58, 48, 40), 0.95, 0.0, 0),
    "test": ((107, 90, 74), 0.7, 0.0, 0),
    "vidre": ((40, 58, 62), 0.05, 0.0, 0),
    "negre": ((18, 22, 24), 0.4, 0.0, 0),
    "porta": ((190, 178, 150), 0.5, 0.0, 0),
    "porta_marc": ((150, 160, 160), 0.35, 0.6, 0),
    "focus": ((255, 244, 208), 0.3, 0.0, 3.0),
    "accent": ((142, 168, 160), 0.45, 0.0, 0),
    "accentllum": ((142, 168, 160), 0.3, 0.0, 1.0),
}
# Les teles que pengen es veuen per les dues bandes.
DUES_CARES = {"tela_blava", "fulla", "fulla_clara", "llencol", "bossa"}

_materials = {}


def material(nom):
    if nom in _materials:
        return _materials[nom]
    col, rug, met, emi = MATS[nom]
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    lin = [((c / 255.0 + 0.055) / 1.055) ** 2.4 if c / 255.0 > 0.04045 else c / 255.0 / 12.92 for c in col]
    b.inputs["Base Color"].default_value = (lin[0], lin[1], lin[2], 1.0)
    b.inputs["Roughness"].default_value = rug
    b.inputs["Metallic"].default_value = met
    if emi:
        b.inputs["Emission Color"].default_value = (lin[0], lin[1], lin[2], 1.0)
        b.inputs["Emission Strength"].default_value = emi
    m.use_backface_culling = nom not in DUES_CARES
    _materials[nom] = m
    return m


# ===========================================================================
#  EL TALLER: una peça és un bmesh en coordenades de joc
# ===========================================================================

def rot(rx=0.0, ry=0.0, rz=0.0):
    """El mateix gir que `rotation.set(rx, ry, rz)` amb ordre 'YXZ' al joc."""
    return (Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
            @ Matrix.Rotation(rz, 4, "Z"))


def mou(x, y, z):
    return Matrix.Translation((x, y, z))


def escala(a, b, c):
    m = Matrix.Identity(4)
    m[0][0], m[1][1], m[2][2] = a, b, c
    return m


# Cilindre de bmesh (eix Z) → cilindre del joc (eix Y).
Z_A_Y = Matrix.Rotation(-PI / 2, 4, "X")


class Peca:
    def __init__(self, nom):
        self.nom = nom
        self.bm = bmesh.new()
        self.mats = []

    def _mat(self, nom):
        if nom not in self.mats:
            self.mats.append(nom)
        return self.mats.index(nom)

    def _acaba(self, verts, mat, bisell=0.0, angle=0.5, suau=False):
        verts = list(verts)
        cares = {f for v in verts for f in v.link_faces}
        idx = self._mat(mat)
        for f in cares:
            f.material_index = idx
            f.smooth = suau
        if bisell > 0:
            arestes = [e for e in {e for v in verts for e in v.link_edges}
                       if len(e.link_faces) == 2 and e.calc_face_angle(0) > angle]
            if arestes:
                r = bmesh.ops.bevel(self.bm, geom=arestes, offset=bisell, offset_type="OFFSET",
                                    segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
                for f in r.get("faces", []):
                    f.material_index = idx
                    f.smooth = True
        return verts

    # --- primitives -------------------------------------------------------
    def caixa(self, c, mida, mat, bisell=0.006, gir=None):
        """Capsa de mida (a, h, p) centrada a `c`, amb les arestes arrodonides."""
        m = mou(*c) @ (rot(*gir) if gir else Matrix.Identity(4)) @ escala(*mida)
        v = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)["verts"]
        b = min(bisell, min(mida) * 0.4)
        return self._acaba(v, mat, b)

    def cil(self, c, r_baix, r_dalt, h, mat, n=16, gir=None, bisell=0.004):
        """Cilindre (o con) vertical, centrat a `c`. `gir` el tomba."""
        m = mou(*c) @ (rot(*gir) if gir else Matrix.Identity(4)) @ Z_A_Y
        v = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=n,
                                  radius1=r_baix, radius2=r_dalt, depth=h, matrix=m)["verts"]
        b = min(bisell, h * 0.3, max(r_baix, r_dalt) * 0.3)
        v = self._acaba(v, mat, b, angle=0.9, suau=True)
        return v

    def esfera(self, c, radis, mat, nu=16, nv=10, gir=None):
        m = mou(*c) @ (rot(*gir) if gir else Matrix.Identity(4)) @ escala(*radis)
        v = bmesh.ops.create_uvsphere(self.bm, u_segments=nu, v_segments=nv, radius=1.0, matrix=m)["verts"]
        return self._acaba(v, mat, suau=True)

    def tor(self, c, R, r, mat, n=24, k=8, gir=None, arc=2 * PI):
        """Tor al pla XY del joc (l'eix és Z): una roda vista de costat."""
        m = mou(*c) @ (rot(*gir) if gir else Matrix.Identity(4))
        tancat = arc >= 2 * PI - 1e-6
        files = []
        npas = n if tancat else n + 1
        for i in range(npas):
            a = arc * i / n
            fila = []
            for j in range(k):
                b = 2 * PI * j / k
                rr = R + r * math.cos(b)
                p = Vector((rr * math.cos(a), rr * math.sin(a), r * math.sin(b)))
                fila.append(self.bm.verts.new(m @ p))
            files.append(fila)
        for i in range(n):
            f0, f1 = files[i], files[(i + 1) % npas] if tancat else files[i + 1]
            for j in range(k):
                self.bm.faces.new((f0[j], f1[j], f1[(j + 1) % k], f0[(j + 1) % k]))
        if not tancat:
            self.bm.faces.new(list(reversed(files[0])))
            self.bm.faces.new(files[-1])
        return self._acaba([v for f in files for v in f], mat, suau=True)

    def tub(self, punts, r, mat, n=8, tapa=True):
        """Tub que segueix una polilínia (cables, baranes, nanses)."""
        P = [Vector(p) for p in punts]
        anells = []
        for i, p in enumerate(P):
            if i == 0:
                d = P[1] - P[0]
            elif i == len(P) - 1:
                d = P[-1] - P[-2]
            else:
                d = (P[i + 1] - P[i]).normalized() + (P[i] - P[i - 1]).normalized()
            d.normalize()
            ref = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
            u = d.cross(ref).normalized()
            w = d.cross(u).normalized()
            anells.append([self.bm.verts.new(p + (u * math.cos(2 * PI * j / n) + w * math.sin(2 * PI * j / n)) * r)
                           for j in range(n)])
        for a, b in zip(anells, anells[1:]):
            for j in range(n):
                self.bm.faces.new((a[j], b[j], b[(j + 1) % n], a[(j + 1) % n]))
        if tapa:
            self.bm.faces.new(list(reversed(anells[0])))
            self.bm.faces.new(anells[-1])
        return self._acaba([v for a in anells for v in a], mat, suau=True)

    def tela(self, x0, x1, y0, y1, z, plecs, fons, mat, nx=48, ny=6):
        """Una cortina: una làmina amb plecs sinusoidals, vista per les dues bandes."""
        files = []
        for j in range(ny + 1):
            y = y0 + (y1 - y0) * j / ny
            fila = []
            for i in range(nx + 1):
                t = i / nx
                x = x0 + (x1 - x0) * t
                # Els plecs s'obren una mica cap a baix: la tela pesa.
                zz = z + math.sin(t * plecs * 2 * PI) * fons * (0.8 + 0.4 * (1 - j / ny))
                fila.append(self.bm.verts.new((x, y, zz)))
            files.append(fila)
        for j in range(ny):
            for i in range(nx):
                self.bm.faces.new((files[j][i], files[j][i + 1], files[j + 1][i + 1], files[j + 1][i]))
        return self._acaba([v for f in files for v in f], mat, suau=True)

    # --- conjunts que es repeteixen ---------------------------------------
    def rodeta(self, x, z, r=0.04, y=None, gir=0.0):
        """Roda giratòria d'hospital: forquilla d'acer i roda de goma."""
        y = r if y is None else y
        self.cil((x, y, z), r, r, 0.03, "goma", n=14, gir=(0, gir, PI / 2))
        self.cil((x, y, z), r * 0.45, r * 0.45, 0.034, "acer", n=10, gir=(0, gir, PI / 2))
        self.caixa((x, y + r * 0.9, z - 0.012), (0.045, r * 1.2, 0.03), "tub", 0.004, gir=(0, gir, 0))
        self.cil((x, y + r * 1.75, z - 0.012), 0.012, 0.012, 0.05, "acer", n=8)

    def estrella(self, R, y, potes=5, rodes=True, mat="tub", r_rod=0.035, centre=0.04):
        """Base d'estrella de cinc potes (peu de sèrum, monitor, tamboret)."""
        self.cil((0, y, 0), centre, centre * 0.8, 0.07, mat, n=16)
        for i in range(potes):
            a = 2 * PI * i / potes + 0.3
            ex, ez = math.sin(a) * R, math.cos(a) * R
            self.tub([(0, y, 0), (ex * 0.6, y - 0.01, ez * 0.6), (ex, y - 0.03, ez)], 0.016, mat, n=8)
            if rodes:
                self.rodeta(ex, ez, r_rod, gir=a)

    def nansa(self, x0, x1, y, z, sortida=0.03, r=0.007, mat="acer", vertical=False):
        """Tirador en forma de pont, de x0 a x1 (o de y0 a y1 si és vertical)."""
        if vertical:
            self.tub([(x0, y, z), (x0, y, z + sortida), (x0, x1, z + sortida), (x0, x1, z)], r, mat, n=8)
        else:
            self.tub([(x0, y, z), (x0, y, z + sortida), (x1, y, z + sortida), (x1, y, z)], r, mat, n=8)

    # --- a Blender --------------------------------------------------------
    def objecte(self):
        bmesh.ops.transform(self.bm, matrix=BASE, verts=self.bm.verts)
        bmesh.ops.recalc_face_normals(self.bm, faces=[f for f in self.bm.faces])
        me = bpy.data.meshes.new(self.nom)
        self.bm.to_mesh(me)
        self.bm.free()
        for n in self.mats:
            me.materials.append(material(n))
        ob = bpy.data.objects.new(self.nom, me)
        bpy.context.scene.collection.objects.link(ob)
        # Arestes vives on l'angle passa de 40°: les capses es veuen capses i
        # els cilindres, rodons, sense haver de decidir-ho cara per cara.
        try:
            me.set_sharp_from_angle(angle=math.radians(40))
        except Exception:  # noqa: BLE001  (Blender d'abans de la 4.1)
            pass
        return ob


# ===========================================================================
#  LES PECES DE `mobiliari.js`
# ===========================================================================
# Cada funció rep una `Peca` buida i la munta. Les cotes que importen (on
# és la pantalla, l'alçada del taulell, la petjada) són les del joc.

def serum(p):
    """Peu de sèrum: estrella de cinc rodes, pal amb collar, quatre ganxos,
    la bossa amb la cambra de degoteig, la bomba d'infusió i la via."""
    p.estrella(0.21, 0.1)
    p.cil((0, 1.0, 0), 0.014, 0.014, 1.8, "acer", n=12)
    p.cil((0, 1.12, 0), 0.022, 0.022, 0.07, "tub", n=12)
    p.cil((0.035, 1.12, 0), 0.008, 0.008, 0.05, "fosc", n=8, gir=(0, 0, PI / 2))
    p.cil((0, 1.92, 0), 0.02, 0.02, 0.04, "tub", n=12)
    for i in range(4):
        a = PI / 2 * i + PI / 4
        dx, dz = math.cos(a), math.sin(a)
        p.tub([(0, 1.92, 0), (dx * 0.09, 1.93, dz * 0.09), (dx * 0.11, 1.9, dz * 0.11),
               (dx * 0.115, 1.87, dz * 0.115)], 0.006, "acer", n=6)
    # La bossa: un coixí tou, groguenc, que és el que es veu de lluny.
    bx = 0.08
    p.esfera((bx, 1.74, 0.08), (0.065, 0.11, 0.022), "bossa", 14, 10)
    p.caixa((bx, 1.855, 0.08), (0.05, 0.02, 0.012), "plastic", 0.003)
    p.cil((bx, 1.59, 0.08), 0.013, 0.013, 0.07, "liquid", n=10)
    p.cil((bx, 1.625, 0.08), 0.008, 0.012, 0.02, "plastic", n=10)
    # La bomba d'infusió agafada al pal.
    p.caixa((0, 1.3, 0.07), (0.16, 0.2, 0.1), "carcassa", 0.012)
    p.caixa((0, 1.34, 0.121), (0.1, 0.05, 0.004), "pantalleta", 0.001)
    p.caixa((-0.035, 1.255, 0.121), (0.018, 0.018, 0.006), "pilot_verd", 0.002)
    p.caixa((0.0, 1.255, 0.121), (0.018, 0.018, 0.006), "fosc", 0.002)
    p.caixa((0.035, 1.255, 0.121), (0.018, 0.018, 0.006), "fosc", 0.002)
    p.caixa((0, 1.3, 0.012), (0.05, 0.06, 0.04), "tub", 0.005)
    # La via: baixa de la cambra, entra a la bomba i se'n va cap al llit.
    p.tub([(bx, 1.555, 0.08), (bx, 1.45, 0.09), (0.05, 1.38, 0.1), (0.04, 1.4, 0.12)], 0.0035, "via", n=6, tapa=False)
    p.tub([(-0.04, 1.22, 0.12), (-0.05, 1.05, 0.14), (-0.02, 0.85, 0.2), (0.08, 0.72, 0.23),
           (0.18, 0.78, 0.22)], 0.0035, "via", n=6, tapa=False)


def monitor(p):
    """Monitor de constants amb peu rodant. El forat de la pantalla és a
    z = +0,08: `mobiliari.js` hi posa la pantalla del traçat."""
    p.estrella(0.2, 0.09, mat="tub")
    p.cil((0, 0.66, 0), 0.026, 0.03, 1.12, "acer", n=14)
    p.caixa((0, 0.95, 0.0), (0.3, 0.025, 0.22), "tub", 0.006)   # cistella
    p.tub([(-0.15, 0.95, 0.11), (-0.15, 1.02, 0.11), (0.15, 1.02, 0.11), (0.15, 0.95, 0.11)], 0.006, "acer")
    p.caixa((0, 1.22, -0.02), (0.1, 0.06, 0.08), "fosc", 0.008)  # ròtula
    # El cos: carcassa clara amb el bisell fosc del voltant de la pantalla.
    p.caixa((0, 1.38, -0.01), (0.46, 0.36, 0.14), "carcassa", 0.03)
    p.caixa((0, 1.39, 0.06), (0.42, 0.3, 0.02), "negre", 0.008)
    p.caixa((0, 1.6, -0.03), (0.3, 0.05, 0.06), "carcassa", 0.015)
    p.tub([(-0.12, 1.56, -0.03), (-0.12, 1.62, -0.03), (0.12, 1.62, -0.03), (0.12, 1.56, -0.03)], 0.011, "fosc")
    # Els tres pilots i la roda de comandament, sota la pantalla.
    for x, m in ((-0.15, "pilot_verd"), (-0.1, "pilot_groc"), (-0.05, "pilot_roig")):
        p.caixa((x, 1.225, 0.065), (0.022, 0.022, 0.012), m, 0.004)
    p.cil((0.15, 1.225, 0.065), 0.022, 0.022, 0.016, "fosc", n=14, gir=(PI / 2, 0, 0))
    # Els cables del pacient que cauen pel costat.
    for k, dz in ((0, 0.02), (1, -0.02)):
        p.tub([(0.23, 1.32, dz), (0.27, 1.2, dz + 0.02), (0.26, 1.0, dz + 0.05), (0.21, 0.92, dz + 0.04)],
              0.005, "fosc" if k else "via", n=6, tapa=False)


def carro(p):
    """Carro de cures: safata amb vora, calaixos, prestatge, nansa d'empènyer
    i el que hi ha a sobre."""
    for dx in (-0.31, 0.31):
        for dz in (-0.19, 0.19):
            p.cil((dx, 0.5, dz), 0.017, 0.017, 0.82, "acer", n=10)
            p.rodeta(dx, dz, 0.04)
    p.caixa((0, 0.88, 0), (0.7, 0.025, 0.46), "laminat_clar", 0.006)
    for z in (-0.225, 0.225):
        p.caixa((0, 0.905, z), (0.7, 0.03, 0.012), "laminat_clar", 0.004)
    for x in (-0.345, 0.345):
        p.caixa((x, 0.905, 0), (0.012, 0.03, 0.46), "laminat_clar", 0.004)
    p.caixa((0, 0.56, 0), (0.66, 0.025, 0.42), "laminat_clar", 0.006)
    # Bloc de tres calaixos amb tirador.
    p.caixa((0.04, 0.72, 0), (0.5, 0.29, 0.4), "laminat", 0.008)
    for i, y in enumerate((0.8, 0.72, 0.64)):
        p.caixa((0.04, y, 0.203), (0.48, 0.07, 0.01), "carcassa", 0.004)
        p.nansa(-0.04, 0.12, y, 0.208, 0.015, 0.005)
    # La nansa d'empènyer, al costat de −X.
    p.tub([(-0.33, 0.88, -0.2), (-0.39, 0.98, -0.2), (-0.39, 1.06, -0.16), (-0.39, 1.06, 0.16),
           (-0.39, 0.98, 0.2), (-0.33, 0.88, 0.2)], 0.013, "acer", n=10)
    # El de sobre: una capsa de gases, dos flascons i una batea.
    p.caixa((-0.2, 0.945, -0.06), (0.16, 0.1, 0.12), "blanc", 0.01)
    p.cil((0.06, 0.96, -0.08), 0.035, 0.035, 0.13, "liquid", n=14)
    p.cil((0.06, 1.035, -0.08), 0.02, 0.02, 0.02, "fosc", n=12)
    p.cil((0.15, 0.95, -0.05), 0.03, 0.03, 0.1, "bossa", n=14)
    p.cil((0.15, 1.007, -0.05), 0.016, 0.016, 0.015, "plastic", n=10)
    p.esfera((0.2, 0.915, 0.12), (0.11, 0.025, 0.06), "acer", 16, 6)
    # La caixa de guants a la safata de baix.
    p.caixa((-0.14, 0.62, -0.05), (0.24, 0.09, 0.13), "blanc", 0.006)
    p.caixa((-0.14, 0.667, -0.05), (0.08, 0.004, 0.05), "tela_blava", 0.001)


def cadiraRodes(p):
    """Cadira de rodes: rodes grans de radis, seient i respatller de lona,
    reposabraços, reposapeus i les dues rodetes del davant."""
    for s in (-1, 1):
        x = s * 0.3
        p.tor((x, 0.29, -0.02), 0.27, 0.022, "goma", n=36, k=8, gir=(0, PI / 2, 0))
        p.tor((x - s * 0.02, 0.29, -0.02), 0.245, 0.007, "acer", n=32, k=6, gir=(0, PI / 2, 0))
        p.cil((x, 0.29, -0.02), 0.035, 0.035, 0.05, "acer", n=12, gir=(0, 0, PI / 2))
        for i in range(8):
            a = PI / 4 * i
            p.tub([(x, 0.29, -0.02), (x, 0.29 + math.sin(a) * 0.26, -0.02 + math.cos(a) * 0.26)],
                  0.003, "crom", n=5, tapa=False)
        fx = s * 0.225
        # Bastidor: el tub de l'eix al respatller i a la nansa.
        p.tub([(fx, 0.25, 0.32), (fx, 0.5, 0.25), (fx, 0.5, -0.2), (fx, 0.98, -0.25), (fx, 1.0, -0.27)],
              0.014, "tub", n=10)
        p.cil((fx, 1.0, -0.3), 0.019, 0.019, 0.1, "goma", n=10, gir=(PI / 2, 0, 0))
        p.tub([(fx, 0.5, -0.12), (fx, 0.7, -0.14), (fx, 0.7, 0.18), (fx, 0.5, 0.2)], 0.012, "tub", n=8)
        p.caixa((fx, 0.715, 0.02), (0.05, 0.03, 0.28), "goma", 0.01)
        # Rodeta del davant i reposapeus.
        p.rodeta(s * 0.21, 0.3, 0.055)
        p.tub([(fx, 0.5, 0.2), (fx, 0.18, 0.3)], 0.012, "tub", n=8)
        p.caixa((s * 0.12, 0.17, 0.33), (0.16, 0.014, 0.12), "fosc", 0.004, gir=(0.15, 0, 0))
    p.caixa((0, 0.5, 0.02), (0.44, 0.04, 0.42), "tela", 0.015)
    p.caixa((0, 0.75, -0.215), (0.44, 0.45, 0.025), "tela", 0.01, gir=(-0.1, 0, 0))
    p.tub([(-0.225, 0.47, 0.0), (0.225, 0.47, 0.0)], 0.01, "tub", n=8)


def tamboret(p):
    """Tamboret de quiròfan: seient encoixinat, columna de gas i estrella."""
    p.estrella(0.2, 0.07, mat="crom", r_rod=0.03)
    p.cil((0, 0.25, 0), 0.03, 0.03, 0.32, "fosc", n=14)
    p.cil((0, 0.44, 0), 0.02, 0.02, 0.12, "crom", n=12)
    p.cil((0, 0.5, 0), 0.09, 0.12, 0.03, "fosc", n=20)
    p.cil((0, 0.56, 0), 0.19, 0.19, 0.07, "escuma", n=28, bisell=0.025)
    p.tor((0, 0.15, 0), 0.17, 0.008, "crom", n=28, k=6, gir=(PI / 2, 0, 0))
    for i in range(3):
        a = 2 * PI * i / 3
        p.tub([(math.sin(a) * 0.03, 0.2, math.cos(a) * 0.03), (math.sin(a) * 0.17, 0.15, math.cos(a) * 0.17)],
              0.006, "crom", n=6)


def tauleta(p):
    """Tauleta de nit d'hospital: calaix, porta, sobre amb vora i el got."""
    p.caixa((0, 0.08, 0), (0.42, 0.06, 0.42), "fosc", 0.01)
    for dx in (-0.17, 0.17):
        for dz in (-0.17, 0.17):
            p.rodeta(dx, dz, 0.03)
    p.caixa((0, 0.42, 0), (0.44, 0.6, 0.44), "laminat", 0.015)
    p.caixa((0, 0.62, 0.222), (0.4, 0.14, 0.012), "laminat_clar", 0.004)
    p.caixa((0, 0.33, 0.222), (0.4, 0.38, 0.012), "laminat_clar", 0.004)
    p.nansa(-0.08, 0.08, 0.66, 0.229, 0.015, 0.005)
    p.nansa(0.15, 0.24, 0.42, 0.229, 0.015, 0.005, vertical=True)
    p.caixa((0, 0.74, 0), (0.46, 0.04, 0.46), "plastic", 0.012)
    for z in (-0.225, 0.225):
        p.caixa((0, 0.77, z), (0.46, 0.025, 0.012), "plastic", 0.004)
    p.cil((0.1, 0.81, 0.05), 0.03, 0.035, 0.1, "liquid", n=14)
    p.caixa((-0.1, 0.77, -0.05), (0.14, 0.02, 0.2), "paper", 0.003, gir=(0, 0.2, 0))


def cadira_peca(p):
    """Cadira de sala d'espera: closca d'una peça, braços i pota de tub."""
    for dx in (-0.2, 0.2):
        p.tub([(dx, 0.0, 0.2), (dx, 0.40, 0.2), (dx, 0.40, -0.18), (dx, 0.0, -0.18)], 0.014, "tub", n=10)
        p.cil((dx, 0.01, 0.2), 0.018, 0.018, 0.02, "goma", n=10)
        p.cil((dx, 0.01, -0.18), 0.018, 0.018, 0.02, "goma", n=10)
        # Braç: tub i coixinet.
        p.tub([(dx * 1.25, 0.42, 0.18), (dx * 1.25, 0.62, 0.17), (dx * 1.25, 0.64, -0.15), (dx * 1.25, 0.6, -0.2)],
              0.012, "tub", n=8)
        p.caixa((dx * 1.25, 0.645, 0.01), (0.05, 0.025, 0.3), "goma", 0.01)
    p.tub([(-0.25, 0.42, 0.18), (0.25, 0.42, 0.18)], 0.012, "tub", n=8)
    # Seient i respatller, encoixinats i una mica emmotllats.
    p.caixa((0, 0.43, 0.01), (0.46, 0.07, 0.44), "tela", 0.03)
    p.caixa((0, 0.7, -0.215), (0.46, 0.46, 0.07), "tela", 0.03, gir=(-0.12, 0, 0))
    p.caixa((0, 0.5, -0.2), (0.3, 0.12, 0.03), "tub", 0.01, gir=(-0.12, 0, 0))


def paperera(p):
    p.cil((0, 0.255, 0), 0.15, 0.17, 0.49, "laminat", n=24, bisell=0.01)
    p.cil((0, 0.51, 0), 0.18, 0.18, 0.025, "carcassa", n=24, bisell=0.008)
    p.cil((0, 0.53, -0.01), 0.17, 0.16, 0.02, "carcassa", n=24, bisell=0.006, gir=(-0.04, 0, 0))
    p.tor((0, 0.495, 0), 0.165, 0.008, "goma", n=28, k=6, gir=(PI / 2, 0, 0))
    p.caixa((0, 0.03, 0.15), (0.14, 0.02, 0.05), "acer", 0.006)
    p.caixa((0, 0.02, 0), (0.3, 0.04, 0.3), "fosc", 0.01)


def punxants(p):
    p.caixa((0, 0.165, 0), (0.26, 0.33, 0.26), "groc", 0.02)
    p.caixa((0, 0.355, 0), (0.28, 0.05, 0.28), "roig", 0.012)
    p.caixa((0, 0.385, 0.03), (0.12, 0.012, 0.08), "negre", 0.004)
    p.caixa((0, 0.2, 0.131), (0.16, 0.1, 0.004), "blanc", 0.002)
    p.caixa((0.15, 0.25, 0), (0.02, 0.06, 0.12), "roig", 0.004)


def fregona(p):
    p.caixa((0, 0.17, 0), (0.42, 0.28, 0.32), "groc", 0.03)
    p.caixa((0, 0.3, 0), (0.38, 0.02, 0.28), "liquid", 0.004)
    p.caixa((0, 0.42, 0.06), (0.22, 0.22, 0.24), "groc_fosc", 0.02)
    p.cil((0, 0.53, 0.06), 0.012, 0.012, 0.2, "acer", n=8, gir=(0, 0, PI / 2))
    p.tub([(-0.16, 0.3, 0.17), (-0.16, 0.62, 0.17), (0.16, 0.62, 0.17), (0.16, 0.3, 0.17)], 0.01, "acer")
    for dx in (-0.16, 0.16):
        for dz in (-0.12, 0.12):
            p.rodeta(dx, dz, 0.03)
    # El pal, recolzat, i el cap de fils.
    p.cil((0.12, 0.95, -0.1), 0.014, 0.014, 1.4, "fusta", n=10, gir=(0.22, 0, -0.1))
    p.esfera((0.03, 0.32, -0.21), (0.1, 0.06, 0.08), "blanc", 12, 8)
    for i in range(10):
        a = 2 * PI * i / 10
        p.tub([(0.03 + math.cos(a) * 0.05, 0.32, -0.21 + math.sin(a) * 0.04),
               (0.03 + math.cos(a) * 0.1, 0.26, -0.21 + math.sin(a) * 0.08)], 0.012, "blanc", n=5)


def senyalTerra(p):
    """El triangle groc de terra moll: dues planxes que es toquen dalt, amb
    el pictograma negre a cada cara i la nansa per portar-lo."""
    for s in (1, -1):
        # Gir cap a dins: la part de dalt de cada planxa va cap al mig.
        g = (-s * 0.22, 0, 0)
        m = mou(0, 0.3, s * 0.07) @ rot(*g)
        p.caixa((0, 0.3, s * 0.07), (0.34, 0.6, 0.015), "groc", 0.012, gir=g)
        cara = lambda y, z=0.0: tuple(m @ Vector((0, y, s * (0.0085 + z))))
        p.caixa(cara(0.06), (0.2, 0.2, 0.004), "negre", 0.002, gir=g)
        p.caixa(cara(0.07, 0.002), (0.03, 0.1, 0.004), "groc", 0.001, gir=g)
        p.caixa(cara(0.0, 0.002), (0.028, 0.028, 0.004), "groc", 0.001, gir=g)
        p.caixa(cara(-0.18, 0.0), (0.26, 0.05, 0.004), "negre", 0.001, gir=g)
    p.cil((0, 0.6, 0), 0.016, 0.016, 0.33, "groc_fosc", n=10, gir=(0, 0, PI / 2))
    p.tub([(-0.06, 0.6, 0), (-0.05, 0.68, 0), (0.05, 0.68, 0), (0.06, 0.6, 0)], 0.012, "groc_fosc", n=8)


def dispensador(p):
    p.caixa((0, 1.42, -0.01), (0.13, 0.26, 0.09), "blanc", 0.02)
    p.caixa((0, 1.42, -0.055), (0.15, 0.3, 0.012), "fosc", 0.004)
    p.caixa((0, 1.28, 0.03), (0.09, 0.04, 0.07), "laminat", 0.01, gir=(-0.2, 0, 0))
    p.cil((0, 1.25, 0.04), 0.006, 0.004, 0.02, "fosc", n=8)
    p.caixa((0, 1.5, 0.036), (0.1, 0.1, 0.004), "verd_gel", 0.002)
    p.caixa((0, 1.4, 0.036), (0.04, 0.08, 0.004), "vidre", 0.002)


def extintor(p):
    p.cil((0, 0.8, 0), 0.08, 0.08, 0.5, "roig", n=24, bisell=0.03)
    p.esfera((0, 1.05, 0), (0.08, 0.05, 0.08), "roig", 24, 8)
    p.cil((0, 1.11, 0), 0.025, 0.025, 0.05, "acer", n=12)
    p.caixa((0, 1.15, 0.03), (0.04, 0.025, 0.12), "negre", 0.006)
    p.caixa((0, 1.17, 0.0), (0.03, 0.02, 0.1), "negre", 0.006, gir=(-0.3, 0, 0))
    p.cil((0.03, 1.13, 0.03), 0.02, 0.02, 0.012, "blanc", n=12, gir=(PI / 2, 0, 0))
    p.tub([(-0.02, 1.12, 0.03), (-0.09, 1.0, 0.06), (-0.1, 0.75, 0.08), (-0.07, 0.62, 0.07)], 0.009, "negre", n=8)
    p.cil((-0.07, 0.59, 0.07), 0.016, 0.02, 0.06, "negre", n=10)
    p.caixa((0, 0.98, -0.085), (0.12, 0.05, 0.02), "fosc", 0.005)
    p.caixa((0, 0.81, 0.081), (0.1, 0.16, 0.004), "blanc", 0.002)
    # El cartell de dalt, vermell i una mica encès: s'ha de trobar a les fosques.
    p.caixa((0, 1.6, 0.0), (0.22, 0.3, 0.01), "roig", 0.004)
    p.caixa((0, 1.6, 0.006), (0.14, 0.2, 0.004), "blanc", 0.002)
    p.caixa((0, 1.6, 0.009), (0.1, 0.14, 0.004), "roig", 0.001)


def maquina(p):
    """Màquina de vending. El vidre (pantalla encesa) el posa el joc a
    z = +0,35, 0,62 × 1,1 a 1,2 m: aquí hi ha el marc i el forat fosc."""
    p.caixa((0, 0.93, -0.02), (0.82, 1.85, 0.64), "fosc", 0.02)
    p.caixa((0, 1.2, 0.31), (0.68, 1.18, 0.04), "negre", 0.01)
    p.caixa((0, 1.2, 0.285), (0.62, 1.1, 0.02), "pantalleta", 0.004)
    p.caixa((0.33, 1.2, 0.31), (0.12, 0.6, 0.06), "carcassa", 0.01)
    for i in range(4):
        for j in range(3):
            p.caixa((0.30 + j * 0.025, 1.36 - i * 0.04, 0.343), (0.018, 0.026, 0.008), "acer", 0.003)
    p.caixa((0.33, 1.06, 0.342), (0.07, 0.05, 0.006), "pantalleta", 0.002)
    p.caixa((0.33, 0.98, 0.342), (0.05, 0.015, 0.006), "negre", 0.002)
    p.caixa((0, 0.42, 0.31), (0.54, 0.2, 0.06), "negre", 0.012)
    p.caixa((0, 0.42, 0.335), (0.48, 0.14, 0.02), "vidre", 0.006)
    p.caixa((0, 1.88, 0), (0.84, 0.08, 0.7), "carcassa", 0.015)
    p.caixa((0, 1.88, 0.351), (0.7, 0.05, 0.004), "accentllum", 0.002)
    p.caixa((0, 0.03, 0), (0.78, 0.06, 0.6), "negre", 0.01)


def planta(p):
    """Planta d'entrada: test, terra i un ficus fet de fulles soltes."""
    p.cil((0, 0.21, 0), 0.17, 0.22, 0.42, "test", n=24, bisell=0.015)
    p.tor((0, 0.42, 0), 0.215, 0.018, "test", n=28, k=8, gir=(PI / 2, 0, 0))
    p.cil((0, 0.405, 0), 0.2, 0.2, 0.02, "terra_test", n=24)
    p.tub([(0, 0.4, 0), (0.02, 0.7, 0.01), (-0.01, 0.95, 0.0), (0.0, 1.12, 0.02)], 0.018, "fusta_fosca", n=8)
    import random
    rnd = random.Random(7)
    for i in range(46):
        a = rnd.uniform(0, 2 * PI)
        h = rnd.uniform(0.62, 1.2)
        rad = 0.17 * (1 - abs(h - 0.9) / 0.4) + rnd.uniform(0.02, 0.06)
        x, z = math.cos(a) * rad, math.sin(a) * rad
        p.tub([(x * 0.3, h - 0.05, z * 0.3), (x, h, z)], 0.004, "fusta_fosca", n=4, tapa=False)
        p.esfera((x, h, z), (0.055, 0.008, 0.026), "fulla" if i % 3 else "fulla_clara", 8, 4,
                 gir=(rnd.uniform(-0.6, 0.3), -a, rnd.uniform(-0.4, 0.4)))


def caixes(p):
    for (x, y, z, a, h, f, g) in ((0, 0.2, 0, 0.6, 0.4, 0.5, 0.0), (0.05, 0.58, 0.03, 0.5, 0.36, 0.44, 0.3),
                                   (-0.04, 0.91, -0.02, 0.44, 0.3, 0.4, -0.18)):
        p.caixa((x, y, z), (a, h - 0.004, f), "cartro", 0.008, gir=(0, g, 0))
        m = mou(x, y, z) @ rot(0, g, 0)
        c = m @ Vector((0, h / 2, 0))
        p.caixa(tuple(c), (a + 0.004, 0.006, 0.08), "cinta", 0.002, gir=(0, g, 0))
        c2 = m @ Vector((0, 0, f / 2))
        p.caixa(tuple(c2), (0.12, 0.08, 0.004), "paper", 0.001, gir=(0, g, 0))


def oxigen(p):
    p.cil((0, 0.43, 0), 0.085, 0.085, 0.58, "verd_oxigen", n=24, bisell=0.04)
    p.esfera((0, 0.72, 0), (0.085, 0.06, 0.085), "blanc", 24, 8)
    p.cil((0, 0.79, 0), 0.025, 0.025, 0.06, "acer", n=12)
    p.caixa((0, 0.84, 0), (0.06, 0.06, 0.06), "crom", 0.01)
    p.cil((0, 0.84, 0.045), 0.03, 0.03, 0.02, "blanc", n=16, gir=(PI / 2, 0, 0))
    p.cil((0, 0.84, 0.056), 0.022, 0.022, 0.004, "vidre", n=16, gir=(PI / 2, 0, 0))
    p.tub([(0.03, 0.84, 0.0), (0.07, 0.75, 0.05), (0.08, 0.55, 0.08), (0.06, 0.4, 0.06)], 0.006, "via", n=6, tapa=False)
    # El carretó: placa, dues rodes, la nansa i la brida.
    p.caixa((0, 0.12, 0), (0.24, 0.025, 0.22), "fosc", 0.006)
    p.tub([(-0.1, 0.12, -0.1), (-0.1, 0.92, -0.1), (0.1, 0.92, -0.1), (0.1, 0.12, -0.1)], 0.013, "tub", n=10)
    p.tor((0, 0.5, 0), 0.093, 0.01, "fosc", n=24, k=6, gir=(PI / 2, 0, 0))
    for dx in (-0.11, 0.11):
        p.cil((dx, 0.06, -0.1), 0.06, 0.06, 0.03, "goma", n=16, gir=(0, 0, PI / 2))
        p.cil((dx, 0.06, -0.1), 0.025, 0.025, 0.034, "acer", n=10, gir=(0, 0, PI / 2))


def papers(p):
    """Damunt d'un taulell de 1,08 m: piles de fulls, carpeta, boli, got."""
    for k in range(6):
        p.caixa((-0.2, 1.088 + k * 0.006, 0.0), (0.21, 0.005, 0.297), "paper", 0.001, gir=(0, 0.12 + k * 0.03, 0))
    p.caixa((-0.16, 1.13, 0.04), (0.21, 0.012, 0.297), "paper", 0.002, gir=(0, -0.2, 0))
    p.caixa((0.18, 1.088, 0.02), (0.46, 0.006, 0.32), "fusta", 0.002, gir=(0, -0.08, 0))
    p.caixa((0.29, 1.094, 0.02), (0.2, 0.004, 0.28), "paper", 0.001, gir=(0, -0.08, 0))
    p.caixa((0.08, 1.094, 0.02), (0.2, 0.004, 0.28), "paper", 0.001, gir=(0, -0.1, 0))
    p.cil((0.22, 1.095, -0.12), 0.005, 0.005, 0.14, "fosc", n=8, gir=(0, 0.3, PI / 2))
    p.cil((0.46, 1.13, -0.14), 0.032, 0.037, 0.09, "blanc", n=16)
    p.cil((0.46, 1.17, -0.14), 0.031, 0.031, 0.006, "fusta_fosca", n=16)


def cortina(p):
    """Cortina de box: rail d'acer amb els ganxos i tela amb plecs de debò."""
    p.caixa((0, 2.25, 0), (2.3, 0.03, 0.05), "acer", 0.01)
    for x in (-1.12, 1.12):
        p.cil((x, 2.4, 0), 0.01, 0.01, 0.3, "acer", n=8)
    for i in range(18):
        x = -1.05 + 2.1 * i / 17
        p.tor((x, 2.22, 0), 0.016, 0.003, "acer", n=10, k=4, gir=(0, PI / 2, 0))
    p.tela(-1.08, 1.08, 0.36, 2.2, 0, 9, 0.04, "tela_blava")
    p.tela(-1.08, 1.08, 2.04, 2.2, 0.002, 9, 0.042, "blanc", nx=48, ny=1)


def llitera(p):
    """Llitera de passadís: bastidor, matalàs, baranes abatudes, rodes."""
    for dx in (-0.3, 0.3):
        for dz in (-0.82, 0.82):
            p.cil((dx, 0.34, dz), 0.022, 0.022, 0.5, "tub", n=10)
            p.rodeta(dx, dz, 0.05)
    p.caixa((0, 0.12, 0), (0.6, 0.04, 1.7), "fosc", 0.01)
    p.caixa((0, 0.63, 0), (0.78, 0.12, 1.92), "carcassa", 0.02)
    p.caixa((0, 0.735, 0), (0.74, 0.09, 1.86), "matalas", 0.035)
    p.caixa((0, 0.785, 0.1), (0.75, 0.02, 1.5), "llencol", 0.01)
    p.caixa((0, 0.81, -0.6), (0.56, 0.08, 0.36), "coixi", 0.04)
    p.caixa((0, 0.81, 0.62), (0.6, 0.06, 0.32), "manta", 0.025)
    for s in (-1, 1):
        p.tub([(s * 0.4, 0.68, -0.5), (s * 0.41, 0.9, -0.45), (s * 0.41, 0.9, 0.5), (s * 0.4, 0.68, 0.55)],
              0.012, "acer", n=8)
        p.tub([(s * 0.41, 0.8, -0.45), (s * 0.41, 0.8, 0.5)], 0.008, "acer", n=6)
    p.tub([(-0.3, 0.68, 0.93), (-0.3, 0.86, 0.95), (0.3, 0.86, 0.95), (0.3, 0.68, 0.93)], 0.014, "goma", n=8)
    p.tub([(-0.3, 0.68, -0.93), (-0.3, 0.86, -0.95), (0.3, 0.86, -0.95), (0.3, 0.68, -0.93)], 0.014, "goma", n=8)


def taulell_peca(p):
    """Taulell de treball, 1,7 × 0,66 i 1,08 m: armari baix i sobre."""
    p.caixa((0, 0.06, -0.02), (1.56, 0.12, 0.5), "negre", 0.005)
    p.caixa((0, 0.55, -0.02), (1.6, 0.9, 0.56), "laminat", 0.01)
    for x in (-0.6, -0.2, 0.2, 0.6):
        p.caixa((x, 0.55, 0.265), (0.39, 0.86, 0.015), "laminat_clar", 0.005)
        # Tirador vertical a la vora de cada porta, cap al mig del moble.
        p.caixa((x + (0.16 if x < 0 else -0.16), 0.78, 0.278), (0.012, 0.14, 0.012), "acer", 0.004)
    p.caixa((0, 1.05, 0), (1.7, 0.05, 0.66), "taulell", 0.012)


def taula_peca(p):
    """Taula de reunions: sobre de fusta amb cantell i quatre potes d'acer."""
    p.caixa((0, 0.725, 0), (1.9, 0.03, 1.2), "fusta", 0.012)
    p.caixa((0, 0.7, 0), (1.84, 0.02, 1.14), "fusta_fosca", 0.004)
    for dx in (-0.85, 0.85):
        for dz in (-0.5, 0.5):
            p.caixa((dx, 0.35, dz), (0.05, 0.7, 0.05), "tub", 0.01)
            p.cil((dx, 0.006, dz), 0.025, 0.025, 0.012, "goma", n=10)
        p.caixa((dx, 0.66, 0), (0.04, 0.06, 0.95), "tub", 0.008)
    p.caixa((0, 0.66, 0), (1.66, 0.06, 0.04), "tub", 0.008)


# ===========================================================================
#  LES DE `cosObjecte()` (motor3d.js) — porten `accent`, el color de la sala
# ===========================================================================

def llit_hospital(p, ample=1.0, llarg=2.1):
    """Llit d'hospital articulat: bastidor amb rodes, matalàs en dues parts
    (el capçal aixecat), llençol, coixí, manta, capçal i peus de plàstic,
    baranes laterals i el comandament penjat."""
    w, L = ample, llarg
    for dx in (-0.4, 0.4):
        for dz in (-0.92, 0.92):
            p.rodeta(dx * w, dz * L / 2.1, 0.06)
    p.caixa((0, 0.2, 0), (0.5 * w, 0.12, 1.6), "fosc", 0.02)
    p.cil((0, 0.32, -0.3), 0.04, 0.04, 0.24, "acer", n=12)
    p.cil((0, 0.32, 0.3), 0.04, 0.04, 0.24, "acer", n=12)
    p.caixa((0, 0.46, 0), (0.94 * w, 0.06, 2.0 * L / 2.1), "tub", 0.012)
    # Matalàs: el tros dels peus pla i el del cap aixecat.
    p.caixa((0, 0.56, 0.32), (0.9 * w, 0.14, 1.32), "matalas", 0.05)
    p.caixa((0, 0.66, -0.66), (0.9 * w, 0.14, 0.72), "matalas", 0.05, gir=(0.32, 0, 0))
    p.caixa((0, 0.64, 0.38), (0.92 * w, 0.03, 1.2), "llencol", 0.012)
    p.caixa((0, 0.66, 0.5), (0.94 * w, 0.06, 0.95), "manta", 0.025)
    p.caixa((0, 0.7, 0.04), (0.94 * w, 0.04, 0.14), "llencol", 0.018)
    p.caixa((0, 0.8, -0.78), (0.64 * w, 0.12, 0.38), "coixi", 0.05, gir=(0.32, 0, 0))
    # Capçal i peus: plàstic emmotllat amb la franja del color de la sala.
    p.caixa((0, 0.78, -1.0 * L / 2.1), (0.98 * w, 0.62, 0.06), "carcassa", 0.03)
    p.caixa((0, 1.0, -0.966 * L / 2.1), (0.7 * w, 0.06, 0.012), "accent", 0.004)
    p.caixa((0, 0.68, 1.0 * L / 2.1), (0.98 * w, 0.42, 0.06), "carcassa", 0.03)
    p.caixa((0, 0.84, 1.034 * L / 2.1), (0.5 * w, 0.05, 0.012), "accent", 0.004)
    # Baranes: dos trams a cada costat.
    for s in (-1, 1):
        x = s * 0.49 * w
        for z0, z1 in ((-0.85, -0.15), (0.05, 0.75)):
            p.tub([(x, 0.62, z0), (x, 0.9, z0 + 0.04), (x, 0.9, z1 - 0.04), (x, 0.62, z1)], 0.014, "carcassa", n=8)
            p.tub([(x, 0.78, z0 + 0.03), (x, 0.78, z1 - 0.03)], 0.008, "acer", n=6)
    p.caixa((0.53 * w, 0.88, 0.32), (0.03, 0.12, 0.06), "carcassa", 0.01)
    p.caixa((0.546 * w, 0.9, 0.32), (0.004, 0.06, 0.03), "pantalleta", 0.001)


def o_taulell(p):
    """Taulell d'atenció de 2,8 m: frontal amb la franja de la sala."""
    p.caixa((0, 0.52, 0.0), (2.6, 1.04, 0.66), "laminat", 0.012)
    p.caixa((0, 0.55, 0.34), (2.62, 0.7, 0.02), "accent", 0.006)
    p.caixa((0, 0.1, 0.34), (2.62, 0.2, 0.025), "acer", 0.004)
    p.caixa((0, 1.08, 0.04), (2.8, 0.08, 0.9), "taulell", 0.02)
    p.caixa((0, 0.78, -0.12), (2.4, 0.03, 0.5), "laminat_clar", 0.006)
    p.caixa((-0.7, 1.29, -0.1), (0.5, 0.32, 0.03), "negre", 0.01)
    p.caixa((-0.7, 1.29, -0.083), (0.46, 0.28, 0.004), "pantalleta", 0.002)
    p.cil((-0.7, 1.14, -0.13), 0.08, 0.08, 0.015, "fosc", n=16)
    p.caixa((-0.7, 1.2, -0.13), (0.04, 0.12, 0.02), "fosc", 0.005)
    p.caixa((-0.7, 1.13, 0.1), (0.4, 0.015, 0.14), "fosc", 0.004)


def o_armari(p):
    """Armari de medicació de dues portes amb vidre i l'etiqueta de la sala."""
    p.caixa((0, 1.1, 0), (1.4, 2.2, 0.8), "laminat", 0.015)
    for s in (-1, 1):
        x = s * 0.35
        p.caixa((x, 1.35, 0.405), (0.66, 1.5, 0.02), "laminat_clar", 0.006)
        p.caixa((x, 1.45, 0.412), (0.5, 0.9, 0.01), "vidre", 0.003)
        # Els prestatges que es veuen a través del vidre fosc.
        for y in (1.15, 1.45, 1.75):
            p.caixa((x, y, 0.418), (0.5, 0.012, 0.004), "laminat_clar", 0.001)
        p.caixa((x, 0.32, 0.405), (0.66, 0.56, 0.02), "laminat_clar", 0.006)
        p.caixa((x - s * 0.28, 0.95, 0.425), (0.015, 0.2, 0.015), "acer", 0.005)
    p.caixa((0, 2.08, 0.412), (1.2, 0.14, 0.012), "accent", 0.004)
    p.caixa((0, 0.03, 0), (1.36, 0.06, 0.76), "negre", 0.006)


def o_prestatge(p):
    """Prestatgeria de magatzem amb caixes de material (les de la sala, de
    color)."""
    import random
    rnd = random.Random(3)
    for dx in (-1.17, 1.17):
        for dz in (-0.27, 0.27):
            p.caixa((dx, 1.05, dz), (0.04, 2.1, 0.04), "tub", 0.006)
    for i in range(4):
        y = 0.4 + i * 0.52
        p.caixa((0, y, 0), (2.36, 0.03, 0.6), "acer", 0.006)
        p.caixa((0, y + 0.02, 0.29), (2.36, 0.04, 0.02), "accent", 0.004)
        x = -1.05
        while x < 1.0:
            a = rnd.uniform(0.22, 0.4)
            h = rnd.uniform(0.18, 0.36)
            mat = rnd.choice(["cartro", "cartro", "blanc", "plastic", "accent"])
            p.caixa((x + a / 2, y + 0.015 + h / 2, rnd.uniform(-0.05, 0.05)), (a - 0.02, h, 0.42), mat, 0.008)
            x += a + rnd.uniform(0.01, 0.05)
    p.caixa((0, 1.05, -0.29), (2.36, 2.0, 0.01), "tub", 0.002)


def o_terminal(p):
    """Terminal: moble baix, columna i pantalla encesa del color de la sala."""
    p.caixa((0, 0.45, 0), (0.9, 0.9, 0.6), "laminat", 0.02)
    p.caixa((0, 0.92, 0), (0.92, 0.04, 0.62), "taulell", 0.01)
    p.caixa((0, 1.0, -0.05), (0.12, 0.2, 0.08), "fosc", 0.01)
    p.caixa((0, 1.25, 0), (1.0, 0.65, 0.06), "negre", 0.02, gir=(-0.08, 0, 0))
    p.caixa((0, 1.25, 0.03), (0.92, 0.57, 0.01), "accentllum", 0.003, gir=(-0.08, 0, 0))
    p.caixa((0, 0.95, 0.15), (0.44, 0.02, 0.15), "fosc", 0.004)
    p.caixa((0.3, 0.95, 0.16), (0.07, 0.025, 0.1), "fosc", 0.01)


def o_panell(p):
    """Panell de paret: pantalla gran del color de la sala, amb marc."""
    p.caixa((0, 1.6, 0), (1.7, 1.2, 0.08), "negre", 0.02)
    p.caixa((0, 1.6, 0.045), (1.56, 1.06, 0.01), "accentllum", 0.003)
    p.caixa((0, 1.6, -0.06), (0.4, 0.3, 0.06), "fosc", 0.01)
    p.caixa((0.74, 1.08, 0.04), (0.06, 0.02, 0.004), "pilot_verd", 0.001)


def o_pissarra(p):
    p.caixa((0, 1.7, 0), (3.4, 2.0, 0.06), "acer", 0.012)
    p.caixa((0, 1.7, 0.035), (3.3, 1.9, 0.01), "blanc", 0.003)
    p.caixa((0, 1.7, 0.042), (3.1, 1.7, 0.004), "accentllum", 0.001)
    p.caixa((0, 0.73, 0.08), (2.0, 0.03, 0.1), "acer", 0.006)
    for i, m in enumerate(("negre", "roig", "tela_blava")):
        p.cil((-0.4 + i * 0.1, 0.76, 0.09), 0.009, 0.009, 0.12, m, n=8, gir=(0, 0, PI / 2))
    p.caixa((0.5, 0.765, 0.09), (0.12, 0.04, 0.05), "fosc", 0.01)


def o_taula(p):
    """La taula de coordinació, amb el plànol encès del color de la sala."""
    p.caixa((0, 0.78, 0), (3.2, 0.06, 1.8), "fusta", 0.02)
    p.caixa((0, 0.735, 0), (3.1, 0.04, 1.7), "fusta_fosca", 0.006)
    for dx, dz in ((-1.4, -0.7), (1.4, -0.7), (-1.4, 0.7), (1.4, 0.7)):
        p.caixa((dx, 0.37, dz), (0.08, 0.74, 0.08), "tub", 0.012)
        p.cil((dx, 0.006, dz), 0.04, 0.04, 0.012, "goma", n=10)
    p.caixa((0, 0.814, 0), (2.6, 0.01, 1.2), "accentllum", 0.002)
    for x in (-0.6, 0.6):
        p.caixa((x, 0.82, 0.75), (0.21, 0.003, 0.29), "paper", 0.0005, gir=(0, 0.2 * x, 0))


def o_telefon(p):
    """Telèfon de paret: base, auricular i el fil arrissat."""
    p.caixa((0, 1.4, 0), (0.5, 0.8, 0.12), "fosc", 0.02)
    p.caixa((0, 1.4, 0.065), (0.42, 0.7, 0.01), "laminat", 0.004)
    p.caixa((0, 1.6, 0.11), (0.16, 0.22, 0.08), "carcassa", 0.02)
    p.caixa((0, 1.6, 0.16), (0.06, 0.2, 0.04), "carcassa", 0.015)
    for i in range(4):
        for j in range(3):
            p.caixa((-0.04 + j * 0.04, 1.42 - i * 0.04, 0.155), (0.03, 0.03, 0.01), "blanc", 0.004)
    p.caixa((0, 1.72, 0.04), (0.42, 0.14, 0.08), "accent", 0.01)
    pts = [(0.1 + 0.02 * math.cos(t), 1.5 - t * 0.01, 0.13 + 0.02 * math.sin(t)) for t in [i * 0.5 for i in range(40)]]
    p.tub(pts, 0.004, "negre", n=5, tapa=False)


def o_faristol(p):
    p.caixa((0, 0.6, 0), (0.8, 1.2, 0.5), "laminat", 0.02)
    p.caixa((0, 0.65, 0.255), (0.7, 0.9, 0.01), "accent", 0.004)
    p.caixa((0, 1.25, 0.02), (1.0, 0.06, 0.7), "fusta", 0.015, gir=(0.12, 0, 0))
    p.cil((0, 1.42, -0.2), 0.01, 0.01, 0.4, "fosc", n=8, gir=(0.4, 0, 0))
    p.cil((0, 1.6, -0.12), 0.02, 0.016, 0.05, "negre", n=10, gir=(0.9, 0, 0))
    p.caixa((0.1, 1.3, 0.05), (0.3, 0.006, 0.4), "paper", 0.001, gir=(0.12, 0, 0))


def o_taula_operacions(p):
    """Taula de quiròfan amb el focus de dues cúpules penjat d'un braç."""
    p.caixa((0, 0.06, 0), (0.6, 0.12, 0.9), "carcassa", 0.03)
    p.cil((0, 0.5, 0), 0.12, 0.14, 0.8, "acer", n=20)
    p.caixa((0, 0.92, 0), (0.6, 0.08, 0.5), "fosc", 0.02)
    p.caixa((0, 1.0, 0), (1.0, 0.12, 2.3), "escuma", 0.04)
    p.caixa((0, 1.065, 0), (0.9, 0.02, 2.0), "llencol", 0.008)
    for s in (-1, 1):
        p.caixa((s * 0.52, 0.98, 0), (0.03, 0.04, 2.2), "acer", 0.008)
    p.caixa((0, 1.1, -0.95), (0.4, 0.08, 0.3), "coixi", 0.035)
    # El braç i el focus, penjats del sostre (3,6 m).
    p.cil((0, 3.25, 0), 0.05, 0.05, 0.7, "carcassa", n=16)
    p.cil((0, 3.58, 0), 0.16, 0.16, 0.04, "carcassa", n=24)
    p.tub([(0, 2.82, 0), (0.0, 2.8, 0.3), (0.0, 2.68, 0.45)], 0.03, "carcassa", n=12)
    p.cil((0, 2.55, 0.45), 0.55, 0.42, 0.18, "carcassa", n=36, bisell=0.03)
    p.cil((0, 2.455, 0.45), 0.46, 0.46, 0.02, "focus", n=36)
    for i in range(7):
        a = 2 * PI * i / 7
        p.cil((math.cos(a) * 0.28, 2.448, 0.45 + math.sin(a) * 0.28), 0.07, 0.07, 0.01, "crom", n=16)
    p.cil((0, 2.44, 0.45), 0.04, 0.04, 0.12, "fosc", n=12)


# ===========================================================================
#  LA PORTA I EL PAL DEL CARTELL
# ===========================================================================

def l_pal(p):
    """El pal del cartell, 2 m i centrat (va de −1 a +1): tub d'acer
    quadrat amb una base que s'arrapa al llit."""
    p.caixa((0, 0, 0), (0.06, 2.0, 0.06), "acer", 0.012)
    p.caixa((0, -0.98, 0), (0.16, 0.03, 0.12), "tub", 0.008)
    p.caixa((0, -0.3, 0), (0.08, 0.06, 0.08), "tub", 0.01)
    p.caixa((0, 0.3, 0), (0.08, 0.06, 0.08), "tub", 0.01)
    p.cil((0, 0.95, 0), 0.04, 0.04, 0.06, "tub", n=14)


def l_bracet(p):
    """El bracet que aguanta l'aleta: tub de 40 cm amb dues brides."""
    p.cil((0, 0, 0), 0.02, 0.02, 0.4, "acer", n=12, gir=(PI / 2, 0, 0))
    p.caixa((0, 0, 0.19), (0.06, 0.06, 0.03), "tub", 0.008)
    p.caixa((0, 0, -0.19), (0.06, 0.06, 0.03), "tub", 0.008)


def l_casquet(p):
    p.cil((0, 0, 0), 0.1, 0.06, 0.09, "tub", n=20, bisell=0.01)
    p.cil((0, 0.05, 0), 0.07, 0.07, 0.012, "acer", n=20)


def l_llantia(p):
    """La gàbia del far. El vidre de color NO hi és: és la `llantia` del joc
    (un cilindre de 0,15 m de radi que canvia de material segons la fitxa),
    i aquesta gàbia l'envolta sense tocar-la."""
    p.cil((0, -0.17, 0), 0.17, 0.17, 0.03, "tub", n=24, bisell=0.008)
    for i in range(6):
        a = 2 * PI * i / 6
        p.tub([(math.cos(a) * 0.165, -0.155, math.sin(a) * 0.165),
               (math.cos(a) * 0.165, 0.15, math.sin(a) * 0.165)], 0.007, "acer", n=6)
    p.tor((0, 0.155, 0), 0.165, 0.009, "acer", n=24, k=6, gir=(PI / 2, 0, 0))
    p.tor((0, 0.0, 0), 0.165, 0.007, "acer", n=24, k=6, gir=(PI / 2, 0, 0))


PECES = {
    "m_serum": serum, "m_monitor": monitor, "m_carro": carro, "m_cadiraRodes": cadiraRodes,
    "m_tamboret": tamboret, "m_tauleta": tauleta, "m_cadira": cadira_peca, "m_paperera": paperera,
    "m_punxants": punxants, "m_fregona": fregona, "m_senyalTerra": senyalTerra,
    "m_dispensador": dispensador, "m_extintor": extintor, "m_maquina": maquina, "m_planta": planta,
    "m_caixes": caixes, "m_oxigen": oxigen, "m_papers": papers, "m_cortina": cortina,
    "m_llitera": llitera, "m_taulell": taulell_peca, "m_taula": taula_peca,
    "o_llit": llit_hospital, "o_taulell": o_taulell, "o_armari": o_armari, "o_prestatge": o_prestatge,
    "o_terminal": o_terminal, "o_panell": o_panell, "o_pissarra": o_pissarra, "o_taula": o_taula,
    "o_telefon": o_telefon, "o_faristol": o_faristol, "o_taula_operacions": o_taula_operacions,
    "l_pal": l_pal, "l_bracet": l_bracet, "l_casquet": l_casquet, "l_llantia": l_llantia,
}

# ===========================================================================
#  CONSTRUCCIÓ
# ===========================================================================

print("· es modela el mobiliari")
bpy.ops.wm.read_factory_settings(use_empty=True)
esc = bpy.context.scene
objectes = []
for nom, fes in PECES.items():
    if NOMES and nom not in NOMES.split(","):
        continue
    p = Peca(nom)
    fes(p)
    ob = p.objecte()
    objectes.append(ob)
    # La petjada en coordenades de joc: és el que el motor mesura per saber
    # on xoca el jugador, i ha de quadrar amb `MIDA` de `tests/mon.test.js`.
    xs = [v.co.x for v in ob.data.vertices]
    zs = [-v.co.y for v in ob.data.vertices]
    ys = [v.co.z for v in ob.data.vertices]
    print("  %-20s %5d v · ample %.2f fons %.2f alt %.2f..%.2f" % (
        nom, len(ob.data.vertices), max(xs) - min(xs), max(zs) - min(zs), min(ys), max(ys)))


# ===========================================================================
#  L'OCLUSIÓ, CUITA A LA GRÀFICA
# ===========================================================================

def gpu():
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for mena in ("OPTIX", "CUDA"):
            prefs.compute_device_type = mena
            prefs.get_devices()
            disp = [d for d in prefs.devices if d.type == mena]
            if disp:
                for d in prefs.devices:
                    d.use = (d.type == mena)
                esc.cycles.device = "GPU"
                print("  gràfica: %s (%s)" % (disp[0].name, mena))
                return
    except Exception as e:  # noqa: BLE001
        print("  sense gràfica, va per CPU:", e)


esc.render.engine = "CYCLES"
gpu()

# El terra: hi és per coure (la fosca sota d'un carro és la meitat de la
# gràcia) i no s'exporta.
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
terra = bpy.context.active_object
terra.name = "terra_coccio"

for ob in objectes:
    ob.data.color_attributes.new(name="oclusio", type="BYTE_COLOR", domain="POINT")

if not SENSE_LLUM:
    print("· cocció de l'oclusió (%d mostres, abast %.2f m)" % (MOSTRES, ABAST))
    t0 = time.time()
    esc.cycles.samples = MOSTRES
    esc.cycles.use_denoising = False
    mon = bpy.data.worlds.new("buit")
    esc.world = mon
    mon.use_nodes = True
    mon.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    mon.light_settings.distance = ABAST
    esc.render.bake.target = "VERTEX_COLORS"
    esc.render.bake.margin = 0
    for ob in objectes:
        # Les que van centrades (el pal) no toquen a terra: el terra
        # s'amaga perquè no les enfosqueixi d'on no toca.
        centrada = ob.name in ("l_pal", "l_bracet", "l_casquet", "l_llantia")
        for o in objectes:
            o.hide_render = o is not ob
        terra.hide_render = centrada or ob.name in ("m_dispensador", "o_panell", "o_telefon")
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type="AO")
    for ob in objectes:
        for d in ob.data.color_attributes["oclusio"].data:
            c = d.color[0]
            v = MINIM + (1.0 - MINIM) * min(1.0, max(0.0, c)) ** 0.8
            d.color = (v, v, v, 1.0)
    print("  cuita en %.0f s" % (time.time() - t0))
else:
    for ob in objectes:
        for d in ob.data.color_attributes["oclusio"].data:
            d.color = (1, 1, 1, 1)
for ob in objectes:
    ob.hide_render = False

# ===========================================================================
#  LA PROVA DE VISTA: una foto de cada peça, il·luminada com un catàleg
# ===========================================================================
if MIRA:
    os.makedirs(MIRA, exist_ok=True)
    esc.cycles.samples = 32
    esc.cycles.use_denoising = True
    esc.render.resolution_x = 420
    esc.render.resolution_y = 420
    w = bpy.data.worlds.new("estudi")
    esc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.16, 0.19, 0.21, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    ld = bpy.data.lights.new("clau", "AREA")
    ld.energy = 300
    ld.size = 2.0
    lo = bpy.data.objects.new("clau", ld)
    esc.collection.objects.link(lo)
    cd = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cd)
    esc.collection.objects.link(cam)
    esc.camera = cam
    terra.hide_render = False
    for ob in objectes:
        for o in objectes:
            o.hide_render = o is not ob
        bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
        mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        cen = (mn + mx) / 2
        r = max((mx - mn).length / 2, 0.2)
        dirc = Vector((0.75, -1.0, 0.55)).normalized()
        cam.location = cen + dirc * r * 2.6
        cam.rotation_euler = (-dirc).to_track_quat("-Z", "Y").to_euler()
        lo.location = cen + Vector((1.5, -1.2, 2.5)) * max(r, 0.6)
        lo.rotation_euler = (cen - lo.location).to_track_quat("-Z", "Y").to_euler()
        esc.render.filepath = os.path.join(MIRA, ob.name + ".png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)

# ===========================================================================
#  EXPORTACIÓ
# ===========================================================================
print("· exportació")
bpy.data.objects.remove(terra, do_unlink=True)
for ob in objectes:
    ob.hide_render = False
    ob.select_set(True)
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
    "export_skins": False,
    "export_morph": False,
    "export_extras": False,
    "export_vertex_color": "ACTIVE",
    "export_all_vertex_colors": False,
    "export_attributes": False,
}
conegudes = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
opcions = {k: v for k, v in opcions.items() if k in conegudes}
bpy.ops.export_scene.gltf(**opcions)
mida = os.path.getsize(os.path.abspath(RUTA_SURT))
print("FET: %s · %.2f MB · %d peces · %d vèrtexs" % (
    RUTA_SURT, mida / 1048576, len(objectes), sum(len(o.data.vertices) for o in objectes)))
