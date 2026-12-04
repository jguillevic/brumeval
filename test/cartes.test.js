// Plusieurs cartes (docs/BACKLOG.md, monde-3, monde-4, tech-8) : passage d'une carte à l'autre, mort ailleurs,
// sauvegarde par carte, migration des positions, et deux joueurs sur deux cartes en ligne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { MAIN_MAP, MAPS, buildWorld } from '../shared/map.js';
import { PLACES_BY_MAP, at } from '../shared/lieux.js';
import { CARTE_PRINCIPALE, migrer } from '../shared/migrations.js';
import { StateEncoder, validateImport } from '../shared/online.js';
import { createFog, decodeFogs, encodeFog, encodeFogs, fogOf, markSeen, isSeen } from '../shared/brouillard.js';
import { lireNotesCartes, serialiserNotes, serialiserNotesCartes } from '../shared/notes-carte.js';
import { DAY } from '../shared/calendar.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const char = (name = 'Aldric') => buildCharacter({ ...input, name });
const inbox = () => { const msgs = []; const send = (m) => msgs.push(m); send.msgs = msgs; return send; };
const lastState = (send) => send.msgs.filter((m) => m.t === 'state').at(-1);
const run = (zone, seconds) => { for (let t = 0; t < seconds; t += 0.1) zone.tick(0.1); };
const gmZone = (opts = {}) => new Zone('t', world, { onSave: () => {}, rng: rng(11), startHour: 10, isGM: () => true, ...opts });

test('registre des cartes : la carte principale, et la salle d’essai derrière le debug', () => {
  assert.equal(MAIN_MAP, CARTE_PRINCIPALE, 'shared/migrations.js et shared/map.js parlent de la même carte');
  assert.ok(MAPS[MAIN_MAP] && !MAPS[MAIN_MAP].debug);
  assert.ok(MAPS.essai?.debug, 'la salle d’essai n’est pas une vraie carte');
  for (const id of Object.keys(MAPS)) {
    const w = buildWorld(id);
    assert.equal(w.id, id);
    assert.equal(w.version, MAPS[id].version);
    // Deux constructions ne partagent rien (pas d'état de module).
    const again = buildWorld(id);
    assert.notEqual(w.tiles, again.tiles);
    assert.deepEqual(w.spawns.map((s) => s.id), again.spawns.map((s) => s.id));
  }
});

test('lieux nommés : chaque lieu de chaque carte est praticable, at() refuse un nom inconnu', () => {
  for (const [id, places] of Object.entries(PLACES_BY_MAP)) {
    const w = buildWorld(id);
    for (const [name, p] of Object.entries(places)) {
      assert.ok(w.walkable(Math.floor(p.x), Math.floor(p.y)), `${id}/${name}`);
    }
  }
  assert.throws(() => at('nulle_part'));
  assert.deepEqual(at('arrivee', 'essai'), PLACES_BY_MAP.essai.arrivee);
});

test('points d’apparition : un identifiant stable et unique par carte', () => {
  for (const id of Object.keys(MAPS)) {
    const ids = buildWorld(id).spawns.map((s) => s.id);
    assert.ok(ids.every((x) => typeof x === 'string' && x), `${id} : tous identifiés`);
    assert.equal(new Set(ids).size, ids.length, `${id} : pas de doublon`);
  }
});

test('passages : chaque passage mène à une case praticable de l’autre carte, et l’on peut atteindre son entrée', () => {
  for (const id of Object.keys(MAPS)) {
    const w = buildWorld(id);
    for (const ps of w.passages) {
      assert.ok(MAPS[ps.to.map], `${ps.id} : carte d’arrivée connue`);
      const dest = buildWorld(ps.to.map);
      assert.ok(dest.walkable(Math.floor(ps.to.x), Math.floor(ps.to.y)), `${ps.id} : arrivée praticable`);
      assert.ok(w.walkable(ps.entry.x, ps.entry.y), `${ps.id} : entrée praticable`);
    }
  }
});

test('aller et retour : /carte mène à la salle d’essai, l’escalier ramène aux ruines', () => {
  const zone = gmZone();
  const send = inbox();
  const p = zone.addPlayer(char(), send);
  zone.handle(p, { t: 'chat', text: '/carte essai' });
  assert.equal(p.map, 'essai');
  assert.ok(send.msgs.some((m) => m.t === 'map' && m.map === 'essai'), 'le client est prévenu');
  zone.tick(0.1);
  assert.equal(lastState(send).me.map, 'essai');
  assert.equal(lastState(send).me.region, 'Salle d’essai');
  // Retour par l'escalier (commande « door », comme une porte de bâtiment).
  zone.handle(p, { t: 'door', id: 'essai_sortie' });
  run(zone, 3);
  assert.equal(p.map, MAIN_MAP);
  const ruines = at('ruines_porte');
  assert.ok(Math.hypot(p.x - ruines.x, p.y - ruines.y) < 1.5, 'on ressort devant les ruines du Glas');
  assert.equal(lastState(send).me.map, MAIN_MAP);
});

