# -*- coding: utf-8 -*-
"""
===========================================================================
CODI VERMELL — la gent, modelada, amb esquelet i animada amb Blender
---------------------------------------------------------------------------
Germà de `hospital.py`. Aquell fa l'edifici; aquest fa la gent que hi ha a
dins. S'executa igual: sense finestra i sense tocar res a mà.

    blender --background --factory-startup --python persones.py -- \
            --surt persones.glb [--mira carpeta] [--mostres 64] [--sense-llum]

QUÈ SURT D'AQUÍ
---------------
Un sol `.glb` amb:

  · DOTZE COSSOS AMB PELL (`cos.<ofici>.<h|d>`): el cos sencer d'una
    persona —tronc, cames, braços, mans amb dits, sabates i la roba de
    l'ofici— en UNA malla contínua i amb pesos d'esquelet. Sis oficis
    (metge, infermer, zelador, pacient, periodista, familiar) per dues
    siluetes (home i dona).
  · LES PECES RÍGIDES DEL CAP (`cap.*`): la cara, els ulls, les celles, la
    boca, quatre pentinats, el gorro de quiròfan i les dues mascaretes.
    Van rígides a posta: el cap no es deforma, gira sencer.
  · L'ESQUELET (`maluc`, `tronc`, `pit`, `cap`, `ull0/1`, `brac0/1`,
    `avantbrac0/1`, `ma0/1`, `cuixa0/1`, `canya0/1`, `peu0/1`).
  · LES ANIMACIONS: quiet, camina, ajup (canviar la fitxa), cura, mira,
    assegut, gesticula, vota i respira (els ferits).
  · UN LLIT D'HOSPITAL modelat (`llit`), el que fan servir els ferits.

LA DECISIÓ QUE HO LLIGA TOT: L'ESQUELET ÉS EL DEL JOC
-----------------------------------------------------
`public/personatges.js` ja té un esquelet: grups d'articulació (maluc,
tronc, colzes, genolls...) que les postures del joc giren a mà, i que
`llits.js` i `reunio3d.js` també giren. Si el model portés un esquelet
DIFERENT, totes aquestes postures s'haurien de tornar a fer.

Per això els ossos d'aquí són EXACTAMENT els grups del joc: mateixos noms,
mateixes posicions (les cotes de sota surten de `personatges.js`) i
ORIENTACIÓ DE REPÒS NUL·LA. Un os de Blender apuntant amunt (+Z) i sense
gir té els eixos locals iguals als del joc (X dreta, Y amunt, Z endavant),
i l'exportador de glTF el treu amb rotació identitat (comprovat: un gir de
0,5 rad en X a Blender arriba com a quaternió (0,247, 0, 0, 0,969)). Per
tant:

  · el joc pot fer servir els SEUS grups com a ossos de la malla amb pell:
    una postura escrita a mà (`b.rotation.x = -0.6`) deforma el cos modelat
    igual que abans movia una capsa;
  · i una animació de Blender es pot reproduir amb l'`AnimationMixer` de
    Three damunt dels MATEIXOS grups, sense cap conversió.

Les dues coses conviuen: qui vol animació de Blender la demana, i qui fa
la seva postura a mà la continua fent.

COORDENADES
-----------
Es construeix en coordenades DE JOC (X dreta, Y amunt, Z endavant, cap on
mira la figura) i `vb()` les passa a Blender, que és Z-amunt. Amb
`export_yup=True` arriben al joc tal qual. Igual que a `hospital.py`.

LA LLUM
-------
No es cou cap llum direccional —la gent es gira i camina—, però sí
l'OCLUSIÓ AMBIENTAL (sota la barbeta, aixelles, entrecuix, conques dels
ulls) com a color de vèrtex. Es cou amb la figura dreta i amb Cycles a la
gràfica. Al joc multiplica el color del material.
===========================================================================
"""

import bpy
import bmesh
import math
import os
import sys
import time

import mathutils

# --------------------------------------------------------------- arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(nom, per_defecte=None):
    if nom in argv:
        return argv[argv.index(nom) + 1]
    return per_defecte


RUTA_SURT = arg("--surt", "persones.glb")
MOSTRES = int(arg("--mostres", "64"))
SENSE_LLUM = "--sense-llum" in argv
MIRA = arg("--mira")            # carpeta on deixar les proves de vista
# L'oclusió: com de fosc pot arribar a ser un racó, i fins on mira.
MINIM = float(arg("--minim", "0.5"))
ABAST = float(arg("--abast", "0.25"))
FPS = 30

# ===========================================================================
#  COTES — surten de `public/personatges.js` i NO es poden inventar
# ===========================================================================
CUIXA = 0.40
CANYA = 0.44
MALUC = CUIXA + CANYA        # 0,84
BRAC = 0.30
AVANTBRAC = 0.27
TURMELL = 0.07               # on gira el peu: l'os nou que el joc no tenia

# Ossos: nom -> (pare, posició de repòs en coordenades de joc). L'ordre és
# el de creació (cap pare abans que el seu fill).
OSSOS = [
    ("maluc", None, (0.0, MALUC, 0.0)),
    ("tronc", "maluc", (0.0, MALUC, 0.0)),
    ("pit", "tronc", (0.0, MALUC + 0.44, 0.0)),
    ("cap", "tronc", (0.0, MALUC + 0.675, 0.0)),
    ("ull0", "cap", (-0.042, MALUC + 0.675 + 0.095, 0.099)),
    ("ull1", "cap", (0.042, MALUC + 0.675 + 0.095, 0.099)),
]
for i, s in ((0, -1), (1, 1)):
    OSSOS += [
        ("brac%d" % i, "tronc", (s * 0.16, MALUC + 0.54, 0.0)),
        ("avantbrac%d" % i, "brac%d" % i, (s * 0.16, MALUC + 0.54 - BRAC, 0.0)),
        ("ma%d" % i, "avantbrac%d" % i, (s * 0.16, MALUC + 0.54 - BRAC - AVANTBRAC - 0.025, 0.008)),
        ("cuixa%d" % i, "maluc", (s * 0.10, MALUC, 0.0)),
        ("canya%d" % i, "cuixa%d" % i, (s * 0.10, MALUC - CUIXA, 0.0)),
        ("peu%d" % i, "canya%d" % i, (s * 0.10, TURMELL, 0.0)),
    ]
POS = {n: p for n, _, p in OSSOS}
CAP = POS["cap"]


def vb(x, y, z):
    """Coordenada de joc → coordenada de Blender."""
    return (x, -z, y)


def suau(a, b, x):
    """0 a `a`, 1 a `b`, i una S entremig (funciona amb a > b)."""
    if a == b:
        return 1.0 if x >= b else 0.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


# ===========================================================================
#  EL TALLER: vèrtexs, cares, material per cara i pesos per vèrtex
# ===========================================================================

class Malla:
    def __init__(self, nom):
        self.nom = nom
        self.v = []      # (x, y, z) de joc
        self.f = []      # tuples d'índexs
        self.fm = []     # nom de material de cada cara
        self.w = []      # {os: pes} de cada vèrtex
        self.dur = set() # cares que no es suavitzen (vores de roba)

    def punt(self, p, pes):
        self.v.append(p)
        self.w.append(pes)
        return len(self.v) - 1

    def cara(self, idx, mat):
        self.f.append(tuple(idx))
        self.fm.append(mat)

    def junta(self, altra):
        base = len(self.v)
        self.v += altra.v
        self.w += altra.w
        for f, m in zip(altra.f, altra.fm):
            self.f.append(tuple(base + i for i in f))
            self.fm.append(m)


def anell_punts(c, u, w, a, b, n, k=1.0, fase=0.0, modula=None):
    """Una secció: centre `c`, eixos `u` i `w`, radis `a` i `b`."""
    punts = []
    for i in range(n):
        t = 2.0 * math.pi * i / n + fase
        co, si = math.cos(t), math.sin(t)
        ra, rb = a, b
        if modula:
            f = modula(t)
            ra, rb = a * f, b * f
        x = ra * math.copysign(abs(co) ** k, co)
        y = rb * math.copysign(abs(si) ** k, si)
        punts.append(tuple(c[j] + u[j] * x + w[j] * y for j in range(3)))
    return punts


def loft(m, seccions, n, pes, mat, tanca_ini=True, tanca_fi=True, k=1.0):
    """
    Cus una pila de seccions. Cada secció és (centre, u, w, a, b[, modula]).
    `pes(p)` dona els pesos d'un punt i `mat(centre_cara, i_secció, angle)`
    el material d'una cara.
    """
    anells = []
    for s in seccions:
        c, u, w, a, b = s[:5]
        mod = s[5] if len(s) > 5 else None
        idx = [m.punt(p, pes(p)) for p in anell_punts(c, u, w, a, b, n, k, modula=mod)]
        anells.append(idx)
    for si, (ra, rb) in enumerate(zip(anells, anells[1:])):
        for i in range(n):
            j = (i + 1) % n
            q = (ra[i], ra[j], rb[j], rb[i])
            cen = tuple(sum(m.v[x][d] for x in q) / 4 for d in range(3))
            m.cara(q, mat(cen, si, 2 * math.pi * (i + 0.5) / n))
    if tanca_ini:
        cen = tuple(sum(m.v[x][d] for x in anells[0]) / n for d in range(3))
        m.cara(list(reversed(anells[0])), mat(cen, 0, 0))
    if tanca_fi:
        cen = tuple(sum(m.v[x][d] for x in anells[-1]) / n for d in range(3))
        m.cara(anells[-1], mat(cen, len(anells) - 1, 0))
    return anells


def secY(y, a, b, cx=0.0, cz=0.0, mod=None):
    """Secció horitzontal (perpendicular a Y)."""
    return ((cx, y, cz), (1, 0, 0), (0, 0, 1), a, b, mod)


