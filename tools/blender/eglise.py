"""Église de la Veille : église rurale française (nef + clocher-porche à flèche d'ardoise).

Produit deux rendus au même cadrage (extérieur et intérieur coupé) et leur placement dans le repère de jeu :
  client/assets/prerendu/batiments/eglise/exterieur.png (sans ombre au sol), ombre.png (ombre portée seule),
  interieur.png, meta.json

Empreinte (shared/map.js) : nef (28,22)-(35,32), clocher-porche (30,32)-(33,36), porte (31,36) sur la face +y.
Repère : case de jeu (x, y) = Blender (x, -y), 1 unité = 1 case ; un personnage mesure ~1,2 unité.

Lancer :  /home/user/blender-venv/bin/python tools/blender/eglise.py [rapide] [exterieur|interieur|meta]
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402
from iso_common import reset, add_moonlight, setup_camera, placement, add_shadow_catcher, render, shadow_layer  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'client', 'assets', 'prerendu', 'batiments', 'eglise')
RAW = os.environ.get('EGLISE_RAW', '')  # dossier optionnel pour garder les rendus bruts
QUICK = 'rapide' in sys.argv
SHADOW = 0.5  # opacité maximale de l'ombre portée au sol
ONLY = [a for a in sys.argv[1:] if a in ('exterieur', 'interieur')]
SS = 1 if QUICK else 2

# Cadrage commun (échelle 1×) : centre écran entier pour que left/top tombent sur des pixels entiers.
W, H = 920, 800
SCX, SCY = 204, 776
CENTER = ((SCX / 32 + SCY / 16) / 2, (SCY / 16 - SCX / 32) / 2, 0.0)

# ---------------------------------------------------------------------------- dimensions
NAVE = dict(x0=28.3, x1=35.7, y0=22.3, y1=32.75)   # murs gouttereaux en retrait de 0,3 ; contreforts jusqu'au bord
WALL_H = 4.2
PITCH = math.radians(48)
RISE = (NAVE['x1'] - NAVE['x0']) / 2 * math.tan(PITCH)
RIDGE = WALL_H + RISE
TOWER = dict(x0=30.15, x1=33.85, y0=32.5, y1=36.8)
TOWER_H = 9.3
SPIRE_H = 6.6
TCX, TCY = (TOWER['x0'] + TOWER['x1']) / 2, (TOWER['y0'] + 0.25 + TOWER['y1']) / 2
DOOR_X = 31.5


# ---------------------------------------------------------------------------- géométrie
def G(x, y, z=0.0):
    return Vector((x, -y, z))


def mesh(name, verts, faces, mat=None, uvs=None, smooth=False, coll=None):
    """Maillage à partir de sommets en coordonnées de jeu (x, y, z). uvs : liste par face de (u, v) par sommet."""
    bm = bmesh.new()
    bv = [bm.verts.new(G(*v)) for v in verts]
    uv_layer = bm.loops.layers.uv.new('UVMap') if uvs else None
    for i, f in enumerate(faces):
        try:
            face = bm.faces.new([bv[j] for j in f])
        except ValueError:
            continue
        if uvs:
            for loop, uv in zip(face.loops, uvs[i]):
                loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    if mat:
        ob.data.materials.append(mat)
    return ob


def box(name, x0, y0, x1, y1, z0, z1, mat=None, coll=None):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return mesh(name, v, f, mat, coll=coll)


def lancet(w, hs, k=1.0, n=7):
    """Profil d'arc brisé (u, v) : largeur w, hauteur des piédroits hs, rayon k·w. Courbe ouverte de bas-droite à bas-gauche."""
    r = k * w
    t1 = math.acos((r - w / 2) / r)
    right = [(w / 2 - r + r * math.cos(t1 * i / n), hs + r * math.sin(t1 * i / n)) for i in range(n + 1)]
    left = [(-x, y) for (x, y) in reversed(right[:-1])]
    return [(w / 2, 0.0)] + right + left + [(-w / 2, 0.0)]


