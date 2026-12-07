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
  humain: { name: 'Humain', trait: 'Ingénieux : une inspiration héroïque par repos long (relance automatique d’une attaque ratée).' },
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
  initie_clerc: { name: 'Initié à la magie (clerc)', desc: 'Lance Soins une fois par repos long sans dépenser d’emplacement.' },
  initie_magicien: { name: 'Initié à la magie (magicien)', desc: 'Lance Projectile magique une fois par repos long sans dépenser d’emplacement.' },
  vigilant: { name: 'Vigilant', desc: 'Adaptation temps réel : vos actions se rechargent 10 % plus vite.' },
  attaquant_sauvage: { name: 'Attaquant sauvage', desc: 'Lancez deux fois les dégâts de vos attaques d’arme et gardez le meilleur.' },
  // Dons généraux, pris au niveau 4 (8, 12…) à la place d'une amélioration de caractéristique (shared/niveaux.js).
  robuste: { name: 'Robuste', general: true, desc: '+2 points de vie maximum par niveau.' },
  maitre_armes: { name: 'Maître d’armes', general: true, classes: ['guerrier', 'clerc'], ability: 'for', desc: '+1 en Force (max 20) et +1 aux dégâts de vos attaques d’arme.' },
  mage_de_guerre: { name: 'Mage de guerre', general: true, classes: ['magicien', 'clerc'], ability: 'primary', desc: '+1 à votre caractéristique d’incantation (max 20) ; vos sorts offensifs portent 2 cases plus loin.' },
};

// Choix de montée de niveau (shared/niveaux.js), lus ici sans import pour éviter un cycle.
const levelPicks = (char) => Object.values(char?.levelUps ?? {});
export const hasLevelFeat = (char, id) => levelPicks(char).some((x) => x.feat === id);
export const hasLevelTalent = (char, id) => levelPicks(char).some((x) => x.talent === id);
export const levelSubclass = (char) => levelPicks(char).find((x) => x.subclass)?.subclass ?? null;

// --- Armes (avec maîtrise d'arme, règle 2024) --------------------------------
// Portées en cases (1 case ≈ 1,5 m) : celles des armes à distance sont réduites par rapport au SRD (80/320 pieds)
// pour tenir dans l'écran ; au-delà de range et jusqu'à long, l'attaque est désavantagée.
// cat : simple ou guerre (maîtrise par classe, voir CLASSES[…].training) ; sans maîtrise, pas de bonus de maîtrise à
// l'attaque (SRD 5.2.1). props : finesse (Force ou Dextérité, la meilleure), legere (seconde arme en main secondaire),
// polyvalente (versatile : dé plus gros quand la main secondaire est libre), deux_mains, munitions et chargement
// (arme à distance, Dextérité). famille : arc ou arbalete, l'action de tir qu'elle donne une fois équipée.
// proj : projectile dessiné par le client (client/scene.js).
export const WEAPONS = {
  // À mains nues (SRD 5.2.1) : 1 + modificateur de Force, contondant ; tout le monde sait cogner.
  mains_nues: { name: 'Mains nues', cat: 'simple', dice: [1, 1], dmgType: 'contondant', range: 1.6, unarmed: true },
  epee_longue: { name: 'Épée longue', cat: 'guerre', dice: [1, 8], versatile: [1, 10], dmgType: 'tranchant', mastery: 'sape', range: 1.6, props: ['polyvalente'] },
  masse: { name: "Masse d’armes", cat: 'simple', dice: [1, 6], dmgType: 'contondant', mastery: 'sape', range: 1.6 },
  baton: { name: 'Bâton', cat: 'simple', dice: [1, 6], versatile: [1, 8], dmgType: 'contondant', mastery: 'renversement', range: 1.6, props: ['polyvalente'] },
  dague: { name: 'Dague', cat: 'simple', dice: [1, 4], dmgType: 'perforant', mastery: 'entaille', range: 1.6, props: ['finesse', 'legere'] },
  rapiere: { name: 'Rapière', cat: 'guerre', dice: [1, 8], dmgType: 'perforant', mastery: 'vexation', range: 1.6, props: ['finesse'] },
  hache: { name: "Hache d’armes", cat: 'guerre', dice: [1, 8], versatile: [1, 10], dmgType: 'tranchant', mastery: 'renversement', range: 1.6, props: ['polyvalente'] },
  marteau: { name: 'Marteau de guerre', cat: 'guerre', dice: [1, 8], versatile: [1, 10], dmgType: 'contondant', mastery: 'repoussement', range: 1.6, props: ['polyvalente'] },
  arc_court: { name: 'Arc court', cat: 'simple', dice: [1, 6], dmgType: 'perforant', mastery: 'vexation', range: 10, long: 16,
    props: ['munitions', 'deux_mains'], ranged: true, famille: 'arc', proj: 'fleche' },
  arc_long: { name: 'Arc long', cat: 'guerre', dice: [1, 8], dmgType: 'perforant', mastery: 'ralentissement', range: 12, long: 19,
    props: ['munitions', 'deux_mains', 'lourde'], ranged: true, famille: 'arc', proj: 'fleche' },
  arbalete_legere: { name: 'Arbalète légère', cat: 'simple', dice: [1, 8], dmgType: 'perforant', mastery: 'ralentissement', range: 10, long: 16,
    props: ['munitions', 'chargement', 'deux_mains'], ranged: true, famille: 'arbalete', proj: 'carreau' },
};
export const WEAPON_CATS = { simple: 'armes courantes', guerre: 'armes de guerre' };
export const WEAPON_PROPS = { finesse: 'finesse', legere: 'légère', polyvalente: 'polyvalente', deux_mains: 'à deux mains', munitions: 'munitions', chargement: 'chargement', lourde: 'lourde' };