def esfera(m, c, r, nu, nv, pes, mat, deforma=None):
    """Esfera UV amb els pols tancats, deformable."""
    idx = []
    top = m.punt((c[0], c[1] + r[1], c[2]), None)
    for j in range(1, nv):
        fi = math.pi * j / nv
        fila = []
        for i in range(nu):
            th = 2 * math.pi * i / nu
            p = (c[0] + r[0] * math.sin(fi) * math.sin(th),
                 c[1] + r[1] * math.cos(fi),
                 c[2] + r[2] * math.sin(fi) * math.cos(th))
            if deforma:
                p = deforma(p)
            fila.append(m.punt(p, None))
        idx.append(fila)
    bot = m.punt((c[0], c[1] - r[1], c[2]), None)
    if deforma:
        m.v[top] = deforma(m.v[top])
        m.v[bot] = deforma(m.v[bot])

    def mc(q):
        cen = tuple(sum(m.v[x][d] for x in q) / len(q) for d in range(3))
        return mat(cen)
    for i in range(nu):
        a, b = idx[0][i], idx[0][(i + 1) % nu]
        m.cara((top, b, a), mc((top, b, a)))
    for j in range(nv - 2):
        for i in range(nu):
            a, b = idx[j][i], idx[j][(i + 1) % nu]
            c2, d = idx[j + 1][(i + 1) % nu], idx[j + 1][i]
            m.cara((a, b, c2, d), mc((a, b, c2, d)))
    for i in range(nu):
        a, b = idx[-1][i], idx[-1][(i + 1) % nu]
        m.cara((a, b, bot), mc((a, b, bot)))
    for k in range(len(m.w)):
        if m.w[k] is None:
            m.w[k] = pes(m.v[k])


def tub(m, cami, radis, n, pes, mat, tanca=True):
    """Tub que segueix un camí (estetoscopi, cordó, dits)."""
    secs = []
    for i, p in enumerate(cami):
        if i == 0:
            d = [cami[1][k] - cami[0][k] for k in range(3)]
        elif i == len(cami) - 1:
            d = [cami[-1][k] - cami[-2][k] for k in range(3)]
        else:
            d = [cami[i + 1][k] - cami[i - 1][k] for k in range(3)]
        d = mathutils.Vector(d).normalized()
        ref = mathutils.Vector((0, 1, 0)) if abs(d.y) < 0.9 else mathutils.Vector((1, 0, 0))
        u = d.cross(ref).normalized()
        w = d.cross(u).normalized()
        r = radis[i] if isinstance(radis, (list, tuple)) else radis
        secs.append((p, tuple(u), tuple(w), r, r))
    return loft(m, secs, n, pes, lambda c, s, a: mat, tanca, tanca)


# ===========================================================================
#  ELS PESOS
# ===========================================================================
#
# Es calculen per PART del cos, no per distància a l'os més proper: amb la
# figura dreta, la mà penja a quatre dits de la cuixa i un pes per distància
# li enganxaria la cuixa a la mà. Cada part sap de quina cadena d'ossos és, i
# dins de la cadena el pes es reparteix suau al voltant de cada articulació.

def barreja(*parelles):
    out = {}
    for os_, p in parelles:
        if p > 1e-4:
            out[os_] = out.get(os_, 0.0) + p
    s = sum(out.values()) or 1.0
    return {k: v / s for k, v in out.items()}


def pes_tronc(p):
    x, y, z = p
    # Cintura: de maluc a tronc entre 0,94 i 1,08.
    t = suau(0.94, 1.08, y)
    parts = [("maluc", 1 - t), ("tronc", t)]
    # El pit respira: pes en campana centrada a 1,28.
    pit = max(0.0, 1.0 - abs(y - (MALUC + 0.44)) / 0.17)
    pit = pit * pit * (3 - 2 * pit) * 0.85
    parts = [(o, w * (1 - pit)) for o, w in parts] + [("pit", pit)]
    # Coll: del tronc al cap.
    c = suau(MALUC + 0.62, MALUC + 0.71, y)
    parts = [(o, w * (1 - c)) for o, w in parts] + [("cap", c)]
    # Espatlles: la part de dalt i de fora segueix una mica el braç.
    for i, s in ((0, -1), (1, 1)):
        jx, jy, jz = POS["brac%d" % i]
        d = math.sqrt((x - jx) ** 2 + (y - jy) ** 2 + (z - jz) ** 2)
        if s * x > 0.09:
            e = max(0.0, 1.0 - d / 0.11) * 0.55
            parts = [(o, w * (1 - e)) for o, w in parts] + [("brac%d" % i, e)]
    # Entrecuix i natges: una mica de cada cuixa, perquè en seure el cul
    # baixi amb les cames i no es quedi penjat.
    if y < MALUC + 0.02:
        for i, s in ((0, -1), (1, 1)):
            if s * x > 0.0:
                e = suau(MALUC + 0.02, MALUC - 0.07, y) * min(1.0, abs(x) / 0.06) * 0.6
                parts = [(o, w * (1 - e)) for o, w in parts] + [("cuixa%d" % i, e)]
    return barreja(*parts)


def pes_cama(i):
    def f(p):
        x, y, z = p
        a = suau(MALUC + 0.07, MALUC - 0.04, y)            # maluc -> cuixa
        b = suau(MALUC - CUIXA + 0.06, MALUC - CUIXA - 0.05, y)  # genoll
        c = suau(TURMELL + 0.05, TURMELL - 0.01, y)        # turmell
        return barreja(("maluc", 1 - a), ("cuixa%d" % i, a * (1 - b)),
                       ("canya%d" % i, a * b * (1 - c)), ("peu%d" % i, a * b * c))
    return f


def pes_brac(i):
    def f(p):
        x, y, z = p
        jy = POS["brac%d" % i][1]
        a = suau(jy + 0.06, jy - 0.05, y)                   # espatlla
        b = suau(jy - BRAC + 0.05, jy - BRAC - 0.05, y)    # colze
        cy = POS["ma%d" % i][1]
        c = suau(cy + 0.04, cy - 0.005, y)                 # canell
        return barreja(("tronc", 1 - a), ("brac%d" % i, a * (1 - b)),
                       ("avantbrac%d" % i, a * b * (1 - c)), ("ma%d" % i, a * b * c))
    return f


def pes_fix(os_):
    return lambda p: {os_: 1.0}


def pes_faldo(p):
    """El faldó de la bata segueix les cames a mesura que baixa."""
    x, y, z = p
    t = suau(MALUC + 0.12, MALUC - 0.30, y)
    costat = max(-1.0, min(1.0, x / 0.07))
    e0 = t * max(0.0, -costat) * 0.75 + t * 0.12
    e1 = t * max(0.0, costat) * 0.75 + t * 0.12
    cint = suau(MALUC + 0.16, MALUC + 0.24, y)
    return barreja(("maluc", (1 - e0 - e1) * (1 - cint)), ("tronc", cint),
                   ("cuixa0", e0), ("cuixa1", e1))


# ===========================================================================
#  EL COS
# ===========================================================================

# Què porta cada ofici. Els colors no hi són: els posa el joc segons la
# persona (vegeu `OFICIS` a `personatges.js`). Aquí només hi ha FORMES i
# quina zona del cos és de quin material.
OFICIS = {
    "metge":      dict(maniga="llarga", coll="bata", bata=True, faldo=0.48, estetoscopi=True, acreditacio=True),
    "infermer":   dict(maniga="curta", coll="v", acreditacio=True),
    "zelador":    dict(maniga="curta", coll="polo", acreditacio=True),
    "pacient":    dict(maniga="curta", coll="rodo", camisola=True, faldo=0.50, cames_nues=True, peus_nus=True),
    "periodista": dict(maniga="llarga", coll="americana"),
    "familiar":   dict(maniga="llarga", coll="rodo"),
}

PELL, ROBA, PANT, SABATA, BATA, FOSC, CLAR, METALL = (
    "pell", "roba", "pantalo", "sabata", "bata", "fosc", "clar", "metall")


