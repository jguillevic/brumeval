// Quêtes, dialogues à choix et déclencheurs (shared/quests.js, server/quests.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { journalOf, resolveNode, sanitizeQuests } from '../shared/quests.js';
import { validateImport } from '../shared/online.js';
import { NPCS } from '../shared/lore.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup() {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  return { zone, msgs, p };
}
// Place le joueur à côté d'un PNJ (même espace) et lui parle.
function talk(zone, p, key, topic) {
  const n = zone.npcs.npcs.get(key);
  n.hidden = false; p.x = n.x + 0.5; p.y = n.y;
  zone.npcs.talk(p, n.id, topic);
}
const last = (msgs, t) => msgs.filter((m) => m.t === t).at(-1);

test('dialogue à choix : un sujet propose des réponses, la réponse lance la quête', () => {
  const { zone, msgs, p } = setup();
  p.char.flags = { aubin: true };
  talk(zone, p, 'garin', 'aubin');
  const d = last(msgs, 'dialogue');
  assert.deepEqual(d.topics, [], 'pendant les réponses, plus de liste de sujets');
  assert.ok(d.replies.some((r) => r.id === 'aubin.chercher'));
  talk(zone, p, 'garin', 'aubin.chercher');
  assert.equal(p.char.quests.tablier.st, 'actif');
  assert.equal(p.char.quests.tablier.s, 'chercher');
  assert.equal(last(msgs, 'quest').kind, 'start');
  // Après la réponse, on revient aux sujets ; la réponse « chercher » n'est plus proposée.
  assert.ok(last(msgs, 'dialogue').topics.length > 0);
  talk(zone, p, 'garin', 'aubin');
  assert.ok(!last(msgs, 'dialogue').replies.some((r) => r.id === 'aubin.chercher'));
});

test('un chemin de dialogue interdit ou inconnu est refusé', () => {
  const ctx = { flag: () => false, has: () => false, quest: () => null, active: () => false, questAt: () => false };
  assert.equal(resolveNode(NPCS.garin.topics, 'aubin.chercher', ctx), null, 'sujet verrouillé par un drapeau');
  assert.equal(resolveNode(NPCS.garin.topics, 'cloche.rien', ctx), null);
  assert.equal(resolveNode(NPCS.garin.topics, '', ctx), null);
  const { zone, msgs, p } = setup();
  talk(zone, p, 'garin', 'tablier_rendre'); // sans quête ni tablier
  assert.equal(last(msgs, 'dialogue'), undefined);
  assert.equal(p.char.quests, undefined);
});

test('le tablier d’Aubin : objet trouvé → étape suivante, rendu → quête accomplie avec récompense', () => {
  const { zone, msgs, p } = setup();
  zone.quests.start(p, 'tablier');
  // Le tablier ne tombe des zombies que pour qui le cherche.
  const z = [...zone.monsters.values()].find((m) => m.type === 'zombie');
  z.def = { ...z.def, drops: [['tablier_aubin', 1, { quest: 'tablier', step: 'chercher' }]] };
  p.x = z.x + 1; p.y = z.y;
  zone.killMonster(p, z);
  const l = [...zone.loot.values()].find((x) => x.monster === 'zombie');
  assert.equal(l.items.tablier_aubin, 1);
  p.char.inventory.tablier_aubin = 1; delete l.items.tablier_aubin;
  zone.quests.tick(1);
  assert.equal(p.char.quests.tablier.s, 'rendre');
  assert.deepEqual(p.char.quests.tablier.j, ['chercher', 'rendre']);
  assert.equal(last(msgs, 'quest').kind, 'step');
  assert.equal(last(msgs, 'self').char.quests.tablier.s, 'rendre', 'la fiche (et donc le journal) suit l’étape');
  const xp = p.char.xp, gold = p.char.gold;
  talk(zone, p, 'garin', 'tablier_rendre');
  assert.equal(p.char.quests.tablier.st, 'fini');
  assert.equal(p.char.inventory.tablier_aubin, undefined, 'le tablier est rendu');
  assert.equal(p.char.xp, xp + 150);
  assert.equal(p.char.gold, gold + 12);
  const j = journalOf(p.char)[0];
  assert.equal(j.state, 'fini');
  assert.equal(j.entries.length, 3, 'deux étapes + le mot de la fin');
});

