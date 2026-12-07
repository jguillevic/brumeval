// Montée de niveau façon Baldur's Gate, d'après le SRD 5.2.1 adapté : le niveau (et les PV, à la moyenne du dé de vie)
// s'achète en consacrant la cendre à la Veille (shared/cendre.js, server/zone.js consacrer), et chaque niveau gagné
// laisse un choix en attente que le joueur valide dans
// la fenêtre « Niveau N ». Le serveur fait autorité : il refuse tout choix illégal (server/zone.js, message « levelUp »).
// Partagé entre le serveur, le client (fenêtre, fiche) et l'import d'un personnage (shared/online.js).
//
// Choix par niveau :
//   2       : un talent (léger, pour toutes les classes) ;
//   3       : la sous-classe (guerrier Champion, magicien Évocateur, clerc domaine de la Vie) ;
//   4, 8, 12, 16, 19 : amélioration de caractéristique (+2, ou +1/+1, max 20) ou un don général ;
//   autres  : rien à choisir, on prend seulement connaissance des nouveautés.
// Les choix sont rangés dans char.levelUps : { "2": { talent }, "3": { subclass }, "4": { asi: { for: 2 } } | { feat } , "5": {} }.
import {
  ABILITIES, ABILITY_DEFS, ABILITY_LABELS, CLASSES, FEATS, cantripDice, hpMaxFor, maxResources, mod, profBonus,
} from './rules.js';

export const ASI_LEVELS = [4, 8, 12, 16, 19];

export const TALENTS = {
  endurci: { name: 'Endurci', desc: '+1 point de vie maximum par niveau.' },
  pied_leger: { name: 'Pied léger', desc: 'Vous vous déplacez 15 % plus vite.' },
  pas_feutre: { name: 'Pas feutré', desc: 'Les créatures hostiles vous repèrent de 1 case moins loin.' },
};

export const SUBCLASSES = {
  champion: { cls: 'guerrier', name: 'Champion', feature: 'Critique amélioré', desc: 'Vos attaques d’arme sont des coups critiques sur 19 ou 20.' },
  // SRD 5.2.1 : au niveau 3, l'Évocateur a Sort mineur puissant ; Évocation renforcée (+ Int aux dégâts) vient au niveau 10.
  evocateur: { cls: 'magicien', name: 'Évocateur', feature: 'Sort mineur puissant', desc: 'Vos sorts mineurs de dégâts (Trait de feu) infligent la moitié de leurs dégâts même quand ils ratent.' },
  vie: { cls: 'clerc', name: 'Domaine de la Vie', feature: 'Disciple de la Vie', desc: 'Vos sorts de soins rendent 3 PV de plus (2 + niveau du sort).' },
};

export const subclassesFor = (cls) => Object.entries(SUBCLASSES).filter(([, s]) => s.cls === cls).map(([id]) => id);

// Dons généraux proposés à la place d'une amélioration de caractéristique (FEATS[id].general).
export const generalFeatsFor = (cls) => Object.entries(FEATS).filter(([, f]) => f.general && (!f.classes || f.classes.includes(cls))).map(([id]) => id);

export const choiceKind = (level) => (level === 2 ? 'talent' : level === 3 ? 'subclass' : ASI_LEVELS.includes(level) ? 'asi' : null);

const picks = (char) => Object.values(char.levelUps ?? {});
export const subclassOf = (char) => picks(char).find((x) => x.subclass)?.subclass ?? null;
export const hasTalent = (char, id) => picks(char).some((x) => x.talent === id);
export const hasFeat = (char, id) => picks(char).some((x) => x.feat === id);

// Premier niveau atteint dont le choix n'a pas encore été validé (null si rien n'attend).
export function pendingLevel(char) {
  for (let l = 2; l <= (char.level ?? 1); l++) if (!char.levelUps?.[l]) return l;
  return null;
}
export const pendingCount = (char) => {
  let n = 0;
  for (let l = 2; l <= (char.level ?? 1); l++) if (!char.levelUps?.[l]) n++;
  return n;
};

// Caractéristique augmentée par un don (+1, max 20).
export function featAbility(char, featId) {
  const f = FEATS[featId];
  if (!f?.ability) return null;
  return f.ability === 'primary' ? CLASSES[char.cls].primary : f.ability;
}

