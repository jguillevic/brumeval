"""Rendus pré-rendus des maisons du bourg de Cendrefort (auberge, forge, maisons).

Usage :  /home/user/blender-venv/bin/python tools/blender/maisons.py [id ...] [--samples N] [--sans-interieur]
Sans id : tous les bâtiments. Sorties : client/assets/prerendu/batiments/<id>/{exterieur,ombre,interieur}.png + meta.json
(exterieur.png : bâtiment seul, sans ombre au sol ; ombre.png : ombre portée seule, même cadrage).

Les emprises, portes et meubles viennent de shared/map.js (lu via node) : la géométrie est posée
exactement sur ces cases. Murs : face extérieure sur le bord de l'emprise, épaisseur T.
Vue intérieure : sans toit ni étage ; murs nord (y = y0) et ouest (x = x0) pleine hauteur, autres murs arasés.
"""
import json
import math
import os
import subprocess
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maisons_lib as L  # noqa: E402
from maisons_lib import box, beam, poly, cylinder, point_light  # noqa: E402

T = 0.42       # épaisseur des murs
LOW = 0.3      # hauteur des murs arasés (vue intérieure)


def load_buildings():
    js = ("import('./shared/map.js').then(m=>console.log(JSON.stringify(m.BUILDINGS,"
          "(k,v)=>v instanceof Map?[...v.values()]:v)))")
    out = subprocess.check_output(['node', '-e', js], cwd=L.ROOT)
    return {b['id']: b for b in json.loads(out)}


# Description architecturale de chaque bâtiment (l'emprise vient de map.js).
SPECS = {
    'auberge': dict(ground='stone', hg=2.4, upper=2.0, jetty=0.22, roof='tile', axis='x', pitch=50,
                    plaster='ocre', floor='planks', dormer=True, sign=True, lantern=True,
                    chimney=(24.1, 35.7, 24.9, 36.4),
                    windows=[('s', 20.6, 0), ('s', 23.4, 0), ('e', 35.6, 0), ('e', 39.4, 0),
                             ('s', 20.3, 1), ('s', 22.5, 1), ('s', 24.7, 1), ('e', 35.4, 1), ('e', 37.5, 1), ('e', 39.6, 1)]),
    'forge': dict(ground='stone', hg=2.6, upper=0, roof='slate', axis='x', pitch=42, floor='flags',
                  chimney=(42.1, 33.0, 43.9, 33.95), chimney_big=True, glow='forge',
                  windows=[('s', 43.4, 0), ('e', 35.5, 0)]),
    'maison_garin': dict(ground='timber', hg=2.3, upper=0, roof='tile', axis='y', pitch=52, plaster='blanc',
                         floor='planks', chimney=(21.65, 25.5, 22.35, 26.1),
                         windows=[('s', 20.6, 0), ('s', 22.9, 0), ('e', 26.4, 0), ('gable', 0, 0)]),
    'maison_1': dict(ground='timber', hg=2.3, upper=1.9, jetty=0.18, roof='tile', axis='x', pitch=52, plaster='ocre',
                     closed=True, door=('s', 39.5), chimney=(42.0, 41.6, 42.6, 42.2),
                     windows=[('s', 41.0, 0), ('s', 42.7, 0), ('e', 41.5, 0), ('s', 39.3, 1), ('s', 41.2, 1), ('s', 43.0, 1), ('e', 41.5, 1)]),
    'maison_2': dict(ground='timber', hg=2.3, upper=0, roof='tile', axis='x', pitch=54, plaster='blanc',
                     closed=True, door=('s', 20.0), roof_color=(0.27, 0.14, 0.08),
                     windows=[('s', 21.6, 0), ('s', 23.2, 0), ('e', 42.5, 0)]),
    'maison_3': dict(ground='stone', hg=2.2, upper=1.8, jetty=0.18, roof='tile', axis='x', pitch=54, plaster='ocre',
                     closed=True, door=('e', 22.5), chimney=(19.6, 22.1, 20.15, 22.65),
                     windows=[('s', 20.5, 0), ('s', 22.5, 0), ('s', 20.5, 1), ('s', 22.6, 1), ('e', 22.5, 1)]),
    'maison_4': dict(ground='stone', hg=2.7, upper=0, roof='slate', axis='y', pitch=56, closed=True, broken=True,
                     door=('s', 29.5), chimney=(29.2, 40.4, 29.8, 41.0),
                     windows=[('e', 41.3, 0), ('e', 43.0, 0), ('s', 28.7, 0), ('gable', 0, 0)]),
}


