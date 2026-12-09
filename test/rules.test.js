import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter, validateCreation, deriveStats, levelForXp, pointBuyCost } from '../shared/rules.js';
import { buildWorld, TEMPLATES } from '../shared/map.js';

const { buildings: BUILDINGS, decor: DECOR } = buildWorld();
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

test('carte : chaque porte est accessible depuis le temple', () => {
  const w = buildWorld();
  for (const b of BUILDINGS) {
    if (!b.door) continue;
    assert.ok(w.walkable(b.entry.x, b.entry.y), `seuil bloqué : ${b.id}`);
    if (!b.closed) assert.ok(w.walkable(b.door.x, b.door.y), `porte bloquée : ${b.id}`);
    assert.ok(findPath(w, w.respawn.x, w.respawn.y, b.entry.x, b.entry.y, 60000), `porte inaccessible : ${b.id}`);
  }
  // Lieux de travail des villageois et rondes des gardes.
  for (const p of [...Object.values(w.work).flat(), ...w.patrols.flat(), ...Object.values(w.places)]) {
    assert.ok(findPath(w, w.respawn.x, w.respawn.y, p.x, p.y, 60000), `lieu inaccessible : ${p.x}, ${p.y}`);
  }
});

test('carte : bâtiments et objets ne se chevauchent pas', () => {
  const occ = new Map();
  const take = (x, y, who) => { const k = `${x},${y}`; assert.ok(!occ.has(k), `${who} chevauche ${occ.get(k)} en ${k}`); occ.set(k, who); };
  for (const b of BUILDINGS) for (const t of b.tiles.values()) take(t.x, t.y, b.id);
  for (const d of DECOR) for (const [cx, cy] of d.cases) take(d.x + cx, d.y + cy, d.key);
  // Toujours deux cases libres entre deux bâtiments : les toits rendus débordent d'environ une case.
  for (const a of BUILDINGS) for (const b of BUILDINGS) {
    if (a.id >= b.id) continue;
    for (const t of a.tiles.values()) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      assert.ok(!b.tiles.has(`${t.x + dx},${t.y + dy}`), `${a.id} et ${b.id} se touchent`);
    }
  }
  // Les exemplaires de modèles ont la taille de la spécification (échangée en _b) et leur porte sur le bon bord.
  const homes = BUILDINGS.filter((b) => b.template);
  assert.ok(homes.filter((b) => b.home).length >= 24, 'un bourg dense : au moins 24 logis');
  for (const b of homes) {
    const t = TEMPLATES[b.template], [w, h] = b.orientation === 'b' ? [t.h, t.w] : [t.w, t.h];
    assert.equal(b.x1 - b.x0 + 1, w, b.id); assert.equal(b.y1 - b.y0 + 1, h, b.id);
    if (b.orientation === 'b') assert.deepEqual(b.door, { x: b.x1, y: b.y0 + t.door }, b.id);
    else assert.deepEqual(b.door, { x: b.x0 + t.door, y: b.y1 }, b.id);
  }
});

test('villageois : deux journées, rentrés la nuit, gardes à la torche', () => {
  const w = buildWorld();
  const zone = new Zone('t', w, { onSave: () => {}, startHour: 6, rng: ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(7) });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const V = zone.npcs.village;
  assert.ok(V.list.length >= 18 && V.list.length <= 25, `${V.list.length} villageois`);
  assert.equal(new Set(V.list.filter((v) => v.def.type !== 'garde').map((v) => v.home.id)).size, V.list.filter((v) => v.def.type !== 'garde').length, 'un logis chacun');
  let seenDay = 0;
  for (let i = 0; i < 2 * 24 * 60 * 10; i++) {
    zone.tick(0.1);
    const h = zone.hour();
    if (Math.abs(h - 11) < 0.01) seenDay = Math.max(seenDay, V.list.filter((v) => !v.hidden).length);
    if (Math.abs(h - 2) < 0.01) {
      for (const v of V.list) {
        if (v.def.type === 'garde') assert.ok(!v.hidden, `${v.def.name} garde la nuit`);
        else assert.ok(v.hidden, `${v.def.name}, ${v.def.title}, devrait dormir (${v.activity} en ${v.x.toFixed(1)}, ${v.y.toFixed(1)})`);
      }
      const snap = zone.npcs.snapshot().filter((n) => n.villager);
      assert.ok(snap.length === 4 && snap.every((n) => n.torch && n.sprite.startsWith('villageois_garde')), 'la nuit, seuls les gardes, torche en main');
    }
    if (i === 700) { p.x = V.list[0].x + 1; p.y = V.list[0].y; }
  }
  assert.ok(seenDay >= 20, `le jour, le bourg vit (${seenDay} dehors)`);
  // Dialogue court avec un villageois.
  zone.clock = 14 * 86400 + 11 * 3600;
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  const v = V.list.find((x) => !x.hidden && x.def.type !== 'garde');
  p.x = v.x; p.y = v.y + 1; p.path = [];
  zone.handle(p, { t: 'talk', id: v.id });
  for (let i = 0; i < 30 && !msgs.some((m) => m.t === 'dialogue'); i++) zone.tick(0.1);
  const d = msgs.find((m) => m.t === 'dialogue');
  assert.ok(d && d.name === v.def.name && d.topics.some((t) => t.id === 'glas'));
  assert.ok(msgs.some((m) => m.t === 'bark' && m.id.startsWith('v_')), 'les villageois parlent');
});

