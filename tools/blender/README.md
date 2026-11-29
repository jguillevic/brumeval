# Rendus pré-rendus avec Blender

Comme Baldur's Gate ou Diablo : des modèles 3D, une caméra isométrique fixe, des images rendues.

- Installation (une fois) : `python3 -m venv ~/blender-venv && ~/blender-venv/bin/pip install bpy pillow`
- `iso_common.py` : caméra, lumière, échelle et rendu communs à tous les éléments (à réutiliser tel quel).
- `calibration.py` : vérifie que la projection Blender tombe au pixel près sur celle du jeu.
- Lancer un script : `~/blender-venv/bin/python tools/blender/<script>.py`

## Bâtiments et accessoires du bourg

- `maisons_lib.py` : géométrie (murs, colombages, toits, fenêtres, portes), matériaux procéduraux (pierre, torchis, bois, tuiles, ardoise), mobilier, cadrage automatique et export.
- `maisons.py [id ...]` : auberge, forge, maison_garin (extérieur + intérieur), maison_1..4 (extérieur seul). Emprises, portes et meubles lus dans `shared/map.js`.
- `accessoires.py [clé ...]` : puits, tombes (grave, grave_2, grave_3), brasero.
- `verifier_batiments.py <dossier>` : planche contact + losanges de l'emprise superposés (contrôle de position).
- Sorties : `client/assets/prerendu/batiments/<id>/{exterieur,interieur}.png` + `meta.json` (left/top = coin haut-gauche de l'image en pixels monde) ; `_props/<clé>.png` + `_props/meta.json` (ox/oy = point des pieds, coin bas du losange de la case).
