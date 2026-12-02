// Textures du jeu : catalogue (clé Phaser -> fichier) et chargement à la demande, hors de Phaser.
//
// Les modules de rendu (prerendu*.js) déclarent leurs fichiers avec `declare()`. Le chargement se fait par des
// éléments <img> décodés en arrière-plan (img.decode()) : il peut commencer dès l'écran titre, avant que Phaser
// existe, et la même image sert ensuite de source à la texture Phaser (pas de second décodage).
// File d'attente à priorités : un nombre limité de fichiers à la fois, le plus urgent d'abord.
// Rien n'est gardé sans raison : `release()` retire une texture de Phaser et oublie l'image (le fichier reste dans le
// cache du navigateur et du service worker, il revient vite).

const CATALOG = new Map(); // clé -> { url, sheet?: { frameWidth, frameHeight }, frames?: { nom: { x, y, w, h, trim?: { w, h, x, y } } } }
export function declare(key, url, opts = {}) { if (url) CATALOG.set(key, { url, ...opts }); }
export const declared = (key) => CATALOG.has(key);
export const catalogKeys = () => [...CATALOG.keys()];
export const urlOf = (key) => CATALOG.get(key)?.url;

const MAX_PARALLEL = 6;
const images = new Map();   // clé -> HTMLImageElement décodée, pas encore dans Phaser
const uploaded = new Set(); // clés passées dans Phaser (qui garde lui-même l'image source)
const pending = new Map();  // clé -> { promise, resolve, reject, priority }
const queue = [];           // clés en attente de départ
const failed = new Map();   // clé -> nombre d'échecs
// Un échec n'est pas définitif : remis à zéro au retour du réseau et au bout de 30 s (puis la scène redemandera).
const forgetFailures = () => failed.clear();
if (typeof window !== 'undefined') {
  window.addEventListener('online', forgetFailures);
  setInterval(forgetFailures, 30000);
}
let running = 0;
let uploadFrame = -1; // dernière image où une texture a été créée dans Phaser (voir ensureTexture)

function pump() {
  while (running < MAX_PARALLEL && queue.length) {
    // Priorité la plus basse = la plus urgente.
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (pending.get(queue[i]).priority < pending.get(queue[best]).priority) best = i;
    const key = queue.splice(best, 1)[0];
    const p = pending.get(key);
    running++;
    const img = new Image();
    img.decoding = 'async';
    img.src = CATALOG.get(key).url;
    const done = (ok) => {
      running--;
      pending.delete(key);
      if (ok) { images.set(key, img); failed.delete(key); p.resolve(img); } else {
        failed.set(key, (failed.get(key) ?? 0) + 1);
        p.reject(new Error(`Image introuvable : ${key}`));
      }
      pump();
    };
    // decode() échoue sur certains navigateurs pour des images pourtant valides : on se rabat sur onload.
    img.decode().then(() => done(true), () => (img.complete && img.naturalWidth ? done(true) : img.addEventListener('load', () => done(true), { once: true })));
    img.addEventListener('error', () => done(false), { once: true });
  }
}

// Demande une image (promesse de l'élément décodé). `priority` : plus petit = plus urgent ; une nouvelle demande
// plus urgente remonte un fichier déjà en file.
export function request(key, priority = 10) {
  if (uploaded.has(key)) return Promise.resolve(null); // déjà dans Phaser : rien à refaire
  if (images.has(key)) return Promise.resolve(images.get(key));
  if (!CATALOG.has(key)) return Promise.reject(new Error(`Texture inconnue : ${key}`));
  let p = pending.get(key);
  if (p) { p.priority = Math.min(p.priority, priority); return p.promise; }
  if ((failed.get(key) ?? 0) >= 3) return Promise.reject(new Error(`Image introuvable : ${key}`));
  p = { priority };
  p.promise = new Promise((resolve, reject) => { p.resolve = resolve; p.reject = reject; });
  p.promise.catch(() => {}); // une demande sans suite ne doit pas lever d'erreur non traitée
  pending.set(key, p);
  queue.push(key);
  pump();
  return p.promise;
}

export const isLoaded = (key) => images.has(key) || uploaded.has(key);
export const isPending = (key) => pending.has(key);
// Échec de chargement (fichier introuvable) et plus de demande en cours.
export const hasFailed = (key) => !isLoaded(key) && !pending.has(key) && (failed.get(key) ?? 0) > 0;

// Images décodées d'avance mais pas encore dans Phaser (préchargement des PNJ…) : [clé, octets estimés].
export const heldImages = () => [...images].map(([k, img]) => [k, img.naturalWidth * img.naturalHeight * 4]);
// Oublie une image décodée d'avance (elle sera redemandée au besoin ; le fichier reste en cache).
export const forget = (key) => images.delete(key);

// Charge un groupe de clés ; onProgress(fait, total) à chaque fichier. Les échecs comptent comme faits.
export function loadGroup(keys, onProgress, priority = 0) {
  const list = [...new Set(keys)].filter((k) => CATALOG.has(k));
  let done = 0;
  onProgress?.(0, list.length);
  return Promise.all(list.map((k, i) => request(k, priority + i / 1000).catch(() => null).then(() => onProgress?.(++done, list.length))));
}

// Rend la texture disponible dans Phaser si l'image est chargée ; sinon lance le chargement et renvoie false.
export function ensureTexture(scene, key, priority = 10) {
  if (scene.textures.exists(key)) return true;
  uploaded.delete(key); // retirée de Phaser autrement que par release (nouveau jeu…) : à recharger
  const img = images.get(key);
  if (!img) { request(key, priority).catch(() => {}); return false; }
  // Une seule nouvelle texture par image une fois en jeu : le téléversement GPU d'une grande planche coûte une
  // vingtaine de ms ; groupées, plusieurs d'entre elles donnent une saccade. L'appelant réessaie à l'image suivante.
  if (scene.shown) {
    const f = scene.game.getFrame();
    if (f === uploadFrame) return false;
    uploadFrame = f;
  }
  const c = CATALOG.get(key);
  if (c.sheet) scene.textures.addSpriteSheet(key, img, c.sheet);
  else {
    const tex = scene.textures.addImage(key, img);
    // Cadre rogné (planche serrée, voir scripts/prerendu-serrer.py) : `trim` replace le recadrage dans sa case d'origine,
    // l'affichage et l'origine restent ceux de la case entière.
    for (const [name, f] of Object.entries(c.frames ?? {})) {
      const fr = tex.add(name, 0, f.x, f.y, f.w, f.h);
      if (f.trim) fr.setTrim(f.trim.w, f.trim.h, f.trim.x, f.trim.y, f.w, f.h);
    }
  }
  // Phaser garde l'image source : on ne garde pas une seconde référence (release ou un échec ne la retiendrait pas).
  images.delete(key);
  uploaded.add(key);
  return true;
}

// Retire une texture de Phaser et oublie son image (à n'appeler que si plus aucun objet ne s'en sert).
export function release(scene, key) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  images.delete(key);
  uploaded.delete(key);
}

// Chargement d'arrière-plan sans décodage : remplit le cache du navigateur (et du service worker) pour plus tard.
export function warm(urls, parallel = 2) {
  const list = [...urls];
  const next = () => {
    const url = list.shift();
    if (!url) return Promise.resolve();
    return fetch(url, { priority: 'low' }).then((r) => r.arrayBuffer(), () => null).catch(() => null).then(next);
  };
  return Promise.all(Array.from({ length: parallel }, next));
}
