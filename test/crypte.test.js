// La crypte du Glas en carte grise (docs/niveaux/crypte.md, section 8, étapes 1 et 2) : accès fermé au public,
// passage depuis les ruines, la grille et son raccourci (par personnage, sauvegardé, en ligne), le sergent des six et
// ses Levés, la mort et la reprise de la cendre sous terre, les récompenses et la révélation (textes définitifs, étape 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, buildCharacter } from '../shared/rules.js';
import { MAIN_MAP, MAPS, buildWorld } from '../shared/map.js';
import { at } from '../shared/lieux.js';
import { MONSTERS } from '../shared/monsters.js';
import { LORE_OBJECTS } from '../shared/lore.js';
import { validateImport } from '../shared/online.js';
import { findPath } from '../server/pathfinding.js';
import { Zone } from '../server/zone.js';
import { accesDeLAdresse } from '../client/acces.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const char = (name = 'Aldric') => buildCharacter({ ...input, name });
const inbox = () => { const msgs = []; const send = (m) => msgs.push(m); send.msgs = msgs; return send; };
const lastState = (send) => send.msgs.filter((m) => m.t === 'state').at(-1);
const logs = (send) => send.msgs.filter((m) => m.t === 'log').map((m) => m.text);
const run = (zone, seconds) => { for (let t = 0; t < seconds; t += 0.1) zone.tick(0.1); };
const zoneCrypte = (opts = {}) => new Zone('t', world, { onSave: () => {}, rng: rng(21), startHour: 10, isGM: () => true, acces: ['crypte'], ...opts });
const C = (nom) => at(nom, 'crypte');
const placer = (p, lieu) => { p.x = lieu.x; p.y = lieu.y; p.path = []; };
const sergentDe = (zone) => [...zone.monsters.values()].find((m) => m.type === 'sergent');
const sixDe = (zone) => [...zone.monsters.values()].filter((m) => m.type === 'leve_dauphin');
// Un joueur posé dans la crypte, au niveau 3 (la commande de playtest).
function enCrypte(zone, name = 'Aldric', send = inbox()) {
  const p = zone.addPlayer(char(name), send);
  zone.handle(p, { t: 'chat', text: '/crypte' });
  return { p, send };
}

test('la crypte est une carte du registre, avec ses six salles nommées et ses points d’apparition', () => {
  assert.ok(MAPS.crypte && !MAPS.crypte.debug);
  const w = buildWorld('crypte');
  assert.ok(w.underground);
  for (const salle of ['Le narthex', 'L’ossuaire des frères', 'La chapelle basse', 'Le caveau des abbés', 'La grille', 'La salle des six linceuls']) {
    assert.ok(w.regions.some((r) => r.name === salle), salle);
  }
  assert.equal(w.regionName(C('caisse').x, C('caisse').y), 'L’ossuaire des frères');
  assert.equal(w.regionName(C('linceuls').x, C('linceuls').y), 'La salle des six linceuls');
  const types = w.spawns.map((s) => s.type);
  assert.ok(types.includes('squelette') && types.includes('zombie') && types.includes('goule_crypte'));
  assert.equal(w.spawns.filter((s) => s.type === 'leve_dauphin').length, 5, 'les cinq autres du dauphin');
  assert.ok(w.spawns.filter((s) => s.type === 'leve_dauphin').every((s) => s.dormant && s.squad === 'six'));
  // Tout est atteignable à pied depuis l'escalier (grille ouverte), et rien de la salle des linceuls sans elle… sauf
  // par le chemin des salles.
  const pw = { ...w, walkable: w.playerWalkable };
  for (const lieu of ['ossuaire', 'chapelle', 'caveau', 'antichambre', 'linceuls']) {
    assert.ok(findPath(pw, C('arrivee').x, C('arrivee').y, C(lieu).x, C(lieu).y, 20000)?.length, lieu);
  }
});

