// Équilibrage des classes pour la crypte (lot 9, tools/simulation/crypte.mjs) : Arme spirituelle du clerc (sort du
// 2e niveau du SRD 5.2.1), incantation des sorts à emplacement (le lanceur reste sur place un instant). Le Sort
// mineur puissant de l'Évocateur est testé avec les autres sous-classes (test/niveau.test.js). Lot 9 bis : le changement
// d'armes du guerrier en combat, sur lequel compte le bot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABILITY_DEFS, ACTION_COOLDOWN, CLASSES, INCANTATION, abilityLocked, buildCharacter, mod } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { at } from '../shared/lieux.js';
import { Zone } from '../server/zone.js';

const INPUTS = {
  magicien: { name: 'Ysolde', species: 'elfe', cls: 'magicien', background: 'sage',
    scores: { for: 8, dex: 13, con: 14, int: 15, sag: 12, cha: 10 }, bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } },
  clerc: { name: 'Bertrand', species: 'nain', cls: 'clerc', background: 'acolyte',
    scores: { for: 13, dex: 12, con: 14, int: 8, sag: 15, cha: 10 }, bonus: { mode: 'deux', plus2: 'sag', plus1: 'cha' } },
};
const world = buildWorld();
const seq = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const run = (zone, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 0.1) zone.tick(0.1); };

// Un personnage de niveau 3 (commande de playtest /crypte) au narthex, et un squelette d'entraînement à côté :
// increvable, qui ne frappe pas (son délai d'attaque ne s'écoule jamais).
function setup(cls) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: seq(7), startHour: 10, isGM: () => true, acces: ['crypte'] });
  const logs = [];
  const p = zone.addPlayer(buildCharacter(INPUTS[cls]), (m) => { if (m.t === 'log') logs.push(m.text); });
  zone.handle(p, { t: 'chat', text: '/crypte' });
  const n = at('narthex', 'crypte');
  p.x = n.x; p.y = n.y; p.path = [];
  for (const m of zone.monsters.values()) if (m.map === 'crypte') { m.dead = true; m.respawnAt = Infinity; }
  const m = [...zone.monsters.values()].find((x) => x.map === 'crypte' && x.type === 'squelette');
  Object.assign(m, { dead: false, hp: 9999, hpMax: 9999, x: p.x + 1, y: p.y, cooldown: 1e9, path: [], etats: {} });
  m.def = { ...m.def, ac: 10, immune: [], vulnerable: [], speed: 0 };
  return { zone, p, m, logs };
}

test('Arme spirituelle : sort de clerc du 2e niveau (SRD 5.2.1), deux emplacements, à partir du niveau 3', () => {
  const ab = ABILITY_DEFS.arme_spirituelle;
  assert.deepEqual([ab.dice, ab.dmgType, ab.slotCost, ab.minLevel, ab.duree], [[1, 8], 'force', 2, 3, 60]);
  assert.ok(Object.values(CLASSES.clerc.abilities).includes('arme_spirituelle'));
  const c = buildCharacter(INPUTS.clerc);
  assert.ok(abilityLocked(c, 'arme_spirituelle'));
  assert.ok(!abilityLocked({ ...c, level: 3 }, 'arme_spirituelle'));
});

test('Arme spirituelle : elle frappe seule, un coup par round, 1d8 + Sagesse, une minute', () => {
  const { zone, p, m, logs } = setup('clerc');
  assert.equal(p.char.level, 3);
  const slots = p.char.resources.slots;
  p.lastFoe = m.id; // le dernier ennemi frappé
  zone.handle(p, { t: 'ability', key: 'arme_spirituelle' });
  assert.equal(p.char.resources.slots, slots - 2);
  assert.ok(p.armeSpirituelle);
  const coups = [];
  const dm = zone.damageMonster.bind(zone);
  zone.damageMonster = (src, cible, dmg, type, ...rest) => { if (src === p && cible === m) coups.push({ dmg, type }); return dm(src, cible, dmg, type, ...rest); };
  zone.rng = () => 0.5; // d20 = 11 (touche la CA 10), d8 = 5
  run(zone, 3 * ACTION_COOLDOWN);
  assert.equal(coups.length, 3, 'un coup toutes les ACTION_COOLDOWN secondes, sans action du clerc');
  assert.ok(coups.every((c) => c.type === 'force' && c.dmg === 5 + mod(p.char.scores.sag)));
  run(zone, 60);
  assert.equal(p.armeSpirituelle, null, 'une minute, pas plus');
  assert.ok(logs.some((t) => t.includes('s’efface')));
  const n = coups.length;
  run(zone, 2 * ACTION_COOLDOWN);
  assert.equal(coups.length, n);
});

