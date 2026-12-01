// Préchargement : dès l'écran titre, les textures nécessaires à l'arrivée en jeu se chargent en arrière-plan
// (décor de base, planches des personnages jouables, bâtiments visibles depuis le point d'arrivée).
// L'écran de chargement (main.js) n'attend plus que ce qui manque encore au moment d'entrer.
import { buildWorld } from '../shared/map.js';
import { catalogKeys, loadGroup, request } from './textures.js';
import { buildingKeys } from './prerendu-batiments.js';
import { startupKeys, ENTER_MARGIN, TALL } from './zones.js';

export const BASE_KEYS = ['pr_sol', 'pr_obj', 'props', 'pr_feu'];
const CLASS_SHEETS = ['pr_guerrier', 'pr_magicien', 'pr_clerc'];

let world = null;
let current = null; // { keys, done, total, promise, listeners }

// Position d'arrivée : celle de la sauvegarde si elle date de la carte actuelle, sinon le point de réapparition.
function arrival(save) {
  world ??= buildWorld();
  const pos = save?.pos;
  if (pos && (pos.v ?? 1) === (world.version ?? 1) && world.walkable(Math.floor(pos.x), Math.floor(pos.y))) return pos;
  return world.respawn;
}

// Liste ordonnée des textures du démarrage (le personnage sauvegardé d'abord, s'il y en a un).
export function startupList(save, view = { w: innerWidth, h: innerHeight }) {
  world ??= buildWorld();
  const sheets = save?.cls ? [`pr_${save.cls}`, ...CLASS_SHEETS] : CLASS_SHEETS;
  return startupKeys({ world, pos: arrival(save), view, base: BASE_KEYS, sheets, keysOf: buildingKeys, margin: ENTER_MARGIN, tall: TALL });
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
  current.promise.then(() => {
    for (const k of catalogKeys()) if (k.startsWith('pr_npc_') || k.startsWith('pr_villageois_')) request(k, 30).catch(() => {});
  });
  return current;
}

export const preloadState = () => current;
