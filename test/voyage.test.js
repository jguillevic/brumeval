// Voyage depuis la carte de zone (server/zone.js, message move avec voyage) : le client reçoit le chemin, puis la fin
// du voyage (arrivée, ordre qui l'interrompt, ennemi en vue).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { nearestWalkable } from '../server/pathfinding.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const pw = { ...world, walkable: world.playerWalkable };

// Un joueur debout sur la place du marché, monstres écartés (sauf si le test en remet un).
function depart() {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 10, solo: true });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  p.lying = false; p.rising = 0;
  const a = nearestWalkable(pw, 80, 44, 6);
  p.x = a.x + 0.5; p.y = a.y + 0.5;
  const monstres = [...zone.monsters.values()];
  zone.monsters.clear();
  return { zone, p, msgs, monstres, voyages: () => msgs.filter((m) => m.t === 'voyage') };
}

test('voyage : chemin envoyé au client, puis « arrivée » au bout', () => {
  const { zone, p, voyages } = depart();
  const b = nearestWalkable(pw, 64, 60, 6);
  zone.handle(p, { t: 'move', x: b.x + 0.5, y: b.y + 0.5, voyage: true });
  const [debut] = voyages();
  assert.ok(debut && debut.path.length >= 20, 'le chemin est envoyé, case par case');
  assert.equal(debut.x, b.x + 0.5);
  assert.deepEqual(debut.path.slice(-2), [b.x, b.y]);
  for (let i = 0; i < 600 && voyages().length < 2; i++) zone.tick(0.1);
  assert.equal(voyages()[1]?.fin, 'arrivee');
  assert.ok(Math.hypot(p.x - b.x - 0.5, p.y - b.y - 0.5) < 1.5);
  assert.equal(p.voyage, null);
});

test('voyage : un autre ordre l’interrompt ; un clic au sol ordinaire n’envoie pas de chemin', () => {
  const { zone, p, voyages } = depart();
  const b = nearestWalkable(pw, 64, 60, 6);
  zone.handle(p, { t: 'move', x: b.x, y: b.y, voyage: true });
  zone.tick(0.1);
  zone.handle(p, { t: 'dir', x: 0, y: 0 }); // relâcher une touche n'arrête rien
  assert.equal(voyages().length, 1);
  zone.handle(p, { t: 'dir', x: 1, y: 0 });
  assert.equal(voyages()[1]?.fin, 'annule');
  zone.handle(p, { t: 'move', x: b.x, y: b.y });
  assert.equal(voyages().length, 2);
});

test('voyage : un ennemi en vue arrête le personnage', () => {
  const { zone, p, voyages, monstres } = depart();
  const b = nearestWalkable(pw, 64, 60, 6);
  zone.handle(p, { t: 'move', x: b.x, y: b.y, voyage: true });
  for (let i = 0; i < 5; i++) zone.tick(0.1);
  assert.ok(p.voyage, JSON.stringify(voyages().map((v) => v.fin)));
  const m = monstres.find((x) => !x.dead);
  m.x = p.x + 3; m.y = p.y; m.target = p.id; // il l'a vu et l'engage
  zone.monsters.set(m.id, m);
  zone.checkEnemySight(); // ce que fait chaque tick, sans laisser l'IA du monstre le ramener chez lui
  assert.equal(voyages().at(-1)?.fin, 'ennemi');
  assert.equal(p.path.length, 0);
});
