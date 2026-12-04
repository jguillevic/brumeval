// Armes à distance (arc court, arbalète légère) et sorts de zone (Mains brûlantes, Fracassement).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABILITY_DEFS, buildCharacter, weaponAttackMod, weaponStats } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { barChoices } from '../client/ui-jeu.js';

const guerrier = { name: 'Aldric', species: 'humain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'dex' } };
const magicien = { name: 'Ermengarde', species: 'elfe', cls: 'magicien', background: 'sage',
  scores: { for: 8, dex: 14, con: 13, int: 15, sag: 12, cha: 10 }, bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

// Un joueur hors de l'enceinte, à côté d'un loup ; tous les autres monstres sont écartés (morts, sans tick).
function setup(inp = guerrier, seed = 7) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(seed), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(inp), (m) => msgs.push(m));
  // L'arme à distance de départ attend dans le sac : on la prend en main (l'épée et le bouclier vont au sac).
  const tir = ['arc_court', 'arbalete_legere'].find((id) => p.char.inventory[id]);
  if (tir) zone.handle(p, { t: 'equip', item: tir });
  const all = [...zone.monsters.values()];
  const loups = all.filter((m) => m.type === 'loup');
  const m = loups[0];
  for (const x of all) if (x !== m) x.dead = true;
  p.x = m.x - 6; p.y = m.y;
  assert.equal(zone.world.inSafeZone(p.x, p.y), false);
  const extra = (dx, dy) => { const o = loups.find((x) => x.dead) ?? all.find((x) => x.dead); o.dead = false; o.hp = 100; o.prone = 0; o.x = p.x + dx; o.y = p.y + dy; return o; };
  m.hp = 100;
  return { zone, msgs, p, m, extra };
}
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);
const fxs = (msgs) => msgs.filter((m) => m.t === 'fx');

test('armes : arc et arbalète à la Dextérité, finesse à la meilleure caractéristique', () => {
  const c = buildCharacter(guerrier); // For 17, Dex 14
  assert.equal(weaponAttackMod(c).abil, 'for', 'épée longue : Force');
  assert.equal(weaponAttackMod(c, 'arc_court').abil, 'dex');
  assert.equal(weaponAttackMod(c, 'arbalete_legere').abil, 'dex');
  assert.equal(weaponAttackMod(c, 'dague').abil, 'for', 'finesse : Force quand elle est meilleure');
  const m = buildCharacter(magicien); // For 8, Dex 14
  assert.equal(weaponAttackMod(m, 'dague').abil, 'dex', 'finesse : Dextérité quand elle est meilleure');
  assert.deepEqual([weaponStats(c, 'arc_court').attack, weaponStats(c, 'arc_court').dmgMod], [2 + 2, 2]);
  // L'arme à distance se porte (shared/equipement.js) : c'est elle, et non le sac, qui donne l'action de tir.
  // Le guerrier part l'épée et le bouclier en main, l'arc court dans le sac (un arc se tient à deux mains).
  assert.ok(ABILITY_DEFS.tir_arc.famille === 'arc' && c.inventory.arc_court === 1 && !c.equipment.distance, 'arc court dans le sac');
  assert.ok(!barChoices('guerrier', c).includes('tir_arc'));
  assert.ok(barChoices('guerrier', { ...c, equipment: { distance: { id: 'arc_court' } } }).includes('tir_arc'));
  assert.ok(!barChoices('guerrier', { ...c, equipment: {} }).includes('tir_arc'), 'sans arc équipé, pas de tir');
  assert.ok(!barChoices('guerrier', { ...c, equipment: {}, inventory: { arc_court: 1 } }).includes('tir_arc'), 'un arc dans le sac ne suffit plus');
});

