"""Crypte du Glas : décor rendu (sols, murs, ossuaire, chapelle noyée, tombeaux, linceuls, grille, cierges), carte `crypte`.

Usage :  ~/blender-venv/bin/python tools/blender/crypte.py [clé ou préfixe ...] [--samples N]
         puis  python3 scripts/atlas-props.py
Sortie : client/assets/prerendu/batiments/_props/<clé>.png + entrées de _props/meta.json (les autres clés sont gardées),
         {"ox", "oy"} = point au sol au centre de la case, "poids" pour les variantes plus fréquentes.
         Un argument qui finit par « * » rend toutes les clés de ce préfixe (`crypte_sol*`).

Même langage que l'église et le mausolée (matériaux d'eglise.py : calcaire appareillé, pierre de taille), ici plus
sombre, salpêtré, usé. Chaque objet est modélisé sur la case (0, 0). Les murs occupent la case entière et se raccordent
en murs continus ; leurs faces visibles sont au sud (+y, gauche de l'écran) et à l'est (+x, droite) : ce sont les murs
nord et ouest des salles qui montrent leur appareil, leurs niches et leurs soupiraux. Le dessus des murs (les voûtes
sont arasées pour voir les salles) porte un **couronnement** de pierre de taille claire, en saillie sur une corniche :
vu de dessus, il dessine le contour des salles. Le remblai entre les salles (`crypte_roche`) est un massif sombre et
brut, sans couronnement, pour que les murs se détachent. Comme dans les vues en coupe, les murs du côté de la caméra
(sud et est des salles, dont on ne verrait que le dos) et le remblai sont coupés bas : rien ne cache le fond des salles.

L'obscurité est posée par le jeu (shared/map.js, buildCrypte : underground, lumières de `dressing`) ; les flammes des
cierges sont rendues ici, et la lumière qui leur répond est un feu de la carte au même endroit.

Familles (le client choisit : client/prerendu-decor.js, cryptKey et cryptFloor ; placements forcés : `dressing`) :
  sols (cases de 64 × 32, posés par le jeu comme le dallage) :
    crypte_sol (+ .1 à .5)        dallage usé, fendu, joints poussiéreux (narthex, antichambre, linceuls)
    crypte_cendre (+ .1, .2)      dallage sous la cendre (narthex, salle des six)
    crypte_pas_s, crypte_pas_o    la cendre et les pas des six (vers le sud +y, vers l'ouest -x)
    crypte_sol_os (+ .1 à .3)     dallage de l'ossuaire : poussière d'os, fragments, un crâne parfois
    crypte_tombale (+ .1 à .3)    dalles funéraires gravées (croix, crosse, calice, épitaphe) : caveau, salle des six
    crypte_eau (+ .1 à .3)        chapelle basse noyée : dallage sous une eau noire et immobile
    crypte_brut (+ .1 à .3)       boyaux : moellons inégaux et terre battue
  murs :  crypte_mur (+ .1 pilastre, .2 épitaphe, .3 ébréché, .4 nu), crypte_mur_noye (+ .1) murs de la chapelle,
          crypte_mur_bas (+ .1), crypte_mur_bas_noye : murs du côté de la caméra (sud et est des salles), coupés bas,
          crypte_ossuaire (+ .1 fémurs, .2 croix de crânes), crypte_roche (remblai), crypte_escalier (la remontée)
          crypte_niche (cierges), crypte_ossuaire_niche (crâne et cierge), crypte_soupirail (lueur froide),
          crypte_torche (torche éteinte sur son crochet : la flamme est celle du jeu)
  isolés : crypte_os (+ .1) piles d'os, crypte_pilier, crypte_pilier_noye
  tombes : crypte_tombeau (+ .1 crosse), crypte_tombeau_helier (vide, couvercle repoussé)
           crypte_linceul (+ .1), crypte_linceul_sergent (arraché), crypte_linceul_vide (le septième), crypte_herse
  objets : crypte_cierges (+ .1) cierges au sol, crypte_cierge_pascal (grand cierge sur pied, flamme du jeu)
           crypte_grille, crypte_grille_levee (deux cases le long d'une colonne, voir client/scene.js drawGates)
           lore_petite_caisse, lore_gisant_masse (+ _lu), lore_cloche_crypte (+ _lu) : objets à examiner
  mobilier : voir la section « mobilier » ; salles resserrées (décembre 2026) : crypte_lutrin (registre des morts),
           crypte_brasero (braises, flamme du jeu), crypte_cranes_pile (pyramide de crânes), crypte_caisses (vivres)
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maisons_lib as L  # noqa: E402
from maisons_lib import box, cylinder, poly, point_light  # noqa: E402
import eglise as E  # noqa: E402
from accessoires import contact_shadow  # noqa: E402
from mausolee import band, frame, lancet, prism  # noqa: E402

PROPS = os.path.join(L.OUT, '_props')
HW = 1.35          # hauteur des murs (voûtes basses, arasées : on voit les salles)
CAP = 0.06         # épaisseur du couronnement
TOP = HW + CAP     # dessus des murs et du remblai
WEIGHTS = {'crypte_mur': 4, 'crypte_mur.4': 4, 'crypte_mur.1': 2, 'crypte_ossuaire': 2, 'crypte_ossuaire.1': 2,
           'crypte_sol': 3, 'crypte_sol.1': 3, 'crypte_sol.2': 2, 'crypte_brut': 2, 'crypte_mur_noye': 3}
WARM = (1.0, 0.6, 0.3)
COLD = (0.62, 0.74, 1.0)


# ---------------------------------------------------------------------------- matériaux
def mat_bloc(name, base, rough=0.92, var=0.25, bump=0.5, pits=0.4):
    """Pierre en blocs séparés : ton tiré par objet (chaque pierre la sienne), grain, piqûres, salissure en creux."""
    N = E.Nodes(name)
    p = N.pos()
    info = N.new('ShaderNodeObjectInfo')
    tone = N.ramp(info.outputs['Random'], 1.0 - var, 1.0 + var * 0.6, 0.0, 1.0)
    c = N.mix(1.0, base, N.vec(tone, tone, tone), 'MULTIPLY')
    big = N.noise(p, 2.2, 3, 0.5)
    c = N.mix(N.ramp(big, 0.0, 0.5, 0.35, 0.7), c, N.mix(1.0, c, (0.80, 0.76, 0.68), 'MULTIPLY'))
    fine = N.noise(p, 22.0, 5, 0.7)
    c = N.mix(N.ramp(fine, 0.0, pits, 0.62, 0.78), c, N.mix(1.0, c, (0.45, 0.43, 0.40), 'MULTIPLY'))
    h = N.math('ADD', N.math('MULTIPLY', big, 0.6), N.math('MULTIPLY', fine, 0.4))
    return N.out(c, rough=rough, normal=N.bump(h, bump, 0.01), spec=0.25)


def mat_dalle(name, base, wear=0.5):
    """Dalle de sol : ton par dalle, usure plus claire et polie au centre des passages, taches sombres, grain."""
    N = E.Nodes(name)
    p = N.pos()
    info = N.new('ShaderNodeObjectInfo')
    tone = N.ramp(info.outputs['Random'], 0.78, 1.12, 0.0, 1.0)
    c = N.mix(1.0, base, N.vec(tone, tone, tone), 'MULTIPLY')
    w = N.noise(p, 1.6, 3, 0.5)
    c = N.mix(N.ramp(w, 0.0, wear, 0.5, 0.75), c, N.mix(1.0, c, (1.18, 1.14, 1.08), 'MULTIPLY'))
    stain = N.noise(p, 4.0, 4, 0.6)
    c = N.mix(N.ramp(stain, 0.0, 0.55, 0.6, 0.78), c, N.mix(1.0, c, (0.55, 0.50, 0.44), 'MULTIPLY'))
    fine = N.noise(p, 30.0, 4, 0.7)
    c = N.mix(N.ramp(fine, 0.0, 0.35, 0.62, 0.8), c, N.mix(1.0, c, (0.6, 0.58, 0.55), 'MULTIPLY'))
    rough = N.ramp(w, 0.55, 0.85, 0.5, 0.75)
    return N.out(c, rough=rough, normal=N.bump(N.math('ADD', fine, N.math('MULTIPLY', stain, 0.5)), 0.35, 0.006), spec=0.3)


def mat_eau(name='eau_noire'):
    """Eau noire et immobile : presque opaque, reflets de la voûte, rides à peine marquées."""
    N = E.Nodes(name)
    p = N.pos()
    rid = N.noise(p, 9.0, 3, 0.5)
    b = N.bsdf
    b.inputs['Alpha'].default_value = 0.8
    b.inputs['Coat Weight'].default_value = 0.6
    b.inputs['Coat Roughness'].default_value = 0.05
    return N.out((0.012, 0.018, 0.02), rough=0.12, normal=N.bump(rid, 0.12, 0.004), spec=0.7)


class Mats:
    def __init__(self):
        self.stone = mat_bloc('moellon_crypte', (0.27, 0.24, 0.2))
        self.joint = E.mat_plain('joint_crypte', (0.035, 0.032, 0.03), rough=1.0, noise=0.5)
        self.dress = E.mat_stone('taille_crypte', base=(0.30, 0.29, 0.26), block=(0.6, 0.3))
        self.cap = mat_bloc('couronnement', (0.25, 0.23, 0.195), var=0.2, bump=0.6, pits=0.55)
        self.rock = mat_bloc('remblai', (0.035, 0.032, 0.03), var=0.35, bump=0.9, pits=0.6)
        self.black = E.mat_plain('noir_crypte', (0.006, 0.006, 0.008), rough=1.0)
        self.bone = E.mat_plain('os', (0.52, 0.47, 0.37), rough=0.75, noise=0.5)
        self.bone_old = E.mat_plain('os_vieux', (0.36, 0.32, 0.25), rough=0.85, noise=0.6)
        self.cloth = E.mat_plain('linceul', (0.74, 0.70, 0.60), rough=0.95, noise=0.3)
        self.linen = E.mat_plain('lin_blanc', (0.86, 0.84, 0.78), rough=0.95, noise=0.2)
        self.cord = E.mat_plain('corde', (0.17, 0.12, 0.08), rough=1.0, noise=0.4)
        self.stain = E.mat_plain('tache', (0.22, 0.15, 0.10), rough=1.0, noise=0.5)
        self.iron = E.mat_plain('fer_crypte', (0.05, 0.05, 0.055), rough=0.5, metal=0.85, noise=0.4)
        self.rust = E.mat_plain('rouille', (0.16, 0.08, 0.04), rough=0.9, noise=0.6)
        self.dust = E.mat_plain('poussiere', (0.13, 0.12, 0.11), rough=1.0, noise=0.6)
        self.ash = E.mat_plain('cendre', (0.24, 0.23, 0.22), rough=1.0, noise=0.35)
        self.salt = E.mat_plain('salpetre', (0.40, 0.40, 0.37), rough=1.0, noise=0.7)
        self.wet = E.mat_plain('pierre_mouillee', (0.05, 0.055, 0.05), rough=0.25, noise=0.5)
        self.algae = E.mat_plain('algue', (0.09, 0.11, 0.06), rough=0.6, noise=0.6)
        self.wax = E.mat_plain('cire', (0.82, 0.76, 0.60), rough=0.45, emis=(1.0, 0.7, 0.4), strength=0.08)
        self.flame = E.mat_flame('flamme_crypte', strength=14.0)
        self.wood = E.mat_plain('bois_blanc', (0.50, 0.43, 0.31), rough=0.85, noise=0.45)
        self.oak = E.mat_plain('frene', (0.22, 0.15, 0.09), rough=0.8, noise=0.4)
        self.bronze = E.mat_plain('bronze_eclat', (0.42, 0.27, 0.10), rough=0.35, metal=1.0, emis=(1.0, 0.55, 0.2), strength=0.6)
        self.water = mat_eau()
        self.gisant = mat_bloc('gisant', (0.36, 0.345, 0.31), var=0.05, bump=0.2)
        self.floors = {}

    def floor(self, key, base):
        if key not in self.floors:
            self.floors[key] = mat_dalle('dalle_' + key, tuple(c * w * 0.62 for c, w in zip(base, (1.06, 1.0, 0.9))))
        return self.floors[key]


# ---------------------------------------------------------------------------- outils
def faces():
    """Faces visibles d'un bloc : sud (+y, gauche de l'écran) et est (+x, droite) ; (origine, u, normale)."""
    return [((0.5, 1.0, 0.0), (1, 0), (0, 1)), ((1.0, 0.5, 0.0), (0, -1), (1, 0))]


def moulure(name, fr, prof, a0, a1, mat):
    """Moulure le long d'une face : profil fermé [(d, v)] tiré de a0 à a1."""
    m = len(prof)
    verts = [fr(a0, v, d) for d, v in prof] + [fr(a1, v, d) for d, v in prof]
    fcs = [tuple(range(m)), tuple(range(m, 2 * m))[::-1]]
    fcs += [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
    return poly(name, verts, fcs, mat)


def segment(name, p0, p1, w, z, mat, h=0.002):
    """Trait plat (fente, gravure, joint) de p0 à p1 au niveau z."""
    (x0, y0), (x1, y1) = p0, p1
    dx, dy = x1 - x0, y1 - y0
    ln = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / ln * w / 2, dx / ln * w / 2
    c = [(x0 + nx, y0 + ny, z), (x1 + nx, y1 + ny, z), (x1 - nx, y1 - ny, z), (x0 - nx, y0 - ny, z)]
    return L.hexa(name, c + [(x, y, z + h) for x, y, _ in c], mat)


def candle(M, x, y, z, h=0.12, r=0.018, lit=True, light=0.0):
    """Cierge de cire : fût, coulures, mèche et flamme (et une petite lumière chaude)."""
    cylinder('cierge', x, y, z, z + h, r, M.wax, 10)
    L.blob('coulure', x, y, z + 0.005, r * 1.6, M.wax, seed=int(x * 991 + y * 37), rough=0.3, sz=0.35)
    if lit:
        L.blob('flamme', x, y, z + h + 0.03, 0.012, M.flame, seed=1, rough=0.0, sz=2.4)
        if light:
            point_light('lueur', x, y, z + h + 0.06, light, WARM, 0.02)


def candles(M, x, y, z, rnd, n=3, spread=0.07, light=8.0, hmax=0.16):
    for i in range(n):
        a = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0.0, spread)
        candle(M, x + math.cos(a) * rr, y + math.sin(a) * rr, z, rnd.uniform(0.05, hmax), rnd.uniform(0.014, 0.022),
               lit=rnd.random() > 0.15, light=light / n)
    L.blob('flaque_cire', x, y, z, spread + 0.03, M.wax, seed=7, rough=0.2, sz=0.06)


def skull(M, p, r=0.055, facing=(0, 1), mat=None):
    x, y, z = p
    L.blob('crane', x, y, z, r, mat or M.bone, seed=int(x * 97 + y * 31 + z * 13), rough=0.08, sz=0.95, sx=1.0, sy=1.05)
    fx, fy = facing
    tx, ty = -fy, fx
    for s in (-1, 1):   # orbites
        L.blob('orbite', x + fx * r * 0.8 + tx * s * r * 0.38, y + fy * r * 0.8 + ty * s * r * 0.38, z + r * 0.1, r * 0.24, M.black,
               seed=3, rough=0.05)
    L.blob('nez', x + fx * r * 0.9, y + fy * r * 0.9, z - r * 0.3, r * 0.13, M.black, seed=4, rough=0.05)


def bone(M, p0, p1, r=0.022, mat=None):
    """Os long : fût et deux têtes."""
    mat = mat or M.bone
    (x0, y0, z0), (x1, y1, z1) = p0, p1
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    n = 6
    verts = []
    ln = math.sqrt(dx * dx + dy * dy + dz * dz)
    ux, uy, uz = dx / ln, dy / ln, dz / ln
    ax, ay, az = (0, 0, 1) if abs(uz) < 0.9 else (1, 0, 0)
    px_, py_, pz_ = uy * az - uz * ay, uz * ax - ux * az, ux * ay - uy * ax
    pl_ = math.sqrt(px_ * px_ + py_ * py_ + pz_ * pz_)
    px_, py_, pz_ = px_ / pl_, py_ / pl_, pz_ / pl_
    qx, qy, qz = uy * pz_ - uz * py_, uz * px_ - ux * pz_, ux * py_ - uy * px_
    for (cx, cy, cz) in (p0, p1):
        for i in range(n):
            a = 2 * math.pi * i / n
            c, s = math.cos(a) * r, math.sin(a) * r
            verts.append((cx + px_ * c + qx * s, cy + py_ * c + qy * s, cz + pz_ * c + qz * s))
    fcs = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    poly('os', verts, fcs, mat, smooth=True)
    for (cx, cy, cz) in (p0, p1):
        L.blob('epiphyse', cx, cy, cz, r * 1.9, mat, seed=int(cx * 50 + cy * 70), rough=0.15, sx=1.0, sy=1.0, sz=0.8)


