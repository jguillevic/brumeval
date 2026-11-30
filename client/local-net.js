// Transport local pour la démo solo : la simulation du serveur tourne dans la page.
// Même protocole de messages que le WebSocket, donc le reste du client ne change pas.
import { buildWorld } from '../shared/map.js';
import { buildCharacter, maxResources, validateCreation } from '../shared/rules.js';
import { Zone } from '../server/zone.js';

const KEY = 'brumeval-solo-v1';
let current = null;

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* stockage indisponible (navigation privée, aperçu) */ }
  return window.claude?.hot?.data?.char ?? null;
}

function save(char) {
  current = char;
  try { localStorage.setItem(KEY, JSON.stringify(char)); } catch { /* ignoré */ }
}

// Conserve la partie si la page est rechargée par l'hôte de l'artefact.
window.claude?.hot?.snapshot?.(() => ({ char: current ?? loadSave() }));

export function createLocalNet(dispatch) {
  let monde = null;
  try { monde = JSON.parse(localStorage.getItem(KEY + '-monde')); } catch { /* indisponible */ }
  const zone = new Zone('solo', buildWorld(), {
    onSave: save, world: monde, isGM: () => true, solo: true, // en solo, on est son propre MJ (et seul maître de la pause)
    onSaveWorld: (w) => { try { localStorage.setItem(KEY + '-monde', JSON.stringify(w)); } catch { /* ignoré */ } },
  });
  if (new URLSearchParams(location.search).has('debug')) window.__zone = zone;
  let player = null;
  const deliver = (msg) => queueMicrotask(() => dispatch(msg.t === 'self' ? structuredClone(msg) : msg));
  const fail = (error) => deliver({ t: 'error', error });

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    zone.tick(Math.min(0.25, (now - last) / 1000));
    last = now;
  }, 100);
  setInterval(() => zone.saveAll(), 15000);
  addEventListener('pagehide', () => zone.saveAll());
  document.addEventListener('visibilitychange', () => { if (document.hidden) zone.saveAll(); });

  return {
    send(msg) {
      if (player) return zone.handle(player, msg);
      let char;
      if (msg.t === 'create') {
        const v = validateCreation(msg.character ?? {});
        if (!v.ok) return fail(v.errors.join(' '));
        char = buildCharacter({ ...msg.character, name: v.name });
      } else if (msg.t === 'login') {
        char = loadSave();
        if (!char) return fail('Aucune partie enregistrée dans ce navigateur.');
        char.resources = { ...maxResources(char), ...(char.resources ?? {}) };
      } else return;
      save(char);
      deliver({ t: 'welcome', world: { seed: 1337 }, solo: true });
      player = zone.addPlayer(char, deliver);
    },
  };
}