// --- Armures (SRD 5.2.1) -------------------------------------------------------------
// base : CA ; dexMax : plafond du modificateur de Dextérité ajouté ; force : Force minimale (sinon −3 m de vitesse) ;
// discretion : désavantage en Discrétion (affiché seulement : la discrétion n'existe pas encore en jeu).
// Sans armure : 10 + Dextérité. Une robe ne protège pas mieux, mais elle se porte et pèse.
export const ARMORS = {
  robe: { cat: 'vetement', base: 10, dexMax: 99 },
  armure_cuir: { cat: 'legere', base: 11, dexMax: 99 },
  cuir_cloute: { cat: 'legere', base: 12, dexMax: 99 },
  chemise_mailles: { cat: 'intermediaire', base: 13, dexMax: 2 },
  cotte_mailles: { cat: 'lourde', base: 16, dexMax: 0, force: 13, discretion: true },
  bouclier: { cat: 'bouclier', bonus: 2 },
};
export const ARMOR_CATS = { vetement: 'vêtement', legere: 'armure légère', intermediaire: 'armure intermédiaire', lourde: 'armure lourde', bouclier: 'bouclier' };
const SANS_ARMURE = { cat: 'vetement', base: 10, dexMax: 99 };

export const MASTERIES = {
  sape: 'Sape : la prochaine attaque de la cible est désavantagée.',
  renversement: 'Renversement : la cible doit réussir un jet de Constitution ou tomber à terre (1,5 s).',
  vexation: 'Vexation : votre prochaine attaque contre la même cible a l’avantage.',
  ralentissement: 'Ralentissement : la cible avance moins vite pendant 2 s.',
  entaille: 'Entaille : sans effet en temps réel (l’attaque supplémentaire est déjà comprise dans le rythme).',
  repoussement: 'Repoussement : la cible est repoussée de 3 m.',
};

// Arme à distance (SRD 5.2.1) : attaque à la Dextérité. Finesse : la meilleure de Force et Dextérité.
export function weaponAbility(char, w) {
  if (w.ranged) return 'dex';
  if (w.props?.includes('finesse')) return mod(scoreOf(char, 'dex')) > mod(scoreOf(char, 'for')) ? 'dex' : 'for';
  return 'for';
}

// --- Classes -----------------------------------------------------------------
// Emplacements de sorts des lanceurs complets, niveaux 1 à 5 (simplifiés en réserve unique).
const FULL_CASTER_SLOTS = [2, 3, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22];

// kit : équipement de départ, par emplacement (shared/equipement.js) ; sac : ce qui part dans le sac (l'arme à
// distance : un arc se tient à deux mains, il ne se porte pas avec l'épée et le bouclier) ; training : maîtrises d'armures et d'armes
// (SRD 5.2.1). weapon : l'arme de départ, aussi l'emblème de la classe dans l'interface.
export const CLASSES = {
  guerrier: {
    name: 'Guerrier', hitDie: 10, primary: 'for',
    tenue: 'Cotte de mailles + bouclier',
    kit: { torse: 'cotte_mailles', secondaire: 'bouclier', main: 'epee_longue' },
    sac: { arc_court: 1 },
    training: { armures: ['legere', 'intermediaire', 'lourde', 'bouclier'], armes: ['simple', 'guerre'] },
    weapon: 'epee_longue', auto: 'arme',
    abilities: { 1: 'second_souffle', 2: 'fougue' },
    slots: () => 0,
    desc: 'Combattant au corps à corps, solide et endurant. Le rempart du groupe.',
  },
  magicien: {
    name: 'Magicien', hitDie: 6, primary: 'int',
    tenue: 'Robe',
    kit: { torse: 'robe', main: 'baton' },
    training: { armures: [], armes: ['simple'] },
    weapon: 'baton', auto: 'trait_de_feu',
    abilities: { 1: 'projectile_magique', 2: 'mains_brulantes', 3: 'fracassement', 4: 'arme' },
    slots: (lvl) => FULL_CASTER_SLOTS[lvl - 1],
    desc: 'Lanceur de sorts fragile qui frappe à distance. Dégâts élevés.',
  },
  clerc: {
    name: 'Clerc', hitDie: 8, primary: 'sag',
    tenue: 'Chemise de mailles + bouclier',
    kit: { torse: 'chemise_mailles', secondaire: 'bouclier', main: 'masse' },
    sac: { arbalete_legere: 1 },
    training: { armures: ['legere', 'intermediaire', 'bouclier'], armes: ['simple'] },
    // Flamme sacrée en attaque automatique (comme Trait de feu pour le magicien) : la masse reste dans la barre.
    weapon: 'masse', auto: 'flamme_sacree',
    abilities: { 1: 'soins', 2: 'arme', 3: 'arme_spirituelle' },
    slots: (lvl) => FULL_CASTER_SLOTS[lvl - 1],
    desc: 'Prêtre combattant : soigne ses alliés et brûle les morts-vivants.',
  },
};

