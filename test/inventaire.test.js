// Inventaire en grille avec poids (shared/inventaire.js) : la grille à la Diablo, l'encombrement à la Baldur's Gate.
// char.inventory reste la source des quantités ; char.bag dit où chaque pile est rangée, et se répare tout seul.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { SHOPS, buyPrice } from '../shared/commerce.js';
import {
  GABARITS, SAC_H, SAC_L, ajouter, besace, capacite, combienTient, deplacer, dims, disposition, encombrement, enBesace,
  gabarit, poids, premierePlace, resteAPorter, ranger, refusAjout, retirer, trier,
} from '../shared/inventaire.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const perso = (inventory = {}, cendre = 0, force = 10) => ({ inventory: { ...inventory }, cendre, scores: { for: force } });
// Charge le personnage de cottes de mailles (55 lb) jusqu'à dépasser `lb` (le poids ne regarde pas la grille).
function chargerAuDela(char, lb) {
  while (poids(char) <= lb) char.inventory.cotte_mailles = (char.inventory.cotte_mailles ?? 0) + 1;
}
// Toutes les cases occupées, et aucune deux fois.
function sansChevauchement(items) {
  const vu = new Set();
  for (const e of items) {
    const { w, h } = dims(e);
    for (let y = e.y; y < e.y + h; y++) {
      for (let x = e.x; x < e.x + w; x++) {
        assert.ok(x >= 0 && y >= 0 && x < SAC_L && y < SAC_H, `${e.id} déborde`);
        assert.ok(!vu.has(`${x},${y}`), `${e.id} chevauche une autre pile en ${x},${y}`);
        vu.add(`${x},${y}`);
      }
    }
  }
  return vu.size;
}
const total = (items, id) => items.filter((e) => e.id === id).reduce((s, e) => s + e.n, 0);

// ------------------------------------------------------------------ modèle
test('chaque objet des règles a un gabarit : taille, poids, pile ; les écrits vont dans la besace', () => {
  for (const id of Object.keys(ITEMS)) assert.ok(GABARITS[id], `gabarit manquant : ${id}`);
  assert.deepEqual([gabarit('potion_soins').w, gabarit('potion_soins').h, gabarit('potion_soins').lb], [1, 1, 0.5]);
  assert.deepEqual([gabarit('arc_court').w, gabarit('arc_court').h], [1, 3]);
  assert.deepEqual([gabarit('arbalete_legere').w, gabarit('arbalete_legere').h], [2, 3]);
  assert.deepEqual([gabarit('tablier_aubin').w, gabarit('tablier_aubin').h], [2, 2]);
  for (const id of ['lettre_regent', 'demi_denier', 'lettre_miroir', 'meche_cousue', 'carnet_anselme']) assert.ok(enBesace(id), id);
  assert.ok(!enBesace('tablier_aubin'), 'le tablier est encombrant : il va dans le sac');
  assert.ok(enBesace('registre_reveil'), 'un fragment de lore inconnu des règles : dans la besace');
});

test('placement automatique : colonne par colonne, et rotation seulement si l’objet ne tient pas debout', () => {
  assert.deepEqual(premierePlace([], 'potion_soins'), { x: 0, y: 0, rot: false });
  // Grille remplie de potions sauf les deux dernières rangées de toutes les colonnes : l'arc (1×3) ne tient que couché.
  const items = [];
  for (let x = 0; x < SAC_L; x++) for (let y = 0; y < SAC_H - 2; y++) items.push({ id: 'dent_loup', n: 1, x, y, rot: false });
  assert.deepEqual(premierePlace(items, 'arc_court'), { x: 0, y: SAC_H - 2, rot: true });
  // Plus de place du tout pour une arbalète (2×3), même tournée.
  for (let x = 0; x < SAC_L; x++) items.push({ id: 'dent_loup', n: 1, x, y: SAC_H - 2, rot: false });
  assert.equal(premierePlace(items, 'arbalete_legere'), null);
});

test('piles : on complète la pile existante, puis on en commence une autre', () => {
  const c = perso();
  assert.equal(ajouter(c, 'potion_soins', 3), 3);
  assert.equal(ajouter(c, 'potion_soins', 4), 4);
  assert.equal(c.inventory.potion_soins, 7);
  const piles = c.bag.items.filter((e) => e.id === 'potion_soins').map((e) => e.n);
  assert.deepEqual(piles, [5, 2], 'pile de 5 au plus');
  // Retirer depuis une pile désignée (la vente d'une case précise).
  retirer(c, 'potion_soins', 1, 0);
  assert.deepEqual(c.bag.items.filter((e) => e.id === 'potion_soins').map((e) => e.n), [4, 2]);
  retirer(c, 'potion_soins', 6);
  assert.equal(c.inventory.potion_soins, undefined);
  assert.equal(c.bag.items.length, 0);
});

