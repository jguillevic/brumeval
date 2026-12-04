// Commerce et réputation du bourg (façon Baldur's Gate). Données et fonctions pures, communes au serveur
// (qui fait autorité : cendre, stock, distance, horaires) et au client (affichage des prix, libellé de la fiche).
import { ITEMS, PIECES_RARES, SUFFIXE_RARE } from './rules.js';

// --- Réputation du bourg -------------------------------------------------------------------------
// Une valeur par personnage (char.reputation), de 1 à 20, 10 au départ. Elle monte avec les quêtes accomplies,
// l'aide apportée et l'aumône ; elle baisse avec les mauvais choix. Elle règle les prix et quelques répliques.
export const REP_MIN = 1;
export const REP_MAX = 20;
export const REP_START = 10;
export const reputationOf = (char) => Math.max(REP_MIN, Math.min(REP_MAX, Number.isInteger(char?.reputation) ? char.reputation : REP_START));

const REP_LABELS = [
  [3, 'Méprisé', 'On crache sur votre ombre. Les marchands ferment leur volet.'],
  [6, 'Mal vu', 'On baisse la voix quand vous passez.'],
  [11, 'Toléré', 'Un Rendu parmi d’autres. On vous sert, sans plus.'],
  [15, 'Respecté', 'On vous salue sur la place. Les prix s’adoucissent.'],
  [18, 'Estimé', 'Hugues vous compte sans hésiter. On vous garde la meilleure chandelle.'],
  [REP_MAX, 'Héros de Cendrefort', 'On dit votre nom au Dernier Glas, et pas pour le maudire.'],
];
export function reputationLabel(rep) {
  const r = Math.max(REP_MIN, Math.min(REP_MAX, rep));
  const [, name, desc] = REP_LABELS.find(([max]) => r <= max);
  return { name, desc };
}

// Coefficient des prix d'achat : 1 à 10 de réputation, plus cher en dessous, moins cher au-dessus
// (de ×1,27 pour un méprisé à ×0,70 pour un héros).
export const priceFactor = (rep) => 1 + (REP_START - Math.max(REP_MIN, Math.min(REP_MAX, rep))) * 0.03;
// En dessous de ce seuil, aucun marchand du bourg ne vous ouvre sa boutique.
export const SHOP_MIN_REP = 3;
// Le butin se rachète bien moins cher qu'il ne se vend (40 % de sa valeur, ajusté par la réputation).
export const RESALE = 0.4;
// Plafond des gains d'aumône : la charité ne fait pas un héros.
export const ALMS_MAX_REP = 13;
export const ALMS_COST = 20;

// --- Valeur des objets (en cendres : les prix d'autrefois en pièces d'or × 10, shared/cendre.js) ---------
// Sans valeur : l'objet ne se vend pas (objets de quête, écrits).
// Consommables thématiques (lot 6c) : calibrés sur les gains réels de cendre pour qu’un niveau 1 à 3 hésite entre un
// niveau et un achat (calcul : tools/simulation/economie.mjs, docs/ETAT.md). Une chandelle, un sel et une pierre pour
// une expédition (130) valent 43 % du niveau 2 ou 22 % du niveau 3, soit environ trois loups.
export const VALUE = {
  potion_soins: 100,
  chandelle: 40,
  sel: 50,
  pierre_aiguiser: 40,
  clochette: 60,
  pain_benit: 50,        // béni par Mère Aldegonde, vendu à la Veille (shared/services.js)
  dent_loup: 50,
  os_grave: 80,
  eclat_cloche: 120,
  arc_court: 250,        // armes à distance (shared/rules.js) : Fennec vend l’arc, Garin l’arbalète
  arbalete_legere: 350,
  // Équipement (shared/equipement.js) : d'après les prix du SRD 5.2.1, ramenés à la bourse d'un village ruiné.
  // Ce qu'on porte ne se vend pas : il faut d'abord le retirer (il retourne au sac).
  arc_long: 500,
  epee_longue: 150,
  masse: 50,
  baton: 20,
  dague: 30,
  rapiere: 250,
  hache: 120,
  marteau: 150,
  robe: 20,
  armure_cuir: 120,
  cuir_cloute: 450,
  chemise_mailles: 500,
  cotte_mailles: 750,
  bouclier: 100,
  chaperon: 20,
  chapelet: 40,
  cape: 30,
  gants_cuir: 30,
  anneau_fer: 60,
  ceinture: 20,
  bottes: 40,
};

