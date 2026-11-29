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


## Bâtiments et accessoires du bourg

- `maisons_lib.py` : géométrie (murs, colombages, toits, fenêtres, portes), matériaux procéduraux (pierre, torchis, bois, tuiles, ardoise), mobilier, cadrage automatique et export.
- `maisons.py [id ...]` : auberge, forge, maison_garin (extérieur + intérieur), maison_1..4 (extérieur seul). Emprises, portes et meubles lus dans `shared/map.js`.
- `accessoires.py [clé ...]` : puits, tombes (grave, grave_2, grave_3), brasero.
- `verifier_batiments.py <dossier>` : planche contact + losanges de l'emprise superposés (contrôle de position).
- Sorties : `client/assets/prerendu/batiments/<id>/{exterieur,interieur}.png` + `meta.json` (left/top = coin haut-gauche de l'image en pixels monde) ; `_props/<clé>.png` + `_props/meta.json` (ox/oy = point des pieds, coin bas du losange de la case).
- `loup.py` : loup affamé (monstre `loup`) du mode prérendu : modèle, animations (attente, galop, morsure), planche `client/assets/prerendu/loup.png` + entrée `loup` de `meta.json` (≈ 8 min, `--test` pour un aperçu rapide).
