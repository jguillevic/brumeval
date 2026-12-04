// Un personnage ne s'ouvre que dans un seul onglet : sinon les deux parties s'écraseraient l'une l'autre.
// Verrou par emplacement (client/saves.js), gardé jusqu'à la fermeture de l'onglet :
// navigator.locks quand il existe, à défaut un BroadcastChannel (un onglet demande, celui qui tient répond).
// Sans aucun des deux (très vieux navigateur), pas de verrou : l'emplacement figé suffit à ne rien écraser ailleurs.

export const LOCKED_MESSAGE = 'Ce personnage est déjà ouvert dans un autre onglet. Fermez cet onglet, ou choisissez un autre personnage.';

const held = new Set();
let channel = null;

function bus() {
  if (channel || typeof BroadcastChannel !== 'function') return channel;
  channel = new BroadcastChannel('brumeval-verrous');
  channel.onmessage = (e) => { if (e.data?.t === 'qui' && held.has(e.data.slot)) channel.postMessage({ t: 'moi', slot: e.data.slot }); };
  return channel;
}

// Résout true si l'emplacement est à nous (désormais et jusqu'à la fermeture de l'onglet), false s'il est déjà pris.
// wait : attente maximale (ms) qu'un onglet en train de se fermer le libère (rechargement de la page, F9).
export async function lockSlot(slot, { wait = 1500, locks = globalThis.navigator?.locks } = {}) {
  if (!slot) return true;
  if (held.has(slot)) return true;
  if (locks?.request) {
    let granted;
    const got = new Promise((resolve) => { granted = resolve; });
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), wait) : null;
    locks.request(`brumeval-perso-${slot}`, ctrl ? { signal: ctrl.signal } : { ifAvailable: true }, (lock) => {
      clearTimeout(timer);
      if (!lock) { granted(false); return undefined; }
      held.add(slot);
      granted(true);
      return new Promise(() => {}); // gardé jusqu'à la fermeture de l'onglet
    }).catch(() => granted(false)); // délai écoulé : un autre onglet le tient
    return got;
  }
  const ch = bus();
  if (!ch) return true;
  const taken = await new Promise((resolve) => {
    const listen = (e) => { if (e.data?.t === 'moi' && e.data.slot === slot) { ch.removeEventListener('message', listen); resolve(true); } };
    ch.addEventListener('message', listen);
    ch.postMessage({ t: 'qui', slot });
    setTimeout(() => { ch.removeEventListener('message', listen); resolve(false); }, 250);
  });
  if (!taken) held.add(slot);
  return !taken;
}
