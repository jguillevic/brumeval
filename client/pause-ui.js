// Pause tactique (façon Baldur's Gate 1), côté client : barre d'Espace, bouton (utilisable au doigt),
// petit badge « Pause » et liseré doré (rien qui masque la scène : on doit voir où donner ses ordres),
// image figée et légèrement désaturée, et panneau des pauses automatiques (désactivées par défaut).
// Le serveur fait autorité : le client demande la pause ({ t: 'pause', on }), envoie ses réglages
// de pauses automatiques ({ t: 'autopause', prefs }) et affiche l'état reçu (state.paused, message 'pause').
import { boutonFermer } from './ui-fermer.js';

const AUTO = [
  ['enemy', 'Ennemi en vue', 'Une créature hostile apparaît ou vous prend pour cible.'],
  ['wounded', 'Gravement blessé', 'Vos points de vie passent sous le quart de leur maximum.'],
  ['kill', 'Cible tuée', 'La créature que vous combattiez s’effondre.'],
  ['ability', 'Fin de capacité', 'Un sort ou une capacité vient de se résoudre (Second souffle, fin de Fougue, Soins…).'],
  ['bag', 'Ouverture du sac', 'Le jeu se fige tant que le sac est ouvert, et reprend à sa fermeture (solo seulement).', true],
];
// Par défaut, pause MANUELLE uniquement (solo comme en ligne) : chaque pause automatique s'active dans le panneau.
export const AUTO_DEFAULTS = Object.freeze({ enemy: false, wounded: false, kill: false, ability: false, bag: false });
// v2 : les réglages enregistrés avec les anciens défauts (tout activé) sont abandonnés.
const STORE_VERSION = 2;
const storeKey = (solo) => `brumeval-pauses-auto-v${STORE_VERSION}-${solo ? 'solo' : 'ligne'}`;

const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>';
const ICON_HOURGLASS = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12"/><path d="M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/><path d="M10 18.5h4"/></svg>';

const REASONS = { enemy: 'ennemi en vue', wounded: 'gravement blessé', kill: 'cible tuée', ability: 'fin de capacité', bag: 'ouverture du sac' };

