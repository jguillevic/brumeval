// Pause tactique (façon Baldur's Gate 1) : la simulation se fige vraiment, la reprise ne rattrape rien,
// les droits de pause en ligne et les pauses automatiques.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { AUTO_PAUSES, sanitizeAutoPause } from '../server/pause.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const makeZone = (opts = {}) => new Zone('t', world, { onSave: () => {}, rng: rng(11), startHour: 10, ...opts });
const join = (zone, name = 'Aldric', msgs = []) => zone.addPlayer(buildCharacter({ ...input, name }), (m) => msgs.push(m));

// Photographie de tout ce qui bouge dans la zone.
function snapshot(zone, p) {
  return JSON.stringify({
    time: zone.time, clock: zone.clock, weather: zone.weather.save(),
    monsters: [...zone.monsters.values()].map((m) => [m.id, m.x, m.y, m.hp, m.cooldown, m.wanderIn, m.dead]),
    npcs: [...zone.npcs.npcs.values()].map((n) => [n.id, n.x, n.y, n.hidden, n.idleIn]),
    player: [p.x, p.y, p.char.hp, p.cooldown, p.inCombatFor, p.outOfCombat],
    loot: [...zone.loot.keys()],
  });
}

test('pause : rien ne bouge (monstres, horloge, villageois, PV)', () => {
  const zone = makeZone({ solo: true });
  const p = join(zone);
  p.stats.hpMax = 999; p.char.hp = 999;
  // Au contact des squelettes, en plein combat.
  const sk = [...zone.monsters.values()].find((m) => m.type === 'squelette');
  p.x = sk.x + 1; p.y = sk.y;
  zone.handle(p, { t: 'target', id: sk.id });
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  zone.handle(p, { t: 'pause', on: true });
  assert.ok(zone.pause.paused);
  const before = snapshot(zone, p);
  const villageoisMoved = [...zone.npcs.npcs.values()].some((n) => n.path?.length);
  assert.ok(villageoisMoved, 'des villageois sont en chemin au moment de la pause');
  for (let i = 0; i < 300; i++) zone.tick(0.1);
  assert.equal(snapshot(zone, p), before, 'trente secondes de pause ne changent rien');
});

test('pause : la reprise ne fait pas de saut', () => {
  const zone = makeZone({ solo: true });
  const p = join(zone);
  for (let i = 0; i < 5; i++) zone.tick(0.1);
  p.cooldown = 1;
  const t0 = zone.time, c0 = zone.clock;
  zone.handle(p, { t: 'pause' });
  for (let i = 0; i < 600; i++) zone.tick(0.25); // une longue pause, avec des dt bornés comme dans la boucle réelle
  zone.handle(p, { t: 'pause' });
  assert.equal(zone.pause.paused, false);
  zone.tick(0.1);
  assert.ok(Math.abs(zone.time - t0 - 0.1) < 1e-9, 'le temps simulé n\'avance que d\'un tick');
  assert.ok(Math.abs(zone.clock - c0 - 6) < 1e-6, 'l\'horloge du jour n\'avance que d\'une minute de jeu par seconde');
  assert.ok(Math.abs(p.cooldown - 0.9) < 1e-9, 'le temps de recharge reprend où il en était');
});

test('pause : aucune attaque ne se résout, les ordres sont exécutés à la reprise', () => {
  const zone = makeZone({ solo: true });
  const msgs = [];
  const p = join(zone, 'Aldric', msgs);
  p.stats.hpMax = 999; p.char.hp = 500;
  const sk = [...zone.monsters.values()].find((m) => m.type === 'squelette');
  p.x = sk.x + 1; p.y = sk.y;
  zone.handle(p, { t: 'pause', on: true });
  zone.handle(p, { t: 'target', id: sk.id });     // clic sur le squelette
  zone.handle(p, { t: 'ability', key: '1' });      // Second souffle (guerrier)
  const hp = sk.hp, slots = p.char.resources.secondWind;
  for (let i = 0; i < 50; i++) zone.tick(0.1);
  assert.equal(sk.hp, hp, 'pas de coup porté pendant la pause');
  assert.equal(p.char.hp, 500, 'pas de soin pendant la pause');
  assert.equal(p.char.resources.secondWind, slots);
  assert.equal(p.target, sk.id, 'la cible choisie pendant la pause est retenue');
  zone.handle(p, { t: 'pause', on: false });
  assert.ok(p.char.hp > 500, 'le Second souffle part à la reprise');
  for (let i = 0; i < 3; i++) zone.tick(0.1);
  assert.ok(msgs.some((m) => m.t === 'fx' && m.src === p.id && m.dst === sk.id), 'l\'attaque part à la reprise');
});

