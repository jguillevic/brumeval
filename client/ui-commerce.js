// Fenêtre de commerce façon Baldur's Gate : le stock du marchand et le sac du joueur côte à côte, avec la cendre.
// On touche un objet pour le choisir (détail, prix), puis « Acheter » ou « Vendre » : une unité à la fois.
// Le sac est la grille de client/ui-sac.js : on peut aussi glisser un objet du marchand vers une case du sac (achat),
// ou une pile du sac vers le marchand (vente d'une unité).
// Le serveur fait autorité (or, stock, distance, horaires) ; il envoie { t: 'shop' } à l'ouverture et à chaque échange.
import { ITEMS } from '../shared/rules.js';
import { attrRarete } from '../shared/raretes.js';
import { cendres } from '../shared/cendre.js';
import { iconeObjet } from './icones-objets.js';
import { boutonFermerHtml } from './ui-fermer.js';
import { gabaritTexte, grilleHtml, jaugeHtml } from './ui-sac.js';
import { disposition, refusAjout } from '../shared/inventaire.js';
import { doubleClicSouris, ordreDoubleClicCommerce } from './ui-double-clic.js';
import { cleFocus, rendreFocus } from './ui-focus.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const nameOf = (id) => ITEMS[id]?.name ?? id;

// Bourse de cendre, en tête du sac, de la fouille et du commerce.
export const bourseHtml = (c) => `<span class="bourse" title="La cendre qui se souvient : le bourg la prend en paiement, et brûlée sous la Veille, elle vous rend ce que la mort vous a pris. Elle ne pèse rien.">${iconeObjet('cendre')}<span>${c.cendre}</span><small>${c.cendre > 1 ? 'cendres' : 'cendre'}</small></span>`;

