#!/usr/bin/env python3
"""Allège les rendus des bâtiments en mémoire graphique, sans perte visible.

Usage : python3 -I scripts/batiments-alleger.py client/assets/prerendu/batiments [dossier ...]

- Façade (exterieur.png) et intérieur (interieur.png) : rognés à leur partie visible (les grands bords transparents
  coûtent autant que l'image en mémoire graphique). Image identique au pixel près ; meta.json : le cadre de la vue
  (left, top, width, height, pixels du monde) devient celui de la partie gardée, avec `rogne: true`.
- Ombre portée (ombre.png) : rognée de même, puis stockée en demi-résolution. Une ombre est du noir
  semi-transparent aux bords flous : agrandie ×2 à l'affichage, elle ne change presque pas à l'œil. meta.json :
  cadre rogné (pleine résolution) et `echelle` (0.5) ; le client (shadowImage) agrandit l'image d'autant.

Le client place tout d'après ces cadres (viewRect dans client/prerendu-batiments.js) : bandes de façade, masque
d'obscurité de l'intérieur, silhouettes. À relancer après chaque nouveau rendu de bâtiment (tools/blender/*.py
écrivent des images et des cadres complets) : les vues déjà traitées sont laissées telles quelles.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image

SCALE = 0.5
MARGIN = 2  # pixels (pleine résolution) gardés autour de la partie visible, pour le flou du bord


def crop_view(d, meta, kind):
    """Rogne une vue (exterieur, interieur) à sa partie visible. Renvoie (pixels avant, après) ou None."""
    m = meta.get(kind)
    png = d / f'{kind}.png'
    if not m or not png.exists() or m.get('rogne'):
        return None
    src = Image.open(png)
    assert src.size == (m['width'], m['height']), f'{png} : {src.size} au lieu de {(m["width"], m["height"])}'
    bb = src.convert('RGBA').getchannel('A').getbbox()
    if not bb:
        return None
    out = src.crop(bb)
    params = {'optimize': True}
    for k in ('transparency', 'icc_profile'):
        if k in src.info:
            params[k] = src.info[k]
    out.save(png, **params)
    meta[kind] = {**m, 'left': m['left'] + bb[0], 'top': m['top'] + bb[1], 'width': out.width, 'height': out.height, 'rogne': True}
    return src.width * src.height, out.width * out.height


def shadow(d, meta):
    """Ombre rognée et réduite de moitié. Renvoie (pixels avant, après) ou None."""
    m = meta.get('ombre')
    png = d / 'ombre.png'
    if not m or not png.exists() or 'echelle' in m:
        return None
    src = Image.open(png)
    assert src.size == (m['width'], m['height']), f'{png} : {src.size} au lieu de {(m["width"], m["height"])}'
    rgba = src.convert('RGBA')
    bb = rgba.getchannel('A').getbbox()
    if not bb:
        return None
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
    meta['ombre'] = {'left': m['left'] + x0, 'top': m['top'] + y0, 'width': w, 'height': h, 'echelle': SCALE}
    return src.width * src.height, out.width * out.height


def main():
    root = Path(sys.argv[1])
    dirs = [root / n for n in sys.argv[2:]] or sorted(p for p in root.iterdir() if p.is_dir() and not p.name.startswith('_'))
    tot = {k: [0, 0] for k in ('exterieur', 'interieur', 'ombre')}
    for d in dirs:
        meta_path = d / 'meta.json'
        if not meta_path.exists():
            continue
        meta = json.loads(meta_path.read_text())
        done = []
        for kind in tot:
            r = shadow(d, meta) if kind == 'ombre' else crop_view(d, meta, kind)
            if r:
                tot[kind][0] += r[0]
                tot[kind][1] += r[1]
                done.append(f'{kind} {r[1] / r[0]:.0%}')
        if done:
            meta_path.write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n')
            print(f'{d.name} : {", ".join(done)}')
    for kind, (b, a) in tot.items():
        if b:
            print(f'mémoire graphique, {kind} : {b * 4 / 1e6:.1f} Mo -> {a * 4 / 1e6:.1f} Mo')


if __name__ == '__main__':
    main()
