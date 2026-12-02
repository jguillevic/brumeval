// Équipement porté et mannequin, à la Baldur's Gate (règles SRD 5.2.1). Module pur, partagé par le serveur (qui fait
// autorité : message « equip » / « unequip » de server/zone.js) et le client (mannequin, aperçu, refus expliqués).
//
// char.equipment = { emplacement: { id } } : ce qui est porté. Ce n'est pas dans char.inventory (le sac) : on ne vend
// pas, ne dépose pas et ne perd pas à la mort ce qu'on porte (DEATH.dropEquipment). Le poids, lui, compte
// (shared/inventaire.js, poids()). Une entrée est un objet : le butin à raretés pourra y ranger ses propriétés
// (entry.bonus, voir equipmentBonus dans shared/rules.js) sans rien changer ici.
//
// Deux jeux d'armes, comme dans Baldur's Gate : le corps à corps (main principale + main secondaire) et l'arme à
// distance, à son propre emplacement. Passer de l'un à l'autre est immédiat (action « Tir » de la barre, puis un clic
// sur un ennemi pour reprendre l'arme en main). Simplification temps réel : le bouclier reste au bras pendant le tir.
import {
  ARMORS, ARMOR_CATS, CLASSES, ITEMS, WEAPONS, WEAPON_CATS, armorTrained, deriveStats, fmtMod, kitOf, weaponProficient,
} from './rules.js';
import { ajouter, placePour, retirer } from './inventaire.js';
import { leNom, pluriel } from './grammaire.js';

// Emplacements, dans l'ordre où l'on vérifie leur cohérence (la main principale avant la secondaire).
// accepte : les genres d'objets qui y vont (voir genre()).
export const EMPLACEMENTS = {
  tete: { nom: 'Tête', accepte: ['tete'] },
  cou: { nom: 'Cou', accepte: ['cou'] },
  torse: { nom: 'Torse', accepte: ['armure'] },
  cape: { nom: 'Cape', accepte: ['cape'] },
  mains: { nom: 'Mains', accepte: ['mains'] },
  anneau1: { nom: 'Anneau (gauche)', accepte: ['anneau'] },
  anneau2: { nom: 'Anneau (droite)', accepte: ['anneau'] },
  ceinture: { nom: 'Ceinture', accepte: ['ceinture'] },
  bottes: { nom: 'Bottes', accepte: ['bottes'] },
  main: { nom: 'Main principale', accepte: ['arme'] },
  secondaire: { nom: 'Main secondaire', accepte: ['bouclier', 'arme'] },
  distance: { nom: 'Arme à distance', accepte: ['distance'] },
};
export const ORDRE = Object.keys(EMPLACEMENTS);
// Où va naturellement chaque genre (double-clic, message de refus).
const PLACE = { armure: 'torse', bouclier: 'secondaire', arme: 'main', distance: 'distance', anneau: 'anneau1' };
// Pour les messages : comment se porte chaque genre d'objet (singulier, pluriel), et où est chaque emplacement.
const FACON = {
  tete: ['se porte sur la tête', 'se portent sur la tête'], cou: ['se porte au cou', 'se portent au cou'],
  armure: ['s’enfile sur le torse', 's’enfilent sur le torse'], cape: ['se jette sur les épaules', 'se jettent sur les épaules'],
  mains: ['s’enfile aux mains', 's’enfilent aux mains'], anneau: ['se passe au doigt', 'se passent au doigt'],
  ceinture: ['se boucle à la taille', 'se bouclent à la taille'], bottes: ['se porte aux pieds', 'se portent aux pieds'],
  arme: ['se tient à la main', 'se tiennent à la main'], bouclier: ['se tient au bras', 'se tiennent au bras'],
  distance: ['se porte en bandoulière', 'se portent en bandoulière'],
};
const LIEU = {
  tete: 'sur la tête', cou: 'au cou', torse: 'sur le torse', cape: 'sur les épaules', mains: 'aux mains',
  anneau1: 'au doigt', anneau2: 'au doigt', ceinture: 'à la taille', bottes: 'aux pieds',
  main: 'dans la main principale', secondaire: 'dans la main secondaire', distance: 'en bandoulière',
};

const nom = (id) => ITEMS[id]?.name ?? id;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const props = (wid) => WEAPONS[wid]?.props ?? [];

