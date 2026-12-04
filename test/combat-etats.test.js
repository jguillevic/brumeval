// Combat enrichi : états (poison, saignement, peur, étourdi), faiblesses du bestiaire (clochette, pain bénit,
// feu, corde des pendus), meutes et fuite, repos interrompus par une embuscade nocturne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONDITIONS, ITEMS, REST_AMBUSH, USABLES, buildCharacter, resistsCondition } from '../shared/rules.js';
import { MONSTERS } from '../shared/monsters.js';
import { OUTSIDE, buildWorld, buildingAt } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import { ICONS } from '../client/icons.js';

const input = { name: 'Aldric', species: 'humain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup({ hour = 10, species = 'humain', near = 'loup' } = {}) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(7), startHour: hour });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter({ ...input, species }), (m) => msgs.push(m));
  p.char.prologue = false;
  const m = near && [...zone.monsters.values()].find((x) => x.type === near);
  if (m) { p.x = m.x + 1; p.y = m.y; p.path = []; }
  return { zone, msgs, p, m };
}
const of = (zone, type) => [...zone.monsters.values()].filter((x) => x.type === type && !x.dead);
const logs = (msgs) => msgs.filter((x) => x.t === 'log').map((x) => x.text);

// ------------------------------------------------------------------ états
test('poison : des dégâts toutes les 2 s tant qu’il dure, puis il s’en va', () => {
  const { zone, p } = setup({ near: null });
  p.char.hp = 100; p.stats.hpMax = 100;
  assert.ok(zone.inflict(p, 'poison', 6));
  zone.tickEtats(p, 1);
  assert.equal(p.char.hp, 100, 'pas encore de dégâts à 1 s');
  zone.tickEtats(p, 1);
  assert.ok(p.char.hp < 100 && p.char.hp >= 96, 'un tick de 1d4 à 2 s');
  zone.tickEtats(p, 4);
  assert.ok(p.char.hp >= 88 && p.char.hp <= 97, 'trois ticks en tout');
  assert.equal(p.etats.poison, undefined, 'terminé');
});

test('le nain encaisse le poison à moitié', () => {
  const { zone, p } = setup({ near: null, species: 'nain' });
  p.char.hp = 100; p.stats.hpMax = 100;
  zone.rng = () => 0.99; // 1d4 = 4
  zone.inflict(p, 'poison', 2);
  zone.tickEtats(p, 2);
  assert.equal(p.char.hp, 98);
});

test('immunités : ni poison pour les morts, ni sang pour les os, ni peur pour les morts sans tête', () => {
  assert.ok(resistsCondition(MONSTERS.squelette, 'poison'));
  assert.ok(resistsCondition(MONSTERS.squelette, 'saignement'));
  assert.ok(resistsCondition(MONSTERS.squelette, 'peur'));
  assert.ok(resistsCondition(MONSTERS.zombie, 'peur'));
  assert.ok(resistsCondition(MONSTERS.pendu, 'peur'));
  assert.ok(!resistsCondition(MONSTERS.loup, 'saignement'));
  assert.ok(!resistsCondition(MONSTERS.goule, 'peur'), 'la goule garde sa tête');
  const { zone } = setup({ near: null });
  const s = of(zone, 'squelette')[0];
  assert.equal(zone.inflict(s, 'saignement', 5), false);
  assert.ok(zone.inflict(s, 'etourdi', 2));
});

test('les états partent dans l’état envoyé au client, pour les joueurs comme pour les monstres', () => {
  const { zone, msgs, p, m } = setup();
  zone.inflict(p, 'saignement', 4, m);
  zone.inflict(m, 'poison', 4, p);
  zone.inflict(m, 'etourdi', 4, p);
  zone.broadcastState();
  const st = msgs.filter((x) => x.t === 'state').at(-1);
  assert.deepEqual(st.players.find((x) => x.id === p.id).etats, ['saignement']);
  assert.deepEqual(st.monsters.find((x) => x.id === m.id).etats, ['etourdi', 'poison']);
  for (const id of Object.keys(CONDITIONS)) assert.ok(CONDITIONS[id].name && CONDITIONS[id].color, id);
});

test('étourdi : le joueur ne peut rien faire, le monstre n’attaque plus', () => {
  const { zone, msgs, p, m } = setup();
  zone.inflict(p, 'etourdi', 2, m);
  zone.handle(p, { t: 'ability', key: 'arme', target: m.id });
  assert.ok(logs(msgs).at(-1).includes('étourdi'));
  p.etats = {};
  zone.inflict(m, 'etourdi', 2, p);
  m.cooldown = 0;
  const fx = () => msgs.filter((x) => x.t === 'fx' && x.src === m.id).length;
  const before = fx();
  zone.tickMonster(m, 0.1);
  assert.equal(fx(), before, 'pas de coup tant qu’il est étourdi');
  zone.tickEtats(m, 2);
  zone.tickMonster(m, 0.1);
  assert.equal(fx(), before + 1, 'il frappe de nouveau');
});

