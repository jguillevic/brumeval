// Transport local pour la démo solo : la simulation du serveur tourne dans la page.
// Même protocole de messages que le WebSocket, donc le reste du client ne change pas.
import { buildWorld } from '../shared/map.js';
import { buildCharacter, maxResources, validateCreation } from '../shared/rules.js';
import { Zone } from '../server/zone.js';
import { saves } from './saves.js';

// Une partie par personnage (client/saves.js) : l'emplacement courant est choisi à l'accueil avant d'entrer.
let current = null;

export function loadSave() {
  return saves.loadChar() ?? window.claude?.hot?.data?.char ?? null;
}

function save(char) {
  current = char;
  saves.storeChar(char);
}
// Aussi utilisé par l'invité d'une partie en ligne : son personnage est l'un de ceux du jeu solo.
export const storeChar = save;

// Conserve la partie si la page est rechargée par l'hôte de l'artefact.
window.claude?.hot?.snapshot?.(() => ({ char: current ?? loadSave() }));

// opts.onSaveGuest(char) : en partie hébergée, sauvegarde d'un personnage qui n'est pas celui de l'hôte.
export function createLocalNet(dispatch, opts = {}) {
  const monde = saves.loadWorld(); // le monde de l'emplacement choisi à l'accueil
  let frozen = false; // chargement rapide en cours : plus rien n'est écrit avant le rechargement de la page
  const zone = new Zone('solo', buildWorld(), {
    // Seul le personnage de cette page est enregistré ici ; ceux des invités repartent chez eux.
    onSave: (c) => (frozen ? null : player && c !== player.char ? opts.onSaveGuest?.(c) : save(c)),
    world: monde, isGM: (p) => !player || p === player, // en solo comme en hébergeant, on est son propre MJ
    solo: !opts.host, // en solo : pause libre et messages au journal ; en hébergeant : pause de partie, annoncée dans le chat
    onSaveWorld: (w) => { if (!frozen) saves.storeWorld(w); },
  });
  if (new URLSearchParams(location.search).has('debug')) window.__zone = zone;
  let player = null;
  const deliver = (msg) => queueMicrotask(() => dispatch(msg.t === 'self' ? structuredClone(msg) : msg));
  const fail = (error) => deliver({ t: 'error', error });

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    // Seul en jeu, onglet masqué : le monde n'avance pas (et reprend sans à-coup, `last` reste à jour).
    if (!opts.host && document.hidden) return;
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
  setInterval(() => zone.saveAll(), 15000);
  addEventListener('pagehide', () => zone.saveAll());
  document.addEventListener('visibilitychange', () => { if (document.hidden) zone.saveAll(); });

  return {
    zone,
    localPlayer: () => player,
    // Sauvegarde rapide : tout est écrit maintenant (F5), ou plus rien jusqu'au rechargement (F9).
    flush: () => zone.saveAll(),
    freeze: () => { frozen = true; },
    send(msg) {
      if (player) return zone.handle(player, msg);
      let char;
      if (msg.t === 'create') {
        const v = validateCreation(msg.character ?? {});
        if (!v.ok) return fail(v.errors.join(' '));
        char = { ...buildCharacter({ ...msg.character, name: v.name }), prologue: true }; // il se réveillera dans le linceul
      } else if (msg.t === 'login') {
        char = loadSave();
        if (!char) return fail('Aucune partie enregistrée dans ce navigateur.');
        char.resources = { ...maxResources(char), ...(char.resources ?? {}) };
      } else return;
      // Un personnage neuf commence une nouvelle partie, dans un nouvel emplacement : les autres ne sont pas touchés,
      // et le monde chargé (celui de l'emplacement précédent) repart à neuf avant d'être enregistré dans le nouveau.
      if (msg.t === 'create') { saves.create(); zone.resetWorld(); }
      save(char);
      deliver({ t: 'welcome', world: { seed: 1337 }, solo: true });
      player = zone.addPlayer(char, deliver);
    },
  };
}
