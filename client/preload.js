// Préchargement : dès l'écran titre, les textures nécessaires à l'arrivée en jeu se chargent en arrière-plan
// (décor de base, planches des personnages jouables, bâtiments visibles depuis le point d'arrivée).
// L'écran de chargement (main.js) n'attend plus que ce qui manque encore au moment d'entrer.
import { MAIN_MAP, MAPS, buildWorld } from '../shared/map.js';
import { catalogKeys, loadGroup, request } from './textures.js';
import { buildingKeys } from './prerendu-batiments.js';
import { startupKeys, ENTER_MARGIN, TALL } from './zones.js';

export const BASE_KEYS = ['pr_sol', 'pr_obj', 'props', 'pr_feu'];
const CLASS_SHEETS = ['pr_guerrier', 'pr_magicien', 'pr_clerc'];

const worlds = new Map(); // carte -> monde (construit une fois ici)
const worldOf = (id) => { if (!worlds.has(id)) worlds.set(id, buildWorld(id)); return worlds.get(id); };
let current = null; // { keys, done, total, promise, listeners }

// Arrivée : la carte et la position de la sauvegarde si elles valent encore (même règle que server/zone.js, savedPos),
// sinon le point de réapparition du monde ouvert. Les textures préchargées sont celles de cette carte-là.
function arrival(save) {
  const pos = save?.pos, map = typeof pos?.map === 'string' && MAPS[pos.map] ? pos.map : MAIN_MAP;
  const world = worldOf(map);
  if (pos && (pos.map ?? MAIN_MAP) === map && (pos.v ?? 1) === (world.version ?? 1) && world.playerWalkable(Math.floor(pos.x), Math.floor(pos.y))) return { world, pos };
  const main = worldOf(MAIN_MAP);
  return { world: main, pos: main.respawn };
}

// Liste ordonnée des textures du démarrage (le personnage sauvegardé d'abord, s'il y en a un).
export function startupList(save, view = { w: innerWidth, h: innerHeight }) {
  const sheets = save?.cls ? [`pr_${save.cls}`, ...CLASS_SHEETS] : CLASS_SHEETS;
  const { world, pos } = arrival(save);
  return startupKeys({ world, pos, view, base: BASE_KEYS, sheets, keysOf: buildingKeys, margin: ENTER_MARGIN, tall: TALL });
}

// Lance (une fois) le préchargement ; `onProgress(fait, total)` est rappelé à chaque fichier.
export function startPreload(save, onProgress) {
  if (current) { if (onProgress) current.listeners.add(onProgress); return current; }
  const keys = startupList(save);
  current = { keys, done: 0, total: keys.length, listeners: new Set(onProgress ? [onProgress] : []) };
  current.promise = loadGroup(keys, (done, total) => {
    current.done = done; current.total = total;
    for (const l of current.listeners) l(done, total);
  });
  // Ensuite, sans bloquer l'entrée en jeu (hors barre de progression) : planches des PNJ et des villageois, qu'on croise
  // en marchant dans le bourg. Téléchargées et décodées d'avance, elles n'attendent plus que leur téléversement.
  // Pas sur un appareil modeste ou en données économes : environ 40 Mo gardés en mémoire et 3 Mo à télécharger ;
  // il reste le préchargement à l'approche (scene.upsert, FAR_PREFETCH).
  if (frugal()) return current;
  current.promise.then(() => {
    for (const k of catalogKeys()) if (k.startsWith('pr_npc_') || k.startsWith('pr_villageois_')) request(k, 30).catch(() => {});
  });
  return current;
}

export const preloadState = () => current;

// Peu de mémoire (2 Go ou moins, si le navigateur le dit), économiseur de données ou réseau lent.
export function frugal() {
  if (typeof navigator === 'undefined') return false;
  const c = navigator.connection;
  return (navigator.deviceMemory ?? 8) <= 2 || !!c?.saveData || ['slow-2g', '2g', '3g'].includes(c?.effectiveType);
}
