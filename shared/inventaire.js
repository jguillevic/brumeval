// Inventaire en grille avec poids : la grille à la Diablo, l'encombrement à la Baldur's Gate (SRD 5.2.1).
// Module pur, partagé par le serveur (qui fait autorité) et le client (affichage, aperçu du glisser-déposer).
//
// Deux choses vivent côte à côte dans le personnage :
//   - char.inventory = { objet: nombre } reste la source de vérité des quantités (quêtes, commerce, barre d'actions…) ;
//   - char.bag = { items: [{ id, n, x, y, rot }] } dit où chaque pile est rangée dans la grille du sac.
// La disposition est recalculée et réparée par ranger() dès qu'elle ne colle plus aux quantités : une pile en trop
// disparaît, ce qui manque est rangé à la première place libre. Un ancien personnage (sans char.bag) est rangé ainsi.
// Les écrits et objets de quête légers vont dans la besace : hors grille et sans poids, pour ne pas bloquer l'histoire.
//
// Pour la suite (butin à raretés) : une entrée de la grille est un objet, on pourra y ajouter un identifiant unique et
// des propriétés (rareté, affixes) ; gabarit() se lit sur l'objet de base. Ce qui est porté (char.equipment,
// shared/equipement.js) n'est pas dans la grille, mais pèse.
import { ITEMS } from './rules.js';

export const SAC_L = 10;               // largeur de la grille, en cases
export const SAC_H = 6;                // hauteur
export const LIVRES_PAR_FORCE = 15;    // capacité de charge : Force × 15 lb

// Gabarit de chaque objet : w × h cases, poids en livres (lb), pile maximale, besace (hors grille, sans poids).
export const GABARITS = {
  potion_soins: { w: 1, h: 1, lb: 0.5, pile: 5 },
  dent_loup: { w: 1, h: 1, lb: 0.1, pile: 20 },
  os_grave: { w: 1, h: 2, lb: 0.5, pile: 5 },
  eclat_cloche: { w: 1, h: 1, lb: 1, pile: 10 },
  tablier_aubin: { w: 2, h: 2, lb: 3, pile: 1 },
  arc_court: { w: 1, h: 3, lb: 2, pile: 1 },
  arbalete_legere: { w: 2, h: 3, lb: 5, pile: 1 },
  chandelle: { w: 1, h: 1, lb: 0.2, pile: 10 },
  sel: { w: 1, h: 1, lb: 1, pile: 10 },
  pierre_aiguiser: { w: 1, h: 1, lb: 1, pile: 5 },
  clochette: { w: 1, h: 1, lb: 0.5, pile: 5 },
  pain_benit: { w: 1, h: 1, lb: 0.5, pile: 5 },
  // Équipement (shared/equipement.js) : poids du SRD 5.2.1, taille à la Diablo.
  arc_long: { w: 1, h: 4, lb: 2, pile: 1 },
  epee_longue: { w: 1, h: 3, lb: 3, pile: 1 },
  masse: { w: 1, h: 3, lb: 4, pile: 1 },
  baton: { w: 1, h: 4, lb: 4, pile: 1 },
  dague: { w: 1, h: 2, lb: 1, pile: 1 },
  rapiere: { w: 1, h: 3, lb: 2, pile: 1 },
  hache: { w: 2, h: 3, lb: 4, pile: 1 },
  marteau: { w: 2, h: 3, lb: 5, pile: 1 },
  robe: { w: 2, h: 3, lb: 4, pile: 1 },
  armure_cuir: { w: 2, h: 3, lb: 10, pile: 1 },
  cuir_cloute: { w: 2, h: 3, lb: 13, pile: 1 },
  chemise_mailles: { w: 2, h: 3, lb: 20, pile: 1 },
  cotte_mailles: { w: 2, h: 3, lb: 55, pile: 1 },
  bouclier: { w: 2, h: 2, lb: 6, pile: 1 },
  chaperon: { w: 2, h: 2, lb: 1, pile: 1 },
  chapelet: { w: 1, h: 1, lb: 0.2, pile: 1 },
  cape: { w: 2, h: 2, lb: 1, pile: 1 },
  gants_cuir: { w: 2, h: 2, lb: 0.5, pile: 1 },
  anneau_fer: { w: 1, h: 1, lb: 0.1, pile: 1 },
  ceinture: { w: 2, h: 1, lb: 0.5, pile: 1 },
  bottes: { w: 2, h: 2, lb: 3, pile: 1 },
  // Écrits : dans la besace.
  lettre_regent: { w: 1, h: 1, lb: 0, pile: 1, besace: true },
  demi_denier: { w: 1, h: 1, lb: 0, pile: 1, besace: true },
  lettre_miroir: { w: 1, h: 1, lb: 0, pile: 1, besace: true },
  meche_cousue: { w: 1, h: 1, lb: 0, pile: 1, besace: true },
  carnet_anselme: { w: 1, h: 1, lb: 0, pile: 1, besace: true },
};
// Pièces peu communes (+1, shared/rules.js) : le gabarit de leur modèle.
for (const [id, it] of Object.entries(ITEMS)) if (it.base && GABARITS[it.base] && !GABARITS[id]) GABARITS[id] = GABARITS[it.base];
const PAR_DEFAUT = { w: 1, h: 1, lb: 1, pile: 1 };

