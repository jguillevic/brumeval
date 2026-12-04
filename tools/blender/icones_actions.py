"""Icônes de la barre d'action (capacités, sorts, tir, potion) rendues dans Blender, dans le style des icônes d'objets.

Usage :  ~/blender-venv/bin/python tools/blender/icones_actions.py [id ...] [--rapide] [--atlas-seul]

Script frère de icones.py : même base de scène (lune pâle du haut-gauche, contre-jour froid, ciel couvert dans les
seuls reflets), mêmes matériaux procéduraux patinés, même étalonnage. Les objets du sac sont réutilisés tels quels
quand ils disent l'action (l'arc et l'arbalète, la fiole de potion) ; le reste est un objet symbolique éclairé :
cœur de grenat cerclé de bronze (Second souffle), gantelet serré et braises (Fougue), poing bandé (attaque à mains
nues), trait de feu, flamme pâle sur sa lampe de bronze (Flamme sacrée), trois dards de lumière bleue (Projectile
magique), main ouverte crachant le feu (Mains brûlantes), main ouverte et sa lumière dorée (Soins), cloche fêlée et
son onde (Fracassement). L'attaque avec une arme tenue montre l'arme elle-même (atlas des objets, côté client).

- cadrage : chaque icône est carrée (T × T pixels, ≈ 2,5× la face d'un bouton de la barre), l'objet logé au plus
  grand, en diagonale quand il est long (il remplit mieux un bouton rond) ; fond transparent, sans ombre portée ;
- les sorts ont un halo de leur couleur (flou de leurs parties lumineuses), pour se lire sur le fond sombre ;
- rendus maîtres : tools/blender/icones_actions/<id>.png (gardés dans le dépôt) ;
- atlas : client/assets/icones/actions.webp + actions.json {"taille": [W, H], "cadres": {id: [x, y, w, h]}} ;
- planche contact : tools/blender/icones_actions/planche.png (sur un bouton de la barre, taille réelle et ×2).

La fiole de cendre (fiole.png) n'a pas encore de scène ici : son rendu maître est celui de la potion, philtre rouge
repeint en gris de cendre (lot 6b, sans Blender sous la main). atlas() la reprend comme les autres ; à refaire en
vraie scène (verre fumé, cendre en suspension) au prochain passage dans Blender.
"""
import json
import math
import os
import random
import sys

import bpy  # noqa: I001 (bpy avant bmesh)
import bmesh
from mathutils import Matrix, Vector
from mathutils import noise as mnoise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import icones as I  # noqa: E402  (base de scène, matériaux et objets du sac)
from maisons_lib import _NT  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(HERE, 'icones_actions')
OUT = os.path.join(ROOT, 'client', 'assets', 'icones')
T = 128          # côté d'une icône, en pixels
MARGE = 0.05     # marge autour de l'objet, en fraction du côté
SUR = 3          # sur-échantillonnage du rendu avant réduction
SAMPLES = 96


# ------------------------------------------------------------------ outils

def pencher(deg):
    """Tourne toute la scène autour de l'axe de visée (Y) : deg > 0 couche le haut vers la droite."""
    r = Matrix.Rotation(math.radians(deg), 4, 'Y')
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.parent is None:
            o.matrix_world = r @ o.matrix_world


def bloc(name, c, taille, mat, biseau=0.06, rot=(0, 0, 0)):
    """Pavé aux arêtes arrondies (doigt, paume, phalange)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = taille
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    md = ob.modifiers.new('biseau', 'BEVEL')
    md.width, md.segments, md.limit_method = biseau, 4, 'NONE'
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def boule(name, c, r, mat, sx=1.0, sy=1.0, sz=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=r, location=c)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (sx, sy, sz)
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def capsule(name, a, b, r, mat, r1=None, n=12):
    """Doigt : tube arrondi d'un point à un autre (bouts en demi-sphères)."""
    r1 = r if r1 is None else r1
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    u = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized()
    v = d.cross(u).normalized()
    rings = []
    for k in range(5):  # calotte du bout a
        t = -math.cos(math.pi / 2 * k / 4)
        rr = r * math.sin(math.pi / 2 * k / 4) + 1e-4
        rings.append(I.ring(a + d * (t * r), rr, rr, n, 0, u, v))
    for k in range(5):  # calotte du bout b
        t = math.sin(math.pi / 2 * k / 4)
        rr = r1 * math.cos(math.pi / 2 * k / 4) + 1e-4
        rings.append(I.ring(b + d * (t * r1), rr, rr, n, 0, u, v))
    return I.loft(name, rings, mat)


