// Partie en ligne : code de partie, limite de 16, import de personnage, protocole (compression de l'état),
// et hôte complet relié à des invités par un faux canal en mémoire (sans réseau).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter, levelForXp } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import {
  CODE_ALPHABET, FloodGuard, MAX_CENDRE, MAX_CHAR_BYTES, MAX_PLAYERS, PROTOCOL, StateDecoder, StateEncoder, formatCode, generateCode,
  joinRefusal, keepLocal, nearbyState, normalizeCode, peerIdFor, setAside, validateImport,
} from '../shared/online.js';
import { JOIN_TIMEOUT, MAX_PENDING, OnlineHost } from '../client/online/host.js';

const base = (name) => ({ name, species: 'humain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } });

// Faux canal : deux extrémités reliées en mémoire, livraison asynchrone et ordonnée comme un DataChannel fiable.
function channel(peer = null) {
  const mk = () => ({ h: { message: [], close: [] }, closed: false, sent: [] });
  const a = mk(), b = mk();
  const end = (me, other) => ({
    send(text) { if (me.closed) return; me.sent.push(text); queueMicrotask(() => other.h.message.forEach((f) => f(text))); },
    close() { for (const x of [me, other]) if (!x.closed) { x.closed = true; queueMicrotask(() => x.h.close.forEach((f) => f())); } },
    on(ev, f) { me.h[ev].push(f); },
    inbox: [], sent: me.sent, peer,
  });
  const ea = end(a, b), eb = end(b, a);
  eb.on('message', (t) => eb.inbox.push(JSON.parse(t)));
  return [ea, eb]; // [côté hôte, côté invité]
}
const flush = () => new Promise((r) => setTimeout(r, 0));

function makeHost(opts = {}) {
  const zone = new Zone('test', buildWorld(), { isGM: (p) => p === hostPlayer });
  const hostPlayer = zone.addPlayer(buildCharacter(base('Hôtesse')), () => {});
  zone.onSave = (c) => host.saveGuest(c);
  const host = new OnlineHost({ zone, hostName: () => 'Hôtesse', ...opts });
  return { zone, host, hostPlayer };
}
async function joinGuest(host, name, char = buildCharacter(base(name)), { peer = null, v = PROTOCOL } = {}) {
  const [hostSide, guestSide] = channel(peer);
  host.accept(hostSide);
  guestSide.send(JSON.stringify({ t: 'join', v, char }));
  await flush();
  return { conn: guestSide, hostSide };
}

test('code de partie : 6 caractères sans ambiguïté, saisie tolérante', () => {
  for (let i = 0; i < 200; i++) {
    const c = generateCode();
    assert.equal(c.length, 6);
    for (const ch of c) assert.ok(CODE_ALPHABET.includes(ch));
  }
  for (const bad of '0O1IL2Z5S8BUVG6') assert.ok(!CODE_ALPHABET.includes(bad), bad);
  assert.equal(normalizeCode(' acd-efh '), 'ACDEFH');
  assert.equal(normalizeCode('ACD EFH'), 'ACDEFH');
  assert.equal(normalizeCode('AC0EFH'), null);   // zéro : jamais produit
  assert.equal(normalizeCode('ACDEF'), null);
  assert.equal(formatCode('ACDEFH'), 'ACD-EFH');
  assert.equal(peerIdFor('ACDEFH'), 'brumeval-v1-acdefh');
});

test('limite de 16 joueurs, hôte compris', () => {
  assert.equal(MAX_PLAYERS, 16);
  assert.equal(joinRefusal(15), null);
  assert.match(joinRefusal(16), /complète/);
});

// Personnage d'avant la cendre (shared/migrations.js) : de l'or et de l'XP, ni cendre ni numéro de version.
function ancien(c, xp, gold) {
  const { cendre: _c, v: _v, ...reste } = c;
  return { ...reste, level: levelForXp(xp), xp, gold };
}

test('import de personnage : progression gardée, valeurs impossibles refusées', () => {
  const c = ancien(buildCharacter(base('Ysolde')), 1000, 57);
  Object.assign(c, { inventory: { potion_soins: 3, objet_inconnu: 2 }, hp: 999, notes: ['inconnu'], flags: { reveil_fini: true, x: 'non' } });
  c.scores.for = 30; // triche grossière : les scores sont recalculés à partir de la création
  const v = validateImport(c);
  assert.ok(v.ok, v.errors.join());
  assert.equal(v.char.level, 3);
  assert.equal(v.char.cendre, (1000 - 900) + 57 * 10, 'XP au-delà du niveau 3 et or, convertis en cendre');
  assert.equal(v.char.xp, undefined);
  assert.equal(v.char.gold, undefined);
  assert.equal(v.char.scores.for, 17);
  assert.deepEqual(v.char.inventory, { potion_soins: 3 });
  assert.ok(v.char.hp < 999 && v.char.hp > 0);
  assert.deepEqual(v.char.notes, []);
  assert.deepEqual(v.char.flags, { reveil_fini: true });

  const cheat = buildCharacter(base('Ysolde'));
  cheat.baseScores = { for: 15, dex: 15, con: 15, int: 15, sag: 15, cha: 15 };
  assert.equal(validateImport(cheat).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), gold: -5 }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), xp: '9999' }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), cendre: -1 }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), cendre: 'beaucoup' }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), level: 21 }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), inventory: { potion_soins: 1e9 } }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), cls: 'dieu' }).ok, false);
  assert.equal(validateImport(null).ok, false);
});

