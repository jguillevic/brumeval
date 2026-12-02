// Petits outils de grammaire pour les messages du jeu : l'article qui va devant le nom d'un objet (« le bouclier »,
// « l'épée longue », « les gants de cuir »), pour écrire des phrases plutôt que des étiquettes. Module pur.
import { ITEMS } from './rules.js';

// Genre et nombre des objets : féminin (f) ou pluriel (p) ; le reste est masculin singulier.
const FEMININ = new Set([
  'potion_soins', 'lettre_regent', 'demi_denier', 'lettre_miroir', 'meche_cousue', 'arbalete_legere', 'epee_longue',
  'masse', 'dague', 'rapiere', 'hache', 'robe', 'armure_cuir', 'chemise_mailles', 'cotte_mailles', 'cape', 'ceinture',
  'chandelle', 'pierre_aiguiser', 'clochette',
]);
const PLURIEL = new Set(['gants_cuir', 'bottes']);
// Mots qui commencent par un h aspiré : pas d'élision (« la hache »).
const H_ASPIRE = new Set(['hache']);

export const feminin = (id) => FEMININ.has(id);
export const pluriel = (id) => PLURIEL.has(id);

const nomDe = (id) => (Object.hasOwn(ITEMS, id) ? ITEMS[id].name : id);
const voyelle = (mot) => /^[aeiouyàâäéèêëîïôöùûüœæh]/i.test(mot);

// « le bouclier », « la dague », « l’arc court », « les bottes de marche ». maj : majuscule en tête de phrase.
export function leNom(id, maj = false) {
  const nm = nomDe(id);
  const n = nm[0].toLowerCase() + nm.slice(1); // « Carnet de Frère Anselme » → « carnet de Frère Anselme »
  const art = pluriel(id) ? 'les ' : voyelle(n) && !H_ASPIRE.has(id) ? 'l’' : feminin(id) ? 'la ' : 'le ';
  const s = art + n;
  return maj ? s[0].toUpperCase() + s.slice(1) : s;
}

// Accord simple d'un adjectif ou participe avec l'objet : accord(id, 'plein', 'pleine', 'pleins', 'pleines').
export function accord(id, ms, fs, mp = `${ms}s`, fp = `${fs}s`) {
  if (pluriel(id)) return feminin(id) ? fp : mp;
  return feminin(id) ? fs : ms;
}
