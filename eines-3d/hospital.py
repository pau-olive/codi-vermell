# -*- coding: utf-8 -*-
"""
===========================================================================
CODI VERMELL — l'hospital, modelat amb Blender
---------------------------------------------------------------------------
Aquest script construeix la planta sencera de l'hospital, hi cou la llum amb
Cycles i l'exporta a glTF binari. No s'obre res a mà: es llança sense
finestra i torna sempre el mateix fitxer.

    blender --background --factory-startup --python hospital.py -- \
            --planta planta.json --surt hospital.glb [--mostres 256] [--draco]

PER QUÈ ESTÀ FET AIXÍ
---------------------

1. LES COTES NO S'INVENTEN. Les col·lisions del joc surten de `public/mon.js`
   i de `generaParets()` de `public/motor3d.js`. El model NO les pot
   contradir: si una paret del model no és on és la caixa de col·lisió, el
   jugador xoca contra l'aire. Per això aquí no hi ha ni una coordenada
   escrita a mà: tot surt de `planta.json`, que genera `planta.mjs` llegint
   `mon.js` de debò.

2. ES MODELA EL QUE ES MIRA. Res d'això no és lliure: cada quad es paga a
   2-3 imatges per segon al servidor de proves. El detall va on la vista hi
   cau —sòcol, passamà, cornisa, lluminàries encastades, capçals de llit— i
   no a les cantonades buides.

3. RES AL MIG DE LES SALES. El joc no té col·lisions més enllà de les parets
   de `mon.js`: qualsevol cosa dreta enmig d'una sala es travessaria
   caminant. Per això tot el detall nou va ENGANXAT a una paret, PENJAT del
   sostre o PINTAT a terra, mai lliure a l'alçada del cos.

4. COORDENADES. El joc fa servir X est-oest, Z nord-sud i Y amunt (conveni
   de Three.js). Blender és Z-amunt i l'exportador de glTF hi aplica
   Blender(x,y,z) → glTF(x, z, −y). Per tant es construeix a
   Blender(gx, −gz, alçada) i al joc hi arriba exactament on toca. Tot
   l'script parla en coordenades DE JOC i només `vb()` fa la conversió.

5. UNA MALLA PER MATERIAL. El coll d'ampolla del servidor no són els
   triangles sinó les crides de dibuix (n'hi havia 631). Totes les cares
   d'un mateix material van a un sol objecte, de manera que l'arquitectura
   sencera passa de centenars de malles a una vintena.

6. LA LLUM ES COU A UN MAPA DE LLUM (19/10/2026). Abans es coïa als vèrtexs
   i l'hospital es veia de llum plana: una ombra no podia ser més fina que
   la malla. Ara tot el que no fa llum es fon en un objecte, es desplega en
   una segona capa d'UV i Cycles hi cou la irradiància (directa i
   indirecta, SENSE color) a un atles de 4096 px, a la gràfica del portàtil.
   El color el continuen posant les textures del joc; el mapa hi posa els
   bassals de llum, les ombres de contacte i els rebots.

   Al joc, l'arquitectura NO rep els punts de llum del motor (vegeu
   `public/hospital3d.js`): la seva llum és la cuita, més els reflexos
   d'un mapa d'entorn capturat a cada sala. És el que fa que aquesta llum
   es vegi i que el model vagi a 60 imatges per segon.

7. NIT D'HOSPITAL. Als passadissos s'apaga un tub de cada dos (`de_nit`),
   les sales queden a mitja llum, i les pantalles, els rètols de sortida i
   les regletes dels capçals fan la seva llum durant la cocció.

8. EL MOBILIARI ES REPARTEIX SOL (secció 8), contra les parets, saltant
   portes, finestres i tot el que diuen `planta.json` (llits de la nit,
   portes) i `ocupats.json` (gent i mobiliari a mà, vegeu `ocupats.mjs`).
===========================================================================
"""

import bpy
import bmesh
import json
import math
import os
import sys
import time

# --------------------------------------------------------------- arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(nom, per_defecte=None):
    if nom in argv:
        return argv[argv.index(nom) + 1]
    return per_defecte


RUTA_PLANTA = arg("--planta", "planta.json")
RUTA_SURT = arg("--surt", "hospital.glb")
MOSTRES = int(arg("--mostres", "192"))
DRACO = "--draco" in argv
SENSE_LLUM = "--sense-llum" in argv  # per a proves ràpides de geometria
# Com es porta la irradiància cuita a l'escala de multiplicador que el joc
# necessita. Són arguments i no constants perquè ajustar-los vol dir tornar
# a coure i tornar a capturar: val més poder-ho fer sense tocar el fitxer.
# Vegeu la secció de normalització, al final.
MINIM = float(arg("--minim", "0.04"))
PERCENTIL = float(arg("--percentil", "0.96"))
# El mapa de llum: mida de l'atles, marge entre illes (en UV) i quant pot
# passar d'1 la llum guardada (el JPEG va de 0 a 1).
MIDA_MAPA = int(arg("--mapa", "4096"))
MARGE_UV = float(arg("--marge", "0.0012"))
MARGE_LLUM = float(arg("--sostre-llum", "2.0"))

P = json.load(open(RUTA_PLANTA, encoding="utf-8"))
K = P["constants"]
ALCADA = K["ALCADA"]
GRUIX = K["GRUIX"]
AMPLE_PORTA = K["AMPLE_PORTA"]
FIN = K["FINESTRA"]
LIM = P["limits"]

# Pas de subdivisió de les superfícies grans, en metres. No és per detall:
# és perquè la llum cuita als vèrtexs tingui on posar-se. Amb un terra de
# trenta metres i quatre cantonades, el degradat sota un fluorescent no
# existiria. Un metre és el punt on el degradat ja es llegeix i el fitxer
# encara és petit.
#
# Hi ha tres passos i no un de sol perquè el preu no és el mateix a tot
# arreu. El terra i el sostre són els que tenen més metres quadrats de tot
# l'hospital: cada centímetre que se'ls hi afina es paga per partida doble.
# Les parets, en canvi, són on es veu el degradat de la llum que baixa del
# sostre, i volen una mica més de malla.
#
# Les xifres surten de mesurar, no de triar: amb un pas d'un metre el model
# anava a 1,3 imatges per segon al servidor (contra les 3,3 de la geometria
# generada) i amb aquests s'hi acosta. El motor, per cert, ja fa servir un
# pas de 2,6 m per la mateixa raó (vegeu `MALLA` a `motor3d.js`).
PAS = 6.0           # per defecte
PAS_PARET = 4.8
PAS_TERRA = 4.8
PAS_SOSTRE = 4.8

# Relleus. Les alçades del sòcol i del passamà són les que la textura
# `paretPintada()` ja pinta (sòcol fins a 16 cm, barana de 68 a 78 cm): el
# relleu es posa JUST a sobre del que hi ha pintat, de manera que la textura
# li fa de color i la geometria li fa l'ombra.
SOCOL_ALT = 0.16
SOCOL_SURT = 0.03
BARANA_BAIX, BARANA_DALT = 0.66, 0.80
BARANA_SURT = 0.055
CORNISA_ALT = 0.18   # banda de fals sostre contra la paret
# Surt poc a posta: el motor ja posa una llinda de porta que sobresurt 5 cm,
# i si la cornisa en sortís 14 hi hauria un escaló lleig a cada porta.
CORNISA_SURT = 0.07

# Lluminàries encastades: el buit on seuen, i el difusor.
LLUM_LLARG, LLUM_AMPLE = 1.6, 0.42
LLUM_FONS = 0.14
REIXETA = 0.62


def vb(gx, alt, gz):
    """Coordenada de joc → coordenada de Blender. Vegeu el punt 4 de dalt."""
    return (gx, -gz, alt)


# ===========================================================================
#  EL TALLER: acumula cares per material i, al final, en fa una malla
# ===========================================================================

class Taller:
    def __init__(self):
        self.buf = {}  # material -> {"v": [...], "f": [...], "uv": [...]}

    def _b(self, mat):
        return self.buf.setdefault(mat, {"v": [], "f": [], "uv": []})

    def cara(self, mat, punts, uvs):
        """Un polígon (3 o 4 punts) en coordenades de joc (gx, alt, gz)."""
        b = self._b(mat)
        n = len(b["v"])
        b["v"].extend(vb(*p) for p in punts)
        b["f"].append(tuple(range(n, n + len(punts))))
        b["uv"].extend(uvs)

    def rect(self, mat, origen, du, dv, uv, nu=1, nv=1):
        """
        Rectangle pla subdividit en una graella nu×nv.

        `origen` és una cantonada i `du`/`dv` els dos costats, tots en
        coordenades de joc. La normal surt de du×dv: l'ordre dels dos costats
        decideix cap on mira la cara, i per això cada cridada el tria.

        `uv` és una funció (gx, alt, gz) -> (u, v): les UV es calculen des de
        la posició al món i no del 0 a l'1, que és l'única manera que la
        rajola del terra faci 60 cm a totes les sales i que la barana pintada
        quedi sempre a la mateixa alçada real.
        """
        for i in range(nu):
            for j in range(nv):
                a0, a1 = i / nu, (i + 1) / nu
                b0, b1 = j / nv, (j + 1) / nv
                punts = []
                for (ta, tb) in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
                    punts.append(tuple(origen[k] + du[k] * ta + dv[k] * tb for k in range(3)))
                self.cara(mat, punts, [uv(*p) for p in punts])

    def pla(self, mat, eix, fix, a, b, c, d, cap, uv, pas=PAS):
        """
        Rectangle perpendicular a un eix, dit amb les cotes del món.

        `eix` és 'x', 'y' o 'z' (el que queda fix). `a`,`b` i `c`,`d` són els
        marges dels altres dos eixos, en l'ordre (x,y,z) saltant-se el fix.
        `cap` és +1 o −1: cap on mira la cara.
        """
        la, lb = abs(b - a), abs(d - c)
        if la < 1e-4 or lb < 1e-4:
            return
        nu = max(1, round(la / pas))
        nv = max(1, round(lb / pas))
        # El sentit de la cara surt de du×dv. Els tres casos NO giren igual:
        # amb els eixos tal com els fa servir el joc, el producte vectorial
        # per defecte dona +x, −y i +z respectivament, i per això cadascun
        # intercanvia els costats quan li toca. (Comprovat peça a peça: una
        # cara girada del revés no es veu, i una planta sencera girada del
        # revés es veu com un hospital sense parets.)
        #
        # COMPTE AMB EL GIR. Quan la cara s'ha de girar, s'intercanvien `du` i
        # `dv`... i aleshores `nu` ja no compta els trossos de `du`. Durant un
        # temps no s'intercanviaven: el terra de l'entrada, que fa 68 m per
        # 13, quedava partit en quaranta-cinc trossos a l'AMPLE i en nou al
        # LLARG, que és exactament al revés del que es vol, i la llum cuita
        # hi feia bandes. Els dos van junts, sempre.
        if eix == "x":        # queda (alt, gz) — per defecte mira a +x
            o = (fix, a, c)
            du = (0, b - a, 0)
            dv = (0, 0, d - c)
            if cap < 0:
                du, dv = dv, du
                nu, nv = nv, nu
        elif eix == "y":      # queda (gx, gz) — per defecte mira avall
            o = (a, fix, c)
            du = (b - a, 0, 0)
            dv = (0, 0, d - c)
            if cap > 0:
                du, dv = dv, du
                nu, nv = nv, nu
        else:                 # eix == 'z', queda (gx, alt) — per defecte +z
            o = (a, c, fix)
            du = (b - a, 0, 0)
            dv = (0, d - c, 0)
            if cap < 0:
                du, dv = dv, du
                nu, nv = nv, nu
        self.rect(mat, o, du, dv, uv, nu, nv)

    def caixa(self, mat, x0, x1, y0, y1, z0, z1, uv, pas=999, cares="totes"):
        """Caixa alineada amb els eixos, dita amb els seus límits de joc."""
        # Els límits s'ordenen aquí i no a cada cridada: mitja dotzena de
        # peces es col·loquen amb un signe (+1 o −1 cap a dins de la sala) i
        # és massa fàcil escriure'n els marges del revés. Una caixa amb els
        # marges canviats surt del revés i no es veu.
        x0, x1 = min(x0, x1), max(x0, x1)
        y0, y1 = min(y0, y1), max(y0, y1)
        z0, z1 = min(z0, z1), max(z0, z1)
        if "x-" in cares or cares == "totes":
            self.pla(mat, "x", x0, y0, y1, z0, z1, -1, uv, pas)
        if "x+" in cares or cares == "totes":
            self.pla(mat, "x", x1, y0, y1, z0, z1, +1, uv, pas)
        if "z-" in cares or cares == "totes":
            self.pla(mat, "z", z0, x0, x1, y0, y1, -1, uv, pas)
        if "z+" in cares or cares == "totes":
            self.pla(mat, "z", z1, x0, x1, y0, y1, +1, uv, pas)
        if "y-" in cares or cares == "totes":
            self.pla(mat, "y", y0, x0, x1, z0, z1, -1, uv, pas)
        if "y+" in cares or cares == "totes":
            self.pla(mat, "y", y1, x0, x1, z0, z1, +1, uv, pas)


# --------------------------------------------------------------------- UV
# Les tres escales són les mateixes que fa servir `public/textures.js`, i és
# el que fa que les textures del joc encaixin damunt del model sense tocar-les.
METRES_PARET = 4.8
METRES_TERRA = 2.4
METRES_SOSTRE = 4.8


def uv_paret_x(gx, alt, gz):
    """Paret que mira a est o oest: corre en Z."""
    return (gz / METRES_PARET, alt / ALCADA)


def uv_paret_z(gx, alt, gz):
    """Paret que mira a nord o sud: corre en X."""
    return (gx / METRES_PARET, alt / ALCADA)


def uv_terra(gx, alt, gz):
    return (gx / METRES_TERRA, gz / METRES_TERRA)


def uv_sostre(gx, alt, gz):
    return (gx / METRES_SOSTRE, gz / METRES_SOSTRE)


def uv_zero(gx, alt, gz):
    return (0.5, 0.5)


def uv_metre(gx, alt, gz):
    """Per a peces petites sense textura pròpia: prou perquè res no s'estiri."""
    return (gx, alt)


T = Taller()

# ===========================================================================
#  1. PARETS
# ===========================================================================
#
# Cada paret del joc és una caixa de col·lisió {x, z, ample, fons}. Aquí es
# dibuixa EXACTAMENT aquesta caixa —ni un centímetre més amunt ni més
# enfora— i després se li enganxen els relleus que la treuen de ser un plano:
# sòcol a baix, passamà al terç inferior i cornisa de fals sostre a dalt.
#
# Les quatre cares verticals es dibuixen totes. Les dels testers són les que
# es veuen des del passadís quan passes per una porta: són el gruix de la
# paret, i són la raó per la qual una paret sembla una paret i no un cartró.
# Les tapes de dalt i de baix no es dibuixen: queden exactament sota el terra
# i sobre el sostre, i no es veuen mai.