test('protocole : l\'état compressé se reconstruit à l\'identique', () => {
  const zone = new Zone('t', buildWorld());
  const states = [];
  const p = zone.addPlayer(buildCharacter(base('Aldric')), (m) => { if (m.t === 'state') states.push(m); });
  zone.handle(p, { t: 'move', x: p.x + 8, y: p.y + 3 });
  for (let i = 0; i < 60; i++) zone.tick(0.1);
  const enc = new StateEncoder(), dec = new StateDecoder();
  let full = 0, delta = 0;
  for (const s of states) {
    const wire = JSON.parse(JSON.stringify(enc.encode(s)));
    const out = dec.decode(wire);
    const norm = (x) => { const o = JSON.parse(JSON.stringify(x)); for (const k of ['players', 'monsters', 'loot', 'npcs', 'lore']) o[k]?.sort((a, b) => String(a.id).localeCompare(String(b.id))); return o; };
    assert.deepEqual(norm(out), norm(s));
    full += JSON.stringify(s).length; delta += JSON.stringify(wire).length;
  }
  assert.ok(delta < full / 4, `compression insuffisante : ${delta} contre ${full}`);
});

test('visibilité : seules les entités proches partent vers un invité', () => {
  const st = { t: 'state', players: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 300, y: 0 }], monsters: [{ id: 'm1', x: 10, y: 10 }, { id: 'm2', x: 200, y: 5 }], loot: [], npcs: [{ id: 'n1', x: 49, y: -49 }] };
  const n = nearbyState(st, 0, 0);
  assert.equal(n.players.length, 2);
  assert.deepEqual(n.monsters.map((m) => m.id), ['m1']);
  assert.deepEqual(n.npcs.map((m) => m.id), ['n1']);
});

test('hôte : un invité rejoint, joue, est sauvegardé chez lui à la déconnexion', async () => {
  const { zone, host } = makeHost();
  const g = await joinGuest(host, 'Corbin');
  assert.ok(g.conn.inbox.some((m) => m.t === 'hello' && m.max === 16));
  assert.ok(g.conn.inbox.some((m) => m.t === 'welcome'));
  assert.equal(zone.players.size, 2);
  const guestPlayer = [...zone.players.values()].find((p) => p.char.name === 'Corbin');
  // L'invité gagne de la cendre, puis quitte.
  const avant = guestPlayer.char.cendre;
  zone.gainCendre(guestPlayer, 120);
  zone.tick(0.1);
  await flush();
  assert.ok(g.conn.inbox.some((m) => m.t === 'sd' && m.k === 1)); // première image complète
  assert.ok(g.conn.inbox.some((m) => m.t === 'self' && m.char.cendre === avant + 120));
  g.conn.send(JSON.stringify({ t: 'leave' }));
  await flush(); await flush();
  assert.equal(zone.players.size, 1);
  const save = g.conn.inbox.filter((m) => m.t === 'save').at(-1);
  assert.equal(save.char.cendre, avant + 120);
  assert.deepEqual(host.roster(), []);
  host.closeAll();
});

