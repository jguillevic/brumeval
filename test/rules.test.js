import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter, validateCreation, deriveStats, levelForXp, pointBuyCost } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { findPath } from '../server/pathfinding.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };

test('création de personnage SRD', () => {
  assert.equal(pointBuyCost(input.scores), 27);
  assert.ok(validateCreation(input).ok);
  const c = buildCharacter(input);
  assert.equal(c.scores.for, 17);
  assert.equal(c.scores.con, 15);
  const s = deriveStats(c);
  assert.equal(s.ac, 18);          // cotte de mailles 16 + bouclier 2
  assert.equal(s.hpMax, 10 + 2 + 1); // d10 + CON + robustesse naine
  assert.equal(s.weaponAttack, 3 + 2);
});

test('validation refuse un achat de points trop cher', () => {
  const bad = { ...input, scores: { for: 15, dex: 15, con: 15, int: 15, sag: 8, cha: 8 } };
  assert.equal(validateCreation(bad).ok, false);
});

test('niveaux', () => {
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(300), 2);
  assert.equal(levelForXp(899), 2);
  assert.equal(levelForXp(400000), 20);
});

test('carte : chemins du village vers chaque région', () => {
  const w = buildWorld();
  assert.ok(w.walkable(Math.floor(w.respawn.x), Math.floor(w.respawn.y)));
  for (const s of w.spawns) assert.ok(findPath(w, w.respawn.x, w.respawn.y, s.x, s.y, 60000), `pas de chemin vers ${s.type}`);
});

test('zone : combat, mort lourde et dépouille', () => {
  const w = buildWorld();
  const msgs = [];
  const zone = new Zone('t', w, { onSave: () => {} });
  const c = buildCharacter(input);
  c.gold = 42;
  const p = zone.addPlayer(c, (m) => msgs.push(m));
  p.stats.hpMax = 999; c.hp = 999; // isole le test du hasard des morsures
  const wolf = [...zone.monsters.values()].find((m) => m.type === 'loup');
  p.x = wolf.x + 1; p.y = wolf.y;
  zone.handle(p, { t: 'target', id: wolf.id });
  for (let i = 0; i < 200 && !wolf.dead; i++) zone.tick(0.1);
  assert.ok(wolf.dead, 'le loup devrait mourir');
  assert.ok(c.xp > 0);
  zone.damagePlayer(p, 999);
  assert.ok(p.dead);
  assert.equal(c.gold, 0);
  const corpse = [...zone.loot.values()].find((l) => l.corpse);
  assert.equal(corpse.gold, 42);
  assert.equal(corpse.owner, 'Aldric');
});

test('PNJ : emploi du temps, dialogue, indices', () => {
  const w2 = buildWorld();
  const zone = new Zone('t', w2, { onSave: () => {}, startHour: 12 });
  const msgs = [];
  const c = buildCharacter(input);
  const p = zone.addPlayer(c, (m) => msgs.push(m));
  const melis = zone.npcs.npcs.get('melis');
  assert.equal(melis.hidden, false, 'la petite est au puits en journée');
  p.x = melis.x + 1; p.y = melis.y;
  zone.tick(0.1);
  assert.ok(c.flags.vu_melis, 'la croiser débloque le sujet');
  zone.handle(p, { t: 'talk', id: 'n_bertil' });
  for (let i = 0; i < 40 && !msgs.some((m) => m.t === 'dialogue'); i++) zone.tick(0.1);
  const d = msgs.find((m) => m.t === 'dialogue');
  assert.ok(d && d.topics.some((t) => t.id === 'melis'), 'Bertil peut parler de Mélis');
  zone.handle(p, { t: 'read', id: 'registre' });
  for (let i = 0; i < 80 && !c.notes?.includes('registre'); i++) zone.tick(0.1);
  assert.ok(c.notes.includes('registre'));
  // La nuit, la petite disparaît et Garin rentre chez lui (en passant par la porte).
  zone.clock = 23 * 3600;
  for (let i = 0; i < 600; i++) zone.tick(0.1);
  assert.equal(zone.npcs.npcs.get('melis').hidden, true);
  const garin = zone.npcs.npcs.get('garin');
  assert.equal(w2.buildingAt(garin.x, garin.y), 'maison_garin', 'Garin dort chez lui');
  assert.equal(zone.npcs.npcs.get('aldegonde').hidden, false, 'la Mère ne dort jamais');
});

test('calendrier et météo', async () => {
  const { calendarAt, DAY, DAYS_PER_SEASON } = await import('../shared/calendar.js');
  const { Weather } = await import('../server/weather.js');
  const hiver = calendarAt(3 * DAYS_PER_SEASON * DAY + 17 * 3600);
  assert.equal(hiver.season, 'hiver');
  assert.equal(hiver.period, 'soir', 'en hiver, la nuit tombe tôt');
  assert.equal(calendarAt(DAYS_PER_SEASON * DAY + 17 * 3600).period, 'jour', 'en été, 17 h est encore le jour');
  // La météo reste dans le climat de la saison et change au fil des heures.
  const w = new Weather(() => 0.99);
  const vus = new Set();
  for (let i = 0; i < 2000; i++) { w.tick(600, 'hiver'); vus.add(w.type); }
  assert.ok(!vus.has('orage'), 'pas d\'orage en hiver');
  assert.ok(!vus.has('neige'), 'neige désactivée');
  assert.ok(w.intensity >= 0 && w.intensity <= 1);
});

test('commandes de MJ', () => {
  const zone = new Zone('t', buildWorld(), { onSave: () => {}, isGM: (p) => p.char.name === 'Aldric' });
  const msgs = [];
  const mj = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  zone.handle(mj, { t: 'chat', text: '/meteo pluie 80' });
  assert.equal(zone.weather.type, 'pluie');
  zone.handle(mj, { t: 'chat', text: '/meteo neige' });
  assert.equal(zone.weather.type, 'pluie', 'la neige est désactivée');
  assert.equal(zone.weather.intensity, 0.8);
  zone.handle(mj, { t: 'chat', text: '/saison été' });
  assert.equal(zone.calendar().season, 'ete');
  zone.handle(mj, { t: 'chat', text: '/heure 22' });
  assert.equal(Math.floor(zone.hour()), 22);
  const autre = zone.addPlayer(buildCharacter({ ...input, name: 'Bram' }), (m) => msgs.push(m));
  zone.handle(autre, { t: 'chat', text: '/meteo clair' });
  assert.equal(zone.weather.type, 'pluie', 'un joueur non MJ ne peut pas changer le temps');
});
