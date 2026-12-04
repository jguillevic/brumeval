// Commerce (Fennec, Garin) et réputation du bourg : tout est vérifié par le serveur (or, stock, distance, horaires),
// les prix suivent la réputation, et la réputation bouge avec les quêtes, l'aide et les mauvais choix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { DAY } from '../shared/calendar.js';
import { REP_START, SHOPS, buyPrice, reputationLabel, reputationOf, sellPrice } from '../shared/commerce.js';
import { Zone } from '../server/zone.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const world = buildWorld();

// Le joueur à côté de Fennec, à son échoppe, en plein jour.
function setup(hour = 10) {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(7), startHour: hour });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const fennec = zone.npcs.npcs.get('fennec');
  p.x = fennec.x - 1; p.y = fennec.y; p.path = []; // dans l’échoppe, comme lui
  return { zone, msgs, p, fennec };
}
const shops = (msgs) => msgs.filter((m) => m.t === 'shop');
const logs = (msgs) => msgs.filter((m) => m.t === 'log').map((m) => m.text);
const open = (zone, p) => zone.handle(p, { t: 'talk', id: 'n_fennec', topic: 'commerce' });

test('réputation : 10 au départ, bornée de 1 à 20, avec un libellé', () => {
  assert.equal(reputationOf(buildCharacter(input)), REP_START);
  assert.equal(reputationOf({ reputation: 99 }), 20);
  assert.equal(reputationOf({ reputation: -4 }), 1);
  assert.equal(reputationLabel(2).name, 'Méprisé');
  assert.equal(reputationLabel(10).name, 'Toléré');
  assert.equal(reputationLabel(14).name, 'Respecté');
  assert.equal(reputationLabel(20).name, 'Héros de Cendrefort');
});

test('le sujet « Vos marchandises » ouvre la fenêtre de commerce de Fennec, après sa réplique', () => {
  const { zone, msgs, p } = setup();
  open(zone, p);
  const iDlg = msgs.findIndex((m) => m.t === 'dialogue');
  const iShop = msgs.findIndex((m) => m.t === 'shop');
  assert.ok(iDlg >= 0 && iShop > iDlg, 'la réplique, puis la boutique');
  const s = shops(msgs).at(-1);
  assert.equal(s.id, 'fennec');
  assert.equal(p.openShop, 'fennec');
  assert.deepEqual(s.stock.potion_soins, { n: SHOPS.fennec.stock.potion_soins, price: buyPrice('potion_soins', 10) });
  assert.equal(s.sell.potion_soins.price, sellPrice('potion_soins', 10)); // ce que le joueur porte, avec son prix de rachat
});

test('acheter : la cendre baisse, l’objet passe dans le sac, le stock diminue ; refus si la cendre manque', () => {
  const { zone, msgs, p } = setup();
  open(zone, p);
  const price = buyPrice('potion_soins', 10);
  p.char.cendre = price + 3;
  const before = p.char.inventory.potion_soins ?? 0;
  zone.handle(p, { t: 'buy', shop: 'fennec', item: 'potion_soins' });
  assert.equal(p.char.cendre, 3);
  assert.equal(p.char.inventory.potion_soins, before + 1);
  assert.equal(shops(msgs).at(-1).stock.potion_soins.n, SHOPS.fennec.stock.potion_soins - 1);
  // Plus assez d'or : rien ne bouge.
  zone.handle(p, { t: 'buy', shop: 'fennec', item: 'potion_soins' });
  assert.equal(p.char.cendre, 3);
  assert.equal(p.char.inventory.potion_soins, before + 1);
  assert.match(logs(msgs).at(-1), /il vous faut/);
  // Un objet qu'il n'a pas : refusé.
  p.char.cendre = 100;
  zone.handle(p, { t: 'buy', shop: 'fennec', item: 'clochette' });
  assert.equal(p.char.inventory.clochette, undefined);
  assert.equal(p.char.cendre, 100);
});

test('vendre : le butin se revend moins cher ; objets de quête et refus du marchand', () => {
  const { zone, msgs, p } = setup();
  open(zone, p);
  p.char.inventory.dent_loup = 2;
  p.char.inventory.tablier_aubin = 1;
  p.char.inventory.eclat_cloche = 1;
  const gold0 = p.char.cendre;
  zone.handle(p, { t: 'sell', shop: 'fennec', item: 'dent_loup' });
  const price = sellPrice('dent_loup', 10);
  assert.ok(price < buyPrice('dent_loup', 10), 'rachat plus bas que la vente');
  assert.equal(p.char.cendre, gold0 + price);
  assert.equal(p.char.inventory.dent_loup, 1);
  assert.equal(shops(msgs).at(-1).stock.dent_loup.n, 1, 'le marchand le revend');
  // Objet de quête : jamais.
  zone.handle(p, { t: 'sell', shop: 'fennec', item: 'tablier_aubin' });
  assert.equal(p.char.inventory.tablier_aubin, 1);
  assert.ok(shops(msgs).at(-1).sell.tablier_aubin.no);
  // Fennec ne touche pas au bronze du Glas ; Garin, si.
  zone.handle(p, { t: 'sell', shop: 'fennec', item: 'eclat_cloche' });
  assert.equal(p.char.inventory.eclat_cloche, 1);
  assert.equal(p.char.cendre, gold0 + price);
});

