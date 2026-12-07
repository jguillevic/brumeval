"""Crypte du Glas : objets de décor rendus (murs, ossuaire, piliers, tombeaux, linceuls), carte `crypte`.

Usage :  ~/blender-venv/bin/python tools/blender/crypte.py [clé ...] [--samples N]
         puis  python3 scripts/atlas-props.py
Sortie : client/assets/prerendu/batiments/_props/<clé>.png + entrées de _props/meta.json (les autres clés sont gardées),
         {"ox", "oy"} = point au sol au centre de la case, "poids" pour les variantes plus fréquentes.

Chaque objet est modélisé sur la case (0, 0) et occupe la case entière quand c'est un mur : les blocs voisins se
raccordent en murs continus (comme les remparts). Même lumière que le reste du jeu (lune du haut-gauche) ; l'obscurité
de la crypte est posée par le jeu (shared/map.js : underground, cierges). Matériaux de l'église (eglise.py) : calcaire
appareillé, ici plus sombre et salpêtré. Le client (client/prerendu-decor.js, carte `crypte`) choisit :
  crypte_mur (+ .1 pilastre, .2 épitaphe, .3 ébréché)  murs ;
  crypte_ossuaire (+ .1)                                murs de l'ossuaire : niches de crânes, fémurs empilés ;
  crypte_os (+ .1)                                      piles d'os au milieu de l'ossuaire ;
  crypte_pilier                                         piliers isolés (chapelle basse) ;
  crypte_tombeau (+ .1)                                 tombeaux à gisant (caveau des abbés) ;
  crypte_linceul (+ .1)                                 linceuls sur leur banc de pierre (salle des six).
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maisons_lib as L  # noqa: E402
from maisons_lib import box, cylinder, poly  # noqa: E402
import eglise as E  # noqa: E402
from accessoires import contact_shadow  # noqa: E402

PROPS = os.path.join(L.OUT, '_props')
HW = 1.35          # hauteur des murs de la crypte (voûtes basses : le haut est arasé, on voit les salles)
WEIGHTS = {'crypte_mur': 4, 'crypte_mur.1': 2, 'crypte_ossuaire': 2}


class Mats:
    def __init__(self):
        self.stone = E.mat_stone('pierre_crypte', base=(0.22, 0.21, 0.19), block=(0.42, 0.2))
        self.dress = E.mat_stone('taille_crypte', base=(0.28, 0.27, 0.245), block=(0.6, 0.3))
        self.top = E.mat_plain('arase_crypte', (0.075, 0.07, 0.065), rough=1.0, noise=0.6)
        self.black = E.mat_plain('noir_crypte', (0.008, 0.008, 0.01), rough=1.0)
        self.bone = E.mat_plain('os', (0.50, 0.45, 0.36), rough=0.75, noise=0.5)
        self.cloth = E.mat_plain('linceul', (0.46, 0.44, 0.40), rough=0.95, noise=0.35)
        self.stain = E.mat_plain('tache', (0.20, 0.15, 0.11), rough=1.0, noise=0.5)
        self.iron = E.mat_plain('fer_crypte', (0.05, 0.05, 0.055), rough=0.5, metal=0.85, noise=0.4)
        self.dust = E.mat_plain('poussiere', (0.16, 0.15, 0.14), rough=1.0, noise=0.6)


# ---------------------------------------------------------------------------- éléments
def block(M, z1=HW, top=True):
    """Bloc de maçonnerie d'une case : socle saillant, appareil, arase sombre."""
    box('mur', 0.0, 0.0, 0.0, 1.0, 1.0, z1, M.stone, 0.0)
    box('plinthe', 0.0, 0.0, 0.0, 1.0, 1.0, 0.16, M.dress, 0.01)
    if top:
        box('arase', 0.0, 0.0, z1, 1.0, 1.0, z1 + 0.04, M.top, 0.0)


def faces():
    """Faces visibles d'un bloc : sud (+y, gauche de l'écran) et est (+x, droite) ; (origine, u, normale)."""
    return [((0.5, 1.0, 0.0), (1, 0), (0, 1)), ((1.0, 0.5, 0.0), (0, -1), (1, 0))]