def fes_cos(ofici, dona):
    o = OFICIS[ofici]
    m = Malla("cos.%s.%s" % (ofici, "d" if dona else "h"))
    N = 16

    # ------------------------------------------------------------- tronc
    # Seccions (y, mig ample, mig fons, desplaçament endavant). La de dona
    # té més maluc, menys cintura i pit; la d'home, més espatlla.
    if dona:
        S = [(0.775, .104, .076, -.010), (0.82, .155, .100, -.010), (0.90, .178, .118, -.016),
             (0.98, .165, .108, -.010), (1.06, .138, .095, .000), (1.15, .145, .100, .006),
             (1.24, .160, .115, .016), (1.31, .165, .112, .014), (1.37, .168, .098, .002),
             (1.42, .160, .090, -.006), (1.465, .120, .078, -.010), (1.495, .060, .055, -.004),
             (1.55, .046, .048, .002), (1.62, .044, .046, .006)]
    else:
        S = [(0.775, .104, .076, -.010), (0.82, .148, .098, -.010), (0.90, .162, .110, -.012),
             (0.98, .160, .104, -.008), (1.06, .152, .100, .002), (1.15, .160, .106, .008),
             (1.24, .174, .114, .012), (1.31, .182, .114, .010), (1.37, .186, .104, .002),
             (1.42, .178, .094, -.006), (1.465, .132, .082, -.010), (1.495, .064, .058, -.004),
             (1.55, .050, .052, .002), (1.62, .048, .050, .006)]

    def pit_dona(y):
        def mod(t):
            # Dos volums al davant, entre 1,20 i 1,33.
            if not dona:
                return 1.0
            v = max(0.0, 1.0 - abs(y - 1.265) / 0.07)
            dav = max(0.0, math.sin(t))          # sin>0 = davant (+Z)
            lob = abs(math.cos(t))               # més als costats del mig
            return 1.0 + 0.16 * v * dav * (0.55 + 0.45 * math.sin(math.pi * min(1, lob * 1.6)))
        return mod

    secs = [secY(y, a, b, 0.0, cz, pit_dona(y)) for (y, a, b, cz) in S]
    cintura = 0.985   # on acaba la roba de dalt i comença el pantaló

    def mat_tronc(c, si, ang):
        x, y, z = c
        dav = z > 0.02
        # Coll i escot.
        if y > 1.475:
            if o["coll"] == "americana" and y < 1.53:
                return CLAR
            if o["coll"] == "polo" and y < 1.52:
                return ROBA
            return PELL
        if o["coll"] == "v" and dav and y > 1.355 + abs(x) * 1.6:
            return PELL
        if o["coll"] == "polo" and dav and y > 1.41 + abs(x) * 2.0 and abs(x) < 0.03:
            return PELL
        if o["coll"] == "americana" and dav and y > 1.10 + abs(x) * 4.2:
            if abs(x) < 0.014 and y < 1.47:
                return FOSC        # la corbata
            return CLAR            # la camisa
        if o["coll"] == "bata" and dav and y > 1.0 + abs(x) * 5.0:
            return ROBA            # la camisa sota la bata oberta
        if o.get("bata"):
            return BATA
        if o.get("camisola"):
            return ROBA
        return ROBA if y > cintura else PANT

    loft(m, secs, N, pes_tronc, mat_tronc, True, True, k=0.86)

    # Vora de la roba de dalt: un anell que sobresurt, el que fa que la
    # samarreta es llegeixi com una peça per damunt del pantaló.
    if not o.get("bata") and not o.get("camisola"):
        vora = [secY(cintura + 0.012, .164 if not dona else .168, .108, 0.0, -.008),
                secY(cintura - 0.018, .168 if not dona else .172, .112, 0.0, -.009),
                secY(cintura - 0.030, .158 if not dona else .162, .104, 0.0, -.008)]
        loft(m, vora, N, pes_tronc, lambda c, s, a: ROBA, False, False, k=0.86)

    # ------------------------------------------------------------- cames
    for i, s in ((0, -1), (1, 1)):
        cx = s * 0.10
        R = [(MALUC + 0.10, .090, .092, s * 0.004, -0.004), (MALUC + 0.02, .092, .094, 0.0, -0.006),
             (MALUC - 0.10, .082, .086, 0.0, 0.0), (MALUC - 0.22, .072, .074, -s * 0.004, 0.004),
             (MALUC - 0.34, .060, .062, -s * 0.006, 0.006), (MALUC - CUIXA, .054, .056, -s * 0.006, 0.008),
             (MALUC - CUIXA - 0.07, .056, .060, -s * 0.004, -0.006), (0.27, .055, .060, -s * 0.004, -0.010),
             (0.17, .044, .046, -s * 0.002, -0.004), (0.10, .038, .040, 0.0, 0.0), (TURMELL - 0.005, .036, .038, 0.0, 0.002)]
        if dona:
            R = [(y, a * 0.96 if y < MALUC else a * 1.02, b * 0.97, dx, dz) for (y, a, b, dx, dz) in R]
        # Pantaló una mica ample a baix: no és una mitja.
        if not o.get("cames_nues"):
            R = [(y, a + (0.010 if y < 0.35 else 0.004), b + (0.010 if y < 0.35 else 0.004), dx, dz)
                 for (y, a, b, dx, dz) in R]
        secs = [secY(y, a, b, cx + dx, dz) for (y, a, b, dx, dz) in R]

        def mat_cama(c, si, ang, o=o):
            if o.get("cames_nues") and c[1] < MALUC - 0.30:
                return PELL
            return BATA if (o.get("cames_nues") and o.get("bata")) else (ROBA if o.get("camisola") else PANT)
        loft(m, secs, 12, pes_cama(i), mat_cama, False, True)

        # ---------------------------------------------------------- peu
        peu = Malla("peu")
        if o.get("peus_nus"):
            # Mitjons de la casa: el peu, sense sola ni puntera dura.
            Z = [(-0.055, .030, .035), (-0.03, .036, .045), (0.02, .040, .036), (0.09, .043, .026),
                 (0.15, .040, .020), (0.18, .030, .015)]
            mat_p = CLAR
        else:
            Z = [(-0.07, .036, .050), (-0.05, .041, .062), (0.0, .044, .056), (0.06, .048, .044),
                 (0.12, .049, .036), (0.17, .044, .030), (0.20, .032, .022)]
            mat_p = SABATA
        secs = [((cx, b, z), (1, 0, 0), (0, 1, 0), a, b) for (z, a, b) in Z]

        def mat_peu(c, si, ang, mat_p=mat_p):
            return FOSC if (c[1] < 0.014 and mat_p == SABATA) else mat_p
        loft(peu, secs, 10, pes_cama(i), mat_peu, True, True, k=0.8)
        m.junta(peu)

    # ------------------------------------------------------------- braços
    for i, s in ((0, -1), (1, 1)):
        jx, jy, jz = POS["brac%d" % i]
        cy = POS["ma%d" % i][1] + 0.022  # canell
        dona_k = 0.9 if dona else 1.0
        R = [(jy + 0.075, .040, .044, s * -0.012), (jy + 0.04, .058, .060, 0.0), (jy - 0.02, .060, .058, s * 0.004),
             (jy - 0.12, .050, .050, s * 0.002), (jy - BRAC + 0.03, .043, .044, 0.0),
             (jy - BRAC - 0.03, .042, .044, 0.0), (jy - BRAC - 0.12, .040, .038, 0.0),
             (cy + 0.03, .031, .028, 0.0), (cy, .028, .025, 0.0)]
        R = [(y, a * dona_k, b * dona_k, dx) for (y, a, b, dx) in R]
        curta = o["maniga"] == "curta"
        if curta:
            # La màniga curta: un pèl més ampla que el braç i amb la vora.
            vora_y = jy - 0.15
            R = [(y, a + (0.010 if y > vora_y else 0.0), b + (0.010 if y > vora_y else 0.0), dx)
                 for (y, a, b, dx) in R]
        secs = [secY(y, a, b, jx + dx, 0.0) for (y, a, b, dx) in R]
        mat_llarga = BATA if o.get("bata") else ROBA

        def mat_brac(c, si, ang, curta=curta, jy=jy, mat_llarga=mat_llarga):
            if curta:
                return ROBA if c[1] > jy - 0.15 else PELL
            return mat_llarga if c[1] > cy + 0.012 else PELL
        loft(m, secs, 12, pes_brac(i), mat_brac, True, False)

        # ---------------------------------------------------------- mà
        # Palmell, quatre dits plegats i el polze al davant. El palmell mira
        # cap a la cuixa (el braç penja), els dits es dobleguen cap a dins.
        ma = Malla("ma")
        hx = jx
        dins = -s        # cap al cos
        palm = [secY(cy + 0.002, .024, .016, hx, 0.002), secY(cy - 0.03, .020, .036, hx + dins * 0.002, 0.004),
                secY(cy - 0.075, .016, .040, hx + dins * 0.004, 0.006), secY(cy - 0.09, .013, .036, hx + dins * 0.006, 0.006)]
        loft(ma, palm, 10, pes_brac(i), lambda c, s_, a: PELL, True, True)
        for kdit, dz in enumerate((0.026, 0.009, -0.008, -0.024)):
            ll = (0.050, 0.056, 0.052, 0.042)[kdit]
            y0 = cy - 0.082
            cami = [(hx + dins * 0.004, y0, dz + 0.006),
                    (hx + dins * 0.006, y0 - ll * 0.5, dz + 0.006),
                    (hx + dins * 0.016, y0 - ll * 0.85, dz + 0.004),
                    (hx + dins * 0.026, y0 - ll, dz + 0.002)]
            tub(ma, cami, [0.0085, 0.008, 0.0075, 0.006], 6, pes_brac(i), PELL)
        cami = [(hx + dins * 0.006, cy - 0.03, 0.03), (hx + dins * 0.010, cy - 0.055, 0.046),
                (hx + dins * 0.018, cy - 0.075, 0.050)]
        tub(ma, cami, [0.011, 0.0095, 0.0075], 6, pes_brac(i), PELL)
        m.junta(ma)

    # ------------------------------------------------------- roba de l'ofici
    if o.get("faldo"):
        # Faldó: la bata del metge fins al genoll, oberta pel davant; la bata
        # del pacient, tancada.
        y0, y1 = 1.02, MALUC - 0.36
        R = [(y0, .158 if not dona else .150, .108), (0.94, .176, .120), (0.86, .188, .128),
             (0.76, .196, .136), (0.66, .204, .144), (y1, .212, .150)]
        if dona:
            R = [(y, a * 1.04, b, ) for (y, a, b) in R]
        oberta = o.get("bata")
        secs = [secY(y, a, b, 0.0, -0.01) for (y, a, b) in R]
        f0 = len(m.f)
        loft(m, secs, 20, pes_faldo, lambda c, s_, a: BATA if oberta else ROBA, False, False, k=0.9)
        if oberta:
            # S'obre el davant: es treuen les cares centrals, i es deixen
            # dues butxaques de pegat als costats.
            keep_f, keep_m = [], []
            for fi, (fc, fm) in enumerate(zip(m.f, m.fm)):
                if fi >= f0:
                    cen = [sum(m.v[x][d] for x in fc) / len(fc) for d in range(3)]
                    if cen[2] > 0.0 and abs(cen[0]) < 0.022 + (1.02 - cen[1]) * 0.03:
                        continue
                keep_f.append(fc)
                keep_m.append(fm)
            m.f, m.fm = keep_f, keep_m
            for s in (-1, 1):
                b = Malla("butxaca")
                cx, cy2, cz = s * 0.115, 0.80, 0.128
                secs = [((cx, cy2, cz - 0.004), (1, 0, 0), (0, 1, 0), 0.055, 0.05),
                        ((cx, cy2, cz + 0.004), (1, 0, 0), (0, 1, 0), 0.055, 0.05)]
                loft(b, secs, 8, pes_faldo, lambda c, s_, a: BATA, True, True, k=0.2)
                m.junta(b)
        # Solapes de la bata: dues tires al llarg de l'obertura.
        if oberta:
            for s in (-1, 1):
                sol = Malla("solapa")
                cami = [(s * 0.035, 1.47, 0.085), (s * 0.05, 1.38, 0.112), (s * 0.06, 1.26, 0.125),
                        (s * 0.045, 1.12, 0.112), (s * 0.03, 1.02, 0.105)]
                tub(sol, cami, 0.012, 4, pes_tronc, BATA)
                m.junta(sol)

    if o.get("estetoscopi"):
        # Al voltant del coll i les dues branques caient pel davant.
        e = Malla("estetoscopi")
        cami = [(-0.075, 1.30, 0.115), (-0.08, 1.40, 0.10), (-0.07, 1.47, 0.05), (-0.035, 1.505, -0.04),
                (0.035, 1.505, -0.04), (0.07, 1.47, 0.05), (0.08, 1.40, 0.10), (0.07, 1.30, 0.118)]
        tub(e, cami, 0.008, 6, pes_tronc, FOSC)
        cami = [(0.07, 1.30, 0.118), (0.06, 1.23, 0.128)]
        tub(e, cami, 0.006, 6, pes_tronc, FOSC)
        secs = [((0.06, 1.215, 0.122), (1, 0, 0), (0, 1, 0), 0.02, 0.02),
                ((0.06, 1.215, 0.138), (1, 0, 0), (0, 1, 0), 0.02, 0.02)]
        loft(e, secs, 10, pes_tronc, lambda c, s_, a: METALL, True, True)
        m.junta(e)

    if o.get("acreditacio"):
        a = Malla("acreditacio")
        cami = [(-0.05, 1.47, 0.07), (-0.02, 1.40, 0.11), (0.03, 1.33, 0.122)]
        cami2 = [(0.05, 1.47, 0.07), (0.06, 1.40, 0.11), (0.05, 1.33, 0.122)]
        tub(a, cami, 0.004, 4, pes_tronc, FOSC)
        tub(a, cami2, 0.004, 4, pes_tronc, FOSC)
        secs = [((0.04, 1.29, 0.121), (1, 0, 0), (0, 1, 0), 0.032, 0.045),
                ((0.04, 1.29, 0.129), (1, 0, 0), (0, 1, 0), 0.032, 0.045)]
        loft(a, secs, 8, pes_tronc, lambda c, s_, a2: CLAR, True, True, k=0.2)
        m.junta(a)

    return m


