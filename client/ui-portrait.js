// Médaillon du portrait : le portrait du personnage (index client/assets/portraits/index.json), recadré en carré
// autour du visage (focus de l'index), quelle que soit la taille de l'image.
// Repli (image absente ou pas encore chargée) : recadre la tête et le buste du sprite du joueur (texture Phaser).
// En prérendu, on prend toujours la première image d'attente face caméra (direction 6),
// pour que le visage ne tourne pas à chaque pas. Sinon, l'image du personnage telle quelle.
import { medallionCrop, portraitUrl } from './ui-portraits.js';
import { portraitOf } from '../shared/rules.js';

const painted = new Map(); // url -> HTMLImageElement (chargée ou en cours)
function paintedImage(url) {
  let img = painted.get(url);
  if (!img) { img = new Image(); img.decoding = 'async'; img.src = url; painted.set(url, img); }
  return img.complete && img.naturalWidth ? img : null;
}

const ALPHA_MIN = 150; // ignore l'ombre portée semi-transparente des sprites Flare

function frameOf(scene) {
  const v = scene?.views?.get?.(scene.myId);
  const sp = v?.sprite;
  if (!sp?.texture || !scene.textures) return null;
  const key = sp.texture.key;
  const name = v.pr && scene.textures.get(key)?.has?.(6 * 16) ? 6 * 16 : sp.frame?.name;
  const frame = scene.textures.getFrame(key, name);
  return frame ? { frame, sig: `${key}|${name}` } : null;
}

// Rend le médaillon ; renvoie vrai si le canvas contient un portrait.
export function drawPortrait(scene, canvas, char) {
  const id = char && portraitOf(char);
  const url = id && portraitUrl(id);
  const img = url && paintedImage(url);
  if (img) {
    if (canvas.dataset.sig === url) return true;
    const { x, y, side } = medallionCrop(id, img.naturalWidth, img.naturalHeight);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, x, y, side, side, 0, 0, canvas.width, canvas.height);
    canvas.dataset.sig = url;
    return true;
  }
  const got = frameOf(scene);
  if (!got) return false;
  if (canvas.dataset.sig === got.sig) return true;
  const { frame } = got;
  const src = frame.source?.image;
  const w = Math.round(frame.cutWidth), h = Math.round(frame.cutHeight);
  if (!src || !w || !h) return false;
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const t = tmp.getContext('2d', { willReadFrequently: true });
  t.drawImage(src, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
  let data;
  try { data = t.getImageData(0, 0, w, h).data; } catch { return false; }
  let y0 = -1, y1 = -1;
  for (let y = 0; y < h && y0 < 0; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > ALPHA_MIN) { y0 = y; break; }
  for (let y = h - 1; y >= 0 && y1 < 0; y--) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > ALPHA_MIN) { y1 = y; break; }
  if (y0 < 0) return false;
  const bh = y1 - y0 + 1;
  // Centre horizontal de la tête : moyenne des pixels opaques du tiers supérieur.
  let sx = 0, n = 0, minX = w, maxX = 0;
  const yHead = y0 + Math.max(2, Math.round(bh * 0.3));
  for (let y = y0; y < yHead; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > ALPHA_MIN) { sx += x; n++; if (x < minX) minX = x; if (x > maxX) maxX = x; }
  }
  const cx = n ? sx / n : w / 2;
  const side = Math.max(10, Math.round(Math.max(bh * 0.46, (maxX - minX) * 1.5)));
  const ox = cx - side / 2, oy = y0 - side * 0.08;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = side > canvas.width / 2; // pixel art agrandi : pixels nets
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, ox, oy, side, side, 0, 0, canvas.width, canvas.height);
  canvas.dataset.sig = got.sig;
  return true;
}