def mat_lueur(name, stops, force=6.0, axe=2, lo=0.0, hi=1.0, bruit=0.0):
    """Matière qui éclaire (feu, lumière, magie) : couleur et force le long d'un axe local (stops : (pos, couleur))."""
    t = _NT(name)
    s = t.sep()
    f = t.math('DIVIDE', t.math('SUBTRACT', s.outputs[axe], lo), hi - lo)
    if bruit:
        f = t.math('ADD', f, t.math('MULTIPLY', t.math('SUBTRACT', t.noise(None, 6.0, 3.0).outputs[0], 0.5), bruit))
    col = t.ramp(f, stops)
    em = t.n('ShaderNodeEmission')
    t.link(col, em.inputs['Color'])
    em.inputs['Strength'].default_value = force
    out = t.nt.nodes['Material Output']
    t.link(em.outputs[0], out.inputs['Surface'])
    return t.m


def flamme(name, base, haut, r, mat, seed=1, langues=0.25, n=24, k=26):
    """Flamme en goutte, de base vers haut : ronde en bas, effilée et ondulée en haut (langues de feu)."""
    base, haut = Vector(base), Vector(haut)
    d = haut - base
    L = d.length
    d.normalize()
    u = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized()
    v = d.cross(u).normalized()
    rings = []
    for i in range(k + 1):
        t = i / k
        rr = r * (math.sin(math.pi * min(1.0, t / 0.3) / 2) if t < 0.3 else (1 - (t - 0.3) / 0.7) ** 1.35) + 0.002
        c = base + d * (L * t) + u * (r * 0.35 * math.sin(t * 7 + seed) * t)
        pts = []
        for j in range(n):
            a = 2 * math.pi * j / n
            w = 1 + langues * t * mnoise.noise(Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, t * 3 + seed)))
            pts.append(c + u * (rr * w * math.cos(a)) + v * (rr * 0.8 * w * math.sin(a)))
        rings.append(pts)
    return I.loft(name, rings, mat)


# ------------------------------------------------------------------ mains

def mat_peau(name='peau'):
    return I.mat_mat(name, (0.46, 0.31, 0.22), 0.2, 6.0, 0.6, relief=0.15, fin=80.0, ao=0.7, aretes=0.15)


def main_ouverte(peau, ecart=1.0):
    """Main droite ouverte, paume face à la caméra, doigts vers le haut (+Z), pouce à gauche."""
    bloc('paume', (0, 0, 0.0), (0.62, 0.2, 0.66), peau, 0.09)
    doigts = [(-0.225, 0.5, 0.1), (-0.075, 0.58, 0.104), (0.075, 0.55, 0.1), (0.225, 0.43, 0.09)]
    for i, (x, L, r) in enumerate(doigts):
        a = (x * 0.9, 0, 0.3)
        b = (x * (1 + 0.6 * ecart), -0.04 * ecart, 0.3 + L)
        capsule(f'doigt{i}', a, b, r, peau, r * 0.85)
    capsule('pouce', (-0.26, -0.02, -0.12), (-0.58 - 0.1 * ecart, -0.08, 0.22), 0.11, peau, 0.095)
    I.cyl('poignet', -0.75, -0.25, 0.26, peau, r1=0.28, n=20)


def poing(mat, cuff_mat=None):
    """Poing serré vu de face : phalanges repliées vers la caméra, pouce en travers, poignet en bas."""
    bloc('dos', (0, 0.08, 0.05), (0.78, 0.42, 0.66), mat, 0.12)
    xs = [-0.27, -0.09, 0.09, 0.27]
    hs = [0.0, 0.04, 0.02, -0.03]
    for i, (x, h) in enumerate(zip(xs, hs)):
        bloc(f'phalange{i}', (x, -0.2, 0.17 + h), (0.17, 0.3, 0.34), mat, 0.07)
        bloc(f'bout{i}', (x, -0.2, -0.08 + h * 0.5), (0.155, 0.24, 0.16), mat, 0.06)
    bloc('pouce', (-0.08, -0.37, -0.13), (0.5, 0.16, 0.15), mat, 0.07, rot=(0, math.radians(-12), 0))
    I.cyl('poignet', -0.7, -0.25, 0.3, cuff_mat or mat, r1=0.32, n=24)


