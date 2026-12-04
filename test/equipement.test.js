// Équipement porté et mannequin (shared/equipement.js) : emplacements, CA et attaque, maîtrises (SRD 5.2.1),
// reprise d'un ancien personnage à l'identique, et validation par le serveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARMORS, ITEMS, WEAPONS, buildCharacter, deriveStats, mod, profBonus } from '../shared/rules.js';
import {
  EMPLACEMENTS, apercu, apercuTexte, avertissements, emplacementPour, emplacementsPossibles, equipable, equiper, genre, oter,
  echange, phraseEquipement, refusEchange, refusEquiper, reprendre, separerArmes,
} from '../shared/equipement.js';
import { GABARITS, ajouter, disposition, encombrement, poids } from '../shared/inventaire.js';
import { SHOPS, VALUE } from '../shared/commerce.js';
import { MONSTERS } from '../shared/monsters.js';
import { validateImport } from '../shared/online.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { ICONS } from '../client/icons.js';
import { barChoices } from '../client/ui-jeu.js';

const scores = { for: 15, dex: 14, con: 13, int: 8, sag: 12, cha: 10 };
const make = (cls, bonus = { mode: 'deux', plus2: 'for', plus1: 'con' }, extra = {}) => ({
  name: 'Aldric', species: 'humain', cls, background: 'soldat', scores, bonus, ...extra,
});
const guerrier = make('guerrier');                                                   // For 17, Dex 14
const clerc = make('clerc', { mode: 'deux', plus2: 'sag', plus1: 'con' }, { background: 'acolyte' });
const magicien = make('magicien', { mode: 'deux', plus2: 'int', plus1: 'con' }, { background: 'sage' });
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);

// Un personnage tel qu'il était avant le mannequin : pas de char.equipment, l'arme à distance de départ dans le sac.
function ancien(inp) {
  const c = buildCharacter(inp);
  delete c.equipment;
  return c;
}
// Les formules d'avant (CLASSES[cls].armor et l'arme de la classe), recopiées telles quelles.
const AVANT = {
  guerrier: { base: 16, dexMax: 0, shield: 2, arme: 'epee_longue' },
  clerc: { base: 13, dexMax: 2, shield: 2, arme: 'masse' },
  magicien: { base: 10, dexMax: 99, shield: 0, arme: 'baton' },
};
function statsAvant(c) {
  const a = AVANT[c.cls];
  const m = mod(c.scores.for); // les trois armes de départ se manient à la Force
  return { ac: a.base + Math.min(a.dexMax, mod(c.scores.dex)) + a.shield, attaque: m + profBonus(c.level), degats: m, arme: WEAPONS[a.arme].name };
}

// ------------------------------------------------------------------ modèle
test('chaque objet d’équipement a un genre, une taille, un poids, une icône et une valeur', () => {
  const eq = Object.keys(ITEMS).filter(equipable);
  assert.ok(eq.length >= 20, `${eq.length} objets d’équipement`);
  for (const id of eq) {
    assert.ok(GABARITS[id], `gabarit manquant : ${id}`);
    assert.ok(GABARITS[id].lb > 0 && GABARITS[id].pile === 1, `${id} : poids et pile`);
    assert.ok(ICONS[id], `icône manquante : ${id}`);
    assert.ok(VALUE[id] > 0, `valeur manquante : ${id}`);
  }
  assert.equal(GABARITS.cotte_mailles.lb, 55, 'poids du SRD');
  for (const k of ['robe', 'armure_cuir', 'cuir_cloute', 'chemise_mailles', 'cotte_mailles', 'bouclier']) assert.ok(ARMORS[ITEMS[k].armor], k);
  assert.equal(genre('potion_soins'), null);
  assert.equal(genre('bouclier'), 'bouclier');
  assert.equal(genre('arc_long'), 'distance');
  assert.equal(genre('dague'), 'arme');
  assert.equal(genre('anneau_fer'), 'anneau');
  // Les douze emplacements de Baldur's Gate (anneaux par deux), plus l'arme à distance.
  assert.deepEqual(Object.keys(EMPLACEMENTS), ['tete', 'cou', 'torse', 'cape', 'mains', 'anneau1', 'anneau2', 'ceinture', 'bottes', 'main', 'secondaire', 'distance']);
});

test('pièces à trouver ou à acheter : chez Garin et Fennec, et dans le butin, avec parcimonie', () => {
  for (const id of ['dague', 'hache', 'marteau', 'chemise_mailles', 'bouclier']) assert.ok(SHOPS.garin.stock[id] >= 1, `Garin : ${id}`);
  for (const id of ['armure_cuir', 'cape', 'bottes']) assert.ok(SHOPS.fennec.stock[id] >= 1, `Fennec : ${id}`);
  const butin = Object.values(MONSTERS).flatMap((m) => m.drops.filter(([id]) => equipable(id)));
  for (const id of ['cuir_cloute', 'cotte_mailles', 'arc_long', 'rapiere']) assert.ok(butin.some(([x]) => x === id), `butin : ${id}`);
  for (const [id, p] of butin) assert.ok(p <= 0.3, `${id} tombe trop souvent (${p})`);
});

