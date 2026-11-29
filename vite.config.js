import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  server: {
    port: 5173,
    host: true, // accessible depuis le réseau local / ZeroTier / Tailscale
    proxy: { '/ws': { target: 'ws://localhost:2567', ws: true } },
  },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