test('accès fermé : sans ?crypte, ni le mausolée des ruines ni /crypte ne mènent à la crypte', () => {
  assert.deepEqual(accesDeLAdresse('?crypte'), ['crypte']);
  assert.deepEqual(accesDeLAdresse('?debug'), ['crypte']);
  assert.deepEqual(accesDeLAdresse(''), []);
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3), startHour: 10, isGM: () => true });
  const send = inbox();
  const p = zone.addPlayer(char(), send);
  placer(p, at('crypte_mausolee'));
  zone.handle(p, { t: 'door', id: 'crypte_descente' });
  run(zone, 2);
  assert.equal(p.map ?? MAIN_MAP, MAIN_MAP);
  assert.ok(logs(send).some((t) => /scellée/.test(t)), 'la porte répond au clic : scellée');
  zone.handle(p, { t: 'chat', text: '/crypte' });
  assert.equal(p.map ?? MAIN_MAP, MAIN_MAP);
  assert.equal(p.char.level, 1, 'le personnage n’est pas touché');
  zone.tick(0.1);
  assert.deepEqual(lastState(send).me.acces, [], 'le client cache le passage du mausolée');
});

test('passage : la porte du mausolée, au milieu du cimetière des ruines, descend au narthex ; l’escalier remonte devant elle', () => {
  const zone = zoneCrypte();
  const send = inbox();
  const p = zone.addPlayer(char(), send);
  placer(p, { x: at('stele_ruines').x, y: at('stele_ruines').y + 1 });
  zone.handle(p, { t: 'door', id: 'crypte_descente' });
  run(zone, 3);
  assert.equal(p.map, 'crypte');
  assert.ok(Math.hypot(p.x - C('arrivee').x, p.y - C('arrivee').y) < 0.5);
  assert.ok(send.msgs.some((m) => m.t === 'map' && m.map === 'crypte'));
  assert.deepEqual(lastState(send).me.acces, ['crypte']);
  assert.equal(lastState(send).me.region, 'Le narthex');
  zone.handle(p, { t: 'door', id: 'crypte_sortie' });
  run(zone, 3);
  assert.equal(p.map, MAIN_MAP);
  assert.ok(Math.hypot(p.x - at('crypte_mausolee').x, p.y - at('crypte_mausolee').y) < 0.5);
});

test('/crypte : le MJ descend au narthex avec un personnage de niveau 3 de test', () => {
  const zone = zoneCrypte();
  const { p, send } = enCrypte(zone);
  assert.equal(p.map, 'crypte');
  assert.equal(p.char.level, 3);
  assert.equal(p.char.levelUps[3].subclass, 'champion');
  assert.equal(p.char.hp, p.stats.hpMax);
  assert.equal(p.char.resources.fioles, 3);
  assert.ok(logs(send).some((t) => t.includes('Personnage de test')));
  // Un joueur qui n'est pas MJ ne peut pas.
  const z2 = zoneCrypte({ isGM: () => false });
  const q = z2.addPlayer(char('Bertrade'), () => {});
  z2.handle(q, { t: 'chat', text: '/crypte' });
  assert.equal(q.map ?? MAIN_MAP, MAIN_MAP);
});

