// Zones façon Baldur's Gate : le dehors et l'intérieur de chaque bâtiment ouvert sont des zones distinctes.
// Un joueur ne franchit plus une porte en marchant ; il clique dessus et passe de l'autre côté.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { OUTSIDE, T, buildWorld } from '../shared/map.js';
import { findPath } from '../server/pathfinding.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const DOORS = world.doors, areaAt = world.areaAt;
const makeZone = () => new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 12 });
const at = (p, c) => { p.x = c.x + 0.5; p.y = c.y + 0.5; p.path = []; };
const lastState = (msgs) => msgs.filter((m) => m.t === 'state').at(-1);

test('chaque porte ouverte a une case devant (dehors) et une case derrière (dedans), praticables', () => {
  assert.ok(DOORS.length >= 6, `${DOORS.length} portes`);
  for (const b of DOORS) {
    assert.equal(world.tileAt(b.door.x, b.door.y), T.DOOR, b.id);
    assert.ok(world.playerWalkable(b.entry.x, b.entry.y), `${b.id} : devant la porte`);
    assert.ok(world.playerWalkable(b.inner.x, b.inner.y), `${b.id} : derrière la porte`);
    assert.equal(areaAt(b.entry.x, b.entry.y), OUTSIDE, b.id);
    assert.equal(areaAt(b.inner.x, b.inner.y), b.id, b.id);
    // Les PNJ passent toujours la porte à pied ; pas les joueurs.
    assert.ok(world.walkable(b.door.x, b.door.y) && !world.playerWalkable(b.door.x, b.door.y), b.id);
  }
});

test('à pied, un joueur ne peut plus entrer : seul le clic sur la porte change de zone', () => {
  const pworld = { ...world, walkable: world.playerWalkable };
  for (const b of DOORS) {
    assert.equal(findPath(pworld, b.entry.x + 0.5, b.entry.y + 0.5, b.inner.x + 0.5, b.inner.y + 0.5), null, b.id);
    assert.ok(findPath(world, b.entry.x + 0.5, b.entry.y + 0.5, b.inner.x + 0.5, b.inner.y + 0.5), `${b.id} : chemin des PNJ`);
  }
  const zone = makeZone();
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const forge = DOORS.find((b) => b.id === 'forge');
  at(p, forge.entry);
  zone.handle(p, { t: 'move', x: forge.inner.x + 0.5, y: forge.inner.y + 0.5 });
  for (let i = 0; i < 30; i++) zone.tick(0.1);
  assert.equal(areaAt(p.x, p.y), OUTSIDE, 'un clic au sol dans la forge ne fait pas entrer');
  // Au clavier, on bute contre la porte.
  zone.handle(p, { t: 'dir', x: forge.inner.x - forge.entry.x, y: forge.inner.y - forge.entry.y });
  for (let i = 0; i < 30; i++) zone.tick(0.1);
  assert.equal(areaAt(p.x, p.y), OUTSIDE, 'au clavier non plus');
});

test('clic sur la porte : on y va, on passe dedans, puis on ressort par le même chemin', () => {
  const zone = makeZone();
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const b = DOORS.find((d) => d.id === 'auberge');
  at(p, { x: b.entry.x + 3, y: b.entry.y + 1 }); // dans la rue, à quelques pas
  zone.handle(p, { t: 'door', id: 'auberge' });
  for (let i = 0; i < 60 && areaAt(p.x, p.y) === OUTSIDE; i++) zone.tick(0.1);
  assert.equal(areaAt(p.x, p.y), 'auberge');
  assert.deepEqual([Math.floor(p.x), Math.floor(p.y)], [b.inner.x, b.inner.y]);
  const enter = msgs.find((m) => m.t === 'area');
  assert.equal(enter.area, 'auberge');
  assert.equal(enter.name, b.name);
  zone.tick(0.1);
  assert.equal(lastState(msgs).me.area, 'auberge');
  // Sortie : clic sur la même porte, depuis l'intérieur.
  zone.handle(p, { t: 'door', id: 'auberge' });
  for (let i = 0; i < 60 && areaAt(p.x, p.y) !== OUTSIDE; i++) zone.tick(0.1);
  assert.deepEqual([Math.floor(p.x), Math.floor(p.y)], [b.entry.x, b.entry.y]);
  assert.equal(msgs.filter((m) => m.t === 'area').at(-1).area, OUTSIDE);
  // Depuis l'intérieur d'un autre bâtiment, la porte de l'auberge n'est pas accessible.
  at(p, DOORS.find((d) => d.id === 'forge').inner);
  zone.handle(p, { t: 'door', id: 'auberge' });
  assert.equal(p.pendingDoor, null);
});

test('chaque joueur ne reçoit que sa zone, et on ne parle pas à travers les murs', () => {
  const zone = makeZone();
  const dehors = [], dedans = [];
  const a = zone.addPlayer(buildCharacter({ ...input, name: 'Dehors' }), (m) => dehors.push(m));
  const b = zone.addPlayer(buildCharacter({ ...input, name: 'Dedans' }), (m) => dedans.push(m));
  const eglise = DOORS.find((d) => d.id === 'eglise');
  at(a, eglise.entry);
  at(b, eglise.inner);
  zone.tick(0.1);
  const sa = lastState(dehors), sb = lastState(dedans);
  assert.deepEqual(sa.players.map((x) => x.name), ['Dehors']);
  assert.deepEqual(sb.players.map((x) => x.name), ['Dedans']);
  assert.ok(sb.npcs.some((n) => n.key === 'aldegonde'), 'la Mère est dans l’église');
  assert.ok(!sa.npcs.some((n) => n.key === 'aldegonde'), 'invisible depuis le parvis');
  assert.ok(sa.npcs.every((n) => areaAt(n.x, n.y) === OUTSIDE));
  zone.handle(a, { t: 'talk', id: 'n_aldegonde' });
  assert.equal(a.pendingTalk, null, 'pas de conversation d’une zone à l’autre');
});

test('la sauvegarde garde la zone : on se reconnecte dans le bâtiment où l’on était', () => {
  const zone = makeZone();
  let saved = null;
  zone.onSave = (c) => { saved = structuredClone(c); };
  const p = zone.addPlayer(buildCharacter(input), () => {});
  at(p, DOORS.find((d) => d.id === 'boulangerie').inner);
  zone.removePlayer(p);
  const p2 = makeZone().addPlayer(saved, () => {});
  assert.equal(areaAt(p2.x, p2.y), 'boulangerie');
});
