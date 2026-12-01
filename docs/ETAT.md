# État du projet Brumeval (mémo de reprise)

RPG navigateur isométrique, fantasy sombre, règles D&D SRD 5.2.1, univers original (Cendrefort, le Glas).

**Conseil : ouvrir une nouvelle session pour chaque grand chantier** (halle, intérieurs, quêtes...). Le contexte reste léger et les fusions plus simples.

## Direction (novembre 2026)
**Jeu solo, et jeu en ligne jusqu'à 16 joueurs avec l'hôte dans le navigateur** (comme une partie multijoueur de BG1) :
- « Jouer seul » reste le défaut et marche hors ligne ;
- « Héberger » : la page de l'hôte fait tourner la `Zone` (sa sauvegarde = le monde), l'hôte est MJ, voit le code et la liste des joueurs, peut exclure ; 16 au maximum, hôte compris ;
- « Rejoindre » avec un code de 6 caractères ; le personnage de l'invité reste chez lui (`localStorage`), validé sommairement par l'hôte ;
- WebRTC (DataChannel) via PeerJS, mise en relation par `0.peerjs.com`, STUN publics, pas de TURN (certains réseaux bloquent) ;
- le serveur Node (WebSocket, comptes, SQLite) reste une option pour un monde permanent.
Code : `client/online/`, `shared/online.js`, `client/local-net.js`. Tests : `test/online.test.js`. Reste à vérifier sur le vrai Internet.

