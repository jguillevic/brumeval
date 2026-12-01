// Règles de jeu, d'après le System Reference Document 5.2.1 (D&D 2024),
// adaptées au temps réel. Voir LICENSE-SRD.md pour l'attribution CC-BY-4.0.
// Ce fichier est partagé entre le serveur (qui fait autorité) et le client (affichage).

import PORTRAIT_DOC from '../client/assets/portraits/index.json' with { type: 'json' };

export const ABILITIES = ['for', 'dex', 'con', 'int', 'sag', 'cha'];
export const ABILITY_LABELS = {
  for: 'Force', dex: 'Dextérité', con: 'Constitution',
  int: 'Intelligence', sag: 'Sagesse', cha: 'Charisme',
};

export const mod = (score) => Math.floor((score - 10) / 2);
export const profBonus = (level) => 2 + Math.floor((level - 1) / 4);
export const fmtMod = (m) => (m >= 0 ? `+${m}` : `${m}`);

// Achat de points standard (27 points, scores de 8 à 15).
export const POINT_BUY_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINT_BUY_BUDGET = 27;

// Seuils d'expérience par niveau (SRD 5.2.1).
export const XP_TABLE = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
  85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
export const MAX_LEVEL = 20;
export const levelForXp = (xp) => {
  let lvl = 1;
  while (lvl < MAX_LEVEL && xp >= XP_TABLE[lvl]) lvl++;
  return lvl;
};

// --- Espèces -----------------------------------------------------------------
export const SPECIES = {
  humain: { name: 'Humain', trait: 'Ingénieux : une inspiration héroïque par repos long (relance automatique d\'une attaque ratée).' },
  elfe: { name: 'Elfe', trait: 'Sens aiguisés : les créatures hostiles vous repèrent de moins loin (−2 cases).' },
  nain: { name: 'Nain', trait: 'Robustesse naine : +1 point de vie par niveau. Résistance au poison.' },
  orc: { name: 'Orc', trait: 'Endurance implacable : une fois par repos long, vous tombez à 1 PV au lieu de mourir.' },
};

// --- Historiques (caractéristiques + don d'origine) --------------------------
export const BACKGROUNDS = {
  acolyte: { name: 'Acolyte', abilities: ['int', 'sag', 'cha'], feat: 'initie_clerc' },
  criminel: { name: 'Criminel', abilities: ['dex', 'con', 'int'], feat: 'vigilant' },
  sage: { name: 'Sage', abilities: ['con', 'int', 'sag'], feat: 'initie_magicien' },
  soldat: { name: 'Soldat', abilities: ['for', 'dex', 'con'], feat: 'attaquant_sauvage' },
};

export const FEATS = {
  initie_clerc: { name: 'Initié à la magie (clerc)', desc: 'Lance Soins une fois par repos long sans dépenser d\'emplacement.' },
  initie_magicien: { name: 'Initié à la magie (magicien)', desc: 'Lance Projectile magique une fois par repos long sans dépenser d\'emplacement.' },
  vigilant: { name: 'Vigilant', desc: 'Adaptation temps réel : vos actions se rechargent 10 % plus vite.' },
  attaquant_sauvage: { name: 'Attaquant sauvage', desc: 'Lancez deux fois les dégâts de vos attaques d\'arme et gardez le meilleur.' },
};

