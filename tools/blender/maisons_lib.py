"""Briques communes des maisons et accessoires du bourg (au-dessus de iso_common.py).

Tout est exprimé en coordonnées de JEU : (x, y, z) avec x vers l'est, y vers le sud, z en hauteur
(1 unité = 1 case). La conversion vers Blender (X = x, Y = -y) est faite ici.
Une case (x, y) occupe le carré [x, x+1] × [y, y+1].

Les textures sont procédurales et calculées sur la position monde (nœud Geometry), donc
les objets peuvent être tournés ou étirés sans déformer les motifs.
"""
import json
import math
import os
import sys

import bpy  # noqa: I001 (bpy doit être importé avant bmesh)
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iso_common import (HPX, add_moonlight, material, placement, render,  # noqa: E402,F401
                        reset, setup_camera, shadow_layer)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'client', 'assets', 'prerendu', 'batiments')
SAMPLES = 48
THREADS = 2
SHADOW_ALPHA = 0.48  # opacité de l'ombre portée pleine (l'église : ≈ 0,45)

# Direction vers la lune (Blender) reprise de iso_common.add_moonlight : sert à prévoir l'ombre portée.
_L = Vector((-0.35, -1.0, 1.15)).normalized()
SHADOW = (-_L.x / _L.z, _L.y / _L.z)  # décalage au sol (jeu) par unité de hauteur


def G(x, y, z=0.0):
    return Vector((x, -y, z))


# ---------------------------------------------------------------------------
# Géométrie
# ---------------------------------------------------------------------------
def _link(name, bm, mat, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if bevel > 0:
        m = ob.modifiers.new('biseau', 'BEVEL')
        m.width = bevel
        m.segments = 1
        m.limit_method = 'ANGLE'
    return ob


def poly(name, verts, faces, mat, bevel=0.0, smooth=False):
    """Maillage quelconque, sommets en coordonnées de jeu."""
    bm = bmesh.new()
    vs = [bm.verts.new(G(*v)) for v in verts]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _link(name, bm, mat, bevel, smooth)


def hexa(name, c, mat, bevel=0.0):
    """Hexaèdre à partir de 8 coins (jeu) : 0-3 face « basse », 4-7 face « haute », même ordre."""
    return poly(name, c, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat, bevel)


def box(name, x0, y0, z0, x1, y1, z1, mat, bevel=0.015):
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    z0, z1 = min(z0, z1), max(z0, z1)
    c = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    return hexa(name, c, mat, bevel)


def beam(name, p0, p1, w, d, normal, mat, bevel=0.012):
    """Poutre de p0 à p1 (jeu), section w (dans le plan) × d (selon `normal`, vers l'extérieur)."""
    p0, p1, n = Vector(p0), Vector(p1), Vector(normal).normalized()
    u = (p1 - p0).normalized()
    v = n.cross(u).normalized() * (w / 2)
    nn = n * d
    c = [p0 - v, p0 + v, p1 + v, p1 - v]
    c = [tuple(q) for q in c] + [tuple(q + nn) for q in c]
    return hexa(name, c, mat, bevel)


def slab(name, quad, thick, mat, bevel=0.0):
    """Plaque épaisse à partir de 4 coins (jeu) ; l'épaisseur part vers -normale (vers le dessous)."""
    q = [Vector(p) for p in quad]
    n = (q[1] - q[0]).cross(q[3] - q[0]).normalized()
    if n.z < 0:
        n = -n
    c = [tuple(p) for p in q] + [tuple(p - n * thick) for p in q]
    return hexa(name, c, mat, bevel)


def cylinder(name, cx, cy, z0, z1, r, mat, n=16, r1=None, axis='z', smooth=True, bevel=0.0):
    """Cylindre (ou tronc de cône) vertical, ou couché selon x / y (alors z0..z1 = étendue sur l'axe, centre (cx, cy) = autres coords)."""
    r1 = r if r1 is None else r1
    verts = []
    for k, rr, h in ((0, r, z0), (1, r1, z1)):
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a) * rr, math.sin(a) * rr
            if axis == 'z':
                verts.append((cx + ca, cy + sa, h))
            elif axis == 'x':
                verts.append((h, cx + ca, cy + sa))
            else:
                verts.append((cx + ca, h, cy + sa))
    faces = [tuple(range(n)), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    ob = poly(name, verts, faces, mat, bevel)
    if smooth:
        ob.data.shade_smooth()
        for i in (0, 1):
            ob.data.polygons[i].use_smooth = False
    return ob


def point_light(name, x, y, z, power, color=(1.0, 0.62, 0.3), radius=0.15):
    li = bpy.data.lights.new(name, 'POINT')
    li.energy = power
    li.color = color
    li.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, li)
    ob.location = G(x, y, z)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------------------
# Matériaux procéduraux
# ---------------------------------------------------------------------------
class _NT:
    """Petit assistant pour écrire des arbres de nœuds lisiblement."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.bsdf = self.nt.nodes['Principled BSDF']
        self.geo = self.n('ShaderNodeNewGeometry')

    def n(self, kind, **props):
        node = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(node, k, v)
        return node

    def link(self, a, b):
        self.nt.links.new(a, b)

    def sep(self):
        s = self.n('ShaderNodeSeparateXYZ')
        self.link(self.geo.outputs['Position'], s.inputs[0])
        return s

    def comb(self, a, b, c=None):
        cmb = self.n('ShaderNodeCombineXYZ')
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                cmb.inputs[i].default_value = v
            else:
                self.link(v, cmb.inputs[i])
        return cmb.outputs[0]

    def math(self, op, a, b=None, clamp=False):
        m = self.n('ShaderNodeMath', operation=op)
        m.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                self.link(v, m.inputs[i])
        return m.outputs[0]

    def noise(self, vec, scale, detail=4.0, rough=0.55):
        t = self.n('ShaderNodeTexNoise')
        if vec is not None:
            self.link(vec, t.inputs['Vector'])
        else:
            self.link(self.geo.outputs['Position'], t.inputs['Vector'])
        t.inputs['Scale'].default_value = scale
        t.inputs['Detail'].default_value = detail
        t.inputs['Roughness'].default_value = rough
        return t

    def ramp(self, fac, stops):
        r = self.n('ShaderNodeValToRGB')
        self.link(fac, r.inputs[0])
        el = r.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (pos, col) in zip(el, stops):
            e.position = pos
            e.color = (*col, 1) if len(col) == 3 else col
        return r.outputs[0]

    def mix(self, fac, a, b):
        m = self.n('ShaderNodeMix', data_type='RGBA', blend_type='MIX')
        for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if isinstance(v, (tuple, list)):
                sock.default_value = (*v, 1) if len(v) == 3 else v
            elif isinstance(v, (int, float)):
                sock.default_value = v
            else:
                self.link(v, sock)
        return m.outputs[2]

    def bump(self, height, strength=0.4, distance=0.05):
        b = self.n('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = distance
        self.link(height, b.inputs['Height'])
        self.link(b.outputs['Normal'], self.bsdf.inputs['Normal'])

    def out(self, color, rough=0.85):
        self.link(color, self.bsdf.inputs['Base Color'])
        if isinstance(rough, (int, float)):
            self.bsdf.inputs['Roughness'].default_value = rough
        else:
            self.link(rough, self.bsdf.inputs['Roughness'])
        return self.m

    def wall_uv(self, sx=1.0, sz=1.0):
        """Coordonnées 2D d'un mur vertical : (x + y, z)."""
        s = self.sep()
        h = self.math('ADD', s.outputs[0], s.outputs[1])
        return self.comb(self.math('MULTIPLY', h, sx), self.math('MULTIPLY', s.outputs[2], sz), 0.0), s

    def grime(self, color, zs, amount=0.55, top=None):
        """Assombrit le bas des murs (éclaboussures) et éventuellement le haut (suie sous l'avant-toit)."""
        s = zs
        g = self.math('SUBTRACT', 1.0, self.math('MULTIPLY', s.outputs[2], 1.6), clamp=True)
        nz = self.noise(None, 6.0, 3.0).outputs[0]
        g = self.math('MULTIPLY', g, self.math('ADD', nz, 0.3), clamp=True)
        dark = self.n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        dark.inputs[0].default_value = 1.0
        self.link(color, dark.inputs[6])
        dark.inputs[7].default_value = (0.35, 0.33, 0.28, 1)
        return self.mix(self.math('MULTIPLY', g, amount), color, dark.outputs[2])


