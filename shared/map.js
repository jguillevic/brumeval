import { LORE_OBJECTS } from './lore.js';

// Carte du monde ouvert, générée de façon déterministe (même résultat côté serveur et client).
// Plus tard : cartes dessinées dans Tiled et chargées depuis des fichiers JSON.

export const T = { GRASS: 0, PATH: 1, WATER: 2, TREE: 3, FLOOR: 4, WALL: 5, DEAD: 6, TEMPLE: 7, GRAVE: 8, DIRT: 9, HOUSE: 10, TAVERN: 11, FORGE: 12, WELL: 13, BWALL: 14, BFLOOR: 15, DOOR: 16, FURN: 17 };
const BLOCKING = new Set([T.WATER, T.TREE, T.WALL, T.TEMPLE, T.GRAVE, T.HOUSE, T.TAVERN, T.FORGE, T.WELL, T.BWALL, T.FURN]);

// Bâtiments : l'intérieur occupe exactement l'empreinte extérieure (même taille dedans et dehors).
// Une empreinte peut réunir plusieurs rectangles (l'église : nef + clocher-porche).
// Les portes sont sur une face visible de l'extérieur (bord bas = face gauche, bord droit = face droite).
// roof : 'pignon' (toit à deux pans) ou 'fleche' (flèche de clocher). closed : maison fermée, sans intérieur.
const SLATE = { top: '#3a3e44', left: '#2a2a2c', right: '#36363a', roof: '#2e3238' };
export const BUILDINGS = [
  { id: 'eglise', name: 'Église de la Veille',
    rects: [{ x0: 28, y0: 22, x1: 35, y1: 32, height: 52, roof: 'pignon', roofColor: '#2f343b' },
      { x0: 30, y0: 32, x1: 33, y1: 36, height: 92, roof: 'fleche', roofColor: '#2a2f36' }],
    door: { x: 31, y: 36 }, colors: { top: '#5a5246', left: '#3a352c', right: '#4a4438' }, stone: true,
    furniture: [
      { type: 'autel', x: 31, y: 23 }, { type: 'autel', x: 32, y: 23 },
      { type: 'cierges', x: 29, y: 23 }, { type: 'cierges', x: 34, y: 23 },
      ...[26, 28, 30].flatMap((y) => [29, 30, 33, 34].map((x) => ({ type: 'banc', x, y }))),
    ] },
  { id: 'auberge', name: 'Auberge du Dernier Glas', rects: [{ x0: 19, y0: 34, x1: 25, y1: 40, height: 40, roof: 'pignon', roofColor: '#4a2a1c' }],
    door: { x: 25, y: 37 }, colors: { top: '#4a2e1e', left: '#5a4a38', right: '#6a5844' }, timber: true,
    furniture: [
      { type: 'tonneau', x: 20, y: 35 }, { type: 'tonneau', x: 21, y: 35 },
      { type: 'comptoir', x: 20, y: 37 }, { type: 'comptoir', x: 21, y: 37 },
      { type: 'table', x: 23, y: 36 }, { type: 'table', x: 23, y: 38 }, { type: 'foyer', x: 24, y: 35 },
    ] },
  { id: 'forge', name: 'Forge de Garin', rects: [{ x0: 39, y0: 33, x1: 44, y1: 38, height: 34, roof: 'pignon', roofColor: '#2e3238' }],
    door: { x: 41, y: 38 }, colors: { top: '#3a3836', left: '#3a3632', right: '#46423c' }, stone: true,
    furniture: [{ type: 'foyer', x: 42, y: 34 }, { type: 'foyer', x: 43, y: 34 }, { type: 'enclume', x: 41, y: 36 }, { type: 'etagere', x: 40, y: 34 }] },
  { id: 'maison_garin', name: 'Maison de Garin', rects: [{ x0: 19, y0: 25, x1: 24, y1: 30, height: 34, roof: 'pignon', roofColor: '#4a2a1c' }],
    door: { x: 24, y: 28 }, colors: { top: '#3a2420', left: '#5a4a38', right: '#6a5844' }, timber: true,
    furniture: [{ type: 'lit', x: 20, y: 26 }, { type: 'lit', x: 20, y: 27 }, { type: 'table', x: 23, y: 26 }, { type: 'etagere', x: 23, y: 29 }] },
  // Maisons fermées (volets clos depuis la fièvre).
  { id: 'maison_1', name: 'Maison close', closed: true, rects: [{ x0: 38, y0: 40, x1: 43, y1: 43, height: 32, roof: 'pignon', roofColor: '#4a2a1c' }], colors: { top: '#3a2420', left: '#5a4a38', right: '#6a5844' }, timber: true, furniture: [] },
  { id: 'maison_2', name: 'Maison close', closed: true, rects: [{ x0: 19, y0: 41, x1: 23, y1: 43, height: 30, roof: 'pignon', roofColor: '#3e2418' }], colors: { top: '#3a2420', left: '#55463a', right: '#645446' }, timber: true, furniture: [] },
  { id: 'maison_3', name: 'Maison close', closed: true, rects: [{ x0: 19, y0: 21, x1: 23, y1: 23, height: 30, roof: 'pignon', roofColor: '#4a2a1c' }], colors: { top: '#3a2420', left: '#5a4a38', right: '#6a5844' }, timber: true, furniture: [] },
  { id: 'maison_4', name: 'Presbytère abandonné', closed: true, rects: [{ x0: 28, y0: 40, x1: 30, y1: 43, height: 30, roof: 'pignon', roofColor: '#2e3238' }], colors: SLATE, stone: true, furniture: [] },
];