// --- Armes (avec maîtrise d'arme, règle 2024) --------------------------------
// Portées en cases (1 case ≈ 1,5 m) : celles des armes à distance sont réduites par rapport au SRD (80/320 pieds)
// pour tenir dans l'écran ; au-delà de range et jusqu'à long, l'attaque est désavantagée.
// props : finesse (Force ou Dextérité, la meilleure), munitions et chargement (arme à distance, Dextérité).
// proj : projectile dessiné par le client (client/scene.js).
export const WEAPONS = {
  epee_longue: { name: 'Épée longue', dice: [1, 8], dmgType: 'tranchant', mastery: 'sape', range: 1.6 },
  masse: { name: 'Masse d\'armes', dice: [1, 6], dmgType: 'contondant', mastery: 'sape', range: 1.6 },
  baton: { name: 'Bâton', dice: [1, 6], dmgType: 'contondant', mastery: 'renversement', range: 1.6 },
  dague: { name: 'Dague', dice: [1, 4], dmgType: 'perforant', mastery: 'entaille', range: 1.6, props: ['finesse', 'legere'] },
  rapiere: { name: 'Rapière', dice: [1, 8], dmgType: 'perforant', mastery: 'vexation', range: 1.6, props: ['finesse'] },
  arc_court: { name: 'Arc court', dice: [1, 6], dmgType: 'perforant', mastery: 'vexation', range: 10, long: 16,
    props: ['munitions', 'deux_mains'], ranged: true, proj: 'fleche' },
  arbalete_legere: { name: 'Arbalète légère', dice: [1, 8], dmgType: 'perforant', mastery: 'ralentissement', range: 10, long: 16,
    props: ['munitions', 'chargement', 'deux_mains'], ranged: true, proj: 'carreau' },
};

export const MASTERIES = {
  sape: 'Sape : la prochaine attaque de la cible est désavantagée.',
  renversement: 'Renversement : la cible doit réussir un jet de Constitution ou tomber à terre (1,5 s).',
  vexation: 'Vexation : votre prochaine attaque contre la même cible a l’avantage.',
  ralentissement: 'Ralentissement : la cible avance moins vite pendant 2 s.',
  entaille: 'Entaille : sans effet en temps réel (l’attaque supplémentaire est déjà comprise dans le rythme).',
};

// Arme à distance (SRD 5.2.1) : attaque à la Dextérité. Finesse : la meilleure de Force et Dextérité.
export function weaponAbility(char, w) {
  if (w.ranged) return 'dex';
  if (w.props?.includes('finesse')) return mod(char.scores.dex) > mod(char.scores.for) ? 'dex' : 'for';
  return 'for';
}

// --- Classes -----------------------------------------------------------------
// Emplacements de sorts des lanceurs complets, niveaux 1 à 5 (simplifiés en réserve unique).
const FULL_CASTER_SLOTS = [2, 3, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22];

export const CLASSES = {
  guerrier: {
    name: 'Guerrier', hitDie: 10, primary: 'for',
    armor: { name: 'Cotte de mailles + bouclier', base: 16, dexMax: 0, shield: 2 },
    weapon: 'epee_longue', auto: 'arme',
    abilities: { 1: 'second_souffle', 2: 'fougue' },
    slots: () => 0,
    desc: 'Combattant au corps à corps, solide et endurant. Le rempart du groupe.',
  },
  magicien: {
    name: 'Magicien', hitDie: 6, primary: 'int',
    armor: { name: 'Robe', base: 10, dexMax: 99, shield: 0 },
    weapon: 'baton', auto: 'trait_de_feu',
    abilities: { 1: 'projectile_magique', 2: 'mains_brulantes', 3: 'fracassement', 4: 'arme' },
    slots: (lvl) => FULL_CASTER_SLOTS[lvl - 1],
    desc: 'Lanceur de sorts fragile qui frappe à distance. Dégâts élevés.',
  },
  clerc: {
    name: 'Clerc', hitDie: 8, primary: 'sag',
    armor: { name: 'Chemise de mailles + bouclier', base: 13, dexMax: 2, shield: 2 },
    weapon: 'masse', auto: 'arme',
    abilities: { 1: 'flamme_sacree', 2: 'soins' },
    slots: (lvl) => FULL_CASTER_SLOTS[lvl - 1],
    desc: 'Prêtre combattant : soigne ses alliés et brûle les morts-vivants.',
  },
};