test('hôte : les invités ne sont pas MJ, le nom est unique, l\'exclusion renvoie la sauvegarde', async () => {
  const { zone, host, hostPlayer } = makeHost();
  const g = await joinGuest(host, 'Corbin');
  g.conn.send(JSON.stringify({ t: 'chat', text: '/meteo orage' }));
  await flush();
  assert.ok(g.conn.inbox.some((m) => m.t === 'log' && /Seul un MJ/.test(m.text)));
  zone.handle(hostPlayer, { t: 'chat', text: '/meteo orage' });
  assert.equal(zone.weather.type, 'orage');

  const twin = await joinGuest(host, 'Corbin');
  assert.ok(twin.conn.inbox.some((m) => m.t === 'error' && /déjà dans la partie/.test(m.error)));

  const id = host.roster().find((r) => r.name === 'Corbin').id;
  host.kick(id);
  await flush();
  const kinds = g.conn.inbox.map((m) => m.t);
  assert.ok(kinds.lastIndexOf('save') < kinds.lastIndexOf('kicked'));
  assert.equal([...zone.players.values()].filter((p) => p.char.name === 'Corbin').length, 0);
  host.closeAll();
});

test('le 17e joueur reçoit un refus poli', async () => {
  const { zone, host } = makeHost();
  const guests = [];
  for (let i = 0; i < 15; i++) guests.push(await joinGuest(host, `Invite ${'abcdefghijklmno'[i]}`));
  assert.equal(zone.players.size, 16);
  const extra = await joinGuest(host, 'Retardataire');
  const refused = extra.conn.inbox.find((m) => m.t === 'refused');
  assert.ok(refused, 'refus attendu');
  assert.match(refused.error, /complète/);
  assert.equal(zone.players.size, 16);
  // Une place se libère : le suivant entre.
  guests[0].conn.close();
  await flush(); await flush();
  const next = await joinGuest(host, 'Patient');
  assert.ok(next.conn.inbox.some((m) => m.t === 'welcome'));
  host.closeAll();
});

test('débit : 16 joueurs à 10 Hz, octets envoyés par invité', async () => {
  const { zone, host } = makeHost();
  const guests = [];
  for (let i = 0; i < 15; i++) guests.push(await joinGuest(host, `Invite ${'abcdefghijklmno'[i]}`));
  host.takeBytes();
  for (const g of guests) g.hostSide.sent.length = 0;
  // 10 secondes : tout le monde se déplace sans arrêt (pire cas raisonnable).
  for (let t = 0; t < 100; t++) {
    if (t % 10 === 0) for (const p of zone.players.values()) zone.handle(p, { t: 'move', x: p.x + (zone.rng() * 16 - 8), y: p.y + (zone.rng() * 16 - 8) });
    zone.tick(0.1);
  }
  const bytes = guests.map((g) => g.hostSide.sent.reduce((n, s) => n + Buffer.byteLength(s), 0) / 10);
  const avg = bytes.reduce((a, b) => a + b, 0) / bytes.length;
  console.log(`  débit moyen par invité : ${(avg / 1024).toFixed(1)} ko/s ; total hôte (15 invités) : ${(avg * 15 / 1024).toFixed(0)} ko/s`);
  assert.ok(avg < 20 * 1024, `trop de données : ${avg} o/s`);
  // Puis 10 secondes à l'arrêt (exploration calme, discussion) : seuls PNJ, créatures et horloge bougent.
  for (const p of zone.players.values()) p.path = [];
  zone.tick(0.1);
  for (const g of guests) g.hostSide.sent.length = 0;
  for (let t = 0; t < 100; t++) zone.tick(0.1);
  const idle = guests.reduce((n, g) => n + g.hostSide.sent.reduce((k, s) => k + Buffer.byteLength(s), 0), 0) / guests.length / 10;
  console.log(`  à l'arrêt : ${(idle / 1024).toFixed(1)} ko/s par invité`);
  assert.ok(idle < avg);
  host.closeAll();
});

