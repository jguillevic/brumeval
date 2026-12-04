// Créatures, d'après les profils du SRD 5.2.1, adaptées au temps réel.
// speed : cases par seconde. aggro / leash : en cases.
// inflict : état infligé par une attaque qui touche (jet de sauvegarde raté), voir CONDITIONS (shared/rules.js).
// pack : chasse en meute (les autres bêtes du même groupe suivent et attaquent ensemble).
// fearless : mort sans tête, ni peur ni fuite. bloodless : ne saigne pas. undead : ne fuit jamais blessé.
// xp : valeur du SRD (budget de rencontre). cendre : [min, max] laissés aux combattants (shared/cendre.js) ; c'est
// l'XP d'autrefois plus l'or d'autrefois × 10 (le loup : 50 + 0 ; le gobelin : 50 + 1 à 8 po).
// sheet : planche prérendue empruntée à une autre créature. floating : ne touche jamais le sol.
export const MONSTERS = {
  loup: {
    name: 'Loup affamé', ac: 12, hp: [2, 8, 2], speed: 4.5, xp: 50, pack: true,
    attack: { name: 'Morsure', bonus: 4, dice: [1, 6], dmgBonus: 2, dmgType: 'perforant', range: 1.5,
      inflict: { cond: 'saignement', save: 'con', dc: 11, seconds: 6 } },
    aggro: 6, leash: 14, cendre: [50, 50], drops: [['dent_loup', 0.5]], color: 0x6b6b6b, shape: 'beast',
  },
  gobelin: {
    name: 'Gobelin pillard', ac: 15, hp: [3, 6, 0], speed: 3.5, xp: 50,
    attack: { name: 'Cimeterre', bonus: 4, dice: [1, 6], dmgBonus: 2, dmgType: 'tranchant', range: 1.6 },
    aggro: 6, leash: 12, cendre: [60, 130], drops: [['potion_soins', 0.2], ['eclat_cloche', 0.25], ['clochette', 0.2], ['dague', 0.08], ['armure_cuir', 0.04]], color: 0x5a7a2a, shape: 'small',
  },
  squelette: {
    name: 'Squelette', ac: 13, hp: [2, 8, 4], speed: 3, xp: 50,
    attack: { name: 'Épée courte', bonus: 5, dice: [1, 6], dmgBonus: 3, dmgType: 'perforant', range: 1.6 },
    vulnerable: ['contondant'], immune: ['poison'], fearless: true, bloodless: true,
    aggro: 7, leash: 12, cendre: [50, 90], drops: [['os_grave', 0.3], ['clochette', 0.1], ['anneau_fer', 0.05], ['cuir_cloute', 0.03]], color: 0xd8d0b8, shape: 'humanoid', undead: true,
  },
  zombie: {
    name: 'Levé', ac: 8, hp: [2, 8, 6], speed: 2.2, xp: 50,
    attack: { name: 'Coup', bonus: 3, dice: [1, 8], dmgBonus: 1, dmgType: 'contondant', range: 1.6,
      inflict: { cond: 'poison', save: 'con', dc: 10, seconds: 8, text: 'La chair des fosses vous empoisonne.' } },
    undeadFortitude: true, immune: ['poison'], vulnerable: ['feu'], fearless: true,
    aggro: 5, leash: 10, cendre: [50, 70], drops: [['pain_benit', 0.25]], color: 0x4a6a4a, shape: 'humanoid', undead: true,
  },
  goule: {
    name: 'Frère sans visage', ac: 12, hp: [5, 8, 0], speed: 3.5, xp: 200, elite: true,
    attack: { name: 'Griffes', bonus: 4, dice: [1, 4], dmgBonus: 2, dmgType: 'tranchant', range: 1.6,
      paralyze: { save: 'con', dc: 10, seconds: 2 } },
    immune: ['poison'], lured: true,
    aggro: 7, leash: 10, cendre: [250, 400], drops: [['carnet_anselme', 1], ['potion_soins', 0.6], ['chapelet', 0.3], ['cotte_mailles', 0.12], ['arc_long', 0.12]], color: 0x7a4a6a, shape: 'humanoid', undead: true,
  },
  // --- La crypte du Glas (docs/niveaux/crypte.md ; carte grise, réglages à reprendre après le playtest) ---
  // La goule du caveau des abbés : celle des ruines, sans le carnet d'Anselme (il n'y en a qu'un).
  goule_crypte: {
    name: 'Frère sans visage', ac: 12, hp: [5, 8, 0], speed: 3.5, xp: 200, elite: true, sheet: 'goule',
    attack: { name: 'Griffes', bonus: 4, dice: [1, 4], dmgBonus: 2, dmgType: 'tranchant', range: 1.6,
      paralyze: { save: 'con', dc: 10, seconds: 2 } },
    immune: ['poison'], lured: true,
    aggro: 7, leash: 10, cendre: [250, 400], drops: [['chapelet', 0.3], ['cotte_mailles', 0.1]], color: 0x7a4a6a, shape: 'humanoid', undead: true,
  },
  // Les cinq du dauphin : des Levés un peu plus solides (ils portaient l'équipement du dauphin). Ils dorment dans
  // leurs linceuls jusqu'à ce que le sergent les appelle (Zone.tickBoss), par vagues. Mieux armés (CA 10), plus lents.
  leve_dauphin: {
    name: 'Levé du dauphin', ac: 10, hp: [2, 8, 4], speed: 2.2, xp: 100, sheet: 'zombie',
    attack: { name: 'Coup d’épée rouillée', bonus: 3, dice: [1, 4], dmgBonus: 1, dmgType: 'tranchant', range: 1.6 },
    undeadFortitude: true, immune: ['poison'], vulnerable: ['feu'], fearless: true,
    aggro: 14, leash: 14, cendre: [70, 90], drops: [], color: 0x4a5a6a, shape: 'humanoid', undead: true,
  },
  // Le sergent des six (boss, FP 2) : il compte ses hommes. Deux frappes ; « Rassemblement » : il relève un des siens
  // tombé (boss.rally fois par combat, toutes les boss.rallyEvery secondes au plus, au prix de son attaque) ; sensible
  // au contondant et au sel (règle des morts). boss.waves : [fraction de ses PV, nombre de Levés qui se lèvent].
  // Aussi rapide qu'un joueur : on ne le tient pas à distance. Réglé au bot (tools/simulation/crypte.mjs, docs/ETAT.md) :
  // la fiche proposait CA 15, une soixantaine de PV et des frappes plus lourdes, intenables pour un niveau 3 seul.
  sergent: {
    name: 'Le sergent des six', ac: 14, hp: [6, 8, 16], speed: 4, xp: 450, elite: true, sheet: 'squelette',
    attack: { name: 'Épée du dauphin', bonus: 4, dice: [1, 6], dmgBonus: 2, dmgType: 'tranchant', range: 1.6, strikes: 2 },
    vulnerable: ['contondant'], immune: ['poison'], fearless: true, bloodless: true,
    boss: { waves: [[0.7, 1], [0.5, 2], [0.3, 2]], rally: 2, rallyEvery: 10, unique: ['gambison_sergent', 'eu_gambison'] },
    aggro: 7, leash: 16, cendre: [1800, 1800], drops: [], color: 0x8a7a5a, shape: 'humanoid', undead: true,
  },
  // Les pendus du gibet de l'ouest : ils ne touchent jamais le sol. Couper la corde les tue net (voir Zone.cutRope).
  pendu: {
    name: 'Pendu du gibet', ac: 11, hp: [3, 8, 3], speed: 2.6, xp: 100,
    attack: { name: 'Corde', bonus: 4, dice: [1, 6], dmgBonus: 2, dmgType: 'contondant', range: 1.6,
      inflict: { cond: 'etourdi', save: 'con', dc: 11, seconds: 1.5, text: 'La corde se serre sur votre gorge.' } },
    dread: { save: 'sag', dc: 11, seconds: 3, text: 'Le pendu tourne la tête vers vous, sans que son corps bouge.' },
    rope: true, floating: true, sheet: 'zombie', immune: ['poison'], fearless: true, bloodless: true,
    aggro: 6, leash: 8, cendre: [100, 130], drops: [['clochette', 0.15], ['pain_benit', 0.15], ['rapiere', 0.06], ['gants_cuir', 0.06]], color: 0x5a5a4a, shape: 'humanoid', undead: true,
  },
};
