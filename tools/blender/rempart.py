"""Remparts de Cendrefort : courtine du XIVe siècle rendue par morceaux d'une case (bourg_decor.py).

L'enceinte fait deux cases d'épaisseur : chaque case de mur reçoit l'image 'rempart_<parties>' où une partie est
un côté (n, s, o, e) suivi de 0 (case extérieure, côté campagne) ou 1 (case intérieure, côté bourg) ; les cases
d'angle réunissent deux parties ('n0o1'). Voir rempartKey() dans client/prerendu-decor.js.

Raccords sans couture :
- tout ce qui traverse un bord de case (corps du mur, talus, cordons, parapet, chemin de ronde, garde-corps)
  suit un profil en travers constant ; les détails (merlons, meurtrières, contreforts…) restent dans la case ;
- la maçonnerie est une photo CC0 (Poly Haven, tools/blender/textures/) plaquée en projection cubique sur la
  position monde, de période 2 cases le long du mur : chaque morceau existe en deux phases (parité de la case,
  clé '<parties>_<phase>', choisie par rempartKey() côté client) ; les salissures procédurales (pied, coulures,
  mousse) ont une période d'une case et chaque variante les décale au milieu de la case (nul aux bords) ;
- chaque morceau déborde de 0,02 case sur ses voisines (pas de liseré d'anticrénelage entre deux images) ;
- les cases voisines sont construites en « fantômes » invisibles à la caméra : elles portent ombres, lumière
  renvoyée et occlusion comme dans le jeu, donc l'éclairage ne change pas d'une image à l'autre ;
- dans les angles, les deux murs sont coupés en onglet sur la diagonale du carré d'angle (2×2 cases).

Repère d'un morceau : a le long du mur (0..1 dans la case), d en travers mesuré depuis la campagne
(0 : pied extérieur, 2 : côté bourg ; la case extérieure couvre d 0..1, l'intérieure 1..2), z en hauteur.
"""
import math
import os
import random
import zlib

import maisons_lib as L
from maisons_lib import beam, blob, cylinder, poly

# Courtine basse (les tours de porte restent bien plus hautes) : elle ne doit pas masquer les rues contre l'enceinte.
# Chemin de ronde aussi large que possible dans les deux cases : parapet et garde-corps minces.
RH = 1.5          # niveau du chemin de ronde
FACE = 0.12       # parement extérieur (au-dessus du talus)
INNER = 1.92      # parement intérieur
TALZ = 0.42       # haut du talus (fruit à la base)
PAR = 0.2         # parapet plein au-dessus du chemin de ronde
PI_ = FACE + 0.16  # face intérieure du parapet
GI = INNER - 0.12  # face intérieure (côté chemin) du garde-corps
MERH = 0.3        # hauteur des merlons au-dessus du parapet

SIDES = {'n': ('x', -1), 's': ('x', 1), 'o': ('y', -1), 'e': ('y', 1)}


# ---------------------------------------------------------------------------
# Matériaux
# ---------------------------------------------------------------------------
def _wrapped(t, across):
    """(s, vec3 enroulé, coordonnée le long, coordonnée en travers, |normale z|)."""
    s = t.sep()
    al = s.outputs[0 if across == 'y' else 1]
    ac = s.outputs[1 if across == 'y' else 0]
    u = t.math('MULTIPLY', t.math('ADD', s.outputs[0], s.outputs[1]), 2 * math.pi)
    R = 1.0 / (2 * math.pi)
    nz = t.n('ShaderNodeSeparateXYZ')
    t.link(t.geo.outputs['Normal'], nz.inputs[0])
    flat = t.math('ABSOLUTE', nz.outputs[2])
    return s, u, R, al, ac, flat


def _shift(t, vec, w):
    """Décale le vecteur selon z de w (bruit 3D : un 4D coûterait deux fois plus cher au rendu)."""
    if isinstance(w, (int, float)) and w == 0:
        return vec
    m = t.n('ShaderNodeVectorMath', operation='ADD')
    t.link(vec, m.inputs[0])
    if isinstance(w, (int, float)):
        m.inputs[1].default_value = (0, 0, w)
    else:
        t.link(t.comb(0.0, 0.0, w), m.inputs[1])
    return m.outputs[0]


def _noise(t, vec, w, scale, detail=4.0, rough=0.55):
    n = t.n('ShaderNodeTexNoise')
    t.link(_shift(t, vec, w), n.inputs['Vector'])
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    return n.outputs[0]


def _smooth(t, x, e0, e1):
    """smoothstep(e0, e1, x)."""
    v = t.math('DIVIDE', t.math('SUBTRACT', x, e0), e1 - e0)
    v = t.math('MINIMUM', t.math('MAXIMUM', v, 0.0), 1.0)
    return t.math('MULTIPLY', t.math('MULTIPLY', v, v), t.math('SUBTRACT', 3.0, t.math('MULTIPLY', v, 2.0)))


def _ao(t, col, dist=0.3, lo=0.6):
    ao = t.n('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = dist
    ao.samples = 8
    f = t.math('ADD', lo, t.math('MULTIPLY', ao.outputs['AO'], 1.0 - lo))
    m = t.n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    m.inputs[0].default_value = 1.0
    t.link(col, m.inputs[6])
    t.link(t.comb(f, f, f), m.inputs[7])
    return m.outputs[2]


TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'textures')
PERIOD = 2.0      # la photo de maçonnerie couvre 2 cases le long du mur (2 phases d'images, cf. keys())


def _img(t, name, vec, color=True, proj='BOX'):
    im = L.bpy.data.images.get(name) or L.bpy.data.images.load(os.path.join(TEX, name))
    if not color:
        im.colorspace_settings.name = 'Non-Color'
    n = t.n('ShaderNodeTexImage', projection=proj, extension='REPEAT', interpolation='Cubic')
    n.projection_blend = 0.25
    n.image = im
    t.link(vec, n.inputs['Vector'])
    return n


def _photo_vec(t, phase, period, vscale, extra=None):
    """Coordonnées de la photo : position monde + phase (en cases), période `period` cases, hauteur `vscale`."""
    m = t.n('ShaderNodeMapping')
    t.link(t.geo.outputs['Position'], m.inputs['Vector'])
    m.inputs['Location'].default_value = (phase[0] / period, -phase[1] / period, 0.0)
    m.inputs['Scale'].default_value = (1.0 / period, 1.0 / period, 1.0 / vscale)
    if extra is not None:
        a = t.n('ShaderNodeVectorMath', operation='ADD')
        t.link(m.outputs[0], a.inputs[0])
        t.link(extra, a.inputs[1])
        return a.outputs[0]
    return m.outputs[0]


def _block_lum(t, sepd):
    """Luminance de la photo « stone_block_wall » (très sombre, peu contrastée) ramenée à 0..1."""
    lum = t.math('ADD', t.math('MULTIPLY', sepd.outputs[0], 0.5), t.math('MULTIPLY', sepd.outputs[1], 0.5))
    return t.math('MULTIPLY', t.math('SUBTRACT', lum, 0.024), 1.0 / 0.03, clamp=True)


