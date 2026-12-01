# -*- coding: utf-8 -*-
"""
===========================================================================
CODI VERMELL — LA SALA DE REUNIONS, modelada amb Blender
---------------------------------------------------------------------------
La reunió de final de ronda es juga aquí dins: la sala de sessions de la
guàrdia a les tres de la matinada, amb els fluorescents encesos, la
persiana mig abaixada sobre la nit, la cafetera de la cantonada, la
pissarra del torn i el plànol d'evacuació a la paret. Aquest script la
construeix sencera, hi cou la llum amb Cycles a la gràfica i l'exporta a
glTF binari.

    blender --background --factory-startup --python sala-reunions.py -- \
            --surt sala-reunions.glb [--mostres 512] [--mapa 2048]
            [--planta planta.json] [--sense-llum] [--mira prova.png]

PER QUÈ ESTÀ FET AIXÍ
---------------------

1. ES MODELA EL QUE LA CÀMERA VEU, I UNA MICA MÉS. La reunió no es camina:
   la càmera seu a z = +3,9 mirant endins i no es mou. La paret del darrere
   hi és igualment (la llum hi rebota), però el detall va on es mira: la
   paret del fons, la taula i les dues parets dels costats.

2. LES COSES QUE ES MOUEN NO SÓN AQUÍ. La gent, les cadires on seu, els
   rètols amb els noms, el plànol que s'encén damunt de la taula i el que
   surt a la pantalla els fa `public/reunio3d.js` en viu, perquè canvien a
   cada ronda. Aquí hi ha l'estoig: sala, taula, mobiliari, rètols.

3. LA LLUM ES COU EN UN MAPA DE LLUM (no als vèrtexs com abans). Amb la
   llum als vèrtexs, una paret de quatre cares no pot tenir el bassal d'un
   fluorescent ni l'ombra d'una cadira: el mapa sí. És una segona capa d'UV
   (`llum`) desplegada amb `smart_project`, cuita amb Cycles per la RTX
   (OPTIX o CUDA), netejada amb l'OIDN i desada en JPEG DINS del `.glb`,
   connectada a l'emissió dels materials. Al joc, `reunio3d.js` la treu
   d'allà i la fa servir de `lightMap` d'un `MeshStandardMaterial`, amb un
   mapa d'entorn capturat a la sala per als reflexos (el vinil, l'inox, la
   pissarra). És la mateixa tècnica que `hospital.py`.

4. ELS COLORS. Les superfícies grans (paret, terra, sostre) prenen la
   textura de `public/textures.js`, com a l'hospital, perquè la sala sembli
   del mateix edifici. La resta porta el seu color al `.glb`, rebaixat per
   `ALBEDO` perquè els rebots de la cocció no ompliguin la sala d'un blanc
   pla; el joc el torna a pujar.

5. COORDENADES. Com a tot el projecte: X dreta, Z cap a la càmera, Y amunt.
   Blender és Z-amunt i l'exportador fa Blender(x,y,z) → glTF(x, z, −y); per
   això es construeix a Blender(gx, −gz, alçada) i tot l'script parla en
   coordenades DE JOC. L'origen és el centre de la taula.

6. EL CONTRACTE AMB EL JOC. Les cotes de `SALA`, `TAULA` i `PANTALLA` de
   `reunio3d.js` són les d'aquí. El pla que es diu `pantalla` és el fons del
   monitor: el joc hi posa la seva textura just al davant.
===========================================================================
"""

import bpy
import bmesh
import json
import math
import os
import random
import sys
import time

# --------------------------------------------------------------- arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(nom, per_defecte=None):
    if nom in argv:
        return argv[argv.index(nom) + 1]
    return per_defecte


RUTA_SURT = arg("--surt", "sala-reunions.glb")
MOSTRES = int(arg("--mostres", "512"))
MIDA_MAPA = int(arg("--mapa", "2048"))
SENSE_LLUM = "--sense-llum" in argv
MIRA = arg("--mira")             # una imatge de prova des de la càmera del joc
_aqui = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
RUTA_PLANTA = arg("--planta", os.path.join(_aqui, "planta.json"))
# L'exposició del mapa: com el de l'hospital. El percentil alt fa d'«1», el
# mínim és la fosca d'una cantonada (de nit, fosca de debò però no negra) i
# el marge deixa passar d'1 els bassals de sota els tubs.
PERCENTIL = float(arg("--percentil", "0.93"))
MINIM = float(arg("--minim", "0.06"))
MARGE_LLUM = 2.0                  # el mateix a `reunio3d.js`
MARGE_UV = 0.004

random.seed(1903)

# =========================================================================
#  LES COTES DE LA SALA (les mateixes que `public/reunio3d.js`)
# =========================================================================
X0, X1 = -4.2, 4.2
Z0, Z1 = -4.4, 4.4
ALT = 3.0

SOCOL = 0.14
CORNISA = 0.10

TAULA_X, TAULA_Z = 1.75, 0.95
TAULA_Y = 0.74
TAULA_GRUIX = 0.055
TAULA_XAMFRA = 0.42

PAN_X = 1.55
PAN_Y0, PAN_Y1 = 1.55, 2.85
PAN_MARC = 0.07

LLUM_LLARG, LLUM_AMPLE, LLUM_FONS = 1.6, 0.42, 0.13
LLUMS = [(-1.7, -1.9), (1.7, -1.9), (-1.7, 1.5), (1.7, 1.5)]

FIN_Z0, FIN_Z1 = -1.5, 1.9
FIN_Y0, FIN_Y1 = 1.0, 2.3

POR_Z0, POR_Z1 = 0.9, 2.1
POR_ALT = 2.1


def vb(gx, alt, gz):
    """Coordenada de joc → coordenada de Blender. Vegeu el punt 5 de dalt."""
    return (gx, -gz, alt)


# `--factory-startup` porta un cub, una càmera i una llum: fora tot (el cub
# es menjava la taula a la primera captura de la versió vella).
for _o in list(bpy.data.objects):
    bpy.data.objects.remove(_o, do_unlink=True)

# ===========================================================================
#  EL TALLER
#  --------------------------------------------------------------------------
#  Acumula cares per material. Ara amb una TRANSFORMACIÓ opcional (`xf`):
#  les cadires i els objectes que no van alineats amb les parets es
#  construeixen en coordenades pròpies i es giren aquí, sense haver
#  d'escriure cap peça dues vegades.
# ===========================================================================