CAIXES = [(p["x"] - p["ample"] / 2, p["x"] + p["ample"] / 2,
           p["z"] - p["fons"] / 2, p["z"] + p["fons"] / 2) for p in P["parets"]]


def es_veu(gx, gz):
    """
    Un punt es pot veure des de dins de l'hospital?

    No si cau dins d'una altra paret, i no si cau fora de l'edifici. Serveix
    per NO dibuixar les cares enterrades, que són moltes més del que sembla:
    cada sala té paret pròpia damunt del mur exterior, de manera que tot el
    perímetre té dues cares encarades que no es veuran mai.

    Això no és estalviar per estalviar. El joc il·lumina amb una trentena de
    punts de llum i `MeshLambertMaterial` resol la llum per VÈRTEX: cada
    vèrtex de més es multiplica per trenta a cada imatge. Al servidor de
    proves, que dibuixa per programari, és exactament la diferència entre
    jugar-hi i no.
    """
    if (gx < LIM["x"][0] - GRUIX or gx > LIM["x"][1] + GRUIX
            or gz < LIM["z"][0] - GRUIX or gz > LIM["z"][1] + GRUIX):
        return False
    for (x0, x1, z0, z1) in CAIXES:
        if x0 - 1e-4 < gx < x1 + 1e-4 and z0 - 1e-4 < gz < z1 + 1e-4:
            return False
    return True


def cara_visible(fix, eix, a, b, cap):
    """
    La cara d'una paret, es veu des d'algun punt?

    Es tasten cinc punts repartits per la cara, quatre centímetres per fora.
    Amb un de sol, una paret partida per una porta al mig es perdia sencera.
    """
    for t in (0.07, 0.27, 0.5, 0.73, 0.93):
        u = a + (b - a) * t
        gx = fix + cap * 0.04 if eix == "x" else u
        gz = u if eix == "x" else fix + cap * 0.04
        if es_veu(gx, gz):
            return True
    return False


print("· parets")
cares_fora = 0
for p in P["parets"]:
    x0, x1 = p["x"] - p["ample"] / 2, p["x"] + p["ample"] / 2
    z0, z1 = p["z"] - p["fons"] / 2, p["z"] + p["fons"] / 2
    m = "paret.%s" % (p["sala"] or "mur")
    mb = "passama.%s" % (p["sala"] or "mur")
    llarga_en_x = p["ample"] > p["fons"]

    # Les quatre cares verticals, cadascuna només si es veu. Les dues tapes
    # (a terra i al sostre) no es dibuixen mai: queden exactament sota el
    # terra i sobre el fals sostre.
    #
    # Les cares dels TESTERS (les curtes) sí que es dibuixen quan toca: són
    # el gruix de la paret vist des del passadís en passar per una porta, i
    # són la diferència entre una paret i un cartró.
    for (eix, fix, cap, a, b) in (
        ("z", z0, -1, x0, x1),
        ("z", z1, +1, x0, x1),
        ("x", x0, -1, z0, z1),
        ("x", x1, +1, z0, z1),
    ):
        if not cara_visible(fix, eix, a, b, cap):
            cares_fora += 1
            continue
        if eix == "z":
            T.pla(m, "z", fix, x0, x1, 0, ALCADA, cap, uv_paret_z, PAS_PARET)
        else:
            T.pla(m, "x", fix, 0, ALCADA, z0, z1, cap, uv_paret_x, PAS_PARET)

    # Els relleus, només a les cares llargues que es veuen. El que importa no
    # és el volum sinó la línia d'ombra que deixen: és el que es veu de lluny
    # en un passadís de setanta metres, i és el que el feia semblar un tub.
    # La cara que toca la paret no es dibuixa (`cares`): no es veu mai.
    for cap in (-1, +1):
        if llarga_en_x:
            if not cara_visible(z0 if cap < 0 else z1, "z", x0, x1, cap):
                continue
            w = z0 if cap < 0 else z1
            T.caixa("socol", x0, x1, 0, SOCOL_ALT, w, w + cap * SOCOL_SURT,
                    uv_zero, cares="x-,x+,y+,z-,z+")
            T.caixa(mb, x0, x1, BARANA_BAIX, BARANA_DALT, w, w + cap * BARANA_SURT,
                    uv_zero, cares="x-,x+,y-,y+,z-,z+")
            T.caixa("cornisa", x0, x1, ALCADA - CORNISA_ALT, ALCADA,
                    w, w + cap * CORNISA_SURT, uv_zero, cares="x-,x+,y-,z-,z+")
        else:
            if not cara_visible(x0 if cap < 0 else x1, "x", z0, z1, cap):
                continue
            w = x0 if cap < 0 else x1
            T.caixa("socol", w, w + cap * SOCOL_SURT, 0, SOCOL_ALT, z0, z1,
                    uv_zero, cares="x-,x+,y+,z-,z+")
            T.caixa(mb, w, w + cap * BARANA_SURT, BARANA_BAIX, BARANA_DALT, z0, z1,
                    uv_zero, cares="x-,x+,y-,y+,z-,z+")
            T.caixa("cornisa", w, w + cap * CORNISA_SURT, ALCADA - CORNISA_ALT, ALCADA,
                    z0, z1, uv_zero, cares="x-,x+,y-,z-,z+")
print("  %d cares de paret descartades per enterrades" % cares_fora)

# ===========================================================================
#  2. TERRES I SOSTRE
# ===========================================================================
#
# Es dibuixen per zona, amb el color i la textura que la zona ja té a
# `mon.js`: el canvi de material per sala és informació, no decoració —et diu
# que has canviat de lloc abans de llegir cap cartell.
#
# El passadís vertical es parteix als creuaments amb els tres horitzontals.
# Al joc els dos terres se superposen al mateix pla i hi ha baralla de
# profunditat; aquí es retallen i el problema desapareix.

print("· terres i sostre")
ZONES = {z["id"]: z for z in P["zones"]}
HORITZONTALS = [z for z in P["zones"] if z["mena"] == "passadis" and z["horitzontal"]]


def dins_horitzontal(gz):
    return any(h["z"][0] - 1e-6 <= gz <= h["z"][1] + 1e-6 for h in HORITZONTALS)


# El passadís vertical travessa els tres horitzontals. Als encreuaments el
# sostre el posa l'horitzontal, i per tant les lluminàries que el motor hi
# calcularia quedarien damunt d'un sostre massís i no il·luminarien res (i, a
# sobre, es duplicarien amb les de l'horitzontal). Es treuen aquí, una sola
# vegada, perquè les facin servir igual el sostre i les lluminàries.
for _z in P["zones"]:
    if _z["id"] == "v":
        _z["fluorescents"] = [f for f in _z["fluorescents"] if not dins_horitzontal(f["z"])]
        _z["reixetes"] = [r for r in _z["reixetes"] if not dins_horitzontal(r["z"])]


def trams_vertical(z0, z1):
    """Parteix el passadís vertical pels trams que ja cobreix un horitzontal."""
    talls = []
    for h in HORITZONTALS:
        talls.append((h["z"][0], h["z"][1]))
    talls.sort()
    trams, cursor = [], z0
    for a, b in talls:
        if a > cursor:
            trams.append((cursor, min(a, z1)))
        cursor = max(cursor, b)
    if cursor < z1:
        trams.append((cursor, z1))
    return [(a, b) for a, b in trams if b - a > 0.05]


def forats_de(z):
    """
    Els buits que el fals sostre ha de deixar: les lluminàries i les
    reixetes de retorn d'aire.

    AIXÒ NO ÉS UN DETALL. La primera versió feia el sostre sencer i hi
    encastava les lluminàries a sobre; el resultat va ser un hospital negre,
    perquè el difusor quedava TAPAT pel sostre i tota la llum es quedava
    atrapada al plenum durant la cocció. El forat ha de ser un forat de debò.
    """
    fora = []
    for f in z["fluorescents"]:
        ll, am = (LLUM_LLARG, LLUM_AMPLE) if f["horitzontal"] else (LLUM_AMPLE, LLUM_LLARG)
        fora.append((f["x"] - ll / 2, f["x"] + ll / 2, f["z"] - am / 2, f["z"] + am / 2))
    for r in z["reixetes"]:
        fora.append((r["x"] - REIXETA / 2, r["x"] + REIXETA / 2,
                     r["z"] - REIXETA / 2, r["z"] + REIXETA / 2))
    return fora


def sostre_amb_forats(x0, x1, za, zb, forats):
    """
    Rectangle de sostre amb els forats retallats.

    Es recorre la graella normal i NOMÉS les cel·les que toquen un forat es
    tornen a partir amb les línies d'aquell forat. Partir la zona sencera per
    cada forat multiplicaria les cares per deu sense guanyar res: els forats
    són petits i estan escampats.
    """
    nu = max(1, round((x1 - x0) / PAS_SOSTRE))
    nv = max(1, round((zb - za) / PAS_SOSTRE))
    for i in range(nu):
        cx0, cx1 = x0 + (x1 - x0) * i / nu, x0 + (x1 - x0) * (i + 1) / nu
        for j in range(nv):
            cz0, cz1 = za + (zb - za) * j / nv, za + (zb - za) * (j + 1) / nv
            toquen = [f for f in forats
                      if f[0] < cx1 and f[1] > cx0 and f[2] < cz1 and f[3] > cz0]
            if not toquen:
                T.pla("sostre", "y", ALCADA, cx0, cx1, cz0, cz1, -1, uv_sostre, pas=999)
                continue
            xs = sorted({cx0, cx1} | {min(max(v, cx0), cx1) for f in toquen for v in f[:2]})
            zs = sorted({cz0, cz1} | {min(max(v, cz0), cz1) for f in toquen for v in f[2:]})
            for a in range(len(xs) - 1):
                for b in range(len(zs) - 1):
                    mx, mz = (xs[a] + xs[a + 1]) / 2, (zs[b] + zs[b + 1]) / 2
                    if xs[a + 1] - xs[a] < 1e-4 or zs[b + 1] - zs[b] < 1e-4:
                        continue
                    if any(f[0] < mx < f[1] and f[2] < mz < f[3] for f in toquen):
                        continue   # és el forat: aquí no hi va sostre
                    T.pla("sostre", "y", ALCADA, xs[a], xs[a + 1], zs[b], zs[b + 1],
                          -1, uv_sostre, pas=999)


for z in P["zones"]:
    if z["id"] == "v":
        caixes = [(z["x"][0], z["x"][1], a, b) for a, b in trams_vertical(z["z"][0], z["z"][1])]
    else:
        caixes = [(z["x"][0], z["x"][1], z["z"][0], z["z"][1])]
    forats = forats_de(z)
    for (x0, x1, za, zb) in caixes:
        T.pla("terra.%s" % z["id"], "y", 0.0, x0, x1, za, zb, +1, uv_terra, PAS_TERRA)
        # El sostre es queda a ALCADA, igual que al joc: la fondària la hi
        # donen la cornisa i els buits de les lluminàries, no una alçada
        # diferent, que trencaria la relació amb les portes del motor.
        sostre_amb_forats(x0, x1, za, zb, forats)

# ===========================================================================
#  3. LLUMINÀRIES ENCASTADES I REIXETES
# ===========================================================================
#
# Al joc, els fluorescents són una carcassa enganxada sota el sostre: una
# caixa plana que de perfil no existeix. Aquí es fa el forat: el difusor puja
# 14 cm per dins del fals sostre i les quatre parets del buit queden a la
# vista. És el mateix nombre de lluminàries i als mateixos llocs —el càlcul
# és el del motor, copiat a `planta.mjs`—, però ara el sostre té gruix.

print("· lluminàries i reixetes")

# Les lluminàries que de debò il·luminen durant la cocció. Es guarden aquí i
# es creen més avall, quan ja hi ha escena: són llums de Blender, no
# geometria, i NO s'exporten al `.glb` (l'exportador té `export_lights`
# apagat). Al joc hi arriba només el seu resultat, cuit als vèrtexs.
LLUMS = []


def tint_de(z):
    """
    El color de cada zona, el mateix que el motor dona als seus punts de llum.

    Això importa més del que sembla. A `motor3d.js`, qui tenyeix cada sala del
    seu color són els punts de llum, i l'arquitectura del model ja no els rep
    (vegeu `hospital3d.js`). Si el tint no es cogués aquí, l'hospital perdria
    el codi de colors per sales, que no és decoració: és com saps on ets.
    La barreja cap al blanc és la del motor (0,68), i per la mateixa raó: el
    to pur convertia les sales en discoteques.
    """
    if z["mena"] == "sala":
        c = z["color"]
        return tuple(v + (1.0 - v) * 0.68
                     for v in ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255))
    return (0.86, 0.94, 1.0)   # 0xdcf0ff: els tubs freds dels passadissos


def de_nit(z, k):
    """
    LA LLUM DE NIT. Als passadissos d'un hospital de matinada s'apaga un tub
    de cada dos, i les sales es queden a mitja llum. És el que fa que hi hagi
    bassals de llum i trams foscos entremig, en comptes d'un passadís
    il·luminat igual de punta a punta (que és el que es llegeix com a «dia»).
    Torna el factor d'encesa del fluorescent `k` de la zona `z`.
    """
    if z["mena"] == "passadis":
        return 1.0 if k % 2 == 0 else 0.12
    return 0.72 if k % 3 else 0.95


for z in P["zones"]:
    tint = tint_de(z)
    for k, f in enumerate(z["fluorescents"]):
        ll, am = (LLUM_LLARG, LLUM_AMPLE) if f["horitzontal"] else (LLUM_AMPLE, LLUM_LLARG)
        LLUMS.append((f["x"], f["z"], tint, ll * 0.92, am * 0.92, de_nit(z, k)))
    for k, f in enumerate(z["fluorescents"]):
        llarg, ample = (LLUM_LLARG, LLUM_AMPLE) if f["horitzontal"] else (LLUM_AMPLE, LLUM_LLARG)
        x0, x1 = f["x"] - llarg / 2, f["x"] + llarg / 2
        z0, z1 = f["z"] - ample / 2, f["z"] + ample / 2
        dalt = ALCADA + LLUM_FONS
        # Les quatre cares del buit, mirant cap ENDINS: el buit es mira des de
        # sota, i una caixa normal ensenyaria la cara de fora, que des d'aquí
        # no es veu (i deixaria el forat buit i negre).
        T.pla("carcassa", "x", x0, ALCADA, dalt, z0, z1, +1, uv_zero, pas=999)
        T.pla("carcassa", "x", x1, ALCADA, dalt, z0, z1, -1, uv_zero, pas=999)
        T.pla("carcassa", "z", z0, x0, x1, ALCADA, dalt, +1, uv_zero, pas=999)
        T.pla("carcassa", "z", z1, x0, x1, ALCADA, dalt, -1, uv_zero, pas=999)
        # El difusor, al fons del buit. És l'única peça emissiva del model: és
        # la que cou la llum de tot l'hospital.
        T.pla("llum" if de_nit(z, k) > 0.5 else "llum.nit", "y", dalt - 0.01, x0, x1, z0, z1, -1, uv_zero, pas=999)

    for r in z["reixetes"]:
        x0, x1 = r["x"] - REIXETA / 2, r["x"] + REIXETA / 2
        z0, z1 = r["z"] - REIXETA / 2, r["z"] + REIXETA / 2
        dalt = ALCADA + 0.09
        T.pla("carcassa", "x", x0, ALCADA, dalt, z0, z1, +1, uv_zero, pas=999)
        T.pla("carcassa", "x", x1, ALCADA, dalt, z0, z1, -1, uv_zero, pas=999)
        T.pla("carcassa", "z", z0, x0, x1, ALCADA, dalt, +1, uv_zero, pas=999)
        T.pla("carcassa", "z", z1, x0, x1, ALCADA, dalt, -1, uv_zero, pas=999)
        T.pla("reixeta", "y", dalt - 0.01, x0, x1, z0, z1, -1,
              (lambda a, b: lambda gx, alt, gz: ((gx - a) / REIXETA, (gz - b) / REIXETA))(x0, z0),
              pas=999)

