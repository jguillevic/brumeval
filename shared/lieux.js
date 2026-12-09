// Lieux nommés de Cendrefort et de ses terres : la seule source des ancres du level design (docs/BACKLOG.md, monde-4).
// Emplois du temps des PNJ et des villageois, conditions des quêtes et des déclencheurs (near: { place, r }), écrits
// à découvrir (shared/lore.js), point de réveil, autel de la Veille : tout se réfère à un nom d'ici, jamais à des
// coordonnées recopiées. Déplacer un lieu, c'est changer une ligne.
//
// Module sans dépendance (pas d'import) : shared/map.js, shared/lore.js et shared/quests.js le lisent tous les trois.
// Chaque carte a ses propres lieux : PLACES_BY_MAP[id] (la carte du monde ouvert : 'cendrefort', shared/map.js, MAPS).

export const PLACES = {
  // Église de la Veille : autel (la flamme), nef, chœur où l'on se réveille.
  temple: { x: 49.5, y: 43.6 }, autel: { x: 49.5, y: 47.0 }, nef: { x: 49.5, y: 45.5 }, reveil: { x: 49.5, y: 50.4 },
  registre: { x: 52.5, y: 43.7 }, lutrin: { x: 47.5, y: 43.5 },
  temple_parvis: { x: 49.5, y: 57.2 },
  taverne: { x: 49.6, y: 70.3 }, taverne_table: { x: 51.5, y: 72.4 }, taverne_coin: { x: 50.5, y: 73.4 },
  forge: { x: 77.5, y: 61.5 }, maison_garin: { x: 40.4, y: 50.5 },
  puits: { x: 46.6, y: 61.6 }, cimetiere: { x: 58.5, y: 47.5 }, cimetiere_porte: { x: 63.5, y: 47.5 },
  marche: { x: 62.5, y: 70.5 }, place: { x: 65.5, y: 70.8 }, echoppe: { x: 70.5, y: 61.5 },
  porte_nord: { x: 64.5, y: 39.6 }, porte_sud: { x: 64.5, y: 92.5 }, porte_est: { x: 95.5, y: 65.5 }, porte_ouest: { x: 34.6, y: 65.5 },
  fontaine: { x: 65.8, y: 72.5 }, parvis: { x: 55.5, y: 60.5 },
  // Tournée de nuit de la charrette d'Aubin, hors les murs (porte ouest, gibet, ruines du Glas, porte sud).
  porte_ouest_dehors: { x: 31.5, y: 65.5 }, gibet_route: { x: 27.5, y: 66.5 }, chemin_ouest: { x: 21.5, y: 66.5 },
  ruines_porte: { x: 42.5, y: 101.5 }, porte_sud_dehors: { x: 64.5, y: 96.5 },
  // Devant la porte du mausolée des abbés, au milieu du cimetière des ruines : on descend à la crypte du Glas, on en remonte là.
  crypte_mausolee: { x: 43.5, y: 106.5 },
  // Gibet de l'ouest : au bord du chemin, hors les murs (la borne où Aubin laisse le tablier).
  gibet: { x: 26.5, y: 64.5 },
  // Écrits à découvrir hors du bourg.
  stele_ruines: { x: 44.5, y: 101.5 }, // entrée des ruines du Glas
  carnet_chasseur: { x: 52.5, y: 24.5 }, peau_gobelin: { x: 110.5, y: 66.5 },
  eclat_camp: { x: 119.5, y: 68.5 }, eclat_ruines: { x: 31.5, y: 110.5 }, tombe_abbe: { x: 30.5, y: 114.5 },
};

// Où écrire le nom d'une région sur la carte de zone, quand son centre tombe sur une autre (le bourg entoure la place
// du marché, déjà nommée). Une ancre d'étiquette, pas un lieu où l'on va : elle peut tomber sur un toit.
export const LABELS = { Cendrefort: { x: 80, y: 44 } };

// Lieux par carte. Une carte sans lieux nommés en a une liste vide.
export const PLACES_BY_MAP = {
  cendrefort: PLACES,
  // Carte d'essai (shared/map.js, MAPS.essai) : la salle grise, et la sortie qui remonte aux ruines.
  essai: { arrivee: { x: 4.5, y: 11.5 }, centre: { x: 6.5, y: 6.5 } },
  // La crypte du Glas (shared/map.js, buildCrypte ; docs/niveaux/crypte.md, section 2), en carte grise.
  crypte: {
    arrivee: { x: 19.5, y: 4.5 },          // au pied de l'escalier, dans le narthex
    narthex: { x: 19.5, y: 7.5 },
    ossuaire: { x: 7.5, y: 17.5 }, caisse: { x: 1.5, y: 18.5 }, // la petite caisse, dans le renfoncement
    chapelle: { x: 33.5, y: 14.5 }, eclat_chapelle: { x: 37.5, y: 19.5 }, // derrière les piliers et la cloison, au fond
    caveau: { x: 18.5, y: 26.5 }, gisant_masse: { x: 12.5, y: 23.5 }, tombeau_helier: { x: 24.5, y: 29.5 },
    antichambre: { x: 17.5, y: 36.5 },
    grille: { x: 21.5, y: 35.5 },          // côté boss, devant la grille (on l'ouvre de là)
    raccourci: { x: 23.5, y: 35.5 },       // derrière la grille, au bout du couloir qui descend du narthex
    linceuls: { x: 18.5, y: 45.5 }, septieme_linceul: { x: 23.5, y: 50.5 },
  },
};

// Coordonnées { x, y } d'un lieu nommé (carte du monde ouvert par défaut) ; une faute de nom est une erreur.
export function at(name, map = 'cendrefort') {
  const p = PLACES_BY_MAP[map]?.[name];
  if (!p) throw new Error(`Lieu inconnu : ${map}/${name}`);
  return { x: p.x, y: p.y };
}
