import { LORE_OBJECTS } from './lore.js';
import { PLACES, PLACES_BY_MAP, at } from './lieux.js';

// Carte du monde ouvert, générée de façon déterministe (même résultat côté serveur et client).
// Plus tard : cartes dessinées dans Tiled et chargées depuis des fichiers JSON.

export const T = { GRASS: 0, PATH: 1, WATER: 2, TREE: 3, FLOOR: 4, WALL: 5, DEAD: 6, TEMPLE: 7, GRAVE: 8, DIRT: 9, HOUSE: 10, TAVERN: 11, FORGE: 12, WELL: 13, BWALL: 14, BFLOOR: 15, DOOR: 16, FURN: 17, PROP: 18 };
const BLOCKING = new Set([T.WATER, T.TREE, T.WALL, T.TEMPLE, T.GRAVE, T.HOUSE, T.TAVERN, T.FORGE, T.WELL, T.BWALL, T.FURN, T.PROP]);

// Bâtiments : l'intérieur occupe exactement l'empreinte extérieure (même taille dedans et dehors).
// Une empreinte peut réunir plusieurs rectangles (l'église : nef + clocher-porche).
// Les portes sont sur une face visible de l'extérieur (bord bas = face gauche, bord droit = face droite).
// roof : 'pignon' (toit à deux pans) ou 'fleche' (flèche de clocher). closed : maison fermée, sans intérieur.
const SLATE = { top: '#3a3e44', left: '#2a2a2c', right: '#36363a', roof: '#2e3238' };

// --- Modèles de bâtiments (docs/village-spec.md §1) ------------------------------------
// Taille en orientation _a (largeur x × profondeur y), porte comptée depuis le coin.
// Un modèle est rendu une fois (coin à l'origine) ; chaque exemplaire recale l'image par translation.
const TORCHIS = { top: '#3a2e20', left: '#5a4c38', right: '#6a5a44' };
const COLOMBAGE = { top: '#3a2420', left: '#5a4a38', right: '#6a5844' };
const PLANCHES = { top: '#2e2418', left: '#4a3a28', right: '#584630' };
const PIERRE = { top: '#3a3836', left: '#3a3632', right: '#46423c' };
export const TEMPLATES = {
  masure: { w: 4, h: 3, door: 1, name: 'Masure', height: 26, roofColor: '#5e5030', colors: TORCHIS, timber: true, closed: true },
  maison_petite: { w: 4, h: 4, door: 1, name: 'Maison', height: 30, roofColor: '#4a2a1c', colors: COLOMBAGE, timber: true, closed: true },
  maison: { w: 5, h: 4, door: 2, name: 'Maison', height: 40, roofColor: '#4e2c1e', colors: COLOMBAGE, timber: true, closed: true },
  maison_haute: { w: 6, h: 5, door: 2, name: 'Maison haute', height: 52, roofColor: '#3e2418', colors: COLOMBAGE, timber: true, closed: true },
  maison_pierre: { w: 5, h: 5, door: 2, name: 'Maison de pierre', height: 36, roofColor: '#2e3238', colors: PIERRE, stone: true, closed: true },
  grange: { w: 8, h: 5, door: 3, name: 'Grange', height: 40, roofColor: '#5e5030', colors: PLANCHES, timber: true, closed: true },
  ecurie: { w: 7, h: 4, door: 3, name: 'Écurie', height: 30, roofColor: '#4a2a1c', colors: PLANCHES, timber: true, closed: true },
  tour_garde: { w: 3, h: 3, door: 1, name: 'Tour de guet', height: 96, roof: 'tour', roofColor: '#2a2f36', colors: PIERRE, stone: true, closed: true },
  tour_courtine: { w: 3, h: 3, door: 1, name: 'Tour de courtine', height: 70, roof: 'tour', roofColor: '#2a2f36', colors: PIERRE, stone: true, closed: true },
  // Intérieurs : mobilier relatif au coin en orientation _a (échangé en _b). Les murs occupent le pourtour.
  boulangerie: { w: 6, h: 5, door: 2, name: 'Boulangerie', height: 40, roofColor: '#4a2a1c', colors: COLOMBAGE, timber: true, closed: false,
    furniture: [ // aligné sur meta.meubles du rendu Blender (boulangerie_a)
      { type: 'four', x: 4, y: 1 }, { type: 'petrin', x: 2, y: 1 }, { type: 'petrin', x: 3, y: 1 }, { type: 'etagere', x: 1, y: 1 },
      { type: 'comptoir', x: 3, y: 3 }, { type: 'comptoir', x: 4, y: 3 }, { type: 'sacs', x: 1, y: 3 },
    ] },
  echoppe: { w: 5, h: 5, door: 2, name: 'Échoppe', height: 38, roofColor: '#3e2418', colors: COLOMBAGE, timber: true, closed: false,
    furniture: [ // aligné sur meta.meubles du rendu Blender (echoppe_a)
      { type: 'etagere', x: 1, y: 1 }, { type: 'etagere', x: 2, y: 1 }, { type: 'coffre', x: 3, y: 1 },
      { type: 'comptoir', x: 1, y: 2 }, { type: 'comptoir', x: 2, y: 2 }, { type: 'tonneau', x: 1, y: 3 },
    ] },
};

// Exemplaire d'un modèle : empreinte et porte calculées d'après la spécification.
// _a : grand côté le long de x, porte sur le bord y1 ; _b : dimensions échangées, porte sur le bord x1.
export function placeTemplate(id, template, orientation, x0, y0, opts = {}) {
  const t = TEMPLATES[template];
  const ob = orientation === 'b';
  const w = ob ? t.h : t.w, h = ob ? t.w : t.h;
  const x1 = x0 + w - 1, y1 = y0 + h - 1;
  const door = ob ? { x: x1, y: y0 + t.door } : { x: x0 + t.door, y: y1 };
  const furniture = (opts.furniture ?? t.furniture ?? []).map((f) => (ob ? { type: f.type, x: x0 + f.y, y: y0 + f.x } : { type: f.type, x: x0 + f.x, y: y0 + f.y }));
  return {
    id, name: opts.name ?? t.name, template, orientation, render: `${template}_${orientation}`,
    rects: [{ x0, y0, x1, y1, height: opts.height ?? t.height, roof: t.roof ?? 'pignon', roofColor: opts.roofColor ?? t.roofColor }],
    door, colors: opts.colors ?? t.colors, timber: !!t.timber, stone: !!t.stone, closed: opts.closed ?? t.closed,
    furniture, origine: { x0: 0, y0: 0 }, shift: { dx: x0, dy: y0 }, home: !!opts.home,
  };
}

// --- Le bourg de Cendrefort -------------------------------------------------------------
// Enceinte : x 34..96, y 38..94. Grand-rue nord-sud (x 63..65), rue des Portes est-ouest (y 64..66),
// place du marché au croisement (x 55..72, y 67..79), église et parvis au nord-ouest, ferme au sud-ouest.
export const WALLS = { x0: 34, y0: 38, x1: 96, y1: 94 };
// --- Faubourgs hors les murs ---------------------------------------------------------------
// Relais au nord, sur la route de la forêt ; tanneurs au sud, à l'écart des ruines (eaux sales, odeurs).
export const FAUBOURGS = [
  { name: 'Faubourg du Relais', x0: 46, y0: 21, x1: 78, y1: 36 },
  { name: 'Faubourg des Tanneurs', x0: 52, y0: 96, x1: 96, y1: 113 },
];

