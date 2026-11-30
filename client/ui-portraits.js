// Portraits : joueurs, PNJ de l'histoire, habitants par métier, monstres.
// Seule source : client/assets/portraits/index.json (voir PORTRAIT_INDEX dans shared/rules.js). Les images peuvent
// avoir n'importe quelle taille : le code les recadre (buste 4:5 par object-fit, médaillon carré autour de `focus`).
// Remplacer le jeu de portraits = remplacer les images et l'index, sans toucher au code.
import { PORTRAITS, PORTRAIT_INDEX, portraitOf } from '../shared/rules.js';
import { PRENOMS } from '../shared/villageois.js';

const FILES = import.meta.glob('./assets/portraits/*.{webp,jpg,jpeg,png}', { eager: true, import: 'default' });
const BY_ID = new Map(PORTRAIT_INDEX.map((p) => [p.id, p]));
const fileUrl = (name) => (name ? FILES[`./assets/portraits/${name}`] ?? null : null);

export const portraitEntry = (id) => BY_ID.get(id) ?? null;

// Grande image (ou petite si elle existe et qu'on la demande) ; null si l'image manque.
export function portraitUrl(id, small = false) {
  const e = BY_ID.get(id);
  if (!e) return null;
  return (small && fileUrl(e.small)) || fileUrl(e.file);
}
export const hasPortrait = (id) => !!portraitUrl(id);
export const charPortraitUrl = (char, small = false) => portraitUrl(portraitOf(char), small);

// Cadrage du buste : centre sur le visage (focus) quand l'image n'a pas le ratio 4:5.
export function focusPosition(id) {
  const f = BY_ID.get(id)?.focus;
  return f ? `${Math.round(f.x * 100)}% ${Math.round(Math.min(1, f.y * 1.1) * 100)}%` : '50% 25%';
}

// <img> de buste recadré (le cadre fixe le ratio en CSS).
export function portraitImg(id, alt = '') {
  const img = document.createElement('img');
  img.src = portraitUrl(id);
  img.alt = alt;
  img.decoding = 'async';
  img.style.objectPosition = focusPosition(id);
  return img;
}

// Repli propre quand un PNJ n'a pas de portrait : médaillon sombre à l'initiale du nom.
export function portraitFallback(name) {
  const d = document.createElement('div');
  d.className = 'pf-fallback';
  d.setAttribute('aria-hidden', 'true');
  d.textContent = String(name ?? '?').trim().charAt(0).toUpperCase() || '?';
  return d;
}

// Carré du médaillon dans l'image : `focus` (x, y, size en fractions) sinon le haut centré.
export function medallionCrop(id, w, h) {
  const f = BY_ID.get(id)?.focus;
  const side = Math.min(w, h, Math.round((f?.size ?? 0.62) * w));
  const cx = (f?.x ?? 0.5) * w, cy = (f?.y ?? 0.3) * h;
  const x = Math.max(0, Math.min(w - side, cx - side / 2));
  const y = Math.max(0, Math.min(h - side, cy - side / 2));
  return { x, y, side };
}

// Portraits proposés à la création : espèce choisie d'abord (classe conseillée en tête), puis les autres.
export function portraitChoices(species, cls) {
  const rank = (id) => {
    const p = PORTRAITS[id];
    return ((p.species ?? []).includes(species) ? 0 : 2) + ((p.classes ?? []).includes(cls) ? 0 : 1);
  };
  return Object.keys(PORTRAITS).filter(hasPortrait).sort((a, b) => rank(a) - rank(b));
}

// Habitants : portrait du métier et du bon genre (prénom féminin de shared/villageois.js), sinon aucun (repli).
const FEMMES = new Set(PRENOMS.f);
const byNpc = (key, gender) => PORTRAIT_INDEX.find((p) => p.npc === key && hasPortrait(p.id)
  && (!gender || !p.gender || p.gender === gender))?.id ?? null;

// npc : entrée de l'état ({ id, key, sprite, villager, name }) ; renvoie l'id de portrait, ou null (repli).
export function npcPortraitId(npc) {
  if (!npc) return null;
  if (!npc.villager) return npc.key ? byNpc(npc.key) : null;
  const sheet = String(npc.sprite ?? npc.spriteBase ?? '').replace(/^villageois_/, '').replace(/\.\d+$/, '');
  const type = sheet === 'forgeron_apprenti' ? 'apprenti' : sheet;
  return byNpc(`villageois:${type}`, FEMMES.has(String(npc.name ?? '').split(' ')[0]) ? 'f' : 'm');
}

// Portrait d'un monstre (id de shared/monsters.js), pour une future fenêtre de cible.
export const monsterPortraitId = (type) => byNpc(`monstre:${type}`);