export const gabarit = (id) => GABARITS[id] ?? PAR_DEFAUT;
// Besace : les écrits, et tout ce qui n'est pas un objet connu des règles (fragments de lore).
export const enBesace = (id) => !!GABARITS[id]?.besace || !Object.hasOwn(ITEMS, id);
// Taille d'une pile posée (tournée d'un quart de tour si rot).
export const dims = (e) => {
  const g = gabarit(e.id);
  return e.rot ? { w: g.h, h: g.w } : { w: g.w, h: g.h };
};

const qte = (inv, id) => (Number.isInteger(inv?.[id]) && inv[id] > 0 ? inv[id] : 0);

// ------------------------------------------------------------------ grille
// Carte des cases : index de la pile qui l'occupe, -1 si libre. ignore : une pile à ne pas compter (celle qu'on déplace).
function carte(items, ignore = -1) {
  const g = new Int16Array(SAC_L * SAC_H).fill(-1);
  items.forEach((e, i) => {
    if (i === ignore) return;
    const { w, h } = dims(e);
    for (let y = e.y; y < e.y + h; y++) for (let x = e.x; x < e.x + w; x++) g[y * SAC_L + x] = i;
  });
  return g;
}

const dedans = (x, y, w, h) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x + w <= SAC_L && y + h <= SAC_H;

// Piles touchées par un rectangle (index distincts) ; null s'il sort de la grille.
function sous(g, x, y, w, h) {
  if (!dedans(x, y, w, h)) return null;
  const s = new Set();
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (g[yy * SAC_L + xx] >= 0) s.add(g[yy * SAC_L + xx]);
  return [...s];
}

export function placeLibre(items, w, h, x, y, ignore = -1) {
  const t = sous(carte(items, ignore), x, y, w, h);
  return !!t && t.length === 0;
}

// Premier emplacement libre pour cet objet, colonne par colonne depuis le coin en haut à gauche (comme Diablo) ;
// tourné d'un quart de tour seulement s'il ne tient pas autrement.
export function premierePlace(items, id, ignore = -1) {
  const g = gabarit(id), c = carte(items, ignore);
  for (const rot of g.w === g.h ? [false] : [false, true]) {
    const w = rot ? g.h : g.w, h = rot ? g.w : g.h;
    for (let x = 0; x + w <= SAC_L; x++) {
      for (let y = 0; y + h <= SAC_H; y++) {
        if (sous(c, x, y, w, h).length === 0) return { x, y, rot };
      }
    }
  }
  return null;
}

