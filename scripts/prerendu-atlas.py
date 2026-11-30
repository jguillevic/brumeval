#!/usr/bin/env python3
"""Fabrique les planches de sprites « prérendus » à partir des rendus 3D du projet Flare.

Usage : python3 -I scripts/prerendu-atlas.py <clone de flare-game> client/assets/prerendu

Le clone de https://github.com/flareteam/flare-game doit contenir mods/fantasycore et
mods/empyrean_campaign (images + animations). Pour chaque personnage on compose les
calques (avatar Flare), on réduit l'image et on range les poses dans une planche :
8 lignes (directions Flare 0..7) × 16 colonnes (4 attente, 8 course, 4 attaque).
Les planches sont quantifiées en 256 couleurs pour tenir dans la démo solo.

PNJ du village (clés « npc_<clé> ») : mêmes calques, mais chaque calque peut être recoloré
(teinte imposée ou décalée, saturation, valeur, éclaircissement vers le blanc) pour que chaque
habitant ait sa silhouette et ses couleurs. Un même emplacement peut recevoir plusieurs calques.
Exemple : python3 -I scripts/prerendu-atlas.py <flare-game> client/assets/prerendu npc_garin
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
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

# --- PNJ ----------------------------------------------------------------------------------------
# Calque : (emplacement, nom Flare, recoloration). Recoloration (toutes clés facultatives) :
#   hue : teinte imposée en degrés (colorisation), dh : décalage de teinte, s : facteur de saturation,
#   v : facteur de valeur, lift : mélange vers le blanc (0..1).
# Les pixels très sombres (ombre portée, contours) sont épargnés pour garder le modelé.
SKIN_PALE = {'s': 0.45, 'v': 1.0, 'lift': 0.08}
SKIN = {'s': 0.72, 'v': 0.9}  # les peaux Flare tirent sur l'orange une fois éclaircies
NPCS = {
    # Mère Aldegonde : longue robe à capuche presque blanche, peau blafarde, bâton de veille.
    'npc_aldegonde': {'avatar': 'female', 'height': 48, 'layers': [
        ('head', 'mage_hood', {'hue': 40, 's': 0.14, 'v': 1.3, 'lift': 0.22}),
        ('chest', 'mage_vest', {'hue': 40, 's': 0.14, 'v': 1.25, 'lift': 0.2}),
        ('hands', 'mage_sleeves', {'hue': 40, 's': 0.14, 'v': 1.25, 'lift': 0.2}),
        ('legs', 'mage_skirt', {'hue': 40, 's': 0.14, 'v': 1.2, 'lift': 0.18}),
        ('feet', 'mage_boots', {'hue': 30, 's': 0.25, 'v': 0.8}),
        ('main', 'staff', {'hue': 38, 's': 0.7, 'v': 1.05}),
    ]},
    # Garin : bras nus, gilet de cuir sombre (le tablier), braies et bottes de cuir, marteau de forge.
    'npc_garin': {'avatar': 'male', 'height': 51, 'layers': [
        ('head', 'head_bald', {'s': 0.6, 'v': 1.0}),
        ('chest', 'leather_chest', {'hue': 24, 's': 0.75, 'v': 1.35}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'cloth_pants', {'hue': 32, 's': 0.3, 'v': 1.4}),
        ('feet', 'leather_boots', {'hue': 22, 's': 0.5, 'v': 0.9}),
        ('main', 'smith_hammer', {}),
    ]},
    # Ysabeau : corsage rouge brun, longue jupe brune, bras nus, sans arme.
    'npc_ysabeau': {'avatar': 'female', 'height': 47, 'layers': [
        ('head', 'head_long', SKIN),
        ('chest', 'cloth_shirt', {'hue': 8, 's': 1.2, 'v': 0.8}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'mage_skirt', {'hue': 24, 's': 0.6, 'v': 0.8}),
        ('feet', 'cloth_sandals', {'hue': 25, 's': 0.5, 'v': 0.75}),
    ]},
    # Hugues, le Veilleur : coiffe et haubert de mailles bruni, gantelets de cuir, vouge ; main gauche libre (torche du jeu).
    'npc_hugues': {'avatar': 'male', 'height': 51, 'layers': [
        ('head', 'chain_coif', {'s': 0.6, 'v': 1.2}),
        ('chest', 'chain_cuirass', {'hue': 215, 's': 0.2, 'v': 1.25}),
        ('hands', 'leather_gloves', {'hue': 25, 's': 0.6, 'v': 1.0}),
        ('legs', 'leather_pants', {'hue': 215, 's': 0.2, 'v': 1.05}),
        ('feet', 'leather_boots', {'hue': 25, 's': 0.6, 'v': 0.7}),
        ('main', 'infantry_axe', {}),
    ]},
    # Mélis : petite fille (≈ 70 %), robe blanc-gris délavée, pieds nus ; planche pâlie et désaturée.
    'npc_melis': {'avatar': 'female', 'height': 34, 'sat': 0.5, 'bright': 1.35, 'cool': 0.05, 'layers': [
        ('head', 'head_long', SKIN_PALE),
        ('chest', 'mage_vest', {'hue': 210, 's': 0.08, 'v': 1.25, 'lift': 0.2}),
        ('hands', 'default_hands', SKIN_PALE),
        ('legs', 'mage_skirt', {'hue': 210, 's': 0.08, 'v': 1.2, 'lift': 0.18}),
        ('feet', 'default_feet', SKIN_PALE),
    ]},
    # Vieux Bertil : capuche et longue cotte couleur de terre, bâton (faute de pelle).
    'npc_bertil': {'avatar': 'male', 'height': 49, 'layers': [
        ('head', 'mage_hood', {'dh': -4, 's': 0.45, 'v': 0.8}),
        ('chest', 'mage_vest', {'hue': 40, 's': 0.38, 'v': 0.78}),
        ('hands', 'cloth_gloves', {'hue': 35, 's': 0.3, 'v': 0.7}),
        ('legs', 'mage_skirt', {'hue': 36, 's': 0.4, 'v': 0.72}),
        ('feet', 'leather_boots', {'hue': 30, 's': 0.3, 'v': 0.6}),
        ('main', 'staff', {'hue': 30, 's': 0.35, 'v': 0.75}),
    ]},
    # Fennec : capuchon ocre, cuir brun, dague de route.
    'npc_fennec': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'leather_hood', {'dh': 6, 's': 1.05, 'v': 1.45}),  # décalage seul : le visage garde sa teinte
        ('chest', 'leather_chest', {'hue': 34, 's': 1.0, 'v': 1.45}),
        ('hands', 'leather_gloves', {'hue': 28, 's': 0.7, 'v': 0.9}),
        ('legs', 'leather_pants', {'hue': 35, 's': 0.55, 'v': 1.05}),
        ('feet', 'leather_boots', {'hue': 28, 's': 0.6, 'v': 0.75}),
        ('main', 'dagger', {}),
    ]},
}
CHARS.update(NPCS)


def recolor(img, rc):
    """Recolore un calque RGBA (voir NPCS) ; les pixels très sombres restent tels quels."""
    if not rc:
        return img
    a = np.asarray(img, dtype=np.float32) / 255.0
    rgb, alpha = a[..., :3], a[..., 3:]
    mx, mn = rgb.max(-1), rgb.min(-1)
    v = mx
    c = mx - mn
    s = np.where(mx > 0, c / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.zeros_like(mx)
    m = c > 1e-6
    rc_ = np.where(m, (mx - r) / np.maximum(c, 1e-6), 0)
    gc = np.where(m, (mx - g) / np.maximum(c, 1e-6), 0)
    bc = np.where(m, (mx - b) / np.maximum(c, 1e-6), 0)
    h = np.where(r == mx, bc - gc, np.where(g == mx, 2.0 + rc_ - bc, 4.0 + gc - rc_))
    h = np.where(m, (h / 6.0) % 1.0, 0)
    if 'hue' in rc:
        h = np.full_like(h, rc['hue'] / 360.0)
        s = np.maximum(s, 0.35)  # colorisation : les gris prennent aussi la teinte
    h = (h + rc.get('dh', 0) / 360.0) % 1.0
    s = np.clip(s * rc.get('s', 1.0), 0, 1)
    v2 = np.clip(v * rc.get('v', 1.0), 0, 1)
    # HSV -> RGB
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v2 * (1 - s), v2 * (1 - s * f), v2 * (1 - s * (1 - f))
    out = np.stack([
        np.choose(i, [v2, q, p, p, t, v2]),
        np.choose(i, [t, v2, v2, q, p, p]),
        np.choose(i, [p, p, t, v2, v2, q]),
    ], -1)
    lift = rc.get('lift', 0)
    if lift:
        out = out + (1 - out) * lift * np.clip(v * 2.2, 0, 1)[..., None]
    w = np.clip((v - 0.05) / 0.12, 0, 1)[..., None]  # ombre portée et contours épargnés
    out = rgb * (1 - w) + out * w
    res = np.concatenate([np.clip(out, 0, 1), alpha], -1)
    return Image.fromarray((res * 255 + 0.5).astype(np.uint8), 'RGBA')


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
    layers = spec['layers']
    items = [(slot, name, None) for slot, name in layers.items()] if isinstance(layers, dict) else layers
    for slot, name, rc in items:
        anim_path = root / f"mods/fantasycore/animations/avatar/{spec['avatar']}/{name}.txt"
        image, anims = parse_anim(anim_path)
        out.append((slot, recolor(Image.open(root / 'mods/fantasycore' / image).convert('RGBA'), rc), anims))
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
    # (PNJ : on ignore les armes, une hallebarde ne doit pas rapetisser le porteur.)
    body = [l for l in layers if l[0] not in ('main', 'off')] if isinstance(spec.get('layers'), list) else layers
    stance_h = max(anims['stance'][(0, d)][5] for _, _, anims in body for d in range(8))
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
    if 'sat' in spec:
        rgb = ImageEnhance.Color(rgb).enhance(spec['sat'])
    if spec.get('cool'):  # léger voile bleu-gris (Mélis)
        k = spec['cool']
        rgb = Image.merge('RGB', [ch.point(lambda x, m=m: min(255, int(x * m))) for ch, m in zip(rgb.split(), (1 - k, 1, 1 + k))])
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
