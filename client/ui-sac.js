// Sac en grille (à la Diablo) et jauge de poids (à la Baldur's Gate), dessinés dans le sac, la fouille et le commerce.
// Le modèle est dans shared/inventaire.js ; le serveur fait autorité : le client n'envoie que des intentions
// (bagMove, bagSort, take/put avec une case, buy/sell) et redessine à la fiche suivante.
//
// Gestes :
//   - glisser un objet (souris ou doigt) pour le ranger ailleurs, le vendre, le déposer ou le prendre ;
//     pendant le glissement, clic droit ou touche R : un quart de tour ;
//   - au doigt, le glisser ne part qu'après un appui long (APPUI_LONG, petite vibration) : un balayage commencé sur un
//     objet fait défiler le sac, comme ailleurs ;
//   - toucher pour prendre, toucher pour poser : un objet touché est choisi (détail), une case vide touchée le reçoit.
//
// Mannequin (shared/equipement.js) : les emplacements autour d'une silhouette, à côté de la grille.
//   - glisser du sac vers un emplacement pour équiper (le cadre dit tout de suite si l'objet va là, et ce que deviennent
//     CA et attaque), d'un emplacement vers le sac pour retirer ;
//   - double-clic : équiper (à la place naturelle de l'objet) ou retirer ;
//   - sur téléphone : toucher un objet puis un emplacement, ou un emplacement puis une case vide.
import { ITEMS, fmtMod } from '../shared/rules.js';
import { cendres } from '../shared/cendre.js';
import { SAC_H, SAC_L, besace, deplacer, dims, disposition, encombrement, gabarit, livres, placeLibre } from '../shared/inventaire.js';
import { EMPLACEMENTS, apercuTexte, echange, emplacementsPossibles, refusEchange, texteRanges } from '../shared/equipement.js';
import { attrRarete, rangRarete, rarete } from '../shared/raretes.js';
import { SLOT_ICONS } from './icons.js';
import { aRendu, iconeObjet } from './icones-objets.js';
import { persoHtml } from './ui-perso.js';
import { annoncerEquipement, sonObjet, sonOr, sonRefus } from './sons-objets.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const nameOf = (id) => ITEMS[id]?.name ?? id;

// Icône d'un objet de w × h cases, tournée d'un quart de tour si rot : dessinée en grand sur toute sa place.
// Un rendu de l'atlas a déjà les proportions de son gabarit : jamais étiré ; un vieux SVG carré l'est encore.
export function grandeIcone(id, rot = false) {
  const g = gabarit(id);
  const svg = g.w === g.h || aRendu(id) ? iconeObjet(id) : iconeObjet(id).replace('<svg ', '<svg preserveAspectRatio="none" ');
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
    return `<button type="button" class="pile${opts.sel === i ? ' sel' : ''}${no ? ' no' : ''}" data-pile="${i}" data-id="${e.id}"${attrRarete(e.id)}`
      + ` style="grid-area:${e.y + 1}/${e.x + 1}/span ${h}/span ${w}" title="${esc(nameOf(e.id))}${price != null ? ` — ${cendres(price)}` : ''}">`
      + `${grandeIcone(e.id, e.rot)}${price != null ? `<span class="pr">${price}</span>` : ''}${e.n > 1 ? `<span class="n">${e.n}</span>` : ''}</button>`;
  });
  return `<div class="sac-grille" data-drop="sac" style="--l:${SAC_L};--h:${SAC_H}">${cases.join('')}${piles.join('')}</div>`;
}

// Silhouette du mannequin (dessinée au centre, les emplacements autour).
const SILHOUETTE = `<svg class="mq-sil" viewBox="0 0 60 150" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  <defs><linearGradient id="mq-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3c2c"/><stop offset="1" stop-color="#1e1812"/></linearGradient></defs>
  <g fill="url(#mq-g)" stroke="#8a6a30" stroke-width="1" stroke-opacity=".55">
    <circle cx="30" cy="15" r="10"/>
    <path d="M24 26h12l2 4 10 4 4 32-5 1-5-26-1 30 3 46h-9l-5-44-5 44h-9l3-46-1-30-5 26-5-1 4-32 10-4z"/>
  </g></svg>`;

// Surbrillance du mannequin pour l'objet id qu'on tient (glisser ou toucher) : les emplacements où il va (mq-ok), ceux dont
// le genre convient mais que les règles refusent (mq-refus), les autres s'estompent (mq-loin). id null : tout s'efface.
const MARQUES = ['mq-ok', 'mq-refus', 'mq-loin'];
export function surlignerMannequin(racine, char, id) {
  const mq = racine?.querySelector?.('.mannequin');
  if (!mq) return;
  const p = id ? emplacementsPossibles(char, id) : null;
  mq.classList.toggle('vise', !!p);
  for (const el of mq.querySelectorAll('.mq-slot')) {
    el.classList.remove(...MARQUES);
    if (p) el.classList.add(`mq-${p[el.dataset.slot]}`);
  }
}

