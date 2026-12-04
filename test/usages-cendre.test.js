// Lot 6c : les usages de la cendre (docs/PILIERS.md, « À quoi sert la cendre »). Consommables thématiques (sel,
// chandelle, pierre à aiguiser, pain bénit), pièces peu communes chez les marchands, messes et offrandes à la Veille,
// rachat de sa dépouille par Bertil, et le calibrage des prix contre le coût des niveaux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, PIECES_RARES, SUFFIXE_RARE, USABLES, baseObjet, buildCharacter, equipmentBonus, usableAffects } from '../shared/rules.js';
import { MONSTERS } from '../shared/monsters.js';
import { buildWorld } from '../shared/map.js';
import { RARE_DUREE, RARE_REP_MIN, RARE_SURCOUT, SHOPS, VALUE, rareVisible, restock } from '../shared/commerce.js';
import { MESSE, OFFRANDE, RACHAT_MIN, partageRachat, prixRachat } from '../shared/services.js';
import { COMMUNION } from '../shared/communion.js';
import { coutNiveau } from '../shared/cendre.js';
import { visionRadius } from '../shared/brouillard.js';
import { effetUsable, ficheObjet } from '../shared/fiche-objet.js';
import { rarete } from '../shared/raretes.js';
import { gabarit } from '../shared/inventaire.js';
import { leNom } from '../shared/grammaire.js';
import { ICONS } from '../client/icons.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'humain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

function setup({ hour = 10, near = null } = {}) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(7), startHour: hour });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  p.char.prologue = false;
  (p.char.flags ??= {}).reveil_fini = true;
  const m = near && [...zone.monsters.values()].find((x) => x.type === near);
  if (m) { p.x = m.x + 1; p.y = m.y; p.path = []; }
  return { zone, msgs, p, m };
}
const of = (zone, type) => [...zone.monsters.values()].filter((x) => x.type === type && !x.dead);
const logs = (msgs) => msgs.filter((x) => x.t === 'log').map((x) => x.text);
const dialogue = (msgs) => msgs.filter((m) => m.t === 'dialogue').at(-1);
const npc = (zone, key) => [...zone.npcs.npcs.values()].find((n) => n.key === key);
const parle = (zone, p, key, topic) => zone.npcs.talk(p, npc(zone, key).id, topic, true);

// ------------------------------------------------------------------ consommables
test('chaque consommable a un effet décrit dans sa fiche, une icône, et se vend', () => {
  for (const id of ['sel', 'chandelle', 'pierre_aiguiser', 'pain_benit', 'clochette']) {
    assert.ok(USABLES[id], id);
    assert.ok(ITEMS[id].usable, `${id} : bouton du sac`);
    assert.ok(ICONS[id], `${id} : icône`);
    assert.ok(VALUE[id] > 0, `${id} : prix`);
    const f = ficheObjet(id);
    assert.equal(f.sous, 'Objet utilisable');
    assert.equal(f.effet, effetUsable(id));
    assert.match(f.effet, new RegExp(`^${ITEMS[id].usable} : `));
  }
  assert.match(effetUsable('sel'), /tous les morts à 3 cases s’agenouillent 4 s/);
  assert.match(effetUsable('chandelle'), /5 min/);
  assert.match(effetUsable('pierre_aiguiser'), /\+1 aux dégâts/);
  assert.match(effetUsable('pain_benit'), /les goules et les Levés/);
});

test('sel : les morts proches s’agenouillent (à terre), pas les vivants ; il est consommé', () => {
  assert.ok(usableAffects(USABLES.sel, MONSTERS.squelette, 'squelette'));
  assert.ok(usableAffects(USABLES.sel, MONSTERS.zombie, 'zombie'));
  assert.ok(usableAffects(USABLES.sel, MONSTERS.pendu, 'pendu'));
  assert.ok(usableAffects(USABLES.sel, MONSTERS.goule, 'goule'), 'la goule aussi : cendre avalée');
  assert.ok(!usableAffects(USABLES.sel, MONSTERS.loup, 'loup'));
  assert.ok(!usableAffects(USABLES.sel, MONSTERS.gobelin, 'gobelin'));

  const { zone, msgs, p, m } = setup({ near: 'squelette' });
  const loin = of(zone, 'squelette').find((x) => Math.hypot(x.x - p.x, x.y - p.y) > USABLES.sel.radius);
  p.char.inventory.sel = 2;
  zone.handle(p, { t: 'useItem', item: 'sel' });
  assert.equal(p.char.inventory.sel, 1);
  assert.equal(m.prone, USABLES.sel.seconds, 'à genoux');
  if (loin) assert.equal(loin.prone, 0, 'hors de portée : debout');
  assert.match(logs(msgs).at(-1), /à genoux et se met.? à compter les grains/);
  // À terre : il n’agit plus (pas d’attaque) le temps de compter.
  p.char.hp = 50;
  zone.tickMonster(m, 1);
  assert.equal(p.char.hp, 50);

  const vide = setup({ near: 'loup' });
  vide.p.char.inventory.sel = 1;
  vide.zone.handle(vide.p, { t: 'useItem', item: 'sel' });
  assert.equal(vide.p.char.inventory.sel, undefined, 'jeté quand même');
  assert.equal(vide.m.prone, 0, 'le loup ne compte pas les grains');
  assert.match(logs(vide.msgs).at(-1), /aucun mort/);
});