// Vérifie un choix pour le niveau en attente. Renvoie { ok, error, clean } : clean ne garde que les champs utiles.
export function validateLevelChoice(char, level, choice) {
  const no = (error) => ({ ok: false, error });
  if (!Number.isInteger(level) || level !== pendingLevel(char)) return no('Ce niveau n’attend aucun choix.');
  const c = choice && typeof choice === 'object' && !Array.isArray(choice) ? choice : {};
  const kind = choiceKind(level);
  if (kind === null) return { ok: true, clean: {} };
  if (kind === 'talent') {
    if (!Object.hasOwn(TALENTS, c.talent ?? '')) return no('Talent inconnu.');
    return { ok: true, clean: { talent: c.talent } };
  }
  if (kind === 'subclass') {
    if (!Object.hasOwn(SUBCLASSES, c.subclass ?? '') || SUBCLASSES[c.subclass].cls !== char.cls) return no('Sous-classe impossible pour cette classe.');
    return { ok: true, clean: { subclass: c.subclass } };
  }
  // Amélioration de caractéristique ou don.
  if (c.feat !== undefined) {
    if (!generalFeatsFor(char.cls).includes(c.feat)) return no('Don inconnu ou réservé à une autre classe.');
    if (hasFeat(char, c.feat)) return no('Don déjà pris.');
    return { ok: true, clean: { feat: c.feat } };
  }
  const asi = c.asi && typeof c.asi === 'object' && !Array.isArray(c.asi) ? c.asi : null;
  if (!asi) return no('Choisissez une amélioration de caractéristique ou un don.');
  const entries = Object.entries(asi).filter(([, n]) => n !== 0);
  if (entries.some(([a, n]) => !ABILITIES.includes(a) || !Number.isInteger(n) || n < 1 || n > 2)) return no('Amélioration de caractéristique invalide.');
  if (entries.reduce((s, [, n]) => s + n, 0) !== 2) return no('Répartissez exactement 2 points (+2, ou +1 et +1).');
  if (entries.some(([a, n]) => char.scores[a] + n > 20)) return no('Une caractéristique ne peut dépasser 20.');
  return { ok: true, clean: { asi: Object.fromEntries(entries) } };
}

// Applique un choix validé : enregistrement dans le personnage et effet immédiat sur les scores.
export function applyLevelChoice(char, level, clean) {
  char.levelUps = { ...(char.levelUps ?? {}), [level]: clean };
  if (clean.asi) for (const [a, n] of Object.entries(clean.asi)) char.scores[a] = Math.min(20, char.scores[a] + n);
  const fa = clean.feat && featAbility(char, clean.feat);
  if (fa) char.scores[fa] = Math.min(20, char.scores[fa] + 1);
}

// Import : rejoue les choix enregistrés, dans l'ordre, sur un personnage reconstruit par les règles.
// Le premier choix illégal (ou manquant) et les suivants restent en attente.
export function replayLevelUps(char, raw) {
  char.levelUps = {};
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  for (let l = 2; l <= char.level; l++) {
    const v = validateLevelChoice(char, l, src[l]);
    if (!src[l] || !v.ok) break;
    applyLevelChoice(char, l, v.clean);
  }
  return char;
}

// Libellé court d'un choix (fiche, journal).
export function choiceLabel(char, clean) {
  if (!clean) return '';
  if (clean.talent) return `Talent : ${TALENTS[clean.talent].name}`;
  if (clean.subclass) return `${SUBCLASSES[clean.subclass].name} (${SUBCLASSES[clean.subclass].feature})`;
  if (clean.feat) {
    const fa = featAbility(char, clean.feat);
    return `Don : ${FEATS[clean.feat].name}${fa ? ` (+1 ${ABILITY_LABELS[fa]})` : ''}`;
  }
  if (clean.asi) return Object.entries(clean.asi).map(([a, n]) => `+${n} ${ABILITY_LABELS[a]}`).join(', ');
  return 'Nouveautés notées';
}

// Ce que le niveau `level` apporte : PV gagnés (moyenne SRD du dé de vie) et nouveautés de la classe.
export function levelSummary(char, level) {
  const cls = CLASSES[char.cls];
  const at = (l) => ({ ...char, level: l });
  const hpBefore = hpMaxFor(at(level - 1)), hpAfter = hpMaxFor(at(level));
  const avg = cls.hitDie / 2 + 1;
  const conMod = mod(char.scores.con);
  const news = [];
  if (profBonus(level) > profBonus(level - 1)) news.push(`Bonus de maîtrise : +${profBonus(level)}.`);
  const r0 = maxResources(at(level - 1)), r1 = maxResources(at(level));
  if (r1.slots > r0.slots) news.push(`Emplacements de sorts : ${r1.slots} (+${r1.slots - r0.slots}).`);
  if (r1.actionSurge > r0.actionSurge) news.push('Fougue : deux attaques sans délai ; elle revient après un moment hors combat.');
  if (r1.secondWind > r0.secondWind) news.push(`Second souffle : ${r1.secondWind} utilisations, rendues à la Veille.`);
  // Sorts réservés à un niveau (Fracassement, niveau 3) : annoncés quand ils se débloquent.
  for (const id of Object.values(cls.abilities)) {
    if (ABILITY_DEFS[id]?.minLevel === level) news.push(`Nouveau sort : ${ABILITY_DEFS[id].name}.`);
  }
  if (cls.auto !== 'arme' && cantripDice(level) > cantripDice(level - 1)) news.push(`Sorts mineurs : ${cantripDice(level)} dés de dégâts.`);
  const kind = choiceKind(level);
  if (kind === 'talent') news.push('Un talent à choisir.');
  if (kind === 'subclass') news.push('Votre voie : une sous-classe à choisir.');
  if (kind === 'asi') news.push('Amélioration de caractéristique ou don.');
  return { level, kind, hpGain: hpAfter - hpBefore, hpBefore, hpAfter, hitDie: cls.hitDie, avg, conMod, news };
}