// Disposition du bourg et de ses abords (bâtiments, objets de décor) : reconstruite à chaque appel, pour que chaque
// monde ait ses propres objets (aucun état de module partagé entre deux cartes, ni entre deux mondes).
function cendrefortLayout() {
  const BUILDINGS = [
    { id: 'eglise', name: 'Église de la Veille',
      rects: [{ x0: 28, y0: 22, x1: 35, y1: 32, height: 52, roof: 'pignon', roofColor: '#2f343b' },
        { x0: 30, y0: 32, x1: 33, y1: 36, height: 92, roof: 'fleche', roofColor: '#2a2f36' }],
      door: { x: 31, y: 36 }, colors: { top: '#5a5246', left: '#3a352c', right: '#4a4438' }, stone: true,
      furniture: [
        { type: 'autel', x: 31, y: 23 }, { type: 'autel', x: 32, y: 23 },
        { type: 'cierges', x: 29, y: 23 }, { type: 'cierges', x: 34, y: 23 },
        ...[26, 28, 30].flatMap((y) => [29, 30, 33, 34].map((x) => ({ type: 'banc', x, y }))),
      ] },
    { id: 'auberge', name: 'Auberge du Dernier Glas', rects: [{ x0: 19, y0: 34, x1: 25, y1: 40, height: 40, roof: 'pignon', roofColor: '#4a2a1c' }],
      door: { x: 25, y: 37 }, colors: { top: '#4a2e1e', left: '#5a4a38', right: '#6a5844' }, timber: true,
      furniture: [
        { type: 'tonneau', x: 20, y: 35 }, { type: 'tonneau', x: 21, y: 35 },
        { type: 'comptoir', x: 20, y: 37 }, { type: 'comptoir', x: 21, y: 37 },
        { type: 'table', x: 23, y: 36 }, { type: 'table', x: 23, y: 38 }, { type: 'foyer', x: 24, y: 35 },
      ] },
    { id: 'forge', name: 'Forge de Garin', rects: [{ x0: 39, y0: 33, x1: 44, y1: 38, height: 34, roof: 'pignon', roofColor: '#2e3238' }],
      door: { x: 41, y: 38 }, colors: { top: '#3a3836', left: '#3a3632', right: '#46423c' }, stone: true,
      furniture: [{ type: 'foyer', x: 42, y: 34 }, { type: 'foyer', x: 43, y: 34 }, { type: 'enclume', x: 41, y: 36 }, { type: 'etagere', x: 40, y: 34 }] },
    { id: 'maison_garin', name: 'Maison de Garin', rects: [{ x0: 19, y0: 25, x1: 24, y1: 30, height: 34, roof: 'pignon', roofColor: '#4a2a1c' }],
      door: { x: 24, y: 28 }, colors: { top: '#3a2420', left: '#5a4a38', right: '#6a5844' }, timber: true,
      furniture: [{ type: 'lit', x: 20, y: 26 }, { type: 'lit', x: 20, y: 27 }, { type: 'table', x: 23, y: 26 }, { type: 'etagere', x: 23, y: 29 }] },
    // Maisons fermées (volets clos depuis la fièvre).
    { id: 'maison_1', name: 'Maison close', closed: true, rects: [{ x0: 38, y0: 40, x1: 43, y1: 43, height: 32, roof: 'pignon', roofColor: '#4a2a1c' }], colors: { top: '#3a2420', left: '#5a4a38', right: '#6a5844' }, timber: true, furniture: [] },
    { id: 'maison_2', name: 'Maison close', closed: true, rects: [{ x0: 19, y0: 41, x1: 23, y1: 43, height: 30, roof: 'pignon', roofColor: '#3e2418' }], colors: { top: '#3a2420', left: '#55463a', right: '#645446' }, timber: true, furniture: [] },
    { id: 'maison_3', name: 'Maison close', closed: true, rects: [{ x0: 19, y0: 21, x1: 23, y1: 23, height: 30, roof: 'pignon', roofColor: '#4a2a1c' }], colors: { top: '#3a2420', left: '#5a4a38', right: '#6a5844' }, timber: true, furniture: [] },
    { id: 'maison_4', name: 'Presbytère abandonné', closed: true, rects: [{ x0: 28, y0: 40, x1: 30, y1: 43, height: 30, roof: 'pignon', roofColor: '#2e3238' }], colors: SLATE, stone: true, furniture: [] },
    // Mausolée des abbés, au milieu du cimetière clos des ruines du Glas : l'entrée de la crypte (docs/niveaux/crypte.md).
    // Sans intérieur : sa porte (face est) est le passage « crypte_descente » (buildCendrefort, passages). Rendu Blender :
    // tools/blender/mausolee.py (emprise et porte à ne pas changer sans refaire le rendu).
    { id: 'mausolee_glas', name: 'Mausolée des abbés', closed: true, rects: [{ x0: 40, y0: 105, x1: 42, y1: 107, height: 78, roof: 'pignon', roofColor: '#2a2f36' }],
      door: { x: 42, y: 106 }, colors: SLATE, stone: true, furniture: [] },
  ];

  // Emplacements dans le bourg. Les bâtiments uniques sont décrits dans leurs coordonnées d'origine
  // (celles utilisées pour les rendus Blender), puis déplacés : un rendu se recale simplement par translation.
  // Valeur = coin (x0, y0) de l'empreinte sur la carte actuelle.
  const PLACE_AT = {
    eglise: [46, 41], auberge: [48, 68], maison_garin: [38, 47], forge: [74, 58],
    maison_1: [85, 43], maison_2: [67, 81], maison_3: [74, 89], maison_4: [41, 41],
  };
  for (const b of BUILDINGS) {
    b.origine = { x0: Math.min(...b.rects.map((r) => r.x0)), y0: Math.min(...b.rects.map((r) => r.y0)) };
    const [tx, ty] = PLACE_AT[b.id] ?? [b.origine.x0, b.origine.y0];
    const dx = tx - b.origine.x0, dy = ty - b.origine.y0;
    b.shift = { dx, dy };
    for (const r of b.rects) { r.x0 += dx; r.x1 += dx; r.y0 += dy; r.y1 += dy; }
    if (b.door) b.door = { x: b.door.x + dx, y: b.door.y + dy };
    for (const f of b.furniture) { f.x += dx; f.y += dy; }
  }

  // --- Objets de décor (docs/village-spec.md §2) ---------------------------------------
  // cases : relatives à la première case ; blocks : la case devient infranchissable (T.PROP).
  const PROP_CASES = {
    etal: [[0, 0], [1, 0]], charrette: [[0, 0], [1, 0]], abreuvoir: [[0, 0], [1, 0]], linge: [[0, 0], [1, 0]],
    fontaine: [[0, 0], [1, 0], [0, 1], [1, 1]],
  };
  const NON_BLOCKING = new Set(['potager']);
  const DECOR = [];
  const prop = (key, x, y, opts = {}) => DECOR.push({ key, x, y, cases: PROP_CASES[key] ?? [[0, 0]], blocks: !NON_BLOCKING.has(key), ...opts });
  const palX = (x0, x1, y) => { for (let x = x0; x <= x1; x++) prop('palissade_x', x, y); };
  const palY = (x, y0, y1) => { for (let y = y0; y <= y1; y++) prop('palissade_y', x, y); };

  let nLogis = 0;
  const logis = (tpl, ori, x0, y0, opts = {}) => {
    const b = placeTemplate(`logis_${String(++nLogis).padStart(2, '0')}`, tpl, ori, x0, y0, { home: true, ...opts });
    BUILDINGS.push(b);
    return b;
  };
  // Rendu propre à chaque tour de porte (tools/blender/bourg.py, tour_porte_*) : la courtine n'arrive que d'un côté,
  // raccordée par une porte au niveau du chemin de ronde. Les tours est et ouest sont la transposée (_b) des nord et sud.
  const TOUR_RENDU = { tour_n1: 'n1_a', tour_n2: 'n2_a', tour_s1: 's1_a', tour_s2: 's2_a',
    tour_o1: 'n1_b', tour_o2: 'n2_b', tour_e1: 's1_b', tour_e2: 's2_b' };
  const tour = (id, ori, x0, y0) => {
    const b = placeTemplate(id, 'tour_garde', ori, x0, y0);
    b.render = `tour_porte_${TOUR_RENDU[id]}`;
    BUILDINGS.push(b);
  };

  // Portes fortifiées : une tour de guet de chaque côté.
  tour('tour_n1', 'a', 60, 37); tour('tour_n2', 'a', 66, 37);
  tour('tour_s1', 'a', 60, 93); tour('tour_s2', 'a', 66, 93);
  tour('tour_e1', 'b', 95, 61); tour('tour_e2', 'b', 95, 67);
  tour('tour_o1', 'b', 33, 61); tour('tour_o2', 'b', 33, 67);
  // Tours rondes de courtine, à cheval sur l'enceinte (même emprise que les tours de porte), un rendu par côté
  // (tools/blender/rempart.py) : coin de coordonnée paire le long du mur (phase de la maçonnerie rendue).
  const tourC = (id, side, at) => {
    const V = WALLS, ns = side === 'n' || side === 's';
    const b = placeTemplate(id, 'tour_courtine', ns ? 'a' : 'b', ns ? at : side === 'o' ? V.x0 - 1 : V.x1 - 1,
      ns ? (side === 'n' ? V.y0 - 1 : V.y1 - 1) : at);
    b.render = `tour_courtine_${side}_a`;
    BUILDINGS.push(b);
  };
  tourC('tour_c_n1', 'n', 74); tourC('tour_c_n2', 'n', 86);
  tourC('tour_c_s1', 's', 42); tourC('tour_c_s2', 's', 52);
  tourC('tour_c_o1', 'o', 48); tourC('tour_c_o2', 'o', 74);
  tourC('tour_c_e1', 'e', 46); tourC('tour_c_e2', 'e', 82);

  // Commerces.
  BUILDINGS.push(placeTemplate('boulangerie', 'boulangerie', 'b', 49, 77, { name: 'Boulangerie' }));
  BUILDINGS.push(placeTemplate('echoppe', 'echoppe', 'a', 67, 59, { name: 'Échoppe du colporteur' }));
  // Ferme, côté champs (sud-ouest).
  BUILDINGS.push(placeTemplate('grange', 'grange', 'a', 36, 79));
  BUILDINGS.push(placeTemplate('ecurie', 'ecurie', 'a', 36, 87));
  // Écurie de l'auberge, derrière elle (à l'ouest, côté rue des Granges) : porte au sud sur une petite cour.
  BUILDINGS.push(placeTemplate('ecurie_auberge', 'ecurie', 'a', 38, 69, { name: "Écurie de l’auberge", closed: true }));

  // Logis. Nord-est, rangée 1 (portes sur la rue des Tonneliers, y 47..48).
  logis('maison_petite', 'a', 67, 43); logis('maison_petite', 'b', 73, 43); logis('masure', 'a', 79, 44);
  // Nord-est, rangée 2 (rue Basse, y 56..57).
  logis('maison_pierre', 'a', 67, 51); logis('masure', 'b', 74, 52); logis('maison', 'a', 79, 52); logis('maison_haute', 'b', 86, 50);
  // Nord-est, rangée 3 (sur la rue des Portes).
  logis('maison', 'a', 82, 60); logis('masure', 'a', 89, 61);
  // Sud-est, rangée 1 (rue des Puisatiers, y 75..76).
  logis('maison_haute', 'a', 74, 70); logis('maison_pierre', 'b', 82, 70); logis('maison', 'a', 89, 72);
  // Sud-est, rangée 2 (rue du Four, y 84..85).
  logis('masure', 'b', 74, 80); logis('maison_haute', 'a', 79, 79); logis('maison', 'a', 87, 80);
  // Sud-est, rangée 3 (chemin de ronde, y 92..93).
  logis('maison_pierre', 'a', 67, 86); logis('masure', 'a', 82, 89); logis('maison', 'b', 88, 87);
  // Sous le marché, à l'ouest de la grand-rue (portes vers l'est).
  logis('maison', 'b', 59, 81); logis('masure', 'b', 54, 85);
  // Ouest : ruelle de l'église et rue des Portes.
  logis('masure', 'b', 36, 41);
  logis('maison_petite', 'b', 40, 55); logis('masure', 'a', 38, 61);
  // Sud-ouest, devant la ferme (rue des Granges, y 75..76).
  // (la maison de pierre qui était ici a cédé la place à l'écurie de l'auberge, derrière celle-ci)
  // Hameau des champs, hors les murs (portes au sud).
  logis('masure', 'a', 22, 93); logis('maison_petite', 'a', 28, 92);

  // Relais : grande maison (auberge de relais, fermée), écurie, maréchal, quelques logis.
  BUILDINGS.push(placeTemplate('relais', 'maison_haute', 'b', 53, 26, { name: 'Relais du Gué-aux-Loups', closed: true }));
  BUILDINGS.push(placeTemplate('relais_ecurie', 'ecurie', 'a', 65, 28, { name: 'Écurie du relais', closed: true }));
  logis('masure', 'a', 53, 34); logis('maison_petite', 'a', 66, 22); logis('masure', 'a', 72, 23); logis('maison', 'b', 47, 28);
  prop('lanterne', 59, 30); prop('lanterne', 63, 34); prop('abreuvoir', 65, 32); prop('botte_foin', 72, 28); prop('botte_foin', 73, 29);
  prop('charrette', 57, 22); prop('tonneaux', 59, 27); prop('tas_bois', 51, 36); prop('linge', 67, 35);
  for (const [x, y] of [[47, 34], [48, 34], [49, 34], [47, 35], [48, 35], [49, 35]]) prop('potager', x, y);
  palX(69, 76, 33); palY(76, 26, 32);
  // Tanneurs : tannerie (fermée), séchoirs, grange, logis le long de la route du sud.
  BUILDINGS.push(placeTemplate('tannerie', 'echoppe', 'a', 86, 106, { name: 'Tannerie', closed: true }));
  BUILDINGS.push(placeTemplate('grange_sud', 'grange', 'a', 73, 98, { name: 'Grange aux peaux', closed: true }));
  logis('maison_pierre', 'a', 66, 98); logis('masure', 'a', 84, 98); logis('masure', 'b', 57, 98);
  logis('maison', 'a', 66, 106); logis('masure', 'b', 73, 106); logis('maison_haute', 'a', 78, 106);
  prop('lanterne', 61, 100); prop('lanterne', 64, 104); prop('lanterne', 84, 104);
  for (const x of [86, 88, 90]) prop('linge', x, 101);   // peaux tendues à sécher
  prop('tonneaux', 92, 107); prop('tonneaux', 92, 109); prop('caisses', 91, 111); prop('charrette', 70, 104);
  prop('tas_bois', 81, 102); prop('arbre_village', 94, 99); prop('arbre_village', 55, 108);
  palX(86, 92, 112); palY(93, 103, 111);
  for (const [x, y] of [[58, 104], [59, 104], [60, 104], [58, 105], [59, 105], [60, 105]]) prop('potager', x, y);

  // Place du marché : fontaine, étals, bancs, lanternes, pilori.
  prop('fontaine', 63, 72);
  for (const [x, y] of [[57, 69], [60, 69], [67, 69], [70, 69], [57, 76], [60, 76], [67, 76], [70, 76]]) prop('etal', x, y);
  prop('banc', 60, 73); prop('banc', 67, 73); prop('pilori', 70, 73);
  prop('charrette', 56, 78); prop('tonneaux', 72, 77); prop('caisses', 72, 78);
  prop('arbre_village', 57, 73);
  // Cour de l'écurie de l'auberge : abreuvoir, foin, charrette (la case devant la porte reste libre).
  prop('abreuvoir', 38, 73); prop('botte_foin', 43, 73); prop('botte_foin', 44, 74); prop('charrette', 39, 67); prop('tonneaux', 43, 67);
  // Fourches patibulaires hors les murs, sur le bord nord du chemin de l'ouest, bien en vue des voyageurs.
  prop('gibet', 26, 63);
  // Cimetière des ruines du Glas, autour du mausolée des abbés : clôture et portail au nord (x 43..44), devant la stèle.
  palX(36, 42, 103); palX(45, 46, 103); palX(36, 46, 110); palY(36, 104, 109); palY(46, 104, 109);
  // Croix de carrefour : bord de chaussée aux grands croisements et à la sortie est.
  prop('croix', 66, 63); prop('croix', 82, 67); prop('croix', 99, 66);
  // Lanternes : marché, parvis, rues.
  const LANTERNES = [[56, 67], [71, 67], [62, 79], [71, 79], [56, 58], [62, 61], [66, 50], [66, 42], [79, 49], [92, 49], [79, 67],
    [93, 62], [66, 86], [79, 77], [93, 86], [45, 67], [43, 45], [36, 77], [56, 91], [66, 91]];
  for (const [x, y] of LANTERNES) prop('lanterne', x, y);
  // Cimetière : clôture côté grand-rue (avec un portillon), le long de la ruelle nord.
  palY(62, 41, 46); palY(62, 48, 53); palX(55, 60, 40);
  // Ferme : abreuvoir, foin, bois, linge, potagers clos.
  prop('abreuvoir', 44, 88); prop('botte_foin', 45, 80); prop('botte_foin', 46, 81); prop('tas_bois', 44, 79);
  prop('charrette', 37, 85); prop('linge', 45, 84);
  for (let y = 85; y <= 90; y++) for (let x = 50; x <= 53; x++) prop('potager', x, y);
  palX(49, 53, 84); palY(49, 85, 90); palX(49, 53, 91);
  // Arrière-cours : linge, bois, tonneaux, potagers.
  prop('linge', 69, 40); prop('tas_bois', 77, 40); prop('linge', 84, 41); 
  prop('caisses', 92, 50); prop('tas_bois', 72, 50); prop('tonneaux', 82, 58); prop('caisses', 83, 58);
  prop('linge', 76, 78); prop('tas_bois', 87, 77); prop('tonneaux', 93, 77); prop('linge', 84, 86); prop('caisses', 79, 87);
   prop('tonneaux', 56, 82);
  for (const [x, y] of [[36, 46], [37, 46], [36, 53], [37, 53], [36, 54], [37, 54],
    [89, 40], [90, 40], [91, 40], [89, 41], [90, 41], [91, 41], [83, 67], [84, 67], [85, 67], [86, 67]]) prop('potager', x, y);
  // Arbres du bourg.
  for (const [x, y] of [[94, 44], [36, 57], [60, 62], [94, 52], [78, 68], [94, 80], [37, 48], [72, 86], [92, 58]]) prop('arbre_village', x, y);
  // Bancs, abreuvoir de la porte est.
  prop('banc', 58, 59); prop('banc', 88, 66); prop('abreuvoir', 92, 67);
  // Champs hors les murs (décor partagé : potagers et clôtures à l'ouest de la porte).
  for (let y = 72; y <= 88; y += 4) for (let x = 22; x <= 31; x++) if (x % 5 !== 1) { prop('potager', x, y); prop('potager', x, y + 1); }
  palX(21, 32, 70); palY(21, 71, 89); palX(21, 32, 90);
  prop('botte_foin', 31, 79); prop('botte_foin', 23, 83); prop('charrette', 28, 70 - 2);
  return { buildings: BUILDINGS, decor: DECOR };
}

