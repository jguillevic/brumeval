"""Regroupe les objets isolés rendus dans Blender (client/assets/prerendu/batiments/_props/*.png) en un atlas unique :
client/assets/prerendu/batiments/_atlas/props.png + props.json.

Une centaine de petits fichiers (remparts, arbres, étals…) deviennent une seule requête et une seule texture.
Chaque image est rognée à sa partie visible ; le point au sol (ox, oy) est recalé en conséquence, l'affichage est
identique. À relancer après un nouveau rendu d'objet (le test test/atlas.test.js signale un atlas périmé) :
    python3 scripts/atlas-props.py
"""
import hashlib
import json
import os
import sys

from PIL import Image

SRC = 'client/assets/prerendu/batiments/_props'
OUT = 'client/assets/prerendu/batiments/_atlas'
WIDTH = 2048
PAD = 2  # marge entre les cadres : le filtrage et la compression WebP ne débordent pas sur le voisin


def source_digest(names):
    """Empreinte des sources (octets de meta.json et des PNG, dans l'ordre des noms), pour détecter un atlas périmé."""
    with open(os.path.join(SRC, 'meta.json'), 'rb') as f:
        h = hashlib.sha1(f.read())
    for n in names:
        with open(os.path.join(SRC, n + '.png'), 'rb') as f:
            h.update(n.encode())
            h.update(f.read())
    return h.hexdigest()


def main():
    with open(os.path.join(SRC, 'meta.json')) as f:
        meta = json.load(f)
    names = sorted(k for k in meta if os.path.exists(os.path.join(SRC, k + '.png')))
    items = []
    for k in names:
        im = Image.open(os.path.join(SRC, k + '.png')).convert('RGBA')
        bbox = im.getchannel('A').point(lambda a: 255 if a > 0 else 0).getbbox() or (0, 0, 1, 1)
        items.append((k, im.crop(bbox), bbox))
    # Rangement par étagères, les plus hauts d'abord.
    order = sorted(items, key=lambda t: (-t[1].height, t[0]))
    x = y = shelf = 0
    places = {}
    for k, im, bbox in order:
        if x + im.width > WIDTH:
            x, y, shelf = 0, y + shelf + PAD, 0
        places[k] = (x, y)
        x += im.width + PAD
        shelf = max(shelf, im.height)
    height = y + shelf
    atlas = Image.new('RGBA', (WIDTH, height), (0, 0, 0, 0))
    frames = {}
    for k, im, bbox in items:
        px, py = places[k]
        atlas.paste(im, (px, py))
        m = dict(meta[k])
        m.update({'x': px, 'y': py, 'w': im.width, 'h': im.height, 'ox': m['ox'] - bbox[0], 'oy': m['oy'] - bbox[1]})
        frames[k] = m
    os.makedirs(OUT, exist_ok=True)
    atlas.save(os.path.join(OUT, 'props.png'), optimize=True)
    with open(os.path.join(OUT, 'props.json'), 'w') as f:
        json.dump({'source': source_digest(names), 'w': WIDTH, 'h': height, 'frames': frames}, f, indent=1, sort_keys=True)
    print(f'{OUT}/props.png : {len(frames)} objets, {WIDTH}×{height}')


if __name__ == '__main__':
    sys.exit(main())
