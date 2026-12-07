// Montée de niveau façon Baldur's Gate (shared/niveaux.js, message « levelUp » de server/zone.js) :
// choix en attente, validation côté serveur, refus des choix illégaux, effet réel des sous-classes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABILITY_DEFS, XP_TABLE, buildCharacter, mod } from '../shared/rules.js';
import { levelSummary, pendingCount, pendingLevel } from '../shared/niveaux.js';
import { coutNiveau } from '../shared/cendre.js';
import { buildWorld } from '../shared/map.js';
import { validateImport } from '../shared/online.js';
import { Zone } from '../server/zone.js';

const INPUTS = {
  guerrier: { name: 'Aldric', species: 'humain', cls: 'guerrier', background: 'soldat',
    scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } },
  magicien: { name: 'Ysolde', species: 'elfe', cls: 'magicien', background: 'sage',
    scores: { for: 8, dex: 14, con: 13, int: 15, sag: 12, cha: 10 }, bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } },
  clerc: { name: 'Bertrand', species: 'nain', cls: 'clerc', background: 'acolyte',
    scores: { for: 13, dex: 10, con: 14, int: 8, sag: 15, cha: 12 }, bonus: { mode: 'deux', plus2: 'sag', plus1: 'cha' } },
};
const world = buildWorld();
const seq = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// xp : cendre consacrée à la Veille, autant de niveaux qu'elle en paie (la table d'XP du SRD : XP_TABLE[n] mène au niveau n + 1).
function setup(cls = 'guerrier', xp = 0) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: seq(3), startHour: 10 });
  const msgs = [];
  const char = buildCharacter(INPUTS[cls]);
  const p = zone.addPlayer(char, (m) => msgs.push(m));
  if (xp) {
    p.x = zone.world.temple.x; p.y = zone.world.temple.y;
    p.char.cendre = xp;
    while (coutNiveau(p.char.level) && p.char.cendre >= coutNiveau(p.char.level)) zone.handle(p, { t: 'consacrer' });
  }
  return { zone, msgs, p, c: p.char };
}
const refused = (msgs) => msgs.filter((m) => m.t === 'levelRefused');
// Valide tous les niveaux en attente avec des choix simples.
function levelTo(zone, p, picks) {
  for (const [level, choice] of picks) zone.handle(p, { t: 'levelUp', level, choice });
}

test('atteindre un niveau laisse un choix en attente, sans rien appliquer d’office', () => {
  const { c, p } = setup('guerrier', XP_TABLE[1]);
  assert.equal(c.level, 2);
  assert.equal(pendingLevel(c), 2);
  assert.deepEqual(c.levelUps ?? {}, {});
  assert.equal(c.hp, p.stats.hpMax, 'les PV montent tout de suite, à la moyenne du dé de vie');
  const s = levelSummary(c, 2);
  assert.equal(s.hpGain, 10 / 2 + 1 + mod(c.scores.con));
  assert.equal(s.kind, 'talent');
  assert.ok(s.news.some((n) => /Fougue/.test(n)));
});

test('plusieurs niveaux d’un coup : on les valide dans l’ordre', () => {
  const { zone, c, p, msgs } = setup('guerrier', XP_TABLE[3]);
  assert.equal(c.level, 4);
  assert.equal(pendingCount(c), 3);
  zone.handle(p, { t: 'levelUp', level: 3, choice: { subclass: 'champion' } });
  assert.equal(refused(msgs).length, 1, 'le niveau 3 ne passe pas avant le 2');
  levelTo(zone, p, [[2, { talent: 'endurci' }], [3, { subclass: 'champion' }], [4, { asi: { for: 2 } }]]);
  assert.equal(refused(msgs).length, 1);
  assert.equal(pendingLevel(c), null);
  assert.equal(c.scores.for, 19);
  assert.deepEqual(c.levelUps[4], { asi: { for: 2 } });
});

