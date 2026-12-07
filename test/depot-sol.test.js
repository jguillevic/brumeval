// Déposer au sol depuis le sac : le tas est un butin sans propriétaire, qu'on ouvre et vide comme une dépouille ;
// il s'efface une fois vide ou à la prochaine Veille. Plusieurs dépôts au même endroit font un seul tas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { ajouter } from '../shared/inventaire.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup(nom = 'Aldric') {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(9), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter({ ...input, name: nom }), (m) => msgs.push(m));
  p.path = [];
  ajouter(p.char, 'potion_soins', 3);
  return { zone, msgs, p };
}
const tas = (zone) => [...zone.loot.values()].filter((l) => l.tas);

test('déposer un objet du sac crée un tas au sol, à la position du joueur', () => {
  const { zone, p } = setup();
  const avant = p.char.inventory.potion_soins;
  zone.handle(p, { t: 'drop', item: 'potion_soins' });
  const l = tas(zone)[0];
  assert.equal(tas(zone).length, 1);
  assert.equal(l.items.potion_soins, avant);
  assert.equal(p.char.inventory.potion_soins, undefined, 'sorti du sac');
  assert.equal(l.owner, null, 'à tout le monde');
  assert.equal(l.corpse, false);
  assert.equal(zone.mapOf(l), zone.mapOf(p));
  assert.ok(Math.hypot(l.x - p.x, l.y - p.y) < 0.01);
  // L'état envoyé le décrit comme un tas, visible et non vide.
  const msgs = [];
  p.send = (x) => msgs.push(x);
  zone.broadcastState();
  const vu = msgs.at(-1).loot.find((x) => x.id === l.id);
  assert.equal(vu.tas, true);
  assert.equal(vu.empty, false);
  assert.match(vu.summary, /Potion/i);
});

test('deux dépôts au même endroit s’empilent dans le même tas ; ailleurs, un autre tas', () => {
  const { zone, p } = setup();
  const i = p.char.bag.items.findIndex((e) => e.id === 'potion_soins');
  zone.handle(p, { t: 'drop', item: 'potion_soins', i });
  zone.handle(p, { t: 'drop', item: 'arc_court' }); // l'arc de départ, dans le sac
  assert.equal(tas(zone).length, 1, 'même tas');
  assert.deepEqual(tas(zone)[0].items, { potion_soins: 3, arc_court: 1 });
  ajouter(p.char, 'potion_soins', 1);
  p.x += 5;
  zone.handle(p, { t: 'drop', item: 'potion_soins' });
  assert.equal(tas(zone).length, 2, 'un second tas plus loin');
});

test('refus : objet absent ou porté, objet de quête, joueur mort, en voyage', () => {
  const { zone, p } = setup();
  zone.handle(p, { t: 'drop', item: 'epee_longue' }); // portée en main : pas dans le sac
  assert.equal(p.char.equipment.main.id, 'epee_longue');
  zone.handle(p, { t: 'drop', item: 'epee_inexistante' });
  assert.equal(tas(zone).length, 0);
  p.voyage = { x: p.x + 10, y: p.y };
  zone.handle(p, { t: 'drop', item: 'potion_soins' });
  assert.equal(tas(zone).length, 0, 'pas en voyage');
  p.voyage = null;
  p.dead = true;
  zone.handle(p, { t: 'drop', item: 'potion_soins' });
  assert.equal(tas(zone).length, 0, 'pas mort');
  p.dead = false;
  assert.ok(p.char.inventory.potion_soins > 0, 'rien n’a quitté le sac');
});

test('un autre joueur ouvre le tas et le vide : il disparaît', () => {
  const { zone, p } = setup();
  zone.handle(p, { t: 'drop', item: 'potion_soins' });
  const l = tas(zone)[0];
  const msgs = [];
  const q = zone.addPlayer(buildCharacter({ ...input, name: 'Berthe' }), (m) => msgs.push(m));
  q.map = p.map; q.area = p.area; q.x = p.x + 1; q.y = p.y; q.path = [];
  const avant = q.char.inventory.potion_soins ?? 0;
  zone.handle(q, { t: 'pickup', id: l.id });
  for (let k = 0; k < 40 && !msgs.some((m) => m.t === 'container' && m.id === l.id); k++) zone.tick(0.1);
  assert.equal(q.openLoot, l.id, 'Berthe fouille le tas');
  zone.handle(q, { t: 'take', id: l.id, item: 'tout' });
  assert.equal(q.char.inventory.potion_soins, avant + 3);
  assert.equal(zone.loot.has(l.id), false, 'vide, le tas disparaît');
});

test('le tas ne vieillit pas, mais la Veille l’efface', () => {
  const { zone, p } = setup();
  zone.handle(p, { t: 'drop', item: 'potion_soins' });
  const l = tas(zone)[0];
  zone.time += 100000; zone.tick(0.1);
  assert.ok(zone.loot.has(l.id), 'toujours là');
  zone.wakeTheDead(p);
  assert.equal(zone.loot.has(l.id), false, 'recouvert pendant le sommeil');
});
