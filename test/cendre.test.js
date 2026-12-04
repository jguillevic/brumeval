// La cendre, monnaie unique (docs/PILIERS.md, shared/cendre.js) et les migrations du personnage (shared/migrations.js) :
// gain sur les morts et par les quêtes, dépense à la Veille pour monter de niveau, cendre laissée sur la dépouille,
// perdue si l'on meurt avant de la reprendre, Communion à chaque retour, partage en ligne, anciennes sauvegardes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEATH, XP_TABLE, buildCharacter, maxResources } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { MONSTERS } from '../shared/monsters.js';
import { QUESTS } from '../shared/quests.js';
import { COMMUNION } from '../shared/communion.js';
import { VALUE } from '../shared/commerce.js';
import { pendingLevel } from '../shared/niveaux.js';
import { CENDRE_PAR_PO, cendreDuMonstre, cendres, coutNiveau, partDeCendre } from '../shared/cendre.js';
import { CHAR_VERSION, MIGRATIONS, migrer, notesDeMigration } from '../shared/migrations.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup(name = 'Aldric') {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter({ ...input, name }), (m) => msgs.push(m));
  return { zone, msgs, p, c: p.char };
}
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);
const auTemple = (zone, p) => { p.x = zone.world.temple.x; p.y = zone.world.temple.y; p.path = []; };
const tick = (zone, s) => { for (let t = 0; t < s; t += 0.1) zone.tick(0.1); };

// ------------------------------------------------------------------ taux de conversion
// L'or et l'XP d'avant le lot 6a (git : shared/monsters.js et shared/quests.js), gardés ici pour vérifier les taux.
const AVANT = {
  monstres: { loup: [50, 0, 0], gobelin: [50, 1, 8], squelette: [50, 0, 4], zombie: [50, 0, 2], goule: [200, 5, 20], pendu: [100, 0, 3] },
  quetes: { reveil: [50, 0], tablier: [150, 12], loups: [100, 15], qui_me_pleure: [100, 0] },
  potion: 10, chemise: 50,
};

test('taux : 1 XP = 1 cendre, 1 po = 10 cendres ; un niveau coûte l’écart de la table d’XP du SRD', () => {
  for (const [type, [xp, a, b]] of Object.entries(AVANT.monstres)) {
    const def = MONSTERS[type];
    assert.ok(def, type);
    assert.deepEqual(def.cendre, [xp + a * CENDRE_PAR_PO, xp + b * CENDRE_PAR_PO], type);
  }
  const recompenses = Object.values(QUESTS).map((q) => q.reward?.cendre ?? 0).sort((x, y) => x - y);
  const attendues = Object.values(AVANT.quetes).map(([xp, po]) => xp + po * CENDRE_PAR_PO).sort((x, y) => x - y);
  assert.deepEqual(recompenses.filter(Boolean), attendues);
  assert.equal(VALUE.potion_soins, AVANT.potion * CENDRE_PAR_PO);
  assert.equal(VALUE.chemise_mailles, AVANT.chemise * CENDRE_PAR_PO);
  for (let l = 1; l < 20; l++) assert.equal(coutNiveau(l), XP_TABLE[l] - XP_TABLE[l - 1]);
  assert.equal(coutNiveau(20), null);
  // Rythme : le niveau 2 vaut toujours six loups ; une potion, deux loups (le dilemme du pilier).
  assert.equal(coutNiveau(1) / MONSTERS.loup.cendre[0], 6);
  assert.equal(VALUE.potion_soins / MONSTERS.loup.cendre[0], 2);
});

test('outils : tirage dans la fourchette, parts égales arrondies, libellés au pluriel', () => {
  const r = rng(11);
  for (let i = 0; i < 200; i++) {
    const n = cendreDuMonstre(MONSTERS.gobelin, r);
    assert.ok(n >= 60 && n <= 130 && Number.isInteger(n));
  }
  assert.equal(partDeCendre(100, 3), 33);
  assert.equal(partDeCendre(1, 4), 1, 'au moins une pincée chacun');
  assert.equal(partDeCendre(0, 2), 0);
  assert.equal(cendres(1), '1 cendre');
  assert.equal(cendres(120), '120 cendres');
});

// ------------------------------------------------------------------ migrations (tech-5)
test('migrations : liste ordonnée, numéro de version, jouées une seule fois', () => {
  assert.deepEqual(MIGRATIONS.map((m) => m.v), MIGRATIONS.map((_, i) => i + 1), 'numérotées dans l’ordre, sans trou');
  assert.equal(CHAR_VERSION, MIGRATIONS.length);
  const neuf = buildCharacter(input);
  const avant = structuredClone(neuf);
  const { notes } = migrer(neuf);
  assert.deepEqual(notes, [], 'un personnage neuf n’a rien à migrer');
  assert.equal(neuf.v, CHAR_VERSION);
  assert.deepEqual({ ...neuf, v: undefined }, { ...avant, v: undefined });
  // Une migration ne rejoue pas : un champ « gold » revenu plus tard (bug, fichier bricolé) n'est plus converti.
  neuf.gold = 99;
  migrer(neuf);
  assert.equal(neuf.gold, 99);
  assert.equal(neuf.cendre, avant.cendre);
});