# ===========================================================================
#  EL CAP — peces rígides, totes amb l'origen al seu os
# ===========================================================================

CC = (0.0, CAP[1] + 0.092, 0.004)    # centre del crani
RC = (0.091, 0.114, 0.104)


def gauss(d, r):
    return 0.0 if d >= r else (1 - d / r) ** 2 * (1 + 2 * d / r)


def deforma_crani(p):
    x, y, z = p
    dy = y - CC[1]
    # Mandíbula: més estreta a baix i barbeta endavant.
    if dy < -0.02:
        t = min(1.0, (-0.02 - dy) / 0.10)
        x *= 1.0 - 0.30 * t
        if z > 0:
            z = z * (1.0 - 0.12 * t) + 0.012 * t
    # Pòmuls i galtes, una mica enfora.
    if z > 0.02:
        x *= 1.0 + 0.05 * gauss(abs(dy + 0.015), 0.04)
    # Conques dels ulls i front.
    for s in (-1, 1):
        d = math.sqrt((x - s * 0.040) ** 2 + (dy - 0.003) ** 2)
        if z > 0.05:
            z -= 0.011 * gauss(d, 0.032)
    if z > 0.05 and dy > 0.02 and dy < 0.05:
        z += 0.006 * gauss(abs(x), 0.06)
    # El clatell una mica pla i el crani una mica més llarg enrere.
    if z < -0.03 and dy > -0.02:
        z -= 0.008 * (1 - abs(dy) / 0.12)
    return (x, y, z)


def fes_cap():
    """La cara: crani, nas i orelles en una sola peça de pell."""
    m = Malla("cap.cara")
    esfera(m, CC, RC, 24, 16, pes_fix("cap"), lambda c: PELL, deforma_crani)
    # Nas: un prisma estret del pont fins a la punta.
    nas = Malla("nas")
    secs = [((0.0, CC[1] - 0.004, 0.093), (1, 0, 0), (0, 0, 1), 0.010, 0.012),
            ((0.0, CC[1] - 0.028, 0.103), (1, 0, 0), (0, 0, 1), 0.013, 0.016),
            ((0.0, CC[1] - 0.046, 0.111), (1, 0, 0), (0, 0, 1), 0.018, 0.017),
            ((0.0, CC[1] - 0.056, 0.104), (1, 0, 0), (0, 0, 1), 0.016, 0.012)]
    loft(nas, [((c[0], c[1], c[2] - 0.004), u, w, a, b) for (c, u, w, a, b) in secs], 8,
         pes_fix("cap"), lambda c, s, a: PELL, True, True)
    m.junta(nas)
    # Orelles: dues closques aplanades.
    for s in (-1, 1):
        o = Malla("orella")
        cx = s * 0.088
        secs = [((cx - s * 0.004, CC[1] - 0.004, -0.002), (0, 0, 1), (0, 1, 0), 0.016, 0.030),
                ((cx + s * 0.008, CC[1] - 0.004, -0.006), (0, 0, 1), (0, 1, 0), 0.018, 0.032),
                ((cx + s * 0.013, CC[1] - 0.004, -0.010), (0, 0, 1), (0, 1, 0), 0.012, 0.024)]
        loft(o, secs, 8, pes_fix("cap"), lambda c, s_, a: PELL, True, True)
        m.junta(o)
    return m


def fes_ull():
    """Un ull, amb l'origen al centre (el joc l'escala en Y per parpellejar)."""
    m = Malla("cap.ull")
    esfera(m, (0, 0, -0.011), (0.0130, 0.0086, 0.0075), 12, 8, pes_fix("ull0"), lambda c: "blanc")
    # Iris i pupil·la: un disc fosc al davant.
    secs = [((0, -0.0005, -0.0035), (1, 0, 0), (0, 1, 0), 0.0058, 0.0058),
            ((0, -0.0005, -0.0018), (1, 0, 0), (0, 1, 0), 0.0046, 0.0046)]
    loft(m, secs, 10, pes_fix("ull0"), lambda c, s, a: "iris", True, True)
    # Parpella de dalt: una ratlla fosca que fa de pestanya.
    secs = [((0, 0.0085, -0.0075), (1, 0, 0), (0, 0, 1), 0.0155, 0.0060),
            ((0, 0.0110, -0.0075), (1, 0, 0), (0, 0, 1), 0.0150, 0.0058)]
    loft(m, secs, 12, pes_fix("ull0"), lambda c, s, a: "pestanya", True, True)
    return m


def fes_celles():
    m = Malla("cap.celles")
    for s in (-1, 1):
        cami = [(s * 0.018, CC[1] + 0.030, 0.100), (s * 0.040, CC[1] + 0.036, 0.099),
                (s * 0.062, CC[1] + 0.030, 0.090)]
        tub(m, cami, [0.0042, 0.0050, 0.0032], 5, pes_fix("cap"), "cella")
    return m


def fes_boca():
    m = Malla("cap.boca")
    for dy, r in ((-0.066, 0.0062), (-0.078, 0.0068)):
        cami = [(-0.022, CC[1] + dy + 0.002, 0.082), (-0.010, CC[1] + dy, 0.0885), (0.0, CC[1] + dy - 0.0005, 0.0895),
                (0.010, CC[1] + dy, 0.0885), (0.022, CC[1] + dy + 0.002, 0.082)]
        tub(m, cami, [0.002, r, r, r, 0.002], 6, pes_fix("cap"), "llavis")
    return m


def casquet(nom, mat, gruix, linia, extra=None, n=(24, 14)):
    """
    Una closca sobre el crani tallada per una línia (el front, les patilles,
    el clatell). `linia(angle)` dona l'alçada del tall en cada direcció.
    """
    m = Malla(nom)
    esc = (RC[0] + gruix, RC[1] + gruix * 0.9, RC[2] + gruix)
    esfera(m, (CC[0], CC[1] + 0.004, CC[2] - 0.002), esc, n[0], n[1], pes_fix("cap"), lambda c: mat,
           lambda p: (deforma_crani(p)[0] * 1.0, p[1], deforma_crani(p)[2]))
    keep_f, keep_m = [], []
    for fc, fm in zip(m.f, m.fm):
        cen = [sum(m.v[x][d] for x in fc) / len(fc) for d in range(3)]
        ang = math.atan2(cen[0], cen[2])     # 0 = davant
        if cen[1] - CC[1] > linia(ang):
            keep_f.append(fc)
            keep_m.append(fm)
    m.f, m.fm = keep_f, keep_m
    if extra:
        extra(m)
    return m


def linia_cabell(front=0.078, patilla=0.016, clatell=-0.080):
    def f(a):
        c = abs(a) / math.pi             # 0 davant, 1 darrere
        if c < 0.35:
            return front + (patilla - front) * suau(0.12, 0.35, c)
        return patilla + (clatell - patilla) * suau(0.35, 0.9, c)
    return f


