// Icônes de la barre d'action rendues dans Blender (tools/blender/icones_actions.py), dans le style des icônes
// d'objets : UN atlas WebP (actions.webp) et ses cadres (JSON intégré au code), découpés comme dans icones-objets.js.
// L'attaque montre l'arme réellement tenue (atlas des objets, couchée en diagonale), le poing bandé à mains nues.
// Repli sur le SVG de icons.js pour une action sans rendu.
import urlBrute from './assets/icones/actions.webp';
import ATLAS from './assets/icones/actions.json';
import { icon } from './icons.js';
import { aRendu, iconeObjetPenchee, urlCourte } from './icones-objets.js';

export const urlAtlasActions = urlBrute;
const url = urlCourte(urlBrute);
const [AW, AH] = ATLAS.taille;
const img = new Image();
img.src = url;
img.decode?.().catch(() => {});

const html = new Map();
function cadre(id) {
  let h = html.get(id);
  if (!h) {
    const [x, y, w, hh] = ATLAS.cadres[id];
    h = `<svg class="rendu" viewBox="0 0 ${w} ${hh}" aria-hidden="true"><svg width="${w}" height="${hh}" style="overflow:hidden"><image href="${url}" x="${-x}" y="${-y}" width="${AW}" height="${AH}"/></svg></svg>`;
    html.set(id, h);
  }
  return h;
}

// Icône d'une action de la barre. stats (deriveStats) : pour l'attaque, l'arme tenue en main principale.
export function iconeAction(id, stats = null) {
  if (id === 'arme') {
    const w = stats?.weapon;
    if (w && !w.unarmed && aRendu(w.id)) return iconeObjetPenchee(w.id);
    return w?.unarmed && ATLAS.cadres.poing ? cadre('poing') : icon('arme');
  }
  return Object.hasOwn(ATLAS.cadres, id) ? cadre(id) : icon(id);
}
