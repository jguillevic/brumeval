// Carte de zone (touche L, solo), à la manière de Baldur's Gate : le monde vu d'en haut, dessiné case par case sur
// un parchemin, dans le même sens que la scène (le losange isométrique). Seul ce qui a été vu est dessiné ; on y voit
// le personnage, les lieux découverts, les écrits lus et les PNJ connus à leur poste de jour. Un clic (sans glisser)
// envoie le personnage à cet endroit. Glisser déplace la carte, la molette ou les boutons + et − la grossissent.
import { T, regionName } from '../shared/map.js';
import { isSeen } from '../shared/brouillard.js';
import { mapMarkers } from '../shared/carte.js';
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

export function createMapPanel({ root, button, world, getFog, getChar, getPos, onTravel, log }) {
  let terrain = null, comp = null, maskC = null, compCount = -1, bounds = null;
  let placed = []; // étiquettes déjà écrites (rectangles), pour ne pas en superposer deux
  let zoom = 0, center = null, drag = null, open = false, drawQueued = false;
  const canvas = document.createElement('canvas');
  canvas.className = 'carte-canvas';
  canvas.setAttribute('aria-label', 'Carte : touchez un lieu découvert pour vous y rendre');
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
  tools.append(btn('+', 'Grossir', () => setZoom(zoom + 1)), btn('−', 'Réduire', () => setZoom(zoom - 1)), btn('◎', 'Centrer sur le personnage', () => { center = null; draw(); }));
  const legend = Object.assign(document.createElement('div'), { className: 'carte-legende' });
  legend.innerHTML = '<span><i class="lg-moi"></i>Vous</span><span><i class="lg-pnj"></i>Personne connue</span><span><i class="lg-ecrit"></i>Écrit lu</span>';
  const close = boutonFermer(() => hide(), { classe: 'en-coin' });
  const wrap = Object.assign(document.createElement('div'), { className: 'carte-cadre' });
  wrap.append(canvas, tools);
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
    const tw = ctx.measureText(text).width, th = parseFloat(/(d+)px/.exec(font)?.[1] ?? 12);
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
    if (me) {
      const p = fr.to(me.x, me.y);
      ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(160, 30, 20, 0.25)'; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fillStyle = '#a3201a'; ctx.fill();
      ctx.strokeStyle = '#f4e6c0'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  const redraw = () => { if (open && !drawQueued) { drawQueued = true; requestAnimationFrame(draw); } };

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
    drag = { x: e.clientX, y: e.clientY, moved: false, c0: fr.from(canvas.clientWidth / 2, canvas.clientHeight / 2) };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 6) drag.moved = true;
      if (drag.moved && zoom > 0) {
        const a = frame().a, u = -dx / a, v = -dy / (a * 0.5);
        center = { x: drag.c0.x + (u + v) / 2, y: drag.c0.y + (v - u) / 2 };
        redraw();
      }
      return;
    }
    // Survol : nom du lieu sous le pointeur, s'il a été vu.
    const r = canvas.getBoundingClientRect(), t = frame().from(e.clientX - r.left, e.clientY - r.top);
    place.textContent = isSeen(getFog(), t.x, t.y) ? regionName(t.x, t.y) : '';
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag;
    drag = null;
    if (!d || d.moved) return;
    const r = canvas.getBoundingClientRect(), t = frame().from(e.clientX - r.left, e.clientY - r.top);
    if (t.x < 0 || t.y < 0 || t.x >= world.W || t.y >= world.H) return;
    if (!isSeen(getFog(), t.x, t.y)) { log?.('Terre inconnue : vous ne savez pas comment vous y rendre.', 'warn'); return; }
    if (onTravel(t.x, t.y) !== false) hide();
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
  addEventListener('resize', redraw);

  function show() {
    open = true;
    root.classList.remove('hidden');
    button?.classList.add('on');
    center = null;
    place.textContent = '';
    draw(); // tout de suite : la mise en page est lue à l'appel
  }
  function hide() {
    if (!open) return false;
    open = false;
    root.classList.add('hidden');
    button?.classList.remove('on');
    return true;
  }
  return { show, hide, toggle: () => (open ? hide() : show()), isOpen: () => open, refresh: redraw, draw, canvas };
}
