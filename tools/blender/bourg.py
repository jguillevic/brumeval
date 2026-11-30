"""Modèles de bâtiments réutilisables du grand bourg (docs/village-spec.md, section 1).

Usage :  /home/user/blender-venv/bin/python tools/blender/bourg.py [modele ...] [--samples N] [--rapide] [--sans-interieur]
         (modele = id de MODELES, ou id_orientation, p. ex. maison_b ; sans argument : tout)

Chaque modèle est construit dans l'orientation `_a` (grand côté selon x, porte sur le bord y = y1), coin (0, 0) à
l'origine ; l'orientation `_b` est la même géométrie transposée (x <-> y : porte sur le bord x = x1). La lumière ne
tourne pas, donc la face de la porte passe de la face éclairée (gauche) à la face dans l'ombre (droite).
Une graine (stable) par modèle / orientation / variante fait varier fenêtres, volets, enduit, cheminée, mousse.

Sorties : client/assets/prerendu/batiments/<id>_<a|b>[.n]/{exterieur,ombre[,interieur]}.png + meta.json
  {"id", "modele", "orientation", "taille", "porte", "origine": {"x0": 0, "y0": 0}, "exterieur", "ombre",
   "interieur"?, "meubles"?, "variantes"? (sur le premier : nombre de variantes <id>_<o>, <id>_<o>.1…), "variante"?}
"""
import json
import math
import os
import random
import shutil
import sys
import zlib

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maisons_lib as L  # noqa: E402
import rempart as R  # noqa: E402
from maisons_lib import beam, box, cylinder, point_light, poly  # noqa: E402

T = 0.42      # épaisseur des murs
LOW = 0.3     # murs arasés de la vue intérieure

# id : (largeur x, profondeur y) en orientation a, porte (le long du bord), entrée, variantes
MODELES = {
    'masure': dict(taille=(4, 3), porte=1),
    'maison_petite': dict(taille=(4, 4), porte=1, variantes=2),
    'maison': dict(taille=(5, 4), porte=2, variantes=2),
    'maison_haute': dict(taille=(6, 5), porte=2),
    'maison_pierre': dict(taille=(5, 5), porte=2),
    'grange': dict(taille=(8, 5), porte=3),
    'ecurie': dict(taille=(7, 4), porte=3),
    # tours de porte : un rendu par tour (côté d'où arrive la courtine), _a pour les portes nord et sud,
    # _b (transposé) pour les portes ouest (n1, n2) et est (s1, s2) ; porche face y1 en _a, face x1 en _b
    'tour_porte_n1': dict(taille=(3, 3), porte=1),
    'tour_porte_n2': dict(taille=(3, 3), porte=1),
    'tour_porte_s1': dict(taille=(3, 3), porte=1),
    'tour_porte_s2': dict(taille=(3, 3), porte=1),
    # tours rondes le long des courtines (rempart.py) : un rendu par côté de l'enceinte, tronçons de mur compris
    'tour_courtine_n': dict(taille=(3, 3), porte=1, unique=True),
    'tour_courtine_s': dict(taille=(3, 3), porte=1, unique=True),
    'tour_courtine_o': dict(taille=(3, 3), porte=1, unique=True),
    'tour_courtine_e': dict(taille=(3, 3), porte=1, unique=True),
    'boulangerie': dict(taille=(6, 5), porte=2, entree=True),
    'echoppe': dict(taille=(5, 5), porte=2, entree=True),
}

# Mobilier des intérieurs, orientation a (en b : x et y échangés). Cases intérieures : 1..w-2 × 1..h-2.
MEUBLES = {
    'boulangerie': [('four', 4, 1), ('petrin', 2, 1), ('petrin', 3, 1), ('etagere', 1, 1),
                    ('comptoir', 3, 3), ('comptoir', 4, 3), ('sacs', 1, 3)],
    'echoppe': [('etagere', 1, 1), ('etagere', 2, 1), ('coffre', 3, 1), ('comptoir', 1, 2), ('comptoir', 2, 2),
                ('tonneau', 1, 3)],
}

SHUTTERS = [((0.13, 0.17, 0.12), (0.18, 0.21, 0.15)),   # vert passé
            ((0.20, 0.08, 0.06), (0.27, 0.12, 0.09)),   # sang de bœuf
            ((0.10, 0.12, 0.16), (0.15, 0.17, 0.21)),   # bleu ardoise
            ((0.17, 0.15, 0.12), (0.24, 0.21, 0.17)),   # bois gris
            ((0.27, 0.19, 0.08), (0.34, 0.25, 0.12))]   # ocre délavé
PLASTERS = [((0.66, 0.53, 0.34), (0.78, 0.72, 0.60)),   # ocre
            ((0.68, 0.64, 0.55), (0.79, 0.76, 0.69)),   # blanc cassé
            ((0.52, 0.50, 0.45), (0.63, 0.61, 0.56)),   # gris de cendre
            ((0.60, 0.46, 0.38), (0.71, 0.60, 0.52))]   # rosé terne


class Ctx:
    def __init__(self, mid, orient, variant):
        self.mid, self.orient, self.variant = mid, orient, variant
        self.swap = orient == 'b'
        self.seed = zlib.crc32(f'{mid}_{orient}.{variant}'.encode())
        self.rng = random.Random(self.seed)

    def ax(self, a):
        return {'x': 'y', 'y': 'x'}.get(a, a) if self.swap else a


def make_mats(C, roof='tile', plaster=None, shutter=None, moss=None):
    rng = C.rng
    M = L.default_mats()
    sh = SHUTTERS[shutter if shutter is not None else rng.randrange(len(SHUTTERS))]
    M['shutter'] = L.mat_planks('volet', sh[0], sh[1], axis=C.ax('y'), width=0.12)
    M['door'] = L.mat_planks('porte', (0.20, 0.12, 0.06), (0.28, 0.17, 0.09), axis=C.ax('y'), width=0.18)
    M['floor'] = L.mat_planks('plancher', (0.23, 0.15, 0.09), (0.33, 0.22, 0.13), axis=C.ax('x'))
    pl = PLASTERS[plaster if plaster is not None else rng.randrange(len(PLASTERS))]
    M['plaster'] = L.mat_plaster('enduit', pl[0], pl[1])
    M['daub'] = L.mat_daub('torchis')
    M['boards'] = L.mat_boards('bardage')
    M['glow'] = L.mat_glow('vitre', (1.0, 0.64, 0.3), 2.2)
    mo = moss if moss is not None else rng.uniform(0.35, 0.75)
    if roof == 'slate':
        M['roof'] = L.mat_roof('ardoise', C.ax('x'), (0.12, 0.13, 0.15), (0.17, 0.18, 0.2), slate=True, moss=mo * 0.8)
    elif roof == 'thatch':
        M['roof'] = L.mat_thatch('chaume', C.ax('x'), moss=mo)
    else:
        b = rng.choice([(0.27, 0.135, 0.075), (0.24, 0.125, 0.075), (0.30, 0.16, 0.09), (0.22, 0.14, 0.095)])
        M['roof'] = L.mat_roof('tuiles', C.ax('x'), b, tuple(min(1, c * 1.3) for c in b), moss=mo)
    M['soot_wall'] = L.mat_flat('suie_mur', (0.03, 0.028, 0.025), 0.95)
    return M


# ---------------------------------------------------------------------------
# Pièces communes
# ---------------------------------------------------------------------------
def win(M, name, side, a, zc, w, h, plane, state):
    """Fenêtre avec un état : closed, broken, open (sombre), lit (allumée), none (sans volets)."""
    sh = {'closed': 'closed', 'broken': 'closed', 'open': 'open', 'lit': 'open', 'none': 'none'}[state]
    return L.window(name, side, a, zc, w, h, plane, M, lit=state == 'lit', shutters=sh, broken=state == 'broken')


def pick_state(rng, lit=0.18):
    r = rng.random()
    if r < lit:
        return 'lit'
    return rng.choices(['closed', 'open', 'broken', 'none'], [0.38, 0.32, 0.14, 0.16])[0]


def spaced(rng, cands, n, gap):
    rng.shuffle(cands)
    out = []
    for c in cands:
        if all(abs(c - o) >= gap for o in out):
            out.append(c)
        if len(out) >= n:
            break
    return sorted(out)