# ===========================================================================
#  4. LLINDARS DE PORTA
# ===========================================================================
#
# La franja metàl·lica que separa el vinil d'una sala del de la següent.
# Només és una xapa de deu centímetres, però és el detall que fa que el canvi
# de color del terra sembli una obra i no un canvi de material per art de
# màgia. Va a 1,2 cm de terra, per sobre de la franja de color que el motor
# ja pinta davant de cada porta.

print("· llindars")
for d in P["portes"]:
    if d["vertical"]:
        T.pla("inox", "y", 0.012, d["x"] - 0.07, d["x"] + 0.07,
              d["z"] - AMPLE_PORTA / 2, d["z"] + AMPLE_PORTA / 2, +1, uv_zero, pas=999)
    else:
        T.pla("inox", "y", 0.012, d["x"] - AMPLE_PORTA / 2, d["x"] + AMPLE_PORTA / 2,
              d["z"] - 0.07, d["z"] + 0.07, +1, uv_zero, pas=999)

# ===========================================================================
#  5. MARCS DE FINESTRA
# ===========================================================================
#
# El vidre i l'ampit els continua posant el motor (la textura de nit amb la
# ciutat al fons és seva i es vol conservar). El que hi falta és el marc: els
# dos brancals i la llinda, que sobresurten 4 cm i deixen el vidre enfonsat.
# Una finestra enfonsada dins d'una paret gruixuda és el que diu que la paret
# té gruix.

print("· marcs de finestra")
for w in P["finestres"]:
    gir = w["gir"]
    # Cap on mira la façana, deduït del gir que ja fa servir el motor.
    if abs(gir - math.pi / 2) < 0.1:
        dins = (1, 0)
    elif abs(gir + math.pi / 2) < 0.1:
        dins = (-1, 0)
    elif abs(gir) < 0.1:
        dins = (0, 1)
    else:
        dins = (0, -1)

    gruix_marc = 0.05
    amp, alt = FIN["ample"] + 0.14, FIN["alt"] + 0.14
    y0, y1 = FIN["centre"] - alt / 2, FIN["centre"] + alt / 2
    perfil = 0.07  # amplada del marc

    if dins[0]:  # façana est o oest: el marc corre en Z
        xa = w["x"]
        xb = w["x"] + dins[0] * gruix_marc
        x0, x1 = min(xa, xb), max(xa, xb)
        for za, zb in ((w["z"] - amp / 2, w["z"] - amp / 2 + perfil),
                       (w["z"] + amp / 2 - perfil, w["z"] + amp / 2)):
            T.caixa("marc", x0, x1, y0, y1, za, zb, uv_zero)
        for ya, yb in ((y0, y0 + perfil), (y1 - perfil, y1)):
            T.caixa("marc", x0, x1, ya, yb, w["z"] - amp / 2, w["z"] + amp / 2, uv_zero)
    else:        # façana nord o sud: el marc corre en X
        za = w["z"]
        zb = w["z"] + dins[1] * gruix_marc
        z0, z1 = min(za, zb), max(za, zb)
        for xa, xb in ((w["x"] - amp / 2, w["x"] - amp / 2 + perfil),
                       (w["x"] + amp / 2 - perfil, w["x"] + amp / 2)):
            T.caixa("marc", xa, xb, y0, y1, z0, z1, uv_zero)
        for ya, yb in ((y0, y0 + perfil), (y1 - perfil, y1)):
            T.caixa("marc", w["x"] - amp / 2, w["x"] + amp / 2, ya, yb, z0, z1, uv_zero)

# ===========================================================================
#  6. EL DETALL DE CADA SALA
# ===========================================================================
#
# Tot va enganxat a una paret o penjat del sostre (vegeu el punt 3 de dalt).
# Les posicions no són a l'atzar: surten de `mon.js`, de les persones i dels
# objectes que ja hi ha. El capçal de llit va darrere d'un llit de debò, i la
# guia de cortina volta un pacient de debò.

print("· detall de sala")


def capcal(x, z, cara, ample=2.1):
    """
    Capçal de llit: el panell de gasos medicinals amb la regleta de llum.
    És LA peça que fa que una habitació es llegeixi com una habitació
    d'hospital i no com un despatx amb un llit. `cara` és cap a on mira la
    paret on es penja: (dx, dz) unitari cap a dins de la sala.
    """
    dx, dz = cara
    # Panell, regleta i preses: res passa de `SURT_PARET` (vegeu allà).
    gruix = 0.06
    y0, y1 = 0.78, 1.95
    if dx:  # paret est/oest: el panell corre en Z
        T.caixa("panell", x, x + dx * gruix, y0, y1, z - ample / 2, z + ample / 2, uv_zero)
        # Regleta de llum indirecta a dalt: el que es veu encès de nit.
        T.caixa("llum.freda", x, x + dx * (gruix + 0.03), y1, y1 + 0.08,
                z - ample / 2, z + ample / 2, uv_zero)
        # Preses de gasos: tres cubetes que surten del panell.
        for t in (-0.45, 0.0, 0.45):
            T.caixa("inox", x + dx * gruix, x + dx * (gruix + 0.04), 1.35, 1.52,
                    z + t - 0.09, z + t + 0.09, uv_zero)
    else:   # paret nord/sud: el panell corre en X
        T.caixa("panell", x - ample / 2, x + ample / 2, y0, y1, z, z + dz * gruix, uv_zero)
        T.caixa("llum.freda", x - ample / 2, x + ample / 2, y1, y1 + 0.08,
                z, z + dz * (gruix + 0.03), uv_zero)
        for t in (-0.45, 0.0, 0.45):
            T.caixa("inox", x + t - 0.09, x + t + 0.09, 1.35, 1.52,
                    z + dz * gruix, z + dz * (gruix + 0.04), uv_zero)


def guia_cortina(x, z, ample=2.6, fons=2.4):
    """Guia de cortina penjada del sostre, en U al voltant d'un llit."""
    y0, y1 = ALCADA - 0.26, ALCADA - 0.18
    g = 0.05
    T.caixa("inox", x - ample / 2, x + ample / 2, y0, y1, z - fons / 2 - g, z - fons / 2 + g, uv_zero)
    for s in (-1, 1):
        T.caixa("inox", x + s * ample / 2 - g, x + s * ample / 2 + g, y0, y1,
                z - fons / 2, z + fons / 2, uv_zero)


# El màxim que pot sortir de la paret una cosa penjada (armari d'extintor,
# panells, capçals...). Amb 17 cm, el jugador que anava fregant la paret per
# un passadís se'ls trobava davant la cara: la col·lisió és de la paret
# (`colisions.js`) i el moble penjat no en té, de manera que el travessava.
# Deu centímetres és el que cap dins del radi del jugador sense que es noti.
SURT_PARET = 0.10


def placa_paret(x, z, cara, ample, alt, baix, mat, gruix=0.06):
    """Qualsevol caixa plana enganxada a una paret (armaris, panells, plaques)."""
    dx, dz = cara
    if dx:
        xa, xb = x, x + dx * gruix
        T.caixa(mat, min(xa, xb), max(xa, xb), baix, baix + alt,
                z - ample / 2, z + ample / 2, uv_zero)
    else:
        za, zb = z, z + dz * gruix
        T.caixa(mat, x - ample / 2, x + ample / 2, baix, baix + alt,
                min(za, zb), max(za, zb), uv_zero)


def conducte(x0, x1, z0, z1, alt=ALCADA - 0.34, radi=0.14):
    """Tub de serveis vist, sota el sostre. Fa 'edifici' com poca cosa més."""
    gx = radi if abs(x1 - x0) < 1e-6 else 0.0   # si no corre en X, li cal gruix
    gz = radi if abs(z1 - z0) < 1e-6 else 0.0
    T.caixa("inox", x0 - gx, x1 + gx, alt - radi, alt + radi, z0 - gz, z1 + gz, uv_zero)


# Les peces que ja hi eren i que el mobiliari nou ha de respectar. El
# mobiliari de la secció 8 es reparteix SOL per les parets, i aquesta llista
# és el que li diu on ja hi ha alguna cosa (capçals, rentamans...).
OCUP = []


def ocupa(x0, x1, z0, z1):
    OCUP.append((min(x0, x1), max(x0, x1), min(z0, z1), max(z0, z1)))


# --- UCI: tres llits contra la paret nord, amb guia de cortina -------------
LLITS_CAPCAL = []
for k, bx in enumerate((-27.0, -22.5, -18.5)):
    capcal(bx, -32 + GRUIX / 2, (0, 1))
    guia_cortina(bx, -29.6)
    ocupa(bx - 1.4, bx + 1.4, -32, -29.0)
    LLITS_CAPCAL.append((bx, -32 + GRUIX / 2, (0, 1), "LLIT %d" % (k + 1)))
# El llit interactiu d'UCI (x −24, z −26) no toca paret: només la guia.
guia_cortina(-24.0, -26.0)

# --- URGÈNCIES: dos boxes contra la paret de ponent ------------------------
for k, bz in enumerate((-13.0, -6.0)):
    capcal(-34 + GRUIX / 2, bz, (1, 0))
    guia_cortina(-28.0, bz, ample=2.6, fons=2.4)
    ocupa(-34, -31.0, bz - 1.4, bz + 1.4)
    LLITS_CAPCAL.append((-34 + GRUIX / 2, bz, (1, 0), "BOX %d" % (k + 1)))

# --- BLOC QUIRÚRGIC: rail de làmpada i conductes ---------------------------
# La làmpada quirúrgica penja sobre la taula d'operacions de `mon.js`
# (x 14, z −26): aquí hi va el rail del sostre; la làmpada ja hi és.
T.caixa("inox", 11.5, 16.5, ALCADA - 0.22, ALCADA - 0.12, -26.1, -25.9, uv_zero)
for zz in (-30.5, -22.0):
    conducte(4.0, 33.0, zz, zz)

# --- MAGATZEM: conductes ----------------------------------------------------
for zz in (-5.0, -16.0):
    conducte(3.0, 33.0, zz, zz)

# --- INFERMERIA: conducte ---------------------------------------------------
conducte(3.0, 33.0, 4.0, 4.0)

# --- ENTRADA: fals sostre de recepció i el rètol il·luminat -----------------
# Banda de fals sostre més baix sobre el taulell de recepció: la manera més
# barata que hi ha de donar escala a una sala de 68 m d'amplada.
T.caixa("cornisa", -30.0, -20.0, ALCADA - 0.45, ALCADA - 0.38, 28.0, 33.0, uv_zero)
T.caixa("cornisa", -30.0, -20.0, ALCADA - 0.45, ALCADA, 27.9, 28.1, uv_zero)
placa_paret(0.0, 34 - GRUIX / 2, (0, -1), 6.0, 1.1, 2.0, "senyal")    # rètol de recepció
ocupa(-3.2, 3.2, 33.0, 34)

# --- PASSADISSOS: el que hi ha en un passadís d'hospital de debò ----------
# Armaris d'extintor i dispensadors, alternats. Van sobre el passamà, a les
# parets dels tres passadissos horitzontals, cada dotze metres. No és
# decoració: és el que fa que caminar setanta metres no sembli caminar pel
# mateix metre setanta vegades.
print("· passadissos")
for h in HORITZONTALS:
    for i, xx in enumerate(range(-30, 31, 6)):
        if abs(xx) < 5:   # l'encreuament amb el passadís vertical: no hi ha paret
            continue
        # La paret de la vora NORD del passadís mira cap al SUD (cap a dins
        # del passadís), i a l'inrevés la de la vora sud. La cara interior
        # queda a mig gruix de paret de la cota del límit.
        for cota, cara in ((h["z"][0] + GRUIX / 2, (0, 1)), (h["z"][1] - GRUIX / 2, (0, -1))):
            ocupa(xx - 0.45, xx + 0.45, cota - 0.3, cota + 0.3)
            if i % 2 == 0:
                # Armari d'extintor: vermell, estret i alt.
                placa_paret(xx, cota, cara, 0.34, 0.78, 0.92, "extintor", gruix=SURT_PARET)
            else:
                # Dispensador de gel i la placa de senyalització de sobre.
                placa_paret(xx, cota, cara, 0.17, 0.30, 1.28, "panell", gruix=0.09)
                placa_paret(xx, cota, cara, 0.30, 0.42, 1.62, "llum.freda", gruix=0.03)

# El passadís vertical, igual. Les cotes estan triades a mà perquè han
# d'evitar tres coses: els tres encreuaments (on no hi ha paret), les portes
# d'est i oest de les sales (z = ±9), i el tram de l'entrada, que ocupa
# l'amplada sencera de l'edifici i per tant no té parets a x = ±2,6.
for zz in (-28.0, -24.0, -13.0, -5.0, 5.0, 13.0):
    for cota, cara in ((-2.6 + GRUIX / 2, (1, 0)), (2.6 - GRUIX / 2, (-1, 0))):
        placa_paret(cota, zz, cara, 0.34, 0.78, 0.92, "extintor", gruix=SURT_PARET)
        ocupa(cota - 0.3, cota + 0.3, zz - 0.45, zz + 0.45)

