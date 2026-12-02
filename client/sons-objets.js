// Bruits d'inventaire : prendre, poser, équiper, ôter, refuser, payer. Le geste vient du sac (client/ui-sac.js, main.js),
// la matière de l'objet de shared/matieres.js ; le son lui-même est synthétisé (client/audio.js, méthode `objet`).
// Équiper et ôter sonnent à la réponse du serveur (il peut refuser : alors un son d'erreur), pas à l'envoi.
import { audio } from './audio.js';
import { matiere } from '../shared/matieres.js';

let attente = null; // dernier ordre d'équipement envoyé : { geste, id, at }
const FRAICHEUR = 2500; // ms : une réponse plus tardive n'est plus pour nous

export const sonObjet = (geste, id) => audio.objet(geste, id ? matiere(id) : 'cuir');
export const sonRefus = () => audio.objet('refus');
export const sonOr = () => audio.objet('or');

// Un ordre equip / unequip vient de partir : on attend la réponse du serveur pour savoir quel son jouer.
export function annoncerEquipement(geste, id) { attente = { geste, id, at: performance.now() }; }

// Ligne de journal reçue. Renvoie true si elle a été « consommée » (pas de son de butin par-dessus).
export function reponseJournal(text, kind) {
  const a = attente && performance.now() - attente.at < FRAICHEUR ? attente : null;
  if (/^Vous équipez :/.test(text)) { sonObjet('equiper', a?.id); attente = null; return true; }
  if (/^Vous rangez :/.test(text)) { sonObjet('oter', a?.id); attente = null; return true; }
  if (a && kind === 'warn') { sonRefus(); attente = null; return true; }
  return false;
}
