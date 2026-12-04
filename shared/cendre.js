// La cendre, monnaie unique (docs/PILIERS.md) : l'or et l'expérience fusionnent. On la gagne sur les morts et par
// les quêtes ; on la dépense chez les marchands et à la Veille, pour monter de niveau. À la mort, toute la cendre non
// dépensée reste sur la dépouille (server/zone.js, killPlayer). Partagé entre le serveur, le client et l'import.
//
// Taux de conversion (calcul dans docs/ETAT.md, vérifié par test/cendre.test.js) :
//   - 1 point d'expérience = 1 cendre : le coût d'un niveau est l'écart entre deux seuils de la table d'XP du SRD
//     (300 cendres pour le niveau 2, 600 pour le 3, 1 800 pour le 4…), donc on monte au même rythme qu'avant ;
//   - 1 pièce d'or = 10 cendres : prix, butin, aumône et récompenses de quêtes sont multipliés par 10. Un joueur qui
//     répartit ses gains comme avant monte de niveau et achète au même rythme ; la part « bourse » pèse environ 40 %
//     des gains d'un nettoyage complet du monde (1 670 sur 3 970), assez pour que le dilemme du pilier soit réel :
//     une potion vaut le tiers du niveau 2, une chemise de mailles plus que tout le niveau 2.
// La cendre ne pèse rien : c'est ce qu'il reste des morts, pas du métal.
import { MAX_LEVEL, XP_TABLE } from './rules.js';

export const CENDRE_PAR_XP = 1;
export const CENDRE_PAR_PO = 10;

// Cendre nécessaire pour passer du niveau `level` au suivant (null au niveau maximum).
export const coutNiveau = (level) => (level >= 1 && level < MAX_LEVEL ? (XP_TABLE[level] - XP_TABLE[level - 1]) * CENDRE_PAR_XP : null);

// Borne plausible d'un personnage importé : tous les niveaux payés, plus une grosse bourse (25 000 po d'autrefois).
export const MAX_CENDRE = XP_TABLE[XP_TABLE.length - 1] * CENDRE_PAR_XP + 25_000 * CENDRE_PAR_PO;

// Cendre d'un monstre tué : un tirage dans def.cendre ([min, max]).
export function cendreDuMonstre(def, rng = Math.random) {
  const [a, b] = def.cendre ?? [0, 0];
  return b > a ? a + Math.floor(rng() * (b - a + 1)) : a;
}

// Partage entre ceux qui ont combattu : parts égales, arrondies à l'unité inférieure, au moins 1 chacun.
export const partDeCendre = (total, n) => (total > 0 ? Math.max(1, Math.floor(total / Math.max(1, n))) : 0);

// Libellé en français : « 1 cendre », « 120 cendres ».
export const cendres = (n) => `${n} cendre${Math.abs(n) > 1 ? 's' : ''}`;