def fes_cabells():
    peces = {}
    peces["cap.cabell"] = casquet("cap.cabell", "cabell", 0.011, linia_cabell())

    # Cabell llarg: una cortina pel clatell fins a les espatlles.
    def llarg(m):
        secs = []
        for k, (y, a, b, cz) in enumerate([(CC[1] + 0.02, .100, .095, -.010), (CC[1] - 0.04, .104, .096, -.022),
                                           (CC[1] - 0.10, .100, .080, -.040), (CC[1] - 0.16, .094, .060, -.052),
                                           (CC[1] - 0.20, .085, .045, -.058)]):
            secs.append(secY(y, a, b, 0.0, cz))
        sub = Malla("x")
        loft(sub, secs, 16, pes_fix("cap"), lambda c, s, a: "cabell", False, True, k=0.9)
        keep_f, keep_m = [], []
        for fc, fm in zip(sub.f, sub.fm):
            cen = [sum(sub.v[x][d] for x in fc) / len(fc) for d in range(3)]
            if cen[2] < 0.02 + max(0.0, cen[1] - (CC[1] - 0.02)) * 0.5:
                keep_f.append(fc)
                keep_m.append(fm)
        sub.f, sub.fm = keep_f, keep_m
        m.junta(sub)
    peces["cap.clatell"] = casquet("cap.clatell", "cabell", 0.013, linia_cabell(0.074, 0.010, -0.11), llarg)

    def monyo(m):
        esfera(m, (0.0, CC[1] + 0.035, -0.112), (0.040, 0.036, 0.034), 12, 8, pes_fix("cap"), lambda c: "cabell")
    peces["cap.monyo"] = casquet("cap.monyo", "cabell", 0.010, linia_cabell(0.080, 0.018, -0.07), monyo)

    def gorro(m):
        # Un plec al voltant: la vora elàstica del gorro de quiròfan.
        secs = [secY(CC[1] + 0.020, RC[0] + 0.022, RC[2] + 0.022, 0, CC[2] - 0.002),
                secY(CC[1] + 0.008, RC[0] + 0.024, RC[2] + 0.024, 0, CC[2] - 0.002),
                secY(CC[1] - 0.002, RC[0] + 0.018, RC[2] + 0.018, 0, CC[2] - 0.002)]
        loft(m, secs, 24, pes_fix("cap"), lambda c, s, a: "gorro", False, False)
    peces["cap.gorro"] = casquet("cap.gorro", "gorro", 0.020, linia_cabell(0.060, 0.004, -0.045), gorro)

    # La mascareta posada: una placa corbada del nas a la barbeta, amb tres
    # plecs i les gomes fins a les orelles.
    m = Malla("cap.mascareta")
    secs = []
    for k, (dy, rx, rz, cz) in enumerate([(-0.020, .070, .092, .040), (-0.038, .074, .088, .036),
                                          (-0.056, .072, .080, .030), (-0.074, .066, .074, .022),
                                          (-0.092, .054, .062, .012)]):
        secs.append(secY(CC[1] + dy, rx, rz, 0.0, cz))
    sub = Malla("x")
    loft(sub, secs, 20, pes_fix("cap"), lambda c, s, a: "tela", False, False)
    keep_f, keep_m = [], []
    for fc, fm in zip(sub.f, sub.fm):
        cen = [sum(sub.v[x][d] for x in fc) / len(fc) for d in range(3)]
        if cen[2] > 0.045:
            keep_f.append(fc)
            keep_m.append(fm)
    sub.f, sub.fm = keep_f, keep_m
    m.junta(sub)
    for s in (-1, 1):
        cami = [(s * 0.062, CC[1] - 0.03, 0.06), (s * 0.088, CC[1] - 0.012, 0.01), (s * 0.090, CC[1] + 0.004, -0.01)]
        tub(m, cami, 0.0025, 4, pes_fix("cap"), "tela")
    peces["cap.mascareta"] = m

    m = Malla("cap.mascareta-avall")
    sub = Malla("x")
    secs = [secY(CC[1] - 0.100, .060, .066, 0.0, 0.010), secY(CC[1] - 0.115, .062, .066, 0.0, 0.004),
            secY(CC[1] - 0.130, .060, .062, 0.0, -0.002)]
    loft(sub, secs, 20, pes_fix("cap"), lambda c, s, a: "tela", False, False)
    keep_f, keep_m = [], []
    for fc, fm in zip(sub.f, sub.fm):
        cen = [sum(sub.v[x][d] for x in fc) / len(fc) for d in range(3)]
        if cen[2] > 0.0:
            keep_f.append(fc)
            keep_m.append(fm)
    sub.f, sub.fm = keep_f, keep_m
    m.junta(sub)
    for s in (-1, 1):
        cami = [(s * 0.055, CC[1] - 0.11, 0.03), (s * 0.088, CC[1] - 0.04, -0.005), (s * 0.090, CC[1] + 0.004, -0.01)]
        tub(m, cami, 0.0025, 4, pes_fix("cap"), "tela")
    peces["cap.mascareta-avall"] = m
    return peces


# ===========================================================================
#  EL LLIT — el dels ferits, que és el que més es mira de prop
# ===========================================================================
#
# Mateix conveni que `creaPacientEstirat()`: el capçal a −Z, el peu a +Z, el
# matalàs a 0,80-0,92. Baranes abatudes, rodes amb fre, capçal i peu de
# plàstic arrodonit, i el comandament penjat de la barana.

def fes_llit():
    m = Malla("llit")
    nul = lambda p: {}

    def capsa(x0, x1, y0, y1, z0, z1, mat, k=0.3, n=8):
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        a, b = (x1 - x0) / 2, (y1 - y0) / 2
        secs = [((cx, cy, z0), (1, 0, 0), (0, 1, 0), a, b), ((cx, cy, z1), (1, 0, 0), (0, 1, 0), a, b)]
        loft(m, secs, n, nul, lambda c, s, a_: mat, True, True, k=k)

    # Bastidor i somier. El matalàs arriba a 0,92, que és on `personatges.js`
    # estira el ferit (la figura a 1,03 amb l'esquena a deu centímetres).
    capsa(-0.47, 0.47, 0.52, 0.66, -0.98, 0.98, "bastidor", 0.25)
    # Matalàs amb les vores arrodonides, cobert amb el llençol.
    capsa(-0.48, 0.48, 0.66, 0.92, -0.96, 0.96, "llencol", 0.45, 12)
    # Coixí, mig enfonsat.
    capsa(-0.36, 0.36, 0.90, 1.03, -0.94, -0.52, "coixi", 0.5, 12)
    # Columna central i base amb rodes.
    capsa(-0.10, 0.10, 0.20, 0.54, -0.25, 0.25, "bastidor", 0.6)
    capsa(-0.42, 0.42, 0.12, 0.20, -0.85, 0.85, "bastidor", 0.3)
    for dx in (-0.40, 0.40):
        for dz in (-0.82, 0.82):
            secs = [((dx - 0.025, 0.065, dz), (0, 0, 1), (0, 1, 0), 0.062, 0.062),
                    ((dx + 0.025, 0.065, dz), (0, 0, 1), (0, 1, 0), 0.062, 0.062)]
            loft(m, secs, 12, nul, lambda c, s, a: "roda", True, True)
            capsa(dx - 0.03, dx + 0.03, 0.10, 0.14, dz - 0.03, dz + 0.03, "metall")
    # Capçal i peu: plàstic arrodonit amb el marc.
    for z, alt in ((-1.02, 1.24), (1.02, 1.06)):
        capsa(-0.50, 0.50, 0.52, alt, z - 0.035, z + 0.035, "capcal", 0.35, 12)
        capsa(-0.40, 0.40, alt - 0.18, alt - 0.06, z - 0.045, z + 0.045, "bastidor", 0.6)
    # Baranes laterals: dos trams per banda, amb les barres.
    for s in (-1, 1):
        for z0, z1 in ((-0.90, -0.12), (0.05, 0.80)):
            capsa(s * 0.505, s * 0.525, 0.94, 1.16, z0, z1, "barana", 0.4)
            for y in (0.98, 1.06):
                capsa(s * 0.500, s * 0.530, y, y + 0.018, z0 + 0.04, z1 - 0.04, "metall", 0.6)
    # Comandament penjat de la barana.
    capsa(0.53, 0.56, 0.88, 1.02, 0.30, 0.36, "bastidor", 0.6)
    return m


# ===========================================================================
#  LES ANIMACIONS
# ===========================================================================
#
# Es descriuen com a FUNCIONS del temps, en el conveni del joc: cada os té
# un gir (x, y, z) en ordre 'YXZ' —el mateix `rotation.order` dels grups de
# `personatges.js`— i el maluc pot portar també un desplaçament. Es mostregen
# a 30 imatges per segon i cada clau és lineal: la corba ja és suau perquè
# ho és la funció, i així un bucle tanca exactament.
#
# Signes que val la pena tenir presents (vénen de les postures del joc):
#   cuixa.x < 0  cama endavant      canya.x > 0  genoll doblegat
#   brac.x  < 0  braç endavant      avantbrac.x < 0  colze doblegat
#   tronc.x > 0  inclinat endavant  cap.x > 0  mirant avall
#   (el tronc i el cap creixen cap amunt: allà el gir POSITIU tira endavant,
#   al revés que braços i cames, que pengen; vegeu `llits.js`)
#   brac0.z < 0 i brac1.z > 0  braços oberts
#   peu.x  < 0  punta amunt

def fk_maluc(cx, kx, abd=0.0):
    """Alçada del maluc perquè el peu toqui a terra amb aquests angles."""
    return TURMELL + CUIXA * math.cos(cx) * math.cos(abd) + (CANYA - TURMELL) * math.cos(cx + kx) * math.cos(abd)


