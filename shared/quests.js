// Quêtes, dialogues à choix et déclencheurs : données et fonctions pures, communes au serveur (qui fait autorité)
// et au client (qui affiche le journal des quêtes à partir des identifiants enregistrés dans le personnage).
//
// --- État enregistré dans le personnage ---------------------------------------------------------
// char.quests = { <id>: { s: <étape en cours>, st: 'actif' | 'fini' | 'echec', n: <compteur de l'étape>, j: [<étapes vues>] } }
// char.trig   = { <id de déclencheur>: true }   (déclencheurs à usage unique déjà joués)
// Les textes ne sont jamais enregistrés : le journal se reconstruit à partir des définitions ci-dessous.
//
// --- Effets (« does ») : liste d'objets à une clé, appliqués dans l'ordre ---------------------
//   { start: 'quete' }               commence la quête (première étape)
//   { step: ['quete', 'etape'] }     passe à une étape
//   { finish: 'quete' }              quête accomplie (+ récompense de la quête)
//   { fail: 'quete' }                quête échouée
//   { give: 'objet', n?: 1 }         donne un objet ;  { take: 'objet', n?: 1 } en retire
//   { gold: 10 }                     or (négatif : on paie)
//   { xp: 50 }                       expérience
//   { flag: 'drapeau' }              pose un drapeau ;  { unflag: 'drapeau' } l'enlève
//   { log: 'texte' }                 message dans le journal des événements
//
// --- Conditions de fin d'étape (« done ») -------------------------------------------------------
//   { kill: 'loup', count: 3 }       tuer (ou aider à tuer) des monstres de ce type
//   { has: 'objet' }                 avoir l'objet dans son sac
//   { flag: 'drapeau' }              drapeau posé
//   { near: { x, y, r } }            s'approcher d'un lieu (en cases)
// Une étape sans « done » s'achève par un effet (le plus souvent une réponse de dialogue).

export const QUESTS = {
  tablier: {
    title: 'Le tablier d\'Aubin',
    giver: 'garin',
    steps: {
      chercher: {
        text: 'Aubin, le fils de Garin le forgeron, est parti chercher du bronze aux ruines du Glas il y a deux hivers. Il portait le vieux tablier de son père, trop grand pour lui. Garin ne veut pas qu\'on lui parle s\'il le voit : seulement qu\'on lui rapporte le tablier.',
        done: { has: 'tablier_aubin' }, next: 'rendre',
      },
      rendre: {
        text: 'J\'ai trouvé le tablier, brûlé à la poche gauche. Celui qui le portait ne marchait plus comme un vivant. Le rapporter à Garin, à la forge (ou à l\'auberge, le soir).',
      },
    },
    end: 'Garin a repris le tablier sans un mot. Il l\'a plié en quatre, lentement, puis il est retourné à son enclume. Sept coups.',
    reward: { xp: 150, gold: 12 },
  },
  loups: {
    title: 'Les loups de la lisière',
    giver: 'hugues',
    steps: {
      chasser: {
        text: 'Hugues le Veilleur dit que les loups descendent de la forêt, au nord, et rôdent de plus en plus près de l\'enceinte. Il m\'a demandé d\'en abattre trois.',
        done: { kill: 'loup', count: 3 }, next: 'rapport',
      },
      rapport: {
        text: 'Trois loups de moins. Prévenir Hugues, qui fait sa ronde dans le bourg le jour et garde la porte nord la nuit.',
      },
    },
    end: 'Hugues m\'a compté « deux fois » dans son registre des vivants. Venant de lui, c\'est presque un remerciement.',
    reward: { xp: 100, gold: 15 },
  },
};

// Déclencheurs du monde : quand la condition « when » est remplie (et « cond », s'il y en a une),
// les effets « does » s'appliquent au joueur. Usage unique par personnage, sauf « repeat: true ».
export const TRIGGERS = [
  { id: 'ruines_tablier', when: { near: { x: 44.5, y: 101.5, r: 5 } }, cond: (c) => c.questAt('tablier', 'chercher'),
    does: [{ log: 'Les ruines du Glas. Si Aubin est venu chercher du bronze, c\'est ici qu\'il a fini. Les morts y marchent encore.' }] },
];

// Premier identifiant d'étape d'une quête.
export const firstStep = (id) => Object.keys(QUESTS[id]?.steps ?? {})[0] ?? null;

// Fonctions de condition ajoutées au contexte des dialogues et déclencheurs (c.quest, c.active, c.questAt, c.done).
export function questHelpers(char) {
  const q = (id) => char.quests?.[id] ?? null;
  return {
    quest: (id) => q(id)?.st ?? null,                                   // null | 'actif' | 'fini' | 'echec'
    active: (id) => q(id)?.st === 'actif',
    questAt: (id, step) => q(id)?.st === 'actif' && q(id).s === step,
    done: (id) => q(id)?.st === 'fini',
  };
}

// Entrées du journal des quêtes (pour l'affichage) : en cours d'abord, puis terminées.
export function journalOf(char) {
  const out = [];
  for (const [id, st] of Object.entries(char.quests ?? {})) {
    const def = QUESTS[id];
    if (!def) continue;
    const entries = (st.j ?? []).map((s) => def.steps[s]?.text).filter(Boolean);
    if (st.st === 'fini' && def.end) entries.push(def.end);
    if (st.st === 'echec' && def.failed) entries.push(def.failed);
    const step = def.steps[st.s];
    const goal = st.st === 'actif' && step?.done?.count ? `${Math.min(st.n ?? 0, step.done.count)} / ${step.done.count}` : null;
    out.push({ id, title: def.title, state: st.st, entries, goal });
  }
  const rank = { actif: 0, fini: 1, echec: 2 };
  return out.sort((a, b) => rank[a.state] - rank[b.state]);
}

// Nettoie l'état des quêtes d'un personnage importé (partie en ligne) : quêtes et étapes connues seulement.
export function sanitizeQuests(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, st] of Object.entries(raw)) {
    const def = QUESTS[id];
    if (!def || !st || typeof st !== 'object') continue;
    if (!['actif', 'fini', 'echec'].includes(st.st) || !Object.hasOwn(def.steps, st.s)) continue;
    const j = Array.isArray(st.j) ? [...new Set(st.j.filter((s) => Object.hasOwn(def.steps, s)))] : [st.s];
    const n = Number.isInteger(st.n) && st.n >= 0 && st.n <= 999 ? st.n : 0;
    out[id] = { s: st.s, st: st.st, n, j };
  }
  return out;
}

// Retrouve le nœud de dialogue désigné par un chemin « sujet.réponse.réponse » parmi les sujets d'un PNJ,
// en vérifiant la condition de chaque nœud. Renvoie null si le chemin n'existe pas ou n'est pas permis.
export function resolveNode(topics, path, ctx) {
  const parts = String(path ?? '').split('.').filter(Boolean);
  if (!parts.length || parts.length > 8) return null;
  let list = topics, node = null;
  for (const id of parts) {
    node = (list ?? []).find((x) => x.id === id && (!x.cond || x.cond(ctx)));
    if (!node) return null;
    list = node.replies;
  }
  return node;
}