test('trop loin, ou boutique fermée : refus, et la fenêtre se ferme', () => {
  const { zone, msgs, p, fennec } = setup();
  open(zone, p);
  p.char.cendre = 100;
  p.x = fennec.x - 8;
  zone.handle(p, { t: 'buy', shop: 'fennec', item: 'sel' });
  assert.equal(p.char.cendre, 100);
  assert.equal(p.char.inventory.sel, undefined);
  assert.equal(shops(msgs).at(-1).closed, true);
  assert.equal(p.openShop, null);
  // Sans passer par le dialogue, pas de commerce.
  p.x = fennec.x - 1;
  zone.handle(p, { t: 'buy', shop: 'fennec', item: 'sel' });
  assert.equal(p.char.cendre, 100);
  // La nuit, Fennec est à l'auberge : il ne commerce pas.
  const night = setup(23);
  const n = night.zone.npcs.npcs.get('fennec');
  night.p.x = n.x + 1; night.p.y = n.y;
  night.zone.openShop(night.p, 'fennec');
  assert.equal(night.p.openShop, null);
  assert.match(logs(night.msgs).at(-1), /à cette heure/);
});

test('prix selon la réputation : un héros paie moins, un homme mal vu paie plus', () => {
  assert.ok(buyPrice('potion_soins', 20) < buyPrice('potion_soins', 10));
  assert.ok(buyPrice('potion_soins', 4) > buyPrice('potion_soins', 10));
  assert.ok(sellPrice('os_grave', 20) > sellPrice('os_grave', 4));
  for (const rep of [1, 5, 10, 15, 20]) for (const id of ['potion_soins', 'dent_loup', 'chandelle', 'clochette']) {
    assert.ok(sellPrice(id, rep) < buyPrice(id, rep), `${id} à ${rep} : on ne s'enrichit pas en achetant pour revendre`);
  }
  const { zone, msgs, p } = setup();
  p.char.reputation = 18;
  open(zone, p);
  assert.equal(shops(msgs).at(-1).stock.potion_soins.price, buyPrice('potion_soins', 18));
  // Méprisé : la boutique reste fermée.
  p.char.reputation = 2;
  zone.handle(p, { t: 'closeShop' });
  zone.openShop(p, 'fennec');
  assert.equal(p.openShop, null);
});

test('la réputation monte avec une quête accomplie, et baisse une seule fois en vexant Garin', () => {
  const { zone, msgs, p } = setup();
  zone.quests.start(p, 'loups');
  zone.quests.finish(p, 'loups');
  assert.equal(p.char.reputation, REP_START + 1);
  assert.ok(logs(msgs).some((t) => /Réputation du bourg : \+1/.test(t)));
  const vexe = [{ flag: 'garin_vexe' }, { rep: -2, once: 'garin_vexe' }];
  zone.quests.apply(p, vexe);
  zone.quests.apply(p, vexe);
  assert.equal(p.char.reputation, REP_START - 1);
});

test('le stock se renouvelle un peu chaque jour de jeu', () => {
  const { zone, p } = setup();
  open(zone, p);
  p.char.cendre = 1000;
  for (let i = 0; i < 5; i++) zone.handle(p, { t: 'buy', shop: 'fennec', item: 'potion_soins' });
  assert.equal(zone.shopStock('fennec').potion_soins, 0);
  zone.clock += DAY;
  assert.equal(zone.shopStock('fennec').potion_soins, 1);
  zone.clock += 10 * DAY;
  assert.equal(zone.shopStock('fennec').potion_soins, SHOPS.fennec.stock.potion_soins);
});

test('Garin à la forge rachète le bronze du Glas', () => {
  const zone = new Zone('t', world, { onSave: () => {}, rng: rng(3), startHour: 10 });
  const msgs = [];
  const p = zone.addPlayer(buildCharacter(input), (m) => msgs.push(m));
  const garin = zone.npcs.npcs.get('garin');
  p.x = garin.x + 0.5; p.y = garin.y; p.path = [];
  p.char.inventory.eclat_cloche = 1;
  zone.handle(p, { t: 'talk', id: 'n_garin', topic: 'commerce' });
  assert.equal(p.openShop, 'garin');
  const gold0 = p.char.cendre;
  zone.handle(p, { t: 'sell', shop: 'garin', item: 'eclat_cloche' });
  assert.equal(p.char.cendre, gold0 + sellPrice('eclat_cloche', 10));
  assert.equal(p.char.inventory.eclat_cloche, undefined);
});

test('les armes de jet s’achètent : l’arc chez Fennec, l’arbalète chez Garin', async () => {
  const { SHOPS, VALUE } = await import('../shared/commerce.js');
  assert.ok(SHOPS.fennec.stock.arc_court >= 1);
  assert.ok(SHOPS.garin.stock.arbalete_legere >= 1);
  assert.ok(VALUE.arc_court > 0 && VALUE.arbalete_legere > 0, 'elles ont un prix (et se revendent)');
});
