// Contenu narratif de Brumeval. L'histoire n'est jamais racontée d'un bloc :
// elle se reconstitue par fragments (PNJ, inscriptions, objets, comportements).
//
// ⚠ SPOILER — la vérité cachée (pour les auteurs, jamais affichée en jeu) :
// La Mère-Cloche de l'abbaye du Glas fut fondue avec les cendres des défunts : sonnée à l'endroit,
// elle couche les morts. Il y a sept hivers, Sœur Aldegonde perdit sa fille Mélis de la fièvre.
// Elle monta au clocher et sonna sept coups « à rebours », le rite qui appelle au lieu de coucher.
// La cloche se fendit au septième coup. Depuis, ses cendres retombent sur la vallée et les morts
// ne restent plus couchés. Mélis est revenue : une enfant qu'on ne voit que le jour, dont personne
// ne se souvient au village, sauf le vieux fossoyeur. Frère Anselme, le dernier sonneur, tenta
// d'arrêter Aldegonde ; il erre dans les ruines, devenu goule. Les gobelins ramassent les éclats
// de cloche, car leurs morts dorment près des éclats « qui ne chantent plus ».

// --- PNJ du village ---------------------------------------------------------------
// schedule : [heure de début, heure de fin, lieu | 'cache' | 'ronde']
// Conditions (cond) : fonctions du contexte { night, period, hpLow, deaths, known, level, has(item), flag(f) }.
export const NPCS = {
  aldegonde: {
    name: 'Mère Aldegonde', title: 'prêtresse de la Veille', look: { body: 0xd8d4c8, head: 0xb8a898, hood: true },
    schedule: [[0, 24, 'temple']], wander: 0.5,
    greet: [
      { cond: (c) => !c.known, text: 'Une âme de plus que la cendre nous rend. Approchez de la flamme, elle ne brûle que ceux qui doutent.' },
      { cond: (c) => c.deaths > 0, text: 'La cendre vous a rendu {deaths} fois. Ne la remerciez pas.' },
      { cond: (c) => c.night, text: 'La nuit, la flamme a besoin de moi. Parlez bas.' },
      { text: 'Que la Veille vous garde, {name}.' },
    ],
    topics: [
      { id: 'flamme', label: 'La flamme', text: 'Elle brûle depuis sept hivers. Si elle s\'éteint, plus rien ne retiendra ce qui remonte. Je ne dors pas. Je n\'en ai plus besoin.' },
      { id: 'glas', label: 'Le Glas', text: 'Une cloche, rien de plus. Les frères la sonnaient pour coucher les morts. Elle s\'est tue. Les cloches se taisent.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Je ne connais pas d\'enfant de ce nom.', after: '(Elle détourne les yeux vers l\'autel, et ses lèvres continuent de bouger.)' },
      { id: 'os', label: 'L\'os gravé', cond: (c) => c.has('os_grave'), text: 'Jetez cela dans la flamme. Non… Gardez-le. Ceux qui l\'ont gravé savaient compter jusqu\'à sept.' },
      { id: 'rebours', label: 'Le rite à rebours', cond: (c) => c.flag('lu_carnet'), text: 'Vous avez lu ce qu\'Anselme n\'aurait jamais dû écrire. Dites-moi, vous qui revenez : une mère aurait-elle dû choisir le silence ?', after: '(Elle se tourne vers la flamme et ne vous répond plus.)' },
    ],
    barks: [
      { cond: (c) => c.hpLow, text: 'Vous saignez sur mes dalles. Reposez-vous ici.' },
      { cond: (c) => c.night, text: 'Sept coups… non. Ne pas compter.' },
      { cond: (c) => c.weather === 'cendres', text: 'Elle sonne encore. Écoutez la cendre qui tombe : c\'est le même rythme.' },
      { cond: (c) => c.weather === 'orage', text: 'Chaque éclair, je crois l\'entendre. Sept, toujours sept.' },
      { text: 'La flamme vacille quand ils approchent.' },
      { text: 'Ne restez pas dehors quand la cendre s\'épaissit.' },
    ],
  },
  garin: {
    name: 'Garin', title: 'forgeron', look: { body: 0x5a4030, head: 0xb08a6a, apron: true },
    schedule: [[6, 18, 'forge'], [18, 22, 'taverne_table'], [22, 30, 'maison_garin']], wander: 0.4,
    greet: [
      { cond: (c) => !c.known, text: 'Hm. Un revenant ou un vivant ? Dans les deux cas, ne touchez pas à l\'enclume.' },
      { cond: (c) => c.period === 'soir', text: 'La forge est froide. Je bois. Qu\'est-ce que vous voulez ?' },
      { text: 'Encore vous. Bien. Les autres, je ne les revois jamais.' },
    ],
    topics: [
      { id: 'cloche', label: 'Ce que vous forgez', text: 'Une cloche. Petite. Il me manque le bon bronze. Celui de là-haut, à l\'abbaye. Mon fils disait que le bronze du Glas avait de la mémoire.', sets: 'aubin' },
      { id: 'aubin', label: 'Votre fils', cond: (c) => c.flag('aubin'), text: 'Aubin. Parti aux ruines chercher du bronze, il y a deux hivers. Il portait mon vieux tablier, il était trop grand pour lui. Si vous le voyez… ne lui parlez pas. Rendez-moi le tablier.',
        replies: [
          { id: 'chercher', label: 'Je vous rapporterai le tablier.', cond: (c) => !c.quest('tablier'),
            text: 'Brun. Brûlé à la poche gauche, là où il rangeait sa pierre à aiguiser. … Seulement le tablier. Le reste, laissez-le où il est.',
            after: '(Il reprend son marteau, puis s\'arrête.) Certaines nuits, j\'entends une charrette, dehors, sur le chemin de l\'ouest. L\'essieu grince comme celui qu\'il ne graissait jamais. Je ne sors pas. Je ne sors plus.',
            does: [{ start: 'tablier' }] },
          { id: 'desole', label: 'Je suis désolé pour votre fils.', text: 'Gardez vos « désolé ». J\'ai assez de cendre ici pour en remplir une forge.' },
          { id: 'mort', label: 'Il est sans doute mort, Garin.', text: '(Le marteau s\'arrête net.) Mort, ici, ça ne veut plus rien dire. Sortez de ma forge.', does: [{ flag: 'garin_vexe' }] },
        ] },
      { id: 'tablier_rendre', label: 'Rendre le tablier', cond: (c) => c.active('tablier') && c.has('tablier_aubin'),
        text: '(Il prend le tablier sans un mot, le plie en quatre, lentement.) … Il était trop grand pour lui. Prenez ça. C\'est ce que j\'avais de mieux sur l\'enclume.',
        does: [{ take: 'tablier_aubin' }, { finish: 'tablier' }],
        replies: [
          { id: 'taire', label: '(Ne rien dire de la charrette.)', text: '(Il hoche la tête, et ne demande rien.)' },
          { id: 'charrette', label: 'Quelqu\'un l\'avait posé pour vous, au pied du gibet. J\'ai entendu l\'essieu.',
            text: '(Le tablier se froisse dans son poing.) … Il savait que je ne sortirais pas. (Un temps.) Vous ne lui avez pas parlé ? Ne lui parlez jamais. Il répondrait.', does: [{ flag: 'garin_charrette' }] },
        ] },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Quelle petite ? Il n\'y a plus d\'enfant à Cendrefort depuis la fièvre. Vous avez trop respiré de cendre.' },
      { id: 'fragment', label: 'L\'éclat de bronze', cond: (c) => c.has('eclat_cloche'), text: 'Montrez ça. … C\'est du bronze du Glas, aucun doute. Il ne vibre plus. Les gobelins en ont plein leurs huttes, à ce qu\'on dit. Allez savoir pourquoi.' },
    ],
    barks: [
      { cond: (c) => c.period === 'jour', text: '(Le marteau frappe. Sept fois. Puis il recommence.)' },
      { cond: (c) => c.period === 'soir', text: 'Ysabeau, la même. Et ne me parle pas de mon fils.' },
      { cond: (c) => c.season === 'hiver', text: 'L\'hiver, le métal casse comme du verre. Comme les gens.' },
      { text: 'Le bronze, il lui faut le bon bronze.' },
    ],
  },
  ysabeau: {
    name: 'Ysabeau', title: 'aubergiste du Dernier Glas', look: { body: 0x7a3a3a, head: 0xd0a888 },
    schedule: [[0, 24, 'taverne']], wander: 0.6,
    greet: [
      { cond: (c) => !c.known, text: 'Bienvenue au Dernier Glas ! Enfin, « bienvenue »… On dit ça par habitude. Il ne reste plus grand monde pour l\'entendre.' },
      { cond: (c) => c.level >= 3, text: 'Ah, notre héros ! On parle de vous, vous savez. Enfin, Garin grogne, ça compte.' },
      { text: 'Vous revoilà ! Asseyez-vous, la soupe est presque chaude.' },
    ],
    topics: [
      { id: 'rumeurs', label: 'Les rumeurs', rumor: true },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Mélis ? C\'était la fille de la Mère. Morte la septième nuit de la fièvre, la pauvre. Où avez-vous entendu ce nom ? … Vous me faites froid dans le dos.' },
      { id: 'auberge', label: 'Le nom de l\'auberge', text: 'Le Dernier Glas ? Mon père l\'a appelée comme ça le soir où la cloche s\'est tue. Il disait qu\'on avait entendu sept coups, mais qu\'ils sonnaient… à l\'envers. Il buvait beaucoup, mon père.' },
    ],
    rumors: [
      'Hugues dit que la cendre tombe plus épaisse la nuit. Comme si quelque chose la secouait, là-haut.',
      'Le colporteur prétend qu\'au-delà du col, il ne tombe pas une seule cendre. Pas une.',
      'Les pillards gobelins ne volent ni or ni grain. Seulement le bronze. Bizarre, non ?',
      'Un chasseur est monté dans la forêt des Loups le mois dernier. On a retrouvé son carnet, pas lui.',
      'Le vieux Bertil était fossoyeur à l\'abbaye. Il dit qu\'il a enterré tout le monde ici. Tout le monde.',
    ],
    barks: [
      { cond: (c) => c.hpLow, text: 'Par la Veille, vous êtes tout pâle ! Allez voir la Mère, vite.' },
      { cond: (c) => c.weather === 'pluie' || c.weather === 'orage', text: 'Entrez donc vous sécher, vous allez attraper la mort ! … Façon de parler.' },
      { cond: (c) => c.weather === 'neige', text: 'Avec cette neige, plus personne ne passe le col. On est entre nous. Et eux.' },
      { text: 'Soupe de navets ! Il ne reste que des navets.' },
      { text: 'Quelqu\'un a vu Garin ? Il me doit trois chopes.' },
    ],
  },
  hugues: {
    name: 'Hugues', title: 'le Veilleur', look: { body: 0x4a4a52, head: 0xb09078, helm: true }, torch: true,
    schedule: [[6, 20, 'ronde'], [20, 30, 'porte_nord']], wander: 0.5,
    patrol: ['place', 'porte_est', 'cimetiere_porte', 'porte_nord', 'porte_ouest', 'marche', 'porte_sud'],
    greet: [
      { cond: (c) => !c.known, text: 'Halte. … Vous respirez, c\'est déjà ça. Pas d\'armes tirées dans l\'enceinte.' },
      { cond: (c) => c.night, text: 'Je compte les vivants chaque nuit. Vous êtes dans le compte. Pour l\'instant.' },
      { text: 'Rien à signaler. Rien, à part les morts.' },
    ],
    topics: [
      { id: 'compte', label: 'Votre compte', text: 'Quarante et un au premier hiver. Vingt-neuf aujourd\'hui. Et chaque matin, il y a des traces de pas dans la cendre qui vont vers les ruines. Jamais dans l\'autre sens.' },
      { id: 'loups', label: 'Je peux vous aider ?', cond: (c) => !c.quest('loups'),
        text: 'M\'aider ? … Les loups. Ils descendent de la forêt, au nord, et ils tournent autour de l\'enceinte chaque nuit un peu plus près. Ils ont faim de ce qui reste mort.',
        replies: [
          { id: 'oui', label: 'J\'irai en abattre quelques-uns.', text: 'Trois. Abattez-en trois, et je vous compte deux fois dans mon registre.', does: [{ start: 'loups' }] },
          { id: 'non', label: 'Pas maintenant.', text: 'Personne ne dit jamais « maintenant ». Les loups non plus.' },
        ] },
      { id: 'loups_fait', label: 'Trois loups de moins', cond: (c) => c.questAt('loups', 'rapport'),
        text: '(Il ouvre son registre et trace deux traits.) Deux fois. Comme promis. Et voilà pour la peine, ce n\'est pas grand-chose.',
        does: [{ finish: 'loups' }] },
      { id: 'cendres', label: 'Les cendres', text: 'Elles tombent du sud-ouest. De l\'abbaye. Plus épaisses la nuit, comme si on secouait un vieux drap là-haut.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Pas d\'enfant dans mon compte. Aucun. Si vous voyez une petite près du puits… ne la suivez pas.' },
    ],
    barks: [
      { cond: (c) => c.night, text: 'Gardez votre torche allumée, si vous en avez une.' },
      { cond: (c) => c.weather === 'brume', text: 'Brume épaisse. Je les entends, je ne les vois pas. Restez près des feux.' },
      { cond: (c) => c.weather === 'pluie', text: 'Sale temps pour monter la garde. La pluie efface les traces dans la cendre.' },
      { text: 'Trente et un… non. Vingt-neuf.' },
      { text: 'Les loups rôdent plus près cette saison. Ils ont faim de ce qui reste mort.' },
    ],
  },
  melis: {
    name: 'Petite fille', title: '', look: { body: 0xe8e4dc, head: 0xe0c8b0, small: true },
    schedule: [[8, 18, 'puits'], [18, 32, 'cache']], wander: 2.2, setsOnSight: 'vu_melis',
    greet: [
      { text: 'Tu joues avec moi ? Maman dit que je dois rester près du puits. Elle viendra me chercher quand elle aura fini de compter.' },
    ],
    topics: [
      { id: 'nom', label: 'Comment t\'appelles-tu ?', text: 'Mélis ! Et toi, tu as un nom ? Les autres ne me répondent jamais. Ils font comme si j\'étais pas là.', sets: 'vu_melis' },
      { id: 'maman', label: 'Ta maman', text: 'Maman garde la lumière. Elle a sonné très fort pour que je revienne. Sept fois ! Mais à l\'envers, parce que c\'est un jeu.' },
      { id: 'comptine', label: 'La comptine', text: 'Un coup pour dormir, deux coups pour rêver… sept coups à rebours, et maman vient me chercher !' },
    ],
    barks: [
      { text: '♪ Un coup pour dormir, deux coups pour rêver… ♪' },
      { cond: (c) => c.weather === 'neige', text: 'La neige, ça fait comme de la cendre, mais froid. Maman dit que c\'est pareil.' },
      { cond: (c) => c.weather === 'pluie', text: 'Je ne suis pas mouillée. Tu as vu ? Jamais.' },
      { text: 'Tu sens ? Ça sent la cloche.' },
      { text: 'Quand la cendre tombe, c\'est que maman pense à moi.' },
    ],
  },
  bertil: {
    name: 'Vieux Bertil', title: 'ancien fossoyeur', look: { body: 0x4a4436, head: 0xa89a80, bent: true },
    schedule: [[0, 24, 'cimetiere']], wander: 0.5,
    greet: [
      { cond: (c) => !c.known, text: 'J\'ai creusé ta place aussi, va. Il y a de la place pour tout le monde, en bas.' },
      { text: 'Sept coups, sept hivers, sept fois rien.' },
    ],
    topics: [
      { id: 'abbaye', label: 'L\'abbaye', text: 'Fossoyeur des frères, j\'étais. Quarante ans. Je couchais, la cloche bordait. Maintenant je couche, et ils se lèvent. On ne peut plus faire son travail proprement.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Je l\'ai couchée moi-même. Petite caisse. Elle pesait rien. … Elle pèse toujours rien, pas vrai ? Elle laisse pas de traces dans la cendre.' },
      { id: 'anselme', label: 'Frère Anselme', cond: (c) => c.flag('lu_carnet'), text: 'Le dernier sonneur. Il est monté au clocher derrière elle, cette nuit-là. Il est jamais redescendu. Enfin, pas sur ses jambes à lui.' },
    ],
    barks: [
      { text: 'Sept coups, sept hivers, sept fois rien.' },
      { cond: (c) => c.deaths > 0, text: 'Toi, tu as déjà goûté la terre. Ça se voit aux yeux.' },
      { cond: (c) => c.weather === 'neige', text: 'La neige couvre les tombes. Ça ne les retient pas pour autant.' },
      { cond: (c) => c.weather === 'orage', text: 'Nuit d\'orage, nuit de relève. Fermez vos portes.' },
      { text: 'Elle laisse pas de traces, la petite. Pas de traces.' },
    ],
  },
  fennec: {
    name: 'Fennec', title: 'colporteur', look: { body: 0x8a6a3a, head: 0xc09878, hat: true },
    schedule: [[9, 19, 'echoppe'], [19, 33, 'taverne_coin']], wander: 0.4,
    greet: [
      { cond: (c) => !c.known, text: 'Fennec, colporteur, pour vous servir ! Je déballe bientôt, la route du col était… cendreuse.' },
      { text: 'Toujours en vie ? Excellent pour les affaires.' },
    ],
    topics: [
      { id: 'col', label: 'Au-delà du col', text: 'Là-bas ? Il pleut, il neige, il fait soleil. Mais pas une cendre. C\'est ici seulement. Votre vallée a un problème, l\'ami, et ce n\'est pas la météo.' },
      { id: 'commerce', label: 'Vos marchandises', text: 'Patience ! Mes caisses arrivent. (Le commerce sera ouvert dans une prochaine version.)' },
      { id: 'fragment', label: 'L\'éclat de bronze', cond: (c) => c.has('eclat_cloche'), text: 'Ça ? Je n\'y toucherais pas. Les gobelins m\'en ont proposé contre du sel. Ils disaient que c\'est « un morceau qui chante plus ». Je n\'ai pas voulu savoir.' },
    ],
    barks: [
      { cond: (c) => c.season === 'hiver', text: 'Le col sera fermé tout l\'hiver. Me voilà votre voisin, hé hé.' },
      { cond: (c) => c.weather === 'cendres', text: 'Encore cette pluie grise. Mes étoffes ne s\'en remettront pas.' },
      { text: 'Bientôt du sel, du fil et des chandelles !' },
      { cond: (c) => c.night, text: 'Je ne voyage jamais de nuit ici. Jamais.' },
    ],
  },
};