// --- Capacités ---------------------------------------------------------------
// kind : weapon | spell_attack | spell_save | auto_hit | heal | self_heal | surge | area
// Une action d'arme avec item (tir à l'arc…) n'est proposée que si l'objet est dans le sac ; elle tire une fois
// et devient l'attaque automatique contre cette cible, jusqu'au prochain clic sur un ennemi.
// area : sort de zone ciblé au sol ; shape cone (size = longueur, depuis le lanceur, vers le point visé)
// ou circle (size = rayon, centré sur le point visé, à range cases au plus). Jet de sauvegarde, moitié si réussi.
export const ACTION_COOLDOWN = 2.0; // secondes, équivalent temps réel d'un round de 6 s
export const CONE_HALF_ANGLE = Math.atan(0.5); // cône du SRD : aussi large au bout que long
export const ABILITY_DEFS = {
  arme: { name: 'Attaque', kind: 'weapon' },
  tir_arc: { name: 'Tir à l\'arc', kind: 'weapon', weapon: 'arc_court', item: 'arc_court' },
  tir_arbalete: { name: 'Tir à l\'arbalète', kind: 'weapon', weapon: 'arbalete_legere', item: 'arbalete_legere' },
  mains_brulantes: { name: 'Mains brûlantes', kind: 'area', shape: 'cone', size: 3, save: 'dex', dice: [3, 6], dmgType: 'feu', cost: 'slot', fx: 'feu' },
  fracassement: { name: 'Fracassement', kind: 'area', shape: 'circle', size: 2, range: 12, save: 'con', dice: [3, 8], dmgType: 'tonnerre',
    cost: 'slot', slotCost: 2, fx: 'tonnerre', desc: 'Sort du 2e niveau : coûte deux emplacements de la réserve.' },
  trait_de_feu: { name: 'Trait de feu', kind: 'spell_attack', dice: [1, 10], dmgType: 'feu', range: 10, cantrip: true },
  flamme_sacree: { name: 'Flamme sacrée', kind: 'spell_save', save: 'dex', dice: [1, 8], dmgType: 'radiant', range: 10, cantrip: true },
  projectile_magique: { name: 'Projectile magique', kind: 'auto_hit', darts: 3, dice: [1, 4], bonus: 1, dmgType: 'force', range: 10, cost: 'slot', freeFeat: 'initie_magicien' },
  soins: { name: 'Soins', kind: 'heal', dice: [2, 8], range: 1.8, cost: 'slot', freeFeat: 'initie_clerc', ally: true },
  second_souffle: { name: 'Second souffle', kind: 'self_heal', dice: [1, 10], cost: 'secondWind', instant: true },
  fougue: { name: 'Fougue', kind: 'surge', cost: 'actionSurge', instant: true },
  potion: { name: 'Potion de soins', kind: 'potion', dice: [2, 4], bonus: 2, instant: true },
};

export const ITEMS = {
  potion_soins: { name: 'Potion de soins', desc: 'Rend 2d4+2 PV. Les prêtres de la Veille la coupent de cendre : « pour que le corps se souvienne d\'être vivant ».' },
  dent_loup: { name: 'Croc de loup', desc: 'Usé jusqu\'à la racine. Ces loups ont rongé des os qui se débattaient.' },
  os_grave: { name: 'Os gravé', desc: 'Sept encoches, puis le même signe répété jusqu\'au bout de l\'os. Les frères du Glas comptaient ainsi les coups de cloche.' },
  eclat_cloche: { name: 'Éclat de bronze', desc: 'Un morceau de cloche, froid au toucher. Approché de l\'oreille, il ne fait aucun bruit, ce qui est étrange pour du bronze.' },
  tablier_aubin: { name: 'Tablier de forgeron', quest: true, desc: 'Un tablier de cuir brun, trop grand, brûlé à la poche gauche. Il sent encore la forge, et autre chose, de plus froid.' },
  lettre_regent: { name: 'Lettre scellée du régent', quest: true, readable: true, desc: "Une lettre pliée en quatre, au cachet de cire rouge brisé. On l'a trouvée sur vous, sous la neige du col." },
  carnet_anselme: { name: 'Carnet de Frère Anselme', desc: 'Un carnet aux pages collées par la cendre. La dernière phrase s\'arrête au milieu.', readable: true },
  arc_court: { name: 'Arc court', weapon: 'arc_court', desc: 'Arc de chasse en if, corde graissée. Dans le sac, il ajoute l’action « Tir à l’arc » (1d6 perforant, Dextérité). On ramasse ses flèches après le combat.' },
  arbalete_legere: { name: 'Arbalète légère', weapon: 'arbalete_legere', desc: 'Une arbalète de guet, au cric usé. Dans le sac, elle ajoute l’action « Tir à l’arbalète » (1d8 perforant, Dextérité, ralentit la cible).' },
};

