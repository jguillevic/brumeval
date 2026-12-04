// Habitants anonymes de Cendrefort : métiers, prénoms, répliques et rumeurs.
// Les rumeurs servent l'histoire cachée (voir shared/lore.js) sans jamais la dire : des détails qui
// ne collent pas, des habitudes qu'on ne s'explique plus, des choses qu'on préfère ne pas compter.

// Planches de sprites (chantier C) : la première clé est la planche de base, les suivantes des variantes.
// Le client essaie la variante, puis la base, puis une silhouette simple (look).
export const SPRITES = {
  paysan: ['villageois_paysan', 'villageois_paysan.1', 'villageois_paysan.2'],
  paysanne: ['villageois_paysanne', 'villageois_paysanne.1', 'villageois_paysanne.2'],
  garde: ['villageois_garde', 'villageois_garde.1', 'villageois_garde.2'],
  boulanger: ['villageois_boulanger'],
  marchand: ['villageois_marchand', 'villageois_marchand.1'],
  lavandiere: ['villageois_lavandiere'],
  vieillard: ['villageois_vieillard'],
  moine: ['villageois_moine'],
  apprenti: ['villageois_forgeron_apprenti'],
  mendiant: ['villageois_mendiant'],
};

// Planche « sûre » si aucune variante n'est chargée (les nouveaux types retombent sur une planche attendue).
export const SPRITE_BASE = {
  paysan: 'villageois_paysan', paysanne: 'villageois_paysanne', garde: 'villageois_garde', boulanger: 'villageois_boulanger',
  marchand: 'villageois_marchand', lavandiere: 'villageois_lavandiere', vieillard: 'villageois_vieillard', moine: 'villageois_moine',
  apprenti: 'villageois_paysan', mendiant: 'villageois_vieillard',
};

// Silhouettes de repli (mêmes champs que look des PNJ de lore.js).
export const LOOKS = {
  paysan: { body: 0x6a5236, head: 0xb08a6a, hat: true },
  paysanne: { body: 0x7a5048, head: 0xc8a080, hood: true },
  garde: { body: 0x4a4a52, head: 0xb09078, helm: true },
  boulanger: { body: 0xb8b0a0, head: 0xc8a080, apron: true },
  marchand: { body: 0x3a4a6a, head: 0xb89878, hat: true },
  lavandiere: { body: 0x8a7a6a, head: 0xc8a888, hood: true },
  vieillard: { body: 0x4a443a, head: 0xa89a80, bent: true },
  moine: { body: 0x3a3028, head: 0xb09078, hood: true },
  apprenti: { body: 0x5a4030, head: 0xb08a6a, apron: true },
  mendiant: { body: 0x3e3a34, head: 0x9a8a72, bent: true },
};

