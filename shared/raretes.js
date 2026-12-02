// Raretés des objets (termes du SRD 5.2.1 : commun, peu commun, rare, très rare, légendaire). Module pur, partagé par
// le client (couleur du cadre, losanges, mot dans la fiche) et le futur butin.
//
// Une rareté se lit sur l'objet (ITEMS[id].rarete, « commun » par défaut) et, pour un exemplaire qui porte des bonus
// (entry.bonus, voir equipmentBonus dans shared/rules.js), sur la somme de ses bonus : +1 = peu commun au moins,
// +2 = rare, +3 = très rare, +4 et plus = légendaire. Un exemplaire peut aussi porter sa rareté (entry.rarete) : le butin
// la fixera. On retient toujours la plus haute des trois.
import { BONUS_KEYS, ITEMS } from './rules.js';

export const RARETES = ['commun', 'peu_commun', 'rare', 'tres_rare', 'legendaire'];
export const RARETE_NOMS = { commun: 'Commun', peu_commun: 'Peu commun', rare: 'Rare', tres_rare: 'Très rare', legendaire: 'Légendaire' };

const rang = (r) => Math.max(0, RARETES.indexOf(r));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Total des bonus positifs d'un objet : ceux de l'objet et ceux de l'exemplaire.
function sommeBonus(id, entry) {
  let s = 0;
  for (const src of [Object.hasOwn(ITEMS, id) ? ITEMS[id].bonus : null, isObj(entry) ? entry.bonus : null]) {
    if (!isObj(src)) continue;
    for (const k of BONUS_KEYS) if (Number.isInteger(src[k]) && src[k] > 0) s += src[k];
  }
  return s;
}

// Rareté d'un objet (identifiant), éventuellement d'un exemplaire { id?, bonus?, rarete? } : une clé de RARETES.
export function rarete(id, entry = null) {
  const base = Object.hasOwn(ITEMS, id) ? ITEMS[id].rarete : null;
  let r = RARETES.includes(base) ? rang(base) : 0;
  const b = sommeBonus(id, entry);
  if (b > 0) r = Math.max(r, Math.min(RARETES.length - 1, b));
  if (isObj(entry) && RARETES.includes(entry.rarete)) r = Math.max(r, rang(entry.rarete));
  return RARETES[r];
}

// Rang de 0 (commun) à 4 (légendaire) : le nombre de losanges de l'indice non coloré.
export const rangRarete = (id, entry = null) => rang(rarete(id, entry));
export const nomRarete = (r) => RARETE_NOMS[r] ?? RARETE_NOMS.commun;

// Attributs HTML d'un objet non commun : data-rar (la clé) et data-rang (1 à 4 : le nombre de losanges). Vide pour un
// objet commun, qui reste sobre. Les feuilles de style (client/style.css) font le reste.
export function attrRarete(id, entry = null) {
  const r = rarete(id, entry);
  const n = rang(r);
  return n ? ` data-rar="${r}" data-rang="${n}"` : '';
}
