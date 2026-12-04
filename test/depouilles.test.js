// Dépouilles et transfert d'inventaire (façon Baldur's Gate) : un monstre tué laisse sa dépouille ;
// pleine, on la fouille dans une fenêtre à deux grilles (prendre, tout prendre, déposer) ; vide, elle n'est qu'un décor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup() {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(9), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const m = [...zone.monsters.values()].find((x) => x.type === 'gobelin');
  p.x = m.x + 1; p.y = m.y; p.path = [];
  return { zone, msgs, p, m };
}
const containers = (msgs) => msgs.filter((x) => x.t === 'container');

test('un monstre tué laisse toujours sa dépouille, même vide', () => {
  const { zone, p, m } = setup();
  m.def = { ...m.def, cendre: [0, 0], drops: [] }; // rien à prendre
  zone.killMonster(p, m);
  const l = [...zone.loot.values()].find((x) => x.monster === 'gobelin');
  assert.ok(l, 'dépouille posée');
  assert.ok(zone.lootEmpty(l));
  assert.match(l.label, /Dépouille/);
  // Vide : on ne peut pas la fouiller.
  zone.handle(p, { t: 'pickup', id: l.id });
  assert.equal(p.pendingPickup, null);
  // L'état envoyé la marque vide (le client ne la rend pas cliquable).
  const msgs = [];
  p.send = (x) => msgs.push(x);
  zone.broadcastState();
  assert.equal(msgs.at(-1).loot.find((x) => x.id === l.id).empty, true);
});

test('fouiller : la fenêtre s’ouvre, on prend un objet, tout le reste, puis elle se ferme', () => {
  const { zone, msgs, p, m } = setup();
  zone.killMonster(p, m);
  const l = [...zone.loot.values()].find((x) => x.monster === 'gobelin');
  l.cendre = 7; l.items = { potion_soins: 2, eclat_cloche: 1 };
  const potions = p.char.inventory.potion_soins ?? 0, cendre = p.char.cendre;
  zone.handle(p, { t: 'pickup', id: l.id });
  for (let i = 0; i < 40 && !containers(msgs).length; i++) zone.tick(0.1);
  const open = containers(msgs).at(-1);
  assert.equal(open.id, l.id);
  assert.equal(open.cendre, 7);
  assert.deepEqual(open.items, { potion_soins: 2, eclat_cloche: 1 });
  assert.equal(p.char.cendre, cendre, 'rien n’est ramassé tout seul');
  zone.handle(p, { t: 'take', id: l.id, item: 'potion_soins' });
  assert.equal(p.char.inventory.potion_soins, potions + 2);
  assert.deepEqual(containers(msgs).at(-1).items, { eclat_cloche: 1 });
  zone.handle(p, { t: 'take', id: l.id, item: 'tout' });
  assert.equal(p.char.cendre, cendre + 7);
  assert.equal(p.char.inventory.eclat_cloche, 1);
  assert.ok(zone.lootEmpty(l), 'la dépouille est vide');
  assert.equal(containers(msgs).at(-1).closed, true, 'la fenêtre se ferme');
  assert.ok(zone.loot.has(l.id), 'le corps reste sur place');
});

test('déposer un objet du sac dans la dépouille, et la fenêtre se ferme si l’on s’éloigne', () => {
  const { zone, msgs, p, m } = setup();
  zone.killMonster(p, m);
  const l = [...zone.loot.values()].find((x) => x.monster === 'gobelin');
  l.cendre = 1; l.items = {};
  p.char.inventory.potion_soins = 3;
  zone.handle(p, { t: 'pickup', id: l.id });
  for (let i = 0; i < 40 && !containers(msgs).length; i++) zone.tick(0.1);
  zone.handle(p, { t: 'put', id: l.id, item: 'potion_soins' });
  assert.equal(p.char.inventory.potion_soins ?? 0, 0);
  assert.equal(l.items.potion_soins, 3);
  // Sans fenêtre ouverte (ou trop loin), aucun transfert.
  p.x += 6; zone.tick(0.1);
  assert.equal(containers(msgs).at(-1).closed, true);
  zone.handle(p, { t: 'take', id: l.id, item: 'potion_soins' });
  assert.equal(l.items.potion_soins, 3);
});

test('la dépouille d’un joueur reste réservée à son propriétaire pendant un temps', () => {
  const { zone, p } = setup();
  const msgs2 = [];
  const q = zone.addPlayer(buildCharacter({ ...input, name: 'Brune' }), (m) => msgs2.push(m));
  const l = zone.dropLoot(p.x, p.y, 10, {}, 'Dépouille de Aldric', 'Aldric', 600);
  q.x = l.x; q.y = l.y;
  zone.openLoot(q, l);
  assert.equal(q.openLoot ?? null, null);
  assert.ok(msgs2.some((m) => m.t === 'log' && /Seul Aldric/.test(m.text)));
});

test('un joueur mort laisse toujours sa dépouille, même les poches vides', () => {
  const { zone, p } = setup();
  p.char.cendre = 0; p.char.inventory = {};
  zone.killPlayer(p);
  const l = [...zone.loot.values()].find((x) => x.owner === 'Aldric');
  assert.ok(l, 'dépouille posée');
  assert.equal(l.cls, 'guerrier');
  assert.ok(zone.lootEmpty(l), 'vide : un simple décor');
});
