// Carte de zone (touche L, solo), à la manière de Baldur's Gate : le monde vu d'en haut, dessiné case par case sur
// un parchemin, dans le même sens que la scène (le losange isométrique). Seul ce qui a été vu est dessiné ; on y voit
// le personnage, les lieux découverts, les écrits lus et les PNJ connus à leur poste de jour. Un clic (sans glisser)
// envoie le personnage à cet endroit : le chemin suivi s'y trace en pointillés d'encre jusqu'à un fanion. Glisser
// déplace la carte, la molette ou les boutons + et − la grossissent.
// Notes punaisées (shared/notes-carte.js) : la punaise des outils, un clic droit ou un appui long posent une note ;
// toucher ou cliquer une punaise l'ouvre (S'y rendre, Modifier, Supprimer). Elles ne s'affichent que sur la carte.
import { T } from '../shared/map.js';
import { isSeen } from '../shared/brouillard.js';
import { mapMarkers } from '../shared/carte.js';
import { NOTE_MAX, ajouterNote, modifierNote, noteSous, supprimerNote } from '../shared/notes-carte.js';
import { boutonFermer } from './ui-fermer.js';

const S = 4; // pixels par case dans l'image du terrain (agrandie ensuite, lissée)
// Couleurs d'encre et de lavis par type de case.
const COLORS = {
  [T.GRASS]: '#a7a46a', [T.PATH]: '#d8bf86', [T.WATER]: '#5d7a82', [T.TREE]: '#68723f', [T.FLOOR]: '#b9a888',
  [T.WALL]: '#4a3a2a', [T.DEAD]: '#8e8370', [T.TEMPLE]: '#7a4a34', [T.GRAVE]: '#7a7262', [T.DIRT]: '#b49b6b',
  [T.HOUSE]: '#8a4a32', [T.TAVERN]: '#8a4a32', [T.FORGE]: '#8a4a32', [T.WELL]: '#4d6a74', [T.BWALL]: '#5a2a1a',
  [T.BFLOOR]: '#9c5c3c', [T.DOOR]: '#e0c890', [T.FURN]: '#9c5c3c', [T.PROP]: '#8a6a44',
};
const ZOOMS = [1, 1.6, 2.4, 3.6];
const TETE = { dx: 5, dy: -13 }; // tête de la punaise par rapport à sa pointe (l'aiguille penche un peu)
const APPUI_LONG = 500;           // ms : appui long au doigt = poser une note
const INCONNUE = 'Terre inconnue : vous ne savez pas comment vous y rendre.';
// Punaise des outils (même dessin que sur la carte : tête rouge sang, aiguille de laiton).
const ICONE_PUNAISE = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M6 17.5L11.2 8.4" stroke="#8a6a2c" stroke-width="1.8" stroke-linecap="round"/><circle cx="10.6" cy="9.5" r="1.9" fill="#c9a45c" stroke="#5e4620" stroke-width="0.8"/><circle cx="12.4" cy="6.4" r="4.4" fill="#a3332b" stroke="#4a120d" stroke-width="1"/><circle cx="11.2" cy="5.2" r="1.2" fill="#f0b8a8" opacity="0.8"/></svg>';
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Image du terrain (W·S × H·S), une fois pour toutes : lavis par case, grain d'encre, arbres en petites touffes.
function terrainCanvas(world) {
  const { W, H, tiles } = world;
  const c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(c.width, c.height), d = img.data;
  const rgb = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, hex(v)]));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let t = tiles[y * W + x];
    if (t === T.PROP) t = world.propGround?.get(y * W + x) ?? t;
    const base = rgb[t] ?? rgb[T.GRASS];
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      let k = 0.94 + hash(x * S + px, y * S + py) * 0.12;
      if (t === T.TREE && (px - 1.5) ** 2 + (py - 1.5) ** 2 < 2.6) k *= 0.72; // touffe d'arbre
      if (t === T.GRAVE && (px === 1 || py === 1) && px < 3 && py < 3) k *= 0.6; // petite croix
      const i = ((y * S + py) * c.width + x * S + px) * 4;
      d[i] = base[0] * k; d[i + 1] = base[1] * k; d[i + 2] = base[2] * k; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// getVoyage() → { x, y, path: [x0, y0, x1, y1…] } ou null : voyage en cours (chemin envoyé par le serveur).
