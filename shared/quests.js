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
//   { cendre: 50 }                   cendre (négatif : prise au joueur)
//   { flag: 'drapeau' }              pose un drapeau ;  { unflag: 'drapeau' } l'enlève
//   { log: 'texte' }                 message dans le journal des événements
//   { rep: 1, once?: 'id', why? }    réputation du bourg (négatif : elle baisse) ; once : une seule fois par personnage
//   { shop: 'fennec' }               ouvre la fenêtre de commerce du marchand (shared/commerce.js, SHOPS)
//   unless: 'drapeau'                (sur n'importe quel effet) l'effet est sauté si le personnage porte ce drapeau
//
// Récompense (« reward ») : { cendre, items, reputation } (cendre : XP + or × 10 d'autrefois, shared/cendre.js) ; reputation : points de réputation du bourg.
//
// --- Conditions de fin d'étape (« done ») -------------------------------------------------------
//   { kill: 'loup', count: 3 }       tuer (ou aider à tuer) des monstres de ce type
//   { has: 'objet' }                 avoir l'objet dans son sac
//   { flag: 'drapeau' }              drapeau posé
//   { near: { place, r, map? } }     s'approcher d'un lieu nommé (shared/lieux.js), à r cases ; map : sa carte
//                                    (par défaut le monde ouvert). Jamais de coordonnées recopiées ici.
// Une étape sans « done » s'achève par un effet (le plus souvent une réponse de dialogue).

import { accorder } from './grammaire.js';

