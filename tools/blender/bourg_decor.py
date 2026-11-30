"""Objets de décor du grand bourg (docs/village-spec.md, section 2), rendus pré-rendus.

Usage :  /home/user/blender-venv/bin/python tools/blender/bourg_decor.py [clé ...] [--samples N] [--sortie dossier]
Chaque objet est modélisé à partir de la case (0, 0) (objets de plusieurs cases : vers +x, puis +y).
Sortie : client/assets/prerendu/batiments/_props/<clé>.png + entrée de _props/meta.json (les autres clés sont gardées) :
  {"ox", "oy"} = pied au centre de la première case ; "cases": [[0,0],[1,0]…] (relatives) pour les objets de
  plusieurs cases ; "bloquant": false pour les objets franchissables ; "lumiere": [x, y, z] (cases, depuis le coin
  de la première case) où poser une lumière (réverbère).
Comme accessoires.py : pas d'ombre portée au sol, seulement une légère ombre de contact.
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import accessoires as A  # noqa: E402
import maisons_lib as L  # noqa: E402
from maisons_lib import beam, blob, box, cylinder, poly  # noqa: E402


def mats():
    M = L.default_mats()
    M['hay'] = L.mat_thatch('foin', 'x', (0.34, 0.28, 0.14), (0.48, 0.40, 0.21), 0.05)
    M['boards'] = L.mat_boards('planches')
    M['bark'] = L.mat_bark()
    M['rope'] = L.mat_flat('corde', (0.30, 0.24, 0.15), 0.9)
    M['soil'] = L.mat_flat('terre', (0.09, 0.07, 0.05), 1.0)
    M['crate'] = L.mat_planks('caisse', (0.25, 0.18, 0.11), (0.33, 0.25, 0.15), axis='x', width=0.14)
    return M


# ---------------------------------------------------------------------------
def _awning_stall(M, cloth, cloth_dark):
    """Étal 2×1 le long de x : tréteaux, plateau, quatre montants, auvent de toile passée incliné vers le sud."""
    x0, x1 = 0.12, 1.88
    y0, y1 = 0.22, 0.8
    h = 0.78
    box('plateau', x0, y0, h - 0.06, x1, y1, h, M['wood2'], 0.015)
    box('tablier', x0 + 0.02, y1 - 0.04, 0.3, x1 - 0.02, y1 - 0.01, h - 0.06, M['boards'], 0.005)
    for xx in (x0 + 0.08, x1 - 0.12):
        for yy in (y0 + 0.06, y1 - 0.1):
            box('pied', xx, yy, 0, xx + 0.05, yy + 0.05, h - 0.06, M['wood'], 0.005)
    zb, zf = 2.05, 1.72
    for xx in (x0, x1 - 0.06):
        box('montant', xx, y0 - 0.08, 0, xx + 0.06, y0 - 0.02, zb, M['wood'], 0.006)
        box('montant', xx, y1 + 0.14, 0, xx + 0.06, y1 + 0.2, zf, M['wood'], 0.006)
    L.slab('auvent', [(x0 - 0.1, y0 - 0.12, zb + 0.04), (x1 + 0.1, y0 - 0.12, zb + 0.04),
                      (x1 + 0.1, y1 + 0.3, zf - 0.04), (x0 - 0.1, y1 + 0.3, zf - 0.04)], 0.025, cloth)
    n = 10
    for k in range(n):
        u = x0 - 0.1 + (x1 - x0 + 0.2) * (k + 0.5) / n
        poly('lambrequin', [(u - 0.085, y1 + 0.3, zf - 0.04), (u + 0.085, y1 + 0.3, zf - 0.04), (u, y1 + 0.3, zf - 0.2)],
             [(0, 1, 2)], cloth if k % 2 else cloth_dark)
    # une déchirure qui pend
    poly('lambeau', [(x1 - 0.5, y1 + 0.3, zf - 0.06), (x1 - 0.35, y1 + 0.3, zf - 0.06), (x1 - 0.44, y1 + 0.33, zf - 0.42)],
         [(0, 1, 2)], cloth_dark)
    return h


def etal_legumes(M):
    cloth = L.mat_cloth('auvent', (0.30, 0.09, 0.06), (0.52, 0.46, 0.34), 0.16)
    h = _awning_stall(M, cloth, L.mat_flat('auvent_s', (0.22, 0.07, 0.05)))
    rnd = random.Random(1)
    basket = L.mat_flat('osier', (0.30, 0.22, 0.12), 0.9)
    veg = [L.mat_flat('chou', (0.12, 0.2, 0.08), 0.8), L.mat_flat('navet', (0.45, 0.38, 0.4), 0.7),
           L.mat_flat('carotte', (0.5, 0.2, 0.05), 0.7), L.mat_flat('poireau', (0.2, 0.28, 0.12), 0.8)]
    for i, cx in enumerate((0.42, 0.98, 1.55)):
        cylinder('panier', cx, 0.5, h, h + 0.14, 0.22, basket, 14, r1=0.25)
        m = veg[i % len(veg)]
        for k in range(5):
            a = k * 1.3
            blob('legume', cx + math.cos(a) * 0.11, 0.5 + math.sin(a) * 0.1, h + 0.16, 0.08 + rnd.random() * 0.03, m, seed=i * 9 + k,
                 rough=0.15, sub=1)
    # cagette de choux au pied
    box('cagette', 0.3, 0.88, 0, 0.75, 1.0 - 0.02, 0.22, M['crate'], 0.01)
    for k in range(3):
        blob('chou', 0.38 + k * 0.15, 0.93, 0.23, 0.07, veg[0], seed=k + 40, rough=0.15, sub=1)


def etal_tissus(M):
    cloth = L.mat_cloth('auvent', (0.12, 0.17, 0.12), (0.47, 0.44, 0.33), 0.16)
    h = _awning_stall(M, cloth, L.mat_flat('auvent_s', (0.09, 0.12, 0.09)))
    cols = [(0.30, 0.08, 0.07), (0.13, 0.17, 0.26), (0.40, 0.33, 0.2), (0.17, 0.2, 0.12), (0.32, 0.22, 0.30), (0.5, 0.46, 0.4)]
    for k, c in enumerate(cols):
        m = L.mat_flat(f'etoffe{k}', c, 0.95)
        cx = 0.32 + k * 0.27
        if k % 2:
            cylinder('rouleau', cx, h + 0.07, 0.3, 0.7, 0.07, m, 12, axis='y')  # rouleau couché selon y
        else:
            for j in range(3):
                box('pile', cx - 0.11, 0.32, h + j * 0.05, cx + 0.11, 0.66, h + j * 0.05 + 0.045, m, 0.01)
    # étoffes pendues à la traverse avant de l'auvent
    for k, c in enumerate(cols[:4]):
        m = L.mat_flat(f'pendue{k}', c, 0.95)
        u = 0.35 + k * 0.42
        box('pendue', u - 0.13, 0.99, 0.95, u + 0.13, 1.005, 1.62, m, 0.004)


def etal_poteries(M):
    cloth = L.mat_cloth('auvent', (0.36, 0.25, 0.08), (0.22, 0.25, 0.28), 0.16)
    h = _awning_stall(M, cloth, L.mat_flat('auvent_s', (0.25, 0.18, 0.06)))
    clays = [M['clay'], L.mat_flat('gres', (0.28, 0.25, 0.2), 0.6), L.mat_flat('vernis', (0.12, 0.17, 0.13), 0.3)]
    rnd = random.Random(3)
    for k in range(7):
        cx = 0.25 + k * 0.23
        cy = 0.42 + 0.17 * (k % 2)
        m = clays[k % 3]
        hh = 0.16 + rnd.random() * 0.14
        cylinder('pot_b', cx, cy, h, h + hh * 0.55, 0.06, m, 12, r1=0.095)
        cylinder('pot_h', cx, cy, h + hh * 0.55, h + hh, 0.095, m, 12, r1=0.045)
    for k in range(3):
        cylinder('jarre', 0.4 + k * 0.5, 0.92, 0, 0.36, 0.11, clays[k % 2], 14, r1=0.15)
        cylinder('col', 0.4 + k * 0.5, 0.92, 0.36, 0.44, 0.07, clays[k % 2], 12, r1=0.06)
    box('ecuelles', 1.3, 0.35, h, 1.7, 0.65, h + 0.08, clays[1], 0.03)


def charrette(M):
    # plateau selon x, roues sur les côtés nord/sud, brancards vers l'est posés au sol
    y0, y1 = 0.22, 0.82
    x0, x1 = 0.12, 1.42
    zb = 0.55
    box('plateau', x0, y0, zb, x1, y1, zb + 0.07, M['boards'], 0.01)
    for yy in (y0, y1 - 0.05):
        box('ridelle', x0, yy, zb + 0.07, x1, yy + 0.05, zb + 0.38, M['boards'], 0.008)
    box('ridelle', x0, y0, zb + 0.07, x0 + 0.05, y1, zb + 0.38, M['boards'], 0.008)
    cylinder('essieu', 0.5 * (y0 + y1), 0.45, 0.78, 0.86, 0.04, M['iron'], 8, axis='x')
    box('essieu', 0.76, y0 - 0.12, 0.42, 0.88, y1 + 0.12, 0.5, M['wood'], 0.01)
    for yy in (y0 - 0.1, y1 + 0.03):
        cylinder('roue', 0.82, 0.45, yy, yy + 0.07, 0.45, M['wood2'], 24, axis='y')
        cylinder('bandage', 0.82, 0.45, yy - 0.005, yy + 0.075, 0.46, M['iron'], 24, axis='y')
        cylinder('moyeu', 0.82, 0.45, yy - 0.04, yy + 0.11, 0.08, M['wood'], 12, axis='y')
    for yy in (y0 + 0.06, y1 - 0.06):
        beam('brancard', (x1 - 0.1, yy, zb), (1.95, yy + (0.12 if yy < 0.5 else -0.12), 0.04), 0.06, 0.06, (0, 0, 1), M['wood'])
    # chargement : sacs et foin
    sack = L.mat_flat('jute', (0.42, 0.36, 0.26), 0.95)
    for k, (cx, cy) in enumerate(((0.4, 0.4), (0.75, 0.62), (1.1, 0.42))):
        blob('sac', cx, cy, zb + 0.25, 0.19, sack, seed=k, rough=0.12, sz=0.8, sx=1.3)
    blob('foin', 0.6, 0.6, zb + 0.35, 0.28, M['hay'], seed=7, rough=0.35, sz=0.5, sx=1.4)
    # béquille à l'arrière
    beam('bequille', (x0 + 0.1, 0.52, zb), (x0 - 0.05, 0.52, 0.0), 0.05, 0.05, (0, 1, 0), M['wood'])


def tonneaux(M):
    L.f_barrel(0, 0, M, cx=0.32, cy=0.35)
    L.f_barrel(0, 0, M, r=0.26, h=0.62, cx=0.7, cy=0.55)
    L.f_barrel(0, 0, M, r=0.22, h=0.6, lying=True, cy=0.82)
    cylinder('couvercle', 0.32, 0.35, 0.72, 0.74, 0.27, M['wood'], 14)


def caisses(M):
    def crate(x0, y0, z0, s, rot=0.0):
        ob = box('caisse', x0, y0, z0, x0 + s, y0 + s, z0 + s * 0.85, M['crate'], 0.01)
        for e in ((x0, y0), (x0 + s - 0.04, y0), (x0, y0 + s - 0.04), (x0 + s - 0.04, y0 + s - 0.04)):
            box('coin', e[0], e[1], z0, e[0] + 0.04, e[1] + 0.04, z0 + s * 0.85, M['wood'], 0.004)
        return ob
    crate(0.1, 0.12, 0, 0.48)
    crate(0.55, 0.38, 0, 0.42)
    crate(0.16, 0.2, 0.41, 0.38)
    box('sac_toile', 0.6, 0.15, 0, 0.88, 0.35, 0.18, L.mat_flat('toile', (0.4, 0.35, 0.27), 0.95), 0.05)


def botte_foin(M):
    for (x0, y0, z0, sx, sy) in ((0.08, 0.15, 0, 0.82, 0.42), (0.12, 0.55, 0, 0.8, 0.4), (0.15, 0.3, 0.38, 0.78, 0.42)):
        box('botte', x0, y0, z0, x0 + sx, y0 + sy, z0 + 0.38, M['hay'], 0.06)
        for u in (x0 + 0.2, x0 + sx - 0.22):
            box('lien', u, y0 - 0.005, z0 - 0.002, u + 0.025, y0 + sy + 0.005, z0 + 0.383, M['rope'], 0)
    blob('vrac', 0.75, 0.85, 0.0, 0.2, M['hay'], seed=2, rough=0.4, sz=0.35, sx=1.5)
    beam('fourche', (0.95, 0.1, 0.0), (0.7, 0.4, 1.15), 0.04, 0.04, (1, 0, 0), M['wood2'])


def tas_bois(M):
    # bûches empilées selon y, contre un petit appentis
    rnd = random.Random(5)
    for row in range(5):
        n = 5 - (row // 2)
        for k in range(n):
            x = 0.16 + k * 0.155 + 0.075 * (row % 2) + rnd.uniform(-0.01, 0.01)
            z = 0.08 + row * 0.135
            r = 0.07 + rnd.uniform(-0.01, 0.01)
            ob = cylinder('buche', x, z, 0.2, 0.8, r, M['bark'], 9, axis='y')
            del ob
            box('bout', x - r * 0.75, 0.795, z - r * 0.75, x + r * 0.75, 0.805, z + r * 0.75, L.mat_flat('aubier', (0.36, 0.27, 0.16)), 0)
    for xx in (0.06, 0.94):
        box('piquet', xx - 0.03, 0.47, 0, xx + 0.03, 0.53, 0.85, M['wood'], 0.004)
    # billot et hachette
    cylinder('billot', 0.82, 0.82, 0, 0.35, 0.15, M['bark'], 12)
    box('fer', 0.78, 0.8, 0.35, 0.86, 0.83, 0.45, M['iron'], 0.003)
    beam('manche', (0.82, 0.815, 0.42), (0.98, 0.815, 0.62), 0.03, 0.03, (0, 1, 0), M['wood2'])


def banc(M):
    box('assise', 0.06, 0.35, 0.42, 0.94, 0.65, 0.48, M['wood2'], 0.015)
    for xx in (0.14, 0.78):
        box('pied', xx, 0.38, 0, xx + 0.08, 0.62, 0.42, M['wood'], 0.01)
    box('dossier', 0.06, 0.33, 0.62, 0.94, 0.37, 0.82, M['wood2'], 0.01)
    for xx in (0.14, 0.82):
        box('montant', xx, 0.32, 0.42, xx + 0.05, 0.37, 0.84, M['wood'], 0.006)


def abreuvoir(M):
    st = L.mat_stone('auge', (0.33, 0.32, 0.29), 2.0, 0.6)
    x0, x1, y0, y1 = 0.12, 1.88, 0.25, 0.78
    L.walls_ring('auge', x0, y0, x1, y1, 0.08, 0.55, 0.1, st)
    box('fond', x0, y0, 0, x1, y1, 0.12, st, 0.02)
    box('eau', x0 + 0.1, y0 + 0.1, 0.12, x1 - 0.1, y1 - 0.1, 0.44, M['water'], 0)
    # pompe en bois au bout ouest
    box('pompe', 0.0 + 0.02, 0.4, 0, 0.18, 0.62, 1.05, M['wood'], 0.01)
    beam('bec', (0.16, 0.51, 0.9), (0.38, 0.51, 0.82), 0.06, 0.06, (0, 1, 0), M['wood'])
    beam('bras', (0.1, 0.51, 1.05), (0.02, 0.51, 1.45), 0.04, 0.04, (0, 1, 0), M['iron'])
    # algues sur le rebord
    blob('mousse', 1.5, 0.78, 0.5, 0.08, L.mat_flat('mousse', (0.1, 0.14, 0.06)), seed=1, rough=0.3, sz=0.4, sx=2.5)


def lanterne(M):
    cx, cy = 0.5, 0.5
    st = L.mat_stone('socle', (0.3, 0.29, 0.27), 3.0, 0.5)
    box('socle', cx - 0.18, cy - 0.18, 0, cx + 0.18, cy + 0.18, 0.3, st, 0.03)
    cylinder('fut', cx, cy, 0.3, 2.5, 0.06, M['wood'], 10, r1=0.05)
    beam('potence', (cx, cy, 2.35), (cx + 0.42, cy + 0.0, 2.35), 0.05, 0.05, (0, 0, 1), M['iron'])
    beam('jambe', (cx, cy, 2.05), (cx + 0.28, cy, 2.33), 0.03, 0.03, (0, 1, 0), M['iron'])
    lx = cx + 0.38
    box('chaine', lx - 0.008, cy - 0.008, 2.15, lx + 0.008, cy + 0.008, 2.35, M['iron'], 0)
    glass = L.mat_glow('verre_lanterne', (1.0, 0.68, 0.32), 7.0)
    box('lanterne', lx - 0.08, cy - 0.08, 1.85, lx + 0.08, cy + 0.08, 2.1, glass, 0.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box('arete', lx + sx * 0.08 - 0.012, cy + sy * 0.08 - 0.012, 1.85, lx + sx * 0.08 + 0.012, cy + sy * 0.08 + 0.012, 2.1, M['iron'], 0)
    cylinder('chapeau', lx, cy, 2.1, 2.18, 0.12, M['iron'], 8, r1=0.02)
    box('fond_lanterne', lx - 0.1, cy - 0.1, 1.82, lx + 0.1, cy + 0.1, 1.86, M['iron'], 0.005)
    L.point_light('lanterne', lx, cy, 1.97, 3.0, (1.0, 0.65, 0.3), 0.05)


TREES = {
    'arbre_village': dict(seed=11, h=2.0, r=1.05, leaves=((0.06, 0.09, 0.035), (0.15, 0.17, 0.06), (0.32, 0.18, 0.05), 0.2), blobs=9),
    'arbre_village.1': dict(seed=23, h=2.4, r=0.85, leaves=((0.10, 0.08, 0.03), (0.22, 0.15, 0.06), (0.30, 0.12, 0.04), 0.18), blobs=8, tall=True),
    'arbre_village.2': dict(seed=37, h=2.2, r=0.95, leaves=((0.07, 0.08, 0.04), (0.14, 0.14, 0.07), (0.24, 0.16, 0.06), 0.15), blobs=4, dead=True),
}


def arbre(M, key):
    p = TREES[key]
    rnd = random.Random(p['seed'])
    bark = M['bark']
    leaves = L.mat_leaves(key, *p['leaves'])
    cx, cy = 0.5, 0.5
    th = p['h']
    # tronc légèrement penché, racines
    tx, ty = cx + rnd.uniform(-0.08, 0.08), cy + rnd.uniform(-0.08, 0.08)
    cylinder('tronc', cx, cy, 0, 0.5, 0.2, bark, 12, r1=0.15)
    beam('tronc_h', (cx, cy, 0.45), (tx, ty, th), 0.24, 0.24, (1, 0, 0), bark, 0.05)
    for k in range(4):
        a = k * 1.57 + 0.4
        beam('racine', (cx, cy, 0.25), (cx + math.cos(a) * 0.36, cy + math.sin(a) * 0.36, 0.0), 0.1, 0.08, (math.cos(a + 1.57), math.sin(a + 1.57), 0), bark)
    # branches maîtresses
    ends = []
    nb = 6 if p.get('dead') else 5
    for k in range(nb):
        a = 2 * math.pi * k / nb + rnd.uniform(-0.3, 0.3)
        rr = p['r'] * rnd.uniform(0.6, 1.0)
        z1 = th + rnd.uniform(0.5, 1.4) * (1.4 if p.get('tall') else 1.0)
        e = (tx + math.cos(a) * rr * 0.8, ty + math.sin(a) * rr * 0.8, z1)
        beam('branche', (tx, ty, th - 0.2), e, 0.1, 0.1, (math.cos(a + 1.57), math.sin(a + 1.57), 0), bark, 0.02)
        ends.append(e)
        if p.get('dead'):
            e2 = (e[0] + math.cos(a + 0.6) * 0.35, e[1] + math.sin(a + 0.6) * 0.35, e[2] + 0.45)
            beam('rameau', e, e2, 0.05, 0.05, (math.cos(a + 1.57), math.sin(a + 1.57), 0), bark, 0.01)
            e3 = (e[0] + math.cos(a - 0.7) * 0.3, e[1] + math.sin(a - 0.7) * 0.3, e[2] + 0.3)
            beam('rameau', e, e3, 0.04, 0.04, (math.cos(a + 1.57), math.sin(a + 1.57), 0), bark, 0.01)
    # houppier : touffes bosselées
    top = th + (1.6 if p.get('tall') else 1.2)
    blobs = p['blobs']
    for k in range(blobs):
        if k < len(ends) and not p.get('dead'):
            x, y, z = ends[k]
            r = p['r'] * rnd.uniform(0.5, 0.62)
        else:
            a = rnd.uniform(0, 2 * math.pi)
            d = p['r'] * rnd.uniform(0.0, 0.55)
            x, y = tx + math.cos(a) * d, ty + math.sin(a) * d
            z = top + rnd.uniform(-0.3, 0.5)
            r = p['r'] * rnd.uniform(0.45, 0.65) * (0.7 if p.get('dead') else 1.0)
        blob('touffe', x, y, z, r, leaves, seed=p['seed'] * 10 + k, sub=3, rough=0.32, sz=0.85 if not p.get('tall') else 1.15)
    if p.get('dead'):
        # corbeau sur une branche morte
        e = ends[1]
        crow = L.mat_flat('corbeau', (0.015, 0.015, 0.02), 0.4)
        blob('corbeau', e[0], e[1], e[2] + 0.1, 0.07, crow, seed=1, rough=0.05, sx=1.5)
        blob('tete_corbeau', e[0] + 0.09, e[1], e[2] + 0.17, 0.04, crow, seed=2, rough=0.05)


def palissade(M, along):
    """Pieux appointés sur toute la case, au milieu de la case, le long de x ou de y."""
    rnd = random.Random(7 if along == 'x' else 8)
    n = 7
    for k in range(n):
        u = (k + 0.5) / n
        hh = 1.15 + rnd.uniform(-0.12, 0.1)
        r = 0.055 + rnd.uniform(-0.008, 0.008)
        x, y = (u, 0.5) if along == 'x' else (0.5, u)
        cylinder('pieu', x, y, 0, hh, r, M['bark'], 8)
        cylinder('pointe', x, y, hh, hh + 0.16, r, M['wood'], 8, r1=0.005)
    for z in (0.3, 0.82):
        if along == 'x':
            box('lisse', 0.0, 0.42, z, 1.0, 0.45, z + 0.07, M['wood'], 0.006)
        else:
            box('lisse', 0.42, 0.0, z, 0.45, 1.0, z + 0.07, M['wood'], 0.006)


def linge(M):
    for xx in (0.12, 1.88):
        cylinder('poteau', xx, 0.5, 0, 1.7, 0.05, M['wood'], 8)
        beam('traverse', (xx, 0.38, 1.62), (xx, 0.62, 1.62), 0.04, 0.04, (1, 0, 0), M['wood'])
    # corde qui fléchit
    pts = [(0.12 + 1.76 * i / 8, 0.5, 1.62 - 0.18 * math.sin(math.pi * i / 8)) for i in range(9)]
    for a, b in zip(pts, pts[1:]):
        beam('corde', a, b, 0.015, 0.015, (0, 1, 0), M['rope'], 0)
    cols = [(0.55, 0.52, 0.45), (0.25, 0.1, 0.08), (0.48, 0.46, 0.4), (0.15, 0.18, 0.22), (0.45, 0.38, 0.28)]
    xs = [(0.3, 0.6), (0.68, 0.88), (0.95, 1.35), (1.42, 1.62)]
    for k, (u0, u1) in enumerate(xs):
        zc = 1.62 - 0.18 * math.sin(math.pi * ((u0 + u1) / 2 - 0.12) / 1.76)
        m = L.mat_flat(f'linge{k}', cols[k], 0.95)
        drop = 0.75 if k == 2 else 0.5
        poly('drap', [(u0, 0.5, zc), (u1, 0.5, zc), (u1 + 0.02, 0.53, zc - drop), (u0 - 0.01, 0.48, zc - drop * 0.92)],
             [(0, 1, 2, 3)], m)
        box('epingle', (u0 + u1) / 2 - 0.01, 0.49, zc - 0.02, (u0 + u1) / 2 + 0.01, 0.51, zc + 0.04, M['wood'], 0)
    cylinder('panier', 1.75, 0.8, 0, 0.22, 0.17, L.mat_flat('osier', (0.3, 0.22, 0.12), 0.9), 12, r1=0.2)
    blob('linge_panier', 1.75, 0.8, 0.22, 0.13, L.mat_flat('linge_p', (0.5, 0.48, 0.42)), seed=4, rough=0.2, sz=0.5)


def potager(M):
    rnd = random.Random(9)
    box('terre', 0.06, 0.06, 0, 0.94, 0.94, 0.07, M['soil'], 0.02)
    for (x0, y0, x1, y1) in ((0.04, 0.04, 0.96, 0.08), (0.04, 0.92, 0.96, 0.96), (0.04, 0.04, 0.08, 0.96), (0.92, 0.04, 0.96, 0.96)):
        box('bordure', x0, y0, 0, x1, y1, 0.12, M['wood'], 0.005)
    greens = [L.mat_flat('salade', (0.14, 0.2, 0.07), 0.8), L.mat_flat('chou', (0.1, 0.15, 0.09), 0.8),
              L.mat_flat('fanes', (0.17, 0.2, 0.06), 0.8)]
    for row in range(4):
        for k in range(4):
            if rnd.random() < 0.12:
                continue
            blob('plant', 0.2 + k * 0.2, 0.2 + row * 0.2, 0.08, 0.06 + rnd.random() * 0.025, greens[row % 3], seed=row * 7 + k,
                 rough=0.35, sub=1, sz=0.7)
    cylinder('tuteur', 0.86, 0.14, 0, 0.6, 0.012, M['wood'], 6)


def fontaine(M):
    cx = cy = 1.0
    st = L.mat_stone('fontaine', (0.34, 0.33, 0.31), 2.5, 0.65)
    n = 8
    rb = 0.92
    cylinder('margelle_ext', cx, cy, 0, 0.5, rb, st, n, smooth=False)
    cylinder('margelle_bord', cx, cy, 0.5, 0.6, rb + 0.04, M['ashlar'], n, smooth=False)
    cylinder('eau', cx, cy, 0.3, 0.605, rb - 0.14, M['water'], n, smooth=False)
    cylinder('pile', cx, cy, 0.3, 1.25, 0.16, st, 12)
    cylinder('vasque', cx, cy, 1.15, 1.35, 0.4, st, 16, r1=0.42)
    cylinder('vasque_eau', cx, cy, 1.2, 1.355, 0.34, M['water'], 16)
    cylinder('fleuron', cx, cy, 1.35, 1.85, 0.08, M['ashlar'], 10, r1=0.05)
    blob('pomme', cx, cy, 1.9, 0.09, M['ashlar'], seed=1, rough=0.05, sub=2)
    # filets d'eau (bec vers le sud et l'est)
    water = L.material('filet', (0.25, 0.3, 0.32), 0.05)
    for (dx, dy) in ((0, 1), (1, 0)):
        beam('bec', (cx + dx * 0.36, cy + dy * 0.36, 1.28), (cx + dx * 0.5, cy + dy * 0.5, 1.27), 0.05, 0.04, (0, 0, 1), M['iron'])
        box('filet', cx + dx * 0.5 - 0.012, cy + dy * 0.5 - 0.012, 0.6, cx + dx * 0.5 + 0.012, cy + dy * 0.5 + 0.012, 1.27, water, 0)
    # mousse au pied et un seau oublié
    for k in range(5):
        a = k * 1.2 + 0.3
        blob('mousse', cx + math.cos(a) * rb, cy + math.sin(a) * rb, 0.05, 0.1, L.mat_flat('mousse', (0.08, 0.12, 0.05)), seed=k, rough=0.3, sz=0.4)
    cylinder('seau', 1.85, 1.75, 0, 0.26, 0.11, M['wood2'], 12, r1=0.13)


def pilori(M):
    cx, cy = 0.5, 0.5
    box('estrade', 0.05, 0.05, 0, 0.95, 0.95, 0.22, M['boards'], 0.01)
    box('poteau', cx - 0.08, cy - 0.08, 0.22, cx + 0.08, cy + 0.08, 2.05, M['wood'], 0.01)
    # carcan (deux planches, trois trous)
    box('carcan_b', cx - 0.5, cy + 0.08, 1.28, cx + 0.5, cy + 0.15, 1.4, M['wood2'], 0.01)
    box('carcan_h', cx - 0.5, cy + 0.08, 1.42, cx + 0.5, cy + 0.15, 1.56, M['wood2'], 0.01)
    dk = L.mat_flat('trou', (0.01, 0.01, 0.01))
    for dx, r in ((-0.33, 0.045), (0.0, 0.08), (0.33, 0.045)):
        verts = [(cx + dx + math.cos(a) * r, cy + 0.155, 1.41 + math.sin(a) * r) for a in [2 * math.pi * i / 12 for i in range(12)]]
        poly('trou', verts, [tuple(range(12))], dk)
    box('cadenas', cx + 0.44, cy + 0.15, 1.36, cx + 0.5, cy + 0.19, 1.46, M['iron'], 0.004)
    box('chaine', cx - 0.01, cy + 0.08, 0.4, cx + 0.01, cy + 0.1, 1.28, M['iron'], 0)
    box('anneau', cx - 0.06, cy + 0.08, 0.36, cx + 0.06, cy + 0.11, 0.42, M['iron'], 0)
    # écriteau et taches sombres sur l'estrade
    box('ecriteau', cx - 0.18, cy + 0.08, 1.7, cx + 0.18, cy + 0.11, 1.9, L.mat_flat('ecriteau', (0.3, 0.24, 0.16)), 0.005)
    stain = L.mat_flat('tache', (0.08, 0.025, 0.02), 0.5)
    poly('tache', [(0.3, 0.7, 0.222), (0.55, 0.65, 0.222), (0.62, 0.85, 0.222), (0.35, 0.9, 0.222)], [(0, 1, 2, 3)], stain)


def gibet(M):
    px_, py_ = 0.25, 0.5
    st = L.mat_stone('socle_gibet', (0.24, 0.23, 0.22), 3.0, 0.4)
    box('socle', 0.05, 0.25, 0, 0.45, 0.75, 0.35, st, 0.03)
    box('poteau', px_ - 0.09, py_ - 0.09, 0.35, px_ + 0.09, py_ + 0.09, 3.1, M['wood'], 0.01)
    box('bras', px_ - 0.12, py_ - 0.07, 2.95, 0.98, py_ + 0.07, 3.1, M['wood'], 0.01)
    beam('contrefiche', (px_ + 0.08, py_, 2.35), (px_ + 0.6, py_, 2.97), 0.09, 0.07, (0, 1, 0), M['wood'])
    rope = L.mat_flat('corde_noire', (0.17, 0.13, 0.08), 0.9)
    nx = 0.86
    box('corde', nx - 0.012, py_ - 0.012, 2.15, nx + 0.012, py_ + 0.012, 2.96, rope, 0)
    # nœud coulant vide, légèrement tourné
    for i in range(12):
        a0, a1 = 2 * math.pi * i / 12, 2 * math.pi * (i + 1) / 12
        p0 = (nx + math.sin(a0) * 0.11, py_ + math.sin(a0) * 0.03, 2.03 - math.cos(a0) * 0.13)
        p1 = (nx + math.sin(a1) * 0.11, py_ + math.sin(a1) * 0.03, 2.03 - math.cos(a1) * 0.13)
        beam('noeud', p0, p1, 0.025, 0.025, (0, 1, 0), rope, 0)
    box('enroulement', nx - 0.03, py_ - 0.03, 2.12, nx + 0.03, py_ + 0.03, 2.25, rope, 0.01)
    crow = L.mat_flat('corbeau', (0.015, 0.015, 0.02), 0.4)
    blob('corbeau', 0.6, py_, 3.2, 0.08, crow, seed=1, rough=0.05, sx=1.6)
    blob('tete_corbeau', 0.7, py_, 3.27, 0.045, crow, seed=2, rough=0.05)
    beam('bec', (0.74, py_, 3.27), (0.8, py_, 3.25), 0.02, 0.02, (0, 1, 0), crow, 0)
    beam('queue', (0.5, py_, 3.18), (0.4, py_, 3.12), 0.06, 0.02, (0, 0, 1), crow, 0)
    # ossements et terre retournée au pied
    bone = L.mat_flat('os', (0.45, 0.42, 0.35), 0.7)
    beam('os', (0.62, 0.62, 0.03), (0.82, 0.72, 0.03), 0.03, 0.03, (0, 0, 1), bone, 0)
    blob('crane', 0.72, 0.35, 0.06, 0.07, bone, seed=3, rough=0.05, sz=0.85)
    blob('terre', 0.75, 0.55, 0.0, 0.2, M['soil'], seed=5, rough=0.2, sz=0.2, sx=1.4)


# ---------------------------------------------------------------------------
# Remparts : un morceau par case, qui se raccorde exactement à ses voisins.
# Tout est périodique de période 1 case le long du mur (créneaux, texture), pour éviter les coutures.
RH = 2.0          # hauteur du chemin de ronde
PAR = 0.32        # hauteur du parapet plein
MER = 0.36        # hauteur des merlons au-dessus du parapet


def mat_rempart(across='y'):
    """Moellons (Voronoï) sur des coordonnées enroulées : motif de période 1 le long de x + y.
    Sur les faces horizontales (chemin de ronde), la coordonnée en travers du mur (`across`) remplace la hauteur."""
    t = L._NT('rempart_' + across)
    s = t.sep()
    u = t.math('MULTIPLY', t.math('ADD', s.outputs[0], s.outputs[1]), 2 * math.pi)
    R = 1.0 / (2 * math.pi)
    nz = t.n('ShaderNodeSeparateXYZ')
    t.link(t.geo.outputs['Normal'], nz.inputs[0])
    flat = t.math('ABSOLUTE', nz.outputs[2])
    third = t.math('ADD', s.outputs[2], t.math('MULTIPLY', flat, s.outputs[1 if across == 'y' else 0]))
    vec = t.comb(t.math('MULTIPLY', t.math('COSINE', u), R), t.math('MULTIPLY', t.math('SINE', u), R),
                 t.math('MULTIPLY', third, 1.25))
    vor = t.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    t.link(vec, vor.inputs['Vector'])
    vor.inputs['Scale'].default_value = 4.2
    vor.inputs['Randomness'].default_value = 0.8
    vc = t.n('ShaderNodeTexVoronoi', feature='F1')
    t.link(vec, vc.inputs['Vector'])
    vc.inputs['Scale'].default_value = 4.2
    vc.inputs['Randomness'].default_value = 0.8
    joint = t.math('GREATER_THAN', vor.outputs['Distance'], 0.06)
    sepc = t.n('ShaderNodeSeparateColor')
    t.link(vc.outputs['Color'], sepc.inputs[0])
    base = (0.27, 0.26, 0.245)
    tone = t.ramp(sepc.outputs[0], [(0.0, tuple(c * 0.72 for c in base)), (0.5, base), (1.0, tuple(c * 1.22 for c in base))])
    nz = t.noise(vec, 9.0, 5.0).outputs[0]
    tone = t.mix(t.math('MULTIPLY', nz, 0.3), tone, (0.16, 0.155, 0.145))
    col = t.mix(joint, (0.12, 0.115, 0.105), tone)
    # mousse et salissures au pied, coulures sombres sous les créneaux
    mz = t.math('SUBTRACT', 1.0, t.math('MULTIPLY', s.outputs[2], 1.3), clamp=True)
    mn = t.noise(vec, 3.0, 4.0).outputs[0]
    col = t.mix(t.math('MULTIPLY', t.math('MULTIPLY', mz, t.math('GREATER_THAN', mn, 0.48)), 0.45), col, (0.10, 0.13, 0.06))
    st = t.n('ShaderNodeTexNoise')
    t.link(t.comb(t.math('MULTIPLY', t.math('COSINE', u), 0.8), t.math('MULTIPLY', t.math('SINE', u), 0.8),
                  t.math('MULTIPLY', s.outputs[2], 0.15)), st.inputs['Vector'])
    st.inputs['Scale'].default_value = 3.0
    col = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', st.outputs[0], 0.64), 0.12), col, (0.09, 0.09, 0.085))
    col = t.grime(col, s, 0.55)
    h = t.math('ADD', t.math('MULTIPLY', joint, 0.6), t.math('MULTIPLY', nz, 0.4))
    t.bump(h, 0.6, 0.04)
    return t.out(col, 0.93)


# Profil en travers, d mesuré depuis la campagne (0) vers le bourg (2) : l'enceinte occupe deux cases.
# (nom, d0, d1, z0, z1, biseau, rôle) ; rôle 'int' : éléments du côté bourg, retirés dans les angles.
PROFIL = [
    ('glacis', 0.06, 1.86, 0.0, 0.4, 0.0, ''),
    ('courtine', 0.12, 1.8, 0.4, RH - 0.1, 0.0, ''),
    ('cordon', 0.09, 0.3, RH - 0.12, RH, 0.0, ''),
    ('cordon', 1.7, 1.83, RH - 0.12, RH, 0.0, 'int'),
    ('dalles', 0.3, 1.7, RH - 0.1, RH, 0.0, ''),
    ('parapet', 0.12, 0.32, RH, RH + PAR, 0.0, ''),
    ('garde_corps', 1.62, 1.8, RH, RH + 0.24, 0.006, 'int'),
]


def _rempart_part(M, mat, side, half, other=None, dz=0.0):
    """Morceau d'une case : côté `side` ('n','s','o','e'), moitié `half` (0 : case extérieure, 1 : case intérieure).
    other : (côté, moitié) de l'autre mur dans une case d'angle."""
    along, outer = SIDES[side]
    lo = float(half)

    def c_of(d):  # position en travers dans la case, à partir de d (profil)
        dl = d - lo
        return dl if outer < 0 else 1.0 - dl

    # bornes le long du mur
    def a_range(kind, role):
        if other is None:
            return 0.0, 1.0
        oside, ohalf = other
        oalong, oouter = SIDES[oside]
        if ohalf == 0:            # l'autre mur est extérieur dans cette case : on s'arrête à sa face
            if role == 'int':
                return None
            dd = (0.06 if kind == 'glacis' else 0.12) + 0.015  # bout noyé dans l'autre mur (pas de faces confondues)
            return (dd, 1.0) if oouter < 0 else (0.0, 1.0 - dd)
        if half == 1 and role == 'int':   # angle intérieur : le garde-corps part de celui de l'autre mur
            return (0.62, 1.0) if oouter < 0 else (0.0, 0.38)
        return 0.0, 1.0

    def put(name, a0, a1, d0, d1, z0, z1, bevel, m=None):
        d0, d1 = max(d0, lo), min(d1, lo + 1.0)
        if d1 - d0 < 1e-4 or a1 - a0 < 1e-4:
            return
        c0, c1 = sorted((c_of(d0), c_of(d1)))
        if along == 'x':
            box(name, a0, c0, z0, a1, c1, z1, m or mat, bevel)
        else:
            box(name, c0, a0, z0, c1, a1, z1, m or mat, bevel)

    for name, d0, d1, z0, z1, bev, role in PROFIL:
        r = a_range(name, role)
        if r:  # dans un angle, les dalles du second mur un peu plus bas : pas de faces confondues
            put(name, r[0], r[1], d0, d1, z0, z1 + (dz if name == 'dalles' else 0.0), bev)
    r = a_range('merlon', '')
    if r:
        for a in (0.0, 0.5):  # merlons : 0,25 plein / 0,25 vide (période 1 case)
            a0, a1 = max(a + 0.01, r[0]), min(a + 0.24, r[1])
            put('merlon', a0, a1, 0.12, 0.32, RH + PAR, RH + PAR + MER, 0.01)
            put('couvre', a0, a1, 0.11, 0.33, RH + PAR + MER - 0.04, RH + PAR + MER, 0.004)
    return put


SIDES = {'n': ('x', -1), 's': ('x', 1), 'o': ('y', -1), 'e': ('y', 1)}


def rempart(M, parts, slit=False):
    """parts : 'n0', 'o1'… ou deux parties pour une case d'angle ('n0o1'). Le chiffre : 0 case extérieure, 1 intérieure."""
    ps = [(parts[i], int(parts[i + 1])) for i in range(0, len(parts), 2)]
    for i, (side, half) in enumerate(ps):
        other = ps[1 - i] if len(ps) == 2 else None
        across = 'y' if SIDES[side][0] == 'x' else 'x'
        if 'rempart_' + across not in M:
            M['rempart_' + across] = mat_rempart(across)
        put = _rempart_part(M, M['rempart_' + across], side, half, other, dz=-0.006 * i)
        if slit and half == 0 and other is None:  # meurtrière sur la face extérieure
            put('meurtriere', 0.47, 0.53, 0.105, 0.125, 0.75, 1.5, 0.0, M['dark'])


