// Son hors du monde : musique de l'écran titre et bruitages d'interface (client/audio.js, méthode `ui`).
// Tout passe par des écouteurs délégués : le reste de l'interface n'a pas à savoir qu'elle sonne.

// Clic : le premier sélecteur qui correspond donne le son (ordre du plus précis au plus général).
const CLICKS = [
  ['.dlg-topics button', 'replique'],
  ['#loot [data-take], #loot .take-all', 'prendre'],
  ['#loot [data-put]', 'deposer'],
  ['#hotbar .slot, .bar-menu button', 'emplacement'],
  ['.tabs button, .notes-tab', 'onglet'],
  ['#create-form .choice, .pp-thumb, .pp-arrow', 'choix'],
  ['#create-form button[type=submit]', null], // le son solennel ne vient qu'une fois la création acceptée
  ['#lobby button, #lobby .save-card, #toggles button, #menu-btn, #title-sound', 'clic'], // « Fermer » : son du panneau
];
// Survol (souris seulement) : boutons de l'accueil et du menu, répliques des dialogues.
const HOVER = '#lobby button:not(:disabled), #lobby .save-card, #toggles button, #menu-btn, #title-sound, .dlg-topics button:not(:disabled)';
// Panneaux dont l'ouverture et la fermeture sonnent : [sélecteur, classe qui les montre ou les cache, son à l'ouverture].
// La carte (#carte ou #map) est prise en compte dès qu'elle existe.
const PANELS = [
  ['#sheet, #bag, #notes, #loot, #carte, #map, #pause-opts', 'hidden', 'ouvrir'],
  ['#reading', 'hidden', 'parchemin'],
  ['#log', 'open', 'ouvrir'],
];

export function installUiSounds(audio) {
  addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    for (const [sel, name] of CLICKS) {
      if (!t.closest(sel)) continue;
      if (name) audio.ui(name);
      return;
    }
  }, true); // en capture : certains boutons sont redessinés par leur propre clic (choix de classe…)

  // Survol : à la souris seulement (un doigt sur un écran tactile ne « survole » pas).
  let last = null; // l'élément survolé : on ne rejoue pas en passant d'une partie du bouton à l'autre
  addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target instanceof Element ? e.target.closest(HOVER) : null;
    if (b !== last && b) audio.ui('survol');
    last = b;
  }, true);

  // Ouverture et fermeture des panneaux : on regarde leurs classes changer.
  const shown = (el, cls) => (cls === 'hidden' ? !el.classList.contains('hidden') : el.classList.contains(cls));
  const hud = document.querySelector('#hud') ?? document.body;
  new MutationObserver((list) => {
    let open = null, close = false;
    for (const m of list) {
      const el = m.target;
      for (const [sel, cls, sound] of PANELS) {
        if (!el.matches(sel)) continue;
        const was = cls === 'hidden' ? !(m.oldValue ?? '').split(/\s+/).includes('hidden') : (m.oldValue ?? '').split(/\s+/).includes(cls);
        const now = shown(el, cls);
        if (now && !was) open = open === 'parchemin' ? open : sound;
        else if (!now && was) close = true;
      }
    }
    if (open) audio.ui(open); // un panneau en remplace un autre : seulement le son d'ouverture
    else if (close) audio.ui('fermer');
  }).observe(hud, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
}

// Musique de l'écran titre : le navigateur interdit le son avant un geste, elle démarre donc au premier clic ou à la
// première touche tant que l'écran titre est affiché ; l'entrée en jeu l'enchaîne en fondu sur la musique du monde.
// Le thème (synthétisé hors ligne) se calcule dès maintenant, sans attendre ce geste.
export function installTitleMusic(audio, onTitle) {
  if (onTitle()) audio.prepare('titre');
  const start = () => {
    if (!onTitle()) return;
    audio.unlock();
    audio.play('titre');
    removeEventListener('pointerdown', start, true);
    removeEventListener('keydown', start, true);
  };
  addEventListener('pointerdown', start, true);
  addEventListener('keydown', start, true);
}
