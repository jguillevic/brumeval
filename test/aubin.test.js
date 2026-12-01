// La charrette d'Aubin : la nuit hors les murs ; on l'entend, et si on lui parle, il répond.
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
const at = (zone, hour) => { zone.clock = Math.floor(zone.clock / DAY) * DAY + hour * 3600; };

test('Aubin ne mène sa charrette que la nuit, hors les murs', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(4), startHour: 12 });
  zone.addPlayer(buildCharacter(input), () => {});
  const aubin = zone.npcs.npcs.get('aubin');
  zone.npcs.tick(0.1);
  assert.equal(aubin.hidden, true, 'le jour, personne ne sait où il est');
  at(zone, 23);
  zone.npcs.tick(0.1);
  assert.equal(aubin.hidden, false);
  assert.ok(!world.inSafeZone(aubin.x, aubin.y), 'hors les murs');
  assert.ok(zone.npcs.snapshot().some((n) => n.key === 'aubin'), 'envoyé au client (pour le son de l’essieu)');
});

test('lui parler : il répond, et sa voix a un goût de cendre ; monter dans la charrette, c’est mourir', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 23 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const aubin = zone.npcs.npcs.get('aubin');
  zone.npcs.tick(0.1);
  p.x = aubin.x + 0.5; p.y = aubin.y;
  zone.npcs.talk(p, aubin.id);
  assert.match(msgs.filter((m) => m.t === 'dialogue').at(-1).text, /Il reste de la place/);
  zone.npcs.talk(p, aubin.id, 'qui');
  assert.ok(p.char.flags.aubin_parle);
  assert.equal(p.char.communion, 5);
  zone.npcs.talk(p, aubin.id, 'monter');
  assert.equal(p.dead, true);
});
