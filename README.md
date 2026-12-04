# Brumeval

RPG navigateur en **fantasy sombre**, vue isométrique, combat en temps réel, règles **D&D 2024 (SRD 5.2.1)**.
**Jeu solo, jouable en ligne jusqu'à 16** comme une partie multijoueur de *Baldur's Gate* : un joueur héberge la partie dans son navigateur, les autres la rejoignent avec un code.
Inspirations : l'esprit de *The 4th Coming* (monde ouvert, mort punitive, social) et de *Baldur's Gate* (règles D&D, groupes, choix).

## Jouer

Ouvrir **https://jguillevic.github.io/brumeval/** (ou `dist-web/` servi localement, voir « Démo en ligne »). L'écran d'accueil propose :

- **Jouer seul** (par défaut) : le monde tourne dans la page, hors ligne. Chaque personnage a sa propre partie (personnage et monde), enregistrée dans le navigateur : « Continuer » les liste, « Nouveau personnage » en ajoute un sans écraser les autres.
- **Héberger une partie en ligne** : votre page fait tourner la partie (votre sauvegarde sert de monde). Une fois en jeu, le panneau **Partie** affiche le **code à partager** (6 caractères, par exemple `ACD-EFH`), la liste des joueurs et un bouton **Exclure**. 16 joueurs au maximum, vous compris : le suivant reçoit un refus poli. L'hôte est MJ (`/meteo`, `/saison`, `/heure`), les invités non. Gardez l'onglet ouvert : la partie s'arrête quand vous le fermez.
- **Rejoindre une partie** : saisir le code (majuscules, minuscules, espace ou tiret : peu importe), puis créer un personnage ou présenter le sien. Comme l'import de personnage de BG1, **votre personnage reste chez vous** (même sauvegarde que le solo) : l'hôte le vérifie sommairement (création légale, XP, or et objets plausibles), puis il vous est renvoyé à chaque progrès ; à la déconnexion, l'XP, l'or et les objets gagnés sont dans votre navigateur. Si l'hôte part : « L'hôte a quitté la partie », retour à l'accueil, personnage enregistré.

### Comment ça marche, et limites