def circle(r, n=20, cz=0.0):
    return [(r * math.cos(2 * math.pi * i / n), cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def frame(origin, u, nrm):
    """Repère d'une face de mur : origine (x, y, z) de jeu, u = direction le long du mur, nrm = normale sortante (jeu)."""
    o, u, n = Vector(origin), Vector((u[0], u[1], 0)), Vector((nrm[0], nrm[1], 0))
    return lambda a, v, d: tuple(o + u * a + Vector((0, 0, v)) + n * d)


def prism(name, fr, prof, d0, d1, mat=None, coll=None):
    m = len(prof)
    verts = [fr(a, v, d0) for a, v in prof] + [fr(a, v, d1) for a, v in prof]
    faces = [list(range(m)), list(range(m, 2 * m))[::-1]]
    faces += [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
    return mesh(name, verts, faces, mat, coll=coll)


def band(name, fr, inner, outer, d0, d1, mat=None, coll=None):
    """Voussure : bande entre deux profils ouverts de même nombre de points."""
    m = len(inner)
    verts = []
    for prof in (inner, outer):
        for d in (d0, d1):
            verts += [fr(a, v, d) for a, v in prof]
    I0, I1, O0, O1 = 0, m, 2 * m, 3 * m
    faces = []
    for i in range(m - 1):
        faces += [(I1 + i, I1 + i + 1, O1 + i + 1, O1 + i), (I0 + i, O0 + i, O0 + i + 1, I0 + i + 1),
                  (I0 + i, I0 + i + 1, I1 + i + 1, I1 + i), (O0 + i, O1 + i, O1 + i + 1, O0 + i + 1)]
    faces += [(I0, I1, O1, O0), (I0 + m - 1, O0 + m - 1, O1 + m - 1, I1 + m - 1)]
    return mesh(name, verts, faces, mat, coll=coll)


def cutter_coll(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def boolean(ob, coll):
    for o in coll.objects:
        o.hide_render = True
        o.display_type = 'WIRE'
    mod = ob.modifiers.new('trous', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.operand_type = 'COLLECTION'
    mod.collection = coll
    mod.solver = 'EXACT'


def cylinder(name, x, y, z0, z1, r, mat, n=12, r1=None):
    r1 = r if r1 is None else r1
    verts = [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z0) for i in range(n)]
    verts += [(x + r1 * math.cos(2 * math.pi * i / n), y + r1 * math.sin(2 * math.pi * i / n), z1) for i in range(n)]
    faces = [list(range(n)), list(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh(name, verts, faces, mat, smooth=True)


# ---------------------------------------------------------------------------- matériaux
class Nodes:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.bsdf = self.nt.nodes['Principled BSDF']

    def new(self, kind, **props):
        nd = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(nd, k, v)
        return nd

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        elif isinstance(v, bpy.types.Node):
            self.nt.links.new(v.outputs[0], sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, clamp=False):
        nd = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.put(nd.inputs[0], a)
        self.put(nd.inputs[1], b)
        return nd.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        nd = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend, clamp_factor=True)
        self.put(nd.inputs[0], fac)
        self.put(nd.inputs[6], (*a, 1) if isinstance(a, tuple) and len(a) == 3 else a)
        self.put(nd.inputs[7], (*b, 1) if isinstance(b, tuple) and len(b) == 3 else b)
        return nd.outputs[2]

    def ramp(self, fac, a, b, lo, hi):
        """Rampe linéaire lo..hi -> valeur 0..1 (lissée)."""
        nd = self.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', clamp=True)
        self.put(nd.inputs['Value'], fac)
        nd.inputs['From Min'].default_value = lo
        nd.inputs['From Max'].default_value = hi
        nd.inputs['To Min'].default_value = a
        nd.inputs['To Max'].default_value = b
        return nd.outputs['Result']

    def noise(self, vec, scale, detail=4.0, rough=0.55, out='Fac', dims='3D'):
        nd = self.new('ShaderNodeTexNoise', noise_dimensions=dims)
        if vec is not None:
            self.put(nd.inputs['Vector'], vec)
        nd.inputs['Scale'].default_value = scale
        nd.inputs['Detail'].default_value = detail
        nd.inputs['Roughness'].default_value = rough
        return nd.outputs[out]

    def pos(self):
        g = self.new('ShaderNodeNewGeometry')
        return g.outputs['Position']

    def xyz(self, vec):
        s = self.new('ShaderNodeSeparateXYZ')
        self.put(s.inputs[0], vec)
        return s.outputs

    def vec(self, x, y, z=0.0):
        c = self.new('ShaderNodeCombineXYZ')
        self.put(c.inputs[0], x)
        self.put(c.inputs[1], y)
        self.put(c.inputs[2], z)
        return c.outputs[0]

    def bump(self, height, strength=0.4, dist=0.02, normal=None):
        b = self.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = dist
        self.put(b.inputs['Height'], height)
        if normal is not None:
            self.put(b.inputs['Normal'], normal)
        return b.outputs['Normal']

    def brick(self, vec, w, h, mortar=0.015, offset=0.5, c1=(1, 1, 1), c2=(0.6, 0.6, 0.6), bias=0.0, smooth=0.1, squash=1.0, sqf=2):
        b = self.new('ShaderNodeTexBrick', offset=offset, squash=squash, squash_frequency=sqf)
        self.put(b.inputs['Vector'], vec)
        b.inputs['Scale'].default_value = 1.0
        b.inputs['Brick Width'].default_value = w
        b.inputs['Row Height'].default_value = h
        b.inputs['Mortar Size'].default_value = mortar
        b.inputs['Mortar Smooth'].default_value = smooth
        b.inputs['Bias'].default_value = bias
        b.inputs['Color1'].default_value = (*c1, 1)
        b.inputs['Color2'].default_value = (*c2, 1)
        b.inputs['Mortar'].default_value = (0, 0, 0, 1)
        return b.outputs['Color'], b.outputs['Fac']

    def out(self, base=None, rough=0.85, normal=None, emis=None, emis_strength=0.0, spec=0.3):
        b = self.bsdf
        if base is not None:
            self.put(b.inputs['Base Color'], (*base, 1) if isinstance(base, tuple) else base)
        self.put(b.inputs['Roughness'], rough)
        b.inputs['Specular IOR Level'].default_value = spec
        if normal is not None:
            self.put(b.inputs['Normal'], normal)
        if emis is not None:
            self.put(b.inputs['Emission Color'], (*emis, 1) if isinstance(emis, tuple) else emis)
            self.put(b.inputs['Emission Strength'], emis_strength)
        return self.mat


def mat_stone(name='pierre', base=(0.50, 0.45, 0.35), grime=True, interior=False, block=(0.46, 0.215)):
    """Calcaire appareillé : blocs, joints, nuances, coulures, mousse et suie au pied des murs."""
    N = Nodes(name)
    p = N.pos()
    X, Y, Z = N.xyz(p)
    u = N.math('SUBTRACT', X, Y)                         # le long des murs (axes x ou y du jeu)
    uv = N.vec(u, Z)
    col, mortar = N.brick(uv, block[0], block[1], mortar=0.014, c1=(1, 1, 1), c2=(0.0, 0.0, 0.0), bias=0.0, smooth=0.25)
    # Teinte de chaque bloc (Color1/Color2 aléatoires de la brique) : de 0,82 à 1,08.
    tone = N.ramp(N.xyz(col)[0], 0.80, 1.08, 0.0, 1.0)
    big = N.noise(p, 0.45, 3, 0.5)
    fine = N.noise(p, 9.0, 6, 0.65)
    c = N.mix(1.0, base, N.vec(tone, tone, tone), 'MULTIPLY')
    # Nuances ocre / gris à grande échelle.
    c = N.mix(N.ramp(big, 0.0, 0.55, 0.35, 0.75), c, N.mix(1.0, c, (0.78, 0.72, 0.62), 'MULTIPLY'))
    # Plaques ocrées (calcaire ferrugineux) et pierres plus claires, par bloc.
    ochre = N.noise(p, 1.3, 2, 0.5)
    c = N.mix(N.ramp(ochre, 0.0, 0.5, 0.55, 0.72), c, N.mix(1.0, c, (1.05, 0.86, 0.62), 'MULTIPLY'))
    c = N.mix(N.ramp(fine, 0.0, 0.25, 0.4, 0.8), c, (0.30, 0.28, 0.25))
    # Joints de mortier (plus clairs et sales).
    c = N.mix(mortar, c, (0.36, 0.34, 0.30))
    if grime:
        # Coulures verticales sous les corniches et appuis.
        streak = N.noise(N.vec(N.math('MULTIPLY', u, 7.0), N.math('MULTIPLY', Z, 0.35)), 1.0, 3, 0.5, dims='2D')
        c = N.mix(N.ramp(streak, 0.0, 0.45, 0.52, 0.75), c, N.mix(1.0, c, (0.42, 0.42, 0.40), 'MULTIPLY'))
        # Pied du mur : mousse verdâtre puis suie / terre.
        foot = N.math('ADD', Z, N.math('MULTIPLY', N.noise(p, 2.2, 3, 0.6), 0.7))
        c = N.mix(N.ramp(foot, 0.75, 0.0, 0.45, 1.05), c, N.mix(1.0, c, (0.42, 0.50, 0.28), 'MULTIPLY'))
        c = N.mix(N.ramp(foot, 0.85, 0.0, 0.25, 0.62), c, (0.10, 0.10, 0.08))
        # Lichen clair par taches.
        lich = N.noise(p, 3.5, 2, 0.5)
        c = N.mix(N.ramp(lich, 0.0, 0.35, 0.66, 0.74), c, (0.62, 0.62, 0.50))
    if interior:
        # Litre funéraire : bande sombre peinte à mi-hauteur.
        lt = N.math('MULTIPLY', N.ramp(Z, 0.0, 1.0, 1.0, 1.03), N.ramp(Z, 1.0, 0.0, 1.27, 1.3))
        c = N.mix(N.math('MULTIPLY', lt, 0.92), c, (0.05, 0.045, 0.045))
    h = N.math('ADD', N.math('MULTIPLY', N.math('SUBTRACT', 1.0, mortar), 0.6), N.math('MULTIPLY', fine, 0.4))
    return N.out(c, rough=0.9, normal=N.bump(h, 0.55, 0.03), spec=0.2)


def mat_slate(name='ardoise', uv_mode='world', scale=1.0, base=(0.13, 0.145, 0.17)):
    """Ardoise : rangs décalés, plaques légèrement inégales, reflet froid, lichen."""
    N = Nodes(name)
    if uv_mode == 'world':
        X, Y, Z = N.xyz(N.pos())
        vec = N.vec(Y, N.math('MULTIPLY', Z, 1.0 / math.sin(PITCH)))
        p = N.pos()
    else:
        tc = N.new('ShaderNodeTexCoord')
        vec = tc.outputs['UV']
        p = N.pos()
    col, gap = N.brick(vec, 0.24 * scale, 0.115 * scale, mortar=0.008, c1=(1, 1, 1), c2=(0, 0, 0), smooth=0.4)
    tone = N.ramp(N.xyz(col)[0], 0.72, 1.18, 0.0, 1.0)
    c = N.mix(1.0, base, N.vec(tone, tone, tone), 'MULTIPLY')
    big = N.noise(p, 0.6, 3, 0.5)
    c = N.mix(N.ramp(big, 0.0, 0.5, 0.4, 0.75), c, (0.17, 0.17, 0.16))
    lich = N.noise(p, 5.0, 3, 0.6)
    c = N.mix(N.ramp(lich, 0.0, 0.55, 0.64, 0.72), c, (0.36, 0.38, 0.24))
    c = N.mix(gap, c, (0.03, 0.03, 0.035))
    # Bas de chaque ardoise un peu plus sombre (relief des rangs).
    rows = N.xyz(vec)[1]
    frac = N.math('FRACT', N.math('DIVIDE', rows, 0.115 * scale))
    h = N.math('ADD', N.math('MULTIPLY', frac, 0.5), N.math('MULTIPLY', N.math('SUBTRACT', 1.0, gap), 0.5))
    rough = N.ramp(lich, 0.42, 0.85, 0.5, 0.7)
    return N.out(c, rough=rough, normal=N.bump(h, 0.6, 0.02), spec=0.45)


def mat_wood(name='bois', base=(0.20, 0.11, 0.055), planks=0.16, vertical=True):
    N = Nodes(name)
    p = N.pos()
    X, Y, Z = N.xyz(p)
    u = N.math('SUBTRACT', X, Y)
    vec = N.vec(u, N.math('MULTIPLY', Z, 0.08)) if vertical else N.vec(N.math('MULTIPLY', u, 0.08), Z)
    col, seam = N.brick(vec, planks, 1.0, mortar=0.006, c1=(1, 1, 1), c2=(0, 0, 0), smooth=0.2)
    tone = N.ramp(N.xyz(col)[0], 0.75, 1.15, 0.0, 1.0)
    grain = N.noise(N.vec(N.math('MULTIPLY', u, 40.0 if vertical else 3.0), N.math('MULTIPLY', Z, 3.0 if vertical else 40.0)), 1.0, 5, 0.6, dims='2D')
    c = N.mix(1.0, base, N.vec(tone, tone, tone), 'MULTIPLY')
    c = N.mix(N.ramp(grain, 0.0, 0.5, 0.3, 0.7), c, N.mix(1.0, c, (0.55, 0.5, 0.45), 'MULTIPLY'))
    c = N.mix(seam, c, (0.02, 0.012, 0.008))
    return N.out(c, rough=0.75, normal=N.bump(N.math('ADD', N.math('SUBTRACT', 1.0, seam), N.math('MULTIPLY', grain, 0.3)), 0.4, 0.02), spec=0.3)


def mat_plain(name, color, rough=0.8, metal=0.0, emis=None, strength=0.0, noise=0.0):
    N = Nodes(name)
    c = color
    if noise:
        n = N.noise(N.pos(), 12.0, 4, 0.6)
        c = N.mix(N.ramp(n, 0.0, noise, 0.3, 0.8), color, tuple(v * 0.5 for v in color))
    N.bsdf.inputs['Metallic'].default_value = metal
    return N.out(c, rough=rough, emis=emis, emis_strength=strength)


def mat_glass(name='vitrail', strength=1.0):
    """Vitrail : losanges de verre ambré sertis de plomb, médaillons rubis et bleu, lueur chaude au centre."""
    N = Nodes(name)
    p = N.pos()
    X, Y, Z = N.xyz(p)
    u = N.math('SUBTRACT', X, Y)
    # Résille de plomb en losanges.
    d1 = N.math('FRACT', N.math('MULTIPLY', N.math('ADD', u, N.math('MULTIPLY', Z, 0.6)), 7.0))
    d2 = N.math('FRACT', N.math('MULTIPLY', N.math('SUBTRACT', u, N.math('MULTIPLY', Z, 0.6)), 7.0))
    l1 = N.math('ABSOLUTE', N.math('SUBTRACT', d1, 0.5))
    l2 = N.math('ABSOLUTE', N.math('SUBTRACT', d2, 0.5))
    lead = N.math('MULTIPLY', N.ramp(l1, 1.0, 0.0, 0.40, 0.46), N.ramp(l2, 1.0, 0.0, 0.40, 0.46))
    # Couleur par losange : surtout ambre pâle, des rubis et des bleus profonds.
    cell = N.vec(N.math('FLOOR', N.math('MULTIPLY', N.math('ADD', u, N.math('MULTIPLY', Z, 0.6)), 7.0)),
                 N.math('FLOOR', N.math('MULTIPLY', N.math('SUBTRACT', u, N.math('MULTIPLY', Z, 0.6)), 7.0)))
    wn = N.new('ShaderNodeTexWhiteNoise', noise_dimensions='3D')
    N.put(wn.inputs['Vector'], cell)
    r = N.new('ShaderNodeValToRGB')
    N.put(r.inputs[0], wn.outputs['Value'])
    r.color_ramp.interpolation = 'CONSTANT'
    els = r.color_ramp.elements
    els[0].position, els[0].color = 0.0, (0.95, 0.62, 0.22, 1)
    els[1].position, els[1].color = 0.45, (0.70, 0.08, 0.05, 1)
    for pos, col in [(0.65, (0.10, 0.20, 0.70, 1)), (0.82, (1.0, 0.80, 0.42, 1)), (0.94, (0.20, 0.45, 0.22, 1))]:
        e = els.new(pos)
        e.color = col
    # Variation d'intensité (verre irrégulier).
    var = N.ramp(N.noise(p, 30.0, 2, 0.5), 0.6, 1.2, 0.3, 0.7)
    glow = N.mix(1.0, r.outputs['Color'], N.vec(var, var, var), 'MULTIPLY')
    em = N.mix(lead, (0, 0, 0), glow)
    return N.out((0.02, 0.02, 0.025), rough=0.2, emis=em, emis_strength=strength, spec=0.6)


def mat_flame(name='flamme', strength=12.0):
    return mat_plain(name, (1.0, 0.6, 0.2), emis=(1.0, 0.55, 0.15), strength=strength)


def mat_floor(name='dallage'):
    N = Nodes(name)
    p = N.pos()
    X, Y, Z = N.xyz(p)
    col, mortar = N.brick(N.vec(X, Y), 0.78, 0.52, mortar=0.02, c1=(1, 1, 1), c2=(0, 0, 0), smooth=0.3)
    tone = N.ramp(N.xyz(col)[0], 0.78, 1.12, 0.0, 1.0)
    c = N.mix(1.0, (0.40, 0.37, 0.32), N.vec(tone, tone, tone), 'MULTIPLY')
    wear = N.noise(p, 1.4, 4, 0.6)
    c = N.mix(N.ramp(wear, 0.0, 0.45, 0.4, 0.75), c, (0.25, 0.23, 0.20))
    fine = N.noise(p, 14.0, 4, 0.7)
    c = N.mix(N.ramp(fine, 0.0, 0.3, 0.45, 0.8), c, (0.55, 0.52, 0.46))
    c = N.mix(mortar, c, (0.12, 0.11, 0.10))
    return N.out(c, rough=0.7, normal=N.bump(N.math('ADD', N.math('SUBTRACT', 1.0, mortar), N.math('MULTIPLY', fine, 0.2)), 0.5, 0.02), spec=0.35)


# ---------------------------------------------------------------------------- bâtiment
class Mats:
    def __init__(self, interior):
        self.stone = mat_stone('pierre')
        self.stone_in = mat_stone('pierre_int', base=(0.56, 0.52, 0.45), grime=False, interior=True)
        self.dress = mat_stone('pierre_taille', base=(0.53, 0.49, 0.40), grime=True, block=(0.6, 0.3))
        self.slate = mat_slate('ardoise_toit')
        self.slate_uv = mat_slate('ardoise_fleche', uv_mode='uv', scale=0.8, base=(0.12, 0.13, 0.155))
        self.ridge = mat_plain('faitage', (0.07, 0.075, 0.08), rough=0.5, noise=0.3)
        self.wood = mat_wood('porte', base=(0.20, 0.10, 0.045))
        self.wood_dark = mat_wood('bois_sombre', base=(0.11, 0.065, 0.035), planks=0.5, vertical=False)
        self.iron = mat_plain('fer', (0.05, 0.05, 0.055), rough=0.45, metal=0.9, noise=0.4)
        self.glass = mat_glass('vitrail', strength=1.1 if not interior else 1.8)
        self.black = mat_plain('noir', (0.01, 0.01, 0.012), rough=1.0)
        self.flame = mat_flame()
        self.floor = mat_floor()
        self.cloth = mat_plain('nappe', (0.72, 0.68, 0.58), rough=0.9, noise=0.25)
        self.red = mat_plain('drap_rouge', (0.30, 0.03, 0.03), rough=0.9, noise=0.4)
        self.rug = mat_plain('tapis', (0.17, 0.035, 0.03), rough=1.0, noise=0.8)
        self.brass = mat_plain('laiton', (0.75, 0.52, 0.22), rough=0.3, metal=1.0)
        self.wax = mat_plain('cire', (0.85, 0.80, 0.66), rough=0.5, emis=(1.0, 0.7, 0.4), strength=0.15)
        self.paper = mat_plain('papier', (0.80, 0.74, 0.60), rough=0.9, noise=0.2)


def window(fr, cut, m, w, hs, depth=0.22, name='fen', k=1.0, glass=True, sill=True):
    """Fenêtre en lancette : trou (cutter), vitrail au fond, appui saillant."""
    prism(name + '_trou', fr, lancet(w, hs, k), -depth, 0.3, coll=cut)
    if glass:
        prism(name + '_verre', fr, lancet(w, hs, k), -depth - 0.02, -depth + 0.03, m.glass)
    if sill:
        prism(name + '_appui', fr, [(-w / 2 - 0.1, -0.08), (w / 2 + 0.1, -0.08), (w / 2 + 0.1, 0.0), (-w / 2 - 0.1, 0.0)], -0.05, 0.09, m.dress)
    # Encadrement en pierre de taille légèrement saillant.
    band(name + '_cadre', fr, lancet(w, hs, k), lancet(w + 0.16, hs, (k * w + 0.08) / (w + 0.16)), -0.02, 0.035, m.dress)


def buttress(x, y, dirx, diry, m, h1=2.4, h2=3.5, depth=0.4, width=0.5, name='contrefort'):
    """Contrefort à deux ressauts contre un mur ; (x, y) = pied au nu du mur, (dirx, diry) = direction sortante."""
    tx, ty = -diry, dirx
    def pts(d, wdt):
        return [(x + tx * wdt / 2, y + ty * wdt / 2), (x - tx * wdt / 2, y - ty * wdt / 2),
                (x - tx * wdt / 2 + dirx * d, y - ty * wdt / 2 + diry * d), (x + tx * wdt / 2 + dirx * d, y + ty * wdt / 2 + diry * d)]
    # Ressaut bas : glacis incliné au sommet.
    for (d, z0, z1, wd) in [(depth, 0.0, h1, width), (depth * 0.6, h1, h2, width * 0.9)]:
        b = pts(d, wd)
        top_back = z1 + d * 0.9
        verts = [(*b[0], z0), (*b[1], z0), (*b[2], z0), (*b[3], z0),
                 (*b[0], top_back), (*b[1], top_back), (*b[2], z1), (*b[3], z1)]
        faces = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        mesh(name, verts, faces, m.dress)


def build_exterior(m):
    n = NAVE
    cut_n = cutter_coll('trous_nef')
    cut_t = cutter_coll('trous_clocher')
    # Nef : prisme à pignons (mur + pignon d'un seul tenant).
    prof = [(n['x0'], 0), (n['x1'], 0), (n['x1'], WALL_H), ((n['x0'] + n['x1']) / 2, RIDGE), (n['x0'], WALL_H)]
    verts = [(x, n['y0'], z) for x, z in prof] + [(x, n['y1'], z) for x, z in prof]
    faces = [list(range(5)), list(range(5, 10))] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)]
    nave = mesh('nef', verts, faces, m.stone)
    # Soubassement.
    box('socle_nef_e', n['x1'] - 0.02, n['y0'], n['x1'] + 0.07, n['y1'], 0, 0.35, m.dress)
    box('socle_nef_s', n['x0'], n['y1'] - 0.02, n['x1'], n['y1'] + 0.07, 0, 0.35, m.dress)
    # Cordon sous les fenêtres.
    box('cordon_nef_e', n['x1'] - 0.02, n['y0'], n['x1'] + 0.05, n['y1'], 1.28, 1.36, m.dress)
    # Corniche à modillons sous l'égout.
    box('corniche_e', n['x1'] - 0.02, n['y0'] - 0.1, n['x1'] + 0.12, n['y1'] + 0.1, WALL_H - 0.12, WALL_H, m.dress)
    yy = n['y0'] + 0.15
    while yy < n['y1'] - 0.1:
        box('modillon', n['x1'], yy, n['x1'] + 0.09, yy + 0.09, WALL_H - 0.24, WALL_H - 0.12, m.dress)
        yy += 0.42
    # Contreforts du mur est (face droite à l'écran) et chaînes d'angle.
    bays = [22.3, 24.95, 27.55, 30.15, 32.75]
    for i, y in enumerate(bays):
        if i in (0, len(bays) - 1):
            buttress(n['x1'], y + (0.25 if i == 0 else -0.25), 1, 0, m, h1=2.2, h2=3.4, depth=0.3, width=0.5)
        else:
            buttress(n['x1'], y, 1, 0, m, h1=2.2, h2=3.4, depth=0.3, width=0.45)
    buttress(n['x1'] - 0.25, n['y1'], 0, 1, m, h1=2.2, h2=3.4, depth=0.25, width=0.5)
    buttress(n['x0'] + 0.25, n['y1'], 0, 1, m, h1=2.2, h2=3.4, depth=0.25, width=0.5)
    # Fenêtres hautes de la nef (face est), entre les contreforts.
    for i in range(4):
        yc = (bays[i] + bays[i + 1]) / 2
        fr = frame((n['x1'], yc, 1.42), (0, 1), (1, 0))
        window(fr, cut_n, m, 0.5, 1.55, name=f'fen_e{i}')
    # Façade sud de la nef, de part et d'autre du clocher.
    for i, xc in enumerate([(n['x0'] + TOWER['x0']) / 2 - 0.05, (TOWER['x1'] + n['x1']) / 2 + 0.05]):
        fr = frame((xc, n['y1'], 1.6), (1, 0), (0, 1))
        window(fr, cut_n, m, 0.42, 1.2, name=f'fen_s{i}')
    boolean(nave, cut_n)
    # Rampants de pignon (couvertine de pierre) côté sud et nord.
    for yv, sgn in ((n['y1'], 1), (n['y0'], -1)):
        a, b = (n['x0'] - 0.08, WALL_H - 0.05), ((n['x0'] + n['x1']) / 2, RIDGE + 0.12)
        c = (n['x1'] + 0.08, WALL_H - 0.05)
        for (p0, p1) in ((a, b), (b, c)):
            verts = [(p0[0], yv - 0.06 * sgn, p0[1]), (p1[0], yv - 0.06 * sgn, p1[1]), (p1[0], yv + 0.12 * sgn, p1[1]), (p0[0], yv + 0.12 * sgn, p0[1])]
            verts += [(x, yy2, z + 0.16) for (x, yy2, z) in verts]
            mesh('rampant', verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m.dress)
    # Croix de pierre au pignon nord (chevet).
    cx = (n['x0'] + n['x1']) / 2
    box('croix_chevet_v', cx - 0.07, n['y0'] - 0.05, cx + 0.07, n['y0'] + 0.09, RIDGE + 0.2, RIDGE + 1.05, m.dress)
    box('croix_chevet_h', cx - 0.28, n['y0'] - 0.05, cx + 0.28, n['y0'] + 0.09, RIDGE + 0.65, RIDGE + 0.79, m.dress)
    # Toit d'ardoise : deux pans débordants, épaisseur, faîtage.
    ov = 0.32
    th = 0.12
    t = math.tan(PITCH)
    for side in (-1, 1):
        xe = (n['x0'] - ov) if side < 0 else (n['x1'] + ov)
        ze = WALL_H - ov * t
        xr = cx
        y0, y1 = n['y0'] - 0.22, n['y1'] + 0.22
        verts = [(xe, y0, ze), (xr, y0, RIDGE), (xr, y1, RIDGE), (xe, y1, ze)]
        verts += [(x, y, z + th / math.cos(PITCH)) for (x, y, z) in verts]
        mesh('toit', verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m.slate)
    # Faîtage (tuiles faîtières sombres, cylindre).
    ridge = cylinder('faitage', 0, 0, 0, 1, 0.09, m.ridge, n=10)
    ridge.rotation_euler = (math.radians(90), 0, 0)
    ridge.location = G(cx, n['y0'] - 0.24, RIDGE + th / math.cos(PITCH) + 0.01)
    ridge.scale = (1, 1, n['y1'] - n['y0'] + 0.48)

    # ---- Clocher-porche.
    T_ = TOWER
    tower = box('clocher', T_['x0'], T_['y0'], T_['x1'], T_['y1'], 0, TOWER_H, m.stone)
    # Soubassement et cordons.
    box('socle_t', T_['x0'] - 0.07, T_['y0'] + 0.2, T_['x1'] + 0.07, T_['y1'] + 0.07, 0, 0.4, m.dress)
    for z in (3.35, 6.25):
        box('cordon_t', T_['x0'] - 0.06, T_['y0'] + 0.2, T_['x1'] + 0.06, T_['y1'] + 0.06, z, z + 0.12, m.dress)
    # Corniche et modillons sous la flèche.
    box('corniche_t', T_['x0'] - 0.12, T_['y0'] + 0.1, T_['x1'] + 0.12, T_['y1'] + 0.12, TOWER_H - 0.16, TOWER_H, m.dress)
    for i in range(9):
        x = T_['x0'] + 0.15 + i * (T_['x1'] - T_['x0'] - 0.3) / 8
        box('modillon_t', x - 0.05, T_['y1'], x + 0.05, T_['y1'] + 0.1, TOWER_H - 0.32, TOWER_H - 0.16, m.dress)
        y = T_['y0'] + 0.5 + i * (T_['y1'] - T_['y0'] - 0.65) / 8
        box('modillon_t', T_['x1'], y - 0.05, T_['x1'] + 0.1, y + 0.05, TOWER_H - 0.32, TOWER_H - 0.16, m.dress)
    # Contreforts d'angle (deux par angle avant), jusqu'au bord de l'empreinte.
    for (x, sx) in ((T_['x0'], 1), (T_['x1'], -1)):
        buttress(x + 0.3 * sx, T_['y1'], 0, 1, m, h1=3.0, h2=5.9, depth=0.2, width=0.55, name='contrefort_t')
        buttress(x, T_['y1'] - 0.3, -sx, 0, m, h1=3.0, h2=5.9, depth=0.15, width=0.55, name='contrefort_t')
    buttress(T_['x1'], T_['y0'] + 0.65, 1, 0, m, h1=3.0, h2=5.9, depth=0.15, width=0.5, name='contrefort_t')
    # Portail : arc brisé ébrasé, voussures, porte cloutée.
    fr = frame((DOOR_X, T_['y1'], 0.0), (1, 0), (0, 1))
    dw, dh = 1.1, 1.45
    prism('porte_trou', fr, lancet(dw, dh, 1.0) , -0.36, 0.5, coll=cut_t)
    prism('porte_trou2', fr, lancet(dw + 0.24, dh, (dw + 0.12) / (dw + 0.24)), -0.14, 0.5, coll=cut_t)
    for i, (wi, d) in enumerate([(dw + 0.24, 0.07), (dw + 0.5, 0.12)]):
        k = (dw + (wi - dw) / 2) / wi
        band(f'voussure{i}', fr, lancet(wi, dh, k), lancet(wi + 0.2, dh, (k * wi + 0.1) / (wi + 0.2)), -0.02, d, m.dress)
    prism('porte', fr, lancet(dw, dh, 1.0), -0.36, -0.30, m.wood)
    # Ferrures : pentures horizontales et clous.
    for zz in (0.35, 1.05):
        prism('penture', fr, [(-dw / 2, zz), (dw / 2 - 0.12, zz), (dw / 2 - 0.12, zz + 0.06), (-dw / 2, zz + 0.06)], -0.30, -0.28, m.iron)
    for ix in range(5):
        for iz in range(7):
            a = -dw / 2 + 0.13 + ix * (dw - 0.26) / 4
            z = 0.16 + iz * 0.21
            if z > dh + 0.15:
                continue
            prism('clou', fr, [(a - 0.022, z), (a + 0.022, z), (a + 0.022, z + 0.044), (a - 0.022, z + 0.044)], -0.30, -0.27, m.iron)
    prism('anneau', fr, circle(0.06, 10, 0.75), -0.30, -0.27, m.iron)
    # Seuil.
    box('seuil', DOOR_X - 0.7, T_['y1'] - 0.1, DOOR_X + 0.7, T_['y1'] + 0.28, 0, 0.06, m.dress)
    # Oculus au-dessus du portail (vitrail).
    fr = frame((TCX, T_['y1'], 0.0), (1, 0), (0, 1))
    prism('oculus_trou', fr, circle(0.38, 24, 4.55), -0.2, 0.4, coll=cut_t)
    prism('oculus_verre', fr, circle(0.38, 24, 4.55), -0.21, -0.16, m.glass)
    ring_in, ring_out = circle(0.38, 24, 4.55), circle(0.52, 24, 4.55)
    band('oculus_cadre', fr, ring_in + [ring_in[0]], ring_out + [ring_out[0]], -0.02, 0.06, m.dress)
    # Niche à statue au-dessus de l'oculus.
    fr = frame((TCX, T_['y1'], 5.35), (1, 0), (0, 1))
    prism('niche_trou', fr, lancet(0.42, 0.55, 1.0), -0.18, 0.4, coll=cut_t)
    cylinder('statue', TCX, T_['y1'] - 0.1, 5.35, 5.88, 0.1, m.stone, n=8, r1=0.07)
    # Meurtrière sur la face est.
    fr = frame((T_['x1'], (T_['y0'] + T_['y1']) / 2 + 0.3, 4.2), (0, 1), (1, 0))
    window(fr, cut_t, m, 0.18, 0.75, name='meurtriere', glass=False, sill=False)
    prism('meurtriere_fond', fr, lancet(0.18, 0.75), -0.25, -0.2, m.black)
    # Beffroi : deux baies géminées à abat-sons par face visible.
    for face in ('s', 'e'):
        if face == 's':
            base, u, nrm = (TCX, T_['y1'], 6.55), (1, 0), (0, 1)
        else:
            base, u, nrm = (T_['x1'], (T_['y0'] + 0.25 + T_['y1']) / 2, 6.55), (0, -1), (1, 0)
        for off in (-0.55, 0.55):
            b = (base[0] + u[0] * off, base[1] + u[1] * off, base[2])
            fr = frame(b, u, nrm)
            bw, bh = 0.52, 1.35
            prism('baie_trou', fr, lancet(bw, bh), -0.55, 0.3, coll=cut_t)
            prism('baie_fond', fr, lancet(bw, bh), -0.56, -0.5, m.black)
            band('baie_cadre', fr, lancet(bw, bh), lancet(bw + 0.14, bh, (bw + 0.07) / (bw + 0.14)), -0.02, 0.04, m.dress)
            prism('baie_appui', fr, [(-bw / 2 - 0.08, -0.07), (bw / 2 + 0.08, -0.07), (bw / 2 + 0.08, 0.0), (-bw / 2 - 0.08, 0.0)], -0.05, 0.08, m.dress)
            # Abat-sons : lames inclinées.
            v = 0.08
            while v < bh + 0.2:
                hw = bw / 2 if v < bh else max(0.02, bw / 2 - (v - bh) * 0.8)
                verts = []
                for (d, dz) in ((-0.05, 0.0), (-0.32, 0.17)):
                    verts += [fr(-hw, v + dz, d), fr(hw, v + dz, d), fr(hw, v + dz + 0.035, d), fr(-hw, v + dz + 0.035, d)]
                mesh('abat_son', verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m.wood_dark)
                v += 0.16
    boolean(tower, cut_t)
    # Cadran d'horloge ? Non : une église de campagne pauvre. Flèche octogonale à brochis.
    build_spire(m)


def build_spire(m):
    z0 = TOWER_H - 0.02
    zt = z0 + SPIRE_H
    hw = (TOWER['x1'] - TOWER['x0']) / 2 + 0.02
    R = hw / math.cos(math.radians(22.5)) * 0.97
    oct_ = [(TCX + R * math.cos(math.radians(22.5 + 45 * i)), TCY + R * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)]
    apex = (TCX, TCY, zt)
    verts, faces, uvs = [], [], []
    for i in range(8):
        a, b = oct_[i], oct_[(i + 1) % 8]
        base = len(verts)
        verts += [(*a, z0), (*b, z0), apex]
        L = math.dist(a, b)
        slant = math.hypot(SPIRE_H, R * math.cos(math.radians(22.5)))
        faces.append((base, base + 1, base + 2))
        uvs.append([(0, 0), (L, 0), (L / 2, slant)])
    mesh('fleche', verts, faces, m.slate_uv, uvs=uvs)
    # Brochis : pyramides d'ardoise aux quatre angles du carré, raccordant au pied de l'octogone.
    corners = [(TCX + sx * hw, TCY + sy * hw) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    for k, c in enumerate(corners):
        a, b = oct_[(2 * k) % 8], oct_[(2 * k + 1) % 8]
        # Sommet du brochis : sur l'arête diagonale de la flèche.
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        t = 0.22
        top = (mid[0] + (TCX - mid[0]) * t, mid[1] + (TCY - mid[1]) * t, z0 + SPIRE_H * t)
        vs = [(*c, z0), (*a, z0), (*b, z0), top]
        L = math.dist(a, c)
        mesh('brochis', vs, [(0, 1, 3), (0, 3, 2), (0, 2, 1)], m.slate_uv, uvs=[[(0, 0), (L, 0), (L / 2, 1.2)], [(0, 0), (L / 2, 1.2), (L, 0)], [(0, 0), (1, 0), (0, 1)]])
    # Lucarnes (petites ouïes) sur les faces de la flèche tournées vers le spectateur.
    for ang in (90, 0):
        dx, dy = math.cos(math.radians(ang)), math.sin(math.radians(ang))
        apo = R * math.cos(math.radians(22.5))
        zl = z0 + 1.2
        d = apo * (1 - 1.2 / SPIRE_H)
        cxl, cyl = TCX + dx * (d + 0.18), TCY + dy * (d + 0.18)
        tx, ty = -dy, dx
        w2, hh = 0.22, 0.45
        fv = [(cxl - tx * w2, cyl - ty * w2, zl), (cxl + tx * w2, cyl + ty * w2, zl), (cxl + tx * w2, cyl + ty * w2, zl + hh), (cxl, cyl, zl + hh + 0.25), (cxl - tx * w2, cyl - ty * w2, zl + hh)]
        bv = [(x - dx * 0.7, y - dy * 0.7, z) for (x, y, z) in fv]
        fc = [(0, 1, 2, 3, 4), (5, 9, 8, 7, 6)] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)]
        mesh('lucarne', fv + bv, fc, m.dress)
        fr = frame((cxl + dx * 0.01, cyl + dy * 0.01, zl + 0.05), (tx, ty), (dx, dy))
        prism('lucarne_trou', fr, lancet(0.18, 0.25), 0.0, 0.02, m.black)
        # Petit toit d'ardoise de la lucarne.
        for s in (-1, 1):
            rv = [(cxl + s * tx * (w2 + 0.06), cyl + s * ty * (w2 + 0.06), zl + hh - 0.04), (cxl, cyl, zl + hh + 0.29)]
            rv = rv + [(x - dx * 0.75, y - dy * 0.75, z) for (x, y, z) in reversed(rv)]
            rv[0] = (rv[0][0] + dx * 0.05, rv[0][1] + dy * 0.05, rv[0][2])
            rv[1] = (rv[1][0] + dx * 0.05, rv[1][1] + dy * 0.05, rv[1][2])
            mesh('lucarne_toit', rv, [(0, 1, 2, 3)], m.slate_uv, uvs=[[(0, 0), (0.3, 0.3), (0.3, 1), (0, 1)]])
    # Épi : boule et croix de fer forgé, coq.
    cylinder('epi', TCX, TCY, zt - 0.3, zt + 0.35, 0.05, m.iron, n=8)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=G(TCX, TCY, zt + 0.25), segments=12, ring_count=8)
    bpy.context.active_object.data.materials.append(m.iron)
    box('croix_v', TCX - 0.03, TCY - 0.03, TCX + 0.03, TCY + 0.03, zt + 0.3, zt + 1.15, m.iron)
    box('croix_h', TCX - 0.03, TCY - 0.28, TCX + 0.03, TCY + 0.28, zt + 0.78, zt + 0.84, m.iron)
    for s in (-1, 1):
        box('croix_fleur', TCX - 0.045, TCY + s * 0.28 - 0.045, TCX + 0.045, TCY + s * 0.28 + 0.045, zt + 0.765, zt + 0.855, m.iron)
    box('croix_fleur', TCX - 0.045, TCY - 0.045, TCX + 0.045, TCY + 0.045, zt + 1.12, zt + 1.2, m.iron)


def build_ivy(m):
    """Lierre grimpant au pied du clocher et à l'angle de la nef : feuilles en losanges plaqués contre le mur."""
    import random
    rnd = random.Random(7)
    leaf = mat_ivy()
    patches = [  # (origine, direction le long du mur, normale, largeur, hauteur max)
        ((TOWER['x0'] + 0.05, TOWER['y1'], 0.0), (1, 0), (0, 1), 1.0, 3.6),
        ((NAVE['x1'], NAVE['y1'] - 1.3, 0.0), (0, 1), (1, 0), 1.3, 2.6),
        ((TOWER['x1'], TOWER['y1'] - 0.2, 0.0), (0, -1), (1, 0), 0.9, 2.2),
    ]
    verts, faces = [], []
    for (o, u, nrm, wdt, hmax) in patches:
        fr = frame(o, u, nrm)
        for _ in range(int(900 * wdt)):
            a = rnd.random() ** 1.6 * wdt
            vmax = hmax * (1 - a / wdt) ** 0.8
            v = rnd.random() ** 1.3 * vmax
            s = rnd.uniform(0.045, 0.08)
            d = rnd.uniform(0.02, 0.07)
            ang = rnd.uniform(0, math.tau)
            c, sn = math.cos(ang) * s, math.sin(ang) * s
            base = len(verts)
            for (du, dv, dd) in ((c, sn, 0.0), (-sn * 0.7, c * 0.7, 0.03), (-c, -sn, 0.0), (sn * 0.7, -c * 0.7, -0.01)):
                verts.append(fr(a + du, v + dv, d + dd))
            faces.append((base, base + 1, base + 2, base + 3))
    mesh('lierre', verts, faces, leaf)


def mat_ivy():
    N = Nodes('lierre')
    n = N.noise(N.pos(), 25.0, 2, 0.5)
    c = N.mix(N.ramp(n, 0.0, 1.0, 0.3, 0.7), (0.035, 0.07, 0.03), (0.09, 0.13, 0.05))
    return N.out(c, rough=0.55, spec=0.4)


# ---------------------------------------------------------------------------- intérieur
LOW = 0.3


def build_interior(m):
    n = NAVE
    T_ = TOWER
    cut = cutter_coll('trous_int')
    # Murs du fond (nord, ouest) en pleine hauteur ; les autres arasés à 0,3.
    north = box('mur_nord', n['x0'], n['y0'], n['x1'], 23.0, 0, WALL_H, m.stone_in)
    west = box('mur_ouest', n['x0'], 23.0, 29.0, n['y1'], 0, WALL_H, m.stone_in)
    # Arase des murs tronqués (pierre de taille, on voit l'épaisseur).
    box('mur_est', 35.0, 23.0, n['x1'], n['y1'], 0, LOW, m.dress)
    box('mur_sud_o', 29.0, 32.0, 31.0, n['y1'], 0, LOW, m.dress)
    box('mur_sud_e', 33.0, 32.0, 35.0, n['y1'], 0, LOW, m.dress)
    box('tour_o', T_['x0'], n['y1'], 31.0, T_['y1'], 0, LOW, m.dress)
    box('tour_e', 33.0, n['y1'], T_['x1'], T_['y1'], 0, LOW, m.dress)
    box('tour_s', 32.0, 36.0, 33.0, T_['y1'], 0, LOW, m.dress)
    box('seuil', 31.0, 36.0, 32.0, T_['y1'], 0, 0.05, m.dress)
    # Corniche intérieure en haut des murs du fond.
    box('corniche_n', 29.0, 23.0, 35.0, 23.1, WALL_H - 0.14, WALL_H - 0.04, m.dress)
    box('corniche_o', 29.0, 23.0, 29.1, 32.0, WALL_H - 0.14, WALL_H - 0.04, m.dress)
    # Sol dallé.
    box('sol', n['x0'], n['y0'], n['x1'], n['y1'], -0.05, 0.004, m.floor)
    box('sol_tour', T_['x0'], n['y1'] - 0.01, T_['x1'], T_['y1'], -0.05, 0.004, m.floor)
    # Triplet de lancettes au chevet (derrière l'autel) et baies du mur ouest.
    for i, (xc, hs) in enumerate([(31.25, 1.5), (32.0, 1.85), (32.75, 1.5)]):
        fr = frame((xc, 23.0, 1.55), (1, 0), (0, 1))
        window(fr, cut, m, 0.42, hs, depth=0.25, name=f'chevet{i}', sill=(i == 1))
    for i, yc in enumerate([24.6, 27.4, 30.2]):
        fr = frame((29.0, yc, 1.42), (0, 1), (1, 0))
        window(fr, cut, m, 0.5, 1.55, depth=0.25, name=f'fen_o{i}')
    # Pilastres engagés.
    for y in (26.0, 28.8):
        box('pilastre', 29.0, y - 0.18, 29.18, y + 0.18, 0, WALL_H - 0.14, m.dress)
    for x in (30.0, 34.0):
        box('pilastre', x - 0.18, 23.0, x + 0.18, 23.18, 0, WALL_H - 0.14, m.dress)
    boolean(north, cut)
    boolean(west, cut)
    # Marche du chœur.
    box('choeur', 29.0, 23.0, 35.0, 24.45, 0, 0.08, m.dress)
    # Autel : bloc de pierre, table, nappe, antependium rouge, chandeliers, coupe de la Veille.
    box('autel', 31.12, 23.18, 32.88, 23.86, 0.08, 0.64, m.dress)
    box('autel_table', 31.04, 23.12, 32.96, 23.92, 0.64, 0.7, m.dress)
    box('nappe', 31.0, 23.1, 33.0, 23.95, 0.7, 0.715, m.cloth)
    box('nappe_tombante', 31.0, 23.95, 33.0, 23.965, 0.5, 0.715, m.cloth)
    box('antependium', 31.45, 23.965, 32.55, 23.975, 0.18, 0.66, m.red)
    box('orfroi', 31.45, 23.966, 32.55, 23.98, 0.58, 0.62, m.brass)
    for x in (31.3, 32.7):
        cylinder('chandelier', x, 23.5, 0.715, 0.73, 0.07, m.brass, n=10)
        cylinder('chandelier', x, 23.5, 0.73, 0.98, 0.022, m.brass, n=8)
        cylinder('cierge', x, 23.5, 0.98, 1.16, 0.028, m.wax, n=8)
        flame(x, 23.5, 1.16, 0.035, m, power=18)
    # Coupe de la Veille (la flamme animée du jeu se pose dessus).
    cylinder('coupe_pied', 32.0, 23.55, 0.715, 0.82, 0.07, m.brass, n=12, r1=0.03)
    cylinder('coupe', 32.0, 23.55, 0.82, 0.9, 0.04, m.brass, n=12, r1=0.12)
    # Croix sur le mur du chevet, au-dessus de l'autel, entre les lancettes.
    box('croix_mur_v', 31.94, 23.0, 32.06, 23.06, 3.55, 4.05, m.wood_dark)
    box('croix_mur_h', 31.78, 23.0, 32.22, 23.06, 3.83, 3.93, m.wood_dark)
    # Herses à cierges (pique-cierges en fer).
    for (x, y) in ((29.5, 23.55), (34.5, 23.55)):
        cylinder('herse_pied', x, y, 0.08, 0.14, 0.16, m.iron, n=10, r1=0.1)
        cylinder('herse_tige', x, y, 0.14, 0.86, 0.025, m.iron, n=6)
        cylinder('herse_plateau', x, y, 0.86, 0.9, 0.2, m.iron, n=14)
        for i in range(6):
            a = 2 * math.pi * i / 6
            cx, cy = x + 0.14 * math.cos(a), y + 0.14 * math.sin(a)
            hgt = 0.09 + 0.05 * ((i * 7) % 3)
            cylinder('cierge', cx, cy, 0.9, 0.9 + hgt, 0.018, m.wax, n=6)
            flame(cx, cy, 0.9 + hgt, 0.022, m, power=0)
        cylinder('cierge', x, y, 0.9, 1.05, 0.022, m.wax, n=6)
        flame(x, y, 1.05, 0.026, m, power=0)
        point(x, y, 1.1, 22)
    # Bancs (dossier côté sud : on regarde l'autel).
    for y in (26, 28, 30):
        for (x0, x1) in ((29, 31), (33, 35)):
            pew(x0 + 0.06, x1 - 0.06, y, m)
    # Lutrin et registre.
    lx, ly = 34.5, 24.7
    cylinder('lutrin_pied', lx, ly, 0.08, 0.13, 0.15, m.wood_dark, n=8)
    cylinder('lutrin_fut', lx, ly, 0.13, 0.78, 0.04, m.wood_dark, n=8)
    fr = frame((lx, ly, 0.0), (1, 0), (0, 1))
    tilt = math.radians(28)
    def slab(name, w, d, z, t, mat, lift=0.0):
        vs = []
        for dz in (0.0, t):
            for (a, dd) in ((-w, -d), (w, -d), (w, d), (-w, d)):
                vs.append(fr(a, z + lift + dz + dd * math.sin(tilt) * -1, dd * math.cos(tilt)))
        mesh(name, vs, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)
    slab('lutrin_pupitre', 0.24, 0.17, 0.82, 0.03, m.wood_dark)
    slab('registre', 0.2, 0.13, 0.85, 0.02, m.paper)
    slab('registre_tranche', 0.005, 0.13, 0.86, 0.02, m.red)
    # Tapis rouge de l'allée et dalle funéraire.
    box('tapis', 31.35, 24.5, 32.65, 31.9, 0.004, 0.012, m.rug)
    box('dalle', 31.2, 33.1, 32.8, 34.6, 0.004, 0.012, m.dress)
    box('dalle_croix_v', 31.96, 33.3, 32.04, 34.3, 0.012, 0.016, m.black)
    box('dalle_croix_h', 31.7, 33.6, 32.3, 33.68, 0.012, 0.016, m.black)
    # Bénitier près de la porte.
    cylinder('benitier', 32.6, 35.5, 0.0, 0.55, 0.05, m.dress, n=10)
    cylinder('benitier_vasque', 32.6, 35.5, 0.55, 0.68, 0.06, m.dress, n=12, r1=0.17)


def pew(x0, x1, y, m):
    w = m.wood_dark
    box('banc_siege', x0, y + 0.22, x1, y + 0.66, 0.33, 0.38, w)
    box('banc_dossier', x0, y + 0.66, x1, y + 0.73, 0.38, 0.82, w)
    box('banc_agenouilloir', x0 + 0.05, y + 0.08, x1 - 0.05, y + 0.16, 0.08, 0.13, w)
    for x in (x0, x1 - 0.06):
        box('banc_joue', x, y + 0.08, x + 0.06, y + 0.76, 0.0, 0.88, w)


def flame(x, y, z, r, m, power=12):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=G(x, y, z + r * 1.4), segments=8, ring_count=6)
    ob = bpy.context.active_object
    ob.scale = (1, 1, 2.2)
    ob.data.materials.append(m.flame)
    if power:
        point(x, y, z + r * 3, power)