test('emplacements : chaque objet a sa place, et le refus dit laquelle', () => {
  const c = buildCharacter(guerrier);
  assert.match(refusEquiper(c, 'main', 'cotte_mailles'), /cotte de mailles s’enfile sur le torse, pas dans la main principale/);
  assert.match(refusEquiper(c, 'main', 'arc_court'), /L’arc court va à l’emplacement d’arme à distance, pas dans la main principale/);
  assert.match(refusEquiper(c, 'distance', 'epee_longue'), /L’épée longue se tient à la main, pas à l’emplacement d’arme à distance/);
  assert.match(refusEquiper(c, 'tete', 'bottes'), /bottes/i);
  assert.match(refusEquiper(c, 'torse', 'potion_soins'), /ne se porte pas/);
  assert.equal(refusEquiper(c, 'anneau1', 'anneau_fer'), null);
  assert.equal(refusEquiper(c, 'anneau2', 'anneau_fer'), null);
  assert.equal(refusEquiper({ ...c, equipment: {} }, 'distance', 'arc_long'), null);
  assert.equal(refusEquiper(c, 'secondaire', 'bouclier'), null);
  assert.equal(refusEquiper(c, 'tete', 'chaperon'), null);
  // Double-clic : la place naturelle ; le deuxième anneau va au doigt libre.
  assert.equal(emplacementPour(c, 'cotte_mailles'), 'torse');
  assert.equal(emplacementPour(c, 'bouclier'), 'secondaire');
  assert.equal(emplacementPour(c, 'arc_long'), 'distance');
  assert.equal(emplacementPour(c, 'anneau_fer'), 'anneau1');
  c.equipment.anneau1 = { id: 'anneau_fer' };
  assert.equal(emplacementPour(c, 'anneau_fer'), 'anneau2');
});

test('deux mains et deux armes : la main secondaire suit les règles', () => {
  const c = buildCharacter(guerrier);
  // Seconde arme : deux armes légères seulement.
  assert.match(refusEquiper({ ...c, equipment: { main: { id: 'epee_longue' } } }, 'secondaire', 'dague'), /aussi une arme légère dans la main principale/);
  assert.match(refusEquiper({ ...c, equipment: { main: { id: 'dague' } } }, 'secondaire', 'rapiere'), /rapière pèse trop pour la main secondaire/);
  const deux = { ...c, equipment: { main: { id: 'dague' }, secondaire: { id: 'dague' } } };
  assert.equal(refusEquiper({ ...c, equipment: { main: { id: 'dague' } } }, 'secondaire', 'dague'), null);
  assert.match(refusEquiper(deux, 'main', 'epee_longue'), /deux armes légères/);
  assert.equal(emplacementPour({ ...c, equipment: { main: { id: 'dague' } } }, 'dague'), 'secondaire');
  const s = deriveStats(deux);
  assert.ok(s.offhand, 'une attaque de la main secondaire');
  assert.equal(s.offhand.dmgMod, 0, 'sans le modificateur de caractéristique aux dégâts');
  // Polyvalente : à deux mains (main secondaire libre), le dé grossit.
  assert.deepEqual(deriveStats(c).weapon.dice, [1, 8], 'épée longue et bouclier : 1d8');
  assert.deepEqual(deriveStats({ ...c, equipment: { main: { id: 'epee_longue' } } }).weapon.dice, [1, 10], 'à deux mains : 1d10');
  // Une arme à deux mains (règle générique) : sans arme de ce genre au corps à corps, on teste avec une arme fictive.
  WEAPONS.espadon_test = { name: 'Espadon', cat: 'guerre', dice: [2, 6], dmgType: 'tranchant', range: 1.6, props: ['deux_mains'] };
  ITEMS.espadon_test = { name: 'Espadon', weapon: 'espadon_test', desc: '' };
  try {
    assert.match(refusEquiper(c, 'main', 'espadon_test'), /deux mains.*libérez/);
    assert.match(refusEquiper({ ...c, equipment: { main: { id: 'espadon_test' } } }, 'secondaire', 'bouclier'), /deux mains/);
  } finally { delete WEAPONS.espadon_test; delete ITEMS.espadon_test; }
});

// ------------------------------------------------------------------ CA et attaque
test('CA : armure, Dextérité plafonnée, bouclier ; attaque et dégâts : l’arme tenue', () => {
  const c = buildCharacter(guerrier); // Dex 14 (+2), For 17 (+3)
  const avec = (eq) => deriveStats({ ...c, equipment: eq });
  assert.equal(avec({}).ac, 10 + 2, 'sans armure : 10 + Dex');
  assert.equal(avec({ torse: { id: 'armure_cuir' } }).ac, 11 + 2);
  assert.equal(avec({ torse: { id: 'cuir_cloute' } }).ac, 12 + 2);
  assert.equal(avec({ torse: { id: 'chemise_mailles' } }).ac, 13 + 2, 'Dex plafonnée à 2');
  assert.equal(avec({ torse: { id: 'cotte_mailles' } }).ac, 16, 'armure lourde : pas de Dex');
  assert.equal(avec({ torse: { id: 'cotte_mailles' }, secondaire: { id: 'bouclier' } }).ac, 18, 'bouclier +2');
  assert.equal(avec({ torse: { id: 'robe' } }).ac, 12);
  // Arme : mains nues, finesse, polyvalente ; le bonus de maîtrise du niveau 1 est +2.
  assert.deepEqual([avec({}).weapon.name, avec({}).weaponAttack, avec({}).weaponDmgMod, avec({}).weapon.dice], ['Mains nues', 3 + 2, 3, [1, 1]]);
  const r = avec({ main: { id: 'rapiere' } });
  assert.deepEqual([r.weapon.name, r.weaponAttack, r.weaponDmgMod], ['Rapière', 3 + 2, 3], 'finesse : la Force, meilleure ici');
  const m = buildCharacter(magicien); // For 8, Dex 14
  const d = deriveStats({ ...m, equipment: { main: { id: 'dague' } } });
  assert.deepEqual([d.weaponAttack, d.weaponDmgMod], [2 + 2, 2], 'finesse : la Dextérité du magicien');
  // Arme à distance équipée : l'arc long.
  const a = avec({ distance: { id: 'arc_long' } });
  assert.equal(a.ranged.weapon.name, 'Arc long');
  assert.equal(a.ranged.attack, 2 + 2);
});

