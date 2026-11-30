"""Contrôle des modèles du bourg (bourg.py) et du décor (bourg_decor.py) : surcouches et planches contact.

Usage :  /home/user/blender-venv/bin/python tools/blender/verifier_bourg.py <dossier_sortie> [dossier_rendus]
- debug_<id>_<vue>.png : rendu sur gris moyen + losanges de l'emprise (cyan, d'après meta taille / left / top),
  case de porte (magenta), cases des meubles (jaune) ; ombre portée posée dessous.
- planche_modeles.png (extérieurs, intérieurs), planche_decor.png (objets ×2, case(s) en cyan, pied en magenta).
"""
import json
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'client', 'assets', 'prerendu', 'batiments')
GREY = (96, 98, 96, 255)


def iso(x, y):
    return ((x - y) * 32, (x + y) * 16)


def diamond(d, x, y, left, top, color, width=1):
    pts = [iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)]
    d.polygon([(u - left, v - top) for u, v in pts], outline=color, width=width)


def sheet(tiles, path, cols=3):
    if not tiles:
        return
    cw = max(t[1].width for t in tiles)
    rows = [tiles[i:i + cols] for i in range(0, len(tiles), cols)]
    H = sum(max(t[1].height for t in r) + 22 for r in rows)
    out = Image.new('RGB', (cw * cols + 10 * (cols - 1), H), (28, 28, 30))
    dr = ImageDraw.Draw(out)
    y = 0
    for r in rows:
        for i, (name, im) in enumerate(r):
            x = i * (cw + 10)
            dr.text((x + 4, y + 4), name, fill=(235, 235, 235))
            out.paste(im.convert('RGB'), (x, y + 20))
        y += max(t[1].height for t in r) + 22
    out.save(path)


def main(out, src):
    os.makedirs(out, exist_ok=True)
    plain, debug, total = [], [], 0
    for fid in sorted(os.listdir(src)):
        d = os.path.join(src, fid)
        mp = os.path.join(d, 'meta.json')
        if fid.startswith('_') or not os.path.isfile(mp):
            continue
        meta = json.load(open(mp))
        if 'modele' not in meta:
            continue
        w, h = meta['taille']
        for kind in ('exterieur', 'interieur'):
            if kind not in meta:
                continue
            p = os.path.join(d, kind + '.png')
            total += os.path.getsize(p)
            m = meta[kind]
            im = Image.open(p).convert('RGBA')
            bg = Image.new('RGBA', im.size, GREY)
            if kind == 'exterieur':
                sh = os.path.join(d, 'ombre.png')
                total += os.path.getsize(sh)
                bg.alpha_composite(Image.open(sh).convert('RGBA'))
            else:
                bg.alpha_composite(Image.new('RGBA', im.size, (0, 0, 0, 120)))
            bg.alpha_composite(im)
            plain.append((f'{fid} {kind} {os.path.getsize(p) // 1024} Ko', bg.copy()))
            dr = ImageDraw.Draw(bg)
            for y in range(h):
                for x in range(w):
                    diamond(dr, x, y, m['left'], m['top'], (0, 255, 255, 255))
            px, py = meta['porte']
            diamond(dr, px, py, m['left'], m['top'], (255, 0, 255, 255), 2)
            for f in meta.get('meubles', []):
                diamond(dr, f['x'], f['y'], m['left'], m['top'], (255, 230, 0, 255), 2)
            bg.save(os.path.join(out, f'debug_{fid}_{kind}.png'))
            debug.append((f'{fid} {kind}', bg))
    sheet(plain, os.path.join(out, 'planche_modeles.png'))
    sheet(debug, os.path.join(out, 'planche_modeles_debug.png'))
    # décor
    pd = os.path.join(src, '_props')
    props = []
    if os.path.isdir(pd):
        meta = json.load(open(os.path.join(pd, 'meta.json')))
        for k, o in meta.items():
            p = os.path.join(pd, k + '.png')
            total += os.path.getsize(p)
            im = Image.open(p).convert('RGBA')
            bg = Image.new('RGBA', im.size, GREY)
            bg.alpha_composite(im)
            dbg = bg.copy()
            dr = ImageDraw.Draw(dbg)
            ox, oy = o['ox'], o['oy']
            for cx, cy in o.get('cases', [[0, 0]]):
                left, top = -ox + 0, -oy + 16  # repère de la case (0, 0) : iso(0,5, 0,5) = (0, 16) -> (ox, oy)
                diamond(dr, cx, cy, left, top, (0, 255, 255, 255))
            dr.ellipse((ox - 2, oy - 2, ox + 2, oy + 2), fill=(255, 0, 255, 255))
            both = Image.new('RGBA', (im.width * 2 + 6, im.height), (28, 28, 30, 255))
            both.paste(bg, (0, 0))
            both.paste(dbg, (im.width + 6, 0))
            both = both.resize((both.width * 2, both.height * 2), Image.NEAREST)
            props.append((f'{k} {os.path.getsize(p) // 1024} Ko', both))
    sheet(props, os.path.join(out, 'planche_decor.png'), cols=4)
    print('total', total, 'octets')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '/tmp/bourg', sys.argv[2] if len(sys.argv) > 2 else SRC)