def mat_rempart(phase=(0, 0), morph=0.0, name=None, ashlar=False):
    """Maçonnerie de moellons en assises : photo CC0 (Poly Haven « castle_wall_varriation ») plaquée en projection
    cubique, période 2 cases le long du mur (phase = coordonnée de la case modulo 2). Joints assombris, teinte
    réchauffée et assombrie (comme la pierre des maisons), relief par la carte de hauteur, puis salissures
    procédurales périodiques (période 1 case) : pied sali, coulures sous le parapet, mousse au pied et sur les dessus.
    morph : décalage des salissures propre à la variante, nul aux bords de case.
    ashlar : pierre de taille (cordons, chaperons, appuis) : photo « stone_block_wall », plus claire."""
    t = L._NT(name or 'rempart_%d%d_%d%s' % (phase[0], phase[1], int(morph * 1000), '_t' if ashlar else ''))
    s, u, R, al_x, ac_x, flat = _wrapped(t, 'y')
    vert = t.math('SUBTRACT', 1.0, flat)
    z = s.outputs[2]
    if ashlar:
        vec = _photo_vec(t, phase, PERIOD, 1.0)
        dif = _img(t, 'stone_block_wall_diff_1k.jpg', vec)
        sepd = t.n('ShaderNodeSeparateColor')
        t.link(dif.outputs['Color'], sepd.inputs[0])
        lum = _block_lum(t, sepd)
        # photo très brune : on en garde la luminance (étalée), teintée en pierre calcaire grise et chaude
        col = t.ramp(lum, [(0.0, (0.08, 0.07, 0.055)), (0.45, (0.25, 0.22, 0.18)), (1.0, (0.42, 0.38, 0.31))])
        height = lum
        mortar = None
    else:
        vec = _photo_vec(t, phase, PERIOD, PERIOD)
        dif = _img(t, 'castle_wall_varriation_diff_1k.jpg', vec)
        disp = _img(t, 'castle_wall_varriation_disp_1k.jpg', vec, color=False)
        height = disp.outputs['Color']
        hs = t.n('ShaderNodeSeparateColor')
        t.link(height, hs.inputs[0])
        height = hs.outputs[0]
        mortar = t.math('SUBTRACT', 1.0, _smooth(t, height, 0.64, 0.75))
        # assombrir et réchauffer : la photo est claire, à joints presque blancs
        g = t.n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        g.inputs[0].default_value = 1.0
        t.link(dif.outputs['Color'], g.inputs[6])
        g.inputs[7].default_value = (0.62, 0.54, 0.43, 1)
        col = t.mix(t.math('MULTIPLY', mortar, 0.85), g.outputs[2], (0.075, 0.064, 0.05))
    cu, su = t.math('MULTIPLY', t.math('COSINE', u), R), t.math('MULTIPLY', t.math('SINE', u), R)
    sn = t.math('SINE', t.math('MULTIPLY', al_x, math.pi))
    w0 = t.math('MULTIPLY', t.math('MULTIPLY', t.math('MULTIPLY', sn, sn), vert), morph)
    third = t.math('ADD', t.math('MULTIPLY', z, 0.6), t.math('MULTIPLY', flat, t.math('MULTIPLY', ac_x, 2.2)))
    big = _noise(t, t.comb(cu, su, t.math('MULTIPLY', z, 0.5)), w0, 2.2, 3.0)
    # coulures sombres : bruit étiré verticalement, plus fort sous le parapet
    st = _noise(t, t.comb(cu, su, t.math('MULTIPLY', z, 0.07)), w0, 5.5, 3.0)
    sw = t.math('MULTIPLY', _smooth(t, z, 0.3, RH - 0.15), t.math('LESS_THAN', z, RH - 0.08))
    streak = t.math('MULTIPLY', t.math('MULTIPLY', _smooth(t, st, 0.5, 0.66), sw), t.math('MULTIPLY', vert, 0.6))
    col = t.mix(streak, col, (0.05, 0.045, 0.036))
    # salissure et humidité au pied (éclaboussures), modulées par un bruit large
    foot = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, _smooth(t, z, 0.03, 0.6)), t.math('ADD', 0.35, big))
    col = t.mix(t.math('MULTIPLY', t.math('MINIMUM', foot, 1.0), 0.7), col, (0.055, 0.05, 0.035))
    # mousse : au pied, dans les joints du bas, et sur les dessus (merlons, appuis, chaperons)
    mn = _noise(t, t.comb(cu, su, third), w0, 3.5, 5.0, 0.65)
    low = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, _smooth(t, z, 0.05, 0.55)), _smooth(t, mn, 0.45, 0.6))
    top = t.math('MULTIPLY', t.math('MULTIPLY', t.math('GREATER_THAN', flat, 0.8), t.math('GREATER_THAN', z, RH + 0.05)),
                 _smooth(t, mn, 0.42, 0.58))
    moss = t.math('ADD', low, top)
    if mortar is not None:
        moss = t.math('ADD', moss, t.math('MULTIPLY', mortar, t.math('MULTIPLY', t.math('SUBTRACT', 1.0, _smooth(t, z, 0.2, 1.1)), 0.9)))
    moss = t.math('MINIMUM', moss, 1.0)
    grain = _noise(t, t.comb(cu, su, third), w0, 30.0, 5.0, 0.6)
    mcol = t.mix(grain, (0.05, 0.065, 0.025), (0.12, 0.14, 0.05))
    col = t.mix(t.math('MULTIPLY', moss, 0.8), col, mcol)
    col = _ao(t, col)
    t.bump(height, 0.9 if not ashlar else 0.5, 0.03)
    return t.out(col, 0.93)


def mat_dalles():
    """Dalles du chemin de ronde : photo CC0 « stone_block_wall » décalée au hasard pour chaque dalle (chaque dalle
    reste dans sa case : pas besoin de motif périodique), teinte grise et chaude, flaques et mousse sombres."""
    t = L._NT('dalles_rempart')
    oi = t.n('ShaderNodeObjectInfo')
    off = t.comb(t.math('MULTIPLY', oi.outputs['Random'], 13.7), t.math('MULTIPLY', oi.outputs['Random'], 7.3), 0.0)
    m = t.n('ShaderNodeMapping')
    t.link(t.geo.outputs['Position'], m.inputs['Vector'])
    m.inputs['Scale'].default_value = (0.8, 0.8, 0.8)
    a = t.n('ShaderNodeVectorMath', operation='ADD')
    t.link(m.outputs[0], a.inputs[0])
    t.link(off, a.inputs[1])
    dif = _img(t, 'stone_block_wall_diff_1k.jpg', a.outputs[0])
    sepd = t.n('ShaderNodeSeparateColor')
    t.link(dif.outputs['Color'], sepd.inputs[0])
    lum = _block_lum(t, sepd)
    lum = t.math('MULTIPLY', lum, t.math('ADD', 0.55, t.math('MULTIPLY', oi.outputs['Random'], 0.75)))
    tone = t.ramp(lum, [(0.0, (0.04, 0.035, 0.03)), (0.4, (0.17, 0.145, 0.115)), (1.0, (0.34, 0.29, 0.225))])
    spot = t.noise(None, 4.0, 4.0).outputs[0]
    col = t.mix(_smooth(t, spot, 0.6, 0.7), tone, (0.07, 0.08, 0.04))      # lichen / mousse
    wet = _smooth(t, t.noise(None, 1.7, 3.0).outputs[0], 0.62, 0.68)
    col = t.mix(t.math('MULTIPLY', wet, 0.6), col, (0.045, 0.042, 0.038))
    col = _ao(t, col, 0.25, 0.5)
    t.bump(lum, 0.5, 0.02)
    return t.out(col, t.math('SUBTRACT', 0.9, t.math('MULTIPLY', wet, 0.65)))


def mats_rempart(M, morph, phase):
    for ac in 'xy':   # un seul matériau sert aux deux directions (projection cubique)
        M['rp_' + ac] = mat_rempart(phase, morph)
        M['rp_g' + ac] = mat_rempart(phase, 0.0) if morph else M['rp_' + ac]   # fantômes
        M['taille_' + ac] = mat_rempart(phase, 0.0, ashlar=True)
    M['dalle'] = mat_dalles()
    M['joint'] = L.mat_flat('joint_dalles', (0.035, 0.035, 0.025), 1.0)
    M['bois_gris'] = L.mat_wood('bois_gris', (0.11, 0.095, 0.075), (0.20, 0.17, 0.13))
    M['trou'] = L.mat_flat('trou', (0.012, 0.010, 0.008), 1.0)
    M['humide'] = L.mat_flat('coulure_humide', (0.075, 0.07, 0.045), 0.45)
    M['corde'] = L.mat_flat('corde_rempart', (0.30, 0.24, 0.15), 0.9)