test('aperçu avant d’équiper : CA et attaque, avant et après', () => {
  const c = buildCharacter(guerrier);
  const p = apercu(c, 'torse', 'armure_cuir');
  assert.equal(p.avant.ac, 18);
  assert.equal(p.apres.ac, 11 + 2 + 2);
  assert.equal(apercuTexte(c, 'torse', 'armure_cuir'), 'CA 18 → 15 · attaque +5 · dégâts 1d8+3');
  assert.match(apercuTexte(c, 'main', 'rapiere'), /dégâts 1d8\+3$/);
  assert.match(apercuTexte(c, 'secondaire', null), /CA 18 → 16 .*1d8\+3 → 1d10\+3/, 'retirer le bouclier : l’épée passe à deux mains');
  // Prendre l'arc : l'épée et le bouclier iraient au sac (CA sans bouclier), et l'on tirerait.
  assert.equal(apercuTexte(c, 'distance', 'arc_long'), 'CA 18 → 16 · tir — → +4');
  const archer = { ...c, equipment: { torse: { id: 'cotte_mailles' }, distance: { id: 'arc_court' } } };
  assert.equal(apercuTexte(archer, 'main', 'epee_longue'), 'CA 16 · attaque +5 · dégâts 1d1+3 → 1d10+3 · tir +4 → —');
  assert.equal(c.equipment.torse.id, 'cotte_mailles', 'l’aperçu ne touche pas au personnage');
});

test('bonus d’équipement (butin à raretés à venir) : CA, attaque, dégâts, caractéristiques', () => {
  const c = buildCharacter(guerrier);
  const s0 = deriveStats(c);
  c.equipment.anneau1 = { id: 'anneau_fer', bonus: { ca: 1, attaque: 1, degats: 2 } };
  c.equipment.mains = { id: 'gants_cuir', bonus: { for: 2 } }; // For 17 → 19 : +1 de modificateur
  const s1 = deriveStats(c);
  assert.equal(s1.ac, s0.ac + 1);
  assert.equal(s1.weaponAttack, s0.weaponAttack + 1 + 1);
  assert.equal(s1.weaponDmgMod, s0.weaponDmgMod + 2 + 1);
  reprendre(c);
  assert.deepEqual(c.equipment.anneau1.bonus, { ca: 1, attaque: 1, degats: 2 }, 'la reprise garde les propriétés de l’exemplaire');
});

// ------------------------------------------------------------------ maîtrises
test('maîtrises : armures et boucliers interdits sans formation, armes sans maîtrise désavantagées', () => {
  const m = buildCharacter(magicien), c = buildCharacter(clerc), g = buildCharacter(guerrier);
  assert.match(refusEquiper(m, 'torse', 'armure_cuir'), /jamais appris à porter une armure légère/);
  assert.match(refusEquiper(m, 'secondaire', 'bouclier'), /à vous servir d’un bouclier/);
  assert.equal(refusEquiper(m, 'torse', 'robe'), null, 'un vêtement : tout le monde');
  assert.match(refusEquiper(c, 'torse', 'cotte_mailles'), /armure lourde/);
  assert.equal(refusEquiper(c, 'torse', 'chemise_mailles'), null);
  assert.equal(refusEquiper(g, 'torse', 'cotte_mailles'), null);
  // Arme de guerre pour un clerc (armes courantes seulement) : permise, sans bonus de maîtrise.
  assert.equal(refusEquiper(c, 'main', 'epee_longue'), null);
  const s = deriveStats({ ...c, equipment: { ...c.equipment, main: { id: 'epee_longue' } } });
  assert.equal(s.weaponAttack, mod(c.scores.for), 'pas de +2 de maîtrise');
  assert.equal(s.weaponProficient, false);
  assert.match(avertissements(c, 'epee_longue')[0], /ne maîtrisez pas les armes de guerre/);
  assert.match(avertissements(m, 'arc_long')[0], /ne maîtrisez pas/);
  assert.deepEqual(avertissements(g, 'epee_longue'), []);
  // Armure lourde sans la Force : plus lent ; bruyante : désavantage en Discrétion (affiché).
  const faible = { ...g, scores: { ...g.scores, for: 12 } };
  assert.ok(avertissements(faible, 'cotte_mailles').some((w) => /13 en Force/.test(w)));
  assert.ok(avertissements(g, 'cotte_mailles').some((w) => /Discrétion/.test(w)));
  assert.equal(deriveStats(faible).speedMul, 2 / 3);
  assert.equal(deriveStats(g).speedMul, 1);
  assert.equal(deriveStats(g).armor.stealthDis, true);
});

