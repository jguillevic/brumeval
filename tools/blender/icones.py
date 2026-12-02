"""Icônes d'objets du sac rendues dans Blender, assemblées en un seul atlas WebP pour le jeu.

Usage :  ~/blender-venv/bin/python tools/blender/icones.py [id ...] [--rapide] [--atlas-seul]

- sans id : tous les objets de OBJETS ; --rapide : peu d'échantillons (essai) ; --atlas-seul : ne rend rien,
  ré-assemble seulement l'atlas et la planche contact à partir des rendus déjà faits.
- Rendus maîtres (un PNG par objet, taille finale) : tools/blender/icones/<id>.png (gardés dans le dépôt : un lot
  suivant ne re-rend que ses propres objets, l'atlas est reconstruit avec tous).
- Atlas : client/assets/icones/objets.webp + objets.json {"taille": [W, H], "cadres": {id: [x, y, w, h]}}.
- Planche contact : tools/blender/icones/planche.png (fond de case du sac, taille réelle ×1 et ×2).

Base de scène commune (à réutiliser pour les lots suivants) :
- l'objet est modelé debout, centré sur l'origine, face vers -Y (Blender), en unités libres ;
- la caméra orthographique le regarde de face, un peu de trois-quarts (azimut, élévation par objet), et se cadre
  d'elle-même au plus serré ; l'image est ensuite logée sans déformation dans le gabarit de l'objet
  (shared/inventaire.js, GABARITS : w × h cases, PX pixels par case), fond transparent, sans ombre portée (le CSS du
  sac ajoute déjà une ombre sous l'icône) ;
- lumière dans l'esprit de iso_common : la « lune pâle » vient du haut-gauche de l'image, ambiance bleu-gris faible,
  plus un contre-jour froid (détache la silhouette du cuir sombre du sac) et un soupçon de chaleur à droite ;
- matériaux procéduraux (maisons_lib._NT) : fer terne, bois patiné, cuir, verre épais, cire, bronze vert-de-grisé.
"""
import json
import math
import os
import random
import sys

import bpy  # noqa: I001 (bpy avant bmesh)
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import iso_common as ic  # noqa: E402
from maisons_lib import _NT  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(HERE, 'icones')
OUT = os.path.join(ROOT, 'client', 'assets', 'icones')
PX = 64          # pixels par case dans l'atlas : ≈ 2× la case du sac (≈ 32 px CSS), pour les écrans haute densité
MARGE = 0.06     # marge autour de l'objet, en fraction du petit côté du gabarit
SUR = 3          # sur-échantillonnage du rendu avant réduction
SAMPLES = 96


def gabarits():
    """Gabarits w × h lus dans shared/inventaire.js (une seule source de vérité)."""
    import re
    src = open(os.path.join(ROOT, 'shared', 'inventaire.js'), encoding='utf8').read()
    return {m[1]: (int(m[2]), int(m[3])) for m in re.finditer(r'^\s*(\w+): \{ w: (\d+), h: (\d+)', src, re.M)}


# ------------------------------------------------------------------ géométrie

def mesh(name, bm, mats, smooth=True, mods=()):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    for kind, props in mods:
        md = ob.modifiers.new(kind.lower(), kind)
        for k, v in props.items():
            setattr(md, k, v)
    return ob


def loft(name, rings, mat, cap=True, smooth=True, mods=()):
    """Tube passant par des anneaux de points 3D (même nombre de points par anneau) ; bouts fermés par un éventail."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if cap:
        for r, flip in ((vs[0], True), (vs[-1], False)):
            c = bm.verts.new(sum((v.co for v in r), Vector()) / n)
            for i in range(n):
                f = (r[i], r[(i + 1) % n], c)
                bm.faces.new(f[::-1] if flip else f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh(name, bm, [mat], smooth, mods)


def ring(c, rx, ry, n=16, rot=0.0, ax=Vector((1, 0, 0)), ay=Vector((0, 1, 0))):
    """Anneau elliptique de centre c dans le plan (ax, ay)."""
    return [c + ax * (rx * math.cos(2 * math.pi * i / n + rot)) + ay * (ry * math.sin(2 * math.pi * i / n + rot)) for i in range(n)]


def cyl(name, z0, z1, r0, mat, r1=None, n=24, x=0.0, y=0.0, smooth=True, bevel=0.0):
    r1 = r0 if r1 is None else r1
    mods = (('BEVEL', {'width': bevel, 'segments': 2, 'limit_method': 'ANGLE'}),) if bevel else ()
    ob = loft(name, [ring(Vector((x, y, z0)), r0, r0, n), ring(Vector((x, y, z1)), r1, r1, n)], mat, True, smooth, mods)
    if smooth:  # bords francs aux bouts
        ob.data.polygons.foreach_set('use_smooth', [len(p.vertices) == 4 for p in ob.data.polygons])
    return ob


def torus(name, c, R, r, mat, axis='z', n=32, m=10, arc=2 * math.pi):
    """Tore (ou portion de tore si arc < 2π) autour de l'axe donné."""
    rot = {'z': Matrix.Identity(3), 'x': Matrix.Rotation(math.pi / 2, 3, 'Y'), 'y': Matrix.Rotation(math.pi / 2, 3, 'X')}[axis]
    full = arc >= 2 * math.pi - 1e-6
    k = n if full else n + 1
    rings = []
    for i in range(k):
        a = arc * i / n
        cdir = Vector((math.cos(a), math.sin(a), 0))
        rings.append([c + rot @ (cdir * (R + r * math.cos(2 * math.pi * j / m)) + Vector((0, 0, r * math.sin(2 * math.pi * j / m)))) for j in range(m)])
    if full:
        rings.append(rings[0])
    return loft(name, rings, mat, cap=not full)


# ------------------------------------------------------------------ matériaux

def mat_acier(name='acier', clair=0.5):
    """Fer terne d'une lame : gris froid, piqûres et voile de rouille, reflets doux."""
    t = _NT(name)
    n = t.noise(None, 60.0, 5.0).outputs[0]
    col = t.ramp(n, [(0.25, (0.30 * clair * 2, 0.31 * clair * 2, 0.33 * clair * 2)), (0.75, (0.46 * clair * 2, 0.47 * clair * 2, 0.48 * clair * 2))])
    rouille = t.math('GREATER_THAN', t.noise(None, 11.0, 4.0).outputs[0], 0.66)
    col = t.mix(t.math('MULTIPLY', rouille, 0.55), col, (0.30, 0.15, 0.07))
    t.out(col, t.math('ADD', 0.28, t.math('MULTIPLY', n, 0.25)))
    t.bsdf.inputs['Metallic'].default_value = 0.92
    t.bump(n, 0.08, 0.01)
    return t.m


def mat_fer(name='fer'):
    """Fer forgé noirci (garde, bobèche) : plus sombre et plus mat que la lame."""
    t = _NT(name)
    n = t.noise(None, 30.0, 4.0).outputs[0]
    col = t.ramp(n, [(0.3, (0.13, 0.13, 0.14)), (0.75, (0.26, 0.22, 0.19))])
    t.out(col, 0.55)
    t.bsdf.inputs['Metallic'].default_value = 0.8
    t.bump(n, 0.15, 0.01)
    return t.m


def mat_cuir(name='cuir', base=(0.16, 0.09, 0.05), bandes=40.0):
    """Cuir sombre ; bandes = lanière enroulée le long de Z."""
    t = _NT(name)
    s = t.sep()
    w = t.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Z')
    t.link(t.geo.outputs['Position'], w.inputs['Vector'])
    w.inputs['Scale'].default_value = bandes
    w.inputs['Distortion'].default_value = 0.5
    n = t.noise(None, 50.0, 4.0).outputs[0]
    f = t.math('ADD', t.math('MULTIPLY', w.outputs['Fac'], 0.5), t.math('MULTIPLY', n, 0.5))
    col = t.ramp(f, [(0.2, tuple(c * 0.6 for c in base)), (0.85, tuple(c * 1.5 for c in base))])
    t.bump(w.outputs['Fac'], 0.35, 0.01)
    del s
    return t.out(col, 0.62)


