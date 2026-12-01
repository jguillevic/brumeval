// Test de bout en bout de la partie en ligne (Playwright + Chromium), sans Internet :
// la mise en relation passe par le relais local (scripts/signal-test.mjs), la liaison de jeu est un vrai
// DataChannel WebRTC entre contextes de navigateur distincts (stockages séparés, comme sur des machines différentes).
//   npm run build:web
//   (cd dist-web && python3 -m http.server 8123) &  node scripts/signal-test.mjs 9000 &
//   node scripts/e2e-en-ligne.mjs [dossier-captures]
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/node-tools/node_modules/playwright'); }

const BASE = process.env.BASE ?? 'http://localhost:8123/';
const SIGNAL = process.env.SIGNAL ?? 'localhost:9000';
const SHOTS = process.argv[2] ?? null;
const URL_JEU = `${BASE}?debug&signal=${SIGNAL}`;

const ok = (cond, msg) => { if (!cond) throw new Error(`ÉCHEC : ${msg}`); console.log(`  ✓ ${msg}`); };
const browser = await playwright.chromium.launch({
  // Sans GPU : Phaser passe en rendu Canvas (le WebGL logiciel bloque la page en mode sans affichage).
  // Adresses IP locales en clair dans les candidats ICE (pas de mDNS) pour relier les contextes entre eux.
  args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-gpu', '--disable-software-rasterizer'],
});

async function openPage(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [${name}] erreur de page : ${e.message}`));
  await page.goto(URL_JEU);
  await page.waitForSelector('#mode-solo');
  return { ctx, page, name };
}

async function createChar(page, name, cls) {
  await page.click('.tabs button[data-tab=create]');
  if (cls) await page.click(`#class-choices button:has-text("${cls}")`);
  await page.fill('#create-form input[name=name]', name);
  await page.click('#create-form button[type=submit]');
  await page.waitForSelector('#hud:not(.hidden)', { timeout: 20000 });
}

async function join(page, code, name, cls) {
  await page.fill('#join-code', code);
  await page.click('#join-form button');
  await page.waitForSelector('#mode-banner:not(.hidden)', { timeout: 25000 });
  await createChar(page, name, cls);
}

const save = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(`brumeval-perso-${JSON.parse(localStorage.getItem('brumeval-parties')).current}`)));

