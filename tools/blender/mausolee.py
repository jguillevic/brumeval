"""Mausolée des abbés (ruines du Glas) : l'entrée de la crypte, bâtiment fermé sans intérieur.

Usage :  /home/user/blender-venv/bin/python tools/blender/mausolee.py [--samples N] [--rapide]
Sorties : client/assets/prerendu/batiments/mausolee_glas/{exterieur,ombre}.png + meta.json

Emprise lue dans shared/map.js (x 40..42, y 105..107, soit le carré [40, 43] × [105, 108]) ; porte en (42, 106)
sur la face est (passage « crypte_descente »). Petit édifice gothique sobre en pierre grise usée : socle, murs en
léger retrait, contreforts d'angle, toit d'ardoise à deux pans au faîtage est-ouest (pignon est, côté porte, face à
la caméra), rampants de pierre, croix au sommet du pignon, porte en arc brisé à battants de fer, mousse et cendre.
Rien ne dépasse l'emprise ; pas d'ombre au sol dans exterieur.png (elle est dans ombre.png).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import maisons_lib as L  # noqa: E402
from maisons_lib import box, poly, point_light  # noqa: E402

BID = 'mausolee_glas'
INSET = 0.13      # retrait des murs par rapport au bord de l'emprise (socle et contreforts vont jusqu'au bord)
SOCLE = 0.2       # hauteur du socle
WALL = 2.0        # haut des murs (≈ 78 px de map.js)
PITCH = 56        # pente du toit (gothique, raide)
DOOR_W, DOOR_HS = 0.78, 0.95   # largeur de la porte, hauteur des piédroits (au-dessus du socle)


def load_building(bid):
    """Bâtiment tel que le jeu le place (shared/map.js, buildWorld de la carte principale)."""
    import json
    import subprocess
    js = ("import('./shared/map.js').then(m=>{const B=m.buildWorld(m.MAIN_MAP).buildings;"
          "console.log(JSON.stringify((B instanceof Map?[...B.values()]:B).find(b=>b.id==='%s')))})" % bid)
    return json.loads(subprocess.check_output(['node', '-e', js], cwd=L.ROOT))


# ---------------------------------------------------------------------------- profils d'arc (repris d'eglise.py)
def lancet(w, hs, k=1.0, n=8):
    """Profil d'arc brisé (u, v) : largeur w, hauteur des piédroits hs, rayon k·w."""
    r = k * w
    t1 = math.acos((r - w / 2) / r)
    right = [(w / 2 - r + r * math.cos(t1 * i / n), hs + r * math.sin(t1 * i / n)) for i in range(n + 1)]
    left = [(-x, y) for (x, y) in reversed(right[:-1])]
    return [(w / 2, 0.0)] + right + left + [(-w / 2, 0.0)]


def frame(origin, u, nrm):
    """Repère d'une face : a le long de u, v vers le haut, d selon la normale sortante (coordonnées de jeu)."""
    ox, oy, oz = origin
    return lambda a, v, d: (ox + u[0] * a + nrm[0] * d, oy + u[1] * a + nrm[1] * d, oz + v)


