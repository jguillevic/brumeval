"""Boîte à outils des personnages prérendus dérivés des modèles 3D de Flare (CC-BY-SA 3.0).

Flare (https://github.com/flareteam/flare-game, dossier art_src/) fournit les corps humains (HumanMale /
HumanFemale), leurs armatures (MaleArm / FemaleArm, 25 os) et les animations : dans chaque fichier
d'équipement, l'action de 32 images enchaîne toutes les animations du héros dans l'ordre de
mods/fantasycore/animations/avatar/*/…txt (moins « hit ») :
    1-4 attente (stance), 5-12 course (run), 13-16 frappe (swing), 17-18 parade, 19-24 mort, 25-28 sort, 29-32 tir.
On garde le corps, l'armature et l'animation ; les vêtements et les objets sont modélisés ici :
- « coques » : faces du corps choisies par groupe de sommets et par hauteur, gonflées le long des normales
  (elles héritent des poids de l'armature : manches, chemises, braies, bottes…) ;
- « jupes » : tubes coniques (tablier, robe, tabard) dont les poids mêlent hanche et cuisses selon la hauteur ;
- objets rigides (outils, chapeaux, sacs) attachés à un os et replacés à chaque image ; objets suspendus
  (lanterne) qui suivent la main mais restent verticaux.

Les poses sont « figées » image par image (matrix_basis de chaque os lue dans l'action puis l'action retirée),
ce qui permet de les retoucher (dos voûté, proportions d'enfant…) sans que le rendu ne relise l'action.

Rendu : caméra et lune de iso_common ; la lune n'éclaire que le personnage, une seconde lumière presque zénithale
n'éclaire que le capteur d'ombre (ombre de contact courte et douce, comme celle des planches Flare).
"""
import math
import os
import subprocess
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import iso_common as ic  # noqa: E402

FLARE_URL = 'https://github.com/flareteam/flare-game'
FLARE_COMMIT = 'c641d2ac2801617f6be3e327454de39250d489b9'
CACHE = Path(os.environ.get('FLARE_ART_CACHE', Path.home() / '.cache/brumeval-flare/fg'))
SOURCES = {
    'male': ('art_src/characters/hero/default_chest.blend', 'HumanMale', 'MaleArm', 'Action.008'),
    'female': ('art_src/characters/heroine/head_long.blend', 'HumanFemale', 'FemaleArm', 'ObAction'),
}
MALE_HAIR = ('art_src/characters/hero/male_head1.blend', 'MaleHead1')
FRAMES = list(range(1, 5)) + list(range(5, 13)) + list(range(13, 17))   # 4 attente, 8 course, 4 frappe

# Prise d'un manche dans la main droite (repère de l'os Hand.Right, normé), relevée sur le marteau de
# forgeron de Flare (hero/smith_hammer.blend) : axe du manche, sens de frappe, point de prise.
GRIP_AXIS = Vector((-0.0443, 0.4719, 0.8805))
GRIP_STRIKE = Vector((-0.0022, -0.8814, 0.4723))
GRIP_POINT = Vector((-0.026, 0.048, 0.0))


def ensure_flare(files):
    """Clone partiel (sans blobs) de flare-game hors du dépôt, puis extrait seulement les fichiers voulus."""
    if not (CACHE / '.git').exists():
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['git', 'clone', '--filter=blob:none', '--no-checkout', '--depth', '1', FLARE_URL, str(CACHE)], check=True)
    missing = [f for f in files if not (CACHE / f).exists()]
    if missing:   # commit figé (celui cité dans LICENSE-ASSETS.md)
        if subprocess.run(['git', '-C', str(CACHE), 'cat-file', '-e', FLARE_COMMIT]).returncode:
            subprocess.run(['git', '-C', str(CACHE), 'fetch', '--depth', '1', '--filter=blob:none', 'origin', FLARE_COMMIT], check=True)
        subprocess.run(['git', '-C', str(CACHE), 'checkout', FLARE_COMMIT, '--', *missing], check=True)


# ------------------------------------------------------------------ matériaux

def srgb(c):
    """Couleur 'rrggbb' ou (r, g, b) 0-255 -> linéaire."""
    if isinstance(c, str):
        c = tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    return tuple((v / 255) ** 2.2 for v in c)


