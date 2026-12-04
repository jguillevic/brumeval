// « Qui me pleure ? » : la quête personnelle tirée de l'historique (shared/quests.js, sujets « pleure » de shared/lore.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter, BACKGROUNDS } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { QUESTS, journalOf } from '../shared/quests.js';
import { LORE_OBJECTS } from '../shared/lore.js';
import { accorder } from '../shared/grammaire.js';
import { Zone } from '../server/zone.js';
import { DAY } from '../shared/calendar.js';

const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();
const input = (background) => ({ name: 'Ysolde', species: 'humain', cls: 'guerrier', background,
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'trois' } });

function setup(background, extra = {}) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(5), startHour: 10, ...extra.zone });
  const msgs = [];
  const p = zone.addPlayer({ ...buildCharacter(input(background)), ...extra.char }, (m) => msgs.push(m));
  return { zone, msgs, p };
}
// Place le joueur contre un PNJ (même case, donc même espace : l'échoppe de Fennec est étroite) et lui parle.
function talk(zone, p, key, topic) {
  const n = zone.npcs.npcs.get(key);
  n.hidden = false; p.x = n.x; p.y = n.y;
  zone.npcs.talk(p, n.id, topic);
}
const last = (msgs, t) => msgs.filter((m) => m.t === t).at(-1);
const at = (zone, hour) => { zone.clock = Math.floor(zone.clock / DAY) * DAY + hour * 3600; };
const quest = (p) => p.char.quests?.qui_me_pleure;
const ending = (p) => journalOf(p.char).find((j) => j.id === 'qui_me_pleure');

test('à la fin du réveil, la quête s’ouvre sur la piste de l’historique', () => {
  const first = { acolyte: 'acolyte_heures', criminel: 'criminel_main', sage: 'sage_lettre', soldat: 'soldat_hugues' };
  assert.deepEqual(Object.keys(first).sort(), Object.keys(BACKGROUNDS).sort(), 'une piste par historique');
  for (const bg of Object.keys(BACKGROUNDS)) {
    const { zone, msgs, p } = setup(bg, { char: { prologue: true }, zone: { startHour: undefined } });
    zone.handle(p, { t: 'move', x: p.x, y: p.y }); // se relever
    for (let i = 0; i < 20; i++) zone.tick(0.1);
    for (const path of ['reveil', 'reveil.silence', 'reveil.silence.fiole', 'reveil.silence.fiole.refuser']) {
      zone.handle(p, { t: 'talk', id: 'n_aldegonde', topic: path });
    }
    assert.ok(p.char.flags.reveil_fini, bg);
    assert.deepEqual(quest(p), { s: first[bg], st: 'actif', n: 0, j: [first[bg]] }, bg);
    assert.ok(msgs.some((m) => m.t === 'log' && m.text === 'Nouvelle quête : Qui me pleure ?'), bg);
    assert.equal(ending(p).entries.length, 1);
  }
});

test('un historique inconnu n’ouvre pas de piste', () => {
  const { zone, p } = setup('soldat');
  p.char.background = 'inconnu';
  zone.quests.start(p, 'qui_me_pleure');
  assert.equal(quest(p), undefined);
});

test('chaque piste n’est proposée qu’à son historique', () => {
  const { zone, msgs, p } = setup('soldat');
  zone.quests.start(p, 'qui_me_pleure');
  for (const key of ['aldegonde', 'bertil', 'fennec']) {
    talk(zone, p, key);
    assert.ok(!last(msgs, 'dialogue').topics.some((t) => t.id === 'pleure'), key);
  }
  talk(zone, p, 'bertil', 'pleure'); // forcé : refusé
  assert.equal(p.char.inventory.demi_denier, undefined);
  talk(zone, p, 'hugues');
  assert.ok(last(msgs, 'dialogue').topics.some((t) => t.id === 'pleure'));
});