test('sur une carte de MJ seulement : un joueur ordinaire ne peut pas y aller', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(12), startHour: 10 });
  const p = zone.addPlayer(char(), () => {});
  zone.handle(p, { t: 'chat', text: '/carte essai' });
  assert.equal(p.map ?? MAIN_MAP, MAIN_MAP);
});

test('mourir sur la salle d’essai : la dépouille y reste, on se relève à la Veille dans le monde ouvert', () => {
  const zone = gmZone();
  const send = inbox();
  const p = zone.addPlayer(char(), send);
  zone.handle(p, { t: 'chat', text: '/carte essai' });
  zone.killPlayer(p);
  const corpse = [...zone.loot.values()].find((l) => l.corpse && l.owner === 'Aldric');
  assert.equal(corpse.map, 'essai');
  run(zone, 5);
  assert.equal(p.dead, false);
  assert.equal(p.map, MAIN_MAP);
  assert.ok(send.msgs.some((m) => m.t === 'map' && m.map === MAIN_MAP), 'la scène revient au monde ouvert');
  assert.ok(Math.hypot(p.x - world.respawn.x, p.y - world.respawn.y) < 0.01);
  // La dépouille n'est pas visible depuis le monde ouvert.
  assert.ok(!lastState(send).loot.some((l) => l.id === corpse.id));
  // On redescend la chercher : elle est là.
  zone.handle(p, { t: 'chat', text: '/carte essai' });
  zone.tick(0.1);
  assert.ok(lastState(send).loot.some((l) => l.id === corpse.id));
});

test('migration v4 : une position sans carte est dans le monde ouvert', () => {
  const c = char();
  c.v = 3; c.pos = { x: 50.5, y: 60.5, v: 2 };
  migrer(c);
  assert.deepEqual(c.pos, { x: 50.5, y: 60.5, v: 2, map: CARTE_PRINCIPALE });
  const sans = char(); sans.v = 3; sans.pos = null;
  migrer(sans);
  assert.equal(sans.pos, null);
  // Import en ligne : une carte au nom illisible devient la carte principale.
  const imp = char(); imp.pos = { map: '../etc', x: 50.5, y: 60.5, v: 2 };
  const v = validateImport(JSON.parse(JSON.stringify(imp)));
  assert.equal(v.char.pos?.map ?? CARTE_PRINCIPALE, CARTE_PRINCIPALE);
});

test('sauvegarde par carte : on reprend sur la salle d’essai, ou à la Veille si la carte a changé de version', () => {
  const zone = gmZone();
  let saved = null;
  const p = zone.addPlayer(char(), () => {});
  zone.onSave = (c) => { saved = structuredClone(c); };
  zone.handle(p, { t: 'chat', text: '/carte essai' });
  p.x = 6.5; p.y = 6.5;
  zone.saveAll();
  assert.equal(saved.pos.map, 'essai');
  assert.equal(saved.pos.v, MAPS.essai.version);
  const z2 = gmZone();
  const p2 = z2.addPlayer(saved, () => {});
  assert.equal(p2.map, 'essai');
  assert.deepEqual([p2.x, p2.y], [6.5, 6.5]);
  // Version périmée : retour à la Veille.
  const z3 = gmZone();
  const p3 = z3.addPlayer({ ...structuredClone(saved), pos: { ...saved.pos, v: 999 } }, () => {});
  assert.equal(p3.map, MAIN_MAP);
  // Carte disparue : retour à la Veille.
  const z4 = gmZone();
  const p4 = z4.addPlayer({ ...structuredClone(saved), pos: { ...saved.pos, map: 'crypte_disparue' } }, () => {});
  assert.equal(p4.map, MAIN_MAP);
});

