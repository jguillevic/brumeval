// Repères de la carte de zone (touche L, solo) : lieux découverts, écrits lus, PNJ connus à leur poste de jour.
// Logique pure, testée dans test/brouillard.test.js ; le dessin est dans client/carte.js.
import { MAIN_MAP } from './map.js';
import { LABELS } from './lieux.js';
import { LORE_OBJECTS, NPCS } from './lore.js';
import { isSeen } from './brouillard.js';


// Pour chaque région nommée : ses cases (première région qui répond, comme regionName) et le point où écrire son nom.
const anchorsCache = new WeakMap();
export function regionAnchors(world) {
  if (anchorsCache.has(world)) return anchorsCache.get(world);
  const acc = new Map();
  for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) {
    const r = world.regions.find((rr) => rr.test(x, y));
    if (!r) continue;
    let a = acc.get(r.name);
    if (!a) acc.set(r.name, a = { name: r.name, sx: 0, sy: 0, cells: [] });
    a.sx += x + 0.5; a.sy += y + 0.5; a.cells.push(y * world.W + x);
  }
  const out = [...acc.values()].map((a) => ({ name: a.name, ...(LABELS[a.name] ?? { x: a.sx / a.cells.length, y: a.sy / a.cells.length }), cells: a.cells }));
  anchorsCache.set(world, out);
  return out;
}

// Poste de jour d'un PNJ (lieu de son emploi du temps à midi ; la ronde : son premier point), ou null.
export function npcPost(def, world, hour = 12) {
  const e = def.schedule?.find(([a, b]) => a <= hour && hour < b);
  if (!e) return null;
  const where = e[2] === 'ronde' ? def.patrol?.[0] : e[2];
  const p = world.places[where];
  return p ? { x: p.x, y: p.y } : null;
}

// Repères à afficher : seulement ce que le personnage a découvert.
//   regions : régions dont au moins `minCells` cases ont été vues (nom sur la partie vue) ;
//   buildings : bâtiments ouverts dont une case a été vue ;
//   lore : écrits lus (drapeau du personnage) ; npcs : PNJ rencontrés (char.met), à leur poste de jour.
export function mapMarkers({ fog, char, world, minCells = 4 }) {
  const seenCell = (i) => isSeen(fog, i % world.W, Math.floor(i / world.W));
  // Nom écrit à son point d'ancrage s'il a été vu, sinon au centre de la partie découverte (pas en terre inconnue).
  const regions = [];
  for (const a of regionAnchors(world)) {
    let n = 0, sx = 0, sy = 0;
    for (const i of a.cells) if (seenCell(i)) { n++; sx += (i % world.W) + 0.5; sy += Math.floor(i / world.W) + 0.5; }
    if (n < minCells) continue;
    regions.push(isSeen(fog, a.x, a.y) ? { name: a.name, x: a.x, y: a.y } : { name: a.name, x: sx / n, y: sy / n });
  }
  const buildings = world.buildings.filter((b) => !b.closed && b.door && [...b.tiles.values()].some((t) => isSeen(fog, t.x, t.y)))
    .map((b) => {
      const ts = [...b.tiles.values()];
      return { id: b.id, name: b.name, x: ts.reduce((s, t) => s + t.x + 0.5, 0) / ts.length, y: ts.reduce((s, t) => s + t.y + 0.5, 0) / ts.length };
    });
  const flags = char?.flags ?? {};
  const map = world.id ?? MAIN_MAP;
  const lore = LORE_OBJECTS.filter((o) => flags[o.flag] && (o.map ?? MAIN_MAP) === map).map((o) => ({ id: o.id, title: o.title, x: o.x, y: o.y }));
  const met = char?.met ?? {};
  // Les PNJ vivent dans le monde ouvert : on ne les montre pas sur la carte d'une autre.
  const npcs = Object.entries(NPCS).filter(([k]) => met[k] && map === MAIN_MAP).map(([key, def]) => {
    const p = npcPost(def, world);
    return p && { key, name: def.name, title: def.title, ...p };
  }).filter(Boolean);
  return { regions, buildings, lore, npcs };
}