test('déplacer refuse une pile qui n’est plus celle désignée (sac changé entre la prise et le dépôt)', () => {
  const c = perso({ arc_court: 1, potion_soins: 2 });
  ranger(c);
  const arc = c.bag.items.findIndex((e) => e.id === 'arc_court');
  const avant = JSON.stringify(c.bag.items);
  // L'arc a bougé de rang : l'index désigne maintenant les potions, l'id ne correspond plus.
  const r = deplacer(c, 1 - arc, 9, 0, false, 'arc_court');
  assert.equal(r.ok, false);
  assert.equal(JSON.stringify(c.bag.items), avant, 'rien n’a bougé');
  assert.equal(deplacer(c, arc, 9, 0, false, 'arc_court').ok, true, 'le bon id passe');
  assert.equal(deplacer(c, arc, 8, 0, false).ok, true, 'sans id (vieux client) : comportement d’avant');
});

test('déplacer, tourner, fondre deux piles ; refus si la place est prise ou hors du sac', () => {
  const c = perso({ arc_court: 1, potion_soins: 7 });
  ranger(c);
  const arc = c.bag.items.findIndex((e) => e.id === 'arc_court');
  assert.ok(deplacer(c, arc, 4, 5, true).ok, 'l’arc couché sur la dernière rangée');
  assert.deepEqual(dims(c.bag.items[arc]), { w: 3, h: 1 });
  assert.equal(deplacer(c, arc, 8, 5, true).ok, false, 'déborde à droite');
  const [a, b] = c.bag.items.map((e, i) => [e, i]).filter(([e]) => e.id === 'potion_soins').map(([, i]) => i);
  assert.equal(deplacer(c, b, 4, 5).ok, false, 'case prise par l’arc');
  // Poser la pile de 2 sur la pile de 5 : déjà pleine, refus ; sur une pile de 3, elles se fondent.
  assert.equal(deplacer(c, b, c.bag.items[a].x, c.bag.items[a].y).ok, false);
  retirer(c, 'potion_soins', 2, a);
  const pa = c.bag.items.findIndex((e) => e.id === 'potion_soins' && e.n === 3);
  const pb = c.bag.items.findIndex((e) => e.id === 'potion_soins' && e.n === 2);
  assert.ok(deplacer(c, pb, c.bag.items[pa].x, c.bag.items[pa].y).ok);
  assert.deepEqual(c.bag.items.filter((e) => e.id === 'potion_soins').map((e) => e.n), [5]);
  sansChevauchement(c.bag.items);
});

test('« Ranger » : les grands objets d’abord, piles regroupées, rien de perdu', () => {
  const c = perso({ potion_soins: 4, arc_court: 1, arbalete_legere: 1, tablier_aubin: 1, sel: 3 });
  c.bag = { items: [
    { id: 'potion_soins', n: 1, x: 9, y: 5, rot: false }, { id: 'potion_soins', n: 3, x: 0, y: 0, rot: false },
    { id: 'arc_court', n: 1, x: 5, y: 2, rot: true },
  ] };
  assert.ok(trier(c));
  sansChevauchement(c.bag.items);
  assert.equal(c.bag.items[0].id, 'arbalete_legere');
  assert.deepEqual([c.bag.items[0].x, c.bag.items[0].y], [0, 0]);
  assert.deepEqual(c.bag.items.filter((e) => e.id === 'potion_soins').map((e) => e.n), [4], 'une seule pile');
  for (const [id, n] of Object.entries(c.inventory)) assert.equal(total(c.bag.items, id), n, id);
});