def auto_windows(C, w, h, d, upper, lit=0.18):
    """Fenêtres des faces visibles (sud et est) : position et état tirés au hasard (graine)."""
    rng = C.rng
    out = []
    cand = [k + 0.5 for k in range(w) if abs(k - d) >= 1 and 0.6 < k + 0.5 < w - 0.6]
    for a in spaced(rng, cand, rng.choice([1, 2, 2]), 1.6):
        out.append(('s', a, 0, pick_state(rng, lit)))
    cand = [k + 0.5 for k in range(h) if 0.6 < k + 0.5 < h - 0.6]
    for a in spaced(rng, cand, rng.choice([1, 1, 2]), 1.6):
        out.append(('e', a, 0, pick_state(rng, lit)))
    if upper:
        n = max(2, round(w / 1.7))
        jit = rng.uniform(-0.15, 0.15)
        for i in range(n):
            a = 0.85 + (w - 1.7) * i / (n - 1) + jit
            if rng.random() < 0.85:
                out.append(('s', a, 1, pick_state(rng, lit)))
        for a in spaced(rng, [k + 0.5 for k in range(h) if 0.6 < k + 0.5 < h - 0.6], 2, 1.4):
            out.append(('e', a, 1, pick_state(rng, lit)))
    return out


def quoins(x0, y0, x1, y1, hg, M):
    for (cx, cy) in ((x1, y1), (x0, y1), (x1, y0)):
        for k in range(int(hg / 0.36)):
            z = k * 0.36
            lx, ly = (0.42, 0.26) if k % 2 == 0 else (0.26, 0.42)
            sx = -1 if cx == x1 else 1
            sy = -1 if cy == y1 else 1
            box('chaine', cx - sx * 0.035, cy - sy * 0.035, z + 0.01, cx + sx * lx, cy + sy * ly, z + 0.34, M['ashlar'], 0.03)


def gable_timber(ux0, uy0, ux1, uy1, zt, zr, M, post=True):
    """Colombages du pignon est (faîtage selon x)."""
    w, d = 0.12, 0.05
    x, n = ux1, (1, 0, 0)
    a0, a1, am = uy0, uy1, (uy0 + uy1) / 2

    def P(a, z):
        return (x, a, z)
    beam('pg_entrait', P(a0, zt + w / 2), P(a1, zt + w / 2), w * 1.3, d * 1.3, n, M['wood'])
    if post:
        beam('pg_poincon', P(am, zt), P(am, zr - 0.1), w, d, n, M['wood'])
    beam('pg_r1', P(a0 + 0.1, zt + 0.1), P(am, zr - 0.12), w, d, n, M['wood'])
    beam('pg_r2', P(a1 - 0.1, zt + 0.1), P(am, zr - 0.12), w, d, n, M['wood'])
    zc = zt + (zr - zt) * 0.62
    beam('pg_entrait2', P(am - (am - a0) * 0.38, zc), P(am + (a1 - am) * 0.38, zc), w, d, n, M['wood'])
    for s in (-1, 1):
        q = am + s * (a1 - a0) * 0.3
        beam('pg_jambe', P(q, zt + w), P(q, zt + (zr - zt) * 0.4), w * 0.9, d, n, M['wood'])


def roof_damage(C, M, x0, y0, x1, y1, zb, pitch, n=None):
    """Tuiles manquantes sur le pan sud : trous sombres et liteaux à nu."""
    rng = C.rng
    tp = math.tan(math.radians(pitch))
    ym = (y0 + y1) / 2
    n = rng.choice([0, 1, 1, 2]) if n is None else n
    dark = L.mat_flat('trou_toit', (0.015, 0.012, 0.01), 1.0)
    lath = L.mat_flat('liteau', (0.10, 0.07, 0.045), 0.9)
    nn = Vector((0, math.sin(math.radians(pitch)), math.cos(math.radians(pitch))))
    for i in range(n):
        cx = rng.uniform(x0 + 0.8, x1 - 0.8)
        cy = rng.uniform(ym + 0.4, y1 - 0.5)
        rx, ry = rng.uniform(0.22, 0.4), rng.uniform(0.07, 0.12)

        def on(px_, py_, lift=0.012):
            z = zb + (y1 - py_) * tp
            return (px_ + nn.x * lift, py_ + nn.y * lift, z + nn.z * lift)
        ring = []
        for k in range(10):
            a = 2 * math.pi * k / 10
            f = rng.uniform(0.55, 1.2)
            ring.append(on(cx + math.cos(a) * rx * f + rng.uniform(-0.05, 0.05), cy + math.sin(a) * ry * f))
        poly('trou', ring + [on(cx, cy)], [(k, (k + 1) % 10, 10) for k in range(10)], dark)
        beam('liteau', on(cx - rx * 0.9, cy + ry * 0.2, 0.02), on(cx + rx * 0.8, cy + ry * 0.2, 0.02), 0.03, 0.02, tuple(nn), lath)


def soot_mark(side, a, z0, w, h, plane):
    """Traînée de suie au-dessus d'une fenêtre ou d'une porte (plaque à peine décollée du mur)."""
    m = bpy.data.materials.get('suie_trainee') or _soot_streak()
    out = 0.012
    if side == 's':
        return poly('suie', [(a - w / 2, plane + out, z0), (a + w / 2, plane + out, z0), (a + w * 0.3, plane + out, z0 + h),
                             (a - w * 0.3, plane + out, z0 + h)], [(0, 1, 2, 3)], m)
    return poly('suie', [(plane + out, a - w / 2, z0), (plane + out, a + w / 2, z0), (plane + out, a + w * 0.3, z0 + h),
                         (plane + out, a - w * 0.3, z0 + h)], [(0, 1, 2, 3)], m)


def _soot_streak():
    """Suie en dégradé (opaque en bas, transparente en haut)."""
    t = L._NT('suie_trainee')
    tc = t.n('ShaderNodeTexCoord')
    g = t.n('ShaderNodeSeparateXYZ')
    t.link(tc.outputs['Generated'], g.inputs[0])
    n = t.noise(None, 9.0, 3.0).outputs[0]
    t.out(t.mix(0.0, (0.02, 0.018, 0.016), (0.02, 0.018, 0.016)), 0.95)
    # alpha : opaque en bas (contre l'ouverture), s'efface vers le haut, déchiqueté par le bruit
    a = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, g.outputs[2], clamp=True), t.math('ADD', n, 0.15))
    t.link(t.math('MULTIPLY', a, 0.8, clamp=True), t.bsdf.inputs['Alpha'])
    return t.m


