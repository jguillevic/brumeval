// Fiche d'un objet, pour l'infobulle au survol (client/ui-bulle.js) : ce qu'il est, ce qu'il fait, ce qu'il pèse et
// vaut, et, s'il se porte, ce qu'il changerait pour ce personnage. Fonctions pures, sans navigateur (test/fiche-objet.test.js).
import {
  ABILITIES, ABILITY_DEFS, ABILITY_LABELS, ARMORS, ARMOR_CATS, CHANDELLE, ITEMS, MASTERIES, USABLES, WEAPONS, WEAPON_CATS, WEAPON_PROPS,
  bodyArmor, deriveStats, equipmentOf, fmtMod, mod, scoreOf,
} from './rules.js';
import { LORE_ITEMS } from './lore.js';
import { gabarit, enBesace, encombrement } from './inventaire.js';
import { VALUE } from './commerce.js';
import { cendres } from './cendre.js';
import { COMMUNION } from './communion.js';
import { rarete } from './raretes.js';
import { EMPLACEMENTS, apercuTexte, avertissements, echange, emplacementPour, equipable, genre, porte, refusEchange } from './equipement.js';

const des = (d) => `${d[0]}d${d[1]}`;
const cases = (n) => `${n} case${n > 1 ? 's' : ''}`;
const livres = (n) => `${String(Math.round(n * 10) / 10).replace('.', ',')} lb`;

// ------------------------------------------------------------------ objets utilisables (USABLES)
const CIBLES = { squelette: 'squelettes', goule: 'goules', zombie: 'Levés' };
const cibles = (u) => (u.affects === 'mort' ? 'tous les morts' : `les ${u.affects.map((t) => CIBLES[t] ?? t).join(' et les ')}`);
// Ce que fait un objet utilisable, tel que le serveur le résout (server/zone.js, useItem). Consommé à l’usage.
export function effetUsable(id) {
  const it = ITEMS[id], u = USABLES[id];
  if (!it || !u) return null;
  switch (u.kind) {
    case 'sonnerie': return `${it.usable} : fige ${cibles(u)} à ${cases(u.radius)} pendant ${u.seconds} s. Se fend à l’usage.`;
    case 'sel': return `${it.usable} : ${cibles(u)} à ${cases(u.radius)} s’agenouillent ${u.seconds} s : ils n’agissent plus, et on les frappe avec l’avantage. Consommé à l’usage.`;
    case 'appat': return `${it.usable} : attire ${cibles(u)} à ${cases(u.radius)} pendant ${u.seconds} s. Consommé à l’usage.`;
    case 'chandelle': return `${it.usable} : ${Math.round(u.seconds / 60)} min durant, les monstres vous remarquent de ${cases(CHANDELLE.aggro)} moins loin (ce que la nuit leur donne), et vous voyez la nuit comme au soir. Consommée à l’usage.`;
    case 'affutage': return `${it.usable} : +${u.degats} aux dégâts de vos armes jusqu’à la fin du combat (ou du prochain, si vous aiguisez au calme). Il faut une arme en main. Consommée à l’usage.`;
    default: return null;
  }
}

// ------------------------------------------------------------------ impact sur le personnage
const virgule = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
const METRES = 9; // vitesse de base : 30 pieds (voir avertissements(), « −3 m » en armure lourde)

// Les caractéristiques qu'un objet peut changer, lues sur un personnage (via deriveStats, equipmentBonus, encombrement :
// aucune règle redéfinie ici). v : le texte affiché ; n : le nombre qui dit « mieux » (plus grand = mieux), ou null.
function releve(char) {
  const s = deriveStats(char);
  const enc = encombrement(char);
  const eq = char.equipment ?? {};
  const moy = (d, m) => (d[0] * (d[1] + 1)) / 2 + m;
  const dm = (m) => (m ? fmtMod(m) : '');
  const r = {};
  r.ca = { k: 'CA', v: String(s.ac), n: s.ac };
  r.att = { k: 'Attaque', v: fmtMod(s.weaponAttack), n: s.weaponAttack };
  r.deg = { k: 'Dégâts', v: `${des(s.weapon.dice)}${dm(s.weaponDmgMod)} (moy. ${virgule(moy(s.weapon.dice, s.weaponDmgMod))})`, n: moy(s.weapon.dice, s.weaponDmgMod) };
  r.arme = { k: 'Arme en main', v: s.weapon.name + (s.weapon.twoHands ? ' à deux mains' : ''), n: null };
  r.maitrise = { k: 'Maîtrise de l’arme', v: s.weaponProficient ? 'oui' : 'non', n: s.weaponProficient ? 1 : 0 };
  r.second = { k: 'Seconde arme', v: s.offhand ? `${s.offhand.weapon.name} (${fmtMod(s.offhand.attack)}, ${des(s.offhand.weapon.dice)}${dm(s.offhand.dmgMod)})` : '—',
    n: s.offhand ? moy(s.offhand.weapon.dice, s.offhand.dmgMod) : 0 };
  r.bouclier = { k: 'Bouclier', v: eq.secondaire && genre(eq.secondaire.id) === 'bouclier' ? ITEMS[eq.secondaire.id].name : '—', n: null };
  r.tir = { k: 'Tir', v: s.ranged ? `${s.ranged.weapon.name} ${fmtMod(s.ranged.attack)}, ${des(s.ranged.weapon.dice)}${dm(s.ranged.dmgMod)} (moy. ${virgule(moy(s.ranged.weapon.dice, s.ranged.dmgMod))})` : '—',
    n: s.ranged ? s.ranged.attack + moy(s.ranged.weapon.dice, s.ranged.dmgMod) : 0 };
  const a = bodyArmor(char);
  const dexCA = a.dexMax >= 99 ? Math.min(99, mod(scoreOf(char, 'dex'))) : Math.min(a.dexMax, mod(scoreOf(char, 'dex')));
  r.dexca = { k: 'Dextérité dans la CA', v: a.dexMax <= 0 ? 'aucune' : `${fmtMod(dexCA)}${a.dexMax < 99 ? ` (max ${a.dexMax})` : ''}`, n: a.dexMax <= 0 ? 0 : dexCA };
  r.disc = { k: 'Discrétion', v: s.armor.stealthDis ? 'désavantage' : 'normale', n: s.armor.stealthDis ? 0 : 1 };
  const vit = METRES * s.speedMul * enc.vitesse;
  r.vit = { k: 'Vitesse', v: `${virgule(vit)} m`, n: vit };
  r.poids = { k: 'Poids porté', v: `${livres(enc.poids)} sur ${livres(enc.capacite)}`, n: -enc.poids };
  r.palier = { k: 'Charge', v: enc.nom, n: enc.vitesse };
  for (const ab of ABILITIES) {
    const sc = scoreOf(char, ab);
    r[ab] = { k: ABILITY_LABELS[ab], v: `${sc} (${fmtMod(mod(sc))})`, n: sc };
  }
  return r;
}

