# Extrait les tuiles Flare utilisées, les réduit à la grille 64×32, les assombrit,
# et les range dans deux atlas (sol, objets) + un manifeste JSON.
# Usage: python3 -I scripts/prerendu-decor-extract.py <flare-game root> <out dir>
import sys, json
from PIL import Image, ImageEnhance

ROOT, OUT = sys.argv[1], sys.argv[2]
SETS = {
    'grass': ('mods/fantasycore', 'tileset_grassland'),
    'dungeon': ('mods/fantasycore', 'tileset_dungeon'),
    'cave': ('mods/fantasycore', 'tileset_cave'),
    'ruins': ('mods/empyrean_campaign', 'tileset_ruins'),
}
defs, imgs = {}, {}
for s, (mod, name) in SETS.items():
    defs[s] = {}
    img = None
    for line in open(f'{ROOT}/{mod}/tilesetdefs/{name}.txt'):
        line = line.strip()
        if line.startswith('img='):
            img = line[4:]
            if img not in imgs: imgs[img] = Image.open(f'{ROOT}/{mod}/{img}').convert('RGBA')
        elif line.startswith('tile='):
            v = [int(x) for x in line[5:].split(',')]
            defs[s].setdefault(v[0], (img, *v[1:]))

def grade(im, bright, sat, tint=None):
    a = im.getchannel('A')
    rgb = im.convert('RGB')
    rgb = ImageEnhance.Color(rgb).enhance(sat)
    rgb = ImageEnhance.Brightness(rgb).enhance(bright)
    if tint:
        r, g, b = rgb.split()
        r = r.point(lambda v: v * tint[0]); g = g.point(lambda v: v * tint[1]); b = b.point(lambda v: v * tint[2])
        rgb = Image.merge('RGB', (r, g, b))
    out = rgb.convert('RGBA'); out.putalpha(a)
    return out

def crop(s, idx):
    im, x, y, w, h, ox, oy = defs[s][idx]
    return imgs[im].crop((x, y, x + w, y + h)), ox, oy

def ground(s, idx, bright, sat, tint=None, flip=False):
    """Tuile de sol 192×96 -> 64×32, losange légèrement élargi (pas de joints)."""
    im, ox, oy = crop(s, idx)
    im = im.crop((0, 0, 192, 96))
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    # Couleur moyenne pour remplir les trous éventuels.
    small = im.resize((64, 32), Image.LANCZOS)
    small = grade(small, bright, sat, tint)
    px = small.load()
    # Fond : on étire les pixels opaques vers l'extérieur sur 1-2 px (débord du losange).
    for it in range(2):
        src = small.copy(); sp = src.load()
        for yy in range(32):
            for xx in range(64):
                if sp[xx, yy][3] == 255: continue
                best = None
                for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0), (-1, -1), (1, 1), (1, -1), (-1, 1)):
                    nx, ny = xx + dx, yy + dy
                    if 0 <= nx < 64 and 0 <= ny < 32 and sp[nx, ny][3] == 255:
                        best = sp[nx, ny]; break
                if best and abs(xx + 0.5 - 32) / 33.5 + abs(yy + 0.5 - 16) / 17.5 <= 1: px[xx, yy] = best
    # Tout ce qui reste dans le losange élargi devient opaque.
    for yy in range(32):
        for xx in range(64):
            r, g, b, a = px[xx, yy]
            if abs(xx + 0.5 - 32) / 33.5 + abs(yy + 0.5 - 16) / 17.5 <= 1 and a > 0: px[xx, yy] = (r, g, b, 255)
    return small, 32, 16

def obj(s, idx, scale, bright, sat, tint=None, flip=False):
    im, ox, oy = crop(s, idx)
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT); ox = im.width - ox
    bbox = im.getbbox()
    im = im.crop(bbox); ox -= bbox[0]; oy -= bbox[1]
    w, h = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    im = im.resize((w, h), Image.LANCZOS)
    return grade(im, bright, sat, tint), ox * scale, oy * scale