test('peur : le joueur effrayé tourne le dos et court', () => {
  const { zone, p, m } = setup();
  m.cooldown = 99;
  zone.inflict(p, 'peur', 3, m);
  const d0 = Math.hypot(p.x - m.x, p.y - m.y);
  for (let i = 0; i < 5; i++) zone.tickPlayer(p, 0.1);
  assert.ok(Math.hypot(p.x - m.x, p.y - m.y) > d0 + 0.5, 'il s’éloigne');
  assert.equal(p.target, null);
});

// ------------------------------------------------------------------ sources des états
test('morsure de loup : saignement si le jet de Constitution rate', () => {
  const { zone, p, m } = setup();
  p.stats.ac = 5; p.char.scores.con = 1; p.char.hp = 100; p.stats.hpMax = 100;
  zone.rng = () => 0.6; // d20 = 13 : touche, et le jet de sauvegarde (13 − 5) rate
  zone.monsterAttack(m, p);
  assert.ok(p.etats.saignement, 'il saigne');
  assert.equal(p.etats.saignement.src, m.id);
});

test('coup du Levé : poison ; corde du pendu : étourdi', () => {
  const { zone, p } = setup({ near: null });
  p.stats.ac = 5; p.char.scores.con = 1; p.char.hp = 100; p.stats.hpMax = 100;
  zone.rng = () => 0.6;
  zone.monsterAttack(of(zone, 'zombie')[0], p);
  assert.ok(p.etats.poison);
  zone.monsterAttack(of(zone, 'pendu')[0], p);
  assert.ok(p.etats.etourdi);
});

test('coup critique : la lame fait saigner, la masse étourdit', () => {
  const { zone, p, m } = setup();
  zone.critEffect(p, m, 'tranchant');
  assert.ok(m.etats.saignement);
  zone.critEffect(p, m, 'contondant');
  assert.ok(m.etats.etourdi);
  // Un saignement fait ses dégâts au monstre et peut le tuer : la cendre revient à celui qui a frappé.
  const cendre = p.char.cendre;
  m.hp = 1; m.etats = {};
  zone.inflict(m, 'saignement', 3, p);
  zone.tickMonster(m, 1.5);
  assert.ok(m.dead);
  assert.ok(p.char.cendre > cendre);
});

// ------------------------------------------------------------------ IA
test('fuite : un loup très blessé détale ; un mort-vivant ne fuit jamais', () => {
  const { zone, p, m } = setup();
  m.hp = m.hpMax = 20;
  zone.damageMonster(p, m, 16, 'tranchant', false, 'Épée');
  assert.ok(m.etats.peur, 'le loup a peur');
  assert.ok(m.fled);
  const d0 = Math.hypot(p.x - m.x, p.y - m.y);
  for (let i = 0; i < 10; i++) zone.tickMonster(m, 0.1);
  assert.ok(Math.hypot(p.x - m.x, p.y - m.y) > d0, 'il s’éloigne');
  for (const type of ['zombie', 'goule', 'squelette']) {
    const u = of(zone, type)[0];
    u.hp = u.hpMax = 40;
    zone.damageMonster(p, u, 35, 'force', false, 'Projectile');
    assert.equal(u.etats.peur, undefined, `${type} ne fuit pas`);
  }
});

test('meute : quand un loup prend une proie, tout son groupe la chasse', () => {
  const { zone, p, m } = setup();
  const pack = zone.packOf(m);
  assert.ok(pack.length >= 3);
  for (const o of pack) { o.x = m.x + (o === m ? 0 : 1); o.y = m.y; o.target = null; }
  zone.callPack(m, p);
  for (const o of pack) if (o !== m) assert.equal(o.target, p.id);
  // Frapper un loup ameute aussi les autres.
  for (const o of pack) o.target = null;
  zone.damageMonster(p, m, 1, 'tranchant', false, 'Épée');
  assert.ok(pack.filter((o) => o !== m).every((o) => o.target === p.id));
});

// ------------------------------------------------------------------ bestiaire
test('Levés : le feu leur fait double mal', () => {
  const { zone, p } = setup({ near: 'zombie' });
  const z = of(zone, 'zombie')[0];
  z.hp = z.hpMax = 40;
  zone.damageMonster(p, z, 5, 'feu', false, 'Trait de feu');
  assert.equal(z.hp, 30);
});

