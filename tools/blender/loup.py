"""Loup affamé (monstre 'loup') pour le mode « prérendu » : modèle 3D, animations et planche 8 directions × 16 poses.

Œuvre originale de Brumeval (voir LICENSE-ASSETS.md). Aucune ressource externe : tout est construit ici.

Modèle : un squelette de segments (épine, cou, tête, mâchoire, oreilles, pattes, queue) habillé par un
modificateur Skin + subdivision (silhouette organique, peu de polygones). Chaque pose recalcule les points
du squelette (cinématique inverse à deux os pour les pattes) puis on rend l'image.
Pelage : texture procédurale (bruit étiré dans le sens du poil, dos sombre, ventre clair, museau noir),
côtes et crête de l'échine en relief (bump), yeux pâles légèrement lumineux.

Planche (même convention que les personnages Flare, cf. scripts/prerendu-atlas.py) :
8 lignes = directions Flare 0..7 (0 = ouest écran, 2 = nord, 4 = est, 6 = face caméra),
16 colonnes = 4 attente, 8 course, 4 morsure. Ancre = point au sol sous le centre du corps.

Usage : /home/user/blender-venv/bin/python tools/blender/loup.py [dossier_sortie] [--test]
  (par défaut client/assets/prerendu ; --test rend seulement quelques poses dans le dossier donné)
"""
import json
import math
import os
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import iso_common as ic  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW_W, RAW_H = 168, 100         # image brute (échelle 1×), recadrée ensuite sur l'union des poses
CENTER_Z = 0.25                  # hauteur visée par la caméra (unités)
SAMPLES = 40
BRIGHT = 0.92                    # réglage final de luminosité (aligné sur les planches Flare du jeu)
CONTRAST = 1.12                  # les rendus Flare sont plus contrastés
FUR_SCALE, FUR_DEPTH = 0.022, 0.018   # pelage hirsute (déplacement de la surface)
HEIGHT_PX = 32                   # hauteur affichée pour l'étiquette (meta.json)
SHADOW = 0.6                     # densité de l'ombre portée
SIDE = 0.078                    # demi-écart des pattes gauche/droite

# ------------------------------------------------------------------ squelette
# nom : (rayon largeur, rayon hauteur) ; parent -> enfants via EDGES
RADII = {
    'rump': (0.070, 0.072), 'hip': (0.084, 0.086), 'waist': (0.058, 0.056), 'ribs': (0.088, 0.118),
    'chest': (0.094, 0.132), 'neck0': (0.090, 0.108), 'neck1': (0.072, 0.080), 'occ': (0.062, 0.062),
    'skull': (0.068, 0.064), 'snout': (0.034, 0.034), 'nose': (0.021, 0.020),
    'jaw0': (0.028, 0.026), 'jaw1': (0.014, 0.013),
    'tail0': (0.040, 0.044), 'tail1': (0.058, 0.062), 'tail2': (0.050, 0.052), 'tail3': (0.016, 0.016),
}
for s in 'LR':
    RADII.update({
        f'ear0{s}': (0.026, 0.026), f'ear1{s}': (0.006, 0.006),
        f'sh{s}': (0.062, 0.062), f'elb{s}': (0.038, 0.038), f'wri{s}': (0.022, 0.022),
        f'fpaw{s}': (0.026, 0.026), f'ftoe{s}': (0.021, 0.021),
        f'hj{s}': (0.075, 0.075), f'stf{s}': (0.048, 0.048), f'hock{s}': (0.023, 0.023),
        f'hpaw{s}': (0.026, 0.026), f'htoe{s}': (0.021, 0.021),
    })
NAMES = list(RADII)
EDGES = [('tail3', 'tail2'), ('tail2', 'tail1'), ('tail1', 'tail0'), ('tail0', 'rump'), ('rump', 'hip'),
         ('hip', 'waist'), ('waist', 'ribs'), ('ribs', 'chest'), ('chest', 'neck0'), ('neck0', 'neck1'),
         ('neck1', 'occ'), ('occ', 'skull'), ('skull', 'snout'), ('snout', 'nose'),
         ('skull', 'jaw0'), ('jaw0', 'jaw1')]