# ---------------------------------------------------------------------------- sols
def slabs(M, mat, seed, pattern=None, gap=0.016, tilt=0.004, crack=0.3, edge=0.013):
    """Dalles d'une case (débordant d'un rien pour couvrir la jointure avec la voisine), joints sombres, fentes."""
    rnd = random.Random(seed)
    E0, E1 = -0.012, 1.012
    box('joint', E0, E0, -0.05, E1, E1, -0.004, M.joint, 0.0)
    s, t, s2 = rnd.uniform(0.35, 0.65), rnd.uniform(0.35, 0.65), rnd.uniform(0.3, 0.7)
    pats = [
        [(0, 0, 1, 1)],
        [(0, 0, 1, s), (0, s, 1, 1)],
        [(0, 0, s, 1), (s, 0, 1, 1)],
        [(0, 0, s, t), (s, 0, 1, t), (0, t, 1, 1)],
        [(0, 0, 1, t), (0, t, s2, 1), (s2, t, 1, 1)],
        [(0, 0, s, t), (s, 0, 1, t), (0, t, s2, 1), (s2, t, 1, 1)],
    ]
    rects = pattern if pattern is not None else pats[rnd.randrange(len(pats))]
    m = lambda v: E0 + (E1 - E0) * v  # noqa: E731
    tops = []
    for (a0, b0, a1, b1) in rects:
        x0, y0, x1, y1 = m(a0) + gap / 2, m(b0) + gap / 2, m(a1) - gap / 2, m(b1) - gap / 2
        z = rnd.uniform(-0.004, 0.006)
        zs = [z + rnd.uniform(-tilt, tilt) for _ in range(4)]
        c = [(x0, y0, -0.04), (x1, y0, -0.04), (x1, y1, -0.04), (x0, y1, -0.04),
             (x0, y0, zs[0]), (x1, y0, zs[1]), (x1, y1, zs[2]), (x0, y1, zs[3])]
        L.hexa('dalle', c, mat, edge)
        tops.append((x0, y0, x1, y1, max(zs)))
        if rnd.random() < crack:   # fente en zigzag
            n = rnd.randint(3, 5)
            horiz = rnd.random() < 0.5
            pts = []
            for i in range(n + 1):
                f = i / n
                if horiz:
                    pts.append((x0 + (x1 - x0) * f, (y0 + y1) / 2 + rnd.uniform(-0.25, 0.25) * (y1 - y0)))
                else:
                    pts.append(((x0 + x1) / 2 + rnd.uniform(-0.25, 0.25) * (x1 - x0), y0 + (y1 - y0) * f))
            for p0, p1 in zip(pts, pts[1:]):
                segment('fente', p0, p1, 0.0045, max(zs) + 0.0005, M.joint)
    return tops


def dust(M, rnd, n=3, mat=None, r=(0.08, 0.2)):
    for i in range(n):
        L.blob('poussiere', rnd.uniform(0.1, 0.9), rnd.uniform(0.1, 0.9), 0.0, rnd.uniform(*r), mat or M.dust,
               seed=rnd.randint(0, 999), rough=0.35, sz=0.05)


def sol(M, seed):
    rnd = random.Random(seed)
    slabs(M, M.floor('sol', (0.27, 0.255, 0.23)), seed)
    dust(M, rnd, rnd.randint(1, 3))
    if rnd.random() < 0.4:   # gravats tombés de la voûte
        for i in range(rnd.randint(2, 5)):
            L.blob('gravat', rnd.uniform(0.15, 0.85), rnd.uniform(0.15, 0.85), 0.01, rnd.uniform(0.015, 0.035), M.stone,
                   seed=rnd.randint(0, 999), rough=0.4, sz=0.7)


def cendre(M, seed, pas=None):
    """Dallage sous la cendre ; `pas` = (dx, dy) : les pas des six la traversent dans ce sens."""
    rnd = random.Random(seed)
    slabs(M, M.floor('sol', (0.27, 0.255, 0.23)), seed, crack=0.3)
    # Nappe de cendre (bords effilochés) : petits monticules aplatis.
    for i in range(14 if pas else 7):
        L.blob('cendre', rnd.uniform(0.0, 1.0), rnd.uniform(0.0, 1.0), 0.0, rnd.uniform(0.18, 0.32), M.ash,
               seed=rnd.randint(0, 999), rough=0.3, sz=0.04)
    if pas:
        dx, dy = pas
        tx, ty = -dy, dx       # de côté : pied gauche, pied droit
        for k in range(6):     # six séries, serrées, au pas de marche
            lane = (k - 2.5) * 0.11
            for j in range(2):
                f = (j + 0.5 + (k % 2) * 0.5) / 2.2
                side = 0.025 if (j + k) % 2 else -0.025
                cx = 0.5 + dx * (f - 0.5) + tx * (lane + side)
                cy = 0.5 + dy * (f - 0.5) + ty * (lane + side)
                if not (0.04 < cx < 0.96 and 0.04 < cy < 0.96):
                    continue
                for (o, r) in ((0.0, 0.034), (0.05, 0.026)):   # plante et talon
                    L.blob('pas', cx + dx * o, cy + dy * o, 0.012, r, M.joint, seed=k * 7 + j, rough=0.1,
                           sx=1.0 if dx else 0.7, sy=1.0 if dy else 0.7, sz=0.05)


def sol_os(M, seed):
    rnd = random.Random(seed)
    slabs(M, M.floor('ossuaire', (0.25, 0.235, 0.20)), seed)
    dust(M, rnd, 4, M.bone_old, (0.05, 0.14))
    for i in range(rnd.randint(2, 6)):
        x, y = rnd.uniform(0.12, 0.88), rnd.uniform(0.12, 0.88)
        b = rnd.uniform(0, math.pi)
        ln = rnd.uniform(0.07, 0.2)
        bone(M, (x - math.cos(b) * ln / 2, y - math.sin(b) * ln / 2, 0.012), (x + math.cos(b) * ln / 2, y + math.sin(b) * ln / 2, 0.012),
             rnd.uniform(0.008, 0.013), M.bone_old)
    for i in range(rnd.randint(3, 8)):   # esquilles, dents
        L.blob('esquille', rnd.uniform(0.1, 0.9), rnd.uniform(0.1, 0.9), 0.006, rnd.uniform(0.006, 0.012), M.bone_old,
               seed=rnd.randint(0, 999), rough=0.4)
    if seed % 3 == 0:
        skull(M, (rnd.uniform(0.3, 0.7), rnd.uniform(0.3, 0.7), 0.035), 0.04, facing=(0.6, 0.8), mat=M.bone_old)


def tombale(M, seed):
    """Dalle funéraire d'un seul tenant, cadre gravé, figure (croix, crosse, calice) et lignes d'épitaphe usées."""
    rnd = random.Random(seed)
    slabs(M, M.floor('sol', (0.27, 0.255, 0.23)), seed + 50, crack=0.2)
    g = M.floor('tombale', (0.33, 0.315, 0.28))
    x0, y0, x1, y1 = 0.1, 0.06, 0.9, 0.94
    if seed % 2:
        x0, y0, x1, y1 = 0.06, 0.1, 0.94, 0.9
    z = 0.012
    box('tombale', x0, y0, -0.03, x1, y1, z, g, 0.012)
    zt = z + 0.0005
    alongx = (x1 - x0) > (y1 - y0)
    i = 0.05   # cadre gravé
    for p0, p1 in (((x0 + i, y0 + i), (x1 - i, y0 + i)), ((x1 - i, y0 + i), (x1 - i, y1 - i)), ((x1 - i, y1 - i), (x0 + i, y1 - i)),
                   ((x0 + i, y1 - i), (x0 + i, y0 + i))):
        segment('cadre', p0, p1, 0.008, zt, M.joint)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    L_ = (x1 - x0 if alongx else y1 - y0) * 0.6
    ax = lambda f, s: (cx + f, cy + s) if alongx else (cx + s, cy + f)  # noqa: E731
    fig = seed % 3
    if fig == 0:     # croix pattée
        segment('croix', ax(-L_ / 2, 0), ax(L_ / 2, 0), 0.02, zt, M.joint)
        segment('croix', ax(-L_ / 2 + 0.12, -0.12), ax(-L_ / 2 + 0.12, 0.12), 0.02, zt, M.joint)
    elif fig == 1:   # crosse d'abbé
        segment('crosse', ax(-L_ / 2, 0), ax(L_ / 2 - 0.08, 0), 0.014, zt, M.joint)
        for k in range(7):
            a0, a1 = k / 7 * math.pi * 1.4, (k + 1) / 7 * math.pi * 1.4
            p0 = ax(L_ / 2 - 0.08 + math.sin(a0) * 0.07, -0.07 + math.cos(a0) * 0.07)
            p1 = ax(L_ / 2 - 0.08 + math.sin(a1) * 0.07, -0.07 + math.cos(a1) * 0.07)
            segment('volute', p0, p1, 0.014, zt, M.joint)
    else:            # calice et hostie
        segment('pied', ax(-0.2, -0.07), ax(-0.2, 0.07), 0.015, zt, M.joint)
        segment('tige', ax(-0.2, 0), ax(0.05, 0), 0.012, zt, M.joint)
        for k in range(5):
            segment('coupe', ax(0.05, -0.1 + k * 0.05), ax(0.16, -0.1 + k * 0.05), 0.012, zt, M.joint)
        L.blob('hostie', *ax(0.25, 0), zt, 0.035, M.joint, seed=1, rough=0.0, sz=0.02)
    for k in range(rnd.randint(2, 4)):   # épitaphe effacée
        f = -L_ / 2 - 0.02 - k * 0.04
        w = rnd.uniform(0.14, 0.26)
        if abs(f) < (x1 - x0 if alongx else y1 - y0) / 2 - i:
            segment('ligne', ax(f, -w), ax(f, w), 0.01, zt, M.joint)
    dust(M, rnd, 2)


def eau(M, seed):
    """Chapelle basse noyée : dalles sombres sous une eau noire, rides, un débris qui flotte parfois."""
    rnd = random.Random(seed)
    slabs(M, M.floor('noye', (0.12, 0.13, 0.11)), seed, crack=0.2)
    for i in range(3):
        L.blob('vase', rnd.uniform(0.1, 0.9), rnd.uniform(0.1, 0.9), 0.0, rnd.uniform(0.1, 0.2), M.algae,
               seed=rnd.randint(0, 999), rough=0.3, sz=0.06)
    box('eau', -0.012, -0.012, -0.01, 1.012, 1.012, 0.035, M.water, 0.0)
    if seed % 2 == 0:   # rides concentriques (une goutte tombée de la voûte)
        reflet = E.mat_plain('reflet', (0.2, 0.24, 0.28), rough=0.1)
        cx, cy = rnd.uniform(0.3, 0.7), rnd.uniform(0.3, 0.7)
        for r in (0.05, 0.11, 0.18):
            n = 20
            for i in range(n):
                a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
                segment('ride', (cx + math.cos(a0) * r, cy + math.sin(a0) * r), (cx + math.cos(a1) * r, cy + math.sin(a1) * r),
                        0.005, 0.0355, reflet, 0.0005)
    if seed % 4 == 1:   # bout de bois flotté
        b = rnd.uniform(0, math.pi)
        x, y = rnd.uniform(0.3, 0.7), rnd.uniform(0.3, 0.7)
        cylinder('bois_flotte', x, y, 0.025, 0.045, 0.02, M.oak, 8)
        segment('bois_flotte', (x - math.cos(b) * 0.1, y - math.sin(b) * 0.1), (x + math.cos(b) * 0.1, y + math.sin(b) * 0.1), 0.03, 0.03, M.oak, 0.015)


def brut(M, seed):
    """Boyaux : moellons inégaux, terre battue entre eux."""
    rnd = random.Random(seed)
    earth = E.mat_plain('terre_battue', (0.11, 0.09, 0.07), rough=1.0, noise=0.6)
    box('terre', -0.012, -0.012, -0.05, 1.012, 1.012, -0.002, earth, 0.0)
    m = M.floor('brut', (0.24, 0.225, 0.20))
    n = 3
    for i in range(n):
        for j in range(n):
            if rnd.random() < 0.12:
                continue
            x0 = -0.012 + i / n * 1.024 + rnd.uniform(0.01, 0.04)
            y0 = -0.012 + j / n * 1.024 + rnd.uniform(0.01, 0.04)
            x1 = -0.012 + (i + 1) / n * 1.024 - rnd.uniform(0.01, 0.04)
            y1 = -0.012 + (j + 1) / n * 1.024 - rnd.uniform(0.01, 0.04)
            zs = [rnd.uniform(-0.002, 0.014) for _ in range(4)]
            L.hexa('moellon', [(x0, y0, -0.04), (x1, y0, -0.04), (x1, y1, -0.04), (x0, y1, -0.04),
                               (x0, y0, zs[0]), (x1, y0, zs[1]), (x1, y1, zs[2]), (x0, y1, zs[3])], m, 0.02)
    dust(M, rnd, 3)


# ---------------------------------------------------------------------------- murs
def block(M, z1=HW, seed=0, cap=True, cornice=True):
    """Mur d'une case : noyau sombre, pierres appareillées en léger relief sur les faces visibles, socle chanfreiné,
    corniche et couronnement de pierre de taille claire (débordant au sud et à l'est)."""
    rnd = random.Random(seed * 7919 + 13)
    box('mur', 0.0, 0.0, 0.0, 1.0, 1.0, z1, M.joint, 0.0)
    for o, u, n in faces():
        fr = frame(o, u, n)
        moulure('socle', fr, [(0, 0), (0.045, 0), (0.045, 0.16), (0.02, 0.2), (0, 0.2)], -0.5, 0.5, M.dress)
        v = 0.2
        row = 0
        top = z1 - (0.16 if cornice else 0.02)
        while v < top - 0.05:
            h = min(rnd.uniform(0.16, 0.23), top - v)
            a = -0.5 - (rnd.uniform(0.1, 0.3) if row % 2 else 0.0)
            while a < 0.5:
                w = rnd.uniform(0.26, 0.46)
                a0, a1 = max(a, -0.5) + 0.006, min(a + w, 0.5) - 0.006
                if a1 - a0 > 0.04:
                    d = rnd.uniform(0.006, 0.024)
                    st = prism('pierre', fr, [(a0, v + 0.006), (a1, v + 0.006), (a1, v + h - 0.006), (a0, v + h - 0.006)], -0.01, d, M.stone)
                    st.modifiers.new('biseau', 'BEVEL').width = 0.008
                a += w
            v += h
            row += 1
        if cornice:
            moulure('corniche', fr, [(0, z1 - 0.16), (0.02, z1 - 0.14), (0.035, z1 - 0.1), (0.055, z1 - 0.08), (0.055, z1), (0, z1)],
                    -0.5, 0.5, M.dress)
    if cap:
        c = box('couronnement', 0.0, 0.0, z1, 1.06, 1.06, z1 + CAP, M.cap, 0.0)
        c.modifiers.new('biseau', 'BEVEL').width = 0.022


def salpetre(M, fr, rnd, n=2, z1=HW):
    for i in range(n):
        a = rnd.uniform(-0.4, 0.4)
        prism('salpetre', fr, [(a - 0.05, 0.3), (a + 0.06, 0.25), (a + 0.04, z1 - 0.22), (a - 0.03, z1 - 0.18)], 0.0, 0.03, M.salt)


def mur(M, seed=1):
    block(M, seed=seed)
    rnd = random.Random(seed)
    for o, u, n in faces():
        if rnd.random() < 0.5:
            salpetre(M, frame(o, u, n), rnd, 1)


def mur_pilastre(M):
    """Retombée de voûte : pilastre engagé, chapiteau et départ de nervure sur chaque face visible."""
    block(M, seed=2)
    for o, u, n in faces():
        fr = frame(o, u, n)
        prism('pilastre', fr, [(-0.11, 0.2), (0.11, 0.2), (0.11, HW - 0.3), (-0.11, HW - 0.3)], 0.0, 0.09, M.dress)
        prism('chapiteau', fr, [(-0.15, HW - 0.3), (0.15, HW - 0.3), (0.15, HW - 0.22), (-0.15, HW - 0.22)], 0.0, 0.12, M.dress)
        prism('nervure', fr, [(-0.15, HW - 0.22), (0.15, HW - 0.22), (0.1, HW), (-0.1, HW)], 0.0, 0.1, M.dress)
        salpetre(M, fr, random.Random(3), 1)


def mur_epitaphe(M):
    """Dalle funéraire scellée dans le mur, croix gravée, lignes d'épitaphe."""
    block(M, seed=3)
    for o, u, n in faces():
        fr = frame(o, u, n)
        prism('dalle', fr, [(-0.27, 0.36), (0.27, 0.36), (0.27, 1.0), (-0.27, 1.0)], 0.0, 0.05, M.dress)
        prism('croix_v', fr, [(-0.02, 0.58), (0.02, 0.58), (0.02, 0.93), (-0.02, 0.93)], 0.045, 0.053, M.black)
        prism('croix_h', fr, [(-0.1, 0.82), (0.1, 0.82), (0.1, 0.855), (-0.1, 0.855)], 0.045, 0.053, M.black)
        for k in range(3):
            prism('ligne', fr, [(-0.18, 0.42 + k * 0.035), (0.18 - k * 0.05, 0.42 + k * 0.035), (0.18 - k * 0.05, 0.435 + k * 0.035),
                                (-0.18, 0.435 + k * 0.035)], 0.045, 0.052, M.black)


def mur_ebreche(M):
    """Mur dont le haut s'effrite : couronnement tombé, pierres au pied."""
    block(M, z1=HW - 0.16, seed=4, cap=False)
    rnd = random.Random(5)
    box('couronnement', 0.0, 0.0, HW - 0.16, 0.55, 1.06, HW - 0.16 + CAP, M.cap, 0.015)
    for i in range(5):
        x0 = rnd.uniform(0.45, 0.8)
        box('pierre_haut', x0, rnd.uniform(0.0, 0.6), HW - 0.16, x0 + rnd.uniform(0.12, 0.2), 1.0 if i % 2 else 0.6,
            HW - 0.16 + rnd.uniform(0.05, 0.12), M.stone, 0.01)
    for i in range(5):
        L.blob('gravat', rnd.uniform(0.2, 0.95), 1.0 + rnd.uniform(0.02, 0.08) if i % 2 else rnd.uniform(0.2, 0.9), 0.03,
               rnd.uniform(0.04, 0.07), M.stone, seed=20 + i, sz=0.6)


LOW = 0.42        # murs du côté de la caméra (sud et est des salles), coupés bas : on voit le fond des salles
ROCK = 0.3        # remblai entre les salles