def mats_for(spec):
    M = L.default_mats()
    if spec.get('plaster') == 'blanc':
        M['plaster'] = M['plaster_w']
    if spec['roof'] == 'slate':
        M['roof'] = L.mat_roof('ardoise', spec['axis'], (0.12, 0.13, 0.15), (0.17, 0.18, 0.2), slate=True, moss=0.35)
    else:
        b = spec.get('roof_color', (0.30, 0.15, 0.085))
        M['roof'] = L.mat_roof('tuiles', spec['axis'], b, tuple(min(1, c * 1.3) for c in b), moss=0.45)
    if spec.get('glow') == 'forge':
        M['glow'] = L.mat_glow('vitre_forge', (1.0, 0.45, 0.15), 3.5)
    return M


def build_exterior(b, spec, M):
    """Tout le bâtiment fermé, vu de dehors."""
    x0, y0, x1, y1 = b['x0'], b['y0'], b['x1'] + 1, b['y1'] + 1
    hg, up, j = spec['hg'], spec.get('upper', 0), spec.get('jetty', 0.0)
    closed, broken = spec.get('closed', False), spec.get('broken', False)
    wm = dict(M, shutter=M['shutter'])
    # --- porte ---
    if b.get('door'):
        dx, dy = b['door']['x'], b['door']['y']
        dside = 'e' if dx == b['x1'] else 'w' if dx == b['x0'] else 's' if dy == b['y1'] else 'n'
        da = dy if dside in 'ew' else dx
    else:
        dside, da = spec['door'][0], spec['door'][1] - 0.5
    a0, a1 = da + 0.12, da + 0.88
    dh = 1.65
    # --- rez-de-chaussée ---
    gmat = M['stone'] if spec['ground'] == 'stone' else M['plaster']
    if spec['ground'] == 'timber':
        # solin de pierre puis torchis à colombages
        L.walls_ring('solin', x0, y0, x1, y1, 0, 0.45, T, M['stone'], doors=[(dside, a0, a1, 0.45)])
        L.walls_ring('rdc', x0, y0, x1, y1, 0.45, hg, T, M['plaster'], doors=[(dside, a0, a1, dh - 0.45)])
    else:
        L.walls_ring('rdc', x0, y0, x1, y1, 0, hg, T, gmat, doors=[(dside, a0, a1, dh)])
        # chaînages d'angle en pierre de taille (plus claires) sur les angles visibles
        for (cx, cy) in ((x1, y1), (x0, y1), (x1, y0)):
            for k in range(int(hg / 0.36)):
                z = k * 0.36
                lx = 0.42 if k % 2 == 0 else 0.26
                ly = 0.26 if k % 2 == 0 else 0.42
                sx = -1 if cx == x1 else 1
                sy = -1 if cy == y1 else 1
                box('chaine', cx - sx * 0.035, cy - sy * 0.035, z + 0.01, cx + sx * lx, cy + sy * ly, z + 0.34, M['ashlar'], 0.03)
    # porte (vantail dans l'ouverture)
    plane = {'e': x1, 'w': x0, 's': y1, 'n': y0}[dside]
    L.door('porte', dside, a0, a1, plane - (T / 2 if dside in 'es' else -T / 2), dh, M)
    # marche de seuil
    if dside == 'e':
        box('seuil', x1 - 0.05, a0 - 0.05, 0, x1 + 0.25, a1 + 0.05, 0.1, M['stone_dark'], 0.02)
    elif dside == 's':
        box('seuil', a0 - 0.05, y1 - 0.05, 0, a1 + 0.05, y1 + 0.25, 0.1, M['stone_dark'], 0.02)
    if spec['ground'] == 'timber':
        for side in 'se':
            skip = [(a0 - 0.1, a1 + 0.1)] if side == dside else []
            for (s_, a, fl) in spec['windows']:
                if s_ == side and fl == 0:
                    skip.append((a - 0.45, a + 0.45))
            L.timber_face(f'col_{side}', side, x0, y0, x1, y1, 0.45, hg, M['wood'], spacing=1.0, skip=skip)
    # --- étage à encorbellement ---
    zt = hg
    ux0, uy0, ux1, uy1 = x0 - j, y0 - j, x1 + j, y1 + j
    if up > 0:
        # solives en about sous l'encorbellement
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
            skip = []
            for (s_, a, fl) in spec['windows']:
                if s_ == side and fl == 1:
                    skip.append((a - 0.42, a + 0.42))
            L.timber_face(f'col1_{side}', side, ux0, uy0, ux1, uy1, hg, hg + up, M['wood'], spacing=0.95, skip=skip,
                          cross=(side == 's'))
        zt = hg + up
    else:
        ux0, uy0, ux1, uy1 = x0, y0, x1, y1
    # --- fenêtres ---
    for (side, a, fl) in spec['windows']:
        if side == 'gable':
            continue
        if fl == 0:
            zc = 1.25 if hg < 2.5 else 1.35
            pl = {'s': y1, 'e': x1, 'n': y0, 'w': x0}[side]
            w, h = 0.62, 0.72
        else:
            zc = hg + up * 0.52
            pl = {'s': uy1, 'e': ux1, 'n': uy0, 'w': ux0}[side]
            w, h = 0.58, 0.7
        lit = not closed
        sh = 'closed' if closed else ('open' if fl == 1 or spec['ground'] != 'stone' else 'none')
        if broken:
            sh = 'closed'
        # fenêtre fermée ou cassée : une sur deux brisée pour le presbytère
        L.window(f'fen_{side}{a}', side, a, zc, w, h, pl, wm, lit=lit, shutters=sh,
                 broken=broken and (int(a * 10) % 2 == 0))
    # --- toit ---
    gm = M['plaster'] if spec['ground'] != 'stone' or up > 0 else M['stone']
    obs, zr = L.gable_roof('toit', ux0, uy0, ux1, uy1, zt, spec['pitch'], M['roof'], axis=spec['axis'],
                           over=0.35, over_gable=0.3, gable_mat=gm)
    axis = spec['axis']
    # colombages du pignon visible (est si faîtage selon x, sud si faîtage selon y)
    if gm is M['plaster']:
        _gable_timber(axis, ux0, uy0, ux1, uy1, zt, zr, M)
    for (side, a, fl) in spec['windows']:
        if side == 'gable':
            if axis == 'x':
                L.window('fen_pignon', 'e', (uy0 + uy1) / 2, zt + (zr - zt) * 0.35, 0.42, 0.5, ux1, wm, lit=not closed,
                         shutters='closed' if closed else 'none', broken=broken)
            else:
                L.window('fen_pignon', 's', (ux0 + ux1) / 2, zt + (zr - zt) * 0.35, 0.42, 0.5, uy1, wm, lit=not closed,
                         shutters='closed' if closed else 'none', broken=broken)
    if broken:
        _roof_hole(spec, ux0, uy0, ux1, uy1, zt, M)
    # --- lucarne ---
    if spec.get('dormer') and axis == 'x':
        _dormer((ux0 + ux1) / 2 - 0.2, ux0, uy0, ux1, uy1, zt, spec['pitch'], M, wm)
    # --- cheminée ---
    if spec.get('chimney'):
        cx0, cy0, cx1, cy1 = spec['chimney']
        top = zr + (1.3 if spec.get('chimney_big') else 0.8)
        L.chimney('cheminee', cx0, cy0, cx1, cy1, 0.0, top, M['stone'] if not broken else M['stone_dark'], M['stone_dark'])
        if spec.get('chimney_big'):
            point_light('lueur', (cx0 + cx1) / 2, (cy0 + cy1) / 2, top + 0.25, 6.0, (1.0, 0.4, 0.12), 0.2)
    # --- enseigne et lanterne ---
    if spec.get('sign'):
        _sign(x1, a0 - 0.55, hg - 0.15, M)
    if spec.get('lantern'):
        _lantern(dside, plane, a1 + 0.25, dh + 0.1, M)
    return zr