test('zone : combat, mort et dépouille (la cendre y reste)', () => {
  const w = buildWorld();
  const msgs = [];
  const zone = new Zone('t', w, { onSave: () => {} });
  const c = buildCharacter(input);
  c.cendre = 42;
  const p = zone.addPlayer(c, (m) => msgs.push(m));
  p.stats.hpMax = 999; c.hp = 999; // isole le test du hasard des morsures
  const wolf = [...zone.monsters.values()].find((m) => m.type === 'loup');
  p.x = wolf.x + 1; p.y = wolf.y;
  zone.handle(p, { t: 'target', id: wolf.id });
  for (let i = 0; i < 200 && !wolf.dead; i++) zone.tick(0.1);
  assert.ok(wolf.dead, 'le loup devrait mourir');
  assert.ok(c.cendre >= 42 + 50, 'la cendre du loup');
  const porte = c.cendre;
  zone.damagePlayer(p, 999);
  assert.ok(p.dead);
  assert.equal(c.cendre, 0);
  const corpse = [...zone.loot.values()].find((l) => l.owner === 'Aldric');
  assert.equal(corpse.cls, 'guerrier', 'la dépouille garde la classe (planche couchée côté client)');
  assert.ok([...zone.loot.values()].some((l) => l.monster === 'loup'), 'le loup laisse sa dépouille');
  assert.equal(corpse.cendre, porte);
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
  assert.ok(c.flags.vu_petite, 'la croiser débloque « La petite du puits »');
  assert.ok(!c.flags.vu_melis, 'son nom, seulement quand elle le donne');
  zone.handle(p, { t: 'talk', id: 'n_bertil' });
  for (let i = 0; i < 120 && !msgs.some((m) => m.t === 'dialogue'); i++) zone.tick(0.1);
  const d = msgs.find((m) => m.t === 'dialogue');
  assert.ok(d && d.topics.some((t) => t.id === 'petite'), 'Bertil peut parler de la petite du puits');
  assert.ok(!d.topics.some((t) => t.id === 'melis'), 'mais pas encore de Mélis');
  // Le registre est dans l'église : on y entre par la porte (clic), on n'y entre plus en marchant.
  zone.handle(p, { t: 'door', id: 'eglise' });
  for (let i = 0; i < 200 && w2.buildingAt(p.x, p.y) !== 'eglise'; i++) zone.tick(0.1);
  assert.equal(w2.buildingAt(p.x, p.y), 'eglise', "entré dans l’église par la porte");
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
  assert.ok(!vus.has('orage'), 'pas d’orage en hiver');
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

test('zone : déplacement au clavier, glissement contre un mur et arrêt net', () => {
  const w = buildWorld();
  const zone = new Zone('t', w, { onSave: () => {}, startHour: 12 });
  const p = zone.addPlayer(buildCharacter(input), () => {});
  zone.weather.effects.speed = 1; // isole le test de la météo
  // Un pan de mur droit (colonne x+1 bloquante) longé par deux colonnes praticables.
  let spot = null;
  for (let y = 40; y < 95 && !spot; y++) for (let x = 35; x < 95 && !spot; x++) {
    let ok = true;
    for (let k = -3; k <= 3; k++) if (w.walkable(x + 1, y + k) || !w.walkable(x, y + k) || !w.walkable(x - 1, y + k)) ok = false;
    if (ok) spot = { x, y };
  }
  assert.ok(spot, 'un mur droit existe');
  p.x = spot.x + 0.5; p.y = spot.y + 0.5;
  // Vers la droite de l'écran (x+1, y−1) : la composante x butte contre le mur, la composante y glisse.
  zone.handle(p, { t: 'dir', x: 1, y: -1 });
  const y0 = p.y;
  for (let i = 0; i < 5; i++) zone.tick(0.1);
  assert.ok(p.x <= spot.x + 0.7 + 1e-9, 'le mur arrête la composante x');
  assert.ok(p.x > spot.x + 0.6, 'on avance jusqu’au contact du mur');
  assert.ok(y0 - p.y > 1.2, 'on glisse le long du mur');
  // Relâchement : arrêt net.
  zone.handle(p, { t: 'dir', x: 0, y: 0 });
  const stop = { x: p.x, y: p.y };
  for (let i = 0; i < 5; i++) zone.tick(0.1);
  assert.deepEqual({ x: p.x, y: p.y }, stop);
  // Droit dans le mur : bloqué, sans le traverser.
  zone.handle(p, { t: 'dir', x: 1, y: 0 });
  for (let i = 0; i < 10; i++) zone.tick(0.1);
  assert.ok(p.x <= spot.x + 0.7 + 1e-9, 'pas de traversée');
  // En terrain libre : la vitesse du clic (4 cases/s).
  zone.handle(p, { t: 'dir', x: -1, y: 0 });
  const x1 = p.x;
  for (let i = 0; i < 2; i++) zone.tick(0.1);
  assert.ok(Math.abs(x1 - p.x - 0.8) < 1e-6);
  // Un clic reprend la main ; une direction interrompt une conversation en cours.
  zone.handle(p, { t: 'move', x: p.x - 3, y: p.y });
  assert.equal(p.dir, null);
  p.pendingTalk = 'n_bertil';
  zone.handle(p, { t: 'dir', x: 'n', y: 1 });
  assert.equal(p.dir, null, 'direction invalide ignorée');
  zone.handle(p, { t: 'dir', x: 0, y: 1 });
  assert.equal(p.pendingTalk, null);
  assert.equal(p.path.length, 0);
  // Une composante infime (cos(π/2) ≈ 6e-17) compte pour zéro : la direction reste dans l'axe de la grille.
  zone.handle(p, { t: 'dir', x: Math.cos(Math.PI / 2), y: -1 });
  assert.deepEqual(p.dir, { x: 0, y: -1 });
});

test('zone : à reculons dans l’axe contre le coin d’un passage, on se recentre et l’on s’y engage', () => {
  // La crypte : le couloir qui descend du narthex (x 8 à 9) débouche dans l'ossuaire ; le joueur, collé au montant
  // ouest de la porte, recule vers le nord (une direction calculée, comme celle du bot de la crypte).
  const zone = new Zone('t', buildWorld(), { onSave: () => {}, startHour: 12, isGM: () => true, acces: ['crypte'] });
  const p = zone.addPlayer(buildCharacter(input), () => {});
  zone.handle(p, { t: 'chat', text: '/crypte' });
  const w = zone.worldOf(p);
  zone.weather.effects.speed = 1;
  for (const m of zone.monsters.values()) if (m.map === 'crypte') { m.dead = true; m.respawnAt = Infinity; }
  assert.ok(!w.walkable(7, 12) && w.walkable(8, 12) && w.walkable(7, 13), 'un coin de mur au nord-ouest');
  p.x = 8.05; p.y = 13.6; p.path = [];
  zone.handle(p, { t: 'dir', x: Math.cos(-Math.PI / 2), y: Math.sin(-Math.PI / 2) });
  for (let i = 0; i < 10; i++) zone.tick(0.1);
  assert.ok(p.y < 12.5, `engagé dans le couloir (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
});

test('dialogue d’un villageois : la réplique ne répète pas son nom (déjà dans l’en-tête)', () => {
  const zone = new Zone('t', buildWorld(), { onSave: () => {}, startHour: 12 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  for (const v of zone.npcs.village.list.slice(0, 5)) {
    zone.npcs.village.talk(p, v);
    const d = msgs.filter((m) => m.t === 'dialogue').at(-1);
    assert.equal(d.name, v.def.name);
    assert.ok(!d.text.includes(`(${v.def.name}`), d.text);
  }
});