# ===========================================================================
#  7. ORIENTACIÓ: saber on ets i cap on has d'anar
# ===========================================================================
#
# AQUESTA ÉS LA SECCIÓ QUE RESOL LA QUEIXA. La planta ja era un hospital,
# però un hospital on tots els passadissos són iguals i totes les portes són
# la mateixa porta grisa. Caminaves setanta metres sense saber si anaves bé.
#
# Un hospital de debò ho resol amb tres coses, i són les tres que hi ha aquí.
# Cap d'elles no és decoració: totes tres responen una pregunta concreta.
#
#   · LÍNIES DE COLOR A TERRA — «cap on vaig?». La línia morada et porta a
#     l'UCI, la vermella a urgències. Surten de l'entrada, pugen pel passadís
#     principal i es parteixen cap a cada porta. És l'única senyalització que
#     funciona mentre camines mirant endavant, i és la que fa que un passadís
#     de setanta metres deixi de ser un tub.
#
#   · BALISES DE PORTA — «quina d'aquestes portes és?». Dos muntants del
#     color de la sala a cada brancal, encesos. Es veuen des del fons del
#     passadís, quan el cartell encara és un borrall gris, i de passada
#     tenyeixen el tros de terra de davant de la porta en coure la llum.
#
#   · RÈTOLS DE LLETRA GRAN — «on soc?». El nom curt al costat de cada porta,
#     a l'alçada dels ulls i prou gran per llegir-lo de lluny, i el nom
#     sencer a dins de la sala, gegant, a la paret que es mira en entrar.
#     Són lletres de debò, geometria, no una textura: es llegeixen de biaix i
#     no es desfan quan t'hi acostes. Surten de la font que Blender duu a
#     dins, i per tant no cal cap fitxer de font (ni els accents fallen).
#
# Tot plegat són unes 2.600 cares: menys d'un vuit per cent del model.

print("· orientació")

AMPLE_MARC = 0.22      # brancal del marc de porta, com a `motor3d.js`
SURT_MARC = 0.05       # el marc sobresurt això de la cara de la paret

PER_ID = {z["id"]: z for z in P["zones"]}
SALES_P = [z for z in P["zones"] if z["mena"] == "sala"]
# Mig passadís. COMPTE: a `mon.js` aquesta constant es diu `P`, però aquí `P`
# és la planta sencera —el JSON— i fer-les servir totes dues amb el mateix
# nom va costar un error de tipus a la primera passada.
MIG = K["P"]


def fora_de(paret):
    """(dx, dz) des de la porta cap a la banda del passadís."""
    return {"nord": (0, -1), "sud": (0, 1), "oest": (-1, 0), "est": (1, 0)}[paret]


# --- balises de porta ------------------------------------------------------
BALISA_BAIX, BALISA_DALT = 0.75, 2.55
BALISA_AMPLE = 0.18
# Van enganxades a la CARA DEL BRANCAL, no a la de la paret: el brancal que
# posa `motor3d.js` sobresurt 5 cm, i una balisa a la cara de la paret
# quedaria mig amagada darrere seu des de qualsevol angle de biaix.
BALISA_FORA = GRUIX / 2 + SURT_MARC + 0.006

for d in P["portes"]:
    dx, dz = fora_de(d["paret"])
    mat = "balisa.%s" % d["sala"]
    for costat in (-1, +1):
        desp = costat * (AMPLE_PORTA + AMPLE_MARC) / 2
        if d["vertical"]:
            fix = d["x"] + dx * BALISA_FORA
            T.pla(mat, "x", fix, BALISA_BAIX, BALISA_DALT,
                  d["z"] + desp - BALISA_AMPLE / 2, d["z"] + desp + BALISA_AMPLE / 2,
                  dx, uv_zero, pas=0.6)
        else:
            fix = d["z"] + dz * BALISA_FORA
            T.pla(mat, "z", fix, d["x"] + desp - BALISA_AMPLE / 2,
                  d["x"] + desp + BALISA_AMPLE / 2,
                  BALISA_BAIX, BALISA_DALT, dz, uv_zero, pas=0.6)


# --- línies de guia a terra ------------------------------------------------
GUIA_AMPLE = 0.16
GUIA_ALT = 0.006      # per sota del llindar d'inox (1,2 cm) i de la franja
                      # de color que el motor pinta davant la porta (2 cm)
GUIA_PAS = 2.4        # perquè la llum cuita tingui vèrtexs on posar-se

# El carril de cada sala dins del passadís principal. Les sales de ponent
# van a l'esquerra i les de llevant a la dreta, i les més llunyanes més cap
# a fora: així dues línies no se superposen mai i, quan en creues una, la
# que segueixes continua al mateix lloc.
CARRIL_V = {
    "coordinacio": -1.0, "urgencies": -1.6, "uci": -2.2,
    "infermeria": 1.0, "magatzem": 1.6, "quirofan": 2.2,
}
# Separació del carril respecte de l'eix d'un passadís horitzontal. Una
# porta de la paret SUD d'una sala dona al passadís de sota, i per tant la
# porta és a la vora NORD d'aquell passadís: el carril hi va arrambat.
CARRIL_H = 1.3
# D'on surten totes: de dins de l'entrada, uns metres abans de la porta
# central, que és per on es comença a caminar.
GUIA_ARRENCA = 23.0


def linia(mat, x0, z0, x1, z1):
    """Un tram recte de línia de guia, pintat a terra."""
    if abs(x1 - x0) < 1e-6:
        T.pla(mat, "y", GUIA_ALT, x0 - GUIA_AMPLE / 2, x0 + GUIA_AMPLE / 2,
              min(z0, z1), max(z0, z1), +1, uv_zero, pas=GUIA_PAS)
    else:
        T.pla(mat, "y", GUIA_ALT, min(x0, x1), max(x0, x1),
              z0 - GUIA_AMPLE / 2, z0 + GUIA_AMPLE / 2, +1, uv_zero, pas=GUIA_PAS)


guies = 0
for s in SALES_P:
    if s["id"] not in CARRIL_V:
        continue                      # l'entrada no en vol: és d'on surts
    carril = CARRIL_V[s["id"]]
    mat = "guia.%s" % s["id"]
    seves = [d for d in P["portes"] if d["sala"] == s["id"]]

    # Primer, on s'ha de partir el tronc: una derivació per porta.
    nusos = []
    for d in seves:
        if d["vertical"]:
            # Porta al passadís principal: la derivació és el mateix tronc.
            nusos.append(d["z"])
        else:
            # Porta a un passadís horitzontal: el carril va dins d'aquell
            # passadís, arrambat a la vora on hi ha la porta.
            eix = d["z"] + (-MIG if d["paret"] == "nord" else MIG)
            nusos.append(eix + (CARRIL_H if d["paret"] == "nord" else -CARRIL_H))

    # El tronc ha d'arribar a tots els nusos, surti d'on surti.
    linia(mat, carril, min(min(nusos), GUIA_ARRENCA), carril, max(max(nusos), GUIA_ARRENCA))
    guies += 1

    # I ara cada derivació, del tronc fins al llindar de la porta.
    for d in seves:
        if d["vertical"]:
            linia(mat, carril, d["z"], d["x"], d["z"])
        else:
            eix = d["z"] + (-MIG if d["paret"] == "nord" else MIG)
            lane = eix + (CARRIL_H if d["paret"] == "nord" else -CARRIL_H)
            linia(mat, carril, lane, d["x"], lane)      # al llarg del passadís
            linia(mat, d["x"], lane, d["x"], d["z"])    # l'esperó cap a dins
        guies += 1
print("  %d trams de línia de guia" % guies)


# --- rètols ----------------------------------------------------------------
#
# Aquí només es decideix QUÈ hi diu i ON va. Les lletres es fan més avall,
# quan ja hi ha escena de Blender (un text és un objecte, no un grapat de
# cares que es puguin acumular al Taller).
#
# Cada rètol es guarda com: text, on mira (normal, en coordenades de joc),
# alçada de la lletra, i la posició. La posició AL LLARG de la paret no es
# pot saber encara —depèn de l'amplada que ocupi la paraula, i això només ho
# sap Blender un cop convertida a malla—, de manera que es guarda l'àncora i
# el tram de paret on s'ha de quedar.
RETOLS = []

# 1) Al costat de cada porta, mirant el passadís. ALÇADA 2,45 m a posta: per
#    sobre dels extintors (fins a 1,70) i dels dispensadors (fins a 2,04) que
#    hi ha repartits pels passadissos, i per sota de la llinda (3,10).
for d in P["portes"]:
    sala = PER_ID[d["sala"]]
    dx, dz = fora_de(d["paret"])
    lo, hi = d["mur"]
    al_llarg = d["z"] if d["vertical"] else d["x"]
    # Cap a quina banda de la porta? Cap a dins del tram de paret, que és on
    # segur que hi ha paret: a l'altra banda hi podria haver la cantonada.
    cap = 1.0 if (lo + hi) / 2 >= al_llarg else -1.0
    RETOLS.append({
        "text": sala["curt"],
        "alt_lletra": 0.34,
        "y": 2.45,
        "normal": (dx, dz),
        # Sobre quin eix corre la paret, i el punt fix de l'altre.
        "eix": "z" if d["vertical"] else "x",
        "fix": (d["x"] if d["vertical"] else d["z"]) + (dx or dz) * (GRUIX / 2 + 0.016),
        "ancora": al_llarg,
        "cap": cap,
        # El rètol ha de començar passat el brancal, si no el brancal el tapa.
        "lliure": AMPLE_PORTA / 2 + AMPLE_MARC + 0.3,
        "marges": (lo + 0.4, hi - 0.4),
    })

# 2) A dins de cada sala, gegant, a la paret sense portes més llarga: és la
#    que mires en entrar. ALÇADA 2,84–3,36 m: per sobre de les finestres
#    (que acaben a 2,75) i de tot el mobiliari de paret, i per sota de la
#    cornisa del fals sostre (3,42).
RETOL_INTERIOR_ALT = 0.52
RETOL_INTERIOR_Y = 3.10
# L'entrada és l'excepció: al mig de la seva paret sud hi ha el rètol
# il·luminat de recepció (2,0–3,1 m), i el nom se li plantaria a sobre. Es
# corre vint metres a ponent: a deu (com era primer) queia just damunt del
# llum verd de SORTIDA de la porta de fora (x = ±10, vegeu `SORTIDES`) i
# les dues paraules es trepitjaven.
RETOL_INTERIOR_DESPL = {"entrada": -20.0}

for s in SALES_P:
    amb_porta = set(d["paret"] for d in P["portes"] if d["sala"] == s["id"])
    tria = None
    for paret in ("nord", "sud", "est", "oest"):
        if paret in amb_porta:
            continue
        llarg = (s["x"][1] - s["x"][0]) if paret in ("nord", "sud") else (s["z"][1] - s["z"][0])
        if tria is None or llarg > tria[0]:
            tria = (llarg, paret)
    if tria is None:
        continue
    _, paret = tria
    # La normal mira cap a DINS de la sala: just al revés que la de la porta.
    dx, dz = fora_de(paret)
    dx, dz = -dx, -dz
    vertical = paret in ("est", "oest")
    lo, hi = (s["z"] if vertical else s["x"])
    fix_base = (s["x"][0] if paret == "oest" else s["x"][1]) if vertical else \
               (s["z"][0] if paret == "nord" else s["z"][1])
    RETOLS.append({
        "text": s["curt"],
        "alt_lletra": RETOL_INTERIOR_ALT,
        "y": RETOL_INTERIOR_Y,
        "normal": (dx, dz),
        "eix": "z" if vertical else "x",
        "fix": fix_base + (dx or dz) * (GRUIX / 2 + 0.016),
        "ancora": RETOL_INTERIOR_DESPL.get(s["id"], (lo + hi) / 2),
        "cap": 0.0,          # centrat: no s'aparta de l'àncora
        "lliure": 0.0,
        "marges": (lo + 0.6, hi - 0.6),
    })
print("  %d rètols" % len(RETOLS))

# ===========================================================================
#  8. EL MOBILIARI I LA SENYALÍTICA
# ===========================================================================
#
# Les sales eren caixes buides amb quatre capses grises al mig que posava el
# motor a l'atzar (`omple()`, que `hospital3d.js` treu quan el model
# arriba). Aquí es moblen de debò, i amb dues regles que no es poden saltar:
#
#   · RES AL TERRA ON HI POT HAVER UN FERIT, UNA PORTA O ALGÚ. `planta.json`
#     porta els espais reservats (llits de la nit, pas i fulla de les
#     portes) i `ocupats.json` la gent i el mobiliari a mà de `mon.js` i
#     `mobiliari.js`. Cada moble es prova contra tots; si no hi cap, no es
#     posa i es diu.
#   · TOT ARRAMBAT A LA PARET. No hi ha col·lisions de mobiliari al joc: un
#     armari al mig d'una sala es travessaria. Contra la paret i amb poc
#     fons, és on hi seria de debò i on no fa nosa.
#
# El repartiment és automàtic: cada sala té una llista de mòduls (armaris,
# piques, prestatgeries, cadires...) i es van posant per les seves parets,
# saltant portes, finestres i el que ja hi ha. Així, si algun dia es mou
# una porta a `mon.js`, el mobiliari se n'aparta sol.

print("· mobiliari i senyalística")
import random as _atzar
_rnd = _atzar.Random(7)

RES = [(r["x"] - r["ample"] / 2, r["x"] + r["ample"] / 2, r["z"] - r["fons"] / 2, r["z"] + r["fons"] / 2)
       for r in P["reservats"]]
try:
    PUNTS = json.load(open(os.path.join(os.path.dirname(RUTA_PLANTA), "ocupats.json"), encoding="utf-8"))["punts"]
except Exception as e:  # noqa: BLE001
    print("  (sense ocupats.json: %s)" % e)
    PUNTS = []


# Els mobles que arriben a l'alçada del cos: el joc els fa servir de
# col·lisió (vegeu `public/hospital3d.js`), perquè un armari que es
# travessa és pitjor que no tenir-lo. Van al `.glb` com a dada de l'escena.
COSSOS = []


def cos(rect):
    x0, x1, z0, z1 = rect
    COSSOS.append({"x": round((x0 + x1) / 2, 3), "z": round((z0 + z1) / 2, 3),
                   "ample": round(x1 - x0, 3), "fons": round(z1 - z0, 3)})


def lliure(x0, x1, z0, z1, terra=True):
    x0, x1, z0, z1 = min(x0, x1), max(x0, x1), min(z0, z1), max(z0, z1)
    for (a0, a1, b0, b1) in OCUP + (RES if terra else []):
        if x0 < a1 and x1 > a0 and z0 < b1 and z1 > b0:
            return False
    if terra:
        for p in PUNTS:
            dx = max(x0 - p["x"], 0, p["x"] - x1)
            dz = max(z0 - p["z"], 0, p["z"] - z1)
            if dx * dx + dz * dz < p["r"] * p["r"]:
                return False
    return True