test('tir à l’arc : sans contact, à la Dextérité, avec un projectile', () => {
  const { zone, msgs, p, m } = setup();
  zone.useAbility(p, 'tir_arc', m.id);
  const f = fxs(msgs).at(-1);
  assert.ok(f, 'le tir part à 6 cases');
  assert.equal(f.proj, 'fleche');
  assert.equal(f.src, p.id);
  assert.match(logs(msgs).find((t) => t.startsWith('Arc court')), /\d+ \+ 4 = \d+ contre CA 12/, 'Dex +2, maîtrise +2');
  assert.ok(Math.abs(p.x - (m.x - 6)) < 1e-9, 'le tireur n’a pas bougé');
  assert.equal(p.stance, 'tir_arc');
  // Il continue de tirer de loin (l'attaque automatique devient le tir), sans marcher vers la cible.
  p.cooldown = 0; m.hp = 100;
  const before = { x: p.x, y: p.y };
  zone.tickPlayer(p, 0.1);
  assert.deepEqual({ x: p.x, y: p.y }, before);
  assert.equal(fxs(msgs).at(-1).proj, 'fleche');
  // Un clic sur l'ennemi reprend l'attaque de la classe : l'arc tenant les deux mains, c'est encore le tir.
  zone.handle(p, { t: 'target', id: m.id });
  assert.equal(p.stance, null);
  assert.equal(zone.autoAbility(p).id, 'tir_arc');
  // « Attaque » de la barre tire aussi, plutôt qu'un coup de poing.
  p.cooldown = 0; m.hp = 100;
  const n = fxs(msgs).length;
  zone.useAbility(p, 'arme', m.id);
  assert.equal(fxs(msgs).length, n + 1);
  assert.equal(fxs(msgs).at(-1).proj, 'fleche');
  // L'épée reprise en main (l'arc retourne au sac) : retour au corps à corps.
  zone.handle(p, { t: 'equip', item: 'epee_longue' });
  assert.equal(p.char.equipment.main.id, 'epee_longue');
  assert.equal(p.char.equipment.distance, undefined);
  assert.equal(p.char.inventory.arc_court, 1);
  assert.equal(zone.autoAbility(p).id, 'arme');
});

test('tir à l’arc : portée normale, longue portée désavantagée, hors de portée refusé', () => {
  const { zone, msgs, p, m } = setup();
  p.x = m.x - 13;
  zone.useAbility(p, 'tir_arc', m.id);
  assert.match(logs(msgs).find((t) => t.startsWith('Arc court')), /longue portée/);
  p.x = m.x - 20; p.cooldown = 0;
  const n = fxs(msgs).length;
  zone.useAbility(p, 'tir_arc', m.id);
  assert.equal(fxs(msgs).length, n, 'pas de tir au-delà de la longue portée');
  assert.match(logs(msgs).at(-1), /hors de portée/);
  // Sans arc équipé, l'action n'existe pas.
  delete p.char.equipment.distance; p.x = m.x - 5; p.cooldown = 0;
  zone.useAbility(p, 'tir_arc', m.id);
  assert.equal(fxs(msgs).length, n);
});

test('tir au contact d’un ennemi : désavantage', () => {
  const { zone, msgs, p, m, extra } = setup();
  assert.equal(zone.enemyAdjacent(p), false);
  extra(1, 0);
  assert.equal(zone.enemyAdjacent(p), true);
  zone.useAbility(p, 'tir_arc', m.id);
  assert.match(logs(msgs).find((t) => t.startsWith('Arc court')), /au contact/);
});

test('arbalète légère : carreau, ralentit la cible', () => {
  const clerc = { ...guerrier, name: 'Ysolde', cls: 'clerc', background: 'acolyte', bonus: { mode: 'deux', plus2: 'sag', plus1: 'dex' } };
  for (let seed = 1; seed < 40; seed++) {
    const { zone, msgs, p, m } = setup(clerc, seed);
    zone.useAbility(p, 'tir_arbalete', m.id);
    const f = fxs(msgs).at(-1);
    assert.equal(f.proj, 'carreau');
    if (f.kind === 'miss') continue;
    assert.ok(m.slowedUntil > zone.time);
    return;
  }
  assert.fail('aucun carreau n’a touché');
});