def point(x, y, z, power, color=(1.0, 0.62, 0.30), radius=0.06):
    lt = bpy.data.lights.new('cierge', 'POINT')
    lt.energy = power
    lt.color = color
    lt.shadow_soft_size = radius
    ob = bpy.data.objects.new('cierge', lt)
    ob.location = G(x, y, z)
    bpy.context.scene.collection.objects.link(ob)


# ---------------------------------------------------------------------------- rendu
def quantize(path):
    """PNG optimisé (la palette avec alpha de Pillow fait des aplats visibles sur la pierre)."""
    from PIL import Image
    im = Image.open(path).convert('RGBA')
    # Couleurs réduites à 256 (octree sur RVB, tramage), alpha gardé sur 8 bits : fidèle et ~2× plus léger.
    q = im.convert('RGB').quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG, kmeans=2)
    out = q.convert('RGBA')
    out.putalpha(im.split()[3])
    out.save(path, optimize=True)


def do_render(kind):
    sc = reset()
    sc.cycles.samples = 16 if QUICK else 40
    sc.cycles.max_bounces = 4
    sc.cycles.transparent_max_bounces = 4
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    m = Mats(kind == 'interieur')
    if kind == 'exterieur':
        add_moonlight()
        build_exterior(m)
        build_ivy(m)
        # Sol invisible à la caméra : renvoie un peu de lumière sur le pied des murs.
        g = box('sol_rebond', 14, 8, 50, 50, -0.02, 0.0, mat_plain('sol', (0.30, 0.30, 0.27), rough=1.0))
        g.visible_camera = False
    else:
        add_moonlight(strength=1.2)
        build_interior(m)
        # Lumière d'ambiance douce (lanternes) au-dessus de la nef.
        lt = bpy.data.lights.new('ambiance', 'AREA')
        lt.energy = 260
        lt.size = 9
        lt.color = (1.0, 0.82, 0.62)
        ob = bpy.data.objects.new('ambiance', lt)
        ob.location = G(32, 28.5, 7.5)
        sc.collection.objects.link(ob)
        # Lueur de la Veille.
        point(32.0, 23.55, 1.2, 45)
    cam = setup_camera(CENTER, W, H, ss=SS)
    pl = placement(cam, W, H)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{kind}.png')
    render(path, W, H, ss=SS)
    if kind == 'exterieur':
        # Ombre portée rendue à part (bâtiment invisible à la caméra mais projetant son ombre) dans ombre.png,
        # au même cadrage : le jeu la pose au sol, sous les personnages ; exterieur.png n'a pas d'ombre au sol.
        # Adoucie : le jeu assombrit déjà le sol, une ombre opaque ferait un trou noir.
        for ob in sc.objects:
            if ob.type == 'MESH':
                ob.visible_camera = False
        bpy.data.objects['sol_rebond'].hide_render = True
        add_shadow_catcher(28, 22, 36, 37, margin=12)
        sc.cycles.samples = 16
        shadow = os.path.join(OUT, 'ombre.png')
        render(shadow, W, H, ss=1)
        shadow_layer(shadow, SHADOW)
    if RAW:
        os.makedirs(RAW, exist_ok=True)
        import shutil
        shutil.copy(path, os.path.join(RAW, f'{kind}_brut.png'))
    quantize(path)
    return pl