test('réparer une disposition incohérente : chevauchements, débordements, quantités fausses, déchets', () => {
  const c = perso({ potion_soins: 3, arc_court: 1, sel: 2, lettre_regent: 1 });
  c.bag = { items: [
    { id: 'potion_soins', n: 9, x: 0, y: 0, rot: false },   // plus que la pile, plus que possédé
    { id: 'arc_court', n: 1, x: 0, y: 0, rot: false },      // chevauche la potion
    { id: 'sel', n: 1, x: 12, y: 0, rot: false },           // hors du sac
    { id: 'chandelle', n: 2, x: 3, y: 3, rot: false },      // plus possédée
    { id: 'lettre_regent', n: 1, x: 4, y: 0, rot: false },  // un écrit : sa place est dans la besace
    null, 'n’importe quoi', { id: 'objet_inconnu', n: 1, x: 1, y: 1 },
  ] };
  const reste = ranger(c);
  assert.deepEqual(reste, {});
  sansChevauchement(c.bag.items);
  assert.equal(total(c.bag.items, 'potion_soins'), 3);
  assert.equal(total(c.bag.items, 'arc_court'), 1, 'l’arc est rangé ailleurs');
  assert.equal(total(c.bag.items, 'sel'), 2);
  assert.equal(total(c.bag.items, 'chandelle'), 0);
  assert.equal(total(c.bag.items, 'lettre_regent'), 0);
  assert.deepEqual(besace(c), { lettre_regent: 1 });
  // Une disposition juste ne bouge plus.
  const avant = JSON.stringify(c.bag);
  ranger(c);
  assert.equal(JSON.stringify(c.bag), avant);
  // Trop d'objets pour la grille : ce qui ne tient pas est rendu à l'appelant.
  const plein = perso({ arbalete_legere: 12 });
  assert.deepEqual(ranger(plein), { arbalete_legere: 2 }, '10 arbalètes de 2×3 dans 10×6');
});

test('reprise d’un ancien personnage : sans disposition, son sac est rangé tout seul', () => {
  const c = buildCharacter(input);
  delete c.bag;
  c.inventory = { ...c.inventory, potion_soins: 6, carnet_anselme: 1, dent_loup: 3, arc_court: 1 };
  const items = disposition(c);
  assert.equal(c.bag, undefined, 'disposition() ne modifie pas le personnage (affichage)');
  sansChevauchement(items);
  assert.equal(total(items, 'potion_soins'), 6);
  assert.equal(total(items, 'arc_court'), 1);
  assert.equal(total(items, 'epee_longue'), 0, 'l’équipement porté n’est pas dans la grille');
  assert.equal(total(items, 'carnet_anselme'), 0, 'le carnet va dans la besace');
});

// ------------------------------------------------------------------ poids
test('poids : capacité = Force × 15 lb ; la besace et la cendre ne pèsent rien', () => {
  const c = perso({ potion_soins: 4, arbalete_legere: 1, lettre_regent: 1 }, 100000, 12);
  assert.equal(capacite(c), 180);
  assert.equal(poids(c), 4 * 0.5 + 5);
  assert.equal(resteAPorter(c), 180 - 7);
});

test('seuils d’encombrement : léger, encombré au-delà du tiers, lourdement encombré au-delà des deux tiers', () => {
  const c = perso({}, 0, 10); // 150 lb : seuils à 50 et 100
  assert.equal(encombrement(c).etat, 'leger');
  c.inventory.potion_soins = 100; // 50 lb : pile au seuil, encore léger
  assert.equal(encombrement(c).etat, 'leger');
  c.inventory.potion_soins += 1;
  const e1 = encombrement(c);
  assert.equal(e1.etat, 'encombre');
  assert.ok(e1.vitesse < 1 && !e1.desavantage);
  c.inventory.potion_soins = 202;
  const e2 = encombrement(c);
  assert.equal(e2.etat, 'lourd');
  assert.ok(e2.vitesse < e1.vitesse && e2.desavantage);
  c.inventory.potion_soins = 302;
  assert.equal(encombrement(c).etat, 'surcharge');
});

test('refus : sac plein ou trop lourd, avec un message clair', () => {
  const plein = perso({ arbalete_legere: 10 }, 0, 20);
  assert.equal(combienTient(plein, 'potion_soins', 3), 0);
  assert.match(refusAjout(plein, 'potion_soins'), /sac est plein/);
  assert.equal(refusAjout(plein, 'lettre_miroir'), null, 'la besace accueille toujours les écrits');
  const lourd = perso({ cotte_mailles: 2, chemise_mailles: 1, armure_cuir: 1, arbalete_legere: 1, potion_soins: 2 }, 0, 10); // 146 lb sur 150
  assert.equal(combienTient(lourd, 'potion_soins', 20), 8, '4 lb de marge : 8 potions');
  assert.match(refusAjout(lourd, 'arbalete_legere'), /Trop lourd/);
});

// ------------------------------------------------------------------ serveur
function setup() {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(9), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  return { zone, msgs, p };
}
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);

// Distance parcourue en une seconde au clavier, sur une route dégagée.
function vitesse(zone, p) {
  zone.weather.effects.speed = 1;
  const x0 = p.x;
  p.dir = { x: 1, y: 0 };
  for (let i = 0; i < 10; i++) zone.tickPlayer(p, 0.1);
  p.dir = null;
  const d = p.x - x0;
  p.x = x0;
  return d;
}

