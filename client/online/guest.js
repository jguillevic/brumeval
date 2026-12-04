// Transport de l'invité : mêmes messages que le transport local et le WebSocket, relayés vers l'hôte.
// Le personnage de l'invité vit CHEZ LUI (même sauvegarde que le jeu solo, comme l'import de BG1) :
// il est présenté à l'hôte à l'arrivée, puis réenregistré à chaque changement reçu de l'hôte.
import { buildCharacter, validateCreation } from '../../shared/rules.js';
import { MAX_CHAR_BYTES, PROTOCOL, StateDecoder, keepLocal, setAside, tooBig } from '../../shared/online.js';
import { loadSave } from '../local-net.js';
import { askPersistence, saves } from '../saves.js';
import { LOCKED_MESSAGE, lockSlot } from '../verrou.js';

const PING_EVERY = 2000;
const SILENCE = 12000;

export function createGuestNet(dispatch, conn, { onEnd = () => {} } = {}) {
  const decoder = new StateDecoder();
  let pending = null, pendingNew = false, joined = false, ended = false, opening = false, heard = Date.now();
  // Emplacement du personnage de l'invité : figé à l'arrivée dans la partie, passé à chaque écriture
  // (un autre onglet peut changer l'emplacement « courant » entre-temps).
  let slot = null;
  const storeChar = (char) => saves.storeChar(char, slot);
  // Ce que l'hôte n'a pas repris (objet inconnu de sa version…) : rajouté à chaque enregistrement, jamais perdu.
  let aside = null;
  const store = (char) => storeChar(keepLocal(char, aside));
  const fail = (error) => dispatch({ t: 'error', error });
  const out = (msg) => conn.send(JSON.stringify(msg));

  const end = (text) => {
    if (ended) return;
    ended = true;
    clearInterval(ping);
    try { conn.close(); } catch { /* ignoré */ }
    onEnd(text);
  };

  conn.on('message', (text) => {
    heard = Date.now();
    let m;
    try { m = JSON.parse(text); } catch { return; }
    switch (m.t) {
      case 'sd': { const s = decoder.decode(m); if (s) dispatch(s); return; }
      case 'self': if (pending && !aside) aside = setAside(pending, m.char); store(m.char); break;
      case 'save': store(m.char); return;
      case 'welcome':
        joined = true;
        if (pending) { if (pendingNew) { slot = saves.create(); lockSlot(slot); } storeChar(pending); askPersistence(); }
        break;
      case 'hello': return;
      case 'refused': case 'kicked': case 'bye': return end(m.error);
    }
    dispatch(m);
  });
  conn.on('close', () => end('Le Sonneur a quitté la veillée.'));

  const ping = setInterval(() => {
    if (ended) return;
    out({ t: 'ping' });
    if (joined && Date.now() - heard > SILENCE) end('La liaison avec le Sonneur est perdue.');
  }, PING_EVERY);
  addEventListener('pagehide', () => { if (!ended) out({ t: 'leave' }); });

  return {
    online: true,
    slot: () => slot,
    async send(msg) {
      if (ended) return;
      if (joined) return out(msg);
      if (opening) return;
      let char;
      if (msg.t === 'create') {
        const v = validateCreation(msg.character ?? {});
        if (!v.ok) return fail(v.errors.join(' '));
        char = { ...buildCharacter({ ...msg.character, name: v.name }), prologue: true }; // il se réveillera dans le linceul
        pendingNew = true; // nouvel emplacement à l'arrivée dans la partie : les autres personnages ne sont pas écrasés
      } else if (msg.t === 'login') {
        const id = saves.currentId(); // le personnage choisi à l'accueil
        char = id ? loadSave(id) : null;
        if (!char) return fail('Aucun personnage enregistré dans ce navigateur : créez-en un.');
        // Un seul onglet par personnage : sinon les deux parties s'écraseraient l'une l'autre.
        opening = true;
        const mine = await lockSlot(id).finally(() => { opening = false; });
        if (!mine) return fail(LOCKED_MESSAGE);
        if (ended) return;
        slot = id;
        pendingNew = false;
      } else return;
      const size = JSON.stringify(char).length;
      if (size > MAX_CHAR_BYTES) return fail(tooBig(size));
      pending = char;
      out({ t: 'join', v: PROTOCOL, char });
    },
    leave() { if (!ended) { out({ t: 'leave' }); end('Vous avez quitté la partie. Votre personnage est enregistré dans ce navigateur.'); } },
  };
}