// Rondes des gardes (points de passage, cases franchissables).
const PATROLS = [
  [{ x: 64.5, y: 40.5 }, { x: 55.5, y: 59.5 }, { x: 44.5, y: 45.5 }, { x: 44.5, y: 62.5 }, { x: 36.5, y: 65.5 }, { x: 58.5, y: 65.5 }],
  [{ x: 64.5, y: 41.5 }, { x: 88.5, y: 47.5 }, { x: 84.5, y: 52.5 }, { x: 93.5, y: 56.5 }, { x: 94.5, y: 65.5 }, { x: 72.5, y: 64.5 }],
  [{ x: 94.5, y: 64.5 }, { x: 90.5, y: 76.5 }, { x: 80.5, y: 84.5 }, { x: 91.5, y: 84.5 }, { x: 88.5, y: 92.5 }, { x: 64.5, y: 91.5 }, { x: 68.5, y: 78.5 }],
  [{ x: 64.5, y: 92.5 }, { x: 45.5, y: 92.5 }, { x: 46.5, y: 86.5 }, { x: 40.5, y: 75.5 }, { x: 35.5, y: 65.5 }, { x: 57.5, y: 74.5 }],
];
// Lieux de travail des villageois (cases franchissables ; « dedans » = dans un bâtiment ouvert).
const WORK = {
  // etal : déduits des étals posés (buildCendrefort).
  four: [{ x: 51.5, y: 79.5 }, { x: 52.5, y: 79.5 }],         // dans la boulangerie
  boutique_boulangerie: [{ x: 54.5, y: 79.5 }],                // devant la porte : on y vend le pain
  grange: [{ x: 39.5, y: 84.6 }, { x: 42.5, y: 85.5 }],
  ecurie: [{ x: 39.5, y: 91.4 }, { x: 46.5, y: 88.5 }],
  champ: [{ x: 26.5, y: 74.5 }, { x: 29.5, y: 80.5 }, { x: 25.5, y: 85.5 }, { x: 52.0, y: 87.5 }],
  linge: [{ x: 46.0, y: 85.5 }, { x: 70.0, y: 41.5 }, { x: 85.0, y: 42.5 }, { x: 77.0, y: 79.5 }, { x: 85.0, y: 87.5 }],
  fontaine: [{ x: 62.5, y: 74.5 }, { x: 65.5, y: 74.5 }],
  atelier: [{ x: 76.5, y: 41.5 }, { x: 72.5, y: 48.8 }, { x: 81.5, y: 59.5 }, { x: 93.5, y: 76.5 }, { x: 88.0, y: 78.0 }, { x: 58.5, y: 83.0 }],
  banc: [{ x: 60.5, y: 74.3 }, { x: 67.5, y: 74.3 }, { x: 58.5, y: 60.3 }, { x: 88.5, y: 65.3 }],
  cimetiere: [{ x: 58.5, y: 44.5 }, { x: 59.5, y: 51.5 }],
  parvis: [{ x: 52.5, y: 58.5 }, { x: 46.5, y: 58.5 }],
  taverne: [{ x: 51.5, y: 69.5 }, { x: 53.5, y: 70.6 }, { x: 51.5, y: 71.5 }, { x: 53.5, y: 71.6 }, { x: 53.4, y: 72.8 }, { x: 49.5, y: 72.6 }, { x: 49.5, y: 70.4 }],
  flanerie: [{ x: 64.5, y: 68.0 }, { x: 58.5, y: 71.5 }, { x: 69.5, y: 71.5 }, { x: 64.5, y: 77.5 }, { x: 55.5, y: 62.5 }, { x: 74.5, y: 65.5 }, { x: 47.5, y: 64.5 }],
};