export const QUESTS = {
  // Les deux objectifs du réveil (docs/narration/pitch-introduction.md, « Première scène jouable »).
  // Un Rendu en trop (drapeau rendu_en_trop, shared/lore.js) commence par sa propre étape : il n'était pas des sept.
  les_six: {
    title: 'Les pas des six',
    giver: 'aldegonde',
    first: (char) => (char.flags?.rendu_en_trop ? 'suivre_trop' : 'suivre'),
    steps: {
      suivre: {
        text: "Je me suis relevé{e} du septième linceul, dans l’église de la Veille. Les six autres étaient vides. Sur la cendre de la nef, six séries de pas partaient du chœur vers le portail ; aucune ne revenait. Mère Aldegonde dit que les six sont partis avant matines, vers le sud-ouest. Vers les ruines du Glas.",
        done: { near: { place: 'stele_ruines', r: 6 } }, next: 'ruines',
      },
      suivre_trop: {
        text: "Je me suis relevé{e} d’un linceul au bout de la rangée, dans l’église de la Veille. Bertil n’en a cousu que sept ; Aldegonde n’a pas su me dire qui a cousu le mien. « On n’en avait descendu que sept, pourtant. » Sur la cendre de la nef, six séries de pas partaient du chœur vers le portail ; aucune ne revenait. Elles vont vers le sud-ouest. Vers les ruines du Glas.",
        done: { near: { place: 'stele_ruines', r: 6 } }, next: 'ruines',
      },
      ruines: {
        text: "Les pas des six se perdent dans la cendre, devant les ruines du Glas. Les morts y marchent, et ils n’ont pas l’air de m’attendre. Pas encore. Un frère en robe y rôde, sans visage, et ne s’éloigne jamais du clocher. Il faudra revenir plus fort, ou mourir pour apprendre.",
        done: { has: 'carnet_anselme' }, next: 'anselme',
      },
      anselme: {
        text: "Le Frère sans visage est tombé. Sous sa robe, contre ce qui lui restait de poitrine, il gardait un carnet de sonneur. Le lire.",
        done: { flag: 'lu_carnet' },
      },
    },
    end: "Le carnet de Frère Anselme raconte une femme montée au clocher, la septième nuit, qui a pris la corde à rebours. Il s’arrête au milieu d’un mot : « Je vais redescendre et ». Redescendre où ? Derrière la stèle des ruines, des palissades ferment le cimetière des abbés. Au milieu, un mausolée de pierre garde l’escalier d’une crypte. Les pas des six y descendent. Aucun ne remonte.",
  },
  lettre: {
    title: 'La lettre du dauphin',
    giver: 'aldegonde',
    first: (char) => (char.flags?.rendu_en_trop ? 'entendre' : 'montrer'),
    steps: {
      montrer: {
        text: "On a trouvé sur moi une lettre scellée du dauphin, au cachet brisé, l’encre délavée par la neige. Il y est question de « descendre le bronze du Glas ». Aldegonde ne l’a pas lue. Le forgeron, Garin, connaît le bronze : le lui montrer, à la forge, au matin.",
      },
      entendre: {
        text: "On n’a pas trouvé de lettre sur moi. Il n’y en avait qu’une, scellée du dauphin, pour les sept du col, et d’autres Rendus l’ont lue avant moi ; on me l’a lue à mon tour. Il y est question de « descendre le bronze du Glas ». Le forgeron, Garin, connaît le bronze : lui en parler, à la forge, au matin.",
      },
    },
    end: "Garin n’a pas lu la lettre. Il a seulement dit que le bronze du Glas avait de la mémoire.",
    reward: { cendre: 50 },
  },
  tablier: {
    title: 'Le tablier d’Aubin',
    giver: 'garin',
    steps: {
      chercher: {
        text: 'Aubin, le fils de Garin le forgeron, est parti chercher du bronze aux ruines du Glas il y a deux hivers. Il portait le vieux tablier de son père, trop grand pour lui. Garin ne veut pas qu’on lui parle s’il le voit : seulement qu’on lui rapporte le tablier. Certaines nuits, depuis la forge, il entend une charrette grincer hors les murs, du côté du chemin de l’ouest. Il ne sort pas voir.',
        done: { has: 'tablier_aubin' }, next: 'rendre',
      },
      rendre: {
        text: 'La nuit, sur le chemin de l’ouest, un essieu a grincé dans la brume, tout près, puis s’est tu. Je n’ai vu personne. Au pied du gibet, posé sur la borne comme on pose un linge propre, il y avait un tablier de cuir trop grand, brûlé à la poche gauche. Les ornières repartaient vers le sud-ouest. Le rapporter à Garin, à la forge (ou à l’auberge, le soir).',
      },
    },
    end: 'Garin a repris le tablier sans un mot. Il l’a plié en quatre, lentement, puis il est retourné à son enclume. Sept coups. Il ne m’a pas demandé qui l’avait laissé là. Je crois qu’il le sait.',
    reward: { cendre: 270, reputation: 2 },
  },
  loups: {
    title: 'Les loups de la lisière',
    giver: 'hugues',
    steps: {
      chasser: {
        text: 'Hugues le Veilleur dit que les loups descendent de la forêt, au nord, et rôdent de plus en plus près de l’enceinte. Deux d’entre eux chassent seuls à la lisière, au bout de la route de la porte nord, passé le faubourg du Relais : il m’a demandé de les abattre. Plus haut dans la forêt, ils vont en meute.',
        done: { kill: 'loup', count: 2 }, next: 'rapport',
      },
      rapport: {
        text: 'Deux loups de moins. Prévenir Hugues, qui fait sa ronde dans le bourg le jour et garde la porte nord la nuit.',
      },
    },
    end: 'Hugues m’a compté{e} « deux fois » dans son registre des vivants. Venant de lui, c’est presque un remerciement.',
    reward: { cendre: 250, reputation: 1 },
  },
  // Quête personnelle, ouverte à la fin du réveil : une piste par historique (BACKGROUNDS de shared/rules.js),
  // choisie par « first ». Le pitch (docs/narration/pitch-introduction.md) : on revient parce que quelqu'un, quelque part,
  // vous pleure encore. Chaque piste n'en livre qu'un signe : personne n'est nommé, et la Veille n'est jamais expliquée.
  //   acolyte  : Aldegonde, le rouleau des morts sur le lutrin de l'église, l'église à complies ;
  //   criminel : Bertil, la moitié de denier trouvée dans la main fermée, Ysabeau ;
  //   sage     : Fennec et la lettre en miroir passée par le col, la porte nord la nuit ;
  //   soldat   : Hugues, l'appentis de Bertil au cimetière (la mèche cousue), Garin.
  qui_me_pleure: {
    title: 'Qui me pleure ?',
    first: (char) => ({ acolyte: 'acolyte_heures', criminel: 'criminel_main', sage: 'sage_lettre', soldat: 'soldat_hugues' })[char.background],
    steps: {
      acolyte_heures: {
        text: "Je ne sais pas qui me pleure. Aldegonde dit que quelqu’un le fait. Mes mains, elles, se souviennent des heures : tout à l’heure, sans y penser, j’ai compté jusqu’à complies. Un clerc a toujours quelqu’un qui prie pour lui, quelque part. Demander à Mère Aldegonde où l’on prie, ici.",
      },
      acolyte_rouleau: {
        text: "Aldegonde dit qu’un rouleau des morts est passé par Cendrefort avant la neige, porté de couvent en couvent, et qu’il attend sur le lutrin de l’église. Chaque maison y ajoute ses morts et ses prières. Le lire.",
        done: { flag: 'lu_rouleau' }, next: 'acolyte_complies',
      },
      acolyte_complies: {
        text: "Au bas du rouleau, d’une main jeune : on prie pour le frère monté au Glas avec les gens du dauphin, chaque soir, à complies, et l’on ne cessera pas. Être dans l’église à l’heure de complies, à la tombée de la nuit (entre la vingtième et la vingt-deuxième heure).",
      },
      criminel_main: {
        text: "Je ne sais pas qui me pleure. Aldegonde dit que quelqu’un le fait. Je me suis réveillé{e} le poing serré, comme on tient une chose qu’on a peur de se faire prendre. Il était vide. Bertil, qui nous a couchés, a dû l’ouvrir avant moi. Lui demander, au cimetière.",
      },
      criminel_denier: {
        text: "Bertil m’a rendu ce qu’il avait trouvé dans ma main : la moitié d’un denier, coupée au ciseau. Il l’a gardée « parce qu’on n’enterre pas les gens avec la moitié de quelque chose ». La regarder de près.",
        done: { flag: 'lu_denier' }, next: 'criminel_ysabeau',
      },
      criminel_ysabeau: {
        text: "Au revers de la moitié de denier, quelqu’un a gratté trois lettres, la fin d’un mot : « …ENS ». Ysabeau a vu passer au Dernier Glas tous les larrons de la route du col. Lui montrer la pièce.",
      },
      sage_lettre: {
        text: "Je ne sais pas qui me pleure. Aldegonde dit que quelqu’un le fait. Je me souviens d’avoir écrit, beaucoup, et d’avoir attendu des réponses. Les lettres passent le col avec les colporteurs. Fennec, à l’échoppe, est le dernier à l’avoir passé.",
      },
      sage_miroir: {
        text: "Fennec portait une lettre qui court après l’un des sept du dauphin depuis l’automne, adressée « au maître qui lit à l’envers ». Il me l’a donnée sans demander mon nom. La lire.",
        done: { flag: 'lu_miroir' }, next: 'sage_col',
      },
      sage_col: {
        text: "La lettre est écrite en miroir, comme je l’avais, paraît-il, appris à quelqu’un. Elle finit sur une chandelle laissée à une fenêtre, « tournée vers le col ». Monter à la porte nord, la nuit, et regarder vers le col.",
      },
      soldat_hugues: {
        text: "Je ne sais pas qui me pleure. Aldegonde dit que quelqu’un le fait. Je me souviens du poids d’un gambison, et de l’odeur du cuir mouillé. Hugues le Veilleur compte les vivants ; il sait peut-être ce qu’on a fait de nos affaires.",
      },
      soldat_appentis: {
        text: "Hugues dit qu’on n’enterre pas le fer, ni le cuir : ce qui restait des sept est sous l’appentis de Bertil, contre le mur du cimetière. Y aller.",
        done: { has: 'meche_cousue' }, next: 'soldat_garin',
      },
      soldat_garin: {
        text: "Dans la doublure de mon gambison, cousue à petits points serrés, il y avait une mèche de cheveux nouée d’un fil rouge. Ce n’est pas ma couleur. Garin, à la forge, a vu partir des hommes à la guerre. Lui montrer la mèche.",
      },
    },
    endBy: {
      acolyte: "À complies, la flamme de la Veille s’est couchée vers le nord, vers le col, comme sous un souffle que personne n’avait poussé. Puis elle s’est redressée. Quelque part, quelqu’un venait de finir de dire mon nom. Il recommencera demain. Aldegonde ne s’est pas retournée. Ses lèvres bougeaient.",
      criminel: "Ysabeau dit qu’en prison on coupe un denier la veille du gibet : une moitié pour celui qui part, une pour celui qui attend. « …ENS » : reviens, peut-être. Je n’ai pas été pendu{e}. Le dauphin paie ses sales besognes en lettres de rémission. L’autre moitié, quelqu’un la tient encore. On ne revient pas pour une moitié de denier, dit Ysabeau. Je crois que si.",
      sage: "De la porte nord, sur le col, là où il n’y a ni maison ni chemin, une lueur tient dans la nuit. Une seule. Hugues l’a vue aussi ; il ne l’a pas inscrite dans son registre. Une chandelle à une fenêtre, à dix lieues, on ne la voit pas. Je la vois.",
      soldat: "Garin a tenu la mèche longtemps. « Chez nous, on coud ça dans la doublure de ceux qui partent. Celle qui l’a cousue ne l’a pas décousue. Tant qu’on ne découd pas, on attend. » Il me l’a rendue. Il ne m’a pas demandé à qui elle était. Je ne le sais pas. Elle, si.",
    },
    reward: { cendre: 100 },
  },
};

