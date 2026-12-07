// Le récit de la tranche (lot 7c) : docs/narration/bible.md, sections 2 à 8 et corrections de la section 10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { NPCS, LORE_OBJECTS, LORE_ITEMS, LORE_NOTES, fragmentOf } from '../shared/lore.js';
import { QUESTS, TRIGGERS, journalOf } from '../shared/quests.js';
import { RUMEURS, SUJETS, CAUSERIES, SALUTS, SAISONS, PAR_TYPE, PAR_REPUTATION } from '../shared/villageois.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Ysolde', species: 'humain', cls: 'clerc', background: 'acolyte', portrait: 'humaine_pretresse',
  scores: { for: 13, dex: 10, con: 14, int: 8, sag: 15, cha: 12 }, bonus: { mode: 'deux', plus2: 'sag', plus1: 'cha' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const last = (msgs, t) => msgs.filter((m) => m.t === t).at(-1);

// Un nouveau Rendu dans la zone : couché, relevé, puis la scène du réveil jusqu'à la fiole refusée.
function reveiller(zone, name) {
  const msgs = [];
  const p = zone.addPlayer({ ...buildCharacter({ ...input, name }), prologue: true }, (m) => msgs.push(m));
  zone.handle(p, { t: 'move', x: p.x, y: p.y });
  for (let i = 0; i < 20; i++) zone.tick(0.1);
  return { p, msgs };
}
const say = (zone, p, topic) => zone.handle(p, { t: 'talk', id: 'n_aldegonde', topic });

// --- 2. Les Rendus en trop ------------------------------------------------------------------------
test('les sept premiers Rendus d’une partie sont les sept du dauphin ; le huitième est en trop', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const rendus = [];
  for (let i = 1; i <= 8; i++) rendus.push(reveiller(zone, `R${i}`));
  assert.ok(rendus.slice(0, 7).every(({ p }) => !p.char.flags.rendu_en_trop));
  const { p, msgs } = rendus[7];
  assert.ok(p.char.flags.rendu_en_trop);
  say(zone, p, 'reveil.autres');
  const d = last(msgs, 'dialogue');
  assert.match(d.text, /On n’en avait descendu que sept, pourtant\./);
  assert.doesNotMatch(d.text, /Vous, vous êtes resté/);
  say(zone, p, 'reveil.autres.silence');
  assert.match(last(msgs, 'dialogue').after, /plus qu’on n’en a cousu/);
  say(zone, p, 'reveil.autres.silence.fiole');
  say(zone, p, 'reveil.autres.silence.fiole.refuser');
  const c = p.char;
  assert.ok(c.flags.reveil_fini);
  assert.equal(c.inventory.lettre_regent, undefined, 'la lettre est un objet commun : il ne la reçoit pas');
  assert.ok(c.notes.includes('lettre_regent'), 'mais il l’a lue');
  assert.equal(c.quests.lettre.s, 'entendre');
  assert.equal(c.quests.les_six.s, 'suivre_trop');
  assert.match(journalOf(c).find((q) => q.id === 'les_six').entries[0], /que sept, pourtant/);
  assert.match(fragmentOf('registre_reveil', c).text, /noms qui n’ont pas de date/);
  // La lettre se raconte quand même à Garin.
  const garin = zone.npcs.npcs.get('garin');
  garin.hidden = false; p.x = garin.x + 0.5; p.y = garin.y;
  zone.npcs.talk(p, 'n_garin', 'lettre');
  assert.equal(c.quests.lettre.st, 'fini');
  // Hugues et Bertil ne savent plus où le mettre.
  const hugues = zone.npcs.npcs.get('hugues');
  hugues.hidden = false; p.x = hugues.x + 0.5; p.y = hugues.y;
  zone.npcs.talk(p, 'n_hugues');
  assert.match(last(msgs, 'dialogue').text, /plus de place dans la marge/);
  const bertil = zone.npcs.npcs.get('bertil');
  bertil.hidden = false; p.x = bertil.x + 0.5; p.y = bertil.y;
  zone.npcs.talk(p, 'n_bertil');
  assert.match(last(msgs, 'dialogue').text, /Je t’ai pas couchée, toi/);
});

test('le compte des Rendus survit à la sauvegarde du monde, et ne double pas à la reconnexion', () => {
  let saved = null;
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3), onSaveWorld: (w) => { saved = w; } });
  const char = { ...buildCharacter(input), prologue: true };
  zone.removePlayer(zone.addPlayer(char, () => {}));
  zone.addPlayer(char, () => {}); // revenu avant de s'être relevé
  zone.saveAll();
  assert.equal(saved.rendus, 1);
  const suite = new Zone('t', world, { onSave: () => {}, rng: rng(3), world: { ...saved, rendus: 7 } });
  const { p } = reveiller(suite, 'Huitième');
  assert.ok(p.char.flags.rendu_en_trop);
});

