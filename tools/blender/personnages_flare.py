"""PNJ et habitants prérendus construits sur les corps, l'armature et les animations 3D de Flare.

Œuvres dérivées de Flare (art_src/, CC-BY-SA 3.0) : voir LICENSE-ASSETS.md. Les fichiers .blend sont
récupérés par un clone partiel dans ~/.cache/brumeval-flare (hors du dépôt), cf. personnages_lib.ensure_flare.

Chaque personnage : corps Flare (homme ou femme) + vêtements et objets modélisés ici (personnages_lib),
retouches de pose (dos voûté, proportions d'enfant, carrure), puis planche 8 directions × 16 poses
(4 attente, 8 course, 4 frappe) aux conventions de scripts/prerendu-atlas.py (ancre aux pieds, hauteur,
luminosité, 256 couleurs) pour remplacer les planches recolorées sans toucher au code du jeu.

Usage : /home/user/blender-venv/bin/python tools/blender/personnages_flare.py [clé ...] [--test] [--sortie DOSSIER]
  sans clé : tous les personnages ; --test : 3 directions × 5 poses, dans le dossier de sortie (sans meta.json).
Un personnage par processus (Blender repart d'une scène vide) : le script se relance lui-même pour chaque clé.
"""
import json
import math
import os
import subprocess
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import personnages_lib as pl  # noqa: E402
from personnages_lib import box, cyl, material, mesh_obj, rot, sphere  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'client/assets/prerendu'


# ------------------------------------------------------------------ éléments communs

def head_box(rig):
    """Boîte englobante (repos) des sommets de la tête : (min, max, centre)."""
    rest = rig.rest_coords()
    pts = [c for c, w in zip(rest, rig.weights()) if w.get('Head', 0) > 0.8]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi, (lo + hi) / 2


def bone_head(rig, name):
    return rig.bones_rest[name].translation.copy()


def bone_tail(rig, name):
    b = rig.arm.data.bones[name]
    return rig.arm.matrix_world @ b.tail_local


def cuff(rig, name, mat, bone, t=0.5, r=0.06, length=0.05):
    """Manche retroussée : bourrelet de tissu autour d'un os, à la fraction t de sa longueur."""
    a, b = bone_head(rig, bone), bone_tail(rig, bone)
    p = a.lerp(b, t)
    d = (b - a).normalized()
    o = mesh_obj(name, mat, lambda bm: cyl(bm, p - d * length / 2, p + d * length / 2, r, r * 1.05, segs=10))
    return rig.attach(o, bone)


def boots(rig, mat, top=0.33, offset=0.018):
    return rig.shell('bottes', mat, ['Foot.Left', 'Foot.Right', 'Toes.Left', 'Toes.Right', 'Shin.Left', 'Shin.Right'],
                     offset=offset, zmax=top, thresh=0.4)


def trousers(rig, mat, zmin=0.2, offset=0.012):
    return rig.shell('braies', mat, ['Thigh.Left', 'Thigh.Right', 'Shin.Left', 'Shin.Right', 'Hip'],
                     offset=offset, zmin=zmin, zmax=1.12, thresh=0.5)


def shirt(rig, mat, sleeve='upper', zmin=0.9, offset=0.012, elbow_t=0.5):
    """Chemise : torse + manches (upper : jusqu'à mi-bras, elbow : au coude, full : jusqu'au poignet)."""
    groups = ['Back', 'Hip', 'Upperarm.Left', 'Upperarm.Right']
    if sleeve == 'full':
        groups += ['Forearm.Left', 'Forearm.Right']
    xlim = {'upper': 0.173 + (0.471 - 0.173) * elbow_t, 'elbow': 0.49, 'full': 0.74, 'none': 0.2}[sleeve]
    if rig.sex == 'female':
        xlim *= 0.92
    return rig.shell('chemise', mat, groups, offset=offset, zmin=zmin, thresh=0.5, keep=lambda c: abs(c.x) < xlim)