def material(name, color, rough=0.85, var=0.18, scale=6.0, fine=60.0, bump=0.25, metal=0.0,
             emission=None, strength=0.0, waves=0.0, alpha=1.0):
    """Principled procédural : couleur variée par un bruit doux, relief fin (trame), facultatif : veines (bois)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    n, l = nt.nodes, nt.links
    bsdf = n['Principled BSDF']
    col = srgb(color)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    tc = n.new('ShaderNodeTexCoord')
    noise = n.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 4.0
    l.new(tc.outputs['Generated'], noise.inputs['Vector'])
    fac = noise.outputs['Fac']
    if waves:
        wave = n.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = waves
        wave.inputs['Distortion'].default_value = 6.0
        l.new(tc.outputs['Generated'], wave.inputs['Vector'])
        mixf = n.new('ShaderNodeMath')
        mixf.operation = 'MULTIPLY'
        l.new(noise.outputs['Fac'], mixf.inputs[0])
        l.new(wave.outputs['Fac'], mixf.inputs[1])
        fac = mixf.outputs[0]
    ramp = n.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[0].color = (*[c * (1 - var) for c in col], 1)
    ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + var)) for c in col], 1)
    l.new(fac, ramp.inputs['Fac'])
    l.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    if bump:
        fn = n.new('ShaderNodeTexNoise')
        fn.inputs['Scale'].default_value = fine
        fn.inputs['Detail'].default_value = 2.0
        l.new(tc.outputs['Generated'], fn.inputs['Vector'])
        bp = n.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = bump
        bp.inputs['Distance'].default_value = 0.01
        l.new(fn.outputs['Fac'], bp.inputs['Height'])
        l.new(bp.outputs['Normal'], bsdf.inputs['Normal'])
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*srgb(emission), 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
    return m


# ------------------------------------------------------------------ personnage


class Rig:
    """Corps Flare chargé : armature, maillage, objets rattachés, poses figées."""

    def __init__(self, sex, skin='c8987a', hair='3a2a20', hair_mesh=True):
        self.sex = sex
        path, body_name, arm_name, action = SOURCES[sex]
        files = [path] + ([MALE_HAIR[0]] if sex == 'male' and hair_mesh else [])
        ensure_flare(files)
        sc = bpy.context.scene
        self.coll = bpy.data.collections.new('personnage')
        sc.collection.children.link(self.coll)
        names = [body_name, arm_name] + (['LongHair'] if sex == 'female' and hair_mesh else [])
        with bpy.data.libraries.load(str(CACHE / path), link=False) as (src, dst):
            dst.objects = list(names)
        objs = dict(zip(names, dst.objects))
        self.body, self.arm = objs[body_name], objs[arm_name]
        self.action = self.arm.animation_data.action
        assert self.action.name.startswith(action), self.action.name
        self.root = bpy.data.objects.new('racine', None)
        self.coll.objects.link(self.root)
        for o in dst.objects:
            self.coll.objects.link(o)
            o.parent = self.root
        self.extra = []
        self.mat_skin = material('peau', skin, rough=0.6, var=0.08, bump=0.05)
        self.mat_hair = material('cheveux', hair, rough=0.7, var=0.25, scale=20, fine=120, bump=0.4)
        self.mat_under = material('linge', '6b5a48', rough=0.95)
        for i, m in enumerate(self.body.data.materials):
            self.body.data.materials[i] = self.mat_under if m and m.name.startswith(('Rags', 'Loincloth')) else self.mat_skin
        if sex == 'male' and hair_mesh:
            with bpy.data.libraries.load(str(CACHE / MALE_HAIR[0]), link=False) as (src, dst):
                dst.objects = [MALE_HAIR[1]]
            self.hair = dst.objects[0]
            self.coll.objects.link(self.hair)
            self.hair.parent = self.root
            for m in self.hair.modifiers:
                if m.type == 'ARMATURE':
                    m.object = self.arm
            for o in list(bpy.data.objects):   # armature dupliquée apportée par le fichier de la tête
                if o.type == 'ARMATURE' and o != self.arm:
                    bpy.data.objects.remove(o)
        elif sex == 'female' and hair_mesh:
            self.hair = objs['LongHair']
        else:
            self.hair = None
        if self.hair:
            for i, m in enumerate(self.hair.data.materials):
                dark = m and m.name.startswith('Black')
                skinish = m and m.name.startswith('Skin')
                self.hair.data.materials[i] = self.mat_skin if skinish else (material('yeux', '151210') if dark else self.mat_hair)
        for o in (self.body, self.hair):
            if o:
                self.smooth(o)
        bpy.context.view_layer.update()
        self.bones_rest = {b.name: (self.arm.matrix_world @ b.matrix_local) for b in self.arm.data.bones}
        self.rigid = []      # (objet, os, matrice locale à l'os)
        self.hanging = []    # (objet, os, point dans le repère de l'os)
        self.tweaks = {}     # os -> fonction(colonne) -> Matrix (multipliée à droite de matrix_basis)
        self.scales = {}     # os -> Vector échelle constante
        self.covered = set()  # faces du corps cachées sous un vêtement (supprimées par finish())

    # -- outils ---------------------------------------------------------------
    @staticmethod
    def smooth(o, subdiv=1):
        for m in list(o.modifiers):
            if m.type == 'EDGE_SPLIT':
                o.modifiers.remove(m)
        for p in o.data.polygons:
            p.use_smooth = True
        if subdiv:
            s = o.modifiers.new('lisse', 'SUBSURF')
            s.levels = s.render_levels = subdiv

    def rest_coords(self, o=None):
        o = o or self.body
        return [o.matrix_world @ v.co for v in o.data.vertices]

    def weights(self, o=None):
        o = o or self.body
        names = {g.index: g.name for g in o.vertex_groups}
        return [{names[g.group]: g.weight for g in v.groups if g.weight > 0} for v in o.data.vertices]

    def link(self, o):
        if o.name not in self.coll.objects:
            self.coll.objects.link(o)
        self.extra.append(o)
        return o

    # -- coques : faces du corps gonflées --------------------------------------
    def shell(self, name, mat, groups, offset=0.02, thresh=0.5, zmin=-9, zmax=9, keep=None, subdiv=1, cover=True):
        """Copie des faces du corps dont tous les sommets pèsent >= thresh dans `groups`, entre zmin et zmax
        (repos, unités du modèle), gonflée de `offset` (nombre ou fonction(co) -> nombre)."""
        me = self.body.data.copy()
        me.name = name
        o = bpy.data.objects.new(name, me)
        o.parent = self.root
        o.matrix_world = self.body.matrix_world.copy()
        self.link(o)
        for g in self.body.vertex_groups:
            o.vertex_groups.new(name=g.name)
        wts = self.weights()
        rest = self.rest_coords()
        sel = [sum(w.get(g, 0) for g in groups) >= thresh for w in wts]
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)   # normales incohérentes dans les vieux fichiers
        bm.normal_update()
        normals = []
        for v, w in zip(bm.verts, wts):   # vers l'extérieur : à l'opposé de l'os principal du sommet
            n = v.normal.copy()
            if w:
                b = self.arm.data.bones[max(w, key=w.get)]
                h, t = self.arm.matrix_world @ b.head_local, self.arm.matrix_world @ b.tail_local
                co = rest[v.index]
                d = t - h
                k = max(0.0, min(1.0, (co - h).dot(d) / max(1e-9, d.length_squared)))
                radial = co - (h + d * k)
                if radial.length > 1e-4 and n.dot(radial) < 0:
                    n.negate()
            normals.append(n)
        kill = []
        for f in bm.faces:
            idx = [v.index for v in f.verts]
            c = sum((rest[i] for i in idx), Vector()) / len(idx)
            ok = all(sel[i] for i in idx) and zmin <= c.z <= zmax and (keep is None or keep(c))
            if not ok:
                kill.append(f)
            elif cover:
                self.covered.add(f.index)
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        for v in bm.verts:
            co = rest[v.index] if v.index < len(rest) else v.co
            off = offset(co) if callable(offset) else offset
            v.co = v.co + normals[v.index] * off
        bm.to_mesh(me)
        bm.free()
        me.materials.clear()
        me.materials.append(mat)
        for p in me.polygons:
            p.material_index = 0
        o.modifiers.clear()
        a = o.modifiers.new('armature', 'ARMATURE')
        a.object = self.arm
        sol = o.modifiers.new('epaisseur', 'SOLIDIFY')
        sol.thickness = 0.012
        sol.offset = -1
        self.smooth(o, subdiv)
        return o

    # -- jupes, tabliers, robes ------------------------------------------------
    def skirt(self, name, mat, z_top, z_bot, r_top, r_bot, center=(0, 0.02), arc=(0, 360), segs=24, rows=8,
              legs=0.65, front_flat=0.0, back_out=0.0, flare_front=0.0, weights=None):
        """Tube conique (ou portion d'arc, 0° = devant -Y, sens trigonométrique vu de dessus) de z_top à z_bot.
        Poids : hanche en haut, de plus en plus les cuisses (fraction `legs`) vers l'ourlet."""
        cx, cy = center
        verts, faces = [], []
        a0, a1 = arc
        full = (a1 - a0) >= 360
        nseg = segs if full else max(2, int(segs * (a1 - a0) / 360))
        ncol = nseg if full else nseg + 1
        for r in range(rows + 1):
            t = r / rows
            z = z_top + (z_bot - z_top) * t
            rad = r_top + (r_bot - r_top) * t
            for s in range(ncol):
                ang = math.radians(a0 + (a1 - a0) * s / nseg) - math.pi / 2
                x, y = math.cos(ang) * rad, math.sin(ang) * rad
                if y < 0:                      # devant : aplati (tablier) ou évasé
                    y *= (1 - front_flat)
                    y -= flare_front * t
                else:
                    y += back_out * t
                verts.append(Vector((cx + x * (1.0 if r_top > 0.12 else 1.0), cy + y, z)))
        for r in range(rows):
            for s in range(nseg):
                s2 = (s + 1) % ncol if full else s + 1
                faces.append((r * ncol + s, r * ncol + s2, (r + 1) * ncol + s2, (r + 1) * ncol + s))
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in verts], [], faces)
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        o.parent = self.root
        self.link(o)
        hipname = 'Hip'
        for g in ('Back', 'Hip', 'Thigh.Left', 'Thigh.Right', 'Shin.Left', 'Shin.Right'):
            o.vertex_groups.new(name=g)
        width = max(0.1, r_bot)
        for i, v in enumerate(verts):
            t = (z_top - v.z) / max(1e-6, z_top - z_bot)
            if weights:
                w = weights(v, t)
            else:
                k = legs * min(1.0, max(0.0, t)) ** 0.8
                side = max(-1.0, min(1.0, v.x / width))
                w = {hipname: 1 - k, 'Thigh.Left': k * (0.5 + 0.5 * side), 'Thigh.Right': k * (0.5 - 0.5 * side)}
            for g, val in w.items():
                if val > 0:
                    o.vertex_groups[g].add([i], val, 'REPLACE')
        a = o.modifiers.new('armature', 'ARMATURE')
        a.object = self.arm
        sol = o.modifiers.new('epaisseur', 'SOLIDIFY')
        sol.thickness = 0.015
        self.smooth(o, 1)
        return o

    def skin_like_body(self, o, groups=None, k=4):
        """Poids recopiés des sommets du corps les plus proches (repos) ; `groups` limite les groupes copiés."""
        rest = self.rest_coords()
        wts = self.weights()
        kd = KDTree(len(rest))
        for i, c in enumerate(rest):
            kd.insert(c, i)
        kd.balance()
        for g in self.body.vertex_groups:
            if g.name not in o.vertex_groups:
                o.vertex_groups.new(name=g.name)
        for i, v in enumerate(o.data.vertices):
            co = o.matrix_world @ v.co
            acc = {}
            tot = 0
            for c, j, d in kd.find_n(co, k):
                wd = 1 / (d + 1e-3)
                tot += wd
                for g, val in wts[j].items():
                    if groups is None or g in groups:
                        acc[g] = acc.get(g, 0) + val * wd
            s = sum(acc.values()) or 1
            for g, val in acc.items():
                o.vertex_groups[g].add([i], val / s, 'REPLACE')
        a = o.modifiers.new('armature', 'ARMATURE')
        a.object = self.arm
        return o

    # -- objets rigides ----------------------------------------------------------
    def attach(self, o, bone):
        """Objet modélisé au repos (coordonnées du monde, personnage en T) suivant rigidement `bone`."""
        self.link(o)
        o.parent = None
        local = self.bones_rest[bone].inverted() @ o.matrix_world
        self.rigid.append((o, bone, local))
        return o

    def grip_matrix(self, side='R', offset=0.0, roll=0.0):
        """Matrice monde (repos) d'un objet tenu : +Z = manche vers la tête de l'outil, +X = sens de frappe,
        origine au point de prise ; `offset` fait glisser la prise le long du manche, `roll` tourne autour."""
        z = GRIP_AXIS.normalized()
        x = (GRIP_STRIKE - z * GRIP_STRIKE.dot(z)).normalized()
        x = Matrix.Rotation(roll, 3, z) @ x
        y = z.cross(x)
        m = Matrix((x, y, z)).transposed().to_4x4()
        m.translation = GRIP_POINT - z * offset
        w = self.bones_rest['Hand.Right'] @ m
        if side == 'L':
            S = Matrix.Scale(-1, 4, (1, 0, 0))
            w = S @ w @ S
        return w

    def hold(self, o, side='R', offset=0.0, roll=0.0, tilt=0.0):
        """Objet tenu en main ; `tilt` (radians) incline le manche autour de l'axe Y de l'objet
        (p. ex. -90° : la lance du garde pointe vers le haut à l'attente au lieu de vers l'avant)."""
        o.matrix_world = self.grip_matrix(side, offset, roll) @ Matrix.Rotation(tilt, 4, 'Y')
        return self.attach(o, 'Hand.Right' if side == 'R' else 'Hand.Left')

    def hang(self, o, bone, point=(0, 0.1, 0)):
        """Objet suspendu à un os (origine de l'objet = point d'accroche, reste vertical)."""
        self.link(o)
        o.parent = None
        self.hanging.append((o, bone, Vector(point)))
        return o

    # -- poses -----------------------------------------------------------------
    def finish(self):
        """Supprime les faces du corps recouvertes par les coques (elles perceraient le tissu)."""
        if not self.covered:
            return
        bm = bmesh.new()
        bm.from_mesh(self.body.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in sorted(self.covered)], context='FACES')
        bm.to_mesh(self.body.data)
        bm.free()
        self.covered = set()

    def snapshot(self):
        """Lit l'action Flare pour les 16 colonnes de la planche : {colonne: {os: matrix_basis}}."""
        sc = bpy.context.scene
        ad = self.arm.animation_data
        poses = {}
        for col, f in enumerate(FRAMES):
            sc.frame_set(f)
            poses[col] = {pb.name: pb.matrix_basis.copy() for pb in self.arm.pose.bones}
        ad.action = None
        self.poses = poses
        return poses

    def bend(self, bone, axis, deg, move=(0, 0, 0)):
        """Retouche pour self.tweaks : rotation de `deg` autour d'un axe du monde (personnage au repos, face à -Y)
        et translation `move` (monde, unités du modèle), exprimées dans le repère local de l'os."""
        B = self.arm.data.bones[bone].matrix_local.to_3x3()
        Bi = B.inverted()
        M = (Bi @ Matrix.Rotation(math.radians(deg), 3, axis) @ B).to_4x4()
        M.translation = Bi @ Vector(move)
        return M

    def set_pose(self, col, tweaks=True):
        for pb in self.arm.pose.bones:
            m = self.poses[col][pb.name]
            if tweaks and pb.name in self.tweaks:
                m = m @ self.tweaks[pb.name](col)
            if pb.name in self.scales:
                m = m @ Matrix.Diagonal((*self.scales[pb.name], 1))
            pb.matrix_basis = m
        bpy.context.view_layer.update()

    def place_props(self):
        aw = self.arm.matrix_world
        for o, bone, local in self.rigid:
            o.matrix_world = aw @ self.arm.pose.bones[bone].matrix @ local
        rot = self.root.matrix_world.to_quaternion().to_matrix().to_4x4()
        sca = Matrix.Diagonal((*self.root.matrix_world.to_scale(), 1))
        for o, bone, pt in self.hanging:
            p = aw @ self.arm.pose.bones[bone].matrix @ pt
            o.matrix_world = Matrix.Translation(p) @ rot @ sca
        bpy.context.view_layer.update()

    def top_z(self):
        """Plus haut point (monde) de tous les maillages évalués du personnage."""
        dg = bpy.context.evaluated_depsgraph_get()
        top, bot = -1e9, 1e9
        for o in self.coll.all_objects:
            if o.type != 'MESH' or o.hide_render:
                continue
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            mw = ev.matrix_world
            for v in me.vertices:
                z = (mw @ v.co).z
                top, bot = max(top, z), min(bot, z)
            ev.to_mesh_clear()
        return top, bot


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis)


