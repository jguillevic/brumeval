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
const ZOOM = 2; // agrandissement entier : au-delà, l'image (environ 45 × 63 px) devient floue ou trop grosse
const toiles = new Map(); // classe -> canvas | null (en cours ou échec)

function decoupe(cls, img) {
  const f = prerenduMeta(cls)?.frames?.[FACE];
  if (!f) return null;
  const [x, y, w, h] = f;
  const c = document.createElement('canvas');
  c.className = 'mq-perso';
  c.width = w; c.height = h;
  c.style.width = `${w * ZOOM}px`; c.style.height = `${h * ZOOM}px`;
  c.setAttribute('aria-hidden', 'true');
  c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  return c;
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