test('chandelle : allumée cinq minutes, les monstres vous remarquent de moins loin, et elle éclaire la nuit', () => {
  const { zone, msgs, p, m } = setup({ near: 'loup' });
  const d = m.def.aggro - 1; // assez près pour être vu sans chandelle, trop loin avec
  const place = () => { p.x = m.home.x; p.y = m.home.y + d; m.x = m.home.x; m.y = m.home.y; m.target = null; for (const o of of(zone, 'loup')) if (o !== m) { o.x = 1; o.y = 1; o.home = { x: 1, y: 1 }; } };
  place();
  zone.tickMonster(m, 0.1);
  assert.equal(m.target, p.id, 'sans chandelle : repéré');

  p.char.inventory.chandelle = 2;
  zone.handle(p, { t: 'useItem', item: 'chandelle' });
  assert.equal(p.char.inventory.chandelle, 1);
  assert.equal(p.etats.chandelle.t, USABLES.chandelle.seconds);
  assert.match(logs(msgs).at(-1), /les morts voient qu’il y a quelqu’un/);
  place();
  zone.tickMonster(m, 0.1);
  assert.equal(m.target, null, 'chandelle allumée : le loup passe son chemin');

  // Une seconde chandelle n’est pas gâchée.
  zone.handle(p, { t: 'useItem', item: 'chandelle' });
  assert.equal(p.char.inventory.chandelle, 1);
  // Elle s’éteint au bout de cinq minutes.
  zone.tickEtats(p, USABLES.chandelle.seconds + 1);
  assert.equal(p.etats.chandelle, undefined);
  // Elle part dans l’état du joueur (HUD), sans teinte.
  zone.inflict(p, 'chandelle', 10);
  zone.broadcastState();
  assert.deepEqual(msgs.filter((x) => x.t === 'state').at(-1).players.find((x) => x.id === p.id).etats, ['chandelle']);

  // La lumière : la nuit, on voit comme au soir.
  assert.equal(visionRadius('nuit'), 7);
  assert.equal(visionRadius('nuit', true), 10);
  assert.equal(visionRadius('jour', true), 13, 'le jour, elle n’ajoute rien');
});

test('pierre à aiguiser : +1 aux dégâts des armes le temps d’un combat ; il faut une arme', () => {
  const coup = (affute) => {
    const { zone, p, m } = setup({ near: 'loup' });
    if (affute) zone.inflict(p, 'affute', 1e6);
    zone.rng = () => 0.5; // même jet partout
    m.hp = m.hpMax = 200;
    zone.weaponStrike(p, m, { weapon: p.stats.weapon, attack: p.stats.weaponAttack, dmgMod: p.stats.weaponDmgMod }, { adv: false, dis: false });
    return 200 - m.hp;
  };
  assert.equal(coup(true) - coup(false), USABLES.pierre_aiguiser.degats);

  const { zone, msgs, p } = setup({ near: 'loup' });
  p.char.inventory.pierre_aiguiser = 2;
  zone.handle(p, { t: 'useItem', item: 'pierre_aiguiser' });
  assert.equal(p.char.inventory.pierre_aiguiser, 1);
  assert.ok(p.etats.affute);
  assert.match(logs(msgs).at(-1), /pour le prochain combat/);
  zone.handle(p, { t: 'useItem', item: 'pierre_aiguiser' });
  assert.equal(p.char.inventory.pierre_aiguiser, 1, 'déjà affûtée : pas gâchée');
  // Au calme, elle attend le combat ; le combat fini, le fil s’émousse.
  zone.tickPlayer(p, 10);
  assert.ok(p.etats.affute, 'toujours là hors combat');
  zone.enterCombat(p);
  zone.tickPlayer(p, 3);
  assert.ok(p.etats.affute, 'pendant le combat');
  zone.tickPlayer(p, 4);
  assert.equal(p.etats.affute, undefined, 'le combat fini');
  assert.match(logs(msgs).join('\n'), /le fil de votre lame s’émousse/);

  // Mains nues : refusé, rien de consommé.
  const nu = setup();
  nu.p.char.equipment = {};
  nu.p.char.inventory.pierre_aiguiser = 1;
  nu.zone.handle(nu.p, { t: 'useItem', item: 'pierre_aiguiser' });
  assert.equal(nu.p.char.inventory.pierre_aiguiser, 1);
  assert.equal(nu.p.etats.affute, undefined);
});