// Mannequin : la silhouette et ses douze emplacements. opts.sel : emplacement choisi (toucher) ;
// opts.porter : objet du sac choisi au toucher, dont on surligne les emplacements possibles.
export function mannequinHtml(char, stats, opts = {}) {
  const eq = char.equipment ?? {};
  const slots = Object.entries(EMPLACEMENTS).map(([slot, e]) => {
    const id = eq[slot]?.id;
    const it = id && ITEMS[id];
    return `<button type="button" class="mq-slot${it ? ' plein' : ''}${opts.sel === slot ? ' sel' : ''}" data-slot="${slot}"${it ? ` data-id="${id}"${attrRarete(id, eq[slot])}` : ''}`
      + ` style="grid-area:${slot}" title="${esc(e.nom)}${it ? ` : ${esc(it.name)}` : ' (vide)'}">`
      + `<span class="ico">${it ? iconeObjet(id, true) : SLOT_ICONS[slot]}</span></button>`;
  }).join('');
  const w = stats.weapon, r = stats.ranged;
  const des = (x, m) => `${x.dice[0]}d${x.dice[1]}${m ? fmtMod(m) : ''}`;
  // L'arc en main (il tient les deux mains) : c'est lui qui attaque, pas les poings.
  const attaque = w.unarmed && r && !stats.offhand
    ? `<span title="${esc(r.weapon.name)}">Tir <b>${fmtMod(r.attack)}</b> · ${des(r.weapon, r.dmgMod)}</span>`
    : `<span title="${esc(w.name)}">Attaque <b>${fmtMod(stats.weaponAttack)}</b> · ${des(w, stats.weaponDmgMod)}${r ? ` · tir ${fmtMod(r.attack)}` : ''}</span>`;
  const corps = persoHtml(char.cls, SILHOUETTE);
  const html = `<div class="mannequin" data-drop="mannequin">${slots}<div class="mq-corps ${corps.cls}" data-perso="${esc(char.cls ?? '')}" style="grid-area:sil">${corps.html}</div></div>
    <div class="mq-stats"><span title="Classe d’armure"><b>CA ${stats.ac}</b></span>${attaque}</div>`;
  if (!opts.porter) return html;
  const t = document.createElement('div');
  t.innerHTML = html;
  surlignerMannequin(t, char, opts.porter);
  return t.innerHTML;
}

// Jauge de poids : capacité = Force × 15 lb ; repères au tiers (encombré) et aux deux tiers (lourdement encombré).
export function jaugeHtml(char) {
  const e = encombrement(char);
  const pct = Math.min(100, (e.poids / e.capacite) * 100);
  const effet = e.etat === 'leger' ? '' : e.desavantage ? ' · vitesse très réduite, attaques désavantagées' : ' · vitesse réduite';
  return `<div class="charge c-${e.etat}" title="Capacité : Force × 15 lb. Encombré au-delà de ${livres(e.seuils[0])} lb, lourdement encombré au-delà de ${livres(e.seuils[1])} lb.">
    <div class="barre"><i style="width:${pct}%"></i><b style="left:33.33%"></b><b style="left:66.67%"></b></div>
    <span><b>${livres(e.poids)}</b> / ${e.capacite} lb · <em>${e.nom}</em>${effet}</span></div>`;
}

// Besace : écrits et objets de quête légers, hors grille et sans poids.
export function besaceHtml(char, sel = null) {
  const b = Object.keys(besace(char));
  if (!b.length) return '';
  return `<div class="besace"><small>Besace</small>${b.map((id) => `<button type="button" class="cell${sel === id ? ' sel' : ''}" data-besace="${id}" title="${esc(nameOf(id))}">${iconeObjet(id)}</button>`).join('')}</div>`;
}

// Ligne de détail d'un objet : taille, poids, pile.
export function gabaritTexte(id) {
  const g = gabarit(id);
  if (g.besace) return 'Besace · ne pèse rien';
  return `${g.w} × ${g.h} case${g.w * g.h > 1 ? 's' : ''} · ${livres(g.lb)} lb${g.pile > 1 ? ` · par ${g.pile}` : ''}`;
}

