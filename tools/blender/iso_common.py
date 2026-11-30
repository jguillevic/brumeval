"""Socle commun des rendus « pré-rendus » de Brumeval (Blender, sans écran).

Conventions (à respecter par tous les scripts pour que tout soit cohérent) :
- 1 unité Blender = 1 case de jeu. Case de jeu (x, y) <-> Blender (X = x, Y = -y), Z vers le haut.
- La caméra orthographique reproduit exactement la projection du jeu :
  iso(x, y) = ((x - y) * 32, (x + y) * 16) pixels, et une hauteur z se projette à z * HPX pixels vers le haut.
- Une seule lumière « lune pâle » venant du haut-gauche de l'écran, plus une ambiance bleu-gris très faible.
- Rendu Cycles CPU, fond transparent, sur-échantillonnage ×2 puis réduction (anti-crénelage).

Utilisation :  /home/user/blender-venv/bin/python mon_script.py
"""
import math
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

K = 32 * math.sqrt(2)                    # pixels par unité dans le plan de la caméra (échelle 1×)
HPX = K * math.cos(math.radians(30))     # pixels par unité de hauteur (≈ 39,19)
ELEV = 30                                # élévation de la caméra (2:1 exact)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    world = bpy.data.worlds.new('monde')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.05, 0.06, 0.08, 1)
    bg.inputs['Strength'].default_value = 0.6
    sc.world = world
    return sc


def g2b(x, y, z=0.0):
    """Coordonnées de jeu -> Blender."""
    return Vector((x, -y, z))


def add_moonlight(strength=3.2, color=(0.78, 0.82, 0.95)):
    """Lumière du haut-gauche de l'écran : faces tournées vers la gauche de l'écran éclairées, faces de droite dans l'ombre."""
    sc = bpy.context.scene
    sun = bpy.data.objects.new('lune', bpy.data.lights.new('lune', 'SUN'))
    sun.data.energy = strength
    sun.data.color = color
    sun.data.angle = math.radians(3)
    sc.collection.objects.link(sun)
    direction = Vector((-0.35, -1.0, 1.15)).normalized()  # vers la lumière (Blender)
    sun.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
    return sun


def setup_camera(center_game, width_px, height_px, ss=2):
    """Caméra orthographique centrée sur un point de jeu (x, y, z), image de width_px × height_px (échelle 1×)."""
    sc = bpy.context.scene
    cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = width_px / K if width_px >= height_px else height_px / K
    cam.data.sensor_fit = 'AUTO'
    cam.rotation_euler = (math.radians(90 - ELEV), 0, math.radians(45))
    forward = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    cx, cy, cz = center_game
    cam.location = g2b(cx, cy, cz) - forward * 60
    cam.data.clip_start = 0.1
    cam.data.clip_end = 200
    sc.render.resolution_x = width_px * ss
    sc.render.resolution_y = height_px * ss
    sc.render.resolution_percentage = 100
    bpy.context.view_layer.update()
    return cam


def placement(cam, width_px, height_px):
    """Position (left, top) de l'image dans le repère de jeu : le pixel de iso(0, 0) au sol."""
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    co = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
    u0 = co.x * width_px
    v0 = (1 - co.y) * height_px
    return {'left': round(-u0, 2), 'top': round(-v0, 2), 'width': width_px, 'height': height_px}


def add_shadow_catcher(x0, y0, x1, y1, margin=4):
    """Sol invisible qui reçoit les ombres (elles apparaissent dans l'image transparente)."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    p = bpy.context.active_object
    p.scale = (x1 - x0 + 2 * margin, y1 - y0 + 2 * margin, 1)
    p.location = g2b((x0 + x1) / 2, (y0 + y1) / 2, 0)
    p.is_shadow_catcher = True
    return p


def material(name, color, roughness=0.85, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return m


def render(path, width_px, height_px, ss=2):
    """Rend la scène à ss× puis réduit à la taille finale (meilleur anti-crénelage)."""
    sc = bpy.context.scene
    tmp = path + '.ss.png'
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    from PIL import Image
    Image.open(tmp).resize((width_px, height_px), Image.LANCZOS).save(path)
    import os
    os.remove(tmp)


def shadow_layer(path, strength):
    """Calque d'ombre portée (rendu du capteur d'ombre, bâtiment invisible à la caméra) : noir, alpha × strength.

    Le jeu le pose au sol, sous les personnages et les objets ; le bâtiment (exterieur.png) est rendu sans ombre au sol.
    Enregistré en niveaux de gris + alpha (PNG léger)."""
    from PIL import Image
    a = Image.open(path).convert('RGBA').split()[3].point(lambda v: 0 if v < 6 else int(v * strength + 0.5))  # bruit du sol éclairé ôté
    out = Image.merge('LA', (Image.new('L', a.size, 0), a))
    out.save(path, optimize=True)