test('pause en ligne : n\'importe quel joueur fige toute la partie, le chat dit qui', () => {
  const zone = makeZone();
  const chat = [];
  const a = join(zone, 'Aldric', chat);
  const b = join(zone, 'Bram', []);
  zone.handle(b, { t: 'pause' });
  assert.ok(zone.pause.paused);
  assert.ok(chat.some((m) => m.t === 'chat' && /Bram met la partie en pause/.test(m.text)));
  const before = snapshot(zone, a);
  for (let i = 0; i < 50; i++) zone.tick(0.1);
  assert.equal(snapshot(zone, a), before);
  zone.handle(a, { t: 'pause' });
  assert.equal(zone.pause.paused, false);
  assert.ok(chat.some((m) => m.t === 'chat' && /Aldric relance la partie/.test(m.text)));
});

test('pause en ligne : droits réservés à l\'hôte (variable ou commande de MJ)', () => {
  const zone = makeZone({ pauseRights: 'hote', isGM: (p) => p.char.name === 'Ysolde' });
  const bramMsgs = [];
  const a = join(zone, 'Aldric');
  const b = join(zone, 'Bram', bramMsgs);
  const mj = join(zone, 'Ysolde');
  zone.handle(b, { t: 'pause' });
  assert.equal(zone.pause.paused, false, 'un invité ne peut pas figer la partie');
  assert.ok(bramMsgs.some((m) => m.t === 'log' && m.kind === 'warn' && /hôte/.test(m.text)));
  zone.handle(a, { t: 'pause' });
  assert.ok(zone.pause.paused, 'le premier connecté est l\'hôte');
  zone.handle(mj, { t: 'pause' });
  assert.equal(zone.pause.paused, false, 'un MJ peut relancer');
  zone.handle(mj, { t: 'chat', text: '/pause-droits tous' });
  zone.handle(b, { t: 'pause' });
  assert.ok(zone.pause.paused, 'après /pause-droits tous, chacun peut');
  zone.handle(b, { t: 'chat', text: '/pause-droits hote' });
  assert.equal(zone.pause.rights, 'tous', 'seul un MJ change les droits');
});

test('pause automatique : ennemi en vue (et rien si elle est désactivée)', () => {
  const zone = makeZone({ solo: true });
  const p = join(zone);
  const sk = [...zone.monsters.values()].find((m) => m.type === 'squelette');
  // Loin de tout, puis à neuf cases d'un squelette : hors de sa portée d'agression, mais en vue.
  p.x = world.respawn.x; p.y = world.respawn.y;
  zone.handle(p, { t: 'autopause', prefs: { enemy: false } });
  zone.tick(0.1);
  p.x = sk.x + 9; p.y = sk.y;
  zone.tick(0.1);
  assert.equal(zone.pause.paused, false, 'désactivée : pas de pause');

  const zone2 = makeZone({ solo: true });
  const msgs = [];
  const q = join(zone2, 'Aldric', msgs);
  zone2.handle(q, { t: 'autopause', prefs: { enemy: true, wounded: true, kill: true, ability: true } });
  zone2.tick(0.1);
  assert.equal(zone2.pause.paused, false, 'aucun ennemi en vue depuis le temple');
  const sk2 = [...zone2.monsters.values()].find((m) => m.type === 'squelette');
  q.x = sk2.x + 9; q.y = sk2.y;
  zone2.tick(0.1);
  assert.ok(zone2.pause.paused, 'un squelette en vue fige la partie');
  assert.equal(zone2.pause.state.reason, 'enemy');
  assert.ok(msgs.some((m) => m.t === 'pause' && m.paused?.reason === 'enemy'));
  // Le même ennemi ne redéclenche pas la pause tant qu'il reste en vue.
  zone2.handle(q, { t: 'pause', on: false });
  zone2.tick(0.1);
  assert.equal(zone2.pause.paused, false);
});

