// Petites briques : jets détaillés, registre des vivants, chambre à l'auberge, écran de chapitre, actions par identifiant,
// sauvegarde rapide, export/import, infobulle, barre de raccourcis, répliques.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { validateImport } from '../shared/online.js';
import { Zone, VIVANTS } from '../server/zone.js';
import { createSaves } from '../client/saves.js';
import { barChoices, healthState, loadBar, orderBark, threatOf, tipContent } from '../client/ui-jeu.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const clerc = { ...input, name: 'Ysolde', cls: 'clerc', background: 'acolyte', bonus: { mode: 'deux', plus2: 'int', plus1: 'sag' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
function setup(inp = input) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(11), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(inp), (m) => msgs.push(m));
  return { zone, msgs, p };
}
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);

test('journal : chaque attaque montre le jet (d20 + bonus = total contre CA)', () => {
  const { zone, msgs, p } = setup();
  const m = [...zone.monsters.values()].find((x) => x.type === 'gobelin');
  p.x = m.x + 1; p.y = m.y;
  for (let i = 0; i < 12; i++) { p.cooldown = 0; zone.performAttack(p, m, { kind: 'weapon' }); if (m.dead) break; }
  const attacks = logs(msgs).filter((t) => t.startsWith('Épée longue'));
  assert.ok(attacks.length > 0);
  for (const t of attacks) assert.match(t, /\(\d+ \+ 5 = \d+ contre CA 15(, \d+ naturel)?\)/);
  zone.monsterAttack({ ...m, dead: false, sapped: false, def: m.def }, p);
  assert.match(logs(msgs).at(-1), /Gobelin pillard : Cimeterre \(\d+ \+ 4 = \d+ contre CA \d+/);
});

test('registre des vivants : annoncé à l’arrivée et au départ', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(1) });
  const chat = [];
  const a = zone.addPlayer(buildCharacter(input), (m) => m.t === 'chat' && chat.push(m.text));
  zone.addPlayer(buildCharacter(clerc), () => {});
  assert.match(chat.at(-1), new RegExp(`Registre des vivants : ${VIVANTS + 2}\\.`));
  zone.removePlayer(a);
  assert.equal(VIVANTS, 29);
});

test('l’auberge n’est plus un lieu de repos : Ysabeau parle, mais ne loue rien', () => {
  const { zone, msgs, p } = setup();
  const n = zone.npcs.npcs.get('ysabeau');
  n.hidden = false; p.x = n.x + 0.5; p.y = n.y;
  p.char.cendre = 120; p.char.hp = 1; p.char.resources.secondWind = 0;
  zone.npcs.talk(p, n.id);
  const d = msgs.filter((m) => m.t === 'dialogue').at(-1);
  assert.ok(d.topics.some((t) => t.id === 'chambre'));
  zone.npcs.talk(p, n.id, 'chambre');
  assert.match(msgs.filter((m) => m.t === 'dialogue').at(-1).text, /On se recouche/);
  assert.equal(p.char.cendre, 120, 'rien à payer');
  assert.equal(p.char.hp, 1, 'pas de repos');
  assert.equal(p.char.resources.secondWind, 0);
  assert.ok(!p.char.flags?.a_dormi, 'les morts ne se relèvent pas');
});

test('écran de chapitre : envoyé au joueur et noté sur sa fiche', () => {
  const { zone, msgs, p } = setup();
  zone.quests.apply(p, [{ chapter: ['I', 'Sonnée à rebours'] }]);
  assert.deepEqual(msgs.filter((m) => m.t === 'chapter').at(-1), { t: 'chapter', n: 'I', title: 'Sonnée à rebours' });
  assert.equal(p.char.chapter, 'I');
});

test('barre configurable : une action se lance par son identifiant, seulement si la classe l’a', () => {
  const { zone, p } = setup(clerc);
  p.char.hp = 1;
  zone.useAbility(p, 'soins', p.id);
  assert.ok(p.char.hp > 1, 'Soins lancé par son identifiant');
  const hp = p.char.hp;
  zone.useAbility(p, 'second_souffle');
  assert.equal(p.char.hp, hp, 'pas une capacité du clerc');
  p.char.hp = 1;
  zone.useAbility(p, 'fiole');
  assert.ok(p.char.hp > 1, 'fiole de cendre');
  p.char.hp = 1; p.char.inventory.potion_soins = 1;
  zone.useAbility(p, 'potion');
  assert.ok(p.char.hp > 1, 'potion trouvée, bue depuis le sac');
});