# ------------------------------------------------------------------ actions

def tir_arc():
    """L'arc court du sac, une flèche encochée qui part vers le haut à droite."""
    I.arc(1.5, 0.3, 0.05, 1.7)  # branches épaissies : lisible à la taille d'un bouton
    frene = I.mat_bois('fleche', base=(0.46, 0.33, 0.18), clair=(0.66, 0.50, 0.30))
    fer = I.mat_lame('pointe')
    plume = I.mat_plat('plume', (0.72, 0.68, 0.60), 0.9)
    y = -0.07
    I.tube('fut', [Vector((0.16, y, 0.02)), Vector((-1.3, y, 0.02))], 0.028, frene, n=8)
    I.loft('pointe', [I.ring(Vector((-1.28, y, 0.02)), 0.034, 0.034, 4, math.pi / 4, Vector((0, 0, 1)), Vector((0, 1, 0))),
                      I.ring(Vector((-1.36, y, 0.02)), 0.085, 0.03, 4, math.pi / 4, Vector((0, 0, 1)), Vector((0, 1, 0))),
                      I.ring(Vector((-1.6, y, 0.02)), 0.002, 0.002, 4, math.pi / 4, Vector((0, 0, 1)), Vector((0, 1, 0)))], fer, smooth=False)
    for k in range(3):  # trois pennes autour du fût, près de l'encoche
        o = I.plaque('penne', [(0.0, 0.0), (0.36, 0.0), (0.33, 0.11), (0.06, 0.12)], lambda x, z: 0.004, plume, (0.18, 0.05))
        o.rotation_euler = (math.radians(90 + 120 * k), 0, 0)
        o.location = (-0.08, y, 0.02)
    pencher(135)
    return {'az': 4, 'el': 8}


def tir_arbalete():
    """L'arbalète légère du sac, un carreau posé dans la rainure, pointe en haut à droite."""
    I.arbalete_legere()
    noyer = I.mat_bois('carreau', base=(0.42, 0.30, 0.17), clair=(0.62, 0.47, 0.29))
    fer = I.mat_lame('fer_carreau')
    cuir = I.mat_cuir('ailette', (0.25, 0.16, 0.09), bandes=6.0)
    y = -0.1
    I.tube('fut', [Vector((0, y, 1.45)), Vector((0, y, 2.55))], 0.032, noyer, n=8)
    I.loft('fer', [I.ring(Vector((0, y, 2.53)), 0.045, 0.045, 4, math.pi / 4), I.ring(Vector((0, y, 2.62)), 0.07, 0.07, 4, math.pi / 4),
                   I.ring(Vector((0, y, 2.86)), 0.002, 0.002, 4, math.pi / 4)], fer, smooth=False)
    for sx in (-1, 1):
        o = I.plaque('ailette', [(0, 1.47), (0.075 * sx, 1.5), (0.065 * sx, 1.66), (0, 1.68)], lambda x, z: 0.004, cuir, (0.03 * sx, 1.57))
        o.location.y = y
    pencher(45)
    return {'az': 10, 'el': 14}


def potion():
    """La fiole de potion du sac, telle quelle."""
    return I.potion_soins()