test('migrations : une ancienne sauvegarde garde son niveau, son XP en trop et son or deviennent cendre', () => {
  const { cendre: _c, ...vieux } = buildCharacter(input);
  Object.assign(vieux, { level: 3, xp: 1200, gold: 45 });
  delete vieux.resources.relentless; // ressource ajoutée après coup
  vieux.equipment = { main: { id: 'epee_longue' }, secondaire: { id: 'bouclier' }, distance: { id: 'arc_court' } }; // d'avant les deux mains de l'arc
  const { notes } = migrer(vieux);
  assert.equal(vieux.v, CHAR_VERSION);
  assert.equal(vieux.level, 3, 'niveau acquis conservé');
  assert.equal(vieux.cendre, (1200 - 900) + 45 * CENDRE_PAR_PO);
  assert.equal('xp' in vieux || 'gold' in vieux, false);
  assert.equal(vieux.resources.relentless, maxResources(vieux).relentless, 'ressource complétée');
  assert.equal(vieux.equipment.distance, undefined, 'l’arc retourne au sac');
  assert.equal(vieux.inventory.arc_court >= 1, true);
  assert.equal(notes.length, 2);
  assert.match(notes.join(' '), /arc court/i);
  assert.match(notes.join(' '), /750 cendres/);
  // Ce qu'il faut en dire attend l'arrivée en jeu, une seule fois.
  assert.deepEqual(notesDeMigration(vieux), notes);
  assert.deepEqual(notesDeMigration(vieux), []);
});

test('migrations : la Zone migre un ancien personnage à son arrivée et le dit au journal', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(2) });
  const msgs = [];
  const { cendre: _c, ...vieux } = buildCharacter(input);
  const p = zone.addPlayer({ ...vieux, level: 2, xp: 500, gold: 10 }, (m) => msgs.push(m));
  assert.equal(p.char.level, 2);
  assert.equal(p.char.cendre, 200 + 100);
  assert.ok(logs(msgs).some((t) => /Les pièces ne passent plus le col/.test(t)));
  // Le même personnage, revenu : plus rien à convertir ni à dire.
  const msgs2 = [];
  zone.removePlayer(p);
  zone.addPlayer(p.char, (m) => msgs2.push(m));
  assert.equal(p.char.cendre, 300);
  assert.ok(!logs(msgs2).some((t) => /L’or et l’expérience/.test(t)));
});

// ------------------------------------------------------------------ gain
test('gain : un monstre tué laisse sa cendre à qui l’a combattu', () => {
  const { zone, c, p } = setup();
  const m = [...zone.monsters.values()].find((x) => x.type === 'gobelin');
  p.x = m.x + 1; p.y = m.y;
  const avant = c.cendre;
  zone.damageMonster(p, m, m.hp, 'tranchant', false, 'test');
  assert.ok(m.dead);
  assert.ok(c.cendre - avant >= 60 && c.cendre - avant <= 130);
  const l = [...zone.loot.values()].find((x) => x.monster === 'gobelin');
  assert.equal(l.cendre, 0, 'la dépouille du monstre ne garde pas de cendre');
});

test('gain : assez de cendre pour un niveau, le jeu le dit, sans monter tout seul', () => {
  const { zone, msgs, c, p } = setup();
  zone.gainCendre(p, coutNiveau(1));
  assert.equal(c.level, 1);
  assert.ok(logs(msgs).some((t) => /assez pour vous souvenir \(niveau 2\)/.test(t)));
});

// ------------------------------------------------------------------ dépense à la Veille
test('Veille : consacrer la cendre monte d’un niveau, au prix de la table d’XP', () => {
  const { zone, msgs, c, p } = setup();
  c.cendre = 1000;
  p.x = zone.world.temple.x + 20;
  zone.handle(p, { t: 'consacrer' });
  assert.equal(c.level, 1, 'loin de l’autel : rien');
  assert.ok(logs(msgs).some((t) => /autel de la Veille/.test(t)));
  auTemple(zone, p);
  p.inCombatFor = 2;
  zone.handle(p, { t: 'consacrer' });
  assert.equal(c.level, 1, 'pas en plein combat');
  p.inCombatFor = 0;
  c.hp = 1;
  zone.handle(p, { t: 'consacrer' });
  assert.equal(c.level, 2);
  assert.equal(c.cendre, 700);
  assert.equal(c.hp, p.stats.hpMax);
  assert.equal(pendingLevel(c), 2, 'le choix du niveau attend dans la fenêtre « Niveau 2 »');
  zone.handle(p, { t: 'consacrer' });
  assert.equal(c.level, 3);
  assert.equal(c.cendre, 100);
  zone.handle(p, { t: 'consacrer' });
  assert.equal(c.level, 3, 'pas assez pour le niveau 4');
  assert.equal(c.cendre, 100);
  assert.ok(logs(msgs).some((t) => /Il vous faut 1800 cendres pour le niveau 4 \(vous en avez 100\)/.test(t)));
});