export function createPauseUi({ send, scene, log, touch, onOpenPanel = () => {} }) {
  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    for (const c of children) e.append(c);
    return e;
  };
  const hud = document.querySelector('#hud');
  let solo = true, paused = null, canPause = true, prefs = null, started = false;

  // --- bouton Pause / Reprendre ---
  const btn = el('button', { id: 'pause-btn', type: 'button', title: 'Pause tactique (Espace)' });
  btn.setAttribute('aria-pressed', 'false');
  btn.addEventListener('click', () => { btn.blur(); toggle(); });

  // --- indicateur discret : petit badge près du bouton + liseré doré au bord de l'écran (ne capte aucun clic) ---
  const badge = el('div', { id: 'pause-badge', className: 'hidden', role: 'status' });
  const frame = el('div', { id: 'pause-frame', className: 'hidden', ariaHidden: 'true' });

  // --- panneau des pauses automatiques (accessible depuis le menu) ---
  const panel = el('div', { id: 'pause-opts', className: 'hidden' });
  const optsBtn = el('button', { id: 'pause-opts-toggle', type: 'button', title: 'Pauses automatiques' });
  optsBtn.innerHTML = `<i>${ICON_HOURGLASS}</i><span class="lbl">Pauses</span>`;
  optsBtn.addEventListener('click', () => togglePanel());
  // Dans le menu, avec les réglages (avant le son et le retour à l'écran titre).
  const toggles = document.querySelector('#toggles');
  toggles?.insertBefore(optsBtn, toggles.querySelector('.menu-sep + *'));
  hud.append(frame, btn, badge, panel);

  function loadPrefs() {
    const base = AUTO_DEFAULTS;
    try {
      // Anciennes clés (sans version) : on les efface, tout le monde repart en pause manuelle seule.
      for (const k of ['brumeval-pauses-auto-solo', 'brumeval-pauses-auto-ligne']) localStorage.removeItem(k);
      const raw = JSON.parse(localStorage.getItem(storeKey(solo)) ?? 'null');
      if (raw && typeof raw === 'object') return { ...base, ...raw };
    } catch { /* stockage indisponible */ }
    return { ...base };
  }
  function savePrefs() {
    try { localStorage.setItem(storeKey(solo), JSON.stringify(prefs)); } catch { /* ignoré */ }
  }

  function renderPanel() {
    const close = boutonFermer(() => togglePanel(false));
    const rows = AUTO.filter(([, , , soloOnly]) => solo || !soloOnly).map(([k, label, help]) => {
      const box = el('input', { type: 'checkbox', checked: !!prefs[k] });
      box.addEventListener('change', () => { prefs[k] = box.checked; savePrefs(); send({ t: 'autopause', prefs }); });
      return el('label', { className: 'po-row', title: help }, box, el('span', {}, el('b', { textContent: label }), el('small', { textContent: help })));
    });
    panel.replaceChildren(el('div', { className: 'po-page' },
      el('div', { className: 'po-head' }, el('b', { textContent: 'Pauses automatiques' }), close),
      el('div', { className: 'orn-rule', ariaHidden: 'true' }),
      el('p', { className: 'po-intro', textContent: solo
        ? 'Par défaut, la pause est manuelle (Espace ou bouton). Cochez les situations où le jeu doit se figer de lui-même.'
        : 'Par défaut, la pause est manuelle. En ligne, une pause automatique fige la partie pour tous les joueurs.' }),
      ...rows));
  }
  function togglePanel(open = panel.classList.contains('hidden')) {
    panel.classList.toggle('hidden', !open);
    optsBtn.classList.toggle('on', open);
    if (open) { onOpenPanel(); renderPanel(); }
  }

  function toggle() {
    if (!canPause && !paused) return log('Seuls le Sonneur et les MJ peuvent mettre la partie en pause.', 'warn');
    send({ t: 'pause', on: !paused });
  }

  // Applique l'état de pause reçu du serveur (null = la partie tourne).
  function apply(state) {
    const on = !!state;
    const changed = on !== !!paused || (on && (state.reason !== paused?.reason || state.by !== paused?.by));
    paused = state ?? null;
    if (!changed) return;
    document.body.classList.toggle('paused', on);
    badge.classList.toggle('hidden', !on);
    frame.classList.toggle('hidden', !on);
    btn.innerHTML = `${on ? ICON_PLAY : ICON_PAUSE}<span class="lbl">${on ? 'Reprendre' : 'Pause'}</span>`;
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Reprendre (Espace)' : 'Pause tactique (Espace)';
    if (on) {
      // Le badge reste court ; la raison détaillée est dans le journal (solo) ou le chat (en ligne), envoyée par le serveur.
      badge.textContent = state.reason ? 'Pause auto' : 'Pause';
      const why = state.reason ? `Pause automatique : ${REASONS[state.reason] ?? state.reason}${state.detail ? ` (${state.detail})` : ''}` : 'Pause';
      const who = !solo && state.by ? ` · par ${state.by}` : '';
      badge.title = `${why}${who} · ${touch ? 'touchez « Reprendre »' : 'Espace pour reprendre'}`;
    }
    scene()?.setFrozen?.(on);
  }

  // Barre d'Espace (écouteur à part : n'interfère pas avec les autres raccourcis).
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || !started) return;
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return;
    e.preventDefault();
    if (e.repeat) return;
    if (a && a !== document.body) a.blur(); // un bouton focalisé ne doit pas aussi recevoir l'Espace
    toggle();
  });

  btn.innerHTML = `${ICON_PAUSE}<span class="lbl">Pause</span>`;
  return {
    start(isSolo) {
      solo = !!isSolo; started = true;
      prefs = loadPrefs();
      send({ t: 'autopause', prefs });
    },
    // Sac ouvert ou fermé (le serveur ne réagit qu'en solo, si la pause « sac » est cochée).
    bagOpen(open) { if (started && solo) send({ t: 'bagopen', open: !!open }); },
    // Panneau des pauses automatiques, pour le registre des panneaux (client/panneaux.js).
    panelOpen: () => !panel.classList.contains('hidden'),
    closePanel: () => togglePanel(false),
    onPause(m) { apply(m.paused); },
    onState(m) {
      canPause = m.me?.canPause !== false;
      btn.classList.toggle('locked', !canPause);
      apply(m.paused ?? null);
    },
  };
}
