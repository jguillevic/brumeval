# Backlog de Brumeval

Source : **revue du POC du 4 décembre 2026** (workflow `.claude/workflows/revue-jalon.js`). Sept relecteurs ont travaillé en parallèle, puis chaque constat A ou B a été vérifié par un contradicteur indépendant. Les gravités ci-dessous sont celles **après vérification**.

Gravité : **A** bloquant · **B** majeur · **C** mineur · **D** finition. Coût : **S** moins d'une heure · **M** une session · **L** plusieurs sessions.
Les identifiants (`tech-1`…) renvoient au rapport complet de la revue.

## Bulletin

| Discipline | Note /10 | En une phrase |
|---|---|---|
| Performance et build | 7,5 | La discipline la plus soignée : tick à 0,3 ms, 50 octets par invité et par tick. Un pic A* à corriger, aucun budget de taille surveillé. |
| Technique | 7 | Un seul moteur autoritaire, `shared/` pur, 96 % de couverture. Mais : écrasement de sauvegarde, aucune barrière d'erreur, trois fichiers monolithiques. |
| Narration | 7 | Le meilleur point du POC (voix, prologue, « Qui me pleure ? »). Mais : pas de bible, accords au féminin absents, mystère éventé trop tôt. |
| Multijoueur | 6,5 | L'hôte revalide les ordres et résiste au fuzz. L'import de personnage reste trop permissif, et l'invité peut perdre des objets. |
| QA et UX | 6,5 | Jouable de bout en bout sans erreur console. Le double-clic ne marche jamais à la souris ; l'accessibilité clavier est fragile. |
| DA et level design | 6,5 | Bourg fait main et cohérent. Hors les murs, tout est aléatoire ; aucun crédit d'asset publié ; une seule carte possible. |
| Game design | 5 | Combat SRD solide, mais la boucle est vide : camps mortels au niveau 1, rien d'utile à acheter, pas d'usure entre combats. |

**À ne pas casser :** un seul moteur de règles pour solo, hôte et serveur ; `shared/` pur avec hasard injecté ; les tests ; l'encodeur différentiel ; les voix des PNJ ; l'éclairage commun des assets Blender.

## A : bloquants

- [x] **tech-1** (S) Un deuxième onglet écrase un autre personnage : toutes les écritures visent l'emplacement « courant » partagé (`client/saves.js:64-73`, `local-net.js`, `guest.js`). Figer l'emplacement à l'ouverture, le passer explicitement, verrou par emplacement (`navigator.locks`), test de non-régression.
- [x] **monde-1** (S) La démo publique ne crédite aucun asset tiers (Flare CC-BY-SA, Wesnoth GPL, CC-BY) : non-conformité de licence. Copier `LICENSE-ASSETS.md` dans les builds web et solo, écran « Crédits » à l'accueil.

## B : majeurs

- [x] **tech-2** (M) Aucune barrière d'erreur : une exception dans `Zone.tick` fige le jeu sans message, et fait tomber le serveur Node. try/catch par sous-système, bandeau d'erreur et sauvegarde côté client, sortie propre et écriture atomique côté Node.
- [ ] **tech-3** (L) `main.js` (1 422 lignes, sans test, touché par un tiers des commits), `scene.js` et `zone.js` (1 787 lignes) sont monolithiques. Découpe progressive : `shared/combat.js` pur, table de commandes pour `handle`, handlers réseau par domaine.
- [x] **reseau-1** (S) L'invité perd les objets inconnus de l'hôte (versions différentes) : sa sauvegarde est écrasée par la version filtrée. Version de protocole dérivée du contenu, refus si elle diffère.
- [x] **qa-1** (S) Le double-clic du sac et du commerce ne fait jamais rien à la souris : le redessin détruit la cible entre les deux clics. Gérer `e.detail === 2` dans `click`.
- [x] **design-1** (M) Les camps de départ sont mortels au niveau 1 : la quête des loups est gagnée 20 à 33 % du temps par un guerrier, 0 à 1 % par un clerc (simulation, 4 000 combats par cas). Zone d'apprentissage, meutes réduites.
- [x] **design-2** (M) Rien d'utile à acheter : la boucle « gagner puis dépenser » est vide. Donner un effet au sel, à la chandelle, à la pierre à aiguiser ; objets à rareté chez les marchands. **Fait** (lot 6c) : consommables, pièces +1, messes et offrandes, rachat de la dépouille par Bertil.
- [x] **design-3** (S) Le repos court automatique (+50 % des PV après 30 s) supprime l'usure entre les combats. Dés de vie du SRD, ou repos courts limités. **Cap décidé** : plus de repos court, fioles de cendre et repos à la Veille (lot 6b).
- [x] **narration-accords-genre** (M) Personnage féminin : le journal et les PNJ restent au masculin. Fonction partagée `accorder(texte, char)` pour `{e}`, `{il|elle}`…
- [x] **narration-un-des-sept-en-ligne** (L) L'histoire « l'un des sept » ne tient pas à plusieurs joueurs. Réveil différent à partir du 8e Rendu, vocabulaire du multijoueur.
- [x] **monde-3** (L) Aucune infrastructure multi-cartes : un donjon casserait sauvegardes et rendu. Registre `MAPS`, `char.pos.map`, une Zone par carte, id stables des points d'apparition. **Prérequis du donjon.**

