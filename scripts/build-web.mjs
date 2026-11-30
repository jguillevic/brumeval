// Construit la version web « en fichiers séparés » du jeu solo :
// dist-web/index.html + dist-web/assets/* (pour GitHub Pages ou n'importe quel hébergement statique).
// Les images PNG sont converties en WebP quand c'est plus léger (scripts/webp.py, Pillow).
import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const out = 'dist-web';
await build({
  mode: 'solo', base: './',
  build: { outDir: `../${out}`, emptyOutDir: true, modulePreload: false, assetsInlineLimit: 0, cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } } },
  logLevel: 'warn',
});

const assets = join(out, 'assets');
const python = process.env.PYTHON ?? 'python3';
const renamed = execFileSync(python, ['scripts/webp.py', assets], { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean).map((l) => l.split(' '));
const texts = [join(out, 'index.html'), ...readdirSync(assets).filter((f) => /\.(js|css)$/.test(f)).map((f) => join(assets, f))];
for (const file of texts) {
  let s = readFileSync(file, 'utf8');
  for (const [a, b] of renamed) s = s.split(a).join(b);
  writeFileSync(file, s);
}

const html = readFileSync(join(out, 'index.html'), 'utf8').replace('<title>Brumeval</title>', '<title>Brumeval démo solo</title>');
writeFileSync(join(out, 'index.html'), html);

const files = readdirSync(assets);
const total = files.reduce((t, f) => t + statSync(join(assets, f)).size, 0);
console.log(`${out}: ${files.length} fichiers, ${(total / 1048576).toFixed(1)} Mo (dont ${renamed.length} images passées en WebP)`);
