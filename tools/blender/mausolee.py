"""Mausolée des abbés (ruines du Glas) : l'entrée de la crypte, bâtiment fermé sans intérieur.

Usage :  ~/blender-venv/bin/python tools/blender/mausolee.py [--samples N] [--rapide]
         puis  python3 -I scripts/batiments-alleger.py client/assets/prerendu/batiments mausolee_glas
Sorties : client/assets/prerendu/batiments/mausolee_glas/{exterieur,ombre}.png + meta.json

Emprise lue dans shared/map.js (x 40..42, y 105..107, soit le carré [40, 43] × [105, 108]) ; porte en (42, 106)
sur la face est (passage « crypte_descente »), veilleuse posée par le jeu en (43.4, 105.4).

Même langage que l'Église de la Veille (eglise.py, dont on reprend les matériaux) : calcaire appareillé gris,
pierre de taille plus claire aux moulures, ardoise, chêne ferré, vitrail. Petite chapelle funéraire gothique :
socle mouluré, contreforts d'angle à glacis coiffés de pinacles, toit d'ardoise raide au faîtage est-ouest, pignons
à rampants de pierre et crochets, croix au pignon est ; à l'est, côté caméra, un portail en avant-corps (gâble à
trilobe, colonnettes, trois voussures, battants de chêne ferrés, seuil) que la veilleuse éclaire : l'entrée se lit
de loin. Une lancette grillée au sud laisse voir une lueur de cierge. Mousse, lierre et cendre au pied.
Rien ne dépasse l'emprise ; pas d'ombre au sol dans exterieur.png (elle est dans ombre.png).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import maisons_lib as L  # noqa: E402
from maisons_lib import box, poly, point_light  # noqa: E402
import eglise as E  # noqa: E402  (matériaux de l'église : même pierre, même ardoise)

BID = 'mausolee_glas'
INSET = 0.2       # retrait des murs par rapport au bord de l'emprise (socle et contreforts vont jusqu'au bord)
SOCLE = 0.24      # hauteur du socle
WALL = 2.2        # haut des murs
PITCH = 58        # pente du toit (gothique, raide)
DOOR_W, DOOR_HS = 0.8, 0.98    # largeur de la porte, hauteur des piédroits (au-dessus du socle)
PORCH = 0.16      # saillie de l'avant-corps du portail devant le mur est
PORCH_HW = 0.78   # demi-largeur de l'avant-corps
VEILLEUSE = (43.4, 105.4)       # shared/map.js (lumières de la carte principale)


def load_building(bid):
    """Bâtiment tel que le jeu le place (shared/map.js, buildWorld de la carte principale)."""
    import json
    import subprocess
    js = ("import('./shared/map.js').then(m=>{const B=m.buildWorld(m.MAIN_MAP).buildings;"
          "console.log(JSON.stringify((B instanceof Map?[...B.values()]:B).find(b=>b.id==='%s')))})" % bid)
    return json.loads(subprocess.check_output(['node', '-e', js], cwd=L.ROOT))


# ---------------------------------------------------------------------------- profils et volumes
def lancet(w, hs, k=1.0, n=9):
    """Profil d'arc brisé (u, v) : largeur w, hauteur des piédroits hs, rayon k·w."""
    r = k * w
    t1 = math.acos((r - w / 2) / r)
    right = [(w / 2 - r + r * math.cos(t1 * i / n), hs + r * math.sin(t1 * i / n)) for i in range(n + 1)]
    left = [(-x, y) for (x, y) in reversed(right[:-1])]
    return [(w / 2, 0.0)] + right + left + [(-w / 2, 0.0)]


def apex(w, hs, k=1.0):
    r = k * w
    return hs + math.sqrt(r * r - (r - w / 2) ** 2)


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


def voussures(name, fr, w, hs, k, rings, d0, d1, mat, step=0.11):
    """Arcs concentriques en ressaut autour d'une baie (w, hs, k) : chaque anneau un peu plus large et plus saillant."""
    r0 = k * w
    for i in range(rings):
        wi, wo = w + 2 * step * i, w + 2 * step * (i + 1)
        ki, ko = (r0 + step * i) / wi, (r0 + step * (i + 1)) / wo
        band(f'{name}{i}', fr, lancet(wi, hs, ki), lancet(wo, hs, ko), d0, d1 + (d1 - d0) * 0.6 * i, mat)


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


