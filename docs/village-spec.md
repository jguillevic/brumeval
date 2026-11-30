# Cendrefort, version « grand bourg » — spécification commune

Objectif : un village de départ dense, grand et vivant (l'esprit d'un village de départ de RPG isométrique
classique), mais **original** : c'est Cendrefort, bourg fortifié autour de son église, frappé par la cendre du Glas.

Trois chantiers en parallèle, qui se rejoignent par ce document :
- **A — plan et vie** : carte, placement des bâtiments et objets, villageois et leurs routines, intégration client/serveur.
- **B — rendus Blender** : modèles de bâtiments réutilisables et objets de décor.
- **C — habitants** : planches de sprites pré-rendus pour les villageois anonymes.

## 1. Modèles de bâtiments (chantier B les rend, chantier A les place)

Un **modèle** est rendu une seule fois, son coin (x0, y0) à l'origine (0, 0) ; A peut en poser **plusieurs
exemplaires** n'importe où (les images se recalent par translation, voir `origine` dans `meta.json`).
La caméra est fixe : chaque modèle existe en deux **orientations** :
- `_a` : grand côté le long de x, **porte sur le bord y = y1** (face gauche, visible) ;
- `_b` : grand côté le long de y, **porte sur le bord x = x1** (face droite, visible).

Dimensions données pour `_a` en (largeur x × profondeur y) ; `_b` les échange. Porte : position le long du bord,
comptée depuis l'angle (0 = coin x0 pour `_a`, coin y0 pour `_b`).

| id | taille `_a` | porte | entrée | description |
|---|---|---|---|---|
| `masure` | 4 × 3 | 1 | fermée | pauvre maison basse, toit de **chaume**, murs de torchis |
| `maison_petite` | 4 × 4 | 1 | fermée | colombages, un niveau, tuiles |
| `maison` | 5 × 4 | 2 | fermée | colombages, deux niveaux, tuiles, cheminée |
| `maison_haute` | 6 × 5 | 2 | fermée | colombages, deux niveaux + comble, encorbellement, lucarne |
| `maison_pierre` | 5 × 5 | 2 | fermée | pierre, toit d'ardoise, volets |
| `grange` | 8 × 5 | 3 | fermée | grange en planches sur soubassement de pierre, grandes portes, chaume ou tuiles |
| `ecurie` | 7 × 4 | 3 | fermée | écurie, façade de stalles ouvertes (planches), toit de tuiles |
| `tour_garde` | 3 × 3 | 1 | fermée | tour de guet en pierre, haute, toit conique d'ardoise ; même rendu pour `_a` et `_b` |
| `boulangerie` | 6 × 5 | 2 | **entrée** | colombages, four à pain en saillie ; intérieur : four, pétrin, comptoir, étagères à pains |
| `echoppe` | 5 × 5 | 2 | **entrée** | boutique d'un marchand ; intérieur : comptoir, étagères, coffres, tonneaux |

Mobilier des intérieurs (`boulangerie`, `echoppe`), positions relatives au coin (0, 0) en orientation `_a`
(en `_b`, échanger x et y) : le chantier B choisit, et les écrit dans `meta.json` sous
`"meubles": [{"type": "...", "x": .., "y": ..}]` pour que A bloque les bonnes cases.

Fichiers : `client/assets/prerendu/batiments/<id>_<a|b>/` → `exterieur.png`, `ombre.png`, `interieur.png` (si entrée),
`meta.json` = `{ "id", "modele": "<id>", "orientation": "a|b", "taille": [w, h], "porte": [x, y],
"origine": {"x0": 0, "y0": 0}, "exterieur": {...}, "ombre": {...}, "interieur": {...}?, "meubles": [...]? }`.
Hauteurs réalistes : personnage ≈ 1,2 unité ; mêmes réglages `tools/blender/iso_common.py` que l'existant.

## 2. Objets de décor (B les rend, A les place)

`client/assets/prerendu/batiments/_props/<clé>.png` + entrée dans `_props/meta.json` : `{"ox", "oy"}` = pied au
**centre de la première case**, et, pour les objets de plusieurs cases, `"cases": [[0,0],[1,0]]` (relatives).
Variantes : `<clé>.1`, `<clé>.2`… Clés attendues :
`etal` (étal de marché à auvent, 2×1, variantes : légumes, tissus, poteries), `charrette` (2×1), `tonneaux`,
`caisses`, `botte_foin`, `tas_bois`, `banc`, `abreuvoir` (2×1), `lanterne` (réverbère à lanterne, 1 case, bloquant ;
A y ajoute une lumière), `arbre_village` (feuillu, 3 variantes, 1 case), `palissade_x` et `palissade_y` (segment de
clôture le long de x / de y), `linge` (corde à linge sur poteaux, 2×1), `potager` (carré de légumes, 1 case,
**non bloquant**), `fontaine` (2×2), `pilori` (1 case, ambiance sombre), `gibet` (optionnel, très sombre).
Les objets bloquants occupent leurs cases ; `potager` est franchissable.

## 3. Habitants anonymes (C dessine, A les anime)

Planches au même format que les PNJ existants (`client/assets/prerendu/npc_*.png`, 8 directions × 16 images),
clés `villageois_<type>` : `paysan`, `paysanne`, `garde` (×2 variantes de couleur), `boulanger`, `marchand`,
`lavandiere`, `vieillard`, `moine`. Côté client, `prerenduKey` prend `data.sprite` s'il est fourni
(sinon `npc_<key>`), pour que le serveur choisisse la planche d'un villageois.

## 4. Vie du bourg (A)

- Plan : enceinte avec **portes fortifiées** (tours de garde), une **grand-rue**, une **place du marché**
  (étals, fontaine), le **parvis de l'église** (existant), des **ruelles**, des **potagers**, une **grange** et une
  **écurie** côté champs, quelques **arbres** dans le bourg. Densité : rues de 2 à 3 cases, maisons serrées le long
  des rues, mais toujours une case libre entre deux bâtiments.
- Les bâtiments et PNJ existants restent (église, auberge, forge, maison de Garin, les 7 PNJ et leur histoire).
- 15 à 25 villageois anonymes : un logis (porte d'une maison), un lieu de travail (étal, grange, champ, ronde),
  l'auberge le soir pour certains, rentrés la nuit (ils disparaissent dans leur porte). Répliques génériques selon
  l'heure, la météo et la saison, et de temps en temps une rumeur qui sert l'histoire.
- La nuit, rues désertes sauf les gardes à la lanterne.
