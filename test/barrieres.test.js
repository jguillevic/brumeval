// Barrières d'erreur (tech-2) et verrou d'onglet (tech-1) : un bug n'arrête plus la partie, un personnage
// ne s'ouvre que dans un seul onglet, le monde du serveur ne s'écrit jamais à moitié.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { writeAtomic } from '../server/ecriture.js';
import { lockSlot } from '../client/verrou.js';
import { reportError, setSaveHook } from '../client/barriere.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

// console.error remplacé le temps d'un test : les erreurs journalisées sont comptées, pas affichées.
function quietErrors(t) {
  const logged = [];
  const orig = console.error;
  console.error = (...a) => logged.push(a);
  t.after(() => { console.error = orig; });
  return logged;
}
function setup(opts = {}) {
  const faults = [];
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(7), startHour: 10, onFault: (label) => faults.push(label), ...opts });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  return { zone, p, msgs, faults };
}
const states = (msgs) => msgs.filter((m) => m.t === 'state' || m.t === 'sd').length;

test('tick : un monstre qui lève une exception est mis hors jeu, la partie continue et l’état est diffusé', (t) => {
  const logged = quietErrors(t);
  const { zone, msgs, faults } = setup();
  const fautif = [...zone.monsters.values()].find((m) => !m.dead);
  const tickMonster = zone.tickMonster.bind(zone);
  zone.tickMonster = (m, dt) => { if (m === fautif && !m.dead) throw new Error('bug de monstre'); return tickMonster(m, dt); };
  const avant = states(msgs), horloge = zone.clock;
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  assert.ok(states(msgs) - avant >= 20, 'chaque tick diffuse encore l’état');
  assert.ok(zone.clock > horloge, 'le temps avance');
  assert.ok(fautif.dead, 'le monstre fautif est hors jeu');
  assert.ok(fautif.respawnAt > zone.clock, 'il reviendra plus tard, neuf');
  assert.equal(faults.length, 1, 'journalisé une fois');
  assert.equal(logged.length, 1);
});

test('tick : une exception répétée dans un sous-système (PNJ) est journalisée une fois, le reste avance', (t) => {
  const logged = quietErrors(t);
  const { zone, msgs, faults } = setup();
  zone.npcs.tick = () => { throw new Error('PNJ cassé'); };
  let quetes = 0;
  const qt = zone.quests.tick.bind(zone.quests);
  zone.quests.tick = (dt) => { quetes++; return qt(dt); };
  const avant = states(msgs);
  for (let i = 0; i < 30; i++) zone.tick(0.1);
  assert.equal(quetes, 30, 'les quêtes avancent malgré les PNJ');
  assert.ok(states(msgs) - avant >= 30);
  assert.deepEqual(faults, ['PNJ']);
  assert.equal(logged.length, 1);
});

test('tick : une minuterie fautive n’empêche pas les suivantes', (t) => {
  quietErrors(t);
  const { zone } = setup();
  let ok = false;
  zone.after(0.05, () => { throw new Error('minuterie'); });
  zone.after(0.05, () => { ok = true; });
  zone.tick(0.1);
  assert.ok(ok);
});

test('handle : une commande qui lève une exception est perdue, pas la partie ; le joueur est prévenu', (t) => {
  quietErrors(t);
  const { zone, p, msgs, faults } = setup();
  zone.handlePause = (pl, msg) => { if (msg.t === 'boum') throw new Error('commande cassée'); return false; };
  assert.doesNotThrow(() => zone.handle(p, { t: 'boum' }));
  assert.deepEqual(faults, ['commande « boum »']);
  assert.ok(msgs.some((m) => JSON.stringify(m).includes('erreur interne')), 'avertissement au joueur');
  assert.doesNotThrow(() => zone.tick(0.1));
});

test('serveur : world.json s’écrit d’un coup (fichier temporaire puis renommé), un échec ne lève rien', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brumeval-'));
  const file = join(dir, 'monde.json');
  writeFileSync(file, '{"clock":1}');
  assert.ok(writeAtomic(file, '{"clock":2}'));
  assert.equal(readFileSync(file, 'utf8'), '{"clock":2}');
  assert.deepEqual(readdirSync(dir), ['monde.json'], 'aucun fichier temporaire ne traîne');
  const logs = [];
  assert.equal(writeAtomic(join(dir, 'absent', 'monde.json'), '{}', { log: (m) => logs.push(m) }), false);
  assert.equal(logs.length, 1);
  assert.equal(readFileSync(file, 'utf8'), '{"clock":2}', 'l’ancien monde est intact');
});

// navigator.locks factice, partagé par deux « onglets » (deux appels avec le même gestionnaire).
function fakeLocks() {
  const held = new Set();
  return {
    request(name, opts, cb) {
      if (!held.has(name)) { held.add(name); cb({ name }); return Promise.resolve(); }
      if (opts.ifAvailable) { cb(null); return Promise.resolve(); }
      return new Promise((_, reject) => opts.signal?.addEventListener('abort', () => reject(new DOMException('délai', 'AbortError'))));
    },
  };
}

test('verrou : un personnage déjà ouvert ailleurs est refusé, un autre reste libre', async () => {
  const locks = fakeLocks();
  assert.equal(await lockSlot('x1', { locks }), true);
  // Un autre onglet (même gestionnaire de verrous, autre page) : simulé en demandant directement le même nom.
  let refuse = null;
  await locks.request('brumeval-perso-x1', { ifAvailable: true }, (l) => { refuse = l; });
  assert.equal(refuse, null, 'le verrou est tenu');
  assert.equal(await lockSlot('x2', { locks, wait: 50 }), true);
  // Emplacement tenu par un autre onglet : refus après l'attente.
  const autre = fakeLocks();
  await autre.request('brumeval-perso-x3', {}, () => new Promise(() => {}));
  assert.equal(await lockSlot('x3', { locks: autre, wait: 50 }), false);
});

test('barrière du client : sauvegarde puis bandeau, une fois par minute au plus', (t) => {
  quietErrors(t);
  let saves = 0;
  setSaveHook(() => { saves++; return true; });
  reportError(new Error('a'), { now: 10_000_000 });
  reportError(new Error('b'), { now: 10_000_500 });
  assert.equal(saves, 1);
  reportError(new Error('c'), { now: 10_070_000 });
  assert.equal(saves, 2);
  setSaveHook(() => { throw new Error('sauvegarde cassée'); });
  assert.doesNotThrow(() => reportError(new Error('d'), { now: 10_200_000 }));
  setSaveHook(null);
});