def pyramid(name, x, y, z0, z1, r, mat):
    poly(name, [(x - r, y - r, z0), (x + r, y - r, z0), (x + r, y + r, z0), (x - r, y + r, z0), (x, y, z1)],
         [(0, 1, 2, 3), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], mat)


# ---------------------------------------------------------------------------- matériaux
def mat_slate_x(name='ardoise_mausolee', base=(0.10, 0.11, 0.13)):
    """Ardoise de l'église (E.mat_slate), rangs le long de x (faîtage est-ouest)."""
    N = E.Nodes(name)
    X, Y, Z = N.xyz(N.pos())
    p = N.pos()
    vec = N.vec(X, N.math('MULTIPLY', Z, 1.0 / math.sin(math.radians(PITCH))))
    col, gap = N.brick(vec, 0.21, 0.1, mortar=0.008, c1=(1, 1, 1), c2=(0, 0, 0), smooth=0.4)
    tone = N.ramp(N.xyz(col)[0], 0.72, 1.18, 0.0, 1.0)
    c = N.mix(1.0, base, N.vec(tone, tone, tone), 'MULTIPLY')
    big = N.noise(p, 0.9, 3, 0.5)
    c = N.mix(N.ramp(big, 0.0, 0.5, 0.4, 0.75), c, (0.17, 0.17, 0.16))
    lich = N.noise(p, 5.0, 3, 0.6)
    c = N.mix(N.ramp(lich, 0.0, 0.7, 0.62, 0.72), c, (0.34, 0.37, 0.22))
    c = N.mix(gap, c, (0.03, 0.03, 0.035))
    frac = N.math('FRACT', N.math('DIVIDE', N.xyz(vec)[1], 0.1))
    h = N.math('ADD', N.math('MULTIPLY', frac, 0.5), N.math('MULTIPLY', N.math('SUBTRACT', 1.0, gap), 0.5))
    rough = N.ramp(lich, 0.42, 0.85, 0.5, 0.7)
    return N.out(c, rough=rough, normal=N.bump(h, 0.6, 0.02), spec=0.45)


class Mats:
    def __init__(self):
        # Même calcaire que l'église, plus gris et plus vieux (ruines), blocs à l'échelle du petit édifice.
        self.stone = E.mat_stone('pierre_mausolee', base=(0.25, 0.24, 0.22), block=(0.38, 0.18))
        self.dress = E.mat_stone('pierre_taille_mausolee', base=(0.31, 0.30, 0.27), block=(0.5, 0.25))
        self.socle = E.mat_stone('socle_mausolee', base=(0.21, 0.20, 0.185), block=(0.55, 0.24))
        self.slate = mat_slate_x()
        self.wood = E.mat_wood('porte_mausolee', base=(0.19, 0.10, 0.05), planks=0.13)
        self.iron = E.mat_plain('fer_mausolee', (0.05, 0.05, 0.055), rough=0.45, metal=0.9, noise=0.4)
        self.black = E.mat_plain('noir_mausolee', (0.01, 0.01, 0.012), rough=1.0)
        self.glass = E.mat_glass('vitrail_mausolee', strength=0.55)
        self.ash = E.mat_plain('cendre_mausolee', (0.17, 0.165, 0.16), rough=1.0, noise=0.4)
        self.moss = E.mat_plain('mousse_mausolee', (0.09, 0.13, 0.05), rough=1.0, noise=0.5)
        self.ivy = E.mat_ivy()


