// Sac en grille (à la Diablo) et jauge de poids (à la Baldur's Gate), dessinés dans le sac, la fouille et le commerce.
// Le modèle est dans shared/inventaire.js ; le serveur fait autorité : le client n'envoie que des intentions
// (bagMove, bagSort, take/put avec une case, buy/sell) et redessine à la fiche suivante.
//
// Gestes :
//   - glisser un objet (souris ou doigt) pour le ranger ailleurs, le vendre, le déposer ou le prendre ;
//     pendant le glissement, clic droit ou touche R : un quart de tour ;
//   - toucher pour prendre, toucher pour poser : un objet touché est choisi (détail), une case vide touchée le reçoit.
import { ITEMS } from '../shared/rules.js';
import { SAC_H, SAC_L, besace, deplacer, dims, disposition, encombrement, gabarit, livres, placeLibre } from '../shared/inventaire.js';
import { icon } from './icons.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const nameOf = (id) => ITEMS[id]?.name ?? id;

// Icône d'un objet de w × h cases, tournée d'un quart de tour si rot : dessinée en grand sur toute sa place.
export function grandeIcone(id, rot = false) {
  const g = gabarit(id);
  const svg = g.w === g.h ? icon(id) : icon(id).replace('<svg ', '<svg preserveAspectRatio="none" ');
  if (!rot) return `<span class="ico">${svg}</span>`;
  // Tournée : la boîte garde la taille de l'objet debout (w × h), centrée sur sa place couchée (h × w), puis pivote.
  return `<span class="ico rot" style="width:${(g.w / g.h) * 100}%;height:${(g.h / g.w) * 100}%">${svg}</span>`;
}

// Grille 10 × 6 du sac. opts.sel : index de la pile choisie ; opts.price(id) : prix affiché (commerce) ;
// opts.no(id) : objet grisé (invendable).
export function grilleHtml(char, opts = {}) {
  const items = disposition(char);
  const cases = [];
  for (let y = 0; y < SAC_H; y++) for (let x = 0; x < SAC_L; x++) cases.push(`<i class="case" data-case="${x},${y}" style="grid-area:${y + 1}/${x + 1}"></i>`);
  const piles = items.map((e, i) => {
    const { w, h } = dims(e);
    const price = opts.price?.(e.id);
    const no = opts.no?.(e.id);
    return `<button type="button" class="pile${opts.sel === i ? ' sel' : ''}${no ? ' no' : ''}" data-pile="${i}" data-id="${e.id}"`
      + ` style="grid-area:${e.y + 1}/${e.x + 1}/span ${h}/span ${w}" title="${esc(nameOf(e.id))}${price != null ? ` — ${price} po` : ''}">`
      + `${grandeIcone(e.id, e.rot)}${price != null ? `<span class="pr">${price}</span>` : ''}${e.n > 1 ? `<span class="n">${e.n}</span>` : ''}</button>`;
  });
  return `<div class="sac-grille" data-drop="sac" style="--l:${SAC_L};--h:${SAC_H}">${cases.join('')}${piles.join('')}</div>`;
}

// Jauge de poids : capacité = Force × 15 lb ; repères au tiers (encombré) et aux deux tiers (lourdement encombré).
export function jaugeHtml(char) {
  const e = encombrement(char);
  const pct = Math.min(100, (e.poids / e.capacite) * 100);
  const or = char.gold ? ` dont ${livres(char.gold / 50)} lb d’or` : '';
  const effet = e.etat === 'leger' ? '' : e.desavantage ? ' · vitesse très réduite, attaques désavantagées' : ' · vitesse réduite';
  return `<div class="charge c-${e.etat}" title="Capacité : Force × 15 lb. Encombré au-delà de ${livres(e.seuils[0])} lb, lourdement encombré au-delà de ${livres(e.seuils[1])} lb.">
    <div class="barre"><i style="width:${pct}%"></i><b style="left:33.33%"></b><b style="left:66.67%"></b></div>
    <span><b>${livres(e.poids)}</b> / ${e.capacite} lb${or} · <em>${e.nom}</em>${effet}</span></div>`;
}

