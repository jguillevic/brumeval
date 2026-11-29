import { LORE_OBJECTS } from './lore.js';

// Carte du monde ouvert, générée de façon déterministe (même résultat côté serveur et client).
// Plus tard : cartes dessinées dans Tiled et chargées depuis des fichiers JSON.

export const T = { GRASS: 0, PATH: 1, WATER: 2, TREE: 3, FLOOR: 4, WALL: 5, DEAD: 6, TEMPLE: 7, GRAVE: 8, DIRT: 9, HOUSE: 10, TAVERN: 11, FORGE: 12, WELL: 13 };
const BLOCKING = new Set([T.WATER, T.TREE, T.WALL, T.TEMPLE, T.GRAVE, T.HOUSE, T.TAVERN, T.FORGE, T.WELL]);

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorld(seed = 1337) {
  const W = 64, H = 64;
  const rng = mulberry32(seed);
  const tiles = new Uint8Array(W * H);
  const set = (x, y, t) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t; };
  const get = (x, y) => tiles[y * W + x];
  const rect = (x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t); };

  // Fond : herbe, arbres épars, forêt dense au nord.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const forest = y < 22 ? 0.34 : 0.05;
    set(x, y, rng() < forest ? T.TREE : T.GRASS);
  }
  // Lac à l'ouest.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - 12) / 8, dy = (y - 28) / 6;
    if (dx * dx + dy * dy < 1 + (rng() - 0.5) * 0.15) set(x, y, T.WATER);
  }
  // Ruines maudites au sud-ouest.
  rect(6, 45, 23, 61, T.DEAD);
  for (let i = 0; i < 40; i++) {
    const x = 7 + Math.floor(rng() * 16), y = 46 + Math.floor(rng() * 15);
    set(x, y, rng() < 0.6 ? T.GRAVE : T.WALL);
  }
  // Camp gobelin à l'est.
  rect(48, 25, 60, 39, T.DIRT);
  for (let i = 0; i < 10; i++) set(49 + Math.floor(rng() * 11), 26 + Math.floor(rng() * 13), T.WALL);

  // Chemins.
  const path = (x0, y0, x1, y1) => {
    let x = x0, y = y0;
    while (x !== x1 || y !== y1) {
      set(x, y, T.PATH); set(x + 1, y, T.PATH);
      if (x !== x1 && (y === y1 || rng() < 0.5)) x += Math.sign(x1 - x); else y += Math.sign(y1 - y);
    }
  };
  path(31, 24, 31, 3);   // nord : forêt des Loups
  path(41, 31, 56, 32);  // est : camp gobelin
  path(31, 41, 16, 52);  // sud-ouest : ruines

  // Village de Cendrefort (zone sûre), enceinte de 20×18 cases.
  const V = { x0: 22, y0: 24, x1: 41, y1: 41 };
  rect(V.x0, V.y0, V.x1, V.y1, T.FLOOR);
  for (let x = V.x0; x <= V.x1; x++) { set(x, V.y0, T.WALL); set(x, V.y1, T.WALL); }
  for (let y = V.y0; y <= V.y1; y++) { set(V.x0, y, T.WALL); set(V.x1, y, T.WALL); }
  rect(31, V.y0, 32, V.y0, T.FLOOR); // porte nord
  rect(31, V.y1, 32, V.y1, T.FLOOR); // porte sud
  rect(V.x1, 31, V.x1, 32, T.FLOOR); // porte est
  rect(29, 26, 34, 28, T.TEMPLE);    // temple de la Veille
  rect(24, 34, 27, 37, T.TAVERN);    // auberge du Dernier Glas
  rect(36, 34, 38, 36, T.FORGE);     // forge de Garin
  rect(24, 26, 26, 28, T.HOUSE);     // maisons
  rect(37, 26, 39, 28, T.HOUSE);
  rect(35, 38, 39, 39, T.HOUSE);
  set(31, 34, T.WELL);               // puits

  // Clairières autour des points d'apparition.
  const spawns = [
    { type: 'loup', x: 22, y: 10, count: 3, radius: 4 },
    { type: 'loup', x: 40, y: 12, count: 3, radius: 4 },
    { type: 'loup', x: 31, y: 6, count: 2, radius: 3 },
    { type: 'gobelin', x: 53, y: 29, count: 4, radius: 3 },
    { type: 'gobelin', x: 55, y: 36, count: 4, radius: 3 },
    { type: 'squelette', x: 14, y: 49, count: 4, radius: 3 },
    { type: 'zombie', x: 19, y: 56, count: 3, radius: 3 },
    { type: 'goule', x: 10, y: 58, count: 1, radius: 1 },
  ];
  for (const s of spawns) {
    for (let y = s.y - s.radius; y <= s.y + s.radius; y++) for (let x = s.x - s.radius; x <= s.x + s.radius; x++) {
      if (x > 0 && y > 0 && x < W - 1 && y < H - 1 && BLOCKING.has(get(x, y)) && get(x, y) !== T.WATER) {
        set(x, y, s.type === 'loup' ? T.GRASS : s.type === 'gobelin' ? T.DIRT : T.DEAD);
      }
    }
  }
  // Abords dégagés autour des écrits à découvrir.
  for (const o of LORE_OBJECTS) {
    const ox = Math.floor(o.x), oy = Math.floor(o.y);
    for (let y = oy - 1; y <= oy + 1; y++) for (let x = ox - 1; x <= ox + 1; x++) {
      const t = get(x, y);
      if (t === T.TREE || t === T.GRAVE || t === T.WALL) set(x, y, oy > 44 ? T.DEAD : x > 46 ? T.DIRT : T.GRASS);
    }
  }
  // Bordure infranchissable.
  for (let i = 0; i < W; i++) { set(i, 0, T.TREE); set(i, H - 1, T.TREE); set(0, i, T.TREE); set(W - 1, i, T.TREE); }

  const safeZone = { x0: V.x0, y0: V.y0, x1: V.x1, y1: V.y1 };
  // Lieux nommés utilisés par les emplois du temps des PNJ.
  const places = {
    temple: { x: 31.5, y: 29.6 }, taverne: { x: 26.5, y: 38.6 }, forge: { x: 36.5, y: 37.4 },
    puits: { x: 30.5, y: 35.6 }, banc_puits: { x: 32.6, y: 34.6 }, marche: { x: 28.5, y: 31.6 },
    place: { x: 31.5, y: 32.5 }, porte_nord: { x: 31.5, y: 25.6 }, porte_sud: { x: 31.5, y: 39.6 }, porte_est: { x: 39.6, y: 31.5 },
  };
  return {
    W, H, tiles, spawns, safeZone, places,
    respawn: { x: 31.5, y: 31.5 },
    temple: { x: 31.5, y: 29.6 },
    name: 'Cendrefort et ses terres',
    walkable: (x, y) => x >= 0 && y >= 0 && x < W && y < H && !BLOCKING.has(tiles[y * W + x]),
    inSafeZone: (x, y) => x >= safeZone.x0 && x <= safeZone.x1 + 1 && y >= safeZone.y0 && y <= safeZone.y1 + 1,
    tileAt: (x, y) => tiles[Math.floor(y) * W + Math.floor(x)],
  };
}

export const REGIONS = [
  { name: 'Cendrefort', test: (x, y) => x >= 22 && x <= 42 && y >= 24 && y <= 42 },
  { name: 'Forêt des Loups', test: (x, y) => y < 22 },
  { name: 'Camp des pillards', test: (x, y) => x >= 47 && y >= 24 && y <= 40 },
  { name: 'Ruines du Glas', test: (x, y) => x <= 24 && y >= 44 },
  { name: 'Lac Noir', test: (x, y) => x <= 22 && y >= 20 && y <= 36 },
];
export const regionName = (x, y) => (REGIONS.find((r) => r.test(x, y))?.name ?? 'Landes grises');