def hood(rig, name, mat, scale=1.0, peak=0.06, open_face=True, cape=None):
    """Capuche : coque ovale autour de la tête, ouverte devant (visage), pointe en arrière ; attachée à la tête."""
    lo, hi, c = head_box(rig)
    rx, ry, rz = (hi.x - lo.x) / 2 + 0.035, (hi.y - lo.y) / 2 + 0.035, (hi.z - lo.z) / 2 + 0.03

    def build(bm):
        vs = sphere(bm, (c.x, c.y + 0.012, c.z + 0.01), 1.0, (rx * scale, ry * scale, rz * scale), segs=16, rings=10)
        import bmesh
        kill = []
        for f in {f for v in vs for f in v.link_faces}:
            fc = f.calc_center_median()
            if open_face and fc.y < c.y - ry * 0.35 and fc.z < c.z + rz * 0.45 and fc.z > c.z - rz * 0.75:
                kill.append(f)
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        for v in bm.verts:   # pointe : le haut de l'arrière s'étire
            if v.co.y > c.y and v.co.z > c.z:
                k = ((v.co.y - c.y) / ry) * ((v.co.z - c.z) / rz)
                v.co.y += peak * k
                v.co.z += peak * 0.5 * k
            if v.co.z < c.z - rz * 0.6:   # le bas s'évase sur les épaules
                v.co.x *= 1.25
                v.co.y = c.y + (v.co.y - c.y) * 1.2
    o = mesh_obj(name, mat, build)
    sol = o.modifiers.new('epaisseur', 'SOLIDIFY')
    sol.thickness = 0.015
    sub = o.modifiers.new('lisse', 'SUBSURF')
    sub.levels = sub.render_levels = 1
    return rig.attach(o, 'Head')


# ------------------------------------------------------------------ personnages

def garin(rig):
    """Garin le forgeron : grand tablier de cuir épais, manches retroussées, avant-bras nus et épais,
    braies sombres, bottes, barbe courte, lourd marteau de forge."""
    lin = material('chemise', '7d7a6c', rough=0.95, var=0.12)
    cuir = material('tablier', '4a2e1c', rough=0.65, var=0.3, scale=4, fine=30, bump=0.5)
    braies = material('braies', '3b3630', rough=0.95)
    bottes = material('bottes', '2a1d15', rough=0.6, var=0.2)
    bois = material('manche', '6e4a2c', rough=0.7, var=0.3, waves=6)
    fer = material('fer', '58575a', rough=0.45, metal=0.85, var=0.25, scale=10)
    barbe = material('barbe', '2b1e16', rough=0.9, var=0.2, fine=150, bump=0.6)
    shirt(rig, lin, 'upper', elbow_t=0.62, offset=0.016)
    for s in ('Left', 'Right'):
        cuff(rig, 'revers.' + s, lin, 'Upperarm.' + s, t=0.62, r=0.068, length=0.07)
    trousers(rig, braies)
    boots(rig, bottes, top=0.36, offset=0.02)

    def apron_w(v, t):
        if v.z > 1.18:
            return {'Back': 1.0}
        if v.z > 1.0:
            k = (1.18 - v.z) / 0.18
            return {'Back': 1 - k, 'Hip': k}
        k = 0.6 * min(1, (1.0 - v.z) / 0.45)
        side = max(-1, min(1, v.x / 0.2))
        return {'Hip': 1 - k, 'Thigh.Left': k * (0.5 + 0.5 * side), 'Thigh.Right': k * (0.5 - 0.5 * side)}
    rig.skirt('tablier', cuir, 1.47, 0.42, 0.2, 0.25, center=(0, 0.03), arc=(-95, 95), segs=20, rows=12,
              front_flat=0.25, flare_front=0.02, weights=apron_w)
    # Lanière du tablier autour du cou.
    lo, hi, c = head_box(rig)
    neck = mesh_obj('laniere', cuir, lambda bm: cyl(bm, (0, 0.02, 1.5), (0, 0.02, 1.56), 0.1, 0.085, segs=12, cap=False))
    rig.attach(neck, 'Back')
    # Barbe courte : demi-ovoïde sous le visage.
    rig.attach(mesh_obj('barbe', barbe, lambda bm: sphere(bm, (c.x, lo.y + 0.045, lo.z + 0.06), 1.0,
                                                          (0.075, 0.05, 0.065), segs=12, rings=8)), 'Head')

    def hammer(bm):
        cyl(bm, (0, 0, -0.16), (0, 0, 0.36), 0.018, 0.022, segs=8, mat=0)
        box(bm, (0.02, 0, 0.4), (0.22, 0.11, 0.11), mat=1)       # tête de marteau (frappe vers +X)
        box(bm, (0.14, 0, 0.4), (0.035, 0.13, 0.13), mat=1)          # table de frappe
    rig.hold(mesh_obj('marteau', [bois, fer], hammer), 'R')
    # Carrure : torse et bras plus épais (échelle des os sur leurs axes transversaux).
    rig.scales['Back'] = (1.1, 1.0, 1.12)
    rig.scales['Head'] = (0.93, 0.95, 0.93)
    rig.scales['Upperarm.Left'] = rig.scales['Upperarm.Right'] = (1.0, 1.0, 1.0)
    for s in ('Left', 'Right'):
        rig.scales['Forearm.' + s] = (1.18, 1.0, 1.18)


