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

Les planches sortent en grille : lancer ensuite scripts/prerendu-serrer.py (planches serrées, moins de mémoire graphique).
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
#   v : facteur de valeur, cap : plafond doux de la valeur (ternit les galons), lift : mélange vers le blanc (0..1).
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

# --- Habitants anonymes (clés « villageois_<type> », le serveur les choisit via `sprite`) ------------
# Sept ans de cendre : tissus usés, couleurs de terre éteintes, rien de vif. Silhouettes distinctes
# des sept PNJ nommés (gardes en casque de fer et non en coiffe de mailles bleuie, pas de robe blanche, pas d'ocre vif…).
WOOD = {'hue': 30, 's': 0.5, 'v': 0.85}
VILLAGEOIS = {
    # Paysan : chemise de lin bis, braies brunes, bottes usées, hachette de bûcheron.
    'villageois_paysan': {'avatar': 'male', 'height': 49, 'layers': [
        ('head', 'head_short', {'s': 0.75, 'v': 0.95}),
        ('chest', 'cloth_shirt', {'hue': 42, 's': 0.42, 'v': 1.05}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'cloth_pants', {'hue': 26, 's': 1.1, 'v': 1.05}),
        ('feet', 'leather_boots', {'hue': 25, 's': 0.45, 'v': 0.65}),
        ('main', 'hand_axe', {'s': 0.6, 'v': 0.9}),
    ]},
    # Paysanne : chemise bise, corselet de cuir brun, jupe de guède délavée (bleu-gris).
    'villageois_paysanne': {'avatar': 'female', 'height': 46, 'layers': [
        ('head', 'head_long', SKIN),
        ('chest', 'cloth_shirt', {'hue': 45, 's': 0.3, 'v': 1.15}),
        ('chest', 'leather_chest', {'hue': 26, 's': 0.6, 'v': 0.95}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'mage_skirt_alt1', {'hue': 212, 's': 0.45, 'v': 1.3, 'cap': 0.5}),
        ('feet', 'cloth_sandals', {'hue': 25, 's': 0.45, 'v': 0.6}),
    ]},
    # Garde du bourg : casque de fer terne, haubert bruni, braies garance passée, vouge (hache d'infanterie
    # Flare ternie : le grand bâton Flare porte des cristaux aux deux bouts) ; main gauche libre pour la lanterne.
    'villageois_garde': {'avatar': 'male', 'height': 51, 'layers': [
        ('head', 'plate_helm', {'hue': 35, 's': 0.12, 'v': 1.1, 'cap': 0.6}),
        ('chest', 'chain_cuirass', {'hue': 32, 's': 0.12, 'v': 1.35, 'cap': 0.75}),
        ('hands', 'leather_gloves', {'hue': 24, 's': 0.55, 'v': 0.8}),
        ('legs', 'cloth_pants', {'hue': 4, 's': 1.3, 'v': 1.0}),
        ('feet', 'leather_boots', {'hue': 24, 's': 0.5, 'v': 0.6}),
        ('main', 'infantry_axe', {'s': 0.55, 'v': 0.9}),
    ]},
    # Seconde variante : mailles plus sombres, braies et gants vert-de-gris.
    'villageois_garde.1': {'avatar': 'male', 'height': 51, 'layers': [
        ('head', 'plate_helm', {'hue': 200, 's': 0.1, 'v': 1.0, 'cap': 0.55}),
        ('chest', 'chain_cuirass', {'hue': 200, 's': 0.08, 'v': 1.2, 'cap': 0.7}),
        ('hands', 'leather_gloves', {'hue': 40, 's': 0.35, 'v': 0.7}),
        ('legs', 'cloth_pants', {'hue': 95, 's': 0.9, 'v': 0.95}),
        ('feet', 'leather_boots', {'hue': 30, 's': 0.35, 'v': 0.55}),
        ('main', 'infantry_axe', {'s': 0.4, 'v': 0.8}),
    ]},
    # Boulanger : chemise et tablier (gilet) farinés, avant-bras nus, braies grises.
    'villageois_boulanger': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'head_short', {'s': 0.6, 'v': 1.05}),
        ('chest', 'cloth_shirt', {'hue': 40, 's': 0.15, 'v': 1.3, 'lift': 0.2}),
        ('chest', 'leather_chest', {'hue': 42, 's': 0.12, 'v': 1.7, 'lift': 0.35}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'cloth_pants', {'hue': 30, 's': 0.3, 'v': 1.2}),
        ('feet', 'cloth_sandals', {'hue': 28, 's': 0.4, 'v': 0.7}),
    ]},
    # Marchand : pourpoint autrefois vert canard, passé, à col galonné ; braies sombres, bottes.
    'villageois_marchand': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'head_short', {'s': 0.75, 'v': 0.95}),
        ('chest', 'mage_vest_alt2', {'hue': 170, 's': 0.6, 'v': 1.3, 'cap': 0.5}),
        ('hands', 'cloth_gloves', {'hue': 30, 's': 0.35, 'v': 0.8}),
        ('legs', 'cloth_pants', {'hue': 30, 's': 0.25, 'v': 0.75}),
        ('feet', 'leather_boots', {'hue': 22, 's': 0.55, 'v': 0.7}),
    ]},
    # Lavandière : fichu de toile, chemise blanc-gris aux manches retroussées (avant-bras nus),
    # jupe grise, battoir de bois.
    'villageois_lavandiere': {'avatar': 'female', 'height': 47, 'layers': [
        ('head', 'leather_hood', {'s': 0.35, 'v': 1.6, 'lift': 0.15}),
        ('chest', 'cloth_shirt', {'hue': 200, 's': 0.1, 'v': 1.3, 'lift': 0.18}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'mage_skirt', {'hue': 30, 's': 0.22, 'v': 0.95}),
        ('feet', 'default_feet', SKIN),
        ('main', 'club', WOOD),
    ]},
    # Vieillard : plus petit (voûté), capuchon gris de cendre, longue cotte grise, bâton noueux.
    'villageois_vieillard': {'avatar': 'male', 'height': 45, 'layers': [
        ('head', 'leather_hood', {'s': 0.2, 'v': 1.5}),
        ('chest', 'mage_vest_alt1', {'hue': 32, 's': 0.1, 'v': 2.0, 'cap': 0.55}),
        ('hands', 'cloth_gloves', {'hue': 30, 's': 0.15, 'v': 0.7}),
        ('legs', 'mage_skirt_alt1', {'hue': 32, 's': 0.1, 'v': 2.0, 'cap': 0.52}),
        ('feet', 'cloth_sandals', {'hue': 28, 's': 0.3, 'v': 0.6}),
        ('main', 'staff', {'hue': 26, 's': 0.45, 'v': 0.7}),
    ]},
    # Moine : froc et capuchon brun-noir, sandales, mains vides.
    'villageois_moine': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'mage_hood', {'s': 0.55, 'v': 0.6}),
        ('chest', 'mage_vest', {'hue': 22, 's': 0.45, 'v': 0.62}),
        ('hands', 'mage_sleeves', {'hue': 22, 's': 0.45, 'v': 0.62}),
        ('legs', 'mage_skirt', {'hue': 22, 's': 0.45, 'v': 0.6}),
        ('feet', 'cloth_sandals', {'hue': 25, 's': 0.4, 'v': 0.55}),
    ]},

    # --- Variantes, pour qu'une foule d'une vingtaine d'habitants ne se répète pas ---
    # Paysan (2) : chemise vert de sauge passé, braies bises, gourdin.
    'villageois_paysan.1': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'head_short', {'s': 0.65, 'v': 0.9}),
        ('chest', 'cloth_shirt', {'s': 0.5, 'v': 1.2}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'cloth_pants', {'hue': 35, 's': 0.45, 'v': 0.95}),
        ('feet', 'leather_boots', {'hue': 25, 's': 0.4, 'v': 0.6}),
        ('main', 'club', WOOD),
    ]},
    # Paysan (3) : capuchon de bure, chemise rouille passée, braies grises, sandales, mains nues.
    'villageois_paysan.2': {'avatar': 'male', 'height': 48, 'layers': [
        ('head', 'leather_hood', {'s': 0.55, 'v': 1.15}),
        ('chest', 'cloth_shirt', {'hue': 18, 's': 0.8, 'v': 1.15}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'cloth_pants', {'hue': 40, 's': 0.15, 'v': 1.15}),
        ('feet', 'cloth_sandals', {'hue': 25, 's': 0.45, 'v': 0.6}),
    ]},
    # Paysanne (2) : chemise bise, corselet gris sombre, jupe moutarde éteinte.
    'villageois_paysanne.1': {'avatar': 'female', 'height': 47, 'layers': [
        ('head', 'head_long', SKIN),
        ('chest', 'cloth_shirt', {'hue': 40, 's': 0.2, 'v': 1.2}),
        ('chest', 'leather_chest', {'hue': 220, 's': 0.1, 'v': 0.8}),
        ('hands', 'default_hands', SKIN),
        ('legs', 'mage_skirt', {'hue': 44, 's': 0.75, 'v': 1.05, 'cap': 0.55}),
        ('feet', 'cloth_sandals', {'hue': 25, 's': 0.45, 'v': 0.6}),
    ]},
    # Paysanne (3) : robe à col (corsage et jupe) mauve cendré, bras couverts.
    'villageois_paysanne.2': {'avatar': 'female', 'height': 46, 'layers': [
        ('head', 'head_long', SKIN),
        ('chest', 'mage_vest_alt2', {'hue': 295, 's': 0.2, 'v': 1.35, 'cap': 0.45}),
        ('hands', 'cloth_gloves', {'hue': 300, 's': 0.15, 'v': 0.8}),
        ('legs', 'mage_skirt_alt2', {'hue': 295, 's': 0.18, 'v': 1.3, 'cap': 0.45}),
        ('feet', 'cloth_sandals', {'hue': 25, 's': 0.45, 'v': 0.6}),
    ]},
    # Garde (3) : brigandine de cuir brun par-dessus les mailles, braies ocre sale.
    'villageois_garde.2': {'avatar': 'male', 'height': 51, 'layers': [
        ('head', 'plate_helm', {'hue': 30, 's': 0.15, 'v': 0.95, 'cap': 0.55}),
        ('chest', 'chain_cuirass', {'hue': 30, 's': 0.1, 'v': 1.2, 'cap': 0.7}),
        ('chest', 'leather_chest', {'hue': 22, 's': 0.55, 'v': 1.15}),
        ('hands', 'leather_gloves', {'hue': 22, 's': 0.5, 'v': 0.7}),
        ('legs', 'cloth_pants', {'hue': 38, 's': 0.9, 'v': 1.1}),
        ('feet', 'leather_boots', {'hue': 24, 's': 0.45, 'v': 0.55}),
        ('main', 'infantry_axe', {'s': 0.45, 'v': 0.85}),
    ]},
    # Marchand (2) : pourpoint lie-de-vin passé, braies brunes.
    'villageois_marchand.1': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'head_short', {'s': 0.7, 'v': 1.0}),
        ('chest', 'mage_vest_alt2', {'hue': 348, 's': 0.42, 'v': 1.2, 'cap': 0.45}),
        ('hands', 'cloth_gloves', {'hue': 30, 's': 0.3, 'v': 0.75}),
        ('legs', 'cloth_pants', {'hue': 28, 's': 0.5, 'v': 0.9}),
        ('feet', 'leather_boots', {'hue': 22, 's': 0.5, 'v': 0.65}),
    ]},
    # Apprenti forgeron : torse nu (la chaleur de la forge), culotte de cuir, marteau de guerre terni.
    'villageois_forgeron_apprenti': {'avatar': 'male', 'height': 49, 'layers': [
        ('head', 'head_short', {'s': 0.7, 'v': 0.95}),
        ('chest', 'default_chest', {'s': 0.5, 'v': 0.78}),  # peau ternie de suie
        ('hands', 'default_hands', SKIN),
        ('legs', 'leather_pants', {'hue': 25, 's': 0.45, 'v': 1.05}),
        ('feet', 'leather_boots', {'hue': 22, 's': 0.4, 'v': 0.55}),
        ('main', 'war_hammer', {'s': 0.4, 'v': 0.85}),
    ]},
    # Chasseur : tête nue, cuir vert-brun de sous-bois, arc court.
    'villageois_chasseur': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'head_short', {'s': 0.75, 'v': 0.9}),
        ('chest', 'leather_chest', {'hue': 75, 's': 0.45, 'v': 1.1}),
        ('hands', 'leather_gloves', {'hue': 30, 's': 0.45, 'v': 0.75}),
        ('legs', 'leather_pants', {'hue': 40, 's': 0.45, 'v': 0.9}),
        ('feet', 'leather_boots', {'hue': 28, 's': 0.45, 'v': 0.65}),
        ('main', 'shortbow', {'hue': 30, 's': 0.55, 'v': 0.9}),
    ]},
    # Pèlerin : large capuchon et pèlerine bleu ardoise délavé, bottes de route, bourdon (bâton).
    'villageois_pelerin': {'avatar': 'male', 'height': 50, 'layers': [
        ('head', 'mage_hood_alt1', {'s': 0.3, 'v': 1.45, 'cap': 0.6}),
        ('chest', 'mage_vest_alt1', {'hue': 212, 's': 0.22, 'v': 1.6, 'cap': 0.5}),
        ('hands', 'cloth_gloves', {'hue': 30, 's': 0.3, 'v': 0.7}),
        ('legs', 'mage_skirt_alt1', {'hue': 212, 's': 0.2, 'v': 1.5, 'cap': 0.48}),
        ('feet', 'leather_boots', {'hue': 25, 's': 0.4, 'v': 0.6}),
        ('main', 'staff', {'hue': 30, 's': 0.5, 'v': 0.85}),
    ]},
    # Mendiant : haillons gris-brun sales, jambes et pieds nus, plus petit ; planche désaturée.
    'villageois_mendiant': {'avatar': 'male', 'height': 47, 'sat': 0.75, 'layers': [
        ('head', 'head_short', {'s': 0.5, 'v': 0.85}),
        ('chest', 'cloth_shirt', {'hue': 35, 's': 0.25, 'v': 0.8}),
        ('hands', 'default_hands', {'s': 0.5, 'v': 0.8}),
        ('legs', 'default_legs', {'hue': 30, 's': 0.3, 'v': 0.75}),
        ('feet', 'default_feet', {'s': 0.55, 'v': 0.8}),
    ]},
}
CHARS.update(VILLAGEOIS)