test('clochette : la sonnerie fige les squelettes proches, et elle se fend', () => {
  const { zone, p } = setup({ near: 'squelette' });
  p.char.inventory.clochette = 1;
  const near = of(zone, 'squelette').filter((s) => Math.hypot(s.x - p.x, s.y - p.y) <= USABLES.clochette.radius);
  assert.ok(near.length);
  zone.handle(p, { t: 'useItem', item: 'clochette' });
  for (const s of near) assert.ok(s.etats.etourdi, 'figé');
  assert.equal(p.char.inventory.clochette, undefined, 'consommée');
  assert.ok(of(zone, 'zombie').every((z) => !z.etats.etourdi), 'les Levés n’écoutent pas les cloches');
  zone.handle(p, { t: 'useItem', item: 'clochette' }); // plus de clochette : rien
});

test('pain bénit : la goule va dévorer le pain, puis le lâche au premier coup', () => {
  const { zone, p } = setup({ near: 'goule' });
  const g = of(zone, 'goule')[0];
  p.x = g.x + 3; p.y = g.y;
  g.target = p.id;
  p.char.inventory.pain_benit = 2;
  zone.handle(p, { t: 'useItem', item: 'pain_benit' });
  assert.ok(g.lure, 'attirée');
  assert.equal(p.char.inventory.pain_benit, 1);
  for (let i = 0; i < 10; i++) zone.tickMonster(g, 0.1);
  assert.equal(g.target, null, 'elle ne s’occupe plus du joueur');
  zone.damageMonster(p, g, 1, 'tranchant', false, 'Épée');
  assert.equal(g.lure, null);
});

test('objets nouveaux : décrits, utilisables, avec une icône, et trouvables dans le butin', () => {
  for (const id of Object.keys(USABLES)) {
    assert.ok(ITEMS[id]?.usable, id);
    assert.ok(ICONS[id], `icône ${id}`);
    assert.ok(Object.values(MONSTERS).some((d) => d.drops.some(([it]) => it === id)), `${id} dans un butin`);
  }
});

test('pendus : au gibet de l’ouest, flottants, et une corde coupée les tue net', () => {
  const sp = world.spawns.find((s) => s.type === 'pendu');
  assert.ok(sp && Math.hypot(sp.x - 26, sp.y - 63) <= 2, 'groupe près du gibet');
  assert.equal(world.spawns.at(-1), sp, 'ajouté en dernier (sauvegarde des morts par indice)');
  assert.ok(MONSTERS.pendu.floating && MONSTERS.pendu.sheet === 'zombie');
  const { zone, p } = setup({ near: 'pendu' });
  const [a, b] = of(zone, 'pendu');
  a.hp = a.hpMax = 30;
  zone.damageMonster(p, a, 3, 'contondant', true, 'Masse');
  assert.ok(a.dead, 'coup critique : la corde cède');
  b.hp = b.hpMax = 30;
  zone.damageMonster(p, b, 5, 'contondant', false, 'Masse');
  assert.equal(b.hp, 25, 'un coup sourd ne coupe rien');
  zone.damageMonster(p, b, 11, 'tranchant', false, 'Épée');
  assert.ok(b.dead, 'une lame quand il ne tient plus qu’à un fil');
});

test('pendu : son regard peut effrayer (jet de Sagesse), une fois par joueur', () => {
  const { zone, msgs, p } = setup({ near: 'pendu' });
  const pd = of(zone, 'pendu')[0];
  p.x = pd.x + 1; p.y = pd.y; p.char.scores.sag = 1;
  zone.rng = () => 0.3; // d20 = 7, − 5 : raté
  zone.tickMonster(pd, 0.1);
  assert.ok(p.etats.peur);
  assert.ok(logs(msgs).some((t) => t.includes('tourne la tête')));
  p.etats = {};
  zone.tickMonster(pd, 0.1);
  assert.equal(p.etats.peur, undefined, 'pas deux fois');
});

// ------------------------------------------------------------------ repos interrompus
const innCell = () => {
  for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) {
    if (buildingAt(x + 0.5, y + 0.5) === 'auberge' && world.playerWalkable?.(x, y) !== false && world.walkable(x, y)) return { x: x + 0.5, y: y + 0.5 };
  }
  return null;
};

test('église : la flamme protège, jamais d’embuscade, même la nuit', () => {
  assert.equal(REST_AMBUSH.eglise, 0);
  const { zone, p } = setup({ hour: 23, near: null });
  zone.rng = () => 0;
  assert.ok(zone.isNight());
  p.x = zone.world.temple.x; p.y = zone.world.temple.y; p.inCombatFor = 0;
  p.char.hp = 1;
  const before = zone.monsters.size;
  assert.ok(zone.longRest(p));
  assert.equal(p.char.hp, p.stats.hpMax);
  assert.equal([...zone.monsters.values()].filter((m) => m.ambush).length, 0);
  assert.equal(zone.monsters.size, before);
});