# ---------------------------------------------------------------------------
# Géométrie : un morceau = un mur (côté, moitié) dans une case, éventuellement coupé en onglet (angle).
# ---------------------------------------------------------------------------
def _clip(sec, lo, hi):
    """Découpe un polygone (d, z) entre d = lo et d = hi (Sutherland-Hodgman)."""
    def cut(pts, keep, inter):
        out = []
        for i in range(len(pts)):
            p, q = pts[i - 1], pts[i]
            if keep(q):
                if not keep(p):
                    out.append(inter(p, q))
                out.append(q)
            elif keep(p):
                out.append(inter(p, q))
        return out

    def at(v):
        return lambda p, q: (v, p[1] + (q[1] - p[1]) * (v - p[0]) / (q[0] - p[0]))
    if lo is not None:
        sec = cut(sec, lambda p: p[0] >= lo, at(lo))
    if hi is not None and sec:
        sec = cut(sec, lambda p: p[0] <= hi, at(hi))
    return sec


class Piece:
    def __init__(self, M, side, half, other=None, mat_key='rp_', cut=None):
        self.M = M
        self.side, self.half = side, half
        self.along, self.outer = SIDES[side]
        across = 'y' if self.along == 'x' else 'x'
        self.stone = M[mat_key + across]
        self.dalle = M['dalle']
        self.taille = M['taille_' + across]
        self.other = other
        self.lo = 0.0 if other is None else float(other[1])     # étendue en a (depuis l'angle)
        self.miter = other is not None and other[1] == half
        self.empty = other is not None and half == 1 and other[1] == 0
        self.flip = other is not None and SIDES[other[0]][1] > 0  # angle du côté a = 1 de la case
        self.ext = 0.02 if mat_key == 'rp_' else -0.03
        self.cut = cut   # (a min, a max) : tronçon partiel (sous l'emprise d'une tour)

    def pt(self, a, d, z):
        """(a depuis l'angle ou dans la case, d, z) -> coordonnées de jeu."""
        at = a - self.lo
        if self.flip:
            at = 1.0 - at
        dl = d - self.half
        c = dl if self.outer < 0 else 1.0 - dl
        return (at, c, z) if self.along == 'x' else (c, at, z)

    def prism(self, name, sec, a0, a1, mat=None, miter=None, clip=True, bevel=0.0):
        """Section (d, z) extrudée le long du mur de a0 à a1 (repère de l'angle) ; en onglet si demandé."""
        miter = self.miter if miter is None else miter
        if clip:
            sec = _clip(sec, self.half if self.half == 1 else None, self.half + 1.0 if self.half == 0 else None)
        if len(sec) < 3:
            return None
        if a1 - a0 < 1e-4:
            return None
        # bords de case : le morceau déborde un peu sur la voisine (même maçonnerie), sinon l'anticrénelage du bord
        # laisse un liseré transparent entre deux images ; les fantômes sont raccourcis d'autant (pas de faces confondues)
        if not miter and abs(a0 - self.lo) < 1e-6:
            a0 -= self.ext
        if abs(a1 - self.lo - 1.0) < 1e-6:
            a1 += self.ext
        n = len(sec)
        verts, faces = [], []
        for d, z in sec:
            verts.append(self.pt(max(a0, d) if miter else a0, d, z))
        for d, z in sec:
            verts.append(self.pt(a1, d, z))
        faces.append(tuple(range(n)))
        faces.append(tuple(range(n, 2 * n)))
        faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        if miter:
            faces = faces[1:]   # pas de face sur l'onglet (cachée dans l'autre mur)
        return poly(name, verts, faces, mat or self.stone, bevel)

    def box(self, name, a0, a1, d0, d1, z0, z1, mat=None, bevel=0.0, miter=False, clip=False):
        return self.prism(name, [(d0, z0), (d1, z0), (d1, z1), (d0, z1)], a0, a1, mat, miter, clip, bevel)

    def beam(self, name, p0, p1, w, dd, mat, bevel=0.006):
        """Poutre entre deux points (a, d, z)."""
        q0, q1 = self.pt(*p0), self.pt(*p1)
        ax = (q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2])
        nrm = (0, 0, 1) if abs(ax[2]) < 0.7 * math.hypot(*ax) else ((1, 0, 0) if self.along == 'x' else (0, 1, 0))
        return beam(name, q0, q1, w, dd, nrm, mat, bevel)

    @property
    def a_range(self):
        if self.cut:
            return max(self.lo, self.cut[0]), min(self.lo + 1.0, self.cut[1])
        return self.lo, self.lo + 1.0


def body(P, rnd):
    """Profil continu : talus, corps, cordons, parapet, chemin de ronde, garde-corps."""
    if P.empty:
        return
    a0, a1 = P.a_range
    P.prism('corps', [(0.0, 0.0), (INNER, 0.0), (INNER, RH - 0.12), (FACE, RH - 0.12), (FACE, TALZ)], a0, a1)
    P.prism('boudin', [(FACE - 0.035, TALZ - 0.005), (FACE + 0.02, TALZ - 0.005), (FACE + 0.02, TALZ + 0.05),
                       (FACE - 0.035, TALZ + 0.05)], a0, a1, P.taille)
    P.prism('cordon', [(FACE - 0.045, RH - 0.22), (FACE + 0.02, RH - 0.22), (FACE + 0.02, RH - 0.12),
                       (FACE - 0.045, RH - 0.12), (FACE - 0.05, RH - 0.15)], a0, a1, P.taille)
    P.prism('parapet', [(FACE + 0.003, RH - 0.14), (PI_, RH - 0.14), (PI_, RH + PAR - 0.04), (FACE + 0.003, RH + PAR - 0.04)], a0, a1)
    P.prism('appui', [(FACE - 0.012, RH + PAR - 0.06), (PI_ + 0.012, RH + PAR - 0.06), (PI_ + 0.012, RH + PAR - 0.01),
                      (FACE + PI_ * 0.5 - FACE * 0.5, RH + PAR + 0.012), (FACE - 0.012, RH + PAR - 0.01)], a0, a1, P.taille)
    # chemin de ronde : lit de mortier sombre, puis dalles (une rangée par case en travers, 2 ou 3 le long),
    # chaque dalle un peu plus haute ou plus basse que ses voisines ; les joints tombent sur les bords de case
    P.prism('lit_dalles', [(PI_ - 0.01, RH - 0.14), (GI + 0.01, RH - 0.14), (GI + 0.01, RH - 0.03), (PI_ - 0.01, RH - 0.03)],
            a0, a1, P.M['joint'])
    ds0, ds1 = max(PI_ - 0.01, P.half), min(GI + 0.01, P.half + 1.0)
    # deux rangées de dalles par case en travers (une seule dans les angles), joints décalés d'une rangée à l'autre
    rows = [(ds0, ds1)] if P.miter else [(ds0, (ds0 + ds1) / 2 + rnd.uniform(-0.06, 0.06)), None]
    if rows[-1] is None:
        rows[-1] = (rows[0][1], ds1)
    g = 0.008
    for r0, r1 in rows:
        n = rnd.choice((2, 3, 3, 4))
        cuts = [a0] + sorted(a0 + (k + rnd.uniform(-0.3, 0.3)) / n for k in range(1, n)) + [a1]
        if P.miter:   # dans l'angle, la première dalle part de l'onglet et doit dépasser la diagonale
            cuts = [a0, a1] if r1 + 0.3 > a1 else [a0, rnd.uniform(r1 + 0.12, a1 - 0.15), a1]
        for c0, c1 in zip(cuts, cuts[1:]):
            mit = P.miter and c0 == a0
            top = RH - rnd.uniform(0.0, 0.018)
            P.box('dalle', c0 + (0 if mit else g), c1 - g, r0 + (g if r0 > PI_ else 0), r1 - (g if r1 < GI else 0),
                  RH - 0.06, top, P.dalle, bevel=0.012, miter=mit)
    gap = getattr(P, 'gc_gap', None)
    spans = [(a0, a1)] if gap is None else [(a0, gap[0]), (gap[1], a1)]
    for s0, s1 in spans:
        if s1 - s0 < 1e-3:
            continue
        mit = P.miter if s0 == a0 else False
        P.prism('garde_corps', [(GI, RH - 0.14), (INNER + 0.008, RH - 0.14), (INNER + 0.008, RH + 0.07), (GI, RH + 0.07)], s0, s1, miter=mit)
        P.prism('chaperon_gc', [(GI - 0.014, RH + 0.05), (INNER + 0.022, RH + 0.05), (INNER + 0.022, RH + 0.1),
                                ((GI + INNER) / 2, RH + 0.12), (GI - 0.014, RH + 0.1)], s0, s1, P.taille, miter=mit)
    # socle intérieur : un rang de pierres un peu saillant au pied côté bourg
    P.prism('socle_int', [(INNER - 0.05, 0.0), (INNER + 0.03, 0.0), (INNER + 0.03, 0.16), (INNER - 0.05, 0.19)], a0, a1)