// Complète les piles existantes de cet objet, puis pose de nouvelles piles (à `at` d'abord si c'est possible).
// Modifie items ; renvoie ce qui n'a pas trouvé de place.
function caser(items, id, n, at = null) {
  const { pile } = gabarit(id);
  // Posé sur une pile du même objet : on la complète en premier.
  if (at) {
    const t = sous(carte(items), at.x, at.y, 1, 1);
    const j = t?.[0];
    if (j != null && items[j].id === id) { const k = Math.min(n, pile - items[j].n); items[j].n += k; n -= k; }
  }
  for (const e of items) {
    if (n <= 0) break;
    if (e.id !== id || e.n >= pile) continue;
    const k = Math.min(n, pile - e.n);
    e.n += k; n -= k;
  }
  let first = true;
  while (n > 0) {
    let pos = null;
    if (first && at) {
      const g = gabarit(id), rot = !!at.rot && g.w !== g.h;
      const w = rot ? g.h : g.w, h = rot ? g.w : g.h;
      if (placeLibre(items, w, h, at.x, at.y)) pos = { x: at.x, y: at.y, rot };
    }
    first = false;
    pos ??= premierePlace(items, id);
    if (!pos) break;
    const k = Math.min(n, pile);
    items.push({ id, n: k, x: pos.x, y: pos.y, rot: pos.rot });
    n -= k;
  }
  return n;
}

// Entrée de grille lisible et cohérente (le reste est jeté : sauvegarde abîmée, personnage importé…).
function saine(e) {
  if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !Object.hasOwn(ITEMS, e.id) || enBesace(e.id)) return null;
  const { pile } = gabarit(e.id);
  if (!Number.isInteger(e.n) || e.n < 1) return null;
  const r = { id: e.id, n: Math.min(e.n, pile), x: e.x, y: e.y, rot: e.rot === true && gabarit(e.id).w !== gabarit(e.id).h };
  const { w, h } = dims(r);
  return dedans(r.x, r.y, w, h) ? r : null;
}

// Répare la disposition pour qu'elle colle à char.inventory. Renvoie ce qui n'a pas pu être rangé ({ objet: nombre }) :
// l'appelant décide quoi en faire (le serveur le pose à terre). Sans effet sur une disposition déjà juste.
export function ranger(char) {
  const inv = char.inventory ?? (char.inventory = {});
  const src = Array.isArray(char.bag?.items) ? char.bag.items.slice(0, SAC_L * SAC_H) : [];
  const items = [];
  for (const raw of src) {
    const e = saine(raw);
    if (!e) continue;
    if (sous(carte(items), e.x, e.y, dims(e).w, dims(e).h).length) continue; // chevauche une pile déjà gardée
    items.push(e);
  }
  // Trop d'unités rangées pour ce que l'on possède : on retire depuis les dernières piles.
  const placees = {};
  for (const e of items) placees[e.id] = (placees[e.id] ?? 0) + e.n;
  for (const [id, n] of Object.entries(placees)) {
    let trop = n - qte(inv, id);
    for (let i = items.length - 1; i >= 0 && trop > 0; i--) {
      if (items[i].id !== id) continue;
      const k = Math.min(trop, items[i].n);
      items[i].n -= k; trop -= k;
    }
  }
  const gardees = items.filter((e) => e.n > 0);
  // Ce qui manque : les plus grands objets d'abord (ils se casent moins bien).
  const manque = Object.keys(inv).filter((id) => qte(inv, id) && !enBesace(id))
    .map((id) => [id, qte(inv, id) - gardees.filter((e) => e.id === id).reduce((s, e) => s + e.n, 0)])
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => aire(b) - aire(a));
  const reste = {};
  for (const [id, n] of manque) {
    const r = caser(gardees, id, n);
    if (r > 0) reste[id] = r;
  }
  char.bag = { items: gardees };
  return reste;
}
const aire = (id) => gabarit(id).w * gabarit(id).h;