def roche(M):
    """Remblai entre les salles : massif brut et sombre, coupé bas, dessus bosselé, sans couronnement."""
    box('remblai', 0.0, 0.0, 0.0, 1.0, 1.0, ROCK, M.rock, 0.0)
    rnd = random.Random(11)
    for i in range(5):
        L.blob('bosse', rnd.uniform(0.08, 0.92), rnd.uniform(0.08, 0.92), ROCK - 0.03, rnd.uniform(0.1, 0.2), M.rock,
               seed=i, rough=0.45, sz=0.3)


def mur_bas(M, seed=30, noye=False):
    """Mur du côté de la caméra (sud ou est d'une salle), coupé à hauteur d'appui comme dans les vues en coupe :
    socle, une assise, couronnement clair qui garde le contour de la salle lisible."""
    block(M, z1=LOW, seed=seed, cornice=False)
    if noye:
        for o, u, n in faces():
            fr = frame(o, u, n)
            moulure('mouille', fr, [(0, 0), (0.06, 0), (0.06, 0.26), (0, 0.3)], -0.5, 0.5, M.wet)


def niche(M, fr, a0, a1, v0, v1, depth=0.18, mat=None):
    """Niche à arc surbaissé, creusée dans une face : fond noir, appui et piédroits en pierre de taille."""
    prof = [(a0, v0), (a1, v0), (a1, v1), ((a0 + a1) / 2 + (a1 - a0) * 0.25, v1 + 0.05), ((a0 + a1) / 2 - (a1 - a0) * 0.25, v1 + 0.05), (a0, v1)]
    prism('niche_fond', fr, prof, 0.0, 0.03, mat or M.black)
    prism('niche_appui', fr, [(a0 - 0.035, v0 - 0.05), (a1 + 0.035, v0 - 0.05), (a1 + 0.035, v0), (a0 - 0.035, v0)], 0.0, 0.14, M.dress)
    for a in (a0 - 0.035, a1 + 0.035):
        prism('niche_piedroit', fr, [(a - 0.03, v0), (a + 0.03, v0), (a + 0.03, v1 + 0.04), (a - 0.03, v1 + 0.04)], 0.0, 0.12, M.dress)
    band('niche_arc', fr, [(a0 + (a1 - a0) * t, v1 + 0.05 * math.sin(math.pi * t)) for t in (0, 0.25, 0.5, 0.75, 1)],
         [(a0 - 0.06 + (a1 - a0 + 0.12) * t, v1 + 0.08 + 0.06 * math.sin(math.pi * t)) for t in (0, 0.25, 0.5, 0.75, 1)], 0.0, 0.12, M.dress)


def mur_niche(M):
    """Niche à cierges : trois cierges allumés sur l'appui, coulures de cire jusqu'au socle, suie au-dessus."""
    block(M, seed=6)
    for o, u, n in faces():
        fr = frame(o, u, n)
        niche(M, fr, -0.2, 0.2, 0.55, 0.95)
        rnd = random.Random(8)
        for k, a in enumerate((-0.11, 0.0, 0.1)):
            x, y, z = fr(a, 0.55, 0.07)
            candle(M, x, y, z, (0.16, 0.22, 0.12)[k], 0.02, light=5.0)
        prism('coulure', fr, [(-0.12, 0.2), (-0.08, 0.2), (-0.06, 0.5), (-0.13, 0.5)], 0.0, 0.15, M.wax)
        prism('suie', fr, [(-0.14, 1.05), (0.14, 1.05), (0.08, HW - 0.17), (-0.08, HW - 0.17)], 0.0, 0.026,
              E.mat_plain('suie', (0.015, 0.013, 0.012), rough=1.0))


def mur_soupirail(M):
    """Soupirail : bouche ébrasée sous la voûte, pâle lueur du dehors, salpêtre et mousse en coulée dessous."""
    block(M, seed=7)
    glow = E.mat_plain('jour_froid', (0.3, 0.35, 0.42), rough=1.0, emis=COLD, strength=2.5)
    for o, u, n in faces():
        fr = frame(o, u, n)
        prism('ebrasement', fr, [(-0.2, 0.78), (0.2, 0.78), (0.14, HW - 0.2), (-0.14, HW - 0.2)], 0.0, 0.03, M.black)
        prism('jour', fr, [(-0.07, 0.95), (0.07, 0.95), (0.05, HW - 0.24), (-0.05, HW - 0.24)], 0.02, 0.035, glow)
        prism('appui', fr, [(-0.24, 0.72), (0.24, 0.72), (0.24, 0.78), (-0.24, 0.78)], 0.0, 0.14, M.dress)
        for k in range(3):   # barreaux
            x0, y0, z0 = fr(-0.08 + k * 0.08, 0.78, 0.06)
            cylinder('barreau', x0, y0, z0, z0 + (HW - 0.2 - 0.78), 0.009, M.iron, 6)
        prism('coulee', fr, [(-0.16, 0.2), (0.16, 0.2), (0.2, 0.72), (-0.2, 0.72)], 0.0, 0.01, M.algae)
        salpetre(M, fr, random.Random(9), 2)
        x, y, z = fr(0.0, 0.9, 0.3)
        point_light('jour', x, y, z, 6.0, COLD, 0.2)


def mur_torche(M):
    """Crochet de fer et torche (la flamme vivante est celle du jeu) : suie au-dessus."""
    block(M, seed=8)
    for o, u, n in faces():
        fr = frame(o, u, n)
        prism('platine', fr, [(0.17, 0.6), (0.33, 0.6), (0.33, 0.78), (0.17, 0.78)], 0.0, 0.02, M.iron)
        x0, y0, z0 = fr(0.25, 0.68, 0.02)
        x1, y1, z1 = fr(0.25, 0.68, 0.12)
        bone(M, (x0, y0, z0), (x1, y1, z1), 0.012, M.iron)
        cylinder('torche', x1, y1, 0.6, 0.86, 0.022, M.oak, 8, r1=0.03)
        L.blob('poix', x1, y1, 0.86, 0.036, M.black, seed=2, rough=0.2, sz=1.3)
        prism('suie', fr, [(0.12, 0.9), (0.38, 0.9), (0.31, HW - 0.17), (0.19, HW - 0.17)], 0.0, 0.026,
              E.mat_plain('suie', (0.015, 0.013, 0.012), rough=1.0))


def mur_noye(M, pil=False):
    """Mur de la chapelle basse : pied mouillé et sombre, laisse de crue blanchâtre, algues, coulées."""
    if pil:
        mur_pilastre(M)
    else:
        block(M, seed=9)
    rnd = random.Random(10)
    for o, u, n in faces():
        fr = frame(o, u, n)
        moulure('mouille', fr, [(0, 0), (0.06, 0), (0.06, 0.3), (0, 0.34)], -0.5, 0.5, M.wet)
        moulure('laisse', fr, [(0, 0.34), (0.062, 0.3), (0.062, 0.33), (0, 0.37)], -0.5, 0.5, M.salt)
        for i in range(3):
            a = rnd.uniform(-0.4, 0.4)
            prism('algue', fr, [(a - 0.04, 0.3), (a + 0.05, 0.3), (a + 0.02, 0.62), (a - 0.01, 0.6)], 0.0, 0.064, M.algae)
        salpetre(M, fr, rnd, 2)


def escalier(M):
    """L'escalier qui remonte au mausolée : baie en arc brisé dans la face sud, marches qui montent vers le nord."""
    cut = E.cutter_coll('trou_escalier')
    w, hs = 0.62, 0.72
    block(M, seed=12)
    wall = [o for o in L.bpy.data.objects if o.name.startswith('mur')][0]
    fr = frame((0.5, 1.0, 0.0), (1, 0), (0, 1))
    c = prism('creux', fr, lancet(w, hs, 0.9), -0.98, 0.3, M.black)
    for col in c.users_collection:
        col.objects.unlink(c)
    cut.objects.link(c)
    E.boolean(wall, cut)
    # les pierres du parement et le socle qui traversent la baie
    for o in list(L.bpy.data.objects):
        if o.name.startswith(('pierre', 'socle')) and o is not wall:
            bb = [o.matrix_world @ L.Vector(v) for v in o.bound_box]
            ys = [-p.y for p in bb]
            xs = [p.x for p in bb]
            if max(ys) > 0.99 and min(xs) < 0.5 + w / 2 and max(xs) > 0.5 - w / 2 and min(p.z for p in bb) < hs + 0.3:
                L.bpy.data.objects.remove(o)
    box('fond', 0.5 - w / 2, 0.0, 0.0, 0.5 + w / 2, 0.06, HW, M.black, 0.0)
    for k in range(7):   # marches
        y1 = 1.0 - k * 0.13
        box('marche', 0.5 - w / 2, 0.06, 0.0, 0.5 + w / 2, y1, 0.03 + k * 0.11, M.dress if k < 3 else M.stone, 0.008)
    band('voussure', fr, lancet(w, hs, 0.9), lancet(w + 0.16, hs, 0.85), 0.0, 0.07, M.dress)
    for a in (-w / 2 - 0.04, w / 2 + 0.04):
        prism('piedroit', fr, [(a - 0.04, 0.0), (a + 0.04, 0.0), (a + 0.04, hs), (a - 0.04, hs)], 0.0, 0.06, M.dress)
    dust(M, random.Random(4), 0)


# ---------------------------------------------------------------------------- ossuaire
def ossuaire(M):
    """Mur de l'ossuaire : deux rangées de niches, crânes serrés."""
    block(M, seed=20)
    for o, u, n in faces():
        fr = frame(o, u, n)
        for v0 in (0.28, 0.74):
            niche(M, fr, -0.38, 0.38, v0, v0 + 0.32, depth=0.18)
            for k in range(5):
                a = -0.3 + k * 0.15
                skull(M, fr(a, v0 + 0.06, 0.07), 0.058, facing=n)
            for k in range(4):
                a = -0.22 + k * 0.15
                skull(M, fr(a, v0 + 0.16, 0.04), 0.05, facing=n, mat=M.bone_old)


def ossuaire_femurs(M):
    """Fémurs empilés en travers (fagots), une rangée de crânes au milieu, comme dans les ossuaires."""
    block(M, seed=21)
    rnd = random.Random(9)
    for o, u, n in faces():
        fr = frame(o, u, n)
        niche(M, fr, -0.4, 0.4, 0.22, 1.08, depth=0.22)
        for row in range(14):
            v = 0.26 + row * 0.055
            if row in (5, 6):
                continue
            for j in range(3):
                bone(M, fr(-0.37, v, 0.03 + j * 0.03), fr(0.37, v + rnd.uniform(-0.01, 0.01), 0.03 + j * 0.03), 0.023,
                     M.bone if (row + j) % 3 else M.bone_old)
        for k in range(6):
            skull(M, fr(-0.31 + k * 0.124, 0.26 + 5 * 0.055 + 0.03, 0.07), 0.055, facing=n)


def ossuaire_croix(M):
    """Mur de fémurs où des crânes dessinent une croix."""
    block(M, seed=22)
    for o, u, n in faces():
        fr = frame(o, u, n)
        niche(M, fr, -0.4, 0.4, 0.22, 1.08, depth=0.22)
        for row in range(15):
            v = 0.26 + row * 0.053
            bone(M, fr(-0.37, v, 0.03), fr(0.37, v, 0.03), 0.023, M.bone_old)
        for k in range(5):
            skull(M, fr(0.0, 0.34 + k * 0.14, 0.08), 0.05, facing=n)
        for a in (-0.28, -0.14, 0.14, 0.28):
            skull(M, fr(a, 0.76, 0.08), 0.05, facing=n)


def ossuaire_niche(M):
    """Niche de l'ossuaire : un crâne sur l'appui, un cierge allumé de chaque côté."""
    ossuaire_femurs(M)
    for o, u, n in faces():
        fr = frame(o, u, n)
        prism('appui_cierges', fr, [(-0.42, 0.6), (0.42, 0.6), (0.42, 0.64), (-0.42, 0.64)], 0.0, 0.16, M.dress)
        skull(M, fr(0.0, 0.7, 0.1), 0.065, facing=n)
        for a in (-0.25, 0.25):
            x, y, z = fr(a, 0.64, 0.09)
            candle(M, x, y, z, 0.16, 0.02, light=4.0)


def pile_os(M, seed=1):
    """Pile d'os au milieu de l'ossuaire (case bloquante) : crânes et os longs en tas."""
    rnd = random.Random(seed)
    L.blob('tas', 0.5, 0.5, 0.0, 0.42, M.dust, seed=seed, sz=0.6, sx=1.0, sy=1.0, rough=0.2)
    for i in range(55):
        ang = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0.0, 0.38)
        cx, cy = 0.5 + math.cos(ang) * rr, 0.5 + math.sin(ang) * rr
        z = 0.27 * (1 - rr / 0.44) + rnd.uniform(0.03, 0.12)
        b = rnd.uniform(0, math.pi)
        ln = rnd.uniform(0.18, 0.3)
        bone(M, (cx - math.cos(b) * ln / 2, cy - math.sin(b) * ln / 2, z), (cx + math.cos(b) * ln / 2, cy + math.sin(b) * ln / 2, z + rnd.uniform(-0.04, 0.06)),
             0.02, M.bone if i % 3 else M.bone_old)
    for i in range(10):
        ang = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0.05, 0.34)
        cx, cy = 0.5 + math.cos(ang) * rr, 0.5 + math.sin(ang) * rr
        skull(M, (cx, cy, 0.28 * (1 - rr / 0.44) + 0.1), 0.058, facing=(0.7, 0.7) if i % 2 else (0, 1))


# ---------------------------------------------------------------------------- piliers
def pilier(M, noye=False):
    """Pilier rond de la chapelle basse : base et tailloir carrés, sommier, couronnement."""
    box('base', 0.16, 0.16, 0.0, 0.84, 0.84, 0.2, M.dress, 0.015)
    cylinder('fut', 0.5, 0.5, 0.2, HW - 0.24, 0.23, M.stone, 24)
    for k in range(4):   # tambours
        z = 0.2 + (k + 1) * (HW - 0.44) / 5
        cylinder('lit', 0.5, 0.5, z - 0.006, z + 0.006, 0.235, M.joint, 24)
    box('tailloir', 0.14, 0.14, HW - 0.24, 0.86, 0.86, HW - 0.12, M.dress, 0.015)
    box('sommier', 0.18, 0.18, HW - 0.12, 0.82, 0.82, HW, M.stone, 0.01)
    c = box('couronnement', 0.16, 0.16, HW, 0.86, 0.86, TOP, M.cap, 0.0)
    c.modifiers.new('biseau', 'BEVEL').width = 0.02
    if noye:
        cylinder('mouille', 0.5, 0.5, 0.2, 0.42, 0.236, M.wet, 24)
        cylinder('laisse', 0.5, 0.5, 0.42, 0.45, 0.238, M.salt, 24)
        box('base_mouillee', 0.155, 0.155, 0.0, 0.845, 0.845, 0.205, M.wet, 0.015)
        rnd = random.Random(3)
        for i in range(4):
            a = rnd.uniform(0, math.tau)
            L.blob('algue', 0.5 + math.cos(a) * 0.23, 0.5 + math.sin(a) * 0.23, 0.5, 0.03, M.algae, seed=i, sz=3.0)


# ---------------------------------------------------------------------------- tombes
def coffre(M, x0, x1, y0, y1, h=0.5):
    box('coffre', x0, y0, 0.0, x1, y1, h, M.dress, 0.015)
    box('socle_coffre', x0 - 0.03, y0 - 0.03, 0.0, x1 + 0.03, y1 + 0.03, 0.08, M.stone, 0.01)
    for o, u, n, w in (((0.5, y1, 0.0), (1, 0), (0, 1), x1 - x0), ((x1, 0.5, 0.0), (0, -1), (1, 0), y1 - y0)):
        fr = frame(o, u, n)
        k = 3 if w > 0.6 else 2
        step = w / k
        for i in range(k):
            a = -w / 2 + step * (i + 0.5)
            prism('arcature', fr, [(aa + a, vv + 0.1) for aa, vv in lancet(step * 0.6, 0.16)], -0.03, 0.002, M.black)


def gisant(M, x0, x1, z, g, crosse=False, masse=False, moine=False):
    """Gisant couché tête à l'ouest : coussin, tête (capuchon ou mitre), corps drapé, mains jointes, pieds."""
    box('coussin', x0 + 0.04, 0.38, z, x0 + 0.2, 0.62, z + 0.08, g, 0.03)
    L.blob('tete', x0 + 0.13, 0.5, z + 0.13, 0.068, g, seed=2, rough=0.05, sz=0.9)
    if moine:
        L.blob('capuchon', x0 + 0.11, 0.5, z + 0.13, 0.085, g, seed=12, rough=0.08, sx=0.8, sz=1.0)
    else:
        L.blob('mitre', x0 + 0.08, 0.5, z + 0.15, 0.06, g, seed=13, rough=0.05, sx=1.5, sy=0.8, sz=0.7)
    L.blob('epaules', x0 + 0.27, 0.5, z + 0.06, 0.13, g, seed=3, rough=0.05, sx=0.7, sy=1.0, sz=0.5)
    L.blob('corps', 0.55, 0.5, z + 0.03, 0.3, g, seed=4, rough=0.04, sx=1.1, sy=0.36, sz=0.24)
    L.blob('mains', x0 + 0.36, 0.5, z + 0.13, 0.045, g, seed=5, rough=0.05, sz=1.4)
    L.blob('pieds', x1 - 0.08, 0.5, z + 0.09, 0.06, g, seed=6, rough=0.05, sy=1.6, sz=1.2)
    for k in range(4):   # plis du drapé
        x = x0 + 0.42 + k * 0.1
        segment('pli', (x, 0.4), (x + 0.02, 0.6), 0.008, z + 0.1, M.joint, 0.004)
    if crosse:
        bone(M, (x0 + 0.25, 0.37, z + 0.08), (x1 - 0.12, 0.37, z + 0.06), 0.012, g)
        L.blob('crosse_volute', x0 + 0.24, 0.37, z + 0.1, 0.04, g, seed=6, sz=0.6)
    if masse:
        bone(M, (x0 + 0.34, 0.5, z + 0.17), (x1 - 0.16, 0.5, z + 0.13), 0.011, M.oak)
        box('masse_tete', x0 + 0.27, 0.45, z + 0.13, x0 + 0.37, 0.55, z + 0.22, M.iron, 0.01)
        for s in (-1, 1):
            box('ailette', x0 + 0.285, 0.5 + s * 0.05, z + 0.15, x0 + 0.355, 0.5 + s * 0.075, z + 0.2, M.iron, 0.004)