def merlon(P, name, a0, a1, rnd, top=None, chip=True, slit=False, miter=False):
    """Merlon de a0 à a1 (repère de l'angle), coiffé d'un chaperon en bâtière ; parfois ébréché."""
    zb = RH + PAR - 0.05
    zt = top if top is not None else RH + PAR + MERH + rnd.uniform(-0.06, 0.05)
    c0 = c1 = 0.0
    if chip and rnd.random() < 0.45:
        if rnd.random() < 0.5:
            c0 = rnd.uniform(0.05, 0.13)
        else:
            c1 = rnd.uniform(0.05, 0.13)
    dz = rnd.uniform(0.07, 0.13) if (c0 or c1) else 0.0
    P.box(name, a0, a1, FACE + 0.003, PI_, zb, zt - dz, miter=miter)
    if c0 or c1:   # une pierre manque à un coin : le haut est plus étroit, sans chaperon de ce côté
        P.box(name + '_haut', a0 + c0, a1 - c1, FACE + 0.003, PI_, zt - dz - 0.02, zt, miter=miter and not c0)
    if slit:   # archère dans le merlon, à étrier
        m = (a0 + a1) / 2
        P.box('archere_m', m - 0.014, m + 0.014, FACE - 0.004, PI_ + 0.004, zb + 0.06, zt - 0.08, P.M['trou'])
        P.box('etrier', m - 0.035, m + 0.035, FACE - 0.004, PI_ + 0.004, zb + 0.06, zb + 0.1, P.M['trou'])
    if top is None and rnd.random() < 0.18:   # chaperon tombé : dessus brut, quelques pierres
        for k in range(3):
            u = a0 + c0 + (a1 - c1 - a0 - c0) * (k + rnd.uniform(0.1, 0.4)) / 3
            P.box('moellon', u, u + rnd.uniform(0.08, 0.14), FACE + 0.02, PI_ - 0.02, zt - 0.01, zt + rnd.uniform(0.02, 0.05),
                  bevel=0.012)
        return
    P.prism('chaperon', [(FACE - 0.014, zt - 0.015), (PI_ + 0.014, zt - 0.015), (PI_ + 0.014, zt + 0.02),
                         ((FACE + PI_) / 2, zt + 0.065), (FACE - 0.014, zt + 0.02)], a0 + c0, a1 - c1, P.taille,
            miter=miter and not c0, clip=False)


def merlons_plain(P, rnd, slit_prob=0.25):
    """Un merlon par case (créneau à cheval sur le bord de case), largeur et hauteur un peu irrégulières."""
    if P.empty:
        return
    a0, a1 = P.a_range
    if P.half != 0:
        return
    if P.miter:   # merlon d'angle, en onglet
        merlon(P, 'merlon_angle', a0, a0 + 0.74 + rnd.uniform(-0.03, 0.03), rnd, top=RH + PAR + MERH + 0.04,
               chip=False, miter=True)
        return
    m0 = a0 + 0.2 + rnd.uniform(0.0, 0.08)
    m1 = a0 + 0.72 + rnd.uniform(0.0, 0.08)
    merlon(P, 'merlon', m0, m1, rnd, slit=rnd.random() < slit_prob)


def putlogs(P, rnd, face='out', n=None):
    """Trous de boulin (échafaudage de construction) : petits carrés sombres en rangs."""
    a0, _ = P.a_range
    rows = (0.68, 1.02) if face == 'out' else (0.5, 0.92)
    n = rnd.randint(0, 3) if n is None else n
    for _ in range(n):
        z = rnd.choice(rows) + rnd.uniform(-0.02, 0.02)
        a = a0 + rnd.uniform(0.12, 0.88)
        s = 0.045
        if face == 'out':
            P.box('boulin', a - s / 2, a + s / 2, FACE - 0.004, FACE + 0.05, z, z + s, P.M['trou'])
        else:
            P.box('boulin', a - s / 2, a + s / 2, INNER - 0.05, INNER + 0.004, z, z + s, P.M['trou'])


def proud_stones(P, rnd, face='out', n=3):
    """Quelques pierres un peu saillantes (parement irrégulier) qui accrochent la lumière."""
    a0, _ = P.a_range
    for _ in range(n):
        w = rnd.uniform(0.1, 0.22)
        a = a0 + rnd.uniform(0.08, 0.92 - w)
        z = (TALZ + 0.1 if face == 'out' else 0.3) + rnd.uniform(0.0, RH - 0.6 - TALZ)
        h = rnd.uniform(0.07, 0.11)
        o = rnd.uniform(0.008, 0.018)
        if face == 'out':
            P.box('saillie', a, a + w, FACE - o, FACE + 0.05, z, z + h, bevel=0.006)
        else:
            P.box('saillie', a, a + w, INNER - 0.05, INNER + o, z, z + h, bevel=0.006)


# ---------------------------------------------------------------------------
# Variantes
# ---------------------------------------------------------------------------
def v_archere(P, rnd):
    """Archère cruciforme dans la courtine, encadrée de pierre de taille."""
    a = P.lo + 0.5 + rnd.uniform(-0.06, 0.06)
    z0, z1 = 0.58, 1.14
    T = P.taille
    P.box('archere', a - 0.017, a + 0.017, FACE - 0.006, FACE + 0.1, z0, z1, P.M['trou'])
    P.box('croisillon', a - 0.05, a + 0.05, FACE - 0.006, FACE + 0.1, 0.87, 0.895, P.M['trou'])
    P.box('oeillet', a - 0.04, a + 0.04, FACE - 0.006, FACE + 0.1, z0, z0 + 0.04, P.M['trou'])
    for k, (zz0, zz1) in enumerate(((z0 - 0.05, z0 + 0.08), (z0 + 0.08, z0 + 0.22), (z0 + 0.22, z0 + 0.37), (z0 + 0.37, z0 + 0.5), (z0 + 0.5, z1 + 0.05))):
        w = 0.1 if k % 2 else 0.13
        P.box('jambage', a - 0.017 - w, a - 0.017, FACE - 0.012, FACE + 0.05, zz0, zz1 - 0.005, T, 0.006)
        P.box('jambage', a + 0.017, a + 0.017 + (0.13 if k % 2 else 0.1), FACE - 0.012, FACE + 0.05, zz0, zz1 - 0.005, T, 0.006)