def mat_stone(name='pierre', base=(0.36, 0.34, 0.31), scale=2.6, moss=0.35, mortar=(0.22, 0.21, 0.19)):
    """Moellons irréguliers (Voronoï) avec joints, variation de teinte et mousse au pied."""
    t = _NT(name)
    uv, s = t.wall_uv(1.0, 1.45)
    # le sol/dessus (normale verticale) : on mélange x et y pour garder un motif
    vor = t.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    t.link(uv, vor.inputs['Vector'])
    vor.inputs['Scale'].default_value = scale
    vor.inputs['Randomness'].default_value = 0.85
    vc = t.n('ShaderNodeTexVoronoi', feature='F1')
    t.link(uv, vc.inputs['Vector'])
    vc.inputs['Scale'].default_value = scale
    vc.inputs['Randomness'].default_value = 0.85
    joint = t.math('GREATER_THAN', vor.outputs['Distance'], 0.07)
    # teinte par pierre
    sepc = t.n('ShaderNodeSeparateColor')
    t.link(vc.outputs['Color'], sepc.inputs[0])
    tone = t.ramp(sepc.outputs[0], [(0.0, tuple(c * 0.7 for c in base)), (0.5, base), (1.0, tuple(min(1, c * 1.3) for c in base))])
    nz = t.noise(None, 9.0, 5.0).outputs[0]
    tone = t.mix(t.math('MULTIPLY', nz, 0.35), tone, (0.2, 0.19, 0.17))
    col = t.mix(joint, mortar, tone)
    # mousse au pied du mur et dans les joints
    mz = t.math('SUBTRACT', 1.0, t.math('MULTIPLY', s.outputs[2], 1.2), clamp=True)
    mn = t.noise(None, 3.5, 4.0).outputs[0]
    mmask = t.math('MULTIPLY', mz, t.math('GREATER_THAN', mn, 0.5))
    col = t.mix(t.math('MULTIPLY', mmask, moss), col, (0.12, 0.16, 0.07))
    col = t.grime(col, s, 0.5)
    h = t.math('ADD', t.math('MULTIPLY', joint, 0.6), t.math('MULTIPLY', nz, 0.4))
    t.bump(h, 0.55, 0.04)
    return t.out(col, 0.92)


def mat_plaster(name='enduit', base=(0.72, 0.62, 0.45), pale=(0.80, 0.76, 0.66)):
    """Torchis enduit ocre / blanc cassé, taches, salissures au pied et coulures."""
    t = _NT(name)
    s = t.sep()
    n1 = t.noise(None, 1.6, 3.0).outputs[0]
    n2 = t.noise(None, 14.0, 6.0, 0.6).outputs[0]
    col = t.ramp(n1, [(0.35, base), (0.65, pale)])
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', n2, 0.62), 0.25), col, (0.45, 0.40, 0.32))
    # coulures verticales
    st = t.n('ShaderNodeTexNoise')
    t.link(t.comb(t.math('MULTIPLY', t.math('ADD', s.outputs[0], s.outputs[1]), 7.0), t.math('MULTIPLY', s.outputs[2], 0.6), 0.0), st.inputs['Vector'])
    st.inputs['Scale'].default_value = 2.0
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', st.outputs[0], 0.6), 0.18), col, (0.38, 0.34, 0.28))
    col = t.grime(col, s, 0.65)
    t.bump(n2, 0.25, 0.03)
    return t.out(col, 0.95)


def mat_wood(name='chene', base=(0.17, 0.10, 0.06), light=(0.27, 0.17, 0.10), rough=0.8):
    """Bois sombre : veinage (texture Wave) et usure."""
    t = _NT(name)
    w = t.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL')
    t.link(t.geo.outputs['Position'], w.inputs['Vector'])
    w.inputs['Scale'].default_value = 3.0
    w.inputs['Distortion'].default_value = 9.0
    w.inputs['Detail'].default_value = 4.0
    n = t.noise(None, 22.0, 4.0).outputs[0]
    f = t.math('ADD', t.math('MULTIPLY', w.outputs['Fac'], 0.6), t.math('MULTIPLY', n, 0.4))
    col = t.ramp(f, [(0.2, base), (0.8, light)])
    t.bump(f, 0.3, 0.02)
    return t.out(col, rough)


def mat_planks(name='plancher', base=(0.22, 0.14, 0.08), light=(0.34, 0.22, 0.13), axis='x', width=0.28):
    """Plancher : lames décalées (Brick) avec veinage."""
    t = _NT(name)
    s = t.sep()
    a, b = (s.outputs[0], s.outputs[1]) if axis == 'x' else (s.outputs[1], s.outputs[0])
    br = t.n('ShaderNodeTexBrick')
    t.link(t.comb(a, b, 0.0), br.inputs['Vector'])
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Brick Width'].default_value = 1.6
    br.inputs['Row Height'].default_value = width
    br.inputs['Mortar Size'].default_value = 0.012
    br.inputs['Color1'].default_value = (*base, 1)
    br.inputs['Color2'].default_value = (*light, 1)
    br.inputs['Mortar'].default_value = (0.05, 0.03, 0.02, 1)
    br.offset = 0.37
    n = t.noise(t.comb(t.math('MULTIPLY', a, 1.0), t.math('MULTIPLY', b, 30.0), 0.0), 3.0, 4.0).outputs[0]
    col = t.mix(t.math('MULTIPLY', n, 0.4), br.outputs['Color'], (0.1, 0.06, 0.03))
    t.bump(br.outputs['Fac'], 0.4, 0.02)
    return t.out(col, 0.75)


def mat_flags(name='dallage', base=(0.25, 0.24, 0.22)):
    """Dallage de pierre au sol."""
    t = _NT(name)
    s = t.sep()
    uv = t.comb(s.outputs[0], s.outputs[1], 0.0)
    vor = t.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    t.link(uv, vor.inputs['Vector'])
    vor.inputs['Scale'].default_value = 1.7
    vor.inputs['Randomness'].default_value = 0.5
    vc = t.n('ShaderNodeTexVoronoi', feature='F1')
    t.link(uv, vc.inputs['Vector'])
    vc.inputs['Scale'].default_value = 1.7
    vc.inputs['Randomness'].default_value = 0.5
    sepc = t.n('ShaderNodeSeparateColor')
    t.link(vc.outputs['Color'], sepc.inputs[0])
    tone = t.ramp(sepc.outputs[0], [(0, tuple(c * 0.75 for c in base)), (1, tuple(c * 1.2 for c in base))])
    nz = t.noise(None, 12.0, 4.0).outputs[0]
    tone = t.mix(t.math('MULTIPLY', nz, 0.15), tone, (0.14, 0.13, 0.12))
    joint = t.math('GREATER_THAN', vor.outputs['Distance'], 0.05)
    col = t.mix(joint, (0.1, 0.09, 0.08), tone)
    t.bump(joint, 0.4, 0.03)
    return t.out(col, 0.9)


def mat_roof(name='tuiles', axis='x', base=(0.32, 0.16, 0.09), alt=(0.40, 0.22, 0.12), slate=False, moss=0.4, scale=1.0):
    """Couverture : tuiles plates (ou ardoises) en rangs décalés, mousse et salissures."""
    t = _NT(name)
    s = t.sep()
    if axis == 'd':  # toit conique : coordonnée « horizontale à l'écran »
        along = t.math('MULTIPLY', t.math('SUBTRACT', s.outputs[0], s.outputs[1]), 0.75)
    else:
        along = s.outputs[0] if axis == 'x' else s.outputs[1]
    br = t.n('ShaderNodeTexBrick')
    t.link(t.comb(along, t.math('MULTIPLY', s.outputs[2], 1.35), 0.0), br.inputs['Vector'])
    br.inputs['Scale'].default_value = scale
    br.inputs['Brick Width'].default_value = 0.26 if slate else 0.22
    br.inputs['Row Height'].default_value = 0.13 if slate else 0.15
    br.inputs['Mortar Size'].default_value = 0.008
    br.inputs['Mortar Smooth'].default_value = 0.4
    br.inputs['Color1'].default_value = (*base, 1)
    br.inputs['Color2'].default_value = (*alt, 1)
    br.inputs['Mortar'].default_value = (*(c * 0.35 for c in base), 1)
    br.inputs['Bias'].default_value = 0.0
    br.offset = 0.5
    n = t.noise(None, 2.0, 4.0).outputs[0]
    n2 = t.noise(None, 25.0, 3.0).outputs[0]
    col = t.mix(t.math('MULTIPLY', n2, 0.3), br.outputs['Color'], tuple(c * 0.5 for c in base))
    mm = t.math('MULTIPLY', t.math('GREATER_THAN', n, 0.56), moss)
    col = t.mix(mm, col, (0.13, 0.15, 0.07) if not slate else (0.16, 0.17, 0.12))
    # stries de chaque rang (bord bas de la tuile plus sombre)
    rows = t.math('FRACT', t.math('DIVIDE', t.math('MULTIPLY', s.outputs[2], 1.35 * scale), 0.15 if not slate else 0.13))
    col = t.mix(t.math('MULTIPLY', t.math('LESS_THAN', rows, 0.22), 0.45), col, tuple(c * 0.4 for c in base))
    h = t.math('ADD', br.outputs['Fac'], t.math('MULTIPLY', rows, 0.6))
    t.bump(h, 0.5, 0.03)
    return t.out(col, 0.7 if slate else 0.85)


