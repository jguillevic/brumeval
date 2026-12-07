// Mode « prérendu » : bâtiments et objets modélisés dans Blender (tools/blender), chargés s'ils existent.
//
// Format (un dossier par bâtiment unique, id = celui de shared/map.js, ou par modèle '<modèle>_<a|b>',
// voir docs/village-spec.md ; un modèle sert à tous ses exemplaires, recalés par translation) :
//   assets/prerendu/batiments/<id>/exterieur.png   vue fermée (murs, toit, flèche…), fond transparent
//   assets/prerendu/batiments/<id>/interieur.png   (facultatif) vue coupée : sol, murs du fond, mobilier
//   assets/prerendu/batiments/<id>/meta.json       {"id", "exterieur": {left, top, width, height}, "interieur": {…},
//                                                    "lore": [ids d'écrits dont l'icône est remplacée par le rendu],
//                                                    "flammes": {"<étiquette du feu>": hauteur en unités}}
//   left/top = coin haut-gauche de l'image dans le repère du monde (pixels, iso(x, y) = ((x - y)·32, (x + y)·16)),
//   pour l'empreinte posée en meta.origine (x0, y0) ; chaque exemplaire est décalé de son coin à cette origine.
// Objets isolés : assets/prerendu/batiments/_props/<clé>.png + _props/meta.json {"<clé>": {"ox", "oy"}}
//   (ox, oy) = pixel du point au sol, posé au centre de la case. Clés reconnues : 'puits', 'grave', 'tree',
//   'wall', 'f_<meuble>' (f_banc, f_autel…), 'lore_<genre>', et le décor du bourg (DECOR : etal, lanterne, fontaine,
//   charrette…, voir docs/village-spec.md §2) ; variantes facultatives '<clé>.1', '<clé>.2'…
//   Le jeu les lit dans un atlas unique (_atlas/props.png, images rognées), refait par scripts/atlas-props.py.
//
// Les textures sont déclarées au catalogue (textures.js) et chargées à la demande : les fonctions ci-dessous
// répondent null tant qu'une texture n'est pas dans Phaser.
import Phaser from 'phaser';
import { declare } from './textures.js';
import PROPS_ATLAS from './assets/prerendu/batiments/_atlas/props.json';
import propsUrl from './assets/prerendu/batiments/_atlas/props.png';

const METAS = import.meta.glob(['./assets/prerendu/batiments/*/meta.json', '!./assets/prerendu/batiments/_props/**'], { eager: true, import: 'default' });
const PNGS = import.meta.glob(['./assets/prerendu/batiments/*/*.png', '!./assets/prerendu/batiments/_props/**', '!./assets/prerendu/batiments/_atlas/**'], { eager: true, query: '?url', import: 'default' });

const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const RENDERS = {}; // dossier (id de bâtiment unique, ou '<modèle>_<a|b>') -> { meta, exterieur, interieur, ombre } (URL)
const PROPS = PROPS_ATLAS.frames; // clé -> { ox, oy, cases?, poids?, x, y, w, h } (cadre rogné dans l'atlas)
export const PROPS_KEY = 'props';
declare(PROPS_KEY, propsUrl, { frames: PROPS });
for (const [path, meta] of Object.entries(METAS)) {
  const dir = path.split('/').at(-2);
  const url = (name) => PNGS[`./assets/prerendu/batiments/${dir}/${name}.png`];
  // La clé est le nom du dossier : 'eglise', 'auberge'… ou un modèle 'maison_a', 'boulangerie_b'…
  const r = RENDERS[dir] = { meta, exterieur: meta.exterieur ? url('exterieur') : null, interieur: meta.interieur ? url('interieur') : null, ombre: meta.ombre ? url('ombre') : null };
  declare(`bat_${dir}_ext`, r.exterieur);
  declare(`bat_${dir}_int`, r.interieur);
  declare(`bat_${dir}_ombre`, r.ombre);
}
// Variantes d'un objet : 'grave', 'grave.1', 'grave.2'…
const VARIANTS = {};
// Variante pondérée : "poids": n dans le meta la fait revenir n fois plus souvent (remparts).
for (const k of Object.keys(PROPS)) (VARIANTS[k.split('.')[0]] ??= []).push(...Array(PROPS[k].poids ?? 1).fill(k));
for (const list of Object.values(VARIANTS)) list.sort();

