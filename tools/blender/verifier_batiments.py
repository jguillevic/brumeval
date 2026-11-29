"""Planche contact + contrôle d'emprise des rendus de bâtiments.

Usage :  /home/user/blender-venv/bin/python tools/blender/verifier_batiments.py <dossier_sortie>
Pour chaque image, dessine (sur une copie sur fond gris) les losanges des cases de l'emprise
(d'après meta.json et shared/map.js), la case de la porte et les cases des meubles.
"""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'client', 'assets', 'prerendu', 'batiments')


def iso(x, y):
    return ((x - y) * 32, (x + y) * 16)


def diamond(d, x, y, left, top, color, width=1):
    pts = [iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)]
    pts = [(u - left, v - top) for u, v in pts]
    d.polygon(pts, outline=color, width=width)


def main(out):
    os.makedirs(out, exist_ok=True)
    js = ("import('./shared/map.js').then(m=>console.log(JSON.stringify(m.BUILDINGS,"
          "(k,v)=>v instanceof Map?[...v.values()]:v)))")
    B = {b['id']: b for b in json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))}
    tiles = []
    total = 0
    for bid in sorted(os.listdir(SRC)):
        d = os.path.join(SRC, bid)
        if not os.path.isdir(d) or bid.startswith('_'):
            continue
        meta = json.load(open(os.path.join(d, 'meta.json')))
        b = B[bid]
        for kind in ('exterieur', 'interieur'):
            if kind not in meta:
                continue
            p = os.path.join(d, kind + '.png')
            total += os.path.getsize(p)
            im = Image.open(p).convert('RGBA')
            m = meta[kind]
            bg = Image.new('RGBA', im.size, (70, 75, 70, 255))
            bg.alpha_composite(im)
            plain = bg.copy()
            dr = ImageDraw.Draw(bg)
            for t in b['tiles']:
                diamond(dr, t['x'], t['y'], m['left'], m['top'], (0, 255, 255, 255))
            if b.get('door'):
                diamond(dr, b['door']['x'], b['door']['y'], m['left'], m['top'], (255, 0, 255, 255), 2)
            for f in b['furniture']:
                diamond(dr, f['x'], f['y'], m['left'], m['top'], (255, 255, 0, 255), 1)
            bg.save(os.path.join(out, f'debug_{bid}_{kind}.png'))
            tiles.append((f'{bid} / {kind} ({os.path.getsize(p) // 1024} Ko)', plain, bg))
    # props
    pd = os.path.join(SRC, '_props')
    if os.path.isdir(pd):
        meta = json.load(open(os.path.join(pd, 'meta.json')))
        for k, o in meta.items():
            p = os.path.join(pd, k + '.png')
            total += os.path.getsize(p)
            im = Image.open(p).convert('RGBA')
            sc = 3
            big = Image.new('RGBA', im.size, (70, 75, 70, 255))
            big.alpha_composite(im)
            dbg = big.copy()
            dr = ImageDraw.Draw(dbg)
            ox, oy = o['ox'], o['oy']
            pts = [(ox, oy - 32), (ox + 32, oy - 16), (ox, oy), (ox - 32, oy - 16)]
            dr.polygon(pts, outline=(0, 255, 255, 255))
            dr.ellipse((ox - 2, oy - 2, ox + 2, oy + 2), fill=(255, 0, 255, 255))
            big = big.resize((im.width * sc, im.height * sc), Image.NEAREST)
            dbg = dbg.resize((im.width * sc, im.height * sc), Image.NEAREST)
            tiles.append((f'prop {k} ({os.path.getsize(p) // 1024} Ko)', big, dbg))
    # planche : deux colonnes (image nette | contrôle)
    colw = max(t[1].width for t in tiles)
    H = sum(t[1].height + 24 for t in tiles)
    sheet = Image.new('RGB', (colw * 2 + 30, H), (25, 25, 28))
    dr = ImageDraw.Draw(sheet)
    y = 0
    for name, a, b2 in tiles:
        dr.text((6, y + 4), name, fill=(230, 230, 230))
        sheet.paste(a.convert('RGB'), (0, y + 20))
        sheet.paste(b2.convert('RGB'), (colw + 30, y + 20))
        y += a.height + 24
    sheet.save(os.path.join(out, 'planche_batiments.png'))
    print('total', total, 'octets')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '/tmp/maisons')
