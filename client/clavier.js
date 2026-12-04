// Déplacement au clavier : ZQSD (AZERTY) / WASD (QWERTY) par position physique (event.code), et flèches.
// Les directions sont celles de l'ÉCRAN ; on les convertit en direction de grille pour la vue isométrique
// 2:1 (iso(x, y) = ((x − y)·32, (x + y)·16)) : haut = (−1, −1), droite = (+1, −1), bas = (+1, +1), gauche = (−1, +1).
// Sur écran tactile, un petit joystick virtuel (bas gauche) produit les mêmes 8 directions.
// Le serveur fait autorité : on ne lui envoie qu'un message { t: 'dir', x, y } à chaque changement
// de direction, qu'il applique à chaque tick avec les collisions ; { x: 0, y: 0 } arrête net.

const KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

// Champ de saisie (chat, formulaires du lobby…) : les lettres y sont du texte, pas des déplacements.
export function isTyping(el = document.activeElement) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image'].includes(el.type);
}

// Panneaux de l'interface en jeu : un contrôle qui y a le focus reçoit Tab et Entrée comme sur une page web.
const PANNEAUX = '#party, #sheet, #bag, #loot, #shop, #notes, #dialogue, #reading, #carte, #toggles, #death, #levelup, #pause-opts, [role="dialog"]';
const CONTROLE = 'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

// Tab et Entrée vont-ils à l'interface plutôt qu'au jeu (révéler, ouvrir le chat) ? Oui quand le focus est sur un
// contrôle atteint au clavier (:focus-visible), ou sur un contrôle d'un panneau ouvert (on vient d'y cliquer « Ranger »).
// Un bouton de la barre d'actions cliqué à la souris garde le focus sans le montrer : Entrée y ouvre toujours le chat.
export function toucheInterface(el = document.activeElement) {
  if (!el?.matches?.(CONTROLE)) return false; // <body>, le canvas du jeu : Tab révèle, Entrée ouvre le chat
  return el.matches(':focus-visible') || !!el.closest(PANNEAUX);
}

// Direction de grille (non normalisée, composantes entières) pour un ensemble de directions écran.
export function gridDir(held) {
  const sx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
  const sy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
  return { x: Math.sign(sx + sy), y: Math.sign(sy - sx) };
}

// opts : send(msg), enabled() → bool (partie lancée, pas de panneau modal…), onStart() au premier pas.
export function installKeyboardMove({ send, enabled, onStart }) {
  const down = new Map(); // code → direction écran, pour les touches enfoncées
  let stick = [];         // directions écran du joystick tactile
  let sent = { x: 0, y: 0 };

  const update = () => {
    const d = gridDir(new Set([...down.values(), ...stick]));
    if (d.x === sent.x && d.y === sent.y) return;
    if ((d.x || d.y) && !sent.x && !sent.y) onStart?.();
    sent = d;
    send({ t: 'dir', x: d.x, y: d.y });
  };
  // Tout relâcher (perte du focus, saisie de texte…) : arrêt net.
  const release = () => { down.clear(); stick = []; update(); };

  window.addEventListener('keydown', (e) => {
    const dir = KEYS[e.code];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTyping(e.target) || isTyping() || !enabled()) return;
    e.preventDefault(); // pas de défilement de la page par les flèches
    if (e.repeat && down.has(e.code)) return;
    down.set(e.code, dir);
    update();
  });
  window.addEventListener('keyup', (e) => {
    if (!down.delete(e.code)) return;
    update();
  });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  // Le focus passe dans un champ (Entrée ouvre le chat alors qu'une touche est tenue) : on s'arrête.
  document.addEventListener('focusin', (e) => { if (isTyping(e.target)) release(); });

  return {
    release,
    // Directions écran tenues par le joystick (tableau vide : relâché).
    setStick(dirs) { stick = enabled() ? dirs : []; update(); },
    // Un clic a repris la main (le serveur a oublié la direction) : le prochain changement de touche la renverra.
    forget() { sent = { x: 0, y: 0 }; },
  };
}

// Joystick virtuel : la poignée suit le doigt dans un cercle ; l'angle est arrondi à l'une des 8 directions écran.
const SECTORS = [['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up'], ['up'], ['up', 'right']];
export function installJoystick(root, onDirs) {
  const knob = root.querySelector('.knob');
  let id = null, last = '';
  const set = (dirs) => { const k = dirs.join(); if (k !== last) { last = k; onDirs(dirs); } };
  const move = (e) => {
    const r = root.getBoundingClientRect(), R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const n = Math.hypot(dx, dy), max = R * 0.6;
    if (n > max) { dx *= max / n; dy *= max / n; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    if (n < R * 0.25) return set([]); // zone morte au centre
    const a = Math.atan2(dy, dx);
    set(SECTORS[(Math.round(a / (Math.PI / 4)) + 8) % 8]);
  };
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null; knob.style.transform = ''; root.classList.remove('on');
    set([]);
  };
  root.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    id = e.pointerId; root.setPointerCapture(id); root.classList.add('on');
    e.preventDefault();
    move(e);
  });
  root.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  root.addEventListener('lostpointercapture', end);
}