test('monstres tués : sauvegardés par identifiant, carte et version ; l’ancien format reste lu', () => {
  let saved = null;
  const zone = gmZone({ onSaveWorld: (w) => { saved = structuredClone(w); } });
  const p = zone.addPlayer(char(), () => {});
  zone.handle(p, { t: 'chat', text: '/carte essai' });
  const sq = [...zone.monsters.values()].find((m) => m.map === 'essai');
  const loup = [...zone.monsters.values()].find((m) => m.map === MAIN_MAP);
  zone.killMonster(p, sq); zone.killMonster(p, loup);
  zone.saveAll();
  const ess = saved.respawns.find((r) => r.map === 'essai');
  assert.deepEqual(Object.keys(ess).sort(), ['at', 'id', 'map', 'v']);
  assert.equal(ess.id, 'essai_squelettes');
  assert.equal(ess.v, MAPS.essai.version);
  // Rechargement : la salle n'est construite qu'à la visite, ses morts attendent jusque-là, et restent dans la sauvegarde.
  const deadOn = (z, map) => [...z.monsters.values()].filter((m) => m.map === map && m.dead).length;
  let resaved = null;
  const z2 = gmZone({ world: saved, onSaveWorld: (w) => { resaved = structuredClone(w); } });
  assert.equal(deadOn(z2, MAIN_MAP), 1);
  z2.saveAll();
  assert.ok(resaved.respawns.some((r) => r.map === 'essai'), 'pas oublié en route');
  const q = z2.addPlayer(char('Bertrade'), () => {});
  z2.handle(q, { t: 'chat', text: '/carte essai' });
  assert.equal(deadOn(z2, 'essai'), 1);
  z2.clock = saved.clock + 7 * DAY; z2.tick(0.1);
  assert.equal(deadOn(z2, 'essai'), 0);
  // Une autre version de la carte : le mort est oublié, le monstre est là tout de suite.
  const z3 = gmZone({ world: { ...saved, respawns: saved.respawns.map((r) => ({ ...r, v: r.v + 1 })) } });
  assert.equal(deadOn(z3, MAIN_MAP), 0);
  // Ancien format { s: indice } : le monde ouvert.
  const z4 = gmZone({ world: { clock: saved.clock, respawns: [{ s: 0, at: saved.clock + DAY }] } });
  assert.equal(deadOn(z4, MAIN_MAP), 1);
});

test('brouillard et notes : un par carte, l’ancien format est celui du monde ouvert', () => {
  const ancien = createFog(world.W, world.H);
  markSeen(ancien, 10, 10);
  const fogs = decodeFogs(encodeFog(ancien));
  assert.ok(isSeen(fogOf(fogs, MAIN_MAP, world.W, world.H), 10, 10));
  const essai = fogOf(fogs, 'essai', 14, 14);
  assert.ok(!isSeen(essai, 10, 10), 'la salle a son propre brouillard');
  markSeen(essai, 3, 3);
  const back = decodeFogs(JSON.parse(JSON.stringify(encodeFogs(fogs))));
  assert.ok(isSeen(fogOf(back, 'essai', 14, 14), 3, 3));
  assert.ok(isSeen(fogOf(back, MAIN_MAP, world.W, world.H), 10, 10));

  const old = serialiserNotes([{ id: 1, x: 5, y: 5, texte: 'loups' }]);
  assert.deepEqual(lireNotesCartes(old).get(MAIN_MAP), old);
  const rangees = lireNotesCartes(old);
  rangees.set('essai', serialiserNotes([{ id: 1, x: 2, y: 2, texte: 'squelettes' }]));
  const relu = lireNotesCartes(JSON.parse(JSON.stringify(serialiserNotesCartes(rangees))));
  assert.equal(relu.get('essai').notes[0][3], 'squelettes');
  assert.equal(relu.get(MAIN_MAP).notes[0][3], 'loups');
});

test('en ligne : deux joueurs sur deux cartes ne se voient pas, et l’encodeur envoie une image complète au changement', () => {
  const zone = gmZone();
  const a = inbox(), b = inbox();
  const pa = zone.addPlayer(char('Aldric'), a);
  const pb = zone.addPlayer(char('Bertrade'), b);
  pb.x = pa.x + 1; pb.y = pa.y;
  zone.tick(0.1);
  assert.ok(lastState(a).players.some((x) => x.id === pb.id), 'côte à côte : ils se voient');
  const enc = new StateEncoder();
  assert.equal(enc.encode(lastState(b)).k, 1);
  zone.tick(0.1);
  assert.equal(enc.encode(lastState(b)).k, undefined, 'ensuite, des différences');
  zone.handle(pb, { t: 'chat', text: '/carte essai' });
  zone.tick(0.1);
  assert.ok(!lastState(a).players.some((x) => x.id === pb.id), 'Bertrade a disparu pour Aldric');
  assert.ok(!lastState(b).players.some((x) => x.id === pa.id), 'Aldric a disparu pour Bertrade');
  assert.ok(lastState(b).monsters.every((m) => [...zone.monsters.values()].find((x) => x.id === m.id).map === 'essai'));
  assert.ok(lastState(b).npcs.length === 0, 'pas de PNJ du bourg sous terre');
  assert.equal(enc.encode(lastState(b)).k, 1, 'changement de carte : image complète');
  // Le joueur resté dehors ne peut ni viser ni soigner l'autre.
  zone.handle(pa, { t: 'target', id: pb.id });
  assert.notEqual(pa.target, pb.id);
  // Retour : ils se revoient.
  zone.handle(pb, { t: 'chat', text: '/carte cendrefort' });
  pb.x = pa.x + 1; pb.y = pa.y;
  zone.tick(0.1);
  assert.ok(lastState(a).players.some((x) => x.id === pb.id));
});
