// Poursuite d'une cible inaccessible : pas d'A* à chaque tick, plafond de nœuds, abandon propre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { findPath } from '../server/pathfinding.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

// Une case praticable du dehors, mais séparée de (1.5, 1.5) par des murs : une cible inaccessible.
function poche() {
  for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) {
    if (world.walkable(x, y) && !findPath(world, 1.5, 1.5, x + 0.5, y + 0.5, 20000)) return { x: x + 0.5, y: y + 0.5 };
  }
  return null;
}

test('une cible inaccessible n’est pas poursuivie à chaque tick, puis elle est abandonnée', () => {
  const spot = poche();
  assert.ok(spot, 'la carte a une poche inaccessible');
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 10 });
  const logs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => { if (m.t === 'log') logs.push(m.text); });
  p.x = 1.5; p.y = 1.5;
  const m = [...zone.monsters.values()][0];
  m.x = spot.x; m.y = spot.y; m.ambush = true;
  zone.handle(p, { t: 'target', id: m.id });

  // Compte les recalculs : repathIn est remis à une valeur positive à chaque A* lancé.
  let calculs = 0, ticks = 0;
  while (p.target && ticks < 100) {
    const avant = p.repathIn;
    zone.tick(0.1); ticks++;
    if (p.repathIn > avant) calculs++;
  }
  assert.equal(p.target, null, 'la cible est abandonnée');
  assert.ok(calculs <= 2, `au plus 2 A* avant l’abandon (obtenu : ${calculs})`);
  assert.ok(ticks >= 10 && ticks <= 15, `abandon après environ 1 s (obtenu : ${ticks} ticks)`);
  assert.ok(logs.some((t) => /atteindre/.test(t)), 'le joueur en est informé');
});

test('une cible accessible est toujours poursuivie', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(6), startHour: 10 });
  const p = zone.addPlayer(buildCharacter(input), () => {});
  p.x = 1.5; p.y = 1.5;
  const m = [...zone.monsters.values()].find((x) => findPath(world, 1.5, 1.5, x.x, x.y) && Math.hypot(x.x - 1.5, x.y - 1.5) > 6);
  assert.ok(m);
  m.ambush = true;
  zone.handle(p, { t: 'target', id: m.id });
  const d0 = Math.hypot(p.x - m.x, p.y - m.y);
  for (let i = 0; i < 10; i++) zone.tick(0.1);
  assert.equal(p.target, m.id);
  assert.ok(Math.hypot(p.x - m.x, p.y - m.y) < d0, 'le joueur se rapproche');
});