// ------------------------------------------------------------------ équiper, retirer
test('équiper depuis le sac, retirer vers le sac : l’ancien objet retourne au sac', () => {
  const c = buildCharacter(guerrier);
  ajouter(c, 'armure_cuir', 1);
  const lb = poids(c);
  const r = equiper(c, 'torse', 'armure_cuir');
  assert.ok(r.ok, r.raison);
  assert.equal(r.avant, 'cotte_mailles');
  assert.equal(c.equipment.torse.id, 'armure_cuir');
  assert.equal(c.inventory.armure_cuir, undefined);
  assert.equal(c.inventory.cotte_mailles, 1);
  assert.ok(c.bag.items.some((e) => e.id === 'cotte_mailles'), 'rangée dans la grille');
  assert.equal(poids(c), lb, 'équiper ne change pas ce qu’on porte en tout');
  assert.equal(equiper(c, 'torse', 'armure_cuir').ok, false, 'plus dans le sac');
  assert.ok(oter(c, 'secondaire').ok);
  assert.equal(c.equipment.secondaire, undefined);
  assert.equal(c.inventory.bouclier, 1);
  assert.equal(oter(c, 'secondaire').ok, false, 'rien à retirer');
});

test('sac plein : on ne retire pas ce qui n’y tient pas, et un échange qui ne tient pas est refusé', () => {
  const c = buildCharacter(guerrier);
  c.inventory = { arbalete_legere: 10 }; // 10 arbalètes de 2×3 remplissent la grille de 10×6
  const r = oter(c, 'torse');
  assert.equal(r.ok, false);
  assert.match(r.raison, /sac est plein/);
  assert.equal(c.equipment.torse.id, 'cotte_mailles');
  // Grille pleine, la dague dans un trou de 1 × 2 : l'épée longue (1 × 3) qu'elle remplacerait n'y tient pas.
  c.inventory = { arbalete_legere: 9, dague: 1, sel: 1, chandelle: 1, pierre_aiguiser: 1, clochette: 1 };
  delete c.bag;
  const e = equiper(c, 'main', 'dague');
  assert.equal(e.ok, false);
  assert.match(e.raison, /pas de place pour y remettre l’épée longue/);
  assert.equal(c.equipment.main.id, 'epee_longue');
  assert.equal(c.inventory.dague, 1, 'la dague est restée dans le sac');
  assert.equal(c.inventory.epee_longue, undefined);
});

test('l’équipement porté pèse (encombrement)', () => {
  const c = buildCharacter(guerrier);
  const nu = { ...c, equipment: {} };
  assert.equal(poids(c) - poids(nu), 55 + 6 + 3, 'cotte, bouclier, épée (l’arc est dans le sac)');
  assert.ok(encombrement(c).poids > encombrement(nu).poids);
});

// ------------------------------------------------------------------ reprise
test('reprise d’un ancien personnage : le kit de sa classe, des statistiques identiques', () => {
  for (const inp of [guerrier, clerc, magicien]) {
    const c = ancien(inp);
    const avant = statsAvant(c);
    const s0 = deriveStats(c); // même sans reprise (aperçu de création), le kit de la classe compte
    reprendre(c);
    const s = deriveStats(c);
    for (const x of [s0, s]) {
      assert.deepEqual({ ac: x.ac, attaque: x.weaponAttack, degats: x.weaponDmgMod, arme: x.weapon.name }, avant, `${inp.cls} : statistiques changées`);
    }
    assert.equal(s.hpMax, deriveStats(ancien(inp)).hpMax);
  }
  // Le guerrier : cotte de mailles, bouclier, épée longue ; son arc reste dans le sac (il se tient à deux mains).
  const g = ancien(guerrier);
  assert.equal(g.inventory.arc_court, 1);
  reprendre(g);
  assert.deepEqual(Object.fromEntries(Object.entries(g.equipment).map(([k, v]) => [k, v.id])),
    { torse: 'cotte_mailles', secondaire: 'bouclier', main: 'epee_longue' });
  assert.equal(g.inventory.arc_court, 1, 'l’arc attend dans le sac');
  assert.ok(!barChoices('guerrier', g).includes('tir_arc'), 'pas de tir sans l’arc en main');
  // Une reprise de plus ne change rien.
  const copie = JSON.stringify(g);
  reprendre(g);
  assert.equal(JSON.stringify(g), copie);
});

test('reprise : un équipement abîmé est remis en ordre, ce qui ne se porte pas retourne au sac', () => {
  const c = buildCharacter(magicien);
  c.equipment = { torse: { id: 'cotte_mailles' }, main: { id: 'inconnu_xyz' }, bottes: { id: 'potion_soins' }, nimporte: { id: 'robe' }, cou: 'chapelet' };
  const rendus = reprendre(c);
  assert.deepEqual(rendus.sort(), ['cotte_mailles', 'potion_soins']);
  assert.deepEqual(c.equipment, {});
  assert.equal(c.inventory.cotte_mailles, 1);
});

