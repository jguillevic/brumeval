// Petits outils de grammaire pour les messages du jeu : l'article qui va devant le nom d'un objet (« le bouclier »,
// « l'épée longue », « les gants de cuir »), pour écrire des phrases plutôt que des étiquettes. Module pur.
import { ITEMS, PORTRAITS, baseObjet, portraitOf } from './rules.js';

// Genre et nombre des objets : féminin (f) ou pluriel (p) ; le reste est masculin singulier.
const FEMININ = new Set([
  'potion_soins', 'lettre_regent', 'demi_denier', 'lettre_miroir', 'meche_cousue', 'arbalete_legere', 'epee_longue',
  'masse', 'dague', 'rapiere', 'hache', 'robe', 'armure_cuir', 'chemise_mailles', 'cotte_mailles', 'cape', 'ceinture',
  'chandelle', 'pierre_aiguiser', 'clochette',
]);
const PLURIEL = new Set(['gants_cuir', 'bottes']);
// Mots qui commencent par un h aspiré : pas d'élision (« la hache »).
const H_ASPIRE = new Set(['hache']);

// Une pièce +1 (shared/rules.js) garde le genre de son modèle, sauf si elle dit le sien (ITEMS[id].genre).
export const feminin = (id) => (Object.hasOwn(ITEMS, id) && ITEMS[id].genre ? ITEMS[id].genre === 'f' : FEMININ.has(baseObjet(id)));
export const pluriel = (id) => PLURIEL.has(baseObjet(id));

const nomDe = (id) => (Object.hasOwn(ITEMS, id) ? ITEMS[id].name : id);
const voyelle = (mot) => /^[aeiouyàâäéèêëîïôöùûüœæh]/i.test(mot);

// « le bouclier », « la dague », « l’arc court », « les bottes de marche ». maj : majuscule en tête de phrase.
export function leNom(id, maj = false) {
  const nm = nomDe(id);
  const n = nm[0].toLowerCase() + nm.slice(1); // « Carnet de Frère Anselme » → « carnet de Frère Anselme »
  const art = pluriel(id) ? 'les ' : voyelle(n) && !H_ASPIRE.has(baseObjet(id)) ? 'l’' : feminin(id) ? 'la ' : 'le ';
  const s = art + n;
  return maj ? s[0].toUpperCase() + s.slice(1) : s;
}

// Accord simple d'un adjectif ou participe avec l'objet : accord(id, 'plein', 'pleine', 'pleins', 'pleines').
export function accord(id, ms, fs, mp = `${ms}s`, fp = `${fs}s`) {
  if (pluriel(id)) return feminin(id) ? fp : mp;
  return feminin(id) ? fs : ms;
}

// --- Accords selon le personnage -------------------------------------------------------------------------------------
// Le genre se lit sur le portrait choisi à la création (client/assets/portraits/index.json : gender 'f' ou 'm').
// Personnage ancien ou sans portrait : le portrait par défaut de son espèce et de sa classe ; à défaut, masculin.
export function genreDe(char) {
  if (char === 'f' || char === 'm') return char;
  return PORTRAITS[portraitOf(char)]?.gender === 'f' ? 'f' : 'm';
}

// Accorde un texte au personnage. Marques : {e} (« e » au féminin), {es} (pluriel : rare), {masc|fém} (forme libre :
// {il|elle}, {héros|héroïne}, {Rendu|Rendue}), et {name} (nom du personnage) quand char en porte un.
// Une marque qui n'en est pas une (accolade sans motif reconnu) reste telle quelle : le test des textes la repère.
export function accorder(texte, char) {
  if (typeof texte !== 'string' || !texte.includes('{')) return texte;
  const fem = genreDe(char) === 'f';
  return texte
    .replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_, m, f) => (fem ? f : m))
    .replaceAll('{e}', fem ? 'e' : '')
    .replaceAll('{name}', char && typeof char === 'object' && char.name ? char.name : '…');
}