test('pain bénit : il attire les goules et désormais les Levés', () => {
  const { zone, p, m } = setup({ near: 'zombie' });
  p.char.inventory.pain_benit = 1;
  zone.handle(p, { t: 'useItem', item: 'pain_benit' });
  assert.equal(p.char.inventory.pain_benit, undefined);
  assert.ok(m.lure, 'le Levé va au pain');
});

// ------------------------------------------------------------------ pièces peu communes
test('pièces +1 : un objet de plus par pièce, peu commun, avec son bonus, son gabarit, son icône et son prix', () => {
  for (const b of PIECES_RARES) {
    const id = b + SUFFIXE_RARE;
    assert.ok(ITEMS[id], id);
    assert.equal(baseObjet(id), b);
    assert.equal(rarete(id), 'peu_commun');
    assert.equal(VALUE[id], VALUE[b] + RARE_SURCOUT);
    assert.deepEqual(gabarit(id), gabarit(b));
    assert.ok(ICONS[id]);
    assert.equal(ITEMS[id].name, `${ITEMS[b].name} +1`);
    assert.ok(ficheObjet(id).lignes.some(([k]) => k === 'Bonus'), `${id} : bonus dans la fiche`);
  }
  assert.equal(leNom('hache_p1'), "la hache d’armes +1", 'h aspiré gardé');
  assert.equal(leNom('bottes_p1'), 'les bottes de marche +1');
  const c = buildCharacter(input);
  c.equipment = { ...c.equipment, secondaire: { id: 'bouclier_p1' } };
  assert.equal(equipmentBonus(c).ca, 1);
  c.equipment.main = { id: 'hache_p1' };
  assert.equal(equipmentBonus(c).attaque, 1);
});

test('marchands : de temps en temps une pièce +1, qui reste quelques jours, et ne se montre qu’à qui ils estiment', () => {
  const r = rng(3);
  let st = restock(SHOPS.garin, null, 0, r);
  assert.equal(st.rare, undefined, 'pas le premier jour');
  let jours = 0, vues = 0;
  for (let d = 1; d <= 60; d++) {
    st = restock(SHOPS.garin, st, d, r);
    if (st.rare) {
      vues++;
      assert.ok(SHOPS.garin.stock[baseObjet(st.rare.id)], 'une pièce de son étal');
      assert.equal(st.stock[st.rare.id], 1);
      assert.ok(st.rare.until - d < RARE_DUREE);
    }
    jours++;
  }
  assert.ok(vues > 10 && vues < 50, `présente ${vues} jours sur ${jours}`);
  // Remballée après RARE_DUREE jours.
  const s2 = restock(SHOPS.garin, { day: 0, stock: { ...SHOPS.garin.stock, hache_p1: 1 }, rare: { id: 'hache_p1', until: 2 } }, 3, () => 0.99);
  assert.equal(s2.rare, undefined);
  assert.equal(s2.stock.hache_p1, undefined);
  // Visible selon la réputation.
  assert.ok(!rareVisible('hache_p1', RARE_REP_MIN - 1));
  assert.ok(rareVisible('hache_p1', RARE_REP_MIN));
  assert.ok(rareVisible('hache', 1));

  // Dans la Zone : cachée à un Rendu « Toléré », vendue à un « Respecté ».
  const { zone, msgs, p } = setup();
  const garin = zone.npcs.npcs.get('garin');
  p.x = garin.x - 1; p.y = garin.y;
  zone.shops.garin = { day: zone.calendar().totalDays, stock: { ...SHOPS.garin.stock, hache_p1: 1 }, rare: { id: 'hache_p1', until: zone.calendar().totalDays + 2 } };
  p.char.cendre = 2000;
  zone.openShop(p, 'garin');
  assert.equal(msgs.filter((m) => m.t === 'shop').at(-1).stock.hache_p1, undefined, 'réputation 10 : il la garde');
  zone.handle(p, { t: 'buy', shop: 'garin', item: 'hache_p1' });
  assert.equal(p.char.inventory.hache_p1, undefined, 'achat refusé');
  p.char.reputation = RARE_REP_MIN;
  zone.openShop(p, 'garin');
  assert.ok(msgs.filter((m) => m.t === 'shop').at(-1).stock.hache_p1, 'réputation 12 : sur l’étal');
  zone.handle(p, { t: 'buy', shop: 'garin', item: 'hache_p1' });
  assert.equal(p.char.inventory.hache_p1, 1);
  assert.ok(p.char.cendre < 2000 - VALUE.hache);
  // Vendue : un autre jour, une autre peut venir.
  const st3 = restock(SHOPS.garin, zone.shops.garin, zone.calendar().totalDays + 1, () => 0.99);
  assert.equal(st3.rare, undefined);
});