def mat_bois(name='if', base=(0.26, 0.14, 0.07), clair=(0.45, 0.27, 0.13)):
    """Bois patiné : fil le long de la pièce (Z), nœuds et usure."""
    t = _NT(name)
    s = t.sep()
    v = t.comb(t.math('MULTIPLY', s.outputs[0], 14.0), t.math('MULTIPLY', s.outputs[1], 14.0), t.math('MULTIPLY', s.outputs[2], 0.8))
    w = t.n('ShaderNodeTexWave', wave_type='RINGS', rings_direction='Z')
    t.link(v, w.inputs['Vector'])
    w.inputs['Scale'].default_value = 3.0
    w.inputs['Distortion'].default_value = 6.0
    w.inputs['Detail'].default_value = 3.0
    n = t.noise(None, 25.0, 4.0).outputs[0]
    f = t.math('ADD', t.math('MULTIPLY', w.outputs['Fac'], 0.65), t.math('MULTIPLY', n, 0.35))
    col = t.ramp(f, [(0.15, base), (0.85, clair)])
    t.bump(f, 0.2, 0.01)
    return t.out(col, 0.55)


def mat_bronze(name='bronze'):
    """Bronze de cloche : métal brun-or, assombri, avec un peu de vert-de-gris dans les creux."""
    t = _NT(name)
    n = t.noise(None, 35.0, 4.0).outputs[0]
    col = t.ramp(n, [(0.3, (0.42, 0.25, 0.10)), (0.75, (0.66, 0.45, 0.20))])
    vg = t.math('GREATER_THAN', t.noise(None, 14.0, 4.0).outputs[0], 0.62)
    col = t.mix(t.math('MULTIPLY', vg, 0.7), col, (0.20, 0.36, 0.30))
    t.out(col, t.math('ADD', 0.3, t.math('MULTIPLY', vg, 0.5)))
    t.bsdf.inputs['Metallic'].default_value = 0.9
    t.bump(n, 0.12, 0.01)
    return t.m


def mat_vertdegris(name='vert-de-gris'):
    """Face extérieure de la cloche : croûte de vert-de-gris, bronze qui affleure par endroits."""
    t = _NT(name)
    n = t.noise(None, 18.0, 5.0, 0.6).outputs[0]
    fin = t.noise(None, 70.0, 3.0).outputs[0]
    croute = t.ramp(fin, [(0.3, (0.10, 0.20, 0.17)), (0.7, (0.20, 0.34, 0.28))])
    nu = t.math('GREATER_THAN', n, 0.52)
    col = t.mix(nu, croute, (0.50, 0.32, 0.14))
    t.out(col, t.math('SUBTRACT', 0.85, t.math('MULTIPLY', nu, 0.5)))
    t.link(nu, t.bsdf.inputs['Metallic'])
    t.bump(t.math('ADD', fin, t.math('MULTIPLY', nu, -0.6)), 0.35, 0.02)
    return t.m


def mat_verre(name='verre'):
    """Verre épais, légèrement verdâtre, un peu dépoli."""
    m = ic.material(name, (0.80, 0.90, 0.82), 0.06)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['IOR'].default_value = 1.5
    return m


def mat_liquide(name='philtre', color=(0.62, 0.03, 0.04), lueur=0.6):
    m = ic.material(name, color, 0.1, emission=tuple(c * 0.9 for c in color), strength=lueur)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Subsurface Weight'].default_value = 0.6
    b.inputs['Subsurface Radius'].default_value = (0.4, 0.05, 0.05)
    b.inputs['Subsurface Scale'].default_value = 0.2
    return m


def mat_cire(name='cire', base=(0.72, 0.62, 0.42)):  # suif jauni
    t = _NT(name)
    n = t.noise(None, 20.0, 3.0).outputs[0]
    col = t.ramp(n, [(0.3, tuple(c * 0.85 for c in base)), (0.8, base)])
    t.out(col, 0.45)
    t.bsdf.inputs['Subsurface Weight'].default_value = 0.5
    t.bsdf.inputs['Subsurface Radius'].default_value = (0.5, 0.35, 0.2)
    t.bsdf.inputs['Subsurface Scale'].default_value = 0.08
    return t.m


def mat_flamme(name='flamme', strength=7.0):
    m = ic.material(name, (1.0, 0.5, 0.15), 0.5, emission=(1.0, 0.5, 0.16), strength=strength)
    return m


def mat_plat(name, color, rough=0.8):
    return ic.material(name, color, rough)


# ------------------------------------------------------------------ objets

def mat_lame(name='lame'):
    """Acier de lame : poli d'usage, stries de meulage le long de la lame, rayures, voile terni et piqûres près de la garde."""
    t = _NT(name)
    s = t.sep()
    stries = t.noise(t.comb(t.math('MULTIPLY', s.outputs[0], 260.0), t.math('MULTIPLY', s.outputs[1], 260.0),
                            t.math('MULTIPLY', s.outputs[2], 3.0)), 1.0, 3.0).outputs[0]
    taches = t.noise(None, 7.0, 5.0, 0.65).outputs[0]
    fin = t.noise(None, 90.0, 3.0).outputs[0]
    terni = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, t.math('MULTIPLY', t.math('SUBTRACT', s.outputs[2], 0.75), 0.55), clamp=True),
                   t.ramp(taches, [(0.4, (0, 0, 0)), (0.75, (1, 1, 1))]))
    col = t.ramp(stries, [(0.3, (0.50, 0.51, 0.52)), (0.7, (0.66, 0.67, 0.68))])
    col = t.mix(t.math('MULTIPLY', terni, 0.45), col, (0.34, 0.31, 0.28))
    pique = t.math('GREATER_THAN', fin, 0.74)
    col = t.mix(t.math('MULTIPLY', pique, 0.6), col, (0.16, 0.10, 0.07))
    rough = t.math('ADD', t.math('ADD', 0.2, t.math('MULTIPLY', stries, 0.15)), t.math('MULTIPLY', terni, 0.2))
    t.out(col, rough)
    t.bsdf.inputs['Metallic'].default_value = 1.0
    t.bump(t.math('ADD', stries, t.math('MULTIPLY', pique, -1.5)), 0.05, 0.004)
    return t.m


def mat_fer_forge(name='fer_forge'):
    """Fer forgé noirci et martelé (garde, pommeau), arêtes usées plus claires."""
    t = _NT(name)
    marte = t.n('ShaderNodeTexVoronoi')
    t.link(t.geo.outputs['Position'], marte.inputs['Vector'])
    marte.inputs['Scale'].default_value = 45.0
    n = t.noise(None, 60.0, 4.0).outputs[0]
    pointy = t.n('ShaderNodeLayerWeight')
    pointy.inputs['Blend'].default_value = 0.25
    use = t.math('POWER', pointy.outputs['Fresnel'], 2.0)
    col = t.ramp(n, [(0.3, (0.09, 0.085, 0.08)), (0.7, (0.20, 0.17, 0.14))])
    col = t.mix(t.math('MULTIPLY', use, 0.0), col, (0.4, 0.4, 0.4))
    rouille = t.math('GREATER_THAN', t.noise(None, 16.0, 5.0).outputs[0], 0.64)
    col = t.mix(t.math('MULTIPLY', rouille, 0.7), col, (0.28, 0.13, 0.05))
    t.out(col, t.math('ADD', 0.45, t.math('MULTIPLY', rouille, 0.4)))
    t.bsdf.inputs['Metallic'].default_value = 0.85
    t.bump(t.math('ADD', marte.outputs['Distance'], t.math('MULTIPLY', n, 0.5)), 0.35, 0.01)
    return t.m