def tombeau(M, crosse=False):
    """Tombeau d'abbé : coffre à arcatures, dalle moulurée, gisant mitré (crosse en option), cierges éteints."""
    x0, x1, y0, y1 = 0.1, 0.9, 0.24, 0.76
    coffre(M, x0, x1, y0, y1)
    box('dalle', x0 - 0.03, y0 - 0.03, 0.5, x1 + 0.03, y1 + 0.03, 0.58, M.stone, 0.015)
    gisant(M, x0, x1, 0.58, M.gisant, crosse=crosse)
    for a in (x0 + 0.02, x1 - 0.02):
        candle(M, a, y1 + 0.0, 0.58, 0.06, 0.015, lit=False)


def tombeau_helier(M):
    """Le tombeau de Dom Hélier, vide : couvercle repoussé de travers, un angle cassé tombé au pied, coffre noir et vide,
    pas une poussière sur le bord où l'on a poussé. Fait écho à la tombe vide de la surface."""
    x0, x1, y0, y1 = 0.12, 0.88, 0.22, 0.74
    coffre(M, x0, x1, y0, y1, 0.48)
    box('vide', x0 + 0.05, y0 + 0.05, 0.1, x1 - 0.05, y1 - 0.05, 0.485, M.black, 0.0)
    for (a, b, c, d) in ((x0, y0, x1, y0 + 0.05), (x0, y1 - 0.05, x1, y1), (x0, y0, x0 + 0.05, y1), (x1 - 0.05, y0, x1, y1)):
        box('bord', a, b, 0.4, c, d, 0.49, M.dress, 0.008)
    # couvercle : tourné, glissé vers le sud-est, posé à cheval sur le bord
    import bpy
    lid = box('couvercle', -0.4, -0.27, 0.0, 0.32, 0.27, 0.08, M.stone, 0.015)
    eng = []
    for k in range(5):   # crosse et épitaphe gravées sur le couvercle
        eng.append(segment('gravure', (-0.3 + k * 0.12, 0.0), (-0.22 + k * 0.12, 0.0), 0.016, 0.081, M.black))
    eng.append(segment('gravure', (-0.32, -0.18), (0.25, -0.18), 0.01, 0.081, M.black))
    eng.append(segment('gravure', (-0.32, 0.18), (0.1, 0.18), 0.01, 0.081, M.black))
    for o in [lid] + eng:
        o.rotation_euler = (math.radians(16), 0.0, math.radians(-14))
        o.location = L.G(0.5, 0.8, 0.3)
    box('angle_casse', 0.8, 0.5, 0.0, 0.94, 0.62, 0.07, M.stone, 0.02)
    for i in range(4):
        L.blob('eclat', 0.6 + i * 0.07, 0.86 + (i % 2) * 0.05, 0.02, 0.025, M.stone, seed=40 + i, sz=0.6)
    candle(M, x0 + 0.03, y1 + 0.03, 0.48, 0.05, 0.016, lit=True, light=3.0)


def linceul_corps(M, mat, tache=False, z=0.34):
    """Corps sous un linceul : tête, épaules, torse, bassin, jambes jointes, pieds dressés ; liens à cou, taille, genoux, chevilles."""
    x0, x1 = 0.14, 0.86
    L.blob('drap_tete', x0 + 0.08, 0.5, z + 0.091, 0.090, mat, seed=9, rough=0.05, sx=1.1, sz=0.85)
    L.blob('drap_epaules', x0 + 0.22, 0.5, z + 0.078, 0.150, mat, seed=8, rough=0.04, sx=0.55, sy=1.05, sz=0.5)
    L.blob('drap_torse', x0 + 0.34, 0.5, z + 0.078, 0.163, mat, seed=7, rough=0.04, sx=0.9, sy=0.95, sz=0.45)
    L.blob('drap_bassin', 0.56, 0.5, z + 0.065, 0.138, mat, seed=6, rough=0.04, sx=1.0, sy=0.95, sz=0.42)
    L.blob('drap_jambes', 0.72, 0.5, z + 0.052, 0.188, mat, seed=5, rough=0.04, sx=1.1, sy=0.55, sz=0.3)
    L.blob('drap_pieds', x1 - 0.05, 0.5, z + 0.104, 0.062, mat, seed=10, rough=0.05, sx=0.8, sy=1.5, sz=1.3)
    for x, hz in ((x0 + 0.15, 0.13), (0.47, 0.15), (0.68, 0.12), (x1 - 0.11, 0.13)):   # liens
        box('lien', x - 0.009, 0.37, z, x + 0.009, 0.63, z + hz, M.cord, 0.004)
    if tache:
        L.blob('tache', 0.4, 0.52, z + 0.11, 0.08, M.stain, seed=11, rough=0.2, sx=1.4, sz=0.12)


def banc(M):
    x0, x1, y0, y1 = 0.12, 0.88, 0.28, 0.72
    box('banc', x0, y0, 0.0, x1, y1, 0.3, M.stone, 0.015)
    box('banc_dessus', x0 - 0.02, y0 - 0.02, 0.3, x1 + 0.02, y1 + 0.02, 0.34, M.dress, 0.012)
    L.blob('cendre', 0.85, 0.9, 0.0, 0.08, M.ash, seed=12, sz=0.2, sx=1.5)


def linceul(M, tache=False):
    """Un des six : corps sous un linceul, lié, posé sur un banc de pierre."""
    banc(M)
    linceul_corps(M, M.cloth, tache)


def linceul_sergent(M):
    """Le linceul du sergent : arraché, liens coupés, un pan qui pend jusqu'au sol, le banc vide."""
    banc(M)
    L.blob('drap_creux', 0.5, 0.5, 0.345, 0.32, M.cloth, seed=21, rough=0.12, sx=1.1, sy=0.55, sz=0.04)
    poly('pan', [(0.3, 0.72, 0.38), (0.75, 0.72, 0.38), (0.82, 0.8, 0.12), (0.7, 0.86, 0.0), (0.28, 0.84, 0.0), (0.24, 0.78, 0.2)],
         [(0, 1, 2, 3, 4, 5)], M.cloth)
    L.blob('pli_sol', 0.5, 0.88, 0.0, 0.16, M.cloth, seed=22, rough=0.3, sx=1.4, sy=0.5, sz=0.12)
    for x in (0.3, 0.62):
        segment('lien_coupe', (x, 0.3), (x + 0.05, 0.42), 0.012, 0.39, M.cord, 0.01)


def linceul_vide(M):
    """Le septième linceul : un drap propre déplié sur le banc, la forme d'un corps qui n'est pas là ; une cordelette
    lovée, un cierge allumé à la tête."""
    banc(M)
    L.blob('drap_plat', 0.5, 0.5, 0.345, 0.34, M.linen, seed=31, rough=0.06, sx=1.1, sy=0.6, sz=0.03)
    L.blob('drap_creux_tete', 0.22, 0.5, 0.395, 0.06, M.linen, seed=32, rough=0.05, sz=0.3)
    L.blob('drap_roule', 0.8, 0.5, 0.4, 0.05, M.linen, seed=33, rough=0.05, sx=0.6, sy=3.6, sz=0.5)
    L.bpy.ops.mesh.primitive_torus_add(major_radius=0.05, minor_radius=0.008, location=L.G(0.62, 0.42, 0.39))
    L.bpy.context.active_object.data.materials.append(M.cord)
    candle(M, 0.12, 0.33, 0.38, 0.14, 0.02, light=6.0)


def herse(M):
    """Herse de cierges des six : banc de pierre sous une table de fer à pointes, une forêt de cierges, la cire en cascade."""
    rnd = random.Random(41)
    box('socle', 0.16, 0.26, 0.0, 0.84, 0.74, 0.34, M.stone, 0.015)
    box('table', 0.12, 0.22, 0.34, 0.88, 0.78, 0.38, M.iron, 0.006)
    for x in (0.12, 0.88):
        for y in (0.22, 0.78):
            L.blob('cascade', x, y, 0.2, 0.06, M.wax, seed=int(x * 10 + y * 7), rough=0.3, sz=3.0)
    for i in range(16):
        x, y = rnd.uniform(0.18, 0.82), rnd.uniform(0.28, 0.72)
        candle(M, x, y, 0.38, rnd.uniform(0.06, 0.24), rnd.uniform(0.015, 0.024), lit=rnd.random() > 0.2, light=2.5)
    L.blob('flaque', 0.5, 0.5, 0.38, 0.32, M.wax, seed=42, rough=0.2, sx=1.1, sy=0.75, sz=0.06)


# ---------------------------------------------------------------------------- objets
def cierges_sol(M, seed=1):
    """Cierges posés au sol, dans leur cire : trois à six, un ou deux éteints."""
    rnd = random.Random(seed)
    candles(M, 0.5, 0.5, 0.0, rnd, n=4 + seed, spread=0.12, light=10.0, hmax=0.22)


def cierge_pascal(M):
    """Grand cierge sur pied de fer forgé (la flamme est celle du jeu)."""
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        bone(M, (0.5 + math.cos(a) * 0.16, 0.5 + math.sin(a) * 0.16, 0.0), (0.5, 0.5, 0.22), 0.014, M.iron)
    cylinder('tige', 0.5, 0.5, 0.2, 0.86, 0.016, M.iron, 8)
    cylinder('bobeche', 0.5, 0.5, 0.86, 0.88, 0.07, M.iron, 12)
    cylinder('cierge', 0.5, 0.5, 0.88, 1.12, 0.035, M.wax, 12)
    L.blob('coulure', 0.5, 0.5, 0.86, 0.075, M.wax, seed=3, rough=0.4, sz=0.4)


def grille(M, levee=False):
    """La grille : herse de fer à barreaux pointus entre deux cases (x = 0,5, y de 0 à 2), linteau de pierre au-dessus.
    Levée, seules les pointes dépassent du linteau."""
    z0 = 0.95 if levee else 0.0
    zt = HW - 0.12
    for i in range(11):
        y = 0.09 + i * 0.182
        cylinder('barreau', 0.5, y, z0 + 0.05, zt, 0.017, M.iron, 8)
        cylinder('pointe', 0.5, y, z0, z0 + 0.05, 0.0, M.iron, 8, r1=0.017)
    for z in ((z0 + 0.12, z0 + 0.55) if levee else (0.12, 0.55, 1.0)):
        if z < zt - 0.03:
            box('traverse', 0.47, 0.03, z, 0.53, 1.97, z + 0.045, M.iron, 0.004)
            for i in range(11):
                L.blob('rivet', 0.535, 0.09 + i * 0.182, z + 0.022, 0.009, M.rust, seed=i, rough=0.1)
    box('rail', 0.42, 0.0, zt - 0.02, 0.58, 2.0, zt + 0.0, M.iron, 0.004)
    c = box('linteau', 0.3, 0.0, zt, 0.7, 2.0, TOP, M.dress, 0.0)
    c.modifiers.new('biseau', 'BEVEL').width = 0.015
    box('seuil', 0.38, 0.0, 0.0, 0.62, 2.0, 0.025, M.dress, 0.008)
    for y in (0.0, 1.97):
        box('coulisse', 0.43, y, 0.0, 0.57, y + 0.03, zt, M.iron, 0.004)
    # chaîne du treuil, côté de l'antichambre
    for k in range(9):
        L.bpy.ops.mesh.primitive_torus_add(major_radius=0.016, minor_radius=0.005, location=L.G(0.36, 0.05, zt - 0.03 - k * 0.03),
                                           rotation=(0, math.pi / 2 * (k % 2), 0))
        L.bpy.context.active_object.data.materials.append(M.iron)
    for i in range(6):
        L.blob('rouille', 0.5, 0.2 + i * 0.3, 0.0, 0.05, M.rust, seed=i, sz=0.1)


def petite_caisse(M):
    """La petite caisse : bois blanc, sept clous tordus vers le dehors, couvercle soulevé de l'intérieur et retombé de
    travers, une coiffe pliée dedans, « MÉLIS » gravé."""
    x0, x1, y0, y1, h = 0.3, 0.7, 0.36, 0.64, 0.2
    t = 0.02
    for (a, b, c, d) in ((x0, y0, x1, y0 + t), (x0, y1 - t, x1, y1), (x0, y0, x0 + t, y1), (x1 - t, y0, x1, y1)):
        box('planche', a, b, 0.0, c, d, h, M.wood, 0.004)
    box('fond', x0, y0, 0.0, x1, y1, 0.02, M.wood, 0.0)
    box('ombre_dedans', x0 + t, y0 + t, 0.02, x1 - t, y1 - t, 0.05, M.black, 0.0)
    L.blob('coiffe', 0.47, 0.5, 0.06, 0.09, M.linen, seed=5, rough=0.05, sx=1.1, sy=0.8, sz=0.18)
    segment('pli_coiffe', (0.41, 0.5), (0.54, 0.5), 0.004, 0.077, M.dust, 0.002)
    lid = box('couvercle', -0.22, -0.155, 0.0, 0.22, 0.155, 0.02, M.wood, 0.004)
    eng = [segment('mélis', (-0.1 + k * 0.045, -0.02), (-0.07 + k * 0.045, 0.02), 0.006, 0.021, M.black, 0.001) for k in range(5)]
    eng.append(segment('rouverte', (-0.12, 0.07), (0.1, 0.07), 0.004, 0.021, M.black, 0.001))
    for o in [lid] + eng:
        o.rotation_euler = (math.radians(14), math.radians(-8), math.radians(9))
        o.location = L.G(0.53, 0.52, h + 0.045)
    for k in range(7):   # clous tordus vers le dehors
        if k < 4:
            x, y = x0 + 0.05 + k * 0.1, y1 + 0.005
            tip = (x + 0.01, y + 0.03, h + 0.02)
        else:
            x, y = x1 + 0.005, y0 + 0.06 + (k - 4) * 0.08
            tip = (x + 0.03, y + 0.01, h + 0.02)
        bone(M, (x, y, h - 0.005), tip, 0.003, M.iron)
    for i in range(3):
        L.blob('copeau', 0.25 + i * 0.2, 0.75, 0.0, 0.015, M.wood, seed=i, sz=0.3)


def gisant_masse(M, lu=False):
    """Gisant d'un frère, à même le sol du caveau : dalle basse, capuchon, mains croisées sur le manche d'une vraie masse
    (fer et frêne). Lu : la masse a été prise, les doigts de pierre restent ouverts."""
    x0, x1 = 0.08, 0.92
    box('dalle', x0, 0.27, 0.0, x1, 0.73, 0.14, M.dress, 0.015)
    box('chanfrein', x0 + 0.02, 0.29, 0.14, x1 - 0.02, 0.71, 0.16, M.stone, 0.01)
    gisant(M, x0 + 0.02, x1 - 0.02, 0.16, M.gisant, masse=not lu, moine=True)
    if lu:
        L.blob('empreinte', 0.5, 0.5, 0.27, 0.12, M.joint, seed=3, rough=0.1, sx=2.0, sy=0.3, sz=0.05)


def eclat(M, lu=False):
    """L'éclat d'Ossanne sous l'eau noire du recoin : bronze courbe, tiède, qui luit ; des rides autour.
    Lu : l'eau seule, encore troublée."""
    for k, r in enumerate((0.1, 0.17, 0.25)):
        n = 24
        for i in range(n):
            a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
            segment('ride', (0.5 + math.cos(a0) * r, 0.5 + math.sin(a0) * r * 0.9), (0.5 + math.cos(a1) * r, 0.5 + math.sin(a1) * r * 0.9),
                    0.006, 0.036, E.mat_plain('reflet_or', (0.3, 0.24, 0.14), rough=0.1, emis=(1.0, 0.6, 0.25), strength=0.3 if not lu else 0.0), 0.0006)
    if lu:
        return
    import bpy
    bpy.ops.mesh.primitive_torus_add(major_radius=0.13, minor_radius=0.035, major_segments=24, minor_segments=8,
                                     location=L.G(0.5, 0.5, 0.03), rotation=(math.radians(70), 0, math.radians(30)))
    t = bpy.context.active_object
    # ne garder qu'un arc (un morceau de ventre de cloche)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(t.data)
    gone = [v for v in bm.verts if v.co.x < -0.02 or v.co.z < -0.02]
    bmesh.ops.delete(bm, geom=gone, context='VERTS')
    bm.to_mesh(t.data)
    bm.free()
    t.data.materials.append(M.bronze)
    point_light('lueur_eclat', 0.5, 0.5, 0.15, 4.0, (1.0, 0.65, 0.3), 0.05)