def mat_iron(name='fer'):
    t = _NT(name)
    n = t.noise(None, 18.0, 4.0).outputs[0]
    col = t.ramp(n, [(0.3, (0.07, 0.07, 0.075)), (0.7, (0.2, 0.12, 0.07))])
    m = t.out(col, 0.55)
    t.bsdf.inputs['Metallic'].default_value = 0.7
    return m


def mat_glow(name, color=(1.0, 0.62, 0.28), strength=4.0, base=(0.25, 0.15, 0.08)):
    """Vitre / braises lumineuses (émission chaude)."""
    t = _NT(name)
    n = t.noise(None, 8.0, 3.0).outputs[0]
    em = t.ramp(n, [(0.3, tuple(c * 0.55 for c in color)), (0.7, color)])
    t.link(em, t.bsdf.inputs['Emission Color'])
    t.bsdf.inputs['Emission Strength'].default_value = strength
    return t.out(t.ramp(n, [(0, base), (1, base)]), 0.4)


def mat_fire(name='feu', strength=12.0):
    m = material(name, (0.9, 0.4, 0.1), 0.5, emission=(1.0, 0.45, 0.12), strength=strength)
    return m


def mat_flat(name, color, rough=0.85):
    return material(name, color, rough)


# ---------------------------------------------------------------------------
# Éléments d'architecture
# ---------------------------------------------------------------------------
def walls_ring(name, x0, y0, x1, y1, z0, z1, t, mat, doors=(), bevel=0.02, sides='nsew'):
    """Quatre murs d'épaisseur t, faces extérieures sur le rectangle [x0,x1]×[y0,y1].
    doors : liste de (côté, a0, a1, hauteur) pour percer une ouverture (côté 'n','s','e','w', a = coordonnée le long du mur)."""
    obs = []

    def segs(side, a0, a1):
        cuts = sorted((d[1], d[2], d[3]) for d in doors if d[0] == side)
        out, cur = [], a0
        for c0, c1, h in cuts:
            out.append((cur, c0, z0, z1))
            if h < z1 - z0:
                out.append((c0, c1, z0 + h, z1))
            cur = c1
        out.append((cur, a1, z0, z1))
        return [s for s in out if s[1] - s[0] > 1e-3]

    for side in sides:
        if side == 'n':
            for a0, a1, za, zb in segs('n', x0, x1):
                obs.append(box(f'{name}_n', a0, y0, za, a1, y0 + t, zb, mat, bevel))
        if side == 's':
            for a0, a1, za, zb in segs('s', x0, x1):
                obs.append(box(f'{name}_s', a0, y1 - t, za, a1, y1, zb, mat, bevel))
        if side == 'w':
            for a0, a1, za, zb in segs('w', y0 + t, y1 - t):
                obs.append(box(f'{name}_w', x0, a0, za, x0 + t, a1, zb, mat, bevel))
        if side == 'e':
            for a0, a1, za, zb in segs('e', y0 + t, y1 - t):
                obs.append(box(f'{name}_e', x1 - t, a0, za, x1, a1, zb, mat, bevel))
    return obs


def gable_roof(name, x0, y0, x1, y1, zb, pitch_deg, mat, axis='x', over=0.35, over_gable=0.3, thick=0.14,
               gable_mat=None, inset=0.0):
    """Toit à deux pans sur [x0,x1]×[y0,y1] posé à la hauteur zb ; faîtage selon `axis`.
    Renvoie (objets, hauteur du faîtage). Les pignons (triangles) sont remplis avec gable_mat."""
    obs = []
    tp = math.tan(math.radians(pitch_deg))
    if axis == 'x':
        half = (y1 - y0) / 2
        ym = (y0 + y1) / 2
        zr = zb + half * tp
        ze = zb - over * tp
        a0, a1 = x0 - over_gable, x1 + over_gable
        obs.append(slab(f'{name}_pan_n', [(a0, y0 - over, ze), (a1, y0 - over, ze), (a1, ym, zr), (a0, ym, zr)], thick, mat))
        obs.append(slab(f'{name}_pan_s', [(a0, y1 + over, ze), (a1, y1 + over, ze), (a1, ym, zr), (a0, ym, zr)], thick, mat))
        if gable_mat is not None:
            for gx in (x0 + inset, x1 - inset):
                obs.append(poly(f'{name}_pignon', [(gx - 0.001, y0, zb), (gx - 0.001, y1, zb), (gx, ym, zr - 0.05)], [(0, 1, 2)], gable_mat))
            # pignons pleins (épaisseur) pour éviter de voir à travers
            for gx in (x0 + inset, x1 - inset):
                obs.append(poly(f'{name}_pg', [(gx - 0.2, y0, zb), (gx - 0.2, y1, zb), (gx - 0.2, ym, zr - 0.05),
                                               (gx, y0, zb), (gx, y1, zb), (gx, ym, zr - 0.05)],
                                [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], gable_mat))
        # faîtière
        obs.append(cylinder(f'{name}_faitiere', ym, zr + 0.02, a0, a1, 0.09, mat, n=8, axis='x'))
    else:
        half = (x1 - x0) / 2
        xm = (x0 + x1) / 2
        zr = zb + half * tp
        ze = zb - over * tp
        a0, a1 = y0 - over_gable, y1 + over_gable
        obs.append(slab(f'{name}_pan_w', [(x0 - over, a0, ze), (x0 - over, a1, ze), (xm, a1, zr), (xm, a0, zr)], thick, mat))
        obs.append(slab(f'{name}_pan_e', [(x1 + over, a0, ze), (x1 + over, a1, ze), (xm, a1, zr), (xm, a0, zr)], thick, mat))
        if gable_mat is not None:
            for gy in (y0 + inset, y1 - inset):
                obs.append(poly(f'{name}_pg', [(x0, gy - 0.2, zb), (x1, gy - 0.2, zb), (xm, gy - 0.2, zr - 0.05),
                                               (x0, gy, zb), (x1, gy, zb), (xm, gy, zr - 0.05)],
                                [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], gable_mat))
        obs.append(cylinder(f'{name}_faitiere', xm, zr + 0.02, a0, a1, 0.09, mat, n=8, axis='y'))
    return obs, zr


def roof_z(x0, y0, x1, y1, zb, pitch_deg, axis, px, py):
    """Hauteur du dessus du toit (sans épaisseur) au point (px, py)."""
    tp = math.tan(math.radians(pitch_deg))
    if axis == 'x':
        return zb + ((y1 - y0) / 2 - abs(py - (y0 + y1) / 2)) * tp
    return zb + ((x1 - x0) / 2 - abs(px - (x0 + x1) / 2)) * tp