// Genre d'un objet : armure (torse), bouclier, arme (corps à corps), distance, ou l'emplacement d'un accessoire.
// null : l'objet ne se porte pas.
export function genre(id) {
  const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null;
  if (!it) return null;
  if (it.armor && ARMORS[it.armor]) return ARMORS[it.armor].cat === 'bouclier' ? 'bouclier' : 'armure';
  if (it.weapon && WEAPONS[it.weapon]) return WEAPONS[it.weapon].ranged ? 'distance' : 'arme';
  return it.slot && Object.values(EMPLACEMENTS).some((e) => e.accepte.includes(it.slot)) ? it.slot : null;
}
export const equipable = (id) => !!genre(id);

// Ce que le personnage porte (une copie qu'on peut lire sans crainte), emplacement → identifiant.
export function porte(char) {
  const eq = isObj(char?.equipment) ? char.equipment : {};
  return Object.fromEntries(ORDRE.filter((s) => typeof eq[s]?.id === 'string').map((s) => [s, eq[s].id]));
}

// Emplacement naturel de cet objet pour ce personnage (double-clic) : le premier anneau libre, sinon le premier.
// Une arme légère va en main secondaire si la principale tient déjà une arme légère et que la secondaire est libre.
export function emplacementPour(char, id) {
  const g = genre(id);
  if (!g) return null;
  const eq = porte(char);
  if (g === 'anneau') return !eq.anneau1 ? 'anneau1' : !eq.anneau2 ? 'anneau2' : 'anneau1';
  if (g === 'arme' && !eq.secondaire && eq.main && props(ITEMS[id].weapon).includes('legere')
    && props(ITEMS[eq.main]?.weapon).includes('legere')) return 'secondaire';
  return PLACE[g] ?? g;
}

// Phrase du journal quand on équipe un objet (avant : ce qui retourne au sac) ou qu'on le range (slot null).
const GESTE = {
  tete: ['Vous mettez', ''], cou: ['Vous passez', ' à votre cou'], torse: ['Vous enfilez', ''],
  cape: ['Vous jetez', ' sur vos épaules'], mains: ['Vous enfilez', ''], anneau1: ['Vous passez', ' à votre doigt'],
  anneau2: ['Vous passez', ' à votre doigt'], ceinture: ['Vous bouclez', ''], bottes: ['Vous chaussez', ''],
  main: ['Vous prenez', ' en main'], secondaire: ['Vous prenez', ' dans l’autre main'], distance: ['Vous passez', ' en bandoulière'],
};
export function phraseEquipement(slot, id, avant = null) {
  if (!slot) return `Vous rangez ${leNom(id)} dans votre sac.`;
  const [v, ou] = genre(id) === 'bouclier' ? ['Vous passez', ' à votre bras'] : GESTE[slot] ?? ['Vous équipez', ''];
  return `${v} ${leNom(id)}${ou}${avant ? `, et rangez ${leNom(avant)} dans votre sac` : ''}.`;
}

// Pourquoi on ne peut pas porter cet objet à cet emplacement (null : on peut). Les règles :
//   - chaque objet a sa place (une armure au torse, un arc à l'emplacement d'arme à distance…) ;
//   - armures et bouclier demandent la formation de la classe (SRD 5.2.1 : sans elle, désavantage à tout jet de
//     Force ou de Dextérité et plus aucun sort ; on l'interdit plutôt que de laisser un magicien s'y piéger) ;
//   - une arme à deux mains laisse la main secondaire libre ; une seconde arme demande deux armes légères.
// Une arme sans maîtrise se porte : on perd seulement le bonus de maîtrise à l'attaque (voir avertissements()).
export function refusEquiper(char, slot, id) {
  if (!Object.hasOwn(EMPLACEMENTS, slot)) return 'Cet emplacement n’existe pas.';
  if (!Object.hasOwn(ITEMS, id)) return 'Vous ne reconnaissez pas cet objet.';
  const g = genre(id);
  if (!g) return `${leNom(id, true)} ne se porte pas sur soi.`;
  if (!EMPLACEMENTS[slot].accepte.includes(g)) {
    const pl = pluriel(id);
    return `${leNom(id, true)} ${pl ? FACON[g][1] : FACON[g][0]}, pas ${LIEU[slot]}.`;
  }
  const cls = CLASSES[char.cls];
  if ((g === 'armure' || g === 'bouclier') && !armorTrained(char.cls, ITEMS[id].armor)) {
    const cat = ARMOR_CATS[ARMORS[ITEMS[id].armor].cat];
    const quoi = g === 'bouclier' ? 'à vous servir d’un bouclier' : `à porter une ${cat}`;
    return `Vous n’avez jamais appris ${quoi} : chaque geste y serait gauche, et aucun sort ne viendrait.`;
  }
  const eq = porte(char);
  if (slot === 'main') {
    const w = ITEMS[id].weapon;
    if (props(w).includes('deux_mains') && eq.secondaire) return `${leNom(id, true)} se ${pluriel(id) ? 'tiennent' : 'tient'} à deux mains : libérez d’abord l’autre main (${leNom(eq.secondaire)}).`;
    if (eq.secondaire && genre(eq.secondaire) === 'arme' && !props(w).includes('legere')) {
      return `Avec ${leNom(eq.secondaire)} dans l’autre main, il faudrait deux armes légères. Rangez d’abord ${leNom(eq.secondaire)}.`;
    }
  }
  if (slot === 'secondaire') {
    const m = eq.main && ITEMS[eq.main]?.weapon;
    if (m && props(m).includes('deux_mains')) return `${leNom(eq.main, true)} vous prend les deux mains : l’autre n’est pas libre.`;
    if (g === 'arme') {
      if (!props(ITEMS[id].weapon).includes('legere')) return `${leNom(id, true)} pèse trop pour la main secondaire : seule une arme légère s’y manie.`;
      if (!m || !props(m).includes('legere')) return 'Pour vous battre à deux armes, il vous faut aussi une arme légère dans la main principale, une dague par exemple.';
    }
  }
  return null;
}

