// Emplacements de sauvegarde (solo, hôte et invité) : une partie par personnage, rangée dans ce navigateur.
// Chaque emplacement garde son personnage et son monde (heure, météo, monstres morts en attente de retour) :
// créer un personnage ouvre un nouvel emplacement, sans écraser les autres.
//
//   brumeval-parties        { current: id, list: [{ id, name, cls, species, level, portrait, updated }] }
//   brumeval-perso-<id>     le personnage
//   brumeval-monde-<id>     son monde (absent pour un personnage qui n'a joué qu'en invité)
//
// Ancienne sauvegarde unique (brumeval-solo-v1 et brumeval-solo-v1-monde) : reprise comme premier emplacement.

const INDEX = 'brumeval-parties';
const LEGACY = 'brumeval-solo-v1';
const charKey = (id) => `brumeval-perso-${id}`;
const worldKey = (id) => `brumeval-monde-${id}`;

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
    remove(id) {
      const idx = index();
      del(charKey(id)); del(worldKey(id));
      idx.list = idx.list.filter((s) => s.id !== id);
      if (idx.current === id) idx.current = idx.list.sort((a, b) => b.updated - a.updated)[0]?.id ?? null;
      write(idx);
      if (!idx.list.length) { del(LEGACY); del(`${LEGACY}-monde`); } // plus rien à reprendre de l'ancienne sauvegarde
    },
  };
}

const browserStorage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })();
export const saves = createSaves(browserStorage);