def timber_face(name, side, x0, y0, x1, y1, z0, z1, mat, spacing=1.1, braces=True, rail=True, w=0.13, d=0.05,
                skip=(), cross=False):
    """Colombages sur une face (côté 'n','s','e','w' du rectangle) : sablières, poteaux, écharpes en diagonale.
    skip : intervalles (a0, a1) le long de la face sans poteau (fenêtres, porte)."""
    obs = []
    if side in 'ns':
        y = y0 if side == 'n' else y1
        n = (0, -1, 0) if side == 'n' else (0, 1, 0)
        P = lambda a, z: (a, y, z)  # noqa: E731
        a0, a1 = x0, x1
    else:
        x = x0 if side == 'w' else x1
        n = (-1, 0, 0) if side == 'w' else (1, 0, 0)
        P = lambda a, z: (x, a, z)  # noqa: E731
        a0, a1 = y0, y1
    obs.append(beam(f'{name}_sab_b', P(a0, z0 + w / 2), P(a1, z0 + w / 2), w * 1.3, d * 1.3, n, mat))
    obs.append(beam(f'{name}_sab_h', P(a0, z1 - w / 2), P(a1, z1 - w / 2), w * 1.3, d * 1.3, n, mat))
    if rail:
        zm = z0 + (z1 - z0) * 0.48
        obs.append(beam(f'{name}_lisse', P(a0, zm), P(a1, zm), w * 0.9, d, n, mat))
    cnt = max(2, round((a1 - a0) / spacing))
    pos = [a0 + (a1 - a0) * i / cnt for i in range(cnt + 1)]
    pos[0] += w / 2
    pos[-1] -= w / 2
    posts = [p for p in pos if not any(s0 < p < s1 for s0, s1 in skip)]
    for p in posts:
        obs.append(beam(f'{name}_pot', P(p, z0), P(p, z1), w, d * 1.1, n, mat))
    if braces:
        for i in range(len(posts) - 1):
            pa, pb = posts[i], posts[i + 1]
            if any(s0 < (pa + pb) / 2 < s1 for s0, s1 in skip) or pb - pa > spacing * 1.6:
                continue
            if cross:
                obs.append(beam(f'{name}_x1', P(pa, z0 + w), P(pb, z1 - w), w * 0.8, d * 0.9, n, mat))
                obs.append(beam(f'{name}_x2', P(pb, z0 + w), P(pa, z1 - w), w * 0.8, d * 0.9, n, mat))
            elif i % 2 == 0:
                obs.append(beam(f'{name}_ech', P(pa, z0 + w), P(pb, z0 + (z1 - z0) * 0.48), w * 0.8, d * 0.9, n, mat))
            else:
                obs.append(beam(f'{name}_ech', P(pa, z0 + (z1 - z0) * 0.48), P(pb, z0 + w), w * 0.8, d * 0.9, n, mat))
    return obs


def window(name, side, a, zc, wdt, hgt, plane, mats, lit=True, shutters='open', broken=False):
    """Fenêtre sur la face `side` dont le plan est à x (côtés e/w) ou y (n/s) = plane.
    a = centre le long de la face. mats = dict(wood, glow, dark). shutters : 'open', 'closed', 'none'."""
    obs = []
    out = {'n': (0, -1), 's': (0, 1), 'e': (1, 0), 'w': (-1, 0)}[side]
    along = (1, 0) if side in 'ns' else (0, 1)

    def p(u, z, o):
        return (plane * abs(out[0]) + a * along[0] + u * along[0] + o * out[0],
                plane * abs(out[1]) + a * along[1] + u * along[1] + o * out[1], z)

    def pbox(nm, u0, u1, z0, z1, o0, o1, m, bev=0.01):
        A, B = p(u0, z0, o0), p(u1, z1, o1)
        return box(nm, A[0], A[1], A[2], B[0], B[1], B[2], m, bev)

    hw, hh = wdt / 2, hgt / 2
    # vitre (ou trou sombre) légèrement en retrait
    obs.append(pbox(f'{name}_vitre', -hw, hw, zc - hh, zc + hh, 0.0, 0.015, mats['glow'] if lit else mats['dark'], 0))
    # encadrement
    fw = 0.07
    obs.append(pbox(f'{name}_appui', -hw - fw, hw + fw, zc - hh - fw * 1.4, zc - hh, -0.02, 0.09, mats['wood']))
    obs.append(pbox(f'{name}_linteau', -hw - fw, hw + fw, zc + hh, zc + hh + fw * 1.4, -0.02, 0.07, mats['wood']))
    obs.append(pbox(f'{name}_mg', -hw - fw, -hw, zc - hh, zc + hh, -0.02, 0.06, mats['wood']))
    obs.append(pbox(f'{name}_md', hw, hw + fw, zc - hh, zc + hh, -0.02, 0.06, mats['wood']))
    # croisée
    obs.append(pbox(f'{name}_mv', -0.022, 0.022, zc - hh, zc + hh, 0.0, 0.04, mats['wood'], 0))
    obs.append(pbox(f'{name}_mh', -hw, hw, zc - 0.022 + hh * 0.2, zc + 0.022 + hh * 0.2, 0.0, 0.04, mats['wood'], 0))
    if shutters == 'open':
        obs.append(pbox(f'{name}_vg', -hw - fw - hw * 0.98, -hw - fw, zc - hh, zc + hh, 0.02, 0.06, mats['shutter']))
        obs.append(pbox(f'{name}_vd', hw + fw, hw + fw + hw * 0.98, zc - hh, zc + hh, 0.02, 0.06, mats['shutter']))
    elif shutters == 'closed':
        if broken:
            # un volet fermé, l'autre arraché et pendant de travers
            obs.append(pbox(f'{name}_vg', -hw, 0, zc - hh, zc + hh, 0.02, 0.07, mats['shutter']))
            ob = pbox(f'{name}_vd', 0.0, hw, zc - hh * 1.1, zc + hh * 0.6, 0.02, 0.07, mats['shutter'])
            ob.rotation_mode = 'XYZ'
            obs.append(ob)
            pivot = Vector(G(*p(hw, zc - hh, 0.05)))
            _rotate_about(ob, pivot, (Vector(G(*p(0, 0, 1))) - Vector(G(*p(0, 0, 0)))).normalized(), math.radians(-24))
        else:
            obs.append(pbox(f'{name}_vg', -hw, -0.005, zc - hh, zc + hh, 0.02, 0.07, mats['shutter']))
            obs.append(pbox(f'{name}_vd', 0.005, hw, zc - hh, zc + hh, 0.02, 0.07, mats['shutter']))
            obs.append(pbox(f'{name}_barre', -hw, hw, zc - 0.04, zc + 0.04, 0.07, 0.1, mats['wood']))
    return obs


def _rotate_about(ob, pivot, axis, ang):
    from mathutils import Matrix
    M = Matrix.Translation(pivot) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-pivot)
    ob.matrix_world = M @ ob.matrix_world


def door(name, side, a0, a1, plane, h, mats, open_=False):
    """Porte en planches avec encadrement, face `side`, de a0 à a1 le long de la face."""
    obs = []
    out = {'n': (0, -1), 's': (0, 1), 'e': (1, 0), 'w': (-1, 0)}[side]
    along = (1, 0) if side in 'ns' else (0, 1)

    def p(u, z, o):
        return (plane * abs(out[0]) + u * along[0] + o * out[0], plane * abs(out[1]) + u * along[1] + o * out[1], z)

    def pbox(nm, u0, u1, z0, z1, o0, o1, m, bev=0.01):
        A, B = p(u0, z0, o0), p(u1, z1, o1)
        return box(nm, A[0], A[1], A[2], B[0], B[1], B[2], m, bev)

    fw = 0.1
    obs.append(pbox(f'{name}_jg', a0 - fw, a0, 0, h + fw, -0.05, 0.07, mats['wood']))
    obs.append(pbox(f'{name}_jd', a1, a1 + fw, 0, h + fw, -0.05, 0.07, mats['wood']))
    obs.append(pbox(f'{name}_lin', a0 - fw, a1 + fw, h, h + fw * 1.5, -0.05, 0.08, mats['wood']))
    if not open_:
        obs.append(pbox(f'{name}_van', a0, a1, 0.02, h, -0.08, -0.03, mats['door'], 0.005))
        for zz in (0.3, h - 0.3):
            obs.append(pbox(f'{name}_pent', a0 + 0.04, a1 - 0.04, zz - 0.03, zz + 0.03, -0.03, -0.01, mats['iron'], 0))
    return obs


def chimney(name, x0, y0, x1, y1, z0, z1, mat, cap_mat=None):
    obs = [box(name, x0, y0, z0, x1, y1, z1, mat, 0.02)]
    cm = cap_mat or mat
    obs.append(box(f'{name}_chap', x0 - 0.06, y0 - 0.06, z1, x1 + 0.06, y1 + 0.06, z1 + 0.1, cm, 0.01))
    obs.append(box(f'{name}_suie', x0 + 0.08, y0 + 0.08, z1 + 0.1, x1 - 0.08, y1 - 0.08, z1 + 0.101, mat_flat('suie', (0.02, 0.02, 0.02)), 0))
    return obs