// Le personnage tel qu'il serait avec id à cet emplacement (id null : rien, l'objet est ôté). Copie : le vrai ne bouge pas.
// Le sac compte ce qui y entre et ce qui en sort (poids) ; la grille n'est pas touchée.
function essaiEquipe(char, slot, id) {
  const eq = { ...equipmentOf(char) };
  const inv = { ...(char.inventory ?? {}) };
  const sort = (x) => { if (x) inv[x] = (inv[x] ?? 0) + 1; };
  const quitte = eq[slot]?.id;
  // Échange des armes : l'épée et le bouclier retournent au sac quand on prend l'arc (shared/equipement.js).
  if (id) for (const s of echange({ ...char, equipment: eq }, slot, id).vider) { sort(eq[s].id); delete eq[s]; }
  if (id) {
    if ((inv[id] ?? 0) > 0) inv[id] -= 1;
    eq[slot] = { id };
  } else delete eq[slot];
  sort(quitte);
  return { ...char, equipment: eq, inventory: inv };
}

const ORDRE_LIGNES = ['ca', 'dexca', 'disc', 'vit', 'palier', 'poids', 'att', 'deg', 'arme', 'maitrise', 'second', 'bouclier', 'tir', ...ABILITIES];

// Section « Si vous l'équipez » (ou « Si vous l'ôtez » pour un objet porté, slot désigné) : seules les lignes qui
// changent, { k, avant, apres, sens } (sens : 1 mieux, −1 moins bien, 0 neutre). refus : pourquoi on ne peut pas l'équiper.
// null si l'objet ne se porte pas ou s'il est déjà à sa place.
export function impactEquiper(char, id, slot = null) {
  if (!char?.scores || !equipable(id)) return null;
  const porteAuSlot = slot && porte(char)[slot] === id;
  if (porteAuSlot) return comparer('Si vous l’ôtez', char, essaiEquipe(char, slot, null));
  const cible = slot ?? emplacementPour(char, id);
  if (!cible || porte(char)[cible] === id) return null;
  const refus = refusEchange(char, cible, id);
  if (refus) return { titre: 'Si vous l’équipez', refus, lignes: [] };
  return comparer('Si vous l’équipez', char, essaiEquipe(char, cible, id));
}

function comparer(titre, avant, apres) {
  const a = releve(avant), b = releve(apres);
  const lignes = ORDRE_LIGNES.filter((c) => a[c].v !== b[c].v).map((c) => {
    const n = a[c].n == null ? 0 : Math.sign(b[c].n - a[c].n);
    return { k: a[c].k, avant: a[c].v, apres: b[c].v, sens: n };
  });
  return { titre, refus: null, lignes };
}

// { titre, sous, rarete (clé de RARETES), lignes: [[libellé, valeur]], effet, desc, compare, alertes, impact } ; null si l'objet est inconnu.
// char (facultatif) : le personnage, pour la comparaison avec ce qu'il porte et les avertissements.
// slot (facultatif) : l'emplacement du mannequin que l'on survole (l'objet est alors porté) ; sinon, celui où le
// double-clic l'équiperait.
export function ficheObjet(id, char = null, slot = null) {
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
    effet = `Rend ${des(p.dice)}+${p.bonus} PV (clic droit pour la boire). Coupée de cendre : la Communion monte un peu (+${COMMUNION.potion_soins}).`;
    sous = 'Potion';
  } else if (USABLES[id]) {
    effet = effetUsable(id);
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
    // Pièce peu commune (+1) : son bonus, lu sur l’objet (equipmentBonus).
    if (it.bonus) {
      const txt = Object.entries(it.bonus).filter(([, v]) => v).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${{ ca: 'à la CA', attaque: 'à l’attaque', degats: 'aux dégâts' }[k] ?? `en ${ABILITY_LABELS[k] ?? k}`}`);
      if (txt.length) lignes.push(['Bonus', txt.join(', ')]);
    }
    if (VALUE[id]) lignes.push(['Valeur', cendres(VALUE[id])]);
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

  const impact = char ? impactEquiper(char, id, slot) : null;
  const desc = it?.desc ?? null;
  return { titre, sous, rarete: it ? rarete(id, slot ? char?.equipment?.[slot] : null) : 'commun', lignes, effet, desc, compare, alertes, impact };
}

