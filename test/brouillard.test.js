// Brouillard de guerre (shared/brouillard.js) et repères de la carte de zone (shared/carte.js) : logique pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VISION, visionRadius, createFog, isSeen, markSeen, inSight, reveal, revealTiles, zoneSeen, encodeFog, decodeFog, veilAt } from '../shared/brouillard.js';
import { mapMarkers, regionAnchors, npcPost } from '../shared/carte.js';
import { buildWorld } from '../shared/map.js';
import { NPCS } from '../shared/lore.js';
import { createSaves } from '../client/saves.js';

const world = buildWorld();

test('un brouillard neuf ne montre rien, et une case vue le reste', () => {
  const fog = createFog(128, 128);
  assert.equal(fog.bits.length, 2048);
  assert.equal(isSeen(fog, 10, 10), false);
  assert.equal(markSeen(fog, 10, 10), true);
  assert.equal(markSeen(fog, 10, 10), false, 'déjà vue');
  assert.equal(isSeen(fog, 10.7, 10.2), true, 'coordonnées non entières : la case qui les contient');
  assert.equal(fog.count, 1);
  assert.equal(isSeen(fog, -1, 0), false);
  assert.equal(markSeen(fog, 128, 0), false, 'hors de la carte : ignoré');
});

test('le personnage découvre un disque autour de lui, et seulement une fois', () => {
  const fog = createFog();
  const n = reveal(fog, 64.5, 64.5, 5);
  assert.ok(Math.abs(n - Math.PI * 25) < 12, `${n} cases pour un disque de rayon 5`);
  assert.ok(isSeen(fog, 64, 64) && isSeen(fog, 68, 64) && isSeen(fog, 64, 60));
  assert.ok(!isSeen(fog, 70, 64) && !isSeen(fog, 68, 68), 'hors du cercle');
  assert.equal(reveal(fog, 64.5, 64.5, 5), 0, 'rien de neuf au même endroit');
  assert.ok(reveal(fog, 65.5, 64.5, 5) > 0, 'un pas de côté découvre une frange');
  assert.ok(inSight(64.5, 64.5, 68, 64, 5) && !inSight(64.5, 64.5, 69, 64, 4));
});

test('au bord du monde, la vision est coupée sans erreur', () => {
  const fog = createFog();
  const n = reveal(fog, 0.5, 0.5, 4);
  assert.ok(n > 0 && n < Math.PI * 16 / 2);
  assert.ok(isSeen(fog, 0, 0) && isSeen(fog, 3, 0));
});

test('la vision porte moins loin la nuit qu\'en plein jour', () => {
  assert.ok(visionRadius('nuit') < visionRadius('soir'));
  assert.ok(visionRadius('soir') < visionRadius('jour'));
  assert.equal(visionRadius('aube'), VISION.aube);
  assert.equal(visionRadius(undefined), VISION.jour, 'moment inconnu : le jour');
  const jour = createFog(), nuit = createFog();
  assert.ok(reveal(jour, 64.5, 64.5, visionRadius('jour')) > 2 * reveal(nuit, 64.5, 64.5, visionRadius('nuit')));
});

test('entrer dans un bâtiment révèle tout son intérieur', () => {
  const fog = createFog();
  const auberge = world.buildings.find((b) => b.id === 'auberge');
  const n = revealTiles(fog, auberge.tiles.values());
  assert.equal(n, auberge.tiles.size);
  for (const t of auberge.tiles.values()) assert.ok(isSeen(fog, t.x, t.y));
  assert.equal(revealTiles(fog, auberge.tiles.values()), 0);
});

test('encodage compact : 2 Ko de bitmap en base64, relu à l\'identique', () => {
  const fog = createFog();
  reveal(fog, 49.5, 50.5, 13); reveal(fog, 0.5, 127.5, 6); markSeen(fog, 127, 127); markSeen(fog, 0, 0);
  const data = encodeFog(fog);
  assert.equal(data.v, 1);
  assert.equal(data.b.length, 2732);
  assert.ok(JSON.stringify(data).length < 2800);
  const back = decodeFog(JSON.parse(JSON.stringify(data)));
  assert.deepEqual([...back.bits], [...fog.bits]);
  assert.equal(back.count, fog.count);
  // Tailles qui ne tombent pas juste sur 3 octets.
  for (const [W, H] of [[8, 1], [8, 2], [16, 2], [5, 5]]) {
    const f = createFog(W, H);
    for (let i = 0; i < W * H; i += 3) markSeen(f, i % W, Math.floor(i / W));
    assert.deepEqual([...decodeFog(encodeFog(f), W, H).bits], [...f.bits], `${W}×${H}`);
  }
});

test('une sauvegarde illisible ou d\'une autre carte donne un brouillard neuf', () => {
  for (const bad of [null, undefined, 'abc', {}, { v: 2, W: 128, H: 128, b: '' }, { v: 1, W: 64, H: 64, b: '' }, { v: 1, W: 128, H: 128, b: '<script>' }]) {
    const f = decodeFog(bad);
    assert.equal(f.count, 0);
    assert.equal(f.bits.length, 2048);
  }
});

test('zones de 16 × 16 : vue dès qu\'une case l\'est', () => {
  const fog = createFog();
  assert.equal(zoneSeen(fog, 2, 3), false);
  markSeen(fog, 2 * 16 + 15, 3 * 16 + 15);
  assert.equal(zoneSeen(fog, 2, 3), true);
  assert.equal(zoneSeen(fog, 3, 3), false);
});

