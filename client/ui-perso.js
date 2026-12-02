// Personnage du joueur au centre du mannequin (client/ui-sac.js) : la première image d'attente, de face (direction 6),
// découpée dans la planche prérendue de sa classe (client/prerendu.js), la même que dans le jeu.
// Un seul canvas par classe, dessiné une fois : le sac est redessiné en entier à chaque fiche reçue (à chaque coup en
// combat), le mannequin n'y laisse qu'une case vide `[data-perso]` où un observateur remet ce même canvas (déplacé,
// pas redessiné ni redécodé) avant l'affichage. Tant que la planche n'est pas chargée, la silhouette reste en repli.
// La planche porte la tenue de départ de la classe (calques composés hors ligne par scripts/prerendu-atlas.py) :
// elle ne montre pas ce qui est réellement équipé.
import { prerenduMeta } from './prerendu.js';
import { urlOf } from './textures.js';

const FACE = 6 * 16; // ligne 6 (face caméra), colonne 0 (attente)
const ZOOM = 2; // l'image fait environ 45 × 63 px : au-delà, floue et trop grosse
const toiles = new Map(); // classe -> canvas | null (en cours ou échec)

function decoupe(cls, img) {
  const f = prerenduMeta(cls)?.frames?.[FACE];
  if (!f) return null;
  const [x, y, w, h] = f;
  // Agrandi une fois pour toutes à la résolution de l'écran, en lissé (interpolation de qualité), puis un peu
  // renforcé : ni pixels en escalier ni flou de l'agrandissement par le navigateur.
  const k = ZOOM * Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const c = document.createElement('canvas');
  c.className = 'mq-perso';
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.style.width = `${w * ZOOM}px`; c.style.height = `${h * ZOOM}px`;
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
  try { renforcer(g, c.width, c.height, 0.5); } catch { /* canvas illisible : tel quel */ }
  return c;
}

// Masque flou (accentuation) : couleur + a × (couleur − moyenne des 4 voisins), sur les pixels opaques ; l'alpha
// ne bouge pas (contours de la silhouette intacts).
function renforcer(g, w, h, a) {
  const im = g.getImageData(0, 0, w, h);
  const s = im.data, d = new Uint8ClampedArray(s);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4;
    if (s[i + 3] < 128) continue;
    for (let ch = 0; ch < 3; ch++) {
      const m = (s[i - 4 + ch] + s[i + 4 + ch] + s[i - w * 4 + ch] + s[i + w * 4 + ch]) / 4;
      d[i + ch] = s[i + ch] + a * (s[i + ch] - m);
    }
  }
  im.data.set(d);
  g.putImageData(im, 0, 0);
}

// Met le canvas de sa classe dans chaque mannequin qui l'attend (un seul à la fois : le canvas est déplacé).
function poser() {
  for (const el of document.querySelectorAll('.mq-corps[data-perso]')) {
    const c = toiles.get(el.dataset.perso);
    if (!c || c.parentNode === el) continue;
    el.classList.add('perso');
    el.replaceChildren(c);
  }
}

let observe = false;
function observer() {
  if (observe || typeof MutationObserver === 'undefined') return;
  observe = true;
  // Rappelé avant l'affichage (microtâche) : le personnage ne clignote pas quand le sac est redessiné.
  // Le sac (#bag, client/main.js renderBag) remplace ses enfants directs : pas besoin d'écouter tout le document.
  const sac = document.getElementById('bag');
  new MutationObserver(poser).observe(sac ?? document.body, { childList: true, subtree: !sac });
}

function charger(cls) {
  if (toiles.has(cls)) return;
  toiles.set(cls, null);
  const url = urlOf(`pr_${cls}`);
  if (!url || !prerenduMeta(cls)?.frames) return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const c = decoupe(cls, img);
    if (!c) return;
    toiles.set(cls, c);
    poser();
  };
  img.src = url;
}

// Contenu de la case centrale du mannequin : { cls, html }. Personnage prêt : case vide (le canvas y est remis par
// l'observateur) ; sinon `repli` (la silhouette), remplacé dès que la planche arrive.
export function persoHtml(cls, repli) {
  observer();
  if (toiles.get(cls)) return { cls: 'perso', html: '' };
  charger(cls);
  return { cls: '', html: repli };
}
