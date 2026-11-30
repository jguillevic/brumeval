// Découpage du monde en zones et liste de préchargement (client/zones.js : logique pure).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZONE, zoneKey, zoneOfTile, zoneBox, zonesNear, planZones, indexWorld, viewAround, buildingOf, startupKeys } from '../client/zones.js';
import { buildWorld } from '../shared/map.js';

const world = buildWorld();
const iso = (x, y) => ({ x: (x - y) * 32, y: (x + y) * 16 });
const opts = { W: world.W, H: world.H };

test('une case appartient à la zone de ses coordonnées divisées par la taille', () => {
  assert.equal(zoneOfTile(0, 0), '0,0');
  assert.equal(zoneOfTile(15.9, 16), '0,1');
  assert.equal(zoneOfTile(47, 33, 16), '2,2');
  assert.equal(zoneKey(3, 4), '3,4');
});

test('la boîte d\'une zone contient le losange de toutes ses cases', () => {
  const z = zoneBox(2, 3);
  for (const [x, y] of [[32, 48], [47.99, 48], [32, 63.99], [47.99, 63.99], [40, 55]]) {
    const p = iso(x, y);
    assert.ok(p.x >= z.left && p.x <= z.right && p.y >= z.top && p.y <= z.bottom, `${x},${y}`);
  }
});

test('la vue d\'un joueur ne garde que quelques zones, dont la sienne', () => {
  const pos = { x: 62.5, y: 72.5 };
  const near = zonesNear(viewAround(pos, 1280, 720), opts);
  assert.ok(near.has(zoneOfTile(pos.x, pos.y)));
  assert.ok(near.size >= 4 && near.size <= 16, `${near.size} zones`);
  // Une marge en plus n'en retire jamais.
  const wide = zonesNear(viewAround(pos, 1280, 720), { ...opts, margin: 400, tall: 512 });
  for (const k of near) assert.ok(wide.has(k));
  assert.ok(wide.size < (world.W / ZONE) * (world.H / ZONE), 'pas toute la carte');
});

test('chaque case visible à l\'écran est dans une zone retenue', () => {
  const rect = viewAround({ x: 40, y: 90 }, 1000, 600);
  const near = zonesNear(rect, opts);
  for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) {
    const p = iso(x + 0.5, y + 0.5);
    if (p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height) assert.ok(near.has(zoneOfTile(x, y)), `${x},${y}`);
  }
});

test('« tall » retient les zones situées sous la vue (leurs objets hauts y dépassent)', () => {
  const rect = viewAround({ x: 50, y: 50 }, 800, 400);
  const plain = zonesNear(rect, opts), tall = zonesNear(rect, { ...opts, tall: 600 });
  const extra = [...tall].filter((k) => !plain.has(k));
  assert.ok(extra.length > 0);
  for (const k of extra) {
    const [zx, zy] = k.split(',').map(Number);
    assert.ok(zoneBox(zx, zy).bottom > rect.y + rect.height, `${k} descend sous la vue`);
  }
});

test('planZones : entrée, maintien entre les deux marges, sortie, les plus proches d\'abord', () => {
  const cfg = { ...opts, enter: 100, leave: 600, tall: 0 };
  const r1 = viewAround({ x: 60, y: 60 }, 1280, 720);
  const first = planZones(new Set(), r1, cfg);
  assert.equal(first.remove.length, 0);
  assert.equal(first.add[0], zoneOfTile(60, 60), 'la zone du centre en premier');
  const active = new Set(first.add);
  // Petit pas : rien ne sort (marge de sortie), quelques zones peuvent entrer.
  const r2 = viewAround({ x: 62, y: 60 }, 1280, 720);
  const step = planZones(active, r2, cfg);
  assert.equal(step.remove.length, 0);
  // Grand saut : tout ce qui est loin sort, rien n'est en double.
  const r3 = viewAround({ x: 10, y: 120 }, 1280, 720);
  const jump = planZones(active, r3, cfg);
  assert.ok(jump.remove.length > 0);
  for (const k of jump.add) assert.ok(!active.has(k));
  for (const k of jump.remove) assert.ok(active.has(k));
});

test('indexWorld : chaque décor, feu et bâtiment est rangé dans sa zone', () => {
  const idx = indexWorld(world);
  let decor = 0, fires = 0;
  for (const z of idx.zones.values()) { decor += z.decor.length; fires += z.fires.length; }
  assert.equal(decor, world.decor.length);
  assert.equal(fires, world.fires.length);
  const church = world.buildings.find((b) => b.id === 'eglise');
  const zs = idx.buildingZones.get('eglise');
  assert.ok(zs.length >= 1);
  for (const t of church.tiles.values()) assert.ok(zs.includes(zoneOfTile(t.x, t.y)));
  for (const k of zs) assert.ok(idx.get(k).buildings.includes('eglise'));
});

test('startupKeys : base, planche, puis bâtiments proches (intérieur si l\'on arrive dedans), sans doublon', () => {
  const keysOf = (b) => ({ ext: `ext_${b.id}`, int: b.closed ? null : `int_${b.id}`, ombre: `ombre_${b.id}` });
  const pos = world.respawn; // dans l'église
  assert.equal(buildingOf(world, pos)?.id, 'eglise');
  const keys = startupKeys({ world, pos, view: { w: 1280, h: 720 }, base: ['sol', 'obj'], sheets: ['pr_guerrier'], keysOf });
  assert.deepEqual(keys.slice(0, 3), ['sol', 'obj', 'pr_guerrier']);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys[3], 'int_eglise', 'l\'intérieur où l\'on arrive passe en premier');
  assert.ok(keys.includes('ext_eglise'));
  // Pas d'intérieur pour les bâtiments voisins, et pas toute la carte.
  assert.equal(keys.filter((k) => k.startsWith('int_')).length, 1);
  const all = world.buildings.filter((b) => keysOf(b)).length;
  const ext = keys.filter((k) => k.startsWith('ext_')).length;
  assert.ok(ext > 1 && ext < all, `${ext} bâtiments sur ${all}`);
  // Dehors, au marché : aucun intérieur.
  const market = startupKeys({ world, pos: world.places.marche, view: { w: 1280, h: 720 }, keysOf });
  assert.equal(market.filter((k) => k.startsWith('int_')).length, 0);
});