def caminar(t, T):
    fi = 2 * math.pi * t / T
    pose, pos = {}, {}
    for i in (0, 1):
        u = (fi + (0.0 if i == 0 else math.pi)) % (2 * math.pi)
        cuixa = -0.40 * math.cos(u)
        if u < math.pi:
            genoll = 0.07 + 0.16 * max(0.0, math.sin(2 * u)) * (1 if u < math.pi / 2 else 0) \
                + 0.38 * suau(0.72 * math.pi, math.pi, u)
            extra = -0.22 * (1 - suau(0.0, 0.16 * math.pi, u)) + 0.48 * suau(0.70 * math.pi, math.pi, u)
        else:
            v = (u - math.pi) / math.pi
            genoll = 0.45 + 0.70 * suau(0.0, 0.35, v) if v < 0.35 else 1.15 - 1.08 * suau(0.35, 1.0, v)
            extra = 0.48 * (1 - suau(0.0, 0.35, v)) - 0.22 * suau(0.55, 1.0, v)
        pose["cuixa%d" % i] = (cuixa, 0.0, (-1 if i == 0 else 1) * 0.02)
        pose["canya%d" % i] = (genoll, 0.0, 0.0)
        pose["peu%d" % i] = (-(cuixa + genoll) * 0.85 + extra, 0.0, 0.0)
    u = fi % (2 * math.pi)
    pose["maluc"] = (0.0, 0.07 * math.cos(u), -0.03 * math.sin(u))
    pose["tronc"] = (0.05 - 0.015 * math.cos(2 * u), -0.09 * math.cos(u), 0.03 * math.sin(u))
    pose["cap"] = (0.03 - 0.01 * math.cos(2 * u), 0.02 * math.cos(u), -0.01 * math.sin(u))
    for i, s in ((0, -1), (1, 1)):
        sw = 0.34 * math.cos(u) * (1 if i == 0 else -1)
        pose["brac%d" % i] = (sw, 0.0, s * 0.09)
        pose["avantbrac%d" % i] = (-0.26 - 0.22 * max(0.0, -sw / 0.34), s * 0.1, 0.0)
        pose["ma%d" % i] = (-0.08, 0.0, s * 0.05)
    pos["maluc"] = (-0.016 * math.sin(u), MALUC - 0.020 + 0.026 * abs(math.sin(u)), 0.0)
    return pose, pos


def quiet(t, T):
    w = 2 * math.pi * t / T
    s1, s2 = math.sin(w), math.sin(2 * w + 0.7)
    pose, pos = {}, {}
    pose["maluc"] = (0.0, 0.03 * math.sin(w + 1.1), 0.022 + 0.010 * s1)
    pose["tronc"] = (0.012 - 0.010 * s2, -0.02 * math.sin(w + 1.1), -0.012 - 0.008 * s1)
    pose["cap"] = (0.04 + 0.02 * math.sin(w * 2 + 2.0), 0.0, 0.015 * math.sin(w + 0.4))
    for i, s in ((0, -1), (1, 1)):
        pose["brac%d" % i] = (-0.08 + 0.025 * math.sin(w + i * 1.3), 0.0, s * (0.085 + 0.01 * s2))
        pose["avantbrac%d" % i] = (-0.22 - 0.12 * i - 0.04 * math.sin(w + 0.6 + i), s * 0.12, 0.0)
        pose["ma%d" % i] = (-0.1, 0.0, s * 0.08)
    # La cama 1 lliure, una mica doblegada; la 0 aguanta.
    pose["cuixa0"] = (0.0, 0.0, -0.02 - 0.01 * s1)
    pose["canya0"] = (0.02, 0.0, 0.0)
    pose["peu0"] = (-0.02, 0.0, 0.0)
    pose["cuixa1"] = (0.05 + 0.03 * s1, 0.05, 0.02)
    pose["canya1"] = (0.14 + 0.05 * s1, 0.0, 0.0)
    pose["peu1"] = (-0.12, 0.0, 0.0)
    pos["maluc"] = (-0.012 - 0.008 * s1, MALUC - 0.004 + 0.002 * s2, 0.0)
    return pose, pos


def ajup(t, T):
    """Ajupit davant de la fitxa del llit, les mans a sobre i mirant enrere."""
    w = 2 * math.pi * t / T
    pose, pos = {}, {}
    cx, kx, abd = -1.30, 2.05, 0.30
    for i, s in ((0, -1), (1, 1)):
        pose["cuixa%d" % i] = (cx + 0.02 * math.sin(w), 0.0, s * abd)
        pose["canya%d" % i] = (kx, 0.0, -s * 0.12)
        pose["peu%d" % i] = (-(cx + kx) + 0.05, 0.0, 0.0)
    pose["maluc"] = (0.0, 0.0, 0.0)
    pose["tronc"] = (0.42 + 0.03 * math.sin(2 * w), 0.05 * math.sin(w), 0.0)
    # Una ullada a cada banda: qui canvia una fitxa vigila qui passa.
    ull = math.sin(w) ** 9
    pose["cap"] = (-0.30 + 0.05 * math.sin(2 * w), 0.75 * ull, 0.0)
    for i, s in ((0, -1), (1, 1)):
        fa = math.sin(3 * w + i * math.pi)
        pose["brac%d" % i] = (-1.55 + 0.08 * fa, -s * 0.1, s * 0.18)
        pose["avantbrac%d" % i] = (-0.75 + 0.22 * fa, -s * 0.35, 0.0)
        pose["ma%d" % i] = (-0.25 + 0.15 * fa, 0.0, s * 0.2)
    pos["maluc"] = (0.0, fk_maluc(cx, kx, abd) - 0.02, -0.10)
    return pose, pos


def cura(t, T):
    """Vora el llit, inclinat, les dues mans treballant sobre el ferit."""
    w = 2 * math.pi * t / T
    pose, pos = {}, {}
    cx, kx = -0.16, 0.30
    for i, s in ((0, -1), (1, 1)):
        pose["cuixa%d" % i] = (cx - 0.02 * i, 0.0, s * 0.05)
        pose["canya%d" % i] = (kx, 0.0, 0.0)
        pose["peu%d" % i] = (-(cx + kx) + 0.0, 0.0, 0.0)
    pose["maluc"] = (0.0, 0.0, 0.01 * math.sin(w))
    pose["tronc"] = (0.52 + 0.04 * math.sin(2 * w), 0.04 * math.sin(w), 0.0)
    pose["cap"] = (0.38, 0.12 * math.sin(w * 0.5), 0.0)
    for i, s in ((0, -1), (1, 1)):
        fa = math.sin(2 * w + i * math.pi)
        # Amb el tronc inclinat, el braç ha d'anar ben endavant perquè les
        # mans arribin al ferit i no pengin entre els genolls.
        pose["brac%d" % i] = (-1.10 + 0.10 * fa, -s * 0.15, s * 0.12)
        pose["avantbrac%d" % i] = (-0.50 + 0.20 * fa, -s * 0.30, 0.0)
        pose["ma%d" % i] = (-0.35 + 0.15 * fa, 0.0, 0.0)
    pos["maluc"] = (0.0, fk_maluc(cx, kx) - 0.005, -0.06)
    return pose, pos


def mira(t, T):
    """Llegint la gràfica: una mà la sosté, l'altra hi assenyala."""
    w = 2 * math.pi * t / T
    pose, pos = {}, {}
    pose["maluc"] = (0.0, 0.0, 0.02)
    pose["tronc"] = (0.12 + 0.03 * math.sin(w), 0.0, -0.01)
    pose["cap"] = (0.34 + 0.06 * math.sin(2 * w), 0.08 * math.sin(w), 0.04)
    pose["brac0"] = (-0.55, 0.0, -0.22)
    pose["avantbrac0"] = (-1.45, 0.55, 0.0)
    pose["ma0"] = (0.2, 0.0, -0.3)
    tap = max(0.0, math.sin(4 * w)) ** 3
    pose["brac1"] = (-0.62, 0.0, 0.18)
    pose["avantbrac1"] = (-1.15 - 0.12 * tap, -0.62, 0.0)
    pose["ma1"] = (-0.3 + 0.2 * tap, 0.0, 0.0)
    pose["cuixa0"] = (0.0, 0.0, -0.02)
    pose["canya0"] = (0.02, 0.0, 0.0)
    pose["peu0"] = (-0.02, 0.0, 0.0)
    pose["cuixa1"] = (0.07, 0.05, 0.03)
    pose["canya1"] = (0.16, 0.0, 0.0)
    pose["peu1"] = (-0.12, 0.0, 0.0)
    pos["maluc"] = (-0.01, MALUC - 0.004, 0.0)
    return pose, pos


def cames_assegut(pose, t, T):
    w = 2 * math.pi * t / T
    tap = max(0.0, math.sin(3 * w)) ** 4
    for i, s in ((0, -1), (1, 1)):
        pose["cuixa%d" % i] = (-1.42, 0.0, s * 0.06)
        pose["canya%d" % i] = (1.42 - 0.08 * i, 0.0, -s * 0.04)
        pose["peu%d" % i] = (0.0 - (0.18 * tap if i == 1 else 0.0), 0.0, 0.0)


def assegut(t, T):
    w = 2 * math.pi * t / T
    pose = {}
    cames_assegut(pose, t, T)
    pose["maluc"] = (0.0, 0.0, 0.0)
    pose["tronc"] = (-0.03 + 0.025 * math.sin(w), 0.03 * math.sin(w * 0.5), 0.01 * math.sin(w))
    pose["cap"] = (0.06 + 0.04 * math.sin(2 * w + 1), 0.0, 0.02 * math.sin(w))
    for i, s in ((0, -1), (1, 1)):
        pose["brac%d" % i] = (-0.52 + 0.02 * math.sin(w + i), 0.0, s * 0.10)
        pose["avantbrac%d" % i] = (-0.74 - 0.03 * math.sin(w * 2 + i), -s * 0.25, 0.0)
        pose["ma%d" % i] = (0.1, 0.0, s * 0.1)
    return pose, {}


