// Icônes d'objets en SVG (vectorielles, nettes sur tous les écrans).
const svg = (body) => `<svg viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  or: svg('<ellipse cx="16" cy="22" rx="10" ry="4" fill="#7a5a1e"/><ellipse cx="16" cy="19" rx="10" ry="4" fill="#c9a45c"/><ellipse cx="16" cy="15" rx="10" ry="4" fill="#7a5a1e"/><ellipse cx="16" cy="12" rx="10" ry="4" fill="#e3c27a"/><ellipse cx="16" cy="12" rx="5" ry="1.8" fill="none" stroke="#9a7a3a" stroke-width="1"/>'),
  potion_soins: svg('<rect x="13" y="3" width="6" height="5" rx="1" fill="#8a6a4a"/><path d="M12 8h8v4l5 7a7 7 0 0 1-6 10h-6a7 7 0 0 1-6-10l5-7z" fill="#3a2a2a" stroke="#d9d2c3" stroke-width="1.2"/><path d="M8.5 19h15a6 6 0 0 1-5 8.5h-5a6 6 0 0 1-5-8.5z" fill="#c0392b"/><circle cx="13" cy="21" r="1.4" fill="#f5b7a8"/>'),
  dent_loup: svg('<path d="M10 5c6 0 11 2 12 6-2 8-5 13-9 17-1-7-3-14-3-23z" fill="#e8e0c8" stroke="#8b8476" stroke-width="1.2"/><path d="M13 9c2 0 5 1 6 3" stroke="#b5ad98" stroke-width="1" fill="none"/>'),
  os_grave: svg('<g transform="rotate(-35 16 16)"><rect x="7" y="13.5" width="18" height="5" rx="2" fill="#d8d0b8"/><circle cx="7" cy="13" r="3" fill="#d8d0b8"/><circle cx="7" cy="19" r="3" fill="#d8d0b8"/><circle cx="25" cy="13" r="3" fill="#d8d0b8"/><circle cx="25" cy="19" r="3" fill="#d8d0b8"/><path d="M11 16h2M15 15v2M18 16h2" stroke="#7a3a5a" stroke-width="1.4"/></g>'),
  epee_longue: svg('<path d="M24 4l4 0 0 4-14 14-4-4z" fill="#b8bcc4" stroke="#6a6e76"/><path d="M8 18l6 6M7 21l4 4" stroke="#7a5a2e" stroke-width="3" stroke-linecap="round"/><circle cx="6" cy="26" r="2" fill="#c9a45c"/>'),
  masse: svg('<path d="M8 26l10-10" stroke="#6a4a2e" stroke-width="3" stroke-linecap="round"/><circle cx="21" cy="11" r="6" fill="#8a8e96" stroke="#55585e"/><path d="M21 3v3M21 16v3M13 11h3M26 11h3" stroke="#55585e" stroke-width="2"/>'),
  baton: svg('<path d="M7 27L25 5" stroke="#7a5a2e" stroke-width="3" stroke-linecap="round"/><circle cx="25" cy="5" r="3" fill="#7a8fd1"/>'),
  armure: svg('<path d="M9 6l4-2h6l4 2 4 5-3 3v13H8V14l-3-3z" fill="#6a6e76" stroke="#3a3d42"/><path d="M12 10h8M11 15h10M11 20h10" stroke="#8a8e96" stroke-width="1.5"/>'),
  robe: svg('<path d="M12 4h8l3 6-2 18H11L9 10z" fill="#3d4f9a" stroke="#22305f"/><path d="M16 6v20" stroke="#c9a45c" stroke-width="1"/>'),
  inconnu: svg('<rect x="7" y="7" width="18" height="18" rx="3" fill="#2a2a2e" stroke="#5a5a5e"/><text x="16" y="21" text-anchor="middle" font-size="12" fill="#8b8476">?</text>'),
};

export const icon = (id) => ICONS[id] ?? ICONS.inconnu;