test('sauvegarde rapide : copie du personnage et du monde, puis retour en arrière', () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  let t = 0; let n = 0;
  const s = createSaves(st, { now: () => ++t, newId: () => `s${++n}` });
  const id = s.create(); s.storeChar({ name: 'Aldric', cls: 'guerrier', level: 2, xp: 400 }, id); s.storeWorld({ clock: 10 }, id);
  assert.equal(s.quickInfo(id), null);
  assert.ok(s.quickSave(id));
  s.storeChar({ name: 'Aldric', cls: 'guerrier', level: 3, xp: 950 }, id); s.storeWorld({ clock: 99 }, id);
  assert.equal(s.quickInfo(id).level, 2);
  assert.ok(s.quickLoad(id));
  assert.equal(s.loadChar().xp, 400);
  assert.equal(s.loadWorld().clock, 10);
  assert.equal(s.list()[0].level, 2, 'le résumé de la liste suit');
});

test('export puis import : nouvel emplacement validé, sans écraser l’original', () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  let n = 0;
  const s = createSaves(st, { newId: () => `s${++n}` });
  // Personnage d'avant la cendre : 350 XP (niveau 2) et 10 po, sans cendre.
  const { cendre: _c, ...vieux } = buildCharacter(input);
  const id = s.create(); s.storeChar({ ...vieux, level: 2, xp: 350, gold: 10 }, id); s.storeWorld({ clock: 7 }, id);
  const file = JSON.parse(JSON.stringify(s.exportSlot('s1')));
  assert.equal(file.format, 'brumeval-personnage');
  const r = s.importSlot(file, validateImport);
  assert.ok(r.ok, r.errors?.join());
  assert.equal(s.list().length, 2);
  assert.equal(s.loadChar().level, 2, 'le niveau acquis est conservé');
  assert.equal(s.loadChar().cendre, 50 + 100, 'XP au-delà du niveau et or devenus cendre');
  assert.equal(s.loadWorld().clock, 7);
  assert.equal(s.importSlot({ format: 'autre' }, validateImport).ok, false);
  const triche = s.importSlot({ format: 'brumeval-personnage', v: 1, char: { ...buildCharacter(input), gold: -5 } }, validateImport);
  assert.equal(triche.ok, false);
  assert.equal(s.list().length, 2);
});

test('infobulle : état de santé à la Baldur’s Gate, menace selon le personnage', () => {
  assert.equal(healthState(10, 10), 'Indemne');
  assert.equal(healthState(8, 10), 'Légèrement blessé');
  assert.equal(healthState(6, 10), 'Blessé');
  assert.equal(healthState(3, 10), 'Gravement blessé');
  assert.equal(healthState(1, 10), 'Presque mort');
  const me = buildCharacter(input);
  assert.equal(threatOf('goule', me, 13).label, 'Redoutable');
  assert.equal(threatOf('loup', me, 120).label, 'Facile');
  const t = tipContent({ kind: 'monster', data: { name: 'Zombie', type: 'zombie', hp: 6, hpMax: 20 } }, me, 13);
  assert.deepEqual(t.lines, ['Gravement blessé']);
  assert.ok(t.threat);
  assert.equal(tipContent({ kind: 'loot', data: { empty: true } }, me, 13), null);
});

test('barre de raccourcis : actions proposées par classe, valeurs par défaut', () => {
  assert.deepEqual(barChoices('guerrier'), ['second_souffle', 'fougue', 'fiole', 'potion']);
  assert.deepEqual(barChoices('magicien'), ['projectile_magique', 'mains_brulantes', 'fracassement', 'arme', 'fiole', 'potion']);
  // La potion n'est proposée qu'à qui en porte une (butin rare : elles ne se vendent plus).
  assert.deepEqual(barChoices('guerrier', buildCharacter(input)), ['second_souffle', 'fougue', 'fiole']);
  // Le clerc attaque à la Flamme sacrée (automatique) ; la masse reste dans la barre. L'arbalète légère part dans le
  // sac ; prise en main, elle ajoute « Tir à l'arbalète ».
  const c = buildCharacter(clerc);
  // Arme spirituelle (sort du 2e niveau) : dans la barre, mais l'arbalète équipée passe d'abord tant qu'elle est verrouillée.
  assert.deepEqual(loadBar(c), ['soins', 'arme', 'fiole', 'arme_spirituelle']);
  c.equipment = { torse: c.equipment.torse, distance: { id: 'arbalete_legere' } };
  assert.deepEqual(loadBar(c), ['soins', 'arme', 'fiole', 'tir_arbalete']);
  assert.deepEqual(loadBar({ ...c, level: 3 }), ['soins', 'arme', 'fiole', 'arme_spirituelle']);
  assert.deepEqual(barChoices('clerc'), ['soins', 'arme', 'arme_spirituelle', 'fiole', 'potion']);
});

test('répliques : pas à chaque ordre, et jamais deux de suite trop vite', () => {
  assert.equal(orderBark('move', 'guerrier', 100000, () => 0.9), null, 'tirage raté');
  const a = orderBark('attack', 'guerrier', 200000, () => 0.1);
  assert.ok(a);
  assert.equal(orderBark('attack', 'guerrier', 201000, () => 0.1), null, 'trop tôt');
  assert.ok(orderBark('attack', 'clerc', 220000, () => 0.1));
});