// Métiers : type (planche), lieu de travail (clé de world.work, ou 'ronde'), heures, sortie du soir.
// soir : probabilité d'aller à l'auberge après le travail. Femmes / hommes : prénom tiré dans la bonne liste.
export const METIERS = [
  { title: 'boulanger', type: 'boulanger', work: 'four', from: 5, to: 15, soir: 0.3, m: true },
  { title: 'boulangère', type: 'boulanger', work: 'boutique_boulangerie', from: 7, to: 17, soir: 0.2, f: true },
  { title: 'maraîchère', type: 'paysanne', work: 'etal', from: 8, to: 17, soir: 0.3, f: true },
  { title: 'tisserande', type: 'paysanne', work: 'etal', from: 8, to: 17, soir: 0.2, f: true },
  { title: 'potier', type: 'paysan', work: 'etal', from: 8, to: 17, soir: 0.5, m: true },
  { title: 'mercier', type: 'marchand', work: 'etal', from: 8, to: 18, soir: 0.6, m: true },
  { title: 'chandelière', type: 'marchand', work: 'etal', from: 9, to: 18, soir: 0.3, f: true },
  { title: 'tonnelier', type: 'paysan', work: 'atelier', from: 7, to: 17, soir: 0.7, m: true },
  { title: 'charpentier', type: 'paysan', work: 'atelier', from: 7, to: 17, soir: 0.6, m: true },
  { title: 'apprenti forgeron', type: 'apprenti', work: 'atelier', from: 7, to: 18, soir: 0.4, m: true },
  { title: 'lavandière', type: 'lavandiere', work: 'linge', from: 7, to: 16, soir: 0.1, f: true },
  { title: 'lavandière', type: 'lavandiere', work: 'fontaine', from: 7, to: 16, soir: 0.2, f: true },
  { title: 'fermier', type: 'paysan', work: 'grange', from: 6, to: 17, soir: 0.5, m: true },
  { title: 'vacher', type: 'paysan', work: 'ecurie', from: 6, to: 17, soir: 0.4, m: true },
  { title: 'glaneuse', type: 'paysanne', work: 'champ', from: 7, to: 16, soir: 0.1, f: true },
  { title: 'laboureur', type: 'paysan', work: 'champ', from: 6, to: 16, soir: 0.6, m: true },
  { title: 'frère convers', type: 'moine', work: 'cimetiere', from: 6, to: 18, soir: 0, m: true },
  { title: 'ancien', type: 'vieillard', work: 'banc', from: 9, to: 16, soir: 0.3, m: true },
  { title: 'veuve', type: 'vieillard', work: 'parvis', from: 8, to: 16, soir: 0, f: true },
  { title: 'mendiant', type: 'mendiant', work: 'parvis', from: 8, to: 19, soir: 0.4, m: true },
  { title: 'garde', type: 'garde', work: 'ronde', ronde: 0, m: true },
  { title: 'garde', type: 'garde', work: 'ronde', ronde: 1, m: true },
  { title: 'garde', type: 'garde', work: 'ronde', ronde: 2, f: true },
  { title: 'garde', type: 'garde', work: 'ronde', ronde: 3, m: true },
];

// Prénoms (aucun n'appartient aux PNJ de l'histoire).
export const PRENOMS = {
  m: ['Jehan', 'Guillaume', 'Thibaut', 'Perrin', 'Colin', 'Gautier', 'Renaud', 'Enguerrand', 'Huguet', 'Jacquet', 'Robin',
    'Martin', 'Bertrand', 'Simon', 'Étienne', 'Lambert', 'Gilles', 'Denis', 'Aymeric', 'Josselin', 'Baudouin', 'Arnaud'],
  f: ['Jehanne', 'Margot', 'Perrette', 'Alix', 'Guillemette', 'Agnès', 'Béatrix', 'Mahaut', 'Ermengarde', 'Sibylle', 'Aude',
    'Clémence', 'Tiphaine', 'Héloïse', 'Berthe', 'Oriane', 'Isabelle', 'Gisèle'],
};

// Répliques en passant (bulle) : par période, météo, saison et métier. {name} = nom du joueur.
export const SALUTS = {
  aube: ['Déjà debout ?', 'Le jour se lève. Enfin, ce qu’il en reste.', 'Bien le bonjour.'],
  jour: ['Bonne journée à vous.', 'Que la Veille vous garde.', 'Vous n’êtes pas d’ici, vous.', 'Le bonjour, {voyageur|voyageuse}.', 'Hm.', 'Faites place, je suis pressé.'],
  soir: ['Rentrez avant la nuit.', 'Les volets se ferment tôt, ici.', 'Bonne soirée. Ne traînez pas.', 'La cloche ne sonne plus le couvre-feu. On rentre quand même.'],
  nuit: ['Halte. Ah, c’est vous. Passez.', 'Restez près des lanternes.', 'Rien ne bouge. C’est ce qui m’inquiète.'],
};
export const METEO = {
  pluie: ['Sale temps.', 'Au moins la pluie lave la cendre.', 'Les gouttières débordent de gris.'],
  orage: ['Rentrez, l’orage gronde.', 'Les nuits d’orage, on barricade les portes.'],
  brume: ['On n’y voit pas à trois pas.', 'La brume colle aux os.'],
  cendres: ['Couvrez-vous la bouche, la cendre tombe dru.', 'Encore la pluie grise…', 'Ne levez pas les yeux, ça pique.'],
  couvert: ['Le ciel est bas, aujourd’hui.'],
};
export const SAISONS = {
  printemps: ['On sème quand même. On verra bien ce qui pousse.', 'Les semailles sont grises, cette année encore.'],
  ete: ['Même l’été est gris, ici.', 'Il fait chaud sous la cendre.'],
  automne: ['La Lune des Brumes… la plus longue de l’année.', 'Il faudra rentrer le bois avant les grands froids.'],
  hiver: ['Le froid mord.', 'La Lune du Glas. Personne ne sort plus, ou presque.'],
};
export const PAR_TYPE = {
  boulanger: ['Pain chaud ! Enfin… tiède.', 'La farine est grise. Ce n’est pas ma faute.'],
  marchand: ['Approchez, approchez !', 'Du fil, des chandelles, du sel… quand il y en a.', 'Prix d’ami, pour {un vivant|une vivante}.'],
  paysanne: ['Navets, choux, navets !', 'Mes poules ne pondent plus que des œufs gris.'],
  paysan: ['La terre est lourde, cette saison.', 'Le travail ne se fait pas tout seul.'],
  lavandiere: ['Le linge ne sèche jamais blanc. Toujours gris.', 'Attention, ça éclabousse.'],
  garde: ['Pas d’armes au clair dans l’enceinte.', 'Circulez.', 'Les portes ferment à la nuit.'],
  moine: ['Priez pour les couchés.', 'Que la terre les garde.'],
  vieillard: ['De mon temps, la cloche sonnait les heures.', 'Asseyez-vous donc, mes jambes et moi, on a le temps.'],
  mendiant: ['Une piécette, pour un vieux qui a tout vu ?', 'J’ai vu la nuit des sept coups, moi. Je n’en dirai rien pour rien.'],
  apprenti: ['Maître Garin ne parle pas beaucoup. Il frappe.', 'Sept coups, une pause. Toujours.'],
};