def lantern(rig, name, bone, glow='ffb860', strength=6.0, light=4.0, point=(0.0, 0.12, 0.0), size=1.0):
    """Lanterne à bougie suspendue à la main : cage de fer, verre ambré lumineux, petite lumière qui
    n'éclaire que le personnage (elle se voit sur le vêtement)."""
    fer = material('cage', '2c2a28', rough=0.5, metal=0.8)
    verre = material('verre', glow, rough=0.3, emission=glow, strength=strength, var=0.05, bump=0)
    k = size

    def build(bm):
        cyl(bm, (0, 0, -0.01 * k), (0, 0, -0.035 * k), 0.012 * k, segs=6, mat=0)          # anneau
        box(bm, (0, 0, -0.05 * k), (0.085 * k, 0.085 * k, 0.018 * k), mat=0)                # chapeau
        box(bm, (0, 0, -0.105 * k), (0.07 * k, 0.07 * k, 0.09 * k), mat=1)                  # verre
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(bm, (sx * 0.037 * k, sy * 0.037 * k, -0.105 * k), (0.012 * k, 0.012 * k, 0.095 * k), mat=0)
        box(bm, (0, 0, -0.158 * k), (0.085 * k, 0.085 * k, 0.018 * k), mat=0)              # socle
    o = mesh_obj(name, [fer, verre], build)
    rig.hang(o, bone, point)
    if light:
        lo = bpy.data.objects.new(name + '_lumiere', bpy.data.lights.new(name + '_lumiere', 'POINT'))
        lo.data.energy = light
        lo.data.color = (1.0, 0.72, 0.4)
        lo.data.shadow_soft_size = 0.05
        lo.light_linking.receiver_collection = rig.coll
        bpy.context.scene.collection.objects.link(lo)
        rig.hanging.append((lo, bone, Vector(point)))
    return o


