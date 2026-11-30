"""Accessoires du village (puits, tombes, brasero), rendus pré-rendus.

Usage :  /home/user/blender-venv/bin/python tools/blender/accessoires.py [clé ...] [--samples N]
Chaque accessoire est modélisé sur la case (0, 0). Sortie : client/assets/prerendu/batiments/_props/<clé>.png
et _props/meta.json {"<clé>": {"ox", "oy"}} : origine en pixels = point des pieds, posé au centre de la case
(iso(0,5, 0,5) dans le repère de la case). Pas d'ombre portée au sol (elle passerait sur les voisins),
seulement une légère ombre de contact sous l'objet.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maisons_lib as L  # noqa: E402
from maisons_lib import box, beam, cylinder, poly, point_light  # noqa: E402

PROPS = os.path.join(L.OUT, '_props')


def tombstone_mat(name, base=(0.36, 0.35, 0.32)):
    return L.mat_stone(name, base, 1.0, 0.55, mortar=tuple(c * 0.9 for c in base))


def puits(M):
    cx, cy = 0.5, 0.5
    st = L.mat_stone('margelle', (0.31, 0.30, 0.27), 5.0, 0.5)
    cylinder('puits_mur', cx, cy, 0, 0.55, 0.43, st, 24)
    cylinder('margelle', cx, cy, 0.55, 0.62, 0.46, M['ashlar'], 24)
    cylinder('eau_noire', cx, cy, 0.4, 0.625, 0.33, L.mat_flat('fond', (0.01, 0.012, 0.015), 0.2), 24)
    for sx in (-1, 1):
        x = cx + sx * 0.4
        box('poteau', x - 0.05, cy - 0.05, 0.3, x + 0.05, cy + 0.05, 1.75, M['wood'], 0.012)
        beam('jambe', (x, cy - 0.3, 0.55), (x, cy - 0.03, 1.1), 0.05, 0.05, (sx, 0, 0), M['wood'])
    cylinder('treuil', cy, 1.3, cx - 0.45, cx + 0.45, 0.055, M['wood2'], 12, axis='x')
    beam('manivelle', (cx + 0.47, cy, 1.3), (cx + 0.47, cy + 0.18, 1.18), 0.035, 0.03, (1, 0, 0), M['iron'])
    beam('poignee', (cx + 0.5, cy + 0.18, 1.18), (cx + 0.62, cy + 0.18, 1.18), 0.03, 0.03, (0, 1, 0), M['iron'])
    rope = L.mat_flat('corde', (0.35, 0.28, 0.17), 0.9)
    box('corde', cx - 0.012, cy - 0.012, 0.92, cx + 0.012, cy + 0.012, 1.25, rope, 0)
    cylinder('seau', cx, cy, 0.7, 0.92, 0.11, M['wood2'], 12, r1=0.13)
    cylinder('seau_cercle', cx, cy, 0.86, 0.89, 0.135, M['iron'], 12)
    # second seau posé sur la margelle
    cylinder('seau2', cx - 0.25, cy + 0.27, 0.62, 0.82, 0.1, M['wood2'], 12, r1=0.12)
    cylinder('seau2_eau', cx - 0.25, cy + 0.27, 0.78, 0.79, 0.11, M['water'], 12)
    roof = L.mat_roof('tuiles_puits', 'x', (0.28, 0.14, 0.08), (0.36, 0.19, 0.1), moss=0.6, scale=1.7)
    L.gable_roof('toit_puits', cx - 0.5, cy - 0.38, cx + 0.5, cy + 0.38, 1.75, 42, roof, axis='x', over=0.12,
                 over_gable=0.1, thick=0.06)
    box('panne', cx - 0.55, cy - 0.04, 1.7, cx + 0.55, cy + 0.04, 1.8, M['wood'], 0.01)


def grave_cross(M):
    st = tombstone_mat('croix_pierre')
    cx, cy = 0.5, 0.45
    _mound_obj('tertre', cx, cy + 0.05, 0.3, 0.4, 0.1, L.mat_flat('terre', (0.10, 0.085, 0.06)))
    box('socle', cx - 0.2, cy - 0.12, 0, cx + 0.2, cy + 0.12, 0.18, st, 0.03)
    box('fut', cx - 0.065, cy - 0.055, 0.18, cx + 0.065, cy + 0.055, 1.05, st, 0.02)
    box('bras', cx - 0.28, cy - 0.055, 0.7, cx + 0.28, cy + 0.055, 0.83, st, 0.02)


def grave_headstone(M):
    st = tombstone_mat('stele', (0.33, 0.33, 0.31))
    cx, cy = 0.5, 0.35
    _mound_obj('tertre', cx, cy + 0.32, 0.3, 0.42, 0.1, L.mat_flat('terre', (0.10, 0.085, 0.06)))
    box('stele', cx - 0.25, cy - 0.06, 0, cx + 0.25, cy + 0.06, 0.6, st, 0.025)
    cylinder('stele_haut', cx, 0.6, cy - 0.055, cy + 0.055, 0.25, st, 20, axis='y', smooth=False)
    # inscription effacée (creux sombres) et croix gravée
    dk = L.mat_flat('gravure', (0.08, 0.08, 0.075))
    box('croix_g', cx - 0.02, cy + 0.06, 0.45, cx + 0.02, cy + 0.065, 0.72, dk, 0)
    box('croix_g2', cx - 0.09, cy + 0.06, 0.6, cx + 0.09, cy + 0.065, 0.64, dk, 0)
    for k in range(3):
        box('ligne', cx - 0.16 + k * 0.02, cy + 0.06, 0.18 + k * 0.08, cx + 0.16 - k * 0.03, cy + 0.065, 0.2 + k * 0.08, dk, 0)


def grave_broken(M):
    st = tombstone_mat('stele_brisee', (0.30, 0.31, 0.29))
    cx, cy = 0.5, 0.35
    _mound_obj('tertre', cx, cy + 0.3, 0.32, 0.42, 0.12, L.mat_flat('terre', (0.09, 0.08, 0.055)))
    ob = box('stele', cx - 0.22, cy - 0.06, -0.1, cx + 0.22, cy + 0.06, 0.62, st, 0.03)
    ob.rotation_euler = (math.radians(-14), math.radians(9), 0)
    # éclat tombé au pied
    ob2 = box('eclat', cx + 0.08, cy + 0.25, 0, cx + 0.32, cy + 0.38, 0.08, st, 0.02)
    ob2.rotation_euler = (0, 0, math.radians(25))
    for k in range(4):
        box('herbe', cx - 0.3 + k * 0.17, cy + 0.08 + 0.07 * (k % 2), 0, cx - 0.28 + k * 0.17, cy + 0.1 + 0.07 * (k % 2), 0.12 + 0.05 * (k % 3),
            L.mat_flat('herbe_seche', (0.16, 0.15, 0.08)), 0)


def brasero(M):
    cx, cy = 0.5, 0.5
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        beam('pied', (cx + math.cos(a) * 0.3, cy + math.sin(a) * 0.3, 0), (cx + math.cos(a) * 0.1, cy + math.sin(a) * 0.1, 0.6),
             0.04, 0.04, (math.cos(a + 1.57), math.sin(a + 1.57), 0), M['iron'])
    cylinder('vasque', cx, cy, 0.55, 0.75, 0.14, M['iron'], 16, r1=0.28)
    cylinder('braises', cx, cy, 0.7, 0.74, 0.24, M['embers'], 16)
    # Pas de flamme ici : le jeu pose dessus la flamme animée (tools/blender/feu.py), à 0.75 de hauteur.


def _mound_obj(name, cx, cy, rx, ry, h, mat, n=14):
    """Tertre de terre bombé."""
    verts = [(cx, cy, h)]
    for i in range(n):
        a = 2 * math.pi * i / n
        verts.append((cx + math.cos(a) * rx * 0.6, cy + math.sin(a) * ry * 0.6, h * 0.7))
    for i in range(n):
        a = 2 * math.pi * i / n
        verts.append((cx + math.cos(a) * rx, cy + math.sin(a) * ry, -0.01))
    faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    faces += [(1 + i, 1 + n + i, 1 + n + (i + 1) % n, 1 + (i + 1) % n) for i in range(n)]
    return poly(name, verts, faces, mat, smooth=True)


# Clés du jeu : variantes '<clé>.1', '<clé>.2'… tirées au hasard par case (client/prerendu-batiments.js).
ALL = {'puits': puits, 'grave': grave_cross, 'grave.1': grave_headstone, 'grave.2': grave_broken, 'brasero': brasero}
CONTACT = 0.35  # opacité de l'ombre de contact (l'ombre portée au sol n'est pas gardée)


def render_prop(key, samples):
    L.reset()
    L.add_moonlight()
    M = L.default_mats()
    mark = set(L.bpy.data.objects.keys())
    ALL[key](M)
    objs = [o for o in L.bpy.data.objects if o.name not in mark]
    # Cadrage inchangé (il prévoit la place de l'ombre portée) : les ancres ox/oy restent les mêmes.
    left, top, W, H = L.frame_for(objs, margin=4, extra_pts=[(0, 0, 0), (1, 1, 0)])
    cam, pl = L.camera_for(left, top, W, H)
    sol = L.shadow_catcher(0, 0, 1, 1, 4)
    sol.hide_render = key == 'brasero'  # le feu éclairerait le sol (carré visible)
    path = os.path.join(PROPS, key + '.png')
    L.do_render(path, W, H, samples, quant=False)
    # Ombre seulement au contact de l'objet : l'ombre portée, masquée près de la silhouette, glissée dessous.
    tmp = path + '.ombre.png'
    L.render_shadow(tmp, W, H, sol, objs)
    contact_shadow(path, tmp)
    os.remove(tmp)
    L.quantize(path)
    # (ox, oy) = point des pieds au centre de la case : iso(0,5, 0,5) = (0, 16) dans le repère de la case.
    return {'ox': round(-pl['left'], 2), 'oy': round(16 - pl['top'], 2)}


def contact_shadow(path, shadow_path, reach=3):
    from PIL import Image, ImageChops, ImageFilter
    im = Image.open(path).convert('RGBA')
    obj = im.split()[3]
    near = obj.point(lambda v: 255 if v > 40 else 0).filter(ImageFilter.MaxFilter(2 * reach + 1))
    near = near.filter(ImageFilter.GaussianBlur(reach / 2))
    sh = Image.open(shadow_path).convert('RGBA').split()[3]
    a = ImageChops.multiply(sh, near).point(lambda v: int(v * CONTACT + 0.5))
    out = Image.merge('RGBA', (Image.new('L', sh.size, 0),) * 3 + (a,))
    out.alpha_composite(im)
    out.save(path)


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
    os.makedirs(PROPS, exist_ok=True)
    with open(mp, 'w') as f:
        # les clés des autres scripts (décor du bourg : bourg_decor.py) sont gardées
        json.dump({**{k: meta[k] for k in ALL if k in meta}, **{k: v for k, v in meta.items() if k not in ALL}}, f, indent=1)
        f.write('\n')
