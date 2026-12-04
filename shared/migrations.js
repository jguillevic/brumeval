// Migrations du personnage : une liste ordonnée, chacune jouée une seule fois grâce au numéro de version char.v.
// Appelée à chaque entrée d'un personnage dans le jeu (chargement d'une sauvegarde : client/local-net.js et
// server/index.js ; import en ligne : shared/online.js ; ajout dans la Zone : server/zone.js) : les appels suivants
// ne font plus rien, le personnage étant déjà à la dernière version. Chaque migration reste prudente (champ absent,
// valeur abîmée) et sans effet sur un personnage qui n'en a pas besoin : un personnage neuf (buildCharacter), qui n'a
// pas encore de numéro, les traverse toutes sans rien changer.
//
// Pour ajouter une migration : l'écrire à la fin de MIGRATIONS, jamais au milieu ; CHAR_VERSION suit tout seul.
import { XP_TABLE, levelForXp, MAX_LEVEL, maxResources } from './rules.js';
import { reprendre } from './equipement.js';
import { leNom } from './grammaire.js';
import { CENDRE_PAR_PO, CENDRE_PAR_XP, cendres } from './cendre.js';

// Identifiant de la carte du monde ouvert (MAIN_MAP de shared/map.js, recopié ici pour ne pas charger toute la carte).
export const CARTE_PRINCIPALE = 'cendrefort';
const entier = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);

// Chaque migration reçoit le personnage (modifié sur place) et renvoie des lignes de journal pour le joueur (ou rien).
export const MIGRATIONS = [
  {
    v: 1, nom: 'ressources',
    // Ressources ajoutées après coup (Fougue, inspiration, endurance implacable…) : complétées à leur maximum.
    run(c) { c.resources = { ...maxResources(c), ...(c.resources ?? {}) }; },
  },
  {
    v: 2, nom: 'équipement porté',
    // Personnage d'avant le mannequin : le kit de sa classe ; épée, bouclier ET arc portés ensemble (avant que l'arc ne
    // se tienne à deux mains) : l'arc retourne au sac (shared/equipement.js, reprendre).
    run(c) {
      if (c.inventory != null && (typeof c.inventory !== 'object' || Array.isArray(c.inventory))) return; // illisible : l'import le dira
      const rendus = reprendre(c);
      if (rendus.length) return [`Vous ne pouvez pas tout tenir à la fois : ${rendus.map((id) => leNom(id)).join(', ')} ${rendus.length > 1 ? 'retournent' : 'retourne'} dans votre sac.`];
    },
  },
  {
    v: 3, nom: 'cendre',
    // L'or et l'expérience deviennent la cendre (shared/cendre.js). Le niveau acquis est conservé ; l'expérience gagnée
    // au-delà de son seuil et l'or se convertissent, sans rien perdre.
    run(c) {
      if (!('xp' in c) && !('gold' in c)) return;
      const xp = entier(c.xp), gold = entier(c.gold);
      // Autrefois, le niveau suivait l'XP (levelForXp) : c'est lui, le niveau acquis.
      const level = Math.max(Number.isInteger(c.level) && c.level >= 1 ? Math.min(MAX_LEVEL, c.level) : 1, levelForXp(xp));
      const gagnee = Math.max(0, xp - (XP_TABLE[level - 1] ?? 0)) * CENDRE_PAR_XP + gold * CENDRE_PAR_PO;
      c.level = level;
      c.cendre = entier(c.cendre) + gagnee;
      delete c.xp; delete c.gold;
      if (gagnee) return [`Les pièces ne passent plus le col, et ce que vous aviez appris s’est mêlé à la cendre qui se souvient : vous en portez ${cendres(gagnee)}, tièdes. Consacrez-la sous la Veille pour vous souvenir.`];
    },
  },
  {
    v: 4, nom: 'carte',
    // Plusieurs cartes (shared/map.js, MAPS) : la position porte sa carte. Avant, il n'y en avait qu'une, le monde
    // ouvert. La version de carte (pos.v) reste celle de cette carte-là.
    run(c) {
      const p = c.pos;
      if (!p || typeof p !== 'object' || Array.isArray(p)) return;
      if (typeof p.map !== 'string' || !p.map) p.map = CARTE_PRINCIPALE;
    },
  },
];

export const CHAR_VERSION = MIGRATIONS[MIGRATIONS.length - 1].v;

// Ce qu'une migration a à dire au joueur attend, hors de la sauvegarde, que la Zone l'accueille (notesDeMigration) :
// le personnage est souvent migré au chargement, bien avant d'entrer en jeu.
const enAttente = new WeakMap();

// Met le personnage à la dernière version (sur place). Renvoie { char, notes } : notes = lignes de journal à montrer.
export function migrer(char) {
  const notes = [];
  if (!char || typeof char !== 'object') return { char, notes };
  const depuis = Number.isInteger(char.v) ? char.v : 0;
  for (const m of MIGRATIONS) {
    if (m.v <= depuis) continue;
    const dit = m.run(char);
    if (dit) notes.push(...dit);
  }
  char.v = Math.max(depuis, CHAR_VERSION);
  if (notes.length) enAttente.set(char, [...(enAttente.get(char) ?? []), ...notes]);
  return { char, notes };
}

// Lignes de journal laissées par les migrations de ce personnage, rendues une seule fois.
export function notesDeMigration(char) {
  const notes = (char && enAttente.get(char)) ?? [];
  if (char) enAttente.delete(char);
  return notes;
}

// Le personnage a été reconstruit (import en ligne) : ses notes suivent la copie.
export function transmettreNotes(de, vers) {
  const notes = notesDeMigration(de);
  if (notes.length) enAttente.set(vers, [...(enAttente.get(vers) ?? []), ...notes]);
}