def bertil(rig):
    """Vieux Bertil, fossoyeur : dos voûté (retouche des os), capuchon de bure, longue cotte couleur de terre
    serrée d'une corde, braies, bottes crottées, pelle de bois ferrée."""
    bure = material('capuchon', '54453a', rough=0.95, var=0.2, fine=80, bump=0.35)
    cotte = material('cotte', '6b6352', rough=0.95, var=0.18, fine=70, bump=0.3)
    braies = material('braies', '3e3830', rough=0.95)
    bottes = material('bottes', '2e241b', rough=0.75, var=0.35, scale=3)
    corde = material('corde', '8a7652', rough=0.9)
    bois = material('manche', '6a5034', rough=0.75, var=0.3, waves=5)
    fer = material('fer', '4a4846', rough=0.6, metal=0.7, var=0.3, scale=8)
    shirt(rig, cotte, 'full', zmin=0.9, offset=0.02)
    trousers(rig, braies)
    boots(rig, bottes, top=0.3)
    rig.skirt('pans', cotte, 1.08, 0.5, 0.2, 0.25, segs=20, rows=8, legs=0.6)
    rig.attach(mesh_obj('ceinture', corde, lambda bm: cyl(bm, (0, 0.02, 1.04), (0, 0.02, 1.08), 0.205, segs=14, cap=False)), 'Hip')
    hood(rig, 'capuchon', bure, scale=1.08, peak=0.08)
    rig.attach(mesh_obj('pelerine', bure, lambda bm: cyl(bm, (0, 0.03, 1.36), (0, 0.03, 1.56), 0.29, 0.13, segs=16, cap=False)), 'Back')

    def shovel(bm):
        cyl(bm, (0, 0, -0.22), (0, 0, 0.62), 0.017, segs=8, mat=0)
        cyl(bm, (0, 0, -0.22), (0, 0, -0.26), 0.03, segs=8, mat=0)                         # poignée
        box(bm, (0, 0, 0.75), (0.17, 0.025, 0.25), mat=1)                                   # fer de pelle
        cyl(bm, (0, 0, 0.6), (0, 0, 0.66), 0.03, 0.02, segs=8, mat=1)                       # douille
    rig.hold(mesh_obj('pelle', [bois, fer], shovel), 'R', roll=math.radians(90))
    # Dos voûté : le haut du dos pivote vers l'avant, la hanche compense (jambes droites), la tête se relève.
    rig.tweaks['Back'] = lambda c: rig.bend('Back', 'X', 32, move=(0, -0.15, -0.05))
    rig.tweaks['Hip'] = lambda c: rig.bend('Hip', 'X', -32)
    rig.tweaks['Head'] = lambda c: rig.bend('Head', 'X', -22)
    for s in ('Left', 'Right'):
        rig.scales['Upperarm.' + s] = (0.92, 1.0, 0.92)


def melis(rig):
    """Mélis, l'enfant fantôme : proportions d'enfant obtenues par l'échelle des os (tête plus grosse,
    jambes et bras courts et fins), robe simple et pâle, pieds nus ; planche pâlie et bleuie au rendu."""
    robe = material('robe', 'c9c6bc', rough=0.95, var=0.1, fine=60, bump=0.2)
    shirt(rig, robe, 'upper', zmin=0.88, offset=0.014, elbow_t=0.45)
    rig.skirt('jupe', robe, 1.04, 0.3, 0.18, 0.235, segs=22, rows=9, legs=0.75)
    rig.scales['Head'] = (1.45, 1.42, 1.45)
    for s in ('Left', 'Right'):
        rig.scales['Thigh.' + s] = (0.82, 0.74, 0.82)
        rig.scales['Upperarm.' + s] = (0.8, 0.8, 0.8)
    rig.scales['Back'] = (0.86, 0.9, 0.86)