test('Fracassement : un cercle au sol touche plusieurs monstres, pas ceux d’à côté', () => {
  const { zone, msgs, p, m, extra } = setup(magicien);
  p.char.level = 3; // sort du 2e niveau : niveau 3 de personnage (SRD 5.2.1)
  m.x = p.x + 5; m.y = p.y;
  const a = extra(5.8, 1), b = extra(4.2, -1.2), loin = extra(5, 4);
  const slots = p.char.resources.slots;
  zone.handle(p, { t: 'ability', key: 'fracassement', x: p.x + 5, y: p.y });
  assert.equal(p.char.resources.slots, slots - 2, 'sort du 2e niveau : deux emplacements');
  for (const x of [m, a, b]) assert.ok(x.hp < 100, 'touché');
  assert.equal(loin.hp, 100, 'hors du cercle');
  assert.equal(fxs(msgs).filter((f) => f.aoe).length, 3);
  assert.ok(msgs.some((x) => x.t === 'zone' && x.shape === 'circle' && x.fx === 'tonnerre'));
  // Trop loin du lanceur : refusé, rien de dépensé.
  p.cooldown = 0; p.char.resources.slots = 4;
  zone.handle(p, { t: 'ability', key: 'fracassement', x: p.x + 20, y: p.y });
  assert.equal(p.char.resources.slots, 4);
});

test('sorts de zone : jet de sauvegarde réussi = moitié des dégâts', () => {
  for (let seed = 1; seed < 20; seed++) {
    const { zone, msgs, p, m, extra } = setup(magicien, seed);
    p.char.level = 3;
    m.x = p.x + 5; m.y = p.y;
    const b = extra(5, 0.5);
    m.def = { ...m.def, saves: { con: -30 } };  // rate toujours
    b.def = { ...b.def, saves: { con: 60 } };   // réussit toujours
    zone.useAbility(p, 'fracassement', null, { x: p.x + 5, y: p.y });
    const dm = fxs(msgs).find((f) => f.dst === m.id), db = fxs(msgs).find((f) => f.dst === b.id);
    assert.match(dm.label, /raté/);
    assert.match(db.label, /réussi, moitié/);
    if (dm.amount < 2) continue; // trop peu pour comparer
    assert.equal(db.amount, Math.floor(dm.amount / 2));
    assert.equal(100 - b.hp, db.amount);
    return;
  }
  assert.fail('aucun tirage utilisable');
});

test('Mains brûlantes : cône devant le magicien, pas derrière', () => {
  const { zone, msgs, p, m, extra } = setup(magicien);
  m.x = p.x + 2; m.y = p.y + 0.3;              // devant, dans le cône
  const cote = extra(1.5, 1.4);                // trop sur le côté
  const derriere = extra(-1.5, 0);             // derrière
  const loin = extra(4.5, 0);                  // au-delà des 3 cases
  zone.handle(p, { t: 'ability', key: 'mains_brulantes', x: p.x + 10, y: p.y });
  assert.ok(m.hp < 100, 'devant : touché');
  for (const x of [cote, derriere, loin]) assert.equal(x.hp, 100);
  const z = msgs.find((x) => x.t === 'zone');
  assert.equal(z.shape, 'cone');
  assert.ok(Math.abs(z.tx - (p.x + 3)) < 0.01, 'le cône s’arrête à 3 cases');
  assert.match(logs(msgs).find((t) => t.startsWith('Mains brûlantes')), /JS \d+ contre DD 13/);
});

test('Fracassement : réservé au niveau 3, refusé avant sans rien dépenser', () => {
  const { zone, msgs, p, m } = setup(magicien);
  const slots = p.char.resources.slots;
  zone.useAbility(p, 'fracassement', null, { x: m.x, y: m.y });
  assert.equal(m.hp, 100);
  assert.equal(p.char.resources.slots, slots);
  assert.match(logs(msgs).at(-1), /niveau 3/);
});

test('sorts de zone : pas sans assez d’emplacements', () => {
  const { zone, msgs, p, m } = setup(magicien);
  p.char.level = 3;
  p.char.resources.slots = 1; p.char.resources.freeSpell = 0;
  zone.useAbility(p, 'fracassement', null, { x: m.x, y: m.y });
  assert.equal(m.hp, 100);
  assert.match(logs(msgs).at(-1), /deux emplacements|2 emplacements/);
  p.char.resources.slots = 0;
  zone.useAbility(p, 'mains_brulantes', null, { x: m.x, y: m.y });
  assert.match(logs(msgs).at(-1), /Plus d'emplacement/);
});
