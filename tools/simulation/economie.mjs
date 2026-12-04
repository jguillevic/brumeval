// Calibrage des prix du lot 6c (usages de la cendre) : que dépenser soit un vrai dilemme face à la montée de niveau.
// Espérance des gains de cendre sur la tranche verticale (niveaux 1 à 3), avec les taux du lot 6a (shared/cendre.js) :
// cendre des monstres (moyenne de def.cendre), revente du butin (shared/commerce.js, sellPrice à la réputation de
// départ), récompenses des quêtes. Puis, pour chaque achat : sa part d'un niveau et le nombre de combats qu'il coûte.
// Usage : node tools/simulation/economie.mjs
const ROOT = new URL('../../', import.meta.url).href;
const { MONSTERS } = await import(ROOT + 'shared/monsters.js');
const { QUESTS } = await import(ROOT + 'shared/quests.js');
const { VALUE, sellPrice, REP_START } = await import(ROOT + 'shared/commerce.js');
const { coutNiveau } = await import(ROOT + 'shared/cendre.js');
const { MESSE, OFFRANDE, prixRachat } = await import(ROOT + 'shared/services.js');
const { COMMUNION } = await import(ROOT + 'shared/communion.js');
const { CENDRE_DEPART } = await import(ROOT + 'shared/rules.js').then((m) => ({ CENDRE_DEPART: m.buildCharacter({ name: 'T', species: 'humain', cls: 'guerrier', background: 'soldat', scores: { for: 15, dex: 13, con: 14, int: 8, sag: 10, cha: 12 }, bonus: { plus2: 'for', plus1: 'con' } }).cendre }));

const moy = ([a, b]) => (a + b) / 2;
// Espérance de cendre d'une prise : la cendre du mort et la revente de ce qu'il laisse (objets de quête exclus).
const parPrise = (type) => {
  const d = MONSTERS[type];
  const revente = d.drops.reduce((s, [id, ch, rule]) => s + (rule ? 0 : ch * (sellPrice(id, REP_START) ?? 0)), 0);
  return { cendre: moy(d.cendre), revente, total: moy(d.cendre) + revente };
};
const recompense = (id) => QUESTS[id]?.reward?.cendre ?? 0;

// La tranche, dans l'ordre où on la joue (shared/map.js, spawns ; docs/PILIERS.md).
const etapes = [
  { n: 1, nom: 'départ', cendre: CENDRE_DEPART },
  { n: 1, nom: 'deux loups isolés (lisière)', prises: [['loup', 2]] },
  { n: 1, nom: 'quête de Hugues', cendre: recompense('loups') },
  { n: 2, nom: 'meutes de 2 et 3 loups', prises: [['loup', 5]] },
  { n: 2, nom: 'premier camp gobelin (3)', prises: [['gobelin', 3]] },
  { n: 3, nom: 'second camp gobelin (4)', prises: [['gobelin', 4]] },
  { n: 3, nom: 'grande meute (4)', prises: [['loup', 4]] },
  { n: 3, nom: 'pendus du gibet (2)', prises: [['pendu', 2]] },
  { n: 3, nom: 'ruines : 3 squelettes, 3 Levés, la goule', prises: [['squelette', 3], ['zombie', 3], ['goule', 1]] },
  { n: 3, nom: 'quêtes : tablier, lettre, « Qui me pleure ? »', cendre: recompense('tablier') + recompense('lettre') + recompense('qui_me_pleure') },
];

let bourse = 0, niveau = 1;
const lignes = [];
for (const e of etapes) {
  // Avant une étape d'un niveau plus haut, on consacre à la Veille : il reste ce qu'on peut dépenser ailleurs.
  while (e.n > niveau && bourse >= coutNiveau(niveau)) {
    lignes.push([`(à la Veille, avant : ${Math.round(bourse)}) niveau ${niveau + 1}`, -coutNiveau(niveau), Math.round(bourse - coutNiveau(niveau))]);
    bourse -= coutNiveau(niveau); niveau++;
  }
  const g = e.cendre ?? e.prises.reduce((s, [t, k]) => s + k * parPrise(t).total, 0);
  bourse += g;
  lignes.push([e.nom, Math.round(g), Math.round(bourse)]);
}
console.log('Gains de cendre sur la tranche (espérance), en consacrant juste avant les étapes du niveau suivant :');
for (const [nom, g, b] of lignes) console.log(`  ${nom.padEnd(48)} ${g >= 0 ? '+' : '−'}${String(Math.abs(g)).padStart(4)}   bourse ${String(b).padStart(4)}`);

const n2 = coutNiveau(1), n3 = coutNiveau(2);
const loup = parPrise('loup').total, gob = parPrise('gobelin').total;
const achats = [
  ['sel', VALUE.sel], ['chandelle', VALUE.chandelle], ['pierre à aiguiser', VALUE.pierre_aiguiser], ['clochette', VALUE.clochette],
  ['pain bénit', VALUE.pain_benit], ['kit sel + chandelle + pierre', VALUE.sel + VALUE.chandelle + VALUE.pierre_aiguiser],
  ['offrande (−3 Communion)', OFFRANDE.prix], ['messe (−20 Communion)', MESSE.prix],
  ['rachat d’une dépouille de 300', prixRachat(300)], ['rachat d’une dépouille de 600', prixRachat(600)],
  ['bouclier +1', VALUE.bouclier_p1], ['hache +1', VALUE.hache_p1], ['chemise de mailles +1', VALUE.chemise_mailles_p1],
];
console.log(`\nPrix contre niveaux (niveau 2 : ${n2}, niveau 3 : ${n3}) et contre combats (loup ≈ ${Math.round(loup)}, gobelin ≈ ${Math.round(gob)}, revente comprise) :`);
for (const [nom, prix] of achats) {
  console.log(`  ${nom.padEnd(32)} ${String(prix).padStart(4)}   ${String(Math.round((100 * prix) / n2)).padStart(3)} % du niv. 2   ${String(Math.round((100 * prix) / n3)).padStart(3)} % du niv. 3   ≈ ${(prix / loup).toFixed(1)} loups`);
}
console.log(`\nUne mort coûte ${COMMUNION.mort} de Communion : la racheter par la messe coûte ${MESSE.prix / (MESSE.communion / COMMUNION.mort)} cendres, par l'offrande ${(OFFRANDE.prix * COMMUNION.mort) / OFFRANDE.communion}.`);
