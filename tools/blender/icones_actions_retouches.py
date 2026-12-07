"""Icônes de la barre d'action faites sans Blender, par retouche d'un rendu maître existant (Pillow seul).

Usage :  py tools/blender/icones_actions_retouches.py      (puis l'atlas est reconstruit, sans bpy)

- arme_spirituelle (lot 9, équilibrage des classes) : la masse de frère du sac (tools/blender/icones/masse.png),
  couchée en diagonale, repeinte en lumière pâle et dorée (la flamme de la Veille) avec un halo, comme les sorts.
  À refaire en vraie scène (masse spectrale, contours flous) au prochain passage dans Blender.

L'atlas (client/assets/icones/actions.webp + actions.json) est reconstruit comme atlas() de icones_actions.py, qu'on
ne peut pas importer sans bpy : mêmes paramètres (6 colonnes, marge 2, qualité 84).
"""
import json
import os

from PIL import Image, ImageChops, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(HERE, 'icones_actions')
OUT = os.path.join(ROOT, 'client', 'assets', 'icones')
T = 128


def arme_spirituelle():
    m = Image.open(os.path.join(HERE, 'icones', 'masse.png')).convert('RGBA')
    m = m.crop(m.getbbox()).rotate(-45, resample=Image.BICUBIC, expand=True)
    k = (T * 0.86) / max(m.size)
    m = m.resize((round(m.width * k), round(m.height * k)), Image.LANCZOS)
    # Repeinte : la luminance du rendu, éclaircie, teinte or pâle ; l'alpha d'origine, un peu translucide.
    r, g, b, a = m.split()
    lum = Image.merge('RGB', (r, g, b)).convert('L').point(lambda v: min(255, 150 + v * 1.6))
    teinte = Image.merge('RGB', (lum.point(lambda v: v), lum.point(lambda v: round(v * 0.92)), lum.point(lambda v: round(v * 0.68))))
    corps = Image.merge('RGBA', (*teinte.split(), a.point(lambda v: round(v * 0.92))))
    im = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    pos = ((T - m.width) // 2, (T - m.height) // 2)
    im.alpha_composite(corps, pos)
    # Halo : le flou de la silhouette, or chaud, derrière.
    sil = Image.new('L', (T, T), 0)
    sil.paste(a, pos)
    halo_a = sil.filter(ImageFilter.GaussianBlur(7)).point(lambda v: min(255, round(v * 1.5)))
    halo = Image.merge('RGBA', (Image.new('L', (T, T), 255), Image.new('L', (T, T), 214), Image.new('L', (T, T), 120), halo_a))
    fond = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    fond.alpha_composite(halo)
    fond.alpha_composite(im)
    # Rien hors du carré transparent : l'alpha final reste celui de l'union.
    fond.putalpha(ImageChops.lighter(fond.getchannel('A'), sil))
    fond.save(os.path.join(SRC, 'arme_spirituelle.png'))


def atlas(colonnes=6, pad=2, qualite=84):
    ims = {f[:-4]: Image.open(os.path.join(SRC, f)).convert('RGBA') for f in sorted(os.listdir(SRC))
           if f.endswith('.png') and f != 'planche.png' and not f.endswith('.brut.png')}
    cadres = {}
    for i, k in enumerate(sorted(ims)):
        cadres[k] = [pad + (i % colonnes) * (T + pad), pad + (i // colonnes) * (T + pad), T, T]
    W = pad + min(colonnes, len(ims)) * (T + pad)
    H = pad + ((len(ims) + colonnes - 1) // colonnes) * (T + pad)
    at = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for k, (x, y, _, _) in cadres.items():
        at.alpha_composite(ims[k], (x, y))
    path = os.path.join(OUT, 'actions.webp')
    at.save(path, 'WEBP', quality=qualite, method=6, alpha_quality=85)
    with open(os.path.join(OUT, 'actions.json'), 'w') as f:
        json.dump({'taille': [W, H], 'cadres': cadres}, f, separators=(',', ':'))
        f.write('\n')
    print(f'atlas {W}×{H}, {len(cadres)} icônes, {os.path.getsize(path)} octets', flush=True)


if __name__ == '__main__':
    arme_spirituelle()
    atlas()