test('en solo, le premier Rendu est le septième linceul, avec sa lettre', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const { p, msgs } = reveiller(zone, 'Seul');
  say(zone, p, 'reveil.autres');
  assert.match(last(msgs, 'dialogue').text, /Vous, vous êtes restée./);
  say(zone, p, 'reveil.autres.silence'); say(zone, p, 'reveil.autres.silence.fiole'); say(zone, p, 'reveil.autres.silence.fiole.boire');
  assert.match(last(msgs, 'dialogue').text, /Je ne sais pas qui vous pleure\. Mais quelqu’un vous pleure\./);
  assert.equal(p.char.inventory.lettre_regent, 1);
  assert.equal(p.char.quests.lettre.s, 'montrer');
});

// --- 3. Les pas des six ---------------------------------------------------------------------------
test('« Les pas des six » : les ruines, le Frère sans visage, puis le carnet, et la fin ouvre vers la crypte', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const { p } = reveiller(zone, 'Pas');
  say(zone, p, 'reveil.silence'); say(zone, p, 'reveil.silence.fiole'); say(zone, p, 'reveil.silence.fiole.refuser');
  const c = p.char;
  c.quests.les_six = { s: 'ruines', st: 'actif', n: 0, j: ['suivre', 'ruines'] };
  zone.quests.apply(p, [{ give: 'carnet_anselme' }]);
  zone.quests.check(p);
  assert.equal(c.quests.les_six.s, 'anselme');
  zone.handle(p, { t: 'read', id: 'carnet_anselme' });
  for (let i = 0; i < 5 && !c.flags.lu_carnet; i++) zone.tick(0.1);
  if (!c.flags.lu_carnet) zone.quests.apply(p, [{ flag: 'lu_carnet' }]); // lecture depuis le sac (selon le client)
  zone.quests.check(p);
  assert.equal(c.quests.les_six.st, 'fini');
  const entries = journalOf(c).find((q) => q.id === 'les_six').entries;
  assert.match(entries.at(-1), /crypte/);
  assert.match(entries.at(-1), /Je vais redescendre et/);
  assert.ok(QUESTS.les_six.steps.anselme.done.flag === 'lu_carnet');
});

// --- 1. L'ordre de révélation ---------------------------------------------------------------------
// Contexte d'un personnage qui a tout vu du bourg et du camp, sauf la crypte (et donc sans le carnet d'Anselme).
const APRES_CRYPTE = ['vu_caisse', 'eu_gambison', 'chapitre_ii']; // posés dans la crypte du Glas, ou au retour
const AVANT_CRYPTE = (flags = {}) => ({
  night: false, period: 'jour', hour: 12, season: 'hiver', weather: 'clair', hpLow: false, deaths: 1, level: 3, cls: 'clerc',
  background: 'acolyte', prologue: false, communion: 4, reputation: 20, known: true,
  has: () => true, flag: (f) => (f in flags ? flags[f] : !['lu_carnet', 'rendu_en_trop', ...APRES_CRYPTE].includes(f)),
  quest: () => 'actif', active: () => true, questAt: () => true, done: () => true,
});
function textesVisibles(ctx) {
  const out = [];
  const walk = (nodes, who) => {
    for (const n of nodes ?? []) {
      if (n.cond && !n.cond(ctx)) continue;
      out.push({ who, id: n.id, label: n.label ?? '', text: `${n.text ?? ''} ${n.after ?? ''}` });
      walk(n.replies, who);
    }
  };
  for (const [key, def] of Object.entries(NPCS)) {
    walk(def.topics, key);
    for (const g of [...def.greet, ...def.barks]) if (!g.cond || g.cond(ctx)) out.push({ who: key, id: 'salut', text: g.text });
  }
  for (const o of LORE_OBJECTS) out.push({ who: 'ecrit', id: o.id, text: o.text });
  for (const t of [...RUMEURS, ...SUJETS.glas, ...SUJETS.nouvelles]) out.push({ who: 'bourg', id: 'rumeur', text: t });
  return out;
}