def gesticula(t, T):
    w = 2 * math.pi * t / T
    pose = {}
    cames_assegut(pose, t, T)
    b = math.sin(2 * w)
    pose["maluc"] = (0.0, 0.0, 0.0)
    pose["tronc"] = (0.12 + 0.07 * math.sin(w), 0.08 * math.sin(w + 0.5), 0.0)
    pose["cap"] = (0.0 + 0.08 * math.sin(3 * w), 0.10 * math.sin(w), 0.04 * math.sin(2 * w))
    pose["brac1"] = (-0.80 + 0.28 * b, 0.0, 0.28 + 0.08 * math.sin(3 * w))
    pose["avantbrac1"] = (-1.15 + 0.30 * math.sin(2 * w + 0.8), -0.45, 0.0)
    pose["ma1"] = (0.25 * math.sin(3 * w), 0.3, 0.5)
    pose["brac0"] = (-0.60 + 0.12 * math.sin(2 * w + 2.0), 0.0, -0.20)
    pose["avantbrac0"] = (-0.95 + 0.18 * math.sin(2 * w + 2.6), 0.45, 0.0)
    pose["ma0"] = (0.1, -0.3, -0.4)
    return pose, {}


def vota(t, T):
    """La mà alçada: el vot."""
    w = 2 * math.pi * t / T
    pose = {}
    cames_assegut(pose, t, T)
    pose["maluc"] = (0.0, 0.0, 0.0)
    pose["tronc"] = (0.04, 0.0, -0.04)
    pose["cap"] = (-0.06, 0.0, 0.02)
    pose["brac1"] = (-2.75 + 0.04 * math.sin(2 * w), 0.0, 0.12)
    pose["avantbrac1"] = (-0.25 + 0.06 * math.sin(2 * w), 0.0, 0.0)
    pose["ma1"] = (0.15, 0.0, 0.1 * math.sin(2 * w))
    pose["brac0"] = (-0.52, 0.0, -0.10)
    pose["avantbrac0"] = (-0.74, 0.25, 0.0)
    pose["ma0"] = (0.1, 0.0, -0.1)
    return pose, {}


def respira(t, T):
    """Els ferits: res de gros, només que no semblin de cera (additiva)."""
    w = 2 * math.pi * t / T
    pose = {}
    pose["avantbrac0"] = (0.0, 0.05 * math.sin(w), 0.0)
    pose["avantbrac1"] = (0.0, -0.04 * math.sin(w + 1.7), 0.0)
    pose["ma0"] = (0.0, 0.0, 0.10 * math.sin(2 * w) ** 3)
    pose["ma1"] = (0.0, 0.0, -0.08 * math.sin(w + 0.9))
    pose["cuixa1"] = (0.0, 0.03 * math.sin(w * 0.5), 0.0)
    pose["peu0"] = (0.06 * math.sin(w + 0.3), 0.0, 0.0)
    pose["peu1"] = (0.05 * math.sin(w + 2.2), 0.0, 0.0)
    return pose, {}


CLIPS = [
    ("quiet", quiet, 6.0),
    ("camina", caminar, 1.0),
    ("ajup", ajup, 2.4),
    ("cura", cura, 1.6),
    ("mira", mira, 3.2),
    ("assegut", assegut, 6.0),
    ("gesticula", gesticula, 3.0),
    ("vota", vota, 2.0),
    ("respira", respira, 4.0),
]


# ===========================================================================
#  A BLENDER
# ===========================================================================

print("· es modela la gent")
bpy.ops.wm.read_factory_settings(use_empty=True)
esc = bpy.context.scene
esc.render.fps = FPS

# Colors NOMÉS per a la prova de vista i per al rebot de l'oclusió: al joc
# els posa `personatges.js` segons l'ofici i la cara de cadascú.
COLORS = {
    PELL: (0.80, 0.62, 0.50), ROBA: (0.18, 0.55, 0.70), PANT: (0.18, 0.40, 0.55), SABATA: (0.85, 0.88, 0.88),
    BATA: (0.92, 0.94, 0.94), FOSC: (0.08, 0.09, 0.10), CLAR: (0.88, 0.90, 0.90), METALL: (0.72, 0.75, 0.77),
    "blanc": (0.93, 0.93, 0.90), "iris": (0.10, 0.07, 0.05), "pestanya": (0.06, 0.05, 0.05),
    "cella": (0.15, 0.10, 0.07), "llavis": (0.62, 0.36, 0.34), "cabell": (0.15, 0.10, 0.07),
    "gorro": (0.31, 0.66, 0.63), "tela": (0.87, 0.91, 0.90),
    "bastidor": (0.30, 0.34, 0.35), "matalas": (0.88, 0.91, 0.91), "roda": (0.08, 0.09, 0.10),
    "capcal": (0.80, 0.84, 0.86), "barana": (0.72, 0.76, 0.78), "metall": (0.72, 0.75, 0.77),
    "llencol": (0.93, 0.95, 0.95), "coixi": (0.86, 0.90, 0.90),
}
COLORS_OFICI = {
    "metge": {ROBA: (0.94, 0.95, 0.95), PANT: (0.25, 0.43, 0.56), SABATA: (0.14, 0.16, 0.17), BATA: (0.95, 0.96, 0.96)},
    "infermer": {ROBA: (0.18, 0.62, 0.77), PANT: (0.18, 0.62, 0.77), SABATA: (0.91, 0.93, 0.93)},
    "zelador": {ROBA: (0.24, 0.86, 0.59), PANT: (0.18, 0.56, 0.40), SABATA: (0.14, 0.16, 0.17)},
    "pacient": {ROBA: (0.62, 0.75, 0.80), BATA: (0.62, 0.75, 0.80)},
    "periodista": {ROBA: (0.17, 0.20, 0.25), PANT: (0.11, 0.13, 0.15), SABATA: (0.08, 0.09, 0.10)},
    "familiar": {ROBA: (0.42, 0.31, 0.42), PANT: (0.18, 0.20, 0.22), SABATA: (0.16, 0.18, 0.19)},
}
materials = {}


def material(nom, ofici=None):
    clau_ = "%s|%s" % (nom, ofici)
    if clau_ in materials:
        return materials[clau_]
    # El NOM del material és el que llegeix el joc (la zona: pell, roba...);
    # els que tenen el mateix nom i un altre color per ofici porten sufix
    # `.ofici`, que el joc treu.
    mt = bpy.data.materials.new(nom if ofici is None else "%s.%s" % (nom, ofici))
    mt.use_nodes = True
    col = COLORS_OFICI.get(ofici, {}).get(nom, COLORS.get(nom, (0.7, 0.7, 0.7)))
    bsdf = mt.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (col[0], col[1], col[2], 1.0)
    bsdf.inputs["Roughness"].default_value = 0.75
    materials[clau_] = mt
    return mt


# ---------------------------------------------------------------- esquelet
arm_d = bpy.data.armatures.new("esquelet")
arm = bpy.data.objects.new("esquelet", arm_d)
esc.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for nom, pare, p in OSSOS:
    b = arm_d.edit_bones.new(nom)
    b.head = vb(*p)
    # Apunta AMUNT i sense gir: és el que fa que els eixos locals de l'os
    # siguin els del joc (vegeu la capçalera).
    b.tail = vb(p[0], p[1] + 0.05, p[2])
    b.roll = 0.0
    b.use_deform = True
    if pare:
        b.parent = arm_d.edit_bones[pare]
        b.use_connect = False
bpy.ops.object.mode_set(mode="OBJECT")


def a_blender(mm, ofici=None, subdivideix=1, rigid=None):
    """Malla del taller → objecte de Blender amb pesos, materials i suavitzat."""
    mesh = bpy.data.meshes.new(mm.nom)
    mesh.from_pydata([vb(*v) for v in mm.v], [], mm.f)
    mesh.update()
    ob = bpy.data.objects.new(mm.nom, mesh)
    esc.collection.objects.link(ob)
    noms = []
    for nm in mm.fm:
        if nm not in noms:
            noms.append(nm)
    for nm in noms:
        mesh.materials.append(material(nm, ofici))
    for poli, nm in zip(mesh.polygons, mm.fm):
        poli.material_index = noms.index(nm)
    if rigid is None:
        grups = {}
        for vi, pes in enumerate(mm.w):
            for os_, w in pes.items():
                if os_ not in grups:
                    grups[os_] = ob.vertex_groups.new(name=os_)
                grups[os_].add([vi], w, "REPLACE")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if subdivideix:
        md = ob.modifiers.new("subdiv", "SUBSURF")
        md.levels = subdivideix
        md.render_levels = subdivideix
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=md.name)
    for poli in ob.data.polygons:
        poli.use_smooth = True
    return ob


cossos = []
for ofici in OFICIS:
    for dona in (False, True):
        mm = fes_cos(ofici, dona)
        ob = a_blender(mm, ofici, 1)
        # Màxim quatre ossos per vèrtex i normalitzats: és el que porta Three.
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        ob.parent = arm
        md = ob.modifiers.new("esquelet", "ARMATURE")
        md.object = arm
        cossos.append(ob)
        print("  %s: %d vèrtexs, %d cares" % (ob.name, len(ob.data.vertices), len(ob.data.polygons)))

# Les peces rígides del cap: amb l'origen al seu os i fills de l'esquelet
# (os pare), que és com el glTF les deixa enganxades sense pesos.
rigides = []


def rigida(mm, os_, sub=1):
    ob = a_blender(mm, None, sub, rigid=os_)
    o = mathutils.Vector(vb(*POS[os_]))
    ob.data.transform(mathutils.Matrix.Translation(-o))
    ob.location = (0, 0, 0)
    rigides.append((ob, os_))
    return ob


