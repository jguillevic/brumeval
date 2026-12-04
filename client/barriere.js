// Barrière d'erreur du client : une exception inattendue ne fige plus la partie en silence.
// Elle est journalisée (console), la partie est sauvegardée, et un bandeau le dit au joueur.
// Les échecs d'écriture de la sauvegarde (quota, stockage refusé) sont signalés de même, une fois.

import { saves } from './saves.js';

let saveHook = null;  // () => true si une partie était ouverte et vient d'être sauvegardée (client/local-net.js)
let lastAlert = 0;
const QUIET = 60_000; // une erreur qui se répète (à chaque image) : un bandeau et une sauvegarde par minute au plus

export function setSaveHook(fn) { saveHook = fn; }

// Bruit connu, sans effet sur la partie : ignoré.
const benign = (msg = '', file = '') =>
  /ResizeObserver loop/.test(msg) || /^(chrome|moz|safari)-extension:/.test(file) || msg === 'Script error.';

// Erreur inattendue : sauvegarder ce qui peut l'être, puis prévenir (une fois par minute au plus).
export function reportError(error, { now = Date.now() } = {}) {
  console.error('[Brumeval] erreur inattendue :', error);
  if (now - lastAlert < QUIET) return;
  lastAlert = now;
  let saved = false;
  try { saved = !!saveHook?.(); } catch (e) { console.error('[Brumeval] sauvegarde impossible après l’erreur :', e); }
  showAlert('alerte-erreur', saved
    ? 'Une erreur est survenue, la partie a été sauvegardée. Si le jeu ne répond plus, rechargez la page.'
    : 'Une erreur est survenue. Si le jeu ne répond plus, rechargez la page.', { reload: true });
}

// Bandeau en haut de l'écran, au-dessus du jeu (styles en ligne : indépendant de style.css).
export function showAlert(id, text, { reload = false } = {}) {
  if (typeof document === 'undefined' || !document.body) return;
  document.getElementById(id)?.remove();
  const bar = document.createElement('div');
  bar.id = id;
  bar.setAttribute('role', 'alert');
  Object.assign(bar.style, {
    position: 'fixed', zIndex: 1000, top: 'calc(8px + env(safe-area-inset-top, 0px))', left: '50%', transform: 'translateX(-50%)',
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '6px 10px',
    maxWidth: 'calc(100% - 24px)', width: 'max-content', padding: '6px 8px 6px 12px',
    border: '1px solid #b5502f', borderRadius: '4px', background: 'rgba(40, 16, 12, 0.96)', color: '#f0dcc0',
    font: '14px/1.3 Georgia, serif', boxShadow: '0 2px 10px rgba(0, 0, 0, 0.65)',
  });
  const span = document.createElement('span');
  span.textContent = text;
  bar.append(span);
  const button = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = fn;
    Object.assign(b.style, { font: 'inherit', color: 'inherit', background: '#3a1e14', border: '1px solid #b5502f', borderRadius: '3px', padding: '3px 10px', minHeight: '32px', cursor: 'pointer' });
    bar.append(b);
  };
  if (reload) button('Recharger', () => location.reload());
  button('Fermer', () => bar.remove());
  document.body.append(bar);
}

let installed = false;
export function installBarrier(win = globalThis.window) {
  if (installed || !win?.addEventListener) return;
  installed = true;
  win.addEventListener('error', (e) => {
    if (benign(e.message, e.filename)) return;
    reportError(e.error ?? e.message);
  });
  win.addEventListener('unhandledrejection', (e) => {
    // Lecture d'un son refusée avant le premier geste, chargement interrompu : sans effet sur la partie.
    if (['NotAllowedError', 'AbortError'].includes(e.reason?.name)) return;
    reportError(e.reason);
  });
  // Sauvegarde qui ne s'écrit plus : dit une fois, avec le moyen de ne rien perdre.
  saves.onFail((e) => {
    console.error('[Brumeval] la sauvegarde ne peut pas être écrite :', e);
    showAlert('alerte-sauvegarde', 'La sauvegarde ne peut pas être écrite dans ce navigateur (stockage plein, refusé ou navigation privée). '
      + 'Votre progression risque d’être perdue : exportez votre personnage depuis l’accueil.');
  });
}