export function createShopUi({ net, game, $, touch = false }) {
  const box = () => $('#shop');
  const isOpen = () => !!game.shop && !box().classList.contains('hidden');

  function render() {
    const s = game.shop, c = game.self;
    if (!s || !c || !isOpen()) return;
    const sel = game.shopSel;
    if (sel && (sel.side === 'buy' ? !s.stock[sel.id] : !(c.inventory[sel.id] > 0))) game.shopSel = null;
    // Pile vendue jusqu'au bout : on garde l'objet choisi, sur une autre pile s'il en reste.
    else if (sel?.side === 'sell' && disposition(c)[sel.i]?.id !== sel.id) sel.i = disposition(c).findIndex((e) => e.id === sel.id);
    const cell = (side, id, n, price, no) => `<button type="button" class="cell${no ? ' no' : ''}${game.shopSel?.side === side && game.shopSel.id === id ? ' sel' : ''}" data-${side}="${id}" data-fiche="${id}"${attrRarete(id)} title="${esc(nameOf(id))}${price != null ? ` — ${cendres(price)}` : ''}">${iconeObjet(id)}${price != null ? `<span class="pr">${price}</span>` : ''}${n > 1 ? `<span class="n">${n}</span>` : ''}</button>`;
    const empty = (k) => Array.from({ length: k }, () => '<div class="cell empty"></div>');
    const fill = (cells, min) => [...cells, ...empty(Math.max(0, min - cells.length))].join('');
    const theirs = Object.entries(s.stock).map(([id, { n, price }]) => cell('buy', id, n, price, price > c.cendre));
    let detail = `<div class="detail hint">${touch ? 'Touchez un objet : son prix, puis acheter ou vendre.' : 'Cliquez sur un objet : son prix, puis acheter ou vendre. Double-clic : achat ou vente immédiate.'}</div>`;
    const cur = game.shopSel;
    if (cur) {
      const it = ITEMS[cur.id];
      if (cur.side === 'buy') {
        const price = s.stock[cur.id].price, short = price > c.cendre;
        // Le sac doit pouvoir le recevoir (place, poids) : le serveur refusera sinon.
        const full = !short && refusAjout(c, cur.id);
        detail = `<div class="detail"${attrRarete(cur.id)}>${iconeObjet(cur.id)}<div><b>${esc(it?.name ?? cur.id)} — ${cendres(price)}</b><small class="gab">${gabaritTexte(cur.id)}</small><small>${esc(it?.desc ?? '')}</small>${short ? `<small class="short">Il vous manque ${cendres(price - c.cendre)}.</small>` : ''}${full ? `<small class="short">${esc(full)}</small>` : ''}</div><button type="button" class="use do-buy"${short || full ? ' disabled' : ''}>Acheter</button></div>`;
      } else {
        const offer = s.sell?.[cur.id];
        detail = `<div class="detail"${attrRarete(cur.id)}>${iconeObjet(cur.id)}<div><b>${esc(it?.name ?? cur.id)}${offer?.price ? ` — ${cendres(offer.price)}` : ''}</b><small class="gab">${gabaritTexte(cur.id)}</small><small>${esc(offer?.no ?? it?.desc ?? '')}</small></div><button type="button" class="use do-sell"${offer?.price ? '' : ' disabled'}>Vendre</button></div>`;
      }
    }
    const focus = cleFocus(box()); // le focus clavier revient au même contrôle après le redessin (ui-focus.js)
    box().innerHTML = `<div class="bag-head"><b>Commerce</b>${bourseHtml(c)}${boutonFermerHtml()}</div>
      <div class="xfer">
        <section data-drop="shop"><h5>${esc(s.name)}</h5><div class="grid">${fill(theirs, 10)}</div></section>
        <section><h5>Votre sac</h5>${grilleHtml(c, { sel: game.shopSel?.side === 'sell' ? game.shopSel.i : null, price: (id) => s.sell?.[id]?.price ?? null, no: (id) => !s.sell?.[id]?.price })}${jaugeHtml(c)}</section>
      </div>${detail}
      <p class="xfer-hint">Réputation du bourg : <b>${esc(s.repLabel)}</b> (${s.rep} / 20). Les prix en tiennent compte.</p>`;
    rendreFocus(box(), focus);
  }

  function close(tellServer) {
    if (tellServer && game.shop) net.send({ t: 'closeShop' });
    game.shop = null; game.shopSel = null;
    box().classList.add('hidden');
  }

  // Ouverte, mise à jour ou fermée par le serveur.
  function onMessage(m) {
    if (m.closed) { if (game.shop) close(false); return; }
    if (game.shop?.id !== m.id) game.shopSel = null;
    game.shop = m;
    box().classList.remove('hidden');
    render();
  }

  box().addEventListener('click', (e) => {
    const s = game.shop;
    if (!s) return;
    if (e.target.closest('.fermer')) return close(true);
    if (e.target.closest('.do-buy') && game.shopSel) return net.send({ t: 'buy', shop: s.id, item: game.shopSel.id });
    if (e.target.closest('.do-sell') && game.shopSel) return net.send({ t: 'sell', shop: s.id, item: game.shopSel.id, i: game.shopSel.i });
    // Double-clic (souris) : achat ou vente immédiate, comme dans Baldur's Gate. Le premier clic a choisi l'objet ;
    // le second (redessiné entre-temps, d'où e.detail plutôt que dblclick, voir ui-double-clic.js) l'échange.
    const dbl = doubleClicSouris(e) && ordreDoubleClicCommerce(e.target, s.id);
    if (dbl) return net.send(dbl);
    const b = e.target.closest('[data-buy], [data-pile]');
    if (!b) return;
    const side = b.dataset.buy ? 'buy' : 'sell', id = b.dataset.buy ?? b.dataset.id;
    const i = side === 'sell' ? Number(b.dataset.pile) : -1;
    game.shopSel = game.shopSel?.side === side && game.shopSel.id === id && game.shopSel.i === i ? null : { side, id, i };
    render();
  });
  return { render, close, onMessage, isOpen: () => !!game.shop };
}
