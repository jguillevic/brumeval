// Accès fermés au public (server/zone.js, option acces ; passages gate: … de shared/map.js) ouverts par l'adresse :
// ?crypte, ou ?debug, ouvre la descente à la crypte du Glas (carte grise, docs/niveaux/crypte.md) et la commande
// /crypte du MJ. En hébergeant, l'adresse de l'hôte décide pour toute la partie. Module sans dépendance (testé).
export function accesDeLAdresse(search = globalThis.location?.search ?? '') {
  const q = new URLSearchParams(search);
  return q.has('crypte') || q.has('debug') ? ['crypte'] : [];
}
