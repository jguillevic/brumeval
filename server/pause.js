// Pause tactique, à la manière de Baldur's Gate 1.
// L'état de pause appartient à la PARTIE (un serveur = une partie de 1 à 16 joueurs), pas à une zone :
// toutes les zones d'une même partie partagent le même objet GamePause et se figent ensemble.
// En solo (local-net), la partie n'a qu'un joueur ; en ligne, chacun peut figer ou relancer la partie
// pour tout le monde (droits « tous »), ou seulement l'hôte et les MJ (droits « hote »).

export const PAUSE_RIGHTS = ['tous', 'hote'];

// Pauses automatiques. Le serveur n'en déclenche aucune tant que le client n'a pas envoyé ses réglages
// (message { t: 'autopause' }) : les valeurs par défaut vivent côté client (voir client/pause-ui.js).
// Par défaut, toutes sont désactivées (pause manuelle seule), côté serveur comme côté client.
export const AUTO_PAUSES = {
  enemy: 'ennemi en vue',
  wounded: 'gravement blessé',
  kill: 'cible tuée',
  ability: 'fin de capacité',
  bag: 'ouverture du sac',   // solo seulement : voir Zone.handlePause (message « bagopen »)
};
export const WOUNDED_RATIO = 0.25;  // « gravement blessé » : PV sous 25 % du maximum
export const ENEMY_SIGHT = 10;      // cases : au-delà de la portée d'agression des monstres (5 à 7)
export const ENEMY_FORGET = 14;     // hystérésis : un ennemi resorti de la vue peut de nouveau déclencher

export class GamePause {
  constructor({ rights = 'tous' } = {}) {
    this.state = null;  // null, ou { by, reason, detail }
    this.rights = PAUSE_RIGHTS.includes(rights) ? rights : 'tous';
  }
  get paused() { return this.state !== null; }
}

// Réglages envoyés par le client : uniquement des booléens connus.
export function sanitizeAutoPause(prefs) {
  const out = {};
  for (const k of Object.keys(AUTO_PAUSES)) out[k] = !!prefs?.[k];
  return out;
}