def _gable_timber(axis, ux0, uy0, ux1, uy1, zt, zr, M):
    w, d = 0.12, 0.05
    if axis == 'x':
        x = ux1
        n = (1, 0, 0)
        ym = (uy0 + uy1) / 2
        P = lambda a, z: (x, a, z)  # noqa: E731
        a0, a1, am = uy0, uy1, ym
    else:
        y = uy1
        n = (0, 1, 0)
        xm = (ux0 + ux1) / 2
        P = lambda a, z: (a, y, z)  # noqa: E731
        a0, a1, am = ux0, ux1, xm
    beam('pg_entrait', P(a0, zt + w / 2), P(a1, zt + w / 2), w * 1.3, d * 1.3, n, M['wood'])
    beam('pg_poincon', P(am, zt), P(am, zr - 0.1), w, d, n, M['wood'])
    beam('pg_r1', P(a0 + 0.1, zt + 0.1), P(am, zr - 0.12), w, d, n, M['wood'])
    beam('pg_r2', P(a1 - 0.1, zt + 0.1), P(am, zr - 0.12), w, d, n, M['wood'])
    zc = zt + (zr - zt) * 0.55
    f = 0.45 * (1 - 0.55)
    beam('pg_entrait2', P(am - (am - a0) * (1 - 0.55) * 1.0, zc), P(am + (a1 - am) * (1 - 0.55), zc), w, d, n, M['wood'])
    for s in (-1, 1):
        q = am + s * (a1 - a0) * 0.25
        beam('pg_jambe', P(q, zt + w), P(q, zt + (zr - zt) * 0.5 + 0.02), w * 0.9, d, n, M['wood'])
        beam('pg_ech', P(am + s * (a1 - a0) * 0.42, zt + w), P(am + s * 0.1, zc), w * 0.8, d * 0.9, n, M['wood'])
    del f