// --- Capacités ---------------------------------------------------------------
// kind : weapon | spell_attack | spell_save | auto_hit | heal | self_heal | surge | area
// Une action de tir (famille arc ou arbalete) n'est proposée que si une arme de cette famille est équipée à
// l'emplacement « arme à distance » ; elle tire avec cette arme-là (arc court ou arc long…), une fois, et devient
// l'attaque automatique contre cette cible, jusqu'au prochain clic sur un ennemi. Avec l'arc en main et aucune arme de
// corps à corps (il se tient à deux mains), l'attaque de base tire aussi (tirEnMain).
// area : sort de zone ciblé au sol ; shape cone (size = longueur, depuis le lanceur, vers le point visé)
// ou circle (size = rayon, centré sur le point visé, à range cases au plus). Jet de sauvegarde, moitié si réussi.
export const ACTION_COOLDOWN = 2.0; // secondes, équivalent temps réel d'un round de 6 s
// Incantation : lancer un sort à emplacement prend l'action du tour (SRD 5.2.1, temps d'incantation « 1 action ») ;
// en temps réel, le lanceur reste sur place un instant, sans marcher ni attaquer. Sans elle, un lanceur qui recule en
// lançant n'était jamais rattrapé par un ennemi aussi rapide que lui (le sergent des six : magicien 100 % au bot, sans
// un coup reçu). Les sorts mineurs, comme les tirs, partent encore en marchant.
export const INCANTATION = 0.5; // secondes
export const CONE_HALF_ANGLE = Math.atan(0.5); // cône du SRD : aussi large au bout que long
export const ABILITY_DEFS = {
  arme: { name: 'Attaque', kind: 'weapon' },
  tir_arc: { name: "Tir à l’arc", kind: 'weapon', weapon: 'arc_court', famille: 'arc' },
  tir_arbalete: { name: "Tir à l’arbalète", kind: 'weapon', weapon: 'arbalete_legere', famille: 'arbalete' },
  mains_brulantes: { name: 'Mains brûlantes', kind: 'area', shape: 'cone', size: 3, save: 'dex', dice: [3, 6], dmgType: 'feu', cost: 'slot', fx: 'feu' },
  // minLevel : niveau de personnage requis (SRD 5.2.1 : sorts du 2e niveau au niveau 3 de magicien).
  fracassement: { name: 'Fracassement', kind: 'area', shape: 'circle', size: 2, range: 12, save: 'con', dice: [3, 8], dmgType: 'tonnerre',
    cost: 'slot', slotCost: 2, minLevel: 3, fx: 'tonnerre', desc: 'Sort du 2e niveau (niveau 3 de personnage) : coûte deux emplacements de la réserve.' },
  trait_de_feu: { name: 'Trait de feu', kind: 'spell_attack', dice: [1, 10], dmgType: 'feu', range: 10, cantrip: true },
  flamme_sacree: { name: 'Flamme sacrée', kind: 'spell_save', save: 'dex', dice: [1, 8], dmgType: 'radiant', range: 10, cantrip: true },
  projectile_magique: { name: 'Projectile magique', kind: 'auto_hit', darts: 3, dice: [1, 4], bonus: 1, dmgType: 'force', range: 10, cost: 'slot', freeFeat: 'initie_magicien' },
  // Arme spirituelle (SRD 5.2.1, sort de clerc du 2e niveau) : une arme spectrale flotte près du lanceur une minute et
  // frappe à chaque round (action bonus) une créature à portée : attaque de sort au corps à corps, 1d8 + Sagesse, force.
  // En temps réel : un coup toutes les ACTION_COOLDOWN secondes, en plus des actions du clerc (Soins compris), sur sa
  // cible ou le dernier ennemi qu'il a frappé, sinon le plus proche qui le vise. Pas de concentration (le jeu n'en a pas).
  arme_spirituelle: { name: 'Arme spirituelle', kind: 'spirit', dice: [1, 8], dmgType: 'force', range: 12, duree: 60,
    cost: 'slot', slotCost: 2, minLevel: 3, desc: 'Sort du 2e niveau (niveau 3 de personnage) : coûte deux emplacements de la réserve. Une arme spectrale frappe à vos côtés pendant une minute (1d8 + Sagesse, force).' },
  soins: { name: 'Soins', kind: 'heal', dice: [2, 8], range: 1.8, cost: 'slot', freeFeat: 'initie_clerc', ally: true },
  second_souffle: { name: 'Second souffle', kind: 'self_heal', dice: [1, 10], cost: 'secondWind', instant: true },
  fougue: { name: 'Fougue', kind: 'surge', cost: 'actionSurge', instant: true },
  potion: { name: 'Potion de soins', kind: 'potion', dice: [2, 4], bonus: 2, instant: true },
  fiole: { name: 'Fiole de cendre', kind: 'fiole', dice: [2, 4], bonus: 2, cost: 'fioles', instant: true },
};

// Une action est-elle accessible à ce niveau ? (Fracassement : niveau 3.)
export const abilityLocked = (char, id) => (ABILITY_DEFS[id]?.minLevel ?? 1) > (char?.level ?? 1);