def rempart_keys():
    keys = {}
    for side in 'nsoe':
        for h in '01':
            keys[side + h] = False
        if side in 'se':
            keys[side + '0.1'] = True
    for a, b in (('n', 'o'), ('n', 'e'), ('s', 'o'), ('s', 'e')):
        for ha in '01':
            for hb in '01':
                keys[a + ha + b + hb] = False
    return keys


# Clé -> (fonction, cases occupées, bloquant)
ALL = {
    'etal': (etal_legumes, [[0, 0], [1, 0]], True),
    'etal.1': (etal_tissus, [[0, 0], [1, 0]], True),
    'etal.2': (etal_poteries, [[0, 0], [1, 0]], True),
    'charrette': (charrette, [[0, 0], [1, 0]], True),
    'tonneaux': (tonneaux, None, True),
    'caisses': (caisses, None, True),
    'botte_foin': (botte_foin, None, True),
    'tas_bois': (tas_bois, None, True),
    'banc': (banc, None, True),
    'abreuvoir': (abreuvoir, [[0, 0], [1, 0]], True),
    'lanterne': (lanterne, None, True),
    'arbre_village': (lambda M: arbre(M, 'arbre_village'), None, True),
    'arbre_village.1': (lambda M: arbre(M, 'arbre_village.1'), None, True),
    'arbre_village.2': (lambda M: arbre(M, 'arbre_village.2'), None, True),
    'palissade_x': (lambda M: palissade(M, 'x'), None, True),
    'palissade_y': (lambda M: palissade(M, 'y'), None, True),
    'linge': (linge, [[0, 0], [1, 0]], True),
    'potager': (potager, None, False),
    'fontaine': (fontaine, [[0, 0], [1, 0], [0, 1], [1, 1]], True),
    'pilori': (pilori, None, True),
    'gibet': (gibet, None, True),
}
for _k, _slit in rempart_keys().items():
    ALL['rempart_' + _k] = ((lambda p, sl: (lambda M: rempart(M, p, sl)))(_k.split('.')[0], _slit), None, True)
