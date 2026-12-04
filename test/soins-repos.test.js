// Soins, repos et usure (docs/PILIERS.md, lot 6b) : fioles de cendre, fragments de la cloche fêlée, plus de repos
// court, la Veille seul lieu de repos, zone d'apprentissage et camps échelonnés, clerc à la Flamme sacrée,
// Fracassement au niveau 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABILITY_DEFS, CLASSES, FIOLES_DEPART, FRAGMENTS_CLOCHE, abilityLocked, buildCharacter, fiolesMax, maxResources } from '../shared/rules.js';
import { COMMUNION } from '../shared/communion.js';
import { SHOPS } from '../shared/commerce.js';
import { LORE_OBJECTS } from '../shared/lore.js';
import { WALLS, buildWorld } from '../shared/map.js';
import { QUESTS } from '../shared/quests.js';
import { levelSummary } from '../shared/niveaux.js';
import { validateImport } from '../shared/online.js';
import { Zone } from '../server/zone.js';

const guerrier = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const clerc = { ...guerrier, name: 'Ysolde', cls: 'clerc', background: 'acolyte', bonus: { mode: 'deux', plus2: 'sag', plus1: 'con' } };
const magicien = { ...guerrier, name: 'Odon', cls: 'magicien', background: 'sage', bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function setup(input = guerrier) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(11), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  p.char.prologue = false;
  return { zone, msgs, p };
}
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);

// ------------------------------------------------------------------ fioles de cendre
test('départ : trois fioles, aucune potion dans le kit ni chez les marchands', () => {
  for (const input of [guerrier, clerc, magicien]) {
    const c = buildCharacter(input);
    assert.equal(c.resources.fioles, FIOLES_DEPART);
    assert.equal(FIOLES_DEPART, 3);
    assert.equal(c.inventory.potion_soins, undefined);
  }
  for (const s of Object.values(SHOPS)) assert.equal(s.stock.potion_soins, undefined, `${s.name} ne vend plus de potion`);
});

test('une gorgée (touche 9) soigne comme une potion, coûte une fiole et un peu de Communion', () => {
  const { zone, p } = setup();
  const f = ABILITY_DEFS.fiole;
  p.char.hp = 1;
  zone.useAbility(p, '9');
  const gain = p.char.hp - 1;
  assert.ok(gain >= f.dice[0] + f.bonus && gain <= f.dice[0] * f.dice[1] + f.bonus, `soin ${gain}`);
  assert.deepEqual([f.dice, f.bonus], [ABILITY_DEFS.potion.dice, ABILITY_DEFS.potion.bonus], 'de l’ordre d’une potion');
  assert.equal(p.char.resources.fioles, FIOLES_DEPART - 1);
  assert.equal(p.char.communion, COMMUNION.gorgee);
});

test('fiole : bouchée à PV pleins, refusée une fois vides, permise sous la peur', () => {
  const { zone, msgs, p } = setup();
  zone.useAbility(p, 'fiole');
  assert.equal(p.char.resources.fioles, FIOLES_DEPART, 'pas blessé : rien de bu');
  assert.match(logs(msgs).at(-1), /pas blessé/);
  p.char.resources.fioles = 0; p.char.hp = 1;
  zone.useAbility(p, 'fiole');
  assert.equal(p.char.hp, 1);
  assert.match(logs(msgs).at(-1), /Veille/);
  p.char.resources.fioles = 1; p.etats.peur = { src: 'x', t: 3 };
  zone.useAbility(p, '9');
  assert.ok(p.char.hp > 1, 'on boit même en fuyant');
});