// ------------------------------------------------------------------ messes et offrandes
test('messe : 150 cendres, la Communion redescend de deux morts, une par jour', () => {
  const { zone, msgs, p } = setup();
  p.char.communion = 30; p.char.cendre = 400;
  parle(zone, p, 'aldegonde', null);
  assert.ok(dialogue(msgs).topics.some((t) => t.id === 'messe'));
  parle(zone, p, 'aldegonde', 'messe');
  const ids = dialogue(msgs).replies.map((r) => r.id);
  assert.ok(ids.includes('messe.dire') && ids.includes('messe.offrande'));
  assert.match(dialogue(msgs).replies.find((r) => r.id === 'messe.dire').label, /150 cendres/);
  parle(zone, p, 'aldegonde', 'messe.dire');
  assert.equal(p.char.cendre, 400 - MESSE.prix);
  assert.equal(p.char.communion, 30 - MESSE.communion);
  assert.equal(MESSE.communion, 2 * COMMUNION.mort);
  assert.match(logs(msgs).join('\n'), /La faim desserre les dents/, 'stade franchi : la faim recule');
  // Pas deux messes le même jour.
  parle(zone, p, 'aldegonde', 'messe');
  const ids2 = dialogue(msgs).replies.map((r) => r.id);
  assert.ok(!ids2.includes('messe.dire') && ids2.includes('messe.encore'));
  zone.messe(p, 'messe');
  assert.equal(p.char.cendre, 400 - MESSE.prix, 'refusée par le serveur aussi');
  // Le lendemain, si.
  p.char.messes.jour -= 1;
  zone.messe(p, 'messe');
  assert.equal(p.char.cendre, 400 - 2 * MESSE.prix);
  assert.equal(p.char.communion, 0, 'jamais sous zéro');
});

test('offrande : 30 cendres pour une gorgée de Communion, à volonté ; rien sans cendre', () => {
  const { zone, msgs, p } = setup();
  p.char.communion = 10; p.char.cendre = 70;
  parle(zone, p, 'aldegonde', 'messe');
  parle(zone, p, 'aldegonde', 'messe.offrande');
  assert.equal(p.char.cendre, 70 - OFFRANDE.prix);
  assert.equal(p.char.communion, 10 - OFFRANDE.communion);
  zone.messe(p, 'offrande');
  assert.equal(p.char.cendre, 70 - 2 * OFFRANDE.prix);
  zone.messe(p, 'offrande');
  assert.equal(p.char.cendre, 10, 'plus assez : refusée');
  assert.equal(p.char.communion, 10 - 2 * OFFRANDE.communion);
  parle(zone, p, 'aldegonde', 'messe');
  const ids = dialogue(msgs).replies.map((r) => r.id);
  assert.ok(ids.includes('messe.rien') && !ids.includes('messe.offrande') && !ids.includes('messe.dire'));
});

test('pain bénit : Aldegonde en vend, au prix fixe', () => {
  const { zone, msgs, p } = setup();
  p.char.cendre = 60;
  parle(zone, p, 'aldegonde', 'pain');
  assert.ok(dialogue(msgs).replies.some((r) => r.id === 'pain.prendre'));
  parle(zone, p, 'aldegonde', 'pain.prendre');
  assert.equal(p.char.inventory.pain_benit, 1);
  assert.equal(p.char.cendre, 60 - VALUE.pain_benit);
  assert.equal(zone.acheterVeille(p, 'pain_benit'), undefined, 'plus assez de cendre');
  assert.equal(p.char.inventory.pain_benit, 1);
  assert.equal(zone.acheterVeille(p, 'sel'), false, 'elle ne vend que le pain');
});

