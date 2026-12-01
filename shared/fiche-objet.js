// Fiche d'un objet, pour l'infobulle au survol (client/ui-bulle.js) : ce qu'il est, ce qu'il fait, ce qu'il pèse et
// vaut, et, s'il se porte, ce qu'il changerait pour ce personnage. Fonctions pures, sans navigateur (test/fiche-objet.test.js).
import { ABILITY_DEFS, ARMORS, ARMOR_CATS, ITEMS, MASTERIES, USABLES, WEAPONS, WEAPON_CATS, WEAPON_PROPS } from './rules.js';
import { LORE_ITEMS } from './lore.js';
import { gabarit, enBesace } from './inventaire.js';
import { VALUE } from './commerce.js';
import { COMMUNION } from './communion.js';
import { EMPLACEMENTS, apercuTexte, avertissements, emplacementPour, equipable, genre, porte } from './equipement.js';

const des = (d) => `${d[0]}d${d[1]}`;
const cases = (n) => `${n} case${n > 1 ? 's' : ''}`;
const livres = (n) => `${String(Math.round(n * 10) / 10).replace('.', ',')} lb`;

// { titre, sous, lignes: [[libellé, valeur]], effet, desc, compare, alertes } ; null si l'objet est inconnu.
// char (facultatif) : le personnage, pour la comparaison avec ce qu'il porte et les avertissements.
export function ficheObjet(id, char = null) {
  const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null;
  const lore = !it && Object.hasOwn(LORE_ITEMS, id) ? LORE_ITEMS[id] : null;
  if (!it && !lore) return null;
  const titre = it?.name ?? lore.title;
  const lignes = [];
  let sous = it?.quest ? 'Objet de quête' : 'Objet';
  let effet = null;

  const w = it?.weapon && WEAPONS[it.weapon];
  const a = it?.armor && ARMORS[it.armor];
  if (w) {
    sous = `${w.ranged ? 'Arme à distance' : 'Arme'} · ${WEAPON_CATS[w.cat]}`;
    lignes.push(['Dégâts', `${des(w.dice)} ${w.dmgType}${w.versatile ? ` (${des(w.versatile)} à deux mains)` : ''}`]);
    if (w.ranged) lignes.push(['Portée', `${cases(w.range)}, ${cases(w.long)} avec désavantage`]);
    const props = (w.props ?? []).map((p) => WEAPON_PROPS[p] ?? p);
    if (props.length) lignes.push(['Propriétés', props.join(', ')]);
    if (w.mastery && MASTERIES[w.mastery]) effet = MASTERIES[w.mastery];
  } else if (a) {
    sous = ARMOR_CATS[a.cat] ? ARMOR_CATS[a.cat][0].toUpperCase() + ARMOR_CATS[a.cat].slice(1) : 'Armure';
    if (a.cat === 'bouclier') lignes.push(['CA', `+${a.bonus}`]);
    else {
      const dex = a.dexMax >= 99 ? ' + Dextérité' : a.dexMax > 0 ? ` + Dextérité (max ${a.dexMax})` : '';
      lignes.push(['CA', `${a.base}${dex}`]);
    }
    if (a.force) lignes.push(['Force requise', String(a.force)]);
    if (a.discretion) lignes.push(['Discrétion', 'désavantage']);
  } else if (it?.slot && genre(id)) {
    const e = Object.values(EMPLACEMENTS).find((x) => x.accepte.includes(it.slot));
    if (e) sous = e.nom;
  }

  // Ce qu'il fait quand on s'en sert.
  if (id === 'potion_soins') {
    const p = ABILITY_DEFS.potion;
    effet = `Rend ${des(p.dice)}+${p.bonus} PV (touche 9). Coupée de cendre : la Communion monte un peu (+${COMMUNION.potion_soins}).`;
    sous = 'Potion';
  } else if (USABLES[id]) {
    const u = USABLES[id];
    const cible = { squelette: 'les squelettes', goule: 'les goules' }[u.affects] ?? u.affects;
    effet = u.kind === 'sonnerie'
      ? `${it.usable} : fige ${cible} à ${cases(u.radius)} pendant ${u.seconds} s. Se fend à l'usage.`
      : `${it.usable} : attire ${cible} à ${cases(u.radius)} pendant ${u.seconds} s. Consommé à l'usage.`;
    sous = 'Objet utilisable';
  } else if (it?.readable || lore) {
    effet = 'Se lit depuis le sac (bouton « Lire »).';
    if (!it?.weapon) sous = it?.quest ? 'Écrit · objet de quête' : 'Écrit';
  }

  // Poids, place et valeur.
  if (it) {
    if (enBesace(id)) lignes.push(['Poids', 'besace (sans poids)']);
    else {
      const g = gabarit(id);
      lignes.push(['Poids', `${livres(g.lb)} · ${g.w} × ${g.h} case${g.w * g.h > 1 ? 's' : ''}${g.pile > 1 ? ` · par ${g.pile}` : ''}`]);
    }
    if (VALUE[id]) lignes.push(['Valeur', `${VALUE[id]} po`]);
    else if (it.quest) lignes.push(['Valeur', 'ne se vend pas']);
  }

  // S'il se porte : ce qu'il changerait, et ce qui va moins bien.
  let compare = null, alertes = [];
  if (char && equipable(id)) {
    const slot = emplacementPour(char, id);
    const deja = slot && porte(char)[slot] === id;
    if (slot && !deja) compare = `Équipé : ${apercuTexte(char, slot, id)}`;
    else if (deja) compare = 'Porté.';
    alertes = avertissements(char, id);
  }

  const desc = it?.desc ?? null;
  return { titre, sous, lignes, effet, desc, compare, alertes };
}