try {
  console.log('1. Hôte');
  const H = await openPage('hôte');
  if (SHOTS) await H.page.screenshot({ path: `${SHOTS}/accueil-en-ligne.png` });
  await H.page.click('#mode-host');
  await createChar(H.page, 'Aldric', 'Guerrier');
  await H.page.waitForSelector('#party-code', { timeout: 20000 });
  const code = (await H.page.textContent('#party-code')).trim();
  ok(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(code), `code de partie affiché : ${code}`);

  console.log('2. Deux invités rejoignent');
  const B = await openPage('invité B');
  await B.page.fill('#join-code', code.toLowerCase().replace('-', ' '));
  if (SHOTS) await B.page.screenshot({ path: `${SHOTS}/accueil-rejoindre.png` });
  await join(B.page, code, 'Ysolde', 'Magicien');
  const C = await openPage('invité C');
  await join(C.page, code, 'Corbin', 'Clerc');
  await H.page.waitForFunction(() => window.__zone.players.size === 3);
  ok(true, '3 joueurs dans la zone de l\'hôte');
  const roster = await H.page.$$eval('#party .party-list li', (li) => li.map((x) => x.textContent));
  ok(roster.length === 3 && roster.some((t) => t.includes('Ysolde')), `liste des joueurs chez l'hôte : ${roster.join(' | ')}`);

  console.log('3. Ils se voient bouger');
  const ids = await H.page.evaluate(() => Object.fromEntries([...window.__zone.players.values()].map((p) => [p.char.name, p.id])));
  const posIn = (page, id) => page.evaluate((i) => { const p = window.__online?.state?.players.find((x) => x.id === i) ?? [...(window.__zone?.players.values() ?? [])].find((x) => x.id === i); return p && { x: p.x, y: p.y }; }, id);
  const b0 = await posIn(C.page, ids.Ysolde);
  // L'invité B clique sur le sol, un peu à droite de son personnage.
  await B.page.mouse.click(640 + 120, 400 + 40);
  await B.page.waitForTimeout(2500);
  const b1h = await posIn(H.page, ids.Ysolde), b1c = await posIn(C.page, ids.Ysolde);
  ok(Math.hypot(b1h.x - b0.x, b1h.y - b0.y) > 1, `B s'est déplacé chez l'hôte (${b0.x.toFixed(1)},${b0.y.toFixed(1)} → ${b1h.x.toFixed(1)},${b1h.y.toFixed(1)})`);
  ok(Math.hypot(b1c.x - b1h.x, b1c.y - b1h.y) < 1.5, 'C voit B au même endroit que l\'hôte');
  await H.page.mouse.click(640 - 100, 400 + 60);
  await H.page.waitForTimeout(2000);
  const aH = await posIn(H.page, ids.Aldric), aB = await posIn(B.page, ids.Aldric);
  ok(Math.hypot(aH.x - aB.x, aH.y - aB.y) < 1.5, 'B voit l\'hôte bouger au bon endroit');
  const seen = await C.page.evaluate((i) => window.__scene.views.has(i), ids.Ysolde);
  ok(seen, 'le personnage de B est dessiné dans la scène de C');
  if (SHOTS) await H.page.screenshot({ path: `${SHOTS}/deux-joueurs-hote.png` });
  if (SHOTS) await B.page.screenshot({ path: `${SHOTS}/deux-joueurs-invite.png` });

  console.log('4. Combat à plusieurs');
  // On rapproche le groupe d'une créature (commande de test côté hôte), puis chacun l'attaque par le vrai transport.
  const mid = await H.page.evaluate(() => {
    const z = window.__zone;
    const m = [...z.monsters.values()].filter((x) => !x.dead).sort((a, b) => a.def.xp - b.def.xp || a.hp - b.hp)[0];
    for (const p of z.players.values()) { p.x = m.x + 1; p.y = m.y + 0.5; p.path = []; p.char.hp = 999; p.stats.hpMax = 999; }
    m.hp = Math.max(m.hp, 25); m.hpMax = m.hp;
    return m.id;
  });
  await H.page.evaluate((id) => { const z = window.__zone; z.handle([...z.players.values()][0], { t: 'target', id }); }, mid);
  await B.page.evaluate((id) => window.__online.guestNet.send({ t: 'target', id }), mid);
  await C.page.evaluate((id) => window.__online.guestNet.send({ t: 'target', id }), mid);
  await H.page.waitForFunction((id) => !window.__zone.monsters.get(id) || window.__zone.monsters.get(id).dead, mid, { timeout: 30000 });
  const fxC = await C.page.evaluate(() => (window.__online.fx ?? []).map((f) => f.src));
  ok(fxC.includes(ids.Aldric) && fxC.includes(ids.Ysolde) && fxC.includes(ids.Corbin), 'C a vu les coups de l\'hôte, de B et les siens');
  await B.page.waitForTimeout(500);
  const xpB = (await save(B.page)).xp;
  ok(xpB > 0, `B a gagné de l'XP (${xpB}), enregistrée chez lui`);

  console.log('5. Débit mesuré chez l\'hôte');
  await H.page.waitForTimeout(3000);
  const rates = await H.page.$$eval('#party .rate', (r) => r.map((x) => x.textContent));
  console.log(`  débit par invité affiché : ${rates.join(', ')}`);

  console.log('6. Un invité ferme son onglet');
  await C.page.evaluate(() => { const c = JSON.parse(localStorage.getItem(`brumeval-perso-${JSON.parse(localStorage.getItem('brumeval-parties')).current}`)); return c.xp; });
  await C.page.close({ runBeforeUnload: true });
  await H.page.waitForFunction(() => window.__zone.players.size === 2, null, { timeout: 20000 });
  ok(true, 'l\'hôte a retiré C de la partie');
  const C2 = await C.ctx.newPage();
  await C2.goto(URL_JEU);
  await C2.waitForSelector('#welcome-char');
  const cSave = await save(C2);
  ok(cSave.name === 'Corbin' && cSave.xp > 0, `C retrouve chez lui Corbin avec ${cSave.xp} XP`);
  ok((await C2.textContent('#welcome-char')).includes('Corbin'), 'l\'accueil de C propose Corbin');

  console.log('7. Le 17e est refusé poliment');
  await H.page.evaluate(() => {
    const host = window.__online.host;
    window.__fakes = [];
    while (host.count() < 16) {
      const fake = { send() {}, close() {}, on() {} };
      const g = host.accept(fake);
      g.heard = Date.now() + 60000;
      window.__fakes.push(g);
    }
  });
  ok(await H.page.evaluate(() => window.__online.host.count() === 16), 'partie pleine : 16 places occupées (hôte, B et 14 connexions simulées)');
  await C2.fill('#join-code', code);
  await C2.click('#join-form button');
  await C2.waitForFunction(() => /complète/.test(document.querySelector('#welcome-error').textContent), null, { timeout: 25000 });
  ok(true, `refus affiché : « ${(await C2.textContent('#welcome-error')).trim()} »`);
  await H.page.evaluate(() => { for (const g of window.__fakes) window.__online.host.drop(g); });

  console.log('8. Exclusion par l\'hôte');
  await C2.fill('#join-code', code);
  await C2.click('#join-form button');
  await C2.waitForSelector('#mode-banner:not(.hidden)', { timeout: 25000 });
  await C2.click('.tabs button[data-tab=login]');
  await C2.click('#login-form button[type=submit]');
  await C2.waitForSelector('#hud:not(.hidden)', { timeout: 20000 });
  await H.page.waitForFunction(() => window.__zone.players.size === 3);
  ok(true, 'C revient avec son personnage enregistré (import)');
  await H.page.click('#party li:has-text("Corbin") .kick');
  await C2.waitForSelector('#welcome:not(.hidden)', { timeout: 20000 });
  ok(/exclu/.test(await C2.textContent('#welcome-error')), `C voit : « ${(await C2.textContent('#welcome-error')).trim()} »`);

  console.log('9. L\'hôte quitte la partie');
  const before = await save(B.page);
  await H.page.close({ runBeforeUnload: true });
  await B.page.waitForSelector('#welcome:not(.hidden)', { timeout: 30000 });
  const msg = (await B.page.textContent('#welcome-error')).trim();
  ok(/hôte a quitté/.test(msg), `B voit : « ${msg} »`);
  const after = await save(B.page);
  ok(after.name === 'Ysolde' && after.xp >= before.xp && after.xp > 0, `personnage de B enregistré chez lui (${after.xp} XP, ${after.gold} po)`);
  console.log('\nTout est vert.');
} finally {
  await browser.close();
}
