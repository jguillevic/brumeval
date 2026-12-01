// La Communion : la cendre soigne, mais la jauge cachée monte (shared/communion.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { DAY } from '../shared/calendar.js';
import { COMMUNION, communionStage } from '../shared/communion.js';
import { validateImport } from '../shared/online.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
function setup() {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(2), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  return { zone, msgs, p };
}
const stories = (msgs) => msgs.filter((m) => m.t === 'log' && m.kind === 'story').map((m) => m.text);

test('une potion soigne et fait monter la jauge ; ses stades s’annoncent par leurs signes', () => {
  const { zone, msgs, p } = setup();
  p.char.inventory.potion_soins = 9;
  p.char.hp = 1;
  zone.useAbility(p, 'potion');
  assert.equal(p.char.communion, COMMUNION.potion_soins);
  assert.ok(p.char.hp > 1);
  for (let i = 0; i < 4; i++) zone.useAbility(p, 'potion');
  assert.equal(communionStage(p.char), 1);
  assert.match(stories(msgs).at(-1), /faim/);
});

test('la faim : le repos court récupère moitié moins', () => {
  const a = setup(), b = setup();
  a.p.char.hp = 1; b.p.char.hp = 1;
  b.p.char.communion = 30;
  a.zone.shortRest(a.p); b.zone.shortRest(b.p);
  assert.ok(b.p.char.hp < a.p.char.hp);
});

test('l’oubli : passé un seuil, les PNJ ne vous reconnaissent plus, sauf Aldegonde et Bertil', () => {
  const { zone, msgs, p } = setup();
  p.char.met = { garin: true, bertil: true };
  p.char.communion = 80;
  for (const key of ['garin', 'bertil']) {
    const n = zone.npcs.npcs.get(key); n.hidden = false; p.x = n.x + 0.5; p.y = n.y;
    zone.npcs.talk(p, n.id);
  }
  const d = msgs.filter((m) => m.t === 'dialogue');
  assert.match(d[0].text, /On se connaît/);
  assert.doesNotMatch(d[1].text, /On se connaît/);
});

test('le jeûne : chaque jour de jeu sans cendre fait redescendre la jauge', () => {
  const { zone, p } = setup();
  zone.addCommunion(p, 30);
  zone.clock += 2 * DAY;
  zone.tickCommunion(p, 0.1);
  assert.equal(p.char.communion, 22);
});

test('la goule : au bout de la jauge, on tombe, et l’on revient avec l’oubli tout proche', () => {
  const { zone, p } = setup();
  p.char.communion = 95;
  zone.addCommunion(p, 10);
  assert.equal(p.dead, true);
  assert.ok(p.char.flags.presque_goule);
  assert.equal(communionStage(p.char), 2);
});

test('la fiole d’Aldegonde au réveil compte aussi', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const p = zone.addPlayer({ ...buildCharacter(input), prologue: true }, () => {});
  zone.handle(p, { t: 'move', x: p.x, y: p.y });
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  for (const t of ['reveil.silence', 'reveil.silence.fiole', 'reveil.silence.fiole.boire']) zone.handle(p, { t: 'talk', id: 'n_aldegonde', topic: t });
  assert.equal(p.char.communion, COMMUNION.fiole);
});

test('import en ligne : la jauge reste dans ses bornes', () => {
  assert.equal(validateImport({ ...buildCharacter(input), communion: 500 }).char.communion, 100);
  assert.equal(validateImport({ ...buildCharacter(input), communion: 'x' }).char.communion, 0);
});

test('la foi corrompt : dormir sous la flamme fait monter la jauge, la chambre payée non', () => {
  const { zone, msgs, p } = setup();
  p.x = world.temple.x; p.y = world.temple.y + 1; p.inCombatFor = 0;
  zone.clock = Math.floor(zone.clock / DAY) * DAY + 12 * 3600; // de jour : pas d'embuscade
  assert.ok(zone.longRest(p, 'eglise'));
  assert.equal(p.char.communion, COMMUNION.veille);
  assert.match(stories(msgs).join('\n'), /prié en dormant/);
  assert.ok(zone.longRest(p, 'auberge'));
  assert.equal(p.char.communion, COMMUNION.veille, 'la paillasse ne coûte que de l’or');
});