# ---------------------------------------------------------------------------- mobilier (lot 9 : salles meublées)
# Objets posés au sol d'une case (CRYPTE_DRESSING de shared/map.js) : `bloque` → la case devient infranchissable, sinon
# ils sont plats et peints avec le sol (clés de sol : cendre_tas, os_eboulis, croix_tombee, chandelier_tombe, debris,
# trainee_*, armes_sol). Un objet adossé est modelé contre le mur nord (u le long du mur, v en s'en éloignant) puis
# posé contre le mur `cote` de sa case (n, s, o, e) par Pose ; rien ne dépasse de la case.
class Pose:
    def __init__(self, cote='n'):
        self.c = cote

    def xy(self, u, v):
        return {'n': (u, v), 's': (1 - u, 1 - v), 'o': (v, u), 'e': (1 - v, 1 - u)}[self.c]

    def p(self, u, v, z):
        x, y = self.xy(u, v)
        return (x, y, z)

    def d(self, du, dv):
        """Direction (du, dv) dans le repère de la case."""
        return {'n': (du, dv), 's': (-du, -dv), 'o': (dv, du), 'e': (-dv, -du)}[self.c]

    def box(self, name, u0, v0, z0, u1, v1, z1, mat, bev=0.012):
        x0, y0 = self.xy(u0, v0)
        x1, y1 = self.xy(u1, v1)
        return box(name, x0, y0, z0, x1, y1, z1, mat, bev)

    def blob(self, name, u, v, z, r, mat, seed=0, rough=0.25, su=1.0, sv=1.0, sz=1.0):
        x, y = self.xy(u, v)
        sx, sy = (sv, su) if self.c in ('o', 'e') else (su, sv)
        return L.blob(name, x, y, z, r, mat, seed=seed, rough=rough, sx=sx, sy=sy, sz=sz)

    def cyl(self, name, u, v, z0, z1, r, mat, n=10, r1=None):
        x, y = self.xy(u, v)
        return cylinder(name, x, y, z0, z1, r, mat, n, r1=r1)

    def rod(self, name, a, b, r, mat, n=6):
        return rod(name, self.p(*a), self.p(*b), r, mat, n)

    def plank(self, name, a, b, side, w, t, mat):
        return plank(name, self.p(*a), self.p(*b), (*self.d(*side[:2]), side[2]), w, t, mat)

    def skull(self, M, u, v, z, r=0.05, facing=(0, 1), mat=None):
        return skull(M, self.p(u, v, z), r, facing=self.d(*facing), mat=mat)

    def bone(self, M, a, b, r=0.02, mat=None):
        return bone(M, self.p(*a), self.p(*b), r, mat)

    def frame(self, u, v, nu, nv):
        """Repère d'une face verticale passant par (u, v), de normale (nu, nv) : fr(a, h, d)."""
        nx, ny = self.d(nu, nv)
        return frame(self.p(u, v, 0.0), (ny, -nx), (nx, ny))


def _axes(p0, p1, side):
    (x0, y0, z0), (x1, y1, z1) = p0, p1
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    ln = math.sqrt(dx * dx + dy * dy + dz * dz) or 1.0
    ux, uy, uz = dx / ln, dy / ln, dz / ln
    sx, sy, sz = side
    k = sx * ux + sy * uy + sz * uz
    sx, sy, sz = sx - k * ux, sy - k * uy, sz - k * uz
    sl = math.sqrt(sx * sx + sy * sy + sz * sz) or 1.0
    sx, sy, sz = sx / sl, sy / sl, sz / sl
    nx, ny, nz = uy * sz - uz * sy, uz * sx - ux * sz, ux * sy - uy * sx
    return (ux, uy, uz), (sx, sy, sz), (nx, ny, nz)


def rod(name, p0, p1, r, mat, n=6):
    """Barre ronde (hampe, manche, tige) de p0 à p1."""
    u, s, nn = _axes(p0, p1, (0, 0, 1) if abs(p1[2] - p0[2]) < 0.9 * math.dist(p0, p1) else (1, 0, 0))
    verts = []
    for c in (p0, p1):
        for i in range(n):
            a = math.tau * i / n
            ca, sa = math.cos(a) * r, math.sin(a) * r
            verts.append(tuple(c[j] + s[j] * ca + nn[j] * sa for j in range(3)))
    fcs = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return poly(name, verts, fcs, mat, smooth=True)


def plank(name, p0, p1, side, w, t, mat, bev=0.004):
    """Planche de p0 à p1, large de w dans la direction `side`, épaisse de t."""
    u, s, nn = _axes(p0, p1, side)
    c = []
    for a in (p0, p1):
        for (ks, kn) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            c.append(tuple(a[j] + s[j] * ks * w / 2 + nn[j] * kn * t / 2 for j in range(3)))
    # hexa : 0-3 à p0, 4-7 à p1
    return L.hexa(name, c, mat, bev)


def flat(name, cx, cy, z0, z1, ln, w, ang, mat, bev=0.004):
    """Pavé couché dans le plan du sol, tourné de `ang`."""
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [(cx + ca * a - sa * b, cy + sa * a + ca * b) for a, b in ((-ln / 2, -w / 2), (ln / 2, -w / 2), (ln / 2, w / 2), (-ln / 2, w / 2))]
    return L.hexa(name, [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts], mat, bev)


class Mobilier:
    """Matériaux du mobilier, créés une fois par rendu."""
    def __init__(self):
        self.marbre = E.mat_plain('marbre_crypte', (0.42, 0.40, 0.36), rough=0.5, noise=0.4)
        self.paille = E.mat_plain('paille_pourrie', (0.22, 0.17, 0.09), rough=1.0, noise=0.6)
        self.laine = E.mat_plain('laine_grise', (0.10, 0.10, 0.12), rough=1.0, noise=0.5)
        self.azur = E.mat_plain('azur_passe', (0.045, 0.07, 0.17), rough=0.95, noise=0.45)
        self.or_ = E.mat_plain('or_passe', (0.36, 0.26, 0.08), rough=0.9, noise=0.45)
        self.dore = E.mat_plain('dorure', (0.40, 0.29, 0.10), rough=0.4, metal=0.7, noise=0.5)
        self.pourpre = E.mat_plain('pourpre_pourri', (0.13, 0.03, 0.03), rough=1.0, noise=0.6)
        self.noye = E.mat_plain('bois_noye', (0.08, 0.055, 0.035), rough=0.45, noise=0.5)
        self.bois = E.mat_plain('bois_coffre', (0.16, 0.10, 0.06), rough=0.85, noise=0.5)
        self.cuir = E.mat_plain('cuir_crypte', (0.12, 0.07, 0.04), rough=0.8, noise=0.5)
        self.trace = E.mat_plain('traine', (0.075, 0.07, 0.065), rough=1.0, noise=0.4)


MB = {}


def mb():
    """Matériaux du mobilier de la scène en cours (recréés après L.reset, qui les efface)."""
    try:
        ok = 'm' in MB and MB['m'].marbre.name in L.bpy.data.materials
    except ReferenceError:
        ok = False
    if not ok:
        MB['m'] = Mobilier()
    return MB['m']


# --- narthex
def benitier(M):
    """Bénitier sec : pied octogonal, vasque fendue, fond de poussière et de cendre, la laisse de l'eau évaporée."""
    cylinder('base', 0.5, 0.5, 0.0, 0.08, 0.17, M.dress, 8)
    cylinder('fut', 0.5, 0.5, 0.08, 0.5, 0.075, M.stone, 8)
    cylinder('noeud', 0.5, 0.5, 0.5, 0.56, 0.1, M.dress, 8)
    cylinder('vasque', 0.5, 0.5, 0.56, 0.74, 0.12, M.dress, 12, r1=0.25)
    cylinder('levre', 0.5, 0.5, 0.74, 0.77, 0.255, M.dress, 12)
    cylinder('creux', 0.5, 0.5, 0.75, 0.772, 0.215, M.joint, 12)
    L.blob('fond_sec', 0.5, 0.5, 0.772, 0.17, M.dust, seed=3, rough=0.3, sz=0.08)
    L.blob('cendre_vasque', 0.44, 0.55, 0.775, 0.08, M.ash, seed=4, rough=0.3, sz=0.15)
    n = 24
    for i in range(n):   # la laisse de l'eau, blanchâtre
        a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
        segment('laisse', (0.5 + math.cos(a0) * 0.2, 0.5 + math.sin(a0) * 0.2), (0.5 + math.cos(a1) * 0.2, 0.5 + math.sin(a1) * 0.2),
                0.01, 0.773, M.salt, 0.001)
    segment('fente', (0.69, 0.56), (0.75, 0.6), 0.012, 0.771, M.black, 0.002)
    box('eclat_levre', 0.73, 0.55, 0.0, 0.8, 0.62, 0.03, M.dress, 0.01)   # morceau de lèvre tombé
    for i in range(3):
        L.blob('cendre', 0.3 + i * 0.2, 0.82 - (i % 2) * 0.6, 0.0, 0.08, M.ash, seed=10 + i, sz=0.15, rough=0.3)


def banc_pierre(M, cote='n', seed=1):
    """Banc de pierre adossé, deux pieds et une assise ; cendre sur l'assise, une écuelle oubliée."""
    P = Pose(cote)
    rnd = random.Random(seed)
    for u0 in (0.12, 0.74):
        P.box('pied', u0, 0.1, 0.0, u0 + 0.14, 0.38, 0.3, M.stone)
    broken = seed % 2 == 0
    P.box('assise', 0.04, 0.06, 0.3, 0.72 if broken else 0.96, 0.42, 0.36, M.dress)
    if broken:   # un bout cassé, tombé au pied
        P.plank('assise_tombee', (0.76, 0.2, 0.03), (0.95, 0.35, 0.14), (0, 1, 0), 0.32, 0.06, M.dress)
        P.blob('eclat', 0.86, 0.6, 0.0, 0.05, M.dress, seed=5, sz=0.5)
    P.blob('cendre', 0.4, 0.24, 0.36, 0.22, M.ash, seed=seed, rough=0.3, su=1.3, sv=0.5, sz=0.08)
    if rnd.random() < 0.6:
        x, y = P.xy(0.25, 0.25)
        cylinder('ecuelle', x, y, 0.36, 0.4, 0.04, mb().bois, 10, r1=0.055)
    else:
        P.blob('ballot', 0.3, 0.24, 0.4, 0.07, mb().laine, seed=seed + 3, su=1.5, sz=0.6)


def exvoto(M):
    """Mur aux ex-voto : plaquettes de marbre gravées, membres et cœurs de cire, béquille, cierges sur une tablette."""
    B = mb()
    block(M, seed=13)
    for o, u, n in faces():
        fr = frame(o, u, n)
        prism('tablette', fr, [(-0.42, 0.44), (0.42, 0.44), (0.42, 0.48), (-0.42, 0.48)], 0.0, 0.11, M.dress)
        for k, (a0, a1, v0, v1) in enumerate(((-0.38, -0.14, 0.62, 0.84), (-0.08, 0.18, 0.64, 0.92), (0.24, 0.4, 0.56, 0.76),
                                              (-0.32, -0.06, 0.92, 1.08), (0.1, 0.34, 0.98, 1.12))):
            prism('plaque', fr, [(a0, v0), (a1, v0), (a1, v1), (a0, v1)], 0.0, 0.022, B.marbre)
            for j in range(3 if v1 - v0 > 0.18 else 2):
                vv = v1 - 0.05 - j * 0.04
                prism('gravure', fr, [(a0 + 0.03, vv), (a1 - 0.03 - 0.02 * j, vv), (a1 - 0.03 - 0.02 * j, vv + 0.012), (a0 + 0.03, vv + 0.012)],
                      0.022, 0.026, M.black)
        for (a, v, r, s) in ((-0.26, 0.58, 0.03, 1.4), (0.05, 0.6, 0.028, 0.8), (0.3, 0.5, 0.025, 2.2), (-0.2, 0.88, 0.022, 1.0)):
            x, y, z = fr(a, v, 0.035)
            L.blob('cire_voeu', x, y, z, r, M.wax, seed=int(a * 100) + 7, rough=0.15, sz=s)
        for k, a in enumerate((-0.3, -0.18, 0.12, 0.33)):   # bouts de cierges sur la tablette, un allumé
            x, y, z = fr(a, 0.48, 0.06)
            candle(M, x, y, z, (0.04, 0.07, 0.05, 0.1)[k], 0.016, lit=k == 2, light=2.0 if k == 2 else 0.0)
        prism('coulure', fr, [(0.08, 0.2), (0.14, 0.2), (0.15, 0.44), (0.06, 0.44)], 0.0, 0.1, M.wax)
        rod('bequille', fr(0.4, 0.0, 0.16), fr(0.36, 0.72, 0.04), 0.014, M.wood)
        rod('bequille_t', fr(0.3, 0.72, 0.04), fr(0.43, 0.72, 0.04), 0.012, M.wood)


def cendre_tas(M, seed):
    """La cendre accumulée au pied de l'escalier : congères grises, pas enfoncés, flocons noirs."""
    rnd = random.Random(seed)
    cendre(M, seed)
    for i in range(7):
        L.blob('congere', rnd.uniform(0.1, 0.9), rnd.uniform(0.1, 0.9), 0.0, rnd.uniform(0.2, 0.34), M.ash,
               seed=rnd.randint(0, 999), rough=0.3, sz=rnd.uniform(0.12, 0.26))
    for i in range(10):
        L.blob('flocon', rnd.uniform(0.1, 0.9), rnd.uniform(0.1, 0.9), 0.04, 0.012, M.black, seed=i, rough=0.4, sz=0.3)


# --- ossuaire
def os_mur(M, cote='n', seed=1):
    """Ossements qui débordent du mur : un tas adossé, haut contre la paroi, qui coule sur les dalles ; crânes roulés."""
    P = Pose(cote)
    rnd = random.Random(seed)
    P.blob('tas', 0.5, 0.26, 0.0, 0.44, M.bone_old, seed=seed, rough=0.2, su=1.0, sv=0.5, sz=0.9)
    for i in range(8):   # os debout contre la paroi
        u = rnd.uniform(0.08, 0.92)
        P.bone(M, (u, 0.06, 0.02), (u + rnd.uniform(-0.15, 0.15), 0.05, rnd.uniform(0.35, 0.55)), 0.017, M.bone_old if i % 2 else M.bone)
    for i in range(55):
        u, v = rnd.uniform(0.08, 0.92), rnd.uniform(0.06, 0.78)
        z = 0.48 * max(0.0, 1 - v / 0.72) ** 1.3 + rnd.uniform(0.0, 0.06)
        b = rnd.uniform(0, math.pi)
        ln = rnd.uniform(0.15, 0.28)
        a = (u - math.cos(b) * ln / 2, v - math.sin(b) * ln / 2)
        c = (u + math.cos(b) * ln / 2, v + math.sin(b) * ln / 2)
        a = (min(max(a[0], 0.03), 0.97), min(max(a[1], 0.03), 0.97))
        c = (min(max(c[0], 0.03), 0.97), min(max(c[1], 0.03), 0.97))
        P.bone(M, (*a, z + 0.01), (*c, z + rnd.uniform(-0.03, 0.05)), 0.019, M.bone if i % 3 else M.bone_old)
    for i in range(11):
        u, v = rnd.uniform(0.12, 0.88), rnd.uniform(0.08, 0.6) if i < 8 else rnd.uniform(0.7, 0.88)
        z = 0.48 * max(0.0, 1 - v / 0.72) ** 1.3 + 0.05
        P.skull(M, u, v, z, 0.055, facing=(rnd.uniform(-0.5, 0.5), 1), mat=M.bone if i % 2 else M.bone_old)


def os_eboulis(M, seed):
    """Sol de l'ossuaire où les os ont coulé des murs : os longs, côtes, mâchoires, deux crânes."""
    rnd = random.Random(seed)
    sol_os(M, seed + 1)
    for i in range(14):
        x, y = rnd.uniform(0.15, 0.85), rnd.uniform(0.15, 0.85)
        b = rnd.uniform(0, math.pi)
        ln = rnd.uniform(0.12, 0.24)
        bone(M, (x - math.cos(b) * ln / 2, y - math.sin(b) * ln / 2, 0.014), (x + math.cos(b) * ln / 2, y + math.sin(b) * ln / 2, 0.014),
             0.012, M.bone if i % 3 else M.bone_old)
    for i in range(2):
        skull(M, (rnd.uniform(0.3, 0.7), rnd.uniform(0.3, 0.7), 0.035), 0.04, facing=(0.5, 0.85), mat=M.bone)


def muret_cranes(M, axe='x'):
    """Muret de crânes : assises de têtes de fémurs et rangées de crânes alternées, comme dans les ossuaires, sur un
    socle de pierre ; une couronne de crânes au sommet. Tout du long de la case (axe x ou y)."""
    P = Pose('n' if axe == 'x' else 'o')
    P.box('socle', 0.0, 0.3, 0.0, 1.0, 0.7, 0.08, M.stone)
    P.box('coeur', 0.02, 0.34, 0.08, 0.98, 0.66, 0.5, M.bone_old, 0.02)
    for face_v, dv in ((0.68, 1), (0.32, -1)):
        for z in (0.12, 0.17, 0.33, 0.38):   # têtes de fémurs, en bout
            for k in range(13):
                u = 0.05 + k * 0.075
                P.blob('tete_femur', u, face_v, z, 0.024, M.bone if (k + int(z * 100)) % 3 else M.bone_old, seed=k, rough=0.15)
        for z in (0.25, 0.46):   # crânes
            for k in range(6):
                u = 0.1 + k * 0.16
                P.skull(M, u, face_v + dv * 0.02, z, 0.05, facing=(0, dv), mat=M.bone if k % 2 else M.bone_old)
    for k in range(6):   # couronne
        P.skull(M, 0.1 + k * 0.16, 0.5, 0.55, 0.05, facing=(0.2, 1), mat=M.bone)
    for v in (0.4, 0.6):   # le bout de la rangée (vu à droite ou à gauche)
        for z in (0.12, 0.2, 0.3, 0.38):
            P.blob('tete_femur', 0.985, v, z, 0.024, M.bone, seed=int(z * 50), rough=0.15)