// Où cet objet peut aller, emplacement par emplacement (surbrillance du mannequin pendant qu'on le déplace) :
//   'ok'    : on peut l'équiper là ;
//   'refus' : le genre convient mais les règles refusent (formation, deux mains…) ; refusEquiper() dit pourquoi ;
//   'loin'  : ce n'est pas sa place.
// null : l'objet ne se porte pas (rien à surligner).
export function emplacementsPossibles(char, id) {
  const g = genre(id);
  if (!g) return null;
  return Object.fromEntries(ORDRE.map((s) => [s, !EMPLACEMENTS[s].accepte.includes(g) ? 'loin' : refusEquiper(char, s, id) ? 'refus' : 'ok']));
}

// Ce qui va moins bien sans être interdit : arme sans maîtrise, armure lourde trop lourde, armure bruyante.
export function avertissements(char, id) {
  const it = ITEMS[id];
  const out = [];
  if (it?.weapon && !weaponProficient(char.cls, it.weapon)) {
    out.push(`Vous ne maîtrisez pas les ${WEAPON_CATS[WEAPONS[it.weapon].cat]} : vous frapperez sans votre bonus de maîtrise.`);
  }
  const a = it?.armor && ARMORS[it.armor];
  if (a?.force && char.scores.for < a.force) out.push(`Il faut ${a.force} en Force pour porter ${leNom(id)} sans peine : vous avancerez moins vite (−3 m).`);
  if (a?.discretion) out.push('Désavantage en Discrétion : on vous entend venir.');
  return out;
}

// Le personnage tel qu'il serait avec cet objet à cet emplacement (sans toucher au vrai).
function essai(char, slot, id) {
  const eq = { ...(isObj(char.equipment) ? char.equipment : kitOf(char.cls)) };
  if (id) eq[slot] = { id }; else delete eq[slot];
  return { ...char, equipment: eq };
}
const resume = (s) => ({ ac: s.ac, attaque: s.weaponAttack, degats: s.weaponDmgMod, arme: s.weapon.name, des: s.weapon.dice,
  tir: s.ranged ? { arme: s.ranged.weapon.name, attaque: s.ranged.attack } : null, vitesse: s.speedMul });

// Aperçu avant d'équiper (ou de retirer, id = null) : CA, attaque et dégâts, avant et après.
export function apercu(char, slot, id) {
  return { avant: resume(deriveStats(char)), apres: resume(deriveStats(essai(char, slot, id))) };
}
// Le même, en une ligne lisible : « CA 18 → 16 · attaque +5 → +4 ».
export function apercuTexte(char, slot, id) {
  const { avant: a, apres: b } = apercu(char, slot, id);
  const parts = [];
  const fl = (x, y, f = String) => (x === y ? f(x) : `${f(x)} → ${f(y)}`);
  parts.push(`CA ${fl(a.ac, b.ac)}`);
  if (slot === 'distance') {
    if (a.tir || b.tir) parts.push(`tir ${a.tir ? fmtMod(a.tir.attaque) : '—'}${a.tir?.attaque !== b.tir?.attaque || a.tir?.arme !== b.tir?.arme ? ` → ${b.tir ? fmtMod(b.tir.attaque) : '—'}` : ''}`);
  } else {
    parts.push(`attaque ${fl(a.attaque, b.attaque, fmtMod)}`);
    const d = (x) => `${x.des[0]}d${x.des[1]}${x.degats ? fmtMod(x.degats) : ''}`;
    parts.push(`dégâts ${d(a) === d(b) ? d(a) : `${d(a)} → ${d(b)}`}`);
  }
  if (a.vitesse !== b.vitesse) parts.push(b.vitesse < a.vitesse ? 'plus lent' : 'plus rapide');
  return parts.join(' · ');
}