// Fioles de cendre (docs/PILIERS.md, « Soins, repos et usure ») : la seule réserve de soin en expédition. Elles ne
// s'achètent pas et se remplissent à la Veille (repos long). La première est celle qu'Aldegonde tend au réveil, elle
// remplit les deux autres à la flamme (docs/narration/bible.md, section 4).
// Éclats d'Ossanne : deux sont posés dans le monde (FRAGMENTS_CLOCHE, écrits de shared/lore.js) ; lus, ils passent
// dans le sac (objet eclat_cloche, que les gobelins ramassent aussi). Chaque éclat rapporté à Aldegonde (effet
// « eclat » de server/quests.js) pose un drapeau d'ECLATS_RENDUS et ajoute une fiole : deux au plus.
export const FIOLES_DEPART = 3;
// Le troisième est caché dans la chapelle basse de la crypte du Glas (docs/niveaux/crypte.md, section 5).
export const FRAGMENTS_CLOCHE = ['cloche_camp', 'cloche_ruines', 'cloche_crypte'];
export const ECLATS_RENDUS = ['ossanne_1', 'ossanne_2'];
export const fiolesMax = (char) => FIOLES_DEPART + ECLATS_RENDUS.filter((f) => char?.flags?.[f]).length;

export const ITEMS = {
  potion_soins: { name: 'Potion de soins', desc: 'Rend 2d4+2 PV. Les prêtres de la Veille la coupent de cendre : « pour que le corps se souvienne d’être vivant ».' },
  dent_loup: { name: 'Croc de loup', desc: 'Usé jusqu’à la racine. Ces loups ont rongé des os qui se débattaient.' },
  os_grave: { name: 'Os gravé', desc: 'Sept encoches, puis le même signe répété jusqu’au bout de l’os. Les frères du Glas comptaient ainsi les coups de cloche.' },
  eclat_cloche: { rarete: 'peu_commun', name: 'Éclat de bronze', desc: 'Un morceau de cloche, froid au toucher. Approché de l’oreille, il ne fait aucun bruit, ce qui est étrange pour du bronze.' },
  tablier_aubin: { rarete: 'peu_commun', name: 'Tablier de forgeron', quest: true, desc: 'Un tablier de cuir brun, trop grand, brûlé à la poche gauche. Il sent encore la forge, et autre chose, de plus froid.' },
  lettre_regent: { rarete: 'rare', name: 'Lettre scellée du dauphin', quest: true, readable: true, desc: "Une lettre pliée en quatre, au cachet de cire rouge brisé. On l’a trouvée sur vous, sous la neige du col." },
  demi_denier: { rarete: 'peu_commun', name: 'Moitié de denier', quest: true, readable: true, desc: "La moitié d’un denier d’argent, coupée au ciseau. Vous la teniez dans la main quand on vous a couché." },
  lettre_miroir: { rarete: 'peu_commun', name: "Lettre écrite à l’envers", quest: true, readable: true, desc: "Une lettre passée par le col, adressée « au maître qui lit à l’envers ». Les lettres sont retournées, comme dans un miroir." },
  meche_cousue: { rarete: 'peu_commun', name: 'Mèche cousue', quest: true, readable: true, desc: "Une mèche de cheveux nouée d’un fil rouge, arrachée à la doublure de votre gambison." },
  carnet_anselme: { rarete: 'peu_commun', name: 'Carnet de Frère Anselme', desc: 'Un carnet aux pages collées par la cendre. La dernière phrase s’arrête au milieu.', readable: true },
  // Équipement (shared/equipement.js) : weapon → WEAPONS, armor → ARMORS, slot → emplacement d'un accessoire.
  // rarete : commun (par défaut), peu_commun, rare, tres_rare, legendaire (shared/raretes.js).
  // bonus (pour le butin à raretés à venir) : { ca, attaque, degats, for, dex, … } ajoutés tant que l'objet est porté.
  arc_court: { name: 'Arc court', weapon: 'arc_court', desc: 'Arc de chasse en if, corde graissée. Tenu à deux mains (ni épée ni bouclier avec lui), il donne l’action « Tir à l’arc » (1d6 perforant, Dextérité). On ramasse ses flèches après le combat.' },
  arbalete_legere: { name: 'Arbalète légère', weapon: 'arbalete_legere', desc: 'Une arbalète de guet, au cric usé. Tenue à deux mains (ni arme ni bouclier avec elle), elle donne l’action « Tir à l’arbalète » (1d8 perforant, Dextérité, ralentit la cible).' },
  arc_long: { name: 'Arc long', weapon: 'arc_long', desc: 'Un arc anglais, plus haut qu’un homme, pris sur un archer de la chevauchée. Arme de guerre : il faut l’avoir appris pour bien s’en servir.' },
  epee_longue: { name: 'Épée longue', weapon: 'epee_longue', desc: 'Une lame de Bordeaux, réaffûtée tant de fois qu’elle a perdu un doigt de large. À deux mains, elle frappe plus fort.' },
  masse: { name: "Masse d’armes", weapon: 'masse', desc: 'Les clercs de la Veille la préfèrent à la lame : elle fait moins couler le sang, et brise mieux les os qui se relèvent.' },
  baton: { name: 'Bâton', weapon: 'baton', desc: 'Du frêne ferré aux deux bouts. Il soutient la marche autant que le combat.' },
  dague: { name: 'Dague', weapon: 'dague', desc: 'Légère et fine : elle se tient en main secondaire, avec une autre arme légère.' },
  rapiere: { name: 'Rapière', weapon: 'rapiere', desc: 'Une lame mince venue d’Italie, plus faite pour la cour que pour la boue. Finesse : la Dextérité suffit.' },
  hache: { name: "Hache d’armes", weapon: 'hache', desc: 'Le fer d’une hache de bûcheron, emmanché long par Garin. Elle renverse ce qu’elle ne fend pas.' },
  marteau: { name: 'Marteau de guerre', weapon: 'marteau', desc: 'Un marteau à bec, pour les plates des chevaliers et les crânes des morts. Chaque coup repousse.' },
  robe: { name: 'Robe', armor: 'robe', desc: 'Une robe de laine épaisse, aux manches tachées d’encre. Elle ne protège de rien, mais on y range des grimoires.' },
  armure_cuir: { name: 'Armure de cuir', armor: 'armure_cuir', desc: 'Un pourpoint de cuir bouilli. Armure légère : CA 11 + Dextérité.' },
  cuir_cloute: { name: 'Cuir clouté', armor: 'cuir_cloute', desc: 'Du cuir renforcé de rivets de fer. Armure légère : CA 12 + Dextérité.' },
  chemise_mailles: { name: 'Chemise de mailles', armor: 'chemise_mailles', desc: 'Des anneaux d’acier sous une cotte de toile. Armure intermédiaire : CA 13 + Dextérité (2 au plus).' },
  cotte_mailles: { name: 'Cotte de mailles', armor: 'cotte_mailles', desc: 'Mailles du cou aux genoux, sur un gambison. Armure lourde : CA 16 ; Force 13 pour bien la porter ; on l’entend venir.' },
  bouclier: { name: 'Bouclier', armor: 'bouclier', desc: 'Un écu de bois cerclé de fer, aux couleurs effacées. +2 à la CA, en main secondaire.' },
  chaperon: { name: 'Chaperon de laine', slot: 'tete', desc: 'Une capuche à longue queue, qu’on enroule autour du cou quand la cendre tombe.' },
  chapelet: { rarete: 'peu_commun', name: 'Chapelet de buis', slot: 'cou', desc: 'Sept grains, un par coup du Glas. Les veuves de Cendrefort les égrènent la nuit.' },
  cape: { name: 'Cape de voyage', slot: 'cape', desc: 'Une cape de bure, doublée de feutre, qui sent le feu de camp.' },
  gants_cuir: { name: 'Gants de cuir', slot: 'mains', desc: 'Des gants de fauconnier, épais. On touche les morts sans les sentir.' },
  anneau_fer: { rarete: 'peu_commun', name: 'Anneau de fer', slot: 'anneau', desc: 'Un anneau tout simple, noirci. Il était au doigt d’un squelette, qui ne l’a pas réclamé.' },
  ceinture: { name: 'Ceinture de cuir', slot: 'ceinture', desc: 'Une ceinture à boucle de laiton, percée de trous à toutes les tailles de la faim.' },
  bottes: { name: 'Bottes de marche', slot: 'bottes', desc: 'Des bottes ferrées, ressemelées deux fois. La boue du gué ne passe pas.' },
  // Marchandises (shared/commerce.js) : de Fennec le colporteur et de Garin le forgeron. Consommables thématiques
  // (lot 6c, docs/PILIERS.md « À quoi sert la cendre ») : chacun suit la règle des morts (docs/narration/bible.md,
  // section 4) ; leurs effets sont dans USABLES, résolus par le serveur (Zone.useItem).
  chandelle: { name: 'Chandelle de suif', usable: 'Allumer',
    desc: "Elle fume plus qu’elle n’éclaire. À Cendrefort, on en garde toujours une allumée à la fenêtre, pour que les morts voient qu’il y a quelqu’un : ils passent leur chemin." },
  sel: { name: 'Sachet de sel', usable: 'Jeter',
    desc: "Fennec le vend au poids de l’or, ou presque. Jeté autour de soi, il arrête les morts : ils s’agenouillent pour compter les grains." },
  pierre_aiguiser: { name: 'Pierre à aiguiser', usable: 'Aiguiser',
    desc: "Un grès du gué, taillé par Garin. Il en garde une à part, usée en creux, qu’il ne vend pas. Celle-ci s’effrite au premier fil." },
  clochette: { rarete: 'peu_commun', name: 'Clochette de fer', usable: 'Sonner',
    desc: "Garin les forge par sept. Accrochée à une porte, elle ne sonne jamais quand le vent souffle ; seulement quand quelque chose passe. Les squelettes qui l’entendent s’arrêtent, comme pour compter ; elle se fend au premier coup." },
  // Objets utilisables contre le bestiaire (voir USABLES et Zone.useItem).
  pain_benit: { name: 'Pain bénit', usable: 'Jeter',
    desc: 'Un quignon de pain béni par Mère Aldegonde, rassis. Jeté à terre, il attire les goules et les Levés : ils ont gardé la faim, à défaut du visage.' },
};