def fennec(rig):
    """Fennec, colporteur : chapeau à large bord, manteau de route ocre fendu devant, braies, bottes,
    hotte à armature de bois chargée d'un ballot et de casseroles, bâton de marche."""
    feutre = material('chapeau', '4d3a26', rough=0.9, var=0.2, fine=50, bump=0.3)
    manteau = material('manteau', '8a6234', rough=0.9, var=0.22, fine=60, bump=0.3)
    braies = material('braies', '403829', rough=0.95)
    bottes = material('bottes', '3a281a', rough=0.65, var=0.25)
    bois = material('bois', '6a4c30', rough=0.75, var=0.3, waves=5)
    toile = material('ballot', '6d6550', rough=0.95, var=0.25, scale=5, fine=40, bump=0.5)
    cuivre = material('casseroles', '8a5a34', rough=0.35, metal=0.9, var=0.2)
    shirt(rig, manteau, 'full', zmin=0.9, offset=0.022)
    trousers(rig, braies)
    boots(rig, bottes, top=0.36, offset=0.022)
    rig.skirt('pans', manteau, 1.08, 0.48, 0.21, 0.26, arc=(28, 332), segs=22, rows=8, legs=0.6)
    lo, hi, c = head_box(rig)

    def hat(bm):
        cyl(bm, (c.x, c.y, hi.z - 0.075), (c.x, c.y, hi.z - 0.06), 0.27, 0.25, segs=20, mat=0)    # bord
        cyl(bm, (c.x, c.y, hi.z - 0.07), (c.x, c.y, hi.z + 0.07), 0.12, 0.095, segs=16, mat=0)   # calotte
    rig.attach(mesh_obj('chapeau', feutre, hat), 'Head')

    def pack(bm):
        y0 = 0.27
        for sx in (-1, 1):
            cyl(bm, (sx * 0.15, y0, 0.95), (sx * 0.15, y0, 2.02), 0.018, segs=6, mat=0)          # montants
        for z in (1.0, 1.42, 1.95):
            cyl(bm, (-0.17, y0, z), (0.17, y0, z), 0.015, segs=6, mat=0)                         # traverses
        box(bm, (0, y0 + 0.05, 1.28), (0.3, 0.2, 0.42), mat=1)                                 # ballot
        sphere(bm, (0, y0 + 0.04, 1.62), 0.15, (1.0, 0.75, 0.8), mat=1)                        # couverture roulée
        cyl(bm, (-0.21, y0 + 0.04, 1.1), (-0.21, y0 + 0.04, 1.2), 0.07, 0.075, segs=12, mat=2)  # marmite
        cyl(bm, (0.2, y0 + 0.06, 1.38), (0.2, y0 + 0.06, 1.44), 0.075, segs=12, mat=2)        # poêle
        cyl(bm, (0.2, y0 + 0.06, 1.44), (0.2, y0 + 0.06, 1.62), 0.012, segs=6, mat=2)
        cyl(bm, (0.0, y0 + 0.17, 1.05), (0.0, y0 + 0.17, 1.13), 0.06, 0.055, segs=10, mat=2)   # gobelet
        for sx in (-1, 1):                                                                     # bretelles
            cyl(bm, (sx * 0.12, -0.13, 1.42), (sx * 0.12, y0, 1.58), 0.02, segs=6, mat=0)
    rig.attach(mesh_obj('hotte', [bois, toile, cuivre], pack), 'Back')

    def stick(bm):
        cyl(bm, (0, 0, -0.2), (0, 0, 1.05), 0.02, 0.017, segs=8, mat=0)
        sphere(bm, (0, 0, -0.22), 0.035, mat=0)
    rig.hold(mesh_obj('baton', bois, stick), 'R')