test('éclats d’Ossanne : un au camp gobelin, un aux ruines ; dans le sac, puis une fiole chacun, rapportés à la Veille', () => {
  assert.deepEqual(FRAGMENTS_CLOCHE.slice().sort(), LORE_OBJECTS.filter((o) => o.kind === 'cloche').map((o) => o.flag).sort());
  const camp = LORE_OBJECTS.find((o) => o.id === 'cloche_camp'), ruines = LORE_OBJECTS.find((o) => o.id === 'cloche_ruines');
  const near = (o, type) => Math.min(...world.spawns.filter((s) => s.type === type).map((s) => dist(o, s)));
  assert.ok(near(camp, 'gobelin') < 8, 'au camp gobelin');
  assert.ok(near(ruines, 'squelette') < 8, 'aux ruines');
  assert.match(world.regionName(ruines.x, ruines.y), /Ruines/);
  for (const o of [camp, ruines]) assert.ok(world.walkable(Math.floor(o.x), Math.floor(o.y)), `${o.id} accessible`);

  const { zone, msgs, p } = setup();
  p.char.flags = { reveil_fini: true }; p.char.met = { aldegonde: true };
  p.char.resources.fioles = 1;
  p.x = camp.x; p.y = camp.y + 1;
  zone.handle(p, { t: 'read', id: 'cloche_camp' });
  for (let i = 0; i < 5 && p.pendingRead; i++) zone.tickPlayer(p, 0.1);
  assert.equal(p.char.flags.cloche_camp, true);
  assert.equal(p.char.inventory.eclat_cloche, 1, 'l’éclat passe dans le sac');
  assert.equal(fiolesMax(p.char), FIOLES_DEPART, 'pas encore de fiole : il faut le rapporter');
  assert.match(logs(msgs).join('\n'), /Rapportez-le à la Veille/);
  zone.discover(p, camp.id, camp.title, camp.text, camp.flag); // relu : pas de second éclat
  assert.equal(p.char.inventory.eclat_cloche, 1);

  // Rapporté à Aldegonde : elle racle la cendre, une fiole de plus, pleine.
  const aldegonde = [...zone.npcs.npcs.values()].find((n) => n.key === 'aldegonde');
  const sujets = () => { zone.npcs.talk(p, aldegonde.id, null, true); return msgs.filter((m) => m.t === 'dialogue').at(-1).topics.map((t) => t.id); };
  assert.ok(sujets().includes('eclat'));
  zone.npcs.talk(p, aldegonde.id, 'eclat', true);
  assert.equal(p.char.inventory.eclat_cloche, undefined);
  assert.equal(p.char.flags.ossanne_1, true);
  assert.equal(fiolesMax(p.char), FIOLES_DEPART + 1);
  assert.equal(maxResources(p.char).fioles, FIOLES_DEPART + 1);
  assert.equal(p.char.resources.fioles, 2, 'la nouvelle fiole arrive pleine');
  assert.equal(p.stats.maxResources.fioles, FIOLES_DEPART + 1, 'le maximum affiché suit');
  assert.match(logs(msgs).join('\n'), /fiole de cendre de plus \(4 en tout\)/);
  assert.ok(!sujets().includes('eclat'), 'sans éclat, pas de sujet');

  // Un éclat ramassé chez les gobelins compte aussi, mais deux au plus.
  p.char.inventory.eclat_cloche = 3;
  zone.npcs.talk(p, aldegonde.id, 'eclat', true);
  assert.equal(fiolesMax(p.char), FIOLES_DEPART + 2);
  assert.ok(!sujets().includes('eclat'), 'deux éclats rendus : c’est tout');
  zone.quests.apply(p, [{ eclat: true }]);
  assert.equal(fiolesMax(p.char), FIOLES_DEPART + 2);
  assert.equal(p.char.inventory.eclat_cloche, 2, 'les autres se revendent chez Garin');
});

test('import en ligne : les fioles restent bornées, éclats rendus compris', () => {
  const c = buildCharacter(guerrier);
  assert.equal(validateImport({ ...c, resources: { ...c.resources, fioles: 9 } }).char.resources.fioles, FIOLES_DEPART);
  const v = validateImport({ ...c, flags: { cloche_camp: true, ossanne_1: true }, resources: { ...c.resources, fioles: 9 } });
  assert.equal(v.char.resources.fioles, FIOLES_DEPART + 1);
});

// ------------------------------------------------------------------ plus de repos court
test('hors combat : aucun PV rendu ; la Fougue revient, pas le Second souffle', () => {
  const { zone, msgs, p } = setup();
  p.char.level = 2; p.stats = { ...p.stats };
  p.x = world.respawn.x; p.y = world.respawn.y;
  p.char.hp = 3; p.char.resources.actionSurge = 0; p.char.resources.secondWind = 0;
  zone.enterCombat(p);
  for (let t = 0; t < 45; t += 0.5) zone.tickPlayer(p, 0.5); // 6 s de combat qui s'éteint, puis 39 s de calme
  assert.equal(p.char.hp, 3, 'pas de PV');
  assert.equal(p.char.resources.actionSurge, maxResources(p.char).actionSurge);
  assert.equal(p.char.resources.secondWind, 0, 'Second souffle : à la Veille');
  assert.match(logs(msgs).join('\n'), /Fougue est de nouveau prête/);
});

// ------------------------------------------------------------------ la Veille
test('la Veille : soins complets, fioles remplies, sorts et Second souffle rechargés, les morts se relèvent', () => {
  const { zone, p } = setup(clerc);
  const loup = [...zone.monsters.values()].find((m) => m.type === 'loup');
  zone.killMonster(p, loup);
  p.char.hp = 1; p.char.resources.fioles = 0; p.char.resources.slots = 0;
  p.x = world.temple.x; p.y = world.temple.y + 1; p.inCombatFor = 0;
  assert.ok(zone.longRest(p));
  const max = maxResources(p.char);
  assert.equal(p.char.hp, p.stats.hpMax);
  assert.equal(p.char.resources.fioles, max.fioles);
  assert.equal(p.char.resources.slots, max.slots);
  assert.ok(!zone.monsters.has(loup.id) && [...zone.monsters.values()].every((m) => !m.dead || m.dormant), 'réapparition (les Levés de la crypte dorment)');

  const g = setup();
  g.p.char.resources.secondWind = 0;
  g.p.x = world.temple.x; g.p.y = world.temple.y + 1; g.p.inCombatFor = 0;
  g.zone.longRest(g.p);
  assert.equal(g.p.char.resources.secondWind, maxResources(g.p.char).secondWind);
});