// Pièces peu communes (+1) des marchands (lot 6c, shared/commerce.js) : un objet de plus par pièce, `<base>_p1`, qui
// garde tout de son modèle (arme, armure, emplacement, gabarit, icône…) et porte un bonus (ITEMS[id].bonus, lu par
// equipmentBonus et shared/raretes.js : +1, peu commun). Les armes donnent +1 à l’attaque, le reste +1 à la CA.
// baseObjet(id) rend le modèle : les tables par objet (gabarits, matières, genre grammatical, icônes) le lisent.
export const PIECES_RARES = ['dague', 'hache', 'marteau', 'arbalete_legere', 'arc_court', 'chemise_mailles', 'armure_cuir', 'bouclier', 'cape', 'bottes'];
export const SUFFIXE_RARE = '_p1';
for (const b of PIECES_RARES) {
  const it = ITEMS[b];
  const arme = !!it.weapon;
  ITEMS[b + SUFFIXE_RARE] = {
    ...it, base: b, name: `${it.name} +1`, bonus: arme ? { attaque: 1 } : { ca: 1 },
    desc: `${it.desc} ${arme ? 'Le fil et l’équilibre sont meilleurs que d’ordinaire : +1 à l’attaque.' : 'Mieux faite que d’ordinaire : +1 à la CA.'}`,
  };
}
export const baseObjet = (id) => (Object.hasOwn(ITEMS, id) && ITEMS[id].base) || id;

