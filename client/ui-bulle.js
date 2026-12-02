// Infobulles de l'interface dans le style du jeu (fond sombre, liseré doré, police du jeu), à la place des infobulles
// natives du navigateur. Tout élément qui a un attribut « title » en profite : au survol, le titre est déplacé dans
// data-tip (ce qui empêche la bulle native), puis affiché dans #ui-tip près du curseur. Rien sur écran tactile.
// Un titre de la forme « Torse : Cotte de mailles » est mis en deux lignes : l'objet en titre, l'emplacement dessous.

import { RARETES, nomRarete } from '../shared/raretes.js';

const DELAY = 350; // ms avant d'afficher, comme une infobulle native (pas de clignotement en passant la souris)

// opts.fiche(id) → fiche de l'objet (shared/fiche-objet.js) : un élément qui désigne un objet (data-fiche, data-id ou
// data-besace) affiche sa fiche complète (dégâts, CA, effet, poids, valeur, comparaison) au lieu de son seul titre.
export function installTooltips(doc = document, opts = {}) {
  if (matchMedia?.('(hover: none)').matches) return null;
  const tip = doc.createElement('div');
  tip.id = 'ui-tip';
  tip.className = 'hidden';
  tip.setAttribute('role', 'tooltip');
  doc.body.append(tip);
  let target = null, timer = 0, mx = 0, my = 0;

  const textOf = (el) => {
    if (el.hasAttribute('title')) { // on le garde pour l'accessibilité, sans déclencher la bulle native
      el.dataset.tip = el.getAttribute('title');
      if (!el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', el.dataset.tip);
      el.removeAttribute('title');
    }
    return el.dataset.tip ?? '';
  };
  const place = () => {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = mx + 14, y = my + 20;
    if (x + w > innerWidth - 8) x = Math.max(8, mx - w - 10);
    if (y + h > innerHeight - 8) y = Math.max(8, my - h - 12);
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  };
  const el = (tag, cls, text) => Object.assign(doc.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
  // Section « Si vous l'équipez » : ce qui change, avant → après, en vert (mieux) ou en rouge (moins bien).
  const showImpact = (im) => {
    const sec = el('div', 'impact');
    sec.append(el('h4', null, im.titre));
    if (im.refus) sec.append(el('p', 'refus', im.refus));
    else if (!im.lignes.length) sec.append(el('p', 'rien', 'Rien ne change.'));
    for (const l of im.lignes) {
      const row = el('div', `ligne ${l.sens > 0 ? 'mieux' : l.sens < 0 ? 'moins' : ''}`);
      row.append(el('span', 'k', l.k), el('span', 'avant', l.avant), el('span', 'fl', '→'), el('span', 'apres', l.apres));
      sec.append(row);
    }
    return sec;
  };
  const showFiche = (f) => {
    const dl = el('dl', 'fiche');
    dl.append(...f.lignes.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)]));
    const rang = f.rarete ? RARETES.indexOf(f.rarete) : 0;
    tip.dataset.rar = rang ? f.rarete : '';
    tip.dataset.rang = rang || '';
    tip.replaceChildren(el('b', null, f.titre), el('span', 'sous', f.sous),
      ...(rang ? [el('span', 'rar', nomRarete(f.rarete))] : []),
      ...(f.lignes.length ? [dl] : []),
      ...(f.effet ? [el('p', 'effet', f.effet)] : []),
      ...(f.impact ? [showImpact(f.impact)] : f.compare ? [el('p', 'compare', f.compare)] : []),
      ...f.alertes.map((a) => el('p', 'alerte', a)),
      ...(f.desc ? [el('p', 'desc', f.desc)] : []));
    tip.classList.add('riche');
  };
  const show = () => {
    const id = target && (target.dataset.fiche ?? target.dataset.id ?? target.dataset.besace);
    const f = id && opts.fiche?.(id, target.dataset.slot ?? null); // data-slot : objet porté sur le mannequin
    if (f) { textOf(target); showFiche(f); tip.classList.remove('hidden'); place(); return; }
    tip.classList.remove('riche');
    tip.dataset.rar = ''; tip.dataset.rang = '';
    const text = target && textOf(target);
    if (!text) return;
    const i = text.indexOf(' : ');
    const [head, sub] = i > 0 && i < 24 ? [text.slice(i + 3), text.slice(0, i)] : [text, ''];
    tip.replaceChildren(Object.assign(doc.createElement('b'), { textContent: head }),
      ...(sub ? [Object.assign(doc.createElement('span'), { textContent: sub })] : []));
    tip.classList.remove('hidden');
    place();
  };
  const hide = () => { clearTimeout(timer); target = null; tip.classList.add('hidden'); };

  doc.addEventListener('mouseover', (e) => {
    const over = e.target.closest?.('[title], [data-tip], [data-fiche]');
    if (over === target) return;
    hide();
    if (!over || over.closest('#game')) return; // la scène a sa propre infobulle (#tip)
    textOf(over);
    target = over;
    timer = setTimeout(show, DELAY);
  });
  doc.addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; if (!tip.classList.contains('hidden')) place(); }, { passive: true });
  doc.addEventListener('mouseout', (e) => { if (target && !target.contains(e.relatedTarget)) hide(); });
  for (const ev of ['mousedown', 'keydown', 'wheel']) doc.addEventListener(ev, hide, { passive: true });
  return tip;
}
