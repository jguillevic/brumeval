#!/usr/bin/env python3
"""Ombres portées des bâtiments en demi-résolution : rognées à leur partie visible, puis réduites de moitié.

Usage : python3 -I scripts/ombres-reduire.py client/assets/prerendu/batiments [dossier ...]

Une ombre est du noir semi-transparent aux bords flous : stockée à 50 % puis agrandie ×2 à l'affichage, elle ne
change presque pas à l'œil, mais pèse 4 fois moins en mémoire graphique (et le rognage enlève en plus les grands
bords vides). meta.json : `ombre` reçoit le cadre rogné (left, top, width, height en pixels du monde, pleine
résolution) et `echelle` (0.5) ; le client (shadowImage, client/prerendu-batiments.js) agrandit l'image d'autant.

À relancer après chaque nouveau rendu de bâtiment (tools/blender/*.py écrivent des ombres pleine résolution) :
les dossiers dont l'ombre a déjà une `echelle` sont laissés tels quels.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image

SCALE = 0.5
MARGIN = 2  # pixels (pleine résolution) gardés autour de la partie visible, pour le flou du bord


def reduce(d):
    meta_path = d / 'meta.json'
    meta = json.loads(meta_path.read_text())
    m = meta.get('ombre')
    png = d / 'ombre.png'
    if not m or not png.exists():
        return None
    if 'echelle' in m:
        return 'déjà réduite'
    src = Image.open(png)
    assert src.size == (m['width'], m['height']), f'{png} : {src.size} au lieu de {(m["width"], m["height"])}'
    rgba = src.convert('RGBA')
    bb = rgba.getchannel('A').getbbox()
    if not bb:
        return 'vide'
    # Cadre aligné sur 2 pixels (la moitié tombe juste), élargi de la marge.
    x0, y0 = max(0, (bb[0] - MARGIN) // 2 * 2), max(0, (bb[1] - MARGIN) // 2 * 2)
    x1 = min(src.width, math.ceil((bb[2] + MARGIN) / 2) * 2)
    y1 = min(src.height, math.ceil((bb[3] + MARGIN) / 2) * 2)
    crop = rgba.crop((x0, y0, x1, y1))
    w, h = crop.size
    # Réduction en alpha prémultiplié (sinon la couleur des pixels transparents bave dans les bords).
    small = crop.resize((math.ceil(w * SCALE), math.ceil(h * SCALE)), Image.BOX, reducing_gap=None)
    out = small if src.mode == 'RGBA' else small.convert(src.mode)
    out.save(png, optimize=True)
    before, after = src.width * src.height, out.width * out.height
    meta['ombre'] = {'left': m['left'] + x0, 'top': m['top'] + y0, 'width': w, 'height': h, 'echelle': SCALE}
    meta_path.write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n')
    return before, after


def main():
    root = Path(sys.argv[1])
    dirs = [root / n for n in sys.argv[2:]] or sorted(p for p in root.iterdir() if p.is_dir() and not p.name.startswith('_'))
    tot_b = tot_a = 0
    for d in dirs:
        r = reduce(d)
        if isinstance(r, tuple):
            tot_b += r[0]
            tot_a += r[1]
            print(f'{d.name} : {r[1] / r[0]:.0%}')
        elif r:
            print(f'{d.name} : {r}')
    if tot_b:
        print(f'mémoire graphique des ombres : {tot_b * 4 / 1e6:.1f} Mo -> {tot_a * 4 / 1e6:.1f} Mo')


if __name__ == '__main__':
    main()