// Déclencheurs du monde : quand la condition « when » est remplie (et « cond », s'il y en a une),
// les effets « does » s'appliquent au joueur. Usage unique par personnage, sauf « repeat: true ».
// Aubin mène la nuit la charrette des morts hors les murs (voir docs/narration/pitch-introduction.md) :
// on ne le voit jamais ici, on l'entend, et il laisse le tablier pour son père.
const GIBET = { place: 'gibet', r: 3.5 }; // au bord du chemin de l'ouest, hors les murs
export const TRIGGERS = [
  { id: 'ruines_tablier', when: { near: { place: 'stele_ruines', r: 5 } }, cond: (c) => c.questAt('tablier', 'chercher'),
    does: [{ log: 'Devant les ruines, des ornières de charrette creusent la cendre. Elles viennent du chemin de l’ouest et s’arrêtent net au pied des murs, comme si la charrette était entrée dans la pierre.' }] },
  { id: 'gibet_jour', when: { near: GIBET }, cond: (c) => c.questAt('tablier', 'chercher') && !c.night,
    does: [{ log: 'Au pied du gibet, des ornières fraîches dans la cendre, et rien d’autre. La charrette ne passe pas le jour.' }] },
  { id: 'gibet_tablier', when: { near: GIBET }, cond: (c) => c.questAt('tablier', 'chercher') && c.night,
    does: [{ log: 'Un essieu grince dans la brume, tout près, puis se tait. Personne. Au pied du gibet, sur la borne, quelqu’un a posé un tablier de cuir, plié comme un linge propre.' }, { give: 'tablier_aubin' }] },
  // « Qui me pleure ? » (QUESTS.qui_me_pleure) : les lieux des pistes.
  { id: 'pleure_complies', when: { near: { place: 'nef', r: 4 } }, // dans l'église, à complies
    cond: (c) => c.questAt('qui_me_pleure', 'acolyte_complies') && c.hour >= 20 && c.hour < 22,
    does: [{ log: "Complies. La flamme de la Veille se couche vers le nord, vers le col, comme sous un souffle. Personne n’a ouvert le portail. Elle se redresse. Vous avez entendu votre nom, ou vous l’avez cru." }, { finish: 'qui_me_pleure' }] },
  { id: 'pleure_appentis', when: { near: { place: 'cimetiere', r: 3.5 } }, cond: (c) => c.questAt('qui_me_pleure', 'soldat_appentis'),
    does: [{ log: "Sous l’appentis de Bertil, six gambisons pliés, raidis par le gel, et au bout de la pile la place d’un septième, où le gel n’a pas pris. Le vôtre, le seul raccommodé, a gardé la forme de vos épaules. Dans la doublure, une bosse : quelqu’un y a cousu quelque chose, à petits points serrés." }, { give: 'meche_cousue' }] },
  // La crypte du Glas (docs/niveaux/crypte.md, section 6) : l'escalier sous les dalles du mausolée, et les pas des six.
  { id: 'crypte_narthex', when: { near: { place: 'arrivee', map: 'crypte', r: 3 } },
    does: [{ log: "L’escalier descend sous les dalles du mausolée, plus bas qu’on ne l’aurait cru. En bas, la cendre couvre le sol, et six séries de pas la traversent, régulières, au pas de marche. Aucune ne revient vers l’escalier. La lumière se couche autour de vous, comme sous un souffle." }] },
  // Mélis ne laisse pas de traces (bible, section 6) : la nuit, seulement une petite main sans cendre sur la margelle.
  { id: 'margelle', when: { near: { place: 'puits', r: 2.5 } }, cond: (c) => c.night,
    does: [{ log: 'Sur la margelle du puits, la cendre a pris partout, sauf à un endroit : la forme d’une petite main, posée à plat, les doigts écartés. Autour du puits, aucune trace de pas.' }] },
  { id: 'pleure_col', when: { near: { place: 'porte_nord', r: 3 } }, cond: (c) => c.questAt('qui_me_pleure', 'sage_col') && c.night,
    does: [{ log: "Au-delà de la forêt, sur le col, une lueur. Une seule, immobile, là où il n’y a ni maison ni chemin. Hugues la regarde aussi, sans rien dire, et ne l’écrit pas." }, { finish: 'qui_me_pleure' }] },
];