test('pause automatique : gravement blessé, cible tuée ; en ligne elle fige tout le monde', () => {
  const zone = makeZone();
  const chat = [];
  const a = join(zone, 'Aldric', chat);
  const b = join(zone, 'Bram');
  zone.handle(b, { t: 'autopause', prefs: { wounded: true, kill: true } });
  b.char.hp = b.stats.hpMax;
  zone.damagePlayer(b, b.stats.hpMax - 1);
  assert.ok(zone.pause.paused, 'Bram passe sous 25 % : la partie se fige');
  assert.equal(zone.pause.state.reason, 'wounded');
  assert.ok(chat.some((m) => m.t === 'chat' && /Pause automatique pour Bram/.test(m.text)), 'Aldric voit pourquoi');
  zone.handle(a, { t: 'pause', on: false });
  const wolf = [...zone.monsters.values()].find((m) => m.type === 'loup');
  zone.killMonster(b, wolf);
  assert.equal(zone.pause.state?.reason, 'kill');
});

test('pauses automatiques : toutes désactivées par défaut (pause manuelle seule), en solo comme en ligne', async () => {
  const { AUTO_DEFAULTS } = await import('../client/pause-ui.js');
  assert.deepEqual(Object.keys(AUTO_DEFAULTS).sort(), Object.keys(AUTO_PAUSES).sort());
  assert.ok(Object.values(AUTO_DEFAULTS).every((v) => v === false), 'client : aucune pause automatique par défaut');
  assert.ok(Object.values(sanitizeAutoPause(undefined)).every((v) => v === false), 'serveur : aucune sans réglages');

  for (const solo of [true, false]) {
    const zone = makeZone({ solo });
    const p = join(zone);
    // Le client envoie ses défauts, comme au démarrage.
    zone.handle(p, { t: 'autopause', prefs: AUTO_DEFAULTS });
    const sk = [...zone.monsters.values()].find((m) => m.type === 'squelette');
    p.x = sk.x + 9; p.y = sk.y;
    zone.tick(0.1);
    p.char.hp = p.stats.hpMax;
    zone.damagePlayer(p, p.stats.hpMax - 1);
    const wolf = [...zone.monsters.values()].find((m) => m.type === 'loup');
    zone.killMonster(p, wolf);
    zone.autoPause(p, 'ability', 'Second souffle');
    assert.equal(zone.pause.paused, false, `${solo ? 'solo' : 'en ligne'} : rien ne fige la partie de lui-même`);
  }
});

test('pause à l\'ouverture du sac : solo seulement, reprise seulement si c\'est elle qui a figé la partie', () => {
  const zone = makeZone({ solo: true });
  const p = join(zone);
  zone.handle(p, { t: 'bagopen', open: true });
  assert.equal(zone.pause.paused, false, 'réglage décoché : rien ne se fige');
  zone.handle(p, { t: 'autopause', prefs: { bag: true } });
  zone.handle(p, { t: 'bagopen', open: true });
  assert.equal(zone.pause.state?.reason, 'bag');
  zone.handle(p, { t: 'bagopen', open: false });
  assert.equal(zone.pause.paused, false, 'la fermeture du sac relance la partie');
  // Pause manuelle déjà en place : la fermeture du sac ne la lève pas.
  zone.handle(p, { t: 'pause', on: true });
  zone.handle(p, { t: 'bagopen', open: true });
  zone.handle(p, { t: 'bagopen', open: false });
  assert.equal(zone.pause.paused, true);
  // En ligne : aucune pause du sac.
  const ligne = makeZone({ solo: false });
  const q = join(ligne);
  ligne.handle(q, { t: 'autopause', prefs: { bag: true } });
  ligne.handle(q, { t: 'bagopen', open: true });
  assert.equal(ligne.pause.paused, false);
});