def skull(M, p, r=0.055, facing=(0, 1)):
    x, y, z = p
    L.blob('crane', x, y, z, r, M.bone, seed=int(x * 97 + y * 31 + z * 13), rough=0.08, sz=0.95, sx=1.0, sy=1.05)
    fx, fy = facing
    tx, ty = -fy, fx
    for s in (-1, 1):   # orbites
        L.blob('orbite', x + fx * r * 0.8 + tx * s * r * 0.38, y + fy * r * 0.8 + ty * s * r * 0.38, z + r * 0.1, r * 0.24, M.black,
               seed=3, rough=0.05)
    L.blob('nez', x + fx * r * 0.9, y + fy * r * 0.9, z - r * 0.3, r * 0.13, M.black, seed=4, rough=0.05)


def bone(M, p0, p1, r=0.022):
    """Os long : fût et deux têtes."""
    (x0, y0, z0), (x1, y1, z1) = p0, p1
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    n = 6
    verts = []
    ln = math.sqrt(dx * dx + dy * dy + dz * dz)
    ux, uy, uz = dx / ln, dy / ln, dz / ln
    # deux vecteurs perpendiculaires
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
    poly('os', verts, fcs, M.bone, smooth=True)
    for (cx, cy, cz) in (p0, p1):
        L.blob('epiphyse', cx, cy, cz, r * 1.9, M.bone, seed=int(cx * 50 + cy * 70), rough=0.15, sx=1.0, sy=1.0, sz=0.8)


def niche(M, fr, a0, a1, v0, v1, depth=0.16):
    """Niche rectangulaire à arc surbaissé, creusée dans une face (fond noir, linteau en pierre de taille)."""
    prof = [(a0, v0), (a1, v0), (a1, v1), ((a0 + a1) / 2 + (a1 - a0) * 0.25, v1 + 0.05), ((a0 + a1) / 2 - (a1 - a0) * 0.25, v1 + 0.05), (a0, v1)]
    from mausolee import prism
    prism('niche_fond', fr, prof, 0.0, 0.006, M.black)   # fond sombre, objets posés devant
    prism('niche_appui', fr, [(a0 - 0.03, v0 - 0.05), (a1 + 0.03, v0 - 0.05), (a1 + 0.03, v0), (a0 - 0.03, v0)], 0.0, 0.13, M.dress)
    for a in (a0 - 0.035, a1 + 0.035):
        prism('niche_piedroit', fr, [(a - 0.03, v0), (a + 0.03, v0), (a + 0.03, v1 + 0.04), (a - 0.03, v1 + 0.04)], 0.0, 0.12, M.dress)


# ---------------------------------------------------------------------------- objets
def mur(M):
    block(M)


def mur_pilastre(M):
    """Retombée de voûte : pilastre engagé et départ de nervure sur chaque face visible."""
    block(M)
    from mausolee import prism, lancet
    for o, u, n in faces():
        fr = E_frame(o, u, n)
        prism('pilastre', fr, [(-0.11, 0.16), (0.11, 0.16), (0.11, HW - 0.25), (-0.11, HW - 0.25)], 0.0, 0.08, M.dress)
        prism('chapiteau', fr, [(-0.15, HW - 0.25), (0.15, HW - 0.25), (0.15, HW - 0.17), (-0.15, HW - 0.17)], 0.0, 0.11, M.dress)
        prism('nervure', fr, [(-0.15, HW - 0.17), (0.15, HW - 0.17), (0.1, HW), (-0.1, HW)], 0.0, 0.09, M.dress)
        # coulure de salpêtre sous le chapiteau
        prism('salpetre', fr, [(0.16, 0.5), (0.3, 0.45), (0.27, HW - 0.3), (0.18, HW - 0.28)], 0.0, 0.003,
              E.mat_plain('salpetre', (0.36, 0.36, 0.33), rough=1.0, noise=0.7))