class Paret:
    """
    Una paret d'una sala vista des de dins: `u` corre al llarg de la paret
    (en coordenades de joc, x o z) i `n` és la distància cap a dins de la
    sala des de la cara de la paret.
    """

    def __init__(self, zona, nom):
        self.zona, self.nom = zona, nom
        x0, x1 = zona["x"]
        z0, z1 = zona["z"]
        g = GRUIX / 2
        if nom == "nord":
            self.llarg_x, self.cara, self.s, self.a0, self.a1 = True, z0 + g, 1, x0 + g, x1 - g
        elif nom == "sud":
            self.llarg_x, self.cara, self.s, self.a0, self.a1 = True, z1 - g, -1, x0 + g, x1 - g
        elif nom == "oest":
            self.llarg_x, self.cara, self.s, self.a0, self.a1 = False, x0 + g, 1, z0 + g, z1 - g
        else:
            self.llarg_x, self.cara, self.s, self.a0, self.a1 = False, x1 - g, -1, z0 + g, z1 - g
        # Trams prohibits: portes (amb el brancal i un pam) i finestres.
        self.portes, self.finestres = [], []
        for d in P["portes"]:
            if d["sala"] == zona["id"] and d["paret"] == nom:
                a = d["x"] if self.llarg_x else d["z"]
                self.portes.append((a - AMPLE_PORTA / 2 - 0.5, a + AMPLE_PORTA / 2 + 0.5))
        for w in P["finestres"]:
            if self.llarg_x and abs(w["z"] - self.cara) < 0.6 and self.a0 - 1 < w["x"] < self.a1 + 1:
                self.finestres.append((w["x"] - FIN["ample"] / 2 - 0.25, w["x"] + FIN["ample"] / 2 + 0.25))
            if not self.llarg_x and abs(w["x"] - self.cara) < 0.6 and self.a0 - 1 < w["z"] < self.a1 + 1:
                self.finestres.append((w["z"] - FIN["ample"] / 2 - 0.25, w["z"] + FIN["ample"] / 2 + 0.25))
        # Les parets d'un passadís no són de cap sala: la «sala» és la zona
        # del passadís i les portes de les sales hi donen igualment.
        if zona["mena"] == "passadis":
            for d in P["portes"]:
                a = d["x"] if self.llarg_x else d["z"]
                fix = d["z"] if self.llarg_x else d["x"]
                if (not d["vertical"]) == self.llarg_x and abs(fix - self.cara) < 0.6:
                    self.portes.append((a - AMPLE_PORTA / 2 - 0.5, a + AMPLE_PORTA / 2 + 0.5))

    def w(self, u, n):
        """(u, n) local → (gx, gz) de joc."""
        if self.llarg_x:
            return (u, self.cara + self.s * n)
        return (self.cara + self.s * n, u)

    def rect(self, u0, u1, n0, n1):
        a, b = self.w(u0, n0), self.w(u1, n1)
        return (min(a[0], b[0]), max(a[0], b[0]), min(a[1], b[1]), max(a[1], b[1]))

    def caixa(self, mat, u0, u1, y0, y1, n0, n1):
        x0, x1, z0, z1 = self.rect(u0, u1, n0, n1)
        T.caixa(mat, x0, x1, y0, y1, z0, z1, uv_metre)

    def normal(self):
        return (0, self.s) if self.llarg_x else (self.s, 0)

    def cap_tram(self, u0, u1, alt):
        """El tram [u0, u1] de paret es pot fer servir? (portes; i finestres si és alt)."""
        if u0 < self.a0 + 0.15 or u1 > self.a1 - 0.15:
            return False
        for (a, b) in self.portes + (self.finestres if alt else []):
            if u0 < b and u1 > a:
                return False
        # I darrere hi ha d'haver PARET de debò: als encreuaments dels
        # passadissos no n'hi ha, i un armari penjat de l'aire es veu de lluny.
        for t in (0.02, 0.5, 0.98):
            gx, gz = self.w(u0 + (u1 - u0) * t, -0.08)
            if not any(x0 - 1e-3 <= gx <= x1 + 1e-3 and z0 - 1e-3 <= gz <= z1 + 1e-3
                       for (x0, x1, z0, z1) in CAIXES):
                return False
        return True


def cilindre(mat, c, r, h, eix="y", n=12, y_base=True):
    """Cilindre tancat. `c` és el centre de la base (si `y_base`) en coordenades de joc."""
    cx, cy, cz = c
    anells = []
    for k in (0, 1):
        anell = []
        for i in range(n):
            t = 2 * math.pi * i / n
            a, b = math.cos(t) * r, math.sin(t) * r
            if eix == "y":
                anell.append((cx + a, cy + k * h, cz + b))
            elif eix == "x":
                anell.append((cx + k * h, cy + a, cz + b))
            else:
                anell.append((cx + a, cy + b, cz + k * h))
        anells.append(anell)
    for i in range(n):
        j = (i + 1) % n
        q = [anells[0][i], anells[0][j], anells[1][j], anells[1][i]]
        T.cara(mat, q if eix != "y" else q[::-1], [uv_metre(*p) for p in q])
    T.cara(mat, anells[0] if eix == "y" else anells[0][::-1], [uv_metre(*p) for p in anells[0]])
    T.cara(mat, anells[1][::-1] if eix == "y" else anells[1], [uv_metre(*p) for p in anells[1]])


# --------------------------------------------------------------- els mòduls
# Cadascun rep la paret i on comença (`u`), i torna l'amplada que ocupa, o
# None si no hi cap. `prova` fa la comprovació sense dibuixar res.

def _cap(pa, u, ample, fons, alt, terra=True):
    if not pa.cap_tram(u, u + ample, alt > 1.25):
        return False
    return lliure(*pa.rect(u, u + ample, 0.0, fons + 0.15), terra=terra)


def m_armari(pa, u, pica=False):
    A, F = (1.0 if pica else 1.2), 0.6
    if not _cap(pa, u, A, F, 0.95):
        return None
    pa.caixa("socol", u + 0.02, u + A - 0.02, 0.0, 0.10, 0.0, F - 0.07)
    pa.caixa("laminat", u, u + A, 0.10, 0.88, 0.0, F - 0.02)
    portes = 2
    for k in range(portes):
        a0 = u + 0.01 + k * A / portes
        a1 = u + (k + 1) * A / portes - 0.01
        pa.caixa("fusta", a0, a1, 0.13, 0.86, F - 0.02, F)
        hx = a1 - 0.07 if k == 0 else a0 + 0.05
        pa.caixa("inox", hx, hx + 0.02, 0.62, 0.80, F, F + 0.025)
    pa.caixa("taulell", u - 0.01, u + A + 0.01, 0.88, 0.92, 0.0, F + 0.02)
    pa.caixa("taulell", u, u + A, 0.92, 1.02, 0.0, 0.02)          # el sòcol de darrere
    if pica:
        # La pica: un buit d'inox i l'aixeta de coll de cigne.
        c = u + A / 2
        pa.caixa("inox", c - 0.25, c + 0.25, 0.86, 0.925, 0.12, 0.48)
        pa.caixa("fosc", c - 0.21, c + 0.21, 0.925, 0.927, 0.16, 0.44)
        pa.caixa("inox", c - 0.02, c + 0.02, 0.92, 1.22, 0.05, 0.09)
        pa.caixa("inox", c - 0.02, c + 0.02, 1.18, 1.22, 0.05, 0.28)
        pa.caixa("inox", c - 0.015, c + 0.015, 1.10, 1.20, 0.25, 0.28)
        # Dispensador de sabó i paper.
        pa.caixa("plastic", c + 0.32, c + 0.44, 1.15, 1.40, 0.0, 0.10)
        pa.caixa("plastic", c - 0.62, c - 0.30, 1.20, 1.55, 0.0, 0.14)
        # Mirall.
        pa.caixa("marc", c - 0.32, c + 0.26, 1.35, 1.95, 0.0, 0.02)
        pa.caixa("vidre", c - 0.30, c + 0.24, 1.37, 1.93, 0.02, 0.025)
    elif pa.cap_tram(u, u + A, True):
        # Armari penjat a sobre.
        pa.caixa("laminat", u, u + A, 1.50, 2.22, 0.0, 0.33)
        for k in range(2):
            a0 = u + 0.01 + k * A / 2
            a1 = u + (k + 1) * A / 2 - 0.01
            pa.caixa("fusta", a0, a1, 1.52, 2.20, 0.33, 0.35)
            hx = a1 - 0.07 if k == 0 else a0 + 0.05
            pa.caixa("inox", hx, hx + 0.02, 1.54, 1.70, 0.35, 0.37)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_pica(pa, u):
    return m_armari(pa, u, pica=True)


def m_columna(pa, u):
    A, F, H = 0.8, 0.6, 2.15
    if not _cap(pa, u, A, F, H):
        return None
    pa.caixa("socol", u + 0.02, u + A - 0.02, 0.0, 0.10, 0.0, F - 0.07)
    pa.caixa("laminat", u, u + A, 0.10, H, 0.0, F - 0.02)
    pa.caixa("fusta", u + 0.01, u + A / 2 - 0.005, 0.13, H - 0.03, F - 0.02, F)
    pa.caixa("fusta", u + A / 2 + 0.005, u + A - 0.01, 0.13, H - 0.03, F - 0.02, F)
    for hx in (u + A / 2 - 0.06, u + A / 2 + 0.04):
        pa.caixa("inox", hx, hx + 0.02, 0.95, 1.25, F, F + 0.025)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_prestatge(pa, u):
    A, F, H = 1.5, 0.5, 2.0
    if not _cap(pa, u, A, F, H):
        return None
    for a in (u, u + A - 0.03):
        for n in (0.02, F - 0.03):
            pa.caixa("inox", a, a + 0.03, 0.0, H, n, n + 0.03)
    for y in (0.12, 0.55, 0.98, 1.41, 1.84):
        pa.caixa("inox", u, u + A, y, y + 0.025, 0.0, F)
        # Caixes i safates a cada lleixa, de mides i colors repartits.
        a = u + 0.05
        while a < u + A - 0.2:
            amp = _rnd.uniform(0.18, 0.42)
            if a + amp > u + A - 0.05:
                break
            alt = _rnd.uniform(0.14, 0.33) if y < 1.8 else _rnd.uniform(0.1, 0.18)
            fons = _rnd.uniform(0.28, 0.44)
            if _rnd.random() < 0.82:
                pa.caixa(_rnd.choice(("caixa", "caixa", "blau", "blanc", "caixa")), a, a + amp,
                         y + 0.025, y + 0.025 + alt, 0.04, 0.04 + fons)
            a += amp + _rnd.uniform(0.02, 0.08)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_cadires(pa, u, n=3):
    A, F = 0.56 * n + 0.1, 0.62
    if not _cap(pa, u, A, F, 0.9):
        return None
    pa.caixa("inox", u + 0.05, u + A - 0.05, 0.36, 0.40, 0.25, 0.33)        # la biga
    for a in (u + 0.15, u + A - 0.19):
        pa.caixa("inox", a, a + 0.04, 0.0, 0.38, 0.27, 0.31)
        pa.caixa("inox", a - 0.02, a + 0.06, 0.0, 0.02, 0.08, 0.55)
    for k in range(n):
        a = u + 0.08 + k * 0.56
        pa.caixa("blau", a, a + 0.5, 0.40, 0.46, 0.10, 0.56)                 # seient
        pa.caixa("blau", a, a + 0.5, 0.46, 0.88, 0.06, 0.12)                 # respatller
        pa.caixa("inox", a + 0.22, a + 0.28, 0.40, 0.70, 0.04, 0.06)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_pantalla(pa, u):
    A = 1.3
    if not _cap(pa, u, A, 0.1, 2.4, terra=False):
        return None
    pa.caixa("fosc", u, u + A, 1.55, 2.30, 0.0, 0.07)
    pa.caixa("pantalla", u + 0.04, u + A - 0.04, 1.59, 2.26, 0.07, 0.075)
    ocupa(*pa.rect(u, u + A, 0.0, 0.08))
    return A


def m_suro(pa, u):
    A = 1.5
    if not _cap(pa, u, A, 0.05, 2.2, terra=False):
        return None
    pa.caixa("marc", u, u + A, 1.15, 2.15, 0.0, 0.025)
    pa.caixa("suro", u + 0.04, u + A - 0.04, 1.19, 2.11, 0.025, 0.03)
    for k in range(7):
        a = u + 0.08 + _rnd.uniform(0, A - 0.42)
        y = 1.24 + _rnd.uniform(0, 0.6)
        pa.caixa(_rnd.choice(("paper", "paper", "groc", "blanc")), a, a + _rnd.uniform(0.18, 0.3),
                 y, y + _rnd.uniform(0.2, 0.3), 0.03, 0.033 + 0.001 * k)
    ocupa(*pa.rect(u, u + A, 0.0, 0.05))
    return A


def m_pissarra(pa, u):
    A = 2.4
    if not _cap(pa, u, A, 0.06, 2.3, terra=False):
        return None
    pa.caixa("marc", u, u + A, 0.95, 2.20, 0.0, 0.025)
    pa.caixa("pissarra", u + 0.03, u + A - 0.03, 0.98, 2.17, 0.025, 0.03)
    pa.caixa("marc", u + 0.1, u + A - 0.1, 0.95, 0.98, 0.0, 0.08)       # la safata
    # El que hi ha escrit: ratlles, una taula de torns.
    for k in range(9):
        y = 2.05 - k * 0.11
        ll = _rnd.uniform(0.5, 1.6) if k % 4 else 2.0
        pa.caixa("tinta" if k % 3 else "tinta.vermella", u + 0.15, u + 0.15 + ll, y, y + 0.012, 0.03, 0.032)
    ocupa(*pa.rect(u, u + A, 0.0, 0.08))
    return A