test('Veille : la fiche envoyée dit le prix du niveau suivant', () => {
  const { zone, msgs, p } = setup();
  zone.sendSelf(p);
  assert.equal(msgs.filter((m) => m.t === 'self').at(-1).stats.nextLevelCost, 300);
});

// ------------------------------------------------------------------ mort
test('mort : toute la cendre reste sur la dépouille, réservée au défunt, et revenir coûte de la Communion', () => {
  const { zone, msgs, c, p } = setup();
  c.cendre = 640;
  c.communion = 0;
  zone.killPlayer(p);
  assert.equal(c.cendre, 0);
  const l = [...zone.loot.values()].find((x) => x.owner === 'Aldric' && x.corpse);
  assert.equal(l.cendre, 640);
  assert.ok(logs(msgs).some((t) => /Vos 640 cendres et votre sac gisent/.test(t)));
  tick(zone, 4.5);
  assert.equal(p.dead, false);
  assert.equal(c.communion, COMMUNION.mort);
  assert.ok(!('xp' in c), 'plus de perte d’XP : il n’y en a plus');
  // Un autre joueur ne peut pas la prendre tout de suite.
  const q = zone.addPlayer(buildCharacter({ ...input, name: 'Brune' }), () => {});
  q.x = l.x; q.y = l.y;
  zone.openLoot(q, l);
  assert.equal(q.openLoot ?? null, null);
  assert.ok(DEATH.ownerOnlySeconds >= 60);
});

test('mort : reprendre sa cendre sur sa dépouille', () => {
  const { zone, c, p } = setup();
  c.cendre = 300;
  zone.killPlayer(p);
  tick(zone, 4.5);
  const l = [...zone.loot.values()].find((x) => x.owner === 'Aldric' && x.corpse);
  p.x = l.x; p.y = l.y;
  zone.openLoot(p, l);
  zone.handle(p, { t: 'take', id: l.id, item: 'cendre' });
  assert.equal(c.cendre, 300);
  assert.equal(l.cendre, 0);
});

test('mort : mourir avant de reprendre sa cendre la perd pour de bon', () => {
  const { zone, msgs, c, p } = setup();
  c.cendre = 500;
  zone.killPlayer(p);
  tick(zone, 4.5);
  const premiere = [...zone.loot.values()].find((x) => x.owner === 'Aldric' && x.corpse);
  c.cendre = 30; // gagnée depuis
  zone.killPlayer(p);
  assert.equal(premiere.cendre, 0, 'la première dépouille n’a plus de cendre');
  const seconde = [...zone.loot.values()].filter((x) => x.owner === 'Aldric' && x.corpse).at(-1);
  assert.equal(seconde.cendre, 30);
  assert.ok(logs(msgs).some((t) => /500 cendres, oubliées une seconde fois/.test(t)));
  tick(zone, 4.5);
  assert.equal(c.communion, 2 * COMMUNION.mort);
});

// ------------------------------------------------------------------ partage en ligne
test('en ligne : la cendre d’un ennemi est partagée entre ceux qui l’ont combattu', () => {
  const { zone, p } = setup();
  const q = zone.addPlayer(buildCharacter({ ...input, name: 'Brune' }), () => {});
  const r = zone.addPlayer(buildCharacter({ ...input, name: 'Corbin' }), () => {});
  const m = [...zone.monsters.values()].find((x) => x.type === 'loup');
  for (const x of [p, q, r]) { x.x = m.x + 1; x.y = m.y; } // Corbin est là, mais ne frappe pas
  const avant = [p, q, r].map((x) => x.char.cendre);
  zone.damageMonster(q, m, 1, 'tranchant', false, 'test');
  m.hp = Math.max(1, m.hp);
  zone.damageMonster(p, m, m.hp, 'tranchant', false, 'test');
  assert.ok(m.dead);
  assert.equal(p.char.cendre - avant[0], 25, '50 cendres de loup, en deux');
  assert.equal(q.char.cendre - avant[1], 25);
  assert.equal(r.char.cendre, avant[2], 'qui n’a pas combattu n’a rien');
});

test('en ligne : être attaqué compte comme avoir combattu', () => {
  const { zone, p } = setup();
  const q = zone.addPlayer(buildCharacter({ ...input, name: 'Brune' }), () => {});
  const m = [...zone.monsters.values()].find((x) => x.type === 'loup');
  p.x = m.x + 1; p.y = m.y; q.x = m.x - 1; q.y = m.y;
  q.stats.ac = 0; q.char.hp = 999; q.stats.hpMax = 999;
  zone.monsterAttack(m, q);
  const avant = q.char.cendre;
  zone.damageMonster(p, m, m.hp, 'tranchant', false, 'test');
  assert.equal(q.char.cendre - avant, 25);
});