## Fait
- **Le réveil (décembre 2026)**, première scène jouable du pitch (`docs/narration/pitch-introduction.md`) : un personnage créé à l'instant (`char.prologue`, posé par les trois points de création) se réveille couché devant le chœur (`startPrologue`, état `lying`) ; le premier ordre le relève en trois temps (`rise`, tween dans `client/scene.js`), puis Mère Aldegonde l'aborde (`NpcSystem.engage`, sujet `reveil` dans `shared/lore.js`) : questions dans l'ordre voulu (drapeaux `rv_*`, question réservée au clerc), huitième drap, fiole (soins + drapeau `communion`) ou refus. Fin (`reveil_fini`) : fragments « Page du registre » (au nom du personnage, accordé d'après le portrait : `LORE_NOTES`, `fragmentOf`) et « Lettre scellée du régent » (objet de quête lisible), quêtes « Les pas des six » et « La lettre du régent » (Garin). Hugues et Bertil reconnaissent le Rendu au premier abord ; Aldegonde parle de la charrette la nuit. Monde neuf : 1er jour de la Lune du Glas, an 8, 22 h. Une réponse dans une conversation ouverte ne demande plus d'être à côté du PNJ. Tests : `test/reveil.test.js`. Reste du pitch : prologue en planches, linceuls et pas dans la cendre dessinés, huitième drap animé, essieu sonore, variante en ligne (draps par joueur, registre public), « Qui me pleure ? ».
- **Quêtes, dialogues à choix et déclencheurs (décembre 2026)** : données dans `shared/quests.js` (`QUESTS`, `TRIGGERS`, effets `does`, conditions `done` : `kill`/`has`/`flag`/`near`), moteur dans `server/quests.js` (vérification toutes les 0,5 s, compteur de monstres, objets de quête qui ne tombent que pour qui les cherche : `drops` `[objet, chance, { quest, step }]`). Un sujet de PNJ peut avoir des `replies` (chemin `sujet.réponse`), des `does` et des conditions `c.quest/active/questAt/done`. État dans `char.quests` et `char.trig`, filtré à l'import en ligne. Objets `quest: true` gardés à la mort et non déposables. Journal : onglet « Quêtes » (K) à côté de « Fragments » (N), bandeau « Nouvelle quête / Journal mis à jour / Quête accomplie ». Une réponse n'est acceptée que sous le nœud que le joueur a ouvert (`p.dlgOpen`), sans revérifier la condition du parent. Exemples : le tablier d'Aubin (Garin ; Aubin mène la nuit la charrette des morts, on l'entend sans le voir et il laisse le tablier au pied du gibet, chemin de l'ouest), les loups de la lisière (Hugues). Tests : `test/quetes.test.js`.
- **Dépouilles et transfert d'inventaire (novembre 2026)** : un monstre tué laisse sa dépouille (sa planche couchée sur une flaque sombre) au lieu du petit coffre ; vide, ce n'est qu'un décor (ni clic, ni contour, ni étiquette). Pleine, un clic y mène et ouvre la fenêtre de transfert (`#loot`) : dépouille et sac côte à côte, toucher un objet le prend ou le dépose, « Tout prendre ». Serveur : `openLoot`, `transfer` (messages `take`, `put`, `closeLoot`, réponse `container`), fenêtre fermée à plus de 2,5 cases. Dépouille d'un joueur : même rendu (sa planche de classe couchée, `cls`), toujours posée même vide, même fenêtre (réservée 60 s au défunt). Tests : `test/depouilles.test.js`.
- **Réapparition des monstres (novembre 2026)** : une semaine de jeu après leur mort (`RESPAWN_DELAY` dans `server/zone.js`, horloge du jeu, environ 2 h 48 réelles), au lieu de 30 s (90 s pour l'élite) ; les morts en attente sont gardés dans la sauvegarde du monde (`respawns`).
- **Contours des éléments interactifs (novembre 2026)** : lueur serrée (preFX `addGlow`, WebGL) sur PNJ, monstres, butin, écrits et joueurs, au survol de la souris (curseur main) ; Tab maintenue détoure tout ce qui est à l'écran ; bouton « Révéler » (œil) sur téléphone pendant 5 s. Écrits intégrés au rendu d'un bâtiment : anneau au sol. Couleurs dans `HIGHLIGHT` (`client/scene.js`)..
- **Portes et intérieurs en zones séparées, façon BG1 (novembre 2026)** : zones = `dehors` + l'intérieur de chaque bâtiment ouvert (`areaAt`, `DOORS` dans `shared/map.js`). Les intérieurs restent à leurs coordonnées sur la grille, mais un joueur ne franchit plus une porte à pied (`playerWalkable`, `Zone.pworld`) : clic sur la porte (contour sur l'ouverture, formes dans `DOOR_SHAPE` de `client/scene.js`) → il y va, passe de l'autre côté (`passDoor`, message `area`) → fondu au noir. Le serveur n'envoie à chacun que sa zone (joueurs, monstres, butin, PNJ, effets) ; pas de conversation, poursuite ni coup d'une zone à l'autre ; les monstres ne passent pas les portes, les PNJ si. La zone se déduit de la position sauvegardée. Tests : `test/portes.test.js`. Pour un donjon : une vraie autre grille, avec le même message `area`.
- **Retours GitHub (novembre 2026)** : menu vertical fermé par défaut, ouvert par Échap ou le bouton « Menu » (Échap ferme d'abord les panneaux ouverts), raccourcis affichés, entrée « Écran titre » (recharge la page après sauvegarde ; confirmation en ligne) ; bouton Pause à gauche du Menu sur ordinateur ; bouton « Repos » qui ne saute plus au clic ; terre (et non dallage) sous les tentes du camp gobelin et les ruines (#1, #2, #3).
- **Optimisation (novembre 2026)** :
  - textures déclarées dans un catalogue (`client/textures.js`) et chargées hors de Phaser ; celles du démarrage (décor de base, planches jouables, bâtiments visibles depuis l'arrivée : `client/preload.js`, `startupKeys` de `client/zones.js`) se chargent dès l'écran titre ;
  - écran de chargement (`#loading`) avec barre de progression : plus d'écran noir ;
  - service worker (`scripts/sw-template.js` → `dist-web/sw.js`, version web seulement) : cache d'abord pour les fichiers à empreinte, réseau d'abord pour la page, solo hors ligne après une première visite ;
  - monde découpé en zones de 16 × 16 cases (`client/zones.js`) : sol, arbres, remparts et décor créés près de la caméra seulement ; textures des bâtiments à l'approche, intérieurs près de la porte, planches des personnages quand ils approchent, libérées ensuite ;
  - objets isolés (`_props`) regroupés en un atlas rogné : **relancer `python3 scripts/atlas-props.py` après un nouveau rendu d'objet** (un test le signale) ;
  - obscurité en demi-résolution dehors, silhouettes sur masque d'opacité toutes les 4 images, teinte de saison peinte dans le sol ;
  - **lot 1 après relecture par 3 experts** : tweens arrêtés à la destruction des vues (fuite), service worker sans `skipWaiting` en mise à jour + bandeau « Nouvelle version – Recharger », page réseau `no-cache` et versionnée (`<meta name="brumeval-version">`), perte de contexte WebGL → message + rechargement, échecs de texture réessayés (`online`, 30 s), bornes et masque des bâtiments en une lecture et construction étalée (4 ms/image), test des silhouettes corrigé, pas d'ombre/torche inutiles, barre de vie redessinée si les PV changent, monde en pause onglet masqué (solo) et `wakeLock` (hôte), précache réduit (page, JS, CSS, démarrage ; le reste à la demande ; rien en `saveData`/2g/3g), bundle découpé (Phaser à part, PeerJS et `online/*` en chunks dynamiques), 1 musique décodée en mémoire sur mobile, téléversements de textures étalés (1 nouvelle texture Phaser par image).
- **Graphismes : mode « prérendu » seul** (pixel art, ancien rendu par blocs et bouton « Graphismes » supprimés ; replis minimaux gardés pour les ajouts futurs).
- **Pause tactique façon BG1**, manuelle par défaut (Espace ou bouton) ; **déplacement au clavier** (ZQSD/WASD/flèches) et joystick tactile.
- **Portraits Wesnoth (GPL)**, choix à la création, **fiche de personnage façon BG**, portraits des PNJ.
- **Personnages refaits en 3D** à partir des sources de Flare (10 planches : Garin, Bertil, Mélis, Fennec, Aldegonde, gardes...), villageois (19 planches) et PNJ prérendus.
- **Enceinte et remparts** : remparts sur textures photo Poly Haven (CC0), courtine de 2 cases d'épaisseur rendue par morceaux, chemin de ronde, tours de courtine et tours de garde aux portes.
- **Faubourgs** du Relais (nord, route de la forêt) et des Tanneurs (sud), hors les murs.
- Grand bourg 128×128 : marché, 25 logis dans les murs, boulangerie, échoppe, ferme, écuries (ferme, relais, auberge), gibet hors les murs (chemin de l'ouest), croix de carrefour (3), 24 villageois avec routines. Spec : `docs/village-spec.md`.
- **Analyse historique** du village : `docs/village-historique.md`.
- Interface refaite (pierre/laiton/parchemin, Cinzel/EB Garamond/IM Fell) ; textes Phaser (noms, lieux, bulles) alignés dessus ; bulles de dialogue décalées ou différées quand elles se chevauchent.
- Son : musiques Flare, ambiance positionnelle, bruitages. Calendrier, saisons, météo.
- **Démo publiée sur GitHub Pages : https://jguillevic.github.io/brumeval/** (`.github/workflows/pages.yml`, `npm run build:web` → `dist-web/`). L'artefact claude.ai a été supprimé.

## À faire ensuite
- **Optimisation, priorité : saccades EN MARCHANT sur téléphone** (constaté par le joueur ; à confirmer après le lot 1). Cause probable : premier téléversement GPU des grandes images (17-24 ms par planche/intérieur mesurés en WebGL logiciel) et libération/rechargement des textures en mémoire limitée. Toutes les mesures jusqu'ici sont sans GPU (Canvas et SwiftShader) : **profiler sur le vrai téléphone** (Android : `chrome://inspect` depuis le PC en USB ; iPhone : Safari Web Inspector depuis un Mac). Pistes par gain/effort :
  1. rogner les planches de personnages (2160×912, environ 8 Mo GPU chacune, beaucoup de vide) en atlas serrés : /2 à /3 de mémoire et de temps de téléversement ;
  2. sur mobile, précharger les planches de villageois et PNJ pendant le titre et le chargement ; marge de préchargement des textures plus large que la marge de construction ; délai avant de libérer une texture qui vient de sortir ;
  3. décor et intérieurs en résolution réduite sur mobile ;
  4. textures compressées KTX2/Basis (le plus efficace, le plus gros chantier).
- **Optimisation, lot 2 (relecture experts)** :
  - fusionner les bandes de bâtiments (environ 800 au total, majorité des GameObjects) là où aucun personnage ne passe derrière : d'abord bandes consécutives de même profondeur, puis une image ou RenderTexture par bâtiment/zone ;
  - obscurité : toutes les lumières en un seul lot (`beginDraw`/`batchDraw`/`endDraw`, lumière en mode ERASE) ou 30 Hz ; ne rien redessiner dans un intérieur immobile ;
  - plafond mémoire des textures sur mobile (budget, éviction des plus lointaines), ne pas garder l'image HTML après `addImage` ;
  - polices hébergées sur le site (woff2 sous-ensemble latin) au lieu de Google Fonts ;
  - PNG restants : essayer WebP sans perte ; musique : précache des seuls effets, thèmes à la demande ;
  - mineur : arrondir la profondeur des personnages, pause des animations hors champ, `resize` avec délai et `viewport-fit=cover`, envoyer les écrits (`lore`) seulement à la connexion, repeindre la teinte de saison zone par zone.
- Halle du marché ; moulin et ruisseau ; tanneries au bord de l'eau.
- Donjons : une zone sur une autre grille (même passage `area` que les portes), maisons fermées « verrouillées » cliquables.
- Attitudes hors combat (assis, au travail...) : abandonnées pour l'instant, trop chères.
- Introduction : prologue en planches (livre d'heures), décor de la scène (linceuls, pas), écran de chapitre ; marchand (Fennec), équipement, chargement à la demande par zone.

## Repères
- CI (`.github/workflows/ci.yml`) : tests et constructions à chaque envoi et sur chaque PR vers main.
- Tests : `npm test` · build serveur : `npm run build` · démo un fichier : `npm run build:solo` · démo en fichiers : `npm run build:web`.
- Rendus Blender : `/home/user/blender-venv/bin/python tools/blender/bourg_decor.py <objet> --samples 32` (objets de décor, ex. `croix`), `bourg.py`, `rempart.py`.
- Débogage navigateur : `?canvas&debug` → `window.__zone`, `window.__scene`, `window.__audio`, `window.__online`.
- Commandes MJ dans le chat : `/meteo`, `/saison`, `/heure`, `/date`, `/aide`.