// Disposition à jour, sans toucher au personnage (affichage côté client).
export function disposition(char) {
  const copie = { inventory: char?.inventory ?? {}, bag: char?.bag };
  ranger(copie);
  return copie.bag.items;
}

// Combien d'unités de cet objet trouvent place dans la grille (la besace accueille tout).
export function placePour(char, id, n, at = null) {
  if (enBesace(id)) return n;
  const items = disposition(char).map((e) => ({ ...e }));
  return n - caser(items, id, n, at);
}

// Ajoute n unités (la quantité et la place dans la grille). Ne range que ce qui tient : renvoie le nombre ajouté.
export function ajouter(char, id, n, at = null) {
  if (!(n > 0)) return 0;
  ranger(char);
  let k = n;
  if (!enBesace(id)) {
    const items = char.bag.items;
    k = n - caser(items, id, n, at);
  }
  if (k > 0) char.inventory[id] = qte(char.inventory, id) + k;
  return k;
}

// Retire n unités, de la pile i d'abord si on la désigne (vente ou dépôt depuis une case précise).
export function retirer(char, id, n, i = -1) {
  const k = Math.min(n, qte(char.inventory, id));
  if (!k) return 0;
  ranger(char);
  const items = char.bag.items;
  let reste = k;
  if (items[i]?.id === id) { const d = Math.min(reste, items[i].n); items[i].n -= d; reste -= d; }
  for (let j = items.length - 1; j >= 0 && reste > 0; j--) {
    if (items[j].id !== id) continue;
    const d = Math.min(reste, items[j].n);
    items[j].n -= d; reste -= d;
  }
  char.bag.items = items.filter((e) => e.n > 0);
  char.inventory[id] -= k;
  if (char.inventory[id] <= 0) delete char.inventory[id];
  return k;
}

// Déplace la pile i vers (x, y), tournée ou non. Posée sur une autre pile du même objet : elles se fondent
// (dans la limite de la pile). Renvoie { ok, raison }. Si id est donné, la pile i doit bien être de cet objet : le
// sac a pu changer entre la prise et le dépôt (butin ramassé, potion bue), sans quoi on déplacerait une autre pile.
export function deplacer(char, i, x, y, rot = false, id = null) {
  ranger(char);
  const items = char.bag.items, e = items[i];
  if (!e) return { ok: false, raison: 'Il n’y a plus rien à déplacer ici.' };
  if (id != null && e.id !== id) return { ok: false, raison: 'Votre sac a bougé entre-temps : reprenez l’objet.' };
  const g = gabarit(e.id);
  const r = !!rot && g.w !== g.h;
  const w = r ? g.h : g.w, h = r ? g.w : g.h;
  const t = sous(carte(items, i), x, y, w, h);
  if (!t) return { ok: false, raison: 'Ça déborderait du sac.' };
  if (t.length === 1 && items[t[0]].id === e.id && g.pile > 1) {
    const j = t[0], k = Math.min(e.n, g.pile - items[j].n);
    if (!k) return { ok: false, raison: 'Cette pile est déjà pleine.' };
    items[j].n += k; e.n -= k;
    if (!e.n) items.splice(i, 1);
    return { ok: true };
  }
  if (t.length) return { ok: false, raison: 'Il y a déjà quelque chose à cette place.' };
  Object.assign(e, { x, y, rot: r });
  return { ok: true };
}

// Bouton « Ranger » : piles regroupées, les grands objets d'abord, colonne par colonne. Si le rangement glouton
// n'arrive pas à tout caser (cela peut arriver), on garde la disposition actuelle.
export function trier(char) {
  ranger(char);
  const ids = Object.keys(char.inventory).filter((id) => qte(char.inventory, id) && !enBesace(id))
    .sort((a, b) => aire(b) - aire(a) || gabarit(b).h - gabarit(a).h || a.localeCompare(b));
  const items = [];
  for (const id of ids) if (caser(items, id, qte(char.inventory, id)) > 0) return false;
  char.bag = { items };
  return true;
}