def aldegonde(rig):
    """Mère Aldegonde, prêtresse de la Veille : longue robe blanche à capuche jusqu'au sol, manches évasées,
    cordelière, lanterne à bougie (lumineuse) tenue dans la main gauche."""
    blanc = material('robe', 'd8d3c6', rough=0.9, var=0.08, fine=70, bump=0.25)
    gris = material('capuche', 'c8c2b2', rough=0.9, var=0.1, fine=70, bump=0.25)
    corde = material('cordeliere', '9c8458', rough=0.85)
    wide = lambda co: 0.016 + 0.07 * max(0.0, (abs(co.x) - 0.3) / 0.4)
    shirt(rig, blanc, 'full', zmin=0.86, offset=wide)
    rig.skirt('robe', blanc, 1.1, -0.01, 0.17, 0.31, segs=26, rows=12, legs=0.6, back_out=0.04)
    boots(rig, material('chaussons', '3a3028', rough=0.8), top=0.14)
    rig.attach(mesh_obj('cordeliere', corde, lambda bm: cyl(bm, (0, 0.02, 1.03), (0, 0.02, 1.06), 0.175, segs=14, cap=False)), 'Hip')
    hood(rig, 'capuche', gris, scale=1.12, peak=0.03)
    rig.attach(mesh_obj('camail', gris, lambda bm: cyl(bm, (0, 0.03, 1.3), (0, 0.03, 1.5), 0.27, 0.12, segs=16, cap=False)), 'Back')
    lantern(rig, 'lanterne', 'Hand.Left', strength=9.0, light=6.0, size=1.45, point=(0.0, 0.1, 0.0))


def garde(variant):
    tabards = {0: '6e2f26', 1: '3f4a3a', 2: '7a5a2e'}   # garance passée, vert-de-gris, ocre sale
    trousers_c = {0: '3a332c', 1: '4a4436', 2: '35302a'}

    def build(rig):
        """Garde du bourg : chapeau de fer (casque à large bord), haubert de mailles, tabard aux couleurs
        du bourg, ceinture, braies, bottes ; vraie lance dans la main droite, lanterne dans la gauche."""
        maille = material('mailles', '6a6a6a', rough=0.45, metal=0.85, var=0.2, scale=20, fine=220, bump=0.8)
        tabard = material('tabard', tabards[variant], rough=0.95, var=0.2, fine=60, bump=0.3)
        cuir = material('cuir', '33251a', rough=0.6, var=0.2)
        braies = material('braies', trousers_c[variant], rough=0.95)
        fer = material('fer', '5c5c5e', rough=0.4, metal=0.9, var=0.2, scale=8)
        bois = material('hampe', '5e4630', rough=0.75, var=0.3, waves=6)
        shirt(rig, maille, 'full', zmin=0.88, offset=0.018)
        trousers(rig, braies)
        boots(rig, cuir, top=0.38, offset=0.024)
        def tabard_w(v, t):   # haut sur le dos, bas partagé entre hanche et cuisses
            if v.z > 1.15:
                return {'Back': 1.0}
            if v.z > 1.0:
                k = (1.15 - v.z) / 0.15
                return {'Back': 1 - k, 'Hip': k}
            k = 0.6 * min(1, (1.0 - v.z) / 0.4)
            side = max(-1, min(1, v.x / 0.2))
            return {'Hip': 1 - k, 'Thigh.Left': k * (0.5 + 0.5 * side), 'Thigh.Right': k * (0.5 - 0.5 * side)}
        for nom, arc in (('tabard_devant', (-58, 58)), ('tabard_dos', (122, 238))):
            rig.skirt(nom, tabard, 1.5, 0.6, 0.2, 0.25, center=(0, 0.03), arc=arc, segs=24, rows=12,
                      front_flat=0.15, back_out=0.03, weights=tabard_w)
        rig.attach(mesh_obj('ceinture', cuir, lambda bm: cyl(bm, (0, 0.02, 1.03), (0, 0.02, 1.09), 0.225, segs=14, cap=False)), 'Hip')
        lo, hi, c = head_box(rig)

        def helm(bm):
            sphere(bm, (c.x, c.y + 0.01, hi.z - 0.08), 0.135, (1.0, 1.05, 1.0), segs=16, rings=8)
            cyl(bm, (c.x, c.y + 0.01, hi.z - 0.1), (c.x, c.y + 0.01, hi.z - 0.14), 0.15, 0.23, segs=20)   # bord
        rig.attach(mesh_obj('casque', fer, helm), 'Head')

        def spear(bm):
            cyl(bm, (0, 0, 0.55), (0, 0, -1.25), 0.017, 0.015, segs=8, mat=0)
            cyl(bm, (0, 0, -1.25), (0, 0, -1.30), 0.022, 0.016, segs=8, mat=1)               # douille
            sphere(bm, (0, 0, -1.42), 0.12, (0.25, 0.08, 1.0), segs=8, rings=6, mat=1)       # fer en feuille
            cyl(bm, (0, 0, 0.55), (0, 0, 0.6), 0.02, 0.012, segs=8, mat=1)                   # talon
        rig.hold(mesh_obj('lance', [bois, fer], spear), 'R', tilt=math.radians(-90))
        lantern(rig, 'lanterne', 'Hand.Left', strength=6.0, light=3.0, size=1.25, point=(0.0, 0.1, 0.0))
    return build


