// Créatures, d'après les profils du SRD 5.2.1, adaptées au temps réel.
// speed : cases par seconde. aggro / leash : en cases.
export const MONSTERS = {
  loup: {
    name: 'Loup affamé', ac: 12, hp: [2, 8, 2], speed: 4.5, xp: 50,
    attack: { name: 'Morsure', bonus: 4, dice: [1, 6], dmgBonus: 2, dmgType: 'perforant', range: 1.5 },
    aggro: 6, leash: 14, gold: [0, 0], drops: [['dent_loup', 0.5]], color: 0x6b6b6b, shape: 'beast',
  },
  gobelin: {
    name: 'Gobelin pillard', ac: 15, hp: [3, 6, 0], speed: 3.5, xp: 50,
    attack: { name: 'Cimeterre', bonus: 4, dice: [1, 6], dmgBonus: 2, dmgType: 'tranchant', range: 1.6 },
    aggro: 6, leash: 12, gold: [1, 8], drops: [['potion_soins', 0.2], ['eclat_cloche', 0.25]], color: 0x5a7a2a, shape: 'small',
  },
  squelette: {
    name: 'Squelette', ac: 13, hp: [2, 8, 4], speed: 3, xp: 50,
    attack: { name: 'Épée courte', bonus: 5, dice: [1, 6], dmgBonus: 3, dmgType: 'perforant', range: 1.6 },
    vulnerable: ['contondant'], immune: ['poison'],
    aggro: 7, leash: 12, gold: [0, 4], drops: [['os_grave', 0.3]], color: 0xd8d0b8, shape: 'humanoid', undead: true,
  },
  zombie: {
    name: 'Zombie', ac: 8, hp: [2, 8, 6], speed: 2.2, xp: 50,
    attack: { name: 'Coup', bonus: 3, dice: [1, 8], dmgBonus: 1, dmgType: 'contondant', range: 1.6 },
    undeadFortitude: true, immune: ['poison'],
    aggro: 5, leash: 10, gold: [0, 2], drops: [['tablier_aubin', 0.5, { quest: 'tablier', step: 'chercher' }]], color: 0x4a6a4a, shape: 'humanoid', undead: true,
  },
  goule: {
    name: 'Frère sans visage', ac: 12, hp: [5, 8, 0], speed: 3.5, xp: 200, elite: true,
    attack: { name: 'Griffes', bonus: 4, dice: [1, 4], dmgBonus: 2, dmgType: 'tranchant', range: 1.6,
      paralyze: { save: 'con', dc: 10, seconds: 2 } },
    immune: ['poison'],
    aggro: 7, leash: 10, gold: [5, 20], drops: [['carnet_anselme', 1], ['potion_soins', 0.6]], color: 0x7a4a6a, shape: 'humanoid', undead: true,
  },
};