test('serveur : la fiche envoyée porte une disposition réparée, et la vitesse suit l’encombrement', () => {
  const { zone, msgs, p } = setup();
  const self = msgs.filter((m) => m.t === 'self').at(-1);
  assert.ok(Array.isArray(self.char.bag.items) && self.char.bag.items.some((e) => e.id === 'potion_soins'));
  // Une route droite et libre devant le joueur.
  const y = world.respawn.y;
  let x = Math.floor(world.respawn.x);
  while (![0, 1, 2, 3, 4, 5].every((k) => zone.pworld.walkable(x + k, Math.floor(y)) && zone.pworld.walkable(x + k, Math.floor(y + 0.4)) && zone.pworld.walkable(x + k, Math.floor(y - 0.4)))) x++;
  p.x = x + 0.5; p.y = Math.floor(y) + 0.5;
  const v0 = vitesse(zone, p);
  const cap = capacite(p.char);
  chargerAuDela(p.char, cap / 3);
  assert.ok(poids(p.char) <= (cap * 2) / 3);
  const v1 = vitesse(zone, p);
  chargerAuDela(p.char, (cap * 2) / 3);
  assert.ok(poids(p.char) <= cap);
  const v2 = vitesse(zone, p);
  assert.ok(v0 > 3.5, `léger : ${v0}`);
  assert.ok(Math.abs(v1 - (v0 * 2) / 3) < 0.25, `encombré : ${v1} contre ${v0}`);
  assert.ok(Math.abs(v2 - v0 / 3) < 0.25, `lourdement encombré : ${v2}`);
});

test('serveur : lourdement encombré, les attaques d’arme sont désavantagées', () => {
  const { zone, msgs, p } = setup();
  const m = [...zone.monsters.values()].find((x) => x.type === 'gobelin');
  p.x = m.x + 1; p.y = m.y;
  chargerAuDela(p.char, (capacite(p.char) * 2) / 3);
  zone.performAttack(p, m, zone.autoAbility(p));
  assert.ok(msgs.some((x) => x.t === 'fx' && /encombré/.test(x.label ?? '')), 'le journal le dit');
});

test('serveur : prendre dans une dépouille ce qui tient, refuser le reste (sac plein, trop lourd) ; la cendre vient toujours', () => {
  const { zone, msgs, p } = setup();
  const l = zone.dropLoot(p.x, p.y, 0, {}, 'Dépouille : test', null, 600, { monster: 'gobelin' });
  p.openLoot = l.id;
  // Sac plein : dix arbalètes de 2×3 dans la grille de 10×6.
  p.char.scores.for = 20;
  p.char.inventory = {}; delete p.char.bag;
  ajouter(p.char, 'arbalete_legere', 10);
  l.items = { arbalete_legere: 2, lettre_miroir: 1 };
  zone.handle(p, { t: 'take', id: l.id, item: 'tout' });
  assert.equal(p.char.inventory.arbalete_legere, 10, 'aucune place pour une onzième arbalète');
  assert.equal(p.char.inventory.lettre_miroir, 1, 'la lettre va dans la besace');
  assert.equal(l.items.arbalete_legere, 2, 'elles restent dans la dépouille');
  assert.ok(logs(msgs).some((t) => /sac est plein/.test(t)));
  // Trop lourd : un objet est refusé, mais la cendre, qui ne pèse rien, vient en entier.
  const { zone: z2, msgs: m2, p: q } = setup();
  const l2 = z2.dropLoot(q.x, q.y, 100000, { arbalete_legere: 1 }, 'Dépouille : test', null, 600, { monster: 'gobelin' });
  q.openLoot = l2.id;
  q.char.cendre = 0;
  q.char.scores.for = 3; // 45 lb : l'équipement porté suffit à surcharger
  z2.handle(q, { t: 'take', id: l2.id, item: 'cendre' });
  assert.equal(q.char.cendre, 100000);
  assert.equal(l2.cendre, 0);
  z2.handle(q, { t: 'take', id: l2.id, item: 'arbalete_legere' });
  assert.equal(q.char.inventory.arbalete_legere, undefined);
  assert.ok(logs(m2).some((t) => /Trop lourd/.test(t)));
});