// Récompenses uniques de la crypte du Glas (docs/niveaux/crypte.md, section 5), peu communes. Textes provisoires.
// genre : 'm' ou 'f', quand il diffère de celui du modèle (shared/grammaire.js).
ITEMS.masse_frere = {
  ...ITEMS.masse, base: 'masse', name: 'Masse de frère', bonus: { attaque: 1 }, rarete: 'peu_commun',
  desc: '[Texte provisoire] Une masse de frère, prise sur un gisant du caveau des abbés. Contondante, bonne contre les morts. +1 à l’attaque.',
};
ITEMS.gambison_sergent = {
  ...ITEMS.armure_cuir, base: 'armure_cuir', name: 'Gambison du sergent', genre: 'm', bonus: { ca: 1 }, rarete: 'peu_commun',
  desc: '[Texte provisoire] Le gambison du sergent des six, revenu le chercher sous l’appentis avant de descendre. Armure légère : CA 11 + Dextérité, +1.',
};


// Effet des objets utilisables (consommés à l’usage), résolus par le serveur (Zone.useItem) et décrits dans la fiche
// d’objet (shared/fiche-objet.js). radius : en cases autour du joueur ; affects : types de monstres touchés ('mort' :
// tous les morts qui marchent, monstres undead et goule). Chacun suit la règle des morts (docs/narration/bible.md, 4).
//  - sonnerie (clochette) : les squelettes s’arrêtent pour compter (étourdis) ;
//  - sel : tous les morts proches s’agenouillent pour compter les grains (à terre : ils n’agissent plus, et on les
//    frappe avec l’avantage) ; plus court que la clochette, mais pour tous les morts ;
//  - appât (pain bénit) : goules et Levés vont au pain et le dévorent, sourds à tout le reste ;
//  - chandelle (état « chandelle », CHANDELLE) : allumée, elle dit aux morts qu’il y a quelqu’un, ils passent leur
//    chemin (les monstres vous remarquent de moins loin), et elle éclaire la nuit (vision du soir) ;
//  - affûtage (pierre à aiguiser, état « affute ») : +1 aux dégâts des armes jusqu’à la fin du combat en cours, ou du
//    prochain si on aiguise au calme.
export const USABLES = {
  clochette: { kind: 'sonnerie', radius: 7, seconds: 5, affects: ['squelette'] },
  sel: { kind: 'sel', radius: 3, seconds: 4, affects: 'mort' },
  pain_benit: { kind: 'appat', radius: 9, seconds: 10, affects: ['goule', 'zombie'] },
  chandelle: { kind: 'chandelle', seconds: 300 },
  pierre_aiguiser: { kind: 'affutage', degats: 1 },
};
// La chandelle allumée : de combien de cases plus près les monstres doivent venir pour vous remarquer (la nuit leur
// en donne 2 de plus : allumée, elle l’annule). Elle éclaire aussi : shared/brouillard.js, VISION_CHANDELLE.
export const CHANDELLE = { aggro: 2 };
// Un monstre de ce type est-il touché par cet objet ?
export function usableAffects(use, def, type) {
  if (!use?.affects || !def) return false;
  if (use.affects === 'mort') return !!def.undead || type === 'goule';
  return use.affects.includes(type);
}

// --- États (temps réel) ----------------------------------------------------------
// Durée en secondes ; dice/every : dégâts infligés toutes les `every` secondes tant que l'état dure.
// color : teinte de l'entité ; short : mot affiché au-dessus d'elle et sur le HUD.
export const CONDITIONS = {
  poison: { name: 'Empoisonné{e}', short: 'poison', dice: [1, 4], every: 2, dmgType: 'poison', color: 0x9ad06a, css: '#9ad06a' },
  saignement: { name: 'Saigne', short: 'saigne', dice: [1, 3], every: 1.5, dmgType: 'tranchant', color: 0xff8a7a, css: '#e0604f' },
  peur: { name: 'Effrayé{e}', short: 'peur', color: 0xc8a0ff, css: '#b89ae8' },
  etourdi: { name: 'Étourdi{e}', short: 'étourdi', color: 0xfff0a0, css: '#e8d27a' },
  // Bienfaits des consommables (USABLES) : affichés comme les états, sans teinte ni dégâts.
  chandelle: { name: 'Chandelle allumée', short: 'chandelle', color: 0xf0b24a, css: '#f0b24a', bienfait: true },
  affute: { name: 'Lame affûtée (+1 dégâts)', short: 'lame affûtée', color: 0xc8ccd4, css: '#c8ccd4', bienfait: true },
};
// Ordre d'affichage (et de priorité de la teinte).
export const CONDITION_ORDER = ['etourdi', 'peur', 'poison', 'saignement', 'chandelle', 'affute'];

// Une créature peut-elle subir cet état ? (immunité au poison, pas de sang, pas de peur pour les morts sans tête)
export function resistsCondition(def, id) {
  if (!def) return false;
  if (id === 'poison') return !!def.immune?.includes('poison');
  if (id === 'saignement') return !!def.bloodless;
  if (id === 'peur') return !!def.fearless;
  return false;
}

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
      errors.push('Bonus d’historique : choisissez +2 et +1 parmi les caractéristiques de l’historique.');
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
  if (hasLevelTalent(char, 'endurci')) hp += char.level;
  if (hasLevelFeat(char, 'robuste')) hp += 2 * char.level;
  return Math.max(1, hp);
}