# ------------------------------------------------------------------ primitives de modelage

def mesh_obj(name, mat, build):
    """Crée un objet à partir d'un bmesh rempli par build(bm)."""
    bm = bmesh.new()
    build(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if isinstance(mat, (list, tuple)):
        for m in mat:
            me.materials.append(m)
    else:
        me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    for p in me.polygons:
        p.use_smooth = True
    return o


def cyl(bm, p0, p1, r0, r1=None, segs=10, cap=True, mat=0):
    """Cylindre / tronc de cône de p0 à p1 ajouté au bmesh."""
    r1 = r0 if r1 is None else r1
    p0, p1 = Vector(p0), Vector(p1)
    axis = (p1 - p0).normalized()
    ref = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u)
    ring0, ring1 = [], []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        d = u * math.cos(a) + v * math.sin(a)
        ring0.append(bm.verts.new(p0 + d * r0))
        ring1.append(bm.verts.new(p1 + d * r1))
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f.material_index = mat
    if cap:
        f = bm.faces.new(list(reversed(ring0)))
        f.material_index = mat
        f = bm.faces.new(ring1)
        f.material_index = mat
    return ring0, ring1


def box(bm, center, size, mat=0, rotz=0.0):
    c = Vector(center)
    res = bmesh.ops.create_cube(bm, size=1.0)
    m = Matrix.Translation(c) @ Matrix.Rotation(rotz, 4, 'Z') @ Matrix.Diagonal((*size, 1))
    bmesh.ops.transform(bm, matrix=m, verts=res['verts'])
    for f in {f for v in res['verts'] for f in v.link_faces}:
        f.material_index = mat
    return res['verts']


