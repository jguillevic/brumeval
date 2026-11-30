# Brumeval

Mini-MMO navigateur en **fantasy sombre**, vue isométrique, combat en temps réel, règles **D&D 2024 (SRD 5.2.1)**.
Inspirations : l'esprit de *The 4th Coming* (monde ouvert, mort punitive, social) et de *Baldur's Gate* (règles D&D, groupes, choix).

> Les cendres du Glas tombent depuis sept hivers. Les morts ne restent plus couchés.

## Lancer le jeu (Ubuntu)

Prérequis : Node.js ≥ 22.13 (`node -v`). Sinon : `curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs`.

```bash
npm install
npm run dev          # serveur (port 2567) + client avec rechargement auto
```
Ouvrir **http://localhost:5173**. Les amis sur le même réseau (ou via ZeroTier / Tailscale) : `http://<ton-ip>:5173`.

Production (un seul port) :
```bash
npm run build && npm start   # http://localhost:2567
```
Options : `PORT`, `MAX_PLAYERS` (plafond technique, 100 par défaut), `DB_FILE`.
Machine sans carte graphique ou très lente : ajouter `?canvas` à l'URL.
Styles graphiques (Menu → Graphismes) : pixel art (par défaut), prérendu (essai : personnages rendus en 3D), ancien.

Démo solo hors ligne (un seul fichier HTML, le serveur tourne dans la page) : `npm run build:solo` → `dist-solo/brumeval-solo.html`.

Tests : `npm test`.

## Commandes en jeu

| Action | Commande |
|---|---|
| Se déplacer | Clic sur le sol |
| Attaquer (auto) | Clic sur un ennemi |
| Capacités | Touches **1**, **2** ; **9** = potion |
| Ramasser | Clic sur un butin / une dépouille |
| Soigner un allié (clerc) | Clic sur l'allié, puis **2** |
| Fiche de personnage | **C** |
| Parler | **Entrée** |
| Repos long | Bouton au temple de Cendrefort |

## Contenu du prototype (v0.1)

- Création de personnage SRD 5.2.1 : 3 classes (guerrier, magicien, clerc), 4 espèces, 4 historiques avec don d'origine, achat de points (27), bonus +2/+1 ou +1/+1/+1.
- Monde ouvert 128×128 : bourg fortifié de Cendrefort, forêt des Loups, lac Noir, champs, camp des pillards, ruines du Glas (morts-vivants, goule élite).
- Combat temps réel : d20 contre CA, critiques, avantage/désavantage, maîtrise d'armes (Sape, Renversement), vulnérabilités, Ténacité des morts-vivants, paralysie de la goule.
- Sorts : Trait de feu, Projectile magique, Flamme sacrée, Soins ; emplacements de sorts rechargés au repos long.
- **Mort lourde** : or et sac tombent dans une dépouille (le défunt seul peut la fouiller 60 s, puis tout le monde), −10 % de l'XP du niveau, retour au temple à mi-PV. Réglages dans `shared/rules.js` (`DEATH`).
- Multijoueur : joueurs visibles en temps réel, chat, XP partagée entre joueurs proches.
- Comptes et personnages sauvegardés (SQLite).

## Univers et PNJ (v0.3)

- **Histoire jamais racontée** : elle se reconstitue par fragments (PNJ, inscriptions, tombes, objets). La vérité cachée est documentée en tête de `shared/lore.js` (spoilers).
- **Village de Cendrefort** : temple de la Veille, auberge du Dernier Glas, forge, puits, maisons.
- **7 PNJ vivants** (IA de comportement, sans IA générative) : emplois du temps jour/nuit, déplacements, mémoire des joueurs, réactions au contexte (blessures, morts, objets portés, nuit), sujets débloqués par les découvertes, échanges entre PNJ.
- **Cycle jour/nuit** (une journée = 24 min) : obscurité, lumières des flammes et des torches, monstres plus agressifs la nuit.
- **Fragments** : écrits à trouver dans le monde, objets lisibles, menu « Fragments ».
- **Musique et ambiance sonore** : voir « Son » plus bas. Menu → Son (ou touche M).

## Le grand bourg (v0.12)

