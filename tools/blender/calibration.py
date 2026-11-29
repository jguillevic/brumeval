import sys; sys.path.insert(0, '/home/user/brumeval/tools/blender')
import bpy, json
from iso_common import *
from bpy_extras.object_utils import world_to_camera_view
sc = reset(); add_moonlight()
cols = {(0, 0): (1, 0, 0), (4, 0): (0, 1, 0), (0, 4): (0, 0, 1), (4, 4): (1, 1, 0)}
for (x, y), c in cols.items():
    bpy.ops.mesh.primitive_cube_add(size=1, location=g2b(x + 0.5, y + 0.5, 0.5))
    bpy.context.active_object.data.materials.append(material(f'm{x}{y}', c))
add_shadow_catcher(0, 0, 5, 5)
W, H = 400, 300
cam = setup_camera((2.5, 2.5, 0.5), W, H)
pl = placement(cam, W, H)
# vérifie : coin de case (x,y) au sol doit tomber en iso(x,y) + (left, top) inversé
for (x, y) in [(0, 0), (5, 0), (0, 5), (5, 5)]:
    co = world_to_camera_view(sc, cam, g2b(x, y, 0))
    print('case', (x, y), 'pixel image', (round(co.x * W, 1), round((1 - co.y) * H, 1)), 'attendu', ((x - y) * 32 - pl['left'], (x + y) * 16 - pl['top']))
co = world_to_camera_view(sc, cam, g2b(0, 0, 1)); co0 = world_to_camera_view(sc, cam, g2b(0, 0, 0))
print('1 unité de hauteur =', round((co.y - co0.y) * H, 2), 'px (HPX =', round(HPX, 2), ')')
render('/tmp/brumeval-calibration.png', W, H)
print(json.dumps(pl))
