// Écriture atomique d'un fichier : un fichier temporaire, puis renommé par-dessus l'ancien.
// Un arrêt brutal pendant l'écriture laisse l'ancien contenu, jamais un fichier tronqué (monde.json : server/index.js).
import { renameSync, writeFileSync } from 'node:fs';

export function writeAtomic(file, text, { log = console.error } = {}) {
  const tmp = `${file}.tmp`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, file);
    return true;
  } catch (e) {
    log(`Fichier non enregistré (${file}) : ${e.message}`);
    return false;
  }
}