// Le monde ouvert : Cendrefort, ses faubourgs, la forêt des Loups, le camp gobelin, le Lac Noir et les ruines du Glas.
function buildCendrefort(seed = 1337) {
  const { buildings, decor } = cendrefortLayout();
  const done = finishBuildings(buildings);
  const W = 128, H = 128;
  const rng = mulberry32(seed);
  const tiles = new Uint8Array(W * H);
  const set = (x, y, t) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t; };
  const get = (x, y) => tiles[y * W + x];
  const rect = (x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t); };
  const V = WALLS;

  // Fond : herbe, arbres épars, forêt dense au nord.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const forest = y < 34 ? 0.34 : 0.05;
    set(x, y, rng() < forest ? T.TREE : T.GRASS);
  }
  // Lac Noir à l'ouest.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - 18) / 11, dy = (y - 50) / 8.5;
    if (dx * dx + dy * dy < 1 + (rng() - 0.5) * 0.15) set(x, y, T.WATER);
  }
  // Ruines maudites au sud-ouest.
  rect(10, 99, 44, 124, T.DEAD);
  for (let i = 0; i < 130; i++) {
    const x = 11 + Math.floor(rng() * 33), y = 100 + Math.floor(rng() * 24);
    set(x, y, rng() < 0.6 ? T.GRAVE : T.WALL);
  }
  // Camp gobelin à l'est.
  rect(102, 50, 122, 77, T.DIRT);
  for (let i = 0; i < 24; i++) set(103 + Math.floor(rng() * 19), 51 + Math.floor(rng() * 26), T.WALL);

  // Faubourgs hors les murs : terrain dégagé (les bâtiments et objets sont dans buildings et decor).
  for (const f of FAUBOURGS) rect(f.x0, f.y0, f.x1, f.y1, T.GRASS);
  rect(52, 97, 96, 113, T.GRASS);
  // Chemins (deux cases de large, sinueux).
  const path = (x0, y0, x1, y1) => {
    let x = x0, y = y0;
    while (x !== x1 || y !== y1) {
      set(x, y, T.PATH); set(x + 1, y, T.PATH);
      if (x !== x1 && (y === y1 || rng() < 0.5)) x += Math.sign(x1 - x); else y += Math.sign(y1 - y);
    }
  };
  path(64, 37, 60, 6);    // nord : forêt des Loups
  path(97, 65, 108, 62);  // est : camp gobelin
  path(64, 95, 42, 103);  // sud : ruines du Glas
  path(33, 65, 20, 66);   // ouest : champs et lac

  // Champs hors les murs, à l'ouest : carrés de potager entre des clôtures (dans le décor, cendrefortLayout).
  rect(21, 70, 32, 90, T.GRASS);

  // Enceinte de Cendrefort (zone sûre).
  rect(V.x0, V.y0, V.x1, V.y1, T.GRASS);
  for (let x = V.x0; x <= V.x1; x++) { set(x, V.y0, T.WALL); set(x, V.y1, T.WALL); }
  for (let y = V.y0; y <= V.y1; y++) { set(V.x0, y, T.WALL); set(V.x1, y, T.WALL); }
  // Rues : grand-rue, rue des Portes, rues de quartier, ruelles, chemin de ronde.
  rect(63, V.y0, 65, V.y1, T.PATH);                 // grand-rue (portes nord et sud)
  rect(V.x0, 64, V.x1, 66, T.PATH);                 // rue des Portes (portes ouest et est)
  rect(66, 47, 95, 48, T.PATH);                     // rue des Tonneliers
  rect(66, 56, 95, 57, T.PATH);                     // rue Basse
  rect(80, 39, 81, 63, T.PATH); rect(80, 67, 81, 93, T.PATH); // ruelle est
  rect(73, 75, 95, 76, T.PATH);                     // rue des Puisatiers
  rect(66, 84, 95, 85, T.PATH);                     // rue du Four
  rect(35, 92, 95, 93, T.PATH);                     // chemin de ronde sud
  rect(44, 39, 45, 63, T.PATH);                     // ruelle de l'église
  rect(35, 75, 47, 76, T.PATH); rect(46, 67, 47, 76, T.PATH); // rue des Granges
  rect(57, 80, 58, 91, T.PATH);                     // venelle du Four
  rect(36, 84, 47, 86, T.DIRT);                     // cour de ferme
  // Parvis de l'église et place du marché, pavés.
  rect(44, 56, 62, 63, T.FLOOR);
  rect(54, 67, 72, 79, T.FLOOR);
  set(45, 60, T.WELL);
  // Enceinte épaisse de deux cases : face extérieure et créneaux, puis chemin de ronde côté bourg (portes ouvertes).
  for (let x = V.x0; x <= V.x1; x++) if (x < 63 || x > 65) { set(x, V.y0 + 1, T.WALL); set(x, V.y1 - 1, T.WALL); }
  for (let y = V.y0; y <= V.y1; y++) if (y < 64 || y > 66) { set(V.x0 + 1, y, T.WALL); set(V.x1 - 1, y, T.WALL); }
  // Cimetière des ruines du Glas : un enclos clos de palissades (portail au nord, devant la stèle), des tombes en rangs et, au
  // milieu, le mausolée des abbés (cendrefortLayout). Hors de portée des points d'apparition des ruines (dégagés plus bas).
  // La clôture (palissades) est dans le décor (cendrefortLayout) : basse, elle laisse voir le mausolée de loin.
  rect(36, 103, 46, 110, T.DEAD);
  for (const [x, y] of [[38, 104], [38, 106], [38, 108], [40, 109], [42, 109], [44, 109], [45, 104]]) set(x, y, T.GRAVE);
  rect(42, 101, 45, 102, T.PATH); // le chemin des ruines mène au portail
  // Cimetière contre l'église.
  for (let y = 42; y <= 52; y += 2) for (let x = 55; x <= 61; x += 2) if (!(x === 59 && y === 46)) set(x, y, T.GRAVE);

  for (const b of buildings) {
    for (const t of b.tiles.values()) set(t.x, t.y, t.wall ? T.BWALL : T.BFLOOR);
    if (b.door && !b.closed) set(b.door.x, b.door.y, T.DOOR);
    for (const f of b.furniture) set(f.x, f.y, T.FURN);
  }
  // Objets de décor : ceux qui bloquent deviennent T.PROP (le sol d'origine est gardé pour le dessin).
  const propGround = new Map();
  for (const d of decor) for (const [cx, cy] of d.cases) {
    const x = d.x + cx, y = d.y + cy;
    if (d.blocks) { propGround.set(y * W + x, get(x, y)); set(x, y, T.PROP); } else set(x, y, T.DIRT);
  }

  // Clairières autour des points d'apparition.
  // Échelonnés par niveau (docs/PILIERS.md) : la zone d'apprentissage à la lisière, au bout de la route de la porte
  // nord (niveau 1, deux loups isolés, chacun son groupe : pas de meute), puis les meutes et le premier camp gobelin
  // (niveau 2), le second camp, la grande meute de l'est et les ruines (niveau 3). Chiffres :
  // tools/simulation/combats.mjs (docs/ETAT.md).
  // id : identifiant stable du point d'apparition (les morts en attente de retour sont sauvegardés par id, avec la
  // version de la carte : server/zone.js, saveAll). Ne jamais le renommer ; un point retiré emporte ses morts.
  const spawns = [
    { id: 'loups_lisiere_ouest', type: 'loup', x: 54, y: 20, count: 1, radius: 1, apprentissage: true },
    { id: 'loups_lisiere_est', type: 'loup', x: 72, y: 20, count: 1, radius: 1, apprentissage: true },
    { id: 'loups_route_nord', type: 'loup', x: 62, y: 10, count: 2, radius: 4 },
    { id: 'meute_ouest', type: 'loup', x: 40, y: 18, count: 3, radius: 5 },
    { id: 'meute_est', type: 'loup', x: 84, y: 20, count: 4, radius: 5 },
    { id: 'camp_nord', type: 'gobelin', x: 108, y: 55, count: 3, radius: 4 },
    { id: 'camp_sud', type: 'gobelin', x: 116, y: 71, count: 4, radius: 4 },
    { id: 'ruines_squelettes', type: 'squelette', x: 27, y: 105, count: 3, radius: 4 },
    { id: 'ruines_leves', type: 'zombie', x: 36, y: 115, count: 3, radius: 4 },
    { id: 'ruines_goule', type: 'goule', x: 19, y: 118, count: 1, radius: 1 },
    { id: 'pendus_gibet', type: 'pendu', x: 25, y: 62, count: 2, radius: 2 }, // au pied du gibet (26, 63)
  ];
  for (const s of spawns) {
    if (s.type === 'pendu') continue; // le gibet reste tel quel : pas de clairière autour
    for (let y = s.y - s.radius; y <= s.y + s.radius; y++) for (let x = s.x - s.radius; x <= s.x + s.radius; x++) {
      if (x > 0 && y > 0 && x < W - 1 && y < H - 1 && BLOCKING.has(get(x, y)) && get(x, y) !== T.WATER) {
        set(x, y, s.type === 'loup' ? T.GRASS : s.type === 'gobelin' ? T.DIRT : T.DEAD);
      }
    }
  }
  // Abords dégagés autour des écrits à découvrir de cette carte.
  for (const o of LORE_OBJECTS) {
    if ((o.map ?? MAIN_MAP) !== MAIN_MAP) continue;
    const ox = Math.floor(o.x), oy = Math.floor(o.y);
    for (let y = oy - 1; y <= oy + 1; y++) for (let x = ox - 1; x <= ox + 1; x++) {
      const t = get(x, y);
      if (t === T.TREE || t === T.GRAVE || t === T.WALL) set(x, y, oy > 96 ? T.DEAD : x > 100 ? T.DIRT : T.GRASS);
    }
  }
  // Bordure infranchissable.
  for (let i = 0; i < W; i++) { set(i, 0, T.TREE); set(i, H - 1, T.TREE); set(0, i, T.TREE); set(W - 1, i, T.TREE); }

  // Feux permanents (x, y, rayon de lumière, étiquette, hauteur au-dessus du sol en pixels).
  const fires = [
    { x: 50, y: 42.6, r: 170, label: 'La Veille', z: 16, s: 0.4 },     // sur l'autel de l'église
    { x: 78, y: 59.6, r: 120, z: 14, s: 0.8 },                         // foyer de la forge
    { x: 53.5, y: 69.6, r: 100, z: 14, s: 0.7 },                       // âtre de l'auberge
    { x: 55.4, y: 70.4, r: 90, label: 'Le Dernier Glas', lumiere: true }, // lanterne de l'auberge (dessinée dans le rendu)
    { x: 47.5, y: 57.5, r: 110, s: 0.75, brasero: true }, { x: 51.5, y: 57.5, r: 110, s: 0.75, brasero: true }, // braseros du parvis
    { x: 50.5, y: 78.6, r: 80, z: 10, s: 0.55, four: true },           // gueule du four à pain
    { x: 43.4, y: 105.4, r: 70, s: 0.45 },                              // veilleuse à la porte du mausolée des abbés
  ];
  // Sources sonores fixes (client/audio.js) : coordonnées de la carte, espace (bâtiment) et fuite à travers les murs.
  const sounds = {
    anvil: { x: 76.5, y: 61.5, space: 'forge', leak: { gain: 0.6, cutoff: 3500 } },
    bell: { x: 49.5, y: 53, space: 'clocher' },
    well: { x: 45.5, y: 60.5, space: null },
    inn: { x: 51.5, y: 71.5, space: 'auberge', leak: { gain: 0.4, cutoff: 900 } },
    graves: { x: 58, y: 47 },
    market: { x: 64, y: 72.5, space: null },
    fountain: { x: 64, y: 73, space: null },
    bakery: { x: 51, y: 79, space: 'boulangerie', leak: { gain: 0.5, cutoff: 1800 } },
  };
  // Lieux de travail des villageois : les étals se déduisent des objets posés (un seul endroit les place).
  const work = { ...WORK, etal: decor.filter((d) => d.key === 'etal').map((d) => ({ x: d.x + 1.0, y: d.y - 0.4 })) };

  return makeWorld({
    id: MAIN_MAP, name: 'Cendrefort et ses terres', W, H, tiles, spawns, fires, sounds, propGround, ...done,
    buildings, decor, places: PLACES, patrols: PATROLS, work, regions: REGIONS,
    safeZone: { x0: V.x0, y0: V.y0, x1: V.x1, y1: V.y1 },
    respawn: at('reveil'), temple: at('autel'),
    // Passages vers une autre carte (escaliers, trappes : voir buildEssai). gate : passage fermé tant que la partie
    // ne l'ouvre pas (Zone.acces : la crypte du Glas, en carte grise, derrière ?crypte ; docs/niveaux/crypte.md).
    // La porte du mausolée des abbés (look 'porte' : pas de dalle au sol, on clique la porte du bâtiment). Une position
    // sauvegardée sur une case devenue mur retombe au réveil (Zone, position praticable) : pas de changement de version.
    // ferme : la réponse au clic tant que le passage est fermé au public (la porte reste survolable, curseur « porte »).
    passages: [{ id: 'crypte_descente', name: 'Descendre dans le mausolée', gate: 'crypte', look: 'porte', x: 42, y: 106, entry: { x: 43, y: 106 },
      ferme: 'La porte du mausolée est scellée. Dans la cendre du seuil, six séries de pas entrent ; aucune ne ressort. Une odeur de cire froide passe sous les battants.',
      to: { map: 'crypte', place: 'arrivee' } }],
  });
}