def v_contrefort(P, rnd):
    """Contrefort à deux ressauts et glacis, posé sur le talus côté campagne."""
    a = P.lo + 0.5 + rnd.uniform(-0.04, 0.04)
    w = 0.24
    sec = [(-0.25, 0.0), (FACE + 0.05, 0.0), (FACE + 0.05, RH - 0.2), (-0.1, 1.02), (-0.1, 0.68), (-0.22, 0.58)]
    P.prism('contrefort', sec, a - w, a + w, clip=False)


def v_casse(P, rnd):
    """Merlon écroulé : moignon déchiqueté, pierres tombées sur le chemin de ronde et au pied, lézarde."""
    a0 = P.lo
    m0, m1 = a0 + 0.22, a0 + 0.76
    zb = RH + PAR - 0.05
    P.box('moignon', m0, m1, FACE + 0.003, PI_, zb, zb + 0.08)
    x = m0
    while x < m1 - 0.04:
        w = rnd.uniform(0.07, 0.16)
        h = rnd.uniform(0.03, 0.22) * (1.0 - abs((x - (m0 + m1) / 2)) * 1.4)
        P.box('debris_m', x, min(x + w, m1), FACE + 0.003 + rnd.uniform(0, 0.03), PI_ - rnd.uniform(0, 0.04),
              zb + 0.06, zb + 0.08 + max(0.02, h), bevel=0.01)
        x += w + 0.005
    # pierres tombées sur le chemin de ronde et au pied (côté campagne)
    for i in range(5):
        a = a0 + rnd.uniform(0.2, 0.8)
        d = rnd.uniform(PI_ + 0.08, PI_ + 0.5)
        q = P.pt(a, d, RH)
        blob('pierre_tombee', q[0], q[1], q[2] + 0.02, rnd.uniform(0.04, 0.07), P.stone, seed=i + 11, rough=0.3, sz=0.6, sx=1.3)
    for i in range(6):
        a = a0 + rnd.uniform(0.15, 0.85)
        d = rnd.uniform(-0.35, -0.02)
        q = P.pt(a, d, 0)
        blob('eboulis', q[0], q[1], 0.02, rnd.uniform(0.045, 0.085), P.stone, seed=i + 31, rough=0.3, sz=0.55, sx=1.4)
    # lézarde en zigzag sous la brèche
    a, z = a0 + 0.5, RH - 0.25
    while z > 0.6:
        a2, z2 = a + rnd.uniform(-0.07, 0.07), z - rnd.uniform(0.1, 0.18)
        P.beam('lezarde', (a, FACE - 0.003, z), (a2, FACE - 0.003, z2), 0.012, 0.004, P.M['trou'], 0)
        a, z = a2, z2


def v_machicoulis(P, rnd):
    """Parapet sur mâchicoulis : corbeaux à trois ressauts, parapet en encorbellement, un merlon dessus."""
    a0 = P.lo
    e0, e1 = a0 + 0.05, a0 + 0.95
    out = -0.13
    for a in (e0 + 0.02, a0 + 0.5 - 0.035, e1 - 0.09):
        for k, (dd, z0) in enumerate(((FACE - 0.05, RH - 0.5), (FACE - 0.1, RH - 0.38), (out, RH - 0.24))):
            P.box('corbeau', a, a + 0.07, dd, FACE + 0.05, z0, z0 + 0.125, P.taille, 0.008)
    # dalle des mâchicoulis (assommoirs entre les corbeaux, sombres vus d'en bas)
    P.box('assommoir', e0 + 0.08, e1 - 0.08, out + 0.005, FACE - 0.01, RH - 0.13, RH - 0.115, P.M['trou'])
    P.box('parapet_mach', e0, e1, out, PI_ - 0.02, RH - 0.115, RH + PAR - 0.04, bevel=0.004)
    P.box('appui_mach', e0 - 0.01, e1 + 0.01, out - 0.012, PI_ - 0.008, RH + PAR - 0.06, RH + PAR, P.taille, 0.004)
    zb, zt = RH + PAR - 0.05, RH + PAR + MERH + 0.03
    m0, m1 = a0 + 0.24, a0 + 0.76
    P.box('merlon_mach', m0, m1, out + 0.003, PI_ - 0.02, zb, zt)
    P.prism('chaperon', [(out - 0.014, zt - 0.015), (PI_ - 0.006, zt - 0.015), (PI_ - 0.006, zt + 0.02),
                         ((out + PI_) / 2, zt + 0.07), (out - 0.014, zt + 0.02)], m0, m1, P.taille, clip=False)
    m = (m0 + m1) / 2
    P.box('archere_m', m - 0.014, m + 0.014, out - 0.004, PI_, zb + 0.06, zt - 0.08, P.M['trou'])


def v_echafaudage(P, rnd):
    """Échafaudage de réfection accroché au parement (perches, boulins, platelages, poulie)."""
    a0 = P.lo
    W, B = P.M['bois_gris'], P.M['boards']
    dout = -0.36
    poles = (a0 + 0.12, a0 + 0.88)
    for a in poles:
        P.beam('perche', (a, dout, 0.0), (a + rnd.uniform(-0.02, 0.02), dout + 0.03, RH + 0.7), 0.06, 0.06, W)
    for z in (0.66, 1.16):
        P.beam('longeron', (poles[0] - 0.06, dout - 0.03, z), (poles[1] + 0.06, dout - 0.03, z + rnd.uniform(-0.02, 0.02)),
               0.035, 0.035, W)
        for a in (poles[0] + 0.03, a0 + 0.5, poles[1] - 0.03):
            P.box('boulin_bois', a - 0.018, a + 0.018, dout - 0.05, FACE + 0.03, z - 0.035, z, W, 0.004)
            P.box('boulin', a - 0.025, a + 0.025, FACE - 0.004, FACE + 0.03, z - 0.04, z + 0.005, P.M['trou'])
        for k in range(3):   # trois planches, un peu décalées
            d0 = dout - 0.03 + k * (FACE - dout) / 3
            P.box('planche', poles[0] - 0.04 + rnd.uniform(-0.03, 0.03), poles[1] + 0.04 + rnd.uniform(-0.03, 0.03), d0 + 0.006,
                  d0 + (FACE - dout) / 3 - 0.006, z, z + 0.035, B, 0.004)
    P.beam('echarpe', (poles[0], dout - 0.05, 0.05), (poles[1], dout - 0.05, 1.14), 0.035, 0.03, W)
    # potence et poulie en tête, corde qui pend
    top = RH + 0.7
    P.beam('potence', (poles[1], dout + 0.03, top - 0.05), (poles[1], dout - 0.22, top - 0.05), 0.035, 0.035, W)
    q = P.pt(poles[1], dout - 0.2, top - 0.12)
    cylinder('poulie', q[0], q[1], q[2] - 0.04, q[2] + 0.04, 0.035, P.M['iron'] if 'iron' in P.M else W, 10)
    P.beam('corde', (poles[1], dout - 0.24, top - 0.12), (poles[1] - 0.04, dout - 0.24, 0.35), 0.01, 0.01, P.M['corde'], 0)
    q = P.pt(poles[1] - 0.04, dout - 0.24, 0.2)
    cylinder('seau', q[0], q[1], 0.18, 0.33, 0.07, W, 10, r1=0.085)
    # pierres neuves au pied, prêtes à monter
    for i in range(3):
        q = P.pt(a0 + 0.3 + i * 0.13, dout + 0.08, 0)
        L.box('moellon_neuf', q[0] - 0.06, q[1] - 0.05, 0.0 + i % 2 * 0.0, q[0] + 0.06, q[1] + 0.05, 0.08, P.taille, 0.01)
    # quelques pierres plus claires (reprise de maçonnerie) sous le platelage haut
    for i in range(4):
        a = a0 + 0.2 + i * 0.16 + rnd.uniform(-0.03, 0.03)
        z = 0.88 + rnd.uniform(-0.08, 0.08)
        P.box('reprise', a, a + 0.13, FACE - 0.01, FACE + 0.05, z, z + 0.1, P.taille, 0.005)