test('talent Endurci et don Robuste : les PV maximum montent aussitôt', () => {
  const { zone, c, p } = setup('clerc', XP_TABLE[3]);
  const hp0 = p.stats.hpMax;
  levelTo(zone, p, [[2, { talent: 'endurci' }]]);
  assert.equal(p.stats.hpMax, hp0 + 4);
  assert.equal(c.hp, p.stats.hpMax);
  levelTo(zone, p, [[3, { subclass: 'vie' }], [4, { feat: 'robuste' }]]);
  assert.equal(p.stats.hpMax, hp0 + 4 + 8);
});

test('le serveur refuse les choix illégaux et ne change rien', () => {
  const { zone, c, p, msgs } = setup('magicien', XP_TABLE[3]);
  const illegal = [
    [5, {}], // niveau pas encore atteint
    [2, { talent: 'vol' }],
    [2, { subclass: 'evocateur' }],
  ];
  levelTo(zone, p, illegal);
  assert.equal(refused(msgs).length, 3);
  levelTo(zone, p, [[2, { talent: 'pas_feutre' }]]);
  levelTo(zone, p, [[3, { subclass: 'champion' }]]); // sous-classe d'une autre classe
  assert.equal(refused(msgs).length, 4);
  levelTo(zone, p, [[3, { subclass: 'evocateur' }]]);
  const scores = { ...c.scores };
  const bad = [
    { asi: { int: 3 } },
    { asi: { int: 1 } },
    { asi: { int: 1, dex: 1, con: 1 } },
    { asi: { force: 2 } },
    { asi: { int: 1.5, dex: 0.5 } },
    { feat: 'maitre_armes' }, // réservé au guerrier et au clerc
    { feat: 'vigilant' }, // don d'origine, pas un don général
    null,
  ];
  for (const choice of bad) zone.handle(p, { t: 'levelUp', level: 4, choice });
  assert.equal(refused(msgs).length, 4 + bad.length);
  assert.deepEqual(c.scores, scores);
  assert.equal(pendingLevel(c), 4);
  // Une caractéristique ne dépasse jamais 20.
  c.scores.int = 19;
  zone.handle(p, { t: 'levelUp', level: 4, choice: { asi: { int: 2 } } });
  assert.equal(refused(msgs).length, 5 + bad.length);
  zone.handle(p, { t: 'levelUp', level: 4, choice: { asi: { int: 1, con: 1 } } });
  assert.equal(c.scores.int, 20);
  // Plus rien en attente : tout nouveau choix est refusé.
  zone.handle(p, { t: 'levelUp', level: 4, choice: { feat: 'robuste' } });
  assert.equal(refused(msgs).length, 6 + bad.length);
});

// Monstre d'entraînement : impossible à toucher sans 20 naturel (ou 19 pour le Champion), increvable.
function dummy(zone, p) {
  const m = [...zone.monsters.values()][0];
  m.def = { ...m.def, ac: 99, immune: [], vulnerable: [], undeadFortitude: false };
  m.hp = m.hpMax = 9999; m.x = p.x + 1; m.y = p.y; m.dead = false;
  return m;
}

test('Champion : coup critique sur 19', () => {
  for (const [champ, expectHit] of [[false, false], [true, true]]) {
    const { zone, p } = setup('guerrier', XP_TABLE[2]);
    levelTo(zone, p, [[2, { talent: 'pied_leger' }]]);
    if (champ) levelTo(zone, p, [[3, { subclass: 'champion' }]]);
    assert.equal(p.stats.critOn, champ ? 19 : 20);
    const m = dummy(zone, p);
    p.char.resources.inspiration = 0;
    zone.rng = () => 0.9; // d20 = 19
    zone.performAttack(p, m, { kind: 'weapon' });
    assert.equal(m.hp < 9999, expectHit);
  }
});

