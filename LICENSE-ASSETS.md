# Licences des images

Le code de Brumeval et les graphismes générés par le code (pixel art, mode « ancien ») ne sont pas concernés ici.
Ce fichier liste les **images tierces** incluses dans le jeu.

## Personnages prérendus (mode Graphismes : « prérendu »)

Source : projet **Flare** — https://github.com/flareteam/flare-game (commit `c641d2ac2801617f6be3e327454de39250d489b9`).
Licence des graphismes de Flare : **CC-BY-SA 3.0** (versions ultérieures permises), d'après `README.md`, `LICENSE.txt`
et la page de crédits du projet (https://github.com/flareteam/flare-game/wiki/Credits).
Auteurs : Clint Bellanger et les contributeurs de Flare (« Flare Team »), sauf mention ci-dessous.

**Modifications** : les fichiers de `client/assets/prerendu/` sont des **œuvres dérivées** : calques de l'avatar superposés,
poses extraites (attente, course, attaque) et réarrangées en planches 8 directions × 16 poses, réduites, éclaircies,
réduites à 256 couleurs ; pour les PNJ (`npc_*.png`), chaque calque est en plus recoloré (teinte, saturation, valeur). Script : `scripts/prerendu-atlas.py`. Ces planches sont donc diffusées sous **CC-BY-SA 3.0**
(https://creativecommons.org/licenses/by-sa/3.0/).

| Fichier Brumeval | Fichiers Flare d'origine | Auteur | Licence |
|---|---|---|---|
| `client/assets/prerendu/guerrier.png` | `mods/fantasycore/images/avatar/male/{chain_coif, chain_cuirass, chain_gloves, chain_greaves, chain_boots, longsword, kite_shield}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/magicien.png` | `mods/fantasycore/images/avatar/male/{mage_hood, mage_vest, mage_sleeves, mage_skirt, mage_boots, staff}.png` + animations correspondantes | Clint Bellanger / Flare Team (concept « wizard tunic » : Jessica « Zeldyn » Cox, CC-BY-SA 3.0) | CC-BY-SA 3.0 |
| `client/assets/prerendu/clerc.png` | `mods/fantasycore/images/avatar/female/{head_long, mage_vest_alt1, mage_sleeves_alt1, mage_skirt_alt1, leather_boots, mace, buckler}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/gobelin.png` | `mods/fantasycore/images/enemies/goblin.png` + `mods/fantasycore/animations/enemies/goblin.txt` | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/squelette.png` | `mods/fantasycore/images/enemies/skeleton.png` + `mods/fantasycore/animations/enemies/skeleton.txt` | Clint Bellanger / Flare Team ; concept de l’épée : Misha (CC-BY 3.0, https://opengameart.org/content/bastardsword001-concept) | CC-BY-SA 3.0 |
| `client/assets/prerendu/zombie.png` | `mods/fantasycore/images/enemies/zombie.png` + `mods/fantasycore/animations/enemies/zombie.txt` | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/goule.png` | `mods/empyrean_campaign/images/enemies/zombie_dark.png` + `mods/empyrean_campaign/animations/enemies/zombie_dark.txt` | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_aldegonde.png` (PNJ) | `mods/fantasycore/images/avatar/female/{mage_hood, mage_vest, mage_sleeves, mage_skirt, mage_boots, staff}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : robe et capuche blanchies, bâton doré | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_garin.png` (PNJ) | `mods/fantasycore/images/avatar/male/{head_bald, leather_chest, default_hands, cloth_pants, leather_boots, smith_hammer}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : cuir assombri en brun, bras nus | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_ysabeau.png` (PNJ) | `mods/fantasycore/images/avatar/female/{head_long, cloth_shirt, default_hands, mage_skirt, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : corsage rouge brun, jupe brune | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_hugues.png` (PNJ) | `mods/fantasycore/images/avatar/male/{chain_coif, chain_cuirass, leather_gloves, leather_pants, leather_boots, infantry_axe}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : mailles bleuies, cuir sombre | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_melis.png` (PNJ) | `mods/fantasycore/images/avatar/female/{head_long, mage_vest, default_hands, mage_skirt, default_feet}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : réduite à ~70 %, robe blanc-gris, planche pâlie, désaturée et bleuie | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_bertil.png` (PNJ) | `mods/fantasycore/images/avatar/male/{mage_hood, mage_vest, cloth_gloves, mage_skirt, leather_boots, staff}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : teintes de terre ternes | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_fennec.png` (PNJ) | `mods/fantasycore/images/avatar/male/{leather_hood, leather_chest, leather_gloves, leather_pants, leather_boots, dagger}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : cuir ocre et brun | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/meta.json` | dimensions et points d'ancrage calculés à partir des fichiers d'animation ci-dessus | — | CC-BY-SA 3.0 |

URL de chaque fichier : `https://github.com/flareteam/flare-game/blob/c641d2ac2801617f6be3e327454de39250d489b9/<chemin>`.

Le loup n'existe pas dans Flare : voir « Loup prérendu » ci-dessous.

### Loup prérendu (œuvre originale de Brumeval)

| Fichier Brumeval | Origine | Auteur | Licence |
|---|---|---|---|
| `client/assets/prerendu/loup.png` | modèle, animations, pelage procédural et rendu créés de zéro par le script Blender `tools/blender/loup.py` (aucune ressource tierce) | projet Brumeval | même licence que le code de Brumeval |
| entrée `loup` de `client/assets/prerendu/meta.json` | dimensions et ancrage calculés par `tools/blender/loup.py` | projet Brumeval | même licence que le code de Brumeval |

Cette planche n'est **pas** une œuvre dérivée de Flare : la clause de partage à l'identique (CC-BY-SA) ne s'y applique pas.
Elle suit seulement la même mise en page (8 directions × 16 poses : 4 attente, 8 course, 4 morsure) pour être jouée par le même code.

### Obligations CC-BY-SA 3.0

- **Attribution** : citer les auteurs ci-dessus, la licence et la source dans toute redistribution (ce fichier suffit s'il accompagne le jeu).
- **Partage à l'identique** : toute image modifiée à partir de ces fichiers doit être diffusée sous CC-BY-SA 3.0 (ou une version ultérieure).
- Cela ne s'étend pas au code du jeu, qui reste sous sa propre licence.

---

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