def _dormer(xd, ux0, uy0, ux1, uy1, zt, pitch, M, wm):
    tp = math.tan(math.radians(pitch))
    ym = (uy0 + uy1) / 2
    yf = uy1 - 0.9                      # façade de la lucarne
    zf = zt + (uy1 - yf) * tp           # hauteur du toit à cet endroit
    w2 = 0.48
    z0, z1 = zf - 0.15, zf + 1.0
    box('lucarne', xd - w2, ym - 0.5, z0, xd + w2, yf, z1, M['plaster'], 0.01)
    for sx in (-1, 1):
        beam('luc_pot', (xd + sx * (w2 - 0.06), yf, z0 + 0.1), (xd + sx * (w2 - 0.06), yf, z1), 0.1, 0.05, (0, 1, 0), M['wood'])
    L.window('fen_lucarne', 's', xd, zf + 0.45, 0.42, 0.5, yf, wm, lit=True, shutters='none')
    L.gable_roof('luc_toit', xd - w2, ym - 0.5, xd + w2, yf, z1, 55, M['roof'], axis='y', over=0.12, over_gable=0.15,
                 gable_mat=M['plaster'], thick=0.08)


def _roof_hole(spec, ux0, uy0, ux1, uy1, zt, M):
    """Toit crevé du presbytère : trou sombre et chevrons à nu sur le pan est (ou sud)."""
    tp = math.tan(math.radians(spec['pitch']))
    if spec['axis'] == 'y':
        xm = (ux0 + ux1) / 2
        yc = (uy0 + uy1) / 2 + 0.4
        xa, xb = xm + 0.25, ux1 - 0.15
        za, zb = zt + (ux1 - xb) * tp, zt + (ux1 - xa) * tp
        n = (math.sin(math.radians(spec['pitch'])), 0, math.cos(math.radians(spec['pitch'])))
        # contour déchiqueté du trou (ardoises arrachées), sur le plan du pan est
        def on(xx, yy):
            return (xx + n[0] * 0.012, yy, zt + (ux1 - xx) * tp + n[2] * 0.012)
        ring = [(xa, yc - 0.35), (xa + 0.15, yc - 0.55), (xa + 0.32, yc - 0.42), (xb - 0.1, yc - 0.5), (xb, yc - 0.2),
                (xb - 0.05, yc + 0.3), (xb - 0.2, yc + 0.5), (xa + 0.3, yc + 0.38), (xa + 0.1, yc + 0.5), (xa - 0.02, yc + 0.15)]
        pts = [on(*q) for q in ring] + [on((xa + xb) / 2, yc)]
        c = len(ring)
        poly('trou', pts, [(i, (i + 1) % c, c) for i in range(c)], L.mat_flat('trou', (0.008, 0.008, 0.01), 1.0))
        rafter = L.mat_flat('chevron_pourri', (0.06, 0.045, 0.035), 0.9)
        beam('chevron', on(xa + 0.05, yc + 0.05), on(xb - 0.05, yc + 0.12), 0.05, 0.04, n, rafter)


