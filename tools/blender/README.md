# Rendus pré-rendus avec Blender

Comme Baldur's Gate ou Diablo : des modèles 3D, une caméra isométrique fixe, des images rendues.

- Installation (une fois) : `python3 -m venv ~/blender-venv && ~/blender-venv/bin/pip install bpy pillow`
- `iso_common.py` : caméra, lumière, échelle et rendu communs à tous les éléments (à réutiliser tel quel).
- `calibration.py` : vérifie que la projection Blender tombe au pixel près sur celle du jeu.
- Lancer un script : `~/blender-venv/bin/python tools/blender/<script>.py`
- `eglise.py` : l'Église de la Veille (nef + clocher-porche à flèche), vues extérieure et intérieure ; `rapide` pour un essai à basse qualité.

## Format attendu par le jeu (mode prérendu)

Chargé automatiquement par `client/prerendu-batiments.js` (aucun code à ajouter) :

- `client/assets/prerendu/batiments/<id>/exterieur.png` (+ `interieur.png` facultatif) et `meta.json` :
  `{"id": "<id de shared/map.js>", "exterieur": {"left", "top", "width", "height"}, "interieur": {...}}`
  où `left`/`top` = coin haut-gauche de l'image dans le repère du monde (pixels), donné par `iso_common.placement()`.
  Champs facultatifs : `"lore": ["<id d'écrit>"]` (icône remplacée par le rendu), `"flammes": {"<étiquette du feu>": hauteur}`.
- L'extérieur est découpé en bandes de 32 px pour le tri avec les personnages : rien ne doit dépasser l'empreinte au sol
  (sauf l'ombre portée, dessinée sous les personnages). L'intérieur : murs du fond (bords nord et ouest) en pleine hauteur,
  les autres arasés, transparent hors de l'empreinte : son alpha sert aussi de masque d'obscurité.
- Objets isolés : `client/assets/prerendu/batiments/_props/<clé>.png` + `_props/meta.json` `{"<clé>": {"ox", "oy"}}`,
  (ox, oy) = pixel du point au sol, posé au centre de la case. Clés : `puits`, `grave`, `tree`, `wall`, `f_<meuble>`,
  `lore_<genre>` ; variantes `<clé>.1`, `<clé>.2`… tirées au hasard (stable) par case.
