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
réduites à 256 couleurs. Script : `scripts/prerendu-atlas.py`. Ces planches sont donc diffusées sous **CC-BY-SA 3.0**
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
| `client/assets/prerendu/meta.json` | dimensions et points d'ancrage calculés à partir des fichiers d'animation ci-dessus | — | CC-BY-SA 3.0 |

URL de chaque fichier : `https://github.com/flareteam/flare-game/blob/c641d2ac2801617f6be3e327454de39250d489b9/<chemin>`.

Le loup n'existe pas dans Flare : il garde son sprite pixel art (dessiné pour Brumeval) dans ce mode.

### Obligations CC-BY-SA 3.0

- **Attribution** : citer les auteurs ci-dessus, la licence et la source dans toute redistribution (ce fichier suffit s'il accompagne le jeu).
- **Partage à l'identique** : toute image modifiée à partir de ces fichiers doit être diffusée sous CC-BY-SA 3.0 (ou une version ultérieure).
- Cela ne s'étend pas au code du jeu, qui reste sous sa propre licence.
