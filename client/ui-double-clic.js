// Double-clic du sac et du commerce (équiper, ranger, acheter, vendre).
// Le premier clic redessine le panneau (innerHTML) : l'élément cliqué est détaché du document et l'événement
// « dblclick » qui suit n'atteint jamais l'écouteur du panneau. On reconnaît donc le double-clic sur le deuxième
// « click » (e.detail === 2), dont la cible est la case redessinée au même endroit.
// Au doigt, deux touchers rapides ne valent pas un double-clic : sur téléphone, toucher choisit, puis on agit.

// Deuxième clic rapproché, à la souris ou au stylet.
export const doubleClicSouris = (e) => e.detail === 2 && e.pointerType !== 'touch';

// Sac : { geste, id, ordre } pour un double-clic sur `cible`, ou null (geste : 'equiper' ou 'oter', pour le son).
// Une pile équipable du sac s'équipe à sa place naturelle ; un objet porté du mannequin retourne au sac.
export function ordreDoubleClicSac(cible, equipable) {
  const pile = cible?.closest?.('[data-pile]');
  if (pile && equipable(pile.dataset.id)) {
    return { geste: 'equiper', id: pile.dataset.id, ordre: { t: 'equip', item: pile.dataset.id, i: Number(pile.dataset.pile) } };
  }
  const slot = cible?.closest?.('[data-slot][data-id]');
  if (slot) return { geste: 'oter', id: slot.dataset.id, ordre: { t: 'unequip', slot: slot.dataset.slot } };
  return null;
}

// Commerce : achat d'un objet du marchand, ou vente d'une unité d'une pile du sac. null hors d'une case.
export function ordreDoubleClicCommerce(cible, shopId) {
  const b = cible?.closest?.('[data-buy], [data-pile]');
  if (!b || !shopId) return null;
  if (b.dataset.buy) return { t: 'buy', shop: shopId, item: b.dataset.buy };
  return { t: 'sell', shop: shopId, item: b.dataset.id, i: Number(b.dataset.pile) };
}
