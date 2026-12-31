import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Writes sw.js with the list of every file in the finished build, and a version made from them. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const shared = readdirSync('public', { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !f.name.startsWith('banner-')) // the banner is for listings, not for play
        .map((f) => join(f.parentPath, f.name));
      const hash = createHash('sha256').update(readFileSync('index.html'));
      for (const f of shared) hash.update(f).update(readFileSync(f));
      const built = Object.values(bundle);
      for (const f of built) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source);
      const files = ['./', ...built.map((f) => f.fileName).filter((f) => f !== 'index.html'), ...shared.map((f) => relative('public', f).replaceAll('\\', '/'))];
      const source = readFileSync('tools/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Relative base so the build works from a GitHub Pages sub-path.
  base: './',
  // Headsets only allow table mode over https. `npm run quest` serves the built game that
  // way, with a home-made certificate that the headset's browser will warn about once.
  plugins: [offline(), ...(mode === 'quest' ? [basicSsl()] : [])],
  build: {
    target: 'es2022',
  },
  server: {
    host: true, // reachable from a phone / Quest on the LAN
  },
}));