test('avant la crypte, aucun texte ne relie Mélis à sa mère, ni la mère au rite à rebours', () => {
  for (const { who, id, text } of textesVisibles(AVANT_CRYPTE())) {
    const t = text.replace(/\s+/g, ' ');
    assert.doesNotMatch(t, /fille de (Sœur|la Mère|Mère)? ?Aldegonde|fille de la Mère/, `${who}.${id}`);
    if (who === 'melis') {
      assert.doesNotMatch(t, /rebours|à l’envers/, `Mélis ne dit pas « à rebours » : ${id}`);
      assert.doesNotMatch(t, /lumière|flamme|sonn/, `Mélis ne relie pas sa mère à la flamme ni à la cloche : ${id}`);
    }
  }
  const registre = LORE_OBJECTS.find((o) => o.id === 'registre').text;
  assert.match(registre, /Mélis/);
  assert.doesNotMatch(registre, /Aldegonde/, 'le registre ne nomme pas la mère');
  assert.match(registre, /grattée/);
});

test('la petite du puits : la voir ouvre « La petite du puits », son nom seulement quand elle le donne', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3), startHour: 12 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const melis = zone.npcs.npcs.get('melis');
  p.x = melis.x + 1; p.y = melis.y;
  zone.tick(0.1);
  const c = p.char;
  assert.ok(c.flags.vu_petite && !c.flags.vu_melis);
  zone.npcs.talk(p, 'n_melis');
  let topics = last(msgs, 'dialogue').topics.map((t) => t.id);
  assert.ok(!topics.includes('maman'), '« Ta maman » attend');
  zone.npcs.talk(p, 'n_melis', 'nom');
  assert.ok(c.flags.vu_melis, 'elle a donné son nom');
  zone.npcs.talk(p, 'n_melis');
  assert.ok(!last(msgs, 'dialogue').topics.some((t) => t.id === 'maman'), 'un nom ne suffit pas');
  zone.npcs.talk(p, 'n_melis', 'comptine');
  zone.npcs.talk(p, 'n_melis');
  topics = last(msgs, 'dialogue').topics.map((t) => t.id);
  assert.ok(topics.includes('maman'), 'après plusieurs rencontres');
  zone.npcs.talk(p, 'n_melis', 'maman');
  assert.match(last(msgs, 'dialogue').text, /Maman compte\. Elle a pas fini\./);
  // Avec le carnet d'Anselme, le sujet s'ouvre d'emblée.
  const maman = NPCS.melis.topics.find((t) => t.id === 'maman');
  assert.ok(maman.cond(AVANT_CRYPTE({ lu_carnet: true, vu_melis: false, melis_comptine: false })));
  assert.ok(!maman.cond(AVANT_CRYPTE({ vu_melis: false, melis_comptine: false })));
});

test('Ysabeau élude, Bertil seul se souvient', () => {
  const ctx = AVANT_CRYPTE();
  const sujet = (who, id) => NPCS[who].topics.find((t) => t.id === id && (!t.cond || t.cond(ctx)));
  assert.match(sujet('ysabeau', 'melis').text, /La Mère n’a pas d’enfant\. Plus maintenant\./);
  assert.match(sujet('bertil', 'melis').text, /Je l’ai couchée moi-même/);
  for (const who of ['garin', 'hugues', 'ysabeau', 'aldegonde']) {
    assert.doesNotMatch(sujet(who, 'melis').text, /couchée|morte|la septième nuit/i, `${who} ne se souvient pas de sa mort`);
  }
  const petite = AVANT_CRYPTE({ vu_melis: false });
  for (const who of ['aldegonde', 'garin', 'hugues', 'ysabeau', 'bertil']) {
    const ids = NPCS[who].topics.filter((t) => !t.cond || t.cond(petite)).map((t) => t.id);
    assert.ok(ids.includes('petite') && !ids.includes('melis'), `${who} : « La petite du puits » avant le nom`);
  }
});

// --- 4. Aubin -------------------------------------------------------------------------------------
test('Aubin est un présage : il emmène ceux qui restent couchés, la Veille seule fait revenir', () => {
  const qui = NPCS.aubin.topics.find((t) => t.id === 'qui');
  assert.match(qui.text, /Celui qui emmène ceux qui restent couchés/);
  assert.doesNotMatch(qui.text, /ramène/);
  const monter = NPCS.aubin.topics.find((t) => t.id === 'monter').does[0].die;
  assert.match(monter, /sous la flamme/);
  assert.match(monter, /repartie sans vous/);
  assert.doesNotMatch(monter, /vous ramène/);
});