test('serveur : prendre vers une case précise, puis déplacer et ranger par messages', () => {
  const { zone, p } = setup();
  const l = zone.dropLoot(p.x, p.y, 0, { arbalete_legere: 1 }, 'Dépouille : test', null, 600, { monster: 'gobelin' });
  p.openLoot = l.id;
  zone.handle(p, { t: 'take', id: l.id, item: 'arbalete_legere', at: { x: 7, y: 2, rot: true } });
  const arb = () => p.char.bag.items.find((e) => e.id === 'arbalete_legere');
  assert.deepEqual([arb().x, arb().y, arb().rot], [7, 2, true]);
  zone.handle(p, { t: 'bagMove', i: p.char.bag.items.indexOf(arb()), x: 5, y: 0, rot: false });
  assert.deepEqual([arb().x, arb().y, arb().rot], [5, 0, false]);
  zone.handle(p, { t: 'bagMove', i: p.char.bag.items.indexOf(arb()), x: 9, y: 0, rot: false });
  assert.equal(arb().x, 5, 'hors du sac : la pile ne bouge pas');
  zone.handle(p, { t: 'bagSort' });
  assert.deepEqual([p.char.bag.items[0].id, p.char.bag.items[0].x, p.char.bag.items[0].y], ['arbalete_legere', 0, 0]);
});

test('serveur : le marchand ne vend pas ce qui ne tient pas, et la cendre n’est pas prise', () => {
  const { zone, msgs, p } = setup();
  const garin = zone.npcs.npcs.get('garin');
  p.x = garin.x - 1; p.y = garin.y; p.path = [];
  zone.handle(p, { t: 'talk', id: 'n_garin', topic: 'commerce' });
  assert.equal(p.openShop, 'garin');
  p.char.inventory = {}; delete p.char.bag;
  ajouter(p.char, 'arbalete_legere', 10);
  p.char.scores.for = 20;
  p.char.cendre = 1000;
  zone.handle(p, { t: 'buy', shop: 'garin', item: 'arbalete_legere' });
  assert.equal(p.char.cendre, 1000, 'rien n’est payé');
  assert.equal(zone.shops.garin.stock.arbalete_legere, SHOPS.garin.stock.arbalete_legere);
  assert.ok(logs(msgs).some((t) => /sac est plein/.test(t)));
  // Une place libre : l'achat passe et l'objet est rangé.
  retirer(p.char, 'arbalete_legere', 1);
  zone.handle(p, { t: 'buy', shop: 'garin', item: 'arbalete_legere' });
  assert.equal(p.char.cendre, 1000 - buyPrice('arbalete_legere', 10));
  assert.equal(p.char.bag.items.filter((e) => e.id === 'arbalete_legere').length, 10);
});

test('serveur : à la mort, le sac tombe dans la dépouille, la besace et les objets de quête restent', () => {
  const { zone, p } = setup();
  p.char.inventory = { potion_soins: 3, sel: 2, carnet_anselme: 1, lettre_regent: 1, tablier_aubin: 1 };
  p.char.cendre = 20;
  zone.killPlayer(p);
  const l = [...zone.loot.values()].find((x) => x.owner === 'Aldric');
  assert.deepEqual(l.items, { potion_soins: 3, sel: 2 });
  assert.deepEqual(p.char.inventory, { carnet_anselme: 1, lettre_regent: 1, tablier_aubin: 1 });
  zone.sendSelf(p);
  assert.deepEqual(p.char.bag.items.map((e) => e.id), ['tablier_aubin'], 'la grille ne garde que le tablier');
});

test('serveur : un objet donné par l’histoire dans un sac plein est posé aux pieds du joueur', () => {
  const { zone, msgs, p } = setup();
  p.char.scores.for = 20;
  p.char.inventory = {}; delete p.char.bag;
  assert.equal(ajouter(p.char, 'dent_loup', 20 * 60), 1200, 'chaque case prise');
  zone.quests.apply(p, [{ give: 'tablier_aubin' }]);
  assert.equal(p.char.inventory.tablier_aubin, undefined);
  const tas = [...zone.loot.values()].find((x) => x.items.tablier_aubin);
  assert.ok(tas && !tas.corpse && tas.owner === 'Aldric', 'un tas à terre, réservé au joueur');
  assert.ok(logs(msgs).some((t) => /posé à vos pieds/.test(t)));
  // Le reprendre une fois de la place faite ; vide, le tas disparaît.
  retirer(p.char, 'dent_loup', 1200);
  p.openLoot = tas.id; p.x = tas.x; p.y = tas.y;
  zone.handle(p, { t: 'take', id: tas.id, item: 'tout' });
  assert.equal(p.char.inventory.tablier_aubin, 1);
  assert.ok(!zone.loot.has(tas.id));
});