// --- Carte d'essai -------------------------------------------------------------------------
// Une petite salle grise de 14 × 14 cases, sans rendu propre : elle prouve qu'on passe d'une carte à l'autre, qu'on
// y meurt et qu'on en revient (test/cartes.test.js). Cachée derrière une commande de MJ (/carte essai, server/zone.js) :
// aucun passage n'y mène depuis le monde ouvert. Une sortie, par le mécanisme des portes, remonte aux ruines du Glas.
function buildEssai() {
  const W = 14, H = 14;
  const tiles = new Uint8Array(W * H).fill(T.FLOOR);
  for (let i = 0; i < W; i++) { tiles[i] = T.WALL; tiles[(H - 1) * W + i] = T.WALL; tiles[i * W] = T.WALL; tiles[i * W + W - 1] = T.WALL; }
  // Deux piliers.
  for (const [x, y] of [[5, 5], [8, 5]]) tiles[y * W + x] = T.WALL;
  // L'escalier qui remonte : une case de porte dans le mur du bas, qu'on ne traverse pas (on clique dessus).
  tiles[(H - 1) * W + 4] = T.DOOR;
  return makeWorld({
    id: 'essai', name: 'Salle d’essai', W, H, tiles, underground: true,
    spawns: [{ id: 'essai_squelettes', type: 'squelette', x: 9, y: 3, count: 2, radius: 1 }],
    places: PLACES_BY_MAP.essai, respawn: at('arrivee', 'essai'),
    regions: [{ name: 'Salle d’essai', test: () => true }],
    passages: [{ id: 'essai_sortie', name: 'Remonter aux ruines du Glas', x: 4, y: H - 1, entry: { x: 4, y: H - 2 },
      to: { map: MAIN_MAP, place: 'ruines_porte' } }],
  });
}

// Habillage de la crypte (tools/blender/crypte.py, client/prerendu-decor.js) : objet rendu imposé sur une case (sinon le
// client choisit selon la salle), sol imposé, et la lumière qui leur répond. Un mur reste un mur, une tombe une tombe,
// un objet posé au sol (cierges, sols jonchés) se traverse ; seul le mobilier marqué `bloque` devient infranchissable. Les niches, soupiraux et torches sont dans les murs nord
// et ouest des salles (seules faces vues par la caméra) ; leur lumière est posée devant la face, dans la salle.
// light : { x, y, r (rayon en pixels), s (taille de la flamme), lumiere: true (pas de flamme du jeu : elle est rendue),
// froid: true (jour pâle d'un soupirail : flaque bleutée au sol), z (hauteur de la flamme, pixels) }.
// Elles dessinent chaque salle et mènent vers la suite : cierges aux sorties, jour froid sur la petite caisse,
// torche à la grille, herse de cierges chez les six.
const niche = (x, y, face = 's', r = 130) => ({ x, y, key: 'crypte_niche',
  light: { x: face === 's' ? x + 0.5 : x + 1.15, y: face === 's' ? y + 1.15 : y + 0.5, r, lumiere: true } });
const soupirail = (x, y, face = 's', r = 130) => ({ x, y, key: 'crypte_soupirail',
  light: { x: face === 's' ? x + 0.5 : x + 1.3, y: face === 's' ? y + 1.3 : y + 0.5, r, lumiere: true, froid: true } });
