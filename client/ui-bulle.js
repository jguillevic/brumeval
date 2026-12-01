// Infobulles de l'interface dans le style du jeu (fond sombre, liseré doré, police du jeu), à la place des infobulles
// natives du navigateur. Tout élément qui a un attribut « title » en profite : au survol, le titre est déplacé dans
// data-tip (ce qui empêche la bulle native), puis affiché dans #ui-tip près du curseur. Rien sur écran tactile.
// Un titre de la forme « Torse : Cotte de mailles » est mis en deux lignes : l'objet en titre, l'emplacement dessous.

const DELAY = 350; // ms avant d'afficher, comme une infobulle native (pas de clignotement en passant la souris)

export function installTooltips(doc = document) {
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
  const show = () => {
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
    const el = e.target.closest?.('[title], [data-tip]');
    if (el === target) return;
    hide();
    if (!el || el.closest('#game')) return; // la scène a sa propre infobulle (#tip)
    textOf(el);
    target = el;
    timer = setTimeout(show, DELAY);
  });
  doc.addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; if (!tip.classList.contains('hidden')) place(); }, { passive: true });
  doc.addEventListener('mouseout', (e) => { if (target && !target.contains(e.relatedTarget)) hide(); });
  for (const ev of ['mousedown', 'keydown', 'wheel']) doc.addEventListener(ev, hide, { passive: true });
  return tip;
}