// --- Équipement porté -----------------------------------------------------------------
// char.equipment = { emplacement: { id } } (emplacements et règles de pose : shared/equipement.js). Une entrée est un
// objet pour qu'on puisse y ajouter plus tard des propriétés propres (rareté, bonus aléatoires : entry.bonus).
// Un personnage sans char.equipment (aperçu de création, très ancienne sauvegarde pas encore reprise) porte le kit
// de sa classe : ses statistiques restent celles d'avant le mannequin.
export function kitOf(cls) {
  return Object.fromEntries(Object.entries(CLASSES[cls]?.kit ?? {}).map(([slot, id]) => [slot, { id }]));
}
export function equipmentOf(char) {
  const e = char?.equipment;
  return e && typeof e === 'object' && !Array.isArray(e) ? e : kitOf(char?.cls);
}
// Objet porté à cet emplacement (identifiant), ou null.
export function worn(char, slot) {
  const id = equipmentOf(char)[slot]?.id;
  return typeof id === 'string' && Object.hasOwn(ITEMS, id) ? id : null;
}

// Somme des bonus de l'équipement porté : ceux de l'objet (ITEMS[id].bonus) et ceux de l'exemplaire (entry.bonus).
// ca, attaque, degats, et un bonus par caractéristique (for, dex…). Rien ne s'en sert encore : c'est la porte du butin
// à raretés.
export const BONUS_KEYS = ['ca', 'attaque', 'degats', ...ABILITIES];
export function equipmentBonus(char) {
  const b = Object.fromEntries(BONUS_KEYS.map((k) => [k, 0]));
  for (const e of Object.values(equipmentOf(char))) {
    if (!e || !Object.hasOwn(ITEMS, e.id)) continue;
    for (const src of [ITEMS[e.id].bonus, e.bonus]) {
      if (!src || typeof src !== 'object') continue;
      for (const k of BONUS_KEYS) if (Number.isInteger(src[k])) b[k] += src[k];
    }
  }
  return b;
}
// Score de caractéristique avec les bonus de l'équipement (20 au plus, comme les améliorations ; 30 pour la magie).
export const scoreOf = (char, a) => {
  const base = char.scores[a];
  const b = char.equipment ? equipmentBonus(char)[a] : 0;
  return b ? Math.min(30, base + b) : base;
};

// Maîtrises (SRD 5.2.1). Vêtements : tout le monde. Mains nues : tout le monde.
export function armorTrained(cls, armorId) {
  const a = ARMORS[armorId];
  if (!a) return false;
  return a.cat === 'vetement' || !!CLASSES[cls]?.training.armures.includes(a.cat);
}
export function weaponProficient(cls, wid) {
  const w = WEAPONS[wid];
  return !!w && (w.unarmed || !!CLASSES[cls]?.training.armes.includes(w.cat));
}

// Arme tenue en main principale (identifiant de WEAPONS), mains nues si rien.
export function mainWeaponId(char) {
  const id = worn(char, 'main');
  return (id && ITEMS[id].weapon && !WEAPONS[ITEMS[id].weapon].ranged) ? ITEMS[id].weapon : 'mains_nues';
}
// Arme de la main secondaire (seconde arme légère), ou null (bouclier, rien).
export function offhandWeaponId(char) {
  const id = worn(char, 'secondaire');
  return id && ITEMS[id].weapon ? ITEMS[id].weapon : null;
}
// Arme à distance équipée (identifiant de WEAPONS), ou null.
export function rangedWeaponId(char) {
  const id = worn(char, 'distance');
  return id && WEAPONS[ITEMS[id].weapon]?.ranged ? ITEMS[id].weapon : null;
}
// Arme avec laquelle tire cette action (tir_arc avec un arc long équipé : l'arc long), ou null si rien ne convient.
export function shotWeapon(char, abilityId) {
  const fam = ABILITY_DEFS[abilityId]?.famille;
  const w = rangedWeaponId(char);
  return fam && w && WEAPONS[w].famille === fam ? w : null;
}
// Actions de tir offertes par l'arme à distance équipée (pour la barre de raccourcis).
export const shotActions = (char) => Object.keys(ABILITY_DEFS).filter((id) => shotWeapon(char, id));
// L'arme à distance est la seule arme en main (un arc tient les deux mains) : l'attaque de base (« Attaque », clic sur
// un ennemi) devient ce tir plutôt qu'un coup de poing. Renvoie l'action de tir, ou null.
export const tirEnMain = (char) => (mainWeaponId(char) === 'mains_nues' && !offhandWeaponId(char) ? shotActions(char)[0] ?? null : null);

// Armure du torse (ARMORS), sans armure si rien.
export function bodyArmor(char) {
  const id = worn(char, 'torse');
  return (id && ARMORS[ITEMS[id].armor]?.cat !== 'bouclier' && ARMORS[ITEMS[id].armor]) || SANS_ARMURE;
}