def epee_longue():
    """Épée longue, pointe en haut : lame à gouttière et tranchants affûtés, garde droite à quillons tombants,
    fusée gainée de cuir ligaturée de cordelette, pommeau en roue."""
    acier, fer = mat_lame(), mat_fer_forge()
    cuir = mat_cuir('cuir_fusee', (0.12, 0.075, 0.05), bandes=55.0)
    cordon = mat_plat('cordelette', (0.20, 0.15, 0.10), 0.85)
    rnd = random.Random(11)
    rings = []
    n = 30
    for i in range(n + 1):
        t = i / n
        z = 0.80 + 2.20 * t
        w = 0.118 * (1 - 0.38 * t) if t < 0.84 else 0.118 * 0.62 * max(0.0, 1 - (t - 0.84) / 0.16) ** 0.85 + 0.0015
        w *= 1 + rnd.uniform(-0.012, 0.012) * (t > 0.05)  # tranchant ébréché, repris à la meule
        e = 0.022 * (1 - 0.45 * t) + 0.003
        g = max(0.0, 1 - t / 0.62)  # gouttière sur les deux tiers de la lame
        f = 0.55 * e + 0.45 * e * (1 - g)
        half = [(w, 0), (0.78 * w, 0.42 * e), (0.34 * w, 0.92 * e), (0.2 * w, f + 0.1 * e * g), (0, f)]
        pts = [(x, y) for (x, y) in half] + [(-x, y) for (x, y) in reversed(half[:-1])]
        pts = pts + [(x, -y) for (x, y) in reversed(pts[1:-1])]
        rings.append([Vector((x, y, z)) for x, y in pts])
    loft('lame', rings, acier, smooth=False)
    loft('talon', [ring(Vector((0, 0, 0.76)), 0.105, 0.026, 4, 0), ring(Vector((0, 0, 0.81)), 0.115, 0.026, 4, 0)], acier, smooth=False)
    garde = []
    for i in range(21):
        u = -1 + 2 * i / 20
        r = 0.028 + 0.014 * u ** 4
        garde.append(ring(Vector((0.36 * u, 0, 0.74 - 0.045 * u * u)), r, r * 1.15, 8, math.pi / 8, Vector((0, 0, 1)), Vector((0, 1, 0))))
    loft('garde', garde, fer, smooth=False)
    loft('ecusson', [ring(Vector((0, 0, 0.69)), 0.055, 0.042, 8, math.pi / 8), ring(Vector((0, 0, 0.78)), 0.04, 0.036, 8, math.pi / 8)], fer, smooth=False)
    fusee = [ring(Vector((0, 0, 0.25 + 0.43 * i / 10)), 0.046 + 0.007 * math.sin(math.pi * i / 10), 0.038, 14) for i in range(11)]
    loft('fusee', fusee, cuir)
    for z in (0.27, 0.30, 0.63, 0.66):  # ligatures de cordelette aux deux bouts de la fusée
        torus('ligature', Vector((0, 0, z)), 0.047, 0.009, cordon, n=20, m=6)
    pom = [ring(Vector((0, -0.04 + 0.08 * i / 6, 0.14)), r, r, 28, 0, Vector((1, 0, 0)), Vector((0, 0, 1)))
           for i, r in enumerate((0.055, 0.085, 0.098, 0.1, 0.098, 0.085, 0.055))]
    loft('pommeau', pom, fer)
    cyl('bouton', 0.0, 0.05, 0.03, fer, r1=0.022, n=12)
    return {'az': 14, 'el': 10}


def mat_if(name='if'):
    """If d'un arc : dos d'aubier pâle, ventre de cœur orangé (attribut « dos »), fil serré le long des branches."""
    t = _NT(name)
    s = t.sep()
    fil = t.noise(t.comb(t.math('MULTIPLY', s.outputs[0], 90.0), t.math('MULTIPLY', s.outputs[1], 90.0),
                         t.math('MULTIPLY', s.outputs[2], 2.5)), 1.0, 5.0, 0.6).outputs[0]
    nd = t.noise(None, 9.0, 3.0).outputs[0]
    at = t.n('ShaderNodeAttribute', attribute_name='dos')
    aubier = t.ramp(fil, [(0.3, (0.60, 0.46, 0.28)), (0.7, (0.74, 0.60, 0.40))])
    coeur = t.ramp(fil, [(0.3, (0.30, 0.13, 0.05)), (0.7, (0.46, 0.22, 0.09))])
    col = t.mix(at.outputs['Fac'], coeur, aubier)
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', nd, 0.7), 0.35), col, (0.16, 0.08, 0.04))  # patine des mains
    t.bump(fil, 0.12, 0.005)
    t.out(col, t.math('ADD', 0.38, t.math('MULTIPLY', fil, 0.2)))
    t.bsdf.inputs['Coat Weight'].default_value = 0.25  # huilé
    t.bsdf.inputs['Coat Roughness'].default_value = 0.35
    return t.m


def arc(H, B, recourbe, epais=1.0):
    """Arc en if : dos d'aubier, ventre de cœur, branches en D, poupées de corne, poignée de cuir cousue,
    corde de lin torsadée avec son tranchefile au milieu. H : demi-longueur, B : flèche de la courbe."""
    bois = mat_if()
    cuir = mat_cuir('cuir_poignee', (0.15, 0.09, 0.055), bandes=8.0)
    corne = ic.material('corne', (0.10, 0.08, 0.06), 0.3)
    lin = mat_cuir('lin', (0.52, 0.47, 0.36), bandes=260.0)
    N = 60

    def centre(t):
        return Vector((-B * (1 - t * t) + recourbe * t ** 8, 0, H * t))

    pts = [centre(-1 + 2 * i / N) for i in range(N + 1)]
    rings = []
    for i, p in enumerate(pts):
        t = -1 + 2 * i / N
        a = pts[min(i + 1, N)] - pts[max(i - 1, 0)]
        a.normalize()
        nx = Vector((a.z, 0, -a.x))
        k = 1 - 0.72 * abs(t) ** 1.3
        ep, la = (0.036 * k + 0.009) * epais, (0.048 * k + 0.012) * epais
        # section en D : dos (côté -x, loin de la corde) plat, ventre arrondi
        sect = []
        for j in range(14):
            ang = 2 * math.pi * j / 14
            cx, cy = math.cos(ang), math.sin(ang)
            if cx < 0:
                cx = -(abs(cx) ** 0.35) * 0.75  # dos aplati
            sect.append(p + nx * (ep * cx) + Vector((0, la * cy, 0)))
        rings.append(sect)
    ob = loft('branches', rings, bois)
    # attribut « dos » : 1 sur l'aubier (côté extérieur de la courbe), 0 sur le ventre
    dos = ob.data.attributes.new('dos', 'FLOAT', 'POINT')
    for v in ob.data.vertices:
        t = max(-1.0, min(1.0, v.co.z / H))
        cx = centre(t).x
        dos.data[v.index].value = max(0.0, min(1.0, (cx - v.co.x) / 0.02 + 0.35))
    # poignée : cuir cousu, un peu plus épais que le bois
    g = []
    for z in (-0.2, -0.185, 0.185, 0.2):
        c = centre(z / H)
        g.append(ring(c + Vector((0.004, 0, 0)) if abs(z) < 0.19 else c, 0.05, 0.062, 14))
    loft('poignee', g, cuir)
    loft('couture', [ring(centre(-0.17 / H) + Vector((0.048, 0, 0)), 0.006, 0.006, 6), ring(centre(0.17 / H) + Vector((0.048, 0, 0)), 0.006, 0.006, 6)],
         mat_plat('fil_couture', (0.35, 0.30, 0.22)))
    # poupées de corne aux bouts
    for sgn in (-1, 1):
        a0, a1 = centre(sgn * 0.93), centre(sgn * 1.0)
        loft('poupee', [ring(a0, 0.017, 0.022, 10), ring((a0 + a1) / 2, 0.02, 0.024, 10), ring(a1 + Vector((0, 0, sgn * 0.035)), 0.007, 0.008, 10)], corne)
    # corde : d'une encoche à l'autre, tranchefile plus épais au milieu
    top, bot = centre(0.955), centre(-0.955)
    x = top.x + 0.012
    loft('corde', [ring(Vector((x, 0, bot.z)), 0.0075, 0.0075, 8), ring(Vector((x, 0, top.z)), 0.0075, 0.0075, 8)], lin)
    loft('tranchefile', [ring(Vector((x, 0, -0.16)), 0.0105, 0.0105, 8), ring(Vector((x, 0, 0.12)), 0.0105, 0.0105, 8)], lin)
    for p in (top, bot):
        loft('boucle', [ring(Vector((p.x + 0.004, 0, p.z - 0.018)), 0.024, 0.028, 10), ring(Vector((p.x + 0.004, 0, p.z + 0.018)), 0.024, 0.028, 10)], lin)
    return {'az': 6, 'el': 6}


