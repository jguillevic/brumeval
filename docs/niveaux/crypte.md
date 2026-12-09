# La crypte du Glas : fiche de conception

Dernier lieu de la **tranche verticale** (`docs/PILIERS.md`) : le premier donjon, sur une nouvelle carte, avec la **révélation** et le **boss de fin de chapitre**. Les caps ci-dessous ont été tranchés par le directeur créatif le 4 décembre 2026 (**[tranché]**). Tout le reste est une proposition, à ajuster au moment de la carte grise.

**Prérequis :** le lot 8 (socle multi-cartes). **Références :** `docs/narration/bible.md` (sections 1, 2, 4, 6) et `docs/PILIERS.md`.

---

## 1. Fiche de quête

- **Accroche** : la fin de « Les pas des six » : « Sous les dalles de l'abbaye, il y a une crypte. Les pas des six y descendent. Aucun ne remonte. »
- **Objectif visible** : suivre les pas des six sous l'abbaye.
- **Ce que le joueur découvre** :
  1. Les six compagnons du dauphin, que personne n'a pleurés, sont revenus **Levés**, sans souvenir. Ils sont ce que le joueur serait devenu sans quelqu'un pour le pleurer.
  2. **La révélation [tranché]** : Aldegonde a sonné à rebours pour faire revenir Mélis.
- **Fin** : retour à la Veille. Aldegonde ne nie plus, mais ne raconte pas (« Vous avez vu la caisse. Alors vous savez ce qu'une mère peut faire avec une corde. »). Écran de chapitre : **II**.
- **Ce qui reste caché** (bible, section 2) : la chute d'Aldegonde, Hélier père de Mélis, la Veille comme deuil.

## 2. Structure [tranché : moyenne, avec raccourci]

Cinq ou six salles, environ 25 minutes pour un personnage de niveau 2-3. La Veille étant le seul lieu de repos, **le raccourci est obligatoire** : une grille, fermée de l'intérieur, qu'on ouvre en arrivant près du boss et qui ramène à l'escalier d'entrée.

```
            [Surface : ruines du Glas, stèle, tombe vide de Dom Hélier]
                                   │ mausolée des abbés, au milieu du cimetière clos des ruines : escalier sous les dalles
                          ┌────────┴────────┐
                          │ 1. LE NARTHEX    │  pas des six dans la cendre ; 2 Levés
                          └───┬─────────┬───┘
               ┌──────────────┘         └──────────────┐
   ┌───────────┴───────────┐                ┌──────────┴──────────┐
   │ 2. L'OSSUAIRE DES      │                │ 3. LA CHAPELLE       │
   │    FRÈRES (squelettes) │                │    BASSE (noyée)     │  détour : ÉCLAT
   │    ► LA PETITE CAISSE  │                │    d'Ossanne caché   │  D'OSSANNE
   └───────────┬───────────┘                └──────────┬──────────┘
               └──────────────┐         ┌──────────────┘
                          ┌───┴─────────┴───┐
                          │ 4. LE CAVEAU DES │  goule + Levés ; arme peu commune
                          │    ABBÉS         │
                          └────────┬────────┘
                                   │
                          ┌────────┴────────┐        ┌───────────────────────┐
                          │ 5. LA GRILLE     │───────►│ raccourci vers le 1    │
                          │    (on l'ouvre)  │        │ (ouvert une fois pour  │
                          └────────┬────────┘        │  toutes)               │
                                   │                  └───────────────────────┘
                          ┌────────┴────────┐
                          │ 6. LA SALLE DES  │  BOSS : les six
                          │    SIX LINCEULS  │
                          └─────────────────┘
```

**Courbe de rythme :**

| Salle | Rythme | Contenu |
|---|---|---|
| 1. Narthex | Tension | Arrivée, lumière qui baisse, les pas. Deux Levés lents, pour reprendre la main. |
| 2. Ossuaire | Combat, puis **révélation** | Squelettes (la règle des morts : ossuaire = squelettes). La petite caisse, dans un renfoncement. |
| 3. Chapelle basse | Exploration (facultative) | Eau jusqu'aux chevilles, zombies noyés plus tard. L'**éclat d'Ossanne** est caché ici : l'exploration est récompensée (pilier « lire le monde »). |
| 4. Caveau des abbés | Combat difficile | Une goule (cendre avalée) et des Levés. Le tombeau vide d'Hélier fait écho à la surface. **Arme peu commune.** |
| 5. La grille | Repos du joueur (pas du personnage) | On ouvre la grille : soulagement, le chemin du retour est court. Dernier moment pour boire une fiole ou remonter. |
| 6. Les six linceuls | **Boss** | Voir la section 4. |

## 3. La révélation : la petite caisse [tranché]

Dans un renfoncement de l'ossuaire, à l'écart des os des frères, une **petite caisse** :
- Bertil l'a clouée (sa réplique « Petite caisse. Elle pesait rien. » prend tout son sens).
- **Le couvercle a été soulevé de l'intérieur** : les clous sont tordus vers l'extérieur.
- Dedans, il n'y a pas d'os, seulement une **coiffe de sœur**, pliée.
- Gravé au couvercle : **« MÉLIS »**. En dessous, d'une autre main (celle du carnet d'Anselme) : **« rouverte par sa mère »**.

