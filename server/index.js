// Serveur Brumeval : HTTP (fichiers du client construit) + WebSocket (jeu).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { buildWorld } from '../shared/map.js';
import { buildCharacter, validateCreation } from '../shared/rules.js';
import { migrer } from '../shared/migrations.js';
import { openDb } from './db.js';
import { Zone } from './zone.js';
import { FloodGuard } from '../shared/online.js';
import { writeAtomic } from './ecriture.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT ?? 2567);
const TICK = 0.1; // 10 mises à jour par seconde
const MAX_PLAYERS = Math.min(16, Number(process.env.MAX_PLAYERS ?? 16)); // une partie : 1 à 16 joueurs, comme BG1 en ligne

const db = openDb(process.env.DB_FILE ?? join(ROOT, 'data', 'brumeval.sqlite'));
const world = buildWorld();
const WORLD_FILE = process.env.WORLD_FILE ?? join(ROOT, 'data', 'monde.json');
let savedWorld = null;
try { savedWorld = JSON.parse(readFileSync(WORLD_FILE, 'utf8')); } catch { /* premier lancement */ }
const zone = new Zone('monde', world, {
  onSave: (char) => db.save(char.name, char),
  world: savedWorld,
  // MJ : noms de personnages séparés par des virgules, ex. MJ=Aldric,Ysolde npm start
  isGM: (p) => (process.env.MJ ?? '').split(',').map((n) => n.trim().toLowerCase()).filter(Boolean).includes(p.char.name.toLowerCase()),
  // Pause tactique : PAUSE_DROITS=hote la réserve à l'hôte et aux MJ (par défaut : tous les joueurs).
  pauseRights: process.env.PAUSE_DROITS ?? 'tous',
  onSaveWorld: (w) => writeAtomic(WORLD_FILE, JSON.stringify(w)), // fichier temporaire puis renommé : jamais tronqué
  // Accès fermés au public : ACCES=crypte ouvre la crypte du Glas (carte grise, playtest).
  acces: (process.env.ACCES ?? '').split(',').map((s) => s.trim()).filter(Boolean),
});
const online = new Set(); // noms connectés (un seul client par personnage)

// --- HTTP : sert le client construit (npm run build) -------------------------
const DIST = join(ROOT, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
// Compression : le texte seulement (le reste est déjà compressé), brotli de préférence, gardée en mémoire (les fichiers de dist ne changent pas).
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json']);
const compressed = new Map(); // « fichier|encodage » → corps compressé
const http = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
    let body = await readFile(file);
    const ext = extname(file);
    const headers = { 'Content-Type': MIME[ext] ?? 'application/octet-stream' };
    // Les fichiers de assets/ portent une empreinte dans leur nom : cache longue durée. La page et le reste : à revalider.
    headers['Cache-Control'] = /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache';
    if (COMPRESSIBLE.has(ext)) {
      headers.Vary = 'Accept-Encoding';
      const accept = String(req.headers['accept-encoding'] ?? '');
      const enc = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
      if (enc) {
        const key = `${file}|${enc}`;
        if (!compressed.has(key)) compressed.set(key, enc === 'br' ? brotliCompressSync(body) : gzipSync(body));
        body = compressed.get(key); headers['Content-Encoding'] = enc;
      }
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      .end('Client non construit. En développement, ouvrez http://localhost:5173 (npm run dev). En production : npm run build.');
  }
});

// --- WebSocket ------------------------------------------------------------------
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024 });

wss.on('connection', (ws) => {
  let player = null;
  const flood = new FloodGuard(); // pause et chat : limites propres à chaque joueur (shared/online.js)
  let msgBudget = 30; // limite anti-spam : ~30 messages par seconde
  const refill = setInterval(() => { msgBudget = 30; }, 1000);
  const send = (msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
  const fail = (error) => send({ t: 'error', error });

  // Barrière d'erreur : un message qui fait lever une exception est perdu, pas le serveur.
  ws.on('message', (raw) => {
    try { onMessage(raw); } catch (e) {
      console.error('Message refusé après une erreur :', e);
      fail('Erreur interne du serveur : la commande est perdue, la partie continue.');
    }
  });
  const onMessage = (raw) => {
    if (--msgBudget < 0) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (!player) {
      const name = String(msg.name ?? '').trim();
      const password = String(msg.password ?? '');
      if (msg.t !== 'login' && msg.t !== 'create') return;
      if (password.length < 4 || password.length > 100) return fail('Mot de passe : 4 caractères minimum.');
      if (zone.players.size >= MAX_PLAYERS) return fail(`La partie est complète (${MAX_PLAYERS} joueurs au maximum).`);
      let char;
      if (msg.t === 'create') {
        const v = validateCreation(msg.character ?? {});
        if (!v.ok) return fail(v.errors.join(' '));
        if (db.exists(v.name)) return fail('Ce nom est déjà pris.');
        char = { ...buildCharacter({ ...msg.character, name: v.name }), prologue: true }; // il se réveillera dans le linceul
        db.create(char.name, password, char);
      } else {
        char = db.load(name, password);
        if (!char) return fail('Nom ou mot de passe incorrect.');
      }
      if (online.has(char.name.toLowerCase())) return fail('Ce personnage est déjà connecté.');
      // Mise à niveau des sauvegardes anciennes (shared/migrations.js) : jouée une fois, notée dans char.v.
      migrer(char);
      online.add(char.name.toLowerCase());
      send({ t: 'welcome', world: { seed: 1337 } });
      player = zone.addPlayer(char, send);
      return;
    }
    const warn = flood.check(msg);
    if (warn) return send({ t: 'log', text: warn, kind: 'warn' });
    zone.handle(player, msg);
  };

  ws.on('close', () => {
    clearInterval(refill);
    if (player) { online.delete(player.char.name.toLowerCase()); zone.removePlayer(player); }
  });
});

// --- Boucle de jeu --------------------------------------------------------------
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  zone.tick(dt);
}, TICK * 1000);
setInterval(() => zone.saveAll(), 30_000);

let stopping = false;
const shutdown = (code = 0) => {
  if (stopping) return;
  stopping = true;
  try { zone.saveAll(); } catch (e) { console.error('Sauvegarde finale impossible :', e); }
  try { db.close(); } catch { /* déjà fermée */ }
  process.exit(code);
};
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
// Erreur que rien n'a rattrapée : tout sauvegarder, puis sortir proprement (le superviseur relance le serveur).
process.on('uncaughtException', (e) => { console.error('Erreur fatale :', e); shutdown(1); });
process.on('unhandledRejection', (e) => { console.error('Promesse rejetée sans traitement :', e); shutdown(1); });

http.listen(PORT, () => console.log(`Brumeval écoute sur http://localhost:${PORT} (WebSocket /ws)`));