def prism(name, fr, prof, d0, d1, mat):
    m = len(prof)
    verts = [fr(a, v, d0) for a, v in prof] + [fr(a, v, d1) for a, v in prof]
    faces = [tuple(range(m)), tuple(range(m, 2 * m))[::-1]]
    faces += [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
    return poly(name, verts, faces, mat)


def band(name, fr, inner, outer, d0, d1, mat):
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
    return poly(name, verts, faces, mat)


def cut(target, cutters):
    """Perce `target` avec des volumes (booléen exact), puis les supprime."""
    for c in cutters:
        mod = target.modifiers.new('trou', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = c
        mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = target
    for mod in list(target.modifiers):
        if mod.type == 'BOOLEAN':
            bpy.ops.object.modifier_apply(modifier=mod.name)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)


# ---------------------------------------------------------------------------- matériaux
def mats():
    M = L.default_mats()
    # pierre grise usée, un peu bleutée (SLATE), mousse au pied ; pierre de taille plus claire pour les moulures
    M['stone'] = L.mat_stone('pierre_mausolee', (0.27, 0.27, 0.28), 4.2, moss=0.55, mortar=(0.17, 0.17, 0.17))
    M['dress'] = L.mat_stone('pierre_taille_m', (0.36, 0.355, 0.345), 1.6, moss=0.3, mortar=(0.24, 0.235, 0.22))
    M['socle'] = L.mat_stone('socle_m', (0.23, 0.23, 0.235), 2.4, moss=0.7)
    M['roof'] = L.mat_roof('ardoise_m', 'x', (0.09, 0.10, 0.12), (0.13, 0.14, 0.16), slate=True, moss=0.5)
    M['iron'] = L.mat_iron('fer_m')
    M['black'] = L.mat_flat('noir', (0.012, 0.012, 0.014), 0.9)
    M['ash'] = L.mat_flat('cendre', (0.33, 0.32, 0.31), 1.0)
    M['moss'] = L.mat_flat('mousse', (0.10, 0.14, 0.06), 1.0)
    return M


# ---------------------------------------------------------------------------- géométrie
def build(b, M):
    X0, Y0, X1, Y1 = b['x0'], b['y0'], b['x1'] + 1, b['y1'] + 1
    x0, y0, x1, y1 = X0 + INSET, Y0 + INSET, X1 - INSET, Y1 - INSET
    ym = (Y0 + Y1) / 2
    dy = b['door']['y'] + 0.5          # axe de la porte le long de la face est

    # Socle (jusqu'au bord de l'emprise) et larmier.
    box('socle', X0 + 0.02, Y0 + 0.02, 0, X1 - 0.02, Y1 - 0.02, SOCLE, M['socle'], 0.03)
    box('larmier', x0 - 0.05, y0 - 0.05, SOCLE, x1 + 0.05, y1 + 0.05, SOCLE + 0.07, M['dress'], 0.02)

    # Murs pleins (pas d'intérieur), percés de la porte en arc brisé sur la face est.
    walls = box('murs', x0, y0, SOCLE, x1, y1, WALL, M['stone'], 0)
    fe = frame((x1, dy, SOCLE), (0, -1), (1, 0))   # face est : a vers le nord (gauche à l'écran), d vers l'est
    ebr = DOOR_W + 0.22
    cutters = [prism('trou_porte', fe, lancet(DOOR_W, DOOR_HS), -0.34, 0.4, None),
               prism('trou_ebrasement', fe, lancet(ebr, DOOR_HS, (DOOR_W / 2 + 0.11) / ebr), -0.12, 0.4, None)]
    # meurtrières aveugles (fentes en lancette) au sud et à l'ouest
    fs = frame((x0 + (x1 - x0) / 2, y1, SOCLE), (1, 0), (0, 1))
    cutters.append(prism('trou_fente_s', fs, [(a, v + 0.75) for a, v in lancet(0.16, 0.55)], -0.12, 0.3, None))
    cut(walls, cutters)
    m = walls.modifiers.new('biseau', 'BEVEL')
    m.width, m.segments, m.limit_method = 0.02, 1, 'ANGLE'
    prism('fond_fente_s', fs, [(a, v + 0.75) for a, v in lancet(0.16, 0.55)], -0.12, -0.1, M['black'])

    # Porte : voussures en pierre de taille, deux battants de fer à pentures et rivets, seuil.
    for i, (wi, d) in enumerate([(ebr, 0.04), (ebr + 0.22, 0.09)]):
        k = (DOOR_W / 2 + 0.11 + i * 0.11) / wi
        band(f'voussure{i}', fe, lancet(wi, DOOR_HS, k), lancet(wi + 0.12, DOOR_HS, (k * wi + 0.06) / (wi + 0.12)), -0.02, d, M['dress'])
    prism('battants', fe, lancet(DOOR_W, DOOR_HS), -0.34, -0.29, M['iron'])
    prism('joint_battants', fe, [(-0.012, 0.0), (0.012, 0.0), (0.012, DOOR_HS + 0.62), (-0.012, DOOR_HS + 0.62)], -0.29, -0.285, M['black'])
    for zz in (0.22, 0.62, 1.02):
        for s in (-1, 1):
            a0, a1 = (0.03, DOOR_W / 2 - 0.02) if s > 0 else (-DOOR_W / 2 + 0.02, -0.03)
            prism('penture', fe, [(a0, zz), (a1, zz), (a1, zz + 0.05), (a0, zz + 0.05)], -0.29, -0.27, M['iron'])
            for k in range(3):
                a = a0 + (a1 - a0) * (0.18 + 0.32 * k)
                prism('rivet', fe, [(a - 0.016, zz + 0.009), (a + 0.016, zz + 0.009), (a + 0.016, zz + 0.041), (a - 0.016, zz + 0.041)],
                      -0.27, -0.255, M['iron'])
    for s in (-1, 1):   # anneaux de tirage
        a = s * 0.09
        prism('anneau', fe, [(a - 0.035, 0.72), (a + 0.035, 0.72), (a + 0.035, 0.79), (a - 0.035, 0.79)], -0.29, -0.25, M['iron'])
    box('seuil', x1 - 0.3, dy - ebr / 2 - 0.05, SOCLE - 0.02, X1 - 0.02, dy + ebr / 2 + 0.05, SOCLE + 0.03, M['dress'], 0.015)
    box('marche', X1 - 0.26, dy - ebr / 2 - 0.08, 0, X1 - 0.02, dy + ebr / 2 + 0.08, SOCLE - 0.05, M['socle'], 0.015)

    # Piliers d'angle (contreforts carrés) jusqu'au bord de l'emprise, chaperon en pyramide.
    P = 0.36
    for (cx, cy, sx, sy) in ((X0, Y0, 1, 1), (X1, Y0, -1, 1), (X0, Y1, 1, -1), (X1, Y1, -1, -1)):
        ax, bx = sorted((cx + sx * 0.02, cx + sx * P))
        ay, by = sorted((cy + sy * 0.02, cy + sy * P))
        box('pilier', ax, ay, SOCLE, bx, by, 1.5, M['dress'], 0.02)
        box('pilier_bandeau', ax - 0.0, ay - 0.0, 1.5, bx, by, 1.56, M['dress'], 0.01)
        mx, my = (ax + bx) / 2, (ay + by) / 2
        poly('pilier_chaperon', [(ax, ay, 1.56), (bx, ay, 1.56), (bx, by, 1.56), (ax, by, 1.56), (mx, my, 1.86)],
             [(0, 1, 2, 3), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], M['dress'])

    # Corniche sous l'avant-toit (faces sud et est visibles, et les autres pour l'ombre).
    box('corniche', x0 - 0.06, y0 - 0.06, WALL - 0.1, x1 + 0.06, y1 + 0.06, WALL, M['dress'], 0.015)

    # Toit d'ardoise, faîtage est-ouest : pignons est (porte) et ouest en pierre. Débords tenus dans l'emprise.
    over = INSET - 0.04
    _, zr = L.gable_roof('toit', x0, y0, x1, y1, WALL, PITCH, M['roof'], axis='x', over=over, over_gable=0.0,
                         thick=0.1, gable_mat=M['stone'])
    tp = math.tan(math.radians(PITCH))
    # Rampants de pierre (pignons-murs qui dépassent légèrement le toit), est et ouest.
    for gx, nx in ((x1, 1), (x0, -1)):
        xa, xb = (gx - 0.22, gx + 0.03) if nx > 0 else (gx - 0.03, gx + 0.22)
        for s in (-1, 1):
            ye = ym + s * ((y1 - y0) / 2 + over)
            ze = WALL - over * tp
            # dalle de rampant du bas de pente jusqu'au faîte, épaisse de 0,14 au-dessus du toit
            q = [(xa, ye, ze + 0.02), (xb, ye, ze + 0.02), (xb, ym, zr + 0.02), (xa, ym, zr + 0.02)]
            q2 = [(p[0], p[1], p[2] + 0.16) for p in q]
            poly('rampant', q + q2, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['dress'], 0.01)
        # sommier (petit bloc) au pied de chaque rampant
        for s in (-1, 1):
            yy = ym + s * ((y1 - y0) / 2 - 0.08)
            box('sommier', xa, yy - 0.13, WALL - 0.12, xb, yy + 0.13, WALL + 0.1, M['dress'], 0.015)

    # Croix de pierre au sommet du pignon est, fleuron au pignon ouest.
    cx_ = x1 - 0.09
    zc = zr + 0.15
    box('croix_base', cx_ - 0.09, ym - 0.1, zc - 0.04, cx_ + 0.09, ym + 0.1, zc + 0.1, M['dress'], 0.01)
    box('croix_fut', cx_ - 0.045, ym - 0.045, zc + 0.1, cx_ + 0.045, ym + 0.045, zc + 0.78, M['dress'], 0.008)
    box('croix_bras', cx_ - 0.045, ym - 0.21, zc + 0.48, cx_ + 0.045, ym + 0.21, zc + 0.57, M['dress'], 0.008)
    xw = x0 + 0.09
    box('fleuron_base', xw - 0.08, ym - 0.08, zc - 0.04, xw + 0.08, ym + 0.08, zc + 0.1, M['dress'], 0.01)
    L.cylinder('fleuron', xw, ym, zc + 0.1, zc + 0.42, 0.07, M['dress'], 8, r1=0.0)

    # Oculus aveugle (quadrilobe) au pignon est, au-dessus de la porte.
    fg = frame((x1, ym, 0), (0, -1), (1, 0))
    zo = WALL + (zr - WALL) * 0.42
    lob = []
    for i in range(32):
        a = 2 * math.pi * i / 32
        r = 0.17 + 0.045 * math.cos(4 * a)
        lob.append((r * math.cos(a), zo + r * math.sin(a)))
    prism('oculus', fg, lob, -0.03, 0.012, M['black'])
    ring_o = [(0.27 * math.cos(2 * math.pi * i / 32), zo + 0.27 * math.sin(2 * math.pi * i / 32)) for i in range(32)]
    prism('oculus_cadre', fg, ring_o, -0.01, 0.006, M['dress'])
    # Mousse en coussinets au pied des murs, cendre amassée contre le socle (dans l'emprise).
    import random
    rnd = random.Random(7)
    spots = [(x0 + 0.25, y1 + 0.02), (x0 + 1.6, y1 + 0.03), (x1 + 0.02, y0 + 0.35), (x1 + 0.03, y1 - 0.3),
             (x0 + 2.3, y1 + 0.02), (x1 + 0.02, y0 + 1.0)]
    for i, (sx_, sy_) in enumerate(spots):
        L.blob('mousse', sx_, sy_, SOCLE + 0.02, 0.09 + rnd.random() * 0.05, M['moss'], seed=i, sz=0.35, sx=1.4, sy=1.4)
    for i, (sx_, sy_) in enumerate([(X1 - 0.08, Y0 + 0.25), (X0 + 0.5, Y1 - 0.06), (X1 - 0.1, Y1 - 0.12), (X0 + 1.9, Y1 - 0.07)]):
        L.blob('cendre', sx_, sy_, 0.0, 0.11 + rnd.random() * 0.05, M['ash'], seed=10 + i, sz=0.45, sx=1.3, sy=1.0)
    # mousse en plaques sur les ardoises du pan sud (bas de pente)
    for i in range(5):
        xx = x0 + 0.35 + i * 0.55 + rnd.random() * 0.15
        yy = y1 + over - 0.25 - rnd.random() * 0.25
        zz = L.roof_z(x0 - 0, y0 - over, x1, y1 + over, WALL - over * tp, PITCH, 'x', xx, yy)
        L.blob('mousse_toit', xx, yy, zz, 0.07, M['moss'], seed=30 + i, sz=0.3, sx=1.6, sy=1.0)

    # Lueur chaude de la veilleuse posée devant la porte (le feu lui-même est dessiné par le jeu).
    point_light('veilleuse', 43.4, 105.4, 0.35, 9.0, (1.0, 0.6, 0.28), 0.05)
    return zr


# ---------------------------------------------------------------------------- rendu
def main():
    args = sys.argv[1:]
    samples = 16 if '--rapide' in args else L.SAMPLES
    if '--samples' in args:
        samples = int(args[args.index('--samples') + 1])
    b = load_building(BID)
    L.reset()
    L.add_moonlight()
    M = mats()
    before = set(bpy.data.objects.keys())
    build(b, M)
    ext = [o for o in bpy.data.objects if o.name not in before]
    X0, Y0, X1, Y1 = b['x0'], b['y0'], b['x1'] + 1, b['y1'] + 1
    left, top, W, H = L.frame_for(ext, margin=6)
    _, pl = L.camera_for(left, top, W, H)
    catcher = L.shadow_catcher(X0, Y0, X1, Y1, 10)
    d = os.path.join(L.OUT, BID)
    L.do_render(os.path.join(d, 'exterieur.png'), W, H, samples)
    L.render_shadow(os.path.join(d, 'ombre.png'), W, H, catcher, ext, L.SHADOW_ALPHA)
    L.write_meta(BID, pl, None, origin={'x0': b['x0'], 'y0': b['y0']})
    print('OK', BID, pl, flush=True)


if __name__ == '__main__':
    main()
