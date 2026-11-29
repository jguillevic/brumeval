# Rendus pré-rendus avec Blender

Comme Baldur's Gate ou Diablo : des modèles 3D, une caméra isométrique fixe, des images rendues.

- Installation (une fois) : `python3 -m venv ~/blender-venv && ~/blender-venv/bin/pip install bpy pillow`
- `iso_common.py` : caméra, lumière, échelle et rendu communs à tous les éléments (à réutiliser tel quel).
- `calibration.py` : vérifie que la projection Blender tombe au pixel près sur celle du jeu.
- Lancer un script : `~/blender-venv/bin/python tools/blender/<script>.py`
- `loup.py` : loup affamé (monstre `loup`) du mode prérendu : modèle, animations (attente, galop, morsure), planche `client/assets/prerendu/loup.png` + entrée `loup` de `meta.json` (≈ 8 min, `--test` pour un aperçu rapide).