# ---------------------------------------------------------------------------- géométrie
def build(b, M):
    X0, Y0, X1, Y1 = b['x0'], b['y0'], b['x1'] + 1, b['y1'] + 1
    x0, y0, x1, y1 = X0 + INSET, Y0 + INSET, X1 - INSET, Y1 - INSET
    ym = (Y0 + Y1) / 2
    dy = b['door']['y'] + 0.5          # axe de la porte le long de la face est
    xp = x1 + PORCH                    # nu de l'avant-corps du portail
    tp = math.tan(math.radians(PITCH))

    # --- socle mouluré (jusqu'au bord de l'emprise) et larmier
    box('socle', X0 + 0.03, Y0 + 0.03, 0, X1 - 0.03, Y1 - 0.03, SOCLE, M.socle, 0.03)
    box('larmier', x0 - 0.06, y0 - 0.06, SOCLE, x1 + 0.06, y1 + 0.06, SOCLE + 0.08, M.dress, 0.02)

    # --- murs pleins (pas d'intérieur) : porte en arc brisé à l'est, lancette au sud
    walls = box('murs', x0, y0, SOCLE, x1, y1, WALL, M.stone, 0)
    porch = box('avant_corps', x1 - 0.05, dy - PORCH_HW, SOCLE + 0.08, xp, dy + PORCH_HW, 2.12, M.stone, 0)
    fe = frame((xp, dy, SOCLE), (0, -1), (1, 0))   # face est du portail : a vers le nord (gauche à l'écran)
    opening = lancet(DOOR_W, DOOR_HS)
    deep = lambda: prism('trou_porte', fe, opening, -(PORCH + 0.5), 0.2, None)  # noqa: E731
    cut(porch, [deep()])
    fs = frame(((x0 + x1) / 2, y1, SOCLE), (1, 0), (0, 1))
    WIN_W, WIN_HS, WIN_Z = 0.3, 0.62, 0.72
    win = [(a, v + WIN_Z) for a, v in lancet(WIN_W, WIN_HS)]
    cut(walls, [deep(), prism('trou_fenetre_s', fs, win, -0.16, 0.3, None)])
    for ob in (walls, porch):
        m = ob.modifiers.new('biseau', 'BEVEL')
        m.width, m.segments, m.limit_method = 0.02, 1, 'ANGLE'

    # --- lancette sud : vitrail sombre (un cierge brûle dedans), barreaux, encadrement, appui
    prism('vitrail_s', fs, win, -0.17, -0.13, M.glass)
    for a in (-0.06, 0.06):
        prism('barreau', fs, [(a - 0.012, WIN_Z), (a + 0.012, WIN_Z), (a + 0.012, WIN_Z + 0.9), (a - 0.012, WIN_Z + 0.9)], -0.1, -0.07, M.iron)
    for v in (WIN_Z + 0.25, WIN_Z + 0.55):
        prism('traverse', fs, [(-0.16, v), (0.16, v), (0.16, v + 0.024), (-0.16, v + 0.024)], -0.1, -0.07, M.iron)
    band('fenetre_cadre', fs, win, [(a * (WIN_W + 0.14) / WIN_W, (v - WIN_Z) * 1.0 + WIN_Z + (0.07 if v > WIN_Z + 0.01 else 0.0))
                                    for a, v in win], -0.02, 0.04, M.dress)
    prism('fenetre_appui', fs, [(-0.25, WIN_Z - 0.07), (0.25, WIN_Z - 0.07), (0.25, WIN_Z), (-0.25, WIN_Z)], -0.05, 0.08, M.dress)
    # lueur du cierge derrière la lancette (faible : on la devine)
    point_light('cierge', (x0 + x1) / 2, y1 - 0.45, SOCLE + 0.9, 1.2, (1.0, 0.58, 0.25), 0.04)

    # --- portail : ébrasement en voussures, colonnettes, battants de chêne ferrés, seuil
    voussures('voussure', fe, DOOR_W, DOOR_HS, 1.0, 3, -0.03, 0.04, M.dress, step=0.1)
    for s in (-1, 1):
        a = s * (DOOR_W / 2 + 0.06)
        cyl_x, cyl_y = xp + 0.035, dy - a
        L.cylinder('colonnette', cyl_x, cyl_y, SOCLE, SOCLE + DOOR_HS - 0.08, 0.045, M.dress, 10)
        box('chapiteau', cyl_x - 0.07, cyl_y - 0.07, SOCLE + DOOR_HS - 0.08, cyl_x + 0.07, cyl_y + 0.07, SOCLE + DOOR_HS, M.dress, 0.012)
        box('base_col', cyl_x - 0.065, cyl_y - 0.065, SOCLE, cyl_x + 0.065, cyl_y + 0.065, SOCLE + 0.07, M.dress, 0.01)
    leaf_d = -(PORCH + 0.2)            # battants en retrait dans l'épaisseur (ombre de l'ébrasement)
    prism('battants', fe, opening, leaf_d - 0.05, leaf_d, M.wood)
    prism('joint_battants', fe, [(-0.012, 0.0), (0.012, 0.0), (0.012, apex(DOOR_W, DOOR_HS) - 0.02), (-0.012, apex(DOOR_W, DOOR_HS) - 0.02)],
          leaf_d, leaf_d + 0.005, M.black)
    for zz in (0.18, 0.55, 0.92):
        for s in (-1, 1):
            a0, a1 = (0.03, DOOR_W / 2 - 0.03) if s > 0 else (-DOOR_W / 2 + 0.03, -0.03)
            prism('penture', fe, [(a0, zz), (a1, zz), (a1, zz + 0.045), (a0, zz + 0.045)], leaf_d, leaf_d + 0.018, M.iron)
            tip = a1 if s > 0 else a0      # fleur de la penture vers le centre
            prism('penture_fleur', fe, [(tip - 0.03, zz - 0.02), (tip + 0.03, zz - 0.02), (tip + 0.03, zz + 0.065), (tip - 0.03, zz + 0.065)],
                  leaf_d, leaf_d + 0.02, M.iron)
    for s in (-1, 1):                  # anneaux de tirage et serrure
        a = s * 0.1
        L.cylinder('anneau', fe(a, 0.66, leaf_d + 0.03)[0], fe(a, 0.66, 0)[1], SOCLE + 0.6, SOCLE + 0.7, 0.04, M.iron, 10)
    prism('serrure', fe, [(0.03, 0.7), (0.1, 0.7), (0.1, 0.8), (0.03, 0.8)], leaf_d, leaf_d + 0.025, M.iron)
    box('seuil', x1 - 0.1, dy - DOOR_W / 2 - 0.12, SOCLE - 0.03, X1 - 0.02, dy + DOOR_W / 2 + 0.12, SOCLE + 0.03, M.dress, 0.015)
    box('marche', X1 - 0.18, dy - DOOR_W / 2 - 0.2, 0, X1 - 0.01, dy + DOOR_W / 2 + 0.2, SOCLE - 0.1, M.socle, 0.015)

    # --- gâble du portail : fronton triangulaire à trilobe aveugle, rampants, fleuron
    zg0, zg1 = 2.12, 2.12 + PORCH_HW * 1.25
    poly('gable_portail', [(x1 - 0.05, dy - PORCH_HW, zg0), (x1 - 0.05, dy + PORCH_HW, zg0), (x1 - 0.05, dy, zg1),
                           (xp, dy - PORCH_HW, zg0), (xp, dy + PORCH_HW, zg0), (xp, dy, zg1)],
         [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], M.stone)
    box('cordon_portail', x1 - 0.05, dy - PORCH_HW - 0.04, 2.06, xp + 0.04, dy + PORCH_HW + 0.04, 2.14, M.dress, 0.012)
    for s in (-1, 1):
        q = [(x1 - 0.05, dy + s * (PORCH_HW + 0.05), zg0 + 0.02), (xp + 0.04, dy + s * (PORCH_HW + 0.05), zg0 + 0.02),
             (xp + 0.04, dy, zg1 + 0.06), (x1 - 0.05, dy, zg1 + 0.06)]
        poly('rampant_portail', q + [(p[0], p[1], p[2] + 0.09) for p in q],
             [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M.dress, 0.008)
        for k in (1, 2):               # crochets
            t = k / 3
            cy_ = dy + s * (PORCH_HW + 0.05) * (1 - t)
            cz_ = zg0 + 0.1 + (zg1 - zg0 + 0.04) * t
            L.blob('crochet', xp + 0.0, cy_, cz_ + 0.04, 0.045, M.dress, seed=40 + k + (s > 0) * 3, sz=0.9, sx=1.4, sy=0.9)
    pyramid('fleuron_portail', xp - 0.04, dy, zg1 + 0.12, zg1 + 0.42, 0.06, M.dress)
    # croix gravée au centre du gâble (creux sombre)
    zx = zg0 + 0.3 - SOCLE
    prism('croix_gravee', fe, [(-0.025, zx - 0.12), (0.025, zx - 0.12), (0.025, zx + 0.14), (-0.025, zx + 0.14)], -0.02, 0.004, M.black)
    prism('croix_gravee', fe, [(-0.09, zx + 0.03), (0.09, zx + 0.03), (0.09, zx + 0.075), (-0.09, zx + 0.075)], -0.02, 0.004, M.black)

    # --- contreforts d'angle à glacis, coiffés de pinacles (dans l'emprise)
    P = 0.44
    for (cx, cy, sx, sy) in ((X0, Y0, 1, 1), (X1, Y0, -1, 1), (X0, Y1, 1, -1), (X1, Y1, -1, -1)):
        ax, bx = sorted((cx + sx * 0.03, cx + sx * P))
        ay, by = sorted((cy + sy * 0.03, cy + sy * P))
        box('contrefort', ax, ay, SOCLE, bx, by, 1.55, M.dress, 0.02)
        box('contrefort_bandeau', ax - 0.02, ay - 0.02, 1.0, bx + 0.02, by + 0.02, 1.06, M.dress, 0.01)
        mx, my = (ax + bx) / 2, (ay + by) / 2
        h = 0.13
        box('pinacle_fut', mx - h, my - h, 1.55, mx + h, my + h, 2.42, M.dress, 0.015)
        for (ox, oy) in ((1, 0), (-1, 0), (0, 1), (0, -1)):   # gâbles miniatures sur les quatre faces du pinacle
            tx, ty = -oy, ox
            fx, fy = mx + ox * (h + 0.005), my + oy * (h + 0.005)
            poly('pinacle_gablet', [(fx - tx * h, fy - ty * h, 2.3), (fx + tx * h, fy + ty * h, 2.3), (fx, fy, 2.55)],
                 [(0, 1, 2)], M.dress)
        pyramid('pinacle_fleche', mx, my, 2.42, 3.05, h + 0.01, M.dress)
        L.blob('pinacle_bouton', mx, my, 3.08, 0.05, M.dress, seed=int(cx + cy), sz=1.2)

    # --- corniche sous l'avant-toit
    box('corniche', x0 - 0.07, y0 - 0.07, WALL - 0.12, x1 + 0.07, y1 + 0.07, WALL, M.dress, 0.015)

    # --- toit d'ardoise, faîtage est-ouest : pignons est (portail) et ouest en pierre. Débords tenus dans l'emprise.
    over = INSET - 0.06
    _, zr = L.gable_roof('toit', x0, y0, x1, y1, WALL, PITCH, M.slate, axis='x', over=over, over_gable=0.0,
                         thick=0.1, gable_mat=M.stone)
    # rampants de pierre (pignons-murs qui dépassent le toit) et crochets
    for gx, nx in ((x1, 1), (x0, -1)):
        xa, xb = (gx - 0.24, gx + 0.04) if nx > 0 else (gx - 0.04, gx + 0.24)
        for s in (-1, 1):
            ye = ym + s * ((y1 - y0) / 2 + over)
            ze = WALL - over * tp
            q = [(xa, ye, ze + 0.02), (xb, ye, ze + 0.02), (xb, ym, zr + 0.02), (xa, ym, zr + 0.02)]
            poly('rampant', q + [(p[0], p[1], p[2] + 0.17) for p in q],
                 [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M.dress, 0.01)
            if nx > 0:
                for k in (1, 2, 3):
                    t = k / 4
                    L.blob('crochet', (xa + xb) / 2, ye + (ym - ye) * t, ze + (zr - ze) * t + 0.24, 0.06, M.dress,
                           seed=60 + k + (s > 0) * 5, sz=0.9, sx=1.0, sy=1.3)
            yy = ym + s * ((y1 - y0) / 2 - 0.06)
            box('sommier', xa, yy - 0.14, WALL - 0.14, xb, yy + 0.14, WALL + 0.12, M.dress, 0.015)

    # --- croix de pierre au pignon est (à la caméra), fleuron au pignon ouest
    cx_ = x1 - 0.1
    zc = zr + 0.17
    box('croix_base', cx_ - 0.1, ym - 0.11, zc - 0.05, cx_ + 0.1, ym + 0.11, zc + 0.12, M.dress, 0.01)
    box('croix_fut', cx_ - 0.05, ym - 0.05, zc + 0.12, cx_ + 0.05, ym + 0.05, zc + 0.92, M.dress, 0.008)
    box('croix_bras', cx_ - 0.05, ym - 0.24, zc + 0.56, cx_ + 0.05, ym + 0.24, zc + 0.66, M.dress, 0.008)
    xw = x0 + 0.1
    box('fleuron_base', xw - 0.08, ym - 0.08, zc - 0.05, xw + 0.08, ym + 0.08, zc + 0.1, M.dress, 0.01)
    pyramid('fleuron', xw, ym, zc + 0.1, zc + 0.5, 0.07, M.dress)

    # --- rose aveugle (quadrilobe) au pignon est, au-dessus du gâble du portail
    fg = frame((x1, ym, 0), (0, -1), (1, 0))
    zo = WALL + (zr - WALL) * 0.5
    lob = []
    for i in range(32):
        a = 2 * math.pi * i / 32
        r = 0.16 + 0.045 * math.cos(4 * a)
        lob.append((r * math.cos(a), zo + r * math.sin(a)))
    prism('rose', fg, lob, -0.03, 0.012, M.black)
    ring_o = [(0.27 * math.cos(2 * math.pi * i / 32), zo + 0.27 * math.sin(2 * math.pi * i / 32)) for i in range(32)]
    prism('rose_cadre', fg, ring_o, -0.01, 0.03, M.dress)

    # --- mousse, lierre, cendre (dans l'emprise)
    rnd = random.Random(7)
    spots = [(x0 + 0.6, y1 + 0.03), (x0 + 1.7, y1 + 0.03), (x1 + 0.03, y0 + 0.62), (x1 + 0.03, y1 - 0.55), (x0 + 2.1, y1 + 0.02)]
    for i, (sx_, sy_) in enumerate(spots):
        L.blob('mousse', sx_, sy_, SOCLE + 0.03, 0.08 + rnd.random() * 0.05, M.moss, seed=i, sz=0.35, sx=1.5, sy=1.2)
    for i, (sx_, sy_) in enumerate([(X1 - 0.08, Y0 + 0.55), (X0 + 0.7, Y1 - 0.06), (X1 - 0.08, Y1 - 0.58), (X0 + 1.9, Y1 - 0.07)]):
        L.blob('cendre', sx_, sy_, 0.0, 0.1 + rnd.random() * 0.05, M.ash, seed=10 + i, sz=0.45, sx=1.3, sy=1.0)
    for i in range(6):                 # plaques de lichen sur le pan sud, en bas de pente
        xx = x0 + 0.3 + i * 0.42 + rnd.random() * 0.12
        yy = y1 + over - 0.2 - rnd.random() * 0.3
        zz = L.roof_z(x0, y0 - over, x1, y1 + over, WALL - over * tp, PITCH, 'x', xx, yy)
        L.blob('mousse_toit', xx, yy, zz, 0.06, M.moss, seed=30 + i, sz=0.3, sx=1.6, sy=1.0)
    ivy(M, (X0 + 0.44, y1, SOCLE), (1, 0), (0, 1), 0.55, 1.25)       # lierre au pied ouest de la face sud

    # --- la veilleuse (le feu lui-même est dessiné par le jeu) éclaire le portail
    point_light('veilleuse', VEILLEUSE[0], VEILLEUSE[1], 0.4, 16.0, (1.0, 0.6, 0.28), 0.05)
    return zr


def ivy(M, origin, u, nrm, wdt, hmax):
    """Lierre plaqué contre un mur (même feuillage que celui de l'église)."""
    rnd = random.Random(11)
    fr = frame(origin, u, nrm)
    verts, faces = [], []
    for _ in range(int(700 * wdt)):
        a = rnd.random() ** 1.5 * wdt
        v = rnd.random() ** 1.4 * hmax * max(0.0, 1 - (a / wdt) ** 2) ** 0.5
        s = rnd.uniform(0.04, 0.07)
        d = rnd.uniform(0.02, 0.06)
        ang = rnd.uniform(0, math.tau)
        c, sn = math.cos(ang) * s, math.sin(ang) * s
        base = len(verts)
        for (du, dv, dd) in ((c, sn, 0.0), (-sn * 0.7, c * 0.7, 0.03), (-c, -sn, 0.0), (sn * 0.7, -c * 0.7, -0.01)):
            verts.append(fr(a + du, v + dv, d + dd))
        faces.append((base, base + 1, base + 2, base + 3))
    poly('lierre', verts, faces, M.ivy)


# ---------------------------------------------------------------------------- rendu
def main():
    args = sys.argv[1:]
    samples = 16 if '--rapide' in args else L.SAMPLES
    if '--samples' in args:
        samples = int(args[args.index('--samples') + 1])
    b = load_building(BID)
    L.reset()
    L.add_moonlight()
    M = Mats()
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