test('auberge, la nuit : le sommeil peut être interrompu, mais les morts se relèvent quand même', () => {
  assert.ok(REST_AMBUSH.auberge > 0 && REST_AMBUSH.auberge < 0.3, 'chance faible');
  const { zone, msgs, p } = setup({ hour: 23, near: null });
  const cell = innCell();
  assert.ok(cell, 'une case dans l’auberge');
  p.x = cell.x; p.y = cell.y; p.inCombatFor = 0;
  const victim = of(zone, 'gobelin')[0];
  zone.killMonster(p, victim);
  p.char.hp = 2; p.char.resources.slots = 0;
  zone.rng = () => 0; // le dé de l'embuscade tombe
  assert.ok(zone.longRest(p, 'auberge'));
  assert.ok(p.char.hp > 2 && p.char.hp < p.stats.hpMax, 'repos écourté');
  assert.ok(p.char.flags.a_dormi, 'le sommeil des Rendus a eu lieu');
  const gobelins = world.spawns.filter((s) => s.type === 'gobelin').reduce((n, s) => n + s.count, 0);
  assert.ok(!zone.monsters.has(victim.id) && of(zone, 'gobelin').length === gobelins, 'le gobelin tué s’est relevé (nouvelle créature)');
  const ambushers = [...zone.monsters.values()].filter((m) => m.ambush);
  assert.ok(ambushers.length >= 1, 'embuscade');
  assert.ok(ambushers.every((m) => m.target === p.id && buildingAt(m.x, m.y) === buildingAt(p.x, p.y)));
  assert.ok(logs(msgs).some((t) => t.includes('interrompu')));
  // Ils frappent sous le toit de Cendrefort, et l'on peut les frapper aussi.
  const a = ambushers[0];
  a.x = p.x + 1; a.y = p.y; a.cooldown = 0;
  const hits = () => msgs.filter((x) => x.t === 'fx' && x.src === a.id).length;
  const h0 = hits();
  zone.tickMonster(a, 0.1);
  assert.equal(hits(), h0 + 1);
  zone.handle(p, { t: 'target', id: a.id });
  assert.equal(p.target, a.id);
  // Tué, il ne revient pas.
  zone.killMonster(p, a);
  assert.ok(!zone.monsters.has(a.id));
});

test('auberge, le jour : pas d’embuscade', () => {
  const { zone, p } = setup({ hour: 10, near: null });
  const cell = innCell();
  p.x = cell.x; p.y = cell.y; p.inCombatFor = 0; p.char.hp = 1;
  zone.rng = () => 0;
  zone.longRest(p, 'auberge');
  assert.equal(p.char.hp, p.stats.hpMax);
  assert.equal([...zone.monsters.values()].filter((m) => m.ambush).length, 0);
  assert.notEqual(buildingAt(p.x, p.y) ?? OUTSIDE, OUTSIDE);
});

test('un monstre qui rentre au repaire garde ses blessures, se soigne chez lui, et fait face si on le frappe', () => {
  const zone = new Zone('t', buildWorld(), { onSave: () => {}, rng: () => 0.5, startHour: 10 });
  const p = zone.addPlayer(buildCharacter({ name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
    scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } }), () => {});
  const m = [...zone.monsters.values()].find((x) => x.type === 'loup');
  p.x = 5; p.y = 5; // loin de tout
  m.x = m.home.x + m.def.leash + 1; m.y = m.home.y; m.path = [];
  zone.tickMonster(m, 0.1);
  assert.ok(m.returning, 'trop loin : il rentre');
  m.hp = m.hpMax - 3;
  zone.tickMonster(m, 0.1);
  assert.equal(m.hp, m.hpMax - 3, 'pas de soin en chemin');
  // Frappé en chemin (pas trop loin) : il fait face.
  p.x = m.x + 1; p.y = m.y;
  zone.time += 1; // un peu plus tard sur le chemin du retour
  zone.damageMonster(p, m, 2, 'tranchant', false, 'Épée');
  assert.equal(m.hp, m.hpMax - 5, 'les dégâts comptent');
  zone.tickMonster(m, 0.1);
  assert.equal(m.returning, false);
  assert.equal(m.target, p.id);
  // Rentré chez lui sans être inquiété : il récupère.
  p.x = 5; p.y = 5; m.target = null;
  m.returning = true; m.returnedAt = zone.time + 1; m.x = m.home.x + 0.2; m.y = m.home.y;
  zone.tickMonster(m, 0.1);
  assert.equal(m.returning, false);
  assert.equal(m.hp, m.hpMax);
});