// Contenu de la besace : { objet: nombre }.
export const besace = (char) => Object.fromEntries(Object.entries(char?.inventory ?? {}).filter(([id, n]) => n > 0 && enBesace(id)));

// ------------------------------------------------------------------ poids et encombrement (SRD 5.2.1)
// Capacité de charge : Force × 15 lb. Au-delà du tiers, encombré ; au-delà des deux tiers, lourdement encombré
// (règle d'encombrement détaillée : −10 puis −20 pieds sur 30, et désavantage aux attaques physiques). Au-delà de la
// capacité (une récompense de quête), surchargé : on avance à peine. L'équipement porté compte aussi.
export const ENCOMBREMENT = {
  leger: { nom: 'Léger', vitesse: 1, desavantage: false },
  encombre: { nom: 'Encombré', vitesse: 2 / 3, desavantage: false },
  lourd: { nom: 'Lourdement encombré', vitesse: 1 / 3, desavantage: true },
  surcharge: { nom: 'Surchargé', vitesse: 1 / 6, desavantage: true },
};

export const capacite = (char) => (Number.isFinite(char?.scores?.for) ? char.scores.for : 10) * LIVRES_PAR_FORCE;
export const poidsObjet = (id) => (enBesace(id) ? 0 : gabarit(id).lb);

// Poids de l'équipement porté (char.equipment : { emplacement: { id } }).
export function poidsPorte(char) {
  const eq = char?.equipment;
  if (!eq || typeof eq !== 'object') return 0;
  return Object.values(eq).reduce((s, e) => s + (e && Object.hasOwn(ITEMS, e.id) ? poidsObjet(e.id) : 0), 0);
}

// La cendre, monnaie unique (shared/cendre.js), ne pèse rien : seuls les objets du sac et l'équipement porté comptent.
export function poids(char) {
  let lb = 0;
  for (const [id, n] of Object.entries(char?.inventory ?? {})) if (n > 0) lb += n * poidsObjet(id);
  lb += poidsPorte(char);
  return Math.round(lb * 100) / 100;
}

export function etatCharge(lb, cap) {
  if (lb > cap) return 'surcharge';
  if (lb > (cap * 2) / 3) return 'lourd';
  if (lb > cap / 3) return 'encombre';
  return 'leger';
}

export function encombrement(char) {
  const lb = poids(char), cap = capacite(char);
  const etat = etatCharge(lb, cap);
  return { poids: lb, capacite: cap, seuils: [cap / 3, (cap * 2) / 3], etat, ...ENCOMBREMENT[etat] };
}

// Livres encore portables avant d'atteindre la capacité.
export const resteAPorter = (char) => Math.max(0, capacite(char) - poids(char));

// Combien d'unités on peut prendre : la place dans la grille et le poids (jusqu'à la capacité).
export function combienTient(char, id, n, at = null) {
  const lb = poidsObjet(id);
  const parPoids = lb > 0 ? Math.floor((resteAPorter(char) + 1e-9) / lb) : n;
  return Math.max(0, Math.min(n, parPoids, placePour(char, id, n, at)));
}

// Pourquoi on ne peut pas prendre cet objet (null s'il tient).
export function refusAjout(char, id, n = 1, at = null) {
  if (enBesace(id)) return null;
  const nom = ITEMS[id]?.name ?? id;
  if (placePour(char, id, 1, at) < 1) return `Votre sac est plein : ${nom} n’y tient pas. Rangez-le ou faites de la place.`;
  const lb = poidsObjet(id);
  if (lb > resteAPorter(char) + 1e-9) {
    return `Trop lourd : ${nom} pèse ${livres(lb)} lb, et vous portez déjà ${livres(poids(char))} lb sur ${capacite(char)}.`;
  }
  return n > 1 && combienTient(char, id, n, at) < n ? `Vous ne pouvez pas tout emporter : ${nom}.` : null;
}

// 12.5 → « 12,5 » (affichage à la française).
export const livres = (lb) => String(Math.round(lb * 10) / 10).replace('.', ',');