def arc_court():
    return arc(1.5, 0.3, 0.05)


def arc_long():
    """Arc long anglais : plus haut qu'un homme, courbe plus tendue, branches plus fortes."""
    return arc(2.0, 0.26, 0.0, 1.2)


def potion_soins():
    """Fiole ronde de verre épais, philtre rouge, bouchon de liège ficelé."""
    verre, liquide = mat_verre(), mat_liquide()
    liege = mat_cuir('liege', (0.36, 0.24, 0.13), bandes=0.1)
    ficelle = mat_plat('ficelle', (0.50, 0.42, 0.28), 0.9)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=0.36, location=(0, 0, 0.36))
    panse = bpy.context.active_object
    panse.scale.z = 0.92
    panse.data.materials.append(verre)
    bpy.ops.object.shade_smooth()
    sol = panse.modifiers.new('epaisseur', 'SOLIDIFY')
    sol.thickness = 0.03
    # col et lèvre
    col = loft('col', [ring(Vector((0, 0, 0.6)), 0.1, 0.1, 24), ring(Vector((0, 0, 0.86)), 0.08, 0.08, 24),
                       ring(Vector((0, 0, 0.9)), 0.105, 0.105, 24), ring(Vector((0, 0, 0.95)), 0.1, 0.1, 24)], verre, cap=False)
    col.modifiers.new('epaisseur', 'SOLIDIFY').thickness = 0.022
    # philtre : sphère aplatie au niveau du liquide
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=0.325, location=(0, 0, 0.36))
    liq = bpy.context.active_object
    liq.scale.z = 0.92
    for v in liq.data.vertices:
        v.co.z = min(v.co.z, 0.14)
    liq.data.materials.append(liquide)
    bpy.ops.object.shade_smooth()
    cyl('bouchon', 0.86, 1.04, 0.083, liege, r1=0.095, n=20)
    torus('ficelle', Vector((0, 0, 0.83)), 0.087, 0.012, ficelle, n=24, m=6)
    torus('ficelle2', Vector((0, 0, 0.8)), 0.09, 0.012, ficelle, n=24, m=6)
    return {'az': 0, 'el': 14}


def chandelle():
    """Chandelle de suif sur un bougeoir de fer à anneau, flamme allumée."""
    cire, fer, flamme = mat_cire(), mat_fer(), mat_flamme()
    meche = mat_plat('meche', (0.03, 0.025, 0.02), 0.9)
    # bougeoir : coupelle à rebord, bobèche, anneau
    loft('coupelle', [ring(Vector((0, 0, 0.0)), 0.24, 0.24, 32), ring(Vector((0, 0, 0.03)), 0.27, 0.27, 32),
                      ring(Vector((0, 0, 0.07)), 0.29, 0.29, 32), ring(Vector((0, 0, 0.06)), 0.26, 0.26, 32)], fer)
    cyl('bobeche', 0.05, 0.16, 0.2, fer, r1=0.19, n=28)
    torus('anneau', Vector((0.35, 0, 0.05)), 0.08, 0.022, fer, axis='y', n=24, m=8)
    # chandelle et coulures
    rnd = random.Random(7)
    top = 0.78
    rc = 0.16
    rings = []
    for i in range(8):
        z = 0.15 + (top - 0.15) * i / 7
        rings.append([Vector((rc * math.cos(a) * (1 + 0.03 * rnd.random()), rc * math.sin(a), z))
                      for a in (2 * math.pi * k / 24 for k in range(24))])
    rings.append(ring(Vector((0, 0, top + 0.015)), rc - 0.025, rc - 0.025, 24))
    rings.append(ring(Vector((0, 0, top - 0.01)), 0.04, 0.04, 24))
    loft('chandelle', rings, cire)
    for a, L in ((-1.9, 0.22), (-1.3, 0.13), (-0.6, 0.3), (0.2, 0.17), (2.7, 0.25)):  # coulures de cire
        x, y = (rc + 0.005) * math.cos(a), (rc + 0.005) * math.sin(a)
        loft('coulure', [ring(Vector((x, y, top - 0.005)), 0.03, 0.03, 10), ring(Vector((x * 1.04, y * 1.04, top - L * 0.6)), 0.025, 0.025, 10),
                         ring(Vector((x * 1.02, y * 1.02, top - L)), 0.012, 0.012, 10)], cire)
    cyl('flaque', 0.155, 0.175, 0.215, cire, r1=0.19, n=24)
    loft('meche', [ring(Vector((0, 0, top - 0.02)), 0.012, 0.012, 6), ring(Vector((0.01, 0, top + 0.07)), 0.009, 0.009, 6)], meche)
    # flamme en goutte
    fl = []
    for i in range(10):
        t = i / 9
        r = 0.075 * math.sin(math.pi * min(1, t * 1.6)) ** 0.8 * (1 - t) ** 0.6 + 0.002
        fl.append(ring(Vector((0.006 * t, 0, top + 0.05 + 0.32 * t)), r, r, 14))
    loft('flamme', fl, flamme)
    lum = bpy.data.objects.new('lueur', bpy.data.lights.new('lueur', 'POINT'))
    lum.data.energy = 6.0
    lum.data.color = (1.0, 0.62, 0.3)
    lum.data.shadow_soft_size = 0.05
    lum.location = (0.0, -0.08, top + 0.16)
    bpy.context.scene.collection.objects.link(lum)
    return {'az': 0, 'el': 18}


def eclat_cloche():
    """Éclat de bronze d'une cloche fendue : un pan de la panse et de la lèvre épaisse (le bord de frappe), cordons
    moulés, cassure franche en zigzag sur le haut et les côtés ; vert-de-gris dehors, bronze nu dedans et dans la cassure."""
    dehors, dedans = mat_vertdegris(), mat_bronze()
    rnd = random.Random(5)
    # contour (u : arc le long de la cloche, v : hauteur 0 = lèvre) : bas lisse (le bord), le reste cassé en zigzag
    contour = [(u, 0.0) for u in (-0.5, -0.25, 0.0, 0.25, 0.5)]
    for i in range(1, 16):
        a = math.pi * i / 16
        r = 1 + rnd.uniform(-0.22, 0.12) * (1 if i % 2 else 0.35)
        contour.append((0.55 * r * math.cos(a), 0.02 + 0.85 * r * math.sin(a)))
    contour = contour[4:] + contour[:4]  # le tour part du coin bas-droit, sens trigonométrique
    N, K = len(contour), 7
    cu, cv = 0.0, 0.3
    bm = bmesh.new()
    c0 = bm.verts.new((cu, cv, 0))
    grid = [[bm.verts.new((cu + (u - cu) * k / K, cv + (v - cv) * k / K, 0)) for (u, v) in contour] for k in range(1, K + 1)]
    for i in range(N):
        bm.faces.new((c0, grid[0][i], grid[0][(i + 1) % N]))
    for a_, b_ in zip(grid, grid[1:]):
        for i in range(N):
            bm.faces.new((a_[i], b_[i], b_[(i + 1) % N], a_[(i + 1) % N]))
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    # paroi de la cloche : rayon qui s'évase vers la lèvre, bourrelet de la lèvre et deux cordons en relief
    for vtx in bm.verts:
        u, h = vtx.co.x, vtx.co.y
        R = 0.85 + 0.5 * max(0.0, 0.55 - h) ** 2
        relief = 0.07 * math.exp(-((h - 0.07) / 0.07) ** 2)                       # lèvre épaisse
        relief += 0.025 * math.exp(-((h - 0.30) / 0.022) ** 2) + 0.025 * math.exp(-((h - 0.36) / 0.022) ** 2)
        th = u / R
        vtx.co = Vector(((R + relief) * math.sin(th), -(R + relief) * math.cos(th) + R, h))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh('eclat', bm, [dehors, dedans], mods=(('SOLIDIFY', {'thickness': 0.075, 'material_offset': 1, 'material_offset_rim': 1}),))
    # la face bombée (dehors) doit regarder la caméra (-Y) : sinon on inverse l'épaisseur
    me = ob.data
    if sum(p.normal.y for p in me.polygons) > 0:
        ob.modifiers['solidify'].offset = 1
    ob.rotation_euler = (math.radians(8), 0, math.radians(-8))
    return {'az': 28, 'el': 26}


