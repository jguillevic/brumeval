// Construit la démo solo en un seul fichier HTML autonome (pour un artefact ou un envoi direct).
import { build } from 'vite';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const out = 'dist-solo';
await build({ mode: 'solo', build: { outDir: `../${out}`, emptyOutDir: true, modulePreload: false, assetsInlineLimit: 100000000, cssCodeSplit: false, rollupOptions: { output: { inlineDynamicImports: true } } }, logLevel: 'warn' });

let html = readFileSync(join(out, 'index.html'), 'utf8');
const assets = join(out, 'assets');
for (const f of readdirSync(assets)) {
  const content = readFileSync(join(assets, f), 'utf8');
  if (f.endsWith('.css')) {
    html = html.replace(new RegExp(`<link rel="stylesheet"[^>]*${f}[^>]*>`), () => `<style>\n${content}\n</style>`);
  } else if (f.endsWith('.js')) {
    const safe = content.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
    html = html.replace(new RegExp(`<script type="module"[^>]*${f}[^>]*></script>`), () => `<script type="module">\n${safe}\n</script>`);
  }
}
html = html.replace('<title>Brumeval</title>', '<title>Brumeval démo solo</title>');
writeFileSync(join(out, 'brumeval-solo.html'), html);
console.log(`${out}/brumeval-solo.html (${(html.length / 1024).toFixed(0)} Ko)`);

// Variante « contenu seul » pour un artefact claude.ai (l'hôte ajoute lui-même doctype/head/body).
const head = html.match(/<head>([\s\S]*)<\/head>/)[1]
  .replace(/<meta charset[^>]*>/, '').replace(/<meta name="viewport"[^>]*>/, '');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1];
writeFileSync(join(out, 'brumeval-artifact.html'), `${head.trim()}\n${body.trim()}\n`);