def mur_epitaphe(M):
    """Dalle funéraire scellée dans le mur, croix gravée."""
    block(M)
    from mausolee import prism
    for o, u, n in faces():
        fr = E_frame(o, u, n)
        prism('dalle', fr, [(-0.27, 0.42), (0.27, 0.42), (0.27, 1.05), (-0.27, 1.05)], 0.0, 0.035, M.dress)
        prism('croix_v', fr, [(-0.02, 0.6), (0.02, 0.6), (0.02, 0.95), (-0.02, 0.95)], 0.03, 0.038, M.black)
        prism('croix_h', fr, [(-0.1, 0.84), (0.1, 0.84), (0.1, 0.875), (-0.1, 0.875)], 0.03, 0.038, M.black)
        for k in range(3):
            prism('ligne', fr, [(-0.18, 0.47 + k * 0.035), (0.18 - k * 0.05, 0.47 + k * 0.035), (0.18 - k * 0.05, 0.485 + k * 0.035),
                                (-0.18, 0.485 + k * 0.035)], 0.03, 0.037, M.black)


def mur_ebreche(M):
    """Mur dont le haut s'effrite : pierres tombées au pied."""
    block(M, z1=HW - 0.18)
    rnd = random.Random(5)
    for i in range(5):
        x0 = rnd.uniform(0.0, 0.7)
        box('pierre_haut', x0, rnd.uniform(0.0, 0.6), HW - 0.18, x0 + rnd.uniform(0.15, 0.3), 1.0 if i % 2 else 0.6, HW - 0.18 + rnd.uniform(0.06, 0.16),
            M.stone, 0.01)
    for i in range(4):
        L.blob('gravat', rnd.uniform(0.2, 0.95), 1.0 + rnd.uniform(0.01, 0.05) if i % 2 else rnd.uniform(0.2, 0.9), 0.04,
               rnd.uniform(0.05, 0.08), M.stone, seed=20 + i, sz=0.6)


def ossuaire(M):
    """Mur de l'ossuaire : deux rangées de niches, crânes alignés."""
    block(M)
    for o, u, n in faces():
        fr = E_frame(o, u, n)
        for v0 in (0.3, 0.78):
            niche(M, fr, -0.36, 0.36, v0, v0 + 0.32, depth=0.18)
            for k in range(4):
                a = -0.27 + k * 0.18
                skull(M, fr(a, v0 + 0.06, 0.06), 0.06, facing=n)


def ossuaire_femurs(M):
    """Fémurs empilés en travers (fagots), une rangée de crânes au milieu, comme dans les ossuaires."""
    block(M)
    rnd = random.Random(9)
    for o, u, n in faces():
        fr = E_frame(o, u, n)
        niche(M, fr, -0.4, 0.4, 0.22, 1.08, depth=0.22)
        for row in range(7):
            v = 0.28 + row * 0.055
            if row == 4:
                continue
            for j in range(3):
                a = -0.33 + j * 0.02 + rnd.uniform(-0.01, 0.01)
                bone(M, fr(-0.36, v, 0.03 + j * 0.03), fr(0.36, v + rnd.uniform(-0.01, 0.01), 0.03 + j * 0.03), 0.022)
        for k in range(5):
            skull(M, fr(-0.3 + k * 0.15, 0.28 + 4 * 0.055 + 0.02, 0.06), 0.055, facing=n)
        for row in range(4):
            v = 0.82 + row * 0.055
            bone(M, fr(-0.36, v, 0.05), fr(0.36, v, 0.05), 0.022)


def pile_os(M, seed=1):
    """Pile d'os au milieu de l'ossuaire (case bloquante) : crânes et os longs en tas."""
    rnd = random.Random(seed)
    L.blob('tas', 0.5, 0.5, 0.0, 0.4, M.dust, seed=seed, sz=0.55, sx=1.0, sy=1.0, rough=0.2)
    for i in range(40):
        ang = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0.0, 0.36)
        cx, cy = 0.5 + math.cos(ang) * rr, 0.5 + math.sin(ang) * rr
        z = 0.24 * (1 - rr / 0.42) + rnd.uniform(0.03, 0.12)
        b = rnd.uniform(0, math.pi)
        ln = rnd.uniform(0.18, 0.3)
        bone(M, (cx - math.cos(b) * ln / 2, cy - math.sin(b) * ln / 2, z), (cx + math.cos(b) * ln / 2, cy + math.sin(b) * ln / 2, z + rnd.uniform(-0.04, 0.06)), 0.02)
    for i in range(7):
        ang = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0.05, 0.32)
        cx, cy = 0.5 + math.cos(ang) * rr, 0.5 + math.sin(ang) * rr
        skull(M, (cx, cy, 0.26 * (1 - rr / 0.42) + 0.1), 0.058, facing=(0.7, 0.7) if i % 2 else (0, 1))