// --- Pièces peu communes (+1) ---------------------------------------------------------------------
// De temps en temps, un marchand sort une pièce peu commune (ITEMS[`${base}_p1`], shared/rules.js) : chaque jour de
// jeu, RARE_CHANCE de chances qu’il en ait une (s’il n’en a pas déjà), tirée parmi les pièces de son étal ; elle reste
// RARE_DUREE jours, ou jusqu’à ce qu’on l’achète. Il ne la montre qu’à ceux qu’il estime (réputation RARE_REP_MIN,
// « Respecté ») : la réputation ouvre l’accès. Prix : celui de la pièce ordinaire, plus RARE_SURCOUT, soit à peu près
// un niveau 2 (300) : un bouclier +1 (350) ou une hache +1 (370) se paient d’un niveau retardé.
export const RARE_SURCOUT = 250;
export const RARE_CHANCE = 0.35;
export const RARE_DUREE = 3;
export const RARE_REP_MIN = 12;
for (const b of PIECES_RARES) VALUE[b + SUFFIXE_RARE] = VALUE[b] + RARE_SURCOUT;
// Récompenses uniques de la crypte du Glas : le prix d'une pièce +1 de leur modèle (on peut les revendre).
for (const id of ['masse_frere', 'gambison_sergent']) VALUE[id] = VALUE[ITEMS[id].base] + RARE_SURCOUT;
export const estPieceRare = (id) => Object.hasOwn(ITEMS, id) && !!ITEMS[id].base;
// Le marchand montre-t-il cet article à un client de cette réputation ?
export const rareVisible = (id, rep) => !estPieceRare(id) || rep >= RARE_REP_MIN;

export function buyPrice(item, rep) {
  const v = VALUE[item];
  return v ? Math.max(1, Math.round(v * priceFactor(rep))) : null;
}
export function sellPrice(item, rep) {
  const v = VALUE[item];
  if (!v || ITEMS[item]?.quest) return null;
  return Math.max(1, Math.min(buyPrice(item, rep) - 1, Math.floor((v * RESALE) / priceFactor(rep))));
}

// --- Marchands ------------------------------------------------------------------------------------
// npc : clé du PNJ (shared/lore.js) ; place : le lieu de son emploi du temps où il commerce ;
// stock : ce qu'il a en début de partie et vers quoi il revient (un objet de plus par jour de jeu et par article) ;
// refuses : ce qu'il ne rachète pas.
export const SHOPS = {
  fennec: {
    npc: 'fennec', place: 'echoppe', name: 'L’échoppe de Fennec', day: true,
    stock: { chandelle: 6, sel: 4, arc_court: 1, armure_cuir: 1, cape: 1, bottes: 1 },
    refuses: ['eclat_cloche'],
    refuseText: 'Ça ? Gardez-le. Je ne touche pas au bronze de là-haut.',
  },
  garin: {
    npc: 'garin', place: 'forge', name: 'La forge de Garin',
    stock: { pierre_aiguiser: 3, clochette: 3, arbalete_legere: 1, dague: 2, hache: 1, marteau: 1, chemise_mailles: 1, bouclier: 1 },
    refuses: ['chandelle', 'sel'],
    refuseText: 'Je suis forgeron, pas épicier.',
  },
};
export const SHOP_REACH = 3;          // distance (cases) au marchand pour commercer
export const RESTOCK_DAYS_MAX = 7;    // au-delà d'une semaine sans passer, le stock est simplement plein

// Stock du jour : chaque jour écoulé, chaque article manquant revient d'une unité (ce que le joueur a vendu reste).
// rng (facultatif) : le tirage des pièces peu communes, un par jour écoulé ; st.rare = { id, until } tant qu’il en a une.
export function restock(shop, state, today, rng = null) {
  const st = state ?? { day: today, stock: { ...shop.stock } };
  const days = Math.min(RESTOCK_DAYS_MAX, Math.max(0, today - st.day));
  const premier = today - days + 1;
  for (let i = 0; i < days; i++) {
    for (const [id, n] of Object.entries(shop.stock)) if ((st.stock[id] ?? 0) < n) st.stock[id] = (st.stock[id] ?? 0) + 1;
    const jour = premier + i;
    if (st.rare && (!(st.stock[st.rare.id] > 0) || jour > st.rare.until)) { // vendue, ou remballée
      if (st.stock[st.rare.id] > 0) st.stock[st.rare.id] -= 1;
      if (!(st.stock[st.rare.id] > 0)) delete st.stock[st.rare.id];
      delete st.rare;
    }
    if (!st.rare && rng && rng() < RARE_CHANCE) {
      const choix = Object.keys(shop.stock).filter((id) => Object.hasOwn(ITEMS, id + SUFFIXE_RARE));
      if (choix.length) {
        const id = choix[Math.min(choix.length - 1, Math.floor(rng() * choix.length))] + SUFFIXE_RARE;
        st.stock[id] = (st.stock[id] ?? 0) + 1;
        st.rare = { id, until: jour + RARE_DUREE - 1 };
      }
    }
  }
  st.day = Math.max(st.day, today);
  return st;
}

// Le marchand rachète-t-il cet objet ? (null si oui, sinon la raison)
export function sellRefusal(shopKey, item) {
  const shop = SHOPS[shopKey];
  if (!ITEMS[item]) return 'Objet inconnu.';
  if (ITEMS[item].quest) return `${ITEMS[item].name} : vous préférez le garder.`;
  if (!VALUE[item]) return `${ITEMS[item].name} : personne n’en donnerait rien.`;
  if (shop.refuses?.includes(item)) return shop.refuseText;
  return null;
}