def house(C, M, w, h, d, hg=2.3, up=0.0, jetty=0.0, roof='tile', pitch=52, ground='timber', chimney=True,
          dormer=False, gable_win=True, x1=None, windows=None, door_h=1.65, over=0.35, damage=True, lit=0.18):
    """Maison générique en orientation a : emprise [0, x1] × [0, h], porte au sud sur la case d."""
    rng = C.rng
    x0, y0, y1 = 0.0, 0.0, float(h)
    x1 = float(w if x1 is None else x1)
    a0, a1 = d + 0.12, d + 0.88
    dh = door_h
    if ground in ('timber', 'daub'):
        sill = 0.45 if ground == 'timber' else 0.3
        wm = M['plaster'] if ground == 'timber' else M['daub']
        L.walls_ring('solin', x0, y0, x1, y1, 0, sill, T, M['stone'], doors=[('s', a0, a1, sill)])
        L.walls_ring('rdc', x0, y0, x1, y1, sill, hg, T, wm, doors=[('s', a0, a1, dh - sill)])
    else:
        sill = 0.45
        L.walls_ring('rdc', x0, y0, x1, y1, 0, hg, T, M['stone'], doors=[('s', a0, a1, dh)])
        quoins(x0, y0, x1, y1, hg, M)
    L.door('porte', 's', a0, a1, y1 - T / 2, dh, M)
    box('seuil', a0 - 0.05, y1 - 0.05, 0, a1 + 0.05, y1 + 0.1, 0.08, M['stone_dark'], 0.02)
    if windows is None:
        windows = auto_windows(C, int(round(x1)), h, d, up > 0, lit)
    if ground in ('timber', 'daub'):
        for side in 'se':
            skip = [(a0 - 0.12, a1 + 0.12)] if side == 's' else []
            skip += [(a - 0.45, a + 0.45) for (s_, a, fl, _) in windows if s_ == side and fl == 0]
            if ground == 'timber':
                L.timber_face(f'col_{side}', side, x0, y0, x1, y1, sill, hg, M['wood'], spacing=1.0, skip=skip)
            else:
                L.timber_face(f'col_{side}', side, x0, y0, x1, y1, sill, hg, M['wood'], spacing=1.35, skip=skip,
                              braces=False, rail=False, w=0.15)
    # étage
    zt = hg
    ux0, uy0, ux1, uy1 = x0, y0, x1, y1
    if up > 0:
        j = jetty
        ux0, uy0, ux1, uy1 = x0 - j, y0 - j, x1 + j, y1 + j
        if j > 0:
            for k in range(int((x1 - x0) / 0.5) + 1):
                xx = x0 + 0.15 + k * 0.5
                if xx < x1:
                    box('solive', xx, y1 - 0.3, hg - 0.16, xx + 0.12, y1 + j + 0.02, hg, M['wood'], 0.01)
            for k in range(int((y1 - y0) / 0.5) + 1):
                yy = y0 + 0.15 + k * 0.5
                if yy < y1:
                    box('solive', x1 - 0.3, yy, hg - 0.16, x1 + j + 0.02, yy + 0.12, hg, M['wood'], 0.01)
        box('etage', ux0, uy0, hg, ux1, uy1, hg + up, M['plaster'], 0.02)
        for side in 'se':
            skip = [(a - 0.42, a + 0.42) for (s_, a, fl, _) in windows if s_ == side and fl == 1]
            L.timber_face(f'col1_{side}', side, ux0, uy0, ux1, uy1, hg, hg + up, M['wood'], spacing=0.95, skip=skip,
                          cross=(side == 's' and rng.random() < 0.6))
        zt = hg + up
    # fenêtres
    for i, (side, a, fl, state) in enumerate(windows):
        if fl == 0:
            zc = 1.2 if hg < 2.5 else 1.35
            plane = {'s': y1, 'e': x1}[side]
            ww, wh = 0.6, 0.7
        else:
            zc = hg + up * 0.52
            plane = {'s': uy1, 'e': ux1}[side]
            ww, wh = 0.56, 0.66
        win(M, f'fen{i}', side, a, zc, ww, wh, plane, state)
        if rng.random() < 0.3:
            soot_mark(side, a, zc + wh / 2 + 0.1, ww * 0.9, 0.5, plane)
    # toit
    gm = {'timber': M['plaster'], 'daub': M['daub'], 'stone': M['stone']}[ground] if up == 0 else M['plaster']
    if roof == 'thatch':
        obs, zr = L.thatch_roof('toit', ux0, uy0, ux1, uy1, zt, pitch, M['roof'], 'x', over=over, over_gable=0.25,
                                thick=0.42, gable_mat=gm)
    else:
        obs, zr = L.gable_roof('toit', ux0, uy0, ux1, uy1, zt, pitch, M['roof'], axis='x', over=over, over_gable=0.3,
                               gable_mat=gm)
        if damage:
            roof_damage(C, M, ux0 - 0.3, uy0 - over, ux1 + 0.3, uy1 + over, zt - over * math.tan(math.radians(pitch)), pitch)
    if gm is M['plaster']:
        gable_timber(ux0, uy0, ux1, uy1, zt, zr, M, post=not gable_win)
    if gable_win:
        win(M, 'fen_pignon', 'e', (uy0 + uy1) / 2, zt + (zr - zt) * 0.32, 0.4, 0.48, ux1, pick_state(rng, lit))
    if dormer:
        _dormer(rng.uniform(ux0 + 1.6, ux1 - 1.6), ux0, uy0, ux1, uy1, zt, pitch, M)
    if chimney:
        cx = rng.uniform(x0 + 0.7, x1 - 1.3)
        ym = (y0 + y1) / 2
        cy = rng.choice([ym - 0.3, ym - 0.75, ym + 0.2])
        top = zr + rng.uniform(0.55, 1.0)
        L.chimney('cheminee', cx, cy, cx + 0.6, cy + 0.6, 0.0, top, M['stone'], M['stone_dark'])
    return dict(zt=zt, zr=zr, ux0=ux0, uy0=uy0, ux1=ux1, uy1=uy1, a0=a0, a1=a1, dh=dh)


def _dormer(xd, ux0, uy0, ux1, uy1, zt, pitch, M):
    tp = math.tan(math.radians(pitch))
    ym = (uy0 + uy1) / 2
    yf = uy1 - 0.9
    zf = zt + (uy1 - yf) * tp
    w2 = 0.48
    z0, z1 = zf - 0.15, zf + 1.0
    box('lucarne', xd - w2, ym - 0.5, z0, xd + w2, yf, z1, M['plaster'], 0.01)
    for sx in (-1, 1):
        beam('luc_pot', (xd + sx * (w2 - 0.06), yf, z0 + 0.1), (xd + sx * (w2 - 0.06), yf, z1), 0.1, 0.05, (0, 1, 0), M['wood'])
    win(M, 'fen_lucarne', 's', xd, zf + 0.45, 0.42, 0.5, yf, 'lit')
    L.gable_roof('luc_toit', xd - w2, ym - 0.5, xd + w2, yf, z1, 55, M['roof'], axis='y', over=0.12, over_gable=0.15,
                 gable_mat=M['plaster'], thick=0.08)


def lantern(x, y, z, M, power=10.0):
    """Lanterne murale (façade sud) : potence, verre chaud."""
    box('lanterne_bras', x - 0.015, y - 0.12, z + 0.3, x + 0.015, y + 0.02, z + 0.33, M['iron'], 0)
    box('lanterne', x - 0.07, y + 0.05, z, x + 0.07, y + 0.19, z + 0.22, L.mat_glow('lanterne_v', (1.0, 0.7, 0.35), 6.0), 0.005)
    box('lanterne_toit', x - 0.09, y + 0.03, z + 0.22, x + 0.09, y + 0.21, z + 0.28, M['iron'], 0.01)
    point_light('lanterne', x, y + 0.3, z + 0.1, power, (1.0, 0.65, 0.3), 0.05)


def hanging_sign(x, y, z, M, paint, emblem):
    """Enseigne pendue à une potence perpendiculaire à la façade sud (bras vers +y)."""
    beam('potence', (x, y - 0.05, z), (x, y + 0.75, z), 0.05, 0.05, (0, 0, 1), M['iron'])
    beam('potence_j', (x, y, z - 0.4), (x, y + 0.45, z), 0.035, 0.035, (1, 0, 0), M['iron'])
    box('enseigne', x - 0.035, y + 0.15, z - 0.72, x + 0.035, y + 0.72, z - 0.14, paint, 0.015)
    emblem(x, y + 0.43, z - 0.43)


# ---------------------------------------------------------------------------
# Modèles
# ---------------------------------------------------------------------------
def b_masure(C):
    M = make_mats(C, roof='thatch')
    w, h, d = 4, 3, 1
    rng = C.rng
    st = ['closed', 'broken', 'none', 'lit']
    wins = [('s', 3.0, 0, rng.choice(st)), ('e', 1.5, 0, rng.choice(['closed', 'broken', 'none']))]
    hg = 2.25
    house(C, M, w, h, d, hg=hg, roof='thatch', pitch=55, ground='daub', chimney=False, gable_win=False,
          windows=wins, door_h=1.6, over=0.22, damage=False)
    # trou à fumée : petit conduit de torchis sur le faîtage, côté ouest
    zr = hg + 1.5 * math.tan(math.radians(55))
    box('conduit', 0.75, 1.3, zr - 0.4, 1.15, 1.7, zr + 0.35, M['daub'], 0.03)
    box('conduit_chap', 0.7, 1.25, zr + 0.35, 1.2, 1.75, zr + 0.42, M['wood'], 0.01)
    # poteaux corniers bruts et appentis de bois contre le mur est (sous l'avant-toit)
    for (px_, py_) in ((4 - 0.1, 3 - 0.1), (0.1, 3 - 0.1), (4 - 0.1, 0.1)):
        cylinder('cornier', px_, py_, 0, hg, 0.09, M['wood'], 8)
    return M


def b_maison_petite(C):
    rng = C.rng
    roof = 'slate' if rng.random() < 0.25 else 'tile'
    M = make_mats(C, roof=roof)
    house(C, M, 4, 4, 1, hg=rng.uniform(2.3, 2.5), roof=roof, pitch=rng.choice([50, 54, 56]), ground='timber',
          chimney=rng.random() < 0.8, gable_win=rng.random() < 0.7)
    return M


def b_maison(C):
    rng = C.rng
    roof = 'slate' if rng.random() < 0.3 else 'tile'
    M = make_mats(C, roof=roof)
    ground = 'stone' if rng.random() < 0.35 else 'timber'
    house(C, M, 5, 4, 2, hg=2.2, up=1.85, jetty=0.18, roof=roof, pitch=rng.choice([50, 52, 55]), ground=ground,
          chimney=True, gable_win=rng.random() < 0.6)
    return M


def b_maison_haute(C):
    M = make_mats(C, roof='tile')
    r = house(C, M, 6, 5, 2, hg=2.3, up=2.0, jetty=0.22, roof='tile', pitch=56, ground='stone', chimney=True,
              dormer=True, gable_win=True)
    # second encorbellement : pignon en surplomb au niveau du comble (aisselier sous l'entrait)
    for yy in (r['uy0'] + 0.6, r['uy1'] - 0.6):
        beam('aisselier', (r['ux1'] - 0.02, yy, r['zt'] - 0.6), (r['ux1'] + 0.0, yy, r['zt'] - 0.05), 0.1, 0.05, (1, 0, 0), M['wood'])
    return M