test('la grille : fermée côté raccourci, elle s’ouvre côté boss, pour ce personnage seulement, et le reste', () => {
  const zone = zoneCrypte();
  const { p, send } = enCrypte(zone);
  const pw = () => zone.pw(p);
  const [gx, gy] = buildWorld('crypte').gates[0].cells[0];
  // Fermée : du raccourci, l'antichambre n'est qu'au bout du long chemin des salles (narthex, ossuaire, caveau).
  assert.ok(!pw().walkable(gx, gy));
  const long = findPath(pw(), C('raccourci').x, C('raccourci').y, C('antichambre').x, C('antichambre').y, 20000);
  assert.ok(long.length > 60);
  // Depuis le raccourci : le loquet est de l'autre côté.
  placer(p, C('raccourci'));
  zone.handle(p, { t: 'door', id: 'grille' });
  run(zone, 1);
  assert.ok(!p.char.flags?.grille_crypte);
  assert.ok(logs(send).some((t) => t.includes('Le loquet est de l’autre côté')));
  // Depuis l'antichambre : on va au loquet, on l'ouvre.
  placer(p, C('antichambre'));
  zone.handle(p, { t: 'door', id: 'grille' });
  run(zone, 3);
  assert.equal(p.char.flags.grille_crypte, true);
  assert.ok(pw().walkable(gx, gy));
  assert.ok(findPath(pw(), C('raccourci').x, C('raccourci').y, C('antichambre').x, C('antichambre').y, 20000).length < 12, 'à travers la grille');
  // Le raccourci : depuis l'escalier, on rejoint l'antichambre sans repasser par le caveau.
  const chemin = findPath(pw(), C('arrivee').x, C('arrivee').y, C('antichambre').x, C('antichambre').y, 20000);
  assert.ok(chemin.every((c) => zone.worldOf(p).regionName(c.x, c.y) !== 'Le caveau des abbés'));
  const salles = findPath({ ...zone.worldOf(p), walkable: zone.worldOf(p).playerWalkable }, C('arrivee').x, C('arrivee').y, C('antichambre').x, C('antichambre').y, 20000);
  assert.ok(chemin.length < salles.length * 0.8, `raccourci ${chemin.length} cases, chemin des salles ${salles.length}`);
  zone.tick(0.1);
  assert.deepEqual(lastState(send).me.grilles, ['grille'], 'le client lève les barreaux');
  // Les monstres, eux, ne passent jamais la grille.
  const sergent = sergentDe(zone);
  assert.ok(!zone.pw(sergent).walkable(gx, gy));
  // Le drapeau est sauvegardé avec le personnage et accepté à l'import en ligne.
  let saved = null;
  zone.onSave = (c) => { saved = structuredClone(c); };
  zone.saveAll();
  assert.equal(saved.flags.grille_crypte, true);
  const imp = validateImport(JSON.parse(JSON.stringify(saved)));
  assert.equal(imp.char.flags.grille_crypte, true);
  const z2 = zoneCrypte();
  const p2 = z2.addPlayer(saved, () => {});
  assert.equal(p2.map, 'crypte');
  assert.ok(z2.pw(p2).walkable(gx, gy), 'rechargé : la grille est toujours ouverte');
});

test('en ligne : deux joueurs, la grille de l’un n’est pas celle de l’autre, et l’on se voit dans la crypte', () => {
  const zone = zoneCrypte();
  const a = enCrypte(zone, 'Aldric'), b = enCrypte(zone, 'Bertrade');
  const [gx, gy] = buildWorld('crypte').gates[0].cells[0];
  placer(a.p, C('grille'));
  zone.handle(a.p, { t: 'door', id: 'grille' });
  run(zone, 0.5);
  assert.ok(a.p.char.flags.grille_crypte && !b.p.char.flags?.grille_crypte);
  assert.ok(zone.pw(a.p).walkable(gx, gy));
  assert.ok(!zone.pw(b.p).walkable(gx, gy), 'Bertrade doit l’ouvrir elle-même');
  placer(b.p, { x: a.p.x - 1, y: a.p.y });
  zone.tick(0.1);
  assert.ok(lastState(b.send).players.some((x) => x.id === a.p.id));
  assert.deepEqual(lastState(a.send).me.grilles, ['grille']);
  assert.deepEqual(lastState(b.send).me.grilles, []);
  // Le boss se bat contre les deux, et chacun reçoit son gambison.
  const sergent = sergentDe(zone);
  sergent.foes.add(a.p.id); sergent.foes.add(b.p.id);
  const avant = a.p.char.cendre + b.p.char.cendre;
  zone.killMonster(a.p, sergent);
  assert.equal(a.p.char.inventory.gambison_sergent, 1);
  assert.equal(b.p.char.inventory.gambison_sergent, 1);
  assert.equal(a.p.char.cendre + b.p.char.cendre - avant, MONSTERS.sergent.cendre[0], 'la cendre du boss partagée');
});

