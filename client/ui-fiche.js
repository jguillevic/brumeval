// Rendu HTML de la fiche d'un objet (shared/fiche-objet.js), une seule source pour l'infobulle au survol
// (client/ui-bulle.js) et pour le panneau de détail du sac (client/main.js, sur téléphone comme sur PC).
// Pur (des chaînes, pas de navigateur) : test/fiche-objet.test.js.

import { RARETES, nomRarete } from '../shared/raretes.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const tag = (t, cls, text) => `<${t}${cls ? ` class="${cls}"` : ''}>${esc(text)}</${t}>`;

// Section « Si vous l'équipez / l'ôtez » : ce qui change, avant → après, en vert (mieux) ou en rouge (moins bien).
export function impactHtml(im) {
  const lignes = im.lignes.map((l) => `<div class="ligne${l.sens > 0 ? ' mieux' : l.sens < 0 ? ' moins' : ''}">`
    + `${tag('span', 'k', l.k)}${tag('span', 'avant', l.avant)}<span class="fl">→</span>${tag('span', 'apres', l.apres)}</div>`);
  return `<div class="impact">${tag('h4', null, im.titre)}`
    + `${im.refus ? tag('p', 'refus', im.refus) : !im.lignes.length ? tag('p', 'rien', 'Rien ne change.') : ''}${lignes.join('')}</div>`;
}

// La fiche entière : titre, sorte, caractéristiques, effet, ce que l'équiper changerait, alertes, description.
// opts.titre === false : sans le titre (le détail du sac l'écrit lui-même, à côté de l'icône).
export function ficheHtml(f, opts = {}) {
  const dl = f.lignes.length ? `<dl class="fiche">${f.lignes.map(([k, v]) => tag('dt', null, k) + tag('dd', null, v)).join('')}</dl>` : '';
  return (opts.titre === false ? '' : tag('b', null, f.titre)) + tag('span', 'sous', f.sous)
    + (f.rarete && RARETES.indexOf(f.rarete) > 0
      ? `<span class="rar" data-rar="${f.rarete}" data-rang="${RARETES.indexOf(f.rarete)}">${esc(nomRarete(f.rarete))}</span>` : '') + dl
    + (f.effet ? tag('p', 'effet', f.effet) : '')
    + (f.impact ? impactHtml(f.impact) : f.compare ? tag('p', 'compare', f.compare) : '')
    + f.alertes.map((a) => tag('p', 'alerte', a)).join('')
    + (f.desc ? tag('p', 'desc', f.desc) : '');
}
