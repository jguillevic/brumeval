// Réapparition des monstres : une semaine de jeu après leur mort, même si la partie est rechargée entre-temps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { DAY } from '../shared/calendar.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const alive = (zone) => [...zone.monsters.values()].filter((m) => !m.dead).length;

test('un monstre tué ne revient qu’au bout d’une semaine de jeu', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3), startHour: 10 });
  const p = zone.addPlayer(buildCharacter(input), () => {});
  const total = alive(zone);
  const m = [...zone.monsters.values()][0];
  zone.killMonster(p, m);
  assert.equal(alive(zone), total - 1);
  zone.clock += 6 * DAY; zone.tick(0.1);
  assert.equal(alive(zone), total - 1, 'toujours mort au bout de 6 jours');
  zone.clock += DAY; zone.tick(0.1);
  assert.equal(alive(zone), total, 'de retour au bout de 7 jours');
});

test('les monstres tués restent morts après une sauvegarde et un rechargement', () => {
  let saved = null;
  const zone = new Zone('t', world, { onSave: () => {}, onSaveWorld: (w) => { saved = structuredClone(w); }, rng: rng(4), startHour: 10 });
  const p = zone.addPlayer(buildCharacter(input), () => {});
  const total = alive(zone);
  const [a, b] = [...zone.monsters.values()];
  zone.killMonster(p, a); zone.killMonster(p, b);
  zone.saveAll();
  assert.equal(saved.respawns.length, 2);
  const again = new Zone('t', world, { onSave: () => {}, rng: rng(5), world: saved });
  assert.equal(alive(again), total - 2, 'les deux restent morts');
  again.clock = saved.clock + 7 * DAY; again.tick(0.1);
  assert.equal(alive(again), total);
});

test('nouvelle partie : les monstres tués dans la précédente sont tous là, le monde repart à neuf', () => {
  let saved = null;
  const onSaveWorld = (w) => { saved = structuredClone(w); };
  const zone = new Zone('t', world, { onSave: () => {}, onSaveWorld, rng: rng(6) });
  const p = zone.addPlayer(buildCharacter(input), () => {});
  const total = alive(zone);
  for (const m of [...zone.monsters.values()].filter((x) => x.type === 'zombie')) zone.killMonster(p, m);
  zone.clock += 3 * DAY;
  zone.saveAll();
  // Rechargement de la page, puis création d'un nouveau personnage (client/local-net.js).
  const next = new Zone('t', world, { onSave: () => {}, onSaveWorld, rng: rng(7), world: saved });
  assert.ok(alive(next) < total, 'sans remise à neuf, les zombies restent morts');
  next.resetWorld();
  assert.equal(alive(next), total);
  assert.equal(next.loot.size, 0, 'pas de dépouilles de l’autre partie');
  assert.equal(next.calendar().lune, 'Lune du Glas');
  assert.equal(next.calendar().day, 1);
  assert.deepEqual(saved.respawns, [], 'la sauvegarde du monde est remise à neuf aussi');
});

test('le sommeil des Rendus : au repos long, les monstres tués se relèvent et les autres reviennent à leur place', () => {
  const msgs = [];
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(8), startHour: 10 });
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const total = alive(zone);
  const zombies = [...zone.monsters.values()].filter((x) => x.type === 'zombie');
  for (const m of zombies) zone.killMonster(p, m);
  const loup = [...zone.monsters.values()].find((x) => x.type === 'loup');
  loup.hp = 1; loup.x += 3; loup.target = null;
  assert.equal(alive(zone), total - zombies.length);
  p.x = world.temple.x; p.y = world.temple.y + 1; p.inCombatFor = 0;
  assert.ok(zone.longRest(p));
  assert.equal(alive(zone), total, 'tous relevés, sans attendre une semaine');
  assert.equal(loup.hp, loup.hpMax);
  assert.deepEqual({ x: loup.x, y: loup.y }, loup.home);
  assert.ok(p.char.flags.a_dormi);
  assert.match(msgs.filter((m) => m.t === 'log').map((m) => m.text).join('\n'), /ce que vous aviez couché s’est relevé/);
  assert.ok(msgs.some((m) => m.t === 'self'), 'la fiche est renvoyée après le repos');
});

test('le sommeil d’un Rendu n’interrompt pas le combat d’un autre', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(9), startHour: 10 });
  const a = zone.addPlayer(buildCharacter(input), () => {});
  const b = zone.addPlayer(buildCharacter(input), () => {});
  const loup = [...zone.monsters.values()].find((x) => x.type === 'loup');
  loup.hp = 2; loup.target = b.id; b.inCombatFor = 4;
  a.x = world.temple.x; a.y = world.temple.y + 1;
  zone.longRest(a);
  assert.equal(loup.hp, 2);
  assert.equal(loup.target, b.id);
});
