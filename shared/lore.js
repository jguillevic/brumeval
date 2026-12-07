// Contenu narratif de Brumeval. L'histoire n'est jamais racontée d'un bloc :
// elle se reconstitue par fragments (PNJ, inscriptions, objets, comportements).
//
// La vérité cachée, l'ordre de révélation, les faits de monde, le glossaire et le guide de style sont dans
// docs/narration/bible.md : tout texte de ce fichier s'y conforme. Rien de ce qui est réservé à la crypte
// ou à l'acte 2 ne doit s'afficher avant ses conditions (test/recit.test.js).

import { accorder } from './grammaire.js';
import { cendres } from './cendre.js';
import { VALUE } from './commerce.js';
import { MESSE, OFFRANDE } from './services.js';
import { at } from './lieux.js';

// --- Le réveil (première scène jouable, docs/narration/pitch-introduction.md) -------
// Le nouveau personnage se relève du septième linceul ; Aldegonde lui parle la première (sujet « reveil »).
// Les questions se posent dans l'ordre qu'on veut, chacune une fois (drapeaux rv_*), puis « (Se taire.) »
// mène au huitième drap, à la fiole et à la fin de la scène (drapeau reveil_fini).
// Les Rendus en trop (bible, section 4) : les sept premiers réveillés d'une partie sont les sept du dauphin. À partir
// du huitième (drapeau rendu_en_trop, posé par server/zone.js), la rangée compte plus de linceuls que Bertil n'en a
// creusé, et la lettre devient un objet commun : on la lit (fragment), on ne la reçoit pas.
const trop = (c) => c.flag('rendu_en_trop');
const pasTrop = (c) => !c.flag('rendu_en_trop');
const REVEIL_FIN = [
  { flag: 'reveil_fini' }, { note: 'registre_reveil' }, { note: 'lettre_regent' }, { give: 'lettre_regent', unless: 'rendu_en_trop' },
  { start: 'les_six' }, { start: 'lettre' }, { start: 'qui_me_pleure' }, { chapter: ['I', 'Sonnée à rebours'] },
];
// Après la crypte du Glas (docs/niveaux/crypte.md) : la petite caisse vue (vu_caisse), les six recouchés (eu_gambison,
// posé à la chute du sergent). Les PNJ peuvent alors admettre à demi-mot (bible, section 2), jamais avant.
const caisse = (c) => c.flag('vu_caisse');
const sixCouches = (c) => c.flag('eu_gambison');
// La fin du chapitre I chez Aldegonde (réplique tranchée, crypte.md section 1), puis l'écran du chapitre II.
const RETOUR_FIN = {
  text: 'Vous avez vu la caisse. Alors vous savez ce qu’une mère peut faire avec une corde.',
  after: '(Elle ne nie pas. Elle ne dit rien d’autre. Ses lèvres reprennent leur compte, depuis le début.)',
  does: [{ flag: 'chapitre_ii' }, { chapter: ['II', 'Rouverte'] }],
};
const MOTS_DE_LA_FIN = 'Je ne sais pas qui vous pleure. Mais quelqu’un vous pleure. … Dormez sous la flamme, quand vous en aurez besoin. Je veille. Je n’ai plus besoin de dormir, moi. … Et si vous voyez une petite fille près du puits… ne lui dites pas que vous m’avez vue.';
const REVEIL_FIOLE = {
  id: 'fiole', label: '(Prendre la fiole.)',
  text: 'Buvez. C’est amer, il y a de la cendre dedans. Elle aide le corps à se souvenir d’être vivant.',
  replies: [
    { id: 'boire', label: '(Boire.)', text: MOTS_DE_LA_FIN,
      after: '(L’amertume descend jusqu’au ventre. Un peu de chaleur revient dans vos mains. Ses lèvres bougent encore un instant, sans un son.)',
      does: [{ heal: 'max' }, { flag: 'communion' }, { communion: 'fiole' }, ...REVEIL_FIN] },
    { id: 'refuser', label: '(Refuser.)', text: `Comme vous voudrez. Vous y viendrez. ${MOTS_DE_LA_FIN}`,
      after: '(Elle rebouche la fiole. Ses lèvres bougent encore un instant, sans un son.)', does: REVEIL_FIN },
  ],
};
const REVEIL_SILENCE = {
  id: 'silence', label: '(Se taire.)', cond: pasTrop,
  text: 'Vous avez raison. Ici, on a assez parlé.',
  after: '(Elle attend avec vous. Longtemps. Puis, au bout de la rangée, dans le noir que la flamme n’atteint pas, un huitième drap se soulève, comme une poitrine. Elle passe devant vous sans hâte, s’accroupit et pose la main à plat sur le drap, qui ne bouge plus.) « Pas celui-là. Pas encore. » (Elle revient vers vous, une fiole à la main.)',
  replies: [REVEIL_FIOLE],
};
const REVEIL_SILENCE_TROP = {
  ...REVEIL_SILENCE, cond: trop,
  after: '(Elle attend avec vous. Longtemps. La rangée de linceuls se perd dans le noir que la flamme n’atteint pas : il y en a plus qu’on n’en a cousu. Tout au bout, un drap se soulève, comme une poitrine. Elle y va sans hâte, s’accroupit et pose la main à plat sur le drap, qui ne bouge plus.) « Pas celui-là. Pas encore. » (Elle revient vers vous, une fiole à la main. Ses lèvres comptent les draps, et n’arrivent pas au bout.)',
};
const REVEIL_QUESTIONS = [];
const question = (id, label, text, extra = {}) => ({
  id, label, text, ...extra,
  cond: (c) => !c.flag(`rv_${id}`) && (!extra.cond || extra.cond(c)),
  does: [{ flag: `rv_${id}` }],
  replies: REVEIL_QUESTIONS, // les autres questions, puis le silence (liste partagée, remplie ci-dessous)
});
REVEIL_QUESTIONS.push(
  question('autres', 'Où sont les autres ?', 'On vous a descendus du col à sept. Bertil vous a couchés. La terre ne vous a pas gardés. Six sont partis avant matines, vers le sud-ouest. … Vous, vous êtes resté{e}. Je me demande ce que cela dit de vous.', { cond: pasTrop }),
  question('autres', 'Où sont les autres ?', 'On les a descendus du col à sept. Bertil les a couchés, sept, pas un de plus. Ce linceul-là, il ne l’a pas cousu. (Elle compte la rangée du bout des yeux, et recommence.) On n’en avait descendu que sept, pourtant.', { cond: trop, after: '(Ses lèvres continuent de bouger. Le compte ne tombe pas juste.)' }),
  question('mort', 'Suis-je mort{e} ?', 'Vous l’étiez. Ici, ce n’est plus une condition, c’est un état. On en guérit mal. La cendre vous a rendu{e}. Ne la remerciez pas.'),
  question('qui', 'Qui êtes-vous ?', 'Celle qui garde la flamme. Si elle s’éteint, plus rien ne retiendra ce qui remonte.', { after: '(Ses lèvres continuent de bouger, sans un son.)' }),
  question('prie', '[Clerc] Vous priez qui, ici ?', 'Ce qui écoute encore.', { cond: (c) => c.cls === 'clerc' }),
  REVEIL_SILENCE,
  REVEIL_SILENCE_TROP,
);
const REVEIL = {
  id: 'reveil', label: 'Je ne me souviens de rien.', cond: (c) => c.prologue, lock: true,
  text: 'Ne secouez pas la cendre sur les dalles. On la balaie le matin. On la rend au cimetière. … Vous ne vous souvenez pas de votre nom. C’est normal, il revient en premier. Le reste revient après. Ou ne revient pas.',
  after: '(Elle s’est retournée. Son visage est calme, ses yeux trop clairs.)',
  replies: REVEIL_QUESTIONS,
};