def main():
    meta_path = os.path.join(OUT, 'meta.json')
    meta = {'id': 'eglise'}
    if os.path.exists(meta_path):
        meta.update(json.load(open(meta_path)))
    for kind in [] if 'meta' in sys.argv else (ONLY or ['exterieur', 'interieur']):
        meta[kind] = do_render(kind)
        if kind == 'exterieur':
            meta['ombre'] = dict(meta[kind])  # même cadrage
        print(kind, meta[kind])
    meta['origine'] = {'x0': 28, 'y0': 22}  # coin de l'emprise (shared/map.js) au moment du rendu
    meta['lore'] = ['registre']  # le lutrin du rendu remplace l'icône du registre
    meta['flammes'] = {'La Veille': 0.92}  # hauteur (unités) de la coupe sur l'autel
    # Vitraux qui luisent la nuit (vus de dehors) : centre de chaque fenêtre [x, y, z].
    bays = [22.3, 24.95, 27.55, 30.15, 32.75]
    meta['lueurs'] = [[NAVE['x1'], round((bays[i] + bays[i + 1]) / 2, 2), 2.4] for i in range(4)]
    meta['lueurs'] += [[TCX, TOWER['y1'], 4.55]]
    with open(meta_path, 'w') as f:
        json.dump(meta, f, indent=1)
    print(json.dumps(meta))


if __name__ == '__main__':  # importable (matériaux repris par mausolee.py)
    main()