// ------------------------------------------------------------------ lot 4 de la revue du POC (réseau)

test('reseau-1 : version dérivée du contenu, refus explicite si elle diffère', async () => {
  assert.match(PROTOCOL, /^1\.[0-9a-z]+$/);
  const { zone, host } = makeHost();
  const g = await joinGuest(host, 'Corbin', undefined, { v: 1 }); // ancienne version : PROTOCOL_VERSION seul
  assert.ok(g.conn.inbox.some((m) => m.t === 'hello' && m.v === PROTOCOL));
  const err = g.conn.inbox.find((m) => m.t === 'error');
  assert.match(err.error, /version du jeu diffère/);
  assert.equal(zone.players.size, 1);
  host.closeAll();
});

test('reseau-1 : l\'invité ne perd jamais un objet que l\'hôte n\'a pas repris', () => {
  const mine = buildCharacter(base('Ysolde'));
  Object.assign(mine, { inventory: { ...mine.inventory, amulette_du_futur: 1, potion_soins: 3 }, futurChamp: { a: 1 } });
  mine.equipment.cou = { id: 'collier_du_futur' };
  const v = validateImport(mine);
  assert.ok(v.ok, v.errors.join());
  assert.equal(v.char.inventory.amulette_du_futur, undefined);
  const aside = setAside(mine, v.char);
  assert.deepEqual(aside.items, { amulette_du_futur: 1, collier_du_futur: 1 });
  // Plus tard, l'hôte renvoie le personnage : une potion bue, de l'or gagné. Ce qui a été mis de côté revient.
  const later = { ...v.char, cendre: v.char.cendre + 5, inventory: { ...v.char.inventory, potion_soins: 2 } };
  const stored = keepLocal(later, aside);
  assert.equal(stored.inventory.amulette_du_futur, 1);
  assert.equal(stored.inventory.collier_du_futur, 1);
  assert.equal(stored.inventory.potion_soins, 2); // ce qui a été consommé en jeu n'est pas rendu
  assert.equal(stored.cendre, later.cendre);
  assert.deepEqual(stored.futurChamp, { a: 1 });
  assert.equal(later.inventory.amulette_du_futur, undefined); // la copie de l'hôte n'est pas modifiée
});