const hasProps = (scene) => scene.textures.exists(PROPS_KEY);

// Dossier de rendu d'un bâtiment (variante comprise), ou null.
function renderId(b) {
  let id = b.render ?? b.id;
  // Variantes d'un modèle (« maison_a », « maison_a.1 »…) : choix stable selon l'identifiant du bâtiment.
  const n = RENDERS[id]?.meta?.variantes ?? 1;
  if (n > 1) {
    let h = 0;
    for (const c of String(b.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const v = h % n;
    if (v > 0 && RENDERS[`${id}.${v}`]) id = `${id}.${v}`;
  }
  return RENDERS[id] ? id : null;
}

// Clés des textures d'un bâtiment, chargées ou non : { ext, int, ombre } (null pour une vue absente), ou null.
export function buildingKeys(b) {
  const id = renderId(b);
  if (!id) return null;
  const r = RENDERS[id];
  return { ext: r.exterieur ? `bat_${id}_ext` : null, int: r.interieur ? `bat_${id}_int` : null, ombre: r.ombre ? `bat_${id}_ombre` : null };
}

// Rendus disponibles pour un bâtiment (objet de shared/map.js) : { meta, ext, int, ombre, dx, dy, px, py } ou null.
// Un même rendu (modèle) sert à plusieurs exemplaires : l'image est décalée PAR EXEMPLAIRE, de l'origine du rendu
// (meta.origine, (0, 0) pour un modèle) au coin du bâtiment ; la meta partagée n'est jamais modifiée.
// `all` : clés des vues déclarées, même si leur texture n'est pas encore chargée.
export function buildingRender(scene, b, all = false) {
  const id = renderId(b);
  if (!id) return null;
  const r = RENDERS[id];
  const has = (k) => all || scene.textures.exists(k);
  const ext = r.exterieur && has(`bat_${id}_ext`) ? `bat_${id}_ext` : null;
  const int = r.interieur && has(`bat_${id}_int`) ? `bat_${id}_int` : null;
  const ombre = r.ombre && has(`bat_${id}_ombre`) ? `bat_${id}_ombre` : null;
  if (!ext && !int) return null;
  const o = r.meta.origine ?? b.origine ?? { x0: 0, y0: 0 };
  const dx = b.x0 - o.x0, dy = b.y0 - o.y0;
  return { meta: r.meta, ext, int, ombre, dx, dy, px: (dx - dy) * 32, py: (dx + dy) * 16 };
}
// Rectangle d'une vue (exterieur / interieur / ombre) dans le repère du monde, pour cet exemplaire.
export const viewRect = (render, k) => {
  const m = render.meta[k];
  return { left: m.left + render.px, top: m.top + render.py, width: m.width, height: m.height };
};
// Lueurs (fenêtres, vitraux) de cet exemplaire : [x, y, hauteur] en cases.
export const renderGlows = (render) => (render.meta.lueurs ?? []).map(([x, y, z]) => [x + render.dx, y + render.dy, z]);

// Une seule lecture de l'image (getImageData) donne deux résultats, calculés à la construction :
//  - lignes non transparentes de chaque colonne (pour rogner les bandes verticales), gardées avec la texture même
//    déchargée puis rechargée ;
//  - masque d'opacité réduit (un octet par bloc de 2×2 px : 1 si l'opacité moyenne du bloc dépasse le seuil), pour
//    tester les silhouettes sans lire la texture à chaque image (voir scene.isOccluded). Pas pour les ombres.
const BOUNDS = new Map(); // clé de texture -> { top, bot }
const OPAQUE = new Map(); // clé -> { w, h, bits }
const THRESHOLD = 120;
function analyse(key, img) {
  const w = img.width, h = img.height;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  const top = new Int32Array(w).fill(h), bot = new Int32Array(w).fill(-1);
  const mw = Math.ceil(w / 2), mh = Math.ceil(h / 2), bits = new Uint8Array(mw * mh);
  const acc = new Uint16Array(mw * mh); // somme des opacités du bloc (au plus 4 x 255)
  for (let y = 0; y < h; y++) {
    const row = (y >> 1) * mw;
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > 2) { if (y < top[x]) top[x] = y; bot[x] = y; }
      acc[row + (x >> 1)] += a;
    }
  }
  for (let i = 0; i < acc.length; i++) if (acc[i] / 4 > THRESHOLD) bits[i] = 1;
  BOUNDS.set(key, { top, bot });
  if (!key.endsWith('_ombre')) OPAQUE.set(key, { w: mw, h: mh, bits });
}
function columnBounds(key, img) {
  if (!BOUNDS.has(key)) analyse(key, img);
  return BOUNDS.get(key);
}
export function opacityMask(scene, key) {
  if (OPAQUE.has(key)) return OPAQUE.get(key);
  if (!scene.textures.exists(key)) return null;
  analyse(key, scene.textures.get(key).getSourceImage());
  return OPAQUE.get(key) ?? null;
}
export const forgetMask = (key) => OPAQUE.delete(key);

