// Curseurs du jeu, façon Baldur's Gate, aux couleurs de l'interface (or et rouge) : un gantelet d'armure par défaut,
// et un curseur selon ce que l'on survole dans la scène (épée, bulle, bourse, parchemin, porte).
// Dessinés en SVG, convertis en PNG 32 × 32 au démarrage (l'image d'un curseur doit rester petite, et le PNG passe partout).
// Les variables CSS --cur-* et la classe « curseurs » sur <html> les appliquent (client/style.css).

const OR = `<linearGradient id="or" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c2"/><stop offset=".35" stop-color="#e3c27a"/><stop offset=".7" stop-color="#b98a35"/><stop offset="1" stop-color="#6e4f18"/></linearGradient>`;
const ROUGE = `<linearGradient id="rouge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8322a"/><stop offset="1" stop-color="#5e140e"/></linearGradient>`;
const ACIER = `<linearGradient id="acier" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f4f8"/><stop offset=".5" stop-color="#b8bcc4"/><stop offset="1" stop-color="#5a5e66"/></linearGradient>`;
const TRAIT = 'stroke="#2a1a08" stroke-width="1.1" stroke-linejoin="round"';
const svg = (body, glow = false) => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><defs>${OR}${ROUGE}${ACIER}`
  + `<filter id="lueur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1" result="b"/><feFlood flood-color="#ffd77a" flood-opacity=".85"/><feComposite in2="b" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
  + `<g ${glow ? 'filter="url(#lueur)"' : ''}>${body}</g></svg>`;

// Gantelet d'armure vu du dos, index tendu, les autres doigts repliés, manchette de cuir rouge.
// Dessiné droit dans une case de 32, puis incliné de 30° vers la gauche : le bout de l'index tombe en (6, 6).
const GANTELET = `
  <g transform="translate(16 16) rotate(-30) scale(.86) translate(-16 -16)">
    <path d="M10 17.5c-3.2-.4-5.8-2-6.6-4.4-.5-1.5.6-2.6 2-2.2l5.2 1.6z" fill="url(#or)" ${TRAIT}/>
    <path d="M5.6 12.6l3.6 1.1" stroke="#6e4f18" stroke-width=".9"/>
    <path d="M9 16V3.5a3 3 0 0 1 6 0V16z" fill="url(#or)" ${TRAIT}/>
    <path d="M9.2 6.6h5.6M9.2 10.8h5.6" stroke="#6e4f18" stroke-width="1"/>
    <path d="M10.4 2.6c.8-1 2.4-1 3.2 0" stroke="#fff1c2" stroke-width=".9" fill="none"/>
    <circle cx="17.4" cy="13.2" r="2.7" fill="url(#or)" ${TRAIT}/>
    <circle cx="21.4" cy="13.6" r="2.6" fill="url(#or)" ${TRAIT}/>
    <circle cx="25" cy="14.6" r="2.4" fill="url(#or)" ${TRAIT}/>
    <path d="M8.4 15.4h18.4l.4 6.6-4.2 4.4H11.6l-3.6-4.6z" fill="url(#or)" ${TRAIT}/>
    <path d="M10.6 18.4h14.4" stroke="#fff1c2" stroke-width="1" opacity=".75"/>
    <path d="M12 22.6h11" stroke="#6e4f18" stroke-width=".9"/>
    <circle cx="17.6" cy="20.6" r="1.6" fill="url(#rouge)" stroke="#2a1a08" stroke-width=".7"/>
    <path d="M10.6 26h13.2l1.8 6.4H8.8z" fill="url(#rouge)" ${TRAIT}/>
    <path d="M10.2 28.2h14.4M9.6 30.6h15.6" stroke="#e3c27a" stroke-width=".8"/>
  </g>`;

// Épée (attaquer) : lame d'acier, garde et pommeau dorés, pointe en haut à gauche (2, 2).
const EPEE = `
  <path d="M2 2l3.6 1 15 15-2.6 2.6-15-15z" fill="url(#acier)" ${TRAIT}/>
  <path d="M3.4 3.4l15.6 15.6" stroke="#ffffff" stroke-width=".7" opacity=".7"/>
  <path d="M15.4 22.4l7-7 2.2 2.2-7 7z" fill="url(#or)" ${TRAIT}/>
  <path d="M21.4 21.4l4.6 4.6" stroke="url(#rouge)" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M21.4 21.4l4.6 4.6" stroke="#2a1a08" stroke-width="4.6" stroke-linecap="round" opacity=".35"/>
  <circle cx="27.6" cy="27.6" r="2.4" fill="url(#or)" ${TRAIT}/>`;

