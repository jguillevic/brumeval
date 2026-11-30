import { BUILDINGS } from '../shared/map.js';
// Mode « prérendu » : bâtiments et objets modélisés dans Blender (tools/blender), chargés s'ils existent.
//
// Format (un dossier par bâtiment, id = celui de shared/map.js) :
//   assets/prerendu/batiments/<id>/exterieur.png   vue fermée (murs, toit, flèche…), fond transparent
//   assets/prerendu/batiments/<id>/interieur.png   (facultatif) vue coupée : sol, murs du fond, mobilier
//   assets/prerendu/batiments/<id>/meta.json       {"id", "exterieur": {left, top, width, height}, "interieur": {…},
//                                                    "lore": [ids d'écrits dont l'icône est remplacée par le rendu],
//                                                    "flammes": {"<étiquette du feu>": hauteur en unités}}
//   left/top = coin haut-gauche de l'image dans le repère du monde (pixels, iso(x, y) = ((x - y)·32, (x + y)·16)).
// Objets isolés : assets/prerendu/batiments/_props/<clé>.png + _props/meta.json {"<clé>": {"ox", "oy"}}
//   (ox, oy) = pixel du point au sol, posé au centre de la case. Clés reconnues : 'puits', 'grave', 'tree',
//   'wall', 'f_<meuble>' (f_banc, f_autel…), 'lore_<genre>' ; variantes facultatives '<clé>.1', '<clé>.2'…
import Phaser from 'phaser';

const METAS = import.meta.glob('./assets/prerendu/batiments/*/meta.json', { eager: true, import: 'default' });
const PNGS = import.meta.glob('./assets/prerendu/batiments/*/*.png', { eager: true, query: '?url', import: 'default' });

const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const RENDERS = {}; // id -> { meta, exterieur, interieur } (URL des images)
const PROPS = {};   // clé -> { ox, oy, url }
for (const [path, meta] of Object.entries(METAS)) {
  const dir = path.split('/').at(-2);
  const url = (name) => PNGS[`./assets/prerendu/batiments/${dir}/${name}.png`];
  if (dir === '_props') {
    for (const [k, o] of Object.entries(meta)) if (url(k)) PROPS[k] = { ...o, url: url(k) };
    continue;
  }
  const id = meta.id ?? dir;
  recaler(id, meta);
  RENDERS[id] = { meta, exterieur: meta.exterieur ? url('exterieur') : null, interieur: meta.interieur ? url('interieur') : null, ombre: meta.ombre ? url('ombre') : null };
}

// Un bâtiment déplacé sur la carte garde son rendu : on translate simplement l'image.
// meta.origine (ou, à défaut, l'origine d'origine du bâtiment) = coin de l'empreinte au moment du rendu.
function recaler(id, meta) {
  const b = BUILDINGS.find((x) => x.id === id);
  if (!b) return;
  const o = meta.origine ?? b.origine;
  const dx = b.x0 - o.x0, dy = b.y0 - o.y0;
  if (!dx && !dy) return;
  const px = (dx - dy) * 32, py = (dx + dy) * 16;
  for (const k of ['exterieur', 'interieur', 'ombre']) if (meta[k]) meta[k] = { ...meta[k], left: meta[k].left + px, top: meta[k].top + py };
  if (meta.lueurs) meta.lueurs = meta.lueurs.map(([x, y, z]) => [x + dx, y + dy, z]);
  meta.origine = { x0: b.x0, y0: b.y0 };
}
// Variantes d'un objet : 'grave', 'grave.1', 'grave.2'…
const VARIANTS = {};
for (const k of Object.keys(PROPS)) (VARIANTS[k.split('.')[0]] ??= []).push(k);
for (const list of Object.values(VARIANTS)) list.sort();

export function preloadBatiments(scene) {
  for (const [id, r] of Object.entries(RENDERS)) {
    if (r.exterieur) scene.load.image(`bat_${id}_ext`, r.exterieur);
    if (r.interieur) scene.load.image(`bat_${id}_int`, r.interieur);
    if (r.ombre) scene.load.image(`bat_${id}_ombre`, r.ombre);
  }
  for (const [k, p] of Object.entries(PROPS)) scene.load.image(`prop_${k}`, p.url);
}

// Rendus disponibles pour un bâtiment : { meta, ext: clé|null, int: clé|null } ou null.
export function buildingRender(scene, id) {
  const r = RENDERS[id];
  if (!r) return null;
  const ext = r.exterieur && scene.textures.exists(`bat_${id}_ext`) ? `bat_${id}_ext` : null;
  const int = r.interieur && scene.textures.exists(`bat_${id}_int`) ? `bat_${id}_int` : null;
  const ombre = r.ombre && scene.textures.exists(`bat_${id}_ombre`) ? `bat_${id}_ombre` : null;
  return ext || int ? { meta: r.meta, ext, int, ombre } : null;
}

