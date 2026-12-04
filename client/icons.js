// Icônes d'objets en SVG (vectorielles, nettes sur tous les écrans).
const svg = (body) => `<svg viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;

import { ITEMS } from '../shared/rules.js';

export const ICONS = {
  // La cendre, monnaie unique : un petit tas gris, deux braises encore vives.
  cendre: svg('<path d="M4 25c2-6 6-10 12-10s10 4 12 10z" fill="#4a4540"/><path d="M7 25c2-5 5-8 9-8s7 3 9 8z" fill="#7c766d"/><path d="M11 25c1.5-3.5 3-5 5-5s3.5 1.5 5 5z" fill="#a8a196"/><circle cx="13" cy="21.5" r="1.3" fill="#e0803a"/><circle cx="19.5" cy="22.5" r="1" fill="#f0b060"/><path d="M15 14c-1-2 0-4 1.5-5.5M18 13c.5-1.5 0-3-1-4" stroke="#8a847a" stroke-width="1" fill="none" stroke-linecap="round" opacity=".7"/>'),
  or: svg('<ellipse cx="16" cy="22" rx="10" ry="4" fill="#7a5a1e"/><ellipse cx="16" cy="19" rx="10" ry="4" fill="#c9a45c"/><ellipse cx="16" cy="15" rx="10" ry="4" fill="#7a5a1e"/><ellipse cx="16" cy="12" rx="10" ry="4" fill="#e3c27a"/><ellipse cx="16" cy="12" rx="5" ry="1.8" fill="none" stroke="#9a7a3a" stroke-width="1"/>'),
  potion_soins: svg('<rect x="13" y="3" width="6" height="5" rx="1" fill="#8a6a4a"/><path d="M12 8h8v4l5 7a7 7 0 0 1-6 10h-6a7 7 0 0 1-6-10l5-7z" fill="#3a2a2a" stroke="#d9d2c3" stroke-width="1.2"/><path d="M8.5 19h15a6 6 0 0 1-5 8.5h-5a6 6 0 0 1-5-8.5z" fill="#c0392b"/><circle cx="13" cy="21" r="1.4" fill="#f5b7a8"/>'),
  dent_loup: svg('<path d="M10 5c6 0 11 2 12 6-2 8-5 13-9 17-1-7-3-14-3-23z" fill="#e8e0c8" stroke="#8b8476" stroke-width="1.2"/><path d="M13 9c2 0 5 1 6 3" stroke="#b5ad98" stroke-width="1" fill="none"/>'),
  os_grave: svg('<g transform="rotate(-35 16 16)"><rect x="7" y="13.5" width="18" height="5" rx="2" fill="#d8d0b8"/><circle cx="7" cy="13" r="3" fill="#d8d0b8"/><circle cx="7" cy="19" r="3" fill="#d8d0b8"/><circle cx="25" cy="13" r="3" fill="#d8d0b8"/><circle cx="25" cy="19" r="3" fill="#d8d0b8"/><path d="M11 16h2M15 15v2M18 16h2" stroke="#7a3a5a" stroke-width="1.4"/></g>'),
  eclat_cloche: svg('<path d="M9 7l11-3 6 9-5 14-12-4-3-8z" fill="#8a6a34" stroke="#4a3416" stroke-width="1.2"/><path d="M11 9l8-2 4 6" fill="none" stroke="#d9b56a" stroke-width="1.2"/><path d="M12 15l7 2-2 6" fill="none" stroke="#5e4520" stroke-width="1"/>'),
  tablier_aubin: svg('<path d="M10 4h12v5l4 3-2 16H8L6 12l4-3z" fill="#6a4426" stroke="#2e1c0e" stroke-width="1.2"/><path d="M12 4c0 3 8 3 8 0" fill="none" stroke="#c9a45c" stroke-width="1"/><path d="M10 17h6v5h-6z" fill="#3a2614" stroke="#1e120a"/><circle cx="14" cy="19" r="1.6" fill="#2a1a10"/>'),
  lettre_regent: svg('<path d="M5 8h22v17H5z" fill="#d8c8a0" stroke="#6a5430" stroke-width="1.2"/><path d="M5 8l11 9 11-9" fill="none" stroke="#8a7450" stroke-width="1.2"/><circle cx="16" cy="17" r="3.4" fill="#9a2a22" stroke="#5a120e"/><path d="M14.6 16l2.8 2.2" stroke="#3a0a08" stroke-width="1"/>'),
  demi_denier: svg('<path d="M16 5a11 11 0 0 0 0 22z" fill="#b8bcc4" stroke="#5a5e66" stroke-width="1.2"/><path d="M16 9a7 7 0 0 0 0 14" fill="none" stroke="#8a8e96" stroke-width="1"/><path d="M12 14l2 4M11 18h3" stroke="#6a6e76" stroke-width="1"/>'),
  lettre_miroir: svg('<path d="M6 5h20v22H6z" fill="#d8c8a0" stroke="#6a5430" stroke-width="1.2"/><path d="M23 10H11M23 14H9M23 18H12M23 22H14" stroke="#6a5430" stroke-width="1.1"/><circle cx="10" cy="24" r="1.8" fill="#c9b47a"/>'),
  meche_cousue: svg('<path d="M10 25c2-6 0-12 4-18 3 5 1 11 5 17" fill="none" stroke="#7a5230" stroke-width="2.4" stroke-linecap="round"/><path d="M13 25c1-5 0-9 2-14" fill="none" stroke="#9a6a3e" stroke-width="1.4" stroke-linecap="round"/><path d="M9 21c4 1 8 1 12-1" stroke="#b8312a" stroke-width="1.6" stroke-linecap="round"/>'),
  carnet_anselme: svg('<path d="M7 5h15a3 3 0 0 1 3 3v19H10a3 3 0 0 1-3-3z" fill="#5a3a22" stroke="#2a1a0e" stroke-width="1.2"/><path d="M10 24h15v3H10a1.5 1.5 0 0 1 0-3z" fill="#d8c8a0"/><path d="M12 9h9M12 12h7" stroke="#c9a45c" stroke-width="1.2"/><rect x="18" y="4" width="3" height="9" fill="#8a2a22"/>'),
  chandelle: svg('<path d="M16 3c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z" fill="#f0b24a"/><path d="M16 6c1 1.5 1.4 2.2 1.4 3a1.4 1.4 0 0 1-2.8 0c0-.8.4-1.5 1.4-3z" fill="#fff0c0"/><path d="M16 12v2" stroke="#2a1a10" stroke-width="1"/><rect x="12" y="14" width="8" height="12" rx="1" fill="#e8dcb8" stroke="#8a7a58"/><path d="M14 15v6" stroke="#fff8e0" stroke-width="1" opacity=".6"/><ellipse cx="16" cy="27" rx="8" ry="2.4" fill="#6a5a44" stroke="#3a2e20"/>'),
  sel: svg('<path d="M10 11c0-3 3-4 6-4s6 1 6 4l3 13c0 3-4 4-9 4s-9-1-9-4z" fill="#b8a888" stroke="#5a4a34" stroke-width="1.2"/><path d="M11 10c2 2 8 2 10 0" fill="none" stroke="#5a4a34" stroke-width="1.6"/><path d="M14 7l2-3 2 3" fill="none" stroke="#7a6a50" stroke-width="1.2"/><g fill="#f4f0e6"><circle cx="13" cy="20" r="1"/><circle cx="17" cy="22" r="1"/><circle cx="20" cy="18" r="1"/><circle cx="15" cy="25" r=".8"/></g>'),
  pierre_aiguiser: svg('<path d="M5 20l17-12c2-1 5 0 5 3l-1 3L9 26c-2 1-4 0-4-2z" fill="#7a7468" stroke="#3a3630" stroke-width="1.2"/><path d="M8 21l15-10" stroke="#a8a294" stroke-width="1.2"/><path d="M11 23l13-9" stroke="#5a564c" stroke-width="1"/>'),
  clochette: svg('<path d="M16 3v4" stroke="#3a3630" stroke-width="2"/><circle cx="16" cy="3.5" r="2" fill="none" stroke="#3a3630" stroke-width="1.4"/><path d="M16 7c-5 0-7 4-7 9v4l-2 3h18l-2-3v-4c0-5-2-9-7-9z" fill="#5a5c62" stroke="#24262a" stroke-width="1.2"/><path d="M12 12c1-2 2-3 4-3" stroke="#9a9ca4" stroke-width="1.2" fill="none"/><circle cx="16" cy="26" r="2.4" fill="#3a3c40"/>'),
  pain_benit: svg('<path d="M5 19c0-6 5-10 11-10s11 4 11 10c0 3-3 5-11 5S5 22 5 19z" fill="#b8874a" stroke="#5a3a1a" stroke-width="1.2"/><path d="M8 17c2-4 5-6 8-6s6 2 8 6" fill="none" stroke="#d9b07a" stroke-width="1"/><path d="M16 12v8M12.5 16h7" stroke="#f0e2b8" stroke-width="1.6" stroke-linecap="round"/><path d="M9 21c2 .8 4 1 7 1" stroke="#8a6234" stroke-width=".9" fill="none"/>'),
  epee_longue: svg('<path d="M24 4l4 0 0 4-14 14-4-4z" fill="#b8bcc4" stroke="#6a6e76"/><path d="M8 18l6 6M7 21l4 4" stroke="#7a5a2e" stroke-width="3" stroke-linecap="round"/><circle cx="6" cy="26" r="2" fill="#c9a45c"/>'),
  masse: svg('<path d="M8 26l10-10" stroke="#6a4a2e" stroke-width="3" stroke-linecap="round"/><circle cx="21" cy="11" r="6" fill="#8a8e96" stroke="#55585e"/><path d="M21 3v3M21 16v3M13 11h3M26 11h3" stroke="#55585e" stroke-width="2"/>'),
  baton: svg('<path d="M7 27L25 5" stroke="#7a5a2e" stroke-width="3" stroke-linecap="round"/><circle cx="25" cy="5" r="3" fill="#7a8fd1"/>'),
  armure: svg('<path d="M9 6l4-2h6l4 2 4 5-3 3v13H8V14l-3-3z" fill="#6a6e76" stroke="#3a3d42"/><path d="M12 10h8M11 15h10M11 20h10" stroke="#8a8e96" stroke-width="1.5"/>'),
  robe: svg('<path d="M12 4h8l3 6-2 18H11L9 10z" fill="#3d4f9a" stroke="#22305f"/><path d="M16 6v20" stroke="#c9a45c" stroke-width="1"/>'),
  inconnu: svg('<rect x="7" y="7" width="18" height="18" rx="3" fill="#2a2a2e" stroke="#5a5a5e"/><text x="16" y="21" text-anchor="middle" font-size="12" fill="#8b8476">?</text>'),

  // --- Capacités (barre d'action) : repli des rendus de client/icones-actions.js ---
  arme: svg('<path d="M25 3h4v4L13 23l-4-4z" fill="#d6d9de" stroke="#5a5e66"/><path d="M26 4L12 18" stroke="#fff" stroke-opacity=".5"/><path d="M7 17l8 8" stroke="#c9a45c" stroke-width="2.6" stroke-linecap="round"/><path d="M8 24l-4 4" stroke="#6a4a2e" stroke-width="3" stroke-linecap="round"/><circle cx="4" cy="28" r="1.8" fill="#e3c27a"/>'),
  trait_de_feu: svg('<path d="M4 28L20 12" stroke="#ff8a3a" stroke-width="2" stroke-linecap="round" opacity=".55"/><path d="M14 18c0-6 6-9 6-14 3 3 9 7 8 14-1 6-6 9-10 9-3 0-4-3-4-9z" fill="#e2541e"/><path d="M18 21c0-4 3-5 4-9 2 2 4 5 3 8-1 3-3 5-5 5s-2-2-2-4z" fill="#ffc35a"/>'),
  flamme_sacree: svg('<g stroke="#f4e2a0" stroke-width="1.4" stroke-linecap="round" opacity=".8"><path d="M16 2v4M5 8l3 3M27 8l-3 3M3 18h4M25 18h4"/></g><path d="M16 8c3 4 8 7 8 13a8 8 0 0 1-16 0c0-6 5-8 8-13z" fill="#e8c560"/><path d="M16 15c2 3 4 4 4 7a4 4 0 0 1-8 0c0-3 2-4 4-7z" fill="#fff4cc"/>'),
  projectile_magique: svg('<g fill="#9fb4ff" stroke="#3a4a9a" stroke-width=".8"><path d="M6 8l9 3-9 3 2-3z"/><path d="M11 15l11 3-11 3 2-3z"/><path d="M7 22l9 3-9 3 2-3z"/></g><circle cx="16" cy="11" r="2" fill="#e8eeff"/><circle cx="23" cy="18" r="2.4" fill="#e8eeff"/><circle cx="17" cy="25" r="2" fill="#e8eeff"/>'),
  soins: svg('<circle cx="16" cy="16" r="12" fill="#e8d48a" opacity=".22"/><path d="M13 5h6v8h8v6h-8v8h-6v-8H5v-6h8z" fill="#f0e2a8" stroke="#8a6a2a" stroke-width="1.2"/>'),
  second_souffle: svg('<path d="M16 28C7 21 4 16 4 11a6 6 0 0 1 12-2 6 6 0 0 1 12 2c0 5-3 10-12 17z" fill="#b8312a" stroke="#5a1410" stroke-width="1.2"/><path d="M8 14c4-2 8 2 13-1M10 19c4-1 6 1 10-1" stroke="#f6dccc" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
  fougue: svg('<path d="M18 2L7 18h7l-3 12 14-18h-8z" fill="#f0b24a" stroke="#7a4a10" stroke-width="1.2" stroke-linejoin="round"/><path d="M16 6l-6 10" stroke="#fff3c8" stroke-width="1.2" opacity=".7"/>'),
  arc_court: svg('<path d="M9 3c12 3 17 13 13 26" fill="none" stroke="#8a5a2e" stroke-width="2.6" stroke-linecap="round"/><path d="M9 3l13 26" stroke="#d9d2c3" stroke-width=".9"/><path d="M8 3.5l3-1M21 29l3-1" stroke="#c9a45c" stroke-width="2" stroke-linecap="round"/>'),
  arbalete_legere: svg('<path d="M15 6v22" stroke="#6a4a2e" stroke-width="3.2" stroke-linecap="round"/><path d="M4 11c5-5 17-5 22 0" fill="none" stroke="#8a8e96" stroke-width="2.4" stroke-linecap="round"/><path d="M4 11l11 4 11-4" fill="none" stroke="#d9d2c3" stroke-width=".9"/><path d="M15 3l-2 4h4z" fill="#c8ccd2"/><rect x="13" y="20" width="4" height="3" fill="#3a2614"/>'),
  tir_arc: svg('<path d="M6 4c10 2 15 11 12 23" fill="none" stroke="#8a5a2e" stroke-width="2.4" stroke-linecap="round"/><path d="M6 4l12 23" stroke="#d9d2c3" stroke-width=".8"/><path d="M8 20L27 7" stroke="#6a4a2e" stroke-width="1.6"/><path d="M27 7l-5 1 2 2z" fill="#d6d9de"/><path d="M8 20l-3 0 1 2zM8 20l0 3 2-1z" fill="#e8e0c8"/>'),
  tir_arbalete: svg('<path d="M12 8v20" stroke="#6a4a2e" stroke-width="3" stroke-linecap="round"/><path d="M3 12c4-4 14-4 18 0" fill="none" stroke="#8a8e96" stroke-width="2.2" stroke-linecap="round"/><path d="M12 13L28 4" stroke="#3a3a3a" stroke-width="1.8"/><path d="M28 4l-5 .5 1.6 2.4z" fill="#d6d9de"/>'),
  mains_brulantes: svg('<path d="M4 26l8-4 0 6z" fill="#d8b89a" stroke="#6a4a2e" stroke-width=".8"/><path d="M10 24C16 12 22 8 30 4c-2 7-4 16-8 22-4 4-9 2-12-2z" fill="#e2541e" opacity=".9"/><path d="M13 23c4-7 8-10 13-13-1 5-3 10-6 13-2 2-5 2-7 0z" fill="#ffc35a"/>'),
  fracassement: svg('<circle cx="16" cy="16" r="13" fill="none" stroke="#bcd4ff" stroke-width="1.4" opacity=".6"/><circle cx="16" cy="16" r="8.5" fill="none" stroke="#dfe9ff" stroke-width="1.8" opacity=".85"/><path d="M16 9l-2 5 4 1-3 6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),

  // --- Équipement (shared/equipement.js) ---
  arc_long: svg('<path d="M11 1c12 4 16 17 10 30" fill="none" stroke="#6a4424" stroke-width="2.6" stroke-linecap="round"/><path d="M11 1L21 31" stroke="#d9d2c3" stroke-width=".9"/><path d="M14 13l3 1" stroke="#c9a45c" stroke-width="2"/>'),
  dague: svg('<path d="M24 4l3 1-1 3-11 11-3-3z" fill="#c8ccd4" stroke="#5a5e66"/><path d="M10 17l5 5" stroke="#c9a45c" stroke-width="2.4" stroke-linecap="round"/><path d="M11 21l-5 5" stroke="#5a3a1e" stroke-width="3" stroke-linecap="round"/><circle cx="5.5" cy="26.5" r="1.8" fill="#c9a45c"/>'),
  rapiere: svg('<path d="M27 3l2 2-16 16-2-2z" fill="#d6d9de" stroke="#6a6e76" stroke-width=".8"/><path d="M8 17c0 4 3 7 7 7" fill="none" stroke="#c9a45c" stroke-width="1.6"/><path d="M9 16l7 7" stroke="#c9a45c" stroke-width="2"/><path d="M11 21l-5 5" stroke="#4a2e1a" stroke-width="2.8" stroke-linecap="round"/>'),
  hache: svg('<path d="M9 29L22 5" stroke="#6a4a2e" stroke-width="2.8" stroke-linecap="round"/><path d="M17 6c4-4 11-3 12 1-1 5-5 8-9 7z" fill="#9aa0aa" stroke="#4a4e56" stroke-width="1"/><path d="M19 7c3-2 7-2 8 1" fill="none" stroke="#dde2ea" stroke-width="1"/>'),
  marteau: svg('<path d="M8 29L20 9" stroke="#6a4a2e" stroke-width="2.8" stroke-linecap="round"/><path d="M13 6l12 7-3 4-12-7z" fill="#8a8e96" stroke="#45484e" stroke-width="1"/><path d="M25 13l4 5-3 1z" fill="#6a6e76"/>'),
  armure_cuir: svg('<path d="M9 6l4-2h6l4 2 4 5-3 3v13H8V14l-3-3z" fill="#7a4e28" stroke="#3a2210"/><path d="M12 10h8M11 16h10M11 22h10" stroke="#a87444" stroke-width="1.2"/><path d="M16 5v22" stroke="#4a2c14" stroke-width="1"/>'),
  cuir_cloute: svg('<path d="M9 6l4-2h6l4 2 4 5-3 3v13H8V14l-3-3z" fill="#6a4222" stroke="#2e1a0a"/><g fill="#c8ccd4"><circle cx="12" cy="11" r="1"/><circle cx="16" cy="11" r="1"/><circle cx="20" cy="11" r="1"/><circle cx="12" cy="16" r="1"/><circle cx="16" cy="16" r="1"/><circle cx="20" cy="16" r="1"/><circle cx="12" cy="21" r="1"/><circle cx="16" cy="21" r="1"/><circle cx="20" cy="21" r="1"/></g>'),
  chemise_mailles: svg('<path d="M9 6l4-2h6l4 2 4 5-3 3v9H8v-9l-3-3z" fill="#7a7e86" stroke="#3a3d42"/><path d="M9 11h14M9 14h14M9 17h14M9 20h14" stroke="#a8acb4" stroke-width=".9" stroke-dasharray="1.2 1"/>'),
  cotte_mailles: svg('<path d="M9 6l4-2h6l4 2 4 5-3 3v14H8V14l-3-3z" fill="#6a6e76" stroke="#2e3034"/><path d="M9 10h14M9 13h14M9 16h14M9 19h14M9 22h14M9 25h14" stroke="#a8acb4" stroke-width=".9" stroke-dasharray="1.2 1"/><path d="M8 14l-3-3M24 14l3-3" stroke="#3a3d42"/>'),
  bouclier: svg('<path d="M16 3l10 4v8c0 7-4 12-10 14C10 27 6 22 6 15V7z" fill="#7a4a24" stroke="#2a1608" stroke-width="1.2"/><path d="M16 5.5l8 3.2V15c0 5.6-3.2 9.6-8 11.4z" fill="#9a6a34"/><path d="M16 3v26M6 13h20" stroke="#c9a45c" stroke-width="1.6"/><circle cx="16" cy="13" r="2.4" fill="#e0c070" stroke="#5a3a10" stroke-width=".8"/>'),
  chaperon: svg('<path d="M8 20c0-9 4-15 9-15 5 0 8 6 8 13l-3 3H11z" fill="#7a2a20" stroke="#3a100a"/><path d="M12 19c0-5 2-8 5-8s5 3 5 8" fill="#1a0e0a"/><path d="M24 18c3 4 4 8 2 11" fill="none" stroke="#7a2a20" stroke-width="2.4" stroke-linecap="round"/>'),
  chapelet: svg('<g fill="#b8874a" stroke="#5a3a1a" stroke-width=".6"><circle cx="16" cy="5" r="2"/><circle cx="10" cy="7" r="2"/><circle cx="22" cy="7" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="25" cy="12" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="23" cy="17" r="2"/></g><path d="M16 20v9M13 23h6" stroke="#8a6a34" stroke-width="2"/>'),
  cape: svg('<path d="M11 4h10l2 3 4 21-11-3-11 3 4-21z" fill="#4a3a2a" stroke="#1e160e"/><path d="M11 4c1 3 9 3 10 0" fill="none" stroke="#c9a45c" stroke-width="1.2"/><path d="M14 9l-3 16M18 9l3 16" stroke="#3a2c1e" stroke-width="1"/>'),
  gants_cuir: svg('<path d="M8 28V15l-2-5 2-1 3 4V5h2v8V4h2v9V5h2v9l1-6h2l-1 10-2 10z" fill="#8a5a30" stroke="#3a2210" stroke-width="1"/><path d="M8 24h11" stroke="#c9a45c" stroke-width="1.4"/>'),
  anneau_fer: svg('<ellipse cx="16" cy="18" rx="9" ry="8" fill="none" stroke="#5a5e66" stroke-width="3.4"/><ellipse cx="16" cy="18" rx="9" ry="8" fill="none" stroke="#9aa0aa" stroke-width="1.2"/><path d="M13 9l3-4 3 4z" fill="#3a3d42"/>'),
  ceinture: svg('<path d="M2 13h28v6H2z" fill="#6a4226" stroke="#2e1a0a"/><rect x="12" y="11" width="8" height="10" rx="1" fill="none" stroke="#d9b56a" stroke-width="1.8"/><path d="M16 12v8" stroke="#d9b56a" stroke-width="1.2"/>'),
  bottes: svg('<path d="M6 4h7v16l7 2c3 1 4 3 4 6H6z" fill="#5a3a22" stroke="#2a180a"/><path d="M6 8h7" stroke="#8a5a30" stroke-width="1.6"/><path d="M6 26h18" stroke="#1a0e06" stroke-width="2"/>'),
  mains_nues: svg('<path d="M9 28V16l-2-5 2-1 3 4V6h2v8V5h2v9V6h2v9l1-6h2l-1 10-3 9z" fill="#d8b89a" stroke="#6a4a2e" stroke-width="1"/>'),
};
ICONS.potion = ICONS.potion_soins;
// Pièces peu communes (+1, shared/rules.js) : l'icône de leur modèle (le cadre de rareté les distingue).
for (const [id, it] of Object.entries(ITEMS)) if (it.base && ICONS[it.base] && !ICONS[id]) ICONS[id] = ICONS[it.base];
// Fiole de cendre (shared/rules.js, FIOLES_DEPART) : verre fumé, bouchon de cire, cendre grise.
ICONS.fiole = svg('<rect x="13" y="3" width="6" height="4" rx="1" fill="#7a2a1a"/><path d="M13 7h6v6l4 6a7 7 0 0 1-6 9h-2a7 7 0 0 1-6-9l4-6z" fill="#2a2622" stroke="#cfc7b6" stroke-width="1.2"/><path d="M9.6 19h12.8a6 6 0 0 1-5 8h-2.8a6 6 0 0 1-5-8z" fill="#8a847a"/><circle cx="13" cy="22" r="0.9" fill="#d8d2c6"/><circle cx="17" cy="24" r="0.7" fill="#d8d2c6"/><circle cx="19" cy="21" r="0.6" fill="#d8d2c6"/>');

// Silhouettes pâles des emplacements vides du mannequin (client/ui-sac.js).
export const SLOT_ICONS = {
  tete: ICONS.chaperon, cou: ICONS.chapelet, torse: ICONS.armure, cape: ICONS.cape, mains: ICONS.gants_cuir,
  anneau1: ICONS.anneau_fer, anneau2: ICONS.anneau_fer, ceinture: ICONS.ceinture, bottes: ICONS.bottes,
  main: ICONS.epee_longue, secondaire: ICONS.bouclier, distance: ICONS.arc_court,
};

export const icon = (id) => ICONS[id] ?? ICONS.inconnu;

// --- Icônes de l'interface (trait, couleur héritée) ---
const ui = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const UI_ICONS = {
  menu: ui('<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="4" cy="6" r=".6" fill="currentColor"/>'),
  sac: ui('<path d="M8 7c0-3 8-3 8 0"/><path d="M5 9h14l-1.5 11h-11z"/><path d="M9 13h6"/>'),
  fiche: ui('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><circle cx="12" cy="11" r="2.2"/><path d="M8.5 18c.6-2.4 6.4-2.4 7 0"/>'),
  fragments: ui('<path d="M5 4h10l4 4-2 12H7z"/><path d="M9 9h6M9 12h5M9 15h3"/><path d="M19 2l-6 9"/>'),
  quetes: ui('<path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 18a2 2 0 0 1 2-2h11"/><path d="M10 8h6M10 11h4"/><circle cx="16" cy="18.5" r="2.2" fill="currentColor" stroke="none"/>'),
  journal: ui('<path d="M3 5c3-1 6-1 9 1v14c-3-2-6-2-9-1z"/><path d="M21 5c-3-1-6-1-9 1v14c3-2 6-2 9-1z"/>'),
  chat: ui('<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>'),
  son: ui('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  partie: ui('<circle cx="8.5" cy="8" r="2.6"/><circle cx="16.2" cy="9" r="2.2"/><path d="M3.5 19c.6-4.2 9.4-4.2 10 0"/><path d="M14.2 14.4c2.9-.7 6 .7 6.4 4.1"/>'),
  oeil: ui('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  carte: ui('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  titre: ui('<path d="M14 4H6v16h8"/><path d="M10 12h10M17 9l3 3-3 3"/>'),
  repos: ui('<path d="M12 3c-3 4-5 6-5 9a5 5 0 0 0 10 0c0-3-2-5-5-9z"/><path d="M12 12c-1 1.5-2 2.3-2 3.5a2 2 0 0 0 4 0c0-1.2-1-2-2-3.5z"/>'),
};
export const uiIcon = (id) => UI_ICONS[id] ?? '';
