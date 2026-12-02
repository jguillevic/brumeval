// Registre des panneaux de l'interface : ce qui est ouvert, comment le fermer, ce qui bloque le déplacement au clavier.
// Une seule source pour Échap, pour « le joueur agit dans le monde » et pour les panneaux de gauche, qui partagent la
// même place (fiche, sac, journal, pauses) : un seul ouvert à la fois.
//
// Chaque panneau : {
//   id,                 nom court ('fiche', 'sac'…)
//   ouvert(),           true s'il est affiché
//   fermer(),           le ferme ; renvoie false s'il refuse (dialogue obligatoire). Absent : ne se ferme pas (mort).
//   modal,              booléen ou fonction : tant qu'il est ouvert, pas de déplacement au clavier
//   lateral,            panneau de gauche : ouvrir l'un ferme les autres
//   jeu,                fermé quand le joueur agit dans le monde (clic au sol, marche, porte, changement de zone)
//   echap,              'prioritaire' : Échap ne ferme que lui, avant toute autre chose (montée de niveau)
//                       'seul'        : Échap ne ferme que lui s'il est ouvert (menu)
//                       true          : fermé par Échap avec tous les autres ; false (défaut) : jamais
// }
export function createPanneaux() {
  const liste = [];
  const vrai = (v) => (typeof v === 'function' ? v() : !!v);
  const fermer = (p) => !!p.fermer && p.ouvert() && p.fermer() !== false;

  return {
    ajouter(...panneaux) { liste.push(...panneaux); return this; },
    get: (id) => liste.find((p) => p.id === id) ?? null,
    estOuvert: (id) => !!liste.find((p) => p.id === id)?.ouvert(),

    // Avant d'ouvrir un panneau de gauche : ferme les autres panneaux de gauche.
    ouvrirLateral(id) {
      for (const p of liste) if (p.lateral && p.id !== id) fermer(p);
    },

    // Échap, premier temps : un panneau « prioritaire » ouvert est fermé seul. true s'il y en avait un.
    echapPrioritaire() {
      const p = liste.find((x) => x.echap === 'prioritaire' && x.ouvert());
      if (!p) return false;
      fermer(p);
      return true;
    },

    // Échap : ferme le panneau « seul » ouvert (menu), sinon tout ce qu'Échap ferme. true si quelque chose a été fermé.
    echap() {
      const seul = liste.find((x) => x.echap === 'seul' && x.ouvert());
      if (seul) return fermer(seul);
      return this.fermerTout();
    },

    // Ferme tout ce qu'Échap ferme (sans le menu ni les panneaux prioritaires). true si quelque chose a été fermé.
    fermerTout() {
      let ferme = false;
      for (const p of liste) if (p.echap === true && fermer(p)) ferme = true;
      return ferme;
    },

    // Le joueur agit dans le monde : ferme ce qui doit l'être (fouille, commerce, carte, dialogue, écrit, menu).
    fermerJeu() {
      for (const p of liste) if (p.jeu) fermer(p);
    },

    // Un panneau modal est ouvert : pas de déplacement au clavier.
    modalOuvert: () => liste.some((p) => p.ouvert() && vrai(p.modal)),
  };
}
