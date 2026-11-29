# Licences des ressources graphiques

Le code de Brumeval et les graphismes générés par le code (modes « pixel art » et « ancien ») ne sont pas concernés par ce fichier.

## Décor prérendu (`client/assets/prerendu/decor/`)

Fichiers : `sol.png` (atlas des sols), `objets.png` (atlas des objets), `decor.json` (cadres et points d'ancrage).

- **Source** : *Flare: Empyrean Campaign* (flare-game), https://github.com/flareteam/flare-game, commit `c641d2ac2801617f6be3e327454de39250d489b9`.
- **Auteurs** : Clint Bellanger et les contributeurs de Flare (graphistes listés dans `CREDITS.txt` du dépôt et attribution détaillée par fichier sur https://github.com/flareteam/flare-game/wiki/Credits ; parmi les modèles et textures rendus dans ces planches : Blender Foundation, Hythlodaeus, Lamoot, Lattice, p0ss, TiZiana, Yughues, Public Domain Textures…).
- **Licence** : **CC-BY-SA 3.0** (https://creativecommons.org/licenses/by-sa/3.0/) ; « All of the art and data files for Flare: Empyrean Campaign are released under CC-BY-SA 3.0. Later versions are permitted. » (README de flare-game). Certains éléments d'origine sont CC-BY 3.0, CC0 ou domaine public, ce qui est compatible.
- **Modifications** : tuiles extraites des planches, réduites de 1/3 (sols, murs, mobilier) ou 1/4 (arbres), recadrées, assombries et désaturées, losanges de sol légèrement élargis, murs recomposés en hauteur dans le jeu (`client/prerendu-decor.js`). Script de préparation : `scripts/prerendu-decor-extract.py`.
- **Partage à l'identique** : ces images modifiées (`sol.png`, `objets.png`) sont redistribuées sous la même licence CC-BY-SA 3.0.

Correspondance (planche Flare → élément du jeu, numéros = `tile=` des fichiers `tilesetdefs/`) :

| Élément Brumeval | Planche Flare | Tuiles |
|---|---|---|
| Herbe (`grass_*`) | `mods/fantasycore/images/tilesets/tileset_grassland.png` | 16–23 |
| Chemin pavé (`path_*`) | idem | 32, 33, 36, 37, 38, 40, 44, 45 |
| Eau (`water_*`) | `mods/fantasycore/images/tilesets/tileset_grassland_water.png` | 176–179 |
| Pins, feuillus, arbres morts | `tileset_grassland.png` | 248–251, 252–255, 244–247 |
| Tombes | `tileset_grassland.png` | 140–143 |
| Tentes, caisses, rondins (camp) | `tileset_grassland.png` | 72, 75, 96, 98, 100 |
| Enclume | `tileset_grassland.png` | 103 |
| Parvis dallé (`floor_*`) | `mods/empyrean_campaign/images/tilesets/tileset_ruins.png` | 155–160 |
| Terre morte (`dead_*`) | `tileset_ruins.png` | 102, 104, 106, 108, 110, 112 |
| Murs de pierre (enceinte, église, forge, ruines) | `tileset_ruins.png` | 144, 182, 185, 186, 187 |
| Porte grillée | `tileset_ruins.png` | 250 |
| Puits | `tileset_ruins.png` | 289 |
| Comptoir, table, étagère, tonneau | `tileset_ruins.png` | 281, 283, 279, 287 |
| Terre battue (`dirt_*`) | `mods/fantasycore/images/tilesets/tileset_cave.png` | 16–21 |
| Dallage de l'église (`church_*`) | `mods/fantasycore/images/tilesets/tileset_dungeon.png` | 32–35 |
| Autel, banc, brasero, lit | `tileset_dungeon.png` | 134, 137, 151, 203 |

Le plancher de bois (`wood_*`) et les colombages des maisons sont dessinés par le code (pas de ressource tierce).
