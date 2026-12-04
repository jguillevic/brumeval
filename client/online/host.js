// Côté hôte d'une partie en ligne : accueille les invités sur la Zone qui tourne déjà dans la page.
// Indépendant du réseau : une « connexion » est un objet { send(texte), close(), on('message'|'close', fn) },
// fourni par PeerJS (WebRTC) en jeu, ou par un faux canal en mémoire dans les tests.
import {
  FloodGuard, MAX_CHAR_BYTES, MAX_PLAYERS, PROTOCOL, StateEncoder, VERSION_MISMATCH, joinRefusal, tooBig, validateImport, wireMessage,
} from '../../shared/online.js';

const MSG_BUDGET = 40;         // messages par seconde et par invité (anti-inondation)
const MAX_MSG = 16 * 1024;     // octets, en jeu
const MAX_JOIN = MAX_CHAR_BYTES + 1024; // le message « join » porte la fiche du personnage (et son enveloppe)
export const JOIN_TIMEOUT = 60; // secondes pour choisir son personnage
export const MAX_PENDING = 3;   // connexions qui choisissent encore leur personnage en même temps
const SILENCE_TIMEOUT = 15;    // secondes sans nouvelles : l'invité est considéré parti

let nextGuest = 1;

export class OnlineHost {
  // zone : la Zone de la page ; hostName() : nom du personnage de l'hôte ; onChange(roster) : liste mise à jour.
  constructor({ zone, hostName = () => 'Sonneur', maxPlayers = MAX_PLAYERS, onChange = () => {}, now = () => Date.now() }) {
    this.zone = zone;
    this.hostName = hostName;
    this.maxPlayers = maxPlayers;
    this.onChange = onChange;
    this.now = now;
    this.guests = new Map();       // id -> invité
    this.byChar = new Map();       // objet personnage -> invité (routage des sauvegardes)
    this.banned = new Set();       // exclus pour la session : « nom:<nom en minuscules> » et « peer:<identifiant de pair> »
    this.closed = false;           // « fermer aux nouveaux » : les joueurs présents restent, personne n'entre plus
    this.timer = setInterval(() => this.housekeeping(), 1000);
    this.timer.unref?.(); // Node (tests) : ne retient pas le processus
  }

  // Nombre de places occupées, hôte compris (un invité occupe sa place dès la connexion).
  count() { return 1 + this.guests.size; }

  pending() { let n = 0; for (const g of this.guests.values()) if (!g.player) n++; return n; }

  refusalFor(conn) {
    if (conn.peer && this.banned.has(`peer:${conn.peer}`)) return 'Le Sonneur vous a exclu de cette veillée.';
    if (this.closed) return 'Le Sonneur a fermé la veillée aux nouveaux venus.';
    return joinRefusal(this.count(), this.maxPlayers)
      ?? (this.pending() >= MAX_PENDING ? 'Trop de joueurs choisissent leur personnage en ce moment : réessayez dans une minute.' : null);
  }

  accept(conn) {
    const refusal = this.refusalFor(conn);
    if (refusal) {
      conn.send(JSON.stringify({ t: 'refused', error: refusal }));
      setTimeout(() => conn.close(), 500);
      return null;
    }
    const g = {
      id: `g${nextGuest++}`, conn, player: null, name: null, encoder: new StateEncoder(), flood: new FloodGuard(this.now),
      budget: MSG_BUDGET, since: this.now(), heard: this.now(), bytes: 0, closed: false,
    };
    this.guests.set(g.id, g);
    conn.on('message', (text) => this.receive(g, text));
    conn.on('close', () => this.drop(g));
    this.raw(g, { t: 'hello', v: PROTOCOL, host: this.hostName(), players: this.count(), max: this.maxPlayers });
    this.onChange(this.roster());
    return g;
  }

  raw(g, msg) {
    if (g.closed) return;
    const text = JSON.stringify(msg);
    g.bytes += text.length;
    try { g.conn.send(text); } catch { /* canal déjà fermé */ }
  }

  // Envoi d'un message du jeu à un invité (les « state » partent compressés).
  deliver(g, msg) { this.raw(g, wireMessage(msg, g.encoder, g.player)); }