def b_maison_pierre(C):
    M = make_mats(C, roof='slate', shutter=C.rng.choice([0, 1, 2]))
    rng = C.rng
    wins = [('s', 0.9, 0, rng.choice(['open', 'closed', 'lit'])), ('s', 3.9, 0, rng.choice(['open', 'closed', 'broken'])),
            ('e', 1.4, 0, rng.choice(['open', 'closed'])), ('e', 3.6, 0, rng.choice(['open', 'lit', 'closed']))]
    r = house(C, M, 5, 5, 2, hg=2.75, roof='slate', pitch=48, ground='stone', chimney=False, gable_win=True,
              windows=wins, over=0.3)
    # linteaux de pierre au-dessus des ouvertures
    for (side, a, fl, _) in wins:
        if side == 's':
            box('linteau', a - 0.45, 5 - 0.05, 1.35 + 0.42, a + 0.45, 5 + 0.04, 1.35 + 0.56, M['ashlar'], 0.015)
        else:
            box('linteau', 5 - 0.05, a - 0.45, 1.35 + 0.42, 5 + 0.04, a + 0.45, 1.35 + 0.56, M['ashlar'], 0.015)
    box('linteau', 2.0, 5 - 0.05, 1.68, 3.0, 5 + 0.05, 1.86, M['ashlar'], 0.015)
    # bandeau de pierre et souche de cheminée sur le pignon est (dans l'emprise)
    box('bandeau', 0, 5 - 0.03, 2.7, 5, 5 + 0.04, 2.78, M['ashlar'], 0.01)
    box('bandeau', 5 - 0.03, 0, 2.7, 5 + 0.04, 5, 2.78, M['ashlar'], 0.01)
    L.chimney('cheminee', 4.3, 1.3, 4.95, 1.95, 0.0, r['zr'] + 0.7, M['stone'], M['stone_dark'])
    return M


def b_grange(C):
    M = make_mats(C, roof='thatch', moss=0.6)
    w, h = 8, 5
    a0, a1 = 2.45, 4.55
    hb, hw, hd = 0.9, 3.6, 2.65
    L.walls_ring('soubassement', 0, 0, w, h, 0, hb, 0.5, M['stone'], doors=[('s', a0, a1, hb)])
    L.walls_ring('bardage', 0, 0, w, h, hb, hw, 0.3, M['boards'], doors=[('s', a0, a1, hd - hb)])
    box('appui', 0, h - 0.06, hb - 0.02, w, h + 0.03, hb + 0.06, M['wood'], 0.01)
    box('appui', w - 0.06, 0, hb - 0.02, w + 0.03, h, hb + 0.06, M['wood'], 0.01)
    # ossature apparente : poteaux et sablière sur les faces visibles
    for xx in (0.06, 2.3, 4.7, 6.1, w - 0.06):
        box('poteau', xx - 0.08, h - 0.04, hb, xx + 0.08, h + 0.05, hw, M['wood'], 0.01)
    for yy in (0.06, 2.5, h - 0.06):
        box('poteau', w - 0.04, yy - 0.08, hb, w + 0.05, yy + 0.08, hw, M['wood'], 0.01)
    box('sabliere', 0, h - 0.04, hw - 0.18, w, h + 0.06, hw, M['wood'], 0.01)
    box('sabliere', w - 0.04, 0, hw - 0.18, w + 0.06, h, hw, M['wood'], 0.01)
    # grandes portes à deux vantaux (planches, écharpes en Z), l'une entrebâillée
    box('linteau', a0 - 0.12, h - 0.08, hd, a1 + 0.12, h + 0.08, hd + 0.2, M['wood'], 0.015)
    box('noir', a0, h - 0.35, 0, a1, h - 0.3, hd, M['dark'], 0)
    door_m = L.mat_boards('portes_grange', (0.11, 0.075, 0.05), (0.17, 0.11, 0.07), 0.2)
    am = (a0 + a1) / 2
    box('vantail', a0, h - 0.1, 0.03, am - 0.01, h - 0.02, hd, door_m, 0.01)
    v2 = box('vantail', am + 0.01, h - 0.1, 0.03, a1, h - 0.02, hd, door_m, 0.01)
    L._rotate_about(v2, Vector(L.G(a1, h - 0.06, 0)), Vector((0, 0, 1)), math.radians(-22))
    for (u0, u1, ob) in ((a0, am, None), (am, a1, v2)):
        pieces = [box('traverse', u0 + 0.05, h - 0.03, z, u1 - 0.05, h + 0.02, z + 0.12, M['wood'], 0.01) for z in (0.3, hd - 0.45)]
        pieces.append(beam('echarpe', (u0 + 0.12, h + 0.0, 0.42), (u1 - 0.12, h + 0.0, hd - 0.47), 0.11, 0.04, (0, 1, 0), M['wood']))
        for z in (0.34, hd - 0.41):
            pieces.append(box('penture', u0 + 0.04, h + 0.02, z, u0 + 0.55, h + 0.045, z + 0.05, M['iron'], 0))
        if ob is not None:
            for p in pieces:
                L._rotate_about(p, Vector(L.G(a1, h - 0.06, 0)), Vector((0, 0, 1)), math.radians(-22))
    # paille qui dépasse sous la porte entrouverte
    L.blob('paille', a1 - 0.5, h - 0.25, 0.0, 0.32, L.mat_thatch('paille', C.ax('x'), (0.36, 0.30, 0.16), (0.5, 0.42, 0.24), 0.0),
           seed=3, rough=0.35, sz=0.35)
    # toit de chaume
    obs, zr = L.thatch_roof('toit', 0, 0, w, h, hw, 47, M['roof'], 'x', over=0.32, over_gable=0.3, thick=0.4, gable_mat=M['boards'])
    # fenil : ouverture sur le pignon est, foin, poulie
    zf = hw + 0.35
    box('fenil_noir', w - 0.02, 2.0, zf, w + 0.01, 3.0, zf + 0.95, M['dark'], 0)
    box('fenil_cadre', w - 0.02, 1.92, zf - 0.08, w + 0.06, 3.08, zf, M['wood'], 0.01)
    box('fenil_cadre', w - 0.02, 1.92, zf + 0.95, w + 0.06, 3.08, zf + 1.03, M['wood'], 0.01)
    for yy in (1.92, 3.0):
        box('fenil_cadre', w - 0.02, yy, zf, w + 0.06, yy + 0.08, zf + 0.95, M['wood'], 0.01)
    L.blob('foin_fenil', w - 0.15, 2.5, zf + 0.05, 0.38, L.mat_thatch('foin', C.ax('x'), (0.33, 0.28, 0.14), (0.47, 0.40, 0.2), 0.05),
           seed=5, rough=0.4, sz=0.5, sy=1.2)
    box('potence_fenil', w - 0.1, 2.45, zf + 1.3, w + 0.45, 2.55, zf + 1.4, M['wood'], 0.01)
    box('corde', w + 0.36, 2.49, zf + 0.3, w + 0.38, 2.51, zf + 1.3, L.mat_flat('corde', (0.3, 0.24, 0.15)), 0)
    cylinder('crochet', w + 0.37, 2.5, zf + 0.22, zf + 0.3, 0.03, M['iron'], 8)
    # petite porte latérale sur la face est, fermée
    L.door('porte_e', 'e', 0.8, 1.55, w - 0.15, 1.7, M)
    return M