def _sign(x1, ya, z, M):
    """Enseigne pendue à une potence en fer, perpendiculaire à la façade est."""
    beam('potence', (x1 - 0.05, ya, z), (x1 + 0.85, ya, z), 0.05, 0.05, (0, 0, 1), M['iron'])
    beam('potence_jambe', (x1, ya, z - 0.45), (x1 + 0.5, ya, z), 0.035, 0.035, (0, 1, 0), M['iron'])
    for xx in (x1 + 0.25, x1 + 0.75):
        box('chainette', xx - 0.01, ya - 0.01, z - 0.15, xx + 0.01, ya + 0.01, z, M['iron'], 0)
    box('enseigne', x1 + 0.15, ya - 0.035, z - 0.8, x1 + 0.9, ya + 0.035, z - 0.15, L.mat_flat('peinture', (0.42, 0.28, 0.12), 0.7), 0.015)
    box('enseigne_cadre', x1 + 0.12, ya - 0.04, z - 0.18, x1 + 0.88, ya + 0.04, z - 0.14, M['wood'], 0.005)
    # cloche (le « Glas ») peinte en relief
    bell = L.material('cloche', (0.55, 0.42, 0.18), 0.35)
    bell.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.8
    cylinder('cloche', x1 + 0.52, ya + 0.06, z - 0.68, z - 0.34, 0.19, bell, 14, r1=0.07)
    cylinder('cloche', x1 + 0.52, ya - 0.06, z - 0.68, z - 0.34, 0.19, bell, 14, r1=0.07)
    point_light('enseigne', x1 + 0.5, ya + 0.6, z - 0.2, 6.0, (1.0, 0.65, 0.3), 0.05)


def _lantern(side, plane, a, z, M):
    if side == 'e':
        x, y = plane + 0.12, a
    else:
        x, y = a, plane + 0.12
    box('lanterne_bras', x - 0.12, y - 0.015, z + 0.3, x + 0.02, y + 0.015, z + 0.33, M['iron'], 0)
    box('lanterne', x - 0.07, y - 0.07, z, x + 0.07, y + 0.07, z + 0.22, L.mat_glow('lanterne_v', (1.0, 0.7, 0.35), 6.0), 0.005)
    box('lanterne_toit', x - 0.09, y - 0.09, z + 0.22, x + 0.09, y + 0.09, z + 0.28, M['iron'], 0.01)
    point_light('lanterne', x + 0.1, y, z + 0.1, 12.0, (1.0, 0.65, 0.3), 0.05)