test('le sergent : il compte, ses hommes se lèvent par vagues, Rassemblement, et tout se rendort sans combattant', () => {
  const zone = zoneCrypte();
  const { p, send } = enCrypte(zone);
  const sergent = sergentDe(zone), six = sixDe(zone);
  assert.equal(six.length, 5);
  assert.ok(six.every((m) => m.dead && m.dormant), 'endormis dans leurs linceuls');
  zone.tick(0.1);
  assert.ok(!lastState(send).monsters.some((m) => m.type === 'leve_dauphin'), 'invisibles tant qu’ils dorment');
  assert.equal(MONSTERS.sergent.attack.strikes, 2, 'deux frappes');
  // Il voit le joueur : il compte.
  p.char.hp = 999; p.stats.hpMax = 999; // le temps du test
  placer(p, { x: sergent.x, y: sergent.y - 3 });
  run(zone, 0.3);
  assert.ok(sergent.engaged);
  assert.ok(logs(send).some((t) => t.includes('Six. … Sept ?')));
  const debout = () => sixDe(zone).filter((m) => !m.dead).length;
  assert.equal(debout(), 0, 'pas encore de Levé à pleine santé');
  // Vagues aux seuils de ses PV.
  let attendus = 0;
  for (const [seuil, n] of MONSTERS.sergent.boss.waves) {
    sergent.hp = Math.floor(sergent.hpMax * seuil);
    zone.tick(0.1);
    attendus += n;
    assert.equal(debout(), attendus, `seuil ${seuil}`);
  }
  assert.ok(sixDe(zone).every((m) => !m.dormant && m.target === p.id));
  // Rassemblement : un des siens tombe, il le relève (sans cendre la seconde fois).
  const leve = sixDe(zone)[0];
  zone.killMonster(p, leve);
  assert.ok(leve.dead);
  const cendre = p.char.cendre;
  sergent.rallyIn = 0; sergent.cooldown = 0;
  zone.tick(0.1);
  assert.ok(!leve.dead && leve.sansCendre, 'relevé');
  assert.equal(sergent.rallies, 1);
  assert.ok(logs(send).some((t) => t.includes('Rassemblement')));
  zone.killMonster(p, leve);
  assert.equal(p.char.cendre, cendre, 'un relevé ne rend pas sa cendre deux fois');
  // Le joueur s'en va (ou meurt) : quelques secondes plus tard, tout se rendort et le sergent reprend ses PV.
  zone.changeMap(p, MAIN_MAP, world.respawn.x, world.respawn.y);
  run(zone, 8);
  assert.ok(!sergent.engaged);
  assert.equal(sergent.hp, sergent.hpMax);
  assert.ok(sixDe(zone).every((m) => m.dead && m.dormant));
});

test('le sergent tombe : les siens tombent avec lui, la cendre d’un niveau, le gambison une seule fois', () => {
  const zone = zoneCrypte();
  const { p, send } = enCrypte(zone);
  const sergent = sergentDe(zone);
  placer(p, { x: sergent.x, y: sergent.y - 3 });
  run(zone, 0.3);
  sergent.hp = Math.floor(sergent.hpMax * 0.5);
  zone.tick(0.1);
  assert.ok(sixDe(zone).some((m) => !m.dead));
  const avant = p.char.cendre;
  sergent.foes.add(p.id);
  zone.killMonster(p, sergent);
  assert.ok(sixDe(zone).every((m) => m.dead), 'le compte s’arrête');
  assert.ok(p.char.cendre - avant >= MONSTERS.sergent.cendre[0], 'assez pour un niveau (1 800 du niveau 3 au 4)');
  assert.equal(p.char.inventory.gambison_sergent, 1);
  assert.equal(ITEMS.gambison_sergent.rarete, 'peu_commun');
  assert.ok(logs(send).some((t) => t.includes('septième linceul est vide')));
  // Il revient (repos à la Veille) ; le tuer de nouveau ne redonne pas de gambison.
  zone.wakeTheDead(p);
  const again = sergentDe(zone);
  assert.ok(!again.dead && sixDe(zone).every((m) => m.dormant));
  again.foes.add(p.id);
  zone.killMonster(p, again);
  assert.equal(p.char.inventory.gambison_sergent, 1);
  // Les Levés endormis ne sont pas des morts en attente dans la sauvegarde du monde.
  let w = null;
  zone.onSaveWorld = (x) => { w = x; };
  zone.saveAll();
  assert.ok(!w.respawns.some((r) => r.id?.startsWith('crypte_linceul') && !Number.isFinite(r.at)));
});