// Saluts selon la réputation du bourg (shared/commerce.js) de celui qui passe : haute (15 et plus), basse (5 et moins).
export const PAR_REPUTATION = {
  haute: [
    'C’est vous, pour les loups ? Bonjour à vous, alors. Bonjour.',
    'Que la Veille vous garde. Vraiment, je veux dire.',
    'Mon frère dit qu’il veut devenir comme vous. Je lui ai dit de rester vivant d’abord.',
    'Hugues vous compte deux fois, à ce qu’on dit. Moi je vous compte trois.',
  ],
  basse: [
    'Pas si près. Je sais qui vous êtes.',
    '(Il crache par terre, juste assez loin de vos bottes.)',
    'Rentre, Mahaut. Laisse le linge, rentre, je te dis.',
    'Les Rendus. Tous pareils. Ça revient, ça se sert, ça repart.',
  ],
};

// Aumône au mendiant du parvis : répliques selon que l'on donne ou non.
export const AUMONE = {
  merci: [
    'Que la Veille vous le rende. Elle rend tout, ici. Même ce qu’on ne veut pas.',
    'Une pincée de cendre… Je la boirai à votre santé. Elle en a besoin, votre santé, ça se voit.',
    'Vous êtes {bon|bonne}. On le dira. Je le dirai, moi, et on m’écoute plus qu’on croit.',
  ],
  deja: 'Vous m’avez déjà donné aujourd’hui. Gardez-en pour demain : je serai encore là. Je suis toujours là.',
  pauvre: 'Vous n’avez rien non plus ? Asseyez-vous donc. On sera deux.',
};

// Rumeurs : rares, en passant ou dans « Les nouvelles ». Jamais la vérité d'un bloc.
export const RUMEURS = [
  'On dit qu’il ne reste qu’une cloche dans toute la vallée, là-haut, et qu’elle est fendue.',
  'Ma grand-mère disait qu’on fondait les cloches de l’abbaye avec autre chose que du bronze.',
  'La Mère ne dort jamais. Je l’ai vue à l’autel à toute heure, à compter sur ses doigts.',
  'La nuit, sur la margelle du puits, il y a la marque d’une petite main. Toute la margelle est grise de cendre, sauf elle.',
  'Le vieux Bertil parle tout seul au cimetière. Il dit des noms. Toujours le même, à la fin.',
  'Les gobelins sont passés chez ma cousine. Ils ont laissé le chaudron et pris la clochette de la chèvre.',
  'Avant, on sonnait sept coups pour un enterrement. Depuis, on ne sonne plus rien du tout.',
  'Le fils de Garin ? On ne prononce pas ce nom devant la forge.',
  'Quand le vent vient de l’abbaye, la cendre a un goût de métal.',
  'Mon père disait qu’il ne fallait jamais tirer la corde à l’envers. Je n’ai jamais su ce que ça voulait dire.',
  'Les enfants ? Il n’y en a plus, depuis la fièvre. … Alors qui chante, près du puits ?',
  'Les morts qui se relèvent marchent tous vers le sud-ouest. Comme s’ils rentraient chez eux.',
  'La cendre ne tombe pas sur l’autel de la Veille. Jamais un grain.',
  'Frère Anselme sonnait juste, lui. Puis il est monté, et on ne l’a plus entendu.',
  'Le registre de l’église a une page grattée. Tout le monde le sait, personne ne l’a lue.',
];