def v_arc(P, rnd, door=False):
    """Arc de décharge (ou poterne) sur le parement intérieur."""
    a = P.lo + 0.5
    T = P.taille
    r, zs = 0.3, 0.5
    n = 11
    for i in range(n):
        t0, t1 = math.pi * i / n + 0.012, math.pi * (i + 1) / n - 0.012
        ro = r + rnd.uniform(0.08, 0.12)
        c = []
        for dd in (INNER - 0.02, INNER + 0.016):
            for tt, rr in ((t0, r), (t1, r), (t1, ro), (t0, ro)):
                c.append(P.pt(a - math.cos(tt) * rr, dd, zs + math.sin(tt) * rr))
        L.hexa('claveau', c, T, 0.005)
    for s in (-1, 1):
        for k in range(3):
            P.box('piedroit', a + s * r - (0.1 if s < 0 else 0), a + s * r + (0.0 if s < 0 else 0.1), INNER - 0.02, INNER + 0.012,
                  k * zs / 3, (k + 1) * zs / 3 - 0.008, T, 0.004)
    if door:
        D = P.M['door']
        P.box('poterne_noir', a - r + 0.01, a + r - 0.01, INNER - 0.02, INNER + 0.004, 0.0, zs, P.M['trou'])
        P.box('porte', a - r + 0.03, a + r - 0.03, INNER - 0.02, INNER + 0.006, 0.0, zs, D)
        for k in range(5):
            th = math.pi * (k + 0.5) / 5
            P.box('tympan', a - math.cos(th) * (r - 0.03) - 0.05, a - math.cos(th) * (r - 0.03) + 0.05, INNER - 0.02,
                  INNER + 0.006, zs, zs + math.sin(th) * (r - 0.03), D)
        for z in (0.15, 0.48):
            P.box('penture', a - r + 0.05, a + 0.05, INNER, INNER + 0.012, z, z + 0.03, P.M['iron'])
        P.box('seuil', a - r - 0.02, a + r + 0.02, INNER - 0.02, INNER + 0.12, 0.0, 0.04, T, 0.005)
    else:   # remplissage en retrait, plus sombre
        P.box('tympan_sombre', a - r + 0.01, a + r - 0.01, INNER - 0.02, INNER + 0.002, 0.0, zs, P.stone)


def v_gargouille(P, rnd):
    """Gargouille d'évacuation du chemin de ronde côté bourg, longue traînée humide et mousse dessous."""
    a = P.lo + rnd.uniform(0.35, 0.65)
    P.box('gargouille', a - 0.04, a + 0.04, INNER - 0.05, INNER + 0.2, RH - 0.25, RH - 0.17, P.taille, 0.01)
    P.box('rigole', a - 0.018, a + 0.018, INNER + 0.0, INNER + 0.205, RH - 0.172, RH - 0.165, P.M['trou'])
    # traînée humide qui s'évase vers le bas
    verts, faces = [], []
    zt, zb = RH - 0.26, 0.5 + rnd.uniform(-0.1, 0.1)
    k = 8
    for i in range(k + 1):
        z = zt + (zb - zt) * i / k
        w = 0.025 + 0.05 * (i / k) ** 0.7 + rnd.uniform(-0.008, 0.008)
        c = a + rnd.uniform(-0.015, 0.015)
        verts += [P.pt(c - w, INNER + 0.004, z), P.pt(c + w, INNER + 0.004, z)]
    for i in range(k):
        faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    poly('coulure', verts, faces, P.M['humide'])
    q = P.pt(a, INNER + 0.06, 0)
    blob('mousse', q[0], q[1], 0.0, 0.12, L.mat_flat('mousse_r', (0.06, 0.08, 0.03), 0.95), seed=3, rough=0.3, sz=0.35, sx=1.5)


def v_echelle(P, rnd):
    """Échelle de bois appuyée côté bourg, le garde-corps ouvert à son arrivée."""
    a = P.lo + 0.5
    W = P.M['bois_gris']
    P.gc_gap = (a - 0.17, a + 0.17)
    dfoot = INNER + 0.5
    for s in (-0.11, 0.11):
        P.beam('montant', (a + s, dfoot, 0.0), (a + s, INNER + 0.03, RH + 0.32), 0.04, 0.035, W)
    for i in range(1, 9):
        f = i / 9.4
        d = dfoot + (INNER + 0.03 - dfoot) * f
        z = (RH + 0.32) * f
        P.box('barreau', a - 0.11, a + 0.11, d - 0.012, d + 0.012, z - 0.012, z + 0.012, W)


def v_encombre(P, rnd):
    """Chemin de ronde encombré : pierres de jet, seau, tonnelet."""
    a0 = P.lo
    for i in range(7):
        a = a0 + 0.3 + rnd.uniform(-0.12, 0.12)
        d = 1.25 + rnd.uniform(-0.12, 0.12)
        q = P.pt(a, d, RH)
        blob('pierre_jet', q[0], q[1], RH + 0.05 + (0.05 if i > 4 else 0), rnd.uniform(0.05, 0.07), P.taille, seed=i + 50,
             rough=0.25, sz=0.85)
    q = P.pt(a0 + 0.7, 1.35, RH)
    for o in L.f_barrel(0, 0, P.M, r=0.12, h=0.32, cx=q[0], cy=q[1]):
        o.location.z += RH
    q = P.pt(a0 + 0.55, 1.55, RH)
    cylinder('seau', q[0], q[1], RH, RH + 0.13, 0.065, P.M['wood'], 10, r1=0.075)


# ---------------------------------------------------------------------------
# Clés, construction d'une case et de ses voisines fantômes
# ---------------------------------------------------------------------------
# (suffixe, genre, poids). Les faces cachées à la caméra (dehors des murs nord et ouest, dedans des murs sud et est)
# ont moins de variantes : seuls le dessus (merlons, chemin de ronde) s'y voit.
VARIANTS = {
    'vu0': [('', 'uni', 4), ('.1', 'uni', 3), ('.2', 'archere', 2), ('.3', 'contrefort', 2), ('.4', 'casse', 1),
            ('.5', 'machicoulis', 1), ('.6', 'echafaudage', 1)],
    'cache0': [('', 'uni', 4), ('.1', 'uni', 3), ('.2', 'casse', 1), ('.3', 'machicoulis', 1)],
    'vu1': [('', 'uni', 4), ('.1', 'uni', 3), ('.2', 'arc', 1), ('.3', 'poterne', 1), ('.4', 'gargouille', 2),
            ('.5', 'echelle', 1), ('.6', 'encombre', 1)],
    'cache1': [('', 'uni', 4), ('.1', 'uni', 3), ('.2', 'encombre', 1)],
}
VISIBLE = {('s', 0), ('e', 0), ('n', 1), ('o', 1)}


def _walls():
    """WALLS de shared/map.js : les angles n'existent qu'à une phase (parité de leurs coordonnées)."""
    import re
    src = open(os.path.join(L.ROOT, 'shared', 'map.js')).read()
    m = re.search(r'WALLS = \{ x0: (\d+), y0: (\d+), x1: (\d+), y1: (\d+) \}', src)
    return tuple(int(v) for v in m.groups())


