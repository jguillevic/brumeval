// Mise en relation et liaison WebRTC via PeerJS.
// - Mise en relation (« signalisation ») : serveur public gratuit de PeerJS (0.peerjs.com) par défaut.
//   On peut pointer ailleurs avec ?signal=hote:port (un PeerServer à soi, ou le relais de test local).
// - Liaison : DataChannel WebRTC fiable et ordonné, directement entre navigateurs.
//   Choix : PeerJS plutôt que Trystero. Trystero se passe de serveur dédié (relais BitTorrent, Nostr, MQTT
//   publics), mais dépend de relais tiers plus nombreux et plus instables, et sa mise en relation est plus lente ;
//   PeerJS fait de l'identifiant de l'hôte le code de partie, et se rebranche sur un PeerServer à soi si besoin.
// - Traversée des NAT : serveurs STUN publics seulement (Google, Cloudflare). Pas de TURN :
//   certains réseaux (entreprise, 4G/5G avec NAT symétrique) empêchent la liaison directe.
import { Peer } from 'peerjs';
import { peerIdFor } from '../../shared/online.js';

export const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
const CONNECT_TIMEOUT = 20000;

export const MESSAGES = {
  signal: 'Le service de mise en relation (PeerJS) est injoignable. Vérifiez votre connexion Internet, ou réessayez dans un moment.',
  notFound: 'Aucune veillée ne correspond à ce code. Vérifiez-le auprès du Sonneur (la veillée est peut-être fermée).',
  direct: 'La liaison directe avec le Sonneur a échoué. Certains réseaux (entreprise, école, partage de connexion 4G/5G) bloquent les liaisons de navigateur à navigateur : essayez depuis un autre réseau (une box domestique fonctionne en général).',
};

function peerOptions() {
  const opts = { config: { iceServers: ICE_SERVERS }, debug: 1 };
  const signal = new URLSearchParams(globalThis.location?.search ?? '').get('signal');
  if (signal) {
    const u = new URL(signal.includes('://') ? signal : `http://${signal}`);
    Object.assign(opts, {
      host: u.hostname, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname || '/', secure: u.protocol === 'https:', key: 'peerjs',
    });
  }
  return opts;
}

// Adapte une DataConnection PeerJS à l'interface commune { send, close, on('message'|'close') }.
function wrap(dc) {
  const handlers = { message: [], close: [] };
  let closed = false;
  const fireClose = () => { if (closed) return; closed = true; handlers.close.forEach((f) => f()); };
  dc.on('data', (d) => handlers.message.forEach((f) => f(d)));
  dc.on('close', fireClose);
  dc.on('error', fireClose);
  dc.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') fireClose(); });
  return {
    send(text) { if (dc.open) dc.send(text); },
    close() { try { dc.close(); } catch { /* ignoré */ } fireClose(); },
    on(ev, f) { handlers[ev]?.push(f); },
    peer: dc.peer, // identifiant de pair de l'autre bout (liste d'exclusion de l'hôte)
  };
}

// Ouvre une partie sous ce code. Rejette avec err.code = 'taken' si le code est déjà pris.
export function hostGame(code, onConnection) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerIdFor(code), peerOptions());
    let opened = false;
    peer.on('open', () => { opened = true; resolve({ close: () => peer.destroy(), peer }); });
    peer.on('connection', (dc) => dc.on('open', () => onConnection(wrap(dc))));
    // Perte du serveur de mise en relation : les invités déjà là restent reliés ; on se réinscrit pour les suivants.
    peer.on('disconnected', () => { if (opened && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch { /* ignoré */ } }, 3000); });
    peer.on('error', (err) => {
      if (opened) return console.warn('PeerJS', err.type, err.message);
      peer.destroy();
      const e = new Error(err.type === 'unavailable-id' ? 'Code déjà pris.' : MESSAGES.signal);
      e.code = err.type === 'unavailable-id' ? 'taken' : 'signal';
      reject(e);
    });
  });
}

// Rejoint la partie de ce code. Résout avec une connexion ouverte.
export function joinGame(code) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerOptions());
    let done = false;
    const fail = (msg) => { if (done) return; done = true; clearTimeout(timer); peer.destroy(); reject(new Error(msg)); };
    const timer = setTimeout(() => fail(MESSAGES.direct), CONNECT_TIMEOUT);
    peer.on('open', () => {
      const dc = peer.connect(peerIdFor(code), { reliable: true, serialization: 'raw' });
      dc.on('open', () => {
        if (done) return;
        done = true; clearTimeout(timer);
        const conn = wrap(dc);
        conn.on('close', () => setTimeout(() => peer.destroy(), 100));
        resolve(conn);
      });
      dc.on('iceStateChanged', (s) => { if (s === 'failed') fail(MESSAGES.direct); });
    });
    peer.on('error', (err) => fail(err.type === 'peer-unavailable' ? MESSAGES.notFound
      : ['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type) ? MESSAGES.signal : MESSAGES.direct));
  });
}