# ---------------------------------------------------------------------------
# Mobilier (chaque fonction pose l'objet sur la case (x, y))
# ---------------------------------------------------------------------------
def f_barrel(x, y, M, r=0.3, h=0.72, lying=False, cx=0.5, cy=0.5):
    obs = []
    if lying:
        obs.append(cylinder('tonneau', y + cy, r, x + 0.5 - h / 2, x + 0.5 + h / 2, r, M['wood2'], 14, axis='x'))
        for k in (0.12, 0.88):
            xx = x + 0.5 - h / 2 + h * k
            obs.append(cylinder('cercle', y + cy, r, xx - 0.025, xx + 0.025, r + 0.012, M['iron'], 14, axis='x'))
        return obs
    obs.append(cylinder('tonneau_b', x + cx, y + cy, 0, h / 2, r * 0.88, M['wood2'], 16, r1=r))
    obs.append(cylinder('tonneau_h', x + cx, y + cy, h / 2, h, r, M['wood2'], 16, r1=r * 0.88))
    for zz in (0.08, h / 2 - 0.12, h / 2 + 0.12, h - 0.08):
        rr = r * (0.88 + 0.12 * (1 - abs(zz - h / 2) / (h / 2)))
        obs.append(cylinder('cercle', x + cx, y + cy, zz - 0.025, zz + 0.025, rr + 0.012, M['iron'], 16))
    return obs