// --- 5. Faits de monde ----------------------------------------------------------------------------
test('faits de monde : pas d’enfant vivant, pas de traces, col fermé l’hiver, le mot « Glas »', () => {
  const bourg = [...RUMEURS, ...SUJETS.nouvelles, ...SUJETS.glas, ...SUJETS.col.hiver, ...Object.values(SALUTS).flat(),
    ...Object.values(SAISONS).flat(), ...Object.values(PAR_TYPE).flat(), ...Object.values(PAR_REPUTATION).flat(),
    ...CAUSERIES.flatMap((x) => x.lines)];
  for (const t of bourg) {
    assert.doesNotMatch(t, /\b(mon|ma|mes) (fils|fille|enfants?|petits?)\b/i, `aucun villageois n’a d’enfant : ${t}`);
    assert.doesNotMatch(t, /traces de pas près du puits/, t);
    assert.doesNotMatch(t, /Dernier Glas|avant le Glas|nuit du Glas/, `le bourg ne dit pas le mot : ${t}`);
  }
  assert.ok(RUMEURS.some((r) => /margelle/.test(r) && /petite main/.test(r)));
  assert.ok(SUJETS.col.hiver.every((t) => !/col est ouvert/.test(t)), 'l’hiver, le col est fermé');
  assert.ok(SUJETS.glas.some((t) => /Ysabeau/.test(t) && /enseigne/.test(t)));
  assert.match(NPCS.ysabeau.topics.find((t) => t.id === 'auberge').text, /enseigne/);
  const margelle = TRIGGERS.find((t) => t.id === 'margelle');
  assert.ok(margelle.cond({ night: true }) && !margelle.cond({ night: false }), 'la main sur la margelle, la nuit');
  assert.match(margelle.does[0].log, /petite main/);
});

