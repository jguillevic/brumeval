// La Communion (docs/narration/pitch-introduction.md) : potions, hosties et fioles de la Veille sont coupées de cendre.
// Elles soignent, mais chaque gorgée fait monter une jauge cachée. Ses effets arrivent dans cet ordre :
// la faim, puis un malus de Charisme, puis des PNJ qui ne vous reconnaissent plus, puis la goule.
// On redescend en jeûnant : un peu chaque jour de jeu sans cendre avalée.
// La foi aussi corrompt : chaque repos sous la flamme de la Veille (l'église, seul lieu de repos) fait monter la jauge.
// Les fioles de cendre (shared/rules.js, FIOLES_DEPART) : chaque gorgée coûte un peu de Communion.
// La mort aussi : chaque retour à la Veille rapproche de ce que deviennent les morts mal pleurés (docs/PILIERS.md).

export const COMMUNION_MAX = 100;
export const COMMUNION = {
  potion_soins: 6,   // potion de soins de la Veille
  fiole: 10,         // la fiole d'Aldegonde, au réveil
  gorgee: 3,         // une gorgée de fiole de cendre, en expédition (trois fioles : à peine moins qu'une nuit à la Veille de plus)
  veille: 4,         // dormir sous la flamme de la Veille : on y respire sa cendre, on y prie sans le vouloir
  hostie: 9,         // hostie de cendre (soigne aussi)
  mort: 10,          // revenir à la Veille après la mort : dix morts sans jeûner mènent à la goule
};
export const FAST_PER_DAY = 4; // jeûne : baisse par jour de jeu sans cendre avalée

// Stades : 0 rien, 1 la faim, 2 le teint de cendre (−2 Cha), 3 l'oubli (les PNJ ne vous reconnaissent plus), 4 la goule.
export const STAGES = [
  { at: 0, name: null },
  { at: 25, name: 'La faim', sign: 'Une faim qui ne vient pas du ventre. Le pain n’a plus de goût.' },
  { at: 50, name: 'Le teint de cendre', sign: 'Votre peau a pris la couleur de la cendre. On détourne les yeux (−2 en Charisme).', cha: -2 },
  { at: 75, name: 'L’oubli', sign: 'Les gens vous regardent comme {un inconnu|une inconnue}. Même ceux qui vous parlaient hier.', cha: -2 },
  { at: 100, name: 'La goule', sign: 'Vous avez failli perdre votre visage.' },
];

export function communionStage(c) {
  const v = c?.communion ?? 0;
  let s = 0;
  for (let i = 0; i < STAGES.length; i++) if (v >= STAGES[i].at) s = i;
  return s;
}

// Malus de Charisme dû à la Communion (affiché sur la fiche, appliqué aux scores dérivés).
export const communionCha = (c) => STAGES[communionStage(c)].cha ?? 0;
