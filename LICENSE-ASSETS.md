# Licences des images et des sons

Le code de Brumeval et les petites textures générées par le code (silhouettes de repli, coffre, lueurs) ne sont pas concernés ici, ni les sons synthétisés par le code.
Ce fichier liste les **images et sons tiers** inclus dans le jeu (sons : voir la dernière partie).

## Créations originales de Brumeval

Ces ressources n'ont **aucune source tierce** : elles sont modélisées, dessinées ou synthétisées par des scripts du dépôt
et suivent la même licence que le code de Brumeval (elles ne sont pas des œuvres dérivées de Flare ou de Wesnoth :
la clause CC-BY-SA et la GPL ne s'y appliquent pas).

| Ressource | Fichiers | Script |
|---|---|---|
| Bâtiments du bourg (extérieurs, ombres, intérieurs : maisons, auberge, forge, église, granges, écuries, boulangeries, échoppes…) | `client/assets/prerendu/batiments/<id>/` | `tools/blender/maisons.py`, `maisons_lib.py`, `bourg.py`, `eglise.py` |
| Objets isolés du bourg (puits, tombes, brasero, étals, fontaine, pilori, gibet, charrette, remparts et tours…) | `client/assets/prerendu/batiments/_props/` | `tools/blender/accessoires.py`, `bourg_decor.py`, `rempart.py` (textures Poly Haven CC0, voir plus bas) |
| Icônes des objets du sac | `client/assets/icones/objets.webp`, `objets.json` (sources : `tools/blender/icones/*.png`) | `tools/blender/icones.py` |
| Icônes de la barre d'action | `client/assets/icones/actions.webp`, `actions.json` (sources : `tools/blender/icones_actions/`) | `tools/blender/icones_actions.py` |
| Flamme animée | `client/assets/prerendu/feu.png`, `feu.json` | `tools/blender/feu.py` |
| Loup | `client/assets/prerendu/loup.png` | `tools/blender/loup.py` (voir « Loup prérendu ») |
| Scripts Blender eux-mêmes (`tools/blender/`) | `tools/blender/*.py` | — (code de Brumeval) |

Les vêtements et accessoires modélisés pour Brumeval qui habillent les modèles 3D de Flare (voir « Personnages prérendus ») sont aussi des créations originales ;
les planches qui en résultent restent cependant sous CC-BY-SA 3.0, parce qu'elles contiennent le corps, l'armature et les animations de Flare.

## Personnages prérendus

Source : projet **Flare** — https://github.com/flareteam/flare-game (commit `c641d2ac2801617f6be3e327454de39250d489b9`).
Licence des graphismes de Flare : **CC-BY-SA 3.0** (versions ultérieures permises), d'après `README.md`, `LICENSE.txt`
et la page de crédits du projet (https://github.com/flareteam/flare-game/wiki/Credits).
Auteurs : Clint Bellanger et les contributeurs de Flare (« Flare Team »), sauf mention ci-dessous.

**Modifications** : les fichiers de `client/assets/prerendu/` sont des **œuvres dérivées** : calques de l'avatar superposés,
poses extraites (attente, course, attaque) et réarrangées en planches 8 directions × 16 poses, réduites, éclaircies,
réduites à 256 couleurs ; pour les PNJ et les habitants anonymes (`npc_*.png`, `villageois_*.png`), chaque calque est en plus recoloré (teinte, saturation, valeur). Script : `scripts/prerendu-atlas.py`. Les planches marquées « modèle 3D » ne sont pas des calques recolorés mais des rendus Blender des modèles 3D de Flare (dossier `art_src/` du même dépôt et du même commit : corps, armature et animations d'origine), habillés de vêtements et d'objets modélisés pour Brumeval, avec retouches de pose ; script `tools/blender/personnages_flare.py` (+ `tools/blender/personnages_lib.py`). Ces planches sont donc diffusées sous **CC-BY-SA 3.0**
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
| `client/assets/prerendu/npc_aldegonde.png` (PNJ, modèle 3D) | `art_src/characters/heroine/head_long.blend` (corps `HumanFemale`, armature `FemaleArm`, action `ObAction` : attente, course, frappe) ; modélisés pour Brumeval : longue robe blanche jusqu'au sol aux manches évasées, capuche et camail, cordelière, chaussons, lanterne à bougie lumineuse | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_garin.png` (PNJ, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : chemise aux manches retroussées, épais tablier de cuir et sa lanière, braies, bottes, barbe, lourd marteau de forge ; carrure élargie (échelle des os) | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_ysabeau.png` (PNJ) | `mods/fantasycore/images/avatar/female/{head_long, cloth_shirt, default_hands, mage_skirt, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : corsage rouge brun, jupe brune | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_hugues.png` (PNJ) | `mods/fantasycore/images/avatar/male/{chain_coif, chain_cuirass, leather_gloves, leather_pants, leather_boots, infantry_axe}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : mailles bleuies, cuir sombre | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_melis.png` (PNJ, modèle 3D) | `art_src/characters/heroine/head_long.blend` (corps `HumanFemale`, armature `FemaleArm`, action `ObAction` : attente, course, frappe) ; modélisés pour Brumeval : robe simple pâle, pieds nus ; proportions d'enfant (échelle des os : tête agrandie, jambes et bras raccourcis) ; planche pâlie, désaturée et bleuie | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_bertil.png` (PNJ, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : capuchon pointu et pèlerine de bure, longue cotte, corde, braies, bottes, pelle ferrée ; dos voûté (rotation des os du dos, de la hanche et de la tête) | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/npc_fennec.png` (PNJ, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : chapeau à large bord, manteau de route fendu, braies, bottes, hotte à armature de bois avec ballot, couverture et casseroles, bâton de marche | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_paysan.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, cloth_shirt, default_hands, cloth_pants, leather_boots, hand_axe}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : chemise bise, braies brunes, cuir assombri | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_paysanne.png` (habitant) | `mods/fantasycore/images/avatar/female/{head_long, cloth_shirt, leather_chest, default_hands, mage_skirt_alt1, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : chemise bise, corselet brun, jupe bleu-gris délavée | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_garde.png` (habitant, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : chapeau de fer, haubert de mailles, tabard garance passée, ceinture, braies, bottes, lance, lanterne | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_garde.1.png` (habitant, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : chapeau de fer, haubert de mailles, tabard vert-de-gris, ceinture, braies, bottes, lance, lanterne | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_boulanger.png` (habitant, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : bonnet de toile, chemise aux manches retroussées, grand tablier blanc, braies, sabots, pelle à enfourner | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_marchand.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, mage_vest_alt2, cloth_gloves, cloth_pants, leather_boots}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : pourpoint vert canard passé aux galons ternis, braies sombres | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_lavandiere.png` (habitant, modèle 3D) | `art_src/characters/heroine/head_long.blend` (corps `HumanFemale`, armature `FemaleArm`, action `ObAction` : attente, course, frappe) ; modélisés pour Brumeval : fichu, chemise aux manches retroussées, corselet, longue jupe, pieds nus, panier de linge sur la hanche | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_vieillard.png` (habitant) | `mods/fantasycore/images/avatar/male/{leather_hood, mage_vest_alt1, cloth_gloves, mage_skirt_alt1, cloth_sandals, staff}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : gris de cendre, galons ternis, réduit (~90 %), galons ternis | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_moine.png` (habitant) | `mods/fantasycore/images/avatar/male/{mage_hood, mage_vest, mage_sleeves, mage_skirt, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : froc et capuchon brun-noir | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_paysan.1.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, cloth_shirt, default_hands, cloth_pants, leather_boots, club}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : chemise vert de sauge passé, braies bises, gourdin brun | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_paysan.2.png` (habitant) | `mods/fantasycore/images/avatar/male/{leather_hood, cloth_shirt, default_hands, cloth_pants, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : chemise rouille passée, braies grises | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_paysanne.1.png` (habitant) | `mods/fantasycore/images/avatar/female/{head_long, cloth_shirt, leather_chest, default_hands, mage_skirt, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : corselet gris sombre, jupe moutarde éteinte, galons ternis | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_paysanne.2.png` (habitant) | `mods/fantasycore/images/avatar/female/{head_long, mage_vest_alt2, cloth_gloves, mage_skirt_alt2, cloth_sandals}.png` + animations `mods/fantasycore/animations/avatar/female/*.txt` correspondantes ; recoloré : robe mauve cendré, galons ternis | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_garde.2.png` (habitant, modèle 3D) | `art_src/characters/hero/default_chest.blend` (corps `HumanMale`, armature `MaleArm`, action `Action.008` : attente, course, frappe), `art_src/characters/hero/male_head1.blend` (cheveux `MaleHead1`) ; prise en main relevée sur `art_src/characters/hero/smith_hammer.blend` ; modélisés pour Brumeval : chapeau de fer, haubert de mailles, tabard ocre sale, ceinture, braies, bottes, lance, lanterne | modèles 3D, armature et animations : Clint Bellanger / Flare Team ; vêtements, objets, retouches et rendu : projet Brumeval | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_marchand.1.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, mage_vest_alt2, cloth_gloves, cloth_pants, leather_boots}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : pourpoint lie-de-vin passé, galons ternis | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_forgeron_apprenti.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, default_chest, default_hands, leather_pants, leather_boots, war_hammer}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : torse terni, cuir brun, marteau terni | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_chasseur.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, leather_chest, leather_gloves, leather_pants, leather_boots, shortbow}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : cuir vert-brun, arc brun | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_pelerin.png` (habitant) | `mods/fantasycore/images/avatar/male/{mage_hood_alt1, mage_vest_alt1, cloth_gloves, mage_skirt_alt1, leather_boots, staff}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : capuchon et pèlerine bleu ardoise délavé, galons ternis | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
| `client/assets/prerendu/villageois_mendiant.png` (habitant) | `mods/fantasycore/images/avatar/male/{head_short, cloth_shirt, default_hands, default_legs, default_feet}.png` + animations `mods/fantasycore/animations/avatar/male/*.txt` correspondantes ; recoloré : haillons gris-brun, peau ternie, planche désaturée, réduit (~94 %) | Clint Bellanger / Flare Team | CC-BY-SA 3.0 |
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

## Portraits (`client/assets/portraits/`) — Battle for Wesnoth, GPL

Fichiers : `<id>.webp` (buste 320×400), `<id>.s.webp` (visage 96×96) et `index.json` (liste lue par le jeu : pour chaque portrait,
id, fichier, espèce, genre, classes conseillées, PNJ attribué, auteur, licence et fichier d'origine). Script : `tools/portraits/wesnoth.py`,
cadrages réglés à la main dans `tools/portraits/cadrages.json`.

- **Source** : **Battle for Wesnoth** — https://github.com/wesnoth/wesnoth, dossier `data/core/images/portraits/`
  (`humans/`, `elves/`, `dwarves/`, `orcs/`, `undead/`, `goblins/`), **commit `48d648ab92fa9f85cbd29c109b41475d7a58e01d`**
  (dernier commit ayant touché ce dossier avant la génération, le 30 novembre 2026) ; le fichier d'origine de chaque portrait
  est donné par `source` dans `index.json` (URL à ce commit).
- **Auteurs** : les artistes de Battle for Wesnoth ; ils sont crédités dans le projet Wesnoth (`data/core/about.cfg`, page « Credits » du jeu
  et https://www.wesnoth.org).
- **Licence** : **GNU GPL version 2 ou ultérieure** (GPL-2.0-or-later), texte complet dans `data/COPYING.txt` / `COPYING` du dépôt Wesnoth
  et https://www.gnu.org/licenses/old-licenses/gpl-2.0.html.
- **Modifications** : recadrage en buste 4:5 (et carré du visage), fond dégradé brun sombre posé derrière la transparence, désaturation (× 0,62),
  luminosité baissée, contraste + 8 %, teinte chaude (R × 1,04, B × 0,9), vignette, conversion WebP.
- **Ces images restent sous GPL v2 ou ultérieure** (œuvres dérivées) : toute redistribution doit garder cette licence, citer la source et
  permettre d'obtenir la « forme préférée pour la modification » (les fichiers d'origine du dépôt Wesnoth et `tools/portraits/`).
  Cela ne change pas la licence du code de Brumeval, qui ne fait que les afficher.

---

# Licences des ressources graphiques

Le code de Brumeval et les petites textures générées par le code ne sont pas concernés par ce fichier.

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

## Remparts, tours de courtine et tours de porte prérendus (`client/assets/prerendu/batiments/_props/rempart_*`, `client/assets/prerendu/batiments/tour_courtine_*`, `client/assets/prerendu/batiments/tour_porte_*`)

Géométrie et rendu : scripts Blender de Brumeval (`tools/blender/rempart.py`, `bourg_decor.py`, `bourg.py`).
La maçonnerie est plaquée à partir de photos de **Poly Haven** (https://polyhaven.com), sous licence **CC0 1.0**
(domaine public, aucune obligation), copiées dans `tools/blender/textures/` en 1k depuis le miroir GitHub
`zuujis-cc0/polyhaven-textures-stone` (commit `23c97006b0473a12d97188c5d9b05d098819091c`) et
`zuujis-cc0/polyhaven-textures-stone-4` (commit `76baa16421e3102fbd8a4c0009d9a569205a81f9`) :

| Fichier | Texture Poly Haven | Usage | Licence |
|---|---|---|---|
| `tools/blender/textures/castle_wall_varriation_{diff,disp}_1k.jpg` | « Castle Wall Varriation » (https://polyhaven.com/a/castle_wall_varriation) | parement des courtines et des tours (courtine et porte) | CC0 1.0 |
| `tools/blender/textures/stone_block_wall_diff_1k.jpg` | « Stone Block Wall » (https://polyhaven.com/a/stone_block_wall) | dalles du chemin de ronde, cordons, chaperons | CC0 1.0 |

Les images rendues (teinte assombrie et réchauffée, salissures procédurales ajoutées) suivent la licence du code de Brumeval.

---

# Licences des sons (`client/assets/audio/`)

Tous les fichiers audio viennent du projet **Flare** — https://github.com/flareteam/flare-game, commit `c641d2ac2801617f6be3e327454de39250d489b9`
(URL d'un fichier : `https://github.com/flareteam/flare-game/blob/c641d2ac2801617f6be3e327454de39250d489b9/<chemin>`).
Auteurs et licences : page de crédits par fichier https://github.com/flareteam/flare-game/wiki/Credits (sections « Background Music » et « Sound Effects »),
complétée, pour les fichiers qui n'y figurent pas, par les métadonnées intégrées aux fichiers `.ogg` (auteur, licence, source).
Les sons de Flare dont la licence n'est pas établie (`anvil_loop`, `forest_owl_loop`, `wind_loop`) ou non libre (`cave_wind_loop`, CC-BY-NC-SA) **ne sont pas utilisés** :
l'enclume, la chouette et les loups sont synthétisés.

**Modifications communes** : passage en mono, rééchantillonnage, égalisation de sonie ou normalisation de crête, encodage MP3 (32 kHz 48 kb/s pour les musiques).
Les musiques et les boucles sont en plus **découpées et bouclées** : extrait choisi automatiquement (la fin ressemble au début), couture fondue,
puis 0,1 s de la fin recopiée avant le début et 0,1 s du début après la fin (contexte pour le décodeur). Script : `scripts/audio-flare.py`.
Les fichiers modifiés issus d'œuvres **CC-BY-SA 3.0** restent sous **CC-BY-SA 3.0** (partage à l'identique).

## Enluminures du prologue (`client/assets/prologue/`)

Les vignettes des planches I à VI du prologue sont des **miniatures médiévales du domaine public** (œuvres des XIVᵉ-XVIᵉ siècles),
reproduites d'après les fichiers de **Wikimedia Commons** marqués « domaine public » (PD-Art : reproductions fidèles d'œuvres en deux
dimensions tombées dans le domaine public ; dans l'Union européenne, une telle reproduction n'est pas protégée, directive 2019/790, art. 14).
**Modifications** : recadrage en 4:3, réduction à 720 × 540, couleurs passées, teinte de parchemin, grain, vignettage, conversion WebP.
Script : `scripts/enluminures.py` (les originaux ne sont pas dans le dépôt : les télécharger aux adresses ci-dessous).

| Fichier Brumeval | Planche | Œuvre | Manuscrit | Reproduction (Wikimedia Commons) | Licence |
|---|---|---|---|---|---|
| `chroniqueur.webp` | I | Gilles Li Muisis, abbé aveugle de Saint-Martin de Tournai, dicte son traité au copiste Jacques Muevin (XIVᵉ s.) | Kortrijk, Openbare Bibliotheek, Fonds Goethals-Vercruysse, cod. 135, f. 9v | [File:Kortrijk, Openbare Bibliotheek Kortrijk, Fonds Goethals-Vercruysse, cod. 135 f9v (…).jpg](https://commons.wikimedia.org/wiki/File:Kortrijk,_Openbare_Bibliotheek_Kortrijk,_Fonds_Goethals-Vercruysse,_cod._135_f9v_(de_blinde_Gilles_Li_Muisis,_abt_van_de_Sint-Maartensabdij_van_Doornik_dicteert_zijn_traktaat_aan_monnik_en_kopiist_Jacques_Muevin).jpg) (cliché de la bibliothèque de Courtrai) | Domaine public |
| `tournai.webp` | II | Les habitants de Tournai enterrent les morts de la peste (1349), *Chroniques* de Gilles Li Muisis | Bruxelles, KBR, ms. 13076-77, f. 24v | [File:Burying Plague Victims of Tournai.jpg](https://commons.wikimedia.org/wiki/File:Burying_Plague_Victims_of_Tournai.jpg) | Domaine public |
| `bucher.webp` | III | Le bûcher du grand maître des Templiers (détail), *Chroniques de France ou de St Denis* (XIVᵉ s.) | Londres, British Library, Royal MS 20 C VII, f. 48r | [File:Templars Burning.jpg](https://commons.wikimedia.org/wiki/File:Templars_Burning.jpg) (fichier versé par la British Library) | Domaine public |
| `fondeur.webp` | IV | Le fondeur de cloches, Codex de Balthasar Behem (Cracovie, vers 1505) | Cracovie, Bibliothèque Jagellonne, ms. 16 | [File:Krakow bell caster from Behem Codex 1505.jpg](https://commons.wikimedia.org/wiki/File:Krakow_bell_caster_from_Behem_Codex_1505.jpg) | Domaine public |
| `sonneur.webp` | V | Le sacristain sonne la cloche, *Hausbuch* de la fondation Mendel (Nuremberg, XVᵉ s.) | Nuremberg, Stadtbibliothek, Amb. 317.2°, f. 33r | [File:Mendel I 033 r.jpg](https://commons.wikimedia.org/wiki/File:Mendel_I_033_r.jpg) (via nuernberger-hausbuecher.de) | Domaine public |
| `poitiers.webp` | VI | La bataille de Poitiers (1356) et la capture du roi Jean le Bon, *Chroniques* de Jean Froissart (XVᵉ s.) | Besançon, Bibliothèque municipale, ms. 864, f. 172 | [File:Bataille de Poitiers - BM Besançon Ms864 f172.jpg](https://commons.wikimedia.org/wiki/File:Bataille_de_Poitiers_-_BM_Besan%C3%A7on_Ms864_f172.jpg) | Domaine public |

La planche VII, les marges, les drôleries et les médaillons de la planche V restent des dessins vectoriels de Brumeval (`client/prologue.js`).

## Musiques

| Fichier Brumeval | Fichier Flare (`mods/fantasycore/…`) | Extrait | Auteur | Licence | Original |
|---|---|---|---|---|---|
| `musique-village.mp3` (village de jour) | `music/town_theme.ogg` | 23,57 s → 148,22 s (boucle de 124,66 s) | remaxim | CC-BY-SA 3.0 | https://opengameart.org/content/town-theme |
| `musique-nuit.mp3` (nuit) | `music/safe_room_theme.ogg` | 3,14 s → 93,49 s (90,35 s) | remaxim | CC-BY-SA 3.0 | https://opengameart.org/content/safe-room-theme |
| `musique-exploration.mp3` (landes, forêt) | `music/forest_theme.ogg` (« Creepy Forest ») | 30,98 s → 138,98 s (108 s) | Brandon Morris (Augmentality) | CC-BY 3.0 | https://opengameart.org/content/creepy-forest-f |
| `musique-ruines.mp3` (ruines du Glas) | `music/dungeon_theme.ogg` | 15,98 s → 102,79 s (86,82 s) | remaxim | CC-BY-SA 3.0 | https://opengameart.org/content/dungeon-theme |
| `musique-combat.mp3` (combat) | `music/battle_theme.ogg` | 29,95 s → 89,95 s (60 s) | remaxim | CC-BY-SA 3.0 | https://opengameart.org/content/battle-theme |

## Ambiance et bruitages

| Fichier Brumeval | Fichier Flare (`mods/fantasycore/…`) | Usage | Auteur | Licence | Original |
|---|---|---|---|---|---|
| `amb-vent.mp3` | `music/wind_ambient.ogg` (boucle de 30 s tirée de 5 s → 38 s, fondu 3 s) | vent permanent | Luke.RUSTLTD | CC0 (métadonnées du fichier) | https://opengameart.org/content/wind1 |
| `amb-feu.mp3` | `soundfx/environment/open_fire.ogg` (boucle de 4 s, fondu 0,7 s) | crépitement des feux et braseros | Ezwa | domaine public (pdsounds.org, métadonnées du fichier) | pdsounds.org |
| `amb-corbeaux.mp3` | `soundfx/environment/raven_loop.ogg` | corbeaux, le jour | Bidone | CC0 (métadonnées du fichier) | https://freesound.org/people/Bidone/sounds/67356/ |
| `amb-treuil.mp3` | `soundfx/wood_open.ogg` (joué ralenti) | treuil du puits | Stephan | domaine public / CC0 | http://www.pdsounds.org/sounds/creaky_wooden_casket |
| `sfx-porte.mp3` | `soundfx/door_open.ogg` | portes des bâtiments | Iwan « qubodup » Gabovitch | CC0 | https://opengameart.org/content/door-open-door-close |
| `sfx-or.mp3` | `soundfx/inventory/inventory_coins.ogg` | butin | artisticdude | CC-BY 3.0 | https://opengameart.org/content/inventory-sound-effects |
| `sfx-niveau.mp3` | `soundfx/level_up.ogg` | niveau gagné | Brandon Morris (Augmentality) | CC-BY 3.0 | page de crédits de Flare |
| `sfx-soin.mp3` | `soundfx/powers/heal.ogg` | soin reçu | remaxim | CC-BY-SA 3.0 | page de crédits de Flare |
| `pas-1.mp3` … `pas-4.mp3` | `soundfx/steps/step_leather1.ogg` … `step_leather4.ogg` | pas du joueur | Brandon Morris (Augmentality) | CC-BY 3.0 | https://opengameart.org/content/footsteps-leather-cloth-armor |

## Sons synthétisés (code de Brumeval, `client/audio.js`)

Cloche de l'église (partiels inharmoniques désaccordés), marteau sur l'enclume et trempe, chouette, loups, luth (corde pincée Karplus-Strong),
rumeur de conversations de l'auberge (voix de synthèse à formants), verres, eau du puits, pluie, coups d'arme, chocs, éclats de cloche, tonnerre,
réverbération, bruits d’inventaire (prendre, poser, équiper, ôter, refus, pièces ; métal, cuir, tissu, verre, parchemin, bois, os, pierre : `audio.objet`) : aucune ressource tierce, même licence que le code.

**Musique de l'écran titre** (« Les Cloches de Cendre », `renderTitleTheme`) : composée pour Brumeval et synthétisée dans le navigateur
(glas lointain, bourdon de vielle et d'orgue, luth, orgue, sept coups de cloche à rebours, souffle de la cendre) ; aucun fichier audio,
même licence que le code.

## Polices (`client/assets/polices/`)

Cinzel (Natanael Gama), EB Garamond (Georg Duffner, Octavio Pardo) et IM Fell English (Igino Marini), sous **SIL Open Font License 1.1**
(https://openfontlicense.org). Fichiers woff2 du sous-ensemble latin repris tels quels des paquets Fontsource 5.3.0
(`@fontsource/cinzel`, `@fontsource/eb-garamond`, `@fontsource/im-fell-english`, https://fontsource.org), eux-mêmes tirés de Google Fonts.