def m_nevera(pa, u):
    A, F, H = 0.7, 0.65, 1.85
    if not _cap(pa, u, A, F, H):
        return None
    pa.caixa("blanc", u, u + A, 0.0, H, 0.0, F)
    pa.caixa("vidre", u + 0.05, u + A - 0.05, 0.6, H - 0.08, F, F + 0.005)
    pa.caixa("inox", u + A - 0.08, u + A - 0.05, 0.9, 1.5, F + 0.005, F + 0.04)
    for y in (0.75, 1.05, 1.35, 1.6):
        pa.caixa("blau", u + 0.08, u + A - 0.08, y, y + 0.1, F - 0.2, F - 0.03)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_parada(pa, u):
    """Carro de parades: vermell, amb calaixos i el desfibril·lador a sobre."""
    A, F = 0.8, 0.55
    if not _cap(pa, u, A, F, 1.2):
        return None
    pa.caixa("vermell", u, u + A, 0.12, 1.0, 0.05, F)
    for k in range(5):
        y = 0.2 + k * 0.16
        pa.caixa("fosc", u + 0.05, u + A - 0.05, y, y + 0.012, F, F + 0.004)
        pa.caixa("inox", u + A / 2 - 0.1, u + A / 2 + 0.1, y + 0.06, y + 0.08, F, F + 0.02)
    pa.caixa("fosc", u + 0.1, u + A - 0.1, 1.0, 1.22, 0.12, 0.45)
    pa.caixa("pantalla", u + 0.16, u + A - 0.16, 1.05, 1.18, 0.45, 0.452)
    for a in (u + 0.05, u + A - 0.1):
        for n in (0.1, F - 0.05):
            pa.caixa("fosc", a, a + 0.05, 0.0, 0.12, n - 0.025, n + 0.025)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_anestesia(pa, u):
    A, F, H = 0.9, 0.7, 1.7
    if not _cap(pa, u, A, F, H):
        return None
    pa.caixa("plastic", u, u + A, 0.12, 1.15, 0.05, F)
    pa.caixa("fosc", u + 0.05, u + A - 0.05, 0.0, 0.12, 0.1, F - 0.05)
    pa.caixa("plastic", u + 0.1, u + A - 0.1, 1.15, H, 0.05, 0.4)
    pa.caixa("fosc", u + 0.12, u + A - 0.12, 1.25, 1.62, 0.4, 0.43)
    pa.caixa("pantalla", u + 0.15, u + A - 0.15, 1.28, 1.59, 0.43, 0.432)
    pa.caixa("taulell", u - 0.02, u + A + 0.02, 0.95, 0.98, 0.05, F + 0.05)
    for k, col in enumerate(("verd", "blau", "blanc")):
        cilindre(col, (*pa.w(u + 0.15 + k * 0.3, 0.12)[:1], 0.15, pa.w(u + 0.15 + k * 0.3, 0.12)[1]), 0.06, 0.8)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_maquina(pa, u):
    """Màquina de vending: el frontal encès."""
    A, F, H = 0.95, 0.8, 1.9
    if not _cap(pa, u, A, F, H):
        return None
    pa.caixa("fosc", u, u + A, 0.0, H, 0.0, F)
    pa.caixa("pantalla.vending", u + 0.06, u + A - 0.3, 0.45, H - 0.12, F, F + 0.005)
    pa.caixa("inox", u + A - 0.25, u + A - 0.06, 0.9, 1.4, F, F + 0.01)
    pa.caixa("fosc", u + 0.08, u + A - 0.3, 0.12, 0.35, F, F + 0.01)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_planta(pa, u):
    A, F = 0.7, 0.7
    if not _cap(pa, u, A, F, 1.4):
        return None
    cx, cz = pa.w(u + A / 2, F / 2)
    cilindre("test", (cx, 0.0, cz), 0.24, 0.55, n=14)
    for k in range(9):
        a = 2 * math.pi * k / 9 + _rnd.uniform(-0.2, 0.2)
        r = _rnd.uniform(0.08, 0.25)
        y = 0.55 + _rnd.uniform(0.15, 0.85)
        x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
        T.caixa("fulla", x - 0.12, x + 0.12, y, y + 0.05, z - 0.06, z + 0.06, uv_metre)
        T.caixa("fulla", x - 0.04, x + 0.04, 0.5, y, z - 0.04, z + 0.04, uv_metre)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


def m_taulell(pa, u):
    """El taulell d'infermeria o de recepció: alt al davant, baix per treballar."""
    A, F = 4.2, 0.85
    if not _cap(pa, u, A, F, 1.2):
        return None
    pa.caixa("socol", u, u + A, 0.0, 0.1, 0.0, F - 0.06)
    pa.caixa("laminat", u, u + A, 0.10, 0.74, 0.0, 0.62)
    pa.caixa("taulell", u, u + A, 0.74, 0.78, 0.0, 0.66)
    pa.caixa("fusta", u, u + A, 0.0, 1.12, 0.66, F)                  # el frontal
    pa.caixa("taulell", u - 0.02, u + A + 0.02, 1.12, 1.16, 0.58, F + 0.04)
    for k in range(3):
        a = u + 0.4 + k * 1.35
        pa.caixa("fosc", a, a + 0.5, 0.78, 1.10, 0.22, 0.25)
        pa.caixa("pantalla", a + 0.02, a + 0.48, 0.81, 1.08, 0.25, 0.252)
        pa.caixa("fosc", a + 0.22, a + 0.28, 0.78, 0.86, 0.12, 0.22)
        pa.caixa("plastic", a - 0.02, a + 0.45, 0.78, 0.80, 0.32, 0.47)
    ocupa(*pa.rect(u, u + A, 0.0, F))
    cos(pa.rect(u, u + A, 0.0, F))
    return A


MODULS = {
    "armari": m_armari, "pica": m_pica, "columna": m_columna, "prestatge": m_prestatge,
    "cadires": m_cadires, "pantalla": m_pantalla, "suro": m_suro, "pissarra": m_pissarra,
    "nevera": m_nevera, "parada": m_parada, "anestesia": m_anestesia, "maquina": m_maquina,
    "planta": m_planta, "taulell": m_taulell,
}

# La llista de cada sala es fa servir en cicle; `None` deixa un tros lliure.
PLA = {
    "uci":        ["armari", "pica", "armari", "pantalla", "columna", None, "parada", "suro", "armari", None],
    "quirofan":   ["columna", "anestesia", "pica", "armari", "columna", None, "parada", "pantalla", None],
    "urgencies":  ["cadires", "pica", "armari", None, "columna", "pantalla", "parada", None, "suro"],
    "magatzem":   ["prestatge", "prestatge", None, "nevera", "prestatge", "columna", "prestatge", None],
    "coordinacio": ["pissarra", "columna", "pantalla", None, "suro", "armari", "armari", None],
    "infermeria": ["taulell", None, "armari", "pica", "columna", "suro", "nevera", None, "armari"],
    "entrada":    ["cadires", "cadires", "planta", None, "maquina", "cadires", "suro", "planta", None],
    "passadis":   [None, None, "cadires", None, None, "suro", None, None, "planta", None],
}

posats = {}
for zona in P["zones"]:
    pla = PLA.get(zona["id"], PLA["passadis"] if zona["mena"] == "passadis" else None)
    if not pla:
        continue
    parets = ("nord", "sud", "est", "oest")
    if zona["mena"] == "passadis":
        # Un passadís només té parets als costats llargs.
        parets = ("nord", "sud") if zona["horitzontal"] else ("est", "oest")
    k = 0
    for nom in parets:
        pa = Paret(zona, nom)
        u = pa.a0 + 0.35
        while u < pa.a1 - 0.5:
            quin = pla[k % len(pla)]
            if quin is None:
                k += 1
                u += 1.4 if zona["mena"] == "sala" else 3.0
                continue
            ample = MODULS[quin](pa, u)
            if ample:
                posats[quin] = posats.get(quin, 0) + 1
                k += 1
                u += ample + (0.08 if zona["mena"] == "sala" else 0.6)
            else:
                u += 0.5
print("  mòduls:", ", ".join("%s %d" % kv for kv in sorted(posats.items())))


# --- cortines dels llits de paret ------------------------------------------
# Plegades contra la paret, als dos braços de la guia: tancades no deixarien
# veure el capçal, i obertes del tot són el que hi ha de nit a una UCI.

def cortina(x0, z0, x1, z1, y0=0.38, y1=ALCADA - 0.24, plecs=None):
    llarg = math.hypot(x1 - x0, z1 - z0)
    if llarg < 0.05:
        return
    plecs = plecs or max(3, int(llarg / 0.11))
    ux, uz = (x1 - x0) / llarg, (z1 - z0) / llarg
    nx, nz = -uz, ux
    punts = []
    for i in range(plecs + 1):
        t = i / plecs
        amp = 0.05 * (1 if i % 2 else -1)
        punts.append((x0 + (x1 - x0) * t + nx * amp, z0 + (z1 - z0) * t + nz * amp))
    for (ax, az), (bx, bz) in zip(punts, punts[1:]):
        q = [(ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az)]
        T.cara("cortina", q, [uv_metre(*p) for p in q])
    # La vora de baix, una mica més fosca: és on la tela es toca i s'embruta.
    for (ax, az), (bx, bz) in zip(punts, punts[1:]):
        q = [(ax, y0, az), (bx, y0, bz), (bx, y0 + 0.06, bz), (ax, y0 + 0.06, az)]
        T.cara("cortina.vora", [(p[0] + nx * 0.004, p[1], p[2] + nz * 0.004) for p in q], [uv_metre(*p) for p in q])


for bx in (-27.0, -22.5, -18.5):
    for s in (-1, 1):
        x = bx + s * 1.3
        cortina(x, -31.8, x, -30.7)
for bz in (-13.0, -6.0):
    for s in (-1, 1):
        z = bz + s * 1.3
        cortina(-33.8, z, -32.6, z)


# --- plaques de llit -------------------------------------------------------
PLAQUES = []
for (x, z, cara, text) in LLITS_CAPCAL:
    dx, dz = cara
    if dx:
        T.caixa("senyal", x, x + dx * 0.02, 2.30, 2.55, z - 0.35, z + 0.35, uv_metre)
        PLAQUES.append((text, 0.13, x + dx * 0.025, 2.425, z, (dx, 0)))
    else:
        T.caixa("senyal", x - 0.35, x + 0.35, 2.30, 2.55, z, z + dz * 0.02, uv_metre)
        PLAQUES.append((text, 0.13, x, 2.425, z + dz * 0.025, (0, dz)))
    # Monitor de capçalera penjat del braç, sobre el panell.
    if dx:
        T.caixa("fosc", x, x + dx * 0.10, 2.02, 2.24, z + 0.35, z + 0.70, uv_metre)
        T.caixa("pantalla", x + dx * 0.10, x + dx * 0.102, 2.04, 2.22, z + 0.37, z + 0.68, uv_metre)
    else:
        T.caixa("fosc", x + 0.35, x + 0.70, 2.02, 2.24, z, z + dz * 0.10, uv_metre)
        T.caixa("pantalla", x + 0.37, x + 0.68, 2.04, 2.22, z + dz * 0.10, z + dz * 0.102, uv_metre)


# --- rellotges -------------------------------------------------------------
def rellotge(x, y, z, normal):
    nx, nz = normal
    if nx:
        cilindre("blanc", (x, y, z), 0.17, nx * 0.04, eix="x", n=20)
        cilindre("fosc", (x + nx * 0.04, y, z), 0.17, nx * 0.004, eix="x", n=20)
        T.caixa("blanc", x + nx * 0.044, x + nx * 0.046, y - 0.15, y + 0.15, z - 0.15, z + 0.15, uv_metre)
        T.caixa("fosc", x + nx * 0.047, x + nx * 0.049, y - 0.01, y + 0.11, z - 0.008, z + 0.008, uv_metre)
        T.caixa("fosc", x + nx * 0.047, x + nx * 0.049, y - 0.008, y + 0.008, z - 0.008, z + 0.08, uv_metre)
    else:
        cilindre("blanc", (x, y, z), 0.17, nz * 0.04, eix="z", n=20)
        cilindre("fosc", (x, y, z + nz * 0.04), 0.17, nz * 0.004, eix="z", n=20)
        T.caixa("blanc", x - 0.15, x + 0.15, y - 0.15, y + 0.15, z + nz * 0.044, z + nz * 0.046, uv_metre)
        T.caixa("fosc", x - 0.008, x + 0.008, y - 0.01, y + 0.11, z + nz * 0.047, z + nz * 0.049, uv_metre)
        T.caixa("fosc", x - 0.008, x + 0.08, y - 0.008, y + 0.008, z + nz * 0.047, z + nz * 0.049, uv_metre)


for s in SALES_P:
    # A la paret de la primera porta, a l'interior i al costat: és on mira
    # qui entra i on hi ha un rellotge a qualsevol sala d'hospital.
    d = next((d for d in P["portes"] if d["sala"] == s["id"]), None)
    if not d:
        continue
    pa = Paret(s, d["paret"])
    a = (d["x"] if pa.llarg_x else d["z"]) + AMPLE_PORTA / 2 + 1.1
    if a > pa.a1 - 0.5:
        a = (d["x"] if pa.llarg_x else d["z"]) - AMPLE_PORTA / 2 - 1.1
    x, z = pa.w(a, 0.0)
    rellotge(x, 2.55, z, pa.normal())


# --- rètols penjats dels passadissos ---------------------------------------
# Als tres encreuaments, a cada banda del passadís principal: on vas si
# tombes cap a cada costat. És la senyalització d'un hospital de debò, i és
# la que es llegeix de lluny mentre camines.
PENJATS = []

ROTULS_ENCREUAMENT = {
    -18.0: ("UCI · URGÈNCIES", "QUIRÒFAN · MAGATZEM"),
    0.0: ("URGÈNCIES · COORDINACIÓ", "MAGATZEM · INFERMERIA"),
    18.0: ("COORDINACIÓ", "INFERMERIA"),
}


def penjat(cx, cz, llarg_x, linies, cares=(1, -1), ample=2.6):
    """Un rètol penjat del sostre, de doble cara."""
    y0, y1 = 2.62, 3.02
    g = 0.04
    if llarg_x:
        T.caixa("senyal", cx - ample / 2, cx + ample / 2, y0, y1, cz - g / 2, cz + g / 2, uv_metre)
        for s in (-1, 1):
            T.caixa("inox", cx + s * ample * 0.4 - 0.01, cx + s * ample * 0.4 + 0.01, y1, ALCADA, cz - 0.01, cz + 0.01, uv_metre)
    else:
        T.caixa("senyal", cx - g / 2, cx + g / 2, y0, y1, cz - ample / 2, cz + ample / 2, uv_metre)
        for s in (-1, 1):
            T.caixa("inox", cx - 0.01, cx + 0.01, y1, ALCADA, cz + s * ample * 0.4 - 0.01, cz + s * ample * 0.4 + 0.01, uv_metre)
    for cara in cares:
        for (text, desp, fletxa) in linies:
            PENJATS.append(dict(text=text, cx=cx, cz=cz, llarg_x=llarg_x, cara=cara, desp=desp,
                                y=(y0 + y1) / 2, fletxa=fletxa, g=g, ample=ample))


for zc, (oest, est) in ROTULS_ENCREUAMENT.items():
    # Al passadís principal, a 3,5 m de l'encreuament pel sud: es llegeix
    # quan hi arribes caminant cap al nord (que és d'on ve tothom: l'entrada).
    zp = zc + MIG + 3.5
    penjat(0.0, zp, True, [(oest, -0.62, -1), (est, 0.62, +1)], cares=(1,), ample=3.2)
    # I des del nord, per qui torna cap a l'entrada.
    zn = zc - MIG - 3.5
    if zn > -31:
        penjat(0.0, zn, True, [(oest, -0.62, -1), (est, 0.62, +1)], cares=(-1,), ample=3.2)
penjat(0.0, 18.0 + MIG + 9.0, True, [("ENTRADA · SORTIDA", 0.0, 0)], cares=(-1,), ample=2.6)


def fletxa(c, dreta, amunt, normal, sentit, mida=0.11):
    """Una fletxa plana, de cara i del revés (no se sap de quin costat es mira)."""
    def pt(u, v):
        return tuple(c[k] + dreta[k] * u * sentit + amunt[k] * v + normal[k] * 0.004 for k in range(3))
    cap = [pt(mida, 0), pt(0.0, mida * 0.75), pt(0.0, -mida * 0.75)]
    cua = [pt(0.0, mida * 0.25), pt(-mida, mida * 0.25), pt(-mida, -mida * 0.25), pt(0.0, -mida * 0.25)]
    for poli in (cap, cua):
        for ordre in (poli, poli[::-1]):
            T.cara("retol", ordre, [uv_zero(*q) for q in ordre])