test('reseau-2 : liste blanche de champs, cendre plafonnée, piles plausibles, quêtes et drapeaux vérifiés', () => {
  const c = buildCharacter(base('Ysolde'));
  Object.assign(c, {
    level: 20, cendre: MAX_CENDRE * 2, isAdmin: true, reputation: 99,
    inventory: { tablier_aubin: 1, meche_cousue: 1, potion_soins: 4 },
    flags: { reveil_fini: true, invente: true }, repDone: { garin_vexe: true, faux: true },
  });
  const v = validateImport(c);
  assert.ok(v.ok, v.errors.join());
  assert.equal(v.char.cendre, MAX_CENDRE);
  assert.equal(v.char.level, 20);
  assert.equal(v.char.isAdmin, undefined);
  assert.equal(v.char.reputation, 20);
  assert.deepEqual(v.char.flags, { reveil_fini: true });
  assert.deepEqual(v.char.repDone, { garin_vexe: true });
  // Objets de quête sans la quête qui les donne : ignorés.
  assert.deepEqual(v.char.inventory, { potion_soins: 4 });
  // Avec la quête commencée, ils passent (un exemplaire).
  const q = { ...c, quests: { tablier: { s: 'chercher', st: 'actif' }, qui_me_pleure: { s: 'soldat_appentis', st: 'actif' } } };
  const vq = validateImport(q);
  assert.ok(vq.ok, vq.errors.join());
  assert.equal(vq.char.inventory.tablier_aubin, 1);
  assert.equal(validateImport({ ...q, inventory: { tablier_aubin: 2 } }).ok, false);
  // Ancienne sauvegarde : XP et or démesurés deviennent une cendre plafonnée, elle aussi.
  const vieux = validateImport(ancien(buildCharacter(base('Ysolde')), 355000 * 2, 1_000_000));
  assert.ok(vieux.ok, vieux.errors.join());
  assert.equal(vieux.char.level, 20);
  assert.equal(vieux.char.cendre, MAX_CENDRE);
  // Piles : bornes plausibles.
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), inventory: { potion_soins: 999 } }).ok, false);
  // Le portrait choisi suit le personnage.
  const port = buildCharacter(base('Ysolde'));
  assert.equal(validateImport(port).char.portrait, port.portrait);
});

test('reseau-2 : un personnage bien avancé passe l\'import sans rien perdre d\'importé', () => {
  const zone = new Zone('t', buildWorld());
  const p = zone.addPlayer(buildCharacter(base('Aldric')), () => {});
  zone.gainCendre(p, 3000);
  p.char.level = 4;
  Object.assign(p.char, { reputation: 12, chapter: 'I', almsDay: 3, met: { aldegonde: true }, communion: 12 });
  const before = JSON.parse(JSON.stringify(p.char));
  const v = validateImport(before);
  assert.ok(v.ok, v.errors.join());
  for (const k of ['v', 'cendre', 'level', 'inventory', 'reputation', 'chapter', 'almsDay', 'met', 'communion', 'portrait']) {
    assert.deepEqual(v.char[k], before[k], k);
  }
  assert.deepEqual(setAside(before, v.char).items, {});
});

test('reseau-4 : une bascule de pause par seconde, chat limité, ligne répétée ignorée', async () => {
  let t = 0;
  const f = new FloodGuard(() => t);
  assert.equal(f.check({ t: 'pause' }), null);
  assert.match(f.check({ t: 'pause' }), /une pause par seconde/);
  t += 1000;
  assert.equal(f.check({ t: 'pause' }), null);
  assert.match(f.check({ t: 'chat', text: '/pause' }), /une pause par seconde/);
  let passed = 0;
  for (let i = 0; i < 40; i++) if (!f.check({ t: 'chat', text: `ligne ${i}` })) passed++;
  assert.ok(passed <= 5, `${passed} lignes passées d'un coup`);
  t += 2000;
  assert.equal(f.check({ t: 'chat', text: 'bonjour' }), null);
  assert.match(f.check({ t: 'chat', text: 'bonjour' }), /déjà envoyé/);
  assert.equal(f.check({ t: 'move', x: 1, y: 1 }), null); // le reste n'est pas concerné

  // Avec l'hôte : 40 bascules et 40 lignes de chat d'un invité n'atteignent presque pas les autres.
  const { zone, host } = makeHost();
  const a = await joinGuest(host, 'Corbin');
  const b = await joinGuest(host, 'Ysolde');
  b.conn.inbox.length = 0;
  for (let i = 0; i < 40; i++) {
    a.conn.send(JSON.stringify({ t: 'pause' }));
    a.conn.send(JSON.stringify({ t: 'chat', text: 'a'.repeat(150) + i }));
  }
  await flush();
  const seen = b.conn.inbox.filter((m) => m.t === 'chat' || m.t === 'pause').length;
  assert.ok(seen <= 8, `${seen} messages reçus par l'autre invité`);
  assert.ok(a.conn.inbox.some((m) => m.t === 'log' && /Doucement/.test(m.text)));
  assert.equal(zone.pause.paused, true); // une seule bascule est passée
  host.closeAll();
});