test('Évocateur : Sort mineur puissant (SRD 5.2.1, niveau 3), pas de bonus d’Intelligence aux dégâts', () => {
  const hits = [];
  for (const sub of [null, 'evocateur']) {
    const { zone, p } = setup('magicien', XP_TABLE[2]);
    levelTo(zone, p, [[2, { talent: 'endurci' }]]);
    if (sub) levelTo(zone, p, [[3, { subclass: sub }]]);
    const m = dummy(zone, p);
    zone.rng = () => 0; // chaque fléchette : 1 + 1
    zone.performAttack(p, m, { name: 'Projectile magique', kind: 'auto_hit', darts: 3, dice: [1, 4], bonus: 1, dmgType: 'force' });
    const projectile = 9999 - m.hp;
    // Trait de feu contre CA 99 : raté (d20 = 11) ; l'Évocateur inflige quand même la moitié du dé (d10 = 6 → 3).
    zone.rng = () => 0.5;
    p.char.resources.inspiration = 0;
    zone.performAttack(p, m, { ...ABILITY_DEFS.trait_de_feu, id: 'trait_de_feu' });
    hits.push({ projectile, trait: 9999 - m.hp - projectile });
  }
  assert.deepEqual(hits[0], { projectile: 6, trait: 0 });
  assert.deepEqual(hits[1], { projectile: 6, trait: 3 }, 'Évocation renforcée (+ Int) est une capacité du niveau 10');
});

test('Domaine de la Vie : Soins rend 3 PV de plus', () => {
  const healed = [];
  for (const sub of [null, 'vie']) {
    const { zone, p } = setup('clerc', XP_TABLE[2]);
    levelTo(zone, p, [[2, { talent: 'endurci' }]]);
    if (sub) levelTo(zone, p, [[3, { subclass: sub }]]);
    p.char.hp = 1;
    zone.rng = () => 0;
    zone.useAbility(p, 'soins');
    healed.push(p.char.hp - 1);
  }
  assert.equal(healed[1], healed[0] + 3);
});

test('Mage de guerre : +1 en Intelligence et sorts qui portent plus loin', () => {
  const { zone, c, p } = setup('magicien', XP_TABLE[3]);
  const int = c.scores.int;
  levelTo(zone, p, [[2, { talent: 'endurci' }], [3, { subclass: 'evocateur' }], [4, { feat: 'mage_de_guerre' }]]);
  assert.equal(c.scores.int, int + 1);
  assert.equal(zone.autoAbility(p).range, 12);
  zone.handle(p, { t: 'levelUp', level: 8, choice: { feat: 'mage_de_guerre' } });
  assert.equal(pendingLevel(c), null);
});

test('import : les choix enregistrés sont rejoués, un choix illégal reste en attente', () => {
  const { zone, c, p } = setup('guerrier', XP_TABLE[3]);
  levelTo(zone, p, [[2, { talent: 'endurci' }], [3, { subclass: 'champion' }], [4, { asi: { for: 1, con: 1 } }]]);
  const ok = validateImport(JSON.parse(JSON.stringify(c)));
  assert.ok(ok.ok, ok.errors.join(' '));
  assert.deepEqual(ok.char.levelUps, c.levelUps);
  assert.deepEqual(ok.char.scores, c.scores);
  assert.equal(pendingLevel(ok.char), null);
  // Fichier trafiqué : +2 en Force au niveau 3, et un niveau 4 qui vise une sous-classe de magicien.
  const forged = JSON.parse(JSON.stringify(c));
  forged.levelUps = { 2: { talent: 'endurci' }, 3: { subclass: 'evocateur' }, 4: { asi: { for: 2 } } };
  forged.scores.for = 20;
  const r = validateImport(forged);
  assert.ok(r.ok);
  assert.deepEqual(r.char.levelUps, { 2: { talent: 'endurci' } });
  assert.equal(pendingLevel(r.char), 3);
  assert.equal(r.char.scores.for, 17);
});
