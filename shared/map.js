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

// Emplacements dans le village agrandi. Les bâtiments sont décrits dans leurs coordonnées d'origine
// (celles utilisées pour les rendus Blender), puis déplacés : un rendu se recale simplement par translation.
const PLACEMENTS = {
  eglise: [16, 12], auberge: [11, 14], maison_garin: [12, 9], forge: [19, 15],
  maison_1: [19, 19], maison_2: [11, 18], maison_3: [11, 8], maison_4: [15, 18],
};
for (const b of BUILDINGS) {
  const [dx, dy] = PLACEMENTS[b.id] ?? [0, 0];
  b.origine = { x0: Math.min(...b.rects.map((r) => r.x0)), y0: Math.min(...b.rects.map((r) => r.y0)) };
  b.shift = { dx, dy };
  for (const r of b.rects) { r.x0 += dx; r.x1 += dx; r.y0 += dy; r.y1 += dy; }
  if (b.door) b.door = { x: b.door.x + dx, y: b.door.y + dy };
  for (const f of b.furniture) { f.x += dx; f.y += dy; }
}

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
  const W = 96, H = 96;
  const rng = mulberry32(seed);
  const tiles = new Uint8Array(W * H);
  const set = (x, y, t) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t; };
  const get = (x, y) => tiles[y * W + x];
  const rect = (x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t); };

  // Fond : herbe, arbres épars, forêt dense au nord.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const forest = y < 27 ? 0.34 : 0.05;
    set(x, y, rng() < forest ? T.TREE : T.GRASS);
  }
  // Lac à l'ouest.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - 15) / 9.5, dy = (y - 42) / 8;
    if (dx * dx + dy * dy < 1 + (rng() - 0.5) * 0.15) set(x, y, T.WATER);
  }
  // Ruines maudites au sud-ouest.
  rect(9, 71, 34, 92, T.DEAD);
  for (let i = 0; i < 80; i++) {
    const x = 10 + Math.floor(rng() * 24), y = 72 + Math.floor(rng() * 20);
    set(x, y, rng() < 0.6 ? T.GRAVE : T.WALL);
  }
  // Camp gobelin à l'est.
  rect(72, 37, 90, 58, T.DIRT);
  for (let i = 0; i < 18; i++) set(73 + Math.floor(rng() * 17), 38 + Math.floor(rng() * 20), T.WALL);

  // Chemins.
  const path = (x0, y0, x1, y1) => {
    let x = x0, y = y0;
    while (x !== x1 || y !== y1) {
      set(x, y, T.PATH); set(x + 1, y, T.PATH);
      if (x !== x1 && (y === y1 || rng() < 0.5)) x += Math.sign(x1 - x); else y += Math.sign(y1 - y);
    }
  };
  path(40, 28, 45, 4);   // nord : forêt des Loups
  path(68, 45, 84, 46);  // est : camp gobelin
  path(46, 68, 24, 78);  // sud-ouest : ruines

  // Village de Cendrefort (zone sûre) : un bourg aéré autour de son église, rues larges, grande place.
  const V = { x0: 26, y0: 28, x1: 68, y1: 68 };
  rect(V.x0, V.y0, V.x1, V.y1, T.GRASS);
  for (let x = V.x0; x <= V.x1; x++) { set(x, V.y0, T.WALL); set(x, V.y1, T.WALL); }
  for (let y = V.y0; y <= V.y1; y++) { set(V.x0, y, T.WALL); set(V.x1, y, T.WALL); }
  rect(40, V.y0, 42, V.y0, T.PATH);  // porte nord
  rect(46, V.y1, 48, V.y1, T.PATH);  // porte sud
  rect(V.x1, 45, V.x1, 46, T.PATH);  // porte est
  // Rues de 3 cases : tour de l'église, grand-rue vers l'est, rue de l'ouest, rue de l'auberge, rue du sud.
  rect(40, 29, 42, 48, T.PATH); rect(40, 30, 54, 32, T.PATH); rect(52, 30, 54, 48, T.PATH);
  rect(52, 45, 67, 46, T.PATH); rect(27, 43, 42, 45, T.PATH); rect(37, 43, 39, 60, T.PATH);
  rect(46, 56, 48, 67, T.PATH); rect(29, 57, 66, 58, T.PATH); rect(56, 54, 64, 55, T.PATH);
  // Grande place pavée devant le clocher, avec le puits.
  rect(40, 49, 56, 56, T.FLOOR);
  set(53, 53, T.WELL);
  // Cimetière contre l'église.
  for (let y = 35; y <= 43; y += 2) for (let x = 56; x <= 62; x += 2) set(x, y, T.GRAVE);
  for (const b of BUILDINGS) {
    for (const t of b.tiles.values()) set(t.x, t.y, t.wall ? T.BWALL : T.BFLOOR);
    if (b.door) set(b.door.x, b.door.y, T.DOOR);
    for (const f of b.furniture) set(f.x, f.y, T.FURN);
  }

  // Clairières autour des points d'apparition.
  const spawns = [
    { type: 'loup', x: 33, y: 15, count: 4, radius: 5 },
    { type: 'loup', x: 60, y: 18, count: 4, radius: 5 },
    { type: 'loup', x: 46, y: 9, count: 3, radius: 4 },
    { type: 'gobelin', x: 79, y: 43, count: 5, radius: 4 },
    { type: 'gobelin', x: 82, y: 54, count: 5, radius: 4 },
    { type: 'squelette', x: 21, y: 75, count: 5, radius: 4 },
    { type: 'zombie', x: 28, y: 84, count: 4, radius: 4 },
    { type: 'goule', x: 15, y: 87, count: 1, radius: 1 },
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
      if (t === T.TREE || t === T.GRAVE || t === T.WALL) set(x, y, oy > 68 ? T.DEAD : x > 70 ? T.DIRT : T.GRASS);
    }
  }
  // Bordure infranchissable.
  for (let i = 0; i < W; i++) { set(i, 0, T.TREE); set(i, H - 1, T.TREE); set(0, i, T.TREE); set(W - 1, i, T.TREE); }

  const safeZone = { x0: V.x0, y0: V.y0, x1: V.x1, y1: V.y1 };
  // Lieux nommés utilisés par les emplois du temps des PNJ.
  const places = {
    temple: { x: 47.5, y: 36.6 }, temple_parvis: { x: 47.5, y: 50.2 },
    taverne: { x: 31.6, y: 50.3 }, taverne_table: { x: 33.5, y: 52.4 }, taverne_coin: { x: 32.5, y: 53.4 },
    forge: { x: 61.5, y: 51.5 }, maison_garin: { x: 33.4, y: 37.5 },
    puits: { x: 52.4, y: 54.4 }, cimetiere: { x: 57.5, y: 42.0 }, cimetiere_porte: { x: 54.4, y: 44.0 },
    marche: { x: 43.5, y: 52.5 }, place: { x: 47.5, y: 53.0 },
    porte_nord: { x: 41.5, y: 29.6 }, porte_sud: { x: 47.5, y: 66.6 }, porte_est: { x: 66.6, y: 45.5 },
  };
  // Feux permanents (x, y, rayon de lumière, étiquette, hauteur au-dessus du sol en pixels).
  const fires = [
    { x: 48, y: 35.6, r: 170, label: 'La Veille', z: 16, s: 0.4 },   // sur l'autel de l'église
    { x: 62, y: 49.6, r: 120, z: 14, s: 0.8 },                       // foyer de la forge
    { x: 35.5, y: 49.6, r: 100, z: 14, s: 0.7 },                     // âtre de l'auberge
    { x: 37.4, y: 50.4, r: 90, label: 'Le Dernier Glas', lumiere: true }, // lanterne de l'auberge (dessinée dans le rendu)
    { x: 45.5, y: 50.5, r: 110, s: 0.75, brasero: true }, { x: 49.5, y: 50.5, r: 110, s: 0.75, brasero: true }, // braseros du parvis
  ];

  return {
    W, H, tiles, spawns, safeZone, places,
    respawn: { x: 47.5, y: 43.4 },
    temple: { x: 47.5, y: 40.0 },
    fires,
    buildings: BUILDINGS, buildingAt,
    name: 'Cendrefort et ses terres',
    walkable: (x, y) => x >= 0 && y >= 0 && x < W && y < H && !BLOCKING.has(tiles[y * W + x]),
    inSafeZone: (x, y) => x >= safeZone.x0 && x <= safeZone.x1 + 1 && y >= safeZone.y0 && y <= safeZone.y1 + 1,
    tileAt: (x, y) => tiles[Math.floor(y) * W + Math.floor(x)],
  };
}

export const REGIONS = [
  { name: 'Cimetière de Cendrefort', test: (x, y) => x >= 55 && x <= 63 && y >= 33 && y <= 44 },
  { name: 'Cendrefort', test: (x, y) => x >= 26 && x <= 68 && y >= 28 && y <= 68 },
  { name: 'Forêt des Loups', test: (x, y) => y < 27 },
  { name: 'Camp des pillards', test: (x, y) => x >= 71 && y >= 35 && y <= 60 },
  { name: 'Ruines du Glas', test: (x, y) => x <= 36 && y >= 69 },
  { name: 'Lac Noir', test: (x, y) => x <= 25 && y >= 30 && y <= 55 },
];
export const regionName = (x, y) => {
  const b = BUILDINGS.find((bb) => bb.id === buildingAt(x, y));
  return b ? b.name : (REGIONS.find((r) => r.test(x, y))?.name ?? 'Landes grises');
};