# ------------------------------------------------------------------ lot 2 : armes

def mat_frene(name='frene'):
    """Frêne d'un manche d'arme : brun gris, fil le long du manche, poli par les mains."""
    return mat_bois(name, base=(0.17, 0.11, 0.07), clair=(0.33, 0.23, 0.14))


def mat_fer_tranchant(name, x0, x1):
    """Fer forgé noirci et martelé, tranchant repris à la meule (acier clair et strié) de x0 à x1 (position X)."""
    t = _NT(name)
    s = t.sep()
    marte = t.n('ShaderNodeTexVoronoi')
    t.link(t.geo.outputs['Position'], marte.inputs['Vector'])
    marte.inputs['Scale'].default_value = 30.0
    n = t.noise(None, 50.0, 4.0).outputs[0]
    forge = t.ramp(n, [(0.3, (0.10, 0.095, 0.09)), (0.7, (0.22, 0.19, 0.16))])
    rouille = t.math('GREATER_THAN', t.noise(None, 12.0, 5.0).outputs[0], 0.62)
    forge = t.mix(t.math('MULTIPLY', rouille, 0.6), forge, (0.27, 0.13, 0.05))
    stries = t.noise(t.comb(t.math('MULTIPLY', s.outputs[0], 4.0), t.math('MULTIPLY', s.outputs[1], 200.0),
                            t.math('MULTIPLY', s.outputs[2], 200.0)), 1.0, 3.0).outputs[0]
    meule = t.ramp(stries, [(0.3, (0.48, 0.49, 0.5)), (0.7, (0.64, 0.65, 0.66))])
    f = t.math('MULTIPLY', t.math('SUBTRACT', s.outputs[0], x0), 1.0 / (x1 - x0), clamp=True)
    t.out(t.mix(f, forge, meule), t.math('SUBTRACT', 0.55, t.math('MULTIPLY', f, 0.3)))
    t.bsdf.inputs['Metallic'].default_value = 0.9
    t.bump(t.math('MULTIPLY', t.math('ADD', marte.outputs['Distance'], t.math('MULTIPLY', n, 0.4)), t.math('SUBTRACT', 1.0, f)), 0.4, 0.01)
    return t.m


def mat_fil_fer(name='fil_fer'):
    """Fusée filigranée : fil de fer torsadé enroulé (bandes serrées), métal sombre."""
    m = mat_cuir(name, (0.16, 0.15, 0.14), bandes=150.0)
    m.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.85
    return m


def hampe(name, z0, z1, r0, r1, mat, seed=1, n=16):
    """Manche de bois légèrement irrégulier (bois travaillé à la plane)."""
    rnd = random.Random(seed)
    rings = []
    k = max(8, int((z1 - z0) * 10))
    for i in range(k + 1):
        t = i / k
        r = r0 + (r1 - r0) * t
        rings.append([Vector(((r * (1 + rnd.uniform(-0.04, 0.04))) * math.cos(a), r * math.sin(a), z0 + (z1 - z0) * t))
                      for a in (2 * math.pi * j / n for j in range(n))])
    return loft(name, rings, mat)