// CA : armure (base + Dextérité plafonnée), bouclier maîtrisé (+2), bonus de l'équipement.
// La Dextérité est plafonnée par min(dexMax, mod) comme avant le mannequin (une Dextérité négative compte encore
// sous une armure lourde) : la CA d'un personnage existant ne change pas.
export function acFor(char) {
  const a = bodyArmor(char);
  let ac = a.base + Math.min(a.dexMax, mod(scoreOf(char, 'dex')));
  const sh = worn(char, 'secondaire');
  const s = sh && ARMORS[ITEMS[sh].armor];
  if (s?.cat === 'bouclier' && armorTrained(char.cls, ITEMS[sh].armor)) ac += s.bonus;
  return ac + (char.equipment ? equipmentBonus(char).ca : 0);
}

// Arme tenue (ou une autre, wid) : arme à distance à la Dextérité, finesse à la meilleure des deux.
export function weaponAttackMod(char, wid = mainWeaponId(char)) {
  const w = WEAPONS[wid];
  return { w, abil: weaponAbility(char, w) };
}

// Bonus d'attaque et de dégâts d'une arme pour ce personnage : maîtrise seulement si la classe sait s'en servir.
export function weaponStats(char, wid) {
  const { w, abil } = weaponAttackMod(char, wid);
  const m = mod(scoreOf(char, abil));
  const b = char.equipment ? equipmentBonus(char) : { attaque: 0, degats: 0 };
  const proficient = weaponProficient(char.cls, wid);
  return { weapon: w, abil, attack: m + (proficient ? profBonus(char.level) : 0) + b.attaque, dmgMod: m + b.degats, proficient };
}

// Arme principale telle qu'on la tient : polyvalente à deux mains (dé plus gros) si la main secondaire est libre.
export function heldWeapon(char) {
  const id = mainWeaponId(char);
  const w = WEAPONS[id];
  const twoHands = !!w.versatile && !worn(char, 'secondaire');
  return { ...w, id, dice: twoHands ? w.versatile : w.dice, twoHands };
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
    fioles: fiolesMax(char),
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
    cendre: 100,         // la cendre, monnaie unique (shared/cendre.js) : 10 po d'autrefois
    inventory: { ...CLASSES[input.cls].sac }, // l'arme à distance de départ attend dans le sac (les soins : les fioles)
    equipment: kitOf(input.cls),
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
  const w = heldWeapon(char);
  const ws = weaponStats(char, w.id);
  // Seconde arme légère (SRD 5.2.1) : une attaque de plus, sans le modificateur de caractéristique aux dégâts (sauf s'il
  // est négatif). En temps réel : elle frappe à chaque attaque de l'arme principale.
  const off = offhandWeaponId(char);
  const os = off ? weaponStats(char, off) : null;
  const armor = bodyArmor(char);
  const heavy = !!armor.force && char.scores.for < armor.force;
  const rid = rangedWeaponId(char);
  return {
    hpMax: hpMaxFor(char),
    ac: acFor(char),
    prof,
    weapon: w,
    weaponAttack: ws.attack,
    weaponDmgMod: ws.dmgMod + (hasLevelFeat(char, 'maitre_armes') ? 1 : 0),
    weaponProficient: ws.proficient,
    offhand: os ? { weapon: { ...os.weapon, id: off }, attack: os.attack, dmgMod: Math.min(0, os.dmgMod) } : null,
    ranged: rid ? { weapon: { ...WEAPONS[rid], id: rid }, ...(({ attack, dmgMod, proficient }) => ({ attack, dmgMod, proficient }))(weaponStats(char, rid)) } : null,
    // Armure : catégorie, Force insuffisante pour une armure lourde (−3 m de vitesse), désavantage en Discrétion.
    armor: { cat: armor.cat, heavy, stealthDis: !!armor.discretion },
    spellAttack: spellMod(char) + prof,
    spellDC: 8 + prof + spellMod(char),
    maxResources: maxResources(char),
    className: c.name,
    feat: FEATS[BACKGROUNDS[char.background].feat],
    // Cendre à consacrer à la Veille pour le niveau suivant (shared/cendre.js, coutNiveau), null au niveau maximum.
    nextLevelCost: char.level < MAX_LEVEL ? XP_TABLE[char.level] - XP_TABLE[char.level - 1] : null,
    // Effets des choix de niveau (shared/niveaux.js), appliqués par server/zone.js.
    subclass: levelSubclass(char),
    critOn: levelSubclass(char) === 'champion' ? 19 : 20,
    spellRange: hasLevelFeat(char, 'mage_de_guerre') ? 2 : 0,
    speedMul: (hasLevelTalent(char, 'pied_leger') ? 1.15 : 1) * (heavy ? 2 / 3 : 1), // armure lourde trop lourde : 20 pieds sur 30
    sightMalus: hasLevelTalent(char, 'pas_feutre') ? 1 : 0,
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

// --- Mort, liée à la cendre et à la Communion (docs/PILIERS.md) ----------------
// Toute la cendre non dépensée reste sur la dépouille ; mourir avant de l'avoir reprise la fait perdre. Revenir à la
// Veille coûte de la Communion (shared/communion.js, COMMUNION.mort).
export const DEATH = {
  dropCendre: true,        // toute la cendre non dépensée tombe dans la dépouille
  dropInventory: true,     // tout le sac tombe dans la dépouille
  dropEquipment: false,    // l'équipement porté reste (réglable)
  ownerOnlySeconds: 60,    // seul le défunt peut fouiller sa dépouille pendant 60 s, ensuite tout le monde
  corpseLifetime: 600,     // la dépouille disparaît après 10 min
  respawnHpRatio: 0.5,     // retour à l'église avec la moitié des PV
};
