// Matière de chaque objet : elle fait varier les bruits du sac (client/audio.js, méthode `objet`).
// Une table d'exceptions par objet, puis une valeur par défaut selon le genre (shared/equipement.js).
import { ITEMS, baseObjet } from './rules.js';
import { genre } from './equipement.js';

export const MATIERES = ['metal', 'cuir', 'tissu', 'verre', 'parchemin', 'bois', 'os', 'or', 'pierre'];

// Par genre d'objet équipable, puis par catégorie d'armure pour le torse.
const PAR_GENRE = {
  arme: 'metal', distance: 'bois', bouclier: 'bois', armure: 'cuir',
  tete: 'tissu', cou: 'bois', cape: 'tissu', mains: 'cuir', anneau: 'metal', ceinture: 'cuir', bottes: 'cuir',
};

// Exceptions et objets qui ne s'équipent pas.
const PAR_OBJET = {
  // armes de bois, d'os ou mixtes
  baton: 'bois', masse: 'metal', marteau: 'metal', hache: 'metal',
  // armures
  robe: 'tissu', armure_cuir: 'cuir', cuir_cloute: 'cuir', chemise_mailles: 'metal', cotte_mailles: 'metal',
  // verre, parchemin, os, pierre, or…
  potion_soins: 'verre',
  lettre_regent: 'parchemin', demi_denier: 'metal', lettre_miroir: 'parchemin', meche_cousue: 'tissu', carnet_anselme: 'parchemin',
  dent_loup: 'os', os_grave: 'os', eclat_cloche: 'metal', tablier_aubin: 'cuir',
  chandelle: 'parchemin', sel: 'tissu', pierre_aiguiser: 'pierre', clochette: 'metal', pain_benit: 'tissu',
  or: 'or',
};

// Matière d'un objet ; l'inconnu sonne comme du cuir (la bourse).
export function matiere(id) {
  id = baseObjet(id); // une pièce +1 sonne comme son modèle
  if (Object.hasOwn(PAR_OBJET, id)) return PAR_OBJET[id];
  const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null;
  if (it?.readable) return 'parchemin';
  return PAR_GENRE[genre(id)] ?? 'cuir';
}