// Lignes non transparentes de chaque colonne (pour rogner les bandes verticales).
function columnBounds(img) {
  const w = img.width, h = img.height;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  const top = new Int32Array(w).fill(h), bot = new Int32Array(w).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 2) { if (y < top[x]) top[x] = y; bot[x] = y; }
  }
  return { top, bot };
}

// Vue extérieure découpée en bandes verticales de 32 px, une par diagonale de cases (même x écran),
// pour que le tri de profondeur avec les personnages reste juste : chaque bande prend la profondeur
// de la case la plus proche du spectateur dont le centre tombe dans la bande.
export function exteriorStrips(scene, b, render) {
  const m = render.meta.exterieur, key = render.ext;
  const tex = scene.textures.get(key);
  const src = tex.getSourceImage();
  const { top, bot } = columnBounds(src);
  const depthOf = new Map();
  for (const t of b.tiles.values()) {
    const k = t.x - t.y; // centre de la case : x écran = (x - y) · 32
    depthOf.set(k, Math.max(depthOf.get(k) ?? -Infinity, (t.x + t.y + 1) * 10 + 5));
  }
  const out = [];
  // En Canvas avec roundPixels (caméra du mode prérendu), Phaser élargit chaque image d'un demi-pixel :
  // les bandes se chevaucheraient et l'ombre semi-transparente ferait des traits sombres. On compense.
  const fix = scene.renderer.type === Phaser.CANVAS && scene.pixel;
  const k0 = Math.floor((m.left + 16) / 32), k1 = Math.ceil((m.left + m.width + 16) / 32);
  for (let k = k0; k <= k1; k++) {
    const sx0 = Math.max(0, Math.round(32 * k - 16 - m.left)), sx1 = Math.min(src.width, Math.round(32 * k + 16 - m.left));
    if (sx1 <= sx0) continue;
    let y0 = src.height, y1 = -1;
    for (let x = sx0; x < sx1; x++) { if (top[x] < y0) y0 = top[x]; if (bot[x] > y1) y1 = bot[x]; }
    if (y1 < y0) continue;
    const name = `s${k}`;
    if (!tex.has(name)) tex.add(name, 0, sx0, y0, sx1 - sx0, y1 - y0 + 1);
    // Bande sans case du bâtiment : seulement de l'ombre portée au sol, sous les personnages.
    const depth = depthOf.get(k) ?? -400;
    const img = scene.add.image(m.left + sx0, m.top + y0, key, name).setOrigin(0).setDepth(depth);
    if (fix) img.setScale((sx1 - sx0) / (sx1 - sx0 + 0.5), (y1 - y0 + 1) / (y1 - y0 + 1.5));
    out.push(img);
  }
  return out;
}

// Vue intérieure : une seule image, sous les personnages et les flammes.
export function interiorImage(scene, render) {
  const m = render.meta.interieur;
  return scene.add.image(m.left, m.top, render.int).setOrigin(0).setDepth(-500);
}

// Image servant de masque d'obscurité (non affichée) : l'intérieur visible correspond exactement au rendu.
export function interiorMask(scene, render) {
  return scene.make.image({ key: render.int, add: false }).setOrigin(0);
}

// Objet isolé (puits, tombe, meuble…) posé au centre de la case, ou null s'il n'a pas de rendu.
export function propImage(scene, key, x, y, depth) {
  const list = VARIANTS[key];
  if (!list) return null;
  const k = list[Math.floor(hash(Math.floor(x), Math.floor(y), 11) * list.length)];
  if (!scene.textures.exists(`prop_${k}`)) return null;
  const c = iso(x + 0.5, y + 0.5);
  return scene.add.image(c.x, c.y, `prop_${k}`).setDisplayOrigin(PROPS[k].ox, PROPS[k].oy).setDepth(depth);
}

// Pour les vues mobiles (écrits) : texture et origine d'un objet rendu, ou null.
export function propTexture(scene, key) {
  const list = VARIANTS[key];
  if (!list || !scene.textures.exists(`prop_${list[0]}`)) return null;
  return { key: `prop_${list[0]}`, ox: PROPS[list[0]].ox, oy: PROPS[list[0]].oy };
}

// Ombre portée au sol : une image à part, posée sous tout le reste (personnages, objets, autres bâtiments).
export function shadowImage(scene, render) {
  if (!render.ombre) return null;
  const m = render.meta.ombre;
  return scene.add.image(m.left, m.top, render.ombre).setOrigin(0).setDepth(-900);
}