# Les fletxes es fan ara, que encara som al Taller (les lletres, més avall).
for pj in PENJATS:
    if not pj["fletxa"]:
        continue
    normal = (0, pj["cara"]) if pj["llarg_x"] else (pj["cara"], 0)
    dreta = (normal[1], 0.0, -normal[0])
    off = pj["g"] / 2 + 0.003
    u = pj["fletxa"] * (pj["ample"] / 2 - 0.2)
    c = (pj["cx"] + normal[0] * off + dreta[0] * u, pj["y"], pj["cz"] + normal[1] * off + dreta[2] * u)
    fletxa(c, dreta, (0, 1, 0), (normal[0], 0, normal[1]), pj["fletxa"])

# --- sortides d'emergència -------------------------------------------------
SORTIDES = []
for h in HORITZONTALS:
    zc = (h["z"][0] + h["z"][1]) / 2
    for s in (-1, 1):
        x = s * (34 - GRUIX / 2)
        T.caixa("sortida", x - s * 0.06, x, 2.72, 3.0, zc - 0.42, zc + 0.42, uv_metre)
        SORTIDES.append((x - s * 0.062, 2.86, zc, (-s, 0)))
# I a l'entrada, sobre les portes de fora.
for xx in (-10.0, 10.0):
    z = 34 - GRUIX / 2
    T.caixa("sortida", xx - 0.42, xx + 0.42, 2.72, 3.0, z - 0.06, z, uv_metre)
    SORTIDES.append((xx, 2.86, z - 0.062, (0, -1)))
print("  %d rètols penjats · %d sortides" % (len(PENJATS) // 1, len(SORTIDES)))


# ===========================================================================
#  CONSTRUCCIÓ DE LES MALLES
# ===========================================================================
#
# Es buida l'escena de fàbrica i es fa UN objecte per material. Les malles
# es construeixen des de llistes de vèrtexs i cares, no amb operadors: amb
# desenes de milers de cares, `bpy.ops` tarda minuts i això tarda segons.

print("· malles")
bpy.ops.wm.read_factory_settings(use_empty=True)

# Colors base. No són el color definitiu que es veurà —el posa la textura del
# joc— però sí el que rebota a la llum cuita: un passadís amb les parets
# fosques i un amb les parets clares no tenen la mateixa llum indirecta.
ALBEDO = 0.52

COLORS = {
    "sostre": (0.72, 0.76, 0.78),
    "socol": (0.17, 0.20, 0.20),
    "cornisa": (0.70, 0.74, 0.75),
    "carcassa": (0.62, 0.68, 0.70),
    "reixeta": (0.35, 0.39, 0.40),
    "inox": (0.66, 0.70, 0.71),
    "marc": (0.70, 0.74, 0.75),
    "panell": (0.52, 0.57, 0.58),
    "extintor": (0.46, 0.10, 0.11),
    "llum.freda": (0.86, 0.92, 0.96),
    "llum": (1.0, 1.0, 1.0),
    # El mobiliari (secció 8).
    "laminat": (0.84, 0.86, 0.85), "fusta": (0.66, 0.50, 0.35), "taulell": (0.52, 0.56, 0.57),
    "blau": (0.16, 0.34, 0.52), "caixa": (0.60, 0.47, 0.32), "blanc": (0.90, 0.91, 0.90),
    "suro": (0.62, 0.45, 0.28), "paper": (0.92, 0.91, 0.86), "groc": (0.95, 0.83, 0.35),
    "pissarra": (0.93, 0.94, 0.94), "tinta": (0.10, 0.18, 0.40), "tinta.vermella": (0.70, 0.12, 0.12),
    "vidre": (0.30, 0.38, 0.42), "vermell": (0.62, 0.08, 0.08), "plastic": (0.76, 0.79, 0.80),
    "verd": (0.20, 0.50, 0.30), "test": (0.22, 0.24, 0.25), "fulla": (0.16, 0.36, 0.18),
    "fosc": (0.06, 0.07, 0.08), "senyal": (0.07, 0.20, 0.40), "cortina": (0.50, 0.68, 0.66),
    "cortina.vora": (0.36, 0.50, 0.49),
    "pantalla": (0.25, 0.70, 0.75), "pantalla.vending": (1.0, 0.92, 0.80), "sortida": (0.10, 0.85, 0.40),
}
# Els que fan llum de debò durant la cocció, i quanta.
EMISSIUS = {"pantalla": 3.0, "pantalla.vending": 5.0, "sortida": 6.0, "llum.freda": 5.0}
for z in P["zones"]:
    c = z["terra"] if z.get("terra") else 0xb6c1c5
    COLORS["terra.%s" % z["id"]] = ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)
for s in set((p["sala"] or "mur") for p in P["parets"]):
    COLORS.setdefault("paret.%s" % s, (0.66, 0.70, 0.70))
for z in P["zones"]:
    COLORS["paret.%s" % z["id"]] = (0.66, 0.70, 0.70)
for p in P["parets"]:
    sala = p["sala"] or "mur"
    c = p["color"]
    COLORS["passama.%s" % sala] = ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)

# Els materials de l'orientació. Les balises i les línies porten el color de
# la seva sala; el rètol és blanc d'hospital.
COLORS["retol"] = (0.93, 0.97, 1.0)
for z in SALES_P:
    c = z["color"]
    cru = ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)
    # La línia de terra va a tot color: és el que l'ha de fer visible sobre
    # un vinil gris. La balisa va amb el mateix tint rentat cap al blanc que
    # fa servir `tint_de()`, perquè emet i el to pur cremaria de color el
    # tros de passadís de davant de la porta.
    COLORS["guia.%s" % z["id"]] = cru
    COLORS["balisa.%s" % z["id"]] = tuple(v + (1.0 - v) * 0.45 for v in cru)


def fes_material(nom):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    col = COLORS.get(nom, (0.6, 0.63, 0.64))
    if nom.startswith("balisa."):
        # Els muntants de color dels brancals. Emeten poc —no han
        # d'il·luminar el passadís, només han de veure's i deixar una
        # llepada del seu color al terra de davant de la porta.
        nodes.remove(bsdf)
        em = nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = (col[0], col[1], col[2], 1.0)
        em.inputs[1].default_value = 2.5
        m.node_tree.links.new(em.outputs[0], nodes.get("Material Output").inputs[0])
        return m
    if nom in EMISSIUS:
        nodes.remove(bsdf)
        em = nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = (col[0], col[1], col[2], 1.0)
        em.inputs[1].default_value = EMISSIUS[nom]
        m.node_tree.links.new(em.outputs[0], nodes.get("Material Output").inputs[0])
        return m
    if nom == "llum":
        # L'única peça que emet: és el difusor de les lluminàries, i és qui
        # il·lumina tot l'hospital durant la cocció.
        # Emet poc a posta: qui il·lumina de debò són les llums d'àrea de més
        # avall, que porten el color de cada sala. Aquest material només ha
        # de ser el vidre blanc que es veu des de sota (al joc se li posa l'1
        # a pèl, vegeu la normalització).
        nodes.remove(bsdf)
        em = nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = (0.92, 0.96, 1.0, 1.0)
        em.inputs[1].default_value = 1.0
        sortida = nodes.get("Material Output")
        m.node_tree.links.new(em.outputs[0], sortida.inputs[0])
    else:
        # L'albedo es rebaixa NOMÉS per coure. Aquests colors no es veuen mai
        # al joc —el color final el posen les textures de `textures.js`—;
        # aquí només serveixen per saber quanta llum rebota i de quin color.
        # Una paret d'hospital real reflecteix menys del que sembla, i amb
        # l'albedo alt el tint de cada sala es perdia en el rebot blanc.
        bsdf.inputs["Base Color"].default_value = (
            col[0] * ALBEDO, col[1] * ALBEDO, col[2] * ALBEDO, 1.0)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.82
        # Metalls amb una mica de brillantor; la resta, mats.
        if nom in ("inox", "marc", "carcassa"):
            if "Metallic" in bsdf.inputs:
                bsdf.inputs["Metallic"].default_value = 0.4
            if "Roughness" in bsdf.inputs:
                bsdf.inputs["Roughness"].default_value = 0.45
    return m


objectes = []
total_cares = 0
for nom, b in sorted(T.buf.items()):
    malla = bpy.data.meshes.new(nom)
    malla.from_pydata(b["v"], [], b["f"])
    malla.update()
    capa = malla.uv_layers.new(name="UVMap")
    # Les UV van per CANTONADA de cara. Com que cap cara no comparteix
    # vèrtexs amb cap altra (cada quad porta els seus), l'ordre de les
    # cantonades és el mateix que l'ordre en què s'han posat.
    for i, dada in enumerate(capa.data):
        dada.uv = b["uv"][i]
    obj = bpy.data.objects.new(nom, malla)
    obj.data.materials.append(fes_material(nom))
    bpy.context.collection.objects.link(obj)
    objectes.append(obj)
    total_cares += len(b["f"])

# --------------------------------------------------------------- les lletres
#
# Un text de Blender és un objecte amb una corba a dins, no un grapat de
# cares: no es pot acumular al Taller i s'ha de fer aquí, amb escena.
#
# La font és la que Blender duu a dins (no cal cap fitxer, i els accents de
# «URGÈNCIES» i «QUIRÒFAN» surten bé). Amb `resolution_u = 2` una paraula de
# nou lletres són unes 130 cares: es poden posar els disset rètols sense que
# es noti enlloc.

mat_retol = fes_material("retol")


def crea_retol(text, alt_lletra):
    """
    La malla d'una paraula, centrada a l'origen i de l'alçada demanada, al
    pla local XY (+X cap a la dreta de qui llegeix, +Y amunt).

    L'escala surt de MESURAR la malla convertida i no de la mida de la font:
    la mida d'una font no és l'alçada de les seves majúscules, i amb rètols
    posats a dit entre una finestra (que acaba a 2,75 m) i una cornisa (que
    comença a 3,42) no hi ha marge per endevinar.
    """
    corba = bpy.data.curves.new(type="FONT", name="r-%s" % text)
    corba.body = text
    corba.resolution_u = 2
    corba.align_x = "CENTER"
    corba.align_y = "CENTER"
    o = bpy.data.objects.new("retol", corba)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    malla = o.data
    if not len(malla.vertices):
        bpy.data.objects.remove(o, do_unlink=True)
        return None, 0.0
    xs = [v.co.x for v in malla.vertices]
    ys = [v.co.y for v in malla.vertices]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    k = alt_lletra / max(1e-6, max(ys) - min(ys))
    for v in malla.vertices:
        v.co = ((v.co.x - cx) * k, (v.co.y - cy) * k, 0.0)
    malla.uv_layers.new(name="UVMap")
    malla.materials.append(mat_retol)
    return o, (max(xs) - min(xs)) * k