test('la Veille seulement : loin de l’autel ou en plein combat, pas de repos', () => {
  const { zone, msgs, p } = setup();
  p.char.hp = 1;
  const auberge = world.buildings.find((b) => b.id === 'auberge');
  const t = [...auberge.tiles.values()].find((x) => !x.wall);
  p.x = t.x + 0.5; p.y = t.y + 0.5;
  assert.ok(!zone.longRest(p));
  assert.equal(p.char.hp, 1);
  assert.match(logs(msgs).at(-1), /flamme de la Veille/);
  p.x = world.temple.x; p.y = world.temple.y + 1; p.inCombatFor = 3;
  assert.ok(!zone.longRest(p));
  assert.equal(p.char.hp, 1);
});

// ------------------------------------------------------------------ zone d'apprentissage, camps échelonnés
test('zone d’apprentissage : deux loups isolés devant la porte nord, vers lesquels pointe la quête de Hugues', () => {
  const gate = { x: (WALLS.x0 + WALLS.x1) / 2, y: WALLS.y0 };
  const isoles = world.spawns.filter((s) => s.apprentissage);
  assert.equal(isoles.length, 2);
  for (const s of isoles) {
    assert.equal(s.type, 'loup');
    assert.equal(s.count, 1, 'seul : pas de meute');
    assert.ok(dist(s, gate) < 22, 'près de la porte nord');
    assert.match(world.regionName(s.x, s.y), /Forêt/, 'à la lisière, pas dans le faubourg');
    assert.ok(s.y < WALLS.y0, 'hors les murs, au nord');
    for (const o of world.spawns) if (o !== s && o.type === 'loup') assert.ok(dist(s, o) > 10, 'loin des meutes');
  }
  assert.equal(QUESTS.loups.steps.chasser.done.count, isoles.length);
  assert.match(QUESTS.loups.steps.chasser.text, /porte nord/);
});

test('camps échelonnés : plus de groupe de cinq ; meutes de 2 à 4, gobelins par 3 puis 4', () => {
  const camps = world.spawns.filter((s) => !s.apprentissage && s.type !== 'pendu' && s.type !== 'goule');
  assert.ok(camps.every((s) => s.count <= 4));
  assert.deepEqual(world.spawns.filter((s) => s.type === 'loup' && !s.apprentissage).map((s) => s.count).sort(), [2, 3, 4]);
  assert.deepEqual(world.spawns.filter((s) => s.type === 'gobelin').map((s) => s.count).sort(), [3, 4]);
  assert.equal(world.spawns.at(-1).type, 'pendu', 'les pendus restent en dernier (sauvegarde des morts par indice)');
});

// ------------------------------------------------------------------ clerc et magicien
test('clerc : la Flamme sacrée est son attaque automatique, à distance', () => {
  assert.equal(CLASSES.clerc.auto, 'flamme_sacree');
  const { zone, msgs, p } = setup(clerc);
  const m = [...zone.monsters.values()].find((x) => x.type === 'gobelin');
  p.x = m.x + 6; p.y = m.y; p.path = []; p.cooldown = 0;
  const ab = zone.autoAbility(p);
  assert.equal(ab.id, 'flamme_sacree');
  assert.ok(ab.range >= 10);
  zone.handle(p, { t: 'target', id: m.id });
  zone.tickPlayer(p, 0.1);
  assert.ok(logs(msgs).some((t) => t.startsWith('Flamme sacrée')), 'lancée sans s’approcher');
  assert.ok(Math.abs(p.x - (m.x + 6)) < 0.5);
});

test('Fracassement : niveau 3, annoncé à la montée de niveau', () => {
  const c = buildCharacter(magicien);
  assert.equal(ABILITY_DEFS.fracassement.minLevel, 3);
  assert.ok(abilityLocked(c, 'fracassement'));
  assert.ok(!abilityLocked({ ...c, level: 3 }, 'fracassement'));
  assert.ok(!abilityLocked(c, 'mains_brulantes'));
  assert.ok(levelSummary(c, 3).news.some((n) => /Fracassement/.test(n)));
  assert.ok(!levelSummary(c, 2).news.some((n) => /Fracassement/.test(n)));
});
