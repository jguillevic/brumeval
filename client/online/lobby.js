// Écran d'accueil (jouer seul / héberger / rejoindre) et panneau « Partie » en jeu.
// Choisit le transport : local (solo), local + invités WebRTC (hôte), ou relais vers l'hôte (invité).
import { createLocalNet } from '../local-net.js';
import { saves } from '../saves.js';
import { boutonFermer } from '../ui-fermer.js';
import { MAX_PLAYERS, PROTOCOL, VERSION_MISMATCH, formatCode, generateCode, normalizeCode } from '../../shared/online.js';

const $ = (s) => document.querySelector(s);
const FLASH = 'brumeval-message';
const DEBUG = new URLSearchParams(location.search).has('debug');
const online = { mode: 'solo', conn: null, hello: null, host: null, code: null, guestNet: null };
if (DEBUG) window.__online = online;

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children) e.append(c);
  return e;
};

// Retour à l'accueil avec un message (le personnage est déjà enregistré).
function backToWelcome(text) {
  try { if (text) sessionStorage.setItem(FLASH, text); } catch { /* ignoré */ }
  location.reload();
}

// ------------------------------------------------------------------ accueil
export function setupWelcome({ onChosen }) {
  const welcome = $('#welcome'), book = $('#lobby .book:not(#welcome)');
  welcome.classList.remove('hidden');
  book.classList.add('hidden');
  try {
    const flash = sessionStorage.getItem(FLASH);
    if (flash) { $('#welcome-error').textContent = flash; sessionStorage.removeItem(FLASH); }
  } catch { /* ignoré */ }
  const all = saves.list();
  if (all.length) {
    const [last, ...others] = all;
    $('#welcome-char').textContent = `Dernier personnage joué : ${last.name}, niveau ${last.level}${others.length ? ` (et ${others.length} autre${others.length > 1 ? 's' : ''})` : ''}. Chacun vous suit en solo comme en ligne.`;
  }

  const showBook = (banner) => {
    welcome.classList.add('hidden');
    book.classList.remove('hidden');
    $('#mode-banner').classList.toggle('hidden', !banner);
    $('#mode-banner-text').textContent = banner ?? '';
    onChosen(online.mode);
  };
  $('#mode-back').addEventListener('click', () => {
    if (online.conn) { const c = online.conn; online.conn = null; c.close(); }
    online.mode = 'solo';
    book.classList.add('hidden');
    welcome.classList.remove('hidden');
  });

  $('#mode-solo').addEventListener('click', () => { online.mode = 'solo'; showBook(null); });
  $('#mode-host').addEventListener('click', () => {
    online.mode = 'host';
    showBook(`Veillée en ligne : vous serez le Sonneur et le MJ. Le code à partager s’affichera une fois en jeu (jusqu’à ${MAX_PLAYERS} joueurs, vous compris).`);
  });

  const codeInput = $('#join-code');
  codeInput.addEventListener('input', () => {
    const raw = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    codeInput.value = raw.length > 3 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw;
  });
  $('#join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#welcome-error');
    const code = normalizeCode(codeInput.value);
    if (!code) { err.textContent = 'Code invalide : 6 caractères, par exemple ACD-EFH. Vérifiez-le auprès du Sonneur.'; return; }
    const btn = $('#join-form button');
    btn.disabled = true; err.textContent = ''; $('#welcome-status').textContent = 'Recherche de la partie…';
    try {
      const { joinGame } = await import('./peer.js');
      const conn = await joinGame(code);
      // Premier message de l'hôte : bienvenue ou refus poli (partie complète).
      const hello = await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Le Sonneur ne répond pas.')), 8000);
        conn.on('message', (text) => {
          let m; try { m = JSON.parse(text); } catch { return; }
          // Versions différentes : refus dès l'accueil, avant de choisir un personnage (rien n'est écrasé).
          if (m.t === 'hello') { clearTimeout(t); if (m.v === PROTOCOL) resolve(m); else { conn.close(); reject(new Error(VERSION_MISMATCH)); } }
          if (m.t === 'refused') { clearTimeout(t); reject(new Error(m.error)); }
        });
        conn.on('close', () => { clearTimeout(t); reject(new Error('Le Sonneur a fermé la liaison.')); });
      });
      online.mode = 'guest'; online.conn = conn; online.hello = hello; online.code = code;
      conn.on('close', () => { if (online.conn === conn && !online.guestNet) backToWelcome('Le Sonneur a quitté la veillée.'); });
      showBook(`Relié à la partie de ${hello.host} (${hello.players}/${hello.max} joueurs). Choisissez le personnage que vous lui présentez : il reste enregistré dans votre navigateur.`);
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false; $('#welcome-status').textContent = '';
    }
  });
  $('#mode-solo').focus();
}

// ------------------------------------------------------------------ transports
export function createNet(dispatch) {
  if (online.mode === 'guest') {
    return import('./guest.js').then(({ createGuestNet }) => {
      online.guestNet = createGuestNet((m) => {
        if (DEBUG) { // pour les tests de bout en bout
          if (m.t === 'state') online.state = m;
          if (m.t === 'fx') (online.fx ??= []).push(m);
        }
        dispatch(m);
        if (m.t === 'welcome') showGuestPanel();
      }, online.conn, { onEnd: (text) => backToWelcome(text) });
      return online.guestNet;
    });
  }
  if (online.mode === 'host') {
    let local = null;
    local = createLocalNet((m) => {
      dispatch(m);
      if (m.t === 'welcome' && !online.host) startHosting(local);
    }, { host: true, onSaveGuest: (c) => online.host?.saveGuest(c) });
    return Promise.resolve(local);
  }
  return Promise.resolve(createLocalNet(dispatch));
}

