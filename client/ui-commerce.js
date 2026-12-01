// Fenêtre de commerce façon Baldur's Gate : le stock du marchand et le sac du joueur côte à côte, avec l'or.
// On touche un objet pour le choisir (détail, prix), puis « Acheter » ou « Vendre » : une unité à la fois.
// Le serveur fait autorité (or, stock, distance, horaires) ; il envoie { t: 'shop' } à l'ouverture et à chaque échange.
import { ITEMS } from '../shared/rules.js';
import { icon } from './icons.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const nameOf = (id) => ITEMS[id]?.name ?? id;

export function createShopUi({ net, game, $ }) {
  const box = () => $('#shop');
  const isOpen = () => !!game.shop && !box().classList.contains('hidden');

  function render() {
    const s = game.shop, c = game.self;
    if (!s || !c || !isOpen()) return;
    const sel = game.shopSel;
    if (sel && (sel.side === 'buy' ? !s.stock[sel.id] : !(c.inventory[sel.id] > 0))) game.shopSel = null;
    const cell = (side, id, n, price, no) => `<button type="button" class="cell${no ? ' no' : ''}${game.shopSel?.side === side && game.shopSel.id === id ? ' sel' : ''}" data-${side}="${id}" title="${esc(nameOf(id))}${price != null ? ` — ${price} po` : ''}">${icon(id)}${price != null ? `<span class="pr">${price}</span>` : ''}${n > 1 ? `<span class="n">${n}</span>` : ''}</button>`;
    const empty = (k) => Array.from({ length: k }, () => '<div class="cell empty"></div>');
    const fill = (cells, min) => [...cells, ...empty(Math.max(0, min - cells.length))].join('');
    const theirs = Object.entries(s.stock).map(([id, { n, price }]) => cell('buy', id, n, price, price > c.gold));
    const mine = Object.entries(c.inventory).filter(([, n]) => n > 0)
      .map(([id, n]) => cell('sell', id, n, s.sell?.[id]?.price ?? null, !s.sell?.[id]?.price));
    let detail = '<div class="detail hint">Touchez un objet : son prix, puis acheter ou vendre.</div>';
    const cur = game.shopSel;
    if (cur) {
      const it = ITEMS[cur.id];
      if (cur.side === 'buy') {
        const price = s.stock[cur.id].price, short = price > c.gold;
        detail = `<div class="detail">${icon(cur.id)}<div><b>${esc(it?.name ?? cur.id)} — ${price} po</b><small>${esc(it?.desc ?? '')}</small>${short ? `<small class="short">Il vous manque ${price - c.gold} po.</small>` : ''}</div><button type="button" class="use do-buy"${short ? ' disabled' : ''}>Acheter</button></div>`;
      } else {
        const offer = s.sell?.[cur.id];
        detail = `<div class="detail">${icon(cur.id)}<div><b>${esc(it?.name ?? cur.id)}${offer?.price ? ` — ${offer.price} po` : ''}</b><small>${esc(offer?.no ?? it?.desc ?? '')}</small></div><button type="button" class="use do-sell"${offer?.price ? '' : ' disabled'}>Vendre</button></div>`;
      }
    }
    box().innerHTML = `<div class="bag-head"><b>Commerce</b><span class="gold" title="Vos pièces d'or">${icon('or')}<span>${c.gold}</span><small>po</small></span><button type="button" class="close">Fermer</button></div>
      <div class="xfer">
        <section><h5>${esc(s.name)}</h5><div class="grid">${fill(theirs, 10)}</div></section>
        <section><h5>Votre sac</h5><div class="grid">${fill(mine, 10)}</div></section>
      </div>${detail}
      <p class="xfer-hint">Réputation du bourg : <b>${esc(s.repLabel)}</b> (${s.rep} / 20). Les prix en tiennent compte.</p>`;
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
    if (e.target.closest('.close')) return close(true);
    if (e.target.closest('.do-buy') && game.shopSel) return net.send({ t: 'buy', shop: s.id, item: game.shopSel.id });
    if (e.target.closest('.do-sell') && game.shopSel) return net.send({ t: 'sell', shop: s.id, item: game.shopSel.id });
    const b = e.target.closest('[data-buy], [data-sell]');
    if (!b) return;
    const side = b.dataset.buy ? 'buy' : 'sell', id = b.dataset.buy ?? b.dataset.sell;
    game.shopSel = game.shopSel?.side === side && game.shopSel.id === id ? null : { side, id };
    render();
  });
  // Double-clic : achat ou vente immédiate, comme dans Baldur's Gate.
  box().addEventListener('dblclick', (e) => {
    const s = game.shop, b = e.target.closest('[data-buy], [data-sell]');
    if (!s || !b) return;
    if (b.dataset.buy) net.send({ t: 'buy', shop: s.id, item: b.dataset.buy });
    else net.send({ t: 'sell', shop: s.id, item: b.dataset.sell });
  });

  return { render, close, onMessage, isOpen: () => !!game.shop };
}