## C : mineurs

**Technique**
- [ ] tech-4 (M) Jets de sauvegarde hors SRD : données absentes des monstres, constantes en dur, maîtrise de classe ignorée.
- [x] tech-5 (M) Migrations du personnage dispersées et sans numéro de version → `shared/migrations.js`.
- [x] tech-6 (S) Index de sauvegarde illisible → tous les personnages disparaissent de la liste. Reconstruire depuis les clés.
- [ ] tech-7 (S) Mort et réveil, paralysie, Ténacité, Renversement, Fougue sans tests → `test/combat.test.js` avec dés imposés.

**Multijoueur**
- [x] reseau-2 (M) Import trop permissif (niveau 20, 1 M d'or, objets de quête, histoire sautée) : liste blanche de champs, plafonds.
- [ ] reseau-3 (S) Serveur Node : scrypt synchrone, essais illimités, un client peut figer la partie.
- [x] reseau-4 (S) Un invité peut basculer la pause 40 fois par seconde et inonder le chat.
- [x] reseau-5 (S) Exclusion sans effet durable ; places occupées par des connexions sans personnage.
- [ ] reseau-6 (M) L'invité enregistre sans contrôle ce que l'hôte envoie ; pas d'image clé périodique.
- [ ] reseau-7 (M) Pas de reconnexion automatique ; hôte en arrière-plan probablement ralenti.

**QA et UX**
- [x] qa-2 (S) À 1024 × 768, la barre d'actions passe sous le chat et le journal.
- [x] qa-3 (S) Création : le focus clavier se perd, l'état sélectionné n'est pas annoncé (`aria-pressed`).
- [x] qa-4 (S) Tab et Entrée pris par le jeu : pas de navigation clavier dans les panneaux.
- [x] qa-5 (S) Échecs d'écriture de la sauvegarde silencieux ; demander `navigator.storage.persist()`.
- [x] qa-6 (S) Éclairs plein écran et tremblement de caméra ignorent `prefers-reduced-motion`.
- [ ] qa-8 (M) Étiquettes qui se chevauchent, scène presque noire en plein jour, porte invisible de l'intérieur.

**Game design**
- [ ] design-4 (L) Contenu plafonné au FP 1, tout réapparaît au repos long : viser les niveaux 1 à 4, boss de fin d'acte.
- [x] design-5 (S) La mort « lourde » coûte peu. **Cap décidé** : la mort laisse la cendre sur la dépouille et coûte de la Communion (lot 6a).
- [x] design-6 (S) Le clerc est nettement plus faible au niveau 1 à 3 (Flamme sacrée en attaque automatique).
- [x] design-7 (S) Fracassement (sort du 2e niveau) utilisable au niveau 1.
- [x] design-9 (S) Une nuit à l'auberge peut tuer un personnage de niveau 1.

**Narration**
- [x] narration-mystere-evente (S) Le mystère central se lit en deux répliques dès la première journée.
- [x] narration-six-impasse (S) « Les pas des six » ne se termine jamais.
- [x] narration-bible-absente (M) Pas de bible : l'en-tête SPOILER de `lore.js` est périmé. **→ `docs/narration/bible.md`.**
- [x] narration-aubin-ankou (S) Aubin redevient le mécanisme de réapparition, que le verdict avait coupé.
- [x] narration-contradictions-monde (S) Contradictions entre PNJ, villageois et notes (à trancher dans la bible).
- [x] narration-calendrier-registre (S) Deux calendriers pour la même page de registre.
- [x] narration-regent-1356 (S) « Le régent » en 1356 : anachronisme de titre.

**DA et level design**
- [ ] monde-2 (M) Camp, ruines et forêt sont du bruit aléatoire : dessiner à la main au moins le camp et l'entrée des ruines.
- [x] monde-4 (M) Coordonnées en dur dupliquées entre fichiers → `PLACES` seule source d'ancres.
- [ ] monde-5 (M) Lac Noir vide, routes qui finissent dans le vide.
- [ ] monde-6 (M) Les portraits Wesnoth contredisent sprite et rôle des PNJ.
- [x] monde-7 (S) Assets originaux non déclarés, sources Wesnoth non épinglées.
- [ ] monde-8 (M) 6 bâtiments ouverts sur 68 : aucun signe des entrées praticables, aucune réponse au clic sur les autres.

**Performance**
- [x] perf-1 (S) Poursuite d'une cible inaccessible : A* de 15 000 nœuds à chaque tick (×28 sur le coût du tick).
- [ ] perf-2 (L) Zone solo sur le fil principal, sans budget de tick (Web Worker à terme).
- [x] perf-3 (S) Aucun budget de taille surveillé (code +40 %, CSS +69 %) → contrôle en CI.
- [x] perf-4 (S) Commentaire CSS cassé : avertissement à chaque build, règle `.modes` perdue.
- [x] perf-5 (S) `npm run build` + Node : un seul JS de 2,2 Mo, sans compression ni cache.
- [ ] perf-6 (S) Serveur Node sans encodeur différentiel (100 fois le débit WebRTC).

## D : finitions

~~tech-8 (spawns sans version de carte)~~ fait · reseau-8 (préfixe des fichiers statiques, MJ par nom) · ~~reseau-9 (limites de taille incohérentes)~~ fait · ~~qa-7 (formulaire serveur affiché un instant en solo)~~ fait · ~~qa-9 (coquilles d'interface)~~ fait · design-8 (écarts au SRD du bestiaire) · ~~narration-finitions (apostrophes, tutoiement)~~ fait · monde-9 (deux familles d'arbres) · perf-7 (petits coûts par image) · perf-8 (démo un seul fichier de 16 Mo).

## Lots proposés

Chaque lot touche ses propres fichiers et peut tourner dans sa propre session.

| Lot | Contenu | Quand |
|---|---|---|
| 1. Sauvegardes et robustesse | tech-1, tech-6, qa-5, tech-2 | Tout de suite |
| 2. Crédits et licences | monde-1, monde-7 | Tout de suite |
| 3. Interface | qa-1, qa-2, qa-3, qa-4, qa-6, qa-7, qa-9, perf-4 | Tout de suite (coordonner avec le lot 1 sur `main.js`) |
| 4. Réseau | reseau-1, reseau-2, reseau-4, reseau-5, reseau-9 | Tout de suite |
| 5. Perf et build | perf-1, perf-3, perf-5 | Tout de suite |
| 6a. La cendre, monnaie unique | Fusion de l'or et de l'XP, montée de niveau à la Veille, cendre laissée sur la dépouille, Communion perdue à la mort, migration des sauvegardes (commence par tech-5), partage en ligne ; design-5 | Ensuite (cap décidé, voir `docs/PILIERS.md`) |
| 6b. Soins, repos et difficulté | Fioles de cendre (3, + fragments de cloche), fin du repos court, la Veille seul lieu de repos (soins, fioles, sorts, Second Souffle, réapparition), Fougue rechargée hors combat, auberge sans repos, potions retirées des boutiques ; design-1 (zone d'apprentissage, camps échelonnés), design-3, design-6, design-7, design-9 | En parallèle de 6a, en coordonnant `server/zone.js` |
| 6c. Usages de la cendre | design-2 : consommables thématiques, rareté chez les marchands, messes et offrandes, services du bourg | **Fait** (prix : `tools/simulation/economie.mjs`) |
| 7a. Bible narrative | narration-bible-absente, puis arbitrage des contradictions (contradictions-monde, calendrier-registre, regent-1356, aubin-ankou) | **Fait** : `docs/narration/bible.md` |
| 7b. Accords au féminin | narration-accords-genre | Dès maintenant (aucune décision requise) |
| 7c. Récit de la tranche | Section 10 de la bible : Rendus en trop (un-des-sept-en-ligne), mystère (mystere-evente), pas des six, Aubin, faits de monde, calendrier, « le dauphin », finitions | **Fait** : `test/recit.test.js` |
| 8. Socle du donjon | monde-3, monde-4, puis tech-3 (tech-5 part avec 6a) | Avant la crypte de la tranche verticale |

Caps décidés en séance de vision : voir `docs/PILIERS.md`.

## Après la revue

| Lot | Contenu | Quand |
|---|---|---|
| 9. La crypte du Glas | Production de `docs/niveaux/crypte.md` : carte grise jouable (porte : playtest), équilibrage au bot, textes, habillage | **Étapes 1 à 3 faites** (carte grise derrière `?crypte`, entrée par le mausolée des abbés au cimetière des ruines ; équilibrage : `tools/simulation/crypte.mjs` ; textes définitifs, indices de Bertil et Hugues vers le mausolée, retour chez Aldegonde et chapitre II « Rouverte »). **Habillage et éclairage faits** (décembre 2026, `tools/blender/crypte.py`) : sols propres à chaque salle (cendre et pas des six, os, tombales, eau noire, moellons), murs à couronnement et murs du côté de la caméra coupés bas, ossuaire chargé, chapelle noyée, tombeau vide d’Hélier, grille rendue (contour au survol), sept linceuls, herse et niches de cierges, soupiraux ; 30 lumières qui dessinent les salles, obscurité 0,95, lumière du joueur 210. **Salles meublées** (8 décembre 2026) : bénitier, bancs et ex-voto (narthex), os qui débordent des murs, murets de crânes et fémurs (ossuaire), autel, retable effondré et bancs renversés (chapelle), enfeus, plaques et gisants (caveau), râteliers vides et coffres forcés (antichambre), dortoir des six (lits, coffres, râteliers, étendard et bannières du dauphin) ; vraies collisions (`T.PROP`), couloirs et aire du boss libres, équilibrage au bot inchangé. Reste : le playtest de toute la tranche (lisibilité dans le noir à confirmer sur téléphone ; animer les flammes rendues des niches si le noir les fige trop). Pistes : un aperçu de la salle des six plus éclairé si le dortoir reste trop noir au playtest ; mobilier des boyaux (encore nus). **Décidé** : la masse de frère reste la clé du sergent (guerrier 98 % au boss, récompense de « lire le monde »). **Fait** (lot 9 bis) : guerrier sur la crypte entière 31 → 88 % (aller-retour 61 → 92 %), clerc 78 → 92 %, magicien 92-93 %, boss inchangé (95/95/93 %) — correction du bot (arc court et recul devant les morts plus lents, aucune règle changée). **Fait** : rééquilibrage des classes au boss frais, 300 parties (avant → après) : guerrier 95 → 95 %, magicien 100 → 95 % (0 → 1,1 fiole), clerc 62 → 93 % (1,8 → 0,9 fiole) — Évocateur au SRD (Sort mineur puissant), Arme spirituelle pour le clerc, incantation de 0,5 s des sorts à emplacement ; détail dans `docs/ETAT.md` (lot 9, point 7). **Fait** : salles resserrées (9 décembre 2026, carte v3, 40 × 53) : narthex 108 → 77 cases, ossuaire 156 → 68, chapelle 132 → 65, salle des six 252 → 165, caveau presque inchangé ; mobilier dense, narthex éclairé, boss entre les rangées de tombes ; bot à 300 parties dans la cible 85-95 % pour les trois classes, sans toucher aux monstres ni aux classes (`docs/niveaux/crypte.md`, section 9) |
| 10. Planches du prologue | Remplacer les planches vectorielles (« effet Paint », retour du joueur) par de **vraies enluminures du domaine public** (Gallica, Wikimedia Commons), recadrées et teintées : peste de Tournai (Gilles Li Muisis, 1349), danses macabres, fonte de cloches… Licence et source de chaque image dans `LICENSE-ASSETS.md` et à l'écran Crédits. Le texte des planches ne change pas. | **Fait** : planches I à VI (`client/assets/prologue/`, `scripts/enluminures.py`) ; la VII reste dessinée |
