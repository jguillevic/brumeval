// Notes punaisées sur la carte de zone (touche L) : un court texte à un endroit, visible sur la carte seulement.
// Logique pure (ajout, modification, suppression, lecture d'une sauvegarde), testée dans test/notes-carte.test.js ;
// le dessin et la fenêtre de saisie sont dans client/carte.js, le rangement dans client/saves.js (par personnage).
// Une note : { id, x, y, texte } ; x, y en cases (nombres à virgule : là où l'on a cliqué). Les notes ne vont jamais au
// serveur : en partie en ligne aussi, elles restent dans le navigateur du joueur.

export const NOTE_MAX = 140;   // caractères par note (une ou deux lignes sur la carte)
export const NOTES_MAX = 60;   // notes par personnage
export const NOTES_V = 1;      // version du format rangé

// Texte d'une note : espaces resserrés (les retours à la ligne deviennent des espaces), coupé à NOTE_MAX.
export function nettoyerTexte(texte) {
  return Array.from(String(texte ?? '').replace(/\s+/g, ' ').trim()).slice(0, NOTE_MAX).join('');
}

// Position gardée dans le monde, arrondie au dixième de case.
const borne = (v, max) => Math.round(Math.min(max - 0.05, Math.max(0, v)) * 10) / 10;

// Ajoute une note. Renvoie { ok, notes, note } ou { ok: false, erreur } ; le tableau d'entrée n'est pas modifié.
export function ajouterNote(notes, { x, y, texte }, { W, H }) {
  const t = nettoyerTexte(texte);
  if (!t) return { ok: false, erreur: 'La note est vide.' };
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= W || y >= H) return { ok: false, erreur: 'Hors de la carte.' };
  if (notes.length >= NOTES_MAX) return { ok: false, erreur: `Pas plus de ${NOTES_MAX} notes : supprimez-en une d’abord.` };
  const note = { id: notes.reduce((m, n) => Math.max(m, n.id), 0) + 1, x: borne(x, W), y: borne(y, H), texte: t };
  return { ok: true, notes: [...notes, note], note };
}

// Remplace le texte d'une note. Un texte vide est refusé (pour l'effacer, on la supprime).
export function modifierNote(notes, id, texte) {
  const t = nettoyerTexte(texte);
  if (!t) return { ok: false, erreur: 'La note est vide.' };
  if (!notes.some((n) => n.id === id)) return { ok: false, erreur: 'Note introuvable.' };
  return { ok: true, notes: notes.map((n) => (n.id === id ? { ...n, texte: t } : n)) };
}

export function supprimerNote(notes, id) {
  return notes.filter((n) => n.id !== id);
}

// La note la plus proche d'un point de la carte, à moins de `rayon` (en pixels, via `versEcran`), ou null.
export function noteSous(notes, px, py, versEcran, rayon = 12) {
  let best = null, bd = rayon;
  for (const n of notes) {
    const p = versEcran(n.x, n.y), d = Math.hypot(p.x - px, p.y - py);
    if (d <= bd) { bd = d; best = n; }
  }
  return best;
}

// Format rangé : { v, notes: [[id, x, y, texte], …] } (compact, lisible).
export function serialiserNotes(notes) {
  return { v: NOTES_V, notes: notes.map((n) => [n.id, n.x, n.y, n.texte]) };
}

// Plusieurs cartes : { v: 2, cartes: { <id>: serialiserNotes(…) } } ; l'ancien format (une seule liste) est celui du
// monde ouvert. rangees : Map(id de carte -> serialiserNotes(liste de cette carte)).
export const NOTES_CARTES_V = 2;
export function serialiserNotesCartes(rangees) {
  return { v: NOTES_CARTES_V, cartes: Object.fromEntries(rangees) };
}
// Données rangées -> Map(id de carte -> données d'une carte), lues à la demande par chargerNotes(…, monde).
export function lireNotesCartes(data, carteParDefaut = 'cendrefort') {
  const out = new Map();
  if (!data || typeof data !== 'object') return out;
  if (data.v === NOTES_CARTES_V && data.cartes && typeof data.cartes === 'object') for (const [id, d] of Object.entries(data.cartes)) out.set(id, d);
  else if (data.v === NOTES_V) out.set(carteParDefaut, data);
  return out;
}

// Lecture d'une sauvegarde : tout ce qui est illisible, hors de la carte, vide ou en double est écarté, sans erreur.
export function chargerNotes(data, { W, H }) {
  if (!data || data.v !== NOTES_V || !Array.isArray(data.notes)) return [];
  const out = [], vus = new Set();
  for (const e of data.notes) {
    if (!Array.isArray(e)) continue;
    const [id, x, y, texte] = e;
    const t = nettoyerTexte(texte);
    if (!Number.isInteger(id) || id < 1 || vus.has(id) || !t) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= W || y >= H) continue;
    vus.add(id);
    out.push({ id, x: borne(x, W), y: borne(y, H), texte: t });
    if (out.length >= NOTES_MAX) break;
  }
  return out;
}
