"""Portraits de Brumeval tirés de Battle for Wesnoth (GPL v2 ou ultérieure).

Lit un clone de Wesnoth (data/core/images/portraits/, images 400 px à fond transparent), recadre chaque portrait
en buste 4:5 selon tools/portraits/cadrages.json, étalonne (sombre, désaturé, chaud, vignette, fond brun dégradé)
et écrit client/assets/portraits/<id>.webp (320×400), <id>.s.webp (96×96, visage) et index.json.

    python3 tools/portraits/wesnoth.py [--wesnoth <clone>] [--controle <planche.png>] [id ...]

Clone partiel (seulement les portraits et la licence) :
    git clone --filter=blob:none --no-checkout https://github.com/wesnoth/wesnoth <clone>
    git -C <clone> checkout 48d648ab92fa9f85cbd29c109b41475d7a58e01d -- data/core/images/portraits COPYING
--controle : planche des images sources avec le cadre du buste (rouge) et du visage (vert), pour régler cadrages.json.
Dépendances : Pillow et numpy.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'client', 'assets', 'portraits')
W, H = 320, 400
SMALL = 96
AUTHOR = 'Battle for Wesnoth (auteurs crédités dans le projet : data/core/about.cfg, https://www.wesnoth.org)'
LICENSE = 'GPL-2.0-or-later'
# Commit épinglé : dernier commit de Wesnoth ayant touché data/core/images/portraits avant la génération (30 novembre 2026).
WESNOTH_COMMIT = '48d648ab92fa9f85cbd29c109b41475d7a58e01d'
SOURCE = f'https://github.com/wesnoth/wesnoth/tree/{WESNOTH_COMMIT}/data/core/images/portraits'


def auto_frame(a):
    """Cadrage par défaut : haut de la silhouette, tête au tiers supérieur."""
    h, w = a.shape
    rows = np.where((a > 40).sum(1) > 6)[0]
    top = int(rows[0]) if len(rows) else 0
    band = a[top:top + int(0.12 * h)] > 40
    ys, xs = np.nonzero(band)
    hx = float(xs.mean()) if len(xs) else w / 2
    bw = 0.64 * w
    box = [hx - bw / 2, top - 0.05 * h, bw]
    face = [hx, top + 0.1 * h, 0.075 * w]
    return box, face


def background(w, h):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    v = yy / h
    top = np.array([42, 33, 26], np.float32) / 255
    bot = np.array([16, 12, 10], np.float32) / 255
    bg = top * (1 - v[..., None]) + bot * v[..., None]
    glow = np.exp(-(((xx - 0.5 * w) / (0.45 * w)) ** 2 + ((yy - 0.3 * h) / (0.35 * h)) ** 2))
    return bg + glow[..., None] * np.array([0.05, 0.035, 0.022], np.float32)


def grade(rgb):
    """Désaturation 0,62, un peu plus sombre, contraste +8 %, teinte chaude (R × 1,04, B × 0,9)."""
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    rgb = lum[..., None] + (rgb - lum[..., None]) * 0.62
    rgb = rgb * 0.92
    rgb = (rgb - 0.5) * 1.08 + 0.5
    rgb = rgb * np.array([1.04, 1.0, 0.9], np.float32)
    return np.clip(rgb, 0, 1)


def vignette(rgb):
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx / w - 0.5) / 0.6) ** 2 + ((yy / h - 0.42) / 0.7) ** 2)
    return rgb * np.clip(1.08 - 0.55 * d ** 2, 0.35, 1)[..., None]


def crop(src, box):
    """Découpe [x, y, largeur] (hauteur 1,25 × largeur), hors image = transparent."""
    x, y, bw = box
    bh = bw * 1.25
    return src.transform((W, H), Image.EXTENT, (x, y, x + bw, y + bh), Image.BICUBIC, fillcolor=(0, 0, 0, 0))


def render(src, box):
    im = np.asarray(crop(src, box), np.float32) / 255
    rgb, al = im[..., :3], im[..., 3:4]
    out = rgb * al + background(W, H) * (1 - al)
    out = vignette(grade(out))
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8))


def main():
    args = sys.argv[1:]
    wn = os.environ.get('WESNOTH', '/home/user/.cache/brumeval-wesnoth/wn')
    controle = None
    if '--wesnoth' in args:
        i = args.index('--wesnoth'); wn = args[i + 1]; del args[i:i + 2]
    if '--controle' in args:
        i = args.index('--controle'); controle = args[i + 1]; del args[i:i + 2]
    only = set(args)
    base = os.path.join(wn, 'data', 'core', 'images', 'portraits')
    cfg = json.load(open(os.path.join(HERE, 'cadrages.json'), encoding='utf-8'))
    os.makedirs(OUT, exist_ok=True)
    index, tiles = [], []
    for p in cfg['portraits']:
        src = Image.open(os.path.join(base, p['src'])).convert('RGBA')
        a = np.asarray(src)[..., 3]
        abox, aface = auto_frame(a)
        box = p.get('box', abox)
        face = p.get('face', aface)
        if not only or p['id'] in only:
            big = render(src, box)
            big.save(os.path.join(OUT, p['id'] + '.webp'), quality=84, method=6)
            # médaillon : carré autour du visage, dans l'image recadrée
            s = W / box[2]
            fx, fy, fr = (face[0] - box[0]) * s, (face[1] - box[1]) * s, face[2] * s * 2.3
            sq = (max(0, fx - fr), max(0, fy - fr), min(W, fx + fr), min(H, fy + fr))
            big.crop(tuple(int(round(v)) for v in sq)).resize((SMALL, SMALL), Image.LANCZOS).save(
                os.path.join(OUT, p['id'] + '.s.webp'), quality=84, method=6)
        s = W / box[2]
        e = {k: p[k] for k in ('id', 'name', 'species', 'gender', 'classes', 'npc') if k in p}
        e.update(file=p['id'] + '.webp', small=p['id'] + '.s.webp',
                 focus={'x': round((face[0] - box[0]) * s / W, 3), 'y': round((face[1] - box[1]) * s / H, 3),
                        'size': round(min(1, face[2] * s * 3.4 / W), 3)},
                 author=AUTHOR, license=LICENSE, source=f'{SOURCE}/{p["src"]}')
        index.append(e)
        if controle:
            t = src.copy()
            bg = Image.new('RGBA', t.size, (60, 55, 50, 255))
            t = Image.alpha_composite(bg, t)
            d = ImageDraw.Draw(t)
            d.rectangle([box[0], box[1], box[0] + box[2], box[1] + box[2] * 1.25], outline=(255, 60, 60), width=3)
            d.ellipse([face[0] - face[2], face[1] - face[2], face[0] + face[2], face[1] + face[2]], outline=(60, 255, 60), width=3)
            d.text((6, 6), p['id'], fill=(255, 255, 200))
            tiles.append(t.resize((240, int(240 * t.height / t.width))))
    doc = {
        'about': "Portraits du jeu (seule liste lue par le code). Générés par tools/portraits/wesnoth.py depuis Battle for Wesnoth "
                 "(GPL v2 ou ultérieure), commit " + WESNOTH_COMMIT + ". Images de taille quelconque : le code recadre le buste (4:5, object-fit) et le médaillon "
                 "(carré autour de focus). Champs : id, file, small (facultatif), name, species/gender/classes (portraits proposés "
                 "aux joueurs : ceux sans npc), npc (clé de shared/lore.js, villageois:<type>, monstre:<id>), focus {x, y, size} "
                 "en fractions de l'image, author, license, source.",
        'portraits': index,
    }
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write('\n')
    if controle and tiles:
        cols = 8
        th = max(t.height for t in tiles)
        sheet = Image.new('RGB', (cols * 240, ((len(tiles) + cols - 1) // cols) * th), (20, 18, 16))
        for k, t in enumerate(tiles):
            sheet.paste(t, ((k % cols) * 240, (k // cols) * th))
        sheet.save(controle)
    print(f'{len(index)} portraits -> {OUT}')


if __name__ == '__main__':
    main()