def sphere(bm, center, radius, scale=(1, 1, 1), segs=12, rings=8, mat=0):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    m = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((radius * scale[0], radius * scale[1], radius * scale[2], 1))
    bmesh.ops.transform(bm, matrix=m, verts=res['verts'])
    for f in {f for v in res['verts'] for f in v.link_faces}:
        f.material_index = mat
    return res['verts']


# ------------------------------------------------------------------ scène et rendu

def scene(samples=40):
    sc = ic.reset()
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 4
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    return sc


def lights(rig, moon=3.2, contact=2.2):
    """Lune (iso_common) limitée au personnage ; lumière zénithale douce limitée au capteur d'ombre."""
    sc = bpy.context.scene
    lune = ic.add_moonlight(moon)
    lune.light_linking.receiver_collection = rig.coll
    catcher = ic.add_shadow_catcher(-2, -2, 2, 2)
    sol = bpy.data.collections.new('sol')
    sc.collection.children.link(sol)
    sol.objects.link(catcher)
    sc.collection.objects.unlink(catcher)
    ombre = bpy.data.objects.new('zenith', bpy.data.lights.new('zenith', 'SUN'))
    ombre.data.energy = contact
    ombre.data.angle = math.radians(28)
    sc.collection.objects.link(ombre)
    direction = Vector((-0.12, -0.3, 1.0)).normalized()
    ombre.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
    ombre.light_linking.receiver_collection = sol
    return lune, ombre