// ------------------------------------------------------------------ serveur
function setup(inp = guerrier, seed = 3) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(seed), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(inp), (m) => msgs.push(m));
  return { zone, msgs, p };
}

test('serveur : « equip » et « unequip » validés, statistiques recalculées, refus expliqués', () => {
  const { zone, msgs, p } = setup();
  ajouter(p.char, 'armure_cuir', 1);
  ajouter(p.char, 'arc_long', 1);
  zone.handle(p, { t: 'equip', item: 'armure_cuir', slot: 'main' });
  assert.match(logs(msgs).at(-1), /s’enfile sur le torse, pas/);
  assert.equal(p.char.equipment.main.id, 'epee_longue', 'rien n’a changé');
  zone.handle(p, { t: 'equip', item: 'chemise_mailles', slot: 'torse' });
  assert.match(logs(msgs).at(-1), /n’est plus dans votre sac/);
  // Équiper l'armure de cuir à sa place naturelle (double-clic : pas d'emplacement donné).
  zone.handle(p, { t: 'equip', item: 'armure_cuir' });
  assert.equal(p.char.equipment.torse.id, 'armure_cuir');
  assert.equal(p.stats.ac, 11 + 2 + 2);
  const self = msgs.filter((m) => m.t === 'self').at(-1);
  assert.equal(self.stats.ac, 15, 'la fiche envoyée suit');
  assert.equal(self.char.equipment.torse.id, 'armure_cuir');
  assert.match(logs(msgs).at(-1), /Vous enfilez l’armure de cuir, et rangez la cotte de mailles dans votre sac/);
  // Retirer le bouclier vers une case précise du sac.
  zone.handle(p, { t: 'unequip', slot: 'secondaire', at: { x: 8, y: 4 } });
  assert.equal(p.char.equipment.secondaire, undefined);
  assert.equal(p.stats.ac, 13);
  assert.deepEqual(p.char.bag.items.filter((e) => e.id === 'bouclier').map((e) => [e.x, e.y]), [[8, 4]], 'à la case visée');
  // L'arc long remplace l'arc court : « Tir à l'arc » tire avec lui.
  zone.handle(p, { t: 'equip', item: 'arc_long', slot: 'distance' });
  assert.equal(p.char.equipment.distance.id, 'arc_long');
  assert.equal(p.char.inventory.arc_court, 1);
  assert.equal(zone.hasItemAbility(p, 'tir_arc'), true);
  assert.equal(zone.autoAbility({ ...p, stance: 'tir_arc' }).weapon, 'arc_long');
});

test('serveur : un magicien ne peut pas enfiler de cotte de mailles, et on ne change pas d’armure en combat', () => {
  const { zone, msgs, p } = setup(magicien);
  ajouter(p.char, 'cotte_mailles', 1);
  zone.handle(p, { t: 'equip', item: 'cotte_mailles' });
  assert.match(logs(msgs).at(-1), /jamais appris à porter une armure lourde/);
  assert.equal(p.char.equipment.torse.id, 'robe');
  const g = setup();
  ajouter(g.p.char, 'armure_cuir', 1);
  ajouter(g.p.char, 'dague', 1);
  g.zone.enterCombat(g.p);
  g.zone.handle(g.p, { t: 'equip', item: 'armure_cuir' });
  assert.match(logs(g.msgs).at(-1), /pas une armure en plein combat/);
  assert.equal(g.p.char.equipment.torse.id, 'cotte_mailles');
  g.zone.handle(g.p, { t: 'unequip', slot: 'torse' });
  assert.equal(g.p.char.equipment.torse.id, 'cotte_mailles');
  g.zone.handle(g.p, { t: 'equip', item: 'dague', slot: 'main' });
  assert.equal(g.p.char.equipment.main.id, 'dague', 'changer d’arme en combat : permis');
});

test('serveur : sans arme à distance équipée, plus de tir ; retirer l’arc arrête le tir en cours', () => {
  const { zone, msgs, p } = setup();
  const m = [...zone.monsters.values()].find((x) => x.type === 'loup');
  for (const x of zone.monsters.values()) if (x !== m) x.dead = true;
  p.x = m.x - 6; p.y = m.y; m.hp = 100;
  zone.handle(p, { t: 'equip', item: 'arc_court' });
  zone.useAbility(p, 'tir_arc', m.id);
  assert.equal(p.stance, 'tir_arc');
  zone.handle(p, { t: 'unequip', slot: 'distance' });
  assert.equal(p.stance, null);
  assert.equal(p.char.inventory.arc_court, 1, 'l’arc est dans le sac');
  p.cooldown = 0;
  const n = msgs.filter((x) => x.t === 'fx').length;
  zone.useAbility(p, 'tir_arc', m.id);
  assert.equal(msgs.filter((x) => x.t === 'fx').length, n, 'un arc dans le sac ne tire pas');
});