// Bulle (parler) : parchemin doré à liseré rouge.
const BULLE = `
  <path d="M4 5.5C4 3.6 5.6 2 7.5 2h17C26.4 2 28 3.6 28 5.5v11c0 1.9-1.6 3.5-3.5 3.5H13l-6.5 6v-6h-1A2.5 2.5 0 0 1 3 17.5z" fill="url(#or)" ${TRAIT}/>
  <path d="M8.5 8h15M8.5 11.5h12M8.5 15h9" stroke="#7a1e14" stroke-width="1.4" stroke-linecap="round"/>`;

// Bourse (fouiller une dépouille) : cuir rouge, cordon et pièces dorés.
const BOURSE = `
  <path d="M11 7c-1.6-2.4-.6-4.6 1.4-4.6 1.2 0 2 .8 3.6.8s2.4-.8 3.6-.8c2 0 3 2.2 1.4 4.6z" fill="url(#rouge)" ${TRAIT}/>
  <path d="M11.2 7.4h9.6c4.8 3.6 7.2 8.6 7.2 13.2 0 5-4.4 8.4-12 8.4S4 25.6 4 20.6c0-4.6 2.4-9.6 7.2-13.2z" fill="url(#rouge)" ${TRAIT}/>
  <path d="M10.6 8.2c3.4 1 7.4 1 10.8 0" stroke="url(#or)" stroke-width="1.8" fill="none"/>
  <circle cx="22.5" cy="24" r="4" fill="url(#or)" ${TRAIT}/><circle cx="22.5" cy="24" r="2" fill="none" stroke="#6e4f18" stroke-width=".8"/>`;

// Parchemin (lire un écrit).
const PARCHEMIN = `
  <path d="M7 4h16a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V7" fill="#ead9ae" ${TRAIT}/>
  <rect x="3" y="3" width="6" height="5" rx="2.5" fill="url(#or)" ${TRAIT}/>
  <rect x="22" y="25" width="7" height="5" rx="2.5" fill="url(#or)" ${TRAIT}/>
  <path d="M10.5 10.5h11M10.5 14h11M10.5 17.5h8M10.5 21h10" stroke="#7a1e14" stroke-width="1.3" stroke-linecap="round"/>`;

// Porte (entrer, sortir) : arche dorée, vantaux rouges.
const PORTE = `
  <path d="M5 30V13C5 6.4 9.9 2 16 2s11 4.4 11 11v17z" fill="url(#or)" ${TRAIT}/>
  <path d="M8.4 30V13.4c0-4.6 3.4-7.8 7.6-7.8s7.6 3.2 7.6 7.8V30z" fill="url(#rouge)" ${TRAIT}/>
  <path d="M16 5.8V30" stroke="#2a1a08" stroke-width="1"/>
  <circle cx="13.8" cy="19" r="1.2" fill="url(#or)"/><circle cx="18.2" cy="19" r="1.2" fill="url(#or)"/>`;

// Nom → [dessin, lueur ?, point chaud x, y, repli CSS].
export const CURSORS = {
  defaut: [GANTELET, false, 6, 6, 'default'],
  main: [GANTELET, true, 6, 6, 'pointer'], // quelque chose de cliquable (bouton, objet, allié…)
  attaque: [EPEE, false, 2, 2, 'crosshair'],
  parler: [BULLE, false, 6, 25, 'pointer'],
  fouiller: [BOURSE, false, 16, 18, 'pointer'],
  lire: [PARCHEMIN, false, 16, 16, 'pointer'],
  porte: [PORTE, false, 16, 18, 'pointer'],
};

// Curseur de la scène selon ce que l'on survole (client/scene.js, onHover).
export const sceneCursor = (kind) => ({ monster: 'attaque', npc: 'parler', loot: 'fouiller', lore: 'lire', door: 'porte', player: 'main' }[kind] ?? 'main');

export const cursorSvg = (name) => { const c = CURSORS[name]; return c ? svg(c[0], c[1]) : null; };

// SVG → PNG (data URL), sans attendre le réseau. Résout null si le navigateur ne sait pas faire.
function toPng(markup, size = 32) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = size; cv.height = size;
        cv.getContext('2d').drawImage(img, 0, 0, size, size);
        resolve(cv.toDataURL('image/png'));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}

// Installe les curseurs (sur ordinateur : un écran tactile n'a pas de curseur). Sans effet en cas d'échec.
export async function installCursors(root = document.documentElement) {
  if (matchMedia?.('(hover: none)').matches) return false;
  const entries = await Promise.all(Object.entries(CURSORS).map(async ([name, [, , x, y, fallback]]) => [name, await toPng(cursorSvg(name)), x, y, fallback]));
  if (entries.some(([, png]) => !png)) return false;
  for (const [name, png, x, y, fallback] of entries) root.style.setProperty(`--cur-${name}`, `url("${png}") ${x} ${y}, ${fallback}`);
  root.classList.add('curseurs');
  return true;
}