def body_extent(rig):
    """(sommet, point le plus bas) du corps, des cheveux et des vêtements déformés (un chapeau ou une lance ne compte pas)."""
    dg = bpy.context.evaluated_depsgraph_get()
    top, bot = -1e9, 1e9
    for o in [o for o in rig.coll.all_objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        zs = [(ev.matrix_world @ v.co).z for v in me.vertices]
        top, bot = max(top, max(zs)), min(bot, min(zs))
        ev.to_mesh_clear()
    return top, bot


def fit(rig, height_px):
    """Mise à l'échelle : sommet du crâne (attente, colonne 0, avant retouches de posture comme le dos voûté,
    mais avec les proportions) à height_px + 2 pixels du sol ; pieds posés au sol."""
    rig.root.scale = (1, 1, 1)
    rig.root.location = (0, 0, 0)
    rig.root.rotation_euler = (0, 0, 0)
    rig.set_pose(0, tweaks=False)
    top, bot = body_extent(rig)
    s = (height_px + 2) / ic.HPX / (top - bot)
    rig.set_pose(0)
    _, bot = body_extent(rig)
    rig.root.scale = (s, s, s)
    rig.root.location = (0, 0, -bot * s)
    bpy.context.view_layer.update()
    return s


def render_sheet(rig, key, out_dir, height_px, raw=(150, 130), cz=0.75, lum=76, sat=1.0, cool=0.0,
                 lift=0.0, alpha=1.0, contrast=1.08, shadow=0.55, test=False, tmp=None):
    """Rend la planche 8 directions × 16 poses, recadre sur l'union des poses, règle la luminosité
    (moyenne des pixels opaques ramenée à `lum`, comme les planches Flare du jeu), quantifie en 256 couleurs.
    Renvoie l'entrée de meta.json."""
    import tempfile
    import numpy as np
    from PIL import Image, ImageEnhance
    W, H = raw
    fit(rig, height_px)
    cam = ic.setup_camera((0, 0, cz), W, H)
    pl = ic.placement(cam, W, H)
    ax, ay = -pl['left'], -pl['top']
    own_tmp = tmp is None
    tmp = Path(tmp or tempfile.mkdtemp(prefix=key))
    tmp.mkdir(parents=True, exist_ok=True)
    dirs = [6, 1, 3] if test else list(range(8))
    cols = [0, 5, 9, 13, 14] if test else list(range(16))
    imgs = {}
    for c in cols:
        rig.set_pose(c)
        for d in dirs:
            # Direction Flare d <-> angle de jeu (d-5)*45° ; le corps Flare regarde vers -Y Blender.
            rig.root.rotation_euler = (0, 0, math.radians((5 - d) * 45 + 90))
            bpy.context.view_layer.update()
            rig.place_props()
            path = str(tmp / f'{d}_{c}.png')
            ic.render(path, W, H)
            a = np.asarray(Image.open(path).convert('RGBA')).astype(np.float32)
            dark = (a[..., 3] < 250) & (a[..., :3].max(-1) < 18)          # ombre portée : allégée
            a[..., 3] = np.where(dark, a[..., 3] * shadow, a[..., 3])
            a[..., 3] = np.where(a[..., 3] < 8, 0, a[..., 3])
            imgs[d, c] = Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
        print(key, 'colonne', c, flush=True)
    L, T, R, B = W, H, 0, 0
    for im in imgs.values():
        bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        if bb:
            L, T, R, B = min(L, bb[0]), min(T, bb[1]), max(R, bb[2]), max(B, bb[3])
    if L < 2 or T < 2 or R > W - 2 or B > H - 2:
        print('ATTENTION : une pose touche le bord de l\'image brute', (L, T, R, B), flush=True)
    L, T, R, B = max(0, L - 2), max(0, T - 2), min(W, R + 2), min(H, B + 2)
    cw, ch = R - L, B - T
    sheet = Image.new('RGBA', (cw * 16, ch * 8))
    for (d, c), im in imgs.items():
        sheet.alpha_composite(im.crop((L, T, R, B)), (c * cw, d * ch))
    arr = np.asarray(sheet).astype(np.float32)
    rgb = arr[..., :3][arr[..., 3] > 200]
    mean = float((rgb @ np.array([0.299, 0.587, 0.114])).mean()) if len(rgb) else lum
    k = max(0.6, min(2.2, lum / max(1.0, mean)))
    out = ImageEnhance.Contrast(ImageEnhance.Brightness(sheet.convert('RGB')).enhance(k)).enhance(contrast)
    if sat != 1.0:
        out = ImageEnhance.Color(out).enhance(sat)
    o = np.asarray(out).astype(np.float32)
    if lift:      # voile clair (fantôme)
        o = o + (255 - o) * lift
    if cool:      # voile bleu-gris
        o = o * np.array([1 - cool, 1, 1 + cool])
    al = np.asarray(sheet.getchannel('A')).astype(np.float32) * alpha
    sheet = Image.fromarray(np.concatenate([o.clip(0, 255), al[..., None]], -1).astype(np.uint8), 'RGBA')
    q = sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    q.save(out_dir / f'{key}.png', optimize=True)
    meta = {'w': cw, 'h': ch, 'height': height_px, 'ox': round((ax - L) / cw, 4), 'oy': round((ay - T) / ch, 4)}
    print(key, meta, 'luminosité x%.2f' % k, (out_dir / f'{key}.png').stat().st_size // 1024, 'Ko', flush=True)
    if own_tmp:
        import shutil
        shutil.rmtree(tmp, ignore_errors=True)
    return meta
