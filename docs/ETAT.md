# État du projet Brumeval (mémo de reprise)

Mini-MMO navigateur isométrique, fantasy sombre, règles D&D SRD 5.2.1, univers original (Cendrefort, le Glas).
Démo : page claude.ai privée (artefact) + GitHub Pages (`.github/workflows/pages.yml`, à activer : Settings → Pages → Source « GitHub Actions »).

## Fait
- Serveur Node faisant autorité (zones, combat temps réel SRD, mort lourde, PNJ, villageois, météo, calendrier, commandes MJ), client Phaser 3.
- Style graphique par défaut « prérendu » : personnages Flare (CC-BY-SA), loup/bâtiments/flammes/accessoires rendus dans Blender (`tools/blender/`, caméra calibrée `iso_common.py`), ombres séparées, silhouettes derrière les murs.
- Grand bourg 128×128 (enceinte, portes et tours, marché, 32 maisons-modèles, boulangerie, échoppe, grange, écurie, 24 villageois avec routines) — spec : `docs/village-spec.md`.
- 19 planches de villageois (Flare), 7 PNJ de l'histoire (Flare recolorés).
- Interface refaite (pierre/laiton/parchemin, Cinzel/EB Garamond/IM Fell).
- Son : musiques Flare (CC-BY/CC-BY-SA), ambiance positionnelle du bourg (cloche, forge, feu, puits, auberge, marché, vent, animaux), bruitages. Pas de 8 bits.
- Calendrier (4 saisons de 7 jours), météo (neige désactivée), cendres sombres.
- Démo en fichiers séparés + WebP : `npm run build:web` → `dist-web/` (`artifact.html` pour la page claude.ai).

## En cours (agents, branches worktree non encore fusionnées)
- Rendus Blender des modèles de maisons et des objets du bourg (spec §1–2) — à fusionner puis aligner les meubles de `boulangerie`/`echoppe` (`TEMPLATES` dans `shared/map.js`) sur `meta.meubles`, et les cases des objets (`PROP_CASES`).
- Personnages modélisés depuis les sources 3D de Flare (`art_src/*.blend`) : Garin (tablier), Bertil (pelle), Mélis (vraie enfant), Fennec (chapeau, hotte), Aldegonde (lanterne), gardes (lance).
- Portraits « peints » (Blender + filtre peinture) + choix du portrait à la création + fiche de personnage façon Baldur's Gate + portraits des PNJ dans les dialogues.

## Décidé, à faire ensuite
- Intérieurs « à la Baldur's Gate » : clic sur la porte → zone séparée (option 1 : église, auberge, forge, boulangerie, échoppe, maison de Garin ; autres maisons fermées). Même mécanisme que les futurs donjons instanciés.
- Chargement à la demande par zone.
- Portraits : préférer des peintures anciennes en domaine public (Met / Art Institute, CC0) si les domaines réseau sont ouverts ; éviter les packs qui compilent des œuvres sans licence.
- Étape 2 du plan : groupes sans limite, donjons instanciés, quêtes discrètes, marchand (Fennec), équipement.

## Repères
- Tests : `npm test` · build serveur : `npm run build` · démo un fichier : `npm run build:solo` · démo fichiers séparés : `npm run build:web`.
- Débogage navigateur : `?canvas&debug` → `window.__zone` (serveur dans la page), `window.__scene`, `window.__audio`.
- Commandes MJ dans le chat : `/meteo`, `/saison`, `/heure`, `/date`, `/aide` (MJ via `MJ=Nom1,Nom2 npm start`).