test('Arme spirituelle : sans ennemi à portée elle attend, la mort la dissipe, pas dans l’enceinte de Cendrefort', () => {
  const { zone, p, m } = setup('clerc');
  m.x = p.x + 30; // hors de portée (12 cases)
  p.lastFoe = m.id;
  zone.handle(p, { t: 'ability', key: 'arme_spirituelle' });
  const hp = m.hp;
  run(zone, 3);
  assert.equal(m.hp, hp);
  zone.damagePlayer(p, 9999);
  assert.ok(p.dead);
  assert.equal(p.armeSpirituelle, null);
  // À la Veille : refusé, rien de dépensé.
  const v = setup('clerc');
  const tp = v.zone.world.temple;
  v.zone.changeMap(v.p, 'cendrefort', tp.x, tp.y + 1);
  const slots = v.p.char.resources.slots;
  v.zone.handle(v.p, { t: 'ability', key: 'arme_spirituelle' });
  assert.equal(v.p.char.resources.slots, slots);
  assert.equal(v.p.armeSpirituelle ?? null, null);
});

test('incantation : un sort à emplacement immobilise le lanceur un instant ; un sort mineur part en marchant', () => {
  const { zone, p, m } = setup('magicien');
  // Projectile magique en reculant au clavier : on reste sur place le temps de l'incantation, puis on repart.
  zone.handle(p, { t: 'dir', x: -1, y: 0 });
  zone.handle(p, { t: 'ability', key: 'projectile_magique', target: m.id });
  assert.equal(p.incante, INCANTATION);
  const x0 = p.x;
  run(zone, INCANTATION - 0.1);
  assert.equal(p.x, x0, 'immobile pendant l’incantation');
  run(zone, 0.5);
  assert.ok(p.x < x0, 'il repart ensuite');
  // Trait de feu (sort mineur, attaque automatique) : il part en marchant, sans incantation.
  p.target = null;
  run(zone, ACTION_COOLDOWN);
  const hp = m.hp, x1 = p.x;
  zone.rng = () => 0.5;
  m.x = p.x - 2; m.y = p.y;
  zone.handle(p, { t: 'dir', x: 1, y: 0 });
  p.target = m.id; // la cible prise en marchant (comme le bot de la crypte)
  run(zone, 0.3);
  assert.ok(m.hp < hp, 'le trait de feu est parti');
  assert.equal(p.incante, 0);
  assert.ok(p.x > x1, 'sans s’arrêter');
});

test('guerrier : l’arc court du sac se prend en plein combat, l’épée et le bouclier reviennent ensuite (bot de la crypte)', () => {
  const guerrier = { name: 'Aldric', species: 'humain', cls: 'guerrier', background: 'soldat',
    scores: { for: 15, dex: 13, con: 14, int: 8, sag: 10, cha: 12 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
  const zone = new Zone('t', world, { onSave: () => {}, rng: seq(5), startHour: 10, isGM: () => true, acces: ['crypte'] });
  const p = zone.addPlayer(buildCharacter(guerrier), () => {});
  zone.handle(p, { t: 'chat', text: '/crypte' });
  assert.ok(p.char.inventory.arc_court, 'l’arc court attend dans le sac');
  const ca = p.stats.ac;
  p.inCombatFor = 10; // en plein combat
  zone.handle(p, { t: 'equip', item: 'arc_court', slot: 'distance' });
  assert.equal(p.char.equipment.distance?.id, 'arc_court');
  assert.ok(!p.char.equipment.main && !p.char.equipment.secondaire, 'l’arc se tient à deux mains');
  assert.equal(p.stats.ac, ca - 2, 'sans le bouclier');
  zone.handle(p, { t: 'equip', item: 'epee_longue', slot: 'main' });
  zone.handle(p, { t: 'equip', item: 'bouclier', slot: 'secondaire' });
  assert.equal(p.char.equipment.main?.id, 'epee_longue');
  assert.equal(p.stats.ac, ca);
  assert.ok(p.char.inventory.arc_court, 'l’arc est retourné au sac');
});
