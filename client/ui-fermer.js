// Bouton « Fermer » : le seul de l'interface (sac, fiche, journal, commerce, fouille, carte, lecture, niveau, pauses,
// partie en ligne). Une croix claire sur le rouge sang du thème (--blood), même taille partout (36 px, 44 px au doigt),
// toujours à 12 px du coin haut-droit du cadre du panneau (positionnée en absolu). Style : .fermer dans client/style.css.
// Les panneaux qui lisent les clics par délégation reconnaissent le bouton à sa classe (closest('.fermer')).

export const FERMER_TITRE = 'Fermer (Échap)';
export const FERMER_LABEL = 'Fermer';

// Croix dessinée (et non le caractère ×, dont la taille et la graisse changent d'une police à l'autre).
const CROIX = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

const attr = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// En HTML (panneaux rendus par innerHTML). opts.classe : classes en plus (ex. 'd-fermer') ; opts.data : attributs data-*
// sans valeur (ex. 'desel') ; opts.titre et opts.label : infobulle et nom accessible, si le bouton ne ferme pas le panneau.
export function boutonFermerHtml({ titre = FERMER_TITRE, label = FERMER_LABEL, classe = '', data = '' } = {}) {
  const extra = data ? ` data-${data}` : '';
  return `<button type="button" class="fermer${classe ? ` ${classe}` : ''}"${extra} title="${attr(titre)}" aria-label="${attr(label)}">${CROIX}</button>`;
}

// En élément DOM, avec son action au clic.
export function boutonFermer(onClick, opts = {}) {
  const t = document.createElement('template');
  t.innerHTML = boutonFermerHtml(opts);
  const b = t.content.firstElementChild;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