// getNotes() / setNotes(liste) : notes du personnage (le rangement est à la charge de l'appelant).
// La carte change avec celle du personnage (setWorld) : terrain, brouillard et notes de la nouvelle carte.
export function createMapPanel({ root, button, world, getFog, getChar, getPos, onTravel, log, getVoyage = () => null, getNotes = () => [], setNotes = () => {} }) {
  let terrain = null, comp = null, maskC = null, compCount = -1, bounds = null;
  let placed = []; // étiquettes déjà écrites (rectangles), pour ne pas en superposer deux
  let zoom = 0, center = null, drag = null, open = false, drawQueued = false;
  let modePunaise = false, survol = null, fiche = null; // fiche : note ouverte { mode, id?, x?, y? }
  const canvas = document.createElement('canvas');
  canvas.className = 'carte-canvas';
  canvas.setAttribute('aria-label', 'Carte : touchez un lieu découvert pour vous y rendre ; appui long pour y poser une note');
  const ctx = canvas.getContext('2d');
  const btn = (label, title, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.title = title;
    b.addEventListener('click', fn);
    return b;
  };
  const title = Object.assign(document.createElement('h4'), { textContent: world.name ?? 'Carte' });
  const place = Object.assign(document.createElement('div'), { className: 'carte-lieu' });
  const tools = Object.assign(document.createElement('div'), { className: 'carte-outils' });
  const outilPunaise = btn('', 'Poser une note (ou clic droit, appui long)', () => setModePunaise(!modePunaise));
  outilPunaise.innerHTML = ICONE_PUNAISE;
  outilPunaise.classList.add('carte-outil-punaise');
  outilPunaise.setAttribute('aria-pressed', 'false');
  tools.append(btn('+', 'Grossir', () => setZoom(zoom + 1)), btn('−', 'Réduire', () => setZoom(zoom - 1)), btn('◎', 'Centrer sur le personnage', () => { center = null; draw(); }), outilPunaise);
  const legend = Object.assign(document.createElement('div'), { className: 'carte-legende' });
  legend.innerHTML = '<span><i class="lg-moi"></i>Vous</span><span><i class="lg-pnj"></i>Personne connue</span><span><i class="lg-ecrit"></i>Écrit lu</span><span><i class="lg-note"></i>Note</span>';
  const close = boutonFermer(() => hide());
  const bulle = Object.assign(document.createElement('div'), { className: 'carte-bulle hidden' });
  bulle.setAttribute('role', 'tooltip');
  const fenetre = Object.assign(document.createElement('div'), { className: 'carte-note parchment hidden' });
  fenetre.setAttribute('role', 'dialog');
  const wrap = Object.assign(document.createElement('div'), { className: 'carte-cadre' });
  wrap.append(canvas, tools, bulle, fenetre);
  const sheet = Object.assign(document.createElement('div'), { className: 'parchment carte-parchemin' });
  sheet.append(close, title, place, wrap, legend);
  root.replaceChildren(sheet);
  root.addEventListener('click', (e) => { if (e.target === root) hide(); }); // clic sur le fond : fermer

  // Terrain masqué par le brouillard (recalculé seulement si des cases ont été découvertes depuis).
  function composite() {
    const fog = getFog();
    if (!fog) return null;
    terrain ??= terrainCanvas(world);
    if (comp && compCount === fog.count) return comp;
    compCount = fog.count;
    maskC ??= Object.assign(document.createElement('canvas'), { width: world.W, height: world.H });
    const m = maskC.getContext('2d'), mi = m.createImageData(world.W, world.H);
    // Étendue de ce qui a été vu, dans le repère de la carte (u = x − y, v = x + y) : le cadrage de départ.
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) {
      if (!isSeen(fog, x, y)) continue;
      mi.data[(y * world.W + x) * 4 + 3] = 255;
      u0 = Math.min(u0, x - y - 1); u1 = Math.max(u1, x - y + 1); v0 = Math.min(v0, x + y); v1 = Math.max(v1, x + y + 2);
    }
    bounds = u0 < u1 ? { u0, u1, v0, v1 } : null;
    m.putImageData(mi, 0, 0);
    comp ??= Object.assign(document.createElement('canvas'), { width: terrain.width, height: terrain.height });
    const c = comp.getContext('2d');
    c.globalCompositeOperation = 'copy';
    c.drawImage(terrain, 0, 0);
    c.globalCompositeOperation = 'destination-in';
    c.imageSmoothingEnabled = true;
    c.drawImage(maskC, 0, 0, comp.width, comp.height); // bord adouci : le masque est agrandi et lissé
    c.globalCompositeOperation = 'source-over';
    return comp;
  }

  // Repère de la carte : case (x, y) → point du canevas (pixels CSS), et l'inverse.
  function frame() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    // Grossissement 1 : tout ce qui a été découvert tient dans le cadre (le monde entier s'il n'y a rien).
    const b = bounds ?? { u0: -world.H, u1: world.W, v0: 0, v1: world.W + world.H }, m = 4;
    const a0 = Math.min(14, w / (b.u1 - b.u0 + 2 * m), (2 * h) / (b.v1 - b.v0 + 2 * m));
    const a = a0 * ZOOMS[zoom];
    const c = center ?? getPos() ?? { x: world.W / 2, y: world.H / 2 };
    const mu = (b.u0 + b.u1) / 2, mv = (b.v0 + b.v1) / 2;
    const fit = zoom === 0 ? { x: (mu + mv) / 2, y: (mv - mu) / 2 } : c;
    const e = w / 2 - (fit.x - fit.y) * a, f = h / 2 - (fit.x + fit.y) * a * 0.5;
    return { a, e, f, w, h, to: (x, y) => ({ x: (x - y) * a + e, y: (x + y) * a * 0.5 + f }),
      from: (sx, sy) => { const u = (sx - e) / a, v = (sy - f) / (a * 0.5); return { x: (u + v) / 2, y: (v - u) / 2 }; } };
  }

  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    return dpr;
  }

  // Écrit un nom, sauf s'il en recouvrirait un autre déjà écrit (les plus importants passent d'abord).
  function label(text, x, y, font, color, align = 'center') {
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width, th = parseFloat(/(\d+)px/.exec(font)?.[1] ?? 12);
    // Un nom qui déborderait du cadre est ramené dedans.
    const W = canvas.clientWidth, left = align === 'left' ? x : x - tw / 2;
    if (left < 4) x += 4 - left; else if (left + tw > W - 4) x -= left + tw - (W - 4);
    const r = { x0: align === 'left' ? x : x - tw / 2, x1: align === 'left' ? x + tw : x + tw / 2, y0: y - th / 2, y1: y + th / 2 };
    if (placed.some((q) => r.x0 < q.x1 + 3 && r.x1 > q.x0 - 3 && r.y0 < q.y1 + 1 && r.y1 > q.y0 - 1)) return;
    placed.push(r);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(236, 220, 180, 0.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }

  function draw() {
    drawQueued = false;
    if (!open) return;
    const img = composite(), dpr = size(), fr = frame(), fog = getFog(); // le cadrage dépend de ce qui a été vu
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, fr.w, fr.h);
    placed = [];
    // Contour du monde, à l'encre pâle : on devine l'étendue de ce qui reste à découvrir.
    const corners = [[0, 0], [world.W, 0], [world.W, world.H], [0, world.H]].map(([x, y]) => fr.to(x, y));
    ctx.beginPath(); corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    ctx.fillStyle = 'rgba(120, 80, 30, 0.10)'; ctx.fill();
    ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(90, 60, 25, 0.45)'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    if (img) {
      ctx.save();
      ctx.setTransform(dpr * fr.a, dpr * fr.a * 0.5, -dpr * fr.a, dpr * fr.a * 0.5, dpr * fr.e, dpr * fr.f);
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(img, 0, 0, world.W, world.H);
      ctx.restore();
    }
    if (!fog) return;
    const m = mapMarkers({ fog, char: getChar() ?? {}, world }), me = getPos();
    const big = fr.a > 5; // assez de place pour les noms des bâtiments et des personnes
    if (me) { const p = fr.to(me.x, me.y); placed.push({ x0: p.x - 8, x1: p.x + 8, y0: p.y - 8, y1: p.y + 8 }); }
    for (const r of m.regions) { const p = fr.to(r.x, r.y); label(r.name, p.x, p.y, `600 ${big ? 14 : 12}px Cinzel, Georgia, serif`, '#3a2410'); }
    for (const n of m.npcs) {
      const p = fr.to(n.x, n.y);
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#2b1c0e'; ctx.fill();
      ctx.strokeStyle = '#ecdcb4'; ctx.lineWidth = 1.2; ctx.stroke();
      if (fr.a > 2.5) label(n.name, p.x, p.y + 11, `italic ${big ? 13 : 12}px "EB Garamond", Georgia, serif`, '#2b1c0e');
    }
    if (big) for (const b of m.buildings) { const p = fr.to(b.x, b.y); label(b.name, p.x, p.y - 10, 'italic 13px "EB Garamond", Georgia, serif', '#5a1e10'); }
    for (const l of m.lore) {
      const p = fr.to(l.x, l.y);
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 5); ctx.lineTo(p.x + 4, p.y); ctx.lineTo(p.x, p.y + 5); ctx.lineTo(p.x - 4, p.y); ctx.closePath();
      ctx.fillStyle = '#2f4f86'; ctx.fill(); ctx.strokeStyle = '#ecdcb4'; ctx.lineWidth = 1; ctx.stroke();
      if (big) label(l.title, p.x + 8, p.y, 'italic 12px "EB Garamond", Georgia, serif', '#2f4f86', 'left');
    }
    const v = getVoyage();
    if (v) traceVoyage(fr, v, me);
    const notes = getNotes();
    for (const n of notes) if (n.id !== survol?.id && n.id !== fiche?.id) punaise(fr.to(n.x, n.y), false);
    for (const n of notes) if (n.id === survol?.id || n.id === fiche?.id) punaise(fr.to(n.x, n.y), true); // par-dessus
    if (fiche?.mode === 'neuve') punaise(fr.to(fiche.x, fiche.y), true);
    if (me) {
      const p = fr.to(me.x, me.y);
      ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(160, 30, 20, 0.25)'; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fillStyle = '#a3201a'; ctx.fill();
      ctx.strokeStyle = '#f4e6c0'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  const redraw = () => { if (open && !drawQueued) { drawQueued = true; requestAnimationFrame(draw); } };

  // Chemin du voyage en cours, en pointillés d'encre, de la case la plus proche du personnage jusqu'au fanion.
  function traceVoyage(fr, v, me) {
    const pts = [];
    for (let i = 0; i + 1 < v.path.length; i += 2) pts.push({ x: v.path[i] + 0.5, y: v.path[i + 1] + 0.5 });
    let k = 0;
    if (me) { let bd = Infinity; pts.forEach((q, i) => { const d = Math.hypot(q.x - me.x, q.y - me.y); if (d < bd) { bd = d; k = i; } }); }
    const suite = [...(me ? [me] : []), ...pts.slice(k), { x: v.x, y: v.y }].map((q) => fr.to(q.x, q.y));
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); suite.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = 'rgba(236, 220, 180, 0.7)'; ctx.lineWidth = 4; ctx.stroke(); // liseré clair : lisible sur tout
    ctx.setLineDash([1, 6]); ctx.strokeStyle = 'rgba(43, 28, 14, 0.9)'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.restore();
    fanion(fr.to(v.x, v.y));
  }
  // Fanion de destination : anneau de laiton au sol, hampe sombre, flamme rouge sang.
  function fanion(p) {
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 7, 3.5, 0, 0, Math.PI * 2); ctx.strokeStyle = '#a8843f'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 20); ctx.strokeStyle = '#2b1c0e'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x + 1, p.y - 20); ctx.quadraticCurveTo(p.x + 8, p.y - 19, p.x + 13, p.y - 16.5);
    ctx.quadraticCurveTo(p.x + 7, p.y - 15, p.x + 1, p.y - 12.5); ctx.closePath();
    ctx.fillStyle = '#a3332b'; ctx.fill(); ctx.strokeStyle = '#4a120d'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y - 21, 1.8, 0, Math.PI * 2); ctx.fillStyle = '#c9a45c'; ctx.fill();
    ctx.restore();
  }
  // Punaise plantée en p : aiguille et anneau de laiton, tête rouge sang (un peu plus grosse au survol).
  function punaise(p, vive) {
    const hx = p.x + TETE.dx, hy = p.y + TETE.dy, r = vive ? 6.5 : 5.5;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.x + 1.5, p.y + 0.5, 3, 1.4, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(40, 25, 10, 0.35)'; ctx.fill();
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(hx, hy); ctx.strokeStyle = '#7a5c24'; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x + 0.4, p.y - 0.6); ctx.lineTo(hx, hy); ctx.strokeStyle = 'rgba(240, 214, 150, 0.7)'; ctx.lineWidth = 0.6; ctx.stroke();
    const ax = p.x + TETE.dx * 0.72, ay = p.y + TETE.dy * 0.72; // anneau sous la tête
    ctx.beginPath(); ctx.arc(ax, ay, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#c9a45c'; ctx.fill(); ctx.strokeStyle = '#5e4620'; ctx.lineWidth = 0.8; ctx.stroke();
    const g = ctx.createRadialGradient(hx - r * 0.35, hy - r * 0.4, r * 0.1, hx, hy, r);
    g.addColorStop(0, '#d4675a'); g.addColorStop(0.55, '#a3332b'); g.addColorStop(1, '#5e1712');
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#3e0f0a'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(hx - r * 0.35, hy - r * 0.38, r * 0.22, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 225, 210, 0.75)'; ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- notes punaisées
  const versTete = (fr) => (x, y) => { const p = fr.to(x, y); return { x: p.x + TETE.dx, y: p.y + TETE.dy }; };
  const pointe = (e) => { const r = canvas.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; };
  const noteAu = (sx, sy, doigt) => noteSous(getNotes(), sx, sy, versTete(frame()), doigt ? 18 : 11);
  const dansMonde = (t) => t.x >= 0 && t.y >= 0 && t.x < world.W && t.y < world.H;

  function setModePunaise(on) {
    modePunaise = on;
    outilPunaise.classList.toggle('on', on);
    outilPunaise.setAttribute('aria-pressed', String(on));
    canvas.classList.toggle('mode-punaise', on);
    place.textContent = on ? 'Cliquez (ou touchez) l’endroit où planter la punaise.' : '';
  }

  // Ouvre la fenêtre d'une note : 'neuve' (x, y), 'voir', 'modifier' ou 'supprimer' (id). null la ferme.
  function ouvrirFiche(f, erreur = '') {
    fiche = f;
    cacherBulle();
    if (!f) { fenetre.classList.add('hidden'); fenetre.replaceChildren(); redraw(); return; }
    const note = f.id ? getNotes().find((n) => n.id === f.id) : null;
    if (f.id && !note) return ouvrirFiche(null);
    const el = (tag, cls, txt) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, txt != null ? { textContent: txt } : {});
    const bouton = (txt, cls, fn) => { const b = el('button', `${cls} btn-petit`, txt); b.type = 'button'; b.addEventListener('click', fn); return b; };
    const titre = el('h5', '', f.mode === 'neuve' ? 'Nouvelle note' : f.mode === 'supprimer' ? 'Supprimer la note ?' : 'Note');
    const ligneErreur = el('p', 'carte-note-erreur', erreur);
    if (!erreur) ligneErreur.hidden = true;
    const actions = el('div', 'carte-note-actions');
    let corps;
    if (f.mode === 'neuve' || f.mode === 'modifier') {
      const zone = el('textarea', 'carte-note-saisie');
      zone.maxLength = NOTE_MAX; zone.rows = 3; zone.value = note?.texte ?? '';
      zone.placeholder = 'Ce que vous voulez retenir de cet endroit…';
      zone.setAttribute('aria-label', 'Texte de la note');
      const compte = el('span', 'carte-note-compte');
      const majCompte = () => { compte.textContent = `${Array.from(zone.value).length} / ${NOTE_MAX}`; };
      majCompte();
      const valider = () => {
        const notes = getNotes();
        const r = f.mode === 'neuve' ? ajouterNote(notes, { x: f.x, y: f.y, texte: zone.value }, world) : modifierNote(notes, f.id, zone.value);
        if (!r.ok) return ouvrirFicheErreur(r.erreur, zone.value);
        setNotes(r.notes);
        ouvrirFiche({ mode: 'voir', id: f.mode === 'neuve' ? r.note.id : f.id });
      };
      zone.addEventListener('input', majCompte);
      // Entrée enregistre (Maj+Entrée : simple espace, les retours à la ligne ne sont pas gardés) ; Échap annule.
      zone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); valider(); }
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); annuler(); }
      });
      const annuler = () => (f.mode === 'neuve' ? ouvrirFiche(null) : ouvrirFiche({ mode: 'voir', id: f.id }));
      corps = el('div', 'carte-note-corps');
      corps.append(zone, compte);
      actions.append(bouton('Enregistrer', 'btn-primaire', valider), bouton('Annuler', 'btn-secondaire', annuler));
      fiche.saisie = zone;
      fiche.brouillon && (zone.value = fiche.brouillon, majCompte());
    } else if (f.mode === 'supprimer') {
      corps = el('p', 'carte-note-texte', `« ${note.texte} »`);
      actions.append(
        bouton('Supprimer', 'btn-danger', () => { setNotes(supprimerNote(getNotes(), f.id)); ouvrirFiche(null); }),
        bouton('Garder', 'btn-secondaire', () => ouvrirFiche({ mode: 'voir', id: f.id })),
      );
    } else {
      corps = el('p', 'carte-note-texte', note.texte);
      actions.append(
        bouton('S’y rendre', 'btn-primaire', () => allerA(note)),
        bouton('Modifier', 'btn-secondaire', () => ouvrirFiche({ mode: 'modifier', id: f.id })),
        bouton('Supprimer', 'btn-danger', () => ouvrirFiche({ mode: 'supprimer', id: f.id })),
      );
    }
    const croix = boutonFermer(() => ouvrirFiche(null), { titre: 'Fermer la note (Échap)', label: 'Fermer la note' });
    fenetre.setAttribute('aria-label', titre.textContent);
    fenetre.replaceChildren(croix, titre, corps, ligneErreur, actions);
    fenetre.classList.remove('hidden');
    placerFiche(note ?? f);
    redraw();
    if (fiche.saisie) fiche.saisie.focus({ preventScroll: true });
    else actions.querySelector('button')?.focus({ preventScroll: true });
  }
  function ouvrirFicheErreur(erreur, brouillon) { const f = { ...fiche, brouillon }; delete f.saisie; ouvrirFiche(f, erreur); }

  // Fenêtre posée près de la punaise, sans sortir du cadre (au doigt, la feuille CSS la cale en bas du cadre).
  function placerFiche(pt) {
    const p = frame().to(pt.x, pt.y), W = wrap.clientWidth, H = wrap.clientHeight;
    const w = fenetre.offsetWidth, h = fenetre.offsetHeight;
    let left = p.x + 18, top = p.y - h / 2 - 8;
    if (left + w > W - 8) left = p.x - w - 18;
    left = Math.max(8, Math.min(W - w - 8, left));
    top = Math.max(8, Math.min(H - h - 8, top));
    fenetre.style.left = `${left}px`; fenetre.style.top = `${top}px`;
  }

  // « S'y rendre » depuis une note : le même voyage qu'un clic sur la carte (et le même refus en terre inconnue).
  function allerA(n) {
    if (!isSeen(getFog(), n.x, n.y)) { log?.(INCONNUE, 'warn'); return ouvrirFicheErreur(INCONNUE); }
    if (onTravel(n.x, n.y) !== false) hide();
  }
  // Poser une note là où l'on a cliqué (ou ouvrir celle qui y est déjà).
  function poserIci(sx, sy, doigt) {
    const n = noteAu(sx, sy, doigt);
    if (n) return ouvrirFiche({ mode: 'voir', id: n.id });
    const t = frame().from(sx, sy);
    if (!dansMonde(t)) return;
    setModePunaise(false);
    ouvrirFiche({ mode: 'neuve', x: t.x, y: t.y });
  }

  function montrerBulle(texte, sx, sy, note = false) {
    bulle.textContent = texte;
    bulle.classList.toggle('note', note);
    bulle.classList.remove('hidden');
    const W = wrap.clientWidth, w = bulle.offsetWidth, h = bulle.offsetHeight;
    bulle.style.left = `${Math.max(4, Math.min(W - w - 4, sx + 14))}px`;
    bulle.style.top = `${Math.max(4, sy - h - 10)}px`;
  }
  function cacherBulle() { bulle.classList.add('hidden'); }

  function setZoom(z) {
    const nz = Math.max(0, Math.min(ZOOMS.length - 1, z));
    if (nz === zoom) return;
    if (zoom === 0) center = null; // on grossit autour du personnage
    zoom = nz;
    if (zoom === 0) center = null;
    draw();
  }

  // Glisser (souris ou doigt) : déplace la carte ; un clic sans glisser : on y va.
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    const fr = frame();
    drag = { x: e.clientX, y: e.clientY, moved: false, long: false, doigt: e.pointerType !== 'mouse', droit: e.button === 2,
      c0: fr.from(canvas.clientWidth / 2, canvas.clientHeight / 2) };
    // Appui long (doigt) : poser une note, comme le clic droit.
    if (drag.doigt) {
      const d = drag, { sx, sy } = pointe(e);
      d.timer = setTimeout(() => { if (drag === d && !d.moved) { d.long = true; navigator.vibrate?.(12); poserIci(sx, sy, true); } }, APPUI_LONG);
    }
  });
  // Clic droit : poser une note (le menu du navigateur n'apparaît pas). Au doigt, l'appui long s'en est déjà chargé.
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (drag?.long || drag?.moved) return;
    if (drag) { drag.long = true; clearTimeout(drag.timer); }
    const { sx, sy } = pointe(e);
    poserIci(sx, sy, e.pointerType && e.pointerType !== 'mouse');
  });
  canvas.addEventListener('pointerleave', () => { if (!drag) { cacherBulle(); if (survol) { survol = null; redraw(); } } });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 6) { drag.moved = true; clearTimeout(drag.timer); cacherBulle(); }
      if (drag.moved && zoom > 0) {
        const a = frame().a, u = -dx / a, v = -dy / (a * 0.5);
        center = { x: drag.c0.x + (u + v) / 2, y: drag.c0.y + (v - u) / 2 };
        redraw();
      }
      return;
    }
    if (e.pointerType !== 'mouse') return; // au doigt, pas de survol
    // Survol : une note sous le pointeur montre son texte ; sinon le nom du lieu, s'il a été vu, et ce qu'un clic y fera.
    const { sx, sy } = pointe(e), t = frame().from(sx, sy);
    const n = noteAu(sx, sy, false);
    if ((n?.id ?? null) !== (survol?.id ?? null)) { survol = n; redraw(); }
    canvas.classList.toggle('sur-note', !!n);
    const vu = dansMonde(t) && isSeen(getFog(), t.x, t.y);
    if (!modePunaise) place.textContent = vu ? world.regionName(t.x, t.y) : '';
    if (n) montrerBulle(n.texte, sx, sy, true);
    else if (fiche || !dansMonde(t)) cacherBulle();
    else montrerBulle(modePunaise ? 'Cliquer pour planter la punaise' : vu ? 'Cliquer pour s’y rendre' : 'Terre inconnue', sx, sy);
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag;
    drag = null;
    if (!d) return;
    clearTimeout(d.timer);
    if (d.moved || d.long || d.droit) return;
    const { sx, sy } = pointe(e);
    // Une note ouverte : un clic à côté la referme seulement (pas de voyage par mégarde).
    if (fiche) { const n = noteAu(sx, sy, d.doigt); return ouvrirFiche(n ? { mode: 'voir', id: n.id } : null); }
    if (modePunaise) return poserIci(sx, sy, d.doigt);
    const n = noteAu(sx, sy, d.doigt);
    if (n) return ouvrirFiche({ mode: 'voir', id: n.id }); // une punaise s'ouvre, elle n'envoie pas en voyage
    const t = frame().from(sx, sy);
    if (!dansMonde(t)) return;
    if (!isSeen(getFog(), t.x, t.y)) { log?.(INCONNUE, 'warn'); return; }
    if (onTravel(t.x, t.y) !== false) hide();
  });
  canvas.addEventListener('pointercancel', () => { if (drag) clearTimeout(drag.timer); drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cacherBulle(); setZoom(zoom + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
  addEventListener('resize', redraw);

  function show() {
    open = true;
    root.classList.remove('hidden');
    button?.classList.add('on');
    center = null;
    setModePunaise(false);
    ouvrirFiche(null);
    survol = null;
    draw(); // tout de suite : la mise en page est lue à l'appel
  }
  function hide() {
    if (!open) return false;
    ouvrirFiche(null);
    cacherBulle();
    open = false;
    root.classList.add('hidden');
    button?.classList.remove('on');
    return true;
  }
  // Autre carte (escalier, mort, commande du MJ) : on oublie le terrain et le cadrage de l'ancienne.
  function setWorld(w) {
    if (w === world) return;
    world = w;
    terrain = null; comp = null; maskC = null; compCount = -1; bounds = null; center = null;
    title.textContent = world.name ?? 'Carte';
    if (fiche) ouvrirFiche(null);
    if (open) draw();
  }

  return {
    show, hide, toggle: () => (open ? hide() : show()), isOpen: () => open, refresh: redraw, draw, canvas, setWorld,
    // Fenêtre d'une note (ou mode punaise) : Échap la referme d'abord, la carte reste ouverte.
    versEcran: (x, y) => frame().to(x, y), // case → point du canevas (pixels CSS), pour les essais
    noteOuverte: () => open && (!!fiche || modePunaise),
    fermerNote: () => { if (fiche) ouvrirFiche(null); else setModePunaise(false); },
  };
}