def b_ecurie(C):
    M = make_mats(C, roof='tile')
    w, h = 7, 4
    hg = 2.65
    rng = C.rng
    L.walls_ring('murs', 0, 0, w, h, 0, hg, T, M['stone'], sides='nwe')
    quoins(0, 0, w, h, hg, M)
    # intérieur sombre (vu par les ouvertures des stalles) et litière
    box('ombre_int', 0.3, 0.3, 0.0, w - 0.3, h - 0.5, hg, L.mat_flat('noir_int', (0.012, 0.01, 0.008), 1.0), 0)
    straw = L.mat_thatch('litiere', C.ax('x'), (0.30, 0.25, 0.13), (0.42, 0.35, 0.18), 0.1)
    box('litiere', 0.3, h - 1.3, 0.0, w - 0.3, h - 0.25, 0.06, straw, 0)
    # façade sud : poteaux, sablière, stalles à demi-portes, porte principale sur la case 3
    face_y = h - 0.22
    box('sabliere', 0, face_y, hg - 0.22, w, h, hg, M['wood'], 0.01)
    box('seuil_bois', 0, face_y, 0, w, h, 0.08, M['wood'], 0.01)
    for k in range(w + 1):
        xx = min(max(k, 0.08), w - 0.08)
        box('poteau', xx - 0.08, face_y - 0.02, 0, xx + 0.08, h, hg - 0.2, M['wood'], 0.01)
    half = L.mat_boards('stalle', (0.17, 0.12, 0.08), (0.25, 0.18, 0.12), 0.19)
    horse_bay = rng.choice([1, 5])
    for k in range(w):
        u0, u1 = k + 0.08, k + 0.92
        if k == 3:
            box('porte_ecurie', u0, face_y + 0.02, 0.05, u1, face_y + 0.1, 2.05, M['door'], 0.01)
            box('bandeau', u0, face_y, 2.05, u1, h, hg - 0.22, M['boards'], 0.005)
            for zz in (0.35, 1.7):
                box('penture', u0 + 0.05, face_y + 0.1, zz, u1 - 0.1, face_y + 0.13, zz + 0.05, M['iron'], 0)
            continue
        box('demi_porte', u0, face_y + 0.02, 0.05, u1, face_y + 0.1, 1.15, half, 0.01)
        beam('echarpe', (u0 + 0.05, face_y + 0.1, 0.12), (u1 - 0.05, face_y + 0.1, 1.08), 0.08, 0.03, (0, 1, 0), M['wood'])
        box('bandeau', u0, face_y, 1.95, u1, h, hg - 0.22, M['boards'], 0.005)
        if k == horse_bay:
            _horse_head(k + 0.5, face_y, M)
        elif rng.random() < 0.4:
            L.blob('foin', k + 0.5, face_y - 0.15, 1.15, 0.22, straw, seed=k, rough=0.4, sz=0.6)
    # râtelier à foin et seau près de la porte (sur la façade, dans l'emprise)
    cylinder('seau', 2.75, h - 0.12, 0.0, 0.3, 0.12, M['wood2'], 12, r1=0.14)
    # lanterne au-dessus de la porte
    lantern(3.5, face_y + 0.05, 2.1, M, 6.0)
    # toit à larges avant-toits sur la façade des stalles
    L.gable_roof('toit', 0, 0, w, h, hg, 40, M['roof'], axis='x', over=0.35, over_gable=0.3, gable_mat=M['boards'])
    roof_damage(C, M, -0.3, -0.35, w + 0.3, h + 0.35, hg - 0.35 * math.tan(math.radians(40)), 40, 1)
    # lucarne à foin sur le pignon est
    zr = hg + 2 * math.tan(math.radians(40))
    box('foin_noir', w - 0.02, 1.6, hg + 0.15, w + 0.01, 2.4, hg + 0.85, M['dark'], 0)
    L.blob('foin_pignon', w - 0.05, 2.0, hg + 0.15, 0.3, straw, seed=9, rough=0.4, sz=0.5)
    del zr
    return M


def _horse_head(x, face_y, M):
    """Tête de cheval sombre qui passe au-dessus de la demi-porte."""
    coat = L.mat_flat('robe', (0.07, 0.045, 0.03), 0.6)
    mane = L.mat_flat('criniere', (0.02, 0.018, 0.016), 0.9)
    ob = box('encolure', x - 0.11, face_y - 0.45, 1.05, x + 0.11, face_y + 0.05, 1.55, coat, 0.06)
    ob.rotation_euler = (math.radians(-25), 0, 0)
    box('tete', x - 0.09, face_y - 0.05, 1.3, x + 0.09, face_y + 0.42, 1.52, coat, 0.06)
    box('naseaux', x - 0.08, face_y + 0.32, 1.22, x + 0.08, face_y + 0.48, 1.38, coat, 0.05)
    box('criniere', x - 0.03, face_y - 0.4, 1.5, x + 0.03, face_y + 0.05, 1.62, mane, 0.02)
    for sx in (-1, 1):
        box('oreille', x + sx * 0.06 - 0.02, face_y - 0.02, 1.52, x + sx * 0.06 + 0.02, face_y + 0.03, 1.64, coat, 0.01)
        box('oeil', x + sx * 0.092 - 0.005, face_y + 0.12, 1.42, x + sx * 0.092 + 0.005, face_y + 0.16, 1.45, mane, 0)


def b_tour_porte(side, end):
    """Tour de porte : courtine arrivant du côté `end` ('-' : x bas, '+' : x haut ; transposé en _b), raccordée
    par un avant-corps percé d'une porte au niveau du chemin de ronde (rempart.py) ; même parement que l'enceinte."""
    def f(C):
        return b_tour_garde(C, side, end)
    return f