def boulanger(rig):
    """Boulanger : bonnet de toile, chemise aux manches retroussées, grand tablier blanc fariné,
    braies grises, sabots, pelle à enfourner."""
    toile = material('chemise', 'b8b0a0', rough=0.95, var=0.1)
    tablier = material('tablier', 'ddd8cc', rough=0.95, var=0.12, scale=3, fine=50, bump=0.2)
    braies = material('braies', '5c5750', rough=0.95)
    sabots = material('sabots', '4a3626', rough=0.7)
    bois = material('pelle', '8a6a44', rough=0.75, var=0.25, waves=4)
    shirt(rig, toile, 'upper', elbow_t=0.8, offset=0.016)
    for s in ('Left', 'Right'):
        cuff(rig, 'revers.' + s, toile, 'Upperarm.' + s, t=0.8, r=0.065, length=0.07)
    trousers(rig, braies)
    boots(rig, sabots, top=0.16, offset=0.02)

    def apron_w(v, t):
        if v.z > 1.12:
            return {'Back': 1.0}
        k = 0.6 * min(1, max(0.0, (1.05 - v.z) / 0.45))
        side = max(-1, min(1, v.x / 0.2))
        return {'Hip': 1 - k, 'Thigh.Left': k * (0.5 + 0.5 * side), 'Thigh.Right': k * (0.5 - 0.5 * side)}
    rig.skirt('tablier', tablier, 1.3, 0.45, 0.2, 0.25, center=(0, 0.03), arc=(-100, 100), segs=20, rows=10,
              front_flat=0.2, weights=apron_w)
    lo, hi, c = head_box(rig)
    rig.attach(mesh_obj('bonnet', tablier, lambda bm: sphere(bm, (c.x, c.y + 0.02, hi.z - 0.03), 0.13,
                                                              (1.05, 1.1, 0.62), segs=14, rings=8)), 'Head')

    def peel(bm):
        cyl(bm, (0, 0, -0.25), (0, 0, 0.85), 0.016, segs=8)
        box(bm, (0, 0, 0.98), (0.2, 0.015, 0.24))
    rig.hold(mesh_obj('pelle', bois, peel), 'R', roll=math.radians(90))


def lavandiere(rig):
    """Lavandière : fichu noué sur la tête, chemise aux manches retroussées, corselet, longue jupe grise,
    pieds nus, panier de linge calé sur la hanche gauche."""
    fichu = material('fichu', 'b0a890', rough=0.95, var=0.12, fine=60, bump=0.2)
    chemise = material('chemise', 'c0bcb0', rough=0.95, var=0.1)
    corselet = material('corselet', '4a3a2c', rough=0.8, var=0.2)
    jupe = material('jupe', '5e6066', rough=0.95, var=0.15, fine=60, bump=0.25)
    osier = material('osier', '9a7a4c', rough=0.85, var=0.35, scale=30, fine=200, bump=0.9)
    linge = material('linge', 'd8d4c8', rough=0.95, var=0.1, scale=8, fine=30, bump=0.6)
    shirt(rig, chemise, 'upper', elbow_t=0.75, offset=0.014)
    for s in ('Left', 'Right'):
        cuff(rig, 'revers.' + s, chemise, 'Upperarm.' + s, t=0.75, r=0.055, length=0.06)
    rig.shell('corselet', corselet, ['Back', 'Hip'], offset=0.026, zmin=0.98, zmax=1.38, keep=lambda c: abs(c.x) < 0.17,
              cover=False)
    rig.skirt('jupe', jupe, 1.06, 0.05, 0.18, 0.25, segs=24, rows=11, legs=0.7)
    hood(rig, 'fichu', fichu, scale=1.02, peak=-0.01)

    def basket(bm):
        cyl(bm, (0.27, -0.02, 0.96), (0.3, -0.02, 1.12), 0.15, 0.19, segs=16, mat=0)
        sphere(bm, (0.3, -0.02, 1.12), 0.17, (1.0, 1.0, 0.35), segs=12, rings=6, mat=1)
    rig.attach(mesh_obj('panier', [osier, linge], basket), 'Hip')