LIGHTS = {'lanterne': [0.88, 0.5, 1.97]}


def render_decor(key, samples, outdir):
    fn, cases, blocking = ALL[key]
    L.reset()
    L.add_moonlight()
    M = mats()
    mark = set(L.bpy.data.objects.keys())
    fn(M)
    objs = [o for o in L.bpy.data.objects if o.name not in mark]
    cs = cases or [[0, 0]]
    pts = [(cx + dx, cy + dy, 0) for cx, cy in cs for dx in (0, 1) for dy in (0, 1)]
    left, top, W, H = L.frame_for(objs, margin=4, extra_pts=pts)
    cam, pl = L.camera_for(left, top, W, H)
    xs = [c[0] for c in cs]
    ys = [c[1] for c in cs]
    sol = L.shadow_catcher(min(xs), min(ys), max(xs) + 1, max(ys) + 1, 4)
    path = os.path.join(outdir, key + '.png')
    L.do_render(path, W, H, samples, quant=False)
    tmp = path + '.ombre.png'
    L.render_shadow(tmp, W, H, sol, objs)
    A.contact_shadow(path, tmp)
    os.remove(tmp)
    L.quantize(path)
    meta = {'ox': round(-pl['left'], 2), 'oy': round(16 - pl['top'], 2)}
    if cases:
        meta['cases'] = cases
    if not blocking:
        meta['bloquant'] = False
    if key in LIGHTS:
        meta['lumiere'] = LIGHTS[key]
    return meta


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = L.SAMPLES
    if '--samples' in args:
        i = args.index('--samples')
        samples = int(args[i + 1])
        del args[i:i + 2]
    outdir = os.path.join(L.OUT, '_props')
    if '--sortie' in args:
        i = args.index('--sortie')
        outdir = args[i + 1]
        del args[i:i + 2]
    os.makedirs(outdir, exist_ok=True)
    keys = args or list(ALL)
    mp = os.path.join(outdir, 'meta.json')
    meta = json.load(open(mp)) if os.path.exists(mp) else {}
    for k in keys:
        meta[k] = render_decor(k, samples, outdir)
        print('OK', k, meta[k], flush=True)
        with open(mp, 'w') as f:
            json.dump(meta, f, indent=1)
            f.write('\n')
