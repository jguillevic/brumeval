// Découpage du monde en zones carrées de cases (logique pure, sans Phaser : testée dans test/zones.test.js).
//
// Le décor n'est créé que pour les zones proches de la caméra. Une zone entre quand sa boîte à l'écran touche la vue
// élargie de `enter` pixels, et sort quand elle ne touche plus la vue élargie de `leave` pixels (leave > enter :
// pas de va-et-vient au bord). Les objets dépassent vers le haut de leurs cases (arbres, clochers) : la boîte d'une
// zone est rehaussée de `tall` pixels.

export const ZONE = 16;
// Marges par défaut (pixels) : entrée, sortie, et hauteur maximale d'un objet au-dessus de ses cases (clocher).
export const ENTER_MARGIN = 192, LEAVE_MARGIN = 448, TALL = 448;
const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });

export const zoneKey = (zx, zy) => `${zx},${zy}`;
export const zoneOfTile = (x, y, size = ZONE) => zoneKey(Math.floor(x / size), Math.floor(y / size));

// Boîte (pixels du monde) du sol d'une zone : un losange de size × size cases.
export function zoneBox(zx, zy, size = ZONE) {
  const x0 = zx * size, y0 = zy * size, x1 = x0 + size, y1 = y0 + size;
  return { left: (x0 - y1) * (TW / 2), right: (x1 - y0) * (TW / 2), top: (x0 + y0) * (TH / 2), bottom: (x1 + y1) * (TH / 2) };
}

// Zones dont la boîte (rehaussée de `tall`) touche le rectangle `rect` ({ x, y, width, height }) élargi de `margin`.
export function zonesNear(rect, { W, H, size = ZONE, margin = 0, tall = 0 }) {
  // Rehausser les zones de `tall` revient à abaisser le bas du rectangle d'autant.
  const l = rect.x - margin, r = rect.x + rect.width + margin, t = rect.y - margin, b = rect.y + rect.height + margin + tall;
  // Cases aux quatre coins du rectangle (repère isométrique inverse), puis toutes les zones qui les englobent.
  const corners = [[l, t], [r, t], [l, b], [r, b]].map(([sx, sy]) => ({ x: (sx / (TW / 2) + sy / (TH / 2)) / 2, y: (sy / (TH / 2) - sx / (TW / 2)) / 2 }));
  const nx = Math.ceil(W / size), ny = Math.ceil(H / size);
  const zx0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c.x)) / size)), zx1 = Math.min(nx - 1, Math.floor(Math.max(...corners.map((c) => c.x)) / size));
  const zy0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c.y)) / size)), zy1 = Math.min(ny - 1, Math.floor(Math.max(...corners.map((c) => c.y)) / size));
  const out = new Set();
  for (let zy = zy0; zy <= zy1; zy++) for (let zx = zx0; zx <= zx1; zx++) {
    const z = zoneBox(zx, zy, size);
    if (z.right >= l && z.left <= r && z.bottom >= t && z.top <= b) out.add(zoneKey(zx, zy));
  }
  return out;
}

// Que faire des zones actives `current` (Set) pour la vue `rect` : { add, remove }, les plus proches d'abord.
export function planZones(current, rect, { W, H, size = ZONE, enter, leave, tall = 0 }) {
  const want = zonesNear(rect, { W, H, size, margin: enter, tall });
  const keep = zonesNear(rect, { W, H, size, margin: leave, tall });
  const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
  const dist = (k) => {
    const [zx, zy] = k.split(',').map(Number), z = zoneBox(zx, zy, size);
    return Math.hypot((z.left + z.right) / 2 - cx, (z.top + z.bottom) / 2 - cy);
  };
  const add = [...want].filter((k) => !current.has(k)).sort((a, b) => dist(a) - dist(b));
  const remove = [...current].filter((k) => !keep.has(k));
  return { add, remove };
}

// Index du monde par zone : décor, bâtiments (un bâtiment appartient à toutes les zones de ses cases), feux.
export function indexWorld(world, size = ZONE) {
  const zones = new Map();
  const at = (k) => { let z = zones.get(k); if (!z) zones.set(k, z = { decor: [], buildings: [], fires: [] }); return z; };
  world.decor?.forEach((d, i) => at(zoneOfTile(d.x, d.y, size)).decor.push(i));
  world.fires?.forEach((f, i) => at(zoneOfTile(f.x, f.y, size)).fires.push(i));
  const buildingZones = new Map();
  for (const b of world.buildings ?? []) {
    const ks = new Set();
    for (const t of b.tiles.values()) ks.add(zoneOfTile(t.x, t.y, size));
    buildingZones.set(b.id, [...ks]);
    for (const k of ks) at(k).buildings.push(b.id);
  }
  return { size, zones, buildingZones, get: (k) => zones.get(k) ?? { decor: [], buildings: [], fires: [] } };
}

// Rectangle de la vue (pixels du monde) centrée sur une case.
export function viewAround(pos, w, h) {
  const p = iso(pos.x, pos.y);
  return { x: p.x - w / 2, y: p.y - h / 2, width: w, height: h };
}

// Bâtiment dont les cases contiennent la position (ou null).
export const buildingOf = (world, pos) => (world.buildings ?? []).find((b) => b.tiles.has(`${Math.floor(pos.x)},${Math.floor(pos.y)}`)) ?? null;

// Liste ordonnée des textures à précharger avant d'entrer en jeu à la position `pos` :
// `base` (sol, objets…), la planche du personnage, puis, du plus proche au plus loin, les bâtiments des zones
// visibles depuis l'arrivée (extérieur et ombre ; l'intérieur seulement si l'on arrive dedans).
// `keysOf(b)` donne les clés de texture d'un bâtiment ({ ext, int, ombre } ou null).
export function startupKeys({ world, pos, view, base = [], sheets = [], keysOf, size = ZONE, margin = 0, tall = 0 }) {
  const out = [...base, ...sheets];
  const rect = viewAround(pos, view.w, view.h);
  const near = zonesNear(rect, { W: world.W, H: world.H, size, margin, tall });
  const index = indexWorld(world, size);
  const inside = buildingOf(world, pos);
  const center = iso(pos.x, pos.y);
  const seen = new Set();
  const list = [];
  for (const k of near) for (const id of index.get(k).buildings) {
    if (seen.has(id)) continue;
    seen.add(id);
    const b = world.buildings.find((x) => x.id === id);
    const keys = keysOf(b);
    if (!keys) continue;
    const c = [...b.tiles.values()].reduce((s, t) => ({ x: s.x + t.x / b.tiles.size, y: s.y + t.y / b.tiles.size }), { x: 0, y: 0 });
    const p = iso(c.x, c.y);
    list.push({ d: Math.hypot(p.x - center.x, p.y - center.y), keys: b === inside ? [keys.int, keys.ext, keys.ombre] : [keys.ext, keys.ombre] });
  }
  list.sort((a, b) => a.d - b.d);
  for (const { keys } of list) out.push(...keys);
  return [...new Set(out.filter(Boolean))];
}
