// Le réveil : première scène jouable (docs/narration/pitch-introduction.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { fragmentOf } from '../shared/lore.js';
import { validateImport } from '../shared/online.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Ysolde', species: 'humain', cls: 'clerc', background: 'acolyte', portrait: 'humaine_pretresse',
  scores: { for: 13, dex: 10, con: 14, int: 8, sag: 15, cha: 12 }, bonus: { mode: 'deux', plus2: 'sag', plus1: 'cha' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup(char = { ...buildCharacter(input), prologue: true }) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const msgs = [];
  const p = zone.addPlayer(char, (m) => msgs.push(m));
  return { zone, msgs, p };
}
const last = (msgs, t) => msgs.filter((m) => m.t === t).at(-1);
const say = (zone, p, topic) => zone.handle(p, { t: 'talk', id: 'n_aldegonde', topic });

test('un monde neuf commence la nuit du 1er jour de la Lune du Glas, an 8', () => {
  const { zone } = setup();
  const c = zone.calendar();
  assert.equal(c.lune, 'Lune du Glas');
  assert.equal(c.day, 1);
  assert.equal(c.year, 8);
  assert.equal(c.period, 'nuit');
});

test('couché dans le linceul : le premier ordre le relève, puis Aldegonde parle la première', () => {
  const { zone, msgs, p } = setup();
  assert.equal(p.lying, true);
  assert.deepEqual({ x: p.x, y: p.y }, world.respawn, 'dans l’église, devant le chœur');
  zone.broadcastState();
  assert.equal(last(msgs, 'state').players.find((x) => x.id === p.id).lying, true);
  zone.handle(p, { t: 'move', x: p.x + 3, y: p.y });
  assert.equal(p.lying, false);
  assert.equal(p.path.length, 0, 'le clic relève, il ne fait pas marcher');
  zone.handle(p, { t: 'move', x: p.x + 3, y: p.y });
  assert.equal(p.path.length, 0, 'pas de marche pendant qu’il se relève');
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  const d = last(msgs, 'dialogue');
  assert.equal(d.name, 'Mère Aldegonde');
  assert.match(d.text, /Ne secouez pas la cendre/);
  assert.ok(d.replies.some((r) => r.id === 'reveil.prie'), 'la question du clerc');
});

test('la scène : questions dans l’ordre qu’on veut, le huitième drap, la fiole, puis les objectifs', () => {
  const { zone, msgs, p } = setup();
  zone.handle(p, { t: 'move', x: p.x, y: p.y });
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  say(zone, p, 'reveil.mort');
  let d = last(msgs, 'dialogue');
  assert.match(d.text, /ce n'est plus une condition/);
  assert.ok(!d.replies.some((r) => r.id.endsWith('.mort')), 'une question posée ne revient pas');
  say(zone, p, 'reveil.mort.autres');
  say(zone, p, 'reveil.mort.autres.silence');
  d = last(msgs, 'dialogue');
  assert.match(d.after, /huitième drap/);
  say(zone, p, 'reveil.mort.autres.silence.fiole');
  p.char.hp = 1;
  say(zone, p, 'reveil.mort.autres.silence.fiole.boire');
  const c = p.char;
  assert.equal(c.hp, p.stats.hpMax, 'la fiole soigne');
  assert.ok(c.flags.communion && c.flags.reveil_fini);
  assert.equal(c.inventory.lettre_regent, 1);
  assert.ok(c.notes.includes('registre_reveil') && c.notes.includes('lettre_regent'));
  assert.equal(c.quests.les_six.st, 'actif');
  assert.equal(c.quests.lettre.st, 'actif');
  // La scène est finie : Aldegonde ne la rejoue pas, à la reconnexion non plus.
  assert.ok(!last(msgs, 'dialogue').topics.some((t) => t.id === 'reveil'));
  const again = setup(c);
  assert.equal(again.p.lying, undefined);
});

test('refuser la fiole : ni soins ni communion, mais la scène se termine', () => {
  const { zone, p } = setup();
  zone.handle(p, { t: 'dir', x: 1, y: 0 });
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  say(zone, p, 'reveil.silence');
  say(zone, p, 'reveil.silence.fiole');
  p.char.hp = 1;
  say(zone, p, 'reveil.silence.fiole.refuser');
  assert.equal(p.char.hp, 1);
  assert.ok(!p.char.flags.communion);
  assert.ok(p.char.flags.reveil_fini);
});

test('la lettre montrée à Garin ; Hugues et Bertil reconnaissent le Rendu', () => {
  const { zone, msgs, p } = setup();
  zone.handle(p, { t: 'move', x: p.x, y: p.y });
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  say(zone, p, 'reveil.silence'); say(zone, p, 'reveil.silence.fiole'); say(zone, p, 'reveil.silence.fiole.refuser');
  const near = (key) => { const n = zone.npcs.npcs.get(key); n.hidden = false; p.x = n.x + 0.5; p.y = n.y; return n; };
  near('garin');
  zone.npcs.talk(p, 'n_garin', 'lettre');
  assert.equal(p.char.quests.lettre.st, 'fini');
  assert.equal(p.char.inventory.lettre_regent, 1, 'il ne garde pas la lettre');
  near('hugues');
  zone.npcs.talk(p, 'n_hugues');
  assert.match(last(msgs, 'dialogue').text, /Vingt-neuf/);
  near('bertil');
  zone.npcs.talk(p, 'n_bertil');
  assert.match(last(msgs, 'dialogue').text, /je t'ai couché/);
});

test('ancien personnage ou personnage importé déjà réveillé : pas de scène', () => {
  const { p } = setup(buildCharacter(input));
  assert.equal(p.lying, undefined);
  const v = validateImport({ ...buildCharacter(input), flags: { reveil_fini: true } });
  assert.equal(v.char.prologue, false);
  const neuf = validateImport({ ...buildCharacter(input), prologue: true });
  assert.equal(neuf.char.prologue, true);
});

test('la page du registre porte le nom du personnage, accordé', () => {
  const f = fragmentOf('registre_reveil', buildCharacter(input));
  assert.match(f.text, /Ysolde, trouvée sous la neige/);
  assert.match(f.text, /Rouverte/);
});