// --- PNJ du village ---------------------------------------------------------------
// schedule : [heure de début, heure de fin, lieu | 'cache' | 'ronde']
// Conditions (cond) : fonctions du contexte { night, period, hpLow, deaths, known, level, cls, prologue, reputation, has(item), flag(f) }.
// reputation : réputation du bourg, de 1 à 20 (shared/commerce.js).
export const NPCS = {
  aldegonde: {
    name: 'Mère Aldegonde', title: 'prêtresse de la Veille', look: { body: 0xd8d4c8, head: 0xb8a898, hood: true },
    schedule: [[0, 24, 'temple']], wander: 0.5,
    greet: [
      { cond: (c) => !c.known, text: '{Un|Une} de plus que la cendre nous rend. Approchez de la flamme, elle ne brûle que ceux qui doutent.' },
      { cond: (c) => c.deaths > 0, text: 'La cendre vous a rendu{e} {deaths} fois. Ne la remerciez pas.' },
      { cond: (c) => c.night, text: 'La nuit, la flamme a besoin de moi. Parlez bas.' },
      { text: 'Que la Veille vous garde, {name}.' },
    ],
    topics: [
      REVEIL,
      { id: 'charrette', label: 'Ce bruit, dehors ?', cond: (c) => c.flag('reveil_fini') && c.night && !c.flag('rv_charrette'),
        text: "(Au loin, hors les murs, un essieu grince.) Si vous entendez cela, la nuit, ne parlez pas au garçon qui mène la charrette.",
        replies: [{ id: 'pourquoi', label: 'Pourquoi ?', text: "Parce qu’il répondrait.", does: [{ flag: 'rv_charrette' }] }] },
      { id: 'sommeil', label: 'Ceux qui se relèvent quand je dors', cond: (c) => c.flag('a_dormi') && !c.prologue,
        text: "Vous ne dormez pas. Vous vous recouchez. Et la cloche compte tout ce qui se couche, sans faire de différence : vous, eux. Quand vous fermez les yeux, elle appelle tous les siens à la fois.",
        after: "(Ses lèvres continuent de bouger. On jurerait qu’elle compte jusqu’à sept.)" },
      { id: 'veille_prix', label: 'Le prix de votre flamme', cond: (c) => c.flag('a_dormi'),
        text: 'La flamme ne demande rien. Elle prend. Chaque nuit sous elle, vous respirez ce qu’elle brûle, et ce qu’elle brûle, c’est nous. Mais il n’y a pas d’autre lit pour un Rendu. Ailleurs, vous fermerez les yeux, et rien ne viendra.',
        after: '(Ses lèvres continuent de bouger, comme une prière qu’on ne lâche plus.)' },
      { id: 'fioles', label: 'Les fioles de cendre', cond: (c) => c.flag('reveil_fini'),
        text: 'La première, je vous l’ai tendue au réveil. Les deux autres, je les remplis à la flamme, quand vous dormez sous elle, jamais avant. Celle-là ne se vend pas, elle se garde. Chaque gorgée vous recoud un peu, et vous rapproche un peu de nous.',
        after: '(Elle regarde vers le sud-ouest, vers l’abbaye.) Ossanne a bu la cendre des morts quand on l’a fondue. Ses éclats en gardent un peu. Si vous trouvez un de ses éclats, rapportez-le-moi : j’en racle la cendre, et vous aurez une fiole de plus.' },
      // Un éclat d'Ossanne rapporté à la Veille : une fiole de plus, deux fois au plus (server/quests.js, effet « eclat »).
      { id: 'eclat', label: 'Un éclat d’Ossanne', cond: (c) => c.has('eclat_cloche') && !c.flag('ossanne_2'),
        text: '(Elle prend le bronze à deux mains, comme une relique.) Ossanne. … Elle la garde encore, la cendre de ceux qu’on y a coulés. (Elle racle l’éclat au-dessus d’une fiole vide, longtemps. Une poussière tiède y tombe.) Tenez. Une de plus. Ne me remerciez pas.',
        after: '(Elle garde l’éclat contre elle. Ses lèvres comptent quelque chose.)',
        does: [{ eclat: true }] },
      // Messes et offrandes (lot 6c, shared/services.js) : payées en cendre, elles font redescendre la Communion.
      { id: 'messe', label: 'Une messe pour moi', cond: (c) => c.flag('reveil_fini'),
        text: 'Une messe. Pour un Rendu. … (Ses lèvres comptent quelque chose, puis s’arrêtent.) La cendre que vous avez bue ne se rend pas. Mais on peut prier pour qu’elle pèse moins. La flamme en vit, de cette cendre-là. Elle la prend en paiement.',
        after: '(Elle attend, les mains jointes.)',
        replies: [
          { id: 'dire', label: `Faites dire une messe. (${cendres(MESSE.prix)})`, cond: (c) => !c.messeDite && c.cendre >= MESSE.prix,
            text: '(Elle allume sept cierges, un à un, et dit la messe des morts à voix basse. Vous ne reconnaissez pas tous les mots ; certains ne sont pas du latin.) … C’est dit. Ne me remerciez pas.',
            after: '(La flamme de l’autel se couche, puis se relève, plus haute.)', does: [{ messe: 'messe' }] },
          { id: 'encore', label: 'Une autre messe.', cond: (c) => c.messeDite,
            text: 'Une par jour. Les morts n’entendent pas mieux quand on crie.' },
          { id: 'offrande', label: `Laisser une offrande à la flamme. (${cendres(OFFRANDE.prix)})`, cond: (c) => c.cendre >= OFFRANDE.prix,
            text: '(Vous versez la cendre au pied de l’autel. La flamme se penche vers elle.) Elle a pris. Un peu. C’est déjà ça.',
            does: [{ messe: 'offrande' }] },
          { id: 'rien', label: 'Je n’ai pas de quoi.', cond: (c) => c.cendre < OFFRANDE.prix,
            text: 'Alors jeûnez. Cela ne coûte rien. Cela prend plus longtemps.' },
          { id: 'plus_tard', label: 'Plus tard.', text: 'La flamme attendra. Elle a l’habitude.' },
        ] },
      { id: 'pain', label: 'Le pain bénit', cond: (c) => c.flag('reveil_fini'),
        text: 'Je le bénis quand il y a du pain. Il y en a moins chaque hiver. Les goules le préfèrent à vous. Les Levés aussi : ils ont gardé la faim, à défaut du reste. Jetez-le loin de vous.',
        replies: [
          { id: 'prendre', label: `En prendre un. (${cendres(VALUE.pain_benit)})`, cond: (c) => c.cendre >= VALUE.pain_benit,
            text: '(Elle enveloppe un quignon rassis dans un linge.) Ne le mangez pas. Vous n’y trouveriez plus de goût.',
            does: [{ achat: 'pain_benit' }] },
          { id: 'non', label: 'Pas maintenant.', text: 'Comme vous voudrez.' },
        ] },
      { id: 'faim', label: 'Cette faim…', cond: (c) => c.communion >= 1,
        text: "La cendre nourrit ce qui en est fait. Vous en êtes {fait|faite}, maintenant, un peu. Buvez moins. Jeûnez. Le corps finit par se rappeler qu’il préférait le pain.",
        after: '(Elle ne vous regarde pas. Elle regarde vos mains.)' },
      { id: 'pleure', label: 'Où prie-t-on, ici ?', cond: (c) => c.background === 'acolyte' && c.questAt('qui_me_pleure', 'acolyte_heures'),
        text: "Ici, on ne prie plus. On veille. (Un temps.) Un rouleau des morts est passé avant la neige, de couvent en couvent. Le porteur n’a pas voulu repasser le col avec : il l’a laissé sur le lutrin. Les clercs y cherchent toujours leur nom. Ils ont tort. Ils le cherchent quand même.",
        after: '(Ses lèvres bougent. Elle ne regarde pas le lutrin.)',
        does: [{ step: ['qui_me_pleure', 'acolyte_rouleau'] }] },
      { id: 'flamme', label: 'La flamme', text: 'Elle brûle depuis sept hivers. Si elle s’éteint, plus rien ne retiendra ce qui remonte. Je ne dors pas. Je n’en ai plus besoin.' },
      { id: 'glas', label: 'Le Glas', text: 'Une cloche, rien de plus. Les frères la sonnaient pour coucher les morts. Elle s’est tue. Les cloches se taisent.' },
      { id: 'petite', label: 'La petite du puits', cond: (c) => c.flag('vu_petite') && !c.flag('vu_melis'), text: 'Je vous ai demandé de ne pas lui parler de moi. Le reste ne vous regarde pas.', after: '(Ses lèvres s’arrêtent de bouger. Un instant seulement.)' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis') && !caisse(c), text: 'Je ne connais pas d’enfant de ce nom.', after: '(Elle détourne les yeux vers l’autel, et ses lèvres continuent de bouger.)' },
      // Après la crypte (docs/niveaux/crypte.md, section 1) : elle ne nie plus, mais ne raconte pas.
      { id: 'melis', label: 'Mélis', cond: caisse,
        text: '(Elle ne détourne pas les yeux, cette fois.) … Ne me demandez pas de vous la raconter. Je ne saurais plus par où commencer. Je recommence toujours au début.',
        after: '(Ses lèvres bougent. Un, deux… Elle s’arrête avant la fin.)' },
      { id: 'caisse', label: 'La petite caisse', cond: (c) => caisse(c) && !sixCouches(c),
        text: '(Ses lèvres s’arrêtent.) Vous êtes remonté{e} avant le bout. … Redescendez. Ils vous attendent, en bas. Ils comptent mal, sans vous.' },
      // Le retour à la Veille, une fois la caisse vue et les six recouchés : la fin du chapitre I, l'écran du chapitre II.
      { id: 'retour', label: 'Je suis remonté{e} de la crypte.', cond: (c) => caisse(c) && sixCouches(c) && !c.flag('chapitre_ii'),
        text: '(Elle ne se retourne pas tout de suite.) Six fois, depuis que vous êtes descendu{e}, la flamme s’est couchée. Je les ai comptées. … Ils dorment, maintenant. Personne ne les pleurait, ceux-là. Personne n’est venu les chercher.',
        after: '(Elle se retourne. Ses yeux trop clairs vont de votre visage à vos mains, comme si vous rapportiez quelque chose.)',
        replies: [
          { id: 'caisse', label: 'En bas, il y avait une petite caisse.', ...RETOUR_FIN },
          { id: 'taire', label: '(Se taire.)', ...RETOUR_FIN, text: `Vous avez raison. Ici, on a assez parlé. … ${RETOUR_FIN.text}` },
        ] },
      { id: 'corde', label: 'La corde', cond: (c) => c.flag('chapitre_ii'),
        text: 'Je ne vous raconterai pas. Vous l’avez lu, vous l’avez vu. Le reste est à moi.',
        after: '(Elle regarde vers le sud-ouest, vers l’abbaye. Ses lèvres comptent, et la flamme vacille à chaque nombre.)' },
      { id: 'os', label: 'L’os gravé', cond: (c) => c.has('os_grave'), text: 'Jetez cela dans la flamme. Non… Gardez-le. Ceux qui l’ont gravé savaient compter jusqu’à sept.' },
      { id: 'rebours', label: 'Le rite à rebours', cond: (c) => c.flag('lu_carnet'), text: 'Vous avez lu ce qu’Anselme n’aurait jamais dû écrire. Dites-moi, vous qui revenez : une mère aurait-elle dû choisir le silence ?', after: '(Elle se tourne vers la flamme et ne vous répond plus.)' },
    ],
    barks: [
      { cond: (c) => c.hpLow, text: 'Vous saignez sur mes dalles. Reposez-vous ici.' },
      { cond: (c) => c.night, text: 'Sept coups… non. Ne pas compter.' },
      { cond: (c) => c.weather === 'cendres', text: 'Elle sonne encore. Écoutez la cendre qui tombe : c’est le même rythme.' },
      { cond: (c) => c.weather === 'orage', text: 'Chaque éclair, je crois l’entendre. Sept, toujours sept.' },
      { text: 'La flamme vacille quand ils approchent.' },
      { text: 'Ne restez pas dehors quand la cendre s’épaissit.' },
    ],
  },
  garin: {
    name: 'Garin', title: 'forgeron', look: { body: 0x5a4030, head: 0xb08a6a, apron: true },
    schedule: [[6, 18, 'forge'], [18, 22, 'taverne_table'], [22, 30, 'maison_garin']], wander: 0.4,
    greet: [
      { cond: (c) => !c.known, text: 'Hm. {Un revenant ou un vivant|Une revenante ou une vivante} ? Dans les deux cas, ne touchez pas à l’enclume.' },
      { cond: (c) => c.period === 'soir', text: 'La forge est froide. Je bois. Qu’est-ce que vous voulez ?' },
      { cond: (c) => c.reputation <= 5, text: "Vous. On m’a parlé de vous. Dites ce que vous voulez et partez." },
      { cond: (c) => c.reputation >= 15 && c.done('tablier'), text: "(Il pose le marteau, ce qui ne lui arrive jamais.) Entrez. Le feu est bon, aujourd’hui." },
      { text: 'Encore vous. Bien. Les autres, je ne les revois jamais.' },
    ],
    topics: [
      { id: 'cloche', label: 'Ce que vous forgez', text: 'Une cloche. Petite. Il me manque le bon bronze. Celui de là-haut, à l’abbaye. Mon fils disait que le bronze du Glas avait de la mémoire.', sets: 'aubin' },
      { id: 'aubin', label: 'Votre fils', cond: (c) => c.flag('aubin'), text: 'Aubin. Parti aux ruines chercher du bronze, il y a deux hivers. Il portait mon vieux tablier, il était trop grand pour lui. Si vous le voyez… ne lui parlez pas. Rendez-moi le tablier.',
        replies: [
          { id: 'chercher', label: 'Je vous rapporterai le tablier.', cond: (c) => !c.quest('tablier'),
            text: 'Brun. Brûlé à la poche gauche, là où il rangeait sa pierre à aiguiser. … Seulement le tablier. Le reste, laissez-le où il est.',
            after: '(Il reprend son marteau, puis s’arrête.) Certaines nuits, j’entends une charrette, dehors, sur le chemin de l’ouest. L’essieu grince comme celui qu’il ne graissait jamais. Je ne sors pas. Je ne sors plus.',
            does: [{ start: 'tablier' }] },
          { id: 'desole', label: 'Je suis désolé{e} pour votre fils.', text: 'Gardez vos « désolé ». J’ai assez de cendre ici pour en remplir une forge.' },
          { id: 'mort', label: 'Il est sans doute mort, Garin.', text: '(Le marteau s’arrête net.) Mort, ici, ça ne veut plus rien dire. Sortez de ma forge.', does: [{ flag: 'garin_vexe' }, { rep: -2, once: 'garin_vexe', why: "Garin le répète à qui veut l’entendre" }] },
        ] },
      { id: 'lettre', label: 'La lettre du dauphin', cond: (c) => c.active('lettre') && (c.has('lettre_regent') || c.flag('rendu_en_trop')),
        text: 'Le bronze du Glas. Il a de la mémoire, celui-là.',
        after: '(Il n’a pas levé les yeux de l’enclume. Il n’a pas lu la lettre. Il n’en a pas eu besoin.)',
        does: [{ finish: 'lettre' }, { flag: 'aubin' }] },
      { id: 'tablier_rendre', label: 'Rendre le tablier', cond: (c) => c.active('tablier') && c.has('tablier_aubin'),
        text: '(Il prend le tablier sans un mot, le plie en quatre, lentement.) … Il était trop grand pour lui. Prenez ça. C’est ce que j’avais de mieux sur l’enclume.',
        does: [{ take: 'tablier_aubin' }, { finish: 'tablier' }],
        replies: [
          { id: 'taire', label: '(Ne rien dire de la charrette.)', text: '(Il hoche la tête, et ne demande rien.)' },
          { id: 'charrette', label: 'Quelqu’un l’avait posé pour vous, au pied du gibet. J’ai entendu l’essieu.',
            text: '(Le tablier se froisse dans son poing.) … Il savait que je ne sortirais pas. (Un temps.) Vous ne lui avez pas parlé ? Ne lui parlez jamais. Il répondrait.', does: [{ flag: 'garin_charrette' }] },
        ] },
      { id: 'commerce', label: 'Ce que vous vendez', cond: (c) => c.hour >= 6 && c.hour < 18 && c.reputation > 3,
        text: "Des pierres, des clochettes, une arbalète de guet que j’ai remise en état. Pas d’épées : le fer, je le garde pour la cloche. Et je reprends le bronze, si vous en trouvez.",
        does: [{ shop: 'garin' }] },
      { id: 'commerce_ferme', label: 'Ce que vous vendez', cond: (c) => (c.hour < 6 || c.hour >= 18) && c.reputation > 3,
        text: 'La forge est froide. Revenez demain, de jour.' },
      { id: 'commerce_refus', label: 'Ce que vous vendez', cond: (c) => c.reputation <= 3,
        text: 'Rien. Pas à vous.' },
      { id: 'pleure', label: 'La mèche cousue', cond: (c) => c.background === 'soldat' && c.questAt('qui_me_pleure', 'soldat_garin') && c.has('meche_cousue'),
        text: "(Il s’essuie les mains avant de la prendre, ce qu’il ne fait jamais.) … Chez nous, on coud ça dans la doublure de ceux qui partent. Une mèche, un fil rouge. Celle qui l’a cousue ne l’a pas décousue. Tant qu’on ne découd pas, on attend.",
        after: '(Il vous la rend.) Gardez-la. Et ne la décousez pas non plus.',
        does: [{ finish: 'qui_me_pleure' }] },
      { id: 'petite', label: 'La petite du puits', cond: (c) => c.flag('vu_petite') && !c.flag('vu_melis'), text: 'Quelle petite ? Il n’y a plus d’enfant à Cendrefort depuis la fièvre. Vous avez trop respiré de cendre.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Mélis ? Connais pas. (Le marteau frappe.) Il n’y a plus d’enfant à Cendrefort, je vous l’ai dit. Plus depuis la fièvre.' },
      { id: 'crypte', label: 'Ce qu’il y a sous l’abbaye', cond: caisse,
        text: '(Le marteau s’arrête en l’air.) Une caisse d’enfant. Rouverte. … (Il le repose, doucement, ce qu’il ne fait jamais.) Si j’avais su où pendait la corde, moi, pour Aubin…',
        after: '(Il ne finit pas. Le marteau reprend. Sept coups.)' },
      { id: 'fragment', label: 'L’éclat de bronze', cond: (c) => c.has('eclat_cloche'), text: 'Montrez ça. … C’est du bronze du Glas, aucun doute. Il ne vibre plus. Les gobelins en ont plein leurs huttes, à ce qu’on dit. Allez savoir pourquoi.' },
    ],
    barks: [
      { cond: (c) => c.period === 'jour', text: '(Le marteau frappe. Sept fois. Puis il recommence.)' },
      { cond: (c) => c.period === 'soir', text: 'Ysabeau, la même. Et ne me parle pas de mon fils.' },
      { cond: (c) => c.season === 'hiver', text: 'L’hiver, le métal casse comme du verre. Comme les gens.' },
      { text: 'Le bronze, il lui faut le bon bronze.' },
    ],
  },
  ysabeau: {
    name: 'Ysabeau', title: 'aubergiste du Dernier Glas', look: { body: 0x7a3a3a, head: 0xd0a888 },
    schedule: [[0, 24, 'taverne']], wander: 0.6,
    greet: [
      { cond: (c) => !c.known, text: 'Bienvenue au Dernier Glas ! Enfin, « bienvenue »… On dit ça par habitude. Il ne reste plus grand monde pour l’entendre.' },
      { cond: (c) => c.reputation <= 5, text: 'Vous… asseyez-vous dans le coin, là. Pas près de la porte. Les gens parlent.' },
      { cond: (c) => c.reputation >= 16, text: '{Le voilà|La voilà} ! Faites place, vous autres. Ce soir, la soupe a presque un goût.' },
      { cond: (c) => c.level >= 3, text: 'Ah, {notre Rendu|notre Rendue} ! On parle de vous, vous savez. Enfin, Garin grogne, ça compte.' },
      { text: 'Vous revoilà ! Asseyez-vous, la soupe est presque chaude.' },
    ],
    topics: [
      { id: 'rumeurs', label: 'Les rumeurs', rumor: true },
      { id: 'petite', label: 'La petite du puits', cond: (c) => c.flag('vu_petite') && !c.flag('vu_melis'), text: 'Une petite ? Ici ? (Elle rit, puis s’arrête.) Il n’y a plus d’enfant à Cendrefort, {mon brave|ma brave}. Plus depuis la fièvre. … Il y en avait une, je crois. Avant. Je ne sais plus à qui.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Mélis ? (Elle essuie le même gobelet, longtemps.) Ce nom-là… non. La Mère n’a pas d’enfant. Plus maintenant. Où avez-vous entendu ce nom ? … Vous me faites froid dans le dos.' },
      { id: 'coiffe', label: 'Une coiffe de sœur', cond: caisse,
        text: '(Elle pose le gobelet qu’elle essuyait.) Une coiffe… Mon père disait que la Mère, avant, on l’appelait sœur, comme les autres. Et puis un hiver, on a dit « la Mère », et plus personne n’a posé de questions.',
        after: '(Elle reprend le gobelet.) Je sers à boire, {mon brave|ma brave}. Pas ça.' },
      // L'auberge n'est plus un lieu de repos (docs/PILIERS.md) : un lieu social, rumeurs, quêtes et compagnie.
      { id: 'chambre', label: 'Une chambre pour la nuit',
        text: 'Aux vivants, oui : la paillasse du fond. Pas à vous. (Elle baisse la voix.) On ne dort pas, vous autres. On se recouche. Et ça, je ne le fais pas sous mon toit.',
        after: 'Allez sous la flamme, chez Mère Aldegonde. Ici, on boit, on parle, on écoute : ça, je peux vous l’offrir.' },
      { id: 'pleure', label: 'La moitié de denier', cond: (c) => c.background === 'criminel' && c.questAt('qui_me_pleure', 'criminel_ysabeau') && c.has('demi_denier'),
        text: "(Elle tourne la pièce entre ses doigts, et cesse de sourire.) Mon père en a vu passer, des comme ça. Dans les geôles, la veille du gibet, on coupe un denier : une moitié pour celui qui part, une pour celui qui attend. Celui qui part la serre jusqu’au bout. (Elle vous la rend.) Vous, on ne vous a pas {pendu|pendue}. Le dauphin paie ses sales besognes en lettres de rémission. Mais l’autre moitié, quelqu’un l’a gardée.",
        after: 'On ne revient pas pour une moitié de denier, {mon brave|ma brave}. … Enfin. Vous, si, peut-être.',
        does: [{ finish: 'qui_me_pleure' }] },
      { id: 'auberge', label: 'Le nom de l’auberge', text: 'Le Dernier Glas ? Mon père l’a peint sur l’enseigne le soir où la cloche s’est tue. Par défi, disait-il. Par ivresse, disaient les autres. Ce mot-là, on ne le dit pas, au bourg : on me le reproche encore, à sa place. … Il disait qu’on avait entendu sept coups, mais qu’ils sonnaient… à l’envers. Il buvait beaucoup, mon père.' },
    ],
    rumors: [
      'Hugues dit que la cendre tombe plus épaisse la nuit. Comme si quelque chose la secouait, là-haut.',
      'Le colporteur prétend qu’au-delà du col, il ne tombe pas une seule cendre. Pas une.',
      'Les pillards gobelins ne volent ni or ni grain. Seulement le bronze. Bizarre, non ?',
      'Un chasseur est monté dans la forêt des Loups le mois dernier. On a retrouvé son carnet, pas lui.',
      'Le vieux Bertil était fossoyeur à l’abbaye. Il dit qu’il a enterré tout le monde ici. Tout le monde.',
    ],
    barks: [
      { cond: (c) => c.hpLow, text: 'Par la Veille, vous êtes tout pâle ! Allez voir la Mère, vite.' },
      { cond: (c) => c.weather === 'pluie' || c.weather === 'orage', text: 'Entrez donc vous sécher, vous allez attraper la mort ! … Façon de parler.' },
      { cond: (c) => c.weather === 'neige', text: 'Avec cette neige, plus personne ne passe le col. On est entre nous. Et eux.' },
      { text: 'Soupe de navets ! Il ne reste que des navets.' },
      { text: 'Quelqu’un a vu Garin ? Il me doit trois chopes.' },
    ],
  },
  hugues: {
    name: 'Hugues', title: 'le Veilleur', look: { body: 0x4a4a52, head: 0xb09078, helm: true }, torch: true,
    schedule: [[6, 20, 'ronde'], [20, 30, 'porte_nord']], wander: 0.5,
    patrol: ['place', 'porte_est', 'cimetiere_porte', 'porte_nord', 'porte_ouest', 'marche', 'porte_sud'],
    greet: [
      { cond: (c) => !c.known && c.flag('reveil_fini') && c.flag('rendu_en_trop'), text: "Vingt-neuf. … (Il rature.) Les sept du col, je les avais mis à part, dans la marge. Vous, je ne sais plus où vous mettre : il n’y a plus de place dans la marge. (Il regarde vers les ruines, au sud-ouest, où des silhouettes se tiennent debout dans la brume, sans bouger.) Rien à signaler. Rien, à part les morts." },
      { cond: (c) => !c.known && c.flag('reveil_fini'), text: "Vingt-neuf. … Trente ? … Je ne sais pas encore dans quelle colonne on vous met. (Il regarde vers les ruines, au sud-ouest, où des silhouettes se tiennent debout dans la brume, sans bouger.) Rien à signaler. Rien, à part les morts." },
      { cond: (c) => !c.known, text: 'Halte. … Vous respirez, c’est déjà ça. Pas d’armes tirées dans l’enceinte.' },
      { cond: (c) => c.reputation <= 5, text: 'Vous. Je vous ai mis dans la colonne du milieu. Celle de ceux que je surveille.' },
      { cond: (c) => c.reputation >= 16, text: "Vous, je vous compte deux fois sans même y penser. Ça ne m’arrive avec personne." },
      { cond: (c) => c.night, text: 'Je compte les vivants chaque nuit. Vous êtes dans le compte. Pour l’instant.' },
      { text: 'Rien à signaler. Rien, à part les morts.' },
    ],
    topics: [
      { id: 'releves', label: 'Les morts de cette nuit', cond: (c) => c.flag('a_dormi'),
        text: "Vous avez dormi ? Alors ils sont revenus. C’est toujours comme ça, avec vous autres. Un Rendu ferme les yeux, et toute la vallée se relève. Je recompte, je rature, je recompte." },
      { id: 'compte', label: 'Votre compte', text: 'Quarante et un au premier hiver. Vingt-neuf aujourd’hui. Et chaque matin, il y a des traces de pas dans la cendre qui vont vers les ruines. Jamais dans l’autre sens.' },
      { id: 'loups', label: 'Je peux vous aider ?', cond: (c) => !c.quest('loups'),
        text: 'M’aider ? … Les loups. Ils descendent de la forêt, au nord, et ils tournent autour de l’enceinte chaque nuit un peu plus près. Ils ont faim de ce qui reste mort.',
        replies: [
          { id: 'oui', label: 'J’irai en abattre quelques-uns.', text: 'Deux. Il y en a deux qui chassent seuls, à la lisière : sortez par la porte nord et passez le Relais. Abattez-les, et je vous compte deux fois dans mon registre. Plus haut, ils vont en meute : n’y montez pas seul.', does: [{ start: 'loups' }] },
          { id: 'non', label: 'Pas maintenant.', text: 'Personne ne dit jamais « maintenant ». Les loups non plus.' },
        ] },
      { id: 'loups_fait', label: 'Deux loups de moins', cond: (c) => c.questAt('loups', 'rapport'),
        text: '(Il ouvre son registre et trace deux traits.) Deux fois. Comme promis. Et voilà pour la peine, ce n’est pas grand-chose.',
        does: [{ finish: 'loups' }] },
      { id: 'pleure', label: 'Nos affaires, à nous les sept', cond: (c) => c.background === 'soldat' && c.questAt('qui_me_pleure', 'soldat_hugues'),
        text: "Vos affaires ? On n’enterre pas le fer. Ni le cuir : ça coûte. Ce qui restait des sept est sous l’appentis de Bertil, contre le mur du cimetière. Six gambisons. Il en manque un : celui du sergent.",
        after: '(Il regarde vos épaules, comme on prend une mesure.) Le vôtre est le seul raccommodé.',
        does: [{ step: ['qui_me_pleure', 'soldat_appentis'] }] },
      // Indice vers l'entrée de la crypte (le mausolée des abbés, derrière la stèle des ruines), une fois le carnet lu.
      { id: 'traces', label: 'Les traces vers les ruines', cond: (c) => c.flag('lu_carnet') && !caisse(c),
        text: 'Chaque matin, je les suis du regard depuis le rempart, aussi loin que porte la brume. Elles passent la stèle et tournent derrière, vers les palissades du cimetière des abbés. Elles vont jusqu’à la maison de pierre, au milieu. Elles n’en ressortent pas.',
        after: '(Il tourne une page de son registre.) Je n’ai pas de colonne pour « entré dans une tombe ».' },
      { id: 'gambison', label: 'Le gambison du sergent', cond: sixCouches,
        text: 'Le sergent. Il était revenu chercher son gambison sous l’appentis, la nuit, avant de descendre. Je l’ai vu passer la porte. On n’arrête pas un homme qui va chercher son manteau.',
        after: '(Il ouvre son registre à la marge des sept et raye six traits. Sa plume reste longtemps au-dessus du septième.)' },
      { id: 'cendres', label: 'Les cendres', text: 'Elles tombent du sud-ouest. De l’abbaye. Plus épaisses la nuit, comme si on secouait un vieux drap là-haut.' },
      { id: 'petite', label: 'La petite du puits', cond: (c) => c.flag('vu_petite') && !c.flag('vu_melis'), text: 'Pas d’enfant dans mon compte. Aucun. Si vous voyez une petite près du puits… ne la suivez pas.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Mélis. (Il cherche dans son registre, longtemps, du bout du doigt.) Pas dans mon compte. Ni dans une colonne, ni dans l’autre.' },
    ],
    barks: [
      { cond: (c) => c.night, text: 'Gardez votre torche allumée, si vous en avez une.' },
      { cond: (c) => c.weather === 'brume', text: 'Brume épaisse. Je les entends, je ne les vois pas. Restez près des feux.' },
      { cond: (c) => c.weather === 'pluie', text: 'Sale temps pour monter la garde. La pluie efface les traces dans la cendre.' },
      { text: 'Trente et un… non. Vingt-neuf.' },
      { cond: (c) => c.reputation >= 15, text: 'On parle de vous à la porte. En bien. Ça me change.' },
      { cond: (c) => c.reputation <= 5, text: "Je vous ai à l’œil. Les deux, même." },
      { text: 'Les loups rôdent plus près cette saison. Ils ont faim de ce qui reste mort.' },
    ],
  },
  melis: {
    name: 'Petite fille', title: '', look: { body: 0xe8e4dc, head: 0xe0c8b0, small: true },
    // Ordre de révélation (bible, section 2) : la voir pose vu_petite ; vu_melis seulement quand elle donne son nom.
    // Elle ne dit jamais « à rebours » et ne relie pas sa mère à la flamme ; « Ta maman » attend le carnet d'Anselme,
    // ou qu'on l'ait écoutée plusieurs fois (son nom, puis sa comptine).
    schedule: [[8, 18, 'puits'], [18, 32, 'cache']], wander: 2.2, setsOnSight: 'vu_petite',
    greet: [
      { text: 'Tu joues avec moi ? Maman dit que je dois rester près du puits. Elle viendra me chercher quand elle aura fini de compter.' },
    ],
    topics: [
      { id: 'nom', label: 'Comment t’appelles-tu ?', text: 'Mélis ! Et toi, tu as un nom ? Les autres ne me répondent jamais. Ils font comme si j’étais pas là.', sets: 'vu_melis' },
      { id: 'comptine', label: 'La comptine', text: 'Un coup pour dormir, deux coups pour rêver… sept coups, et maman vient me chercher !', after: '(Elle compte sur ses doigts, s’arrête, recommence.)', sets: 'melis_comptine' },
      { id: 'maman', label: 'Ta maman', cond: (c) => c.flag('lu_carnet') || (c.flag('vu_melis') && c.flag('melis_comptine')),
        text: 'Maman compte. Elle a pas fini. Faut pas la déranger quand elle compte, sinon elle recommence au début.', after: '(Elle regarde vers l’église. Puis vers vous, comme si vous saviez.)' },
    ],
    barks: [
      { text: '♪ Un coup pour dormir, deux coups pour rêver… ♪' },
      { cond: (c) => c.weather === 'neige', text: 'La neige, ça fait comme de la cendre, mais froid. Maman dit que c’est pareil.' },
      { cond: (c) => c.weather === 'pluie', text: 'Je ne suis pas mouillée. Tu as vu ? Jamais.' },
      { text: 'Tu sens ? Ça sent la cloche.' },
      { text: 'Quand la cendre tombe, c’est que maman pense à moi.' },
    ],
  },
  aubin: {
    name: 'Le garçon à la charrette', title: '', look: { body: 0x3a3430, head: 0xb8a898, small: true, hood: true },
    // On ne le voit que la nuit, hors les murs ; le jour, personne ne sait où il est.
    schedule: [[21, 30, 'ronde'], [6, 21, 'cache']], wander: 0,
    patrol: ['porte_ouest_dehors', 'gibet_route', 'chemin_ouest', 'ruines_porte', 'porte_sud_dehors'],
    greet: [
      { cond: (c) => c.done('tablier'), text: "Il a repris le tablier ? … Bien. Il était trop grand. Tu veux monter ? Il reste de la place." },
      { text: "Tu veux monter ? Il reste de la place. Il reste toujours de la place." },
    ],
    topics: [
      { id: 'qui', label: 'Qui es-tu ?', text: "Celui qui emmène ceux qui restent couchés. Le dernier mort de l’an six. Quand vous tombez, vous autres, vous m’entendez passer. Je m’arrête pas. Pas encore.", sets: 'aubin_parle', does: [{ communion: 5 }],
        after: "(Sa voix a un goût de cendre. Vous l’avez dans la bouche, maintenant.)" },
      { id: 'pere', label: 'Ton père t’attend.', cond: (c) => c.flag('aubin') || c.quest('tablier'),
        text: "Il ne m’attend pas. Il forge. Il compte ses coups. Dis-lui… non. Ne lui dis rien. Il répondrait, lui aussi.", sets: 'aubin_parle' },
      { id: 'monter', label: 'Monter dans la charrette', text: "(Il se pousse pour vous faire de la place. Le bois est froid. Les chevaux ne bougent pas, et pourtant la route défile.)",
        does: [{ die: "Le bois est froid. Vous rouvrez les yeux sous la flamme ; la charrette, elle, est repartie sans vous." }] },
    ],
    barks: [
      { text: '(L’essieu grince. Il ne le graisse jamais.)' },
      { text: 'Hue. Hue donc.' },
      { cond: (c) => c.hpLow, text: 'Bientôt. Il reste de la place.' },
    ],
  },
  bertil: {
    name: 'Vieux Bertil', title: 'ancien fossoyeur', look: { body: 0x4a4436, head: 0xa89a80, bent: true },
    schedule: [[0, 24, 'cimetiere']], wander: 0.5,
    greet: [
      { cond: (c) => !c.known && c.flag('reveil_fini') && c.flag('rendu_en_trop'), text: "Toi ? Je t’ai pas couché{e}, toi. J’en ai couché sept, je les ai comptés. (Il regarde vos ongles.) T’as pourtant de ma terre dessous." },
      { cond: (c) => !c.known && c.flag('reveil_fini'), text: "Tiens. Toi, je t’ai couché{e}. Je me souviens de la terre que j’ai mise. Elle était bonne, cette terre." },
      { cond: (c) => !c.known, text: 'J’ai creusé ta place aussi, va. Il y a de la place pour tout le monde, en bas.' },
      { text: 'Sept coups, sept hivers, sept fois rien.' },
    ],
    topics: [
      { id: 'cendre', label: 'Ma peau…', cond: (c) => c.communion >= 2,
        text: "T’as la couleur de ceux que je couchais en dernier. Ceux qui avaient trop prié. Arrête de boire leur cendre, {gamin|gamine}, ou c’est moi qui te creuse une place pour de bon." },
      { id: 'couche', label: 'Vous m’avez couché{e} ?', cond: (c) => c.flag('reveil_fini') && !c.flag('rendu_en_trop'),
        text: "Je t’ai couché{e} proprement. J’ai même dit les mots. … Ça n’a pas tenu non plus." },
      { id: 'couche', label: 'Vous m’avez couché{e} ?', cond: (c) => c.flag('reveil_fini') && c.flag('rendu_en_trop'),
        text: "Non. Sept, j’en ai couché. Sept linceuls, sept trous, sept fois les mots. T’en étais pas. … Alors qui t’a cousu{e} dans ce drap-là ? Pas moi. Pas moi, je te dis." },
      // Rachat de sa dépouille (lot 6c, shared/services.js) : Bertil la ramène au cimetière contre le tiers de sa cendre.
      { id: 'depouille', label: 'Ma dépouille, là-bas…', cond: (c) => c.depouille,
        text: 'Ta carcasse ? Je l’ai pas vue tomber, mais je sais où elles tombent, va. Toutes. J’irai la chercher avec la brouette et je te la coucherai près des tombes. Je prends le tiers de ta cendre pour la peine. Ça fait {rachat}.',
        after: '(Il tapote la brouette, comme on flatte un vieux cheval.)',
        replies: [
          { id: 'va', label: 'Va la chercher.', cond: (c) => c.rachatPossible,
            text: '(Il crache dans ses mains et s’en va en poussant la brouette. Il revient longtemps après, essoufflé.) Elle est là, près des tombes. Je l’ai pas fouillée. J’ai pris ma part, c’est tout.',
            does: [{ rachat: true }] },
          { id: 'pas_de_quoi', label: 'Je n’ai pas de quoi.', cond: (c) => !c.rachatPossible,
            text: 'Alors t’iras toi-même. Moi, je creuse pas à crédit.' },
          { id: 'moi', label: 'J’irai moi-même.', text: 'Comme tu veux. Mais grouille. La cendre, ça refroidit.' },
        ] },
      { id: 'pleure', label: 'Ma main fermée', cond: (c) => c.background === 'criminel' && c.questAt('qui_me_pleure', 'criminel_main'),
        text: "Ta main ? Elle serrait si fort que j’ai dû casser la glace autour. Y avait ça dedans. (Il fouille sa poche et vous tend une moitié de pièce.) On n’enterre pas les gens avec la moitié de quelque chose. Ça les fait revenir chercher l’autre.",
        does: [{ give: 'demi_denier' }, { step: ['qui_me_pleure', 'criminel_denier'] }] },
      { id: 'abbaye', label: 'L’abbaye', text: 'Fossoyeur des frères, j’étais. Quarante ans. Je couchais, la cloche bordait. Maintenant je couche, et ils se lèvent. On ne peut plus faire son travail proprement.' },
      { id: 'petite', label: 'La petite du puits', cond: (c) => c.flag('vu_petite') && !c.flag('vu_melis'), text: 'La petite du puits ? (Il crache.) Je sais son nom, moi. Je l’ai écrit. Les autres l’ont oublié. Demande-lui, toi : à moi, elle répond plus.' },
      { id: 'melis', label: 'Mélis', cond: (c) => c.flag('vu_melis'), text: 'Je l’ai couchée moi-même. Petite caisse. Elle pesait rien. … Elle pèse toujours rien, pas vrai ? Elle laisse pas de traces dans la cendre.' },
      // Indice vers l'entrée de la crypte : Bertil a été fossoyeur des frères, il connaît leur cimetière.
      { id: 'mausolee', label: 'Le cimetière des abbés', cond: (c) => c.flag('lu_carnet') && !caisse(c),
        text: 'Derrière la stèle, ouais, entre les palissades. Les frères se couchaient là, entre eux. Au milieu, y a la maison des abbés, en pierre, avec une porte à battants de fer. Dessous, ça descend. Quand la terre était pleine, on mettait les os en bas.',
        after: '(Il crache.) Les six y sont entrés, au matin. J’ai vu leurs pas. J’ai pas suivi : j’ai plus l’âge de descendre.' },
      { id: 'caisse', label: 'La petite caisse', cond: caisse,
        text: 'T’es descendu{e} jusque-là, toi. … Je l’avais clouée, moi. Sept clous, proprement, et j’ai dit les mots. (Il regarde ses mains.) Les clous, ça se tord pas tout seul vers le dehors.',
        after: '(Un temps.) Une sœur, ça a pas d’enfant. Tout le monde le savait, au couvent, et personne le disait. Moi, je l’ai écrit. On m’a pas écouté. On m’écoute jamais.' },
      { id: 'anselme', label: 'Frère Anselme', cond: (c) => c.flag('lu_carnet'), text: 'Le dernier sonneur. Il est monté au clocher derrière elle, cette nuit-là. Il est jamais redescendu. Enfin, pas sur ses jambes à lui.' },
    ],
    barks: [
      { text: 'Sept coups, sept hivers, sept fois rien.' },
      { cond: (c) => c.deaths > 0, text: 'Toi, tu as déjà goûté la terre. Ça se voit aux yeux.' },
      { cond: (c) => c.weather === 'neige', text: 'La neige couvre les tombes. Ça ne les retient pas pour autant.' },
      { cond: (c) => c.weather === 'orage', text: 'Nuit d’orage, nuit de relève. Fermez vos portes.' },
      { text: 'Elle laisse pas de traces, la petite. Pas de traces.' },
    ],
  },
  fennec: {
    name: 'Fennec', title: 'colporteur', look: { body: 0x8a6a3a, head: 0xc09878, hat: true },
    schedule: [[9, 19, 'echoppe'], [19, 33, 'taverne_coin']], wander: 0.4,
    greet: [
      { cond: (c) => !c.known, text: 'Fennec, colporteur, pour vous servir ! Du sel, du suif, des chandelles : la route du col était… cendreuse, mais les caisses ont tenu.' },
      { cond: (c) => c.reputation <= 3, text: "Ah. Vous. (Il pousse ses caisses du pied.) Je n’ai plus rien, voyez-vous. Plus rien du tout." },
      { cond: (c) => c.reputation <= 6, text: "Vous payez d’avance, {l’ami|l’amie}. Ce n’est pas personnel. Enfin, si." },
      { cond: (c) => c.reputation >= 19, text: '{Le Rendu|La Rendue} dont tout Cendrefort parle, à mon étal ! Prenez, prenez, à ce prix-là je vous fais presque la charité.' },
      { cond: (c) => c.reputation >= 12, text: 'Ah, {mon client préféré|ma cliente préférée} ! On dit du bien de vous, au bourg. Ça se paie, le bien : en remises.' },
      { text: 'Toujours en vie ? Excellent pour les affaires.' },
    ],
    topics: [
      { id: 'col', label: 'Au-delà du col', text: 'Là-bas ? Il pleut, il neige, il fait soleil. Mais pas une cendre. C’est ici seulement. Votre vallée a un problème, {l’ami|l’amie}, et ce n’est pas la météo.' },
      { id: 'commerce', label: 'Vos marchandises', cond: (c) => c.hour >= 9 && c.hour < 19 && c.reputation > 3,
        text: 'Voyez, voyez ! Du sel pour le seuil, du suif pour la fenêtre, de quoi se recoudre le dedans, et un arc de chasse : son chasseur n’est pas redescendu de la forêt. Je reprends aussi ce que vous trouvez dehors… presque tout.',
        does: [{ shop: 'fennec' }] },
      { id: 'commerce_ferme', label: 'Vos marchandises', cond: (c) => (c.hour < 9 || c.hour >= 19) && c.reputation > 3,
        text: "À cette heure ? Mes caisses dorment à l’échoppe, et moi je ne sors pas la nuit. Demain, au jour." },
      { id: 'commerce_refus', label: 'Vos marchandises', cond: (c) => c.reputation <= 3,
        text: "Je n’ai plus rien. (Ses caisses sont pleines.) Plus rien pour vous." },
      { id: 'pleure', label: 'Des lettres, par le col ?', cond: (c) => c.background === 'sage' && c.questAt('qui_me_pleure', 'sage_lettre'),
        text: "Des lettres ? J’en porte toujours une ou deux, ça paie le sel. (Il fouille sa besace.) Celle-là court après l’un des sept du dauphin depuis l’automne. Adressée « au maître qui lit à l’envers ». Personne ici ne lit à l’envers. Vous, vous en avez la tête. Prenez-la, elle me porte malheur.",
        after: '(Il ne vous demande pas votre nom. Il ne veut pas le savoir.)',
        does: [{ give: 'lettre_miroir' }, { step: ['qui_me_pleure', 'sage_miroir'] }] },
      { id: 'fragment', label: 'L’éclat de bronze', cond: (c) => c.has('eclat_cloche'), text: 'Ça ? Je n’y toucherais pas. Les gobelins m’en ont proposé contre du sel. Ils disaient que c’est « un morceau qui chante plus ». Je n’ai pas voulu savoir.' },
    ],
    barks: [
      { cond: (c) => c.season === 'hiver', text: 'Le col sera fermé tout l’hiver. Me voilà votre voisin, hé hé.' },
      { cond: (c) => c.weather === 'cendres', text: 'Encore cette pluie grise. Mes étoffes ne s’en remettront pas.' },
      { text: 'Du sel, du suif, des chandelles ! Approchez !' },
      { cond: (c) => c.reputation >= 15, text: "Pour vous, {l’ami|l’amie}, le prix des vivants. Les autres paient le prix des morts." },
      { cond: (c) => c.night, text: 'Je ne voyage jamais de nuit ici. Jamais.' },
    ],
  },
};

// Échanges entre PNJ quand ils se croisent (l'impression que le village vit sans vous).
export const NPC_EXCHANGES = [
  { a: 'garin', b: 'ysabeau', lines: [['ysabeau', 'Tu me dois trois chopes, Garin.'], ['garin', 'Mets-les sur le compte de mon fils.'], ['ysabeau', '… Je les efface.']] },
  { a: 'hugues', b: 'bertil', lines: [['hugues', 'Combien, cette nuit ?'], ['bertil', 'Sept. Toujours sept.'], ['hugues', 'Tu dis ça tous les soirs.']] },
  { a: 'fennec', b: 'hugues', lines: [['fennec', 'Vous comptez aussi les colporteurs ?'], ['hugues', 'Seulement ceux qui restent.']] },
  { a: 'ysabeau', b: 'fennec', lines: [['ysabeau', 'Du sel, enfin ?'], ['fennec', 'Deux sachets. La route mange les caisses.']] },
  { a: 'aldegonde', b: 'hugues', lines: [['hugues', 'La flamme tient, Mère ?'], ['aldegonde', 'Elle tient. Faites votre ronde.']] },
];

// --- Inscriptions et écrits trouvés dans le monde ---------------------------------
// Position : un lieu nommé (shared/lieux.js) ; map : la carte où l'écrit se trouve (par défaut le monde ouvert).
export const LORE_OBJECTS = [
  { id: 'registre', kind: 'livre', ...at('registre'), title: 'Registre des sépultures', flag: 'lu_registre',
    text: '… Frère Odon, quatre-vingts ans, de vieillesse. — Couché.\nMarthe, lavandière, de la fièvre. — Couchée.\nMélis, fille de (un pâté d’encre couvre le nom), sept ans, de la fièvre. — Couchée.\n\n(La ligne suivante a été grattée au couteau. On devine un seul mot : « Rouverte ».)' },
  { id: 'rouleau_morts', kind: 'livre', ...at('lutrin'), title: 'Rouleau des morts, sur le lutrin', flag: 'lu_rouleau',
    text: "(Des peaux de parchemin cousues bout à bout. Chaque maison où le porteur s’est arrêté y a écrit son titre, ses morts, et la promesse de prier pour ceux des autres.)\n\nTitre de Saint-Germain : priez pour nos frères Gautier et Robert, de la peste. Nous prions pour les vôtres.\nTitre de Sainte-Marie : priez pour notre sœur Agnès, de la peste. Nous prions pour les vôtres.\nTitre de Saint-Lô : priez pour tous les nôtres. Nous ne savons plus leur nombre.\n\n(Tout en bas, d’une main jeune, sans titre de maison, l’encre encore noire :)\nPriez pour le frère qui est monté au Glas avec les gens du dauphin. Nous, nous disons son nom chaque soir, à complies. Nous ne cesserons pas." },
  { id: 'stele', kind: 'stele', ...at('stele_ruines'), title: 'Stèle à l’entrée des ruines', flag: 'lu_stele',
    text: 'ICI LA MÈRE-CLOCHE, FONDUE DES CENDRES DE NOS PÈRES.\nSONNÉE À L’ENDROIT, ELLE COUCHE LES MORTS.\nSONNÉE À REBOURS, ELLE LES APPELLE.\nQUE NUL NE LA SONNE À REBOURS.' },
  { id: 'chasseur', kind: 'note', ...at('carnet_chasseur'), title: 'Carnet de chasseur, détrempé', flag: 'lu_chasseur',
    text: 'Troisième jour. Le cerf que j’ai abattu hier s’est relevé pendant que je le dépeçais. Il est reparti vers le sud-ouest, à moitié vidé.\nLes loups n’ont plus rien à manger qui reste mort. Ils commencent à regarder vers le village.\nJe redescends demain. Si la cendre me laisse.' },
  { id: 'gobelin', kind: 'note', ...at('peau_gobelin'), title: 'Peau griffonnée', flag: 'lu_gobelin',
    text: '(Des dessins maladroits, au charbon.)\nMorceau qui chante = morts marchent.\nMorceau qui chante PAS = morts dorment.\nPrendre morceaux. Mettre sous nos morts.\nHumains gardent grosse cloche cassée. Humains pas comprendre.' },
  // Éclats d'Ossanne (FRAGMENTS_CLOCHE, shared/rules.js) : lus, ils passent dans le sac (eclat_cloche) ; rapportés à
  // Aldegonde, chacun ajoute une fiole de cendre (docs/narration/bible.md, section 4).
  // La crypte des ruines en cachera d'autres.
  { id: 'cloche_camp', kind: 'cloche', ...at('eclat_camp'), title: 'Éclat d’Ossanne', flag: 'cloche_camp',
    text: '(Sous un tas de peaux, au fond du camp, un morceau de bronze grand comme la main, poli à force d’être touché. Des doigts griffus y ont tracé le même signe, encore et encore.)\nIl est tiède. La cendre des morts y est restée prise, quand on a fondu la cloche.\nLe bronze ne chante plus. Il se souvient seulement d’avoir couché les morts.' },
  { id: 'cloche_ruines', kind: 'cloche', ...at('eclat_ruines'), title: 'Éclat d’Ossanne', flag: 'cloche_ruines',
    text: '(Enfoncé dans la terre noire, entre deux dalles, un éclat de bronze couvert de cendre. On y lit encore trois lettres d’une inscription : « …ERS ».)\nIl est tiède. Sous le vert-de-gris, quelque chose remue encore.\nÀ l’endroit, à rebours : la cloche n’a jamais su qu’un mot.' },
  { id: 'tombe_abbe', kind: 'tombe', ...at('tombe_abbe'), title: 'Tombe de l’abbé', flag: 'lu_tombe',
    text: 'DOM HÉLIER, ABBÉ DU GLAS.\nIL A FAIT FONDRE LA CLOCHE.\nPUISSE-T-ELLE LUI PARDONNER.\n\n(La dalle est fendue. Il n’y a rien dessous.)' },
  // --- La crypte du Glas (docs/niveaux/crypte.md, section 6). La révélation : la petite caisse (drapeau vu_caisse),
  // qui ouvre les sujets « après la crypte » des PNJ (bible, section 2). Le texte décrit, il ne relie rien.
  // give : objet remis à la première lecture.
  { id: 'petite_caisse', kind: 'caisse', map: 'crypte', ...at('caisse', 'crypte'), title: 'Une petite caisse', flag: 'vu_caisse',
    text: '(Dans un renfoncement, à l’écart des os des frères, une caisse de bois blanc. Petite. On la soulèverait d’une main.)\nSept clous la fermaient. Ils sont tordus vers l’extérieur : le couvercle a été soulevé de l’intérieur.\nDedans, pas d’os. Pas de cendre. Une coiffe de sœur, pliée en quatre, propre, comme on plie un linge qu’on va rendre.\nGravé au couvercle, d’une main appliquée : « MÉLIS ».\nEn dessous, d’une autre main, plus serrée, à la pointe du couteau : « rouverte par sa mère ».' },
  { id: 'cloche_crypte', kind: 'cloche', map: 'crypte', ...at('eclat_chapelle', 'crypte'), title: 'Éclat d’Ossanne', flag: 'cloche_crypte',
    text: '(Au fond de la chapelle basse, derrière la cloison, quelque chose luit sous l’eau noire. Vous y plongez le bras jusqu’à l’épaule.)\nUn éclat de bronze, lourd, courbe comme un morceau de ventre. L’eau autour est glacée. Lui est tiède.\nQuelqu’un l’a caché là, sous l’eau, comme on cache une chose qu’on ne peut ni garder ni jeter.' },
  { id: 'gisant_masse', kind: 'tombe', map: 'crypte', ...at('gisant_masse', 'crypte'), title: 'Gisant d’un frère', flag: 'eu_masse_frere', give: 'masse_frere',
    text: '(Un frère de pierre, couché, les mains croisées sur le manche d’une masse. Son visage a été poli par des générations de doigts.)\nLa masse, elle, n’est pas de pierre : une tête de fer, un manche de frêne que personne n’a laissé pourrir. On la lui avait mise entre les mains pour qu’il se défende, s’il se relevait. Il ne s’est pas relevé.\nVous dénouez ses doigts de pierre. Ils cèdent sans bruit.' },
];

// Objets porteurs d'histoire (description = indice). Les objets « lisibles » ouvrent un texte.
export const LORE_ITEMS = {
  carnet_anselme: { title: 'Carnet de Frère Anselme', flag: 'lu_carnet',
    text: 'Elle est montée au clocher à la septième nuit. J’ai cru qu’elle allait prier. Elle a pris la corde à rebours, comme on nous l’interdit depuis la fonte.\nUn coup. J’ai crié. Deux coups. J’ai couru. Au sixième, j’étais derrière elle. Elle avait les yeux de quelqu’un qui a déjà choisi.\nAu septième, la cloche s’est fendue, et la cendre de nos pères a commencé à tomber.\nJe l’entends encore vibrer. Elle ne s’arrêtera pas tant que l’enfant marchera.\nJe vais redescendre et' },
  demi_denier: { title: 'Moitié de denier', flag: 'lu_denier',
    text: "Un denier d’argent coupé en deux au ciseau, d’un coup net. Le bord coupé est poli, doux comme un galet, à force d’avoir été serré.\nAu revers, gratté à la pointe d’un couteau, la fin d’un mot : « …ENS ».\nLe début est sur l’autre moitié." },
  lettre_miroir: { title: "Lettre écrite à l’envers", flag: 'lu_miroir',
    text: "(L’écriture court de droite à gauche, chaque lettre retournée. Il faut la tenir au-dessus de l’eau d’un seau pour la lire.)\n\n« Maître, je fais comme vous m’avez appris : à l’envers, pour que les curieux s’y cassent les yeux. On dit que les gens du dauphin sont montés au nord, vers une cloche, et qu’il neige là-haut plus qu’ailleurs.\nJe dors peu. Je laisse la chandelle à la fenêtre, tournée vers le col, comme si cela servait à quelque chose. Je la rallumerai chaque soir, jusqu’à ce que vous me disiez d’arrêter.\nVous ne me l’avez pas dit. »\n\n(Pas de signature. Une goutte de cire, en bas, à la place.)" },
  meche_cousue: { title: 'Mèche cousue', flag: 'lu_meche',
    text: "Une mèche de cheveux châtains, nouée d’un fil rouge. Quelqu’un l’avait cousue dans la doublure de votre gambison, à petits points serrés, là où elle toucherait le cœur.\nLe fil n’a pas été coupé : on l’a cassé avec les dents.\nCe ne sont pas vos cheveux." },
  // Identifiant gardé (lettre_regent) : il est dans les sauvegardes (sac, fragments) ; seul le texte affiché dit « dauphin ».
  lettre_regent: { title: 'Lettre scellée du dauphin', flag: 'lu_lettre',
    text: "(Le cachet de cire rouge est brisé, et la neige a délavé l’encre.)\n\n« …descendre le bronze du Glas, tout entier, avant que les gens du roi d’Angleterre… »\n\nAu revers, d’une autre main : « …et l’enf… »\nLa suite est illisible." },
};

// Fragments sans objet ni lieu (reçus pendant une scène). {name} et {e} (« e » si le personnage est une femme)
// sont remplacés à l'affichage, d'après le personnage. trop : texte d'un Rendu en trop (drapeau rendu_en_trop).
// La page du registre est celle de la planche VIII du prologue (client/prologue.js), recopiée au bourg : même liste,
// même jour, mais comptée en Lunes (bible, section 3 : 1er décembre 1356 = 1er jour de la Lune du Glas, an 8).
export const LORE_NOTES = {
  registre_reveil: { title: 'Page du registre des sépultures',
    text: "Les noms sont écrits d’encres différentes, de mains différentes.\n\n… Six hommes du col, sans nom, trouvés sous la neige, le 1er jour de la Lune du Glas, an 8. — Inhumés.\n{name}, trouvé{e} sous la neige au col de Brumeval, le 1er jour de la Lune du Glas, an 8. — ~~Inhumé{e}~~\n\n(Le mot est barré d’un trait qui tremble. Au-dessus, de la même main : « Rouvert{e} ». Vous ne reconnaissez pas la date.)",
    trop: "Les noms sont écrits d’encres différentes, de mains différentes.\n\n… Six hommes du col, sans nom, trouvés sous la neige, le 1er jour de la Lune du Glas, an 8. — Inhumés.\nUn septième, au col de Brumeval, le même jour. — ~~Inhumé~~\n\n(Le mot est barré d’un trait qui tremble. Au-dessus : « Rouvert ». Plus bas, d’une autre main, serrés dans la marge, des noms qui n’ont pas de date. Le vôtre est parmi eux : {name}. À côté, personne n’a rien écrit.)" },
};

// Titre et texte d'un fragment (écrit du monde, objet lisible ou note de scène), adaptés au personnage.
export function fragmentOf(id, char) {
  const f = LORE_OBJECTS.find((x) => x.id === id) ?? LORE_ITEMS[id] ?? LORE_NOTES[id];
  if (!f) return null;
  const brut = f.trop && char?.flags?.rendu_en_trop ? f.trop : f.text;
  const text = accorder(brut, char).replace(/~~(.+?)~~/g, '$1');
  return { title: f.title, text };
}