// Arme à distance de départ, selon la classe (le magicien a ses sorts).
const START_RANGED = { guerrier: 'arc_court', clerc: 'arbalete_legere' };

// --- Portraits (choisis à la création) ---------------------------------------
// Seule source : client/assets/portraits/index.json (id, fichier, espèces, genre, classes conseillées, PNJ attribué,
// auteur, licence). Les portraits proposés aux joueurs sont ceux qui ne sont attribués à aucun PNJ.
export const PORTRAIT_INDEX = PORTRAIT_DOC.portraits ?? [];
export const PORTRAITS = Object.fromEntries(PORTRAIT_INDEX.filter((p) => !p.npc).map((p) => [p.id, p]));

// Portrait par défaut (personnages créés avant les portraits, ou sans choix) : même espèce et classe conseillée,
// sinon même espèce, sinon le premier.
export function defaultPortrait(char) {
  const list = Object.values(PORTRAITS);
  const sp = (p) => (p.species ?? []).includes(char?.species);
  const cl = (p) => (p.classes ?? []).includes(char?.cls);
  return (list.find((p) => sp(p) && cl(p)) ?? list.find(sp) ?? list[0])?.id ?? null;
}
export const portraitOf = (char) => (Object.hasOwn(PORTRAITS, char?.portrait ?? '') ? char.portrait : defaultPortrait(char));

// --- Création et dérivation ----------------------------------------------------
export function pointBuyCost(scores) {
  return ABILITIES.reduce((sum, a) => sum + (POINT_BUY_COST[scores[a]] ?? Infinity), 0);
}

export function validateCreation(input) {
  const errors = [];
  const name = String(input.name ?? '').trim();
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' -]{2,17}$/.test(name)) errors.push('Nom : 3 à 18 lettres.');
  if (!SPECIES[input.species]) errors.push('Espèce inconnue.');
  if (!CLASSES[input.cls]) errors.push('Classe inconnue.');
  const bg = BACKGROUNDS[input.background];
  if (!bg) errors.push('Historique inconnu.');
  if (input.portrait != null && !Object.hasOwn(PORTRAITS, input.portrait)) errors.push('Portrait inconnu.');
  const base = input.scores ?? {};
  if (ABILITIES.some((a) => !Number.isInteger(base[a]) || base[a] < 8 || base[a] > 15)) errors.push('Scores : entre 8 et 15.');
  else if (pointBuyCost(base) > POINT_BUY_BUDGET) errors.push(`Achat de points : ${POINT_BUY_BUDGET} points maximum.`);
  if (bg) {
    const b = input.bonus ?? {};
    if (b.mode === 'trois') { /* +1 / +1 / +1 */ }
    else if (!(bg.abilities.includes(b.plus2) && bg.abilities.includes(b.plus1) && b.plus2 !== b.plus1)) {
      errors.push('Bonus d\'historique : choisissez +2 et +1 parmi les caractéristiques de l\'historique.');
    }
  }
  return { ok: errors.length === 0, errors, name };
}

export function finalScores(input) {
  const s = { ...input.scores };
  const bg = BACKGROUNDS[input.background];
  if (input.bonus?.mode === 'trois') bg.abilities.forEach((a) => { s[a] += 1; });
  else { s[input.bonus.plus2] += 2; s[input.bonus.plus1] += 1; }
  for (const a of ABILITIES) s[a] = Math.min(20, s[a]);
  return s;
}

export function hpMaxFor(char) {
  const c = CLASSES[char.cls];
  const conMod = mod(char.scores.con);
  let hp = c.hitDie + conMod;
  hp += (char.level - 1) * (c.hitDie / 2 + 1 + conMod);
  if (char.species === 'nain') hp += char.level;
  return Math.max(1, hp);
}

