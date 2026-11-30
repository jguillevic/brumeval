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

const RENDERS = {}; // dossier (id de bâtiment unique, ou '<modèle>_<a|b>') -> { meta, exterieur, interieur, ombre } (URL)
const PROPS = {};   // clé -> { ox, oy, cases?, url }
for (const [path, meta] of Object.entries(METAS)) {
  const dir = path.split('/').at(-2);
  const url = (name) => PNGS[`./assets/prerendu/batiments/${dir}/${name}.png`];
  if (dir === '_props') {
    for (const [k, o] of Object.entries(meta)) if (url(k)) PROPS[k] = { ...o, url: url(k) };
    continue;
  }
  // La clé est le nom du dossier : 'eglise', 'auberge'… ou un modèle 'maison_a', 'boulangerie_b'…
  RENDERS[dir] = { meta, exterieur: meta.exterieur ? url('exterieur') : null, interieur: meta.interieur ? url('interieur') : null, ombre: meta.ombre ? url('ombre') : null };
}
// Variantes d'un objet : 'grave', 'grave.1', 'grave.2'…
const VARIANTS = {};
// Variante pondérée : "poids": n dans le meta la fait revenir n fois plus souvent (remparts).
for (const k of Object.keys(PROPS)) (VARIANTS[k.split('.')[0]] ??= []).push(...Array(PROPS[k].poids ?? 1).fill(k));
for (const list of Object.values(VARIANTS)) list.sort();

export function preloadBatiments(scene) {
  for (const [id, r] of Object.entries(RENDERS)) {
    if (r.exterieur) scene.load.image(`bat_${id}_ext`, r.exterieur);
    if (r.interieur) scene.load.image(`bat_${id}_int`, r.interieur);
    if (r.ombre) scene.load.image(`bat_${id}_ombre`, r.ombre);
  }
  for (const [k, p] of Object.entries(PROPS)) scene.load.image(`prop_${k}`, p.url);
}

// Rendus disponibles pour un bâtiment (objet de shared/map.js) : { meta, ext, int, ombre, dx, dy, px, py } ou null.
// Un même rendu (modèle) sert à plusieurs exemplaires : l'image est décalée PAR EXEMPLAIRE, de l'origine du rendu
// (meta.origine, (0, 0) pour un modèle) au coin du bâtiment ; la meta partagée n'est jamais modifiée.
export function buildingRender(scene, b) {
  let id = b.render ?? b.id;
  // La tour de guet a le même rendu dans les deux orientations : _b peut manquer.
  if (!RENDERS[id] && b.template === 'tour_garde') id = 'tour_garde_a';
  // Variantes d'un modèle (« maison_a », « maison_a.1 »…) : choix stable selon l'identifiant du bâtiment.
  const n = RENDERS[id]?.meta?.variantes ?? 1;
  if (n > 1) {
    let h = 0;
    for (const c of String(b.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const v = h % n;
    if (v > 0 && RENDERS[`${id}.${v}`]) id = `${id}.${v}`;
  }
  const r = RENDERS[id];
  if (!r) return null;
  const ext = r.exterieur && scene.textures.exists(`bat_${id}_ext`) ? `bat_${id}_ext` : null;
  const int = r.interieur && scene.textures.exists(`bat_${id}_int`) ? `bat_${id}_int` : null;
  const ombre = r.ombre && scene.textures.exists(`bat_${id}_ombre`) ? `bat_${id}_ombre` : null;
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

// Lignes non transparentes de chaque colonne (pour rogner les bandes verticales).
const BOUNDS = new WeakMap(); // une seule analyse par image, partagée par les exemplaires d'un modèle
function columnBounds(img) {
  if (BOUNDS.has(img)) return BOUNDS.get(img);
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
  BOUNDS.set(img, { top, bot });
  return { top, bot };
}

// Vue extérieure découpée en bandes verticales de 32 px, une par diagonale de cases (même x écran),
// pour que le tri de profondeur avec les personnages reste juste : chaque bande prend la profondeur
// de la case la plus proche du spectateur dont le centre tombe dans la bande.
export function exteriorStrips(scene, b, render) {
  const m = viewRect(render, 'exterieur'), key = render.ext;
  const tex = scene.textures.get(key);
  const src = tex.getSourceImage();
  const { top, bot } = columnBounds(src);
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
  const fix = scene.renderer.type === Phaser.CANVAS && scene.pixel;
  const k0 = Math.floor((m.left + 16) / 32), k1 = Math.ceil((m.left + m.width + 16) / 32);
  for (let k = k0; k <= k1; k++) {
    const sx0 = Math.max(0, Math.round(32 * k - 16 - m.left)), sx1 = Math.min(src.width, Math.round(32 * k + 16 - m.left));
    if (sx1 <= sx0) continue;
    let y0 = src.height, y1 = -1;
    for (let x = sx0; x < sx1; x++) { if (top[x] < y0) y0 = top[x]; if (bot[x] > y1) y1 = bot[x]; }
    if (y1 < y0) continue;
    const name = `c${sx0}`; // cadre partagé par tous les exemplaires (le décalage est un multiple de 32 px)
    if (!tex.has(name)) tex.add(name, 0, sx0, y0, sx1 - sx0, y1 - y0 + 1);
    // Bande hors de l'empreinte (débord du toit, avant-toit) : même profondeur que la colonne la plus proche
    // du bâtiment, sinon le bord du toit passerait derrière le voisin alors que le reste passe devant.
    const depth = depthOf.get(depthOf.has(k) ? k : nearest(k));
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
  if (!list) return null;
  const k = list[Math.floor(hash(Math.floor(x), Math.floor(y), 11) * list.length)];
  if (!scene.textures.exists(`prop_${k}`)) return null;
  const c = iso(x + 0.5, y + 0.5);
  return scene.add.image(c.x, c.y, `prop_${k}`).setDisplayOrigin(PROPS[k].ox, PROPS[k].oy).setDepth(depth);
}

// Objet de décor du bourg (DECOR de shared/map.js) : image rendue (variante tirée par case), ou null.
// Les cases occupées viennent de la carte ; la profondeur est celle de la case la plus proche du spectateur.
export function decorImage(scene, d) {
  const list = VARIANTS[d.key];
  if (!list) return null;
  const k = d.variant !== undefined ? (list.find((x) => x === (d.variant ? `${d.key}.${d.variant}` : d.key)) ?? list[0])
    : list[Math.floor(hash(d.x, d.y, 13) * list.length)];
  if (!scene.textures.exists(`prop_${k}`)) return null;
  const c = iso(d.x + 0.5, d.y + 0.5);
  return scene.add.image(c.x, c.y, `prop_${k}`).setDisplayOrigin(PROPS[k].ox, PROPS[k].oy);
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
  const m = viewRect(render, 'ombre');
  return scene.add.image(m.left, m.top, render.ombre).setOrigin(0).setDepth(-900);
}