// Sujets de conversation d'un villageois (dialogue court).
// Le col est fermé tout l'hiver (bible, section 6) : les nouvelles du dehors changent avec la saison (col).
export const SUJETS = {
  nouvelles: ['Rien de neuf. Rien de bon, en tout cas.', 'Hugues a encore compté de travers ce matin. Ou alors il a bien compté.'],
  col: {
    hiver: ['Le col est fermé jusqu’aux Semailles. Le colporteur dit qu’il s’en moque. Il compte ses chandelles.', 'Rien ne passe le col, l’hiver. Ni nouvelles, ni sel. Rien que la cendre.'],
    autre: ['Le colporteur est revenu. Le col est ouvert, paraît-il. Personne ne part.'],
  },
  glas: [
    'Le Glas ? On ne dit pas ce mot ici. On dit « la nuit », et tout le monde comprend.',
    'Ce mot-là ? Ici, il n’y a qu’Ysabeau pour l’avoir sur sa porte. Son père l’a peint sur l’enseigne, le soir où la cloche s’est tue. On ne le lui a jamais pardonné.',
    'J’étais aux champs. J’ai compté les coups, comme tout le monde. Sept. Ils sonnaient bizarre.',
    'La cloche s’est tue, la cendre est venue. Le reste, demandez à la Mère. Ou plutôt, ne lui demandez pas.',
  ],
};

// Conversations entre deux villageois qui se croisent (a parle, puis b, puis a…).
export const CAUSERIES = [
  { lines: ['Le pain a goût de cendre, encore.', 'Tout a goût de cendre.'] },
  { lines: ['Tu as entendu, cette nuit ?', 'Je n’entends plus rien, la nuit. Je me bouche les oreilles.'] },
  { lines: ['Combien, au compte de Hugues, ce matin ?', 'Il n’a pas voulu dire.', 'Ça veut tout dire.'] },
  { lines: ['Belle journée.', 'Belle ? Il tombe de la cendre.', 'Moins qu’hier.'] },
  { lines: ['Ta mère va mieux ?', 'Elle dort beaucoup. On la surveille, au cas où.'] },
  { lines: ['Trois navets pour un denier.', 'Deux. Et je prends le pain.'], cond: (c) => c.period === 'jour' },
  { lines: ['On se voit chez Ysabeau ?', 'Si elle a autre chose que des navets.'], cond: (c) => c.period === 'soir' },
  { lines: ['Au moins la pluie lave la cendre.', 'Et la rapporte dans les caves.'], cond: (c) => c.weather === 'pluie' },
  { lines: ['Couvre-toi, ça tombe dru.', 'Ça tombe toujours dru.'], cond: (c) => c.weather === 'cendres' },
  { lines: ['Le fossoyeur parlait encore à quelqu’un, au puits.', 'Il n’y avait personne.', 'Justement.'] },
  { lines: ['Tu crois qu’ils reviendront, ceux qu’on a couchés ?', 'Tais-toi donc. Pas ici.'] },
  { lines: ['Il faudra rentrer le bois.', 'Avant la Lune du Glas, oui.'], cond: (c) => c.season === 'automne' },
  { lines: ['Les loups sont descendus jusqu’aux champs.', 'Ils ont faim de ce qui reste mort.'] },
  { lines: ['Tu as vu la lumière, au clocher ?', 'Il n’y a plus de lumière au clocher depuis sept hivers.', '… Alors je n’ai rien vu.'] },
];