const cierges = (x, y, r = 100) => ({ x, y, key: 'crypte_cierges', light: { x: x + 0.5, y: y + 0.5, r, lumiere: true } });
// Mobilier (lot 9, salles meublées) : un objet qui barre le passage (meuble : bloque, la case devient T.PROP dans
// buildCrypte, vraie collision pour tous), un objet mural (mur : sur un mur, comme les niches), ou un sol imposé (sol :
// plat, peint avec le dallage sous les pieds : cendre, éboulis d'os, traînées, armes tombées). Une case porte au plus un
// objet et un sol. Les couloirs, les points d'apparition, les lieux nommés et l'aire du sergent restent libres
// (test/crypte-habillage.test.js).
const meuble = (x, y, key) => ({ x, y, key, bloque: true });
// Dans un enfoncement du mur : la case de mur est creusée et porte le meuble (le sol de la salle ne change pas).
const alcove = (x, y, key) => ({ x, y, key, bloque: true, alcove: true });
const meubles = (key, ...cases) => cases.map(([x, y]) => meuble(x, y, key));
const mur = (key, ...cases) => cases.map(([x, y]) => ({ x, y, key }));
const sols = (sol, ...cases) => cases.map(([x, y]) => ({ x, y, sol }));
// Salles resserrées (lot 9, 9 décembre 2026) : le mobilier remplit des salles à sa taille. Chaque salle est un
// rectangle (CRYPTE_SALLES) ; le client y lit le sol et les murs de la salle (client/prerendu-decor.js), le reste est
// du boyau. Les couloirs, les points d'apparition, les lieux nommés et l'aire du sergent restent libres
// (test/crypte-habillage.test.js).
export const CRYPTE_SALLES = [
  { room: 'narthex', x0: 14, y0: 3, x1: 24, y1: 9 },
  { room: 'ossuaire', x0: 3, y0: 13, x1: 11, y1: 20 },
  { room: 'ossuaire', x0: 1, y0: 17, x1: 2, y1: 19, renfoncement: true }, // la petite caisse, à l'écart des os
  { room: 'chapelle', x0: 29, y0: 12, x1: 37, y1: 19 },
  { room: 'caveau', x0: 11, y0: 22, x1: 24, y1: 31 },
  { room: 'antichambre', x0: 14, y0: 34, x1: 21, y1: 37 },
  { room: 'six', x0: 11, y0: 41, x1: 25, y1: 51 },
];
// L'aire du sergent et du Rassemblement : le cœur de la salle des six, sans autre obstacle que les huit tombes.
export const CRYPTE_AIRE_SERGENT = { x0: 12, y0: 42, x1: 24, y1: 50 };
const MOBILIER = [
  // 1. Narthex : le bénitier sec à côté de l'escalier, le lutrin du registre des morts et des bancs de pierre, dans
  // des enfoncements creusés dans les murs (alcove : la case de mur devient le meuble) ; un brasero mourant dans l'angle
  // sud-ouest, vers l'ossuaire. Rien d'autre ne fait saillie : le sol reste libre pour reculer devant les deux Levés
  // (au bot, un meuble ou un angle de plus coince le joueur). Des ex-voto, la cendre au pied de l'escalier, et les
  // pas des six qui partent vers l'ouest (l'ossuaire).
  ...sols('crypte_cendre_tas', [18, 3], [19, 3], [20, 3], [18, 4], [20, 4]),
  ...sols('crypte_pas_s', [19, 4], [19, 5], [19, 6]),
  ...sols('crypte_pas_o', [18, 7], [17, 7], [16, 7], [15, 7], [14, 7], [13, 7], [12, 7], [11, 7], [10, 7]),
  ...sols('crypte_pas_s', [9, 8], [9, 9], [9, 10], [9, 11], [9, 12]),
  alcove(18, 2, 'crypte_benitier'), alcove(22, 2, 'crypte_lutrin'),
  alcove(16, 2, 'crypte_banc_n'), alcove(23, 2, 'crypte_banc_n'),
  alcove(13, 4, 'crypte_banc_o'), alcove(13, 8, 'crypte_banc_o'),
  ...mur('crypte_exvoto', [14, 2], [15, 2], [20, 2], [24, 2], [13, 3], [13, 9]),
  meuble(14, 9, 'crypte_brasero'),
  ...sols('crypte_debris', [16, 9], [22, 9], [24, 7], [15, 4], [24, 5], [21, 8]),
  // 2. Ossuaire : les os débordent des murs (tas adossés, éboulis), deux murets de crânes prolongent les piles en une
  // barrière percée au milieu, des fagots de fémurs et des pyramides de crânes au sud et à l'est, la croix de
  // procession et un chandelier renversés ; le renfoncement de la petite caisse reste propre, à l'écart.
  ...meubles('crypte_os_mur_n', [3, 13], [4, 13], [6, 13], [10, 13], [11, 13]),
  ...meubles('crypte_os_mur_o', [3, 15], [3, 20]),
  ...meubles('crypte_muret_x', [4, 16], [11, 16]),
  ...meubles('crypte_cranes_pile', [11, 14], [11, 18]),
  ...meubles('crypte_femurs', [8, 20], [9, 20], [11, 20], [11, 19]),
  ...sols('crypte_os_eboulis', [7, 13], [5, 13], [3, 14], [3, 16], [5, 15], [10, 15], [6, 17], [4, 19], [10, 17], [7, 20], [10, 20], [5, 20], [9, 14], [3, 19]),
  ...sols('crypte_croix_tombee', [7, 18]),
  ...sols('crypte_chandelier_tombe', [5, 14], [9, 19]),
  ...sols('crypte_sol', [1, 17], [2, 17], [1, 18], [2, 18], [1, 19], [2, 19]), // le renfoncement : dallage propre
  // 3. Chapelle basse : le maître-autel au fond (sud), son retable effondré à côté, une sainte tombée dans l'eau, le
  // lutrin noyé, les bancs renversés, des ex-voto aux murs au-dessus de l'eau ; l'éclat luit seul derrière les piliers
  // et la cloison.
  meuble(32, 19, 'crypte_autel_o'), meuble(33, 19, 'crypte_autel_e'),
  meuble(31, 19, 'crypte_retable'), meuble(29, 18, 'crypte_statue_tombee'), meuble(29, 13, 'crypte_lutrin'),
  ...meubles('crypte_banc_renverse', [30, 13], [36, 13], [33, 15], [29, 16], [34, 17]),
  ...mur('crypte_exvoto', [29, 11], [34, 11], [37, 11], [28, 13], [28, 18]),
  // 4. Caveau des abbés : enfeus et plaques en rangées dans les murs nord et ouest, gisants qui doublent les rangs de
  // tombeaux ; l'allée du milieu, le gisant à la masse et le tombeau vide d'Hélier restent dégagés.
  ...mur('crypte_enfeu', [11, 21], [13, 21], [14, 21], [16, 21], [17, 21], [19, 21], [21, 21], [22, 21], [24, 21], [10, 23], [10, 24], [10, 27]),
  ...mur('crypte_plaques', [15, 21], [20, 21], [23, 21], [10, 22], [10, 26], [10, 28]),
  ...meubles('crypte_gisant', [16, 24], [22, 24], [22, 28]),
  ...sols('crypte_debris', [12, 28], [13, 26], [20, 30], [12, 31], [23, 26], [20, 23], [14, 30], [23, 23]),
  // 5. Antichambre : râteliers vides le long du mur nord, coffres forcés, caisses éventrées, débris, et la traînée
  // des six vers le sud ; le devant de la grille reste libre.
  ...meubles('crypte_ratelier_vide', [14, 34], [15, 34], [16, 34], [20, 34]),
  ...meubles('crypte_coffre_force', [14, 37], [20, 37]),
  meuble(14, 36, 'crypte_caisses'),
  ...sols('crypte_debris', [15, 35], [16, 37], [19, 35], [21, 37]),
  ...sols('crypte_trainee_s', [18, 34], [18, 35], [18, 36], [18, 37], [18, 38], [18, 39]),
  // 6. Les six linceuls : un dortoir de soldats. Lits de pierre et coffres le long des murs, râteliers garnis et
  // l'étendard du dauphin au nord, bannières en lambeaux aux murs, armes tombées dans la cendre ; les sept linceuls au
  // cœur, et tout le milieu libre pour le sergent et le Rassemblement.
  meuble(12, 41, 'crypte_etendard'),
  ...meubles('crypte_ratelier_n', [13, 41], [14, 41], [20, 41], [22, 41], [23, 41]),
  ...meubles('crypte_coffre', [16, 41], [19, 41], [24, 41], [11, 42], [11, 51], [25, 51], [25, 43]),
  ...meubles('crypte_lit_o', [11, 43], [11, 44], [11, 48], [11, 49]),
  ...meubles('crypte_lit_s', [13, 51], [15, 51], [17, 51], [19, 51], [21, 51], [23, 51]),
  ...meubles('crypte_lit_e', [25, 42], [25, 45], [25, 46], [25, 48], [25, 49]),
  ...mur('crypte_banniere', [13, 40], [20, 40], [23, 40], [10, 43], [10, 48]),
  ...sols('crypte_armes_sol', [14, 43], [21, 44], [12, 47], [19, 50], [15, 47], [22, 42], [24, 50]),
];
export const CRYPTE_DRESSING = [
  // 1. Narthex : la première image en bas. Le jour gris de l'escalier tombe sur la cendre et les pas, deux niches
  // l'encadrent, le brasero mourant rougeoie dans l'angle de la sortie vers l'ossuaire (le chemin des six), un cierge
  // pascal veille dans l'angle opposé, des cierges dans les deux autres et le long du mur sud : les quatre coins et le
  // fond de la salle se lisent, les deux Levés se découpent sur la lueur.
  { x: 19, y: 2, key: 'crypte_escalier' },
  { x: 19, y: 3, light: { x: 19.5, y: 3.7, r: 150, lumiere: true, froid: true } },
  niche(17, 2, 's', 140), niche(21, 2, 's', 140), niche(13, 5, 'e', 120),
  { x: 14, y: 9, light: { x: 14.5, y: 9.5, r: 200, s: 0.9, z: 24 } },
  { x: 24, y: 3, key: 'crypte_cierge_pascal', light: { x: 24.5, y: 3.5, r: 130, s: 0.32, z: 46 } },
  cierges(14, 3, 100), cierges(24, 9, 110), cierges(17, 9, 115), cierges(21, 9, 115),
  soupirail(27, 4, 's', 115),                                // le couloir de la chapelle : un jour froid au bout
  // 2. Ossuaire : crâne et cierges dans les niches nord, jour froid sur la petite caisse, cierges à la sortie sud.
  { x: 5, y: 12, key: 'crypte_ossuaire_niche', light: { x: 5.5, y: 13.2, r: 120, lumiere: true } },
  { x: 7, y: 12, key: 'crypte_ossuaire_niche', light: { x: 7.5, y: 13.2, r: 120, lumiere: true } },
  { x: 2, y: 14, key: 'crypte_ossuaire_niche', light: { x: 3.2, y: 14.5, r: 105, lumiere: true } },
  soupirail(1, 16, 's', 110),
  cierges(6, 20, 95),
  // Le boyau : un soupirail à mi-chemin, une niche au coude.
  soupirail(3, 25, 'e', 110), niche(8, 32, 's', 115),
  // 3. Chapelle basse : deux soupiraux au nord sur l'eau noire, une niche à l'ouest ; l'éclat luit seul au fond.
  soupirail(31, 11, 's', 140), soupirail(36, 11, 's', 120), niche(28, 15, 'e', 105),
  // 4. Caveau : niches au nord (l'une au-dessus du gisant à la masse), le tombeau vide d'Hélier, cierges à la sortie.
  niche(12, 21, 's', 130), niche(18, 21, 's', 125), niche(10, 25, 'e', 110),
  { x: 24, y: 30, key: 'crypte_tombeau_helier', light: { x: 24.4, y: 30.2, r: 100, lumiere: true } },
  cierges(19, 31, 95),
  // Le raccourci : un soupirail, et la torche de l'autre côté de la grille.
  soupirail(25, 17, 'e', 110), soupirail(25, 28, 'e', 105),
  // 5. Antichambre : une torche à côté de la grille (le repos), une niche à l'ouest.
  { x: 21, y: 33, key: 'crypte_torche', light: { x: 21.75, y: 34.06, r: 155, s: 0.45, z: 40 } },
  niche(13, 35, 'e', 105),
  // 6. Les six linceuls : la herse de cierges, deux grands cierges aux angles, niches au nord, le septième sous un cierge.
  { x: 23, y: 45, key: 'crypte_herse', light: { x: 23.5, y: 45.5, r: 170, lumiere: true } },
  { x: 20, y: 49, key: 'crypte_linceul_sergent' },
  { x: 23, y: 49, key: 'crypte_linceul_vide', light: { x: 23.2, y: 49.4, r: 95, lumiere: true } },
  { x: 11, y: 41, key: 'crypte_cierge_pascal', light: { x: 11.5, y: 41.5, r: 125, s: 0.32, z: 46 } },
  { x: 21, y: 41, key: 'crypte_cierge_pascal', light: { x: 21.5, y: 41.5, r: 125, s: 0.32, z: 46 } },
  niche(15, 40, 's', 115), niche(25, 40, 's', 110), niche(10, 46, 'e', 105),
  // L'autel de la chapelle : un cierge encore allumé sur la table (sa lueur tombe devant l'autel, dans l'eau).
  { x: 33, y: 19, light: { x: 33.5, y: 18.35, r: 105, lumiere: true } },
  // Lueurs du mobilier : le cierge allumé des ex-voto, des cierges au pied des gisants et entre les lits du dortoir,
  // pour que les salles meublées se lisent dans le noir.
  { x: 20, y: 2, light: { x: 20.5, y: 3.2, r: 90, lumiere: true } },
  cierges(17, 26, 90), cierges(34, 19, 95),
  cierges(12, 46, 95), cierges(24, 44, 95), cierges(22, 50, 90),
  ...MOBILIER,
];

