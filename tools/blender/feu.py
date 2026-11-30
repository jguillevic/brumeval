"""Flamme animée (volume émissif) rendue en boucle : client/assets/prerendu/feu.png + feu.json.

Une flamme = un volume dont la densité vient d'un bruit 4D qui monte avec le temps, sculpté en cône,
et dont la couleur passe du blanc-jaune (base) à l'orange puis au rouge sombre (pointe).
Lancer : ~/blender-venv/bin/python tools/blender/feu.py
"""
import json
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
from iso_common import reset, setup_camera, g2b  # noqa: E402

FRAMES = 16
W, H = 40, 64           # taille d'une image à l'échelle 1 (pixels)
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'client', 'assets', 'prerendu')
TMP = '/tmp/brumeval-feu'
os.makedirs(TMP, exist_ok=True)

sc = reset()
sc.cycles.samples = 48
sc.cycles.volume_step_rate = 0.5
sc.render.threads_mode = 'FIXED'
sc.render.threads = 2
sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
# Fond noir opaque : la flamme sera affichée en mode additif (sa lumière s'ajoute à l'image).
sc.render.film_transparent = False

# Domaine du feu : un cylindre posé au centre de la case (0.5, 0.5).
bpy.ops.mesh.primitive_cylinder_add(radius=0.22, depth=0.9, location=g2b(0.5, 0.5, 0.45), vertices=24)
dom = bpy.context.active_object
mat = bpy.data.materials.new('flamme')
mat.use_nodes = True
nt = mat.node_tree
nodes, links = nt.nodes, nt.links
for n in list(nodes):
    nodes.remove(n)
out = nodes.new('ShaderNodeOutputMaterial')
vol = nodes.new('ShaderNodeVolumePrincipled')
vol.inputs['Color'].default_value = (0, 0, 0, 1)
vol.inputs['Density'].default_value = 0.0
links.new(vol.outputs['Volume'], out.inputs['Volume'])

tc = nodes.new('ShaderNodeTexCoord')
sep = nodes.new('ShaderNodeSeparateXYZ')
links.new(tc.outputs['Object'], sep.inputs['Vector'])


def _math(op, a=None, b=None, v1=None, v2=None):
    n = nodes.new('ShaderNodeMath')
    n.operation = op
    for i, src in enumerate((a, b)):
        if src is not None:
            links.new(src, n.inputs[i])
    if v1 is not None:
        n.inputs[0].default_value = v1
    if v2 is not None:
        n.inputs[1].default_value = v2
    n.use_clamp = op in ('MULTIPLY_ADD',)
    return n.outputs[0]


# h : hauteur normalisée 0 (base) → 1 (pointe) ; r : distance à l'axe.
h = _math('ADD', sep.outputs['Z'], None, None, 0.45)
h = _math('DIVIDE', h, None, None, 0.9)
r = _math('POWER', sep.outputs['X'], None, None, 2.0)
r2 = _math('POWER', sep.outputs['Y'], None, None, 2.0)
r = _math('SQRT', _math('ADD', r, r2))
# Rayon du cône qui se resserre vers le haut (avec un ventre près de la base).
radius = _math('MULTIPLY', _math('POWER', _math('SUBTRACT', None, h, 1.0), None, None, 1.4), None, None, 0.2)
cone = _math('SUBTRACT', None, _math('DIVIDE', r, radius), 1.0)
cone = _math('MAXIMUM', cone, None, None, 0.0)

# Bruit 4D qui « monte » : le temps décale le bruit vers le haut et fait tourner la 4e dimension.
mapn = nodes.new('ShaderNodeMapping')
links.new(tc.outputs['Object'], mapn.inputs['Vector'])
mapn.inputs['Scale'].default_value = (6.0, 6.0, 3.2)
noise = nodes.new('ShaderNodeTexNoise')
noise.noise_dimensions = '4D'
noise.inputs['Scale'].default_value = 1.6
noise.inputs['Detail'].default_value = 6.0
noise.inputs['Roughness'].default_value = 0.6
links.new(mapn.outputs['Vector'], noise.inputs['Vector'])
fl = _math('SUBTRACT', noise.outputs['Fac'], None, None, 0.32)
fl = _math('MULTIPLY', fl, None, None, 3.5)
dens = _math('MULTIPLY', cone, fl)
dens = _math('MAXIMUM', dens, None, None, 0.0)
dens = _math('MULTIPLY', dens, _math('SUBTRACT', None, h, 1.15))  # s'éteint en montant
links.new(_math('MULTIPLY', dens, None, None, 55.0), vol.inputs['Emission Strength'])

ramp = nodes.new('ShaderNodeValToRGB')
els = ramp.color_ramp.elements
els[0].position, els[0].color = 0.0, (1.0, 0.92, 0.6, 1)
els[1].position, els[1].color = 1.0, (0.35, 0.03, 0.0, 1)
mid = els.new(0.35)
mid.color = (1.0, 0.55, 0.08, 1)
mid2 = els.new(0.7)
mid2.color = (0.85, 0.18, 0.02, 1)
links.new(h, ramp.inputs['Fac'])
links.new(ramp.outputs['Color'], vol.inputs['Emission Color'])
dom.data.materials.append(mat)

# Braises au pied du feu (petite lueur posée au sol).
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12, location=g2b(0.5, 0.5, 0.02))
emb = bpy.context.active_object
emb.scale = (1, 1, 0.3)
em = bpy.data.materials.new('braises')
em.use_nodes = True
b = em.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.05, 0.02, 0.01, 1)
b.inputs['Emission Color'].default_value = (1.0, 0.3, 0.05, 1)
b.inputs['Emission Strength'].default_value = 0.8
emb.data.materials.append(em)

cam = setup_camera((0.5, 0.5, 0.5), W, H)

frames = []
for f in range(FRAMES):
    t = f / FRAMES
    mapn.inputs['Location'].default_value = (0, 0, -t * 1.6)
    noise.inputs['W'].default_value = math.sin(t * 2 * math.pi) * 0.6
    noise.inputs['Vector'].default_value = (0, 0, 0)
    path = os.path.join(TMP, f'f{f:02d}.png')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    frames.append(path)

from PIL import Image  # noqa: E402
sheet = Image.new('RGBA', (W * FRAMES, H))
for i, pth in enumerate(frames):
    im = Image.open(pth).convert('RGB').resize((W, H), Image.LANCZOS)
    # Rendu sur fond noir -> image « additive » : alpha = canal le plus fort, couleur renormalisée.
    px = im.load()
    out = Image.new('RGBA', (W, H))
    po = out.load()
    for y in range(H):
        for x in range(W):
            r, g, b_ = px[x, y]
            a = max(r, g, b_)
            po[x, y] = (0, 0, 0, 0) if a < 3 else (min(255, r * 255 // a), min(255, g * 255 // a), min(255, b_ * 255 // a), a)
    sheet.paste(out, (i * W, 0))
sheet.save(os.path.join(OUT, 'feu.png'), optimize=True)
# Point d'ancrage : le sol au centre de la case = centre de l'image en x ; en y, projection du point (0.5, 0.5, 0).
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402
co = world_to_camera_view(sc, cam, g2b(0.5, 0.5, 0))
json.dump({'w': W, 'h': H, 'frames': FRAMES, 'ox': round(co.x, 4), 'oy': round(1 - co.y, 4)},
          open(os.path.join(OUT, 'feu.json'), 'w'))
print('feu ok', W * FRAMES, 'x', H)