# ---------------------------------------------------------------------------
# Intérieurs
# ---------------------------------------------------------------------------
def build_interior(b, spec, M):
    x0, y0, x1, y1 = b['x0'], b['y0'], b['x1'] + 1, b['y1'] + 1
    hg = spec['hg']
    stone = spec['ground'] == 'stone' and spec.get('upper', 0) == 0
    inner = M['stone'] if stone else M['plaster']
    fmat = M['flags'] if spec.get('floor') == 'flags' else M['floor']
    box('sol', x0 + 0.01, y0 + 0.01, -0.02, x1 - 0.01, y1 - 0.01, 0.02, fmat, 0)
    dx, dy = b['door']['x'], b['door']['y']
    dside = 'e' if dx == b['x1'] else 'w' if dx == b['x0'] else 's' if dy == b['y1'] else 'n'
    da = dy if dside in 'ew' else dx
    # murs du fond pleine hauteur
    box('mur_n', x0, y0, 0, x1, y0 + T, hg, inner, 0.02)
    box('mur_w', x0, y0 + T, 0, x0 + T, y1, hg, inner, 0.02)
    # murs arasés (porte : trou d'une case)
    low = M['stone'] if spec['ground'] == 'stone' else M['stone']
    L.walls_ring('mur_bas', x0, y0, x1, y1, 0, LOW, T, low, doors=[(dside, da + 0.05, da + 0.95, LOW + 1)], sides='se')
    # poteaux et sablière sur les murs du fond (bois apparent) + lambris bas
    if not stone:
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
    box('plinthe', x0 + T, y0 + T, 0, x1 - T, y0 + T + 0.03, 0.12, M['wood'], 0.005)
    box('plinthe', x0 + T, y0 + T, 0, x0 + T + 0.03, y1 - T, 0.12, M['wood'], 0.005)
    # fenêtres des murs du fond (lueur de nuit, fermées par volets côté intérieur : sombres)
    wm = dict(M)
    L.window('fen_in_n', 's', (x0 + x1) / 2 - 1.0, 1.35, 0.55, 0.65, y0 + T, wm, lit=False, shutters='none')
    L.window('fen_in_w', 'e', (y0 + y1) / 2 + 0.5, 1.35, 0.55, 0.65, x0 + T, wm, lit=False, shutters='none')
    # meubles
    fur = b['furniture']
    done = set()
    for f in fur:
        k = (f['type'], f['x'], f['y'])
        if k in done:
            continue
        t = f['type']
        same = [g for g in fur if g['type'] == t]
        if t == 'tonneau':
            L.f_barrel(f['x'], f['y'], M)
        elif t == 'comptoir':
            xs = sorted(g['x'] for g in same if g['y'] == f['y'])
            L.f_counter(xs[0], xs[-1], f['y'], M)
            for xx in xs:
                done.add((t, xx, f['y']))
        elif t == 'table':
            L.f_table(f['x'], f['y'], M)
        elif t == 'foyer' and b['id'] == 'forge':
            xs = sorted(g['x'] for g in same if g['y'] == f['y'])
            L.f_forge_hearth(xs[0], xs[-1], f['y'], M)
            for xx in xs:
                done.add((t, xx, f['y']))
        elif t == 'foyer':
            L.f_hearth(f['x'], f['y'], M)
        elif t == 'enclume':
            L.f_anvil(f['x'], f['y'], M)
        elif t == 'etagere':
            side = 'n' if f['y'] == b['y0'] + 1 else 's' if f['y'] == b['y1'] - 1 else 'w'
            if b['id'] == 'maison_garin':
                side = 'e'
            L.f_shelf(f['x'], f['y'], M, side=side, h=1.5 if side == 'n' else 1.15)
        elif t == 'lit':
            ys = sorted(g['y'] for g in same if g['x'] == f['x'])
            L.f_bed(f['x'], ys[0], ys[-1], M)
            for yy in ys:
                done.add((t, f['x'], yy))
        done.add(k)
    # éclairage chaud
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    if b['id'] == 'auberge':
        # lustre (roue de bougies) au-dessus de la salle
        point_light('lustre', 22.6, 37.4, 2.3, 130.0, (1.0, 0.66, 0.32), 0.4)
        point_light('applique', 19.6, 38.6, 1.7, 15.0, (1.0, 0.62, 0.3), 0.08)
        _sconce(x0 + T, 38.6, 1.5, 'e', M)
        # petit mobilier d'ambiance : tonneau couché sur les deux debout, caisse
        L.f_barrel(20, 39, M, lying=True, cy=0.55)
        box('caisse', 24.05, 39.15, 0, 24.65, 39.75, 0.45, M['wood2'], 0.02)
    elif b['id'] == 'forge':
        L.f_tools_rack(40, 33, M)
        _sconce(x0 + T, 36.5, 1.5, 'e', M)
        point_light('applique', 40.0, 36.5, 1.6, 10.0, (1.0, 0.6, 0.3), 0.08)
        # pile de charbon et barres de fer
        for k in range(5):
            cylinder('charbon', 43.3 + 0.12 * (k % 2), 36.4 + 0.15 * k, 0, 0.18 - 0.02 * k, 0.22, M['soot'], 8, r1=0.05)
        for k in range(4):
            box('barre', 40.1, 37.3 + k * 0.08, 0.02, 41.0, 37.35 + k * 0.08, 0.06, M['iron'], 0)
    else:
        point_light('chandelle', 23.5, 26.5, 0.85, 10.0, (1.0, 0.65, 0.3), 0.04)
        cylinder('chandelle', 23.5, 26.45, 0.5, 0.62, 0.025, M['candle'], 8)
        point_light('ambiance', cx, cy, 2.2, 35.0, (1.0, 0.62, 0.3), 0.5)
        _sconce(x0 + T, 28.6, 1.5, 'e', M)
        point_light('applique', x0 + T + 0.25, 28.6, 1.6, 8.0, (1.0, 0.62, 0.3), 0.06)
        # coffre au pied du lit, tabouret
        box('coffre', 20.15, 28.15, 0, 20.85, 28.6, 0.4, M['wood2'], 0.03)
        box('coffre_ferrure', 20.15, 28.33, 0.0, 20.85, 28.37, 0.41, M['iron'], 0)