class Taller:
    def __init__(self):
        self.buf = {}
        self.xf = None

    def _b(self, mat):
        return self.buf.setdefault(mat, {"v": [], "f": [], "uv": []})

    def cara(self, mat, punts, uvs):
        if self.xf:
            punts = [self.xf(p) for p in punts]
        b = self._b(mat)
        n = len(b["v"])
        b["v"].extend(vb(*p) for p in punts)
        b["f"].append(tuple(range(n, n + len(punts))))
        b["uv"].extend(uvs)

    def rect(self, mat, origen, du, dv, uv, nu=1, nv=1):
        for i in range(nu):
            for j in range(nv):
                a0, a1 = i / nu, (i + 1) / nu
                b0, b1 = j / nv, (j + 1) / nv
                punts = []
                for (ta, tb) in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
                    punts.append(tuple(origen[k] + du[k] * ta + dv[k] * tb for k in range(3)))
                self.cara(mat, punts, [uv(*p) for p in punts])

    def pla(self, mat, eix, fix, a, b, c, d, cap, uv, pas=999):
        """Rectangle perpendicular a `eix`; `cap` (+1/−1) diu cap on mira."""
        la, lb = abs(b - a), abs(d - c)
        if la < 1e-5 or lb < 1e-5:
            return
        nu = max(1, round(la / pas))
        nv = max(1, round(lb / pas))
        if eix == "x":
            o, du, dv = (fix, a, c), (0, b - a, 0), (0, 0, d - c)
            if cap < 0:
                du, dv, nu, nv = dv, du, nv, nu
        elif eix == "y":
            o, du, dv = (a, fix, c), (b - a, 0, 0), (0, 0, d - c)
            if cap > 0:
                du, dv, nu, nv = dv, du, nv, nu
        else:
            o, du, dv = (a, c, fix), (b - a, 0, 0), (0, d - c, 0)
            if cap < 0:
                du, dv, nu, nv = dv, du, nv, nu
        self.rect(mat, o, du, dv, uv, nu, nv)

    def caixa(self, mat, x0, x1, y0, y1, z0, z1, uv=None, cares="totes"):
        uv = uv or uv_metre
        x0, x1 = min(x0, x1), max(x0, x1)
        y0, y1 = min(y0, y1), max(y0, y1)
        z0, z1 = min(z0, z1), max(z0, z1)
        tot = cares == "totes"
        if tot or "x-" in cares:
            self.pla(mat, "x", x0, y0, y1, z0, z1, -1, uv)
        if tot or "x+" in cares:
            self.pla(mat, "x", x1, y0, y1, z0, z1, +1, uv)
        if tot or "z-" in cares:
            self.pla(mat, "z", z0, x0, x1, y0, y1, -1, uv)
        if tot or "z+" in cares:
            self.pla(mat, "z", z1, x0, x1, y0, y1, +1, uv)
        if tot or "y-" in cares:
            self.pla(mat, "y", y0, x0, x1, z0, z1, -1, uv)
        if tot or "y+" in cares:
            self.pla(mat, "y", y1, x0, x1, z0, z1, +1, uv)

    def cilindre(self, mat, cx, cz, y0, y1, r, n=14, tapes=(True, True), r1=None):
        """Cilindre (o tronc de con, amb `r1`) vertical."""
        r1 = r if r1 is None else r1
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p = [(cx + r * math.cos(a), y0, cz + r * math.sin(a)),
                 (cx + r1 * math.cos(a), y1, cz + r1 * math.sin(a)),
                 (cx + r1 * math.cos(b), y1, cz + r1 * math.sin(b)),
                 (cx + r * math.cos(b), y0, cz + r * math.sin(b))]
            self.cara(mat, p, [(i / n, 0), (i / n, 1), ((i + 1) / n, 1), ((i + 1) / n, 0)])
        if tapes[0]:
            p = [(cx + r * math.cos(2 * math.pi * i / n), y0, cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
            self.cara(mat, p, [(0, 0)] * n)
        if tapes[1]:
            p = [(cx + r1 * math.cos(2 * math.pi * i / n), y1, cz + r1 * math.sin(2 * math.pi * i / n)) for i in range(n)]
            self.cara(mat, list(reversed(p)), [(0, 0)] * n)

    def disc_z(self, mat, cx, cy, z, r, n=24, cap=+1):
        """Disc vertical paral·lel a la paret del fons (rellotge)."""
        p = [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
        if cap < 0:
            p.reverse()
        self.cara(mat, p, [(0, 0)] * n)

    def cilindre_z(self, mat, cx, cy, z0, z1, r, n=24):
        """Cilindre amb l'eix en Z (el cèrcol del rellotge)."""
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p = [(cx + r * math.cos(a), cy + r * math.sin(a), z0),
                 (cx + r * math.cos(b), cy + r * math.sin(b), z0),
                 (cx + r * math.cos(b), cy + r * math.sin(b), z1),
                 (cx + r * math.cos(a), cy + r * math.sin(a), z1)]
            self.cara(mat, p, [(0, 0)] * 4)


T = Taller()


def girat(cx, cz, ang):
    """Transformació: gira `ang` (conveni de joc: 0 mira a +Z) i porta a (cx, cz)."""
    c, s = math.cos(ang), math.sin(ang)
    return lambda p: (cx + p[0] * c + p[2] * s, p[1], cz - p[0] * s + p[2] * c)


# --------------------------------------------------------------------- UV
# Les escales són les de `public/textures.js` (la rajola de 60 cm aquí i a
# l'hospital, la franja de la paret a la mateixa alçada).
METRES_PARET = 4.8
METRES_TERRA = 2.4
METRES_SOSTRE = 2.4


def uv_paret_x(gx, alt, gz):
    return (gz / METRES_PARET, alt / ALT)


def uv_paret_z(gx, alt, gz):
    return (gx / METRES_PARET, alt / ALT)


def uv_terra(gx, alt, gz):
    return (gx / METRES_TERRA, gz / METRES_TERRA)


def uv_sostre(gx, alt, gz):
    return (gx / METRES_SOSTRE, gz / METRES_SOSTRE)


def uv_metre(gx, alt, gz):
    return (gx + gz, alt)


# Objectes que no surten del Taller (els textos) i que s'ajunten al final.
solts = []

# ===========================================================================
#  1. TERRA, SOSTRE, PARETS, SÒCOL, CORNISA I PASSAMÀ
# ===========================================================================

T.pla("terra", "y", 0.0, X0, X1, Z0, Z1, +1, uv_terra)

# El fals sostre amb els forats de les lluminàries, en tires (sense booleans).
talls = sorted({Z0, Z1} | {z + d for (_, z) in LLUMS for d in (-LLUM_AMPLE / 2, LLUM_AMPLE / 2)})
for za, zb in zip(talls, talls[1:]):
    zm = (za + zb) / 2
    forats = sorted((x - LLUM_LLARG / 2, x + LLUM_LLARG / 2) for (x, z) in LLUMS if abs(zm - z) < LLUM_AMPLE / 2)
    x = X0
    for (fa, fb) in forats:
        if fa > x:
            T.pla("sostre", "y", ALT, x, fa, za, zb, -1, uv_sostre)
        x = max(x, fb)
    if x < X1:
        T.pla("sostre", "y", ALT, x, X1, za, zb, -1, uv_sostre)


def paret_z(fix, cap, forats=()):
    talls = sorted({X0, X1} | {v for f in forats for v in f[:2]})
    for xa, xb in zip(talls, talls[1:]):
        xm = (xa + xb) / 2
        f = next((f for f in forats if f[0] <= xm <= f[1]), None)
        if f is None:
            T.pla("paret", "z", fix, xa, xb, SOCOL, ALT - CORNISA, cap, uv_paret_z)
        else:
            if f[2] > SOCOL:
                T.pla("paret", "z", fix, xa, xb, SOCOL, f[2], cap, uv_paret_z)
            if f[3] < ALT - CORNISA:
                T.pla("paret", "z", fix, xa, xb, f[3], ALT - CORNISA, cap, uv_paret_z)


def paret_x(fix, cap, forats=()):
    talls = sorted({Z0, Z1} | {v for f in forats for v in f[:2]})
    for za, zb in zip(talls, talls[1:]):
        zm = (za + zb) / 2
        f = next((f for f in forats if f[0] <= zm <= f[1]), None)
        if f is None:
            T.pla("paret", "x", fix, SOCOL, ALT - CORNISA, za, zb, cap, uv_paret_x)
        else:
            if f[2] > SOCOL:
                T.pla("paret", "x", fix, SOCOL, f[2], za, zb, cap, uv_paret_x)
            if f[3] < ALT - CORNISA:
                T.pla("paret", "x", fix, f[3], ALT - CORNISA, za, zb, cap, uv_paret_x)


paret_z(Z0, +1)                                             # el fons: la pantalla
paret_z(Z1, -1)                                             # la de darrere la càmera
paret_x(X0, +1, [(FIN_Z0, FIN_Z1, FIN_Y0, FIN_Y1)])         # ponent: la finestra
paret_x(X1, -1, [(POR_Z0, POR_Z1, 0.0, POR_ALT)])           # llevant: la porta

for (eix, fix, cap) in (("z", Z0, +1), ("z", Z1, -1), ("x", X0, +1), ("x", X1, -1)):
    if eix == "z":
        T.pla("socol", "z", fix, X0, X1, 0.0, SOCOL, cap, uv_metre)
        T.pla("cornisa", "z", fix, X0, X1, ALT - CORNISA, ALT, cap, uv_metre)
    else:
        T.pla("socol", "x", fix, 0.0, SOCOL, Z0, Z1, cap, uv_metre)
        T.pla("cornisa", "x", fix, ALT - CORNISA, ALT, Z0, Z1, cap, uv_metre)

# El passamà de protecció: la tira de vinil a l'alçada de les cadires que
# hi ha a totes les parets d'hospital (les cadires i els carros piquen allà,
# no a la pintura). És el detall que fa que la sala sigui d'un HOSPITAL i no
# d'una oficina.
PAS_Y0, PAS_Y1, PAS_F = 0.84, 0.97, 0.025
T.caixa("passama", X0, X1, PAS_Y0, PAS_Y1, Z0, Z0 + PAS_F, cares="z+ y+ y-")
for (za, zb) in ((Z0, POR_Z0 - 0.08), (POR_Z1 + 0.08, Z1)):
    T.caixa("passama", X1 - PAS_F, X1, PAS_Y0, PAS_Y1, za, zb, cares="x- y+ y-")
for (za, zb) in ((Z0, FIN_Z0 - 0.06), (FIN_Z1 + 0.06, Z1)):
    T.caixa("passama", X0, X0 + PAS_F, PAS_Y0, PAS_Y1, za, zb, cares="x+ y+ y-")

# ===========================================================================
#  2. EL SOSTRE: LLUMINÀRIES, REIXETA, DETECTOR I ASPERSORS
# ===========================================================================

for (lx, lz) in LLUMS:
    a, b = lx - LLUM_LLARG / 2, lx + LLUM_LLARG / 2
    c, d = lz - LLUM_AMPLE / 2, lz + LLUM_AMPLE / 2
    T.pla("carcassa", "x", a, ALT, ALT + LLUM_FONS, c, d, +1, uv_metre)
    T.pla("carcassa", "x", b, ALT, ALT + LLUM_FONS, c, d, -1, uv_metre)
    T.pla("carcassa", "z", c, a, b, ALT, ALT + LLUM_FONS, +1, uv_metre)
    T.pla("carcassa", "z", d, a, b, ALT, ALT + LLUM_FONS, -1, uv_metre)
    T.pla("llum", "y", ALT + LLUM_FONS - 0.012, a, b, c, d, -1, uv_metre)
    # La reixa d'alumini (lamel·les transversals): és el que fa que es
    # llegeixi com una pantalla de despatx i no com un forat blanc.
    for k in range(1, 8):
        x = a + k * LLUM_LLARG / 8
        T.caixa("carcassa", x - 0.006, x + 0.006, ALT + 0.02, ALT + LLUM_FONS - 0.02, c, d)
    T.caixa("carcassa", a, b, ALT + 0.02, ALT + LLUM_FONS - 0.02, lz - 0.006, lz + 0.006)
    # El marc que tapa la trobada amb la placa.
    T.caixa("carcassa", a - 0.03, b + 0.03, ALT - 0.008, ALT, c - 0.03, c, cares="y- z- z+")
    T.caixa("carcassa", a - 0.03, b + 0.03, ALT - 0.008, ALT, d, d + 0.03, cares="y- z- z+")
    T.caixa("carcassa", a - 0.03, a, ALT - 0.008, ALT, c, d, cares="y- x- x+")
    T.caixa("carcassa", b, b + 0.03, ALT - 0.008, ALT, c, d, cares="y- x- x+")

# La reixeta de l'aire condicionat, al mig: textura de `textures.js`.
T.pla("reixeta", "y", ALT - 0.004, -0.33, 0.33, -0.53, 0.13, -1,
      lambda x, y, z: ((x + 0.33) / 0.66, (z + 0.53) / 0.66))
T.caixa("carcassa", -0.36, 0.36, ALT - 0.012, ALT - 0.004, -0.56, -0.53, cares="y- z- z+")
T.caixa("carcassa", -0.36, 0.36, ALT - 0.012, ALT - 0.004, 0.13, 0.16, cares="y- z- z+")
# Detector de fum i dos aspersors.
T.cilindre("plastic", -0.55, 2.6, ALT - 0.045, ALT, 0.065, 16)
T.cilindre("pilotverd", -0.55, 2.6, ALT - 0.047, ALT - 0.044, 0.008, 6)
for (sx, sz) in ((-2.9, -0.2), (2.9, -0.2)):
    T.cilindre("inox", sx, sz, ALT - 0.035, ALT, 0.025, 10)
    T.cilindre("inox", sx, sz, ALT - 0.06, ALT - 0.035, 0.008, 6)

# ===========================================================================
#  3. LA FINESTRA, LA PERSIANA I EL RADIADOR
# ===========================================================================

# El vidre porta la nit de `textures.js` (`finestraNit`), que es pinta
# sencera d'un cantó a l'altre: UV de 0 a 1 sobre tot el forat.
T.pla("finestra", "x", X0 - 0.11, FIN_Y0, FIN_Y1, FIN_Z0, FIN_Z1, +1,
      lambda x, y, z: ((FIN_Z1 - z) / (FIN_Z1 - FIN_Z0), (y - FIN_Y0) / (FIN_Y1 - FIN_Y0)))
T.pla("marc", "y", FIN_Y0, X0 - 0.11, X0, FIN_Z0, FIN_Z1, +1, uv_metre)
T.pla("marc", "y", FIN_Y1, X0 - 0.11, X0, FIN_Z0, FIN_Z1, -1, uv_metre)
T.pla("marc", "z", FIN_Z0, X0 - 0.11, X0, FIN_Y0, FIN_Y1, +1, uv_metre)
T.pla("marc", "z", FIN_Z1, X0 - 0.11, X0, FIN_Y0, FIN_Y1, -1, uv_metre)
# Fusteria d'alumini: muntant central, travesser i el perímetre.
FZ = (FIN_Z0 + FIN_Z1) / 2
T.caixa("alumini", X0 - 0.11, X0 - 0.07, FIN_Y0, FIN_Y1, FZ - 0.035, FZ + 0.035)
T.caixa("alumini", X0 - 0.11, X0 - 0.07, 1.72, 1.77, FIN_Z0, FIN_Z1)
for (za, zb) in ((FIN_Z0, FIN_Z0 + 0.05), (FIN_Z1 - 0.05, FIN_Z1)):
    T.caixa("alumini", X0 - 0.11, X0 - 0.07, FIN_Y0, FIN_Y1, za, zb)
T.caixa("alumini", X0 - 0.11, X0 - 0.07, FIN_Y0, FIN_Y0 + 0.05, FIN_Z0, FIN_Z1)
T.caixa("alumini", X0 - 0.11, X0 - 0.07, FIN_Y1 - 0.05, FIN_Y1, FIN_Z0, FIN_Z1)
# Ampit.
T.caixa("ampit", X0, X0 + 0.16, FIN_Y0 - 0.04, FIN_Y0, FIN_Z0 - 0.08, FIN_Z1 + 0.08)
# La persiana veneciana, MIG ABAIXADA: de dalt fins a 1,62. A sota es veu
# la nit (els llums de la ciutat de `textures.js`); a dalt, les lamel·les.
# Una finestra negra sencera és un forat; amb la persiana, és una finestra.
T.caixa("alumini", X0 - 0.065, X0 - 0.01, FIN_Y1 - 0.07, FIN_Y1 - 0.02, FIN_Z0 + 0.03, FIN_Z1 - 0.03)
y = FIN_Y1 - 0.09
while y > 1.62:
    T.caixa("lamel", X0 - 0.062, X0 - 0.018, y - 0.003, y + 0.003, FIN_Z0 + 0.04, FIN_Z1 - 0.04)
    y -= 0.042
T.caixa("lamel", X0 - 0.066, X0 - 0.014, y - 0.012, y + 0.004, FIN_Z0 + 0.04, FIN_Z1 - 0.04)
for zc in (FIN_Z0 + 0.5, FZ, FIN_Z1 - 0.5):
    T.caixa("cordo", X0 - 0.043, X0 - 0.037, y, FIN_Y1 - 0.07, zc - 0.003, zc + 0.003)
T.caixa("cordo", X0 - 0.03, X0 - 0.024, 1.25, FIN_Y1 - 0.07, FIN_Z1 - 0.12, FIN_Z1 - 0.114)
T.cilindre("plastic", X0 - 0.027, FIN_Z1 - 0.117, 1.2, 1.26, 0.012, 8)

# El radiador d'elements, sota la finestra.
for i in range(11):
    z = FIN_Z0 + 0.22 + i * (FIN_Z1 - FIN_Z0 - 0.44) / 10
    T.caixa("radiador", X0 + 0.03, X0 + 0.13, 0.2, 0.78, z - 0.04, z + 0.04)
T.caixa("radiador", X0 + 0.05, X0 + 0.11, 0.24, 0.27, FIN_Z0 + 0.16, FIN_Z1 - 0.16)
T.caixa("radiador", X0 + 0.05, X0 + 0.11, 0.71, 0.74, FIN_Z0 + 0.16, FIN_Z1 - 0.16)
T.cilindre("inox", X0 + 0.07, FIN_Z0 + 0.12, 0.0, 0.24, 0.012, 8)

# ===========================================================================
#  4. LA PORTA, LA SORTIDA I L'EXTINTOR
# ===========================================================================

PX = X1 - 0.055
T.pla("porta", "x", PX, 0.0, POR_ALT, POR_Z0, POR_Z1, -1, uv_metre)
# El marc, amb gruix i amb el tapajunts que sobresurt de la paret.
T.pla("marc", "y", POR_ALT, PX, X1, POR_Z0, POR_Z1, -1, uv_metre)
T.pla("marc", "z", POR_Z0, PX, X1, 0.0, POR_ALT, +1, uv_metre)
T.pla("marc", "z", POR_Z1, PX, X1, 0.0, POR_ALT, -1, uv_metre)
T.caixa("marc", X1 - 0.02, X1, 0.0, POR_ALT + 0.07, POR_Z0 - 0.07, POR_Z0, cares="x- z- z+ y+")
T.caixa("marc", X1 - 0.02, X1, 0.0, POR_ALT + 0.07, POR_Z1, POR_Z1 + 0.07, cares="x- z- z+ y+")
T.caixa("marc", X1 - 0.02, X1, POR_ALT, POR_ALT + 0.07, POR_Z0, POR_Z1, cares="x- y-")
# Visor, sòcol d'inox, maneta i tancaportes.
T.pla("vidrefosc", "x", PX - 0.002, 1.25, 1.85, POR_Z0 + 0.3, POR_Z1 - 0.3, -1, uv_metre)
T.caixa("alumini", PX - 0.012, PX, 1.22, 1.88, POR_Z0 + 0.27, POR_Z0 + 0.3)
T.caixa("alumini", PX - 0.012, PX, 1.22, 1.88, POR_Z1 - 0.3, POR_Z1 - 0.27)
T.caixa("alumini", PX - 0.012, PX, 1.22, 1.25, POR_Z0 + 0.27, POR_Z1 - 0.27)
T.caixa("alumini", PX - 0.012, PX, 1.85, 1.88, POR_Z0 + 0.27, POR_Z1 - 0.27)
T.caixa("inox", PX - 0.004, PX, 0.02, 0.3, POR_Z0 + 0.03, POR_Z1 - 0.03)
T.caixa("inox", PX - 0.03, PX, 0.98, 1.1, POR_Z0 + 0.08, POR_Z0 + 0.13)
T.caixa("inox", PX - 0.08, PX - 0.05, 1.02, 1.05, POR_Z0 + 0.08, POR_Z0 + 0.3)
T.caixa("inox", PX - 0.06, PX - 0.03, 1.02, 1.05, POR_Z0 + 0.08, POR_Z0 + 0.11)
T.caixa("tancaportes", PX - 0.07, PX, POR_ALT - 0.12, POR_ALT - 0.04, POR_Z0 + 0.15, POR_Z0 + 0.5)
T.caixa("tancaportes", X1 - 0.05, X1 - 0.02, POR_ALT + 0.02, POR_ALT + 0.06, POR_Z0 + 0.2, POR_Z0 + 0.5)

# La SORTIDA d'emergència, encesa (verda, amb el text en blanc), sobre la
# porta. És un emissor: no es cou, es dibuixa encès.
SX0 = X1 - 0.09
T.caixa("sortida", SX0, X1 - 0.02, 2.24, 2.48, 1.12, 1.88)

# L'extintor penjat al costat de la porta, amb el seu senyal.
EZ = 0.45
T.cilindre("extintor", X1 - 0.13, EZ, 0.38, 0.86, 0.075, 16)
T.cilindre("extintor", X1 - 0.13, EZ, 0.86, 0.9, 0.075, 16, r1=0.05)
T.cilindre("negre", X1 - 0.13, EZ, 0.9, 0.97, 0.022, 10)
T.caixa("negre", X1 - 0.17, X1 - 0.09, 0.96, 0.98, EZ - 0.012, EZ + 0.012)
T.caixa("negre", X1 - 0.21, X1 - 0.19, 0.5, 0.95, EZ + 0.04, EZ + 0.06)
T.caixa("inox", X1 - 0.06, X1, 0.8, 0.84, EZ - 0.06, EZ + 0.06)
T.caixa("extintor", X1 - 0.012, X1, 1.45, 1.79, EZ - 0.15, EZ + 0.15)
# L'interruptor i el termòstat al costat de la porta.
T.caixa("plastic", X1 - 0.012, X1, 1.05, 1.17, POR_Z0 - 0.26, POR_Z0 - 0.14)
T.caixa("plasticfosc", X1 - 0.02, X1 - 0.012, 1.08, 1.14, POR_Z0 - 0.22, POR_Z0 - 0.18)
T.caixa("plastic", X1 - 0.02, X1, 1.45, 1.57, POR_Z0 - 0.25, POR_Z0 - 0.15)
T.pla("pantallacafe", "x", X1 - 0.021, 1.5, 1.54, POR_Z0 - 0.23, POR_Z0 - 0.17, -1, uv_metre)

# La paperera, a l'altre costat de la porta.
T.cilindre("paperera", X1 - 0.24, 2.55, 0.0, 0.5, 0.15, 16, tapes=(True, False), r1=0.17)
T.cilindre("negre", X1 - 0.24, 2.55, 0.46, 0.5, 0.165, 16, tapes=(False, True))

# ===========================================================================
#  5. LA PANTALLA DE LES PROVES
#  --------------------------------------------------------------------------
#  Un monitor gran penjat a la paret: el marc negre, el pla `pantalla` que
#  el joc tapa amb la seva textura, la barra de videoconferència a sobre i
#  la canaleta del cable fins a terra.
# ===========================================================================

T.pla("pantalla", "z", Z0 + 0.035, -PAN_X, PAN_X, PAN_Y0, PAN_Y1, +1, uv_metre)
for (a, b, c, d) in (
    (-PAN_X - PAN_MARC, PAN_X + PAN_MARC, PAN_Y1, PAN_Y1 + PAN_MARC),
    (-PAN_X - PAN_MARC, PAN_X + PAN_MARC, PAN_Y0 - PAN_MARC, PAN_Y0),
    (-PAN_X - PAN_MARC, -PAN_X, PAN_Y0, PAN_Y1),
    (PAN_X, PAN_X + PAN_MARC, PAN_Y0, PAN_Y1),
):
    T.caixa("marcpantalla", a, b, c, d, Z0, Z0 + 0.05)
T.caixa("marcpantalla", -PAN_X + 0.1, PAN_X - 0.1, PAN_Y0 + 0.05, PAN_Y1 - 0.05, Z0, Z0 + 0.03, cares="x- x+ y- y+")
# El LED d'encès, a baix a la dreta.
T.caixa("pilotverd", PAN_X - 0.06, PAN_X - 0.04, PAN_Y0 - 0.045, PAN_Y0 - 0.035, Z0 + 0.05, Z0 + 0.053)
# Barra de videoconferència.
T.caixa("plasticfosc", -0.35, 0.35, PAN_Y1 + PAN_MARC, PAN_Y1 + PAN_MARC + 0.06, Z0 + 0.01, Z0 + 0.09)
T.cilindre_z("vidrefosc", 0.0, PAN_Y1 + PAN_MARC + 0.03, Z0 + 0.09, Z0 + 0.095, 0.02, 12)
# Canaleta del cable.
T.caixa("canal", -0.05, 0.05, SOCOL, PAN_Y0 - PAN_MARC, Z0, Z0 + 0.025, cares="x- x+ z+")
# Endolls a la base de la canaleta.
for x in (-0.3, 0.3):
    T.caixa("plastic", x - 0.06, x + 0.06, 0.28, 0.36, Z0, Z0 + 0.018)
    T.caixa("plasticfosc", x - 0.03, x + 0.03, 0.30, 0.34, Z0 + 0.018, Z0 + 0.02)

# ===========================================================================
#  6. EL PLÀNOL D'EVACUACIÓ (paret del fons, esquerra)
#  --------------------------------------------------------------------------
#  Surt de `planta.json`, la MATEIXA planta on s'acaba de jugar: les sales
#  de colors, els passadissos en blanc, les parets en negre i el punt
#  vermell de «vostè és aquí». No és decoració: qui el mira veu l'hospital
#  sencer, el mateix que s'encén damunt de la taula.
# ===========================================================================

PL_X0, PL_X1, PL_Y0, PL_Y1 = -3.78, -2.22, 1.28, 2.36
PZ = Z0 + 0.02
T.caixa("alumini", PL_X0 - 0.03, PL_X1 + 0.03, PL_Y0 - 0.03, PL_Y1 + 0.03, Z0, PZ - 0.004)
T.pla("paper", "z", PZ, PL_X0, PL_X1, PL_Y0, PL_Y1, +1, uv_metre)
# Capçalera verda (els plànols d'evacuació porten la franja de seguretat).
T.pla("verdsegur", "z", PZ + 0.001, PL_X0, PL_X1, PL_Y1 - 0.15, PL_Y1, +1, uv_metre)
MX0, MX1, MY0, MY1 = PL_X0 + 0.07, PL_X1 - 0.07, PL_Y0 + 0.16, PL_Y1 - 0.2
try:
    with open(RUTA_PLANTA, encoding="utf-8") as fh:
        planta = json.load(fh)
except Exception as e:  # noqa: BLE001
    print("  sense planta (%s): el plànol queda en blanc" % e)
    planta = None
if planta:
    lx, lz = planta["limits"]["x"], planta["limits"]["z"]
    esc_ = min((MX1 - MX0) / (lx[1] - lx[0]), (MY1 - MY0) / (lz[1] - lz[0]))
    ox = (MX0 + MX1) / 2 - (lx[0] + lx[1]) / 2 * esc_
    oy = (MY0 + MY1) / 2 + (lz[0] + lz[1]) / 2 * esc_

    def pl(x, z):
        # El nord del joc (−Z) va AMUNT al plànol.
        return ox + x * esc_, oy - z * esc_

    for zona in planta["zones"]:
        a, b = pl(zona["x"][0], zona["z"][1])
        c, d = pl(zona["x"][1], zona["z"][0])
        mat = "plasala" if zona["mena"] == "sala" else "paper"
        T.pla(mat, "z", PZ + 0.002, a + 0.002, c - 0.002, b + 0.002, d - 0.002, +1, uv_metre)
    for p in planta["parets"]:
        a, b = pl(p["x"] - p["ample"] / 2, p["z"] + p["fons"] / 2)
        c, d = pl(p["x"] + p["ample"] / 2, p["z"] - p["fons"] / 2)
        T.pla("negre", "z", PZ + 0.003, a, max(c, a + 0.003), b, max(d, b + 0.003), +1, uv_metre)
    # Les sortides (fletxes verdes) a l'entrada, i el «vostè és aquí».
    for xs in (-20, 0, 20):
        a, b = pl(xs, 34)
        T.pla("verdsegur", "z", PZ + 0.004, a - 0.03, a + 0.03, b - 0.012, b + 0.012, +1, uv_metre)
    a, b = pl(-18, 9)
    T.cilindre_z("vermell", a, b, PZ + 0.003, PZ + 0.006, 0.022, 14)
    T.disc_z("vermell", a, b, PZ + 0.006, 0.022, 14)

# ===========================================================================
#  7. LA PISSARRA DEL TORN I EL RELLOTGE (paret del fons, dreta)
# ===========================================================================

PI_X0, PI_X1, PI_Y0, PI_Y1 = 1.98, 3.55, 1.02, 2.12
T.caixa("alumini", PI_X0 - 0.025, PI_X1 + 0.025, PI_Y0 - 0.025, PI_Y1 + 0.025, Z0, Z0 + 0.02)
T.pla("pissarra", "z", Z0 + 0.021, PI_X0, PI_X1, PI_Y0, PI_Y1, +1, uv_metre)
# La safata dels retoladors, i tres retoladors.
T.caixa("alumini", PI_X0 + 0.2, PI_X1 - 0.2, PI_Y0 - 0.05, PI_Y0 - 0.025, Z0, Z0 + 0.07)
T.caixa("alumini", PI_X0 + 0.2, PI_X1 - 0.2, PI_Y0 - 0.05, PI_Y0 - 0.01, Z0 + 0.065, Z0 + 0.075)
for (x, mat) in ((2.45, "tinta"), (2.6, "tintavermella"), (2.72, "negre")):
    T.xf = None
    T.caixa(mat, x, x + 0.13, PI_Y0 - 0.025, PI_Y0 - 0.006, Z0 + 0.03, Z0 + 0.048)
    T.caixa("plastic", x + 0.09, x + 0.13, PI_Y0 - 0.025, PI_Y0 - 0.006, Z0 + 0.029, Z0 + 0.049)
# Una graella feta a mà: la taula de llits i hores que hi ha a totes les
# pissarres de guàrdia.
for k in range(4):
    yk = 1.72 - k * 0.15
    T.pla("tinta", "z", Z0 + 0.0215, 2.08, 3.42, yk - 0.004, yk, +1, uv_metre)
T.pla("tinta", "z", Z0 + 0.0215, 2.7, 2.704, 1.27, 1.72, +1, uv_metre)

# El rellotge de paret: les tres i vint de la matinada, quiet.
RC_X, RC_Y, RC_R = 2.77, 2.5, 0.17
T.cilindre_z("plasticfosc", RC_X, RC_Y, Z0, Z0 + 0.045, RC_R + 0.015, 28)
T.disc_z("plasticfosc", RC_X, RC_Y, Z0 + 0.045, RC_R + 0.015, 28)
T.disc_z("esfera", RC_X, RC_Y, Z0 + 0.047, RC_R, 28)
for h in range(12):
    a = math.pi / 2 - h * math.pi / 6
    r0, r1 = (RC_R - 0.035, RC_R - 0.01) if h % 3 == 0 else (RC_R - 0.022, RC_R - 0.01)
    w = 0.006 if h % 3 == 0 else 0.0035
    ca, sa = math.cos(a), math.sin(a)
    T.cara("negre", [
        (RC_X + r0 * ca - w * sa, RC_Y + r0 * sa + w * ca, Z0 + 0.049),
        (RC_X + r0 * ca + w * sa, RC_Y + r0 * sa - w * ca, Z0 + 0.049),
        (RC_X + r1 * ca + w * sa, RC_Y + r1 * sa - w * ca, Z0 + 0.049),
        (RC_X + r1 * ca - w * sa, RC_Y + r1 * sa + w * ca, Z0 + 0.049),
    ], [(0, 0)] * 4)
for (ang, llarg, gruix, z) in ((math.radians(-10), 0.085, 0.009, 0.051), (math.radians(-30), 0.135, 0.006, 0.053),
                               (math.radians(150), 0.15, 0.002, 0.055)):
    mat = "vermell" if gruix < 0.003 else "negre"
    ca, sa = math.cos(ang), math.sin(ang)
    T.cara(mat, [
        (RC_X - 0.02 * ca - gruix * sa, RC_Y - 0.02 * sa + gruix * ca, Z0 + z),
        (RC_X - 0.02 * ca + gruix * sa, RC_Y - 0.02 * sa - gruix * ca, Z0 + z),
        (RC_X + llarg * ca, RC_Y + llarg * sa, Z0 + z),
    ], [(0, 0)] * 3)

# ===========================================================================
#  8. LA TAULA
# ===========================================================================

CX = TAULA_X - TAULA_XAMFRA
CZ = TAULA_Z - TAULA_XAMFRA * 0.55
contorn = [
    (CX, -TAULA_Z), (-CX, -TAULA_Z),
    (-TAULA_X, -CZ), (-TAULA_X, CZ),
    (-CX, TAULA_Z), (CX, TAULA_Z),
    (TAULA_X, CZ), (TAULA_X, -CZ),
]
# El sobre: un vuit costats. L'ordre del contorn deixa la cara mirant
# AMUNT (vegeu la nota de la versió vella: al revés, es cou per sota i el
# sobre surt negre).
T.cara("taula", [(x, TAULA_Y, z) for (x, z) in contorn], [(x / 1.2, z / 1.2) for (x, z) in contorn])
T.cara("taula", [(x, TAULA_Y - TAULA_GRUIX, z) for (x, z) in reversed(contorn)], [(0, 0)] * 8)
# El cantell, de color fosc (el cantó de PVC de totes les taules de sessions).
for i in range(len(contorn)):
    (ax, az) = contorn[i]
    (bx, bz) = contorn[(i + 1) % len(contorn)]
    T.cara("cantell", [
        (ax, TAULA_Y, az), (ax, TAULA_Y - TAULA_GRUIX, az),
        (bx, TAULA_Y - TAULA_GRUIX, bz), (bx, TAULA_Y, bz),
    ], [(0, 0)] * 4)
# La caixa de connexions encastada, a la punta dreta (on no hi ha plànol).
T.caixa("alumini", 1.3, 1.5, TAULA_Y, TAULA_Y + 0.006, -0.12, 0.08)
T.caixa("plasticfosc", 1.32, 1.48, TAULA_Y + 0.006, TAULA_Y + 0.008, -0.1, 0.06)
# Dos peus de columna arrodonida amb la base de planxa: una taula de quatre
# potes, des de la càmera, és una gàbia de pals davant de les cames.
for sx in (-1, 1):
    cx = sx * 1.05
    T.cilindre("inox", cx, 0.0, 0.05, TAULA_Y - TAULA_GRUIX, 0.075, 18)
    T.caixa("inox", cx - 0.5, cx + 0.5, TAULA_Y - TAULA_GRUIX - 0.04, TAULA_Y - TAULA_GRUIX, -0.04, 0.04)
    T.caixa("negre", cx - 0.42, cx + 0.42, 0.0, 0.05, -0.36, 0.36)
    T.cilindre("negre", cx, 0.0, 0.05, 0.09, 0.12, 18, r1=0.08)
# La safata de cables per sota del sobre.
T.caixa("negre", -0.9, 0.9, TAULA_Y - TAULA_GRUIX - 0.1, TAULA_Y - TAULA_GRUIX - 0.02, -0.12, 0.12, cares="x- x+ y- z- z+")

# Coses de damunt de la taula: només a les puntes, fora del plànol (que en
# fa 2,18 m al mig) i dels rètols dels noms.
# Una ampolla d'aigua i dos gots a l'esquerra.
T.cilindre("aigua", -1.38, -0.62, TAULA_Y, TAULA_Y + 0.2, 0.035, 14)
T.cilindre("aigua", -1.38, -0.62, TAULA_Y + 0.2, TAULA_Y + 0.25, 0.035, 14, r1=0.014)
T.cilindre("plasticblau", -1.38, -0.62, TAULA_Y + 0.25, TAULA_Y + 0.27, 0.016, 10)
for (gx, gz) in ((-1.26, -0.52), (-1.47, -0.48)):
    T.cilindre("paper", gx, gz, TAULA_Y, TAULA_Y + 0.095, 0.028, 12, tapes=(True, False), r1=0.036)
    T.cilindre("cafe", gx, gz, TAULA_Y + 0.07, TAULA_Y + 0.071, 0.034, 12, tapes=(False, True))
# Un tassó de cafè i una llibreta amb boli a la dreta.
T.cilindre("tasso", 1.42, -0.58, TAULA_Y, TAULA_Y + 0.1, 0.04, 14)
T.cilindre("cafe", 1.42, -0.58, TAULA_Y + 0.085, TAULA_Y + 0.086, 0.037, 14, tapes=(False, True))
T.caixa("tasso", 1.46, 1.48, TAULA_Y + 0.025, TAULA_Y + 0.075, -0.59, -0.57)
T.xf = girat(1.33, 0.62, 0.35)
T.caixa("llibreta", -0.105, 0.105, TAULA_Y, TAULA_Y + 0.012, -0.15, 0.15)
T.caixa("paper", -0.1, 0.1, TAULA_Y + 0.012, TAULA_Y + 0.014, -0.145, 0.145)
T.caixa("tinta", 0.03, 0.04, TAULA_Y + 0.014, TAULA_Y + 0.022, -0.12, 0.12)
T.xf = None

# ===========================================================================
#  9. CADIRES DE RECANVI
#  --------------------------------------------------------------------------
#  Les cadires de la gent les posa el joc (van amb cada figura). Aquí hi ha
#  les de sobra, arrambades a la paret del fons sota el plànol: una sala de
#  sessions sempre en té més que gent.
# ===========================================================================


def cadira(cx, cz, ang):
    """Cadira de sessions: estrella de cinc potes, pistó, seient i respatller entapissats."""
    T.xf = girat(cx, cz, ang)
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.3
        ca, sa = math.cos(a), math.sin(a)
        # La pota: una barra de 30 cm cap a fora, amb la roda a la punta.
        for (r0, r1) in ((0.03, 0.3),):
            pts = []
            for (r, y0) in ((r0, 0.08), (r1, 0.05)):
                pts.append((r * ca, y0, r * sa))
            (x0_, y0_, z0_), (x1_, y1_, z1_) = pts
            w = 0.018
            nx, nz = -sa * w, ca * w
            # Dalt, i els dos costats.
            T.cara("negre", [(x0_ + nx, y0_ + 0.02, z0_ + nz), (x1_ + nx, y1_ + 0.02, z1_ + nz),
                             (x1_ - nx, y1_ + 0.02, z1_ - nz), (x0_ - nx, y0_ + 0.02, z0_ - nz)][::-1], [(0, 0)] * 4)
            T.cara("negre", [(x0_ + nx, y0_, z0_ + nz), (x1_ + nx, y1_, z1_ + nz),
                             (x1_ + nx, y1_ + 0.02, z1_ + nz), (x0_ + nx, y0_ + 0.02, z0_ + nz)], [(0, 0)] * 4)
            T.cara("negre", [(x0_ - nx, y0_, z0_ - nz), (x0_ - nx, y0_ + 0.02, z0_ - nz),
                             (x1_ - nx, y1_ + 0.02, z1_ - nz), (x1_ - nx, y1_, z1_ - nz)], [(0, 0)] * 4)
        T.cilindre("negre", 0.29 * ca, 0.29 * sa, 0.0, 0.05, 0.024, 8)
    T.cilindre("inox", 0, 0, 0.08, 0.4, 0.022, 10)
    T.cilindre("negre", 0, 0, 0.08, 0.2, 0.03, 10)
    T.caixa("negre", -0.12, 0.12, 0.4, 0.43, -0.12, 0.12)
    # Seient entapissat, amb el cantó arrodonit fet de dues capes.
    T.caixa("tapisseria", -0.235, 0.235, 0.43, 0.49, -0.22, 0.24)
    T.caixa("tapisseria", -0.22, 0.22, 0.49, 0.505, -0.205, 0.225)
    # Respatller i la planxa que l'aguanta.
    T.caixa("negre", -0.03, 0.03, 0.44, 0.62, -0.27, -0.24)
    T.xf = (lambda base: (lambda p: base((p[0], 0.62 + (p[1] - 0.62), p[2] + (p[1] - 0.62) * -0.16))))(girat(cx, cz, ang))
    T.caixa("tapisseria", -0.22, 0.22, 0.6, 1.0, -0.3, -0.25)
    T.caixa("tapisseria", -0.205, 0.205, 0.615, 0.985, -0.25, -0.24)
    T.xf = girat(cx, cz, ang)
    # Braços.
    for s in (-1, 1):
        T.caixa("negre", s * 0.25 - 0.015, s * 0.25 + 0.015, 0.45, 0.66, -0.06, -0.02)
        T.caixa("negre", s * 0.25 - 0.03, s * 0.25 + 0.03, 0.66, 0.685, -0.17, 0.15)
    T.xf = None


cadira(-3.4, -3.98, 0.08)
cadira(-2.62, -3.96, -0.06)
cadira(X0 + 0.5, 2.9, math.pi / 2 + 0.25)

# ===========================================================================
#  10. L'APARADOR: CAFETERA, MICROONES I GOTS
#  --------------------------------------------------------------------------
#  Contra la paret de llevant. És el racó que diu que són les tres de la
#  matinada: la cafetera encesa amb la gerra mig plena.
# ===========================================================================

AP_Z0, AP_Z1 = -2.9, -0.4
AX = X1 - 0.6
T.caixa("socol", AX + 0.04, X1 - 0.02, 0.0, 0.1, AP_Z0 + 0.03, AP_Z1 - 0.03, cares="x- z- z+")
T.caixa("fusta", AX, X1 - 0.02, 0.1, 0.88, AP_Z0, AP_Z1, cares="x- z- z+")
T.caixa("taulell", AX - 0.03, X1, 0.88, 0.92, AP_Z0 - 0.03, AP_Z1 + 0.03)
# Quatre portes amb la junta marcada i el tirador d'inox.
for k in range(5):
    z = AP_Z0 + k * (AP_Z1 - AP_Z0) / 4
    T.caixa("junta", AX - 0.002, AX, 0.12, 0.86, z - 0.004, z + 0.004)
for k in range(4):
    z = AP_Z0 + (k + 0.5) * (AP_Z1 - AP_Z0) / 4 + (0.22 if k % 2 == 0 else -0.22)
    T.caixa("inox", AX - 0.035, AX - 0.025, 0.62, 0.8, z - 0.006, z + 0.006)
    T.caixa("inox", AX - 0.03, AX, 0.62, 0.63, z - 0.006, z + 0.006)
    T.caixa("inox", AX - 0.03, AX, 0.79, 0.8, z - 0.006, z + 0.006)

TY = 0.92
# La cafetera de filtre: cos, capçal, placa calenta, gerra de vidre amb cafè
# i el pilot vermell.
CFX, CFZ = X1 - 0.3, -2.35
T.caixa("cafetera", CFX - 0.12, CFX + 0.16, TY, TY + 0.36, CFZ - 0.13, CFZ + 0.13, cares="x- x+ z- z+ y+")
T.caixa("cafetera", CFX - 0.2, CFX + 0.16, TY + 0.3, TY + 0.38, CFZ - 0.13, CFZ + 0.13)
T.caixa("cafetera", CFX - 0.2, CFX + 0.16, TY, TY + 0.03, CFZ - 0.13, CFZ + 0.13)
T.cilindre("vidre", CFX - 0.1, CFZ, TY + 0.03, TY + 0.2, 0.075, 16, tapes=(True, False), r1=0.065)
T.cilindre("cafe", CFX - 0.1, CFZ, TY + 0.031, TY + 0.11, 0.073, 16, tapes=(False, True), r1=0.07)
T.cilindre("negre", CFX - 0.1, CFZ, TY + 0.2, TY + 0.23, 0.055, 16)
T.caixa("negre", CFX - 0.2, CFX - 0.17, TY + 0.06, TY + 0.18, CFZ - 0.012, CFZ + 0.012)
T.caixa("pilot", CFX - 0.205, CFX - 0.2, TY + 0.33, TY + 0.35, CFZ + 0.06, CFZ + 0.09)
# Torre de gots de plàstic i el sucrer.
for k in range(3):
    T.cilindre("paper", X1 - 0.32 + k * 0.0, -1.85 + k * 0.09, TY, TY + 0.2 - k * 0.03, 0.033, 12, r1=0.04)
T.cilindre("vidre", X1 - 0.42, -1.6, TY, TY + 0.11, 0.045, 14)
T.cilindre("inox", X1 - 0.42, -1.6, TY + 0.11, TY + 0.13, 0.047, 14)
# El microones.
MZ0, MZ1 = -1.35, -0.75
T.caixa("electro", X1 - 0.5, X1 - 0.08, TY, TY + 0.3, MZ0, MZ1)
T.pla("vidrefosc", "x", X1 - 0.502, TY + 0.05, TY + 0.25, MZ0 + 0.04, MZ1 - 0.17, -1, uv_metre)
T.pla("plasticfosc", "x", X1 - 0.502, TY + 0.05, TY + 0.25, MZ1 - 0.15, MZ1 - 0.03, -1, uv_metre)
T.pla("pantallacafe", "x", X1 - 0.503, TY + 0.2, TY + 0.235, MZ1 - 0.13, MZ1 - 0.05, -1, uv_metre)
T.caixa("electro", X1 - 0.52, X1 - 0.5, TY + 0.06, TY + 0.24, MZ1 - 0.19, MZ1 - 0.17)
# Rotllo de paper de cuina.
T.cilindre("paper", X1 - 0.25, -0.55, TY, TY + 0.26, 0.06, 14)

# El tauler de suro sobre l'aparador, amb avisos i el calendari del torn.
T.caixa("suro", X1 - 0.03, X1, 1.32, 2.12, -2.72, -1.25, cares="x- y- y+ z- z+")
for (z, y0, w, h) in ((-2.6, 1.42, 0.3, 0.42), (-2.22, 1.62, 0.21, 0.3), (-1.95, 1.4, 0.3, 0.21),
                      (-1.62, 1.55, 0.3, 0.42), (-2.55, 1.9, 0.42, 0.16)):
    T.pla("paper", "x", X1 - 0.032, y0, y0 + h, z, z + w, -1, uv_metre)
    T.cilindre("vermell", X1 - 0.04, z + w / 2, y0 + h - 0.03, y0 + h - 0.02, 0.008, 6)

# El dispensador d'aigua, a la cantonada del fons de llevant.
DZ = -3.78
T.caixa("electro", X1 - 0.42, X1 - 0.08, 0.0, 1.02, DZ - 0.17, DZ + 0.17)
T.caixa("plasticfosc", X1 - 0.43, X1 - 0.41, 0.72, 0.9, DZ - 0.1, DZ + 0.1)
T.caixa("inox", X1 - 0.46, X1 - 0.41, 0.78, 0.81, DZ - 0.06, DZ - 0.03)
T.caixa("inox", X1 - 0.46, X1 - 0.41, 0.78, 0.81, DZ + 0.03, DZ + 0.06)
T.caixa("plasticfosc", X1 - 0.45, X1 - 0.41, 0.32, 0.34, DZ - 0.12, DZ + 0.12)
T.cilindre("aigua", X1 - 0.25, DZ, 1.02, 1.42, 0.135, 18)
T.cilindre("aigua", X1 - 0.25, DZ, 1.42, 1.5, 0.135, 18, r1=0.05)

# ===========================================================================
#  11. LA PLANTA DE LA CANTONADA (ponent, entre la paret del fons i la finestra)
# ===========================================================================

PCX, PCZ = X0 + 0.38, -2.45
T.cilindre("test", PCX, PCZ, 0.0, 0.42, 0.17, 18, tapes=(True, False), r1=0.21)
T.cilindre("test", PCX, PCZ, 0.42, 0.46, 0.22, 18, tapes=(False, False))
T.cilindre("terraplanta", PCX, PCZ, 0.4, 0.401, 0.2, 18, tapes=(False, True))
T.cilindre("tija", PCX, PCZ, 0.4, 1.25, 0.018, 7)
for k in range(46):
    # Fulles de ficus: una forma de llàgrima, en espiral i caient cap a fora.
    h = 0.62 + 0.85 * (k / 46) ** 0.8
    a = k * 2.39996
    r = 0.06 + 0.24 * (1 - abs(h - 1.05) / 0.6)
    bx, bz = PCX + math.cos(a) * 0.03, PCZ + math.sin(a) * 0.03
    tx, tz = PCX + math.cos(a) * r, PCZ + math.sin(a) * r
    ty = h - 0.06 - 0.08 * random.random()
    ux, uz = -math.sin(a) * 0.045, math.cos(a) * 0.045
    mx, mz, my = (bx + tx) / 2, (bz + tz) / 2, (h + ty) / 2 + 0.02
    T.cara("fulla", [(bx, h - 0.04, bz), (mx + ux, my, mz + uz), (tx, ty, tz), (mx - ux, my, mz - uz)], [(0, 0)] * 4)

print("· geometria: %d materials" % len(T.buf))

# ===========================================================================
#  12. ELS RÈTOLS, EN CATALÀ
#  --------------------------------------------------------------------------
#  Text de Blender convertit a malla. Cada rètol diu on ets o què fas,
#  com a un hospital de debò: res de text decoratiu en anglès.
# ===========================================================================


def text(cadena, mat, x, y, z, mida, paret, gruix=0.0015, alinea="CENTER"):
    """Un text enganxat a una paret. `paret`: 'fons' (mira +Z), 'llevant' (−X), 'ponent' (+X)."""
    cu = bpy.data.curves.new(type="FONT", name="t")
    cu.body = cadena
    cu.size = mida
    cu.align_x = alinea
    cu.align_y = "CENTER"
    cu.extrude = gruix
    cu.resolution_u = 3
    ob = bpy.data.objects.new("t", cu)
    bpy.context.collection.objects.link(ob)
    gir_z = {"fons": 0.0, "llevant": -math.pi / 2, "ponent": math.pi / 2}[paret]
    ob.rotation_euler = (math.pi / 2, 0.0, gir_z)
    ob.location = vb(x, y, z)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    ob.data.materials.clear()
    # Els textos NO es couen: són lletres de mig centímetre, i al mapa de
    # llum hi tocarien un parell de píxels barrejats amb el fons (a la
    # primera prova, la «L» de PLÀNOL s'havia fos amb la franja verda). Van
    # a part, amb el sufix `-text`, i el joc els pinta amb el seu color i
    # una llum fixa: un rètol s'ha de llegir.
    ob.data.materials.append(material(mat if mat in EMISSORS else mat + "-text"))
    solts.append(ob)
    return ob


# Els materials es creen a demanda (els textos en necessiten abans del final).
ALBEDO = 0.68


def lin(c):
    """sRGB → lineal: els colors d'aquí s'escriuen com es veuen."""
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


COLORS = {
    # Les grans superfícies: el joc hi posa la textura; aquí són el rebot.
    "paret": (0.80, 0.84, 0.82), "terra": (0.64, 0.68, 0.66), "sostre": (0.86, 0.88, 0.88),
    "socol": (0.24, 0.27, 0.27), "cornisa": (0.86, 0.88, 0.88), "passama": (0.62, 0.66, 0.66),
    "carcassa": (0.86, 0.88, 0.89), "reixeta": (0.82, 0.84, 0.85),
    "marc": (0.72, 0.75, 0.76), "alumini": (0.70, 0.72, 0.74), "inox": (0.72, 0.74, 0.75),
    "ampit": (0.86, 0.87, 0.86), "radiador": (0.90, 0.91, 0.90), "lamel": (0.86, 0.87, 0.85),
    "cordo": (0.80, 0.80, 0.78), "porta": (0.52, 0.62, 0.62), "tancaportes": (0.62, 0.64, 0.66),
    "finestra": (0.04, 0.06, 0.09), "vidrefosc": (0.10, 0.13, 0.15), "vidre": (0.70, 0.78, 0.80),
    "aigua": (0.55, 0.72, 0.86), "plasticblau": (0.15, 0.35, 0.75),
    "taula": (0.68, 0.61, 0.52), "cantell": (0.22, 0.22, 0.23),
    "fusta": (0.58, 0.47, 0.36), "taulell": (0.86, 0.86, 0.84), "junta": (0.20, 0.17, 0.14),
    "suro": (0.64, 0.50, 0.33), "paper": (0.94, 0.94, 0.92), "llibreta": (0.18, 0.30, 0.48),
    "cafetera": (0.12, 0.13, 0.14), "cafe": (0.16, 0.08, 0.04), "tasso": (0.90, 0.90, 0.88),
    "electro": (0.90, 0.91, 0.91), "negre": (0.07, 0.07, 0.08), "plastic": (0.92, 0.92, 0.90),
    "plasticfosc": (0.14, 0.15, 0.16), "marcpantalla": (0.06, 0.06, 0.07), "pantalla": (0.05, 0.07, 0.08),
    "canal": (0.92, 0.92, 0.90), "paperera": (0.50, 0.54, 0.56),
    "pissarra": (0.95, 0.96, 0.96), "tinta": (0.10, 0.22, 0.62), "tintavermella": (0.75, 0.10, 0.12),
    "esfera": (0.95, 0.95, 0.93), "vermell": (0.85, 0.12, 0.12), "extintor": (0.80, 0.07, 0.07),
    "verdsegur": (0.0, 0.55, 0.30), "plasala": (0.80, 0.88, 0.86), "lletra": (0.10, 0.13, 0.14),
    "lletrablanca": (0.97, 0.97, 0.97),
    "tapisseria": (0.17, 0.32, 0.36), "test": (0.30, 0.31, 0.32), "terraplanta": (0.12, 0.09, 0.06),
    "tija": (0.30, 0.22, 0.14), "fulla": (0.18, 0.36, 0.16),
}
# Els que fan llum: no es couen, es dibuixen encesos. El difusor dels tubs és
# qui il·lumina la sala durant la cocció.
EMISSORS = {
    "llum": ((0.93, 0.97, 1.0), 1.0),
    "pilot": ((1.0, 0.18, 0.12), 4.0),
    "pilotverd": ((0.2, 1.0, 0.4), 3.0),
    "sortida": ((0.05, 0.75, 0.32), 1.6),
    "retolblanc": ((1.0, 1.0, 1.0), 1.4),
    "pantallacafe": ((0.35, 1.0, 0.6), 1.5),
}
RUGOSITAT = {"terra": 0.32, "passama": 0.45, "cafetera": 0.35, "electro": 0.4, "tasso": 0.3,
             "plastic": 0.5, "extintor": 0.35, "porta": 0.5, "inox": 0.3, "alumini": 0.35, "taula": 0.35, "pissarra": 0.15, "vidre": 0.05,
             "aigua": 0.08, "taulell": 0.3, "marcpantalla": 0.25, "vidrefosc": 0.1}
METALL = {"inox": 0.85, "alumini": 0.8, "marc": 0.3, "carcassa": 0.5, "radiador": 0.2}
materials = {}


def material(nom):
    if nom in materials:
        return materials[nom]
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if nom in EMISSORS:
        col, forca = EMISSORS[nom]
        nodes.remove(bsdf)
        em = nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = (col[0], col[1], col[2], 1.0)
        em.inputs[1].default_value = forca
        m.node_tree.links.new(em.outputs[0], nodes.get("Material Output").inputs[0])
    else:
        c = COLORS.get(nom[:-5] if nom.endswith("-text") else nom, (0.6, 0.62, 0.62))
        bsdf.inputs["Base Color"].default_value = (lin(c[0]) * ALBEDO, lin(c[1]) * ALBEDO, lin(c[2]) * ALBEDO, 1.0)
        bsdf.inputs["Roughness"].default_value = RUGOSITAT.get(nom, 0.75)
        bsdf.inputs["Metallic"].default_value = METALL.get(nom, 0.0)
    materials[nom] = m
    return m


# Sobre la porta (cara de dins): SORTIDA en blanc damunt del verd encès.
text("SORTIDA", "retolblanc", SX0 - 0.002, 2.36, 1.5, 0.13, "llevant", gruix=0.001)
# El senyal de l'extintor.
text("EXTINTOR", "lletrablanca", X1 - 0.014, 1.62, EZ, 0.055, "llevant", gruix=0.0008)
# El nom de la sala, en lletres corpòries sobre el plànol d'evacuació.
text("SALA DE SESSIONS", "lletra", (PL_X0 + PL_X1) / 2, 2.62, Z0 + 0.006, 0.12, "fons", gruix=0.005)
text("GUÀRDIA DE NIT", "lletra", (PL_X0 + PL_X1) / 2, 2.5, Z0 + 0.005, 0.065, "fons", gruix=0.004)
# El plànol d'evacuació.
text("PLÀNOL D'EVACUACIÓ", "lletrablanca", (PL_X0 + PL_X1) / 2, PL_Y1 - 0.075, PZ + 0.004, 0.068, "fons", gruix=0.0005)
if planta:
    a, b = pl(-18, 9)
    text("VOSTÈ ÉS AQUÍ", "vermell", a + 0.04, b + 0.005, PZ + 0.005, 0.03, "fons", gruix=0.0005, alinea="LEFT")
text("En cas d'emergència: 112 · Seguretat ext. 4400", "lletra", (PL_X0 + PL_X1) / 2, PL_Y0 + 0.07,
     PZ + 0.004, 0.028, "fons", gruix=0.0005)
# La pissarra del torn, escrita a mà (amb la lletra de Blender, que és el
# que hi ha): els llits, qui és a cada sala i l'avís de sempre.
PZB = Z0 + 0.022
text("TORN DE NIT · 19/10", "tinta", 2.08, 1.98, PZB, 0.075, "fons", gruix=0.0004, alinea="LEFT")
for (k, (sala, n)) in enumerate((("UCI", "4 llits"), ("Urgències", "4 llits"), ("Quiròfan", "en espera"))):
    yk = 1.645 - k * 0.15
    text(sala, "tinta", 2.12, yk, PZB, 0.05, "fons", gruix=0.0004, alinea="LEFT")
    text(n, "tinta", 2.78, yk, PZB, 0.05, "fons", gruix=0.0004, alinea="LEFT")
text("Mireu les fitxes!", "tintavermella", 2.1, 1.14, PZB, 0.058, "fons", gruix=0.0004, alinea="LEFT")
# La placa del dispensador i la de la cafetera.
text("AIGUA", "lletra", X1 - 0.425, 0.95, DZ, 0.04, "llevant", gruix=0.0005)
text("CAFÈ", "lletrablanca", CFX - 0.202, TY + 0.34, CFZ - 0.05, 0.03, "llevant", gruix=0.0003)

# ===========================================================================
#  A BLENDER: una malla per material, i totes fosses en una sola peça
# ===========================================================================

objectes = []
for nom, b in sorted(T.buf.items()):
    malla = bpy.data.meshes.new(nom)
    malla.from_pydata(b["v"], [], b["f"])
    malla.update()
    capa = malla.uv_layers.new(name="UVMap")
    for i, dada in enumerate(capa.data):
        dada.uv = b["uv"][i]
    obj = bpy.data.objects.new(nom, malla)
    obj.data.materials.append(material(nom))
    bpy.context.collection.objects.link(obj)
    objectes.append(obj)
for o in solts:
    if "UVMap" not in o.data.uv_layers:
        o.data.uv_layers.new(name="UVMap")
    objectes.append(o)
for o in objectes:
    for poli in o.data.polygons:
        poli.use_smooth = False


def fa_llum(o):
    return o.data.materials and o.data.materials[0] and o.data.materials[0].name in EMISSORS


def ajunta(llista, nom):
    bpy.ops.object.select_all(action="DESELECT")
    for o in llista:
        o.select_set(True)
    bpy.context.view_layer.objects.active = llista[0]
    if len(llista) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = nom
    o.data.name = nom
    return o


textos = [o for o in solts if not fa_llum(o)]
cuits = [o for o in objectes if not fa_llum(o) and o not in textos]
emissors = [o for o in objectes if fa_llum(o)]
sala = ajunta(cuits, "sala")
llums_ob = ajunta(emissors, "emissors") if emissors else None
rotuls_ob = ajunta(textos, "rotuls") if textos else None
bm = bmesh.new()
bm.from_mesh(sala.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
bm.to_mesh(sala.data)
bm.free()
print("  sala: %d cares, %d vèrtexs, %d materials" % (len(sala.data.polygons), len(sala.data.vertices), len(sala.data.materials)))

# ---------------------------------------------------------- el desplegat
for uv in list(sala.data.uv_layers):
    if uv.name != "UVMap":
        sala.data.uv_layers.remove(uv)
capa = sala.data.uv_layers.new(name="llum")
bpy.ops.object.select_all(action="DESELECT")
sala.select_set(True)
bpy.context.view_layer.objects.active = sala
sala.data.uv_layers.active = capa
t0 = time.time()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=MARGE_UV, area_weight=0.0,
                         correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")
# La resolució es reparteix on mira la càmera: la paret del fons, el terra
# i la taula es queden la resolució sencera; el sostre i la paret de darrere
# de la càmera, menys; les peces petites, menys encara.
bm = bmesh.new()
bm.from_mesh(sala.data)
uvl = bm.loops.layers.uv["llum"]
bm.faces.ensure_lookup_table()
pare = list(range(len(bm.faces)))


def arrel(i):
    while pare[i] != i:
        pare[i] = pare[pare[i]]
        i = pare[i]
    return i


for e in bm.edges:
    if len(e.link_faces) != 2:
        continue
    f1, f2 = e.link_faces
    la = [l for l in f1.loops if l.edge == e][0]
    lb = [l for l in f2.loops if l.edge == e][0]
    if (la[uvl].uv - lb.link_loop_next[uvl].uv).length < 1e-6 and \
            (la.link_loop_next[uvl].uv - lb[uvl].uv).length < 1e-6:
        pare[arrel(f1.index)] = arrel(f2.index)
illes = {}
for f in bm.faces:
    illes.setdefault(arrel(f.index), []).append(f)
noms_mat = [m.name if m else "" for m in sala.data.materials]
GRANS = ("paret", "terra", "taula", "passama", "socol", "pissarra", "paper", "fusta")
for cares in illes.values():
    f0 = cares[0]
    n = noms_mat[f0.material_index] if f0.material_index < len(noms_mat) else ""
    cen = f0.calc_center_median()
    # Coordenades de Blender: la paret de darrere la càmera és y = −Z1.
    if n == "sostre" or (n == "paret" and cen.y < -(Z1 - 0.05)):
        k = 0.45
    elif n in GRANS:
        k = 1.0
    else:
        k = 0.55
    if k == 1.0:
        continue
    us = [l[uvl].uv.x for f in cares for l in f.loops]
    vs = [l[uvl].uv.y for f in cares for l in f.loops]
    cu, cv = (min(us) + max(us)) / 2, (min(vs) + max(vs)) / 2
    for f in cares:
        for l in f.loops:
            l[uvl].uv.x = cu + (l[uvl].uv.x - cu) * k
            l[uvl].uv.y = cv + (l[uvl].uv.y - cv) * k
bm.to_mesh(sala.data)
bm.free()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
try:
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, margin=MARGE_UV)
except TypeError:
    bpy.ops.uv.pack_islands(rotate=True, margin=MARGE_UV)
bpy.ops.object.mode_set(mode="OBJECT")
sala.data.uv_layers.active = sala.data.uv_layers["UVMap"]
print("  %d illes, desplegat en %.0f s" % (len(illes), time.time() - t0))

# ===========================================================================
#  LA LLUM, CUITA EN UN MAPA (Cycles a la gràfica)
# ===========================================================================

esc = bpy.context.scene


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

# La nit de fora: un cel molt fluix i blavós que entra per sota la persiana.
mon = bpy.data.worlds.new("nit")
esc.world = mon
mon.use_nodes = True
mon.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.08, 0.13, 1.0)
mon.node_tree.nodes["Background"].inputs[1].default_value = 0.08

# Els fluorescents, com a llums d'àrea dins de cada buit, mirant avall. Els
# dos del fons (sobre la pantalla) una mica més forts que els de la càmera:
# de nit, a la sala de sessions, s'encén la meitat de dalt i la de la porta
# a mitja llum. És el que dona la caiguda de llum cap a la càmera.
for (lx, lz) in LLUMS:
    dada = bpy.data.lights.new(name="fluor", type="AREA")
    dada.shape = "RECTANGLE"
    dada.size = LLUM_LLARG
    dada.size_y = LLUM_AMPLE
    dada.energy = 150.0 if lz < 0 else 85.0
    dada.color = (0.93, 0.97, 1.0)
    ob = bpy.data.objects.new("fluor", dada)
    ob.location = vb(lx, ALT + 0.03, lz)
    bpy.context.collection.objects.link(ob)
# La cafetera i la sortida fan una mica de llum de color al seu racó.
for (pos, col, en, mida) in (((X1 - 0.12, 2.36, 1.5), (0.1, 1.0, 0.4), 4.0, 0.3),
                             ((X1 - 0.55, TY + 0.34, -2.28), (1.0, 0.3, 0.15), 0.6, 0.05)):
    dada = bpy.data.lights.new(name="color", type="AREA")
    dada.size = mida
    dada.energy = en
    dada.color = col
    ob = bpy.data.objects.new("color", dada)
    ob.location = vb(*pos)
    ob.rotation_euler = (0, math.pi / 2, 0)
    bpy.context.collection.objects.link(ob)

if not SENSE_LLUM:
    print("· cocció del mapa de llum (%d mostres, %d px)" % (MOSTRES, MIDA_MAPA))
    t0 = time.time()
    esc.cycles.samples = MOSTRES
    esc.cycles.max_bounces = 5
    esc.cycles.diffuse_bounces = 4
    esc.cycles.glossy_bounces = 1
    esc.cycles.use_denoising = False
    cru = bpy.data.images.new("llum-cru", MIDA_MAPA, MIDA_MAPA, alpha=True, float_buffer=True)
    cru.generated_color = (0, 0, 0, 0)
    for mt in sala.data.materials:
        nd = mt.node_tree.nodes.new("ShaderNodeTexImage")
        nd.image = cru
        nd.name = "cocció"
        mt.node_tree.nodes.active = nd
    esc.render.bake.use_pass_direct = True
    esc.render.bake.use_pass_indirect = True
    esc.render.bake.use_pass_color = False   # irradiància pura: el color el posa el joc
    esc.render.bake.target = "IMAGE_TEXTURES"
    esc.render.bake.margin = 6
    esc.render.bake.use_clear = True
    bpy.ops.object.select_all(action="DESELECT")
    sala.select_set(True)
    bpy.context.view_layer.objects.active = sala
    bpy.ops.object.bake(type="DIFFUSE", uv_layer="llum", margin=6, use_clear=True)
    print("  cuit en %.0f s" % (time.time() - t0))

    import numpy as np
    px = np.empty(MIDA_MAPA * MIDA_MAPA * 4, dtype=np.float32)
    cru.pixels.foreach_get(px)
    px = px.reshape(MIDA_MAPA, MIDA_MAPA, 4)
    tocat = px[..., 3] > 0.5
    rgb = px[..., :3].copy()

    # El soroll: l'OIDN de Blender pel compositor (la mateixa volta que fa
    # `hospital.py`); si no hi és, un desenfocament que no surt de les illes.
    netejat = False
    try:
        esc.use_nodes = True
        arbre = esc.node_tree
        for n_ in list(arbre.nodes):
            arbre.nodes.remove(n_)
        ni = arbre.nodes.new("CompositorNodeImage")
        ni.image = cru
        nd = arbre.nodes.new("CompositorNodeDenoise")
        try:
            nd.use_hdr = True
            nd.prefilter = "ACCURATE"
        except Exception:  # noqa: BLE001
            pass
        nv = arbre.nodes.new("CompositorNodeViewer")
        nc = arbre.nodes.new("CompositorNodeComposite")
        arbre.links.new(ni.outputs["Image"], nd.inputs["Image"])
        arbre.links.new(nd.outputs["Image"], nv.inputs["Image"])
        arbre.links.new(nd.outputs["Image"], nc.inputs["Image"])
        esc.render.resolution_x = MIDA_MAPA
        esc.render.resolution_y = MIDA_MAPA
        esc.render.resolution_percentage = 100
        esc.render.engine = "BLENDER_WORKBENCH"
        cd = bpy.data.cameras.new("buida")
        cam = bpy.data.objects.new("buida", cd)
        esc.collection.objects.link(cam)
        esc.camera = cam
        cam.location = (0, 0, -500)
        sala.hide_render = True
        for o_ in (llums_ob, rotuls_ob):
            if o_:
                o_.hide_render = True
        t1 = time.time()
        bpy.ops.render.render()
        vis = bpy.data.images["Viewer Node"]
        print("  visor del compositor: %s" % (tuple(vis.size),))
        if tuple(vis.size) == (MIDA_MAPA, MIDA_MAPA):
            dn = np.empty(MIDA_MAPA * MIDA_MAPA * 4, dtype=np.float32)
            vis.pixels.foreach_get(dn)
            dn = dn.reshape(MIDA_MAPA, MIDA_MAPA, 4)[..., :3]
            if np.isfinite(dn).all() and dn[tocat].mean() > 0:
                rgb = np.where(tocat[..., None], dn, rgb)
                netejat = True
                print("  soroll tret amb OIDN en %.0f s" % (time.time() - t1))
        sala.hide_render = False
        for o_ in (llums_ob, rotuls_ob):
            if o_:
                o_.hide_render = False
        bpy.data.objects.remove(cam, do_unlink=True)
        esc.use_nodes = False
        esc.render.engine = "CYCLES"
    except Exception as e:  # noqa: BLE001
        print("  sense denoiser (%s)" % e)
    if not netejat:
        acc = np.zeros_like(rgb)
        wacc = np.zeros(tocat.shape, dtype=np.float32)
        pes = tocat.astype(np.float32)
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                w = math.exp(-(dx * dx + dy * dy) / 2.88)
                acc += np.roll(np.roll(rgb * pes[..., None], dy, 0), dx, 1) * w
                wacc += np.roll(np.roll(pes, dy, 0), dx, 1) * w
        rgb = np.where(tocat[..., None], acc / np.maximum(wacc, 1e-6)[..., None], rgb)
        print("  soroll tret amb el desenfocament")

    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    norm = max(1e-6, float(np.quantile(lum[tocat], PERCENTIL)))
    lin_ = MINIM + (1.0 - MINIM) * (rgb / norm)
    enc = np.clip(lin_ / MARGE_LLUM, 0.0, 1.0) ** (1.0 / 2.2)
    print("  percentil %.2f: %.4f · marge ×%.1f · mínim %.2f" % (PERCENTIL, norm, MARGE_LLUM, MINIM))
    # Fora de les illes, el veí: el JPEG barreja blocs de 8×8.
    mascara = tocat.copy()
    for _ in range(8):
        for (dy, dx) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            vei = np.roll(np.roll(mascara, dy, 0), dx, 1)
            col = np.roll(np.roll(enc, dy, 0), dx, 1)
            nou = vei & ~mascara
            enc[nou] = col[nou]
            mascara |= nou
    final = bpy.data.images.new("sala-llum", MIDA_MAPA, MIDA_MAPA, alpha=False)
    out = np.ones((MIDA_MAPA, MIDA_MAPA, 4), dtype=np.float32)
    out[..., :3] = enc
    final.pixels.foreach_set(out.ravel())
    ruta_mapa = os.path.join(os.path.dirname(os.path.abspath(RUTA_SURT)), "sala-reunions-llum.jpg")
    final.filepath_raw = ruta_mapa
    final.file_format = "JPEG"
    esc.render.image_settings.quality = 88
    final.save()
    mapa = bpy.data.images.load(ruta_mapa)
    print("  mapa de llum: %.2f MB" % (os.path.getsize(ruta_mapa) / 1048576))
    # El mapa viatja a l'EMISSIÓ dels materials, per la segona capa d'UV: és
    # l'única manera que té el glTF de portar una segona textura per
    # material sense extensions, i `reunio3d.js` el treu d'allà.
    for mt in sala.data.materials:
        nodes = mt.node_tree.nodes
        for n_ in [n_ for n_ in nodes if n_.name == "cocció"]:
            nodes.remove(n_)
        bsdf = nodes.get("Principled BSDF")
        if not bsdf:
            continue
        uvn = nodes.new("ShaderNodeUVMap")
        uvn.uv_map = "llum"
        tx = nodes.new("ShaderNodeTexImage")
        tx.image = mapa
        mt.node_tree.links.new(uvn.outputs["UV"], tx.inputs["Vector"])
        mt.node_tree.links.new(tx.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0

# ===========================================================================
#  LA PROVA DE VISTA (opcional): des de la càmera del joc, amb Cycles
# ===========================================================================

if MIRA:
    cd = bpy.data.cameras.new("joc")
    cd.sensor_fit = "VERTICAL"
    cd.angle_y = math.radians(46)
    cam = bpy.data.objects.new("joc", cd)
    esc.collection.objects.link(cam)
    cam.location = vb(0, 2.56, 3.88)
    # Mira cap a (0, 1.10, −1.0) com `CAM_MIRA` de `reunio3d.js`.
    import mathutils
    dirv = mathutils.Vector(vb(0, 1.10, -1.0)) - mathutils.Vector(vb(0, 2.56, 3.88))
    cam.rotation_euler = dirv.to_track_quat("-Z", "Y").to_euler()
    esc.camera = cam
    esc.render.engine = "CYCLES"
    esc.cycles.samples = 64
    esc.cycles.use_denoising = True
    esc.render.resolution_x = 1280
    esc.render.resolution_y = 500
    esc.render.resolution_percentage = 100
    esc.render.filepath = os.path.abspath(MIRA)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)

# ===========================================================================
#  EXPORTACIÓ
# ===========================================================================

print("· exportació")
for o in list(bpy.data.objects):
    if o.type == "LIGHT":
        bpy.data.objects.remove(o, do_unlink=True)
opcions = {
    "filepath": os.path.abspath(RUTA_SURT),
    "export_format": "GLB",
    "use_selection": False,
    "export_apply": True,
    "export_yup": True,
    # Ara SÍ que calen: el joc dibuixa amb un material que reflecteix.
    "export_normals": True,
    "export_texcoords": True,
    "export_materials": "EXPORT",
    "export_image_format": "AUTO",
    "export_cameras": False,
    "export_lights": False,
    "export_animations": False,
    "export_skins": False,
    "export_morph": False,
    "export_extras": False,
    "export_vertex_color": "NONE",
    "export_attributes": False,
}
conegudes = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
opcions = {k: v for k, v in opcions.items() if k in conegudes}
bpy.ops.export_scene.gltf(**opcions)

mida = os.path.getsize(os.path.abspath(RUTA_SURT))
print("FET: %s · %.2f MB · %d cares · %d materials"
      % (RUTA_SURT, mida / 1048576, len(sala.data.polygons), len(sala.data.materials)))