test('serveur : deux dagues, deux coups par attaque', () => {
  const { zone, msgs, p } = setup();
  p.char.equipment = { main: { id: 'dague' }, secondaire: { id: 'dague' } };
  zone.equipmentChanged(p);
  const m = [...zone.monsters.values()].find((x) => x.type === 'loup');
  m.hp = 1000; m.hpMax = 1000;
  zone.performAttack(p, m, { kind: 'weapon' });
  const coups = logs(msgs).concat(msgs.filter((x) => x.t === 'fx').map((x) => x.label ?? '')).filter((t) => /^Dague/.test(t));
  assert.ok(coups.some((t) => /main secondaire/.test(t)), 'la main secondaire frappe aussi');
});

test('serveur : on ne vend pas ce qu’on porte ; à la mort, l’équipement reste sur le défunt', () => {
  const { zone, p } = setup();
  const sent = [];
  p.send = (m) => sent.push(m);
  zone.sendShop(p, 'garin');
  const shop = sent.find((m) => m.t === 'shop');
  assert.equal(shop.sell.epee_longue, undefined, 'l’épée portée n’est pas proposée');
  assert.equal(shop.sell.bouclier, undefined);
  // Vendre l'épée sans l'avoir retirée : rien ne se passe.
  p.openShop = 'garin';
  const cendre = p.char.cendre;
  zone.trade(p, { shop: 'garin', item: 'epee_longue' }, false);
  assert.equal(p.char.cendre, cendre);
  assert.equal(p.char.equipment.main.id, 'epee_longue');
  // Mort lourde : le sac tombe, l'équipement porté reste.
  zone.killPlayer(p);
  const l = [...zone.loot.values()].find((x) => x.owner === p.char.name);
  assert.equal(l.items.epee_longue, undefined);
  assert.equal(l.items.cotte_mailles, undefined);
  assert.equal(p.char.equipment.torse.id, 'cotte_mailles');
});

test('serveur : un ancien personnage chargé garde ses statistiques et son arc, rangé à l’emplacement d’arme à distance', () => {
  for (const inp of [guerrier, clerc, magicien]) {
    const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 10 });
    const c = ancien(inp);
    const avant = statsAvant(c);
    const p = zone.addPlayer(c, () => {});
    assert.deepEqual({ ac: p.stats.ac, attaque: p.stats.weaponAttack, degats: p.stats.weaponDmgMod, arme: p.stats.weapon.name }, avant, inp.cls);
    assert.ok(p.char.equipment.torse, `${inp.cls} : une tenue`);
  }
});

// ------------------------------------------------------------------ sauvegarde, export, import
test('import : l’équipement est vérifié, un ancien personnage reçoit son kit', () => {
  const c = buildCharacter(guerrier);
  c.equipment.anneau1 = { id: 'anneau_fer' };
  c.equipment.torse = { id: 'armure_cuir' };
  c.inventory.cotte_mailles = 1;
  const exp = JSON.parse(JSON.stringify(c)); // sauvegarde, export : un simple JSON
  const r = validateImport(exp);
  assert.ok(r.ok, r.errors?.join(' '));
  assert.equal(r.char.equipment.torse.id, 'armure_cuir');
  assert.equal(r.char.equipment.anneau1.id, 'anneau_fer');
  assert.equal(r.char.inventory.cotte_mailles, 1);
  assert.equal(deriveStats(r.char).ac, 11 + 2 + 2);
  // Un magicien en cotte de mailles, une arme à la place d'une armure : refusés.
  const m = buildCharacter(magicien);
  m.equipment.torse = { id: 'cotte_mailles' };
  const rm = validateImport(JSON.parse(JSON.stringify(m)));
  assert.equal(rm.ok, false);
  assert.match(rm.errors.join(' '), /Équipement impossible : Cotte de mailles/);
  const bad = buildCharacter(guerrier);
  bad.equipment.torse = { id: 'epee_longue' };
  assert.equal(validateImport(JSON.parse(JSON.stringify(bad))).ok, false);
  assert.equal(validateImport({ ...JSON.parse(JSON.stringify(c)), equipment: [1, 2] }).ok, false);
  // Un objet inconnu de cette version est oublié, sans refus.
  const futur = JSON.parse(JSON.stringify(c));
  futur.equipment.cou = { id: 'amulette_du_futur' };
  assert.ok(validateImport(futur).ok);
  // Un ancien export, sans équipement : le kit de la classe, son arc reste dans le sac.
  const vieux = JSON.parse(JSON.stringify(ancien(guerrier)));
  const rv = validateImport(vieux);
  assert.ok(rv.ok);
  assert.equal(rv.char.equipment.torse.id, 'cotte_mailles');
  assert.equal(rv.char.equipment.distance, undefined);
  assert.equal(rv.char.inventory.arc_court, 1);
  assert.equal(deriveStats(rv.char).ac, statsAvant(ancien(guerrier)).ac);
});

