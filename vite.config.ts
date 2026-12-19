import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from a GitHub Pages sub-path (phase 5).
  base: './',
  build: {
    target: 'es2022',
  },
  server: {
    host: true, // reachable from a phone / Quest on the LAN
  },
});