test('voile : noir jamais vu, assombri hors de vue, clair en vue, fondu au bord', () => {
  const fog = createFog();
  reveal(fog, 64.5, 64.5, 8);
  const sight = { x: 64.5, y: 64.5, r: 6 };
  assert.equal(veilAt(fog, 100, 100, sight), 1);
  assert.equal(veilAt(fog, 64, 64, sight), 0);
  assert.equal(veilAt(fog, 71, 64, sight), 0.5, 'vue autrefois, hors du cercle');
  const edge = veilAt(fog, 69, 64, sight);
  assert.ok(edge > 0 && edge < 0.5, `bord fondu : ${edge}`);
  assert.equal(veilAt(fog, 64, 64, null), 0.5, 'sans position : tout ce qui est vu est assombri');
  assert.equal(veilAt(fog, 64, 64, { inside: new Set(['64,64']) }), 0);
  assert.equal(veilAt(fog, 65, 64, { inside: new Set(['64,64']) }), 0.5);
});

test('poste de jour des PNJ : le lieu de leur emploi du temps à midi', () => {
  assert.deepEqual(npcPost(NPCS.garin, world), world.places.forge);
  assert.deepEqual(npcPost(NPCS.aldegonde, world), world.places.temple);
  const h = npcPost(NPCS.hugues, world);
  assert.ok(h && Number.isFinite(h.x), 'la ronde : son premier point');
});

test('carte : seuls les lieux, écrits et PNJ découverts apparaissent', () => {
  const fog = createFog();
  const empty = mapMarkers({ fog, char: {}, world });
  assert.equal(empty.regions.length, 0);
  assert.equal(empty.lore.length, 0);
  assert.equal(empty.npcs.length, 0);
  const anchors = regionAnchors(world);
  const marche = anchors.find((a) => a.name === 'Place du marché');
  assert.ok(marche && marche.x > 54 && marche.x < 73);
  reveal(fog, marche.x, marche.y, 4);
  const char = { met: { garin: true, bertil: true }, flags: { lu_registre: true } };
  const m = mapMarkers({ fog, char, world });
  assert.ok(m.regions.some((r) => r.name === 'Place du marché'));
  assert.ok(!m.regions.some((r) => r.name === 'Ruines du Glas'));
  assert.deepEqual(m.lore.map((l) => l.id), ['registre'], 'les écrits lus');
  assert.deepEqual(m.npcs.map((n) => n.key).sort(), ['bertil', 'garin'], 'les PNJ rencontrés');
});

test('le brouillard est rangé avec la partie du personnage, et suit ses copies', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  let n = 0;
  const saves = createSaves(storage, { newId: () => `p${++n}` });
  saves.storeChar({ name: 'Anne', cls: 'clerc', level: 1 }, saves.create());
  const fog = createFog(); reveal(fog, 49.5, 50.5, 13);
  saves.storeFog(encodeFog(fog), 'p1');
  assert.equal(decodeFog(saves.loadFog()).count, fog.count);
  // Un autre personnage a son propre brouillard.
  saves.storeChar({ name: 'Bruno', cls: 'guerrier', level: 1 }, saves.create());
  assert.equal(saves.loadFog(), null);
  // Sauvegarde et chargement rapides, export.
  saves.select('p1');
  assert.ok(saves.quickSave('p1'));
  saves.storeFog(encodeFog(createFog()), 'p1');
  assert.ok(saves.quickLoad('p1'));
  assert.equal(decodeFog(saves.loadFog()).count, fog.count);
  assert.equal(decodeFog(saves.exportSlot('p1').fog).count, fog.count);
  saves.remove('p1');
  assert.equal(store.has('brumeval-brouillard-p1'), false);
});

test('carte : le nom d’une région à peine entrevue s’écrit sur la partie découverte', () => {
  const fog = createFog();
  const ruines = regionAnchors(world).find((a) => a.name === 'Ruines du Glas');
  assert.ok(!isSeen(fog, ruines.x, ruines.y));
  reveal(fog, 44.5, 97.5, 3); // le coin nord-est des ruines
  const r = mapMarkers({ fog, char: {}, world }).regions.find((x) => x.name === 'Ruines du Glas');
  assert.ok(r && isSeen(fog, r.x, r.y), 'le nom est posé sur une case vue');
});

// Voyage depuis la carte : les plus longs trajets du dehors aboutissent avec la limite habituelle de findPath
// (15 000 cases explorées), d'un bout à l'autre de la zone extérieure.
test('carte : les longs trajets d’un bout à l’autre du dehors aboutissent', async () => {
  const { findPath, nearestWalkable } = await import('../server/pathfinding.js');
  const world = buildWorld();
  const pw = { ...world, walkable: world.playerWalkable };
  const bouts = [[0, 0], [world.W - 1, 0], [0, world.H - 1], [world.W - 1, world.H - 1], [world.W / 2, 0], [world.W / 2, world.H - 1], [0, world.H / 2], [world.W - 1, world.H / 2]]
    .map(([x, y]) => nearestWalkable(pw, x, y, 20)).filter(Boolean);
  assert.ok(bouts.length >= 6);
  let essais = 0;
  for (const a of bouts) for (const b of bouts) {
    if (a === b || !findPath(pw, a.x + 0.5, a.y + 0.5, b.x, b.y, 1e7)) continue; // pas de chemin du tout : hors sujet
    essais++;
    assert.ok(findPath(pw, a.x + 0.5, a.y + 0.5, b.x, b.y), `trajet ${a.x},${a.y} → ${b.x},${b.y}`);
  }
  assert.ok(essais >= 20);
});