def femurs(M, axe='x'):
    """Tas de fémurs rangés en fagot, cinq rangs, deux crânes posés dessus, quelques os glissés au pied."""
    P = Pose('n' if axe == 'x' else 'o')
    rnd = random.Random(3 if axe == 'x' else 4)
    for k in range(5):
        cnt = 6 - k
        for j in range(cnt):
            v = 0.5 + (j - (cnt - 1) / 2) * 0.06
            z = 0.025 + k * 0.045
            P.bone(M, (0.14 + rnd.uniform(-0.03, 0.03), v, z), (0.86 + rnd.uniform(-0.03, 0.03), v, z), 0.021,
                   M.bone if (j + k) % 3 else M.bone_old)
    P.skull(M, 0.35, 0.5, 0.29, 0.055, facing=(0.3, 1))
    P.skull(M, 0.65, 0.48, 0.28, 0.05, facing=(-0.2, 1), mat=M.bone_old)
    for i in range(3):
        u, v = rnd.uniform(0.15, 0.85), rnd.choice((0.18, 0.82))
        P.bone(M, (u - 0.1, v, 0.015), (u + 0.1, v + rnd.uniform(-0.05, 0.05), 0.015), 0.018, M.bone_old)


def croix_tombee(M, seed=1):
    """Sol de l'ossuaire : la croix de procession renversée, hampe brisée, et ses deux chandeliers couchés."""
    sol_os(M, seed + 7)
    I = M.iron
    rod('hampe', (0.12, 0.8, 0.02), (0.62, 0.42, 0.02), 0.014, M.oak)
    rod('hampe_bris', (0.66, 0.4, 0.02), (0.78, 0.31, 0.02), 0.013, M.oak)
    # la croix, de bronze noirci, couchée à plat
    cx, cy = 0.8, 0.26
    rod('croix_v', (cx - 0.16, cy + 0.12, 0.025), (cx + 0.08, cy - 0.06, 0.025), 0.017, mb().dore)
    rod('croix_h', (cx - 0.1, cy - 0.06, 0.025), (cx + 0.02, cy + 0.1, 0.025), 0.017, mb().dore)
    for (x, y) in ((0.3, 0.3), (0.62, 0.78)):
        rod('chandelier', (x - 0.12, y, 0.025), (x + 0.12, y + 0.05, 0.025), 0.012, I)
        L.blob('pied', x - 0.13, y, 0.03, 0.05, I, seed=2, rough=0.1, sz=0.5)
        cylinder('bobeche', x + 0.13, y + 0.05, 0.0, 0.05, 0.035, I, 8)
        rod('cierge_brise', (x + 0.16, y + 0.07, 0.02), (x + 0.24, y + 0.12, 0.02), 0.016, M.wax)
    L.blob('cire', 0.4, 0.6, 0.0, 0.08, M.wax, seed=9, rough=0.3, sz=0.05)


def chandelier_tombe(M, seed=1):
    """Sol de l'ossuaire : un grand chandelier de fer à trois branches renversé dans les os, ses cierges épars."""
    sol_os(M, seed + 11)
    I = M.iron
    rod('tige', (0.2, 0.25, 0.03), (0.75, 0.62, 0.03), 0.016, I)
    for k in range(3):
        L.blob('pied', 0.18 + k * 0.03, 0.22 + (k - 1) * 0.07, 0.02, 0.03, I, seed=k, rough=0.1, sz=0.6)
    for d in (-1, 0, 1):   # les trois branches et leurs bobèches
        tip = (0.82 + d * 0.06, 0.62 - d * 0.1 + 0.05, 0.03)
        rod('branche', (0.7, 0.58, 0.03), tip, 0.011, I)
        cylinder('bobeche', tip[0], tip[1], 0.0, 0.045, 0.03, I, 8)
    rnd = random.Random(seed)
    for i in range(3):
        x, y = rnd.uniform(0.25, 0.8), rnd.uniform(0.6, 0.85)
        rod('cierge', (x, y, 0.02), (x + 0.1, y - 0.04, 0.02), 0.017, M.wax)
    for i in range(4):
        bone(M, (0.2 + i * 0.15, 0.82, 0.014), (0.28 + i * 0.15, 0.72, 0.014), 0.011, M.bone_old)


# --- chapelle basse
def autel(M, part='o'):
    """Maître-autel de la chapelle noyée, sur deux cases (part o : ouest, e : est) : pied mouillé, arcatures, nappe
    d'autel pourrie qui pend, un chandelier tombé, un missel gonflé d'eau et un cierge allumé (part e)."""
    B = mb()
    x0, x1 = (0.1, 1.0) if part == 'o' else (0.0, 0.9)
    box('marche', max(x0 - 0.06, 0.0), 0.12, 0.0, min(x1 + 0.06, 1.0), 0.88, 0.1, M.dress, 0.01)
    box('corps', x0, 0.22, 0.1, x1, 0.78, 0.55, M.stone, 0.01)
    box('table', max(x0 - 0.04, 0.0), 0.18, 0.55, min(x1 + 0.04, 1.0), 0.82, 0.61, M.dress, 0.01)
    box('mouille', max(x0 - 0.062, 0.0), 0.118, 0.0, min(x1 + 0.062, 1.0), 0.882, 0.14, M.wet, 0.01)
    fr = frame((0.5, 0.78, 0.0), (1, 0), (0, 1))
    for a in ((-0.25, 0.1, 0.42) if part == 'o' else (-0.42, -0.1, 0.25)):
        prism('arcature', fr, [(aa + a, vv + 0.16) for aa, vv in lancet(0.14, 0.18)], -0.02, 0.004, M.black)
    for k in range(3):
        a = -0.4 + k * 0.4 + random.Random(k).uniform(-0.05, 0.05)
        prism('algue', fr, [(a - 0.04, 0.12), (a + 0.05, 0.12), (a + 0.02, 0.34), (a - 0.01, 0.32)], 0.0, 0.006, M.algae)
    # la nappe, pourpre et pourrie, qui pend sur la face vue, déchirée en bas
    if part == 'o':
        prof = [(-0.4, 0.6), (0.5, 0.6), (0.5, 0.36), (0.4, 0.3), (0.3, 0.4), (0.18, 0.26), (0.05, 0.38), (-0.08, 0.3), (-0.2, 0.42), (-0.32, 0.33), (-0.4, 0.4)]
    else:
        prof = [(-0.5, 0.6), (0.1, 0.6), (0.06, 0.48), (0.0, 0.52), (-0.08, 0.36), (-0.2, 0.42), (-0.3, 0.3), (-0.42, 0.38), (-0.5, 0.34)]
    prism('nappe', fr, prof, 0.03, 0.04, B.pourpre)
    if part == 'o':
        rod('chandelier', (0.3, 0.45, 0.63), (0.75, 0.6, 0.63), 0.014, M.iron)
        cylinder('pied', 0.28, 0.44, 0.61, 0.64, 0.06, M.iron, 10)
        L.blob('cire', 0.5, 0.4, 0.61, 0.08, M.wax, seed=3, rough=0.3, sz=0.08)
    else:
        box('missel', 0.15, 0.32, 0.61, 0.45, 0.6, 0.67, B.cuir, 0.012)
        L.blob('gonfle', 0.3, 0.46, 0.67, 0.12, B.cuir, seed=4, rough=0.15, sz=0.18)
        candle(M, 0.62, 0.42, 0.61, 0.2, 0.025, light=8.0)
        candle(M, 0.72, 0.62, 0.61, 0.07, 0.02, lit=False)


def retable(M):
    """Le retable effondré : son panneau sculpté (trois arcs, trois saints, reste de dorure) a basculé de son socle
    brisé et plonge dans l'eau ; des morceaux de pinacles flottent autour."""
    B = mb()
    box('socle_brise', 0.1, 0.62, 0.0, 0.9, 0.92, 0.2, M.dress, 0.012)
    for i in range(4):
        L.blob('cassure', 0.18 + i * 0.2, 0.66, 0.2, 0.06, M.dress, seed=30 + i, rough=0.4, sz=0.6)
    box('mouille', 0.098, 0.618, 0.0, 0.902, 0.922, 0.1, M.wet, 0.01)
    # panneau incliné : bas posé sur le socle (y = 0.86), haut dans l'eau (y = 0.08)
    A, Bc, C, D = (0.12, 0.86, 0.26), (0.88, 0.86, 0.26), (0.88, 0.08, 0.02), (0.12, 0.08, 0.02)
    t = 0.07
    L.hexa('panneau', [(p[0], p[1], p[2] - t) for p in (A, Bc, C, D)] + [A, Bc, C, D], M.dress, 0.01)

    def surf(s, r, dz=0.004):
        """Point du dessus du panneau : s de gauche à droite, r du bas (socle) vers le haut (eau)."""
        x = A[0] + (Bc[0] - A[0]) * s
        y = A[1] + (D[1] - A[1]) * r
        z = A[2] + (D[2] - A[2]) * r + dz
        return (x, y, z)
    for k in range(3):   # trois niches en arc brisé, un saint dans chacune
        s0 = 0.08 + k * 0.3
        for j in range(6):
            r0, r1 = 0.1 + j * 0.11, 0.1 + (j + 1) * 0.11
            for s in (s0, s0 + 0.24):
                rod('montant', surf(s, r0, 0.008), surf(s, r1, 0.008), 0.012, B.dore)
        rod('arc', surf(s0, 0.76, 0.008), surf(s0 + 0.12, 0.88, 0.008), 0.012, B.dore)
        rod('arc', surf(s0 + 0.24, 0.76, 0.008), surf(s0 + 0.12, 0.88, 0.008), 0.012, B.dore)
        x, y, z = surf(s0 + 0.12, 0.42, 0.03)
        L.blob('saint', x, y, z, 0.2, M.gisant, seed=40 + k, rough=0.08, sx=0.35, sy=1.0, sz=0.3)
        x, y, z = surf(s0 + 0.12, 0.68, 0.04)
        L.blob('tete', x, y, z, 0.045, M.gisant, seed=50 + k, rough=0.05)
    for i, (x, y) in enumerate(((0.92, 0.3), (0.06, 0.5), (0.55, 0.04))):
        L.blob('pinacle', x, y, 0.03, 0.04, M.dress, seed=60 + i, rough=0.3, sz=1.3)


def statue_tombee(M):
    """Une sainte tombée de sa console, couchée dans l'eau, la tête roulée à part ; la console brisée."""
    g = M.gisant
    L.blob('corps', 0.52, 0.52, 0.06, 0.34, g, seed=71, rough=0.05, sx=1.0, sy=0.33, sz=0.32)
    L.blob('voile', 0.25, 0.5, 0.1, 0.1, g, seed=72, rough=0.05, sx=1.0, sz=0.7)
    L.blob('mains', 0.42, 0.5, 0.17, 0.05, g, seed=73, rough=0.05, sz=1.4)
    for k in range(4):
        x = 0.5 + k * 0.08
        segment('pli', (x, 0.42), (x + 0.03, 0.6), 0.01, 0.15, M.joint, 0.006)
    L.blob('tete', 0.14, 0.76, 0.05, 0.065, g, seed=74, rough=0.05)
    box('console', 0.74, 0.08, 0.0, 0.94, 0.34, 0.22, M.dress, 0.01)
    for i in range(3):
        L.blob('cassure', 0.78 + i * 0.06, 0.2, 0.22, 0.05, M.dress, seed=75 + i, rough=0.4, sz=0.7)
    box('mouille', 0.738, 0.078, 0.0, 0.942, 0.342, 0.1, M.wet, 0.01)
    for i in range(3):
        L.blob('algue', 0.3 + i * 0.2, 0.68, 0.04, 0.04, M.algae, seed=i, sz=0.5)


def banc_renverse(M, seed=1):
    """Banc de chêne renversé, à demi dans l'eau : dossier à plat, assise debout, pieds en l'air."""
    B = mb()
    P = Pose('n' if seed == 1 else 'o')
    W = B.noye
    P.box('dossier', 0.05, 0.46, 0.0, 0.95, 0.82, 0.04, W, 0.006)
    P.box('assise', 0.05, 0.42, 0.0, 0.95, 0.47, 0.34, W, 0.006)
    for u0 in ((0.1, 0.84) if seed == 1 else (0.1,)):
        P.box('pied', u0, 0.1, 0.27, u0 + 0.06, 0.42, 0.33, W, 0.005)
    P.box('entretoise', 0.1, 0.22, 0.28, 0.9, 0.26, 0.32, W, 0.004)
    if seed != 1:   # le second pied, arraché, flotte
        P.plank('pied_flotte', (0.7, 0.12, 0.04), (0.95, 0.2, 0.04), (0, 0, 1), 0.06, 0.05, W)
    for i in range(3):
        P.blob('algue', 0.2 + i * 0.3, 0.84, 0.03, 0.03, M.algae, seed=i, sz=0.5)


# --- caveau des abbés
def enfeu(M, seed=0):
    """Enfeu : arc surbaissé creusé dans le mur, sarcophage à arcatures et gisant (ou un mort sous son linceul, seed 1),
    bandeau d'épitaphe au-dessus."""
    block(M, seed=14 + seed)
    for o, u, n in faces():
        fr = frame(o, u, n)
        niche(M, fr, -0.42, 0.42, 0.14, 0.62)
        prism('sarcophage', fr, [(-0.38, 0.14), (0.38, 0.14), (0.38, 0.38), (-0.38, 0.38)], 0.03, 0.11, M.dress)
        for a in (-0.24, 0.0, 0.24):
            prism('arcature', fr, [(aa + a, vv + 0.18) for aa, vv in lancet(0.1, 0.08)], 0.11, 0.114, M.black)
        along = (1.1, 0.3) if u[0] else (0.3, 1.1)
        if seed == 0:
            x, y, z = fr(0.04, 0.42, 0.07)
            L.blob('gisant', x, y, z, 0.28, M.gisant, seed=80, rough=0.05, sx=along[0], sy=along[1], sz=0.16)
            x, y, z = fr(-0.27, 0.47, 0.07)
            L.blob('tete', x, y, z, 0.05, M.gisant, seed=81, rough=0.05)
            x, y, z = fr(-0.33, 0.46, 0.07)
            L.blob('mitre', x, y, z, 0.04, M.gisant, seed=82, rough=0.05, sz=1.3)
        else:
            x, y, z = fr(0.02, 0.42, 0.07)
            L.blob('linceul', x, y, z, 0.3, M.cloth, seed=83, rough=0.06, sx=along[0], sy=along[1], sz=0.15)
            for a in (-0.18, 0.06, 0.24):
                x0, y0, z0 = fr(a, 0.38, 0.06)
                x1, y1, z1 = fr(a, 0.48, 0.06)
                rod('lien', (x0, y0, z0), (x1, y1, z1 + 0.02), 0.008, M.cord)
            skull(M, fr(0.33, 0.39, 0.12), 0.04, facing=n, mat=M.bone_old)
        prism('bandeau', fr, [(-0.36, 0.76), (0.36, 0.76), (0.36, 0.86), (-0.36, 0.86)], 0.0, 0.02, mb().marbre)
        for k in range(2):
            prism('epitaphe', fr, [(-0.3, 0.785 + k * 0.035), (0.28 - k * 0.1, 0.785 + k * 0.035), (0.28 - k * 0.1, 0.797 + k * 0.035),
                                   (-0.3, 0.797 + k * 0.035)], 0.02, 0.024, M.black)


def plaques(M):
    """Plaques funéraires des abbés scellées dans le mur : épitaphes, une crosse gravée, une plaque fendue."""
    B = mb()
    block(M, seed=15)
    for o, u, n in faces():
        fr = frame(o, u, n)
        for k, (a0, a1, v0, v1) in enumerate(((-0.4, -0.06, 0.3, 0.62), (0.02, 0.4, 0.36, 0.66), (-0.34, -0.02, 0.72, 1.02),
                                              (0.06, 0.36, 0.76, 1.06))):
            prism('plaque', fr, [(a0, v0), (a1, v0), (a1, v1), (a0, v1)], 0.0, 0.024, B.marbre if k % 2 == 0 else M.dress)
            prism('cadre', fr, [(a0 + 0.02, v1 - 0.03), (a1 - 0.02, v1 - 0.03), (a1 - 0.02, v1 - 0.02), (a0 + 0.02, v1 - 0.02)], 0.024, 0.028, M.black)
            for j in range(4):
                vv = v1 - 0.07 - j * 0.045
                if vv > v0 + 0.03:
                    prism('ligne', fr, [(a0 + 0.04, vv), (a1 - 0.04 - 0.03 * (j % 2), vv), (a1 - 0.04 - 0.03 * (j % 2), vv + 0.013), (a0 + 0.04, vv + 0.013)],
                          0.024, 0.028, M.black)
        prism('crosse', fr, [(0.205, 0.4), (0.225, 0.4), (0.225, 0.6), (0.205, 0.6)], 0.024, 0.03, M.black)
        prism('fente', fr, [(-0.36, 0.95), (-0.3, 0.86), (-0.2, 0.83), (-0.12, 0.74), (-0.115, 0.745), (-0.195, 0.835), (-0.295, 0.865), (-0.355, 0.955)],
              0.024, 0.03, M.black)