// Vue extérieure découpée en bandes verticales de 32 px, une par diagonale de cases (même x écran),
// pour que le tri de profondeur avec les personnages reste juste : chaque bande prend la profondeur
// de la case la plus proche du spectateur dont le centre tombe dans la bande.
export function exteriorStrips(scene, b, render) {
  const m = viewRect(render, 'exterieur'), key = render.ext;
  const tex = scene.textures.get(key);
  const src = tex.getSourceImage();
  const { top, bot } = columnBounds(key, src);
  const depthOf = new Map();
  for (const t of b.tiles.values()) {
    const k = t.x - t.y; // centre de la case : x écran = (x - y) · 32
    depthOf.set(k, Math.max(depthOf.get(k) ?? -Infinity, (t.x + t.y + 1) * 10 + 5));
  }
  const ks = [...depthOf.keys()];
  const nearest = (k) => ks.reduce((a, b) => (Math.abs(b - k) < Math.abs(a - k) ? b : a));
  const out = [];
  // En Canvas avec roundPixels (caméra du mode prérendu), Phaser élargit chaque image d'un demi-pixel :
  // les bandes se chevaucheraient et l'ombre semi-transparente ferait des traits sombres. On compense.
  const fix = scene.renderer.type === Phaser.CANVAS;
  const k0 = Math.floor((m.left + 16) / 32), k1 = Math.ceil((m.left + m.width + 16) / 32);
  const strips = [];
  for (let k = k0; k <= k1; k++) {
    const sx0 = Math.max(0, Math.round(32 * k - 16 - m.left)), sx1 = Math.min(src.width, Math.round(32 * k + 16 - m.left));
    if (sx1 <= sx0) continue;
    let y0 = src.height, y1 = -1;
    for (let x = sx0; x < sx1; x++) { if (top[x] < y0) y0 = top[x]; if (bot[x] > y1) y1 = bot[x]; }
    if (y1 < y0) continue;
    // Bande hors de l'empreinte (débord du toit, avant-toit) : même profondeur que la colonne la plus proche
    // du bâtiment, sinon le bord du toit passerait derrière le voisin alors que le reste passe devant.
    const depth = depthOf.get(depthOf.has(k) ? k : nearest(k));
    // Bandes voisines de même profondeur : une seule image (même tri avec tout le reste, une image de moins), si
    // le rectangle commun n'ajoute pas trop de pixels transparents à dessiner (au plus 40 % ; en tout, 700 bandes
    // → 534 pour 7 % de surface en plus).
    const prev = strips.at(-1), area = (sx1 - sx0) * (y1 - y0 + 1);
    if (prev && prev.depth === depth && prev.sx1 === sx0) {
      const ny0 = Math.min(prev.y0, y0), ny1 = Math.max(prev.y1, y1);
      if ((sx1 - prev.sx0) * (ny1 - ny0 + 1) <= (prev.area + area) * 1.4) {
        Object.assign(prev, { sx1, y0: ny0, y1: ny1, area: prev.area + area });
        continue;
      }
    }
    strips.push({ sx0, sx1, y0, y1, depth, area });
  }
  for (const { sx0, sx1, y0, y1, depth } of strips) {
    const name = `c${sx0}-${sx1}`; // cadre partagé par tous les exemplaires (le décalage est un multiple de 32 px)
    if (!tex.has(name)) tex.add(name, 0, sx0, y0, sx1 - sx0, y1 - y0 + 1);
    const img = scene.add.image(m.left + sx0, m.top + y0, key, name).setOrigin(0).setDepth(depth);
    if (fix) img.setScale((sx1 - sx0) / (sx1 - sx0 + 0.5), (y1 - y0 + 1) / (y1 - y0 + 1.5));
    out.push(img);
  }
  return out;
}