test('un objet de quête ne tombe pas pour qui n’a pas la quête', () => {
  const { zone, p } = setup();
  const z = [...zone.monsters.values()].find((m) => m.type === 'zombie');
  z.def = { ...z.def, gold: [0, 0], drops: [['tablier_aubin', 1, { quest: 'tablier', step: 'chercher' }]] };
  p.x = z.x + 1; p.y = z.y;
  zone.killMonster(p, z);
  const l = [...zone.loot.values()].find((x) => x.monster === 'zombie');
  assert.equal(l.items.tablier_aubin, undefined);
});

test('compteur de monstres : trois loups, puis le rapport à Hugues', () => {
  const { zone, p } = setup();
  talk(zone, p, 'hugues', 'loups');
  talk(zone, p, 'hugues', 'loups.oui');
  assert.equal(p.char.quests.loups.s, 'chasser');
  const loups = [...zone.monsters.values()].filter((m) => m.type === 'loup').slice(0, 3);
  for (const [i, m] of loups.entries()) {
    p.x = m.x + 1; p.y = m.y;
    zone.killMonster(p, m);
    if (i < 2) assert.equal(journalOf(p.char)[0].goal, `${i + 1} / 3`);
  }
  assert.equal(p.char.quests.loups.s, 'rapport');
  const gold = p.char.gold;
  talk(zone, p, 'hugues', 'loups_fait');
  assert.equal(p.char.quests.loups.st, 'fini');
  assert.equal(p.char.gold, gold + 15);
});

test('déclencheur de lieu : joué une seule fois, seulement si la condition est remplie', () => {
  const { zone, msgs, p } = setup();
  p.x = 44.5; p.y = 103;
  const stories = () => msgs.filter((m) => m.t === 'log' && m.kind === 'story').length;
  zone.quests.tick(1);
  assert.ok(!p.char.trig?.ruines_tablier, 'sans la quête, rien');
  zone.quests.start(p, 'tablier');
  zone.quests.tick(1);
  assert.ok(p.char.trig.ruines_tablier);
  assert.equal(stories(), 1);
  zone.quests.tick(1);
  assert.equal(stories(), 1);
});

test('à la mort, les objets de quête restent sur le défunt et ne se déposent pas', () => {
  const { zone, p } = setup();
  p.char.inventory = { tablier_aubin: 1, potion_soins: 2 };
  zone.killPlayer(p);
  assert.deepEqual(p.char.inventory, { tablier_aubin: 1 });
  const l = [...zone.loot.values()].find((x) => x.owner === p.char.name);
  assert.deepEqual(l.items, { potion_soins: 2 });
  p.dead = false; p.x = l.x; p.y = l.y; p.openLoot = l.id;
  zone.transfer(p, { id: l.id, item: 'tablier_aubin' }, false);
  assert.equal(p.char.inventory.tablier_aubin, 1);
});

test('import en ligne : quêtes et déclencheurs inconnus filtrés', () => {
  assert.deepEqual(sanitizeQuests({ tablier: { s: 'rendre', st: 'actif', n: 0, j: ['chercher', 'rendre', 'bidon'] }, faux: { s: 'x', st: 'actif' }, loups: { s: 'x', st: 'actif' } }),
    { tablier: { s: 'rendre', st: 'actif', n: 0, j: ['chercher', 'rendre'] } });
  const char = { ...buildCharacter(input), quests: { loups: { s: 'chasser', st: 'fini', n: 3, j: ['chasser'] } }, trig: { ruines_tablier: true, inconnu: true } };
  const v = validateImport(char);
  assert.ok(v.ok, v.errors.join());
  assert.equal(v.char.quests.loups.st, 'fini');
  assert.deepEqual(v.char.trig, { ruines_tablier: true });
});