def b_tour_garde(C, side='n', end='-'):
    M = make_mats(C, roof='slate', moss=0.4)
    M['roof'] = L.mat_roof('ardoise_cone', 'd', (0.11, 0.12, 0.14), (0.16, 0.17, 0.19), slate=True, moss=0.3, scale=1.4)
    # parement photo de l'enceinte ; phase de la maçonnerie : x0 des tours nord/sud pair, y0 des tours est/ouest impair
    R.mats_rempart(M, 0.0, (0, 1) if C.swap else (0, 0))
    M['ashlar'] = M['taille_y']
    rnd = random.Random(C.seed)
    R.troncons(M, side, end, rnd)
    R.porte_chemin(M, side, end, rnd)
    cx = cy = 1.5
    r = 1.36
    hz = 6.6
    st = M['rp_y']
    cylinder('talus', cx, cy, 0, 0.9, 1.46, st, 40, r1=r)
    cylinder('fut', cx, cy, 0.9, hz, r, st, 40)
    cylinder('cordon', cx, cy, 3.3, 3.42, r + 0.05, M['ashlar'], 40)
    # mâchicoulis : consoles et parapet en encorbellement
    for k in range(20):
        a = 2 * math.pi * k / 20
        d0, d1 = r - 0.05, r + 0.1
        verts = []
        for dd in (d0, d1):
            for aa in (a - 0.07, a + 0.07):
                verts.append((cx + math.cos(aa) * dd, cy + math.sin(aa) * dd))
        c4 = [verts[0], verts[1], verts[3], verts[2]]
        poly('console', [(x, y, hz - 0.45) for x, y in c4] + [(x, y, hz) for x, y in c4],
             [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['ashlar'])
    cylinder('parapet', cx, cy, hz, hz + 0.95, r + 0.12, st, 40)
    # hourd de bois sous le toit (galerie couverte), avec meurtrières
    cylinder('hourd', cx, cy, hz + 0.95, hz + 1.5, r + 0.1, M['boards'], 40)
    cone_r = r + 0.32
    cylinder('toit', cx, cy, hz + 1.45, hz + 4.3, cone_r, M['roof'], 40, r1=0.03)
    cylinder('egout', cx, cy, hz + 1.4, hz + 1.5, cone_r + 0.02, M['roof'], 40, r1=cone_r - 0.1)
    # épi de faîtage et girouette en corbeau
    cylinder('epi', cx, cy, hz + 4.2, hz + 4.9, 0.03, M['iron'], 8)
    box('girouette', cx - 0.02, cy - 0.22, hz + 4.62, cx + 0.02, cy + 0.12, hz + 4.8, M['iron'], 0.005)
    # meurtrières (fentes sombres) sur la moitié visible
    slit = L.mat_flat('fente', (0.01, 0.01, 0.012), 1.0)
    for (ang, z0, z1) in ((70, 1.4, 2.3), (15, 2.0, 2.9), (45, 4.0, 4.9), (100, 4.4, 5.3), (-10, 4.6, 5.5), (60, hz + 1.05, hz + 1.38),
                          (20, hz + 1.05, hz + 1.38), (100, hz + 1.05, hz + 1.38)):
        a = math.radians(ang)
        rr = r + (0.13 if z0 > hz else 0.0)
        px_, py_ = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        tx, ty = -math.sin(a), math.cos(a)
        wdt = 0.05 if z0 < hz else 0.09
        verts = [(px_ - tx * wdt, py_ - ty * wdt, z0), (px_ + tx * wdt, py_ + ty * wdt, z0),
                 (px_ + tx * wdt, py_ + ty * wdt, z1), (px_ - tx * wdt, py_ - ty * wdt, z1)]
        off = [(x + math.cos(a) * 0.012, y + math.sin(a) * 0.012, z) for x, y, z in verts]
        poly('meurtriere', off, [(0, 1, 2, 3)], slit)
    # porche saillant sur la case de porte : face y1 pour _a (1, 2) ; _b est transposé, porche sur la face x1 (2, 1)
    mark = set(bpy.data.objects.keys())
    pw = 0.55
    yf = cy + r + 0.1
    box('porche', cx - pw, cy + r - 0.35, 0, cx + pw, yf, 2.15, M['ashlar'], 0.02)
    box('porche_haut', cx - pw - 0.04, cy + r - 0.35, 2.15, cx + pw + 0.04, yf + 0.04, 2.3, M['ashlar'], 0.02)
    box('embrasure', cx - 0.38, yf - 0.06, 0.0, cx + 0.38, yf + 0.005, 1.72, L.mat_flat('noir', (0.02, 0.02, 0.02)), 0)
    L.door('porte', 's', cx - 0.34, cx + 0.34, yf - 0.03, 1.68, M)
    box('marche', cx - 0.45, yf - 0.05, 0, cx + 0.45, yf + 0.18, 0.12, M['stone_dark'], 0.02)
    box('blason', cx - 0.12, yf, 1.85, cx + 0.12, yf + 0.03, 2.08, L.mat_flat('blason', (0.25, 0.06, 0.05), 0.7), 0.01)
    return M


# ---------------------------------------------------------------------------
# Boulangerie et échoppe (entrées)
# ---------------------------------------------------------------------------
XB = 5.25  # mur est de la boulangerie (le four est en saillie au-delà, dans l'emprise)


def b_boulangerie(C):
    M = make_mats(C, roof='tile', plaster=C.rng.choice([0, 1, 3]))
    rng = C.rng
    wins = [('s', 0.85, 0, 'lit'), ('s', 4.1, 0, 'lit'), ('e', 4.2, 0, 'closed'),
            ('s', 0.9, 1, rng.choice(['open', 'closed'])), ('s', 2.6, 1, 'lit'), ('s', 4.3, 1, rng.choice(['closed', 'broken'])),
            ('e', 3.8, 1, 'open')]
    r = house(C, M, 6, 5, 2, hg=2.4, up=1.8, jetty=0.15, roof='tile', pitch=52, ground='stone', chimney=False,
              gable_win=True, x1=XB, windows=wins, damage=False)
    # four en saillie sur la face est : socle, voûte enduite de terre, conduit
    clay = L.mat_daub('argile_four', (0.33, 0.24, 0.17), (0.42, 0.31, 0.22))
    yo = 1.3  # axe du four (même que la masse intérieure, case (4, 1))
    box('four_socle', XB - 0.1, yo - 0.75, 0, 5.92, yo + 0.75, 0.85, M['stone'], 0.03)
    L.dome('four_voute', XB, yo, 0.85, 0.66, 0.72, 0.78, clay)
    cylinder('four_conduit', 5.55, yo, 1.2, 2.9, 0.13, M['stone_dark'], 12, r1=0.11)
    box('four_suie', XB + 0.01, yo - 0.4, 2.4, XB + 0.03, yo + 0.4, 3.6, M['soot_wall'], 0)
    box('cendrier', 5.9, yo - 0.2, 0.22, 5.93, yo + 0.2, 0.5, M['soot'], 0)
    box('cendrier_braise', 5.93, yo - 0.15, 0.24, 5.935, yo + 0.15, 0.34, M['embers'], 0)
    point_light('four_lueur', 6.15, yo, 0.35, 4.0, (1.0, 0.45, 0.15), 0.08)
    # bûches pour le four, sous l'encorbellement (case (5, 3)-(5, 4))
    for k in range(4):
        n = 4 - k // 2
        for j in range(n):
            ob = cylinder('buche', 0, 0, -0.32, 0.32, 0.075, M['wood2'], 8, axis='y')
            ob.location = L.G(XB + 0.15 + j * 0.155 + 0.07 * (k % 2), 4.3, 0.08 + k * 0.14)
    # sacs de farine contre le mur, case (5, 2)
    sack = L.mat_flat('jute', (0.42, 0.36, 0.26), 0.95)
    L.blob('sac', 5.6, 2.45, 0.25, 0.25, sack, seed=1, rough=0.12, sz=1.1)
    L.blob('sac', 5.65, 2.8, 0.22, 0.22, sack, seed=2, rough=0.12, sz=1.0)
    L.blob('sac', 5.55, 2.62, 0.5, 0.2, sack, seed=3, rough=0.12, sz=0.9)
    # enseigne : bretzel doré et lanterne près de la porte
    paint = L.mat_flat('peinture', (0.25, 0.13, 0.07), 0.7)
    gold = L.material('dore', (0.55, 0.38, 0.15), 0.4)

    def bretzel(x, y, z):
        for (dy, dz, rr) in ((-0.1, 0.05, 0.12), (0.1, 0.05, 0.12), (0.0, -0.1, 0.13)):
            cylinder("bretzel", y + dy, z + dz, x - 0.06, x + 0.06, rr, gold, 14, axis="x")
    hanging_sign(3.25, 5.0, 2.35, M, paint, bretzel)
    lantern(1.75, 4.98, 1.6, M, 6.0)
    # cheminée du four, dans l'emprise du corps principal
    L.chimney('cheminee', 4.45, 1.0, 5.05, 1.6, 0.0, r['zr'] + 0.85, M['stone'], M['stone_dark'])
    return M


def b_echoppe(C):
    M = make_mats(C, roof='tile', plaster=C.rng.choice([0, 1, 2]))
    rng = C.rng
    wins = [('e', 2.5, 0, 'lit'), ('s', 0.9, 1, rng.choice(['open', 'lit'])), ('s', 2.5, 1, 'closed'),
            ('s', 4.1, 1, rng.choice(['open', 'broken'])), ('e', 1.2, 1, 'open'), ('e', 3.6, 1, 'closed')]
    house(C, M, 5, 5, 2, hg=2.35, up=1.85, jetty=0.18, roof='tile', pitch=54, ground='timber', chimney=True,
          gable_win=False, windows=wins, damage=True)
    # devanture : large baie au sud (case 3-4), volet bas rabattu en étal, volet haut relevé en auvent
    y1 = 5.0
    a, wd, z0, z1 = 3.95, 1.4, 0.85, 1.75
    box('baie', a - wd / 2, y1 - 0.03, z0, a + wd / 2, y1 + 0.005, z1, M['glow'], 0)
    for u in (a - wd / 2 - 0.08, a + wd / 2):
        box('montant', u, y1 - 0.04, 0.45, u + 0.08, y1 + 0.06, z1 + 0.1, M['wood'], 0.01)
    box('linteau', a - wd / 2 - 0.1, y1 - 0.04, z1, a + wd / 2 + 0.1, y1 + 0.07, z1 + 0.12, M['wood'], 0.01)
    box('etal', a - wd / 2, y1 - 0.02, z0 - 0.06, a + wd / 2, y1 + 0.42, z0, M['shutter'], 0.01)
    for u in (a - wd / 2 + 0.1, a + wd / 2 - 0.1):
        beam('jambe', (u, y1, 0.35), (u, y1 + 0.38, z0 - 0.06), 0.05, 0.05, (1, 0, 0), M['wood'])
    # volet haut relevé, toile rayée par-dessus
    cloth = L.mat_cloth('auvent', (0.30, 0.10, 0.07), (0.52, 0.46, 0.34), 0.14, C.ax('x'))
    slab = L.slab('auvent', [(a - wd / 2 - 0.15, y1 + 0.02, z1 + 0.32), (a + wd / 2 + 0.15, y1 + 0.02, z1 + 0.32),
                             (a + wd / 2 + 0.15, y1 + 0.55, z1 + 0.02), (a - wd / 2 - 0.15, y1 + 0.55, z1 + 0.02)], 0.03, cloth)
    del slab
    for k in range(9):
        u = a - wd / 2 - 0.15 + (wd + 0.3) * (k + 0.5) / 9
        box('lambrequin', u - 0.07, y1 + 0.53, z1 - 0.1, u + 0.07, y1 + 0.56, z1 + 0.03, cloth, 0.005)
    # marchandises sur l'étal : pots, cruches, rouleaux d'étoffe
    for k, u in enumerate((a - 0.5, a - 0.25, a + 0.05)):
        cylinder('pot', u, y1 + 0.2, z0, z0 + 0.16 + 0.05 * (k % 2), 0.07, M['clay'], 10, r1=0.05)
    for k, col in enumerate(((0.28, 0.1, 0.08), (0.15, 0.2, 0.25), (0.35, 0.3, 0.18))):
        cylinder('etoffe', y1 + 0.12 + k * 0.1, z0 + 0.07, a + 0.25, a + 0.62, 0.065, L.mat_flat(f'etoffe{k}', col, 0.95), 10, axis='x')
    # enseigne : balance du marchand
    paint = L.mat_flat('peinture', (0.12, 0.14, 0.16), 0.7)
    brass = L.material('laiton', (0.5, 0.37, 0.16), 0.35)

    def balance(x, y, z):
        box('fleau', x - 0.06, y - 0.2, z + 0.12, x + 0.06, y + 0.2, z + 0.15, brass, 0.005)
        for s in (-1, 1):
            cylinder('plateau', x + 0.06, y + s * 0.17, z - 0.12, z - 0.09, 0.08, brass, 12)
    hanging_sign(1.1, y1, 2.25, M, paint, balance)
    lantern(2.85, y1 - 0.02, 1.6, M, 6.0)
    return M


# ---------------------------------------------------------------------------
# Intérieurs
# ---------------------------------------------------------------------------
def build_interior(C, M, mid, w, h, d, hg, x1=None):
    x0, y0, y1 = 0.0, 0.0, float(h)
    x1 = float(w if x1 is None else x1)
    stone = mid == 'boulangerie'
    inner = M['plaster']
    box('sol', x0 + 0.01, y0 + 0.01, -0.02, x1 - 0.01, y1 - 0.01, 0.02, M['flags'] if stone else M['floor'], 0)
    box('mur_n', x0, y0, 0, x1, y0 + T, hg, inner, 0.02)
    box('mur_w', x0, y0 + T, 0, x0 + T, y1, hg, inner, 0.02)
    if stone:
        box('soubassement_n', x0 + T, y0 + T - 0.01, 0, x1, y0 + T + 0.01, 0.5, M['stone'], 0)
        box('soubassement_w', x0 + T - 0.01, y0 + T, 0, x0 + T + 0.01, y1, 0.5, M['stone'], 0)
    L.walls_ring('mur_bas', x0, y0, x1, y1, 0, LOW, T, M['stone'], doors=[('s', d + 0.05, d + 0.95, LOW + 1)], sides='se')
    for k in range(int((x1 - x0) / 1.2) + 1):
        xx = x0 + T + 0.6 + k * 1.2
        if xx < x1 - 0.3:
            box('poteau', xx - 0.07, y0 + T, 0, xx + 0.07, y0 + T + 0.05, hg, M['wood'], 0.01)
    for k in range(int((y1 - y0) / 1.2) + 1):
        yy = y0 + T + 0.6 + k * 1.2
        if yy < y1 - 0.3:
            box('poteau', x0 + T, yy - 0.07, 0, x0 + T + 0.05, yy + 0.07, hg, M['wood'], 0.01)
    box('sabliere', x0, y0 + T, hg - 0.16, x1, y0 + T + 0.07, hg, M['wood'], 0.01)
    box('sabliere', x0 + T, y0 + T, hg - 0.16, x0 + T + 0.07, y1, hg, M['wood'], 0.01)
    L.window('fen_in_w', 'e', 2.5, 1.35, 0.55, 0.65, x0 + T, M, lit=False, shutters='none')
    if mid == 'echoppe':
        L.window('fen_in_n', 's', 3.5, 1.35, 0.55, 0.65, y0 + T, M, lit=False, shutters='none')
    fur = MEUBLES[mid]
    loaf = L.mat_flat('pain', (0.45, 0.26, 0.11), 0.8)
    back = 1 - T - 0.02  # meubles de la 1re rangée collés au mur nord (ils restent sur leur case)
    for t_, xs, ys in _groups(fur):
        if t_ in ('petrin', 'etagere', 'coffre') and ys[0] == 1:
            ys = [ys[0] - back]
        if t_ == 'four':
            _oven_front(xs, ys, x1, M)
        elif t_ == 'petrin':
            _kneading(min(xs), max(xs), ys[0], M)
        elif t_ == 'etagere':
            for xx in xs:
                if mid == 'boulangerie':
                    _bread_shelf(xx, ys[0], M, loaf)
                else:
                    L.f_shelf(xx, ys[0], M, side='n', h=1.6)
        elif t_ == 'comptoir':
            L.f_counter(min(xs), max(xs), ys[0], M)
            if mid == 'boulangerie':
                for k in range(4):
                    L.blob('pain', min(xs) + 0.35 + k * 0.35, ys[0] + 0.45, 0.72, 0.1, loaf, seed=k, rough=0.08, sz=0.55, sx=1.4)
            else:
                cylinder('bourse', min(xs) + 0.9, ys[0] + 0.5, 0.68, 0.78, 0.06, M['leather'], 10, r1=0.03)
                box('registre', min(xs) + 1.2, ys[0] + 0.35, 0.68, min(xs) + 1.5, ys[0] + 0.6, 0.72, M['leather'], 0.005)
        elif t_ == 'sacs':
            sack = L.mat_flat('jute', (0.42, 0.36, 0.26), 0.95)
            for k, (dx, dy, rr) in enumerate(((0.3, 0.35, 0.22), (0.65, 0.4, 0.2), (0.45, 0.68, 0.21))):
                L.blob('sac', xs[0] + dx, ys[0] + dy, rr, rr, sack, seed=k, rough=0.12, sz=1.15)
        elif t_ == 'coffre':
            for xx in xs:
                _chest(xx, ys[0], M)
        elif t_ == 'tonneau':
            for xx in xs:
                L.f_barrel(xx, ys[0], M, cx=0.35, cy=0.4)
                L.f_barrel(xx, ys[0], M, r=0.22, h=0.55, cx=0.72, cy=0.7)
    # éclairage chaud
    point_light('ambiance', x1 / 2, y1 / 2, 2.3, 90.0, (1.0, 0.62, 0.3), 0.5)
    point_light('ambiance2', x1 * 0.3, y1 * 0.35, 1.9, 30.0, (1.0, 0.66, 0.34), 0.3)
    point_light('applique', x0 + T + 0.25, 2.5, 1.6, 8.0, (1.0, 0.62, 0.3), 0.06)
    box('applique', x0 + T, 2.45, 1.4, x0 + T + 0.1, 2.55, 1.5, M['iron'], 0)
    cylinder('cierge', x0 + T + 0.08, 2.5, 1.5, 1.64, 0.025, M['candle'], 8)
    if mid == 'echoppe':
        # marchandises pendues aux solives : bottes d'herbes, lanterne, cordes
        for k, xx in enumerate((1.6, 2.4, 3.3)):
            box('suspente', xx - 0.01, 2.0 - 0.01, 1.75, xx + 0.01, 2.0 + 0.01, hg, M['iron'], 0)
            L.blob('herbes', xx, 2.0, 1.68, 0.1, L.mat_flat('herbes', (0.14, 0.16, 0.07)), seed=k, rough=0.3, sz=1.4)


def _groups(fur):
    """Regroupe les meubles de même type sur une même ligne / colonne."""
    out, seen = [], set()
    for (t_, x, y) in fur:
        if (t_, x, y) in seen:
            continue
        same = [(xx, yy) for (tt, xx, yy) in fur if tt == t_]
        if t_ in ('four',):
            grp = [(xx, yy) for (xx, yy) in same if xx == x]
            out.append((t_, [x], sorted(yy for _, yy in grp)))
        elif t_ in ('petrin', 'comptoir', 'etagere', 'coffre', 'tonneau'):
            grp = [(xx, yy) for (xx, yy) in same if yy == y]
            out.append((t_, sorted(xx for xx, _ in grp), [y]))
        else:
            grp = [(x, y)]
            out.append((t_, [x], [y]))
        seen |= {(t_, xx, yy) for xx, yy in grp}
    return out


def _oven_front(xs, ys, x1, M):
    """Four maçonné dans l'angle nord-est (case (4, 1)), bouche voûtée rougeoyante tournée vers le sud (visible)."""
    xi = x1 - T
    xa = xs[0] + 0.1
    ya, yb = T, ys[-1] + 0.9
    brick = L.mat_stone('brique_four', (0.36, 0.2, 0.13), 4.5, 0.0, mortar=(0.2, 0.17, 0.14))
    box('four_masse', xa, ya, 0, xi + 0.01, yb, 1.2, brick, 0.03)
    L.dome('four_dome', (xa + xi) / 2, (ya + yb) / 2, 1.2, (xi - xa) / 2, (yb - ya) / 2, 0.4, brick)
    xm = (xa + xi) / 2
    box('bouche', xm - 0.25, yb - 0.02, 0.45, xm + 0.25, yb + 0.02, 0.78, M['soot'], 0)
    cylinder('bouche_arc', xm, 0.78, yb - 0.02, yb + 0.02, 0.25, M['soot'], 16, axis='y')
    box('braises', xm - 0.2, yb + 0.02, 0.45, xm + 0.2, yb + 0.025, 0.6, M['embers'], 0)
    cylinder('lueur_bouche', xm, 0.82, yb + 0.02, yb + 0.025, 0.12, M['embers'], 12, axis='y')
    box('tablette', xm - 0.38, yb - 0.02, 0.38, xm + 0.38, yb + 0.22, 0.45, M['stone_dark'], 0.01)
    point_light('four', xm, yb + 0.4, 0.7, 30.0, (1.0, 0.42, 0.13), 0.12)
    # pelle à enfourner appuyée contre le four
    beam('pelle_manche', (xa - 0.06, yb - 0.1, 0.05), (xa - 0.04, ya + 0.3, 1.75), 0.04, 0.04, (-1, 0, 0), M['wood2'])
    box('pelle', xa - 0.09, yb - 0.4, 0.0, xa - 0.05, yb - 0.1, 0.35, M['wood2'], 0.01)


def _kneading(xa, xb, y, M):
    """Pétrin : huche à pâte sur pieds contre le mur nord."""
    x0, x1 = xa + 0.1, xb + 0.9
    y0, y1 = y + 0.05, y + 0.62
    for px_ in (x0 + 0.05, x1 - 0.12):
        for py_ in (y0 + 0.05, y1 - 0.12):
            box('pied', px_, py_, 0, px_ + 0.07, py_ + 0.07, 0.5, M['wood'], 0.005)
    poly('huche', [(x0, y0, 0.45), (x1, y0, 0.45), (x1, y1, 0.45), (x0, y1, 0.45),
                   (x0 - 0.05, y0 - 0.05, 0.85), (x1 + 0.05, y0 - 0.05, 0.85), (x1 + 0.05, y1 + 0.05, 0.85), (x0 - 0.05, y1 + 0.05, 0.85)],
         [(0, 1, 2, 3), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['wood2'], 0.01)
    dough = L.mat_flat('pate', (0.72, 0.64, 0.5), 0.8)
    L.blob('pate', (x0 + x1) / 2 - 0.3, (y0 + y1) / 2, 0.72, 0.22, dough, seed=4, rough=0.1, sz=0.45, sx=1.6)
    L.blob('pate', (x0 + x1) / 2 + 0.45, (y0 + y1) / 2, 0.7, 0.16, dough, seed=6, rough=0.1, sz=0.45, sx=1.3)
    box('farine', x0 + 0.1, y0 + 0.05, 0.84, x1 - 0.1, y1 - 0.05, 0.845, L.mat_flat('farine', (0.8, 0.77, 0.7)), 0)


def _bread_shelf(x, y, M, loaf):
    """Étagère à pains : claies de bois chargées de miches, contre le mur nord."""
    bx0, bx1, by0, by1 = x + 0.08, x + 0.92, y + 0.02, y + 0.42
    for u in (bx0, bx1 - 0.05):
        box('mont', u, by0, 0, u + 0.05, by1, 1.75, M['wood'], 0.006)
    for i, zz in enumerate((0.15, 0.6, 1.05, 1.5)):
        box('claie', bx0, by0, zz, bx1, by1, zz + 0.035, M['wood2'], 0.004)
        for k in range(3 if i < 3 else 2):
            L.blob('miche', bx0 + 0.15 + k * 0.27, (by0 + by1) / 2, zz + 0.09, 0.11, loaf, seed=i * 5 + k, rough=0.07, sz=0.6, sx=1.15)


def _chest(x, y, M):
    cx, cy = x + 0.5, y + 0.35
    box('coffre', cx - 0.38, cy - 0.22, 0, cx + 0.38, cy + 0.22, 0.42, M['wood2'], 0.02)
    cylinder('coffre_couvercle', cy, 0.42, cx - 0.38, cx + 0.38, 0.22, M['wood2'], 12, axis='x')
    for u in (cx - 0.25, cx + 0.22):
        box('ferrure', u, cy - 0.23, 0.0, u + 0.04, cy + 0.23, 0.5, M['iron'], 0)
    box('serrure', cx - 0.05, cy + 0.22, 0.28, cx + 0.05, cy + 0.24, 0.4, M['iron'], 0)
    box('coffre2', cx - 0.3, cy + 0.15, 0.0, cx + 0.2, cy + 0.6, 0.3, M['wood'], 0.02)


# ---------------------------------------------------------------------------
# Rendu
# ---------------------------------------------------------------------------
def b_tour_courtine(side):
    def f(C):
        M = make_mats(C, roof='slate', moss=0.4)
        M['roof'] = L.mat_roof('ardoise_cone', 'd', (0.11, 0.12, 0.14), (0.16, 0.17, 0.19), slate=True, moss=0.35, scale=1.4)
        R.tour_courtine(M, side)
        return M
    return f


BUILDERS = {'masure': b_masure, 'maison_petite': b_maison_petite, 'maison': b_maison, 'maison_haute': b_maison_haute,
            'maison_pierre': b_maison_pierre, 'grange': b_grange, 'ecurie': b_ecurie,
            **{f'tour_porte_{s}{k}': b_tour_porte(s, '-' if k == 1 else '+') for s in 'ns' for k in (1, 2)},
            'boulangerie': b_boulangerie, 'echoppe': b_echoppe,
            **{f'tour_courtine_{s}': b_tour_courtine(s) for s in 'nsoe'}}
INT_H = {'boulangerie': 2.4, 'echoppe': 2.35}


def transpose(objs):
    """Échange x et y (jeu) : Blender (X, Y) -> (-Y, -X). Réflexion : les normales sont retournées."""
    S = Matrix(((0, -1, 0, 0), (-1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
    bpy.context.view_layer.update()
    done = set()
    for ob in objs:
        if ob.type == 'MESH':
            me = ob.data
            if me.name in done:
                continue
            done.add(me.name)
            me.transform(ob.matrix_world)
            ob.matrix_world = Matrix.Identity(4)
            me.transform(S)
            me.flip_normals()
            me.update()
        elif ob.type == 'LIGHT' and ob.data.type != 'SUN':
            ob.location = S @ ob.location


def folder(mid, orient, variant):
    return f'{mid}_{orient}' + (f'.{variant}' if variant else '')


def render_one(mid, orient, variant, samples, interior=True, outdir=L.OUT):
    spec = MODELES[mid]
    w, h = spec['taille']
    d = spec['porte']
    C = Ctx(mid, orient, variant)
    L.reset()
    sun = L.add_moonlight()
    S = L.Scene()
    S.groups['both'].append(sun)
    M = BUILDERS[mid](C)
    ext = S.tag('ext')
    enter = spec.get('entree')
    if enter:
        build_interior(C, M, mid, w, h, d, INT_H[mid], x1=XB if mid == 'boulangerie' else None)
        S.tag('int')
    if C.swap:
        transpose(S.groups['ext'] + S.groups['int'])
    tw, th = (h, w) if C.swap else (w, h)
    left, top, W, H = L.frame_for(ext, margin=6)
    cam, pl = L.camera_for(left, top, W, H)
    catcher = L.shadow_catcher(0, 0, tw, th, 12)
    S.tag('ext')
    fid = folder(mid, orient, variant)
    dd = os.path.join(outdir, fid)
    os.makedirs(dd, exist_ok=True)
    S.show('ext')
    L.do_render(os.path.join(dd, 'exterieur.png'), W, H, samples)
    L.render_shadow(os.path.join(dd, 'ombre.png'), W, H, catcher, ext, L.SHADOW_ALPHA)
    meta = {'id': fid, 'modele': mid, 'orientation': orient, 'taille': [tw, th],
            'porte': [tw - 1, d] if C.swap else [d, th - 1], 'origine': {'x0': 0, 'y0': 0},
            'exterieur': pl, 'ombre': dict(pl)}
    if enter:
        if interior:
            S.show('int')
            catcher.hide_render = True
            sun.data.energy = 2.0
            L.do_render(os.path.join(dd, 'interieur.png'), W, H, samples)
        meta['interieur'] = dict(pl)
        meta['meubles'] = [{'type': t_, 'x': (y if C.swap else x), 'y': (x if C.swap else y)} for (t_, x, y) in MEUBLES[mid]]
    nv = spec.get('variantes', 1)
    if nv > 1:
        if variant == 0:
            meta['variantes'] = nv
        else:
            meta['variante'] = variant
    with open(os.path.join(dd, 'meta.json'), 'w') as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
        f.write('\n')
    print('OK', fid, pl, flush=True)
    return meta


def copy_unique(mid, outdir=L.OUT):
    """tour_garde : même image pour _b, seule la case de porte change."""
    a = os.path.join(outdir, folder(mid, 'a', 0))
    b = os.path.join(outdir, folder(mid, 'b', 0))
    os.makedirs(b, exist_ok=True)
    for n in ('exterieur.png', 'ombre.png'):
        shutil.copyfile(os.path.join(a, n), os.path.join(b, n))
    meta = json.load(open(os.path.join(a, 'meta.json')))
    w, h = meta['taille']
    meta.update(id=folder(mid, 'b', 0), orientation='b', taille=[h, w], porte=[h - 1, MODELES[mid]['porte']])
    with open(os.path.join(b, 'meta.json'), 'w') as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
        f.write('\n')


def jobs(args):
    out = []
    for mid, spec in MODELES.items():
        for o in (('a',) if spec.get('unique') else ('a', 'b')):
            for v in range(spec.get('variantes', 1)):
                fid = folder(mid, o, v)
                if not args or mid in args or fid in args or f'{mid}_{o}' in args:
                    out.append((mid, o, v))
    return out


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = L.SAMPLES
    if '--samples' in args:
        i = args.index('--samples')
        samples = int(args[i + 1])
        del args[i:i + 2]
    if '--rapide' in args:
        samples = 8
        args.remove('--rapide')
    interior = '--sans-interieur' not in args
    args = [a for a in args if a != '--sans-interieur']
    outdir = L.OUT
    if '--sortie' in args:
        i = args.index('--sortie')
        outdir = args[i + 1]
        del args[i:i + 2]
    for (mid, o, v) in jobs(args):
        render_one(mid, o, v, samples, interior, outdir)
        if MODELES[mid].get('unique'):
            copy_unique(mid, outdir)