# Planches désormais rendues en 3D (corps, armature et animations Flare habillés dans Blender) par
# tools/blender/personnages_flare.py : on ne les régénère plus ici sauf demande explicite (les entrées
# ci-dessus restent comme version de repli).
MODELES_3D = {'npc_garin', 'npc_bertil', 'npc_melis', 'npc_fennec', 'npc_aldegonde', 'villageois_garde',
              'villageois_garde.1', 'villageois_garde.2', 'villageois_boulanger', 'villageois_lavandiere'}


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
    if 'cap' in rc:  # ternit les reflets (galons clairs) : au-delà de 0,8 × cap, pente 1/4
        k = rc['cap'] * 0.8
        v2 = np.where(v2 > k, k + (v2 - k) * 0.25, v2)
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
    only = sys.argv[3:] or [k for k in CHARS if k not in MODELES_3D]
    for k in only:
        if k in MODELES_3D:
            print(f'attention : {k} est normalement rendu par tools/blender/personnages_flare.py (planche 3D écrasée)')
    meta_path = out_dir / 'meta.json'
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    for key in only:
        meta[key] = build(root, key, CHARS[key], orders, out_dir)
        print(key, meta[key], (out_dir / f'{key}.png').stat().st_size // 1024, 'Ko')
    meta_path.write_text(json.dumps(meta, indent=1) + '\n')


if __name__ == '__main__':
    main()