// --- La crypte du Glas -------------------------------------------------------------------------------------------------
// docs/niveaux/crypte.md, section 2 : six salles sous l'abbaye. Du haut vers le bas : 1. le narthex (escalier qui remonte
// aux ruines), 2. l'ossuaire à l'ouest (la petite caisse dans un renfoncement), 3. la chapelle basse à l'est
// (facultative, l'éclat d'Ossanne au fond), 4. le caveau des abbés, 5. l'antichambre de la grille, 6. la salle des six
// linceuls (le boss). La grille (world.gates) ferme un couloir qui remonte au narthex par l'est, entre le caveau et la
// chapelle : on l'ouvre côté boss, une fois pour toutes, par personnage (drapeau grille_crypte). Les cinq Levés du
// dauphin dorment dans leurs linceuls (spawn.dormant) jusqu'au réveil du sergent.
// Fermée au public : le passage des ruines porte gate: 'crypte' (Zone, option acces).
function buildCrypte() {
  const W = 40, H = 53;
  const tiles = new Uint8Array(W * H).fill(T.WALL);
  const rect = (x0, y0, x1, y1, t = T.FLOOR) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles[y * W + x] = t; };
  const cell = (x, y, t) => { tiles[y * W + x] = t; };
  for (const s of CRYPTE_SALLES) rect(s.x0, s.y0, s.x1, s.y1);
  // 1. Narthex, et l'escalier qui remonte (case de porte dans le mur du haut).
  cell(19, 2, T.DOOR);
  // Vers l'ossuaire (ouest) et vers la chapelle (est).
  rect(8, 6, 13, 7); rect(8, 8, 9, 12);
  rect(25, 5, 33, 6); rect(32, 7, 33, 11);
  // 2. Ossuaire : deux piles d'os ; le renfoncement de la petite caisse est une salle à part (CRYPTE_SALLES).
  for (const [x, y] of [[5, 16], [6, 16], [9, 16], [10, 16]]) cell(x, y, T.WALL);
  // 3. Chapelle basse : trois piliers, et un recoin derrière une cloison, où dort l'éclat.
  for (const [x, y] of [[31, 14], [35, 14], [31, 17], [35, 17], [36, 17], [35, 18], [35, 19]]) cell(x, y, T.WALL);
  // Vers le caveau : un boyau qui part du fond de l'ossuaire, descend plus bas que le caveau et y remonte par son coin
  // sud-ouest. (La chapelle est un détour : on en revient par le narthex.)
  rect(4, 21, 5, 34); rect(6, 33, 12, 34); rect(11, 32, 12, 32);
  // 4. Caveau des abbés : quatre tombeaux (le tombeau vide d'Hélier fait écho à la surface).
  for (const [x, y] of [[15, 24], [15, 28], [21, 24], [21, 28], [24, 30]]) cell(x, y, T.GRAVE);
  // 5. Antichambre de la grille. La grille est dans son mur est ; derrière, le raccourci remonte tout droit au
  // narthex (sous son coin sud-est), entre le caveau et la chapelle.
  rect(17, 32, 18, 33);
  rect(22, 35, 22, 36); // les deux cases de la grille (fermées par world.gates, pas par le sol)
  rect(23, 35, 27, 36); rect(26, 12, 27, 34); rect(23, 10, 27, 11);
  // 6. La salle des six linceuls : deux rangées de part et d'autre d'une allée, comme dans l'église de la Veille, dans
  // la moitié sud (le sergent compte ses hommes devant elles, face à la porte) ; le septième est vide.
  rect(17, 38, 18, 40);
  for (const [x, y] of [[13, 45], [16, 45], [20, 45], [23, 45], [13, 49], [16, 49], [20, 49], [23, 49]]) cell(x, y, T.GRAVE);
  // Mobilier qui barre le passage (CRYPTE_DRESSING, meuble) : vraie collision, le dallage reste dessous (propGround).
  const propGround = new Map();
  for (const d of CRYPTE_DRESSING) if (d.bloque) {
    if (d.alcove && tiles[d.y * W + d.x] === T.WALL) tiles[d.y * W + d.x] = T.FLOOR;
    if (tiles[d.y * W + d.x] !== T.FLOOR) throw new Error(`crypte : meuble ${d.key} hors du sol (${d.x}, ${d.y})`);
    propGround.set(d.y * W + d.x, T.FLOOR);
    tiles[d.y * W + d.x] = T.PROP;
  }
  const linceul = (n, x, y) => ({ id: `crypte_linceul_${n}`, type: 'leve_dauphin', x, y, count: 1, radius: 0, dormant: true, squad: 'six' });
  return makeWorld({
    id: 'crypte', name: 'Crypte du Glas', W, H, tiles, propGround, underground: true, rooms: CRYPTE_SALLES,
    places: PLACES_BY_MAP.crypte, respawn: at('arrivee', 'crypte'),
    spawns: [
      { id: 'crypte_narthex', type: 'zombie', x: 19, y: 8, count: 2, radius: 2 },
      { id: 'crypte_ossuaire_a', type: 'squelette', x: 5, y: 18, count: 2, radius: 1 },
      { id: 'crypte_ossuaire_b', type: 'squelette', x: 10, y: 19, count: 1, radius: 1 },
      { id: 'crypte_chapelle', type: 'zombie', x: 33, y: 16, count: 1, radius: 2 },
      { id: 'crypte_caveau_goule', type: 'goule_crypte', x: 18, y: 26, count: 1, radius: 1 },
      { id: 'crypte_caveau_leves', type: 'zombie', x: 18, y: 29, count: 1, radius: 1 },
      { id: 'crypte_sergent', type: 'sergent', x: 18, y: 47, count: 1, radius: 0, squad: 'six', boss: true },
      linceul(1, 13, 46), linceul(2, 16, 46), linceul(3, 20, 46), linceul(4, 13, 50), linceul(5, 16, 50),
    ],
    // La grille : on l'ouvre depuis l'antichambre (inner), on la voit fermée depuis le raccourci (outer).
    gates: [{ id: 'grille', name: 'La grille', flag: 'grille_crypte', cells: [[22, 35], [22, 36]], inner: { x: 21, y: 35 }, outer: { x: 23, y: 35 } }],
    // Habillage et lumières qui en découlent : voir CRYPTE_DRESSING (seul le mobilier `bloque` change des cases).
    dressing: CRYPTE_DRESSING.filter((d) => d.key || d.sol).map(({ light, ...d }) => d),
    fires: CRYPTE_DRESSING.filter((d) => d.light).map((d) => ({ ...d.light, from: d.key })),
    regions: [
      { name: 'Le narthex', test: (x, y) => y < 10 && x >= 13 && x < 25 },
      { name: 'L’ossuaire des frères', test: (x, y) => x < 12 && y >= 13 && y < 21 },
      { name: 'La chapelle basse', test: (x, y) => x >= 28 && y >= 12 && y < 20 },
      { name: 'Le caveau des abbés', test: (x, y) => y >= 21 && y < 32 && x >= 10 && x < 25 },
      { name: 'La grille', test: (x, y) => y >= 32 && y < 38 && x >= 13 && x < 23 },
      { name: 'La salle des six linceuls', test: (x, y) => y >= 38 },
      { name: 'Le passage de la grille', test: (x, y) => x >= 23 && x < 28 && y >= 10 && y < 37 },
    ],
    // look 'baie' : on vise la baie de l'escalier rendu dans le mur (crypte_escalier), cernée au survol comme une porte.
    passages: [{ id: 'crypte_sortie', name: 'Remonter aux ruines du Glas', look: 'baie', x: 19, y: 2, entry: { x: 19, y: 3 },
      to: { map: MAIN_MAP, place: 'crypte_mausolee' } }],
  });
}