test('mourir au pied des linceuls : retour à la Veille, la cendre reste en bas, on la reprend par le mausolée', () => {
  const zone = zoneCrypte();
  const { p, send } = enCrypte(zone);
  p.char.cendre = 500;
  placer(p, C('linceuls'));
  zone.killPlayer(p);
  const corps = [...zone.loot.values()].find((l) => l.corpse && l.owner === 'Aldric');
  assert.equal(corps.map, 'crypte');
  assert.equal(corps.cendre, 500);
  run(zone, 5);
  assert.equal(p.map, MAIN_MAP);
  assert.ok(Math.hypot(p.x - world.respawn.x, p.y - world.respawn.y) < 0.01);
  assert.equal(p.char.cendre, 0);
  // Redescendre par le mausolée, rejoindre la dépouille, reprendre sa cendre.
  zone.changeMap(p, MAIN_MAP, at('crypte_mausolee').x, at('crypte_mausolee').y);
  zone.handle(p, { t: 'door', id: 'crypte_descente' });
  run(zone, 2);
  assert.equal(p.map, 'crypte');
  zone.tick(0.1);
  assert.ok(lastState(send).loot.some((l) => l.id === corps.id), 'visible sous terre');
  placer(p, corps);
  zone.openLoot(p, corps);
  zone.handle(p, { t: 'take', id: corps.id, item: 'cendre' });
  assert.equal(p.char.cendre, 500);
  assert.equal(corps.cendre, 0);
});

test('révélation et récompenses : la petite caisse, l’éclat de la chapelle, la masse du gisant', () => {
  const zone = zoneCrypte();
  const { p, send } = enCrypte(zone);
  const lire = (id) => { const o = LORE_OBJECTS.find((x) => x.id === id); placer(p, { x: o.x, y: o.y }); zone.handle(p, { t: 'read', id }); zone.tick(0.1); };
  for (const id of ['petite_caisse', 'cloche_crypte', 'gisant_masse']) {
    const o = LORE_OBJECTS.find((x) => x.id === id);
    assert.equal(o.map, 'crypte');
    assert.doesNotMatch(o.text, /provisoire/i, `${id} : texte définitif`);
  }
  lire('petite_caisse');
  assert.equal(p.char.flags.vu_caisse, true);
  const caisse = send.msgs.find((m) => m.t === 'reading' && m.text.includes('MÉLIS'));
  assert.ok(caisse);
  assert.match(caisse.text, /rouverte par sa mère/);
  assert.match(caisse.text, /soulevé de l’intérieur/);
  assert.match(caisse.text, /coiffe de sœur/);
  assert.doesNotMatch(caisse.text, /Aldegonde|rebours/, 'le texte décrit, il ne relie rien');
  lire('cloche_crypte');
  assert.equal(p.char.inventory.eclat_cloche, 1, 'à rapporter à Aldegonde');
  lire('gisant_masse');
  lire('gisant_masse');
  assert.equal(p.char.inventory.masse_frere, 1, 'une seule masse');
  assert.equal(ITEMS.masse_frere.weapon, 'masse');
  assert.equal(ITEMS.masse_frere.bonus.attaque, 1);
  // Les écrits de la crypte ne se voient que dans la crypte.
  zone.tick(0.1);
  assert.ok(lastState(send).lore.some((o) => o.id === 'petite_caisse'));
  zone.changeMap(p, MAIN_MAP, world.respawn.x, world.respawn.y);
  zone.tick(0.1);
  assert.ok(!lastState(send).lore.some((o) => o.id === 'petite_caisse'));
  assert.ok(validateImport(JSON.parse(JSON.stringify(p.char))).char.flags.vu_caisse, 'drapeau connu de l’import');
});

test('plus aucun texte provisoire : la crypte, ses objets, son sergent, sa grille, la porte du mausolée', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['shared/lore.js', 'shared/rules.js', 'shared/map.js', 'shared/quests.js', 'server/zone.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /Texte provisoire/i, f);
  }
  assert.doesNotMatch(ITEMS.masse_frere.desc + ITEMS.gambison_sergent.desc, /provisoire/i);
});