def f_table(x, y, M, w=0.8, d=0.8, h=0.5, stools=True):
    cx, cy = x + 0.5, y + 0.5
    obs = [box('plateau', cx - w / 2, cy - d / 2, h - 0.06, cx + w / 2, cy + d / 2, h, M['wood2'], 0.015)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            obs.append(box('pied', cx + sx * (w / 2 - 0.1) - 0.04, cy + sy * (d / 2 - 0.1) - 0.04, 0, cx + sx * (w / 2 - 0.1) + 0.04, cy + sy * (d / 2 - 0.1) + 0.04, h - 0.06, M['wood'], 0.01))
    if stools:
        for dx, dy in ((-0.42, 0.05), (0.42, -0.08)):
            obs.append(cylinder('tabouret', cx + dx, cy + dy, 0.0, 0.3, 0.12, M['wood2'], 10))
    # pichet et écuelle
    obs.append(cylinder('pichet', cx + 0.12, cy - 0.1, h, h + 0.14, 0.05, M['clay'], 10, r1=0.04))
    obs.append(cylinder('ecuelle', cx - 0.15, cy + 0.12, h, h + 0.03, 0.08, M['wood'], 10, r1=0.1))
    return obs


def f_shelf(x, y, M, side='n', w=0.85, h=1.5, depth=0.32):
    """Étagère contre le mur `side` de la case."""
    obs = []
    if side == 'n':
        bx0, by0, bx1, by1 = x + 0.5 - w / 2, y + 0.02, x + 0.5 + w / 2, y + 0.02 + depth
    elif side == 's':
        bx0, by0, bx1, by1 = x + 0.5 - w / 2, y + 0.98 - depth, x + 0.5 + w / 2, y + 0.98
    elif side == 'w':
        bx0, by0, bx1, by1 = x + 0.02, y + 0.5 - w / 2, x + 0.02 + depth, y + 0.5 + w / 2
    else:
        bx0, by0, bx1, by1 = x + 0.98 - depth, y + 0.5 - w / 2, x + 0.98, y + 0.5 + w / 2
    t = 0.04
    if side in 'ns':
        obs.append(box('mont', bx0, by0, 0, bx0 + t, by1, h, M['wood'], 0.008))
        obs.append(box('mont', bx1 - t, by0, 0, bx1, by1, h, M['wood'], 0.008))
    else:
        obs.append(box('mont', bx0, by0, 0, bx1, by0 + t, h, M['wood'], 0.008))
        obs.append(box('mont', bx0, by1 - t, 0, bx1, by1, h, M['wood'], 0.008))
    for i, zz in enumerate((0.1, 0.55, 1.0, h - 0.04)):
        obs.append(box('planche', bx0, by0, zz, bx1, by1, zz + 0.04, M['wood2'], 0.005))
        if zz < h - 0.1:
            # objets : pots, cruches
            for k in range(3):
                f = (k + 0.5) / 3
                px = bx0 + (bx1 - bx0) * f
                py = by0 + (by1 - by0) * f
                if side in 'ns':
                    py = (by0 + by1) / 2
                else:
                    px = (bx0 + bx1) / 2
                if (i + k) % 3 == 2:
                    continue
                obs.append(cylinder('pot', px, py, zz + 0.04, zz + 0.04 + 0.13 + 0.05 * ((i + k) % 2), 0.06, M['clay'] if (i + k) % 2 else M['iron'], 10, r1=0.045))
    return obs


def f_bed(x, y0, y1, M, side_x=0.15):
    """Lit dans le sens y, de la case (x, y0) à (x, y1), tête au nord, collé au mur ouest."""
    bx0, bx1 = x + side_x, x + side_x + 0.75
    by0, by1 = y0 + 0.05, y1 + 0.95
    obs = [box('cadre', bx0, by0, 0.12, bx1, by1, 0.3, M['wood2'], 0.015)]
    for px in (bx0, bx1 - 0.06):
        for py in (by0, by1 - 0.06):
            obs.append(box('pied', px, py, 0, px + 0.06, py + 0.06, 0.32, M['wood'], 0.005))
    obs.append(box('tete', bx0, by0, 0, bx1, by0 + 0.07, 0.7, M['wood'], 0.015))
    obs.append(box('paillasse', bx0 + 0.04, by0 + 0.08, 0.3, bx1 - 0.04, by1 - 0.04, 0.42, M['cloth'], 0.04))
    obs.append(box('couverture', bx0 + 0.02, by0 + 0.6, 0.38, bx1 - 0.02, by1 - 0.02, 0.46, M['blanket'], 0.04))
    obs.append(box('oreiller', bx0 + 0.1, by0 + 0.12, 0.42, bx1 - 0.1, by0 + 0.42, 0.52, M['cloth'], 0.05))
    return obs


def f_hearth(x, y, M, side='n', fire=True, light=60.0):
    """Âtre maçonné contre le mur nord de la case, avec hotte et feu."""
    obs = []
    cx = x + 0.5
    yb = y + 0.0
    obs.append(box('atre_sole', cx - 0.48, yb, 0, cx + 0.48, yb + 0.55, 0.18, M['stone'], 0.02))
    obs.append(box('atre_jg', cx - 0.48, yb, 0.18, cx - 0.34, yb + 0.45, 0.95, M['stone'], 0.02))
    obs.append(box('atre_jd', cx + 0.34, yb, 0.18, cx + 0.48, yb + 0.45, 0.95, M['stone'], 0.02))
    obs.append(box('atre_manteau', cx - 0.55, yb, 0.95, cx + 0.55, yb + 0.5, 1.12, M['wood'], 0.02))
    obs.append(poly('hotte', [(cx - 0.5, yb, 1.12), (cx + 0.5, yb, 1.12), (cx + 0.5, yb + 0.45, 1.12), (cx - 0.5, yb + 0.45, 1.12),
                              (cx - 0.3, yb, 2.2), (cx + 0.3, yb, 2.2), (cx + 0.3, yb + 0.2, 2.2), (cx - 0.3, yb + 0.2, 2.2)],
                    [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['plaster'], 0.01))
    obs.append(box('atre_fond', cx - 0.34, yb, 0.18, cx + 0.34, yb + 0.08, 0.95, M['soot'], 0))
    if fire:
        obs += _fire(cx, yb + 0.28, 0.18, M, light)
    return obs


def _fire(cx, cy, z, M, light=60.0, size=1.0):
    obs = []
    for i, (dx, dy, a) in enumerate(((-0.12, 0.0, 20), (0.12, 0.02, -25), (0.0, -0.05, 90))):
        ob = cylinder('buche', 0, 0, -0.18 * size, 0.18 * size, 0.04 * size, M['wood'], 8, axis='x')
        ob.rotation_euler = (0, 0, math.radians(a))
        ob.location = G(cx + dx * 0.5 * size, cy + dy, z + 0.05 + 0.03 * i)
    obs.append(cylinder('braises', cx, cy, z, z + 0.05, 0.2 * size, M['embers'], 12))
    for dx, dy, hh, rr in ((0, 0, 0.42, 0.11), (-0.08, 0.04, 0.28, 0.07), (0.09, -0.02, 0.32, 0.075)):
        obs.append(cylinder('flamme', cx + dx * size, cy + dy * size, z + 0.04, z + 0.04 + hh * size, rr * size, M['fire'], 10, r1=0.005))
    point_light('feu', cx, cy + 0.1, z + 0.35 * size, light, (1.0, 0.5, 0.18), 0.12)
    return obs


def f_counter(xa, xb, y, M, h=0.68, d=0.55):
    """Comptoir le long de x, des cases xa à xb sur la ligne y."""
    x0, x1 = xa + 0.05, xb + 0.95
    y0, y1 = y + 0.5 - d / 2, y + 0.5 + d / 2
    obs = [box('comptoir', x0, y0 + 0.05, 0, x1, y1 - 0.05, h - 0.06, M['wood2'], 0.02),
           box('comptoir_dessus', x0 - 0.04, y0, h - 0.06, x1 + 0.04, y1, h, M['wood'], 0.015)]
    for k in range(int((x1 - x0) / 0.45)):
        xx = x0 + 0.2 + k * 0.45
        obs.append(box('panneau', xx, y1 - 0.06, 0.08, xx + 0.3, y1 - 0.04, h - 0.14, M['wood'], 0.005))
    obs.append(cylinder('chope', x0 + 0.4, y + 0.5, h, h + 0.12, 0.05, M['clay'], 10))
    obs.append(cylinder('chope', x1 - 0.5, y + 0.45, h, h + 0.12, 0.05, M['clay'], 10))
    obs.append(cylinder('bougie', x1 - 0.2, y + 0.5, h, h + 0.12, 0.025, M['candle'], 8))
    point_light('bougie', x1 - 0.2, y + 0.5, h + 0.2, 4.0, (1.0, 0.7, 0.35), 0.03)
    return obs


def f_anvil(x, y, M):
    cx, cy = x + 0.5, y + 0.5
    obs = [cylinder('billot', cx, cy, 0, 0.42, 0.24, M['wood2'], 12, r1=0.22)]
    obs.append(box('enclume_pied', cx - 0.1, cy - 0.08, 0.42, cx + 0.1, cy + 0.08, 0.55, M['iron'], 0.01))
    obs.append(box('enclume_table', cx - 0.22, cy - 0.1, 0.55, cx + 0.18, cy + 0.1, 0.66, M['iron'], 0.015))
    obs.append(poly('bigorne', [(cx + 0.18, cy - 0.08, 0.58), (cx + 0.18, cy + 0.08, 0.58), (cx + 0.18, cy + 0.08, 0.66), (cx + 0.18, cy - 0.08, 0.66),
                                (cx + 0.4, cy, 0.64)], [(0, 1, 2, 3), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], M['iron']))
    # marteau posé
    obs.append(box('manche', cx - 0.2, cy + 0.0, 0.66, cx + 0.05, cy + 0.03, 0.69, M['wood'], 0.005))
    obs.append(box('tete_marteau', cx - 0.24, cy - 0.03, 0.66, cx - 0.17, cy + 0.06, 0.72, M['iron'], 0.005))
    # baquet d'eau à côté
    obs.append(cylinder('baquet', cx - 0.3, cy + 0.32, 0, 0.28, 0.16, M['wood2'], 12))
    obs.append(cylinder('eau', cx - 0.3, cy + 0.32, 0.24, 0.25, 0.14, M['water'], 12))
    return obs


def f_forge_hearth(xa, xb, y, M, light=180.0):
    """Foyer de forge maçonné (cases xa..xb, ligne y) contre le mur nord, hotte et soufflet."""
    x0, x1 = xa + 0.05, xb + 0.95
    y0, y1 = y + 0.0, y + 0.85
    obs = [box('forge_socle', x0, y0, 0, x1, y1, 0.62, M['stone'], 0.03)]
    obs.append(box('forge_bord', x0, y1 - 0.12, 0.62, x1, y1, 0.72, M['stone'], 0.02))
    obs.append(box('forge_bord', x0, y0, 0.62, x0 + 0.12, y1, 0.72, M['stone'], 0.02))
    obs.append(box('forge_bord', x1 - 0.12, y0, 0.62, x1, y1, 0.72, M['stone'], 0.02))
    obs.append(box('braises', x0 + 0.12, y0 + 0.1, 0.62, x1 - 0.12, y1 - 0.12, 0.68, M['embers'], 0.0))
    for dx, hh in ((0.6, 0.3), (0.9, 0.42), (1.2, 0.26)):
        obs.append(cylinder('flamme', x0 + dx, y0 + 0.45, 0.66, 0.66 + hh, 0.09, M['fire'], 8, r1=0.005))
    # hotte pyramidale
    obs.append(poly('hotte', [(x0 - 0.05, y0, 1.6), (x1 + 0.05, y0, 1.6), (x1 + 0.05, y1 + 0.05, 1.6), (x0 - 0.05, y1 + 0.05, 1.6),
                              (x0 + 0.5, y0, 2.6), (x1 - 0.5, y0, 2.6), (x1 - 0.5, y0 + 0.35, 2.6), (x0 + 0.5, y0 + 0.35, 2.6)],
                    [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['stone'], 0.02))
    obs.append(box('hotte_rebord', x0 - 0.08, y0, 1.52, x1 + 0.08, y1 + 0.08, 1.62, M['iron'], 0.01))
    # soufflet à l'est
    obs.append(poly('soufflet', [(x1 + 0.05, y0 + 0.2, 0.5), (x1 + 0.05, y0 + 0.65, 0.5), (x1 + 0.75, y0 + 0.5, 0.42), (x1 + 0.75, y0 + 0.35, 0.42),
                                 (x1 + 0.05, y0 + 0.2, 0.75), (x1 + 0.05, y0 + 0.65, 0.75), (x1 + 0.75, y0 + 0.5, 0.5), (x1 + 0.75, y0 + 0.35, 0.5)],
                    [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['leather'], 0.01))
    point_light('forge', (x0 + x1) / 2, y0 + 0.55, 1.0, light, (1.0, 0.42, 0.12), 0.3)
    return obs


def f_tools_rack(x, y, M, side='n'):
    """Râtelier d'outils (pinces, marteaux) fixé au mur nord."""
    obs = [box('ratelier', x + 0.05, y + 0.02, 1.2, x + 0.95, y + 0.08, 1.28, M['wood'], 0.005)]
    for k in range(5):
        xx = x + 0.15 + k * 0.17
        obs.append(box('outil', xx, y + 0.06, 0.6 + 0.08 * (k % 2), xx + 0.03, y + 0.09, 1.25, M['iron'] if k % 2 else M['wood'], 0.003))
        obs.append(box('outil_t', xx - 0.03, y + 0.06, 0.55 + 0.08 * (k % 2), xx + 0.06, y + 0.1, 0.65 + 0.08 * (k % 2), M['iron'], 0.004))
    return obs


# ---------------------------------------------------------------------------
# Matériaux par défaut
# ---------------------------------------------------------------------------
def default_mats():
    M = {}
    M['stone'] = mat_stone('pierre', (0.30, 0.285, 0.26), 3.2)
    M['stone_dark'] = mat_stone('pierre_sombre', (0.27, 0.27, 0.27), 2.8, 0.45)
    M['ashlar'] = mat_stone('pierre_taille', (0.46, 0.43, 0.38), 1.2, 0.15)
    M['plaster'] = mat_plaster('enduit_ocre', (0.66, 0.53, 0.34), (0.78, 0.72, 0.60))
    M['plaster_w'] = mat_plaster('enduit_blanc', (0.70, 0.66, 0.56), (0.80, 0.77, 0.70))
    M['wood'] = mat_wood('chene_sombre', (0.09, 0.055, 0.035), (0.16, 0.10, 0.06))
    M['wood2'] = mat_wood('bois_meuble', (0.28, 0.17, 0.09), (0.42, 0.27, 0.15))
    M['door'] = mat_planks('porte', (0.24, 0.14, 0.07), (0.32, 0.19, 0.10), axis='y', width=0.18)
    M['shutter'] = mat_planks('volet', (0.13, 0.17, 0.12), (0.18, 0.21, 0.15), axis='y', width=0.12)
    M['floor'] = mat_planks('plancher', (0.23, 0.15, 0.09), (0.33, 0.22, 0.13))
    M['flags'] = mat_flags('dallage')
    M['iron'] = mat_iron()
    M['glow'] = mat_glow('vitre', (1.0, 0.66, 0.32), 3.0)
    M['dark'] = mat_flat('vitre_noire', (0.02, 0.02, 0.025), 0.3)
    M['embers'] = mat_glow('braises', (1.0, 0.3, 0.06), 4.5, (0.1, 0.03, 0.01))
    M['fire'] = mat_fire('feu', 14.0)
    M['soot'] = mat_flat('suie', (0.02, 0.018, 0.016))
    M['clay'] = mat_flat('terre_cuite', (0.42, 0.22, 0.12), 0.7)
    M['cloth'] = mat_flat('toile', (0.55, 0.50, 0.40), 0.95)
    M['blanket'] = mat_flat('couverture', (0.30, 0.10, 0.08), 0.95)
    M['candle'] = material('cire', (0.9, 0.85, 0.7), 0.5, emission=(1.0, 0.8, 0.5), strength=1.5)
    M['leather'] = mat_flat('cuir', (0.20, 0.11, 0.06), 0.6)
    M['water'] = mat_flat('eau', (0.03, 0.05, 0.06), 0.05)
    return M


# ---------------------------------------------------------------------------
# Cadrage, rendu, export
# ---------------------------------------------------------------------------
def px(x, y, z=0.0):
    """Projection du jeu (pixels monde)."""
    return ((x - y) * 32.0, (x + y) * 16.0 - z * HPX)


def frame_for(objs, margin=6, shadows=True, extra_pts=()):
    """Rectangle d'image (pixels monde) englobant les objets (et leur ombre portée au sol)."""
    us, vs = [], []
    bpy.context.view_layer.update()
    for ob in objs:
        if ob.type != 'MESH':
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            x, y, z = w.x, -w.y, w.z
            for pt in ([(x, y, z)] + ([(x + SHADOW[0] * z, y + SHADOW[1] * z, 0)] if shadows and z > 0 else [])):
                u, v = px(*pt)
                us.append(u)
                vs.append(v)
    for pt in extra_pts:
        u, v = px(*pt)
        us.append(u)
        vs.append(v)
    left = math.floor(min(us)) - margin
    top = math.floor(min(vs)) - margin
    right = math.ceil(max(us)) + margin
    bottom = math.ceil(max(vs)) + margin
    W = right - left
    H = bottom - top
    W += W % 2
    H += H % 2
    return left, top, W, H


def camera_for(left, top, W, H, ss=2):
    """Caméra dont l'image commence exactement au pixel monde (left, top)."""
    uc, vc = left + W / 2, top + H / 2
    # point au sol qui se projette au centre : x - y = uc/32, x + y = vc/16
    a, b = uc / 32.0, vc / 16.0
    cx, cy = (a + b) / 2, (b - a) / 2
    cam = setup_camera((cx, cy, 0.0), W, H, ss)
    pl = placement(cam, W, H)
    return cam, pl


def shadow_catcher(x0, y0, x1, y1, margin=10):
    """Sol qui reçoit les ombres. Par défaut simple sol invisible à la caméra (renvoie la lumière sur le pied
    des murs) ; render_shadow() en fait un capteur d'ombre le temps du rendu de l'ombre portée."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    p = bpy.context.active_object
    p.scale = (x1 - x0 + 2 * margin, y1 - y0 + 2 * margin, 1)
    p.location = G((x0 + x1) / 2, (y0 + y1) / 2, 0)
    p.visible_camera = False
    return p


def render_shadow(path, W, H, catcher, casters, strength=None, samples=16):
    """Ombre portée seule (même cadrage) : les objets projettent leur ombre mais sont invisibles à la caméra.

    Les lumières ponctuelles (feux, lanternes) sont éteintes : seule l'ombre de la lune reste au sol.
    Si strength est donné, le résultat est un calque noir + alpha (iso_common.shadow_layer)."""
    sc = bpy.context.scene
    lights = [o for o in sc.objects if o.type == 'LIGHT' and o.data.type != 'SUN' and not o.hide_render]
    meshes = [o for o in casters if o.type == 'MESH' and o is not catcher and not o.hide_render]
    for o in lights:
        o.hide_render = True
    for o in meshes:
        o.visible_camera = False
    catcher.is_shadow_catcher = True
    catcher.visible_camera = True
    catcher.hide_render = False
    old = sc.cycles.samples
    sc.cycles.samples = samples
    os.makedirs(os.path.dirname(path), exist_ok=True)
    render(path, W, H, 2)
    sc.cycles.samples = old
    catcher.is_shadow_catcher = False
    catcher.visible_camera = False
    for o in meshes:
        o.visible_camera = True
    for o in lights:
        o.hide_render = False
    if strength is not None:
        shadow_layer(path, strength)


def quantize(path, colors=256):
    from PIL import Image
    im = Image.open(path).convert('RGBA')
    q = im.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(path, optimize=True)


def do_render(path, W, H, samples=SAMPLES, quant=True):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = THREADS
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 4
    os.makedirs(os.path.dirname(path), exist_ok=True)
    render(path, W, H, 2)
    if quant:
        quantize(path)


def write_meta(bid, ext_pl, int_pl=None, origin=None, outdir=OUT):
    """meta.json du bâtiment ; les champs existants (lore, flammes, lueurs, intérieur non re-rendu…) sont gardés."""
    d = os.path.join(outdir, bid)
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, 'meta.json')
    meta = json.load(open(path)) if os.path.exists(path) else {}
    meta.update({'id': bid, 'exterieur': ext_pl, 'ombre': dict(ext_pl)})
    if int_pl:
        meta['interieur'] = int_pl
    if origin:
        meta['origine'] = origin
    with open(path, 'w') as f:
        json.dump(meta, f, indent=1)
        f.write('\n')


class Scene:
    """Collecte les objets créés en deux groupes : 'ext' (extérieur seulement), 'int' (intérieur seulement), 'both'."""

    def __init__(self):
        self.groups = {'ext': [], 'int': [], 'both': []}
        self._mark = set(bpy.data.objects.keys())

    def tag(self, group):
        new = [o for o in bpy.data.objects if o.name not in self._mark]
        self.groups[group] += new
        self._mark |= {o.name for o in new}
        return new

    def show(self, mode):
        for g, obs in self.groups.items():
            vis = g == 'both' or g == mode
            for o in obs:
                o.hide_render = not vis


# ---------------------------------------------------------------------------
# Matériaux et éléments ajoutés pour les modèles du grand bourg (tools/blender/bourg.py)
# ---------------------------------------------------------------------------
def mat_thatch(name='chaume', axis='x', base=(0.15, 0.115, 0.07), light=(0.30, 0.23, 0.12), moss=0.5):
    """Chaume : brins dans le sens de la pente (bruit étiré le long du faîtage), vieilli, gris, moussu."""
    t = _NT(name)
    s = t.sep()
    along = s.outputs[0] if axis == 'x' else s.outputs[1]
    # brins : variation rapide le long du faîtage, lente dans la pente
    st = t.noise(t.comb(t.math('MULTIPLY', along, 9.0), t.math('MULTIPLY', s.outputs[2], 0.9), 0.0), 1.0, 3.0, 0.6).outputs[0]
    big = t.noise(None, 1.3, 3.0).outputs[0]
    col = t.ramp(st, [(0.32, tuple(c * 0.45 for c in base)), (0.5, base), (0.68, light)])
    col = t.mix(t.math('MULTIPLY', big, 0.4), col, (0.16, 0.15, 0.13))  # chaume grisé par endroits
    # rangs de bottes (bandes horizontales légèrement plus sombres)
    rows = t.math('FRACT', t.math('MULTIPLY', s.outputs[2], 3.2))
    col = t.mix(t.math('MULTIPLY', t.math('LESS_THAN', rows, 0.12), 0.2), col, tuple(c * 0.5 for c in base))
    mn = t.noise(None, 4.0, 5.0, 0.65).outputs[0]
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', mn, 0.6), moss * 0.6), col, (0.09, 0.11, 0.05))
    t.bump(t.math('ADD', st, t.math('MULTIPLY', rows, 0.3)), 1.0, 0.06)
    return t.out(col, 0.97)


def mat_daub(name='torchis', base=(0.36, 0.29, 0.20), pale=(0.46, 0.39, 0.28)):
    """Torchis brut : terre et paille, enduit écaillé laissant voir le clayonnage par endroits."""
    t = _NT(name)
    s = t.sep()
    n1 = t.noise(None, 2.2, 4.0).outputs[0]
    n2 = t.noise(None, 18.0, 6.0, 0.65).outputs[0]
    col = t.ramp(n1, [(0.3, base), (0.7, pale)])
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', n2, 0.6), 0.3), col, tuple(c * 0.6 for c in base))
    # clayonnage apparent (baguettes tressées horizontales) là où l'enduit est tombé
    hole = t.math('GREATER_THAN', t.noise(None, 1.4, 3.0).outputs[0], 0.6)
    wv = t.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Z')
    t.link(t.comb(t.math('ADD', s.outputs[0], s.outputs[1]), 0.0, s.outputs[2]), wv.inputs['Vector'])
    wv.inputs['Scale'].default_value = 7.0
    wv.inputs['Distortion'].default_value = 2.0
    wattle = t.ramp(wv.outputs['Fac'], [(0.2, (0.06, 0.04, 0.025)), (0.7, (0.22, 0.15, 0.08))])
    col = t.mix(hole, col, wattle)
    col = t.grime(col, s, 0.75)
    t.bump(t.math('ADD', n2, t.math('MULTIPLY', hole, 0.8)), 0.45, 0.04)
    return t.out(col, 0.97)


def mat_boards(name='bardage', base=(0.16, 0.13, 0.10), light=(0.27, 0.23, 0.18), width=0.24):
    """Bardage de planches verticales (grange, écurie) : bois grisé, joints sombres, bas sali."""
    t = _NT(name)
    s = t.sep()
    h = t.math('ADD', s.outputs[0], s.outputs[1])
    br = t.n('ShaderNodeTexBrick')
    t.link(t.comb(s.outputs[2], h, 0.0), br.inputs['Vector'])
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Brick Width'].default_value = 2.6
    br.inputs['Row Height'].default_value = width
    br.inputs['Mortar Size'].default_value = 0.018
    br.inputs['Color1'].default_value = (*base, 1)
    br.inputs['Color2'].default_value = (*light, 1)
    br.inputs['Mortar'].default_value = (0.03, 0.025, 0.02, 1)
    br.offset = 0.31
    n = t.noise(t.comb(t.math('MULTIPLY', h, 2.0), t.math('MULTIPLY', s.outputs[2], 26.0), 0.0), 2.0, 4.0).outputs[0]
    col = t.mix(t.math('MULTIPLY', n, 0.45), br.outputs['Color'], tuple(c * 0.45 for c in base))
    col = t.grime(col, s, 0.7)
    t.bump(t.math('ADD', t.math('MULTIPLY', br.outputs['Fac'], 0.7), t.math('MULTIPLY', n, 0.3)), 0.5, 0.02)
    return t.out(col, 0.9)


def mat_cloth(name='toile_rayee', c1=(0.36, 0.12, 0.08), c2=(0.55, 0.48, 0.36), stripe=0.18, axis='x', stripes=True):
    """Toile d'auvent passée : rayures (ou uni), décolorée et tachée."""
    t = _NT(name)
    s = t.sep()
    a = s.outputs[0] if axis == 'x' else s.outputs[1]
    if stripes:
        band = t.math('LESS_THAN', t.math('FRACT', t.math('DIVIDE', a, stripe * 2)), 0.5)
        col = t.mix(band, c2, c1)
    else:
        col = t.mix(0.0, c1, c1)
    n = t.noise(None, 3.0, 4.0).outputs[0]
    col = t.mix(t.math('MULTIPLY', n, 0.5), col, (0.22, 0.2, 0.17))
    n2 = t.noise(None, 20.0, 3.0).outputs[0]
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', n2, 0.62), 0.4), col, (0.1, 0.09, 0.07))
    t.bump(n2, 0.15, 0.02)
    return t.out(col, 0.95)


def mat_leaves(name='feuillage', c1=(0.07, 0.10, 0.04), c2=(0.17, 0.18, 0.07), autumn=(0.30, 0.17, 0.05), amount=0.25):
    """Feuillage sombre : touffes (Voronoï), quelques taches d'automne, relief fort."""
    t = _NT(name)
    vor = t.n('ShaderNodeTexVoronoi', feature='F1')
    t.link(t.geo.outputs['Position'], vor.inputs['Vector'])
    vor.inputs['Scale'].default_value = 9.0
    n = t.noise(None, 2.0, 3.0).outputs[0]
    sepc = t.n('ShaderNodeSeparateColor')
    t.link(vor.outputs['Color'], sepc.inputs[0])
    col = t.ramp(sepc.outputs[0], [(0.0, tuple(c * 0.6 for c in c1)), (0.5, c1), (1.0, c2)])
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', n, 0.62), min(1.0, amount * 3)), col, autumn)
    t.bump(vor.outputs['Distance'], 1.0, 0.08)
    return t.out(col, 0.9)


def mat_bark(name='ecorce', base=(0.09, 0.075, 0.06)):
    t = _NT(name)
    s = t.sep()
    n = t.noise(t.comb(t.math('MULTIPLY', s.outputs[0], 14.0), t.math('MULTIPLY', s.outputs[1], 14.0),
                       t.math('MULTIPLY', s.outputs[2], 2.0)), 2.0, 5.0).outputs[0]
    col = t.ramp(n, [(0.3, tuple(c * 0.5 for c in base)), (0.7, tuple(c * 1.6 for c in base))])
    t.bump(n, 0.8, 0.04)
    return t.out(col, 0.95)


def thatch_roof(name, x0, y0, x1, y1, zb, pitch, mat, axis='x', over=0.4, over_gable=0.25, thick=0.3, gable_mat=None):
    """Toit de chaume : pans épais aux bords arrondis, faîtage bourré (boudin de chaume)."""
    obs, zr = gable_roof(name, x0, y0, x1, y1, zb, pitch, mat, axis=axis, over=over, over_gable=over_gable, thick=thick,
                         gable_mat=gable_mat)
    for ob in obs:
        if '_pan_' in ob.name:
            m = ob.modifiers.new('arrondi', 'BEVEL')
            m.width = thick * 0.45
            m.segments = 3
    if axis == 'x':
        obs.append(cylinder(f'{name}_boudin', (y0 + y1) / 2, zr + 0.02, x0 - over_gable - 0.04, x1 + over_gable + 0.04,
                            0.17, mat, 12, axis='x'))
    else:
        obs.append(cylinder(f'{name}_boudin', (x0 + x1) / 2, zr + 0.02, y0 - over_gable - 0.04, y1 + over_gable + 0.04,
                            0.17, mat, 12, axis='y'))
    return obs, zr


def dome(name, cx, cy, z0, rx, ry, h, mat, n=20, rings=7):
    """Dôme (demi-ellipsoïde) posé en z0 : voûte d'un four à pain."""
    verts, faces = [], []
    for r in range(rings):
        phi = (math.pi / 2) * r / rings
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((cx + math.cos(a) * math.cos(phi) * rx, cy + math.sin(a) * math.cos(phi) * ry, z0 + math.sin(phi) * h))
    verts.append((cx, cy, z0 + h))
    top = len(verts) - 1
    for r in range(rings - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    for i in range(n):
        faces.append(((rings - 1) * n + i, (rings - 1) * n + (i + 1) % n, top))
    faces.append(tuple(range(n)))
    return poly(name, verts, faces, mat, smooth=True)


def blob(name, cx, cy, cz, r, mat, seed=0, sub=2, rough=0.25, sz=1.0, sx=1.0, sy=1.0):
    """Masse irrégulière (icosphère bosselée) : feuillage, foin, tas."""
    import random
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    for v in bm.verts:
        k = 1.0 + rough * (rnd.random() * 2 - 1)
        v.co = Vector((cx + v.co.x * r * k * sx, -(cy + v.co.y * r * k * sy), cz + v.co.z * r * k * sz))
    return _link(name, bm, mat, smooth=True)
