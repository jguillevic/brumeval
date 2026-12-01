// Style « prérendu » : personnages rendus en 3D (projet Flare, CC-BY-SA 3.0, voir LICENSE-ASSETS.md),
// sauf le loup, modélisé et rendu pour Brumeval avec Blender (tools/blender/loup.py).
// Planches : 8 lignes (directions Flare) × 16 colonnes (4 attente, 8 course, 4 attaque).
// Le serveur n'envoie que des positions : direction et marche sont déduites côté client.
import META from './assets/prerendu/meta.json';
import guerrier from './assets/prerendu/guerrier.png';
import magicien from './assets/prerendu/magicien.png';
import clerc from './assets/prerendu/clerc.png';
import gobelin from './assets/prerendu/gobelin.png';
import squelette from './assets/prerendu/squelette.png';
import zombie from './assets/prerendu/zombie.png';
import goule from './assets/prerendu/goule.png';
import loup from './assets/prerendu/loup.png';
// PNJ du village : calques Flare recolorés (scripts/prerendu-atlas.py, table NPCS).
import npc_aldegonde from './assets/prerendu/npc_aldegonde.png';
import npc_garin from './assets/prerendu/npc_garin.png';
import npc_ysabeau from './assets/prerendu/npc_ysabeau.png';
import npc_hugues from './assets/prerendu/npc_hugues.png';
import npc_melis from './assets/prerendu/npc_melis.png';
import npc_bertil from './assets/prerendu/npc_bertil.png';
import npc_fennec from './assets/prerendu/npc_fennec.png';
import { declare } from './textures.js';
import { MONSTERS } from '../shared/monsters.js';
// Habitants anonymes et leurs variantes (table VILLAGEOIS du même script, ex. « villageois_garde.1 ») :
// toutes les planches villageois_*.png sont chargées ; le serveur choisit la planche via `sprite`.
const VILLAGEOIS = import.meta.glob('./assets/prerendu/villageois_*.png', { eager: true, import: 'default' });

const URLS = {
  guerrier, magicien, clerc, gobelin, squelette, zombie, goule, loup,
  npc_aldegonde, npc_garin, npc_ysabeau, npc_hugues, npc_melis, npc_bertil, npc_fennec,
};
for (const [path, url] of Object.entries(VILLAGEOIS)) {
  const key = path.slice(path.lastIndexOf('/') + 1, -4);
  if (META[key]) URLS[key] = url;
}
const COLS = 16;
const ANIMS = { idle: [0, 4, 5, -1, true], run: [4, 8, 12, -1, false], swing: [12, 4, 12, 0, false] };

// Planches déclarées au catalogue des textures (chargées à la demande, voir scene.sheetReady).
// Planche serrée (META[key].frames, scripts/prerendu-serrer.py) : un cadre rogné par pose, numéroté comme la grille
// (ligne × 16 + colonne) ; sinon, ancienne grille de cases égales.
for (const [key, url] of Object.entries(URLS)) declare(`pr_${key}`, url, sheetFrames(META[key]));

export function sheetFrames(m) {
  if (!m.frames) return { sheet: { frameWidth: m.w, frameHeight: m.h } };
  const frames = {};
  m.frames.forEach(([x, y, w, h, dx, dy], i) => { frames[i] = { x, y, w, h, trim: { w: m.w, h: m.h, x: dx, y: dy } }; });
  return { frames };
}

// Animations d'une planche (à créer quand sa texture arrive dans Phaser, à retirer avant de la décharger).
export function createPrerenduAnims(scene, key) {
  if (!scene.textures.exists(`pr_${key}`) || scene.anims.exists(`pr_${key}_idle_0`)) return;
  for (let d = 0; d < 8; d++) {
    for (const [name, [start, n, rate, repeat, yoyo]] of Object.entries(ANIMS)) {
      const frames = Array.from({ length: n }, (_, i) => ({ key: `pr_${key}`, frame: d * COLS + start + i }));
      scene.anims.create({ key: `pr_${key}_${name}_${d}`, frames, frameRate: rate, repeat, yoyo });
    }
  }
}
export function removePrerenduAnims(scene, key) {
  for (let d = 0; d < 8; d++) for (const name of Object.keys(ANIMS)) scene.anims.remove(`pr_${key}_${name}_${d}`);
}

const known = (k) => !!(k && META[k] && URLS[k]);

// Clé de planche pour une entité (classe de joueur, type de monstre ou PNJ), ou null (pas de planche : silhouette de repli).
// PNJ : `data.sprite` (ex. 'villageois_garde.1') s'il désigne une planche connue, sinon `npc_<key>`, sinon sa planche de base.
// La planche peut ne pas être encore chargée : voir scene.sheetReady.
export function prerenduKey(scene, kind, data) {
  if (kind === 'npc' && known(data.sprite)) return data.sprite;
  // Un monstre sans planche à lui en emprunte une (MONSTERS[type].sheet : le pendu prend celle du Levé).
  const k = kind === 'player' ? data.cls : kind === 'monster' ? (known(data.type) ? data.type : MONSTERS[data.type]?.sheet) : kind === 'npc' ? `npc_${data.key}` : null;
  if (known(k)) return k;
  return kind === 'npc' && known(data.spriteBase) ? data.spriteBase : null;
}

export const prerenduMeta = (k) => META[k];

// Direction Flare (0 = ouest écran, 2 = nord, 4 = est, 6 = sud/face) d'après un déplacement en cases.
export function flareDir(dx, dy) {
  const val = Math.atan2(dy, dx) / (Math.PI / 4);
  return (((val < 0 ? Math.ceil(val - 0.5) : Math.floor(val + 0.5)) + 5) % 8 + 8) % 8;
}