// --- Registre des cartes ---------------------------------------------------------------------
// Chaque carte : son nom, sa version (une position ou un mort en attente sauvegardés sur une autre version sont
// oubliés : on revient à la Veille, le monstre revient), la construction de son monde, et debug: true pour une carte
// qu'aucun joueur ne doit trouver (la commande /carte du MJ y mène quand même). Ajouter une carte : docs/ETAT.md.
export const MAIN_MAP = 'cendrefort';
export const MAPS = {
  cendrefort: { name: 'Cendrefort et ses terres', version: 2, build: () => buildCendrefort(1337) },
  essai: { name: 'Salle d’essai', version: 1, debug: true, build: buildEssai },
  // Carte grise, fermée au public : on n'y descend que si la partie ouvre l'accès « crypte » (Zone, option acces).
  crypte: { name: 'Crypte du Glas', version: 3, build: buildCrypte }, // v2 : salles meublées (collisions) ; v3 : salles resserrées
};
// Version de la carte du monde ouvert.
export const MAP_VERSION = MAPS.cendrefort.version;

// Construit le monde d'une carte (un objet neuf à chaque appel : rien n'est partagé entre deux mondes).
export function buildWorld(id = MAIN_MAP) {
  const m = MAPS[id];
  if (!m) throw new Error(`Carte inconnue : ${id}`);
  const w = m.build();
  w.version = m.version;
  return w;
}

// Pré-calcul des bâtiments d'un monde : empreinte, murs (case de l'empreinte touchant l'extérieur), hauteur par case,
// porte et case devant elle. Renvoie buildingAt et les portes praticables de ce monde.
function finishBuildings(buildings) {
  const key = (x, y) => `${x},${y}`;
  const inside = new Map(); // case intérieure (hors murs) -> id du bâtiment
  for (const b of buildings) {
    b.tiles = new Map();
    for (const r of b.rects) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const prev = b.tiles.get(key(x, y));
      b.tiles.set(key(x, y), { x, y, height: Math.max(prev?.height ?? 0, r.height) });
    }
    for (const t of b.tiles.values()) {
      let wall = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!b.tiles.has(key(t.x + dx, t.y + dy))) wall = true;
      t.wall = wall || !!b.closed;
      // Mur « de devant » : il donne sur l'extérieur côté spectateur (+x ou +y) ; on le dessine bas à l'intérieur.
      t.front = !b.tiles.has(key(t.x + 1, t.y)) || !b.tiles.has(key(t.x, t.y + 1));
      if (!t.wall) inside.set(key(t.x, t.y), b.id);
    }
    const xs = b.rects.flatMap((r) => [r.x0, r.x1]), ys = b.rects.flatMap((r) => [r.y0, r.y1]);
    Object.assign(b, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
    // Case devant la porte, dehors (là où l'on frappe ; les villageois y disparaissent la nuit).
    if (b.door) b.entry = b.tiles.has(key(b.door.x + 1, b.door.y)) ? { x: b.door.x, y: b.door.y + 1 } : { x: b.door.x + 1, y: b.door.y };
  }
  // Bâtiment dont on est à l'intérieur (la porte compte comme l'extérieur), ou null.
  const buildingAt = (x, y) => inside.get(key(Math.floor(x), Math.floor(y))) ?? null;
  // Portes praticables : bâtiments ouverts. entry = case devant la porte (dehors), inner = case derrière (dedans).
  const doors = buildings.filter((b) => b.door && !b.closed);
  for (const b of doors) b.inner = { x: 2 * b.door.x - b.entry.x, y: 2 * b.door.y - b.entry.y };
  return { buildingAt, doors };
}

// Zones (façon Baldur's Gate) : le dehors, et l'intérieur de chaque bâtiment ouvert. Les intérieurs restent dessinés
// à leurs coordonnées sur la grille, mais un joueur ne franchit plus une porte en marchant : il clique dessus,
// et passe d'une zone à l'autre (fondu au noir). Les PNJ, eux, continuent d'entrer et de sortir à pied.
// Les passages (world.passages) mènent de la même façon vers une autre carte.
export const OUTSIDE = 'dehors';

// Monde d'une carte : la grille et tout ce qui s'en déduit. Champs facultatifs : bâtiments, décor, feux, sons, zone
// sûre, lieux, rondes et lieux de travail des villageois, passages vers d'autres cartes (case de l'escalier x, y ; case
// devant lui entry ; arrivée to : { map, place } ou { map, x, y }).
function makeWorld(o) {
  const { W, H, tiles } = o;
  const buildingAt = o.buildingAt ?? (() => null);
  const safeZone = o.safeZone ?? null;
  const regions = o.regions ?? [];
  const passages = (o.passages ?? []).map((p) => ({ ...p, to: p.to.place ? { map: p.to.map, ...at(p.to.place, p.to.map) } : { ...p.to } }));
  // Grilles (et autres fermetures qu'un personnage ouvre une fois pour toutes) : leurs cases ne se traversent pas,
  // sauf pour le joueur qui l'a ouverte (drapeau gate.flag ; Zone.pw rend la grille où elles sont ouvertes).
  const gates = (o.gates ?? []).map((g) => ({ ...g, cells: g.cells.map(([x, y]) => [x, y]) }));
  const gateAt = new Map();
  for (const g of gates) for (const [x, y] of g.cells) gateAt.set(y * W + x, g.id);
  const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !BLOCKING.has(tiles[y * W + x]);
  return {
    id: o.id, name: o.name, W, H, tiles, spawns: o.spawns ?? [], safeZone, places: { ...(o.places ?? {}) },
    patrols: o.patrols ?? [], work: o.work ?? {}, sounds: o.sounds ?? {}, fires: o.fires ?? [], decor: o.decor ?? [],
    dressing: o.dressing ?? [], // habillage purement visuel (crypte) : { x, y, key }
    rooms: o.rooms ?? [], // salles rectangulaires de la carte (crypte : sol et murs propres à chaque salle, côté client)
    propGround: o.propGround ?? new Map(), buildings: o.buildings ?? [], doors: o.doors ?? [], passages, regions,
    underground: !!o.underground, // sous terre : ni météo, ni ciel
    respawn: o.respawn, temple: o.temple ?? null,
    buildingAt, areaAt: (x, y) => buildingAt(x, y) ?? OUTSIDE,
    gates, gateAt: (x, y) => gateAt.get(Math.floor(y) * W + Math.floor(x)) ?? null,
    walkable: (x, y) => free(x, y) && !gateAt.has(y * W + x),
    // Pour les joueurs, la case de porte ne se traverse pas : on change de zone en cliquant sur la porte.
    playerWalkable: (x, y) => free(x, y) && tiles[y * W + x] !== T.DOOR && !gateAt.has(y * W + x),
    // Même chose, les grilles de `open` (ensemble d'identifiants) ouvertes.
    playerWalkableWith: (open) => (x, y) => free(x, y) && tiles[y * W + x] !== T.DOOR && !(gateAt.has(y * W + x) && !open.has(gateAt.get(y * W + x))),
    inSafeZone: (x, y) => !!safeZone && x >= safeZone.x0 && x <= safeZone.x1 + 1 && y >= safeZone.y0 && y <= safeZone.y1 + 1,
    tileAt: (x, y) => tiles[Math.floor(y) * W + Math.floor(x)],
    // Nom du lieu sous ces coordonnées : le bâtiment, sinon la première région qui répond.
    regionName: (x, y) => {
      const b = (o.buildings ?? []).find((bb) => bb.id === buildingAt(x, y));
      return b ? b.name : (regions.find((r) => r.test(x, y))?.name ?? (o.id === MAIN_MAP ? 'Landes grises' : o.name));
    },
  };
}

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Régions nommées du monde ouvert (carte de zone, ambiance musicale, annonce d'une mort).
export const REGIONS = [
  { name: 'Cimetière de Cendrefort', test: (x, y) => x >= 55 && x <= 62 && y >= 40 && y <= 54 },
  { name: 'Place du marché', test: (x, y) => x >= 54 && x <= 72 && y >= 67 && y <= 79 },
  { name: 'Cendrefort', test: (x, y) => x >= WALLS.x0 && x <= WALLS.x1 + 1 && y >= WALLS.y0 && y <= WALLS.y1 + 1 },
  ...FAUBOURGS.map((f) => ({ name: f.name, test: (x, y) => x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 })),
  { name: 'Forêt des Loups', test: (x, y) => y < 34 },
  { name: 'Camp des pillards', test: (x, y) => x >= 100 && y >= 47 && y <= 80 },
  { name: 'Ruines du Glas', test: (x, y) => x <= 46 && y >= 97 },
  { name: 'Lac Noir', test: (x, y) => x <= 32 && y >= 38 && y <= 62 },
  { name: 'Champs de Cendrefort', test: (x, y) => x >= 20 && x <= 33 && y >= 67 && y <= 92 },
];