def keys():
    """{clé (sans 'rempart_') : (parties, genre, poids)}.
    Clé : '<parties>_<phase>[.variante]'. La photo de maçonnerie a une période de 2 cases : la phase est la parité
    de la coordonnée le long du mur (x pour n/s, y pour o/e) ; dans les angles, '<x%2><y%2>'."""
    out = {}
    for side in 'nsoe':
        for h in (0, 1):
            vs = VARIANTS[('vu' if (side, h) in VISIBLE else 'cache') + str(h)]
            for ph in (0, 1):
                for suf, kind, w in vs:
                    out['%s%d_%d%s' % (side, h, ph, suf)] = (side + str(h), kind, w)
    x0, y0, x1, y1 = _walls()
    for a, b in (('n', 'o'), ('n', 'e'), ('s', 'o'), ('s', 'e')):
        for ha in (0, 1):
            for hb in (0, 1):
                y = y0 + ha if a == 'n' else y1 - ha
                x = x0 + hb if b == 'o' else x1 - hb
                out['%s%d%s%d_%d%d' % (a, ha, b, hb, x % 2, y % 2)] = ('%s%d%s%d' % (a, ha, b, hb), 'angle', 1)
    return out


def _parts(parts):
    return [(parts[i], int(parts[i + 1])) for i in range(0, len(parts), 2)]


def build(M, parts, kind, seed, mat_key='rp_', cut=None, ext=None):
    """Construit la case 'parts' (en (0, 0)) avec la variante 'kind' ; cut : tronçon partiel le long du mur."""
    rnd = random.Random(seed)
    ps = _parts(parts)
    for i, (side, half) in enumerate(ps):
        other = ps[1 - i] if len(ps) == 2 else None
        P = Piece(M, side, half, other, mat_key, cut)
        if ext is not None:
            P.ext = ext
        if P.empty:
            continue
        if kind == 'echelle' and half == 1:
            v_echelle(P, rnd)
        body(P, rnd)
        merlons_plain(P, rnd, 0.2 if kind == 'uni' else 0.0) if kind not in ('casse', 'machicoulis') else None
        if mat_key != 'rp_' or cut:
            continue    # fantôme ou tronçon sous une tour : profil et merlons suffisent
        if half == 0 and other is None:
            putlogs(P, rnd, 'out')
            proud_stones(P, rnd, 'out', rnd.randint(2, 4))
        if half == 1 and other is None:
            putlogs(P, rnd, 'in', rnd.randint(0, 2))
            proud_stones(P, rnd, 'in', rnd.randint(1, 3))
        fn = {'archere': v_archere, 'contrefort': v_contrefort, 'casse': v_casse, 'machicoulis': v_machicoulis,
              'echafaudage': v_echafaudage, 'arc': v_arc, 'poterne': lambda P, r: v_arc(P, r, True),
              'gargouille': v_gargouille, 'encombre': v_encombre}.get(kind)
        if fn:
            fn(P, rnd)


def _key_at(x, y, n=12):
    def part(v, a, b):
        return a + '0' if v == 0 else a + '1' if v == 1 else b + '0' if v == n - 1 else b + '1' if v == n - 2 else ''
    if not (0 <= x < n and 0 <= y < n):
        return ''
    return part(y, 'n', 's') + part(x, 'o', 'e')


def _pos_of(parts, n=12):
    x = y = n // 2
    for side, half in _parts(parts):
        if side == 'n':
            y = half
        elif side == 's':
            y = n - 1 - half
        elif side == 'o':
            x = half
        else:
            x = n - 1 - half
    return x, y


def rempart(M, parts, kind, key):
    seed = zlib.crc32(key.encode())
    morph = 0.0 if kind == 'angle' else ((seed % 1000) / 1000.0 - 0.5) * 0.7
    ph = key.split('.')[0].split('_')[1]
    if len(ph) == 2:
        phase = (int(ph[0]), int(ph[1]))
    else:
        phase = (int(ph), 0) if SIDES[parts[0]][0] == 'x' else (0, int(ph))
    mats_rempart(M, morph, phase)
    build(M, parts, kind, seed)
    # voisines fantômes : ombres, lumière renvoyée et occlusion continues d'une image à l'autre
    mark = set(L.bpy.data.objects.keys())
    x, y = _pos_of(parts)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            k = _key_at(x + dx, y + dy)
            if (dx or dy) and k:
                before = set(L.bpy.data.objects.keys())
                build(M, k, 'uni', 7, 'rp_g')
                for o in L.bpy.data.objects:
                    if o.name not in before:
                        o.location.x += dx
                        o.location.y -= dy
    for o in L.bpy.data.objects:
        if o.name not in mark:
            o.visible_camera = False
            o['fantome'] = True


# ---------------------------------------------------------------------------
# Tour de courtine : tour ronde 3×3 cases à cheval sur l'enceinte (même emprise que les tours de porte), saillante
# d'une case côté campagne, plus basse que les tours de porte. Rendue comme un bâtiment (bourg.py, 'tour_courtine_<côté>').
# Les tronçons de courtine sous l'emprise sont rendus avec la tour (les cases de mur y deviennent celles du bâtiment).
# Coordonnées locales : emprise [0, 3]², centre (1,5 ; 1,5) au milieu de la case extérieure du mur.
# Condition : la coordonnée du coin le long du mur est paire (phase de la maçonnerie, voir keys()).
TOUR_R = 1.42     # rayon du fût
TOUR_H = 3.5      # haut du fût (courtine : RH = 1,5 ; tours de porte : 6,6)


def _ring(name, cx, cy, z0, z1, r0, r1, a0, a1, mat, bevel=0.006):
    """Secteur de couronne (merlon, console) entre les angles a0 et a1 (radians, repère du jeu)."""
    c = []
    for z in (z0, z1):
        for rr, aa in ((r0, a0), (r1, a0), (r1, a1), (r0, a1)):
            c.append((cx + math.cos(aa) * rr, cy + math.sin(aa) * rr, z))
    return L.hexa(name, c, mat, bevel)


def _slot(name, cx, cy, r, ang, wdt, za, zb, mat):
    """Fente sombre plaquée sur le fût (archère, trou de boulin)."""
    a = math.radians(ang)
    px_, py_ = cx + math.cos(a) * r, cy + math.sin(a) * r
    tx, ty = -math.sin(a), math.cos(a)
    verts = [(px_ - tx * wdt, py_ - ty * wdt, za), (px_ + tx * wdt, py_ + ty * wdt, za),
             (px_ + tx * wdt, py_ + ty * wdt, zb), (px_ - tx * wdt, py_ - ty * wdt, zb)]
    return poly(name, verts, [(0, 1, 2, 3)], mat)


