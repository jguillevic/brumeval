// Personnage du joueur au centre du mannequin (client/ui-sac.js) : la première image d'attente, de face (direction 6),
// découpée dans la planche prérendue de sa classe (client/prerendu.js), la même que dans le jeu.
// La découpe est faite une fois par classe dans un canvas (URL data: gardée en mémoire) ; tant que la planche n'est
// pas chargée, le mannequin garde sa silhouette, remplacée dès l'arrivée de l'image.
// La planche porte la tenue de départ de la classe (calques composés hors ligne par scripts/prerendu-atlas.py) :
// elle ne montre pas ce qui est réellement équipé.
import { prerenduMeta } from './prerendu.js';
import { urlOf } from './textures.js';

const FACE = 6 * 16; // ligne 6 (face caméra), colonne 0 (attente)
const cache = new Map(); // classe -> { src, w, h } | null (en cours ou échec)

function decoupe(cls, img) {
  const f = prerenduMeta(cls)?.frames?.[FACE];
  if (!f) return null;
  const [x, y, w, h] = f;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  try { return { src: c.toDataURL('image/png'), w, h }; } catch { return null; }
}

function charger(cls) {
  if (cache.has(cls)) return;
  cache.set(cls, null);
  const url = urlOf(`pr_${cls}`);
  if (!url || !prerenduMeta(cls)?.frames) return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const p = decoupe(cls, img);
    if (!p) return;
    cache.set(cls, p);
    // Mannequins déjà affichés avec la silhouette de repli : on y met le personnage.
    for (const el of document.querySelectorAll(`.mq-corps[data-perso="${cls}"]:not(.perso)`)) {
      el.classList.add('perso');
      el.innerHTML = imgHtml(p);
    }
  };
  img.src = url;
}

const imgHtml = (p) => `<img class="mq-perso" src="${p.src}" width="${p.w}" height="${p.h}" alt="" draggable="false">`;

// Contenu de la case centrale du mannequin : { cls, html } où html est le personnage, ou `repli` en attendant.
export function persoHtml(cls, repli) {
  const p = cache.get(cls);
  if (p) return { cls: 'perso', html: imgHtml(p) };
  charger(cls);
  return { cls: '', html: repli };
}