def pilier(M):
    """Pilier rond de la chapelle basse, base et chapiteau carrés, départs d'arcs."""
    box('base', 0.18, 0.18, 0.0, 0.82, 0.82, 0.18, M.dress, 0.015)
    cylinder('fut', 0.5, 0.5, 0.18, HW - 0.22, 0.23, M.stone, 20)
    box('tailloir', 0.16, 0.16, HW - 0.22, 0.84, 0.84, HW - 0.1, M.dress, 0.015)
    box('sommier', 0.2, 0.2, HW - 0.1, 0.8, 0.8, HW + 0.04, M.stone, 0.01)
    box('arase', 0.2, 0.2, HW + 0.04, 0.8, 0.8, HW + 0.07, M.top, 0.0)


def tombeau(M, crosse=False):
    """Tombeau d'abbé : coffre à arcatures, dalle moulurée, gisant mains jointes (crosse en option)."""
    x0, x1, y0, y1 = 0.1, 0.9, 0.24, 0.76
    box('coffre', x0, y0, 0.0, x1, y1, 0.5, M.dress, 0.015)
    box('dalle', x0 - 0.03, y0 - 0.03, 0.5, x1 + 0.03, y1 + 0.03, 0.58, M.stone, 0.015)
    from mausolee import prism, lancet
    for o, u, n, w in (((0.5, y1, 0.0), (1, 0), (0, 1), x1 - x0), ((x1, 0.5, 0.0), (0, -1), (1, 0), y1 - y0)):
        fr = E_frame(o, u, n)
        k = 3 if w > 0.6 else 2
        step = w / k
        for i in range(k):
            a = -w / 2 + step * (i + 0.5)
            prism('arcature', fr, [(aa + a, vv + 0.08) for aa, vv in lancet(step * 0.6, 0.16)], -0.03, 0.002, M.black)
    # gisant : tête vers l'ouest (x0), coussin, corps drapé, mains jointes, pieds
    g = E.mat_stone('gisant', base=(0.33, 0.32, 0.29), block=(2.0, 2.0))
    box('coussin', x0 + 0.04, 0.38, 0.58, x0 + 0.2, 0.62, 0.66, g, 0.03)
    L.blob('tete', x0 + 0.13, 0.5, 0.71, 0.065, g, seed=2, rough=0.05, sz=0.9)
    L.blob('corps', 0.53, 0.5, 0.6, 0.3, g, seed=3, rough=0.06, sx=1.15, sy=0.42, sz=0.28)
    L.blob('mains', 0.42, 0.5, 0.7, 0.04, g, seed=4, rough=0.05, sz=1.6)
    L.blob('pieds', x1 - 0.1, 0.5, 0.64, 0.06, g, seed=5, rough=0.05, sy=1.6)
    if crosse:
        from types import SimpleNamespace
        bone(SimpleNamespace(bone=g, black=M.black), (x0 + 0.25, 0.37, 0.66), (x1 - 0.12, 0.37, 0.64), 0.012)
        L.blob('crosse_volute', x0 + 0.24, 0.37, 0.68, 0.04, g, seed=6, sz=0.6)