test('reseau-5 : l\'exclu ne revient pas, fermeture aux nouveaux, places en attente limitées', async () => {
  let now = 0;
  const { host } = makeHost({ now: () => now });
  const g = await joinGuest(host, 'Corbin', undefined, { peer: 'pair-corbin' });
  host.kick(host.roster()[0].id);
  await flush();
  // Même pair : refusé dès la connexion. Autre pair, même personnage : refusé à l'arrivée.
  const again = await joinGuest(host, 'Corbin', undefined, { peer: 'pair-corbin' });
  assert.match(again.conn.inbox.find((m) => m.t === 'refused').error, /exclu/);
  const other = await joinGuest(host, 'Corbin', undefined, { peer: 'autre' });
  assert.ok(other.conn.inbox.some((m) => m.t === 'kicked' && /exclu/.test(m.error)));
  assert.ok(!other.conn.inbox.some((m) => m.t === 'welcome'));
  host.unbanAll();
  const back = await joinGuest(host, 'Corbin', undefined, { peer: 'pair-corbin' });
  assert.ok(back.conn.inbox.some((m) => m.t === 'welcome'));
  void g;

  host.setClosed(true);
  const late = await joinGuest(host, 'Retardataire');
  assert.match(late.conn.inbox.find((m) => m.t === 'refused').error, /fermé la partie/);
  host.setClosed(false);

  // Connexions qui ne choisissent jamais de personnage : MAX_PENDING au plus, renvoyées au bout de JOIN_TIMEOUT.
  const idle = [];
  for (let i = 0; i < MAX_PENDING + 2; i++) { const [h, gs] = channel(); host.accept(h); idle.push(gs); }
  await flush();
  assert.equal(idle.filter((c) => c.inbox.some((m) => m.t === 'refused')).length, 2);
  assert.equal(JOIN_TIMEOUT, 60);
  now += (JOIN_TIMEOUT + 1) * 1000;
  for (const c of idle) c.send(JSON.stringify({ t: 'ping' })); // toujours là, mais sans personnage
  await flush();
  host.housekeeping();
  await flush();
  assert.equal(host.pending(), 0);
  assert.ok(idle[0].inbox.some((m) => m.t === 'kicked' && /Délai/.test(m.error)));
  host.closeAll();
});

test('reseau-9 : une fiche trop lourde reçoit une erreur explicite', async () => {
  const { host } = makeHost();
  const big = buildCharacter(base('Corbin'));
  big.heard = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`replique_numero_${i}`, true])); // ~30 Ko
  const size = JSON.stringify(big).length;
  assert.ok(size > 16 * 1024 && size < MAX_CHAR_BYTES, `taille ${size}`);
  const ok = await joinGuest(host, 'Corbin', big);
  assert.ok(ok.conn.inbox.some((m) => m.t === 'welcome'), 'une fiche de 16 à 32 Ko passe');
  big.name = 'Ysolde';
  big.heard = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`replique_numero_${i}_longue`, true]));
  const tooBig = await joinGuest(host, 'Ysolde', big);
  const err = tooBig.conn.inbox.find((m) => m.t === 'error');
  assert.match(err?.error ?? '', /trop volumineuse/);
  host.closeAll();
});

test('reseau-5 : un invité qui choisit son personnage sans rien envoyer garde sa place jusqu\'au délai', async () => {
  let now = 0;
  const { host } = makeHost({ now: () => now });
  const [h, gs] = channel();
  host.accept(h);
  now += 30_000; // bien plus que le silence toléré en jeu (15 s)
  host.housekeeping();
  await flush();
  assert.equal(host.pending(), 1);
  assert.ok(!gs.inbox.some((m) => m.t === 'kicked'));
  now += JOIN_TIMEOUT * 1000;
  host.housekeeping();
  await flush();
  assert.equal(host.pending(), 0);
  host.closeAll();
});