// Équipe l'objet id (pris dans le sac, de la pile i si on la désigne) à cet emplacement. Ce qui y était retourne au
// sac ; s'il n'y a pas de place pour lui, rien ne change. Renvoie { ok, raison }.
export function equiper(char, slot, id, i = -1) {
  reprendre(char);
  const no = refusEquiper(char, slot, id);
  if (no) return { ok: false, raison: no };
  if (!((char.inventory?.[id] ?? 0) > 0)) return { ok: false, raison: `${leNom(id, true)} n’est plus dans votre sac.` };
  const avant = char.equipment[slot];
  retirer(char, id, 1, i);
  if (avant && ajouter(char, avant.id, 1) < 1) {
    ajouter(char, id, 1);
    return { ok: false, raison: `Votre sac est plein : pas de place pour y remettre ${leNom(avant.id)}.` };
  }
  char.equipment[slot] = { id };
  return { ok: true, avant: avant?.id ?? null };
}

// Retire l'objet porté à cet emplacement et le range dans le sac (à la case at si on la désigne).
export function oter(char, slot, at = null) {
  reprendre(char);
  const e = char.equipment[slot];
  if (!e) return { ok: false, raison: 'Il n’y a rien à retirer ici.' };
  if (placePour(char, e.id, 1, at) < 1) return { ok: false, raison: `Votre sac est plein : ${leNom(e.id)} n’y ${pluriel(e.id) ? 'entrent' : 'entre'} pas.` };
  ajouter(char, e.id, 1, at);
  delete char.equipment[slot];
  return { ok: true, id: e.id };
}

// Équipement lu dans une sauvegarde ou un import : une entrée par emplacement connu, objets connus, et chaque objet
// à une place permise (dans l'ordre des emplacements : la main principale avant la secondaire). Renvoie { garde, rendus } :
// rendus = ce qui ne peut pas être porté (à remettre dans le sac).
export function trierEquipement(raw, cls) {
  const garde = {}, rendus = [];
  if (!isObj(raw)) return { garde, rendus };
  for (const slot of ORDRE) {
    const id = raw[slot]?.id;
    if (typeof id !== 'string' || !Object.hasOwn(ITEMS, id)) continue; // inconnu de cette version : oublié
    if (refusEquiper({ cls, scores: {}, equipment: garde }, slot, id)) rendus.push(id);
    else garde[slot] = { id };
  }
  return { garde, rendus };
}

// Reprise d'un personnage : un personnage d'avant le mannequin reçoit le kit de sa classe (à l'identique : mêmes CA,
// attaque et dégâts), et son arme à distance passe du sac à l'emplacement d'arme à distance (il garde son action
// « Tir »). Ensuite, l'équipement est remis en ordre : ce qui ne peut pas être porté retourne au sac (char.inventory ;
// la grille le range, ou le pose à terre s'il n'y a plus de place). Renvoie la liste de ces objets.
export function reprendre(char) {
  char.inventory ??= {};
  if (!isObj(char.equipment)) {
    char.equipment = kitOf(char.cls, { distance: false });
    const pref = CLASSES[char.cls]?.kit?.distance;
    const tir = [pref, ...Object.keys(char.inventory)].find((id) => id && genre(id) === 'distance' && char.inventory[id] > 0);
    if (tir) {
      char.inventory[tir] -= 1;
      if (char.inventory[tir] <= 0) delete char.inventory[tir];
      char.equipment.distance = { id: tir };
    }
  }
  const { garde, rendus } = trierEquipement(char.equipment, char.cls);
  // Garder les propriétés des entrées conservées (butin à raretés à venir).
  for (const slot of Object.keys(garde)) garde[slot] = { ...char.equipment[slot], id: garde[slot].id };
  char.equipment = garde;
  for (const id of rendus) char.inventory[id] = (char.inventory[id] ?? 0) + 1;
  return rendus;
}
