import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  root: 'client',
  server: {
    port: 5173,
    host: true, // accessible depuis le réseau local / ZeroTier / Tailscale
    proxy: { '/ws': { target: 'ws://localhost:2567', ws: true } },
  },
  build: {
    outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000,
    // Phaser (1,4 Mo, stable d'une version à l'autre) à part : le navigateur le garde en cache quand seul le code du jeu change.
    // Pas pour le mode « solo » : build:solo inline tout dans un fichier, et build:web fixe ses propres morceaux.
    rollupOptions: mode === 'solo' ? {} : { output: { manualChunks: { phaser: ['phaser'] } } },
  },
}));