CHARS = {
    'npc_garin': dict(sex='male', build=garin, height=51, skin='b9876a', hair='2b1e16', lum=76),
    'npc_bertil': dict(sex='male', build=bertil, height=49, skin='b49078', hair='8a8478', lum=70),
    'npc_melis': dict(sex='female', build=melis, height=34, skin='d8c2b4', hair='b8ae98', lum=150,
                      sat=0.5, cool=0.05, lift=0.06),
    'npc_fennec': dict(sex='male', build=fennec, height=50, skin='b08468', hair='5a3a22', lum=68),
    'npc_aldegonde': dict(sex='female', build=aldegonde, height=48, skin='d0b4a0', hair_mesh=False, lum=140),
    'villageois_garde': dict(sex='male', build=garde(0), height=51, skin='b48a6e', hair='2e2218', lum=75),
    'villageois_garde.1': dict(sex='male', build=garde(1), height=51, skin='a88068', hair='3a2a1e', lum=72),
    'villageois_garde.2': dict(sex='male', build=garde(2), height=51, skin='b89070', hair='4a3622', lum=74),
    'villageois_boulanger': dict(sex='male', build=boulanger, height=50, skin='c09478', hair='5a4430', lum=96),
    'villageois_lavandiere': dict(sex='female', build=lavandiere, height=47, skin='c49a80', hair_mesh=False, lum=100),
}


def run_one(key, out_dir, test):
    spec = CHARS[key]
    pl.scene(samples=16 if test else 24)
    rig = pl.Rig(spec['sex'], skin=spec.get('skin', 'c8987a'), hair=spec.get('hair', '3a2a20'),
                 hair_mesh=spec.get('hair_mesh', True))
    spec['build'](rig)
    rig.finish()
    rig.snapshot()
    pl.lights(rig)
    meta = pl.render_sheet(rig, key + ('_test' if test else ''), out_dir, spec['height'], raw=spec.get('raw', (150, 130)),
                           cz=spec.get('cz', 0.75), lum=spec.get('lum', 76), sat=spec.get('sat', 1.0),
                           cool=spec.get('cool', 0.0), lift=spec.get('lift', 0.0), alpha=spec.get('alpha', 1.0),
                           test=test)
    if not test:
        mp = Path(out_dir) / 'meta.json'
        allm = json.loads(mp.read_text()) if mp.exists() else {}
        allm[key] = meta
        mp.write_text(json.dumps(allm, indent=1) + '\n')


def main():
    args = sys.argv[1:]
    test = '--test' in args
    out_dir = OUT
    if '--sortie' in args:
        out_dir = Path(args[args.index('--sortie') + 1])
    keys = [a for a in args if a in CHARS]
    if '--un' in args:
        run_one(keys[0], out_dir, test)
        return
    for k in keys or list(CHARS):
        cmd = [sys.executable, __file__, k, '--un', '--sortie', str(out_dir)] + (['--test'] if test else [])
        subprocess.run(cmd, check=True)


if __name__ == '__main__':
    main()
