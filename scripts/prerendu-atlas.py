#!/usr/bin/env python3
"""Fabrique les planches de sprites « prérendus » à partir des rendus 3D du projet Flare.

Usage : python3 -I scripts/prerendu-atlas.py <clone de flare-game> client/assets/prerendu

Le clone de https://github.com/flareteam/flare-game doit contenir mods/fantasycore et
mods/empyrean_campaign (images + animations). Pour chaque personnage on compose les
calques (avatar Flare), on réduit l'image et on range les poses dans une planche :
8 lignes (directions Flare 0..7) × 16 colonnes (4 attente, 8 course, 4 attaque).
Les planches sont quantifiées en 256 couleurs pour tenir dans la démo solo.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageEnhance

BRIGHT = 1.3
ANIMS = [('stance', 4), ('run', 8), ('swing', 4)]

# Hauteur visée en pixels écran (pieds -> sommet du crâne) pour chaque personnage.
CHARS = {
    'guerrier': {'avatar': 'male', 'height': 50, 'layers': {
        'head': 'chain_coif', 'chest': 'chain_cuirass', 'hands': 'chain_gloves', 'legs': 'chain_greaves',
        'feet': 'chain_boots', 'main': 'longsword', 'off': 'kite_shield'}},
    'magicien': {'avatar': 'male', 'height': 50, 'layers': {
        'head': 'mage_hood', 'chest': 'mage_vest', 'hands': 'mage_sleeves', 'legs': 'mage_skirt',
        'feet': 'mage_boots', 'main': 'staff'}},
    'clerc': {'avatar': 'female', 'height': 48, 'layers': {
        'head': 'head_long', 'chest': 'mage_vest_alt1', 'hands': 'mage_sleeves_alt1', 'legs': 'mage_skirt_alt1',
        'feet': 'leather_boots', 'main': 'mace', 'off': 'buckler'}},
    'gobelin': {'enemy': 'mods/fantasycore/animations/enemies/goblin.txt', 'height': 38},
    'squelette': {'enemy': 'mods/fantasycore/animations/enemies/skeleton.txt', 'height': 50},
    'zombie': {'enemy': 'mods/fantasycore/animations/enemies/zombie.txt', 'height': 50},
    'goule': {'enemy': 'mods/empyrean_campaign/animations/enemies/zombie_dark.txt', 'height': 56, 'bright': 1.8},
}


def parse_anim(path):
    """Renvoie (image, {anim: {(frame, dir): (x, y, w, h, ox, oy)}})."""
    image, anims, cur = None, {}, None
    for line in Path(path).read_text().splitlines():
        line = line.strip()
        if line.startswith('image='):
            image = line[6:]
        elif line.startswith('['):
            cur = line[1:-1]
            anims[cur] = {}
        elif line.startswith('frame=') and cur:
            v = [int(n) for n in line[6:].split(',')]
            anims[cur][(v[0], v[1])] = tuple(v[2:8])
    return image, anims


def frame(anims, a, f, d):
    """Pose f de l'animation a ; si l'animation Flare a moins de poses, on boucle."""
    n = 1 + max(k[0] for k in anims[a])
    return anims[a][(f % n, d)]


def layer_order(root):
    orders = []
    for line in (root / 'mods/fantasycore/engine/hero_layers.txt').read_text().splitlines():
        if line.startswith('layer='):
            orders.append(line[6:].split(',')[1:])
    return orders  # index = direction Flare


def sources(root, spec):
    """Liste de (slot, image PIL, anims) à superposer."""
    if 'enemy' in spec:
        mod = Path(spec['enemy']).parts[1]
        image, anims = parse_anim(root / spec['enemy'])
        return [('body', Image.open(root / 'mods' / mod / image).convert('RGBA'), anims)]
    out = []
    for slot, name in spec['layers'].items():
        anim_path = root / f"mods/fantasycore/animations/avatar/{spec['avatar']}/{name}.txt"
        image, anims = parse_anim(anim_path)
        out.append((slot, Image.open(root / 'mods/fantasycore' / image).convert('RGBA'), anims))
    return out


def build(root, key, spec, orders, out_dir):
    layers = sources(root, spec)
    frames = [(a, f) for a, n in ANIMS for f in range(n)]
    # Boîte englobante commune (pleine résolution) autour du point des pieds.
    L = T = R = B = 0
    for _, _, anims in layers:
        for a, f in frames:
            for d in range(8):
                x, y, w, h, ox, oy = frame(anims, a, f, d)
                L, T, R, B = max(L, ox), max(T, oy), max(R, w - ox), max(B, h - oy)
    # Échelle : hauteur d'attente (vue de face) ramenée à la hauteur visée.
    stance_h = max(anims['stance'][(0, d)][5] for _, _, anims in layers for d in range(8))
    s = spec['height'] / (stance_h * 0.92)  # ~8 % de marge transparente au-dessus du crâne
    cw, ch = math.ceil((L + R) * s), math.ceil((T + B) * s)
    sheet = Image.new('RGBA', (cw * len(frames), ch * 8))
    for d in range(8):
        for col, (a, f) in enumerate(frames):
            big = Image.new('RGBA', (L + R, T + B))
            order = orders[d] if len(layers) > 1 else ['body']
            for slot in order:
                for sl, img, anims in layers:
                    if sl != slot:
                        continue
                    x, y, w, h, ox, oy = frame(anims, a, f, d)
                    piece = img.crop((x, y, x + w, y + h))
                    big.alpha_composite(piece, (L - ox, T - oy))
            small = big.resize((cw, ch), Image.LANCZOS)
            sheet.alpha_composite(small, (col * cw, d * ch))
    # Éclaircit un peu : les rendus Flare sont prévus pour des décors plus clairs que Brumeval.
    rgb = ImageEnhance.Contrast(ImageEnhance.Brightness(sheet.convert('RGB')).enhance(spec.get('bright', BRIGHT))).enhance(1.08)
    sheet = Image.merge('RGBA', (*rgb.split(), sheet.getchannel('A')))
    q = sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    path = out_dir / f'{key}.png'
    q.save(path, optimize=True)
    return {'w': cw, 'h': ch, 'height': spec['height'], 'ox': round(L * s / cw, 4), 'oy': round(T * s / ch, 4)}


def main():
    root, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    orders = layer_order(root)
    only = sys.argv[3:] or list(CHARS)
    meta_path = out_dir / 'meta.json'
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    for key in only:
        meta[key] = build(root, key, CHARS[key], orders, out_dir)
        print(key, meta[key], (out_dir / f'{key}.png').stat().st_size // 1024, 'Ko')
    meta_path.write_text(json.dumps(meta, indent=1) + '\n')


if __name__ == '__main__':
    main()
