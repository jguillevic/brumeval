// Brouillard de guerre (solo), logique pure sans navigateur : testée dans test/brouillard.test.js.
//
// Ce que le personnage a déjà vu est mémorisé case par case sur la grille du monde (128 × 128) : un bit par case,
// soit 2 Ko, enregistrés en base64 avec la partie (client/saves.js). Le personnage voit dans un cercle autour de lui,
// plus petit la nuit ; dans un bâtiment, il voit tout l'intérieur, et rien du dehors.

// Rayon de vision (en cases) selon le moment de la journée (shared/calendar.js, periodAt).
export const VISION = { jour: 13, aube: 10, soir: 10, nuit: 7 };
// Une chandelle allumée (shared/rules.js, USABLES et CHANDELLE) éclaire la nuit : au moins la vision du soir.
export const VISION_CHANDELLE = 10;
export const visionRadius = (period, chandelle = false) => Math.max(VISION[period] ?? VISION.jour, chandelle ? VISION_CHANDELLE : 0);

export const FOG_VERSION = 1;

export function createFog(W = 128, H = 128) {
  return { W, H, bits: new Uint8Array(Math.ceil((W * H) / 8)), count: 0 };
}

export function isSeen(fog, x, y) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= fog.W || y >= fog.H) return false;
  const i = y * fog.W + x;
  return (fog.bits[i >> 3] & (1 << (i & 7))) !== 0;
}

// Marque une case comme vue ; vrai si elle ne l'était pas.
export function markSeen(fog, x, y) {
  if (x < 0 || y < 0 || x >= fog.W || y >= fog.H) return false;
  const i = y * fog.W + x, b = 1 << (i & 7);
  if (fog.bits[i >> 3] & b) return false;
  fog.bits[i >> 3] |= b;
  fog.count++;
  return true;
}

// Une case (son centre) est-elle dans le cercle de vision de rayon r autour de (cx, cy) ?
export const inSight = (cx, cy, x, y, r) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r;

// Cases vues depuis (cx, cy) dans un rayon r : renvoie le nombre de cases nouvellement découvertes.
export function reveal(fog, cx, cy, r) {
  let n = 0;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(fog.W - 1, Math.floor(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(fog.H - 1, Math.floor(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inSight(cx, cy, x, y, r) && markSeen(fog, x, y)) n++;
  return n;
}

// Liste de cases ({ x, y }, ex. b.tiles.values() d'un bâtiment) : nombre de cases nouvellement découvertes.
export function revealTiles(fog, cells) {
  let n = 0;
  for (const c of cells) if (markSeen(fog, c.x, c.y)) n++;
  return n;
}

// Une zone de size × size cases a-t-elle au moins une case vue ?
export function zoneSeen(fog, zx, zy, size = 16) {
  for (let y = zy * size; y < Math.min(fog.H, zy * size + size); y++) for (let x = zx * size; x < Math.min(fog.W, zx * size + size); x++) if (isSeen(fog, x, y)) return true;
  return false;
}

// --- Encodage compact : { v, W, H, b } avec b = le bitmap en base64 (2 732 caractères pour 128 × 128). -------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Map([...B64].map((c, i) => [c, i]));

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0, n = (a << 16) | (b << 8) | c;
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return s;
}

function fromBase64(s, out) {
  let o = 0;
  for (let i = 0; i + 3 < s.length && o < out.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => B64_INDEX.get(s[i + k]) ?? 0);
    const n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
    out[o++] = (n >> 16) & 255;
    if (o < out.length && s[i + 2] !== '=') out[o++] = (n >> 8) & 255;
    if (o < out.length && s[i + 3] !== '=') out[o++] = n & 255;
  }
  return out;
}

export function encodeFog(fog) {
  return { v: FOG_VERSION, W: fog.W, H: fog.H, b: toBase64(fog.bits) };
}

// Données illisibles, d'une autre taille de carte ou d'une autre version : brouillard neuf (rien de vu).
export function decodeFog(data, W = 128, H = 128) {
  const fog = createFog(W, H);
  if (!data || data.v !== FOG_VERSION || data.W !== W || data.H !== H || typeof data.b !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(data.b)) return fog;
  fromBase64(data.b, fog.bits);
  let n = 0;
  for (const byte of fog.bits) for (let v = byte; v; v &= v - 1) n++;
  fog.count = n;
  return fog;
}

// --- Plusieurs cartes (shared/map.js, MAPS) : un brouillard par carte, rangés ensemble ------------------------------
// Format rangé : { v: 2, cartes: { <id>: encodeFog(…) } }. L'ancien format (un seul brouillard, { v: 1, W, H, b })
// est celui du monde ouvert : il est relu tel quel, rien de ce qu'on avait vu n'est perdu.
export const FOGS_VERSION = 2;
export const FOG_MAIN_MAP = 'cendrefort'; // MAIN_MAP de shared/map.js (ce module reste sans dépendance)

// Données rangées -> Map(id de carte -> données encodées d'une carte), décodées à la demande par fogOf.
export function decodeFogs(data) {
  const out = new Map();
  if (!data || typeof data !== 'object') return out;
  if (data.v === FOGS_VERSION && data.cartes && typeof data.cartes === 'object') {
    for (const [id, f] of Object.entries(data.cartes)) if (f && typeof f === 'object') out.set(id, f);
  } else if (data.v === FOG_VERSION) out.set(FOG_MAIN_MAP, data);
  return out;
}

// Brouillard d'une carte (créé neuf la première fois) ; fogs : la Map de decodeFogs, complétée sur place.
export function fogOf(fogs, id, W, H) {
  const f = fogs.get(id);
  if (f?.bits) return f;
  const fog = decodeFog(f, W, H);
  fogs.set(id, fog);
  return fog;
}

export function encodeFogs(fogs) {
  return { v: FOGS_VERSION, cartes: Object.fromEntries([...fogs].map(([id, f]) => [id, f?.bits ? encodeFog(f) : f])) };
}

// --- Ce qui est visible maintenant (pour le rendu de la scène) ----------------------------------------------------
// Opacité du voile d'une case (0 = en vue, 1 = jamais vue) : les cases vues mais hors de vue sont assombries de
// `dim` ; le bord du cercle de vision se fond sur `soft` cases. inside : l'ensemble des cases visibles quand on est
// dans un bâtiment (Set de « x,y »), au lieu du cercle.
export function veilAt(fog, x, y, sight, { dim = 0.5, soft = 1.5 } = {}) {
  if (!isSeen(fog, x, y)) return 1;
  if (!sight) return dim;
  if (sight.inside) return sight.inside.has(`${x},${y}`) ? 0 : dim;
  const d = Math.hypot(x + 0.5 - sight.x, y + 0.5 - sight.y);
  if (d <= sight.r - soft) return 0;
  if (d >= sight.r) return dim;
  return dim * ((d - (sight.r - soft)) / soft);
}
