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
//
// Plusieurs onglets partagent ce stockage : `current` n'est que le choix de l'accueil. Une partie ouverte fige son
// emplacement (client/local-net.js, online/guest.js) et le passe à chaque écriture : storeChar, storeWorld, storeFog,
// storeNotes, quickSave et quickLoad n'écrivent rien sans id explicite. Le verrou entre onglets : client/verrou.js.
//
// Index illisible (écriture tronquée, extension…) : il est copié dans brumeval-parties-illisible, puis reconstruit
// d'après les clés brumeval-perso-* ; aucun personnage ne disparaît de la liste.

const INDEX = 'brumeval-parties';
const UNREADABLE = 'brumeval-parties-illisible';
const LEGACY = 'brumeval-solo-v1';
const CHAR_PREFIX = 'brumeval-perso-';
const charKey = (id) => `${CHAR_PREFIX}${id}`;
const worldKey = (id) => `brumeval-monde-${id}`;
const quickKey = (id) => `brumeval-rapide-${id}`;
const fogKey = (id) => `brumeval-brouillard-${id}`;
const notesKey = (id) => `brumeval-notes-${id}`;

// storage : objet à la manière de localStorage (getItem, setItem, removeItem ; key et length pour reconstruire l'index).
// Les erreurs de stockage (navigation privée, quota, aperçu) n'arrêtent pas le jeu : les écritures renvoient false,
// et onFail(erreur) est appelé au premier échec (avertissement au joueur : client/barriere.js).
export function createSaves(storage, { now = () => Date.now(), newId, onFail } = {}) {
  const raw = (k) => { try { return storage?.getItem(k) ?? null; } catch { return null; } };
  const parse = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
  const get = (k) => parse(raw(k));
  const failListeners = onFail ? [onFail] : [];
  let failed = null;
  const fail = (e) => {
    if (failed) return;
    failed = e ?? new Error('Stockage indisponible.');
    for (const f of failListeners) { try { f(failed); } catch { /* ignoré */ } }
  };
  const set = (k, v) => {
    if (!storage) { fail(); return false; }
    try { storage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch (e) { fail(e); return false; }
  };
  const del = (k) => { try { storage?.removeItem(k); } catch { /* ignoré */ } };
  const keys = () => {
    try {
      if (typeof storage?.key === 'function') return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(Boolean);
      return storage?.keys?.() ?? [];
    } catch { return []; }
  };
  const makeId = newId ?? (() => `${now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`);
  let memory = null; // index quand le stockage est indisponible
  const valid = (idx) => !!idx && typeof idx === 'object' && Array.isArray(idx.list);

  // Index perdu ou illisible : les personnages sont retrouvés d'après leurs clés.
  function rebuild() {
    const list = [];
    for (const k of keys()) {
      if (!k.startsWith(CHAR_PREFIX)) continue;
      const c = get(k);
      if (c && typeof c === 'object') list.push({ ...summary(k.slice(CHAR_PREFIX.length), c), updated: 0 });
    }
    return { current: list[0]?.id ?? null, list };
  }

  function index() {
    const text = raw(INDEX);
    let idx = parse(text);
    if (text && !valid(idx)) {
      // Jamais d'écrasement sans copie : l'index illisible est gardé à côté (une copie par incident).
      set(raw(UNREADABLE) == null ? UNREADABLE : `${UNREADABLE}-${now()}`, text);
      idx = rebuild();
      write(idx);
      return idx;
    }
    if (!valid(idx)) idx = memory;
    if (!idx) { // première visite, index effacé, ou reprise de l'ancienne sauvegarde unique
      idx = rebuild();
      const old = idx.list.length ? null : get(LEGACY);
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
    // Premier échec d'écriture (quota, stockage refusé) : fn(erreur), tout de suite s'il a déjà eu lieu.
    onFail(fn) { failListeners.push(fn); if (failed) fn(failed); },
    // Personnages, le plus récemment joué d'abord.
    list: () => [...index().list].sort((a, b) => b.updated - a.updated),
    currentId: () => index().current,
    select(id) {
      const idx = index();
      if (!idx.list.some((s) => s.id === id)) return false;
      idx.current = id; write(idx);
      return true;
    },
    // Nouvel emplacement (vide), qui devient l'emplacement courant. Renvoie son id, à garder pour toute la partie.
    create() {
      const idx = index();
      const id = makeId();
      idx.current = id; write(idx);
      return id;
    },
    // Lectures : l'emplacement donné, à défaut le courant (accueil). Écritures : id obligatoire, sinon rien n'est
    // écrit (false) — un autre onglet a pu changer le courant depuis l'ouverture de la partie.
    loadChar: (id = index().current) => (id ? get(charKey(id)) : null),
    storeChar(char, id) {
      if (!id) return false;
      const ok = set(charKey(id), char);
      const idx = index();
      idx.list = [summary(id, char), ...idx.list.filter((s) => s.id !== id)];
      write(idx);
      return ok;
    },
    loadWorld: (id = index().current) => (id ? get(worldKey(id)) : null),
    storeWorld: (w, id) => (id ? set(worldKey(id), w) : false),
    // Brouillard de guerre (solo) : { v, W, H, b } (shared/brouillard.js).
    loadFog: (id = index().current) => (id ? get(fogKey(id)) : null),
    storeFog: (f, id) => (id ? set(fogKey(id), f) : false),
    // Notes punaisées sur la carte : celles du joueur, hors de la sauvegarde rapide (F9 ne les efface pas).
    loadNotes: (id = index().current) => (id ? get(notesKey(id)) : null),
    storeNotes: (n, id) => (id ? set(notesKey(id), n) : false),
    // Sauvegarde rapide (F5 / F9, en solo) : une copie du personnage et de son monde, à côté de l'emplacement.
    quickSave(id) {
      const c = id ? get(charKey(id)) : null;
      if (!c) return false;
      return set(quickKey(id), { at: now(), char: c, world: get(worldKey(id)), fog: get(fogKey(id)) });
    },
    quickInfo: (id) => { const q = id ? get(quickKey(id)) : null; return q ? { at: q.at, level: q.char?.level } : null; },
    quickLoad(id) {
      const q = id ? get(quickKey(id)) : null;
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

// Stockage persistant : sans lui, le navigateur peut effacer la sauvegarde (Safari : 7 jours sans visite).
// Demandé une seule fois, quand une première partie s'ouvre dans ce navigateur.
export async function askPersistence(storage = browserStorage, nav = globalThis.navigator) {
  try {
    if (!nav?.storage?.persist || !storage || storage.getItem('brumeval-persistance') != null) return;
    storage.setItem('brumeval-persistance', 'demandée');
    storage.setItem('brumeval-persistance', String((await nav.storage.persisted?.()) || (await nav.storage.persist())));
  } catch { /* ignoré */ }
}