def plaque(name, contour, epais, mat, centre, K=6):
    """Pièce de fer plate dans le plan XZ (fer de hache, ailette) : contour (x, z) en étoile autour de centre,
    demi-épaisseur epais(x, z) (s'amincit vers le tranchant). Arêtes vives (EDGE_SPLIT)."""
    bm = bmesh.new()
    cx, cz = centre
    faces = []
    for sgn in (-1, 1):
        c = bm.verts.new((cx, sgn * epais(cx, cz), cz))
        rings = []
        for k in range(1, K + 1):
            rr = []
            for (x, z) in contour:
                px, pz = cx + (x - cx) * k / K, cz + (z - cz) * k / K
                rr.append(bm.verts.new((px, sgn * epais(px, pz), pz)))
            rings.append(rr)
        N = len(contour)
        for i in range(N):
            f = (c, rings[0][i], rings[0][(i + 1) % N])
            faces.append(bm.faces.new(f if sgn > 0 else f[::-1]))
        for a, b in zip(rings, rings[1:]):
            for i in range(N):
                f = (a[i], b[i], b[(i + 1) % N], a[(i + 1) % N])
                faces.append(bm.faces.new(f if sgn > 0 else f[::-1]))
        if sgn < 0:
            avant = rings[-1]
        else:
            arriere = rings[-1]
    N = len(contour)
    for i in range(N):
        bm.faces.new((avant[i], avant[(i + 1) % N], arriere[(i + 1) % N], arriere[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh(name, bm, [mat], True, (('EDGE_SPLIT', {'split_angle': math.radians(35)}),))


def lame(z0, L, w0, e0, mat, fin=0.38, pointe=0.16, gouttiere=0.62, seed=11):
    """Lame pointe en haut (même dessin que l'épée longue) : base en z0, longueur L, demi-largeur w0, demi-épaisseur e0."""
    rnd = random.Random(seed)
    rings = []
    n = 30
    for i in range(n + 1):
        t = i / n
        z = z0 + L * t
        b = 1 - pointe
        w = w0 * (1 - fin * t) if t < b else w0 * (1 - fin * b) * max(0.0, 1 - (t - b) / pointe) ** 0.85 + 0.0015
        w *= 1 + rnd.uniform(-0.012, 0.012) * (t > 0.05)
        e = e0 * (1 - 0.45 * t) + 0.003
        g = max(0.0, 1 - t / gouttiere) if gouttiere else 0.0
        f = 0.55 * e + 0.45 * e * (1 - g) if gouttiere else e
        half = [(w, 0), (0.78 * w, 0.42 * e), (0.34 * w, 0.92 * e), (0.2 * w, f + 0.1 * e * g), (0, f)]
        pts = [(x, y) for (x, y) in half] + [(-x, y) for (x, y) in reversed(half[:-1])]
        pts = pts + [(x, -y) for (x, y) in reversed(pts[1:-1])]
        rings.append([Vector((x, y, z)) for x, y in pts])
    return loft('lame', rings, mat, smooth=False)


def garde_droite(z, demi, r, mat, tombe=0.045):
    g = []
    for i in range(21):
        u = -1 + 2 * i / 20
        rr = r + r * 0.5 * u ** 4
        g.append(ring(Vector((demi * u, 0, z - tombe * u * u)), rr, rr * 1.15, 8, math.pi / 8, Vector((0, 0, 1)), Vector((0, 1, 0))))
    return loft('garde', g, mat, smooth=False)


def dague():
    """Dague de ceinture : lame triangulaire à arête, garde courte, fusée de bois cordée, pommeau en disque."""
    acier, fer = mat_lame(), mat_fer_forge()
    bois = mat_frene()
    cordon = mat_plat('cordelette', (0.20, 0.15, 0.10), 0.85)
    lame(0.62, 1.38, 0.105, 0.024, acier, fin=0.55, pointe=0.12, gouttiere=0.0, seed=4)
    garde_droite(0.58, 0.2, 0.026, fer, 0.02)
    loft('fusee', [ring(Vector((0, 0, 0.2 + 0.34 * i / 8)), 0.045 + 0.008 * math.sin(math.pi * i / 8), 0.037, 14) for i in range(9)], bois)
    for z in (0.24, 0.5):
        torus('ligature', Vector((0, 0, z)), 0.046, 0.008, cordon, n=20, m=6)
    pom = [ring(Vector((0, -0.035 + 0.07 * i / 6, 0.12)), r, r, 24, 0, Vector((1, 0, 0)), Vector((0, 0, 1)))
           for i, r in enumerate((0.05, 0.075, 0.085, 0.087, 0.085, 0.075, 0.05))]
    loft('pommeau', pom, fer)
    return {'az': 14, 'el': 10}


def rapiere():
    """Rapière : lame longue et fine à section losange, longs quillons, branche de garde et anneau de côté,
    fusée filigranée de fil de fer, pommeau en poire."""
    acier, fer, fil = mat_lame(), mat_fer_forge(), mat_fil_fer()
    lame(0.86, 2.14, 0.05, 0.02, acier, fin=0.3, pointe=0.1, gouttiere=0.0, seed=7)
    loft('talon', [ring(Vector((0, 0, 0.74)), 0.045, 0.022, 4, 0), ring(Vector((0, 0, 0.88)), 0.05, 0.022, 4, 0)], acier, smooth=False)
    garde_droite(0.74, 0.34, 0.02, fer, 0.0)
    for sgn in (-1, 1):
        cyl('bouton', 0.7, 0.78, 0.03, fer, x=0.35 * sgn, n=12)
    # branche de garde : du quillon avant jusqu'au pommeau, du côté droit
    pts = [Vector((0.06 + 0.17 * math.sin(math.pi * t) ** 0.8, 0, 0.72 - 0.58 * t)) for t in (i / 16 for i in range(17))]
    rings = []
    for i, p in enumerate(pts):
        a = (pts[min(i + 1, 16)] - pts[max(i - 1, 0)]).normalized()
        rings.append(ring(p, 0.016, 0.016, 8, 0, Vector((a.z, 0, -a.x)), Vector((0, 1, 0))))
    loft('branche', rings, fer)
    torus('anneau', Vector((0, 0, 0.84)), 0.11, 0.014, fer, axis='z', n=28, m=8)
    loft('fusee', [ring(Vector((0, 0, 0.2 + 0.5 * i / 10)), 0.034 + 0.006 * math.sin(math.pi * i / 10), 0.03, 14) for i in range(11)], fil)
    pom = [ring(Vector((0, 0, z)), r, r, 18) for z, r in ((0.2, 0.03), (0.17, 0.06), (0.12, 0.072), (0.07, 0.06), (0.04, 0.03), (0.03, 0.012))]
    loft('pommeau', pom, fer)
    return {'az': 16, 'el': 10}


def masse():
    """Masse d'armes : tête à sept ailettes de fer sur un manche de frêne cerclé, poignée de cuir, bouton de fer."""
    fer, bois = mat_fer_forge(), mat_frene()
    cuir = mat_cuir('cuir_poignee', (0.13, 0.08, 0.05), bandes=40.0)
    hampe('manche', 0.08, 2.4, 0.058, 0.05, bois, seed=3)
    cyl('virole', 2.1, 2.36, 0.064, fer, r1=0.07, n=20)
    cyl('douille', 2.3, 2.95, 0.07, fer, n=20)
    cyl('sommet', 2.95, 3.03, 0.07, fer, r1=0.035, n=20)
    aile = [(0.05, 2.32), (0.12, 2.38), (0.2, 2.5), (0.215, 2.7), (0.19, 2.84), (0.1, 2.97), (0.05, 2.97)]
    for k in range(7):
        a = plaque('ailette', aile, lambda x, z: 0.022 - 0.04 * max(0.0, x - 0.1), fer, (0.1, 2.65), K=4)
        a.rotation_euler.z = 2 * math.pi * k / 7 + 0.3
    loft('poignee', [ring(Vector((0, 0, 0.12 + 0.6 * i / 6)), 0.066, 0.066, 16) for i in range(7)], cuir)
    cyl('bouton', 0.0, 0.12, 0.05, fer, r1=0.075, n=16)
    return {'az': 12, 'el': 14}


def baton():
    """Bâton de marche (quarterstaff) : frêne sombre, viroles de fer aux deux bouts, prise de cuir au milieu."""
    fer, bois = mat_fer_forge(), mat_frene('frene_baton')
    cuir = mat_cuir('cuir_prise', (0.13, 0.08, 0.05), bandes=30.0)
    hampe('baton', 0.0, 4.0, 0.06, 0.055, bois, seed=9)
    cyl('virole_bas', -0.02, 0.2, 0.066, fer, n=18)
    cyl('virole_haut', 3.8, 4.02, 0.062, fer, n=18)
    loft('prise', [ring(Vector((0, 0, 1.6 + 0.6 * i / 6)), 0.068, 0.068, 16) for i in range(7)], cuir)
    return {'az': 0, 'el': 8}


def hache():
    """Hache d'armes : fer à barbe forgé (tranchant clair repris à la meule), attelles de fer, manche de frêne."""
    S = 1.45
    acier, fer, bois = mat_fer_tranchant('fer_hache', 0.5 * S, 0.62 * S), mat_fer_forge(), mat_frene()
    cuir = mat_cuir('cuir_poignee', (0.13, 0.08, 0.05), bandes=40.0)
    hampe('manche', 0.0, 3.0, 0.06, 0.055, bois, seed=5)
    zc = 2.55
    prof = [(-0.10, 0.17), (0.10, 0.15), (0.28, 0.11), (0.46, 0.16), (0.60, 0.26), (0.66, 0.12), (0.68, -0.06),
            (0.65, -0.26), (0.58, -0.44), (0.50, -0.38), (0.40, -0.24), (0.27, -0.10), (0.12, -0.12), (-0.10, -0.14),
            (-0.15, -0.07), (-0.15, 0.10)]
    contour = [(x * S, zc + z * S) for x, z in prof]
    xmax = 0.68 * S

    def ep(x, z):
        if x < 0.12 * S:
            return 0.085
        u = (x - 0.12 * S) / (xmax - 0.12 * S)
        return 0.085 * (1 - min(1.0, u)) ** 1.3 + 0.006
    plaque('fer', contour, ep, acier, (0.3 * S, zc - 0.02), K=8)
    for sgn in (-1, 1):  # attelles le long du manche
        loft('attelle', [ring(Vector((0, sgn * 0.06, zc - 0.25 * S - 0.5)), 0.02, 0.007, 6), ring(Vector((0, sgn * 0.06, zc - 0.12 * S)), 0.025, 0.008, 6)], fer)
    loft('poignee', [ring(Vector((0, 0, 0.1 + 0.6 * i / 6)), 0.066, 0.066, 16) for i in range(7)], cuir)
    cyl('talon', -0.02, 0.1, 0.064, fer, n=16)
    return {'az': 24, 'el': 12}


def marteau():
    """Marteau de guerre : table de frappe dentée d'un côté, bec de corbin de l'autre, pointe au sommet,
    attelles de fer, manche de frêne, poignée de cuir."""
    acier, fer, bois = mat_fer_tranchant('fer_marteau', 5.0, 6.0), mat_fer_forge(), mat_frene()
    cuir = mat_cuir('cuir_poignee', (0.13, 0.08, 0.05), bandes=40.0)
    hampe('manche', 0.0, 2.75, 0.06, 0.055, bois, seed=6)
    zc = 2.62
    T = 1.45  # taille de la tête
    loft('douille', [ring(Vector((0, 0, zc - 0.17 * T)), 0.1 * T, 0.1 * T, 8, math.pi / 8), ring(Vector((0, 0, zc + 0.17 * T)), 0.1 * T, 0.1 * T, 8, math.pi / 8)], fer, smooth=False)
    ax, ay = Vector((0, 0, 1)), Vector((0, 1, 0))
    # table de frappe (à gauche) : prisme qui s'évase, face dentée
    loft('masse', [ring(Vector((-0.08 * T, 0, zc)), 0.09 * T, 0.09 * T, 4, math.pi / 4, ax, ay), ring(Vector((-0.36 * T, 0, zc)), 0.13 * T, 0.13 * T, 4, math.pi / 4, ax, ay),
                   ring(Vector((-0.40 * T, 0, zc)), 0.13 * T, 0.13 * T, 4, math.pi / 4, ax, ay)], acier, smooth=False)
    for dz in (-0.05 * T, 0.05 * T):
        for dy in (-0.05 * T, 0.05 * T):
            loft('dent', [ring(Vector((-0.40 * T, dy, zc + dz)), 0.035 * T, 0.035 * T, 4, math.pi / 4, ax, ay), ring(Vector((-0.46 * T, dy, zc + dz)), 0.004, 0.004, 4, math.pi / 4, ax, ay)], acier, smooth=False)
    # bec de corbin (à droite), courbé vers le bas
    bec = []
    for i in range(13):
        t = i / 12
        p = Vector(((0.08 + 0.6 * t) * T, 0, zc - 0.22 * T * t ** 2))
        r = 0.085 * T * (1 - t) ** 0.9 + 0.004
        bec.append(ring(p, r, r * 0.8, 4, math.pi / 4, Vector((math.sin(0.6 * t), 0, math.cos(0.6 * t))), ay))
    loft('bec', bec, acier, smooth=False)
    loft('pointe', [ring(Vector((0, 0, zc + 0.17 * T)), 0.06 * T, 0.06 * T, 4, math.pi / 4), ring(Vector((0, 0, zc + 0.5 * T)), 0.004, 0.004, 4, math.pi / 4)], acier, smooth=False)
    for sgn in (-1, 1):
        loft('attelle', [ring(Vector((0, sgn * 0.06, zc - 0.75)), 0.02, 0.007, 6), ring(Vector((0, sgn * 0.06, zc - 0.17 * T)), 0.025, 0.008, 6)], fer)
    loft('poignee', [ring(Vector((0, 0, 0.1 + 0.6 * i / 6)), 0.066, 0.066, 16) for i in range(7)], cuir)
    cyl('talon', -0.02, 0.1, 0.064, fer, n=16)
    return {'az': 10, 'el': 12}


def arbalete_legere():
    """Arbalète légère de guet : arbrier de noyer, arc d'acier ligaturé, étrier, noix de corne, longue détente,
    corde armée."""
    acier, fer = mat_fer_tranchant('arc_acier', 5.0, 6.0), mat_fer_forge()
    noyer = mat_bois('noyer', base=(0.14, 0.08, 0.045), clair=(0.30, 0.18, 0.10))
    lin = mat_cuir('lin', (0.52, 0.47, 0.36), bandes=260.0)
    corne = ic.material('corne', (0.12, 0.10, 0.08), 0.35)
    cordon = mat_plat('ligature', (0.32, 0.26, 0.18), 0.9)
    # arbrier : section rectangulaire arrondie, crosse plus large en bas
    rings = []
    for i in range(15):
        t = i / 14
        z = 2.3 * t
        hx = 0.085 - 0.03 * t + 0.03 * max(0.0, 0.3 - t) / 0.3
        hy = 0.07 - 0.015 * t
        rings.append([Vector((hx * math.copysign(abs(math.cos(a)) ** 0.4, math.cos(a)), hy * math.copysign(abs(math.sin(a)) ** 0.4, math.sin(a)), z))
                      for a in (2 * math.pi * j / 20 for j in range(20))])
    loft('arbrier', rings, noyer)
    # arc d'acier, bombé vers l'avant
    zc, L = 2.18, 0.9
    arcr = []
    for i in range(31):
        u = -1 + 2 * i / 30
        p = Vector((L * u, 0, zc - 0.16 * u * u))
        a = Vector((1, 0, -0.32 * u)).normalized()
        k = 1 - 0.55 * abs(u)
        arcr.append(ring(p, 0.032 * k + 0.008, 0.055 * k + 0.015, 8, math.pi / 8, Vector((-a.z, 0, a.x)), Vector((0, 1, 0))))
    loft('arc', arcr, acier, smooth=False)
    for dz in (-0.05, 0.05):  # ligatures de l'arc sur l'arbrier
        torus('ligature', Vector((0, 0, zc + dz)), 0.09, 0.014, cordon, axis='y', n=20, m=6)
    # étrier
    torus('etrier', Vector((0, 0, 2.43)), 0.13, 0.018, fer, axis='y', n=28, m=8, arc=math.pi * 1.6)
    # noix de corne (axe vers la caméra) et corde armée, des bouts de l'arc jusqu'à la noix
    noix = cyl('noix', -0.08, 0.08, 0.045, corne, n=16)
    noix.rotation_euler.x = math.pi / 2
    noix.location = (0, 0, 1.5)

    def brin(p):
        return [p + Vector((0, 0.009 * math.cos(a), 0.009 * math.sin(a))) for a in (2 * math.pi * j / 6 for j in range(6))]
    for sx in (-1, 1):
        loft('corde', [brin(Vector((L * sx, 0, zc - 0.16))), brin(Vector((0.03 * sx, 0, 1.52)))], lin)
    # détente : longue clef sous l'arbrier
    d = [ring(Vector((0.03 + 0.07 * t, 0.0, 1.35 - 0.55 * t)), 0.016, 0.022, 8) for t in (i / 6 for i in range(7))]
    loft('detente', d, fer)
    axe = cyl('axe', -0.1, 0.1, 0.018, fer, n=10)
    axe.rotation_euler.x = math.pi / 2
    axe.location = (0, 0, 1.36)
    return {'az': 12, 'el': 16}


OBJETS = {
    'epee_longue': epee_longue,
    'potion_soins': potion_soins,
    'arc_court': arc_court,
    'chandelle': chandelle,
    'eclat_cloche': eclat_cloche,
    # lot 2 : armes
    'dague': dague,
    'rapiere': rapiere,
    'masse': masse,
    'baton': baton,
    'arc_long': arc_long,
    'hache': hache,
    'marteau': marteau,
    'arbalete_legere': arbalete_legere,
}


# ------------------------------------------------------------------ scène, caméra, lumières

def scene(samples):
    sc = ic.reset()
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.max_bounces = 8
    sc.cycles.transmission_bounces = 8
    sc.cycles.transparent_max_bounces = 8
    sc.render.threads_mode = 'AUTO'
    # ciel couvert bleu-gris (invisible, fond transparent) : le métal a un ciel clair et un sol sombre à refléter,
    # c'est ce qui le fait lire comme de l'acier et non comme du plastique gris
    nt = sc.world.node_tree
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    rp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs[2], rp.inputs[0])
    el = rp.color_ramp.elements
    el[0].position, el[0].color = 0.42, (0.018, 0.016, 0.014, 1)
    el[1].position, el[1].color = 0.62, (0.30, 0.32, 0.36, 1)
    e = el.new(0.95)
    e.color = (0.55, 0.58, 0.64, 1)
    bg = nt.nodes['Background']
    nt.links.new(rp.outputs[0], bg.inputs['Color'])
    # plus fort dans les reflets (rayons brillants) que dans l'éclairage diffus : l'ambiance reste sombre
    lp = nt.nodes.new('ShaderNodeLightPath')
    force = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(lp.outputs['Is Glossy Ray'], force.inputs['Value'])
    force.inputs['To Min'].default_value = 0.55
    force.inputs['To Max'].default_value = 2.2
    nt.links.new(force.outputs['Result'], bg.inputs['Strength'])
    return sc


def sun(name, direction, energy, color, angle=4):
    s = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    s.data.energy = energy
    s.data.color = color
    s.data.angle = math.radians(angle)
    bpy.context.scene.collection.objects.link(s)
    s.rotation_euler = (-direction.normalized()).to_track_quat('-Z', 'Y').to_euler()
    return s


def camera_et_lumieres(az, el):
    """Caméra orthographique de face (azimut az, élévation el en degrés) ; lumières placées par rapport à elle."""
    sc = bpy.context.scene
    cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.rotation_euler = (math.radians(90 - el), 0, math.radians(az))
    rot = cam.rotation_euler.to_matrix()
    R, U, B = rot @ Vector((1, 0, 0)), rot @ Vector((0, 1, 0)), rot @ Vector((0, 0, 1))
    # la lune pâle du haut-gauche (couleur de iso_common), un contre-jour froid, une touche chaude à droite
    # (soleils assez larges : ombres et reflets doux, pas de liseré de synthèse)
    sun('lune', -0.55 * R + 0.75 * U + 0.55 * B, 3.2, (0.78, 0.82, 0.95), 12)
    sun('contre', 0.45 * R + 0.5 * U - 0.9 * B, 1.0, (0.70, 0.78, 1.0), 20)
    sun('chaleur', 0.9 * R - 0.2 * U + 0.4 * B, 0.7, (1.0, 0.72, 0.45), 30)
    return cam, R, U, B


def cadrer(cam, R, U, B, long_px):
    """Cadre la caméra au plus serré sur tous les maillages (évalués) ; renvoie (largeur, hauteur) du rendu."""
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in bpy.context.scene.objects:
        if o.type != 'MESH':
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        pts += [ev.matrix_world @ v.co for v in me.vertices]
        ev.to_mesh_clear()
    xs = [p.dot(R) for p in pts]
    ys = [p.dot(U) for p in pts]
    zs = [p.dot(B) for p in pts]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    c = R * (max(xs) + min(xs)) / 2 + U * (max(ys) + min(ys)) / 2 + B * (max(zs) + 5)
    cam.location = c
    cam.data.clip_start = 0.01
    cam.data.clip_end = max(zs) - min(zs) + 10
    m = 1.04
    cam.data.ortho_scale = max(w, h) * m
    sc = bpy.context.scene
    W = max(8, round(long_px * (w / max(w, h))))
    H = max(8, round(long_px * (h / max(w, h))))
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100
    return W, H


def loger(src, gw, gh):
    """Rogne le rendu au plus près de l'objet et le loge, sans déformation, dans un gabarit de gw × gh cases."""
    from PIL import Image, ImageFilter
    im = Image.open(src).convert('RGBA')
    im = im.crop(im.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox())
    W, H = gw * PX, gh * PX
    m = round(MARGE * min(W, H))
    s = min((W - 2 * m) / im.width, (H - 2 * m) / im.height)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    im = im.filter(ImageFilter.UnsharpMask(radius=0.8, percent=35, threshold=2))  # garde du mordant à petite taille
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    out.alpha_composite(im, ((W - im.width) // 2, (H - im.height) // 2))
    return out


def rendre(oid, samples):
    gw, gh = gabarits().get(oid, (1, 1))
    scene(samples)
    opts = OBJETS[oid]()
    cam, R, U, B = camera_et_lumieres(opts['az'], opts['el'])
    cadrer(cam, R, U, B, max(gw, gh) * PX * SUR)
    os.makedirs(SRC, exist_ok=True)
    tmp = os.path.join(SRC, f'{oid}.brut.png')
    bpy.context.scene.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    loger(tmp, gw, gh).save(os.path.join(SRC, f'{oid}.png'), optimize=True)
    os.remove(tmp)


# ------------------------------------------------------------------ atlas et planche contact

def atlas(largeur=512, pad=2, qualite=82):
    """Range tous les rendus de tools/blender/icones/ dans un atlas (étagères, les plus hauts d'abord)."""
    from PIL import Image
    ims = {f[:-4]: Image.open(os.path.join(SRC, f)).convert('RGBA') for f in sorted(os.listdir(SRC))
           if f.endswith('.png') and f != 'planche.png' and not f.endswith('.brut.png')}
    order = sorted(ims, key=lambda k: (-ims[k].height, -ims[k].width, k))
    cadres, x, y, ligne = {}, pad, pad, 0
    for k in order:
        im = ims[k]
        if x + im.width + pad > largeur:
            x, y, ligne = pad, y + ligne + pad, 0
        cadres[k] = [x, y, im.width, im.height]
        x += im.width + pad
        ligne = max(ligne, im.height)
    H = y + ligne + pad
    W = max(c[0] + c[2] for c in cadres.values()) + pad
    at = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for k, (cx, cy, _, _) in cadres.items():
        at.alpha_composite(ims[k], (cx, cy))
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'objets.webp')
    at.save(path, 'WEBP', quality=qualite, method=6, alpha_quality=80)
    with open(os.path.join(OUT, 'objets.json'), 'w') as f:
        json.dump({'taille': [W, H], 'cadres': dict(sorted(cadres.items()))}, f, separators=(',', ':'))
        f.write('\n')
    print(f'atlas {W}×{H}, {len(cadres)} icônes, {os.path.getsize(path)} octets', flush=True)
    return path, cadres


def planche(path_atlas, cadres):
    """Planche contact : chaque icône (relue dans l'atlas WebP) sur des cases du sac, taille réelle (32 px) et ×2."""
    from PIL import Image, ImageDraw
    at = Image.open(path_atlas).convert('RGBA')
    G = gabarits()
    case = 32
    fond = (12, 9, 7, 255)

    def cases(gw, gh, c):
        im = Image.new('RGBA', (gw * c, gh * c), (40, 31, 22, 255))
        d = ImageDraw.Draw(im)
        for i in range(gw):
            for j in range(gh):
                d.rectangle([i * c, j * c, (i + 1) * c - 1, (j + 1) * c - 1], fill=(30, 23, 17, 255), outline=(78, 58, 30, 255))
        return im

    tuiles = []
    for k, (x, y, w, h) in cadres.items():
        gw, gh = G.get(k, (1, 1))
        ico = at.crop((x, y, x + w, y + h))
        paire = []
        for c in (case, case * 2):
            t = cases(gw, gh, c)
            i2 = ico.resize((round(gw * c * 0.76), round(gh * c * 0.76)), Image.LANCZOS)  # .pile .ico : inset 12 %
            t.alpha_composite(i2, ((t.width - i2.width) // 2, (t.height - i2.height) // 2))
            paire.append(t)
        tuiles.append(paire)
    # tuiles en lignes d'au plus ~1100 px
    lignes, cur, larg = [], [], 8
    for a, b in tuiles:
        w = a.width + b.width + 24
        if cur and larg + w > 1100:
            lignes.append(cur)
            cur, larg = [], 8
        cur.append((a, b))
        larg += w
    lignes.append(cur)
    W = max(sum(a.width + b.width + 24 for a, b in li) for li in lignes) + 16
    H = sum(max(b.height for _, b in li) + 12 for li in lignes) + 8
    out = Image.new('RGBA', (W, H), fond)
    y = 8
    for li in lignes:
        x = 8
        for a, b in li:
            out.alpha_composite(a, (x, y))
            out.alpha_composite(b, (x + a.width + 8, y))
            x += a.width + b.width + 24
        y += max(b.height for _, b in li) + 12
    p = os.path.join(SRC, 'planche.png')
    out.save(p)
    print('planche', p, flush=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = 24 if '--rapide' in args else SAMPLES
    seul = '--atlas-seul' in args
    ids = [a for a in args if not a.startswith('--')] or list(OBJETS)
    if not seul:
        for oid in ids:
            if oid not in OBJETS:
                sys.exit(f'objet inconnu : {oid} (connus : {", ".join(OBJETS)})')
            rendre(oid, samples)
            print('OK', oid, flush=True)
    planche(*atlas())
