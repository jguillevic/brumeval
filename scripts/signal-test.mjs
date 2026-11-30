// Relais de mise en relation local, compatible avec le client PeerJS, POUR LES TESTS UNIQUEMENT.
// Remplace 0.peerjs.com quand le réseau public est inaccessible (intégration continue, conteneur) :
// la liaison de jeu reste un vrai DataChannel WebRTC entre navigateurs, seul l'échange d'offres passe ici.
// Usage : node scripts/signal-test.mjs [port]   puis ouvrir le jeu avec ?signal=localhost:<port>
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = Number(process.argv[2] ?? 9000);
const clients = new Map(); // id -> websocket

const http = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url.startsWith('/peerjs/id')) return res.end(randomUUID());
  res.end('{"name":"relais de test Brumeval"}');
});
const wss = new WebSocketServer({ server: http, path: '/peerjs' });
wss.on('connection', (ws, req) => {
  const id = new URL(req.url, 'http://x').searchParams.get('id');
  if (!id || clients.has(id)) { ws.send(JSON.stringify({ type: 'ID-TAKEN', payload: { msg: 'ID is taken' } })); ws.close(); return; }
  clients.set(id, ws);
  ws.send(JSON.stringify({ type: 'OPEN' }));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (process.env.TRACE) console.log(id, '→', m.dst, m.type);
    if (!m.dst || m.type === 'HEARTBEAT') return;
    const dst = clients.get(m.dst);
    if (dst) dst.send(JSON.stringify({ ...m, src: id }));
    else if (m.type === 'OFFER') ws.send(JSON.stringify({ type: 'EXPIRE', src: m.dst, dst: id }));
  });
  ws.on('close', () => { if (clients.get(id) === ws) clients.delete(id); });
});
http.listen(PORT, () => console.log(`Relais de test PeerJS sur http://localhost:${PORT}/peerjs`));