// Vue intérieure : une seule image, sous les personnages et les flammes.
export function interiorImage(scene, render) {
  const m = viewRect(render, 'interieur');
  return scene.add.image(m.left, m.top, render.int).setOrigin(0).setDepth(-500);
}

// Image servant de masque d'obscurité (non affichée) : l'intérieur visible correspond exactement au rendu.
export function interiorMask(scene, render) {
  return scene.make.image({ key: render.int, add: false }).setOrigin(0);
}

// Objet isolé (puits, tombe, meuble…) posé au centre de la case, ou null s'il n'a pas de rendu.
export function propImage(scene, key, x, y, depth) {
  const list = VARIANTS[key];
  if (!list || !hasProps(scene)) return null;
  const k = list[Math.floor(hash(Math.floor(x), Math.floor(y), 11) * list.length)];
  const c = iso(x + 0.5, y + 0.5);
  return scene.add.image(c.x, c.y, PROPS_KEY, k).setDisplayOrigin(PROPS[k].ox, PROPS[k].oy).setDepth(depth);
}

// Objet de décor du bourg (DECOR de shared/map.js) : image rendue (variante tirée par case), ou null.
// Les cases occupées viennent de la carte ; la profondeur est celle de la case la plus proche du spectateur.
export function decorImage(scene, d) {
  const list = VARIANTS[d.key];
  if (!list || !hasProps(scene)) return null;
  const k = d.variant !== undefined ? (list.find((x) => x === (d.variant ? `${d.key}.${d.variant}` : d.key)) ?? list[0])
    : list[Math.floor(hash(d.x, d.y, 13) * list.length)];
  const c = iso(d.x + 0.5, d.y + 0.5);
  return scene.add.image(c.x, c.y, PROPS_KEY, k).setDisplayOrigin(PROPS[k].ox, PROPS[k].oy);
}

// Cadre d'un objet rendu (variante tirée par case), pour le peindre dans une texture (sols de la crypte) :
// { key, frame, ox, oy } ou null. Ne dépend pas du chargement : l'atlas des objets est une texture de base.
export function propFrame(key, x, y) {
  const list = VARIANTS[key];
  if (!list) return null;
  const k = list[Math.floor(hash(Math.floor(x), Math.floor(y), 17) * list.length)];
  return { key: PROPS_KEY, frame: k, ox: PROPS[k].ox, oy: PROPS[k].oy };
}
export const hasProp = (key) => !!PROPS[key];

// Pour les vues mobiles (écrits) : texture, cadre et origine d'un objet rendu, ou null.
export function propTexture(scene, key) {
  const list = VARIANTS[key];
  if (!list || !hasProps(scene)) return null;
  return { key: PROPS_KEY, frame: list[0], ox: PROPS[list[0]].ox, oy: PROPS[list[0]].oy };
}

// Ombre portée au sol : une image à part, posée sous tout le reste (personnages, objets, autres bâtiments).
// Rognée à sa partie visible (cadre « v ») : la carte graphique ne traite pas les grands bords transparents.
export function shadowImage(scene, render) {
  if (!render.ombre) return null;
  const m = viewRect(render, 'ombre'), key = render.ombre;
  const tex = scene.textures.get(key);
  if (!tex.has('v')) {
    const src = tex.getSourceImage();
    const { top, bot } = columnBounds(key, src);
    let x0 = src.width, x1 = -1, y0 = src.height, y1 = -1;
    for (let x = 0; x < src.width; x++) if (bot[x] >= 0) { x0 = Math.min(x0, x); x1 = x; y0 = Math.min(y0, top[x]); y1 = Math.max(y1, bot[x]); }
    if (x1 < 0) return null;
    tex.add('v', 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
  const f = tex.get('v');
  // Ombre stockée en réduction (meta.ombre.echelle, scripts/batiments-alleger.py) : agrandie d'autant à l'affichage.
  const k = 1 / (render.meta.ombre.echelle ?? 1);
  return scene.add.image(m.left + f.cutX * k, m.top + f.cutY * k, key, 'v').setOrigin(0).setScale(k).setDepth(-900);
}
