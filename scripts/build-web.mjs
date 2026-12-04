// Construit la version web « en fichiers séparés » du jeu solo :
// dist-web/index.html + dist-web/assets/* (pour GitHub Pages ou n'importe quel hébergement statique).
// Les images PNG sont converties en WebP quand c'est plus léger (scripts/webp.py, Pillow).
// Un service worker (dist-web/sw.js, d'après scripts/sw-template.js) met le jeu en cache : solo hors ligne.
import { build } from 'vite';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';

const out = 'dist-web';
await build({
  mode: 'solo', base: './',
  define: { __BRUMEVAL_SW__: 'true' }, // la page enregistre le service worker (cette version seulement)
  build: { outDir: `../${out}`, emptyOutDir: true, modulePreload: { polyfill: false }, assetsInlineLimit: 0, cssCodeSplit: false, // liens modulepreload gardés : le chunk Phaser part en même temps que le code du jeu
    // Phaser à part ; PeerJS et client/online/* sortent en chunks chargés à la demande (jeu en ligne).
    rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } } },
  logLevel: 'warn',
});

const assets = join(out, 'assets');
const python = process.env.PYTHON ?? 'python3';
const renamed = execFileSync(python, ['scripts/webp.py', assets], { encoding: 'utf8' })
  .trim().split(/\r?\n/).filter(Boolean).map((l) => l.split(' ')); // \r : Python sous Windows
const texts = [join(out, 'index.html'), ...readdirSync(assets).filter((f) => /\.(js|css)$/.test(f)).map((f) => join(assets, f))];
for (const file of texts) {
  let s = readFileSync(file, 'utf8');
  for (const [a, b] of renamed) s = s.split(a).join(b);
  writeFileSync(file, s);
}

const html = readFileSync(join(out, 'index.html'), 'utf8').replace('<title>Brumeval</title>', '<title>Brumeval démo solo</title>');

// Service worker : version = empreinte de la page et des noms (hachés) des fichiers. La page porte cette version
// (<meta name="brumeval-version">) : le service worker ne range dans son cache que la page de sa propre version.
// Installation : la page, le JS, le CSS, les polices, les ambiances et les bruitages (quelques centaines de Ko, pour que le
// jeu hors ligne ne soit jamais muet) ; textures et musiques viennent à la demande (voir sw-template.js).
const all = readdirSync(assets).sort().map((f) => `assets/${f}`);
const list = all.filter((f) => /\.(js|css|woff2)$/.test(f) || /\/(amb|sfx|pas)-[^/]+\.mp3$/.test(f));
const version = createHash('sha1').update(html).update(all.join('\n')).digest('hex').slice(0, 12);
writeFileSync(join(out, 'index.html'), html.replace('<head>', `<head>\n    <meta name="brumeval-version" content="${version}">`));
const sw = readFileSync('scripts/sw-template.js', 'utf8')
  .replace("'__VERSION__'", JSON.stringify(version))
  .replace('__ASSETS__', JSON.stringify(list));
writeFileSync(join(out, 'sw.js'), sw);

// Attributions exigées par les licences des ressources tierces, livrées avec le jeu (écran « Crédits » : client/credits.js).
for (const f of ['LICENSE-ASSETS.md', 'LICENSE-SRD.md']) copyFileSync(f, join(out, f));

const files = readdirSync(assets);
const total = files.reduce((t, f) => t + statSync(join(assets, f)).size, 0);
console.log(`${out}: ${files.length} fichiers, ${(total / 1048576).toFixed(1)} Mo (dont ${renamed.length} images passées en WebP)`);

// Budgets de taille (brotli, en Ko) : le build échoue au-delà, pour que la CI voie grossir le jeu avant les joueurs.
// Mesure de référence du 4 décembre 2026 : index 159, phaser 269, CSS 20, plus gros chunk à la demande 25, dist-web 11,4 Mo.
// Pour relever un budget, le faire ici, dans le même commit que ce qui le justifie.
const KO = 1024;
const budgets = { index: 180 * KO, phaser: 275 * KO, css: 25 * KO, aLaDemande: 40 * KO, demarrage: 480 * KO, dossier: 12 * 1048576 };
const br = (f) => brotliCompressSync(readFileSync(f)).length;
const mesures = []; // [libellé, taille, budget]
let demarrage = br(join(out, 'index.html'));
for (const f of files.filter((n) => /\.(js|css)$/.test(n))) {
  const taille = br(join(assets, f));
  const kind = /^index-.*\.js$/.test(f) ? 'index' : /^phaser-.*\.js$/.test(f) ? 'phaser' : f.endsWith('.css') ? 'css' : 'aLaDemande';
  if (kind !== 'aLaDemande') demarrage += taille;
  mesures.push([f, taille, budgets[kind]]);
}
mesures.push(['démarrage (page + index + phaser + CSS)', demarrage, budgets.demarrage]);
const dossier = (d) => readdirSync(d, { withFileTypes: true }).reduce((t, e) => t + (e.isDirectory() ? dossier(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
mesures.push([`${out} (octets bruts)`, dossier(out), budgets.dossier]);
const depasses = mesures.filter(([, t, b]) => t > b);
const fmt = (t) => (t >= 1048576 ? `${(t / 1048576).toFixed(1)} Mo` : `${(t / KO).toFixed(1)} Ko`);
for (const [n, t, b] of mesures) console.log(`  ${t > b ? '✗' : '✓'} ${n}: ${fmt(t)} / ${fmt(b)}`);
if (depasses.length) {
  console.error(`Budget de taille dépassé (${depasses.map(([n]) => n).join(', ')}). Alléger, ou relever le budget dans scripts/build-web.mjs en le justifiant.`);
  process.exit(1);
}