def planta_retol(o, gx, alt, gz, normal):
    """
    Posa una malla plana damunt d'una paret, mirant cap on diu `normal`
    (en coordenades de JOC: (dx, dz)).

    La base es construeix a mà i no amb girs encadenats: amb quatre
    orientacions de paret, un gir equivocat deixa una paraula escrita del
    revés o mirant cap a dins de la paret, i no es veu fins a la captura.
    Les columnes de la matriu són, per ordre, la dreta de qui llegeix,
    l'amunt i la normal.
    """
    import mathutils
    n = mathutils.Vector((normal[0], -normal[1], 0.0)).normalized()
    amunt = mathutils.Vector((0.0, 0.0, 1.0))
    dreta = amunt.cross(n)
    M = mathutils.Matrix((
        (dreta.x, amunt.x, n.x, 0.0),
        (dreta.y, amunt.y, n.y, 0.0),
        (dreta.z, amunt.z, n.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    M.translation = mathutils.Vector(vb(gx, alt, gz))
    o.matrix_world = M


fets = 0
lletres = []
for r in RETOLS:
    o, ample = crea_retol(r["text"], r["alt_lletra"])
    if o is None:
        print("  ATENCIÓ: la font no ha sabut escriure «%s»" % r["text"])
        continue
    # On va, al llarg de la paret: apartat de la porta el que calgui perquè
    # el brancal no en tapi la primera lletra, i sense sortir del tram.
    al_llarg = r["ancora"] + r["cap"] * (r["lliure"] + ample / 2)
    lo, hi = r["marges"]
    al_llarg = min(max(al_llarg, lo + ample / 2), hi - ample / 2)
    if r["eix"] == "z":
        planta_retol(o, r["fix"], r["y"], al_llarg, r["normal"])
    else:
        planta_retol(o, al_llarg, r["y"], r["fix"], r["normal"])
    lletres.append(o)
    fets += 1

def text_a(text, alt, gx, gy, gz, normal):
    o, ample = crea_retol(text, alt)
    if o is None:
        print("  ATENCIÓ: la font no ha sabut escriure «%s»" % text)
        return 0.0
    planta_retol(o, gx, gy, gz, normal)
    lletres.append(o)
    fets_extra[0] += 1
    return ample


fets_extra = [0]
for (text, alt, x, y, z, n) in PLAQUES:
    text_a(text, alt, x, y, z, n)
for (x, y, z, n) in SORTIDES:
    text_a("SORTIDA", 0.15, x, y, z, n)


for pj in PENJATS:
    normal = (0, pj["cara"]) if pj["llarg_x"] else (pj["cara"], 0)
    # La dreta de qui llegeix, igual que la calcula `planta_retol()`.
    dreta = (normal[1], 0.0, -normal[0])
    off = pj["g"] / 2 + 0.003
    cx = pj["cx"] + normal[0] * off
    cz = pj["cz"] + normal[1] * off
    mig = pj["ample"] / 2
    centre = (cx + dreta[0] * pj["desp"] * mig, pj["y"], cz + dreta[2] * pj["desp"] * mig)
    text_a(pj["text"], 0.12, centre[0], centre[1], centre[2], normal)
print("  %d textos de plaques, penjats i sortides" % fets_extra[0])

# Tots els rètols en UN sol objecte. Cada malla és una crida de dibuix i el
# coll d'ampolla del servidor són les crides, no els triangles: disset
# objectes de text serien disset crides per unes dues mil cares en total.
if lletres:
    bpy.ops.object.select_all(action="DESELECT")
    for o in lletres:
        o.select_set(True)
    bpy.context.view_layer.objects.active = lletres[0]
    if len(lletres) > 1:
        bpy.ops.object.join()
    junt = bpy.context.view_layer.objects.active
    junt.name = "retol"
    junt.data.name = "retol"
    objectes.append(junt)
    total_cares += len(junt.data.polygons)
print("  %d rètols escrits, en %d objecte" % (fets, 1 if lletres else 0))

verts = sum(len(o.data.vertices) for o in objectes)
print("  %d objectes · %d cares · %d vèrtexs" % (len(objectes), total_cares, verts))

# Les lluminàries, ara com a llums de Blender. Una per cada difusor, just a
# dins del seu buit i mirant avall (una llum d'àrea de Blender apunta cap al
# seu −Z, i aquí −Z és avall). No s'exporten: del `.glb` només en surt la
# llum que han deixat cuita al mapa de llum.
POTENCIA = 150.0   # watts per lluminària encesa del tot
for (gx, gz, tint, ll, am, encesa) in LLUMS:
    dada = bpy.data.lights.new(name="fluor", type="AREA")
    dada.shape = "RECTANGLE"
    dada.size = ll
    dada.size_y = am
    dada.energy = POTENCIA * encesa
    dada.color = tint
    ob = bpy.data.objects.new("fluor", dada)
    ob.location = vb(gx, ALCADA + 0.04, gz)
    bpy.context.collection.objects.link(ob)
print("  %d lluminàries per a la cocció" % len(LLUMS))

# Normals planes: l'estil del joc és de cares netes, i suavitzar-les faria
# que les cantonades de les parets es fonguessin.
for o in objectes:
    for poli in o.data.polygons:
        poli.use_smooth = False

# ===========================================================================
#  EL MAPA DE LLUM
# ===========================================================================
#
# ABANS la llum es coïa als VÈRTEXS: no costava ni un byte de textura, però
# una ombra només podia ser tan fina com la malla, i la malla era de metre i
# mig. Per això l'hospital es veia «de llum plana»: no hi havia ni el bassal
# de llum sota cada fluorescent ni la fosca de sota un armari.
#
# ARA es cou a una IMATGE, un atles de 4096 × 4096 que cobreix tota la
# planta a uns 3 cm per píxel: les ombres de contacte, els bassals de llum i
# la llum que rebota d'una paret de color hi caben sencers. Tot el que no fa
# llum es fon en UN sol objecte per desplegar-lo junt (un sol atles), i les
# peces que fan llum (difusors, balises, pantalles, lletres) van a part:
# al joc no el fan servir.
#
# El joc el llegeix com a `lightMap` de cada material (vegeu
# `public/hospital3d.js`). Per arribar-hi dins del `.glb` sense inventar res
# fora de l'estàndard, va connectat a l'EMISSIÓ dels materials amb la segona
# capa d'UV: és l'únic lloc del glTF on una textura pot fer servir
# `TEXCOORD_1`. El joc l'agafa d'allà i la fa servir com a llum, no com a
# emissió.

FONT_LLUM = {"llum", "llum.nit", "retol"} | set(EMISSIUS)


def fa_llum(nom):
    return nom in FONT_LLUM or nom.startswith("balisa.")


def ajunta(obs, nom):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = nom
    o.data.name = nom
    return o


cuits = [o for o in objectes if not fa_llum(o.name)]
emissors = [o for o in objectes if fa_llum(o.name)]
print("· es fon la planta: %d peces a coure, %d que fan llum" % (len(cuits), len(emissors)))
planta = ajunta(cuits, "hospital")
llums_ob = ajunta(emissors, "emissors") if emissors else None

# Les cares del Taller no comparteixen vèrtexs: cosides, les parets i els
# terres es despleguen en illes grans i el mapa de llum no fa costures a
# cada metre i mig.
bm = bmesh.new()
bm.from_mesh(planta.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
bm.to_mesh(planta.data)
bm.free()

# Només dues capes d'UV: la de les textures del joc i la del mapa de llum.
# En fondre peces, Blender n'hi pot haver afegit alguna de buida.
for uv in list(planta.data.uv_layers):
    if uv.name != "UVMap":
        planta.data.uv_layers.remove(uv)
capa = planta.data.uv_layers.new(name="llum")
bpy.ops.object.select_all(action="DESELECT")
planta.select_set(True)
bpy.context.view_layer.objects.active = planta
planta.data.uv_layers.active = capa
t0 = time.time()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=MARGE_UV, area_weight=0.0,
                         correct_aspect=True, scale_to_bounds=False)
# LA RESOLUCIÓ ES REPARTEIX ON ES MIRA. Desplegat tal qual, cada metre
# quadrat val el mateix, i les mil capses del mobiliari (cada una amb sis
# illes i el seu marge) es menjaven mig atles. Abans d'empaquetar, les
# illes del mobiliari s'encongeixen i les del sostre una mica: el terra i
# les parets, que és el que es veu de prop, es queden la resolució.
bpy.ops.object.mode_set(mode="OBJECT")
bm = bmesh.new()
bm.from_mesh(planta.data)
uvl = bm.loops.layers.uv["llum"]
ARQUITECTURA = ("terra.", "paret.", "passama.", "socol", "cornisa", "guia.")
escala_mat = []
for mt in planta.data.materials:
    n = mt.name if mt else ""
    escala_mat.append(1.0 if n.startswith(ARQUITECTURA) else 0.6 if n == "sostre" else 0.32)
# Les illes: cares unides per una aresta amb la mateixa UV a banda i banda.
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
    # Les dues cares recorren l'aresta en sentit contrari.
    if (la[uvl].uv - lb.link_loop_next[uvl].uv).length < 1e-6 and \
            (la.link_loop_next[uvl].uv - lb[uvl].uv).length < 1e-6:
        pare[arrel(f1.index)] = arrel(f2.index)
illes = {}
for f in bm.faces:
    illes.setdefault(arrel(f.index), []).append(f)
for cares in illes.values():
    k = escala_mat[cares[0].material_index] if cares[0].material_index < len(escala_mat) else 1.0
    if k == 1.0:
        continue
    us = [l[uvl].uv.x for f in cares for l in f.loops]
    vs = [l[uvl].uv.y for f in cares for l in f.loops]
    cu, cv = (min(us) + max(us)) / 2, (min(vs) + max(vs)) / 2
    for f in cares:
        for l in f.loops:
            l[uvl].uv.x = cu + (l[uvl].uv.x - cu) * k
            l[uvl].uv.y = cv + (l[uvl].uv.y - cv) * k
print("  %d illes de mapa de llum" % len(illes))
bm.to_mesh(planta.data)
bm.free()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
try:
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, margin=MARGE_UV)
except TypeError:
    bpy.ops.uv.pack_islands(rotate=True, margin=MARGE_UV)
bpy.ops.object.mode_set(mode="OBJECT")
planta.data.uv_layers.active = planta.data.uv_layers["UVMap"]
print("  desplegat en %.0f s · %d cares" % (time.time() - t0, len(planta.data.polygons)))

if not SENSE_LLUM:
    print("· cocció del mapa de llum (Cycles, %d mostres, %d px)" % (MOSTRES, MIDA_MAPA))
    t0 = time.time()
    esc = bpy.context.scene
    esc.render.engine = "CYCLES"
    esc.cycles.samples = MOSTRES
    esc.cycles.max_bounces = 4
    esc.cycles.diffuse_bounces = 3
    esc.cycles.glossy_bounces = 1
    esc.cycles.use_denoising = False
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for mena in ("OPTIX", "CUDA"):
            prefs.compute_device_type = mena
            prefs.get_devices()
            dispositius = [d for d in prefs.devices if d.type == mena]
            if dispositius:
                for d in prefs.devices:
                    d.use = (d.type == mena)
                esc.cycles.device = "GPU"
                print("  gràfica: %s (%s)" % (dispositius[0].name, mena))
                break
    except Exception as e:  # noqa: BLE001
        print("  sense gràfica, va per CPU:", e)

    # Un cel de nit molt fluix: no ha d'il·luminar res, només evitar que el
    # que no veu cap fluorescent quedi negre del tot.
    mon = bpy.data.worlds.new("nit")
    esc.world = mon
    mon.use_nodes = True
    fons = mon.node_tree.nodes["Background"]
    fons.inputs[0].default_value = (0.05, 0.08, 0.12, 1.0)
    fons.inputs[1].default_value = 0.05

    cru = bpy.data.images.new("llum-cru", MIDA_MAPA, MIDA_MAPA, alpha=True, float_buffer=True)
    cru.generated_color = (0, 0, 0, 0)
    for mt in planta.data.materials:
        nd = mt.node_tree.nodes.new("ShaderNodeTexImage")
        nd.image = cru
        nd.name = "cocció"
        mt.node_tree.nodes.active = nd

    esc.render.bake.use_pass_direct = True
    esc.render.bake.use_pass_indirect = True
    esc.render.bake.use_pass_color = False   # irradiància pura, sense color
    esc.render.bake.target = "IMAGE_TEXTURES"
    esc.render.bake.margin = 8
    esc.render.bake.use_clear = True
    bpy.ops.object.select_all(action="DESELECT")
    planta.select_set(True)
    bpy.context.view_layer.objects.active = planta
    bpy.ops.object.bake(type="DIFFUSE", uv_layer="llum", margin=8, use_clear=True)
    print("  cuit en %.0f s" % (time.time() - t0))

    import numpy as np
    px = np.empty(MIDA_MAPA * MIDA_MAPA * 4, dtype=np.float32)
    cru.pixels.foreach_get(px)
    px = px.reshape(MIDA_MAPA, MIDA_MAPA, 4)
    tocat = px[..., 3] > 0.5
    rgb = px[..., :3].copy()

    # ------------------------------------------------------------ el soroll
    # Cycles deixa gra. Es filtra amb el denoiser de Blender (OIDN) si es
    # pot, i si no, amb un desenfocament ponderat que no surt de les illes.
    def desenfoca(img, pes, r=2):
        acc = np.zeros_like(img)
        wacc = np.zeros(pes.shape, dtype=np.float32)
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                w = math.exp(-(dx * dx + dy * dy) / (2.0 * (r * 0.6) ** 2))
                sh = np.roll(np.roll(img * pes[..., None], dy, 0), dx, 1)
                sp = np.roll(np.roll(pes, dy, 0), dx, 1)
                acc += sh * w
                wacc += sp * w
        out = acc / np.maximum(wacc, 1e-6)[..., None]
        return np.where(pes[..., None] > 0, out, img)

    netejat = False
    try:
        esc.use_nodes = True
        arbre = esc.node_tree
        for n in list(arbre.nodes):
            arbre.nodes.remove(n)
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
        planta.hide_render = True
        if llums_ob:
            llums_ob.hide_render = True
        t1 = time.time()
        bpy.ops.render.render()
        vis = bpy.data.images["Viewer Node"]
        if tuple(vis.size) == (MIDA_MAPA, MIDA_MAPA):
            dn = np.empty(MIDA_MAPA * MIDA_MAPA * 4, dtype=np.float32)
            vis.pixels.foreach_get(dn)
            dn = dn.reshape(MIDA_MAPA, MIDA_MAPA, 4)[..., :3]
            if np.isfinite(dn).all() and dn[tocat].mean() > 0:
                rgb = np.where(tocat[..., None], dn, rgb)
                netejat = True
                print("  soroll tret amb OIDN en %.0f s" % (time.time() - t1))
        planta.hide_render = False
        if llums_ob:
            llums_ob.hide_render = False
    except Exception as e:  # noqa: BLE001
        print("  sense denoiser (%s)" % e)
    if not netejat:
        rgb = desenfoca(rgb, tocat.astype(np.float32), 2)
        print("  soroll tret amb el desenfocament")

    # ------------------------------------------------------- l'exposició
    # La irradiància de Cycles va de 0,001 en un racó a 3 sota un tub. El
    # joc la multiplica per la textura de cada superfície, de manera que
    # s'ha de portar a una escala on «ben il·luminat» valgui 1: es divideix
    # pel percentil alt (no pel màxim, que és sempre un píxel a tocar d'un
    # tub) i es guarda amb marge (`MARGE_LLUM`) perquè els bassals de llum
    # puguin passar d'1. Un terra mínim evita el negre absolut, que en un
    # hospital de nit ha de ser fosc però mai un forat.
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    norm = max(1e-6, float(np.quantile(lum[tocat], PERCENTIL)))
    lin = rgb / norm
    lin = MINIM + (1.0 - MINIM) * lin
    enc = np.clip(lin / MARGE_LLUM, 0.0, 1.0) ** (1.0 / 2.2)
    print("  percentil %.2f: %.4f · marge ×%.1f · mínim %.2f" % (PERCENTIL, norm, MARGE_LLUM, MINIM))

    # S'omple el que no és de cap illa amb el veí més proper (dues passades
    # de dilatació): el JPEG barreja blocs de 8×8 i, si al costat d'una illa
    # hi ha negre, la vora de l'illa s'enfosqueix.
    mascara = tocat.copy()
    for _ in range(6):
        for (dy, dx) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            vei = np.roll(np.roll(mascara, dy, 0), dx, 1)
            col = np.roll(np.roll(enc, dy, 0), dx, 1)
            nou = vei & ~mascara
            enc[nou] = col[nou]
            mascara |= nou

    final = bpy.data.images.new("hospital-llum", MIDA_MAPA, MIDA_MAPA, alpha=False)
    out = np.ones((MIDA_MAPA, MIDA_MAPA, 4), dtype=np.float32)
    out[..., :3] = enc
    final.pixels.foreach_set(out.ravel())
    ruta_mapa = os.path.join(os.path.dirname(os.path.abspath(RUTA_SURT)), "hospital-llum.jpg")
    final.filepath_raw = ruta_mapa
    final.file_format = "JPEG"
    esc.render.image_settings.quality = 90
    final.save()
    mapa = bpy.data.images.load(ruta_mapa)
    print("  mapa de llum: %s (%.1f MB)" % (ruta_mapa, os.path.getsize(ruta_mapa) / 1048576))

    # El mapa, connectat a l'emissió per la segona capa d'UV (vegeu dalt).
    for mt in planta.data.materials:
        nodes = mt.node_tree.nodes
        for n in [n for n in nodes if n.name == "cocció"]:
            nodes.remove(n)
        bsdf = nodes.get("Principled BSDF")
        if not bsdf:
            continue
        uvn = nodes.new("ShaderNodeUVMap")
        uvn.uv_map = "llum"
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = mapa
        mt.node_tree.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
        mt.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0

# ===========================================================================
#  EXPORTACIÓ
# ===========================================================================

print("· exportació")
# Les capses de col·lisió del mobiliari, com a dada de l'escena: el
# `GLTFLoader` les deixa a `gltf.scene.userData.cossos`.
bpy.context.scene["cossos"] = json.dumps(COSSOS)
print("  %d mobles amb col·lisió" % len(COSSOS))
opcions = {
    "filepath": os.path.abspath(RUTA_SURT),
    "export_format": "GLB",
    "use_selection": False,
    "export_apply": True,
    "export_yup": True,
    # Ara SÍ que calen: el joc dibuixa l'arquitectura amb un material que
    # reflecteix (el vinil del terra, l'inox), i el reflex mira la normal.
    "export_normals": True,
    "export_texcoords": True,
    "export_materials": "EXPORT",
    "export_image_format": "AUTO",
    "export_cameras": False,
    "export_lights": False,
    "export_animations": False,
    "export_skins": False,
    "export_morph": False,
    "export_extras": True,
    "export_vertex_color": "NONE",
    "export_all_vertex_colors": False,
    "export_attributes": False,
    "export_draco_mesh_compression_enable": DRACO,
}
conegudes = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
opcions = {k: v for k, v in opcions.items() if k in conegudes}
bpy.ops.export_scene.gltf(**opcions)

mida = os.path.getsize(os.path.abspath(RUTA_SURT))
print("FET: %s · %.2f MB · %d cares (cuites) · %d materials"
      % (RUTA_SURT, mida / 1048576, len(planta.data.polygons), len(planta.data.materials)))