// Premier identifiant d'étape d'une quête (« first » : choisi d'après le personnage, comme l'historique).
export const firstStep = (id, char = {}) => {
  const def = QUESTS[id];
  if (def?.first) return def.first(char) ?? null;
  return Object.keys(def?.steps ?? {})[0] ?? null;
};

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
    const end = def.endBy?.[char.background] ?? def.end; // fin propre à la piste suivie (historique)
    if (st.st === 'fini' && end) entries.push(end);
    if (st.st === 'echec' && def.failed) entries.push(def.failed);
    const step = def.steps[st.s];
    const goal = st.st === 'actif' && step?.done?.count ? `${Math.min(st.n ?? 0, step.done.count)} / ${step.done.count}` : null;
    out.push({ id, title: def.title, state: st.st, entries: entries.map((t) => accorder(t, char)), goal });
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
// trusted : nombre de premiers nœuds déjà ouverts dans cette conversation (le serveur s'en souvient) ;
// leur condition n'est pas revérifiée, car leurs propres effets ont pu la changer (le tablier rendu…).
export function resolveNode(topics, path, ctx, trusted = 0) {
  const parts = String(path ?? '').split('.').filter(Boolean);
  if (!parts.length || parts.length > 8) return null;
  let list = topics, node = null;
  for (const [i, id] of parts.entries()) {
    node = (list ?? []).find((x) => x.id === id && (i < trusted || !x.cond || x.cond(ctx)));
    if (!node) return null;
    list = node.replies;
  }
  return node;
}