def gisant_sol(M, seed=0):
    """Gisant d'abbé sur une dalle basse, à même le sol : capuchon de moine, ou mitre et crosse (seed 1)."""
    x0, x1 = 0.08, 0.92
    box('dalle', x0, 0.27, 0.0, x1, 0.73, 0.14, M.dress, 0.015)
    box('chanfrein', x0 + 0.02, 0.29, 0.14, x1 - 0.02, 0.71, 0.16, M.stone, 0.01)
    gisant(M, x0 + 0.02, x1 - 0.02, 0.16, M.gisant, crosse=seed == 1, moine=seed != 1)
    fr = frame((0.5, 0.73, 0.0), (1, 0), (0, 1))
    for k in range(3):
        prism('epitaphe', fr, [(-0.3, 0.03 + k * 0.03), (0.3 - k * 0.08, 0.03 + k * 0.03), (0.3 - k * 0.08, 0.042 + k * 0.03),
                               (-0.3, 0.042 + k * 0.03)], 0.0, 0.004, M.black)
    L.blob('poussiere', 0.5, 0.82, 0.0, 0.12, M.dust, seed=seed, sz=0.1, sx=2.0)


# --- antichambre et salle des six
def ratelier(M, cote='n', armes=False, seed=1):
    """Râtelier d'armes adossé : deux montants, un auge, une barre percée. Vide (antichambre : une hampe brisée au
    pied, la poussière marque la place des armes) ou garni (salle des six : piques, épées, l'écu du dauphin)."""
    B = mb()
    P = Pose(cote)
    rnd = random.Random(seed)
    W = B.bois
    for u0 in (0.06, 0.88):
        P.box('montant', u0, 0.05, 0.0, u0 + 0.06, 0.13, 0.92, W, 0.006)
    P.box('auge', 0.04, 0.1, 0.0, 0.96, 0.3, 0.07, W, 0.006)
    P.box('barre', 0.04, 0.05, 0.66, 0.96, 0.15, 0.71, W, 0.006)
    P.box('barre_basse', 0.04, 0.12, 0.3, 0.96, 0.2, 0.34, W, 0.006)
    slots = [0.2 + k * 0.12 for k in range(6)]
    for u in slots:
        P.box('trou', u - 0.018, 0.149, 0.672, u + 0.018, 0.152, 0.704, M.black, 0.0)
    if not armes:
        for u in slots:   # la place des armes, plus claire dans la poussière de l'auge
            P.box('marque', u - 0.03, 0.14, 0.07, u + 0.03, 0.26, 0.072, M.dust, 0.0)
        P.rod('hampe_brisee', (0.2, 0.55, 0.02), (0.75, 0.75, 0.02), 0.014, M.oak)
        P.blob('fer', 0.78, 0.76, 0.02, 0.03, M.rust, seed=5, sz=0.5, su=1.8)
        P.blob('poussiere', 0.5, 0.5, 0.0, 0.3, M.dust, seed=seed, sz=0.06, su=1.4)
        return
    for k, u in enumerate(slots):
        if k in (1, 4):
            continue
        top = 1.0 + rnd.uniform(-0.04, 0.06)
        P.rod('pique', (u, 0.2, 0.07), (u + rnd.uniform(-0.01, 0.01), 0.1, top), 0.012, M.oak)
        x, y = P.xy(u, 0.1)
        cylinder('fer_pique', x, y, top, top + 0.1, 0.018, M.iron, 6, r1=0.0)
    for k, u in enumerate((0.35, 0.68)):   # épées, pointe dans l'auge, adossées
        P.plank('lame', (u, 0.22, 0.07), (u + 0.02, 0.16, 0.6), (1, 0, 0), 0.035, 0.008, M.iron)
        P.plank('garde', (u - 0.07, 0.16, 0.6), (u + 0.09, 0.16, 0.6), (0, 0, 1), 0.02, 0.02, M.iron)
        P.rod('poignee', (u + 0.02, 0.16, 0.6), (u + 0.025, 0.15, 0.72), 0.013, B.cuir)
    # l'écu du dauphin (écartelé : azur et or) posé contre l'auge
    fr = P.frame(0.5, 0.33, 0, 1)
    shield = [(-0.15, 0.36), (0.15, 0.36), (0.15, 0.16), (0.08, 0.06), (0.0, 0.02), (-0.08, 0.06), (-0.15, 0.16)]
    prism('ecu', fr, shield, 0.0, 0.03, B.azur)
    prism('quartier', fr, [(0.0, 0.36), (0.15, 0.36), (0.15, 0.2), (0.0, 0.2)], 0.03, 0.034, B.or_)
    prism('quartier', fr, [(-0.15, 0.2), (0.0, 0.2), (0.0, 0.02), (-0.08, 0.06), (-0.15, 0.16)], 0.03, 0.034, B.or_)
    prism('bordure', fr, [(-0.16, 0.37), (0.16, 0.37), (0.16, 0.345), (-0.16, 0.345)], 0.0, 0.036, M.iron)


def coffre_bois(M, ouvert=False, axe='x', seed=1):
    """Coffre de soldat : bois, ferrures, moraillon. Ouvert (antichambre) : couvercle forcé rabattu, serrure arrachée,
    vide. Fermé (salle des six) : un manteau roulé, un chapel de fer dessus."""
    B = mb()
    P = Pose('n' if axe == 'x' else 'o')
    W = B.bois
    P.box('caisse', 0.18, 0.3, 0.0, 0.82, 0.7, 0.3, W, 0.01)
    for u in (0.24, 0.76):
        P.box('ferrure', u - 0.02, 0.29, 0.0, u + 0.02, 0.71, 0.305, M.iron, 0.004)
    if ouvert:
        P.box('vide', 0.21, 0.33, 0.22, 0.79, 0.67, 0.302, M.black, 0.0)
        P.plank('couvercle', (0.18, 0.22, 0.51), (0.82, 0.22, 0.51), (0, -0.35, 1), 0.42, 0.04, W)
        P.box('moraillon', 0.47, 0.7, 0.08, 0.53, 0.72, 0.16, M.rust, 0.003)
        for i in range(4):
            P.blob('echarde', 0.3 + i * 0.14, 0.8, 0.0, 0.02, W, seed=i, sz=0.4, su=2.0)
        P.blob('chiffon', 0.62, 0.84, 0.0, 0.07, B.laine, seed=seed, sz=0.2, su=1.4)
        return
    P.box('couvercle', 0.17, 0.29, 0.3, 0.83, 0.71, 0.36, W, 0.012)
    P.box('serrure', 0.46, 0.7, 0.18, 0.54, 0.72, 0.28, M.iron, 0.003)
    if seed % 2:
        P.blob('manteau', 0.45, 0.5, 0.4, 0.2, B.azur, seed=seed, rough=0.15, su=1.4, sv=0.45, sz=0.25)
    else:
        P.blob('chapel', 0.4, 0.5, 0.36, 0.08, M.iron, seed=seed, rough=0.05, sz=0.7)
        x, y = P.xy(0.4, 0.5)
        cylinder('bord', x, y, 0.36, 0.375, 0.12, M.iron, 14)
    P.blob('poussiere', 0.5, 0.5, 0.36, 0.25, M.dust, seed=seed + 1, sz=0.03, su=1.2)


def lit(M, cote='o', seed=1):
    """Lit de pierre du dortoir : banquette basse, chevet de pierre, paillasse pourrie, couverture pliée ; au pied, un
    chapel de fer, une paire de bottes ou une écuelle."""
    B = mb()
    P = Pose(cote)
    P.box('banquette', 0.05, 0.06, 0.0, 0.95, 0.52, 0.26, M.stone)
    P.box('dessus', 0.03, 0.04, 0.26, 0.97, 0.54, 0.3, M.dress)
    P.box('chevet', 0.04, 0.06, 0.3, 0.16, 0.52, 0.37, M.dress)
    P.blob('paillasse', 0.56, 0.29, 0.3, 0.38, B.paille, seed=seed, rough=0.18, su=1.05, sv=0.55, sz=0.12)
    if seed % 3 != 2:
        P.box('couverture', 0.72, 0.08, 0.33, 0.92, 0.5, 0.38, B.laine, 0.015)
    else:
        P.blob('couverture', 0.6, 0.62, 0.0, 0.16, B.laine, seed=seed + 5, rough=0.2, su=1.5, sz=0.25)
    if seed % 3 == 0:
        P.blob('chapel', 0.2, 0.74, 0.0, 0.08, M.iron, seed=seed, rough=0.05, sz=0.7)
        x, y = P.xy(0.2, 0.74)
        cylinder('bord', x, y, 0.0, 0.015, 0.12, M.iron, 14)
    elif seed % 3 == 1:
        for u in (0.72, 0.84):
            P.box('botte', u, 0.62, 0.0, u + 0.07, 0.82, 0.04, B.cuir, 0.01)
            P.box('tige', u, 0.62, 0.0, u + 0.07, 0.7, 0.18, B.cuir, 0.01)
    else:
        x, y = P.xy(0.3, 0.74)
        cylinder('ecuelle', x, y, 0.0, 0.04, 0.04, B.bois, 10, r1=0.06)


def banniere(M, seed=0):
    """Bannière du dauphin en lambeaux, pendue à une tringle de fer : écartelé d'azur et d'or, déchirée, trouée,
    tachée de suie."""
    B = mb()
    block(M, seed=16 + seed)
    for o, u, n in faces():
        fr = frame(o, u, n)
        rod('tringle', fr(-0.36, 1.12, 0.06), fr(0.36, 1.12, 0.06), 0.012, M.iron)
        for a in (-0.3, 0.3):
            rod('crochet', fr(a, 1.12, 0.0), fr(a, 1.12, 0.06), 0.008, M.iron)
        bot = [(0.3, 0.52), (0.22, 0.36), (0.15, 0.5), (0.07, 0.3), (0.0, 0.44), (-0.08, 0.28), (-0.15, 0.48), (-0.23, 0.38), (-0.3, 0.55)]
        prism('drap', fr, [(-0.3, 1.1), (0.3, 1.1)] + bot, 0.05, 0.06, B.azur)
        prism('or', fr, [(0.0, 1.09), (0.29, 1.09), (0.29, 0.8), (0.0, 0.8)], 0.06, 0.063, B.or_)
        prism('or', fr, [(-0.29, 0.8), (0.0, 0.8), (0.0, 0.5), (-0.08, 0.32), (-0.15, 0.5), (-0.23, 0.4), (-0.29, 0.56)], 0.06, 0.063, B.or_)
        for (a, v) in ((-0.2, 1.0), (-0.1, 0.92), (-0.2, 0.86), (0.18, 0.66), (0.1, 0.58)):   # fleurs de lys
            x, y, z = fr(a, v, 0.065)
            L.blob('lys', x, y, z, 0.018, B.or_, seed=int(a * 100), rough=0.2)
        for (a, v) in ((0.14, 0.95), (-0.15, 0.66)):   # dauphins
            x, y, z = fr(a, v, 0.066)
            along = (1.6, 0.5) if u[0] else (0.5, 1.6)
            L.blob('dauphin', x, y, z, 0.04, B.azur, seed=int(v * 100), rough=0.1, sx=along[0], sy=along[1], sz=0.8)
        for (a, v, r) in ((-0.05, 0.75, 0.04), (0.2, 0.86, 0.03), (-0.22, 0.62, 0.035)):   # trous, la pierre au travers
            prism('trou', fr, [(a - r, v - r), (a + r, v - r * 0.6), (a + r * 0.7, v + r), (a - r * 0.8, v + r * 0.7)], 0.064, 0.066, M.joint)
        prism('suie', fr, [(-0.3, 1.1), (0.3, 1.1), (0.3, 0.96), (-0.3, 1.0)], 0.064, 0.066,
              E.mat_plain('suie_drap', (0.03, 0.03, 0.035), rough=1.0))


def etendard(M):
    """L'étendard du dauphin, planté dans un socle de pierre au coin du dortoir : hampe, traverse, pennon écartelé
    en lambeaux, fer de lance."""
    B = mb()
    box('socle', 0.3, 0.3, 0.0, 0.7, 0.7, 0.14, M.stone, 0.012)
    cylinder('hampe', 0.5, 0.5, 0.14, 1.3, 0.02, M.oak, 8)
    cylinder('fer', 0.5, 0.5, 1.3, 1.42, 0.025, M.iron, 6, r1=0.0)
    rod('traverse', (0.24, 0.52, 1.22), (0.76, 0.52, 1.22), 0.012, M.iron)
    fr = frame((0.5, 0.53, 0.0), (1, 0), (0, 1))
    prism('pennon', fr, [(-0.24, 1.2), (0.24, 1.2), (0.24, 0.72), (0.15, 0.6), (0.08, 0.74), (0.0, 0.56), (-0.08, 0.7), (-0.16, 0.6), (-0.24, 0.74)],
          0.0, 0.01, B.azur)
    prism('or', fr, [(0.0, 1.19), (0.23, 1.19), (0.23, 0.95), (0.0, 0.95)], 0.01, 0.013, B.or_)
    prism('or', fr, [(-0.23, 0.95), (0.0, 0.95), (0.0, 0.58), (-0.08, 0.7), (-0.16, 0.6), (-0.23, 0.74)], 0.01, 0.013, B.or_)
    prism('trou', fr, [(0.06, 0.82), (0.12, 0.84), (0.1, 0.9), (0.05, 0.88)], 0.013, 0.015, M.black)
    for i in range(3):
        L.blob('cendre', 0.3 + i * 0.2, 0.78, 0.0, 0.07, M.ash, seed=i, sz=0.15)


# --- salles resserrées (9 décembre 2026) : ce qui manquait pour des salles denses
def lutrin(M):
    """Lutrin de chêne (narthex : le registre des morts ; chapelle : l'antiphonaire noyé) : pied à trois griffes, fût
    tourné, pupitre incliné vers le sud ; le grand livre ouvert, ses pages gondolées, un signet rouge, un moignon de
    cierge éteint sur le rebord, la poussière."""
    B = mb()
    for k in range(3):
        a = k * math.tau / 3 + 0.5
        rod('griffe', (0.5 + math.cos(a) * 0.2, 0.5 + math.sin(a) * 0.2, 0.0), (0.5, 0.5, 0.12), 0.022, M.oak)
    cylinder('fut', 0.5, 0.5, 0.1, 0.62, 0.035, M.oak, 10)
    cylinder('noeud', 0.5, 0.5, 0.36, 0.42, 0.05, M.oak, 10)
    # pupitre incliné : plus haut au nord (y petit), il présente le livre vers le sud
    plank('pupitre', (0.27, 0.36, 0.78), (0.73, 0.36, 0.78), (0, 1, -0.6), 0.34, 0.03, M.oak)
    plank('rebord', (0.27, 0.64, 0.62), (0.73, 0.64, 0.62), (0, 0, 1), 0.04, 0.03, M.oak)
    # le livre ouvert : deux pages bombées, le dos, la tranche
    for side, (u0, u1) in (('g', (0.29, 0.5)), ('d', (0.5, 0.71))):
        plank('page_' + side, (u0, 0.37, 0.81), (u1, 0.37, 0.81 + (0.012 if side == 'g' else 0.008)), (0, 1, -0.6), 0.3, 0.022, M.linen)
    plank('dos', (0.495, 0.37, 0.8), (0.505, 0.37, 0.8), (0, 1, -0.6), 0.31, 0.04, B.cuir)
    plank('couverture', (0.27, 0.37, 0.795), (0.73, 0.37, 0.795), (0, 1, -0.6), 0.32, 0.008, B.cuir)
    for i in range(6):   # lignes d'écriture : les noms des morts
        for side, u0 in (('g', 0.31), ('d', 0.52)):
            plank(f'ligne_{side}{i}', (u0, 0.41 + i * 0.035, 0.785 - i * 0.021 + 0.034), (u0 + 0.15, 0.41 + i * 0.035, 0.785 - i * 0.021 + 0.034),
                  (0, 1, -0.6), 0.006, 0.002, M.black)
    rod('signet', (0.5, 0.52, 0.72), (0.51, 0.66, 0.52), 0.006, B.pourpre)
    cylinder('moignon', 0.68, 0.65, 0.635, 0.68, 0.016, M.wax, 8)
    L.blob('poussiere', 0.5, 0.5, 0.0, 0.24, M.dust, seed=5, sz=0.05)


def brasero(M):
    """Brasero de fer sur trépied, presque mort : braises rougeoyantes sous la cendre (la flamme est celle du jeu),
    cendre répandue au pied, un os calciné, la pince à feu appuyée."""
    braise = E.mat_plain('braise', (0.25, 0.04, 0.01), rough=0.9, emis=(1.0, 0.22, 0.04), strength=5.0, noise=0.7)
    for k in range(3):
        a = k * math.tau / 3 + 0.3
        rod('pied', (0.5 + math.cos(a) * 0.27, 0.5 + math.sin(a) * 0.27, 0.0), (0.5 + math.cos(a) * 0.15, 0.5 + math.sin(a) * 0.15, 0.48), 0.018, M.iron)
        L.blob('griffe', 0.5 + math.cos(a) * 0.27, 0.5 + math.sin(a) * 0.27, 0.0, 0.03, M.iron, seed=k, sz=0.5)
    cylinder('anneau', 0.5, 0.5, 0.3, 0.32, 0.2, M.iron, 16)
    cylinder('vasque', 0.5, 0.5, 0.44, 0.6, 0.12, M.iron, 16, r1=0.26)
    cylinder('levre', 0.5, 0.5, 0.6, 0.62, 0.27, M.rust, 16)
    cylinder('creux', 0.5, 0.5, 0.58, 0.605, 0.235, M.black, 16)
    rnd = random.Random(7)
    L.blob('lit_de_cendre', 0.5, 0.5, 0.59, 0.21, M.ash, seed=2, rough=0.35, sz=0.18)
    for i in range(9):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0.0, 0.15)
        L.blob('braise', 0.5 + math.cos(a) * r, 0.5 + math.sin(a) * r, 0.62, rnd.uniform(0.03, 0.05), braise, seed=10 + i, rough=0.4, sz=0.6)
    L.blob('cendre_sol', 0.56, 0.62, 0.0, 0.2, M.ash, seed=4, rough=0.35, sz=0.12)
    bone(M, (0.25, 0.74, 0.012), (0.42, 0.8, 0.02), 0.018, M.black)
    rod('pince', (0.82, 0.38, 0.0), (0.68, 0.46, 0.55), 0.01, M.iron)
    rod('pince2', (0.84, 0.42, 0.0), (0.69, 0.48, 0.55), 0.01, M.iron)


