#!/usr/bin/env python3
"""Resserre les planches « prérendues » des personnages : chaque pose est recadrée sur ses pixels visibles,
puis les poses sont rangées serré (étagères) au lieu d'une grille de cases toutes à la taille de la plus grande.

Usage : python3 -I scripts/prerendu-serrer.py client/assets/prerendu [clé ...]

Une planche en grille (8 lignes de directions × 16 colonnes de poses, cases de meta[clé].w × meta[clé].h)
devient une image serrée ; meta[clé].frames reçoit, pour chaque pose (ligne × 16 + colonne), le rectangle
[x, y, l, h] dans l'image serrée et le décalage [dx, dy] du recadrage dans la case d'origine.
Le client (client/prerendu.js) en fait des cadres Phaser « rognés » : l'affichage est identique à la grille
(même taille de case, même origine), mais l'image pèse 2 à 3 fois moins en mémoire graphique.

À relancer après chaque nouvelle planche (scripts/prerendu-atlas.py, tools/blender/personnages_flare.py,
tools/blender/loup.py écrivent des grilles) : les clés qui ont déjà `frames` sont laissées telles quelles.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image

COLS, ROWS = 16, 8
PAD = 2  # pixels transparents entre deux poses : pas de bavure au filtrage linéaire


def pack(sizes, width):
    """Étagères : poses triées par hauteur décroissante, rangées de gauche à droite. Renvoie (positions, hauteur)."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    pos = [None] * len(sizes)
    x = y = shelf = 0
    for i in order:
        w, h = sizes[i]
        if x and x + w > width:
            x, y, shelf = 0, y + shelf + PAD, 0
        pos[i] = (x, y)
        x += w + PAD
        shelf = max(shelf, h)
    return pos, y + shelf


def tighten(path, m):
    src = Image.open(path)
    cw, ch = m['w'], m['h']
    assert src.size == (cw * COLS, ch * ROWS), f'{path.name} : {src.size} au lieu de {(cw * COLS, ch * ROWS)}'
    alpha = src.convert('RGBA').getchannel('A')
    boxes, sizes = [], []
    for i in range(COLS * ROWS):
        cx, cy = (i % COLS) * cw, (i // COLS) * ch
        bb = alpha.crop((cx, cy, cx + cw, cy + ch)).getbbox() or (0, 0, 1, 1)  # pose vide : un pixel transparent
        boxes.append((cx, cy, bb))
        sizes.append((bb[2] - bb[0], bb[3] - bb[1]))
    # Largeur qui donne la plus petite image (en essayant autour de la racine de l'aire totale).
    area = sum((w + PAD) * (h + PAD) for w, h in sizes)
    widest = max(w for w, _ in sizes)
    best = None
    for k in range(80, 161, 4):
        width = max(widest, int(math.sqrt(area) * k / 100))
        pos, height = pack(sizes, width)
        used = max(p[0] + s[0] for p, s in zip(pos, sizes))
        if best is None or used * height < best[0]:
            best = (used * height, used, height, pos)
    _, W, H, pos = best
    out = Image.new(src.mode, (W, H))
    if src.mode == 'P':
        out.putpalette(src.getpalette())
        t = src.info.get('transparency')
        # Fond : l'index entièrement transparent de la palette.
        fill = t if isinstance(t, int) else (t.index(0) if isinstance(t, (bytes, bytearray)) and 0 in t else 0)
        out.paste(fill, (0, 0, W, H))
    frames = []
    for (cx, cy, bb), (w, h), (x, y) in zip(boxes, sizes, pos):
        out.paste(src.crop((cx + bb[0], cy + bb[1], cx + bb[2], cy + bb[3])), (x, y))
        frames.append([x, y, w, h, bb[0], bb[1]])
    params = {'optimize': True}
    if 'transparency' in src.info:
        params['transparency'] = src.info['transparency']
    out.save(path, **params)
    return frames, src.size, (W, H)


def main():
    out_dir = Path(sys.argv[1])
    meta_path = out_dir / 'meta.json'
    meta = json.loads(meta_path.read_text())
    keys = sys.argv[2:] or [k for k in meta if 'frames' not in meta[k]]
    before = after = 0
    for key in keys:
        if 'frames' in meta[key]:
            print(f'{key} : déjà serrée')
            continue
        frames, a, b = tighten(out_dir / f'{key}.png', meta[key])
        meta[key]['frames'] = frames
        before += a[0] * a[1]
        after += b[0] * b[1]
        print(f'{key} : {a[0]}×{a[1]} -> {b[0]}×{b[1]} ({b[0] * b[1] / (a[0] * a[1]):.0%})')
    if before:
        print(f'mémoire graphique : {before * 4 / 1e6:.1f} Mo -> {after * 4 / 1e6:.1f} Mo')
    # Une pose par ligne : le fichier reste lisible et les différences courtes.
    parts = []
    for key, m in meta.items():
        fields = [f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in m.items() if k != 'frames']
        if 'frames' in m:
            fields.append('  "frames": [\n' + ',\n'.join('   ' + json.dumps(f, separators=(',', ':')) for f in m['frames']) + '\n  ]')
        parts.append(f' {json.dumps(key)}: {{\n' + ',\n'.join(fields) + '\n }')
    text = '{\n' + ',\n'.join(parts) + '\n}'
    meta_path.write_text(text + '\n')


if __name__ == '__main__':
    main()
