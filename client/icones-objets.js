// Icônes d'objets rendues dans Blender (tools/blender/icones.py) : UN atlas WebP et ses cadres (JSON intégré au code).
// Chaque icône est un petit <svg> dont la viewBox découpe sa case dans l'atlas : elle prend la place et les styles des
// icônes SVG dessinées à la main (taille, ombre, grisé, quart de tour) et se loge sans déformation (meet).
// L'image n'est téléchargée et décodée qu'une fois (même URL partout) ; repli sur le SVG de icons.js sans rendu.
import urlBrute from './assets/icones/objets.webp';
import ATLAS from './assets/icones/objets.json';
import { icon } from './icons.js';
import { baseObjet } from '../shared/rules.js';

// Version autonome (un seul fichier HTML) : l'atlas y est une URL data: ; on la change une fois en URL blob:, courte,
// pour ne pas répéter des kilo-octets de base64 dans chaque icône.
export function urlCourte(u) {
  if (!u.startsWith('data:')) return u;
  try {
    const [tete, b64] = u.split(',');
    const bin = atob(b64);
    const octets = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([octets], { type: tete.slice(5).split(';')[0] }));
  } catch { return u; }
}

export const urlAtlasObjets = urlBrute;
const url = urlCourte(urlBrute);
const [AW, AH] = ATLAS.taille;
// Décodée dès le chargement (et gardée) : la première ouverture du sac n'attend rien.
const img = new Image();
img.src = url;
img.decode?.().catch(() => {});

const html = new Map();
export const aRendu = (id) => Object.hasOwn(ATLAS.cadres, id);

// Icône d'un objet : le rendu de l'atlas s'il existe, sinon le SVG dessiné à la main.
// serre : recadrée sur l'objet lui-même (ATLAS.boites), sans le vide de son gabarit ; pour une place qui n'a pas les
// proportions du gabarit (emplacement carré du mannequin), où une armure de 2 × 3 cases paraîtrait minuscule.
export function iconeObjet(id, serre = false) {
  id = baseObjet(id); // une pièce +1 a l'icône de son modèle
  const c = ATLAS.cadres[id];
  if (!c) return icon(id);
  const cle = serre ? `${id}|serre` : id;
  let h = html.get(cle);
  if (!h) {
    // Le <svg> intérieur découpe exactement le cadre : logée dans une place d'autres proportions (meet), l'icône
    // ne laisse pas voir ses voisines de l'atlas sur les côtés.
    const [x, y, w, hh] = c;
    const [bx, by, bw, bh] = (serre && ATLAS.boites?.[id]) || [0, 0, w, hh];
    h = `<svg class="rendu" viewBox="${bx} ${by} ${bw} ${bh}" aria-hidden="true"><svg width="${w}" height="${hh}" style="overflow:hidden"><image href="${url}" x="${-x}" y="${-y}" width="${AW}" height="${AH}"/></svg></svg>`;
    html.set(cle, h);
  }
  return h;
}

// Arme couchée en diagonale, pointe en haut à droite, dans un carré (bouton rond de la barre d'action : l'attaque
// montre l'arme tenue). Recadrée sur l'objet (ATLAS.boites) puis tournée de 45° : elle remplit le bouton.
export function iconeObjetPenchee(id) {
  id = baseObjet(id);
  const c = ATLAS.cadres[id];
  if (!c) return icon(id);
  const cle = `${id}|penchee`;
  let h = html.get(cle);
  if (!h) {
    const [x, y, w, hh] = c;
    const [bx, by, bw, bh] = ATLAS.boites?.[id] ?? [0, 0, w, hh];
    const k = (100 / ((bw + bh) / Math.SQRT2)) * 0.98; // un rectangle tourné de 45° tient dans (bw + bh) / √2
    const W = bw * k, H = bh * k;
    h = `<svg class="rendu penchee" viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(45 50 50)">`
      + `<svg x="${(50 - W / 2).toFixed(2)}" y="${(50 - H / 2).toFixed(2)}" width="${W.toFixed(2)}" height="${H.toFixed(2)}" viewBox="${bx} ${by} ${bw} ${bh}">`
      + `<svg width="${w}" height="${hh}" style="overflow:hidden"><image href="${url}" x="${-x}" y="${-y}" width="${AW}" height="${AH}"/></svg></svg></g></svg>`;
    html.set(cle, h);
  }
  return h;
}