def cranes_pile(M):
    """Pyramide de crânes de l'ossuaire, montée par les frères sur un socle de fémurs : quatre lits de crânes, face au
    sud, et la poussière d'os au pied."""
    rnd = random.Random(3)
    box('socle', 0.12, 0.12, 0.0, 0.88, 0.88, 0.05, M.dress, 0.01)
    for i in range(7):   # lit de fémurs, en travers
        y = 0.17 + i * 0.11
        bone(M, (0.14, y, 0.075), (0.86, y + rnd.uniform(-0.02, 0.02), 0.075), 0.026, M.bone_old if i % 2 else M.bone)
    z = 0.15
    for n, r in ((4, 0.075), (3, 0.075), (2, 0.072), (1, 0.07)):
        step = 0.17
        o = 0.5 - step * (n - 1) / 2
        for a in range(n):
            for b in range(n):
                skull(M, (o + a * step + rnd.uniform(-0.01, 0.01), o + b * step + rnd.uniform(-0.01, 0.01), z), r,
                      facing=(0.3, 1) if (a + b) % 3 else (0, 1), mat=M.bone_old if (a * 3 + b) % 4 == 0 else None)
        z += 0.125
    L.blob('poussiere', 0.5, 0.5, 0.0, 0.46, M.dust, seed=8, sz=0.04)


def caisses(M):
    """Caisses de vivres des six, empilées contre le mur : deux en bas, une de travers dessus, l'une éventrée (paille
    pourrie, un pain de munition noirci)."""
    B = mb()
    W = B.bois

    def caisse(name, x0, y0, z0, x1, y1, z1, rompue=False):
        box(name, x0, y0, z0, x1, y1, z1, W, 0.008)
        for zz in (z0 + 0.03, z1 - 0.03):   # cerclage de planches
            box(name + '_latte', x0 - 0.004, y0 - 0.004, zz - 0.015, x1 + 0.004, y1 + 0.004, zz + 0.015, B.noye, 0.003)
        box(name + '_coin', x1 - 0.03, y1 - 0.03, z0, x1 + 0.004, y1 + 0.004, z1, M.iron, 0.002)
        if rompue:
            box(name + '_trou', x0 + 0.04, y1 - 0.004, z0 + 0.06, x1 - 0.05, y1 + 0.002, z1 - 0.06, M.black, 0.0)
    caisse('bas_o', 0.12, 0.14, 0.0, 0.5, 0.52, 0.34)
    caisse('bas_e', 0.52, 0.16, 0.0, 0.88, 0.5, 0.3, rompue=True)
    caisse('haut', 0.2, 0.2, 0.34, 0.6, 0.48, 0.6)
    L.blob('paille', 0.7, 0.62, 0.0, 0.14, B.paille, seed=4, rough=0.5, sz=0.25, sx=1.4)
    L.blob('pain', 0.62, 0.7, 0.02, 0.06, M.black, seed=6, rough=0.2, sz=0.6)
    plank('planche_tombee', (0.2, 0.72, 0.012), (0.48, 0.84, 0.012), (0, 0, 1), 0.06, 0.018, W)


# --- sols jonchés
def debris(M, seed):
    """Sol jonché : gravats tombés de la voûte, planches cassées, ferraille, poussière."""
    rnd = random.Random(seed)
    sol(M, seed + 20)
    for i in range(9):
        L.blob('gravat', rnd.uniform(0.12, 0.88), rnd.uniform(0.12, 0.88), 0.01, rnd.uniform(0.02, 0.05), M.stone,
               seed=rnd.randint(0, 999), rough=0.4, sz=0.7)
    for i in range(2):
        flat('planche', rnd.uniform(0.3, 0.7), rnd.uniform(0.3, 0.7), 0.0, 0.025, rnd.uniform(0.3, 0.5), 0.07,
             rnd.uniform(0, math.pi), mb().bois)
    L.blob('ferraille', rnd.uniform(0.3, 0.7), rnd.uniform(0.3, 0.7), 0.01, 0.03, M.rust, seed=seed, sz=0.4, sx=2.0)
    dust(M, rnd, 3)


def trainee(M, sens='s', seed=1):
    """Traces dans la poussière : deux sillons traînés (des corps qu'on a tirés vers la salle des six) et des pas."""
    rnd = random.Random(seed)
    sol(M, seed + 30)
    for i in range(4):
        L.blob('poussiere', rnd.uniform(0.15, 0.85), rnd.uniform(0.15, 0.85), 0.0, rnd.uniform(0.22, 0.32), M.dust,
               seed=rnd.randint(0, 999), rough=0.3, sz=0.05)
    dx, dy = (0, 1) if sens == 's' else (1, 0)
    tx, ty = -dy, dx
    for off in (-0.1, 0.1):
        p0 = (0.5 - dx * 0.55 + tx * off, 0.5 - dy * 0.55 + ty * off)
        p1 = (0.5 + dx * 0.55 + tx * off, 0.5 + dy * 0.55 + ty * off)
        segment('sillon', p0, p1, 0.045, 0.021, B_TRACE(M), 0.001)
    for k in range(3):
        f = 0.2 + k * 0.3
        for s in (-0.28, 0.28):
            cx, cy = 0.5 + dx * (f - 0.5) + tx * s, 0.5 + dy * (f - 0.5) + ty * s
            L.blob('pas', cx, cy, 0.018, 0.03, M.joint, seed=k, rough=0.1, sx=1.0 if dx else 0.7, sy=1.0 if dy else 0.7, sz=0.05)


def B_TRACE(M):
    return mb().trace


def armes_sol(M, seed=1):
    """Sol du dortoir : cendre, une épée tombée, une pique brisée, un écu du dauphin couché, un chapel cabossé."""
    rnd = random.Random(seed)
    cendre(M, 220 + seed)
    B = mb()
    a = rnd.uniform(0, math.pi)
    cx, cy = 0.4, 0.45
    flat('lame', cx, cy, 0.01, 0.022, 0.42, 0.035, a, M.iron)
    gx, gy = cx + math.cos(a) * 0.21, cy + math.sin(a) * 0.21
    flat('garde', gx, gy, 0.01, 0.03, 0.14, 0.02, a + math.pi / 2, M.iron)
    rod('poignee', (gx, gy, 0.022), (gx + math.cos(a) * 0.09, gy + math.sin(a) * 0.09, 0.022), 0.012, B.cuir)
    if seed % 2:
        rod('pique', (0.12, 0.85, 0.02), (0.6, 0.88, 0.02), 0.012, M.oak)
        cylinder('ecu', 0.72, 0.66, 0.0, 0.03, 0.13, B.azur, 16)
        flat('quartier', 0.76, 0.62, 0.03, 0.033, 0.12, 0.12, 0.3, B.or_, 0.0)
        flat('quartier', 0.68, 0.7, 0.03, 0.033, 0.11, 0.11, 0.3, B.or_, 0.0)
    else:
        L.blob('chapel', 0.72, 0.7, 0.0, 0.08, M.iron, seed=seed, rough=0.15, sz=0.55)
        cylinder('bord', 0.72, 0.7, 0.0, 0.015, 0.115, M.iron, 14)
        rod('pique', (0.65, 0.12, 0.02), (0.88, 0.5, 0.02), 0.012, M.oak)


def W(fn, *a, **k):
    return lambda M: fn(M, *a, **k)


ALL = {
    # sols
    **{('crypte_sol' + ('' if i == 0 else f'.{i}')): W(sol, 100 + i) for i in range(6)},
    **{('crypte_cendre' + ('' if i == 0 else f'.{i}')): W(cendre, 200 + i) for i in range(3)},
    'crypte_pas_s': W(cendre, 210, pas=(0, 1)), 'crypte_pas_o': W(cendre, 211, pas=(-1, 0)),
    **{('crypte_sol_os' + ('' if i == 0 else f'.{i}')): W(sol_os, 300 + i) for i in range(4)},
    **{('crypte_tombale' + ('' if i == 0 else f'.{i}')): W(tombale, 400 + i) for i in range(4)},
    **{('crypte_eau' + ('' if i == 0 else f'.{i}')): W(eau, 500 + i) for i in range(4)},
    **{('crypte_brut' + ('' if i == 0 else f'.{i}')): W(brut, 600 + i) for i in range(4)},
    # murs
    'crypte_mur': W(mur, 1), 'crypte_mur.1': mur_pilastre, 'crypte_mur.2': mur_epitaphe, 'crypte_mur.3': mur_ebreche,
    'crypte_mur.4': W(mur, 5),
    'crypte_mur_noye': mur_noye, 'crypte_mur_noye.1': W(mur_noye, pil=True),
    'crypte_roche': roche, 'crypte_escalier': escalier,
    'crypte_mur_bas': mur_bas, 'crypte_mur_bas.1': W(mur_bas, 31), 'crypte_mur_bas_noye': W(mur_bas, 32, noye=True),
    'crypte_niche': mur_niche, 'crypte_soupirail': mur_soupirail, 'crypte_torche': mur_torche,
    'crypte_ossuaire': ossuaire, 'crypte_ossuaire.1': ossuaire_femurs, 'crypte_ossuaire.2': ossuaire_croix,
    'crypte_ossuaire_niche': ossuaire_niche,
    # isolés
    'crypte_os': W(pile_os, 1), 'crypte_os.1': W(pile_os, 2),
    'crypte_pilier': pilier, 'crypte_pilier_noye': W(pilier, noye=True),
    # tombes
    'crypte_tombeau': tombeau, 'crypte_tombeau.1': W(tombeau, crosse=True), 'crypte_tombeau_helier': tombeau_helier,
    'crypte_linceul': linceul, 'crypte_linceul.1': W(linceul, tache=True),
    'crypte_linceul_sergent': linceul_sergent, 'crypte_linceul_vide': linceul_vide, 'crypte_herse': herse,
    # objets
    'crypte_cierges': W(cierges_sol, 1), 'crypte_cierges.1': W(cierges_sol, 2), 'crypte_cierge_pascal': cierge_pascal,
    'crypte_grille': grille, 'crypte_grille_levee': W(grille, levee=True),
    'lore_petite_caisse': petite_caisse, 'lore_gisant_masse': gisant_masse, 'lore_gisant_masse_lu': W(gisant_masse, lu=True),
    'lore_cloche_crypte': eclat, 'lore_cloche_crypte_lu': W(eclat, lu=True),
    # mobilier (lot 9) : sols jonchés, puis objets posés (bloquants pour la plupart, voir CRYPTE_DRESSING)
    **{('crypte_cendre_tas' + ('' if i == 0 else f'.{i}')): W(cendre_tas, 230 + i) for i in range(3)},
    **{('crypte_os_eboulis' + ('' if i == 0 else f'.{i}')): W(os_eboulis, 310 + i) for i in range(3)},
    'crypte_croix_tombee': croix_tombee, 'crypte_chandelier_tombe': chandelier_tombe,
    **{('crypte_debris' + ('' if i == 0 else f'.{i}')): W(debris, 700 + i) for i in range(2)},
    'crypte_trainee_s': W(trainee, 's', 1), 'crypte_trainee_s.1': W(trainee, 's', 2), 'crypte_trainee_e': W(trainee, 'e', 3),
    'crypte_armes_sol': W(armes_sol, 1), 'crypte_armes_sol.1': W(armes_sol, 2),
    'crypte_benitier': benitier, 'crypte_exvoto': exvoto,
    'crypte_banc_n': W(banc_pierre, 'n', 1), 'crypte_banc_n.1': W(banc_pierre, 'n', 2),
    'crypte_banc_o': W(banc_pierre, 'o', 3), 'crypte_banc_o.1': W(banc_pierre, 'o', 4), 'crypte_banc_s': W(banc_pierre, 's', 5),
    'crypte_os_mur_n': W(os_mur, 'n', 1), 'crypte_os_mur_n.1': W(os_mur, 'n', 2),
    'crypte_os_mur_o': W(os_mur, 'o', 3), 'crypte_os_mur_o.1': W(os_mur, 'o', 4),
    'crypte_muret_x': W(muret_cranes, 'x'), 'crypte_muret_y': W(muret_cranes, 'y'),
    'crypte_femurs': W(femurs, 'x'), 'crypte_femurs.1': W(femurs, 'y'),
    'crypte_autel_o': W(autel, 'o'), 'crypte_autel_e': W(autel, 'e'), 'crypte_retable': retable,
    'crypte_statue_tombee': statue_tombee, 'crypte_banc_renverse': W(banc_renverse, 1), 'crypte_banc_renverse.1': W(banc_renverse, 2),
    'crypte_enfeu': W(enfeu, 0), 'crypte_enfeu.1': W(enfeu, 1), 'crypte_plaques': plaques,
    'crypte_gisant': W(gisant_sol, 0), 'crypte_gisant.1': W(gisant_sol, 1),
    'crypte_ratelier_vide': W(ratelier, 'n', False, 1), 'crypte_ratelier_vide_o': W(ratelier, 'o', False, 2),
    'crypte_ratelier_n': W(ratelier, 'n', True, 3), 'crypte_ratelier_o': W(ratelier, 'o', True, 4),
    'crypte_coffre_force': W(coffre_bois, True), 'crypte_coffre': W(coffre_bois, False, 'x', 1), 'crypte_coffre.1': W(coffre_bois, False, 'y', 2),
    'crypte_lit_o': W(lit, 'o', 1), 'crypte_lit_o.1': W(lit, 'o', 2), 'crypte_lit_o.2': W(lit, 'o', 3),
    'crypte_lit_s': W(lit, 's', 4), 'crypte_lit_s.1': W(lit, 's', 5), 'crypte_lit_s.2': W(lit, 's', 6),
    'crypte_lit_e': W(lit, 'e', 7), 'crypte_lit_e.1': W(lit, 'e', 8),
    'crypte_banniere': W(banniere, 0), 'crypte_etendard': etendard,
    'crypte_lutrin': lutrin, 'crypte_brasero': brasero, 'crypte_cranes_pile': cranes_pile, 'crypte_caisses': caisses,
}
FLOOR = ('crypte_sol', 'crypte_cendre', 'crypte_pas_', 'crypte_tombale', 'crypte_eau', 'crypte_brut', 'crypte_os_eboulis',
         'crypte_croix_tombee', 'crypte_chandelier_tombe', 'crypte_debris', 'crypte_trainee', 'crypte_armes_sol')
FULL = ('crypte_mur', 'crypte_mur_bas', 'crypte_ossuaire', 'crypte_roche', 'crypte_escalier', 'crypte_niche', 'crypte_soupirail', 'crypte_torche',
        'crypte_exvoto', 'crypte_enfeu', 'crypte_plaques', 'crypte_banniere')


def is_floor(key):
    return key.split('.')[0].startswith(FLOOR)


def render_prop(key, samples):
    L.reset()
    L.add_moonlight()
    M = Mats()
    mark = set(L.bpy.data.objects.keys())
    ALL[key](M)
    objs = [o for o in L.bpy.data.objects if o.name not in mark and not o.hide_render]
    floor = is_floor(key)
    pts = [(0, 0, 0), (1, 1, 0)] + ([(0, 2, 0)] if key.startswith('crypte_grille') else [])
    left, top, W_, H = L.frame_for(objs, margin=2 if floor else 4, shadows=not floor, extra_pts=pts)
    cam, pl = L.camera_for(left, top, W_, H)
    path = os.path.join(PROPS, key + '.png')
    if floor:
        L.do_render(path, W_, H, samples, quant=False)
    else:
        sol = L.shadow_catcher(0, 0, 1, 1, 4)
        L.do_render(path, W_, H, samples, quant=False)
        if not key.split('.')[0].startswith(FULL):   # ombre de contact (les murs pleins couvrent leur case)
            tmp = path + '.ombre.png'
            L.render_shadow(tmp, W_, H, sol, objs)
            contact_shadow(path, tmp)
            os.remove(tmp)
    m = {'ox': round(-pl['left'], 2), 'oy': round(16 - pl['top'], 2)}
    trim(path, (m['ox'], m['oy']) if floor else None)
    L.quantize(path)
    if key in WEIGHTS:
        m['poids'] = WEIGHTS[key]
    return m


def trim(path, centre=None):
    """Alpha résiduel (bords, ombre lunaire hors de la case) remis à zéro. Un sol (centre = point au sol de la case
    dans l'image) est découpé au losange de sa case, à peine élargi pour couvrir la jointure, et rendu opaque."""
    from PIL import Image
    im = Image.open(path).convert('RGBA')
    if centre is None:
        im.putalpha(im.getchannel('A').point(lambda v: 0 if v < 8 else v))
    else:
        cx, cy = centre
        a = Image.new('L', im.size, 0)
        px = a.load()
        for y in range(im.height):
            for x in range(im.width):
                if abs(x + 0.5 - cx) / 32.6 + abs(y + 0.5 - cy) / 16.3 <= 1.0:
                    px[x, y] = 255
        im.putalpha(a)
    im.save(path)


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = L.SAMPLES
    if '--samples' in args:
        i = args.index('--samples')
        samples = int(args[i + 1])
        del args[i:i + 2]
    keys = []
    for a in args or list(ALL):
        keys += [k for k in ALL if k.startswith(a[:-1])] if a.endswith('*') else [a]
    mp = os.path.join(PROPS, 'meta.json')
    meta = json.load(open(mp)) if os.path.exists(mp) else {}
    for k in keys:
        meta[k] = render_prop(k, samples)
        print('OK', k, meta[k], flush=True)
    with open(mp, 'w') as f:
        json.dump(meta, f, indent=1)
        f.write('\n')
