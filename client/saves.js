// Emplacements de sauvegarde (solo, hôte et invité) : une partie par personnage, rangée dans ce navigateur.
// Chaque emplacement garde son personnage et son monde (heure, météo, monstres morts en attente de retour) :
// créer un personnage ouvre un nouvel emplacement, sans écraser les autres.
//
//   brumeval-parties        { current: id, list: [{ id, name, cls, species, level, portrait, updated }] }
//   brumeval-perso-<id>     le personnage
//   brumeval-monde-<id>     son monde (absent pour un personnage qui n'a joué qu'en invité)
//   brumeval-brouillard-<id> ce qu'il a déjà vu (solo : shared/brouillard.js, encodeFog)
//   brumeval-notes-<id>     ses notes punaisées sur la carte de zone (shared/notes-carte.js, serialiserNotes)
//
// Ancienne sauvegarde unique (brumeval-solo-v1 et brumeval-solo-v1-monde) : reprise comme premier emplacement.

const INDEX = 'brumeval-parties';
const LEGACY = 'brumeval-solo-v1';
const charKey = (id) => `brumeval-perso-${id}`;
const worldKey = (id) => `brumeval-monde-${id}`;
const quickKey = (id) => `brumeval-rapide-${id}`;
const fogKey = (id) => `brumeval-brouillard-${id}`;
const notesKey = (id) => `brumeval-notes-${id}`;

// storage : objet à la manière de localStorage (getItem, setItem, removeItem). Toutes les erreurs de stockage
// (navigation privée, quota, aperçu) sont ignorées : le jeu continue, sans sauvegarde.
export function createSaves(storage, { now = () => Date.now(), newId } = {}) {
  const get = (k) => { try { const v = storage?.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };
  const set = (k, v) => { try { storage?.setItem(k, JSON.stringify(v)); } catch { /* ignoré */ } };
  const del = (k) => { try { storage?.removeItem(k); } catch { /* ignoré */ } };
  const makeId = newId ?? (() => `${now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`);
  let memory = null; // index quand le stockage est indisponible

  function index() {
    let idx = get(INDEX) ?? memory;
    if (!idx) { // première visite, ou reprise de l'ancienne sauvegarde unique
      idx = { current: null, list: [] };
      const old = get(LEGACY);
      if (old) {
        const id = makeId();
        set(charKey(id), old);
        const w = get(`${LEGACY}-monde`);
        if (w) set(worldKey(id), w);
        idx = { current: id, list: [summary(id, old)] };
      }
      write(idx);
    }
    return idx;
  }
  function write(idx) { memory = idx; set(INDEX, idx); }
  const summary = (id, c) => ({ id, name: c.name, cls: c.cls, species: c.species, level: c.level, portrait: c.portrait ?? null, updated: now() });

  return {
    // Personnages, le plus récemment joué d'abord.
    list: () => [...index().list].sort((a, b) => b.updated - a.updated),
    currentId: () => index().current,
    select(id) {
      const idx = index();
      if (!idx.list.some((s) => s.id === id)) return false;
      idx.current = id; write(idx);
      return true;
    },
    // Nouvel emplacement (vide), qui devient l'emplacement courant.
    create() {
      const idx = index();
      const id = makeId();
      idx.current = id; write(idx);
      return id;
    },
    loadChar: (id = index().current) => (id ? get(charKey(id)) : null),
    storeChar(char, id = index().current) {
      const idx = index();
      if (!id) { id = makeId(); idx.current = id; }
      set(charKey(id), char);
      idx.list = [summary(id, char), ...idx.list.filter((s) => s.id !== id)];
      write(idx);
    },
    loadWorld: (id = index().current) => (id ? get(worldKey(id)) : null),
    storeWorld(w, id = index().current) { if (id) set(worldKey(id), w); },
    // Brouillard de guerre (solo) : { v, W, H, b } (shared/brouillard.js).
    loadFog: (id = index().current) => (id ? get(fogKey(id)) : null),
    storeFog(f, id = index().current) { if (id) set(fogKey(id), f); },
    // Notes punaisées sur la carte : celles du joueur, hors de la sauvegarde rapide (F9 ne les efface pas).
    loadNotes: (id = index().current) => (id ? get(notesKey(id)) : null),
    storeNotes(n, id = index().current) { if (id) set(notesKey(id), n); },
    // Sauvegarde rapide (F5 / F9, en solo) : une copie du personnage et de son monde, à côté de l'emplacement.
    quickSave(id = index().current) {
      const c = get(charKey(id));
      if (!c) return false;
      set(quickKey(id), { at: now(), char: c, world: get(worldKey(id)), fog: get(fogKey(id)) });
      return true;
    },
    quickInfo: (id = index().current) => { const q = id ? get(quickKey(id)) : null; return q ? { at: q.at, level: q.char?.level } : null; },
    quickLoad(id = index().current) {
      const q = get(quickKey(id));
      if (!q?.char) return false;
      set(charKey(id), q.char);
      if (q.world) set(worldKey(id), q.world); else del(worldKey(id));
      if (q.fog) set(fogKey(id), q.fog); else del(fogKey(id));
      const idx = index();
      idx.list = idx.list.map((s) => (s.id === id ? { ...summary(id, q.char), updated: s.updated } : s));
      write(idx);
      return true;
    },
    // Fichier d'un personnage (export) : à garder ailleurs ou à importer dans un autre navigateur.
    exportSlot(id) {
      const c = get(charKey(id));
      return c ? { format: 'brumeval-personnage', v: 1, char: c, world: get(worldKey(id)), fog: get(fogKey(id)), notes: get(notesKey(id)) } : null;
    },
    // Import : validate(char) → { ok, char, errors } (shared/online.js, validateImport). Nouvel emplacement, sans rien écraser.
    importSlot(data, validate) {
      if (!data || data.format !== 'brumeval-personnage' || typeof data.char !== 'object') return { ok: false, errors: ['Ce fichier n’est pas un personnage de Brumeval.'] };
      const v = validate(data.char);
      if (!v.ok) return v;
      const id = makeId();
      const idx = index();
      idx.current = id; write(idx);
      this.storeChar(v.char, id);
      if (data.world && typeof data.world === 'object') set(worldKey(id), data.world);
      if (data.fog && typeof data.fog === 'object') set(fogKey(id), data.fog); // relu par decodeFog, qui écarte l'illisible
      if (data.notes && typeof data.notes === 'object') set(notesKey(id), data.notes); // relu par chargerNotes
      return { ok: true, id, char: v.char };
    },
    remove(id) {
      const idx = index();
      del(charKey(id)); del(worldKey(id)); del(quickKey(id)); del(fogKey(id)); del(notesKey(id));
      idx.list = idx.list.filter((s) => s.id !== id);
      if (idx.current === id) idx.current = idx.list.sort((a, b) => b.updated - a.updated)[0]?.id ?? null;
      write(idx);
      if (!idx.list.length) { del(LEGACY); del(`${LEGACY}-monde`); } // plus rien à reprendre de l'ancienne sauvegarde
    },
  };
}

const browserStorage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })();
export const saves = createSaves(browserStorage);