// ------------------------------------------------------------------ rachat par Bertil
test('rachat de la dépouille : Bertil la ramène au cimetière contre le tiers de sa cendre', () => {
  assert.equal(prixRachat(300), 100);
  assert.equal(prixRachat(10), RACHAT_MIN);
  assert.deepEqual(partageRachat(300, 0), { prix: 100, surDepouille: 100, enBourse: 0, possible: true });
  assert.deepEqual(partageRachat(10, 5), { prix: 30, surDepouille: 10, enBourse: 20, possible: false });

  const { zone, msgs, p } = setup({ near: 'squelette' });
  p.char.cendre = 300;
  p.char.inventory.sel = 2;
  zone.killPlayer(p);
  const l = zone.depouilleDe(p);
  assert.ok(l && l.cendre === 300 && l.items.sel === 2);
  const loin = { x: l.x, y: l.y };
  parle(zone, p, 'bertil', null);
  assert.ok(dialogue(msgs).topics.some((t) => t.id === 'depouille'));
  parle(zone, p, 'bertil', 'depouille');
  assert.match(dialogue(msgs).text, /Ça fait 100 cendres\./);
  assert.ok(dialogue(msgs).replies.some((r) => r.id === 'depouille.va'));
  parle(zone, p, 'bertil', 'depouille.va');
  assert.equal(l.cendre, 200, 'le tiers pour la peine');
  assert.equal(p.char.cendre, 0);
  assert.equal(l.items.sel, 2, 'il ne l’a pas fouillée');
  assert.ok(Math.hypot(l.x - zone.world.places.cimetiere.x, l.y - zone.world.places.cimetiere.y) < 6, 'au cimetière');
  assert.ok(Math.hypot(l.x - loin.x, l.y - loin.y) > 20);
  assert.ok(l.ownerUntil >= l.expiresAt, 'gardée pour son propriétaire');
  assert.match(logs(msgs).join('\n'), /Bertil ramène votre dépouille au cimetière/);
  // Déjà ramenée : plus de sujet.
  parle(zone, p, 'bertil', null);
  assert.ok(!dialogue(msgs).topics.some((t) => t.id === 'depouille'));
  // On la reprend au cimetière, comme une autre.
  p.x = l.x; p.y = l.y; p.dead = false;
  zone.openLoot(p, l);
  zone.handle(p, { t: 'take', id: l.id, item: 'cendre' });
  assert.equal(p.char.cendre, 200);
});

test('rachat : une dépouille sans cendre se paie de la bourse ; sans de quoi payer, Bertil refuse', () => {
  const { zone, msgs, p } = setup({ near: 'loup' });
  p.char.cendre = 0;
  p.char.inventory.chandelle = 1;
  zone.killPlayer(p);
  const l = zone.depouilleDe(p);
  assert.ok(l);
  parle(zone, p, 'bertil', 'depouille');
  const ids = dialogue(msgs).replies.map((r) => r.id);
  assert.ok(ids.includes('depouille.pas_de_quoi') && !ids.includes('depouille.va'));
  zone.rachatDepouille(p);
  assert.ok(!l.chezBertil, 'refusé par le serveur');
  p.char.cendre = 50;
  zone.rachatDepouille(p);
  assert.ok(l.chezBertil);
  assert.equal(p.char.cendre, 50 - RACHAT_MIN);
});

// ------------------------------------------------------------------ calibrage
test('prix : un achat se compte en niveaux retardés (niveaux 1 à 3)', () => {
  const n2 = coutNiveau(1), n3 = coutNiveau(2);
  assert.equal(n2, 300); assert.equal(n3, 600);
  const kit = VALUE.sel + VALUE.chandelle + VALUE.pierre_aiguiser;
  assert.ok(kit / n2 > 0.3 && kit / n2 < 0.6, `kit d’expédition : ${kit}, ${Math.round((100 * kit) / n2)} % du niveau 2`);
  assert.equal(MESSE.prix, n2 / 2, 'une messe vaut un demi-niveau 2');
  for (const b of PIECES_RARES) assert.ok(VALUE[b + SUFFIXE_RARE] >= n2 * 0.9, `${b} +1 : à peu près un niveau 2 au moins`);
  assert.ok(VALUE.bouclier_p1 < n3, 'un bouclier +1 coûte moins qu’un niveau 3');
});