// Pré-calcul : empreinte, murs (case de l'empreinte touchant l'extérieur), hauteur par case.
const key = (x, y) => `${x},${y}`;
for (const b of BUILDINGS) {
  b.tiles = new Map();
  for (const r of b.rects) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
    const prev = b.tiles.get(key(x, y));
    b.tiles.set(key(x, y), { x, y, height: Math.max(prev?.height ?? 0, r.height) });
  }
  for (const t of b.tiles.values()) {
    let wall = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!b.tiles.has(key(t.x + dx, t.y + dy))) wall = true;
    t.wall = wall || !!b.closed;
    // Mur « de devant » : il donne sur l'extérieur côté spectateur (+x ou +y) ; on le dessine bas à l'intérieur.
    t.front = !b.tiles.has(key(t.x + 1, t.y)) || !b.tiles.has(key(t.x, t.y + 1));
  }
  const xs = b.rects.flatMap((r) => [r.x0, r.x1]), ys = b.rects.flatMap((r) => [r.y0, r.y1]);
  Object.assign(b, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
}
// Bâtiment dont on est à l'intérieur (la porte compte comme l'extérieur), ou null.
export const buildingAt = (x, y) => {
  const k = key(Math.floor(x), Math.floor(y));
  for (const b of BUILDINGS) { const t = b.tiles.get(k); if (t && !t.wall) return b.id; }
  return null;
};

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
    const forest = y < 18 ? 0.34 : 0.05;
    set(x, y, rng() < forest ? T.TREE : T.GRASS);
  }
  // Lac à l'ouest.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - 10) / 6.5, dy = (y - 28) / 5.5;
    if (dx * dx + dy * dy < 1 + (rng() - 0.5) * 0.15) set(x, y, T.WATER);
  }
  // Ruines maudites au sud-ouest.
  rect(6, 46, 23, 61, T.DEAD);
  for (let i = 0; i < 40; i++) {
    const x = 7 + Math.floor(rng() * 16), y = 47 + Math.floor(rng() * 14);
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
  path(25, 20, 30, 3);   // nord : forêt des Loups
  path(45, 31, 56, 32);  // est : camp gobelin
  path(31, 44, 16, 52);  // sud-ouest : ruines

  // Village de Cendrefort (zone sûre) : un bourg organisé autour de son église.
  const V = { x0: 18, y0: 20, x1: 45, y1: 44 };
  rect(V.x0, V.y0, V.x1, V.y1, T.GRASS);
  for (let x = V.x0; x <= V.x1; x++) { set(x, V.y0, T.WALL); set(x, V.y1, T.WALL); }
  for (let y = V.y0; y <= V.y1; y++) { set(V.x0, y, T.WALL); set(V.x1, y, T.WALL); }
  rect(25, V.y0, 26, V.y0, T.PATH);  // porte nord
  rect(31, V.y1, 32, V.y1, T.PATH);  // porte sud
  rect(V.x1, 31, V.x1, 32, T.PATH);  // porte est
  // Rues : un tour de l'église, la grand-rue vers l'est, la rue de l'ouest, la rue du nord.
  rect(26, 21, 27, 42, T.PATH); rect(36, 21, 37, 39, T.PATH); rect(27, 21, 36, 21, T.PATH);
  rect(37, 31, 44, 32, T.PATH); rect(19, 31, 26, 32, T.PATH); rect(25, 21, 26, 31, T.PATH); rect(31, 37, 32, 43, T.PATH);
  // Parvis pavé devant le clocher, avec le puits.
  rect(27, 37, 38, 39, T.FLOOR);
  set(35, 39, T.WELL);
  // Cimetière contre l'église.
  for (let y = 22; y <= 29; y += 2) for (let x = 39; x <= 43; x += 2) if (!(x === 39 && y === 28)) set(x, y, T.GRAVE);
  for (const b of BUILDINGS) {
    for (const t of b.tiles.values()) set(t.x, t.y, t.wall ? T.BWALL : T.BFLOOR);
    if (b.door) set(b.door.x, b.door.y, T.DOOR);
    for (const f of b.furniture) set(f.x, f.y, T.FURN);
  }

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
    temple: { x: 31.5, y: 24.6 }, temple_parvis: { x: 31.5, y: 38.0 },
    taverne: { x: 20.6, y: 36.3 }, taverne_table: { x: 22.5, y: 38.4 }, taverne_coin: { x: 21.5, y: 39.4 },
    forge: { x: 42.5, y: 36.5 }, maison_garin: { x: 21.4, y: 28.5 },
    puits: { x: 34.4, y: 40.4 }, cimetiere: { x: 39.6, y: 28.6 }, cimetiere_porte: { x: 37.5, y: 30.5 },
    marche: { x: 28.5, y: 39.0 }, place: { x: 31.5, y: 40.0 },
    porte_nord: { x: 25.5, y: 21.6 }, porte_sud: { x: 31.5, y: 42.6 }, porte_est: { x: 43.6, y: 31.5 },
  };
  return {
    W, H, tiles, spawns, safeZone, places,
    respawn: { x: 31.5, y: 31.4 },
    temple: { x: 31.5, y: 28.0 },
    buildings: BUILDINGS, buildingAt,
    name: 'Cendrefort et ses terres',
    walkable: (x, y) => x >= 0 && y >= 0 && x < W && y < H && !BLOCKING.has(tiles[y * W + x]),
    inSafeZone: (x, y) => x >= safeZone.x0 && x <= safeZone.x1 + 1 && y >= safeZone.y0 && y <= safeZone.y1 + 1,
    tileAt: (x, y) => tiles[Math.floor(y) * W + Math.floor(x)],
  };
}

export const REGIONS = [
  { name: 'Cimetière de Cendrefort', test: (x, y) => x >= 38 && x <= 44 && y >= 21 && y <= 29 },
  { name: 'Cendrefort', test: (x, y) => x >= 18 && x <= 45 && y >= 20 && y <= 44 },
  { name: 'Forêt des Loups', test: (x, y) => y < 19 },
  { name: 'Camp des pillards', test: (x, y) => x >= 47 && y >= 24 && y <= 40 },
  { name: 'Ruines du Glas', test: (x, y) => x <= 24 && y >= 45 },
  { name: 'Lac Noir', test: (x, y) => x <= 17 && y >= 20 && y <= 36 },
];
export const regionName = (x, y) => {
  const b = BUILDINGS.find((bb) => bb.id === buildingAt(x, y));
  return b ? b.name : (REGIONS.find((r) => r.test(x, y))?.name ?? 'Landes grises');
};
