export const meta = {
  name: 'revue-jalon',
  description: 'Revue du POC Brumeval par 7 relecteurs métier, puis vérification contradictoire des constats graves',
  whenToUse: 'À chaque fin de jalon : évaluer l’état du jeu et produire un backlog trié',
  phases: [
    { title: 'Revue', detail: '7 relecteurs métier en parallèle' },
    { title: 'Vérification', detail: 'un contradicteur par relecteur sur les constats A et B' },
  ],
}

const CONTEXTE = `Projet : Brumeval (C:\\Autoformation\\brumeval), RPG navigateur isométrique, fantasy sombre, règles D&D SRD 5.2.1, Phaser 3 + Vite, solo hors ligne par défaut et en ligne jusqu'à 16 (hôte dans le navigateur, WebRTC/PeerJS) ; serveur Node optionnel. Code : client/ (rendu, UI), shared/ (règles pures), server/ (Zone autoritaire, PNJ, quêtes), test/ (node --test, 230 tests verts). Mémo d'état très long : docs/ETAT.md (lire la section « Direction » puis chercher avec grep ce qui concerne ta discipline, inutile de tout lire). Narration : docs/narration/. Village : docs/village-spec.md.
C'est une REVUE DE JALON : on évalue le POC tel qu'il est, pour décider quoi corriger et quoi faire ensuite. Tu es en LECTURE SEULE : ne modifie aucun fichier suivi par git, ne commite rien, ne change pas de branche. Fichiers temporaires uniquement dans le dossier scratchpad de la session ou un dossier temporaire.
Sois concret et vérifiable : chaque constat cite une preuve (fichier:ligne, sortie de commande, capture, mesure). Pas de généralités. Mieux vaut 8 constats solides que 25 vagues. Gravité : A = bloquant (plantage, perte de sauvegarde, faille, jeu injouable), B = majeur (fonction cassée ou très gênante, dette qui va coûter cher bientôt), C = mineur, D = finition. Coût : S (< 1 h de session), M (une session), L (plusieurs sessions). Note aussi les vraies forces (ce qu'il ne faut pas casser). Rédige en français.`

const RELECTEURS = [
  { key: 'tech', titre: 'Directeur technique', mission: `Architecture, dette technique, bugs de logique, robustesse. Points précis : séparation client/shared/server et duplication de règles ; compatibilité des anciennes sauvegardes (client/saves.js, migrations du personnage) ; gestion d'erreurs ; zones du code les plus fragiles ou les plus grosses (client/main.js, client/scene.js, server/zone.js) ; trous de couverture de test sur les règles importantes. Lis le code, lance npm test si utile.` },
  { key: 'reseau', titre: 'Ingénieur réseau et sécurité du multijoueur', mission: `Le mode en ligne (client/online/, shared/online.js, client/local-net.js, server/zone.js) : l'hôte valide-t-il vraiment tout ce que l'invité envoie (déplacements, équipement, commerce, import de personnage validateImport) ? Triche possible d'un invité ? Désynchronisations, reconnexion, hôte qui part, 16 joueurs, débit des messages. Et le serveur Node optionnel (comptes, SQLite : injections, mots de passe).` },
  { key: 'qa', titre: 'QA et UX (joue au jeu)', mission: `Joue réellement au jeu dans le navigateur intégré : démarre la prévisualisation avec preview_start { name: "solo" } (Vite, port 5179, mode solo hors ligne) ; si les outils navigateur (mcp__Claude_Browser__*) ne sont pas chargés, cherche-les avec ToolSearch. Parcours : écran d'accueil, création de personnage, prologue, déplacement dans le bourg, PNJ et dialogue, commerce, sac et équipement, combat, mort, sauvegarde et « Continuer ». Fais-le sur PC puis en émulation téléphone (resize_window preset mobile, recharge la page), puis remets preset desktop à la fin. Note bugs (avec étapes de reproduction), erreurs console, frictions d'ergonomie, lisibilité, accessibilité (contraste, cibles tactiles, clavier, reduced-motion). Si le navigateur est indisponible, dis-le et fais une revue d'UX sur le code de l'interface. Arrête le serveur à la fin (preview_stop).` },
  { key: 'design', titre: 'Game designer et équilibrage', mission: `La boucle de jeu : existe-t-il une boucle complète et motivante (explorer, combattre, gagner, progresser, dépenser, revenir) ? Qu'est-ce qui manque pour qu'une session de 30 minutes soit amusante ? Conformité au SRD 5.2.1 (shared/rules.js, shared/monsters.js, shared/niveaux.js) ; difficulté des rencontres au niveau 1-3 ; économie (prix shared/commerce.js vs or gagné) ; courbe d'XP ; mort punitive. Quand c'est possible, mesure au lieu de supposer : écris un petit script node dans le dossier temporaire qui importe les modules de shared/ pour simuler des combats ou des gains, et donne les chiffres.` },
  { key: 'perf', titre: 'Performance et build', mission: `Budgets et poids : construis le build web dans un dossier temporaire (npx vite build --outDir <dossier temporaire>, ne touche pas dist/ ni dist-web/) et mesure les tailles ; repère les chemins chauds du rendu (client/scene.js, textures, obscurité, mise à jour par image) et du serveur (boucle de Zone, pathfinding, encodage réseau) ; fuites mémoire possibles (écouteurs, textures, timers). Propose des budgets chiffrés à tenir. Ne refais pas les mesures déjà notées dans docs/ETAT.md (lots de perf de décembre) : pars-en.` },
  { key: 'narration', titre: 'Directeur narratif', mission: `Cohérence et qualité de l'écriture déjà dans le jeu : lore (shared/lore.js), quêtes (shared/quests.js, server/quests.js), PNJ et villageois (server/npcs.js, shared/villageois.js), prologue (client/prologue.js), textes d'interface et journal. Compare avec docs/narration/ (pitchs et verdict) : quelle direction a été retenue, est-elle appliquée, que manque-t-il pour une bible narrative ? Contradictions, anachronismes, ton, français (naturel, accords, typographie). Ce que l'écriture promet que le jeu ne tient pas encore.` },
  { key: 'monde', titre: 'Direction artistique et level design', mission: `DA : cohérence visuelle des assets (client/assets/, tools/blender/, planches prérendues, icônes, portraits) — regarde les images avec Read ; styles qui jurent entre eux, lisibilité, licences (LICENSE-ASSETS.md : chaque asset tiers est-il couvert ?). Level design : carte du bourg et zones (shared/map.js, client/zones.js, docs/village-spec.md, shared/carte.js) : chemin principal, points de repère, lisibilité des entrées et sorties, rythme, densité de contenu, narration par l'environnement. Ce qu'il manque pour qu'une deuxième zone (donjon) se fasse bien.` },
]

