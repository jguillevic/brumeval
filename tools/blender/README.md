# Rendus pré-rendus avec Blender

Comme Baldur's Gate ou Diablo : des modèles 3D, une caméra isométrique fixe, des images rendues.

- Installation (une fois) : `python3 -m venv ~/blender-venv && ~/blender-venv/bin/pip install bpy pillow`
- `iso_common.py` : caméra, lumière, échelle et rendu communs à tous les éléments (à réutiliser tel quel).
- `calibration.py` : vérifie que la projection Blender tombe au pixel près sur celle du jeu.
- Lancer un script : `~/blender-venv/bin/python tools/blender/<script>.py`
- `eglise.py` : l'Église de la Veille (nef + clocher-porche à flèche), vues extérieure et intérieure ; `rapide` pour un essai à basse qualité.
- `mausolee.py [--rapide]` : le mausolée des abbés (`mausolee_glas`, entrée de la crypte du Glas), chapelle funéraire gothique aux matériaux de l'église (importés d'`eglise.py`), portail à l'est éclairé par la veilleuse, extérieur + ombre (fermé, sans intérieur) ; ≈ 40 s. Passer ensuite `python3 -I scripts/batiments-alleger.py client/assets/prerendu/batiments mausolee_glas`.
- `crypte.py [clé ou préfixe* ...] [--samples N]` : décor de la crypte du Glas dans `_props` : sols de chaque salle (`crypte_sol`, `crypte_cendre`, `crypte_pas_*`, `crypte_sol_os`, `crypte_tombale`, `crypte_eau`, `crypte_brut`), murs à couronnement et murs bas, remblai, ossuaire, chapelle noyée, niches, soupiraux, escalier, grille, tombeaux, linceuls, cierges, objets à examiner (`lore_<id>`) ; liste complète en tête du script, ≈ 40 s. Mobilier des salles (bénitier, bancs, ex-voto, tas d'os, murets de crânes, autel, retable, enfeus, gisants, râteliers, coffres, lits, bannières… ; sols jonchés `crypte_os_eboulis`, `crypte_trainee_*`, `crypte_armes_sol`…) ; salles resserrées : `crypte_lutrin`, `crypte_brasero` (braises émissives, la flamme vient du jeu), `crypte_cranes_pile`, `crypte_caisses` : aide `Pose` (objet modelé contre le mur nord, posé contre le mur n, s, o ou e de sa case). Placements imposés, collisions (`bloque`, `alcove`), sols (`sol`) et lumières : `CRYPTE_DRESSING` de `shared/map.js`. Puis `python3 scripts/atlas-props.py`. Choix par case : `cryptKey` de `client/prerendu-decor.js`.

## Format attendu par le jeu (mode prérendu)

Chargé automatiquement par `client/prerendu-batiments.js` (aucun code à ajouter) :

- `client/assets/prerendu/batiments/<id>/exterieur.png` + `ombre.png` (+ `interieur.png` facultatif) et `meta.json` :
  `{"id": "<id de shared/map.js>", "exterieur": {"left", "top", "width", "height"}, "ombre": {...}, "interieur": {...},
  "origine": {"x0", "y0"}}`
  où `left`/`top` = coin haut-gauche de l'image dans le repère du monde (pixels), donné par `iso_common.placement()`,
  et `origine` = coin (x0, y0) de l'emprise dans `shared/map.js` au moment du rendu (pour déplacer le rendu si le bâtiment bouge).
  Champs facultatifs : `"lore": ["<id d'écrit>"]` (icône remplacée par le rendu), `"flammes": {"<étiquette du feu>": hauteur}`.
- L'extérieur est découpé en bandes de 32 px pour le tri avec les personnages : rien ne doit dépasser l'empreinte au sol
  et l'extérieur n'a PAS d'ombre portée au sol (seulement l'ombrage du bâtiment sur lui-même). L'ombre portée est à part
  dans `ombre.png` (même cadrage, noir + alpha ≈ 0,45–0,48), calque de sol posé sous les personnages et les objets
  (`iso_common.shadow_layer`, `maisons_lib.render_shadow` : bâtiment invisible à la caméra, capteur d'ombre). L'intérieur : murs du fond (bords nord et ouest) en pleine hauteur,
  les autres arasés, transparent hors de l'empreinte : son alpha sert aussi de masque d'obscurité.
- Objets isolés : `client/assets/prerendu/batiments/_props/<clé>.png` + `_props/meta.json` `{"<clé>": {"ox", "oy"}}`,
  (ox, oy) = pixel du point au sol, posé au centre de la case. Clés : `puits`, `grave`, `tree`, `wall`, `f_<meuble>`,
  `lore_<genre>` ; variantes `<clé>.1`, `<clé>.2`… tirées au hasard (stable) par case. Pas d'ombre portée au sol,
  seulement une légère ombre de contact sous l'objet.


## Bâtiments et accessoires du bourg

- `maisons_lib.py` : géométrie (murs, colombages, toits, fenêtres, portes), matériaux procéduraux (pierre, torchis, bois, tuiles, ardoise), mobilier, cadrage automatique et export.
- `maisons.py [id ...] [--sans-interieur]` : auberge, forge, maison_garin (extérieur + intérieur), maison_1..4 (extérieur seul). Emprises, portes et meubles lus dans `shared/map.js`.
- `accessoires.py [clé ...]` : puits, tombes (grave, grave.1, grave.2), brasero.
- `bourg.py [modele|modele_a ...] [--rapide] [--sortie dossier]` : modèles réutilisables du grand bourg
  (`docs/village-spec.md` §1) : masure, maison_petite, maison, maison_haute, maison_pierre, grange, ecurie, tour_garde,
  boulangerie, echoppe ; dossiers `<id>_a`, `<id>_b` (géométrie transposée), coin à (0, 0), `meta.json` avec
  `modele`, `orientation`, `taille`, `porte`, `meubles` (entrées), `variantes` (maison, maison_petite : `<id>_<o>.1`).
  Une graine par modèle / orientation / variante fait varier fenêtres, volets, enduit, cheminée, mousse. ≈ 1 h 30 sur 2 fils.
- `bourg_decor.py [clé ...]` : objets de décor (§2) dans `_props` : etal(.1, .2), charrette, tonneaux, caisses,
  botte_foin, tas_bois, banc, abreuvoir, lanterne, arbre_village(.1, .2), palissade_x/_y, linge, potager, fontaine,
  pilori, gibet ; `cases` pour les objets de plusieurs cases, `bloquant: false` (potager), `lumiere` (réverbère).
- `verifier_bourg.py <dossier>` : surcouches (emprise, porte, meubles) et planches contact des modèles et du décor.
- `verifier_batiments.py <dossier> [id ...]` : planche contact + losanges de l'emprise superposés (contrôle de position) ; emprises lues via `buildWorld` de `shared/map.js`, ramenées à `meta.origine`.
- Sorties : `client/assets/prerendu/batiments/<id>/{exterieur,ombre,interieur}.png` + `meta.json` (left/top = coin haut-gauche de l'image en pixels monde) ; `_props/<clé>.png` + `_props/meta.json` (ox/oy = point des pieds, au centre de la case).
- Rendus sur 2 fils (CPU) : église ≈ 6 min (`eglise.py exterieur`), maisons ≈ 18 min.
- `personnages_flare.py [clé ...] [--test] [--sortie DOSSIER]` (+ `personnages_lib.py`) : PNJ et habitants en 3D
  à partir des modèles de Flare (`art_src/` : corps HumanMale/HumanFemale, armatures, action de 32 images dont
  attente 1-4, course 5-12, frappe 13-16). Vêtements (coques gonflées du corps, jupes/tabliers à poids mêlés
  hanche/cuisses), objets rigides attachés aux os, lanternes suspendues, retouches de pose (dos voûté, échelle des os
  pour l'enfant). Clés : `npc_garin`, `npc_bertil`, `npc_melis`, `npc_fennec`, `npc_aldegonde`, `villageois_garde`
  (+ `.1`, `.2`), `villageois_boulanger`, `villageois_lavandiere` ; planches et entrées de `meta.json` aux conventions
  de `scripts/prerendu-atlas.py` (≈ 7 min par planche sur 2 fils). Les `.blend` de Flare sont récupérés par un clone
  partiel dans `~/.cache/brumeval-flare/fg` (variable `FLARE_ART_CACHE`), hors du dépôt. Licence : CC-BY-SA 3.0.
- `loup.py` : loup affamé (monstre `loup`) du mode prérendu : modèle, animations (attente, galop, morsure), planche `client/assets/prerendu/loup.png` + entrée `loup` de `meta.json` (≈ 8 min, `--test` pour un aperçu rapide).

## Icônes d'objets (sac, commerce, mannequin)

- `icones.py [id ...] [--rapide] [--atlas-seul]` : icônes des objets du sac, rendues une par une puis rangées dans
  UN atlas `client/assets/icones/objets.webp` + `objets.json` (`{"taille": [W, H], "cadres": {id: [x, y, w, h]}}`),
  lu par `client/icones-objets.js` (repli automatique sur le SVG de `client/icons.js` pour tout objet sans rendu).
- Rendus maîtres gardés dans `tools/blender/icones/<id>.png` : un lot suivant ne rend que ses objets, l'atlas est
  reconstruit avec tous. Planche contact `tools/blender/icones/planche.png` (relue dans le WebP final, cases du sac à
  taille réelle 32 px et ×2) : c'est elle qu'on regarde pour juger, pas les images une à une.
- `icones_actions.py [id ...] [--rapide] [--atlas-seul]` : icônes de la barre d'action (sorts, capacités, tir,
  potion), script frère qui importe `icones.py` (même scène, mêmes lumières, mêmes matériaux, même étalonnage) ;
  carrés de 128 px, objets longs couchés en diagonale, halo de couleur sous les sorts, liseré chaud `rehaut` en plus.
  Atlas `client/assets/icones/actions.webp` + `actions.json`, lu par `client/icones-actions.js` ; rendus maîtres et
  planche (sur un bouton de la barre, taille réelle et ×2) dans `tools/blender/icones_actions/`. L'attaque n'a pas
  d'icône à elle : le client montre l'arme tenue (atlas des objets, tournée de 45°), ou le poing à mains nues.
- `icones_actions_retouches.py` (Pillow seul, sans `bpy`) : icônes faites par retouche d'un rendu maître quand Blender
  n'est pas sous la main (Arme spirituelle : la masse du sac, repeinte en lumière dorée avec un halo), puis l'atlas
  reconstruit comme `atlas()`. Lancer `icones_actions.py` sans argument referait l'atlas sans perdre ces icônes (les
  rendus maîtres sont dans le dossier), mais à refaire en vraie scène au prochain passage dans Blender.
- Base de scène : objet modelé debout, face vers -Y, centré ; caméra orthographique de face un peu de trois-quarts
  (`az`, `el` renvoyés par la fonction de l'objet), cadrée au plus serré ; image logée sans déformation dans le
  gabarit `GABARITS` de `shared/inventaire.js` (w × h cases, `PX` = 64 px par case, soit ×2 de la case CSS du sac).
  Fond transparent, pas d'ombre portée (le CSS en ajoute une). Lune pâle du haut-gauche (couleur de `iso_common`),
  contre-jour et chaleur discrets, ciel couvert visible dans les seuls reflets (sinon l'acier paraît en plastique).
- Ambiance « crasseuse » (lot 3, appliquée à tous) : `patine` assombrit les creux (occlusion), use les arêtes et
  tache de crasse ; étalonnage final `etalonner` (désaturé, plus sombre, teinte terreuse) puis léger renforcement.
  `rasant: True` dans le dict renvoyé couche la lune pour les vêtements posés à plat.
- `ICONES_BRUTS=<dossier>` garde les rendus bruts (avant étalonnage) pour régler celui-ci sans re-rendre.
- Vêtements souples : `etoffe(nom, contour, mat, raideur, masse, retrait, ...)` découpe un patron plat, le lâche
  sur un sol bosselé invisible et le simule en vrai tissu (modificateur Cloth de Blender, figé ensuite, épaissi
  et lissé) : plis et retombées naturels au lieu d'un coussin gonflé. Les cuirs bouillis restent rigides (`coussin`).
- Objets rendus : lot d'essai (`epee_longue`, `potion_soins`, `arc_court`, `chandelle`, `eclat_cloche`), lot 2 des armes
  (`dague`, `rapiere`, `masse`, `baton`, `arc_long`, `hache`, `marteau`, `arbalete_legere`), lot 3 des armures,
  vêtements et accessoires portés (`robe`, `armure_cuir`, `cuir_cloute`, `chemise_mailles`, `cotte_mailles`,
  `bouclier`, `chaperon`, `cape`, `gants_cuir`, `bottes`, `ceinture`, `chapelet`, `anneau_fer`), lot 4 des objets du
  quotidien, des écrits de la besace et de l'or (`sel`, `pierre_aiguiser`, `clochette`, `pain_benit`, `dent_loup`,
  `os_grave`, `tablier_aubin`, `lettre_regent`, `demi_denier`, `lettre_miroir`, `meche_cousue`, `carnet_anselme`, `or`,
  ce dernier affiché à côté de la bourse). Tous les objets du jeu ont désormais leur rendu.
- Pour ajouter un objet : une fonction qui modèle l'objet (aides `loft`, `ring`, `cyl`, `torus`, `feuille`, `piece`,
  matériaux `mat_*`, dont `mat_mat` pour une matière simple et salie)
  et l'entrée dans `OBJETS`. Un lot de 5 objets se rend en quelques dizaines de secondes sur 4 fils ; un vêtement simulé, une à deux minutes.

## Portraits

Les essais de portraits rendus dans Blender (bustes procéduraux sur les modèles de Flare) ont été abandonnés : le script et les images
provisoires ont été retirés. Les portraits viennent de Battle for Wesnoth, voir `tools/portraits/wesnoth.py`.