def tour_courtine(M, side):
    rnd = random.Random(zlib.crc32(('tour_' + side).encode()))
    mats_rempart(M, 0.0, (0, 0))
    troncons(M, side, '-+', rnd)
    cx = cy = 1.5
    r, hz = TOUR_R, TOUR_H
    st, T = M['rp_y'], M['taille_y']
    cylinder('talus', cx, cy, 0.0, 0.62, r + 0.16, st, 48, r1=r)
    cylinder('fut', cx, cy, 0.6, hz, r, st, 48)
    cylinder('cordon', cx, cy, RH + 0.3, RH + 0.38, r + 0.035, T, 48)
    # mâchicoulis : consoles à deux ressauts, puis parapet en encorbellement crénelé
    n = 22
    for k in range(n):
        a = 2 * math.pi * k / n
        _ring('console', cx, cy, hz - 0.42, hz - 0.22, r - 0.05, r + 0.08, a - 0.055, a + 0.055, T)
        _ring('console', cx, cy, hz - 0.22, hz, r - 0.05, r + 0.16, a - 0.055, a + 0.055, T)
    cylinder('assommoirs', cx, cy, hz - 0.012, hz, r + 0.15, M['trou'], 48)
    cylinder('parapet', cx, cy, hz, hz + 0.32, r + 0.17, st, 48)
    cylinder('appui', cx, cy, hz + 0.3, hz + 0.36, r + 0.19, T, 48)
    nm = 14
    for k in range(nm):
        a = 2 * math.pi * (k + 0.5) / nm
        w = math.pi / nm * 0.55 * rnd.uniform(0.9, 1.05)
        top = hz + 0.36 + 0.3 + rnd.uniform(-0.03, 0.03)
        _ring('merlon', cx, cy, hz + 0.34, top, r - 0.02, r + 0.17, a - w, a + w, st)
        _ring('chaperon', cx, cy, top - 0.01, top + 0.05, r - 0.035, r + 0.185, a - w - 0.01, a + w + 0.01, T)
    # toit conique d'ardoise, en retrait derrière les créneaux (comme à Carcassonne)
    zr = hz + 0.45
    cylinder('toit', cx, cy, zr, zr + 2.35, r - 0.02, M['roof'], 48, r1=0.03)
    cylinder('egout', cx, cy, zr - 0.06, zr + 0.04, r, M['roof'], 48, r1=r - 0.08)
    cylinder('epi', cx, cy, zr + 2.3, zr + 2.75, 0.025, M['iron'], 8)
    for end in '-+':
        porte_chemin(M, side, end, rnd)
    # archères à étrier sur la moitié tournée vers la caméra (sud-est), à deux niveaux
    for ang, z0 in ((-20, 1.0), (40, 0.9), (100, 1.05), (10, 2.45), (70, 2.5)):
        ang += rnd.uniform(-6, 6)
        _slot('archere', cx, cy, r + 0.008, ang, 0.025, z0, z0 + 0.55, M['trou'])
        _slot('croisillon', cx, cy, r + 0.009, ang, 0.06, z0 + 0.24, z0 + 0.27, M['trou'])
    # trous de boulin en spirale (échafaudage de construction)
    for k in range(7):
        z = 0.95 + k * 0.27
        _slot('boulin', cx, cy, r + 0.004, -40 + k * 26, 0.03, z, z + 0.06, M['trou'])


# ---------------------------------------------------------------------------
# Raccord du chemin de ronde aux tours (tours de courtine et tours de porte, emprise 3×3, centre (1,5 ; 1,5)).
# Côté d'où arrive la courtine ('-' : depuis les coordonnées basses le long du mur, '+' : depuis les hautes) :
# tronçons de mur sous l'emprise jusqu'au centre de la tour, puis un avant-corps carré plaqué contre le fût, dont la
# face (à 0,12 du bord de l'emprise) porte une porte en arc au niveau des dalles, avec seuil de pierre.
def _repere(side):
    """(axe le long du mur, base, signe) : coordonnée en travers locale = base + signe × d (d du profil)."""
    return {'n': ('x', 1.0, 1.0), 's': ('x', 2.0, -1.0), 'o': ('y', 1.0, 1.0), 'e': ('y', 2.0, -1.0)}[side]


def _loc(side, a, d, z):
    along, base, sg = _repere(side)
    c = base + sg * d
    return (a, c, z) if along == 'x' else (c, a, z)


def troncons(M, side, ends, rnd):
    """Tronçons de courtine sous l'emprise d'une tour : case du bord entière, case du milieu jusqu'au centre."""
    rows = {'n': ((1, 'n0'), (2, 'n1')), 's': ((1, 's0'), (0, 's1')), 'o': ((1, 'o0'), (2, 'o1')),
            'e': ((1, 'e0'), (0, 'e1'))}[side]
    along = _repere(side)[0]
    if ends == '-+':   # courtine des deux côtés : les trois cases entières
        tiles = ((0, None), (1, None), (2, None))
    else:
        tiles = ((0, None), (1, (0.0, 0.5))) if ends == '-' else ((2, None), (1, (0.5, 1.0)))
    for k, cut in tiles:
        for c, parts in rows:
            dx, dy = (k, c) if along == 'x' else (c, k)
            before = set(L.bpy.data.objects.keys())
            # cases du bord : débord de 0,02 (vers la case de mur voisine comme vers la case du milieu) ;
            # case du milieu raccourcie d'autant : pas de faces confondues entre tronçons
            build(M, parts, 'uni', rnd.randrange(1 << 30), cut=cut, ext=-0.02 if k == 1 else 0.02)
            for o in L.bpy.data.objects:
                if o.name not in before:
                    o.location.x += dx
                    o.location.y -= dy


def porte_chemin(M, side, end, rnd, top=None):
    """Avant-corps et porte en arc au bout du chemin de ronde, contre le fût de la tour."""
    st, T = M['rp_y'], M['taille_y']
    sgn = -1.0 if end == '-' else 1.0
    face = 0.12 if end == '-' else 2.88           # face de l'avant-corps, le long du mur
    back = 1.5                                    # noyée dans le fût
    top = top if top is not None else RH + 1.3
    dm = (PI_ + GI) / 2                            # axe du chemin de ronde
    e0, e1 = dm - 0.47, dm + 0.47                  # avant-corps : juste la largeur de la porte et de son arc

    def B(name, a0, a1, d0, d1, z0, z1, mat, bevel=0.0):
        p0, p1 = _loc(side, a0, d0, z0), _loc(side, a1, d1, z1)
        return L.box(name, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], mat, bevel)

    def A(a_off):   # position le long du mur : décalage depuis la face, positif vers le chemin de ronde
        return face + sgn * a_off

    # avant-corps posé sur le mur, dans l'axe du chemin de ronde, chaperon de pierre de taille
    B('avant_corps', face, back, e0, e1, RH - 0.2, top, st)
    B('chaperon_ac', A(0.03), back, e0 - 0.03, e1 + 0.03, top, top + 0.06, T, 0.01)
    B('glacis_ac', A(0.01), back, e0 + 0.05, e1 - 0.05, top + 0.06, top + 0.11, T, 0.01)
    # porte : baie sombre, vantail de bois, arc de claveaux, seuil au niveau des dalles
    w, h = 0.28, 0.72                              # demi-largeur, hauteur des piédroits
    zs = RH
    B('baie', A(0.006), A(-0.05), dm - w, dm + w, zs, zs + h, M['trou'])
    n = 7
    for i in range(n):   # arc plein cintre dans la baie (noir) puis claveaux autour
        t0, t1 = math.pi * i / n, math.pi * (i + 1) / n
        c = []
        for aa in (A(0.006), A(-0.05)):
            for tt, rr in ((t0, 0.0), (t0, w), (t1, w), (t1, 0.0)):
                c.append(_loc(side, aa, dm - math.cos(tt) * rr, zs + h + math.sin(tt) * rr))
        L.hexa('baie_arc', c, M['trou'], 0)
    for i in range(n):
        t0, t1 = math.pi * i / n + 0.02, math.pi * (i + 1) / n - 0.02
        ro = w + rnd.uniform(0.09, 0.12)
        c = []
        for aa in (A(0.022), A(-0.03)):
            for tt, rr in ((t0, w), (t1, w), (t1, ro), (t0, ro)):
                c.append(_loc(side, aa, dm - math.cos(tt) * rr, zs + h + math.sin(tt) * rr))
        L.hexa('claveau', c, T, 0.004)
    for s_ in (-1, 1):   # piédroits en pierre de taille
        for k in range(3):
            z0 = zs + k * h / 3
            dd0, dd1 = (dm - w - 0.1, dm - w) if s_ < 0 else (dm + w, dm + w + 0.1)
            B('piedroit', A(0.02), A(-0.03), dd0, dd1, z0, z0 + h / 3 - 0.008, T, 0.004)
    # vantail entrouvert : planches sombres en retrait
    B('vantail', A(-0.02), A(-0.045), dm - w + 0.02, dm + 0.06, zs + 0.01, zs + h + 0.12, M['door'])
    for z in (zs + 0.15, zs + 0.5):
        B('penture', A(-0.015), A(-0.025), dm - w + 0.03, dm + 0.03, z, z + 0.03, M['iron'])
    B('seuil', A(0.09), A(-0.04), dm - w - 0.06, dm + w + 0.06, zs - 0.03, zs + 0.025, T, 0.008)