test('acolyte : Aldegonde, le rouleau des morts sur le lutrin, puis complies dans l’église', () => {
  const { zone, msgs, p } = setup('acolyte');
  zone.quests.start(p, 'qui_me_pleure');
  talk(zone, p, 'aldegonde', 'pleure');
  assert.match(last(msgs, 'dialogue').text, /rouleau des morts/);
  assert.equal(quest(p).s, 'acolyte_rouleau');
  // Le rouleau : un écrit du monde, posé dans l'église sur une case franchissable.
  const o = LORE_OBJECTS.find((x) => x.id === 'rouleau_morts');
  assert.ok(world.walkable(Math.floor(o.x), Math.floor(o.y)));
  p.x = o.x; p.y = o.y + 1;
  zone.handle(p, { t: 'read', id: 'rouleau_morts' });
  zone.tick(0.1);
  assert.match(last(msgs, 'reading').text, /à complies/);
  assert.ok(p.char.flags.lu_rouleau);
  zone.quests.tick(1);
  assert.equal(quest(p).s, 'acolyte_complies');
  // Hors de l'heure de complies, rien ; à complies, dans l'église, la flamme se couche vers le col.
  at(zone, 23);
  p.x = 49.5; p.y = 45.5;
  zone.quests.tick(1);
  assert.equal(quest(p).st, 'actif');
  at(zone, 20.5);
  const cendre = p.char.cendre;
  zone.quests.tick(1);
  assert.equal(quest(p).st, 'fini');
  assert.equal(p.char.cendre, cendre + 100);
  assert.equal(ending(p).entries.at(-1), accorder(QUESTS.qui_me_pleure.endBy.acolyte, p.char));
  assert.deepEqual(quest(p).j, ['acolyte_heures', 'acolyte_rouleau', 'acolyte_complies']);
});

test('criminel : Bertil ouvre la main fermée, la moitié de denier, puis Ysabeau', () => {
  const { zone, msgs, p } = setup('criminel');
  zone.quests.start(p, 'qui_me_pleure');
  talk(zone, p, 'ysabeau');
  assert.ok(!last(msgs, 'dialogue').topics.some((t) => t.id === 'pleure'), 'pas avant la pièce');
  talk(zone, p, 'bertil', 'pleure');
  assert.equal(p.char.inventory.demi_denier, 1);
  assert.equal(quest(p).s, 'criminel_denier');
  zone.handle(p, { t: 'readItem', item: 'demi_denier' });
  assert.match(last(msgs, 'reading').text, /…ENS/);
  zone.quests.tick(1);
  assert.equal(quest(p).s, 'criminel_ysabeau');
  talk(zone, p, 'ysabeau', 'pleure');
  assert.equal(quest(p).st, 'fini');
  assert.equal(p.char.inventory.demi_denier, 1, 'la pièce reste au Rendu');
  assert.equal(ending(p).entries.at(-1), accorder(QUESTS.qui_me_pleure.endBy.criminel, p.char));
  assert.equal(ending(p).entries.length, 4, 'trois étapes + la fin');
});

test('sage : la lettre en miroir de Fennec, puis la porte nord, la nuit', () => {
  const { zone, msgs, p } = setup('sage');
  zone.quests.start(p, 'qui_me_pleure');
  talk(zone, p, 'fennec', 'pleure');
  assert.equal(p.char.inventory.lettre_miroir, 1);
  zone.handle(p, { t: 'readItem', item: 'lettre_miroir' });
  assert.match(last(msgs, 'reading').text, /tournée vers le col/);
  zone.quests.tick(1);
  assert.equal(quest(p).s, 'sage_col');
  p.x = 64.5; p.y = 40.5;
  zone.quests.tick(1);
  assert.equal(quest(p).st, 'actif', 'le jour, on ne voit rien');
  at(zone, 23);
  assert.equal(zone.calendar().period, 'nuit');
  zone.quests.tick(1);
  assert.equal(quest(p).st, 'fini');
  assert.match(msgs.filter((m) => m.t === 'log' && m.kind === 'story').at(-1).text, /une lueur/);
  assert.equal(ending(p).entries.at(-1), accorder(QUESTS.qui_me_pleure.endBy.sage, p.char));
});

test('soldat : Hugues, les gambisons sous l’appentis de Bertil, puis Garin', () => {
  const { zone, msgs, p } = setup('soldat');
  zone.quests.start(p, 'qui_me_pleure');
  talk(zone, p, 'garin');
  assert.ok(!last(msgs, 'dialogue').topics.some((t) => t.id === 'pleure'), 'pas avant la mèche');
  talk(zone, p, 'hugues', 'pleure');
  assert.equal(quest(p).s, 'soldat_appentis');
  p.x = 58.5; p.y = 48.5;
  zone.quests.tick(1);
  assert.equal(p.char.inventory.meche_cousue, 1);
  zone.quests.tick(1);
  assert.equal(quest(p).s, 'soldat_garin');
  talk(zone, p, 'garin', 'pleure');
  assert.equal(quest(p).st, 'fini');
  assert.equal(ending(p).entries.at(-1), accorder(QUESTS.qui_me_pleure.endBy.soldat, p.char));
});