export function acFor(char) {
  const a = CLASSES[char.cls].armor;
  return a.base + Math.min(a.dexMax, mod(char.scores.dex)) + a.shield;
}

// Arme de la classe, ou une autre (wid) : arme à distance à la Dextérité, finesse à la meilleure des deux.
export function weaponAttackMod(char, wid = CLASSES[char.cls].weapon) {
  const w = WEAPONS[wid];
  return { w, abil: weaponAbility(char, w) };
}

// Bonus d'attaque et de dégâts d'une arme pour ce personnage.
export function weaponStats(char, wid) {
  const { w, abil } = weaponAttackMod(char, wid);
  const m = mod(char.scores[abil]);
  return { weapon: w, abil, attack: m + profBonus(char.level), dmgMod: m };
}

export function spellMod(char) {
  return mod(char.scores[CLASSES[char.cls].primary]);
}

export function maxResources(char) {
  return {
    slots: CLASSES[char.cls].slots(char.level),
    secondWind: char.cls === 'guerrier' ? (char.level >= 4 ? 3 : 2) : 0,
    actionSurge: char.cls === 'guerrier' && char.level >= 2 ? 1 : 0,
    freeSpell: (BACKGROUNDS[char.background].feat.startsWith('initie')) ? 1 : 0,
    inspiration: char.species === 'humain' ? 1 : 0,
    relentless: char.species === 'orc' ? 1 : 0,
  };
}

export function buildCharacter(input) {
  const char = {
    name: input.name.trim(),
    species: input.species,
    cls: input.cls,
    background: input.background,
    portrait: Object.hasOwn(PORTRAITS, input.portrait ?? '') ? input.portrait : defaultPortrait(input),
    baseScores: { ...input.scores },
    bonus: { ...input.bonus },
    scores: finalScores(input),
    level: 1,
    xp: 0,
    gold: 10,
    inventory: { potion_soins: 2, ...(START_RANGED[input.cls] ? { [START_RANGED[input.cls]]: 1 } : {}) },
    pos: null,
  };
  char.hp = hpMaxFor(char);
  char.resources = maxResources(char);
  return char;
}

// Statistiques affichées (calculées, jamais stockées).
export function deriveStats(char) {
  const c = CLASSES[char.cls];
  const prof = profBonus(char.level);
  const { w, abil } = weaponAttackMod(char);
  return {
    hpMax: hpMaxFor(char),
    ac: acFor(char),
    prof,
    weapon: w,
    weaponAttack: mod(char.scores[abil]) + prof,
    weaponDmgMod: mod(char.scores[abil]),
    spellAttack: spellMod(char) + prof,
    spellDC: 8 + prof + spellMod(char),
    maxResources: maxResources(char),
    className: c.name,
    feat: FEATS[BACKGROUNDS[char.background].feat],
    nextXp: XP_TABLE[char.level] ?? null,
  };
}

// --- Dés -----------------------------------------------------------------------
export function roll(n, faces, rng = Math.random) {
  let t = 0;
  for (let i = 0; i < n; i++) t += 1 + Math.floor(rng() * faces);
  return t;
}
export const d20 = (rng = Math.random) => roll(1, 20, rng);

// Dés des sorts mineurs (augmentent aux niveaux 5, 11, 17).
export const cantripDice = (level) => 1 + (level >= 5) + (level >= 11) + (level >= 17);

// --- Mort (gravité lourde, choisie pour Brumeval) ------------------------------
export const DEATH = {
  dropGold: true,          // tout l'or tombe dans la dépouille
  dropInventory: true,     // tout le sac tombe dans la dépouille
  dropEquipment: false,    // l'équipement porté reste (réglable)
  xpLossRatio: 0.10,       // perte de 10 % de l'XP du niveau en cours (pas de perte de niveau)
  ownerOnlySeconds: 60,    // seul le défunt peut fouiller sa dépouille pendant 60 s, ensuite tout le monde
  corpseLifetime: 600,     // la dépouille disparaît après 10 min
  respawnHpRatio: 0.5,     // retour à l'église avec la moitié des PV
};