- **Liaison directe entre navigateurs** (WebRTC, DataChannel fiable et ordonné, bibliothèque [PeerJS](https://peerjs.com) 1.5.5 empaquetée par Vite). Aucun serveur de jeu à payer ; le site reste statique (GitHub Pages).
- **Mise en relation** : le serveur public gratuit de PeerJS (`0.peerjs.com`) échange seulement les offres de connexion ; le code de partie devient l'identifiant de l'hôte (`brumeval-v1-<code>`). On peut utiliser son propre PeerServer avec `?signal=hote:port` dans l'adresse.
- **Traversée des box** : serveurs STUN publics (Google, Cloudflare), **pas de relais TURN**. Certains réseaux bloquent la liaison directe (entreprise, école, partage de connexion 4G/5G, NAT symétrique) : le jeu l'indique clairement ; essayer depuis un autre réseau (une box domestique fonctionne en général).
- **Débit** : l'hôte n'envoie à chaque invité que ce qui change (compression des états à 10 Hz) et seulement les créatures, PNJ et butins proches de lui. Mesuré : environ **4 ko/s par invité au calme, 9 ko/s quand les 16 joueurs courent sans arrêt**, soit au pire ~135 ko/s (~1,1 Mbit/s) en envoi pour l'hôte avec 15 invités.
- Le serveur Node (comptes, mots de passe, SQLite, ci-dessous) reste disponible pour un monde permanent, mais ce n'est plus la voie principale.
- Tests sans Internet : `node scripts/signal-test.mjs 9000` (relais de mise en relation compatible PeerJS, pour les tests uniquement) puis `?signal=localhost:9000` ; scénario complet à plusieurs navigateurs : `scripts/e2e-en-ligne.mjs`.

> Les cendres du Glas tombent depuis sept hivers. Les morts ne restent plus couchés.

## Lancer le serveur Node (option : monde permanent avec comptes)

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
Options : `PORT`, `MAX_PLAYERS` (16 au maximum : une partie en ligne réunit 1 à 16 joueurs), `DB_FILE`, `PAUSE_DROITS` (`tous` par défaut, `hote` pour réserver la pause à l'hôte et aux MJ).
Machine sans carte graphique ou très lente : ajouter `?canvas` à l'URL.

Démo solo hors ligne (un seul fichier HTML, le serveur tourne dans la page) : `npm run build:solo` → `dist-solo/brumeval-solo.html`.

Tests : `npm test`.

## Commandes en jeu

| Action | Commande |
|---|---|
| Se déplacer | Clic sur le sol |
| Attaquer (auto) | Clic sur un ennemi |
| Capacités | Touches **1** à **4** (clic droit ou appui long sur un emplacement pour choisir l’action) ; **9** = une gorgée de fiole de cendre |
| Sauvegarde et chargement rapides (solo) | **F5** / **F9** |
| Infobulle (nom, état, menace) | Survol à la souris |
| Ramasser | Clic sur un butin / une dépouille |
| Soigner un allié (clerc) | Clic sur l'allié, puis **1** |
| Fiche de personnage | **C** |
| Sac (grille) | **I** ; glisser un objet pour le ranger, **clic droit** ou **R** pendant le glissement pour le tourner, bouton « Ranger » ; sur téléphone, toucher un objet puis une case vide |
| Journal des quêtes / Fragments | **K** / **N** |
| Carte de zone (solo) : clic sur un lieu découvert pour s’y rendre | **L** ou Menu → Carte |
| Répondre dans un dialogue | **1**, **2**, **3**… |
| Parler | **Entrée** |
| Repos (la Veille) | Bouton « Dormir sous la flamme » près de l’autel de l’église, seul lieu de repos : PV, sorts, Second souffle et fioles de cendre rendus. Comme dans Dark Souls, les monstres tués se relèvent à chaque repos (« le sommeil des Rendus »). Hors combat, aucun PV ne revient seul : seule la Fougue du guerrier se recharge |
| Pause tactique | **Espace** ou bouton « Pause » ; Menu → Pauses pour les pauses automatiques |

**Pause tactique** (comme Baldur's Gate 1) : tout se fige (combats, déplacements, monstres, villageois, horloge, météo, recharges). Les ordres donnés pendant la pause (déplacement, cible, capacité) sont exécutés à la reprise. Pauses automatiques réglables : ennemi en vue, gravement blessé (moins de 25 % des PV), cible tuée, fin de capacité. En ligne, la pause fige toute la partie pour tous les joueurs et le chat dit qui l'a déclenchée ; n'importe quel joueur peut figer ou relancer, sauf si le MJ tape `/pause-droits hote`.

## Contenu du prototype (v0.1)

- Création de personnage SRD 5.2.1 : 3 classes (guerrier, magicien, clerc), 4 espèces, 4 historiques avec don d'origine, achat de points (27), bonus +2/+1 ou +1/+1/+1.
- Monde ouvert 128×128 : bourg fortifié de Cendrefort, forêt des Loups, lac Noir, champs, camp des pillards, ruines du Glas (morts-vivants, goule élite).
- Combat temps réel : d20 contre CA, critiques, avantage/désavantage, maîtrise d'armes (Sape, Renversement), vulnérabilités, Ténacité des morts-vivants, paralysie de la goule.
- Sorts : Trait de feu, Projectile magique, Flamme sacrée, Soins, Mains brûlantes, Fracassement (niveau 3) ; emplacements de sorts rechargés à la Veille.
- Soins : 3 fioles de cendre (une de plus par éclat d’Ossanne rapporté à Mère Aldegonde, deux au plus), remplies à la Veille ; chaque gorgée coûte un peu de Communion. Les potions de soins ne se vendent plus.
- **Sac en grille avec poids** (`shared/inventaire.js`) : grille de 10 × 6 cases à la Diablo (objets de plusieurs cases, piles, rotation, rangement automatique), poids à la Baldur's Gate : capacité = Force × 15 lb, l'or pèse (50 pièces par livre) ; encombré au-delà du tiers (vitesse réduite), lourdement encombré au-delà des deux tiers (vitesse très réduite, attaques d'arme désavantagées). Écrits et objets de quête légers dans une besace sans poids. Glisser-déposer aussi entre le sac, les dépouilles et les marchands.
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
- **Modèles de bâtiments** : `placeTemplate(id, modèle, 'a'|'b', x0, y0)` pose un exemplaire d'un modèle (masure, maison, maison haute, maison de pierre, grange, écurie, tour de guet, boulangerie, échoppe) ; un rendu Blender `<modèle>_<a|b>` sert à tous ses exemplaires (recalés par translation). Sans rendu : un volume de pierre ou de colombages, en attendant.
- **Décor** (`DECOR`) : étals, charrettes, tonneaux, bancs, lanternes (allumées du soir à l'aube), arbres, palissades, linge, potagers… rendus Blender (`_props`) ; en attendant un rendu, l'objet Flare le plus proche (caisses par défaut).
- **Villageois** (`server/villageois.js`, textes dans `shared/villageois.js`) : 24 habitants avec un logis, un métier et une journée (étal, four, champ, linge, ronde…), certains à l'auberge le soir, tous rentrés la nuit sauf les gardes à la torche. Ils se saluent, causent entre eux, saluent le joueur, et laissent parfois filer une rumeur.

## Calendrier, météo et saisons (v0.11)

- **Calendrier** (`shared/calendar.js`) : 4 saisons de 7 jours (Lune des Semailles, des Moissons, des Brumes, du Glas), années comptées depuis la nuit du Glas. Une journée = 24 minutes réelles ; le lever et le coucher du soleil suivent la saison.
- **Météo** (`server/weather.js`) : commune à tous les joueurs, tirée selon le climat de la saison avec transitions douces — ciel dégagé, couvert, brume, pluie, orage, pluie de cendres (la neige existe dans le code mais est désactivée pour l'instant). Effets : brume (monstres moins perceptifs), orage et cendres (morts-vivants plus agressifs).
- **Rendu** (`client/weather-fx.js`) : pluie, flocons, nappes de brume, éclairs, manteau de neige au sol, teinte de saison ; sons de pluie, de vent et de tonnerre. Les PNJ commentent le temps.
- **Commandes de MJ** dans le chat : `/meteo pluie 80`, `/saison hiver`, `/heure 22`, `/pause-droits hote|tous`, `/date`, `/pause`, `/aide`. En solo on est son propre MJ ; sur un serveur, les MJ sont désignés au lancement : `MJ=Aldric,Ysolde npm start`.
- Le monde (heure et météo) est sauvegardé (`data/monde.json` côté serveur, navigateur en solo).

## Démo en ligne

- **GitHub Pages** : `.github/workflows/pages.yml` construit la démo solo (`npm run build:web`) et la publie à chaque envoi sur `main`.
  À activer une fois dans le dépôt : *Settings → Pages → Build and deployment → Source : GitHub Actions*.
  Adresse : `https://<compte>.github.io/brumeval/`.
- **Version en fichiers séparés** : `npm run build:web` → `dist-web/` (page + `assets/`, images converties en WebP quand c'est plus léger,
  via `scripts/webp.py` et Pillow).
- L'ancienne version en un seul fichier reste disponible : `npm run build:solo`.

## Architecture

```
shared/   règles SRD, créatures, carte (communs serveur et client) ; online.js : code de partie, import de personnage, compression des états
server/   serveur faisant autorité : WebSocket, zones, IA des monstres, pathfinding A*, base SQLite
client/   Phaser 3 (rendu isométrique) + interface HTML
client/online/   partie en ligne : accueil (lobby.js), hôte (host.js), invité (guest.js), WebRTC/PeerJS (peer.js)
```
Trois transports parlent le même protocole de messages avec la même `Zone` : local (solo, `client/local-net.js`), WebSocket (serveur Node), WebRTC (hôte dans le navigateur ; les messages `state` y voyagent compressés en `sd`).
Une `Zone` simule un espace de jeu ; les **donjons instanciés** seront de nouvelles zones créées à la demande pour un groupe.

## Feuille de route

1. ~~Prototype : carte, multi, combat, création, chat, mort lourde~~
2. Groupes sans limite (invitations, partage XP/butin), donjons instanciés à difficulté adaptative, PNJ à dialogues, quêtes, marchand, inventaire/équipement
3. Guildes, commerce, factions et réputation, mode MJ dans le navigateur
4. Mise en ligne (HTTPS), PostgreSQL, cartes dessinées dans Tiled, graphismes
5. Option : PNJ conversationnels via IA locale

## Son

`client/audio.js` (Web Audio). Menu → **Son** (ou **M**), ou le bouton son de l’écran titre : musique et effets / effets seuls / muet. Le son se coupe quand l'onglet est caché.

- **Musiques** tirées de la bande originale de [Flare](https://github.com/flareteam/flare-game) (remaxim, Brandon Morris) : village de jour, nuit, exploration (landes et forêt), ruines du Glas, combat. Extraits bouclés sans couture, fondus enchaînés de 3,5 s ; à l'intérieur d'un bâtiment, la musique est étouffée.
- **Ambiance spatialisée** autour du joueur (volume et stéréo selon la distance, son assourdi à travers les murs) : marteau de Garin à la forge le jour (par séries de sept, puis la trempe), crépitement des feux et braseros, cloche fêlée de l'église à chaque heure (l'angélus à 6 h, midi et 18 h ; sept coups à minuit), treuil du puits, rumeur, verres et luth à l'auberge (surtout le soir), vent, pluie, corbeaux le jour, chouettes et loups la nuit, portes, pas.
- **Écran titre** : son propre thème, « Les Cloches de Cendre », composé et synthétisé dans le navigateur (`renderTitleTheme`, sans fichier audio) : glas lointain, bourdon de vielle à roue, luth lent en ré dorien, chant d’orgue, sept coups de cloche à rebours (la résonance monte avant l’attaque), souffle de la cendre. Trois sections de 48 s, boucle sans couture de 2 min 24 ; chaque visite tire ses variantes (ordre des phrases, ornements, rubato, instants des cloches). Rendu hors ligne dès l’ouverture de la page (quelques secondes, si la musique est active), il démarre au premier clic ou à la première touche (règle des navigateurs) et s’enchaîne en fondu sur la musique du jeu ; bouton son en haut à droite de l’accueil.
- **Interface** : bruitages discrets synthétisés (`audio.ui`, branchés dans `client/ui-sons.js`) pour le survol et le clic des boutons, les onglets, les choix de création, les panneaux, les répliques, le transfert d’objets, la barre de raccourcis et les écrits ; accord de cloches à la création du personnage. Survol à la souris seulement, jamais en rafale.
- **Bruitages** : chocs métalliques, coups reçus, soins, butin, niveau, mort (tambour et glas), éclats de cloche, tonnerre, murmures des PNJ.
- Les sons qui ne sont pas des échantillons de Flare (cloche, enclume, bêtes, luth, voix…) sont synthétisés. Volumes : objet `VOLUMES` en tête de `client/audio.js`.
- Fichiers : `client/assets/audio/` (≈ 3 Mo, MP3 mono), régénérés par `scripts/audio-flare.py` depuis un clone de flare-game. Licences (CC-BY-SA 3.0, CC-BY 3.0, CC0) : [LICENSE-ASSETS.md](LICENSE-ASSETS.md).
- Débogage : avec `?debug`, `window.__audio.state()` donne l'état du moteur et `window.__audio.renderDemo()` rend une démo hors ligne, `window.__audio.renderTitleTheme({ seed })` le thème de l’écran titre (sans le jouer).

## Graphismes

Un seul style, *prérendu*, façon Baldur's Gate / Diablo : personnages Flare, bâtiments, objets et flammes rendus dans Blender
(`tools/blender/`), décor de Flare. Un personnage ou un objet encore sans rendu prend une silhouette ou un objet Flare de repli.
Le décor prérendu reprend des tuiles de **Flare (le loup et les bâtiments du village sont rendus avec Blender, voir tools/blender/)** (https://github.com/flareteam/flare-game) sous licence **CC-BY-SA 3.0** : attribution obligatoire, et les images modifiées (`client/assets/prerendu/`) restent sous la même licence (partage à l'identique). Détail par fichier : [LICENSE-ASSETS.md](LICENSE-ASSETS.md).

### Portraits

Portraits façon Baldur's Gate : choisis à la création (vignettes, l'espèce choisie d'abord ; flèches sur téléphone), en grand sur la fiche (**C**),
en médaillon dans le HUD, et ceux des PNJ dans les dialogues ; un interlocuteur sans portrait (Mélis, les habitants) a un médaillon à son initiale.
Les anciens personnages reçoivent un portrait de leur espèce et de leur classe (`portraitOf` dans `shared/rules.js`).
- Une seule liste : `client/assets/portraits/index.json` (id, fichier, espèces, genre, classes conseillées, PNJ attribué `npc` — clé de
  `shared/lore.js`, `villageois:<type>` ou `monstre:<id>` —, cadrage `focus`, auteur, licence, source). Les images peuvent avoir n'importe quelle
  taille : le code recadre le buste (4:5) et le médaillon (carré autour de `focus`). Changer de portraits = changer les images et l'index.
- Jeu actuel : **Battle for Wesnoth** (GPL v2 ou ultérieure), recadré et étalonné par `tools/portraits/wesnoth.py`
  (cadrages dans `tools/portraits/cadrages.json`) ; voir [LICENSE-ASSETS.md](LICENSE-ASSETS.md).

Règles : voir [LICENSE-SRD.md](LICENSE-SRD.md).

Images et sons tiers : voir [LICENSE-ASSETS.md](LICENSE-ASSETS.md). Les musiques et bruitages viennent aussi de Flare (CC-BY-SA 3.0, CC-BY 3.0 ou CC0 selon le fichier). Les personnages prérendus viennent du projet [Flare](https://github.com/flareteam/flare-game) sous **CC-BY-SA 3.0** : toute redistribution doit citer les auteurs (attribution), et les images modifiées (nos planches le sont) doivent rester sous la même licence (partage à l'identique). Les planches se régénèrent avec `scripts/prerendu-atlas.py` à partir d'un clone de flare-game.