for s in 'LR':
    EDGES += [('skull', f'ear0{s}'), (f'ear0{s}', f'ear1{s}'),
              ('chest', f'sh{s}'), (f'sh{s}', f'elb{s}'), (f'elb{s}', f'wri{s}'), (f'wri{s}', f'fpaw{s}'),
              (f'fpaw{s}', f'ftoe{s}'),
              ('hip', f'hj{s}'), (f'hj{s}', f'stf{s}'), (f'stf{s}', f'hock{s}'), (f'hock{s}', f'hpaw{s}'),
              (f'hpaw{s}', f'htoe{s}')]

F_UP, F_LO = 0.145, 0.195        # épaule-coude, coude-poignet
H_UP, H_LO = 0.165, 0.200        # hanche-grasset, grasset-jarret


def v2(x, z):
    return Vector((x, z))


def ik2(root, target, l1, l2, bend):
    """Articulation intermédiaire (2D x,z) d'une chaîne à deux os ; bend=+1 : le genou part vers l'avant."""
    d = target - root
    dist = max(1e-4, min(d.length, l1 + l2 - 1e-4))
    d = d.normalized()
    a = math.acos(max(-1, min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    ang = math.atan2(d.y, d.x) + bend * a
    return root + Vector((math.cos(ang), math.sin(ang))) * l1, root + d * dist


def smooth(t):
    return t * t * (3 - 2 * t)


class Pose:
    """Paramètres d'une pose ; build() -> {nom: Vector 3D}, rayons multipliés."""

    def __init__(self):
        self.body_dx = 0.0       # avance du corps
        self.body_dz = 0.0
        self.pitch = 0.0         # tangage (rad, + = avant qui monte)
        self.flex = 0.0          # flexion de l'épine (+ = hanches vers l'avant)
        self.breath = 0.0        # 0..1
        self.head = (0.47, 0.42, 0.45)   # crâne x, z, inclinaison vers le bas (rad)
        self.jaw = 0.12          # ouverture (rad)
        self.ears_back = 0.0
        self.tail = (-0.62, 0.27, 0.0)   # bout de queue x, z, balancement latéral
        self.feet = {}           # 'fL' etc. -> (x, z, pli) position au sol de la patte (repère loup)

    def build(self):
        P, R = {}, {}
        c, s = math.cos(self.pitch), math.sin(self.pitch)

        def body(x, z):  # point du tronc, avec tangage autour du milieu (x=0, z=0.45)
            zz = z - 0.45
            return v2(self.body_dx + x * c - zz * s, 0.45 + self.body_dz + x * s + zz * c)

        f = self.flex
        spine = {'rump': (-0.40 + f, 0.455), 'hip': (-0.30 + f, 0.455), 'waist': (-0.13 + f * 0.5, 0.49),
                 'ribs': (0.05, 0.435), 'chest': (0.21, 0.42), 'neck0': (0.31, 0.47)}
        for k, (x, z) in spine.items():
            p = body(x, z)
            P[k] = Vector((p.x, 0, p.y))
        # Respiration : la cage thoracique gonfle, le ventre se creuse.
        b = self.breath
        R['ribs'] = (1 + 0.07 * b, 1 + 0.06 * b)
        R['chest'] = (1 + 0.04 * b, 1 + 0.04 * b)
        R['waist'] = (1 - 0.04 * b, 1 - 0.05 * b)
        # Tête
        hx, hz, hp = self.head
        sk = Vector((hx, 0, hz))
        fw = Vector((math.cos(hp), 0, -math.sin(hp)))
        up = Vector((math.sin(hp), 0, math.cos(hp)))
        P['skull'] = sk
        P['occ'] = sk - fw * 0.055 + up * 0.01
        P['snout'] = sk + fw * 0.115 - up * 0.014
        P['nose'] = sk + fw * 0.185 - up * 0.020
        n0 = P['neck0']
        P['neck1'] = n0.lerp(P['occ'], 0.5) + up * 0.015
        P['jaw0'] = sk + fw * 0.02 - up * 0.035
        ja = self.jaw
        jd = fw * math.cos(ja) - up * math.sin(ja)
        P['jaw1'] = P['jaw0'] + jd * 0.125
        eb = self.ears_back
        for sd, sy in (('L', 1), ('R', -1)):
            side = Vector((0, sy, 0))
            e0 = sk + up * 0.045 - fw * 0.015 + side * 0.035
            P[f'ear0{sd}'] = e0
            P[f'ear1{sd}'] = e0 + up * (0.075 - 0.04 * eb) - fw * (0.012 + 0.05 * eb) + side * 0.008
        self.head_frame = (sk, fw, up)
        # Queue (pendante, un peu en panache)
        tx, tz, sw = self.tail
        t0 = body(-0.46 + f, 0.445)
        base = Vector((t0.x, 0, t0.y))
        tip = Vector((tx + self.body_dx + f, sw, tz + self.body_dz))
        mid = base.lerp(tip, 0.45) + Vector((0, sw * 0.3, 0.005))
        P['tail0'] = base
        P['tail1'] = base.lerp(mid, 0.8)
        P['tail2'] = mid.lerp(tip, 0.55)
        P['tail3'] = tip
        # Pattes
        for sd, sy in (('L', 1), ('R', -1)):
            y = SIDE * sy
            # Avant : épaule -> coude (en arrière) -> poignet -> pied
            shp = body(0.245, 0.37)
            fx, fz, fold = self.feet['f' + sd]
            paw = v2(fx, fz)
            wri = paw + v2(-0.015, 0.055).lerp(v2(-0.05, 0.03), fold)
            elb, wri = ik2(shp, wri, F_UP, F_LO, -1)
            toe = paw + v2(0.035, -0.012).lerp(v2(-0.01, -0.03), fold)
            for k, p in ((f'sh{sd}', shp), (f'elb{sd}', elb), (f'wri{sd}', wri), (f'fpaw{sd}', paw),
                         (f'ftoe{sd}', toe)):
                P[k] = Vector((p.x, y * (0.8 if k.startswith('sh') else 1), p.y))
            # Arrière : hanche -> grasset (en avant) -> jarret (en arrière) -> pied
            hjp = body(-0.29 + f, 0.405)
            hx_, hz_, hfold = self.feet['h' + sd]
            hpaw = v2(hx_, hz_)
            hock = hpaw + v2(-0.03, 0.115).lerp(v2(0.07, 0.08), hfold)
            stf, hock = ik2(hjp, hock, H_UP, H_LO, 1)
            htoe = hpaw + v2(0.035, -0.012).lerp(v2(-0.015, -0.03), hfold)
            for k, p in ((f'hj{sd}', hjp), (f'stf{sd}', stf), (f'hock{sd}', hock), (f'hpaw{sd}', hpaw),
                         (f'htoe{sd}', htoe)):
                P[k] = Vector((p.x, y * (0.85 if k.startswith('hj') else 1.05), p.y))
        return P, R


FRONT_X, HIND_X = 0.225, -0.335   # position neutre des pieds
GROUND = 0.022


def stand():
    p = Pose()
    p.feet = {'fL': (FRONT_X, GROUND, 0), 'fR': (FRONT_X, GROUND, 0), 'hL': (HIND_X, GROUND, 0), 'hR': (HIND_X, GROUND, 0)}
    return p


def pose_idle(i):
    """Attente : tête basse, respiration, la tête flaire de gauche à droite (4 poses jouées en aller-retour)."""
    t = i / 3
    p = stand()
    p.feet['fL'] = (FRONT_X + 0.04, GROUND, 0)
    p.feet['hR'] = (HIND_X - 0.03, GROUND, 0)
    p.breath = smooth(t)
    p.body_dz = -0.005 * t
    p.head = (0.46, 0.385 - 0.012 * t, 0.48 + 0.06 * t)
    p.jaw = 0.10 + 0.06 * t
    p.tail = (-0.60, 0.25 - 0.01 * t, 0.02 * (t - 0.5))
    return p


def pose_run(i):
    """Galop rotatoire (8 poses) : arrière G, arrière D, avant D, avant G ; phase de suspension groupée."""
    t = i / 8
    p = Pose()
    duty = 0.42
    offs = {'hL': 0.0, 'hR': 0.10, 'fR': 0.48, 'fL': 0.58}
    for leg, o in offs.items():
        ph = (t + o) % 1
        front = leg[0] == 'f'
        stride, lift = (0.46, 0.13) if front else (0.44, 0.11)
        nx = FRONT_X + 0.03 if front else HIND_X + 0.02
        if ph < duty:
            u = ph / duty
            x = nx + stride * (0.5 - u)
            z, fold = GROUND, 0.0
        else:
            u = (ph - duty) / (1 - duty)
            x = nx + stride * (smooth(u) - 0.5)
            z = GROUND + lift * math.sin(math.pi * u) ** 0.8
            fold = math.sin(math.pi * min(1, u * 1.3)) if u < 0.77 else 0.0
        p.feet[leg] = (x, z, fold)
    w = 2 * math.pi * t
    p.flex = 0.045 * math.cos(w)                 # groupé quand les pattes arrière se posent devant
    p.body_dz = 0.02 + 0.022 * math.cos(w + 2.2)
    p.pitch = 0.07 * math.sin(w + 0.3)
    p.head = (0.55, 0.50 + 0.02 * math.sin(w + 1.0), 0.18 + 0.06 * math.sin(w))
    p.jaw = 0.22
    p.ears_back = 0.6
    p.tail = (-0.68, 0.36 + 0.03 * math.sin(w + 1.5), 0.0)
    return p


def pose_attack(i):
    """Morsure : ramassé, bond, claquement des mâchoires, retour."""
    p = stand()
    p.ears_back = 1.0
    if i == 0:      # ramassé, prêt à bondir
        p.body_dx, p.body_dz, p.pitch = -0.07, -0.05, -0.04
        p.head = (0.42, 0.37, 0.25)
        p.jaw = 0.30
        p.feet['hL'] = (HIND_X + 0.04, GROUND, 0)
        p.feet['hR'] = (HIND_X + 0.02, GROUND, 0)
        p.tail = (-0.66, 0.22, 0)
    elif i == 1:    # bond : pattes avant levées, gueule grande ouverte
        p.body_dx, p.body_dz, p.pitch = 0.13, 0.04, 0.16
        p.flex = -0.03
        p.head = (0.70, 0.64, -0.10)
        p.jaw = 0.75
        p.feet['fL'] = (FRONT_X + 0.24, 0.15, 0.7)
        p.feet['fR'] = (FRONT_X + 0.20, 0.12, 0.8)
        p.feet['hL'] = (HIND_X + 0.06, GROUND, 0)
        p.feet['hR'] = (HIND_X + 0.04, GROUND, 0)
        p.tail = (-0.62, 0.38, 0)
    elif i == 2:    # morsure : mâchoires refermées au bout de l'élan
        p.body_dx, p.body_dz, p.pitch = 0.20, 0.0, 0.03
        p.head = (0.80, 0.50, 0.25)
        p.jaw = 0.05
        p.feet['fL'] = (FRONT_X + 0.26, GROUND, 0)
        p.feet['fR'] = (FRONT_X + 0.22, GROUND, 0)
        p.feet['hL'] = (HIND_X + 0.12, GROUND, 0)
        p.feet['hR'] = (HIND_X + 0.10, GROUND, 0)
        p.tail = (-0.48, 0.30, 0)
    else:           # retour
        p.body_dx, p.body_dz = 0.07, -0.01
        p.head = (0.58, 0.44, 0.35)
        p.jaw = 0.18
        p.feet['fL'] = (FRONT_X + 0.10, GROUND, 0)
        p.feet['fR'] = (FRONT_X + 0.12, 0.04, 0.4)
        p.feet['hL'] = (HIND_X + 0.06, GROUND, 0)
        p.feet['hR'] = (HIND_X + 0.04, GROUND, 0)
        p.tail = (-0.58, 0.26, 0)
    return p


FRAMES = [pose_idle(i) for i in range(4)] + [pose_run(i) for i in range(8)] + [pose_attack(i) for i in range(4)]

# ------------------------------------------------------------------ matériaux


class NB:
    """Petit assistant pour câbler des nœuds de shader."""

    def __init__(self, mat):
        self.nt = mat.node_tree
        self.n = self.nt.nodes
        self.l = self.nt.links

    def node(self, kind, **inputs):
        nd = self.n.new(kind)
        for k, v in inputs.items():
            if k.startswith('_'):
                setattr(nd, k[1:], v)
            else:
                self.set(nd.inputs[k], v)
        return nd

    def set(self, sock, v):
        if hasattr(v, 'outputs') or hasattr(v, 'is_output'):
            self.l.new(v if hasattr(v, 'is_output') else v.outputs[0], sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, clamp=False):
        nd = self.n.new('ShaderNodeMath')
        nd.operation = op
        nd.use_clamp = clamp
        self.set(nd.inputs[0], a)
        self.set(nd.inputs[1], b)
        return nd.outputs[0]

    def band(self, v, lo0, lo1, hi0=None, hi1=None):
        """Masque doux : 0 sous lo0, 1 au-dessus de lo1 (et redescend entre hi0 et hi1)."""
        a = self.node('ShaderNodeMapRange', Value=v, **{'From Min': lo0, 'From Max': lo1}, _interpolation_type='SMOOTHSTEP')
        out = a.outputs[0]
        if hi0 is not None:
            b = self.node('ShaderNodeMapRange', Value=v, **{'From Min': hi1, 'From Max': hi0}, _interpolation_type='SMOOTHSTEP')
            out = self.math('MULTIPLY', out, b.outputs[0])
        return out

    def mix(self, fac, a, b):
        nd = self.n.new('ShaderNodeMix')
        nd.data_type = 'RGBA'
        return self.mix_sockets(nd, fac, a, b)

    def mix_sockets(self, nd, fac, a, b):
        sock = lambda coll, ident: next(s for s in coll if s.identifier == ident)
        self.set(sock(nd.inputs, 'Factor_Float'), fac)
        self.set(sock(nd.inputs, 'A_Color'), a)
        self.set(sock(nd.inputs, 'B_Color'), b)
        return sock(nd.outputs, 'Result_Color')


def srgb(r, g, b):
    f = lambda c: (c / 255) ** 2.2
    return (f(r), f(g), f(b), 1)


def fur_material():
    m = bpy.data.materials.new('pelage')
    m.use_nodes = True
    g = NB(m)
    bsdf = g.n['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.9
    tc = g.node('ShaderNodeTexCoord')
    sep = g.node('ShaderNodeSeparateXYZ')
    g.l.new(tc.outputs['Object'], sep.inputs[0])
    x, y, z = sep.outputs['X'], sep.outputs['Y'], sep.outputs['Z']
    ay = g.math('ABSOLUTE', y)
    # Poils : bruit étiré le long du corps (x), fin en travers.
    mp = g.node('ShaderNodeMapping')
    g.l.new(tc.outputs['Object'], mp.inputs['Vector'])
    mp.inputs['Scale'].default_value = (9, 34, 34)
    noise = g.node('ShaderNodeTexNoise', Scale=6.0, Detail=8.0, Roughness=0.62)
    g.l.new(mp.outputs[0], noise.inputs['Vector'])
    nf = noise.outputs['Fac']
    blot = g.node('ShaderNodeTexNoise', Scale=7.0, Detail=3.0)
    g.l.new(tc.outputs['Object'], blot.inputs['Vector'])
    # Couleurs : gris de loup, selle sombre, ventre/pattes pâles, museau et nez noirs.
    grey, saddle, pale, dark = srgb(112, 104, 94), srgb(42, 39, 37), srgb(150, 141, 126), srgb(22, 20, 19)
    col = g.mix(g.band(z, 0.40, 0.33), grey, pale)                     # ventre et pattes pâles
    col = g.mix(g.math('MULTIPLY', g.band(z, 0.47, 0.55), g.band(x, -0.55, -0.40, 0.42, 0.50)), col, saddle)  # selle
    col = g.mix(g.band(x, 0.58, 0.64), col, dark)                      # museau
    col = g.mix(g.math('MULTIPLY', g.band(x, -0.75, -0.66, -0.56, -0.50), g.band(z, 0.05, 0.08)), col, saddle)  # bout de queue
    # Côtes saillantes : bandes le long du flanc (x), sur la cage thoracique seulement.
    rib_w = g.math('SINE', g.math('MULTIPLY', x, 2 * math.pi / 0.042))
    rib_mask = g.math('MULTIPLY', g.band(x, -0.08, -0.02, 0.17, 0.23), g.band(z, 0.33, 0.37, 0.47, 0.51))
    rib_mask = g.math('MULTIPLY', rib_mask, g.band(ay, 0.03, 0.055))
    ribs = g.math('MULTIPLY', rib_w, rib_mask)
    # Échine : vertèbres sur le dessus du dos.
    spine_w = g.math('SINE', g.math('MULTIPLY', x, 2 * math.pi / 0.036))
    spine_mask = g.math('MULTIPLY', g.band(ay, 0.022, 0.0), g.band(x, -0.36, -0.30, 0.18, 0.24))
    spine_ridge = g.math('MULTIPLY', g.math('ADD', g.math('MULTIPLY', spine_w, 0.5), 0.7), spine_mask)
    # Ombre dans les creux des côtes, reflet sur les vertèbres, variations du poil.
    shade = g.math('ADD', 1.0, g.math('MULTIPLY', ribs, 0.22))
    shade = g.math('ADD', shade, g.math('MULTIPLY', spine_mask, 0.25))
    shade = g.math('MULTIPLY', shade, g.math('ADD', 0.62, g.math('MULTIPLY', nf, 0.8)))
    shade = g.math('MULTIPLY', shade, g.math('ADD', 0.85, g.math('MULTIPLY', blot.outputs['Fac'], 0.3)))
    sh = g.node('ShaderNodeMix', _data_type='RGBA', _blend_type='MULTIPLY')
    comb = g.node('ShaderNodeCombineXYZ', X=shade, Y=shade, Z=shade)
    g.l.new(g.mix_sockets(sh, 1.0, col, comb), bsdf.inputs['Base Color'])
    height = g.math('ADD', g.math('MULTIPLY', nf, 0.6), g.math('MULTIPLY', ribs, 0.9))
    height = g.math('ADD', height, g.math('MULTIPLY', spine_ridge, 0.9))
    bump = g.node('ShaderNodeBump', Strength=0.55, Distance=0.02, Height=height)
    g.l.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


# ------------------------------------------------------------------ scène

def build_scene():
    sc = ic.reset()
    sc.cycles.samples = SAMPLES
    sc.cycles.max_bounces = 4
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    ic.add_moonlight()
    ic.add_shadow_catcher(-2, -2, 2, 2)
    cam = ic.setup_camera((0, 0, CENTER_Z), RAW_W, RAW_H)
    root = bpy.data.objects.new('loup', None)
    sc.collection.objects.link(root)
    me = bpy.data.meshes.new('loup')
    p0, _ = FRAMES[0].build()
    me.from_pydata([tuple(p0[n]) for n in NAMES], [(NAMES.index(a), NAMES.index(b)) for a, b in EDGES], [])
    body = bpy.data.objects.new('corps', me)
    sc.collection.objects.link(body)
    body.parent = root
    skin = body.modifiers.new('skin', 'SKIN')
    skin.use_smooth_shade = True
    skin.branch_smoothing = 0.4
    sub = body.modifiers.new('subdiv', 'SUBSURF')
    sub.levels = sub.render_levels = 3
    # Pelage hirsute : la surface est bosselée par un bruit fin (silhouette ébouriffée, pas de poils à rendre).
    tex = bpy.data.textures.new('poil', 'CLOUDS')
    tex.noise_scale = FUR_SCALE
    tex.noise_depth = 2
    disp = body.modifiers.new('poil', 'DISPLACE')
    disp.texture = tex
    disp.texture_coords = 'LOCAL'
    disp.strength = FUR_DEPTH
    disp.mid_level = 0.35
    me.skin_vertices[0].data[NAMES.index('ribs')].use_root = True
    me.materials.append(fur_material())
    eye_mat = ic.material('yeux', (0.85, 0.88, 0.70), 0.3, emission=(0.85, 0.92, 0.70), strength=4.0)
    eyes = []
    for _ in range(2):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.016, segments=12, ring_count=8)
        e = bpy.context.active_object
        e.data.materials.append(eye_mat)
        e.parent = root
        eyes.append(e)
    return sc, cam, root, body, eyes


def apply_pose(pose, body, eyes):
    P, R = pose.build()
    me = body.data
    sv = me.skin_vertices[0].data
    for i, n in enumerate(NAMES):
        me.vertices[i].co = P[n]
        mx, mz = R.get(n, (1, 1))
        rw, rh = RADII[n]
        sv[i].radius = (rw * mx, rh * mz)
    me.update()
    sk, fw, up = pose.head_frame
    for e, sy in zip(eyes, (1, -1)):
        e.location = sk + fw * 0.045 + up * 0.022 + Vector((0, sy * 0.034, 0))


def soften_shadow(im):
    """Ombre portée moins dense (comme celles des sprites Flare) et bruit alpha résiduel supprimé."""
    px = im.load()
    for yy in range(im.height):
        for xx in range(im.width):
            r, g, b, a = px[xx, yy]
            if a < 8:
                px[xx, yy] = (0, 0, 0, 0)
            elif a < 252 and max(r, g, b) < 16:
                px[xx, yy] = (r, g, b, int(a * SHADOW))
    return im


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    test = '--test' in sys.argv
    out_dir = Path(args[0]) if args else ROOT / 'client/assets/prerendu'
    out_dir.mkdir(parents=True, exist_ok=True)
    from PIL import Image, ImageEnhance
    sc, cam, root, body, eyes = build_scene()
    pl = ic.placement(cam, RAW_W, RAW_H)
    ax, ay = -pl['left'], -pl['top']          # pixel de l'ancre (pieds) dans l'image brute
    tmp = out_dir / 'raw' if test else Path(tempfile.mkdtemp(prefix='loup'))
    tmp.mkdir(exist_ok=True)
    dirs = [6, 1] if test else range(8)
    cols = [0, 4, 6, 9, 13, 14] if test else range(16)
    imgs = {}
    for d in dirs:
        # Direction Flare d <-> angle de jeu (d-5)*45° ; le loup est modélisé vers +X Blender.
        root.rotation_euler = (0, 0, math.radians((5 - d) * 45))
        for c in cols:
            apply_pose(FRAMES[c], body, eyes)
            path = str(tmp / f'{d}_{c}.png')
            ic.render(path, RAW_W, RAW_H)
            imgs[d, c] = soften_shadow(Image.open(path).convert('RGBA'))
            print('rendu', d, c, flush=True)
    # Recadrage commun sur l'union des poses (marge 2 px).
    L, T, Rr, B = RAW_W, RAW_H, 0, 0
    for im in imgs.values():
        bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        if bb:
            L, T, Rr, B = min(L, bb[0]), min(T, bb[1]), max(Rr, bb[2]), max(B, bb[3])
    if L < 2 or T < 2 or Rr > RAW_W - 2 or B > RAW_H - 2:
        print('ATTENTION : une pose touche le bord de l\'image brute', (L, T, Rr, B), flush=True)
    L, T, Rr, B = max(0, L - 2), max(0, T - 2), min(RAW_W, Rr + 2), min(RAW_H, B + 2)
    cw, ch = Rr - L, B - T
    sheet = Image.new('RGBA', (cw * 16, ch * 8))
    for (d, c), im in imgs.items():
        sheet.alpha_composite(im.crop((L, T, Rr, B)), (c * cw, d * ch))
    rgb = ImageEnhance.Contrast(ImageEnhance.Brightness(sheet.convert('RGB')).enhance(BRIGHT)).enhance(CONTRAST)
    sheet = Image.merge('RGBA', (*rgb.split(), sheet.getchannel('A')))
    q = sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    name = 'loup_test.png' if test else 'loup.png'
    q.save(out_dir / name, optimize=True)
    meta = {'w': cw, 'h': ch, 'height': HEIGHT_PX, 'ox': round((ax - L) / cw, 4), 'oy': round((ay - T) / ch, 4)}
    print(name, meta, (out_dir / name).stat().st_size // 1024, 'Ko')
    if not test:
        mp = out_dir / 'meta.json'
        allm = json.loads(mp.read_text()) if mp.exists() else {}
        allm['loup'] = meta
        mp.write_text(json.dumps(allm, indent=1) + '\n')


if __name__ == '__main__':
    main()