def second_souffle():
    """Cœur de grenat, lumière rouge au fond de la pierre, serti d'un cercle de bronze."""
    rouge = I.mat_liquide('grenat', (0.26, 0.012, 0.018), 0.8)
    b = rouge.node_tree.nodes['Principled BSDF']
    b.inputs['Coat Weight'].default_value = 0.8
    b.inputs['Coat Roughness'].default_value = 0.15
    bronze = I.mat_bronze()
    cont = []
    for i in range(64):
        t = 2 * math.pi * i / 64
        x = 16 * math.sin(t) ** 3
        z = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        cont.append((x / 17, z / 17 + 0.05))
    K = 14
    bm = bmesh.new()
    cx, cz = 0.0, 0.1
    couches = []
    for sgn in (-1, 1):
        rings = []
        for k in range(1, K + 1):
            f = k / K
            e = 0.32 * math.sqrt(max(0.0, 1 - f ** 2.2)) + 0.03
            rings.append([bm.verts.new((cx + (x - cx) * f, -sgn * e, cz + (z - cz) * f)) for x, z in cont])
        c = bm.verts.new((cx, -sgn * 0.35, cz))
        N = len(cont)
        for i in range(N):
            fc = (c, rings[0][i], rings[0][(i + 1) % N])
            bm.faces.new(fc if sgn > 0 else fc[::-1])
        for a, bb in zip(rings, rings[1:]):
            for i in range(N):
                fc = (a[i], bb[i], bb[(i + 1) % N], a[(i + 1) % N])
                bm.faces.new(fc if sgn > 0 else fc[::-1])
        couches.append(rings[-1])
    for i in range(len(cont)):
        a, bb = couches
        bm.faces.new((a[i], a[(i + 1) % len(cont)], bb[(i + 1) % len(cont)], bb[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    I.mesh('coeur', bm, [rouge], True, (('SUBSURF', {'levels': 1, 'render_levels': 2}),))
    I.tube('serti', [Vector((x * 1.0, 0, z)) for x, z in cont], 0.055, bronze, n=8, ferme=True)
    for x, z in cont[::8]:
        boule('griffe', (x * 1.02, -0.07, z), 0.065, bronze)
    return {'az': 8, 'el': 10}


def fougue():
    """Gantelet de fer serré, braises qui s'en échappent : l'élan d'un second effort."""
    fer = I.mat_fer_forge('gantelet')
    cuir = I.mat_cuir('manchette', (0.14, 0.085, 0.05), bandes=14.0)
    poing(fer, cuir)
    braise = mat_lueur('braise', [(0.0, (1.0, 0.35, 0.05)), (1.0, (1.0, 0.75, 0.3))], 9.0, lo=-1.0, hi=1.2)
    rnd = random.Random(5)
    for i in range(14):
        a = rnd.uniform(-0.3, 2.6)
        d = rnd.uniform(0.58, 0.78)
        boule('braise', (math.cos(a) * d, -0.45, 0.1 + math.sin(a) * d * 0.8), rnd.uniform(0.022, 0.045), braise)
    # la braise rougeoie sur le fer : une lumière orange devant le poing
    lp = bpy.data.objects.new('rougeoi', bpy.data.lights.new('rougeoi', 'POINT'))
    lp.data.energy, lp.data.color, lp.data.shadow_soft_size = 60.0, (1.0, 0.42, 0.1), 0.3
    lp.location = (0.55, -0.9, 0.55)
    bpy.context.scene.collection.objects.link(lp)
    pencher(-10)
    return {'az': 10, 'el': 8}


def poing_nu():
    """Poing serré, bandé de toile : l'attaque à mains nues."""
    peau = mat_peau()
    toile = I.mat_mat('bande', (0.48, 0.42, 0.32), 0.25, 14.0, 0.95, relief=0.4, fin=120.0)
    poing(peau, toile)
    for k in range(3):
        I.torus('bandage', Vector((0, 0.05, -0.32 - 0.1 * k)), 0.32, 0.035, toile, n=24, m=6)
    pencher(-10)
    return {'az': 10, 'el': 8}


def trait_de_feu():
    """Un trait de feu qui file vers le haut à droite : tête blanche, queue rouge, étincelles."""
    m = mat_lueur('trait', [(0.0, (0.55, 0.06, 0.01)), (0.55, (1.0, 0.36, 0.05)), (0.85, (1.0, 0.75, 0.3)), (1.0, (1.0, 0.95, 0.8))],
                  7.0, lo=-1.4, hi=0.45, bruit=0.15)
    flamme('tete', (0, 0, 0.45), (0, 0, -1.4), 0.3, m, seed=2, langues=0.45)
    coeur = mat_lueur('coeur', [(0.0, (1.0, 0.9, 0.6)), (1.0, (1.0, 1.0, 0.95))], 14.0)
    boule('coeur', (0, -0.05, 0.12), 0.17, coeur, sz=1.2)
    rnd = random.Random(3)
    for i in range(9):
        z = rnd.uniform(-1.5, -0.2)
        boule('etincelle', (rnd.uniform(-0.35, 0.35), -0.1, z), rnd.uniform(0.015, 0.035), m)
    pencher(-135)
    return {'az': 0, 'el': 0}


def flamme_sacree():
    """Flamme pâle et droite sur une lampe de bronze : la lumière qui juge les morts."""
    bronze = I.mat_bronze()
    prof = [(0.0, 0.0), (0.02, 0.2), (0.06, 0.34), (0.16, 0.42), (0.2, 0.44), (0.22, 0.41), (0.2, 0.3)]
    I.loft('lampe', [I.ring(Vector((0, 0, z)), r, r * 0.95, 40) for z, r in prof], bronze, cap=False,
           mods=(('SOLIDIFY', {'thickness': 0.025}),))
    I.cyl('pied', -0.22, 0.02, 0.07, bronze, r1=0.05, n=16)
    I.cyl('socle', -0.3, -0.2, 0.26, bronze, r1=0.2, n=32)
    m = mat_lueur('flamme_pale', [(0.0, (1.0, 0.72, 0.3)), (0.35, (1.0, 0.9, 0.62)), (1.0, (1.0, 0.98, 0.9))], 9.0, lo=0.2, hi=1.6)
    flamme('flamme', (0, 0, 0.12), (0, 0, 1.55), 0.27, m, seed=5, langues=0.3)
    return {'az': 0, 'el': 12}


def projectile_magique():
    """Trois dards de lumière bleue qui filent ensemble, chacun suivi de sa traîne."""
    m = mat_lueur('dard', [(0.0, (0.25, 0.35, 1.0)), (1.0, (0.85, 0.9, 1.0))], 8.0, lo=-0.4, hi=0.5)
    tr = mat_lueur('traine', [(0.0, (0.1, 0.12, 0.6)), (1.0, (0.4, 0.5, 1.0))], 3.0, lo=-1.3, hi=-0.3)
    for i, (x, z) in enumerate(((-0.42, -0.25), (0.0, 0.2), (0.42, -0.12))):
        I.loft(f'dard{i}', [I.ring(Vector((x, 0, z - 0.4)), 0.004, 0.004, 6),
                            I.ring(Vector((x, 0, z + 0.2)), 0.085, 0.085, 6),
                            I.ring(Vector((x, 0, z + 0.5)), 0.003, 0.003, 6)], m, smooth=False)
        I.loft(f'traine{i}', [I.ring(Vector((x, 0.02, z - 1.25)), 0.004, 0.004, 10),
                              I.ring(Vector((x, 0.02, z - 0.35)), 0.05, 0.05, 10)], tr)
    pencher(45)
    return {'az': 0, 'el': 0}


def mains_brulantes():
    """Main ouverte d'où jaillit un éventail de feu, vers le haut à droite."""
    main_ouverte(mat_peau(), 1.2)
    m = mat_lueur('eventail', [(0.0, (1.0, 0.85, 0.45)), (0.4, (1.0, 0.45, 0.06)), (1.0, (0.6, 0.08, 0.02))], 7.0, lo=0.7, hi=2.9, bruit=0.2)
    # l'éventail : cône de flammes depuis le bout des doigts
    for i, a in enumerate((-34, -12, 10, 32)):
        r = math.radians(a)
        b = Vector((0.0, -0.1, 0.8))
        h = b + Vector((math.sin(r), 0, math.cos(r))) * 2.1
        flamme(f'langue{i}', b, h, 0.3, m, seed=i * 3 + 1, langues=0.5)
    pencher(30)
    return {'az': 0, 'el': 6}


def soins():
    """Main ouverte, paume vers le ciel, et la lumière dorée qui s'y pose."""
    main_ouverte(mat_peau(), 0.6)
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH':
            o.matrix_world = Matrix.Rotation(math.radians(-70), 4, 'X') @ o.matrix_world
    lum = mat_lueur('lumiere', [(0.0, (1.0, 0.82, 0.45)), (1.0, (1.0, 0.97, 0.85))], 10.0, lo=0.4, hi=1.2)
    boule('lumiere', (0, -0.25, 0.7), 0.24, lum)
    rnd = random.Random(8)
    for i in range(10):
        a = rnd.uniform(0, 2 * math.pi)
        d = rnd.uniform(0.32, 0.55)
        boule('grain', (math.cos(a) * d, -0.35, 0.7 + math.sin(a) * d * 0.9), rnd.uniform(0.015, 0.03), lum)
    return {'az': 0, 'el': 10}


def fracassement():
    """La cloche fêlée du Glas et l'onde de tonnerre qui en part."""
    vdg = I.mat_vertdegris()
    bronze = I.mat_bronze()
    prof = [(0.0, 0.62), (0.05, 0.63), (0.1, 0.56), (0.32, 0.46), (0.62, 0.39), (0.86, 0.34), (0.96, 0.24), (1.0, 0.0)]
    I.loft('cloche', [I.ring(Vector((0, 0, z)), r, r, 48) for z, r in prof], vdg, cap=False,
           mods=(('SOLIDIFY', {'thickness': 0.04}),))
    I.torus('levre', Vector((0, 0, 0.03)), 0.62, 0.035, bronze, n=48, m=8)
    I.torus('anse', Vector((0, 0, 1.1)), 0.12, 0.04, bronze, axis='y', n=28, m=10)
    # fêlure : un sillon sombre qui descend de la lèvre
    noir = I.mat_plat('felure', (0.01, 0.008, 0.006), 0.9)
    pts, rnd = [], random.Random(4)
    for i in range(9):
        z = 0.02 + 0.07 * i
        r = 0.63 - 0.27 * (z / 0.62) ** 1.2
        a = math.radians(-100 + rnd.uniform(-5, 5) + i * 1.5)
        pts.append(Vector((r * math.cos(a) * 1.02, r * math.sin(a) * 1.02, z)))
    I.tube('felure', pts, 0.013, noir, n=6)
    onde = mat_lueur('onde', [(0.0, (0.5, 0.65, 1.0)), (1.0, (0.85, 0.92, 1.0))], 5.0, lo=-0.2, hi=0.6)
    for R, z, e in ((0.76, 0.05, 0.024), (0.9, -0.02, 0.018)):
        ob = I.torus('onde', Vector((0, 0, z)), R, e, onde, n=64, m=6)
        ob.scale.y = 0.35
    return {'az': 0, 'el': 14}


ACTIONS = {
    # couleur du halo des sorts (None : pas de halo)
    'tir_arc': (tir_arc, None),
    'tir_arbalete': (tir_arbalete, None),
    'potion': (potion, None),
    'second_souffle': (second_souffle, (0.9, 0.15, 0.1)),
    'fougue': (fougue, (1.0, 0.45, 0.1)),
    'poing': (poing_nu, None),
    'trait_de_feu': (trait_de_feu, (1.0, 0.4, 0.08)),
    'flamme_sacree': (flamme_sacree, (1.0, 0.85, 0.5)),
    'projectile_magique': (projectile_magique, (0.35, 0.45, 1.0)),
    'mains_brulantes': (mains_brulantes, (1.0, 0.4, 0.08)),
    'soins': (soins, (1.0, 0.85, 0.45)),
    'fracassement': (fracassement, (0.5, 0.65, 1.0)),
}


# ------------------------------------------------------------------ rendu, atlas, planche

def loger(src, halo):
    """Rogne au plus près, loge sans déformation dans un carré T × T, étalonne comme les objets, ajoute le halo."""
    from PIL import Image, ImageFilter
    im = Image.open(src).convert('RGBA')
    im = im.crop(im.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox())
    m = round(MARGE * T)
    s = min((T - 2 * m) / im.width, (T - 2 * m) / im.height)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    im = I.etalonner(im, desat=0.15 if halo else 0.3)
    if not halo:  # le fond d'un bouton de la barre est plus sombre que la case du sac : un cran plus clair
        from PIL import ImageEnhance
        r, g, b, a = im.split()
        rgb = ImageEnhance.Brightness(Image.merge('RGB', (r, g, b))).enhance(1.35)
        im = Image.merge('RGBA', (*rgb.split(), a))
    im = im.filter(ImageFilter.UnsharpMask(radius=0.8, percent=35, threshold=2))
    out = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    pos = ((T - im.width) // 2, (T - im.height) // 2)
    if halo:
        # halo : les parties lumineuses (luminance haute), floutées, de la couleur du sort, sous l'objet
        lum = Image.new('L', (T, T), 0)
        lum.paste(im.convert('L').point(lambda v: 255 if v > 150 else 0), pos, im.split()[3])
        lum = lum.filter(ImageFilter.GaussianBlur(T * 0.06)).point(lambda v: min(255, int(v * 1.6)))
        h = Image.new('RGBA', (T, T), tuple(int(255 * c) for c in halo) + (0,))
        h.putalpha(lum.point(lambda v: int(v * 0.75)))
        out.alpha_composite(h)
    top = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    top.alpha_composite(im, pos)
    out.alpha_composite(top)
    return out


def rendre(aid, samples):
    fn, halo = ACTIONS[aid]
    I.scene(samples)
    opts = fn()
    cam, R, U, B = I.camera_et_lumieres(opts['az'], opts['el'], opts.get('rasant', False))
    # liseré chaud venu de derrière en haut à droite : détache l'objet du fond sombre et rond du bouton
    I.sun('rehaut', 0.5 * R + 0.7 * U - 0.8 * B, 1.6, (1.0, 0.86, 0.66), 12)
    I.cadrer(cam, R, U, B, T * SUR)
    os.makedirs(SRC, exist_ok=True)
    tmp = os.path.join(SRC, f'{aid}.brut.png')
    bpy.context.scene.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    loger(tmp, halo).save(os.path.join(SRC, f'{aid}.png'), optimize=True)
    os.remove(tmp)


def atlas(colonnes=6, pad=2, qualite=84):
    from PIL import Image
    ims = {f[:-4]: Image.open(os.path.join(SRC, f)).convert('RGBA') for f in sorted(os.listdir(SRC))
           if f.endswith('.png') and f != 'planche.png' and not f.endswith('.brut.png')}
    cadres = {}
    for i, k in enumerate(sorted(ims)):
        cadres[k] = [pad + (i % colonnes) * (T + pad), pad + (i // colonnes) * (T + pad), T, T]
    W = pad + min(colonnes, len(ims)) * (T + pad)
    H = pad + ((len(ims) + colonnes - 1) // colonnes) * (T + pad)
    at = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for k, (x, y, _, _) in cadres.items():
        at.alpha_composite(ims[k], (x, y))
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'actions.webp')
    at.save(path, 'WEBP', quality=qualite, method=6, alpha_quality=85)
    with open(os.path.join(OUT, 'actions.json'), 'w') as f:
        json.dump({'taille': [W, H], 'cadres': cadres}, f, separators=(',', ':'))
        f.write('\n')
    print(f'atlas {W}×{H}, {len(cadres)} icônes, {os.path.getsize(path)} octets', flush=True)
    return path, cadres


def planche(path_atlas, cadres):
    """Chaque icône (relue dans l'atlas WebP) sur un bouton de la barre : taille réelle (66 px, face 78 %) et ×2."""
    from PIL import Image, ImageDraw
    at = Image.open(path_atlas).convert('RGBA')

    def bouton(d):
        im = Image.new('RGBA', (d, d), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im)
        dr.ellipse([0, 0, d - 1, d - 1], fill=(150, 112, 52, 255))   # cercle de laiton
        k = max(2, round(d * 0.06))
        dr.ellipse([k, k, d - 1 - k, d - 1 - k], fill=(26, 20, 15, 255))   # fond sombre
        dr.ellipse([d * 0.25, d * 0.12, d * 0.75, d * 0.55], fill=(44, 36, 29, 255))
        return im

    tuiles = []
    for k, (x, y, w, h) in sorted(cadres.items()):
        ico = at.crop((x, y, x + w, y + h))
        paire = []
        for d in (66, 132):
            b = bouton(d)
            f = round(d * 0.78)
            b.alpha_composite(ico.resize((f, f), Image.LANCZOS), ((d - f) // 2, (d - f) // 2))
            paire.append(b)
        tuiles.append(paire)
    W = 16 + len(tuiles) * (66 + 132 + 24)
    W = min(W, 16 + 4 * (66 + 132 + 24))
    lignes = [tuiles[i:i + 4] for i in range(0, len(tuiles), 4)]
    H = 8 + len(lignes) * (132 + 12)
    out = Image.new('RGBA', (W, H), (12, 9, 7, 255))
    for j, li in enumerate(lignes):
        for i, (a, b) in enumerate(li):
            x0 = 8 + i * (66 + 132 + 24)
            y0 = 8 + j * (132 + 12)
            out.alpha_composite(a, (x0, y0 + 33))
            out.alpha_composite(b, (x0 + 66 + 8, y0))
    p = os.path.join(SRC, 'planche.png')
    out.save(p)
    print('planche', p, flush=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = 24 if '--rapide' in args else SAMPLES
    seul = '--atlas-seul' in args
    ids = [a for a in args if not a.startswith('--')] or list(ACTIONS)
    if not seul:
        for aid in ids:
            if aid not in ACTIONS:
                sys.exit(f'action inconnue : {aid} (connues : {", ".join(ACTIONS)})')
            rendre(aid, samples)
            print('OK', aid, flush=True)
    planche(*atlas())