test('emplacementsPossibles : où surligner le mannequin pendant qu’on déplace un objet', () => {
  const c = buildCharacter(guerrier);
  const p = emplacementsPossibles(c, 'anneau_fer');
  assert.deepEqual(ORDRE_OK(p), ['anneau1', 'anneau2']);
  assert.equal(p.torse, 'loin');
  // Une armure lourde : le torse seulement, et refusé à un magicien sans formation (genre bon, règles contre).
  assert.deepEqual(ORDRE_OK(emplacementsPossibles(c, 'cotte_mailles')), ['torse']);
  const m = emplacementsPossibles(buildCharacter(magicien), 'cotte_mailles');
  assert.equal(m.torse, 'refus');
  assert.deepEqual(ORDRE_OK(m), []);
  assert.equal(m.main, 'loin');
  // Une arme à distance n'a qu'un emplacement ; une potion ne se porte pas.
  assert.deepEqual(ORDRE_OK(emplacementsPossibles(c, 'arc_court')), ['distance'], 'l’arc : en échange de l’épée et du bouclier');
  assert.equal(emplacementsPossibles(c, 'potion_soins'), null);
  // Tout accord avec refusEchange : 'ok' exactement quand il ne refuse rien, échange des armes compris.
  for (const id of ['epee_longue', 'bouclier', 'anneau_fer', 'arc_long']) {
    const q = emplacementsPossibles(c, id);
    for (const s of Object.keys(EMPLACEMENTS)) assert.equal(q[s] === 'ok', refusEchange(c, s, id) === null && q[s] !== 'loin');
  }
});
const ORDRE_OK = (p) => Object.keys(p).filter((s) => p[s] === 'ok');

// ------------------------------------------------------------------ l'arc se tient à deux mains
test('arc à deux mains : ni arme ni bouclier avec lui, et réciproquement', () => {
  const c = buildCharacter(guerrier);
  assert.equal(c.equipment.distance, undefined, 'le kit ne met plus l’arc avec l’épée et le bouclier');
  assert.equal(c.inventory.arc_court, 1, 'il est dans le sac de départ');
  assert.match(refusEquiper(c, 'distance', 'arc_court'), /^L’arc court se tient à deux mains : rangez d’abord l’épée longue et le bouclier\.$/);
  assert.match(refusEquiper({ ...c, equipment: { main: { id: 'dague' } } }, 'distance', 'arbalete_legere'), /^L’arbalète légère se tient à deux mains : rangez d’abord la dague\.$/);
  const archer = { ...c, equipment: { torse: { id: 'cotte_mailles' }, distance: { id: 'arc_long' } } };
  assert.match(refusEquiper(archer, 'main', 'epee_longue'), /^L’arc long vous prend les deux mains : rangez-le d’abord\.$/);
  assert.match(refusEquiper(archer, 'secondaire', 'bouclier'), /deux mains/);
  assert.match(refusEquiper({ ...c, equipment: { distance: { id: 'arbalete_legere' } } }, 'main', 'dague'), /rangez-la d’abord/);
  // Les autres emplacements ne sont pas concernés.
  assert.equal(refusEquiper(archer, 'tete', 'chaperon'), null);
  assert.equal(refusEquiper({ ...c, equipment: {} }, 'distance', 'arc_court'), null);
  // L'échange : ce qu'il faudrait ranger, et seulement ce conflit-là.
  assert.deepEqual(echange(c, 'distance', 'arc_court'), { vider: ['main', 'secondaire'], raison: null });
  assert.deepEqual(echange(archer, 'main', 'epee_longue'), { vider: ['distance'], raison: null });
  assert.deepEqual(echange(archer, 'secondaire', 'bouclier'), { vider: ['distance'], raison: null });
  // Une dague en main secondaire avec l'arc : l'arc rangé, il faudrait encore une arme légère en main principale.
  assert.match(echange(archer, 'secondaire', 'dague').raison, /aussi une arme légère dans la main principale/);
  assert.match(refusEchange(buildCharacter(magicien), 'secondaire', 'bouclier'), /bouclier/, 'la formation reste un refus');
});

test('arme à distance à une main (à venir) : une arme légère ou rien dans l’autre main', () => {
  WEAPONS.arbalete_poing_test = { name: 'Arbalète de poing', cat: 'guerre', dice: [1, 6], dmgType: 'perforant', range: 6, long: 12,
    props: ['munitions', 'chargement', 'legere'], ranged: true, famille: 'arbalete', proj: 'carreau' };
  ITEMS.arbalete_poing_test = { name: 'Arbalète de poing', weapon: 'arbalete_poing_test', desc: '' };
  try {
    const c = buildCharacter(guerrier);
    const avec = (eq) => ({ ...c, equipment: eq });
    assert.equal(refusEquiper(avec({}), 'distance', 'arbalete_poing_test'), null);
    assert.equal(refusEquiper(avec({ main: { id: 'dague' } }), 'distance', 'arbalete_poing_test'), null, 'avec une dague');
    assert.match(refusEquiper(avec({ main: { id: 'epee_longue' } }), 'distance', 'arbalete_poing_test'), /seule|légère/);
    assert.match(refusEquiper(avec({ secondaire: { id: 'bouclier' } }), 'distance', 'arbalete_poing_test'), /main secondaire/);
    const tireur = avec({ distance: { id: 'arbalete_poing_test' } });
    assert.equal(refusEquiper(tireur, 'main', 'dague'), null);
    assert.match(refusEquiper(tireur, 'main', 'epee_longue'), /seule une arme légère/);
    assert.match(refusEquiper(tireur, 'secondaire', 'bouclier'), /tient déjà votre main secondaire/);
    // Échange : l'épée et le bouclier rangés pour elle ; une dague en main principale, elle, reste.
    assert.deepEqual(echange(c, 'distance', 'arbalete_poing_test').vider, ['secondaire', 'main']);
    assert.deepEqual(echange(avec({ main: { id: 'dague' }, secondaire: { id: 'dague' } }), 'distance', 'arbalete_poing_test').vider, ['secondaire']);
  } finally { delete WEAPONS.arbalete_poing_test; delete ITEMS.arbalete_poing_test; }
});