Le texte d'examen ne relie rien : il décrit. C'est le joueur qui fait le lien avec la petite du puits, la Mère de la Veille, la corde à rebours du carnet et la coiffe. On pose le drapeau `vu_caisse`, qui ouvre ensuite les sujets « débloqués après la crypte » (bible, section 2).

## 4. Le boss : les six [tranché]

Les six compagnons du dauphin, revenus **Levés** parce que personne ne les a pleurés.
- **Le sergent des six** (boss, FP 2-3) est le seul à garder un geste de vivant : il compte ses hommes. « Six. … Sept ? » quand le joueur entre, en écho à Hugues.
  - Proposition de profil, à régler au bot de simulation : CA 15, une soixantaine de PV, deux frappes, **« Rassemblement »** (il rappelle un Levé tombé, une ou deux fois par combat), sensible au contondant et au sel (règle des morts).
- **Les cinq autres** : des Levés un peu plus solides que ceux de la carte (ils portaient l'équipement du dauphin), qui entrent dans le combat par vagues, en se levant de leurs linceuls.
- **Lisibilité** : six linceuls disposés comme dans l'église de la Veille, ce qui renvoie à la première scène du jeu. À la fin du combat, **le septième linceul, vide**, est celui que le joueur aurait dû occuper.
- **Mort du joueur ici** : il revient à la Veille, et sa cendre reste au pied des linceuls. Le raccourci rend le retour court ; c'est le moment Dark Souls voulu.

## 5. Récompenses [tranché : les quatre]

- **Éclat d'Ossanne** : caché dans la chapelle basse, hors du chemin principal. Rapporté à Aldegonde, il donne une fiole de plus (règle du lot 6b, au plus deux éclats).
- **Le gambison du sergent** : objet unique, peu commun, une armure légère avec un petit bonus (à régler).
  - **Cohérence à corriger** : aujourd'hui, Hugues dit « Sept gambisons. J'ai compté. » sous l'appentis de Bertil. Il dira désormais **« Six gambisons. Il en manque un : celui du sergent. »** Le sergent est revenu chercher le sien avant de descendre. Le gambison du joueur reste parmi les six, « le seul raccommodé ». Cela plante aussi un indice avant la crypte.
- **Beaucoup de cendre** : assez pour un niveau, à remonter vivant jusqu'à la Veille, d'où le dilemme du raccourci.
- **Une arme peu commune** (+1) dans le caveau des abbés : une masse de frère, contondante, utile contre les morts.

## 6. Textes à écrire

Dans la voix de la bible (vouvoiement, ellipses, apostrophes courbes, accords par marques) :
- l'entrée : le mausolée des abbés, au milieu du cimetière clos des ruines (décision du joueur, décembre 2026), l'escalier sous ses dalles, et les pas des six dans la cendre ;
- la petite caisse (examen) ;
- le sergent : son compte, et une ou deux répliques à la mort ;
- le septième linceul vide ;
- Aldegonde au retour, et le chapitre II ;
- la nouvelle réplique de Hugues sur les gambisons ;
- les sujets « après la crypte » chez Bertil, Ysabeau et Garin (bible, section 2).

## 7. Assets

- **Tuiles et décor** de crypte : dalles, voûtes basses, ossuaire (piles d'os, crânes alignés), chapelle basse inondée, caveau et gisants, grille, six linceuls. À rendre dans Blender, avec la même lumière que le reste du jeu (`tools/blender`).
- **Éclairage** : obscurité presque totale, la torche et quelques cierges ; la lumière est une ressource (pilier « lire le monde »).
- **Personnages** : le sergent des six et les Levés en équipement du dauphin, en planches prérendues comme les autres.
- **Objets** : l'icône du gambison du sergent, de la masse de frère et de la coiffe.
- **Son** : l'écho, l'eau qui goutte, et un glas lointain et fêlé.

## 8. Ordre de production et critères de fin

1. **Carte grise jouable** (sans habillage) : salles, portes, grille et raccourci, rencontres, passage depuis les ruines (lot 8). **→ Porte : tu la joues.**
2. **Équilibrage** au bot : le boss doit être battu par un personnage de niveau 3 avec 1 à 3 fioles consommées, et la crypte doit user réellement.
3. **Textes** (section 6), puis **habillage** (section 7).
4. **Critères de fin** :
   - la crypte se fait en solo et à plusieurs, sur PC et sur téléphone ;
   - la mort et la reprise de la cendre fonctionnent dans la crypte ;
   - la révélation n'est accessible qu'ici ;
   - le chapitre II s'ouvre au retour à la Veille.
5. **Porte finale** : ton playtest de toute la tranche verticale.

## 9. Salles resserrées (lot 9, 9 décembre 2026)

Le mobilier flottait dans des salles trop grandes. Les salles sont resserrées pour qu'il les remplisse ; la suite des salles, la grille et le raccourci, la petite caisse dans son renfoncement, l'éclat derrière les piliers, le gisant à la masse et le tombeau d'Hélier restent à leur place dans le récit. Carte `crypte` en **version 3**, 40 × 53 cases (avant 50 × 70) ; les identifiants des apparitions ne changent pas.

| Salle | Avant (cases de sol) | Après | Ce qui la remplit |
|---|---|---|---|
| 1. Narthex | 108 | 77 | bénitier, lutrin, bancs dans des enfoncements, ex-voto, braséro, cendre et pas des six |
| 2. Ossuaire | 156 | 68 | tas d'os, deux piles de crânes, murets, fémurs, éboulis ; renfoncement de la caisse à l'ouest |
| 3. Chapelle basse | 132 | 65 | autel, retable, sainte, lutrin, bancs renversés, ex-voto au-dessus de l'eau |
| 4. Caveau des abbés | 160 | 140 | presque inchangé : enfeus, plaques, gisants, allée centrale |
| 5. Antichambre | 50 | 32 | râteliers vides, coffres forcés, caisses, traînée des six |
| 6. Les six linceuls | 252 | 165 | dortoir tout autour (lits, coffres, râteliers, étendard, bannières), deux rangées de quatre tombes au milieu |

- **Les salles sont décrites une fois** dans `CRYPTE_SALLES` (`shared/map.js`) : la carte les creuse, et `world.rooms` dit au client quel sol et quels murs poser (`roomAt` de `client/prerendu-decor.js`, plus de coordonnées en dur).
- **Couloirs** plus courts. Le chemin par les salles fait 66 cases de l'escalier à la grille ; le raccourci en fait 42.
- **Le boss** se bat **entre les rangées** : le sergent dort en (18, 47), au milieu des huit tombes ; ses cinq Levés dorment dans les linceuls des deux rangées. L'aire `CRYPTE_AIRE_SERGENT` (12..24 × 42..50) ne porte aucun meuble. Les tombes font des piliers bas autour desquels on recule sans s'acculer.
- **Le narthex** (la première image en bas de l'escalier) : un jour froid tombe de l'escalier ; il y a deux niches de cierges de part et d'autre des marches, un braséro de braises au coin sud-ouest, des cierges aux quatre coins et un soupirail à l'est. On lit la salle entière et les deux Levés qui attendent dans la cendre. Les pas des six vont de l'escalier vers l'ouest.
- **Nouveaux rendus** (`tools/blender/crypte.py`, section « salles resserrées ») : `crypte_lutrin`, `crypte_brasero`, `crypte_cranes_pile`, `crypte_caisses`.
- **Équilibrage** vérifié au bot (300 parties par classe et par cas). Monstres, Soins du clerc et masse de frère sont inchangés. Le détail et les chiffres sont dans `docs/ETAT.md` (lot 9, salles resserrées).
- **Captures** en jeu, avant et après, à la vraie échelle (arrivée) et dézoomées (salles) : `docs/captures/crypte-resserree/`.