const FINDINGS = {
  type: 'object',
  properties: {
    synthese: { type: 'string', description: '3 à 5 phrases : état de la discipline' },
    note: { type: 'number', description: 'note de 0 à 10 de la discipline pour un POC' },
    forces: { type: 'array', items: { type: 'string' } },
    constats: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'clé courte et unique, ex. tech-1' },
          titre: { type: 'string' },
          gravite: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
          constat: { type: 'string' },
          preuve: { type: 'string' },
          reproduction: { type: 'string' },
          proposition: { type: 'string' },
          cout: { type: 'string', enum: ['S', 'M', 'L'] },
        },
        required: ['id', 'titre', 'gravite', 'constat', 'preuve', 'proposition', 'cout'],
      },
    },
    limites: { type: 'string', description: 'ce que tu n’as pas pu vérifier' },
  },
  required: ['synthese', 'note', 'forces', 'constats', 'limites'],
}

const VERDICTS = {
  type: 'object',
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          statut: { type: 'string', enum: ['confirme', 'refute', 'incertain'] },
          gravite_corrigee: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
          justification: { type: 'string' },
        },
        required: ['id', 'statut', 'gravite_corrigee', 'justification'],
      },
    },
  },
  required: ['verdicts'],
}

const resultats = await pipeline(
  RELECTEURS,
  r => agent(`${CONTEXTE}\n\nTon rôle : ${r.titre}.\n${r.mission}\nPréfixe les id de tes constats par « ${r.key}- ».`,
    { label: `revue:${r.key}`, phase: 'Revue', schema: FINDINGS }),
  async (rev, r) => {
    if (!rev) return null
    const graves = rev.constats.filter(c => c.gravite === 'A' || c.gravite === 'B')
    if (!graves.length) return { relecteur: r.key, titre: r.titre, ...rev, verdicts: [] }
    const v = await agent(`${CONTEXTE}\n\nTu es un VÉRIFICATEUR CONTRADICTEUR. Un relecteur (${r.titre}) affirme les constats graves ci-dessous. Pour chacun, va voir toi-même le code (et lance ce qu'il faut) et essaie de le RÉFUTER : le problème existe-t-il vraiment, la gravité est-elle juste, la preuve tient-elle ? Si tu ne peux pas le confirmer de façon indépendante, réponds « incertain ». Ne prends pas l'avis du relecteur pour acquis.\n\nConstats :\n${JSON.stringify(graves, null, 2)}`,
      { label: `verif:${r.key}`, phase: 'Vérification', schema: VERDICTS })
    return { relecteur: r.key, titre: r.titre, ...rev, verdicts: v ? v.verdicts : [] }
  },
)

const ok = resultats.filter(Boolean)
log(`${ok.length}/${RELECTEURS.length} relecteurs ont rendu leur revue`)
return ok
