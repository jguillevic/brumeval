// Transport local pour la démo solo : la simulation du serveur tourne dans la page.
// Même protocole de messages que le WebSocket, donc le reste du client ne change pas.
import { buildWorld } from '../shared/map.js';
import { buildCharacter, validateCreation } from '../shared/rules.js';
import { migrer } from '../shared/migrations.js';
import { Zone } from '../server/zone.js';
import { askPersistence, saves } from './saves.js';
import { LOCKED_MESSAGE, lockSlot } from './verrou.js';
import { reportError, setSaveHook } from './barriere.js';
import { accesDeLAdresse } from './acces.js';

// Une partie par personnage (client/saves.js) : l'emplacement est choisi à l'accueil, puis figé à l'ouverture de la
// partie et passé à chaque écriture (un autre onglet peut changer l'emplacement « courant » entre-temps).
let current = null;

// Personnage de l'emplacement donné (à défaut, celui choisi à l'accueil).
// Chargement : l'ancienne sauvegarde est mise à la dernière version (shared/migrations.js) ; ce qu'il faut en dire
// au joueur attend que la Zone l'accueille (notesDeMigration).
export function loadSave(slot) {
  const char = saves.loadChar(slot) ?? window.claude?.hot?.data?.char ?? null;
  if (char && typeof char === 'object') migrer(char);
  return char;
}

// Conserve la partie si la page est rechargée par l'hôte de l'artefact.
window.claude?.hot?.snapshot?.(() => ({ char: current ?? loadSave() }));

// opts.onSaveGuest(char) : en partie hébergée, sauvegarde d'un personnage qui n'est pas celui de l'hôte.
export function createLocalNet(dispatch, opts = {}) {
  // Emplacement de la partie : figé à son ouverture (open), puis passé à chaque écriture.
  let slot = null;
  const save = (char) => { current = char; saves.storeChar(char, slot); };
  let frozen = false; // chargement rapide en cours : plus rien n'est écrit avant le rechargement de la page
  // La zone naît à l'ouverture de la partie, avec le monde de son emplacement (null : monde neuf).
  let zone = null;
  const makeZone = (monde) => {
    zone = new Zone('solo', buildWorld(), {
      // Seul le personnage de cette page est enregistré ici ; ceux des invités repartent chez eux.
      onSave: (c) => (frozen ? null : player && c !== player.char ? opts.onSaveGuest?.(c) : save(c)),
      world: monde, isGM: (p) => !player || p === player, // en solo comme en hébergeant, on est son propre MJ
      solo: !opts.host, // en solo : pause libre et messages au journal ; en hébergeant : pause de partie, annoncée dans le chat
      onSaveWorld: (w) => { if (!frozen) saves.storeWorld(w, slot); },
      onFault: (label, e) => reportError(e), // bug dans la simulation : bandeau et sauvegarde (la zone continue)
      acces: accesDeLAdresse(), // la crypte du Glas, en carte grise : ?crypte (ou ?debug) dans l'adresse
    });
    if (new URLSearchParams(location.search).has('debug')) window.__zone = zone;
  };
  const saveAll = () => { if (player) zone.saveAll(); }; // rien à écrire tant qu'aucune partie n'est ouverte
  let player = null, opening = false;
  const deliver = (msg) => queueMicrotask(() => dispatch(msg.t === 'self' ? structuredClone(msg) : msg));
  const fail = (error) => deliver({ t: 'error', error });

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    // Seul en jeu, onglet masqué : le monde n'avance pas (et reprend sans à-coup, `last` reste à jour).
    if (!zone || (!opts.host && document.hidden)) return;
    zone.tick(dt);
  }, 100);
  // Hébergement : garder l'écran allumé tant qu'on héberge (sinon la veille coupe la partie des invités).
  let wake = null;
  const keepAwake = async () => {
    if (!opts.host || document.hidden || wake) return;
    try {
      wake = await navigator.wakeLock?.request('screen');
      wake?.addEventListener('release', () => { wake = null; });
    } catch { wake = null; /* absent ou refusé */ }
  };
  if (opts.host) { keepAwake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); }); }
  setInterval(saveAll, 15000);
  addEventListener('pagehide', saveAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveAll(); });
  setSaveHook(() => { if (!frozen) saveAll(); return !!player; }); // erreur inattendue : sauvegarder (barriere.js)

  return {
    get zone() { return zone; },
    localPlayer: () => player,
    slot: () => slot, // emplacement de la partie ouverte (brouillard, notes, sauvegarde rapide : client/main.js)
    // Sauvegarde rapide : tout est écrit maintenant (F5), ou plus rien jusqu'au rechargement (F9).
    flush: saveAll,
    freeze: () => { frozen = true; },
    send(msg) {
      if (player) return zone.handle(player, msg);
      if (opening) return;
      if (msg.t !== 'create' && msg.t !== 'login') return;
      opening = true;
      open(msg).finally(() => { opening = false; });
    },
  };

  async function open(msg) {
    let char, id;
    if (msg.t === 'create') {
      const v = validateCreation(msg.character ?? {});
      if (!v.ok) return fail(v.errors.join(' '));
      char = { ...buildCharacter({ ...msg.character, name: v.name }), prologue: true }; // il se réveillera dans le linceul
      // Un personnage neuf commence une nouvelle partie, dans un nouvel emplacement, avec un monde neuf :
      // les autres emplacements ne sont pas touchés.
      id = saves.create();
      await lockSlot(id);
    } else {
      id = saves.currentId(); // le personnage choisi à l'accueil
      char = loadSave(id ?? undefined);
      if (!char) return fail('Aucune partie enregistrée dans ce navigateur.');
      id ??= saves.create(); // personnage repris de l'hôte de l'artefact, sans emplacement
      // Un seul onglet par personnage : sinon les deux parties s'écraseraient l'une l'autre.
      if (!(await lockSlot(id))) return fail(LOCKED_MESSAGE);
    }
    slot = id;
    makeZone(msg.t === 'create' ? null : saves.loadWorld(slot));
    save(char);
    askPersistence();
    deliver({ t: 'welcome', world: { seed: 1337 }, solo: true });
    player = zone.addPlayer(char, deliver);
    if (msg.t === 'create') zone.saveAll(); // le monde neuf est enregistré dans le nouvel emplacement
  }
}