// Échanges entre PNJ quand ils se croisent (l'impression que le village vit sans vous).
export const NPC_EXCHANGES = [
  { a: 'garin', b: 'ysabeau', lines: [['ysabeau', 'Tu me dois trois chopes, Garin.'], ['garin', 'Mets-les sur le compte de mon fils.'], ['ysabeau', '… Je les efface.']] },
  { a: 'hugues', b: 'bertil', lines: [['hugues', 'Combien, cette nuit ?'], ['bertil', 'Sept. Toujours sept.'], ['hugues', 'Tu dis ça tous les soirs.']] },
  { a: 'fennec', b: 'hugues', lines: [['fennec', 'Vous comptez aussi les colporteurs ?'], ['hugues', 'Seulement ceux qui restent.']] },
  { a: 'ysabeau', b: 'fennec', lines: [['ysabeau', 'Du sel, enfin ?'], ['fennec', 'Bientôt, bientôt. La route mange les caisses.']] },
  { a: 'aldegonde', b: 'hugues', lines: [['hugues', 'La flamme tient, Mère ?'], ['aldegonde', 'Elle tient. Faites votre ronde.']] },
];

// --- Inscriptions et écrits trouvés dans le monde ---------------------------------
export const LORE_OBJECTS = [
  { id: 'registre', kind: 'livre', x: 52.5, y: 43.7, title: 'Registre des sépultures', flag: 'lu_registre',
    text: '… Frère Odon, quatre-vingts ans, de vieillesse. — Couché.\nMarthe, lavandière, de la fièvre. — Couchée.\nMélis, fille de Sœur Aldegonde, sept ans, de la fièvre. — Couchée.\n\n(La ligne suivante a été grattée au couteau. On devine un seul mot : « Rouverte ».)' },
  { id: 'stele', kind: 'stele', x: 44.5, y: 101.5, title: 'Stèle à l\'entrée des ruines', flag: 'lu_stele',
    text: 'ICI LA MÈRE-CLOCHE, FONDUE DES CENDRES DE NOS PÈRES.\nSONNÉE À L\'ENDROIT, ELLE COUCHE LES MORTS.\nSONNÉE À REBOURS, ELLE LES APPELLE.\nQUE NUL NE LA SONNE À REBOURS.' },
  { id: 'chasseur', kind: 'note', x: 52.5, y: 24.5, title: 'Carnet de chasseur, détrempé', flag: 'lu_chasseur',
    text: 'Troisième jour. Le cerf que j\'ai abattu hier s\'est relevé pendant que je le dépeçais. Il est reparti vers le sud-ouest, à moitié vidé.\nLes loups n\'ont plus rien à manger qui reste mort. Ils commencent à regarder vers le village.\nJe redescends demain. Si la cendre me laisse.' },
  { id: 'gobelin', kind: 'note', x: 110.5, y: 66.5, title: 'Peau griffonnée', flag: 'lu_gobelin',
    text: '(Des dessins maladroits, au charbon.)\nMorceau qui chante = morts marchent.\nMorceau qui chante PAS = morts dorment.\nPrendre morceaux. Mettre sous nos morts.\nHumains gardent grosse cloche cassée. Humains pas comprendre.' },
  { id: 'tombe_abbe', kind: 'tombe', x: 30.5, y: 114.5, title: 'Tombe de l\'abbé', flag: 'lu_tombe',
    text: 'DOM HÉLIER, ABBÉ DU GLAS.\nIL A FAIT FONDRE LA CLOCHE.\nPUISSE-T-ELLE LUI PARDONNER.\n\n(La dalle est fendue. Il n\'y a rien dessous.)' },
];

// Objets porteurs d'histoire (description = indice). Les objets « lisibles » ouvrent un texte.
export const LORE_ITEMS = {
  carnet_anselme: { title: 'Carnet de Frère Anselme', flag: 'lu_carnet',
    text: 'Elle est montée au clocher à la septième nuit. J\'ai cru qu\'elle allait prier. Elle a pris la corde à rebours, comme on nous l\'interdit depuis la fonte.\nUn coup. J\'ai crié. Deux coups. J\'ai couru. Au sixième, j\'étais derrière elle. Elle avait les yeux de quelqu\'un qui a déjà choisi.\nAu septième, la cloche s\'est fendue, et la cendre de nos pères a commencé à tomber.\nJe l\'entends encore vibrer. Elle ne s\'arrêtera pas tant que l\'enfant marchera.\nJe vais redescendre et' },
};