// ------------------------------------------------------------------ glisser-déposer
// sources : [data-pile] (une pile du sac), [data-take] (un objet de la dépouille), [data-buy] (le stock du marchand),
// [data-slot] (un objet porté, sur le mannequin).
// cibles : .sac-grille (ranger, prendre, acheter, retirer), [data-drop=loot] (déposer), [data-drop=shop] (vendre),
// [data-slot] (équiper), la scène hors des fenêtres (poser au sol : un tas aux pieds du joueur). Ce qu'on porte ne se vend ni ne se dépose : il faut d'abord le ranger dans le sac.
const APPUI_LONG = 250; // ms : au doigt, tenir un objet aussi longtemps le soulève
const BOUGE_DOIGT = 10; // px : un doigt qui bouge plus avant l'appui long fait défiler, il ne soulève rien

export function installBagDrag({ net, game, onSelectCell, onEnd }) {
  let d = null; // glissement en cours

  const source = (t) => t.closest?.('[data-pile], [data-take], [data-buy], [data-slot][data-id]');
  let hint = null; // bulle sous le fantôme : pourquoi l'objet ne va pas là, ou ce que deviennent CA et attaque
  function begin(ev, el) {
    const pile = el.dataset.pile != null ? disposition(game.self)[Number(el.dataset.pile)] : null;
    const slot = el.dataset.slot ?? null;
    const id = pile?.id ?? el.dataset.take ?? el.dataset.buy ?? (slot && el.dataset.id);
    if (!id || id === 'cendre') return null;
    const g = gabarit(id);
    if (g.besace && !pile) return null; // un écrit se prend d'un toucher : il va dans la besace
    const r = el.getBoundingClientRect();
    const fp = pile ? dims(pile) : { w: 1, h: 1 };
    return {
      el, id, slot, from: pile ? 'sac' : slot ? 'slot' : el.dataset.take ? 'loot' : 'shop', i: pile ? Number(el.dataset.pile) : -1,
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
    if (rangRarete(d.id)) { d.ghost.dataset.rar = rarete(d.id); d.ghost.dataset.rang = rangRarete(d.id); }
    d.ghost.innerHTML = grandeIcone(d.id, d.rot) + (d.n > 1 ? `<span class="n">${d.n}</span>` : '');
  }

  function start() {
    d.started = true;
    d.ghost = document.createElement('div');
    d.ghost.className = 'pile-fantome';
    document.body.append(d.ghost);
    document.body.classList.add('glisse');
    d.el.classList.add('levee');
    sonObjet('prendre', d.id);
    if (d.from === 'sac') surlignerMannequin(document.getElementById('bag'), game.self, d.id);
    drawGhost();
  }

  // Case visée dans une grille : le coin haut-gauche de l'objet, le curseur tenant son centre.
  function aim(x, y) {
    d.ghost.style.left = `${x}px`; d.ghost.style.top = `${y}px`;
    document.querySelectorAll('.sac-cible').forEach((n) => n.remove());
    document.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
    document.querySelectorAll('.mq-slot.ok, .mq-slot.ko').forEach((n) => n.classList.remove('ok', 'ko'));
    const under = document.elementFromPoint(x, y);
    const grid = under?.closest('.sac-grille');
    const zone = under?.closest('[data-drop]');
    const slotEl = d.from === 'sac' ? under?.closest('#bag [data-slot]') : null;
    d.target = null;
    showHint(null);
    if (slotEl) {
      // Aperçu côté client (le serveur tranchera) : l'objet va-t-il là, et que deviennent CA et attaque ?
      const slot = slotEl.dataset.slot;
      const raison = refusEchange(game.self, slot, d.id);
      d.target = { kind: 'slot', slot, ok: !raison };
      slotEl.classList.add(raison ? 'ko' : 'ok');
      const ranges = raison ? [] : echange(game.self, slot, d.id).vider.map((s) => game.self.equipment[s].id);
      showHint(raison ?? `${ranges.length ? `${texteRanges(ranges)} · ` : ''}${apercuTexte(game.self, slot, d.id)}`, !raison, x, y);
    } else if (grid) {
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
    } else if (d.from === 'sac' && under?.closest('#game') && under.tagName === 'CANVAS') {
      // Lâché sur la scène, hors de toute fenêtre : posé au sol, aux pieds du personnage.
      d.target = { kind: 'sol' };
      showHint('Poser au sol', true, x, y);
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

  function showHint(text, ok = true, x = 0, y = 0) {
    if (!text) { hint?.remove(); hint = null; return; }
    if (!hint) { hint = document.createElement('div'); hint.className = 'mq-hint'; document.body.append(hint); }
    hint.className = `mq-hint ${ok ? 'ok' : 'ko'}`;
    hint.textContent = text;
    hint.style.left = `${Math.max(8, Math.min(innerWidth - hint.offsetWidth - 8, x - hint.offsetWidth / 2))}px`;
    hint.style.top = `${Math.min(innerHeight - hint.offsetHeight - 8, y + d.cell * ghostSize().h / 2 + 10)}px`;
  }

  function finish(cancel) {
    clearTimeout(d.timer);
    const t = d.target;
    showHint(null);
    document.querySelectorAll('.mq-slot.ok, .mq-slot.ko').forEach((n) => n.classList.remove('ok', 'ko'));
    d.ghost?.remove();
    surlignerMannequin(document.getElementById('bag'), game.self, null);
    document.querySelectorAll('.sac-cible').forEach((n) => n.remove());
    document.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
    document.body.classList.remove('glisse');
    d.el.classList.remove('levee');
    const was = d;
    d = null;
    onEnd?.(); // le sac redessiné pendant le glisser l'est maintenant
    if (cancel || !t) return;
    if (!t.ok && (t.kind === 'sac' || t.kind === 'slot')) sonRefus(); // lâché là où il ne va pas
    else if (t.kind === 'shop' || (was.from === 'shop' && t.kind === 'sac')) sonOr(); // vendre, acheter
    else if (t.kind !== 'slot' && was.from !== 'slot') sonObjet('poser', was.id); // équiper et ôter sonnent à la réponse du serveur
    const at = t.kind === 'sac' ? { x: t.x, y: t.y, rot: was.rot } : null;
    if (was.from === 'sac' && t.kind === 'sac') {
      if (t.ok) net.send({ t: 'bagMove', i: was.i, item: was.id, ...at });
    } else if (was.from === 'sac' && t.kind === 'slot') {
      // Même refusé, l'ordre part : le serveur explique le refus dans le journal.
      annoncerEquipement('equiper', was.id);
      net.send({ t: 'equip', item: was.id, slot: t.slot, i: was.i });
    } else if (was.from === 'slot' && t.kind === 'sac') {
      if (t.ok) { annoncerEquipement('oter', was.id); net.send({ t: 'unequip', slot: was.slot, at }); }
    } else if (was.from === 'sac' && t.kind === 'sol') net.send({ t: 'drop', item: was.id, i: was.i });
    else if (was.from === 'sac' && t.kind === 'loot' && game.loot) net.send({ t: 'put', id: game.loot.id, item: was.id, i: was.i });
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
    if (el.dataset.slot && !el.closest('#bag')) return;
    d = begin(ev, el);
    if (!d || ev.pointerType !== 'touch') return;
    // Au doigt : on attend l'appui long pour soulever l'objet ; d'ici là, un balayage fait défiler.
    d.touch = true;
    d.timer = setTimeout(() => {
      if (!d || d.started) return;
      navigator.vibrate?.(12);
      start();
      d.ghost.classList.add('prise');
      d.held = { x: d.x0, y: d.y0 };
      aim(d.x0, d.y0);
    }, APPUI_LONG);
  });
  // Le défilement est coupé dès que l'objet est soulevé (sinon le navigateur ferait défiler le sac sous le doigt).
  document.addEventListener('touchmove', (ev) => { if (d?.started && d.touch && ev.cancelable) ev.preventDefault(); }, { passive: false });
  document.addEventListener('pointermove', (ev) => {
    if (!d || ev.pointerId !== d.pointer) return;
    if (!d.started) {
      const bouge = Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0);
      if (d.touch) { if (bouge > BOUGE_DOIGT) { clearTimeout(d.timer); d = null; } return; } // balayage : défilement
      if (bouge < 7) return;
      start();
    }
    if (d.held && Math.hypot(ev.clientX - d.held.x, ev.clientY - d.held.y) > BOUGE_DOIGT) d.held = null;
    ev.preventDefault();
    aim(ev.clientX, ev.clientY);
  }, { passive: false });
  document.addEventListener('pointerup', (ev) => {
    if (!d || ev.pointerId !== d.pointer) return;
    if (!d.started) { clearTimeout(d.timer); d = null; return; } // simple toucher : le clic fait le reste
    // Le clic qui suit un glissement ne doit rien déclencher (choisir, prendre, déposer).
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    finish(!!d.held); // soulevé puis relâché sans bouger : on le repose, rien d'autre
  });
  document.addEventListener('pointercancel', () => {
    if (d && !d.started) { clearTimeout(d.timer); d = null; } else if (d) finish(true);
  });
  // Un quart de tour : clic droit ou touche R pendant le glissement.
  document.addEventListener('contextmenu', (ev) => {
    if (d?.touch) { ev.preventDefault(); return; } // l'appui long au doigt n'ouvre pas de menu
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