def linceul(M, tache=False):
    """Corps sous un linceul, posé sur un banc de pierre (salle des six)."""
    x0, x1, y0, y1 = 0.12, 0.88, 0.28, 0.72
    box('banc', x0, y0, 0.0, x1, y1, 0.32, M.stone, 0.015)
    box('banc_dessus', x0 - 0.02, y0 - 0.02, 0.32, x1 + 0.02, y1 + 0.02, 0.38, M.dress, 0.012)
    L.blob('drap', 0.5, 0.5, 0.42, 0.36, M.cloth, seed=8, rough=0.08, sx=1.05, sy=0.5, sz=0.22)
    L.blob('drap_tete', x0 + 0.12, 0.5, 0.47, 0.08, M.cloth, seed=9, rough=0.05, sz=0.9)
    L.blob('drap_pieds', x1 - 0.1, 0.48, 0.47, 0.06, M.cloth, seed=10, rough=0.05, sy=1.5)
    for i, a in enumerate((0.3, 0.5, 0.7)):     # cordelettes
        box('lien', a - 0.012, 0.31, 0.38, a + 0.012, 0.69, 0.52 - abs(a - 0.5) * 0.2, M.iron if i == 1 else M.stain, 0.0)
    if tache:
        L.blob('tache', 0.42, 0.52, 0.5, 0.1, M.stain, seed=11, rough=0.2, sx=1.4, sz=0.15)
    L.blob('cendre', 0.85, 0.9, 0.0, 0.08, M.dust, seed=12, sz=0.3, sx=1.5)


def E_frame(o, u, n):
    from mausolee import frame
    return frame(o, u, n)


ALL = {
    'crypte_mur': mur, 'crypte_mur.1': mur_pilastre, 'crypte_mur.2': mur_epitaphe, 'crypte_mur.3': mur_ebreche,
    'crypte_ossuaire': ossuaire, 'crypte_ossuaire.1': ossuaire_femurs,
    'crypte_os': lambda M: pile_os(M, 1), 'crypte_os.1': lambda M: pile_os(M, 2),
    'crypte_pilier': pilier,
    'crypte_tombeau': tombeau, 'crypte_tombeau.1': lambda M: tombeau(M, crosse=True),
    'crypte_linceul': linceul, 'crypte_linceul.1': lambda M: linceul(M, tache=True),
}
FULL = {'crypte_mur', 'crypte_mur.1', 'crypte_mur.2', 'crypte_mur.3', 'crypte_ossuaire', 'crypte_ossuaire.1'}


def render_prop(key, samples):
    L.reset()
    L.add_moonlight()
    M = Mats()
    mark = set(L.bpy.data.objects.keys())
    ALL[key](M)
    objs = [o for o in L.bpy.data.objects if o.name not in mark]
    left, top, W, H = L.frame_for(objs, margin=4, extra_pts=[(0, 0, 0), (1, 1, 0)])
    cam, pl = L.camera_for(left, top, W, H)
    sol = L.shadow_catcher(0, 0, 1, 1, 4)
    path = os.path.join(PROPS, key + '.png')
    L.do_render(path, W, H, samples, quant=False)
    if key not in FULL:   # ombre de contact (les murs pleins couvrent leur case)
        tmp = path + '.ombre.png'
        L.render_shadow(tmp, W, H, sol, objs)
        contact_shadow(path, tmp)
        os.remove(tmp)
    trim(path)
    L.quantize(path)
    m = {'ox': round(-pl['left'], 2), 'oy': round(16 - pl['top'], 2)}
    if key in WEIGHTS:
        m['poids'] = WEIGHTS[key]
    return m


def trim(path):
    """Les murs pleins : rien sous le losange de la case (l'ombre portée de la lune passerait sur le sol voisin)."""
    from PIL import Image
    im = Image.open(path).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 0 if v < 8 else v)
    im.putalpha(a)
    im.save(path)


if __name__ == '__main__':
    args = sys.argv[1:]
    samples = L.SAMPLES
    if '--samples' in args:
        i = args.index('--samples')
        samples = int(args[i + 1])
        del args[i:i + 2]
    keys = args or list(ALL)
    mp = os.path.join(PROPS, 'meta.json')
    meta = json.load(open(mp)) if os.path.exists(mp) else {}
    for k in keys:
        meta[k] = render_prop(k, samples)
        print('OK', k, meta[k], flush=True)
    with open(mp, 'w') as f:
        json.dump(meta, f, indent=1)
        f.write('\n')