rigida(fes_cap(), "cap", 1)
ull = fes_ull()
# L'ull es modela al voltant de l'origen: es posa a l'os `ull0` sumant-hi
# la seva posició, i `rigida()` la tornarà a restar.
ull.v = [(x + POS["ull0"][0], y + POS["ull0"][1], z + POS["ull0"][2]) for (x, y, z) in ull.v]
rigida(ull, "ull0", 0)
rigida(fes_celles(), "cap", 0)
rigida(fes_boca(), "cap", 0)
for nom, mm in fes_cabells().items():
    rigida(mm, "cap", 1)
llit = a_blender(fes_llit(), None, 0, rigid="llit")
for poli in llit.data.polygons:
    poli.use_smooth = False

# ===========================================================================
#  L'OCLUSIÓ, CUITA (amb la figura dreta i el cap posat)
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

# Les peces rígides es munten al seu lloc per coure (el cap sobre el coll).
for ob, os_ in rigides:
    ob.location = vb(*POS[os_])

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

    tots = cossos + [o for o, _ in rigides]
    for o in tots + [llit]:
        o.data.color_attributes.new(name="oclusio", type="BYTE_COLOR", domain="POINT")
        o.data.color_attributes.active_color_index = 0

    cara = [o for o, _ in rigides if o.name == "cap.cara"][0]
    cabell = [o for o, _ in rigides if o.name == "cap.cabell"][0]

    def cou(quins, visibles):
        for o in tots + [llit]:
            o.hide_render = o not in visibles
        bpy.ops.object.select_all(action="DESELECT")
        for o in quins:
            o.select_set(True)
        bpy.context.view_layer.objects.active = quins[0]
        bpy.ops.object.bake(type="AO")

    for c in cossos:
        cou([c], [c, cara, cabell])
    cos_ref = [c for c in cossos if c.name == "cos.infermer.h"][0]
    for o, _ in rigides:
        cou([o], [o, cos_ref, cara] if o is not cara else [o, cos_ref])
    llit.location = (3, 0, 0)
    cou([llit], [llit])
    llit.location = (0, 0, 0)

    # Normalitzar: el racó més fosc a MINIM, i el que no té res a prop a 1.
    for o in tots + [llit]:
        dades = o.data.color_attributes["oclusio"].data
        for d in dades:
            c = d.color[0]
            v = MINIM + (1.0 - MINIM) * min(1.0, max(0.0, c)) ** 0.8
            d.color = (v, v, v, 1.0)
    print("  cuita en %.0f s" % (time.time() - t0))

for ob, os_ in rigides:
    ob.location = (0, 0, 0)

# ===========================================================================
#  LES ANIMACIONS, A L'ESQUELET
# ===========================================================================

print("· animacions")
arm.animation_data_create()
pbs = arm.pose.bones
for pb in pbs:
    pb.rotation_mode = "QUATERNION"
accions = []
for nom, fn, T in CLIPS:
    act = bpy.data.actions.new(nom)
    act.use_fake_user = True
    arm.animation_data.action = act
    n = max(2, int(round(T * FPS)))
    for k in range(n + 1):
        t = T * k / n
        pose, pos = fn(t, T)
        for os_, e in pose.items():
            pb = pbs[os_]
            # Ordre 'YXZ' de Three = 'ZXY' de Blender (vegeu la capçalera).
            pb.rotation_quaternion = mathutils.Euler(e, "ZXY").to_quaternion()
            pb.keyframe_insert("rotation_quaternion", frame=k + 1)
        for os_, p in pos.items():
            pb = pbs[os_]
            rep = POS[os_]
            # La posició d'un os de pose és relativa al repòs i en eixos de
            # l'os, que són els del joc.
            pb.location = (p[0] - rep[0], p[1] - rep[1], p[2] - rep[2])
            pb.keyframe_insert("location", frame=k + 1)
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    act.use_frame_range = True
    act.frame_start = 1
    act.frame_end = n + 1
    # Es guarda a la pila de l'NLA perquè l'exportador la vegi com a
    # animació pròpia.
    tr = arm.animation_data.nla_tracks.new()
    tr.name = nom
    tr.strips.new(nom, 1, act)
    tr.mute = True
    arm.animation_data.action = None
    # Es deixa la pose a zero per a la següent.
    for pb in pbs:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    accions.append(act)
    print("  %s: %.1f s, %d claus" % (nom, T, n + 1))

# ===========================================================================
#  LA PROVA DE VISTA
# ===========================================================================

def renderitza():
    """Una prova de vista. Si la gràfica és plena (una altra cocció a la
    vegada), es fa per CPU: és una imatge petita i no val la pena aturar-ho."""
    try:
        bpy.ops.render.render(write_still=True)
    except RuntimeError as e:
        print("  la gràfica no hi cap (%s): per CPU" % e)
        esc.cycles.device = "CPU"
        bpy.ops.render.render(write_still=True)


if MIRA:
    os.makedirs(MIRA, exist_ok=True)
    print("· proves de vista a", MIRA)
    esc.cycles.samples = 24
    esc.cycles.use_denoising = True
    esc.render.resolution_x = 360
    esc.render.resolution_y = 560
    mon = bpy.data.worlds.new("estudi")
    esc.world = mon
    mon.use_nodes = True
    mon.node_tree.nodes["Background"].inputs[0].default_value = (0.20, 0.23, 0.25, 1)
    mon.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    ld = bpy.data.lights.new("clau", "AREA")
    ld.energy = 120
    ld.size = 1.5
    lo = bpy.data.objects.new("clau", ld)
    lo.location = (1.6, -2.4, 2.6)
    lo.rotation_euler = (math.radians(50), 0, math.radians(35))
    esc.collection.objects.link(lo)
    cd = bpy.data.cameras.new("cam")
    cd.lens = 55
    cam = bpy.data.objects.new("cam", cd)
    esc.collection.objects.link(cam)
    esc.camera = cam
    cam.location = (0.9, -3.2, 1.15)
    cam.rotation_euler = (math.radians(86), 0, math.radians(15))
    for ob, os_ in rigides:
        ob.parent = arm
        ob.parent_type = "BONE"
        ob.parent_bone = os_
        # Amb pare d'os, l'origen de l'objecte va a la CUA de l'os.
        # Amb pare d'os, l'origen va a la CUA de l'os i els eixos són els
        # de l'os (els del joc): es torna al cap de l'os i a eixos de Blender.
        ob.matrix_parent_inverse = mathutils.Matrix.Identity(4)
        ob.location = (0, -0.05, 0)
        ob.rotation_euler = (-math.pi / 2, 0, 0)
    visibles_cap = {"cap.cara", "cap.ull", "cap.celles", "cap.boca", "cap.cabell"}
    for ob, _ in rigides:
        ob.hide_render = ob.name not in visibles_cap
    llit.hide_render = True
    poses = [("camina", 0.12), ("quiet", 0.3), ("ajup", 0.3), ("cura", 0.3), ("mira", 0.3),
             ("assegut", 0.3), ("gesticula", 0.3), ("vota", 0.5)]
    for c in cossos:
        for o in cossos:
            o.hide_render = o is not c
        if c.name not in ("cos.metge.h", "cos.infermer.d", "cos.familiar.d", "cos.zelador.h"):
            continue
        for pnom, fr in (poses if c.name in ("cos.metge.h", "cos.infermer.d") else poses[:1]):
            act = bpy.data.actions[pnom]
            arm.animation_data.action = act
            f = act.frame_start + (act.frame_end - act.frame_start) * fr
            esc.frame_set(int(f))
            esc.render.filepath = os.path.join(MIRA, "%s-%s.png" % (c.name, pnom))
            renderitza()
    # Primer pla de la cara: és on es veu si un ull surt de la conca.
    for o in cossos:
        o.hide_render = o.name != "cos.infermer.d"
    arm.animation_data.action = bpy.data.actions["quiet"]
    esc.frame_set(1)
    cam.location = (0.12, -0.55, 1.63)
    cam.rotation_euler = (math.radians(90), 0, math.radians(12))
    for ob, _ in rigides:
        ob.hide_render = ob.name not in {"cap.cara", "cap.ull", "cap.celles", "cap.boca", "cap.clatell"}
    esc.render.filepath = os.path.join(MIRA, "cara.png")
    renderitza()
    arm.animation_data.action = None
    for ob, os_ in rigides:
        ob.parent = None
        ob.location = (0, 0, 0)
        ob.rotation_euler = (0, 0, 0)
    for o in [lo, cam]:
        bpy.data.objects.remove(o, do_unlink=True)
    for pb in pbs:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)

# ===========================================================================
#  EXPORTACIÓ
# ===========================================================================

print("· exportació")
for o in cossos + [o for o, _ in rigides] + [llit]:
    o.hide_render = False
opcions = {
    "filepath": os.path.abspath(RUTA_SURT),
    "export_format": "GLB",
    "use_selection": False,
    "export_apply": False,
    "export_yup": True,
    "export_normals": True,
    "export_texcoords": False,
    "export_materials": "EXPORT",
    "export_cameras": False,
    "export_lights": False,
    "export_skins": True,
    "export_animations": True,
    "export_animation_mode": "ACTIONS",
    "export_force_sampling": True,
    "export_frame_step": 1,
    "export_optimize_animation_size": False,
    "export_anim_single_armature": True,
    "export_reset_pose_bones": True,
    "export_morph": False,
    "export_extras": False,
    "export_vertex_color": "ACTIVE",
    "export_all_vertex_colors": False,
    "export_attributes": False,
    "export_def_bones": False,
}
conegudes = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
opcions = {k: v for k, v in opcions.items() if k in conegudes}
bpy.ops.export_scene.gltf(**opcions)
mida = os.path.getsize(os.path.abspath(RUTA_SURT))
print("FET: %s · %.2f MB · %d cossos · %d peces · %d animacions"
      % (RUTA_SURT, mida / 1048576, len(cossos), len(rigides), len(accions)))