// ------------------------------------------------------------------ hôte
async function startHosting(local) {
  const { OnlineHost } = await import('./host.js');
  online.host = new OnlineHost({
    zone: local.zone,
    hostName: () => local.localPlayer()?.char.name ?? 'Sonneur',
    onChange: () => renderHostPanel(),
  });
  addEventListener('pagehide', () => online.host.closeAll());
  setInterval(() => { online.rates = online.host.takeBytes(); renderHostPanel(); }, 1000);
  $('#party-toggle').classList.remove('hidden');
  $('#party').classList.remove('hidden');
  $('#party-toggle').classList.add('on');
  await openRoom();
}

async function openRoom() {
  online.status = 'Ouverture de la partie…';
  renderHostPanel();
  try {
    const { hostGame } = await import('./peer.js');
    for (let tries = 0; ; tries++) {
      const code = generateCode();
      try {
        online.room = await hostGame(code, (conn) => online.host.accept(conn));
        online.code = code;
        online.status = null;
        break;
      } catch (e) {
        if (e.code !== 'taken' || tries >= 4) throw e;
      }
    }
  } catch (e) {
    online.status = `${e.message} Vous jouez seul en attendant.`;
  }
  renderHostPanel();
}

function renderHostPanel() {
  const box = $('#party');
  if (!online.host) return;
  const roster = online.host.roster();
  const rates = online.rates ?? {};
  const head = el('div', { className: 'party-head' }, el('b', { textContent: 'Veillée en ligne' }),
    el('span', { className: 'count', textContent: `${online.host.count()} / ${MAX_PLAYERS}` }), fermerPartie());
  const code = online.code
    ? el('div', { className: 'party-code' }, el('small', { textContent: 'Code à partager' }), el('strong', { id: 'party-code', textContent: formatCode(online.code) }))
    : el('p', { className: 'party-status', textContent: online.status ?? '' });
  if (!online.code && online.status && !online.status.startsWith('Ouverture')) {
    const retry = el('button', { type: 'button', className: 'btn', textContent: 'Réessayer' });
    retry.addEventListener('click', openRoom);
    code.append(retry);
  }
  // Fermer aux nouveaux : les joueurs présents restent ; les exclus le restent jusqu'à la fin de l'hébergement.
  const lock = el('button', { type: 'button', className: 'btn btn-petit', id: 'party-lock',
    textContent: online.host.closed ? 'Rouvrir aux nouveaux' : 'Fermer aux nouveaux',
    title: online.host.closed ? 'La partie est fermée : personne ne peut plus entrer.' : 'Plus personne ne pourra entrer ; les joueurs présents restent.' });
  lock.addEventListener('click', () => online.host.setClosed());
  const bans = online.host.banned.size;
  const unban = bans ? el('button', { type: 'button', className: 'btn btn-petit', textContent: 'Lever les exclusions' }) : null;
  unban?.addEventListener('click', () => online.host.unbanAll());
  const tools = el('div', { className: 'party-tools' }, lock, ...(unban ? [unban] : []));
  const me = el('li', {}, el('span', { textContent: `${online.host.hostName()} (vous, Sonneur et MJ)` }));
  const items = roster.map((g) => {
    const kick = el('button', { type: 'button', className: 'btn-danger btn-petit', textContent: 'Exclure', title: `Exclure ${g.name}` });
    kick.addEventListener('click', () => online.host.kick(g.id));
    const rate = rates[g.name ?? g.id];
    const li = el('li', {},
      el('span', { textContent: `${g.name}${g.level ? `, niv. ${g.level}` : ''}` }),
      el('small', { className: 'rate', textContent: rate != null ? `${(rate / 1024).toFixed(1)} ko/s` : '' }), kick);
    li.dataset.guest = g.id;
    return li;
  });
  box.replaceChildren(el('div', { className: 'party-page' }, head, el('div', { className: 'orn-rule', ariaHidden: 'true' }), code,
    el('ul', { className: 'party-list' }, me, ...items), tools,
    el('p', { className: 'party-hint', textContent: 'Liaison directe entre navigateurs : gardez cet onglet ouvert, la veillée s’arrête quand vous le fermez.' })));
}

// ------------------------------------------------------------------ invité
function showGuestPanel() {
  $('#party-toggle').classList.remove('hidden');
  const leave = el('button', { type: 'button', className: 'btn', textContent: 'Quitter la partie' });
  leave.addEventListener('click', () => { online.guestNet.leave(); });
  $('#party').replaceChildren(el('div', { className: 'party-page' },
    el('div', { className: 'party-head' }, el('b', { textContent: `Partie de ${online.hello.host}` }), fermerPartie()),
    el('div', { className: 'orn-rule', ariaHidden: 'true' }),
    el('p', { className: 'party-hint', textContent: 'Votre personnage est enregistré dans ce navigateur, avec la cendre et les objets gagnés ici.' }),
    leave));
}

// Croix du panneau « Partie » (même bouton que les autres panneaux) : le replie, le bouton du menu le rouvre.
function fermerPartie() {
  return boutonFermer(() => { $('#party').classList.add('hidden'); $('#party-toggle').classList.remove('on'); });
}

export function setupPartyToggle() {
  $('#party-toggle').addEventListener('click', () => {
    const open = $('#party').classList.toggle('hidden') === false;
    $('#party-toggle').classList.toggle('on', open);
  });
}