// --- 6. Calendrier --------------------------------------------------------------------------------
test('le registre du réveil et la planche VIII : décembre 1356, 1er jour de la Lune du Glas, an 8, même liste', () => {
  const page = fragmentOf('registre_reveil', buildCharacter(input)).text;
  assert.match(page, /Six hommes du col, sans nom/);
  assert.equal((page.match(/1er jour de la Lune du Glas, an 8/g) ?? []).length, 2, 'les six et le joueur, le même jour');
  assert.doesNotMatch(page, /Brumes/);
  const prologue = readFileSync(new URL('../client/prologue.js', import.meta.url), 'utf8');
  assert.match(prologue, /row\('Six hommes du col, sans nom', 'le Ier jour de décembre', 'Inhumés'/);
  assert.match(prologue, /r-moi.*le Ier jour de décembre/);
  assert.doesNotMatch(prologue, /XXVIIIe jour d’octobre/);
  assert.match(prologue, /an de grâce MCCCLVI/);
});

// --- 7 et 8. Le dauphin, les finitions ------------------------------------------------------------
test('« le dauphin », jamais « le régent », dans le texte affiché', () => {
  for (const f of ['shared/lore.js', 'shared/quests.js', 'shared/rules.js', 'client/prologue.js', 'server/zone.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /régent/i, f);
  }
  assert.equal(LORE_ITEMS.lettre_regent.title, 'Lettre scellée du dauphin');
  assert.equal(QUESTS.lettre.title, 'La lettre du dauphin');
});

test('finitions : apostrophes courbes, carton final vouvoyé et attribué, pas de porte du sud-ouest', () => {
  const textes = [];
  const seen = new Set();
  const walk = (o) => {
    if (typeof o === 'string') textes.push(o);
    else if (o && typeof o === 'object' && !seen.has(o)) { seen.add(o); for (const v of Object.values(o)) walk(v); }
  };
  walk([NPCS, LORE_OBJECTS, LORE_ITEMS, LORE_NOTES, QUESTS, TRIGGERS, RUMEURS, SUJETS, CAUSERIES, SALUTS, SAISONS, PAR_TYPE, PAR_REPUTATION]);
  for (const t of textes) {
    assert.doesNotMatch(t, /\p{L}'\p{L}/u, `apostrophe droite : ${t.slice(0, 80)}`);
    assert.doesNotMatch(t, /porte du sud-ouest/, t);
    assert.doesNotMatch(t, /\bhéros\b|\bXP\b/, t);
  }
  const prologue = readFileSync(new URL('../client/prologue.js', import.meta.url), 'utf8');
  assert.match(prologue, /« Je ne sais pas qui vous pleure\. Mais quelqu’un vous pleure\. »', 'Mère Aldegonde/);
  assert.doesNotMatch(prologue, /qui te pleure/);
  const lore = readFileSync(new URL('../shared/lore.js', import.meta.url), 'utf8');
  assert.doesNotMatch(lore, /SPOILER/);
  assert.match(lore, /docs\/narration\/bible\.md/);
});

// --- La crypte du Glas (lot 9, étape 3) : l'entrée lisible, la révélation, le retour et le chapitre II ----------------
test('« Les pas des six » mène au mausolée des abbés, derrière la stèle, et deux PNJ en parlent après le carnet', () => {
  const fin = QUESTS.les_six.end;
  assert.match(fin, /stèle/);
  assert.match(fin, /mausolée/);
  assert.match(fin, /cimetière des abbés/);
  assert.doesNotMatch(fin, /Sous les dalles de l’abbaye/);
  const indices = AVANT_CRYPTE({ lu_carnet: true });
  const sujet = (who, id, ctx) => NPCS[who].topics.find((t) => t.id === id && (!t.cond || t.cond(ctx)));
  assert.match(sujet('bertil', 'mausolee', indices).text, /Derrière la stèle/);
  assert.match(sujet('hugues', 'traces', indices).text, /cimetière des abbés/);
  assert.ok(!sujet('bertil', 'mausolee', AVANT_CRYPTE()), 'pas d’indice avant le carnet');
  assert.ok(!sujet('hugues', 'traces', AVANT_CRYPTE({ lu_carnet: true, vu_caisse: true })), 'ni après la crypte');
  // Le tabou : au bourg, on ne dit pas le mot.
  for (const t of [sujet('bertil', 'mausolee', indices), sujet('hugues', 'traces', indices)]) assert.doesNotMatch(`${t.text} ${t.after}`, /Glas/);
});

test('Hugues : « Six gambisons. Il en manque un : celui du sergent. »', () => {
  const pleure = NPCS.hugues.topics.find((t) => t.id === 'pleure');
  assert.match(pleure.text, /Six gambisons\. Il en manque un : celui du sergent\./);
  assert.doesNotMatch(pleure.text, /Sept gambisons/);
  assert.match(pleure.after, /le seul raccommodé/);
  assert.match(TRIGGERS.find((t) => t.id === 'pleure_appentis').does[0].log, /six gambisons/);
});

test('après la crypte : les PNJ admettent à demi-mot, Aldegonde ne nie plus et ouvre le chapitre II', () => {
  const apres = AVANT_CRYPTE({ vu_caisse: true, eu_gambison: true, chapitre_ii: false });
  const ids = (who, ctx) => NPCS[who].topics.filter((t) => !t.cond || t.cond(ctx)).map((t) => t.id);
  for (const [who, id] of [['bertil', 'caisse'], ['garin', 'crypte'], ['ysabeau', 'coiffe'], ['hugues', 'gambison'], ['aldegonde', 'retour']]) {
    assert.ok(ids(who, apres).includes(id), `${who}.${id} après la crypte`);
    assert.ok(!ids(who, AVANT_CRYPTE()).includes(id), `${who}.${id} pas avant`);
  }
  const melis = NPCS.aldegonde.topics.filter((t) => t.id === 'melis' && t.cond(apres));
  assert.equal(melis.length, 1);
  assert.doesNotMatch(melis[0].text, /Je ne connais pas/, 'elle ne nie plus');
  // Les trois secrets restent cachés (bible, section 1) : ni le père, ni la chute.
  for (const { text } of textesVisibles(apres)) assert.doesNotMatch(text, /Hélier.{0,40}(père|fille)|tombée du clocher/, text);

  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const { p, msgs } = reveiller(zone, 'Retour');
  say(zone, p, 'reveil.silence'); say(zone, p, 'reveil.silence.fiole'); say(zone, p, 'reveil.silence.fiole.refuser');
  const c = p.char;
  const parler = (topic) => zone.npcs.talk(p, 'n_aldegonde', topic, true); // de retour à la Veille
  zone.quests.apply(p, [{ flag: 'vu_caisse' }]);
  parler('caisse');
  assert.match(last(msgs, 'dialogue').text, /Vous êtes remontée avant le bout/);
  assert.ok(!c.flags.chapitre_ii, 'les six d’abord');
  zone.quests.apply(p, [{ flag: 'eu_gambison' }]);
  parler('retour');
  parler('retour.caisse');
  assert.match(last(msgs, 'dialogue').text, /Vous avez vu la caisse\. Alors vous savez ce qu’une mère peut faire avec une corde\./);
  assert.deepEqual(last(msgs, 'chapter'), { t: 'chapter', n: 'II', title: 'Rouverte' });
  assert.equal(c.chapter, 'II');
  assert.ok(c.flags.chapitre_ii);
  parler();
  assert.ok(!last(msgs, 'dialogue').topics.some((t) => t.id === 'retour'), 'une seule fois');
});
