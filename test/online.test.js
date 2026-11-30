// Partie en ligne : code de partie, limite de 16, import de personnage, protocole (compression de l'état),
// et hôte complet relié à des invités par un faux canal en mémoire (sans réseau).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../shared/rules.js';
import { buildWorld } from '../shared/map.js';
import { Zone } from '../server/zone.js';
import {
  CODE_ALPHABET, MAX_PLAYERS, StateDecoder, StateEncoder, formatCode, generateCode, joinRefusal, nearbyState, normalizeCode, peerIdFor, validateImport,
} from '../shared/online.js';
import { OnlineHost } from '../client/online/host.js';

const base = (name) => ({ name, species: 'humain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } });

// Faux canal : deux extrémités reliées en mémoire, livraison asynchrone et ordonnée comme un DataChannel fiable.
function channel() {
  const mk = () => ({ h: { message: [], close: [] }, closed: false, sent: [] });
  const a = mk(), b = mk();
  const end = (me, other) => ({
    send(text) { if (me.closed) return; me.sent.push(text); queueMicrotask(() => other.h.message.forEach((f) => f(text))); },
    close() { for (const x of [me, other]) if (!x.closed) { x.closed = true; queueMicrotask(() => x.h.close.forEach((f) => f())); } },
    on(ev, f) { me.h[ev].push(f); },
    inbox: [], sent: me.sent,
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
async function joinGuest(host, name, char = buildCharacter(base(name))) {
  const [hostSide, guestSide] = channel();
  host.accept(hostSide);
  guestSide.send(JSON.stringify({ t: 'join', v: 1, char }));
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

test('import de personnage : progression gardée, valeurs impossibles refusées', () => {
  const c = buildCharacter(base('Ysolde'));
  Object.assign(c, { xp: 1000, gold: 57, inventory: { potion_soins: 3, objet_inconnu: 2 }, hp: 999, notes: ['inconnu'], flags: { vu: true, x: 'non' } });
  c.scores.for = 30; // triche grossière : les scores sont recalculés à partir de la création
  const v = validateImport(c);
  assert.ok(v.ok, v.errors.join());
  assert.equal(v.char.level, 3);
  assert.equal(v.char.gold, 57);
  assert.equal(v.char.scores.for, 17);
  assert.deepEqual(v.char.inventory, { potion_soins: 3 });
  assert.ok(v.char.hp < 999 && v.char.hp > 0);
  assert.deepEqual(v.char.notes, []);
  assert.deepEqual(v.char.flags, { vu: true });

  const cheat = buildCharacter(base('Ysolde'));
  cheat.baseScores = { for: 15, dex: 15, con: 15, int: 15, sag: 15, cha: 15 };
  assert.equal(validateImport(cheat).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), gold: -5 }).ok, false);
  assert.equal(validateImport({ ...buildCharacter(base('Ysolde')), xp: '9999' }).ok, false);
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
  // L'invité gagne de l'or et de l'XP, puis quitte.
  guestPlayer.char.gold += 40;
  zone.gainXp(guestPlayer, 120);
  zone.tick(0.1);
  await flush();
  assert.ok(g.conn.inbox.some((m) => m.t === 'sd' && m.k === 1)); // première image complète
  assert.ok(g.conn.inbox.some((m) => m.t === 'self' && m.char.xp === 120));
  g.conn.send(JSON.stringify({ t: 'leave' }));
  await flush(); await flush();
  assert.equal(zone.players.size, 1);
  const save = g.conn.inbox.filter((m) => m.t === 'save').at(-1);
  assert.equal(save.char.gold, 50);
  assert.equal(save.char.xp, 120);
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
