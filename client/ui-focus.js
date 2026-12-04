// Focus clavier à travers un redessin. Les panneaux (sac, commerce, création de personnage) se reconstruisent en entier
// (innerHTML, replaceChildren) : l'élément qui avait le focus disparaît et le focus retombe sur <body>. Au clavier, il
// faudrait alors tout retraverser avec Tab, et Entrée repartirait au jeu (ouvrir le chat).
// On retient le contrôle par ses attributs stables (data-*, sinon aria-label, sinon sa première classe), puis on rend le
// focus à son remplaçant. Un focus donné par programme ne montre l'anneau (:focus-visible) que si le joueur était au
// clavier : après un clic de souris, rien ne s'allume.

const esc = (v) => String(v).replace(/["\\]/g, '\\$&');

// Sélecteur qui retrouve `el` après redessin, ou null s'il n'a rien de stable.
export function selecteurStable(el) {
  if (!el?.tagName) return null;
  const tag = el.tagName.toLowerCase();
  if (el.id) return `[id="${esc(el.id)}"]`;
  // data-tip (et l'aria-label d'un bouton sans texte) est posé après coup par l'infobulle (ui-bulle.js) : pas stable.
  const sel = (a) => (a.value === '' ? `[${a.name}]` : `[${a.name}="${esc(a.value)}"]`);
  const data = [...el.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-tip');
  if (data.length) return tag + data.map(sel).join('');
  const label = el.getAttributeNode('aria-label');
  if (label && !el.hasAttribute('data-tip')) return tag + sel(label);
  const classe = el.classList?.[0];
  return classe ? `${tag}.${classe}` : null;
}

// Clé du contrôle qui a le focus dans `conteneur` (null si le focus est ailleurs).
export function cleFocus(conteneur, actif = document.activeElement) {
  if (!actif || actif === conteneur || !conteneur?.contains(actif)) return null;
  return selecteurStable(actif);
}

// Rend le focus au contrôle de même clé, s'il existe encore (sans faire défiler le panneau).
export function rendreFocus(conteneur, cle) {
  if (!cle) return;
  const cible = conteneur.querySelector(cle);
  if (cible && cible !== document.activeElement) cible.focus({ preventScroll: true });
}

// Redessine `conteneur` avec `rendu()` en gardant le focus clavier sur le même contrôle.
export function garderFocus(conteneur, rendu) {
  const cle = cleFocus(conteneur);
  rendu();
  rendreFocus(conteneur, cle);
}