// Besace : écrits et objets de quête légers, hors grille et sans poids.
export function besaceHtml(char, sel = null) {
  const b = Object.keys(besace(char));
  if (!b.length) return '';
  return `<div class="besace"><small>Besace</small>${b.map((id) => `<button type="button" class="cell${sel === id ? ' sel' : ''}" data-besace="${id}" title="${esc(nameOf(id))}">${icon(id)}</button>`).join('')}</div>`;
}

// Ligne de détail d'un objet : taille, poids, pile.
export function gabaritTexte(id) {
  const g = gabarit(id);
  if (g.besace) return 'Besace · ne pèse rien';
  return `${g.w} × ${g.h} case${g.w * g.h > 1 ? 's' : ''} · ${livres(g.lb)} lb${g.pile > 1 ? ` · par ${g.pile}` : ''}`;
}

// ------------------------------------------------------------------ glisser-déposer
// sources : [data-pile] (une pile du sac), [data-take] (un objet de la dépouille), [data-buy] (le stock du marchand).
// cibles : .sac-grille (ranger, prendre, acheter), [data-drop=loot] (déposer), [data-drop=shop] (vendre).
export function installBagDrag({ net, game, onSelectCell }) {
  let d = null; // glissement en cours

  const source = (t) => t.closest?.('[data-pile], [data-take], [data-buy]');
  function begin(ev, el) {
    const pile = el.dataset.pile != null ? disposition(game.self)[Number(el.dataset.pile)] : null;
    const id = pile?.id ?? el.dataset.take ?? el.dataset.buy;
    if (!id || id === 'or') return null;
    const g = gabarit(id);
    if (g.besace && !pile) return null; // un écrit se prend d'un toucher : il va dans la besace
    const r = el.getBoundingClientRect();
    const fp = pile ? dims(pile) : { w: 1, h: 1 };
    return {
      el, id, from: pile ? 'sac' : el.dataset.take ? 'loot' : 'shop', i: pile ? Number(el.dataset.pile) : -1,
      rot: pile?.rot ?? false, n: pile?.n ?? 1, x0: ev.clientX, y0: ev.clientY, pointer: ev.pointerId,
      cell: Math.max(18, Math.min(r.width / fp.w, r.height / fp.h)), started: false, target: null,
    };
  }

  function ghostSize() {
    const g = gabarit(d.id);
    const w = d.rot ? g.h : g.w, h = d.rot ? g.w : g.h;
    return { w, h };
  }

  function drawGhost() {
    const { w, h } = ghostSize();
    d.ghost.style.width = `${w * d.cell}px`;
    d.ghost.style.height = `${h * d.cell}px`;
    d.ghost.innerHTML = grandeIcone(d.id, d.rot) + (d.n > 1 ? `<span class="n">${d.n}</span>` : '');
  }

  function start() {
    d.started = true;
    d.ghost = document.createElement('div');
    d.ghost.className = 'pile-fantome';
    document.body.append(d.ghost);
    document.body.classList.add('glisse');
    d.el.classList.add('levee');
    drawGhost();
  }

  // Case visée dans une grille : le coin haut-gauche de l'objet, le curseur tenant son centre.
  function aim(x, y) {
    d.ghost.style.left = `${x}px`; d.ghost.style.top = `${y}px`;
    document.querySelectorAll('.sac-cible').forEach((n) => n.remove());
    document.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
    const under = document.elementFromPoint(x, y);
    const grid = under?.closest('.sac-grille');
    const zone = under?.closest('[data-drop]');
    d.target = null;
    if (grid) {
      const r = grid.getBoundingClientRect();
      const cw = r.width / SAC_L, ch = r.height / SAC_H;
      // Au-dessus d'une grille, le fantôme prend la taille de ses cases (il vient peut-être d'une dépouille).
      if (Math.abs(cw - d.cell) > 0.5) { d.cell = cw; drawGhost(); }
      const { w, h } = ghostSize();
      const cx = Math.round((x - r.left) / cw - w / 2), cy = Math.round((y - r.top) / ch - h / 2);
      const ok = fits(cx, cy);
      d.target = { kind: 'sac', x: cx, y: cy, ok };
      const m = document.createElement('i');
      m.className = `sac-cible ${ok ? 'ok' : 'ko'}`;
      m.style.gridArea = `${Math.max(0, cy) + 1}/${Math.max(0, cx) + 1}/span ${h}/span ${w}`;
      grid.append(m);
    } else if (zone && zone.dataset.drop !== 'sac' && ((d.from === 'sac' && ['loot', 'shop'].includes(zone.dataset.drop)))) {
      d.target = { kind: zone.dataset.drop };
      zone.classList.add('drop-on');
    }
  }

  // Aperçu côté client (le serveur tranchera) : place libre, ou pile du même objet où se fondre.
  function fits(x, y) {
    const items = disposition(game.self);
    const { w, h } = ghostSize();
    if (d.from === 'sac') {
      const copie = { inventory: game.self.inventory, bag: { items: items.map((e) => ({ ...e })) } };
      return deplacer(copie, d.i, x, y, d.rot).ok;
    }
    if (placeLibre(items, w, h, x, y)) return true;
    const sur = items.find((e) => e.id === d.id && x >= e.x && y >= e.y && x < e.x + dims(e).w && y < e.y + dims(e).h);
    return !!sur && sur.n < gabarit(d.id).pile;
  }

  function finish(cancel) {
    const t = d.target;
    d.ghost?.remove();
    document.querySelectorAll('.sac-cible').forEach((n) => n.remove());
    document.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
    document.body.classList.remove('glisse');
    d.el.classList.remove('levee');
    const was = d;
    d = null;
    if (cancel || !t) return;
    const at = t.kind === 'sac' ? { x: t.x, y: t.y, rot: was.rot } : null;
    if (was.from === 'sac' && t.kind === 'sac') {
      if (t.ok) net.send({ t: 'bagMove', i: was.i, ...at });
    } else if (was.from === 'sac' && t.kind === 'loot' && game.loot) net.send({ t: 'put', id: game.loot.id, item: was.id, i: was.i });
    else if (was.from === 'sac' && t.kind === 'shop' && game.shop) net.send({ t: 'sell', shop: game.shop.id, item: was.id, i: was.i });
    else if (was.from === 'loot' && t.kind === 'sac' && game.loot) net.send({ t: 'take', id: game.loot.id, item: was.id, at });
    else if (was.from === 'shop' && t.kind === 'sac' && game.shop) net.send({ t: 'buy', shop: game.shop.id, item: was.id, at });
  }

  function rotate() {
    const g = gabarit(d.id);
    if (g.w === g.h) return;
    d.rot = !d.rot;
    drawGhost();
    aim(parseFloat(d.ghost.style.left), parseFloat(d.ghost.style.top));
  }

  document.addEventListener('pointerdown', (ev) => {
    if (d || ev.button !== 0) return;
    const el = source(ev.target);
    if (!el || !el.closest('#bag, #loot, #shop')) return;
    d = begin(ev, el);
  });
  document.addEventListener('pointermove', (ev) => {
    if (!d || ev.pointerId !== d.pointer) return;
    if (!d.started) {
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 7) return;
      start();
    }
    ev.preventDefault();
    aim(ev.clientX, ev.clientY);
  }, { passive: false });
  document.addEventListener('pointerup', (ev) => {
    if (!d || ev.pointerId !== d.pointer) return;
    if (!d.started) { d = null; return; } // simple toucher : le clic fait le reste
    // Le clic qui suit un glissement ne doit rien déclencher (choisir, prendre, déposer).
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    finish(false);
  });
  document.addEventListener('pointercancel', () => { if (d) finish(true); });
  // Un quart de tour : clic droit ou touche R pendant le glissement.
  document.addEventListener('contextmenu', (ev) => {
    if (!d?.started) return;
    ev.preventDefault();
    rotate();
  }, { capture: true });
  window.addEventListener('keydown', (ev) => {
    if (!d?.started) return;
    if (ev.key === 'r' || ev.key === 'R') { ev.preventDefault(); ev.stopImmediatePropagation(); rotate(); }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); finish(true); }
  }, { capture: true });

  // Toucher pour poser : une case vide touchée reçoit la pile choisie.
  document.addEventListener('click', (ev) => {
    const c = ev.target.closest?.('#bag [data-case]');
    if (!c) return;
    const [x, y] = c.dataset.case.split(',').map(Number);
    onSelectCell?.(x, y);
  });

  return { dragging: () => !!d?.started };
}