- **Cendrefort** (`shared/map.js`) : enceinte de 63 × 57 cases, quatre portes flanquées de tours de guet, grand-rue, rue des Portes, place du marché (étals, fontaine, pilori, lanternes), église et cimetière, auberge, forge, boulangerie et échoppe (on y entre), ferme (grange, écurie, potagers), plus de trente logis dans les rues et ruelles, un hameau aux champs. Plan et formats communs : [docs/village-spec.md](docs/village-spec.md).
- **Modèles de bâtiments** : `placeTemplate(id, modèle, 'a'|'b', x0, y0)` pose un exemplaire d'un modèle (masure, maison, maison haute, maison de pierre, grange, écurie, tour de guet, boulangerie, échoppe) ; un rendu Blender `<modèle>_<a|b>` sert à tous ses exemplaires (recalés par translation). Sans rendu : blocs et toits dessinés par le code.
- **Décor** (`DECOR`) : étals, charrettes, tonneaux, bancs, lanternes (allumées du soir à l'aube), arbres, palissades, linge, potagers… rendus Blender s'ils existent (`_props`), sinon dessins simples (`client/props-fallback.js`).
- **Villageois** (`server/villageois.js`, textes dans `shared/villageois.js`) : 24 habitants avec un logis, un métier et une journée (étal, four, champ, linge, ronde…), certains à l'auberge le soir, tous rentrés la nuit sauf les gardes à la torche. Ils se saluent, causent entre eux, saluent le joueur, et laissent parfois filer une rumeur.

## Calendrier, météo et saisons (v0.11)

- **Calendrier** (`shared/calendar.js`) : 4 saisons de 7 jours (Lune des Semailles, des Moissons, des Brumes, du Glas), années comptées depuis la nuit du Glas. Une journée = 24 minutes réelles ; le lever et le coucher du soleil suivent la saison.
- **Météo** (`server/weather.js`) : commune à tous les joueurs, tirée selon le climat de la saison avec transitions douces — ciel dégagé, couvert, brume, pluie, orage, pluie de cendres (la neige existe dans le code mais est désactivée pour l'instant). Effets : brume (monstres moins perceptifs), orage et cendres (morts-vivants plus agressifs).
- **Rendu** (`client/weather-fx.js`) : pluie, flocons, nappes de brume, éclairs, manteau de neige au sol, teinte de saison ; sons de pluie, de vent et de tonnerre. Les PNJ commentent le temps.
- **Commandes de MJ** dans le chat : `/meteo pluie 80`, `/saison hiver`, `/heure 22`, `/date`, `/aide`. En solo on est son propre MJ ; sur un serveur, les MJ sont désignés au lancement : `MJ=Aldric,Ysolde npm start`.
- Le monde (heure et météo) est sauvegardé (`data/monde.json` côté serveur, navigateur en solo).

## Démo en ligne

- **GitHub Pages** : `.github/workflows/pages.yml` construit la démo solo (`npm run build:web`) et la publie à chaque envoi sur `main`.
  À activer une fois dans le dépôt : *Settings → Pages → Build and deployment → Source : GitHub Actions*.
  Adresse : `https://<compte>.github.io/brumeval/`.
- **Version en fichiers séparés** : `npm run build:web` → `dist-web/` (page + `assets/`, images converties en WebP quand c'est plus léger,
  via `scripts/webp.py` et Pillow). `dist-web/artifact.html` est la même page pour une page claude.ai.
- L'ancienne version en un seul fichier reste disponible : `npm run build:solo`.

## Architecture

```
shared/   règles SRD, créatures, carte (communs serveur et client)
server/   serveur faisant autorité : WebSocket, zones, IA des monstres, pathfinding A*, base SQLite
client/   Phaser 3 (rendu isométrique) + interface HTML
```
Une `Zone` simule un espace de jeu ; les **donjons instanciés** seront de nouvelles zones créées à la demande pour un groupe.

## Feuille de route

1. ~~Prototype : carte, multi, combat, création, chat, mort lourde~~
2. Groupes sans limite (invitations, partage XP/butin), donjons instanciés à difficulté adaptative, PNJ à dialogues, quêtes, marchand, inventaire/équipement
3. Guildes, commerce, factions et réputation, mode MJ dans le navigateur
4. Mise en ligne (HTTPS), PostgreSQL, cartes dessinées dans Tiled, graphismes
5. Option : PNJ conversationnels via IA locale

## Son

`client/audio.js` (Web Audio). Menu → **Son** (ou **M**) : musique et effets / effets seuls / muet. Le son se coupe quand l'onglet est caché.

- **Musiques** tirées de la bande originale de [Flare](https://github.com/flareteam/flare-game) (remaxim, Brandon Morris) : village de jour, nuit, exploration (landes et forêt), ruines du Glas, combat. Extraits bouclés sans couture, fondus enchaînés de 3,5 s ; à l'intérieur d'un bâtiment, la musique est étouffée.
- **Ambiance spatialisée** autour du joueur (volume et stéréo selon la distance, son assourdi à travers les murs) : marteau de Garin à la forge le jour (par séries de sept, puis la trempe), crépitement des feux et braseros, cloche fêlée de l'église à chaque heure (l'angélus à 6 h, midi et 18 h ; sept coups à minuit), treuil du puits, rumeur, verres et luth à l'auberge (surtout le soir), vent, pluie, corbeaux le jour, chouettes et loups la nuit, portes, pas.
- **Bruitages** : chocs métalliques, coups reçus, soins, butin, niveau, mort (tambour et glas), éclats de cloche, tonnerre, murmures des PNJ.
- Les sons qui ne sont pas des échantillons de Flare (cloche, enclume, bêtes, luth, voix…) sont synthétisés. Volumes : objet `VOLUMES` en tête de `client/audio.js`.
- Fichiers : `client/assets/audio/` (≈ 3 Mo, MP3 mono), régénérés par `scripts/audio-flare.py` depuis un clone de flare-game. Licences (CC-BY-SA 3.0, CC-BY 3.0, CC0) : [LICENSE-ASSETS.md](LICENSE-ASSETS.md).
- Débogage : avec `?debug`, `window.__audio.state()` donne l'état du moteur et `window.__audio.renderDemo()` rend une démo hors ligne.

## Graphismes

Menu → **Graphismes** fait défiler trois styles (rechargement de la page) : *pixel art* (par défaut, généré par le code), *prérendu* (décor en rendus 3D façon Baldur's Gate / Diablo, essai) et *ancien* (formes simples).
Le décor prérendu reprend des tuiles de **Flare (le loup et les bâtiments du village sont rendus avec Blender, voir tools/blender/)** (https://github.com/flareteam/flare-game) sous licence **CC-BY-SA 3.0** : attribution obligatoire, et les images modifiées (`client/assets/prerendu/`) restent sous la même licence (partage à l'identique). Détail par fichier : [LICENSE-ASSETS.md](LICENSE-ASSETS.md).

### Portraits

Portraits façon Baldur's Gate : choisis à la création (vignettes, l'espèce choisie d'abord ; flèches sur téléphone), en grand sur la fiche (**C**),
en médaillon dans le HUD, et ceux des PNJ (et de certains habitants) dans les dialogues ; un PNJ sans portrait (Mélis, par exemple) a un médaillon à son initiale.
Les anciens personnages reçoivent un portrait de leur espèce et de leur classe (`portraitOf` dans `shared/rules.js`).
- Une seule liste : `client/assets/portraits/index.json` (id, fichier, espèces, genre, classes conseillées, PNJ attribué `npc` — clé de
  `shared/lore.js`, `villageois:<type>` ou `monstre:<id>` —, cadrage `focus`, auteur, licence, source). Les images peuvent avoir n'importe quelle
  taille : le code recadre le buste (4:5) et le médaillon (carré autour de `focus`). Changer de portraits = changer les images et l'index.
- Jeu actuel : **Battle for Wesnoth** (GPL v2 ou ultérieure), recadré et étalonné par `tools/portraits/wesnoth.py`
  (cadrages dans `tools/portraits/cadrages.json`) ; voir [LICENSE-ASSETS.md](LICENSE-ASSETS.md).

Règles : voir [LICENSE-SRD.md](LICENSE-SRD.md).

Images et sons tiers : voir [LICENSE-ASSETS.md](LICENSE-ASSETS.md). Les musiques et bruitages viennent aussi de Flare (CC-BY-SA 3.0, CC-BY 3.0 ou CC0 selon le fichier). Les personnages du mode **Graphismes : prérendu (essai)** viennent du projet [Flare](https://github.com/flareteam/flare-game) sous **CC-BY-SA 3.0** : toute redistribution doit citer les auteurs (attribution), et les images modifiées (nos planches le sont) doivent rester sous la même licence (partage à l'identique). Les planches se régénèrent avec `scripts/prerendu-atlas.py` à partir d'un clone de flare-game.