G, O = {}, {}
GB, GS = 0.85, 0.62   # sol : assombri, désaturé
OB, OS = 0.70, 0.65   # objets
for i, t in enumerate([16, 17, 18, 19, 20, 21, 22, 23]): G[f'grass_{i}'] = ground('grass', t, GB * 0.9, GS * 0.85)
for i, t in enumerate([32, 33, 36, 37, 38, 40, 44, 45]): G[f'path_{i}'] = ground('grass', t, GB * 0.9, GS * 0.8)
for i, t in enumerate([176, 177, 178, 179]): G[f'water_{i}'] = ground('grass', t, 0.8, 0.6)
for i, t in enumerate([155, 156, 157, 158, 159, 160]): G[f'floor_{i}'] = ground('ruins', t, GB * 0.9, 0.5)
for i, t in enumerate([102, 104, 106, 108, 110, 112]): G[f'dead_{i}'] = ground('ruins', t, 1.0, 0.25, (0.95, 0.95, 1.0))
for i, t in enumerate([16, 17, 18, 19, 20, 21]): G[f'dirt_{i}'] = ground('cave', t, 0.85, 0.7)
for i, t in enumerate([32, 33, 34, 35]): G[f'church_{i}'] = ground('dungeon', t, 0.8, 0.6)
# Plancher de bois : planches dessinées (5 lames par case, joints décalés, raccord parfait entre cases).
import random
def planks(seed):
    r = random.Random(seed)
    im = Image.new('RGBA', (64, 32), (0, 0, 0, 0)); px = im.load()
    joints = [r.random() for _ in range(5)]
    tone = [0.8 + 0.35 * r.random() for _ in range(5)]
    grain = [[r.random() for _ in range(48)] for _ in range(5)]
    for py in range(32):
        for pxx in range(64):
            if abs(pxx + 0.5 - 32) / 33.5 + abs(py + 0.5 - 16) / 17.5 > 1: continue
            tx = (py + 0.5) / 32 + (pxx + 0.5) / 64 - 0.5
            ty = (py + 0.5) / 32 - (pxx + 0.5) / 64 + 0.5
            k = min(4, max(0, int(ty * 5))); f = ty * 5 - k
            g = grain[k][min(47, max(0, int(tx * 48)))]
            v = tone[k] * (0.9 + 0.2 * g)
            if f < 0.12 or abs(tx - joints[k]) < 0.015: v *= 0.45
            px[pxx, py] = (int(78 * v), int(56 * v), int(36 * v), 255)
    return im, 32, 16
for i in range(4): G[f'wood_{i}'] = planks(100 + i)

T3, T4 = 1 / 3, 1 / 4
for i, t in enumerate([248, 249, 250, 251]): O[f'tree_pine_{i}'] = obj('grass', t, T4, 0.9, 0.55)
for i, t in enumerate([252, 253, 254, 255]): O[f'tree_leaf_{i}'] = obj('grass', t, T4, 0.85, 0.5)
for i, t in enumerate([244, 245, 246, 247]): O[f'tree_dead_{i}'] = obj('grass', t, T4, 0.95, 0.4)
for i, t in enumerate([140, 141, 142, 143]): O[f'grave_{i}'] = obj('grass', t, T3, 0.75, 0.5)
O['wall_a'] = obj('ruins', 144, T3, 0.75, 0.55)
O['wall_b'] = obj('ruins', 182, T3, 0.75, 0.55)
O['ruin_pillar'] = obj('ruins', 185, T3, 0.7, 0.5)
O['ruin_broken'] = obj('ruins', 186, T3, 0.7, 0.5)
O['ruin_rubble'] = obj('ruins', 187, T3, 0.7, 0.5)
O['gate_l'] = obj('ruins', 250, T3, 0.75, 0.55)
O['tent_0'] = obj('grass', 72, T3, 0.7, 0.6)
O['tent_1'] = obj('grass', 75, T3, 0.7, 0.6)
O['crates'] = obj('grass', 98, T3, 0.7, 0.6)
O['crate_open'] = obj('grass', 96, T3, 0.7, 0.6)
O['logs'] = obj('grass', 100, T3, 0.7, 0.6)
O['puits'] = obj('ruins', 289, T3, 0.75, 0.6)
O['f_autel'] = obj('dungeon', 134, T3, 0.8, 0.7)
O['f_banc'] = obj('dungeon', 137, T3, 0.75, 0.6)
O['f_comptoir'] = obj('ruins', 281, T3, 0.75, 0.6)
O['f_table'] = obj('ruins', 283, T3, 0.75, 0.6)
O['f_tonneau'] = obj('ruins', 287, T3, 0.8, 0.7)
O['f_foyer'] = obj('dungeon', 151, T3, 0.8, 0.7)
O['f_etagere'] = obj('ruins', 279, T3, 0.75, 0.6)
O['f_lit'] = obj('dungeon', 203, T3, 0.75, 0.6)
O['f_enclume'] = obj('grass', 103, T3, 0.8, 0.6)

def pack(items, width, pad):
    """Rangement en étagères ; renvoie l'atlas et les cadres."""
    order = sorted(items.items(), key=lambda kv: -kv[1][0].height)
    x = y = shelf = 0; frames = {}
    for name, (im, ax, ay) in order:
        if x + im.width + pad > width: x = 0; y += shelf + pad; shelf = 0
        frames[name] = dict(x=x + pad, y=y + pad, w=im.width, h=im.height, ax=round(ax, 2), ay=round(ay, 2))
        x += im.width + pad; shelf = max(shelf, im.height)
    atlas = Image.new('RGBA', (width, y + shelf + 2 * pad), (0, 0, 0, 0))
    for name, (im, ax, ay) in items.items():
        f = frames[name]; atlas.alpha_composite(im, (f['x'], f['y']))
    return atlas, frames

ga, gf = pack(G, 512, 2)
oa, of = pack(O, 1024, 2)
ga.save(f'{OUT}/sol.png', optimize=True)
oa.save(f'{OUT}/objets.png', optimize=True)
json.dump({'sol': gf, 'objets': of}, open(f'{OUT}/decor.json', 'w'), indent=0, separators=(',', ':'))
print('sol', ga.size, 'objets', oa.size)
