import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  // Relative base so the build works from a GitHub Pages sub-path (phase 5).
  base: './',
  // Headsets only allow table mode over https. `npm run quest` serves the built game that
  // way, with a home-made certificate that the headset's browser will warn about once.
  plugins: mode === 'quest' ? [basicSsl()] : [],
  build: {
    target: 'es2022',
  },
  server: {
    host: true, // reachable from a phone / Quest on the LAN
  },
}));