test('échange automatique : prendre l’arc range l’épée et le bouclier, et l’inverse', () => {
  const c = buildCharacter(guerrier);
  const lb = poids(c);
  const r = equiper(c, 'distance', 'arc_court');
  assert.ok(r.ok, r.raison);
  assert.deepEqual(r.ranges, ['epee_longue', 'bouclier']);
  assert.deepEqual(Object.keys(c.equipment).sort(), ['distance', 'torse']);
  assert.equal(c.inventory.epee_longue, 1);
  assert.equal(c.inventory.bouclier, 1);
  assert.equal(c.inventory.arc_court, undefined);
  assert.equal(poids(c), lb);
  assert.equal(phraseEquipement('distance', 'arc_court', r.avant, r.ranges), 'Vous rangez l’épée longue et le bouclier dans votre sac, et prenez l’arc court en main.');
  // Reprendre l'épée : l'arc retourne au sac ; le bouclier ensuite, sans rien déranger.
  const e = equiper(c, 'main', 'epee_longue');
  assert.ok(e.ok);
  assert.deepEqual(e.ranges, ['arc_court']);
  assert.equal(phraseEquipement('main', 'epee_longue', e.avant, e.ranges), 'Vous rangez l’arc court dans votre sac, et prenez l’épée longue en main.');
  assert.equal(c.inventory.arc_court, 1);
  assert.deepEqual(equiper(c, 'secondaire', 'bouclier').ranges, []);
  assert.equal(deriveStats(c).ac, 18);
});

test('échange automatique refusé si le sac est plein : rien ne bouge', () => {
  const c = buildCharacter(guerrier);
  // Grille pleine : neuf arbalètes (2 × 3) et l'arc court (1 × 3) ; le trou de l'arc ne loge pas épée ET bouclier.
  c.inventory = { arbalete_legere: 9, arc_court: 1, sel: 3 };
  delete c.bag;
  reprendre(c);
  const avant = JSON.stringify({ e: c.equipment, i: c.inventory });
  const r = equiper(c, 'distance', 'arc_court');
  assert.equal(r.ok, false);
  assert.match(r.raison, /^Votre sac est plein : pas de place pour y ranger l’épée longue et le bouclier\.$/);
  assert.equal(JSON.stringify({ e: c.equipment, i: c.inventory }), avant, 'tout ou rien');
  assert.ok(disposition(c).some((x) => x.id === 'arc_court'), 'l’arc est toujours rangé dans la grille');
});

test('serveur : l’échange au double-clic, et le refus quand le sac est plein', () => {
  const { zone, msgs, p } = setup();
  zone.handle(p, { t: 'equip', item: 'arc_court' });
  assert.equal(logs(msgs).at(-1), 'Vous rangez l’épée longue et le bouclier dans votre sac, et prenez l’arc court en main.');
  assert.equal(p.char.equipment.distance.id, 'arc_court');
  assert.equal(p.stats.ac, 16);
  zone.handle(p, { t: 'equip', item: 'bouclier' });
  assert.equal(logs(msgs).at(-1), 'Vous rangez l’arc court dans votre sac, et prenez le bouclier en main.');
});

test('anciennes sauvegardes : épée, bouclier ET arc portés ensemble, l’arc retourne au sac', () => {
  const vieux = () => {
    const c = buildCharacter(guerrier);
    delete c.inventory.arc_court;
    c.equipment.distance = { id: 'arc_court' };
    return c;
  };
  // Reprise (sauvegarde locale, serveur) : les mains gardent l'épée et le bouclier.
  const c = vieux();
  assert.deepEqual(reprendre(c), ['arc_court']);
  assert.equal(c.equipment.main.id, 'epee_longue');
  assert.equal(c.equipment.secondaire.id, 'bouclier');
  assert.equal(c.equipment.distance, undefined);
  assert.equal(c.inventory.arc_court, 1);
  // Au chargement par le serveur, le joueur est prévenu.
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(vieux(), (m) => msgs.push(m));
  assert.ok(logs(msgs).some((t) => t === 'Vous ne pouvez pas tout tenir à la fois : l’arc court retourne dans votre sac.'));
  assert.equal(p.char.inventory.arc_court, 1);
  // Import en ligne : accepté, l'arc dans le sac (et non « équipement impossible »).
  const r = validateImport(JSON.parse(JSON.stringify(vieux())));
  assert.ok(r.ok, r.errors?.join(' '));
  assert.equal(r.char.equipment.distance, undefined);
  assert.equal(r.char.inventory.arc_court, 1);
  // separerArmes ne touche pas un équipement cohérent.
  const eq = { distance: { id: 'arc_court' }, torse: { id: 'robe' } };
  assert.equal(separerArmes(eq), null);
  assert.equal(eq.distance.id, 'arc_court');
});
