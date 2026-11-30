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
- **Optimisation (prioritaire, chantier prêt à relancer)** : écran noir et chargement long au démarrage, ralentissements en sortant des bâtiments. Plan validé : précharger dès l'écran titre, écran de chargement avec barre de progression, service worker (cache, solo hors ligne), découpage de la carte en zones (objets créés seulement près de la caméra, textures des intérieurs/faubourgs/monstres à la demande, atlas), allègements par image (obscurité en demi-résolution, silhouettes testées moins souvent, rien hors champ). Mesurer avant/après.
- Halle du marché ; moulin et ruisseau ; tanneries au bord de l'eau.
- Intérieurs façon BG : clic sur la porte, zone séparée (église, auberge, forge, boulangerie, échoppe, maison de Garin), même mécanisme que les futurs donjons.
- Attitudes hors combat (assis, au travail...) : abandonnées pour l'instant, trop chères.
- Quêtes discrètes, marchand (Fennec), équipement, chargement à la demande par zone.

## Repères
- Tests : `npm test` · build serveur : `npm run build` · démo un fichier : `npm run build:solo` · démo en fichiers : `npm run build:web`.
- Rendus Blender : `/home/user/blender-venv/bin/python tools/blender/bourg_decor.py <objet> --samples 32` (objets de décor, ex. `croix`), `bourg.py`, `rempart.py`.
- Débogage navigateur : `?canvas&debug` → `window.__zone`, `window.__scene`, `window.__audio`, `window.__online`.
- Commandes MJ dans le chat : `/meteo`, `/saison`, `/heure`, `/date`, `/aide`.