def _sconce(x, y, z, side, M):
    box('applique', x, y - 0.05, z - 0.1, x + 0.1, y + 0.05, z, M['iron'], 0)
    cylinder('cierge', x + 0.08, y, z, z + 0.14, 0.025, M['candle'], 8)


# ---------------------------------------------------------------------------
def render_building(bid, B, samples, outdir=L.OUT, interior=True):
    b = B[bid]
    spec = SPECS[bid]
    L.reset()
    sun = L.add_moonlight()
    M = mats_for(spec)
    S = L.Scene()
    S.tag('both')
    S.groups['both'].append(sun)
    build_exterior(b, spec, M)
    ext = S.tag('ext')
    has_int = not spec.get('closed') and b.get('door')
    if has_int:
        build_interior(b, spec, M)
        S.tag('int')
    x0, y0, x1, y1 = b['x0'], b['y0'], b['x1'] + 1, b['y1'] + 1
    left, top, W, H = L.frame_for(ext, margin=6)
    cam, pl = L.camera_for(left, top, W, H)
    catcher = L.shadow_catcher(x0, y0, x1, y1, 12)
    S.tag('ext')
    d = os.path.join(outdir, bid)
    S.show('ext')
    # Bâtiment seul (sol invisible, pas d'ombre au sol), puis son ombre portée seule au même cadrage.
    L.do_render(os.path.join(d, 'exterieur.png'), W, H, samples)
    L.render_shadow(os.path.join(d, 'ombre.png'), W, H, catcher, ext, L.SHADOW_ALPHA)
    int_pl = None
    if has_int and interior:
        S.show('int')
        catcher.hide_render = True
        sun.data.energy = 2.0
        L.do_render(os.path.join(d, 'interieur.png'), W, H, samples)
    if has_int:
        int_pl = dict(pl)
    L.write_meta(bid, pl, int_pl, origin={'x0': b['x0'], 'y0': b['y0']}, outdir=outdir)
    print('OK', bid, pl, flush=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = L.SAMPLES
    if '--samples' in args:
        i = args.index('--samples')
        samples = int(args[i + 1])
        del args[i:i + 2]
    interior = '--sans-interieur' not in args
    args = [a for a in args if a != '--sans-interieur']
    B = load_buildings()
    ids = args or list(SPECS)
    for bid in ids:
        render_building(bid, B, samples, interior=interior)
