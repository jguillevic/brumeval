// Services du bourg payés en cendre (lot 6c, docs/PILIERS.md « À quoi sert la cendre »). Données et fonctions pures,
// partagées par le serveur (qui fait autorité : server/quests.js, effets « messe », « achat », « rachat ») et par les
// textes des PNJ (shared/lore.js). Les soins ne s’achètent pas ; la réparation attend une usure de l’équipement, qui
// n’existe pas.
//
// Calibrage (tools/simulation/economie.mjs, docs/ETAT.md) : le niveau 2 coûte 300 cendres et le niveau 3, 600. Une
// mort coûte 10 de Communion (shared/communion.js) : une messe en rachète deux pour 150 cendres, la moitié du niveau 2.
import { COMMUNION } from './communion.js';
import { cendres } from './cendre.js';

// --- Messes et offrandes, à la Veille (Mère Aldegonde) ------------------------------------------------------------
// La monnaie rachète un peu de ce que la mort a pris : chaque service fait redescendre la Communion.
// Une messe par jour de jeu au plus (on ne dit pas deux messes le même jour pour le même mort) ; l’offrande, à volonté.
export const MESSE = { prix: 150, communion: 20 };
export const OFFRANDE = { prix: 30, communion: 3 };
// Une messe rachète deux morts (2 × COMMUNION.mort) ; une offrande, une gorgée de fiole (COMMUNION.gorgee).
export const MESSES_PAR_JOUR = 1;

// --- Pain bénit, béni par Aldegonde et vendu à la Veille ------------------------------------------------------------
// Prix : VALUE.pain_benit (shared/commerce.js). Achats possibles par ce biais (effet « achat » des dialogues).
export const ACHATS_VEILLE = ['pain_benit'];

// --- Rachat de sa dépouille, par Bertil -------------------------------------------------------------------------------
// Le vieux fossoyeur va chercher la dépouille à la brouette et la couche près des tombes, au cimetière, où elle attend
// son propriétaire. Il prend le tiers de la cendre qu’elle garde, RACHAT_MIN au moins, pris d’abord sur la dépouille,
// puis dans la bourse. Le dilemme : retourner la chercher (tout reprendre, au risque de mourir encore et de tout
// perdre), ou payer Bertil et repartir plus léger.
export const RACHAT_PART = 1 / 3;
export const RACHAT_MIN = 30;
export function prixRachat(cendreDepouille) {
  const n = Math.max(0, Math.floor(cendreDepouille ?? 0));
  return Math.max(RACHAT_MIN, Math.ceil(n * RACHAT_PART));
}
// Ce que paie le joueur : { prix, surDepouille, enBourse, possible }.
export function partageRachat(cendreDepouille, bourse) {
  const prix = prixRachat(cendreDepouille);
  const surDepouille = Math.min(prix, Math.max(0, cendreDepouille ?? 0));
  const enBourse = prix - surDepouille;
  return { prix, surDepouille, enBourse, possible: enBourse <= Math.max(0, bourse ?? 0) };
}
// Libellé du prix, dans la bouche de Bertil.
export const prixRachatTexte = (cendreDepouille) => cendres(prixRachat(cendreDepouille));

// Repères pour les tests et la simulation.
export const MORTS_PAR_MESSE = MESSE.communion / COMMUNION.mort;
