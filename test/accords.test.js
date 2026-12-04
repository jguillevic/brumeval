// Accords au féminin : accorder() (shared/grammaire.js) et la garantie qu'aucun texte affiché ne garde de marque.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter, CONDITIONS } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { accorder, genreDe } from '../shared/grammaire.js';
import * as lore from '../shared/lore.js';
import * as quests from '../shared/quests.js';
import * as villageois from '../shared/villageois.js';
import * as communion from '../shared/communion.js';
import * as commerce from '../shared/commerce.js';
import { Zone } from '../server/zone.js';

const base = { name: 'Ysolde', species: 'humain', cls: 'clerc', background: 'acolyte',
  scores: { for: 13, dex: 10, con: 14, int: 8, sag: 15, cha: 12 }, bonus: { mode: 'deux', plus2: 'sag', plus1: 'cha' } };
const elle = buildCharacter({ ...base, portrait: 'humaine_pretresse' });
const lui = buildCharacter({ ...base, name: 'Aymeric', portrait: 'humain_pretre' });

test('genreDe : le portrait choisi décide ; à défaut, masculin ; une lettre est acceptée telle quelle', () => {
  assert.equal(genreDe(elle), 'f');
  assert.equal(genreDe(lui), 'm');
  assert.equal(genreDe('f'), 'f');
  assert.equal(genreDe(null), 'm');
});

test('accorder : {e}, {masc|fém}, formes à apostrophe et majuscules', () => {
  assert.equal(accorder('Vous êtes mort{e}.', elle), 'Vous êtes morte.');
  assert.equal(accorder('Vous êtes mort{e}.', lui), 'Vous êtes mort.');
  assert.equal(accorder('Ah, notre {héros|héroïne} !', elle), 'Ah, notre héroïne !');
  assert.equal(accorder('Ah, notre {héros|héroïne} !', lui), 'Ah, notre héros !');
  assert.equal(accorder('{Le voilà|La voilà} !', elle), 'La voilà !');
  assert.equal(accorder("Salut, {l’ami|l’amie}.", elle), "Salut, l’amie.");
  assert.equal(accorder('{Rendu|Rendue}, {il|elle} revient.', 'f'), 'Rendue, elle revient.');
  assert.equal(accorder('Je suis {revenu|revenue} et {mort{e}|x}', 'm').includes('{'), true); // pas d'imbrication : laissé tel quel
});

test('accorder : {name}, texte sans marque et valeurs non textuelles', () => {
  assert.equal(accorder('Que la Veille vous garde, {name}.', elle), 'Que la Veille vous garde, Ysolde.');
  assert.equal(accorder('Rien à accorder.', elle), 'Rien à accorder.');
  assert.equal(accorder(undefined, elle), undefined);
  assert.equal(accorder('Un lot { de braces }.', elle), 'Un lot { de braces }.');
});

// Toutes les chaînes d'un module de données (les fonctions de condition sont ignorées).
function chaines(v, out = [], vu = new Set()) {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object' && !vu.has(v)) { vu.add(v); for (const x of Object.values(v)) chaines(x, out, vu); }
  return out;
}

test('aucun texte du jeu ne garde de marque non résolue, au masculin comme au féminin', () => {
  const sources = { lore, quests: { QUESTS: quests.QUESTS, TRIGGERS: quests.TRIGGERS }, villageois, communion, commerce, CONDITIONS };
  let marques = 0;
  for (const [nom, mod] of Object.entries(sources)) {
    for (const t of chaines(mod)) {
      for (const perso of [elle, lui]) {
        const s = accorder(t.replaceAll('{deaths}', '3').replaceAll('{rachat}', '40 cendres'), perso).replace(/~~/g, '');
        assert.doesNotMatch(s, /\{[^{}]*\}/, `marque non résolue (${nom}) : ${t.slice(0, 80)}`);
      }
      if (/\{(e|[^{}]*\|[^{}]*)\}/.test(t)) marques++;
    }
  }
  assert.ok(marques >= 30, `les marques posées dans les textes (${marques})`);
});

test('le journal des quêtes s’accorde au personnage', () => {
  const j = (c) => quests.journalOf({ ...c, quests: { les_six: { s: 'suivre', st: 'actif', n: 0, j: ['suivre'] } } })[0].entries[0];
  assert.match(j(elle), /Je me suis relevée du septième/);
  assert.match(j(lui), /Je me suis relevé du septième/);
});

const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
function joue(char) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3) });
  const msgs = [];
  const p = zone.addPlayer(char, (m) => msgs.push(m));
  return { zone, msgs, p };
}

test('dialogue, réplique et message du serveur : chaque joueur reçoit son propre accord', () => {
  const { zone, msgs, p } = joue({ ...elle, flags: { reveil_fini: true }, met: { aldegonde: true }, deaths: 2 });
  const aldegonde = [...zone.npcs.npcs.values()].find((n) => n.key === 'aldegonde');
  zone.npcs.talk(p, aldegonde.id, null, true);
  const d = msgs.filter((m) => m.t === 'dialogue').at(-1);
  assert.match(d.text, /La cendre vous a rendue 2 fois/);
  zone.log(p, 'Vous êtes mort{e}.', 'bad');
  assert.equal(msgs.filter((m) => m.t === 'log').at(-1).text, 'Vous êtes morte.');

  // Un invité masculin dans la même zone ne reçoit pas l'accord féminin.
  const msgsLui = [];
  const q = zone.addPlayer({ ...lui, flags: { reveil_fini: true }, met: { aldegonde: true }, deaths: 2 }, (m) => msgsLui.push(m));
  zone.npcs.talk(q, aldegonde.id, null, true);
  assert.match(msgsLui.filter((m) => m.t === 'dialogue').at(-1).text, /La cendre vous a rendu 2 fois/);
});