  receive(g, text) {
    g.heard = this.now();
    if (typeof text !== 'string' || --g.budget < 0) return;
    // Une fiche trop lourde reçoit une réponse claire au lieu d'attendre le délai en silence.
    if (text.length > (g.player ? MAX_MSG : MAX_JOIN)) { if (!g.player) this.raw(g, { t: 'error', error: tooBig(text.length) }); return; }
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'ping') return;
    if (msg.t === 'leave') { this.drop(g); g.conn.close(); return; }
    if (!g.player) {
      if (msg.t === 'join') this.join(g, msg);
      return;
    }
    if (msg.t === 'join') return;
    const warn = g.flood.check(msg); // pause et chat : limites propres à chaque invité
    if (warn) return this.deliver(g, { t: 'log', text: warn, kind: 'warn' });
    this.zone.handle(g.player, msg);
  }

  join(g, msg) {
    const fail = (error) => this.raw(g, { t: 'error', error });
    if (msg.v !== PROTOCOL) return fail(VERSION_MISMATCH);
    const v = validateImport(msg.char);
    if (!v.ok) return fail(`Le Sonneur refuse ce personnage : ${v.errors.join(' ')}`);
    const name = v.char.name.toLowerCase();
    if (this.banned.has(`nom:${name}`)) return this.kick(g.id, 'Le Sonneur a exclu ce personnage de la veillée.', { ban: false });
    for (const p of this.zone.players.values()) {
      if (p.char.name.toLowerCase() === name) return fail('Un personnage de ce nom est déjà dans la partie.');
    }
    g.name = v.char.name;
    this.raw(g, { t: 'welcome', world: { seed: 1337 }, online: true, host: this.hostName() });
    g.player = this.zone.addPlayer(v.char, (m) => this.deliver(g, m));
    this.byChar.set(v.char, g);
    this.onChange(this.roster());
  }

  // Appelé par la Zone (onSave) : renvoie le personnage à l'invité, qui l'enregistre chez lui.
  saveGuest(char) {
    const g = this.byChar.get(char);
    if (!g) return false;
    this.raw(g, { t: 'save', char });
    return true;
  }

  drop(g) {
    if (!this.guests.has(g.id)) return;
    this.guests.delete(g.id);
    if (g.player) {
      this.zone.removePlayer(g.player); // sauvegarde : envoie { t: 'save' } tant que le canal est ouvert
      this.byChar.delete(g.player.char);
    }
    g.closed = true;
    this.onChange(this.roster());
  }

  // Exclusion : la connexion est fermée et, par défaut, le nom du personnage et le pair restent refusés
  // jusqu'à la fin de l'hébergement (un délai dépassé, lui, n'exclut pas).
  kick(id, reason = 'Le Sonneur vous a exclu de la veillée.', { ban = true } = {}) {
    const g = this.guests.get(id);
    if (!g) return false;
    if (ban) {
      if (g.name) this.banned.add(`nom:${g.name.toLowerCase()}`);
      if (g.conn.peer) this.banned.add(`peer:${g.conn.peer}`);
    }
    if (g.player) {
      this.zone.removePlayer(g.player);
      this.byChar.delete(g.player.char);
      g.player = null;
    }
    this.raw(g, { t: 'kicked', error: reason });
    this.drop(g);
    setTimeout(() => g.conn.close(), 500);
    return true;
  }

  // L'hôte quitte : chaque invité reçoit sa sauvegarde puis l'annonce.
  closeAll() {
    for (const g of [...this.guests.values()]) {
      if (g.player) { this.zone.persist(g.player); }
      this.raw(g, { t: 'bye', error: 'Le Sonneur a quitté la veillée.' });
      try { g.conn.close(); } catch { /* ignoré */ }
    }
    clearInterval(this.timer);
  }

  housekeeping() {
    const now = this.now();
    for (const g of [...this.guests.values()]) {
      g.budget = MSG_BUDGET;
      if (!g.player && now - g.since > JOIN_TIMEOUT * 1000) this.kick(g.id, 'Délai dépassé pour choisir un personnage.', { ban: false });
      // Silence : seulement en jeu (l'invité qui choisit son personnage n'envoie rien ; JOIN_TIMEOUT le borne).
      else if (g.player && now - g.heard > SILENCE_TIMEOUT * 1000) { this.drop(g); try { g.conn.close(); } catch { /* ignoré */ } }
    }
  }

  // « Fermer aux nouveaux » : bascule, renvoie le nouvel état. Les exclusions se lèvent avec unbanAll().
  setClosed(on = !this.closed) { this.closed = !!on; this.onChange(this.roster()); return this.closed; }
  unbanAll() { this.banned.clear(); this.onChange(this.roster()); }

  roster() {
    return [...this.guests.values()].map((g) => ({
      id: g.id, name: g.name ?? '(choisit son personnage)', level: g.player?.char.level ?? null, joined: !!g.player,
    }));
  }

  // Débit envoyé à chaque invité depuis le dernier appel (octets par seconde, approximatif : 1 caractère ≈ 1 octet).
  takeBytes() {
    const out = {};
    for (const g of this.guests.values()) { out[g.name ?? g.id] = g.bytes; g.bytes = 0; }
    return out;
  }
}
